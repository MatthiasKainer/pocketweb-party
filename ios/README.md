# PocketWeb iOS

iOS SwiftUI project using Rust static library and a bridging header. Github Actions **iOS Simulator build** compiles Rust for arm64 iOS simulator, generates an Xcode project with XcodeGen, builds an unsigned Simulator .app and uploads it.

The iOS app provides text editing, optional on-device dictation where supported, local file preview using WKWebView, and Ed25519 signing through Rust. Apple's Foundation Models adapter under `mobile/ios/` is a reference integration, **not wired to the SwiftUI flow**.

The simulator artifact is **not** a signed .ipa; installation on a physical iPhone requires Xcode, an Apple signing identity, a developer team, and device testing. iOS background hosting is restricted. Continuous public hosting, Tor fallback, and registry registration are not wired into this native project.
