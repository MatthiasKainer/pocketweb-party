# Contributing

Bug reports, ideas and changes are welcome. For anything larger than a fix, open an issue first, so nobody builds something that does not fit. Security problems go [here](SECURITY.md#reporting-a-security-problem), not into an issue.

## Where things are

| Folder | What |
| --- | --- |
| `android/` | The Android app. Its screens are plain HTML, CSS and JavaScript in `app/src/main/assets/ui/` |
| `mobile-core/` | The site engine in Rust: builds, signs and serves a site. Used by all apps |
| `registry/` | The relay behind pocketweb.party, and how to [run your own](registry/README.md#run-your-own-host) |
| `src/` | The command line program |
| `macos/`, `ios/` | The Apple apps |
| `tools/sim/` | The whole thing on a computer: app, engine, relay and a visitor. Start here to try a change |
| `tools/lab/` | How well small models build sites |

## Before you send a change

Run what belongs to the part you touched; the "Checks" workflow runs the same.

```sh
cargo fmt --all && cargo test --all-targets                    # command line
cargo test --manifest-path mobile-core/Cargo.toml              # engine
(cd registry && npm install --ignore-scripts && npm test)      # relay
npm install --ignore-scripts --prefix tools/sim
node --test android/tests/*.cjs                                # app screens
node tools/sim/smoke.mjs && node tools/sim/move.mjs            # everything together
```

The simulator needs a Chromium once: see [tools/sim](tools/sim/README.md).

## What we hold on to

- The phone holds the pages. A relay passes them on and never stores them.
- What a model or a visitor writes is data. It never becomes HTML, CSS or JavaScript.
- Every text a person sees exists in English and German.
- Never commit keys, tokens or anything from a real site.

By sending a change you agree that it is published under the [MIT licence](LICENSE).
