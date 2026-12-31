const { attach } = require('./pages'), { DatabaseSync } = require('node:sqlite'), fs = require('node:fs'), path = require('node:path');

// Each entry upgrades the database by one version. Never edit an old entry; add a new one.
const STEPS = [`
CREATE TABLE source (id INTEGER PRIMARY KEY, browser_key TEXT NOT NULL, browser_name TEXT NOT NULL, profile_key TEXT NOT NULL, profile_name TEXT, path TEXT, exe TEXT,
  method TEXT NOT NULL CHECK (method IN ('file','connector','import','app')), engine TEXT, enabled INTEGER NOT NULL DEFAULT 0, schedule TEXT NOT NULL DEFAULT 'realtime',
  removal_rule TEXT NOT NULL DEFAULT 'keep' CHECK (removal_rule IN ('keep','ask','delete')), status TEXT NOT NULL DEFAULT 'ready', last_ok_at INTEGER, last_error TEXT, UNIQUE (browser_key, profile_key)) STRICT;
CREATE TABLE bookmark (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, url TEXT NOT NULL, url_key TEXT NOT NULL UNIQUE, host TEXT,
  title_browser TEXT, title_page TEXT, title_user TEXT, desc_browser TEXT, desc_page TEXT, desc_user TEXT, notes TEXT,
  added_at INTEGER, modified_at INTEGER, modified_from TEXT CHECK (modified_from IN ('browser','noticed','user')), favourite INTEGER NOT NULL DEFAULT 0,
  link_state TEXT NOT NULL DEFAULT 'unchecked', link_checked_at INTEGER, link_next_at INTEGER, link_fails INTEGER NOT NULL DEFAULT 0, link_fail_first INTEGER, page_checked_at INTEGER, trashed_at INTEGER) STRICT;
CREATE TABLE placement (id INTEGER PRIMARY KEY, bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, source_id INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  native_id TEXT NOT NULL, url_key TEXT NOT NULL, folder_path TEXT NOT NULL, position INTEGER, title TEXT, descr TEXT, tags TEXT NOT NULL DEFAULT '[]',
  added_at INTEGER, modified_at INTEGER, removed_at INTEGER, UNIQUE (source_id, native_id)) STRICT;
CREATE TABLE tag (id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE) STRICT;
CREATE TABLE bookmark_tag (bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tag(id) ON DELETE CASCADE, PRIMARY KEY (bookmark_id, tag_id)) STRICT;
CREATE TABLE collection (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES collection(id), name TEXT NOT NULL, query TEXT, position INTEGER) STRICT;
CREATE TABLE collection_item (collection_id INTEGER NOT NULL REFERENCES collection(id) ON DELETE CASCADE, bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, position INTEGER, PRIMARY KEY (collection_id, bookmark_id)) STRICT;
CREATE TABLE watch (bookmark_id INTEGER PRIMARY KEY REFERENCES bookmark(id) ON DELETE CASCADE, every_minutes INTEGER NOT NULL DEFAULT 1440, sensitivity TEXT NOT NULL DEFAULT 'normal',
  method TEXT, feed_url TEXT, etag TEXT, last_modified TEXT, content_hash TEXT, content_text TEXT, ignored_blocks TEXT, next_check_at INTEGER, last_check_at INTEGER, last_change_at INTEGER, failures INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'learning', notify INTEGER NOT NULL DEFAULT 1) STRICT;
CREATE TABLE page_change (id INTEGER PRIMARY KEY, bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, found_at INTEGER NOT NULL, summary TEXT, added_text TEXT, removed_text TEXT, notified_at INTEGER, seen_at INTEGER) STRICT;
CREATE TABLE sync_run (id INTEGER PRIMARY KEY, source_id INTEGER REFERENCES source(id) ON DELETE CASCADE, started_at INTEGER, finished_at INTEGER, trigger TEXT, result TEXT, added INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0, error TEXT, undone_at INTEGER) STRICT;
CREATE TABLE sync_change (id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES sync_run(id) ON DELETE CASCADE, kind TEXT NOT NULL, bookmark_id INTEGER, before_json TEXT, after_json TEXT) STRICT;
CREATE TABLE ignored (source_id INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE, native_id TEXT NOT NULL, url_key TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (source_id, native_id)) STRICT;
CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE INDEX b_host ON bookmark(host); CREATE INDEX b_added ON bookmark(added_at); CREATE INDEX p_bookmark ON placement(bookmark_id); CREATE INDEX w_next ON watch(next_check_at); CREATE INDEX b_link ON bookmark(link_next_at) WHERE link_next_at IS NOT NULL; CREATE INDEX b_page ON bookmark(id) WHERE page_checked_at IS NULL AND host IS NOT NULL;
CREATE INDEX c_run ON sync_change(run_id); CREATE INDEX c_bookmark ON sync_change(bookmark_id); CREATE INDEX pc_bookmark ON page_change(bookmark_id); CREATE INDEX i_key ON ignored(source_id, url_key);
CREATE VIRTUAL TABLE fts_words USING fts5(title, host, url, descr, notes, tags, folders, tokenize="unicode61 remove_diacritics 2");
CREATE VIRTUAL TABLE fts_parts USING fts5(title, url, descr, notes, tags, folders, tokenize="trigram", detail=full);
`, `
ALTER TABLE bookmark ADD COLUMN opened_at INTEGER; ALTER TABLE bookmark ADD COLUMN opens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE watch ADD COLUMN rule TEXT; ALTER TABLE watch ADD COLUMN rule_on INTEGER; ALTER TABLE watch ADD COLUMN price REAL; ALTER TABLE watch ADD COLUMN currency TEXT;
CREATE TABLE price_point (id INTEGER PRIMARY KEY, bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, at INTEGER NOT NULL, amount REAL NOT NULL, currency TEXT) STRICT;
CREATE INDEX pp_bookmark ON price_point(bookmark_id);
`, `
CREATE TABLE note (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, quote TEXT NOT NULL, block INTEGER NOT NULL, start INTEGER NOT NULL, comment TEXT, made_at INTEGER NOT NULL, changed_at INTEGER NOT NULL) STRICT;
CREATE INDEX n_bookmark ON note(bookmark_id);
CREATE TABLE reminder (bookmark_id INTEGER PRIMARY KEY REFERENCES bookmark(id) ON DELETE CASCADE, due_at INTEGER NOT NULL, told_at INTEGER) STRICT;
CREATE TABLE vault (id INTEGER PRIMARY KEY CHECK (id=1), salt BLOB NOT NULL, cost INTEGER NOT NULL, key BLOB NOT NULL) STRICT;
CREATE TABLE secret (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, hash TEXT NOT NULL UNIQUE, data BLOB NOT NULL, copy BLOB) STRICT;
CREATE TABLE hidden (hash TEXT PRIMARY KEY) STRICT;
CREATE TABLE pair (k TEXT PRIMARY KEY, data TEXT, gone INTEGER) STRICT;
`, `
ALTER TABLE bookmark ADD COLUMN link_why TEXT; ALTER TABLE bookmark ADD COLUMN link_to TEXT; ALTER TABLE bookmark ADD COLUMN link_ok_at INTEGER; ALTER TABLE bookmark ADD COLUMN link_told INTEGER; ALTER TABLE bookmark ADD COLUMN link_mute INTEGER NOT NULL DEFAULT 0;
UPDATE bookmark SET link_why='gone' WHERE link_state IN ('dead','failing'); CREATE INDEX b_problem ON bookmark(link_state) WHERE link_state IN ('problem','dead','moved');
CREATE TABLE repair (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('dup','move')), bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE, data TEXT NOT NULL, undone_at INTEGER) STRICT;
CREATE INDEX r_bookmark ON repair(bookmark_id); CREATE TABLE apart (k TEXT PRIMARY KEY) STRICT;
INSERT OR IGNORE INTO setting SELECT 's:links.every', '30' FROM setting WHERE key='s:links.monthly' AND value='true'; DELETE FROM setting WHERE key='s:links.monthly';
`];

class Db {
  constructor(file, steps = STEPS) {
    this.file = file; this.cache = new Map();
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.raw = new DatabaseSync(file);
    try {
      this.raw.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-8000; PRAGMA mmap_size=134217728');
      this.upgrade(steps); if (steps === STEPS) attach(this.raw, file);
    } catch (e) { this.close(); throw e; }
  }
  upgrade(steps) {
    const from = this.get('PRAGMA user_version').user_version;
    if (from > steps.length) throw Object.assign(new Error('This library was made by a newer version of the app.'), { code: 'NEWER' });
    if (from === steps.length) return;
    if (from > 0 && this.file !== ':memory:') { // a full copy first, so an upgrade can always be taken back
      this.upgradeBackup = `${this.file}.before-v${steps.length}`; fs.rmSync(this.upgradeBackup, { force: true });
      this.raw.prepare('VACUUM INTO ?').run(this.upgradeBackup);
    }
    // all steps together: either the whole upgrade happens or none of it
    this.tx(() => { for (let v = from; v < steps.length; v++) this.raw.exec(steps[v]); this.raw.exec(`PRAGMA user_version=${steps.length}`); });
  }
  stmt(sql) { let s = this.cache.get(sql); if (!s) { s = this.raw.prepare(sql); if (this.cache.size < 300) this.cache.set(sql, s); } return s; }
  get(sql, ...a) { return this.stmt(sql).get(...a); }
  all(sql, ...a) { return this.stmt(sql).all(...a); }
  run(sql, ...a) { return this.stmt(sql).run(...a); }
  tx(fn) {
    if (this.busy) return fn();
    this.raw.exec('BEGIN IMMEDIATE'); this.busy = true;
    try { const r = fn(); this.raw.exec('COMMIT'); return r; } catch (e) { try { this.raw.exec('ROLLBACK'); } catch {} throw e; } finally { this.busy = false; }
  }
  check() { return this.get('PRAGMA quick_check').quick_check === 'ok'; }
  close() { this.cache.clear(); try { this.raw.exec('PRAGMA optimize'); } catch {} try { this.raw.close(); } catch {} }
}
module.exports = { Db, STEPS };
