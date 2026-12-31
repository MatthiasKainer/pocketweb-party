# PocketWeb visual editor — experimental feature branch

This branch adds a **native, no-JavaScript visual editor** to the Android foreground app.

## User interaction

The phone still has one screen: website preview, prompt and Build/Update. The **+** button opens an insertion menu. Tap headings/paragraphs in the preview to edit their text. Each section gains an **Edit section** control inside the local WebView preview. That menu supports adding/removing sections, moving sections up/down, attaching/replacing photos or videos, and removing media.

**Images:** Android's `ACTION_OPEN_DOCUMENT` picker accepts images; the app decodes them and writes a resized JPEG in private `site/media` storage (longest edge limited to 2000 pixels; 12 MB limit).

**Videos:** The same system picker accepts videos, but the current importer **requires MP4**. Copied videos are capped at **80 MB** and receive a unique local file name. HTML5 `<video controls preload="metadata" playsinline>` plays them with no JavaScript. The local HTTP preview includes byte-range (206) handling so seeking can work.

**Security/privacy:** The app can read only the photo/video files explicitly chosen through Android's document picker. It writes media to PocketWeb's private app storage. No files are uploaded by this feature. Rust validates relative media paths and page changes, escapes authored text, and signs media files in its manifest. Editing links and menus are injected **only into the localhost preview** by `VisualHtml`; they are not stored in published HTML.

**Known limits:** No photo gallery, video transcoder, codec detection, video poster generator or content-addressed peer replication. A file can be a valid MP4 container yet contain a codec Android cannot decode. Video imports increase backup/storage requirements, and mobile hosting has bandwidth and battery limits. Section ordering uses a native action menu (up/down), **not touch drag-and-drop**. This is an experimental source implementation, not a validated installable APK.

## Cost control

The feature is isolated on `feature/visual-editor`; Android automatic CI runs only on `ci/android-apk-poc`. There are no per-file GitHub pushes. After code review and when GitHub Actions is available, port/rebase this branch to the existing APK test branch in **one consolidated change**, then run its single ARM64 build.

## Checks added

Rust tests: reject media path traversal, add/reorder sections, link local MP4, and verify the HTML5 media element. Before shipping, run Rust native tests and Android compile; validate media browsing, preview links, JPEG conversions, MP4 seeking, signing and device lifecycle on a Pixel 9.
