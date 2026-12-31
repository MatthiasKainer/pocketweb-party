# PocketWeb

**Your own tiny website, hosted from your phone.**

Imagine having a little corner of the internet that belongs to you: a homepage, stories, photos, links to friends, and an RSS feed. Not a profile on a social network. A **real website** that you can link to and control.

PocketWeb is an experimental open-source project that aims to make that as easy as **talking to your phone**:

1. **Say what you want.** For example: “Make a website about my garden with a page for tomatoes.”
2. **See it before sharing.** Change the words or colors by speaking, or type.
3. **Choose when to publish.** Your phone signs the pages so visitors can verify they are really yours.
4. **Find other people’s websites.** Follow links, use a small search index and meet neighbors through Wander.

**You keep your identity and your pages.** A lightweight registry can help people find your phone; it does not host your website. When the direct connection fails, Tor can provide another path. The website uses ordinary HTML, so it does not require a special social platform.

> **Current reality:** This is a developer preview, **not yet a production-ready one-tap app**. The Android app and the Mac app build a site, serve it on the local network and keep it reachable at `https://pocketweb.party/s/<id>/` over one outbound connection to the directory. Hosting all day costs battery, and on-device AI depends on the phone model. The iPhone app does not host: iOS suspends the server when the app is in the background. Do **not** publish confidential material with this proof of concept.

**[Project home](https://pocketweb.party/)** · [For developers: getting started](#quick-start-android-termux-or-linux) · [Security and limitations](SECURITY.md)

---

## Install the app

Android 8 or newer, 64-bit: open **[the latest release](https://github.com/MatthiasKainer/pocketweb-party/releases/latest)** on your phone, download `pocketweb.apk` and open it. It is a test version. New versions install over the old one and keep your site.

Maintainers: raise `versionCode` and `versionName` in `android/app/build.gradle.kts`, push to `main`, then start the workflow **Release app**.

## What it does, in plain language

| Your experience | How PocketWeb approaches it |
| --- | --- |
| “This is *my* website.” | Each phone has its own signing identity; pages are normal HTML. |
| “Can I make it with my voice?” | Android Gemini Nano and Apple Foundation Models adapters aim to turn speech into safe page changes when the device supports them. |
| “I want it loud, like the old web.” | Thirteen retro styles, moving effects, stickers, a pet and tunes, by voice or by hand. Modern stays the default and is one tap away. |
| “Will friends find it?” | A voluntary directory and a Wander node connect small independent sites. |
| “What if my phone is behind a router?” | Direct HTTPS first, with an optional Tor Onion fallback; Tor and connectivity need configuration. |
| “Do I need to pay for hosting?” | The phone hosts the content. A separate registry can run on Cloudflare's free tier at modest scale; connectivity and battery still have real costs. |
| “Do I depend on whoever runs it?” | No. Anyone can run a host ([one button on Cloudflare, or Docker](registry/README.md#run-your-own-host)), and a site moves to another one from the app: old links and followers come along, and your own domain can point to any of them. |

**What PocketWeb is not:** a distributed social media service, a global web crawler, or a guaranteed 24/7 hosting platform.

---

An experimental Rust implementation of a phone-hosted personal website, with cryptographic content verification, direct-first/Tor-fallback browsing, a portable local search index, and [Wander](https://github.com/susam/wander) node metadata.

**Status: proof of concept. This is not security-audited.** See [SECURITY.md](SECURITY.md), also for how to report a problem.

## Principles

- Your phone is the publisher. You own your HTML and an Ed25519 publishing identity.
- The publishing key is created locally and never checked in.
- Every site publish creates a versioned, expiring Ed25519-signed manifest of SHA-256 hashes.
- The visitor pins the publisher's public key out-of-band and verifies each response, regardless of whether it comes over direct HTTPS/LAN or Tor.
- The site contains a local curated search index and a standards-compatible `wander.js`. Browser enhancements use **Pfusch**, not React or vanilla framework code.

## Voice-first editing (Android Gemini Nano / Apple Foundation Models)

The Android app in `android/` plans edits with Gemini Nano and hosts from a foreground service. The adapters in `mobile/` are reference implementations, and the iOS project in `ios/` is an editor only. Read [the voice architecture](docs/VOICE.md).

The Rust edit protocol already accepts a versioned, validated editing plan from any native on-device model. To test the complete edit/preview/publish flow without a mobile SDK:

```sh
cargo run -- init --root ./demo
cargo run -- edit --root ./demo --plan examples/garden-edit.json
cargo run -- preview --root ./demo --listen 127.0.0.1:8788
# Open the local preview, inspect, then stop preview:
cargo run -- publish --root ./demo --origin https://your-site.example
```

Native adapters use Android on-device SpeechRecognizer + Gemini Nano's ML Kit GenAI Prompt API, or iOS Speech + Apple's Foundation Models framework. They send the AI's restricted JSON edit plan to Rust using a loopback-only, token-protected endpoint: `POST /_pocketweb/draft`. The Rust core renders escaped HTML and limited CSS without ever giving the model access to signing keys.

The repository includes `templates/search/index.json` as a bootstrapped offline index and `templates/wander/wander.js` as default Wander metadata. `publish` **regenerates both** using your pages, curated search seeds, your website origin and peer consoles.

### An open on-device model for other phones

Google offers Gemini Nano only on a list of recent flagship phones. On any other Android phone you can choose **Open model on this phone** in Settings, where the model that writes the site is chosen, and download one there:

- **Model:** Gemma 4 E2B from Google, licensed under Apache 2.0, in the build published by `litert-community` on Hugging Face. It is fetched from one pinned revision without an account and checked against its size and SHA-256.
- **Download:** 2.6 GB, once, started only by you. Wi-Fi only unless you allow mobile data. A stopped download carries on where it was, and the model can be deleted again in the same place.
- **Requirements:** a 64-bit ARM phone with 8 GB of memory and 3.1 GB of free storage. A phone that cannot run it says so instead of offering the download.
- **Runtime:** Google's LiteRT-LM (Apache 2.0), on the CPU. The model is loaded when first needed and given back when Android runs short of memory.

With Automatic chosen, the app uses Gemini Nano where the phone has it, then the downloaded open model, then a cloud model you connected, then the plain template. Photos are still only looked at by Gemini Nano. See [THIRD_PARTY.md](THIRD_PARTY.md) for the licences.

## Which phones can use the on-device model

PocketWeb prefers Gemini Nano through Android AICore and the ML Kit GenAI Prompt API. On a phone where Google does not offer that model, the app can run the open on-device model that you download in Settings (see [An open on-device model for other phones](#an-open-on-device-model-for-other-phones)), use a cloud model that you set up yourself, or fall back to a template with no model. The app checks `FeatureStatus` at run time and, if Nano is unavailable, uses the next of these that is set up; with none, it creates a basic offline template instead of an AI-generated site.

The table is copied from Google's ML Kit GenAI page, section "Custom generation and agent device support" (direct model access, which is the Prompt API). Nothing is added from press reports. The number in brackets is the Gemini Nano version Google files each device under.

| Manufacturer | Devices (Gemini Nano version) |
| --- | --- |
| Google Pixel | Pixel 9, 9 Pro, 9 Pro XL, 9 Pro Fold (3); Pixel 10, 10 Pro, 10 Pro XL, 10 Pro Fold (4); Pixel 11, 11 Pro, 11 Pro XL, 11 Pro Fold (4) |
| Samsung | Galaxy S25, S25+, S25 Edge, S25 Ultra, S26, S26+, S26 FE, S26 Ultra, Z Flip7, Z Flip8, Z Fold7, Z Fold8, Z Fold8 Ultra, Z TriFold, Tab S12+, Tab S12 Ultra (all 4) |
| Xiaomi | Xiaomi 15, 15T, 15 Ultra, 17, 17T, 17 Ultra, Leitzphone powered by Xiaomi (2); Xiaomi 15T Pro, 17T Pro, Pad Mini (4) |
| Redmi, POCO | Redmi Turbo 5, POCO F7 Ultra, F8 Pro, F8 Ultra, X7 Pro, X8 Pro (2); POCO F9 Pro, X8 Pro Max (4) |
| OnePlus | OnePlus 13, 13s, 15, 15R, Pad 3 (all 4) |
| OPPO | Reno 14 Pro 5G, Reno 15 Pro 5G, Reno 15 Pro Mini 5G, Reno 15 Pro Max 5G, Reno 16 Pro 5G (3); Find N5, N6, X8, X8 Pro, X9, X9 Pro, X9s, X9 Ultra, X10, X10 Pro Max (4) |
| realme | realme GT 7 (2); GT 7T (3); GT 7 Pro, GT 8 Pro (4) |
| vivo, iQOO | vivo T4 Ultra, X200 FE (2); vivo X200, X200 Pro, X200T, X300, X300 FE, X300 Pro, X300 Ultra, X500 Pro, X500 Pro Max, X Fold3 Pro, X Fold5, X Fold6, iQOO 13, iQOO 15 (4) |
| Honor | Honor 600 Pro, Magic 7, Magic 7 Pro, Porsche Design Magic 7 RSR, Magic 8 Pro, Magic V5, Magic V6, MagicPad 4 (all 4) |
| Motorola | Edge 70 Pro, Edge 70 Pro+, Razr 60 Ultra, Razr Ultra 2025, Razr Fold, Signature (all 4) |
| Sony, Sharp | Xperia 1 VIII, AQUOS R11 (4) |
| Tablets and laptops | Lenovo Idea Tab Pro Gen 2, Legion Tab Gen 5 (8.8"), Yoga Tab Plus Gen 2 (4); Googlebook models from Acer, ASUS, Dell, HP and Lenovo (3) |

Not on the list: Nothing, Fairphone, and any phone or model not named above, including older Pixels and the Galaxy S24 and earlier. Google says it plans to expand the list, so absence today is not permanent.

**Requirements stated by Google**

- Android API level 26 or higher. The app's own minimum is separate.
- A locked bootloader. Google says the API is not supported with an unlocked one.
- The AICore app has to fetch its configuration and download the model first. This can take a few minutes to a few hours after device setup or an AICore reset, and the status is `UNAVAILABLE` until then.
- Availability and Nano version "may vary depending on the device's RAM configuration, OS version, and AICore update status". Google gives no RAM figure.
- The context window is typically 4,000 tokens, with a per-app inference quota. Different Nano versions may answer the same prompt differently.
- Google says the GenAI APIs are meant for interactive use while the app is in the foreground; calls made in the background may be blocked.
- The Prompt API takes image input (up to 10 images per request) as well as text. PocketWeb uses text only. Google lists a separate, longer device list for the task APIs (summarization, proofreading, rewriting, image description); it is not the list above.

Checked on 2026-12-11 against the [ML Kit GenAI overview](https://developers.google.com/ml-kit/genai), the [Prompt API setup guide](https://developers.google.com/ml-kit/genai/prompt/android/get-started) and [Gemini Nano on Android](https://developer.android.com/ai/gemini-nano). The list changes, so check those pages for your phone. The app asks AICore at run time and does not check this list itself.

**Other local runtimes.** Phones can run small open models without AICore. PocketWeb does this only through Google's LiteRT-LM with the one model described above, and this README does not list which phones can run it beyond the requirements given there. Other runtimes such as llama.cpp, and the on-device models and NPU runtimes that chip vendors and phone makers ship (such as Samsung's Galaxy AI features), are not used by PocketWeb.

## Shipping constraints

- The Android app hosts from a foreground service that holds a wake lock while the site is published. Expect a clear battery cost on mobile data. The Rust CLI below is the Termux and Linux route.
- iOS requires a native app embedding Rust with an appropriate lifecycle; the Swift adapters are illustrative.
- A published site can be read by anyone who has its link. Set a token on the publisher if the contents should require authentication.
- Wander integration is node metadata-compatible (Wander 0.6). `/wander/` is a landing page, not a reimplementation of the upstream interactive Wander console.
- The search index is a small curated local JSON index, **not** a decentralized crawler or global search engine.

## Quick start (Android Termux or Linux)

Install Rust and, to enable Tor Onion Services, `tor`. In Termux: `pkg install rust tor`.

```sh
cargo build --release
BIN=./target/release/pocketweb
$BIN init --root ./demo
$BIN publish --root ./demo --origin https://your-site.example
$BIN serve --root ./demo --listen 127.0.0.1:8080 --token-file ./demo/state/token
```

To publish a *public* Wander node, omit `--token-file` and use a publicly reachable HTTPS address. For the private site, an access token is required even through Tor.

A second terminal on the publishing phone:

```sh
$BIN tor-host --state ./demo/tor --forward 127.0.0.1:8080
cat ./demo/tor/onion/hostname
```

On the visiting phone/computer, securely copy `demo/state/identity.pub` and (for private content) `demo/state/token` from the publisher. Run a local Tor SOCKS5 listener with `pocketweb tor-client --state ./client-tor`, then:

```sh
$BIN browse \
  --direct http://127.0.0.1:8080 \
  --onion http://YOUR_56_CHARACTER_ONION_ADDRESS.onion \
  --pubkey ./demo/state/identity.pub \
  --state ./client-state \
  --token-file ./demo/state/token \
  --listen 127.0.0.1:8787
```

Visit http://127.0.0.1:8787/ . The gateway verifies the publisher signature and requested file SHA-256 on both routes, remembers the highest accepted manifest version, and tries Tor if direct fails verification or transport. Local HTTP is allowed only for loopback when a token is present; use HTTPS for remote direct access. This example assumes the publisher and browser are on the same machine; substitute a real HTTPS URL from another device.

**After every edit to your site, re-run `publish`** before trying to browse via the verifying gateway. The gateway rejects any unsigned or modified file.

## Search and Wander

- `pocketweb publish` builds `site/search/index.json` with local HTML pages and independently curated entries from `site/search/seeds.tsv`. It signs the index just like any other site file. This small index is **not** a distributed web crawler.
- Open `/search/` to search locally using a tiny Pfusch component. The static HTML page remains accessible without JavaScript.
- Open `/wander/`. The file `/wander/wander.js` is the configuration expected by Wander nodes. Set its `consoles` and `pages` arrays to public URLs. The generic `const wander = {...}` assignment is required by the upstream Wander protocol; our own interactive code uses Pfusch.
- An authenticated private PocketWeb is not publicly indexable or discoverable as a Wander node. Public discovery needs an anonymously readable HTTPS endpoint and stable URLs. Tor-only links require a Tor-capable visitor.

## Security model

This section is about the `browse` gateway. A visitor who opens `https://pocketweb.party/s/<id>/` in a normal browser verifies nothing: the directory checks the phone's signed record when the phone connects, then forwards what that connection sends and rewrites root links to stay under `/s/<id>/`. That visitor trusts the directory.

Each visitor must pin the **32-byte Ed25519 public key** from a trusted channel. `browse` refuses to start without `--pubkey`; there is no trust-on-first-use auto-accept. Signature checks cover a canonical-serialized manifest (`version`, `sequence`, validity bounds, public key, file hashes) with domain separation; file checks cover raw bytes. The client persists the highest accepted sequence to reduce rollback attacks. Expiring manifests limit the usefulness of stale content. This is a PoC, not an audited secure transport.

See [SECURITY.md](SECURITY.md) for limitations.

## Tests

```sh
cargo fmt --all
cargo test
cargo build
bash tests/smoke.sh
```

How well the app builds and changes websites with a phone-size model is measured on a computer, without a phone: see [tools/lab](tools/lab/README.md).

CI compiles and tests on GitHub Actions. To test fallback against a real Tor network, two devices and working Tor connectivity are needed.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). What PocketWeb contains from others is in [THIRD_PARTY.md](THIRD_PARTY.md). Pfusch is maintained separately at https://github.com/MatthiasKainer/pfusch and vendored from that repository under its own license.
