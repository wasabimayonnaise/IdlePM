#!/usr/bin/env node
// How often the things that may unlock PMs happen in Year 1 (25.0; design/projects-and-pms.md, sections 3 and 7). Report only.
// The player is "automation first", the one the win-rate targets are measured on (tests/autoplay.js); every value is this year's
// own counter (stats.js, newFeats), so it is what the permanent record would hold.
//   nice -n 19 node tests/sim-moments.js [--seeds=1-60] [--jobs=N] [--json=FILE]
// Never beside the browser flows, and on no more than half of the cores.
'use strict';
const os = require('os'), cp = require('child_process'), E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const WANT = [['built', 6, 'Jobs finishing Construction in one week'], ['clean', 1, 'months with no issue'], ['risky', 3, 'Risky wins in a row'], ['day', 4, 'Jobs cleared on one workday, no ability'], ['bank', 50000, 'bonus banked at once']];
function play(seed) {
  const first = {}; let state;
  AP.playYears(E, JSON.parse(JSON.stringify(CONFIG)), { seed: seed, policy: AP.PRESETS.good, clicker: 'automation', years: 1, tree: 'auto', abilities: true,
    afterEndWeek: (s) => { state = s; WANT.forEach(([k, n]) => { if (!first[k] && s.stats.feats[k] >= n) first[k] = s.week; }); } });
  const f = state.stats.feats, log = state.issueLog, y = E.fiscalYearView(state);
  return { seed: seed, won: y.won, weeks: state.week, first: first, best: Object.fromEntries(WANT.map(([k]) => [k, f[k]])), earned: Math.round(state.runTotals.bonusPassings), spent: f.spent,
    issues: log.length, rolls: log.filter((i) => i.outcome && i.outcome.kind === 'risky').length, wins: log.filter((i) => i.outcome && i.outcome.kind === 'risky' && i.outcome.success).length, safe: log.filter((i) => i.outcome && i.outcome.kind === 'safe').length };
}
async function main() {
  const [a, b] = String(ARGS.seeds || '1-60').split('-').map(Number), last = b || a;
  if (ARGS.batch) { const out = []; for (let s = a; s <= last; s++) out.push(play(s)); process.stdout.write(JSON.stringify(out)); return; }
  const all = []; let next = a;
  const work = async () => { while (next <= last) { const s = next++; all.push(...await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch', '--seeds=' + s], (err, so, se) => err ? no(new Error(se || err.message)) : ok(JSON.parse(so))))); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length / 2))) }, work));
  all.sort((x, y) => x.seed - y.seed);
  const at = (l, q) => l.slice().sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(q * l.length))], mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
  console.log('Year 1, seeds ' + a + '-' + last + ', automation first: ' + all.filter((r) => r.won).length + ' of ' + all.length + ' years won\n');
  console.log('| Needs | Years with it | First seen (median week) | Best value: median | middle half | range |\n| --- | --- | --- | --- | --- | --- |');
  WANT.forEach(([k, n, text]) => { const v = all.map((r) => r.best[k]), w = all.filter((r) => r.first[k]).map((r) => r.first[k]), f = (x) => x.toLocaleString('en-US');
    console.log('| ' + f(n) + ' ' + text + ' | ' + w.length + ' of ' + all.length + ' (' + Math.round(100 * w.length / all.length) + '%) | ' + (w.length ? at(w, 0.5) : '-') + ' | ' + f(at(v, 0.5)) + ' | ' + f(at(v, 0.25)) + ' to ' + f(at(v, 0.75)) + ' | ' + f(Math.min(...v)) + ' to ' + f(Math.max(...v)) + ' |'); });
  console.log('\nIssues a year: ' + mean(all.map((r) => r.issues)).toFixed(1) + '; Risky rolls ' + mean(all.map((r) => r.rolls)).toFixed(1) + ' (won ' + mean(all.map((r) => r.wins)).toFixed(1) + '), Safe ' + mean(all.map((r) => r.safe)).toFixed(1) + '. Years with fewer than 3 rolls: ' + all.filter((r) => r.rolls < 3).length + '.');
  console.log('Bonus earned a year: ' + Math.round(mean(all.map((r) => r.earned))).toLocaleString('en-US') + ' (most ' + Math.max(...all.map((r) => r.earned)).toLocaleString('en-US') + '); spent in the tree before the close: ' + Math.round(mean(all.map((r) => r.spent))).toLocaleString('en-US') + '.');
  if (ARGS.json) require('fs').writeFileSync(String(ARGS.json), JSON.stringify(all));
}
main().catch((e) => { console.error(e); process.exit(1); });
