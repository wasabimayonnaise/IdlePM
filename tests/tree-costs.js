// Tech tree cost check (Node only): plays seeds 1-10 with the 'good' autoplay player through Year 1 and, where it was won,
// Year 2, buying from the tree at every quarter close (tests/autoplay.js buyTree), and prints the median number of
// unlocks bought (each upgrade level counts as one) and the median bank left after buying, per close.
//   node tests/tree-costs.js [--seeds=1-10] [--strategy=good] [--set=key=value,...]   (--set overrides config.tree)
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '../src/engine.js'));
const CFG = require(path.join(__dirname, '../src/config.js'));
const AP = require(path.join(__dirname, 'autoplay.js'));
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, ...v]) => [k, v.join('=')]));
const [from, to] = (args.seeds || '1-10').split('-').map(Number);
const cfg = JSON.parse(JSON.stringify(CFG));
(args.set || '').split(',').filter(Boolean).forEach((kv) => { const [k, v] = kv.split('='); cfg.tree[k] = Number(v); });
const median = (xs) => { if (!xs.length) return null; const a = xs.slice().sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const rows = {}, years = [];
for (let seed = from; seed <= to; seed++) {
  const r = AP.playYears(E, cfg, { seed, strategy: args.strategy || 'good', years: 2, tree: 'progress' });
  years.push(r.years.map((y) => 'Y' + y.year + (y.won ? ' won' : ' missed') + ' ' + y.raw + '/' + y.goal).join(', '));
  r.closes.forEach((c) => { const k = 'Y' + c.year + ' Q' + c.quarter; (rows[k] = rows[k] || []).push(c); });
}
console.log('config.tree: ' + JSON.stringify(cfg.tree));
console.log('close     runs  unlocks (median, all)            bank before  bank after (median)');
Object.keys(rows).sort().forEach((k) => {
  const cs = rows[k];
  console.log(k.padEnd(9) + String(cs.length).padStart(5) + '  ' + String(median(cs.map((c) => c.bought.length))).padStart(4) + '  [' +
    cs.map((c) => c.bought.length).join(' ') + ']'.padEnd(Math.max(1, 26 - cs.length * 2)) + String(median(cs.map((c) => c.bankBefore))).padStart(8) + '  ' + String(median(cs.map((c) => c.bankAfter))).padStart(8));
});
years.forEach((y, i) => console.log('seed ' + (from + i) + ': ' + y));
