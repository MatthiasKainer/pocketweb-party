//! Static publisher. Only files listed in the signed manifest are publicly served.
use crate::{crypto, search, Result};
use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, HeaderValue, StatusCode},
    response::Response,
    routing::{get, post},
    Router,
};
use percent_encoding::percent_decode_str;
use rand_core::{OsRng, RngCore};
use std::{
    collections::BTreeMap,
    fs::{self, OpenOptions},
    io::Write,
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::Arc,
};
use subtle::ConstantTimeEq;

const MAX_FILE: u64 = 16 * 1024 * 1024;

#[derive(Clone)]
pub struct SiteState {
    root: PathBuf,
    token: Option<String>,
    preview: bool,
}

pub fn init(root: &Path) -> Result<()> {
    let site = root.join("site");
    let state = root.join("state");
    fs::create_dir_all(&site)?;
    crypto::init_identity(&state)?;

    let templates: &[(&str, &str)] = &[
        ("index.html", include_str!("../templates/index.html")),
        ("about.html", include_str!("../templates/about.html")),
        ("style.css", include_str!("../templates/style.css")),
        ("feed.xml", include_str!("../templates/feed.xml")),
        (
            "search/index.html",
            include_str!("../templates/search/index.html"),
        ),
        (
            "search/index.json",
            include_str!("../templates/search/index.json"),
        ),
        (
            "search/search.js",
            include_str!("../templates/search/search.js"),
        ),
        (
            "search/seeds.tsv",
            include_str!("../templates/search/seeds.tsv"),
        ),
        (
            "wander/index.html",
            include_str!("../templates/wander/index.html"),
        ),
        (
            "wander/wander.js",
            include_str!("../templates/wander/wander.js"),
        ),
        (
            "wander/peers.txt",
            include_str!("../templates/wander/peers.txt"),
        ),
        (
            "assets/pfusch.min.js",
            include_str!("../vendor/pfusch.min.js"),
        ),
    ];
    for (relative, data) in templates {
        let path = site.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => file.write_all(data.as_bytes())?,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e.into()),
        }
    }

    let token_path = state.join("token");
    if !token_path.exists() {
        let mut random = [0u8; 32];
        OsRng.fill_bytes(&mut random);
        let mut opts = OpenOptions::new();
        opts.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        writeln!(opts.open(&token_path)?, "{}", hex::encode(random))?;
    }
    println!("Site initialized: {}", site.display());
    println!(
        "Pinned public key: {}",
        state.join("identity.pub").display()
    );
    println!("Keep everything inside {} private.", state.display());
    Ok(())
}

pub fn load_token(path: &Path) -> Result<String> {
    let token = fs::read_to_string(path)?.trim().to_owned();
    if token.len() != 64 || !token.bytes().all(|ch| ch.is_ascii_hexdigit()) {
        return Err("token file must contain exactly 64 hexadecimal characters".into());
    }
    Ok(token)
}

pub fn publish(root: &Path, origin: &str) -> Result<()> {
    let url = reqwest::Url::parse(origin)?;
    if url.username() != ""
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !(url.scheme() == "https"
            || (url.scheme() == "http" && url.host_str() == Some("127.0.0.1")))
    {
        return Err(
            "origin must be an HTTPS origin (or HTTP loopback), with no credentials/query/fragment"
                .into(),
        );
    }
    let site = root.join("site");
    if !site.is_dir() {
        return Err("site directory missing; run pocketweb init first".into());
    }
    let count = search::build(&site, origin)?;
    let mut files = BTreeMap::new();
    collect(&site, &site, &mut files)?;
    if files.is_empty() {
        return Err("cannot sign an empty site".into());
    }
    let state = root.join("state");
    let key = crypto::load_identity(&state)?;
    let current = fs::read_to_string(state.join("sequence"))?;
    let previous: u64 = current.trim().parse()?;
    let next = previous
        .checked_add(1)
        .ok_or("version sequence exhausted")?;
    let manifest = crypto::sign(next, &key, files)?;
    let body = serde_json::to_vec_pretty(&manifest)?;
    // Replacing manifest atomically ensures visitors either see the old or new snapshot.
    // During editing, files may be ahead of the manifest and unavailable until publish.
    let tmp = site.join(".manifest-next");
    fs::write(&tmp, &body)?;
    fs::rename(&tmp, site.join(crypto::MANIFEST_PATH))?;
    fs::write(state.join("sequence"), format!("{next}\n"))?;
    println!("Published signed manifest v{next} with {count} indexed documents");
    println!("Origin: {origin}");
    Ok(())
}

fn collect(site: &Path, at: &Path, files: &mut BTreeMap<String, String>) -> Result<()> {
    for entry in fs::read_dir(at)? {
        let entry = entry?;
        if entry.file_type()?.is_symlink() {
            return Err(format!(
                "symlinks forbidden inside published site: {:?}",
                entry.path()
            )
            .into());
        }
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            collect(site, &path, files)?;
            continue;
        }
        if name == crypto::MANIFEST_PATH && at == site {
            continue;
        }
        if entry.metadata()?.len() > MAX_FILE {
            return Err(format!("file exceeds limit: {:?}", path).into());
        }
        let rel = path
            .strip_prefix(site)?
            .to_str()
            .ok_or("non-UTF8 path")?
            .replace('\\', "/");
        if rel
            .split('/')
            .any(|part| part.is_empty() || part.starts_with('.'))
        {
            return Err("invalid file name in site".into());
        }
        files.insert(rel, crypto::hash(&fs::read(path)?));
        if files.len() > 25_000 {
            return Err("site too large".into());
        }
    }
    Ok(())
}

pub fn web_path(uri: &str) -> Result<String> {
    let decoded = percent_decode_str(uri).decode_utf8()?;
    if !decoded.starts_with('/') || decoded.contains(['\\', '\0', ':']) {
        return Err("unsafe URL path".into());
    }
    if decoded
        .split('/')
        .any(|part| part == "." || part == ".." || part.starts_with('.'))
    {
        return Err("unsafe URL path".into());
    }
    let rel = decoded.trim_start_matches('/');
    let result = if rel.is_empty() {
        "index.html".to_string()
    } else if rel.ends_with('/') {
        format!("{rel}index.html")
    } else {
        rel.to_owned()
    };
    if result.is_empty() || result.len() > 4096 {
        return Err("invalid URL path".into());
    }
    Ok(result)
}

pub fn mime(path: &str) -> &'static str {
    if path.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if path.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if path.ends_with(".js") {
        "text/javascript; charset=utf-8"
    } else if path.ends_with(".json") {
        "application/json; charset=utf-8"
    } else if path.ends_with(".xml") {
        "application/xml; charset=utf-8"
    } else if path.ends_with(".svg") {
        "image/svg+xml"
    } else if path.ends_with(".png") {
        "image/png"
    } else if path.ends_with(".webp") {
        "image/webp"
    } else if path.ends_with(".jpg") || path.ends_with(".jpeg") {
        "image/jpeg"
    } else if path.ends_with(".txt") || path.ends_with(".tsv") {
        "text/plain; charset=utf-8"
    } else {
        "application/octet-stream"
    }
}

pub fn response(status: StatusCode, path: &str, data: Vec<u8>) -> Response {
    let mut result = Response::new(Body::from(data));
    *result.status_mut() = status;
    result
        .headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static(mime(path)));
    result
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    result.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    result.headers_mut().insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
    result.headers_mut().insert(header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("default-src 'none'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"));
    result
}

async fn static_file(State(app): State<Arc<SiteState>>, req: Request) -> Response {
    if let Some(expected) = &app.token {
        let given = req
            .headers()
            .get("x-pocketweb-token")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !bool::from(given.as_bytes().ct_eq(expected.as_bytes())) {
            return response(
                StatusCode::UNAUTHORIZED,
                "none.txt",
                b"Unauthorized".to_vec(),
            );
        }
    }
    let path = match web_path(req.uri().path()) {
        Ok(value) => value,
        Err(_) => return response(StatusCode::BAD_REQUEST, "none.txt", b"Unsafe path".to_vec()),
    };
    let root = &app.root;
    let file = root.join("site").join(&path);
    if file
        .symlink_metadata()
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
    {
        return response(
            StatusCode::FORBIDDEN,
            "none.txt",
            b"Symlinks forbidden".to_vec(),
        );
    }
    if fs::metadata(&file)
        .map(|m| m.len() > MAX_FILE)
        .unwrap_or(true)
    {
        return response(StatusCode::NOT_FOUND, "none.txt", b"Not found".to_vec());
    }
    let bytes = match fs::read(&file) {
        Ok(data) => data,
        Err(_) => return response(StatusCode::NOT_FOUND, "none.txt", b"Not found".to_vec()),
    };
    if !app.preview && path != crypto::MANIFEST_PATH {
        let manifest = match fs::read(root.join("site").join(crypto::MANIFEST_PATH))
            .ok()
            .and_then(|s| serde_json::from_slice::<crypto::SignedManifest>(&s).ok())
        {
            Some(m) => m,
            None => {
                return response(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "none.txt",
                    b"Publish first".to_vec(),
                )
            }
        };
        let key = match crypto::read_public_key(&root.join("state").join("identity.pub")) {
            Ok(key) => key,
            Err(_) => {
                return response(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "none.txt",
                    b"Publisher key unavailable".to_vec(),
                )
            }
        };
        let valid = crypto::verify(&manifest, &key, 0, crypto::now()).is_ok();
        let matching = manifest.payload.files.get(&path).map(String::as_str)
            == Some(crypto::hash(&bytes).as_str());
        if !valid || !matching {
            return response(
                StatusCode::SERVICE_UNAVAILABLE,
                "none.txt",
                b"Content not currently published".to_vec(),
            );
        }
    }
    response(StatusCode::OK, &path, bytes)
}

/// Native on-device AI adapters POST validated JSON edit plans to this loopback-only API.
/// The user's secret is sent by the native app, never included in the model prompt.
async fn draft_apply(State(app): State<Arc<SiteState>>, request: Request) -> Response {
    if !app.preview {
        return response(
            StatusCode::FORBIDDEN,
            "none.txt",
            b"Editing disabled".to_vec(),
        );
    }
    let expected = match load_token(&app.root.join("state/token")) {
        Ok(secret) => secret,
        Err(_) => {
            return response(
                StatusCode::SERVICE_UNAVAILABLE,
                "none.txt",
                b"Missing local edit token".to_vec(),
            )
        }
    };
    let supplied = request
        .headers()
        .get("x-pocketweb-token")
        .and_then(|h| h.to_str().ok())
        .unwrap_or("");
    if !bool::from(supplied.as_bytes().ct_eq(expected.as_bytes())) {
        return response(
            StatusCode::UNAUTHORIZED,
            "none.txt",
            b"Invalid edit token".to_vec(),
        );
    }
    let body = match axum::body::to_bytes(request.into_body(), 65536).await {
        Ok(bytes) => bytes,
        Err(_) => {
            return response(
                StatusCode::PAYLOAD_TOO_LARGE,
                "none.txt",
                b"Plan too large".to_vec(),
            )
        }
    };
    match crate::editor::apply_bytes(&app.root, &body) {
        Ok(pages) => response(
            StatusCode::OK,
            "result.json",
            format!("{{\"ok\":true,\"pages\":{pages}}}").into_bytes(),
        ),
        Err(e) => response(
            StatusCode::BAD_REQUEST,
            "none.txt",
            format!("Invalid plan: {e}").into_bytes(),
        ),
    }
}

pub async fn serve(
    root: PathBuf,
    listen: SocketAddr,
    token_file: Option<PathBuf>,
    preview: bool,
) -> Result<()> {
    if !root.is_dir() {
        return Err("site root does not exist".into());
    }
    if preview && !listen.ip().is_loopback() {
        return Err("preview must bind to loopback only".into());
    }
    let token = match token_file {
        Some(path) => Some(load_token(&path)?),
        None => None,
    };
    let app = Arc::new(SiteState {
        root,
        token,
        preview,
    });
    let router = Router::new()
        .route("/_pocketweb/draft", post(draft_apply))
        .fallback(get(static_file))
        .with_state(app);
    let socket = tokio::net::TcpListener::bind(listen).await?;
    println!(
        "PocketWeb {} on http://{}",
        if preview { "preview" } else { "publisher" },
        listen
    );
    axum::serve(socket, router).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_traversal() {
        for path in [
            "/../etc/passwd",
            "/%2e%2e/test",
            "/.env",
            "/foo/../bar",
            "/foo%5cbar",
        ] {
            assert!(web_path(path).is_err(), "{path}");
        }
        assert_eq!(web_path("/").unwrap(), "index.html");
        assert_eq!(web_path("/wander/").unwrap(), "wander/index.html");
    }
}
