#!/usr/bin/env node
// The latest runs of a commit on GitHub, read from its public pages (no sign-in; 60 questions an hour, so it asks rarely).
//   node tests/ci/results.js [commit, branch or tag (default HEAD)] [--wait] [--name=Tests|Balance] [--times]
// Prints each job, how long it took and what it said. Ends with 1 if a run failed. --times: also rewrites times.json.
'use strict';
const cp = require('child_process'), fs = require('fs'), path = require('path');
const args = process.argv.slice(2), has = (k) => args.indexOf('--' + k) >= 0, name = (args.find((a) => a.startsWith('--name=')) || '').slice(7);
const git = (...a) => cp.execFileSync('git', a, { cwd: __dirname, encoding: 'utf8' }).trim(), REPO = /github\.com[:/](.+?)(\.git)?$/.exec(git('remote', 'get-url', 'origin'))[1];
const sha = git('rev-parse', (args.find((a) => !a.startsWith('--')) || 'HEAD') + '^{commit}'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const get = async (p) => { const r = await fetch('https://api.github.com/repos/' + REPO + p, { headers: { 'User-Agent': 'idle-pm-results' } }); if (!r.ok) throw new Error('GitHub says ' + r.status + ' (' + r.headers.get('x-ratelimit-remaining') + ' questions left this hour)'); return r.json(); };
(async () => {
  let runs; for (;;) { runs = (await get('/actions/runs?per_page=20&head_sha=' + sha)).workflow_runs.filter((r) => !name || r.name === name); if (!has('wait') || (runs.length && runs.every((r) => r.status === 'completed'))) break; await sleep(150e3); }
  let bad = !runs.length; const times = {};
  for (const r of runs) {
    console.log('\n' + r.name + ' ' + r.head_branch + ' ' + sha.slice(0, 7) + ': ' + (r.conclusion || r.status) + ', ' + Math.round((new Date(r.updated_at) - new Date(r.run_started_at)) / 60e3) + ' min'); if (r.conclusion !== 'success') bad = true;
    for (const j of (await get('/actions/runs/' + r.id + '/jobs?per_page=50')).jobs) {
      console.log('- ' + j.name + ': ' + (j.conclusion || j.status) + (j.completed_at ? ', ' + ((new Date(j.completed_at) - new Date(j.started_at)) / 60e3).toFixed(1) + ' min' : '')); if (j.status !== 'completed' || (r.name === 'Balance' && j.name !== 'Table')) continue;
      for (const a of await get('/check-runs/' + j.id + '/annotations')) { if (a.title === 'Seconds') { const b = j.name.split(' ')[0]; times[b] = Object.assign(times[b] || {}, JSON.parse(a.message)); } else console.log('    ' + (a.title ? a.title + ': ' : '') + a.message.replace(/\n/g, '\n    ')); }
    }
  }
  if (has('times') && Object.keys(times).length) fs.writeFileSync(path.join(__dirname, 'times.json'), JSON.stringify(times, null, 0).replace(/},/g, '},\n') + '\n');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(2); });
