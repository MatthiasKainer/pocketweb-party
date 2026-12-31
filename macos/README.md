# PocketWeb for Mac

The same screens as the phone app. This Mac hosts the site, keeps the public `pocketweb.party` link open, and edits pages with the shared Rust engine.

Build it on a Mac (or download the `pocketweb-macos` artifact from GitHub Actions):

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
cargo build --release --manifest-path mobile-core/Cargo.toml --target aarch64-apple-darwin
mkdir -p macos/Rust
cp mobile-core/target/aarch64-apple-darwin/release/libpocketweb_mobile_core.a macos/Rust/
brew install xcodegen
cd macos && xcodegen generate
xcodebuild -project PocketWeb.xcodeproj -scheme PocketWeb -configuration Debug -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO build
```

Open the built `PocketWeb.app`. There is no Gemini Nano on a Mac. Building works on the computer itself. Settings can connect a cloud model instead: Gemini, Claude, OpenAI or OpenRouter with your own key, or Ollama on this Mac or your network.

Publishing serves the site on the local network and, for a public site, opens one socket to `pocketweb.party`. Closing the app stops that process. Opening it again resumes the last published site.
