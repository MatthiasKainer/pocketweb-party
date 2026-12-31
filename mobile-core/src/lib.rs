#![allow(clippy::not_unsafe_ptr_arg_deref)]
//! PocketWeb's offline-first mobile engine. Native LLM output is untrusted structured data:
//! Rust validates it, escapes text, generates an actual multipage HTML site, and signs it.
mod design;
mod earlier;
mod edit_tools;
mod kit_rows;
mod presets;
mod retro;
mod words;
use words::Words;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand_core::OsRng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    ffi::{c_char, CStr, CString},
    fs,
    io::Write,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

const SCHEMA: &str = "pocketweb.site.v2";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct DesignTokens {
    #[serde(default, skip_serializing_if = "Option::is_none")] background: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] foreground: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] accent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] card: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] soft: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] font: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] layout: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] radius: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] spacing: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] motion: Option<String>,
    #[serde(default, skip_serializing_if = "design::Styles::is_empty")] styles: design::Styles,
}
fn validate_tokens(t:&DesignTokens)->Result<(),String>{
    for v in [&t.background,&t.foreground,&t.accent,&t.card,&t.soft].into_iter().flatten(){
        if v.len()!=7 || !v.starts_with('#') || !v[1..].bytes().all(|c|c.is_ascii_hexdigit()){
            return Err("Design color must be #RRGGBB".into());
        }
    }
    if let Some(v)=&t.font { if !matches!(v.as_str(),"serif"|"sans"|"mono"){return Err("Invalid design font".into())} }
    if let Some(v)=&t.layout { if !presets::valid_layout(v){return Err("Invalid design layout".into())} }
    if let Some(v)=&t.radius { if !matches!(v.as_str(),"sharp"|"soft"|"round"){return Err("Invalid corner style".into())} }
    if let Some(v)=&t.spacing { if !matches!(v.as_str(),"compact"|"normal"|"airy"){return Err("Invalid spacing".into())} }
    if let Some(v)=&t.motion { if !matches!(v.as_str(),"none"|"gentle"|"playful"){return Err("Invalid motion token".into())} }
    Ok(())
}
fn readable_ink(ink:&str,bg:&str)->String{
    fn luminance(hex:&str)->f64{
        let channel=|i:usize|{
            let x=u8::from_str_radix(&hex[i..i+2],16).unwrap_or(0) as f64/255.0;
            if x<=0.04045{x/12.92}else{((x+0.055)/1.055).powf(2.4)}
        };
        0.2126*channel(1)+0.7152*channel(3)+0.0722*channel(5)
    }
    let a=luminance(ink);
    let b=luminance(bg);
    if (a.max(b)+0.05)/(a.min(b)+0.05)>=4.5{return ink.into();}
    if b>0.179{"#000000".into()}else{"#ffffff".into()}
}
fn design_css(t:&DesignTokens,theme:&str)->String {
    let mut rules=Vec::<String>::new();
    if let Some(x)=&t.background{rules.push(format!("--bg:{x}"))}
    if let Some(x)=&t.foreground{rules.push(format!("--ink:{x}"))}
    if let Some(x)=&t.accent{rules.push(format!("--accent:{x}"))}
    if let Some(x)=&t.card{rules.push(format!("--card:{x}"))}
    if let Some(x)=&t.soft{rules.push(format!("--soft:{x}"))}
    let (_,ink,accent,soft,card)=palette(theme);
    let ink=t.foreground.as_deref().unwrap_or(ink);
    rules.push(format!("--card-ink:{}",readable_ink(ink,t.card.as_deref().unwrap_or(card))));
    rules.push(format!("--soft-ink:{}",readable_ink(ink,t.soft.as_deref().unwrap_or(soft))));
    rules.push(format!("--card-label:{}",readable_ink(t.accent.as_deref().unwrap_or(accent),t.card.as_deref().unwrap_or(card))));
    let mut css=if rules.is_empty(){String::new()}else{format!(":root{{{}}}",rules.join(";"))};
    if let Some(x)=&t.font{
        let font=match x.as_str(){"serif"=>"Georgia,serif","mono"=>"ui-monospace,monospace",_=>"system-ui,sans-serif"};
        css.push_str(&format!("h1,.section-heading,.feature h2{{font-family:{font}}}"));
    }
    if t.layout.as_deref()==Some("stack"){css.push_str(".grid{grid-template-columns:1fr}.hero{grid-template-columns:1fr}");}
    css.push_str(include_str!("layout-published.css"));
    if let Some(x)=&t.radius{
        let value=match x.as_str(){"sharp"=>"0","round"=>"28px",_=>"12px"};
        css.push_str(&format!(".feature,.art,.links a,.section-photo,.gallery img,.section-video,.contact-card{{border-radius:{value}}}"));
    }
    if let Some(x)=&t.spacing{
        let pad=match x.as_str(){"compact"=>"18px","airy"=>"42px",_=>"28px"};
        css.push_str(&format!(".feature{{padding:{pad}}}"));
    }
    match t.motion.as_deref(){
        Some("gentle")=>css.push_str(".feature{animation:pw-rise .55s ease-out both}.hero{animation:pw-rise .65s ease-out both}@keyframes pw-rise{from{opacity:.3;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}"),
        Some("playful")=>css.push_str(".feature{animation:pw-pop .65s cubic-bezier(.2,.9,.2,1.2) both}@keyframes pw-pop{from{opacity:.3;transform:scale(.94)}to{opacity:1;transform:scale(1)}}"),
        _=>{}
    }
    if matches!(t.motion.as_deref(),Some("gentle"|"playful")){
        css.push_str("@media(prefers-reduced-motion:reduce){.feature,.hero{animation:none!important}}");
    }
    css
}
#[derive(Debug, Default, Serialize, Deserialize)]
struct SiteHistory {
    #[serde(default)] undo: Vec<Value>,
    #[serde(default)] redo: Vec<Value>,
}
const HISTORY_LIMIT: usize = 24;
fn history_path(root: &Path) -> std::path::PathBuf { root.join("edit-history.json") }
fn history_load(root: &Path) -> Result<SiteHistory, String> {
    let p=history_path(root);
    if !p.exists(){return Ok(SiteHistory::default());}
    let hist: SiteHistory=serde_json::from_slice(&fs::read(p).map_err(|e|e.to_string())?)
        .map_err(|e|format!("Saved undo history is invalid: {e}"))?;
    if hist.undo.len()>HISTORY_LIMIT||hist.redo.len()>HISTORY_LIMIT {
        return Err("Undo history is too large".into());
    }
    Ok(hist)
}
fn history_save(root: &Path,h:&SiteHistory)->Result<(),String>{
    let bytes=serde_json::to_vec(h).map_err(|e|e.to_string())?;
    let path=history_path(root);
    let tmp=root.join("edit-history.tmp");
    fs::write(&tmp,bytes).map_err(|e|e.to_string())?;
    fs::rename(tmp,path).map_err(|e|e.to_string())
}
fn remember(stack: &mut Vec<Value>, snapshot:Value) {
    stack.push(snapshot);
    if stack.len()>HISTORY_LIMIT {stack.remove(0);}
}
fn current_snapshot(root:&Path)->Result<Value,String>{
    let p=root.join("last-plan.json");
    if !p.exists(){return Ok(Value::Null);}
    serde_json::from_slice(&fs::read(p).map_err(|e|e.to_string())?)
        .map_err(|e|format!("Saved website is invalid: {e}"))
}
// Undo stops at the first version of the site: going further back would leave no site and drop the person out of the editor.
// Starting over is "Start new" in the menu.
fn can_undo(h:&SiteHistory)->bool { h.undo.last().is_some_and(|v|!v.is_null()) }
fn undo_or_redo(root:&Path,undo:bool)->Result<Value,String>{
    let mut h=history_load(root)?;
    if undo && !h.undo.is_empty() && !can_undo(&h) {
        return Err("This is how your site started, there is nothing earlier to go back to. To start over, use Start new in the menu.".into());
    }
    let prev=(if undo {h.undo.pop()}else{h.redo.pop()})
        .ok_or(if undo {"Nothing to undo"}else{"Nothing to redo"})?;
    let current=current_snapshot(root)?;
    if prev.is_null(){
        // Preserve media bytes for redo. Remove the live entrypoint and plan.
        let site=root.join("site");
        for relative in ["index.html","style.css","search/index.json","manifest.json"] {
            let path=site.join(relative);
            if path.exists(){fs::remove_file(path).map_err(|e|e.to_string())?;}
        }
        let pages=site.join("pages");
        if pages.exists(){fs::remove_dir_all(pages).map_err(|e|e.to_string())?;}
        let collections=root.join("site/collections");
        if collections.exists(){fs::remove_dir_all(collections).map_err(|e|e.to_string())?;}
        let plan=root.join("last-plan.json");
        if plan.exists(){fs::remove_file(plan).map_err(|e|e.to_string())?;}
    }else{
        let plan:SitePlan=serde_json::from_value(prev).map_err(|e|format!("Undo snapshot invalid: {e}"))?;
        write_plan_direct(root,&plan)?;
    }
    if undo{remember(&mut h.redo,current)}else{remember(&mut h.undo,current)}
    history_save(root,&h)?;
    Ok(json!({"ok":true,"undone":undo,"can_undo":can_undo(&h),"can_redo":!h.redo.is_empty()}))
}

#[derive(Debug, Serialize, Deserialize)]
struct SitePlan {
    schema: String,
    title: String,
    tagline: String,
    #[serde(default)]
    theme: String,
    pages: Vec<Page>,
    #[serde(default)] design: DesignTokens,
    // Document language (BCP 47, e.g. "de"); empty means English.
    #[serde(default, skip_serializing_if = "String::is_empty")] lang: String,
    // Owner-written descriptions of photos and videos, by media path. Used as `alt` / video label.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")] alt: BTreeMap<String, String>,
    // The owner's own photo at the top of the home page, in place of the drawn shapes.
    #[serde(default, skip_serializing_if = "Option::is_none")] cover: Option<String>,
    // The country calling code of the owner's phone numbers ("43"), from the directory listing or asked once: a WhatsApp
    // link needs it for a number written the national way ("0664 555 1234").
    #[serde(default, skip_serializing_if = "String::is_empty")] phone_country: String,
    // The sign before the site's name: none means the "✳", "" means no sign, else the owner's letter or emoji.
    #[serde(default, skip_serializing_if = "Option::is_none")] mark: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Page {
    slug: String,
    title: String,
    heading: String,
    intro: String,
    #[serde(default)]
    sections: Vec<Section>,
    #[serde(default, skip_serializing_if = "design::Styles::is_empty")] styles: design::Styles,
    #[serde(default, skip_serializing_if = "Option::is_none")] parent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] content_type: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] guests: Vec<Guest>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Guest { name: String, text: String, at: u64, #[serde(default)] from: String, #[serde(default)] link: String }
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Section {
    title: String,
    text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    image: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    video: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    images: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    kind: String,
    // Rows of the business kit sections: buttons, hours and prices.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    rows: Vec<Vec<String>>,
    #[serde(default, skip_serializing_if = "design::Styles::is_empty")] styles: design::Styles,
}
#[derive(Serialize)]
struct ManifestPayload {
    format: String,
    sequence: u64,
    valid_from: u64,
    valid_until: u64,
    public_key: String,
    files: BTreeMap<String, String>,
}
fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
/// Editor marks the owner can apply: **bold**, *italic*, and [label](http://…).
/// Everything else stays escaped, so model text cannot inject markup.
fn inline_html(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '*' && i + 1 < chars.len() && chars[i + 1] == '*' {
            if let Some(end) = find_delim(&chars, i + 2, '*', true) {
                let inner: String = chars[i + 2..end].iter().collect();
                if !inner.is_empty() && !inner.contains('\n') {
                    out.push_str("<strong>");
                    out.push_str(&escape(&inner));
                    out.push_str("</strong>");
                    i = end + 2;
                    continue;
                }
            }
        }
        if chars[i] == '*' {
            if let Some(end) = (i + 1..chars.len()).find(|&j| chars[j] == '*') {
                let inner: String = chars[i + 1..end].iter().collect();
                if !inner.is_empty() && !inner.contains('\n') && !inner.contains('*') {
                    out.push_str("<em>");
                    out.push_str(&escape(&inner));
                    out.push_str("</em>");
                    i = end + 1;
                    continue;
                }
            }
        }
        if chars[i] == '[' {
            if let Some(close) = (i + 1..chars.len()).find(|&j| chars[j] == ']') {
                if close + 1 < chars.len() && chars[close + 1] == '(' {
                    if let Some(end) = (close + 2..chars.len()).find(|&j| chars[j] == ')') {
                        let label: String = chars[i + 1..close].iter().collect();
                        let href: String = chars[close + 2..end].iter().collect();
                        if !label.is_empty() && safe_link(&href) {
                            out.push_str("<a href=\"");
                            out.push_str(&escape(&href));
                            out.push_str("\">");
                            out.push_str(&escape(&label));
                            out.push_str("</a>");
                            i = end + 1;
                            continue;
                        }
                    }
                }
            }
        }
        out.push_str(&escape(&chars[i].to_string()));
        i += 1;
    }
    out
}
fn find_delim(chars: &[char], start: usize, mark: char, pair: bool) -> Option<usize> {
    let mut j = start;
    while j < chars.len() {
        if chars[j] == '\n' { return None; }
        if chars[j] == mark && (!pair || (j + 1 < chars.len() && chars[j + 1] == mark)) {
            return Some(j);
        }
        j += 1;
    }
    None
}
fn safe_link(url: &str) -> bool {
    let rest = match url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")) {
        Some(rest) => rest,
        None => return false,
    };
    !rest.is_empty()
        && rest.len() <= 300
        && rest.chars().all(|c| c.is_ascii_alphanumeric() || ".-_~:/?#[]@!$&'()*+,;=%".contains(c))
}
fn validate_text(text: &str, limit: usize, label: &str) -> Result<(), String> {
    if text.is_empty() || text.chars().count() > limit || text.contains('\0') {
        return Err(format!("Invalid {label} (must contain 1–{limit} characters)"));
    }
    Ok(())
}
fn clip_chars(text: &str, limit: usize, fallback: &str) -> String {
    let cleaned: String = text.chars().filter(|c| *c != '\0').collect();
    let trimmed = cleaned.trim();
    let source = if trimmed.is_empty() { fallback } else { trimmed };
    let cut: String = source.chars().take(limit).collect();
    let cut = cut.trim().to_string();
    if cut.is_empty() { fallback.chars().take(limit).collect() } else { cut }
}
// Like clip_chars, but a cut falls between words and is marked with "…".
fn clip_words(text: &str, limit: usize, fallback: &str) -> String {
    let whole = clip_chars(text, usize::MAX, fallback);
    if whole.chars().count() <= limit { return whole; }
    let cut: String = whole.chars().take(limit - 1).collect();
    let cut = match cut.rfind(char::is_whitespace) { Some(n) if n > limit / 2 => &cut[..n], _ => cut.as_str() };
    format!("{}…", cut.trim_end_matches(|c: char| c.is_whitespace() || ",;:-".contains(c)))
}
fn slugify_page(raw: &str) -> String {
    let mut out = String::new();
    let mut hyphen = false;
    for c in raw.chars() {
        let c = c.to_ascii_lowercase();
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            if out.len() >= 28 { break; }
            out.push(c);
            hyphen = false;
        } else if !out.is_empty() && !hyphen {
            out.push('-');
            hyphen = true;
        }
    }
    while out.ends_with('-') { out.pop(); }
    out
}
fn normalize_theme(theme: &str) -> String {
    let t = theme.trim().to_ascii_lowercase();
    if t.is_empty() || presets::palette(&t).is_some() { return t; }
    if t.contains("dark") || t.contains("night") { return "night".into(); }
    if t.contains("warm") || t.contains("cozy") { return "warm".into(); }
    if t.contains("minimal") || t.contains("plain") { return "minimal".into(); }
    "editorial".into()
}
fn clean_color(value: &mut Option<String>) {
    let Some(raw) = value.clone() else { return };
    let mut s = raw.trim().to_ascii_lowercase();
    if !s.starts_with('#') && s.len() == 6 && s.bytes().all(|c| c.is_ascii_hexdigit()) {
        s = format!("#{s}");
    }
    if s.len() == 4 && s.starts_with('#') && s.as_bytes()[1..].iter().all(|c| c.is_ascii_hexdigit()) {
        let b = s.as_bytes();
        s = format!("#{}{}{}{}{}{}", b[1] as char, b[1] as char, b[2] as char, b[2] as char, b[3] as char, b[3] as char);
    }
    if s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|c| c.is_ascii_hexdigit()) {
        *value = Some(s);
    } else {
        *value = None;
    }
}
fn keep_token(value: &mut Option<String>, allowed: &[&str]) {
    if let Some(raw) = value.clone() {
        let name = raw.trim().to_ascii_lowercase();
        if allowed.contains(&name.as_str()) { *value = Some(name); } else { *value = None; }
    }
}
fn repair_tokens(t: &mut DesignTokens) {
    clean_color(&mut t.background);
    clean_color(&mut t.foreground);
    clean_color(&mut t.accent);
    keep_token(&mut t.font, &["serif", "sans", "mono"]);
    if let Some(layout)=t.layout.as_mut(){*layout=layout.trim().to_ascii_lowercase();}
    if t.layout.as_deref().is_some_and(|id|!presets::valid_layout(id)){t.layout=None;}
    keep_token(&mut t.radius, &["sharp", "soft", "round"]);
    keep_token(&mut t.spacing, &["compact", "normal", "airy"]);
    keep_token(&mut t.motion, &["none", "gentle", "playful"]);
}
/// Models often name a page "Selected Projects" twice. Make those names safe
/// instead of throwing the whole site away.
fn repair_generated(plan: &mut SitePlan) {
    plan.theme = normalize_theme(&plan.theme);
    plan.title = clip_chars(&plan.title, 90, "My PocketWeb");
    plan.tagline = clip_chars(&plan.tagline, 240, "");
    repair_tokens(&mut plan.design);
    if plan.pages.len() > 6 { plan.pages.truncate(6); }
    // Initial model generation cannot create child pages; content uses its own tools.
    for p in &mut plan.pages{p.parent=None;p.content_type=None;}
    let reserved = ["pages", "search", "assets", "style", "manifest", "collections"];
    let mut seen = HashSet::new();
    // Menu names already in use: the site's own name and "Home" count as taken.
    let mut titles: HashSet<String> = [plan.title.trim().to_lowercase(), "home".into()].into();
    for (i, page) in plan.pages.iter_mut().enumerate() {
        let mut base = slugify_page(&page.slug);
        if base.is_empty() { base = slugify_page(&page.title); }
        if base.is_empty() { base = if i == 0 { "home".into() } else { "page".into() }; }
        if reserved.contains(&base.as_str()) { base = format!("{base}-page"); }
        let mut slug = base.clone();
        let mut n = 2u32;
        while seen.contains(&slug) {
            slug = format!("{base}-{n}");
            n += 1;
            if n > 40 { slug = format!("page-{i}"); break; }
        }
        seen.insert(slug.clone());
        page.slug = slug;
        page.title = clip_chars(&page.title, 70, "Page");
        let heading_fallback = page.title.clone();
        page.heading = clip_chars(&page.heading, 110, &heading_fallback);
        // Two menu entries with one name cannot be told apart: fall back to the heading, then the slug.
        let fresh = titles.insert(page.title.trim().to_lowercase());
        if !fresh && page.slug != "home" {
            let mut from_slug = page.slug.replace('-', " ");
            if let Some(first) = from_slug.get_mut(0..1) { first.make_ascii_uppercase(); }
            let heading = clip_chars(&page.heading, 70, &from_slug);
            page.title = if titles.contains(&heading.trim().to_lowercase()) { from_slug } else { heading };
            titles.insert(page.title.trim().to_lowercase());
        }
        page.intro = clip_chars(&page.intro, 480, "");
        let mut content = 0;
        page.sections.retain(|s| retro::is_toy(&s.kind) || { content += 1; content <= 5 });
        for section in &mut page.sections {
            section.title = clip_chars(&section.title, 100, "");
            section.text = clip_chars(&section.text, 950, "");
            if section.image.as_deref().is_some_and(|path| validate_media_path(path, false).is_err()) {
                section.image = None;
            }
            if section.video.as_deref().is_some_and(|path| validate_media_path(path, true).is_err()) {
                section.video = None;
            }
            section.images.retain(|path| validate_media_path(path, false).is_ok());
            if section.images.len() > 12 { section.images.truncate(12); }
            if !known_kind(&section.kind) {
                section.kind.clear();
            }
            // A bad row is left out; a kind that needs all its rows (the week) or one choice loses them all.
            if !matches!(section.kind.as_str(), "hours" | "callback") { let kind = section.kind.clone(); section.rows.retain(|r| check_rows(&kind, std::slice::from_ref(r)).is_ok()); }
            let max = match section.kind.as_str() { "buttons" => 8, "prices" => 60, "links" => 12, "numbers" => 6, "dates" => 30, "quotes" => 12, "questions" | "timeline" => 20, "timetable" => 40, _ => 0 };
            if max > 0 && section.rows.len() > max { section.rows.truncate(max); }
            if check_rows(&section.kind, &section.rows).is_err() { section.rows.clear(); }
        }
    }
}
fn known_kind(kind: &str) -> bool {
    matches!(kind, "" | "text" | "gallery" | "contact" | "collection" | "prose" | "buttons" | "hours" | "prices" | "callback") || kit_rows::KINDS.contains(&kind)
}
fn validate(plan: &SitePlan) -> Result<(), String> {
    if plan.schema != SCHEMA {
        return Err("This generation format is not supported. Please regenerate.".into());
    }
    validate_text(&plan.title, 90, "site name")?;
    if plan.mark.as_deref().is_some_and(|m| m.chars().count() > 12 || m.contains(['<', '>'])) { return Err("The sign before the name is one letter, sign or emoji.".into()); }
    // The line under the name, a page's lead and a section's words may be empty: what is not there is not shown.
    if !plan.tagline.is_empty() { validate_text(&plan.tagline, 240, "site introduction")?; }
    if !plan.theme.is_empty() && presets::palette(&plan.theme).is_none() {
        return Err("Unknown color theme".into());
    }
    let roots=plan.pages.iter().filter(|p|p.parent.is_none()).count();
    if roots<1||own_pages(plan)>6||roots>6+AUTOMATIC.len()||plan.pages.len()>208 {
        return Err("A site has one to six pages in its menu and up to 200 posts. Remove a page or a post first.".into());
    }
    validate_tokens(&plan.design)?;
    design::validate(&plan.design.styles,"site")?;
    if let Some(cover)=&plan.cover{validate_media_path(cover,false)?;}
    if !plan.lang.is_empty()&&!lang_ok(&plan.lang){return Err("Invalid language code.".into())}
    if !plan.phone_country.is_empty()&&!(plan.phone_country.len()<=3&&plan.phone_country.bytes().all(|b|b.is_ascii_digit())&&!plan.phone_country.starts_with('0')){return Err("A country calling code is one to three digits, for example 43.".into())}
    if plan.alt.len()>400{return Err("Too many photo descriptions.".into())}
    for (path,text) in &plan.alt{
        if path.ends_with(".mp4"){validate_media_path(path,true)?}else{validate_media_path(path,false)?}
        validate_text(text,300,"photo description")?;
    }
    let mut seen = HashSet::new();
    for page in &plan.pages {
        let slug = &page.slug;
        if slug.is_empty()
            || slug.len() > 35
            || !slug.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
            || matches!(slug.as_str(), "pages" | "search" | "assets" | "style" | "manifest" | "collections")
            || !seen.insert(slug)
        {
            return Err(format!("The page name “{slug}” is duplicated or not allowed."));
        }
        design::validate(&page.styles,"page")?;
        validate_text(&page.title, 70, "navigation title")?;
        validate_text(&page.heading, 110, "page heading")?;
        if !page.intro.is_empty() { validate_text(&page.intro, 480, "page introduction")?; }
        let collections=page.sections.iter().filter(|s|s.kind=="collection").count();
        let toys=page.sections.iter().filter(|s|retro::is_toy(&s.kind)).count();
        if toys>retro::MOST { return Err("This page has all the toys it can hold.".into()); }
        if collections>1 || page.sections.len()-collections-toys>5 {
            return Err("A page can hold five content sections and one collection.".into());
        }
        if let Some(parent)=&page.parent{
            if page.slug=="home"||parent==slug||!plan.pages.iter().any(|p|p.slug==*parent&&p.parent.is_none()&&p.sections.iter().any(|s|s.kind=="collection")){
                return Err("A content page needs a navigation page with a collection.".into());
            }
            if collections!=0{return Err("Content pages cannot contain another collection.".into())}
            if !page.content_type.as_deref().is_some_and(|t|!t.is_empty()&&t.len()<=40&&t.bytes().all(|c|c.is_ascii_lowercase()||c==b'-')){
                return Err("Invalid content page type.".into());
            }
        }else if page.content_type.is_some(){return Err("Only content pages have a content type.".into())}
        for section in &page.sections {
            design::validate(&section.styles,"section")?;
            // A section may have no heading: words added by hand need not be given one.
            if !section.title.is_empty(){validate_text(&section.title, 100, "section heading")?;}
            if !section.text.is_empty() { validate_text(&section.text, 950, "section text")?; }
            if let Some(image) = &section.image { validate_media_path(image, false)?; }
            if let Some(video) = &section.video { validate_media_path(video, true)?; }
            if section.images.len() > 12 { return Err("A gallery can hold up to 12 photos".into()); }
            for image in &section.images { validate_media_path(image, false)?; }
            if !known_kind(&section.kind) {
                return Err("Unknown section type".into());
            }
            check_rows(&section.kind, &section.rows)?;
        }
    }
    Ok(())
}
// A plausible BCP 47 tag: letters, digits and hyphens, a letter first, short subtags.
fn lang_ok(tag: &str) -> bool {
    tag.len() <= 35 && tag.bytes().next().is_some_and(|c| c.is_ascii_alphabetic())
        && tag.split('-').all(|part| !part.is_empty() && part.len() <= 8 && part.bytes().all(|c| c.is_ascii_alphanumeric()))
}
fn lang_of(plan: &SitePlan) -> &str { if lang_ok(&plan.lang) { &plan.lang } else { "en" } }
// The engine's own words ("Skip to main content", "Explore", ...) in the site's language (mobile-core/i18n).
fn words(plan: &SitePlan) -> Words { Words::of(lang_of(plan)) }
// A site in a language the engine has no words for gets them in English: marked as such.
fn english(plan: &SitePlan) -> &'static str { if lang_of(plan).split(['-', '_']).next().is_some_and(|l| l.eq_ignore_ascii_case(words(plan).lang)) { "" } else { " lang=\"en\"" } }
// Pages the app makes by itself (Posts on the first post, Guestbook when it is turned on) do not count toward the six.
const AUTOMATIC: [&str; 2] = ["posts", "guestbook"];
pub(crate) fn own_pages(plan: &SitePlan) -> usize { plan.pages.iter().filter(|p| p.parent.is_none() && !AUTOMATIC.contains(&p.slug.as_str())).count() }
fn validate_media_path(value: &str, video: bool) -> Result<(), String> {
    let ext = if video { ".mp4" } else { ".jpg" };
    if !value.starts_with("media/") || value.len() > 80 || !value.ends_with(ext)
        || !value["media/".len()..value.len()-ext.len()].bytes()
            .all(|v| v.is_ascii_alphanumeric() || v == b'-')
    { return Err("Invalid local media path".into()); }
    Ok(())
}

fn palette(name: &str) -> (&'static str, &'static str, &'static str, &'static str, &'static str) {
    presets::palette(name).unwrap_or_else(||presets::palette("editorial").unwrap())
}
// The page's own rules are in base-published.css; the editor's layout-editor.css is generated from it and from
// layout-published.css (generate-design.cjs), so the editor draws the page with the same rules.
fn css(theme: &str) -> String {
    let (bg, ink, accent, soft, card) = palette(theme);
    format!(":root{{--bg:{bg};--ink:{ink};--accent:{accent};--soft:{soft};--card:{card}}}{}", include_str!("base-published.css"))
}
fn nav(plan: &SitePlan, active: &str) -> String {
    let mut out = String::new();
    let active=plan.pages.iter().find(|p|p.slug==active).and_then(|p|p.parent.as_deref()).unwrap_or(active);
    for page in plan.pages.iter().filter(|p|p.parent.is_none()&&(kit_rows::page_shown(plan,p)||p.slug==active)) {
        let home=plan.pages.iter().find(|p|p.slug=="home").unwrap_or(&plan.pages[0]);
        let href = if page.slug == home.slug { "/".to_string() } else { format!("/pages/{}.html", page.slug) };
        out.push_str(&format!(
            "<a href=\"{}\" {}>{}</a>",
            href,
            if page.slug == active { "aria-current=\"page\"" } else { "" },
            escape(&page.title)
        ));
    }
    // "Explore" is listed only on discover.html itself (the owner's app opens it): a site's own menu does not send its visitors to other sites.
    if active=="discover"{out.push_str(&format!("<a href=\"/discover.html\"{} aria-current=\"page\">{}</a>",english(plan),escape(&words(plan).get("nav.explore"))));}
    out
}
// Approved notes only, newest first, as plain escaped text; each name links back to the signer's site.
// A long note shows its first 300 characters (cut at a word) and the rest behind "More", so one note does not push the others away.
fn folded_note(text: &str, w: Words) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= 300 { return format!("<p>{}</p>", escape(text)); }
    let mut cut = 300;
    if let Some(space) = chars[260..300].iter().rposition(|c| c.is_whitespace()) { cut = 260 + space; }
    let (head, rest): (String, String) = (chars[..cut].iter().collect(), chars[cut..].iter().collect());
    format!("<p>{}…</p><details class=\"gb-more\"><summary>{}</summary><p>{}</p></details>", escape(head.trim_end()), escape(&w.get("gb.more")), escape(rest.trim_start()))
}
fn guestbook_html(page: &Page, en: &str, w: Words) -> String {
    let notes: String = page.guests.iter().rev().map(|g| {
        let name = if g.link.is_empty() { escape(&g.name) } else { format!("<a href=\"{}\" rel=\"nofollow ugc noopener\">{}</a>", escape(&g.link), escape(&g.name)) };
        format!("<article class=\"feature\"><h2>{}</h2>{}<small>{}</small></article>", name, folded_note(&g.text, w), day_name(g.at, w))
    }).collect();
    format!("<article class=\"feature\"{en}><p>{} <a href=\"/sign\">{}</a></p></article>{notes}", escape(&w.get("gb.signed")), escape(&w.get("gb.sign")))
}
fn contact_html(section: &Section) -> String {
    let email = section.text.split_whitespace().find(|word| {
        let word = word.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '@' && c != '.' && c != '-' && c != '_');
        word.matches('@').count() == 1 && word.split('@').nth(1).is_some_and(|host| host.contains('.'))
    });
    if let Some(raw) = email {
        let clean = raw.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '@' && c != '.' && c != '-' && c != '_');
        format!("<div class=\"contact-card\"><p><a href=\"mailto:{}\">{}</a></p></div>", escape(clean), escape(clean))
    } else {
        String::new()
    }
}
// The business kit: sections an owner fills in by hand. Rows are plain strings in `Section.rows`:
// buttons [kind,value,label], hours seven times [from,to,from2,to2], prices [item,note,price].
// The call back section has no rows; its form is delivered by the relay to the owner's phone.
// Plain lines that claim nothing the owner did not say (no "closed on public holidays", no promise to call back), in the site's language.
fn kit_defaults(kind: &str, w: Words) -> Option<(String, String)> {
    match kind {
        "buttons" | "hours" | "prices" | "callback" => Some((w.get(&format!("def.{kind}")), w.get(&format!("def.{kind}.text")))),
        _ => kit_rows::defaults(kind, w),
    }
}
fn default_rows(kind: &str) -> Vec<Vec<String>> {
    if kind != "hours" { return Vec::new(); }
    // Hours the app cannot know: every day empty until the owner fills them in (an empty week is not shown to visitors).
    (0..7).map(|_| vec![String::new(); 4]).collect()
}
fn plain_line(text: &str, max: usize) -> Option<String> {
    let t = text.trim();
    if t.chars().count() > max || t.chars().any(|c| c.is_control()) { return None; }
    Some(t.to_string())
}
// Digits with an optional leading +, from what an owner types: spaces, dots, dashes and brackets are dropped, letters are refused.
fn phone_number(raw: &str) -> Option<String> {
    let t = raw.trim();
    let (plus, rest) = match t.strip_prefix('+') { Some(r) => (true, r), None => (false, t) };
    let mut digits = String::new();
    for c in rest.chars() {
        if c.is_ascii_digit() { digits.push(c); } else if !matches!(c, ' ' | '-' | '.' | '(' | ')') { return None; }
    }
    if digits.len() < 6 || digits.len() > 15 { return None; }
    Some(if plus { format!("+{digits}") } else { digits })
}
fn email_address(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.len() > 120 || !t.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'@' | b'.' | b'_' | b'+' | b'-')) { return None; }
    let (local, host) = t.split_once('@')?;
    if local.is_empty() || host.contains('@') || !host.contains('.') || host.starts_with('.') || host.ends_with('.') || t.contains("..") { return None; }
    Some(t.to_string())
}
fn clock_time(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.is_empty() { return Some(String::new()); }
    let (h, m) = t.split_once(':')?;
    if h.is_empty() || h.len() > 2 || m.len() != 2 || !h.bytes().all(|c| c.is_ascii_digit()) || !m.bytes().all(|c| c.is_ascii_digit()) { return None; }
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    if m > 59 || h > 24 || h == 24 && m != 0 { return None; }
    Some(format!("{h:02}:{m:02}"))
}
// Checks the rows of one section kind and returns them in their stored form.
fn check_rows(kind: &str, rows: &[Vec<String>]) -> Result<Vec<Vec<String>>, String> {
    fn cell(row: &[String], i: usize) -> &str { row.get(i).map(String::as_str).unwrap_or("") }
    match kind {
        "buttons" => {
            if rows.len() > 8 { return Err("A contact section can hold up to eight buttons.".into()); }
            rows.iter().map(|row| {
                let value = cell(row, 1);
                let value = match cell(row, 0) {
                    // Kept as the owner wrote it ("0113 496 0112" reads better than its digits); the link uses the digits.
                    "call" => phone_number(value).map(|_| value.split_whitespace().collect::<Vec<_>>().join(" ")).ok_or("A phone number has digits and a leading +, nothing else.")?,
                    "whatsapp" => phone_number(value).map(|_| value.split_whitespace().collect::<Vec<_>>().join(" ")).ok_or("A WhatsApp number has digits and a leading +, nothing else.")?,
                    "email" => email_address(value).ok_or("That email address is not valid.")?,
                    "find" => plain_line(value, 120).filter(|v| v.chars().count() >= 2).ok_or("Write the address in 2 to 120 characters.")?,
                    _ => return Err("A button can call, open WhatsApp, write an email or find the address.".into()),
                };
                let label = plain_line(cell(row, 2), 30).ok_or("A button name has up to 30 characters.")?;
                Ok(vec![cell(row, 0).to_string(), value, label])
            }).collect()
        }
        "hours" => {
            if rows.len() != 7 { return Err("Opening hours have one row for each of the seven days.".into()); }
            rows.iter().map(|row| {
                let t: Vec<String> = (0..4).map(|i| clock_time(cell(row, i)).ok_or("Use times like 09:00.")).collect::<Result<_, _>>()?;
                if t[0].is_empty() != t[1].is_empty() || t[2].is_empty() != t[3].is_empty() || t[0].is_empty() && !t[2].is_empty() { return Err("Give both the opening and the closing time, and a second range only after the first.".into()); }
                Ok(t)
            }).collect()
        }
        "prices" => {
            if rows.len() > 60 { return Err("A price list can hold up to 60 rows.".into()); }
            rows.iter().map(|row| {
                let (item, note, price) = (plain_line(cell(row, 0), 60), plain_line(cell(row, 1), 80), plain_line(cell(row, 2), 24));
                match (item, note, price) {
                    (Some(i), Some(n), Some(p)) if !i.is_empty() => Ok(vec![i, n, p]),
                    _ => Err("Each price row needs an item of up to 60 characters, a note up to 80 and a price up to 24.".into()),
                }
            }).collect()
        }
        _ => kit_rows::check(kind, rows).unwrap_or_else(|| if rows.is_empty() { Ok(Vec::new()) } else { Err("This section has no rows.".into()) }),
    }
}
fn query_escape(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}
// The HTML of a kit section's rows: (before the section text, after it). Rows that do not pass the checks are left out.
// A WhatsApp link that works: wa.me takes the number with its country code. A national number ("0664 …") gets the site's
// calling code; without one there is no link (the editor asks for the country), never one that cannot work.
fn whatsapp_link(value: &str, country: &str) -> Option<String> {
    let n = phone_number(value)?;
    let digits = if let Some(d) = n.strip_prefix('+') { d.to_string() } else if let Some(d) = n.strip_prefix("00") { d.to_string() }
        else if let Some(d) = n.strip_prefix('0').filter(|_| !country.is_empty()) { format!("{country}{d}") } else { return None };
    Some(format!("https://wa.me/{digits}"))
}
fn kit_html(section: &Section, page: &str, i: usize, country: &str, w: Words) -> (String, String) {
    match section.kind.as_str() {
        "buttons" => {
            let items: String = section.rows.iter().filter_map(|r| check_rows("buttons", std::slice::from_ref(r)).ok().map(|mut v| v.remove(0))).filter(|r| r[0] != "whatsapp" || whatsapp_link(&r[1], country).is_some()).map(|r| {
                let (kind, value, label) = (r[0].as_str(), r[1].as_str(), r[2].as_str());
                let (href, text) = match kind {
                    "call" => (format!("tel:{}", phone_number(value).unwrap_or_default()), w.f("btn.call", &[("value", value)])),
                    "whatsapp" => (whatsapp_link(value, country).unwrap_or_default(), w.f("btn.whatsapp", &[("value", value)])),
                    "email" => (format!("mailto:{value}"), w.f("btn.email", &[("value", value)])),
                    _ => (format!("https://www.google.com/maps/search/?api=1&query={}", query_escape(value)), w.f("btn.find", &[("value", value)])),
                };
                format!("<li><a class=\"biz-btn\" href=\"{}\"{}>{}</a></li>", escape(&href), if kind == "find" { " rel=\"noopener\"" } else { "" }, escape(if label.is_empty() { &text } else { label }))
            }).collect();
            (String::new(), if items.is_empty() { String::new() } else { format!("<ul class=\"biz-links\">{items}</ul>") })
        }
        "hours" => {
            let Ok(rows) = check_rows("hours", &section.rows) else { return Default::default() };
            let days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(|d| escape(&w.get(&format!("day.{d}"))));
            let body: String = rows.iter().zip(days).map(|(r, day)| {
                let mut open = if r[0].is_empty() { escape(&w.get("hours.closed")) } else { format!("{}–{}", r[0], r[1]) };
                if !r[2].is_empty() { open.push_str(&format!(", {}–{}", r[2], r[3])); }
                format!("<tr><th scope=\"row\">{day}</th><td>{open}</td></tr>")
            }).collect();
            // After the heading and its line, like every other kind of section.
            (String::new(), format!("<table class=\"biz-table\"><caption>{}</caption><thead><tr><th scope=\"col\">{}</th><th scope=\"col\">{}</th></tr></thead><tbody>{body}</tbody></table>", escape(&w.get("hours.caption")), escape(&w.get("hours.day")), escape(&w.get("hours.open"))))
        }
        "prices" => {
            let Ok(rows) = check_rows("prices", &section.rows) else { return Default::default() };
            if rows.is_empty() { return Default::default(); }
            // A row with only an item is a heading (a course, a kind of work): the rows after it are its group.
            let mut body = String::new();
            for r in &rows {
                if r[1].is_empty() && r[2].is_empty() { body.push_str(&format!("{}<tbody><tr><th scope=\"rowgroup\" colspan=\"2\">{}</th></tr>", if body.is_empty() { "" } else { "</tbody>" }, escape(&r[0]))); continue; }
                if body.is_empty() { body.push_str("<tbody>"); }
                body.push_str(&format!("<tr><th scope=\"row\">{}{}</th><td>{}</td></tr>", escape(&r[0]), if r[1].is_empty() { String::new() } else { format!("<small>{}</small>", escape(&r[1])) }, escape(&r[2])));
            }
            body.push_str("</tbody>");
            (String::new(), format!("<table class=\"biz-table biz-prices\"><caption>{}</caption><thead><tr><th scope=\"col\">{}</th><th scope=\"col\">{}</th></tr></thead>{body}</table>", escape(&section.title), escape(&w.get("prices.item")), escape(&w.get("prices.price"))))
        }
        "callback" => {
            let id = format!("cb-{page}-{i}");
            let row = check_rows("callback", &section.rows).ok().and_then(|r| r.into_iter().next());
            let ask = row.as_ref().map(|r| r[0].clone());
            // The owner's own name for the request ("Book a valet") is the button; else the kind.
            let label = row.as_ref().and_then(|r| r.get(1)).filter(|l| !l.is_empty()).cloned().or_else(|| ask.as_ref().map(|k| w.get(&format!("kind.{k}")))).unwrap_or_else(|| w.get("kind.Ask for a call back"));
            // The owner's words for the date question ("Wedding date"), on any kind of form.
            let asked = row.as_ref().and_then(|r| r.get(2)).filter(|q| !q.is_empty()).map(|q| format!("<p><label for=\"{id}-date\">{}</label><input id=\"{id}-date\" name=\"date\" type=\"date\"></p>", escape(q)));
            // A table needs a day, a time and how many; a booking or an enquiry a day, if they have one. The relay puts them into the message.
            let t = |key: &str| escape(&w.get(key));
            let fields = match ask.as_deref() {
                Some("Reserve a table") => format!("<p><label for=\"{id}-date\">{}</label><input id=\"{id}-date\" name=\"date\" type=\"date\" required></p><p><label for=\"{id}-time\">{}</label><input id=\"{id}-time\" name=\"time\" type=\"time\" required></p><p><label for=\"{id}-guests\">{}</label><input id=\"{id}-guests\" name=\"guests\" type=\"number\" min=\"1\" max=\"99\" inputmode=\"numeric\" required></p>", t("form.day"), t("form.time"), t("form.guests")),
                Some("RSVP") => String::new(),
                // A visit can be urgent (a leak, no heating); the relay puts "Urgent" first in the message.
                Some("Ask for a visit") => format!("<p><label for=\"{id}-date\">{}</label><input id=\"{id}-date\" name=\"date\" type=\"date\"></p><p class=\"biz-check\"><input id=\"{id}-urgent\" name=\"urgent\" type=\"checkbox\" value=\"yes\"> <label for=\"{id}-urgent\">{}</label></p>", t("form.preferredDay"), t("form.urgent")),
                // A join form asks for no date; an appointment, like a call back, for the day that suits.
                Some("Join us") => String::new(),
                Some("Ask for a call back") | Some("Ask for an appointment") | None => format!("<p><label for=\"{id}-date\">{}</label><input id=\"{id}-date\" name=\"date\" type=\"date\"></p>", t("form.preferredDay")),
                _ => format!("<p><label for=\"{id}-date\">{}</label><input id=\"{id}-date\" name=\"date\" type=\"date\"></p>", t("form.dateIf")),
            };
            let fields = match asked {
                Some(q) if ask.as_deref() == Some("Ask for a visit") => q + &fields[fields.find("<p class=\"biz-check\"").unwrap_or(fields.len())..],
                Some(q) if ask.as_deref() != Some("Reserve a table") => q,
                _ => fields,
            };
            let table = ask.as_deref() == Some("Reserve a table");
            let kind = ask.map(|k| format!("<input type=\"hidden\" name=\"kind\" value=\"{}\">", escape(&k))).unwrap_or_default();
            (String::new(), format!("<form class=\"biz-form\" method=\"post\" action=\"/callback\"><p><label for=\"{id}-name\">{}</label><input id=\"{id}-name\" name=\"name\" maxlength=\"40\" required autocomplete=\"name\"></p><p><label for=\"{id}-contact\">{}</label><input id=\"{id}-contact\" name=\"contact\" maxlength=\"80\" required autocomplete=\"off\"></p>{fields}<p><label for=\"{id}-message\">{}</label><textarea id=\"{id}-message\" name=\"message\" rows=\"4\" maxlength=\"{}\"{}></textarea></p><p class=\"biz-trap\" aria-hidden=\"true\"><label>{} <input name=\"website\" tabindex=\"-1\" autocomplete=\"off\"></label></p><p>{kind}<button class=\"biz-btn\" type=\"submit\">{}</button></p><p><small>{}</small></p></form>",
                t("form.name"), t("form.contact"), t(if table { "form.anythingElse" } else { "form.message" }), if fields.is_empty() { 500 } else { 440 }, if table { "" } else { " required" }, t("form.trap"), escape(&label), t("form.note")))
        }
        _ => (String::new(), kit_rows::html(section, w).unwrap_or_default()),
    }
}
// Resolve the same inherited colors as the editable preview. Derived contrast
// values are render-time only: they never overwrite a user's saved tokens.
fn scoped_colors(plan:&SitePlan,page:&Page)->(design::Styles,design::Styles){
    let raw=design::merged(&plan.design.styles,&page.styles);
    let mut resolved=raw.clone();
    let (_,ink,_,_,_)=palette(&plan.theme);
    let base_ink=plan.design.foreground.as_deref().unwrap_or(ink);
    if let Some(bg)=raw.get("page.background").and_then(Value::as_str){
        if !raw.contains_key("page.color"){resolved.insert("page.color".into(),json!(readable_ink(base_ink,bg)));}
    }
    if let Some(bg)=raw.get("card.background").and_then(Value::as_str){
        if !raw.contains_key("card.color"){
            let fg=resolved.get("page.color").and_then(Value::as_str).unwrap_or(base_ink);
            resolved.insert("card.color".into(),json!(readable_ink(fg,bg)));
        }
    }
    (raw,resolved)
}
fn scoped_section(plan:&SitePlan,section:&Section,parent:&design::Styles,resolved:&design::Styles)->design::Styles{
    let mut out=section.styles.clone();
    if !out.contains_key("card.layout"){if let Some(value)=parent.get("card.layout"){out.insert("card.layout".into(),value.clone());}}
    if let Some(bg)=section.styles.get("card.background").and_then(Value::as_str){
        if !section.styles.contains_key("card.color")&&!parent.contains_key("card.color"){
            let (_,ink,_,_,_)=palette(&plan.theme);
            let fg=resolved.get("page.color").and_then(Value::as_str).unwrap_or(plan.design.foreground.as_deref().unwrap_or(ink));
            out.insert("card.color".into(),json!(readable_ink(fg,bg)));
        }
    }
    out
}
// Every page (including collection pagination) shares its own small external
// stylesheet. This avoids inline styles and keeps relay responses bounded.
fn section_attributes(index:usize,styles:&design::Styles)->String{
    let layout=styles.get("card.layout").and_then(Value::as_str).filter(|v|matches!(*v,"stack"|"media-left"|"media-right"|"media-top")).map(|v|format!(" data-card-layout=\"{v}\"")).unwrap_or_default();
    // How a gallery lays out its photos: the first one big (the default), or all the same size two or three across.
    let grid=styles.get("gallery.grid").and_then(Value::as_str).filter(|v|matches!(*v,"two"|"three")).map(|v|format!(" data-gallery=\"{v}\"")).unwrap_or_default();
    let shape=styles.get("gallery.shape").and_then(Value::as_str).filter(|v|*v=="original").map(|v|format!(" data-shape=\"{v}\"")).unwrap_or_default();
    format!(" data-pw-section=\"{index}\"{}{layout}{grid}{shape}",design::attributes(styles))
}
fn page_stylesheet(plan:&SitePlan,page:&Page)->String{
    let (parent,scoped)=scoped_colors(plan,page);
    let mut css=design::stylesheet_rule("body",&scoped);
    let (_,ink,accent,soft,card)=palette(&plan.theme);
    let color=|key:&str,fallback:&str|scoped.get(key).and_then(Value::as_str).unwrap_or(fallback).to_owned();
    let ink=color("page.color",plan.design.foreground.as_deref().unwrap_or(ink));
    let accent=color("accent.color",plan.design.accent.as_deref().unwrap_or(accent));
    let soft=color("secondary.background",plan.design.soft.as_deref().unwrap_or(soft));
    let card=color("card.background",plan.design.card.as_deref().unwrap_or(card));
    css.push_str(&format!("body{{--card-ink:{};--soft-ink:{};--card-label:{}}}\n",
        readable_ink(&ink,&card),readable_ink(&ink,&soft),readable_ink(&accent,&card)));
    for (i,section) in page.sections.iter().enumerate(){
        let styles=scoped_section(plan,section,&parent,&scoped);
        let selector=format!(".feature[data-pw-section=\"{i}\"]");
        css.push_str(&design::stylesheet_rule(&selector,&styles));
        if let Some(bg)=styles.get("card.background").and_then(Value::as_str){
            css.push_str(&format!("{selector}{{--card-label:{}}}\n",readable_ink(&accent,bg)));
        }
        if let Some(bg)=styles.get("secondary.background").and_then(Value::as_str){
            css.push_str(&format!("{selector}{{--soft-ink:{}}}\n",readable_ink(&ink,bg)));
        }
    }
    css
}
const COLLECTION_SIZE:usize=6;
fn collection_path(page:&Page,n:usize)->String{
    if n==0{
        if page.slug=="home"{"/".into()}else{format!("/pages/{}.html",page.slug)}
    }else{format!("/collections/{}/{}.html",page.slug,n+1)}
}
fn collection_pages(plan:&SitePlan,page:&Page)->usize{
    let count=plan.pages.iter().filter(|p|p.parent.as_deref()==Some(page.slug.as_str())).count();
    (count+COLLECTION_SIZE-1)/COLLECTION_SIZE
}
// Link preview tags; title, description and site are already escaped.
fn preview_tags(title:&str,description:&str,site:&str,image:Option<&String>,video:Option<&String>)->String{
    let clip=video.map(|path|format!("<meta property=\"og:video\" content=\"/{}\"><meta property=\"og:video:type\" content=\"video/mp4\">",escape(path))).unwrap_or_default();
    let photo=image.map(|path|format!("<meta property=\"og:image\" content=\"/{}\">",escape(path))).unwrap_or_default();
    format!("<meta property=\"og:type\" content=\"website\"><meta property=\"og:title\" content=\"{title}\"><meta property=\"og:description\" content=\"{description}\"><meta property=\"og:site_name\" content=\"{site}\">{photo}{clip}<meta name=\"twitter:card\" content=\"{}\">",if image.is_some(){"summary_large_image"}else{"summary"})
}
fn collection_html(plan:&SitePlan,page:&Page,section:&Section,n:usize)->String{
    let w=words(plan);
    let children=plan.pages.iter().rev().filter(|p|p.parent.as_deref()==Some(page.slug.as_str())).collect::<Vec<_>>();
    let mut out=format!("<div class=\"collection-list\"><h2>{}</h2><p>{}</p>",inline_html(&section.title),shown(&section.text));
    if children.is_empty(){out.push_str(&format!("<p>{}</p>",escape(&w.get("list.empty"))));}
    for child in children.iter().skip(n*COLLECTION_SIZE).take(COLLECTION_SIZE){
        // Up to three of the post's photos as small pictures, so a post of several photos looks like one.
        let mut shown_photos:Vec<&String>=vec![];
        for x in child.sections.iter().flat_map(|s|s.image.iter().chain(s.images.iter())){if !shown_photos.contains(&x){shown_photos.push(x);}}
        let photo=if shown_photos.is_empty(){String::new()}else{format!("<a{} href=\"/pages/{}.html\" tabindex=\"-1\" aria-hidden=\"true\">{}</a>",if shown_photos.len()>1{" class=\"collection-thumbs\""}else{""},child.slug,shown_photos.iter().take(3).map(|path|format!("<img src=\"/{}\" alt=\"\" loading=\"lazy\">",escape(path))).collect::<String>())};
        // A post's words are said once: its text only when it adds to the title; its date when there is nothing else.
        // The list shows its first lines; the post has all of it.
        let text=if child.intro.trim()==child.title.trim(){String::new()}else{format!("<p>{}</p>",inline_html(&clip_words(&child.intro.split_whitespace().collect::<Vec<_>>().join(" "),160,"")))};
        out.push_str(&format!("<article class=\"collection-item\">{}<div><h3><a href=\"/pages/{}.html\">{}</a></h3>{}{}</div></article>",photo,child.slug,escape(&child.title),text,hearts_html(plan,&child.slug,false)));
    }
    let count=collection_pages(plan,page);
    if count>1{
        out.push_str(&format!("<nav class=\"collection-pagination\" aria-label=\"{}\"{}>",escape(&w.get("list.pages")),english(plan)));
        if n>0{out.push_str(&format!("<a href=\"{}\">{}</a>",collection_path(page,n-1),escape(&w.get("list.previous"))));}
        out.push_str(&format!("<span>{}</span>",escape(&w.f("list.pageOf",&[("n",&(n+1).to_string()),("count",&count.to_string())]))));
        if n+1<count{out.push_str(&format!("<a href=\"{}\">{}</a>",collection_path(page,n+1),escape(&w.get("list.next"))));}
        out.push_str("</nav>");
    }
    out.push_str("</div>");
    out
}
// `alt` for a photo: the owner's description, else the section's name (the fallback), escaped.
fn photo_alt(plan: &SitePlan, path: &str, fallback: &str) -> String {
    escape(plan.alt.get(path).map(String::as_str).filter(|a| !a.is_empty()).unwrap_or(fallback))
}
fn render(plan: &SitePlan, page: &Page) -> String {render_at(plan,page,0)}
// Hearts other sites gave this site's posts (likes.json, written by the phone as they come), by the post's address: shown on the
// post and in the list of posts, as they were when the pages were last made. Set by render_site for the pages it makes.
thread_local! { static HEARTS: std::cell::RefCell<BTreeMap<String, usize>> = std::cell::RefCell::new(BTreeMap::new()); }
fn hearts_of(slug: &str) -> usize { HEARTS.with(|h| h.borrow().get(&format!("/pages/{slug}.html")).copied().unwrap_or(0)) }
fn read_hearts(root: &Path) -> BTreeMap<String, usize> {
    let all: Value = fs::read(root.join("likes.json")).ok().and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or(Value::Null);
    all.as_object().map(|m| m.iter().filter_map(|(k, v)| v.as_array().map(|a| (k.clone(), a.len()))).filter(|(_, n)| *n > 0).collect()).unwrap_or_default()
}
// "♥ 3" under a post, read-only: hearts are given from other PocketWeb sites' apps, so a visitor is told where they come from.
fn hearts_html(plan: &SitePlan, slug: &str, said: bool) -> String {
    let n = hearts_of(slug);
    if n == 0 { return String::new(); }
    let w = words(plan);
    let label = escape(&w.f("hearts.label", &[("n", &n.to_string())]));
    format!("<p class=\"post-hearts\"><span aria-label=\"{label}\">♥ {n}</span>{}</p>", if said { format!(" <small>{}</small>", escape(&w.get("hearts.from"))) } else { String::new() })
}
fn wide_kind(kind: &str) -> bool { matches!(kind, "hours" | "prices" | "callback" | "timetable") }
// The sign before the name, decoration only (the name is the link's words).
fn brand_mark(plan: &SitePlan) -> String {
    match plan.mark.as_deref() { Some("") => String::new(), Some(m) => format!("<span aria-hidden=\"true\">{}</span> ", escape(m)), None => "<span aria-hidden=\"true\">✳</span> ".into() }
}
// Words as visitors see them: a starter instruction the owner never changed is left out.
fn shown(text: &str) -> String { if kit_rows::stock_text(text) { String::new() } else { text_blocks(text) } }
// Long words as written: a blank line starts a new paragraph, a line break stays one, and lines that each start with
// "- ", "• " or "1." are a list. Meant to sit inside a <p>: paragraphs and lists close it and open the next.
fn text_blocks(text: &str) -> String {
    let item = |line: &str| -> Option<(bool, String)> {
        let l = line.trim_start();
        for mark in ["- ", "• ", "– "] { if let Some(rest) = l.strip_prefix(mark) { return Some((false, rest.trim().to_string())); } }
        let digits = l.chars().take_while(char::is_ascii_digit).count();
        if (1..=3).contains(&digits) { let rest = &l[digits..]; if let Some(r) = rest.strip_prefix(". ").or_else(|| rest.strip_prefix(") ")) { return Some((true, r.trim().to_string())); } }
        None
    };
    let mut out = String::new();
    let text = text.replace("\r\n", "\n");
    let blocks: Vec<&str> = text.split("\n\n").map(str::trim).filter(|b| !b.is_empty()).collect();
    for (n, block) in blocks.iter().enumerate() {
        let lines: Vec<&str> = block.lines().map(str::trim_end).filter(|l| !l.trim().is_empty()).collect();
        // A list: lines that are all items, perhaps after one line that leads into them ("House rules:").
        let lead = usize::from(lines.len() > 2 && item(lines[0]).is_none());
        let items: Vec<(bool, String)> = lines[lead..].iter().filter_map(|l| item(l)).collect();
        let list = lines.len() - lead >= 2 && items.len() == lines.len() - lead;
        // A list closes the paragraph itself and opens the next one: no empty paragraph around it.
        if n > 0 && !(list && lead == 0) && !out.ends_with("<p>") { out.push_str("</p><p>"); }
        if list {
            if lead == 1 { out.push_str(&inline_html(lines[0].trim())); }
            let tag = if items.iter().all(|i| i.0) { "ol" } else { "ul" };
            out.push_str(&format!("</p><{tag}>"));
            for (_, words) in &items { out.push_str(&format!("<li>{}</li>", inline_html(words))); }
            out.push_str(&format!("</{tag}><p>"));
        } else {
            out.push_str(&lines.iter().map(|l| inline_html(l.trim())).collect::<Vec<_>>().join("<br>"));
        }
    }
    out
}
fn layout_for<'a>(plan:&'a SitePlan,page:&'a Page)->&'a str{
    // A world lays the page out itself; the layout chosen before is kept for when it goes.
    if retro::has_world(&design::merged(&plan.design.styles,&page.styles)){return "world"}
    page.styles.get("page.layout").or_else(||plan.design.styles.get("page.layout")).and_then(Value::as_str)
        .or(plan.design.layout.as_deref()).filter(|id|presets::valid_layout(id)).unwrap_or("grid")
}
fn layout_attribute(plan:&SitePlan,page:&Page)->String{format!(" data-layout=\"{}\"",layout_for(plan,page))}
// A page with a player to tap loads the one small script that starts it (nothing else here runs script).
fn render_at(plan:&SitePlan,page:&Page,collection_index:usize)->String{
    let html=render_page(plan,page,collection_index);
    let html = if html.contains("class=\"player-play\"") || html.contains("class=\"lightbox\"") { html.replacen("</body>","<script src=\"/player.js\" defer></script></body>",1) } else { html };
    if retro::needs_script(&html) { html.replacen("</body>","<script src=\"/retro.js\" defer></script></body>",1) } else { html }
}
fn render_page(plan:&SitePlan,page:&Page,collection_index:usize)->String{
    let w = words(plan);
    let is_home = page.slug == "home";
    let layout=layout_for(plan,page);
    let legacy=matches!(layout,"grid"|"stack");
    let article=page.parent.is_some()&&page.sections.iter().any(|s|s.kind=="prose");
    let (parent,scoped)=scoped_colors(plan,page);
    let mut features = String::new();
    for (i, section) in page.sections.iter().enumerate() {
        // What the kit put there and the owner never changed is not shown; a section with nothing else is left out.
        if !kit_rows::section_shown(plan, page, section, i) { continue; }
        let published = Section { rows: kit_rows::published_rows(plan, page, i, section), ..section.clone() };
        let section = &published;
        if section.kind=="collection"{
            features.push_str(&format!("<section class=\"feature collection\"{}>{}</section>",section_attributes(i,&scoped_section(plan,section,&parent,&scoped)),collection_html(plan,page,section,collection_index)));
            continue;
        }
        let mut photos: Vec<&str> = Vec::new();
        if let Some(path) = &section.image { photos.push(path); }
        for extra in &section.images {
            if !photos.contains(&extra.as_str()) { photos.push(extra); }
        }
        let label = if section.title.is_empty() { page.heading.clone() } else { section.title.clone() };
        let image = if section.kind == "gallery" || photos.len() > 1 {
            // Each photo opens large on its own (a link to an anchor and CSS :target, no script), and closes back to where it was.
            let (mut cells, mut large) = (String::new(), String::new());
            for (n, path) in photos.iter().enumerate() {
                let alt = photo_alt(plan, path, &w.f("photo.nOf", &[("label", &label), ("n", &(n + 1).to_string()), ("count", &photos.len().to_string())]));
                // The owner's description of a photo is its caption, under it and in the large view.
                let said = plan.alt.get(*path).map(|a| a.trim()).filter(|a| !a.is_empty()).map(escape);
                cells.push_str(&format!("<a class=\"gallery-item\" id=\"g{i}-{n}\" href=\"#p{i}-{n}\" aria-label=\"{}\"><img src=\"/{}\" alt=\"{alt}\" loading=\"lazy\">{}</a>", w.f("photo.larger", &[("alt", &alt)]), escape(path), said.as_ref().map(|c| format!("<span class=\"gallery-caption\" aria-hidden=\"true\">{c}</span>")).unwrap_or_default()));
                // Previous and next in the large view, by links as well: still no script.
                let step = |to: usize, class: &str, word: &str| format!("<a class=\"{class}\" href=\"#p{i}-{to}\"{}>{word}</a>", english(plan));
                let (prev, next) = (if n > 0 { step(n - 1, "lightbox-prev", &escape(&w.get("photo.previous"))) } else { String::new() }, if n + 1 < photos.len() { step(n + 1, "lightbox-next", &escape(&w.get("photo.next"))) } else { String::new() });
                large.push_str(&format!("<div class=\"lightbox\" id=\"p{i}-{n}\"><a class=\"lightbox-close\" href=\"#g{i}-{n}\"{en}>{}</a>{count}<img src=\"/{}\" alt=\"{alt}\" loading=\"lazy\">{}{prev}{next}</div>", escape(&w.get("photo.close")), escape(path), said.map(|c| format!("<p>{c}</p>")).unwrap_or_default(), en = english(plan), count = if photos.len() > 1 { format!("<span class=\"lightbox-count\" aria-hidden=\"true\">{} / {}</span>", n + 1, photos.len()) } else { String::new() }));
            }
            format!("<div class=\"gallery\">{cells}</div>{large}")
        } else if let Some(path) = photos.first() {
            format!("<img class=\"section-photo\" src=\"/{}\" alt=\"{}\" loading=\"lazy\">",
                escape(path), photo_alt(plan, path, &label))
        } else { String::new() };
        let (kit_before, kit_after) = kit_html(section, &page.slug, i, &plan.phone_country, w);
        let contact = if section.kind == "contact" { contact_html(section) } else { kit_before };
        let video = if let Some(path) = &section.video {
            let said = plan.alt.get(path.as_str()).filter(|a| !a.is_empty());
            format!("<video class=\"section-video\" controls preload=\"metadata\" playsinline src=\"/{0}\" aria-label=\"{1}\">{3} <a href=\"/{0}\">{4}</a></video>{2}",escape(path),
                said.map(|a| escape(a)).unwrap_or_else(|| escape(&w.f("video.label", &[("label", &label)]))),
                said.map(|a| format!("<p class=\"media-description\">{}</p>", escape(a))).unwrap_or_default(), escape(&w.get("video.cannot")), escape(&w.get("video.download")))
        } else { String::new() };
        if section.kind=="prose"{
            let heading=if section.title.is_empty(){String::new()}else{format!("<h2>{}</h2>",inline_html(&section.title))};
            features.push_str(&format!("<article class=\"feature prose\"{}>{}{}{}{}<p>{}</p></article>",section_attributes(i,&scoped_section(plan,section,&parent,&scoped)),heading,image,contact,video,shown(&section.text)));
            continue;
        }
        features.push_str(&format!(
            // Heading and words first, then the photos, as in the editor (a card layout may still put the photo beside or above).
            "<article class=\"feature{}\" data-pocket-section=\"{}:{}\"{}><small aria-hidden=\"true\">{:02}</small>{}<p data-pocket-edit=\"{}:section:{}:text\">{}</p>{}{}{}{}</article>",
            // Photos, and a table or form (opening hours, prices, a request form) that needs the whole width of a row in a grid of cards.
            format!("{}{}", if section.kind == "gallery" || image.starts_with("<div class=\"gallery") { " photos" } else { "" }, if wide_kind(&section.kind) || retro::is_toy(&section.kind) && layout != "world" { " wide" } else { "" }), page.slug, i, section_attributes(i,&scoped_section(plan,section,&parent,&scoped)), i + 1,
            // No heading that only repeats the page's ("Ask for a visit" under "Ask for a visit"), nor a "New section".
            if kit_rows::stock_title(&section.title) || section.title.trim().is_empty() || section.title.replace('*', "").trim().to_lowercase() == page.heading.replace('*', "").trim().to_lowercase() { String::new() } else { format!("<h2 data-pocket-edit=\"{}:section:{}:title\">{}</h2>", page.slug, i, inline_html(&section.title)) },
            page.slug, i, shown(&section.text), image, contact, video, kit_after
        ));
    }
    let en = english(plan);
    if page.slug == "guestbook" { features.push_str(&guestbook_html(page, en, w)); }
    if page.parent.is_some() { features.push_str(&hearts_html(plan, &page.slug, true)); }
    let mut links = String::new();
    if is_home && plan.pages.len() > 1 {
        for p in &plan.pages {
            if p.slug != "home" && p.parent.is_none() && kit_rows::page_shown(plan, p) {
                links.push_str(&format!(
                    "<a href=\"/pages/{}.html\">{} <span aria-hidden=\"true\">↗</span></a>",
                    p.slug, escape(&p.title)
                ));
            }
        }
    }
    let title = if is_home {
        escape(&plan.title)
    } else {
        format!("{} · {}", escape(&page.title), escape(&plan.title))
    };
    let title = if collection_index > 0 { w.f("title.page", &[("title", &title), ("n", &(collection_index + 1).to_string())]) } else { title };
    let intro = escape(if kit_rows::stock_text(&page.intro) || page.intro.trim().is_empty() { &plan.title } else { &page.intro });
    let preview = preview_tags(&title, &intro, &escape(&plan.title), page.sections.iter().find_map(|s| s.image.as_ref().or(s.images.first())), page.sections.iter().find_map(|s| s.video.as_ref()));
    // A post says its words once: no lead that repeats its title or its date.
    let repeated = page.content_type.as_deref() == Some("post") && (page.intro.trim() == page.heading.trim() || page.sections.iter().any(|s| s.text.trim() == page.intro.trim()));
    let intro_html = if repeated { String::new() } else { shown(&page.intro) };
    let heading_html = inline_html(&page.heading);
    format!(
        r##"<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>{title}</title><meta name="description" content="{intro}">{preview}<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/pages/{slug}.css"><link rel="alternate" type="application/rss+xml" title="{brand} RSS" href="/feed.xml"></head>
<body{styles}{layout_attr}{retro_attr}{article_class}><a class="skip-link" href="#main"{en}>{skip}</a>{effect}<header class="shell top"><a class="brand" href="/">{mark}{brand_top}</a><nav aria-label="{site_nav}">{nav}</nav></header>
<main id="main" tabindex="-1"><section class="shell hero"><div class="hero-copy">{breadcrumb}{eyebrow}<h1 data-pocket-edit="{slug}:heading">{heading}</h1>{call}<p class="lead" data-pocket-edit="{slug}:intro">{intro_html}</p>{stickers}</div>{hero_art}</section>{rule}
<section class="shell work">{section_header}<div class="grid">{features}</div>{links_section}</section>{rule}</main>
<footer class="shell"{en}>© {brand} · <a href="/feed.xml">{feed}</a></footer></body></html>"##,
        lang = lang_of(plan),
        skip = escape(&w.get("skip")),
        site_nav = escape(&w.get("nav.site")),
        feed = escape(&w.get("footer.feed")),
        en = en,
        styles = design::attributes(&scoped),
        layout_attr=layout_attribute(plan,page),
        retro_attr=retro::attributes(&scoped),
        effect=retro::effect_html(&scoped),
        stickers=retro::stickers_html(&scoped,plan.title.len()+page.slug.len()),
        rule=retro::rule_html(&scoped),
        article_class=if article{" class=\"article-page\""}else{""},
        hero_art=if let Some(cover)=plan.cover.as_ref().filter(|_|is_home){
            format!("<div class=\"art cover\"><img src=\"/{}\" alt=\"{}\"></div>",escape(cover),photo_alt(plan,cover,""))
        }else if !article&&(match scoped.get("hero.art").and_then(Value::as_str){Some("hide")=>false,Some("show")=>true,_=>is_home&&(legacy||matches!(layout,"showcase"|"magazine"|"scrapbook"))}){
            // Drawn art only at the top of Home: on other pages owners read it as a leftover placeholder.
            "<div class=\"art\" aria-hidden=\"true\"><div class=\"shape\"></div><div class=\"shape2\"></div></div>".to_string()
        }else{String::new()},
        title = title,
        intro = intro,
        brand = escape(&plan.title),
        // The name once: on Home, where the big heading is the site's name, the header keeps only the sign (the name stays for screen readers).
        brand_top = if is_home && page.heading.replace('*', "").trim().to_lowercase() == plan.title.trim().to_lowercase() { format!("<span class=\"same-name\">{}</span>", escape(&plan.title)) } else { escape(&plan.title) },
        mark = brand_mark(plan),
        nav = nav(plan, &page.slug),
        // The site's one line belongs to the home page; other pages have their own heading.
        eyebrow = if is_home && !kit_rows::stock_text(&plan.tagline) && !plan.tagline.trim().is_empty() { format!("<p class=\"eyebrow\">{}</p>", escape(&plan.tagline)) } else { String::new() },
        breadcrumb = page.parent.as_ref().and_then(|slug|plan.pages.iter().find(|p|p.slug==*slug)).map(|p|format!("<p class=\"breadcrumb\"{}><a href=\"{}\">{}</a></p>",en,collection_path(p,0),escape(&w.f("back.to",&[("name",&p.title)])))).unwrap_or_default(),
        heading = heading_html,
        // A phone number on Home is the first thing a visitor can tap.
        call = if is_home { kit_rows::hero_call(plan).map(|(_, r)| format!("<p class=\"hero-call\"><a class=\"biz-btn\" href=\"tel:{0}\">{1}</a></p>", escape(&phone_number(&r[1]).unwrap_or_default()), escape(&if r[2].is_empty() { w.f("btn.call", &[("value", &r[1])]) } else { r[2].clone() }))).unwrap_or_default() } else { String::new() },
        intro_html = intro_html,
        // No filler heading ("A little more about this place"): every heading on the page is the owner's.
        section_header = "",
        features = features,
        slug = page.slug,
        links_section = if links.is_empty() {
            String::new()
        } else {
            format!("<h2 class=\"section-heading more-pages\"{en}>{}</h2><div class=\"links\">{links}</div>", escape(&w.get("more.pages")))
        }
    )
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct InlineChange {
    field: String,
    value: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SitePatch {
    schema: String,
    #[serde(default)] title: Option<String>,
    #[serde(default)] tagline: Option<String>,
    #[serde(default)] theme: Option<String>,
    #[serde(default)] design: Option<DesignTokens>,
    #[serde(default)] changes: Vec<PageChange>,
    #[serde(default)] add_pages: Vec<Page>,
    #[serde(default)] remove_pages: Vec<String>,
}
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct PageChange {
    slug: String,
    #[serde(default)] title: Option<String>,
    #[serde(default)] heading: Option<String>,
    #[serde(default)] intro: Option<String>,
    #[serde(default)] sections: Option<Vec<Section>>,
}

fn read_plan(root: &Path) -> Result<SitePlan, String> {
    let raw = fs::read(root.join("last-plan.json")).map_err(|_| "Create a site first".to_string())?;
    serde_json::from_slice(&raw).map_err(|e| format!("Saved site is invalid: {e}"))
}
// A menu name is 1-70 characters and unique among top-level pages, compared without case; the slug never changes.
fn menu_title(plan: &SitePlan, slug: &str, value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > 70 || value.contains('\0') { return Err("A menu name needs 1 to 70 characters.".into()); }
    let top = plan.pages.iter().find(|p| p.slug == slug).is_some_and(|p| p.parent.is_none());
    if top && plan.pages.iter().any(|p| p.slug != slug && p.parent.is_none() && p.title.trim().to_lowercase() == value.to_lowercase()) {
        return Err("Another page already has that name.".into());
    }
    Ok(value.to_string())
}
fn change_text(root: &Path, edit: InlineChange) -> Result<Value, String> {
    let mut plan = read_plan(root)?;
    if edit.field == "site:title" {
        validate_text(&edit.value, 90, "site title")?;
        plan.title = edit.value;
    } else if edit.field == "site:mark" {
        // One letter, sign or emoji (an emoji can be several characters), or "" for none.
        let mark = edit.value.trim();
        if mark.chars().count() > 12 || mark.chars().any(|c| c.is_whitespace() || c.is_control()) { return Err("The sign before the name is one letter, sign or emoji.".into()); }
        plan.mark = Some(mark.to_string());
    } else if edit.field == "site:cover" {
        if edit.value.is_empty() { plan.cover = None; } else {
            validate_media_path(&edit.value, false)?;
            if !root.join("site").join(&edit.value).is_file() { return Err("Media file not found on device".into()); }
            plan.cover = Some(edit.value);
        }
    } else {
        let parts: Vec<&str> = edit.field.split(':').collect();
        let slug = parts.first().ok_or("Missing page")?;
        let menu = if parts.len() == 2 && parts[1] == "title" { Some(menu_title(&plan, slug, &edit.value)?) } else { None };
        let page = plan.pages.iter_mut().find(|p| p.slug == *slug).ok_or("Unknown page")?;
        match parts.as_slice() {
            [_, "title"] => { page.title = menu.unwrap_or_default(); },
            [_, "heading"] => { validate_text(&edit.value, 110, "heading")?; page.heading = edit.value; },
            [_, "intro"] => { validate_text(&edit.value, 480, "introduction")?; page.intro = edit.value; },
            [_, "section", index, name] => {
                let idx = index.parse::<usize>().map_err(|_| "Invalid section number")?;
                let section = page.sections.get_mut(idx).ok_or("Section not found")?;
                match *name {
                    "title" => { validate_text(&edit.value, 100, "section title")?; section.title = edit.value; },
                    "text" => { validate_text(&edit.value, 950, "section text")?; section.text = edit.value; },
                    "image" | "video" => {
                        let is_video = *name == "video";
                        if edit.value.is_empty() {
                            if is_video { section.video = None; } else { section.image = None; }
                        } else {
                            validate_media_path(&edit.value, is_video)?;
                            if !root.join("site").join(&edit.value).is_file() { return Err("Media file not found on device".into()); }
                            if is_video { section.video = Some(edit.value); } else { section.image = Some(edit.value); }
                        }
                    },
                    // More photos for a section: they join its gallery (one per line), up to twelve.
                    "images" => {
                        let mut photos: Vec<String> = section.image.iter().cloned().chain(section.images.iter().cloned()).collect();
                        let mut seen = Vec::new(); photos.retain(|p| if seen.contains(p) { false } else { seen.push(p.clone()); true });
                        for path in edit.value.lines().map(str::trim).filter(|p| !p.is_empty()) {
                            validate_media_path(path, false)?;
                            if !root.join("site").join(path).is_file() { return Err("Media file not found on device".into()); }
                            if !photos.iter().any(|p| p == path) { photos.push(path.to_string()); }
                        }
                        if photos.len() > 12 { return Err("A gallery can hold up to 12 photos. Remove some first.".into()); }
                        section.image = photos.first().cloned();
                        section.images = photos;
                        // "Add your pictures here with this section's photo button" has done its job once there are pictures.
                        if kit_rows::stock_text(&section.text) && section.text.contains("photo button") { section.text.clear(); }
                    },
                    _ => return Err("Unknown field".into()),
                }
            },
            _ => return Err("Unsupported edit target".into()),
        }
    }
    let result=write_plan(root, &plan)?;
    Ok(json!({"ok":true,"field":edit.field,"unchanged":result["unchanged"].as_bool().unwrap_or(false)}))
}
fn merge_design(target:&mut DesignTokens,patch:DesignTokens){
    if patch.background.is_some(){target.background=patch.background;target.styles.remove("page.background");}
    if patch.foreground.is_some(){target.foreground=patch.foreground;target.styles.remove("page.color");}
    if patch.accent.is_some(){target.accent=patch.accent;target.styles.remove("accent.color");}
    if patch.card.is_some(){target.card=patch.card;target.styles.remove("card.background");}
    if patch.soft.is_some(){target.soft=patch.soft;target.styles.remove("secondary.background");}
    target.styles.extend(patch.styles);
    if patch.font.is_some(){target.font=patch.font}
    if patch.layout.is_some(){target.layout=patch.layout}
    if patch.radius.is_some(){target.radius=patch.radius}
    if patch.spacing.is_some(){target.spacing=patch.spacing}
    if patch.motion.is_some(){target.motion=patch.motion}
}
fn reconcile(root:&Path,value:Value)->Result<Value,String>{
    if value.get("schema").and_then(Value::as_str)==Some("pocketweb.patch.v1") ||
       value.get("changes").is_some() {
        let mut patch=value;
        if let Some(map)=patch.as_object_mut(){
            map.insert("schema".into(),json!("pocketweb.patch.v1"));
            map.remove("pages"); map.remove("tagline_extra");
        }
        let parsed:SitePatch=serde_json::from_value(patch).map_err(|e|format!("Invalid AI edit: {e}"))?;
        return apply_patch(root,parsed);
    }
    // Some model versions ignore the requested PATCH schema and return full pages.
    // Reconcile by slug; never delete existing pages or throw away uploaded media.
    let mut normalized=value;
    if let Some(map)=normalized.as_object_mut(){
        map.insert("schema".into(),json!("pocketweb.site.v2"));
        let existing=read_plan(root)?;
        if !map.contains_key("title"){map.insert("title".into(),json!(existing.title));}
        if !map.contains_key("tagline"){map.insert("tagline".into(),json!(existing.tagline));}
    }
    let incoming:SitePlan=serde_json::from_value(normalized).map_err(|e|format!("AI didn't provide a usable edit: {e}"))?;
    let mut existing=read_plan(root)?;
    let mut added=0;
    if !incoming.title.trim().is_empty(){existing.title=incoming.title}
    if !incoming.tagline.trim().is_empty(){existing.tagline=incoming.tagline}
    if !incoming.theme.is_empty(){existing.theme=incoming.theme}
    merge_design(&mut existing.design,incoming.design);
    for proposed in incoming.pages {
        if let Some(page)=existing.pages.iter_mut().find(|p|p.slug==proposed.slug){
            if !proposed.title.trim().is_empty(){page.title=proposed.title}
            if !proposed.heading.trim().is_empty(){page.heading=proposed.heading}
            if !proposed.intro.trim().is_empty(){page.intro=proposed.intro}
            // Maintain media attached in the visual editor even if AI only returned text.
            if !proposed.sections.is_empty() {
                let mut new_sections=proposed.sections;
                for (i,new) in new_sections.iter_mut().enumerate(){
                    if let Some(old)=page.sections.get(i){
                        if new.image.is_none(){new.image=old.image.clone()}
                        if new.video.is_none(){new.video=old.video.clone()}
                        if new.images.is_empty(){new.images=old.images.clone()}
                        if new.kind.is_empty(){new.kind=old.kind.clone()}
                    }
                }
                page.sections=new_sections;
            }
        }else if existing.pages.len()<6 && added<2{
            existing.pages.push(proposed);added+=1;
        }
    }
    write_plan(root,&existing)
}

// A single AI todo may only modify one existing page or the site's validated design.
// Unrelated model output, unsupported fields, and guessed page changes are ignored.
// We never replace a whole website because an LLM returned a full plan.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AiTaskCommand {
    target:String,
    kind:String,
    content:Value,
}
fn ai_task_patch(current:&SitePlan,cmd:AiTaskCommand)->Result<SitePatch,String>{
    let kind=cmd.kind.as_str();
    let mut patch=json!({"schema":"pocketweb.patch.v1"});
    let payload=cmd.content.get("patch")
        .or_else(||cmd.content.get("result"))
        .unwrap_or(&cmd.content);
    if !payload.is_object(){return Err("AI provided no usable change object".into());}
    if matches!(kind,"design"|"site"){
        let design=payload.get("design")
            .or_else(||payload.get("tokens"))
            .or_else(||payload.get("styles"));
        if let Some(value)=design {
            let mut tokens=serde_json::Map::new();
            for field in ["background","foreground","accent","card","soft","font","layout","radius","spacing","motion"]{
                if let Some(v)=value.get(field){tokens.insert(field.into(),v.clone());}
            }
            if !tokens.is_empty(){patch["design"]=Value::Object(tokens);}
        }
        if let Some(theme)=payload.get("theme").and_then(Value::as_str){
            patch["theme"]=json!(theme);
        }
        if kind=="site" {
            if let Some(v)=payload.get("title").and_then(Value::as_str){patch["title"]=json!(v);}
            if let Some(v)=payload.get("tagline").and_then(Value::as_str){patch["tagline"]=json!(v);}
        }
    }else if kind=="remove-page"{
        if payload.get("confirm").and_then(Value::as_bool)!=Some(true){return Err("AI did not confirm the requested page removal".into());}
        if cmd.target=="home"{return Err("Home page cannot be removed".into());}
        if !current.pages.iter().any(|p|p.slug==cmd.target){return Err("Unknown page to remove".into());}
        patch["remove_pages"]=json!([cmd.target]);
    }else if kind=="add-page"{
        if current.pages.len()>=6{return Err("Maximum six pages".into());}
        let incoming=payload.get("page")
            .or_else(||payload.get("pages").and_then(Value::as_array).and_then(|v|v.first()))
            .unwrap_or(payload);
        let candidate:Page=serde_json::from_value(incoming.clone())
            .map_err(|e|format!("AI's new page is incomplete: {e}"))?;
        if current.pages.iter().any(|p|p.slug==candidate.slug){
            return Err("Page already exists; edit it instead".into());
        }
        patch["add_pages"]=json!([candidate]);
    }else if matches!(kind,"text"|"sections"|"page"){
        if !current.pages.iter().any(|p|p.slug==cmd.target){
            return Err(format!("Page '{}' does not exist",cmd.target));
        }
        let candidate=payload.get("changes").and_then(Value::as_array).and_then(|arr|{
            arr.iter().find(|c|c.get("slug").and_then(Value::as_str)==Some(cmd.target.as_str()))
                .or_else(||arr.iter().find(|c|c.get("slug").is_none()))
        }).or_else(||payload.get("pages").and_then(Value::as_array).and_then(|arr|{
            arr.iter().find(|c|c.get("slug").and_then(Value::as_str)==Some(cmd.target.as_str()))
        })).or_else(||payload.get("change")).unwrap_or(payload);
        let mut one=serde_json::Map::new();
        one.insert("slug".into(),json!(cmd.target));
        // A small field/value response avoids sending the complete section list.
        // The target page is chosen by the planner, not by the model's response.
        if let Some(field)=candidate.get("field").and_then(Value::as_str){
            let value=candidate.get("value").and_then(Value::as_str)
                .ok_or("AI returned no text value")?;
            match field {
                "heading" | "intro" | "title" => {one.insert(field.into(),json!(value));}
                _ => {
                    let parts:Vec<&str>=field.split(':').collect();
                    if let ["section", index, name]=parts.as_slice(){
                        let idx=index.parse::<usize>().map_err(|_|"Invalid section number")?;
                        let page=current.pages.iter().find(|p|p.slug==cmd.target).unwrap();
                        let mut sections=serde_json::to_value(&page.sections).map_err(|e|e.to_string())?;
                        let section=sections.get_mut(idx).ok_or("Section not found")?;
                        if !matches!(*name,"title"|"text"){return Err("Only section text or heading can be edited".into());}
                        section[*name]=json!(value);
                        one.insert("sections".into(),sections);
                    }else{return Err("AI returned an unsupported text field".into());}
                }
            }
        }
        if let Some(new)=candidate.get("append_section"){
            if kind!="sections" || candidate.get("field").is_some(){return Err("Unexpected section insertion".into());}
            let page=current.pages.iter().find(|p|p.slug==cmd.target).unwrap();
            if page.sections.iter().filter(|s|!retro::is_toy(&s.kind)).count()>=5{return Err("Maximum five sections per page".into());}
            let title=new.get("title").and_then(Value::as_str).ok_or("AI returned no section heading")?;
            let text=new.get("text").and_then(Value::as_str).ok_or("AI returned no section text")?;
            let mut sections=serde_json::to_value(&page.sections).map_err(|e|e.to_string())?;
            sections.as_array_mut().ok_or("Invalid sections")?.push(json!({"title":title,"text":text,"kind":"text"}));
            one.insert("sections".into(),sections);
        }
        if candidate.get("field").is_none() && candidate.get("append_section").is_none(){for field in ["title","heading","intro","sections"]{
            if let Some(value)=candidate.get(field){
                if !value.is_null(){one.insert(field.into(),value.clone());}
            }
        }}
        if let Some(sections)=one.get("sections").and_then(Value::as_array){
            let previous=current.pages.iter().find(|p|p.slug==cmd.target).unwrap();
            if sections.len()<previous.sections.len(){
                return Err("AI returned a partial section list. Nothing was deleted; retry with a smaller instruction.".into());
            }
        }
        if one.len()<2{return Err("AI described the change but returned no editable fields".into());}
        patch["changes"]=json!([Value::Object(one)]);
    }else{
        return Err(format!("Unsupported edit type: {kind}"));
    }
    serde_json::from_value(patch).map_err(|e|format!("Unusable AI change: {e}"))
}

fn ai_task(root:&Path,cmd:AiTaskCommand)->Result<Value,String>{
    ai_batch(root,vec![cmd])
}

// Validate all tasks against an in-memory copy first. One successful request
// writes one plan and adds exactly one undo entry. A failed task writes nothing.
fn prepare_ai_batch(root:&Path,commands:Vec<AiTaskCommand>)->Result<SitePlan,String>{
    if commands.is_empty() || commands.len()>4 {return Err("Expected one to four small edits".into());}
    let mut plan=read_plan(root)?;
    for command in commands{
        let patch=ai_task_patch(&plan,command)?;
        apply_patch_in_memory(&mut plan,patch)?;
        validate(&plan)?;
    }
    Ok(plan)
}
fn preview_ai_batch(root:&Path,commands:Vec<AiTaskCommand>)->Result<Value,String>{
    let plan=prepare_ai_batch(root,commands)?;
    Ok(json!({"ok":true,"changed":current_snapshot(root)?!=plan_to_json(&plan)}))
}
fn ai_batch(root:&Path,commands:Vec<AiTaskCommand>)->Result<Value,String>{
    let plan=prepare_ai_batch(root,commands)?;
    let result=write_plan(root,&plan)?;
    if result["unchanged"]==true{return Err("This AI request did not change the website".into());}
    Ok(result)
}

fn apply_patch_in_memory(plan:&mut SitePlan, patch:SitePatch)->Result<(),String>{
    if patch.schema != "pocketweb.patch.v1" { return Err("Invalid edit schema".into()); }
    if patch.changes.is_empty() && patch.add_pages.is_empty() && patch.remove_pages.is_empty() &&
       patch.title.is_none() && patch.tagline.is_none() && patch.theme.is_none() &&
       patch.design.is_none() {return Err("AI returned no actual changes".into());}
    if patch.changes.len() > 6 || patch.add_pages.len() > 4 || patch.remove_pages.len() > 6 {
        return Err("Too many changes at once".into());
    }
    if let Some(title) = patch.title { plan.title = title; }
    if let Some(tagline) = patch.tagline { plan.tagline = tagline; }
    if let Some(theme) = patch.theme {
        // Themes only supply defaults; explicit user tokens are never reset.
        plan.theme=normalize_theme(&theme);
    }
    if let Some(design) = patch.design { merge_design(&mut plan.design, design); }
    for slug in patch.remove_pages {
        if slug == "home" { return Err("Home page cannot be deleted".into()); }
        if plan.pages.iter().any(|p|p.parent.as_deref()==Some(slug.as_str())){return Err("A collection still contains entries.".into());}
        let initial = plan.pages.len();
        plan.pages.retain(|p| p.slug != slug);
        if initial == plan.pages.len() { return Err(format!("Unknown page: {slug}")); }
    }
    for change in patch.changes {
        // Two menu entries with one name cannot be told apart, so such a rename is left out.
        let taken = change.title.as_ref().is_some_and(|v| plan.pages.iter().any(|p|
            p.slug != change.slug && p.parent.is_none() && p.title.trim().eq_ignore_ascii_case(v.trim())));
        let p = plan.pages.iter_mut().find(|p| p.slug == change.slug)
            .ok_or_else(|| format!("Page not found: {}", change.slug))?;
        if let Some(v) = change.title { if !taken { p.title = v; } }
        if let Some(v) = change.heading { p.heading = v; }
        if let Some(v) = change.intro { p.intro = v; }
        if let Some(mut sections) = change.sections {
            for (idx,section) in sections.iter_mut().enumerate(){
                if let Some(existing)=p.sections.get(idx){
                    if section.image.is_none(){section.image=existing.image.clone()}
                    if section.video.is_none(){section.video=existing.video.clone()}
                    if section.images.is_empty(){section.images=existing.images.clone()}
                    if section.kind.is_empty(){section.kind=existing.kind.clone()}
                    if section.styles.is_empty(){section.styles=existing.styles.clone()}
                }
            }
            p.sections=sections;
        }
    }
    plan.pages.extend(patch.add_pages);
    Ok(())
}
fn apply_patch(root: &Path, patch: SitePatch) -> Result<Value, String> {
    let mut plan=read_plan(root)?;
    apply_patch_in_memory(&mut plan,patch)?;
    let result=write_plan(root,&plan)?;
    Ok(json!({"ok":true,"pages":plan.pages.len(),
       "updated":!result["unchanged"].as_bool().unwrap_or(false),
       "unchanged":result["unchanged"].as_bool().unwrap_or(false)}))
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct StructureAction {
    action: String,
    #[serde(default)]
    slug: String,
    #[serde(default)]
    index: usize,
    #[serde(default)]
    insert_at: Option<usize>,
    #[serde(default)]
    title: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    images: Vec<String>,
    #[serde(default)]
    video: Option<String>,
    #[serde(default)]
    rows: Vec<Vec<String>>,
    #[serde(default)]
    look: Option<retro::Look>,
}
fn structure(root: &Path, cmd: StructureAction) -> Result<Value, String> {
    let mut site = read_plan(root)?;
    let w = words(&site);
    match cmd.action.as_str() {
        // The look sheet: the same choice an AI edit makes with set_look.
        "look" => retro::apply(&mut site, cmd.look.ok_or("Choose a look.")?)?,
        "add-page" => {
            if own_pages(&site) >= 6 { return Err("The menu has room for six pages. Remove one first to add another.".into()); }
            let slug = cmd.title.trim().to_ascii_lowercase()
                .chars().map(|c| if c.is_ascii_lowercase() || c.is_ascii_digit() { c } else { '-' })
                .collect::<String>()
                .split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
            if slug.is_empty() || slug.len() > 35 || site.pages.iter().any(|p|p.slug == slug) {
                return Err("Choose a unique page name".into());
            }
            validate_text(&cmd.title, 70, "page title")?;
            site.pages.push(Page {
                slug, title: cmd.title.clone(), heading: cmd.title.clone(),
                intro: w.get("new.pageIntro"),
                styles: Default::default(), parent: None, content_type: None, guests: Vec::new(),
                sections: vec![Section { title:w.get("new.firstSection"), text:w.get("new.tapToWrite"), image:None, video:None, images:Vec::new(), kind:String::new(), rows: Vec::new(), styles: Default::default() }],
            });
        },
        "delete-page" => {
            if cmd.slug == "home" { return Err("Home stays: it is the first page people see.".into()); }
            if site.pages.iter().any(|p|p.parent.as_deref()==Some(cmd.slug.as_str())){return Err("Move or remove the collection entries before deleting its page.".into());}
            let old = site.pages.len();
            site.pages.retain(|p|p.slug != cmd.slug);
            if old == site.pages.len() { return Err("Page not found".into()); }
        },
        // A menu page one place earlier or later among the top pages; Home stays first.
        "page-up" | "page-down" => {
            let roots: Vec<usize> = site.pages.iter().enumerate().filter(|(_, p)| p.parent.is_none()).map(|(i, _)| i).collect();
            let at = roots.iter().position(|&i| site.pages[i].slug == cmd.slug).ok_or("Page not found")?;
            let other = if cmd.action == "page-up" { at.checked_sub(1) } else { Some(at + 1).filter(|&n| n < roots.len()) };
            let other = other.filter(|&n| site.pages[roots[n]].slug != "home" && cmd.slug != "home").ok_or("This page cannot move further.")?;
            site.pages.swap(roots[at], roots[other]);
        },
        "add-section" | "delete-section" | "up" | "down" | "set-rows" => {
            // Menu names in use on other top pages: a request's new name only becomes its page's menu name when it is free.
            let taken: Vec<String> = site.pages.iter().filter(|p| p.slug != cmd.slug && p.parent.is_none()).map(|p| p.title.trim().to_lowercase()).collect();
            let p = site.pages.iter_mut().find(|p|p.slug == cmd.slug).ok_or("Page not found")?;
            match cmd.action.as_str() {
                "add-section" => {
                    if retro::is_toy(&cmd.kind) { if p.sections.iter().filter(|s| retro::is_toy(&s.kind)).count() >= retro::MOST { return Err("This page has all the toys it can hold.".into()); } }
                    else if p.sections.iter().filter(|s|s.kind!="collection"&&!retro::is_toy(&s.kind)).count() >= 5 { return Err("Maximum five content sections per page".into()); }
                    let kind = match cmd.kind.as_str() { "gallery" | "contact" | "text" | "buttons" | "hours" | "prices" | "callback" => cmd.kind.clone(), k if kit_rows::KINDS.contains(&k) => cmd.kind.clone(), _ => String::new() };
                    let rows = if cmd.rows.is_empty() { default_rows(&kind) } else { check_rows(&kind, &cmd.rows)? };
                    let mut images = Vec::new();
                    for path in cmd.images.iter().take(12) {
                        validate_media_path(path, false)?;
                        if !images.contains(path) { images.push(path.clone()); }
                    }
                    if kind == "gallery" && images.is_empty() { return Err("Choose one or more photos.".into()); }
                    // Media selected from the device is inserted atomically with
                    // its new section. No placeholder section or second write.
                    if let Some(video)=&cmd.video{
                        validate_media_path(video,true)?;
                        if !root.join("site").join(video).is_file(){return Err("Video file not found on device".into());}
                    }
                    for image in &images{
                        if !root.join("site").join(image).is_file(){return Err("Photo file not found on device".into());}
                    }
                    let title = if kind == "gallery" {
                        w.get("new.gallery")
                    } else if kind == "contact" {
                        w.get("new.contact")
                    } else if let Some((t, _)) = kit_defaults(&kind, w) {
                        t
                    } else if cmd.title.trim().is_empty() {
                        w.get("new.section")
                    } else {
                        cmd.title.clone()
                    };
                    let text = if kind == "gallery" {
                        w.get("new.galleryText")
                    } else if kind == "contact" {
                        w.get("new.contactText")
                    } else if let Some((_, t)) = kit_defaults(&kind, w) {
                        t
                    } else if cmd.video.is_some(){
                        w.get("new.videoText")
                    } else if !images.is_empty(){
                        w.get("new.photoText")
                    } else {
                        w.get("new.addContent")
                    };
                    // Running text has no heading of its own.
                    if !(title.is_empty() && retro::is_toy(&kind)) { validate_text(&title, 100, "section heading")?; }
                    let at=cmd.insert_at.unwrap_or(p.sections.len());
                    if at>p.sections.len(){return Err("Invalid section insertion position".into());}
                    p.sections.insert(at,Section {
                        title, text, image: images.first().cloned(), video: cmd.video, images, kind, rows, styles: Default::default(),
                    });
                },
                "set-rows" => {
                    let section = p.sections.get_mut(cmd.index).ok_or("Invalid section")?;
                    let rows = check_rows(&section.kind, &cmd.rows)?;
                    let named = |rows: &[Vec<String>]| rows.first().map(|r| r.get(1).filter(|l| !l.is_empty()).unwrap_or(&r[0]).clone());
                    let (before, after) = (named(&section.rows), named(&rows));
                    // "Example numbers: replace them …" is done once the rows are the owner's.
                    if rows != section.rows && kit_rows::stock_text(&section.text) && section.text.starts_with("Example ") { section.text.clear(); }
                    section.rows = rows;
                    // An enquiry's heading follows the kind chosen, unless the owner gave it a heading of their own.
                    // The owner's own name for the request goes there too, and onto the page's heading while it said the same.
                    if section.kind == "callback" { if let Some(after) = after {
                        if kit_rows::ENQUIRIES.contains(&section.title.as_str()) || before.as_deref() == Some(section.title.as_str()) { section.title = after.clone(); }
                        if before.as_deref() == Some(p.heading.as_str()) { p.heading = after.clone(); }
                        if before.as_deref() == Some(p.title.as_str()) && p.parent.is_none() && !taken.contains(&after.to_lowercase()) { p.title = after.clone(); }
                    } }
                },
                "delete-section" => {
                    if cmd.index >= p.sections.len() { return Err("Invalid section".into()); }
                    p.sections.remove(cmd.index);
                },
                "up" => {
                    if cmd.index == 0 || cmd.index >= p.sections.len() { return Err("Cannot move section up".into()); }
                    p.sections.swap(cmd.index,cmd.index - 1);
                },
                "down" => {
                    if cmd.index + 1 >= p.sections.len() { return Err("Cannot move section down".into()); }
                    p.sections.swap(cmd.index,cmd.index + 1);
                },
                _ => unreachable!()
            }
        },
        _ => return Err("Unknown editor action".into())
    }
    write_plan(root, &site)
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Post {
    #[serde(default)]
    title: String,
    #[serde(default)]
    caption: String,
    #[serde(default)]
    images: Vec<String>,
    #[serde(default)]
    video: Option<String>,
}
// "11 December 2026" from seconds since 1970 (UTC), without a date library.
fn day_name(secs: u64, w: Words) -> String {
    let z = (secs / 86400) as i64 + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + if month <= 2 { 1 } else { 0 };
    w.f("date.day", &[("day", &day.to_string()), ("month", &w.get(&format!("month.{month}"))), ("year", &year.to_string())])
}
// "Fri, 11 Dec 2026 07:00:00 +0000" (RFC 822, as RSS wants it) from seconds since 1970.
fn rfc822(secs: u64) -> String {
    let day = day_name(secs, Words::of("en"));
    let (d, rest) = day.split_once(' ').unwrap_or(("1", "January 1970"));
    let (month, year) = rest.split_once(' ').unwrap_or(("January", "1970"));
    let weekday = ["Thu","Fri","Sat","Sun","Mon","Tue","Wed"][((secs / 86400) % 7) as usize];
    let s = secs % 86400;
    format!("{weekday}, {d} {} {year} {:02}:{:02}:{:02} +0000", &month[..3], s / 3600, s % 3600 / 60, s % 60)
}
// A post: one entry in the "Posts" collection, newest first, with an optional title and its text. The collection
// page is made on the first post. A post is news: when visitors get this site, it goes online at once, and only it
// (the served copy gets the same entry; other changes being edited stay unpublished).
fn post(root: &Path, key: &SigningKey, cmd: Post) -> Result<Value, String> {
    let mut site = read_plan(root)?;
    if cmd.images.len() > 12 || cmd.images.is_empty() && cmd.video.is_none() && cmd.caption.trim().is_empty() && cmd.title.trim().is_empty() { return Err("Write something or choose up to twelve photos or a video.".into()); }
    if let Some(video) = &cmd.video {
        validate_media_path(video, true)?;
        if !root.join("site").join(video).is_file() { return Err("Video file not found on device".into()); }
    }
    for image in &cmd.images {
        validate_media_path(image, false)?;
        if !root.join("site").join(image).is_file() { return Err("Photo file not found on device".into()); }
    }
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let mut slug = format!("post-{now}");
    while site.pages.iter().any(|p| p.slug == slug) { slug.push('x'); }
    let made = add_post(&mut site, &slug, now, &cmd);
    let mut saved = write_plan(root, &site)?;
    if let Some(mut served) = earlier::served_plan(root).and_then(|v| serde_json::from_value::<SitePlan>(v).ok()) {
        if !served.pages.iter().any(|p| p.slug == slug) { add_post(&mut served, &slug, now, &cmd); }
        saved["online"] = json!(earlier::serve(root, key, &served).is_ok());
    }
    saved["slug"] = json!(slug);
    // The first post adds a page to the menu: the owner is told so.
    if made { saved["new_page"] = json!(words(&site).get("posts.title")); }
    Ok(saved)
}
// Adds the post to `site`; true when the Posts page was made for it.
fn add_post(site: &mut SitePlan, slug: &str, now: u64, cmd: &Post) -> bool {
    // Posts go to the site's posts page, else to a page that already lists entries (a kit's "Latest posts" on Home), else to a new Posts page.
    let parent = site.pages.iter().find(|p| p.slug == "posts").or_else(|| site.pages.iter().find(|p| p.parent.is_none() && p.sections.iter().any(|s| s.kind == "collection"))).map(|p| p.slug.clone());
    let parent = parent.unwrap_or_else(|| "posts".into());
    let made = !site.pages.iter().any(|p| p.slug == parent);
    let w = words(site);
    if made {
        site.pages.push(Page {
            slug: "posts".into(), title: w.get("posts.title"), heading: w.get("posts.title"),
            intro: w.get("posts.intro"),
            styles: Default::default(), parent: None, content_type: None, guests: Vec::new(),
            sections: vec![Section { title: w.get("posts.latest"), text: w.get("posts.newest"), image: None, video: None, images: Vec::new(), kind: "collection".into(), rows: Vec::new(), styles: Default::default() }],
        });
    }
    let date = day_name(now, w);
    // The title is the owner's own, or says what was posted (the date is on the post already). What they typed is the post's text, all of it.
    let what = if cmd.video.is_some() { w.get("post.video") } else if cmd.images.len() == 1 { w.get("post.photo") } else if cmd.images.is_empty() { date.clone() } else { w.f("post.photos", &[("n", &cmd.images.len().to_string())]) };
    let title = cmd.title.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(70).collect::<String>();
    let title = if title.is_empty() { what } else { title };
    let caption = cmd.caption.trim();
    // The date line, unless the title is the date already.
    let date = if title == date { String::new() } else { date };
    site.pages.push(Page {
        slug: slug.to_string(), title: title.clone(), heading: title,
        intro: clip_chars(caption, 480, ""),
        styles: Default::default(), parent: Some(parent), content_type: Some("post".into()), guests: Vec::new(),
        sections: vec![Section { title: String::new(), text: date, image: cmd.images.first().cloned(), video: cmd.video.clone(), images: cmd.images.clone(), kind: "prose".into(), rows: Vec::new(), styles: Default::default() }],
    });
    made
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct GuestbookAction {
    #[serde(default)] on: bool,
    #[serde(default)] name: String,
    #[serde(default)] text: String,
    #[serde(default)] at: u64,
    #[serde(default)] public_key: String,
    #[serde(default)] site: String,
    #[serde(default)] issued: u64,
    #[serde(default)] signature: String,
    #[serde(default)] link: String,
    #[serde(default)] from: String,
    /// The host the note was signed for: the one that handed it over.
    #[serde(default = "party")] host: String,
}
// The guestbook is a root page with the slug "guestbook", made when the owner turns it on.
// Only notes the owner approved are ever stored in the plan.
// A guestbook change is a publish by nature (turning it on, approving or removing a note): when visitors get this
// site, the served copy gets the same change and nothing else.
fn guestbook(root: &Path, key: &SigningKey, action: &str, cmd: GuestbookAction) -> Result<Value, String> {
    let mut site = read_plan(root)?;
    let had = site.pages.iter().any(|p| p.slug == "guestbook");
    if action == "guestbook" && cmd.on == had { return Ok(json!({"ok":true,"on":had})); }
    guestbook_change(&mut site, key, action, &cmd)?;
    let mut saved = write_plan(root, &site)?;
    if let Some(mut served) = earlier::served_plan(root).and_then(|v| serde_json::from_value::<SitePlan>(v).ok()) {
        // The same change: a note approved is put on the served guestbook page even if it was turned on only here.
        let ok = match action {
            "guestbook" => { let has = served.pages.iter().any(|p| p.slug == "guestbook"); has == cmd.on || guestbook_change(&mut served, key, action, &cmd).is_ok() }
            _ => { if action == "guestbook-add" && !served.pages.iter().any(|p| p.slug == "guestbook") { let _ = guestbook_change(&mut served, key, "guestbook", &GuestbookAction { on: true, ..Default::default() }); } guestbook_change(&mut served, key, action, &cmd).is_ok() }
        };
        if ok { saved["online"] = json!(earlier::serve(root, key, &served).is_ok()); }
    }
    saved["on"] = json!(site.pages.iter().any(|p| p.slug == "guestbook"));
    Ok(saved)
}
fn guestbook_change(site: &mut SitePlan, key: &SigningKey, action: &str, cmd: &GuestbookAction) -> Result<(), String> {
    match action {
        "guestbook" if cmd.on => {
            let w = words(site);
            site.pages.push(Page {
                slug: "guestbook".into(), title: w.get("guestbook.title"), heading: w.get("guestbook.title"),
                intro: w.get("guestbook.intro"),
                styles: Default::default(), parent: None, content_type: None, guests: Vec::new(), sections: Vec::new(),
            });
        }
        "guestbook" => site.pages.retain(|p| p.slug != "guestbook"),
        _ => {
            let page = site.pages.iter_mut().find(|p| p.slug == "guestbook").ok_or("Turn the guestbook on first.")?;
            if action == "guestbook-add" {
                let own = hex::encode(Sha256::digest(key.verifying_key().to_bytes()));
                if cmd.site != own { return Err("This note is not signed for this site.".into()); }
                guest_check(&cmd.name, &cmd.text)?;
                if !host_ok(&cmd.host) { return Err("This note has an unknown link.".into()); }
                let from = guest_verify(cmd)?;
                let valid = cmd.link == format!("https://{}/s/{from}/", cmd.host)
                    || cmd.link.strip_prefix("https://").and_then(|r| r.strip_suffix(&format!(".{}/", cmd.host))).is_some_and(short_name_ok);
                if !valid { return Err("This note has an unknown link.".into()); }
                if page.guests.iter().any(|g| g.at == cmd.at && g.from == from) { return Ok(()); }
                page.guests.push(Guest { name: cmd.name.clone(), text: cmd.text.clone(), at: cmd.at, from, link: cmd.link.clone() });
                let extra = page.guests.len().saturating_sub(200);
                page.guests.drain(..extra);
            } else {
                let before = page.guests.len();
                if let Some(i) = page.guests.iter().position(|g| g.at == cmd.at && g.from == cmd.from) { page.guests.remove(i); }
                if before == page.guests.len() { return Err("Note not found".into()); }
            }
        }
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Describe {path:String,#[serde(default)] text:String}
fn describe(root:&Path,cmd:Describe)->Result<Value,String>{
    let mut plan=read_plan(root)?;
    let used=plan.pages.iter().flat_map(|p|&p.sections).any(|s|s.image.as_deref()==Some(&cmd.path)||s.video.as_deref()==Some(&cmd.path)||s.images.contains(&cmd.path));
    if !used{return Err("That photo or video is not on the site.".into())}
    let text=cmd.text.trim();
    if text.is_empty(){plan.alt.remove(&cmd.path);}else{plan.alt.insert(cmd.path,text.chars().take(300).collect());}
    write_plan(root,&plan)
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Bookmark {title:String,url:String}
fn bookmarks(root:&Path)->Result<Vec<Bookmark>,String>{
    let file=root.join("bookmarks.json");
    if !file.exists(){return Ok(Vec::new())}
    serde_json::from_slice(&fs::read(file).map_err(|e|e.to_string())?)
       .map_err(|e|format!("Invalid local bookmarks: {e}"))
}
fn validate_bookmark(item:&Bookmark)->Result<(),String>{
    validate_text(&item.title,85,"bookmark title")?;
    let url=item.url.as_str();
    if !url.starts_with("https://") || url.len()>300 || url.chars().any(char::is_whitespace)
        || url.contains('@') || url.contains('\\') || url.contains('#'){
        return Err("Bookmarks must be public HTTPS links without credentials".into());
    }
    let host=url.trim_start_matches("https://").split('/').next().unwrap_or("");
    if !host.contains('.') || host.starts_with('.') || host.ends_with('.') ||
        host.eq_ignore_ascii_case("localhost") || host.ends_with(".local") ||
        host.ends_with(".internal") || host.contains(':') ||
        host.bytes().all(|c|c.is_ascii_digit() || c==b'.') ||
        !host.bytes().all(|c|c.is_ascii_alphanumeric() || c==b'-'||c==b'.'){
        return Err("Bookmark hostname is invalid".into())
    }
    Ok(())
}
fn bookmark(root:&Path,item:Bookmark)->Result<Value,String>{
    validate_bookmark(&item)?;
    let mut links=bookmarks(root)?;
    if !links.iter().any(|x|x.url==item.url){links.push(item);}
    if links.len()>100{return Err("Maximum 100 curated bookmarks".into())}
    fs::write(root.join("bookmarks.json"),
        serde_json::to_vec_pretty(&links).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
    discover_page(root)?;
    Ok(json!({"ok":true,"links":links.len()}))
}
fn discover_page(root:&Path)->Result<(),String>{ discover_into(root,&root.join("site"),read_plan(root).ok().as_ref()) }
fn discover_into(root:&Path,site:&Path,saved:Option<&SitePlan>)->Result<(),String>{
    let w=saved.map(words).unwrap_or(Words::of("en"));
    let mut links=vec![
        Bookmark{title:w.get("explore.indieweb"),url:"https://indieweb.org/".into()},
        Bookmark{title:w.get("explore.wiby"),url:"https://wiby.me/".into()},
        Bookmark{title:w.get("explore.marginalia"),url:"https://search.marginalia.nu/".into()},
        Bookmark{title:w.get("explore.wander"),url:"https://susam.net/wander/".into()},
    ];
    links.extend(bookmarks(root)?);
    let mut cards=String::new();
    for item in links{
        validate_bookmark(&item)?;
        cards.push_str(&format!("<li><a href=\"{}\" rel=\"noreferrer noopener\">{} <span aria-hidden=\"true\">↗</span></a></li>",
            escape(&item.url),escape(&item.title)));
    }
    let (lang,en)=saved.map(|p|(lang_of(p),english(p))).unwrap_or(("en",""));
    let (brand,menu,styles,stylesheet)=if let Some(plan)=saved.filter(|p|!p.pages.is_empty()){
        let home=plan.pages.iter().find(|p|p.slug=="home").unwrap_or(&plan.pages[0]);
        let (_,scoped)=scoped_colors(plan,home);
        (escape(&plan.title),nav(plan,"discover"),format!("{}{}",design::attributes(&scoped),layout_attribute(plan,home)),format!("<link rel=\"stylesheet\" href=\"/pages/{}.css\">",home.slug))
    }else{("PocketWeb".into(),format!("<a href=\"/\">{}</a>",escape(&w.get("nav.home"))),String::new(),String::new())};
    let mark=saved.map(brand_mark).unwrap_or_else(||"<span aria-hidden=\"true\">✳</span> ".into());
    let t=|key:&str|escape(&w.get(key));
    let (explore,skip,site_nav,eyebrow,h1,lead,note,back)=(t("explore.title"),t("skip"),t("nav.site"),t("explore.eyebrow"),t("explore.h1"),t("explore.lead"),t("explore.note"),escape(&w.f("explore.back",&[("brand",&brand)])));
    let preview=preview_tags(&format!("{explore} · {brand}"),&lead,&brand,None,None);
    let page=format!(r##"<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{explore} · {brand}</title>{preview}<link rel="stylesheet" href="/style.css">{stylesheet}</head><body{styles} class="discover-page"><a class="skip-link" href="#main"{en}>{skip}</a><header class="shell top"><a class="brand" href="/">{mark}{brand}</a><nav aria-label="{site_nav}">{menu}</nav></header><main id="main" tabindex="-1" class="shell work discover-work"{en}><p class="eyebrow">{eyebrow}</p><h1>{h1}</h1><p class="lead">{lead}</p><ul class="discovery-links">{cards}</ul><p class="discovery-note">{note}</p></main><footer class="shell"{en}><a href="/">{back}</a></footer></body></html>"##);
    fs::create_dir_all(site).map_err(|e|e.to_string())?;
    fs::write(site.join("discover.html"),page).map_err(|e|e.to_string())?;
    // Wander-compatible human-curated neighbor list: no crawler, no accounts.
    let wander=site.join("wander");
    fs::create_dir_all(&wander).map_err(|e|e.to_string())?;
    let mut peers=String::from("https://indieweb.org/\nhttps://wiby.me/\n");
    for item in bookmarks(root)? { validate_bookmark(&item)?; peers.push_str(&item.url); peers.push('\n'); }
    fs::write(wander.join("peers.txt"), peers).map_err(|e|e.to_string())?;
    Ok(())
}

// The news feed lists news only: the posts (entries of a collection), each with its text, its date and its first photo.
// Pages are not news, and what the kit put there and the owner never changed is never published, here as on the pages.
fn feed_xml(plan: &SitePlan) -> String {
    let mut items = String::new();
    for page in plan.pages.iter().filter(|p| p.parent.is_some()) {
        let said = |t: &str| if kit_rows::stock_text(t) { String::new() } else { t.trim().to_string() };
        let mut extra = String::from("<category>post</category>");
        if let Some(secs) = page.slug.strip_prefix("post-").and_then(|n| n.trim_end_matches('x').parse::<u64>().ok()) { extra.push_str(&format!("<pubDate>{}</pubDate>", rfc822(secs))); }
        // Every photo once: a post's section names its first photo as `image` and lists it again in `images`.
        let mut photos: Vec<String> = Vec::new();
        for s in &page.sections { for p in s.image.iter().chain(s.images.iter()) { if !photos.contains(p) { photos.push(p.clone()); } } }
        if let Some(photo) = photos.first().filter(|p| p.ends_with(".jpg") || p.ends_with(".jpeg")) { extra.push_str(&format!("<enclosure url=\"/{}\" length=\"0\" type=\"image/jpeg\"/>", escape(photo))); }
        // A post with several photos says how many, so a follower's app can show "2 photos", and lists each (Media RSS), so it can show them all.
        if photos.len() > 1 {
            extra.push_str(&format!("<category>photos {}</category>", photos.len()));
            for p in photos.iter().filter(|p| p.ends_with(".jpg") || p.ends_with(".jpeg")) { extra.push_str(&format!("<media:content url=\"/{}\" medium=\"image\"/>", escape(p))); }
        }
        // The post's own words: its text, then any written sections (not the date line a photo post carries).
        let date = page.slug.strip_prefix("post-").and_then(|n| n.trim_end_matches('x').parse::<u64>().ok()).map(|n| day_name(n, words(plan))).unwrap_or_default();
        let mut text = vec![said(&page.intro)];
        text.extend(page.sections.iter().filter(|s| s.kind != "collection" && s.text.trim() != date).map(|s| said(&s.text)));
        let text = text.into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join("\n\n");
        items.push_str(&format!(
            "<item><title>{}</title><link>{}</link><guid>urn:pocketweb:{}</guid><description>{}</description>{}</item>",
            escape(&said(&page.title)), escape(&format!("/pages/{}.html", page.slug)), escape(&page.slug), escape(&text), extra
        ));
    }
    let tagline = if kit_rows::stock_text(&plan.tagline) { "" } else { plan.tagline.as_str() };
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><rss version=\"2.0\" xmlns:media=\"http://search.yahoo.com/mrss/\"><channel><title>{}</title><description>{}</description><link>/</link>{}</channel></rss>",
        escape(&plan.title), escape(tagline), items
    )
}
fn write_plan(root: &Path, plan: &SitePlan) -> Result<Value, String> {
    validate(plan)?;
    let prior=current_snapshot(root)?;
    let updated=plan_to_json(plan);
    if prior==updated {
        return Ok(json!({"ok":true,"unchanged":true,"pages":plan.pages.len()}))
    }
    let mut hist=history_load(root)?;
    let result=write_plan_direct(root,plan)?;
    remember(&mut hist.undo,prior);
    hist.redo.clear();
    history_save(root,&hist)?;
    Ok(result)
}
// The working copy: site/ is what the editor and its preview show. Visitors never get it; they get live/, which
// only Publish (and the few actions that publish their own change) writes (earlier.rs).
fn write_plan_direct(root: &Path, plan: &SitePlan) -> Result<Value, String> {
    validate(plan)?;
    let site = root.join("site");
    let manifest=site.join("manifest.json");
    if manifest.exists(){fs::remove_file(manifest).map_err(|e|e.to_string())?;}
    render_site(root,&site,plan)?;
    fs::write(root.join("last-plan.json"), serde_json::to_vec_pretty(&plan_to_json(plan)).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(json!({"ok":true,"pages":plan.pages.len(),"title":plan.title,"theme":if plan.theme.is_empty(){"editorial"}else{&plan.theme}}))
}
// Every page of `plan` into `site` (the working copy or the next served copy). Photos are not copied: they stay in site/media.
// The page visitors get for an address the site does not have: in the site's look, with its menu and a way home.
fn not_found_page(plan: &SitePlan) -> Page {
    let w = words(plan);
    Page { slug: "404".into(), title: w.get("notfound.title"), heading: w.get("notfound.title"), intro: w.get("notfound.text"), sections: vec![], styles: Default::default(), parent: None, content_type: None, guests: vec![] }
}
fn not_found_html(plan: &SitePlan) -> String {
    let w = words(plan);
    render(plan, &not_found_page(plan)).replacen("</p></div>", &format!("</p><p><a class=\"biz-btn\" href=\"/\">{}</a></p></div>", escape(&w.get("notfound.home"))), 1)
}
// The one small script (player.js): a player to tap, or photos that open large (where it adds swiping).
fn plan_needs_script(plan: &SitePlan) -> bool {
    plan.pages.iter().any(|p| p.sections.iter().any(|x| {
        let photos = x.images.len() + usize::from(x.image.as_ref().is_some_and(|i| !x.images.contains(i)));
        (x.kind == "gallery" || photos > 1) && photos > 0 || x.kind == "links" && x.rows.iter().any(|r| r.get(1).is_some_and(|u| kit_rows::player(u).is_some_and(|(_, e)| e.is_some())))
    }))
}
fn render_site(root: &Path, site: &Path, plan: &SitePlan) -> Result<(), String> {
    HEARTS.with(|h| *h.borrow_mut() = read_hearts(root));
    let pages_dir = site.join("pages");
    if pages_dir.is_dir() {
        for item in fs::read_dir(&pages_dir).map_err(|e| e.to_string())? {
            let item = item.map_err(|e| e.to_string())?;
            if item.file_type().map_err(|e| e.to_string())?.is_file()
                && matches!(item.path().extension().and_then(|e|e.to_str()),Some("html"|"css")) {
                fs::remove_file(item.path()).map_err(|e| e.to_string())?;
            }
        }
    }
    fs::create_dir_all(&pages_dir).map_err(|e| e.to_string())?;
    let collections_dir=site.join("collections");
    if collections_dir.exists(){fs::remove_dir_all(&collections_dir).map_err(|e|e.to_string())?;}
    let home = plan.pages.iter().find(|p| p.slug == "home").unwrap_or(&plan.pages[0]);
    // No generated JS or HTML supplied by the model gets executed.
    fs::write(site.join("index.html"), render(plan, home)).map_err(|e| e.to_string())?;
    for page in &plan.pages {
        fs::write(pages_dir.join(format!("{}.css",page.slug)),page_stylesheet(plan,page)).map_err(|e|e.to_string())?;
        if page.slug != home.slug {
            fs::write(
                site.join("pages").join(format!("{}.html", page.slug)),
                render(plan, page),
            )
            .map_err(|e| e.to_string())?;
        }
    }
    for page in plan.pages.iter().filter(|p|p.parent.is_none()){
        let count=collection_pages(plan,page);
        if count>1{
            let dir=collections_dir.join(&page.slug);
            fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
            for n in 1..count{fs::write(dir.join(format!("{}.html",n+1)),render_at(plan,page,n)).map_err(|e|e.to_string())?;}
        }
    }
    if fs::read_dir(site).map_err(|e| e.to_string())?.flatten().any(|f| f.file_name() == "player.js") { fs::remove_file(site.join("player.js")).map_err(|e| e.to_string())?; }
    if site.join("retro.js").is_file() { fs::remove_file(site.join("retro.js")).map_err(|e| e.to_string())?; }
    if retro::plan_needs_script(plan) { fs::write(site.join("retro.js"), include_str!("retro.js")).map_err(|e| e.to_string())?; }
    if plan_needs_script(plan) { fs::write(site.join("player.js"), include_str!("player.js")).map_err(|e| e.to_string())?; }
    fs::write(site.join("404.html"), not_found_html(plan)).map_err(|e| e.to_string())?;
    fs::write(pages_dir.join("404.css"), page_stylesheet(plan, &not_found_page(plan))).map_err(|e| e.to_string())?;
    fs::write(site.join("style.css"), format!("{}\n{}\n{}\n{}\n{}",css(&plan.theme),design_css(&plan.design,&plan.theme),format!("{}\n{}",include_str!("retro-published.css"),design::css()),include_str!("a11y-published.css"),".discover-work{max-width:820px}.discover-page .discovery-links{list-style:none;padding:0;display:grid;gap:12px;margin:32px 0}.discover-page .discovery-links a{display:flex;justify-content:space-between;gap:16px;background:var(--card);color:var(--card-ink,var(--ink));border:1px solid var(--soft);border-radius:8px;padding:18px;text-decoration:none}.discover-page .discovery-links a:hover,.discover-page .discovery-links a:focus-visible{text-decoration:underline}.discovery-note{font-size:.9em}.article-page .hero{display:block;max-width:780px;padding-top:56px;padding-bottom:24px}.article-page .hero .art,.article-page .work>.eyebrow,.article-page .work>.section-heading{display:none}.article-page .work{max-width:780px;padding-top:0}.article-page .grid{display:block}.article-page :where(.feature.prose){background:transparent;color:var(--ink);border:0;min-height:0;padding:0;margin:0 0 24px}.article-page :where(.feature.prose) h2{color:inherit;margin:18px 0 10px}.article-page :where(.feature.prose) p{color:inherit;margin:0;white-space:pre-line}.collection{grid-column:1/-1}.more-pages{margin-top:70px}.art label{color:var(--soft-ink,var(--ink))}.collection-list{display:grid;gap:12px}.collection-item{border-top:1px solid currentColor;padding:12px 0}.collection-item h3,.collection-item p{margin:0}.collection-item a{text-decoration:underline}.collection-item img{display:block;width:100%;max-height:70vh;object-fit:cover;border-radius:12px;margin-bottom:10px}.post-hearts{margin:8px 0 0;font-weight:600}.post-hearts small{font-weight:400;opacity:.8;margin-left:6px}.collection-pagination{display:flex;align-items:center;justify-content:space-between;gap:12px}.breadcrumb{font-size:.9em}.feature>p,.hero .lead{white-space:pre-line}.feature>p:empty,.hero .lead:empty{display:none}")).map_err(|e| e.to_string())?;
    fs::write(site.join("feed.xml"), feed_xml(plan)).map_err(|e| e.to_string())?;
    discover_into(root,site,Some(plan))?;
    // The search index holds what visitors can see: no hidden kit pages, no kit words.
    let index = plan.pages.iter().filter(|p|p.slug==home.slug||p.parent.is_some()||kit_rows::page_shown(plan,p)).map(|p| {
        json!({"title":p.title,"url":if p.slug==home.slug{"/".to_string()} else {format!("/pages/{}.html",p.slug)},"description":if kit_rows::stock_text(&p.intro){""}else{p.intro.as_str()}})
    }).collect::<Vec<_>>();
    fs::create_dir_all(site.join("search")).map_err(|e| e.to_string())?;
    fs::write(site.join("search").join("index.json"), json!({"version":1,"documents":index}).to_string()).map_err(|e| e.to_string())
}
fn plan_to_json(plan: &SitePlan) -> Value {
    let mut out = plan_pages_json(plan);
    if !plan.lang.is_empty() { out["lang"] = json!(plan.lang); }
    if !plan.alt.is_empty() { out["alt"] = json!(plan.alt); }
    if let Some(cover) = &plan.cover { out["cover"] = json!(cover); }
    if !plan.phone_country.is_empty() { out["phone_country"] = json!(plan.phone_country); }
    if let Some(mark) = &plan.mark { out["mark"] = json!(mark); }
    out
}
fn plan_pages_json(plan: &SitePlan) -> Value {
    json!({"schema": plan.schema, "title": plan.title, "tagline": plan.tagline,
        "theme": plan.theme,"design":plan.design,"pages":plan.pages.iter().map(|p| {
            let mut page=json!({"slug":p.slug,"title":p.title,"heading":p.heading,"intro":p.intro,
                "sections":p.sections.iter().map(|s|{
                    let mut section=json!({"title":s.title,"text":s.text,"image":s.image,"video":s.video,"images":s.images,"kind":s.kind});
                    if !s.rows.is_empty(){section["rows"]=json!(s.rows);}
                    if !s.styles.is_empty(){section["styles"]=json!(s.styles);}
                    section
                }).collect::<Vec<_>>()
            });
            if !p.styles.is_empty(){page["styles"]=json!(p.styles);}
            if let Some(parent)=&p.parent{page["parent"]=json!(parent);}
            if let Some(kind)=&p.content_type{page["content_type"]=json!(kind);}
            if !p.guests.is_empty(){page["guests"]=json!(p.guests);}
            page
        }).collect::<Vec<_>>()})
}
fn identity(root: &Path) -> Result<SigningKey, String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(root, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
    }
    let path = root.join("identity.key");
    if path.exists() {
        let raw = fs::read(path).map_err(|e| e.to_string())?;
        let bytes: [u8; 32] = raw.try_into().map_err(|_| "Invalid private key file".to_string())?;
        return Ok(SigningKey::from_bytes(&bytes));
    }
    let k = SigningKey::generate(&mut OsRng);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut f = options.open(path).map_err(|e| e.to_string())?;
    f.write_all(&k.to_bytes()).map_err(|e| e.to_string())?;
    f.sync_all().map_err(|e| e.to_string())?;
    Ok(k)
}
fn collect(base: &Path, dir: &Path, files: &mut BTreeMap<String, String>) -> Result<(), String> {
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        if kind.is_symlink() { return Err("Site symlink forbidden".into()); }
        if kind.is_dir() { collect(base, &entry.path(), files)?; continue; }
        let path = entry.path();
        if path.file_name().and_then(|n| n.to_str()) == Some("manifest.json") { continue; }
        let raw = fs::read(&path).map_err(|e| e.to_string())?;
        if raw.len() > 100_000_000 { return Err("File too large to publish".into()); }
        let rel = path.strip_prefix(base).map_err(|e| e.to_string())?.to_string_lossy().replace('\\', "/");
        files.insert(rel, hex::encode(Sha256::digest(&raw)));
    }
    Ok(())
}
#[derive(Deserialize)]
struct AdvertiseRequest {
    direct: String,
    #[serde(default)]
    onion: Option<String>,
}
/// The host a site is on unless its owner chose another one.
const PARTY: &str = "pocketweb.party";
fn party() -> String { PARTY.into() }
fn is_id(id: &str) -> bool { id.len() == 64 && id.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) }
/// A public domain name in lowercase: no numeric address, no port, nothing that only exists on a local network (registry/src/host.js says the same).
fn host_ok(host: &str) -> bool {
    host.len() <= 120 && host.contains('.') && host.bytes().any(|c| c.is_ascii_lowercase())
        && host.split('.').all(|p| !p.is_empty() && p.len() <= 63 && !p.starts_with('-') && !p.ends_with('-') && p.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-'))
        && host.rsplit('.').next().is_some_and(|tld| !["local", "internal", "localhost", "lan", "home", "arpa"].contains(&tld) && !tld.bytes().all(|c| c.is_ascii_digit()))
}
/// The host named in a request from the app; none means pocketweb.party.
fn host_of(spec: &Value) -> Result<String, String> {
    match spec["host"].as_str() {
        None | Some("") => Ok(party()),
        Some(h) if host_ok(h) => Ok(h.into()),
        _ => Err("That is not a host's address.".into()),
    }
}
/// The first lines of a text signed for one host. It names the host, so that what is signed for one is worthless at every other.
/// pocketweb.party came first: the shorter form means that host, and no other host takes it.
fn signed_for(kind: &str, host: &str) -> String {
    if host == PARTY { format!("pocketweb-{kind}-v1\n") } else { format!("pocketweb-{kind}-v2\n{host}\n") }
}
fn now_secs() -> Result<u64, String> { Ok(SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs()) }
fn move_canonical(public_key: &str, host: &str, to: &str, name: &str, issued: u64) -> String {
    format!("pocketweb-move-v1\n{public_key}\n{host}\n{to}\n{name}\n{issued}\n")
}
/// Signs "from now on my site is at `to`" for the host it leaves (`name`: its short name there). An empty `to` takes it back.
fn move_sign(key: &SigningKey, spec: &Value) -> Result<Value, String> {
    let (host, to, name) = (host_of(spec)?, spec["to"].as_str().unwrap_or(""), spec["name"].as_str().unwrap_or(""));
    if !to.is_empty() && (!host_ok(to) || to == host) { return Err("That is not a host's address.".into()); }
    if !name.is_empty() && (to.is_empty() || !short_name_ok(name)) { return Err("A name is 3 to 32 small letters, digits or hyphens.".into()); }
    let (issued, public_key) = (now_secs()?, hex::encode(key.verifying_key().to_bytes()));
    let signature = hex::encode(key.sign(move_canonical(&public_key, &host, to, name, issued).as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"host":host,"to":to,"name":name,"issued":issued,"signature":signature}))
}
/// Whether the site `id` itself signed this note that it moved. A host hands the note on; only the site's own key makes it true.
fn move_verify(spec: &Value) -> Result<Value, String> {
    let bad = || "This move is not signed by that site.".to_string();
    let (id, note) = (spec["id"].as_str().unwrap_or(""), &spec["note"]);
    let text = |k: &str| note[k].as_str().unwrap_or("");
    let (host, to, name) = (text("host"), text("to"), text("name"));
    if !is_id(id) || !host_ok(host) || !host_ok(to) || !(name.is_empty() || short_name_ok(name)) { return Err(bad()); }
    let key: [u8; 32] = hex::decode(text("public_key")).ok().and_then(|b| b.try_into().ok()).ok_or_else(bad)?;
    let signature: [u8; 64] = hex::decode(text("signature")).ok().and_then(|b| b.try_into().ok()).ok_or_else(bad)?;
    let issued = note["issued"].as_u64().ok_or_else(bad)?;
    if hex::encode(Sha256::digest(key)) != id { return Err(bad()); }
    VerifyingKey::from_bytes(&key).map_err(|_| bad())?
        .verify(move_canonical(text("public_key"), host, to, name, issued).as_bytes(), &Signature::from_bytes(&signature)).map_err(|_| bad())?;
    Ok(json!({"ok":true,"host":host,"to":to,"name":name,"issued":issued}))
}
/// Signs for a domain of the owner's own at a host. An empty domain gives it back.
fn domain_sign(key: &SigningKey, spec: &Value) -> Result<Value, String> {
    let (host, domain) = (host_of(spec)?, spec["domain"].as_str().unwrap_or(""));
    if !domain.is_empty() && !host_ok(domain) { return Err("That is not a domain.".into()); }
    let (issued, public_key) = (now_secs()?, hex::encode(key.verifying_key().to_bytes()));
    let signature = hex::encode(key.sign(format!("{}{public_key}\n{domain}\n{issued}\n", signed_for("domain", &host)).as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"domain":domain,"issued":issued,"signature":signature}))
}
fn registry_direct_ok(url: &str) -> bool {
    if let Some((host, id)) = url.strip_prefix("https://").and_then(|s| s.strip_suffix('/')).and_then(|s| s.split_once("/s/")) {
        return host_ok(host) && is_id(id);
    }
    let Some(host) = url.strip_prefix("https://").and_then(|s| s.strip_suffix('/')) else { return false };
    if host.is_empty() || host.contains('/') || host.contains(':') || host.contains('@') || host.contains('?') {
        return false;
    }
    if host.eq_ignore_ascii_case("localhost") || host.ends_with(".local") || host.ends_with(".internal") {
        return false;
    }
    if host.parse::<std::net::IpAddr>().is_ok() { return false; }
    host.contains('.') && host.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'.' || c == b'-')
}
fn advertise(root: &Path, key: &SigningKey, direct: &str, onion: &str) -> Result<Value, String> {
    if !onion.is_empty() { return Err("Onion registration is not set up on this phone yet".into()); }
    if !registry_direct_ok(direct) { return Err("Directory address must be a public https origin".into()); }
    let seq_path = root.join("registry-sequence");
    let previous: u64 = fs::read_to_string(&seq_path).ok().and_then(|v| v.trim().parse().ok()).unwrap_or(0);
    let issued = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    // At least the time, so a phone that takes this site over is ahead of the one that had it.
    let next = previous.checked_add(1).ok_or("Registration sequence overflow")?.max(issued);
    let expires = issued + 6 * 3600;
    let public_key = hex::encode(key.verifying_key().to_bytes());
    let canonical = format!("pocketweb-registry-v1\n{public_key}\n{next}\n{issued}\n{expires}\n{direct}\n{onion}\n");
    let signature = hex::encode(key.sign(canonical.as_bytes()).to_bytes());
    fs::write(&seq_path, format!("{next}\n")).map_err(|e| e.to_string())?;
    Ok(json!({"ok":true,"public_key":public_key,"sequence":next,"issued":issued,"expires":expires,"direct":direct,"onion":onion,"signature":signature}))
}
fn short_name_ok(name: &str) -> bool {
    name.len() >= 3 && name.len() <= 32
        && name.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        && !name.starts_with('-') && !name.ends_with('-') && !name.contains("--")
}
fn guest_check(name: &str, text: &str) -> Result<(), String> {
    let n = name.chars().count();
    if n == 0 || n > 40 || name.contains(['\n', '\r']) { return Err("A name is 1 to 40 characters on one line.".into()); }
    let t = text.chars().count();
    if t == 0 || t > 500 || text.contains(['\n', '\r']) { return Err("A note needs one to 500 characters.".into()); }
    Ok(())
}
fn guest_canonical(host: &str, public_key: &str, site: &str, issued: u64, name: &str, text: &str) -> String {
    format!("{}{public_key}\n{site}\n{issued}\n{name}\n{text}\n", signed_for("guest", host))
}
/// The id of the site that signed this note, or an error.
fn guest_verify(cmd: &GuestbookAction) -> Result<String, String> {
    let bad = || "This note's signature is not valid.".to_string();
    let key: [u8; 32] = hex::decode(&cmd.public_key).ok().and_then(|b| b.try_into().ok()).ok_or_else(bad)?;
    let signature: [u8; 64] = hex::decode(&cmd.signature).ok().and_then(|b| b.try_into().ok()).ok_or_else(bad)?;
    VerifyingKey::from_bytes(&key).map_err(|_| bad())?
        .verify(guest_canonical(&cmd.host, &cmd.public_key, &cmd.site, cmd.issued, &cmd.name, &cmd.text).as_bytes(), &Signature::from_bytes(&signature)).map_err(|_| bad())?;
    Ok(hex::encode(Sha256::digest(key)))
}
/// Signs a guestbook note for another site with this site's key.
fn guest_sign(key: &SigningKey, host: &str, site: &str, name: &str, text: &str) -> Result<Value, String> {
    let own = hex::encode(Sha256::digest(key.verifying_key().to_bytes()));
    if site.len() != 64 || !site.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) { return Err("That is not a site address.".into()); }
    if site == own { return Err("You cannot sign your own guestbook.".into()); }
    let text = text.replace("\r\n", " ").replace(['\n', '\r'], " ");
    let (name, text) = (name.trim(), text.trim());
    guest_check(name, text)?;
    let issued = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let public_key = hex::encode(key.verifying_key().to_bytes());
    let signature = hex::encode(key.sign(guest_canonical(host, &public_key, site, issued, name, text).as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"site":site,"issued":issued,"name":name,"text":text,"signature":signature}))
}
/// Signs a knock on another site's door with this site's key. The name is the title the visitor sees.
fn knock_sign(key: &SigningKey, host: &str, site: &str, name: &str) -> Result<Value, String> {
    let own = hex::encode(Sha256::digest(key.verifying_key().to_bytes()));
    if site.len() != 64 || !site.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) { return Err("That is not a site address.".into()); }
    if site == own { return Err("You cannot knock on your own site.".into()); }
    let name = name.trim();
    let n = name.chars().count();
    if n == 0 || n > 40 || name.contains(['\n', '\r']) { return Err("A name is 1 to 40 characters on one line.".into()); }
    let issued = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let public_key = hex::encode(key.verifying_key().to_bytes());
    let signature = hex::encode(key.sign(format!("{}{public_key}\n{site}\n{issued}\n{name}\n", signed_for("knock", host)).as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"site":site,"issued":issued,"name":name,"signature":signature}))
}
/// Signs that the site `by` brought this one. The directory credits it once, and only for a new site.
fn brought_sign(key: &SigningKey, host: &str, by: &str) -> Result<Value, String> {
    let own = hex::encode(Sha256::digest(key.verifying_key().to_bytes()));
    if by.len() != 64 || !by.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) { return Err("That is not a site address.".into()); }
    if by == own { return Err("You cannot bring yourself.".into()); }
    let issued = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let public_key = hex::encode(key.verifying_key().to_bytes());
    let signature = hex::encode(key.sign(format!("{}{public_key}\n{by}\n{issued}\n", signed_for("brought", host)).as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"by":by,"issued":issued,"signature":signature}))
}
const LISTING_CATEGORIES: [&str; 29] = ["Food and drink", "Café", "Bakery", "Market stall", "Handyman", "Plumber", "Electrician", "Gardener", "Cleaning", "Hairdresser", "Beauty", "Health", "Fitness", "Tutor", "Music lessons", "Photographer", "Artist", "Maker", "Repair", "Car care", "Removals", "Bike shop", "Shop", "Pet care", "Childcare", "Events", "Holiday rental", "Club or society", "Other"];
/// Signs this site's entry in the directory "near you": a category from the fixed list, a country code, up to three towns (comma-separated) and one line, with the site's title (cut at 60 characters). An empty category signs the removal of the listing. No coordinates and no street address exist here.
fn listing_sign(root: &Path, key: &SigningKey, spec: &Value) -> Result<Value, String> {
    let field = |name: &str| spec[name].as_str().unwrap_or("").trim().to_string();
    let (category, country, town, line) = (field("category"), field("country"), field("town"), field("line"));
    // Towns are written with ", " between them, however they were typed (a stray comma is dropped).
    let town = town.split(',').map(str::trim).filter(|t| !t.is_empty()).collect::<Vec<_>>().join(", ");
    let one_line = |t: &str, min: usize, max: usize, what: &str| if (min..=max).contains(&t.chars().count()) && !t.chars().any(|c| c.is_control()) { Ok(()) } else { Err(format!("{what} needs {min} to {max} characters on one line.")) };
    let title = if category.is_empty() {
        if !country.is_empty() || !town.is_empty() || !line.is_empty() { return Err("Removing a listing carries no other words.".into()); }
        String::new()
    } else {
        if !LISTING_CATEGORIES.contains(&category.as_str()) { return Err("Choose a category from the list.".into()); }
        if country.len() != 2 || !country.bytes().all(|c| c.is_ascii_uppercase()) { return Err("A country is a two letter code like DE.".into()); }
        // Up to three towns, separated by commas ("Leeds, Bradford"): the directory lists the site under each. Signed as one line.
        let towns: Vec<&str> = town.split(',').map(str::trim).collect();
        if towns.len() > 3 { return Err("Name at most three towns.".into()); }
        for t in &towns {
            one_line(t, 2, 40, "The town")?;
            if !t.chars().any(|c| c.is_alphanumeric()) { return Err("The town needs letters.".into()); }
        }
        one_line(&line, 1, 80, "The line")?;
        let title: String = read_plan(root)?.title.chars().map(|c| if c.is_control() { ' ' } else { c }).take(60).collect::<String>().trim().to_string();
        if title.is_empty() { return Err("Give your site a title first.".into()); }
        title
    };
    let issued = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let public_key = hex::encode(key.verifying_key().to_bytes());
    let signature = hex::encode(key.sign(format!("{}{public_key}\n{issued}\n{category}\n{country}\n{town}\n{line}\n{title}\n", signed_for("listing", &host_of(spec)?)).as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"issued":issued,"category":category,"country":country,"town":town,"line":line,"title":title,"signature":signature}))
}
/// Signs for the short name this site wants at the directory. An empty name gives the name back.
fn claim_name(key: &SigningKey, host: &str, name: &str) -> Result<Value, String> {
    if !name.is_empty() && !short_name_ok(name) {
        return Err("A name is 3 to 32 small letters, digits or hyphens.".into());
    }
    let issued = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let public_key = hex::encode(key.verifying_key().to_bytes());
    let canonical = format!("{}{public_key}\n{name}\n{issued}\n", signed_for("name", host));
    let signature = hex::encode(key.sign(canonical.as_bytes()).to_bytes());
    Ok(json!({"public_key":public_key,"name":name,"issued":issued,"signature":signature}))
}
// Signs the pages in `dir` and the photos the plan uses (they stay in site/media): the manifest lists exactly what
// visitors may be given, so a photo added since the last Publish is not served.
fn sign_dir(root: &Path, dir: &Path, key: &SigningKey, media: &[String]) -> Result<Value, String> {
    if !dir.join("index.html").exists() { return Err("Create a website before signing".into()); }
    let seq_path = root.join("sequence");
    let previous: u64 = fs::read_to_string(&seq_path).ok().and_then(|v| v.trim().parse().ok()).unwrap_or(0);
    let next = previous.checked_add(1).ok_or("Version number overflow")?;
    let mut hashes = BTreeMap::new();
    collect(dir, dir, &mut hashes)?;
    for path in media {
        let Ok(raw) = fs::read(root.join("site").join(path)) else { continue };
        hashes.insert(path.clone(), hex::encode(Sha256::digest(&raw)));
    }
    let time = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let payload = ManifestPayload {
        format: "pocketweb-manifest-v1".into(),
        sequence: next,
        valid_from: time,
        valid_until: time + 7 * 86400,
        public_key: hex::encode(key.verifying_key().to_bytes()),
        files: hashes,
    };
    let mut signed_input = b"PocketWeb signed manifest v1\0".to_vec();
    signed_input.extend(serde_json::to_vec(&payload).map_err(|e| e.to_string())?);
    let signature = hex::encode(key.sign(&signed_input).to_bytes());
    fs::write(dir.join("manifest.json"), serde_json::to_vec_pretty(&json!({"payload":payload,"signature":signature})).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    fs::write(seq_path, format!("{next}\n")).map_err(|e| e.to_string())?;
    Ok(json!({"ok":true,"sequence":next,"public_key":hex::encode(key.verifying_key().to_bytes())}))
}
fn run(root: &str, action: &str, input: &str) -> Result<Value, String> {
    let base = Path::new(root);
    let key = identity(base)?;
    earlier::migrate(base, &key);
    match action {
        "identity" => Ok(json!({"public_key":hex::encode(key.verifying_key().to_bytes())})),
        // The site key as 24 words, to write down. Whoever has them owns the address.
        "identity-words" => {
            let words = bip39::Mnemonic::from_entropy(&key.to_bytes()).map_err(|e| e.to_string())?;
            Ok(json!({"words":words.to_string()}))
        }
        // Takes over the site key those 24 words stand for. The key this phone had is kept aside.
        "identity-restore" => {
            if input.len() > 2000 { return Err("That is too long for a recovery phrase.".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            let typed = spec["words"].as_str().unwrap_or("").to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ");
            let words = bip39::Mnemonic::parse_normalized(&typed)
                .map_err(|_| "These are not the 24 words of a recovery phrase. Check for a missing or misspelled word.".to_string())?;
            let bytes: [u8; 32] = words.to_entropy().try_into()
                .map_err(|_| "A recovery phrase has 24 words.".to_string())?;
            let restored = SigningKey::from_bytes(&bytes);
            if restored.verifying_key() != key.verifying_key() {
                fs::write(base.join("identity.key.previous"), key.to_bytes()).map_err(|e| e.to_string())?;
                fs::write(base.join("identity.key"), bytes).map_err(|e| e.to_string())?;
            }
            Ok(json!({"ok":true,"public_key":hex::encode(restored.verifying_key().to_bytes())}))
        }
        "plan" => {
            let saved = base.join("last-plan.json");
            let hist=history_load(base)?;
            if !saved.is_file() { return Ok(json!({"ok":true,"exists":false,"can_undo":can_undo(&hist),"can_redo":!hist.redo.is_empty(),"changed":false})); }
            let value: Value = serde_json::from_slice(&fs::read(saved).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
            // changed: visitors get this site and the working copy differs from it (earlier.rs).
            Ok(json!({"ok":true,"exists":true,"plan":value,"can_undo":can_undo(&hist),"can_redo":!hist.redo.is_empty(),"changed":earlier::changed(base),"online":earlier::serving_own(base)}))
        },
        "generate" => {
            if input.len() > 50_000 { return Err("AI output was too long".into()); }
            let mut plan: SitePlan = serde_json::from_str(input).map_err(|e| format!("The AI response was not a website plan: {e}"))?;
            repair_generated(&mut plan);
            write_plan(base, &plan)
        }
        "save" => {
            if input.len()>2_000_000{return Err("Site is too large to save.".into())}
            let mut plan:SitePlan=serde_json::from_str(input).map_err(|e|format!("Invalid saved site: {e}"))?;
            // The editor does not carry approved guestbook notes; only the guestbook actions change them.
            if let Ok(old)=read_plan(base){
                // A hand-typed menu name is refused instead of being quietly replaced by the plan check.
                for i in 0..plan.pages.len(){
                    let (slug,title)=(plan.pages[i].slug.clone(),plan.pages[i].title.clone());
                    if old.pages.iter().any(|o|o.slug==slug&&o.title!=title){plan.pages[i].title=menu_title(&plan,&slug,&title)?;}
                }
                // Neither does it carry the language or photo descriptions (older editors drop them): an empty or
                // missing one keeps the saved value, and a description set to "" is removed.
                if plan.lang.is_empty(){plan.lang=old.lang.clone();}
                if plan.phone_country.is_empty(){plan.phone_country=old.phone_country.clone();}
                if plan.mark.is_none(){plan.mark=old.mark.clone();}
                // The editor drops the cover too; "" is how it removes one.
                if plan.cover.is_none(){plan.cover=old.cover.clone();}
                if plan.cover.as_deref()==Some(""){plan.cover=None;}
                let mut alt=old.alt.clone();
                alt.extend(std::mem::take(&mut plan.alt));
                alt.retain(|_,text|!text.trim().is_empty());
                plan.alt=alt;
                let kept=old.pages.into_iter().find(|p|p.slug=="guestbook").map(|p|p.guests);
                if let (Some(kept),Some(page))=(kept,plan.pages.iter_mut().find(|p|p.slug=="guestbook")){page.guests=kept;}
            }
            // Editing an existing site must not run the lossy initial-generation repair.
            write_plan(base,&plan)
        },
        "content_preview" | "content_create" => {
            if input.len()>32_000{return Err("Content draft is too large.".into())}
            let draft:edit_tools::ContentDraft=serde_json::from_str(input).map_err(|e|format!("Invalid content draft: {e}"))?;
            edit_tools::create_content(base,draft,action=="content_create")
        },
        "inline" => {
            if input.len() > 5000 { return Err("Inline edit too long".into()); }
            let edit: InlineChange = serde_json::from_str(input).map_err(|e|e.to_string())?;
            change_text(base, edit)
        },
        "bookmark" => {
            let item:Bookmark=serde_json::from_str(input).map_err(|e|e.to_string())?;
            bookmark(base,item)
        },
        // A description of a photo or video for people who cannot see it; empty removes it.
        "describe" => {
            let cmd:Describe=serde_json::from_str(input).map_err(|e|e.to_string())?;
            describe(base,cmd)
        },
        "discover" => {discover_page(base)?;Ok(json!({"ok":true}))},
        "undo" => undo_or_redo(base,true),
        "redo" => undo_or_redo(base,false),
        "design_registry" => Ok(json!({"ok":true,"tokens":design::registry()})),
        "edit_registry" => Ok(edit_tools::registry()),
        "starter" => presets::starter(input),
        "starter_fill" => presets::fill(input),
        "dress" => retro::dress(input),
        "tools_preview" | "tools_commit" => {
            if input.len()>32_000{return Err("Edit transaction too large".into())}
            let commands:Vec<edit_tools::EditTool>=serde_json::from_str(input)
                .map_err(|e|format!("Invalid tool call: {e}"))?;
            edit_tools::transaction(base,commands,action=="tools_commit")
        },
        "ai_preview" => {
            if input.len()>28_000 {return Err("AI edit batch too long".into())}
            let commands:Vec<AiTaskCommand>=serde_json::from_str(input)
                .map_err(|e|format!("AI edit batch invalid: {e}"))?;
            preview_ai_batch(base,commands)
        },
        "ai_batch" => {
            if input.len()>28_000 {return Err("AI edit batch too long".into())}
            let commands:Vec<AiTaskCommand>=serde_json::from_str(input)
                .map_err(|e|format!("AI edit batch invalid: {e}"))?;
            ai_batch(base,commands)
        },
        "ai_task" => {
            if input.len()>14_000 {return Err("AI task too long".into())}
            let cmd:AiTaskCommand=serde_json::from_str(input)
                .map_err(|e|format!("AI task command invalid: {e}"))?;
            ai_task(base,cmd)
        },
        "reconcile" => {
            if input.len()>50000 {return Err("AI edit too long".into())}
            let value:Value=serde_json::from_str(input).map_err(|e|format!("Malformed AI edit: {e}"))?;
            reconcile(base,value)
        },
        "patch" => {
            if input.len() > 30000 { return Err("AI edit too long".into()); }
            let patch: SitePatch = serde_json::from_str(input).map_err(|e|e.to_string())?;
            apply_patch(base, patch)
        },
        // Start new: the current site is kept as an earlier site (and, when online, stays served until the new one is published).
        "clear" => earlier::set_aside(base),
        "earlier" => earlier::list(base),
        "bring_back" => {
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            earlier::bring_back(base, spec["id"].as_str().unwrap_or(""))
        },
        "structure" => {
            let cmd: StructureAction = serde_json::from_str(input).map_err(|e| e.to_string())?;
            structure(base, cmd)
        },
        "post" => {
            let cmd: Post = serde_json::from_str(input).map_err(|e| e.to_string())?;
            post(base, &key, cmd)
        },
        "guestbook" | "guestbook-add" | "guestbook-remove" => {
            let cmd: GuestbookAction = serde_json::from_str(input).map_err(|e| e.to_string())?;
            guestbook(base, &key, action, cmd)
        },
        // The working copy becomes what visitors get. Regenerating it with the current renderer is not an edit (no undo step).
        "publish" => {
            if !base.join("last-plan.json").is_file() { return Err("Create a website before signing".into()); }
            let plan=read_plan(base)?;
            write_plan_direct(base,&plan)?;
            earlier::serve(base,&key,&plan)
        },
        // What visitors get compared with the working copy: online (this site's copy is served) and changed (they differ).
        "served" => earlier::status(base),
        // A heart came: the served copy is made again from the plan it was made from, so only the heart counts change online;
        // edits not published yet stay private. Nothing to do for a site that is not online.
        "hearts" => {
            let Some(served) = earlier::served_plan(base) else { return Ok(json!({"ok":true,"online":false})) };
            let plan: SitePlan = serde_json::from_value(served).map_err(|e| format!("Invalid saved site: {e}"))?;
            earlier::serve(base, &key, &plan)
        },
        // The served copy with one change of its own (a friend put on the site), the working copy's other changes left out.
        "serve" => {
            if input.len()>2_000_000{return Err("Site is too large to save.".into())}
            if !earlier::serving_own(base) { return Ok(json!({"ok":true,"online":false})); }
            let plan:SitePlan=serde_json::from_str(input).map_err(|e|format!("Invalid saved site: {e}"))?;
            earlier::serve(base,&key,&plan)
        },
        "claim-name" => {
            if input.len() > 200 { return Err("Name was too long".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            claim_name(&key, &host_of(&spec)?, spec["name"].as_str().unwrap_or(""))
        }
        "guest-sign" => {
            if input.len() > 4000 { return Err("Note was too long".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            guest_sign(&key, &host_of(&spec)?, spec["site"].as_str().unwrap_or(""), spec["name"].as_str().unwrap_or(""), spec["text"].as_str().unwrap_or(""))
        }
        "listing-sign" => {
            if input.len() > 2000 { return Err("Listing was too long".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            listing_sign(base, &key, &spec)
        }
        "knock-sign" => {
            if input.len() > 1000 { return Err("Name was too long".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            knock_sign(&key, &host_of(&spec)?, spec["site"].as_str().unwrap_or(""), spec["name"].as_str().unwrap_or(""))
        }
        "brought-sign" => {
            if input.len() > 1000 { return Err("Address was too long".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            brought_sign(&key, &host_of(&spec)?, spec["by"].as_str().unwrap_or(""))
        }
        "move-sign" | "move-verify" | "domain-sign" => {
            if input.len() > 2000 { return Err("Address was too long".into()); }
            let spec: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
            match action { "move-sign" => move_sign(&key, &spec), "move-verify" => move_verify(&spec), _ => domain_sign(&key, &spec) }
        }
        "advertise" => {
            if input.len() > 2000 { return Err("Registration was too long".into()); }
            let spec: AdvertiseRequest = serde_json::from_str(input).map_err(|e| e.to_string())?;
            advertise(base, &key, &spec.direct, spec.onion.as_deref().unwrap_or(""))
        }
        _ => Err("Unsupported action".into()),
    }
}
#[no_mangle]
pub extern "C" fn pocketweb_call(root: *const c_char, action: *const c_char, input: *const c_char) -> *mut c_char {
    let result = std::panic::catch_unwind(|| -> Result<Value, String> {
        if root.is_null() || action.is_null() || input.is_null() { return Err("Invalid native arguments".into()); }
        let root = unsafe { CStr::from_ptr(root) }.to_str().map_err(|e| e.to_string())?;
        let action = unsafe { CStr::from_ptr(action) }.to_str().map_err(|e| e.to_string())?;
        let input = unsafe { CStr::from_ptr(input) }.to_str().map_err(|e| e.to_string())?;
        run(root, action, input)
    });
    let value = match result {
        Ok(Ok(value)) => value,
        Ok(Err(err)) => json!({"error":err}),
        Err(_) => json!({"error":"Internal Rust error"}),
    };
    CString::new(value.to_string()).expect("JSON has no NUL").into_raw()
}
#[no_mangle]
pub extern "C" fn pocketweb_free(ptr: *mut c_char) {
    if !ptr.is_null() { unsafe { drop(CString::from_raw(ptr)); } }
}
fn jni_call(
    mut env: jni::JNIEnv,
    root: jni::objects::JString, action: jni::objects::JString, input: jni::objects::JString,
) -> jni::sys::jstring {
    let output = (|| -> Result<Value, String> {
        let root: String = env.get_string(&root).map_err(|e| e.to_string())?.into();
        let action: String = env.get_string(&action).map_err(|e| e.to_string())?.into();
        let input: String = env.get_string(&input).map_err(|e| e.to_string())?.into();
        run(&root, &action, &input)
    })();
    let text = match output { Ok(v) => v.to_string(), Err(e) => json!({"error":e}).to_string() };
    env.new_string(text).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut())
}
#[no_mangle]
pub extern "system" fn Java_dev_pocketweb_app_MainActivity_nativeCall(
    env: jni::JNIEnv, _object: jni::objects::JObject,
    root: jni::objects::JString, action: jni::objects::JString, input: jni::objects::JString,
) -> jni::sys::jstring { jni_call(env, root, action, input) }
#[no_mangle]
pub extern "system" fn Java_dev_pocketweb_app_HostService_nativeCall(
    env: jni::JNIEnv, _object: jni::objects::JObject,
    root: jni::objects::JString, action: jni::objects::JString, input: jni::objects::JString,
) -> jni::sys::jstring { jni_call(env, root, action, input) }
#[cfg(test)] mod a11y_tests;
#[cfg(test)] mod kits_tests;
#[cfg(test)]
mod tests {
    use super::*;
    fn temporary() -> std::path::PathBuf {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!("pocketweb-site-test-{now}"));
        fs::create_dir_all(&path).unwrap();
        path
    }
    #[test]
    fn builds_real_pages_instead_of_echoing_prompt() {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Example Maker",
        "tagline":"Independent digital work","theme":"editorial","pages":[
        {"slug":"home","title":"Home","heading":"Ideas made tangible","intro":"I build useful digital experiences.",
         "sections":[{"title":"Approach","text":"Clarity, curiosity and craft."}]},
        {"slug":"portfolio","title":"Portfolio","heading":"Selected work",
         "intro":"A place for projects and experiments.","sections":[{"title":"Projects","text":"Selected work will appear here."}]},
        {"slug":"about","title":"About","heading":"A little about me","intro":"Work and interests.","sections":[]}]}"##;
        let result = run(path.to_str().unwrap(), "generate", plan).unwrap();
        assert_eq!(result["pages"], 3);
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home.contains("Ideas made tangible"));
        assert!(home.contains("pages/portfolio.html"));
        assert!(!home.contains("create a website"));
        let portfolio = fs::read_to_string(path.join("site/pages/portfolio.html")).unwrap();
        assert!(portfolio.contains("Selected work"));
        assert!(fs::read_to_string(path.join("site/style.css")).unwrap().contains("@media"));
        let signed = run(path.to_str().unwrap(), "publish", "{}").unwrap();
        assert_eq!(signed["sequence"], 1);
        assert!(path.join("live/manifest.json").exists());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn returns_editable_plan_after_generation() {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"My Studio","tagline":"Ideas",
        "theme":"warm","pages":[
        {"slug":"home","title":"Home","heading":"Welcome","intro":"An introduction.","sections":[]},
        {"slug":"about","title":"About","heading":"About","intro":"An about page.","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", plan).unwrap();
        let saved = run(path.to_str().unwrap(), "plan", "{}").unwrap();
        assert_eq!(saved["plan"]["pages"][1]["slug"], "about");
        assert_eq!(saved["plan"]["title"], "My Studio");
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn conversational_patch_and_direct_edit_are_safe() {
        let path = temporary();
        let starter = r##"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Hi","pages":[
          {"slug":"home","title":"Home","heading":"Hello","intro":"Intro","sections":[{"title":"One","text":"Body"}]},
          {"slug":"about","title":"About","heading":"Me","intro":"About me","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", starter).unwrap();
        let patch = r##"{"schema":"pocketweb.patch.v1","changes":[{"slug":"home","heading":"New headline"}],
                       "theme":"night"}"##;
        run(path.to_str().unwrap(), "patch", patch).unwrap();
        let inline = r##"{"field":"home:section:0:text","value":"My <script> is just text"}"##;
        run(path.to_str().unwrap(), "inline", inline).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("New headline"));
        assert!(html.contains("data-pocket-edit=\"home:section:0:text\""));
        assert!(html.contains("My &lt;script&gt; is just text"));
        assert!(!html.contains("<script>"));
        let bad = r#"{"field":"../../etc:heading","value":"bad"}"#;
        assert!(run(path.to_str().unwrap(), "inline", bad).is_err());
        let saved = run(path.to_str().unwrap(), "plan", "{}").unwrap();
        assert_eq!(saved["plan"]["theme"], "night");
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn the_recovery_phrase_brings_the_site_key_to_another_phone() {
        let old = temporary();
        let new = temporary();
        let before = run(old.to_str().unwrap(), "identity", "{}").unwrap();
        let words = run(old.to_str().unwrap(), "identity-words", "{}").unwrap()["words"].as_str().unwrap().to_string();
        assert_eq!(words.split(' ').count(), 24);
        assert_ne!(run(new.to_str().unwrap(), "identity", "{}").unwrap(), before);
        let typed = format!("  {}\n", words.to_uppercase().replace(' ', "  "));
        run(new.to_str().unwrap(), "identity-restore", &json!({"words":typed}).to_string()).unwrap();
        assert_eq!(run(new.to_str().unwrap(), "identity", "{}").unwrap(), before);
        assert!(new.join("identity.key.previous").is_file());
        let wrong = words.rsplitn(2, ' ').nth(1).unwrap().to_string() + " zebra";
        assert!(run(new.to_str().unwrap(), "identity-restore", &json!({"words":wrong}).to_string()).is_err()
            || run(new.to_str().unwrap(), "identity", "{}").unwrap() != before);
        assert!(run(new.to_str().unwrap(), "identity-restore", r#"{"words":"one two three"}"#).is_err());
        // The newer phone's listing is ahead of anything the old one signed.
        let listing = run(new.to_str().unwrap(), "advertise", r#"{"direct":"https://example.org/"}"#).unwrap();
        assert!(listing["sequence"].as_u64().unwrap() >= listing["issued"].as_u64().unwrap());
        let _ = fs::remove_dir_all(old);
        let _ = fs::remove_dir_all(new);
    }
    #[test]
    fn what_is_signed_for_one_host_names_it_and_a_move_is_only_true_from_the_site_itself() {
        let (path, other) = (temporary(), temporary());
        let (p, o) = (path.to_str().unwrap(), other.to_str().unwrap());
        let public = |root: &str| run(root,"identity","{}").unwrap()["public_key"].as_str().unwrap().to_string();
        let id_of = |key: &str| hex::encode(Sha256::digest(hex::decode(key).unwrap()));
        let (key, mine, theirs) = (public(p), id_of(&public(p)), id_of(&public(o)));
        let holds = |text: &str, signature: &Value| {
            let k: [u8; 32] = hex::decode(&key).unwrap().try_into().unwrap();
            let sig: [u8; 64] = hex::decode(signature.as_str().unwrap()).unwrap().try_into().unwrap();
            VerifyingKey::from_bytes(&k).unwrap().verify(text.as_bytes(), &Signature::from_bytes(&sig)).is_ok()
        };
        // The host is in the text of everything signed for one, and pocketweb.party keeps the shorter form of the apps before.
        let c = run(p,"claim-name",r#"{"name":"maya","host":"other.example"}"#).unwrap();
        assert!(holds(&format!("pocketweb-name-v2\nother.example\n{key}\nmaya\n{}\n", c["issued"]), &c["signature"]));
        assert!(!holds(&format!("pocketweb-name-v1\n{key}\nmaya\n{}\n", c["issued"]), &c["signature"]));
        let k = run(p,"knock-sign",&json!({"site":theirs,"name":"Maya","host":"other.example"}).to_string()).unwrap();
        assert!(holds(&format!("pocketweb-knock-v2\nother.example\n{key}\n{theirs}\n{}\nMaya\n", k["issued"]), &k["signature"]));
        let d = run(p,"domain-sign",r#"{"domain":"maya.example","host":"other.example"}"#).unwrap();
        assert!(holds(&format!("pocketweb-domain-v2\nother.example\n{key}\nmaya.example\n{}\n", d["issued"]), &d["signature"]));
        for bad in ["localhost", "10.0.0.1", "router.local", "Other.example", "other.example:8080", "other.example/", "a..b", "a.example\nb"] {
            assert!(run(p,"claim-name",&json!({"name":"maya","host":bad}).to_string()).is_err(), "{bad:?}");
            assert!(run(p,"move-sign",&json!({"to":bad}).to_string()).is_err(), "{bad:?}");
            assert!(run(p,"domain-sign",&json!({"domain":bad}).to_string()).is_err(), "{bad:?}");
        }
        assert!(run(p,"advertise",&json!({"direct":format!("https://other.example/s/{mine}/")}).to_string()).is_ok());
        assert!(run(p,"advertise",&json!({"direct":format!("https://router.local/s/{mine}/")}).to_string()).is_err());
        // A follower believes a move only when the site's own key signed it.
        let note = run(p,"move-sign",r#"{"to":"other.example","name":"maya"}"#).unwrap();
        let check = |id: &str, note: &Value| run(o,"move-verify",&json!({"id":id,"note":note}).to_string());
        assert_eq!(check(&mine, &note).unwrap()["to"], "other.example");
        assert!(check(&theirs, &note).is_err());
        for (k, v) in [("to", json!("evil.example")), ("host", json!("evil.example")), ("name", json!("eve")), ("issued", json!(1)), ("public_key", json!(public(o))), ("to", json!(""))] {
            let mut n = note.clone(); n[k] = v;
            assert!(check(&mine, &n).is_err(), "{k}");
        }
        assert!(run(p,"move-sign",r#"{"to":"pocketweb.party"}"#).is_err());
        // A guestbook note belongs to the host that handed it over.
        run(p,"generate",r#"{"schema":"pocketweb.site.v2","title":"E","tagline":"T","pages":[{"slug":"home","title":"H","heading":"W","intro":"Hi","sections":[]}]}"#).unwrap();
        run(p,"guestbook",r#"{"on":true}"#).unwrap();
        let mut n = run(o,"guest-sign",&json!({"site":mine,"name":"Ann","text":"Hi","host":"other.example"}).to_string()).unwrap();
        n["at"] = json!(5); n["link"] = json!("https://ann.other.example/");
        assert!(run(p,"guestbook-add",&n.to_string()).is_err());
        n["host"] = json!("other.example");
        run(p,"guestbook-add",&n.to_string()).unwrap();
        assert!(fs::read_to_string(path.join("site/pages/guestbook.html")).unwrap().contains("https://ann.other.example/"));
        fs::remove_dir_all(path).unwrap();
        fs::remove_dir_all(other).unwrap();
    }
    #[test]
    fn a_name_claim_is_signed_by_the_site_key() {
        let path = temporary();
        let claim = run(path.to_str().unwrap(), "claim-name", r#"{"name":"le-petit-four"}"#).unwrap();
        let key: [u8; 32] = hex::decode(claim["public_key"].as_str().unwrap()).unwrap().try_into().unwrap();
        let signature: [u8; 64] = hex::decode(claim["signature"].as_str().unwrap()).unwrap().try_into().unwrap();
        let text = format!("pocketweb-name-v1\n{}\nle-petit-four\n{}\n", claim["public_key"].as_str().unwrap(), claim["issued"]);
        VerifyingKey::from_bytes(&key).unwrap().verify(text.as_bytes(), &Signature::from_bytes(&signature)).unwrap();
        assert_eq!(run(path.to_str().unwrap(), "claim-name", r#"{"name":""}"#).unwrap()["name"], "");
        for bad in ["ab", "Anna", "-anna", "an--na", "a.b"] {
            assert!(run(path.to_str().unwrap(), "claim-name", &json!({"name":bad}).to_string()).is_err(), "{bad}");
        }
        let _ = fs::remove_dir_all(path);
    }
    #[test]
    fn a_patch_cannot_give_two_menu_entries_the_same_name() {
        let path = temporary();
        let starter = r##"{"schema":"pocketweb.site.v2","title":"Alex","tagline":"Hi","pages":[
          {"slug":"home","title":"Portfolio","heading":"Alex","intro":"Intro","sections":[]},
          {"slug":"about","title":"About","heading":"Me","intro":"About me","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", starter).unwrap();
        let patch = r##"{"schema":"pocketweb.patch.v1","title":"Matthias","changes":[
          {"slug":"about","title":" portfolio","heading":"Matthias"}]}"##;
        run(path.to_str().unwrap(), "patch", patch).unwrap();
        let saved = run(path.to_str().unwrap(), "plan", "{}").unwrap();
        assert_eq!(saved["plan"]["title"], "Matthias");
        assert_eq!(saved["plan"]["pages"][1]["title"], "About");
        assert_eq!(saved["plan"]["pages"][1]["heading"], "Matthias");
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_generated_site_has_no_two_menu_entries_with_one_name() {
        let path = temporary();
        let starter = r##"{"schema":"pocketweb.site.v2","title":"MatthiasKainer","tagline":"Hi","pages":[
          {"slug":"home","title":"MatthiasKainer","heading":"Hello","intro":"Intro","sections":[]},
          {"slug":"interests","title":"MatthiasKainer","heading":"Interests","intro":"I","sections":[]},
          {"slug":"about","title":"MatthiasKainer","heading":"Interests","intro":"A","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", starter).unwrap();
        let saved = run(path.to_str().unwrap(), "plan", "{}").unwrap();
        assert_eq!(saved["plan"]["pages"][1]["title"], "Interests");
        assert_eq!(saved["plan"]["pages"][2]["title"], "About");
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn menu_pages_move_by_hand_and_home_stays_first() {
        let path = temporary();
        let r = path.to_str().unwrap();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Small web","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Hello","intro":"Welcome","sections":[]},
          {"slug":"about","title":"About","heading":"About","intro":"Text","sections":[]},
          {"slug":"menu","title":"Menu","heading":"Menu","intro":"Text","sections":[]}]}"#;
        run(r,"generate",plan).unwrap();
        let order = || run(r,"plan","{}").unwrap()["plan"]["pages"].as_array().unwrap().iter().map(|p| p["slug"].as_str().unwrap().to_string()).collect::<Vec<_>>().join(",");
        run(r,"structure",r#"{"action":"page-up","slug":"menu"}"#).unwrap();
        assert_eq!(order(), "home,menu,about");
        assert!(run(r,"structure",r#"{"action":"page-up","slug":"menu"}"#).is_err(), "nothing goes above Home");
        assert!(run(r,"structure",r#"{"action":"page-down","slug":"about"}"#).is_err());
        assert!(run(r,"structure",r#"{"action":"page-down","slug":"home"}"#).is_err());
        run(r,"structure",r#"{"action":"page-down","slug":"menu"}"#).unwrap();
        assert_eq!(order(), "home,about,menu");
        let nav = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(nav.find(">About<").unwrap() < nav.find(">Menu<").unwrap());
        // The menu does not send visitors elsewhere, and no heading or label is filler the owner never wrote.
        assert!(!nav.contains("Explore") && !nav.contains("INDEPENDENT WEB") && !nav.contains("A little more about this place"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_long_post_caption_is_cut_between_words() {
        assert_eq!(clip_words("Festival weekend was great and the crowd was wonderful thanks everybody", 40, "x"), "Festival weekend was great and the…");
        assert_eq!(clip_words("Short one", 40, "x"), "Short one");
        assert_eq!(clip_words("", 40, "11 December 2026"), "11 December 2026");
    }
    #[test]
    fn visual_editor_add_move_photo_validation() {
        let path = temporary();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Small web","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Hello","intro":"Welcome","sections":[{"title":"First","text":"A"},{"title":"Second","text":"B"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Text","sections":[]}]}"#;
        run(path.to_str().unwrap(),"generate",plan).unwrap();
        run(path.to_str().unwrap(),"structure",r#"{"action":"up","slug":"home","index":1}"#).unwrap();
        let new = run(path.to_str().unwrap(),"plan","{}").unwrap();
        assert_eq!(new["plan"]["pages"][0]["sections"][0]["title"],"Second");
        run(path.to_str().unwrap(),"structure",r#"{"action":"add-section","slug":"home"}"#).unwrap();
        run(path.to_str().unwrap(),"structure",r#"{"action":"add-page","title":"Contact"}"#).unwrap();
        assert!(run(path.to_str().unwrap(),"inline",r#"{"field":"home:section:0:image","value":"../secrets.jpg"}"#).is_err());
        assert_eq!(run(path.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"].as_array().unwrap().len(),3);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_photo_post_becomes_the_newest_entry_of_a_posts_page() {
        let path = temporary();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[{"title":"Media","text":"A demo"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(path.to_str().unwrap(),"generate",plan).unwrap();
        assert!(run(path.to_str().unwrap(),"post",r#"{"caption":"Hi","images":["media/absent.jpg"]}"#).is_err());
        fs::create_dir_all(path.join("site/media")).unwrap();
        fs::write(path.join("site/media/one.jpg"),b"jpeg").unwrap();
        fs::write(path.join("site/media/two.jpg"),b"jpeg").unwrap();
        let first = run(path.to_str().unwrap(),"post",r#"{"caption":"First tomatoes\nAfter a long spring.","images":["media/one.jpg","media/two.jpg"]}"#).unwrap();
        let slug = first["slug"].as_str().unwrap().to_string();
        let second = run(path.to_str().unwrap(),"post",r#"{"images":["media/two.jpg"]}"#).unwrap();
        assert_ne!(second["slug"].as_str().unwrap(), slug);
        let list = fs::read_to_string(path.join("site/pages/posts.html")).unwrap();
        let newest = list.find(second["slug"].as_str().unwrap()).unwrap();
        assert!(newest < list.find(&format!("{slug}.html")).unwrap());
        assert!(list.contains("<img src=\"/media/one.jpg\""));
        assert!(list.contains("First tomatoes"));
        let entry = fs::read_to_string(path.join(format!("site/pages/{slug}.html"))).unwrap();
        assert!(entry.contains("media/one.jpg") && entry.contains("media/two.jpg") && entry.contains("After a long spring."));
        assert!(fs::read_to_string(path.join("site/feed.xml")).unwrap().contains(&slug));
        assert_eq!(day_name(1797001200, Words::of("en")), "11 December 2026");
        assert_eq!(day_name(1797001200, Words::of("de")), "11.\u{a0}Dezember 2026");
        assert_eq!(rfc822(1797001200), "Fri, 11 Dec 2026 15:00:00 +0000");
        let feed = fs::read_to_string(path.join("site/feed.xml")).unwrap();
        assert!(feed.contains(&format!("<link>/pages/{slug}.html</link><guid>urn:pocketweb:{slug}</guid>")) && feed.contains("<category>post</category><pubDate>") && feed.contains("<enclosure url=\"/media/one.jpg\""));
        // The post with two photos says so; the one with a single photo does not.
        assert_eq!(feed.matches("<category>photos 2</category>").count(), 1);
        // Two photos are two (the first is not counted again), and each is listed for a follower's app.
        assert!(!feed.contains("<category>photos 3</category>"));
        assert!(feed.contains("<media:content url=\"/media/one.jpg\" medium=\"image\"/><media:content url=\"/media/two.jpg\" medium=\"image\"/>"));
        assert_eq!(feed.matches("<media:content").count(), 2);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_post_may_carry_a_video() {
        let path = temporary();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[{"title":"Media","text":"A demo"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(path.to_str().unwrap(),"generate",plan).unwrap();
        assert!(run(path.to_str().unwrap(),"post",r#"{"video":"media/absent.mp4"}"#).is_err());
        fs::create_dir_all(path.join("site/media")).unwrap();
        fs::write(path.join("site/media/clip.mp4"),b"video").unwrap();
        assert!(run(path.to_str().unwrap(),"post",r#"{"video":"media/clip.jpg"}"#).is_err());
        assert!(run(path.to_str().unwrap(),"post",r#"{"video":"../clip.mp4"}"#).is_err());
        let made = run(path.to_str().unwrap(),"post",r#"{"video":"media/clip.mp4"}"#).unwrap();
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html",made["slug"].as_str().unwrap()))).unwrap();
        assert!(entry.contains("<video class=\"section-video\" controls preload=\"metadata\" playsinline src=\"/media/clip.mp4\"") && entry.contains("og:video\" content=\"/media/clip.mp4\""));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_brought_record_is_signed_for_the_site_that_showed_this_one() {
        let (a, b) = (temporary(), temporary());
        let (mine, theirs) = (a.to_str().unwrap(), b.to_str().unwrap());
        let key = run(mine,"identity","{}").unwrap()["public_key"].as_str().unwrap().to_string();
        let own = hex::encode(Sha256::digest(hex::decode(&key).unwrap()));
        let by = hex::encode(Sha256::digest(hex::decode(run(theirs,"identity","{}").unwrap()["public_key"].as_str().unwrap()).unwrap()));
        let r = run(mine,"brought-sign",&json!({"by":by}).to_string()).unwrap();
        assert_eq!(r["by"], by.as_str());
        assert_eq!(r["public_key"], key.as_str());
        let text = format!("pocketweb-brought-v1\n{key}\n{by}\n{}\n", r["issued"]);
        let signature: [u8; 64] = hex::decode(r["signature"].as_str().unwrap()).unwrap().try_into().unwrap();
        VerifyingKey::from_bytes(&hex::decode(&key).unwrap().try_into().unwrap()).unwrap().verify(text.as_bytes(), &Signature::from_bytes(&signature)).unwrap();
        // Not yourself, and an address is 64 hex characters.
        assert!(run(mine,"brought-sign",&json!({"by":own}).to_string()).is_err());
        assert!(run(mine,"brought-sign",&json!({"by":"nope"}).to_string()).is_err());
        assert!(run(mine,"brought-sign",&json!({}).to_string()).is_err());
        fs::remove_dir_all(a).unwrap();
        fs::remove_dir_all(b).unwrap();
    }
    #[test]
    fn a_knock_is_signed_for_another_site_with_a_short_name() {
        let (a, b) = (temporary(), temporary());
        let (mine, theirs) = (a.to_str().unwrap(), b.to_str().unwrap());
        let key = run(mine,"identity","{}").unwrap()["public_key"].as_str().unwrap().to_string();
        let own = hex::encode(Sha256::digest(hex::decode(&key).unwrap()));
        let site = hex::encode(Sha256::digest(hex::decode(run(theirs,"identity","{}").unwrap()["public_key"].as_str().unwrap()).unwrap()));
        let k = run(mine,"knock-sign",&json!({"site":site,"name":"  Maya's Bakery "}).to_string()).unwrap();
        assert_eq!(k["name"], "Maya's Bakery");
        assert_eq!(k["public_key"], key.as_str());
        let text = format!("pocketweb-knock-v1\n{key}\n{site}\n{}\nMaya's Bakery\n", k["issued"]);
        let signature: [u8; 64] = hex::decode(k["signature"].as_str().unwrap()).unwrap().try_into().unwrap();
        VerifyingKey::from_bytes(&hex::decode(&key).unwrap().try_into().unwrap()).unwrap().verify(text.as_bytes(), &Signature::from_bytes(&signature)).unwrap();
        // Not your own site, not an address, and a name is one to 40 characters on one line.
        assert!(run(mine,"knock-sign",&json!({"site":own,"name":"A"}).to_string()).is_err());
        assert!(run(mine,"knock-sign",&json!({"site":"nope","name":"A"}).to_string()).is_err());
        assert!(run(mine,"knock-sign",&json!({"site":site,"name":"  "}).to_string()).is_err());
        assert!(run(mine,"knock-sign",&json!({"site":site,"name":"n".repeat(41)}).to_string()).is_err());
        assert!(run(mine,"knock-sign",&json!({"site":site,"name":"a\nb"}).to_string()).is_err());
        fs::remove_dir_all(a).unwrap();
        fs::remove_dir_all(b).unwrap();
    }
    #[test]
    fn a_guestbook_note_over_300_characters_is_folded_behind_more() {
        let w = Words::of("en");
        assert_eq!(folded_note("Short & sweet", w), "<p>Short &amp; sweet</p>");
        let long = format!("{} end", "word ".repeat(70));
        let html = folded_note(&long, w);
        assert!(html.contains("<details class=\"gb-more\"><summary>More</summary>") && html.ends_with("end</p></details>"));
        assert!(html.starts_with("<p>word word") && html.contains("…</p>"));
        let all = html.replace("…</p><details class=\"gb-more\"><summary>More</summary><p>", " ").replace("</p></details>", "").replace("<p>", "");
        assert_eq!(all.split_whitespace().count(), 71, "nothing is lost");
    }
    #[test]
    fn a_guestbook_keeps_only_signed_notes_and_links_back_escaped_newest_first_and_capped() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let other = temporary();
        let o = other.to_str().unwrap();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(p,"generate",plan).unwrap();
        let mine = hex::encode(Sha256::digest(hex::decode(run(p,"identity","{}").unwrap()["public_key"].as_str().unwrap()).unwrap()));
        let theirs = hex::encode(Sha256::digest(hex::decode(run(o,"identity","{}").unwrap()["public_key"].as_str().unwrap()).unwrap()));
        let sign = |name: &str, text: &str, at: u64, link: &str| {
            let mut n = run(o,"guest-sign",&json!({"site":mine,"name":name,"text":text}).to_string()).unwrap();
            n["at"] = json!(at); n["link"] = json!(link);
            n.to_string()
        };
        let url = format!("https://pocketweb.party/s/{theirs}/");
        assert!(run(p,"guestbook-add",&sign("A","x",1,&url)).is_err());
        run(p,"guestbook",r#"{"on":true}"#).unwrap();
        let page = fs::read_to_string(path.join("site/pages/guestbook.html")).unwrap();
        assert!(page.contains("href=\"/sign\"") && !page.contains("<form") && !page.contains("<textarea") && !page.contains("<script"));
        run(p,"guestbook-add",&sign("<b>Ann</b>","Hello <a href=\"http://x.y\">http://x.y</a>\nline two",1797001200,&url)).unwrap();
        run(p,"guestbook-add",&sign("Bob","Second",1797001300,"https://bob-s-cafe.pocketweb.party/")).unwrap();
        let page = fs::read_to_string(path.join("site/pages/guestbook.html")).unwrap();
        assert!(page.contains("&lt;b&gt;Ann&lt;/b&gt;") && page.contains("&lt;a href=") && !page.contains("<b>Ann") && !page.contains("<a href=\"http://x.y") && page.contains("Hello &lt;a href=&quot;http://x.y&quot;&gt;http://x.y&lt;/a&gt; line two"));
        assert!(page.contains(&format!("<a href=\"{url}\" rel=\"nofollow ugc noopener\">")) && page.contains("<a href=\"https://bob-s-cafe.pocketweb.party/\" rel=\"nofollow ugc noopener\">Bob</a>"));
        assert!(page.contains("11 December 2026") && page.find("Second").unwrap() < page.find("Hello").unwrap());
        // Wrong site, tampered text, bad link, bad signature and bad lengths are refused.
        let good: Value = serde_json::from_str(&sign("Ann","Fine",5,&url)).unwrap();
        let with = |k: &str, v: Value| { let mut n = good.clone(); n[k] = v; n.to_string() };
        assert!(run(p,"guestbook-add",&with("site",json!("ab".repeat(32)))).is_err());
        assert!(run(p,"guestbook-add",&with("text",json!("Changed"))).is_err());
        assert!(run(p,"guestbook-add",&with("name",json!("Eve"))).is_err());
        assert!(run(p,"guestbook-add",&with("issued",json!(1))).is_err());
        assert!(run(p,"guestbook-add",&with("signature",json!("00".repeat(64)))).is_err());
        assert!(run(p,"guestbook-add",&with("signature",json!(""))).is_err());
        for link in ["http://evil.example/", "https://evil.example/", &format!("https://pocketweb.party/s/{mine}/"), "https://a.b.pocketweb.party/", "https://Bad.pocketweb.party/", "https://x.pocketweb.party/", "https://ok-name.pocketweb.party/x", ""] {
            assert!(run(p,"guestbook-add",&with("link",json!(link))).is_err(), "{link}");
        }
        assert!(run(p,"guestbook-add",r#"{"name":"A","text":"x","at":1}"#).is_err());
        // Your own guestbook cannot be signed, and a note is one to 500 characters on one line.
        assert!(run(p,"guest-sign",&json!({"site":mine,"name":"A","text":"x"}).to_string()).is_err());
        assert!(run(o,"guest-sign",&json!({"site":mine,"name":"A","text":"  "}).to_string()).is_err());
        assert!(run(o,"guest-sign",&json!({"site":mine,"name":"A","text":"x".repeat(501)}).to_string()).is_err());
        assert!(run(o,"guest-sign",&json!({"site":mine,"name":"","text":"x"}).to_string()).is_err());
        assert!(run(o,"guest-sign",&json!({"site":mine,"name":"n".repeat(41),"text":"x"}).to_string()).is_err());
        assert!(run(o,"guest-sign",&json!({"site":mine,"name":"a\nb","text":"x"}).to_string()).is_err());
        assert!(run(o,"guest-sign",&json!({"site":"nope","name":"A","text":"x"}).to_string()).is_err());
        let signed = run(o,"guest-sign",&json!({"site":mine,"name":"A","text":"a\r\nb\nc"}).to_string()).unwrap();
        assert_eq!(signed["text"], "a b c");
        run(p,"guestbook-remove",&json!({"from":theirs,"at":1797001300}).to_string()).unwrap();
        assert!(!fs::read_to_string(path.join("site/pages/guestbook.html")).unwrap().contains("Second"));
        assert!(run(p,"guestbook-remove",&json!({"from":theirs,"at":1797001300}).to_string()).is_err());
        for i in 0..205 { run(p,"guestbook-add",&sign("G",&format!("note{i}x"),10+i,&url)).unwrap(); }
        let page = fs::read_to_string(path.join("site/pages/guestbook.html")).unwrap();
        assert_eq!(page.matches("<small>").count(), 200);
        assert!(page.contains("note204x") && !page.contains("note4x") && page.contains("note5x") && !page.contains("Hello"));
        // An editor save that knows nothing of the notes keeps them.
        let mut plan: Value = serde_json::from_str(&fs::read_to_string(path.join("last-plan.json")).unwrap()).unwrap();
        plan["pages"].as_array_mut().unwrap().iter_mut().for_each(|p| { p.as_object_mut().unwrap().remove("guests"); });
        run(p,"save",&plan.to_string()).unwrap();
        assert!(fs::read_to_string(path.join("site/pages/guestbook.html")).unwrap().contains("note204x"));
        let off = run(p,"guestbook",r#"{"on":false}"#).unwrap();
        assert_eq!(off["on"], json!(false));
        assert!(!path.join("site/pages/guestbook.html").exists());
        fs::remove_dir_all(path).unwrap();
        fs::remove_dir_all(other).unwrap();
    }
    #[test]
    fn the_guestbook_and_posts_do_not_count_toward_the_six_pages() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let pages: Vec<String> = ["home","a","b","c","d","e"].iter().map(|s| format!(r#"{{"slug":"{s}","title":"{s}","heading":"H","intro":"I","sections":[]}}"#)).collect();
        run(p,"generate",&format!(r#"{{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[{}]}}"#,pages.join(","))).unwrap();
        // Six pages of the owner's: the guestbook and the first post still get theirs.
        assert_eq!(run(p,"guestbook",r#"{"on":true}"#).unwrap()["on"], json!(true));
        run(p,"post",r#"{"caption":"Hello"}"#).unwrap();
        let plan: SitePlan = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        assert_eq!((own_pages(&plan), plan.pages.iter().filter(|p| p.parent.is_none()).count()), (6, 8));
        // A seventh page of their own is still refused.
        let mut more: Value = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        more["pages"].as_array_mut().unwrap().push(json!({"slug":"f","title":"f","heading":"H","intro":"I","sections":[]}));
        assert!(run(p,"save",&more.to_string()).is_err());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn published_pages_show_places_hours_in_order_and_no_untouched_instructions() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Ruth","tagline":"Write one line about you or your hobby.","design":{"layout":"brochure"},"pages":[
          {"slug":"home","title":"Home","heading":"Ruth","intro":"Write a short hello to your visitors.","sections":[
            {"title":"Coming up","text":"Example dates: replace them with yours.","kind":"dates","rows":[["2027-06-26","10:00","Open garden","Dahlia Lane 4",""]]},
            {"title":"Opening hours","text":"Closed on holidays.","kind":"hours","rows":[["09:00","17:00","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]}]},
          {"slug":"about","title":"About","heading":"About","intro":"My dahlias.","sections":[{"title":"Hello","text":"I grow dahlias.","kind":"text"}]}]}"#;
        run(p,"generate",plan).unwrap();
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        let css = fs::read_to_string(path.join("site/style.css")).unwrap();
        // The place is in the page and no rule hides it: only the section number is hidden in some layouts.
        assert!(home.contains("<small>Dahlia Lane 4</small>"));
        assert!(!css.contains(".feature small{display:none}") && css.contains(".feature>small[aria-hidden]{display:none}"));
        // The hours table comes after its heading and its line.
        let (h, line, table) = (home.find(">Opening hours</h2>").unwrap(), home.find("Closed on holidays.").unwrap(), home.find("<table class=\"biz-table\">").unwrap());
        assert!(h < line && line < table);
        // Instructions to the owner that were never changed are not shown; the owner's own words are.
        for instruction in ["Write one line about you", "Write a short hello", "Example dates: replace"] { assert!(!home.contains(instruction), "{instruction}"); }
        let about = fs::read_to_string(path.join("site/pages/about.html")).unwrap();
        assert!(about.contains("I grow dahlias.") && about.contains("My dahlias."));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn the_site_line_is_on_home_only_and_a_cover_photo_replaces_the_drawing() {
        let path = temporary();
        let p = path.to_str().unwrap();
        fs::create_dir_all(path.join("site/media")).unwrap();
        fs::write(path.join("site/media/cover.jpg"), b"jpeg").unwrap();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Jun","tagline":"Weddings and portraits","design":{"layout":"showcase"},"pages":[
          {"slug":"home","title":"Home","heading":"Jun","intro":"Hello","sections":[]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(p,"generate",plan).unwrap();
        assert!(fs::read_to_string(path.join("site/index.html")).unwrap().contains("Weddings and portraits"));
        assert!(!fs::read_to_string(path.join("site/pages/about.html")).unwrap().contains("Weddings and portraits"));
        assert!(run(p,"inline",r#"{"field":"site:cover","value":"media/absent.jpg"}"#).is_err());
        run(p,"inline",r#"{"field":"site:cover","value":"media/cover.jpg"}"#).unwrap();
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home.contains("<div class=\"art cover\"><img src=\"/media/cover.jpg\"") && !home.contains("class=\"shape\""), "{home}");
        assert!(!fs::read_to_string(path.join("site/pages/about.html")).unwrap().contains("media/cover.jpg"));
        run(p,"inline",r#"{"field":"site:cover","value":""}"#).unwrap();
        assert!(!fs::read_to_string(path.join("site/index.html")).unwrap().contains("media/cover.jpg"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn more_photos_join_the_gallery_and_each_opens_large_without_a_script() {
        let path = temporary();
        let p = path.to_str().unwrap();
        fs::create_dir_all(path.join("site/media")).unwrap();
        for n in ["a", "b", "c"] { fs::write(path.join(format!("site/media/{n}.jpg")), b"jpeg").unwrap(); }
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Jun","tagline":"Hi","alt":{"media/b.jpg":"Harbour at dawn, oil"},"pages":[
          {"slug":"home","title":"Home","heading":"Jun","intro":"Hello","sections":[{"title":"Portfolio","text":"Add your pictures here with this section's photo button.","kind":"gallery","image":"media/a.jpg","images":["media/a.jpg"]}]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(p,"generate",plan).unwrap();
        run(p,"inline",r#"{"field":"home:section:0:images","value":"media/b.jpg\nmedia/a.jpg\nmedia/c.jpg"}"#).unwrap();
        let saved: SitePlan = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        assert_eq!(saved.pages[0].sections.len(), 1);
        assert_eq!(saved.pages[0].sections[0].images, vec!["media/a.jpg", "media/b.jpg", "media/c.jpg"]);
        // The kit's "add your pictures here" has done its job once there are pictures.
        assert_eq!(saved.pages[0].sections[0].text, "");
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home.contains("<a class=\"gallery-item\" id=\"g0-1\" href=\"#p0-1\"") && home.contains("<div class=\"lightbox\" id=\"p0-1\"><a class=\"lightbox-close\" href=\"#g0-1\">Close</a>"));
        // The owner's description is the caption, under the photo and in the large view, which steps to the previous and next photo.
        assert!(home.contains("<span class=\"gallery-caption\" aria-hidden=\"true\">Harbour at dawn, oil</span>") && home.contains("<p>Harbour at dawn, oil</p>"), "{home}");
        assert!(home.contains("<a class=\"lightbox-prev\" href=\"#p0-0\">Previous</a><a class=\"lightbox-next\" href=\"#p0-2\">Next</a></div>"));
        assert!(!home.contains("href=\"#p0-3\"") && !home.contains("href=\"#p0--1\""));
        // Opening, closing, Previous and Next are links and CSS; the one same-origin script only adds swiping and the photo's place ("2 / 3").
        assert!(home.matches("<script").count() == 1 && home.contains("<script src=\"/player.js\" defer></script>") && fs::read_to_string(path.join("site/style.css")).unwrap().contains(".lightbox:target{"));
        assert!(home.contains("<span class=\"lightbox-count\" aria-hidden=\"true\">2 / 3</span>") && fs::read_to_string(path.join("site/player.js")).unwrap().contains("touchend"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_reservation_form_asks_for_the_day_time_and_people_and_an_enquiry_for_a_date() {
        let form = |kind: &str| { let s = Section { title: "T".into(), text: "x".into(), image: None, video: None, images: Vec::new(), kind: "callback".into(), rows: vec![vec![kind.into()]], styles: Default::default() }; kit_html(&s, "p", 0, "", Words::of("en")).1 };
        let table = form("Reserve a table");
        assert!(table.contains("name=\"date\" type=\"date\" required") && table.contains("name=\"time\" type=\"time\" required") && table.contains("name=\"guests\" type=\"number\""));
        assert!(table.contains("maxlength=\"440\"></textarea>"), "the message is optional and leaves room for the folded fields");
        let enquiry = form("Send an enquiry");
        assert!(enquiry.contains("name=\"date\" type=\"date\">") && !enquiry.contains("name=\"guests\""));
        // Every enquiry can say a preferred day; a visit can also say it is urgent; an RSVP is for the event's own day.
        let call = form("Ask for a call back");
        assert!(call.contains("Preferred day (optional)</label><input id=\"p-0-date\"".replace("p-0", "cb-p-0").as_str()) && call.contains("maxlength=\"440\" required>"));
        let visit = form("Ask for a visit");
        assert!(visit.contains("name=\"date\" type=\"date\">") && visit.contains("name=\"urgent\" type=\"checkbox\" value=\"yes\"> <label for=\"cb-p-0-urgent\">It is urgent</label>"));
        let rsvp = form("RSVP");
        assert!(!rsvp.contains("name=\"date\"") && rsvp.contains("maxlength=\"500\" required>"));
    }
    #[test]
    fn the_sign_before_the_name_is_the_owners_choice() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Ayo ✦ draws","tagline":"","pages":[{"slug":"home","title":"Home","heading":"Hi","intro":"","sections":[]}]}"#;
        run(p,"generate",plan).unwrap();
        let home = || fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home().contains(r#"<a class="brand" href="/"><span aria-hidden="true">✳</span> Ayo ✦ draws</a>"#));
        run(p,"inline",r#"{"field":"site:mark","value":"A"}"#).unwrap();
        assert!(home().contains(r#"<a class="brand" href="/"><span aria-hidden="true">A</span> Ayo ✦ draws</a>"#));
        run(p,"inline",r#"{"field":"site:mark","value":""}"#).unwrap();
        assert!(home().contains(r#"<a class="brand" href="/">Ayo ✦ draws</a>"#));
        // Kept when a save does not carry it, refused when it is not one sign.
        run(p,"save",plan).unwrap();
        assert!(home().contains(r#"<a class="brand" href="/">Ayo ✦ draws</a>"#));
        assert!(run(p,"inline",r#"{"field":"site:mark","value":"two words"}"#).is_err());
        let mut bad: Value = serde_json::from_str(plan).unwrap(); bad["mark"] = json!("<b>");
        assert!(run(p,"save",&bad.to_string()).is_err());
    }

    #[test]
    fn a_request_form_carries_the_owners_name_and_date_question() {
        let path = temporary();
        let p = path.to_str().unwrap();
        run(p,"generate",&json!({"schema":"pocketweb.site.v2","title":"Piotr","tagline":"","pages":[
            {"slug":"home","title":"Home","heading":"Hi","intro":"","sections":[]},
            {"slug":"visit","title":"Ask for a visit","heading":"Ask for a visit","intro":"","sections":[{"title":"Ask for a visit","text":"","kind":"callback","rows":[["Ask for a visit"]]}]}]}).to_string()).unwrap();
        run(p,"structure",r#"{"action":"set-rows","slug":"visit","index":0,"rows":[["Ask for a visit","Book a valet","Which day suits you"]]}"#).unwrap();
        let plan: Value = serde_json::from_str(&fs::read_to_string(path.join("last-plan.json")).unwrap()).unwrap();
        let visit = &plan["pages"][1];
        // The button, the section's heading, the page's heading and its menu name follow it.
        assert_eq!((visit["title"].as_str(), visit["heading"].as_str(), visit["sections"][0]["title"].as_str()), (Some("Book a valet"), Some("Book a valet"), Some("Book a valet")));
        let page = fs::read_to_string(path.join("site/pages/visit.html")).unwrap();
        assert!(page.contains(r#"<button class="biz-btn" type="submit">Book a valet</button>"#) && page.contains(r#"value="Ask for a visit">"#), "{page}");
        assert!(page.contains(">Which day suits you</label><input") && page.contains("It is urgent") && !page.contains("Preferred day"), "{page}");
        // A form takes a whole row in a grid of cards, as opening hours and prices do.
        assert!(page.contains(r#"<article class="feature wide" data-pocket-section="visit:0""#), "{page}");
        // A join form had no date: the owner's question adds one. Words are escaped; a kind that is not on the list is refused.
        run(p,"structure",r#"{"action":"set-rows","slug":"visit","index":0,"rows":[["Join us","Join the <waiting> list","Your due date"]]}"#).unwrap();
        let page = fs::read_to_string(path.join("site/pages/visit.html")).unwrap();
        assert!(page.contains("Join the &lt;waiting&gt; list</button>") && page.contains(">Your due date</label>"), "{page}");
        assert!(run(p,"structure",r#"{"action":"set-rows","slug":"visit","index":0,"rows":[["Book a valet"]]}"#).is_err());
        assert!(run(p,"structure",&json!({"action":"set-rows","slug":"visit","index":0,"rows":[["RSVP","x".repeat(41)]]}).to_string()).is_err());
    }

    #[test]
    fn long_words_keep_their_paragraphs_and_lists() {
        assert_eq!(text_blocks("One line"), "One line");
        assert_eq!(text_blocks("First\nsecond line\n\n\nNew <paragraph>"), "First<br>second line</p><p>New &lt;paragraph&gt;");
        assert_eq!(text_blocks("House rules:\n1. Quiet after 10\n2. No **smoking**\n3) Pets welcome"),
            "House rules:</p><ol><li>Quiet after 10</li><li>No <strong>smoking</strong></li><li>Pets welcome</li></ol><p>");
        assert_eq!(text_blocks("- tea\r\n- <b>cake</b>"), "</p><ul><li>tea</li><li>&lt;b&gt;cake&lt;/b&gt;</li></ul><p>");
        // One line that starts like an item is just a line; "2024. was good" is no list either.
        assert_eq!(text_blocks("- only one"), "- only one");
        assert_eq!(text_blocks("2024. was good\nyes"), "2024. was good<br>yes");
        // Typed with blank lines around the list (Edith): no empty paragraph before or after it.
        assert_eq!(text_blocks("What we sing:\n\n- Bach\n- Rutter\n\nCome along."), "What we sing:</p><ul><li>Bach</li><li>Rutter</li></ul><p>Come along.");
        let path = temporary();
        let p = path.to_str().unwrap();
        run(p,"generate",&json!({"schema":"pocketweb.site.v2","title":"Haus","tagline":"","pages":[{"slug":"home","title":"Home","heading":"Hi","intro":"Welcome.\n\nStay a while.","sections":[
            {"title":"Rules","text":"Please:\n1. Shoes off\n2. Lights out","kind":"text"}]}]}).to_string()).unwrap();
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home.contains(r#"<p class="lead" data-pocket-edit="home:intro">Welcome.</p><p>Stay a while.</p>"#), "{home}");
        assert!(home.contains("Please:</p><ol><li>Shoes off</li><li>Lights out</li></ol><p></p>"), "{home}");
    }

    #[test]
    fn a_gallery_shows_its_photos_the_same_size_when_the_owner_says_so() {
        let path = temporary();
        let p = path.to_str().unwrap();
        fs::create_dir_all(path.join("site/media")).unwrap();
        for n in ["a", "b", "c"] { fs::write(path.join(format!("site/media/{n}.jpg")), b"jpeg").unwrap(); }
        let mut plan = json!({"schema":"pocketweb.site.v2","title":"Ayo","tagline":"","pages":[{"slug":"home","title":"Home","heading":"Hi","intro":"","sections":[
            {"title":"Work","text":"","kind":"gallery","images":["media/a.jpg","media/b.jpg","media/c.jpg"]}]}]});
        run(p,"generate",&plan.to_string()).unwrap();
        let home = || fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(!home().contains("data-gallery="));
        for (choice, ok) in [("three", true), ("two", true), ("feature", true), ("four", false)] {
            plan["pages"][0]["sections"][0]["styles"] = json!({"gallery.grid": choice});
            assert_eq!(run(p,"save",&plan.to_string()).is_ok(), ok, "{choice}");
            if ok { assert_eq!(home().contains(&format!("data-gallery=\"{choice}\"")), choice != "feature", "{choice}"); }
        }
        // The rules for it are on the page; a lone last photo stays one cell of the grid, and the original shape keeps proportions in two columns.
        let css = css("warm");
        assert!(css.contains("[data-gallery=three] .gallery{grid-template-columns:repeat(3,minmax(0,1fr))}") && !css.contains("nth-child(2n):not(:first-child){grid-column:1/-1}"));
        assert!(css.contains("[data-shape=original] .gallery{display:block;column-count:2"));
        plan["pages"][0]["sections"][0]["styles"] = json!({"gallery.shape": "original"});
        run(p,"save",&plan.to_string()).unwrap();
        assert!(home().contains("data-shape=\"original\""));
        plan["pages"][0]["sections"][0]["styles"] = json!({"gallery.shape": "wide"});
        assert!(run(p,"save",&plan.to_string()).is_err());
    }

    #[test]
    fn a_post_says_its_words_once() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(p,"generate",plan).unwrap();
        fs::create_dir_all(path.join("site/media")).unwrap();
        for n in ["one", "two"] { fs::write(path.join(format!("site/media/{n}.jpg")), b"jpeg").unwrap(); }
        let today = day_name(SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs(), Words::of("en"));
        let photos = run(p,"post",r#"{"images":["media/one.jpg","media/two.jpg"]}"#).unwrap();
        // What was typed is the post's text, never made into its title; the title is the owner's own or says what was posted.
        let line = run(p,"post",r#"{"caption":"Fresh bread today"}"#).unwrap();
        let long = "Sourdough, rye and the first stollen of the year are on the counter from seven, come early";
        let told = run(p,"post",&json!({"caption":long,"images":["media/one.jpg"]}).to_string()).unwrap();
        let named = run(p,"post",&json!({"title":"  Christmas   hours ","caption":"Open until six.\nClosed on the 25th."}).to_string()).unwrap();
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html", told["slug"].as_str().unwrap()))).unwrap();
        assert!(entry.contains(">A photo</h1>") && entry.split("<main").nth(1).unwrap().matches("first stollen").count() == 1 && !entry.contains("…"), "{entry}");
        let list = fs::read_to_string(path.join("site/pages/posts.html")).unwrap();
        assert!(list.contains(">2 photos</a></h3>"));
        // A post of two photos shows both as small pictures in the list; one photo shows one.
        assert!(list.contains("class=\"collection-thumbs\" href=\"/pages/") && list.contains("<img src=\"/media/one.jpg\" alt=\"\" loading=\"lazy\"><img src=\"/media/two.jpg\""), "{list}");
        // Each entry in the list: its first photo small, its title and its first lines.
        assert!(list.contains(r#"<img src="/media/one.jpg" alt="" loading="lazy"></a><div><h3>"#), "{list}");
        let longer = run(p,"post",&json!({"caption":"word ".repeat(60)}).to_string()).unwrap();
        let list = fs::read_to_string(path.join("site/pages/posts.html")).unwrap();
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html", longer["slug"].as_str().unwrap()))).unwrap();
        assert!(list.contains("word word…</p>") && entry.matches("word").count() >= 60);
        assert_eq!(list.matches("Fresh bread today").count(), 1);
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html", line["slug"].as_str().unwrap()))).unwrap();
        assert!(entry.contains(&format!(">{today}</h1>")) && entry.contains("Fresh bread today") && entry.split("<main").nth(1).unwrap().matches(&today).count() == 1, "{entry}");
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html", named["slug"].as_str().unwrap()))).unwrap();
        assert!(entry.contains(">Christmas hours</h1>") && entry.contains("Open until six.") && entry.contains("Closed on the 25th."));
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html", photos["slug"].as_str().unwrap()))).unwrap();
        assert!(entry.contains("<h1 data-pocket-edit") && entry.contains(">2 photos</h1>") && entry.split("<main").nth(1).unwrap().matches(&today).count() == 1);
        // The first post made the Posts page and says so; the next ones do not.
        assert_eq!(photos["new_page"], "Posts");
        assert!(line.get("new_page").is_none());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn the_feed_lists_posts_only_and_never_kit_words() {
        let path = temporary(); let p = path.to_str().unwrap();
        run(p,"generate",r#"{"schema":"pocketweb.site.v2","title":"Choir","tagline":"Write one line that tells people what you offer.","pages":[
          {"slug":"home","title":"Home","heading":"Choir","intro":"Write one line that tells people what you offer.","sections":[{"title":"Welcome","text":"Write a few words about your salon and the people who work there.","kind":"text"}]},
          {"slug":"dates","title":"Dates","heading":"Dates","intro":"What is coming up.","sections":[]}]}"#).unwrap();
        assert!(!fs::read_to_string(path.join("site/feed.xml")).unwrap().contains("<item>"));
        fs::create_dir_all(path.join("site/media")).unwrap();
        fs::write(path.join("site/media/one.jpg"), b"jpeg").unwrap();
        run(p,"post",r#"{"title":"Concert on Sunday","caption":"We sing Brahms at seven.","images":["media/one.jpg"]}"#).unwrap();
        let feed = fs::read_to_string(path.join("site/feed.xml")).unwrap();
        assert_eq!(feed.matches("<item>").count(), 1, "{feed}");
        assert!(feed.contains("<title>Concert on Sunday</title>") && feed.contains("We sing Brahms at seven.") && feed.contains("<enclosure url=\"/media/one.jpg\""));
        assert!(!feed.contains("Write ") && !feed.contains("What is coming up") && !feed.contains("/pages/dates.html"), "{feed}");
        let search = fs::read_to_string(path.join("site/search/index.json")).unwrap();
        assert!(!search.contains("Write one line") && !search.contains("dates.html"), "{search}");
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_post_may_be_text_only() {
        let path = temporary();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[{"title":"Media","text":"A demo"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(path.to_str().unwrap(),"generate",plan).unwrap();
        assert!(run(path.to_str().unwrap(),"post",r#"{"caption":"  ","images":[]}"#).is_err());
        assert!(run(path.to_str().unwrap(),"post",r#"{}"#).is_err());
        let made = run(path.to_str().unwrap(),"post",r#"{"caption":"Just words today"}"#).unwrap();
        let entry = fs::read_to_string(path.join(format!("site/pages/{}.html",made["slug"].as_str().unwrap()))).unwrap();
        assert!(entry.contains("Just words today") && !entry.contains("<img") && !entry.contains("og:image") && entry.contains("name=\"twitter:card\" content=\"summary\""));
        let list = fs::read_to_string(path.join("site/pages/posts.html")).unwrap();
        assert!(list.contains("Just words today") && !list.contains("<img"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn pages_carry_link_preview_tags() {
        let path = temporary();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Ex & Co","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi <b>","sections":[{"title":"Media","text":"A demo"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[{"title":"Me","text":"Face","image":"media/me.jpg"}]}]}"#;
        run(path.to_str().unwrap(),"generate",plan).unwrap();
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home.contains("<meta property=\"og:type\" content=\"website\">"));
        assert!(home.contains("<meta property=\"og:title\" content=\"Ex &amp; Co\">"));
        assert!(home.contains("<meta property=\"og:description\" content=\"Hi &lt;b&gt;\">"));
        assert!(home.contains("<meta property=\"og:site_name\" content=\"Ex &amp; Co\">"));
        assert!(!home.contains("og:image") && home.contains("name=\"twitter:card\" content=\"summary\""));
        let about = fs::read_to_string(path.join("site/pages/about.html")).unwrap();
        assert!(about.contains("<meta property=\"og:image\" content=\"/media/me.jpg\">") && about.contains("content=\"summary_large_image\""));
        let explore = fs::read_to_string(path.join("site/discover.html")).unwrap();
        assert!(explore.contains("og:title\" content=\"Explore · Ex &amp; Co\"") && !explore.contains("og:image"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn inline_video_path_requires_selected_file() {
        let path = temporary();
        let plan = r#"{"schema":"pocketweb.site.v2","title":"Example","tagline":"Test","pages":[
          {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[{"title":"Media","text":"A demo"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Bio","sections":[]}]}"#;
        run(path.to_str().unwrap(),"generate",plan).unwrap();
        assert!(run(path.to_str().unwrap(),"inline",r#"{"field":"home:section:0:video","value":"media/absent.mp4"}"#).is_err());
        fs::create_dir_all(path.join("site/media")).unwrap();
        fs::write(path.join("site/media/short.mp4"),b"sample").unwrap();
        let result = run(path.to_str().unwrap(),"inline",r#"{"field":"home:section:0:video","value":"media/short.mp4"}"#).unwrap();
        assert_eq!(result["ok"],true);
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("<video"));
        assert!(html.contains("preload=\"metadata\""));
        assert!(html.contains("media/short.mp4"));
        let invalid = run(path.to_str().unwrap(),"inline",r#"{"field":"home:section:0:video","value":"../../private.mp4"}"#);
        assert!(invalid.is_err());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn ai_full_plan_updates_without_deleting_media_or_other_pages(){
        let root=temporary();
        let initial=r##"{"schema":"pocketweb.site.v2","title":"Garden","tagline":"Welcome","pages":[
        {"slug":"home","title":"Home","heading":"Hello","intro":"Original","sections":[{"title":"Old","text":"Good"}]},
        {"slug":"about","title":"About","heading":"About me","intro":"Keep me","sections":[]}]}"##;
        run(root.to_str().unwrap(),"generate",initial).unwrap();
        let incoming=r##"{"schema":"pocketweb.site.v2","title":"Garden","tagline":"Welcome","design":{"accent":"#aabbcc","layout":"stack"},
        "pages":[{"slug":"home","title":"Home","heading":"New","intro":"Changed","sections":[{"title":"Fresh","text":"Updated"}]}]}"##;
        run(root.to_str().unwrap(),"reconcile",incoming).unwrap();
        let saved=run(root.to_str().unwrap(),"plan","{}").unwrap();
        assert_eq!(saved["plan"]["pages"].as_array().unwrap().len(),2);
        assert_eq!(saved["plan"]["pages"][0]["heading"],"New");
        assert_eq!(saved["plan"]["pages"][1]["intro"],"Keep me");
        assert!(fs::read_to_string(root.join("site/style.css")).unwrap().contains("#aabbcc"));
        let patch=r##"{"changes":[{"slug":"home","intro":"Changed again"}]}"##;
        run(root.to_str().unwrap(),"reconcile",patch).unwrap();
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"][0]["intro"],"Changed again");
        assert!(run(root.to_str().unwrap(),"reconcile",r##"{"changes":[],"design":{"accent":"red"}}"##).is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn discovery_bookmarks_are_curated_and_offline(){
        let root=temporary();
        let item=r##"{"title":"Independent art","url":"https://example.org/notes"}"##;
        run(root.to_str().unwrap(),"bookmark",item).unwrap();
        let html=fs::read_to_string(root.join("site/discover.html")).unwrap();
        assert!(html.contains("Independent art"));
        assert!(html.contains("Wiby"));
        assert!(run(root.to_str().unwrap(),"bookmark",r##"{"title":"Private","url":"https://localhost/"}"##).is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn undo_stops_at_the_first_version_of_the_site(){
        let root=temporary();
        let r=root.to_str().unwrap();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"My space","pages":[
        {"slug":"home","title":"Home","heading":"Welcome","intro":"Before","sections":[]}]}"##;
        run(r,"generate",base).unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["can_undo"],false);
        let err=run(r,"undo","{}").unwrap_err();
        assert!(err.contains("Start new"));
        assert_eq!(run(r,"plan","{}").unwrap()["plan"]["pages"][0]["heading"],"Welcome");
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn undo_redo_persist_across_calls_and_failed_task_does_not_destroy_pages(){
        let root=temporary();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"My space","pages":[
        {"slug":"home","title":"Home","heading":"Welcome","intro":"Before","sections":[{"title":"Work","text":"Original"}]},
        {"slug":"about","title":"About","heading":"About","intro":"Safe","sections":[]}]}"##;
        run(root.to_str().unwrap(),"generate",base).unwrap();
        let task=r##"{"target":"home","kind":"text","content":{"changes":[{"heading":"After","animation":"bounce-in"}]}}"##;
        run(root.to_str().unwrap(),"ai_task",task).unwrap();
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"][0]["heading"],"After");
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"][1]["intro"],"Safe");
        assert!(root.join("edit-history.json").is_file());
        run(root.to_str().unwrap(),"undo","{}").unwrap();
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"][0]["heading"],"Welcome");
        assert!(run(root.to_str().unwrap(),"plan","{}").unwrap()["can_redo"].as_bool().unwrap());
        run(root.to_str().unwrap(),"redo","{}").unwrap();
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"][0]["heading"],"After");
        let invalid=r##"{"target":"home","kind":"sections","content":{"sections":[]}}"##;
        assert!(run(root.to_str().unwrap(),"ai_task",invalid).is_err());
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["pages"][0]["heading"],"After");
        let design=r##"{"target":"site","kind":"design","content":{"theme":"night","design":{"motion":"gentle"}}}"##;
        run(root.to_str().unwrap(),"ai_task",design).unwrap();
        assert!(fs::read_to_string(root.join("site/style.css")).unwrap().contains("prefers-reduced-motion"));
        run(root.to_str().unwrap(),"undo","{}").unwrap();
        assert_eq!(run(root.to_str().unwrap(),"plan","{}").unwrap()["plan"]["theme"],"");
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn menu_name_rename_is_validated_keeps_slug_and_is_undoable(){
        let root=temporary();let r=root.to_str().unwrap();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"My space","pages":[
        {"slug":"home","title":"Home","heading":"Welcome","intro":"Hi","sections":[]},
        {"slug":"about","title":"About","heading":"About","intro":"Safe","sections":[]}]}"##;
        run(r,"generate",base).unwrap();
        let title=|i:usize|run(r,"plan","{}").unwrap()["plan"]["pages"][i]["title"].as_str().unwrap().to_string();
        run(r,"inline",r#"{"field":"about:title","value":"  Who I am  "}"#).unwrap();
        assert_eq!(title(1),"Who I am");
        assert_eq!(run(r,"plan","{}").unwrap()["plan"]["pages"][1]["slug"],"about");
        assert!(fs::read_to_string(root.join("site/index.html")).unwrap().contains("/pages/about.html\" >Who I am</a>"));
        let dup=run(r,"inline",r#"{"field":"about:title","value":"hOME"}"#).unwrap_err();
        assert_eq!(dup,"Another page already has that name.");
        assert!(run(r,"inline",r#"{"field":"about:title","value":"   "}"#).is_err());
        let long=format!(r#"{{"field":"about:title","value":"{}"}}"#,"x".repeat(71));
        assert!(run(r,"inline",&long).is_err());
        assert_eq!(title(1),"Who I am");
        // The editor's whole-plan save is held to the same rules.
        let mut plan=run(r,"plan","{}").unwrap()["plan"].clone();
        plan["pages"][1]["title"]=json!("HOME");
        assert!(run(r,"save",&plan.to_string()).is_err());
        assert_eq!(title(1),"Who I am");
        plan["pages"][1]["title"]=json!("Me");
        run(r,"save",&plan.to_string()).unwrap();
        assert_eq!(title(1),"Me");
        run(r,"undo","{}").unwrap();
        assert_eq!(title(1),"Who I am");
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn local_media_inserts_at_requested_slot_and_preserves_existing_sections(){
        let root=temporary();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"Hi","pages":[
          {"slug":"home","title":"Home","heading":"Original","intro":"Before","sections":[{"title":"Keep","text":"Original section"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Safe","sections":[{"title":"A","text":"First"},{"title":"B","text":"Second"}]}]}"##;
        let r=root.to_str().unwrap();
        run(r,"generate",base).unwrap();
        fs::create_dir_all(root.join("site/media")).unwrap();
        fs::write(root.join("site/media/new.jpg"),b"photo").unwrap();
        fs::write(root.join("site/media/clip.mp4"),b"video").unwrap();
        let before=run(r,"plan","{}").unwrap()["plan"].clone();
        run(r,"structure",r#"{"action":"add-section","slug":"about","insert_at":1,"kind":"text","title":"Photo","images":["media/new.jpg"]}"#).unwrap();
        let added=run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(added["pages"][0],before["pages"][0]);
        assert_eq!(added["pages"][1]["sections"][0],before["pages"][1]["sections"][0]);
        assert_eq!(added["pages"][1]["sections"][1]["image"],"media/new.jpg");
        assert_eq!(added["pages"][1]["sections"][2],before["pages"][1]["sections"][1]);
        run(r,"undo","{}").unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],before);
        run(r,"structure",r#"{"action":"add-section","slug":"about","insert_at":0,"kind":"text","title":"Video","video":"media/clip.mp4"}"#).unwrap();
        let state=run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(state["pages"][1]["sections"][0]["video"],"media/clip.mp4");
        assert_eq!(state["pages"][1]["sections"][1],before["pages"][1]["sections"][0]);
        assert!(run(r,"structure",r#"{"action":"add-section","slug":"about","insert_at":1,"title":"Missing","video":"media/missing.mp4"}"#).is_err());
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],state);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn card_colors_and_background_are_independent_undoable_tokens(){
        let root=temporary();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"Hi","theme":"minimal","pages":[
          {"slug":"home","title":"Home","heading":"Original","intro":"Before","sections":[{"title":"Card","text":"Keep me"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Safe","sections":[]}]}"##;
        let r=root.to_str().unwrap();
        run(r,"generate",base).unwrap();
        let before=run(r,"plan","{}").unwrap()["plan"].clone();
        let command=r##"[{"target":"site","kind":"design","content":{"design":{"background":"#000000","foreground":"#ffffff","card":"#d9d9d9","soft":"#cccccc"}}}]"##;
        assert_eq!(run(r,"ai_preview",command).unwrap()["changed"],true);
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],before);
        run(r,"ai_batch",command).unwrap();
        let after=run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(after["design"]["card"],"#d9d9d9");
        assert_eq!(after["pages"],before["pages"]);
        let css=fs::read_to_string(root.join("site/style.css")).unwrap();
        assert!(css.contains("--card:#d9d9d9"));
        assert!(css.contains("--card-ink:#000000"));
        assert!(css.contains("--soft:#cccccc"));
        assert_eq!(run(r,"ai_preview",command).unwrap()["changed"],false);
        run(r,"undo","{}").unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn theme_change_preserves_explicit_colors_and_layout(){
        let root=temporary();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"Hi","theme":"minimal","design":{"background":"#000000","foreground":"#ffffff","accent":"#00ff00","font":"mono","layout":"stack"},"pages":[
          {"slug":"home","title":"Home","heading":"Original","intro":"Before","sections":[]},
          {"slug":"about","title":"About","heading":"About","intro":"Safe","sections":[]}]}"##;
        let r=root.to_str().unwrap();
        run(r,"generate",base).unwrap();
        let before=run(r,"plan","{}").unwrap()["plan"].clone();
        run(r,"patch",r#"{"schema":"pocketweb.patch.v1","theme":"warm"}"#).unwrap();
        let after=run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(after["theme"],"warm");
        assert_eq!(after["design"]["background"],"#000000");
        assert_eq!(after["design"]["font"],"mono");
        assert_eq!(after["design"]["layout"],"stack");
        assert_eq!(after["pages"],before["pages"]);
        run(r,"undo","{}").unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn ai_batch_is_atomic_and_undo_restores_the_whole_request(){
        let root=temporary();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"Hi","pages":[
          {"slug":"home","title":"Home","heading":"Original","intro":"Before","sections":[{"title":"Keep","text":"Original section","image":"media/photo.jpg"}]},
          {"slug":"about","title":"About","heading":"About","intro":"Safe","sections":[]}]}"##;
        let r=root.to_str().unwrap();
        run(r,"generate",base).unwrap();
        let before=run(r,"plan","{}").unwrap()["plan"].clone();
        let invalid=r##"[{"target":"home","kind":"text","content":{"field":"heading","value":"Changed"}},
          {"target":"missing","kind":"text","content":{"field":"intro","value":"Oops"}}]"##;
        assert!(run(r,"ai_batch",invalid).is_err());
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],before);
        let batch=r##"[{"target":"home","kind":"text","content":{"field":"heading","value":"Changed"}},
          {"target":"home","kind":"text","content":{"field":"section:0:text","value":"Rewritten"}}]"##;
        run(r,"ai_batch",batch).unwrap();
        let after=run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(after["pages"][0]["heading"],"Changed");
        assert_eq!(after["pages"][0]["sections"][0]["text"],"Rewritten");
        assert_eq!(after["pages"][0]["sections"][0]["image"],"media/photo.jpg");
        assert_eq!(after["pages"][1],before["pages"][1]);
        run(r,"undo","{}").unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],before);
        run(r,"redo","{}").unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["plan"],after);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn ai_todos_are_restricted_to_one_existing_page(){
        let root=temporary();
        let base=r##"{"schema":"pocketweb.site.v2","title":"Sample","tagline":"Hi","pages":[
        {"slug":"home","title":"Home","heading":"Original","intro":"Home","sections":[]},
        {"slug":"about","title":"About","heading":"About","intro":"Keep me","sections":[]}]}"##;
        run(root.to_str().unwrap(),"generate",base).unwrap();
        let task=r##"{"target":"home","kind":"text","content":{"schema":"pocketweb.patch.v1","changes":[{"slug":"about","heading":"Wrong"},{"heading":"Correct"}],"title":"Injected site title"}}"##;
        run(root.to_str().unwrap(),"ai_task",task).unwrap();
        let p=run(root.to_str().unwrap(),"plan","{}").unwrap();
        assert_eq!(p["plan"]["pages"][0]["heading"],"Correct");
        assert_eq!(p["plan"]["pages"][1]["heading"],"About");
        assert_eq!(p["plan"]["title"],"Sample");
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn new_site_keeps_the_old_one_online_and_on_the_phone(){
        let root=temporary();let r=root.to_str().unwrap();
        let seed=|t:&str|format!(r##"{{"schema":"pocketweb.site.v2","title":"{t}","tagline":"Offline","pages":[
        {{"slug":"home","title":"Home","heading":"Welcome","intro":"Hello","sections":[]}},
        {{"slug":"about","title":"About","heading":"About","intro":"About","sections":[]}}]}}"##);
        run(r,"generate",&seed("Old")).unwrap();
        run(r,"save",&seed("Old two")).unwrap();
        fs::create_dir_all(root.join("site/media")).unwrap();
        fs::write(root.join("site/media/original.jpg"),b"sample").unwrap();
        run(r,"publish","{}").unwrap();
        let served=fs::read_to_string(root.join("live/index.html")).unwrap();
        let set=run(r,"clear","{}").unwrap();
        assert_eq!(set["kept_online"],true);
        // Visitors keep the old pages, signature included; its photos stay where they were.
        assert_eq!(fs::read_to_string(root.join("live/index.html")).unwrap(),served);
        assert!(root.join("live/manifest.json").is_file()&&!root.join("live/media").exists());
        assert!(root.join("site/media/original.jpg").exists()&&!root.join("site/index.html").exists());
        // The new site has no history of its own: Undo does not walk back into the old one.
        let state=run(r,"plan","{}").unwrap();
        assert_eq!(state["exists"],false);assert_eq!(state["can_undo"],false);
        run(r,"generate",&seed("New")).unwrap();
        assert!(run(r,"undo","{}").is_err());
        assert_eq!(run(r,"served","{}").unwrap()["online"],false);
        let list=run(r,"earlier","{}").unwrap();
        assert_eq!(list["earlier"][0]["title"],"Old two");assert_eq!(list["earlier"][0]["online"],true);
        // Bringing it back makes its served copy its own again: nothing differs, so nothing is said to be unpublished.
        let id=list["earlier"][0]["id"].as_str().unwrap().to_string();
        let back=run(r,"bring_back",&json!({"id":id}).to_string()).unwrap();
        assert_eq!(back["plan"]["title"],"Old two");
        assert!(root.join("live/manifest.json").is_file()&&!root.join("live/.from").exists()&&!root.join("new-site").exists());
        assert_eq!(fs::read_to_string(root.join("live/index.html")).unwrap(),served);
        let now=run(r,"served","{}").unwrap();
        assert_eq!(now["online"],true);assert_eq!(now["changed"],false);
        assert_eq!(back["earlier"][0]["title"],"New");
        run(r,"undo","{}").unwrap();
        assert_eq!(run(r,"plan","{}").unwrap()["plan"]["title"],"Old");
        assert_eq!(run(r,"plan","{}").unwrap()["changed"],true);
        // Publishing a new site ends the earlier one's served copy.
        run(r,"clear","{}").unwrap();run(r,"generate",&seed("Newest")).unwrap();
        assert!(root.join("live/.from").is_file());
        run(r,"publish","{}").unwrap();
        assert!(!root.join("live/.from").exists()&&!root.join("new-site").exists());
        assert!(fs::read_to_string(root.join("live/index.html")).unwrap().contains("Newest"));
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn hearts_show_on_the_post_and_its_list_and_a_new_one_changes_only_them(){
        let root=temporary();let r=root.to_str().unwrap();
        run(r,"generate",r##"{"schema":"pocketweb.site.v2","title":"Beats","tagline":"Clips","pages":[
        {"slug":"home","title":"Home","heading":"Hi","intro":"Hello","sections":[]},
        {"slug":"about","title":"About","heading":"About me","intro":"Me","sections":[]}]}"##).unwrap();
        run(r,"publish","{}").unwrap();
        let slug=run(r,"post",r#"{"title":"New beat","caption":"Out now."}"#).unwrap()["slug"].as_str().unwrap().to_string();
        let page=|| fs::read_to_string(root.join(format!("live/pages/{slug}.html"))).unwrap();
        let list=|| fs::read_to_string(root.join("live/pages/posts.html")).unwrap();
        // No heart yet: nothing is said.
        assert!(!page().contains("post-hearts")&&!list().contains("post-hearts"));
        // A half-typed edit waits for Publish.
        let mut plan=run(r,"plan","{}").unwrap()["plan"].clone();
        plan["pages"][1]["heading"]=json!("About m");
        run(r,"save",&plan.to_string()).unwrap();
        fs::write(root.join("likes.json"),json!({format!("/pages/{slug}.html"):[{"from":"a","name":"A","at":1},{"from":"b","name":"B","at":2}]}).to_string()).unwrap();
        assert_eq!(run(r,"hearts","{}").unwrap()["online"],true);
        assert!(page().contains("♥ 2")&&page().contains("Hearts come from other PocketWeb sites."));
        assert!(list().contains("♥ 2")&&!list().contains("Hearts come from"));
        assert!(fs::read_to_string(root.join("live/pages/about.html")).unwrap().contains("About me<"));
        assert_eq!(run(r,"served","{}").unwrap()["changed"],true);
        // A site that is not online has nothing to make again.
        fs::write(root.join("taken-down"),"").unwrap();
        assert_eq!(run(r,"hearts","{}").unwrap()["online"],false);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn nothing_is_public_until_publish_and_news_publishes_only_itself(){
        let root=temporary();let r=root.to_str().unwrap();
        run(r,"generate",r##"{"schema":"pocketweb.site.v2","title":"Allotments","tagline":"Since 1962","pages":[
        {"slug":"home","title":"Home","heading":"Welcome","intro":"Plots for all","sections":[]},
        {"slug":"about","title":"About","heading":"About the society","intro":"Since 1962","sections":[]}]}"##).unwrap();
        fs::create_dir_all(root.join("site/media")).unwrap();
        fs::write(root.join("site/media/early.jpg"),b"one").unwrap();
        fs::write(root.join("site/media/later.jpg"),b"two").unwrap();
        // Not published: nothing is served, nothing is said to differ.
        assert_eq!(run(r,"served","{}").unwrap(),json!({"ok":true,"online":false,"changed":false,"earlier_online":false}));
        run(r,"publish","{}").unwrap();
        let state=run(r,"served","{}").unwrap();
        assert_eq!(state["online"],true);assert_eq!(state["changed"],false);
        // A half-typed edit changes the working copy only.
        let mut plan=run(r,"plan","{}").unwrap()["plan"].clone();
        plan["pages"][1]["heading"]=json!("About the societ");
        plan["pages"][0]["sections"]=json!([{"title":"Plot","text":"x","image":"media/later.jpg"}]);
        run(r,"save",&plan.to_string()).unwrap();
        assert!(fs::read_to_string(root.join("site/pages/about.html")).unwrap().contains("About the societ<"));
        assert!(fs::read_to_string(root.join("live/pages/about.html")).unwrap().contains("About the society<"));
        assert_eq!(run(r,"plan","{}").unwrap()["changed"],true);
        // A photo added since the last Publish is not listed for visitors.
        let files=|| serde_json::from_slice::<Value>(&fs::read(root.join("live/manifest.json")).unwrap()).unwrap()["payload"]["files"].clone();
        assert!(files().get("media/later.jpg").is_none()&&files().get("index.html").is_some());
        // A post goes online at once, and only the post: the half-typed heading stays unpublished.
        let posted=run(r,"post",r#"{"title":"Open day","caption":"Saturday at ten.","images":["media/early.jpg"]}"#).unwrap();
        assert_eq!(posted["online"],true);
        let slug=posted["slug"].as_str().unwrap();
        assert!(root.join(format!("live/pages/{slug}.html")).is_file()&&files().get("media/early.jpg").is_some()&&files().get("media/later.jpg").is_none());
        assert!(fs::read_to_string(root.join("live/pages/about.html")).unwrap().contains("About the society<"));
        assert_eq!(run(r,"served","{}").unwrap()["changed"],true);
        // Turning the guestbook on is the same: only that change.
        assert_eq!(run(r,"guestbook",r#"{"on":true}"#).unwrap()["online"],true);
        assert!(root.join("live/pages/guestbook.html").is_file());
        assert!(fs::read_to_string(root.join("live/pages/about.html")).unwrap().contains("About the society<"));
        // Undoing the edits by hand: the copies are the same again, and nothing is said to be unpublished.
        let mut plan=run(r,"plan","{}").unwrap()["plan"].clone();
        plan["pages"][1]["heading"]=json!("About the society");
        plan["pages"][0]["sections"]=json!([]);
        run(r,"save",&plan.to_string()).unwrap();
        assert_eq!(run(r,"served","{}").unwrap()["changed"],false);
        // A served copy of a friend's block, from the served plan only.
        let mut served=run(r,"served","{}").unwrap()["plan"].clone();
        served["pages"][0]["sections"]=json!([{"title":"Friends","text":"Sites by friends of mine.","kind":"links","rows":[["Lia","https://lia.pocketweb.party/"]]}]);
        assert_eq!(run(r,"serve",&served.to_string()).unwrap()["online"],true);
        assert!(fs::read_to_string(root.join("live/index.html")).unwrap().contains("lia.pocketweb.party"));
        // Taken down (the phone drops live/ and writes the marker): nothing to serve, nothing to compare.
        fs::write(root.join("taken-down"),"").unwrap();
        assert_eq!(run(r,"serve",&served.to_string()).unwrap()["online"],false);
        assert_eq!(run(r,"served","{}").unwrap()["online"],false);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn a_site_published_before_the_served_copy_existed_gets_one_without_a_new_edit(){
        let root=temporary();let r=root.to_str().unwrap();
        run(r,"generate",r##"{"schema":"pocketweb.site.v2","title":"Old","tagline":"x","pages":[{"slug":"home","title":"Home","heading":"H","intro":"Hi","sections":[]}]}"##).unwrap();
        run(r,"publish","{}").unwrap();
        fs::remove_dir_all(root.join("live")).unwrap();
        let state=run(r,"served","{}").unwrap();
        assert_eq!(state["online"],true);assert_eq!(state["changed"],false);
        assert!(root.join("live/manifest.json").is_file());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn earlier_sites_are_capped_and_a_site_offline_is_not_frozen(){
        let root=temporary();let r=root.to_str().unwrap();
        for n in 0..5 {
            run(r,"generate",&format!(r##"{{"schema":"pocketweb.site.v2","title":"S{n}","tagline":"x","pages":[{{"slug":"home","title":"Home","heading":"H","intro":"Hi","sections":[]}}]}}"##)).unwrap();
            run(r,"clear","{}").unwrap();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let list=run(r,"earlier","{}").unwrap();
        assert_eq!(list["earlier"].as_array().unwrap().len(),3);
        assert_eq!(list["earlier"][0]["title"],"S4");
        assert!(!root.join("live").exists());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn rejects_untrusted_markup_and_bad_paths() {
        let path = temporary();
        let bad = r##"{"schema":"pocketweb.site.v2","title":"Test","tagline":"Hello",
        "pages":[{"slug":"../evil","title":"Oops","heading":"Oops","intro":"No"},{"slug":"about","title":"About","heading":"About","intro":"No"}]}"##;
        run(path.to_str().unwrap(), "generate", bad).unwrap();
        assert!(!path.join("evil").exists());
        assert!(path.join("site/pages/evil.html").is_file() || path.join("site/index.html").is_file());
        let saved = run(path.to_str().unwrap(), "plan", "{}").unwrap();
        let slugs: Vec<&str> = saved["plan"]["pages"].as_array().unwrap().iter().filter_map(|p| p["slug"].as_str()).collect();
        assert!(slugs.iter().all(|s| !s.contains('/') && !s.contains('.')));
        assert_eq!(slugs.len(), 2);
        let safe = r##"{"schema":"pocketweb.site.v2","title":"<script>",
         "tagline":"Greetings & good wishes","pages":[
         {"slug":"home","title":"Home","heading":"Hello <script>","intro":"Safe.","sections":[]},
         {"slug":"about","title":"About","heading":"About","intro":"More.","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", safe).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(!html.contains("<script>"));
        assert!(html.contains("&lt;script&gt;"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn renders_editor_marks_without_accepting_markup() {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Marked","tagline":"Hello",
        "pages":[
        {"slug":"home","title":"Home","heading":"Hello *there*","intro":"See **this** and [the web](https://example.com/a).",
         "sections":[{"title":"Note","text":"Plain <b>nope</b>"}]},
        {"slug":"about","title":"About","heading":"About","intro":"More.","sections":[]}
        ]}"##;
        run(path.to_str().unwrap(), "generate", plan).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("<em>there</em>"));
        assert!(html.contains("<strong>this</strong>"));
        assert!(html.contains("<a href=\"https://example.com/a\">the web</a>"));
        assert!(html.contains("&lt;b&gt;nope&lt;/b&gt;"));
        assert!(!html.contains("<b>nope</b>"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn gallery_and_rss_feed_are_part_of_the_site() {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Portfolio","tagline":"Selected work","pages":[
        {"slug":"home","title":"Home","heading":"Work","intro":"A portfolio.","sections":[]},
        {"slug":"about","title":"About","heading":"About","intro":"More.","sections":[]}
        ]}"##;
        run(path.to_str().unwrap(), "generate", plan).unwrap();
        fs::create_dir_all(path.join("site/media")).unwrap();
        fs::write(path.join("site/media/one.jpg"),b"photo").unwrap();
        fs::write(path.join("site/media/two.jpg"),b"photo").unwrap();
        let added = r##"{"action":"add-section","slug":"home","kind":"gallery","title":"Gallery","images":["media/one.jpg","media/two.jpg"]}"##;
        run(path.to_str().unwrap(), "structure", added).unwrap();
        run(path.to_str().unwrap(), "structure", r##"{"action":"add-section","slug":"home","kind":"contact","title":"Contact"}"##).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("class=\"gallery\""));
        assert!(html.contains("/media/one.jpg"));
        assert!(html.contains("/media/two.jpg"));
        // A contact section with only its starter words is the owner's to fill in: visitors do not see it.
        assert!(!html.contains("contact-card") && !html.contains("Write your email address"));
        assert!(html.contains("href=\"/feed.xml\""));
        let feed = fs::read_to_string(path.join("site/feed.xml")).unwrap();
        assert!(feed.contains("<title>Portfolio</title>"));
        assert!(feed.contains("<link>/</link>"));
        // Pages are not news: a site without posts has an empty feed.
        assert!(!feed.contains("<item>") && !feed.contains("/pages/about.html"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn portfolio_page_names_are_repaired_instead_of_rejected() {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Portfolio","tagline":"Selected work","theme":"Dark",
        "pages":[
        {"slug":"Home","title":"Home","heading":"Work","intro":"A portfolio.","sections":[]},
        {"slug":"Selected Projects","title":"Projects","heading":"Selected","intro":"Pieces.","sections":[]},
        {"slug":"selected-projects","title":"More","heading":"More","intro":"Again.","sections":[]},
        {"slug":"pages","title":"Pages","heading":"Pages","intro":"Reserved.","sections":[]}
        ]}"##;
        run(path.to_str().unwrap(), "generate", plan).unwrap();
        let saved = run(path.to_str().unwrap(), "plan", "{}").unwrap();
        assert_eq!(saved["plan"]["theme"], "night");
        let slugs: Vec<&str> = saved["plan"]["pages"].as_array().unwrap().iter().map(|p| p["slug"].as_str().unwrap()).collect();
        assert_eq!(slugs, vec!["home", "selected-projects", "selected-projects-2", "pages-page"]);
        let dark = r##"{"schema":"pocketweb.patch.v1","theme":"darker"}"##;
        run(path.to_str().unwrap(), "patch", dark).unwrap();
        assert_eq!(run(path.to_str().unwrap(), "plan", "{}").unwrap()["plan"]["theme"], "night");
        fs::remove_dir_all(path).unwrap();
    }
    fn kit_site() -> std::path::PathBuf {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Maria's Stall","tagline":"Fresh","theme":"editorial","pages":[
        {"slug":"home","title":"Home","heading":"Maria","intro":"Hello.","sections":[]},
        {"slug":"about","title":"About","heading":"About","intro":"More.","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", plan).unwrap();
        path
    }
    fn kit_add(path: &std::path::Path, body: &str) -> Result<Value, String> { run(path.to_str().unwrap(), "structure", body) }
    #[test]
    fn what_the_kit_wrote_and_nobody_changed_never_reaches_a_visitor() {
        let path = temporary();
        let p = path.to_str().unwrap();
        // The creator kit as built: links to "yourname", example numbers, an empty post list, an About page of kit words only.
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Dev","tagline":"Everything I make, in one place.","pages":[
          {"slug":"home","title":"Home","heading":"Dev","intro":"Find me wherever I post.","sections":[
            {"title":"Find me online","text":"Tap a link to follow me.","kind":"links","rows":[["","https://www.instagram.com/yourname"],["","https://www.twitch.tv/devirl"]]},
            {"title":"In numbers","text":"Example numbers: replace them with your own.","kind":"numbers","rows":[["10k","Followers"],["120","Posts"],["3","Years creating"]]},
            {"title":"Latest posts","text":"Browse the latest entries.","kind":"collection"},
            {"title":"Hello","text":"Write a few lines about yourself or the thing you love doing.","kind":"text"},
            {"title":"New section","text":"My own words.","kind":"text"}]},
          {"slug":"about","title":"About","heading":"About me","intro":"A little about me.","sections":[{"title":"Hello","text":"Write a few lines about who you are and what you love making.","kind":"text"}]},
          {"slug":"press","title":"Press","heading":"Press","intro":"Describe this page here.","sections":[{"title":"Press","text":"Kind words from people I have worked with.","kind":"quotes","rows":[["Great streams.","Mina"]]}]}]}"##;
        run(p, "save", plan).unwrap();
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        for stock in ["yourname", "Everything I make", "Find me wherever", "Tap a link", "10k", "Example numbers", "In numbers", "Latest posts", "No entries yet", ">Hello<", "Write a few", "New section"] { assert!(!home.contains(stock), "{stock}"); }
        assert!(home.contains("https://www.twitch.tv/devirl") && home.contains("My own words."));
        // A page with nothing of the owner's is left out of the menu and of More pages; a page that has something stays,
        // and a heading that only repeats the page's is not said twice.
        assert!(!home.contains("/pages/about.html") && home.contains("/pages/press.html"));
        let press = fs::read_to_string(path.join("site/pages/press.html")).unwrap();
        assert_eq!(press.matches(">Press<").count(), 2, "menu and page heading, no section heading");
        // Numbers of his own replace the example and its note.
        run(p, "structure", r#"{"action":"set-rows","slug":"home","index":1,"rows":[["12k","Followers"]]}"#).unwrap();
        let saved: Value = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        assert_eq!(saved["pages"][0]["sections"][1]["text"], "");
        assert!(fs::read_to_string(path.join("site/index.html")).unwrap().contains("12k"));
        // A post goes to the list already on Home, which then shows; no Posts page is added to the menu.
        run(p, "post", r#"{"caption":"First stream tonight"}"#).unwrap();
        let saved: Value = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        assert!(!saved["pages"].as_array().unwrap().iter().any(|p| p["slug"] == "posts"));
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(home.contains("First stream tonight") && !home.contains("No entries yet"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn an_unknown_address_gets_a_page_in_the_sites_look_with_the_menu_and_a_way_home() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Haus Birke","lang":"de","tagline":"","pages":[
          {"slug":"home","title":"Start","heading":"Haus Birke","intro":"Zimmer.","sections":[]},
          {"slug":"preise","title":"Preise","heading":"Preise","intro":"Ab 80 Euro.","sections":[]}]}"##;
        run(p, "save", plan).unwrap();
        let page = fs::read_to_string(path.join("site/404.html")).unwrap();
        assert!(page.contains("lang=\"de\"") && page.contains("Nicht gefunden") && page.contains("/pages/preise.html") && page.contains("href=\"/\">Zurück zur Startseite"));
        assert!(path.join("site/pages/404.css").is_file());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn a_phone_number_on_home_is_a_big_call_button_at_the_top_and_a_site_can_have_one_page() {
        let path = temporary();
        let p = path.to_str().unwrap();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"Goran Ilić","tagline":"Plumber in Leeds","pages":[
          {"slug":"home","title":"Home","heading":"Goran Ilić","intro":"Emergencies 24h, boiler repair and bathrooms.","sections":[
            {"title":"Call me","text":"","kind":"buttons","rows":[["call","0113 496 0112",""],["whatsapp","+00 000 000000","Message on WhatsApp"]]},
            {"title":"Opening hours","text":"","kind":"hours","rows":[["07:00","19:00","",""],["07:00","19:00","",""],["07:00","19:00","",""],["07:00","19:00","",""],["07:00","19:00","",""],["07:00","19:00","",""],["","","",""]]}]}]}"##;
        run(p, "save", plan).unwrap();
        let home = fs::read_to_string(path.join("site/index.html")).unwrap();
        let call = home.find("<p class=\"hero-call\"><a class=\"biz-btn\" href=\"tel:01134960112\">Call 0113 496 0112</a></p>").expect("call at the top");
        assert!(call < home.find("class=\"lead\"").unwrap() && call < home.find("<h2").unwrap());
        assert_eq!(home.matches("tel:").count(), 1, "the number is not repeated in its section, the example WhatsApp is not shown");
        assert!(!home.contains("Call me") && !home.contains("+00"));
        assert!(run(p, "structure", r#"{"action":"delete-page","slug":"home"}"#).unwrap_err().contains("Home stays"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn contact_buttons_are_checked_and_linked() {
        let path = kit_site();
        let rows = r#"[["call","+49 (170) 123-4567",""],["whatsapp","0049 170 1234567","Message us"],["email","maria@example.com",""],["find","Market square 3, Köln & more",""]]"#;
        kit_add(&path, &format!(r#"{{"action":"add-section","slug":"home","kind":"buttons","rows":{rows}}}"#)).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("href=\"tel:+491701234567\""));
        assert!(html.contains("href=\"https://wa.me/491701234567\"") && html.contains(">Message us</a>"));
        assert!(html.contains("href=\"mailto:maria@example.com\""));
        assert!(html.contains("href=\"https://www.google.com/maps/search/?api=1&amp;query=Market%20square%203%2C%20K%C3%B6ln%20%26%20more\""));
        assert!(html.contains("Get in touch"));
        for bad in [r#"["call","call me",""]"#, r#"["call","12345",""]"#, r#"["sms","+491701234567",""]"#, r#"["email","a@b",""]"#, r#"["email","a b@example.com",""]"#, r#"["find","x",""]"#, r#"["call","+491701234567","<b>"]"#.replace("<b>", &"x".repeat(31)).as_str()] {
            let err = kit_add(&path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":[{bad}]}}"#));
            assert!(err.is_err(), "{bad}");
        }
        assert!(kit_add(&path, r#"{"action":"set-rows","slug":"home","index":0,"rows":[["call","javascript:alert(1)",""]]}"#).is_err());
        // A saved plan with a bad row is refused as a whole.
        let mut plan: Value = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        plan["pages"][0]["sections"][0]["rows"][0][1] = json!("javascript:alert(1)");
        assert!(run(path.to_str().unwrap(), "save", &plan.to_string()).is_err());
    }
    #[test]
    fn opening_hours_make_a_static_table() {
        let path = kit_site();
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"hours"}"#).unwrap();
        let rows = r#"[["8:30","12:00","14:00","18:00"],["09:00","17:00","",""],["","","",""],["","","",""],["","","",""],["10:00","14:00","",""],["","","",""]]"#;
        kit_add(&path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":{rows}}}"#)).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("<th scope=\"col\">Day</th>") && html.contains("<th scope=\"row\">Monday</th><td>08:30–12:00, 14:00–18:00</td>"));
        assert!(html.contains("<th scope=\"row\">Wednesday</th><td>Closed</td>") && html.contains("<th scope=\"row\">Sunday</th><td>Closed</td>"));
        assert!(!html.contains("When you can come by."), "the default line is the owner's to replace");
        assert!(!html.contains("<script"));
        for bad in [r#"[["09:00","","",""]]"#, r#"[["25:00","26:00","",""]]"#] {
            assert!(kit_add(&path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":{bad}}}"#)).is_err());
        }
        // One row of seven is not a week; a second range needs a first.
        let mut week: Vec<Value> = (0..7).map(|_| json!(["","","",""])).collect();
        week[2] = json!(["","","12:00","13:00"]);
        assert!(kit_add(&path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":{}}}"#, Value::Array(week))).is_err());
    }
    #[test]
    fn price_list_escapes_and_stops_at_sixty() {
        let path = kit_site();
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"prices","rows":[["Haircut <b>","short hair","EUR 25"],["Beard","","from 10"]]}"#).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("<th scope=\"row\">Haircut &lt;b&gt;<small>short hair</small></th><td>EUR 25</td>"));
        assert!(html.contains("<th scope=\"col\">Price</th>") && !html.contains("Haircut <b>"));
        let many = |n: usize| Value::Array((0..n).map(|i| json!([format!("Item {i}"), "", "1"])).collect());
        assert!(kit_add(&path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":{}}}"#, many(60))).is_ok());
        assert!(kit_add(&path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":{}}}"#, many(61))).is_err());
        assert!(kit_add(&path, r#"{"action":"set-rows","slug":"home","index":0,"rows":[["","","5"]]}"#).is_err());
    }
    #[test]
    fn call_back_form_posts_to_the_relay_and_says_where_it_goes() {
        let path = kit_site();
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"callback"}"#).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("<form class=\"biz-form\" method=\"post\" action=\"/callback\">"));
        for part in ["for=\"cb-home-0-name\"", "maxlength=\"440\"", "name=\"website\"", "waits on the PocketWeb server"] { assert!(html.contains(part), "{part}"); }
        let form = |kind: &str| { let s = Section { title: "T".into(), text: "x".into(), image: None, video: None, images: Vec::new(), kind: "callback".into(), rows: vec![vec![kind.into()]], styles: Default::default() }; kit_html(&s, "p", 0, "", Words::of("en")).1 };
        assert!(!form("Join us").contains("Date, if you have one") && form("Ask for an appointment").contains("Preferred day (optional)"));
        assert!(kit_add(&path, r#"{"action":"set-rows","slug":"home","index":0,"rows":[["a"]]}"#).is_err());
    }

    fn rows_of(path: &std::path::Path, kind: &str, rows: &str) -> Result<String, String> {
        kit_add(path, &format!(r#"{{"action":"add-section","slug":"home","kind":"{kind}","rows":{rows}}}"#))?;
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        kit_add(path, r#"{"action":"delete-section","slug":"home","index":0}"#).unwrap();
        Ok(html)
    }
    fn set(path: &std::path::Path, rows: &str) -> Result<Value, String> { kit_add(path, &format!(r#"{{"action":"set-rows","slug":"home","index":0,"rows":{rows}}}"#)) }
    #[test]
    fn whatsapp_links_always_carry_a_country_code() {
        assert_eq!(whatsapp_link("0664 555 1234", "43").as_deref(), Some("https://wa.me/436645551234"));
        assert_eq!(whatsapp_link("+43 664 555 1234", "").as_deref(), Some("https://wa.me/436645551234"));
        assert_eq!(whatsapp_link("0664 555 1234", ""), None);
        let path = kit_site();
        let html = rows_of(&path, "buttons", r#"[["call","0664 555 1234",""],["whatsapp","0664 555 1234","Message on WhatsApp"]]"#).unwrap();
        assert!(!html.contains("wa.me") && !html.contains("Message on WhatsApp") && html.contains("tel:06645551234"));
        let mut plan: Value = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        plan["phone_country"] = json!("43");
        run(path.to_str().unwrap(), "save", &plan.to_string()).unwrap();
        let html = rows_of(&path, "buttons", r#"[["whatsapp","0664 555 1234","Message on WhatsApp"]]"#).unwrap();
        assert!(html.contains("href=\"https://wa.me/436645551234\""));
        // The editor does not carry it: a save without it keeps it.
        plan.as_object_mut().unwrap().remove("phone_country");
        run(path.to_str().unwrap(), "save", &plan.to_string()).unwrap();
        assert_eq!(run(path.to_str().unwrap(), "plan", "{}").unwrap()["plan"]["phone_country"], "43");
        plan["phone_country"] = json!("0043");
        assert!(run(path.to_str().unwrap(), "save", &plan.to_string()).is_err());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn link_list_takes_only_https_and_names_known_platforms_from_the_host() {
        let path = kit_site();
        let html = rows_of(&path, "links", r#"[["","https://www.instagram.com/maria"],["","https://open.spotify.com/artist/1"],["","https://podcasts.apple.com/x"],["My blog","https://maria.example.org/?a=1&b=2"],["","https://t.me/maria"],["","https://whatsapp.com/channel/1"]]"#).unwrap();
        for part in [">Instagram · @maria</a>", ">Spotify</a>", ">Apple Podcasts</a>", ">My blog</a>", ">Telegram</a>", ">WhatsApp channel</a>", "href=\"https://maria.example.org/?a=1&amp;b=2\"", "rel=\"noopener me\""] { assert!(html.contains(part), "{part}"); }
        assert!(!html.contains("<script") && !html.contains("<iframe") && !html.contains("<img src=\"http"));
        let html = rows_of(&path, "links", r#"[["","https://unknown-site.example/page"]]"#).unwrap();
        assert!(html.contains(">unknown-site.example</a>"));
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"links"}"#).unwrap();
        for bad in ["http://a.example", "javascript:alert(1)", "https://", "https://nodot", "https://a.example/x y", "https://a.example/\"onclick=1", "https://user@a.example", "//a.example", "mailto:a@b.example", "https://a..example"] {
            assert!(set(&path, &format!("[[\"x\",{}]]", Value::String(bad.into()))).is_err(), "{bad}");
        }
        // Which row is wrong is said; a row with no address is a line of plain text, escaped; a name alone with nothing is not a row.
        assert!(set(&path, r#"[["","https://instagram.com/ayo.draws"],["x","http://bad.example"]]"#).unwrap_err().starts_with("Link 2:"));
        let html = rows_of(&path, "links", r#"[["Discord: ayo#1234 <b>",""],["","https://www.tiktok.com/@ayodraws"],["","https://www.instagram.com/p/abc"]]"#).unwrap();
        assert!(html.contains(r#"<li class="kit-link-text">Discord: ayo#1234 &lt;b&gt;</li>"#) && html.contains(">TikTok · @ayodraws</a>") && html.contains(">Instagram</a>"), "{html}");
        assert!(set(&path, r#"[["",""]]"#).is_err());
        assert!(set(&path, &format!("[[\"{}\",\"https://a.example\"]]", "x".repeat(41))).is_err());
        let many = |n: usize| Value::Array((0..n).map(|i| json!(["", format!("https://a{i}.example")])).collect()).to_string();
        assert!(set(&path, &many(12)).is_ok());
        assert!(set(&path, &many(13)).is_err());
    }
    #[test]
    fn music_and_video_links_are_players_that_load_the_service_only_when_tapped() {
        let path = kit_site();
        let html = rows_of(&path, "links", r#"[["My new EP","https://soundcloud.com/lia/ep"],["Live set","https://youtu.be/dQw4w9WgXcQ"],["","https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy"],["Film","https://vimeo.com/76979871"],["Shop","https://lia.bandcamp.com/album/x"],["Blog","https://lia.example.org/"]]"#).unwrap();
        // Tap-to-load: a button that carries the player's address and no frame yet; YouTube without cookies.
        assert!(!html.contains("<iframe") && html.contains("<script src=\"/player.js\" defer></script>"));
        assert!(html.contains("<span class=\"player-service\">SoundCloud</span><b class=\"player-title\">My new EP</b>") && html.contains("data-embed=\"https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&amp;rel=0\""));
        assert!(html.contains("data-embed=\"https://open.spotify.com/embed/album/4aawyAB9vmqN3uQ7FjRGTy\"") && html.contains("data-embed=\"https://player.vimeo.com/video/76979871?autoplay=1\""));
        // Bandcamp has no player address: the card opens its page. A plain link stays a button.
        assert!(html.contains("<span class=\"player-service\">Bandcamp</span>") && html.contains(">Blog</a>"));
        assert_eq!(html.matches("class=\"player-play\"").count(), 4);
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"links","rows":[["Live","https://youtu.be/dQw4w9WgXcQ"]]}"#).unwrap();
        assert!(fs::read_to_string(path.join("site/player.js")).unwrap().contains("youtube-nocookie"));
        kit_add(&path, r#"{"action":"delete-section","slug":"home","index":0}"#).unwrap();
        // No player on any page: no script and no file.
        let plain = rows_of(&path, "links", r#"[["Blog","https://lia.example.org/"]]"#).unwrap();
        assert!(!plain.contains("<script") && !path.join("site/player.js").exists());
    }
    #[test]
    fn numbers_quotes_questions_and_timeline_render_semantic_html_and_keep_their_limits() {
        let path = kit_site();
        let html = rows_of(&path, "numbers", r#"[["12.4k","Followers <b>"],["8","Years"]]"#).unwrap();
        assert!(html.contains("<li><strong>12.4k</strong> <span>Followers &lt;b&gt;</span></li>"));
        let html = rows_of(&path, "quotes", r#"[["Lovely work.","Ada"],["Anonymous praise",""]]"#).unwrap();
        assert!(html.contains("<figure class=\"kit-quote\"><blockquote><p>Lovely work.</p></blockquote><figcaption>Ada</figcaption></figure>") && html.contains("<p>Anonymous praise</p></blockquote></figure>"));
        let html = rows_of(&path, "questions", r#"[["Do you travel?","Yes, within 50 km."]]"#).unwrap();
        assert!(html.contains("<details class=\"kit-q\"><summary>Do you travel?</summary><p>Yes, within 50 km.</p></details>"));
        let html = rows_of(&path, "timeline", r#"[["2019–2023","Designer","Studio North"],["","Student",""]]"#).unwrap();
        assert!(html.contains("<span class=\"kit-when\">2019–2023</span> <strong>Designer</strong> <small>Studio North</small>") && html.contains("<li><strong>Student</strong></li>"));
        let n = |what: &str, max: usize, rows: &dyn Fn(usize) -> Value| { kit_add(&path, &format!(r#"{{"action":"add-section","slug":"home","kind":"{what}"}}"#)).unwrap();
            let ok = set(&path, &Value::Array((0..max).map(rows).collect()).to_string()).is_ok(); let over = set(&path, &Value::Array((0..=max).map(rows).collect()).to_string()).is_err();
            kit_add(&path, r#"{"action":"delete-section","slug":"home","index":0}"#).unwrap(); (ok, over) };
        assert_eq!(n("numbers", 6, &|i| json!([i.to_string(), "x"])), (true, true));
        assert_eq!(n("quotes", 12, &|_| json!(["q", "w"])), (true, true));
        assert_eq!(n("questions", 20, &|_| json!(["q", "a"])), (true, true));
        assert_eq!(n("timeline", 20, &|_| json!(["", "t", ""])), (true, true));
        assert_eq!(n("dates", 30, &|_| json!(["2027-01-01", "", "t", "", ""])), (true, true));
        assert_eq!(n("timetable", 40, &|_| json!(["Monday", "09:00", "10:00", "t"])), (true, true));
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"numbers"}"#).unwrap();
        for bad in [r#"[["1234567890123","x"]]"#, r#"[["","x"]]"#, r#"[["1",""]]"#] { assert!(set(&path, bad).is_err(), "{bad}"); }
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"quotes","insert_at":0}"#).unwrap();
        assert!(set(&path, &format!("[[\"{}\",\"\"]]", "q".repeat(301))).is_err());
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"questions","insert_at":0}"#).unwrap();
        assert!(set(&path, &format!("[[\"q\",\"{}\"]]", "a".repeat(601))).is_err()); let r = set(&path, &format!("[[\"q\",\"{}\"]]", "a".repeat(600))); assert!(r.is_ok(), "{r:?}");
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"timeline","insert_at":0}"#).unwrap();
        assert!(set(&path, &format!("[[\"{}\",\"t\",\"\"]]", "y".repeat(25))).is_err());
    }
    #[test]
    fn dates_are_checked_and_shown_soonest_first_with_time_elements() {
        let path = kit_site();
        let html = rows_of(&path, "dates", r#"[["2027-03-05","20:00","Late show","Club <X>","https://tickets.example/1"],["2027-01-09","","Early one","",""],["2027-03-05","18:30","Matinee","",""],["2028-02-29","","Leap day","",""]]"#).unwrap();
        let at = |t: &str| html.find(t).unwrap_or_else(|| panic!("{t}"));
        assert!(at("Early one") < at("Matinee") && at("Matinee") < at("Late show") && at("Late show") < at("Leap day"));
        assert!(html.contains("<time datetime=\"2027-01-09\">Saturday 9 January 2027</time>") && html.contains("<time datetime=\"2027-03-05T20:00\">Friday 5 March 2027, 20:00</time>"));
        assert!(html.contains("<a href=\"https://tickets.example/1\" rel=\"noopener\">Late show</a>") && html.contains("<small>Club &lt;X&gt;</small>"));
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"dates"}"#).unwrap();
        for bad in [r#"["2027-02-29","","t","",""]"#, r#"["2027-13-01","","t","",""]"#, r#"["27-01-01","","t","",""]"#, r#"["2027-01-01","25:00","t","",""]"#, r#"["2027-01-01","","","",""]"#, r#"["2027-01-01","","t","","http://a.example"]"#, r#"["2027-01-01","","t","","javascript:1"]"#] { assert!(set(&path, &format!("[{bad}]")).is_err(), "{bad}"); }
        assert!(set(&path, &format!("[[\"2027-01-01\",\"\",\"{}\",\"\",\"\"]]", "t".repeat(81))).is_err());
        // Dates in the past stay in the list as written.
        assert!(rows_of(&path, "dates", r#"[["1999-12-31","","Long ago","",""]]"#).unwrap().contains("Friday 31 December 1999"));
    }
    #[test]
    fn timetable_is_grouped_by_day_in_week_order() {
        let path = kit_site();
        let html = rows_of(&path, "timetable", r#"[["Wednesday","18:00","19:00","Yoga"],["Monday","18:30","19:30","Pilates"],["Monday","07:00","08:00","Early run"]]"#).unwrap();
        assert!(html.contains("<th scope=\"row\">Monday</th><td><ul><li><time datetime=\"07:00\">07:00–08:00</time> Early run</li><li><time datetime=\"18:30\">18:30–19:30</time> Pilates</li></ul></td>"));
        assert!(html.find("Monday").unwrap() < html.find("Wednesday").unwrap() && !html.contains("Tuesday</th>"));
        assert!(html.contains("<th scope=\"col\">Day</th>"));
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"timetable"}"#).unwrap();
        for bad in [r#"["Funday","09:00","10:00","x"]"#, r#"["Monday","","10:00","x"]"#, r#"["Monday","10:00","09:00","x"]"#, r#"["Monday","09:00","09:00","x"]"#, r#"["Monday","09:00","10:00",""]"#, r#"["monday","09:00","10:00","x"]"#] { assert!(set(&path, &format!("[{bad}]")).is_err(), "{bad}"); }
    }
    #[test]
    fn price_headings_group_the_rows_after_them() {
        let path = kit_site();
        let html = rows_of(&path, "prices", r#"[["Starters","",""],["Soup","daily","5"],["Mains","",""],["Pasta","","9"]]"#).unwrap();
        assert!(html.contains("<tbody><tr><th scope=\"rowgroup\" colspan=\"2\">Starters</th></tr><tr><th scope=\"row\">Soup<small>daily</small></th><td>5</td></tr></tbody><tbody><tr><th scope=\"rowgroup\" colspan=\"2\">Mains</th></tr>"));
    }
    #[test]
    fn the_enquiry_kind_is_one_of_a_fixed_list_and_goes_in_the_form() {
        let path = kit_site();
        kit_add(&path, r#"{"action":"add-section","slug":"home","kind":"callback"}"#).unwrap();
        set(&path, r#"[["Reserve a table"]]"#).unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(html.contains("<input type=\"hidden\" name=\"kind\" value=\"Reserve a table\">") && html.contains(">Reserve a table</button>") && html.contains("<h2 data-pocket-edit=\"home:section:0:title\">Reserve a table</h2>"));
        for bad in [r#"[["Sell me stuff"]]"#, r#"[["RSVP"],["Order"]]"#, r#"[["RSVP","x","y","z"]]"#, r#"[[]]"#] { assert!(set(&path, bad).is_err(), "{bad}"); }
        for k in kit_rows::ENQUIRIES { assert!(set(&path, &format!("[[\"{k}\"]]")).is_ok(), "{k}"); }
        set(&path, "[]").unwrap();
        let html = fs::read_to_string(path.join("site/index.html")).unwrap();
        assert!(!html.contains("name=\"kind\"") && html.contains(">Ask for a call back</button>"));
    }
    #[test]
    fn generated_plans_keep_good_rows_of_the_new_kinds_and_drop_the_bad() {
        let path = temporary();
        let plan = r##"{"schema":"pocketweb.site.v2","title":"T","tagline":"x","theme":"editorial","pages":[
        {"slug":"home","title":"Home","heading":"H","intro":"i","sections":[{"title":"L","text":"t","kind":"links","rows":[["a","https://a.example"],["b","http://bad.example"],["c","javascript:1"]]},{"title":"D","text":"t","kind":"dates","rows":[["2027-01-01","","ok","",""],["nope","","bad","",""]]},{"title":"C","text":"t","kind":"callback","rows":[["Nonsense"]]},{"title":"Z","text":"t","kind":"mystery","rows":[["x"]]}]},
        {"slug":"about","title":"About","heading":"A","intro":"i","sections":[]}]}"##;
        run(path.to_str().unwrap(), "generate", plan).unwrap();
        let saved: Value = serde_json::from_slice(&fs::read(path.join("last-plan.json")).unwrap()).unwrap();
        let s = &saved["pages"][0]["sections"];
        assert_eq!(s[0]["rows"], json!([["a", "https://a.example"]]));
        assert_eq!(s[1]["rows"], json!([["2027-01-01", "", "ok", "", ""]]));
        assert!(s[2]["rows"].is_null() && s[3]["kind"] == "" && s[3]["rows"].is_null());
    }

    #[test]
    fn listing_sign_signs_the_canonical_text_and_refuses_bad_fields() {
        let path = kit_site();
        let p = path.to_str().unwrap();
        let spec = json!({"category":"Bakery","country":"DE","town":" Köln ","line":"Bread from the oven"});
        let signed = run(p, "listing-sign", &spec.to_string()).unwrap();
        assert_eq!(signed["title"], "Maria's Stall");
        assert_eq!(signed["town"], "Köln");
        let canonical = format!("pocketweb-listing-v1\n{}\n{}\nBakery\nDE\nKöln\nBread from the oven\nMaria's Stall\n", signed["public_key"].as_str().unwrap(), signed["issued"]);
        let key = ed25519_dalek::VerifyingKey::from_bytes(&hex::decode(signed["public_key"].as_str().unwrap()).unwrap().try_into().unwrap()).unwrap();
        let sig = ed25519_dalek::Signature::from_bytes(&hex::decode(signed["signature"].as_str().unwrap()).unwrap().try_into().unwrap());
        use ed25519_dalek::Verifier;
        assert!(key.verify(canonical.as_bytes(), &sig).is_ok());
        // Up to three towns, each checked, written with ", " between them: the directory lists the site under each.
        let towns = run(p, "listing-sign", &json!({"category":"Electrician","country":"GB","town":" Leeds ,Bradford,,  Wakefield-upon-the-Long-Named-River-Town","line":"x"}).to_string()).unwrap();
        assert_eq!(towns["town"], "Leeds, Bradford, Wakefield-upon-the-Long-Named-River-Town");
        // The title is cut at sixty characters.
        let long = fs::read_to_string(path.join("last-plan.json")).unwrap().replace("Maria's Stall", &"T".repeat(80));
        run(p, "save", &long).unwrap();
        assert_eq!(run(p, "listing-sign", &spec.to_string()).unwrap()["title"].as_str().unwrap().len(), 60);
        // Removal signs an empty category with nothing else.
        let gone = run(p, "listing-sign", r#"{"category":""}"#).unwrap();
        assert_eq!([gone["category"].as_str(), gone["town"].as_str(), gone["title"].as_str()], [Some(""), Some(""), Some("")]);
        assert!(run(p, "listing-sign", r#"{"category":"","town":"Köln"}"#).is_err());
        for bad in [json!({"category":"Spaceship"}), json!({"category":"Bakery","country":"DEU","town":"Köln","line":"x"}), json!({"category":"Bakery","country":"de","town":"Köln","line":"x"}),
            json!({"category":"Bakery","country":"DE","town":"K","line":"x"}), json!({"category":"Bakery","country":"DE","town":"!!","line":"x"}), json!({"category":"Bakery","country":"DE","town":"T".repeat(41),"line":"x"}),
            json!({"category":"Bakery","country":"DE","town":"Köln, Bonn, Aachen, Düren","line":"x"}), json!({"category":"Bakery","country":"DE","town":" , ","line":"x"}), json!({"category":"Bakery","country":"DE","town":"Köln, B","line":"x"}),
            json!({"category":"Bakery","country":"DE","town":"Köln","line":""}), json!({"category":"Bakery","country":"DE","town":"Köln","line":"x".repeat(81)}), json!({"category":"Bakery","country":"DE","town":"Köln","line":"a\nb"})] {
            assert!(run(p, "listing-sign", &bad.to_string()).is_err(), "{bad}");
        }
    }

}
