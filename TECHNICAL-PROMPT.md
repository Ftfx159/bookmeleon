# Bookmark Saver for Windows: technical prompt (build specification)

| | |
|---|---|
| Working name | Bookmark Saver (final name is open, see section 20) |
| Owner | FTFX Tech Solutions |
| Platform | Windows 10 and Windows 11, 64-bit |
| Output | One `.exe` installer |
| Spec version | 1.0, 30 December 2026 |
| Status | Approved for building on 30 December 2026. Design approved. Stages 1 to 5 built and tested on made-up data. Stage 6 prepared, not run (section 18). |

## How to use this document

Give this whole file to a developer or an AI coding tool. It is the full brief.

- **MUST** means required for version 1. **SHOULD** means do it unless there is a written reason. **LATER** means do not build it now.
- Build in the order of section 18. Do not start a stage until the tests of the stage before it pass.
- Facts marked **[checked]** were read in official documentation or source code on 30 December 2026 (section 21). Facts marked **[verify]** come from general knowledge or third-party reports. Prove them in stage 0 before relying on them.
- If a fact turns out to be wrong, stop, write down what you found, and change this spec before writing code around it.

---

## 1. Goal and users

**Goal.** One place on the PC that collects the bookmarks of every browser, keeps itself up to date, finds any bookmark at once, and tells the user when a saved website has changed.

**Users**

- People who use more than one browser or browser profile and lose track of what they saved.
- Office workers, researchers, students and small businesses who keep hundreds or thousands of links.
- Worldwide audience. No country, currency or date format may be assumed.

**What the owner asked for, and where it is covered**

| Request | Section |
|---|---|
| Detect every installed browser automatically | 4 |
| Automatic sync, with a choice of browsers | 5 |
| Real time, daily or a chosen schedule | 5.5 |
| Website name, link, description, date added, date modified | 6 |
| Direct search across everything saved | 7 |
| Add links inside the software | 8 |
| Notify when a saved website changes; click opens it | 9, 10 |
| Extra professional features | 2 |
| `.exe` installer | 16 |

**Principles**

1. Bookmarks stay on the user's PC. No account, no cloud, no tracking.
2. The app never writes into a browser's files.
3. Losing data is the worst possible bug. When unsure, keep the bookmark and ask.
4. Say plainly what the app cannot do.

---

## 2. Features

### Version 1

| Area | Features |
|---|---|
| Browsers | Automatic detection, all profiles, status per browser, turn each profile on or off, add a folder by hand for portable browsers |
| Sync | Real time, every N hours, daily at a time, or manual, set per browser; "Sync now"; sync history with undo |
| Browser connector | Small companion extension for Chromium browsers (section 5.3) |
| Library | Name, link, description, dates, browser, folder, notes, tags, collections, favourites |
| Adding | Add one link, paste many links, drag and drop, import HTML, CSV or JSON |
| Search | Instant search, filters, saved searches (smart folders), quick-search window with a keyboard shortcut |
| Website changes | Watch a bookmark, folder or collection; see what changed; Updates page |
| Notifications | Windows notifications, click opens the website, quiet hours, grouping |
| Clean-up | Duplicate finder, dead-link checker, "removed in browser" review |
| Data | Export to HTML, CSV and JSON; automatic local backups; restore |
| App | One light design, no dark mode (owner decision, 2026-12-31); tray icon; start with Windows (asked, not assumed); English (US, default), Japanese, Korean, German and French |

### Added in 0.2.0 (owner's request, 30 December 2026)
| Feature | Rule |
|---|---|
| Overview | Start page with counts, bookmarks per month, recent, forgotten, most saved websites and tidy-up |
| Offline copies | Text only, in a separate `pages.db`, searchable in every script, not in the daily backup. An error page never replaces a good copy |
| Price alert | Reads only published shop data (JSON-LD or meta tags), never guesses from the text. Any drop, or at or below a chosen price |
| Word alert | A word or phrase appears or disappears |
| Related bookmarks, suggested tags | Counted on the PC, no AI service. Shows nothing rather than something wrong |
| Forgotten | Saved more than 6 months ago and not opened from this app for 6 months |
| Web archive | Opens the archived page of a link when the user clicks |
| Website icons | Only from the website itself, and can be switched off |
| Also | Cards view, open up to 20 at once, export as a shareable page |

### Added in 0.3.0 (owner's request, 30 December 2026)

- **Page history:** at most one version a day, 30 per page, and only when three or more words or the heading changed. Comparison by paragraph. `src/engine/pages.js`.
- **Highlights and notes:** stored as the quoted words with a place hint, found again after the page changes. Searchable, and part of the JSON export. `src/engine/notes.js`.
- **Reminders:** told once, wait for quiet hours, shown even when change notifications are off. More than three at once become one message.
- **Private collection:** scrypt (N = 2^17) and AES-256-GCM, each entry bound to its own ID. Moving a bookmark in rewrites the database files so that nothing readable stays in them. A hash of the link stops the browser sync from bringing it back. Locks when the window closes, when Windows locks or sleeps, and after 1 to 60 minutes. `src/engine/vault.js`.
- **Sync through a folder:** each PC writes only its own `bookmark-saver-<id>.sync` (gzipped JSON) and reads the others. For each part of a bookmark the latest change wins. Deleting for good on one PC moves the bookmark to Trash on the other. Private bookmarks are never included. Not encrypted, and the app says so. `src/engine/pair.js`.

### Later (do not build now)

- Writing changes back to browsers through the connector.
- Connector for Firefox, for faster updates than file reading.
- Watching pages built only by scripts.
- Encryption of the whole database (0.3.0 encrypts only the private collection), and password-protected backups.
- Shared team collections, central settings for IT departments.
- More languages, including right-to-left ones. Version 1 layout MUST already use logical CSS properties so this needs no redesign.

---

## 3. Technology

| Part | Choice | Reason |
|---|---|---|
| App shell | Electron, latest stable. 45.8.3 on the day of writing, with Node 24.24 **[checked]** | Same technology as the owner's Resource OS app, so its build and test process can be reused. Good notification, tray and shortcut support. |
| Language | Plain JavaScript with JSDoc types, checked by `tsc --noEmit` | No build step, easy to read and audit |
| Interface | Plain HTML and CSS, no framework | Small, fast, and matches the existing app |
| Database | SQLite through Node's built-in `node:sqlite` | No native module to compile. It is a "release candidate" in Node 24 and marked stable in Node 27 **[checked]**. Keep all calls in one file so it can be swapped. |
| Search | SQLite FTS5, including the `trigram` tokenizer | Works in Node 24.20 on Windows **[checked]**. Stage 0 MUST repeat this check inside Electron itself. |
| HTML parsing | `parse5` (MIT) | Standards-based and never runs page scripts |
| Connector | Manifest V3 browser extension | The official way to read bookmarks |
| Connector bridge | Small C# program for .NET Framework 4.8 | Browsers start a program and talk to it through standard input and output. A tiny separate program avoids starting Electron each time and lets Electron's `runAsNode` fuse stay off. |
| Installer | `electron-builder` with NSIS, per user | No administrator rights needed |

**Why not something else.** .NET with WinUI would use less memory, but would share nothing with the existing app. Tauri is smaller, but needs Rust and a second skill set. If memory use becomes the main complaint, look at this again.

**Dependencies.** Keep runtime dependencies to a minimum; `parse5` should be the only one. Permissive licences only (MIT, BSD, ISC, Apache-2.0). No GPL, LGPL or AGPL code, including copied fragments.

### 3.1 Processes

```
Browser + connector ──► bridge.exe ──► named pipe ──┐
Browser files (read only) ──► reader ───────────────┤
                                                    ▼
UI window ◄── checked IPC ──► main process ──► engine process ──► SQLite
                                                    │
                                                    ▼
                                         fetcher process ──► websites
```

- **Main**: windows, tray, notifications, shortcuts, opening links. No heavy work.
- **Engine** (Electron utility process): database, sync, search, scheduler. The only process that touches the database.
- **Fetcher** (separate utility process): downloads and parses web pages. It has no database access. If a hostile page crashes it, it restarts and nothing else is affected.
- **UI**: sandboxed, no Node access. It is closed, not hidden, when the user closes the window, to free memory.

---

## 4. Browser detection

"Every browser" is reached by combining three methods. No method alone is enough.

### 4.1 Methods

1. **Registry.** Read the subkeys of `Software\Clients\StartMenuInternet` **[checked: Microsoft documents this for HKCU and HKLM]** in:
   - `HKEY_CURRENT_USER`
   - `HKEY_LOCAL_MACHINE`, both the 64-bit and the 32-bit (WOW6432Node) view

   Take the display name, icon and `shell\open\command` program path. Check that the program exists. Merge entries that point to the same program.
2. **Known data folders.** A table in `browsers.json` lists the data folder of each known browser (4.2). This finds browsers with no registry entry, and says which engine each uses.
3. **Pattern scan.** Look for unknown Chromium browsers under `%LOCALAPPDATA%` and `%APPDATA%`, at most three levels deep. A folder counts only if it has `Local State` **and** a profile folder containing `Preferences` **and** one of the bookmark files in 5.2. Skip folders named `EBWebView`, which belong to ordinary apps.

Run detection at start, every 10 minutes, after sleep, when the user opens the Browsers page, and when the connector reports from an unknown browser. A newly found browser is shown to the user. It is not synced until the user agrees. Choosing real time at the first start is that agreement for later browsers too (setting `sync.auto`, can be switched off); a browser that was switched off stays off.

### 4.2 Known browsers

| Browser | Data folder | Engine |
|---|---|---|
| Chrome (also Beta, Dev, Canary) | `%LOCALAPPDATA%\Google\Chrome\User Data` (`Chrome Beta`, `Chrome Dev`, `Chrome SxS`) **[checked]** | Chromium |
| Chromium | `%LOCALAPPDATA%\Chromium\User Data` **[checked]** | Chromium |
| Edge (also Beta, Dev, Canary) | `%LOCALAPPDATA%\Microsoft\Edge\User Data` **[verify]** | Chromium |
| Brave | `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\User Data` **[verify]** | Chromium |
| Vivaldi | `%LOCALAPPDATA%\Vivaldi\User Data` **[verify]** | Chromium |
| Opera, Opera GX | `%APPDATA%\Opera Software\Opera Stable`, `Opera GX Stable`; bookmarks in `Default`, or directly in the folder on older installations **[verify]** | Chromium |
| Firefox | `%APPDATA%\Mozilla\Firefox`, plus the Microsoft Store package folder **[verify]** | Firefox |
| LibreWolf, Waterfox, Zen, Floorp | Own folders under `%APPDATA%` **[verify]** | Firefox |

### 4.3 Profiles

- Chromium: every folder in the data folder that holds `Preferences`. Take the friendly name from `profile.info_cache` in `Local State`.
- Firefox: every profile in `profiles.ini`, plus every folder in `Profiles` that contains `places.sqlite`.
- Skip guest and system profiles.

### 4.4 Status shown to the user

| Status | Meaning |
|---|---|
| Ready | Bookmarks can be read now |
| Connector needed | Found, but its bookmark file is encrypted, missing or out of date |
| Connected | The connector is working |
| Manual import | Found, but uses a format the app cannot read. Show the steps to export an HTML file. |
| Off | The user chose not to sync it |

Never hide a browser the app cannot read. Tor Browser is listed as "Not read, to protect your privacy" and is never opened.

---

## 5. Sync

### 5.1 Important finding: Chrome is encrypting its bookmark file

An app that only reads browser files will soon stop working with Chrome.

- Chromium now has encrypted bookmark files, `EncryptedBookmarks2` and `EncryptedAccountBookmarks2`, beside the readable `Bookmarks` and `AccountBookmarks` **[checked]**.
- The change has stages. First both files are written. In the last stage only the encrypted file is written and **the readable file is deleted** **[checked]**.
- Chrome 159, the stable version today, writes both by default **[checked]**.
- A field report from 21 December 2026 says Chrome 161 beta no longer writes the readable file **[verify]**. Chromium's trial settings list the last stage for Windows **[checked]**. Google can switch stages remotely, so the version number alone does not tell you the stage.
- Chrome 161 is scheduled for early stable on 6 January 2027 and stable on 19 January 2027 **[checked]**. Other Chromium browsers can follow at any time. Reports say recent Brave versions already did **[verify]**.

**Decision.** The app MUST NOT try to decrypt these files. That is the behaviour of password-stealing malware, security software would rightly block it, and it goes around a protection the browser put there on purpose. The official way is a browser extension that uses the bookmarks API. So:

| Browser type | Main method | Second method |
|---|---|---|
| Chromium | **Connector extension** | Read the `Bookmarks` file while it exists and is current |
| Firefox | Read a copy of `places.sqlite` | HTML import |
| Anything else | HTML import | none |

### 5.2 Reading files

**Rules for all browsers**

- Open for reading only, sharing access so the browser is never blocked. Never create, change, rename or lock anything in a browser folder.
- Read only bookmark data. Never open cookies, passwords or the encrypted files.
- Watch the profile **folder**, not the file, because browsers save by replacing the file.
- After a change, wait until size and modified time are unchanged for 1 second, then read. Chromium itself waits 2.5 seconds before saving **[checked]**.
- If the content is not valid, retry after 1, 3 and 10 seconds, then keep the old data and report it.
- File watching can miss events. A safety check MUST also compare size and time every 5 minutes while real time is on.

**Chromium `Bookmarks` and `AccountBookmarks`** (JSON) **[checked]**

- Walk every entry under `roots`: `bookmark_bar`, `other`, `synced`, and any extra ones a browser adds. Skip trash folders.
- Fields: `guid`, `id`, `type`, `name`, `url`, `date_added`, `date_last_used`; `date_modified` **on folders only**.
- Times are text holding microseconds since 1 January 1601 UTC. Convert with BigInt: `unixMs = value / 1000 - 11644473600000`. Treat `0` as unknown.
- Read both files when both exist and combine them.

**Stale file check (MUST).** The readable file cannot be trusted if either is true:

- an encrypted bookmark file exists and is more than 10 minutes newer than the readable one, or
- the readable file has disappeared while the profile still exists.

Then set the status to "Connector needed", keep everything already saved, and **do not mark anything as removed**.

**Firefox `places.sqlite`**

- Firefox uses write-ahead logging **[checked]**, so recent changes may be only in `places.sqlite-wal`.
- Copy `places.sqlite` and `places.sqlite-wal` to a private temporary folder. If either changed during the copy, start again. Open the copy, run `PRAGMA quick_check`, read, then delete the copy at once, also after an error. The file also contains browsing history: never read it, log it or keep it.
- Tables: `moz_bookmarks` (`type`, `fk`, `parent`, `position`, `title`, `dateAdded`, `lastModified`, `guid`) joined to `moz_places` (`url`, `description`) **[checked]**. Times are microseconds since 1970 **[verify]**.
- Items under the tags root are tags, not bookmarks. Import them as tags.
- Firefox writes to this database during normal browsing. Read it at most once every 60 seconds.

### 5.3 The connector (Chromium browsers)

**Extension**

- Manifest V3. Permissions: `bookmarks`, `nativeMessaging`, `storage`, `alarms`. **No** website access, no content scripts, no remote code. Off in private windows.
- The `bookmarks` permission technically allows changes too. There is no read-only version. Version 1 MUST contain no call that creates, changes, moves or removes a bookmark, and an automated test MUST prove that.
- It sends the whole tree on connecting and shortly after every bookmark event, and the app compares it. This is simpler and safer than sending single changes, and was fast enough in tests with 2,500 bookmarks (events: `onCreated`, `onChanged`, `onMoved`, `onRemoved`, `onChildrenReordered`, `onImportEnded` **[checked]**). It sends the whole tree again every 6 hours and after an import.
- The API gives times in milliseconds: `dateAdded`, `dateLastUsed`, and `dateGroupModified` for folders **[checked]**. There is **no modified date for a single bookmark**.
- It makes a random ID for its own installation, so profiles can be told apart. It cannot see the profile name. The app matches it to a detected profile by comparing bookmarks, and asks the user if unsure.

**Bridge**

- Registered under `HKEY_CURRENT_USER\Software\Google\Chrome\NativeMessagingHosts` **[checked]** and `...\Microsoft\Edge\NativeMessagingHosts` **[checked]**. Edge also looks in the Chrome and Chromium keys **[checked]**. Where Brave, Vivaldi and Opera look is **[verify]**.
- `allowed_origins` lists only our own extension IDs. Wildcards are not possible **[checked]**.
- It only passes messages between the browser and the app's named pipe. It has no network code and writes no files.
- The pipe has a random name and a secret, both kept in the user's own app folder. Every message is checked against a schema and a size limit. Large trees are sent in parts, below the browser's message limits.
- If the app is closed, the extension tries again later, slowly. Nothing is lost, because it sends the whole tree when it reconnects.

**How users get the extension.** Windows versions of Chrome accept extensions only from the Chrome Web Store, not from a local file **[checked]**. The app cannot install it silently, and must not try.

| Way | Cost | Works for |
|---|---|---|
| Microsoft Edge Add-ons store | No registration fee **[checked]** | Edge |
| Chrome Web Store | One-time registration fee **[checked]**, reported as 5 US dollars **[verify]** | Chrome, Brave, Vivaldi and most others |
| "Load unpacked" in developer mode | Free | All, but it takes several steps and the browser may show a warning |

Version 1 MUST include the unpacked extension with a clear step-by-step guide, so it works with no spending. Store publishing is an owner decision (section 20).

**Handover.** When the connector takes over a profile that was read from a file, match the bookmarks by link, date added and folder. No duplicates may appear and nothing may be marked as removed because of the switch.

### 5.4 Comparing and saving

For each profile, compare the new tree with the last one:

| Change in the browser | In the app |
|---|---|
| New bookmark | Added |
| Name, link or folder changed | Updated, and the app's "date modified" is set |
| Moved | Folder updated |
| Deleted | **Kept, marked "Removed in browser"** with the date (default). The user can choose "ask me" or "also delete here, with undo". |
| Came back | The mark is taken away |

- **Mass-removal guard (MUST).** If one sync would mark more than 20 bookmarks *and* more than 25% of a profile as removed, stop and ask. This protects against damaged files, a reset profile or a format change.
- Match by the browser's own ID (`guid` or connector ID) first, then by link, date added and folder.
- Each sync is one database transaction. It is saved completely or not at all.
- What the user writes in the app (name, description, notes, tags) always wins over the browser's version. The browser's value is still kept and can be restored.
- Two syncs of one profile never run together.

**History and undo.** Every sync stores what it added, changed and marked. "Undo" reverses one sync in the app only, never in the browser. An undone change is remembered, so the next sync does not repeat it. Keep 90 days.

### 5.5 When sync runs

Per browser: **Real time** (default), every 1, 3, 6 or 12 hours, daily at a chosen local time, or manual.

- If the PC was off or asleep at the set time, run once soon after it is back.
- Real time needs the app running in the tray. On first run, ask about starting with Windows. If the user says no, explain that syncing happens only while the app is open.

---

## 6. Data

### 6.1 The five required fields

| Field | Where it comes from |
|---|---|
| Website name | User's text, else the browser's bookmark name, else the page title, else the domain |
| Link | The browser or the user |
| Description | User's text, else one the browser already has, else the page's `description` or `og:description`, else empty. **Never invented.** |
| Date added | The browser's date. For links added in the app, the time of adding. |
| Date modified | See below |

**Say this openly in the app and its help:**

- Chromium stores no modified date for a single bookmark, and no page description. Firefox has a modified date.
- For Chromium the app records the time **it noticed** a change. Bookmarks changed before installation show "Not recorded by the browser".
- "Date modified" is about the bookmark. "Website last changed" is a separate field, about the page.
- Getting a description means contacting that website. The user is asked first (section 13).

### 6.2 Tables

One bookmark is one link. The same link in three browsers is one bookmark with three placements.

```sql
-- Times are INTEGER Unix milliseconds, UTC. NULL means unknown.
CREATE TABLE source (            -- one browser profile
  id INTEGER PRIMARY KEY, browser_key TEXT NOT NULL, browser_name TEXT NOT NULL,
  profile_key TEXT NOT NULL, profile_name TEXT, path TEXT,
  method TEXT NOT NULL CHECK (method IN ('file','connector','import','app')),
  enabled INTEGER NOT NULL DEFAULT 0, schedule TEXT NOT NULL DEFAULT 'realtime',
  removal_rule TEXT NOT NULL DEFAULT 'keep', status TEXT NOT NULL,
  last_ok_at INTEGER, last_error TEXT,
  UNIQUE (browser_key, profile_key)
) STRICT;

CREATE TABLE bookmark (
  id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL, url_key TEXT NOT NULL UNIQUE, host TEXT,
  title_browser TEXT, title_page TEXT, title_user TEXT,
  desc_browser TEXT, desc_page TEXT, desc_user TEXT, notes TEXT,
  added_at INTEGER, modified_at INTEGER,
  modified_from TEXT CHECK (modified_from IN ('browser','noticed','user')),
  favourite INTEGER NOT NULL DEFAULT 0,
  link_state TEXT NOT NULL DEFAULT 'unchecked', link_checked_at INTEGER,
  trashed_at INTEGER
) STRICT;

CREATE TABLE placement (         -- where a bookmark sits in a browser
  id INTEGER PRIMARY KEY,
  bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE,
  source_id INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  native_id TEXT NOT NULL, folder_path TEXT NOT NULL, position INTEGER,
  title TEXT, added_at INTEGER, modified_at INTEGER, removed_at INTEGER,
  UNIQUE (source_id, native_id)
) STRICT;

CREATE TABLE tag (id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE) STRICT;
CREATE TABLE bookmark_tag (bookmark_id INTEGER REFERENCES bookmark(id) ON DELETE CASCADE,
  tag_id INTEGER REFERENCES tag(id) ON DELETE CASCADE, PRIMARY KEY (bookmark_id, tag_id)) STRICT;
CREATE TABLE collection (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES collection(id),
  name TEXT NOT NULL, query TEXT, position INTEGER) STRICT;   -- query set = smart folder
CREATE TABLE collection_item (collection_id INTEGER REFERENCES collection(id) ON DELETE CASCADE,
  bookmark_id INTEGER REFERENCES bookmark(id) ON DELETE CASCADE, position INTEGER,
  PRIMARY KEY (collection_id, bookmark_id)) STRICT;

CREATE TABLE watch (
  bookmark_id INTEGER PRIMARY KEY REFERENCES bookmark(id) ON DELETE CASCADE,
  every_minutes INTEGER NOT NULL DEFAULT 1440, sensitivity TEXT NOT NULL DEFAULT 'normal',
  method TEXT, feed_url TEXT, etag TEXT, last_modified TEXT,
  content_hash TEXT, content_text TEXT, ignored_blocks TEXT,
  next_check_at INTEGER, last_check_at INTEGER, last_change_at INTEGER,
  failures INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'learning'
) STRICT;
CREATE TABLE page_change (id INTEGER PRIMARY KEY,
  bookmark_id INTEGER NOT NULL REFERENCES bookmark(id) ON DELETE CASCADE,
  found_at INTEGER NOT NULL, summary TEXT, added_text TEXT, removed_text TEXT,
  notified_at INTEGER, seen_at INTEGER) STRICT;

CREATE TABLE sync_run (id INTEGER PRIMARY KEY, source_id INTEGER REFERENCES source(id),
  started_at INTEGER, finished_at INTEGER, trigger TEXT, result TEXT,
  added INTEGER, changed INTEGER, removed INTEGER, error TEXT, undone_at INTEGER) STRICT;
CREATE TABLE sync_change (id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES sync_run(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, bookmark_id INTEGER, before_json TEXT, after_json TEXT) STRICT;
CREATE TABLE ignored (           -- deleted here, or undone: do not bring back
  source_id INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  native_id TEXT NOT NULL, url_key TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (source_id, native_id)
) STRICT;
CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
```

Add indexes for `host`, `added_at`, `placement.bookmark_id` and `watch.next_check_at`. Turn on `foreign_keys` and WAL.

**`url_key`** decides when two links are the same. Be careful and conservative: lower-case the scheme and host, drop the default port, add `/` when the path is empty. Keep the query and the `#` part. Links that differ only in `http`/`https`, `www`, a final `/` or tracking tags are *suggested* as duplicates, never merged automatically.

**Unusual links** (`javascript:`, `file:`, `data:`, `chrome:` and similar) are saved and searchable, marked "browser-only link". They can be copied, but the app never opens, checks or fetches them.

**Database upgrades.** Number each version with `PRAGMA user_version`. Make a backup before every upgrade. If an upgrade fails, put the backup back and tell the user. A newer database MUST NOT be opened by an older app.

**Location.** `%APPDATA%\Bookmark Saver\`. The app removes its temporary copies when it starts.

---

## 7. Search

- Searches name, link, description, notes, tags and folder names, and shows results while typing.
- Two FTS5 indexes: `unicode61` with `remove_diacritics 2` for words and word beginnings, and `trigram` for parts of words, links and languages without spaces. Trigram needs at least 3 characters; for 1 or 2 characters use a limited `LIKE`.
- Order: exact name, name begins with, domain, tags, description, then recently added. Highlight the matching part.
- Filters, by click or typed: `site:`, `tag:`, `folder:`, `browser:`, `added:>2026-01-01`, `is:watched`, `is:changed`, `is:problem`, `is:broken`, `is:moved`, `is:dead`, `is:duplicate`, `is:removed`, `"exact words"`, `-without`.
- User text is always turned into a safe query by our own parser. Never pass it straight to `MATCH` or build SQL from it.
- Any search can be saved as a smart folder.
- **Quick search.** A shortcut (default `Ctrl+Alt+B`, can be changed) opens a small window from any program: type, arrow keys, `Enter` opens, `Ctrl+C` copies. If another program already uses the shortcut, say so and ask for another.

---

## 8. Adding and managing bookmarks

- **Add link** (`Ctrl+N`): paste a link. If the user allows page fetching, fill in the name and description; otherwise the user types them. If the link exists, show the existing one.
- **Paste many links**, one per line, with a preview before saving.
- **Drag and drop** a link from a browser into the window.
- **Import**: HTML bookmark files from any browser, CSV and JSON. Show a preview with the number of new, existing and invalid entries. Every import can be undone.
- **Edit** one, or select many to tag, move, watch, export or delete.
- **Delete** moves to Trash for 30 days, with an Undo message. It never deletes in the browser. A deleted bookmark that is still in the browser does not come back at the next sync, even after Trash is emptied (table `ignored`).
- **Open** in the default browser, or choose any detected browser.
- **Duplicates**: links that differ only in http/https, www, a final slash or tracking tags are combined automatically (can be switched off). Tags, notes, collections, highlights and reminders move to the one that stays; the others go to Trash. Every combination can be undone for 30 days and is then not repeated. Same name on the same website is only suggested. Browsers are never changed.
- **Link problems**: off, weekly or monthly, by hand, and when a bookmark is opened. Reasons: page gone (404, 410), website gone, server error, certificate, no answer, endless redirect, sent to the start page, "not found" text, address for sale, moved for good (301, 308). Never marked after one failure: a missing page is asked again after 2 minutes, a silent or faulty website after 30 minutes and 6 hours. "Gone for good" needs 3 failures over at least 3 days. 401, 403, 429, 451 and robots.txt mean "could not check". Without any other answer from the internet in the last hour nothing is marked. A problem shows a red exclamation mark with its reason in words, a count in the menu and one grouped notification at most once an hour. Repairs: new address, likely addresses on the same website, change by hand, web archive, saved text, ignore. A new address can be undone for 30 days.

---

## 9. Website change detection

### 9.1 What is watched

Off until the user turns it on, for one bookmark, a folder, a collection, or everything. First run offers this clearly, because it is a main feature. Before "Watch everything", show how many websites will be contacted.

Check every 1, 3, 6 or 12 hours, **daily (default)** or weekly.

### 9.2 One check

1. **Feed first.** If the page names an RSS or Atom feed for itself, offer to use it. A new entry is a change. This is the most reliable method.
2. **Conditional request.** Send `If-None-Match` with the saved `ETag`, and `If-Modified-Since` with the saved date. A `304` answer means no change, and the check ends **[checked]**.
3. **Compare the text.** On `200`, parse the HTML without running scripts, then:
   - take `main` or `article` if present, otherwise the part with the most text;
   - remove scripts, styles, navigation, header, footer, forms, hidden parts, cookie notices and common advert containers;
   - normalise spaces, and replace dates, clock times, "5 minutes ago" and counters with fixed markers;
   - split into blocks and compare with the saved blocks.
4. **Learn the noise.** After the first check, check again about 10 minutes later. Blocks that already differ are noise, such as adverts or "related" boxes, and are ignored from then on.
5. **Decide.** Normal sensitivity: at least 20 words added or removed, or a changed main heading. Low: at least 100 words. High: any change in the remaining text.
6. **Save** the change with its added and removed text, update the saved version, and notify (section 10).

A different `ETag` alone is never reported as a change. Keep the latest text of each page (at most 200 KB) and its last 20 changes.

### 9.3 Being polite

- At most 4 websites at a time and 1 request at a time per website, with at least 10 seconds between them. Spread the checks over the period.
- Follow `robots.txt` for scheduled checks. If a site asks not to be checked, show that and offer to open it by hand.
- On 429 or 503, follow `Retry-After`. After errors wait longer each time, up to 7 days. After 10 failures in a row, pause and tell the user inside the app.
- Honest user agent, `BookmarkSaver/<version>`, with no personal data. Never pretend to be a normal browser, and never go around a block or CAPTCHA.
- No cookies and no referrer. Limits: 20 seconds, 5 redirects, 5 MB after unpacking, and only HTML, XML and feed content.
- Pause when offline, and on battery power if the user chooses that. Electron cannot see battery saver or a metered connection, so version 1 does not promise it.

### 9.4 Limits to state in the app

- Pages behind a login cannot be watched. The app sees only the public page.
- Pages built only by scripts may show little or no text. Then show "This page cannot be watched reliably" instead of staying silent.
- Some sites block automatic checks.
- A change is found at the next check, not at the moment it happens.

---

## 10. Notifications

- Use Windows notifications through Electron. Set the app ID before the first one; the installer's Start menu shortcut MUST carry the same ID.
- Text: website name, short summary, for example "Pricing page changed: 3 paragraphs added". Text taken from a page is plain text, shortened, never treated as markup.
- **A click opens that website** in the default browser and marks the change as seen. This MUST also work from the notification centre and after the app was closed, using `Notification.handleActivation` **[checked]**.
- The notification carries only the internal ID. The link is read from the database and checked again before opening.
- Button: "See what changed".
- More than 3 changes within 5 minutes become one notification that opens the Updates page.
- Quiet hours, a daily summary option, and off per bookmark. Windows "Do not disturb" is respected.
- Sync notices are off by default. Problems that need the user, such as "Chrome needs the connector", are shown once, not at every sync.
- The Updates page keeps every change, so nothing is lost if notifications are off.

---

## 11. Screens

| Screen | Content |
|---|---|
| First run | 1) browsers found, choose which; 2) how often to sync, start with Windows; 3) may the app contact websites for descriptions and changes. Three short steps, all changeable later. |
| Library | Search on top, side list (All, Favourites, Updates, collections, tags, browsers), bookmark list, details panel |
| Details | The five fields first, then browsers and folders, tags, notes, watch settings, change history |
| Updates | Website changes, newest first, added and removed text, "Open" and "Mark all as seen" |
| Browsers | Every browser and profile, status, method, last sync, schedule, "Sync now", connector guide |
| Clean-up | Link problems, duplicates, organize, removed in browser, Trash |
| History | Every sync, what changed, undo |
| Settings | General, sync, websites, notifications, shortcuts, data and backup, privacy, about |
| Quick search | Small floating window |

Every screen needs its empty, loading, error and offline state designed, not only the full one.

### 11.1 Design

Direction taken from the `ui-ux-pro-max` skill: "Minimalism and Swiss style", low variation, subtle motion. Its palette was cut to one accent colour to keep the look calm. Run the skill again when building each screen.

- **Look:** clean and quiet. Cool neutral greys and one royal blue accent on white. Light only. Red only for errors and deleting. Very soft blue shading only on the main button, icons and the sync line; no decorative pictures, no rows of coloured labels.
- **Colour tokens**, never raw values in components:

| Token | Light |
|---|---|
| Background | `#F1F4FA` |
| Surface | `#FFFFFF` |
| Text | `#101A30` |
| Secondary text | `#55627B` |
| Border | `#E0E6F0` |
| Accent | `#1F4FE0`, white text |
| Danger | `#B42318` |

- **Type:** Segoe UI Variable, falling back to Segoe UI and the system font. Nothing is downloaded. 14 px in lists, 16 px for reading, never below 12 px.
- **Spacing:** steps of 4 px. Comfortable and compact list density.
- **Icons:** one SVG set (Lucide, ISC licence). No emoji as icons. Website icons come from the page only if fetching is allowed; otherwise show the first letter.
- **Motion:** 150 to 300 ms, only to explain what happened: the selection mark glides, things arrive one after the other, a bookmark that just came from a browser lights up once (`src/ui/motion.js`). Never repeated when a page refreshes itself. None when Windows has animations turned off.
- **Long content:** long links are cut with "…" and shown in full in the details panel. Lists draw only the visible rows.
- **Window:** works from 800 × 560 upwards and at 100% to 200% scaling.

### 11.2 Accessibility

WCAG 2.2 AA: text contrast at least 4.5:1, every action by keyboard, visible focus, names on icon buttons, status never by colour alone, tested with Narrator and Windows high contrast.

### 11.3 Words

Plain, short sentences. Say what happened and what to do. Example: "Chrome now encrypts its bookmark file. Add the connector to keep syncing. Your saved bookmarks are safe." All text lives in language files, with dates and numbers from `Intl`.

---

## 12. Export, backup and restore

- **Export** all, a selection or a search result as HTML (opens in every browser), CSV or JSON (everything, including tags and notes).
- In CSV, put `'` before cells that start with `=`, `+`, `-`, `@`, tab or return, so a spreadsheet cannot run them as formulas.
- **Backup** once a day if something changed, and before every upgrade, restore or large delete. Use SQLite's backup function, not a file copy. Keep 7 daily and 4 weekly. The folder can be changed.
- **Restore** checks the file first, shows its date and number of bookmarks, and backs up the current data before replacing it.
- At start, run a quick database check. If it is damaged, offer the newest good backup and keep the damaged file.

---

## 13. Security and privacy

### Privacy

- No account, analytics, adverts, or crash reports sent automatically.
- The app uses the internet only for: descriptions and icons (if allowed), watched pages, dead-link checks the user starts or schedules, and the update check. Settings list all four, each with a switch.
- Contacting a website shows it the user's IP address, as any visit does. Say this where the choice is made.
- Logs never contain links, names, descriptions or search text. Use internal IDs.
- **Honest limit:** version 1's database is not encrypted. Anyone using the same Windows account, and programs running in it, can read it. As browsers start to encrypt bookmarks, this copy is less protected than theirs. Say so in the privacy page and recommend Windows device encryption. Encryption is planned for later.

### Electron hardening (MUST)

Follow Electron's official security checklist **[checked]**:

- `contextIsolation` on, `sandbox` on, `nodeIntegration` off, `webSecurity` on.
- Strict content security policy: `default-src 'none'`, our own scripts and styles only, no inline script, no `eval`.
- Load the interface through a custom protocol, not `file://`. Never load a website inside the app.
- Block all navigation, new windows, webviews and permission requests.
- The preload script offers a short list of named functions. Main checks the sender and every argument.
- `shell.openExternal` only after parsing the link and confirming it is `http:` or `https:`.
- To open a chosen browser, start its detected program with the link as one separate argument, never through a command shell.
- Fuses: `runAsNode`, Node options and inspect arguments off; ASAR integrity on; load only from ASAR.

### Untrusted input

Bookmark names, links, pages, imported files and connector messages are all untrusted.

- Show them with `textContent`, never `innerHTML`.
- Limit size, depth and number of items when reading.
- The fetcher MUST refuse private, loopback and link-local addresses. Check after the name is resolved and again after each redirect, and connect to the address that was checked. A user can allow one intranet site by hand.

### Project security

- Lockfile, `npm ci`, GitHub Actions pinned to a full commit, minimal workflow rights, CodeQL and Dependabot.
- No secret in the repository. `SECURITY.md` explains how to report a problem.

---

## 14. Performance targets

These are goals to be measured in the test runs, not claims to publish.

| Measure | Target |
|---|---|
| Designed for | 10,000 bookmarks; still usable with 50,000 |
| Start to usable window | under 2.5 s |
| First results on screen, 50,000 bookmarks | under 100 ms for 95% of searches. The total number may follow a moment later. |
| First import of 10,000 bookmarks | under 10 s |
| Browser change visible, connector | under 3 s |
| Browser change visible, Chromium file | under 10 s after the browser saves |
| Browser change visible, Firefox | under 90 s |
| Memory in the tray, window closed | under 200 MB |
| Processor use when idle | below 0.5% on average |
| Installer size | under 130 MB |

---

## 15. Tests

### 15.1 Safety rules for testing

- Tests use **made-up profiles only**, created by a script. Never real bookmarks.
- A development build MUST refuse to read real browser folders. It reads only the folder given in `BOOKMARK_SAVER_TEST_ROOT`, and exits if that is missing. Only an installed build uses the real locations.
- Page tests use a local test server, not public websites.
- Installing, start-with-Windows and registry changes are tested only on GitHub's test computers.

### 15.2 Layers

1. **Unit** (`node --test`): time conversion, readers, comparing, link keys, search parser, text comparison, CSV safety, schedules.
2. **Integration**: engine with a real database, watching files as they are replaced, database upgrades from every earlier version.
3. **App**: the real Electron window, with screenshots.
4. **Connector**: an automated Chromium with the extension, the bridge and the app together.
5. **Installer**: silent install, start, sync a made-up profile, upgrade, uninstall.

### 15.3 Acceptance criteria for version 1

| # | Given / when | Then |
|---|---|---|
| A1 | Chrome, Edge and Firefox installed, two profiles each | All six profiles are listed with correct names |
| A2 | An unknown Chromium browser in a made-up folder | Found by the pattern scan; an app's `EBWebView` folder is not |
| A3 | A browser is switched off | None of its files are opened |
| B1 | A bookmark is added in a connected browser | In the app within 3 s, with correct name, link, folder and date |
| B2 | The `Bookmarks` file is replaced during a read | No error, no half-read data, correct after retry |
| B3 | The readable file disappears and only the encrypted one remains | "Connector needed"; no bookmark lost or marked removed |
| B4 | The encrypted file is newer than the readable one | Same as B3 |
| B5 | A profile moves from file to connector | Same number of bookmarks, no duplicates |
| B6 | 30% of a large profile vanishes in one sync | Sync stops and asks |
| B7 | A bookmark is deleted in the browser | Kept and marked "Removed in browser" |
| B8 | A sync is undone, then sync runs again | The undone change does not return |
| B8a | A bookmark is deleted in the app, Trash is emptied, then sync runs | It does not return |
| B9 | Firefox has changes only in the WAL file | They are found; the temporary copy is gone afterwards |
| B10 | Any sync | Hashes of all browser files are the same before and after |
| B11 | Daily sync at 09:00, PC asleep until 11:00 | Runs once soon after 11:00 |
| C1 | Chromium bookmark never changed since install | Date modified shows "Not recorded by the browser" |
| C2 | Dates | Correct for 1601-based and 1970-based times, summer time and time zones |
| D1 | 50,000 bookmarks | Search meets the target in section 14 |
| D2 | Search for accents, Hindi, Chinese, part of a link, and `" * ( ) -` | Correct results, never an error |
| E1 | Main text of a watched page changes | One notification; a click opens exactly that link |
| E2 | Only the date, advert or counter changes | No notification |
| E3 | Server answers 304, 429 with `Retry-After`, 500, or times out | Handled as in 9.3 |
| E4 | App is closed, user clicks an old notification | The app starts and the right website opens |
| E5 | A page redirects to `127.0.0.1` or `192.168.x.x` | Refused |
| F1 | A bookmark named `<img src=x onerror=...>` | Shown as text, nothing runs |
| F2 | A `javascript:` or `file:` link is clicked | Not opened |
| F3 | The connector package is scanned | No call that writes bookmarks; only the 4 listed permissions |
| F4 | Fetching is off | No network request at all, except the update check if it is on |
| G1 | Export to HTML, import into an empty library | Same links, names and folders |
| G2 | The database is damaged | The app offers the newest good backup |
| G3 | An upgrade fails half-way | Old data is restored |
| H1 | Keyboard only, then Narrator | Every main task can be completed |
| I1 | Install without administrator rights, then uninstall | Works; uninstall removes program, start entry and bridge registry keys, and asks about keeping data |

---

## 16. Build and release

- **Never build a public installer on the owner's PC.** It had malware on 30 December 2026. Installers are built, tested and hashed only on GitHub's computers. The owner's PC may hold source code and run a development build with made-up data.
- Use the Resource OS workflow as the model: test, installer, then a release only for a version tag and only after every test passed. The release starts as a **draft**. The owner publishes it.
- Test on `windows-latest`, `windows-2022` and `windows-11-arm` (the 64-bit app running under emulation).
- Installer: NSIS, per user, choice of folder, `BookmarkSaver-Setup-<version>.exe`, and a silent `/S` mode for businesses.
- Add GitHub's build record (attestation) and a `SHA256.txt` file.
- **Not signed for now.** There is no budget for a certificate. Windows SmartScreen may warn about an unknown publisher. The download page MUST say this openly, show the SHA-256 and explain how to check it. Never tell people to turn off their antivirus.
- **Free signing later:** SignPath Foundation signs open-source projects for free. It requires an approved open-source licence, an existing release and some public reputation **[checked]**, so it is realistic only after launch, and approval is not certain.
- **Updates:** version 1 tells the user that a new version exists and opens the download page. It does not install updates itself, because an unsigned update cannot be checked properly. Keep `publish: null`.
- Publishing, creating the repository, and store submissions each need a separate yes from the owner.

---

## 17. Suggested folders

```
Bookmark Saver/
  TECHNICAL-PROMPT.md   README.md   SECURITY.md   LICENSE   package.json
  build/                installer script, icon
  src/main/             window, tray, notifications, IPC
  src/engine/           database, sync, search, schedule, backup
  src/engine/readers/   chromium.js, firefox.js, html.js
  src/engine/browsers.json
  src/fetcher/          download, extract, compare, feeds, robots
  src/ui/               html, css, js, lang/en.json, lang/hi.json
  connector/            browser extension
  bridge/               C# program
  test/                 unit, integration, app, fixtures
  tools/                made-up profile maker, screenshots, installer test
  .github/workflows/
```

---

## 18. Build order

| Stage | Work | Finished when |
|---|---|---|
| 0. Proof | FTS5 with trigram inside Electron; connector to bridge to app; notification click after the app was closed; every **[verify]** item | Each has a short written result. If one fails, change this spec first. |
| 1. Core | Database, upgrades, readers, comparing, detection | A1–A3, B2–B4, B6–B10, C1–C2 |
| 2. App | Library, search, add, edit, import, export, themes | D1–D2, F1–F2, G1 |
| 3. Live sync | Connector, watching, schedules, history, undo | B1, B5, B11, F3 |
| 4. Websites | Descriptions, watching, Updates page, notifications, dead links | E1–E5, F4 |
| 5. Finish | Clean-up, backup, quick search, languages, accessibility | G2–G3, H1, section 14 |
| 6. Release | Installer, test on GitHub, help page, draft release | I1 and all earlier tests |

**Built differently from the first plan**

- Bookmarks show a letter instead of the website's icon in version 1, so no icon is ever downloaded.
- The process that reads websites runs only while there is something to read. That keeps memory in the tray under the target.
- There is no update check yet. It needs a public release address first.
- At least 10 seconds pass between two page checks of the same website. Reading its `robots.txt` does not count as a page check.
- When a page has no clear main part, the whole visible text is compared.
- Showing one notification makes Windows store a registry key (`HKCU\Software\Classes\CLSID\{7B0F3E0B-5E0C-4C6B-9A53-1E7B5B0E6C41}`) and a Start menu shortcut. Development builds therefore never show one, and the uninstaller removes both.

**Measured on 30 December 2026** in the development build on one PC, with made-up data: usable after 0.5 to 0.8 s with an almost empty library; 95% of searches in 50,000 bookmarks under 60 ms; import of 10,000 in about 1 s; a browser change on screen after about 0.4 s with shortened test waiting times; 170 MB private memory with the window closed and 50,000 bookmarks; processor 0% when idle. Installer size is not known yet.

**Still to prove on GitHub's computers**, because it changes registry entries or needs real browsers: the connector inside real browsers, a notification click after the app was closed, and every **[verify]** folder.

The owner sees screenshots of the design before stage 2 is built, and a test version before stage 6.

---

## 19. Known limits (also put these in the help page)

1. Chrome and other Chromium browsers need the connector once they encrypt their bookmark file. The user must add it by hand, once per browser profile.
2. Sync is one way, from browser to app. Changes in the app do not go back to the browser.
3. Chromium has no modified date for single bookmarks, so the app can only show changes it noticed itself.
4. Real time works only while the app is running.
5. Pages behind a login, built only by scripts, or blocking automatic checks cannot be watched reliably.
6. "Every browser" means every browser is looked for and listed. One with an unknown format needs an HTML export.
7. The app is not signed yet, so Windows may show a warning.
8. The database is not encrypted in version 1.

---

## 20. Open decisions

If the owner says nothing, use the default.

| # | Question | Default |
|---|---|---|
| 1 | Product name | "Bookmark Saver" as working name. Check for existing names and trademarks before release. |
| 2 | Pay the Chrome Web Store fee? | No spending now. Include the connector for manual loading. Ask again before release, because a store listing is much easier for users. |
| 3 | Publish the connector in the free Edge store? | Yes, later, after separate approval. The owner must create the account. |
| 4 | Open source (MIT) or closed? | Open source, like Resource OS. It builds trust and is needed for free signing. |
| 5 | Bookmark deleted in the browser | Keep it, marked "Removed in browser" |
| 6 | Contact websites for descriptions | Ask on first run, nothing chosen in advance |
| 7 | Website watching | Off until the user picks bookmarks, folders or "everything" |
| 8 | How often to check websites | Daily |
| 9 | Languages in version 1 | Changed by the owner on 30 December 2026: English (US, default), Japanese, Korean, German and French. Hindi was removed. Native speakers should read the translations before a wide release. |
| 10 | Price | Free. No payment code in version 1. |
| 11 | The original request had one unclear part, read here as "links can also be added inside the software" | Built as in section 8. The owner should correct this if it meant something else. |

---

## 21. Sources, read on 30 December 2026

**Chromium source code**
- [Bookmark file names](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/bookmarks/common/bookmark_constants.cc)
- [Encryption stages](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/bookmarks/common/bookmark_features.cc), compared in versions 150, 156, 159, 162 and main
- [Bookmark file format](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/bookmarks/browser/bookmark_codec.cc) and [saving](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/bookmarks/browser/bookmark_storage.cc)
- [Trial settings](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/testing/variations/fieldtrial_testing_config.json) (`EncryptBookmarks_Phase3`)
- [Data folders](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/docs/user_data_dir.md)
- [Release schedule](https://chromiumdash.appspot.com/schedule)

**Extensions**
- [Chrome bookmarks API](https://developer.chrome.com/docs/extensions/reference/api/bookmarks), [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging), [installation rules](https://developer.chrome.com/docs/extensions/how-to/distribute/install-extensions), [store registration](https://developer.chrome.com/docs/webstore/register)
- [Edge native messaging](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging), [Edge store registration](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account)

**Firefox source code**
- [Bookmark tables](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/places/nsPlacesTables.h), [database settings](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/places/Database.cpp)

**Windows, Electron, Node, web**
- [Browser registration in Windows](https://learn.microsoft.com/en-us/windows/win32/shell/start-menu-reg)
- [Electron releases](https://releases.electronjs.org/), [security checklist](https://www.electronjs.org/docs/latest/tutorial/security), [notifications](https://www.electronjs.org/docs/latest/api/notification)
- [Node SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html)
- [HTTP conditional requests](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Conditional_requests)
- [electron-builder and Windows signing](https://www.electron.build/docs/features/code-signing/code-signing-win), [SignPath Foundation terms](https://signpath.org/terms)

**Reports by other developers, not official**
- [Chrome 161 beta keeps only the encrypted file](https://github.com/moonD4rk/HackBrowserData/issues/760)
- [Brave leaves an old bookmark file behind](https://github.com/petterblaasmo/lun/issues/1570)
