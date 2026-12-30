// When is a browser due? Uses the last run, so a PC that was asleep catches up once.
function lastDaily(hhmm, now) { const [h, m] = hhmm.split(':').map(Number), d = new Date(now); d.setHours(h, m, 0, 0); if (d.getTime() > now) d.setDate(d.getDate() - 1); d.setHours(h, m, 0, 0); return d.getTime(); }
function due(schedule, lastAt, now = Date.now()) {
  if (schedule === 'manual') return false;
  if (!lastAt || schedule === 'realtime') return true;
  let m = /^every:(1|3|6|12)$/.exec(schedule); if (m) return now - lastAt >= Number(m[1]) * 3600000 || lastAt > now;
  m = /^daily:([01]\d|2[0-3]):([0-5]\d)$/.exec(schedule); return m ? lastAt < lastDaily(schedule.slice(6), now) : false;
}
const valid = (s) => /^(manual|realtime|every:(1|3|6|12)|daily:([01]\d|2[0-3]):[0-5]\d)$/.test(s);
module.exports = { due, valid };
