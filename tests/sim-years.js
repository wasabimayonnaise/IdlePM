#!/usr/bin/env node
// Balance report for the years of a Project (Build 21; design/economy.md, "Later years"). Report only: it changes nothing.
//
// The autoplay plays on while it wins, buying from the tech tree at every quarter close (first the way to Intake Calls) and
// using the "Bring in a Job" pad, as a distracted clicker and with no clicks (tests/autoplay.js). For each year: the wins out of
// the years started, the average raw passings and goal, and the Jobs the pad brought in. Then what the bank held at the first
// quarter close, against the price of the way to Intake Calls.
//
//   node tests/sim-years.js
//   node tests/sim-years.js --passings=1.2,1.3/1.2/1.2    # other values of config.years.passingsGrowth: one for every year, or into Year 2 / Year 3 / later
//
// Options: --seeds=A-B (default 1-200), --years=N (default 5), --player=<name> (default good), --tree=<mode> (default pad),
// --clickers=a,b (default distracted,none; holding: the distracted player who also buys Steady Hand and holds, Build 22;
// a clicker may name its own way of buying, as holding:holdOnly), --jobs=N (processes; default half of the CPUs), --json=FILE
// (every seed's years, closes and click work too).
//
// --clickers=NAME@3: that player with 3 clicks a second. automation-v1: "automation first" as first measured (commit a080d86).
//
// How to run it: at the lowest priority (nice -n 19), on no more than half of the cores, never beside the browser flows; 60 seeds
// (--seeds=1-60) to explore, 200 for a final check.
//
// Openings (23.0). "Automation first" is the player the win-rate targets are measured on: node tests/sim-years.js --years=3
// Its other orders (24.0): --clickers=automation:auto,automation:auto-robots,automation:auto-plain (an ability after two auto-clickers,
// after all five, or none).
//   --clickers=automation,automation-v1,distracted,distracted:board-ce,distracted:board-design,distracted:board-permit,distracted:board-construction,distracted:board-activation
'use strict';
const os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js');

// 'automation@3': automation with 3 clicks a second.
function clicker(name) {
  const [n, rate] = name.split('@');
  return rate ? Object.assign({}, AP.CLICKERS[n], { rate: +rate }) : n;
}
function batch(o) {
  const C = JSON.parse(JSON.stringify(CONFIG)), out = [];
  C.years.passingsGrowth = o.passings;
  for (let seed = o.from; seed <= o.to; seed++) {
    const pads = {}, run = AP.playYears(E, C, { seed: seed, policy: AP.PRESETS[o.player], clicker: o.clicker === 'none' ? undefined : clicker(o.clicker), years: o.years, tree: o.tree, abilities: o.tree === 'auto' || o.tree === 'auto-robots',
      afterEndWeek: (s) => { pads[s.year] = s.intake.used.length; } });
    out.push({ key: o.key, seed: seed, closes: run.closes, clickWork: run.clickWork, used: run.used, banks: run.closes.filter((c) => c.year === 1).map((c) => c.bankBefore), steady: run.closes.find((c) => c.bought.some((b) => b.id === 'construction-steady-hand')) || null, bank: run.closes.length ? run.closes[0].bankBefore : null, years: run.years.map((y) => Object.assign({ pad: pads[y.year] }, y)),
      pad: (run.closes.find((c) => c.bought.some((b) => b.id === 'ce-intake-calls')) || null) });
  }
  return out;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, num = (x) => Math.round(x).toLocaleString('en-US');
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(batch(JSON.parse(ARGS.batch)))); return; }
  const [a, b] = String(ARGS.seeds || '1-200').split('-').map(Number), last = b || a, years = +(ARGS.years || 5), specs = [], keys = [];
  String(ARGS.passings || CONFIG.years.passingsGrowth.join('/')).split(',').map((x) => { const l = x.split('/').map(Number); return [0, 1, 2].map((i) => l[Math.min(i, l.length - 1)]); }).forEach((g) => String(ARGS.clickers || 'distracted,none').split(',').forEach((c) => {
    const key = c + ', passings x ' + g.join(' / '); keys.push(key);
    for (let s = a; s <= last; s += 4) specs.push({ key: key, clicker: c.split(':')[0], passings: g, player: ARGS.player || 'good', tree: c.split(':')[1] || ARGS.tree || (c === 'holding' ? 'hold' : /^automation-v1/.test(c) ? 'auto-v1' : /^automation/.test(c) ? 'auto' : 'pad'), years: years, from: s, to: Math.min(last, s + 3) });
  }));
  const all = []; let next = 0;
  const work = async () => { while (next < specs.length) { const sp = specs[next++]; all.push(...await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(sp)], { maxBuffer: 1 << 28 }, (err, so, se) => err ? no(new Error(se || err.message)) : ok(JSON.parse(so))))); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length / 2))) }, work));
  console.log('Seeds ' + a + '-' + last + ', player ' + (ARGS.player || 'good') + ', tree ' + (ARGS.tree || 'pad'));
  if (ARGS.json) require('fs').writeFileSync(String(ARGS.json), JSON.stringify(all));
  keys.forEach((k) => {
    const r = all.filter((x) => x.key === k);
    console.log('\n' + k);
    for (let y = 1; y <= years; y++) {
      const l = r.map((x) => x.years[y - 1]).filter(Boolean); if (!l.length) break;
      const w = l.filter((x) => x.won).length;
      console.log('  Year ' + y + ': won ' + w + ' of ' + l.length + ' (' + (100 * w / l.length).toFixed(1) + '%), raw passings ' + num(mean(l.map((x) => x.raw))) + ', goal ' + num(mean(l.map((x) => x.goal))) + ', pad Jobs ' + mean(l.map((x) => x.pad)).toFixed(1));
    }
    const banks = r.map((x) => x.bank).filter((x) => x !== null).sort((x, y) => x - y), T = E.tree, s = E.newRun(CONFIG, { seed: 1 });
    let need = 0; const prices = ['ce-start', 'ce-load-study-templates', 'ce-intake-calls'].map((id) => { const c = T.cost(s, id); need += c; s.tree.levels[id] = 1; return num(c); });
    const got = (q) => r.filter((x) => x.pad && x.pad.year === 1 && x.pad.quarter === q).length;
    console.log('  First quarter close: bank ' + num(banks[banks.length >> 1]) + ' in the middle (' + num(banks[Math.floor(banks.length * 0.25)]) + ' to ' + num(banks[Math.floor(banks.length * 0.75)]) + ' for the middle half); needs ' + prices.join(' + ') + ' = ' + num(need) +
      ', in the bank on ' + banks.filter((x) => x >= need).length + ' of ' + banks.length + ' seeds. Intake Calls bought in Year 1 at Q1 ' + got(1) + ', Q2 ' + got(2) + ', Q3 ' + got(3) + ', Q4 ' + got(4));
    const mid = (l) => l.length ? num(l.slice().sort((x, y) => x - y)[l.length >> 1]) : '-', t = E.newRun(CONFIG, { seed: 1 });
    let way = 0; const cost = ['construction-start', 'construction-check-in-radio', 'construction-steady-hand'].map((id) => { const c = T.cost(t, id); way += c; t.tree.levels[id] = 1; return num(c); });
    const at = (y, q) => r.filter((x) => x.steady && x.steady.year === y && x.steady.quarter === q).length;
    console.log('  Bank at Year 1\'s closes, in the middle: ' + [0, 1, 2, 3].map((q) => 'Q' + (q + 1) + ' ' + mid(r.map((x) => x.banks[q]).filter((x) => x !== undefined))).join(', ') + '. The way to Steady Hand alone: ' + cost.join(' + ') + ' = ' + num(way) +
      '. Steady Hand bought in Year 1 at Q1 ' + at(1, 1) + ', Q2 ' + at(1, 2) + ', Q3 ' + at(1, 3) + ', Q4 ' + at(1, 4) + '; Year 2 ' + r.filter((x) => x.steady && x.steady.year === 2).length);
    // Abilities (24.0): when the first is bought, which, and how many times a year one is fired.
    if (r.some((x) => x.used.length)) {
      const first = {}, which = {}, isAb = (b) => T.node(b.id).effect.type === 'ability';
      r.forEach((x) => { const c = x.closes.find((y) => y.bought.some(isAb)), w = c ? 'Year ' + c.year + ' Q' + c.quarter : 'never'; first[w] = (first[w] || 0) + 1; if (c) { const n = E.abilities.LIST.find((q) => q.node === c.bought.find(isAb).id).name; which[n] = (which[n] || 0) + 1; } });
      console.log('  First ability: ' + Object.keys(first).sort().map((w) => w + ' ' + first[w]).join(', ') + ' (' + Object.keys(which).map((w) => w + ' ' + which[w]).join(', ') + '). Fired: ' +
        [1, 2, 3, 4, 5].slice(0, years).map((y) => { const l = r.filter((x) => x.years[y - 1]); return l.length ? 'Year ' + y + ' ' + mean(l.map((x) => x.used.filter((u) => u.year === y).length)).toFixed(1) + ' times' : null; }).filter(Boolean).join(', '));
    }
    // Clicks (23.0): the work time they took off, by hand, held and automatic, and when the first auto-clicker was bought.
    const autoAt = {}; r.forEach((x) => { const c = x.closes.find((y) => y.bought.some((b) => T.node(b.id).effect.type === 'auto')); const w = c ? 'Year ' + c.year + ' Q' + c.quarter : 'never'; autoAt[w] = (autoAt[w] || 0) + 1; });
    console.log('  Work taken off by clicks, workdays a year: ' + [1, 2, 3, 4, 5].slice(0, years).map((y) => { const l = r.map((x) => x.clickWork[y]).filter(Boolean); return l.length ? 'Year ' + y + ' ' + ['real', 'held', 'auto'].map((t) => t + ' ' + mean(l.map((x) => x[t])).toFixed(1)).join(', ') : null; }).filter(Boolean).join('; ') +
      '. First auto-clicker: ' + Object.keys(autoAt).sort().map((w) => w + ' ' + autoAt[w]).join(', '));
  });
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
