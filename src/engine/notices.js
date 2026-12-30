// Decides when a website change becomes a Windows notification.
const { due } = require('./schedule'), { TITLE } = require('./library');
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
function quiet(range, now) { if (!range) return false; const d = new Date(now), m = d.getHours() * 60 + d.getMinutes(), a = minutes(range), b = minutes(range.slice(6)); return a <= b ? m >= a && m < b : m >= a || m < b; }
class Notices {
  constructor({ db, set, show, now = Date.now }) { this.db = db; this.set = set; this.show = show; this.now = now; this.recent = []; this.group = 0; }
  flush() {
    const t = this.now(), all = this.db.all(`SELECT c.id, c.bookmark_id bookmark, c.summary, ${TITLE} title, COALESCE(w.notify,0) want FROM page_change c JOIN bookmark b ON b.id=c.bookmark_id LEFT JOIN watch w ON w.bookmark_id=b.id WHERE c.notified_at IS NULL AND c.seen_at IS NULL AND b.trashed_at IS NULL ORDER BY c.id`); if (!all.length) return;
    const done = (l) => this.db.tx(() => { for (const c of l) this.db.run('UPDATE page_change SET notified_at=? WHERE id=?', t, c.id); }); if (!this.set('notify.on')) return done(all); const no = all.filter((c) => !c.want), list = all.filter((c) => c.want); if (no.length) done(no); if (!list.length || quiet(this.set('notify.quiet'), t)) return;
    const daily = this.set('notify.daily'); if (daily) { const last = Number(this.db.get(`SELECT value v FROM setting WHERE key='notices.last'`)?.v) || 0; if (!last) return void this.db.run(`INSERT OR REPLACE INTO setting VALUES ('notices.last',?)`, String(t)); if (!due(`daily:${daily}`, last, t)) return; this.db.run(`INSERT OR REPLACE INTO setting VALUES ('notices.last',?)`, String(t)); }
    this.recent = this.recent.filter((x) => t - x < 300000); if (!this.recent.length) this.group = 0; done(list);
    if ((daily && list.length > 1) || this.recent.length + list.length > 3) { this.group += list.length; this.show({ kind: 'many', n: this.group }); } else for (const c of list) this.show({ kind: 'one', id: c.id, bookmark: c.bookmark, title: c.title, summary: JSON.parse(c.summary) });
    for (const _ of list) this.recent.push(t);
  }
}
module.exports = { Notices, quiet };
