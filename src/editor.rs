//! Safe, schema-validated editing plans from voice and on-device LLMs.
//! No arbitrary HTML, scripts, file paths, external resources or shell execution.
use crate::{crypto, Result};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::Path};

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EditPlan {
    pub schema: String,
    #[serde(default)]
    pub site_title: Option<String>,
    #[serde(default)]
    pub theme: Option<ThemePatch>,
    #[serde(default)]
    pub pages: Vec<PagePatch>,
}

/// Optional fields let users say "make the background blue" without restating the theme.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ThemePatch {
    #[serde(default)]
    pub background: Option<String>,
    #[serde(default)]
    pub foreground: Option<String>,
    #[serde(default)]
    pub accent: Option<String>,
    #[serde(default)]
    pub font: Option<String>,
}

/// Existing pages can be edited incrementally without overwriting earlier text.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PagePatch {
    pub slug: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub paragraphs: Option<Vec<String>>,
    #[serde(default)]
    pub append_paragraphs: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Theme {
    pub background: String,
    pub foreground: String,
    pub accent: String,
    pub font: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Page {
    pub slug: String,
    pub title: String,
    pub paragraphs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Draft {
    site_title: String,
    theme: Theme,
    pages: BTreeMap<String, Page>,
}

impl Default for Draft {
    fn default() -> Self {
        Self {
            site_title: "My PocketWeb".into(),
            theme: Theme {
                background: "#ffffff".into(),
                foreground: "#171717".into(),
                accent: "#0645ad".into(),
                font: "serif".into(),
            },
            pages: BTreeMap::new(),
        }
    }
}

/// Parse an untrusted AI result; return an error without touching files on any invalid input.
pub fn apply_bytes(root: &Path, raw: &[u8]) -> Result<usize> {
    if raw.len() > 64 * 1024 {
        return Err("editing plan exceeds 64 KiB".into());
    }
    let plan: EditPlan = serde_json::from_slice(raw)?;
    if plan.schema != "pocketweb.edit.v1" {
        return Err("unsupported editing plan schema".into());
    }
    let state = root.join("state");
    if !state.is_dir() || !root.join("site").is_dir() {
        return Err("run pocketweb init first".into());
    }
    let saved = state.join("draft.json");
    let mut draft: Draft = if saved.exists() {
        serde_json::from_slice(&fs::read(&saved)?)?
    } else {
        Draft::default()
    };

    if let Some(ref title) = plan.site_title {
        validate_text(title, 140)?;
        draft.site_title = title.clone();
    }
    if let Some(theme) = plan.theme {
        for color in [&theme.background, &theme.foreground, &theme.accent]
            .into_iter()
            .flatten()
        {
            if color.len() != 7
                || !color.starts_with('#')
                || !color.as_bytes()[1..].iter().all(|b| b.is_ascii_hexdigit())
            {
                return Err("CSS colors must be six-digit hex strings (#RRGGBB)".into());
            }
        }
        if let Some(font) = &theme.font {
            if !matches!(font.as_str(), "serif" | "sans" | "mono") {
                return Err("font must be serif, sans or mono".into());
            }
        }
        if let Some(value) = theme.background {
            draft.theme.background = value;
        }
        if let Some(value) = theme.foreground {
            draft.theme.foreground = value;
        }
        if let Some(value) = theme.accent {
            draft.theme.accent = value;
        }
        if let Some(value) = theme.font {
            draft.theme.font = value;
        }
    }

    if plan.pages.len() > 20 {
        return Err("limit: 20 page changes per edit".into());
    }
    for change in plan.pages {
        let slug = &change.slug;
        if slug.len() > 48
            || slug.is_empty()
            || !slug
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            || matches!(slug.as_str(), "index" | "search" | "wander" | "assets")
        {
            return Err("slug must be lowercase a-z, 0-9 or hyphen (max 48 chars)".into());
        }
        let previous = draft.pages.get(slug).cloned();
        let title = match change.title {
            Some(value) => value,
            None => previous
                .as_ref()
                .map(|p| p.title.clone())
                .ok_or("new pages require a title")?,
        };
        validate_text(&title, 140)?;
        let mut paragraphs = match change.paragraphs {
            Some(paragraphs) => paragraphs,
            None => previous.map(|p| p.paragraphs).unwrap_or_default(),
        };
        paragraphs.extend(change.append_paragraphs);
        if paragraphs.len() > 20 {
            return Err("limit: 20 paragraphs per page".into());
        }
        for paragraph in &paragraphs {
            validate_text(paragraph, 3000)?;
        }
        draft.pages.insert(
            slug.clone(),
            Page {
                slug: slug.clone(),
                title,
                paragraphs,
            },
        );
    }
    if draft.pages.len() > 50 {
        return Err("limit: 50 pages total".into());
    }

    let site = root.join("site");
    let pages = site.join("pages");
    fs::create_dir_all(&pages)?;
    // Generated HTML escapes all model text; even a prompt-injected script remains inert text.
    let nav = format!(
        "<nav><a href=\"/\">Home</a> · <a href=\"/search/\">Search</a> · <a href=\"/wander/\">Wander</a></nav>"
    );
    for page in draft.pages.values() {
        let content = format!(
            "{}<h1>{}</h1>{}",
            nav,
            escape_html(&page.title),
            page.paragraphs
                .iter()
                .map(|p| format!("<p>{}</p>", escape_html(p)))
                .collect::<String>()
        );
        fs::write(
            pages.join(format!("{}.html", page.slug)),
            layout(&page.title, &content),
        )?;
    }
    let mut home = format!(
        "{nav}<h1>{}</h1><p>A personal website, published from my own device.</p>",
        escape_html(&draft.site_title)
    );
    if !draft.pages.is_empty() {
        home.push_str("<h2>Pages</h2><ul>");
        for page in draft.pages.values() {
            home.push_str(&format!(
                "<li><a href=\"/pages/{}.html\">{}</a></li>",
                page.slug,
                escape_html(&page.title)
            ));
        }
        home.push_str("</ul>");
    }
    home.push_str("<p><a href=\"/feed.xml\">RSS</a></p>");
    fs::write(site.join("index.html"), layout(&draft.site_title, &home))?;

    let font = match draft.theme.font.as_str() {
        "mono" => "ui-monospace, monospace",
        "sans" => "system-ui, sans-serif",
        _ => "Georgia, serif",
    };
    let theme_css = format!(
        ":root {{ color-scheme: light; }} body {{ background:{}; color:{}; font-family:{}; }} a {{ color:{}; }}\n",
        draft.theme.background, draft.theme.foreground, font, draft.theme.accent
    );
    fs::write(site.join("user-theme.css"), theme_css)?;

    // Private draft state never appears in the published site's signed file map.
    let tmp = state.join(".draft-next");
    fs::write(&tmp, serde_json::to_vec_pretty(&draft)?)?;
    fs::rename(tmp, &saved)?;
    Ok(draft.pages.len())
}

fn validate_text(text: &str, max: usize) -> Result<()> {
    if text.is_empty() || text.chars().count() > max || text.contains('\0') {
        return Err(format!("text must have 1-{max} non-NUL characters").into());
    }
    Ok(())
}

fn escape_html(value: &str) -> String {
    value
        .chars()
        .map(|c| match c {
            '&' => "&amp;".to_owned(),
            '<' => "&lt;".to_owned(),
            '>' => "&gt;".to_owned(),
            '"' => "&quot;".to_owned(),
            '\'' => "&#39;".to_owned(),
            _ => c.to_string(),
        })
        .collect::<String>()
}

fn layout(title: &str, content: &str) -> String {
    format!(
        "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><title>{}</title><link rel=\"stylesheet\" href=\"/style.css\"><link rel=\"stylesheet\" href=\"/user-theme.css\"></head><body><main>{}</main></body></html>\n",
        escape_html(title), content
    )
}

pub fn apply_file(root: &Path, plan: &Path) -> Result<()> {
    let bytes = fs::read(plan)?;
    let count = apply_bytes(root, &bytes)?;
    println!("Draft updated ({count} pages). Review in preview; run publish only after approval.");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn html_text_is_escaped() {
        assert_eq!(
            escape_html("<script>alert('x')</script>"),
            "&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;"
        );
    }
    #[test]
    fn rejects_unsafe_payload() {
        let dir =
            std::env::temp_dir().join(format!("pocketweb-editor-test-{}", std::process::id()));
        fs::create_dir_all(dir.join("state")).unwrap();
        fs::create_dir_all(dir.join("site")).unwrap();
        let json = br#"{"schema":"pocketweb.edit.v1","pages":[{"slug":"../evil","title":"Oops","paragraphs":["x"]}]}"#;
        assert!(apply_bytes(&dir, json).is_err());
        let invalid = br##"{"schema":"pocketweb.edit.v1","theme":{"background":"url(http://evil)","foreground":"#000000","accent":"#ff0000","font":"serif"}}"##;
        assert!(apply_bytes(&dir, invalid).is_err());
        let _ = fs::remove_dir_all(dir);
    }
    #[test]
    fn voice_edits_can_append_and_change_only_one_color() {
        let dir = std::env::temp_dir().join(format!(
            "pocketweb-conversation-test-{}",
            std::process::id()
        ));
        fs::create_dir_all(dir.join("state")).unwrap();
        fs::create_dir_all(dir.join("site")).unwrap();
        apply_bytes(&dir, br#"{"schema":"pocketweb.edit.v1","site_title":"Garden","pages":[{"slug":"tomatoes","title":"Tomatoes","paragraphs":["First"]}]}"#).unwrap();
        apply_bytes(&dir, br##"{"schema":"pocketweb.edit.v1","theme":{"background":"#0000ff"},"pages":[{"slug":"tomatoes","append_paragraphs":["Second"]}]}"##).unwrap();
        let page = fs::read_to_string(dir.join("site/pages/tomatoes.html")).unwrap();
        assert!(page.contains("First"));
        assert!(page.contains("Second"));
        let css = fs::read_to_string(dir.join("site/user-theme.css")).unwrap();
        assert!(css.contains("background:#0000ff"));
        assert!(css.contains("color:#171717"));
        let _ = fs::remove_dir_all(dir);
    }
    #[test]
    fn ai_output_never_becomes_executable_script() {
        let dir =
            std::env::temp_dir().join(format!("pocketweb-editor-escape-{}", std::process::id()));
        fs::create_dir_all(dir.join("state")).unwrap();
        fs::create_dir_all(dir.join("site")).unwrap();
        let json = br#"{"schema":"pocketweb.edit.v1","site_title":"Test","pages":[{"slug":"welcome","title":"Welcome","paragraphs":["<script>alert(1)</script>"]}]}"#;
        apply_bytes(&dir, json).unwrap();
        let page = fs::read_to_string(dir.join("site/pages/welcome.html")).unwrap();
        assert!(page.contains("&lt;script&gt;"));
        assert!(!page.contains("<script>"));
        let _ = fs::remove_dir_all(dir);
    }
}
