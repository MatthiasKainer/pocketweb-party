//! The engine's own words on a published site (menu, forms, tables, dates, the Explore page, the pages it makes itself), in
//! the site's language: mobile-core/i18n/<lang>.json, one file per language with the same keys as en.json. A site in a
//! language with no file gets the English words, marked lang="en" (see `english` in lib.rs).
use serde_json::{Map, Value};
use std::sync::OnceLock;
// A third language is one more line here and one more file in mobile-core/i18n.
const FILES: [(&str, &str); 2] = [("en", include_str!("../i18n/en.json")), ("de", include_str!("../i18n/de.json"))];
fn all() -> &'static Vec<(&'static str, Map<String, Value>)> {
    static ALL: OnceLock<Vec<(&'static str, Map<String, Value>)>> = OnceLock::new();
    ALL.get_or_init(|| FILES.iter().map(|(lang, json)| (*lang, serde_json::from_str::<Map<String, Value>>(json).expect("bundled engine words"))).collect())
}
#[derive(Clone, Copy)]
pub(crate) struct Words { pub(crate) lang: &'static str, map: &'static Map<String, Value> }
impl Words {
    // The words for a language tag ("de-AT" gets German); English when there is no file for it.
    pub(crate) fn of(tag: &str) -> Words {
        let base = tag.split(['-', '_']).next().unwrap_or("").to_ascii_lowercase();
        let found = all().iter().find(|(l, _)| *l == base).unwrap_or(&all()[0]);
        Words { lang: found.0, map: &found.1 }
    }
    pub(crate) fn get(&self, key: &str) -> String {
        self.map.get(key).or_else(|| all()[0].1.get(key)).and_then(Value::as_str).unwrap_or(key).to_string()
    }
    // "{name}" in the words replaced by each value (the values as they are: escape them where they go into HTML).
    pub(crate) fn f(&self, key: &str, vars: &[(&str, &str)]) -> String {
        vars.iter().fold(self.get(key), |s, (k, v)| s.replace(&format!("{{{k}}}"), v))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn placeholders(s: &str) -> Vec<String> { let mut v: Vec<String> = s.split('{').skip(1).filter_map(|p| p.split_once('}').map(|(k, _)| k.to_string())).collect(); v.sort(); v }
    #[test]
    fn every_language_has_every_key_with_the_same_placeholders() {
        let en = &all()[0].1;
        for (lang, map) in all() {
            for (k, v) in en { let w = map.get(k).and_then(Value::as_str).unwrap_or_else(|| panic!("{lang}: {k} missing")); assert_eq!(placeholders(w), placeholders(v.as_str().unwrap()), "{lang}: {k}"); }
            for k in map.keys() { assert!(en.contains_key(k), "{lang}: {k} is not in en.json"); }
        }
    }
    #[test]
    fn a_regional_tag_gets_its_language_and_an_unknown_one_english() {
        assert_eq!(Words::of("de-AT").lang, "de");
        assert_eq!(Words::of("fr").lang, "en");
        assert_eq!(Words::of("de").f("btn.call", &[("value", "0171")]), "0171 anrufen");
        assert_eq!(Words::of("de").f("nope", &[]), "nope");
    }
}
