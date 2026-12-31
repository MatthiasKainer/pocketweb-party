# PocketWeb experimental: robust edits, design tokens and discovery

## Why updates used to fail

Gemini often returned complete `pocketweb.site.v2` JSON instead of the requested `pocketweb.patch.v1` structure. Android rejected these valid-looking responses with "AI returned the wrong format". The UI now detects complete plans or minimal patches, and sends updates through Rust's `reconcile` action.

- Patch updates alter only explicitly listed fields.
- Full-plan fallback merges by page slug without deleting unrelated existing pages.
- Both flows preserve existing attached photos/videos when AI only rewrites text.
- Rust validates schema, slugs, media paths, size limits and design settings.
- No-op changes return an error instead of a misleading success.
- The provider, prompt, and AI result are not written to application logs.

This is **format recovery**, not a guarantee that Gemini will always follow the user request. A failed JSON parse or genuinely missing pages still gets a meaningful error.

## Design tokens

Personalize design in the overflow menu without learning CSS: editable background, foreground and accent hex colors; serif/sans/mono typography; grid/stack layouts; sharp/soft/round corners and compact/normal/airy spacing. The Rust engine serializes the validated choices as CSS, preserves them across AI edits, and signs the resulting stylesheet.

Example structured token object:

```json
{"design":{"accent":"#365d4c","font":"sans","layout":"stack","radius":"soft","spacing":"airy"}}
```

## Discovery: reintroduce the open web

Use **Discover the web** to open a local, human-curated landing page with IndieWeb, Wiby, Marginalia and Wander. Use **Add a website link** to save more HTTPS websites locally. The HTML opens each original site in the user's chosen browser, rather than proxying content through PocketWeb. Your own generated site also links to discovery; bookmarks are included in the local `wander/peers.txt`.

There is **no central tracking/feed, crawler or automatic scanning**. The existing Cloudflare D1 registry in `registry/` is a separate, undeployed building block for voluntary registration. This branch does not expose the phone publicly, verify external publishers, or connect to that registry.

## Deployment and testing

Changes are committed on a feature branch, with no automatic Android CI, then can be fast-forwarded to `ci/android-apk-poc` in a single update for one ARM64 APK build. Unit tests exercise full-plan update reconciliation and offline bookmark creation. A successful APK build does not prove Gemini quality or device connectivity. Avoid uploading identifiable personal information as test data.
