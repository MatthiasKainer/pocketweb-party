CREATE TABLE IF NOT EXISTS nodes (
 id TEXT PRIMARY KEY,
 public_key TEXT NOT NULL,
 sequence INTEGER NOT NULL,
 issued INTEGER NOT NULL,
 expires INTEGER NOT NULL,
 direct TEXT NOT NULL,
 onion TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nodes_expiry ON nodes(expires);
CREATE INDEX IF NOT EXISTS idx_nodes_listing ON nodes(issued DESC);
-- A site's short name: <name>.pocketweb.party. One name per site, first come.
CREATE TABLE IF NOT EXISTS names (
 name TEXT PRIMARY KEY,
 id TEXT NOT NULL UNIQUE,
 claimed INTEGER NOT NULL
);
-- Reports from visitors. `reporter` is a salted hash of the address, never the address.
CREATE TABLE IF NOT EXISTS reports (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 site TEXT NOT NULL,
 reason TEXT NOT NULL,
 note TEXT NOT NULL,
 created INTEGER NOT NULL,
 reporter TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_site ON reports(site, created DESC);
-- Sites the operator removed. They are never relayed, registered or given a name.
CREATE TABLE IF NOT EXISTS blocked (
 id TEXT PRIMARY KEY,
 reason TEXT NOT NULL,
 created INTEGER NOT NULL
);
-- New names claimed per address (salted hash) per day, for the daily limit.
CREATE TABLE IF NOT EXISTS claim_log (
 who TEXT NOT NULL,
 day TEXT NOT NULL,
 n INTEGER NOT NULL,
 PRIMARY KEY (who, day)
);
-- When a site was first seen. Set once; the nightly cleanup of `nodes` leaves it, so a re-registration does not make a site new.
CREATE TABLE IF NOT EXISTS first_seen (
 id TEXT PRIMARY KEY,
 first INTEGER NOT NULL
);
-- Sites that were here before this table are not new.
INSERT OR IGNORE INTO first_seen (id,first) SELECT id,0 FROM nodes WHERE length(id)=64;
INSERT OR IGNORE INTO first_seen (id,first) SELECT id,0 FROM names WHERE length(id)=64;
-- Who brought whom: a new site names the site that showed it, once (the signer is the key). Never cleaned.
CREATE TABLE IF NOT EXISTS brought (
 site TEXT PRIMARY KEY,
 bringer TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_brought_bringer ON brought(bringer, created DESC);
-- The directory "near you": one row per listing site, written by the owner and signed by the phone. `town_key` is the town folded to lowercase without accents or punctuation, words joined by hyphens. `seen` is when the site was last known to be online (kept from `nodes`, whose rows expire after a day).
CREATE TABLE IF NOT EXISTS listings (
 id TEXT PRIMARY KEY,
 category TEXT NOT NULL,
 country TEXT NOT NULL,
 town TEXT NOT NULL,
 town_key TEXT NOT NULL,
 line TEXT NOT NULL,
 title TEXT NOT NULL,
 updated INTEGER NOT NULL,
 seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listings_town ON listings(country, town_key, category);
-- A listing's other towns (up to two more: "Leeds, Bradford"), so the directory finds it under each. Replaced with the listing, deleted with it.
CREATE TABLE IF NOT EXISTS listing_towns (
 id TEXT NOT NULL,
 town TEXT NOT NULL,
 town_key TEXT NOT NULL,
 PRIMARY KEY (id, town_key)
);
CREATE INDEX IF NOT EXISTS idx_listing_towns_key ON listing_towns(town_key);
-- Sites whose owner took them off the internet ("Take my site off the internet" in the app), since when. The directory leaves their listing out; the row goes when the site is back.
CREATE TABLE IF NOT EXISTS offline (
 id TEXT PRIMARY KEY,
 since INTEGER NOT NULL
);
-- The waiting list from the front page: who to tell when the app is ready. A row is deleted when the person leaves the list.
CREATE TABLE IF NOT EXISTS waitlist (
 email TEXT PRIMARY KEY,
 phone TEXT NOT NULL,
 device TEXT NOT NULL,
 brought_by TEXT,
 created INTEGER NOT NULL
);
-- Sites that moved to another relay: the note their owner signed. Visits, short names and followers are sent on. Kept until the site comes back.
CREATE TABLE IF NOT EXISTS moves (
 id TEXT PRIMARY KEY,
 public_key TEXT NOT NULL,
 host TEXT NOT NULL,
 to_host TEXT NOT NULL,
 name TEXT NOT NULL,
 issued INTEGER NOT NULL,
 signature TEXT NOT NULL
);
-- A domain of the owner's own, one per site. The domain's TXT record says which site it is for.
CREATE TABLE IF NOT EXISTS domains (
 domain TEXT PRIMARY KEY,
 id TEXT NOT NULL UNIQUE,
 claimed INTEGER NOT NULL
);
