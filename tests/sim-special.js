#!/usr/bin/env node
// Special Jobs simulation report (19.0 step 6). Report only: it never changes the game or any project file except --out.
//
// The autoplay plays Year 1 on many seeds with three ways of clicking (tests/autoplay.js, CLICKERS): none, a distracted
// player, and 4 steady clicks a second; each with Special Jobs on and off, on the same seeds and with the same clicking.
//
//   node tests/sim-special.js
//   node tests/sim-special.js --clickers=distracted --on --hp=0.65,1.4     # a quick look at other HP multipliers
//
// Options: --seeds=A-B (default 1-200), --players=a,b (default good,mixed-plus), --clickers=none,distracted,steady,away
// (away: the distracted player who also looks away from a Rework), --on (skip the runs without Special Jobs), --hp=a,b and
// --seconds=a,b (tries config.special.escalation.hpScale and rework.seconds), --jobs=N (default 3/4 of the CPUs), --out=<file>.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const E = require('../src/engine.js'), AP = require('./autoplay.js'), CONFIG = require('../src/config.js');

function batch(o) {
  const C = JSON.parse(JSON.stringify(CONFIG));
  if (!o.on) C.special.on = false;
  if (o.hp) C.special.escalation.hpScale = o.hp;
  if (o.seconds) C.special.rework.seconds = o.seconds;
  const out = [];
  for (let seed = o.from; seed <= o.to; seed++) {
    let seq = 0; const boss = {}, golden = [], rework = [];
    const look = (s) => { (s.special ? s.special.events : []).forEach((e) => {
      if (e.seq <= seq) return;
      if (e.seq !== seq + 1) throw new Error('an event was not seen');
      seq = e.seq;
      if (e.what === 'escalation') boss[e.jobId] = { w: s.week, won: false };
      else if (e.what === 'bossCleared') boss[e.jobId].won = true;
      else if (e.what === 'goldenCleared') golden.push(e.mult);
      else if (e.what === 'rework') rework.push({ w: s.week, kept: false });
      else if (e.what === 'reworkKept') rework[rework.length - 1].kept = true;
    }); };
    const W = Object.assign({}, E);
    ['syncClock', 'startWeek', 'endWeek', 'followUp', 'hitRework'].forEach((k) => { W[k] = function (s) { const r = E[k].apply(E, arguments); look(s); return r; }; });
    const who = o.clicker === 'away' ? Object.assign({ away: true }, AP.CLICKERS.distracted) : o.clicker === 'none' ? undefined : o.clicker;
    const run = AP.playYears(W, C, { seed: seed, policy: AP.PRESETS[o.player], clicker: who, years: 1 });
    out.push({ key: o.key, raw: run.years[0].raw, bonus: run.state.runTotals.bonusPassings, won: run.years[0].won, issues: run.state.issueLog.length, boss: Object.values(boss), golden: golden, rework: rework });
  }
  return out;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, pc = (a, b) => b ? (100 * a / b).toFixed(1) + '% of ' + b : '-', num = (x) => Math.round(x).toLocaleString('en-US');
const third = (r, a, b) => { const l = [].concat(...r.map((x) => x.boss)).filter((x) => x.w >= a && x.w <= b); return pc(l.filter((x) => x.won).length, l.length); };
const ROWS = [
  ['Escalations beaten, weeks 1-16', (r) => third(r, 1, 16)], ['weeks 17-32', (r) => third(r, 17, 32)], ['weeks 33-48', (r) => third(r, 33, 48)],
  ['Golden Job multiplier when it clears', (r) => { const g = [].concat(...r.map((x) => x.golden)); return g.length ? '×' + mean(g).toFixed(2) + ' (' + g.length + ')' : '-'; }],
  ['Reworks missed', (r) => { const l = [].concat(...r.map((x) => x.rework)); return pc(l.filter((x) => !x.kept).length, l.length); }],
  ['Raw, Year 1', (r) => num(mean(r.map((x) => x.raw)))], ['Bonus, Year 1', (r) => num(mean(r.map((x) => x.bonus)))],
  ['Year 1 won', (r) => (100 * mean(r.map((x) => +x.won))).toFixed(1) + '%'], ['Issues', (r) => mean(r.map((x) => x.issues)).toFixed(1)]
];
async function main() {
  if (ARGS.batch) { process.stdout.write(JSON.stringify(batch(JSON.parse(ARGS.batch)))); return; }
  const [a, b] = String(ARGS.seeds || '1-200').split('-').map(Number), players = String(ARGS.players || 'good,mixed-plus').split(','), clickers = String(ARGS.clickers || 'none,distracted,steady').split(',');
  const two = (k) => ARGS[k] ? String(ARGS[k]).split(',').map(Number) : null, specs = [], keys = [];
  clickers.forEach((c) => (ARGS.on ? [true] : [true, false]).forEach((on) => { const key = c + (on ? ', on' : ', off'); keys.push(key); players.forEach((p) => { for (let s = a; s <= (b || a); s += 5) specs.push({ key: key, clicker: c, on: on, player: p, from: s, to: Math.min(b || a, s + 4), hp: two('hp'), seconds: two('seconds') }); }); }));
  const all = []; let next = 0;
  const work = async () => { while (next < specs.length) { const sp = specs[next++]; all.push(...await new Promise((ok, no) => cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(sp)], { maxBuffer: 1 << 28 }, (err, so, se) => err ? no(new Error(se || err.message)) : ok(JSON.parse(so))))); } };
  await Promise.all(Array.from({ length: +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length * 0.75))) }, work));
  let md = 'Seeds ' + a + '-' + (b || a) + ', players ' + players.join(' and ') + ', HP ×' + (two('hp') || CONFIG.special.escalation.hpScale).join(' to ×') + ', Rework seconds ' + (two('seconds') || CONFIG.special.rework.seconds).join(' to ') + '. Special Jobs on or off.\n\n| Year 1 | ' + keys.join(' | ') + ' |\n|---|' + keys.map(() => '---|').join('') + '\n';
  ROWS.forEach(([n, f]) => { md += '| ' + n + ' | ' + keys.map((k) => f(all.filter((r) => r.key === k))).join(' | ') + ' |\n'; });
  if (ARGS.out) { fs.writeFileSync(path.resolve(ARGS.out), md); console.log('wrote ' + ARGS.out); } else process.stdout.write(md);
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
