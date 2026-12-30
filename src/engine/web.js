// Everything that needs a website: descriptions, change checks and dead links. Nothing runs unless the user allowed it.
const { TITLE, reindex, clean: tidy } = require('./library'), pages = require('./pages'), { compare, enough, noise, size, clean } = require('./compare');
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 7 * DAY, EVERY = [60, 180, 360, 720, 1440, 10080], THIN = 30, KEEP = 20;
class Web {
  constructor({ db, ask, set = (_) => null, tell = (..._) => {}, now = Date.now, gap = 10000, many = 4 }) { Object.assign(this, { db, ask, set, tell, now, gap, many }); this.busy = new Set(); this.last = new Map(); this.online = true; this.paused = false; this.okAt = 0; this.jobs = new Set(); this.stopped = false; this.urgent = new Set(); /** websites whose icon is still wanted, with the address the page gave */ this.icons = new Map(); }
  /** @type {any} */ db; ask; set; tell; now; gap; many; timer; monthly = 0; iconsAt = 0;
  start() { this.timer = setInterval(() => this.tick(), 5000); this.tick(); }
  async stop() { this.stopped = true; clearInterval(this.timer); await Promise.allSettled(this.jobs); }
  #due() {
    const t = this.now(), out = [], b = 'b.id, b.url, b.host, b.trashed_at';
    for (const id of this.urgent) { const r = this.db.get(`SELECT ${b} FROM bookmark b WHERE b.id=? AND b.host IS NOT NULL`, id); if (r) out.push({ ...r, job: this.db.get('SELECT 1 FROM watch WHERE bookmark_id=?', id) ? 'watch' : 'describe' }); else this.urgent.delete(id); }
    if (this.set('net.watch')) out.push(...this.db.all(`SELECT ${b}, 'watch' job FROM watch w JOIN bookmark b ON b.id=w.bookmark_id WHERE w.next_check_at<=? AND w.state<>'paused' AND b.trashed_at IS NULL ORDER BY w.next_check_at LIMIT 1000`, t));
    if (t - this.monthly > HOUR && this.set('links.monthly')) { this.monthly = t; this.queueLinks(30 * DAY); }
    out.push(...this.db.all(`SELECT ${b}, 'link' job FROM bookmark b WHERE b.link_next_at<=? AND b.trashed_at IS NULL ORDER BY b.link_next_at LIMIT 1000`, t));
    if (this.set('net.describe')) out.push(...this.db.all(`SELECT ${b}, 'describe' job FROM bookmark b WHERE b.page_checked_at IS NULL AND b.host IS NOT NULL AND b.trashed_at IS NULL ORDER BY b.id DESC LIMIT 1000`));
    if (this.set('net.icons') !== false && (this.set('net.describe') || this.set('net.watch'))) {
      if (t - this.iconsAt > HOUR) { this.iconsAt = t; for (const r of this.db.all('SELECT min(b.id) id, min(b.url) url, b.host FROM bookmark b WHERE b.host IS NOT NULL AND b.page_checked_at IS NOT NULL AND b.trashed_at IS NULL AND NOT EXISTS (SELECT 1 FROM pages.icon i WHERE i.host=b.host) GROUP BY b.host LIMIT 500')) if (!this.icons.has(r.host)) this.icons.set(r.host, { ...r, icon: null }); }
      for (const x of this.icons.values()) out.push({ ...x, job: 'icon' });
    } else this.icons.clear();
    return out;
  }
  tick() {
    if (this.stopped || !this.online || this.paused || this.busy.size >= this.many) return; const t = this.now();
    if (this.last.size > 5000) for (const [h, at] of this.last) if (t - at > this.gap) this.last.delete(h);
    for (const x of this.#due()) {
      if (this.busy.size >= this.many) return; if (this.busy.has(x.host) || t - (this.last.get(x.host) ?? -Infinity) < this.gap) continue; this.busy.add(x.host); this.urgent.delete(x.id);
      const p = this[x.job](x).catch(() => this.tell('trouble', { where: 'web' })).finally(() => { this.busy.delete(x.host); this.last.set(x.host, this.now()); this.jobs.delete(p); setImmediate(() => this.tick()); }); this.jobs.add(p);
    }
  }
  #ask(job) { return this.ask({ ...job, allow: this.set('net.allowed') || [] }); }
  /** The page's own name and description. The browser's and the user's words still come first. */
  #words(id, page) { const o = this.db.get('SELECT title_page t, desc_page d FROM bookmark WHERE id=?', id); if (!o) return; const t = tidy(page.title, 1000) || null, d = tidy(page.description, 2000) || null; this.db.run('UPDATE bookmark SET title_page=?, desc_page=?, page_checked_at=? WHERE id=?', t, d, this.now(), id); if (t !== o.t || d !== o.d) { reindex(this.db, id); this.tell('words', { id }); } }
  /** Keeps the page's text on this PC, so it can be searched and read even when the website is gone */
  #copy(id, page) { if (this.set('net.copies') === false) return; const b = this.db.get('SELECT uid FROM bookmark WHERE id=?', id); if (b && pages.save(this.db, b.uid, page, this.now())) this.tell('words', { id }); }
  /** Remembers to get a website's icon later, after the usual pause */
  #want(x, page) { if (this.set('net.icons') !== false && !this.db.get('SELECT 1 FROM pages.icon WHERE host=? AND checked_at>?', x.host, this.now() - 30 * DAY)) this.icons.set(x.host, { id: x.id, url: x.url, host: x.host, icon: page.icon }); }
  /** The website's icon, only from the website itself */
  async icon(x) {
    const t = this.now(); this.icons.delete(x.host);
    const root = new URL('/favicon.ico', x.url).href, same = (u) => { const h = new URL(u).host; return h === x.host || h.endsWith('.' + x.host.replace(/^www\./, '')); }; const r = await this.#ask({ kind: 'icon', url: x.icon && same(x.icon) ? x.icon : root }); if (!r.icon && x.icon && x.icon !== root && same(x.icon) && r.error !== 'NETWORK' && r.error !== 'TIMEOUT') return void this.icons.set(x.host, { ...x, icon: root });
    if (r.error === 'NETWORK' || r.error === 'TIMEOUT') return; this.db.run('INSERT INTO pages.icon VALUES (?,?,?,?) ON CONFLICT(host) DO UPDATE SET type=COALESCE(excluded.type,type), data=COALESCE(excluded.data,data), checked_at=excluded.checked_at', x.host, r.icon?.type ?? null, r.icon ? Buffer.from(r.icon.data, 'base64') : null, t); if (r.icon) this.tell('words', { id: x.id });
  }
  async describe(x) { const r = await this.#ask({ kind: 'page', url: x.url }); if (r.error) { this.db.run('UPDATE bookmark SET page_checked_at=? WHERE id=?', this.now(), x.id); return; } this.#seen(r); this.db.tx(() => { if (r.page) { this.#words(x.id, r.page); this.#copy(x.id, r.page); } else this.db.run('UPDATE bookmark SET page_checked_at=? WHERE id=?', this.now(), x.id); }); if (r.page) this.#want(x, r.page); }
  #seen(r) { if (r.status) this.okAt = this.now(); }
  async link(x) { const r = await this.#ask({ kind: 'status', url: x.url }); this.#seen(r); this.#state(x.id, r); this.tell('link', { id: x.id }); }
  /** Dead only after three failed checks over at least three days. A blocked or busy site is not dead. */
  #state(id, r) {
    const t = this.now(), b = this.db.get('SELECT link_fails f, link_fail_first a, link_state s FROM bookmark WHERE id=?', id); if (!b) return;
    const gone = r.status === 404 || r.status === 410 || (r.error === 'ENOTFOUND' && t - this.okAt < HOUR), good = r.status >= 200 && r.status < 400;
    if (good) this.db.run(`UPDATE bookmark SET link_state='ok', link_fails=0, link_fail_first=NULL, link_next_at=NULL, link_checked_at=? WHERE id=?`, t, id);
    else if (gone) { const first = b.a ?? t, n = b.f + 1, dead = n >= 3 && t - first >= 3 * DAY; this.db.run('UPDATE bookmark SET link_state=?, link_fails=?, link_fail_first=?, link_next_at=?, link_checked_at=? WHERE id=?', dead ? 'dead' : 'failing', n, first, dead ? null : t + 36 * HOUR, t, id); } else this.db.run('UPDATE bookmark SET link_state=?, link_next_at=NULL, link_checked_at=? WHERE id=?', b.s === 'dead' || b.s === 'failing' ? b.s : 'unknown', t, id);
  }
  queueLinks(older = DAY) { const t = this.now(); return Number(this.db.run('UPDATE bookmark SET link_next_at=? WHERE host IS NOT NULL AND trashed_at IS NULL AND link_next_at IS NULL AND (link_checked_at IS NULL OR link_checked_at<?)', t, t - older).changes); }
  setWatch(ids, o) {
    const t = this.now(); return this.db.tx(() => { let n = 0; for (const id of ids) {
      if (!o) { this.db.run('DELETE FROM watch WHERE bookmark_id=?', id); this.urgent.delete(id); n++; continue; } if (!this.db.get('SELECT 1 FROM bookmark WHERE id=? AND host IS NOT NULL', id)) continue; const old = this.db.get('SELECT * FROM watch WHERE bookmark_id=?', id), every = EVERY.includes(o.every) ? o.every : old?.every_minutes ?? 1440, level = ['low', 'normal', 'high'].includes(o.sensitivity) ? o.sensitivity : old?.sensitivity ?? 'normal', method = ['page', 'feed'].includes(o.method) && (o.method === 'page' || old?.feed_url) ? o.method : old?.method ?? 'page', notify = o.notify === undefined ? old?.notify ?? 1 : o.notify ? 1 : 0;
      if (!old) this.db.run('INSERT INTO watch(bookmark_id,every_minutes,sensitivity,method,next_check_at,notify) VALUES (?,?,?,?,?,?)', id, every, level, method, t, notify), o.rule && this.db.run('UPDATE watch SET rule=? WHERE bookmark_id=?', JSON.stringify(o.rule), id); else { this.db.run('UPDATE watch SET every_minutes=?, sensitivity=?, notify=?, next_check_at=MIN(next_check_at,?) WHERE bookmark_id=?', every, level, notify, t + every * MIN, id); if (method !== old.method) this.db.run(`UPDATE watch SET method=?, etag=NULL, last_modified=NULL, content_text=NULL, state='learning', next_check_at=? WHERE bookmark_id=?`, method, t, id); if (o.rule !== undefined) { const rule = o.rule ? JSON.stringify(o.rule) : null; if (rule !== old.rule) this.db.run(`UPDATE watch SET rule=?, rule_on=NULL, method='page', etag=NULL, last_modified=NULL, content_text=NULL, state='learning', next_check_at=? WHERE bookmark_id=?`, rule, t, id); } if (o.resume) this.db.run(`UPDATE watch SET state=CASE WHEN content_text IS NULL THEN 'learning' ELSE 'ok' END, failures=0, next_check_at=? WHERE bookmark_id=?`, t, id); } n++; } return n; });
  }
  /** The user pressed "Check now" */
  now1(id) { this.urgent.add(id); this.last.delete(this.db.get('SELECT host FROM bookmark WHERE id=?', id)?.host); this.tick(); }
  async watch(x) {
    const w = this.db.get('SELECT * FROM watch WHERE bookmark_id=?', x.id); if (!w) return; const feed = w.method === 'feed' && w.feed_url, fresh = w.state === 'learning' || w.state === 'recheck' || !w.content_text;
    const r = await this.#ask({ kind: feed ? 'feed' : 'page', url: feed ? w.feed_url : x.url, etag: fresh ? null : w.etag, modified: fresh ? null : w.last_modified }), still = this.db.get('SELECT * FROM watch WHERE bookmark_id=?', x.id);
    if (!still || still.method !== w.method) return; // switched off or changed meanwhile
    this.#seen(r); let change = null; this.db.tx(() => { change = this.#take(x, w, r); }); this.tell('watch', { id: x.id }); if (change) this.tell('change', change); if (r.page) this.#want(x, r.page);
  }
  #next(w) { return this.now() + Math.round(w.every_minutes * MIN * (0.95 + Math.random() * 0.1)); } // spread out, so not everything runs at once
  #take(x, w, r) {
    const t = this.now(), put = (f) => { const k = Object.keys(f); this.db.run(`UPDATE watch SET last_check_at=?, ${k.map((c) => c + '=?').join(', ')} WHERE bookmark_id=?`, t, ...Object.values(f), x.id); };
    if (!(w.method === 'feed') && !['PRIVATE', 'ROBOTS', 'TYPE'].includes(r.error)) this.#state(x.id, r);
    if (r.status === 304) return put({ failures: 0, next_check_at: this.#next(w), state: ['thin', 'noprice'].includes(w.state) ? w.state : 'ok' }), null;
    if (['ROBOTS', 'PRIVATE', 'TYPE', 'NOT_FEED'].includes(r.error)) return put({ state: { ROBOTS: 'robots', PRIVATE: 'private', TYPE: 'type', NOT_FEED: 'type' }[r.error], next_check_at: t + WEEK }), null;
    if (!r.page && !r.feed) { const n = w.failures + 1, wait = Math.max(r.retryAfter || 0, Math.min(WEEK, w.every_minutes * MIN * 2 ** Math.min(n - 1, 10))); return put({ failures: n, next_check_at: t + wait, state: n >= 10 ? 'paused' : w.content_text && w.state !== 'learning' ? 'error' : 'learning' }), null; }
    const base = { failures: 0, etag: r.etag, last_modified: r.modified, next_check_at: this.#next(w) }; let old = null; try { old = w.content_text && JSON.parse(w.content_text); } catch {}
    if (r.feed) { const ids = r.feed.entries.map((e) => e.id), had = new Set(Array.isArray(old) ? old : []), fresh = r.feed.entries.filter((e) => !had.has(e.id)); put({ ...base, state: 'ok', content_text: JSON.stringify([...new Set([...ids, ...had])].slice(0, 1000)) }); return Array.isArray(old) && fresh.length ? this.#save(x, w, { kind: 'feed', n: fresh.length }, fresh.map((e) => e.title || e.id), []) : null; }
    const page = r.page; this.#words(x.id, page); this.#copy(x.id, page); this.#price(x, w, page.price); if (page.feed && page.feed !== w.feed_url) put({ feed_url: page.feed }); const n = size(page.blocks), text = clean(page);
    if (w.rule) { const f = this.#rule(w, page); put({ ...base, content_text: text, state: f.state, rule_on: f.on }); return f.say ? this.#save(x, w, f.say, [], []) : null; }
    if (!old || Array.isArray(old)) return put({ ...base, content_text: text, ...(n < THIN ? { state: 'thin' } : { state: 'learning', next_check_at: t + 10 * MIN }) }), null;
    if (w.state === 'learning') return put({ ...base, content_text: text, ignored_blocks: JSON.stringify(noise(old, page)), state: n < THIN ? 'thin' : 'ok' }), null;
    const d = compare(old, page, w.ignored_blocks ? JSON.parse(w.ignored_blocks) : []), before = size(old.blocks);
    if (!enough(d, w.sensitivity)) return put({ ...base, state: n < THIN ? 'thin' : 'ok' }), null; // the saved text stays, so many small changes still add up
    if (w.state !== 'recheck' && before > 50 && n < before * 0.2) return put({ next_check_at: t + 30 * MIN, state: 'recheck' }), null; // nearly empty: maybe an error page, so look again first
    put({ ...base, content_text: text, state: n < THIN ? 'thin' : 'ok' }); return this.#save(x, w, { kind: 'text', plus: d.added.length, minus: d.removed.length, heading: d.heading ? page.h1.slice(0, 200) : null }, d.added.map((b) => b.t), d.removed.map((b) => b.t));
  }
  #price(x, w, p) { if (!p) return; const last = this.db.get('SELECT amount a, currency c FROM price_point WHERE bookmark_id=? ORDER BY id DESC LIMIT 1', x.id); if (!last || last.a !== p.amount || last.c !== p.currency) { this.db.run('INSERT INTO price_point(bookmark_id,at,amount,currency) VALUES (?,?,?,?)', x.id, this.now(), p.amount, p.currency); this.db.run('DELETE FROM price_point WHERE bookmark_id=? AND id NOT IN (SELECT id FROM price_point WHERE bookmark_id=? ORDER BY id DESC LIMIT 200)', x.id, x.id); } this.db.run('UPDATE watch SET price=?, currency=? WHERE bookmark_id=?', p.amount, p.currency, x.id); }
  /** Has the thing the user waits for happened? It is reported once, when it becomes true. */
  #rule(w, page) {
    const rule = JSON.parse(w.rule), first = w.rule_on === null;
    if (rule.kind === 'price') { const p = page.price; if (!p) return { state: 'noprice', on: w.rule_on }; const same = w.price !== null && w.currency === p.currency, on = rule.below ? p.amount <= rule.below : same && p.amount < w.price, say = rule.below ? on && !w.rule_on : on; return { state: 'ok', on: on ? 1 : 0, say: say ? { kind: 'price', amount: p.amount, was: same && w.price !== p.amount ? w.price : null, currency: p.currency } : null }; }
    const all = page.blocks.map((b) => b.t).join('\n').normalize('NFKC').toLowerCase(), here = `${page.title}\n${all}`.includes(rule.word.normalize('NFKC').toLowerCase()), on = rule.kind === 'gone' ? !here : here; return { state: 'ok', on: on ? 1 : 0, say: on && !first && !w.rule_on ? { kind: rule.kind, word: rule.word } : null };
  }
  #save(x, w, summary, added, removed) {
    const cut = (l) => JSON.stringify(l.slice(0, 30).map((s) => tidy(s, 600))), id = Number(this.db.run('INSERT INTO page_change(bookmark_id,found_at,summary,added_text,removed_text) VALUES (?,?,?,?,?)', x.id, this.now(), JSON.stringify(summary), cut(added), cut(removed)).lastInsertRowid);
    this.db.run('UPDATE watch SET last_change_at=? WHERE bookmark_id=?', this.now(), x.id); this.db.run('DELETE FROM page_change WHERE bookmark_id=? AND id NOT IN (SELECT id FROM page_change WHERE bookmark_id=? ORDER BY id DESC LIMIT ?)', x.id, x.id, KEEP);
    return { id, bookmark: x.id, title: this.db.get(`SELECT ${TITLE} t FROM bookmark b WHERE b.id=?`, x.id).t, summary, notify: Boolean(w.notify) };
  }
}
module.exports = { Web, EVERY };
