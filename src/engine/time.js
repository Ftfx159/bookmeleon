// Browser clocks to Unix milliseconds. null means the browser did not record it.
const YEAR_1601 = 11644473600000n;
const LIMIT = 253402300800000; // year 10000
const ok = (ms) => (Number.isFinite(ms) && ms > 0 && ms < LIMIT ? ms : null);
const big = (v) => { try { return BigInt(v); } catch { return 0n; } };
/** Chromium: text, microseconds since 1601 */
const fromChromium = (v) => { const n = big(v ?? 0); return n <= 0n ? null : ok(Number(n / 1000n - YEAR_1601)); };
/** Firefox: microseconds since 1970 */
const fromFirefox = (v) => { const n = big(v ?? 0); return n <= 0n ? null : ok(Number(n / 1000n)); };
/** HTML bookmark files: seconds since 1970 */
const fromSeconds = (v) => (/^\d{1,12}$/.test(String(v ?? '')) ? ok(Number(v) * 1000) : null);
module.exports = { fromChromium, fromFirefox, fromSeconds, ok };
