//! PocketWeb: cryptographically verified, phone-hosted personal websites.
mod crypto;
mod editor;
mod gateway;
mod registry;
mod search;
mod site;
mod tor;

use std::{collections::BTreeMap, env, net::SocketAddr, path::PathBuf};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

fn help() -> &'static str {
    r#"PocketWeb - own your little corner of the web.

pocketweb init       --root ./demo
pocketweb publish    --root ./demo --origin https://example.org
pocketweb edit       --root ./demo --plan ./edit.json
pocketweb preview    --root ./demo [--listen 127.0.0.1:8788]
pocketweb register  --root ./demo --direct https://example.org --onion http://...onion [--registry https://registry.workers.dev]
pocketweb serve      --root ./demo [--listen 127.0.0.1:8080] [--token-file ./demo/state/token]
pocketweb tor-host   --state ./demo/tor [--forward 127.0.0.1:8080]
pocketweb tor-client --state ./client-tor
pocketweb browse     --direct https://example.org --onion http://<56-character-v3-address>.onion
                     --pubkey ./publisher/identity.pub --state ./client-state
                     [--token-file ./token] [--listen 127.0.0.1:8787]
                     [--socks 127.0.0.1:9050] [--direct-timeout 3] [--tor-timeout 40]

Set up on Android: pkg install rust tor
See README.md and SECURITY.md.
"#
}

fn flags<I: Iterator<Item = String>>(mut args: I) -> Result<BTreeMap<String, String>> {
    let mut result = BTreeMap::new();
    while let Some(flag) = args.next() {
        if !flag.starts_with("--") || flag.len() <= 2 {
            return Err(format!("expected --flag, got {flag:?}").into());
        }
        let val = args
            .next()
            .ok_or_else(|| format!("missing value for {flag}"))?;
        if val.starts_with("--") || result.insert(flag.clone(), val).is_some() {
            return Err(format!("invalid or repeated option: {flag}").into());
        }
    }
    Ok(result)
}

fn opt(map: &mut BTreeMap<String, String>, key: &str, default: &str) -> String {
    map.remove(key).unwrap_or_else(|| default.to_owned())
}

fn required(map: &mut BTreeMap<String, String>, key: &str) -> Result<String> {
    map.remove(key)
        .ok_or_else(|| format!("missing required {key}").into())
}

fn done(map: BTreeMap<String, String>) -> Result<()> {
    if !map.is_empty() {
        return Err(format!("unknown arguments: {:?}", map.keys().collect::<Vec<_>>()).into());
    }
    Ok(())
}

#[tokio::main]
async fn main() {
    if let Err(e) = run().await {
        eprintln!("PocketWeb error: {e}");
        std::process::exit(1);
    }
}

async fn run() -> Result<()> {
    let mut args = env::args().skip(1);
    let cmd = args.next().unwrap_or_else(|| "help".into());
    if matches!(cmd.as_str(), "help" | "--help" | "-h") {
        print!("{}", help());
        return Ok(());
    }
    let mut args = flags(args)?;
    match cmd.as_str() {
        "init" => {
            let root = PathBuf::from(opt(&mut args, "--root", "./demo"));
            done(args)?;
            site::init(&root)?;
        }
        "publish" => {
            let root = PathBuf::from(opt(&mut args, "--root", "./demo"));
            let origin = required(&mut args, "--origin")?;
            done(args)?;
            site::publish(&root, &origin)?;
        }
        "serve" => {
            let root = PathBuf::from(opt(&mut args, "--root", "./demo"));
            let listen: SocketAddr = opt(&mut args, "--listen", "127.0.0.1:8080").parse()?;
            let token = args.remove("--token-file").map(PathBuf::from);
            done(args)?;
            site::serve(root, listen, token, false).await?;
        }
        "edit" => {
            let root = PathBuf::from(opt(&mut args, "--root", "./demo"));
            let plan = PathBuf::from(required(&mut args, "--plan")?);
            done(args)?;
            editor::apply_file(&root, &plan)?;
        }
        "preview" => {
            let root = PathBuf::from(opt(&mut args, "--root", "./demo"));
            let listen: SocketAddr = opt(&mut args, "--listen", "127.0.0.1:8788").parse()?;
            done(args)?;
            site::serve(root, listen, None, true).await?;
        }
        "register" => {
            let root = PathBuf::from(opt(&mut args, "--root", "./demo"));
            let direct = opt(&mut args, "--direct", "");
            let onion = opt(&mut args, "--onion", "");
            let endpoint = args.remove("--registry");
            done(args)?;
            let advert = registry::prepare(&root, &direct, &onion)?;
            let json = serde_json::to_string_pretty(&advert)?;
            if let Some(endpoint) = endpoint {
                if !endpoint.starts_with("https://") {
                    return Err("registry must use HTTPS".into());
                }
                let response = reqwest::Client::new()
                    .post(format!("{}/v1/register", endpoint.trim_end_matches('/')))
                    .json(&advert)
                    .send()
                    .await?;
                if !response.status().is_success() {
                    return Err(
                        format!("registry rejected advertisement: {}", response.status()).into(),
                    );
                }
                println!(
                    "Registered successfully: {}",
                    registry::node_id(&advert.public_key)?
                );
            } else {
                println!("{json}");
            }
        }
        "tor-host" | "tor-client" => {
            let state = PathBuf::from(required(&mut args, "--state")?);
            let socks: SocketAddr = opt(&mut args, "--socks", "127.0.0.1:9050").parse()?;
            let forward = if cmd == "tor-host" {
                Some(opt(&mut args, "--forward", "127.0.0.1:8080").parse()?)
            } else {
                None
            };
            done(args)?;
            tor::run(&state, socks, forward)?;
        }
        "browse" => {
            let cfg = gateway::Config {
                direct: required(&mut args, "--direct")?,
                onion: required(&mut args, "--onion")?,
                pubkey: PathBuf::from(required(&mut args, "--pubkey")?),
                state: PathBuf::from(required(&mut args, "--state")?),
                token: args.remove("--token-file").map(PathBuf::from),
                listen: opt(&mut args, "--listen", "127.0.0.1:8787").parse()?,
                socks: opt(&mut args, "--socks", "127.0.0.1:9050").parse()?,
                direct_timeout: opt(&mut args, "--direct-timeout", "3").parse()?,
                tor_timeout: opt(&mut args, "--tor-timeout", "40").parse()?,
            };
            done(args)?;
            gateway::browse(cfg).await?;
        }
        _ => return Err(format!("unknown command {cmd:?}\n{}", help()).into()),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn duplicate_flag_is_rejected() {
        assert!(flags(["--x", "1", "--x", "2"].into_iter().map(String::from)).is_err());
    }
}
