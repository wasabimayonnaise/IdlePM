#!/usr/bin/env node
// With No PM the game must play exactly as Release 25.0: the same players on 25.0 (taken out of git) and on this code, the whole
// state after every week over seeds 1 to 32, up to three years, and every test save played on. Read only.
//   node tests/compare-release.js [--seeds=32] [--shard=1/2] [--jobs=N] [--saves=DIR (default tests/saves)] [--only=saves]
'use strict';
const cp = require('child_process'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path'), say = require('./ci/say.js');
const ROOT = path.join(__dirname, '..'), OLD = '5c1f0f6', ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); if (m) ARGS[m[1]] = m[2]; });
const hash = (s) => crypto.createHash('md5').update(JSON.stringify(s)).digest('hex');
function play(dir, kind, what) {
  const get = (f) => require(path.join(dir, f)), E = get('src/engine.js'), C = get('src/config.js'), out = [];
  if (kind === 'seed') {
    const AP = get('tests/autoplay.js');
    AP.playYears(E, JSON.parse(JSON.stringify(C)), { seed: +what, policy: AP.PRESETS.good, clicker: +what % 2 ? 'automation' : 'distracted', years: 3, tree: 'auto', abilities: true, afterEndWeek: (s) => out.push(hash(s)), afterYear: (y) => out.push(hash(y.state)) });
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
  if (ARGS.play) { const [dir, kind, what] = JSON.parse(ARGS.play); console.log(play(dir, kind, what)); return; }
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-25-'));
  try {
    const tar = cp.execFileSync('git', ['archive', OLD, 'src', 'tests/autoplay.js'], { cwd: ROOT, maxBuffer: 1 << 28 }); cp.execFileSync('tar', ['-x', '-C', old], { input: tar });
    const saves = path.resolve(ARGS.saves || path.join(ROOT, 'tests/saves')), [part, of] = (ARGS.shard || '1/1').split('/').map(Number);
    let list = fs.readdirSync(saves).filter((f) => f.endsWith('.json')).map((f) => ['save', path.join(saves, f)]); if (ARGS.only !== 'saves') list = Array.from({ length: +(ARGS.seeds || 32) }, (_, i) => ['seed', i + 1]).concat(list);
    list = list.filter((_, i) => i % of === part - 1); const todo = list.slice(), bad = [];
    const one = (dir, x) => new Promise((ok) => cp.execFile(process.execPath, [__filename, '--play=' + JSON.stringify([dir].concat(x))], (e, so, se) => ok(e ? 'broke: ' + se.slice(-300) : so.trim())));
    await Promise.all(Array.from({ length: +(ARGS.jobs || 2) }, async () => { while (todo.length) { const x = todo.shift(), a = await one(old, x), b = await one(ROOT, x), same = a === b && !/^broke/.test(a); if (!same) bad.push(x[0] + ' ' + path.basename(String(x[1])) + ': ' + a + ' | ' + b); console.log((same ? 'same ' : 'DIFFERENT ') + x[0] + ' ' + path.basename(String(x[1]))); } }));
    const text = 'No PM against 25.0: ' + (list.length - bad.length) + ' of ' + list.length + ' the same (' + list.filter((x) => x[0] === 'seed').length + ' seeds, ' + list.filter((x) => x[0] === 'save').length + ' saves).';
    console.log(text); say.notice('Same as 25.0', text); say.summary(text); bad.slice(0, 9).forEach((x) => say.error('Different', x)); process.exitCode = bad.length || !list.length ? 1 : 0;
  } finally { fs.rmSync(old, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
