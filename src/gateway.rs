//! Local verifying browser gateway: HTTPS/LAN direct first, Tor Onion fallback.
//! Transport is deliberately untrusted. Signed publisher content is mandatory.
use crate::{crypto, site, Result};
use axum::{
    extract::{Request, State},
    http::{header, HeaderValue, StatusCode},
    response::Response,
    routing::get,
    Router,
};
use ed25519_dalek::VerifyingKey;
use reqwest::{Client, Proxy, Url};
use std::{
    fs,
    net::SocketAddr,
    path::PathBuf,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::sync::Mutex;

const BACKOFF: u64 = 30;
const MAX_FILE: usize = 16 * 1024 * 1024;
const MAX_MANIFEST: usize = 1024 * 1024;

pub struct Config {
    pub direct: String,
    pub onion: String,
    pub pubkey: PathBuf,
    pub state: PathBuf,
    pub token: Option<PathBuf>,
    pub listen: SocketAddr,
    pub socks: SocketAddr,
    pub direct_timeout: u64,
    pub tor_timeout: u64,
}

struct Gateway {
    direct: Url,
    onion: Url,
    direct_client: Client,
    tor_client: Client,
    key: VerifyingKey,
    token: Option<String>,
    state: PathBuf,
    floor: Mutex<u64>,
    backoff_until: Mutex<u64>,
}

enum Outcome {
    Found(Vec<u8>),
    NotFound,
}

fn validate(raw: &str, onion: bool) -> Result<Url> {
    let url = Url::parse(raw)?;
    let host = url.host_str().ok_or("origin must have hostname")?;
    if url.username() != ""
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("origin must not include path, credentials, query, or fragment".into());
    }
    if onion {
        let id = host
            .strip_suffix(".onion")
            .ok_or("fallback must be a .onion host")?;
        if url.scheme() != "http"
            || id.len() != 56
            || !id
                .bytes()
                .all(|b| b.is_ascii_lowercase() || (b'2'..=b'7').contains(&b))
        {
            return Err("Tor fallback requires an http://<Tor-v3-host>.onion origin".into());
        }
    } else if url.scheme() != "https"
        && !(url.scheme() == "http" && matches!(host, "localhost" | "127.0.0.1" | "::1"))
    {
        return Err("direct origin must be HTTPS, except loopback HTTP".into());
    }
    Ok(url)
}

fn unix_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub async fn browse(config: Config) -> Result<()> {
    if !config.listen.ip().is_loopback() || !config.socks.ip().is_loopback() {
        return Err("gateway and Tor SOCKS5 must listen on loopback".into());
    }
    if config.direct_timeout == 0 || config.tor_timeout == 0 {
        return Err("timeouts must be positive".into());
    }
    let direct = validate(&config.direct, false)?;
    let onion = validate(&config.onion, true)?;
    let key = crypto::read_public_key(&config.pubkey)?;
    let token = config
        .token
        .as_ref()
        .map(|p| site::load_token(p))
        .transpose()?;

    fs::create_dir_all(&config.state)?;
    crypto::private_dir(&config.state)?;
    let floor_path = config.state.join("highest-sequence");
    let floor = if floor_path.exists() {
        fs::read_to_string(&floor_path)?.trim().parse::<u64>()?
    } else {
        0
    };

    let direct_client = Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(config.direct_timeout))
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    let tor_client = Client::builder()
        .proxy(Proxy::all(format!("socks5h://{}", config.socks))?)
        .timeout(Duration::from_secs(config.tor_timeout))
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    let state = Arc::new(Gateway {
        direct,
        onion,
        direct_client,
        tor_client,
        key,
        token,
        state: config.state,
        floor: Mutex::new(floor),
        backoff_until: Mutex::new(0),
    });
    let router = Router::new()
        .fallback(get(serve_verified))
        .with_state(state);
    let listener = tokio::net::TcpListener::bind(config.listen).await?;
    println!("Verified browser gateway: http://{}", config.listen);
    println!("Direct route first; Tor fallback on failure. Public key is pinned.");
    axum::serve(listener, router).await?;
    Ok(())
}

async fn serve_verified(State(g): State<Arc<Gateway>>, request: Request) -> Response {
    let path = match site::web_path(request.uri().path()) {
        Ok(value) => value,
        Err(_) => {
            return site::response(StatusCode::BAD_REQUEST, "none.txt", b"Unsafe path".to_vec())
        }
    };
    if path == crypto::MANIFEST_PATH {
        return site::response(StatusCode::NOT_FOUND, "none.txt", b"Not found".to_vec());
    }
    let at = unix_now();
    let direct_allowed = at >= *g.backoff_until.lock().await;
    if direct_allowed {
        match attempt(&g, &g.direct_client, &g.direct, &path).await {
            Ok(result) => return finish(&path, result, "direct"),
            Err(error) => {
                eprintln!("Direct route rejected ({error}); trying Tor.");
                *g.backoff_until.lock().await = at.saturating_add(BACKOFF);
            }
        }
    }
    match attempt(&g, &g.tor_client, &g.onion, &path).await {
        Ok(result) => finish(&path, result, "tor"),
        Err(error) => {
            eprintln!("Tor route failed ({error})");
            site::response(
                StatusCode::BAD_GATEWAY,
                "none.txt",
                b"Both verified routes unavailable".to_vec(),
            )
        }
    }
}

fn finish(path: &str, result: Outcome, route: &'static str) -> Response {
    let mut response = match result {
        Outcome::Found(data) => site::response(StatusCode::OK, path, data),
        Outcome::NotFound => {
            site::response(StatusCode::NOT_FOUND, "none.txt", b"Not found".to_vec())
        }
    };
    response
        .headers_mut()
        .insert("x-pocketweb-transport", HeaderValue::from_static(route));
    response
}

async fn download(
    client: &Client,
    base: &Url,
    path: &str,
    token: Option<&str>,
    cap: usize,
) -> Result<Vec<u8>> {
    let url = base.join(path)?;
    let mut req = client.get(url).header(header::ACCEPT_ENCODING, "identity");
    if let Some(secret) = token {
        req = req.header("x-pocketweb-token", secret);
    }
    let response = req.send().await?;
    if response.status() != reqwest::StatusCode::OK {
        return Err(format!("upstream HTTP {}", response.status()).into());
    }
    if response
        .content_length()
        .is_some_and(|len| len > cap as u64)
    {
        return Err("upstream file size limit exceeded".into());
    }
    let data = response.bytes().await?;
    if data.len() > cap {
        return Err("upstream file size limit exceeded".into());
    }
    Ok(data.to_vec())
}

async fn attempt(g: &Gateway, client: &Client, origin: &Url, path: &str) -> Result<Outcome> {
    let manifest_bytes = download(
        client,
        origin,
        crypto::MANIFEST_PATH,
        g.token.as_deref(),
        MAX_MANIFEST,
    )
    .await?;
    let signed: crypto::SignedManifest = serde_json::from_slice(&manifest_bytes)?;
    // First check current known floor before downloading anything.
    {
        let floor = g.floor.lock().await;
        crypto::verify(&signed, &g.key, *floor, crypto::now())?;
    }
    let Some(expected) = signed.payload.files.get(path) else {
        // Only signed file paths can be requested.
        return Ok(Outcome::NotFound);
    };
    let bytes = download(client, origin, path, g.token.as_deref(), MAX_FILE).await?;
    if crypto::hash(&bytes) != *expected {
        return Err("signed SHA-256 mismatch; possible tampering or incomplete publication".into());
    }
    let mut floor = g.floor.lock().await;
    crypto::verify(&signed, &g.key, *floor, crypto::now())?;
    if signed.payload.sequence > *floor {
        let next = signed.payload.sequence;
        let state_path = g.state.join("highest-sequence");
        let tmp = g.state.join(".highest-next");
        fs::write(&tmp, format!("{next}\n"))?;
        fs::rename(&tmp, state_path)?;
        *floor = next;
    }
    Ok(Outcome::Found(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn origins_are_restricted() {
        assert!(validate("http://example.com", false).is_err());
        assert!(validate("https://user:pass@example.com", false).is_err());
        assert!(validate("http://127.0.0.1:8080", false).is_ok());
        assert!(validate("http://bad.onion", true).is_err());
        assert!(validate("https://example.com/path", false).is_err());
    }
}
