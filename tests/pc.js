#!/usr/bin/env node
// Everything heavier than a unit test goes through here on a PC (Linux with systemd). The full set and the simulations run on
// GitHub (.github/workflows/); here only a few flows at a time.
//
//   node tests/pc.js --browser=firefox --flow=pm-board,pm-hand [--screenshots=26.0]   at most 10 flows, in one browser
//   node tests/pc.js -- node tests/compare-release.js --only=saves                    any other script, such as a short simulation
//
// - Hard limits by systemd, for all of it together: a quarter of the processor's threads, 6 GB of memory, the lowest priority for
//   processor and disk. Browsers are headless and draw with the processor (tests/browser/cdp.js, bidi.js).
// - One thing at a time: a second pc.js refuses to start, so never two browsers, or flows beside a simulation.
// - No game: it waits while Steam runs one, stops at once when one starts, and goes on by itself, from the flow it was at, when the
//   game has been closed for 5 minutes.
// - Whatever happens (an error, Ctrl+C, this script killed), everything it started is closed: a watcher inside the limited group
//   ends the group when this script is gone.
'use strict';
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), LOCK = path.join(os.tmpdir(), 'idlepm-pc.lock'), QUIET = 5 * 60e3, MOST = 10;
const argv = process.argv.slice(2), cut = argv.indexOf('--'), own = cut < 0 ? argv : argv.slice(0, cut), arg = (k) => (own.find((a) => a.startsWith('--' + k + '=')) || '').slice(k.length + 3);
const fail = (t) => { console.error(t); process.exit(2); }, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
let jobs;
if (cut >= 0) jobs = [argv.slice(cut + 1)];
else {
  const flows = arg('flow').split(',').filter(Boolean), browser = arg('browser');
  if (['firefox', 'brave'].indexOf(browser) < 0 || !flows.length) fail('Name one browser and the flows: --browser=firefox --flow=a,b');
  if (flows.length > MOST) fail('At most ' + MOST + ' flows here. The full set runs on GitHub: push the branch.');
  jobs = flows.map((f) => [process.execPath, 'tests/browser/run.js', '--flow=' + f, '--timeout=300'].concat(own.filter((a) => !a.startsWith('--flow='))));
}
if (!jobs[0].length) fail('Nothing to run.');
const other = +read(LOCK); if (other && fs.existsSync('/proc/' + other) && /pc\.js/.test(read('/proc/' + other + '/cmdline'))) fail('Another pc.js is running (process ' + other + ').');
fs.writeFileSync(LOCK, String(process.pid));

// A game: Steam's launcher around it (SteamLaunch AppId=...), or Monster Hunter Wilds by name.
const game = () => fs.readdirSync('/proc').some((d) => /^\d+$/.test(d) && /SteamLaunch\0AppId=|MonsterHunterWilds\.exe/i.test(read('/proc/' + d + '/cmdline')));
async function noGame() {
  if (!game()) return;
  console.log('A game is running: paused.'); let seen = Date.now();
  while (Date.now() - seen < QUIET) { await sleep(10e3); if (game()) seen = Date.now(); }
  console.log('No game for 5 minutes: going on.');
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-')), most = { cpu: 0, mem: 0, video: 0 }; let unit = null, n = 0;
const ctl = (...a) => { const r = cp.spawnSync('systemctl', ['--user'].concat(a), { encoding: 'utf8' }); return (r.stdout || '').trim(); };
const stop = () => { if (unit) ctl('kill', '--signal=KILL', unit); };
const WATCH = 'me=$1; unit=$2; shift 2; (while kill -0 "$me" 2>/dev/null; do sleep 1; done; systemctl --user kill --signal=KILL "$unit") >/dev/null 2>&1 & w=$!; "$@"; r=$?; kill $w 2>/dev/null; exit $r';
// The memory on the graphics card of the given processes, in MB (nvidia-smi's own list).
function video(pids) { const r = cp.spawnSync('nvidia-smi', [], { encoding: 'utf8' }); return ((r.stdout || '').match(/^\|\s+\d+\s.*MiB \|$/gm) || []).reduce((sum, l) => { const m = /^\|\s+\d+\s+\S+\s+\S+\s+(\d+)\s.*?(\d+)MiB \|$/.exec(l); return sum + (m && pids.indexOf(m[1]) >= 0 ? +m[2] : 0); }, 0); }
async function one(cmd) {
  unit = 'idlepm-' + process.pid + '-' + ++n + '.scope'; let ended = null, gaming = false, last = null, group = '', tick = 0;
  const child = cp.spawn('systemd-run', ['--user', '--scope', '--quiet', '--collect', '--unit=' + unit, '-p', 'CPUQuota=' + Math.floor(os.cpus().length / 4) * 100 + '%', '-p', 'MemoryMax=6G', '-p', 'MemorySwapMax=0', '-p', 'CPUWeight=idle', '-p', 'IOWeight=1', '-p', 'RuntimeMaxSec=3600',
    'ionice', '-c3', 'nice', '-n19', 'bash', '-c', WATCH, 'watch', String(process.pid), unit].concat(cmd), { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], env: Object.assign({}, process.env, { TMPDIR: tmp }) });
  child.on('close', (code) => { ended = code === null ? 1 : code; });
  while (ended === null) {
    await sleep(500); if (!group) { const g = ctl('show', '-p', 'ControlGroup', '--value', unit); group = g && '/sys/fs/cgroup' + g; } if (!group) continue;
    const now = Date.now(), used = +(/usage_usec (\d+)/.exec(read(group + '/cpu.stat')) || [])[1]; if (used && last) most.cpu = Math.max(most.cpu, (used - last[1]) / 1e3 / (now - last[0])); if (used) last = [now, used];
    most.mem = Math.max(most.mem, +read(group + '/memory.peak') / 1048576); if (tick++ % 6 === 2) most.video = Math.max(most.video, video(read(group + '/cgroup.procs').trim().split('\n')));
    if (tick % 4 === 0 && !gaming && game()) { gaming = true; stop(); }
  }
  const left = read(group + '/cgroup.procs').trim().split('\n').filter(Boolean).length; if (left) { console.log(left + ' processes were left: closed.'); stop(); await sleep(500); }
  unit = null; return gaming ? null : ended;
}
const tidy = () => { stop(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); if (+read(LOCK) === process.pid) fs.rmSync(LOCK, { force: true }); };
process.on('exit', tidy); ['SIGINT', 'SIGTERM', 'SIGHUP'].forEach((s) => process.on(s, () => process.exit(130)));
(async () => {
  let bad = 0; for (let i = 0; i < jobs.length;) { await noGame(); const code = await one(jobs[i]); if (code === null) { console.log('A game started: stopped. This one starts again later.'); continue; } if (code) bad++; i++; }
  console.log('\n' + (jobs.length - bad) + ' of ' + jobs.length + ' passed. Most at once: ' + most.cpu.toFixed(1) + ' of ' + os.cpus().length + ' processor threads, ' + Math.round(most.mem) + ' MB of memory, ' + most.video + ' MB of video memory.');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
