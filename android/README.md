# PocketWeb v0.4 · Pixel 9 usability test

PocketWeb is now **a single screen**: the website preview, a prompt to create or change it, and one Build/Update button. The overflow menu holds **Start new**, **Settings**, signing, and the public identity.

**AI changes work on an existing website.** On first use Build expects a complete site plan. For an existing site, Build requests a minimal `pocketweb.patch.v1` JSON patch and applies it in Rust, preserving other pages.

**Edit directly in the preview** by tapping its headings, introductory text and sections. These are ordinary edit links handled by Android's WebView, without allowing model-supplied JavaScript. JavaScript is disabled in preview. Rust validates the edits and escapes the content.

**Gemini Nano download never blocks Build.** It is triggered only by the user in Settings; progress is shown when Android AICore provides it. If the model isn't already ready, the app explains that you need a cloud key in Settings (or can tap and edit existing text). Google Gemini Cloud is opt-in and uses the user's own session-only API key; prompts sent to cloud leave the device.

**Limitations:** model API compatibility/availability must be tested on hardware. GitHub Actions success is not a substitute. The native app is still a foreground-only local website editor, without P2P hosting, Tor fallback or cloud registry connection.

## Install

The action `Android APK | inexpensive dedicated test` builds the debug APK on branch `ci/android-apk-poc`; GitHub runs are cancelled when superseded. Download the APK artifact from the successful run. If the debug signing key changed, Android may require uninstalling the previous app—**which erases its stored website and publisher identity**.


## Pixel 9: status-bar and keyboard fix (0.5.1)

Android 15+ forces edge-to-edge on apps targeting API 35. The Activity now explicitly applies system-bar/cutout insets to the root view, and dynamically raises the bottom composer above IME (onscreen keyboard) using `WindowInsets.Type.ime()`. The center WebView preview shrinks rather than losing the input field. Older Android uses traditional decor-fitting with `adjustResize`.

`android:windowSoftInputMode="adjustResize|stateAlwaysHidden"` avoids showing the keyboard on launch and allows IME insets. When Build is tapped, the keyboard closes to reveal the updated preview.

**Pixel 9 manual test checklist** (physical hardware needed):

1. Launch the app: title and action icons must appear **below** Android's status bar and camera cutout.
2. Focus the prompt: text box, microphone and Build remain visible **above** the Gboard keyboard.
3. Rotate the phone and dismiss/show the keyboard: layout must recover without overlapping navigation/status bars.
4. Tap Build while keyboard is visible: keyboard hides and preview becomes larger.
5. Open native dialogs (Settings, inline editing, photo/video picker): dialogs and buttons remain accessible.

GitHub Actions verifies Android compilation and debug APK signing, but cannot confirm on-device keyboard behavior without an emulator/device UI test.
