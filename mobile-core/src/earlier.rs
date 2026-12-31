// What visitors get is live/: the pages of the last Publish, signed, with the plan they were made from (.plan.json).
// Edits change only the working copy in site/ (what the editor and its preview show), so nothing is public until the
// owner publishes; the few actions that are publishes by nature (a post, a guestbook change, a friend put on the
// site) put only their own change in live/ (serve). Photos stay in site/media; the signed manifest of live/ lists
// the ones visitors may be given.
//
// Starting a new site never loses the current one. Its plan and undo history are kept as an "earlier site"
// (earlier/<id>/), and when it is online live/ keeps being served (marked with .from = its id) until the new site is
// published. Undo history stays with its own site: a new site starts with none, and bringing a site back brings its
// history with it.
use serde_json::{json, Value};
use std::{fs, path::{Path, PathBuf}, time::{SystemTime, UNIX_EPOCH}};
use ed25519_dalek::SigningKey;

// Three: a plan is a few kilobytes (its photos are not copied), and three covers "tried two other versions and
// want the first back" without a list the person has to manage.
pub(crate) const KEEP: usize = 3;
fn dir(root: &Path) -> PathBuf { root.join("earlier") }
pub(crate) fn live(root: &Path) -> PathBuf { root.join("live") }
// Marker: the site being edited is not the one visitors know (made new, or brought back while another is online).
pub(crate) fn new_marker(root: &Path) -> PathBuf { root.join("new-site") }
fn err<E: ToString>(e: E) -> String { e.to_string() }

// The pages being edited go; their photos stay.
fn remove_pages(root: &Path) -> Result<(), String> {
    let site = root.join("site");
    for file in ["index.html", "404.html", "player.js", "retro.js", "style.css", "search/index.json", "manifest.json", "feed.xml"] {
        let path = site.join(file);
        if path.exists() { fs::remove_file(path).map_err(err)?; }
    }
    for d in ["pages", "collections"] { let p = site.join(d); if p.exists() { fs::remove_dir_all(p).map_err(err)?; } }
    for p in [root.join("last-plan.json"), super::history_path(root)] { if p.exists() { fs::remove_file(p).map_err(err)?; } }
    Ok(())
}
fn served_from(root: &Path) -> String { fs::read_to_string(live(root).join(".from")).unwrap_or_default().trim().to_string() }

// Visitors get this site's own last published copy (not an earlier site's, not taken down).
pub(crate) fn serving_own(root: &Path) -> bool {
    live(root).join("manifest.json").is_file() && served_from(root).is_empty() && !new_marker(root).is_file() && !root.join("taken-down").is_file()
}
fn read_json(path: PathBuf) -> Value { fs::read(path).ok().and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or(Value::Null) }
// The plan visitors' pages were made from, when they are this site's.
pub(crate) fn served_plan(root: &Path) -> Option<Value> {
    if !serving_own(root) { return None; }
    Some(read_json(live(root).join(".plan.json"))).filter(|v| !v.is_null())
}
// The working copy differs from what visitors get. Only said of a site that is online: a site not online yet or
// taken down has nothing to compare with.
pub(crate) fn changed(root: &Path) -> bool {
    served_plan(root).is_some_and(|served| served != read_json(root.join("last-plan.json")))
}
// `plan` is the served plan, for a change of its own (a friend put on the site); the screen does not need it.
pub(crate) fn status(root: &Path) -> Result<Value, String> {
    let mut out = json!({"ok":true,"online":serving_own(root),"changed":changed(root),"earlier_online":!served_from(root).is_empty() && live(root).is_dir()});
    if let Some(plan) = served_plan(root) { out["plan"] = plan; }
    Ok(out)
}
// Every photo or video the plan names: those of the served copy are listed in its manifest.
fn media_of(value: &Value, out: &mut Vec<String>) {
    match value {
        Value::String(s) if s.starts_with("media/") => { if !out.contains(s) { out.push(s.clone()); } }
        Value::Array(items) => items.iter().for_each(|v| media_of(v, out)),
        Value::Object(map) => map.values().for_each(|v| media_of(v, out)),
        _ => {}
    }
}
// `plan` becomes what visitors get: rendered into live.next, signed, then put in place of live/ in one rename.
pub(crate) fn serve(root: &Path, key: &SigningKey, plan: &super::SitePlan) -> Result<Value, String> {
    super::validate(plan)?;
    let next = root.join("live.next");
    if next.exists() { fs::remove_dir_all(&next).map_err(err)?; }
    super::render_site(root, &next, plan)?;
    let value = super::plan_to_json(plan);
    let mut media = vec![];
    media_of(&value, &mut media);
    let mut signed = super::sign_dir(root, &next, key, &media)?;
    fs::write(next.join(".plan.json"), serde_json::to_vec_pretty(&value).map_err(err)?).map_err(err)?;
    if live(root).exists() { fs::remove_dir_all(live(root)).map_err(err)?; }
    fs::rename(&next, live(root)).map_err(err)?;
    let _ = fs::remove_file(new_marker(root));
    signed["online"] = json!(true);
    Ok(signed)
}
// A site published before live/ existed was served from site/: what is there now is frozen as its served copy.
pub(crate) fn migrate(root: &Path, key: &SigningKey) {
    if live(root).exists() || !root.join("sequence").is_file() || root.join("taken-down").is_file() || new_marker(root).is_file() || !root.join("site/index.html").is_file() { return; }
    if let Ok(plan) = super::read_plan(root) { let _ = serve(root, key, &plan); }
}

pub(crate) fn list(root: &Path) -> Result<Value, String> {
    let mut out = vec![];
    if let Ok(items) = fs::read_dir(dir(root)) {
        for item in items.flatten() {
            let id = item.file_name().to_string_lossy().to_string();
            let Ok(raw) = fs::read(item.path().join("plan.json")) else { continue };
            let plan: Value = serde_json::from_slice(&raw).unwrap_or(Value::Null);
            out.push(json!({"id":id,"title":plan["title"].as_str().unwrap_or(""),"saved":id.parse::<u64>().unwrap_or(0)}));
        }
    }
    out.sort_by_key(|v| std::cmp::Reverse(v["saved"].as_u64().unwrap_or(0)));
    let served = if live(root).is_dir() { served_from(root) } else { String::new() };
    for v in out.iter_mut() { v["online"] = json!(!served.is_empty() && v["id"] == served); }
    Ok(json!({"ok":true,"earlier":out,"kept_online":!served.is_empty()}))
}

// The current site becomes an earlier site; the phone is left with no site and no history.
pub(crate) fn set_aside(root: &Path) -> Result<Value, String> {
    let prior = super::current_snapshot(root)?;
    if !prior.is_null() {
        // Milliseconds, always above the newest kept: the order is the order they were set aside.
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(err)?.as_millis() as u64;
        let newest = list(root)?["earlier"][0]["saved"].as_u64().unwrap_or(0);
        let id = now.max(newest + 1);
        let id = id.to_string();
        // Visitors keep the site they know: its served copy is now an earlier site's.
        if serving_own(root) { fs::write(live(root).join(".from"), &id).map_err(err)?; }
        let keep = dir(root).join(&id);
        fs::create_dir_all(&keep).map_err(err)?;
        fs::write(keep.join("plan.json"), serde_json::to_vec(&prior).map_err(err)?).map_err(err)?;
        if super::history_path(root).is_file() { fs::copy(super::history_path(root), keep.join("history.json")).map_err(err)?; }
        // The oldest go first; the one still online is never dropped.
        let served = served_from(root);
        let ids: Vec<String> = list(root)?["earlier"].as_array().cloned().unwrap_or_default().iter().map(|v| v["id"].as_str().unwrap_or("").to_string()).collect();
        let mut kept = 0;
        for old in ids {
            kept += 1;
            if kept > KEEP && old != served && old != id { let _ = fs::remove_dir_all(dir(root).join(old)); }
        }
        fs::write(new_marker(root), "").map_err(err)?;
    }
    remove_pages(root)?;
    let mut out = list(root)?;
    out["set_aside"] = json!(!prior.is_null());
    Ok(out)
}

// An earlier site becomes the one being edited again; the current one (if any) takes its place among the earlier sites.
pub(crate) fn bring_back(root: &Path, id: &str) -> Result<Value, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) { return Err("That earlier site is not on this phone.".into()); }
    let keep = dir(root).join(id);
    let raw = fs::read(keep.join("plan.json")).map_err(|_| "That earlier site is not on this phone.".to_string())?;
    let value: Value = serde_json::from_slice(&raw).map_err(err)?;
    let plan: super::SitePlan = serde_json::from_value(value.clone()).map_err(|e| format!("The earlier site could not be read: {e}"))?;
    let history = fs::read(keep.join("history.json")).ok();
    set_aside(root)?;
    super::write_plan_direct(root, &plan)?;
    if live(root).is_dir() && served_from(root) == id {
        // The site visitors see is this one again: its served copy is its own, and its unpublished changes stay unpublished.
        fs::remove_file(live(root).join(".from")).map_err(err)?;
        let _ = fs::remove_file(new_marker(root));
    } else if !live(root).is_dir() && !root.join("sequence").is_file() {
        // A site that was never published is not "new" next to anything either.
        let _ = fs::remove_file(new_marker(root));
    }
    match history { Some(h) => fs::write(super::history_path(root), h).map_err(err)?, None => { let _ = fs::remove_file(super::history_path(root)); } }
    fs::remove_dir_all(keep).map_err(err)?;
    let mut out = list(root)?;
    out["plan"] = value;
    Ok(out)
}
