// The unit tests in parts, one for each processor, then the migration checks on tests/saves. node tests/ci/unit.js
'use strict';
const cp = require('child_process'), os = require('os'), path = require('path'), say = require('./say.js');
const ROOT = path.join(__dirname, '../..'), N = Math.max(2, os.availableParallelism());
const run = (args, env) => new Promise((ok) => cp.execFile(process.execPath, args, { cwd: ROOT, env: Object.assign({}, process.env, env), maxBuffer: 1 << 28 }, (e, out, err) => ok({ code: e ? 1 : 0, out: out + err })));
(async () => {
  const parts = await Promise.all(Array.from({ length: N }, (_, i) => run(['tests/tests.js'], { SHARD: (i + 1) + '/' + N })));
  let pass = 0, all = 0, bad = [];
  parts.forEach((p, i) => { const m = /(\d+)\/(\d+) passed\s*$/.exec(p.out); if (!m) { bad.push('part ' + (i + 1) + ' broke off: ' + p.out.slice(-600)); return; } pass += +m[1]; all += +m[2]; bad = bad.concat(p.out.match(/^FAIL .*\n.*/gm) || []); });
  const mig = await run(['tests/migration-check.js']), ok = (mig.out.match(/^ +ok /gm) || []).length, no = mig.out.match(/^ +FAIL.*/gm) || [];
  const text = 'Unit tests: ' + pass + ' passed, ' + (all - pass) + ' failed. Migration checks: ' + ok + ' ok, ' + no.length + ' failed.';
  console.log(bad.concat(no).join('\n') + '\n' + text); say.notice('Unit and migration', text); say.summary(text);
  bad.concat(no, mig.code && !no.length ? ['migration check: ' + mig.out.slice(-600)] : []).slice(0, 9).forEach((x) => say.error('Failed', x));
  process.exit(bad.length || no.length || mig.code || pass !== all || !all || !ok ? 1 : 0);
})();
