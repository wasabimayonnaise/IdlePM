#!/usr/bin/env node
// How often each achievement is reached in the first three years, and when (release 27.0; design/projects-and-pms.md, section 5). Report only.
//
// Plays the same seeds with No PM ("automation first", tests/autoplay.js) and with each PM the way that PM is made for (sim-pms.js), one
// Project a seed, and keeps a permanent record as the page does: the moments after every week, a row after every year. Clicks count as
// the page counts them (by hand, held).
//
//   node tests/sim-achievements.js [--seeds=1-60] [--years=3] [--jobs=N] [--runs=automation:none,risky:vic] [--json=FILE] [--shard=2/20] [--join=DIR]
//
// 60 seeds take hours of processor time: run it on GitHub (.github/workflows/achievements.yml), not on a PC.
'use strict';
const os = require('os'), cp = require('child_process'), fs = require('fs'), path = require('path');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js'), REC = require('../src/record.js'), ACH = require('../src/achievements.js'), H = require('../src/history.js'), TR = require('../src/tree.js'), SV = require('../src/save.js');
const PLAYERS = { automation: {}, 'by-hand': { clicker: 'by-hand' }, risky: { issues: 'risky' }, safe: { issues: 'A' } };
const RUNS = ['automation:none', 'automation:dana', 'automation:theo', 'by-hand:jules', 'by-hand:hank', 'automation:priya', 'safe:rosalind', 'automation:mina', 'risky:vic', 'automation:gordon', 'automation:peg'];
const DAY = 864e5, iso = (week) => new Date(Date.UTC(2026, 0, 1) + week * DAY).toISOString(), weekOf = (at) => Math.round((Date.parse(at) - Date.UTC(2026, 0, 1)) / DAY);

function play(name, seed, years) {
  const [player, pm] = name.split(':'), who = pm === 'none' ? null : pm, perYear = [];
  const count = (kind, f) => function (s) { const r = f.apply(null, arguments); if (r && r.ok) s.stats.input[kind]++; return r; };
  const G = Object.assign({}, E, { followUp: count('mouse', E.followUp), hitRework: count('mouse', E.hitRework), heldClick: count('held', E.heldClick) });
  const run = (year) => ({ id: 's' + seed + (year > 1 ? '-y' + year : ''), projectId: 's' + seed, build: SV.BUILD, seed: seed, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso(0), length: 3, pm: who });
  let rec = REC.empty();
  const keep = (s, week, over) => {
    const r = run(s.year), at = iso((s.year - 1) * 48 + week);
    rec = REC.note(rec, r, s.year, REC.reached(s, TR), at);
    if (over) rec = REC.add(rec, REC.row(H.entry(s, r, 'finished', at)));
    rec = ACH.earn(REC.unlocks(rec, at), at);
  };
  const res = AP.playYears(G, JSON.parse(JSON.stringify(CONFIG)), Object.assign({ seed: seed, policy: AP.PRESETS.good, clicker: 'automation', years: years, tree: 'auto', abilities: true, pm: who || undefined,
    afterEndWeek: (s) => keep(s, s.week), afterYear: (y) => { keep(y.state, 48, true); const c = y.state.special.count; perYear.push([c.escalations, c.cleared]); } }, PLAYERS[player]));
  const got = {}, value = {}, f = ACH.facts(rec);
  ACH.LIST.forEach((a) => { if (a.pm && a.pm !== who) return; if (rec.ach && rec.ach[a.id]) got[a.id] = weekOf(rec.ach[a.id].at); value[a.id] = ACH.progress(rec, a.id, f).value; });
  return { run: name, seed: seed, years: res.years, got: got, value: value, escalations: perYear };
}

const files = (dir) => [].concat(...fs.readdirSync(dir, { withFileTypes: true }).map((d) => d.isDirectory() ? files(path.join(dir, d.name)) : /\.json$/.test(d.name) ? [path.join(dir, d.name)] : []));
const mid = (l) => l.slice().sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)], n = (x) => x.toLocaleString('en-US');
const when = (w) => 'Y' + Math.min(3, Math.floor((w - 1) / 48) + 1) + ' W' + ((w - 1) % 48 + 1);
// Other targets to compare: how many of the games' last values reach them.
const OTHER = { 'over-delivered': [10, 15, 20], 'rest-in-peace': [15, 20, 50], persistent: [25000, 50000], 'big-moment': [12, 16, 20, 25], 'big-spender': [25000, 50000], 'rubber-stamped': [20, 30], 'boss-level': [15, 20], 'rainy-day-fund': [8000, 15000] };
// For each run: how many seeds earned it, the middle one's week, and the middle and highest value after all the years that were played.
function report(all) {
  const say = require('./ci/say.js'), texts = [];
  RUNS.filter((r) => all.some((x) => x.run === r)).forEach((r) => {
    const games = all.filter((x) => x.run === r), ids = ACH.LIST.filter((a) => a.id in games[0].value);
    const rows = ids.map((a) => { const e = games.filter((g) => a.id in g.got).map((g) => g.got[a.id]), v = games.map((g) => g.value[a.id]), by = [1, 2, 3].map((y) => e.filter((w) => w <= 48 * y).length); return '| ' + [a.id, n(a.target), e.length + ' of ' + games.length, by.join(' / '), e.length ? when(mid(e)) : '-', n(mid(v)), n(Math.max(...v))].join(' | ') + ' |'; });
    const other = ids.filter((a) => OTHER[a.id]).map((a) => a.id + ' ' + OTHER[a.id].map((t) => n(t) + ': ' + games.filter((g) => g.value[a.id] >= t).length).join(', ')).join('; ');
    const esc = [].concat(...games.map((g) => g.escalations)), full = esc.filter((x) => x[0] && x[1] >= x[0]).length;
    const text = '**' + r + '**, ' + games.length + ' seeds; years started ' + [1, 2, 3].map((y) => games.filter((g) => g.years.length >= y).length).join(' / ') + '; years with every Escalation beaten ' + full + ' of ' + esc.length + ', met a year ' + mid(esc.map((x) => x[0])) + '\n\n' +
      ['| Achievement | Target | Earned | By Year 1 / 2 / 3 | Middle one | Middle value | Highest |', '|---|---|---|---|---|---|---|'].concat(rows).join('\n') + '\n\nAt other targets: ' + other;
    console.log('\n' + text); say.summary(text); texts.push(text);
  });
  // GitHub shows ten notes of a step at most: two runs share one.
  for (let i = 0; i < texts.length; i += 2) say.notice('Achievements', texts.slice(i, i + 2).join('\n\n'));
}
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(play(...JSON.parse(ARGS.batch)))); return; }
  if (ARGS.join) { report([].concat(...files(String(ARGS.join)).map((f) => JSON.parse(fs.readFileSync(f, 'utf8'))))); return; }
  const [a, b] = String(ARGS.seeds || '1-60').split('-').map(Number), [part, of] = String(ARGS.shard || '1/1').split('/').map(Number), todo = [], all = [], years = +(ARGS.years || 3);
  for (let s = a; s <= (b || a); s++) (ARGS.runs ? String(ARGS.runs).split(',') : RUNS).forEach((r) => todo.push([r, s, years]));
  const mine = todo.filter((_, i) => i % of === part - 1);
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length / 2))) }, async () => { while (mine.length) { const x = mine.shift(); all.push(await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(x)], { maxBuffer: 1 << 26 }, (e, so) => e ? no(e) : ok(JSON.parse(so))))); console.log(x[0] + ' seed ' + x[1]); } }));
  if (ARGS.json) fs.writeFileSync(String(ARGS.json), JSON.stringify(all)); else report(all);
}
main().catch((e) => { console.error(e); process.exit(1); });
