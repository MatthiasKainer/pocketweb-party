# Security and privacy boundaries (PocketWeb PoC)

**Experimental. Not audited. Do not use for sensitive hosting yet.**

## Reporting a security problem

Please do not open a public issue. Write to us privately [on GitHub](https://github.com/MatthiasKainer/pocketweb-party/security/advisories/new) or by email to hello@psheets.fyi, with "PocketWeb" in the subject. Say what you did, what happened and which version you used (for a host: its address). Please test only with sites and hosts of your own.

A site that breaks the rules is not a security problem: use "Report abuse" at the bottom of its pages.

Only the latest version of the app and the `main` branch get fixes.

## What is protected

1. The publisher generates an Ed25519 private key in `state/identity.key`, using the OS secure random generator. The public key is in `state/identity.pub`.
2. `publish` signs a canonical BTreeMap-ordered JSON manifest with a format identifier, version, validity dates, publisher key and SHA-256 file hashes. The signing input uses domain separation.
3. A visitor must supply the publisher's pinned public key **via a trusted channel**, rather than accepting the first network key. Every manifest and file is verified before being served by the local gateway.
4. Accepted manifest sequences are persisted to reduce rollback attacks. Manifests expire. They are not a replacement for an authenticated source of latest-version information.
5. Both direct HTTPS and Tor Onion downloads must pass exactly the same verification.
6. A 256-bit bearer token may guard publication; it is never placed in a URL or sent as a CLI argument. Direct HTTP for visitors is restricted to loopback; remote access needs HTTPS or the Tor circuit.
7. Native AI output is treated as untrusted data. Editing plans only accept a narrowly defined JSON schema. HTML and CSS output is escaped or limited to known safe values. Publisher keys are never passed to LLM prompts.

## Known limitations

- **No security audit.** Never import real secrets or confidential files.
- **The pocketweb.party link is not end-to-end verified.** The directory accepts a phone's connection only with a record signed by its key in the last ten minutes, and serves that connection's files under `/s/<id>/` with scripts disabled. It rewrites links in HTML and CSS, so those bytes no longer match the signed manifest, and a browser does not check the manifest. Whoever runs the directory can change what visitors see.
- **No secure hardware keystore integration** (Android Keystore / Apple Secure Enclave). The private key is a local 0600 file; compromise of the device or its backups compromises identity.
- **Monotonic version storage is local only.** If a visitor loses state, older unexpired signed manifests may be accepted again.
- **Manifest expiration is 7 days.** Visitors need clocks with reasonable accuracy. Offline mirrors may stop working until owner republishes.
- **Editing plans are not full website code.** Limited to textual pages and constrained colors/font. This is intentional to avoid model-produced XSS.
- **A published site is public.** A public Wander console must be anonymously readable; private sites require token-authenticated clients and cannot be crawled as normal Wander nodes.
- **Tor is fallback, not default.** Direct transport may expose user and publisher IP addresses; Tor does not make direct traffic anonymous.
- **No true phone-to-phone NAT traversal.** Direct HTTPS requires routability (public endpoint/port-forward/VPN), while Tor works behind carrier NAT.
- **No iOS hosting integration yet.** iOS background execution and app sandbox restrictions mean a full iOS publisher requires native lifecycle and a Rust library build.
- **No robust transaction/rollback log on the publisher.** Publication during file edits may briefly fail until a new signed manifest is published. The client fails closed.
- **Local preview is deliberately unsigned** and loopback-only; never expose it or treat it as verified production content.
- **No bot-resistant public index and no distributed crawler.** The local search index is regenerated from site content and manually curated external links.

## Release checklist

- Get reproducible CI and end-to-end tests on Android and Linux.
- Fuzz URL parsing, manifest handling, HTML encoding and editing input validation.
- Audit Tor/proxy handling and denial-of-service exposure.
- Add hardware-backed identity storage, backup and key rotation.
- Add atomic publication snapshots and signed mirror policy.
- Run independent security review.
