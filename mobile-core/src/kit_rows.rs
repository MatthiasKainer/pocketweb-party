//! More kit sections, all made of rows: links, numbers, dates, quotes, questions, timeline, timetable, and the enquiry kinds of the call back form.
//! links [label,https url], numbers [number,label], dates [YYYY-MM-DD,HH:MM,title,place,https url], quotes [quote,who],
//! questions [question,answer], timeline [period,title,note], timetable [day,start,end,what], callback [kind] or nothing.
use super::*;
pub(super) const KINDS: [&str; 12] = ["links", "numbers", "dates", "quotes", "questions", "timeline", "timetable", "ticker", "badges", "stickers", "pet", "tune"];
pub(super) const ENQUIRIES: [&str; 11] = ["Ask for a call back", "Ask for an appointment", "Work with me", "Book us", "Reserve a table", "Ask about a commission", "Send an enquiry", "RSVP", "Join us", "Order", "Ask for a visit"];
const DAYS: [&str; 7] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const PLATFORMS: [(&str, &str); 20] = [("instagram.com", "Instagram"), ("tiktok.com", "TikTok"), ("youtube.com", "YouTube"), ("youtu.be", "YouTube"), ("x.com", "X"), ("twitter.com", "X"), ("facebook.com", "Facebook"), ("linkedin.com", "LinkedIn"),
    ("spotify.com", "Spotify"), ("soundcloud.com", "SoundCloud"), ("bandcamp.com", "Bandcamp"), ("podcasts.apple.com", "Apple Podcasts"), ("substack.com", "Substack"), ("github.com", "GitHub"), ("twitch.tv", "Twitch"),
    ("threads.net", "Threads"), ("bsky.app", "Bluesky"), ("mastodon.social", "Mastodon"), ("whatsapp.com", "WhatsApp channel"), ("t.me", "Telegram")];
fn cell(row: &[String], i: usize) -> &str { row.get(i).map(String::as_str).unwrap_or("") }
// Only a plain https address: a dotted host of letters, digits and hyphens, no login in front, nothing that could leave an attribute.
fn https_url(raw: &str) -> Option<String> {
    let t = raw.trim();
    let rest = t.strip_prefix("https://")?;
    if t.len() > 300 || t.chars().any(|c| c.is_control() || c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>' | '\\' | '`')) { return None; }
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    let name = host.rsplit_once(':').filter(|(_, p)| !p.is_empty() && p.bytes().all(|c| c.is_ascii_digit())).map(|(h, _)| h).unwrap_or(host);
    if !name.contains('.') || name.starts_with(['.', '-']) || name.ends_with(['.', '-']) || name.contains("..") || !name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'.' || c == b'-') { return None; }
    Some(t.to_string())
}
fn host_of(url: &str) -> String {
    let rest = url.strip_prefix("https://").unwrap_or(url);
    let host = rest.split(['/', '?', '#', ':']).next().unwrap_or("").to_ascii_lowercase();
    host.strip_prefix("www.").unwrap_or(&host).to_string()
}
// The words on a link with no label of its own: the platform by its host, else the host.
// With the handle where the address has one: "Instagram · @ayo.draws".
fn link_label(label: &str, url: &str) -> String {
    if !label.is_empty() { return label.to_string(); }
    let host = host_of(url);
    match PLATFORMS.iter().find(|(d, _)| host == *d || host.ends_with(&format!(".{d}"))) {
        Some((_, name)) => match handle_of(url) { Some(h) => format!("{name} · @{h}"), None => name.to_string() },
        None => host,
    }
}
// The first part of a social address's path when it names an account ("instagram.com/ayo.draws", "tiktok.com/@ayodraws").
fn handle_of(url: &str) -> Option<String> {
    let host = host_of(url);
    if !["instagram.com", "tiktok.com", "youtube.com", "x.com", "twitter.com", "twitch.tv", "github.com", "threads.net", "pinterest.com"].contains(&host.as_str()) { return None; }
    let path = url.strip_prefix("https://")?.split_once('/')?.1;
    let first = path.split(['/', '?', '#']).next()?.trim_start_matches('@');
    let ok = !first.is_empty() && first.len() <= 40 && first.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
        && !["p", "reel", "reels", "watch", "channel", "user", "c", "explore", "video", "shorts", "playlist", "results", "hashtag", "i", "videos"].contains(&first);
    ok.then(|| first.to_string())
}
// Music and video links shown as a player the visitor starts by tapping: the service's own player is only loaded then (by /player.js),
// so nothing is sent to the service before. (service name, the address of its player when it has one for this link)
pub(super) fn player(url: &str) -> Option<(&'static str, Option<String>)> {
    let host = host_of(url);
    let path = url.strip_prefix("https://")?.split_once('/').map(|x| x.1).unwrap_or("");
    let path = path.split(['?', '#']).next().unwrap_or("");
    let query = url.split_once('?').map(|x| x.1.split('#').next().unwrap_or("")).unwrap_or("");
    let id = |s: &str| (!s.is_empty() && s.len() <= 40 && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')).then(|| s.to_string());
    let on = |d: &str| host == d || host.ends_with(&format!(".{d}"));
    let parts: Vec<&str> = path.split('/').filter(|x| !x.is_empty()).collect();
    if on("youtube.com") || host == "youtu.be" {
        let v = if host == "youtu.be" { parts.first().and_then(|x| id(x)) }
            else if parts.first() == Some(&"watch") { query.split('&').find_map(|q| q.strip_prefix("v=")).and_then(id) }
            else if matches!(parts.first(), Some(&"shorts") | Some(&"embed") | Some(&"live")) { parts.get(1).and_then(|x| id(x)) } else { None };
        return v.map(|v| ("YouTube", Some(format!("https://www.youtube-nocookie.com/embed/{v}?autoplay=1&rel=0"))));
    }
    if on("vimeo.com") {
        let v = parts.iter().find(|x| x.bytes().all(|c| c.is_ascii_digit()) && !x.is_empty() && x.len() <= 12).map(|x| format!("https://player.vimeo.com/video/{x}?autoplay=1"));
        return v.map(|v| ("Vimeo", Some(v)));
    }
    if on("soundcloud.com") {
        return (parts.len() >= 2).then(|| ("SoundCloud", Some(format!("https://w.soundcloud.com/player/?auto_play=true&url={}", query_escape(url.split(['?', '#']).next().unwrap_or(""))))));
    }
    if host == "open.spotify.com" {
        let at = parts.iter().position(|x| ["track", "album", "playlist", "episode", "show"].contains(x));
        let embed = at.and_then(|i| Some(format!("https://open.spotify.com/embed/{}/{}", parts[i], id(parts.get(i + 1)?)?)));
        return embed.map(|e| ("Spotify", Some(e)));
    }
    // Bandcamp's player needs an id that is not in the address: its card opens the page.
    if on("bandcamp.com") && matches!(parts.first(), Some(&"album") | Some(&"track")) { return Some(("Bandcamp", None)); }
    None
}
fn player_html(title: &str, url: &str, service: &str, embed: Option<&str>, w: Words) -> String {
    let shown = if title.is_empty() { service.to_string() } else { title.to_string() };
    let play = match embed {
        Some(e) => format!("<button type=\"button\" class=\"player-play\" data-embed=\"{}\" aria-label=\"{}\">▶ {}</button>", escape(e), escape(&w.f("player.playTitle", &[("title", &shown)])), escape(&w.get("player.play"))),
        None => String::new(),
    };
    format!("<li class=\"player\"><div class=\"player-card\"><span class=\"player-service\">{}</span><b class=\"player-title\">{}</b>{play}<a class=\"player-open\" href=\"{}\" rel=\"noopener me\">{}</a></div></li>",
        escape(service), escape(&shown), escape(url), escape(&w.f("player.open", &[("service", service)])))
}
fn civil_date(raw: &str) -> Option<(i32, u32, u32)> {
    let p: Vec<&str> = raw.split('-').collect();
    if p.len() != 3 || p[0].len() != 4 || p[1].len() != 2 || p[2].len() != 2 || !p.iter().all(|x| x.bytes().all(|c| c.is_ascii_digit())) { return None; }
    let (y, m, d): (i32, u32, u32) = (p[0].parse().ok()?, p[1].parse().ok()?, p[2].parse().ok()?);
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let days = [31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if !(1900..=2200).contains(&y) || !(1..=12).contains(&m) || d < 1 || d > days[m as usize - 1] { return None; }
    Some((y, m, d))
}
fn day_words(y: i32, m: u32, d: u32, w: Words) -> String {
    let t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    let y2 = if m < 3 { y - 1 } else { y };
    let day = ((y2 + y2 / 4 - y2 / 100 + y2 / 400 + t[m as usize - 1] + d as i32) % 7) as usize;
    let weekday = w.get(&format!("day.{}", ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][day]));
    w.f("date.weekday", &[("weekday", &weekday), ("day", &d.to_string()), ("month", &w.get(&format!("month.{m}"))), ("year", &y.to_string())])
}
fn need(text: &str, max: usize, what: &str) -> Result<String, String> {
    plain_line(text, max).filter(|t| !t.is_empty()).ok_or_else(|| format!("{what} needs 1 to {max} characters."))
}
fn opt(text: &str, max: usize, what: &str) -> Result<String, String> { plain_line(text, max).ok_or_else(|| format!("{what} has up to {max} characters.")) }
fn limit(rows: &[Vec<String>], max: usize, what: &str) -> Result<(), String> {
    if rows.len() > max { Err(format!("{what} can hold up to {max} rows.")) } else { Ok(()) }
}
// None when the kind is not one of these.
pub(super) fn check(kind: &str, rows: &[Vec<String>]) -> Option<Result<Vec<Vec<String>>, String>> {
    let each = |f: &dyn Fn(&[String]) -> Result<Vec<String>, String>| rows.iter().map(|r| f(r)).collect();
    Some(match kind {
        // A row with no address is a line of plain text ("Discord: ayo#1234"); an address that is not one says which row it is.
        "links" => limit(rows, 12, "A link list").and_then(|_| rows.iter().enumerate().map(|(n, r)| {
            if cell(r, 1).trim().is_empty() { return Ok(vec![need(cell(r, 0), 60, "A line without a link")?, String::new()]); }
            let url = https_url(cell(r, 1)).ok_or_else(|| format!("Link {}: a web address starts with https://, for example https://instagram.com/yourname.", n + 1))?;
            Ok(vec![opt(cell(r, 0), 40, "A link name")?, url])
        }).collect()),
        "numbers" => limit(rows, 6, "The numbers").and_then(|_| each(&|r| Ok(vec![need(cell(r, 0), 12, "A number")?, need(cell(r, 1), 40, "What a number counts")?]))),
        "dates" => limit(rows, 30, "The dates").and_then(|_| each(&|r| {
            let date = cell(r, 0).trim();
            civil_date(date).ok_or("Write a date as year-month-day, for example 2027-05-21.")?;
            let time = clock_time(cell(r, 1)).filter(|t| t != "24:00").ok_or("Write the time like 19:30.")?;
            let link = if cell(r, 4).trim().is_empty() { String::new() } else { https_url(cell(r, 4)).ok_or("A link must start with https:// and be a web address.")? };
            Ok(vec![date.to_string(), time, need(cell(r, 2), 80, "A title")?, opt(cell(r, 3), 60, "A place")?, link])
        })),
        "quotes" => limit(rows, 12, "The quotes").and_then(|_| each(&|r| Ok(vec![need(cell(r, 0), 300, "A quote")?, opt(cell(r, 1), 60, "A name")?]))),
        "questions" => limit(rows, 20, "The questions").and_then(|_| each(&|r| Ok(vec![need(cell(r, 0), 120, "A question")?, need(cell(r, 1), 600, "An answer")?]))),
        "timeline" => limit(rows, 20, "The timeline").and_then(|_| each(&|r| Ok(vec![opt(cell(r, 0), 24, "The time span")?, need(cell(r, 1), 80, "A title")?, opt(cell(r, 2), 80, "A note")?]))),
        "timetable" => limit(rows, 40, "The timetable").and_then(|_| each(&|r| {
            let day = cell(r, 0).trim();
            if !DAYS.contains(&day) { return Err("Choose a day from Monday to Sunday.".into()); }
            let (a, b) = (clock_time(cell(r, 1)).filter(|t| !t.is_empty() && t != "24:00"), clock_time(cell(r, 2)).filter(|t| !t.is_empty()));
            let (a, b) = (a.ok_or("Give a start time like 18:00.")?, b.ok_or("Give an end time like 19:00.")?);
            if b <= a { return Err("A class ends after it starts.".into()); }
            Ok(vec![day.to_string(), a, b, need(cell(r, 3), 60, "What happens")?])
        })),
        // [kind] or [kind, the owner's name for the request ("Book a valet"), the owner's words for its date question ("Wedding date")].
        "callback" => if rows.len() > 1 || rows.first().is_some_and(|r| r.is_empty() || r.len() > 3 || !ENQUIRIES.contains(&r[0].as_str())) { Err("Choose one of the enquiry kinds from the list.".into()) } else {
            rows.iter().map(|r| {
                let mut out = vec![r[0].clone()];
                for (n, what) in [(1, "The name of the request"), (2, "The date question")] { let v = opt(cell(r, n), 40, what)?; if !v.is_empty() { out.resize(n, String::new()); out.push(v); } }
                Ok(out)
            }).collect()
        },
        _ => return super::retro::check(kind, rows),
    })
}
pub(super) fn defaults(kind: &str, w: Words) -> Option<(String, String)> {
    KINDS.contains(&kind).then(|| (w.get(&format!("def.{kind}")), w.get(&format!("def.{kind}.text"))))
}
// The HTML after the section text, from rows that pass the checks.
pub(super) fn html(section: &Section, w: Words) -> Option<String> {
    if super::retro::is_toy(&section.kind) { return super::retro::html(section, w); }
    let kind = section.kind.as_str();
    let mut rows: Vec<Vec<String>> = section.rows.iter().filter_map(|r| check(kind, std::slice::from_ref(r))?.ok().map(|mut v| v.remove(0))).collect();
    if rows.is_empty() || !KINDS.contains(&kind) { return None; }
    Some(match kind {
        "links" => format!("<ul class=\"biz-links kit-links\">{}</ul>", rows.iter().map(|r| if r[1].is_empty() { format!("<li class=\"kit-link-text\">{}</li>", escape(&r[0])) } else { match player(&r[1]) { Some((service, embed)) => player_html(&r[0], &r[1], service, embed.as_deref(), w), None => format!("<li><a class=\"biz-btn\" href=\"{}\" rel=\"noopener me\">{}</a></li>", escape(&r[1]), escape(&link_label(&r[0], &r[1]))) } }).collect::<String>()),
        "numbers" => format!("<ul class=\"kit-numbers\">{}</ul>", rows.iter().map(|r| format!("<li><strong>{}</strong> <span>{}</span></li>", escape(&r[0]), escape(&r[1]))).collect::<String>()),
        "dates" => {
            rows.sort_by(|a, b| (&a[0], &a[1]).cmp(&(&b[0], &b[1])));
            format!("<ol class=\"kit-dates\">{}</ol>", rows.iter().map(|r| {
                let (y, m, d) = civil_date(&r[0]).unwrap_or((2000, 1, 1));
                let (stamp, shown) = if r[1].is_empty() { (r[0].clone(), day_words(y, m, d, w)) } else { (format!("{}T{}", r[0], r[1]), w.f("date.time", &[("date", &day_words(y, m, d, w)), ("time", &r[1])])) };
                let title = if r[4].is_empty() { escape(&r[2]) } else { format!("<a href=\"{}\" rel=\"noopener\">{}</a>", escape(&r[4]), escape(&r[2])) };
                format!("<li><time datetime=\"{}\">{}</time> <strong>{}</strong>{}</li>", escape(&stamp), escape(&shown), title, if r[3].is_empty() { String::new() } else { format!(" <small>{}</small>", escape(&r[3])) })
            }).collect::<String>())
        }
        "quotes" => rows.iter().map(|r| format!("<figure class=\"kit-quote\"><blockquote><p>{}</p></blockquote>{}</figure>", escape(&r[0]), if r[1].is_empty() { String::new() } else { format!("<figcaption>{}</figcaption>", escape(&r[1])) })).collect(),
        "questions" => rows.iter().map(|r| format!("<details class=\"kit-q\"><summary>{}</summary><p>{}</p></details>", escape(&r[0]), escape(&r[1]))).collect(),
        "timeline" => format!("<ol class=\"kit-timeline\">{}</ol>", rows.iter().map(|r| format!("<li>{}<strong>{}</strong>{}</li>", if r[0].is_empty() { String::new() } else { format!("<span class=\"kit-when\">{}</span> ", escape(&r[0])) }, escape(&r[1]), if r[2].is_empty() { String::new() } else { format!(" <small>{}</small>", escape(&r[2])) })).collect::<String>()),
        _ => {
            let body: String = DAYS.iter().filter_map(|day| {
                let mut of: Vec<&Vec<String>> = rows.iter().filter(|r| r[0] == *day).collect();
                of.sort_by(|a, b| (&a[1], &a[3]).cmp(&(&b[1], &b[3])));
                if of.is_empty() { return None; }
                let items: String = of.iter().map(|r| format!("<li><time datetime=\"{}\">{}–{}</time> {}</li>", escape(&r[1]), escape(&r[1]), escape(&r[2]), escape(&r[3]))).collect();
                Some(format!("<tr><th scope=\"row\">{}</th><td><ul>{items}</ul></td></tr>", escape(&w.get(&format!("day.{}", day.to_lowercase())))))
            }).collect();
            format!("<table class=\"biz-table kit-timetable\"><caption>{}</caption><thead><tr><th scope=\"col\">{}</th><th scope=\"col\">{}</th></tr></thead><tbody>{body}</tbody></table>", escape(&section.title), escape(&w.get("timetable.day")), escape(&w.get("timetable.what")))
        }
    })
}
// What a kit or the app put there for the owner to replace (kits.js: the kits, PocketStockTexts, PocketStockTitles, PocketStockRows).
// Never edited, it is not shown to visitors: the editor shows it as notes and Publish lists it. The phone reads the same lists.
// The kits in each language: English in kits.js, every other language in its own kits.<lang>.js with the same lists.
pub(super) const KIT_FILES: [&str; 2] = [include_str!("../../android/app/src/main/assets/ui/kits.js"), include_str!("../../android/app/src/main/assets/ui/kits.de.js")];
struct Stock { texts: std::collections::HashSet<String>, titles: Vec<String>, rows: std::collections::HashSet<String> }
fn after(js: &str, name: &str) -> Value {
    let at = js.find(&format!("g.{name}=")).map(|n| n + name.len() + 3).unwrap_or(js.len());
    serde_json::Deserializer::from_str(&js[at..]).into_iter::<Value>().next().and_then(Result::ok).unwrap_or(Value::Null)
}
fn row_key(kind: &str, row: &[Value]) -> String {
    let cells: Vec<String> = row.iter().enumerate().map(|(i, c)| {
        let c = c.as_str().unwrap_or("").trim();
        if kind == "buttons" && i == 1 && matches!(row[0].as_str(), Some("call" | "whatsapp")) { c.chars().filter(|x| !matches!(x, ' ' | '.' | '(' | ')' | '-')).collect() }
        // An example price is the same example in any currency ("€00", "£00", "00 €").
        else if kind == "prices" && i == 2 { c.replace("CHF", "").chars().filter(|x| !matches!(x, '€' | '£' | '$') && !x.is_whitespace()).collect() } else { c.to_string() }
    }).collect();
    format!("{kind}|{}", cells.join("|"))
}
fn stock() -> &'static Stock {
    static SET: std::sync::OnceLock<Stock> = std::sync::OnceLock::new();
    SET.get_or_init(|| {
        let strings = |v: Value| v.as_array().into_iter().flatten().filter_map(|t| t.as_str().map(str::to_string)).collect::<Vec<_>>();
        let (mut texts, mut titles, mut rows) = (std::collections::HashSet::new(), Vec::new(), std::collections::HashSet::new());
        for js in KIT_FILES {
        texts.extend(strings(after(js, "PocketStockTexts")));
        titles.extend(strings(after(js, "PocketStockTitles")));
        for r in after(js, "PocketStockRows").as_array().into_iter().flatten() {
            rows.insert(row_key(r[0].as_str().unwrap_or(""), r[1].as_array().map(Vec::as_slice).unwrap_or(&[])));
        }
        for k in after(js, "PocketKits").as_array().into_iter().flatten() {
            texts.insert(k["tagline"].as_str().unwrap_or("").into());
            for p in k["pages"].as_array().into_iter().flatten() {
                texts.insert(p["intro"].as_str().unwrap_or("").into());
                for x in p["sections"].as_array().into_iter().flatten() {
                    texts.insert(x["text"].as_str().unwrap_or("").into());
                    let kind = x["kind"].as_str().unwrap_or("");
                    if kind != "hours" && kind != "callback" { for r in x["rows"].as_array().into_iter().flatten() { rows.insert(row_key(kind, r.as_array().map(Vec::as_slice).unwrap_or(&[]))); } }
                }
            }
        }
        }
        texts.remove("");
        Stock { texts, titles, rows }
    })
}
pub(super) fn stock_text(text: &str) -> bool { stock().texts.contains(text.trim()) }
pub(super) fn stock_title(text: &str) -> bool { stock().titles.iter().any(|t| t == text.trim()) }
fn example_row(kind: &str, row: &[String]) -> bool { stock().rows.contains(&row_key(kind, &row.iter().map(|c| Value::String(c.clone())).collect::<Vec<_>>())) }
fn hours_empty(s: &Section) -> bool { s.kind == "hours" && s.rows.iter().all(|r| r.iter().all(|c| c.trim().is_empty())) }
fn price_head(s: &Section, r: &[String]) -> bool { s.kind == "prices" && cell(r, 1).trim().is_empty() && cell(r, 2).trim().is_empty() }
// The rows visitors see: not the examples, no opening hours without a single time, and a price group heading only with a row of the owner's under it.
pub(super) fn live_rows(s: &Section) -> Vec<Vec<String>> {
    if hours_empty(s) { return Vec::new(); }
    let kept: Vec<&Vec<String>> = s.rows.iter().filter(|r| matches!(s.kind.as_str(), "hours" | "callback") || price_head(s, r) || !example_row(&s.kind, r)).collect();
    kept.iter().enumerate().filter(|(i, r)| !price_head(s, r) || kept.get(i + 1).is_some_and(|n| !price_head(s, n))).map(|(_, r)| (*r).clone()).collect()
}
// The first call button on Home goes to the very top of the page; its section does not show it again.
pub(super) fn hero_call(plan: &SitePlan) -> Option<(usize, Vec<String>)> {
    let home = plan.pages.iter().find(|p| p.slug == "home")?;
    home.sections.iter().enumerate().filter(|(_, s)| s.kind == "buttons").find_map(|(i, s)| live_rows(s).into_iter().find(|r| cell(r, 0) == "call").map(|r| (i, r)))
}
// A section's rows as published: live rows, less the call button shown at the top of Home.
pub(super) fn published_rows(plan: &SitePlan, page: &Page, i: usize, s: &Section) -> Vec<Vec<String>> {
    let mut rows = live_rows(s);
    if page.slug == "home" { if let Some((at, call)) = hero_call(plan) { if at == i { if let Some(n) = rows.iter().position(|r| *r == call) { rows.remove(n); } } } }
    rows
}
pub(super) fn section_shown(plan: &SitePlan, page: &Page, s: &Section, i: usize) -> bool {
    if s.kind == "collection" { return plan.pages.iter().any(|p| p.parent.as_deref() == Some(page.slug.as_str())); }
    if s.image.is_some() || !s.images.is_empty() || s.video.is_some() || s.kind == "callback" { return true; }
    if !s.text.trim().is_empty() && !stock_text(&s.text) { return true; }
    !published_rows(plan, page, i, s).is_empty()
}
// A page with nothing of the owner's on it is left out of the menu.
pub(super) fn page_shown(plan: &SitePlan, page: &Page) -> bool {
    if page.slug == "home" || page.parent.is_some() || page.slug == "guestbook" { return true; }
    let intro = page.intro.trim();
    if !intro.is_empty() && !stock_text(intro) && intro != page.heading.trim() { return true; }
    page.sections.iter().enumerate().any(|(i, s)| section_shown(plan, page, s, i))
}
