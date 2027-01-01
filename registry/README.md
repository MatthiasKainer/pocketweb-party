# PocketWeb Cloudflare registry

**Directory and relay. Never website hosting.** Your phone is the origin and keeps all HTML, CSS, photos and videos. The Worker stores strictly allowlisted signed metadata (publisher public key, sequence, timestamps, direct HTTPS and Onion origins, signature) and the opt-in directory listings described below. A visit to `/s/<id>/` is passed to the phone over the socket the phone opened, and the answer is kept at the edge for one minute. While the phone is off, the visitor gets a page that says the site is away and when the phone was last here. If the phone has given a push token and the Worker has the `FCM_SERVICE_ACCOUNT` secret (a Firebase service-account JSON), that page has a Knock button: `POST /s/<id>/knock` sends the phone one empty push, at most once in ten minutes per site. After a knock the page shows a loading bar that fills over those ten minutes, from the time the push was sent, with a changing line of text; when it is full the Knock button comes back. There is no R2 bucket and no pages upload API.

Workers Free + D1 Free can support modest traffic; free quotas still apply.

## Run your own host

Anyone can run this relay, and a site can move from one to another at any time (see "Moving" below). People enter the address of your relay in the app under the three dots, **Where my site is hosted**. A relay needs very little: pages stay on the phones.

### On Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MatthiasKainer/pocketweb-party/tree/main/registry)

The button copies this folder to your own GitHub account, makes the database and deploys. By hand it is, from `registry/`:

```sh
npm install
npx wrangler login
npm run deploy        # makes the database once, applies schema.sql, deploys; run it again for every update
npx wrangler secret put IP_SALT   # any long random text; addresses are only kept scrambled with it
```

Without a domain the relay runs at its `*.workers.dev` address, with long links only. With a domain on Cloudflare, open `wrangler.toml`: take the `#` off the two routes, put in your domain, and set `RELAY_HOST` to it. Short names (`anna.host.example`) also need a proxied DNS record: type `AAAA`, name `*`, content `100::`. `RELAY_OPERATOR`, `RELAY_CONTACT` and `RELAY_RULES` say who you are; people see that before they move to you. Who runs a relay for others is responsible for it under the law of their country, so put your legal notice at `RELAY_RULES`.

Domains your sites' owners bring (`OWN_DOMAINS = "on"`) need [Cloudflare for SaaS](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/): switch it on for your zone, set your relay's address as the fallback origin, add a route `*/*` for the zone, and give the Worker two secrets, `CF_ZONE_ID` and `CF_API_TOKEN` (a token that may edit "SSL and Certificates" of that zone). The relay then makes and removes the certificates itself.

### On any small server

With Docker, a domain, and ports 80 and 443 open:

```sh
cd registry/docker
cp .env.example .env    # fill in RELAY_HOST, IP_SALT and who you are
docker compose up -d
```

This runs the same Worker in [workerd](https://github.com/cloudflare/workerd), Cloudflare's open runtime, with SQLite files in the `data` volume, and [Caddy](https://caddyserver.com) in front. Point an `A` record for your domain and one for `*` to the server. Caddy gets a certificate for an address the first time it is opened, and only for the relay itself, short names that are taken and domains of its sites. Let's Encrypt gives a limited number of new certificates per domain and week, so a relay with very many new short names in one week needs a wildcard certificate instead. Update with `git pull && docker compose up -d --build`; back up the `data` volume.

Push messages that wake the app work only at pocketweb.party, because they belong to the app's own Firebase project. Elsewhere the phone keeps its connection open as usual, and what arrives while it is off waits for it.

### Moving, own domains, and what is signed

A site is its key: the id in `/s/<id>/` is the same at every host.

- `GET /.well-known/pocketweb` says what a relay is: address, who runs it, whether it has short names and takes domains. With `?site=<id>` also what it knows of that site; asked at a short name or a site's own domain, which site that is.
- `POST /v1/move` takes `{public_key, host, to, name, issued, signature}` for the host the site leaves (signed text `pocketweb-move-v1\n<public_key>\n<host>\n<to>\n<name>\n<issued>\n`). The relay asks the new host first and only believes it if the site is online there. From then on it sends visits, forms, short names and feeds on, and hands the signed note to followers (`/v1/versions`), whose phones check it against the site's key. An empty `to` takes the move back.
- `POST /v1/domain` takes `{public_key, domain, issued, signature}`. The domain says in its DNS which site it is for: TXT `_pocketweb.<domain>` = `pocketweb-site=<id>`. That record stays the same at every host; only the `CNAME` (or `A`) of the domain changes with a move.
- `GET /v1/host-ok?domain=` is for Caddy: whether an address leads anywhere here.
- Everything signed for a relay names it, so it is worthless at any other: `pocketweb-<kind>-v2\n<host>\n…`. The older `pocketweb-<kind>-v1\n…` means pocketweb.party and is taken only there.

Notes, knocks, hearts and listings work between sites at the same host. Following works across hosts.

## Example sites

`pocketweb.party/examples` shows ten invented sites, so there is something to look at and link to before a town has its own. The plans are in `tools/examples/sites.mjs`; `node tools/examples/build.mjs` turns them into pages with the app's engine and writes them, with a picture of each, to `src/examples/`. A test fails when the plans changed and the pages did not. Every page says that it is an example, the examples stay out of search engines and out of `/near`, and other relays do not have them.

## pocketweb.party

The relay at **pocketweb.party** has its own file, `party.wrangler.toml`. From `registry/`:

```sh
npm install
npm test
npx wrangler login
npm run deploy:party   # applies schema.sql (safe to repeat), then deploys
```

Plain `npx wrangler deploy` is for a relay of your own and leaves pocketweb.party alone. Below, `npm run name:party` is the operator's tool there; for your own relay it is `npm run name`.

Endpoints: `POST /v1/register` (signed metadata only, 60 a minute per address), `GET /v1/nodes/:id`, `GET /v1/nodes?limit=20&before=<unix>`, `GET /health`, `GET /s/<id>/<path>` (relay), and the WebSocket `GET /v1/attach?id=<id>`, which needs the signed record in an `X-Pocket-Record` header. Unsupported upload/content endpoints return HTTP 405. A nightly cron deletes rows that expired more than a day ago.

Each phone's Durable Object keeps thirty days of counts for the owner's dashboard: visitors, visits, visits per page, feed fetches, people who came by while the phone was away, and knocks. A visitor is a hash of address, browser, day and site that is thrown away the next day. The counts are sent to the phone over its socket and are not readable by anyone else.

**Daily budget and crawlers.** The free plan allows about 100,000 Worker requests a day for everything, so one site may use at most 5,000 relayed requests per UTC day, and 1,500 video slices on their own (a video view is about 50 slices); both are the constants `DAY_LIMIT` and `VIDEO_LIMIT` at the top of `src/index.js`. Only a request that reaches the phone is counted: pages kept at the edge, a phone that is away, knocks and guestbook notes are not. The count is in the site's Durable Object, in memory, and written to its storage every 25 requests and at the limit, so it costs about one storage write per 25 requests and never a D1 write. Worst case, an evicted object forgets up to 24 requests per budget; it never counts too many. Over the budget a visitor gets a small "resting until tomorrow (UTC)" page, status 429 with `retry-after`, and the phone is not asked. Today's use and the limits go to the phone with the stats (`stats.budget`); the dashboard mentions them from 80% on. There is no `npm run name:party -- busy`: listing the busiest sites would need a table written on every request. `GET /robots.txt` (at `pocketweb.party`, at every name, and at `/s/<id>/robots.txt`) is answered by the Worker, never the phone: indexing allowed, `Crawl-delay: 10`, the API, report, knock and sign paths disallowed.

**Bringing sites.** "Every site you bring makes yours bigger." The bar and the away page link to `https://pocketweb.party/?from=<site id>`; the landing page turns that into `pocketweb://brought?by=<id>` for the app (the app has no install referrer), and Settings has a "Who showed you PocketWeb?" field for pasting the address. The new site signs `pocketweb-brought-v1\n<public_key>\n<by>\n<issued>\n` and posts `{public_key, by, issued, signature}` to `POST /v1/brought` (same time window as a knock; 200 `{ok, by, link}`). Refused: a signer that is not published or removed, was first seen 14 or more days ago (`first_seen`), or already named a bringer (409, ever); `by` that is the signer, not published or removed; more than 3 credited sites a day per address (salted hash, `claim_log`, `who` = a hash with the `brought` prefix); the per-address rate limit under the key `brought:<ip>`. Each credited site that is not removed adds 1,000 requests and 300 video slices a day to the bringer, up to +10,000 and +3,000 (`BONUS_*` next to the limits). The Worker works the count out and hands it to the bringer's Durable Object (`/bonus`), which keeps it in its storage: when a site is credited, when the bringer's phone connects, and in the nightly cron for sites removed since; a visit never asks D1. `stats.budget` carries `limit`/`videoLimit` with the bonus, `brought` and `sites` (the latest ten links). Removing a site by hand (`block`) takes effect at the bringer's next connection or the nightly run; unblocking, at the next connection.

The relay now stores who brought whom, so that the bonus is earned by people and cannot be claimed twice: `brought` (new site id as key, its bringer, when; two ids and a time, never cleaned) and `first_seen` (site id and first time seen, set once; the nightly cleanup only deletes `nodes` and old `claim_log` rows, so neither is lost when a site's row expires). `npm run name:party -- brought <site id>` lists the sites a site brought and who brought it.

**Guestbook.** A note is signed by the site that leaves it: `POST /v1/guest` takes `{public_key, site, issued, name, text, signature}` (signed text `pocketweb-guest-v1\n<public_key>\n<site>\n<issued>\n<name>\n<text>\n`, `issued` within the same window as a name claim). The signer must have a published site that is not removed; the target must not be removed or the signer itself. Limits: the per-address `REGISTER_LIMIT` and 20 notes a day per signing site (`claim_log`, `who` = `guest:<id>`). The relay adds the backlink itself (`<name>.pocketweb.party` or `/s/<id>/`) and passes the note over the phone's socket. While the phone is away the site's Durable Object keeps the last 20 notes, like knocks and call-back requests, and hands each over as the same `guest` message when the phone connects, then forgets them (200 `{ok, held: true}`); a target the relay never saw (`first_seen`) is refused with 404. `GET /s/<id>/sign` (and `/sign` at a name) is the page that explains why notes are signed by sites, opens the app with `pocketweb://sign?site=<id>`, and leads a visitor without a site to the front page. `GET /follow?site=<id>` is the same for "Follow this site" in the bar: what following is, `pocketweb://follow?site=<id>`, the site's `feed.xml` for news readers.

**Call back requests.** A site with the "Ask for a call back" section has a form that posts to `/callback` at its name or `/s/<id>/callback`. The Worker takes `name` (40 characters), `contact` (80) and `message` (500) as a plain form, strips control characters, ignores a filled honeypot field (`website`) without delivering it, and refuses removed sites (410) and sites it has no record of (503). Limits: the per-address `REGISTER_LIMIT` under the key prefix `callback:` and 30 requests a day per site (`claim_log`, `who` = `callback:<id>`). The request goes to the site's Durable Object, which hands it to the phone over the socket, or keeps at most 20 until the phone connects and then forgets them. The relay writes it to no table and no log. The phone keeps up to 100 in a file of its own and the dashboard lists them with a call or reply link and Delete.

**Near you (the directory).** This is the one place the relay stores words an owner wrote, besides the away line (which only lives in the site's Durable Object): a listing is a category from a fixed list of 25, a country code, a town (2 to 40 characters, as typed), one line (up to 80) and the site's title (up to 60), in the D1 table `listings`, one row per site, written only when the owner turns "List my site in the directory" on in the app. The app says so on its form: "This is stored by the directory so people can find you". No coordinates, no street address. `POST /v1/listing` takes `{public_key, issued, category, country, town, line, title, signature}`, signed text `pocketweb-listing-v1\n<public_key>\n<issued>\n<category>\n<country>\n<town>\n<line>\n<title>\n` (same time window as a name claim); a signature with an empty category (and empty country, town, line and title) removes the listing. The signer must have a published site that is not removed. Limits: the per-address `REGISTER_LIMIT` under the prefix `listing:` and 5 changes a day per site (`claim_log`, `who` = `listing:<id>`). The relay works out `town_key` itself (lowercase, accents folded, punctuation and extra spaces removed, words joined by hyphens: "Sankt  Pölten!" is `sankt-polten`); the index is `(country, town_key, category)`.

The pages are made by the Worker from D1 and never ask a phone: `/near` (a form for country and town, and the 30 towns with most listings), `/near/<CC>/<town_key>` (categories with counts, then the listings grouped by category with the title linked to the site's short address or else its long one, the line, and a Report link; `?c=<category>` narrows it, `?page=N` pages at 50). A visitor's other spellings of the town are redirected to the normal one. Everything is escaped. The pages say `cache-control: public, max-age=120`; they are not kept at the edge, so a removed site is gone from the next page view. "Open today" is not shown: the away status lives in each site's Durable Object and reading it would wake one per listing on every view. A listing of a removed site (`blocked`) is never shown, and the nightly job deletes it. A listing is hidden when its site was last seen more than 30 days ago and deleted after 90. D1 keeps a site's last sighting only in `nodes.issued`, and those rows are deleted a day after they expire, so the column `listings.seen` is set when the listing is made and raised from `nodes.issued` by the nightly job. `robots.txt` allows `/near`. The operator: `npm run name:party -- listings [town]` and `npm run name:party -- unlist <site id>`; `block` also deletes the listing.

**Short names.** A site can take `<name>.pocketweb.party` (3 to 32 small letters, digits or hyphens; first come, one name per site). The phone signs the name with its site key and sends it to `POST /v1/name`; `GET /v1/name/<name>` says whether a name is free. A visit to the name is relayed like `/s/<id>/`, which keeps working. Two things are needed once on the Cloudflare zone:

```sh
npm run deploy:party   # adds the `names` table
```

and one proxied wildcard DNS record, so every name reaches the Worker: type `AAAA`, name `*`, content `100::`, proxy on. The route `*.pocketweb.party/*` is in `party.wrangler.toml`. Cloudflare's free certificate covers `*.pocketweb.party`, one level deep.

The operator can move names by hand, for a trademark or an abandoned name. The phone that held the name sees its long link again the next time the app opens, and a visit changes over at once (pages already at the edge for up to a minute):

```sh
npm run name:party -- who cocacola
npm run name:party -- give cocacola <site id>   # the 64 characters after /s/ in that site's long link
npm run name:party -- hold cocacola             # nobody can take it
npm run name:party -- free cocacola
```

**Abuse protection.** Visitors can report a site at `GET /report?site=<id>` (a form; `POST /v1/report` stores it in `reports`, with a salted hash of the reporter's address, never the address). `/terms` says what is not allowed. Short names that equal a brand, bank, payment, government or account word in `src/protected.js` (or contain a brand of 5+ letters as a hyphen-separated part, like `paypal-login`) cannot be claimed, but `give` still assigns them. A name claim needs a site the registry has heard of, and one address can claim 3 new names a day (counted in `claim_log`). Relayed HTML pages get a small bar (make your own website, follow this site, report abuse) and an `og:url`; the edge keeps the rewritten page.

**Edge copies.** A file (a name with an extension other than `.html`) is kept at the edge for a minute under its own address and a browser may keep it for a minute. A page (`/`, `.html`, or no extension) is kept under its address plus the site's version: the phone sends `site` (when its plan, `site/index.html` or signature last changed, in milliseconds) in its `status` message on connect, whenever the site changes (a post, a guestbook change, publishing) and otherwise at its next socket turn, and the Durable Object keeps it (`GET phone-link/here` answers `{here, v}`). With a version the copy lasts ten minutes, without one a minute. While no phone is connected no copy is used, so a visitor gets the away page and the knock rather than an old page. Browsers are told `no-cache` for pages, so a reload always asks the relay (which answers from the edge copy without asking the phone).

Once, and again whenever `schema.sql` changes (it is safe to re-run), add the tables `reports`, `blocked` and `claim_log`, and set the salt for the address hashes:

```sh
npm run deploy:party
npx wrangler secret put IP_SALT --config party.wrangler.toml   # any long random string
```

Reports and removals:

```sh
npm run name:party -- waitlist                      # the waiting list: counts by phone, then email, number and when
npm run name:party -- reports                       # most reported sites first (with how many people), then the latest reports
npm run name:party -- block <site id> [reason]      # stop relaying it (410 "removed"), refuse its register/attach/name; its name is held back
npm run name:party -- unblock <site id>             # relay it again; its name stays held until you `free` it
```

Advertisements expire after at most six hours. Writes require monotonically increasing per-node sequence numbers. The publisher must explicitly opt into public registration: even signed direct/Onion reachability metadata can reveal a user's location or network address.

The registry does **not** implement NAT traversal, TURN, WebRTC signaling or DNS for a person's own domain. A phone that registers its own `direct` origin must be reachable there; only the `https://pocketweb.party/s/<id>/` address is relayed. See [Phone-first publishing architecture](../docs/PHONE_FIRST_PUBLISHING.md).

**Waiting list.** The front page (`src/landing.js`) asks for an email, an optional mobile number (kept as an empty string without one) and the kind of phone, and `POST /waitlist` keeps them in the D1 table `waitlist`. This is personal data held by the directory: it is used only to tell people when the app is ready, `POST /waitlist/leave` deletes a row at once, and rows should be deleted once a person has been invited.
