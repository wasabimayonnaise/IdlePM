#!/usr/bin/env node
// The game must play exactly as Release 26.1: the same players on 26.1 (taken out of git) and on this code, the whole state after every
// week, up to three years: seeds 1 to 32 with No PM and 1 to 4 with each of the ten PMs (Vic takes every Risky choice and flips his
// coins, Rosalind every Safe one); and every test save played on. Read only. (26.1 was checked the same way against 26.0, and 26.0 against 25.0.)
//   node tests/compare-release.js [--seeds=32] [--pm-seeds=4] [--shard=1/2] [--jobs=N] [--saves=DIR (default tests/saves)] [--only=saves]
'use strict';
const cp = require('child_process'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path'), say = require('./ci/say.js');
const ROOT = path.join(__dirname, '..'), OLD = '43e725a', PMS = ['dana', 'theo', 'jules', 'hank', 'priya', 'rosalind', 'mina', 'vic', 'gordon', 'peg'], ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); if (m) ARGS[m[1]] = m[2]; });
const hash = (s) => crypto.createHash('md5').update(JSON.stringify(s)).digest('hex');
function play(dir, kind, what, pm) {
  const get = (f) => require(path.join(dir, f)), E = get('src/engine.js'), C = get('src/config.js'), out = [];
  if (kind === 'seed') {
    const AP = get('tests/autoplay.js');
    AP.playYears(E, JSON.parse(JSON.stringify(C)), { seed: +what, pm: pm, policy: AP.PRESETS.good, issues: { vic: 'risky', rosalind: 'A' }[pm], clicker: +what % 2 ? 'automation' : pm ? 'by-hand' : 'distracted', years: 3, tree: 'auto', abilities: true, afterEndWeek: (s) => out.push(hash(s)), afterYear: (y) => out.push(hash(y.state)) });
  } else {
    const SV = get('src/save.js'), s = SV.loadEnvelope(SV.parseSave(fs.readFileSync(what, 'utf8')).envelope, 0).state; let t = 0, n = 0; if (s.paused) E.resume(s, 0);
    while (n++ < 4000 && !s.runComplete) {
      if (s.issue) E.resolveIssue(s, 0, t);
      else if (s.phase === 'draft') { if (!E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined).ok) E.skipDraft(s); }
      else if (s.phase === 'ready') E.startWeek(s, t); else if (s.phase === 'friday') E.endWeek(s); else if (s.phase === 'recap') E.continueToNextMonth(s); else if (s.phase === 'opening') E.pickOpening(s, 0);
      else { t += 1000; E.syncClock(s, t); if (n % 3 === 0) { const j = s.jobs.find((x) => E.followUpView(s, x.id).available); if (j) E.followUp(s, j.id, t); } }
      if (n % 50 === 0) out.push(hash(s));
    }
    out.push(hash(s), s.week + ' ' + s.phase);
  }
  return out.length + ' ' + hash(out);
}
(async () => {
  if (ARGS.play) { console.log(play(...JSON.parse(ARGS.play))); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-26-')), old = path.join(tmp, OLD);
  try {
    fs.mkdirSync(old); cp.execFileSync('tar', ['-x', '-C', old], { input: cp.execFileSync('git', ['archive', OLD, 'src', 'tests/autoplay.js'], { cwd: ROOT, maxBuffer: 1 << 28 }) });
    const saves = path.resolve(ARGS.saves || path.join(ROOT, 'tests/saves')), [part, of] = (ARGS.shard || '1/1').split('/').map(Number);
    let list = fs.readdirSync(saves).filter((f) => f.endsWith('.json')).map((f) => ['save', path.join(saves, f)]); if (ARGS.only !== 'saves') list = Array.from({ length: +(ARGS.seeds || 32) }, (_, i) => ['seed', i + 1]).concat(...PMS.map((pm) => Array.from({ length: +(ARGS['pm-seeds'] || 4) }, (_, i) => ['seed', i + 1, pm])), list);
    list = list.filter((_, i) => Math.floor(i / 2) % of === part - 1); /* by pairs: every second game has clicks by hand and takes longer */ const todo = list.slice(), bad = [];
    const name = (x) => x[0] + ' ' + path.basename(String(x[1])) + (x[2] ? ' ' + x[2] : ''), count = (f) => list.filter(f).length;
    const one = (dir, x) => new Promise((ok) => cp.execFile(process.execPath, [__filename, '--play=' + JSON.stringify([dir].concat(x))], (e, so, se) => ok(e ? 'broke: ' + se.slice(-300) : so.trim())));
    await Promise.all(Array.from({ length: +(ARGS.jobs || 2) }, async () => { while (todo.length) { const x = todo.shift(), a = await one(old, x), b = await one(ROOT, x), same = a === b && !/^broke/.test(a); if (!same) bad.push(name(x) + ': ' + a + ' | ' + b); console.log((same ? 'same ' : 'DIFFERENT ') + name(x)); } }));
    const text = 'No PM and all ten PMs against 26.1: ' + (list.length - bad.length) + ' of ' + list.length + ' the same (' + count((x) => x[0] === 'seed' && !x[2]) + ' seeds with No PM, ' + count((x) => x[0] === 'seed' && !!x[2]) + ' with a PM, ' + count((x) => x[0] === 'save') + ' saves).';
    console.log(text); say.notice('Same as 26.1', text); say.summary(text); bad.slice(0, 9).forEach((x) => say.error('Different', x)); process.exitCode = bad.length || !list.length ? 1 : 0;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
