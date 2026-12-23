#!/usr/bin/env node
// Balance report for a year's Jobs (Build 20; design/jobs.md, section 13). Report only: it changes nothing.
//
// The autoplay plays Year 1 on many seeds, clicking as a distracted player and not at all (tests/autoplay.js, CLICKERS), and
// reports the years won: in all, and by thirds of the seeds, by the year's share of multi-housing Jobs and of underground
// housings (a housing that is both counts half).
//
//   node tests/sim-jobs.js
//   node tests/sim-jobs.js --construction=0.93,0.9        # other values of the main difficulty dial
//
// Options: --seeds=A-B (default 1-200), --player=<name> (default good), --clickers=a,b (default distracted,none),
// --jobs=N (processes; default 3/4 of the CPUs).
'use strict';
const os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js');
const UNDER = { aerial: 0, both: 0.5, underground: 1 };

function batch(o) {
  const C = JSON.parse(JSON.stringify(CONFIG)), out = [];
  C.jobRules.work.construction = o.construction;
  for (let seed = o.from; seed <= o.to; seed++) {
    const jobs = [].concat(...Object.values(E.newRun(C, { seed: seed }).schedule).map((bs) => [].concat(...bs.map((b) => b.jobs))));
    const lines = [].concat(...jobs.map((j) => j.lines));
    const run = AP.playYears(E, C, { seed: seed, policy: AP.PRESETS[o.player], clicker: o.clicker === 'none' ? undefined : o.clicker, years: 1 });
    out.push({ key: o.key, seed: seed, won: run.years[0].won, raw: run.years[0].raw, multi: jobs.filter((j) => j.housings > 1).length / jobs.length,
      under: lines.reduce((a, x) => a + UNDER[x], 0) / lines.length });
  }
  return out;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const won = (r) => (100 * mean(r.map((x) => +x.won))).toFixed(1) + '% (' + r.filter((x) => x.won).length + ' of ' + r.length + ')';
function thirds(rows, by) {
  const r = rows.slice().sort((a, b) => a[by] - b[by] || a.seed - b.seed), n = r.length;
  return [0, 1, 2].map((i) => r.slice(Math.round(i * n / 3), Math.round((i + 1) * n / 3)));
}
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(batch(JSON.parse(ARGS.batch)))); return; }
  const [a, b] = String(ARGS.seeds || '1-200').split('-').map(Number), last = b || a, player = ARGS.player || 'good', specs = [], keys = [];
  const dials = ARGS.construction ? String(ARGS.construction).split(',').map(Number) : [CONFIG.jobRules.work.construction];
  dials.forEach((d) => String(ARGS.clickers || 'distracted,none').split(',').forEach((c) => {
    const key = c + ', construction ' + d; keys.push(key);
    for (let s = a; s <= last; s += 5) specs.push({ key: key, clicker: c, construction: d, player: player, from: s, to: Math.min(last, s + 4) });
  }));
  const all = []; let next = 0;
  const work = async () => { while (next < specs.length) { const sp = specs[next++]; all.push(...await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(sp)], { maxBuffer: 1 << 28 }, (err, so, se) => err ? no(new Error(se || err.message)) : ok(JSON.parse(so))))); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length * 0.75))) }, work));
  console.log('Year 1, seeds ' + a + '-' + last + ', player ' + player);
  keys.forEach((k) => {
    const r = all.filter((x) => x.key === k);
    console.log('\n' + k + ': won ' + won(r) + ', raw passings ' + Math.round(mean(r.map((x) => x.raw))).toLocaleString('en-US') + ' on average, ' + Math.min(...r.map((x) => x.raw)).toLocaleString('en-US') + ' at least');
    [['multi', 'multi-housing Jobs'], ['under', 'underground housings']].forEach(([by, name]) => thirds(r, by).forEach((t, i) => {
      console.log('  ' + ['fewest', 'middle', 'most'][i].padEnd(7) + name + ' (' + (100 * mean(t.map((x) => x[by]))).toFixed(0) + '%): ' + won(t));
    }));
  });
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
