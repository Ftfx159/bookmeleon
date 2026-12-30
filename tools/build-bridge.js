// Compiles the bridge with the C# compiler that is part of Windows.
const { execFileSync } = require('node:child_process'), path = require('node:path'), fs = require('node:fs');
module.exports = (out = path.join(__dirname, '..', 'build', 'bridge.exe')) => {
  const src = path.join(__dirname, '..', 'bridge', 'Bridge.cs'); if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(src).mtimeMs) return out;
  execFileSync(path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/optimize+', '/warnaserror+', '/target:winexe', '/platform:anycpu', `/out:${out}`, src], { stdio: 'inherit', windowsHide: true }); return out;
};
if (require.main === module) console.log(module.exports());
