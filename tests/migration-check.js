// Save migration check on the hand-test saves (Build 17, cards v2; Build 18, issues v2): node tests/migration-check.js [folder]
// Reads every .json backup in the folder (default: tests/saves, and the hand-test saves in ArtBoards/test-saves, which
// are not in git), migrates it to this build's format,
// checks the card list, the previous-draft memory, the cards stream and the hand (saves from before Build 17), the issue
// rules, the repeat rules from the issue log, the plan made already and Forecast (saves from before Build 18), the longer week,
// the speed and the time in the week (saves from before Build 19), the click value, the old Job rules to the year's end and the
// new ones after it (saves from before Build 20), the "Bring in a Job" pad, the tree and the goals (saves from before Build 21), plays on for
// a few steps and saves and loads again. A save of this build loads unmigrated. Read only: the files are never written
// (their md5 is checked before and after).
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const SV = require(path.join(ROOT, 'src/save.js')), E = require(path.join(ROOT, 'src/engine.js')), C = require(path.join(ROOT, 'src/config.js'));
const dirs = (process.argv[2] ? [process.argv[2]] : [path.join(ROOT, 'tests/saves'), path.join(ROOT, 'ArtBoards/test-saves')]).map((d) => path.resolve(d)).filter((d) => fs.existsSync(d));
let failed = 0;
const md5 = (t) => crypto.createHash('md5').update(t).digest('hex');
for (const [dir, name] of [].concat(...dirs.map((d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => [d, f])))) {
  const text = fs.readFileSync(path.join(dir, name), 'utf8'), before = md5(text);
  const env0 = JSON.parse(text);
  const out = [name + ': version ' + env0.version + ', build ' + env0.build + ', run build ' + (env0.run && env0.run.build)];
  const p = SV.parseSave(text);
  if (!p.ok) { console.log(out[0] + '\n  FAIL: ' + p.reason); failed++; continue; }
  const st = p.envelope.state, oldFams = env0.state.config.cardFamilies;
  const checks = [];
  const ok = (c, m) => { checks.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
  if (env0.version < SV.VERSION) ok(p.envelope.version === SV.VERSION && p.fromVersion === env0.version && p.migrated, 'migrated v' + p.fromVersion + ' -> v' + p.envelope.version);
  else ok(!p.migrated && p.envelope.version === SV.VERSION, 'this build\'s format (v' + SV.VERSION + '): loads unmigrated');
  if (env0.version < 12) {
    const t0 = (env0.state.tree && env0.state.tree.levels) || {}, t1 = (st.tree && st.tree.levels) || {};
    ok(!!st.config.intakePad && !!st.rng.intake && !!st.intake && st.intake.meter === 0 && st.intake.used.length === 0, 'the pad\'s numbers, stream and state are there, empty');
    ok(!t1['ce-intake-calls'] && !t1['ce-standing-intake'], 'the new branch starts unbought');
    if (env0.version >= 10) ok(JSON.stringify(t1) === JSON.stringify(t0), 'the tree\'s ' + Object.keys(t0).length + ' upgrades stay on their unlocks');
    ok(st.config.months.every((m, i) => m.target === env0.state.config.months[i].target), 'the year under way keeps its goals');
  }
  if (env0.version < 13) {
    const input = st.stats && st.stats.input;
    ok(JSON.stringify(st.config.hold) === JSON.stringify(C.hold) && (!input || typeof input !== 'object' || input.held === 0), 'the numbers of a held press are there, and no held clicks yet');
    ok(JSON.stringify(st.config.years) === JSON.stringify(C.years), 'its next years grow as a new run\'s');
    ok(!(st.tree && (st.tree.levels['construction-steady-hand'] || st.tree.levels['construction-next-in-line'])), 'Steady Hand and Next in Line start unbought');
  }
  if (env0.version === 12) {
    // Build 22: only the split is new. Every bought unlock keeps its place, and the rest of the game is as it was.
    const a = env0.state, lv = a.tree.levels, rest = (s) => { const c = JSON.parse(JSON.stringify(s)); delete c.config.hold; delete c.config.robots; delete c.config.years; if (c.stats.input) delete c.stats.input.held; delete c.stats.feats; c.abilities = { slots: c.abilities.slots, auto: c.abilities.auto, fired: c.abilities.fired }; return JSON.stringify(c); }; // the abilities' own fields are version 14's, checked above
    ok(JSON.stringify(st.tree) === JSON.stringify(a.tree) && Object.keys(lv).every((id) => E.tree.node(id)), 'the tech tree as bought: ' + JSON.stringify(lv));
    ok(rest(st) === rest(a), 'everything else in the run is the same');
  }
  // 25.0: the Project is Endless and the new counters are not tracked for the year under way. A 24.0 save is the same otherwise.
  if (env0.version < 15) ok(p.envelope.run.length === 0 && p.envelope.run.kept === undefined && st.stats.feats === 'not tracked', 'an Endless Project; this year\'s best moments not tracked');
  if (env0.version === 14) {
    const bare = (s) => { const c = JSON.parse(JSON.stringify(s)); delete c.stats.feats; c.config.years = null; return JSON.stringify(c); };
    ok(bare(st) === bare(env0.state), 'everything else in the run is the same');
  }
  // 26.0: no PM, and nothing else is new for a 25.0 save.
  if (env0.version < 16) ok(p.envelope.run.pm === null && !('pm' in st), 'no PM');
  if (env0.version === 15) {
    const run = Object.assign({}, p.envelope.run); delete run.pm;
    ok(JSON.stringify(st) === JSON.stringify(env0.state) && JSON.stringify(run) === JSON.stringify(env0.run), 'the run is the same to the letter; ' + (run.length ? 'a ' + run.length + '-year Project' : 'Endless') + ', Year ' + (st.year || 1));
  }
  if (env0.version >= 12) {
    // 24.0: a passings growth for each year; the year under way keeps its goal and its Jobs, the next one grows by its own value.
    const a = env0.state, year = (s) => JSON.stringify([s.config.months, s.schedule, s.jobs, s.week, s.bonusBank]);
    ok(String(st.config.years.passingsGrowth) === String(C.years.passingsGrowth) && year(st) === year(a), 'yearly growth ' + a.config.years.passingsGrowth + ' -> ' + st.config.years.passingsGrowth + '; Year ' + st.year + ' keeps its goal, week ' + st.week + ', bank and Jobs');
    const y = SV.loadEnvelope(SV.parseSave(text).envelope, 0).state;
    Object.assign(y, { week: E.totalWeeks(y), simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null }); y.runTotals.rawPassings = 1e6;
    const r = E.startNextYear(y), total = [].concat(...Object.values(y.schedule).map((w) => [].concat(...w.map((b) => b.jobs)))).reduce((n, d) => n + d.passings, 0);
    ok(r.ok && total === Math.round(C.years.passingsGrowth.slice(0, y.year - 1).reduce((n, g) => n * g, 46500)), 'its Year ' + y.year + ' brings ' + total + ' passings');
  }
  if (env0.version === 13) {
    // 23.0 moved the holding upgrades to line D (after Check-In Radio) without a new format: what was bought stays, works and goes on.
    const a = env0.state, lv = a.tree.levels, H = 'construction-steady-hand', NX = 'construction-next-in-line', R = 'construction-check-in-radio', L0 = SV.loadEnvelope(p.envelope, 0).state;
    ok(JSON.stringify(st.tree) === JSON.stringify(a.tree) && st.bonusBank === a.bonusBank && Object.keys(lv).every((id) => E.tree.node(id)), 'the tech tree as bought and the bank of ' + Math.floor(st.bonusBank) + ': ' + JSON.stringify(lv));
    const h = E.holdRules(L0); ok(lv[H] ? h && h.perSecond === C.hold.perSecond[lv[H] - 1] && h.next === !!lv[NX] : h === null, 'holding: ' + (h ? h.perSecond + ' a second' + (h.next ? ', and on to the next Job' : '') : 'not there') + (lv[R] ? '' : ', without Check-In Radio'));
    L0.bonusBank = 1e6; const c = E.tree.canBuy(L0, H); ok(c.ok === !!(lv[H] || lv[R]), 'Steady Hand\'s next level: ' + (c.ok ? c.cost : c.reason));
  }
  if (env0.version < 8) {
  ok(JSON.stringify(st.config.cardFamilies) === JSON.stringify(SV.cards19()), 'card list replaced with the new pool (' + oldFams.length + ' old entries, ' + st.config.cardFamilies.length + ' now)');
  ok(oldFams.every((f) => st.config.cardFamilies.some((g) => g.id === f.id)), 'every old family id is in the new pool');
  ok(oldFams.every((f) => { const g = st.config.cardFamilies.find((x) => x.id === f.id); return !f.tiers || JSON.stringify(f.tiers) === JSON.stringify(g.tiers); }), 'every old family keeps its numbers');
  ok(Array.isArray(st.lastDraft) && st.lastDraft.length === 0, 'empty previous-draft memory');
  ok(Array.isArray(st.readyCards) && st.readyCards.length === 0, 'no Ready cards');
  ok(Number.isInteger(st.rng.cards), 'cards random stream added');
  ok(JSON.stringify(st.config.openingDraft) === JSON.stringify(C.openingDraft) && JSON.stringify(st.config.dealing) === JSON.stringify(C.dealing), 'opening and draft rules');
  const hand = (s) => JSON.stringify([s.equipped, s.activeWeekCards, s.nextWeekCards, s.cardReserve && s.cardReserve.card]);
  ok(hand(st) === hand(env0.state), 'hand, week cards and reserved card kept: ' + st.equipped.length + ' perks, ' + st.activeWeekCards.length + ' this week, ' + st.nextWeekCards.length + ' next week, reserve ' + (st.cardReserve.card ? st.cardReserve.card.familyId : 'none'));
  } else if (env0.version < 9) {
    // Build 18 step 4 (issues v2 spec 8): the card list is refreshed (the retuned cards), every id kept; a running or queued
    // Resubmittal Day is held as Ready; Window Buffer tops out at 6 levels.
    ok(JSON.stringify(st.config.cardFamilies) === JSON.stringify(SV.cards19()), 'card list refreshed to this build\'s (' + oldFams.length + ' old entries, ' + st.config.cardFamilies.length + ' now)');
    ok(oldFams.every((f) => st.config.cardFamilies.some((g) => g.id === f.id)), 'every family id kept');
    const rd = (l) => (l || []).some((c) => c.familyId === 'permit-resubmittalDay');
    const had = rd(env0.state.activeWeekCards) || rd(env0.state.nextWeekCards);
    ok(!rd(st.activeWeekCards) && !rd(st.nextWeekCards) && rd(st.readyCards) === had, 'Resubmittal Day ' + (had ? 'held as Ready' : 'not held: nothing to move'));
    const wb = (st.tree && st.tree.levels['activation-window-buffer']) || 0, wb0 = (env0.state.tree && env0.state.tree.levels['activation-window-buffer']) || 0;
    ok(wb <= 6 && (wb0 > 6) === !!(st.tree && st.tree.capRefund), 'Window Buffer at level ' + wb + (wb0 > 6 ? ' (level ' + wb0 + ' refunded)' : ''));
  } else ok(JSON.stringify(st.config.cardFamilies) === JSON.stringify(env0.state.config.cardFamilies), 'card list kept (' + st.config.cardFamilies.length + ' cards)');
  if (env0.version < 9) {
    const iss = Object.assign({}, st.config.issues), want = Object.assign({}, C.issues);
    ['chance', 'earliest', 'latest', 'retryDays', 'lastRetry'].forEach((k) => { ok(iss[k] === env0.state.config.issues[k], 'issue ' + k + ' kept (' + iss[k] + ')'); delete iss[k]; delete want[k]; });
    ok(JSON.stringify(iss) === JSON.stringify(want), 'the issue rules replaced with Build 18\'s (blend ' + iss.blend + ', repeat ' + JSON.stringify(iss.repeat) + ', fun ' + JSON.stringify(iss.fun) + ')');
    const log = env0.state.issueLog.concat(env0.state.issue ? [env0.state.issue] : []);
    ok(st.issueSeenYear.length === new Set(log.map((r) => r.templateId)).size && log.every((r) => st.issueSeenYear.indexOf(r.templateId) >= 0),
      'seen this year from the issue log: ' + (st.issueSeenYear.join(', ') || 'none') + '; last in each milestone ' + JSON.stringify(st.issueLast));
    ok(st.funSeen.length === 0 && st.funEver.length === 0 && st.weekPlan === null, 'no fun issues seen yet; no week plan');
    const was = env0.state.nextIssuePlan ? Object.assign({}, env0.state.nextIssuePlan) : null;
    if (was && was.atMs != null) was.atMs *= 2; // the same time of the week, in Build 19's longer week
    ok(JSON.stringify(st.nextIssuePlan) === JSON.stringify(was), 'the plan made already kept: ' + JSON.stringify(st.nextIssuePlan));
    const f0 = env0.state.abilities && env0.state.abilities.forecast;
    if (f0) ok(st.abilities.forecast === undefined, 'Forecast\'s old flag is gone (24.0)');
  }
  if (env0.version < 10) {
    const a = env0.state, near = (x, y) => Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(y));
    const want = a.timeSpeed <= 1 ? 0 : a.timeSpeed <= 1.5 ? 1 : 2, first = E.weekMs(a);
    ok(st.config.weekSeconds === 2 * a.config.weekSeconds && JSON.stringify(st.config.timeSpeeds) === JSON.stringify(C.timeSpeeds), 'the week is twice as long (' + a.config.weekSeconds + ' -> ' + st.config.weekSeconds + ' s at slow), with the three speeds');
    ok(E.speedIndex(st) === want, 'speed ' + a.timeSpeed + ' -> ' + ['slow', 'medium', 'fast'][want]);
    ok(near(E.weekMs(st), 2 * first) && near(st.simMs, 2 * a.simMs), 'the same moment of the week: ' + (100 * a.simMs / first).toFixed(1) + '% -> ' + (100 * st.simMs / E.weekMs(st)).toFixed(1) + '%');
    ok(near(st.config.followUp.workDaysPerClickAt1x, C.followUp.workDaysPerClickAt1x), 'a click does this build\'s work (' + st.config.followUp.workDaysPerClickAt1x + ')');
    ok(st.jobs.length === a.jobs.length && st.jobs.every((j, i) => j.id === a.jobs[i].id && j.stage === a.jobs[i].stage), 'every Job in its place (' + st.jobs.length + ')');
  }
  if (env0.version < 11) {
    // Build 20 (design/jobs.md, section 11): old Jobs and Job rules to the year's end; the new rules and the seven cards by
    // passings start with the next year (here: this year ended at once, as won).
    const c = st.config, jobs = (l) => JSON.stringify(l.map((j) => [j.id, j.stage, j.passings, j.housings, j.permits, j.complexity]));
    ok(c.followUp.workDaysPerClickAt1x === C.followUp.workDaysPerClickAt1x && c.jobRules === undefined && jobs(st.jobs) === jobs(env0.state.jobs) && st.jobs.every((j) => !j.load), 'a click is worth ' + c.followUp.workDaysPerClickAt1x + '; its ' + st.jobs.length + ' Jobs and its year stay on the old rules');
    ok(!!c.nextYear && JSON.stringify(c.nextYear.jobRules) === JSON.stringify(C.jobRules) && c.nextYear.cards.length === 7, 'the next year\'s rules wait: ' + (c.nextYear ? c.nextYear.cards.map((f) => f.id).join(', ') : 'none'));
    const y = SV.loadEnvelope(SV.parseSave(text).envelope, 0).state, last = y.config.months.length * y.config.weeksPerMonth;
    Object.assign(y, { week: last, simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null }); y.runTotals.rawPassings = 1e6;
    const r = E.startNextYear(y), list = r.ok ? [].concat(...Object.values(y.schedule).map((w) => [].concat(...w.map((b) => b.jobs)))) : [];
    ok(r.ok && list.reduce((n, d) => n + d.passings, 0) === E.yearTotal(y) && list.every((d) => d.load && d.lines) && !y.config.nextYear && c.nextYear.cards.every((f) => JSON.stringify(y.config.cardFamilies.find((x) => x.id === f.id)) === JSON.stringify(f)),
      'its next year has ' + list.length + ' new Jobs of ' + E.yearTotal(y) + ' passings' + (r.ok ? '' : ': ' + r.reason));
  }
  if (env0.version === 11) {
    // Build 21: the year under way keeps its goal and its Jobs, and every bought unlock its place; the next year grows by this build's rules.
    const a = env0.state, goals = (s) => s.config.months.map((m) => m.target).join();
    ok(goals(st) === goals(a) && JSON.stringify(st.schedule) === JSON.stringify(a.schedule) && JSON.stringify(st.jobs) === JSON.stringify(a.jobs), 'the year keeps its goal of ' + E.fiscalYearView(st).target + ', its ' + st.jobs.length + ' Jobs and the ones to come');
    ok(JSON.stringify(st.tree) === JSON.stringify(a.tree) && Object.keys(a.tree.levels).every((id) => E.tree.node(id)), 'the tech tree as bought: ' + JSON.stringify(st.tree.levels));
    const y = SV.loadEnvelope(SV.parseSave(text).envelope, 0).state, was = E.scheduledJobs(y.schedule), goal = E.fiscalYearView(y).target;
    Object.assign(y, { week: E.totalWeeks(y), simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null }); y.runTotals.rawPassings = 1e6;
    const r = E.startNextYear(y), n = E.scheduledJobs(y.schedule);
    ok(r.ok && r.goal === Math.round(goal * 1.15 / 10 + 1e-9) * 10 && n === Math.round(was * 1.12), 'the next year asks ' + r.goal + ' and has ' + n + ' scheduled Jobs (' + was + ' this year)');
  }
  if (env0.version >= 5 && env0.version < 14) {
    // 24.0: abilities stay owned and equipped, without a refund; recharging keeps its remaining time; running or armed: over, ready.
    const a = env0.state.abilities, b = SV.loadEnvelope(SV.parseSave(text).envelope, 0).state, wk = (s) => (s.year - 1) * E.totalWeeks(s) + s.week - 1 + s.simMs / E.weekMs(s), at0 = wk(env0.state), at1 = wk(b);
    ok(JSON.stringify(b.abilities.slots) === JSON.stringify(a.slots) && E.abilities.LIST.every((x) => (env0.state.tree.levels[x.node] || 0) === (b.tree.levels[x.node] || 0)), 'equipped as before: ' + a.slots.map((x) => x || '-').join(', '));
    const live = a.effects.map((f) => f.id).concat(Object.keys(a.armed || {}));
    ok(b.abilities.effects.length === 0 && b.abilities.armed === undefined && live.every((id) => E.cooldownLeft(b, id) === 0), live.length ? 'running or armed, over and ready: ' + live.join(', ') : 'nothing was running or armed');
    const cool = Object.keys(a.readyAt).filter((id) => live.indexOf(id) < 0 && a.readyAt[id] > at0);
    ok(cool.every((id) => Math.abs(E.cooldownLeft(b, id) - (a.readyAt[id] - at0)) < 1e-6 && Math.abs(at0 - at1) < 1e-9), 'recharging, with the time it had: ' + (cool.map((id) => id + ' ' + E.cooldownLeft(b, id).toFixed(1) + ' weeks').join(', ') || 'none'));
  }
  // Build 18 step 2: every template and an open issue use the new effect kinds (a v9 save from step 1 gets them as it loads).
  const OLD_KINDS = ['addWork', 'addLaterWork', 'tempSlots', 'passingsPct', 'reworkTo', 'divert'];
  const kinds = [];
  const walk = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o.effects)) o.effects.forEach((e) => kinds.push(e.type)); ['success', 'failure', 'fallback'].forEach((k) => walk(o[k])); };
  st.config.issues.templates.forEach((t) => t.options.forEach(walk));
  if (st.issue) st.issue.options.forEach(walk);
  ok(!kinds.some((k) => OLD_KINDS.indexOf(k) >= 0) && (!st.issue || !('divertJobId' in st.issue)),
    'issue effects in Build 18\'s kinds (' + Array.from(new Set(kinds)).join(', ') + ')' + (st.issue ? '; the open issue ' + st.issue.templateId + ' too' : ''));
  const L = SV.loadEnvelope(p.envelope, 0), s = L.state;
  const words = s.equipped.concat(s.activeWeekCards, s.nextWeekCards).map((c) => E.describeCard(s, c));
  ok(words.every((d) => d.effect && !/\{|\(s\)/.test(d.effect)), 'every card in play reads: ' + words.map((d) => d.name).join(', '));
  // Issues v2 step 6: a save with an open issue. Each choice, and a Risky win and a Risky loss, resolves on its own copy.
  if (env0.state.issue) {
    const id = env0.state.issue.templateId, job = env0.state.issue.jobId;
    [['Safe', 0, null], ['Risky, a win', 1, 1], ['Risky, a loss', 1, 0]].forEach(([n, c, chance]) => {
      const q = SV.loadEnvelope(SV.parseSave(text).envelope, 0).state, at = q.issueLog.length;
      const opt = q.issue.options[c], b = chance === null ? opt : chance ? opt.success : opt.failure, back = b.effects.find((e) => e.type === 'sendBack');
      if (chance !== null) opt.chance = chance;
      const r = E.resolveIssue(q, c, 1000);
      if (r.pending) E.acceptResult(q, 1000); // a loss held for an After-a-loss ability
      ok(r.ok && !q.issue && q.issueLog.length === at + 1 && (!back || E.jobById(q, job).stage === back.to), 'the open issue ' + id + ' resolves (' + n + '): ' + b.consequences.join(' ') + (back ? ' ' + job + ' is in ' + E.jobById(q, job).stage : ''));
    });
  }
  // Play on: the open draft (pick), or the week (run it to Friday, settle, draft), then save and load again.
  let t = 1e6, steps = [];
  for (let i = 0; i < 6; i++) {
    if (s.phase === 'draft') { const r = E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined); steps.push('pick ' + (r.ok ? 'ok' : r.reason)); }
    else if (s.phase === 'opening') { E.pickOpening(s, 0); steps.push('opening'); }
    else if (s.phase === 'recap') { if (s.runComplete) break; E.continueToNextMonth(s); steps.push('continue'); }
    else if (s.phase === 'ready') { E.startWeek(s, t); while (s.phase === 'running') { t += E.dayMs(s) / 10; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); } steps.push('week ' + s.week); }
    else if (s.phase === 'friday') { E.endWeek(s); steps.push('settle'); }
    else if (s.phase === 'running') { if (s.issue) E.resolveIssue(s, 0, t); t += E.dayMs(s) / 10; E.syncClock(s, t); }
    else break;
  }
  ok(s.lastDraft.length > 0, 'played on (' + steps.join(', ') + '); previous-draft memory now ' + s.lastDraft.length + ' cards');
  const again = SV.parseSave(SV.stringify(SV.makeSave(s, L.run, null, new Date(0).toISOString())));
  ok(again.ok && !again.migrated, 'saves and loads again as Build ' + SV.BUILD + (again.ok ? '' : ': ' + again.reason));
  ok(md5(fs.readFileSync(path.join(dir, name), 'utf8')) === before, 'file unchanged (md5 ' + before + ')');
  console.log(out[0] + '\n  ' + checks.join('\n  '));
}
process.exitCode = failed ? 1 : 0;
