#!/usr/bin/env bash
# Prints which jobs of the "Checks" workflow a change needs, as name=true|false. Usage: changed.sh <base commit>
# Without a known base (started by hand, a new branch, rewritten history) everything runs.
set -euo pipefail
base="${1:-}"
if [ -n "$base" ] && git cat-file -e "$base^{commit}" 2>/dev/null; then files="$(git diff --name-only --no-renames "$base...HEAD")"; else files=''; fi
job() {
  if [ -z "$files" ] || grep -qE "^(\.github/(workflows/checks\.yml|changed\.sh)|$2)" <<<"$files"; then echo "$1=true"; else echo "$1=false"; fi
}
job cli 'src/|tests/|Cargo\.toml'
job engine 'mobile-core/'
job relay 'registry/'
job screens 'android/|mobile-core/|tools/'
job simulator 'android/app/src/main/|mobile-core/|registry/|tools/sim/'
job android 'android/|mobile-core/|\.github/actions/'
