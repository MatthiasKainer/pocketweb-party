# Edit tools and design tokens

The Android model edits a staged site through bounded JSON calls, never through raw HTML, CSS, JS or whole-site replacement. Rust owns slug creation, navigation, validation, rendering and history.

## Transaction

- `tools_preview` accepts a JSON array of 1–24 tool objects, applies them to a copy of the saved site, and returns `{ok, changed, plan}`. It does not write the site or history.
- `tools_commit` replays the same validated array and writes one undo entry, only if the result differs.
- Invalid calls fail the transaction without saving any of its staged changes.
- A page is first created with `{"tool":"add_page","name":"Blog"}`. The app uses the returned page slug to request content for the page in a separate short model response. Standard text and section tools fill the page. A named page can be created with deterministic starter content if AI is unavailable.

Supported tools are exposed by `edit_registry`, generated from the same Rust declaration that deserializes commands. Android checks its model-facing capability catalog against this registry before editing.

Example:

```json
[
  {"tool":"add_page","name":"Blog"},
  {"tool":"set_text","target":"blog:heading","value":"Notes and ideas"},
  {"tool":"set_text","target":"blog:intro","value":"Updates from the open web."},
  {"tool":"add_section","page":"blog","title":"First post","text":"Start writing."},
  {"tool":"set_design","scope":"page:blog","token":"page.background","value":"#000000"},
  {"tool":"set_design","scope":"section:blog:0","token":"card.radius","value":0}
]
```

## Styling

`src/design-registry.json` is the canonical token list, types, allowed scopes and renderer selectors. The Rust `design_registry` action supplies it to the Android model. Tokens inherit from site to page to section; component roles (heading, text, navigation, links, button, card, media, footer) are addressed by keys. Section-specific overrides are stored with their section, so moving a section preserves styling. Null removes an override. Colors use six-digit hex; numeric values are bounded. Enum values are mapped to fixed CSS declarations. No arbitrary CSS is accepted.

To extend the registry, edit the JSON, extend the value mappers if a new type is introduced, and run `node mobile-core/generate-design.cjs`. CI checks that both renderers' generated assets match.

The renderer is still template-based: these tokens cover its existing components, not arbitrary new HTML widgets. Initial site creation uses the shared `src/site-presets.json` catalog: 30 content-specific structures with distinct homepage slots × 10 visual layout families (300 combinations), plus 24 color palettes including the four original palettes. Rust selects a starter (with optional explicit archetype, layout and theme); the Android and macOS model fills it with original copy. The `starter` action is read-only. The Android home screen exposes the three independent selectors and supports automatic choices. Run `node mobile-core/generate-presets.cjs` after catalog changes. Named themes remain defaults and do not clear explicit design overrides. The Android editing loop uses the transaction API; other native clients can use the same Rust actions but are not yet migrated to the Android model loop.

## Content entries

Content pages have a parent navigation page and a content_type. The content_create action accepts {collection, parent?, content_type, title, intro, sections:[{title,text}]}.
It creates or resolves the collection page, adds a collection section if needed, allocates a unique child slug and fills that page using the existing text/section tools. The whole operation is one undoable change. Children are listed six at a time in the editor and on static published pagination routes; they do not consume the six navigation-page slots. Up to 200 content pages are supported. Existing inline articles are preserved rather than silently converted.

The editor's content.js catalog supplies 30 internal interview checklists. A conversational UI collects the full brief, uses short AI questions to adapt the interview (with local questions as fallback), and lets the user ask for the article whenever ready. Android ContentWriter sends the full conversation to the model as a prose-writing task, accepts Markdown/plain text rather than requiring JSON, and converts the finished article to readable prose sections. If writing fails, the conversation is preserved and nothing is saved. The content_preview action validates the new entry without writing it, then content_create commits it as one undoable change. Article generation is currently implemented on Android only.

## Palette and preview

set_theme changes defaults only, preserving explicit color overrides. set_palette accepts a site or page scope, a required background hex color and optional foreground, accent, card and secondary colors. Missing roles are derived as a readable tonal palette. Explicitly scoped tokens continue to inherit normally. replace_text targets one text field, including the global site:title header, and replaces one unambiguous substring (including placeholder brackets).

The native preview serves the published HTML without legacy editor links. Published design values are written into a per-page external stylesheet at /pages/<slug>.css, including scoped section rules. HTML uses fixed token and section identifiers, not inline CSS. Both the common stylesheet and the page stylesheet are signed with the website. Publishing regenerates existing drafts with the current renderer without adding an undo checkpoint. This works under strict CSP, including older relay deployments; published JavaScript remains disabled. Manual editor saves use the validated save action instead of initial generation repair.

The loading preview starts from the saved plan and accepts validated staged plans from the active native request only. It never writes those plans to disk. The palette adapter normalizes historic soft to secondary and recognizes named and short-hex colors; the Rust tool also accepts the soft alias. Explicit black/gray requests use neutral black and gray instead of the blue night preset.

Android's Nano prompts and Gemini Cloud system instructions share a short PocketWeb product context, also used by the macOS cloud planner. It describes the local-first website builder and phone-hosted publishing model, without changing task-specific JSON or prose output formats.

Numeric design tool values are normalized only when they have a valid numeric representation, including numeric strings and the expected unit. For radius tokens, none/sharp/square map to zero. The normal bounded validator still runs. Android handles unambiguous square-corner requests directly using card, media and button radius tokens. The published Explore page shares the site's navigation and home palette, and preserves responsive horizontal padding.

## Android initial creation

The `starter` action constructs the entire valid site structure, including all mandatory text defaults and collection identities. Android then asks the model for short, flat copy fields for one page at a time. `starter_fill` accepts {plan, page, copy}, merges only bounded text and supported explicit appearance fields, validates the result and returns a staged plan and missing text keys. It does not write site files or history. Invalid or absent text retains the starter value; a bounded retry asks only for missing intro and section bodies. The editor previews the staged pages; one strict `save` commits the final plan. If some writing calls fail, the draft remains usable and a single notice identifies pages retaining starter text. Navigation slugs, template layout and selected theme remain fixed. Additional structural changes can be made through the existing edit tools. The macOS initial generation path is unchanged.

Automatic selection excludes the most recently created layout and theme when other matching choices exist. Android and macOS persist the last successful selection; manually selected templates and explicitly named layouts/themes in the prompt bypass this exclusion. Each archetype has its own homepage slots and a broader curated palette pool. Layout-specific published CSS lives in `src/layout-published.css` and the editor uses matching structure and scoped rules in `app.css`. New layouts no longer share the generic hero artwork or boilerplate section headings; only visual layouts have dedicated abstract art. Explicit scoped design tokens retain precedence over layout defaults, and article prose uses its own reading layout.


## Android iterative edit agent

The model sees snapshot-local capability IDs rather than Rust paths. Each reply is one tool and a boolean `done`. Resolve IDs, validate the cumulative transaction, and preview the accepted draft on the affected page. Rejections leave the draft unchanged and provide the rejected response, validation error and catalog for at most two repairs. Refresh the catalog after each accepted step. Eight agent steps and the existing overall timeout bound the transaction. Save once for one undo checkpoint. On exhausted repair, discard the uncommitted transaction, except the existing explicit named-page starter fallback, which preserves accepted content and fills missing fields. Direct offline edits and initial generation remain available.

## Agent capability coverage

- Navigation: ordered menu IDs distinct from page content, duplicate-label occurrence and stable identity across steps; `edit_menu_item` can rename and place first/last/before/after in one transaction without changing URLs or headings. The system Explore link stays fixed.
- Pages and entries: add, duplicate (without recursively copying child entries), remove, inspect any entry, move/reorder entries within or between existing collections. Home and collections with entries are protected. New articles still use Add content.
- Sections: add, remove, move or copy within/across pages by section IDs and symbolic placement; change section type; preserve styles and media.
- Content: set/replace text, inline bold/italic/links, complete text via read-only `inspect_page` when needed.
- Media: reuse/reorder/remove already-attached photos and videos by catalog IDs; importing new files still requires the user's picker.
- Appearance: all registered scoped design tokens, palette, named themes, global layout/default typography/spacing/radius/motion and scoped reset. No arbitrary HTML/CSS.

Every accepted mutation produces a validated preview of the affected page. Read-only inspection does not create an edit or history entry. The loop is bounded at ten accepted/read steps and two repairs per step; the existing overall timeout and one final commit remain. The CI registry parity test fails if a newly declared Rust tool is not described in the Android agent catalog (except the explicitly retained legacy index-based move_section alias). The macOS planner is not migrated by this change.


## Composable design, conversation and photo understanding

The shared design registry now includes independent per-page layout selection, safe generated background patterns, frames, hero composition/decoration, navigation link styling, additional font families, borders, shadows, text spacing, card media placement, full-width sections and gallery columns. `set_styles` applies 1–48 coordinated tokens to one site/page/section scope atomically. The same validated registry generates both renderers' CSS; arbitrary CSS and remote resources are not accepted. The initial template is a starting point, not a limit on subsequent styling.

Android retains a bounded local conversation and recent imported photo references, including the active page, and supplies current valid references to the edit agent. Undo/redo and manual edits leave the saved plan authoritative. `respond` provides a visible non-edit answer or unsupported capability explanation. `inspect_image` is read-only and sends a downsampled actual local bitmap to the on-device ML Kit Gemini Nano Prompt API; image support can fail on a particular device. No photos are sent to Gemini Cloud. Image generation remains unsupported.

`start_content` hands new article/entry requests to the existing writing conversation with source page and up to three explicitly referenced existing photos. The owner sees and can remove these sources. The writer inspects the actual local photos before drafting and attaches the existing media to the new independent entry with the validated content transaction. No existing page is overwritten; source files are never fabricated. On a photo-analysis failure the interview is preserved and no article is committed.
