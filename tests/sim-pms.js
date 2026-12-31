#!/usr/bin/env node
// Balance report for the PMs (release 26.0; design/projects-and-pms.md, section 3). Report only: it changes nothing.
//
// "Automation first" (tests/autoplay.js) plays Years 1 to 3 of the same seeds with no PM and with each PM. PLAYERS are others: each
// plays the way a PM is made for, with that PM and with none. By hand: keeps clicking when the robots are at work (Jules, Hank); field: the
// same, Jobs in Construction first (Hank); risky: takes every Risky choice (Vic, who flips every coin); safe: every Safe one (Rosalind).
// Peg keeps the best perk of last year and uses her free rerolls until an offer is worth it. A player with a PM never replaces the signature card and upgrades it with
// the draft pick as soon as the tokens are there; nothing else is played differently.
// For each year: won out of the years started, the average raw passings, and how much more than No PM that is on the seeds where
// both played the year. Then the tier the signature card had at each year's end. `all`: every year both played, together.
//
//   nice -n 19 node tests/sim-pms.js [--seeds=1-60] [--years=3] [--jobs=N (default half of the CPUs)] [--runs=automation:none,automation:dana] [--json=FILE] [--with=FILE]
//
// --with: games of an earlier --json file on the same seeds, for the runs not in --runs (No PM never changes with a PM's numbers).
//
// --shard=2/12: only every 12th seed, from the 2nd. --join=DIR: play nothing, report all .json files in DIR together.
//
// --for=TEXT: only the PMs named in it, each with No PM played the same way (the tag balance-100-rosalind1 asks for Rosalind's).
//
// The aim (design/projects-and-pms.md, section 3) is about the share of seeds that win all three years, against No PM played the
// same way. 100 seeds take hours of processor time: run it on GitHub (.github/workflows/balance.yml), not on a PC.
'use strict';
const os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js'), PMS = require('../src/pms.js');
const PLAYERS = { automation: {}, 'by-hand': { clicker: 'by-hand' }, field: { clicker: 'field' }, risky: { issues: 'risky' }, safe: { issues: 'A' } };
const RUNS = ['automation:none', 'automation:priya', 'automation:mina', 'automation:gordon', 'automation:peg', 'by-hand:none', 'by-hand:hank', 'field:none', 'field:hank', 'risky:none', 'risky:vic', 'safe:none', 'safe:rosalind', 'automation:rosalind'];
// The three of 26.0, whose games are the same since: --runs=before.
const BEFORE = ['automation:none', 'automation:dana', 'automation:theo', 'automation:jules', 'by-hand:none', 'by-hand:jules'];

function asked(text) {
  const mine = RUNS.filter((r) => !/:none$/.test(r) && String(text || '').indexOf(r.split(':')[1]) >= 0);
  return mine.length ? RUNS.filter((r) => mine.indexOf(r) >= 0 || mine.some((m) => m.split(':')[0] + ':none' === r)) : RUNS;
}
function play(run, seed, years) {
  const [player, pm] = run.split(':'), tiers = [];
  const r = AP.playYears(E, JSON.parse(JSON.stringify(CONFIG)), Object.assign({ seed: seed, policy: AP.PRESETS.good, clicker: 'automation', years: years, tree: 'auto', abilities: true, pm: pm === 'none' ? undefined : pm,
    afterYear: (y) => { if (y.state.pm) tiers.push(y.state.pm.tier); } }, PLAYERS[player]));
  return { run: run, seed: seed, years: r.years, tiers: tiers };
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, num = (x) => Math.round(x).toLocaleString('en-US'), sum = (a) => a.reduce((x, y) => x + y, 0);
function files(dir) { const fs = require('fs'), path = require('path'); return [].concat(...fs.readdirSync(dir, { withFileTypes: true }).map((d) => d.isDirectory() ? files(path.join(dir, d.name)) : /\.json$/.test(d.name) ? [path.join(dir, d.name)] : [])); }
// Wins in each year (of the seeds that reached it), all three years, the points above No PM, and the raw passings.
function table(all, runs) {
  const say = require('./ci/say.js'), wins3 = (r) => { const m = all.filter((x) => x.run === r); return m.length ? 100 * m.filter((x) => x.years.length === 3 && x.years.every((y) => y.won)).length / m.length : 0; };
  const rows = runs.filter((r) => all.some((x) => x.run === r)).map((r) => { const m = all.filter((x) => x.run === r), base = r.split(':')[0] + ':none', y = [0, 1, 2].map((i) => m.map((x) => x.years[i]).filter(Boolean));
    return '| ' + [r, m.length].concat(y.map((l) => l.length ? l.filter((x) => x.won).length + ' of ' + l.length : '-'), wins3(r).toFixed(1) + '%', r === base ? '-' : (wins3(r) - wins3(base) >= 0 ? '+' : '') + (wins3(r) - wins3(base)).toFixed(1), y.map((l) => l.length ? num(mean(l.map((x) => x.raw))) : '-').join(' / ')).join(' | ') + ' |'; });
  const text = ['| Player and PM | Seeds | Year 1 | Year 2 | Year 3 | All three | Points | Raw passings, Years 1 / 2 / 3 |', '|---|---|---|---|---|---|---|---|'].concat(rows).join('\n');
  console.log('\n' + text); say.summary(text); say.notice('Balance', JSON.stringify(PMS.BALANCE) + '\n' + text);
}
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(JSON.parse(ARGS.batch).map((x) => play(...x)))); return; }
  const [a, b] = String(ARGS.seeds || '1-60').split('-').map(Number), years = +(ARGS.years || 3), runs = ARGS.runs === 'before' ? BEFORE : ARGS.runs ? String(ARGS.runs).split(',') : asked(ARGS.for), todo = [], all = [];
  const [part, of] = String(ARGS.shard || '1/1').split('/').map(Number);
  for (let s = a; s <= (b || a) && !ARGS.join; s++) if ((s - 1) % of === part - 1) runs.forEach((r) => todo.push([r, s, years]));
  const work = async () => { while (todo.length) { const batch = todo.splice(0, 1); all.push(...await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(batch)], { maxBuffer: 1 << 26 }, (e, so) => e ? no(e) : ok(JSON.parse(so))))); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length / 2))) }, work));
  if (ARGS.join) files(String(ARGS.join)).forEach((f) => all.push(...JSON.parse(require('fs').readFileSync(f, 'utf8'))));
  if (ARGS.with) JSON.parse(require('fs').readFileSync(String(ARGS.with), 'utf8')).forEach((x) => { if (runs.indexOf(x.run) < 0 && x.seed >= a && x.seed <= (b || a)) all.push(x); });
  if (ARGS.json) require('fs').writeFileSync(String(ARGS.json), JSON.stringify(all));
  console.log((ARGS.join ? all.length + ' games' : 'Seeds ' + a + '-' + (b || a)) + ', Years 1 to ' + years + '. ' + JSON.stringify(PMS.BALANCE));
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
  if (!ARGS.shard) table(all, runs);
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
