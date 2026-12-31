//! The playful web: whole looks ("worlds"), effects, stickers and toys. A request only ever names things from the catalogue
//! (worlds.json, stickers.json); every mark on the page is this file's own. The editor reads the same catalogue (ui/retro.js).
use super::{design, edit_tools, escape, presets, validate_text, Page, Section, SitePlan, Words};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::OnceLock;

pub(super) const KINDS: [&str; 5] = ["ticker", "badges", "stickers", "pet", "tune"];
pub(super) const TUNES: [&str; 6] = ["happy", "dreamy", "spooky", "arcade", "sad", "boss"];
/// Toys a page may hold next to its five content sections.
pub(super) const MOST: usize = 5;
/// The tokens a world decides; choosing another world, or none, starts them afresh.
const TOKENS: [&str; 7] = ["page.world", "page.effect", "page.trail", "page.divider", "page.pattern", "hero.stickers", "heading.effect"];

fn worlds() -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(include_str!("worlds.json")).expect("bundled worlds"))
}
fn art() -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(include_str!("stickers.json")).expect("bundled stickers"))
}
fn world(id: &str) -> Option<&'static Value> { worlds()["worlds"].as_array()?.iter().find(|w| w["id"] == id) }
fn sticker_names() -> Vec<&'static str> { art().as_object().map(|o| o.keys().map(String::as_str).collect()).unwrap_or_default() }
/// What a request can choose from, for the prompt of a model and for tests.
pub(super) fn choices() -> Value {
    // The plain, modern looks stand beside the worlds: everyday colours and layouts.
    let presets = presets::catalog();
    let named = |group: &str, about: &str| presets[group].as_array().into_iter().flatten().filter(|t| t["retro"] != true).map(|t| json!({"id":t["id"],"about":t[about]})).collect::<Vec<_>>();
    let list = |key: &str| design::allowed(key).into_iter().filter(|v| *v != "none").collect::<Vec<_>>();
    json!({
        "themes": named("themes", "label"), "layouts": named("layouts", "description"),
        "worlds": worlds()["worlds"].as_array().into_iter().flatten().map(|w| json!({"id":w["id"],"about":w["about"],"voice":w["voice"]})).collect::<Vec<_>>(),
        "effect": list("page.effect"), "heading": list("heading.effect"), "divider": list("page.divider"), "trail": list("page.trail"),
        "stickers": list("hero.stickers"), "pattern": list("page.pattern"), "tune": TUNES, "sticker": sticker_names(), "kinds": KINDS,
    })
}

/// One look, as a person or a small model describes it: a world, and anything that should differ from what the world brings.
#[derive(Debug, Default, Clone, Deserialize)]
#[serde(default)]
pub(super) struct Look {
    world: Option<String>, effect: Option<String>, heading: Option<String>, divider: Option<String>, trail: Option<String>, stickers: Option<String>, pattern: Option<String>,
    color: Option<String>, ticker: Option<String>, badges: Option<Value>, pet: Option<String>, tune: Option<String>, page: Option<String>, seed: Option<u64>,
}
/// A name from the list: as written, or the one the answer contains ("falling snow" is snow). None when it names nothing here.
fn pick(allowed: &[&'static str], said: &str) -> Option<&'static str> {
    let said = said.trim().to_lowercase();
    if said.is_empty() { return None; }
    allowed.iter().find(|a| **a == said).or_else(|| allowed.iter().filter(|a| a.len() > 2 && said.split(|c: char| !c.is_alphanumeric()).any(|w| w == **a)).max_by_key(|a| a.len()))
        .or_else(|| allowed.iter().find(|a| a.trim_end_matches('s') == said.trim_end_matches('s'))).copied()
}
fn is_none(said: &str) -> bool { matches!(said.trim().to_lowercase().as_str(), "" | "none" | "no" | "false" | "null" | "keep") }
fn clip(text: &str, max: usize) -> String { text.split_whitespace().collect::<Vec<_>>().join(" ").chars().filter(|c| !matches!(c, '<' | '>')).take(max).collect::<String>().trim().to_string() }

pub(super) fn apply(plan: &mut SitePlan, look: Look) -> Result<(), String> {
    let before = super::plan_to_json(plan);
    let seed = look.seed.unwrap_or(0) as usize;
    let given = |v: &Option<String>| v.as_deref().map(str::trim).filter(|v| !v.is_empty()).map(str::to_string);
    if let Some(said) = given(&look.world).filter(|w| w.to_lowercase() != "keep") {
        let ids: Vec<&'static str> = design::allowed("page.world");
        let id = if is_none(&said) { "none" } else { pick(&ids, &said).ok_or_else(|| format!("Unknown world \"{said}\". Choose one of: {}.", ids.join(", ")))? };
        choose_world(plan, id, seed)?;
    }
    for (key, value) in [("page.effect", &look.effect), ("heading.effect", &look.heading), ("page.divider", &look.divider), ("page.trail", &look.trail), ("hero.stickers", &look.stickers), ("page.pattern", &look.pattern)] {
        let Some(said) = given(value).filter(|v| v.to_lowercase() != "keep") else { continue };
        // One sticker by name stands for the set it belongs to.
        let set = || (key == "hero.stickers").then(|| pick(&sticker_names(), &said)).flatten().and_then(|one| design::allowed(key).into_iter().find(|s| worlds()["stickers"][*s].as_array().is_some_and(|a| a.iter().any(|x| x == one))));
        if is_none(&said) { plan.design.styles.remove(key); } else if let Some(v) = pick(&design::allowed(key), &said).or_else(set) { design::set(&mut plan.design.styles, "site", key.into(), json!(v))?; } else { continue }
        for page in &mut plan.pages { page.styles.remove(key); }
    }
    if let Some(color) = given(&look.color).filter(|c| c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())) {
        // The world's own accent and second colour stay where they can be read on the new background: one colour alone would grey it all.
        let (bg, theme) = (color.to_lowercase(), has_world(&plan.design.styles).then(|| presets::palette(&plan.theme)).flatten());
        let accent = theme.map(|t| t.2.to_string()).filter(|a| super::readable_ink(a, &bg) == *a);
        edit_tools::palette(&mut plan.design.styles, "site", bg, None, accent, None, theme.map(|t| t.3.to_string()))?;
    }
    let slug = given(&look.page).filter(|s| plan.pages.iter().any(|p| p.slug == *s)).unwrap_or_else(|| "home".into());
    if let Some(text) = given(&look.ticker).filter(|t| !is_none(t)) { add(plan, &slug, "ticker", vec![vec![clip(&text, 120)]], String::new())?; }
    let badges: Vec<Vec<String>> = match &look.badges {
        Some(Value::Array(all)) => all.iter().filter_map(Value::as_str).map(str::to_string).collect(),
        Some(Value::String(one)) => one.split([';', '|', '\n']).map(str::to_string).collect(),
        _ => Vec::new(),
    }.iter().filter(|t| !is_none(t)).map(|t| vec![clip(t, 40)]).filter(|r| !r[0].is_empty()).take(6).collect();
    if !badges.is_empty() { add(plan, &slug, "badges", badges, String::new())?; }
    if let Some(pet) = given(&look.pet).filter(|p| !is_none(p)) {
        let kind = pick(&sticker_names(), &pet).unwrap_or(["dragon", "cat", "ghost", "alien", "duck"][seed % 5]);
        // "Biscuit, cat", "Biscuit the cat": what is left without the animal is its name.
        let name = clip(&pet.split([',', '(', ':', ';']).next().unwrap_or("").split_whitespace().filter(|w| !matches!(w.to_lowercase().as_str(), "the" | "a" | "der" | "die" | "das") && w.to_lowercase() != kind).collect::<Vec<_>>().join(" "), 40);
        add(plan, &slug, "pet", vec![vec![name, kind.to_string()]], String::new())?;
    }
    if let Some(tune) = given(&look.tune).filter(|t| !is_none(t)) { if let Some(t) = pick(&TUNES, &tune) { add(plan, &slug, "tune", vec![vec![t.to_string()]], String::new())?; } }
    if super::plan_to_json(plan) == before { return Err("This look changes nothing. Name a world, an effect, a heading style, stickers or a colour from the lists.".into()); }
    Ok(())
}
fn choose_world(plan: &mut SitePlan, id: &str, seed: usize) -> Result<(), String> {
    let styles = &mut plan.design.styles;
    if id == "none" {
        for key in TOKENS { styles.remove(key); }
        if presets::retro(&plan.theme) { plan.theme = "minimal".into(); }
        return Ok(());
    }
    let world = world(id).ok_or("Unknown world")?;
    // A world is a whole look: earlier colours, fonts and borders would fight it. Words, photos and how a gallery is laid out stay.
    let keep = |k: &String| k.starts_with("gallery.") || k == "section.span";
    let marks = (plan.design.layout.take(), plan.design.motion.take());
    plan.design = super::DesignTokens { layout: marks.0, motion: marks.1, ..Default::default() };
    for page in &mut plan.pages { page.styles.clear(); for s in &mut page.sections { s.styles.retain(|k, _| keep(k)); } }
    let themes = world["themes"].as_array().ok_or("World without colours")?;
    let mixes = world["mixes"].as_array().ok_or("World without a mix")?;
    plan.theme = themes[seed % themes.len()].as_str().unwrap_or("minimal").into();
    let mix = &mixes[seed / themes.len() % mixes.len()];
    design::set(&mut plan.design.styles, "site", "page.world".into(), json!(id))?;
    for (key, field) in [("page.effect", "effect"), ("heading.effect", "heading"), ("page.divider", "divider"), ("page.trail", "trail"), ("hero.stickers", "stickers"), ("page.pattern", "pattern")] {
        if let Some(v) = mix[field].as_str().filter(|v| *v != "none") { design::set(&mut plan.design.styles, "site", key.into(), json!(v))?; }
    }
    Ok(())
}
/// Puts a toy on a page. A page has one of each: a second request changes the first. Running text goes to the top, the rest to the end.
pub(super) fn add(plan: &mut SitePlan, slug: &str, kind: &str, rows: Vec<Vec<String>>, title: String) -> Result<(), String> {
    let rows = check(kind, &rows).ok_or_else(|| format!("Choose one of: {}.", KINDS.join(", ")))??;
    if rows.is_empty() { return Err("Say what should be on it.".into()); }
    let heading = if title.trim().is_empty() { super::words(plan).get(&format!("def.{kind}")) } else { clip(&title, 100) };
    let page = plan.pages.iter_mut().find(|p| p.slug == slug).ok_or_else(|| format!("Unknown page: {slug}"))?;
    if let Some(s) = page.sections.iter_mut().find(|s| s.kind == kind) { s.rows = rows; if !title.trim().is_empty() { s.title = heading; } return Ok(()); }
    if toys(page) >= MOST { return Err("This page has all the toys it can hold.".into()); }
    if !heading.is_empty() { validate_text(&heading, 100, "section heading")?; }
    let at = if kind == "ticker" { 0 } else { page.sections.len() };
    page.sections.insert(at, Section { title: heading, text: String::new(), image: None, video: None, images: vec![], kind: kind.into(), rows, styles: Default::default() });
    Ok(())
}
pub(super) fn is_toy(kind: &str) -> bool { KINDS.contains(&kind) }
fn toys(page: &Page) -> usize { page.sections.iter().filter(|s| is_toy(&s.kind)).count() }
/// Rows of plain names, as a tool or a person gives them: one string per item.
pub(super) fn rows_from(kind: &str, items: Vec<String>) -> Vec<Vec<String>> {
    match kind { "pet" => vec![items], "tune" => items.into_iter().take(1).map(|t| vec![t]).collect(), _ => items.into_iter().map(|t| vec![t]).collect() }
}

pub(super) fn check(kind: &str, rows: &[Vec<String>]) -> Option<Result<Vec<Vec<String>>, String>> {
    if !KINDS.contains(&kind) { return None; }
    let cell = |r: &Vec<String>, i: usize| r.get(i).map(|c| c.trim().to_string()).unwrap_or_default();
    let sticker = |said: &str| pick(&sticker_names(), said).map(str::to_string);
    let line = |text: String, max: usize| if text.is_empty() || text.chars().count() > max || text.contains(['\n', '\r', '\0']) { Err(format!("Write 1 to {max} characters on one line.")) } else { Ok(text) };
    let most = match kind { "pet" | "tune" => 1, "ticker" => 8, _ => 12 };
    if rows.len() > most { return Some(Err(format!("This holds up to {most}."))); }
    Some(rows.iter().map(|r| Ok(match kind {
        "ticker" => vec![line(cell(r, 0), 120)?],
        "badges" => vec![line(cell(r, 0), 40)?, sticker(&cell(r, 1)).unwrap_or_default()],
        "stickers" => vec![sticker(&cell(r, 0)).ok_or_else(|| format!("Choose a sticker: {}.", sticker_names().join(", ")))?],
        "pet" => { let name = cell(r, 0); vec![if name.is_empty() { name } else { line(name, 40)? }, sticker(&cell(r, 1)).unwrap_or_else(|| "cat".into())] }
        _ => vec![pick(&TUNES, &cell(r, 0)).ok_or_else(|| format!("Choose a tune: {}.", TUNES.join(", ")))?.to_string()],
    })).collect())
}

fn sticker(id: &str) -> String {
    let s = &art()[id];
    match s["svg"].as_str() { Some(svg) => format!("<span class=\"sticker\" data-move=\"{}\">{svg}</span>", s["move"].as_str().unwrap_or("bob")), None => String::new() }
}
/// The part of a toy after its heading and words, from rows that pass the checks.
pub(super) fn html(section: &Section, w: Words) -> Option<String> {
    let rows = check(&section.kind, &section.rows)?.ok().filter(|r| !r.is_empty())?;
    Some(match section.kind.as_str() {
        "ticker" => {
            let said = rows.iter().map(|r| escape(&r[0])).collect::<Vec<_>>().join(" ★ ");
            format!("<div class=\"ticker\"><span>{said} ★</span><span aria-hidden=\"true\">{said} ★</span><span aria-hidden=\"true\">{said} ★</span></div>")
        }
        "badges" => format!("<ul class=\"badges\">{}</ul>", rows.iter().enumerate().map(|(i, r)| format!("<li class=\"badge\">{}<b>{}</b></li>", sticker(if r[1].is_empty() { ["globe", "computer", "star", "mailbox", "eye", "bolt"][i % 6] } else { &r[1] }), escape(&r[0]))).collect::<String>()),
        "stickers" => format!("<div class=\"sticker-wall\" role=\"img\" aria-label=\"{}\">{}</div>", escape(&rows.iter().map(|r| w.get(&format!("sticker.{}", r[0]))).collect::<Vec<_>>().join(", ")), rows.iter().map(|r| sticker(&r[0])).collect::<String>()),
        "pet" => {
            let name = if rows[0][0].is_empty() { w.get(&format!("sticker.{}", rows[0][1])) } else { rows[0][0].clone() };
            let acts: String = ["eat", "play", "sleep"].iter().map(|a| format!("<button type=\"button\" data-act=\"{a}\" data-says=\"{}\">{}</button>", escape(&w.f(&format!("pet.{a}.says"), &[("name", &name)])), escape(&w.get(&format!("pet.{a}"))))).collect();
            format!("<div class=\"pet\">{}<p class=\"pet-name\">{}</p><p class=\"pet-says\" aria-live=\"polite\"></p><div class=\"pet-acts\">{acts}</div></div>", sticker(&rows[0][1]), escape(&name))
        }
        _ => format!("<div class=\"tune\"><button type=\"button\" class=\"tune-play\" aria-pressed=\"false\" data-tune=\"{}\">{}</button><span class=\"tune-bars\" aria-hidden=\"true\">{}</span><span class=\"tune-name\">{}</span></div>", rows[0][0], escape(&w.get("tune.play")), "<i></i>".repeat(9), escape(&w.get(&format!("tune.{}", rows[0][0])))),
    })
}

fn token<'a>(styles: &'a design::Styles, key: &str) -> Option<&'a str> { styles.get(key).and_then(Value::as_str).filter(|v| *v != "none") }
pub(super) fn has_world(styles: &design::Styles) -> bool { token(styles, "page.world").is_some() }
pub(super) fn attributes(styles: &design::Styles) -> String {
    [("page.world", "world"), ("page.effect", "fx"), ("page.trail", "trail"), ("page.divider", "divider"), ("page.pattern", "pattern"), ("heading.effect", "heading")].iter()
        .filter_map(|(key, name)| token(styles, key).map(|v| format!(" data-{name}=\"{v}\""))).collect()
}
/// The stickers beside the heading: the set's own five, begun somewhere else on every site.
pub(super) fn stickers_html(styles: &design::Styles, seed: usize) -> String {
    let Some(ids) = token(styles, "hero.stickers").and_then(|s| worlds()["stickers"][s].as_array()) else { return String::new() };
    format!("<div class=\"stickers\" aria-hidden=\"true\">{}</div>", (0..ids.len()).filter_map(|i| ids[(i + seed) % ids.len()].as_str()).map(sticker).collect::<String>())
}
pub(super) fn rule_html(styles: &design::Styles) -> &'static str { if token(styles, "page.divider").is_some() { "<div class=\"rule\" aria-hidden=\"true\"></div>" } else { "" } }
pub(super) fn effect_html(styles: &design::Styles) -> String {
    let Some(fx) = token(styles, "page.effect").map(|v| &worlds()["effects"][v]).filter(|v| v.is_object()) else { return String::new() };
    let mode = fx["mode"].as_str().unwrap_or("fall");
    let one = |n: u64| match fx["art"].as_str() {
        Some(id) => art()[id]["svg"].as_str().unwrap_or("").to_string(),
        None if mode == "code" => (0..26u64).map(|k| ["0", "1", "ア", "カ", "7", "ミ", "ネ", "#", "Z", "ワ", "+", "3"][((n * 7 + k * k * 5 + n * k) % 12) as usize]).collect::<Vec<_>>().join("\n"),
        None => fx["text"].as_str().unwrap_or("").to_string(),
    };
    format!("<div class=\"fx\" data-mode=\"{mode}\" aria-hidden=\"true\">{}</div>", (0..fx["count"].as_u64().unwrap_or(12)).map(|n| format!("<i>{}</i>", one(n))).collect::<String>())
}
/// Whether a page's HTML needs the toys' script.
pub(super) fn needs_script(html: &str) -> bool { html.contains(" data-trail=\"") || html.contains("class=\"pet\"") || html.contains("class=\"tune\"") }
pub(super) fn plan_needs_script(plan: &SitePlan) -> bool {
    plan.pages.iter().any(|p| token(&design::merged(&plan.design.styles, &p.styles), "page.trail").is_some() || p.sections.iter().any(|s| matches!(s.kind.as_str(), "pet" | "tune")))
}
/// {"plan":…,"look":…} → the plan in that look. Nothing is saved (a new site is dressed before its words are written).
pub(super) fn dress(input: &str) -> Result<Value, String> {
    if input.len() > 200_000 { return Err("This site is too large.".into()); }
    let request: Value = serde_json::from_str(input).map_err(|e| e.to_string())?;
    let mut plan: SitePlan = serde_json::from_value(request["plan"].clone()).map_err(|e| format!("Invalid site: {e}"))?;
    let look: Look = serde_json::from_value(request["look"].clone()).map_err(|e| format!("Invalid look: {e}"))?;
    apply(&mut plan, look)?;
    super::validate(&plan)?;
    Ok(json!({"ok":true,"plan":super::plan_to_json(&plan)}))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn site() -> SitePlan {
        serde_json::from_value(json!({"schema":"pocketweb.site.v2","title":"Mira","tagline":"Hello","theme":"mint","design":{"layout":"brochure","styles":{"card.radius":4,"page.color":"#123456"}},"pages":[
            {"slug":"home","title":"Home","heading":"Mira's page","intro":"Welcome.","styles":{"page.pattern":"dots"},"sections":[{"title":"One","text":"First.","styles":{"card.background":"#ffffff","section.span":"full"}},{"title":"Two","text":"Second."}]},
            {"slug":"about","title":"About","heading":"About","intro":"Me.","sections":[{"title":"Three","text":"Third."}]}]})).unwrap()
    }
    fn look(v: Value) -> Look { serde_json::from_value(v).unwrap() }
    #[test]
    fn every_world_in_every_mix_is_a_valid_page_with_its_own_rules_and_the_owners_words() {
        let css = include_str!("retro-published.css");
        for w in worlds()["worlds"].as_array().unwrap() {
            let id = w["id"].as_str().unwrap();
            assert!(css.contains(&format!("[data-world={id}] .feature{{")), "{id}: no rules of its own");
            let mut seen = std::collections::HashSet::new();
            for seed in 0..12u64 {
                let mut plan = site();
                apply(&mut plan, look(json!({"world":id,"seed":seed}))).unwrap();
                super::super::validate(&plan).unwrap();
                for page in &plan.pages {
                    let html = super::super::render(&plan, page);
                    super::super::a11y_tests::assert_accessible(id, &html);
                    assert!(html.contains(&format!("data-world=\"{id}\"")) && html.contains("data-layout=\"world\"") && !html.contains(" style="));
                    assert!(page.sections.iter().all(|s| html.contains(&s.text)));
                }
                assert!(plan.design.styles.get("card.radius").is_none() && plan.pages[0].styles.is_empty());
                assert_eq!(plan.pages[0].sections[0].styles.keys().collect::<Vec<_>>(), ["section.span"]);
                seen.insert(super::super::plan_to_json(&plan)["design"].to_string() + &plan.theme);
            }
            assert!(seen.len() >= 2, "{id}: always the same");
        }
    }
    #[test]
    fn every_choice_offered_is_drawn() {
        let css = include_str!("retro-published.css");
        for v in design::allowed("heading.effect") { assert!(v == "none" || css.contains(&format!("[data-heading={v}] ")), "heading {v}"); }
        for v in design::allowed("page.divider") { assert!(v == "none" || css.contains(&format!("[data-divider={v}] .rule")), "divider {v}"); }
        for v in design::allowed("page.effect") { let mode = worlds()["effects"][v]["mode"].as_str().unwrap_or(""); assert!(v == "none" || css.contains(&format!(".fx[data-mode={mode}] i")), "effect {v}"); }
        for (id, s) in art().as_object().unwrap() { assert!(css.contains(&format!(".sticker[data-move={}]", s["move"].as_str().unwrap())), "{id}"); for lang in ["en", "de"] { assert_ne!(Words::of(lang).get(&format!("sticker.{id}")), format!("sticker.{id}"), "{lang} {id}"); } }
        for v in design::allowed("hero.stickers") { assert!(v == "none" || worlds()["stickers"][v].is_array()); }
        for v in design::allowed("page.world") { assert!(v == "none" || world(v).is_some()); }
        assert!(TUNES.iter().all(|t| include_str!("retro.js").contains(&format!("{t}:["))));
    }
    #[test]
    fn a_look_takes_loose_names_adds_toys_once_and_refuses_what_changes_nothing() {
        let mut plan = site();
        apply(&mut plan, look(json!({"effect":"falling snow","heading":"Fire","ticker":"Hi <b>there</b>","badges":["Made at 3 am"],"pet":"Biscuit the cat","tune":"spooky"}))).unwrap();
        assert_eq!((plan.design.styles["page.effect"].as_str(), plan.design.styles["heading.effect"].as_str()), (Some("snow"), Some("fire")));
        assert_eq!(plan.theme, "mint");
        let kinds: Vec<&str> = plan.pages[0].sections.iter().map(|s| s.kind.as_str()).collect();
        assert_eq!((kinds[0], &kinds[3..]), ("ticker", &["badges", "pet", "tune"][..]));
        assert_eq!(plan.pages[0].sections[4].rows, [["Biscuit", "cat"]]);
        apply(&mut plan, look(json!({"pet":"Rex, dog"}))).unwrap();
        assert_eq!(plan.pages[0].sections.iter().filter(|s| s.kind == "pet").count(), 1);
        let html = super::super::render(&plan, &plan.pages[0]);
        assert!(html.contains("Rex") && !html.contains("<b>there") && html.contains("<script src=\"/retro.js\" defer></script>"));
        assert!(apply(&mut plan, look(json!({"world":"keep","effect":"lasers"}))).is_err());
        assert!(apply(&mut plan, look(json!({"world":"corporate"}))).unwrap_err().contains("homepage"));
        apply(&mut plan, look(json!({"world":"scene"}))).unwrap();
        apply(&mut plan, look(json!({"world":"none"}))).unwrap();
        assert!(!has_world(&plan.design.styles) && !presets::retro(&plan.theme));
        assert_eq!(plan.design.layout.as_deref(), Some("brochure"));
    }
    #[test]
    fn page_copy_keeps_the_colours_of_a_world_and_the_running_text() {
        let plan = dress(&json!({"plan":super::super::plan_to_json(&site()),"look":{"world":"homepage","ticker":"Hello there","pet":"Biscuit, cat"}}).to_string()).unwrap()["plan"].clone();
        let last = plan["pages"][0]["sections"].as_array().unwrap().len();
        let copy = json!({"site_title":"Biscuit","intro":"Hi!","background":"#ffffff","s1_title":"News","s1_text":"News news", format!("s{last}_title"):"Feed Biscuit"});
        let filled = crate::presets::fill(&json!({"plan":plan,"page":"home","copy":copy}).to_string()).unwrap();
        let home = &filled["plan"]["pages"][0]["sections"];
        assert_eq!((home[0]["title"].as_str(), home[0]["text"].as_str()), (Some(""), Some("")));
        assert_eq!(home[last - 1]["title"], "Feed Biscuit");
        assert!(filled["plan"]["design"]["styles"].get("page.background").is_none());
        assert!(!filled["missing"].as_array().unwrap().iter().any(|m| m == &json!(format!("s{last}_text"))));
    }
}
