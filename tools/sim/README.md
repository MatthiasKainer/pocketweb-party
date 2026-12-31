# PocketWeb simulator

Use the real PocketWeb app UI on a machine with a shell, and see what a visitor sees. It is for testers, human or AI.
The UI files in `android/app/src/main/assets/ui/` are served unmodified, in a phone-sized Chromium viewport. Every
native method `MainActivity.kt` handles is either forwarded to the real engine (`mobile-core`) or emulated, and the real
relay (`registry/src/index.js`) runs locally, so publishing, short names, the away page, knocks, guestbook and
call-back work end to end.

## Start

Needs Node 20+ and a Rust toolchain. One-time setup:

    cd tools/sim && npm install --ignore-scripts      # playwright-core, wrangler, ws (pinned)
    # Chromium: a Playwright headless shell must exist in ~/.cache/ms-playwright (npx playwright-core install chromium-headless-shell)

The engine builds itself on first start (`cargo build --release` in `tools/sim/engine`).

    node tools/sim/sim.mjs start --phones 2        # background daemon, pid file in the state dir (default tools/sim/state)
    node tools/sim/sim.mjs help
    node tools/sim/sim.mjs stop

`start` options: `--phones N`, `--dir DIR` (or `POCKETWEB_SIM_DIR`), `--port 8780`, `--fake-model`, `--picker auto|manual`,
`--no-fcm`, `--locale en-GB` (the language and region of the phones and the visitor browser: a date field shows
dd/mm/yyyy or mm/dd/yyyy by it, as on a real phone; default is the browser's, en-US). `--locale de-DE` is a German phone:
the app follows it (unless Language in the menu says otherwise), and so do the phone side's notifications and messages
(I18n.kt, here lib/words.mjs). `--visitor-locale en-GB` gives the visitor browser its own language and Accept-Language,
to see a German site from an English browser. Each phone has its own root, keys and app port. Ports: control = base, visitor = base+1,
phone i app = base+10+2i, its Wi-Fi server = base+11+2i.

## Commands

Targets are `phone1`, `phone2`, ... or `visitor`.

| Command | What it does |
| --- | --- |
| `text <t> [--covered]` | visible text plus numbered tappable elements with selectors (`--covered` also lists those under a sheet) |
| `shot <t> out.png [--full]` | screenshot |
| `tap <t> <index\|selector\|"visible text">` | real mouse click on the element |
| `choose <t> <select> <option>` | pick an option of a `<select>` |
| `type`, `fill`, `key <Enter\|Tab\|Back>`, `scroll`, `wait`, `eval` | keyboard and page control. `key phone Back` goes through the page like `onBackPressed` (closes a sheet or menu, else one screen back) and finishes the activity only on home |
| `select <t> <text> [--in selector]` | real DOM selection, firing the events the app listens to (selection toolbar) |
| `longpress <phone> <spec>` | selects the word under the finger |
| `goto visitor <url>` | `https://pocketweb.party/...` and `https://name.pocketweb.party/...` map to the local relay |
| `visitor-as <ip>` | who the relay sees as the visitor (counts as another visitor) |
| `deeplink-target <phone>`, `deeplink <phone> <uri>` | where `pocketweb://knock\|sign\|follow\|brought` links clicked on visitor pages go (`onNewIntent`; default phone1). `tap visitor` says which phone such a link opened |
| `close-app`, `open-app`, `background`, `foreground` | Android lifecycle: hosting stops/starts, respecting "keep online" |
| `pick`, `pick-cancel`, `picker`, `share-in` | media pickers (round-robin from `fixtures/`) and share-to-app |
| `say`, `perm`, `keyboard`, `notifications`, `tap-notification`, `clipboard`, `shares` | dictation text, permission dialogs, soft keyboard, notification shade, clipboard, share log |
| `read-following <phone>` | the five-minute check of followed sites a serving phone does (asks the directory which changed, reads those), run now; new posts become notifications, and so do the week's line and, in the evening of a day with visitors, the day's line (start the simulator with `POCKETWEB_SIM_HOUR=20` to make it evening) |
| `files`, `cat` | a phone's private files |
| `log [--all] [--who] [--kind] [--tail N] [--relay]` | native calls, notifications, shares, relay requests, toasts, page console errors since the last call |

There is no `time +30m`: it is not cheap (wall clock is used by the engine, relay and app) and is not provided.

## Example session

    node tools/sim/sim.mjs start --phones 1
    sim() { node tools/sim/sim.mjs "$@"; }
    sim tap phone1 "Personal blog"
    sim fill phone1 '#content-answer' "Sol Bakery"; sim tap phone1 "Send message"; sim tap phone1 "Make my site"
    sim select phone1 "Sol Bakery" --in 'h1[data-slug]'; sim type phone1 "Sol Bakery Bread"; sim key phone1 Tab
    sim tap phone1 "Add something here"; sim tap phone1 "Ask for a call back"
    sim tap phone1 "#open-publish"; sim tap phone1 "#do-publish"; sim tap phone1 "#terms-ok"
    sim goto visitor https://solbakery.pocketweb.party/; sim text visitor
    # Keep online off + close: the visitor gets the away page, the knock reaches the phone as a notification
    sim tap phone1 "#published-close"; sim tap phone1 "#back-home"; sim tap phone1 "#dash-edit"
    sim tap phone1 "#open-publish"; sim tap phone1 "#keep-awake"; sim close-app phone1
    sim goto visitor "https://solbakery.pocketweb.party/?away"; sim tap visitor Knock
    sim notifications phone1; sim tap-notification phone1 1
    sim shot phone1 /tmp/phone.png; sim log; sim stop

For a knock from a named site, use two phones: publish on both, `deeplink-target phone2`, click Follow on phone1's
site as a visitor, confirm in phone2, then "Knock as my site"; phone1's dashboard lists it under "Who knocked".

`node tools/sim/smoke.mjs` runs the first part of this and exits non-zero on failure.

## Native methods

Real = the same engine call Kotlin makes (`pocketweb_call`, via `tools/sim/engine`). Emulated = done in
`lib/phone.mjs` by porting the Kotlin logic (ports are noted in each file). Missing = not available.

| Method | Status |
| --- | --- |
| `build`, `update`, `cancel` | Real engine for plan/save/edits. No AI model: Kotlin's no-model path is ported (template/starter, DirectEdits, theme phrases, simple "add X page"; everything else errors as on a phone without a model). `--fake-model` adds deterministic copy |
| `interviewQuestion`, `createContent` | Emulated (fixed questions, no polish without a model); content engine real |
| `save`, `undo`, `redo`, `clear`, `bringBack`, `structure`, `status`, `served`, `identity` | Real. Edits change the working copy (`site/`) only; visitors get `live/`, written by Publish and by a post, a guestbook change or a friend put on the site (each publishes only itself). `clear` keeps the site as an earlier one; an online one stays served from `live/` until the new site is published |
| `publish`, `claimName`, `nameFree` | Real engine and real relay; hosting service emulated (see below) |
| `guestSign`, `knockSign`, `broughtSign`, `awaySet`, `listingSet` | Real signing; delivered to the real relay |
| `following*` | Real engine plus ported Following/FeedParser (fetches through the local relay) |
| `noticesSeen` | Ported: clears the notifications of the kinds the dashboard showed |
| `guestbookSet/Approve/Delete`, `callbackDelete`, `knockDismiss` | Real engine plus ported inbox files |
| `addMedia`, `pickPost`, `takePost`, `dropPost`, `post` | Real engine; picker emulated from `fixtures/` (same size and format limits, downscale via canvas) |
| `dictate` | Emulated: `say <phone> text` queues what it hears |
| `copy`, `share`, `shareImage`, `open`, `theme` | Emulated: recorded in the event log / `shares` / `clipboard` |
| `setKeepAwake` | Emulated with the same prefs and messages; battery and notification permission dialogs auto-allowed (`perm deny` to refuse) |
| `settings`, `models`, `engine` | Emulated: report "no model"; the settings dialog is only logged |
| `recovery`, `unpublish` | Emulated: recovery words are read from the real engine and logged, the backup pickers are logged; unpublish stops hosting, drops the signed copy and a listing |
| Gemini Nano, open model download, camera, QR scanner, TGI/cloud providers | Missing |

Hosting emulated faithfully: HostService restart/reuse, `host-status.json`, Wi-Fi `LocalPublisher` (token, CSP, ranges,
view log), DirectoryLink registration (signed record, WebSocket attach, answers `get`, sends `status`, receives
knocks, guest notes, call-backs, stats). FCM is simulated: the relay runs with `PUSH_ECHO`, writes each push (knock, signed knock, guestbook note, request,
friend brought) to its log instead of sending it, and the simulator hands it to the phone whose token it is, which posts
the notification as `KnockService.onMessageReceived` does.

## Known differences from a real Android WebView

- Playwright Chromium, not Android System WebView: engine quirks, fonts, soft keyboard, long-press handles and
  text-selection toolbar differ. `select`/`longpress` fire the DOM events but do not show Android's native toolbar.
- The Wi-Fi server binds 127.0.0.1; "local Wi-Fi" visibility is not network-tested.
- No real Firebase, no real Cloudflare edge: the relay is workerd with a local D1; caching is not representative.
- Image resize uses canvas, not Android Bitmap; JPEG bytes differ.
- `AiEditPlanner.localDesign` role/correction phrases are not ported (those requests error where Kotlin may handle them).
- The shell's inline-style CSP errors appear in the log once per page load (see app problems in the report).
- No fake clock; `host-status.json` counters follow the real clock.
