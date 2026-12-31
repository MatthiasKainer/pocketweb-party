//! Signed registration records for a lightweight, untrusted Cloudflare D1 lookup service.
//! A registration is *public metadata*, never a secret or a private-site invitation.
use crate::{crypto, Result};
use ed25519_dalek::Signer;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, net::IpAddr, path::Path};
const DOMAIN: &str = "pocketweb-registry-v1";
const MAX_TTL: u64 = 6 * 60 * 60;

#[derive(Serialize, Deserialize, Clone)]
pub struct Advertisement {
    pub public_key: String,
    pub sequence: u64,
    pub issued: u64,
    pub expires: u64,
    pub direct: String,
    pub onion: String,
    pub signature: String,
}

pub fn node_id(key: &str) -> Result<String> {
    let pub_bytes = hex::decode(key.trim())?;
    if pub_bytes.len() != 32 {
        return Err("publisher key must be 32 bytes".into());
    }
    Ok(hex::encode(Sha256::digest(pub_bytes)))
}

pub fn payload(p: &Advertisement) -> String {
    format!(
        "{DOMAIN}\n{}\n{}\n{}\n{}\n{}\n{}\n",
        p.public_key, p.sequence, p.issued, p.expires, p.direct, p.onion
    )
}

pub fn validate_direct(url: &str) -> Result<()> {
    if url.is_empty() {
        return Ok(());
    }
    let parsed = reqwest::Url::parse(url)?;
    let host = parsed.host_str().ok_or("direct URL missing host")?;
    if parsed.scheme() != "https"
        || parsed.username() != ""
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || parsed.path() != "/"
        || host.eq_ignore_ascii_case("localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.parse::<IpAddr>().is_ok()
    {
        return Err("registration direct origin must be public HTTPS without credentials/path/query or IP literal".into());
    }
    Ok(())
}

pub fn validate_onion(url: &str) -> Result<()> {
    if url.is_empty() {
        return Ok(());
    }
    let parsed = reqwest::Url::parse(url)?;
    let host = parsed.host_str().ok_or("onion URL missing host")?;
    let label = host
        .strip_suffix(".onion")
        .ok_or("expected .onion hostname")?;
    if parsed.scheme() != "http"
        || parsed.path() != "/"
        || parsed.username() != ""
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || label.len() != 56
        || !label
            .bytes()
            .all(|b| b.is_ascii_lowercase() || (b'2'..=b'7').contains(&b))
    {
        return Err("registration Onion origin must be a 56-character v3 .onion address".into());
    }
    Ok(())
}

/// Advances a registration sequence independently of the site's publication version.
/// Called only on the user's explicit "Register" action.
pub fn prepare(root: &Path, direct: &str, onion: &str) -> Result<Advertisement> {
    validate_direct(direct)?;
    validate_onion(onion)?;
    if direct.is_empty() && onion.is_empty() {
        return Err("at least one public network origin required".into());
    }
    let state = root.join("state");
    let key = crypto::load_identity(&state)?;
    let counter = state.join("registry-sequence");
    let next = if counter.exists() {
        fs::read_to_string(&counter)?
            .trim()
            .parse::<u64>()?
            .checked_add(1)
            .ok_or("registry sequence exhausted")?
    } else {
        1
    };
    let issued = crypto::now();
    let mut record = Advertisement {
        public_key: hex::encode(key.verifying_key().to_bytes()),
        sequence: next,
        issued,
        expires: issued + MAX_TTL,
        direct: direct.into(),
        onion: onion.into(),
        signature: String::new(),
    };
    record.signature = hex::encode(key.sign(payload(&record).as_bytes()).to_bytes());
    let tmp = state.join(".registry-sequence-next");
    fs::write(&tmp, format!("{next}\n"))?;
    fs::rename(&tmp, &counter)?;
    Ok(record)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signature, Verifier, VerifyingKey};

    #[test]
    fn signed_payload_has_stable_format() {
        let signing = ed25519_dalek::SigningKey::from_bytes(&[42u8; 32]);
        let mut p = Advertisement {
            public_key: hex::encode(signing.verifying_key().to_bytes()),
            sequence: 2,
            issued: 10,
            expires: 20,
            direct: "https://example.org/".into(),
            onion: "".into(),
            signature: "".into(),
        };
        p.signature = hex::encode(signing.sign(payload(&p).as_bytes()).to_bytes());
        let key = VerifyingKey::from_bytes(&signing.verifying_key().to_bytes()).unwrap();
        let sig = Signature::from_slice(&hex::decode(&p.signature).unwrap()).unwrap();
        assert!(key.verify(payload(&p).as_bytes(), &sig).is_ok());
        p.direct = "https://evil.org/".into();
        assert!(key.verify(payload(&p).as_bytes(), &sig).is_err());
    }
    #[test]
    fn reject_local_and_url_tricks() {
        for url in [
            "http://example.org/",
            "https://127.0.0.1/",
            "https://example.org/x",
            "https://evil@safe.org/",
            "https://localhost/",
            "https://a.local/",
            "https://example.org/?x=1",
        ] {
            assert!(validate_direct(url).is_err(), "{url}");
        }
        assert!(validate_direct("https://example.org/").is_ok());
        assert!(validate_onion("http://oops.onion/").is_err());
    }
}
