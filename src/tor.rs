//! Tor v3 Onion service (publisher) and SOCKS5 proxy (visitor).
use crate::Result;
use std::{
    fs,
    net::SocketAddr,
    path::Path,
    process::{Command, Stdio},
};

fn quote_path(path: &Path) -> Result<String> {
    let path = path.to_str().ok_or("Tor state path must be UTF-8")?;
    if path.contains(['\n', '\r', '\0', '"']) {
        return Err("unsafe path for Tor configuration".into());
    }
    Ok(format!("\"{path}\""))
}

fn private_dir(path: &Path) -> Result<()> {
    fs::create_dir_all(path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o700))?;
    }
    Ok(())
}

/// Runs the system tor executable in the foreground; it is not embedded in Rust.
pub fn run(state: &Path, socks: SocketAddr, forward: Option<SocketAddr>) -> Result<()> {
    if !socks.ip().is_loopback() {
        return Err("Tor SOCKS5 must listen on loopback".into());
    }
    if forward.is_some_and(|addr| !addr.ip().is_loopback()) {
        return Err("Onion target must be a loopback-bound publisher".into());
    }
    private_dir(state)?;
    let root = state.canonicalize()?;
    let data = root.join("data");
    private_dir(&data)?;
    let mut config = format!(
        "DataDirectory {}\nSOCKSPort {}\nClientOnly {}\n",
        quote_path(&data)?,
        socks,
        if forward.is_some() { 0 } else { 1 },
    );
    if let Some(forward) = forward {
        let onion = root.join("onion");
        private_dir(&onion)?;
        config.push_str(&format!(
            "HiddenServiceDir {}\nHiddenServiceVersion 3\nHiddenServicePort 80 {}\n",
            quote_path(&onion)?,
            forward,
        ));
        println!("After Tor bootstraps, read {}/hostname", onion.display());
        println!("Do NOT share the private keys under {}", onion.display());
    }
    let config_path = root.join("torrc");
    fs::write(&config_path, config)?;
    println!("Starting Tor with {}", config_path.display());
    let status = Command::new("tor")
        .arg("-f")
        .arg(&config_path)
        .stdin(Stdio::null())
        .status()
        .map_err(|e| format!("could not launch tor: {e}. Install with: pkg install tor"))?;
    if !status.success() {
        return Err(format!("tor exited unsuccessfully: {status}").into());
    }
    Ok(())
}
