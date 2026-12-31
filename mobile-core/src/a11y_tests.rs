//! Accessibility guarantees for the published pages: structure, text alternatives, language and colour contrast.
use super::*;
fn temporary() -> std::path::PathBuf {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let path = std::env::temp_dir().join(format!("pocketweb-a11y-test-{now}"));
    fs::create_dir_all(path.join("site/media")).unwrap();
    path
}
// Every kind of page and section: text, photo, gallery, video, contact, collection, guestbook, and three post kinds.
fn plan(theme: &str, layout: &str) -> Value {
    json!({"schema":"pocketweb.site.v2","title":"Ada Studio","tagline":"Notes from a small studio","theme":theme,"design":{"layout":layout},
    "pages":[
     {"slug":"home","title":"Home","heading":"Hello there","intro":"I make things. See [my work](https://example.org/).","sections":[
        {"title":"About","text":"Plain text.","kind":"text"},
        {"title":"Me at work","text":"A photo.","image":"media/a.jpg"},
        {"title":"Trip","text":"Gallery.","kind":"gallery","images":["media/a.jpg","media/b.jpg"]},
        {"title":"Clip","text":"Video.","video":"media/v.mp4"},
        {"title":"Write me","text":"hi@example.org","kind":"contact"}]},
     {"slug":"posts","title":"Posts","heading":"Posts","intro":"All posts.","sections":[{"title":"Latest","text":"Newest first.","kind":"collection"}]},
     {"slug":"guestbook","title":"Guestbook","heading":"Guestbook","intro":"Leave a note.","sections":[],"guests":[{"name":"Bob","text":"Nice","at":1700000000,"from":"abc","link":"https://bob.pocketweb.party/"},{"name":"Eve","text":"Hi","at":1700000100}]},
     {"slug":"p1","title":"Photo post","heading":"Photo post","intro":"Look.","parent":"posts","content_type":"post","sections":[{"title":"","text":"11 December 2026","kind":"prose","image":"media/a.jpg","images":["media/a.jpg","media/b.jpg"]}]},
     {"slug":"p2","title":"Video post","heading":"Video post","intro":"Watch.","parent":"posts","content_type":"post","sections":[{"title":"","text":"10 December 2026","kind":"prose","video":"media/v.mp4"}]},
     {"slug":"p3","title":"Text post","heading":"Text post","intro":"Words.","parent":"posts","content_type":"post","sections":[{"title":"","text":"9 December 2026","kind":"prose"}]}
    ]})
}
fn build(plan: &Value) -> std::path::PathBuf {
    let root = temporary();
    for f in ["a.jpg", "b.jpg", "v.mp4"] { fs::write(root.join("site/media").join(f), b"x").unwrap(); }
    run(root.to_str().unwrap(), "save", &plan.to_string()).unwrap();
    root
}
fn html_files(root: &Path) -> Vec<(String, String)> {
    let mut out = vec![];
    let site = root.join("site");
    for rel in ["index.html", "discover.html"] { out.push((rel.to_string(), fs::read_to_string(site.join(rel)).unwrap())); }
    for item in fs::read_dir(site.join("pages")).unwrap() {
        let item = item.unwrap();
        if item.path().extension().is_some_and(|e| e == "html") { out.push((item.file_name().to_string_lossy().into(), fs::read_to_string(item.path()).unwrap())); }
    }
    out
}
fn tags<'a>(html: &'a str, open: &str) -> Vec<&'a str> {
    let mut found = vec![];
    let mut rest = html;
    while let Some(i) = rest.find(open) { let tail = &rest[i..]; let end = tail.find('>').unwrap(); found.push(&tail[..=end]); rest = &tail[end..]; }
    found
}
fn headings(html: &str) -> Vec<u32> {
    let mut levels = vec![];
    let bytes = html.as_bytes();
    for i in 0..bytes.len().saturating_sub(3) {
        if bytes[i] == b'<' && bytes[i + 1] == b'h' && bytes[i + 2].is_ascii_digit() && (bytes[i + 3] == b'>' || bytes[i + 3] == b' ') { levels.push((bytes[i + 2] - b'0') as u32); }
    }
    levels
}
fn visible_text(mut s: String) -> String {
    while let Some(i) = s.find("<span aria-hidden=\"true\">") { let end = s[i..].find("</span>").unwrap() + i + 7; s.replace_range(i..end, ""); }
    let mut out = String::new(); let mut tag = false;
    for c in s.chars() { match c { '<' => tag = true, '>' => tag = false, _ if !tag => out.push(c), _ => {} } }
    out.trim().to_string()
}
// Structure, names, language and landmarks of one published page.
pub(super) fn assert_accessible(at: &str, html: &str) {
    assert!(html.contains("<html lang=\"en\">") || html.contains("<html lang=\"de\">"), "{at}: lang");
    // The engine's own words are in the page's language (mobile-core/i18n).
    let site_nav = format!("<nav aria-label=\"{}\"", super::Words::of(if html.contains("<html lang=\"de\">") { "de" } else { "en" }).get("nav.site"));
    let title = html.split("<title>").nth(1).and_then(|t| t.split("</title>").next()).unwrap_or("");
    assert!(!title.trim().is_empty(), "{at}: title");
    assert_eq!(html.matches("<h1").count(), 1, "{at}: one h1");
    let levels = headings(html);
    assert_eq!(levels[0], 1, "{at}: starts with h1");
    for pair in levels.windows(2) { assert!(pair[1] <= pair[0] + 1, "{at}: heading level skipped {levels:?}"); }
    let body = html.split("<body").nth(1).unwrap();
    assert!(body.split("<header").next().unwrap().contains("<a class=\"skip-link\" href=\"#main\""), "{at}: skip link first");
    assert!(html.contains("<main id=\"main\""), "{at}: main target");
    assert!(html.contains("<header") && html.contains("<footer") && html.contains(&format!("{site_nav}>")), "{at}: landmarks");
    assert_eq!(html.matches("<main").count(), 1, "{at}: one main");
    assert_eq!(html.matches(&site_nav).count(), 1, "{at}: one site nav");
    assert_eq!(tags(html, "<nav ").iter().filter(|t| !t.contains("aria-label=")).count(), 0, "{at}: every nav is labelled");
    assert!(!html.contains("autoplay"), "{at}: no autoplay");
    for img in tags(html, "<img") { assert!(img.contains(" alt=\""), "{at}: img without alt {img}"); }
    for video in tags(html, "<video") { assert!(video.contains(" controls") && video.contains("aria-label=\"Video: ") , "{at}: video {video}"); }
    // Exactly one current page in the navigation, except on pages that are not in it (a post is shown under its collection).
    let nav = html.split(&format!("{site_nav}>")).nth(1).unwrap().split("</nav>").next().unwrap();
    assert_eq!(nav.matches("aria-current=\"page\"").count(), 1, "{at}: aria-current");
    // Links have a name; the decorative glyphs are hidden from screen readers.
    let mut rest = html;
    while let Some(i) = rest.find("<a ") {
        let tail = &rest[i..];
        let end = tail.find("</a>").unwrap();
        let (open, inner) = tail[..end].split_at(tail.find('>').unwrap() + 1);
        if !open.contains("aria-hidden=\"true\"") { assert!(!visible_text(inner.to_string()).is_empty() || open.contains("aria-label=\"") && !open.contains("aria-label=\"\""), "{at}: unnamed link {open}"); }
        rest = &tail[end..];
    }
    for glyph in ["↗", "✳"] { assert_eq!(html.matches(glyph).count(), html.matches(&format!("aria-hidden=\"true\">{glyph}")).count(), "{at}: {glyph} is read aloud"); }
}
#[test]
fn the_row_sections_have_named_controls_scoped_headers_and_real_lists_in_every_layout() {
    let rows = |kind: &str, rows: Value| json!({"title":kind,"text":"Words.","kind":kind,"rows":rows});
    let sections = vec![
        rows("links", json!([["","https://www.instagram.com/a"],["Site","https://a.example"]])), rows("numbers", json!([["12k","Followers"]])),
        rows("dates", json!([["2027-05-01","20:00","Show","Club","https://a.example/t"]])), rows("quotes", json!([["Great.","Ada"]])), rows("questions", json!([["Why?","Because."]])),
    ];
    let more = vec![rows("timeline", json!([["2020","Job","Place"]])), rows("timetable", json!([["Monday","18:00","19:00","Yoga"]])), rows("prices", json!([["Starters","",""],["Soup","","5"]])), rows("callback", json!([["Work with me"]])), rows("buttons", json!([["email","a@b.example",""]]))];
    for layout in ["grid", "editorial", "showcase", "terminal", "sidebar"] {
        let p = json!({"schema":"pocketweb.site.v2","title":"Ada","tagline":"x","theme":"editorial","design":{"layout":layout},"pages":[
            {"slug":"home","title":"Home","heading":"Hi","intro":"i","sections":sections},{"slug":"more","title":"More","heading":"More","intro":"i","sections":more}]});
        let root = build(&p);
        for (name, html) in html_files(&root) {
            let at = format!("{layout}/{name}");
            assert_accessible(&at, &html);
            if name == "index.html" {
                for part in ["<time datetime=\"2027-05-01T20:00\">", "<summary>Why?</summary>", "<figcaption>Ada</figcaption>", "rel=\"noopener me\""] { assert!(html.contains(part), "{at}: {part}"); }
            }
            if name == "more.html" {
                for part in ["<th scope=\"col\">Day</th>", "<th scope=\"row\">Monday</th>", "<th scope=\"rowgroup\" colspan=\"2\">Starters</th>", "<label for=\"cb-more-3-name\">"] { assert!(html.contains(part), "{at}: {part}"); }
            }
            // Every form field has a label and every table cell with a header role is scoped.
            for input in tags(&html, "<input").iter().filter(|t| !t.contains("type=\"hidden\"")) { let id = input.split("id=\"").nth(1).and_then(|r| r.split('"').next()); assert!(input.contains("tabindex=\"-1\"") || id.is_some_and(|id| html.contains(&format!("for=\"{id}\""))), "{at}: unlabelled {input}"); }
            assert_eq!(html.matches("<th>").count(), 0, "{at}: unscoped header");
        }
        fs::remove_dir_all(root).unwrap();
    }
}
#[test]
fn every_page_kind_is_structurally_accessible() {
    for layout in ["grid", "editorial", "showcase", "terminal", "sidebar"] {
        let root = build(&plan("editorial", layout));
        let mut files = html_files(&root);
        assert_eq!(files.len(), 7, "home, discover and every other page");
        for (name, html) in files.drain(..) {
            assert_accessible(&format!("{layout}/{name}"), &html);
        }
        fs::remove_dir_all(root).unwrap();
    }
}
#[test]
fn photo_alt_comes_from_the_owner_then_the_section_never_empty() {
    let mut p = plan("editorial", "grid");
    p["alt"] = json!({"media/a.jpg":"A woman at a desk, \"smiling\"","media/v.mp4":"Waves on a beach"});
    let root = build(&p);
    let home = fs::read_to_string(root.join("site/index.html")).unwrap();
    assert!(home.contains("src=\"/media/a.jpg\" alt=\"A woman at a desk, &quot;smiling&quot;\""));
    assert!(home.contains("src=\"/media/b.jpg\" alt=\"Trip, photo 2 of 2\""));
    assert!(home.contains("aria-label=\"Waves on a beach\"") && home.contains("<p class=\"media-description\">Waves on a beach</p>"));
    // A post's photos have no section title: the page heading stands in.
    let post = fs::read_to_string(root.join("site/pages/p1.html")).unwrap();
    assert!(post.contains("alt=\"A woman at a desk, &quot;smiling&quot;\"") && post.contains("alt=\"Photo post, photo 2 of 2\""));
    assert!(fs::read_to_string(root.join("site/pages/p2.html")).unwrap().contains("aria-label=\"Waves on a beach\""));
    // The collection thumbnail repeats the title link, so it is hidden from keyboard and screen readers.
    let posts = fs::read_to_string(root.join("site/pages/posts.html")).unwrap();
    assert!(posts.contains("tabindex=\"-1\" aria-hidden=\"true\"><img src=\"/media/a.jpg\" alt=\"\""));
    fs::remove_dir_all(root).unwrap();
}
#[test]
fn a_german_site_gets_the_engine_words_in_german_and_an_english_site_keeps_them_english() {
    let mut p = plan("editorial", "grid");
    p["lang"] = json!("de");
    p["pages"].as_array_mut().unwrap().push(json!({"slug":"info","title":"Info","heading":"Info","intro":"Alles Wichtige.","sections":[
        json!({"title":"Termine","text":"Wann wir spielen.","kind":"dates","rows":[["2027-06-12","20:00","Konzert","Bretten",""]]}),
        json!({"title":"Öffnungszeiten","text":"Komm vorbei.","kind":"hours","rows":[["08:00","17:00","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""],["","","",""]]}),
        json!({"title":"Anfrage","text":"Schreib mir.","kind":"callback","rows":[["Ask for a visit"]]}),
    ]}));
    let root = build(&p);
    let home = fs::read_to_string(root.join("site/index.html")).unwrap();
    // No English left to mark: the words are the site's.
    assert!(home.contains("<html lang=\"de\">") && !home.contains("lang=\"en\""));
    let home = home + &fs::read_to_string(root.join("site/pages/info.html")).unwrap();
    for words in ["Zum Inhalt springen", "<nav aria-label=\"Navigation der Website\">", "Neuigkeiten als Feed (RSS)", "Weitere Seiten", "Samstag, 12.\u{a0}Juni 2027, 20:00\u{a0}Uhr",
        "<th scope=\"row\">Montag</th><td>08:00–17:00</td>", "<th scope=\"row\">Dienstag</th><td>Geschlossen</td>", "Dein Name", "Telefon oder E-Mail", "Wunschtag (freiwillig)", "Es ist dringend", ">Besuch anfragen</button>",
        "Foto 2 von 2", ">Schließen</a>", "Dein Browser kann dieses Video nicht abspielen."] {
        assert!(home.contains(words), "{words}");
    }
    // The request kind sent to the relay stays the English value the phone knows.
    assert!(home.contains("name=\"kind\" value=\"Ask for a visit\""));
    let gb = fs::read_to_string(root.join("site/pages/guestbook.html")).unwrap();
    assert!(gb.contains("Ins Gästebuch schreiben") && gb.contains("14.\u{a0}November 2023"));
    let discover = fs::read_to_string(root.join("site/discover.html")).unwrap();
    assert!(discover.contains("Hier gibt es noch mehr zu entdecken") && discover.contains("aria-current=\"page\">Entdecken</a>"));
    for (file, html) in html_files(&root) { assert_accessible(&file, &html); }
    fs::remove_dir_all(root).unwrap();
    // The same plan without a language: English, as before.
    let root = build(&plan("editorial", "grid"));
    let home = fs::read_to_string(root.join("site/index.html")).unwrap();
    assert!(home.contains("Skip to main content") && home.contains("News feed (RSS)") && !home.contains("Zum Inhalt"));
    fs::remove_dir_all(root).unwrap();
}
#[test]
fn language_defaults_to_english_and_is_kept_through_editor_saves() {
    let mut p = plan("editorial", "grid");
    // German has the engine's words in German (see the next test); French has none, so they stay English and are marked so.
    p["lang"] = json!("fr");
    p["alt"] = json!({"media/a.jpg":"Une femme au bureau"});
    let root = build(&p);
    let home = fs::read_to_string(root.join("site/index.html")).unwrap();
    assert!(home.contains("<html lang=\"fr\">"));
    // The fixed English words of the engine are marked as English on a French site.
    assert!(home.contains("<a class=\"skip-link\" href=\"#main\" lang=\"en\">") && home.contains("<footer class=\"shell\" lang=\"en\">") && !home.contains("href=\"/discover.html\""));
    assert!(fs::read_to_string(root.join("site/discover.html")).unwrap().contains("<html lang=\"fr\">"));
    // The footer is the brand and one link a visitor can read: no plain words that look like links.
    assert!(home.contains("<footer class=\"shell\" lang=\"en\">© ") && home.contains("<a href=\"/feed.xml\">News feed (RSS)</a></footer>") && !home.contains("Open web"));
    // The editor builds its plan without them: the saved language and descriptions stay.
    let mut edited = plan("editorial", "grid");
    edited["title"] = json!("Ada Studio 2");
    edited["alt"] = json!({"media/b.jpg":"Un chien"});
    run(root.to_str().unwrap(), "save", &edited.to_string()).unwrap();
    let saved = run(root.to_str().unwrap(), "plan", "{}").unwrap();
    assert_eq!(saved["plan"]["lang"], "fr");
    assert_eq!(saved["plan"]["alt"], json!({"media/a.jpg":"Une femme au bureau","media/b.jpg":"Un chien"}));
    // An emptied description is removed.
    edited["alt"] = json!({"media/a.jpg":""});
    run(root.to_str().unwrap(), "save", &edited.to_string()).unwrap();
    assert_eq!(run(root.to_str().unwrap(), "plan", "{}").unwrap()["plan"]["alt"], json!({"media/b.jpg":"Un chien"}));
    fs::remove_dir_all(root).unwrap();
    // Without a language the page is English, saved plans of the old shape still load and do not gain the new keys.
    let root = build(&plan("editorial", "grid"));
    assert!(fs::read_to_string(root.join("site/index.html")).unwrap().contains("<html lang=\"en\">"));
    let saved = run(root.to_str().unwrap(), "plan", "{}").unwrap();
    assert!(saved["plan"].get("lang").is_none() && saved["plan"].get("alt").is_none());
    fs::remove_dir_all(root).unwrap();
    for bad in ["\"><script>", "en us", "", "x".repeat(40).as_str()].iter().filter(|b| !b.is_empty()) {
        let mut p = plan("editorial", "grid");
        p["lang"] = json!(bad);
        let root = temporary();
        assert!(run(root.to_str().unwrap(), "save", &p.to_string()).is_err(), "{bad}");
        fs::remove_dir_all(root).unwrap();
    }
}
#[test]
fn describe_sets_and_clears_a_description() {
    let root = build(&plan("editorial", "grid"));
    let r = root.to_str().unwrap();
    run(r, "describe", r#"{"path":"media/a.jpg","text":"  A woman at a desk  "}"#).unwrap();
    assert!(fs::read_to_string(root.join("site/index.html")).unwrap().contains("alt=\"A woman at a desk\""));
    assert!(run(r, "describe", r#"{"path":"media/zzz.jpg","text":"x"}"#).is_err());
    run(r, "describe", r#"{"path":"media/a.jpg","text":""}"#).unwrap();
    assert!(run(r, "plan", "{}").unwrap()["plan"].get("alt").is_none());
    assert!(fs::read_to_string(root.join("site/index.html")).unwrap().contains("alt=\"Me at work\""));
    fs::remove_dir_all(root).unwrap();
}
#[test]
fn later_collection_pages_say_which_page_they_are() {
    let mut p = plan("editorial", "grid");
    for n in 0..7 { p["pages"].as_array_mut().unwrap().push(json!({"slug":format!("q{n}"),"title":format!("Q{n}"),"heading":format!("Q{n}"),"intro":"x","parent":"posts","content_type":"post","sections":[{"title":"","text":"d","kind":"prose"}]})); }
    let root = build(&p);
    let two = fs::read_to_string(root.join("site/collections/posts/2.html")).unwrap();
    assert!(two.contains("<title>Posts · Ada Studio (page 2)</title>") && two.contains("<nav class=\"collection-pagination\" aria-label=\"Collection pages\">"));
    fs::remove_dir_all(root).unwrap();
}
#[test]
fn stylesheet_has_skip_link_focus_ring_and_reduced_motion() {
    let root = build(&plan("editorial", "grid"));
    let css = fs::read_to_string(root.join("site/style.css")).unwrap();
    for rule in [".skip-link:focus{", "a:focus-visible", "outline:3px solid var(--ink)", "overflow-wrap:anywhere", "@media(prefers-reduced-motion:reduce){*,::before,::after{animation:none!important"] { assert!(css.contains(rule), "{rule}"); }
    // The sidebar layout puts the navigation on the soft panel, where the usual 85% opacity would cost contrast.
    assert!(include_str!("layout-published.css").contains("nav a{padding:8px;border-left:2px solid var(--accent);opacity:1}"));
    // The terminal prompt glyph is decoration, not read aloud.
    assert!(include_str!("layout-published.css").contains("content:\"> \" / \"\""));
    fs::remove_dir_all(root).unwrap();
}
fn luminance(hex: &str) -> f64 {
    let channel = |i: usize| { let x = u8::from_str_radix(&hex[i..i + 2], 16).unwrap() as f64 / 255.0; if x <= 0.04045 { x / 12.92 } else { ((x + 0.055) / 1.055).powf(2.4) } };
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}
fn ratio(a: &str, b: &str) -> f64 { let (x, y) = (luminance(a), luminance(b)); (x.max(y) + 0.05) / (x.min(y) + 0.05) }
// `fg` painted over `bg` at `alpha`, as a hex colour.
fn blend(fg: &str, bg: &str, alpha: f64) -> String {
    let mix = |i: usize| { let f = u8::from_str_radix(&fg[i..i + 2], 16).unwrap() as f64; let b = u8::from_str_radix(&bg[i..i + 2], 16).unwrap() as f64; (alpha * f + (1.0 - alpha) * b).round() as u8 };
    format!("#{:02x}{:02x}{:02x}", mix(1), mix(3), mix(5))
}
#[test]
fn every_palette_meets_wcag_aa_contrast() {
    let themes = presets::catalog()["themes"].as_array().unwrap();
    assert!(themes.len() >= 24);
    for t in themes {
        let id = t["id"].as_str().unwrap();
        let c = |k: &str| t[k].as_str().unwrap();
        let (bg, ink, accent, soft, card) = (c("bg"), c("ink"), c("accent"), c("soft"), c("card"));
        let check = |what: &str, a: &str, b: &str, min: f64| { let r = ratio(a, b); assert!(r >= min, "{id}: {what} {a} on {b} is {r:.2}:1, needs {min}:1"); };
        check("text", ink, bg, 4.5);
        check("eyebrow and index labels (accent text)", accent, bg, 4.5);
        check("footer text at 80% opacity", &blend(ink, bg, 0.8), bg, 4.5);
        check("navigation text at 85% opacity", &blend(ink, bg, 0.85), bg, 4.5);
        check("focus ring", ink, bg, 3.0);
        check("skip link", bg, ink, 4.5);
        // The card, soft and label inks the engine derives per palette.
        for (what, fg, back) in [("card text", ink, card), ("soft-panel text", ink, soft), ("card label", accent, card)] {
            let derived = readable_ink(fg, back);
            check(what, &derived, back, 4.5);
        }
        check("card label on the page where cards are transparent", &readable_ink(accent, card), bg, 4.5);
        check("text on the soft panels over the page", &readable_ink(ink, soft), soft, 4.5);
        // The relay's bar paints 12% grey over the page and keeps the page's text colour.
        check("relay bar", ink, &blend("#7f7f7f", bg, 0.12), 4.5);
    }
}
