// Where browser folders are. A development build can only ever see a made-up test folder.
const path = require('node:path'), fs = require('node:fs');

function roots({ packaged, env = process.env }) {
  if (packaged) return { local: env.LOCALAPPDATA, roaming: env.APPDATA, test: null };
  const test = env.BOOKMARK_SAVER_TEST_ROOT;
  if (!test) throw new Error('A development build reads only made-up profiles. Set BOOKMARK_SAVER_TEST_ROOT.');
  const full = fs.realpathSync(path.resolve(test));
  if (!fs.existsSync(path.join(full, 'made-up-profiles.txt'))) throw new Error('This is not a folder of made-up profiles.');
  return { local: path.join(full, 'Local'), roaming: path.join(full, 'Roaming'), test: full };
}
/** In a development build, refuse any path outside the test folder, links included. */
function guard(r, p) {
  if (!r.test) return p;
  const real = fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p);
  const rel = path.relative(r.test, real);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Refused: outside the test folder.');
  return p;
}
module.exports = { roots, guard };
