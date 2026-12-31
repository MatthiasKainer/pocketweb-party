#!/usr/bin/env bash
set -euo pipefail

BIN="./target/debug/pocketweb"
TMP="$(mktemp -d)"
cleanup() {
  for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done
  rm -rf "$TMP"
}
trap cleanup EXIT

"$BIN" init --root "$TMP"
"$BIN" edit --root "$TMP" --plan examples/garden-edit.json

"$BIN" preview --root "$TMP" --listen 127.0.0.1:18788 >"$TMP/preview.log" 2>&1 &
sleep 2
curl --max-time 12 --fail --silent http://127.0.0.1:18788/pages/tomatoes.html | grep -q 'first harvest'
TOKEN="$(cat "$TMP/state/token")"
curl --max-time 12 --fail --silent -H "x-pocketweb-token: $TOKEN" -H "Content-Type: application/json" \
    --data-binary @examples/garden-edit.json http://127.0.0.1:18788/_pocketweb/draft \
    | grep -q '"ok":true'
echo "preview and edit API: passed"

"$BIN" publish --root "$TMP" --origin http://127.0.0.1:18789
"$BIN" serve --root "$TMP" --listen 127.0.0.1:18789 --token-file "$TMP/state/token" >"$TMP/serve.log" 2>&1 &
sleep 2
curl --max-time 12 --fail --silent -H "x-pocketweb-token: $TOKEN" http://127.0.0.1:18789/manifest.json | grep -q '"signature"'
if curl --max-time 12 --fail --silent http://127.0.0.1:18789/pages/tomatoes.html >/dev/null; then
  echo "ERROR unauthenticated publisher content should fail" >&2; exit 1
fi
echo "signed private publisher: passed"

ONION="$(printf 'a%.0s' {1..56}).onion"
"$BIN" browse --direct http://127.0.0.1:18789 --onion "http://$ONION" \
    --pubkey "$TMP/state/identity.pub" --state "$TMP/visitor" \
    --token-file "$TMP/state/token" --listen 127.0.0.1:18790 \
    --direct-timeout 2 --tor-timeout 2 >"$TMP/browse.log" 2>&1 &
sleep 2
curl --max-time 12 --fail --silent http://127.0.0.1:18790/pages/tomatoes.html | grep -q "first harvest"
curl --max-time 12 --fail --silent http://127.0.0.1:18790/search/index.json | grep -q '"curated"'
curl --max-time 12 --fail --silent http://127.0.0.1:18790/wander/wander.js | grep -q 'const wander ='
test "$(cat "$TMP/visitor/highest-sequence")" -ge 1
echo "cryptographically verified browser and Wander/search: passed"
