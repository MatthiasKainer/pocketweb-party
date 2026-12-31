# Reliable updates and undo/redo (PocketWeb 0.7)

## Problem addressed

PocketWeb formerly asked Gemini to rewrite an entire site or to produce one large strict JSON patch. Responses were often truncated, omitted a page slug, added unsupported fields or silently replaced unrelated content. Android then displayed raw JSON errors, including fragments of the user's site.

## New editor contract

1. **Plan** — ask the model for a small `pocketweb.todo.v1` JSON with up to four independent, narrowly scoped tasks and a `cannot_do` list.
2. **Execute** — request one small change for each task, always using the current, locally saved site. Model output is parsed as a balanced JSON object and never included verbatim in an error message.
3. **Validate** — the Rust `ai_task` action **supplies the target slug itself**, ignores unrelated fields/pages, validates all values and refuses accidental deletion of sections.
4. **Commit separately** — each successful task is a new local edit-history checkpoint. Unsupported tasks are skipped with an explanation; other tasks can still succeed.
5. **Report** — show what was applied, what couldn't be done and which steps failed. Don't claim success if the model didn't change anything.

For example, "Make it dark and scary, and add animations" can become a `design` task producing an allowed palette and a CSS `motion` token. It does not invent JavaScript. Supported CSS animations honor `prefers-reduced-motion`. Arbitrary JavaScript interactions, remote payment backends, sending emails, public internet routing and remotely sourced media are explicitly unsupported; the AI is asked to admit those limits.

### Model response failures

Incomplete large JSON no longer appears verbatim on the screen. A malformed *planning* response falls back to a single conservative task; malformed *task* responses are skipped and reported without rewriting the entire site. This doesn't guarantee perfect model output, but avoids an all-or-nothing destructive update.

## Undo/redo

- **Visible undo (↶) and redo (↷) buttons** appear beside the PocketWeb header's menu.
- Every successful AI task, WYSIWYG text edit, section reordering, manual theme update, and page change is undoable.
- Start New is undoable (the site's signing identity and media files remain local).
- History retains **up to 24 snapshots**, in the phone's private app directory at `edit-history.json`.
- Undo and redo survive process restarts. A fresh edit clears redo history.
- History saves only site plans (not copied media blobs). Referenced images/videos remain in the app's private `site/media` storage so undo can reinstate them.
- All edits invalidate the old signed manifest. If a LAN share was enabled, the app stops sharing until the website is signed again.

The history stores previous site text (which might be personally identifying) **locally on the device**. Nothing in it is uploaded to Cloudflare or AI services except the page text the user deliberately sends to a selected AI provider for an edit.

## Progress and status

The work dialog appears **immediately**, with a dimmed background, genuine current operation labels, the model's planned to-do list, and completed/skipped indicators. In parallel it rotates through **120 authored humorous waiting messages** every 3.2 seconds (e.g. "Inventing JavaScript", "Removing the IE6 compatibility notice"). Those jokes are explicitly labeled as entertainment, not processing logs. No simulated percentage or fabricated ETA.

The app continues to support offline Nano when already installed, optional Gemini Cloud with a session-only API key, and a separate local phone-hosted Wi-Fi publication path. This change does **not** upload website files to Cloudflare or claim worldwide hosting.

## Verification checklist

Rust tests cover plan history, undo/redo after reloading, page-scoped edits without an LLM-provided slug, media safety, design motion tokens, no-op rejection, Start New undo/redo, malformed/partial sections, and preservation of unrelated pages. Android APK compilation and signature verification must pass in the dedicated `ci/android-apk-poc` branch. Pixel 9 still requires a real hardware check of Gemini Nano behavior, system insets, task progress and button accessibility.
