//! Ed25519 publisher identity and signed, versioned SHA-256 manifest.
use crate::Result;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand_core::OsRng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs::{self, OpenOptions},
    io::Write,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

pub const MANIFEST_PATH: &str = "manifest.json";
const FORMAT: &str = "pocketweb-manifest-v1";
const DOMAIN: &[u8] = b"PocketWeb signed manifest v1\0";
const VALIDITY: u64 = 7 * 24 * 60 * 60;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Payload {
    pub format: String,
    pub sequence: u64,
    pub valid_from: u64,
    pub valid_until: u64,
    pub public_key: String,
    pub files: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedManifest {
    pub payload: Payload,
    pub signature: String,
}

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn hash(data: &[u8]) -> String {
    hex::encode(Sha256::digest(data))
}

pub fn init_identity(state: &Path) -> Result<()> {
    fs::create_dir_all(state)?;
    private_dir(state)?;
    let secret_path = state.join("identity.key");
    if !secret_path.exists() {
        let key = SigningKey::generate(&mut OsRng);
        write_new_private(&secret_path, &key.to_bytes())?;
        fs::write(
            state.join("identity.pub"),
            hex::encode(key.verifying_key().to_bytes()) + "\n",
        )?;
        write_new_private(&state.join("sequence"), b"0\n")?;
    } else {
        let key = load_identity(state)?;
        if !state.join("identity.pub").exists() {
            fs::write(
                state.join("identity.pub"),
                hex::encode(key.verifying_key().to_bytes()) + "\n",
            )?;
        }
    }
    Ok(())
}

fn write_new_private(path: &Path, data: &[u8]) -> Result<()> {
    let mut opt = OpenOptions::new();
    opt.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opt.mode(0o600);
    }
    let mut file = opt.open(path)?;
    file.write_all(data)?;
    file.sync_all()?;
    Ok(())
}

pub fn private_dir(dir: &Path) -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0o700))?;
    }
    Ok(())
}

pub fn load_identity(state: &Path) -> Result<SigningKey> {
    let bytes = fs::read(state.join("identity.key"))?;
    let key: [u8; 32] = bytes
        .try_into()
        .map_err(|_| "identity.key must contain exactly 32 bytes")?;
    let identity = SigningKey::from_bytes(&key);
    let pinned = fs::read_to_string(state.join("identity.pub"))?;
    if pinned.trim() != hex::encode(identity.verifying_key().to_bytes()) {
        return Err("identity.pub differs from identity.key; refusing to sign".into());
    }
    Ok(identity)
}

pub fn read_public_key(path: &Path) -> Result<VerifyingKey> {
    let contents = fs::read_to_string(path)?;
    let bytes = hex::decode(contents.trim())?;
    let bytes: [u8; 32] = bytes
        .try_into()
        .map_err(|_| "Ed25519 public key must be 32 bytes")?;
    Ok(VerifyingKey::from_bytes(&bytes)?)
}

fn signable(payload: &Payload) -> Result<Vec<u8>> {
    let mut data = DOMAIN.to_vec();
    data.extend(serde_json::to_vec(payload)?);
    Ok(data)
}

pub fn sign(
    sequence: u64,
    key: &SigningKey,
    files: BTreeMap<String, String>,
) -> Result<SignedManifest> {
    if sequence == 0 {
        return Err("sequence must be positive".into());
    }
    let at = now();
    let payload = Payload {
        format: FORMAT.to_string(),
        sequence,
        valid_from: at,
        valid_until: at + VALIDITY,
        public_key: hex::encode(key.verifying_key().to_bytes()),
        files,
    };
    let signature = key.sign(&signable(&payload)?);
    Ok(SignedManifest {
        payload,
        signature: hex::encode(signature.to_bytes()),
    })
}

/// Verify publisher identity, freshness, signed file map, and rollback sequence.
/// The key MUST have been pinned from a separate, trusted channel.
pub fn verify(manifest: &SignedManifest, pinned: &VerifyingKey, floor: u64, at: u64) -> Result<()> {
    let p = &manifest.payload;
    if p.format != FORMAT || p.sequence < floor || p.sequence == 0 {
        return Err("unsupported manifest or rollback detected".into());
    }
    if p.valid_from > at.saturating_add(300)
        || p.valid_until < at
        || p.valid_until < p.valid_from
        || p.valid_until.saturating_sub(p.valid_from) > 30 * 24 * 3600
    {
        return Err("manifest expired or its timestamp is invalid".into());
    }
    if p.public_key != hex::encode(pinned.to_bytes()) {
        return Err("manifest publisher key does not match pinned key".into());
    }
    for (path, digest) in &p.files {
        if path.starts_with('/')
            || path.is_empty()
            || path
                .split('/')
                .any(|s| s.starts_with('.') || s.is_empty() || s == "..")
            || digest.len() != 64
            || !digest.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("invalid path or hash inside manifest".into());
        }
    }
    let raw = hex::decode(&manifest.signature)?;
    let raw: [u8; 64] = raw
        .try_into()
        .map_err(|_| "invalid Ed25519 signature size")?;
    pinned.verify(&signable(p)?, &Signature::from_bytes(&raw))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn signature_and_expiry_and_tampering() {
        let k = SigningKey::generate(&mut OsRng);
        let mut files = BTreeMap::new();
        files.insert("index.html".into(), hash(b"hello"));
        let signed = sign(3, &k, files).unwrap();
        assert!(verify(&signed, &k.verifying_key(), 3, now()).is_ok());
        assert!(verify(&signed, &k.verifying_key(), 4, now()).is_err());
        assert!(verify(&signed, &k.verifying_key(), 0, now() + 8 * 24 * 3600).is_err());
        let other = SigningKey::generate(&mut OsRng);
        assert!(verify(&signed, &other.verifying_key(), 0, now()).is_err());
        let mut mutated = signed.clone();
        mutated
            .payload
            .files
            .insert("index.html".into(), hash(b"evil"));
        assert!(verify(&mutated, &k.verifying_key(), 0, now()).is_err());
    }
}
