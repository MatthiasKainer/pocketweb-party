# PocketWeb publishing: phone is the origin

**Non-negotiable:** PocketWeb content lives on the owner's phone. The Cloudflare Worker is a public directory and signaling/registration control plane. It must never accept or durably store website HTML, CSS, image, video, page snapshot, manifest body, or private publishing keys.

## Control plane (Cloudflare Worker + D1)

The existing registry (`registry/`) is deployed with Wrangler onto the Cloudflare zone `pocketweb.party`. It accepts only seven allowlisted, **Ed25519-signed metadata fields**:

```json
{
  "public_key": "<64 hex characters>",
  "sequence": 1,
  "issued": 0,
  "expires": 0,
  "direct": "https://owner-controlled-public-endpoint.example/",
  "onion": "",
  "signature": "<128 hex characters>"
}
```

No uploads, no R2, no HTML proxy or pages database. The worker validates freshness, refuses replayed sequence numbers, and expires records after a maximum six-hour lifetime. All upload-like endpoints return 405. The worker can expose a future optional **human-readable alias -> public-key** lookup, but aliases are *pointers*, not websites. DNS alone cannot reach an inaccessible mobile origin.

Publishing flow:

1. **Prepare:** user edits the real static site on the phone, stored in private app storage.
2. **Sign:** Rust computes a SHA-256 hash of each file and signs a versioned manifest using the phone's Ed25519 identity.
3. **Reachability check:** app tests a genuinely reachable connection route. A local-only address or a dormant phone is *not* public. No unverified green “Your phone is online” badge.
4. **Opt-in registration:** only after successful reachability checks, app submits signed, short-lived connection metadata to the Worker (not page bytes). Registration is renewed only while publishing remains enabled.
5. **Visit:** browser-compatible direct HTTPS origin serves files **from the phone**. A native PocketWeb viewer can try authenticated peer transport, then Tor Onion Service as fallback. Files and manifests are verified against a pinned publisher key.
6. **Unpublish:** stop the service, stop renewing the record and remove any voluntarily advertised alias. Existing registry entries expire; revocation should be added before public launch.

## Connectivity trade-offs

- **LAN** works on the same network, but doesn't make an internet site public.
- **Direct HTTPS** requires a real routable connection: appropriate port forwarding, IPv6 reachability and TLS, or an independently operated entrypoint. It often fails on carrier NAT.
- **P2P** can use WebRTC DataChannels or a QUIC-based connection between PocketWeb clients. Signaling can pass through Cloudflare **without storing site bytes**; NAT traversal needs STUN and sometimes a TURN relay. Standard browsers cannot automatically browse arbitrary WebRTC P2P pages through normal address-bar HTTP requests.
- **Tor** supports inbound Onion Services behind CGNAT but ordinary web browsers need a Tor-aware environment to read `.onion`. The Android app still needs a configured Tor service and a correctly mapped local HTTP server.
- **Relay** if ever offered must be opt-in, byte-forwarding only, rate limited and explicitly labeled; it uses bandwidth and is distinct from cloud hosting. Cloudflare Workers free tier should not be assumed a sustainable video streaming relay.

**Do not claim a `.pocket.web` URL is public until there is a domain under operator control, verified alias ownership and an implemented connection gateway.** The UI can show "Site saved on this phone", "Reachable on local network", "Public direct link verified", or "P2P link available", each according to actual checks. Presence in the registry is *not* reachability.

## Privacy and limits

Registration endpoints can disclose publisher public key, reachability method and network address to the service and directory visitors. Discoverability must be opt-in and private/unlisted sites must not register. A “link-only” mode is **not** access control. For genuinely private websites, encrypt files for authorized viewers and never announce them in a public directory.

Publish serves the signed files from the phone on the local network. A public site also keeps one WebSocket open from the Android foreground host service to `pocketweb.party`. That service is what stays awake when the screen is off. A browser service worker cannot hold this socket: it does not run with the screen off, and it cannot take the visitor's request. Cloudflare answers the socket’s protocol pings without running the Worker, so an idle phone does not spend the free request quota. A visit asks the phone for that one file and waits for the reply. D1 stores only the signed directory record. Link-only sites are not listed.

## Hard guardrails

- Registry requests with keys outside the signed metadata allowlist are rejected.
- HTML, CSS, JS, image, and video uploads to the registry are rejected.
- D1 table has only identity and reachability metadata, no blobs.
- No private signing keys, sensitive content, model prompts or pages are logged.
- Registry tests must ensure rejection of extra page-content fields even with an otherwise valid signature.
