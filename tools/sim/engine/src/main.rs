// Runs the real PocketWeb engine on this machine.
// Reads one JSON object per line on stdin: {"id":..,"root":"/dir","action":"plan","json":"{}"}
// and answers with one line: {"id":..,"result":"<the string the engine returned>"}.
// It calls pocketweb_call, the same function the JNI entry points
// (Java_dev_pocketweb_app_MainActivity_nativeCall) wrap, so behaviour is identical.
use std::ffi::{CStr, CString};
use std::io::{BufRead, Write};

fn call(root: &str, action: &str, input: &str) -> String {
    let (r, a, i) = match (CString::new(root), CString::new(action), CString::new(input)) {
        (Ok(r), Ok(a), Ok(i)) => (r, a, i),
        _ => return "{\"error\":\"Invalid native arguments\"}".into(),
    };
    let out = pocketweb_mobile_core::pocketweb_call(r.as_ptr(), a.as_ptr(), i.as_ptr());
    if out.is_null() { return "{\"error\":\"Internal Rust error\"}".into(); }
    let text = unsafe { CStr::from_ptr(out) }.to_string_lossy().into_owned();
    pocketweb_mobile_core::pocketweb_free(out);
    text
}

fn main() {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() { continue; }
        let msg: serde_json::Value = match serde_json::from_str(&line) { Ok(v) => v, Err(_) => continue };
        let result = call(
            msg["root"].as_str().unwrap_or(""),
            msg["action"].as_str().unwrap_or(""),
            msg["json"].as_str().unwrap_or(""),
        );
        let reply = serde_json::json!({"id": msg["id"], "result": result});
        let _ = writeln!(stdout, "{}", reply);
        let _ = stdout.flush();
    }
}
