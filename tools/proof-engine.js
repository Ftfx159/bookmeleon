const { DatabaseSync, backup } = require('node:sqlite'), path = require('node:path'), fs = require('node:fs');
(async () => {
  const dir = process.argv[2], db = new DatabaseSync(path.join(dir, 'a.db'));
  console.log('sqlite', db.prepare('select sqlite_version() v').get().v);
  db.exec(`pragma journal_mode=wal; create virtual table w using fts5(t, tokenize="unicode61 remove_diacritics 2"); create virtual table g using fts5(t, tokenize='trigram')`);
  for (const t of ['Café guide', 'हिन्दी समाचार', '東京都の天気予報', 'https://example.com/path/inside']) { db.prepare('insert into w values(?)').run(t); db.prepare('insert into g values(?)').run(t); }
  const n = (tb, q) => db.prepare(`select count(*) n from ${tb} where ${tb} match ?`).get(q).n;
  const r = { accents: n('w', '"cafe"'), hindiWord: n('w', '"हिन्दी"'), japanesePart: n('g', '"天気予報"'), linkPart: n('g', '"ath/ins"') };
  await backup(db, path.join(dir, 'b.db')); r.backup = new DatabaseSync(path.join(dir, 'b.db'), { readOnly: true }).prepare('select count(*) n from w').get().n === 4;
  const wal = fs.existsSync(path.join(dir, 'a.db-wal')); fs.copyFileSync(path.join(dir, 'a.db'), path.join(dir, 'c.db')); fs.copyFileSync(path.join(dir, 'a.db-wal'), path.join(dir, 'c.db-wal'));
  r.copyWithWal = wal && new DatabaseSync(path.join(dir, 'c.db')).prepare('select count(*) n from w').get().n === 4;
  console.log(JSON.stringify(r)); process.exit(Object.values(r).every(Boolean) ? 0 : 1);
})().catch((e) => { console.log(e); process.exit(1); });
