#!/usr/bin/env node
// Issues simulation report (18.0 step 6). Report only: it never changes the game or any project file except --out.
//
// The autoplay (tests/autoplay.js) plays Year 1 on many seeds, choosing on issues in one of three ways: always Safe,
// always Risky, or by its own estimate. The report: issues a year per milestone, by shape and by kind; send-backs; the
// Safe / Risky / covered shares, the Risky win rate and the bonus issues paid; the year score and how often the year is
// won; and for every issue how often Risky looked better. --compare adds the same numbers for another build.
//
//   node tests/sim-issues.js --compare=547be6e --out=ArtBoards/issues-v2-sim.md
//   node tests/sim-issues.js --seeds=1-40 --policies=own --weights=2,1,1,1,1     # a quick look at other weights
//
// Options: --seeds=A-B (default 1-400), --players=a,b (default good,mixed-plus), --policies=safe,risky,own,
// --weights=ce,design,permit,construction,activation (tries issues.stageWeight without changing the config),
// --set=chance=0,bonus.S=30 (tries other numbers of the config's issues block the same way),
// --years=N (default 1; a lost year ends a run), --tree (buys from the tech tree at each quarter close), --jobs=N (default
// 3/4 of the CPUs), --compare=<git ref> (own choices only; from a copy in this project's git-ignored tmp folder, deleted
// afterwards), --json=<file> (the numbers), --out=<file> (default: print the report).
// Time: about a minute for each way of playing at the default size on 24 cores.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const HERE = path.resolve(__dirname, '..');
const STAGES = ['ce', 'design', 'permit', 'construction', 'activation'];
const SN = { ce: 'Capacity Engineering', design: 'Design', permit: 'Permitting', construction: 'Construction', activation: 'Activation' };
const TARGET = { ce: 4, design: 6, permit: 5, construction: 7, activation: 4.5 };
const HOW = { safe: 'A', risky: 'risky', own: 'cheap' };

// ---------- one batch of seeds (a child process) ----------
function batch(spec) {
  const o = JSON.parse(spec), E = require(path.join(o.root, 'src/engine.js')), AP = require(path.join(o.root, 'tests/autoplay.js'));
  const C = JSON.parse(JSON.stringify(require(path.join(o.root, 'src/config.js'))));
  if (o.weights) STAGES.forEach((id, i) => { C.issues.stageWeight[id] = o.weights[i]; });
  if (o.set) o.set.split(',').forEach((x) => { const [k, v] = x.split('='), ks = k.split('.'), last = ks.pop(); ks.reduce((c, n) => c[n], C.issues)[last] = +v; });
  const out = [];
  for (let seed = o.from; seed <= o.to; seed++) {
    const issues = [], W = Object.assign({}, E);
    let cost = null;
    // The estimates at the moment of the choice, for the per-issue table (builds whose autoplay has them).
    W.resolveIssue = function (s, choice) {
      const op = s.issue.options;
      cost = AP.issueCost && AP.issueChoice && !s.issue.covered && op[1] ? [AP.issueCost(E, s, op[0]), AP.issueCost(E, s, op[1]), op[1].chance] : null;
      const n = s.issueLog.length, r = E.resolveIssue.apply(E, arguments);
      if (s.issueLog.length > n) add(s);
      return r;
    };
    ['acceptResult', 'useLossAbility'].forEach((k) => { if (E[k]) W[k] = function (s) { const n = s.issueLog.length, r = E[k].apply(E, arguments); if (s.issueLog.length > n) add(s); return r; }; });
    const add = (s) => {
      const r = s.issueLog[s.issueLog.length - 1], u = r.outcome, opt = r.options[r.choice], t = C.issues.templates.find((x) => x.id === r.templateId) || {};
      const eff = u.kind === 'covered' || !opt ? [] : opt.kind === 'risky' ? (u.success === false ? opt.failure : opt.success).effects : opt.effects;
      issues.push({ y: s.year || 1, id: r.templateId, st: r.stage, kind: t.kind || 'milestone', shape: t.shape || 'job', c: u.kind === 'covered' ? 'covered' : u.kind === 'risky' ? 'risky' : u.kind === 'safe' ? 'safe' : 'ability',
        win: u.kind === 'risky' ? !!u.success : null, back: eff.filter((e) => e.type === 'sendBack' || e.type === 'reworkTo').length,
        pay: eff.reduce((a, e) => a + (e.type === 'bonus' ? (typeof e.amount === 'number' ? e.amount : C.issues.bonus[e.size]) : 0), 0), cost: cost });
    };
    const pol = Object.assign({}, AP.PRESETS[o.player], { issues: HOW[o.policy] });
    const run = AP.playYears(W, C, { seed: seed, policy: pol, years: o.years, tree: o.tree ? 'progress' : undefined });
    out.push({ years: run.years, issues: issues });
  }
  process.stdout.write(JSON.stringify(out));
}
function runAll(specs, jobs) {
  return new Promise((resolve, reject) => {
    const res = []; let next = 0, done = 0;
    const start = () => {
      if (done === specs.length) { resolve(res); return; }
      if (next >= specs.length) return;
      const sp = specs[next++];
      cp.execFile(process.execPath, [__filename, '--batch=' + JSON.stringify(sp)], { maxBuffer: 1 << 28 }, (err, so, se) => {
        if (err) { reject(new Error(se || err.message)); return; }
        JSON.parse(so).forEach((r) => res.push(Object.assign(r, { key: sp.key, player: sp.player })));
        done++; start();
      });
    };
    for (let k = 0; k < Math.min(jobs, specs.length); k++) start();
  });
}

// ---------- the numbers ----------
function numbers(runs) {
  const Y = runs.reduce((a, r) => a + r.years.length, 0), all = [].concat.apply([], runs.map((r) => r.issues)), n = (f) => all.filter(f).length;
  const first = runs.map((r) => r.years[0]), won = first.filter((y) => y.won).length, risky = n((i) => i.c === 'risky');
  const mean = first.reduce((a, y) => a + y.raw, 0) / first.length, sd = Math.sqrt(first.reduce((a, y) => a + (y.raw - mean) * (y.raw - mean), 0) / Math.max(1, first.length - 1));
  const by = (k, list) => { const o = {}; list.forEach((v) => { o[v] = n((i) => i[k] === v) / Y; }); return o; };
  const per = {};
  all.forEach((i) => {
    const p = per[i.id] = per[i.id] || { st: i.st, kind: i.kind, n: 0, w: 0, better: 0, risky: 0, wins: 0, safeCost: 0, riskyCost: 0, chance: 0 };
    p.n++;
    if (i.cost) { p.w++; p.better += i.cost[1] < i.cost[0] ? 1 : 0; p.safeCost += i.cost[0]; p.riskyCost += i.cost[1]; p.chance += i.cost[2]; }
    if (i.c === 'risky') { p.risky++; p.wins += i.win ? 1 : 0; }
  });
  return { years: Y, issues: all.length / Y, stage: by('st', STAGES), kind: by('kind', ['milestone', 'calendar', 'weather', 'fun']), shape: by('shape', ['job', 'wide']), back: all.reduce((a, i) => a + i.back, 0) / Y,
    share: by('c', ['safe', 'risky', 'covered', 'ability']), winRate: risky ? n((i) => i.win === true) / risky : 0, pay: all.reduce((a, i) => a + i.pay, 0) / Y,
    score: mean, scoreErr: sd / Math.sqrt(first.length), won: won / first.length, per: per };
}
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1), pc = (x) => Math.round(x * 100) + '%', num = (x) => Math.round(x).toLocaleString('en-US');
function report(res, keys, o) {
  const col = (f) => keys.map((k) => f(res[k])).join(' | '), row = (n, f) => '| ' + n + ' | ' + col(f) + ' |\n', sh = (k) => (r) => pc(r.share[k] / r.issues);
  let md = '# Issues simulation report\n\nWritten by `tests/sim-issues.js`. Players: ' + o.players.join(', ') + '; seeds ' + o.a + '-' + o.b + '; years played per column: ' + keys.map((k) => k + ' ' + res[k].years).join(', ') + '. Milestone weights: ' + o.weights.join(', ') + '.' + (ARGS.set ? ' Tried: ' + ARGS.set + '.' : '') + '\n\n';
  md += '| Per year | ' + keys.join(' | ') + ' |\n|---|' + keys.map(() => '---|').join('') + '\n' + row('Issues', (r) => f1(r.issues));
  STAGES.forEach((id) => { md += row(SN[id] + ' (target ' + TARGET[id] + ')', (r) => f1(r.stage[id])); });
  [['Fun', 'fun'], ['Weather', 'weather'], ['Calendar', 'calendar']].forEach(([n, k]) => { md += row(n, (r) => f1(r.kind[k])); });
  md += row('Milestone-wide', (r) => f1(r.shape.wide)) + row('Send-backs', (r) => f1(r.back)) + row('Safe', sh('safe')) + row('Risky', sh('risky')) + row('Covered', sh('covered')) + row('Risky win rate', (r) => pc(r.winRate)) +
    row('Issue bonus', (r) => num(r.pay)) + row('Year 1 score', (r) => num(r.score) + ' ±' + num(r.scoreErr)) + row('Year 1 won', (r) => pc(r.won));
  const own = res.own;
  if (own) {
    md += '\n## Every issue (own choices)\n\nCosts are the autoplay\'s estimates in workdays; a bonus lowers them.\n\n| Issue | Milestone | Kind | Seen | Risky looked better | Safe cost | Risky cost | Average chance |\n|---|---|---|---|---|---|---|---|\n';
    Object.keys(own.per).sort((x, y) => own.per[y].better / own.per[y].w - own.per[x].better / own.per[x].w || (x < y ? -1 : 1)).forEach((id) => {
      const p = own.per[id]; if (p.w) md += '| ' + id + ' | ' + SN[p.st] + ' | ' + p.kind + ' | ' + p.n + ' | ' + pc(p.better / p.w) + ' | ' + (p.safeCost / p.w).toFixed(2) + ' | ' + (p.riskyCost / p.w).toFixed(2) + ' | ' + pc(p.chance / p.w) + ' |\n';
    });
  }
  return md;
}

async function main() {
  if (ARGS.batch) { batch(ARGS.batch); return; }
  const [a, b] = String(ARGS.seeds || '1-400').split('-').map(Number), players = String(ARGS.players || 'good,mixed-plus').split(','), policies = String(ARGS.policies || 'safe,risky,own').split(',');
  const weights = ARGS.weights ? String(ARGS.weights).split(',').map(Number) : null, specs = [], size = 5;
  const add = (key, root, policy, w) => players.forEach((player) => { for (let s = a; s <= (b || a); s += size) specs.push({ key: key, root: root, player: player, policy: policy, from: s, to: Math.min(b || a, s + size - 1), years: +(ARGS.years || 1), tree: !!ARGS.tree, weights: w, set: key === String(ARGS.compare) ? null : ARGS.set || null }); });
  let dir = null;
  try {
    if (ARGS.compare) {
      dir = path.join(HERE, 'tmp', 'sim-issues-' + process.pid); fs.mkdirSync(dir, { recursive: true });
      cp.execSync('git archive ' + JSON.stringify(String(ARGS.compare)) + ' | tar -x -C ' + JSON.stringify(dir), { cwd: HERE });
      add(String(ARGS.compare), dir, 'own', null);
    }
    policies.forEach((p) => add(p, HERE, p, weights));
    const runs = await runAll(specs, +(ARGS.jobs || Math.max(1, Math.floor(os.cpus().length * 0.75)))), res = {}, keys = [];
    specs.forEach((s) => { if (keys.indexOf(s.key) < 0) keys.push(s.key); });
    keys.forEach((k) => { res[k] = numbers(runs.filter((r) => r.key === k)); });
    if (ARGS.json) fs.writeFileSync(path.resolve(ARGS.json), JSON.stringify(res));
    const sw = require(path.join(HERE, 'src/config.js')).issues.stageWeight;
    const md = report(res, keys, { players: players, a: a, b: b || a, weights: weights || STAGES.map((id) => sw[id]) });
    if (ARGS.out) { fs.writeFileSync(path.resolve(ARGS.out), md); console.log('wrote ' + ARGS.out); } else process.stdout.write(md);
  } finally { if (dir) fs.rmSync(dir, { recursive: true, force: true }); }
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
