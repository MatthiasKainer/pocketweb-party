//! The starter sites the phone offers without a model (android/app/src/main/assets/ui/kits.js): each one must build, pass the engine's own checks and the accessibility checks.
use super::*;
use super::a11y_tests::assert_accessible;
fn kits_in(js: &str) -> Vec<Value> {
    let start = js.find("g.PocketKits=").unwrap() + "g.PocketKits=".len();
    serde_json::Deserializer::from_str(&js[start..]).into_iter::<Value>().next().unwrap().unwrap().as_array().unwrap().clone()
}
// The same plan the phone makes: the person's name is the title and the home heading.
fn plan_of(kit: &Value, name: &str) -> Value {
    let mut pages = kit["pages"].clone();
    pages[0]["heading"] = json!(name);
    json!({"schema":SCHEMA,"title":name,"tagline":kit["tagline"],"theme":kit["theme"],"design":{"layout":kit["layout"]},"pages":pages})
}
fn shape(kit: &Value) -> String {
    kit["pages"].as_array().unwrap().iter().map(|p| format!("{}:{}", p["slug"].as_str().unwrap(), p["sections"].as_array().unwrap().iter().map(|s| s["kind"].as_str().unwrap()).collect::<Vec<_>>().join("+"))).collect::<Vec<_>>().join(" ")
}
fn temporary() -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("pocketweb-kit-test-{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
    fs::create_dir_all(path.join("site/media")).unwrap();
    path
}
#[test]
fn every_kit_builds_a_valid_accessible_site_with_the_pages_and_sections_it_promises() {
    let expected = [
        ("influencer", "home:links+collection about:text"),
        ("musician", "home:text+links gigs:dates photos:text book:text+callback"),
        ("restaurant", "home:text+hours+buttons menu:prices reserve:callback"),
        ("salon", "home:text+hours+buttons prices:prices book:callback"),
        ("trade", "home:buttons+text+hours prices:prices visit:callback"),
        ("artist", "home:text gallery:text about:text commissions:prices+callback"),
        ("photographer", "home:text portfolio:text packages:prices clients:quotes contact:callback"),
        ("freelancer", "home:text+buttons services:text+text+text clients:quotes questions:questions contact:callback"),
        ("tutor", "home:text subjects:prices timetable:timetable parents:quotes contact:callback"),
        ("fitness", "home:text+buttons classes:timetable prices:prices questions:questions"),
        ("event", "home:dates+text schedule:timeline questions:questions rsvp:callback"),
        ("club", "home:text+timetable dates:dates join:text+callback contact:buttons"),
        ("cv", "home:text+links experience:timeline+timeline skills:text contact:buttons"),
        ("personal", "home:text posts:collection photos:text about:text"),
        ("maker", "home:text products:prices order:text+callback find:dates+hours"),
        ("podcast", "home:links+collection about:text contact:buttons"),
        ("holiday", "home:text+text photos:text prices:prices questions:questions enquiry:callback"),
    ];
    // English first, then each other language: the same kits with the same pages and sections, only the words differ.
    for (lang, js) in ["en", "de"].into_iter().zip(kit_rows::KIT_FILES) {
    let all = kits_in(js);
    assert_eq!(all.len(), expected.len());
    let examples: &[&str] = if lang == "en" { &["yourname", "yourshow", "+00 000", "example.com", "Your first", "replace them", "Write ", "Replace ", "€00", "Tap a link", "What things cost", "Venue name"] }
        else { &["deinname", "deinesendung", "+00 000", "example.com", "Dein erst", "Ersetz ", "Schreib ", "00 €", "Tipp auf", "Name des Ortes", "Beispiel"] };
    for (kit, (id, want)) in all.iter().zip(expected) {
        assert_eq!(kit["id"], id);
        assert_eq!(shape(kit), want, "{id}");
        assert!(presets::palette(kit["theme"].as_str().unwrap()).is_some() && presets::valid_layout(kit["layout"].as_str().unwrap()), "{id}: preset");
        let mut plan = plan_of(kit, "Maria Example");
        if lang != "en" { plan["lang"] = json!(lang); }
        // Built as a saved plan and as a generated one: the same site, nothing dropped by the repair.
        let (saved, generated) = (temporary(), temporary());
        run(saved.to_str().unwrap(), "save", &plan.to_string()).unwrap_or_else(|e| panic!("{id}: {e}"));
        run(generated.to_str().unwrap(), "generate", &plan.to_string()).unwrap_or_else(|e| panic!("{id}: {e}"));
        let (a, b): (Value, Value) = (serde_json::from_slice(&fs::read(saved.join("last-plan.json")).unwrap()).unwrap(), serde_json::from_slice(&fs::read(generated.join("last-plan.json")).unwrap()).unwrap());
        assert_eq!(a, b, "{id}: repair changed the plan");
        let parsed: SitePlan = serde_json::from_value(plan.clone()).unwrap();
        validate(&parsed).unwrap_or_else(|e| panic!("{id}: {e}"));
        let home = fs::read_to_string(saved.join("site/index.html")).unwrap();
        assert!(home.contains("Maria Example") && !home.contains("<script"), "{id}");
        for page in &parsed.pages {
            let html = fs::read_to_string(saved.join(if page.slug == "home" { "site/index.html".to_string() } else { format!("site/pages/{}.html", page.slug) })).unwrap();
            assert_accessible(&format!("{id}/{}", page.slug), &html);
            // Every row passes the checks; untouched, nothing the kit wrote for the owner reaches a visitor.
            for (n, s) in page.sections.iter().enumerate() { assert_eq!(check_rows(&s.kind, &s.rows).map(|r| r.len()), Ok(s.rows.len()), "{id}/{}: section {n}", page.slug); }
            for stock in examples { assert!(!html.contains(stock), "{lang} {id}/{}: {stock}", page.slug); }
        }
        for root in [saved, generated] { fs::remove_dir_all(root).unwrap(); }
    }
    }
}
#[test]
fn an_example_price_stays_an_example_in_another_currency() {
    let s = |rows: &[[&str; 3]]| Section { kind: "prices".into(), rows: rows.iter().map(|r| r.iter().map(|c| c.to_string()).collect()).collect(), ..serde_json::from_value(json!({"title":"Prices","text":""})).unwrap() };
    assert!(kit_rows::live_rows(&s(&[["Your first job", "from", "£00"], ["Your first job", "from", "CHF 00"], ["Dein erster Auftrag", "ab", "00\u{a0}£"]])).is_empty());
    assert_eq!(kit_rows::live_rows(&s(&[["Call-out", "from", "£60"], ["Your first job", "from", "£00"]])).len(), 1);
}
