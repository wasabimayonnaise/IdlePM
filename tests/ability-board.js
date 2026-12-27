// A backup file with a busy board for the abilities' browser flows and screenshots (24.0): seed 3 at the Q1 close, played one
// short step into week 13 with extra Jobs, four at least in every milestone, no issues of its own, every ability owned. Test
// data only: the extra Jobs are on top of the year's planned ones.
//   scene(opts) -> the state, paused. opts: slots (three ability ids or null), levels ({ upgrade: level }), trouble (stops and slowdowns), sentBack (Jobs on
//   their way back from Construction and Permitting), harm (one issue that left all kinds of harm), issue (an issue's id: it is
//   open), lose (its Risky cannot win), held (that loss waits for the player), weekSeconds
//   file(dir, opts) -> { file, state }
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), src = (n) => require(path.join(ROOT, 'src/' + n + '.js'));
const E = src('engine'), SV = src('save'), H = src('history'), AB = src('abilities'), AP = require(path.join(__dirname, 'autoplay.js'));
const STAGES = ['ce', 'design', 'permit', 'construction', 'activation'], NAMES = ['Maple Yard', 'Canal Street', 'North Depot', 'Fern Hill', 'Old Mill', 'Harbor Row', 'Pine Court', 'East Loop'];

const issueOf = (stage, title, effects) => ({ id: 'test-' + stage, stage: stage, title: title, text: 'A test.', options: [{ kind: 'safe', label: 'Safe', effects: effects },
  { kind: 'risky', label: 'Risky', chance: 0.5, success: { label: 'Win', effects: [] }, failure: { label: 'Lose', effects: effects } }] });

function scene(opts) {
  opts = opts || {};
  const cfg = JSON.parse(JSON.stringify(src('config'))); cfg.autoWeekReport = true;
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 3 }).state;
  if (s.phase === 'recap') E.continueToNextMonth(s);
  if (s.phase === 'draft') E.pickCard(s, 0);
  AB.LIST.forEach((a) => { s.tree.levels[a.node] = 1; });
  Object.assign(s.tree.levels, opts.levels || {});
  s.abilities.slots = (opts.slots || [null, null, null]).slice();
  s.config.issues.chance = 0; s.config.special.on = false; s.weekPlan = s.issuePlan = s.nextIssuePlan = null;
  if (opts.weekSeconds) s.config.weekSeconds = opts.weekSeconds;
  // The extra Jobs have next to no work before their milestone, so each is there a moment after the week starts;
  // they take the place of the Jobs the played months left on the board.
  const jobs = [];
  s.jobs = s.jobs.filter((j) => j.stage === 'cleared');
  STAGES.slice().reverse().forEach((st) => { const k = STAGES.indexOf(st); for (let n = 0; n < 4; n++) {
    const work = {}; STAGES.forEach((x, i) => { work[x] = i < k ? 0.0001 : 6 + n; });
    jobs.push({ hub: 'Hub ' + (n + 1), name: NAMES[(k * 3 + n) % NAMES.length], passings: 180 + 70 * n + 30 * k, housings: 1 + n % 3, permitRequired: true, work: work });
  } });
  const w = s.schedule[s.week] = s.schedule[s.week] || []; w.length = 0; w.push({ atMs: 0, jobs: jobs });
  let t = 1000;
  E.startWeek(s, t);
  const to = t + E.dayMs(s) * 0.6;
  for (; t < to; t += E.dayMs(s) / 200) E.syncClock(s, t);
  const hurt = (stage, title, effects, job) => { s.issue = E.buildIssue(s, issueOf(stage, title, effects), job || null); E.resolveIssue(s, 0, t); };
  const at = (st) => E.abilityJobs(s, st).filter((j) => E.activeCount(j) > 0);
  if (opts.trouble) { hurt('construction', 'Water in the trench', [{ type: 'stop', days: 3 }]); hurt('design', 'Wrong map', [{ type: 'slow', pct: 50, days: 3 }]); }
  if (opts.sentBack) { const c = at('construction').slice(0, 2), p = at('permit').slice(0, 2); c.forEach((j) => hurt('construction', 'Permit expired', [{ type: 'sendBack', to: 'permit' }], j)); p.forEach((j) => hurt('permit', 'Drawings rejected', [{ type: 'sendBack', to: 'design' }], j)); }
  if (opts.harm) hurt('construction', 'Everything at once', [{ type: 'stop', days: 3 }, { type: 'every', days: 2 }, { type: 'passings', pct: -30 }], at('construction')[0]);
  if (opts.issue) {
    const tpl = s.config.issues.templates.find((x) => x.id === opts.issue);
    s.issue = E.buildIssue(s, tpl, tpl.shape === 'wide' ? null : at(tpl.stage)[0]); delete s.issue.covered;
    if (opts.lose || opts.held) s.issue.options[1].chance = 0;
    if (opts.held) E.resolveIssue(s, 1, t);
  } else E.pause(s, t);
  s.lastIssueResult = null;
  return s;
}
function file(dir, opts) {
  const s = scene(opts), iso = new Date().toISOString();
  const run = { id: 'ability-board-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  const f = path.join(dir, 'ability-board-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.json');
  fs.writeFileSync(f, SV.stringify(SV.makeSave(s, run, { reportMinimized: true }, iso, [H.entry(s, run, null, iso)])));
  return { file: f, state: s };
}
module.exports = { scene, file };
if (require.main === module) {
  const show = (o) => { const s = scene(o); console.log(JSON.stringify(o), STAGES.map((st) => st + ' ' + E.abilityJobs(s, st).length).join(', '), 'sent back ' + E.sentJobs(s).length, 'undo ' + E.undoSteps(s).length, 'troubles ' + E.troubles(s), s.issue ? s.issue.title : ''); };
  [{}, { trouble: 1 }, { sentBack: 1 }, { harm: 1 }, { issue: 'permit-pole-owner' }, { issue: 'permit-railroad', held: 1, slots: ['second-look', null, null] }].forEach(show);
}
