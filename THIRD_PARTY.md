# Third-party notices

What PocketWeb contains or uses that is not covered by its own [MIT licence](LICENSE).

The full licence texts of what is compiled into the Android app ship with it, in [`licenses.txt`](android/app/src/main/assets/licenses.txt). `node tools/licenses.mjs` writes that file anew after a dependency has changed.

## In this repository

| What | Where | Licence |
| --- | --- | --- |
| [Pfusch](https://github.com/MatthiasKainer/pfusch), © Matthias Kainer | `vendor/` | MIT, see `vendor/PFUSCH-LICENSE` |
| [QR Code Generator for JavaScript](http://www.d-project.com/), © Kazuhiko Arase | `android/app/src/main/assets/ui/vendor/qrcode.js` | MIT. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED |
| Fonts [Fraunces](https://github.com/undercasetype/Fraunces), [Inter](https://github.com/rsms/inter), [Newsreader](https://github.com/productiontype/Newsreader) | `android/app/src/main/assets/ui/fonts/`, `website/fonts/` | SIL Open Font License 1.1, see `OFL.txt` next to them |

## Built into the Android app

| What | Licence |
| --- | --- |
| [LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM), the runtime for the open on-device model, © Google LLC | Apache 2.0, with the notices of the libraries it contains |
| AndroidX, Firebase Cloud Messaging, Gson, Guava, © Google LLC and The Android Open Source Project | Apache 2.0 |
| Kotlin and kotlinx.coroutines, © JetBrains | Apache 2.0 |
| ML Kit GenAI Prompt API (Gemini Nano), © Google LLC | **Not open source:** [ML Kit Terms of Service](https://developers.google.com/ml-kit/terms) |
| Google Play services libraries, needed by the two Google services above, © Google LLC | **Not open source:** [Android SDK License](https://developer.android.com/studio/terms) |
| Rust crates of the site engine (`mobile-core/`) | MIT, Apache 2.0, BSD 3-Clause, CC0, Unicode 3.0, Zlib or Unlicense |

## Built into the command line program

Rust crates under MIT, Apache 2.0, BSD 3-Clause, ISC, Unicode 3.0, Zlib, BSL 1.0 or Unlicense, and the list of certificate authorities from `webpki-roots` under CDLA-Permissive 2.0. Whoever hands out a compiled program has to add their texts.

## Fetched separately, not part of PocketWeb

- **Gemma 4 E2B**, the open on-device model, is downloaded when a person asks for it, from https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm. Made by Google DeepMind, Apache 2.0: https://ai.google.dev/gemma/docs/gemma_4_license
- **Running a host with Docker** downloads Node.js and [Miniflare with workerd](https://github.com/cloudflare/workers-sdk) (MIT, Apache 2.0) and [Caddy](https://github.com/caddyserver/caddy) (Apache 2.0).
