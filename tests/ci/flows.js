// One part of all browser flows, the full-year ones too, for GitHub: node tests/ci/flows.js --browser=firefox|chrome --shard=2/5
// Every flow gets its own process and browser (tests/browser/run.js), a few at a time. The parts are made equally long with the
// seconds in times.json (from an earlier run; 20 where a flow is not in it). --repeat=a,b,c runs only those, --times=10 times each and
// with no second try (.github/workflows/repeat.yml). Not for a PC: tests/pc.js runs flows there.
'use strict';
const cp = require('child_process'), fs = require('fs'), path = require('path'), say = require('./say.js');
const ROOT = path.join(__dirname, '../..'), ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); if (m) ARGS[m[1]] = m[2]; });
const browser = ARGS.browser === 'chrome' ? 'brave' : ARGS.browser, [part, of] = (ARGS.shard || '1/1').split('/').map(Number), WORKERS = +(ARGS.workers || (browser === 'firefox' ? 2 : 3));
let times = {}; try { times = JSON.parse(fs.readFileSync(path.join(__dirname, 'times.json'), 'utf8'))[ARGS.browser] || {}; } catch (e) { /* none yet */ }
const { DEFAULT_ORDER } = require('../browser/flows.js'), cost = (n) => times[n] || (/year-special/.test(n) ? 700 : 20);
const names = DEFAULT_ORDER.concat('year-special', 'phone-year-special', browser === 'firefox' ? ['draft-fit'] : []).sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1));
const parts = Array.from({ length: of }, () => ({ s: 0, l: [] })); names.forEach((n) => { const p = parts.reduce((a, b) => b.s < a.s ? b : a); p.l.push(n); p.s += cost(n); });
const again = (ARGS.repeat || '').split(',').filter((n) => DEFAULT_ORDER.indexOf(n) >= 0);
const todo = ARGS.repeat ? [].concat(...Array.from({ length: +(ARGS.times || 10) }, () => again)) : parts[part - 1].l.slice(), done = [];
const one = (n) => new Promise((ok) => { const t = Date.now(); cp.execFile(process.execPath, ['tests/browser/run.js', '--browser=' + browser, '--flow=' + n, '--timeout=300'], { cwd: ROOT, maxBuffer: 1 << 28 }, (e, out, err) => {
  const r = { n, s: Math.round((Date.now() - t) / 1000), ok: !e, out: out + err }; done.push(r); console.log((r.ok ? 'PASS ' : 'FAIL ') + n + ' ' + r.s + ' s' + '\n' + r.out.trim().split('\n').slice(1).join('\n')); ok(); }); });
(async () => {
  const t0 = Date.now(); await Promise.all(Array.from({ length: WORKERS }, async () => { while (todo.length) await one(todo.shift()); }));
  // A flow that failed gets one more try, alone on the computer. Passing then, it was only too slow; it is named in the result.
  const slow = []; for (const f of ARGS.repeat ? [] : done.filter((r) => !r.ok).slice(0, 4)) { const i = done.indexOf(f); await one(f.n); const b = done.pop(); if (b.ok) { slow.push(f); done[i] = b; } }
  const bad = done.filter((r) => !r.ok), text = ARGS.browser + ' ' + (ARGS.shard || 'again and again') + ': ' + (done.length - bad.length) + ' of ' + done.length + ' flows passed in ' + Math.round((Date.now() - t0) / 1000) + ' s.' + (slow.length ? ' Passed only at a second try, alone: ' + slow.map((r) => r.n).join(', ') + '.' : '') + (bad.length ? ' Failed: ' + bad.map((r) => r.n).join(', ') : '');
  const why = (r) => { const l = r.out.split('\n'), i = l.findIndex((x) => /^ +FAIL/.test(x)); return (i < 0 ? r.out.slice(-900) : l.slice(i, i + 6).join('\n')).slice(0, 1500); };
  if (ARGS.repeat) say.notice('Each', again.map((n) => n + ': ' + done.filter((r) => r.n === n && r.ok).length + ' of ' + done.filter((r) => r.n === n).length).join(', '));
  console.log('\n' + text); say.summary(text); say.notice('Flows', text); if (slow.length) say.notice('First try', slow.map((r) => why(r).slice(0, 500)).join('\n')); say.notice('Seconds', JSON.stringify(Object.fromEntries(done.map((r) => [r.n, r.s]))));
  bad.slice(0, 9).forEach((r) => say.error(r.n, why(r))); if (bad.length > 9) say.notice('More failures', bad.slice(9).map((r) => r.n + ': ' + why(r).slice(0, 350)).join('\n'));
  process.exit(bad.length || !done.length ? 1 : 0);
})();
