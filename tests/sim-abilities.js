#!/usr/bin/env node
// What one use of each ability is worth, in raw passings (24.0; design/economy.md). Report only: it changes nothing.
//
// "Automation first" (tests/autoplay.js) plays Year 1 without abilities. From each Year 2 it reaches, every ability is tried on
// its own, given for free: the same year is played twice, once using it a single time (the first time a sensible person would
// from week A, then again from week B) and once not at all. Until that moment the two are the same game. Worth: the raw passings
// that are more in the 12 weeks from the use on (its recharge time), or to the year's end.
// bonus: the bonus passings that are more in the same weeks (Pre-Submittal Meeting's pay; a month over its goal pays too).
// A quick measure: a single later week can turn on one large Job, so read the average with its margin.
//
//   nice -n 19 node tests/sim-abilities.js --seeds=1-60 [--only=a,b] [--jobs=N] [--json=FILE]
// How to run it: as tests/sim-years.js (lowest priority, half of the cores at most, never beside the browser flows).
'use strict';
const os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js'), AB = E.abilities;
const copy = (x) => JSON.parse(JSON.stringify(x, (k, v) => v === Infinity ? '$inf' : v), (k, v) => v === '$inf' ? Infinity : v);
const AFTER = 12, DONE = {};

function yearTwo(from, id, week) { // -> { used: { week, jobs } or null, raw and bonus: [by week] }
  const s = copy(from.state), ctx = copy(from.ctx), raw = [], bonus = []; let used = null;
  s.tree.levels[AB.get(id).node] = 1; s.abilities.slots = [id, null, null];
  const opts = { policy: AP.PRESETS.good, clicker: 'automation', tree: 'auto-plain', years: 2, resume: { state: s, ctx: ctx, years: copy(from.years) },
    abilities: (x, st) => { if (x !== id || used || !week || st.year !== 2 || st.week < week) return false; return true; },
    afterEndWeek: (st, c) => {
      if (st.year !== 2) return;
      raw[st.week] = E.fiscalYearView(st).raw; bonus[st.week] = st.runTotals.bonusPassings;
      const u = (c.used || []).find((q) => q.year === 2);
      if (u && !used) used = { week: u.week, jobs: u.jobs };
      if (used && st.week >= used.week + AFTER - 1) throw DONE;
    } };
  try { AP.playYears(E, copy(CONFIG), opts); } catch (e) { if (e !== DONE) throw e; }
  return { used: used, raw: raw, bonus: bonus };
}
function batch(o) {
  let from = null;
  const run = AP.playYears(E, copy(CONFIG), { seed: o.seed, policy: AP.PRESETS.good, clicker: 'automation', years: 1, tree: 'auto-plain', afterYear: (r) => { from = r; } });
  if (!run.years[0].won) return [];
  const out = [];
  o.ids.forEach((id) => {
    const base = yearTwo(from, id, 0);
    [1 + o.seed * 5 % 18, 19 + o.seed * 5 % 18].forEach((w) => {
      const r = yearTwo(from, id, w);
      if (!r.used) { out.push({ id: id, seed: o.seed, used: false }); return; }
      const end = Math.min(48, r.used.week + AFTER - 1);
      out.push({ id: id, seed: o.seed, used: true, week: r.used.week, waited: r.used.week - w, jobs: r.used.jobs, worth: r.raw[end] - base.raw[end], bonus: r.bonus[end] - base.bonus[end], base: base.raw[end] - (base.raw[r.used.week - 1] || 0) });
    });
  });
  return out;
}
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(batch(JSON.parse(ARGS.batch)))); return; }
  const [a, b] = String(ARGS.seeds || '1-60').split('-').map(Number), ids = ARGS.only ? String(ARGS.only).split(',') : AB.LIST.map((x) => x.id), specs = [], all = [];
  for (let s = a; s <= (b || a); s++) specs.push({ seed: s, ids: ids });
  let next = 0, reached = 0;
  const work = async () => { while (next < specs.length) { const sp = specs[next++], r = await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(sp)], { maxBuffer: 1 << 28 }, (err, so, se) => err ? no(new Error(se || err.message)) : ok(JSON.parse(so)))); if (r.length) reached++; all.push(...r); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length / 2))) }, work));
  if (ARGS.json) require('fs').writeFileSync(String(ARGS.json), JSON.stringify(all));
  const mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
  console.log('Seeds ' + a + '-' + (b || a) + ': ' + reached + ' reached Year 2. Worth of one use, raw passings over ' + AFTER + ' weeks');
  console.log('ability                 worth   +/-   middle   bonus  uses  no chance  waited (weeks)  Jobs  share of those weeks');
  ids.map((id) => {
    const l = all.filter((x) => x.id === id), u = l.filter((x) => x.used), w = u.map((x) => x.worth).sort((x, y) => x - y);
    if (!u.length) return { id: id, m: -1e9, text: id.padEnd(22) + '  never used' };
    const m = mean(w), se = Math.sqrt(mean(w.map((x) => (x - m) * (x - m))) / w.length);
    return { m: m, text: id.padEnd(22) + String(Math.round(m)).padStart(7) + String(Math.round(2 * se)).padStart(6) + String(Math.round(w[w.length >> 1])).padStart(9) + String(Math.round(mean(u.map((x) => x.bonus)))).padStart(8) + String(u.length).padStart(6) + String(l.length - u.length).padStart(11) + mean(u.map((x) => x.waited)).toFixed(1).padStart(16) + mean(u.map((x) => x.jobs)).toFixed(1).padStart(6) + (100 * m / mean(u.map((x) => x.base))).toFixed(1).padStart(9) + '%' };
  }).sort((x, y) => y.m - x.m).forEach((x) => console.log(x.text));
}
main().catch((e) => { console.error(e.stack || e); process.exit(1); });
