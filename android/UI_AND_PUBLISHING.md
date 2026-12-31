# Android 0.6 — visual refresh and honest phone publishing

## UI
The Android start page uses forest green (#163D2E), cream (#F7F2E8), apricot (#E2875A), a responsive offline phone-to-web illustration, portfolio/bakery/event/blog starter prompts, and a floating single-bar composer. Dark-mode colors follow Android's UI mode. Fraunces and Inter are preferred with serif/system font fallbacks when font assets are not bundled. No invented public hosting status is displayed.

The editor still uses the phone's signed HTML via local WebView, and the visual editor is available via '+'. A generation dialog shows **real state transitions**, not artificial percentages or times; Gemini's ML Kit Prompt API does not guarantee token-by-token streaming.

## Publish
In the new Android publish dialog, **Share on Wi-Fi**:
1. Generates a signed manifest from app-private files on the phone.
2. Runs a temporary LAN server on port 8790, only while the activity is open.
3. Shows/copies its actual local Wi-Fi IP address.
4. Streams HTML/CSS/images/MP4 files directly from the phone, including HTTP range requests.
5. The user can stop sharing. The server stops when the activity is destroyed.

**Security:** This is plaintext HTTP on the trusted local network, not a private authenticated site. Everyone on the same Wi-Fi may view it. No private content should be shared this way. The server does not expose inline editor controls, unlike the local editing preview. The manifest includes the signing public key, but ordinary browsers do not verify it; the existing verified PocketWeb client mechanism needs to be integrated. The app does not promise public reachability, background uptime, P2P, Tor Onion or a working `.pocket.web` subdomain. Cloudflare remains metadata-only; **no website bytes are uploaded**.

## Remaining work
- Bundle legitimately licensed Fraunces and Inter font assets to exactly match the visual mockups.
- Implement a working public route for visitors behind carrier NAT: authenticated P2P, Tor, and/or a suitable external relay. Verify connectivity before registering a public alias.
- Add foreground-service lifecycle and Wi-Fi policy handling; iOS background restrictions differ.
- Add richer design/section template editor and accessibility QA.
- Add automated Android UI screenshot tests for status bar, keyboard, light and dark modes.
- Validate on a real Pixel 9. A passing APK build is not device QA.

All editing work happens on a dedicated feature branch. Only fast-forward to the cost-controlled Android CI branch when changes are consolidated.

The public publishing screen shows the actual device-identity address (https://pocketweb.party/s/<identity>/). No subdomain or alias is reserved. The private link mode is local Wi-Fi only. Site creation includes 300 composable template combinations and 24 default palettes, shared with the Rust renderer.
