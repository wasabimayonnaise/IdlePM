#!/usr/bin/env node
// Balance report for the PMs (release 26.0; design/projects-and-pms.md, section 3). Report only: it changes nothing.
//
// "Automation first" (tests/autoplay.js) plays Years 1 to 3 of the same seeds with no PM and with each PM, and a player who keeps
// tapping by hand (`by-hand`) with no PM and with Jules. A player with a PM never replaces the signature card and upgrades it with
// the draft pick as soon as the tokens are there; nothing else is played differently.
// For each year: won out of the years started, the average raw passings, and how much more than No PM that is on the seeds where
// both played the year. Then the tier the signature card had at each year's end. `all`: every year both played, together.
//
//   nice -n 19 node tests/sim-pms.js [--seeds=1-60] [--years=3] [--jobs=N (default half of the CPUs)] [--runs=automation:none,automation:dana] [--json=FILE] [--with=FILE]
//
// --with: games of an earlier --json file on the same seeds, for the runs not in --runs (No PM never changes with a PM's numbers).
//
// Never beside the browser flows.
'use strict';
const os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js'), PMS = require('../src/pms.js');
const RUNS = ['automation:none'].concat(PMS.PLAYABLE.map((p) => 'automation:' + p), 'by-hand:none', 'by-hand:jules');

function play(run, seed, years) {
  const [clicker, pm] = run.split(':'), tiers = [];
  const r = AP.playYears(E, JSON.parse(JSON.stringify(CONFIG)), { seed: seed, policy: AP.PRESETS.good, clicker: clicker, years: years, tree: 'auto', abilities: true, pm: pm === 'none' ? undefined : pm,
    afterYear: (y) => { if (y.state.pm) tiers.push(y.state.pm.tier); } });
  return { run: run, seed: seed, years: r.years, tiers: tiers };
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, num = (x) => Math.round(x).toLocaleString('en-US'), sum = (a) => a.reduce((x, y) => x + y, 0);
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(JSON.parse(ARGS.batch).map((x) => play(...x)))); return; }
  const [a, b] = String(ARGS.seeds || '1-60').split('-').map(Number), years = +(ARGS.years || 3), runs = ARGS.runs ? String(ARGS.runs).split(',') : RUNS, todo = [], all = [];
  for (let s = a; s <= (b || a); s++) runs.forEach((r) => todo.push([r, s, years]));
  const work = async () => { while (todo.length) { const batch = todo.splice(0, 1); all.push(...await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(batch)], { maxBuffer: 1 << 26 }, (e, so) => e ? no(e) : ok(JSON.parse(so))))); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length / 2))) }, work));
  if (ARGS.with) JSON.parse(require('fs').readFileSync(String(ARGS.with), 'utf8')).forEach((x) => { if (runs.indexOf(x.run) < 0 && x.seed >= a && x.seed <= (b || a)) all.push(x); });
  if (ARGS.json) require('fs').writeFileSync(String(ARGS.json), JSON.stringify(all));
  console.log('Seeds ' + a + '-' + (b || a) + ', Years 1 to ' + years + '. ' + JSON.stringify(PMS.BALANCE));
  runs.forEach((run) => {
    const mine = all.filter((x) => x.run === run), base = all.filter((x) => x.run === run.split(':')[0] + ':none'), more = (y) => {
      let p = 0, q = 0;
      mine.forEach((m) => { const n = base.find((x) => x.seed === m.seed); (y === undefined ? m.years.map((_, i) => i) : [y]).forEach((i) => { if (n && m.years[i] && n.years[i]) { p += m.years[i].raw; q += n.years[i].raw; } }); });
      return q ? (100 * (p / q - 1)).toFixed(1) + '%' : '-';
    };
    console.log('\n' + run);
    for (let y = 0; y < years; y++) {
      const l = mine.map((x) => x.years[y]).filter(Boolean), t = mine.map((x) => x.tiers[y]).filter(Boolean);
      if (l.length) console.log('  Year ' + (y + 1) + ': won ' + l.filter((x) => x.won).length + ' of ' + l.length + ' (' + (100 * l.filter((x) => x.won).length / l.length).toFixed(0) + '%), raw passings ' + num(mean(l.map((x) => x.raw))) +
        (/:none$/.test(run) ? '' : ', against No PM ' + more(y) + ', tier at its end ' + ['C', 'B', 'A', 'S'].map((k) => k + ' ' + t.filter((x) => x === k).length).join(', ')));
    }
    const all3 = mine.filter((x) => x.years.length === years && x.years.every((y) => y.won)).length;
    console.log('  all three won: ' + all3 + ' of ' + mine.length + (/:none$/.test(run) ? '' : '; all years: ' + more() + ' more than No PM'));
  });
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
