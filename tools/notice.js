// Writes the page "Good to know" that the installer shows, from the app's own texts. One file per language, then the license.
const fs = require('node:fs'), path = require('node:path'), up = path.join(__dirname, '..'), license = fs.readFileSync(path.join(up, 'LICENSE'), 'utf8').trim();
function notice(code) { const w = JSON.parse(fs.readFileSync(path.join(up, 'src', 'ui', 'lang', `${code}.json`), 'utf8')), list = Object.keys(w).filter((k) => /^p\.\d+$/.test(k)).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))); return [w['set.privacy'], '', ...list.flatMap((k) => [`• ${w[k]}`, '']), '—', '', license, ''].join('\n').replace(/\r?\n/g, '\r\n'); }
if (require.main === module) for (const code of ['en', 'ja', 'ko', 'de', 'fr']) fs.writeFileSync(path.join(up, 'build', `license_${code}.txt`), '\ufeff' + notice(code)); // the installer needs the mark in front to read UTF-8
module.exports = { notice };
