// Build 14 ability check (Node only): plays seeds 1-10 with the 'good' autoplay player through Year 1 and, where it was
// won, Year 2, buying from the tree at every quarter close, once without using abilities (held losses accepted) and once
// using them (tests/autoplay.js opts.abilities: Instants as soon as they can fire, Issue abilities when ready, After-a-loss
// abilities on every held loss). Prints, per year, the runs won and missed and the average margin (raw - goal).
// The 'progress' buyer rarely reaches an ability triangle in two years, so the default buyer here is 'abilities' (tests/
// autoplay.js buyTree: it saves up for the cheapest ability chain until three are owned, then buys as 'progress').
// --own=a,b,c owns and equips those abilities (ids from src/abilities.js) from the start, to show what they do once owned.
//   node tests/ability-play.js [--seeds=1-10] [--strategy=good] [--tree=abilities|progress] [--own=night-shift,spare-crew,launch-party]
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '../src/engine.js'));
const CFG = require(path.join(__dirname, '../src/config.js'));
const AP = require(path.join(__dirname, 'autoplay.js'));
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, ...v]) => [k, v.join('=')]));
const [from, to] = (args.seeds || '1-10').split('-').map(Number);
const cfg = JSON.parse(JSON.stringify(CFG));
const sum = { off: {}, on: {} }, used = [];
for (let seed = from; seed <= to; seed++) {
  for (const mode of ['off', 'on']) {
    const own = (args.own || '').split(',').filter(Boolean);
    const setup = (s) => { own.forEach((id, i) => { s.tree.levels[E.abilities.get(id).node] = 1; s.abilities.slots[i] = id; }); };
    const r = AP.playYears(E, cfg, { seed, strategy: args.strategy || 'good', years: 2, tree: args.tree || 'abilities', abilities: mode === 'on', setup: own.length ? setup : null });
    if (mode === 'on') used.push(r.state.abilities.log.length + ' fired, slots ' + r.state.abilities.slots.map((x) => x || '-').join('/'));
    r.years.forEach((y) => {
      const t = sum[mode][y.year] = sum[mode][y.year] || { won: 0, missed: 0, margins: [] };
      t[y.won ? 'won' : 'missed']++; t.margins.push(y.raw - y.goal);
    });
  }
}
console.log('seeds ' + from + '-' + to + ', strategy ' + (args.strategy || 'good') + ', tree: ' + (args.tree || 'abilities') + (args.own ? ', owned from the start: ' + args.own : ''));
console.log('abilities  year  won  missed  average margin');
['off', 'on'].forEach((mode) => Object.keys(sum[mode]).forEach((y) => {
  const t = sum[mode][y], avg = Math.round(t.margins.reduce((a, b) => a + b, 0) / t.margins.length);
  console.log(mode.padEnd(9) + '  Y' + y + '   ' + String(t.won).padStart(3) + '  ' + String(t.missed).padStart(6) + '  ' + String(avg).padStart(14));
}));
used.forEach((u, i) => console.log('seed ' + (from + i) + ' (abilities on): ' + u));
