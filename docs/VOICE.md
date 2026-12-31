# Voice-first website creation in PocketWeb

**Goal:** say "Make me a personal website about my garden", inspect the result, then explicitly publish it from your phone.

## On-device provider interfaces

| Platform | Speech-to-text | LLM | Notes |
|---|---|---|---|
| Android | SpeechRecognizer.createOnDeviceSpeechRecognizer (API 31+) | ML Kit GenAI Prompt API / Gemini Nano via Generation.getClient() | Gemini Nano availability varies by device and AICore model; requires foreground app |
| iPhone | SpeechAnalyzer/SpeechTranscriber (iOS 26), older SFSpeechRecognizer with on-device recognition | Foundation Models: SystemLanguageModel and LanguageModelSession | Requires compatible Apple Intelligence hardware/region and an eligible OS |
| Fallback | User types or uses system keyboard dictation | Human-produced JSON editing plan | No cloud model needed; editor remains usable |

References: https://developers.google.com/ml-kit/genai/prompt/android/get-started
https://developer.android.com/reference/android/speech/SpeechRecognizer
https://developer.apple.com/documentation/FoundationModels/generating-content-and-performing-tasks-with-foundation-models
https://developer.apple.com/documentation/Speech

**These are native SDK APIs, not access to the consumer Gemini or Siri apps.** Android/iOS adapter files are reference integration code, not independently buildable mobile applications.

## End-to-end contract

1. App captures user dictation **on device**; UI always shows the transcript for correction.
2. OS model generates a restricted JSON document conforming to `pocketweb.edit.v1`. Do not include secrets, files, cryptographic keys, remote URLs or tokens in model prompts.
3. Native app validates JSON syntax and calls the Rust editor using either an FFI boundary or HTTP POST to `http://127.0.0.1:8788/_pocketweb/draft` with header `x-pocketweb-token`. The body is the JSON edit plan, max 64 KiB.
4. Rust performs full schema, length, slug and color validation and escapes all text. It creates only HTML pages inside `site/pages/`, plus a homepage and constrained CSS theme.
5. UI opens the unsigned **local preview** at `http://127.0.0.1:8788/`. Human reviews output and can dictate another instruction.
6. Human taps Publish, which calls `pocketweb publish --root ./demo --origin https://example.org`. The signed manifest, local search index and Wander metadata update. No automatic publishing or network sharing occurs on an AI suggestion.

## Manual end-to-end test (no phone SDK required)

```sh
cargo run -- init --root ./demo
cargo run -- edit --root ./demo --plan examples/garden-edit.json
cargo run -- preview --root ./demo --listen 127.0.0.1:8788
# Open http://127.0.0.1:8788/ and inspect
```

In a second terminal, to test the native API protocol using curl (local secret never in process arguments):

```sh
TOKEN=$(cat demo/state/token)
curl --fail-with-body --silent --show-error \
  -H "Content-Type: application/json" \
  -H "x-pocketweb-token: $TOKEN" \
  --data-binary @examples/garden-edit.json \
  http://127.0.0.1:8788/_pocketweb/draft
```

For a real app, avoid passing secrets in shell strings and load the edit token through private local storage. The command above is a demonstration only.

To publish after approval:

```sh
cargo run -- publish --root ./demo --origin https://my-own-domain.example
cargo run -- serve --root ./demo --listen 127.0.0.1:8080
```

A real mobile app still needs UI, permission handling, model installation guidance, secure Rust embedding/native lifecycle, and an actual Publish button. The POC currently implements the **secure Rust edit-and-publish protocol**, not a shipping phone app.

## Safety/privacy constraints

- Never send the signed private key or the token to a model.
- The model emits only data; no shell commands, JS or arbitrary HTML.
- Not every device supports Gemini Nano / Apple Intelligence.
- Hardware dictation, language support and local model availability must be checked at runtime.
- Published websites remain public unless the user explicitly enables private access.
- Pfusch is the sole JavaScript UI framework in PocketWeb; the Wander `const wander = {...}` object is protocol metadata for interoperability, not application UI code.
