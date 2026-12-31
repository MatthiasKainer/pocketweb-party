# PocketWeb testbench

How well does the app build and change websites with a phone-size model? This answers it on a computer, in minutes, without a phone.

It runs the app's own Kotlin code (`SiteCreation`, `SiteEdit`, `LookWriter`, `EditAgent` ... compiled from `android/app/src/main/java`,
not copied) with the real engine (`mobile-core`). Only the model is another one: a small one in [Ollama](https://ollama.com), held to
the 4,096-token window a phone's model has. Every site is then opened in Chromium at phone and desktop size.

## Run

Needs Node 20+, a Rust toolchain, JDK 17+, Gradle 8.12+, Ollama with `gemma4:e2b`, and `npm install --ignore-scripts` in `tools/sim`
(for Chromium).

    node tools/lab/lab.mjs                                  # the quick set, about two minutes on a CPU
    node tools/lab/lab.mjs --all                            # every tuning prompt, with all page texts
    node tools/lab/lab.mjs --heldout                        # prompts nobody tunes for: run these last
    node tools/lab/lab.mjs --ask "a page about my cat" --seeds 4
    node tools/lab/lab.mjs --ask "let it snow" --on <a site directory from an earlier run>

Also: `--only id,id`, `--model name`, `--seed n`, `--jobs n`, `--out dir`, `--prompts file`, `--no-build`, `--no-shots`.

The result is `index.html` in the output directory: each request, two screenshots, and what was not as asked. `run.json` next to
each site has every prompt and answer, with token counts and times.

## Rules

- **Ordinary requests stay modern.** `prompts.json` says for each prompt what is wanted: `retro`, `effect` (one thing added, the look
  stays), `plain` (no retro at all) or `modern` (a retro site made plain again). A retro site for a plumber who asked for a website is a miss.
- **Fix the rule, not the prompt.** A miss in the tuning set is fixed for the class of requests it stands for. The held-out set only
  confirms; a prompt that was used for tuning moves to the suite and a new one takes its place.
- `none` means the model did not answer in time (a busy computer). That is no result, and the run stops with exit code 2.

A pass here is not a pass on a Pixel: Gemini Nano is another model. It shows broken prompts, prompts too large for the window, wrong
choices and broken pages, which are the same on both.
