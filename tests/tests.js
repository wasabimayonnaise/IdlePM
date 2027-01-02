// Idle PM - test suite. Runs in a browser (tests.html) or Node (`node tests/tests.js`).
// Uses a controllable clock (plain numbers) and seeded random streams.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const PM = isNode
    ? { config: require('../src/config.js'), scoring: require('../src/scoring.js'), engine: require('../src/engine.js'), feedback: require('../src/feedback.js'), rework: require('../src/rework.js'), sheet: require('../src/sheet.js'), save: require('../src/save.js'), stats: require('../src/stats.js'), projects: require('../src/projects.js'), record: require('../src/record.js'), achievements: require('../src/achievements.js'), abilitynumbers: require('../src/abilitynumbers.js'), pms: require('../src/pms.js'), pmart: require('../src/pmart.js'), tree: require('../src/tree.js'), history: require('../src/history.js'), statsui: require('../src/statsui.js'), start: require('../src/start.js'), robots: require('../src/robots.js') }
    : root.IdlePM;
  const AP = isNode ? require('./autoplay.js') : root.IdlePMAutoplay;
  const suite = factory(PM, AP);
  if (isNode) {
    // node tests/tests.js [text]: only the tests whose name has the text; a leading ! leaves those out (two halves can run
    // side by side: "special:" and "!special:"). SHARD=2/8: only every 8th test, from the 2nd (for parts run at the same time).
    const results = suite.run(process.argv[2], process.env.SHARD);
    results.forEach(function (r) { console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : '\n     ' + r.error)); });
    const failed = results.filter(function (r) { return !r.ok; }).length;
    console.log(results.length - failed + '/' + results.length + ' passed');
    process.exitCode = failed ? 1 : 0;
  } else {
    root.IdlePMTests = suite;
  }
})(typeof self !== 'undefined' ? self : this, function (PM, AP) {
  'use strict';
  const E = PM.engine;
  const legacy = clone(PM.config);
  // The balance checks below play with today's shared-mechanic cards (the 16.3 pool without Crew Check-In), so the cards v2
  // steps that add new cards do not change them.
  const SHARED = ['speed', 'slots', 'hubStreak', 'reworkShield', 'milestoneCredit', 'smallLane', 'kickoff', 'queueAging'];
  // 17.0 step 7: and today's two Fiscal Close cards only (fixed cards: the 8 new ones would change the deal).
  legacy.cardFamilies = legacy.cardFamilies.filter(f => (f.kind === 'fiscal' && ['same-hub-same-night', 'strong-finish'].indexOf(f.id) >= 0) || SHARED.indexOf(f.mechanic) >= 0);
  legacy.scopedJobs.enabled = false; legacy.intakeReserve.enabled = false;
  // Build 19: and without Special Jobs (their own tests are under "special").
  legacy.special.on = false;
  legacy.months[0].target = 2100; legacy.months[1].target = 2600;
  const S = PM.scoring;
  const T0 = 1000000;
  const SLOW = PM.config.timeSpeeds[0], MEDIUM = PM.config.timeSpeeds[1], FAST = PM.config.timeSpeeds[2];

  function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'not equal') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); }
  function near(a, b, msg, tol) { if (Math.abs(a - b) > (tol || 1e-6)) throw new Error((msg || 'not near') + ': expected ' + b + ', got ' + a); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  // Deterministic fixture config: explicit starter Jobs, no arrivals, no issues unless asked.
  // The ten issues as they were before Build 18's content (Step 2's config), as fixtures: the tests of mechanics the new
  // content no longer uses (a slot on a win, a minSlots fallback, a slot on Traffic control plan rejected until its card's
  // Step 4 retune) keep them. testCfg takes one in place of an id (V17['ce-survey-gap']), replacing the issue of that id.
  const V17 = {
    'ce-survey-gap': {"id": "ce-survey-gap", "stage": "ce", "title": "Survey data gap", "text": "The field survey is missing pole attachment data.", "options": [{"kind": "safe", "label": "Wait for survey clarification", "effects": [{"type": "delay", "days": 1}]}, {"kind": "risky", "label": "Put another CE slot on the review", "requires": {"stage": "ce", "minSlots": 2}, "chance": 0.7, "success": {"label": "Review clears it", "effects": [{"type": "slot", "stage": "ce", "add": -1, "days": 1.5}]}, "failure": {"label": "Review finds more gaps", "effects": [{"type": "slot", "stage": "ce", "add": -1, "days": 1.5}, {"type": "delay", "days": 1.5}]}, "fallback": {"label": "Escalate to the hub planner", "chance": 0.6, "success": {"label": "Planner answers today", "effects": [{"type": "delay", "days": 0.25}]}, "failure": {"label": "Planner is backlogged", "effects": [{"type": "delay", "days": 2}]}}}]},
    'ce-node-conflict': {"id": "ce-node-conflict", "stage": "ce", "title": "Node capacity conflict", "text": "An adjacent build already reserved the node capacity this Job needs.", "options": [{"kind": "safe", "label": "Wait for the node split", "effects": [{"type": "delay", "days": 1.5}]}, {"kind": "risky", "label": "Re-route to an alternate node", "chance": 0.6, "success": {"label": "Alternate node has room", "effects": [{"type": "delay", "days": 0.25}]}, "failure": {"label": "Alternate node needs a longer build", "effects": [{"type": "delay", "days": 1}, {"type": "later", "stage": "construction", "days": 1, "perHousing": true}]}}]},
    'design-row-conflict': {"id": "design-row-conflict", "stage": "design", "title": "Right-of-way conflict", "text": "The planned route crosses a parcel without an easement.", "options": [{"kind": "safe", "label": "Redesign the route", "effects": [{"type": "delay", "days": 1}]}, {"kind": "risky", "label": "Request a temporary easement", "chance": 0.6, "success": {"label": "Easement granted", "effects": []}, "failure": {"label": "Easement denied; route trimmed", "effects": [{"type": "delay", "days": 1}, {"type": "passings", "pct": -15}]}}]},
    'design-reviewer-out': {"id": "design-reviewer-out", "stage": "design", "title": "Design reviewer out", "text": "The assigned design reviewer is out for two days.", "options": [{"kind": "safe", "label": "Wait for the reviewer", "effects": [{"type": "delay", "days": 0.75}]}, {"kind": "risky", "label": "Borrow a CE engineer to review", "requires": {"stage": "ce", "minSlots": 2}, "chance": 0.7, "success": {"label": "Borrowed review passes", "effects": [{"type": "slot", "stage": "ce", "add": -1, "days": 1}]}, "failure": {"label": "Borrowed review is sent back", "effects": [{"type": "slot", "stage": "ce", "add": -1, "days": 1}, {"type": "delay", "days": 1.25}]}, "fallback": {"label": "Approve with field notes", "chance": 0.6, "success": {"label": "Field notes are enough", "effects": [{"type": "later", "stage": "construction", "days": 0.2, "perHousing": true}]}, "failure": {"label": "Field notes cause rework", "effects": [{"type": "later", "stage": "construction", "days": 1, "perHousing": true}]}}}]},
    'permit-drawings': {"id": "permit-drawings", "stage": "permit", "title": "City requests more drawings", "text": "The municipality wants revised plan sheets before issuing.", "options": [{"kind": "safe", "label": "Accept the permit delay", "effects": [{"type": "delay", "days": 1.5}]}, {"kind": "risky", "label": "Push back with the current drawings", "chance": 0.5, "success": {"label": "City accepts the drawings", "effects": []}, "failure": {"label": "City rejects; revise the Design and resubmit", "effects": [{"type": "sendBack", "to": "design"}]}}]},
    'permit-traffic-plan': {"id": "permit-traffic-plan", "stage": "permit", "title": "Traffic control plan rejected", "text": "The traffic control plan was returned with comments.", "options": [{"kind": "safe", "label": "Wait for the city traffic review", "effects": [{"type": "delay", "days": 1}]}, {"kind": "risky", "label": "Hire a traffic consultant", "requires": {"stage": "permit", "minSlots": 2}, "chance": 0.65, "success": {"label": "Consultant fixes it", "effects": [{"type": "slot", "stage": "permit", "add": -1, "days": 1.5}]}, "failure": {"label": "Consultant plan also rejected", "effects": [{"type": "slot", "stage": "permit", "add": -1, "days": 2}, {"type": "delay", "days": 1.5}]}, "fallback": {"label": "Narrow the work zone", "chance": 0.6, "success": {"label": "Narrow zone approved", "effects": [{"type": "delay", "days": 0.25}]}, "failure": {"label": "Narrow zone rejected", "effects": [{"type": "delay", "days": 1}, {"type": "passings", "pct": -5}]}}}]},
    'cons-crew-no-show': {"id": "cons-crew-no-show", "stage": "construction", "title": "Crew no-show", "text": "The scheduled crew did not arrive for one housing.", "options": [{"kind": "safe", "label": "Wait for a crew", "effects": [{"type": "delay", "days": 1}]}, {"kind": "risky", "label": "Divert a crew from another Construction Job", "requires": {"otherActive": true}, "chance": 0.7, "success": {"label": "Diverted crew takes the job now", "effects": [{"type": "other", "days": 1}]}, "failure": {"label": "Diverted crew cannot start", "effects": [{"type": "delay", "days": 1.5}]}, "fallback": {"label": "Call a backup contractor", "chance": 0.7, "success": {"label": "Backup crew takes the job now", "effects": []}, "failure": {"label": "Backup crew unavailable", "effects": [{"type": "delay", "days": 2}]}}}]},
    'cons-locate-miss': {"id": "cons-locate-miss", "stage": "construction", "title": "Locate miss", "text": "Crews hit an unmarked conduit at one housing.", "options": [{"kind": "safe", "label": "Repair and continue", "effects": [{"type": "delay", "days": 1.5}]}, {"kind": "risky", "label": "Reroute around the strike", "chance": 0.55, "success": {"label": "Reroute works", "effects": [{"type": "delay", "days": 0.25}]}, "failure": {"label": "Reroute hits another line", "effects": [{"type": "delay", "days": 2.5}]}}]},
    'act-window-missed': {"id": "act-window-missed", "stage": "activation", "title": "Maintenance window missed", "text": "The cut window closed before one housing was spliced.", "options": [{"kind": "safe", "label": "Wait for the next window", "effects": [{"type": "delay", "days": 1}]}, {"kind": "risky", "label": "Request an emergency window", "requires": {"stage": "activation", "minSlots": 2}, "chance": 0.6, "success": {"label": "Emergency window approved", "effects": [{"type": "slot", "stage": "activation", "add": -1, "days": 1}]}, "failure": {"label": "Emergency window denied", "effects": [{"type": "slot", "stage": "activation", "add": -1, "days": 1}, {"type": "delay", "days": 1.5}]}, "fallback": {"label": "Escalate to network ops", "chance": 0.5, "success": {"label": "Network ops opens a window", "effects": []}, "failure": {"label": "Escalation stalls", "effects": [{"type": "delay", "days": 2}]}}}]},
    'act-light-levels': {"id": "act-light-levels", "stage": "activation", "title": "Light levels failing", "text": "Optical light levels are out of spec at the node.", "options": [{"kind": "safe", "label": "Re-splice every housing", "effects": [{"type": "everyHousing", "days": 0.4}]}, {"kind": "risky", "label": "Re-test once and cut over", "chance": 0.6, "success": {"label": "Re-test passes", "effects": []}, "failure": {"label": "Re-test fails; full re-splice plus cleanup", "effects": [{"type": "everyHousing", "days": 1}]}}]}
  };
  function testCfg(jobs, opts) {
    opts = opts || {};
    const c = clone(PM.config);
    c.starter = { count: 0, jobs: jobs };
    c.intakeReserve.enabled = false;
    c.arrivals = { minJobsPerWeek: 0, batchesPerWeek: [0, 0], batchSize: [1, 1], windowEnd: 0.9 };
    c.issues.chance = 0;
    Object.keys(opts.slots || {}).forEach(function (id) { c.stages.find(function (s) { return s.id === id; }).slots = opts.slots[id]; });
    if (opts.issues) {
      c.issues.chance = 1; c.issues.eligibleAll = true; // every milestone with these issues can be planned (Build 18)
      c.issues.earliest = c.issues.latest = opts.issues.at;
      const want = opts.issues.templates.map(function (x) { return typeof x === 'string' ? x : x.id; });
      c.issues.templates = c.issues.templates.filter(function (t) { return want.indexOf(t.id) >= 0; }).map(function (t) {
        const fx = opts.issues.templates.filter(function (x) { return typeof x !== 'string' && x.id === t.id; })[0];
        return fx ? clone(fx) : t;
      });
    }
    if (opts.target) c.months[0].target = opts.target;
    return c;
  }
  function jd(o) {
    const housings = o.housings || 1;
    const w = Object.assign({ ce: 0.1, design: 0.1, permit: 0.1, construction: 0.1, activation: 0.1 }, o.work || {});
    return { id: o.id, hub: o.hub || 'Hub One', name: 'Test ' + (o.id || ''), passings: o.passings || 100, housings: housings,
      permitRequired: !!o.permit, work: w };
  }
  function D(s) { return E.dayMs(s); }
  function W(s) { return E.weekMs(s); }
  function runWeek(s, t) {
    eq(E.startWeek(s, t).ok, true, 'startWeek');
    E.syncClock(s, t + W(s));
    eq(s.phase, 'friday', 'phase after full week');
    return t + W(s);
  }
  function pickAny(s) {
    const r = E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined);
    eq(r.ok, true, 'pickCard');
  }
  function threeJobCfg() {
    return testCfg([jd({ id: 'Job-A', hub: 'Hub One' }), jd({ id: 'Job-B', hub: 'Hub Two' }), jd({ id: 'Job-C', hub: 'Hub One' })]);
  }

  const tests = [];
  function test(name, fn) { tests.push({ name: name, fn: fn }); }

  // ---------- configuration ----------
  test('config: 175 stage card families with four valid C/B/A/S tiers, no two equal (rising; falling for a threshold)', function () {
    const stageFams = PM.config.cardFamilies.filter(function (f) { return f.kind !== 'fiscal'; });
    eq(stageFams.length, 175, 'stage families');
    eq(new Set(stageFams.map(function (f) { return f.id; })).size, 175, 'unique ids');
    PM.config.stages.forEach(function (st) {
      const mine = stageFams.filter(function (f) { return f.stage === st.id; });
      eq(mine.length, 35, st.id + ' families');
      eq(new Set(mine.map(function (f) { return f.mechanic; })).size, mine.length, st.id + ' mechanics distinct');
      assert(mine.some(function (f) { return f.kind === 'year'; }) && mine.some(function (f) { return f.kind === 'week'; }), st.id + ' duration mix');
    });
    stageFams.forEach(function (f) {
      const v = ['C', 'B', 'A', 'S'].map(function (r) { return f.tiers[r]; });
      v.forEach(function (x) { assert(typeof x === 'number' && isFinite(x) && x > 0, f.id + ' tier value ' + x); });
      if (f.lowerIsBetter) assert(v[0] > v[1] && v[1] > v[2] && v[2] > v[3], f.id + ' threshold tiers fall: ' + v.join(','));
      else assert(v[0] < v[1] && v[1] < v[2] && v[2] < v[3], f.id + ' tiers increase: ' + v.join(','));
      assert(f.text.indexOf('{v}') >= 0, f.id + ' text shows the value');
    });
    eq(stageFams.length * 4, 700, 'variants');
    const fiscal = PM.config.cardFamilies.filter(function (f) { return f.kind === 'fiscal'; }).map(function (f) { return f.id; });
    assert(fiscal.indexOf('same-hub-same-night') >= 0 && fiscal.indexOf('strong-finish') >= 0, 'Fiscal Close category');
    const w = PM.config.rarityWeights;
    eq([w.C, w.B, w.A, w.S].join(), '55,30,12,3', 'rarity weights');
  });

  test('cards v2 format: today\'s 43 families as definitions (kind, star, opening, tiers, effects, words) with their 16.3 ids, names and numbers', function () {
    const all = PM.config.cardDefs;
    eq(all.length, 185, 'families (43 of today, 27 new cards each for Capacity Engineering, Design, Permitting and Activation, 26 for Construction, 8 for Fiscal Close)'); eq(new Set(all.map(function (d) { return d.id; })).size, 185, 'unique ids');
    eq(all.filter(function (d) { return d.kind === 'fiscal'; }).length, 10, 'ten Fiscal Close cards (section 11)');
    const numbers = { speed: '10,20,35,50', slots: '1,2,3,4', hubStreak: '10,20,30,45', reworkShield: '25,40,60,80', milestoneCredit: '20,40,60,100',
      smallLane: '15,30,50,75', kickoff: '25,50,75,100', queueAging: '20,35,50,75', hoverFollowUp: '1,1.25,2,2.5' };
    const defs = all.filter(function (d) { return (d.kind === 'fiscal' && ['same-hub-same-night', 'strong-finish'].indexOf(d.id) >= 0) || numbers[d.mechanic]; });
    eq(defs.length, 43, 'today\'s families');
    const opening = ['speed', 'hubStreak', 'smallLane', 'queueAging', 'reworkShield'];
    defs.forEach(function (d) {
      assert(['year', 'week', 'fiscal'].indexOf(d.kind) >= 0, d.id + ' kind');
      eq(d.star, false, d.id + ' no star yet');
      assert(Array.isArray(d.effects) && d.effects.length > 0 && d.effects.every(function (e) { return typeof e.hook === 'string' && typeof e.type === 'string'; }), d.id + ' effects');
      assert(typeof d.text === 'string' && typeof d.trigger === 'string' && typeof d.name === 'string', d.id + ' words');
      if (d.kind === 'fiscal') { eq(d.tiers, null, d.id); eq(d.stage, null, d.id); return; }
      eq(['C', 'B', 'A', 'S'].map(function (r) { return d.tiers[r]; }).join(), numbers[d.mechanic], d.id + ' numbers');
      eq(d.id, d.stage + '-' + d.mechanic, d.id + ' id pattern');
      eq(d.kind, d.mechanic === 'slots' || d.mechanic === 'kickoff' ? 'week' : 'year', d.id + ' kind');
      eq(d.opening, opening.indexOf(d.mechanic) >= 0, d.id + ' opening flag');
    });
    eq(defs.filter(function (d) { return d.opening; }).length, 25, 'today\'s opening cards are the 25 the opening draft used');
    eq(all.filter(function (d) { return d.opening; }).length, 35, 'with Pivot Table Wizard, Overbuilt Node, Redline Reader, Pole Loading Shortcut, Phone Tag Champion, Pre-Filed, Foreman\'s Whistle, Boring Machine, Bridge Line Regular and Cut Sheet: 35');
    // A run's stored list (16.3 shape until Build 17) reads back as the same definition, with the run's own numbers.
    const s = E.newRun(PM.config, { seed: 1 });
    PM.config.cardDefs.forEach(function (d) {
      const v = E.cardDef(s, d.id);
      ['id', 'stage', 'name', 'kind', 'star', 'opening', 'text', 'trigger'].forEach(function (k) { eq(v[k], d[k], d.id + ' ' + k); });
      eq(JSON.stringify(v.tiers), JSON.stringify(d.tiers), d.id + ' tiers'); eq(JSON.stringify(v.effects), JSON.stringify(d.effects), d.id + ' effects');
    });
    s.config.cardFamilies.find(function (f) { return f.id === 'ce-speed'; }).tiers.C = 11;
    eq(E.cardValue(s, { familyId: 'ce-speed', rarity: 'C' }), 11, 'numbers come from the run\'s own list');
  });

  test('config: at least two issue templates per milestone, each with exactly two options', function () {
    PM.config.stages.forEach(function (st) {
      const t = PM.config.issues.templates.filter(function (x) { return x.stage === st.id; });
      assert(t.length >= 2, st.id + ' has ' + t.length + ' templates');
      t.forEach(function (x) { eq(x.options.length, 2, x.id + ' options'); });
    });
    eq(PM.config.stages[0].slots, 3, 'CE starts with 3 slots');
  });

  // ---------- intake ----------
  test('January starts with a seeded batch in Capacity Engineering only; IDs unique', function () {
    const s = E.createGame(PM.config);
    assert(s.jobs.length >= 3, 'starter batch');
    s.jobs.forEach(function (j) { eq(j.stage, 'ce', j.id + ' starts in CE'); });
    const ids = s.jobs.map(function (j) { return j.id; });
    Object.keys(s.schedule).forEach(function (w) { s.schedule[w].forEach(function (b) { b.jobs.forEach(function (d) { ids.push(d.id); }); }); });
    eq(new Set(ids).size, ids.length, 'all scheduled IDs unique');
  });

  test('recurring arrivals in every week, driven by simulated time, at least the weekly minimum', function () {
    const a = E.createGame(PM.config);
    const b = E.createGame(PM.config);
    a.config.issues.chance = 0; b.config.issues.chance = 0;
    for (let w = 1; w <= 4; w++) {
      const n = a.schedule[w].reduce(function (x, bt) { return x + bt.jobs.length; }, 0);
      assert(n >= PM.config.arrivals.minJobsPerWeek, 'week ' + w + ' has ' + n + ' arrivals');
    }
    let t = T0;
    for (let w = 1; w <= 4; w++) {
      E.startWeek(a, t); E.startWeek(b, t);
      E.syncClock(a, t + 50 * W(a)); // one huge jump
      for (let x = t; x <= t + W(b); x += 777) E.syncClock(b, x);
      E.syncClock(b, t + W(b));
      t += W(a);
      eq(JSON.stringify(a.jobs.map(function (j) { return [j.id, j.arrivedAbs, j.stage]; })),
        JSON.stringify(b.jobs.map(function (j) { return [j.id, j.arrivedAbs, j.stage]; })), 'week ' + w + ': one jump == many ticks');
      E.endWeek(a); E.endWeek(b);
      if (w < 4) { pickAny(a); pickAny(b); }
    }
    [2, 3, 4].forEach(function (w) { assert(a.jobs.some(function (j) { return j.arrivedWeek === w; }), 'arrivals in week ' + w); });
  });

  test('random streams are independent: draft/issue seeds do not change arrivals, and vice versa', function () {
    const base = E.createGame(PM.config, { seeds: { arrivals: 5, issues: 6, draft: 7 } });
    const otherDraft = E.createGame(PM.config, { seeds: { arrivals: 5, issues: 99, draft: 1234 } });
    eq(JSON.stringify(otherDraft.schedule), JSON.stringify(base.schedule), 'arrivals unchanged');
    const otherArr = E.createGame(PM.config, { seeds: { arrivals: 777, issues: 6, draft: 7 } });
    eq(JSON.stringify(E.dealCards(otherArr, 3)), JSON.stringify(E.dealCards(base, 3)), 'draft unchanged by arrivals seed');
    E.startWeek(base, T0); E.startWeek(otherArr, T0);
    eq(JSON.stringify(otherArr.issuePlan), JSON.stringify(base.issuePlan), 'issue plan unchanged by arrivals seed');
  });

  test('default seed: a quick Week 1 clearance happens without skipping steps', function () {
    const s = E.createGame(PM.config);
    s.config.issues.chance = 0;
    runWeek(s, T0);
    const r = E.endWeek(s).settlement;
    assert(r.rawPassings > 0, 'week 1 raw passings ' + r.rawPassings);
  });

  // ---------- lifecycle ----------
  test('jobs progress without clicks; time away stops at Friday and matches small ticks', function () {
    const a = E.createGame(PM.config); a.config.issues.chance = 0;
    const b = E.createGame(PM.config); b.config.issues.chance = 0;
    E.startWeek(a, T0); E.startWeek(b, T0);
    E.syncClock(a, T0 + 2 * D(a));
    assert(a.jobs.some(function (j) { return j.stage !== 'ce'; }), 'something moved past CE without clicks');
    E.syncClock(a, T0 + 10 * W(a));
    for (let t = T0; t <= T0 + W(b); t += 1000) E.syncClock(b, t);
    eq(a.simMs, W(a), 'capped at Friday'); eq(a.phase, 'friday'); eq(a.week, 1, 'no multi-week catch-up');
    E.syncClock(a, T0 + 20 * W(a));
    eq(a.simMs, W(a), 'frozen at Friday');
    eq(JSON.stringify(a.jobs.map(function (j) { return [j.id, j.stage, j.clearedAtMs]; })),
      JSON.stringify(b.jobs.map(function (j) { return [j.id, j.stage, j.clearedAtMs]; })), 'one jump == many ticks');
  });

  test('Jobs skip Permitting only when not required', function () {
    const s = E.createGame(testCfg([jd({ id: 'NP', permit: false }), jd({ id: 'YP', permit: true, work: { permit: 3 } })]));
    E.startWeek(s, T0);
    const seen = { NP: [], YP: [] };
    for (let t = T0; t <= T0 + W(s); t += D(s) / 20) {
      E.syncClock(s, t);
      s.jobs.forEach(function (j) { const l = seen[j.id]; if (l[l.length - 1] !== j.stage) l.push(j.stage); });
    }
    eq(seen.NP.join('>'), 'ce>design>construction>activation>cleared');
    eq(seen.YP.join('>'), 'ce>design>permit>construction>activation>cleared');
  });

  test('construction gate: 3-housing Job with 2 built stays as one Construction card; moves once; scores once', function () {
    const s = E.createGame(testCfg([jd({ id: 'Job-G', housings: 3, passings: 180,
      work: { construction: [0.5, 0.5, 3], activation: [0.2, 0.2, 1] } })], { slots: { construction: 3, activation: 2 } }));
    const job = s.jobs[0];
    E.startWeek(s, T0);
    const stages = [];
    let checkedGate = false, checkedPartial = false;
    for (let t = T0; t <= T0 + W(s); t += D(s) / 20) {
      E.syncClock(s, t);
      if (stages[stages.length - 1] !== job.stage) stages.push(job.stage);
      const v = E.jobView(s, job);
      if (job.stage === 'construction' && v.done === 2) {
        checkedGate = true;
        eq(v.active + v.queued, 1, 'one housing still in Construction');
        eq(s.jobs.filter(function (j) { return j.stage === 'construction'; }).length, 1, 'one board card in Construction');
        eq(E.stageJobs(s, 'activation').length, 0, 'nothing queued or active in Activation');
        eq(E.stageJobs(s, 'activation').reduce(function (x, j) { return x + E.activeCount(j); }, 0), 0, 'no Activation slot reserved');
        eq(job.clearedWeek, null, 'not cleared'); eq(s.totals.rawPassings, 0, 'zero scored');
      }
      if (job.stage === 'activation' && v.done === 2) {
        checkedPartial = true;
        eq(job.clearedWeek, null, '2/3 activated is not cleared');
      }
    }
    assert(checkedGate && checkedPartial, 'observed both intermediate states');
    eq(stages.join('>'), 'ce>design>construction>activation>cleared', 'moved into Activation exactly once');
    const r = E.endWeek(s);
    eq(r.settlement.rawPassings, 180, 'scored after the third Activation');
    eq(E.endWeek(s).ok, false, 'cannot settle again');
    pickAny(s);
    runWeek(s, T0 + W(s));
    eq(E.endWeek(s).settlement.rawPassings, 0, 'not scored again in week 2');
    eq(s.totals.rawPassings, 180);
  });

  test('a partially activated Job scores zero at Friday', function () {
    const s = E.createGame(testCfg([jd({ id: 'Job-P', housings: 2, passings: 200, work: { activation: [0.5, 9] } })]));
    runWeek(s, T0);
    eq(E.jobView(s, s.jobs[0]).done, 1, 'one housing activated');
    const r = E.endWeek(s).settlement;
    eq(r.rawPassings, 0); eq(r.bonusPassings, 0);
  });

  test('multi-housing Job with active and queued housings is one card with both counts', function () {
    const s = E.createGame(testCfg([jd({ id: 'Job-M', housings: 3, work: { construction: [2, 2, 2] } })], { slots: { construction: 2 } }));
    E.startWeek(s, T0);
    E.syncClock(s, T0 + D(s));
    const j = s.jobs[0];
    eq(j.stage, 'construction');
    eq(E.activeCount(j), 2); eq(E.queuedCount(j), 1);
    eq(E.queueOrder(s, 'construction').indexOf(j), 0, 'its queued housing has a queue position');
  });

  // ---------- pause, resume, queue control ----------
  test('pause freezes timer, work, arrivals, and issue scheduling; resume applies no catch-up', function () {
    const c = testCfg([jd({ id: 'Job-1', work: { ce: 4 } })], { issues: { at: 0.6, templates: ['ce-survey-gap'] } });
    const s = E.createGame(c);
    E.startWeek(s, T0);
    s.schedule[1] = [{ atMs: 0.3 * W(s), jobs: [jd({ id: 'Job-LATE' })] }];
    E.syncClock(s, T0 + D(s));
    eq(E.pause(s, T0 + D(s)).ok, true);
    const snap = JSON.stringify([s.simMs, s.jobs, s.issuePlan]);
    E.syncClock(s, T0 + 30 * W(s));
    eq(JSON.stringify([s.simMs, s.jobs, s.issuePlan]), snap, 'nothing moved while paused');
    eq(E.resume(s, T0 + 30 * W(s)).ok, true);
    E.syncClock(s, T0 + 30 * W(s) + 0.25 * D(s));
    near(s.simMs, 1.25 * D(s), 'only post-resume time applied');
    E.syncClock(s, T0 + 30 * W(s) + 0.5 * D(s));
    assert(s.jobs.some(function (j) { return j.id === 'Job-LATE'; }), 'arrival processed after resume at its simulated time');
  });

  test('queue reordering: only while paused, unlimited moves, no preemption, new order used on resume', function () {
    const s = E.createGame(testCfg([jd({ id: 'A', work: { ce: 1 } }), jd({ id: 'B' }), jd({ id: 'C' }), jd({ id: 'D' })], { slots: { ce: 1 } }));
    E.startWeek(s, T0);
    E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.reorder(s, 'C', 'front').ok, false, 'not while running');
    E.pause(s, T0 + 0.1 * D(s));
    eq(E.reorder(s, 'A', 'front').ok, false, 'active work cannot be moved');
    eq(E.reorder(s, 'D', 'front').ok, true);
    eq(E.reorder(s, 'C', 'front').ok, true);
    eq(E.reorder(s, 'B', 'up').ok, true);
    eq(E.reorder(s, 'B', 'down').ok, true);
    eq(E.reorder(s, 'B', 'down').ok, false, 'already last');
    eq(E.queueOrder(s, 'ce').map(function (j) { return j.id; }).join(), 'C,D,B');
    eq(E.activeCount(E.jobById(s, 'A')), 1, 'A still active');
    E.resume(s, T0 + 5 * W(s));
    E.syncClock(s, T0 + 5 * W(s) + D(s));
    eq(E.jobById(s, 'C').stage, 'design', 'C started first after A');
    eq(E.jobById(s, 'B').stage, 'ce');
  });

  test('multi-housing Job with active work: only its queued housings move, as a group', function () {
    const s = E.createGame(testCfg([jd({ id: 'X', housings: 3, work: { construction: [1, 1.5, 1] } }), jd({ id: 'Y', work: { ce: 0.2, design: 0.1 } })],
      { slots: { construction: 2 } }));
    E.startWeek(s, T0);
    E.syncClock(s, T0 + 0.5 * D(s));
    const x = E.jobById(s, 'X');
    eq(E.activeCount(x), 2); eq(E.queueOrder(s, 'construction').map(function (j) { return j.id; }).join(), 'X,Y');
    E.pause(s, T0 + 0.5 * D(s));
    eq(E.reorder(s, 'Y', 'front').ok, true);
    eq(E.activeCount(x), 2, 'X keeps its active housings');
    E.resume(s, T0 + D(s));
    E.syncClock(s, T0 + D(s) + 0.75 * D(s));
    const y = E.jobById(s, 'Y');
    assert(E.activeCount(y) === 1 || y.stage !== 'construction', 'Y got the freed slot before X housing 3');
    eq(x.h[2].active || x.h[2].done ? 'started' : 'waiting', 'waiting', 'X housing 3 waited');
  });

  // ---------- issues ----------
  function issueGame(templates, jobs, slots, at, riskSeed) {
    const s = E.createGame(testCfg(jobs, { issues: { at: at || 0.5, templates: templates }, slots: slots }), riskSeed ? { seeds: { risk: riskSeed } } : undefined);
    E.startWeek(s, T0);
    return s;
  }
  // Finds a risk seed whose single Risky roll gives the wanted outcome, probing on a copy so the returned game is untouched.
  function riskyIssue(templates, jobs, slots, at, wantSuccess) {
    for (let rs = 1; rs < 200; rs++) {
      const s = issueGame(templates, jobs, slots, at, rs);
      for (let t = T0; t <= T0 + W(s) && !s.issue; t += D(s) / 20) E.syncClock(s, t);
      assert(s.issue, 'issue raised');
      if (E.resolveIssue(clone(s), 1, T0).outcome.success === wantSuccess) return s;
    }
    throw new Error('no risk seed found');
  }

  test('issue freezes the whole board during background catch-up at the exact instant', function () {
    const s = issueGame(['ce-survey-gap'], [jd({ id: 'Job-1', work: { ce: 4 } }), jd({ id: 'Job-2', work: { ce: 0.5, design: 4 } })]);
    s.schedule[1] = [{ atMs: 0.7 * W(s), jobs: [jd({ id: 'Job-LATE' })] }];
    E.syncClock(s, T0 + 100 * W(s)); // tab hidden for a long time
    assert(s.issue, 'issue raised');
    eq(s.simMs, 0.5 * W(s), 'stopped at Wednesday midday');
    eq(E.clockView(s).day.indexOf('Wednesday'), 0);
    eq(s.phase, 'running', 'not Friday');
    eq(s.jobs.length, 2, 'no later arrival processed');
    const snap = JSON.stringify(s.jobs);
    E.syncClock(s, T0 + 200 * W(s));
    eq(JSON.stringify(s.jobs), snap, 'frozen behind the overlay');
    eq(E.endWeek(s).ok, false, 'no settlement behind the overlay');
    E.resolveIssue(s, 0, T0 + 300 * W(s));
    E.syncClock(s, T0 + 300 * W(s) + 0.1 * W(s));
    near(s.simMs, 0.6 * W(s), 'resumed from the issue timestamp; waiting time discarded', 1e-3);
  });

  test('issue option A applies exactly once (added work)', function () {
    const s = issueGame(['ce-survey-gap'], [jd({ id: 'Job-1', work: { ce: 3.5 } })], null, 0.2);
    E.syncClock(s, T0 + W(s));
    const j = E.jobById(s, 'Job-1');
    eq(s.issue.jobId, 'Job-1');
    eq(s.issue.options.length, 2);
    eq(E.resolveIssue(s, 0, T0 + W(s)).ok, true);
    eq(j.cur.work, 4.5, '+1 day once');
    eq(E.resolveIssue(s, 0, T0 + W(s)).ok, false, 'cannot apply twice');
    eq(j.cur.work, 4.5);
    E.syncClock(s, T0 + W(s) + 3.4 * D(s));
    eq(j.stage, 'ce', 'still in CE before day 4.5');
    E.syncClock(s, T0 + W(s) + 3.55 * D(s));
    eq(j.stage, 'design', 'finished CE at day 4.5');
    E.syncClock(s, T0 + 2 * W(s));
    eq(s.issueLog.length, 1, 'one issue this week');
  });

  test('issue Risky success: CE slot borrowed for 1.5 days, no preemption, then restored', function () {
    const s = riskyIssue([V17['ce-survey-gap']], [jd({ id: 'A', work: { ce: 4 } }), jd({ id: 'B', work: { ce: 4 } }), jd({ id: 'C', work: { ce: 4 } }), jd({ id: 'D' })], null, 0.2, true);
    eq(s.issue.options[1].label, 'Put another CE slot on the review');
    eq(s.issue.options[1].substituted, false);
    eq(E.resolveIssue(s, 1, T0).outcome.success, true);
    eq(E.stageSlots(s, 'ce'), 2, 'one CE slot on the review');
    eq(E.stageJobs(s, 'ce').reduce(function (x, j) { return x + E.activeCount(j); }, 0), 3, 'active work not interrupted');
    E.syncClock(s, T0 + 1.6 * D(s));
    eq(E.stageSlots(s, 'ce'), 3, 'slot returned after 1.5 days');
    ['A', 'B', 'C'].forEach(function (id) { eq(E.jobById(s, id).cur.work, 4, id + ' no added work'); });
  });

  test('issue options that cannot apply are substituted', function () {
    const s = issueGame([V17['ce-survey-gap']], [jd({ id: 'A', work: { ce: 4 } })], { ce: 1 }, 0.2);
    E.syncClock(s, T0 + W(s));
    eq(s.issue.options[1].substituted, true);
    eq(s.issue.options[1].label, 'Escalate to the hub planner');
    const c = issueGame(['cons-crew-no-show'], [jd({ id: 'A', work: { construction: 4 } })], null, 0.2);
    E.syncClock(c, T0 + W(c));
    eq(c.issue.options[1].substituted, true, 'no other Construction Job to divert from');
  });

  test('permit issue Risky failure re-enters Design and must pass Permitting again', function () {
    const s = riskyIssue(['permit-drawings'], [jd({ id: 'P', permit: true, work: { design: 1, permit: 2 } }), jd({ id: 'Q', work: { design: 3 } })], null, 0.2, false);
    const seen = [];
    const p = E.jobById(s, 'P');
    eq(p.stage, 'permit');
    eq(E.resolveIssue(s, 1, T0).outcome.success, false);
    eq(p.stage, 'design'); eq(p.cur.work, 1, 'Issues v2: the redo is 35% of its Design work (1 workday), at least 1 workday (Step 3)');
    eq([p.backFrom, p.backTo, p.backVisit].join(), 'permit,design,design', 'where it went from and to (Build 18)');
    eq(p.sentBack, 1, 'the Job carries the "sent back" mark (Build 17)'); eq(E.jobById(s, 'Q').sentBack, undefined, 'other Jobs do not');
    eq(p.work.permit, 2, 'permit restarts at 100%');
    let t = T0;
    while (s.phase === 'running') { t += D(s) / 20; E.syncClock(s, t); if (seen[seen.length - 1] !== p.stage) seen.push(p.stage); }
    eq(seen.slice(0, 3).join('>'), 'design>permit>construction', 'Permitting not skipped');
  });

  test('sign-off bonus pays once per Job per milestone, even when Permitting rework sends the Job back through Design', function () {
    let s = null;
    for (let rs = 1; rs < 200 && !s; rs++) {
      const g = issueGame(['permit-drawings'], [jd({ id: 'P', housings: 2, passings: 200, permit: true, work: { permit: 2 } }), jd({ id: 'Q', work: { design: 3 } })], null, 0.2, rs);
      g.equipped = [{ familyId: 'design-milestoneCredit', rarity: 'S' }];
      for (let t = T0; t <= T0 + W(g) && !g.issue; t += D(g) / 20) E.syncClock(g, t);
      assert(g.issue, 'issue raised');
      if (E.resolveIssue(clone(g), 1, T0).outcome.success === false) s = g;
    }
    assert(s, 'a risk seed with a failed Risky roll');
    const p = E.jobById(s, 'P');
    eq(p.signOffs.length, 1, 'Design Approval Bonus recorded the first time Design finished');
    eq(E.resolveIssue(s, 1, T0).outcome.success, false);
    eq(p.stage, 'design', 'sent back to Design');
    eq(p.extra.construction, 2.5, 'and its +2.5 days of later Construction work a housing (step 6b)'); p.extra.construction = 0; // so it clears this week
    let t = T0;
    while (s.phase === 'running') { t += D(s) / 20; E.syncClock(s, t); }
    eq(p.stage, 'cleared', 'P cleared this week');
    eq(p.signOffs.filter(function (m) { return m.stage === 'design'; }).length, 1, 'Design bonus recorded once');
    const line = E.endWeek(s).settlement.lines.find(function (l) { return l.jobId === 'P'; });
    eq(line.raw, 200, 'raw passings unchanged'); eq(line.bonus, 100, 'one +100 (S) Design Approval Bonus in bonus passings');
  });

  test('Crew no-show (Build 18): a Risky win costs nothing and pays M; a loss is +4 days on every housing here and +2 on the other Construction Job', function () {
    const jobs = [jd({ id: 'A', work: { construction: 3 } }), jd({ id: 'B', work: { construction: 3 } })];
    const s = riskyIssue(['cons-crew-no-show'], jobs, null, 0.3, true);
    let iss = s.issue, other = E.jobById(s, iss.otherJobId), mine = E.jobById(s, iss.jobId);
    assert(other && other !== mine, 'the other Job is another active Construction Job');
    eq(iss.options[1].label, 'Divert a crew from another Construction Job'); eq(iss.options[1].chance, 0.45);
    eq(iss.options[1].success.consequences.join(' '), 'Pays 60 bonus passings.', 'win: nothing, plus M');
    eq(E.resolveIssue(s, 1, T0).outcome.success, true);
    eq(mine.h[0].work, 3, 'win: this Job not delayed'); eq(other.h[0].work, 3, 'nor the other');
    const l = riskyIssue(['cons-crew-no-show'], jobs, null, 0.3, false);
    iss = l.issue; other = E.jobById(l, iss.otherJobId); mine = E.jobById(l, iss.jobId);
    assert(/^\+4 workdays of Construction work on every unfinished housing\. \+2 workdays on [\w-]+, another active Construction Job\.$/.test(iss.options[1].failure.consequences.join(' ')), iss.options[1].failure.consequences.join(' '));
    eq(E.resolveIssue(l, 1, T0).outcome.success, false);
    eq(mine.h[0].work, 7, 'loss: +4 days here'); eq(other.h[0].work, 5, 'and +2 days on the other Job');
  });

  test('issues: chance 0 means none; never more than one decision per week', function () {
    const none = AP.playMonth(E, Object.assign(clone(PM.config), { issues: Object.assign(clone(PM.config.issues), { chance: 0 }) }), { seed: 3, strategy: 'passive' });
    eq(none.state.issueLog.length, 0);
    const always = AP.playMonth(E, Object.assign(clone(PM.config), { issues: Object.assign(clone(PM.config.issues), { chance: 1 }) }), { seed: 3, strategy: 'passive' });
    [1, 2, 3, 4].forEach(function (w) { assert(always.state.issueLog.filter(function (i) { return i.week === w; }).length <= 1, 'week ' + w); });
    assert(always.state.issueLog.length >= 1, 'at least one issue when chance is 1');
  });

  // ---------- settlement and scoring ----------
  test('settling twice cannot double-count a Job', function () {
    const s = E.createGame(threeJobCfg());
    const t = runWeek(s, T0);
    eq(E.endWeek(s).ok, true);
    const totals = clone(s.totals);
    eq(E.endWeek(s).ok, false, 'second settle rejected');
    eq(JSON.stringify(s.totals), JSON.stringify(totals));
    pickAny(s);
    runWeek(s, t);
    eq(E.endWeek(s).settlement.lines.length, 0, 'week-1 Jobs do not score again');
    eq(s.totals.rawPassings, 300);
  });

  test('a drafted card cannot change an already-settled score (no retroactive bonuses)', function () {
    const s = E.createGame(threeJobCfg());
    runWeek(s, T0);
    eq(E.endWeek(s).settlement.bonusPassings, 0);
    s.draft.offered = [{ familyId: 'strong-finish', rarity: null }, { familyId: 'same-hub-same-night', rarity: null }, { familyId: 'ce-speed', rarity: 'S' }];
    eq(E.pickCard(s, 0).ok, true);
    eq(s.settlements[0].bonusPassings, 0); eq(s.totals.bonusPassings, 0); eq(s.bonusBank, 0); eq(s.totals.rawPassings, 300);
    assert(Object.isFrozen(s.settlements[0]), 'settlement frozen');
    eq(E.endWeek(s).ok, false);
  });

  test('scoring fixture: three 100-passing Jobs, one same-hub pair, both Fiscal Close cards -> 300 raw + 160 bonus passings', function () {
    const cards = ['same-hub-same-night', 'strong-finish'].map(function (id) { return PM.config.cardFamilies.find(function (c) { return c.id === id; }); });
    eq(cards[0].effects[0].share, 0.5); eq(cards[1].effects[0].share, 0.2); eq(cards[1].effects[0].minJobs, 3);
    const jobs = [
      { id: 'Job-A', name: 'A', hub: 'Hub One', passings: 100, clearedAtMs: 10 },
      { id: 'Job-B', name: 'B', hub: 'Hub Two', passings: 100, clearedAtMs: 10 },
      { id: 'Job-C', name: 'C', hub: 'Hub One', passings: 100, clearedAtMs: 20 }
    ];
    const r = S.scoreWeek(jobs, cards);
    eq(r.rawPassings, 300, 'raw passings never change'); eq(r.bonusPassings, 160, '50% of the pair (100) + 20% of the week (60)');
    eq(r.lines.map(function (l) { return l.raw; }).join(), '100,100,100', 'each line keeps its raw passings');
    eq(r.lines.map(function (l) { return l.bonus; }).join(), '50,0,50', 'pair Jobs A and C share the pair bonus');
    eq(r.weeklyBonuses[0].amount, 60);
    eq(S.scoreWeek(jobs, [cards[0]]).bonusPassings, 100, 'Same Hub, Same Night only: 50% of 200');
    eq(S.scoreWeek(jobs, [cards[1]]).bonusPassings, 60, 'Strong Finish only: 20% of 300');
    const two = S.scoreWeek(jobs.slice(0, 2), [cards[1]]);
    eq(two.bonusPassings, 0); eq(two.rawPassings, 200); eq(two.weeklyBonuses[0].applied, false, 'shows not applied');
    eq(S.scoreWeek(jobs, []).bonusPassings, 0, 'no cards, no bonus');
  });

  test('scoring: pair tie-breaker is stable and rounding happens once', function () {
    const pair = PM.config.cardFamilies.find(function (c) { return c.id === 'same-hub-same-night'; });
    const jobs = [
      { id: 'Job-3', name: '3', hub: 'H', passings: 33, clearedAtMs: 5 },
      { id: 'Job-1', name: '1', hub: 'H', passings: 11, clearedAtMs: 5 },
      { id: 'Job-2', name: '2', hub: 'H', passings: 21, clearedAtMs: 1 }
    ];
    const r = S.scoreWeek(jobs, [pair]);
    eq(r.lines.filter(function (l) { return l.bonuses.length; }).map(function (l) { return l.jobId; }).join(), 'Job-2,Job-1');
    eq(r.bonusPassings, Math.round((21 + 11) * 0.5), 'pair bonus rounded once on the pair total (16, not 11 + 6)');
    eq(r.lines.map(function (l) { return l.bonus; }).join(), '11,5,0', 'split: first Job its own rounded share, second the rest');
    eq(r.rawPassings, 65);
    eq(S.scoreWeek(jobs.slice().reverse(), [pair]).bonusPassings, r.bonusPassings);
  });

  test('both scoring bonuses stack end-to-end through settlement', function () {
    const s = E.createGame(threeJobCfg());
    s.equipped = [{ familyId: 'same-hub-same-night', rarity: null }, { familyId: 'strong-finish', rarity: null }];
    runWeek(s, T0);
    const r = E.endWeek(s).settlement;
    eq(r.rawPassings, 300); eq(r.bonusPassings, 160);
    eq(s.totals.rawPassings, 300, 'raw passings unchanged by bonus'); eq(s.totals.bonusPassings, 160); eq(s.bonusBank, 160, 'paid into the bank at settlement');
  });

  // ---------- stage cards ----------
  test('stage cards: speed, kickoff (Mon-Tue only), and rework shield change work as stated', function () {
    const a = E.createGame(testCfg([jd({ id: 'A', work: { ce: 1.5 } })]));
    a.equipped = [{ familyId: 'ce-speed', rarity: 'S' }];
    E.startWeek(a, T0); E.syncClock(a, T0 + 0.99 * D(a));
    eq(a.jobs[0].stage, 'ce');
    E.syncClock(a, T0 + 1.01 * D(a));
    eq(a.jobs[0].stage, 'design', '1.5 days at +50% takes 1 day');

    const b = E.createGame(testCfg([jd({ id: 'B', work: { ce: 5 } })]));
    b.nextWeekCards = [{ familyId: 'ce-kickoff', rarity: 'S' }];
    E.startWeek(b, T0);
    E.syncClock(b, T0 + 2.99 * D(b)); eq(b.jobs[0].stage, 'ce');
    E.syncClock(b, T0 + 3.01 * D(b)); eq(b.jobs[0].stage, 'design', '4 days of work Mon-Tue at 2x, then 1 day at 1x');

    const c = issueGame(['ce-survey-gap'], [jd({ id: 'C', work: { ce: 4 } })], null, 0.2);
    c.equipped = [{ familyId: 'ce-reworkShield', rarity: 'S' }];
    E.syncClock(c, T0 + W(c));
    eq(c.issue.options[0].consequences[0].indexOf('+0.2 workday'), 0, 'consequence shows shielded value');
    E.resolveIssue(c, 0, T0);
    near(c.jobs[0].cur.work, 4.2, '+1 day reduced by 80%');
  });

  test('stage cards: hub streak and queue aging trigger only when qualified', function () {
    const s = E.createGame(testCfg([jd({ id: 'A', hub: 'H1', work: { ce: 1 } }), jd({ id: 'B', hub: 'H1', work: { ce: 1 } }), jd({ id: 'C', hub: 'H2', work: { ce: 1 } })], { slots: { ce: 1 } }));
    s.equipped = [{ familyId: 'ce-hubStreak', rarity: 'S' }, { familyId: 'ce-queueAging', rarity: 'C' }];
    E.startWeek(s, T0);
    E.syncClock(s, T0 + 3 * D(s));
    eq(E.jobById(s, 'A').notes.length, 0, 'first Job: no streak');
    assert(E.jobById(s, 'B').notes.length === 1, 'B follows same hub: streak');
    eq(E.jobById(s, 'C').notes.length, 0, 'C is another hub');
    eq(!!E.jobById(s, 'A').aged.ce, false, 'A never waited');
    eq(E.jobById(s, 'C').aged.ce, true, 'C waited 1+ day');
  });

  test('stage cards: sign-off bonus pays bonus passings at settlement only if the Job clears, never retroactively', function () {
    const s = E.createGame(testCfg([jd({ id: 'M', housings: 2, passings: 100 }), jd({ id: 'N', passings: 50 })]));
    s.equipped = [{ familyId: 'construction-milestoneCredit', rarity: 'S' }];
    runWeek(s, T0);
    const r = E.endWeek(s).settlement;
    eq(r.rawPassings, 150); eq(r.bonusPassings, 100, '+100 (S) for the multi-housing Job only'); eq(s.bonusBank, 100);
    assert(r.lines.find(function (l) { return l.jobId === 'M'; }).bonuses[0].label.indexOf('Build Complete Bonus') === 0, 'bonus shown');
    const late = E.createGame(testCfg([jd({ id: 'L', housings: 2 })]));
    E.startWeek(late, T0); E.syncClock(late, T0 + 0.35 * D(late));
    eq(late.jobs[0].stage, 'activation');
    late.equipped = [{ familyId: 'construction-milestoneCredit', rarity: 'S' }];
    E.syncClock(late, T0 + W(late));
    eq(E.endWeek(late).settlement.bonusPassings, 0, 'no bonus for a milestone completed before the perk');
  });

  // ---------- draft ----------
  test('draft: seeded, three distinct families, excludes equipped permanents, rarity weights respected', function () {
    const a = E.createGame(threeJobCfg(), { seeds: { draft: 42 } });
    const b = E.createGame(threeJobCfg(), { seeds: { draft: 42 } });
    runWeek(a, T0); runWeek(b, T0); E.endWeek(a); E.endWeek(b);
    eq(JSON.stringify(a.draft.offered), JSON.stringify(b.draft.offered), 'same seed, same deal');
    eq(new Set(a.draft.offered.map(function (c) { return c.familyId; })).size, 3, 'distinct families');
    a.equipped = PM.config.cardFamilies.filter(function (f) { return f.kind === 'year'; }).slice(0, 4).map(function (f) { return { familyId: f.id, rarity: f.tiers ? 'C' : null }; });
    const equippedIds = a.equipped.map(function (c) { return c.familyId; });
    const counts = { C: 0, B: 0, A: 0, S: 0 };
    for (let i = 0; i < 3000; i++) {
      E.dealCards(a, 3).forEach(function (c) {
        assert(equippedIds.indexOf(c.familyId) < 0, 'equipped family dealt');
        if (c.rarity) counts[c.rarity]++;
      });
    }
    const n = counts.C + counts.B + counts.A + counts.S;
    near(counts.C / n, 0.55, 'C share', 0.03); near(counts.B / n, 0.30, 'B share', 0.03);
    near(counts.A / n, 0.12, 'A share', 0.02); near(counts.S / n, 0.03, 'S share', 0.01);
  });

  test('draft: perk cap of six with replacement; next-week card lasts one week', function () {
    const s = E.createGame(threeJobCfg());
    runWeek(s, T0); E.endWeek(s);
    s.equipped = ['ce-speed', 'design-speed', 'permit-speed', 'construction-speed', 'ce-smallLane', 'design-smallLane'].map(function (id) { return { familyId: id, rarity: 'C' }; });
    s.draft.offered = [{ familyId: 'activation-speed', rarity: 'A' }, { familyId: 'activation-slots', rarity: 'B' }, { familyId: 'strong-finish', rarity: null }];
    const r = E.pickCard(s, 0);
    eq(r.ok, false); eq(r.needsReplace, true);
    eq(E.pickCard(s, 0, 'design-speed').ok, true);
    eq(s.equipped.length, 6);
    assert(s.equipped.some(function (c) { return c.familyId === 'activation-speed' && c.rarity === 'A'; }), 'replaced with the A variant');
    runWeek(s, T0 + W(s)); E.endWeek(s);
    s.draft.offered = [{ familyId: 'activation-slots', rarity: 'B' }, { familyId: 'ce-slots', rarity: 'C' }, { familyId: 'ce-kickoff', rarity: 'C' }];
    E.pickCard(s, 0);
    const base = PM.config.stages.find(function (x) { return x.id === 'activation'; }).slots;
    eq(E.stageSlots(s, 'activation'), base, 'not active before the week starts');
    E.startWeek(s, T0); eq(E.stageSlots(s, 'activation'), base + 2, '+2 in week 3');
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    s.draft.offered = [{ familyId: 'ce-slots', rarity: 'C' }, { familyId: 'design-slots', rarity: 'C' }, { familyId: 'permit-slots', rarity: 'C' }];
    E.pickCard(s, 0); E.startWeek(s, T0);
    eq(E.stageSlots(s, 'activation'), base, 'expired in week 4');
  });

  // ---------- month ----------
  test('January close: no draft until Continue; recap shows miss and the unfinished Job as a February push', function () {
    const s = E.createGame(testCfg([jd({ id: 'DONE' }), jd({ id: 'LATE', housings: 2, passings: 500, work: { ce: 40 } })], { target: 100000 }));
    let t = T0;
    for (let w = 1; w <= 4; w++) { t = runWeek(s, t); eq(E.endWeek(s).ok, true); if (w < 4) pickAny(s); }
    eq(s.phase, 'recap'); eq(s.draft, null);
    eq(s.recap.met, false); eq(s.recap.rawPassings, 100);
    eq(s.recap.pushes.length, 1); eq(s.recap.pushes[0].jobId, 'LATE');
    eq(s.runComplete, false, 'January close is not the end of the run');
    eq(E.startWeek(s, t).ok, false, 'February needs Continue and a pick first');
  });

  // Seed 19 since Build 17 (cards v2 dealing; seed 18 until then): one seed where the difference shows.
  // Build 18 (issues v2): seed 19 (2067 of 2100 with the new issue odds) moved to seed 35, which meets and misses the
  // same way in 17.1 and Build 18. Over seeds 1-40, good play meets 30 (17.1) / 29 (Build 18), passive 28 / 28.
  test('balance seed 35: good queue play + throughput perks meets the January target with no bonus cards; passive play misses', function () {
    const good = AP.playMonth(E, legacy, { seed: 35, strategy: 'good' }).state;
    good.equipped.concat(good.settlements.reduce(function (a, s) { return a.concat(s.cardsInEffect); }, [])).forEach(function (c) {
      const f = E.family(good, c.familyId);
      assert(f.kind !== 'fiscal' && f.mechanic !== 'milestoneCredit', 'no scoring card used: ' + c.familyId);
    });
    eq(good.recap.bonusPassings, good.recap.payout, 'no card bonus: the only bonus is the month-end payout');
    eq(good.recap.met, true, 'good play meets target (' + good.recap.rawPassings + ' vs ' + good.recap.target + ')');
    const passive = AP.playMonth(E, legacy, { seed: 35, strategy: 'passive' }).state;
    eq(passive.recap.met, false, 'passive play misses (' + passive.recap.rawPassings + ')');
  });

  test('default January is playable end to end and totals reconcile', function () {
    const s = AP.playMonth(E, PM.config, { strategy: 'passive' }).state;
    eq(s.phase, 'recap');
    eq(s.recap.rawPassings, s.settlements.reduce(function (a, x) { return a + x.rawPassings; }, 0));
    eq(s.recap.bonusPassings, s.settlements.reduce(function (a, x) { return a + x.bonusPassings; }, 0) + s.recap.payout);
    eq(s.bonusBank, s.recap.bonusPassings); eq(s.recap.bankAfter, s.bonusBank);
    const settledIds = s.settlements.reduce(function (a, x) { return a.concat(x.lines.map(function (l) { return l.jobId; })); }, []);
    eq(new Set(settledIds).size, settledIds.length, 'no Job settled twice');
  });

  // ---------- opening draft ----------
  test('opening draft: three distinct permanent C/B stage perks from three milestones, seeded', function () {
    const od = PM.config.openingDraft;
    for (let seed = 1; seed <= 200; seed++) {
      const s = E.newRun(PM.config, { seed: seed });
      eq(s.phase, 'opening', 'seed ' + seed);
      const offers = s.opening.offered;
      eq(offers.length, 3);
      const fams = offers.map(function (c) { return E.family(s, c.familyId); });
      eq(new Set(fams.map(function (f) { return f.id; })).size, 3, 'distinct families');
      eq(new Set(fams.map(function (f) { return f.stage; })).size, 3, 'three milestones');
      fams.forEach(function (f, i) {
        eq(f.kind, 'year', 'no Fiscal Close cards or one-shots'); assert(f.opening, 'an Opening card');
        // 17.0 step 6: the Opening flag above says it (a list of mechanics here broke with each milestone's new Opening cards).
        assert(offers[i].rarity === 'C' || offers[i].rarity === 'B', 'C or B only, got ' + offers[i].rarity);
      });
    }
    eq(JSON.stringify(E.newRun(PM.config, { seed: 9 }).opening), JSON.stringify(E.newRun(PM.config, { seed: 9 }).opening), 'same seed, same choices');
    assert(JSON.stringify(E.newRun(PM.config, { seed: 9 }).opening) !== JSON.stringify(E.newRun(PM.config, { seed: 9, seeds: { opening: 77 } }).opening), 'opening seed matters');
  });

  test('opening draft uses its own stream: arrivals, issues, and Friday draws are unchanged', function () {
    const plain = E.createGame(PM.config, { seed: 12 });
    const run = E.newRun(PM.config, { seed: 12 });
    eq(JSON.stringify(run.schedule), JSON.stringify(plain.schedule), 'arrival schedule');
    eq(run.rng.arrivals, plain.rng.arrivals); eq(run.rng.issues, plain.rng.issues); eq(run.rng.draft, plain.rng.draft);
    E.pickOpening(run, 0);
    plain.equipped = clone(run.equipped); // same equipped set and draft memory, so only the stream could differ
    plain.lastDraft = clone(run.lastDraft);
    E.startWeek(run, T0); E.startWeek(plain, T0);
    eq(JSON.stringify(run.issuePlan), JSON.stringify(plain.issuePlan), 'issue plan');
    eq(JSON.stringify(E.dealCards(run, 3)), JSON.stringify(E.dealCards(plain, 3)), 'Friday draws aligned');
  });

  test('opening draft: nothing advances during the pick; pick equips without starting the clock', function () {
    const s = E.newRun(PM.config);
    const before = JSON.stringify(s.jobs);
    eq(E.startWeek(s, T0).ok, false, 'Start Week blocked during the pick');
    E.syncClock(s, T0 + 10 * W(s));
    eq(s.simMs, 0); eq(JSON.stringify(s.jobs), before, 'board frozen');
    const chosen = s.opening.offered[1];
    eq(E.pickOpening(s, 1).ok, true);
    eq(s.equipped.length, 1); eq(s.equipped[0].familyId, chosen.familyId); eq(s.equipped[0].rarity, chosen.rarity);
    eq(s.phase, 'ready'); eq(s.simMs, 0, 'clock not started');
    E.syncClock(s, T0 + 20 * W(s));
    eq(s.simMs, 0, 'still waiting for Start Week 1');
    eq(E.pickOpening(s, 0).ok, false, 'cannot pick twice');
    eq(E.dealOpeningDraft(s).ok, false, 'cannot deal again');
    eq(E.startWeek(s, T0).ok, true);
  });

  // ---------- January -> February handoff (seed 5: January misses, natural perk replacement; seed 4 until Build 17's dealing) ----------
  function firstPermanent(s) {
    const i = s.draft.offered.findIndex(function (c) { return E.family(s, c.familyId).kind === 'year'; });
    return i < 0 ? 0 : i;
  }
  function playWeekScripted(s, t) {
    E.startWeek(s, t);
    while (s.phase === 'running') { t += D(s) / 4; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
    eq(E.endWeek(s).ok, true);
    return t;
  }
  // Opening card 0, issue option A, first permanent card each Friday. Stops at the January recap.
  function playJanuaryMiss(seed) {
    const s = E.newRun(legacy, { seed: seed || 5 });
    E.pickOpening(s, 0);
    let t = T0;
    for (let w = 1; w <= 4; w++) {
      t = playWeekScripted(s, t);
      if (s.phase === 'draft') eq(E.pickCard(s, firstPermanent(s), s.equipped[0].familyId).ok, true);
    }
    eq(s.phase, 'recap');
    return { s: s, t: t };
  }
  function liveSnapshot(s) {
    return JSON.stringify(s.jobs.filter(function (j) { return j.stage !== 'cleared'; })
      .map(function (j) { return [j.id, j.stage, j.seq, j.cur, j.h, j.extra, j.passings]; }));
  }

  test('handoff: missed January is recorded once; February resets counters and adds raw shortfall to catch-up', function () {
    const g = playJanuaryMiss(); const s = g.s;
    eq(s.monthResults.length, 1);
    const jan = s.monthResults[0];
    eq(jan.month, 'January'); eq(jan.target, legacy.months[0].target); eq(jan.met, false, 'January missed (' + jan.rawPassings + ')'); eq(jan.payout, 0, 'no payout on a miss');
    assert(Object.isFrozen(jan), 'January result frozen');
    const janJson = JSON.stringify(jan);
    eq(E.continueToNextMonth(s).ok, true);
    eq(s.draft.rollover, true);
    eq(E.continueToNextMonth(s).ok, false, 'continue only once');
    const r = E.pickCard(s, s.draft.offered.findIndex(function (c) { return E.family(s, c.familyId).kind === 'week'; }) >= 0
      ? s.draft.offered.findIndex(function (c) { return E.family(s, c.familyId).kind === 'week'; }) : firstPermanent(s), s.equipped[0].familyId);
    eq(r.ok, true);
    eq(s.phase, 'ready'); eq(s.week, 5);
    const m = E.monthView(s);
    eq(m.name, 'February'); eq(m.weekOfMonth, 1);
    eq(m.target, legacy.months[1].target, 'base goal stays fixed');
    eq(m.catchUpTarget, m.target + jan.carryOut, 'raw catch-up includes prior gap');
    assert(m.target > jan.target, 'February target is higher');
    eq(s.totals.rawPassings, 0); eq(s.totals.bonusPassings, 0);
    let t = g.t;
    for (let w = 1; w <= 4; w++) {
      t = playWeekScripted(s, t);
      if (s.phase === 'draft') E.pickCard(s, 0, s.equipped[0].familyId);
    }
    eq(s.phase, 'recap'); eq(s.runComplete, false, 'February is not the last month'); eq(s.draft, null, 'no draft until Continue');
    eq(E.continueToNextMonth(s).ok, true, 'March is playable');
    eq(s.draft.rollover, true);
    eq(s.monthResults.length, 2);
    eq(JSON.stringify(s.monthResults[0]), janJson, 'January never revised');
    const feb = s.monthResults[1];
    eq(feb.month, 'February');
    const febSettled = s.settlements.filter(function (x) { return x.week >= 5; });
    eq(feb.bonusPassings, febSettled.reduce(function (a, x) { return a + x.bonusPassings; }, 0) + feb.payout, 'February counts only February weeks');
    eq(s.runTotals.bonusPassings, jan.bonusPassings + feb.bonusPassings); eq(s.runTotals.rawPassings, jan.rawPassings + feb.rawPassings);
    const ids = s.settlements.reduce(function (a, x) { return a.concat(x.lines.map(function (l) { return l.jobId; })); }, []);
    eq(new Set(ids).size, ids.length, 'no Job settled twice across months');
  });

  test('handoff: unfinished Jobs carry over exactly (stage, queue order, active work, housing progress)', function () {
    // The first seed from 4 up whose January ends with a Job partially activated (Build 14 draws each week's issue a week
    // ahead, so seed 4 no longer has one; the check itself is unchanged).
    const half = function (s) { return s.jobs.filter(function (j) { return j.stage === 'activation' && E.jobView(s, j).done > 0 && E.jobView(s, j).done < j.housings; }); };
    let g = null;
    for (let seed = 4; seed < 40 && !g; seed++) { const x = playJanuaryMiss(seed); if (half(x.s).length) g = x; }
    const s = g.s;
    const snap = liveSnapshot(s);
    const orders = JSON.stringify(s.config.stages.map(function (st) { return E.queueOrder(s, st.id).map(function (j) { return j.id; }); }));
    const count = s.jobs.length;
    // A Job partially activated at January close (since Build 14 the issue plan is drawn a week ahead, so which Job it is
    // changed; the first one in ID order).
    const p = half(s).sort(function (a, b) { return a.id < b.id ? -1 : 1; })[0];
    assert(p, 'a Job is partially activated at January close');
    const PID = p.id;
    const doneBefore = E.jobView(s, p).done;
    assert(s.recap.pushes.some(function (x) { return x.jobId === PID && x.readiness === 'Nearly ready'; }), 'recap marks it nearly ready');
    E.continueToNextMonth(s);
    E.pickCard(s, firstPermanent(s), s.equipped[0].familyId);
    eq(liveSnapshot(s), snap, 'identical live board after the rollover pick');
    eq(JSON.stringify(s.config.stages.map(function (st) { return E.queueOrder(s, st.id).map(function (j) { return j.id; }); })), orders, 'queue order kept');
    eq(s.jobs.length, count, 'no starter batch regenerated');
    eq(s.phase, 'ready');
    let t = g.t;
    E.startWeek(s, t);
    while (s.phase === 'running') { t += D(s) / 4; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
    s.jobs.filter(function (j) { return j.arrivedWeek >= 5; }).forEach(function (j) {
      assert(j.arrivedAbs >= 4 * W(s), j.id + ' arrived in February');
      assert(j.id.startsWith('Job-') && Number(j.id.slice('Job-'.length)) > 25000 && s.jobs.filter(function (x) { return x.id === j.id; }).length === 1, 'unique ID ' + j.id);
    });
    assert(s.jobs.some(function (j) { return j.arrivedWeek === 5; }), 'February intake arrives');
    const allIds = s.jobs.map(function (j) { return j.id; });
    eq(new Set(allIds).size, allIds.length, 'IDs unique across both months');
    const housingsAtClose = JSON.parse(snap).find(function (x) { return x[0] === PID; })[4];
    eq(housingsAtClose.filter(function (h) { return h.done; }).length, doneBefore, 'exact housing progress carried');
    E.endWeek(s);
    for (let w = 6; w <= 8 && p.stage !== 'cleared'; w++) {
      E.pickCard(s, 0, s.equipped[0].familyId);
      t = playWeekScripted(s, t);
    }
    assert(p.clearedWeek >= 5 && p.clearedWeek <= 8, PID + ' clears in February (week ' + p.clearedWeek + ')');
    const scoredIn = s.settlements.filter(function (x) { return x.lines.some(function (l) { return l.jobId === PID; }); }).map(function (x) { return x.week; });
    eq(scoredIn.join(), String(p.clearedWeek), 'scored exactly once, in February');
    eq(s.monthResults[0].pushes.some(function (x) { return x.jobId === PID; }), true, 'January record still lists it as pushed');
  });

  test('handoff: a January Week 4 one-shot applies in February Week 1 only', function () {
    const g = playJanuaryMiss(); const s = g.s;
    E.continueToNextMonth(s);
    s.draft.offered[0] = { familyId: 'activation-slots', rarity: 'B' };
    eq(E.pickCard(s, 0).ok, true, 'next-week card needs no permanent slot even with 4 equipped');
    eq(s.equipped.length, 4);
    const base = s.config.stages.find(function (x) { return x.id === 'activation'; }).slots;
    eq(E.stageSlots(s, 'activation'), base, 'not before February Week 1 starts');
    let t = g.t;
    E.startWeek(s, t);
    eq(E.stageSlots(s, 'activation'), base + 2, 'active in February Week 1');
    while (s.phase === 'running') { t += D(s) / 4; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
    E.endWeek(s);
    E.pickCard(s, firstPermanent(s), s.equipped[0].familyId);
    E.startWeek(s, t);
    eq(E.stageSlots(s, 'activation') - base, E.perk(s, 'slots', 'activation'), 'expired after February Week 1');
    assert(s.activeWeekCards.every(function (c) { return c.familyId !== 'activation-slots'; }), 'not carried to Week 2');
  });

  test('natural play fills six slots and then requires replacement', function () {
    const {s, t: time} = playJanuaryMiss();
    E.continueToNextMonth(s);
    let t = time;
    for (let count = 5; count <= 6; count++) {
      eq(E.pickCard(s, firstPermanent(s)).ok, true); eq(s.equipped.length, count);
      t = playWeekScripted(s, t);
    }
    const i = firstPermanent(s);
    eq(E.pickCard(s, i).needsReplace, true);
    eq(E.pickCard(s, i, s.equipped[0].familyId).ok, true); eq(s.equipped.length, 6);
  });

  // ---------- full year ----------
  test('config: 12 four-week months, targets rise to July then taper through December', function () {
    eq(PM.config.months.length, 12); eq(PM.config.weeksPerMonth, 4);
    eq(PM.config.months[0].target, 3100); eq(PM.config.months[6].target, 5600); eq(PM.config.months[11].target, 3650);
    eq(PM.config.months[11].name, 'December');
    for (let i = 1; i < 12; i++) assert(i <= 6 ? PM.config.months[i].target > PM.config.months[i - 1].target : PM.config.months[i].target < PM.config.months[i - 1].target, PM.config.months[i].name + ' seasonal direction');
  });

  // Seed 4 scripted year: opening card 0, issue option A, first permanent card each Friday (replacing the oldest perk).
  // hooks.atClose(s) runs at each month recap; hooks.atRollover(s) runs once the rollover draft is dealt.
  function playYearScripted(hooks) {
    hooks = hooks || {};
    const s = E.newRun(legacy, { seed: 4 });
    const phases = [s.phase];
    E.pickOpening(s, 0);
    let t = T0;
    for (let w = 1; w <= E.totalWeeks(s); w++) {
      eq(E.startWeek(s, t).ok, true, 'start week ' + w);
      if (hooks.atStart) hooks.atStart(s);
      while (s.phase === 'running') { t += D(s) / 4; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
      eq(E.endWeek(s).ok, true, 'end week ' + w);
      phases.push(s.phase);
      if (s.phase === 'recap') {
        if (hooks.atClose) hooks.atClose(s);
        if (s.runComplete) break;
        eq(E.continueToNextMonth(s).ok, true);
        if (hooks.atRollover) hooks.atRollover(s);
      }
      if (s.phase === 'draft') eq(E.pickCard(s, firstPermanent(s), s.equipped[0].familyId).ok, true);
    }
    return { s: s, t: t, phases: phases };
  }
  let yearCache = null;
  function scriptedYear() {
    if (!yearCache) {
      const closes = [];
      yearCache = playYearScripted({ atClose: function (s) { closes.push(JSON.stringify(s.monthResults)); } });
      yearCache.closes = closes;
    }
    return yearCache;
  }

  test('full year: 48 weeks, 12 recorded months, one opening draft, December settles once with no final draft', function () {
    const y = scriptedYear(); const s = y.s;
    eq(s.week, 48); eq(s.settlements.length, 48, 'every week settled once');
    eq(s.monthResults.length, 12);
    s.monthResults.forEach(function (r, i) { eq(r.month, legacy.months[i].name); eq(r.target, legacy.months[i].target); assert(Object.isFrozen(r)); });
    eq(y.phases.filter(function (p) { return p === 'opening'; }).length, 1, 'opening draft only before January');
    eq(y.phases.filter(function (p) { return p === 'recap'; }).length, 12, 'one recap per month');
    eq(s.phase, 'recap'); eq(s.runComplete, true); eq(s.draft, null, 'no draft after December');
    eq(E.continueToNextMonth(s).ok, false, 'no month after December');
    eq(E.endWeek(s).ok, false, 'December cannot settle twice');
    eq(E.startWeek(s, y.t).ok, false);
    eq(E.dealOpeningDraft(s).ok, false, 'no repeat opening draft');
    eq(s.runTotals.bonusPassings, s.monthResults.reduce(function (a, r) { return a + r.bonusPassings; }, 0));
    eq(s.bonusBank, s.runTotals.bonusPassings, 'Year 1: the bank holds exactly the year\'s bonus');
    eq(s.runTotals.rawPassings, s.monthResults.reduce(function (a, r) { return a + r.rawPassings; }, 0));
    const ids = s.settlements.reduce(function (a, x) { return a.concat(x.lines.map(function (l) { return l.jobId; })); }, []);
    eq(new Set(ids).size, ids.length, 'no Job scored twice in the year');
    const all = s.jobs.map(function (j) { return j.id; });
    eq(new Set(all).size, all.length, 'IDs unique across the year');
    for (let w = 1; w <= 48; w++) assert(s.jobs.some(function (j) { return j.arrivedWeek === w && j.arrivedAbs > 0; }) || w === 1, 'intake in week ' + w);
  });

  test('quarterly budget: every quarter close pays 3% of the quarter\'s raw passings, met or not', function () {
    const s = scriptedYear().s;
    eq(PM.config.tree.quarterBudget, 0.03);
    const closes = s.monthResults.filter(function (r) { return r.quarter; });
    eq(closes.map(function (r) { return r.month + ' Q' + r.quarter.quarter; }).join(', '), 'March Q1, June Q2, September Q3, December Q4');
    closes.forEach(function (r, q) {
      const raw = s.settlements.filter(function (x) { return x.week > q * 12 && x.week <= (q + 1) * 12; }).reduce(function (a, x) { return a + x.rawPassings; }, 0);
      eq(r.quarter.rawPassings, raw, 'Q' + (q + 1) + ': the raw passings of its 12 weeks');
      eq(r.quarter.budget, Math.round(raw * 0.03), 'Q' + (q + 1) + ': 3% of them, rounded');
      assert(r.quarter.budget > 0);
    });
    assert(closes.some(function (r) { return !r.met; }) || s.monthResults.some(function (r) { return !r.met; }), 'the scripted year has a missed month');
    // A missed quarter-close month still pays it; rules without a budget (a save from before it) pay none.
    const t = E.createGame(Object.assign({}, PM.config, { tree: Object.assign({}, PM.config.tree, { quarterBudget: 0 }) }), 4);
    eq(t.config.tree.quarterBudget, 0);
    const y = AP.playRun(E, t.config, { seed: 4, strategy: 'passive' }).state;
    eq(y.monthResults.filter(function (r) { return r.quarter; }).length, 0, 'no quarterly budget when the rules have none');
    const p = AP.playRun(E, PM.config, { seed: 4, strategy: 'passive' }).state;
    const missedClose = p.monthResults.find(function (r) { return r.quarter && !r.met; });
    assert(missedClose && missedClose.quarter.budget > 0, 'a missed month at a quarter close (June, seed 4 passive) still pays its budget');
    eq(p.bonusBank - y.bonusBank, p.monthResults.reduce(function (a, r) { return a + (r.quarter ? r.quarter.budget : 0); }, 0), 'the budgets are the only bonus difference');
  });

  test('full year: a missed month continues; each month records its own deliveries and base goal', function () {
    const s = scriptedYear().s;
    const missed = s.monthResults.findIndex(function (r, i) { return !r.met && i < 11; });
    assert(missed >= 0, 'some month missed');
    eq(s.monthResults[missed + 1].target, legacy.months[missed + 1].target, 'base goal unchanged by the miss');
    s.monthResults.forEach(function (r, i) {
      const weeks = s.settlements.filter(function (x) { return Math.floor((x.week - 1) / 4) === i; });
      eq(weeks.length, 4);
      eq(r.bonusPassings, weeks.reduce(function (a, x) { return a + x.bonusPassings; }, 0) + r.payout + (r.quarter ? r.quarter.budget : 0), r.month + ' bonus is its own weeks plus its payout (and the quarterly budget)');
      eq(!!r.quarter, (i + 1) % 3 === 0, r.month + ': a quarterly budget only at a quarter close');
      eq(r.payout, Math.max(0, r.rawPassings - r.target), r.month + ' payout is raw over the base goal'); eq(r.met, r.rawPassings >= r.target, r.month + ' met on raw');
      eq(r.rawPassings, weeks.reduce(function (a, x) { return a + x.rawPassings; }, 0), r.month + ' raw is its own weeks only');
    });
  });

  test('full year: a Job pushed across several months scores once, in the month it clears; earlier results never change', function () {
    const y = scriptedYear(); const s = y.s;
    const multi = s.jobs.filter(function (j) {
      return j.stage === 'cleared' && s.monthResults.filter(function (r) { return r.pushes.some(function (p) { return p.jobId === j.id; }); }).length >= 2;
    });
    assert(multi.length > 0, 'at least one Job pushed across 2+ month closes and later cleared');
    multi.forEach(function (j) {
      const scored = s.settlements.filter(function (x) { return x.lines.some(function (l) { return l.jobId === j.id; }); });
      eq(scored.length, 1, j.id + ' scored once');
      eq(scored[0].week, j.clearedWeek, j.id + ' scored in its clear week');
      const clearMonth = Math.floor((j.clearedWeek - 1) / 4);
      s.monthResults.slice(0, clearMonth).forEach(function (r) {
        assert(!s.settlements.some(function (x) { return Math.floor((x.week - 1) / 4) === r.monthIndex && x.lines.some(function (l) { return l.jobId === j.id; }); }), 'not in ' + r.month);
      });
    });
    y.closes.forEach(function (snap, i) {
      eq(JSON.stringify(s.monthResults.slice(0, i + 1)), snap, 'results through ' + PM.config.months[i].name + ' unchanged at year end');
    });
  });

  test('full year: a one-shot drafted at May close applies in June Week 1 only, then expires', function () {
    const base = PM.config.stages.find(function (x) { return x.id === 'construction'; }).slots;
    const seen = [];
    playYearScripted({
      atRollover: function (s) {
        if (E.monthView(s).name !== 'May') return;
        s.draft.offered[0] = { familyId: 'construction-slots', rarity: 'A' };
        eq(E.pickCard(s, 0).ok, true, 'one-shot taken without using a permanent slot');
      },
      atStart: function (s) {
        if (s.week >= 20 && s.week <= 23) seen.push([s.week, E.stageSlots(s, 'construction') - base, s.activeWeekCards.map(function (c) { return c.familyId; }).join()]);
      }
    });
    eq(JSON.stringify(seen), JSON.stringify([[20, 0, ''], [21, 3, 'construction-slots'], [22, 0, ''], [23, 0, '']]),
      '+3 Construction slots in June Week 1 (week 21) only');
  });

  test('balance diagnostics are read-only: same results, issues, cards, and random-stream positions with sampling on or off', function () {
    [['good', 12], ['mixed-queue', 3], ['passive', 3]].forEach(function (p) {
      const plain = AP.playMonth(E, PM.config, { seed: 7, strategy: p[0], months: p[1] });
      const diag = AP.playMonth(E, PM.config, { seed: 7, strategy: p[0], months: p[1], diagnostics: true });
      assert(!plain.diagnostics && diag.diagnostics && diag.diagnostics.stages.construction.samples > 0, p[0] + ': diagnostics collected only when asked');
      const view = function (r) { return JSON.stringify([r.state.settlements, r.state.monthResults, r.state.issueLog, r.state.equipped, r.state.rng, r.log]); };
      eq(view(diag), view(plain), p[0] + ': identical run');
    });
  });

  // ---------- Safe / Risky issues ----------
  // A rough static cost of an effect list (Issues v2 kinds; a send-back as a day's redo plus Permitting again).
  // A rough cost in workdays, for the data checks (Build 18: every effect kind, on a milestone with 3 active Jobs of 2
  // housings each; a send-back's redo and new permit about 2.5 days; a passings cut 5).
  function delayCost(effects) {
    const JOBS = 3;
    return effects.reduce(function (c, e) {
      const d = e.days === 'week' ? 2.5 : e.days;
      if (e.type === 'delay') return c + d;
      if (e.type === 'later') return c + d * (e.perHousing ? 2 : 1);
      if (e.type === 'everyHousing') return c + d * 2;
      if (e.type === 'every') return c + d * JOBS * (e.carry === 'everyHousing' ? 2 : 1);
      if (e.type === 'slot') return c + d * 0.5 * Math.abs(e.add);
      if (e.type === 'slow') return c + d * e.pct / 100 * JOBS;
      if (e.type === 'stop') return c + d * JOBS;
      if (e.type === 'passings') return c + 5;
      if (e.type === 'sendBack') return c + 2.5;
      if (e.type === 'other') return c + d * 0.6;
      return c;
    }, 0);
  }

  test('issue data: every template offers Safe then Risky; Risky success beats Safe and failure is worse (fallbacks too)', function () {
    eq(PM.config.issues.templates.length, 84, 'the 84 issues of the spec');
    PM.config.issues.templates.forEach(function (t) {
      const safe = t.options[0], risky = t.options[1];
      eq(t.options.length, 2, t.id); eq(safe.kind, 'safe', t.id); eq(risky.kind, 'risky', t.id);
      [risky].concat(risky.fallback ? [risky.fallback] : []).forEach(function (r) {
        assert(r.chance >= 0.35 && r.chance <= 0.45, t.id + ' odds 35-45% (spec 3)');
        assert(['S', 'M', 'L', 'W'].indexOf(r.bonus) >= 0 && (r.bonus === 'W') === (t.kind === 'weather'), t.id + ' a win bonus, W for weather');
        assert(delayCost(r.success.effects) < delayCost(safe.effects), t.id + ' success better than Safe');
        assert(delayCost(r.failure.effects) > delayCost(safe.effects), t.id + ' failure worse than Safe');
      });
    });
  });

  test('issue: odds and both outcomes are shown before choosing', function () {
    const s = issueGame(['cons-locate-miss'], [jd({ id: 'L', work: { construction: 4 } })], null, 0.3);
    E.syncClock(s, T0 + W(s));
    const r = s.issue.options[1];
    eq(r.kind, 'risky'); eq(r.chance, 0.4);
    eq(r.consequences[0], '40% Reroute works: Pays 60 bonus passings.', 'a win: nothing, plus its bonus (M)');
    assert(r.consequences[1].indexOf('60% Reroute hits another line') === 0 && r.consequences[1].indexOf('+3.5 workdays') > 0, r.consequences[1]);
    eq(s.issue.options[0].consequences[0].indexOf('+3.5 workdays'), 0, 'Safe shows its known result');
  });

  test('issue: Safe is guaranteed and never draws from the risk stream; repeated clicks apply once', function () {
    const s = issueGame(['cons-locate-miss'], [jd({ id: 'L', work: { construction: 4 } })], null, 0.3);
    E.syncClock(s, T0 + W(s));
    const rng = clone(s.rng);
    const r = E.resolveIssue(s, 0, T0);
    eq(r.outcome.kind, 'safe');
    eq(E.jobById(s, 'L').h[0].work, 7.5, '+3.5 days exactly');
    eq(JSON.stringify(s.rng), JSON.stringify(rng), 'no random draw for Safe');
    eq(E.resolveIssue(s, 0, T0).ok, false); eq(E.resolveIssue(s, 1, T0).ok, false);
    eq(E.jobById(s, 'L').h[0].work, 7.5, 'still applied once');
    eq(s.issueLog.length, 1);
  });

  test('issue: both seeded Risky outcomes apply exactly as shown, rolled once, and are reproducible', function () {
    [[true, 4, 'Reroute works'], [false, 10.5, 'Reroute hits another line; redraw it']].forEach(function (c) {
      const s = riskyIssue(['cons-locate-miss'], [jd({ id: 'L', work: { construction: 4 } })], null, 0.3, c[0]);
      const twin = clone(s);
      const before = clone(s.rng);
      const r = E.resolveIssue(s, 1, T0);
      eq(r.outcome.success, c[0]); eq(r.outcome.label, c[2]);
      const L = E.jobById(s, 'L'); // a loss sends it back to Design: its housing waits as it is (3.5 + 3 days more)
      eq(L.stage, c[0] ? 'construction' : 'design'); eq((L.h || L.parked.construction.h)[0].work, c[1], c[2] + ' work');
      assert(s.rng.risk !== before.risk, 'one risk draw');
      ['arrivals', 'issues', 'draft', 'opening', 'reroll'].forEach(function (k) { eq(s.rng[k], before[k], k + ' stream untouched'); });
      eq(E.resolveIssue(s, 1, T0).ok, false, 'second click ignored');
      eq(E.resolveIssue(twin, 1, T0).outcome.success, c[0], 'same seed, same outcome');
      eq(s.lastIssueResult.outcome.label, c[2], 'actual outcome recorded for display');
    });
  });

  // ---------- draft fixtures ----------
  function draftGame(equipped, opts) {
    const s = E.createGame(threeJobCfg(), opts);
    if (equipped) s.equipped = equipped.map(function (x) { return { familyId: x[0], rarity: x[1] }; });
    runWeek(s, T0);
    eq(E.endWeek(s).ok, true);
    eq(s.phase, 'draft');
    return s;
  }
  const FULL = [['ce-speed', 'C'], ['design-speed', 'B'], ['permit-speed', 'A'], ['construction-speed', 'S'], ['ce-smallLane','C'], ['design-smallLane','A']];

  // ---------- upgrades ----------
  test('upgrade: each tier moves exactly one step using the family values (C>B, B>A, A>S)', function () {
    [['C', 'B'], ['B', 'A'], ['A', 'S']].forEach(function (p) {
      const s = draftGame([['ce-speed', p[0]]]);
      eq(E.upgradeOptions(s).length, 1);
      s.tokens = 3;
      const r = E.upgradePerk(s, 'ce-speed');
      eq(r.ok, true); eq(r.from, p[0]); eq(r.to, p[1]);
      eq(s.equipped[0].rarity, p[1]); eq(s.equipped.length, 1, 'no extra slot');
      eq(E.perk(s, 'speed', 'ce'), PM.config.cardFamilies.find(function (f) { return f.id === 'ce-speed'; }).tiers[p[1]]);
      eq(s.phase, 'ready', 'draft resolved'); eq(s.week, 2);
      eq(s.tokens, 1, 'spent two tokens');
    });
  });

  test('upgrade: S-tier, temporary, and Fiscal Close perks are not eligible; opening draft has no upgrade', function () {
    const s = draftGame([['ce-speed', 'S'], ['strong-finish', null]]);
    s.nextWeekCards = [{ familyId: 'ce-slots', rarity: 'C' }];
    eq(E.upgradeOptions(s).length, 0);
    eq(E.upgradePerk(s, 'ce-speed').ok, false); eq(E.upgradePerk(s, 'strong-finish').ok, false); eq(E.upgradePerk(s, 'ce-slots').ok, false);
    eq(s.phase, 'draft', 'failed upgrade does not use the pick');
    const o = E.newRun(PM.config);
    o.equipped = [{ familyId: 'ce-speed', rarity: 'C' }];
    eq(E.upgradePerk(o, 'ce-speed').ok, false, 'not in the opening draft');
    eq(E.rerollDraft(o).ok, false, 'no reroll in the opening draft'); eq(E.skipDraft(o).ok, false);
  });

  test('upgrade: applies from next week and never changes the settled score', function () {
    const s = E.createGame(testCfg([jd({ id: 'M', housings: 2, passings: 100 })]));
    s.equipped = [{ familyId: 'construction-milestoneCredit', rarity: 'A' }];
    runWeek(s, T0);
    const settled = E.endWeek(s).settlement;
    eq(settled.bonusPassings, 60, 'week 1 paid at A (+60)'); eq(settled.rawPassings, 100);
    const snap = JSON.stringify(s.settlements);
    s.tokens = 2;
    eq(E.upgradePerk(s, 'construction-milestoneCredit').ok, true);
    eq(JSON.stringify(s.settlements), snap, 'settled weeks unchanged'); eq(s.totals.bonusPassings, 60); eq(s.bonusBank, 60);
    const b = E.createGame(testCfg([jd({ id: 'B', work: { ce: 1.5 } })]));
    b.equipped = [{ familyId: 'ce-speed', rarity: 'A' }];
    runWeek(b, T0); E.endWeek(b);
    b.tokens = 2;
    E.upgradePerk(b, 'ce-speed');
    eq(E.perk(b, 'speed', 'ce'), 50, 'S value active for the next week');
  });

  // ---------- rerolls and tokens ----------
  test('reroll: costs one token, one per draft, replaces all offers with three distinct new families', function () {
    const s = draftGame(FULL);
    const before = s.draft.offered.map(function (c) { return c.familyId; });
    eq(s.tokens, 0, 'runs start with zero tokens');
    s.tokens = 1;
    const r = E.rerollDraft(s);
    eq(r.ok, true); eq(s.tokens, 0);
    const after = s.draft.offered.map(function (c) { return c.familyId; });
    eq(new Set(after).size, 3, 'distinct');
    after.forEach(function (id) {
      assert(before.indexOf(id) < 0, id + ' was discarded');
      assert(FULL.every(function (x) { return x[0] !== id; }), id + ' is an equipped permanent family');
    });
    s.tokens = 2;
    eq(E.rerollDraft(s).ok, false, 'only one reroll per draft'); eq(s.tokens, 2, 'refused reroll costs nothing');
    eq(s.phase, 'draft', 'reroll does not use the pick');
    const z = draftGame(); z.tokens = 0;
    eq(E.rerollDraft(z).ok, false, 'no token, no reroll');
  });

  test('reroll: token kept when a valid replacement set cannot be dealt; seeded and reproducible', function () {
    const c = threeJobCfg();
    c.cardFamilies = c.cardFamilies.filter(function (f) { return f.id === 'ce-slots' || f.id === 'design-slots'; });
    const s = E.createGame(c);
    runWeek(s, T0); E.endWeek(s);
    eq(s.draft.offered.length, 2);
    s.tokens = 1;
    eq(E.rerollDraft(s).ok, false); eq(s.tokens, 1, 'token not spent');
    const a = draftGame(null, { seeds: { reroll: 77 } }), b = draftGame(null, { seeds: { reroll: 77 } });
    a.tokens = b.tokens = 1;
    eq(E.rerollDraft(a).ok, true); eq(E.rerollDraft(b).ok, true);
    eq(JSON.stringify(a.draft.offered), JSON.stringify(b.draft.offered), 'same reroll seed, same offers');
  });

  test('reroll and risk rolls do not shift standard draft, arrival, or issue streams', function () {
    const a = draftGame(FULL), b = draftGame(FULL);
    a.tokens = 1;
    eq(E.rerollDraft(a).ok, true);
    ['arrivals', 'issues', 'draft', 'risk', 'opening'].forEach(function (k) { eq(a.rng[k], b.rng[k], k); });
    E.skipDraft(a); E.skipDraft(b);
    // Rule 4 (cards v2): the cards a reroll showed are dealt less often in the next draft, by design. With the same memory,
    // the next draft draws exactly the same: the reroll used its own stream.
    a.lastDraft = b.lastDraft.slice();
    runWeek(a, T0 + W(a)); runWeek(b, T0 + W(b));
    E.endWeek(a); E.endWeek(b);
    eq(JSON.stringify(a.draft.offered), JSON.stringify(b.draft.offered), 'next standard draft identical');
    eq(JSON.stringify(a.schedule), JSON.stringify(b.schedule), 'arrivals identical');
  });

  const PLAIN_PICK = [{ familyId: 'ce-speed', rarity: 'C' }, { familyId: 'design-speed', rarity: 'C' }, { familyId: 'permit-speed', rarity: 'C' }];
  function monthGame(passings, target, equipped) {
    const s = E.createGame(testCfg(passings.map(function (p, i) { return jd({ id: 'J' + i, hub: 'Hub ' + (i === 2 ? 'One' : i === 0 ? 'One' : 'Two'), passings: p }); }), { target: target }));
    if (equipped) s.equipped = equipped.map(function (id) { return { familyId: id, rarity: null }; });
    let t = T0;
    // Each draft takes a plain speed card (17.0 step 5: a dealt card such as Planning Offsite would award a token itself).
    for (let w = 1; w <= 4; w++) { t = runWeek(s, t); eq(E.endWeek(s).ok, true); if (w < 4 && !E.skipDraft(s).ok) { s.draft.offered = [PLAIN_PICK[w - 1]]; pickAny(s); } }
    eq(s.phase, 'recap');
    return s;
  }

  test('tokens and MET: on RAW passings (token strictly over, MET at or over the base goal); bonus passings never count', function () {
    const credit = monthGame([100, 100, 100], 400, ['same-hub-same-night', 'strong-finish']);
    eq(credit.recap.rawPassings, 300); eq(credit.recap.bonusPassings, 160, 'card bonus paid'); eq(credit.recap.payout, 0);
    eq(credit.recap.met, false, 'raw 300 < 400: MISSED although raw + bonus is 460');
    eq(credit.recap.tokenAward.status, 'notEarned', 'raw 300 < 400: no token'); eq(credit.tokens, 0);
    const exact = monthGame([100, 100, 100], 300);
    eq(exact.recap.met, true, 'raw equal to the base goal is MET'); eq(exact.recap.tokenAward.status, 'notEarned', 'matching the target is not enough'); eq(exact.tokens, 0);
    eq(exact.recap.payout, 0, 'nothing over the goal, no payout');
    const beat = monthGame([100, 100, 100], 299);
    eq(beat.recap.tokenAward.status, 'earned'); eq(beat.tokens, 1); eq(beat.recap.met, true);
    eq(E.monthMet(4200, 4200), true); eq(E.monthMet(4199, 4200), false);
  });

  test('tokens: bank caps at three and a month never awards twice', function () {
    const s = E.createGame(testCfg([jd({ id: 'A' })], { target: 50 }));
    s.tokens = 3;
    let t = T0;
    for (let w = 1; w <= 4; w++) { t = runWeek(s, t); E.endWeek(s); if (w < 4) { s.draft.offered = [PLAIN_PICK[w - 1]]; pickAny(s); } }
    eq(s.recap.tokenAward.status, 'bankFull'); eq(s.tokens, 3, 'capped');
    s.tokens = 1;
    eq(E.endWeek(s).ok, false, 'month settles once'); eq(s.tokens, 1, 'no second award');
    eq(E.continueToNextMonth(s).ok, true); eq(s.tokens, 1, 'rollover awards nothing');
    eq(E.rerollDraft(s).ok, true, 'reroll allowed in the rollover draft'); eq(s.tokens, 0);
  });

  // ---------- skip ----------
  test('skip: only with six perks; resolves once, keeps the build, never refunds a token, even after a reroll', function () {
    const few = draftGame([['ce-speed', 'C']]);
    eq(E.skipDraft(few).ok, false, 'not available below six perks');
    const s = draftGame(FULL);
    const build = JSON.stringify(s.equipped);
    const settled = JSON.stringify(s.settlements);
    s.tokens = 1;
    eq(E.rerollDraft(s).ok, true); eq(s.tokens, 0);
    const permIdx = s.draft.offered.findIndex(function (c) { return E.family(s, c.familyId).kind === 'year'; });
    if (permIdx >= 0) {
      const r = E.pickCard(s, permIdx);
      eq(r.needsReplace, true); eq(s.phase, 'draft', 'backing out of replacement leaves the draft open');
    }
    eq(E.skipDraft(s).ok, true);
    eq(JSON.stringify(s.equipped), build, 'build unchanged'); eq(s.tokens, 0, 'no refund');
    eq(JSON.stringify(s.settlements), settled, 'settled score unchanged');
    eq(s.phase, 'ready'); eq(s.week, 2); eq(s.simMs, 0, 'next week waits for Start');
    E.syncClock(s, T0 + 10 * W(s)); eq(s.simMs, 0);
    eq(E.skipDraft(s).ok, false); eq(E.pickCard(s, 0).ok, false); eq(E.upgradePerk(s, 'ce-speed').ok, false);
  });

  test('skip: works in a month rollover draft and starts the next month fresh', function () {
    const s = E.createGame(testCfg([jd({ id: 'A' })]));
    s.equipped = FULL.map(function (x) { return { familyId: x[0], rarity: x[1] }; });
    let t = T0;
    for (let w = 1; w <= 4; w++) { t = runWeek(s, t); E.endWeek(s); if (w < 4) eq(E.skipDraft(s).ok, true); }
    const jan = JSON.stringify(s.monthResults[0]);
    E.continueToNextMonth(s);
    eq(s.draft.rollover, true);
    eq(E.skipDraft(s).ok, true);
    eq(E.monthView(s).name, 'February'); eq(s.totals.bonusPassings, 0); eq(s.totals.rawPassings, 0); eq(s.phase, 'ready');
    eq(JSON.stringify(s.monthResults[0]), jan, 'January unchanged');
  });

  test('automatic Friday settles once, allows queue edits before a pick, then waits for Start', function () {
    const c = testCfg([jd({id:'A'}), jd({id:'B'}), jd({id:'C'})], {slots:{ce:0}});
    c.autoWeekReport = true;
    const s = E.createGame(c);
    E.startWeek(s,T0); E.syncClock(s,T0+9*W(s));
    eq(s.phase,'draft'); eq(s.settlements.length,1);
    eq(E.reorder(s,'C','front').ok,true);
    eq(E.startWeek(s,T0).ok,false);
    E.syncClock(s,T0+10*W(s)); eq(s.settlements.length,1);
    pickAny(s); eq(s.phase,'ready'); eq(s.simMs,0);
    eq(E.queueOrder(s,'ce')[0].id,'C');
  });
  test('automatic month close drafts once, without granting a free slot', function () {
    const c = threeJobCfg(); c.autoWeekReport = true;
    const s = E.createGame(c); let t = T0;
    const before = E.stageSlots(s,'construction');
    for (let w=1;w<=4;w++) { E.startWeek(s,t); t+=W(s); E.syncClock(s,t); if (w<4) pickAny(s); }
    eq(s.phase,'draft'); eq(s.monthResults.length,1); eq(s.draft.rollover,true);
    eq(s.capacityChoice, undefined);
    pickAny(s); eq(s.week,5); eq(s.simMs,0); eq(E.stageSlots(s,'construction'),before);
  });
  test('fast stops at issue, then auto-closes Friday without using waiting time', function () {
    const s = issueGame(['ce-survey-gap'],[jd({id:'X',work:{ce:4}})]);
    s.config.autoWeekReport = true;
    eq(E.setTimeSpeed(s,FAST,T0+1000).ok,true); eq(s.simMs,1000);
    E.syncClock(s,T0+W(s)); eq(s.simMs,W(s)/2); assert(s.issue); eq(s.settlements.length,0);
    E.resolveIssue(s,0,T0+2*W(s)); E.syncClock(s,T0+2*W(s)+1000); near(s.simMs,W(s)/2+1000*FAST,'one real second at fast',1e-6);
    E.syncClock(s,T0+3*W(s)); eq(s.phase,'draft'); eq(s.settlements.length,1);
  });
  test('upgrade needs two tokens; refusal leaves draft and token balance unchanged', function () {
    const s = draftGame(FULL); s.tokens=1;
    eq(E.upgradePerk(s,'ce-speed').ok,false); eq(s.phase,'draft'); eq(s.tokens,1);
    s.tokens=3; eq(E.rerollDraft(s).ok,true); eq(E.upgradePerk(s,'ce-speed').ok,true); eq(s.tokens,0);
  });
  test('scoped generation is seeded, bounded per housing and independent of scheduled arrival timing', function () {
    const a=E.createGame(PM.config,{seed:27}), b=E.createGame(PM.config,{seed:27}), c=E.createGame(legacy,{seed:27});
    const schedule = x => Object.values(x.schedule).flat();
    const sig = x => schedule(x).map(bt => [bt.atMs,bt.jobs.map(j=>j.id)]);
    eq(JSON.stringify(a.schedule),JSON.stringify(b.schedule)); eq(JSON.stringify(sig(a)),JSON.stringify(sig(c)));
    const jobs= a.jobs.concat(schedule(a).flatMap(bt=>bt.jobs));
    const counts=[0,0,0,0];
    jobs.forEach(j=>{ counts[j.housings-1]++; eq(j.housingDetails.length,j.housings);
      eq(j.passings,j.housingDetails.reduce((n,h)=>n+h.passings,0));
      assert(j.housingDetails.every(h=>Number.isInteger(h.passings)&&h.passings>=1&&h.passings<=800));
      assert(j.complexity == null && j.permitRequired === null); assert(j.housingDetails.every(h => h.scope === null));
    });
    assert(counts.every((n,i)=>n>0&&(!i||n<counts[i-1]))); assert(jobs.some(j=>j.passings>800));
    eq(a.rng.issues,c.rng.issues); eq(a.rng.draft,c.rng.draft);
  });
  test('reserve intake fills a gap, respects cap and Construction guard, and is tick-size independent', function () {
    const c=testCfg([], {slots:{ce:0}}); Object.assign(c.intakeReserve,{enabled:true,minWaiting:6});
    const a=E.createGame(c), b=E.createGame(c);
    E.startWeek(a,T0); E.startWeek(b,T0); E.syncClock(a,T0+W(a));
    for(let i=1;i<=200;i++) E.syncClock(b,T0+W(b)*i/200);
    eq(a.jobs.length,2); eq(JSON.stringify(a.jobs),JSON.stringify(b.jobs));
    assert(a.jobs.every(j=>j.stage==='ce'&&j.reserveIntake));
    const d=testCfg([jd({id:'BLOCK',housings:2,work:{construction:5}})],{slots:{construction:0}});
    Object.assign(d.intakeReserve,{enabled:true,maxConstructionQueuedHousings:2});
    const held=E.createGame(d); E.startWeek(held,T0); E.syncClock(held,T0+W(held)); eq(held.reserveCount,0);
  });
  test('scoped job issue adjusts each housing and keeps quoted and awarded totals consistent', function () {
    const c=testCfg([Object.assign(jd({id:'R',housings:2,passings:1002,work:{design:3}}),{
      housingDetails:[{passings:700,scope:['Fiber construction']},{passings:302,scope:['Coax construction']}],exposure:2.5})],
      {issues:{at:0.5,templates:['design-row-conflict']}});
    const s=E.createGame(c); E.startWeek(s,T0); E.syncClock(s,T0+W(s)); assert(s.issue);
    const failure=s.issue.options[1].failure.consequences.join(' '); assert(failure.includes('852'));
    s.issue.options[1].chance=0;
    E.resolveIssue(s,1,T0+W(s)); eq(s.jobs[0].passings,852); eq(s.jobs[0].housingDetails[0].passings,595);
    s.jobs[0].extraOnce={}; // its later Construction work set aside, so it clears next week
    E.syncClock(s,T0+2*W(s)); E.endWeek(s); eq(s.settlements[0].rawPassings,852);
  });
  function revealFixture(n, each, designSeed, permitSeed) {
    return Object.assign(jd({id:'J',housings:n,passings:n*each,work:{ce:0.1,design:0.4,permit:2}}), {
      scoped:true, designSeed, permitSeed, workScale:1,
      housingDetails:Array.from({length:n},()=>({passings:each,scope:null}))
    });
  }
  test('intake and active Design do not expose scope or approvals; fiber appears on large three-housing Jobs', function () {
    const c=testCfg([revealFixture(3,350,55,0)],{slots:{construction:0}});
    const s=E.createGame(c), j=s.jobs[0];
    eq(j.stage,'ce'); eq(j.passings,1050); eq(j.permitRequired,null); eq(j.scopeRevealed,false);
    E.startWeek(s,T0); E.syncClock(s,T0+0.2*D(s));
    eq(j.stage,'design'); assert(j.housingDetails.every(h=>h.scope===null)); eq(j.permitRequired,null);
    E.syncClock(s,T0+0.6*D(s));
    assert(j.scopeRevealed); assert(j.housingDetails.some(h=>h.scope.includes('Fiber construction')));
    eq(j.passings,1050); eq(j.stage,'permit'); assert(j.permits.length && j.exposure>1);
    assert(j.housingDetails.some(h=>JSON.stringify(h.scope)!==JSON.stringify(j.housingDetails[0].scope)));
  });
  test('job scope influences permit odds without making permits automatic or impossible', function () {
    let smallLight=0, smallPermit=0, largePermit=0;
    for (let seed=1;seed<=64;seed++) {
      for (const [n,each] of [[1,85],[3,350]]) {
        const c=testCfg([revealFixture(n,each,seed,seed)],{slots:{construction:0}});
        const s=E.createGame(c), j=s.jobs[0]; E.startWeek(s,T0); E.syncClock(s,T0+0.6*D(s));
        if(n===1) { if(!j.housingDetails[0].scope.length) { smallLight++; if(j.permitRequired) smallPermit++; } }
        else { assert(j.housingDetails.some(h=>h.scope.includes('Fiber construction'))); if(j.permitRequired) largePermit++; }
        eq(j.stage,j.permitRequired?'permit':'construction'); eq(j.passings,n*each);
      }
    }
    assert(smallLight>48 && smallPermit>0 && smallPermit<smallLight);
    assert(largePermit>smallPermit && largePermit<64);
  });
  test('permit rework repeats the stage without rerolling scope, approval list, or passings', function () {
    const c=testCfg([revealFixture(3,350,55,0)],{issues:{at:0.2,templates:['permit-drawings']}});
    const s=E.createGame(c), j=s.jobs[0]; E.startWeek(s,T0); E.syncClock(s,T0+W(s));
    assert(s.issue && j.stage==='permit');
    const before=JSON.stringify([j.housingDetails,j.permits,j.passings,j.exposure,j.work.construction]);
    s.issue.options[1].chance=0;
    E.resolveIssue(s,1,T0+W(s)); eq(j.stage,'design');
    E.syncClock(s,T0+W(s)+1.5*D(s)); eq(j.stage,'permit');
    eq(JSON.stringify([j.housingDetails,j.permits,j.passings,j.exposure,j.work.construction]),before);
  });
  test('raw deficit rolls forward only once, bonus passings do not pay it, overdelivery is paid out 1:1 into the bank', function () {
    const c=testCfg([]); c.weeksPerMonth=1; c.months=c.months.slice(0,4).map(m=>({name:m.name,target:1000}));
    const s=E.createGame(c);
    function close(raw, bonus) {
      E.startWeek(s,T0); E.syncClock(s,T0+W(s));
      s.totals.rawPassings=raw; s.totals.bonusPassings=bonus; s.runTotals.rawPassings+=raw; s.runTotals.bonusPassings+=bonus; s.bonusBank+=bonus;
      eq(E.endWeek(s).ok,true); return s.recap;
    }
    function next() { eq(E.continueToNextMonth(s).ok,true); s.draft.offered = [PLAIN_PICK[0]]; s.equipped = []; pickAny(s); } // a plain card (17.0 step 5)
    const jan=close(700,400); eq(jan.met,false,'700 raw + 400 bonus misses a 1000 goal'); eq(jan.carryOut,300); eq(jan.payout,0); eq(s.tokens,0); eq(s.bonusBank,400); next();
    eq(E.monthView(s).catchUpTarget,1300);
    const feb=close(1100,0); eq(feb.carryOut,200); eq(feb.met,true); eq(feb.payout,100,'100 over the 1000 base goal');
    eq(feb.bonusPassings,100); eq(feb.bankAfter,500); eq(s.bonusBank,500); eq(feb.rawPassings,1100,'raw unchanged by the payout'); next();
    eq(E.monthView(s).catchUpTarget,1200); const mar=close(1400,0); eq(mar.carryOut,0); eq(mar.payout,400); eq(s.bonusBank,900); next();
    eq(E.monthView(s).catchUpTarget,800); eq(E.fiscalYearView(s).won,false);
    close(800,800); eq(E.fiscalYearView(s).won,true); eq(E.fiscalYearView(s).target,4000); eq(jan.carryOut,300);
  });
  test('annual result uses only raw passings, never credits or months met', function () {
    const s=E.createGame(testCfg([])); s.runComplete=true;
    const year=E.fiscalYearView(s); s.runTotals.bonusPassings=year.target+1000; s.bonusBank=year.target+1000; s.runTotals.rawPassings=year.target-1;
    eq(E.fiscalYearView(s).won,false); eq(E.fiscalYearView(s).remaining,1);
    s.runTotals.rawPassings++; eq(E.fiscalYearView(s).won,true);
  });
  test('Follow Up credits one task, accepts rapid repeat clicks without advancing the clock', function () {
    const s=E.createGame(testCfg([jd({id:'J',work:{ce:4}}),jd({id:'K',work:{ce:3}})]));
    eq(E.followUp(s,'K',T0).ok,false);
    E.startWeek(s,T0); const rng=JSON.stringify(s.rng); s.timeSpeed=FAST;
    for(let i=0;i<12;i++){ const r=E.followUp(s,'J',T0); eq(r.ok,true); eq(r.jobId,'J'); near(r.workDays,0.01*FAST); }
    near(s.jobs[0].cur.progress,0.32); s.timeSpeed=1; eq(s.jobs[1].cur.progress,0); eq(s.simMs,0);
    eq(E.followUp(s,'missing',T0).ok,false); eq(JSON.stringify(s.rng),rng);
    eq(E.followUp(s,'K',T0+D(s)).ok,true);
    E.pause(s,T0+D(s)); eq(E.followUp(s,'K',T0+2*D(s)).ok,false);
    E.resume(s,T0+2*D(s)); eq(E.followUp(s,'K',T0+2*W(s)).ok,false); eq(s.phase,'friday');
  });
  test('Follow Up honors a newly reached issue and does not charge a click', function () {
    const s=issueGame(['ce-survey-gap'],[jd({id:'X',work:{ce:4}})]);
    eq(E.followUp(s,'X',T0+W(s)).ok,false); assert(s.issue);
    eq(E.followUpView(s,'X').available,false); eq(s.simMs,W(s)/2);
  });
  test('Follow Up finishes only one housing at a time; whole-Job gates and scoring still apply', function () {
    const c=testCfg([jd({id:'J',housings:2,passings:180,work:{construction:[0.005,0.004],activation:[0.005,0.004]}})],{slots:{construction:1,activation:1}});
    const s=E.createGame(c), j=s.jobs[0]; E.startWeek(s,T0);
    const t=T0+(0.1/c.stages[0].speed+0.1/c.stages[1].speed+0.001)*D(s); E.syncClock(s,t); eq(j.stage,'construction'); s.timeSpeed=FAST;
    eq(E.followUp(s,'J',t).ok,true); eq(j.stage,'construction'); eq(E.stageJobs(s,'activation').length,0);
    eq(E.followUp(s,'J',t).ok,true); eq(j.stage,'activation');
    eq(E.followUp(s,'J',t).ok,true); eq(j.stage,'activation'); eq(s.totals.rawPassings,0);
    eq(E.followUp(s,'J',t).ok,true); eq(j.stage,'cleared'); eq(s.totals.rawPassings,0);
    E.syncClock(s,T0+W(s)); E.endWeek(s); eq(s.totals.rawPassings,180); eq(E.endWeek(s).ok,false);
  });
  test('Crew Check-In is a Construction-only permanent perk with four auto-click rates; its words say so', function () {
    const s = E.createGame(threeJobCfg());
    for (const [rarity,hz] of [['C',1],['B',1.25],['A',2],['S',2.5]]) {
      const card = {familyId:'construction-hoverFollowUp',rarity}; s.equipped = [card];
      eq(E.cardAutoRate(s,'construction'),hz); eq(E.cardAutoRate(s,'design'),0);
      eq(E.describeCard(s,card).effect, 'Follows up on the oldest Construction Job automatically, ' + hz + (hz === 1 ? ' time' : ' times') + ' a second.'); // 17.0: "1 time a second"
    }
    eq(E.describeCard(s,{familyId:'construction-hoverFollowUp',rarity:'B'}).duration, 'Permanent perk');
    // (17.0 step 8: a run that kept 15.0's hover wording no longer gets the live words here: the Build 17 save migration
    // replaces every run's card list, see the v7 to v8 test.)
    eq(PM.config.cardFamilies.filter(function (x) { return /hover/i.test(x.text + ' ' + x.trigger); }).length, 0, 'no card asks for a hover');
  });
  test('job targeting refuses queued Jobs and stale clicks after a milestone move', function () {
    const c=testCfg([jd({id:'J',work:{ce:0.1,design:4}}),jd({id:'K',work:{ce:4}})],{slots:{ce:1}});
    const s=E.createGame(c); E.startWeek(s,T0);
    eq(E.followUp(s,'K',T0).ok,false);
    eq(E.followUp(s,'J',T0+D(s),'ce').ok,false);
    eq(s.jobs[0].stage,'design');
    eq(E.followUp(s,'J',T0+D(s),'ce').ok,false);
    eq(E.followUp(s,'J',T0+D(s),'design').ok,true);
  });
  // ---------- Build 12: bonus passings, clicks in game time, years ----------
  test('bonus passings: sign-off cards pay 20/40/60/100 (C/B/A/S) per Big Job in Design and per multi-housing Job in the field, Fiscal Close cards 50% of the pair and 20% of the week; raw never changes', function () {
    [['C', 20], ['B', 40], ['A', 60], ['S', 100]].forEach(function (x) {
      const s = E.createGame(testCfg([jd({ id: 'M', housings: 2, passings: 160 }), jd({ id: 'N', passings: 40 })]));
      s.equipped = [{ familyId: 'design-milestoneCredit', rarity: x[0] }, { familyId: 'construction-milestoneCredit', rarity: x[0] }];
      runWeek(s, T0);
      const r = E.endWeek(s).settlement;
      eq(r.rawPassings, 200, x[0] + ': raw passings are the Jobs\' passings only');
      eq(r.bonusPassings, 2 * x[1], x[0] + ': two sign-offs for the big Job with 2 housings, none for the small one with 1');
      eq(s.bonusBank, 2 * x[1]); eq(s.totals.rawPassings, 200); eq(s.totals.bonusPassings, 2 * x[1]);
      assert(E.describeCard(s, { familyId: 'design-milestoneCredit', rarity: x[0] }).effect.indexOf('+' + x[1] + ' bonus passings') === 0, x[0] + ' card text');
    });
    ['same-hub-same-night', 'strong-finish'].concat(['ce', 'design', 'permit', 'construction', 'activation'].map(function (st) { return st + '-milestoneCredit'; })).forEach(function (id) {
      const f = PM.config.cardFamilies.find(function (c) { return c.id === id; });
      assert(/bonus passings/i.test(f.text) && !/credit/i.test(f.text), id + ': text says bonus passings, never goal credit: ' + f.text);
    });
    const fiscal = E.createGame(threeJobCfg());
    fiscal.equipped = [{ familyId: 'same-hub-same-night', rarity: null }, { familyId: 'strong-finish', rarity: null }];
    runWeek(fiscal, T0);
    const r = E.endWeek(fiscal).settlement;
    eq(r.rawPassings, 300); eq(r.bonusPassings, 100 + 60, 'pair 50% of 200 + week 20% of 300');
    eq(fiscal.bonusBank, 160);
  });

  test('clicks in game time: a click is worth 0.01 workdays x speed (five times Build 19), so steady clicking credits the same work per game week at every speed', function () {
    eq(PM.config.followUp.workDaysPerClickAt1x, 0.01);
    const perWeek = function (speed, perSecond) {
      const s = E.createGame(testCfg([jd({ id: 'J', work: { ce: 1000 } })]));
      E.startWeek(s, T0); eq(E.setTimeSpeed(s, speed, T0).ok, true);
      const real = W(s) / speed, gap = 1000 / perSecond;
      let work = 0, n = 0;
      for (let t = gap / 2; t < real; t += gap) { const r = E.followUp(s, 'J', T0 + t, 'ce'); eq(r.ok, true); work += r.workDays; n++; }
      eq(s.phase, 'running', 'still inside the week');
      return { work: work, n: n };
    };
    const slow = perWeek(SLOW, 5), medium = perWeek(MEDIUM, 5), fast = perWeek(FAST, 5);
    eq([slow.n, medium.n, fast.n].join(), '600,450,225', 'the same pace (5 per real second) in a week of 120, 90 and 45 real seconds');
    near(slow.work, 6, '600 clicks x 0.01'); near(medium.work, 6); near(fast.work, 6, 'the same work per game week at fast');
    const s = E.createGame(testCfg([jd({ id: 'J', work: { ce: 1000 } })])); E.startWeek(s, T0);
    [SLOW, MEDIUM, FAST].forEach(function (sp) { s.timeSpeed = sp; near(E.followUpView(s, 'J').workDays, 0.01 * sp, 'manual click at ' + sp); });
    near(E.followUp(s, 'J', T0, 'ce', 3).workDays, 0.03, 'scripted players: three clicks at the slow value');
    // Stats count each automatic click applied in one batch.
    const win = []; PM.stats.onFollowUp(s, 'crew', 0.012, 0, win, 3);
    eq(PM.stats.snapshot(s, E).clicks.crew, 3); eq(win.length, 0, 'and none of them for the peak: that is by hand');
  });

  test('years: next goal = goal x 1.15, rounded to 10, however far it was beaten (53,900 -> 61,990 -> 71,290); months scale by the same factor and keep their shape', function () {
    eq(JSON.stringify(PM.config.years), JSON.stringify({ goalGrowth: 1.15, jobsGrowth: 1.12, passingsGrowth: PM.config.years.passingsGrowth, roundTo: 10 }), 'no share of the overshoot any more');
    const s = E.newRun(PM.config, { seed: 1 }); s.runComplete = true; s.phase = 'recap';
    const base = s.config.months.map(function (m) { return m.target; });
    eq(base.reduce(function (a, b) { return a + b; }, 0), 53900);
    [53900, 53911, 59900, 90000].forEach(function (raw) { s.runTotals.rawPassings = raw; eq(E.nextYearGoal(s), 61990, 'beaten with ' + raw + ': 61,985 rounds to 61,990'); });
    eq(E.fiscalYearView(s).nextGoal, 61990);
    const three = clone(s); eq(E.startNextYear(three).goal, 61990); Object.assign(three, { phase: 'recap', runComplete: true }); three.runTotals.rawPassings = 80000; eq(E.startNextYear(three).goal, 71290, 'Year 3: 71,288.5 rounds to 71,290');
    const t = E.scaledMonthTargets(s, 61990);
    eq(t.reduce(function (a, b) { return a + b; }, 0), 61990, 'months add up to the year goal exactly');
    t.forEach(function (v, i) {
      eq(v % 10, 0, 'rounded to 10');
      assert(Math.abs(v - base[i] * 61990 / 53900) <= 15, s.config.months[i].name + ' scaled by the same factor: ' + v);
    });
    const order = function (a) { return a.map(function (v, i) { return i; }).sort(function (x, y) { return a[y] - a[x] || x - y; }).join(); };
    eq(order(t), order(base), 'same shape: months keep their order by size');
  });

  // A short year (12 months of one week, goal 1,000 each) closed with chosen raw and card bonus per month.
  function shortYear(raws, cardBonus) {
    const c = testCfg([jd({ id: 'LONG', housings: 2, passings: 500, work: { ce: 1000 } })]); c.weeksPerMonth = 1;
    c.months = c.months.map(function (m) { return { name: m.name, target: 1000 }; });
    const s = E.createGame(c); s.tokens = 2;
    s.equipped = [{ familyId: 'ce-speed', rarity: 'B' }];
    return playShortYear(s, raws, cardBonus);
  }
  function playShortYear(s, raws, cardBonus) {
    raws.forEach(function (raw, i) {
      eq(E.startWeek(s, T0).ok, true); E.syncClock(s, T0 + W(s));
      s.totals.rawPassings = raw; s.runTotals.rawPassings += raw;
      s.totals.bonusPassings = cardBonus; s.runTotals.bonusPassings += cardBonus; s.bonusBank += cardBonus;
      eq(E.endWeek(s).ok, true);
      if (i < raws.length - 1) { eq(E.continueToNextMonth(s).ok, true); eq(E.skipDraft(s).ok || E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined).ok, true); }
    });
    return s;
  }

  test('years: after a won year Start Year 2 keeps the bonus bank, tokens and unfinished Jobs (perks reset); goals grow; a missed year ends the Project', function () {
    const raws = [1100, 1000, 1300, 900, 1000, 1000, 1200, 1000, 1000, 1000, 1000, 1500];
    const s = shortYear(raws, 10);
    eq(s.runComplete, true); eq(s.phase, 'recap');
    const year = E.fiscalYearView(s);
    eq(year.year, 1); eq(year.target, 12000); eq(year.raw, 13000); eq(year.won, true);
    const payouts = raws.reduce(function (a, r) { return a + Math.max(0, r - 1000); }, 0);
    eq(payouts, 1100, 'payouts: only the raw over each month\'s goal (the 900 month pays nothing and takes nothing)');
    eq(s.bonusBank, 120 + 1100, 'card bonus + month-end payouts'); eq(s.runTotals.bonusPassings, 1220);
    eq(year.nextGoal, 13800, '12,000 x 1.15');
    const long = E.jobById(s, 'LONG'), work = long.cur.progress, arrived = long.arrivedAbs;
    const tokens = s.tokens, rng = JSON.stringify(s.rng);
    eq(E.startNextYear(clone(s)).ok, true);
    const r = E.startNextYear(s);
    eq(r.ok, true); eq(r.year, 2); eq(r.goal, 13800);
    eq(s.year, 2); eq(s.week, 1); eq(s.phase, 'opening', 'an opening draft first'); eq(s.runComplete, false); eq(s.recap, null);
    eq(s.bonusBank, 1220, 'the bank carries over'); eq(s.runTotals.rawPassings, 0); eq(s.runTotals.bonusPassings, 0); eq(s.totals.rawPassings, 0);
    eq(s.monthResults.length, 0); eq(s.settlements.length, 0);
    eq(s.equipped.length, 0, 'perks reset'); eq(s.tokens, tokens, 'tokens kept');
    Object.keys(s.rng).forEach(function (k) { if (k !== 'arrivals' && k !== 'opening') eq(s.rng[k], JSON.parse(rng)[k], k + ' stream continues untouched'); });
    assert(s.rng.arrivals !== JSON.parse(rng).arrivals && s.schedule[1], 'the arrivals stream continues into the new year\'s schedule');
    eq(s.config.months.reduce(function (a, m) { return a + m.target; }, 0), 13800, 'months add up to the new goal');
    eq(E.monthView(s).target, s.config.months[0].target); eq(E.fiscalYearView(s).target, 13800); eq(E.fiscalYearView(s).year, 2);
    eq(s.pastYears.length, 1); eq(s.pastYears[0].year, 1); eq(s.pastYears[0].goal, 12000); eq(s.pastYears[0].raw, 13000); eq(s.pastYears[0].bonus, 1220);
    const kept = E.jobById(s, 'LONG');
    eq(kept.cur.progress, work, 'unfinished Job keeps its work'); eq(kept.arrivedAbs, arrived - 12 * W(s), 'its arrival moves back one year');
    eq(s.yearStartTokens, tokens);
    eq(E.startNextYear(s).ok, false, 'only once, at the end of a year');
    // Year 2 plays like Year 1: the opening pick, then the first month closes against its scaled goal, payout and all.
    eq(E.startWeek(s, T0).ok, false, 'no week before the opening pick'); eq(E.pickOpening(s, 0).ok, true); eq(s.phase, 'ready');
    eq(E.startWeek(s, T0).ok, true); E.syncClock(s, T0 + W(s));
    s.totals.rawPassings = 1500; s.runTotals.rawPassings = 1500; eq(E.endWeek(s).ok, true);
    eq(s.recap.target, s.config.months[0].target); eq(s.recap.payout, 1500 - s.config.months[0].target); eq(s.recap.met, true);
    eq(s.bonusBank, 1220 + s.recap.payout, 'the bank keeps growing in Year 2');
    // The save keeps the year, the bank and the grown goals.
    const L = PM.save.loadEnvelope(PM.save.parseSave(saveText(s)).envelope, 0).state;
    eq(L.year, 2); eq(L.bonusBank, s.bonusBank); eq(JSON.stringify(L.config.months), JSON.stringify(s.config.months)); eq(JSON.stringify(L.pastYears), JSON.stringify(s.pastYears));
    // A missed year ends the Project; a New Run is Year 1 again with the base goals and an empty bank.
    const lost = shortYear([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 990], 50);
    eq(E.fiscalYearView(lost).won, false); eq(E.fiscalYearView(lost).nextGoal, null);
    const no = E.startNextYear(lost); eq(no.ok, false); assert(/ends the Project/.test(no.reason), no.reason); eq(lost.year, 1);
    eq(E.startNextYear(shortYear([1000], 0)).ok, false, 'not before the year is over');
    const fresh = E.newRun(PM.config, { seed: 5 });
    eq(fresh.year, 1); eq(fresh.bonusBank, 0); eq(fresh.pastYears.length, 0);
    eq(JSON.stringify(fresh.config.months), JSON.stringify(PM.config.months), 'base goals');
  });

  test('years: perks reset at the start of every year (equipped cards and one-shots) and an opening draft follows, as before Year 1', function () {
    const won = [1100, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000];
    const s = shortYear(won, 0);
    s.equipped = [{ familyId: 'ce-speed', rarity: 'B' }, { familyId: 'design-milestoneCredit', rarity: 'S' }, { familyId: 'same-hub-same-night', rarity: null }];
    s.nextWeekCards = [{ familyId: 'ce-kickoff', rarity: 'A' }]; s.tokens = 3;
    const opening = s.rng.opening, bank = s.bonusBank;
    eq(E.startNextYear(s).ok, true);
    eq(s.equipped.length, 0, 'every equipped card cleared'); eq(s.nextWeekCards.length, 0, 'one-shots due next week cleared'); eq(s.activeWeekCards.length, 0);
    eq(s.tokens, 3, 'tokens carry over'); eq(s.bonusBank, bank, 'the bank carries over'); eq(s.jobs.some(function (j) { return j.id === 'LONG'; }), true, 'unfinished Jobs carry over');
    eq(s.phase, 'opening'); eq(s.openingDealt, true); assert(s.rng.opening !== opening, 'dealt from the opening stream, which continues');
    const offers = s.opening.offered, fams = offers.map(function (c) { return E.family(s, c.familyId); });
    eq(offers.length, s.config.openingDraft.count, 'same number of offers as Year 1');
    fams.forEach(function (f, i) {
      assert(f.kind === 'year' && f.opening, 'opening-draft family: ' + f.id);
      assert(s.config.openingDraft.rarities.indexOf(offers[i].rarity) >= 0, 'opening rarity: ' + offers[i].rarity);
    });
    eq(new Set(fams.map(function (f) { return f.stage; })).size, fams.length, 'three different milestones');
    eq(E.dealOpeningDraft(s).ok, false, 'dealt once a year'); eq(E.startWeek(s, T0).ok, false, 'the clock waits for the pick');
    eq(E.perk(s, 'speed', 'ce'), 0, 'old perks no longer apply');
    eq(E.pickOpening(s, 1).ok, true); eq(s.equipped.length, 1); eq(s.equipped[0].familyId, offers[1].familyId); eq(s.phase, 'ready');
    // The same again into Year 3.
    playShortYear(s, s.config.months.map(function (m) { return m.target + 100; }), 0);
    eq(E.fiscalYearView(s).won, true);
    s.equipped.push({ familyId: 'activation-speed', rarity: 'C' });
    eq(E.startNextYear(s).ok, true); eq(s.year, 3); eq(s.equipped.length, 0); eq(s.phase, 'opening'); eq(s.opening.offered.length, s.config.openingDraft.count);
    // A save made at the Year 3 opening draft reloads at that draft.
    const L = PM.save.loadEnvelope(PM.save.parseSave(saveText(s)).envelope, 0).state;
    eq(L.phase, 'opening'); eq(L.year, 3); eq(JSON.stringify(L.opening), JSON.stringify(s.opening)); eq(L.equipped.length, 0);
  });

  // ---------- presentation helpers (src/feedback.js): Follow Up bubbles and perk tooltips ----------
  test('Follow Up bubble label shows credited work as minus minutes: one decimal under 10, whole from 10, none', function () {
    const F = PM.feedback, M = '−';
    eq(F.creditLabel(0.04), M + '24 min', 'whole minutes from 10');
    eq(F.creditLabel(0.02), M + '12 min', 'a click at 5x');
    eq(F.creditLabel(0.015), M + '9 min', 'partial');
    eq(F.creditLabel(0.0399), M + '24 min', 'rounds to whole minutes');
    eq(F.creditLabel(0.002), M + '1.2 min', 'under 10 minutes: one decimal');
    eq(F.creditLabel(0.01), M + '6 min', 'a click at slow speed');
    eq(F.creditLabel(0.001), M + '0.6 min', 'under one minute');
    eq(F.creditLabel(0.00005), M + '<0.1 min', 'tiny');
    eq(F.creditLabel(0), null, 'nothing credited'); eq(F.creditLabel(undefined), null); eq(F.creditLabel(-0.04), null);
    assert(F.creditLabel(0.04).charCodeAt(0) === 0x2212, 'real minus sign, not a hyphen');
    // Real engine credits: a task with less than a click's work left credits only what is left.
    const s = E.createGame(testCfg([jd({ id: 'P', work: { ce: 0.012, design: 4 } }), jd({ id: 'Q', work: { ce: 0.001, design: 4 } }), jd({ id: 'R', work: { ce: 4 } })]));
    E.startWeek(s, T0);
    [[SLOW, '6'], [MEDIUM, '8'], [FAST, '16']].forEach(function (x) { s.timeSpeed = x[0]; eq(F.creditLabel(E.followUpView(s, 'R').workDays), M + x[1] + ' min', 'click at speed ' + x[0]); });
    s.timeSpeed = FAST;
    eq(F.creditLabel(E.followUp(s, 'R', T0).workDays), M + '16 min', 'engine full credit at fast');
    eq(F.creditLabel(E.followUp(s, 'P', T0).workDays), M + '7.2 min', 'engine partial credit');
    eq(F.creditLabel(E.followUp(s, 'Q', T0).workDays), M + '0.6 min', 'engine tiny credit');
    const refused = E.followUp(s, 'missing', T0);
    eq(refused.ok, false); eq(F.creditLabel(refused.workDays), null, 'refused click: no bubble');
  });
  test('Follow Up bubbles are capped at 12; the oldest are dropped first', function () {
    const F = PM.feedback, live = [], dropped = [];
    eq(F.MAX_BUBBLES, 12);
    for (let i = 1; i <= 15; i++) dropped.push.apply(dropped, F.pushCapped(live, i));
    eq(live.length, 12); eq(live[0], 4); eq(live[11], 15); eq(dropped.join(), '1,2,3');
    eq(F.pushCapped([1, 2], 3, 2).join(), '1', 'custom cap');
  });
  test('perk tooltip for an equipped stage perk: name, spelled-out rarity, stage, draft-card effect text, no expiry', function () {
    const s = E.newRun(PM.config, { seed: 1 }), card = { familyId: 'construction-speed', rarity: 'A' };
    const t = PM.feedback.perkTooltip(E, s, card, 'permanent'), d = E.describeCard(s, card);
    eq(t.name, 'Crew Productivity'); eq(t.rarity, 'Rare'); eq(t.stage, 'Construction');
    eq(t.effect, d.effect, 'same effect text as the draft card'); assert(t.effect.indexOf('35') >= 0, 'exact A-tier value');
    eq(t.trigger, d.trigger); eq(t.duration, 'Permanent perk'); eq(t.expires, null);
  });
  test('perk tooltip for a one-shot says when it expires: this week, next week, or already used', function () {
    const F = PM.feedback, s = E.newRun(PM.config, { seed: 1 }), card = { familyId: 'construction-slots', rarity: 'C' };
    s.week = 6; s.phase = 'running';
    let t = F.perkTooltip(E, s, card, 'active');
    eq(t.name, 'Second Crew'); eq(t.rarity, 'Common'); eq(t.duration, 'Next week only');
    eq(t.expires, 'One-shot: expires when February Week 2 ends (Friday).');
    s.phase = 'draft';
    eq(F.perkTooltip(E, s, card, 'active').expires, 'One-shot: expired when February Week 2 ended.');
    eq(F.perkTooltip(E, s, card, 'next').expires, 'One-shot for February Week 3 only; expires when that week ends.', 'picked in the draft: next week');
    s.week = 7; s.phase = 'ready';
    eq(F.perkTooltip(E, s, card, 'next').expires, 'One-shot for February Week 3 only; expires when that week ends.', 'draft resolved, week not started');
    eq(F.perkTooltip(E, s, card, 'used', 6).expires, 'One-shot used in February Week 2; expired when that week ended.');
  });
  test('16.0: a week card that runs two weeks (Ribbon Cutting) is worded like its card face ("2 wk", then "1 wk"), never "one-shot for next week only"', function () {
    const F = PM.feedback, s = E.newRun(PM.config, { seed: 1 });
    s.week = 6; s.phase = 'draft';
    const offer = F.perkTooltip(E, s, { familyId: 'construction-slots', rarity: 'C', weeks: 2 }, 'permanent');
    eq(offer.expires, 'Week card (2 wk): runs the two weeks after it is picked.'); eq(offer.duration, 'Next two weeks (2 wk)');
    const next = F.perkTooltip(E, s, { familyId: 'construction-slots', rarity: 'C', weeks: 2 }, 'next').expires;
    eq(next, 'Week card (2 wk): February Week 3 and February Week 4; expires when the second week ends.');
    s.week = 7; s.phase = 'running';
    eq(F.perkTooltip(E, s, { familyId: 'construction-slots', rarity: 'C', weeks: 2 }, 'active').expires, 'Week card (2 wk): this week and next; expires when February Week 4 ends (Friday).');
    s.week = 8;
    eq(F.perkTooltip(E, s, { familyId: 'construction-slots', rarity: 'C', weeks: 1 }, 'active').expires, 'Week card (1 wk): its last week; expires when February Week 4 ends (Friday).');
    [offer.expires, next].forEach(function (x) { assert(!/one-shot|only/i.test(x), x); });
    eq(F.perkTooltip(E, s, { familyId: 'construction-slots', rarity: 'C' }, 'active').expires, 'One-shot: expires when February Week 4 ends (Friday).', 'a plain week card as before');
  });
  test('16.0: every long word in a card name has its hyphenation points (soft hyphens): two letters or more before a break, three after', function () {
    const F = PM.feedback, s = E.newRun(PM.config, { seed: 1 }), missing = [];
    PM.config.cardFamilies.forEach(function (f) {
      [null, 'C', 'B', 'A', 'S'].forEach(function (r) {
        const n = E.describeCard(s, { familyId: f.id, rarity: r }).name, drawn = F.nameBreaks(n);
        eq(drawn.replace(/\u00AD/g, ''), n, 'the name reads the same');
        n.split(/[^A-Za-z]+/).forEach(function (w) { if (w.length >= 7 && !F.NAME_BREAKS[w] && missing.indexOf(w) < 0) missing.push(w); });
      });
    });
    eq(missing.join(', '), '', 'words of 7 letters or more without hyphenation points');
    Object.keys(F.NAME_BREAKS).forEach(function (w) {
      const parts = F.NAME_BREAKS[w].split('\u00AD');
      // 16.1: readable parts ("Prior-ity", not "Pri-ority"): 3 letters before a break (2 only for Re- and Ap-proval, and in
      // 17.0 the dictionary's De-signer and Hy-giene, which have no other break), 3 after.
      // 17.0 step 4: Ma-chine and Ap-proved (no other break) too. Step 5: Stand-by (no other break) ends in 2.
      assert(parts.length > 1 && (parts[0].length >= 3 || ['Re', 'De', 'Hy', 'Li', 'In', 'Ma', 'Ap'].indexOf(parts[0]) >= 0) && (parts[parts.length - 1].length >= 3 || w === 'Standby'), w + ': ' + parts.join('-'));
    });
    eq(F.NAME_BREAKS.Priority.split('\u00AD').join('-'), 'Prior-ity', 'Priority breaks as Prior-ity');
    // Only where needed: a word that fits a line by itself loses its points; one that does not keeps them.
    const fits = function (w) { return w.length <= 8; };
    eq(F.fitNameBreaks(F.nameBreaks('Overdue Cut Priority'), fits), 'Overdue Cut Priority', 'Priority fits: no point left');
    eq(F.fitNameBreaks(F.nameBreaks('Early Mobilization'), fits), 'Early Mobi\u00ADli\u00ADza\u00ADtion', 'Mobilization is too long: its points stay');
    eq(F.fitNameBreaks('Same-Hub Cut Night', fits), 'Same-Hub Cut Night', 'a name without points is unchanged');
    // 17.0: a name's own hyphens come before any point inside a word. Each hyphen-joined part is a word of its own: a part
    // that fits a line by itself loses its points ("Same- / Municipality / Bundle", not "Same-Municipal- / ity Bundle").
    const wide = function (w) { return w.length <= 12; };
    eq(F.fitNameBreaks(F.nameBreaks('Same-Municipality Bundle'), wide), 'Same-Municipality Bundle', 'Municipality fits: it breaks after "Same-"');
    eq(F.fitNameBreaks(F.nameBreaks('Over-the-Counter Lane'), wide), 'Over-the-Counter Lane', 'Counter fits: it breaks after "Over-the-"');
    eq(F.fitNameBreaks(F.nameBreaks('Same-Municipality Bundle'), fits), 'Same-Munic\u00ADi\u00ADpal\u00ADity Bundle', 'too long for a line by itself: the points stay');
    eq(F.fitNameBreaks(F.nameBreaks('Crew Productivity'), fits), 'Crew Pro\u00ADduc\u00ADtiv\u00ADity', 'a single word too long keeps its points (mini cards)');
  });
  // 17.0 step 7: a name too long for a mini card would be cut off there (names never shrink). Widths measured in Firefox
  // by the browser flow name-widths (tests/name-widths.json); tests/namefit.js wraps a name the way the mini does.
  if (typeof module === 'object' && module.exports) test('17.0: every card name fits every mini card (62px on short phones, 70px on phones, 78px on desktop) without being cut off', function () {
    const fs = require('fs'), path = require('path'), NF = require('./namefit.js');
    const file = JSON.parse(fs.readFileSync(path.join(__dirname, 'name-widths.json'), 'utf8')), F = PM.feedback || require('../src/feedback.js');
    eq((file.minis || []).map(function (m) { return m.size; }).join(), '62x81,70x92,78x102', 'measured on every mini size');
    const missing = [], bad = [];
    file.minis.forEach(function (data) {
      PM.config.cardDefs.forEach(function (d) {
        const r = NF.layout(d.name, F, data);
        r.missing.forEach(function (w) { if (missing.indexOf(w) < 0) missing.push(w); });
        // Its top line: the tier letter (with its star on a star card) and rarity word, at every tier; FC for Fiscal Close.
        const tops = d.kind === 'fiscal' ? ['FC'] : ['C', 'B', 'A', 'S'].map(function (l) { return l + (d.star ? '*' : ''); });
        tops.forEach(function (t) {
          if (data.tops[t] === undefined) { if (missing.indexOf('top ' + t) < 0) missing.push('top ' + t); return; }
          if (r.cut || !NF.fits(r.lines, data.tops[t], data)) bad.push(data.size + ' ' + d.name + ' (' + t + ': ' + r.lines + ' lines' + (r.cut ? ', a piece wider than a line' : '') + ')');
        });
      });
    });
    eq(missing.join(', '), '', 'every piece of every name measured (run: node tests/browser/run.js --flow=name-widths --browser=firefox)');
    eq(bad.join(', '), '', 'names that would be cut off on a mini card');
    // The check itself: a made-up name that is too long fails it.
    const data = file.minis[0];
    const long = NF.layout('Same Hub Same Night Same Hub', F, Object.assign({}, data, { widths: Object.assign({ Same: 33, Hub: 25, Night: 33 }, data.widths) }));
    assert(!NF.fits(long.lines, data.tops.C, data), 'six words take ' + long.lines + ' lines: too many');
  });

  // 17.0 step 8: card words never use the plant-map words, nor the old "stage" and "milestone credit".
  test('17.0: no card name or description uses a plant-map word (tap, amplifier, splitter, fiber node, leg, terminator, end of line, plant map) or "stage" / "milestone credit"', function () {
    const bad = /\b(taps?|tapped|tapping|amplifiers?|splitters?|fiber[ -]nodes?|legs?|terminators?|end[ -]of[ -]line|plant[ -]maps?|stages?|milestone[ -]credits?)\b/i;
    const s = E.createGame(PM.config, { seed: 1 }), hits = [];
    PM.config.cardDefs.forEach(function (d) {
      // The stored words ({stage} is filled with the milestone's name) and the words shown at every tier.
      const shown = (d.tiers ? ['C', 'B', 'A', 'S'] : [null]).map(function (r) { const c = E.describeCard(s, { familyId: d.id, rarity: r }); return [c.effect, c.trigger, c.duration].join(' | '); });
      [d.name, (d.text || '').replace(/\{stage\}/g, ''), (d.trigger || '').replace(/\{stage\}/g, '')].concat(shown).forEach(function (t) {
        const m = bad.exec(t);
        if (m && hits.indexOf(d.id + ': ' + m[0]) < 0) hits.push(d.id + ': ' + m[0]);
      });
    });
    eq(hits.join(', '), '', 'card words with a forbidden word');
    ['Tap the job', 'an amplifier', 'two splitters', 'the fiber node', 'a leg', 'Terminators', 'end of line', 'the plant map', 'this stage', 'Milestone credit'].forEach(function (t) { assert(bad.test(t), 'the check catches "' + t + '"'); });
    ['Kickoff', 'Legal hold', 'Stamp Day', 'Leading Crew'].forEach(function (t) { assert(!bad.test(t), 'the check leaves "' + t + '" alone'); });
  });
  test('16.1: a card frame is seeded by the card: the same id always gives the same 8 lines and marks; marks sit outside the face', function () {
    const S = PM.sheet;
    eq(JSON.stringify(S.cardFrameData('design-speed:A')), JSON.stringify(S.cardFrameData('design-speed:A')), 'the same data');
    eq(S.cardFrame('design-speed:A'), S.cardFrame('design-speed:A'), 'the same HTML');
    assert(JSON.stringify(S.cardFrameData('design-speed:A')) !== JSON.stringify(S.cardFrameData('design-speed:B')), 'another tier, another frame');
    let cons = 0;
    const kinds = {};
    for (let i = 0; i < 400; i++) {
      const id = 'fam-' + i + ':' + 'CBASF'[i % 5], d = S.cardFrameData(id), html = S.cardFrame(id);
      eq(d.edges.length + d.cuts.length, 8, id + ': 8 lines'); eq((html.match(/class="cf-ln /g) || []).length, 8, id + ': 8 lines drawn');
      eq(d.edges.filter(function (l) { return l.w === 2.6; }).length, 1, id + ': one heavier edge');
      d.edges.concat(d.cuts).forEach(function (l) {
        assert(l.e1 >= -1.5 && l.e1 <= 6 && l.e2 >= -1.5 && l.e2 <= 6 && Math.abs(l.dy) <= 0.6 && l.op >= 0.85 && l.op <= 1, id + ': ' + JSON.stringify(l));
      });
      eq(d.marks.length, 2, id + ': two marks'); assert(d.marks[0].kind !== d.marks[1].kind, id + ': two different marks');
      d.marks.forEach(function (m) {
        kinds[m.kind] = 1;
        assert(S.MARKS.indexOf(m.kind) >= 0, m.kind);
        // Outside the face: a mark may touch the 2px outline; only the centre line crosses it, by 3px, into the padding
        // (at least 9px on every card), never as far as the text.
        assert(m.kind === 'centre' ? m.inner <= 3 : m.inner <= 2, id + ' ' + m.kind + ' reaches ' + m.inner + 'px into the card');
        assert(m.outer > 0, id + ' ' + m.kind + ' sits outside');
      });
      if (d.cons) cons++;
      const mini = S.cardFrameData(id, { mini: true });
      assert(!mini.marks.length && !mini.cons && mini.edges.concat(mini.cuts).every(function (l) { return l.e1 >= -1 && l.e1 <= 4 && l.e2 >= -1 && l.e2 <= 4; }), id + ': a mini card has the 8 lines only');
    }
    assert(cons > 200 && cons < 280, 'a construction line on about 6 cards in 10 (' + cons + ' of 400)');
    eq(Object.keys(kinds).sort().join(), S.MARKS.slice().sort().join(), 'every mark of the kit is used');
  });
  test('perk tooltip for a Fiscal Close scoring card shows "Scoring card" instead of a rarity', function () {
    const s = E.newRun(PM.config, { seed: 1 }), card = { familyId: 'strong-finish', rarity: null };
    const t = PM.feedback.perkTooltip(E, s, card, 'permanent');
    eq(t.name, 'Strong Finish'); eq(t.rarity, 'Scoring card'); eq(t.stage, 'Fiscal Close');
    eq(t.effect, E.describeCard(s, card).effect); eq(t.expires, null);
  });
  // ---------- 15.1: automatic clicks' time-off numbers, and day wording ----------
  test('auto-click numbers: landings on one Job within 0.4 s of its first number merge into it; other Jobs and later landings get their own', function () {
    const F = PM.feedback, list = [];
    eq(F.AUTO_MERGE_MS, 400);
    assert(F.AUTO_MERGE_MS > 1000 / FAST, 'at fast, one automatic click a tick (375 ms apart) still merges');
    const a = F.mergeAuto(list, 'J1', 0.004, 1000); eq(a.merged, false);
    const b = F.mergeAuto(list, 'J1', 0.004, 1200); eq(b.merged, true); eq(b.entry, a.entry); near(a.entry.workDays, 0.008, 'one bigger number', 1e-12);
    eq(F.creditLabel(a.entry.workDays), F.creditLabel(0.008));
    const c = F.mergeAuto(list, 'J2', 0.004, 1250); eq(c.merged, false, 'another Job: its own number');
    near(F.mergeAuto(list, 'J1', 0.002, 1400).entry.workDays, 0.01, 'still inside 0.4 s of the first', 1e-12);
    const d = F.mergeAuto(list, 'J1', 0.004, 1401); eq(d.merged, false, 'past 0.4 s: a new number'); near(d.entry.workDays, 0.004, 'starting again', 1e-12);
    eq(list.filter(function (x) { return x.jobId === 'J1'; }).length, 1, 'the old entry dropped out');
    eq(F.mergeAuto([], 'J', 1, 0, 50).merged, false);
  });
  test('day wording: one helper gives "1 workday" and "1.5 workdays" (17.0 step 5: as the cards say); issue consequences use it and never say "day(s)"', function () {
    eq(E.dayCount(1), '1 workday'); eq(E.dayCount(1.5), '1.5 workdays'); eq(E.dayCount(0.25), '0.25 workdays'); eq(E.dayCount(2), '2 workdays'); eq(E.dayCount(0), '0 workdays');
    const s = E.createGame(threeJobCfg()); E.startWeek(s, T0);
    const job = s.jobs[0], texts = [];
    s.config.issues.templates.forEach(function (tpl) {
      const st = s.config.stages.find(function (x) { return x.id === tpl.stage; });
      job.stage = tpl.stage; job.h = st.level === 'housing' ? [{ work: 2, progress: 0, active: true, done: false, issue: 0 }] : null; job.cur = st.level === 'job' ? { work: 2, progress: 0, active: true, issue: 0 } : null;
      const iss = E.buildIssue(s, tpl, job);
      iss.options.forEach(function (o) { (o.kind === 'risky' ? o.success.consequences.concat(o.failure.consequences) : o.consequences).forEach(function (t) { texts.push(t); }); });
    });
    assert(texts.length > 20, 'every template built: ' + texts.length);
    eq(texts.filter(function (t) { return /day\(s\)/.test(t); }).join(' | '), '', 'no "day(s)"');
    assert(texts.some(function (t) { return /\+1 workday of /.test(t); }) && texts.some(function (t) { return /\+1\.5 workdays of /.test(t); }), '"+1 workday" and "+1.5 workdays" both appear');
    assert(texts.some(function (t) { return / slot for 1 workday\./.test(t); }) || texts.some(function (t) { return / slot for 1\.5 workdays\./.test(t); }), 'slot changes say "for 1.5 workdays"');
  });
  // ---------- save and resume ----------
  // Deterministic scripted year using the browser's settings (automatic Friday report). at(label, s, t) runs at each
  // checkpoint; if it returns a state (a save/reload), play continues on that state. A reloaded running week comes
  // back paused, so the script resumes it at the same simulated timestamp, exactly as a player pressing Resume.
  const SAVE_AT = '2026-01-01T00:00:00.000Z';
  const RUN_META = { id: 'run-test', seed: 1, seedSource: 'chosen', custom: false, customOptions: [], startedAt: SAVE_AT };
  function uiCfg(extra) { const c = clone(PM.config); c.autoWeekReport = true; if (extra) extra(c); return c; }
  function saveText(s, ui) { return PM.save.stringify(PM.save.makeSave(s, RUN_META, ui, SAVE_AT)); }
  function reload(s, t, ui) {
    const p = PM.save.parseSave(saveText(s, ui));
    assert(p.ok, 'parseSave: ' + p.reason);
    return PM.save.loadEnvelope(p.envelope, t).state;
  }
  function digest(s) {
    return [s.phase, s.week, s.simMs, s.tokens, JSON.stringify(s.rng), s.totals.rawPassings, s.totals.bonusPassings, s.runTotals.rawPassings,
      s.runTotals.bonusPassings, s.bonusBank, s.year, s.settlements.length, s.monthResults.length, s.jobs.length, s.nextId, s.arrivalCursor, s.reserveCount,
      JSON.stringify(s.issuePlan), s.issue ? JSON.stringify(s.issue.options) : '-', s.draft ? JSON.stringify(s.draft) : '-',
      JSON.stringify(s.equipped), JSON.stringify(s.nextWeekCards), s.issueLog.length].join('|');
  }
  function savePlayYear(seed, opts) {
    opts = opts || {};
    // The scripted years click with Build 11's click value (0.04 workdays at every speed), so they replay the Build 9-11 games exactly.
    let s = E.newRun(uiCfg(function (c) { c.followUp.workDaysPerClickAt1x = 0.04; if (opts.cfg) opts.cfg(c); }), { seed: seed });
    let t = T0;
    const marks = [];
    const clickWin = []; // input stats are recorded the way ui.js records them
    const at = function (label, w) {
      marks.push(label + ' ' + digest(s));
      if (!opts.at) return;
      const wasPaused = s.paused;
      const r = opts.at(label, s, t, w);
      if (!r) return;
      s = r;
      clickWin.length = 0; // a reload starts a new page: the transient click window is empty
      if (s.phase === 'running' && s.paused && !wasPaused && !s.issue) E.resume(s, t);
    };
    at('opening', 0);
    eq(E.pickOpening(s, seed % 3).ok, true, 'opening pick');
    at('ready', 0);
    const weeks = opts.weeks || 48;
    for (let w = 1; w <= weeks; w++) {
      if (w % 5 === 0) eq(E.setTimeSpeed(s, PM.config.timeSpeeds[(w / 5) % 3], t).ok, true, 'speed');
      const q = E.queueOrder(s, 'construction');
      if (q.length > 1) E.reorder(s, q[q.length - 1].id, 'front');
      eq(E.startWeek(s, t).ok, true, 'startWeek ' + w);
      at('started', w);
      let step = 0;
      while (s.phase === 'running') {
        t += 5000; step++;
        if (PM.stats) PM.stats.onVisible(s, 5000);
        E.syncClock(s, t);
        if (s.issue) {
          at('issue', w);
          eq(E.resolveIssue(s, w % 2, t).ok, true, 'resolveIssue');
          if (s.paused) E.resume(s, t); // a reloaded week comes back paused
          continue;
        }
        if (s.phase !== 'running') break;
        if (step % 3 === 0) {
          const j = E.stageJobs(s, 'construction').find(function (x) { return E.activeCount(x) > 0; });
          if (j) for (let k = 0; k < 4; k++) {
            // One click at the 1x value at every speed (autoClicks 1): with the 0.04 fixture value below, Build 11's click.
            const fr = E.followUp(s, j.id, t, 'construction', 1);
            if (fr.ok && PM.stats) PM.stats.onFollowUp(s, PM.stats.SOURCES[(w + k) % PM.stats.SOURCES.length], fr.workDays, t + k * 150, clickWin);
          }
        }
        if (step === 5) { eq(E.pause(s, t).ok, true, 'pause'); if (PM.stats) PM.stats.onPause(s); at('midweek', w); eq(E.resume(s, t).ok, true, 'resume'); }
        if (step === 6 && w % 4 === 2) {
          E.pause(s, t); if (PM.stats) PM.stats.onPause(s);
          const cq = E.queueOrder(s, 'construction');
          if (cq.length > 1) E.reorder(s, cq[1].id, 'up');
          at('paused-reorder', w);
          E.resume(s, t);
        }
      }
      if (s.phase === 'recap') { at('december', w); break; }
      eq(s.phase, 'draft', 'draft after week ' + w);
      at(s.draft.rollover ? 'month-close' : 'draft', w);
      if (s.tokens >= 1 && !s.draft.rerolled && w % 3 === 0 && E.rerollDraft(s).ok) at('rerolled', w);
      if (s.tokens >= 2 && w % 4 === 0 && E.upgradeOptions(s).length) {
        at('upgrade-selection', w);
        eq(E.upgradePerk(s, E.upgradeOptions(s)[0].familyId).ok, true, 'upgrade');
      } else {
        const full = s.equipped.length >= s.config.maxPermanentPerks;
        // opts.plain (17.0 step 6): the draft offers plain speed and slot cards (no card that draws from the cards stream or
        // pays), so a test that compares streams or totals does not depend on which cards a growing pool deals.
        if (opts.plain) s.draft.offered = PLAIN_SET.filter(function (id) { return E.heldFamilies(s).indexOf(id) < 0; }).slice(0, 3).map(function (id) { return { familyId: id, rarity: 'C' }; });
        const r = E.pickCard(s, w % 3, full ? s.equipped[w % s.equipped.length].familyId : undefined);
        if (!r.ok) eq(E.skipDraft(s).ok, true, 'skip');
      }
      at('ready', w);
    }
    return { state: s, marks: marks, t: t };
  }
  const PLAIN_SET = ['ce-speed', 'design-speed', 'permit-speed', 'construction-speed', 'activation-speed', 'ce-slots', 'design-slots', 'permit-slots', 'construction-slots'];
  const YEAR_SEED = 4;
  const yearCfg = function (c) { c.rerolls.startTokens = 3; }; // fixture: tokens from the start so reroll and upgrade happen
  let controlYear = null, reloadedYearRun = null, reloadCounts = {};
  function control() { return controlYear || (controlYear = savePlayYear(YEAR_SEED, { cfg: yearCfg })); }
  function reloadedYear() {
    return reloadedYearRun || (reloadedYearRun = savePlayYear(YEAR_SEED, { cfg: yearCfg, at: function (label, s, t, w) {
      // Reload at every checkpoint in the first five weeks and every seventh week, and at every month and year close.
      if (w > 5 && w % 7 !== 0 && label !== 'month-close' && label !== 'december' && label !== 'issue') return null;
      reloadCounts[label] = (reloadCounts[label] || 0) + 1;
      return reload(s, t);
    } }));
  }
  const encoded = function (s) { return JSON.stringify(PM.save.encodeState(s)); };

  test('save: a full year with save/reload at every checkpoint matches an uninterrupted run exactly', function () {
    const run = reloadedYear(), reloads = reloadCounts;
    const base = control();
    ['opening', 'ready', 'started', 'midweek', 'paused-reorder', 'issue', 'draft', 'rerolled', 'upgrade-selection', 'month-close', 'december']
      .forEach(function (l) { assert(reloads[l] > 0, 'no reload at ' + l + ' (' + JSON.stringify(reloads) + ')'); });
    eq(run.marks.length, base.marks.length, 'same number of checkpoints');
    run.marks.forEach(function (m, i) { if (m !== base.marks[i]) throw new Error('diverged at checkpoint ' + i + ': ' + m.slice(0, 60)); });
    eq(base.state.runComplete, true, 'played the whole year');
    eq(base.state.settlements.length, 48, 'one settlement per week');
    assert(base.state.issueLog.some(function (x) { return x.outcome.kind === 'risky'; }) && base.state.issueLog.some(function (x) { return x.outcome.kind === 'safe'; }), 'both issue kinds');
    eq(encoded(run.state), encoded(base.state), 'final state (arrivals, issues, drafts, rollover, totals, RNG)');
  });

  test('save: format round trip is exact: Infinity, frozen settlements and recaps, shared references, no wall clock', function () {
    const s = control().state;
    const text = saveText(s);
    assert(text.indexOf('Infinity') > 0 && text.indexOf('"lastRealMs":null') > 0, 'tagged Infinity, dropped wall clock');
    const back = reload(s, 777);
    eq(back.reserveCheckMs, s.reserveCheckMs, 'reserveCheckMs');
    eq(back.lastRealMs, 777, 'clock rebased to the load time');
    eq(encoded(back), encoded(s), 'same game data');
    eq(back.recap, back.monthResults[back.monthResults.length - 1], 'open recap is the latest month result');
    eq(back.lastIssueResult, back.issueLog[back.issueLog.length - 1], 'last issue result is the latest log entry');
    const r = back.monthResults[0];
    assert(r.pushGroups.every(function (g) { return g.jobs.every(function (j) { return r.pushes.indexOf(j) >= 0; }); }), 'pushGroups share pushes');
    assert(Object.isFrozen(back.settlements[0]) && Object.isFrozen(back.settlements[0].lines) && Object.isFrozen(back.monthResults[0].pushes), 'frozen like the engine');
    eq(saveText(back), text, 'save of a reload is byte-identical');
  });

  test('save: a midweek save restores stopped; no progress while closed; Resume continues from the same moment', function () {
    const s = E.newRun(uiCfg(), { seed: 11, weekSeconds: 60 });
    E.pickOpening(s, 0); E.startWeek(s, T0); E.syncClock(s, T0 + 20000);
    if (s.issue) E.resolveIssue(s, 0, T0 + 20000);
    const sim = s.simMs, week = s.week;
    const later = T0 + 3600 * 1000; // reopened an hour later
    const b = reload(s, later);
    eq(b.phase, 'running'); eq(b.paused, true, 'restored paused');
    E.syncClock(b, later + 60000);
    eq(b.simMs, sim, 'no time passes while closed or while stopped');
    eq(E.followUp(b, b.jobs[0].id, later, b.jobs[0].stage).ok, false, 'no clicks or autoclicks while stopped');
    eq(E.resume(b, later + 60000).ok, true);
    E.syncClock(s, T0 + 21000); E.syncClock(b, later + 61000);
    eq(b.week, week); eq(b.simMs, s.simMs, 'one more real second at the same speed');
    eq(encoded(Object.assign(b, { paused: false })), encoded(s), 'same state as the uninterrupted run');
  });

  test('save: a pending issue restores with the same two choices; Safe and Risky resolve identically', function () {
    let found = null;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const s = E.newRun(uiCfg(function (c) { c.issues.chance = 1; }), { seed: seed, weekSeconds: 60 });
      E.pickOpening(s, 0); E.startWeek(s, T0);
      let t = T0;
      while (s.phase === 'running' && !s.issue) { t += 1000; E.syncClock(s, t); }
      if (s.issue && s.issue.options[1].kind === 'risky') found = { s: s, t: t };
    }
    assert(found, 'an issue with a Risky option');
    [0, 1].forEach(function (choice) {
      const a = reload(found.s, found.t), b = reload(found.s, found.t + 5000);
      eq(JSON.stringify(b.issue), JSON.stringify(found.s.issue), 'same issue and the same two choices');
      eq(b.paused, true, 'board stays stopped');
      const ra = E.resolveIssue(a, choice, found.t), rb = E.resolveIssue(b, choice, found.t + 5000);
      eq(JSON.stringify(rb.outcome), JSON.stringify(ra.outcome), choice ? 'same Risky roll' : 'Safe');
      eq(b.rng.risk, a.rng.risk, 'risk stream');
      if (!choice) eq(b.rng.risk, found.s.rng.risk, 'Safe consumes no risky roll');
    });
  });

  test('save: an unsettled Friday settles exactly once after reload (no extra settlement or token)', function () {
    const cfg = uiCfg(); cfg.autoWeekReport = false; // the only way to stop on an unsettled Friday
    const s = E.newRun(cfg, { seed: 5, weekSeconds: 60 });
    E.pickOpening(s, 0);
    for (let w = 1; w <= 4; w++) {
      E.startWeek(s, T0);
      let t = T0;
      while (s.phase === 'running') { t += 3000; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
      eq(s.phase, 'friday');
      if (w < 4) { E.endWeek(s); pickAny(s); continue; }
      const b = reload(s, t);
      eq(b.phase, 'friday'); eq(b.settlements.length, 3, 'not settled by loading');
      eq(E.endWeek(b).ok, true); eq(E.endWeek(b).ok, false, 'second settle refused');
      E.endWeek(s);
      eq(b.settlements.length, 4); eq(b.tokens, s.tokens, 'token award once'); eq(b.runTotals.bonusPassings, s.runTotals.bonusPassings, 'no extra bonus'); eq(b.bonusBank, s.bonusBank, 'no extra payout');
      eq(encoded(b), encoded(s));
    }
  });

  test('save: settled draft, reroll and upgrade selection reload with the same offers, tokens and limits; Back charges nothing', function () {
    const s = E.newRun(uiCfg(function (c) { c.rerolls.startTokens = 3; }), { seed: 8, weekSeconds: 60 });
    E.pickOpening(s, 1); E.startWeek(s, T0);
    let t = T0;
    while (s.phase === 'running') { t += 3000; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
    eq(s.phase, 'draft', 'settled draft');
    let b = reload(s, t);
    eq(JSON.stringify(b.draft), JSON.stringify(s.draft), 'same offers');
    eq(E.rerollDraft(s).ok, true); eq(E.rerollDraft(b).ok, true);
    eq(JSON.stringify(b.draft), JSON.stringify(s.draft), 'same rerolled offers (reroll stream)');
    b = reload(b, t);
    eq(b.tokens, 2, 'reroll charged once'); eq(E.rerollDraft(b).ok, false, 'still only one reroll after reload');
    // Upgrade selection is a report view: saved in the ui section, restored, and Back never charges.
    const opt = E.upgradeOptions(b)[0];
    const p = PM.save.parseSave(saveText(b, { view: 'upgrade', upgradeSel: opt.familyId }));
    const L = PM.save.loadEnvelope(p.envelope, t);
    eq(L.ui.view, 'upgrade'); eq(L.ui.upgradeSel, opt.familyId, 'selection restored');
    eq(L.state.tokens, 2, 'previewing an upgrade charges nothing');
    eq(encoded(L.state), encoded(b), 'Back from the upgrade view leaves the run unchanged');
    eq(E.upgradePerk(L.state, opt.familyId).ok, true); eq(E.upgradePerk(b, opt.familyId).ok, true);
    eq(encoded(L.state), encoded(b), 'confirming after reload matches');
    const bad = PM.save.loadEnvelope(PM.save.parseSave(saveText(s, { view: 'replace', replaceOffer: 9 })).envelope, t);
    eq(bad.ui.view, null, 'an impossible saved view falls back to the offers');
  });

  test('save: after resolving a draft but before Start, the next week starts identically', function () {
    const s = E.newRun(uiCfg(), { seed: 9, weekSeconds: 60 });
    E.pickOpening(s, 2); E.startWeek(s, T0);
    let t = T0;
    while (s.phase === 'running') { t += 3000; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 1, t); }
    pickAny(s);
    eq(s.phase, 'ready'); eq(s.week, 2);
    const b = reload(s, t + 99999);
    eq(b.phase, 'ready'); eq(b.paused, false, 'nothing to resume before Start');
    E.startWeek(s, t); E.startWeek(b, t);
    eq(JSON.stringify(b.issuePlan), JSON.stringify(s.issuePlan), 'same issue plan');
    E.syncClock(s, t + 30000); E.syncClock(b, t + 30000);
    eq(encoded(b), encoded(s));
  });

  test('save: month close and December close reload with no extra settlement, token award or bonus', function () {
    const base = control();
    let checked = 0;
    savePlayYear(YEAR_SEED, { cfg: yearCfg, at: function (label, s, t) {
      if (label !== 'month-close' && label !== 'december') return null;
      const b = reload(s, t);
      eq(b.settlements.length, s.settlements.length); eq(b.monthResults.length, s.monthResults.length);
      eq(b.tokens, s.tokens, 'tokens'); eq(b.runTotals.bonusPassings, s.runTotals.bonusPassings); eq(b.bonusBank, s.bonusBank); eq(b.totals.rawPassings, s.totals.rawPassings);
      eq(E.endWeek(b).ok, false, 'already settled');
      if (label === 'december') {
        eq(b.runComplete, true); eq(b.phase, 'recap'); eq(E.continueToNextMonth(b).ok, false, 'no draft after December');
        eq(b.settlements.length, 48);
      } else eq(b.draft.rollover, true, 'rollover draft');
      checked++;
      return b;
    } });
    eq(checked, 12, 'eleven month closes and December');
    eq(base.state.monthResults.length, 12);
  });

  // The release (index.html): set in one place, BUILD.N, and every file the game loads carries it (?v=), so browsers fetch
  // fresh files after each release. Node only (it reads index.html and the src folder).
  // ---------- tech tree (Build 13) ----------
  const TT = PM.tree;
  // A game at a quarter close (week 13 ready) with a bank to spend. levels: unlocks to own already ({ id: level }).
  function treeGame(jobs, levels, bank, opts) {
    const c = testCfg(jobs || [jd({ id: 'J' })], opts);
    if (opts && opts.cfg) opts.cfg(c);
    const s = E.createGame(c);
    s.week = 13; s.phase = 'ready'; s.simMs = 0;
    s.bonusBank = bank === undefined ? 1e6 : bank;
    Object.keys(levels || {}).forEach(function (id) { s.tree.levels[id] = levels[id]; });
    return s;
  }
  // Own a node and everything before it (each upgrade on the way at level 1).
  function ownPath(s, id) {
    const path = [];
    for (let n = TT.node(id); n; n = n.needs ? TT.node(n.needs) : null) path.unshift(n.id);
    path.forEach(function (p) { if (!s.tree.levels[p]) s.tree.levels[p] = 1; });
  }

  test('tree: five milestone maps of 27 unlocks (Capacity Engineering and Construction 29): a node with four lines (A, B with its split, C, D) in the same shape pattern; line names; splits never re-join', function () {
    eq(TT.nodes().length, 139, '5 x 27 unlocks and the two of each side branch');
    eq(TT.nodes().filter(function (n) { return n.branch === 'S'; }).map(function (n) { return [n.id, n.shape, n.line, n.pos, n.needs, n.amp, n.maxLevel].join(':'); }).join(' '),
      'ce-intake-calls:square:0:1:ce-load-study-templates::4 ce-standing-intake:end:0:2:ce-intake-calls::1 ' +
      'construction-steady-hand:square:3:1:construction-check-in-radio::4 construction-next-in-line:end:3:2:construction-steady-hand::1', 'the side branches: right after Load Study Templates, and after Check-In Radio');
    TT.STAGES.forEach(function (st) {
      const list = TT.nodes(st).filter(function (n) { return n.branch !== 'S'; }); // the maps' shared pattern
      eq(list.length, 27, st + ': 27 unlocks (node + 7 + 8 + 6 + 5)');
      eq(list[0].kind + ':' + list[0].shape, 'start:start', st + ': the node comes first');
      const shapes = function (li, br) { return list.filter(function (n) { return n.line === li && (br === undefined || n.branch === br); }).map(function (n) { return n.shape; }).join(); };
      eq(shapes(0), 'circle,square,tri,hex,circle,tri,end', st + ' line A');
      eq(shapes(1, null), 'square,circle,tri', st + ' line B before the split');
      eq(shapes(1, 'A'), 'hex,tri,end', st + ' branch 1'); eq(shapes(1, 'B'), 'square,end', st + ' branch 2');
      eq(shapes(2), 'hex,circle,tri,square,tri,end', st + ' line C');
      eq(shapes(3), 'circle,square,tri,hex,end', st + ' line D (the auto-clicker line)');
      eq(list.filter(function (n) { return n.kind === 'end'; }).length, 5, st + ': five ends (branch 2 has its own)');
      eq(list.filter(function (n) { return n.pos === 0 && n.kind !== 'start'; }).map(function (n) { return n.needs; }).join(), [st + '-start', st + '-start', st + '-start', st + '-start'].join(), st + ': each line starts at the node');
      const pre = list.find(function (n) { return n.line === 1 && n.kind === 'tri' && !n.branch; });
      eq(list.filter(function (n) { return n.needs === pre.id; }).map(function (n) { return n.branch; }).sort().join(), 'A,B', st + ': both branches need the triangle before the split');
      assert(!list.some(function (n) { return n.branch === 'B' && TT.node(n.needs).branch === 'A'; }), st + ': nothing in branch 2 comes from branch 1');
      assert(!list.some(function (n) { return n.shape === 'octagon'; }), st + ': hexagons, no octagons');
    });
    eq(TT.lineNames('ce').join(), 'Throughput,Forecasting,Delivery,Autopilot'); eq(TT.lineNames('permit').join(), 'Filing,Plan Check,City Hall,Bots');
    eq(TT.lineNames('activation').join(), 'Cut Night,Light Levels,Turn-Up,Provisioning');
    eq(['ce-post-mortem', 'design-contingency-route', 'permit-paperless-filing', 'construction-standby-crew', 'activation-standing-window'].every(function (id) {
      const n = TT.node(id); return n && n.kind === 'end' && n.branch === 'B'; }), true, 'the five branch-2 ends');
    eq(TT.LINE_COLORS.join(), '#5AB8FF,#FFB547,#B79BFF,#D6CEF5'); eq(TT.TRUNK_COLOR, '#9B7BFF');
    eq(TT.LINE_DASH.join('|'), '9 5|12 4 2 4|5 4|2 4 8 4', 'each line its own dashes: A long, B dash-dot, C short, D dot-dash');
    eq(TT.PORTS.join(), 'A,B,C,D'); eq(TT.SHEETS.ce + ' ' + TT.SHEETS.design + ' ' + TT.SHEETS.permit + ' ' + TT.SHEETS.construction + ' ' + TT.SHEETS.activation, 'CE-1 DES-2 PER-3 CON-4 ACT-5');
    // The five renamed line-A triangles; the old ids are line D's first circles (the auto-clickers).
    eq(['ce-capacity-planner', 'design-cad-station', 'permit-permit-clerk', 'construction-crew-dispatch', 'activation-cutover-desk'].map(function (id) { const n = TT.node(id); return n.kind + n.line + n.pos; }).join(), 'tri05,tri05,tri05,tri05,tri05');
    eq(['ce-desk-autopilot', 'design-batch-plot', 'permit-status-bot', 'construction-check-in-radio', 'activation-auto-provisioning'].map(function (id) { const n = TT.node(id); return n.shape + n.line + n.pos + n.effect.type; }).join(), 'circle30auto,circle30auto,circle30auto,circle30auto,circle30auto');
    // The words the game shows: never the design names of the pieces.
    const words = /\b(taps?|amplifiers?|splitters?|terminators?|fiber nodes?|spans?|plant maps?|octagons?|bullseyes?)\b/i;
    TT.nodes().forEach(function (n) { assert(!words.test(TT.detailsText(n).join(' ') + ' ' + n.name), n.id + ': ' + TT.effectText(n)); });
  });

  test('tree: level caps by shape (circle 2, square 4, hexagon 8, end 2); a triangle raises only what comes after it (+3, through a split, up to the next triangle or the end); node levels raise the first upgrades', function () {
    const s = treeGame(null, { 'ce-start': 1 });
    eq(TT.cap(s, 'ce-load-study-templates'), 2, 'circle'); eq(TT.cap(s, 'ce-desk-follow-ups'), 4, 'square'); eq(TT.cap(s, 'ce-single-drop-path'), 8, 'hexagon');
    eq(TT.cap(s, 'ce-capacity-lead'), 2, 'end'); eq(TT.cap(s, 'ce-second-analyst'), 1, 'a triangle is bought once'); eq(TT.cap(s, 'ce-start'), 3, 'the node has 3 levels');
    // Spans: forward only, to the next triangle or the end; through the split into both branches.
    eq(TT.node('ce-second-analyst').span.join(), 'ce-single-drop-path,ce-queue-sweep', 'line A\'s first triangle: up to the next one');
    eq(TT.node('ce-capacity-planner').span.join(), 'ce-capacity-lead', 'the second: the end');
    eq(TT.node('ce-utilization-dashboard').span.join(), 'ce-calculated-risk,ce-lessons-learned,ce-post-mortem', 'before the split: both branches (branch 1 up to its triangle)');
    eq(TT.node('ce-war-room').span.join(), 'ce-risk-register'); eq(TT.node('ce-second-monitor').span.join(), 'ce-batch-queries,ce-lights-out-desk', 'line D');
    s.tree.levels['ce-second-analyst'] = 1;
    eq(TT.cap(s, 'ce-single-drop-path') + ',' + TT.cap(s, 'ce-queue-sweep'), '11,5', 'hexagon 8 + 3, circle 2 + 3');
    eq(TT.cap(s, 'ce-desk-follow-ups') + ',' + TT.cap(s, 'ce-load-study-templates'), '4,2', 'nothing before the triangle is raised');
    eq(TT.cap(s, 'ce-capacity-lead'), 2, 'nor past the next triangle');
    s.tree.levels['ce-capacity-planner'] = 1; eq(TT.cap(s, 'ce-capacity-lead'), 5, 'an end raised by the triangle before it');
    s.tree.levels['ce-utilization-dashboard'] = 1;
    eq([TT.cap(s, 'ce-calculated-risk'), TT.cap(s, 'ce-lessons-learned'), TT.cap(s, 'ce-post-mortem'), TT.cap(s, 'ce-risk-register'), TT.cap(s, 'ce-survey-margin')].join(), '11,7,5,2,4', 'across the split, not past branch 1\'s triangle, not back');
    s.tree.levels['ce-war-room'] = 1; eq(TT.cap(s, 'ce-risk-register') + ',' + TT.cap(s, 'ce-lessons-learned'), '5,7', 'branch 1\'s triangle reaches only its end');
    eq(TT.raisedBy('ce-queue-sweep').map(function (n) { return n.id; }).join(), 'ce-second-analyst'); eq(TT.raisedBy('ce-desk-follow-ups').map(function (n) { return n.id; }).join(), 'ce-start');
    // Node levels: each after the first gives +1 to the upgrades it feeds (before each line's first triangle), nothing else.
    eq(TT.feeds('ce').join(), 'ce-load-study-templates,ce-desk-follow-ups,ce-survey-margin,ce-data-hygiene,ce-closeout-push,ce-sign-off-pay,ce-desk-autopilot,ce-macro-library');
    s.tree.levels['ce-start'] = 3;
    eq([TT.cap(s, 'ce-load-study-templates'), TT.cap(s, 'ce-desk-follow-ups'), TT.cap(s, 'ce-closeout-push'), TT.cap(s, 'ce-desk-autopilot')].join(), '4,6,10,4', 'node level 3: +2 to the eight first upgrades');
    eq(TT.cap(s, 'ce-single-drop-path') + ',' + TT.cap(s, 'ce-headroom'), '11,4', 'not past a triangle');
    eq(TT.cap(treeGame(), 'ce-load-study-templates'), 2, 'before the node is bought: the plain cap');
  });

  test('tree: each milestone has its own layout (desktop and phone) centred on the node; every drawing follows the rules', function () {
    eq(TT.STAGES.map(function (st) { return TT.routeOf(st); }).join(','), 'corners,staircase,fan,grid,uturn', 'five layouts: four corners, staircase, fan, street grid, U-turn');
    const sig = {};
    TT.STAGES.forEach(function (st) {
      ['wide', 'phone'].forEach(function (k) {
        const L = TT.layout(st, k), sn = L.nodes[st + '-start'];
        eq(Object.keys(L.nodes).length, st === 'ce' || st === 'construction' ? 29 : 27, st + ' ' + k + ': a point for every unlock');
        if (k === 'wide') {
          // Desktop: centred on the node, scaled to fill the map area, names at 11px or more, levels at 9 or more.
          eq(L.px[0] <= TT.WIDE_AREA.w && L.px[1] <= TT.WIDE_AREA.h && (L.px[0] >= TT.WIDE_AREA.w - 1 || L.px[1] >= TT.WIDE_AREA.h - 1), true, st + ': fills the map area (' + L.px.join(' x ') + ')');
          assert(10 * L.k * L.scale >= 11 - 1e-9 && 9 * L.k * L.scale >= 9 - 1e-9, st + ': names show at ' + (10 * L.k * L.scale).toFixed(2) + 'px');
          eq(Math.abs(L.vb[0] + L.vb[2] / 2 - sn.x) < 0.01 && Math.abs(L.vb[1] + L.vb[3] / 2 - sn.y) < 0.01, true, st + ': the node is at the centre of the map');
          eq(Math.abs(TT.drawingOf(st, 'wide').gap * L.scale - 4) < 1e-9, true, st + ': a 4px label gap');
        } else eq(L.w, 342, 'the phone map keeps its width');
        // Estimated text boxes here; the browser flow tree-maps measures the real ones in both browsers.
        eq(TT.checkDrawing(TT.drawingOf(st, k)).join('; '), '', st + ' ' + k + ': straight and 45 degree lines only, no crossings, nothing touching a label, all inside');
        eq(2 * sn.hw + 'x' + 2 * sn.hh, k === 'wide' ? '80x44' : '66x34', st + ' ' + k + ': the node rectangle');
        // Ports: A and B on the left corners, C and D on the right; A and C leave from the top edge, B and D from the bottom.
        eq(['A', 'B', 'C', 'D'].map(function (p) { return Math.sign(L.ports[p][0] - sn.x) + ',' + Math.sign(L.ports[p][1] - sn.y); }).join(' '), '-1,-1 -1,1 1,-1 1,1', st + ' ' + k + ': the four ports');
        TT.nodes(st).filter(function (n) { return n.pos === 0 && n.kind !== 'start'; }).forEach(function (n) {
          eq(L.edges[n.id][0].join(','), L.ports[TT.PORTS[n.line]].join(','), n.id + ' ' + k + ': its line leaves from port ' + TT.PORTS[n.line]);
        });
        eq(L.names.map(function (nm) { return nm.text.slice(0, 4); }).join(), 'A · ,B · ,C · ,D · ', st + ' ' + k + ': "A · NAME" line labels');
        // One 2-way splitter at line B's split; the branches leave from its legs.
        // Capacity Engineering has another after line A's first upgrade, Construction after line D's (23.0): the main line and the side branch leave from its legs.
        eq(L.splitters.map(function (sp) { return sp.ways + ':' + sp.line; }).join(','), st === 'ce' ? '2:0,2:1' : st === 'construction' ? '2:1,2:3' : '2:1', st + ' ' + k + ': one 2-way splitter per split');
        L.splitters.forEach(function (s2) {
          const legEnds = Object.keys(s2.legs).map(function (key) { return s2.legs[key][1].join(','); }).sort().join(' '), at = L.nodes[s2.from];
          eq(TT.nodes(st).filter(function (n) { return n.needs === s2.from; }).map(function (n) { return L.edges[n.id][0].join(','); }).sort().join(' '), legEnds, st + ' ' + k + ': branches leave from the splitter\'s legs');
          eq(s2.stub[s2.stub.length - 1].join(','), s2.x + ',' + s2.y, st + ' ' + k + ': its line arrives at the splitter');
          eq(s2.stub[0].join(','), at.x + ',' + at.y, st + ' ' + k + ': from the unlock before it');
          let far = 0; s2.stub.forEach(function (p, i) { if (i) far += Math.sqrt(Math.pow(p[0] - s2.stub[i - 1][0], 2) + Math.pow(p[1] - s2.stub[i - 1][1], 2)); });
          assert(far - at.half - s2.r >= 16 - 1e-6, st + ' ' + k + ': a clear gap between the split and the upgrade before it: ' + (far - at.half - s2.r).toFixed(1));
        });
        TT.nodes(st).filter(function (n) { return n.kind === 'tri'; }).forEach(function (n) {
          const c = TT.caps(st, k, n.id), d = TT.drawingOf(st, k);
          const rb = TT.raisedBounds(st, k, n.id);
          // 15.3: no "N RAISED" tag; the edge is unbroken (each loop one closed path).
          eq(rb.length + '|' + rb[0].ids.join(',') + '|' + ('tag' in rb[0]) + '|' + (rb[0].path.match(/M/g) || []).length + '=' + (rb[0].path.match(/Z/g) || []).length + '=' + rb[0].loops.length,
            '1|' + n.span.join(',') + '|false|' + rb[0].loops.length + '=' + rb[0].loops.length + '=' + rb[0].loops.length,
            n.id + ' ' + k + ': one unbroken boundary round exactly the upgrades it raises, with no tag');
          d.labels.push({ id: c.label.text, box: c.label.box, ink: c.label.ink });
          eq(TT.checkDrawing(d).join('; '), '', st + ' ' + k + ': the CAPS +3 label beside ' + n.id + ' touches nothing');
          const nd = L.nodes[n.id], lb = c.label.box, dx = Math.max(lb[0] - nd.x, nd.x - lb[2], 0), dy = Math.max(lb[1] - nd.y, nd.y - lb[3], 0);
          // 15.3: CAPS +3 keeps clear of the raised boundary, so where the boundary takes the nearer places it runs further out
          // on its leader (phone CE Utilization Dashboard: 80).
          assert(Math.sqrt(dx * dx + dy * dy) < 90, n.id + ': CAPS +3 sits beside its triangle');
          eq(c.leader.length >= 2, true, n.id + ': on a short leader');
        });
        const nc = TT.caps(st, k, st + '-start');
        const nb = TT.raisedBounds(st, k, st + '-start');
        eq(nb.map(function (b) { return b.ids.join(','); }).join(',') + '|' + nb.length + '|' + nc.label, TT.feeds(st).join(',') + '|4|null', st + ' ' + k + ': the node selected: one boundary per line round the upgrades it feeds, no CAPS label');
        // A signature of the layout (which side of the node each line's end lands on), to tell the maps apart.
        if (k === 'wide') sig[st] = TT.nodes(st).filter(function (n) { return n.kind === 'end'; }).map(function (n) { const p = L.nodes[n.id]; return Math.round((p.x - sn.x) / 40) + ':' + Math.round((p.y - sn.y) / 40); }).join(' ');
      });
      // Drafting details on desktop: centre lines and a ring on the node, overshoots, a dimension with its upgrade count, sheet numbers.
      const D = TT.layout(st, 'wide').decor, owners = D.segs.map(function (sg) { return sg.owner; });
      eq(['decor:centre', 'decor:over', 'decor:dim'].every(function (o) { return owners.indexOf(o) >= 0; }) && D.rings.length === 1, true, st + ': centre lines, overshoots, a dimension and a ring');
      const dim = D.texts.find(function (t) { return t.id === 'dimension'; });
      eq(/^\d UPGRADES?$/.test(dim.text), true, st + ': the dimension counts its run: ' + dim.text);
      eq(D.texts.filter(function (t) { return t.cls === 'tt-ref'; }).map(function (t) { return t.text; }).join(), '1,2,3,4,5', st + ': sheet reference numbers 1-5');
    });
    eq(Object.keys(sig).map(function (st) { return sig[st]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).length, 5, 'the five maps put their ends in five different places: ' + JSON.stringify(sig));
    eq(TT.raisedBounds('ce', 'wide', 'ce-load-study-templates'), null, 'only a triangle or the node draws a raised boundary');
    // The splitter symbol follows its line: legs from the circle's sides in the direction of travel, past it by a diameter.
    const sp = function (dir, ways) { const g = TT.splitter('t', 0, 0, dir, ways, 'wide'); return Object.keys(g.legs).map(function (key) { return key + ':' + g.legs[key].map(function (p) { return p.join(','); }).join('>'); }).join(' '); };
    eq(sp(90, 2), 'L:11,0>11,33 R:-11,0>-11,33', 'travelling down: the legs turn with it');
    eq(sp(45, 2), 'L:7.778,-7.778>31.113,15.556 R:-7.778,7.778>15.556,31.113', 'and at 45 degrees');
    eq(TT.wrapName('Over-the-Counter', 62).join('|'), 'Over-the-|Counter', 'a long name wraps to two lines');
    eq(TT.wrapName('Hotkeys', 62).join('|'), 'Hotkeys');
    // The checker itself catches each fault.
    const fake = { w: 100, h: 100, junctions: [], shapes: [{ id: 'S', box: [40, 40, 60, 60] }], labels: [{ id: 'L', box: [70, 70, 90, 80] }, { id: 'M', box: [85, 75, 99, 85] }, { id: 'N', box: [90, 90, 120, 99] }],
      segs: [{ a: [0, 10], b: [100, 10], ends: [], owner: 'h', i: 1 }, { a: [20, 0], b: [20, 30], ends: [], owner: 'v', i: 1 }, { a: [0, 50], b: [100, 50], ends: [], owner: 'x', i: 1 }, { a: [0, 0], b: [10, 30], ends: [], owner: 'skew', i: 1 }] };
    const bad = TT.checkDrawing(fake).join('\n');
    eq(/lines cross: h/.test(bad) && /line through a shape: x/.test(bad) && /labels too close: L and M/.test(bad) && /label outside the map: N/.test(bad) && /not straight or 45 degrees: skew/.test(bad), true, bad);
    const pair = { w: 100, h: 100, junctions: [], shapes: [], segs: [], labels: [{ id: 'P', box: [10, 10, 30, 20] }, { id: 'Q', box: [33, 10, 50, 20] }] };
    eq(TT.checkDrawing(pair).join(''), '', 'labels 3 apart do not touch');
    eq(TT.checkDrawing(Object.assign({ gap: 4 }, pair)).join(''), 'labels too close: P and Q', 'but are too close for a 4 gap');
    // Texts side by side on one row (22.0's "Steady Hand  A · CREWS"): 12px between names, 18 beside a line's heading on a desktop, 8 and 10 on a phone.
    const row = function (x, y, heading) { return { box: [x, y, x + 20, y + 10], rows: [[x, y, x + 20, y + 10]], heading: heading }; };
    const beside = function (dx, dy, heading) { return TT.checkDrawing({ w: 200, h: 100, junctions: [], shapes: [], segs: [], side: { name: 12, heading: 18 }, labels: [Object.assign({ id: 'P' }, row(10, 10)), Object.assign({ id: 'Q' }, row(30 + dx, 10 + dy, heading))] }).join(''); };
    eq(beside(11, 0), 'labels read as one line: P and Q (11.0 of 12.0)'); eq(beside(12, 0), ''); eq(beside(17, 4, true), 'labels read as one line: P and Q (17.0 of 18.0)', 'also when the rows are only partly level'); eq(beside(18, 0, true), ''); eq(beside(5, 11, true), '', 'another row');
    eq(JSON.stringify(TT.SIDE_GAP), JSON.stringify({ wide: { name: 12, heading: 18 }, phone: { name: 8, heading: 10 } }));
    TT.STAGES.forEach(function (st) { ['wide', 'phone'].forEach(function (k) { const d = TT.drawingOf(st, k), sc = TT.layout(st, k).scale; near(d.side.name * sc, TT.SIDE_GAP[k].name); near(d.side.heading * sc, TT.SIDE_GAP[k].heading); eq(d.labels.filter(function (l) { return l.rows; }).length, TT.nodes(st).length + 4, st + ' ' + k + ': every name and heading is looked at'); eq(d.labels.filter(function (l) { return l.heading; }).length, 4); }); });
    const con = TT.drawingOf('construction', 'wide'), sg = function (a, b) { return TT.sideGap(con.labels.find(function (l) { return l.id === a; }).rows, con.labels.find(function (l) { return l.id === b; }).rows) * TT.layout('construction', 'wide').scale; };
    assert(sg('construction-punch-list', 'construction-build-pay') >= 12, 'two that were too close');
  });

  test('tree: holding on line D (23.0): Steady Hand needs only Laydown Yard and Check-In Radio; line A is one line again; both prices follow their places', function () {
    const s = treeGame(); eq(E.buyUnlock(s, 'construction-start').ok, true); eq(TT.canBuy(s, STEADY).reason, 'Needs Check-In Radio first.');
    eq(E.buyUnlock(s, 'construction-check-in-radio').cost, 990); eq(TT.status(s, STEADY), 'buyable', 'no Tool Trailer, no Foreman Calls'); eq(1000 + 990 + TT.cost(s, STEADY), 3620);
    const paid = []; for (let r = E.buyUnlock(s, STEADY); r.ok; r = E.buyUnlock(s, STEADY)) paid.push(r.cost); eq(paid.join(), '1630,2870,5060,8910', 'four levels, each bought right after the last'); eq(E.buyUnlock(s, NEXT).ok, true); eq(TT.level(s, NEXT) + '/' + TT.cap(s, NEXT), '1/1');
    eq([0, 1, 2, 3].map(function (l) { return TT.price(s, STEADY, l, true); }).join() + ' ' + TT.price(s, NEXT, 0, true), '1350,2160,3460,5530 2500', 'the plain prices: by position, and Next in Line\'s own'); // on line A: 2,030 3,240 5,180 8,290 and 30,380
    const A = TT.nodes('construction').filter(function (n) { return n.line === 0; }); eq(A.map(function (n) { return n.branch; }).filter(Boolean).length + ' ' + A.length, '0 7'); A.forEach(function (n, i) { eq(n.needs, i ? A[i - 1].id : 'construction-start'); });
    eq(TT.feeds('construction').indexOf(STEADY), -1, 'the node raises neither'); eq(TT.node('construction-dispatch-board').span.indexOf(STEADY), -1);
  });
  test('tree: Next in Line always costs 2,500 whatever is owned, raises no other price, and opens with Steady Hand\'s first level', function () {
    const s = treeGame(null, { 'construction-start': 1, 'construction-check-in-radio': 1 }); eq(TT.canBuy(s, NEXT).reason, 'Needs Steady Hand first.');
    eq(E.buyUnlock(s, STEADY).level, 1); eq(TT.status(s, NEXT), 'buyable'); eq(TT.cost(s, NEXT), 2500);
    const many = treeGame(null, { 'construction-start': 1, 'construction-check-in-radio': 3, 'construction-steady-hand': 4, 'ce-start': 1, 'ce-load-study-templates': 3, 'design-start': 1, 'design-cad-templates': 3 }); eq(TT.bought(many), 16); eq(TT.cost(many, NEXT), 2500, 'sixteen levels owned');
    // The price shown (cost), what the bank must hold (canBuy) and the price charged (buyUnlock) are one number, to the passing.
    many.bonusBank = 2499; eq(TT.canBuy(many, NEXT).ok, false); eq(TT.canBuy(many, NEXT).cost, 2500); eq(E.buyUnlock(many, NEXT).ok, false); eq(many.bonusBank, 2499, 'nothing taken');
    many.bonusBank = 2500; eq(TT.canBuy(many, NEXT).ok, true); const others = TT.nodes().map(function (n) { return n.id === NEXT ? '' : TT.cost(many, n.id); }).join(); eq(E.buyUnlock(many, NEXT).cost, 2500); eq(many.bonusBank, 0); eq(TT.nodes().map(function (n) { return n.id === NEXT ? '' : TT.cost(many, n.id); }).join(), others, 'every other price as before it'); eq(TT.bought(many), 16);
    const bank = s.bonusBank, r = E.buyUnlock(s, NEXT); eq(r.ok + ' ' + r.cost, 'true 2500'); eq(s.bonusBank, bank - 2500); eq(E.holdRules(s).next, true); eq(TT.cost(s, NEXT), null, 'one level');
    eq(TT.nodes().filter(function (n) { return n.fixedPrice; }).filter(function (n) { return n.kind !== 'tri'; }).map(function (n) { return n.id; }).join(), NEXT, 'no other upgrade has one'); eq(TT.price(s, 'ce-standing-intake', 0, true), 20250, 'the other side branch\'s end keeps the rule');
    // A run that bought it at the old price keeps it, and gets nothing back.
    const p = PM.save.parseSave(saveText(s)); eq(p.ok, true, p.reason); eq(p.envelope.state.tree.levels[NEXT], 1); eq(p.envelope.state.bonusBank, s.bonusBank);
  });
  test('tree: Tool Trailer gives 3% a level, the same upgrade on the other maps 4%; the text says so', function () {
    const at = { ce: 'ce-load-study-templates', design: 'design-cad-templates', permit: 'permit-form-library', construction: 'construction-tool-trailer', activation: 'activation-splice-kits' };
    TT.STAGES.forEach(function (st) { const per = st === 'construction' ? 3 : 4, n = TT.node(at[st]), l = {}; l[at[st]] = 2; eq(n.effect.type + n.effect.per, 'speed' + per); eq(TT.value(treeGame(null, l), st, 'speed'), 2 * per); eq(TT.effectText(n), TT.STAGE_NAMES[st] + ' works ' + per + '% faster per level.'); });
  });
  test('tree: holding bought before it moved: it works, shows as owned and goes on by level without Check-In Radio; nothing else opens', function () {
    const s = treeGame(null, { 'construction-start': 1, 'construction-tool-trailer': 1, 'construction-foreman-calls': 1, 'construction-steady-hand': 2, 'construction-next-in-line': 1 });
    eq(E.holdRules(s).perSecond + ' ' + E.holdRules(s).next, '3 true'); eq(TT.status(s, STEADY) + ' ' + TT.status(s, NEXT), 'buyable owned'); const n = TT.bought(s), bank = s.bonusBank, r = E.buyUnlock(s, STEADY); eq(r.ok, true, r.reason); eq(TT.level(s, STEADY), 3); eq(TT.bought(s), n + 1); eq(s.bonusBank, bank - r.cost);
    eq(TT.status(s, 'construction-check-in-radio') + ' ' + TT.status(s, 'construction-crew-app'), 'buyable locked');
    const only = treeGame(null, { 'construction-start': 1, 'construction-steady-hand': 1 }); eq(E.buyUnlock(only, NEXT).ok, true, 'Next in Line needs Steady Hand alone');
    const none = treeGame(null, { 'construction-start': 1, 'construction-tool-trailer': 1, 'construction-foreman-calls': 1 }); eq(TT.status(none, STEADY), 'locked'); eq(E.holdRules(none), null);
    const p = PM.save.parseSave(saveText(s)); eq(p.ok, true, p.reason); eq(p.migrated, false, 'the save format is 22.0\'s'); eq(JSON.stringify(p.envelope.state.tree), JSON.stringify(s.tree)); eq(p.envelope.state.bonusBank, s.bonusBank);
  });

  test('tree: unlock order (the node first, each unlock needs the one before it, both branches need the triangle before the split) and costs', function () {
    const s = treeGame();
    eq(TT.canBuy(s, 'ce-load-study-templates').ok, false, 'nothing before the node');
    eq(/Needs Capacity Desk/.test(TT.canBuy(s, 'ce-load-study-templates').reason), true);
    eq(TT.cost(s, 'ce-start'), 1000, 'node level 1: 1,000');
    eq(TT.cost(s, 'design-start'), 1000, 'every node 1,000 while nothing is bought');
    eq(E.buyUnlock(s, 'ce-start').ok, true);
    eq(TT.bought(s), 1);
    eq(TT.cost(s, 'design-start'), 1100, 'a second node: 1,000 x 1.1 (one level owned)');
    eq(TT.cost(s, 'ce-start'), 3300, 'node level 2: x3 (3,000 x 1.1)');
    eq(TT.cost(s, 'ce-load-study-templates'), 990, 'level 1 at position 0: 900 x 1.1');
    eq(TT.cost(s, 'ce-load-study-templates', 1), 1580, 'level 2: x1.6 (1,584, rounded to 10)');
    eq(TT.cost(s, 'ce-load-study-templates', 2), null, 'no level 3: a circle\'s cap is 2');
    eq(TT.price(s, 'ce-load-study-templates', 2), 2530, 'its price past the cap still follows the formula (2,534.4)');
    eq(TT.cost(s, 'ce-desk-follow-ups'), 1490, 'position 1: 900 x 1.5 x 1.1 = 1,485, rounded to 10');
    eq(TT.cost(s, 'ce-second-analyst'), 8910, 'a triangle: 4 x the level-1 price at its position (4 x 900 x 2.25 x 1.1)');
    eq(TT.cost(s, 'ce-capacity-lead'), 112770, 'an end: 10 x the level-1 price at its position (10 x 900 x 1.5^6 x 1.1)');
    eq(TT.cost(s, 'ce-post-mortem'), 50120, 'branch positions continue after the split: branch 2\'s end at position 4');
    eq(TT.cost(s, 'ce-desk-autopilot'), 990, 'line D starts at position 0 too');
    eq(TT.price(s, 'ce-post-mortem', 1), 80190, 'an end\'s level 2: x1.6 like any upgrade');
    const later = treeGame(null, { 'ce-start': 1, 'design-start': 1, 'permit-start': 1, 'construction-start': 1, 'activation-start': 1 });
    eq(TT.cost(later, 'ce-load-study-templates'), 1450, 'five levels bought: 900 x 1.1^5 = 1,449.5');
    eq(TT.cost(treeGame(null, { 'ce-start': 3 }), 'ce-load-study-templates'), 1200, 'every level counts: node level 3 is three owned (900 x 1.331)');
    eq(TT.cost(treeGame(null, { 'ce-start': 3 }), 'ce-start'), null, 'the node stops at level 3');
    eq(TT.canBuy(s, 'ce-desk-follow-ups').ok, false, 'Follow-Ups needs Templates');
    ownPath(s, 'ce-data-hygiene');
    eq(TT.canBuy(s, 'ce-calculated-risk').ok, false, 'branch 1 needs the triangle before the split');
    eq(TT.canBuy(s, 'ce-lessons-learned').ok, false, 'so does branch 2');
    s.tree.levels['ce-utilization-dashboard'] = 1;
    eq(TT.canBuy(s, 'ce-calculated-risk').ok && TT.canBuy(s, 'ce-lessons-learned').ok, true, 'both branches open with it');
    eq(TT.canBuy(s, 'ce-post-mortem').ok, false, 'branch 2\'s end needs branch 2\'s upgrade');
    ownPath(s, 'ce-war-room');
    eq(TT.canBuy(s, 'ce-post-mortem').ok, false, 'branch 1 does not open branch 2\'s end');
    eq(TT.canBuy(s, 'ce-desk-autopilot').ok, true, 'line D opens with the node');
    eq(TT.status(s, 'ce-capacity-lead'), 'locked', 'Build 16: the ten draft, token and perk ends are bought like any end'); eq(TT.canBuy(s, 'ce-capacity-lead').reason, 'Needs Capacity Planner first.');
    eq(TT.canBuy(s, 'ce-utilization-dashboard').ok, false, 'already unlocked');
    eq(TT.nodes().filter(function (n) { return n.kind === 'end'; }).length, 27, 'all 27 ends work, 25 of them with levels');
    eq(Object.keys(TT.END_OF).filter(function (k) { return ['draftCards', 'tokenBank', 'freeRerolls', 'designPerks', 'permitUpgrade', 'cityHall', 'reserve', 'weekCards', 'sOdds', 'champion'].indexOf(k) >= 0; })
      .map(function (k) { return TT.END_OF[k]; }).sort().join(), 'activation-activation-lead,activation-fiscal-close-champion,ce-capacity-lead,ce-long-range-plan,construction-construction-manager,construction-ribbon-cutting,design-design-lead,design-design-standards,permit-friends-at-city-hall,permit-permit-lead',
      'the ten draft, token and perk ends, one effect type each');
    eq(TT.count(s, 'ce').owned, Object.keys(s.tree.levels).filter(function (k) { return k.indexOf('ce-') === 0 && s.tree.levels[k] > 0; }).length);
    eq(TT.count(s, 'ce').total, 29, 'the tab reads x / 29'); eq(TT.count(s, 'design').total, 27);
  });

  test('tree: buying spends bonus passings, one level at a time up to the cap (the node and ends too), only at a quarter close', function () {
    const s = treeGame(null, null, 8000);
    eq(E.treeWindow(s).open, true, 'week 13 ready: the Q1 close'); eq(E.treeWindow(s).quarter, 1); eq(E.treeWindow(s).week, 12);
    let r = E.buyUnlock(s, 'ce-start');
    eq(r.ok, true); eq(r.cost, 1000); eq(r.level, 1); eq(s.bonusBank, 7000); eq(TT.level(s, 'ce-start'), 1);
    r = E.buyUnlock(s, 'ce-load-study-templates'); eq(r.level, 1); eq(r.cost, 990); eq(s.bonusBank, 6010);
    r = E.buyUnlock(s, 'ce-load-study-templates'); eq(r.level, 2); eq(r.cost, 1740, '900 x 1.6 x 1.1^2'); eq(s.bonusBank, 4270);
    r = E.buyUnlock(s, 'ce-load-study-templates'); eq(r.ok, false); eq(/level cap/.test(r.reason), true, 'at its cap (2/2)');
    r = E.buyUnlock(s, 'ce-start'); eq(r.ok, true); eq(r.level, 2); eq(r.cost, 3990, 'node level 2: 3,000 x 1.1^3'); eq(s.bonusBank, 280);
    eq(TT.cap(s, 'ce-load-study-templates'), 3, 'the node\'s level 2 raises Templates to 3');
    r = E.buyUnlock(s, 'ce-desk-follow-ups'); eq(r.ok, false); eq(/Needs 1,980 bonus passings; the bank has 280/.test(r.reason), true, r.reason); eq(s.bonusBank, 280, 'a refused buy spends nothing');
    // An end with levels: level 1, then level 2 at x1.6, then its cap.
    const e = treeGame(null, null, 1e9); ownPath(e, 'ce-lessons-learned');
    r = E.buyUnlock(e, 'ce-post-mortem'); eq(r.ok + ':' + r.level, 'true:1');
    const p2 = TT.cost(e, 'ce-post-mortem');
    r = E.buyUnlock(e, 'ce-post-mortem'); eq(r.ok + ':' + r.level + ':' + r.cost, 'true:2:' + p2);
    eq(TT.cap(e, 'ce-post-mortem'), 5, 'an end\'s cap is 2, + 3 from the triangle before it (owned on the way to it)');
    for (let i = 3; i <= 5; i++) eq(E.buyUnlock(e, 'ce-post-mortem').level, i);
    eq(E.buyUnlock(e, 'ce-post-mortem').ok, false, 'then it is at its cap');
    eq(E.buyUnlock(e, 'ce-utilization-dashboard').ok, false, 'a triangle is bought once');
    // Outside a close: view-only.
    s.bonusBank = 1e6;
    eq(E.startWeek(s, T0).ok, true);
    const w = E.treeWindow(s);
    eq(w.open, false); eq(w.quarter, 2); eq(w.week, 24, 'next close: Q2, after week 24');
    r = E.buyUnlock(s, 'ce-desk-follow-ups'); eq(r.ok, false); eq(r.reason, 'The tech tree opens at Q2 close (week 24).');
    const q = treeGame(); q.week = 12; eq(E.treeWindow(q).open, false, 'week 12 not played yet'); q.week = 14; eq(E.treeWindow(q).open, false, 'week 14: past the close');
    q.week = 37; eq(E.treeWindow(q).quarter, 3); q.week = 25; q.phase = 'draft'; eq(E.treeWindow(q).open, false, 'not during the draft');
  });

  test('tree: an empty tree changes nothing; the engine reads each owned effect (Capacity Engineering sample: speed, slot, clicks, issue work, issue chance, Risky odds)', function () {
    const s = treeGame([jd({ id: 'A' })]);
    const job = E.jobById(s, 'A');
    eq(E.speedBonus(s, job, 'ce'), 0); eq(E.stageSlots(s, 'ce'), PM.config.stages[0].slots);
    s.tree.levels['ce-start'] = 1;
    eq(E.speedBonus(s, job, 'ce'), 5, 'start node: +5%');
    s.tree.levels['ce-load-study-templates'] = 2;
    eq(E.speedBonus(s, job, 'ce'), 13, '+4% per level');
    s.tree.levels['ce-single-drop-path'] = 1;
    eq(E.speedBonus(s, job, 'ce'), 19, 'single-housing Jobs +6%');
    eq(E.speedBonus(s, job, 'design'), 0, 'only in its milestone');
    s.tree.levels['ce-second-analyst'] = 1;
    eq(E.stageSlots(s, 'ce'), PM.config.stages[0].slots + 1, 'Second Analyst: +1 slot');
    s.tree.levels['ce-desk-follow-ups'] = 2;
    eq(E.startWeek(s, T0).ok, true);
    near(E.followUpView(s, 'A').workDays, 0.01 * 1.2, 'clicks +10% per level', 1e-12);
    const tpl = PM.config.issues.templates.find(function (t) { return t.id === 'ce-survey-gap'; });
    const base = E.buildIssue(treeGame([jd({ id: 'A' })]), tpl, E.jobById(treeGame([jd({ id: 'A' })]), 'A'));
    s.tree.levels['ce-survey-margin'] = 2;
    s.tree.levels['ce-calculated-risk'] = 3;
    const iss = E.buildIssue(s, tpl, job);
    const risky = iss.options.find(function (o) { return o.kind === 'risky'; }), riskyBase = base.options.find(function (o) { return o.kind === 'risky'; });
    near(risky.chance, Math.min(Math.max(riskyBase.chance, 0.8), riskyBase.chance + 0.09), 'Calculated Risk: +3% per level', 1e-9);
    const days = function (o) { return o.consequences.join(' '); };
    assert(days(iss.options[0]) !== days(base.options[0]) || !/day/.test(days(base.options[0])), 'Survey Margin: the added work is 16% smaller: ' + days(iss.options[0]) + ' vs ' + days(base.options[0]));
    // Issue chance: Data Hygiene skips some issues, drawing from the issue stream only when owned.
    const run = function (lv) {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const g = treeGame([jd({ id: 'B', work: { ce: 50 } })], { 'ce-start': 1, 'ce-load-study-templates': 1, 'ce-survey-margin': 1, 'ce-data-hygiene': lv }, 0, { cfg: function (c) { c.seed = seed; c.issues.chance = 1; } });
        g.rng.issues = seed * 7919;
        E.startWeek(g, T0); E.syncClock(g, T0 + W(g));
        if (g.issue) n++;
      }
      return n;
    };
    const none = run(0), many = run(3);
    assert(many < none, 'Data Hygiene level 3: fewer CE issues (' + many + ' of 60 vs ' + none + ')');
  });

  test('tree: Design, Permitting, Construction and Activation samples (Risky losses, saved progress, crew no-show, missed window, sign-off pay, raw passings, Cutover Batch)', function () {
    // Design: Passing Protection shrinks a Risky loss's passings cost; Contingency Route removes it.
    const dTpl = PM.config.issues.templates.find(function (t) { return t.id === 'design-row-conflict'; });
    const fail = function (s) { const o = E.buildIssue(s, dTpl, E.jobById(s, 'D')).options.find(function (x) { return x.kind === 'risky'; }); return o.failure.effects.filter(function (e) { return e.type === 'passings'; }); };
    const dj = [jd({ id: 'D' })];
    const basePct = fail(treeGame(dj))[0].pct;
    assert(basePct < 0, 'the Risky loss costs passings (' + basePct + '%)');
    const prot = treeGame(dj); ownPath(prot, 'design-passing-protection'); prot.tree.levels['design-passing-protection'] = 4;
    near(fail(prot)[0].pct, basePct * 0.88, 'Passing Protection level 4: 12% less', 1e-9);
    const cont = treeGame(dj); ownPath(cont, 'design-contingency-route');
    eq(fail(cont).length, 0, 'Contingency Route: Design Risky losses never cost passings');
    // Permitting: Paperless Filing keeps all Permitting progress when a Job is sent back for more drawings.
    const pTpl = PM.config.issues.templates.find(function (t) { return t.id === 'permit-drawings'; });
    const sendBack = function (s) {
      const j = E.jobById(s, 'P');
      s.phase = 'running'; s.week = 14;
      ['ce', 'design'].forEach(function () { j.cur.progress = j.cur.work; });
      j.stage = 'permit'; j.cur = { work: 2, progress: 1.5, active: true }; j.work.permit = 2;
      const o = E.buildIssue(s, pTpl, j).options.find(function (x) { return x.kind === 'risky'; });
      o.failure.effects.forEach(function () {});
      s.issue = E.buildIssue(s, pTpl, j); s.issue.options.forEach(function (x) { if (x.kind === 'risky') x.chance = 0; });
      E.resolveIssue(s, s.issue.options.findIndex(function (x) { return x.kind === 'risky'; }), T0);
      return j;
    };
    const plainP = sendBack(treeGame([jd({ id: 'P', permit: true })]));
    eq(plainP.stage, 'design', 'a lost Risky sends the Job back to Design'); eq(plainP.permitKept, undefined, 'and keeps no Permitting progress');
    const paper = treeGame([jd({ id: 'P', permit: true })]); ownPath(paper, 'permit-paperless-filing');
    const pj = sendBack(paper);
    near(pj.permitKept, 1.5, 'Paperless Filing: all 1.5 days of Permitting progress kept', 1e-9);
    // Construction: Backup Crew shortens "Crew no-show"; Standby Crew makes it cost nothing.
    const cTpl = PM.config.issues.templates.find(function (t) { return t.id === 'cons-crew-no-show'; });
    const effs = function (s) { return E.buildIssue(s, cTpl, E.jobById(s, 'C')).options.map(function (o) { return o.kind === 'risky' ? o.failure.effects.concat(o.success.effects) : o.effects; }); };
    const cj = [jd({ id: 'C', housings: 2 })];
    const sumDays = function (list) { return list.reduce(function (a, l) { return a + l.reduce(function (b, e) { return b + (e.days || 0); }, 0); }, 0); };
    const cBase = sumDays(effs(treeGame(cj)));
    const backup = treeGame(cj); ownPath(backup, 'construction-backup-crew'); backup.tree.levels['construction-backup-crew'] = 2;
    near(sumDays(effs(backup)), Math.round(cBase * 0.8 * 100) / 100, 'Backup Crew level 2: delays 20% shorter', 0.05);
    const standby = treeGame(cj); ownPath(standby, 'construction-standby-crew');
    eq(effs(standby).every(function (l) { return l.length === 0; }), true, 'Standby Crew: "Crew no-show" never costs anything');
    // Activation: Standing Window keeps the slot when a maintenance window is missed.
    const aTpl = PM.config.issues.templates.find(function (t) { return t.id === 'act-window-missed'; });
    const slots = function (s) { return E.buildIssue(s, aTpl, E.jobById(s, 'A')).options.some(function (o) { return (o.effects || o.failure.effects.concat(o.success.effects)).some(function (e) { return e.type === 'slot'; }); }); };
    eq(slots(treeGame([jd({ id: 'A' })])), true, 'the missed window costs a slot');
    const sw = treeGame([jd({ id: 'A' })]); ownPath(sw, 'activation-standing-window');
    eq(slots(sw), false, 'Standing Window: never costs a slot');
    // Sign-off pay (Construction's Build Pay), raw passings (Activation's Subscriber Count) and Cutover Batch, paid at settlement.
    const pay = treeGame([jd({ id: 'X', housings: 2, passings: 200 }), jd({ id: 'Y', housings: 1, passings: 100 })]);
    ownPath(pay, 'construction-build-pay'); pay.tree.levels['construction-build-pay'] = 2;
    pay.tree.levels['activation-subscriber-count'] = 3; // effects read owned levels; the order is the shop's rule
    eq(E.startWeek(pay, T0).ok, true); E.syncClock(pay, T0 + W(pay)); if (pay.phase === 'friday') E.endWeek(pay);
    const st = pay.settlements[pay.settlements.length - 1];
    const lx = st.lines.find(function (l) { return l.jobId === 'X'; }), ly = st.lines.find(function (l) { return l.jobId === 'Y'; });
    eq(lx.raw, 206, 'Subscriber Count level 3: +3% raw passings (200 -> 206)'); eq(ly.raw, 103);
    eq(lx.bonuses.filter(function (b) { return b.kind === 'tree'; }).map(function (b) { return b.amount; }).join(), '30', 'Build Pay level 2: 30 bonus passings for a 2-housing Job');
    eq(ly.bonuses.length, 0, 'a single-housing Job earns no sign-off pay');
    eq(E.bonusBySource(st).tree, 30);
    const cut = treeGame([jd({ id: 'X', passings: 200 }), jd({ id: 'Y', passings: 100 })]); ownPath(cut, 'activation-cutover-batch');
    eq(E.startWeek(cut, T0).ok, true); E.syncClock(cut, T0 + W(cut)); if (cut.phase === 'friday') E.endWeek(cut);
    const cst = cut.settlements[cut.settlements.length - 1];
    const cb = cst.weeklyBonuses.find(function (b) { return b.tree; });
    eq(cb && cb.amount, 15, 'Cutover Batch: two Jobs cleared on the same workday pay 5% of their passings (10 + 5)');
    eq(E.bonusBySource(cst).tree, 15); eq(cst.bonusPassings, 15);
  });

  test('tree: Lessons Learned and Post-Mortem wait for the next Job / issue after a Capacity Engineering Risky loss; Risk Register pays Risky wins at the settlement', function () {
    const s = treeGame([jd({ id: 'A', work: { ce: 50 } }), jd({ id: 'B', work: { ce: 50 } })], null, 0, { slots: { ce: 1 } });
    ownPath(s, 'ce-post-mortem'); s.tree.levels['ce-lessons-learned'] = 2; ownPath(s, 'ce-risk-register');
    eq(E.startWeek(s, T0).ok, true);
    const tpl = PM.config.issues.templates.find(function (t) { return t.id === 'ce-survey-gap'; });
    const roll = function (win) {
      s.issue = E.buildIssue(s, tpl, E.jobById(s, 'A'));
      const i = s.issue.options.findIndex(function (o) { return o.kind === 'risky'; });
      s.issue.options[i].chance = win ? 1 : 0;
      return E.resolveIssue(s, i, T0);
    };
    roll(false);
    eq(s.tree.flags['lessons:ce'], 20, 'Lessons Learned level 2 waits: +20%'); eq(s.tree.flags['postMortem:ce'], 0.5, 'Post-Mortem waits (level 1: the issue costs half)');
    const b = E.jobById(s, 'B'); b.cur.active = false; b.started = {};
    E.jobById(s, 'A').stage = 'design'; E.jobById(s, 'A').cur = { work: 1, progress: 0, active: false };
    E.syncClock(s, T0 + 1);
    eq(b.treeBoost && b.treeBoost.ce, 20, 'the next Job to start CE gets it'); eq(s.tree.flags['lessons:ce'], undefined, 'once');
    eq(E.speedBonus(s, b, 'ce') >= 20, true);
    s.issue = null;
    const s2 = clone(s); delete s2.tree.flags['postMortem:ce'];
    const full = E.buildIssue(s2, tpl, E.jobById(s2, 'B'));
    s.issuePlan = { atMs: s.simMs }; s.config.issues.chance = 1;
    const half = E.buildIssue(s, tpl, b);
    eq(half.postMortem, true); eq(half.treeNotes[0], 'Post-Mortem: this issue costs half.');
    const d0 = full.options[0].effects.concat(full.options[1].failure ? full.options[1].failure.effects : []).map(function (e) { return e.days || 0; });
    const d1 = half.options[0].effects.concat(half.options[1].failure ? half.options[1].failure.effects : []).map(function (e) { return e.days || 0; });
    d0.forEach(function (d, i) { near(d1[i], Math.round(d * 0.5 * 100) / 100, 'cost ' + i + ' halved', 1e-9); });
    roll(true); roll(true);
    const pending = s.tree.pending.map(function (p) { return p.amount; }).join();
    eq(pending, '150,150', 'Risk Register: each Risky win pays 150, waiting for the settlement');
  });

  test('tree: the tree and the bonus bank carry over to Year 2; a missed year ends the Project and a New Run starts with an empty tree', function () {
    const c = testCfg([jd({ id: 'LONG', housings: 2, passings: 500, work: { ce: 1000 } })]); c.weeksPerMonth = 1;
    c.months = c.months.map(function (m) { return { name: m.name, target: 1000 }; });
    c.tree.closeWeeks = [3, 6, 9, 12];
    const s = E.createGame(c); s.tokens = 2;
    playShortYear(s, [1100, 1000, 1000], 10);
    eq(E.treeWindow(s).open, false, 'week 3 settled, its draft not taken yet');
    eq(E.continueToNextMonth(s).ok, true, 'continue'); eq(E.pickCard(s, 0).ok, true, 'draft pick');
    eq(E.treeWindow(s).open, true, 'week 4 ready: Q1 close'); s.bonusBank += 5000;
    eq(E.buyUnlock(s, 'design-start').ok, true, 'buy the start node'); eq(E.buyUnlock(s, 'design-cad-templates').ok, true, 'buy an upgrade');
    const bank = s.bonusBank;
    playShortYear(s, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1500], 0);
    eq(E.fiscalYearView(s).won, true, 'Year 1 won');
    const w = E.treeWindow(s);
    eq(w.open && w.yearEnd && w.quarter === 4 && w.week === 12, true, 'the won year\'s result is the Q4 close');
    const yb = E.buyUnlock(s, 'design-cad-templates');
    eq(yb.ok, true, 'buying at the year-end close: ' + yb.reason);
    const levels = JSON.stringify(s.tree.levels), after = s.bonusBank;
    assert(after + yb.cost > bank, 'month payouts added to the bank (the buy aside)');
    eq(E.startNextYear(s).ok, true, 'Start Year 2');
    eq(JSON.stringify(s.tree.levels), levels, 'every unlock and level carries over'); eq(s.bonusBank, after, 'so does the bank');
    eq(E.speedBonus(s, E.jobById(s, 'LONG'), 'design'), 13, 'and keeps working in Year 2 (5 + 2 x 4)');
    eq(E.treeWindow(s).open, false, 'Year 2 week 1: closed until its Q1 close');
    // A missed year: no Year 2, and a New Run starts from nothing.
    const m = E.createGame(c); m.tree.levels['ce-start'] = 1; m.bonusBank = 999;
    playShortYear(m, [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100], 0);
    eq(E.fiscalYearView(m).won, false);
    eq(E.treeWindow(m).open, false, 'a missed year has no Q4 close'); eq(E.treeWindow(m).missed, true);
    eq(E.startNextYear(m).ok, false, 'a missed year ends the Project (tree and bank with it)');
    const fresh = E.newRun(c, { seed: 5 });
    eq(JSON.stringify(fresh.tree.levels), '{}', 'New Run: an empty tree'); eq(fresh.bonusBank, 0, 'and an empty bank');
  });

  test('save: a Build 12 (v3) save migrates to Build 13 (v4) with an empty tech tree and the bonus bank kept; tree levels are validated', function () {
    const s = treeGame(null, { 'ce-start': 1 }, 4321);
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 3; e.build = '12'; e.run.build = '12'; delete e.state.tree; delete e.state.config.tree; delete e.ui.treeSeen;
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.migrated, true); eq(p.fromVersion, 3); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '12', 'the run keeps its build');
    eq(JSON.stringify(p.envelope.state.tree), JSON.stringify(TT.create()), 'an empty tree'); eq(p.envelope.state.bonusBank, 4321, 'the bank is kept');
    eq(JSON.stringify(p.envelope.state.config.tree), JSON.stringify(PM.config.tree), 'the tree rules from Build 13');
    const L = PM.save.loadEnvelope(p.envelope, 0);
    eq(E.treeWindow(L.state).open, true); eq(E.buyUnlock(L.state, 'ce-start').ok, true, 'the migrated game can buy');
    const bad = JSON.parse(saveText(s)); bad.state.tree.levels['ce-nope'] = 1;
    eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'an unknown unlock is rejected');
    const two = JSON.parse(saveText(s)); two.state.tree.levels['ce-utilization-dashboard'] = 2;
    eq(PM.save.parseSave(JSON.stringify(two)).ok, false, 'a triangle above level 1 is rejected');
    const nodeLv = JSON.parse(saveText(s)); nodeLv.state.tree.levels['ce-start'] = 2;
    eq(PM.save.parseSave(JSON.stringify(nodeLv)).ok, true, 'the node has levels (Build 15)');
    const ui = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, RUN_META, { treeSeen: 'y1q1' }, SAVE_AT)));
    eq(ui.envelope.ui.treeSeen, 'y1q1', 'the last close whose tree opened on its own is saved');
  });

  if (typeof module === 'object' && module.exports) test('release: index.html loads styles.css and every src script with ?v=RELEASE; RELEASE is BUILD.N for the current build', function () {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const rel = /window\.IDLEPM_RELEASE = '([^']+)'/.exec(html);
    assert(rel, 'index.html sets window.IDLEPM_RELEASE');
    assert(new RegExp('^' + PM.save.BUILD + '\\.\\d+$').test(rel[1]), 'the release (' + rel[1] + ') is BUILD.N for Build ' + PM.save.BUILD);
    eq((html.match(/IDLEPM_RELEASE = /g) || []).length, 1, 'the release is set in one place');
    const files = JSON.parse(/window\.IDLEPM_FILES = (\[[^\]]*\])/.exec(html)[1].replace(/'/g, '"'));
    const src = fs.readdirSync(path.join(root, 'src')).filter(function (f) { return /\.js$/.test(f); }).map(function (f) { return f.replace(/\.js$/, ''); });
    eq(files.slice().sort().join(), src.sort().join(), 'the loader lists every script in src/');
    eq(files[files.length - 1], 'ui', 'ui.js runs last');
    // Nothing is loaded around the release: no plain <script src> or <link href> in the page.
    const plain = html.replace(/document\.write\([^;]*;/g, '');
    assert(!/<script[^>]*\ssrc=/i.test(plain) && !/<link[^>]*\shref=/i.test(plain), 'every script and stylesheet goes through the versioned loader');
    assert(/styles\.css\?v=' \+ window\.IDLEPM_RELEASE/.test(html) && /\.js\?v=' \+ window\.IDLEPM_RELEASE/.test(html), 'the stylesheet and the scripts carry ?v=RELEASE');
  });
  // ---------- release 13.1: the issue result stamp and the look (presentation only) ----------
  test('issue result: the stamp word and the one announcement for a Safe choice, a Risky win and a Risky loss', function () {
    const F = PM.feedback;
    const rec = function (kind, success, cons) { return { outcome: { kind: kind, success: success, label: 'x', consequences: cons } }; };
    const safe = F.issueStamp(rec('safe', true, ['+1 day of Design work.']));
    eq(safe.kind + ' ' + safe.word, 'filed FILED');
    eq(safe.say, 'Filed: +1 day of Design work.');
    const win = F.issueStamp(rec('risky', true, []));
    eq(win.kind + ' ' + win.word + ' / ' + win.say, 'approved APPROVED / Approved: no delay.');
    const loss = F.issueStamp(rec('risky', false, ['+1.5 days of Construction work.', 'Passings 250 -> 213 (-15%).']));
    eq(loss.kind + ' ' + loss.word, 'denied DENIED');
    eq(loss.say, 'Denied: +1.5 days of Construction work. Passings 250 -> 213 (-15%).');
    // Build 14: an ability that settled the issue stamps its name; Second Look's new roll says so.
    const ab = function (ability, kind, success, cons, stage) { const r = rec(kind, success, cons); r.outcome.ability = ability; r.stage = stage; return F.issueStamp(r); };
    const esc = ab('escalate', 'ability', true, ['+0.25 days of Capacity Engineering work.'], 'ce');
    eq(esc.kind + ' ' + esc.word + ' ' + esc.ms, 'ability ESCALATE ce'); eq(esc.say, 'Escalated: +0.25 days of Capacity Engineering work.');
    const rb = ab('rollback', 'risky', false, ['Rollback: the added work was undone.'], 'activation');
    eq(rb.word + ' / ' + rb.say, 'ROLLBACK / Rolled back: the added work was undone.');
    eq(ab('emergency-locate', 'ability', null, ['This issue costs nothing.'], 'construction').say, 'Emergency Locate: this issue costs nothing.');
    const sl = ab('second-look', 'risky', true, [], 'design');
    eq(sl.kind + ' ' + sl.word + ' / ' + sl.say, 'approved APPROVED / Second Look, approved: no delay.');
  });
  test('config.ui: the result timings are presentation only, so never part of a run, a save or the state hash', function () {
    const ui = PM.config.ui;
    eq(ui.stampMs, 250); eq(ui.stampFadeMs, 150);
    eq(ui.resultHoldMs, undefined, 'Build 14.0: the result waits for Continue, no hold time');
    assert(Object.keys(PM.config).indexOf('ui') < 0 && JSON.stringify(PM.config).indexOf('stampFadeMs') < 0, 'not enumerable, so not copied');
    const s = E.newRun(PM.config, { seed: 4 });
    assert(!('ui' in s.config), 'a new run carries no ui block');
    assert(Object.isFrozen(ui), 'read-only');
  });
  if (typeof module === 'object' && module.exports) test('look tokens: the milestone colours and the stamp colours agree in tokens.json, tokens.css and styles.css; the inline ink mask is assets/ink.png', function () {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
    const want = { 'ms-cap': '#5AB8FF', 'ms-des': '#B8E86A', 'ms-per': '#FF8FC0', 'ms-con': '#FFB547', 'ms-act': '#39F2C3', deny: '#FF6B7A', filed: '#C9B6FF' };
    const json = JSON.parse(fs.readFileSync(path.join(root, 'design/tokens.json'), 'utf8')).color.tokens;
    const tcss = fs.readFileSync(path.join(root, 'design/tokens.css'), 'utf8'), css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    Object.keys(want).forEach(function (k) {
      const t = json.filter(function (x) { return x.name === k; });
      eq(t.length === 1 && t[0].value.toUpperCase(), want[k], k + ' in tokens.json');
      [['tokens.css', tcss], ['styles.css', css]].forEach(function (f) {
        const m = new RegExp('--' + k + ':\\s*(#[0-9A-Fa-f]{6})').exec(f[1]);
        eq(m && m[1].toUpperCase(), want[k], k + ' in ' + f[0]);
      });
    });
    const ink = /--ink-mask: url\("data:image\/png;base64,([A-Za-z0-9+/=]+)"\)/.exec(css);
    assert(ink, 'styles.css carries the ink mask inline');
    eq(ink[1], fs.readFileSync(path.join(root, 'assets/ink.png')).toString('base64'), 'the inline mask is assets/ink.png (run node assets/make-textures.js)');
    assert(fs.existsSync(path.join(root, 'assets/grain.png')), 'the grain tile is committed');
  });
  // The phone condition (design/phone.md) is defined once for the code (PHONE_RULES in src/viewport.js) and once for the
  // layout (the media query of styles.css's phone block); both must be the same text, so the two can never disagree.
  // Node only (it reads the files).
  if (typeof module === 'object' && module.exports) test('phone condition: styles.css\'s phone block uses exactly the PHONE_QUERY of viewport.js, and nothing else checks for a phone', function () {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
    const vp = fs.readFileSync(path.join(root, 'src', 'viewport.js'), 'utf8');
    const block = /const PHONE_RULES = \[([\s\S]*?)\];/.exec(vp);
    assert(block, 'viewport.js defines PHONE_RULES');
    const rules = []; block[1].replace(/\['([a-z-]+)', '([^']+)'\]/g, function (m, name, q) { rules.push([name, q]); return m; });
    eq(rules.map(function (r) { return r[0]; }).join(), 'width,touch-portrait', 'the two rules, in order');
    eq(rules[0][1], '(max-width: 600px)', 'width: 600px or less');
    eq(rules[1][1], '(pointer: coarse) and (orientation: portrait) and (max-width: 760px)', 'touch-portrait: an upright touch screen up to 760px');
    const query = rules.map(function (r) { return r[1]; }).join(', ');
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    const phone = /---------- phone \([\s\S]*?\*\/[\s\S]*?@media ([^{]+)\{/.exec(css);
    assert(phone, 'styles.css has the phone block');
    eq(phone[1].trim(), query, 'the phone block\'s media query is PHONE_QUERY');
    eq((css.match(/@media[^{]*max-width: 600px/g) || []).length, 1, 'no other media query checks the phone width');
    const info = '@media (pointer: coarse) { .tile-info { display: block; } }'; // the "i" of a working tile (Build 22) is about the pointer, not the layout
    eq((css.replace(info, '').match(/@media[^{]*pointer: coarse/g) || []).length, 1, 'no other media query checks for touch');
    // The code asks viewport.js; no script has its own width or pointer query.
    fs.readdirSync(path.join(root, 'src')).forEach(function (f) {
      if (f === 'viewport.js' || !/\.js$/.test(f)) return;
      const s = fs.readFileSync(path.join(root, 'src', f), 'utf8');
      assert(!/matchMedia\([^)]*(width|pointer|orientation)/.test(s), f + ' asks viewport.js for the phone layout, not its own media query');
    });
  });
  // A version-2 save as Builds 10-11 wrote it, made from a Build 12 game: goal credit instead of bonus passings (goal
  // credit = raw + the Build 11 card bonuses, recomputed here at the Build 11 values), Build 11 card texts and values, the
  // Build 11 click value, no year or bonus bank; months MET on goal credit. Sign-offs become Build 11 milestone credits.
  const B11 = {
    milestone: { tiers: { C: 5, B: 10, A: 15, S: 25 }, text: '+{v} goal credit for each multi-housing Job that completes {stage}. Paid at settlement only if the Job clears.' },
    fiscal: { 'same-hub-same-night': { effects: [{ type: 'pairBonus', mult: 1.5 }], text: 'x1.5 combined goal credit for the first pair of same-hub Jobs settled in a week.' },
      'strong-finish': { effects: [{ type: 'weeklyBonus', minJobs: 3, mult: 1.2 }], text: 'x1.2 weekly goal credit.' } }
  };
  // A saved run put on the week of Build 18 and before (60 game seconds, speeds 1, 1.5, 3 and 5, 0.004 a click), as every
  // older save has it: the reverse of the version 9 -> 10 step. Changes the envelope's state in place.
  function olden(e, speed) {
    const st = e.state, half = function (o, keys) { if (o) keys.forEach(function (k) { if (typeof o[k] === 'number') o[k] /= 2; }); };
    st.config.weekSeconds /= 2; st.config.timeSpeeds = [1, 1.5, 3, 5]; st.timeSpeed = speed || 1;
    if (st.config.followUp) st.config.followUp.workDaysPerClickAt1x = 0.004;
    half(st, ['simMs', 'reserveCheckMs']);
    Object.keys(st.schedule || {}).forEach(function (w) { st.schedule[w].forEach(function (b) { half(b, ['atMs']); }); });
    st.jobs.forEach(function (j) { half(j, ['arrivedAbs', 'enteredAbs', 'clearedAtMs']); Object.keys(j.cardFlags || {}).forEach(function (f) { if (/^handoff:/.test(f)) half(j.cardFlags, [f]); }); });
    st.tempMods.forEach(function (m) { half(m, ['untilAbs', 'fromAbs', 'leftMs', 'fromLeftMs']); });
    [st.issuePlan, st.weekPlan, st.nextIssuePlan, st.issue, st.lastIssueResult].concat(st.issueLog).forEach(function (x) { half(x, ['atMs']); });
    if (st.abilities) { half(st.abilities.auto, ['next']); st.abilities.log.forEach(function (x) { half(x, ['simMs']); }); }
    if (st.stats && typeof st.stats.sim === 'object') {
      const m = st.stats.sim; half(m, ['ms']); Object.keys(m.stages).forEach(function (id) { half(m.stages[id], ['busy', 'avail', 'queue']); });
      m.runMsBySpeed = { 1: m.runMsBySpeed.slow, 1.5: m.runMsBySpeed.medium, 3: m.runMsBySpeed.fast, 5: 0 };
    }
    return e;
  }
  function asV9(s, speed) { const e = olden(JSON.parse(saveText(s)), speed); e.version = 9; e.build = '18'; e.run.build = '18'; return e; }
  function asV2(s, build) {
    const e = JSON.parse(saveText(s)), st = e.state;
    olden(e); e.version = 2; e.build = '11'; e.run.build = build || '11';
    st.config.cardFamilies.forEach(function (f) {
      if (f.mechanic === 'milestoneCredit') { f.tiers = clone(B11.milestone.tiers); f.text = B11.milestone.text; }
      if (B11.fiscal[f.id]) { f.effects = clone(B11.fiscal[f.id].effects); f.text = B11.fiscal[f.id].text; }
    });
    st.config.followUp = { workDaysPerClick: 0.04 }; delete st.config.years;
    delete st.config.tree; delete st.tree; delete e.ui.treeSeen; // Build 13 additions
    ['year', 'bonusBank', 'pastYears', 'yearStartTokens'].forEach(function (k) { delete st[k]; });
    const credit = function (x) { return x.rawPassings + Math.round(x.bonusPassings / 4); }; // stand-in Build 11 bonus credit
    st.settlements = st.settlements.map(function (x) {
      return { week: x.week, cardsInEffect: x.cardsInEffect, rawPassings: x.rawPassings, jobLevelCredit: credit(x), bonusCredit: credit(x) - x.rawPassings, goalCredit: credit(x),
        lines: x.lines.map(function (l) { return { jobId: l.jobId, name: l.name, hub: l.hub, raw: l.raw, credit: l.raw + Math.round(l.bonus / 4), bonuses: l.bonuses.map(function (b) { return { label: b.label }; }) }; }),
        weeklyBonuses: x.weeklyBonuses.map(function (b) { return { cardId: b.cardId, label: b.label, applied: b.applied, reason: b.reason }; }), notApplied: x.notApplied };
    });
    const month = function (r) {
      const o = clone(r); delete o.bonusPassings; delete o.payout; delete o.bankAfter;
      o.goalCredit = r.rawPassings + Math.round((r.bonusPassings - r.payout) / 4); o.met = o.goalCredit >= r.target;
      o.weeks = r.weeks.map(function (w) { return { week: w.week, rawPassings: w.rawPassings, goalCredit: w.rawPassings + Math.round(w.bonusPassings / 4) }; });
      return o;
    };
    st.monthResults = st.monthResults.map(month);
    if (st.recap) st.recap = month(st.recap);
    ['totals', 'runTotals'].forEach(function (k) { st[k] = { rawPassings: st[k].rawPassings, goalCredit: st[k].rawPassings + Math.round(st[k].bonusPassings / 4) }; });
    st.jobs.forEach(function (j) { j.milestoneCredits = j.signOffs.map(function (m) { return { label: m.label, credit: m.bonus / 4, stage: m.stage }; }); delete j.signOffs; });
    return e;
  }
  // A version-1 save exactly as Build 9 wrote it: no state.stats; run.build only from late Build 9 on.
  function asV1(s, build) {
    const e = asV2(s);
    e.version = 1; e.build = '9'; delete e.state.stats;
    if (build === undefined) delete e.run.build; else e.run.build = build;
    return e;
  }
  test('save: run metadata records the build the run started in (Build 27), kept when continued (a Build 10 run stays Build 10); older saves without it load as "unknown"', function () {
    const s = E.newRun(uiCfg(), { seed: 21, weekSeconds: 60 });
    E.pickOpening(s, 0);
    eq(PM.save.BUILD, '27', 'current build'); eq(PM.save.VERSION, 17, 'format version');
    const meta = Object.assign({}, RUN_META, { build: PM.save.BUILD });
    const p = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, meta, null, SAVE_AT)));
    eq(p.ok, true, p.reason); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '27');
    const L = PM.save.loadEnvelope(p.envelope, 0);
    eq(L.run.build, '27', 'continued run keeps it');
    eq(PM.save.parseSave(PM.save.stringify(PM.save.makeSave(L.state, L.run, null, SAVE_AT))).envelope.run.build, '27', 'and saves it again unchanged');
    const old = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, Object.assign({}, RUN_META, { build: '10' }), null, SAVE_AT)));
    eq(PM.save.loadEnvelope(old.envelope, 0).run.build, '10', 'a run started in Build 10 keeps Build 10 when continued in Build 22');
    const q = PM.save.parseSave(JSON.stringify(asV1(s)));
    eq(q.ok, true, q.reason); eq(q.migrated, true); eq(q.envelope.run.build, 'unknown', 'a save from before the field');
    eq(PM.save.summarize(q.envelope).build, 'unknown');
    eq(PM.save.loadEnvelope(q.envelope, 0).run.build, 'unknown', 'kept as unknown when continued');
    eq(PM.save.parseSave(JSON.stringify(Object.assign({}, p.envelope, { run: Object.assign({}, p.envelope.run, { build: 9 }) }))).ok, false, 'a non-text build is rejected');
  });

  test('save: a v1 (Build 9) save migrates to v2: counted stats "not tracked", stats rebuildable from the saved game filled in, build kept', function () {
    const NT = PM.stats.NOT_TRACKED;
    const s = savePlayYear(6, { weeks: 6 }).state;
    const p = PM.save.parseSave(JSON.stringify(asV1(s, '9')));
    eq(p.ok, true, p.reason); eq(p.migrated, true); eq(p.fromVersion, 1); eq(p.envelope.version, 17, 'v1 -> v2 -> ... -> v16 -> v17');
    eq(p.envelope.run.build, '9', 'a migrated run keeps its original build');
    const L = PM.save.loadEnvelope(p.envelope, 0);
    ['sim', 'perks', 'input', 'feats'].forEach(function (k) { eq(L.state.stats[k], NT, k + ' not tracked (not zero)'); });
    const snap = PM.stats.snapshot(L.state, E), full = PM.stats.snapshot(s, E);
    [snap.stages, snap.clicks, snap.perks.log, snap.time.runSecBySpeed, snap.time.visibleSec, snap.time.pauses].forEach(function (v, i) { eq(v, NT, 'not tracked #' + i); });
    // Bonus passings did not exist before Build 12: the migrated game starts with none; everything else is rebuilt exactly.
    const noBonus = function (d) { const o = clone(d); ['bonus', 'yearBonus', 'bank', 'bonusBySource'].forEach(function (k) { delete o[k]; }); return o; };
    eq(JSON.stringify(noBonus(snap.delivery)), JSON.stringify(noBonus(full.delivery)), 'delivery rebuilt exactly from the saved game (bonus aside)');
    ['jobs', 'issues'].forEach(function (k) { eq(JSON.stringify(snap[k]), JSON.stringify(full[k]), k + ' rebuilt exactly from the saved game'); });
    ['tokensEarned', 'tokensSpent', 'oneShotsUsed', 'loadout'].forEach(function (k) { eq(JSON.stringify(snap.perks[k]), JSON.stringify(full.perks[k]), k); });
    // Play continues normally; the untracked groups never start counting part-way (that would look like a full count).
    eq(E.startWeek(L.state, T0).ok, true); E.syncClock(L.state, T0 + 20000);
    eq(L.state.stats.sim, NT); eq(L.state.stats.input, NT);
    const again = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(L.state, L.run, null, SAVE_AT)));
    eq(again.ok, true, again.reason); eq(again.migrated, false); eq(again.envelope.state.stats.perks, NT);
    // A later version plugs another step into the same table; a missing step is reported, never guessed.
    const v8 = Object.assign({}, PM.save.MIGRATIONS, { 7: function (e) { e = PM.save.MIGRATIONS[7](e); e.history2 = { tracked: false }; return e; } });
    const p8 = PM.save.parseSave(JSON.stringify(asV1(s, '9')), { version: 8, migrations: v8 });
    eq(p8.ok, true, p8.reason); eq(p8.envelope.version, 8); eq(p8.envelope.history2.tracked, false);
    eq(PM.save.parseSave(JSON.stringify(asV1(s, '9')), { version: PM.save.VERSION + 1, migrations: v8 }).ok, false, 'missing step');
  });

  test('save: a Build 11 (v2) save migrates to Build 12 (v3): progress kept, goal credit dropped, bank 0, Year 1, MET on raw, rules updated', function () {
    const s = savePlayYear(6, { weeks: 6, plain: true }).state;
    const e = asV2(s);
    const live = e.state.jobs.find(function (j) { return j.stage !== 'cleared'; });
    live.milestoneCredits = [{ label: 'Build Complete Bonus', credit: 25, stage: 'construction' }, { label: 'Design Approval Bonus', credit: 10, stage: 'design' }];
    const jan = e.state.monthResults[0];
    jan.goalCredit = jan.rawPassings >= jan.target ? jan.target - 1 : jan.target + 500; jan.met = jan.goalCredit >= jan.target; // MET disagrees with raw
    assert(/goalCredit/.test(JSON.stringify(e)), 'fixture has goal credit');
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.migrated, true); eq(p.fromVersion, 2); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '11', 'the run keeps its build');
    const st = p.envelope.state;
    assert(!/goalCredit|milestoneCredits|jobLevelCredit|bonusCredit/.test(JSON.stringify(st)), 'no goal credit left anywhere');
    eq(st.year, 1); eq(st.bonusBank, 0); eq(st.pastYears.length, 0);
    eq(st.totals.rawPassings, s.totals.rawPassings, 'month raw kept'); eq(st.totals.bonusPassings, 0); eq(st.runTotals.rawPassings, s.runTotals.rawPassings, 'year raw kept');
    eq(st.settlements.length, s.settlements.length); st.settlements.forEach(function (x, i) { eq(x.rawPassings, s.settlements[i].rawPassings); eq(x.bonusPassings, 0); eq(x.migrated, true); });
    eq(st.monthResults[0].met, s.monthResults[0].rawPassings >= s.monthResults[0].target, 'MET recomputed on raw');
    eq(st.monthResults[0].payout, 0, 'no retroactive payout'); eq(st.monthResults[0].rawPassings, s.monthResults[0].rawPassings);
    eq(JSON.stringify(st.jobs.find(function (j) { return j.id === live.id; }).signOffs.map(function (m) { return m.bonus; })), '[100,40]', 'pending sign-offs at the Build 12 values (x4)');
    ['same-hub-same-night', 'strong-finish', 'design-milestoneCredit'].forEach(function (id) {
      eq(JSON.stringify(st.config.cardFamilies.find(function (f) { return f.id === id; })), JSON.stringify(PM.save.cards19().find(function (f) { return f.id === id; })), id + ': Build 12 rule (Design\'s by housings until the next year, Build 20)');
    });
    eq(JSON.stringify(st.config.followUp), JSON.stringify(PM.config.followUp)); eq(JSON.stringify(st.config.years), JSON.stringify(PM.config.years));
    eq(JSON.stringify(st.config.months), JSON.stringify(s.config.months), 'base goals unchanged');
    eq(JSON.stringify(st.equipped), JSON.stringify(s.equipped)); eq(st.tokens, s.tokens); eq(JSON.stringify(st.rng), JSON.stringify(s.rng)); eq(st.week, s.week);
    // It plays on: the rest of the month settles and closes with a payout into the bank.
    const L = PM.save.loadEnvelope(p.envelope, 0);
    eq(L.state.jobs.find(function (j) { return j.id === live.id; }).signOffs.length, 2);
    let t = T0, guard = 0;
    const closed = L.state.monthResults.length;
    while (L.state.monthResults.length === closed && guard++ < 20) {
      if (L.state.phase === 'draft') { eq(E.skipDraft(L.state).ok || E.pickCard(L.state, 0, L.state.equipped[0] && L.state.equipped[0].familyId).ok, true); continue; }
      if (L.state.phase === 'ready') E.startWeek(L.state, t);
      if (L.state.phase === 'running' && L.state.paused) E.resume(L.state, t);
      while (L.state.phase === 'running') { t += 3000; E.syncClock(L.state, t); if (L.state.issue) E.resolveIssue(L.state, 0, t); }
      if (L.state.phase === 'friday') E.endWeek(L.state);
    }
    const r = L.state.monthResults[closed];
    assert(r, 'February closed'); eq(r.bankAfter, L.state.bonusBank);
    eq(r.payout, Math.max(0, r.rawPassings - r.target)); eq(r.met, r.rawPassings >= r.target);
    eq(L.state.bonusBank, L.state.runTotals.bonusPassings, 'bank built from Build 12 play only');
    const again = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(L.state, L.run, null, SAVE_AT)));
    eq(again.ok, true, again.reason); eq(again.migrated, false);
  });

  test('save: Build 11 saves made at a month close and at the year-end recap migrate with the recap still linked to its month result', function () {
    let saved = null;
    savePlayYear(6, { weeks: 8, plain: true, at: function (label, s) { if (!saved && label === 'month-close') saved = asV2(s); } });
    assert(saved && saved.state.recap, 'a month-close checkpoint with its recap');
    const check = function (e, what) {
      eq(e.state.recap.goalCredit, e.state.monthResults[e.state.monthResults.length - 1].goalCredit, what + ': fixture');
      const p = PM.save.parseSave(JSON.stringify(e));
      eq(p.ok, true, p.reason);
      const L = PM.save.loadEnvelope(p.envelope, 0).state;
      assert(L.recap === L.monthResults[L.monthResults.length - 1], what + ': the recap is the month result object again');
      eq(L.recap.met, L.recap.rawPassings >= L.recap.target); eq(L.recap.payout, 0); eq(L.bonusBank, 0); eq(L.year, 1);
      return L;
    };
    const m = check(saved, 'month close');
    eq(m.phase, 'draft'); eq(E.pickCard(m, 0, m.equipped[0] && m.equipped[0].familyId).ok || E.skipDraft(m).ok, true, 'and the game goes on');
    const y = check(asV2(control().state), 'year end');
    eq(y.phase, 'recap'); eq(y.runComplete, true); eq(y.monthResults.length, 12);
    const won = E.fiscalYearView(y).won;
    eq(E.startNextYear(y).ok, won, 'a migrated won year can start Year 2');
  });

  test('save: storage that is missing or throws never breaks the game; writes report the failure', function () {
    const throwing = { getItem: function () { throw new Error('denied'); }, setItem: function () { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }, removeItem: function () { throw new Error('denied'); } };
    [null, throwing].forEach(function (st) {
      const store = PM.save.createStore(st, { tabId: 'A' });
      eq(store.probe().ok, false); eq(store.isAvailable(), false);
      eq(store.readRun(), null); eq(store.write('x').ok, false); eq(store.heartbeat(), 'error'); store.release();
    });
    const map = {};
    let fail = false;
    const flaky = { getItem: function (k) { return k in map ? map[k] : null; }, setItem: function (k, v) { if (fail && k === PM.save.KEYS.run) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } map[k] = v; }, removeItem: function (k) { delete map[k]; } };
    const store = PM.save.createStore(flaky, { tabId: 'A' });
    eq(store.probe().ok, true); eq(store.write('one').ok, true);
    fail = true;
    const r = store.write('two');
    eq(r.ok, false); eq(r.reason, 'error'); assert(/QuotaExceeded/.test(r.error), r.error);
    eq(map[PM.save.KEYS.run], 'one', 'the last good save is kept');
  });

  test('save: a second tab cannot silently overwrite the run; the tab in control is reported', function () {
    const map = {};
    const shared = { getItem: function (k) { return k in map ? map[k] : null; }, setItem: function (k, v) { map[k] = v; }, removeItem: function (k) { delete map[k]; } };
    let now = 1000;
    const A = PM.save.createStore(shared, { tabId: 'A', now: function () { return now; } });
    const B = PM.save.createStore(shared, { tabId: 'B', now: function () { return now; } });
    A.probe(); B.probe();
    eq(A.write('A1').ok, true);
    eq(B.otherOwner().tab, 'A', 'B sees that A is in control'); eq(B.otherOwner().at, 1000);
    B.ping(); eq(JSON.parse(map[PM.save.KEYS.ping]).tab, 'B', 'B can ask a live tab in control to answer');
    now = 2000; eq(A.heartbeat(), 'ok'); eq(B.otherOwner().at, 2000, 'a live tab refreshes its lock (how B tells it from a leftover lock)');
    now = 1000;
    const w = B.write('B1');
    eq(w.ok, false); eq(w.reason, 'lost'); eq(map[PM.save.KEYS.run], 'A1', 'B did not overwrite');
    now = 5000; eq(B.claim().ok, true, 'B takes control on request');
    eq(A.heartbeat(), 'lost', 'A notices'); eq(A.write('A2').reason, 'lost'); eq(map[PM.save.KEYS.run], 'A1');
    A.release(); eq(B.otherOwner(), null, 'A cannot release a lock it does not hold');
    eq(B.write('B2').ok, true); B.release();
    eq(A.otherOwner(), null, 'released on close'); eq(map[PM.save.KEYS.run], 'B2', 'the save stays');
  });

  test('seeds: random seeds differ; typed seeds are validated; a typed seed reproduces the same run as ?seed', function () {
    const a = PM.save.randomSeed(), b = PM.save.randomSeed();
    assert(a !== b, 'two new runs get different seeds (' + a + ', ' + b + ')');
    [a, b, PM.save.randomSeed(function () { return 0; }), PM.save.randomSeed(function () { return 4294967295; })].forEach(function (x) {
      assert(Number.isInteger(x) && x >= 1 && x <= PM.save.RANDOM_SEED_MAX, 'range ' + x);
    });
    eq(PM.save.parseSeed('').seed, null, 'blank means random');
    eq(PM.save.parseSeed(' 123,456 ').seed, 123456); eq(PM.save.parseSeed('0').seed, 0); eq(PM.save.parseSeed('4294967295').seed, 4294967295);
    ['abc', '12a', '-5', '1.5', '1e5', '4294967296', '99999999999999999999'].forEach(function (x) {
      const r = PM.save.parseSeed(x); eq(r.ok, false, x); assert(/whole number/.test(r.reason), x + ': clear message');
    });
    const play = function (seed) { return savePlayYear(seed, { weeks: 3 }).state; };
    const typed = PM.save.parseSeed('2718').seed;
    eq(encoded(play(typed)), encoded(play(2718)), 'same seed, same run');
    assert(encoded(play(typed)) !== encoded(play(2719)), 'a different seed gives a different run');
    const viaUrl = E.newRun(uiCfg(), { seed: 2718 });
    eq(JSON.stringify(viaUrl.seeds), JSON.stringify(E.newRun(uiCfg(), { seed: typed }).seeds), 'derived exactly as ?seed=N');
  });

  // ---------- stats and history ----------
  const fnv = function (str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0') + ':' + str.length; };
  // An encoded state as Build 20 wrote it: its rule for the next year's goal, which only startNextYear reads.
  // Without the "Bring in a Job" pad too, which changes nothing until it is bought.
  // The quote marks of one issue's text were straight until 21.0. The numbers of a held press came with 22.0.
  // And 24.0's abilities, not used in these games: what an ability was armed with and Forecast's flag were in the state, the
  // count of split Jobs, the last issue's harm (undo) and a sent-back Job's Permitting work (permitWas) were not.
  const asBuild23 = function (e) { const a = e.abilities, o = {}; if (a) { eq(a.splits, 0); ['slots', 'readyAt', 'armed', 'effects', 'forecast', 'log', 'fired', 'auto', 'window', 'avoided'].forEach(function (k) { o[k] = k === 'armed' ? {} : k === 'forecast' || k === 'avoided' ? null : a[k]; }); e.abilities = o; } delete e.undo; (e.jobs || []).forEach(function (j) { delete j.permitWas; }); return e; };
  const asBuild20 = function (e) { asBuild23(e); ((e.config.issues || {}).templates || []).concat(e.issueLog || []).forEach(function (t) { if (/“pedestal”/.test(t.text)) t.text = t.text.replace(/[“”]/g, "'"); });
    e.config.years = { goalGrowth: 1.3, overshootShare: 0.5, roundTo: 10 }; delete e.config.intakePad; delete e.config.hold; delete e.config.robots; delete e.intake; delete e.rng.intake; return e; };
  const outcome = function (s) { const e = PM.save.encodeState(s); delete e.stats; return fnv(JSON.stringify(asBuild20(e))); };
  const iso = function (t) { return new Date(t).toISOString(); };

  // bare: without the special stream, for a run with Special Jobs off (every other stream must be as recorded before them).
  const play = function (s, bare) {
    const rng = Object.assign({}, s.rng); delete rng.intake; if (bare) delete rng.special; // intake: Build 21's own stream, unused without the pad
    return fnv(JSON.stringify([s.phase, s.week, s.simMs, s.tokens, rng, s.schedule, s.nextId, s.arrivalCursor, s.reserveCount, s.equipped, s.nextWeekCards, s.issueLog,
      s.jobs.map(function (j) { return [j.id, j.stage, j.passings, j.housings, j.hub, j.arrivedWeek, j.arrivedAbs, j.cur, j.h, j.seq, j.extra]; }),
      s.settlements.map(function (x) { return [x.week, x.rawPassings, x.lines.map(function (l) { return [l.jobId, l.raw]; })]; }),
      s.monthResults.map(function (r) { return [r.month, r.target, r.rawPassings, r.carryOut, r.catchUpTarget, r.pushes.length, r.tokenAward]; }),
      s.totals.rawPassings, s.runTotals.rawPassings]).replace(/“pedestal” as “statue base”/g, "'pedestal' as 'statue base'"));
  };
  // A config as a run saved in 19.0 has it: no Job rules, and the seven cards that went by housings (design/jobs.md, sections 9, 11).
  function rules19(cfg) { const c = clone(cfg || PM.config); delete c.jobRules; c.cardFamilies = PM.save.cards19(); return c; }
  test('jobs: on the old Job rules (a year begun in 19.0) the same seeds and decisions still give exactly 19.0\'s games', function () {
    // The Build 19 fingerprints of the test below, with Build 20's click value (0.01) in the autoplay games.
    const off = rules19(); off.special.on = false;
    const plain = savePlayYear(YEAR_SEED, { cfg: function (c) { yearCfg(c); c.special.on = false; delete c.jobRules; c.cardFamilies = PM.save.cards19(); } }).state;
    eq(play(plain, true), '9c97ca98:233101', 'scripted year, seed 4, special=0');
    const bare = PM.save.encodeState(plain); delete bare.stats; delete bare.special; delete bare.config.special; delete bare.rng.special;
    eq(fnv(JSON.stringify(asBuild20(bare))), '31be0662:783324', 'the whole state, special=0');
    eq(play(AP.playRun(E, off, { seed: 7, strategy: 'mixed-plus' }).state, true), '83f948b4:240513', 'autoplay mixed-plus, seed 7, special=0');
    eq(play(AP.playRun(E, off, { seed: 3, strategy: 'passive' }).state, true), '444b7a4f:212671', 'autoplay passive, seed 3, special=0');
    eq(play(AP.playRun(E, rules19(), { seed: 7, strategy: 'mixed-plus' }).state), '95f6faf1:231077', 'autoplay mixed-plus, seed 7');
  });
  test('stats and bonus passings change no outcome: the same seeds and decisions give exactly the same games (recorded in Build 20; state in Build 20)', function () {
    // These fingerprint the game itself: arrivals, Jobs and their work, issues, drafts and perks, settled raw passings per
    // Job, month results, tokens and every RNG stream. Recorded first with the Build 11 engine (release 11.3); re-recorded
    // in Build 14, which draws each week's issue plan a week ahead (roll, time and milestone; see engine planIssue) and
    // adds unit.issue to every unit of work. With issues off, Build 14 plays every seed exactly as Build 13 did (checked
    // when the plan moved). The scripted year clicks with Build 11's click value (see savePlayYear). Re-recorded in 15.1:
    // issue texts say "1 day" / "1.5 days" (in the issue log), and Crew Check-In auto-clicks without a hover, so the
    // scripted year (which drafts it in week 23) and autoplay seed 3 (week 9) get its clicks; seed 7 (no Crew Check-In)
    // plays the same game, every settled week's raw passings unchanged (checked against 15.0). Re-recorded in Build 16: the
    // RNG streams gain 'ends' (the end rewards' own rolls); with it left out all three match 15.1's exactly, so the games
    // are the same. Re-recorded in Build 17 (cards v2): drafts deal by weighted draws (star cards, the previous draft's cards,
    // the spread and Fiscal Close caps) and hold out every running week card, so each game is dealt other cards from the
    // same seed; and the RNG streams gain 'cards'. With 16.3's shuffle put back and 'cards' left out, all three match
    // 16.3's exactly (4109c67c:218225, 3ee8296f:225008, 445384b4:236382), so nothing else in the games changed. Re-recorded
    // in 17.0 step 2: the pool gains Capacity Engineering's 27 new cards, so each game is dealt other cards from the same
    // seed; with them left out all three match step 1's exactly (06da1e12:218297, 6a877634:229168, 20b3d8ab:237977).
    // Re-recorded in 17.0 step 3: Design's 27 new cards; with them left out all three match step 2's (54ed21ef:227947,
    // f06ecb91:225943, 0a238cc4:236514). 17.0 step 4's fixes: Overdesign's extra work is 10% at every tier (it was
    // 10/15/25/30); the scripted year draws Overdesign above C, so it changes (step 3: c472be67:213605); with the old
    // tiers it matches step 3 exactly; the other two do not hold Overdesign above C and stay the same.
    // Re-recorded in 17.0 step 4: Permitting's 27 new cards; with them left out all three match the step 4 fixes'
    // (427c5bdc:213604, 9e2cf7b8:224989, 23af8d27:234495).
    // Re-recorded in 17.0 step 5's fixes: the issue log's words only (lines say "workday(s)", name the cards that change
    // them, and say what really happens); with the logged words left out all three match step 4's exactly (step 4 recorded
    // dc3e0dda:220353, d92d5c6f:228880, 4a12f3da:223983).
    // Re-recorded in 17.0 step 6: Activation's 27 new cards; with them left out all three match step 5's and the step 6 fixes'
    // (814fbd6f:237123, c8b65baf:232605, 17683946:239369).
    // Re-recorded in 17.0 step 7: Fiscal Close's 8 new cards; with them left out all three match the step 7 fixes' (step 6's)
    // (dba2a81f:217866, f82bdceb:224491, c8858783:246411).
    // Re-recorded in Build 18 (issues v2, step 1): each week's issue is planned by the new rules (5 draws a plan, the
    // milestone by an even share and exposure among those with Jobs or Jobs due, the issue named a week ahead), so each
    // game has other issues from the same seed. With issues off (chance 0) the autoplay games (seeds 7, 3, 4 and 11) match
    // 17.1's exactly with the issues and cards streams left out; the cards stream differs only because 17.1 drew a number
    // for Crunch Week's "more likely" even at chance 0 (seed 11 holds it).
    // Re-recorded in Build 18 step 2 (effects): the issue log's effects use the new kinds (delay, slot, sendBack...) and an
    // issue names its otherJobId. With the issue log reduced to its issues, Jobs, times, choices and rolls, and step 2's rule
    // changes put back (a send-back's fixed 0.5-day redo and Permitting's work rounded, issue slots ending with the week,
    // `other` unshielded, autoplay's old costs), all three match step 1's exactly (048ef52c:194428, c78af916:199056,
    // 7229b206:179644). With the new rules, the passive game (Safe only) is the same game (7229b206); the other two change
    // through the 35% redo, slots carried over the week's end and the autoplay's new costs.
    // Re-recorded in Build 18 step 3: the 84 issues of the spec (each game draws other issues with other effects, and Risky
    // wins pay their bonus) and the 1-workday floor on the Design redo. With step 2's 10 templates put back, the floor off,
    // the re-roll cap at 80% and the outcomes' chance left out of the issue log, all three match step 2's exactly
    // (551e0088:221414, 76b0384b:236366, e23eb469:208764).
    // Re-recorded in Build 18 step 4a: five issues reworded or moved (Stale usage data, Backordered cable to Construction,
    // Snow day, Drone in a tree to Permitting, Out-of-date base map), Retirement party's loss and the bore's "when it
    // returns" line. With step 3's config put back, all three match step 3's (43deefbe:227047, 5883fc4f:234568,
    // 0046a2c2:207162) once the bore's line is too; it is only words in the issue log.
    // Re-recorded in Build 18 step 4b: the retuned cards (spec 5.2) and covered issues (5.3): the scripted year holds Clean
    // Bill, whose Activation issue is now covered (no roll). The two autoplay games are unchanged. With step 4a's config,
    // tree and abilities put back, covered issues and the same-either-way guard off and the card notes' old words, the
    // scripted year and the state match step 4a's exactly.
    // Re-recorded in Build 18 step 5: the issue log's words only (a slot loss says how many Jobs wait; an option keeps its
    // notes); with both left out all three match step 4b's exactly (a0f78c20:229064, 1e870ddc:232861, 7dfeaeb8:210506).
    // Re-recorded in Build 18 step 6: the tuned milestone weights (issues.stageWeight; the weekly plan draws other issues).
    // With every weight back at 1 all three, and the state below, match step 5's exactly (cb07e60c:229280, fff625e4:233209,
    // 7e397b54:210562; 4f960780:770733), so the autoplay's shared choice function changed none of its choices.
    // Re-recorded in Build 18 step 6b: the rebalanced issues and smaller Risky bonuses. With step 6's issues, weights and
    // bonuses and the autoplay's old costs put back, all three and the state below match step 6's exactly
    // (beb7a9f0:230215, ac35267c:233207, 3e46567c:210106; 7c5687d6:777284).
    // Re-recorded in Build 18 step 7: issue amounts to one decimal (and Knows a Guy, Lucky Stamp and Peer Pressure with
    // them). With the rounding off and the old card values, all three and the state below match step 6b's exactly
    // (8800a661:233177, f53ad78e:238503, c58f9982:202429; e6f1c8cc:783513).
    // Re-recorded in Build 19 (Special Jobs, section 1): the week is 120 game seconds at three speeds and a click is worth half;
    // the scripted year steps 5 s of game time (2.5 s before). With weekSeconds 60, the four old speeds, 0.004 a click and the old
    // steps put back, all three and the state below match Build 18's exactly (9485174e:233560, 4110ec2f:238891,
    // 595c49fc:212585; c96aac71:783899), so nothing else in the games changed.
    // Build 19 step 2 (Special Jobs): with them off (?special=0) all three match step 1's exactly, every random stream too (the
    // new special stream left out); with them on the games change, and are recorded below.
    // Re-recorded in Build 20: a click is worth 0.01 workdays (it was 0.002), automatic clicks too, so the autoplay games that draw
    // an automatic-click card change. With 0.002 put back they match Build 19's exactly (2179a96e:238978, 63ad4413:212671 and,
    // with Special Jobs, 901549ce:230793). The scripted year clicks at its own fixed value: unchanged.
    // Then the new Jobs (design/jobs.md): every game has other Jobs. On the old Job rules they are all still the same (the test above).
    const off = clone(PM.config); off.special.on = false;
    const plain = savePlayYear(YEAR_SEED, { cfg: function (c) { yearCfg(c); c.special.on = false; } }).state;
    eq(play(plain, true), 'f25aced8:223950', 'scripted year, seed 4, special=0');
    eq(play(AP.playRun(E, off, { seed: 7, strategy: 'mixed-plus' }).state, true), '2b239e13:239251', 'autoplay mixed-plus, seed 7, special=0');
    eq(play(AP.playRun(E, off, { seed: 3, strategy: 'passive' }).state, true), 'c02e71c0:222461', 'autoplay passive, seed 3, special=0');
    const bare = PM.save.encodeState(plain); delete bare.stats; delete bare.special; delete bare.config.special; delete bare.rng.special;
    eq(fnv(JSON.stringify(asBuild20(bare))), '150edc7b:796198', 'the whole state, special=0, without the new fields');
    eq(play(control().state), '459c3017:215814', 'scripted year, seed 4');
    eq(play(AP.playRun(E, PM.config, { seed: 7, strategy: 'mixed-plus' }).state), '97abbc6b:232666', 'autoplay mixed-plus, seed 7');
    // And the whole state (stats left out) as Build 15 records it, so any later change shows up here. Re-recorded in Build 15:
    // the games are the same (the three above unchanged); the state gains the new tree caps and node levels in its config
    // and the auto-clickers' carried fractions (auto.acc), and nothing else (diffed against Build 14's state). 15.1: the
    // game above plus Crew Check-In's new wording in the run's config (diffed against 15.0's state). Build 16: the state
    // gains config.ends, rng.ends and cardReserve, and nothing else (with those three left out it matches 15.1's). Build 17:
    // the game above, the card list in the cards v2 format with config.dealing, rng.cards, readyCards and lastDraft, and Jobs'
    // sentBack / slotCard / moved marks when set. 17.0 step 2: the game above (27 more cards), and each card's sign-off line
    // names its card (card: rule 10, once per card per Job); with both left out it matches step 1's 0810afee:652660.
    // 17.0 step 3's fixes: Sticky-Note Queue's new words and its speed for every CE Job (its definition in the run's card
    // list, 40 characters shorter); the games are the same (the three above unchanged). Step 2 recorded db89a44b:675302.
    // 17.0 step 3: the game above (Design's 27 new cards) and the state's lastDoneHub (the hub of the last Job to finish
    // each milestone, for Copy-Paste Engineering); with both left out it matches the step 3 fixes' dd08a103:675262.
    // 17.0 step 4's fixes: the game above (Overdesign 10% at every tier, its new words); step 3 recorded 1732fe0a:656109.
    // 17.0 step 4: the game above (Permitting's 27 new cards) and two Job marks: waited2 (waited 2+ workdays in a queue,
    // for Long Wait Payoff) and permitBack (the Permitting progress of a Job sent back, for Resubmittal Day); with the cards
    // and both marks left out it matches the step 4 fixes' 2a7ddad7:658922.
    // 17.0 step 5's fixes: the issue log's words (as above), and Fax Machine's and Holiday Week's tag and note words in the
    // run's card list (92 characters); step 4 recorded 422e78b4:679714.
    // 17.0 step 5: the game above (Construction's 26 new cards); with them left out it matches the step 5 fixes' d4524863:680915.
    // 17.0 step 6 fixes: 160bdc58:729512, the same game: only Spare Parts Van's words (+17) and Summer Season's tag (SLOW, -7)
    // changed in the saved card list (with the step 5 words it matches 9596bb4f:729502).
    // 17.0 step 6: the game above (Activation's 27 new cards); with them left out it matches the step 6 fixes' 160bdc58:729512.
    // 17.0 step 7 fixes: only Quiet Night's and Customer Callback's words changed; with step 6's words it is 611fa8da:709764.
    // 17.0 step 7: the game above (Fiscal Close's 8 new cards); with them left out it matches the step 7 fixes' 7ef04111:709838.
    // 17.0 step 8: only Hub Hat Trick's words changed (+5 characters); with step 7's words it is 1538382c:734913.
    // Build 18: the game above, and the state gains weekPlan, issueSeenYear, issueLast, funSeen, funEver and the new issue
    // rules in its config (blend, stageWeight, maxAdd, repeat, calendarWeight, fun); with issues off and those left out
    // (and the plans, whose shape changed), the whole state matches 17.1's for autoplay seeds 7 and 4.
    // Build 18 step 2: the game above; the state's config gains the issues' bonus sizes and send-back shares, its templates
    // use the new effect kinds, and issue slots carry issueId (with them left out it matches the step 2 legacy check above).
    // Build 18 step 3: the game above (the 84 issues) and the state's config gains rerollCap and sendBack.minDesign; Risky
    // outcomes keep their deciding chance. Step 2 recorded a724f142:725993; with step 2's templates, the old 80% re-roll cap,
    // no redo floor, and rerollCap and the outcomes' chance left out, the state matches it exactly too.
    // Build 18 step 4a: the game above (step 3 recorded b5c306bf:777360, matched with step 3's config and the bore's old line).
    // Build 18 step 4b: the game above and the new card list (step 4a recorded 2b1ab183:770039, matched as above).
    // Build 18 step 5: the words above, a Job's send-back note and only its last 5 notes; without them it matches 4b's.
    // Build 19 step 2: the game above and the Special Jobs' rules and state (without them it is step 1's, checked above).
    eq(outcome(control().state), '6483d1ce:800023', 'scripted year, seed 4 (Build 20 state)');
  });

  test('stats: counters are identical between an uninterrupted year and the same year with reloads at every checkpoint type', function () {
    const a = control().state, b = reloadedYear().state;
    eq(JSON.stringify(b.stats), JSON.stringify(a.stats), 'stored counters');
    eq(JSON.stringify(PM.stats.snapshot(b, E)), JSON.stringify(PM.stats.snapshot(a, E)), 'snapshot');
    const st = a.stats, snap = PM.stats.snapshot(a, E);
    near(st.sim.ms, 48 * E.weekMs(a), 'simulated time covers all 48 weeks', 1e-3);
    Object.keys(snap.stages).forEach(function (id) { assert(snap.stages[id].util > 0 && snap.stages[id].util < 1.5 && snap.stages[id].avgQueue >= 0, id + ' ' + JSON.stringify(snap.stages[id])); });
    eq(st.perks[0].a, 'opening', 'perk log starts with the opening pick');
    ['take', 'reroll', 'upgrade'].forEach(function (x) { assert(st.perks.some(function (p) { return p.a === x; }), 'perk log has ' + x); });
    eq(st.perks.filter(function (p) { return p.a !== 'reroll'; }).length, 1 + 47, 'one pick per draft (47 drafts) plus the opening');
    assert(snap.clicks.mouse > 0 && snap.clicks.keyboard > 0 && snap.clicks.held > 0 && snap.clicks.crew > 0, 'clicks by source');
    eq(snap.delivery.raw.reduce(function (x, y) { return x + y; }, 0), a.runTotals.rawPassings, 'monthly raw adds up to the year');
    eq(snap.jobs.received.regular + snap.jobs.received.reserve + snap.jobs.received.starter, a.jobs.length, 'every Job counted once');
    eq(snap.issues.count, a.issueLog.length); eq(snap.perks.tokensSpent, 3 + snap.perks.tokensEarned - a.tokens, 'tokens balance');
    assert(Object.keys(snap.time.runSecBySpeed).filter(function (k) { return snap.time.runSecBySpeed[k] > 0; }).length === 3, 'time at all three speeds');
    eq(snap.time.pauses, a.stats.input.pauses); assert(snap.time.pauses >= 30, 'manual pauses: ' + snap.time.pauses);
  });

  test('stats: Follow Ups by source, work credited, clicks per week, peak within one real second, pauses, visible time; no RNG use', function () {
    const s = E.createGame(testCfg([jd({ id: 'Job-A', work: { ce: 5 } })]), { weekSeconds: 60 });
    E.startWeek(s, T0); E.syncClock(s, T0 + 1000); s.timeSpeed = FAST;
    const ST = PM.stats, win = [], rng = JSON.stringify(s.rng);
    let work = 0;
    const click = function (src, at) { const r = E.followUp(s, 'Job-A', T0 + 1000, 'ce'); eq(r.ok, true, 'click'); ST.onFollowUp(s, src, r.workDays, at, win); work += r.workDays; };
    click('mouse', 0); click('mouse', 100); click('keyboard', 300); click('mouse', 900); // four by hand within one second
    click('mouse', 1000); // the click at 0 is now more than a second old: still four in the window
    click('crew', 950); click('held', 960); click('held', 970); // neither automatic nor held clicks count for the peak
    click('mouse', 2500);
    ST.onPause(s); ST.onPause(s); ST.onVisible(s, 3000); ST.onVisible(s, -5); ST.onFollowUp(s, 'telepathy', 1, 0, win);
    const c = ST.snapshot(s, E).clicks;
    eq(c.mouse, 5); eq(c.keyboard, 1); eq(c.held, 2); eq(c.crew, 1); eq(c.total, 9, 'unknown sources are ignored'); eq(c.notHeld, 7, 'what the record counts: automatic ones too, held ones not');
    eq(c.peakPerSecond, 4, 'most in one second, by hand'); eq(c.perWeek[0], 9); eq(c.perWeek.length, 48); eq(c.busiestWeek.week, 1);
    near(c.workMinutes, Math.round(work * 600 * 10) / 10, 'minutes credited', 1e-9); near(work, 0.24, 'nine full clicks at fast', 1e-9);
    const t = ST.snapshot(s, E).time;
    eq(t.pauses, 2); eq(t.visibleSec, 3);
    eq(JSON.stringify(s.rng), rng, 'stats never touch the random streams');
  });

  test('stats: real time at each speed is the simulated time advanced divided by the speed; paused time and time after Friday are not counted', function () {
    const s = E.newRun(uiCfg(function (c) { c.issues.chance = 0; }), { seed: 2 });
    E.pickOpening(s, 0); E.startWeek(s, T0);
    E.syncClock(s, T0 + 20000);                                        // 20 s at slow
    E.setTimeSpeed(s, MEDIUM, T0 + 20000); E.syncClock(s, T0 + 35000); // 15 s at medium (20 s of week)
    E.pause(s, T0 + 35000); E.resume(s, T0 + 50000);                   // 15 s paused
    E.setTimeSpeed(s, FAST, T0 + 50000); E.syncClock(s, T0 + 200000);  // 80 s of week left: 30 s at fast, then Friday
    const t = PM.stats.snapshot(s, E).time.runSecBySpeed;
    near(t.slow, 20, 'slow'); near(t.medium, 15, 'medium'); near(t.fast, 30, 'fast'); eq(Object.keys(t).join(), 'slow,medium,fast');
    near(s.stats.sim.ms, 120000, 'simulated time', 1e-6);
    eq(s.phase, 'draft', 'the week settled');
  });

  test('history: an entry goes from in progress to finished when December settles; a replaced run is abandoned or, if never played, removed', function () {
    const H = PM.history, meta = Object.assign({}, RUN_META, { id: 'g1', build: '10' });
    let entries = [];
    const statuses = [];
    savePlayYear(YEAR_SEED, { cfg: yearCfg, at: function (label, s, t) {
      if (label === 'opening') { eq(H.hasProgress(s), false, 'not played yet'); entries = H.upsert(entries, H.entry(s, meta, null, iso(t))); }
      if (label === 'draft' || label === 'month-close' || label === 'december') { entries = H.upsert(entries, H.entry(s, meta, null, iso(t))); statuses.push(entries[0].status); }
      return null;
    } });
    eq(entries.length, 1, 'one entry per game');
    eq(statuses.length, 48, 'updated at every weekly settlement');
    assert(statuses.slice(0, -1).every(function (x) { return x === 'in progress'; }), 'in progress until December');
    eq(statuses[47], 'finished'); eq(entries[0].progress.label, 'Year complete'); eq(entries[0].stats.delivery.yearFinal, true);
    const size = JSON.stringify(entries[0]).length;
    assert(size < 10240, 'a full-year entry stays under 10 KB (' + size + ' bytes)');
    const mid = savePlayYear(5, { weeks: 3 }).state;
    const other = Object.assign({}, meta, { id: 'g2' });
    entries = H.upsert(entries, H.entry(mid, other, 'abandoned', iso(T0 + 5)));
    const ab = entries.find(function (x) { return x.id === 'g2'; });
    eq(ab.status, 'abandoned'); eq(ab.progress.week, mid.week); eq(ab.stats.delivery.yearRaw, mid.runTotals.rawPassings, 'stats at that point');
    eq(H.hasProgress(mid), true);
    eq(H.remove(entries, 'g2').length, 1, 'a run replaced at the opening pick leaves no entry');
  });

  function fakeEntry(i, playedAt) {
    return { id: 'g' + i, seed: i, seedSource: 'random', build: '10', custom: false, customOptions: [], status: 'finished', started: iso(i * 1000),
      lastPlayed: iso(playedAt === undefined ? i * 1000 + 500 : playedAt), progress: { week: 48, month: 'December', weekOfMonth: 4, phase: 'recap', label: 'Year complete' }, stats: { n: i } };
  }
  test('history: keeps the 100 most recently played games and drops the oldest', function () {
    const H = PM.history;
    let e = [];
    for (let i = 1; i <= 105; i++) e = H.upsert(e, fakeEntry(i));
    eq(e.length, 100); eq(e[0].id, 'g105', 'newest first'); eq(e[99].id, 'g6');
    assert(!e.some(function (x) { return x.id === 'g5'; }), 'oldest five dropped');
    e = H.upsert(e, fakeEntry(50, 9e9));
    eq(e.length, 100, 'updating a game never duplicates it'); eq(e[0].id, 'g50');
  });

  test('history: importing merges by game id (the more recently played copy wins) and never duplicates', function () {
    const H = PM.history;
    const mine = [fakeEntry(1, 1000), fakeEntry(2, 3000)];
    const theirs = [Object.assign(fakeEntry(1, 2000), { status: 'abandoned' }), Object.assign(fakeEntry(2, 2000), { status: 'abandoned' }), fakeEntry(3, 500)];
    const m = H.merge(mine, theirs);
    eq(m.length, 3, 'no duplicates');
    const get = function (id) { return m.find(function (x) { return x.id === id; }); };
    eq(get('g1').status, 'abandoned', 'newer backup copy wins'); eq(get('g2').status, 'finished', 'newer local copy kept'); assert(get('g3'), 'new game added');
    eq(H.merge(m, m).length, 3, 'merging the same history again changes nothing');
  });

  test('history: backups carry it; a damaged history section never blocks importing a valid run and is reported', function () {
    const s = E.newRun(uiCfg(), { seed: 3, weekSeconds: 60 });
    E.pickOpening(s, 0);
    const entries = [fakeEntry(1), fakeEntry(2)];
    const withHist = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, RUN_META, null, SAVE_AT, entries)));
    eq(withHist.ok, true); eq(withHist.history.ok, true); eq(withHist.history.entries.length, 2, 'export includes history');
    assert(!('history' in withHist.envelope), 'history is kept out of the run itself');
    const good = JSON.parse(saveText(s));
    const cases = {
      'not an object': 'garbage',
      'wrong format': { format: 'something-else', entries: [] },
      'newer version': { format: 'idlepm-history', version: 9, entries: [] },
      'one damaged entry': { format: 'idlepm-history', version: 1, entries: [fakeEntry(1), { id: 5 }] }
    };
    Object.keys(cases).forEach(function (k) {
      const p = PM.save.parseSave(JSON.stringify(Object.assign({}, good, { history: cases[k] })));
      eq(p.ok, true, k + ': the run still imports'); eq(p.history.ok, false, k + ': reported');
      assert(typeof p.history.reason === 'string' && p.history.reason.length > 5, k + ': has a reason');
    });
    const part = PM.save.parseSave(JSON.stringify(Object.assign({}, good, { history: cases['one damaged entry'] })));
    eq(part.history.entries.length, 1, 'good entries are kept'); eq(part.history.skipped, 1);
    eq(PM.save.parseSave(JSON.stringify(good)).history.present, false, 'no history section is fine');
  });

  // ---------- phase 2b ----------
  test('stats: a full week at each speed, with and without an issue (and a reload at it), records exactly the week\'s real running time', function () {
    PM.config.timeSpeeds.forEach(function (v) {
      const name = PM.stats.speedKey(PM.config, v), week = 120000;
      [false, true].forEach(function (withIssue) {
        let s = E.newRun(uiCfg(function (c) { c.issues.chance = withIssue ? 1 : 0; }), { seed: 9 });
        E.pickOpening(s, 0);
        eq(E.setTimeSpeed(s, v, T0).ok, true);
        E.startWeek(s, T0);
        let t = T0, real = 0, sawIssue = false;
        while (s.phase === 'running') {
          if (s.issue) {
            sawIssue = true;
            t += 8000;                                    // 8 s reading the issue: the board is frozen
            s = reload(s, t);                             // ...and a reload while it is open
            eq(E.resolveIssue(s, 1, t).ok, true);         // Risky
            if (s.paused) E.resume(s, t);
            continue;
          }
          const j = E.stageJobs(s, 'ce').find(function (x) { return E.activeCount(x) > 0; });
          if (j) E.followUp(s, j.id, t, 'ce');            // clicks sync the clock too
          const before = s.simMs;
          t += 200; E.syncClock(s, t);
          if (s.phase === 'running' && !s.issue) real += 200; else real += (s.issue ? s.simMs - before : E.weekMs(s) - before) / v;
        }
        eq(sawIssue, withIssue, 'issue ' + withIssue);
        near(s.stats.sim.runMsBySpeed[name], week / v, name + ' ' + (withIssue ? 'with' : 'without') + ' an issue', 1e-6);
        near(real, week / v, 'real running time of the week', 1e-6);
        Object.keys(s.stats.sim.runMsBySpeed).forEach(function (k) { if (k !== name) eq(s.stats.sim.runMsBySpeed[k], 0, 'nothing at ' + k); });
      });
    });
  });

  test('history: the current game\'s entry refreshes at the opening pick, each week start, settlement, month and year close, and not in between', function () {
    const H = PM.history;
    const changes = [];
    let s = E.newRun(uiCfg(function (c) { c.issues.chance = 1; }), { seed: 4, weekSeconds: 60 });
    let key = H.refreshKey(s);
    const note = function (label) { const k = H.refreshKey(s); if (k !== key) { changes.push(label); key = k; } };
    E.pickOpening(s, 0); note('opening pick');
    let t = T0;
    for (let w = 1; w <= 48; w++) {
      E.startWeek(s, t); note('start ' + w);
      while (s.phase === 'running') {
        t += 3000; E.syncClock(s, t); note('tick');
        const j = E.stageJobs(s, 'ce').find(function (x) { return E.activeCount(x) > 0; });
        if (j) { E.followUp(s, j.id, t, 'ce'); note('click'); }
        if (s.phase === 'running' && !s.issue) { E.pause(s, t); note('pause'); E.resume(s, t); note('resume'); }
        if (s.issue) { E.resolveIssue(s, 0, t); note('issue'); }
      }
      changes.push('|');
      if (s.phase === 'recap') break;
      const full = s.equipped.length >= s.config.maxPermanentPerks;
      if (!E.pickCard(s, 0, full ? s.equipped[0].familyId : undefined).ok) E.skipDraft(s);
      note('pick');
    }
    const flat = changes.join(' ');
    eq(changes[0], 'opening pick');
    ['click', 'pause', 'resume', 'issue', 'pick'].forEach(function (x) { assert(changes.indexOf(x) < 0, 'no refresh on ' + x + ': ' + flat.slice(0, 120)); });
    eq(changes.filter(function (x) { return /^start /.test(x); }).length, 48, 'every week start');
    eq(changes.filter(function (x) { return x === 'tick'; }).length, 48, 'one refresh per week inside the clock: the Friday settlement (month and year close happen in the same step)');
    eq(s.runComplete, true);
  });

  test('history: damaged stored history is preserved under idlepm:history-damaged (newest replaces older) and can be exported', function () {
    const map = {};
    const fake = { getItem: function (k) { return k in map ? map[k] : null; }, setItem: function (k, v) { map[k] = v; }, removeItem: function (k) { delete map[k]; } };
    const store = PM.save.createStore(fake, { tabId: 'A' }); store.probe();
    const keep = function (t) { store.keepDamagedHistory(t); };
    const good = JSON.stringify(PM.history.section([fakeEntry(1), fakeEntry(2)]));
    let r = PM.history.load(good, keep, iso(T0));
    eq(r.ok, true); eq(r.entries.length, 2); eq(store.readDamagedHistory(), null, 'nothing set aside for good history');
    const partial = JSON.stringify({ format: 'idlepm-history', version: 1, entries: [fakeEntry(1), { id: 7, broken: true }] });
    r = PM.history.load(partial, keep, iso(T0));
    eq(r.ok, false); eq(r.entries.length, 1, 'readable games kept');
    let kept = JSON.parse(store.readDamagedHistory());
    eq(kept.format, 'idlepm-history-damaged'); eq(kept.raw, partial, 'the damaged raw data is kept exactly'); assert(/damaged/.test(kept.reason));
    r = PM.history.load('{"format": "idlepm-history", "entries": [', keep, iso(T0 + 1));
    kept = JSON.parse(store.readDamagedHistory());
    eq(kept.raw, '{"format": "idlepm-history", "entries": [', 'newest damaged data replaces older'); eq(kept.savedAt, iso(T0 + 1));
    eq(map[PM.save.KEYS.historyDamaged], store.readDamagedHistory()); eq(PM.save.KEYS.historyDamaged, 'idlepm:history-damaged');
  });

  // Minimal history entry for records tests.
  function recEntry(id, o) {
    o = o || {};
    const NT = PM.stats.NOT_TRACKED;
    return { id: id, seed: o.seed || 1, seedSource: 'random', build: '10', custom: !!o.custom, customOptions: o.custom ? ['week=5'] : [], status: o.status || 'finished',
      started: o.started || iso(T0), lastPlayed: o.played || o.started || iso(T0), finished: o.status === 'finished' || !o.status ? (o.finished || o.played || o.started || iso(T0)) : undefined,
      progress: { week: 48, month: 'December', weekOfMonth: 4, phase: 'recap', label: 'Year complete' },
      stats: { delivery: { yearRaw: o.raw === undefined ? 50000 : o.raw, yearTarget: 53900, credit: [o.credit === undefined ? 50000 : o.credit], monthsMet: o.met === undefined ? 5 : o.met,
        yearBonus: o.bonus },
        jobs: { biggest: o.big === undefined ? { id: 'Job-1', passings: 900 } : o.big, cycleDays: { fastest: o.fast === undefined ? { id: 'Job-2', days: 3 } : o.fast } },
        clicks: o.clicks === NT ? NT : { total: o.clicks === undefined ? 100 : o.clicks, peakPerSecond: o.peak === undefined ? 5 : o.peak },
        issues: { riskyBetter: o.risky === undefined ? 2 : o.risky } } };
  }
  const recOf = function (list, key) { return PM.history.records(list).find(function (r) { return r.key === key; }); };
  test('records: each record picks the right game; custom games never count; year totals from Finished games only', function () {
    const d = function (n) { return iso(T0 + n * 86400000); };
    const list = [
      recEntry('a', { started: d(1), raw: 54000, bonus: 6000, met: 7, big: { id: 'Job-A', passings: 1200 }, fast: { id: 'Job-F', days: 2.5 }, clicks: 300, peak: 9, risky: 3 }),
      recEntry('b', { started: d(2), raw: 58000, bonus: 4100, met: 9 }),
      recEntry('old', { started: d(0), raw: 50000, credit: 90000, met: 4 }), // before Build 12: goal credit, no bonus passings
      recEntry('c', { started: d(3), status: 'abandoned', raw: 99999, bonus: 99999, met: 12, big: { id: 'Job-C', passings: 2000 }, fast: { id: 'Job-G', days: 1.2 }, clicks: 900, peak: 12, risky: 6 }),
      recEntry('x', { started: d(4), custom: true, raw: 70000, bonus: 80000, met: 12, big: { id: 'Job-X', passings: 5000 }, fast: { id: 'Job-Y', days: 0.5 }, clicks: 5000, peak: 40, risky: 20 })
    ];
    eq(recOf(list, 'yearRaw').entry.id, 'b'); eq(recOf(list, 'yearRaw').value, 58000, 'abandoned 99,999 and custom 70,000 ignored');
    eq(recOf(list, 'yearBonus').entry.id, 'a', 'most bonus passings; the old game\'s goal credit is not bonus'); eq(recOf(list, 'yearBonus').value, 6000);
    eq(recOf(list, 'monthsMet').entry.id, 'b');
    eq(recOf(list, 'biggestJob').entry.id, 'c', 'single-moment records may come from any non-custom game'); eq(recOf(list, 'biggestJob').detail, 'Job-C');
    eq(recOf(list, 'fastestJob').entry.id, 'c'); eq(recOf(list, 'fastestJob').value, 1.2, 'fastest is the lowest');
    eq(recOf(list, 'mostClicks').entry.id, 'c'); eq(recOf(list, 'peakSecond').value, 12); eq(recOf(list, 'riskyPaidOff').value, 6);
    PM.history.records(list).forEach(function (r) { assert(!r.entry || r.entry.id !== 'x', r.key + ' must not come from a custom game'); });
    eq(recOf([recEntry('only-custom', { custom: true })], 'yearRaw').entry, null, 'no record from custom games alone');
  });

  test('records: "Most Follow Ups in a game" leaves held clicks out (23.0); a game saved before keeps the number it was saved with', function () {
    const H = PM.history, c = function (id, clicks, day) { const e = recEntry(id, { started: iso(T0 + day * 86400000), status: 'in progress' }); e.stats.clicks = Object.assign({ peakPerSecond: 5 }, clicks); return e; };
    const top = function (l) { const r = recOf(l, 'mostClicks'); return r.entry.id + ' ' + r.value; };
    eq(top([c('a', { held: 900, total: 1500, notHeld: 600 }, 1), c('b', { held: 0, total: 700, notHeld: 700 }, 2)]), 'b 700');
    const old = c('old', { held: 900, total: 1500 }, 0); eq(top([old, c('b', { held: 0, total: 700, notHeld: 700 }, 2)]), 'old 1500', 'saved by 22.0'); eq(top([c('older', { total: 800 }, 0)]), 'older 800', 'and before holding');
    // The same game goes on in 23.0: its saved number stays until the count without held clicks passes it.
    let l = H.upsert([old], c('old', { held: 950, total: 1600, notHeld: 650 }, 0)); eq(top(l), 'old 1500'); eq(l[0].stats.clicks.total, 1600, 'the Year stats still count them all');
    l = H.upsert(l, c('old', { held: 950, total: 2550, notHeld: 1600 }, 0)); eq(top(l), 'old 1600'); eq(H.parse(H.section(l)).ok, true);
    l = H.upsert([c('n', { held: 9, total: 20, notHeld: 11 }, 0)], c('n', { held: 10, total: 22, notHeld: 12 }, 0)); eq(top(l) + ' ' + l[0].stats.clicks.kept, 'n 12 undefined', 'a new game has nothing to keep');
  });
  test('records: ties go to the earlier game; "not tracked" values are skipped; wins in a row (misses and Abandoned games break it, custom games are ignored)', function () {
    const NT = PM.stats.NOT_TRACKED, d = function (n) { return iso(T0 + n * 86400000); };
    const tie = [recEntry('late', { started: d(5), raw: 56000 }), recEntry('early', { started: d(1), raw: 56000 })];
    eq(recOf(tie, 'yearRaw').entry.id, 'early', 'tie: earlier game');
    const nt = [recEntry('old', { started: d(1), clicks: NT }), recEntry('new', { started: d(2), clicks: 10, peak: 2 })];
    eq(recOf(nt, 'mostClicks').entry.id, 'new'); eq(recOf(nt, 'peakSecond').entry.id, 'new');
    eq(recOf([recEntry('old', { clicks: NT })], 'mostClicks').entry, null, 'only not-tracked games: no record');
    eq(recOf([recEntry('z', { risky: 0 })], 'riskyPaidOff').entry, null, 'zero is not a record');
    // Games in the order they ended. Abandoned games end on their last-played date.
    const g = function (id, n, won, o) { return recEntry(id, Object.assign({ started: d(n), finished: d(n + 1), played: d(n + 1), raw: won ? 54000 : 40000 }, o || {})); };
    const ab = function (id, n) { return recEntry(id, { status: 'abandoned', started: d(n), played: d(n + 1), raw: 1000 }); };
    const streak = function (list) { const r = recOf(list, 'winStreak'); return r.detail ? r.detail.games.join() : ''; };
    eq(streak([g('w1', 1, true), ab('ab', 2), g('w2', 3, true)]), 'w1', 'an Abandoned game between two wins splits the streak');
    eq(streak([g('w1', 1, true), g('cx', 2, true, { custom: true }), g('w2', 3, true)]), 'w1,w2', 'a custom game between two wins neither breaks nor extends it');
    eq(streak([g('w1', 1, true), g('cl', 2, false, { custom: true }), g('w2', 3, true)]), 'w1,w2', 'a custom miss does not break it either');
    eq(streak([g('w1', 1, true), g('l2', 2, false), g('w2', 3, true)]), 'w1', 'a miss breaks it');
    eq(streak([g('w1', 1, true), recEntry('ip', { status: 'in progress', started: d(2), played: d(3), raw: 1000 }), g('w2', 3, true)]), 'w1,w2', 'a game still in progress does not count yet');
    // W W L W, Abandoned, custom win, W W W: the abandoned game ends the w4 run, so the best is w7..w9 (not w4..w9).
    const games = [g('w1', 1, true), g('w2', 2, true), g('l3', 3, false), g('w4', 4, true), ab('ab', 5),
      g('cx', 6, true, { custom: true }), g('w7', 7, true), g('w8', 8, true), g('w9', 9, true)];
    const st = recOf(games, 'winStreak');
    eq(st.value, 3); eq(st.entry.id, 'w9'); eq(st.detail.games.join(), 'w7,w8,w9');
    const st2 = recOf([g('a1', 1, true), g('a2', 2, true), g('b3', 3, false), g('b4', 4, true), g('b5', 5, true)], 'winStreak');
    eq(st2.detail.games.join(), 'a1,a2', 'equal streaks: the earlier one keeps the record');
    eq(streak([g('a1', 1, true), g('a2', 2, true), ab('x', 3), g('b4', 4, true), g('b5', 5, true)]), 'a1,a2', 'equal streaks split by an Abandoned game: the earlier one');
    eq(recOf([g('l', 1, false)], 'winStreak').value, null, 'no wins, no streak');
    let e = PM.history.upsert([], Object.assign(recEntry('f', { status: 'finished', played: d(3) }), { finished: undefined }));
    eq(e[0].finished, d(3), 'finish date set when it first becomes finished');
    e = PM.history.upsert(e, Object.assign(recEntry('f', { status: 'finished', played: d(9) }), { finished: undefined }));
    eq(e[0].finished, d(3), 'and kept when the finished game is refreshed later'); eq(e[0].lastPlayed, d(9));
  });

  test('stats screen: human-friendly formatting helpers and "Not tracked"', function () {
    const U = PM.statsui, C = PM.config;
    eq(U.num(53900), '53,900'); eq(U.num(1234567.4), '1,234,567'); eq(U.signed(-1285), '−1,285'); eq(U.signed(12), '+12'); eq(U.signed(0), '0');
    eq(U.pct(0.873), '87%'); eq(U.pct(1), '100%'); eq(U.workdays(1.79), '1.8 workdays'); eq(U.workdays(1), '1.0 workday');
    eq(U.duration(0), '0 s'); eq(U.duration(68.07), '1 m 8 s'); eq(U.duration(3725), '1 h 2 m 5 s'); eq(U.duration(3600), '1 h 0 m');
    eq(U.workTime(144), '2 h 24 min of work (0.2 workdays)'); eq(U.workTime(24), '24 min of work (0.0 workdays)');
    const stage = C.cardFamilies.find(function (f) { return f.kind !== 'fiscal'; }), fiscal = C.cardFamilies.find(function (f) { return f.kind === 'fiscal'; });
    eq(U.cardName(C, stage.id, 'B'), stage.name + ' (Uncommon)'); eq(U.cardName(C, fiscal.id, null), fiscal.name + ' (Scoring card)');
    eq(U.cardName(C, 'no-such-card', 'C'), 'Unknown perk'); eq(U.rarityName('S'), 'Superior');
    eq(U.weekLabel(C, 1), 'January Week 1'); eq(U.weekLabel(C, 48), 'December Week 4');
    assert(/class="nt">Not tracked</.test(U.show(PM.stats.NOT_TRACKED)), 'not tracked is shown as words, styled quietly');
    eq(U.show(0, U.num), '0', 'a real zero stays zero');
  });

  test('stats screen: every tab renders readable text for a full year and for a migrated game; charts have the right bars and points', function () {
    const U = PM.statsui, C = PM.config, s = control().state, snap = PM.stats.snapshot(s, E);
    const meta = { status: 'finished', seed: 4, seedSource: 'chosen', build: '10', custom: false, customOptions: [], progressLabel: 'Year complete' };
    const count = function (html, cls) { return (html.match(new RegExp('class="' + cls + '[ "]', 'g')) || []).length; };
    U.TABS.forEach(function (t) {
      const html = U.tabHtml(t.id, snap, meta, C);
      assert(html.length > 200, t.id);
      assert(!/\b(ce|design|permit|construction|activation)-[a-z]+[A-Z]\w*/.test(html), t.id + ': no perk codes');
      assert(!/undefined|NaN|\[object/.test(html), t.id + ': no raw values');
    });
    const ov = U.tabHtml('overview', snap, meta, C);
    eq(count(ov, 'ch-bar'), 12); eq(count(ov, 'ch-goal'), 12); eq(count(ov, 'pt-raw'), 12); eq(count(ov, 'pt-plan'), 12);
    assert(/role="group" aria-label="Raw passings and bonus passings by month/.test(ov) && /role="img" aria-label="Cumulative raw passings/.test(ov) && /<title>/.test(ov), 'charts have a text summary');
    eq(count(U.tabHtml('bottlenecks', snap, meta, C), 'ch-hbar'), 5); eq(count(U.tabHtml('clicking', snap, meta, C), 'ch-week'), 48);
    const part = PM.stats.snapshot(savePlayYear(6, { weeks: 6 }).state, E);
    eq(count(U.monthlyChart(part, C), 'ch-bar'), 2, 'only months with data get a bar'); eq(count(U.monthlyChart(part, C), 'ch-goal'), 12, 'every month shows its goal');
    eq(count(U.cumulativeChart(part, C), 'pt-raw'), 2);
    const old = JSON.parse(JSON.stringify(part)); old.stages = PM.stats.NOT_TRACKED; old.clicks = PM.stats.NOT_TRACKED; old.perks.log = PM.stats.NOT_TRACKED;
    old.time = { visibleSec: PM.stats.NOT_TRACKED, runSecBySpeed: PM.stats.NOT_TRACKED, pauses: PM.stats.NOT_TRACKED };
    ['bottlenecks', 'clicking', 'issues', 'time'].forEach(function (t) { assert(/Not tracked/.test(U.tabHtml(t, old, meta, C)), t + ' shows Not tracked'); });
    assert(!/>0<\/td>/.test(U.tabHtml('time', old, meta, C)), 'never 0 for a not-tracked value');
  });

  // Years for the chart tests: the scripted year, the save/reload control year, a partial year (one month closed, one open)
  // and autoplay years.
  let chartFix = null;
  function chartFixtures() {
    const ap = function (seed, strategy) { return AP.playRun(E, clone(PM.config), { seed: seed, strategy: strategy }).state; };
    return chartFix || (chartFix = [{ name: 'scripted seed 4', s: scriptedYear().s }, { name: 'control year', s: control().state },
      { name: 'six weeks', s: savePlayYear(6, { weeks: 6 }).state }, { name: 'mixed-queue seed 38', s: ap(38, 'mixed-queue') },
      { name: 'passive seed 2', s: ap(2, 'passive') }, { name: 'good seed 3', s: ap(3, 'good') }]);
  }
  const chartCount = function (html, cls) { return (html.match(new RegExp('class="' + cls + '[ "]', 'g')) || []).length; };

  test('stats screen: the monthly chart has a raw and a bonus bar per month, and its ✓ marks are exactly the months counted in Months met (met on raw); games from before Build 12 keep their goal-credit bars and marks', function () {
    const U = PM.statsui, C = PM.config;
    chartFixtures().forEach(function (f) {
      const snap = PM.stats.snapshot(f.s, E), d = snap.delivery, html = U.monthlyChart(snap, C);
      const ticks = (html.match(/class="ch-met" data-month="\d+"/g) || []).map(function (x) { return Number(x.match(/\d+/)[0]); });
      eq(ticks.length, d.monthsMet, f.name + ': number of ✓ equals Months met');
      eq(ticks.join(), f.s.monthResults.map(function (r, i) { return r.met ? i : -1; }).filter(function (i) { return i >= 0; }).join(), f.name + ': ✓ on exactly the months month close recorded as met');
      const played = d.raw.filter(function (v) { return v !== null; }).length;
      eq(chartCount(html, 'ch-bar'), played, f.name + ': raw bars'); eq(chartCount(html, 'ch-credit'), played, f.name + ': bonus bars');
      eq(chartCount(html, 'ch-month'), played, f.name + ': one focusable month with a tooltip per played month'); eq(chartCount(html, 'ch-goal'), 12, f.name + ': base goal marks');
      f.s.monthResults.forEach(function (r, i) {
        eq(r.met, r.rawPassings >= r.target, f.name + ' ' + r.month + ': met on raw passings');
        if (!r.met) assert(ticks.indexOf(i) < 0, f.name + ' ' + r.month + ': a missed month gets no ✓');
        assert(html.indexOf('data-tip="Raw passings: ' + U.num(r.rawPassings) + '|Bonus passings: ' + U.num(r.bonusPassings) + '|Base goal: ' + U.num(r.target) +
          '|Month ' + (r.met ? 'met' : 'not met') + '"') >= 0, f.name + ' ' + r.month + ': tooltip has the exact raw, bonus and base goal');
      });
      if (d.monthsClosed < 12 && d.raw[d.monthsClosed] !== null) {
        assert(ticks.indexOf(d.monthsClosed) < 0, f.name + ': the month in progress is never marked');
        assert(/Month in progress/.test(html), f.name + ': in-progress tooltip');
      }
      // A snapshot stored before the per-month flags existed: the same marks, from the engine's own rule.
      const old = clone(snap); delete old.delivery.met;
      eq(U.monthlyChart(old, C), html, f.name + ': same chart without the stored flags');
      assert(html.indexOf(d.monthsMet + ' of ' + d.monthsClosed + ' closed months met') >= 0, f.name + ': the screen-reader summary counts met months');
    });
    // A game stored in the history before Build 12: goal credit instead of bonus, no per-month flags. Its second bar is
    // goal credit and its ✓ marks follow the rule of that time (goal credit reached the base goal).
    const snap = PM.stats.snapshot(chartFixtures()[0].s, E), old = clone(snap);
    old.delivery.credit = old.delivery.raw.map(function (v, i) { return v === null ? null : i % 2 ? v + 2000 : v - 2000; });
    delete old.delivery.bonus; delete old.delivery.met;
    const html = U.monthlyChart(old, C);
    const ticks = (html.match(/class="ch-met" data-month="\d+"/g) || []).map(function (x) { return Number(x.match(/\d+/)[0]); });
    eq(ticks.join(), old.delivery.credit.map(function (v, i) { return v >= old.delivery.base[i] ? i : -1; }).filter(function (i) { return i >= 0; }).join(), 'old game: ✓ from goal credit');
    assert(/Goal credit \(before Build 12\)/.test(html) && /Goal credit \(before Build 12\): /.test(html), 'old game: the second bar is labelled goal credit');
    eq(E.monthMet(4200, 4200), true, 'raw equal to the base goal meets it'); eq(E.monthMet(4199, 4200), false);
  });

  test('stats screen: chart axes use nice ticks (1, 2, 2.5 or 5 x a power of ten) ending on a tick at or above the largest value', function () {
    const U = PM.statsui, C = PM.config, NT = PM.stats.NOT_TRACKED;
    const cases = [[6139, '0,2000,4000,6000,8000'], [9500, '0,2000,4000,6000,8000,10000'], [9184, '0,2000,4000,6000,8000,10000'],
      [55000, '0,20000,40000,60000'], [53900, '0,20000,40000,60000'], [92, '0,20,40,60,80,100'], [8000, '0,2000,4000,6000,8000'],
      [1163, '0,250,500,750,1000,1250'], [0.86, '0,0.2,0.4,0.6,0.8,1'], [0, '0,0.2,0.4,0.6,0.8,1']];
    cases.forEach(function (c) { eq(U.niceTicks(c[0]).ticks.join(), c[1], 'niceTicks(' + c[0] + ')'); });
    [[7, '0,2,4,6,8'], [10, '0,2,4,6,8,10'], [1, '0,1'], [3, '0,1,2,3'], [13, '0,5,10,15']].forEach(function (c) { eq(U.niceTicks(c[0], true).ticks.join(), c[1], 'niceTicks(' + c[0] + ', counts)'); });
    const nice = function (st) { const p = Math.pow(10, Math.floor(Math.log10(st) + 1e-9)), m = Math.round(st / p * 1e6) / 1e6; return [1, 2, 2.5, 5].indexOf(m) >= 0; };
    const ticksOf = function (html) { return html.match(/data-ticks="([\d.,]+)"/)[1].split(',').map(Number); };
    const okAxis = function (ticks, top, what) {
      const step = ticks[1] - ticks[0];
      assert(ticks[0] === 0 && nice(step), what + ': nice step ' + ticks.join());
      ticks.forEach(function (t, k) { assert(Math.abs(t - k * step) < 1e-6, what + ': evenly spaced ' + ticks.join()); });
      const max = ticks[ticks.length - 1];
      assert(max >= top && max - step < top, what + ': axis ends on the first tick at or above ' + top + ': ' + ticks.join());
      assert(ticks.length <= 6, what + ': at most five steps');
    };
    const sum = function (a) { return a.reduce(function (n, x) { return n + (x || 0); }, 0); };
    chartFixtures().forEach(function (f) {
      const snap = PM.stats.snapshot(f.s, E), d = snap.delivery;
      const m = U.monthlyChart(snap, C);
      okAxis(ticksOf(m), Math.max.apply(null, d.base.concat(d.raw, d.bonus).filter(function (v) { return v !== null; })), f.name + ' monthly');
      eq(Number(m.match(/data-axis-max="([\d.]+)"/)[1]), ticksOf(m)[ticksOf(m).length - 1], f.name + ': the top gridline is the axis maximum');
      okAxis(ticksOf(U.cumulativeChart(snap, C)), Math.max(sum(d.base), sum(d.raw)), f.name + ' cumulative');
      if (snap.clicks !== NT) okAxis(ticksOf(U.clickStrip(snap, C)), Math.max(1, Math.max.apply(null, snap.clicks.perWeek)), f.name + ' Follow Ups per week');
      if (snap.stages !== NT) {
        const top = Math.max.apply(null, Object.keys(snap.stages).map(function (k) { return snap.stages[k].util || 0; }));
        if (top <= 1) eq(Number(U.utilizationChart(snap, C).match(/data-axis-max="([\d.]+)"/)[1]), 1, f.name + ' utilization stays 0-100%');
      }
      const ys = (U.cumulativeChart(snap, C).match(/<text class="ch-val" x="[\d.]+" y="([\d.]+)"/g) || []).map(function (x) { return Number(x.match(/y="([\d.]+)"/)[1]); });
      if (d.monthsClosed === 12) assert(Math.abs(ys[0] - ys[1]) >= 12.9, f.name + ': end labels ' + ys.join(' / '));
    });
  });

  test('stats screen: each raw number sits above its own raw bar (never over the goal-credit bar), clear of the credit bar and the goal mark', function () {
    const U = PM.statsui, C = PM.config;
    const attr = function (tag, name) { return Number(tag.match(new RegExp(' ' + name + '="([\\d.\\-]+)"'))[1]); };
    // A year like the hand test: October 6,139 raw under a much taller goal-credit bar; plus months where the goal mark is
    // just above the raw bar, where credit equals raw, and where the raw bar is the taller one.
    const user = { delivery: { raw: [3300, 3900, 4100, 4500, 4700, 5200, 5900, 5600, 5000, 6139, 4100, 3729],
      credit: [3500, 4300, 4300, 5600, 5100, 6100, 7000, 6100, 5900, 9050, 4100, 3600], base: C.months.map(function (m) { return m.target; }),
      met: null, monthsClosed: 12, monthsMet: 0 } };
    delete user.delivery.met;
    const fixtures = chartFixtures().map(function (f) { return { name: f.name, snap: PM.stats.snapshot(f.s, E) }; }).concat([{ name: 'hand-test-like year', snap: user }]);
    let nudged = 0, centred = 0, raised = 0;
    fixtures.forEach(function (f) {
      const html = U.monthlyChart(f.snap, C);
      f.snap.delivery.raw.forEach(function (v, i) {
        if (v === null) return;
        const bar = html.match(new RegExp('<rect class="ch-bar" data-month="' + i + '"[^>]*>'))[0], cr = html.match(new RegExp('<rect class="ch-credit" data-month="' + i + '"[^>]*>'))[0];
        const goal = html.match(new RegExp('<line class="ch-goal" data-month="' + i + '"[^>]*>'))[0];
        const lab = html.match(new RegExp('<text class="ch-val ch-rawval" data-month="' + i + '"[^>]*>([^<]*)</text>'));
        const what = f.name + ' month ' + i;
        eq(lab[1], U.num(v), what + ': the label is the raw number');
        const bx = attr(bar, 'x'), bw = attr(bar, 'width'), by = attr(bar, 'y'), cx = attr(cr, 'x'), cy = attr(cr, 'y'), gy = attr(goal, 'y1');
        const lx = attr(lab[0], 'x'), ly = attr(lab[0], 'y'), anchor = lab[0].match(/text-anchor="(\w+)"/)[1], w = U.labelWidth(lab[1]);
        if (anchor === 'middle') { centred++; near(lx, bx + bw / 2, what + ': label centred on the raw bar', 0.02); }
        else { nudged++; eq(anchor, 'end', what); near(lx, bx + bw, what + ': nudged label ends at the raw bar\'s right edge', 0.02); }
        const left = anchor === 'middle' ? lx - w / 2 : lx - w, right = anchor === 'middle' ? lx + w / 2 : lx;
        assert(left < bx + bw && right > bx, what + ': the label is over the raw bar');
        assert(ly <= by - 3.9, what + ': the label is above the raw bar');
        assert(!(right > cx && cy < ly + 2.5), what + ': the label does not overlap the goal-credit bar');
        assert(!(gy - 1 < ly + 2.5 && gy + 1 > ly - 8.5), what + ': the label does not cross the goal mark');
        if (i > 0 && f.snap.delivery.raw[i - 1] !== null) {
          const pg = html.match(new RegExp('<line class="ch-goal" data-month="' + (i - 1) + '"[^>]*>'))[0], pc = html.match(new RegExp('<rect class="ch-credit" data-month="' + (i - 1) + '"[^>]*>'))[0];
          const pgy = attr(pg, 'y1'), pgx = attr(pg, 'x2'), pcx = attr(pc, 'x') + attr(pc, 'width'), pcy = attr(pc, 'y');
          assert(!(left < pgx && pgy - 1 < ly + 2.5 && pgy + 1 > ly - 8.5), what + ': clear of the previous month\'s goal mark');
          assert(!(left < pcx && pcy < ly + 2.5), what + ': clear of the previous month\'s goal-credit bar');
        }
        if (ly < by - 4.1) raised++;
      });
    });
    assert(nudged > 0 && centred > 0 && raised > 0, 'cases covered: centred ' + centred + ', nudged ' + nudged + ', raised above a goal mark ' + raised);
    const oct = U.monthlyChart(user, C).match(/<text class="ch-val ch-rawval" data-month="9"[^>]*>/)[0], octBar = U.monthlyChart(user, C).match(/<rect class="ch-bar" data-month="9"[^>]*>/)[0];
    near(attr(oct, 'x'), attr(octBar, 'x') + attr(octBar, 'width'), 'October 6,139 sits on its raw bar, not above the 9,050 credit bar', 0.02);
    eq(U.monthlyChart(user, C).match(/data-ticks="([\d,]+)"/)[1], '0,2000,4000,6000,8000,10000', 'hand-test-like year: ticks');
  });

  test('stats screen: the monthly chart is one Tab stop (roving tabindex) and its summary explains the arrow keys', function () {
    const U = PM.statsui, C = PM.config;
    chartFixtures().forEach(function (f) {
      const snap = PM.stats.snapshot(f.s, E), html = U.monthlyChart(snap, C);
      const tabs = (html.match(/<g class="ch-month" data-month="\d+" tabindex="(-?\d)"/g) || []).map(function (x) { return x.match(/tabindex="(-?\d)"/)[1]; });
      eq(tabs.filter(function (t) { return t === '0'; }).length, 1, f.name + ': exactly one month in the Tab order');
      eq(tabs[0], '0', f.name + ': the first played month'); eq(tabs.length, snap.delivery.raw.filter(function (v) { return v !== null; }).length);
      assert(/role="group" aria-label="[^"]*one Tab stop: once it has focus, the Left and Right arrow keys move between months \(Home and End go to the first and last\), and Tab moves on\./.test(html), f.name + ': summary explains the keys');
    });
  });

  test('stats screen: the Time tab lists slow, medium and fast with no multiplier; time at the speeds of Build 18 and before is one line, "Older speeds"', function () {
    const U = PM.statsui, snap = clone(PM.stats.snapshot(control().state, E));
    const meta = { status: 'finished', seed: 4, seedSource: 'chosen', build: '19', custom: false, customOptions: [], progressLabel: 'Year complete' };
    const rowsOf = function (by) { snap.time.runSecBySpeed = by; const h = U.tabHtml('time', snap, meta, PM.config); assert(h.indexOf('×') < 0, 'no multiplier'); return (h.match(/(Slow|Medium|Fast) speed|Older speeds/g) || []).join(); };
    eq(rowsOf(snap.time.runSecBySpeed), 'Slow speed,Medium speed,Fast speed');
    // A game of Build 18 in Game history, and one moved over part-way.
    eq(rowsOf({ 1: 60, 3: 20, 5: 0, 1.5: 40 }), 'Older speeds');
    assert(/Clock running, all speeds<\/th><td[^>]*>2 min|Clock running, all speeds[^0-9]*2/.test(U.tabHtml('time', snap, meta, PM.config)), 'the total still counts them');
    eq(rowsOf({ 1: 60, 3: 20, 5: 0, 1.5: 40, slow: 10, medium: 0, fast: 5 }), 'Slow speed,Medium speed,Fast speed,Older speeds');
    eq(rowsOf({ 1: 0, 3: 0, 5: 0, 1.5: 0, slow: 10, medium: 0, fast: 5 }), 'Slow speed,Medium speed,Fast speed', 'no line for old speeds never used');
  });

  test('stats screen: Stats so far pauses a running week without counting a pause or run time, resumes only what it paused, and leaves issues and Friday alone', function () {
    const U = PM.statsui;
    const s = E.newRun(uiCfg(function (c) { c.issues.chance = 0; }), { seed: 2, weekSeconds: 60 });
    E.pickOpening(s, 0); E.startWeek(s, T0); E.syncClock(s, T0 + 10000);
    const pauses = s.stats.input.pauses;
    let tok = U.openPause(E, s, T0 + 10000);
    eq(tok.autoPaused, true); eq(s.paused, true);
    E.syncClock(s, T0 + 500000);                          // open for a long time: well past Friday in real time
    eq(s.simMs, 10000, 'no time passes'); eq(s.phase, 'running', 'Friday does not arrive while it is open'); near(s.stats.sim.runMsBySpeed.slow, 10000, 'not run time');
    eq(U.closeResume(E, s, T0 + 500000, tok), true); eq(s.paused, false);
    E.syncClock(s, T0 + 501000); near(s.stats.sim.runMsBySpeed.slow, 11000, 'counting resumes'); eq(s.stats.input.pauses, pauses, 'not a manual pause');
    E.pause(s, T0 + 501000);                              // already paused by the player
    tok = U.openPause(E, s, T0 + 502000); eq(tok.autoPaused, false);
    eq(U.closeResume(E, s, T0 + 503000, tok), false); eq(s.paused, true, 'stays paused');
    E.resume(s, T0 + 503000);
    const s2 = E.newRun(uiCfg(function (c) { c.issues.chance = 1; }), { seed: 4, weekSeconds: 60 });
    E.pickOpening(s2, 0); E.startWeek(s2, T0);
    let t = T0; while (!s2.issue) { t += 1000; E.syncClock(s2, t); }
    tok = U.openPause(E, s2, t); eq(tok.autoPaused, false, 'at an issue nothing changes'); eq(s2.paused, false); assert(s2.issue, 'issue still waiting');
    const s3 = E.newRun(uiCfg(), { seed: 4 }); E.pickOpening(s3, 0);
    tok = U.openPause(E, s3, T0); eq(tok.autoPaused, false, 'between weeks nothing changes'); eq(s3.phase, 'ready');
  });

  // ---------- drafted sheet (src/sheet.js) ----------
  test('sheet: frames, compass circles and sheet lines are the same for the same id and differ between ids', function () {
    const SH = PM.sheet;
    eq(SH.frame('trough-design'), SH.frame('trough-design'), 'same frame twice');
    assert(SH.frame('trough-design') !== SH.frame('trough-permit'), 'two stages draw different frames');
    eq(SH.compass('ce'), SH.compass('ce'), 'same compass twice');
    const frame = SH.frame('score');
    eq((frame.match(/class="ln [tblr]"/g) || []).length, 4, 'four separate strokes');
    assert(/^<span class="fr" aria-hidden="true">/.test(frame), 'one aria-hidden wrapper');
    eq((SH.frame('x', { pencil: false }).match(/ln p[tl]/g) || []).length, 0, 'no pencil lines when turned off');
    eq((SH.frame('x', { pencil: true }).match(/ln p[tl]/g) || []).length, 2, 'two pencil lines when asked for');
    // Every stroke overshoots (negative inset) and tilts by at most a fraction of a degree.
    frame.replace(/--o1:(-?[\d.]+)px;--o2:(-?[\d.]+)px;[^"]*--r:(-?[\d.]+)deg/g, function (m, a, b, r) {
      assert(Number(a) < 0 && Number(b) < 0, 'overshoot ' + m); assert(Math.abs(Number(r)) <= 0.12, 'tilt ' + r); return m;
    });
    const g = { w: 1440, h: 900, hudBase: 134, routeY: 224, troughTop: 296, troughBottom: 754, marginL: 24, marginR: 1416,
      stations: [{ id: 'ce', x: 135 }, { id: 'design', x: 369 }], dim: { id: 'slots-design', x1: 258, x2: 480, y: 754, label: '2 SLOTS' } };
    eq(SH.sheetSvg(g), SH.sheetSvg(JSON.parse(JSON.stringify(g))), 'same geometry, same sheet');
    assert(/data-test="dimension"[^>]*>.*2 SLOTS<\/text>/.test(SH.sheetSvg(g)), 'the dimension carries its label');
    assert(!/sh-construction/.test(SH.sheetSvg({ w: 390, h: 844 })), 'no construction lines without board geometry');
  });
  test('sheet (phone): the same geometry draws the same sheet; station lines stop above the stage tabs; one centre line for the open stage', function () {
    const SH = PM.sheet;
    const g = { w: 390, h: 844, layout: 'phone', hudBase: 146, routeY: 214, troughTop: 302, troughBottom: 716, marginL: 15, marginR: 377,
      stations: [{ id: 'ce', x: 40 }, { id: 'design', x: 102 }, { id: 'permit', x: 164 }], open: { id: 'design', x: 102 } };
    const svg = SH.sheetSvg(g);
    eq(svg, SH.sheetSvg(JSON.parse(JSON.stringify(g))), 'same geometry, same sheet');
    assert(/sh-construction/.test(svg), 'construction lines are drawn');
    eq((svg.match(/<g class="sh-center">/g) || []).length, 1, 'one centre line group');
    assert(/<g class="sh-center"><path d="M102(\.\d)? 254(\.\d)? V299(\.\d)?"\/><\/g>/.test(svg), 'the centre line runs from under the open tab to the column: ' + (svg.match(/<g class="sh-center">.*?<\/g>/) || [''])[0]);
    // Station verticals (x = 40, 102, 164) end above the tabs (routeY - 26 = 188, plus a small random overshoot), not at the column.
    const ends = ['40', '102', '164'].map(function (x) { const m = new RegExp('d="M' + x + '(?:\\.\\d)? [\\d.]+ V([\\d.]+)"').exec(svg); return m ? Number(m[1]) : null; });
    assert(ends.every(function (y) { return y !== null && y >= 180 && y <= 197; }), 'station lines stop above the stage tabs: ' + ends.join());
    assert(!/data-test="dimension"/.test(svg), 'no sheet dimension on a phone (the column carries its slot dimension)');
    const other = SH.sheetSvg(Object.assign({}, g, { open: { id: 'permit', x: 164 } }));
    assert(other !== svg && /sh-center"><path d="M164/.test(other), 'another open stage moves the centre line');
    eq(SH.sheetSvg(Object.assign({}, g, { open: null })).indexOf('sh-center'), -1, 'no open stage, no centre line');
  });
  test('sheet: general notes come in a fixed order, numbered over the ones that apply, and only for real conditions', function () {
    const SH = PM.sheet;
    eq(SH.notes({}).length, 0, 'nothing to say: no notes');
    const n = SH.notes({ tokens: { n: 3, max: 3 }, neck: { name: 'Design', queued: 4 }, issue: { jobId: 'Job-1', title: 'Late survey' } });
    eq(n.map(function (x) { return x.kind + x.n; }).join(), 'issue1,neck2,tokens3');
    eq(n[1].text, 'DESIGN AT CAPACITY, 4 QUEUED. BOTTLENECK.');
    eq(SH.notes({ goal: { month: 'March', raw: 4510, target: 4500 } })[0].text, 'MARCH GOAL MET: 4,510 / 4,500 RAW.');
  });

  function run(text, shard) {
    const not = !!text && text.charAt(0) === '!', key = not ? text.slice(1) : text || '', part = shard ? shard.split('/').map(Number) : [1, 1];
    return tests.filter(function (t) { return (t.name.indexOf(key) >= 0) !== not; }).filter(function (t, i) { return i % part[1] === part[0] - 1; }).map(function (t) {
      try { t.fn(); return { name: t.name, ok: true }; } catch (e) { return { name: t.name, ok: false, error: e && e.message }; }
    });
  }

  // ---------- Build 14: abilities and auto-clickers (design/abilities.md) ----------
  const AB = E.abilities;
  function abGame(jobs, ids, opts) {
    const s = treeGame(jobs, {}, 1e7, opts);
    (ids || []).forEach(function (id) { s.tree.levels[AB.get(id).node] = 1; }); // the triangle alone (no upgrades on the way)
    return s;
  }
  function equipAll(s, ids) { ids.forEach(function (id, i) { s.abilities.slots[i] = id; }); }
  // Put a Job straight into a milestone (queued, at the back of the queue).
  function place(s, id, stage, work, extra) {
    const j = E.jobById(s, id), st = s.config.stages.find(function (x) { return x.id === stage; });
    j.stage = stage; j.seq = ++s.seq; j.enteredAbs = 0;
    if (st.level === 'job') { j.cur = Object.assign({ work: work, progress: 0, active: false, issue: 0 }, extra); j.h = null; }
    else { j.cur = null; j.h = Array.from({ length: j.housings }, function () { return Object.assign({ work: work, progress: 0, active: false, done: false, issue: 0 }, extra); }); }
    return j;
  }
  const tplOf = function (s, id) { return s.config.issues.templates.find(function (t) { return t.id === id; }); };
  const lastLog = function (s) { const l = s.abilities.log; return l.length ? l[l.length - 1].text : ''; };

  test('abilities: the 15 abilities come from their tree triangles and the 5 auto-clickers from line D\'s first circles; tree text names each one', function () {
    eq(AB.LIST.length, 15); eq(AB.AUTOS.length, 5);
    eq(AB.LIST.map(function (a) { return a.name; }).join(), 'Forecast,Escalate,Node Split,Reroute,Second Look,Redesign,Pre-Submittal Meeting,Fast Resubmit,Blanket Permit,Spare Crew,Emergency Locate,Night Shift,Re-Splice,Rollback,Launch Party');
    eq(AB.LIST.map(function (a) { return AB.num(null, a.id, 'every'); }).join(), Array(15).fill(12).join(), 'every one recharges 12 weeks (Balance)');
    eq(AB.LIST.map(function (a) { return a.kind; }).join(), 'instant,issue,instant,instant,loss,instant,instant,instant,instant,instant,instant,instant,instant,instant,instant');
    eq(AB.AUTOS.map(function (a) { return a.name; }).join(), 'Desk Autopilot,Batch Plot,Status Bot,Check-In Radio,Auto-Provisioning');
    AB.LIST.forEach(function (a) {
      const n = TT.node(a.node);
      eq(n.kind, 'tri', a.name + ' is a triangle');
      eq(TT.effectText(n), 'Ability: ' + a.name + ' (every 12 weeks): ' + AB.text(null, a.id).replace(/^./, function (c) { return /^Construction /.test(AB.text(null, a.id)) ? c : c.toLowerCase(); }) + '.', a.name + ': the tree\'s text is the dock and picker line');
      assert(!/[{}]|undefined|NaN/.test(AB.text(null, a.id) + AB.sub(null, a.id)), a.name + ': every number filled in');
      ['every', 'text', 'pct', 'mult', 'weeks', 'price'].forEach(function (k) { eq(a[k], undefined, a.name + ' carries no number of its own: ' + k); });
    });
    AB.AUTOS.forEach(function (x) { const n = TT.node(x.node); assert(/^Turns on (Tally|Dot|Stamp|Rivet|Blink), the .* auto-clicker: 0\.25 clicks a second per level/.test(TT.effectText(n)) && n.line === 3 && n.pos === 0, x.name); });
    eq(AB.weeksText(3), '3w'); eq(AB.weeksText(2.1), '3w', 'rounded up'); eq(AB.weeksText(0.4), '<1w'); eq(AB.weeksText(0), '');
  });

  test('abilities: a bought triangle fills the first empty slot (stays unequipped when all are full); equip only at a quarter close; a fresh equip starts ready', function () {
    const s = treeGame(null, {}, 1e7);
    eq(JSON.stringify(s.abilities.slots), '[null,null,null]', 'a new game has nothing equipped');
    eq(E.abilitySlotView(s, 0).status, 'empty');
    ['forecast', 'spare-crew', 'night-shift', 'redesign'].forEach(function (id, i) {
      const n = TT.node(AB.get(id).node); ownPath(s, n.needs);
      const r = E.buyUnlock(s, n.id); eq(r.ok, true, id + ': ' + r.reason);
      eq(r.equipped, i < 3 ? i : undefined, id + (i < 3 ? ' fills slot ' + (i + 1) : ' stays unequipped: all three are full'));
    });
    eq(s.abilities.slots.join(), 'forecast,spare-crew,night-shift');
    eq(E.abilityOwned(s, 'redesign') && E.slotOf(s, 'redesign') === -1, true, 'Redesign owned, not equipped');
    eq(E.equipAbility(s, 'redesign', 1).ok, false, 'a full slot must be emptied first');
    eq(E.equipAbility(s, 'escalate', 0).ok, false, 'an ability not bought cannot be equipped');
    eq(E.unequipAbility(s, 1).id, 'spare-crew'); eq(E.equipAbility(s, 'redesign', 1).ok, true, 'equip into the emptied slot');
    eq(E.equipAbility(s, 'redesign', 1).ok, false, 'already equipped');
    // The next quarter close: one put back at the close it was taken out at keeps its cooldown; one that was not equipped
    // when this close opened starts ready even if it was cooling.
    s.week = 25; s.phase = 'ready'; s.simMs = 0;
    eq(E.treeWindow(s).open, true, 'Q2 close');
    const now = E.gameWeeks(s);
    s.abilities.readyAt['night-shift'] = now + 5; s.abilities.readyAt['spare-crew'] = now + 5;
    eq(E.abilitySlotView(s, 2).status, 'cooling');
    eq(E.unequipAbility(s, 2).id, 'night-shift'); eq(E.equipAbility(s, 'night-shift', 2).ok, true);
    near(E.cooldownLeft(s, 'night-shift'), 5, 'taken out and put back at the same close: still cooling');
    eq(E.unequipAbility(s, 1).id, 'redesign'); eq(E.equipAbility(s, 'spare-crew', 1).ok, true);
    near(E.cooldownLeft(s, 'spare-crew'), 0, 'equipped fresh: ready');
    // Between closes the slots are view-only.
    E.startWeek(s, T0);
    const c = E.canEquip(s); eq(c.ok, false); eq(c.reason, 'Change at Q3 close (week 36).');
    eq(E.unequipAbility(s, 0).ok, false, 'no change between closes'); eq(E.equipAbility(s, 'redesign', 0).ok, false);
  });

  test('abilities: cooldowns count game weeks through quarter closes and into the next year; a pause stops them; Spare Crew fired between weeks lasts the first workdays of the next', function () {
    const c = testCfg([jd({ id: 'LONG', housings: 2, passings: 500, work: { ce: 1000 } })]); c.weeksPerMonth = 1;
    c.months = c.months.map(function (m) { return { name: m.name, target: 1000 }; });
    c.tree.closeWeeks = [3, 6, 9, 12];
    const s = E.createGame(c); s.tokens = 2;
    const nextMonth = function (x) { eq(E.continueToNextMonth(x).ok, true, 'continue'); eq(E.skipDraft(x).ok || E.pickCard(x, 0, x.equipped.length ? x.equipped[0].familyId : undefined).ok, true, 'draft'); };
    playShortYear(s, [1100, 1000, 1000], 0); nextMonth(s);
    eq(E.treeWindow(s).open, true, 'Q1 close (week 4 ready)'); s.bonusBank = 1e7;
    ownPath(s, TT.node('construction-spare-crew').needs); eq(E.buyUnlock(s, 'construction-spare-crew').ok, true, 'buy Spare Crew');
    const base = E.stageSlots(s, 'construction');
    const f = E.fireAbility(s, 'spare-crew', T0); eq(f.ok, true, f.reason);
    near(E.cooldownLeft(s, 'spare-crew'), 12, 'fired between weeks: twelve weeks to go');
    eq(E.abilitySlotView(s, 0).status, 'running'); eq(E.abilitySlotView(s, 0).run.text, PM.abilitynumbers.NUMBERS['spare-crew'].days + '.0d', 'for the coming week');
    eq(E.fireAbility(s, 'spare-crew', T0).ok, false, 'not twice');
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s) / 2);
    near(E.cooldownLeft(s, 'spare-crew'), 11.5, 'half a week of game time later');
    eq(E.pause(s, T0 + W(s) / 2).ok, true, 'pause'); E.syncClock(s, T0 + 9 * W(s));
    near(E.cooldownLeft(s, 'spare-crew'), 11.5, 'paused: no time passes');
    E.resume(s, T0 + 9 * W(s)); E.syncClock(s, T0 + 10 * W(s));
    eq(s.phase, 'friday'); eq(E.stageSlots(s, 'construction'), base, 'fired before the week, Spare Crew is over by its end');
    s.totals.rawPassings = 1000; s.runTotals.rawPassings += 1000; E.endWeek(s); nextMonth(s);
    near(E.cooldownLeft(s, 'spare-crew'), 11, 'one week gone');
    for (let w = 5; w <= 12; w++) {
      playShortYear(s, [w === 12 ? 1500 : 1000], 0);
      if (w < 12) { nextMonth(s); }
    }
    eq(E.fiscalYearView(s).won, true, 'Year 1 won');
    near(E.cooldownLeft(s, 'spare-crew'), 3, 'nine weeks gone at the year end, quarter closes included');
    eq(E.startNextYear(s).ok, true, 'Start Year 2');
    near(E.cooldownLeft(s, 'spare-crew'), 3, 'the next year carries the cooldown on');
    eq(s.abilities.slots[0], 'spare-crew', 'and the slots');
  });

  // ---------- 24.0: the abilities' new rules (design/big-abilities.md) ----------
  const FIRE = function (s, id, t) { const r = E.fireAbility(s, id, t === undefined ? T0 : t); eq(r.ok, true, id + ': ' + r.reason); return r; };
  const withAb = function (jobs, id, opts) { const s = abGame(jobs, [id], opts); equipAll(s, [id]); return s; };
  const ready = function (s, id) { delete s.abilities.readyAt[id]; };
  const jobIds = function (s, st) { return E.stageJobs(s, st).map(function (j) { return j.id; }).join(); };
  const escal = function (s, id) { const j = E.jobById(s, id); j.special = 'escalation'; j.hp = {}; s.config.stages.forEach(function (st) { j.hp[st.id] = { max: 50, left: 50 }; }); j.dueAbs = 1e15; return j; };
  const golden = function (s, id) { const j = E.jobById(s, id); j.special = 'golden'; j.meter = 12; return j; };

  test('abilities: the 15 always cost 1,400, 7,000 and 9,000 by their place, whatever is owned; owning them raises no other price; they still raise the caps after them', function () {
    const PLACE = { 1400: 'Forecast,Reroute,Pre-Submittal Meeting,Spare Crew,Re-Splice', 7000: 'Escalate,Second Look,Fast Resubmit,Emergency Locate,Rollback', 9000: 'Node Split,Redesign,Blanket Permit,Night Shift,Launch Party' };
    const s = treeGame(null, {}, 1e7), rich = treeGame(null, { 'ce-start': 3, 'design-start': 3, 'permit-start': 3 }, 1e7);
    const costs = function (z, no) { return TT.nodes().filter(function (n) { return n.id !== no; }).map(function (n) { return n.fixedPrice ? '' : TT.cost(z, n.id); }).join(); };
    AB.LIST.forEach(function (a) {
      const p = Number(Object.keys(PLACE).find(function (k) { return PLACE[k].split(',').indexOf(a.name) >= 0; }));
      eq(TT.cost(s, a.node), p, a.name); eq(TT.cost(rich, a.node), p, a.name + ' with nine levels owned');
      const z = treeGame(null, {}, 1e7); ownPath(z, TT.node(a.node).needs); z.bonusBank = p - 1; eq(E.buyUnlock(z, a.node).ok, false);
      const before = costs(z), n = TT.bought(z), up = TT.node(a.node).span[0], cap = TT.cap(z, up);
      z.bonusBank = p; eq(E.buyUnlock(z, a.node).cost, p); eq(z.bonusBank, 0); eq(costs(z), before, 'no other price moves'); eq(TT.bought(z), n);
      assert(TT.cap(z, up) > cap || TT.node(up).maxLevel, a.name + ' raises the caps after it');
    });
    // Buying nothing else on the way: about 5,000 / 17,000 / 28,000 in all.
    ['ce', 'design', 'permit', 'construction', 'activation'].forEach(function (st) {
      AB.byStage(st).forEach(function (a) {
        const z = treeGame(null, {}, 1e7), way = []; for (let n = TT.node(a.node); n; n = n.needs && TT.node(n.needs)) way.unshift(n.id);
        const sum = way.reduce(function (t, id) { const c = TT.cost(z, id); z.tree.levels[id] = 1; return t + c; }, 0), want = { 1400: 5000, 7000: 16000, 9000: 27000 }[AB.num(null, a.id, 'price')];
        assert(Math.abs(sum / want - 1) < 0.1, a.name + ' in all: ' + sum);
      });
    });
    eq(TT.nodes().filter(function (n) { return n.kind === 'tri' && n.fixedPrice; }).length, 15, 'the other triangles keep the rule');
  });

  test('abilities: what does nothing cannot be fired and says why; an Escalation alone counts as nobody', function () {
    const WHY = { 'node-split': 'NO JOBS HERE', reroute: 'NO JOBS HERE', redesign: 'NO JOBS HERE', 'pre-submittal-meeting': 'NO JOBS HERE', 're-splice': 'NO JOBS HERE', 'fast-resubmit': 'NOTHING SENT BACK', rollback: 'NOTHING TO UNDO', 'emergency-locate': 'NOTHING TO CLEAR', escalate: 'ON AN ISSUE', 'second-look': 'ON A LOSS' };
    AB.LIST.forEach(function (a) {
      const s = withAb([jd({ id: 'X', permit: true })], a.id); E.startWeek(s, T0); s.jobs = [];
      const c = E.abilityCheck(s, a.id), before = JSON.stringify(PM.save.encodeState(s));
      if (!WHY[a.id]) { eq(c.ok, true, a.name + ' works on an empty milestone'); return; }
      eq(c.ok, false, a.name); eq(c.code, 'waiting'); eq(c.reason, WHY[a.id]); eq(E.fireAbility(s, a.id, T0).ok, false);
      eq(JSON.stringify(PM.save.encodeState(s)), before, a.name + ': nothing changed, still ready'); eq(E.abilitySlotView(s, 0).status, 'waiting');
      // Only an Escalation there.
      const b = withAb([jd({ id: 'B', permit: true })], a.id); place(b, 'B', a.stage, 5); escal(b, 'B'); E.startWeek(b, T0); eq(E.abilityCheck(b, a.id).ok, false, a.name + ', only an Escalation');
    });
    // Redesign when every Job is as large as it can be; the general reasons.
    const r = withAb([jd({ id: 'R', passings: 100 })], 'redesign'); place(r, 'R', 'design', 5); E.jobById(r, 'R').passings = r.config.scopedJobs.maxPassings; if (E.jobById(r, 'R').housingDetails) E.jobById(r, 'R').housingDetails.forEach(function (h) { h.passings = r.config.scopedJobs.maxPassings; });
    if (!E.abilityCheck(r, 'redesign').ok) eq(E.abilityCheck(r, 'redesign').reason, 'JOBS AT THE LIMIT');
    const n = withAb([jd({ id: 'N' })], 'node-split'); E.startWeek(n, T0); FIRE(n, 'node-split'); eq(E.abilityCheck(n, 'node-split').code, 'cooling'); eq(E.fireAbility(n, 'node-split', T0).ok, false);
    ready(n, 'node-split'); n.issue = E.buildIssue(n, tplOf(n, 'ce-node-conflict'), E.jobById(n, 'N')); eq(E.abilityCheck(n, 'node-split').code, 'closed', 'not while an issue is open'); n.issue = null;
    E.standStill(n, 3000, T0); eq(E.abilityCheck(n, 'node-split').reason, 'ONE AT A TIME', 'not while an effect plays'); eq(E.fireAbility(n, 'node-split', T0 + 10).ok, false);
    eq(E.fireAbility(n, 'node-split', T0 + 3001).ok, true, 'and as soon as it is over');
  });

  test('abilities: Forecast: no issue anywhere for 2 weeks: this week\'s to come, the planned ones and any planned while it runs; the week report names it; an open issue stays', function () {
    const c = uiCfg(function (c) { c.issues.chance = 1; }), s = E.newRun(c, { seed: 11, weekSeconds: 60 }), off = E.newRun(c, { seed: 11, weekSeconds: 60 });
    const at = [];
    [s, off].forEach(function (g, i) {
      E.pickOpening(g, 0); g.tree.levels[AB.get('forecast').node] = 1; g.abilities.slots[0] = 'forecast'; let t = T0;
      for (let w = 1; w <= 7; w++) {
        E.startWeek(g, t); if (!i && w === 2) { E.syncClock(g, t += 1); FIRE(g, 'forecast', t); eq(E.abilityRunning(g, 'forecast').until, E.gameWeeks(g) + 2); }
        while (g.phase === 'running') { t += D(g) / 5; E.syncClock(g, t); if (g.issue) { if (!i) at.push(E.gameWeeks(g)); E.resolveIssue(g, 0, t); } }
        if (g.phase === 'recap') E.continueToNextMonth(g); if (g.phase === 'draft') E.pickCard(g, firstPermanent(g), g.equipped[0].familyId);
      }
    });
    const inside = function (g) { return g.issueLog.filter(function (x) { return x.week === 2 || x.week === 3; }).length; };
    assert(inside(off) >= 1, 'without it there were issues'); eq(at.filter(function (w) { return w > 1.001 && w < 3; }).length, 0, 'none for two weeks: ' + at); assert(s.issueLog.some(function (x) { return x.week > 4; }), 'and issues again after it');
    assert(s.settlements[1].issue ? /Forecast/.test(JSON.stringify(s.settlements[1].issue)) : true);
    // By hand: a plan just before its end is called off, one just after it is not.
    const g = withAb([jd({ id: 'C', work: { ce: 60 } })], 'forecast', { issues: { at: 0.5, templates: ['ce-survey-gap'] } });
    E.startWeek(g, T0); E.syncClock(g, T0 + W(g) * 0.4); eq(g.issuePlan.stage, 'ce', 'still to come'); assert(g.nextIssuePlan.atMs !== null);
    FIRE(g, 'forecast', T0 + W(g) * 0.4); eq(g.issuePlan, null); eq(g.weekPlan.off.by, 'Forecast'); eq(g.nextIssuePlan.off.by, 'Forecast'); eq(g.nextIssuePlan.atMs, null);
    eq(E.planIssue(g, g.year, g.week + 2).off, undefined, 'two weeks later at 50%: after its end at 40%');
    // An issue already open: Forecast cannot be fired while it is, and does not touch it.
    const o = withAb([jd({ id: 'C', work: { ce: 60 } })], 'forecast'); E.startWeek(o, T0); o.issue = E.buildIssue(o, tplOf(o, 'ce-node-conflict'), E.jobById(o, 'C')); eq(E.fireAbility(o, 'forecast', T0).code, 'closed'); assert(o.issue);
  });

  test('abilities: Escalate and Second Look work on every issue in the game, on any milestone: the Risky win as it is written, its bonus paid, no roll', function () {
    const ST = ['ce', 'design', 'permit', 'construction', 'activation'];
    const game = function (id) {
      const s = withAb(ST.map(function (st, i) { return jd({ id: 'J' + i, housings: 2, permit: true }); }).concat([jd({ id: 'K', housings: 2, permit: true })]), id);
      ST.forEach(function (st, i) { place(s, 'J' + i, st, 9); }); place(s, 'K', 'construction', 9); E.startWeek(s, T0); return s;
    };
    let n = 0;
    PM.config.issues.templates.forEach(function (t) {
      const job = function (s) { return t.shape === 'wide' ? null : E.jobById(s, 'J' + ST.indexOf(t.stage)); };
      const plain = game('escalate'), a = game('escalate'), b = game('second-look');
      [plain, a, b].forEach(function (s) { s.issue = E.buildIssue(s, t, job(s)); });
      if (a.issue.options[1].same || a.issue.covered) return;
      const rng = a.rng.risk; plain.issue.options[1].chance = 1; b.issue.options[1].chance = -1;
      E.resolveIssue(plain, 1, T0);
      const v = E.issueAbility(a); assert(v && v.ready, t.id + ': Escalate is offered'); eq(E.resolveIssue(a, 2, T0).ok, true, t.id); eq(a.rng.risk, rng, 'no roll');
      eq(E.resolveIssue(b, 1, T0).offer, 'second-look', t.id + ': Second Look is offered'); const r = E.useLossAbility(b, T0); eq(r.outcome.success, true); eq(r.outcome.first.label, t.options[1].failure.label);
      const board = function (s) { return JSON.stringify([s.jobs, s.tempMods.map(function (m) { return Object.assign({}, m, { issueId: 0 }); }), s.issuePay]); };
      eq(board(a), board(plain), t.id + ': Escalate leaves what a win leaves'); eq(board(b), board(plain), t.id + ': Second Look too');
      eq(a.issuePay.length, 1); eq(a.issue, null); eq(b.issue, null); near(E.cooldownLeft(a, 'escalate'), 12); near(E.cooldownLeft(b, 'second-look'), 12); n++;
    });
    assert(n >= 80, 'issues tried: ' + n);
    // Covered: no ability. Cooling: shown, not usable. Accept: the loss stands and Second Look stays ready. A Safe choice: no offer.
    const s = game('escalate'); s.issue = E.buildIssue(s, tplOf(s, 'ce-node-conflict'), E.jobById(s, 'J0')); s.issue.covered = { by: 'X', pay: 0 }; eq(E.issueAbility(s), null);
    delete s.issue.covered; s.abilities.readyAt.escalate = E.gameWeeks(s) + 3; eq(E.issueAbility(s).ready, false); eq(E.issueAbility(s).readyIn, '3w'); eq(E.resolveIssue(s, 2, T0).ok, false);
    const l = game('second-look'); l.issue = E.buildIssue(l, tplOf(l, 'ce-node-conflict'), E.jobById(l, 'J0')); l.issue.options[1].chance = 0; const w = E.jobById(l, 'J0').cur.work;
    eq(E.resolveIssue(l, 1, T0).pending, true); eq(E.jobById(l, 'J0').cur.work, w, 'nothing applied while held'); eq(E.canReorder(l), false); eq(E.lossOffer(l).button, 'make it a win');
    eq(E.acceptResult(l, T0).ok, true); assert(E.jobById(l, 'J0').cur.work > w, 'the loss stands'); near(E.cooldownLeft(l, 'second-look'), 0);
    l.issue = E.buildIssue(l, tplOf(l, 'ce-node-conflict'), E.jobById(l, 'J0')); eq(E.resolveIssue(l, 0, T0).pending, undefined, 'Safe is never held');
  });

  test('abilities: Node Split: every Job here becomes two; the copy keeps hidden details and progress, has a number of its own, waits right behind, a name that never grows; the planned Jobs and the year\'s totals stay', function () {
    const s = withAb([jd({ id: 'A', housings: 2, passings: 200, work: { ce: 9 } }), jd({ id: 'G', passings: 100, work: { ce: 9 } }), jd({ id: 'B', work: { ce: 9 } }), jd({ id: 'Z', work: { ce: 9 } })], 'node-split', { slots: { ce: 1 } });
    E.startWeek(s, T0); E.syncClock(s, T0 + D(s)); golden(s, 'G'); escal(s, 'B'); E.jobById(s, 'A').name = 'Harbor Loop'; const A = E.jobById(s, 'A'), prog = A.cur.progress, sched = JSON.stringify([s.schedule, s.nextId, s.rng, s.reserveCount]); assert(prog > 0);
    const r = FIRE(s, 'node-split', T0 + D(s)); eq(Object.keys(r.copies).join(), 'Z,G,A', 'not the Escalation'); eq(r.line, '3 JOBS BECAME 6 · HALF THE BUILD WORK');
    const c = E.jobById(s, r.copies.A); eq(c.name, 'Harbor Loop Node 2'); eq(c.passings, 200); eq(c.cur.progress, prog); eq(c.cur.work, A.cur.work); eq(JSON.stringify([c.work, c.permitRequired, c.housings]), JSON.stringify([A.work, A.permitRequired, A.housings]));
    eq(E.jobById(s, r.copies.G).special, undefined, 'a Golden Job\'s copy is a normal Job'); eq(E.jobById(s, 'G').meter, 12); eq(JSON.stringify([s.schedule, s.nextId, s.rng, s.reserveCount]), sched, 'the year\'s plan untouched');
    const q = E.queueOrder(s, 'ce').map(function (j) { return j.id; }); eq(q.indexOf(r.copies.G), q.indexOf('G') + 1, q.join()); eq(q.indexOf(r.copies.Z), q.indexOf('Z') + 1); assert(q.indexOf(r.copies.A) < q.indexOf('G'), 'right behind: ' + q);
    ready(s, 'node-split'); const r2 = FIRE(s, 'node-split', T0 + D(s)), names = s.jobs.filter(function (j) { return j.split && j.split.root === 'A'; }).map(function (j) { return j.name; }).sort();
    eq(names.join(), 'Harbor Loop Node 2,Harbor Loop Node 3,Harbor Loop Node 4', 'a copy of a copy'); eq(new Set(s.jobs.map(function (j) { return j.id; })).size, s.jobs.length, 'every number once'); assert(r2.copies[r.copies.A]);
    // A whole year with it: the Jobs of the plan arrive as without it.
    const plan = function (split) { const g = E.newRun(PM.config, { seed: 5 }), first = JSON.stringify(g.schedule); E.pickOpening(g, 0); if (split) { g.tree.levels[AB.get('node-split').node] = 1; g.abilities.slots[0] = 'node-split'; } E.startWeek(g, T0); if (split) FIRE(g, 'node-split'); const res = PM.stats.snapshot(g, E).jobs.received; return [first === JSON.stringify(g.schedule), g.nextId, g.arrivalCursor, res.regular + res.reserve + res.pad + res.split + res.starter - g.jobs.length, res.regular].join(); };
    eq(plan(true), plan(false));
  });

  test('abilities: Reroute: every Job here finishes Design, skips Permitting this once and goes to Construction; reveals and sign-off pay as usual; an Escalation stays', function () {
    const s = withAb([jd({ id: 'A', permit: true, work: { design: 9, permit: 9, construction: 9 } }), jd({ id: 'B', permit: true }), jd({ id: 'G', permit: true })], 'reroute', { slots: { design: 1 } });
    ['A', 'B', 'G'].forEach(function (id) { place(s, id, 'design', 9); }); escal(s, 'B'); golden(s, 'G'); E.startWeek(s, T0); const r = FIRE(s, 'reroute');
    eq(r.targets.join(), 'A,G'); eq(jobIds(s, 'construction'), 'A,G'); eq(jobIds(s, 'permit'), ''); eq(jobIds(s, 'design'), 'B'); eq(E.jobById(s, 'G').meter, 12); eq(E.jobById(s, 'A').reroute, undefined, 'for this move only');
    const signed = E.jobById(s, 'A').signOffs.map(function (x) { return x.stage; }); eq(signed.indexOf('permit'), -1); eq(E.jobById(s, 'A').permitRequired, true);
    fxRun(s, 'construction', 'A', [{ type: 'sendBack', to: 'permit' }]); eq(E.jobById(s, 'A').stage, 'permit', 'a later send-back to Permitting still works');
    // New Jobs: Design shows housings and lines as it always does.
    const g = E.newRun(PM.config, { seed: 5 }); E.pickOpening(g, 0); g.tree.levels[AB.get('reroute').node] = 1; g.abilities.slots[0] = 'reroute'; E.startWeek(g, T0); const j = g.jobs[0]; j.stage = 'design'; j.cur = { work: 3, progress: 0, active: false, issue: 0 };
    FIRE(g, 'reroute'); eq(j.stage, 'construction'); eq(j.housingsKnown, true); eq(j.h.length, j.housings);
  });

  test('abilities: Redesign: +65% on every Job here within the size limit; nothing else', function () {
    const s = withAb([jd({ id: 'A', housings: 2, passings: 100 }), jd({ id: 'B', passings: 100 }), jd({ id: 'C', passings: 100 }), jd({ id: 'E', passings: 100 })], 'redesign', { slots: { design: 1 } });
    ['A', 'B', 'E'].forEach(function (id) { place(s, id, 'design', 5); }); escal(s, 'E'); E.startWeek(s, T0); const r = FIRE(s, 'redesign'); eq(['A', 'B', 'C', 'E'].map(function (id) { return E.jobById(s, id).passings; }).join(), '165,165,100,100'); eq(r.gain.A + r.gain.B, 130); eq(r.line, '2 JOBS, +130 PASSINGS');
    const g = E.newRun(PM.config, { seed: 5 }); E.pickOpening(g, 0); g.tree.levels[AB.get('redesign').node] = 1; g.abilities.slots[0] = 'redesign'; E.startWeek(g, T0); const j = g.jobs[0]; j.stage = 'design'; j.cur = { work: 3, progress: 0, active: false, issue: 0 };
    const max = g.config.scopedJobs.maxPassings; for (let i = 0; i < 6; i++) { ready(g, 'redesign'); E.fireAbility(g, 'redesign', T0); }
    if (j.housingDetails) { assert(j.housingDetails.every(function (h) { return h.passings <= max; }), 'the limit holds'); eq(E.abilityCheck((ready(g, 'redesign'), g), 'redesign').reason, 'JOBS AT THE LIMIT'); }
  });

  test('abilities: Pre-Submittal Meeting approves every Job here; Blanket Permit also lets every Job through for a week, a Job sent back there too; an Escalation never', function () {
    ['pre-submittal-meeting', 'blanket-permit'].forEach(function (id) {
      const s = withAb([jd({ id: 'A', permit: true, work: { construction: 30 } }), jd({ id: 'B', permit: true }), jd({ id: 'E', permit: true }), jd({ id: 'L', permit: true, work: { design: 0.3, permit: 9, construction: 30 } }), jd({ id: 'M', permit: true, work: { design: 6, permit: 9 } })], id, { slots: { permit: 1, design: 3 } });
      ['A', 'B', 'E'].forEach(function (x) { place(s, x, 'permit', 9); }); escal(s, 'E'); E.jobById(s, 'A').housings = 2; place(s, 'L', 'design', 0.3); place(s, 'M', 'design', 6); s.tree.levels['permit-issued-pay'] = 1; E.startWeek(s, T0); FIRE(s, id);
      eq(jobIds(s, 'construction'), 'A,B', id); eq(jobIds(s, 'permit'), 'E'); eq(E.jobById(s, 'A').signOffs.filter(function (x) { return x.stage === 'permit'; }).length, 1, 'signed off once');
      E.syncClock(s, T0 + 2 * D(s)); eq(E.jobById(s, 'L').stage, id === 'blanket-permit' ? 'construction' : 'permit', 'arriving later'); if (id !== 'blanket-permit') return;
      fxRun(s, 'construction', 'A', [{ type: 'sendBack', to: 'permit' }], T0 + 2 * D(s)); E.syncClock(s, T0 + 2.1 * D(s)); eq(E.jobById(s, 'A').stage, 'construction', 'approved again at once');
      eq(E.jobById(s, 'E').stage, 'permit'); E.syncClock(s, T0 + W(s)); eq(E.abilityRunning(s, id), null, 'one week'); eq(E.jobById(s, 'M').stage, E.jobById(s, 'M').stage);
    });
  });

  test('abilities: Fast Resubmit brings a Job back from Design or Permitting to where it was, finishes that milestone and moves it on, the redo dropped', function () {
    [['permit', [{ type: 'sendBack', to: 'design' }]], ['construction', [{ type: 'sendBack', to: 'design' }]], ['construction', [{ type: 'sendBack', to: 'permit' }]], ['activation', [{ type: 'sendBack', to: 'design' }]]].forEach(function (x) {
      const long = { design: 9, permit: 9 }, s = withAb([jd({ id: 'A', housings: 2, permit: true, work: long }), jd({ id: 'B', housings: 1, permit: true, work: long }), jd({ id: 'C', housings: 1, permit: true, work: long })], 'fast-resubmit', { slots: { permit: 1, construction: 2, activation: 2 } });
      ['A', 'B', 'C'].forEach(function (id) { place(s, id, x[0], 9); }); E.startWeek(s, T0); E.syncClock(s, T0 + 2 * D(s)); const A = E.jobById(s, 'A'), units = JSON.stringify((A.cur ? [A.cur] : A.h).map(function (u) { return [u.work, u.progress, u.issue]; })); assert(!/^\[\[9,0,0\]/.test(units), units);
      fxRun(s, x[0], 'A', x[1], T0 + 2 * D(s)); assert(A.stage !== x[0], 'sent back'); E.syncClock(s, T0 + 2.5 * D(s)); eq(E.homeOf(s, A), x[0]); eq(E.sentJobs(s).map(function (j) { return j.id; }).join(), 'A');
      const r = FIRE(s, 'fast-resubmit', T0 + 2.5 * D(s)); eq(r.line, '1 JOB BACK · FINISHED · MOVING ON'); eq(A.stage, { permit: 'construction', construction: 'activation', activation: 'cleared' }[x[0]], 'finished ' + x[0] + ' and moved on'); eq(A.redo, undefined); eq(A.parked === undefined || !Object.keys(A.parked).length, true);
      eq(A.signOffs.filter(function (o) { return o.stage === x[0]; }).length <= 1, true, 'signed off once'); eq(E.homeOf(s, A), null); eq(E.abilityCheck((ready(s, 'fast-resubmit'), s), 'fast-resubmit').reason, 'NOTHING SENT BACK');
    });
  });

  // How many workdays Spare Crew runs, and the housings worked on now, as "A0 A1 B0", in queue order.
  const CREW = PM.abilitynumbers.NUMBERS['spare-crew'].days;
  const working = function (s) { return E.stageJobs(s, 'construction').map(function (j) { return j.h.map(function (h, i) { return h.active ? j.id + i : ''; }).filter(Boolean).join(' '); }).filter(Boolean).join(' '); };
  const crewGame = function (n, housings, slots) { const ids = ['A', 'B', 'C', 'D2', 'E'].slice(0, n), s = withAb(ids.map(function (id) { return jd({ id: id, housings: housings, work: { construction: 40 } }); }), 'spare-crew', { slots: { construction: slots } }); ids.forEach(function (id) { place(s, id, 'construction', 40); }); return s; };
  test('abilities: Spare Crew: every Job in Construction worked on at once, one that arrives too; then the extra crews go home: the normal slots at once, the rest back in the old order with their work', function () {
    const s = withAb(['A', 'B', 'C', 'D2', 'N'].map(function (id) { return jd({ id: id, housings: 2, work: { construction: 40, permit: 0 } }); }).concat([jd({ id: 'L', housings: 1, permit: true, work: { permit: 0.5, construction: 40 } })]), 'spare-crew', { slots: { construction: 2 } });
    ['A', 'B', 'C', 'D2', 'N'].forEach(function (id) { place(s, id, 'construction', 40); }); place(s, 'L', 'permit', 0.5); E.startWeek(s, T0); const n = function () { return working(s).split(' ').length; }, order = function () { return E.stageJobs(s, 'construction').map(function (j) { return j.id; }).join(); };
    eq(working(s), 'A0 A1'); FIRE(s, 'spare-crew'); eq(n(), 10, 'all of them, the queue too'); eq(JSON.stringify(E.abilityRunning(s, 'spare-crew').had), '{"A":[0,1]}'); E.syncClock(s, T0 + D(s)); eq(n(), 11, 'and the one that arrived');
    E.syncClock(s, T0 + (CREW - 0.1) * D(s)); assert(E.abilityRunning(s, 'spare-crew') && n() === 11, 'still on the last day'); const was = order();
    E.syncClock(s, T0 + CREW * D(s) + 1); eq(E.abilityRunning(s, 'spare-crew'), null, 'over'); eq(E.stageSlots(s, 'construction'), 2); eq(working(s), 'A0 A1', 'the normal slots, at once'); eq(order(), was, 'the old order'); eq(order(), 'A,B,C,D2,N,L');
    const done = function () { return ['B', 'C', 'L'].map(function (id) { return E.jobById(s, id).h[0].progress; }); }, at = done(); assert(at.every(function (x) { return x > 0; }), 'worked on: ' + at); E.syncClock(s, T0 + (CREW + 0.9) * D(s)); eq(done().join(), at.join(), 'their work stays as it is while they wait');
    assert(/extra crews went home/.test(E.jobById(s, 'B').notes.map(function (x) { return x.text || x; }).join()), 'the Job says so');
    E.jobById(s, 'A').h.forEach(function (h) { h.progress = h.work - 0.01; }); E.syncClock(s, T0 + (CREW + 1) * D(s)); eq(working(s), 'B0 B1', 'the next in the queue'); assert(E.jobById(s, 'B').h[0].progress >= at[0], 'goes on from there');
  });
  test('abilities: Spare Crew\'s end: the Jobs worked on before it keep their slots first, wherever they stand in the queue; then queue order; an Escalation keeps its slot', function () {
    const over = function (s) { E.syncClock(s, T0 + CREW * D(s) + 1); eq(E.abilityRunning(s, 'spare-crew'), null); return working(s); };
    const a = crewGame(4, 1, 2); E.startWeek(a, T0); E.jobById(a, 'A').h[0].active = false; E.jobById(a, 'D2').h[0].active = true; eq(working(a), 'B0 D20'); FIRE(a, 'spare-crew'); eq(working(a), 'A0 B0 C0 D20'); eq(over(a), 'B0 D20', 'the two from before, not the first in the queue');
    const b = crewGame(4, 1, 2); E.startWeek(b, T0); FIRE(b, 'spare-crew'); E.jobById(b, 'A').h[0].progress = 39.99; eq(over(b), 'B0 C0', 'one of them is done: the next in the queue has its slot');
    const h = crewGame(3, 3, 4); E.startWeek(h, T0); eq(working(h), 'A0 A1 A2 B0'); FIRE(h, 'spare-crew'); eq(over(h), 'A0 A1 A2 B0', 'housing by housing');
    // An Escalation that came while it ran: first, then those from before.
    const e = crewGame(4, 1, 2); E.startWeek(e, T0); FIRE(e, 'spare-crew'); escal(e, 'D2'); eq(over(e), 'D20 A0', 'the Escalation, then the first from before'); eq(E.jobById(e, 'B').h[0].active, false);
    const z = crewGame(3, 1, 1); E.startWeek(z, T0); escal(z, 'A'); FIRE(z, 'spare-crew'); z.tempMods.push({ stage: 'construction', add: -1, untilAbs: 1e15 }); eq(over(z), 'A0', 'with no slot left an Escalation still keeps its own');
    const f = crewGame(2, 1, 3); E.startWeek(f, T0); FIRE(f, 'spare-crew'); eq(over(f), 'A0 B0', 'fewer Jobs than slots: nobody goes back');
  });
  test('abilities: a save made while Spare Crew runs ends it by the same rules; one from before that rule goes by the queue; a damaged one is refused', function () {
    const s = crewGame(5, 1, 2); E.startWeek(s, T0); E.jobById(s, 'A').h[0].active = false; E.jobById(s, 'D2').h[0].active = true; FIRE(s, 'spare-crew'); E.syncClock(s, T0 + D(s));
    const go = function (change) { const e = JSON.parse(saveText(s)); if (change) change(e.state.abilities.effects[0]); const p = PM.save.parseSave(JSON.stringify(e)); if (!p.ok) return 'refused'; const l = PM.save.loadEnvelope(p.envelope, T0).state; if (l.paused) E.resume(l, T0); eq(working(l), 'A0 B0 C0 D20 E0', 'still running after the reload'); E.syncClock(l, T0 + (CREW - 1) * D(l) + 1); eq(E.abilityRunning(l, 'spare-crew'), null); return working(l); };
    eq(go(), 'B0 D20'); eq(go(function (fx) { delete fx.had; }), 'A0 B0', 'the first version\'s save'); eq(go(function (fx) { fx.had = { A: 1 }; }), 'refused'); eq(go(function (fx) { fx.had = { A: [-1] }; }), 'refused');
  });

  test('abilities: Emergency Locate clears every slowdown, stop, lost slot and all issue-added work on the whole board, a card\'s own effects and an Escalation\'s work aside', function () {
    const s = withAb([jd({ id: 'A', housings: 2, permit: true }), jd({ id: 'B' }), jd({ id: 'P', permit: true }), jd({ id: 'E' })], 'emergency-locate', { slots: { construction: 3 } }); place(s, 'A', 'construction', 9); place(s, 'P', 'permit', 9); place(s, 'E', 'design', 9, { issue: 2 }); escal(s, 'E'); E.startWeek(s, T0);
    fxRun(s, 'construction', 'A', [{ type: 'delay', days: 3 }, { type: 'everyHousing', days: 1 }, { type: 'slow', pct: 40, days: 4 }, { type: 'slot', add: -1, days: 4 }]); fxRun(s, 'ce', 'B', [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 2 }, { type: 'stop', days: 2 }]); fxRun(s, 'permit', 'P', [{ type: 'later', stage: 'activation', days: 1, perHousing: true }]);
    s.tempMods.push({ stage: 'ce', add: 1, untilAbs: 1e15, card: 'x' }, { stage: 'ce', speed: 0.5, untilAbs: 1e15, card: 'x' });
    const n = E.troubles(s); eq(n, 6, 'four effects... and three Jobs' && 'three timed effects and three Jobs'); FIRE(s, 'emergency-locate'); eq(E.troubles(s), 0); eq(s.tempMods.length, 2, 'a card\'s stay');
    eq(E.jobById(s, 'A').h.map(function (h) { return h.work; }).join(), '9,9'); near(E.jobById(s, 'B').cur.work, E.jobById(s, 'B').work.ce); eq(E.jobById(s, 'B').extraOnce.construction, 0); eq(E.jobById(s, 'P').extra.activation, 0); eq(E.jobById(s, 'E').cur.issue, 2, 'the Escalation\'s own stays'); eq(E.abilityCheck((ready(s, 'emergency-locate'), s), 'emergency-locate').reason, 'NOTHING TO CLEAR');
    // Work done already is not given back: a housing whose own work is done finishes.
    const f = withAb([jd({ id: 'A', housings: 1 })], 'emergency-locate'); place(f, 'A', 'construction', 1); E.startWeek(f, T0); fxRun(f, 'construction', 'A', [{ type: 'delay', days: 5 }]); E.syncClock(f, T0 + 2 * D(f)); eq(E.jobById(f, 'A').stage, 'construction'); FIRE(f, 'emergency-locate', T0 + 2 * D(f)); eq(E.jobById(f, 'A').stage, 'activation', 'nothing left to do there');
  });

  test('abilities: Night Shift: three times the speed in Construction for a week; Launch Party: +50% raw for Jobs that clear in a week, Escalations left out of nothing they earn', function () {
    const mk = function (fire) { const s = withAb([jd({ id: 'K', work: { construction: 50 } }), jd({ id: 'O', work: { ce: 50 } })], 'night-shift'); place(s, 'K', 'construction', 50); E.startWeek(s, T0); if (fire) FIRE(s, 'night-shift'); E.syncClock(s, T0 + 2 * D(s)); return s; };
    const on = mk(true), off = mk(false); near(E.jobById(on, 'K').h[0].progress, 3 * E.jobById(off, 'K').h[0].progress, 'x3', 1e-9); near(E.jobById(on, 'O').cur.progress, E.jobById(off, 'O').cur.progress, 'only Construction'); near(E.abilityRunning(on, 'night-shift').until - E.gameWeeks(on), 0.6);
    const s = withAb([jd({ id: 'A', passings: 200, work: { activation: 0.5 } }), jd({ id: 'B', passings: 200, work: { activation: 4.5 } })], 'launch-party'); place(s, 'A', 'activation', 0.5); place(s, 'B', 'activation', 4.5); E.startWeek(s, T0); E.syncClock(s, T0 + D(s) / 4); FIRE(s, 'launch-party', T0 + D(s) / 4);
    E.syncClock(s, T0 + W(s)); eq(E.jobById(s, 'A').launchParty, 50); eq(E.jobById(s, 'A').extraRaw, 100, '+50% of 200'); E.endWeek(s); eq(s.settlements[0].lines.find(function (l) { return l.jobId === 'A'; }).raw, 300);
  });

  test('abilities: Re-Splice finishes every Job in Activation on the spot, a housing waiting too; each clears once; an Escalation stays', function () {
    const s = withAb([jd({ id: 'A', housings: 3, passings: 300 }), jd({ id: 'B', passings: 100 }), jd({ id: 'E', passings: 100 })], 're-splice', { slots: { activation: 1 } }); ['A', 'B', 'E'].forEach(function (id) { place(s, id, 'activation', 5); }); escal(s, 'E'); E.startWeek(s, T0); const r = FIRE(s, 're-splice');
    eq(r.line, '2 JOBS FINISHED · +50% RAW PASSINGS'); eq(E.jobById(s, 'A').stage + E.jobById(s, 'B').stage + E.jobById(s, 'E').stage, 'clearedclearedactivation'); E.syncClock(s, T0 + W(s)); E.endWeek(s); eq(s.settlements[0].lines.filter(function (l) { return l.jobId === 'A' || l.jobId === 'B'; }).map(function (l) { return l.raw; }).join(), '450,150', '+50% raw');
    // With Launch Party running the two add up: +100%, not x 2.25. A Job already cleared or cleared later has neither's extra from Re-Splice.
    const b = withAb([jd({ id: 'A', passings: 200 }), jd({ id: 'B', passings: 200, work: { activation: 9 } }), jd({ id: 'L', passings: 200, work: { ce: 0.1, design: 0.1, construction: 0.1, activation: 0.1 } })], 're-splice'); b.tree.levels[AB.get('launch-party').node] = 1; b.abilities.slots[1] = 'launch-party';
    ['A', 'B'].forEach(function (id) { place(b, id, 'activation', 9); }); E.startWeek(b, T0); FIRE(b, 'launch-party'); FIRE(b, 're-splice');
    eq(['A', 'B'].map(function (id) { return E.jobById(b, id).extraRaw; }).join(), '200,200', '+100% of 200, not +125%'); E.syncClock(b, T0 + W(b)); eq(E.jobById(b, 'L').stage, 'cleared'); eq(E.jobById(b, 'L').extraRaw, 100, 'cleared later: Launch Party only');
    E.endWeek(b); eq(b.settlements[0].lines.map(function (l) { return l.raw; }).sort().join(), '300,400,400');
  });

  test('abilities: Forecast also makes every milestone 25% faster while it runs; with Night Shift Construction gets both', function () {
    const mk = function (ids) { const s = withAb(['ce', 'design', 'permit', 'construction', 'activation'].map(function (st) { return jd({ id: st, permit: true }); }), 'forecast'); s.tree.levels[AB.get('night-shift').node] = 1; s.abilities.slots[1] = 'night-shift'; s.config.stages.forEach(function (st) { place(s, st.id, st.id, 90); }); E.startWeek(s, T0); ids.forEach(function (id) { FIRE(s, id); }); E.syncClock(s, T0 + 2 * D(s)); return s.jobs.map(function (j) { return (j.cur || j.h[0]).progress; }); };
    const off = mk([]), on = mk(['forecast']), both = mk(['forecast', 'night-shift']);
    off.forEach(function (x, i) { near(on[i], 1.25 * x, 'milestone ' + i, 1e-9); near(both[i], (i === 3 ? 3.75 : 1.25) * x, 'with Night Shift, milestone ' + i, 1e-9); });
    const s = withAb([jd({ id: 'A', work: { ce: 200 } })], 'forecast'); E.startWeek(s, T0); FIRE(s, 'forecast'); eq(E.abilityRunning(s, 'forecast').until - E.gameWeeks(s), 2);
  });

  test('abilities: Blanket Permit: Construction at double speed for that week; with Night Shift the faster of the two counts, whichever ends first', function () {
    const mk = function (ids, days) { const s = withAb([jd({ id: 'K' }), jd({ id: 'O', work: { ce: 90 } })], 'blanket-permit'); s.tree.levels[AB.get('night-shift').node] = 1; s.abilities.slots[1] = 'night-shift'; place(s, 'K', 'construction', 900); E.startWeek(s, T0); ids.forEach(function (x) { E.syncClock(s, T0 + x[1] * D(s)); FIRE(s, x[0], T0 + x[1] * D(s)); }); E.syncClock(s, T0 + days * D(s)); return s; };
    const at = function (s) { return E.jobById(s, 'K').h[0].progress; }, day = at(mk([], 1));
    near(at(mk([['blanket-permit', 0]], 2)), 4 * day, 'double', 1e-9); near(E.jobById(mk([['blanket-permit', 0]], 2), 'O').cur.progress, E.jobById(mk([], 2), 'O').cur.progress, 'only Construction');
    near(at(mk([['blanket-permit', 0], ['night-shift', 0]], 2)), 6 * day, 'three times, not five or six', 1e-9); near(at(mk([['night-shift', 0], ['blanket-permit', 0]], 2)), 6 * day, 'in either order', 1e-9);
    near(at(mk([['blanket-permit', 0], ['night-shift', 1]], 2)), 5 * day, 'one day double, one day three times', 1e-9);
    eq(E.buildSpeed(mk([['blanket-permit', 0], ['night-shift', 0]], 1)).id, 'night-shift'); eq(E.buildSpeed(mk([], 1)), null);
  });

  test('abilities: Pre-Submittal Meeting pays 150 bonus passings for each approved Job, a line of its own at the week\'s end, not doubled, after a reload too', function () {
    const s = withAb(['A', 'B', 'E'].map(function (id) { return jd({ id: id, permit: true, work: { permit: 50, construction: 99 } }); }), 'pre-submittal-meeting'); ['A', 'B', 'E'].forEach(function (id) { place(s, id, 'permit', 50); }); escal(s, 'E'); E.startWeek(s, T0);
    const bank = s.runTotals.bonusPassings, r = FIRE(s, 'pre-submittal-meeting'); eq(r.line, '2 JOBS APPROVED · +300 BONUS', 'the Escalation is not one'); eq(s.runTotals.bonusPassings, bank, 'nothing paid yet');
    const p = PM.save.parseSave(saveText(s)); eq(p.ok, true, p.reason); const L = PM.save.loadEnvelope(p.envelope, T0).state; E.resume(L, T0);
    [s, L].forEach(function (g) { E.syncClock(g, T0 + W(g)); E.endWeek(g); const l = g.settlements[0].weeklyBonuses.filter(function (b) { return /Pre-Submittal Meeting/.test(b.label); }); eq(l.length, 1); eq(l[0].label + '|' + l[0].reason + '|' + l[0].amount + '|' + l[0].applied, 'Pre-Submittal Meeting +300|2 Jobs approved|300|true'); eq(g.abilityPay, undefined, 'paid once'); });
    const bad = JSON.parse(saveText(s)); bad.state.abilityPay = [{ ability: 'nope', amount: 'x', jobs: 1 }]; eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'damaged data is refused');
  });

  test('abilities: Reroute leaves a Job a quarter of its own Construction work, Node Split half; together never less than a quarter; issue work is not cut; a Job sent back from Construction keeps its place', function () {
    const need = function (s, id) { return E.jobById(s, id).h.map(function (h) { return h.work; }).join(); };
    const s = withAb([jd({ id: 'A', housings: 2, work: { construction: 40 } }), jd({ id: 'C', work: { construction: 40 } })], 'reroute'); place(s, 'A', 'design', 9); E.startWeek(s, T0); eq(FIRE(s, 'reroute').line, '1 JOB SKIPS PERMITTING · A QUARTER OF THE WORK'); eq(need(s, 'A'), '10,10'); eq(E.jobById(s, 'C').buildShare, undefined, 'only those');
    const n = withAb([jd({ id: 'A', housings: 1, work: { ce: 9, construction: 40 } }), jd({ id: 'Q', work: { construction: 40 } })], 'node-split'); n.tree.levels[AB.get('reroute').node] = 1; n.abilities.slots[1] = 'reroute'; E.startWeek(n, T0);
    const c = FIRE(n, 'node-split').copies.A; eq(E.jobById(n, 'A').buildShare, 0.5); eq(E.jobById(n, c).buildShare, 0.5, 'both halves'); ready(n, 'node-split'); FIRE(n, 'node-split'); eq(E.jobById(n, 'A').buildShare, 0.25); ready(n, 'node-split'); FIRE(n, 'node-split'); eq(E.jobById(n, 'A').buildShare, 0.25, 'never under a quarter');
    place(n, 'A', 'design', 9); E.jobById(n, 'A').extra = { construction: 6 }; FIRE(n, 'reroute'); eq(E.jobById(n, 'A').buildShare, 0.25); eq(need(n, 'A'), '16', 'a quarter of 40, and the 6 an issue added in full');
    const L = PM.save.parseSave(saveText(n)); eq(L.ok, true, L.reason); eq(PM.save.loadEnvelope(L.envelope, T0).state.jobs.find(function (j) { return j.id === 'A'; }).buildShare, 0.25, 'after a reload');
    // Sent back from Construction to Design with a quarter of it done: a quarter of what it was, the same share done.
    const b = withAb([jd({ id: 'A', work: { design: 9, construction: 40 } })], 'reroute'); place(b, 'A', 'construction', 40); E.startWeek(b, T0); E.jobById(b, 'A').h[0].progress = 10; fxRun(b, 'construction', 'A', [{ type: 'sendBack', to: 'design' }]); FIRE(b, 'reroute'); eq(E.jobById(b, 'A').stage, 'construction'); near(E.jobById(b, 'A').h[0].work, 10); near(E.jobById(b, 'A').h[0].progress, 2.5, 'the same share done', 0.05);
  });

  test('abilities: every number is read through one place: changing it there changes the rules and the texts', function () {
    const AN = PM.abilitynumbers, N = AN.NUMBERS, keep = clone(N);
    try {
      N['spare-crew'].days = 4; N['spare-crew'].every = 9; N['spare-crew'].price = 1500; N['launch-party'].pct = 75; N['night-shift'].mult = 4; N['pre-submittal-meeting'].pay = 200; N.reroute.work = 0.25; N.forecast.days = 5;
      eq(TT.effectText(TT.node(AB.get('spare-crew').node)), 'Ability: Spare Crew (every 9 weeks): for 4 workdays, crews work on every Job in Construction at once, even the queue; then the extra crews go home.'); eq(TT.cost(treeGame(null, {}, 1), AB.get('spare-crew').node), 1500);
      assert(/\+75% raw/.test(AB.text(null, 'launch-party')) && /4 times the speed/.test(AB.text(null, 'night-shift')) && /pays 200 bonus/.test(AB.text(null, 'pre-submittal-meeting')) && /only a quarter of the work/.test(AB.text(null, 'reroute')) && /for a week/.test(AB.text(null, 'forecast')));
      const s = withAb([jd({ id: 'K' })], 'spare-crew'); E.startWeek(s, T0); FIRE(s, 'spare-crew'); near(E.cooldownLeft(s, 'spare-crew'), 9); near(E.abilityRunning(s, 'spare-crew').until - E.gameWeeks(s), 0.8);
    } finally { Object.keys(keep).forEach(function (k) { N[k] = keep[k]; }); }
  });

  test('abilities: Rollback undoes every kind of harm the last issue did, after a reload too; the good it gave stays; time lost, cleared Jobs and earlier issues are left alone', function () {
    const mk = function () { const s = withAb([jd({ id: 'A', housings: 2, passings: 200, permit: true, work: { design: 4, permit: 4 } }), jd({ id: 'B', housings: 1, passings: 100, permit: true })], 'rollback', { slots: { construction: 4 } }); place(s, 'A', 'construction', 9); place(s, 'B', 'construction', 9); E.startWeek(s, T0); E.syncClock(s, T0 + D(s)); return s; };
    const board = function (s) { return JSON.stringify([s.jobs.map(function (j) { const none = function (x) { return Object.keys(x || {}).filter(function (k) { return x[k] > 1e-9; }); }; return [j.id, j.stage, j.passings, j.cur, j.h, none(j.extra), none(j.extraOnce)]; }), s.tempMods]); };
    const KINDS = { delay: [{ type: 'delay', days: 2 }], everyHousing: [{ type: 'everyHousing', days: 1 }], every: [{ type: 'every', days: 1 }], everyLater: [{ type: 'every', days: 1, carry: 'later', stage: 'activation' }], other: [{ type: 'other', days: 2 }], later: [{ type: 'later', stage: 'activation', days: 2 }], laterEach: [{ type: 'later', stage: 'activation', days: 1, perHousing: true }],
      slot: [{ type: 'slot', add: -2, days: 4 }], slow: [{ type: 'slow', pct: 40, days: 4 }], slowAfter: [{ type: 'stop', days: 1 }, { type: 'slow', pct: 40, days: 1, after: 1 }], stop: [{ type: 'stop', days: 3 }], passings: [{ type: 'passings', pct: -20 }], sendDesign: [{ type: 'sendBack', to: 'design' }], sendPermit: [{ type: 'sendBack', to: 'permit' }, { type: 'delay', days: 1 }, { type: 'later', stage: 'construction', days: 2 }],
      all: [{ type: 'delay', days: 2 }, { type: 'passings', pct: -10 }, { type: 'slow', pct: 20, days: 2 }, { type: 'later', stage: 'activation', days: 1 }, { type: 'sendBack', to: 'design' }] };
    Object.keys(KINDS).forEach(function (k) {
      const s = mk(), was = board(s); fxRun(s, 'construction', 'A', KINDS[k], T0 + D(s)); assert(board(s) !== was, k + ' does harm'); assert(s.undo, k);
      const p = PM.save.parseSave(saveText(s)); eq(p.ok, true, p.reason); const L = PM.save.loadEnvelope(p.envelope, T0).state; E.resume(L, T0);
      [s, L].forEach(function (g) { const r = FIRE(g, 'rollback', g === L ? T0 : T0 + D(s)); eq(board(g), was, k + ': as before the issue'); eq(r.line, 'TEST ISSUE: UNDONE'); eq(E.abilityCheck((ready(g, 'rollback'), g), 'rollback').reason, 'NOTHING TO UNDO'); });
    });
    // Later: the time lost stays lost, what is left is undone; a milestone entered with the work is freed of it.
    const s = mk(); fxRun(s, 'construction', 'A', [{ type: 'later', stage: 'activation', days: 4, perHousing: true }], T0 + D(s)); const A = E.jobById(s, 'A'); A.h.forEach(function (h) { h.work = h.progress + 0.01; }); E.syncClock(s, T0 + 1.5 * D(s)); eq(A.stage, 'activation'); assert(A.h.every(function (h) { return h.issue === 4; })); FIRE(s, 'rollback', T0 + 1.5 * D(s)); eq(A.h.map(function (h) { return E.issueLeft(h); }).join(), '0,0', 'only what is done of it stays');
    // The good stays, a win leaves nothing to undo; the issue before the last is out of reach; a cleared Job too.
    const g = mk(); fxRun(g, 'construction', 'A', [{ type: 'passings', pct: 10 }, { type: 'delay', days: 2 }, { type: 'slot', add: 1, days: 3 }], T0 + D(g)); const pass = E.jobById(g, 'A').passings; assert(pass > 200); FIRE(g, 'rollback', T0 + D(g)); eq(E.jobById(g, 'A').passings, pass); eq(g.tempMods.length, 1, 'the extra slot stays');
    const h = mk(); fxRun(h, 'construction', 'A', KINDS.delay, T0 + D(h)); fxRun(h, 'construction', 'B', [], T0 + D(h)); eq(h.undo, null); eq(E.abilityCheck(h, 'rollback').reason, 'NOTHING TO UNDO');
    const c = mk(); fxRun(c, 'construction', 'A', KINDS.passings, T0 + D(c)); E.jobById(c, 'A').stage = 'cleared'; eq(E.abilityCheck(c, 'rollback').ok, false);
    const o = mk(); fxRun(o, 'construction', 'A', KINDS.stop, T0 + D(o)); E.syncClock(o, T0 + 4.5 * D(o)); eq(E.abilityCheck(o, 'rollback').ok, false, 'the stop is over');
  });

  test('abilities: the week stands still while an effect plays: no work, arrivals, issues, due dates, recharge, automatic, real or held clicks; it ends by itself, or early; never in a save, never in the stats', function () {
    const s = withAb([jd({ id: 'A', work: { ce: 50 } }), jd({ id: 'B', permit: true, work: { ce: 50 } })], 'night-shift', { issues: { at: 0.3, templates: ['ce-node-conflict'] } });
    s.tree.levels['ce-start'] = 1; s.tree.levels[AB.AUTOS[0].node] = 1; s.tree.levels[STEADY] = 1; E.startWeek(s, T0); const t = T0 + W(s) * 0.29; E.syncClock(s, t); FIRE(s, 'night-shift', t);
    E.standStill(s, 3000, t); const was = JSON.stringify(PM.save.encodeState(s)); eq(E.standing(s), true);
    for (let k = 100; k < 3000; k += 100) { E.syncClock(s, t + k); eq(E.followUp(s, 'A', t + k, 'ce').ok, false); if (E.heldClick) { const h = E.heldClick(s, 'A', t + k, 'ce'); assert(!h || !h.ok, 'no held click'); } }
    eq(JSON.stringify(PM.save.encodeState(s)), was, 'nothing moved in 2.9 seconds, the stats neither'); eq(/"still"/.test(was), false, 'not in the save');
    E.syncClock(s, t + 3100); eq(E.standing(s), false, 'over by itself'); near(s.simMs, JSON.parse(was).simMs + 100 * s.timeSpeed, 'and goes on from its end, no time caught up', 1e-6);
    // Skipped early: goes on at once. The tab hidden for an hour: only the time after its end passes. The computer's clock set back: over.
    const m = s.simMs; E.standStill(s, 3000, t + 3100); E.goOn(s, t + 3700); eq(E.standing(s), false); near(s.simMs, m, 'no time from the effect'); E.syncClock(s, t + 3750); near(s.simMs, m + 50 * s.timeSpeed, 'then on', 1e-6);
    E.standStill(s, 3000, t + 3750); E.syncClock(s, t + 1000); eq(E.standing(s), false, 'a clock set back cannot keep it still');
    // Paused before it: paused after it. Reloaded halfway: the week is there, not still.
    E.pause(s, t + 1000); E.standStill(s, 3000, t + 1000); E.syncClock(s, t + 9000); eq(s.paused, true); E.standStill(s, 3000, t + 9000);
    const p = PM.save.parseSave(saveText(s)); eq(p.ok, true, p.reason); const L = PM.save.loadEnvelope(p.envelope, t + 9500).state; eq(E.standing(L), false); assert(E.abilityRunning(L, 'night-shift'), 'and Night Shift runs'); E.resume(L, t + 9500); E.syncClock(L, t + 9600); near(L.simMs, s.simMs + 100 * s.timeSpeed, 'time goes on', 1e-6);
  });

  test('save: 22.0 and 23.0 saves (v13) become v14: abilities owned and equipped stay, no refund; recharging keeps its time; running or armed ends and is ready; a held loss keeps its result', function () {
    const s = abGame([jd({ id: 'P', permit: true, work: { permit: 9 } })], AB.LIST.map(function (a) { return a.id; })); equipAll(s, ['night-shift', 'pre-submittal-meeting', 'redesign']); place(s, 'P', 'permit', 9); E.startWeek(s, T0); E.syncClock(s, T0 + D(s));
    const now = E.gameWeeks(s), old = function (f) { const e = JSON.parse(saveText(s)); e.version = 13; e.build = '23'; delete e.state.abilities.splits; Object.assign(e.state.abilities, { armed: { 'pre-submittal-meeting': 2 }, forecast: { year: 1, week: 2 }, avoided: null, readyAt: { 'night-shift': now + 4.5, redesign: now + 3 }, effects: [{ id: 'night-shift', stage: 'construction', from: now, until: now + 0.5, total: 3, targets: [] }, { id: 'node-split', stage: 'ce', from: now, count: 3, total: 5, targets: [] }] }); e.state.jobs[0].blanket = true; if (f) f(e.state); return e; };
    const p = PM.save.parseSave(JSON.stringify(old())); eq(p.ok, true, p.reason); eq(p.fromVersion, 13); eq(p.envelope.version, PM.save.VERSION); const L = PM.save.loadEnvelope(p.envelope, T0).state;
    eq(L.abilities.slots.join(), 'night-shift,pre-submittal-meeting,redesign'); eq(JSON.stringify(L.tree.levels), JSON.stringify(s.tree.levels)); eq(L.bonusBank, s.bonusBank, 'no refund'); near(E.cooldownLeft(L, 'redesign'), 3, 'recharging: its remaining time'); eq(E.cooldownLeft(L, 'night-shift') + E.cooldownLeft(L, 'pre-submittal-meeting'), 0, 'running and armed: over, ready');
    eq(L.abilities.effects.length, 0); eq(L.abilities.armed, undefined); eq(L.jobs[0].blanket, undefined); eq(E.rateOf ? 1 : 1, 1); E.resume(L, T0); eq(E.fireAbility(L, 'pre-submittal-meeting', T0).ok, true, 'and works by its new rules'); eq(L.jobs[0].stage, 'construction');
    // A lost roll held for an old ability: with Second Look ready it is offered, else only Accept.
    [['rollback', ['rollback', null, null], null], ['rollback', ['rollback', 'second-look', null], 'second-look'], ['second-look', ['second-look', null, null], 'second-look']].forEach(function (x) {
      const g = PM.save.parseSave(JSON.stringify(old(function (z) { z.abilities.slots = x[1]; z.abilities.effects = []; z.abilities.armed = {}; const iss = E.buildIssue(s, tplOf(s, 'permit-drawings'), E.jobById(s, 'P')); iss.pending = { choice: 1, outcome: { kind: 'risky', success: false, roll: 0.9, chance: 0.4, label: iss.options[1].failure.label, consequences: iss.options[1].failure.consequences }, ability: x[0], slot: 0 }; z.issue = JSON.parse(JSON.stringify(iss)); })));
      eq(g.ok, true, g.reason); const G = PM.save.loadEnvelope(g.envelope, T0).state; eq(E.lossOffer(G) ? E.lossOffer(G).id : null, x[2]); if (!x[2]) eq(E.useLossAbility(G, T0).ok, false); eq(E.acceptResult(G, T0).ok, true); eq(G.jobs[0].stage, 'design', 'the loss stands');
    });
    [function (z) { z.abilities.splits = -1; }, function (z) { z.abilities.effects = [{ id: 'night-shift', targets: [] }]; }, function (z) { z.undo = { jobs: 3 }; }].forEach(function (f, i) { const bad = JSON.parse(saveText(s)); f(bad.state); eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'damage ' + i); });
  });


  test('issue-added work: tracked per unit as the last part of the work (delay, later work, a redo, another Job\'s, cuts); min(issue, work left); shown by jobView', function () {
    const s = abGame([jd({ id: 'A', housings: 2, work: { construction: 4 } }), jd({ id: 'B', housings: 1, work: { construction: 4 } }), jd({ id: 'C', work: { ce: 4 } })], []);
    place(s, 'A', 'construction', 4); place(s, 'B', 'construction', 4); E.startWeek(s, T0);
    const A = E.jobById(s, 'A'), B = E.jobById(s, 'B'), C = E.jobById(s, 'C');
    s.issue = E.buildIssue(s, tplOf(s, 'cons-bad-cable'), A); E.resolveIssue(s, 0, T0);
    eq(A.h.map(function (h) { return h.issue; }).join(), '4,0', '+4 days on the housing the issue hit');
    s.issue = E.buildIssue(s, tplOf(s, 'cons-crew-no-show'), A); s.issue.options[1].chance = 0; E.resolveIssue(s, 1, T0);
    eq(B.h[0].issue, 2, 'a lost diverted crew\'s 2 days land on the other Job'); eq(A.h.map(function (h) { return h.issue; }).join(), '8,4', 'and +4 on every housing here');
    E.syncClock(s, T0 + D(s));
    const u = A.h[0];
    near(E.issueLeft(u), Math.min(8, u.work - u.progress), 'min(issue, work left)');
    near(E.jobView(s, A).units[0].issue, E.issueLeft(u), 'jobView carries it for the bar');
    u.progress = u.work - 1; near(E.issueLeft(u), 1, 'once the work left is under the issue part, all of it is issue work');
    s.issue = E.buildIssue(s, tplOf(s, 'ce-node-conflict'), C); s.issue.options[1].chance = 0; E.resolveIssue(s, 1, T0 + D(s));
    near(C.cur.issue, 1.5, 'CE +1.5 days'); near(C.extra.construction, 1.5, 'and +1.5 days a housing later');
    // The later work becomes issue work when the Job enters Construction; rework in Design is issue work too.
    const p = abGame([jd({ id: 'P', permit: true, work: { design: 2, permit: 4, construction: 2 }, housings: 2 })], []); place(p, 'P', 'permit', 4); E.startWeek(p, T0);
    const P = E.jobById(p, 'P'); P.extra.construction = 0.5;
    p.issue = E.buildIssue(p, tplOf(p, 'permit-drawings'), P); p.issue.options[1].chance = 0; E.resolveIssue(p, 1, T0);
    eq(P.stage, 'design'); near(P.cur.issue, 1, 'the Design redo (35% of 2 workdays, at least 1: Step 3)'); near(P.cur.work, 1);
    P.cur.progress = P.cur.work; P.stage = 'activation'; // skip ahead: enter Construction through the engine's own path
    const q = abGame([jd({ id: 'Q', housings: 2, work: { activation: 0.05, construction: 2 } })], []); const Q = E.jobById(q, 'Q');
    place(q, 'Q', 'activation', 0.05); Q.extra.activation = 0.3; Q.stage = 'construction'; Q.h = [{ work: 0.01, progress: 0, active: false, done: false, issue: 0 }, { work: 0.01, progress: 0, active: false, done: false, issue: 0 }];
    E.startWeek(q, T0); E.syncClock(q, T0 + D(q) / 4);
    eq(Q.stage, 'activation'); eq(Q.h.map(function (h) { return h.issue; }).join(), '0.3,0.3', 'later work lands on each housing as issue work');
  });

  test('auto-clickers (line D): the circle clicks the oldest active Job 0.25 times a second per level of game time (fractions carry), any speed, worth a full click; the square weights clicks, the hexagon adds 0.15 a second, the triangle adds the second-oldest Job, the end every Job (+20% a further level); nothing while paused', function () {
    const D = {}; TT.nodes('construction').filter(function (n) { return n.line === 3 && !n.branch; }).forEach(function (n) { D[n.shape] = n.id; });
    eq([D.circle, D.square, D.tri, D.hex, D.end].join(), 'construction-check-in-radio,construction-crew-app,construction-dispatch-board,construction-gps-tracking,construction-self-dispatch', 'line D: circle, square, triangle, hexagon, end');
    const mk = function (levels, speed, jobs) {
      const s = abGame((jobs || ['K1', 'K2']).map(function (id) { return jd({ id: id, work: { construction: 50 } }); }), []);
      s.tree.levels['construction-start'] = 3;
      Object.keys(levels).forEach(function (id) { ownPath(s, id); s.tree.levels[id] = levels[id]; });
      (jobs || ['K1', 'K2']).forEach(function (id) { place(s, id, 'construction', 50); });
      E.startWeek(s, T0); if (speed) E.setTimeSpeed(s, speed, T0);
      return s;
    };
    const prog = function (s, id) { return E.jobById(s, id).h[0].progress; };
    const click = PM.config.followUp.workDaysPerClickAt1x; // nothing on line A: no click bonus
    const off = mk({}); E.syncClock(off, T0 + 10000);
    eq(E.autoStages(off).join(), '', 'nothing without line D');
    const one = mk({ 'construction-check-in-radio': 1 });
    eq(E.autoStages(one).join() + ' ' + E.autoRate(one, 'construction'), 'construction 0.25', 'level 1: 0.25 clicks a second');
    E.syncClock(one, T0 + 10000);
    eq(one.abilities.auto.count.construction, 2, 'ten seconds at level 1: 2 whole clicks');
    near(one.abilities.auto.acc.construction, 0.5, 'the half click carries', 1e-9);
    E.syncClock(one, T0 + 12000); eq(one.abilities.auto.count.construction, 3, 'and lands two seconds later');
    const two = mk({ 'construction-check-in-radio': 2 }); E.syncClock(two, T0 + 10000);
    eq(two.abilities.auto.count.construction, 5, 'level 2: 0.5 a second, 5 clicks in ten seconds');
    near(prog(two, 'K1') - prog(off, 'K1'), 5 * click, 'each a full click on the oldest Job', 1e-9);
    near(prog(two, 'K2'), prog(off, 'K2'), 'the other Job gets none', 1e-12);
    const fast = mk({ 'construction-check-in-radio': 2 }, FAST); E.syncClock(fast, T0 + 3751);
    eq(fast.abilities.auto.count.construction, 5, 'at fast: the same clicks in 3.75 real seconds (game time)');
    E.pause(two, T0 + 10000); E.syncClock(two, T0 + 60000);
    eq(two.abilities.auto.count.construction, 5, 'paused: no clicks');
    // The square: +15% a level on each click.
    const sq = mk({ 'construction-check-in-radio': 2, [D.square]: 2 }); E.syncClock(sq, T0 + 10000);
    near(E.autoWeight(sq, 'construction'), 1.3, 'square level 2: clicks worth 130%', 1e-12);
    near(prog(sq, 'K1') - prog(off, 'K1'), 5 * click * 1.3, 'five clicks at 130%', 1e-9);
    // The triangle: the second-oldest Job too.
    const tri = mk({ 'construction-check-in-radio': 2, 'construction-dispatch-board': 1 }, 0, ['K1', 'K2', 'K3']); E.syncClock(tri, T0 + 10000);
    eq(E.autoTargets(tri, 'construction').map(function (j) { return j.id; }).join(), 'K1,K2', 'the triangle: the two oldest');
    const offT = mk({}, 0, ['K1', 'K2', 'K3']); E.syncClock(offT, T0 + 10000);
    near(prog(tri, 'K3'), prog(offT, 'K3'), 'not the third', 1e-12);
    near(prog(tri, 'K2') - prog(offT, 'K2'), 5 * click * 1.15, 'the second-oldest gets the same clicks (square level 1 on the way)', 1e-9);
    // The hexagon: +0.15 a second a level.
    const hx = mk({ 'construction-check-in-radio': 2, [D.hex]: 2 });
    near(E.autoRate(hx, 'construction'), 0.8, 'circle level 2 + hexagon level 2: 0.5 + 0.3', 1e-12);
    // The end: every active Job; each further level +20% on each click.
    const end = mk({ 'construction-self-dispatch': 1, 'construction-check-in-radio': 2 }, 0, ['K1', 'K2', 'K3']); E.syncClock(end, T0 + 10000);
    eq(E.autoTargets(end, 'construction').map(function (j) { return j.id; }).join(), 'K1,K2,K3', 'the end: every active Job');
    const off3 = mk({}, 0, ['K1', 'K2', 'K3']); E.syncClock(off3, T0 + 10000);
    eq(end.abilities.auto.count.construction, 18, 'the hexagon on the way: 0.65 a second, 6 clicks on each of 3 Jobs');
    near(prog(end, 'K3') - prog(off3, 'K3'), 6 * click * 1.15, 'the newest gets its clicks too', 1e-9);
    end.tree.levels['construction-self-dispatch'] = 2;
    near(E.autoWeight(end, 'construction'), 1.35, 'end level 2: +20% more (square 15 + 20)', 1e-12);
  });
  test('15.1: Crew Check-In auto-clicks the oldest active Construction Job at its rate in game time (no hover), with the column\'s one stopwatch; each landing is reported', function () {
    const mk = function (rarity, speed, levels) {
      const s = abGame(['K1', 'K2'].map(function (id) { return jd({ id: id, work: { construction: 50 } }); }), []);
      s.tree.levels['construction-start'] = 3;
      Object.keys(levels || {}).forEach(function (id) { ownPath(s, id); s.tree.levels[id] = levels[id]; });
      if (rarity) s.equipped = [{ familyId: 'construction-hoverFollowUp', rarity: rarity }];
      ['K1', 'K2'].forEach(function (id) { place(s, id, 'construction', 50); });
      E.startWeek(s, T0); if (speed) E.setTimeSpeed(s, speed, T0);
      return s;
    };
    const prog = function (s, id) { return E.jobById(s, id).h[0].progress; };
    const click = PM.config.followUp.workDaysPerClickAt1x;
    const off = mk(null); E.syncClock(off, T0 + 8000);
    eq(E.autoStages(off).join(), '', 'no card, no line D: no stopwatch');
    const seen = []; E.onAutoClick(function (ev) { seen.push(ev); });
    try {
      const b = mk('B');
      eq(E.autoStages(b).join(), 'construction', 'the card alone gives Construction its stopwatch'); eq(E.autoLineStages(b).join(), '', 'line D not owned');
      near(E.autoRate(b, 'construction'), 1.25, 'Crew Check-In B: 1.25 a second', 1e-12);
      E.syncClock(b, T0 + 8000);
      eq(b.abilities.auto.count.construction, 10, 'eight seconds at 1x: 10 clicks');
      near(prog(b, 'K1') - prog(off, 'K1'), 10 * click, 'all on the oldest active Job, each a 1x click', 1e-9);
      near(prog(b, 'K2'), prog(off, 'K2'), 'the newer Job gets none', 1e-12);
      eq(b.stats.input.crew, 10, 'counted as automatic Follow Ups');
      const mine = seen.filter(function (e) { return e.state === b; });
      assert(mine.length >= 6 && mine.every(function (e) { return e.jobId === 'K1' && e.stage === 'construction' && e.workDays > 0; }), 'each landing reported: ' + mine.length);
      near(mine.reduce(function (n, e) { return n + e.workDays; }, 0), 10 * click, 'the reported time off adds up', 1e-9);
      const fast = mk('B', FAST); E.syncClock(fast, T0 + 3001);
      eq(fast.abilities.auto.count.construction, 10, 'at fast the same 10 clicks come in 3 real seconds (game time)');
      E.pause(b, T0 + 8000); E.syncClock(b, T0 + 60000); eq(b.abilities.auto.count.construction, 10, 'paused: none');
      const s = mk('S'); near(E.autoRate(s, 'construction'), 2.5, 'S: 2.5 a second', 1e-12);
      // A player's click on the newer Job is just that click: the card adds nothing to it.
      const h = mk('B'); near(E.followUp(h, 'K2', T0 + 1, 'construction').workDays, click, 'one manual click at 1x');
    } finally { E.onAutoClick(null); }
  });
  test('15.1: Crew Check-In and line D on one milestone: one stopwatch, the rates add up, and the line\'s targets and weight apply to every click', function () {
    const mk = function (line, card) {
      const g = abGame(['K1', 'K2', 'K3'].map(function (id) { return jd({ id: id, work: { construction: 50 } }); }), []);
      g.tree.levels['construction-start'] = 3;
      if (line) { ownPath(g, 'construction-check-in-radio'); g.tree.levels['construction-check-in-radio'] = 2; }
      if (card) g.equipped = [{ familyId: 'construction-hoverFollowUp', rarity: 'C' }];
      ['K1', 'K2', 'K3'].forEach(function (id) { place(g, id, 'construction', 50); });
      E.startWeek(g, T0);
      return g;
    };
    const s = mk(true, true), off = mk(false, false); E.syncClock(off, T0 + 10000);
    const prog = function (g, id) { return E.jobById(g, id).h[0].progress; };
    eq(E.autoStages(s).join(), 'construction', 'one stopwatch'); eq(E.autoLineStages(s).join(), 'construction');
    near(E.autoRate(s, 'construction'), 1.5, 'line D 0.5 + Crew Check-In C 1', 1e-12);
    E.syncClock(s, T0 + 10000);
    eq(s.abilities.auto.count.construction, 15, '1.5 a second for ten seconds');
    near(prog(s, 'K1') - prog(off, 'K1'), 15 * PM.config.followUp.workDaysPerClickAt1x, 'on the oldest Job', 1e-9);
    near(prog(s, 'K2'), prog(off, 'K2'), 'line D without its triangle: the oldest only', 1e-12);
    const tri = mk(true, true); ownPath(tri, 'construction-dispatch-board'); tri.tree.levels['construction-dispatch-board'] = 1; E.syncClock(tri, T0 + 10000);
    near(prog(tri, 'K2') - prog(off, 'K2'), 15 * PM.config.followUp.workDaysPerClickAt1x * 1.15, 'with the triangle the card\'s clicks reach the second-oldest too (square level 1 on the way)', 1e-9);
    // The card ends (unequipped): the line keeps its own rate.
    s.equipped = []; near(E.autoRate(s, 'construction'), 0.5, 'line D alone again', 1e-12);
    // Another milestone: the card only adds to its own.
    const d = abGame([jd({ id: 'D1', work: { design: 50 } })], []); d.equipped = [{ familyId: 'construction-hoverFollowUp', rarity: 'A' }];
    eq(E.autoRate(d, 'design'), 0); eq(E.autoStages(d).join(), 'construction');
  });

  test('tree: levelled ends: Risky payouts +50% a level, Post-Mortem 10 points less, Contingency Route 15% less work, Paperless Filing redoes Design 15% faster, Standby Crew and Standing Window 3% fewer issues', function () {
    const s = treeGame();
    ownPath(s, 'ce-risk-register'); ownPath(s, 'construction-zero-incident-record'); ownPath(s, 'activation-five-nines');
    near(E.payMult(s, 'ce'), 1, 'level 1: the plain payout', 1e-12);
    s.tree.levels['ce-risk-register'] = 2; near(E.payMult(s, 'ce'), 1.5, 'level 2: +50%', 1e-12);
    eq(TT.cap(s, 'ce-risk-register'), 5, 'raised by the triangle before it: up to level 5'); s.tree.levels['ce-risk-register'] = 5; near(E.payMult(s, 'ce'), 3, 'level 5: +200%', 1e-12);
    eq(TT.value(s, 'ce', 'postMortemCut') + ',' + TT.value(s, 'design', 'riskyLossWork') + ',' + TT.value(s, 'permit', 'redoDesign'), '0,0,0', 'nothing until owned');
    const lv = function (id, l) { ownPath(s, id); s.tree.levels[id] = l; };
    lv('ce-post-mortem', 3); eq(TT.value(s, 'ce', 'postMortemCut'), 20, 'Post-Mortem level 3: 20 points less (the issue costs 30%)');
    lv('design-contingency-route', 2); eq(TT.value(s, 'design', 'riskyLossWork'), 15, 'Contingency Route level 2: 15% less work');
    lv('permit-paperless-filing', 2); eq(TT.value(s, 'permit', 'redoDesign'), 15, 'Paperless Filing level 2: 15% faster');
    lv('construction-standby-crew', 2); lv('activation-standing-window', 2);
    eq(TT.value(s, 'construction', 'issueChance') - TT.value(treeGame(null, { 'construction-start': 1 }), 'construction', 'issueChance') >= 3, true, 'Standby Crew level 2: 3% less likely');
    eq(TT.value(s, 'activation', 'issueChance') >= 3, true, 'Standing Window level 2: 3% less likely');
    // In play: a Post-Mortem at level 3 costs 30%; a Risky win at Risk Register level 2 pays 225.
    const g = treeGame([jd({ id: 'A', work: { ce: 50 } }), jd({ id: 'B', work: { ce: 50 } })], null, 0, { slots: { ce: 1 } });
    ownPath(g, 'ce-post-mortem'); g.tree.levels['ce-post-mortem'] = 2; g.tree.levels['ce-utilization-dashboard'] = 1; ownPath(g, 'ce-risk-register'); g.tree.levels['ce-risk-register'] = 2;
    eq(E.startWeek(g, T0).ok, true);
    const tpl = PM.config.issues.templates.find(function (t) { return t.id === 'ce-survey-gap'; });
    const roll = function (win) {
      g.issue = E.buildIssue(g, tpl, E.jobById(g, 'A'));
      const i = g.issue.options.findIndex(function (o) { return o.kind === 'risky'; });
      g.issue.options[i].chance = win ? 1 : 0;
      return E.resolveIssue(g, i, T0);
    };
    roll(false); eq(g.tree.flags['postMortem:ce'], 0.4, 'Post-Mortem level 2: the next issue costs 40%');
    g.issue = null; g.issuePlan = { atMs: g.simMs }; g.config.issues.chance = 1;
    const next = E.buildIssue(g, tpl, E.jobById(g, 'B'));
    eq(next.treeNotes[0], 'Post-Mortem: this issue costs 40%.');
    g.issue = null; roll(true);
    eq(g.tree.pending.map(function (p) { return p.amount; }).join(), '225', 'Risk Register level 2: 150 x 1.5');
  });

  test('issue plan a week ahead: deterministic from the seed; the plan is what then happens; peeking changes nothing', function () {
    const playWeeks = function (peek) {
      const s = E.newRun(uiCfg(function (c) { c.issues.chance = 0.8; }), { seed: 11, weekSeconds: 60 });
      E.pickOpening(s, 0);
      let t = T0; const seen = [];
      for (let w = 1; w <= 16; w++) {
        if (peek) seen.push(clone(E.comingPlan(s)));
        E.startWeek(s, t);
        if (!peek) seen.push(clone(s.nextIssuePlan));
        while (s.phase === 'running') { t += D(s) / 5; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
        if (s.phase === 'draft') E.pickCard(s, firstPermanent(s), s.equipped[0].familyId);
        else if (s.phase === 'recap') { E.continueToNextMonth(s); E.pickCard(s, firstPermanent(s), s.equipped[0].familyId); }
      }
      return { s: s, seen: seen };
    };
    const a = playWeeks(true), b = playWeeks(false);
    eq(JSON.stringify([a.s.rng, a.s.issueLog, a.s.settlements]), JSON.stringify([b.s.rng, b.s.issueLog, b.s.settlements]), 'peeking at the plan changes no draw');
    let planned = 0, happened = 0;
    a.seen.forEach(function (p, i) {
      const week = i + 1, log = a.s.issueLog.filter(function (r) { return r.week === week; });
      eq(p.week, week, 'the plan is for week ' + week);
      if (p.stage === null) eq(log.length, 0, 'week ' + week + ': no issue planned, none happened');
      else { planned++; if (log.length) { happened++; eq(log[0].stage, p.stage, 'week ' + week + ': the planned milestone'); } }
    });
    assert(planned >= 8 && happened >= planned - 2, 'planned issues happen (' + happened + ' of ' + planned + ')');
    eq(JSON.stringify(b.seen[0]), JSON.stringify(a.seen[1]), 'week 2 was planned when week 1 started');
  });

  test('autoplay with abilities: Instants fire when ready, held losses are answered (or accepted without), and runs stay deterministic', function () {
    const cfg = clone(PM.config);
    const setup = function (s) { ['night-shift', 'second-look', 'emergency-locate'].forEach(function (id, i) { s.tree.levels[E.abilities.get(id).node] = 1; s.abilities.slots[i] = id; }); };
    const on = AP.playMonth(E, cfg, { seed: 5, strategy: 'good', months: 3, abilities: true, setup: setup, tree: 'progress' });
    assert(on.state.abilities.log.some(function (e) { return e.id === 'night-shift'; }), 'Night Shift fired');
    assert(!on.state.issue, 'no issue left open');
    const again = AP.playMonth(E, cfg, { seed: 5, strategy: 'good', months: 3, abilities: true, setup: setup, tree: 'progress' });
    eq(JSON.stringify([again.state.abilities, again.state.issueLog.length, again.state.runTotals]), JSON.stringify([on.state.abilities, on.state.issueLog.length, on.state.runTotals]), 'the same run twice');
    const off = AP.playMonth(E, cfg, { seed: 5, strategy: 'good', months: 3, abilities: false, setup: setup, tree: 'progress' });
    eq(off.state.abilities.log.length, 0, 'without opts.abilities nothing fires (a held loss is accepted)');
  });
  test('save: a Build 13 (v4) save migrates to Build 14 (v5): owned abilities fill the slots in purchase order, autos work, no issue work; a held result saves and loads', function () {
    const s = abGame([jd({ id: 'A', housings: 2 })], []);
    [AB.get('night-shift').node, AB.get('forecast').node, 'construction-check-in-radio'].forEach(function (id) { ownPath(s, id); });
    place(s, 'A', 'construction', 3);
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 4; e.build = '13'; e.run.build = '13';
    delete e.state.abilities; delete e.state.nextIssuePlan;
    e.state.jobs.forEach(function (j) { if (j.cur) delete j.cur.issue; if (j.h) j.h.forEach(function (h) { delete h.issue; }); });
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.fromVersion, 4); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '13', 'the run keeps its build');
    const st = p.envelope.state;
    eq(st.abilities.slots.join(), 'night-shift,forecast,', 'in the order the triangles were bought');
    eq(JSON.stringify(st.abilities.readyAt) + JSON.stringify(st.abilities.effects), '{}[]', 'nothing cooling or running');
    eq(st.jobs.find(function (j) { return j.id === 'A'; }).h.map(function (h) { return h.issue; }).join(), '0,0', 'no issue-added work');
    const L = PM.save.loadEnvelope(p.envelope, 0);
    eq(E.autoStages(L.state).join(), 'construction', 'Check-In Radio works');
    eq(E.fireAbility(L.state, 'forecast', 0).ok, true, 'a migrated game fires its abilities');
    const bad = JSON.parse(saveText(s)); bad.state.abilities.slots[0] = 'nope';
    eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'an unknown ability is rejected');
    // A held result (Second Look offered) survives a save and load.
    const h = abGame([jd({ id: 'D', work: { design: 5 } })], ['second-look']); equipAll(h, ['second-look']); place(h, 'D', 'design', 5); E.startWeek(h, T0);
    h.issue = E.buildIssue(h, tplOf(h, 'design-row-conflict'), E.jobById(h, 'D')); h.issue.options[1].chance = 0; E.resolveIssue(h, 1, T0);
    const hp = PM.save.parseSave(saveText(h)); eq(hp.ok, true, hp.reason);
    const HL = PM.save.loadEnvelope(hp.envelope, 0).state;
    eq(HL.issue.pending.ability, 'second-look'); eq(E.acceptResult(HL, 0).ok, true); near(E.jobById(HL, 'D').cur.work, 6.5); // Right-of-way conflict's loss: +1.5 days (Build 18)
  });

  test('save: a Build 14 (v5) save migrates to Build 15 (v6): ids kept, the node and ends at level 1, levels over a new cap refunded at their plain price, the old auto-clicker triangle renamed and line D\'s circle at level 2, abilities unchanged, a one-time notice', function () {
    const s = abGame([jd({ id: 'A', housings: 2 })], []);
    s.bonusBank = 1000;
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 5; e.build = '14'; e.run.build = '14';
    // Build 14's tree config and levels (circle 3, square 4, octagon 5; +3 for each owned triangle around an upgrade).
    e.state.config.tree.baseCaps = { circle: 3, square: 4, octagon: 5 };
    ['startLevels', 'startGrowth', 'capPerStartLevel'].forEach(function (k) { delete e.state.config.tree[k]; });
    delete e.state.abilities.auto.acc;
    e.state.tree.levels = { 'ce-start': 1, 'ce-load-study-templates': 6, 'ce-desk-follow-ups': 4, 'ce-second-analyst': 1, 'ce-single-drop-path': 5, 'ce-queue-sweep': 3,
      'ce-desk-autopilot': 1, 'ce-survey-margin': 4, 'ce-data-hygiene': 3, 'ce-utilization-dashboard': 1, 'ce-calculated-risk': 5, 'ce-war-room': 1, 'ce-risk-register': 1,
      'construction-start': 1, 'construction-foreman-calls': 2 };
    e.state.abilities.slots = ['forecast', null, null];
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.fromVersion, 5); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '14', 'the run keeps its build');
    const st = p.envelope.state, lv = st.tree.levels;
    eq(JSON.stringify(st.config.tree.baseCaps), JSON.stringify(PM.config.tree.baseCaps), 'Build 15 caps'); eq(st.config.tree.capPerStartLevel, 1);
    eq(lv['ce-start'] + ',' + lv['ce-risk-register'] + ',' + lv['ce-second-analyst'], '1,1,1', 'the node, an end and a triangle at level 1');
    eq(lv['ce-capacity-planner'] + ',' + lv['ce-desk-autopilot'], '1,2', 'the old auto-clicker triangle is owned under its new name; line D\'s circle starts at level 2');
    eq([lv['ce-load-study-templates'], lv['ce-data-hygiene'], lv['ce-desk-follow-ups'], lv['ce-single-drop-path'], lv['ce-queue-sweep'], lv['ce-calculated-risk'], lv['construction-foreman-calls']].join(),
      '2,2,4,5,3,5,2', 'levels over a new cap come down to it (circles 6 and 3 to 2); the rest are kept');
    eq(st.tree.redrawn.levels, 5, 'five levels removed');
    // The refund: the five removed levels at their plain prices (the price formula without the ownedGrowth multiplier for
    // levels already bought), so it stays below what they would cost to buy back.
    const b = clone(st); let back = 0, buyBack = 0;
    [['ce-data-hygiene', 2], ['ce-load-study-templates', 2], ['ce-load-study-templates', 3], ['ce-load-study-templates', 4], ['ce-load-study-templates', 5]].forEach(function (x) {
      back += TT.price(b, x[0], x[1], true); buyBack += TT.price(b, x[0], x[1]); b.tree.levels[x[0]] = x[1] + 1;
    });
    eq(st.tree.redrawn.refund, back, 'refunded at the plain price'); assert(back > 0 && back < buyBack, 'less than the buy-back price (' + back + ' < ' + buyBack + ')');
    eq(TT.price(b, 'ce-load-study-templates', 2, true), 2300, 'a plain price: 900 x 1.6^2, rounded');
    near(st.bonusBank, 1000 + back, 'into the bonus bank', 1e-9);
    const L = PM.save.loadEnvelope(p.envelope, 0);
    eq(L.state.abilities.slots.join(), 'forecast,,', 'abilities unchanged');
    eq(E.autoStages(L.state).join() + ' ' + E.autoRate(L.state, 'ce'), 'ce 0.5', 'the CE auto-clicker carries over at 0.5 clicks a second');
    eq(Object.keys(TT.nodes('ce').reduce(function (o, n) { if (TT.level(L.state, n.id) > TT.cap(L.state, n.id)) o[n.id] = 1; return o; }, {})).join(), '', 'nothing over its cap');
    // The notice is shown once (ui.js drops the flag); a save without it is valid, and one with a broken flag is not.
    delete L.state.tree.redrawn;
    eq(PM.save.parseSave(PM.save.stringify(PM.save.makeSave(L.state, L.run, null, SAVE_AT))).ok, true);
    const bad = JSON.parse(saveText(s)); bad.state.tree.redrawn = { refund: 'x' };
    eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'a broken notice flag is rejected');
    const tri2 = JSON.parse(saveText(s)); tri2.state.tree.levels = { 'ce-start': 1, 'ce-load-study-templates': 1, 'ce-desk-follow-ups': 1, 'ce-second-analyst': 2 };
    eq(PM.save.parseSave(JSON.stringify(tri2)).ok, false, 'a triangle above level 1 is rejected');
    // An empty Build 14 tree: nothing to say.
    const none = JSON.parse(saveText(s)); olden(none); none.version = 5; none.build = '14'; none.state.tree.levels = {}; delete none.state.abilities.auto.acc;
    eq(PM.save.parseSave(JSON.stringify(none)).envelope.state.tree.redrawn, undefined, 'no notice when the old tree was empty');
  });


  // ---------- the ten end rewards (Build 16; design/tree-v2.md section 3) ----------
  // A short game for the ends: one long Job (nothing clears), 1,000 raw a month. monthly: one week a month (every week is a
  // month close, quarter closes at weeks 3, 6, 9, 12); otherwise four weeks a month (weekly drafts).
  function endsGame(levels, opts) {
    opts = opts || {};
    const c = testCfg([jd({ id: 'LONG', housings: 2, passings: 500, work: { ce: 1000 } })]);
    if (opts.monthly !== false) { c.weeksPerMonth = 1; c.tree.closeWeeks = [3, 6, 9, 12]; }
    c.months = c.months.map(function (m) { return { name: m.name, target: 1000 }; });
    const s = E.createGame(c, { seed: opts.seed || 5 });
    Object.keys(levels || {}).forEach(function (id) { s.tree.levels[id] = levels[id]; });
    return s;
  }
  // Play the week out with this many raw passings (a month close when it is the month's last week).
  function endsWeek(s, raw) {
    eq(E.startWeek(s, T0).ok, true, 'start'); E.syncClock(s, T0 + W(s));
    s.totals.rawPassings += raw || 0; s.runTotals.rawPassings += raw || 0;
    eq(E.endWeek(s).ok, true, 'end week');
    if (s.phase === 'recap' && !s.runComplete) eq(E.continueToNextMonth(s).ok, true, 'to the draft');
    return s;
  }
  // Finish an open draft by taking its first offer (replacing the first perk when the hand is full).
  function endsPick(s) { eq(E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined).ok, true, 'pick'); return s; }

  test('ends: Capacity Lead deals 4 cards at level 1 and 5 at level 2 in every draft (opening too); from level 3 each stage card may rise a tier, never past S', function () {
    eq(endsWeek(endsGame({}), 1100).draft.offered.length, 3, 'without it: 3');
    eq(endsWeek(endsGame({ 'ce-capacity-lead': 1 }), 1100).draft.offered.length, 4, 'level 1: a month-close draft of 4');
    eq(endsWeek(endsGame({ 'ce-capacity-lead': 2 }), 1100).draft.offered.length, 5, 'level 2: 5');
    eq(endsWeek(endsGame({ 'ce-capacity-lead': 1 }, { monthly: false }), 500).draft.offered.length, 4, 'a weekly draft too');
    eq(E.rerollDraft(Object.assign(endsWeek(endsGame({ 'ce-capacity-lead': 2 }), 1100), { tokens: 1 })).ok, true);
    const o = endsGame({ 'ce-capacity-lead': 2 });
    o.openingDealt = false; eq(E.dealOpeningDraft(o).ok, true);
    eq(o.opening.offered.length, 5, 'the opening draft: 3 + 2, one per milestone');
    eq(new Set(o.opening.offered.map(function (c) { return E.family(o, c.familyId).stage; })).size, 5);
    eq(E.tierUpChance(endsGame({ 'ce-capacity-lead': 2 })), 0, 'no tier rises before level 3');
    near(E.tierUpChance(endsGame({ 'ce-capacity-lead': 3 })), 0.1); near(E.tierUpChance(endsGame({ 'ce-capacity-lead': 5 })), 0.3, '+10% a level');
    const t = endsGame({ 'ce-capacity-lead': 5 });
    let up = 0, stage = 0;
    for (let i = 0; i < 400; i++) E.dealCards(t, 5).forEach(function (c) {
      const f = E.family(t, c.familyId);
      if (f.kind === 'fiscal') { eq(c.rarity + ',' + c.up, 'null,undefined', 'a Fiscal Close card never rises'); return; }
      assert(E.RARITIES.indexOf(c.rarity) >= 0, 'a real tier: ' + c.rarity);
      if (c.up) { up++; assert(c.rarity !== 'C', 'a risen card is above C'); }
      stage++;
    });
    assert(up > stage * 0.2 && up < stage * 0.36, 'about 30% rise (of the cards below S): ' + up + ' of ' + stage);
    const d = endsWeek(endsGame({ 'ce-capacity-lead': 5 }, { seed: 9 }), 1100);
    const risen = d.draft.offered.findIndex(function (c) { return c.up; });
    if (risen >= 0) { eq(E.pickCard(d, risen).ok, true); eq(d.equipped.concat(d.nextWeekCards).some(function (c) { return 'up' in c; }), false, 'the mark stays in the draft'); }
  });

  test('ends: Long-Range Plan: token bank 5 (+1 a level) and +1 token at each quarter close; a token earned at the limit is lost', function () {
    eq(E.maxTokens(endsGame({})), 3); eq(E.maxTokens(endsGame({ 'ce-long-range-plan': 1 })), 5); eq(E.maxTokens(endsGame({ 'ce-long-range-plan': 3 })), 7);
    const s = endsGame({ 'ce-long-range-plan': 1 });
    endsPick(endsWeek(s, 1100)); endsPick(endsWeek(s, 1100)); eq(s.tokens, 2, 'a met month earns one');
    endsWeek(s, 900);
    const q = s.monthResults[2].tokenAward;
    eq(q.status + ' ' + q.quarterTokens + ' ' + q.tokensAfter + ' / ' + q.maxTokens, 'notEarned 1 3 / 5', 'a missed quarter close still pays its token');
    endsPick(s);
    const f = endsGame({ 'ce-long-range-plan': 1 }); f.tokens = 5;
    endsWeek(f, 1100);
    eq(f.tokens + ' ' + f.monthResults[0].tokenAward.status, '5 bankFull', 'at the limit the token is lost');
    const n = endsGame({}); n.tokens = 2; endsPick(endsWeek(n, 1100)); endsPick(endsWeek(n, 1100)); endsWeek(n, 1100);
    eq(n.tokens + ' ' + n.monthResults[2].tokenAward.quarterTokens, '3 undefined', 'without it: 3 at most, no quarter token');
  });

  test('ends: Design Lead: free rerolls at month-close drafts (one; +1 a level at a quarter close), used before the paid one, lost when the draft ends', function () {
    const s = endsGame({ 'design-design-lead': 1 });
    endsWeek(s, 1100);
    eq(s.draft.free, 1, 'one at a month close'); s.tokens = 0;
    const before = s.draft.offered.map(function (c) { return c.familyId; }).join();
    const r = E.rerollDraft(s);
    eq(r.ok + ' ' + r.free + ' ' + s.draft.free + ' ' + s.tokens + ' ' + s.draft.rerolled, 'true true 0 0 false', 'free: no token, the paid reroll still there');
    assert(s.draft.offered.map(function (c) { return c.familyId; }).join() !== before, 'new offers');
    eq(E.rerollDraft(s).reason, 'No reroll tokens.', 'then the paid reroll, as before');
    s.tokens = 1; eq(E.rerollDraft(s).ok, true); eq(s.tokens + ' ' + s.draft.rerolled, '0 true');
    endsPick(s);
    endsWeek(s, 1100); eq(s.draft.free, 1, 'unused ones never pile up: one again'); endsPick(s);
    endsWeek(s, 1100); eq(s.draft.free, 1, 'a quarter close at level 1: one');
    const q = endsGame({ 'design-design-lead': 3 });
    endsPick(endsWeek(q, 1100)); eq(q.monthResults.length, 1);
    endsPick(endsWeek(q, 1100)); endsWeek(q, 1100);
    eq(q.draft.free, 3, 'a quarter close at level 3: 1 + 2');
    eq(endsWeek(endsGame({ 'design-design-lead': 3 }, { monthly: false }), 500).draft.free, 0, 'none at a weekly draft');
    eq(endsWeek(endsGame({}), 1100).draft.free, 0, 'none without it');
  });

  test('ends: Design Standards: Design perks +10% (+5% a level), shown on their faces; other milestones unchanged', function () {
    const s = endsGame({ 'design-design-standards': 1 });
    s.equipped = [{ familyId: 'design-speed', rarity: 'C' }, { familyId: 'ce-speed', rarity: 'C' }, { familyId: 'design-milestoneCredit', rarity: 'B' }];
    eq(E.perk(s, 'speed', 'design') + ' ' + E.perk(s, 'speed', 'ce') + ' ' + E.perk(s, 'milestoneCredit', 'design'), '11 10 44', 'level 1: 10 to 11, 40 to 44; CE stays 10');
    eq(E.describeCard(s, { familyId: 'design-speed', rarity: 'C' }).effect, 'Design works 11% faster.', 'the face reads the boosted number');
    s.tree.levels['design-design-standards'] = 2;
    eq(E.cardValue(s, { familyId: 'design-speed', rarity: 'B' }), 23, 'level 2: +15% (20 to 23)');
    eq(E.cardValue(s, { familyId: 'design-slots', rarity: 'C' }), 1, 'slots stay whole (1 x 1.15 rounds to 1)');
    eq(E.cardValue(s, { familyId: 'design-slots', rarity: 'S' }), 5, '4 x 1.15 = 4.6 rounds to 5');
    eq(E.stageSlots(Object.assign(s, { activeWeekCards: [{ familyId: 'design-slots', rarity: 'S' }] }), 'design'), s.config.stages.find(function (x) { return x.id === 'design'; }).slots + 5, 'and play as shown');
    eq(E.cardValue(endsGame({}), { familyId: 'design-speed', rarity: 'B' }), 20, 'without it: 20');
  });

  test('ends: Permit Lead: an upgrade raises a perk two tiers (never past S); from level 2 it may spend no token (+15% a level)', function () {
    const up = function (lv, from, seed) {
      const s = endsGame({ 'permit-permit-lead': lv }, { seed: seed });
      s.equipped = [{ familyId: 'design-speed', rarity: from }]; s.tokens = 3;
      endsWeek(s, 900);
      const r = E.upgradePerk(s, 'design-speed');
      eq(r.ok, true, r.reason);
      return { to: s.equipped[0].rarity, tokens: s.tokens, free: r.free };
    };
    eq(up(1, 'C').to + up(1, 'B').to + up(1, 'A').to, 'ASS', 'C to A, B to S, A to S');
    eq(up(0, 'C').to, 'B', 'without it: one tier');
    eq(E.upgradeTiers(endsGame({ 'permit-permit-lead': 1 })) + ' ' + E.upgradeTiers(endsGame({})), '2 1');
    let free1 = 0, free3 = 0;
    for (let i = 1; i <= 200; i++) {
      const a = up(1, 'C', i); if (a.free) free1++; else eq(a.tokens, 1, 'two tokens spent');
      const b = up(3, 'C', i); if (b.free) { free3++; eq(b.tokens, 3, 'a free upgrade spends none'); }
    }
    eq(free1, 0, 'level 1: never free');
    assert(free3 > 35 && free3 < 85, 'level 3: about 30% free (' + free3 + ' of 200)');
    const s = endsGame({ 'permit-permit-lead': 3 }); s.equipped = [{ familyId: 'design-speed', rarity: 'C' }]; s.tokens = 1; endsWeek(s, 900);
    eq(E.upgradePerk(s, 'design-speed').reason, 'An upgrade needs 2 tokens.', 'it still needs the full cost to press');
  });

  test('ends: Friends at City Hall: +1 token at a month close beaten by 10% or more (the bar 2 points lower a level); never over the bank limit', function () {
    const close = function (lv, raw, tokens) {
      const s = endsGame(lv ? { 'permit-friends-at-city-hall': lv } : {}); s.tokens = tokens || 0;
      endsWeek(s, raw);
      return s.tokens + ' ' + s.monthResults[0].tokenAward.cityHall + ' ' + s.monthResults[0].tokenAward.beatPct;
    };
    eq(close(1, 1100), '2 earned 10', 'beaten by 10%: the month token and this one');
    eq(close(1, 1099), '1 undefined 9.9', 'by 9.9%: only the month token');
    eq(close(2, 1080), '2 earned 8', 'level 2: 8% is enough');
    eq(close(2, 1079), '1 undefined 7.9');
    eq(close(1, 900), '0 undefined -10', 'a missed month: nothing');
    eq(close(1, 1200, 2), '3 bankFull 20', 'the bank fills: the extra token is lost');
    eq(close(0, 1200), '1 undefined undefined', 'without it');
    eq(E.cityHallThreshold(endsGame({ 'permit-friends-at-city-hall': 5 })), 2); eq(E.cityHallThreshold(endsGame({})), null);
  });

  test('ends: Construction Manager: reserve one extra draft card a month (two at level 2) in one slot; replacing asks; taken at a later draft as the pick; never expires', function () {
    const s = endsGame({ 'construction-construction-manager': 1 }, { monthly: false });
    endsWeek(s, 300);
    eq(E.reservesLeft(s), 1); eq(E.reservedOffer(s), null, 'nothing reserved yet');
    const card = clone(s.draft.offered[1]);
    const r = E.reserveCard(s, 1);
    eq(r.ok, true, r.reason);
    eq(s.draft.offered.length + ' ' + s.cardReserve.card.familyId + ' ' + E.reservesLeft(s), '2 ' + card.familyId + ' 0', 'it leaves the draft; the month\'s reserve is used');
    eq(E.reservedOffer(s), null, 'not offered back in the draft it was reserved in');
    eq(E.reserveCard(s, 0).reason, 'No reserves left this month.');
    endsPick(s); eq(s.equipped.length + s.nextWeekCards.length, 1, 'and the pick is still taken');
    endsWeek(s, 300);
    eq(E.reservedOffer(s).familyId, card.familyId, 'a later draft offers it first');
    assert(!s.draft.offered.some(function (c) { return c.familyId === card.familyId; }), 'and never deals it twice');
    endsPick(s); endsWeek(s, 300); endsPick(s); endsWeek(s, 1300);
    eq(s.week + ' ' + s.draft.rollover + ' ' + E.reservesLeft(s), '4 true 0', 'the month-close draft counts for the month it closes');
    endsPick(s); endsWeek(s, 300);
    eq(s.week + ' ' + E.reservesLeft(s), '5 1', 'a new month, a new reserve');
    const ask = E.reserveCard(s, 0);
    eq(ask.ok + ' ' + ask.needsReplace, 'false true', 'one slot: replacing asks first');
    const next = clone(s.draft.offered[0]);
    eq(E.reserveCard(s, 0, true).ok, true);
    eq(s.cardReserve.card.familyId, next.familyId, 'the new card replaces it; the old one goes back to the pool');
    endsPick(s); endsWeek(s, 300);
    const taken = E.reservedOffer(s).familyId, perm = E.family(s, taken).kind === 'year';
    eq(E.pickCard(s, E.RESERVED).ok, true, 'taken as the pick');
    eq(s.cardReserve.card, null, 'the reserve is empty again');
    assert((perm ? s.equipped : s.nextWeekCards).some(function (c) { return c.familyId === taken; }), 'and it is in play');
    const two = endsGame({ 'construction-construction-manager': 2 }, { monthly: false });
    endsWeek(two, 300); eq(E.reserveCard(two, 0).ok, true); eq(E.reservesLeft(two), 1, 'level 2: one left');
    endsPick(two); endsWeek(two, 300); eq(E.reserveCard(two, 0, true).ok, true); eq(E.reservesLeft(two), 0);
    eq(E.reserveCard(endsWeek(endsGame({}, { monthly: false }), 300), 0).reason, 'Reserving needs Construction Manager.');
  });

  test('ends: Construction Manager: the reserve survives a save and the year end; from level 3 a reserved card may rise a tier (+20% a level), rolled when reserved', function () {
    const s = endsGame({ 'construction-construction-manager': 1 });
    endsWeek(s, 1100); eq(E.reserveCard(s, 0).ok, true);
    const kept = clone(s.cardReserve.card);
    endsPick(s);
    const L = PM.save.loadEnvelope(PM.save.parseSave(saveText(s)).envelope, 0).state;
    eq(JSON.stringify(L.cardReserve.card), JSON.stringify(kept), 'saved and loaded');
    for (let m = 1; m < 12; m++) { endsWeek(s, 1100); if (m < 11) endsPick(s); }
    eq(s.runComplete, true); eq(E.startNextYear(s).ok, true);
    eq(JSON.stringify(s.cardReserve.card), JSON.stringify(kept), 'a new year keeps it');
    eq(s.opening.offered.some(function (c) { return c.familyId === kept.familyId; }), false, 'the opening draft never deals it');
    eq(E.pickOpening(s, 0).ok, true);
    endsWeek(s, 1100); eq(E.reservedOffer(s).familyId, kept.familyId, 'Year 2\'s first draft offers it');
    let rose = 0, n = 0;
    for (let i = 1; i <= 150; i++) {
      const g = endsGame({ 'construction-construction-manager': 4 }, { seed: i });
      endsWeek(g, 1100);
      const idx = g.draft.offered.findIndex(function (c) { return c.rarity && c.rarity !== 'S'; });
      if (idx < 0) continue;
      const from = g.draft.offered[idx].rarity;
      E.reserveCard(g, idx); n++;
      if (g.cardReserve.card.up) { rose++; eq(g.cardReserve.card.rarity, E.nextRarity(from), 'one tier up'); }
    }
    assert(rose > n * 0.25 && rose < n * 0.55, 'level 4: about 40% rise (' + rose + ' of ' + n + ')');
    const g3 = endsGame({ 'construction-construction-manager': 2 }); endsWeek(g3, 1100);
    for (let i = 0; i < 2; i++) { E.reserveCard(g3, 0, true); eq(g3.cardReserve.card.up, undefined, 'level 2: no rise'); }
  });

  test('ends: Ribbon Cutting: week cards last two weeks (the second as "1 wk"), never dealt again while in play; further levels: week cards +10%', function () {
    const s = endsGame({ 'construction-ribbon-cutting': 1 }, { monthly: false });
    endsWeek(s, 300);
    s.draft.offered[0] = { familyId: 'ce-slots', rarity: 'B' };
    endsPick(s);
    eq(s.nextWeekCards[0].weeks, 2, 'two weeks');
    const base = s.config.stages.find(function (x) { return x.id === 'ce'; }).slots;
    eq(E.startWeek(s, T0).ok, true); eq(E.stageSlots(s, 'ce'), base + 2, 'week 2');
    E.syncClock(s, T0 + W(s)); s.totals.rawPassings += 300; eq(E.endWeek(s).ok, true);
    assert(!s.draft.offered.some(function (c) { return c.familyId === 'ce-slots'; }), 'not dealt while it runs on');
    endsPick(s);
    eq(s.nextWeekCards.filter(function (c) { return c.familyId === 'ce-slots'; }).map(function (c) { return c.weeks; }).join(), '1', 'into week 3 with one week left');
    eq(E.startWeek(s, T0).ok, true); eq(E.stageSlots(s, 'ce') >= base + 2, true, 'week 3 still has it');
    E.syncClock(s, T0 + W(s)); eq(E.endWeek(s).ok, true); endsPick(s);
    eq(s.nextWeekCards.some(function (c) { return c.familyId === 'ce-slots'; }), false, 'then it is gone');
    const one = endsGame({}, { monthly: false }); endsWeek(one, 300); one.draft.offered[0] = { familyId: 'ce-slots', rarity: 'B' }; endsPick(one);
    eq(one.nextWeekCards[0].weeks, undefined, 'without it: one week, as before');
    const b = endsGame({ 'construction-ribbon-cutting': 2 });
    eq(E.cardValue(b, { familyId: 'ce-kickoff', rarity: 'C' }) + ' ' + E.cardValue(b, { familyId: 'ce-slots', rarity: 'S' }) + ' ' + E.cardValue(b, { familyId: 'ce-speed', rarity: 'C' }),
      '28 4 10', 'level 2: week cards +10% (25 to 27.5, shown and played as 28; 4 slots x 1.1 = 4.4 rounds to 4); a permanent perk unchanged');
    eq(E.cardValue(endsGame({ 'construction-ribbon-cutting': 1 }), { familyId: 'ce-kickoff', rarity: 'C' }), 25, 'level 1: no boost');
  });

  test('ends: Activation Lead doubles the S odds (3% to 6%, +1 point a level, taken from C); Fiscal Close Champion puts one Fiscal Close card in every month-close draft and pays +10% a level', function () {
    eq(JSON.stringify(E.rarityWeights(endsGame({}))), JSON.stringify(PM.config.rarityWeights));
    const w1 = E.rarityWeights(endsGame({ 'activation-activation-lead': 1 })), w3 = E.rarityWeights(endsGame({ 'activation-activation-lead': 3 }));
    eq([w1.C, w1.B, w1.A, w1.S].join() + ' ' + [w3.C, w3.S].join(), '52,30,12,6 50,8', 'level 1: S 6 of 100; level 3: 8');
    const s = endsGame({ 'activation-fiscal-close-champion': 1 });
    for (let m = 0; m < 6; m++) {
      endsWeek(s, 1100);
      const fc = s.draft.offered.filter(function (c) { return E.family(s, c.familyId).kind === 'fiscal'; });
      eq(fc.length + ' ' + fc.filter(function (c) { return c.champion; }).length, '1 1', 'month ' + (m + 1) + ': one Fiscal Close card, marked');
      if (m === 0) { s.tokens = 1; eq(E.rerollDraft(s).ok, true); eq(s.draft.offered.filter(function (c) { return c.champion; }).length, 1, 'a reroll keeps it'); }
      const i = s.draft.offered.findIndex(function (c) { return c.champion; });
      if (m === 1) { eq(E.pickCard(s, i).ok, true); assert(!('champion' in s.equipped[s.equipped.length - 1]), 'the mark stays in the draft'); }
      else eq(E.pickCard(s, s.draft.offered.findIndex(function (c) { return !c.champion; }), s.equipped.length ? s.equipped[0].familyId : undefined).ok, true);
    }
    const wk = endsGame({ 'activation-fiscal-close-champion': 1 }, { monthly: false });
    endsWeek(wk, 300); eq(wk.draft.offered.some(function (c) { return c.champion; }), false, 'a weekly draft is not forced');
    const two = endsGame({ 'activation-fiscal-close-champion': 2 });
    two.equipped = [{ familyId: 'same-hub-same-night', rarity: null }, { familyId: 'strong-finish', rarity: null }];
    eq(E.describeCard(two, two.equipped[0]).effect, 'Bonus passings worth 55% of the passings of the first pair of same-hub Jobs to clear in a week.', 'level 2: the face reads 55%');
    eq(E.describeCard(two, two.equipped[1]).effect, 'Bonus passings worth 22% of the week\'s raw passings, in a week with 3+ clears.');
    two.equipped = two.config.cardFamilies.filter(function (f) { return f.kind === 'fiscal'; }).map(function (f) { return { familyId: f.id, rarity: null }; });
    endsWeek(two, 1100);
    eq(two.draft.offered.some(function (c) { return c.champion; }), false, 'every Fiscal Close card in play: none to add');
  });

  test('save: a Build 15 (v6) save migrates to Build 16 (v7): no card reserved, no free rerolls, week cards keep one week, the ten ends at level 0; the token limit follows Long-Range Plan', function () {
    const s = endsGame({ 'ce-start': 1 }, { monthly: false });
    s.bonusBank = 500;
    endsWeek(s, 300);
    s.activeWeekCards = [{ familyId: 'ce-slots', rarity: 'B' }];
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 6; e.build = '15'; e.run.build = '15';
    delete e.state.config.ends; delete e.state.rng.ends; delete e.state.cardReserve; delete e.state.draft.free;
    e.state.tree.levels['ce-capacity-lead'] = 1; // an older build's level, which Build 15 could not have sold: refunded
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.fromVersion, 6); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '15', 'the run keeps its build');
    const st = p.envelope.state;
    eq(JSON.stringify(st.cardReserve), JSON.stringify(E.newCardReserve()), 'nothing reserved, no reserve used');
    eq(st.draft.free, 0); eq(JSON.stringify(st.config.ends), JSON.stringify(PM.config.ends));
    eq(st.rng.ends, s.rng.ends, 'the same ends stream a new game of this seed has');
    eq(st.tree.levels['ce-capacity-lead'], undefined, 'end levels start at 0');
    const b = clone(st); b.tree.levels['ce-capacity-lead'] = 0;
    near(st.bonusBank, 500 + TT.price(b, 'ce-capacity-lead', 0, true), 'refunded at its plain price', 1e-9);
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(L.activeWeekCards[0].weeks, undefined); endsPick(L);
    eq(L.nextWeekCards.some(function (c) { return c.familyId === 'ce-slots'; }), false, 'a week card in play keeps its one week');
    const over = JSON.parse(saveText(s)); over.state.tokens = 4;
    eq(PM.save.parseSave(JSON.stringify(over)).ok, false, 'four tokens without Long-Range Plan: rejected');
    over.state.tree.levels['ce-long-range-plan'] = 1;
    eq(PM.save.parseSave(JSON.stringify(over)).ok, true, 'with it, up to 5');
    const badRes = JSON.parse(saveText(s)); badRes.state.cardReserve.card = { familyId: 'nope', rarity: 'C' };
    eq(PM.save.parseSave(JSON.stringify(badRes)).ok, false, 'an unknown reserved card is rejected');
  });


  // ---------- cards v2, step 1b: draft rules and engine hooks (ArtBoards/cards-v2.md sections 3, 4 and 5) ----------
  // A test card added to a run's own card list (no shipped card uses these hooks yet).
  function addCard(s, def) {
    const d = Object.assign({ stage: 'design', name: 'Test Card ' + def.id, kind: 'year', star: false, opening: false, tiers: { C: 1, B: 2, A: 3, S: 4 },
      effects: [], text: 'Test {v}.', trigger: 'Always on.' }, def);
    s.config.cardFamilies.push(d);
    return d;
  }
  function drafted(s) { return s.draft.offered.map(function (c) { return c.familyId; }); }

  test('cards v2 dealing: a weighted draw without replacement; a star card a third as often, a card from the previous draft a quarter as often', function () {
    const s = E.createGame(PM.config, { seed: 3 });
    s.config.cardFamilies.find(function (f) { return f.id === 'permit-speed'; }).star = true;
    s.lastDraft = ['ce-speed'];
    eq(E.drawWeight(s, 'ce-speed'), 0.25); near(E.drawWeight(s, 'permit-speed'), 1 / 3, 'star'); eq(E.drawWeight(s, 'design-speed'), 1);
    s.lastDraft = ['ce-speed', 'permit-speed'];
    near(E.drawWeight(s, 'permit-speed'), 1 / 12, 'both multiply');
    s.lastDraft = ['ce-speed'];
    const n = { 'ce-speed': 0, 'permit-speed': 0, 'design-speed': 0, 'activation-speed': 0 };
    const deals = 20000; // 17.0 step 5: 150 families, so more deals for the same counts
    for (let i = 0; i < deals; i++) {
      const offered = E.dealCards(s, 3);
      eq(new Set(offered.map(function (c) { return c.familyId; })).size, 3, 'no duplicates');
      offered.forEach(function (c) { if (n[c.familyId] !== undefined) n[c.familyId]++; });
    }
    const plain = (n['design-speed'] + n['activation-speed']) / 2;
    const prev = n['ce-speed'] / plain, star = n['permit-speed'] / plain;
    // A draw without replacement lifts a light card's share a little over its weight (the heavier cards are used up first).
    assert(prev > 0.18 && prev < 0.38, 'previous-draft card about a quarter as often: ' + prev.toFixed(3));
    assert(star > 0.28 && star < 0.5 && prev < star, 'star card about a third as often: ' + star.toFixed(3));
  });

  test('cards v2 dealing: never 3 from one milestone, at most one Fiscal Close card, at any draft size', function () {
    const s = E.createGame(PM.config, { seed: 8 });
    [3, 4, 5, 6].forEach(function (count) {
      for (let i = 0; i < 300; i++) {
        const per = {}; let fc = 0;
        E.dealCards(s, count).forEach(function (c) { const f = E.family(s, c.familyId); if (f.kind === 'fiscal') fc++; else per[f.stage] = (per[f.stage] || 0) + 1; });
        assert(Object.keys(per).every(function (k) { return per[k] <= 2; }), count + ' offers: at most 2 a milestone ' + JSON.stringify(per));
        assert(fc <= 1, count + ' offers: at most one Fiscal Close card');
      }
    });
    // A short pool relaxes the caps rather than dealing fewer cards.
    const t = E.createGame(PM.config, { seed: 8 });
    t.config.cardFamilies = t.config.cardFamilies.filter(function (f) { return f.stage === 'ce'; });
    eq(E.dealCards(t, 3).length, 3, 'one milestone left: still a full draft');
  });

  test('cards v2 dealing: held families stay out (perks, every running week card including one in its last week, next week\'s, Ready cards, the reserved card)', function () {
    const s = E.createGame(PM.config, { seed: 4 });
    s.equipped = [{ familyId: 'ce-speed', rarity: 'C' }];
    s.activeWeekCards = [{ familyId: 'design-slots', rarity: 'C' }, { familyId: 'permit-kickoff', rarity: 'C', weeks: 1 }];
    s.nextWeekCards = [{ familyId: 'construction-slots', rarity: 'B' }];
    addCard(s, { id: 'design-testReady', kind: 'week', ready: true });
    s.readyCards = [{ familyId: 'design-testReady', rarity: 'C' }];
    s.cardReserve.card = { familyId: 'activation-speed', rarity: 'A' };
    const held = ['ce-speed', 'design-slots', 'permit-kickoff', 'construction-slots', 'design-testReady', 'activation-speed'];
    eq(E.heldFamilies(s).slice().sort().join(), held.slice().sort().join());
    for (let i = 0; i < 400; i++) E.dealCards(s, 5).forEach(function (c) { assert(held.indexOf(c.familyId) < 0, 'held card dealt: ' + c.familyId); });
  });

  test('cards v2 dealing: the previous-draft memory holds every card the draft showed (rerolled-away ones too) and starts from the opening draft', function () {
    const s = E.newRun(PM.config, { seed: 11 });
    const opening = s.opening.offered.map(function (c) { return c.familyId; });
    E.pickOpening(s, 0);
    eq(s.lastDraft.join(), opening.join(), 'the opening draft is the first previous draft');
    let t = playWeekScripted(s, T0);
    const first = drafted(s);
    s.tokens = 1; eq(E.rerollDraft(s).ok, true);
    const second = drafted(s);
    pickAny(s);
    eq(s.lastDraft.slice().sort().join(), first.concat(second.filter(function (id) { return first.indexOf(id) < 0; })).sort().join(), 'both sets of offers');
    const n = s.lastDraft.length;
    assert(n >= 3, 'remembered'); t = playWeekScripted(s, t); pickAny(s);
    eq(s.lastDraft.length, 3, 'only the previous draft is remembered');
  });

  test('cards v2 opening draft: the pool is the cards marked opening (35: the 25 the opening draft used and two new ones each for CE, Design, Permitting, Construction and Activation); no star cards', function () {
    const s = E.createGame(PM.config, { seed: 2 });
    eq(s.config.cardFamilies.filter(function (f) { return f.opening; }).length, 35);
    s.config.cardFamilies.forEach(function (f) { if (f.stage === 'ce' && f.opening) f.opening = f.id === 'ce-speed'; });
    s.config.cardFamilies.find(function (f) { return f.id === 'design-speed'; }).star = true;
    const seen = new Set();
    for (let seed = 1; seed <= 150; seed++) {
      const o = E.createGame(s.config, { seed: seed }); E.dealOpeningDraft(o);
      o.opening.offered.forEach(function (c) { seen.add(c.familyId); });
    }
    ['ce-hubStreak', 'ce-smallLane', 'ce-queueAging', 'ce-reworkShield', 'design-speed'].forEach(function (id) { assert(!seen.has(id), 'not in the opening pool: ' + id); });
    assert(seen.has('ce-speed') && seen.has('design-hubStreak'), 'opening cards dealt');
  });

  test('cards v2 Fiscal Close Champion (10 cards): after each reroll its card is one not yet offered; reserving its card refills the slot with another not yet offered', function () {
    const fiscalIn = function (g) { return g.draft.offered.filter(function (c) { return E.family(g, c.familyId).kind === 'fiscal'; }); };
    const s = endsWeek(endsGame({ 'activation-fiscal-close-champion': 1 }, { seed: 3 }), 1100);
    eq(fiscalIn(s).length, 1, 'one Fiscal Close card'); eq(fiscalIn(s)[0].champion, true);
    const seen = [fiscalIn(s)[0].familyId];
    s.draft.free = 3; // Design Lead's free rerolls: several rerolls in one draft
    for (let r = 0; r < 3; r++) {
      eq(E.rerollDraft(s).ok, true);
      const champ = s.draft.offered.filter(function (c) { return c.champion; });
      eq(champ.length, 1, 'reroll ' + (r + 1) + ': one Champion card'); eq(fiscalIn(s).length, 1, 'and no other Fiscal Close card');
      assert(seen.indexOf(champ[0].familyId) < 0, 'reroll ' + (r + 1) + ': not one already offered in this draft (' + champ[0].familyId + ')');
      seen.push(champ[0].familyId);
    }
    // Reserve: the Champion card's slot gets another Fiscal Close card not yet offered.
    const g = endsWeek(endsGame({ 'activation-fiscal-close-champion': 1, 'construction-construction-manager': 1 }, { seed: 7 }), 1100);
    const i = g.draft.offered.findIndex(function (c) { return c.champion; }), had = g.draft.offered[i].familyId;
    const res = E.reserveCard(g, i);
    eq(res.ok, true, res.reason);
    assert(res.refill && res.refill.familyId !== had && E.family(g, res.refill.familyId).kind === 'fiscal', 'another Fiscal Close card');
    eq(g.draft.offered[i].familyId, res.refill.familyId, 'in the same slot'); eq(g.draft.offered[i].champion, true);
    eq(g.draft.offered.length, E.draftCount(g), 'the draft keeps its size'); eq(fiscalIn(g).length, 1, 'still one Fiscal Close card in the draft');
    // None left (the other nine held): no refill.
    const q = endsGame({ 'activation-fiscal-close-champion': 1, 'construction-construction-manager': 1 }, { seed: 7 });
    q.equipped = q.config.cardFamilies.filter(function (f) { return f.kind === 'fiscal' && f.id !== had; }).map(function (f) { return { familyId: f.id, rarity: null }; });
    endsWeek(q, 1100);
    const k = q.draft.offered.findIndex(function (c) { return c.champion; });
    eq(q.draft.offered[k].familyId, had);
    eq(E.reserveCard(q, k).refill, null, 'no Fiscal Close card left: no refill');
  });

  test('cards v2 Fiscal Close (10 cards): at most one Fiscal Close card in any draft, with or without Champion', function () {
    [{}, { 'activation-fiscal-close-champion': 1 }].forEach(function (lv) {
      const g = endsGame(lv, { seed: 11 });
      let most = 0, any = 0;
      for (let i = 0; i < 400; i++) {
        const n = E.dealCards(g, 5).filter(function (c) { return E.family(g, c.familyId).kind === 'fiscal'; }).length;
        most = Math.max(most, n); if (n) any++;
      }
      eq(most, 1, (lv['activation-fiscal-close-champion'] ? 'with' : 'without') + ' Champion: never two');
      assert(any > 20, 'Fiscal Close cards are dealt (' + any + ' of 400)');
    });
  });


  test('cards v2 card face data: a star flag, words with (s) read singular at 1, and one rounding after every boost (.5 up)', function () {
    const s = E.createGame(PM.config, { seed: 1 });
    eq(E.describeCard(s, { familyId: 'ce-speed', rarity: 'C' }).star, false);
    s.config.cardFamilies.find(function (f) { return f.id === 'ce-speed'; }).star = true;
    eq(E.describeCard(s, { familyId: 'ce-speed', rarity: 'C' }).star, true, 'the face shows the star (ui.js starMark)');
    eq(E.describeCard(s, { familyId: 'construction-hoverFollowUp', rarity: 'C' }).effect, 'Follows up on the oldest Construction Job automatically, 1 time a second.');
    eq(E.describeCard(s, { familyId: 'construction-hoverFollowUp', rarity: 'A' }).effect, 'Follows up on the oldest Construction Job automatically, 2 times a second.');
    eq(E.describeCard(s, { familyId: 'design-slots', rarity: 'C' }).effect, '+1 Design slot.');
    addCard(s, { id: 'design-testDays', text: 'Saves {v} workday(s) on the next Job.' });
    eq(E.describeCard(s, { familyId: 'design-testDays', rarity: 'C' }).effect, 'Saves 1 workday on the next Job.');
    eq(E.describeCard(s, { familyId: 'design-testDays', rarity: 'B' }).effect, 'Saves 2 workdays on the next Job.');
    eq(E.describeCard(s, { familyId: 'strong-finish', rarity: null }).effect, 'Bonus passings worth 20% of the week\'s raw passings, in a week with 3+ clears.', 'the condition is on the face');
    // Rounding: boosts add first, then one rounding (4 slots with +15% and +40% is 6.2, so 6; 1.5 rounds up to 2).
    eq(E.boostedValue(4, 55), 6); eq(E.boostedValue(1, 50), 2); eq(E.boostedValue(3, 50), 5); eq(E.boostedValue(4, 10), 4); eq(E.boostedValue(1.25, 10), 1.38);
    const g = endsGame({ 'design-design-standards': 2, 'construction-ribbon-cutting': 5 });
    eq(E.cardValue(g, { familyId: 'design-slots', rarity: 'S' }), 6, 'Design Standards +15% and Ribbon Cutting +40% on 4 slots: 6, not 4 + 1 + 2');
  });

  test('cards v2 engine bottleneck: the full milestone with the longest queue, ties to the earlier milestone, none without a full queue', function () {
    const s = E.createGame(testCfg([jd({ id: 'A', work: { ce: 5 } }), jd({ id: 'B', work: { ce: 5 } }), jd({ id: 'C', work: { ce: 5 } }), jd({ id: 'D', work: { ce: 5 } })], { slots: { ce: 2 } }));
    eq(E.bottleneck(s), 'ce', 'CE full with 2 queued');
    const empty = E.createGame(testCfg([jd({ id: 'A', work: { ce: 5 } })]));
    eq(E.bottleneck(empty), null, 'no queue: no bottleneck');
    // Design full with the same queue length: the earlier milestone (CE) wins; a longer Design queue wins.
    s.jobs.slice(2).forEach(function (j) { j.stage = 'design'; });
    s.config.stages.find(function (st) { return st.id === 'design'; }).slots = 0;
    eq(E.queueOrder(s, 'ce').length, 0); eq(E.bottleneck(s), 'design');
  });

  test('cards v2 Ready cards (rule 14): a "next issue" card waits as Ready, with no time limit, held out of drafts, until used', function () {
    const s = E.createGame(threeJobCfg(), { seed: 2 });
    addCard(s, { id: 'design-testReady', kind: 'week', ready: true, effects: [{ hook: 'issueRoll', type: 'autoWin', value: 'v' }] });
    let t = runWeek(s, T0); eq(E.endWeek(s).ok, true);
    s.draft.offered[0] = { familyId: 'design-testReady', rarity: 'B' };
    eq(E.pickCard(s, 0).ok, true);
    eq(s.readyCards.length, 1); eq(s.nextWeekCards.length, 0, 'not a next-week card');
    eq(E.describeCard(s, s.readyCards[0]).duration, 'Ready until used');
    for (let w = 0; w < 2; w++) { t = runWeek(s, t); eq(E.endWeek(s).ok, true); assert(drafted(s).indexOf('design-testReady') < 0, 'held out'); pickAny(s); }
    eq(s.readyCards.length, 1, 'still ready weeks later');
    eq(E.readyEffects(s, 'issueRoll', 'autoWin', 'design')[0].value, 2, 'its effect, at its tier');
    const saved = PM.save.parseSave(saveText(s));
    eq(saved.ok, true, saved.reason); eq(saved.envelope.state.readyCards.length, 1, 'saved');
    eq(E.useReadyCard(s, 'design-testReady').familyId, 'design-testReady'); eq(s.readyCards.length, 0, 'used: gone');
    eq(E.useReadyCard(s, 'design-testReady'), null);
  });

  test('cards v2 issue odds (rule 13): cancel a planned issue of the milestone (kept as called off, with the card), move the week\'s issue into a milestone, act on next week\'s plan the moment a week card is picked', function () {
    const s = E.createGame(threeJobCfg(), { seed: 2 });
    s.config.issues.chance = 0.3; s.config.issues.eligibleAll = true; s.config.issues.maxAdd = 1; // a sure add, for the test
    addCard(s, { id: 'design-testCalm', tiers: { C: 100, B: 100, A: 100, S: 100 }, effects: [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }] });
    addCard(s, { id: 'permit-testCrunch', stage: 'permit', kind: 'week', tiers: { C: 100000, B: 100000, A: 100000, S: 100000 }, effects: [{ hook: 'issueOdds', type: 'addPct', value: 'v' }] });
    const calm = { familyId: 'design-testCalm', rarity: 'C' }, crunch = { familyId: 'permit-testCrunch', rarity: 'C' };
    const cards = s.rng.cards;
    eq(JSON.stringify(E.cardOdds(s, { atMs: 5000, stage: 'design' }, [calm])), '{"atMs":null,"stage":null,"off":{"stage":"design","templateId":null,"by":"Test Card design-testCalm"},"templateId":null}', 'cancelled');
    eq(JSON.stringify(E.cardOdds(s, { atMs: 5000, stage: 'ce' }, [calm])), '{"atMs":5000,"stage":"ce"}', 'another milestone: kept');
    const added = E.cardOdds(s, { atMs: null, stage: null }, [crunch]);
    eq(added.stage, 'permit'); assert(added.atMs > 0, 'added at a time in the week');
    const moved = E.cardOdds(s, { atMs: 7000, stage: 'ce', templateId: 'ce-survey-gap' }, [crunch]);
    eq(moved.stage + ' ' + moved.atMs, 'permit 7000', 'never a second issue: a sure add moves the week\'s one issue, at its time');
    assert(s.rng.cards !== cards, 'drawn from the cards stream');
    const before = s.rng.issues;
    E.cardOdds(s, { atMs: null, stage: null }, []); eq(s.rng.issues, before, 'the issues stream is untouched');
    // Picked: the plan for next week (made already) changes now.
    const t = runWeek(s, T0); eq(E.endWeek(s).ok, true);
    s.nextIssuePlan.atMs = null; s.nextIssuePlan.stage = null;
    s.draft.offered[0] = crunch;
    eq(E.pickCard(s, 0).ok, true);
    eq(s.nextIssuePlan.stage, 'permit', 'next week now has a Permitting issue');
    eq(E.comingPlan(s).stage, 'permit', 'and the plan Forecast reads shows it');
    // A year perk acts on every plan made from now on.
    s.equipped = [calm]; s.activeWeekCards = []; s.nextWeekCards = [];
    for (let i = 0; i < 40; i++) assert(E.planIssue(s, 1, 9).stage !== 'design', 'no Design issue planned');
    void t;
  });

  test('cards v2 queue placement (rule 4): a queue-order card places a Job when it enters; the player\'s own order always wins', function () {
    const cfg = testCfg([jd({ id: 'BIG', housings: 3, work: { ce: 0.01, design: 9 } }), jd({ id: 'MID', housings: 2, work: { ce: 0.01, design: 9 } }),
      jd({ id: 'X', housings: 4, work: { ce: 0.01, design: 9 } }), jd({ id: 'ONE', housings: 1, work: { ce: 0.4, design: 9 } })], { slots: { design: 1, ce: 4 } });
    const s = E.createGame(cfg, { seed: 1 });
    addCard(s, { id: 'design-testSticky', effects: [{ hook: 'queueOrder', type: 'place', rule: 'smallestFirst' }] });
    s.equipped = [{ familyId: 'design-testSticky', rarity: 'C' }];
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    const q = function () { return E.queueOrder(s, 'design').map(function (j) { return j.id; }).join(); };
    eq(q(), 'BIG,X', 'the three entered together: MID (2 housings) placed ahead of BIG and started; X (4) after BIG');
    E.pause(s, T0 + 0.2 * D(s));
    eq(E.reorder(s, 'X', 'up').ok, true); eq(q(), 'X,BIG', 'the player moved X up');
    E.resume(s, T0 + 0.2 * D(s)); E.syncClock(s, T0 + D(s));
    eq(q(), 'X,ONE,BIG', 'ONE (1 housing) placed ahead of BIG, never ahead of the Job the player moved');
    eq(E.jobById(s, 'X').moved.design, true); eq(E.jobById(s, 'BIG').moved, undefined, 'only the Job the player moved is marked');
    // Without the card, oldest-first as before.
    const plain = E.createGame(cfg, { seed: 1 });
    E.startWeek(plain, T0); E.syncClock(plain, T0 + D(plain));
    eq(E.queueOrder(plain, 'design').map(function (j) { return j.id; }).join(), 'MID,X,ONE');
  });

  test('cards v2 extra-slot marking (rule 16): a Job that starts in a card\'s extra slot is marked as that card\'s Job until it leaves the milestone', function () {
    const s = E.createGame(testCfg([jd({ id: 'A', work: { design: 2 } }), jd({ id: 'B', work: { design: 2 } }), jd({ id: 'C', work: { design: 0.5 } })], { slots: { ce: 3, design: 1 } }), { seed: 1 });
    addCard(s, { id: 'design-testInterns', effects: [{ hook: 'slots', type: 'slotAdd', value: 'v', mark: true }] });
    s.equipped = [{ familyId: 'design-testInterns', rarity: 'C' }];
    eq(E.stageSlots(s, 'design'), 2);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    const marked = s.jobs.filter(function (j) { return E.slotCardOf(j, 'design'); }).map(function (j) { return j.id; });
    eq(marked.length, 1, 'one Job in the extra slot'); eq(E.slotCardOf(E.jobById(s, marked[0]), 'design'), 'design-testInterns');
    const other = s.jobs.filter(function (j) { return j.stage === 'design' && E.activeCount(j) && marked.indexOf(j.id) < 0; })[0];
    eq(E.slotCardOf(other, 'design'), null, 'the base slot is not marked');
    E.syncClock(s, T0 + W(s));
    s.jobs.filter(function (j) { return j.stage !== 'design'; }).forEach(function (j) { eq(E.slotCardOf(j, 'design'), null, j.id + ' left Design: no mark'); });
  });

  test('cards v2 fractional clears (rule 17): weighted clears count against "N+ clears" (2 clears at 1.5 count as 3)', function () {
    const jobs = [{ id: 'A', hub: 'H1', passings: 100, clearedAtMs: 1 }, { id: 'B', hub: 'H2', passings: 200, clearedAtMs: 2 }];
    const sf = [{ id: 'strong-finish', name: 'Strong Finish', effects: [{ type: 'weeklyBonus', minJobs: 3, share: 0.2 }] }];
    eq(S.scoreWeek(jobs, sf).bonusPassings, 0, '2 clears: no');
    const r = S.scoreWeek(jobs, sf, { clearWeight: 1.5 });
    // 17.0 step 6 (Customer Callback): the share is of 1.5x their passings too: 20% of 300 x 1.5.
    eq(r.bonusPassings, 90, '2 at 1.5 count as 3, at 1.5x their passings'); eq(r.weeklyBonuses[0].reason, '2 Jobs cleared (counted as 3)');
    const pair = [{ id: 'same-hub-same-night', name: 'Same Hub, Same Night', effects: [{ type: 'pairBonus', share: 0.5 }] }];
    const two = [{ id: 'A', hub: 'H1', passings: 100, clearedAtMs: 1 }, { id: 'B', hub: 'H1', passings: 200, clearedAtMs: 2 }];
    eq(S.scoreWeek(two, pair).bonusPassings, 150); eq(S.scoreWeek(two, pair, { clearWeight: 2 }).bonusPassings, 300, 'a pair at 2x: 50% of 600');
    eq(S.scoreWeek(jobs, sf, { clearWeight: 1.25 }).weeklyBonuses[0].reason, 'needs 3+ Jobs, had 2 (counted as 2.5)');
    const s = E.createGame(PM.config, { seed: 1 });
    addCard(s, { id: 'activation-testCallback', stage: 'activation', kind: 'week', tiers: { C: 1.25, B: 1.5, A: 1.75, S: 2 }, effects: [{ hook: 'scoring', type: 'clearWeight', value: 'v' }] });
    eq(E.clearWeight(s), 1);
    s.activeWeekCards = [{ familyId: 'activation-testCallback', rarity: 'B' }];
    eq(E.clearWeight(s), 1.5);
    s.activeWeekCards = [{ familyId: 'activation-callback', rarity: 'S' }];
    eq(E.clearWeight(s), 2, 'Customer Callback S');
  });

  test('save: a Build 16 (v7) save migrates to Build 17 (v8): the card list replaced with the new pool, an empty previous-draft memory, the cards stream; hands and week cards kept', function () {
    const s = endsGame({ 'ce-start': 1 }, { monthly: false });
    s.equipped = [{ familyId: 'construction-hoverFollowUp', rarity: 'C' }, { familyId: 'strong-finish', rarity: null }];
    endsWeek(s, 300);
    s.activeWeekCards = [{ familyId: 'ce-slots', rarity: 'B' }];
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 7; e.build = '16'; e.run.build = '16';
    // Build 16's stored card list (16.3 shape) and draft rules.
    e.state.config.cardFamilies = e.state.config.cardFamilies.map(function (d) {
      if (d.kind === 'fiscal') return { id: d.id, category: 'fiscal', name: d.name, duration: 'permanent', effects: d.effects.map(function (x) { const y = clone(x); delete y.hook; return y; }), text: d.text, trigger: d.trigger };
      return { id: d.id, category: 'stage', stage: d.stage, mechanic: d.mechanic, name: d.name, duration: d.kind === 'week' ? 'nextWeek' : 'permanent', tiers: d.tiers, text: d.text, trigger: d.trigger };
    });
    e.state.config.cardFamilies.find(function (f) { return f.id === 'construction-hoverFollowUp'; }).text = 'Follows up on the oldest {stage} Job automatically, {v} times a second.';
    e.state.config.openingDraft = { count: 3, rarities: ['C', 'B'], mechanics: ['speed', 'hubStreak', 'smallLane', 'queueAging', 'reworkShield'] };
    delete e.state.config.dealing; delete e.state.rng.cards; delete e.state.readyCards; delete e.state.lastDraft; delete e.state.draft.shown;
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.fromVersion, 7); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '16', 'the run keeps its build');
    const st = p.envelope.state;
    eq(JSON.stringify(st.config.cardFamilies), JSON.stringify(PM.save.cards19()), 'the new pool (as in 19.0 until the next year, Build 20)');
    eq(JSON.stringify(st.config.openingDraft), JSON.stringify(PM.config.openingDraft)); eq(JSON.stringify(st.config.dealing), JSON.stringify(PM.config.dealing));
    eq(st.lastDraft.length, 0, 'an empty previous-draft memory'); eq(st.readyCards.length, 0);
    eq(st.rng.cards, s.rng.cards, 'the cards stream a new game of this seed has');
    eq(st.draft.shown.join(), drafted(s).join(), 'the open draft has shown its offers');
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(JSON.stringify(L.equipped), JSON.stringify(s.equipped), 'the hand kept'); eq(JSON.stringify(L.activeWeekCards), JSON.stringify(s.activeWeekCards));
    eq(E.describeCard(L, L.equipped[0]).effect, 'Follows up on the oldest Construction Job automatically, 1 time a second.', 'the new words');
    eq(E.cardAutoRate(L, 'construction'), 1, 'and the same numbers');
    pickAny(L); eq(L.lastDraft.length, 3, 'the memory fills from the next draft');
  });

  // ---------- cards v2, step 2: Capacity Engineering's 27 new cards (ArtBoards/cards-v2.md section 6) ----------
  // A game with CE cards held as they would be after a draft (a perk, next week's card or Ready); the Jobs arrive at the
  // start of week 1, with the cards in play (starters: Jobs already on the board before them).
  function ceGame(jobs, opts, cards, starters) {
    const s = E.createGame(testCfg(starters || [], opts), { seed: 1 });
    (cards || []).forEach(function (c) { hold(s, c[0], c[1]); });
    s.schedule[1] = [{ atMs: 0, jobs: jobs.map(clone) }];
    s.arrivalCursor = 0;
    return s;
  }
  function hold(s, id, rarity) {
    const d = E.cardDef(s, id), c = { familyId: id, rarity: rarity || 'C' };
    if (d.ready) s.readyCards.push(c); else if (d.kind === 'week') s.nextWeekCards.push(c); else s.equipped.push(c);
    return c;
  }
  // A week of the CE issue "Survey data gap" (its Risky choice wins 70% with 2+ CE slots) at 20% of the week.
  function ceIssueGame(cards, jobs) {
    return ceGame(jobs || [jd({ id: 'A', work: { ce: 4 } }), jd({ id: 'B', work: { ce: 4 } })], { slots: { ce: 3 }, issues: { at: 0.2, templates: ['ce-survey-gap'] } }, cards);
  }
  function toIssue(s) { E.startWeek(s, T0); E.syncClock(s, T0 + W(s)); assert(s.issue, 'the issue is up'); return s.issue; }
  const riskyAt = function (issue) { return issue.options.findIndex(function (o) { return o.kind === 'risky'; }); };
  const NEW_CE = { 'ce-stickyNote': '5,10,15,20', 'ce-peakSeason': '3,5,9,12', 'ce-pivotTable': '25,45,70,100', 'ce-peakHour': '20,35,60,80',
    'ce-cleanHandoff': '3,5,9,12', 'ce-headroom': '2,4,6,8', 'ce-overbuilt': '10,20,30,40', 'ce-secondOpinion': '5,10,15,20',
    'ce-nearMiss': '20,40,70,100', 'ce-dataHygiene': '10,20,30,40', 'ce-spreadsheet': '50,90,145,200', 'ce-utilAlarm': '15,25,45,60',
    'ce-aheadSchedule': '10,20,30,40', 'ce-deskAssistant': '0.5,0.75,1,1.25', 'ce-tribal': '1,2,3,4', 'ce-committee': '5,10,15,20',
    'ce-shadow': '25,45,70,100', 'ce-weekendStudy': '0.5,1,1.5,2', 'ce-tripleShot': '2,2.5,3,4', 'ce-marathon': '50,75,115,150',
    'ce-borrowed': '2,3,4,5', 'ce-issueFreeze': '50,65,80,100', 'ce-rubberStamp': '20,40,70,100', 'ce-bulkSurvey': '10,20,30,40',
    'ce-flush': '70,60,50,40', 'ce-offsite': '1,2,3,4', 'ce-bonusWeek': '30,55,85,120' };

  test('cards v2 CE: the 27 new cards with their tier values (rule 1), kinds, stars, Opening flags and words', function () {
    const ids = Object.keys(NEW_CE);
    eq(ids.length, 27);
    ids.forEach(function (id) {
      const d = PM.config.cardDefs.find(function (x) { return x.id === id; });
      assert(d, id + ' exists');
      eq(['C', 'B', 'A', 'S'].map(function (r) { return d.tiers[r]; }).join(), NEW_CE[id], id + ' tiers');
      eq(d.stage, 'ce', id);
    });
    const kinds = function (k) { return ids.filter(function (id) { return E.cardDef(E.createGame(PM.config, { seed: 1 }), id).kind === k; }).length; };
    eq(kinds('year'), 17, '17 year perks (cards 7-23)'); eq(kinds('week'), 10, '10 week cards (26-35)');
    const flag = function (f) { return PM.config.cardDefs.filter(function (d) { return d[f] && d.stage === 'ce'; }).map(function (d) { return d.id; }).sort().join(); };
    eq(flag('star'), 'ce-flush,ce-headroom,ce-peakHour,ce-rubberStamp,ce-shadow', 'the five stars');
    eq(flag('opening'), 'ce-hubStreak,ce-overbuilt,ce-pivotTable,ce-queueAging,ce-reworkShield,ce-smallLane,ce-speed', 'seven Opening cards');
    eq(flag('ready'), 'ce-rubberStamp', 'Rubber Stamp waits as Ready');
    // Words: every tier reads with its number, proper plurals, no template left, no plant-map words.
    const s = E.createGame(PM.config, { seed: 1 }), banned = /\b(taps?|amplifiers?|splitters?|terminators?|fiber nodes?|spans?|plant maps?|octagons?|bullseyes?)\b/i;
    ids.forEach(function (id) {
      E.RARITIES.forEach(function (r) {
        const c = E.describeCard(s, { familyId: id, rarity: r });
        assert(!/[{}]|\(s\)/.test(c.effect + c.trigger), id + ' ' + r + ' filled: ' + c.effect);
        assert(!banned.test(c.name + ' ' + c.effect + ' ' + c.trigger), id + ' plain words');
      });
    });
    const text = function (id, r) { return E.describeCard(s, { familyId: id, rarity: r }).effect; };
    eq(text('ce-deskAssistant', 'A'), 'Follows up on the oldest Capacity Engineering Job automatically, 1 time a second.');
    eq(text('ce-deskAssistant', 'C'), 'Follows up on the oldest Capacity Engineering Job automatically, 0.5 times a second.');
    assert(/ 1 workday further/.test(text('ce-weekendStudy', 'B')) && / 2 workdays further/.test(text('ce-weekendStudy', 'S')), 'workday / workdays');
    assert(/ 1 free reroll at/.test(text('ce-offsite', 'C')) && / 4 free rerolls at/.test(text('ce-offsite', 'S')), 'reroll / rerolls');
    assert(/^\+2 Capacity Engineering slots, but Design has 1 slot fewer\.$/.test(text('ce-borrowed', 'C')), text('ce-borrowed', 'C'));
    eq(E.describeCard(s, { familyId: 'ce-rubberStamp', rarity: 'C' }).duration, 'Ready until used');
    eq(E.describeCard(s, { familyId: 'ce-shadow', rarity: 'C' }).star, true);
  });

  test('cards v2 CE Sticky-Note Queue: the smallest Job goes first (queue rule), the player\'s order wins, and CE Jobs work faster', function () {
    const s = ceGame([jd({ id: 'BIG', passings: 200, work: { ce: 1 } }), jd({ id: 'ONE', housings: 3, passings: 90, work: { ce: 1 } })], { slots: { ce: 1 } }, [['ce-stickyNote', 'B']],
      [jd({ id: 'X', work: { ce: 0.5 } })]);
    E.startWeek(s, T0);
    eq(E.queueOrder(s, 'ce').map(function (j) { return j.id; }).join(), 'ONE,BIG', 'ONE (90 passings) placed ahead of BIG (rule 4)');
    E.pause(s, T0);
    eq(E.reorder(s, 'BIG', 'up').ok, true, 'the player puts BIG first');
    E.resume(s, T0); E.syncClock(s, T0 + 0.6 * D(s));
    eq(E.activeCount(E.jobById(s, 'BIG')), 1, 'BIG started first');
    eq(E.speedBonus(s, E.jobById(s, 'BIG'), 'ce'), 10, 'CE Jobs work 10% faster (B), BIG too');
    E.syncClock(s, T0 + 1.6 * D(s));
    eq(E.activeCount(E.jobById(s, 'ONE')), 1, 'then ONE');
    eq(E.speedBonus(s, E.jobById(s, 'ONE'), 'ce'), 10);
    eq(E.describeCard(s, { familyId: 'ce-stickyNote', rarity: 'C' }).effect, 'Capacity Engineering Jobs start smallest first (fewest passings) and work 5% faster.');
  });

  test('cards v2 CE Peak Season Forecast: CE faster for each Job in its queue, counting up to 5', function () {
    const jobs = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(function (id) { return jd({ id: id, work: { ce: 3 } }); });
    const s = ceGame(jobs.slice(0, 4), { slots: { ce: 1 } }, [['ce-peakSeason', 'A']]);
    E.startWeek(s, T0);
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'ce'), 27, '3 waiting x 9% (A)');
    const t = ceGame(jobs, { slots: { ce: 1 } }, [['ce-peakSeason', 'A']]);
    E.startWeek(t, T0);
    eq(E.speedBonus(t, E.jobById(t, 'A'), 'ce'), 45, '7 waiting, counted as 5: 45%');
  });

  test('cards v2 CE Pivot Table Wizard and Triple-Shot Analyst: Follow Ups on CE Jobs worth more, automatic ones too (rule 3)', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 4 } })], {}, [['ce-pivotTable', 'C']]);
    eq(E.clickMult(s, 'ce'), 1.25, '+25% (C)'); eq(E.clickMult(s, 'design'), 1, 'CE only');
    hold(s, 'ce-tripleShot', 'B');
    E.startWeek(s, T0);
    eq(E.clickMult(s, 'ce'), 3.125, 'x2.5 (B) on top: 1.25 x 2.5');
    const r = E.followUp(s, 'A', T0, 'ce', 1);
    eq(r.workDays, PM.config.followUp.workDaysPerClickAt1x * 3.125, 'a Follow Up does that much work');
    // Automatic ones: Desk Assistant's clicks land with the same weight.
    const a = ceGame([jd({ id: 'A', work: { ce: 4 } })], {}, [['ce-deskAssistant', 'S'], ['ce-tripleShot', 'C']]);
    E.startWeek(a, T0); E.syncClock(a, T0 + 0.5 * D(a));
    const au = a.abilities.auto;
    assert(au.count.ce > 0, 'auto-clicks landed');
    eq(Math.round(au.work.ce / au.count.ce * 1e6) / 1e6, Math.round(PM.config.followUp.workDaysPerClickAt1x * 2 * 1e6) / 1e6, 'each automatic click x2');
  });

  test('cards v2 CE Peak-Hour Snapshot: the first Job to start CE each week starts part done', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 2 } }), jd({ id: 'B', work: { ce: 2 } }), jd({ id: 'C', work: { ce: 20 } })], { slots: { ce: 1 } }, [['ce-peakHour', 'A']]);
    E.startWeek(s, T0);
    eq(Math.round(E.jobById(s, 'A').cur.progress * 1e6) / 1e6, 1.2, 'A starts 60% done (A)');
    E.syncClock(s, T0 + 0.85 * D(s));
    eq(E.jobById(s, 'B').cur.progress < 0.1, true, 'B, the second start this week, starts at 0');
  });

  test('cards v2 CE Clean Handoff: Jobs finishing CE go to the front of the Design queue (behind the player\'s moves) with less Design work', function () {
    const jobs = [jd({ id: 'X', work: { ce: 0.01, design: 5 } }), jd({ id: 'Y', work: { ce: 0.01, design: 5 } }), jd({ id: 'W', work: { ce: 0.01, design: 5 } }),
      jd({ id: 'Z', work: { ce: 0.5, design: 1 } })];
    const s = ceGame(jobs, { slots: { ce: 4, design: 1 } });
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    hold(s, 'ce-cleanHandoff', 'C'); // X, Y and W reached Design before it
    E.pause(s, T0 + 0.2 * D(s));
    eq(E.reorder(s, 'W', 'up').ok, true, 'the player moves W up');
    E.resume(s, T0 + 0.2 * D(s)); E.syncClock(s, T0 + D(s));
    eq(E.queueOrder(s, 'design').map(function (j) { return j.id; }).join(), 'W,Z,Y', 'Z jumped ahead of Y, not of W (moved by the player)');
    eq(Math.round(E.jobById(s, 'Z').cur.work * 1e6) / 1e6, 0.97, '3% less Design work (C)');
  });

  test('cards v2 CE Clean Handoff: Jobs finishing CE at the same moment keep the order they finished in at the front of the Design queue', function () {
    const jobs = [jd({ id: 'Q', work: { ce: 0.01, design: 5 } }), jd({ id: 'R', work: { ce: 0.01, design: 5 } }),
      jd({ id: 'A', work: { ce: 0.5, design: 5 } }), jd({ id: 'B', work: { ce: 0.5, design: 5 } }), jd({ id: 'C', work: { ce: 0.5, design: 5 } })];
    const s = ceGame(jobs, { slots: { ce: 5, design: 1 } });
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    hold(s, 'ce-cleanHandoff', 'C'); // Q works in Design, R waits; A, B and C finish CE together
    E.syncClock(s, T0 + D(s));
    eq(E.queueOrder(s, 'design').map(function (j) { return j.id; }).join(), 'A,B,C,R', 'A finished first and goes first; B and C behind it, then R');
  });

  test('cards v2 counters: Spreadsheet of Truth "N of 5 Jobs" and Tribal Knowledge "+N% (N weeks)" while in play; none otherwise', function () {
    const s = ceGame([jd({ id: 'A' })], {}, [['ce-spreadsheet', 'C'], ['ce-tribal', 'B']]);
    eq(E.cardCounter(s, s.equipped[0]), '0 of 5 Jobs'); eq(E.cardCounter(s, s.equipped[1]), '+0% (0 weeks)');
    s.cardStacks = { 'ce-spreadsheet': { n: 7 }, 'ce-tribal': { n: 1 } };
    eq(E.cardCounter(s, s.equipped[0]), '2 of 5 Jobs', '7 Jobs: 2 toward the next pay');
    eq(E.cardCounter(s, s.equipped[1]), '+2% (1 week)', 'one week at 2% (B)');
    s.cardStacks['ce-tribal'] = { n: 14 };
    eq(E.cardCounter(s, s.equipped[1]), '+20% (10 weeks)', 'capped at 10 weeks');
    eq(E.cardCounter(s, { familyId: 'ce-pivotTable', rarity: 'C' }), null, 'not a counting card');
    s.equipped = [];
    eq(E.cardCounter(s, { familyId: 'ce-tribal', rarity: 'B' }), null, 'not in play: no count (a draft offer)');
  });

  test('cards v2 test option ?offer=: the named cards are dealt first in every draft unless held; names typed with hyphens', function () {
    const fams = PM.config.cardFamilies;
    eq(E.offerIds(fams, ['rubber-stamp', 'ce-planningOffsite', 'Planning-Offsite', 'ce-sticky-note-queue', 'nope', 'ce-tribal']).ids.join(), 'ce-rubberStamp,ce-offsite,ce-tribal');
    eq(E.offerIds(fams, ['rubber-stamp', 'nope']).unknown.join(), 'nope');
    eq(E.offerIds(fams, ['CE-RubberStamp', 'sticky-note-queue']).ids.join(), 'ce-rubberStamp,ce-stickyNote', 'any case; the name with hyphens');
    // No two cards share a typed name.
    const seen = {};
    fams.forEach(function (f) {
      [E.cardSlug(f.id), E.cardSlug(f.name)].forEach(function (k) { assert(!seen[k] || seen[k] === f.id, k + ' names ' + seen[k] + ' and ' + f.id); seen[k] = f.id; });
    });
    const cfg = clone(PM.config);
    cfg.testOffer = ['ce-rubberStamp', 'design-speed', 'ce-pivotTable'];
    const s = E.newRun(cfg, { seed: 5 });
    eq(s.opening.offered.slice(0, 2).map(function (c) { return c.familyId; }).join(), 'design-speed,ce-pivotTable', 'the opening draft: the Opening ones first');
    E.pickOpening(s, 1); // takes Pivot Table Wizard
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s));
    for (let i = 0; i < 3 && s.phase !== 'friday'; i++) { if (s.issue) E.resolveIssue(s, 0, T0); E.syncClock(s, T0 + W(s)); }
    E.endWeek(s);
    eq(s.draft.offered.slice(0, 2).map(function (c) { return c.familyId; }).join(), 'ce-rubberStamp,design-speed', 'held Pivot Table Wizard is not dealt');
    const plain = E.newRun(clone(PM.config), { seed: 5 }), again = E.newRun(clone(PM.config), { seed: 5 });
    eq(JSON.stringify(plain.opening), JSON.stringify(again.opening), 'without it, drafts deal as always');
    s.tokens = 1;
    eq(E.rerollDraft(s).ok, true);
    eq(drafted(s).indexOf('ce-rubberStamp'), -1, 'a reroll does not deal it again in the same draft');
    E.pickCard(s, 0, s.equipped[0].familyId);
  });

  test('cards v2 CE Headroom Margin and Capacity Committee: more raw passings when the Job clears; Committee costs a CE slot', function () {
    const s = ceGame([jd({ id: 'A', passings: 200 })], {}, [['ce-headroom', 'S'], ['ce-committee', 'C']]);
    eq(E.stageSlots(s, 'ce'), 2, 'Committee: CE 3 slots - 1');
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s));
    const a = E.jobById(s, 'A');
    eq(a.stage, 'cleared'); eq(a.cardRaw.ce, 13, '8% (Headroom S) + 5% (Committee C)'); eq(a.extraRaw, 26, '13% of 200');
    E.endWeek(s);
    eq(s.settlements[0].rawPassings, 226, 'paid as raw passings');
  });

  test('cards v2 CE rule 8: cards never take a milestone below 1 slot; issues still can', function () {
    const s = ceGame([jd({ id: 'A' })], { slots: { ce: 1, design: 1 } }, [['ce-committee', 'C'], ['ce-borrowed', 'C']]);
    eq(E.stageSlots(s, 'ce'), 1, 'Committee on a 1-slot CE: stays 1');
    E.startWeek(s, T0);
    eq(E.stageSlots(s, 'ce'), 2, 'Borrowed Designer +2, Committee -1: 1 + 2 - 1');
    eq(E.stageSlots(s, 'design'), 1, 'Borrowed Designer\'s Design -1 on a 1-slot Design: stays 1');
    s.tempMods.push({ stage: 'design', add: -1, untilAbs: 1e15 });
    eq(E.stageSlots(s, 'design'), 0, 'an issue taking a slot works as before');
    const t = ceGame([jd({ id: 'A' })], {}, [['ce-borrowed', 'S']]);
    E.startWeek(t, T0);
    eq(E.stageSlots(t, 'ce'), 8, '+5 (S)'); eq(E.stageSlots(t, 'design'), 1, 'Design 2 - 1');
  });

  test('cards v2 CE Overbuilt Node: Big Jobs (over 150 passings, whatever their housings) faster in CE', function () {
    const s = ceGame([jd({ id: 'M', passings: 151 }), jd({ id: 'S1', housings: 2, passings: 150 })], {}, [['ce-overbuilt', 'A']]);
    E.startWeek(s, T0);
    eq(E.speedBonus(s, E.jobById(s, 'M'), 'ce'), 30); eq(E.speedBonus(s, E.jobById(s, 'S1'), 'ce'), 0);
  });

  test('cards v2 CE Second Opinion: the Risky win chance rises, capped at 80% with the tree (rule 15)', function () {
    const plain = toIssue(ceIssueGame([]));
    eq(plain.options[riskyAt(plain)].chance, 0.45, 'base 45% (Build 18)');
    const c = toIssue(ceIssueGame([['ce-secondOpinion', 'C']]));
    eq(c.options[riskyAt(c)].chance, 0.5, '+5% (C)');
    const s = toIssue(ceIssueGame([['ce-secondOpinion', 'S']]));
    eq(s.options[riskyAt(s)].chance, 0.65, '+20% (S)');
    // The 80% cap (spec 3): Calculated Risk's 11 levels (+33%) with Second Opinion S (+20%) on a 45% base.
    const g = ceIssueGame([['ce-secondOpinion', 'S']]); ownPath(g, 'ce-calculated-risk'); g.tree.levels['ce-calculated-risk'] = 11;
    const top = toIssue(g);
    eq(top.options[riskyAt(top)].chance, 0.8, '45% + 33% + 20%, capped at 80%');
  });

  test('cards v2 CE Near-Miss Reporting: a lost CE Risky choice pays bonus passings at the week\'s settlement', function () {
    const s = ceIssueGame([['ce-nearMiss', 'B']]);
    const issue = toIssue(s);
    issue.options[riskyAt(issue)].chance = 0; // the roll is lost
    eq(E.resolveIssue(s, riskyAt(issue), T0).outcome.success, false);
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    const line = s.settlements[0].weeklyBonuses.find(function (b) { return b.cardId === 'ce-nearMiss'; });
    assert(line && line.amount === 40, 'a Near-Miss line of 40 (B): ' + JSON.stringify(s.settlements[0].weeklyBonuses));
    eq(s.settlements[0].bonusPassings >= 40, true);
    const w = ceIssueGame([['ce-nearMiss', 'B']]), i2 = toIssue(w);
    i2.options[riskyAt(i2)].chance = 1;
    E.resolveIssue(w, riskyAt(i2), T0); E.syncClock(w, T0 + 2 * W(w)); E.endWeek(w);
    eq(w.settlements[0].weeklyBonuses.some(function (b) { return b.cardId === 'ce-nearMiss'; }), false, 'a win pays nothing');
  });

  // A card's issue odds over many plans: the share of planned CE issues it calls off.
  function cancelShare(id, rarity, stage) {
    const s = E.createGame(testCfg([jd({ id: 'A' })]), { seed: 3 });
    let off = 0;
    for (let i = 0; i < 4000; i++) if (E.cardOdds(s, { year: 1, week: 2, atMs: 10, stage: stage || 'ce' }, [{ familyId: id, rarity: rarity }]).atMs === null) off++;
    return off / 4000;
  }
  test('cards v2 CE Data Hygiene Audit and Issue Freeze: a chance to call off a planned CE issue (rule 13)', function () {
    const h = cancelShare('ce-dataHygiene', 'S');
    assert(h > 0.37 && h < 0.43, 'Data Hygiene Audit S: about 40% (' + h + ')');
    eq(cancelShare('ce-dataHygiene', 'S', 'design'), 0, 'never another milestone\'s issue');
    const f = cancelShare('ce-issueFreeze', 'B');
    assert(f > 0.62 && f < 0.68, 'Issue Freeze B: about 65% (' + f + ')');
    eq(cancelShare('ce-issueFreeze', 'S'), 1, 'S: always');
  });

  test('cards v2 CE Spreadsheet of Truth: every 5th Job to finish CE pays, once per Job (rule 10)', function () {
    const jobs = []; for (let i = 0; i < 11; i++) jobs.push(jd({ id: 'J' + i, work: { ce: 0.1 + i * 0.01, design: 9 } }));
    const s = ceGame(jobs, { slots: { ce: 11 } }, [['ce-spreadsheet', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + D(s));
    const paid = s.jobs.filter(function (j) { return j.signOffs.some(function (m) { return m.card === 'ce-spreadsheet'; }); });
    eq(paid.map(function (j) { return j.id; }).join(), 'J4,J9', 'the 5th and 10th to finish');
    eq(paid[0].signOffs.find(function (m) { return m.card === 'ce-spreadsheet'; }).bonus, 90, '90 (B)');
    eq(s.cardStacks['ce-spreadsheet'].n, 11, '11 counted');
  });

  test('cards v2 CE Utilization Alarm: faster while CE is the bottleneck (the engine\'s one rule)', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 3 } }), jd({ id: 'B', work: { ce: 3 } }), jd({ id: 'C', work: { ce: 3 } })], { slots: { ce: 1 } }, [['ce-utilAlarm', 'B']]);
    E.startWeek(s, T0);
    eq(E.bottleneck(s), 'ce'); eq(E.speedBonus(s, E.jobById(s, 'A'), 'ce'), 25, '+25% (B)');
    const t = ceGame([jd({ id: 'A', work: { ce: 3 } })], { slots: { ce: 2 } }, [['ce-utilAlarm', 'B']]);
    E.startWeek(t, T0);
    eq(E.bottleneck(t), null); eq(E.speedBonus(t, E.jobById(t, 'A'), 'ce'), 0, 'not the bottleneck: no speed');
  });

  test('cards v2 CE Ahead of Schedule: Design faster while the CE queue is empty', function () {
    const jobs = [jd({ id: 'D', work: { ce: 0.01, design: 5 } }), jd({ id: 'Q1', work: { ce: 5 } }), jd({ id: 'Q2', work: { ce: 5 } }), jd({ id: 'Q3', work: { ce: 5 } })];
    const s = ceGame(jobs, { slots: { ce: 2 } }, [['ce-aheadSchedule', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    const d = E.jobById(s, 'D');
    eq(d.stage, 'design'); eq(E.queueOrder(s, 'ce').length, 1, 'Q3 waits in CE');
    eq(E.speedBonus(s, d, 'design'), 0, 'a Job waits in CE: no speed');
    const t = ceGame(jobs.slice(0, 2), { slots: { ce: 2 } }, [['ce-aheadSchedule', 'C']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.2 * D(t));
    eq(E.speedBonus(t, E.jobById(t, 'D'), 'design'), 10, 'CE queue empty: Design +10% (C)');
    eq(E.speedBonus(t, E.jobById(t, 'Q1'), 'ce'), 0, 'CE itself unchanged');
  });

  test('cards v2 CE Desk Assistant: joins CE\'s auto-click stopwatch like Crew Check-In', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 4 } })], {}, [['ce-deskAssistant', 'B']]);
    eq(E.autoStages(s).join(), 'ce', 'CE auto-clicks'); eq(E.autoRate(s, 'ce'), 0.75, '0.75 a second (B)');
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    assert(s.abilities.auto.count.ce > 0, 'clicks landed on the oldest CE Job');
  });

  test('cards v2 CE Tribal Knowledge: +1 stack a week with no CE issue (up to 10), reset by a CE issue', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 0.1 } })], {}, [['ce-tribal', 'S']]);
    s.config.maxPermanentPerks = 1;
    let t = T0;
    for (let w = 0; w < 12; w++) {
      t = runWeek(s, t); E.endWeek(s);
      if (s.phase === 'recap') E.continueToNextMonth(s);
      E.skipDraft(s);
    }
    eq(s.cardStacks['ce-tribal'].n, 10, 'capped at 10 weeks');
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'ce'), 40, '10 x 4% (S)');
    const i = ceIssueGame([['ce-tribal', 'S']]);
    i.cardStacks = { 'ce-tribal': { n: 6 } };
    toIssue(i);
    eq(i.cardStacks['ce-tribal'].n, 0, 'a CE issue starts the count over');
    E.resolveIssue(i, 0, T0); E.syncClock(i, T0 + 2 * W(i)); E.endWeek(i);
    eq(i.cardStacks['ce-tribal'].n, 0, 'and that week adds none');
  });

  test('cards v2 CE Shadow Analyst: with every CE slot busy, the first queued Job moves along at a share of its speed', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 1 } }), jd({ id: 'B', work: { ce: 1 } }), jd({ id: 'C', work: { ce: 1 } })], { slots: { ce: 1 } }, [['ce-shadow', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    const b = E.jobById(s, 'B');
    eq(b.cur.active, false, 'B still waits'); eq(Math.round(b.cur.progress * 1e6) / 1e6, 0.125, '0.5 days at 25% (C)');
    eq(E.jobById(s, 'C').cur.progress, 0, 'only the first queued Job');
    E.syncClock(s, T0 + 1.1 * D(s));
    eq(b.cur.active, true, 'B started when A finished'); assert(b.cur.progress > 0.25 - 1e-6, 'with its progress kept');
    // A queued Job that reaches the end waits, and finishes as soon as it starts.
    const t = ceGame([jd({ id: 'A', work: { ce: 2 } }), jd({ id: 'B', work: { ce: 0.1 } })], { slots: { ce: 1 } }, [['ce-shadow', 'S']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 1 * D(t));
    eq(E.jobById(t, 'B').stage, 'ce', 'B is done but has no slot'); eq(Math.round(E.jobById(t, 'B').cur.progress * 1e6) / 1e6, 0.1);
    E.syncClock(t, T0 + 2.01 * D(t));
    eq(E.jobById(t, 'B').stage !== 'ce', true, 'B finished CE when A left');
  });

  // The game's second week, with a week card for it (the first week's cards and Jobs carried over).
  function secondWeek(s, id, rarity) {
    s.config.maxPermanentPerks = 0;
    runWeek(s, T0); E.endWeek(s); E.skipDraft(s);
    hold(s, id, rarity);
    E.startWeek(s, T0 + W(s));
    return s;
  }
  test('cards v2 CE Weekend Load Study: every active CE Job starts the week workdays further along', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 8 } }), jd({ id: 'B', work: { ce: 8 } })], { slots: { ce: 1 } });
    secondWeek(s, 'ce-weekendStudy', 'S');
    eq(Math.round(E.jobById(s, 'A').cur.progress * 1e6) / 1e6, 7, 'A: 5 workdays last week + 2 (S)');
    eq(E.jobById(s, 'B').cur.progress, 0, 'B was waiting: unchanged');
  });

  test('cards v2 CE Load Study Marathon: CE faster, Design 20% slower (a boost never deepens the downside, rule 12)', function () {
    const s = ceGame([jd({ id: 'A' })], {}, [['ce-marathon', 'A']]);
    E.startWeek(s, T0);
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'ce'), 115, '+115% (A)');
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'design'), -20, 'Design -20%');
    const down = E.cardDef(s, 'ce-marathon').effects.find(function (e) { return e.stage === 'design'; });
    eq(down.value, -20, 'the downside is the card\'s own number, never the tier value a boost raises');
  });

  test('cards v2 CE Rubber Stamp (Ready): the next CE Risky choice wins for sure and pays; Safe leaves it ready', function () {
    const s = ceIssueGame([['ce-rubberStamp', 'B']]);
    eq(s.readyCards.length, 1, 'waits as Ready');
    const issue = toIssue(s);
    eq(issue.options[riskyAt(issue)].chance, 1, 'the Risky choice shows a sure win');
    assert((issue.treeNotes || []).some(function (n) { return /Rubber Stamp/.test(n); }), 'and says why');
    eq(E.resolveIssue(s, riskyAt(issue), T0).outcome.success, true);
    eq(s.readyCards.length, 0, 'used');
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    const line = s.settlements[0].weeklyBonuses.find(function (b) { return b.cardId === 'ce-rubberStamp'; });
    eq(line && line.amount, 40, 'pays 40 (B) at the settlement');
    const k = ceIssueGame([['ce-rubberStamp', 'C']]), i2 = toIssue(k);
    E.resolveIssue(k, i2.options.findIndex(function (o) { return o.kind === 'safe'; }), T0);
    eq(k.readyCards.length, 1, 'Safe chosen: still ready for the next one');
  });

  test('cards v2 CE Bulk Survey Pull: every Job waiting in the CE queue when the week starts is part done', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 2 } }), jd({ id: 'B', work: { ce: 2 } }), jd({ id: 'C', work: { ce: 2 } })], { slots: { ce: 1 } }, [['ce-bulkSurvey', 'A']]);
    E.startWeek(s, T0);
    ['A', 'B', 'C'].forEach(function (id) { eq(Math.round(E.jobById(s, id).cur.progress * 1e6) / 1e6, 0.6, id + ' 30% done (A)'); });
  });

  test('cards v2 CE End-of-Week Flush: at the week\'s end every CE Job over the threshold finishes CE', function () {
    const play = function (rarity) {
      const s = ceGame([jd({ id: 'A', work: { ce: 10 } }), jd({ id: 'B', work: { ce: 100 } })], { slots: { ce: 2 } }, [['ce-flush', rarity]]);
      runWeek(s, T0);
      return s;
    };
    eq(E.jobById(play('C'), 'A').stage, 'ce', 'A is 50% done: not over 70% (C)');
    const s = play('S');
    eq(E.jobById(s, 'A').stage, 'design', 'over 40% (S): A finished CE'); eq(E.jobById(s, 'B').stage, 'ce', 'B is 5% done');
  });

  test('cards v2 CE Planning Offsite: CE does no work all week; then +1 token and free rerolls at the next draft (not stretched)', function () {
    const s = ceGame([jd({ id: 'A', work: { ce: 1 } })], {}, [['ce-offsite', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    eq(E.jobById(s, 'A').cur.progress, 0, 'no CE work');
    eq(E.clickMult(s, 'ce'), 0, 'Follow Ups do no CE work');
    assert(/Planning Offsite/.test(E.followUpView(s, 'A').reason), 'and say why: ' + E.followUpView(s, 'A').reason);
    const tokens = s.tokens;
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    eq(s.tokens, tokens + 1, '+1 token'); eq(s.draft.free, 2, '2 free rerolls (B)');
    eq(E.rerollDraft(s).free, true, 'a reroll is free');
    eq(E.cardDef(s, 'ce-offsite').weeks, 1, 'its own one week: Ribbon Cutting does not stretch it (rule 5)');
  });

  test('cards v2 CE Capacity Bonus Week: each Job finishing CE pays, a line of its own beside Capacity Sign-off Bonus (rule 10)', function () {
    const s = ceGame([jd({ id: 'A', passings: 200 }), jd({ id: 'B', housings: 2 })], {}, [['ce-bonusWeek', 'B'], ['ce-milestoneCredit', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    const lines = function (id) { return E.jobById(s, id).signOffs.filter(function (m) { return m.stage === 'ce'; }).map(function (m) { return m.label + ' ' + m.bonus; }).join('; '); };
    eq(lines('A'), 'Capacity Sign-off Bonus 20; Capacity Bonus Week 55', 'A (200 passings): both cards, each once');
    eq(lines('B'), 'Capacity Bonus Week 55', 'B (100 passings, 2 housings): the week card only');
  });

  test('cards v2 test option pool=<group>: every draft, the opening draft too, deals only that group, with the spread rule lifted', function () {
    const cfg = clone(PM.config); cfg.testPool = 'ce';
    const s = E.newRun(cfg, { seed: 11 });
    eq(s.opening.offered.every(function (c) { return /^ce-/.test(c.familyId) && E.cardDef(s, c.familyId).opening; }), true, 'the opening draft: CE Opening cards');
    eq(s.opening.offered.length, 3, 'three of them (the one-per-milestone rule lifted)');
    let seen = 0;
    for (let i = 0; i < 30; i++) {
      const d = E.dealCards(s, 4);
      eq(d.every(function (c) { return /^ce-/.test(c.familyId); }), true, 'CE cards only'); eq(d.length, 4, 'four from one milestone');
      seen += d.length;
    }
    eq(seen, 120);
    const fc = clone(PM.config); fc.testPool = 'fc';
    const f = E.newRun(fc, { seed: 11 });
    eq(E.draftPool(f).every(function (id) { return E.cardDef(f, id).kind === 'fiscal'; }), true, 'fc: Fiscal Close cards');
    const p = clone(PM.config); p.testPool = 'permitting';
    eq(E.draftPool(E.newRun(p, { seed: 1 })).every(function (id) { return /^permit-/.test(id); }), true, 'permitting: the Permitting cards');
    // With the same seed, the same offers; without the option, nothing changes.
    eq(JSON.stringify(E.newRun(cfg, { seed: 11 }).opening), JSON.stringify(s.opening), 'seeded');
    eq(JSON.stringify(E.newRun(PM.config, { seed: 11 }).opening), JSON.stringify(E.newRun(clone(PM.config), { seed: 11 }).opening));
    eq(PM.config.testPool, undefined, 'not set by default');
  });

  // ---------- cards v2, step 3: Design's 27 new cards (ArtBoards/cards-v2.md section 7) ----------
  // Jobs that pass CE at once and work in Design; a week with one Design issue at 20% of the week (Right-of-way conflict:
  // Risky wins 60%, unless another template is named).
  function dj(id, design, more) { return jd(Object.assign({ id: id, work: Object.assign({ ce: 0.01, design: design }, (more || {}).work) }, more || {}, { work: Object.assign({ ce: 0.01, design: design }, (more || {}).work) })); }
  function desIssueGame(cards, tpl, jobs) {
    return ceGame(jobs || [dj('A', 4), dj('B', 4)], { issues: { at: 0.2, templates: [tpl || 'design-row-conflict'] } }, cards);
  }
  const NEW_DESIGN = { 'design-redlineReader': '25,45,70,100', 'design-copyPaste': '20,35,60,80', 'design-asBuilt': '25,45,70,100',
    'design-poleLoading': '10,20,30,40', 'design-satellite': '10,20,30,40', 'design-planB': '10,20,30,40', 'design-peerPressure': '0.5,1,1.5,2',
    'design-busyBoard': '10,20,30,40', 'design-sheetSet': '20,35,60,80', 'design-senior': '50,90,145,200', 'design-overdesign': '4,6,9,12',
    'design-standardDetails': '2,4,6,8', 'design-deadlinePanic': '20,35,60,80', 'design-interns': '25,40,55,75', 'design-rubberDucky': '50,65,80,100',
    'design-cleanPlot': '5,10,15,20', 'design-macroDrafter': '0.5,0.75,1,1.25', 'design-charrette': '50,75,115,150', 'design-crunch': '50,90,145,200',
    'design-redlineParty': '1,2,3,4', 'design-loaner': '2,3,4,5', 'design-templateSprint': '10,20,30,40', 'design-stampDay': '10,20,30,40',
    'design-reviewerPTO': '50,65,80,100', 'design-secondChance': '5,10,15,20', 'design-easement': '20,35,60,80', 'design-fieldDay': '2,3,4,5' };

  test('cards v2 Design: the 27 new cards with their tier values (rule 1), kinds, stars, Opening flags and words', function () {
    const ids = Object.keys(NEW_DESIGN);
    eq(ids.length, 27);
    ids.forEach(function (id) {
      const d = PM.config.cardDefs.find(function (x) { return x.id === id; });
      assert(d, id + ' exists');
      eq(['C', 'B', 'A', 'S'].map(function (r) { return d.tiers[r]; }).join(), NEW_DESIGN[id], id + ' tiers');
      eq(d.stage, 'design', id);
    });
    const kinds = function (k) { return ids.filter(function (id) { return PM.config.cardDefs.find(function (x) { return x.id === id; }).kind === k; }).length; };
    eq(kinds('year'), 17, '17 year perks (cards 7-23)'); eq(kinds('week'), 10, '10 week cards (26-35)');
    const flag = function (f) { return PM.config.cardDefs.filter(function (d) { return d[f] && d.stage === 'design'; }).map(function (d) { return d.id; }).sort().join(); };
    eq(flag('star'), 'design-copyPaste,design-overdesign,design-secondChance,design-senior,design-stampDay', 'the five stars');
    eq(flag('opening'), 'design-hubStreak,design-poleLoading,design-queueAging,design-redlineReader,design-reworkShield,design-smallLane,design-speed', 'seven Opening cards');
    eq(flag('ready'), 'design-easement,design-secondChance', 'two Ready cards');
    const s = E.createGame(PM.config, { seed: 1 }), banned = /\b(taps?|amplifiers?|splitters?|terminators?|fiber nodes?|spans?|plant maps?|octagons?|bullseyes?)\b/i;
    ids.forEach(function (id) {
      E.RARITIES.forEach(function (r) {
        const c = E.describeCard(s, { familyId: id, rarity: r });
        assert(!/[{}]|\(s\)|null|undefined/.test(c.effect + c.trigger), id + ' ' + r + ' filled: ' + c.effect);
        assert(!banned.test(c.name + ' ' + c.effect + ' ' + c.trigger), id + ' plain words');
      });
    });
    const text = function (id, r) { return E.describeCard(s, { familyId: id, rarity: r }).effect; };
    eq(text('design-overdesign', 'C'), 'Jobs need 10% more Design work, but deliver 4% more raw passings when they clear.');
    eq(text('design-overdesign', 'S'), 'Jobs need 10% more Design work, but deliver 12% more raw passings when they clear.', 'the extra work is 10% at every tier');
    eq(text('design-macroDrafter', 'A'), 'Follows up on the oldest Design Job automatically, 1 time a second.');
    assert(/ 1 workday off/.test(text('design-peerPressure', 'B')) && / 2 workdays off/.test(text('design-peerPressure', 'S')), 'workday / workdays');
    assert(/next 1 active Design Job in line/.test(text('design-redlineParty', 'C')) && /next 4 active Design Jobs in line/.test(text('design-redlineParty', 'S')), 'Job / Jobs');
    assert(/for 2 weeks, counting that one/.test(text('design-fieldDay', 'C')), text('design-fieldDay', 'C'));
    eq(text('design-loaner', 'C'), '+2 Design slots, but Capacity Engineering has 1 slot fewer.');
    eq(E.describeCard(s, { familyId: 'design-secondChance', rarity: 'C' }).duration, 'Ready until used');
  });

  test('cards v2 Design Redline Reader: Follow Ups on Design Jobs worth more, automatic ones too (rule 3)', function () {
    const s = ceGame([dj('A', 4)], {}, [['design-redlineReader', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.clickMult(s, 'design'), 1.45, '+45% (B)'); eq(E.clickMult(s, 'ce'), 1, 'Design only');
    eq(E.followUp(s, 'A', T0 + 0.1 * D(s), 'design', 1).workDays, PM.config.followUp.workDaysPerClickAt1x * 1.45);
  });

  test('cards v2 Design Copy-Paste Engineering: a Job from the hub of the last Job to finish Design starts Design part done', function () {
    const s = ceGame([dj('X', 0.2), dj('Y', 2), dj('Z', 2, { hub: 'Hub Two' })], { slots: { design: 1 } }, [['design-copyPaste', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    const y = E.jobById(s, 'Y');
    eq(E.activeCount(y), 1, 'Y started after X finished');
    assert(y.notes.indexOf('Design: Copy-Paste Engineering started 20% done') >= 0 && y.cur.progress >= 0.4, 'Y (Hub One, like X) started 20% done (C): ' + y.notes.join('; '));
    E.syncClock(s, T0 + 2 * D(s));
    const z = E.jobById(s, 'Z');
    eq(E.activeCount(z), 1, 'then Z');
    assert(!z.notes.some(function (n) { return /Copy-Paste/.test(n); }), 'Z (Hub Two, after Y of Hub One) starts at 0');
    eq(s.lastDoneHub.design, 'Hub One');
  });

  test('cards v2 Design As-Built Library: Jobs sent back to Design redo it faster', function () {
    const s = ceGame([jd({ id: 'P', permit: true, work: { ce: 0.01, design: 0.01, permit: 4 } })], { issues: { at: 0.2, templates: ['permit-drawings'] } }, [['design-asBuilt', 'C']]);
    const issue = toIssue(s);
    issue.options[riskyAt(issue)].chance = 0; // the city rejects: back to Design
    E.resolveIssue(s, riskyAt(issue), T0);
    const p = E.jobById(s, 'P');
    eq(p.stage, 'design'); eq(p.sentBack, 1);
    eq(E.speedBonus(s, p, 'design'), 25, 'redone 25% faster (C)');
    const t = ceGame([dj('A', 4)], {}, [['design-asBuilt', 'C']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.1 * D(t));
    eq(E.speedBonus(t, E.jobById(t, 'A'), 'design'), 0, 'a Job never sent back: no speed');
  });

  test('cards v2 Design Pole Loading Shortcut: Big Jobs (over 150 passings) faster in Design', function () {
    const s = ceGame([dj('M', 4, { passings: 151 }), dj('O', 4, { housings: 2, passings: 150 })], {}, [['design-poleLoading', 'A']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'M'), 'design'), 30, '151 passings: +30% (A)'); eq(E.speedBonus(s, E.jobById(s, 'O'), 'design'), 0, '150 passings: none');
  });

  test('cards v2 Design Satellite Walkout and Reviewer Back From PTO: a chance to call off a planned Design issue (rule 13)', function () {
    const w = cancelShare('design-satellite', 'B', 'design');
    assert(w > 0.17 && w < 0.23, 'Satellite Walkout B: about 20% (' + w + ')');
    eq(cancelShare('design-satellite', 'S', 'ce'), 0, 'never another milestone\'s issue');
    const p = cancelShare('design-reviewerPTO', 'B', 'design');
    assert(p > 0.62 && p < 0.68, 'Reviewer Back From PTO B: about 65% (' + p + ')');
    eq(cancelShare('design-reviewerPTO', 'S', 'design'), 1, 'S: always');
  });

  test('cards v2 Design Plan B Route: after a lost Design Risky choice, Design is faster for the rest of that week only', function () {
    const s = desIssueGame([['design-planB', 'B']]);
    const issue = toIssue(s);
    eq(E.speedBonus(s, E.jobById(s, 'B'), 'design'), 0, 'before the loss: none');
    issue.options[riskyAt(issue)].chance = 0;
    E.resolveIssue(s, riskyAt(issue), T0);
    eq(E.speedBonus(s, E.jobById(s, 'B'), 'design'), 20, 'after the loss: +20% (B)');
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s); s.draft.offered = [{ familyId: 'ce-speed', rarity: 'C' }]; pickAny(s); E.startWeek(s, T0); // 17.0 step 4: a card that leaves Design's speed alone
    eq(E.speedBonus(s, E.jobById(s, 'B'), 'design'), 0, 'the next week: none');
    const t = desIssueGame([['design-planB', 'B']]), i2 = toIssue(t);
    i2.options[riskyAt(i2)].chance = 1; E.resolveIssue(t, riskyAt(i2), T0);
    eq(E.speedBonus(t, E.jobById(t, 'B'), 'design'), 0, 'a win: none');
  });

  test('cards v2 Design Peer Pressure: a won Design Risky choice also takes workdays off that Job\'s Design work', function () {
    const s = desIssueGame([['design-peerPressure', 'B']]);
    const issue = toIssue(s), job = E.jobById(s, issue.jobId), before = job.cur.progress;
    issue.options[riskyAt(issue)].chance = 1;
    E.resolveIssue(s, riskyAt(issue), T0);
    near(job.cur.progress - before, 1, '1 workday (B)', 1e-9);
    const t = desIssueGame([['design-peerPressure', 'S']]), i2 = toIssue(t), j2 = E.jobById(t, i2.jobId), b2 = j2.cur.progress;
    i2.options[riskyAt(i2)].chance = 0; E.resolveIssue(t, riskyAt(i2), T0);
    eq(j2.cur.progress, b2, 'a loss: nothing off');
  });

  test('cards v2 Design Busy Board: faster while every Design slot is busy', function () {
    const s = ceGame([dj('A', 4), dj('B', 4), dj('C', 4)], { slots: { design: 2 } }, [['design-busyBoard', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'design'), 10, 'both slots busy: +10% (C)');
    const t = ceGame([dj('A', 4)], { slots: { design: 2 } }, [['design-busyBoard', 'C']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.1 * D(t));
    eq(E.speedBonus(t, E.jobById(t, 'A'), 'design'), 0, 'a free slot: none');
  });

  test('cards v2 Design Sheet Set Standards: Design week cards stronger, added to Design Standards (rule 7); never a downside (rule 12)', function () {
    const s = ceGame([dj('A', 4)], {}, [['design-sheetSet', 'S']]);
    eq(E.cardValue(s, { familyId: 'design-kickoff', rarity: 'C' }), 45, 'Design Sprint Kickoff 25% +80% (S): 45');
    eq(E.cardValue(s, { familyId: 'design-speed', rarity: 'C' }), 10, 'a Design perk: unchanged');
    eq(E.cardValue(s, { familyId: 'ce-kickoff', rarity: 'C' }), 25, 'another milestone\'s week card: unchanged');
    s.nextWeekCards.push({ familyId: 'design-charrette', rarity: 'C' }, { familyId: 'design-loaner', rarity: 'C' });
    E.startWeek(s, T0);
    eq(E.cardSum(s, 'speed', 'speedPct', 'permit'), -20, 'Design Charrette\'s Permitting -20% stays -20%');
    eq(E.stageSlots(s, 'design'), 2 + 4, 'Loaner Drafter +2 x 1.8 = 3.6, rounds to 4'); eq(E.stageSlots(s, 'ce'), 2, 'its CE -1 stays -1');
    const g = endsGame({ 'design-design-standards': 2 });
    g.equipped = [{ familyId: 'design-sheetSet', rarity: 'B' }];
    eq(E.cardValue(g, { familyId: 'design-slots', rarity: 'S' }), 6, '+15% and +35% make +50%: 4 slots to 6');
  });

  test('cards v2 rule 7: cards that boost other cards never boost each other; their boosts only add', function () {
    const g = endsGame({ 'design-design-standards': 2 }); // +15%
    g.equipped = [{ familyId: 'design-sheetSet', rarity: 'B' }];
    eq(E.cardValue(g, g.equipped[0]), 35, 'Sheet Set Standards B stays 35 with Design Standards');
    eq(E.describeCard(g, g.equipped[0]).effect, 'Your Design week cards are 35% stronger.', 'its words too');
    eq(E.cardValue(g, { familyId: 'design-speed', rarity: 'B' }), 23, 'a Design perk still gets Design Standards: 20 x 1.15 = 23');
    eq(E.cardValue(g, { familyId: 'design-kickoff', rarity: 'C' }), 38, 'a Design week card gets both, added: 25 x (1 + .15 + .35) = 37.5, 38');
    // A Fiscal Close card that boosts (Audit Proof, a later step) gets no Champion boost either.
    const c = endsGame({ 'activation-fiscal-close-champion': 3 });
    const audit = { id: 'test-booster', stage: null, name: 'Test Booster', kind: 'fiscal', star: false, opening: false, tiers: null,
      effects: [{ hook: 'boost', type: 'payouts', share: 0.25 }], text: 'Payouts 25% bigger.', trigger: 'Always.', mechanic: 'testBooster' };
    c.config.cardFamilies = c.config.cardFamilies.concat([audit]);
    c.equipped = [{ familyId: 'test-booster', rarity: null }, { familyId: 'strong-finish', rarity: null }];
    eq(E.describeCard(c, c.equipped[0]).effect, 'Payouts 25% bigger.', 'a booster\'s words keep its own share');
    assert(/worth (?!20%)\d/.test(E.describeCard(c, c.equipped[1]).effect), 'another Fiscal Close card still gets Champion\'s boost (' + E.describeCard(c, c.equipped[1]).effect + ')');
  });

  test('cards v2 Design Senior Drafter: the oldest active Design Job works faster (rule 16)', function () {
    const s = ceGame([dj('A', 4), dj('B', 4)], { slots: { design: 2 } }, [['design-senior', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'design'), 90, 'A, the oldest: +90% (B)'); eq(E.speedBonus(s, E.jobById(s, 'B'), 'design'), 0, 'B: none');
  });

  test('cards v2 Design Overdesign: more Design work, more raw passings when the Job clears; a boost raises only the raw (rule 12)', function () {
    const t = ceGame([dj('A', 2)], {}, [['design-overdesign', 'S']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.1 * D(t));
    near(E.jobById(t, 'A').cur.work, 2.2, '+10% Design work at S too (rule 12)', 1e-9);
    const s = ceGame([dj('A', 2, { passings: 200 })], {}, [['design-overdesign', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    near(E.jobById(s, 'A').cur.work, 2.2, '+10% Design work (C)', 1e-9);
    E.syncClock(s, T0 + W(s));
    const a = E.jobById(s, 'A');
    eq(a.stage, 'cleared'); eq(a.cardRaw.design, 4, '+4% raw (C)'); eq(a.extraRaw, 8);
    const g = endsGame({ 'design-design-standards': 5 }); // +30%
    g.equipped = [{ familyId: 'design-overdesign', rarity: 'S' }];
    eq(E.describeCard(g, g.equipped[0]).effect, 'Jobs need 10% more Design work, but deliver 16% more raw passings when they clear.', 'raw 12 x 1.3 = 16; the work stays 10% (rule 12)');
  });

  test('cards v2 Design Standard Details: each Job finishing Design makes Design faster, up to 5, reset at the month\'s end; shows its count', function () {
    const jobs = []; for (let i = 0; i < 7; i++) jobs.push(dj('J' + i, 0.1 + i * 0.01));
    jobs.push(dj('L', 50));
    const s = ceGame(jobs, { slots: { design: 8 } }, [['design-standardDetails', 'B']]);
    s.config.weeksPerMonth = 1;
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.15 * D(s));
    const n = s.cardStacks['design-standardDetails'].n;
    assert(n >= 2 && n < 5, 'some finished: ' + n);
    eq(E.speedBonus(s, E.jobById(s, 'L'), 'design'), 4 * n, n + ' Jobs x 4% (B)');
    eq(E.cardCounter(s, s.equipped[0]), '+' + 4 * n + '% (' + n + ' Job' + (n === 1 ? '' : 's') + ')');
    E.syncClock(s, T0 + D(s));
    eq(s.cardStacks['design-standardDetails'].n, 5, '7 finished, counted up to 5');
    eq(E.speedBonus(s, E.jobById(s, 'L'), 'design'), 20); eq(E.cardCounter(s, s.equipped[0]), '+20% (5 Jobs)');
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    eq(s.cardStacks['design-standardDetails'].n, 0, 'the month\'s end starts it over');
  });

  test('cards v2 Design Deadline Panic: Design faster on Thursdays only (the speed changes at the day\'s start)', function () {
    const s = ceGame([dj('A', 50)], {}, [['design-deadlinePanic', 'C']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 2.5 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'design'), 0, 'Wednesday: none');
    const p0 = E.jobById(s, 'A').cur.progress;
    E.syncClock(s, T0 + 4 * D(s));
    near(E.jobById(s, 'A').cur.progress - p0, 0.5 + 1.2, 'half of Wednesday at 1x, all of Thursday at +20% (C)', 1e-6);
    E.syncClock(s, T0 + 4.5 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'design'), 0, 'Friday: none');
  });

  test('cards v2 Design Interns: +1 Design slot; the Job that starts in it is marked and works at a share of its speed (rule 16)', function () {
    const s = ceGame([dj('A', 9), dj('B', 9)], { slots: { design: 1 } }, [['design-interns', 'C']]);
    eq(E.stageSlots(s, 'design'), 2);
    E.startWeek(s, T0); E.syncClock(s, T0 + D(s));
    eq(E.slotCardOf(E.jobById(s, 'A'), 'design'), null, 'A took the regular slot');
    eq(E.slotCardOf(E.jobById(s, 'B'), 'design'), 'design-interns', 'B started in the Interns slot');
    const a = E.jobById(s, 'A').cur.progress, b = E.jobById(s, 'B').cur.progress;
    near(b / a, 0.25, 'B works at 25% speed (C)', 1e-6);
  });

  test('cards v2 Design Rubber Ducky Review: after a lost Design Risky choice, the next Design issue may be called off (rule 13)', function () {
    const s = desIssueGame([['design-rubberDucky', 'S']]);
    const issue = toIssue(s);
    eq(s.nextIssuePlan.stage, 'design', 'next week has a Design issue planned');
    issue.options[riskyAt(issue)].chance = 0;
    E.resolveIssue(s, riskyAt(issue), T0);
    eq(s.nextIssuePlan.atMs, null, 'called off (S: 100%)'); eq(s.cardWait, undefined, 'and the card is used for that loss');
    // No Design issue planned next week: the card waits for the next plan with one.
    const t = desIssueGame([['design-rubberDucky', 'S']]), i2 = toIssue(t);
    t.nextIssuePlan.atMs = null; t.nextIssuePlan.stage = null;
    i2.options[riskyAt(i2)].chance = 0; E.resolveIssue(t, riskyAt(i2), T0);
    eq(t.cardWait['design-rubberDucky'], 'design', 'waiting');
    eq(E.cardOdds(t, { year: 1, week: 3, atMs: 10, stage: 'ce' }, []).atMs, 10, 'a CE issue: not this card\'s');
    eq(E.cardOdds(t, { year: 1, week: 3, atMs: 10, stage: 'design' }, []).atMs, null, 'the next Design issue: called off');
    eq(t.cardWait, undefined);
    const w = desIssueGame([['design-rubberDucky', 'S']]), i3 = toIssue(w);
    i3.options[riskyAt(i3)].chance = 1; E.resolveIssue(w, riskyAt(i3), T0);
    eq(w.nextIssuePlan.stage, 'design', 'a win: nothing called off');
  });

  test('cards v2 Design Clean Plot: Jobs finishing Design need less Permitting work; Jobs without a permit are untouched', function () {
    const s = ceGame([dj('P', 0.1, { permit: true, work: { permit: 2 } }), dj('N', 0.1, { work: { construction: 2 } })], {}, [['design-cleanPlot', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.15 * D(s));
    const p = E.jobById(s, 'P'), n = E.jobById(s, 'N');
    eq(p.stage, 'permit'); near(p.cur.work, 1.8, '10% less Permitting work (B)', 1e-9);
    eq(p.seq > 0 && E.queueOrder(s, 'permit').length + E.activeCount(p) >= 1, true);
    eq(n.stage, 'construction'); near(n.h[0].work, 2, 'no permit: Construction untouched', 1e-9);
  });

  test('cards v2 Design Macro Drafter: joins Design\'s auto-click stopwatch', function () {
    const s = ceGame([dj('A', 4)], {}, [['design-macroDrafter', 'B']]);
    eq(E.autoStages(s).join(), 'design'); eq(E.autoRate(s, 'design'), 0.75, '0.75 a second (B)');
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    assert(s.abilities.auto.count.design > 0, 'clicks landed on Design');
  });

  test('cards v2 Design Charrette: Design faster, Permitting 20% slower', function () {
    const s = ceGame([dj('A', 4)], {}, [['design-charrette', 'B']]);
    E.startWeek(s, T0);
    eq(E.cardSum(s, 'speed', 'speedPct', 'design'), 75, '+75% (B)'); eq(E.cardSum(s, 'speed', 'speedPct', 'permit'), -20);
  });

  test('cards v2 Design Crunch Week: Design faster, and Design\'s share of the week\'s issue twice as likely (Build 18: in one go, up to 90%)', function () {
    const s = ceGame([dj('A', 4)], {}, [['design-crunch', 'C']]);
    E.startWeek(s, T0);
    eq(E.cardSum(s, 'speed', 'speedPct', 'design'), 50, '+50% (C)');
    // Spec 1.2.1 / 10.5: the milestone with adds goes to min(90%, base x 2); the others and "no issue" share the rest.
    const p = E.withAdds(s, { ce: 0.3, design: 0.3 }, { design: 100 });
    near(p.design, 0.6, 'Design doubled'); near(p.ce, 0.3 * 0.4 / 0.7, 'CE scaled down with "no issue"');
    near(E.withAdds(s, { design: 0.6 }, { design: 100 }).design, 0.9, 'never above 90%');
    // Planned: about twice the base chance, every added issue in Design.
    const rate = function (cards) {
      const g = desIssueGame(cards); g.config.issues.chance = 0.4;
      let n = 0;
      for (let i = 0; i < 4000; i++) { const q = E.planIssue(g, 1, 1); if (q.atMs !== null) { n++; eq(q.stage, 'design'); } }
      return n / 4000;
    };
    const a = rate([]), b = rate([['design-crunch', 'C']]);
    assert(Math.abs(a - 0.4) < 0.03, 'without it about 40%: ' + a); assert(Math.abs(b - 0.8) < 0.03, 'with it about 80%: ' + b);
    // Picked after the plan is made: the same odds in all, from one more draw (a quiet week gets one at (80 - 40) / 60).
    const g = desIssueGame([]); g.config.issues.chance = 0.4;
    let added = 0;
    for (let i = 0; i < 4000; i++) { const q = E.cardOdds(g, { year: 1, week: 1, atMs: null, stage: null, base: { design: 0.4 } }, [{ familyId: 'design-crunch', rarity: 'C' }]); if (q.atMs !== null) added++; }
    assert(Math.abs(added / 4000 - 2 / 3) < 0.03, 'a quiet week gets one two times in three: ' + added / 4000);
  });

  test('cards v2 Design Redline Party: your Follow Up on a Design Job also lands on the next Jobs in line (player clicks only)', function () {
    const s = ceGame([dj('A', 9), dj('B', 9), dj('C', 9)], { slots: { design: 3 } }, [['design-redlineParty', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    const before = ['A', 'B', 'C'].map(function (id) { return E.jobById(s, id).cur.progress; });
    const r = E.followUp(s, 'B', T0 + 0.1 * D(s), 'design', 1), one = PM.config.followUp.workDaysPerClickAt1x;
    eq((r.also || []).map(function (x) { return x.jobId; }).join(), 'C,A', 'the next 2 (B) in line: C, then from the front, A');
    ['A', 'B', 'C'].forEach(function (id, i) { near(E.jobById(s, id).cur.progress - before[i], one, id + ' got the click', 1e-9); });
    const t = ceGame([dj('A', 9), dj('B', 9)], {}, [['design-redlineParty', 'C'], ['design-macroDrafter', 'S']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.5 * D(t));
    near(E.jobById(t, 'A').cur.progress - E.jobById(t, 'B').cur.progress, t.abilities.auto.work.design, 'automatic clicks reach only their own target', 1e-6);
  });

  test('cards v2 Design Loaner Drafter: more Design slots, CE one fewer (never below 1, rule 8)', function () {
    const s = ceGame([dj('A', 4)], {}, [['design-loaner', 'A']]);
    E.startWeek(s, T0);
    eq(E.stageSlots(s, 'design'), 2 + 4, '+4 (A)'); eq(E.stageSlots(s, 'ce'), 2, 'CE 3 - 1');
    const t = ceGame([dj('A', 4)], { slots: { ce: 1 } }, [['design-loaner', 'C']]);
    E.startWeek(t, T0);
    eq(E.stageSlots(t, 'ce'), 1, 'a 1-slot CE stays 1');
  });

  test('cards v2 Design Template Sprint: Jobs that start Design this week need less Design work', function () {
    const s = ceGame([dj('A', 2)], {}, [['design-templateSprint', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.05 * D(s));
    near(E.jobById(s, 'A').cur.work, 1.6, '20% less (B)', 1e-9);
    assert(E.jobById(s, 'A').notes.some(function (n) { return /Template Sprint -20% work/.test(n); }), 'noted');
  });

  test('cards v2 Design Stamp Day: Jobs finishing Design go to the front of the Permitting queue and start part done', function () {
    const jobs = [jd({ id: 'P1', permit: true, work: { ce: 0.01, design: 0.01, permit: 9 } }), jd({ id: 'Q', permit: true, work: { ce: 0.01, design: 0.02, permit: 9 } }),
      jd({ id: 'X', permit: true, work: { ce: 0.01, design: 0.5, permit: 2 } }), jd({ id: 'N', work: { ce: 0.01, design: 0.5, construction: 5 } })];
    const s = ceGame(jobs, { slots: { design: 3, permit: 1 } });
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    hold(s, 'design-stampDay', 'C'); s.activeWeekCards = s.nextWeekCards.splice(0); // in play this week
    E.syncClock(s, T0 + D(s));
    eq(E.queueOrder(s, 'permit').map(function (j) { return j.id; }).join(), 'X,Q', 'X jumped ahead of Q');
    near(E.jobById(s, 'X').cur.progress, 0.2, '10% done (C)', 1e-9);
    eq(E.jobById(s, 'N').stage, 'construction', 'no permit: straight on, untouched');
  });

  test('cards v2 Design Second Chance (Ready): a lost Design Risky roll is rolled again once with a better chance, up to 95% (spec 3: the re-roll cap)', function () {
    let s = null, out = null;
    for (let k = 1; k < 60 && !out; k++) {
      s = desIssueGame([['design-secondChance', 'S']]);
      s.rng.risk = k;
      const issue = toIssue(s);
      issue.options[riskyAt(issue)].chance = 0.75;
      const r = E.resolveIssue(s, riskyAt(issue), T0);
      if (r.outcome.first) out = r.outcome;
    }
    assert(out, 'a first roll was lost');
    eq(out.chance, 0.95, '75% + 20% (S): 95%, the re-roll cap (was 80%)'); eq(out.first.chance, 0.75, 'the first roll\'s own chance'); eq(out.first.card, 'Second Chance');
    eq(out.success, out.first.roll2 < 0.95, 'the second roll decides');
    eq(s.readyCards.length, 0, 'used');
    const t = desIssueGame([['design-secondChance', 'C']]), i2 = toIssue(t);
    i2.options[riskyAt(i2)].chance = 0.3;
    t.rng.risk = 7;
    const r2 = E.resolveIssue(t, riskyAt(i2), T0);
    if (r2.outcome.first) eq(r2.outcome.chance, 0.35, '30% + 5% (C)'); else eq(t.readyCards.length, 1, 'a win keeps it ready');
    const k = desIssueGame([['design-secondChance', 'C']]), i3 = toIssue(k);
    E.resolveIssue(k, i3.options.findIndex(function (o) { return o.kind === 'safe'; }), T0);
    eq(k.readyCards.length, 1, 'Safe chosen: still ready');
  });

  test('cards v2 Design Easement Signed (Ready): the next Right-of-way conflict costs nothing and pays; other issues leave it ready', function () {
    const s = desIssueGame([['design-easement', 'B']]);
    const issue = toIssue(s);
    issue.options.forEach(function (o) {
      if (o.kind === 'risky') { eq(o.success.effects.length + o.failure.effects.length, 0, 'Risky costs nothing either way'); }
      else eq(o.effects.length, 0, 'Safe costs nothing');
    });
    assert((issue.treeNotes || []).some(function (n) { return /Easement Signed/.test(n); }), 'and says why');
    const work = E.jobById(s, issue.jobId).cur.work;
    E.resolveIssue(s, issue.options.findIndex(function (o) { return o.kind === 'safe'; }), T0);
    eq(E.jobById(s, issue.jobId).cur.work, work, 'no work added'); eq(s.readyCards.length, 0, 'used');
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    eq((s.settlements[0].weeklyBonuses.find(function (b) { return b.cardId === 'design-easement'; }) || {}).amount, 35, 'pays 35 (B)');
    const t = desIssueGame([['design-easement', 'B']], 'design-reviewer-out', [dj('A', 4), dj('B', 4)]);
    const i2 = toIssue(t);
    eq(i2.free, undefined, 'another issue: not this card\'s');
    E.resolveIssue(t, 0, T0);
    eq(t.readyCards.length, 1, 'still ready');
  });

  test('cards v2 Design Field Day: Design does no work that week; Design issues called off for weeks counting its own (not stretched)', function () {
    const s = ceGame([dj('A', 4)], { issues: { at: 0.5, templates: ['design-row-conflict'] } });
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s));
    if (s.issue) { E.resolveIssue(s, 0, T0); E.syncClock(s, T0 + 2 * W(s)); }
    eq(s.phase, 'friday'); E.endWeek(s);
    eq(s.nextIssuePlan.stage, 'design', 'week 2 has a Design issue planned');
    s.draft.offered = [{ familyId: 'design-fieldDay', rarity: 'B' }];
    eq(E.pickCard(s, 0).ok, true);
    eq(s.nextIssuePlan.atMs, null, 'taking it calls off week 2\'s Design issue (rule 13)');
    eq(JSON.stringify(s.issueSkips), JSON.stringify([{ card: 'design-fieldDay', stage: 'design', from: 2, to: 4 }]), '3 weeks (B): weeks 2 to 4');
    E.startWeek(s, T0);
    const a = E.jobById(s, 'A'), p = a.cur.progress;
    E.syncClock(s, T0 + 0.4 * D(s));
    eq(a.cur.progress, p, 'no Design work'); eq(E.clickMult(s, 'design'), 0, 'Follow Ups too');
    assert(/Field Day/.test(E.followUpView(s, 'A').reason), E.followUpView(s, 'A').reason);
    eq(E.planIssue(s, 1, 4).atMs, null, 'week 4: called off'); assert(E.planIssue(s, 1, 5).atMs !== null, 'week 5: as usual');
    eq(E.cardDef(s, 'design-fieldDay').weeks, 1, 'its own week: Ribbon Cutting does not stretch it');
  });

  // ---------- cards v2, step 4: Permitting's 27 new cards (ArtBoards/cards-v2.md section 8) ----------
  // A Job that needs a permit and reaches Permitting at once (CE and Design take 0.01 workday each).
  function pj(id, permit, more) {
    more = more || {};
    return jd(Object.assign({}, more, { id: id, permit: true, work: Object.assign({ ce: 0.01, design: 0.01, permit: permit }, more.work) }));
  }
  // A week with one Permitting issue (City requests more drawings unless named) at 20% of the week, Permitting 3 slots.
  function perIssueGame(cards, tpl, jobs) {
    return ceGame(jobs || [pj('A', 4), pj('B', 4)], { slots: { permit: 3 }, issues: { at: 0.2, templates: [tpl || 'permit-drawings'] } }, cards);
  }
  const lost = function (s, issue) { issue.options[riskyAt(issue)].chance = 0; return E.resolveIssue(s, riskyAt(issue), T0); };
  const wkLine = function (s, id, i) { return (s.settlements[i || 0].weeklyBonuses.find(function (b) { return b.cardId === id; }) || null); };
  const NEW_PERMIT = { 'permit-phoneTag': '25,45,70,100', 'permit-knowsGuy': '1.5,1,0.8,0.5', 'permit-trafficTemplates': '25,40,60,80',
    'permit-billable': '60,110,170,240', 'permit-sameDay': '10,20,30,40', 'permit-neighborhood': '10,20,30,40', 'permit-autoDialer': '0.5,0.75,1,1.25',
    'permit-fax': '30,55,85,120', 'permit-calendar': '20,35,60,80', 'permit-longWait': '2,4,6,8', 'permit-preFiled': '10,20,30,40',
    'permit-donuts': '1,2,3,4', 'permit-priorityLane': '5,10,15,20', 'permit-paperTrail': '30,55,85,120', 'permit-cleanRecord': '100,175,290,400',
    'permit-inspectionReady': '5,10,15,20', 'permit-rushFee': '25,45,70,100', 'permit-campOut': '50,75,115,150', 'permit-speedDial': '1,2,3,4',
    'permit-councilRecess': '20,15,10,5', 'permit-expedite': '1,2,3,4', 'permit-resubmittalDay': '10,20,30,40', 'permit-blanket': '20,30,45,60',
    'permit-walkIn': '30,45,70,90', 'permit-holiday': '100,140,195,250', 'permit-tcp': '20,35,60,80', 'permit-luckyStamp': '1,0.8,0.5,0.3' };

  test('cards v2 Permitting: the 27 new cards with their tier values (rule 1), kinds, stars, Opening and Ready flags and words', function () {
    const ids = Object.keys(NEW_PERMIT), s = E.createGame(PM.config, { seed: 1 });
    eq(ids.length, 27);
    ids.forEach(function (id) {
      const d = E.cardDef(s, id);
      assert(d, id + ' exists'); eq(d.stage, 'permit', id);
      eq(['C', 'B', 'A', 'S'].map(function (r) { return d.tiers[r]; }).join(), NEW_PERMIT[id], id + ' tiers');
      ['C', 'S'].forEach(function (r) { const t = E.describeCard(s, { familyId: id, rarity: r }); assert(!/[{}]/.test(t.effect + t.trigger), id + ' words filled: ' + t.effect); });
    });
    const kinds = function (k) { return ids.filter(function (id) { return E.cardDef(s, id).kind === k; }).length; };
    eq(kinds('year'), 17, '17 year perks (cards 7-23)'); eq(kinds('week'), 10, '10 week cards (26-35)');
    const flag = function (f) { return PM.config.cardDefs.filter(function (d) { return d[f] && d.stage === 'permit'; }).map(function (d) { return d.id; }).sort().join(); };
    eq(flag('star'), 'permit-fax,permit-knowsGuy,permit-longWait,permit-luckyStamp,permit-resubmittalDay,permit-sameDay', 'the six stars');
    eq(flag('opening'), 'permit-hubStreak,permit-phoneTag,permit-preFiled,permit-queueAging,permit-reworkShield,permit-smallLane,permit-speed', 'seven Opening cards');
    eq(flag('ready'), 'permit-luckyStamp,permit-resubmittalDay,permit-tcp', 'three Ready cards (rule 14; Resubmittal Day since Issues v2)');
    eq(E.cardDef(s, 'permit-holiday').weeks, 2, 'Holiday Week: a two-week card of its own (rule 5)');
    eq(E.describeCard(s, { familyId: 'permit-knowsGuy', rarity: 'B' }).effect, 'Permitting issues never send a Job back; they add 1 workday of Permitting work instead.');
    eq(E.describeCard(s, { familyId: 'permit-speedDial', rarity: 'C' }).effect, 'Each of your Follow Ups on a Permitting Job pays 1 bonus passing, up to 200 a week (your own clicks only).');
    // Workdays that fall with tier, a slowdown and a threshold: a boost makes them smaller (rule 12), to their step.
    const g = endsGame({ 'construction-ribbon-cutting': 3 }); // week cards +20%
    eq(E.cardValue(g, { familyId: 'permit-councilRecess', rarity: 'C' }), 17, 'Council Recess 20% slower / 1.2: 17%');
    eq(E.cardValue(g, { familyId: 'permit-luckyStamp', rarity: 'C' }), 0.8, 'Lucky Stamp 1 workday / 1.2 = 0.83: 0.8');
    eq(E.cardValue(g, { familyId: 'permit-luckyStamp', rarity: 'S' }), 0.3, 'Lucky Stamp 0.3 / 1.2 = 0.25: 0.3');
  });

  test('cards v2 Permitting Phone Tag Champion and Auto-Dialer: Follow Ups on Permitting Jobs worth more; auto-clicks on the oldest', function () {
    const s = ceGame([pj('A', 4)], {}, [['permit-phoneTag', 'B'], ['permit-autoDialer', 'B']]);
    eq(E.clickMult(s, 'permit'), 1.45, '+45% (B)'); eq(E.clickMult(s, 'ce'), 1, 'Permitting only');
    eq(E.autoStages(s).join(), 'permit', 'Permitting auto-clicks'); eq(E.autoRate(s, 'permit'), 0.75, '0.75 a second (B)');
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.3 * D(s));
    assert(s.abilities.auto.count.permit > 0, 'clicks landed on the Permitting Job');
  });

  test('cards v2 Permitting Knows a Guy: City requests more drawings never sends the Job back; it adds workdays instead', function () {
    const plain = toIssue(perIssueGame([]));
    assert(plain.options[riskyAt(plain)].failure.effects.some(function (e) { return e.type === 'sendBack'; }), 'without it: back to Design');
    const s = perIssueGame([['permit-knowsGuy', 'B']]), issue = toIssue(s), job = E.jobById(s, issue.jobId), work = job.cur.work;
    const f = issue.options[riskyAt(issue)].failure.effects;
    eq(JSON.stringify(f), JSON.stringify([{ type: 'delay', days: 1 }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }]), '1 workday instead (B); its other effects stay');
    assert(issue.treeNotes.some(function (n) { return /^Knows a Guy/.test(n); }), 'the issue says why');
    lost(s, issue);
    eq(job.stage, 'permit', 'stays in Permitting'); eq(job.sentBack, undefined, 'not sent back'); near(job.cur.work, work + 1, '+1 workday', 1e-9);
    const t = perIssueGame([['permit-knowsGuy', 'S']], 'permit-traffic-plan'), i2 = toIssue(t);
    assert(!(i2.treeNotes || []).some(function (n) { return /Knows a Guy/.test(n); }), 'another issue: nothing');
  });

  // Build 18: the issue's Risky loss takes no slot now; the card keeps its 17.x issue here until its Step 4 retune (spec 5.2).
  test('cards v2 Permitting Traffic Control Templates (Issues v2, spec 5.2): a lost Risky choice on Traffic control plan rejected costs less', function () {
    // The loss: +2 workdays, +1.5 a housing later and -5% passings. B: 40% less; S: 80% less. Safe and the win are untouched; other issues too.
    const issue = toIssue(perIssueGame([['permit-trafficTemplates', 'B']], 'permit-traffic-plan')), o = issue.options[riskyAt(issue)];
    eq(JSON.stringify(o.failure.effects), '[{"type":"delay","days":1.2},{"type":"later","stage":"construction","days":0.9,"perHousing":true},{"type":"passings","pct":-3}]', 'B: 40% less work and lost passings');
    assert(/· Traffic Control Templates$/.test(o.failure.consequences[o.failure.consequences.length - 1]), 'named on the loss line: ' + o.failure.consequences.join(' '));
    eq(JSON.stringify(issue.options[0].effects), '[{"type":"delay","days":1.5},{"type":"slot","stage":"construction","add":-1,"days":1.5}]', 'Safe untouched');
    const s = toIssue(perIssueGame([['permit-trafficTemplates', 'S']], 'permit-traffic-plan'));
    eq(JSON.stringify(s.options[riskyAt(s)].failure.effects), '[{"type":"delay","days":0.4},{"type":"later","stage":"construction","days":0.3,"perHousing":true},{"type":"passings","pct":-1}]', 'S: 80% less');
    const d = toIssue(perIssueGame([['permit-trafficTemplates', 'S']]));
    eq(JSON.stringify(d.options[riskyAt(d)].failure.effects.map(function (e) { return e.type; })), '["sendBack","later"]', 'another issue: unchanged');
  });

  test('cards v2 Permitting Billable Revisions: any Job sent back pays bonus passings (Issues v2: from any milestone)', function () {
    const s = perIssueGame([['permit-billable', 'B']]), issue = toIssue(s);
    lost(s, issue);
    eq(E.jobById(s, issue.jobId).stage, 'design', 'sent back'); eq(E.jobById(s, issue.jobId).sentBack, 1, 'the "sent back" mark');
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    const l = wkLine(s, 'permit-billable');
    eq(l && l.amount, 110, '110 (B)'); eq(l.reason, 'Sent back');
    // A Construction send-back (The bore that wasn't, Safe: back to Permitting) pays too.
    const c = ceGame([pj('A', 4, { work: { permit: 0.2, construction: [4, 4] }, housings: 2 })], { slots: { construction: 3 }, issues: { at: 0.2, templates: ['cons-phantom-bore'] } }, [['permit-billable', 'S']]);
    const ci = toIssue(c);
    E.resolveIssue(c, 0, T0);
    eq(E.jobById(c, ci.jobId).stage, 'permit', 'Construction sent it back to Permitting');
    E.syncClock(c, T0 + 2 * W(c)); E.endWeek(c);
    eq((wkLine(c, 'permit-billable') || {}).amount, 240, '240 (S), from Construction');
  });

  test('cards v2 Permitting Same-Day Permit: a single-housing Job may finish Permitting the moment it starts (cards stream)', function () {
    let at = 0, not = 0;
    for (let k = 1; k <= 40; k++) {
      const s = ceGame([pj('A', 5, { work: { construction: 9 } })], {}, [['permit-sameDay', 'S']]);
      s.rng.cards = k;
      E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
      if (E.jobById(s, 'A').stage === 'construction') { at++; assert(E.jobById(s, 'A').notes.some(function (n) { return /Same-Day Permit finished it at once/.test(n); })); } else not++;
    }
    assert(at > 5 && not > 5, 'some at once, some not (40%, S): ' + at + ' / ' + not);
    const m = ceGame([pj('M', 5, { housings: 2 })], {}, [['permit-sameDay', 'S']]);
    E.startWeek(m, T0); E.syncClock(m, T0 + 0.1 * D(m));
    eq(E.jobById(m, 'M').stage, 'permit', 'a multi-housing Job: never');
  });

  test('cards v2 Permitting Neighborhood Batch: while 2+ Jobs from one hub are in Permitting, they work faster', function () {
    const s = ceGame([pj('A', 5, { hub: 'North' }), pj('B', 5, { hub: 'North' }), pj('C', 5, { hub: 'South' })], {}, [['permit-neighborhood', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'permit'), 20, 'A: +20% (B)'); eq(E.speedBonus(s, E.jobById(s, 'B'), 'permit'), 20);
    eq(E.speedBonus(s, E.jobById(s, 'C'), 'permit'), 0, 'C alone from its hub');
  });

  test('cards v2 Permitting Fax Machine: faster, but no Permitting work on the Monday of each month\'s Week 4; its face says when', function () {
    const s = ceGame([pj('A', 20)], {}, [['permit-fax', 'B']]);
    s.week = 4; s.schedule[4] = s.schedule[1];
    eq(E.cardCounter(s, s.equipped[0]), 'Next jam: Monday, January Week 4', 'before the week starts');
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    const a = E.jobById(s, 'A');
    eq(a.stage, 'permit'); eq(a.cur.progress, 0, 'Monday: no Permitting work'); eq(E.clickMult(s, 'permit'), 0, 'Follow Ups too');
    eq(E.cardCounter(s, s.equipped[0]), 'Jammed today');
    E.syncClock(s, T0 + 1.5 * D(s));
    near(a.cur.progress, 0.5 * 1.55, 'Tuesday: +55% (B)', 1e-6);
    eq(E.cardCounter(s, s.equipped[0]), 'Next jam: Monday, February Week 4');
    const t = ceGame([pj('A', 20)], {}, [['permit-fax', 'B']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.5 * D(t));
    assert(E.jobById(t, 'A').cur.progress > 0, 'Week 1: no jam');
  });

  test('cards v2 Permitting Permit Calendar: faster in the last week of each month', function () {
    const s = ceGame([pj('A', 20)], {}, [['permit-calendar', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'permit'), 0, 'Week 1: none');
    s.week = 4;
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'permit'), 35, 'Week 4 of 4: +35% (B)');
  });

  test('cards v2 Permitting Long Wait Payoff: Jobs that waited 2+ days in the Permitting queue deliver more raw passings', function () {
    const s = ceGame([pj('X', 2.5), pj('Y', 0.5)], { slots: { permit: 1 } }, [['permit-longWait', 'A']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 3.5 * D(s));
    eq((E.jobById(s, 'Y').cardRaw || {}).permit, 6, 'Y waited 2.5 days: +6% (A)');
    eq((E.jobById(s, 'X').cardRaw || {}).permit, undefined, 'X never waited');
  });

  test('cards v2 Permitting Pre-Filed: Jobs arriving from Design start Permitting part done', function () {
    const s = ceGame([pj('A', 10)], {}, [['permit-preFiled', 'A']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.05 * D(s));
    const a = E.jobById(s, 'A');
    assert(a.cur.progress >= 3 && a.cur.progress < 3.1, '30% done (A): ' + a.cur.progress);
    assert(a.notes.some(function (n) { return /Pre-Filed started 30% done/.test(n); }));
  });

  test('cards v2 Permitting Counter Donuts: more Permitting slots on Monday and Tuesday only', function () {
    const s = ceGame([pj('A', 20)], {}, [['permit-donuts', 'B']]);
    E.startWeek(s, T0);
    eq(E.stageSlots(s, 'permit'), 5, 'Monday: 3 + 2 (B)');
    E.syncClock(s, T0 + 1.5 * D(s)); eq(E.stageSlots(s, 'permit'), 5, 'Tuesday');
    E.syncClock(s, T0 + 2.5 * D(s)); eq(E.stageSlots(s, 'permit'), 3, 'Wednesday: 3');
  });

  test('cards v2 Permitting Priority Lane: multi-housing Jobs start Permitting first (rule 4) and work faster', function () {
    const s = ceGame([pj('X', 5), pj('S1', 1, { work: { design: 0.05 } }), pj('M', 1, { housings: 2, work: { design: 0.1 } })], { slots: { permit: 1 } }, [['permit-priorityLane', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.3 * D(s));
    eq(E.queueOrder(s, 'permit').map(function (j) { return j.id; }).join(), 'M,S1', 'M (2 housings) placed ahead of S1');
    eq(E.speedBonus(s, E.jobById(s, 'M'), 'permit'), 10, 'multi-housing: +10% (B)'); eq(E.speedBonus(s, E.jobById(s, 'X'), 'permit'), 0, 'single: none');
  });

  test('cards v2 Permitting Paper Trail: a Permitting issue taken Safe pays bonus passings; Risky does not', function () {
    const s = perIssueGame([['permit-paperTrail', 'B']]), issue = toIssue(s);
    E.resolveIssue(s, issue.options.findIndex(function (o) { return o.kind === 'safe'; }), T0);
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    const l = wkLine(s, 'permit-paperTrail'); eq(l && l.amount, 55, '55 (B)'); eq(l.reason, 'Safe choice');
    const t = perIssueGame([['permit-paperTrail', 'B']]), i2 = toIssue(t);
    lost(t, i2); E.syncClock(t, T0 + 2 * W(t)); E.endWeek(t);
    eq(wkLine(t, 'permit-paperTrail'), null, 'Risky: nothing');
  });

  test('cards v2 Permitting Clean Record: a month with no Permitting issue pays at its close; its face says if the month is clean', function () {
    const s = ceGame([pj('A', 2)], {}, [['permit-cleanRecord', 'B']]);
    s.config.weeksPerMonth = 1;
    eq(E.cardCounter(s, s.equipped[0]), 'This month: clean so far');
    runWeek(s, T0); E.endWeek(s);
    const l = wkLine(s, 'permit-cleanRecord'); eq(l && l.amount, 175, '175 (B)'); eq(l.reason, 'Clean month');
    const t = perIssueGame([['permit-cleanRecord', 'B']]);
    t.config.weeksPerMonth = 1;
    const issue = toIssue(t);
    eq(E.cardCounter(t, t.equipped[0]), 'This month: not clean');
    E.resolveIssue(t, 0, T0); E.syncClock(t, T0 + 2 * W(t)); E.endWeek(t);
    eq(wkLine(t, 'permit-cleanRecord'), null, 'an issue this month: nothing');
    eq(E.cardCounter(t, t.equipped[0]), 'This month: clean so far', 'a new month starts clean');
    assert(issue);
  });

  test('cards v2 Permitting Inspection Ready: Jobs finishing Permitting need less Construction work', function () {
    const s = ceGame([pj('A', 0.1, { work: { construction: 5 } })], {}, [['permit-inspectionReady', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    const a = E.jobById(s, 'A');
    eq(a.stage, 'construction'); near(a.h[0].work, 4.5, '10% less (B)', 1e-9);
  });

  test('cards v2 Permitting Rush Fee: Permitting faster; each Job finishing it costs 10 bonus, no more than the bank holds (rule 6)', function () {
    const s = ceGame([pj('A', 0.1), pj('B', 0.1), pj('C', 0.1)], {}, [['permit-rushFee', 'B']]);
    s.bonusBank = 25;
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.02 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'permit'), 45, '+45% (B)');
    E.syncClock(s, T0 + W(s));
    eq(s.bonusBank, 0, '10 + 10 + the last 5: the bank never goes below 0');
    E.endWeek(s);
    eq(JSON.stringify(s.settlements[0].spent), JSON.stringify([{ card: 'permit-rushFee', label: 'Rush Fee', amount: 25 }]), 'listed in the settlement');
    eq(E.describeCard(s, { familyId: 'permit-rushFee', rarity: 'S' }).effect, 'Permitting works 100% faster, but each Job finishing Permitting costs 10 bonus passings (no more than the bank holds).', 'the cost is flat (rule 12)');
  });

  test('cards v2 Permitting Camp Out at City Hall: Permitting faster, Design one slot fewer (rule 8)', function () {
    const s = ceGame([pj('A', 9)], {}, [['permit-campOut', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'permit'), 75, '+75% (B)'); eq(E.stageSlots(s, 'design'), 1, 'Design 2 - 1');
  });

  test('cards v2 Permitting Speed Dial: your Follow Ups on Permitting Jobs pay, up to 200 a week (player clicks only); its face counts', function () {
    const s = ceGame([pj('A', 90)], {}, [['permit-speedDial', 'S'], ['permit-autoDialer', 'S']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    const card = s.activeWeekCards[0];
    eq(E.cardCounter(s, card), '0 of 200 bonus this week', 'the automatic clicks paid nothing');
    for (let i = 0; i < 10; i++) eq(E.followUp(s, 'A', T0 + 0.1 * D(s), 'permit', 1).ok, true);
    eq(E.cardCounter(s, card), '40 of 200 bonus this week', '10 clicks x 4 (S)');
    for (let i = 0; i < 60; i++) E.followUp(s, 'A', T0 + 0.1 * D(s), 'permit', 1);
    eq(E.cardCounter(s, card), '200 of 200 bonus this week', 'capped');
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    const l = wkLine(s, 'permit-speedDial'); eq(l && l.amount, 200, 'one line of 200'); eq(l.reason, 'Follow Ups');
  });

  test('Speed Dial: a held click counts for half a click: two pay what one real click pays, only whole passings, the half waits for the next held click', function () {
    const game = function (r) { const s = ceGame([pj('A', 900)], {}, [['permit-speedDial', r]]); s.tree.levels['construction-steady-hand'] = 4; E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s)); return s; };
    const n = function (s) { return s.cardStacks && s.cardStacks['permit-speedDial'] ? s.cardStacks['permit-speedDial'].n : 0; }, banked = function (s) { return (s.cardPay || []).filter(function (p) { return p.card === 'permit-speedDial'; }).reduce(function (a, p) { return a + p.amount; }, 0); };
    const real = function (s) { eq(E.followUp(s, 'A', T0 + 0.1 * D(s), 'permit').ok, true); return n(s); }, held = function (s) { E.jobById(s, 'A').cur.progress = 0; const r = E.heldClick(s, 'A', T0 + 0.1 * D(s), 'permit'); eq(r.ok, true, r.reason); eq(n(s) % 1, 0, 'whole on its face'); eq(banked(s), n(s), 'and in the bank'); return n(s); };
    [['C', 1], ['B', 2], ['A', 3], ['S', 4]].forEach(function (x) {
      const s = game(x[0]), v = x[1]; eq(real(s), v, x[0] + ': the press pays in full');
      const seen = [held(s), held(s), held(s), held(s)].map(function (k) { return k - v; }); eq(seen.join(), [Math.floor(v / 2), v, Math.floor(1.5 * v), 2 * v].join(), x[0] + ': two held clicks pay one click');
    });
    // A real click between two held ones pays its whole and leaves the half waiting; a save keeps it.
    const s = game('C'); eq(held(s), 0); eq(E.cardCounter(s, s.activeWeekCards[0]), '0 of 200 bonus this week', 'no half shown'); eq(real(s), 1); eq(clone(s).cardStacks['permit-speedDial'].part, 0.5); eq(held(s), 2); eq(s.cardStacks['permit-speedDial'].part, undefined);
    // The weekly cap: held and real clicks together never pass 200, and nothing waits at the cap.
    const c = game('A'); for (let i = 0; i < 131; i++) held(c); eq(n(c), 196); eq(held(c), 198); eq(held(c), 199); eq(held(c), 200, 'cut to the cap'); held(c); eq(n(c), 200); eq(c.cardStacks['permit-speedDial'].part, undefined); E.jobById(c, 'A').cur.progress = 0; eq(real(c), 200);
    // The half goes on into the card's next week, whose count starts at 0.
    const w = game('C'); held(w); w.cardStacks['permit-speedDial'].wk = '1:0'; w.cardStacks['permit-speedDial'].n = 50; eq(held(w), 1);
    // Its worth is the run's own number.
    const q = game('S'); q.config.hold.heldClickWorth = 0.25; eq(held(q), 1); eq(held(q), 2);
  });

  test('cards v2 Permitting Council Recess: no Permitting issue next week (rule 13), but Permitting slower', function () {
    toIssue(perIssueGame([]));
    const s = perIssueGame([['permit-councilRecess', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s));
    eq(s.issue, null, 'no issue'); eq(s.phase, 'friday');
    const t = perIssueGame([['permit-councilRecess', 'B']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.1 * D(t));
    eq(E.speedBonus(t, E.jobById(t, 'A'), 'permit'), -15, '15% slower (B)');
  });

  test('cards v2 Permitting Expedite Fee: at the week\'s start, queued Permitting Jobs start 50% done for 50 bonus each, as the bank covers', function () {
    const s = ceGame([pj('X', 50), pj('Y', 4, { work: { design: 0.02 } }), pj('Z', 4, { work: { design: 0.03 } })], { slots: { permit: 1 } });
    runWeek(s, T0); E.endWeek(s);
    s.draft.offered = [{ familyId: 'permit-expedite', rarity: 'B' }]; eq(E.pickCard(s, 0).ok, true);
    s.bonusBank = 70;
    E.startWeek(s, T0);
    near(E.jobById(s, 'Y').cur.progress, 2, 'Y: 50% done', 1e-9); eq(E.jobById(s, 'Z').cur.progress, 0, 'Z: the bank covered one (B: 2)');
    eq(s.bonusBank, 20, '50 spent');
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    eq(s.settlements[1].spent[0].amount, 50, 'listed in that week\'s settlement');
  });

  test('cards v2 Permitting Resubmittal Day: Jobs sent back for more drawings return to Permitting at once, progress restored plus more', function () {
    // Issues v2 (spec 5.2): a Ready card, used by the next send-back from any milestone.
    const s = perIssueGame([['permit-resubmittalDay', 'B']]), issue = toIssue(s), job = E.jobById(s, issue.jobId), p = job.cur.progress;
    eq(s.readyCards.map(function (c) { return c.familyId; }).join(), 'permit-resubmittalDay', 'held as Ready');
    assert(p > 0.5, 'some Permitting progress first: ' + p);
    lost(s, issue);
    eq(job.stage, 'permit', 'back in Permitting at once'); eq(job.sentBack, 1, 'still marked sent back');
    near(job.cur.progress, p + 0.2 * job.cur.work, 'progress restored + 20% (B)', 1e-9);
    eq(s.readyCards.length, 0, 'the card is used');
    assert(job.notes.some(function (n) { return /Resubmittal Day returned it at once/.test(n); }), 'a Job note');
    // From Construction (Missing power supply, Safe: back to Permitting): its parked housings, each 10% (C) further on.
    const c = ceGame([pj('A', 4, { work: { permit: 0.2, construction: [4, 4] }, housings: 2 })], { slots: { construction: 3 }, issues: { at: 0.2, templates: ['cons-missing-power'] } }, [['permit-resubmittalDay', 'C']]);
    const ci = toIssue(c), cj = E.jobById(c, ci.jobId), before = cj.h.map(function (h) { return h.progress; });
    E.resolveIssue(c, 0, T0);
    eq(cj.stage, 'construction', 'back in Construction at once'); eq(cj.backFrom, 'construction'); eq(cj.redo, undefined, 'no redo waits for it');
    eq(cj.h.map(function (h, i) { return Math.round((h.progress - before[i]) * 100) / 100; }).join(), '0.4,0.4', 'each housing 10% of its work further on');
    eq(c.readyCards.length, 0, 'used');
    // The bore that wasn't (Safe): its +4 workdays a housing "when it returns" land at once on every unfinished housing.
    const b = ceGame([pj('A', 4, { work: { permit: 0.2, construction: [4, 4] }, housings: 2 })], { slots: { construction: 3 }, issues: { at: 0.2, templates: ['cons-phantom-bore'] } }, [['permit-resubmittalDay', 'C']]);
    const bi = toIssue(b), bj = E.jobById(b, bi.jobId);
    E.resolveIssue(b, 0, T0);
    eq(bj.stage, 'construction'); eq(bj.h.map(function (h) { return h.work; }).join(), '8,8', '+4 workdays on each housing');
    eq(JSON.stringify(bj.extraOnce || {}), '{}', 'nothing left waiting');
    // Knows a Guy turns the send-back into workdays: Resubmittal Day stays Ready.
    const g = perIssueGame([['permit-resubmittalDay', 'B'], ['permit-knowsGuy', 'B']]), gi = toIssue(g);
    lost(g, gi);
    eq(E.jobById(g, gi.jobId).stage, 'permit'); eq(g.readyCards.length, 1, 'no send-back: still Ready');
  });

  test('cards v2 Permitting Blanket Week and Walk-In Window: less work for a Job starting with its hub there / for a single-housing Job', function () {
    const s = ceGame([pj('A', 10, { hub: 'North' }), pj('B', 10, { hub: 'North', work: { design: 0.05 } }), pj('C', 10, { hub: 'South', work: { design: 0.05 } })], {}, [['permit-blanket', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    near(E.jobById(s, 'A').cur.work, 10, 'A started alone: no cut', 1e-9);
    near(E.jobById(s, 'B').cur.work, 7, 'B started with A there: 30% less (B)', 1e-9);
    near(E.jobById(s, 'C').cur.work, 10, 'C: no Job from its hub', 1e-9);
    const t = ceGame([pj('S1', 10), pj('M', 10, { housings: 2 })], {}, [['permit-walkIn', 'B']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.1 * D(t));
    near(E.jobById(t, 'S1').cur.work, 5.5, 'single: 45% less (B)', 1e-9); near(E.jobById(t, 'M').cur.work, 10, 'multi: none', 1e-9);
  });

  test('cards v2 Permitting Holiday Week: no Permitting work for a week, then faster the week after; held out of drafts both weeks (rule 5)', function () {
    const s = ceGame([pj('A', 40)], {});
    s.config.maxPermanentPerks = 0;
    runWeek(s, T0); E.endWeek(s);
    s.draft.offered = [{ familyId: 'permit-holiday', rarity: 'B' }]; eq(E.pickCard(s, 0).ok, true);
    eq(s.nextWeekCards[0].weeks, 2, 'two weeks');
    E.startWeek(s, T0);
    const a = E.jobById(s, 'A'), p = a.cur.progress;
    E.syncClock(s, T0 + 0.5 * D(s));
    eq(a.cur.progress, p, 'week 2: no Permitting work'); eq(E.speedBonus(s, a, 'permit'), 0);
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    assert(E.heldFamilies(s).indexOf('permit-holiday') >= 0, 'held out of the draft in its second week');
    assert(s.draft.offered.every(function (c) { return c.familyId !== 'permit-holiday'; }));
    s.draft.offered = [{ familyId: 'ce-kickoff', rarity: 'C' }]; E.pickCard(s, 0);
    E.startWeek(s, T0);
    eq(E.speedBonus(s, a, 'permit'), 140, 'week 3: +140% (B)');
    eq(E.cardEffects(s, 'stop', 'noWork', 'permit').length, 0, 'working again');
  });

  test('cards v2 Permitting TCP Pre-Approved (Ready): the next Traffic control plan rejected costs nothing and pays', function () {
    const s = perIssueGame([['permit-tcp', 'B']], 'permit-traffic-plan'), issue = toIssue(s);
    issue.options.forEach(function (o) { eq(o.kind === 'risky' ? o.success.effects.length + o.failure.effects.length : o.effects.length, 0, o.kind + ' costs nothing'); });
    lost(s, issue);
    eq(s.readyCards.length, 0, 'used'); eq(s.tempMods.length, 0, 'no slot taken');
    E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    eq(wkLine(s, 'permit-tcp').amount, 35, 'pays 35 (B)');
    const t = perIssueGame([['permit-tcp', 'B']]); toIssue(t); E.resolveIssue(t, 0, T0);
    eq(t.readyCards.length, 1, 'City requests more drawings: still ready');
  });

  test('cards v2 Permitting Lucky Stamp (Ready): the next lost Risky choice that would send a Job back adds workdays instead', function () {
    const s = perIssueGame([['permit-luckyStamp', 'A']]), issue = toIssue(s), job = E.jobById(s, issue.jobId), work = job.cur.work;
    eq(JSON.stringify(issue.options[riskyAt(issue)].failure.effects), JSON.stringify([{ type: 'delay', days: 0.5 }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }]), '0.5 workday instead (A); its other effects stay');
    lost(s, issue);
    eq(job.stage, 'permit', 'not sent back'); near(job.cur.work, work + 0.5, '+0.5 workday', 1e-9); eq(s.readyCards.length, 0, 'used');
    const t = perIssueGame([['permit-luckyStamp', 'A']]), i2 = toIssue(t);
    E.resolveIssue(t, i2.options.findIndex(function (o) { return o.kind === 'safe'; }), T0);
    eq(t.readyCards.length, 1, 'a Safe choice: still ready');
    const u = perIssueGame([['permit-luckyStamp', 'A'], ['permit-knowsGuy', 'C']]), i3 = toIssue(u);
    lost(u, i3);
    eq(u.readyCards.length, 1, 'Knows a Guy already keeps the Job: Lucky Stamp stays ready');
  });

  // ---------- cards v2, step 5a: fixes from the Step 4 review ----------
  test('step 5a fix 1: an issue line says what will really happen and names every card that changes it, the result too', function () {
    const line = function (o, k) { return (k ? o[k] : o).consequences.join(' '); };
    // Knows a Guy (B): the user's case. Without it, the old send-back line and no card.
    const plain = toIssue(perIssueGame([])), pr = plain.options[riskyAt(plain)];
    eq(pr.failure.label, 'City rejects; revise the Design and resubmit'); assert(line(pr, 'failure').indexOf(' · ') < 0, 'no card named');
    const s = perIssueGame([['permit-knowsGuy', 'B']]), issue = toIssue(s), r = issue.options[riskyAt(issue)];
    eq(r.failure.label, 'City rejects', 'no send-back wording');
    eq(line(r, 'failure'), '+1 workday of Permitting work. +2.5 workdays of Construction work later (per housing) · Knows a Guy');
    assert(r.consequences[1].indexOf('% City rejects: +1 workday of Permitting work. +2.5 workdays of Construction work later (per housing) · Knows a Guy') > 0, r.consequences[1]);
    eq(line(issue.options[0]).indexOf(' · '), -1, 'Safe: not changed by the card, no name');
    lost(s, issue);
    eq(s.lastIssueResult.outcome.label, 'City rejects'); eq(s.lastIssueResult.outcome.consequences.join(' '), '+1 workday of Permitting work. +2.5 workdays of Construction work later (per housing) · Knows a Guy', 'the result says so too');
    // Lucky Stamp (Ready, B 0.8): only the line it changes.
    const l = perIssueGame([['permit-luckyStamp', 'B']]), li = toIssue(l), lr = li.options[riskyAt(li)];
    eq(lr.failure.label, 'City rejects'); eq(line(lr, 'failure'), '+0.8 workdays of Permitting work. +2.5 workdays of Construction work later (per housing) · Lucky Stamp');
    assert(line(lr, 'success').indexOf('Lucky Stamp') < 0, 'not on the win');
    lost(l, li); eq(l.lastIssueResult.outcome.consequences.join(' '), '+0.8 workdays of Permitting work. +2.5 workdays of Construction work later (per housing) · Lucky Stamp');
    // Traffic Control Templates (B) and TCP Pre-Approved (Ready, B) on Traffic control plan rejected; Paper Trail (B) on Safe.
    const t = toIssue(perIssueGame([['permit-trafficTemplates', 'B'], ['permit-paperTrail', 'B']], 'permit-traffic-plan')), tr = t.options[riskyAt(t)];
    eq(line(tr, 'failure'), '+1.2 workdays of Permitting work. +0.9 workdays of Construction work later (per housing). Passings 100 -> 97 (-3%) · Traffic Control Templates');
    assert(/^\+1\.5 workdays of Permitting work\. -1 Construction slot for 1\.5 workdays\. .* Pays 55 bonus passings · Paper Trail$/.test(line(t.options[0])), line(t.options[0]));
    const f = toIssue(perIssueGame([['permit-tcp', 'B']], 'permit-traffic-plan'));
    eq(line(f.options[0]), 'No delay. Pays 35 bonus passings · TCP Pre-Approved');
    eq(line(f.options[riskyAt(f)], 'failure'), 'No delay. Pays 35 bonus passings · TCP Pre-Approved');
    // Easement Signed (Ready) on Right-of-way conflict.
    const de = toIssue(ceGame([jd({ id: 'A', work: { ce: 0.01, design: 4 } })], { issues: { at: 0.2, templates: ['design-row-conflict'] } }, [['design-easement', 'C']]));
    eq(line(de.options[0]), 'No delay. Pays 20 bonus passings · Easement Signed');
    // The Risky-odds cards: Second Opinion (C +5%) on the win line; Rubber Stamp (Ready) wins for sure and pays; Near-Miss
    // Reporting pays on a loss.
    const so = toIssue(ceIssueGame([['ce-secondOpinion', 'C'], ['ce-nearMiss', 'C']])), sr = so.options[riskyAt(so)];
    eq(sr.chance, 0.5, '45% + 5%'); assert(/ · Second Opinion$/.test(line(sr, 'success')), line(sr, 'success'));
    assert(/Pays 20 bonus passings · Near-Miss Reporting$/.test(line(sr, 'failure')), line(sr, 'failure'));
    const rs = toIssue(ceIssueGame([['ce-rubberStamp', 'C']])), rr = rs.options[riskyAt(rs)];
    eq(rr.chance, 1); assert(/Pays 20 bonus passings · Rubber Stamp$/.test(line(rr, 'success')), line(rr, 'success'));
    assert(rr.consequences[0].indexOf('100% ') === 0, 'the option line shows the sure win: ' + rr.consequences[0]);
    // Second Chance (Ready, C +5%): a loss is rolled again first.
    const sc = toIssue(ceGame([jd({ id: 'A', work: { ce: 0.01, design: 4 } })], { issues: { at: 0.2, templates: ['design-reviewer-out'] } }, [['design-secondChance', 'C']]));
    assert(/^Rolled again first at 50% to win; if that loses too: .* · Second Chance$/.test(line(sc.options[riskyAt(sc)], 'failure')), line(sc.options[riskyAt(sc)], 'failure'));
    // A cost card: Locate Shield (B, 40% less issue work) on Locate miss.
    const ls = toIssue(ceGame([jd({ id: 'A', work: { construction: 6 } })], { issues: { at: 0.3, templates: ['cons-locate-miss'] } }, [['construction-reworkShield', 'B']]));
    eq(line(ls.options[0]), '+2.1 workdays of Construction work on every unfinished housing · Locate Shield');
  });

  test('step 5a fix 2: cards whose effect switches on and off say when it is in effect (ON, or a downside\'s tag and note)', function () {
    const st = function (s, id) { const c = s.equipped.concat(s.activeWeekCards).find(function (x) { return x.familyId === id; }); const v = E.cardStatus(s, c); return v ? v.kind + ' ' + v.tag : 'none'; };
    const s = ceGame([pj('A', 40), pj('B', 40), pj('C', 40)], { slots: { permit: 1 } }, [['permit-donuts', 'C'], ['permit-calendar', 'C'], ['construction-speed', 'B'], ['ce-tribal', 'C']]);
    eq(st(s, 'permit-donuts'), 'none', 'before the week runs: no tag');
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(st(s, 'permit-donuts'), 'on ON', 'Monday'); eq(st(s, 'permit-calendar'), 'none', 'Week 1 of 4');
    eq(st(s, 'construction-speed'), 'none', 'an always-on card: no tag'); eq(st(s, 'ce-tribal'), 'none', 'a stack of 0');
    s.cardStacks = { 'ce-tribal': { n: 2 } }; eq(st(s, 'ce-tribal'), 'on ON', 'its bonus above 0');
    E.syncClock(s, T0 + 2.5 * D(s)); eq(st(s, 'permit-donuts'), 'none', 'Wednesday');
    s.week = 4; eq(st(s, 'permit-calendar'), 'on ON', 'the last week of the month');
    // Fax Machine on a Week 4 Monday: JAMMED, and a general note.
    const f = ceGame([pj('A', 20)], {}, [['permit-fax', 'B'], ['ce-peakSeason', 'C']]);
    f.week = 4; f.schedule[4] = f.schedule[1];
    E.startWeek(f, T0); E.syncClock(f, T0 + 0.5 * D(f));
    eq(st(f, 'permit-fax'), 'warn JAMMED');
    eq(E.cardWarnings(f).join(), 'Fax Machine: Permitting jammed today');
    eq(PM.sheet.notes({ cards: E.cardWarnings(f) })[0].text, 'FAX MACHINE: PERMITTING JAMMED TODAY.', 'the general note');
    eq(st(f, 'ce-peakSeason'), 'none', 'Peak Season Forecast: an empty CE queue');
    E.syncClock(f, T0 + 1.5 * D(f)); eq(st(f, 'permit-fax'), 'none', 'Tuesday'); eq(E.cardWarnings(f).length, 0);
    // Peak Season Forecast while a Job waits; Plan B Route after a loss (rest of the week).
    const q = ceGame([jd({ id: 'A', work: { ce: 5 } }), jd({ id: 'B', work: { ce: 5 } })], { slots: { ce: 1 } }, [['ce-peakSeason', 'C']]);
    E.startWeek(q, T0); E.syncClock(q, T0 + 0.1 * D(q)); eq(st(q, 'ce-peakSeason'), 'on ON', 'a Job waits in the CE queue');
    const p = ceGame([jd({ id: 'A', work: { ce: 0.01, design: 6 } })], { issues: { at: 0.2, templates: ['design-reviewer-out'] } }, [['design-planB', 'C']]), pi = toIssue(p);
    eq(st(p, 'design-planB'), 'none'); lost(p, pi); eq(st(p, 'design-planB'), 'on ON', 'after a lost Risky choice');
    // Holiday Week: HOLIDAY its first week, ON its fast week.
    const h = ceGame([pj('A', 40)], {}); h.config.maxPermanentPerks = 0;
    runWeek(h, T0); E.endWeek(h); h.draft.offered = [{ familyId: 'permit-holiday', rarity: 'C' }]; E.pickCard(h, 0); E.startWeek(h, T0); E.syncClock(h, T0 + 0.1 * D(h));
    eq(st(h, 'permit-holiday'), 'warn HOLIDAY'); eq(E.cardWarnings(h).join(), 'Holiday Week: Permitting off this week');
    E.syncClock(h, T0 + W(h)); E.endWeek(h); h.draft.offered = [{ familyId: 'ce-kickoff', rarity: 'C' }]; E.pickCard(h, 0); E.startWeek(h, T0); E.syncClock(h, T0 + 0.1 * D(h));
    eq(st(h, 'permit-holiday'), 'on ON', 'the fast week'); eq(st(h, 'ce-kickoff'), 'on ON', 'a Monday kickoff week card, Monday');
    E.syncClock(h, T0 + 2.5 * D(h)); eq(st(h, 'ce-kickoff'), 'none', 'Wednesday');
  });

  // ---------- cards v2, step 5: Construction's 26 new cards (ArtBoards/cards-v2.md section 9) ----------
  // A Job that reaches Construction at once (no permit; CE and Design take 0.01 workday each). work: per housing (a number
  // for every housing, or one each).
  function cj(id, work, more) {
    more = more || {};
    return jd(Object.assign({}, more, { id: id, work: Object.assign({ ce: 0.01, design: 0.01, construction: work }, more.work) }));
  }
  function conIssueGame(cards, tpl, jobs, opts) {
    return ceGame(jobs || [cj('A', 6), cj('B', 6)], Object.assign({ issues: { at: 0.3, templates: [tpl || 'cons-locate-miss'] } }, opts), cards);
  }
  const conStat = function (s, id) { const c = s.equipped.concat(s.activeWeekCards).find(function (x) { return x.familyId === id; }); const v = E.cardStatus(s, c); return v ? v.kind + ' ' + v.tag : 'none'; };
  const NEW_CONS = { 'construction-whistle': '25,45,70,100', 'construction-hydroVac': '50,65,80,100', 'construction-boring': '10,20,30,40',
    'construction-aerial': '20,35,60,80', 'construction-morale': '1,1.5,2.5,3', 'construction-spareVan': '1,2,3,4', 'construction-summer': '20,35,60,80',
    'construction-flagger': '10,20,30,40', 'construction-subcontractor': '1,2,3,4', 'construction-bonusDrops': '1,2,3,4', 'construction-huddle': '20,35,60,80',
    'construction-stockpile': '10,20,30,40', 'construction-lowball': '25,45,70,100', 'construction-safety': '30,55,85,120', 'construction-crewSwap': '0.25,0.5,0.75,1',
    'construction-restoration': '5,10,15,20', 'construction-doubleShift': '50,75,115,150', 'construction-pizza': '2,2.5,3,4', 'construction-mutualAid': '2,3,4,5',
    'construction-paintMarks': '10,20,30,40', 'construction-rain': '100,140,195,250', 'construction-crewPay': '10,20,30,40', 'construction-punchList': '60,45,30,15',
    'construction-equipment': '30,45,70,90', 'construction-inspector': '10,20,30,40', 'construction-standby': '20,35,60,80' };

  test('cards v2 Construction: the 26 new cards with their tier values (rule 1), kinds, stars, Opening and Ready flags and words', function () {
    const ids = Object.keys(NEW_CONS), s = E.createGame(PM.config, { seed: 1 });
    eq(ids.length, 26);
    ids.forEach(function (id) {
      const d = E.cardDef(s, id);
      assert(d, id + ' exists'); eq(d.stage, 'construction', id);
      eq(['C', 'B', 'A', 'S'].map(function (r) { return d.tiers[r]; }).join(), NEW_CONS[id], id + ' tiers');
      ['C', 'S'].forEach(function (r) { const t = E.describeCard(s, { familyId: id, rarity: r }); assert(!/[{}]/.test(t.effect + t.trigger), id + ' words filled: ' + t.effect); });
    });
    const kinds = function (k) { return ids.filter(function (id) { return E.cardDef(s, id).kind === k; }).length; };
    eq(kinds('year'), 16, '16 year perks (cards 8-23)'); eq(kinds('week'), 10, '10 week cards (26-35)');
    const flag = function (f) { return PM.config.cardDefs.filter(function (d) { return d[f] && d.stage === 'construction'; }).map(function (d) { return d.id; }).sort().join(); };
    eq(flag('star'), 'construction-bonusDrops,construction-crewSwap,construction-hydroVac,construction-punchList,construction-subcontractor', 'five stars (Mutual Aid none)');
    eq(flag('opening'), 'construction-boring,construction-hubStreak,construction-queueAging,construction-reworkShield,construction-smallLane,construction-speed,construction-whistle', 'seven Opening cards');
    eq(flag('ready'), 'construction-standby', 'Crew on Standby is Ready (rule 14)');
    eq(E.describeCard(s, { familyId: 'construction-summer', rarity: 'S' }).effect, 'Construction works 80% faster June to August, but 10% slower in December and January.');
    eq(E.describeCard(s, { familyId: 'construction-subcontractor', rarity: 'A' }).effect, '+3 Construction slots, but a Job that starts in one needs 10% more Construction work.');
    // A threshold falls with a boost (rule 12), to its step of 5, never below one step; a downside never grows.
    const g = endsGame({ 'construction-ribbon-cutting': 3 }); // week cards +20%
    eq(E.cardValue(g, { familyId: 'construction-punchList', rarity: 'C' }), 50, 'Punch-List Day 60% / 1.2 = 50%');
    eq(E.cardValue(g, { familyId: 'construction-punchList', rarity: 'S' }), 15, '15% / 1.2 = 12.5: 15 (a step)');
    eq(E.cardValue(g, { familyId: 'construction-rain', rarity: 'C' }), 120, 'Rain Delay: the speed grows (100 x 1.2)');
    eq(E.describeCard(g, { familyId: 'construction-rain', rarity: 'C' }).effect.indexOf('Monday and Tuesday') > 0, true, 'the stop stays two days');
  });

  test('cards v2 Construction Foreman\'s Whistle and Pizza Lunch: Follow Ups worth more, counted more (automatic ones too)', function () {
    const s = ceGame([cj('A', 5)], {}, [['construction-whistle', 'B'], ['construction-pizza', 'B']]);
    E.startWeek(s, T0);
    near(E.clickMult(s, 'construction'), 1.45 * 2.5, '+45% (B), then x2.5 (B)', 1e-9); eq(E.clickMult(s, 'design'), 1);
  });

  test('cards v2 Construction Hydro-Vac Truck, Paint Marks Week and Traffic Flagger: Locate miss / Construction issues called off (rule 13)', function () {
    const s = conIssueGame([['construction-hydroVac', 'S']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s));
    eq(s.issue, null, 'Hydro-Vac S (100%): no Locate miss'); eq(s.phase, 'friday');
    const o = conIssueGame([['construction-hydroVac', 'S']], 'cons-crew-no-show');
    E.startWeek(o, T0); E.syncClock(o, T0 + W(o)); assert(o.issue && o.issue.templateId === 'cons-crew-no-show', 'another issue still comes');
    const p = conIssueGame([['construction-paintMarks', 'B']]);
    E.startWeek(p, T0); E.syncClock(p, T0 + 0.1 * D(p));
    eq(E.speedBonus(p, E.jobById(p, 'A'), 'construction'), 20, 'Paint Marks: +20% (B)');
    E.syncClock(p, T0 + W(p)); eq(p.issue, null, 'and no Locate miss');
    // Traffic Flagger S: about 40% of planned Construction issues called off.
    const f = conIssueGame([['construction-flagger', 'S']]);
    E.startWeek(f, T0);
    let off = 0;
    for (let i = 0; i < 400; i++) if (E.planIssue(f, 1, 2).atMs === null) off++;
    assert(off > 120 && off < 200, 'about 40% called off: ' + off + ' / 400');
  });

  test('cards v2 Construction Boring Machine, Equipment Rental and Aerial Strand Crew: faster for multi-housing Jobs, 3+ housings, a first housing', function () {
    const s = ceGame([cj('M2', 5, { housings: 2 }), cj('M3', 5, { housings: 3 }), cj('S1', 5)], { slots: { construction: 6 } },
      [['construction-boring', 'B'], ['construction-equipment', 'B'], ['construction-aerial', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    const j = function (id) { return E.jobById(s, id); };
    eq(E.speedBonus(s, j('M2'), 'construction'), 20, '2 housings: Boring +20%'); eq(E.speedBonus(s, j('M3'), 'construction'), 65, '3 housings: +20% and Equipment +45%');
    eq(E.speedBonus(s, j('S1'), 'construction'), 0, 'single: none');
    eq(E.speedBonus(s, j('M2'), 'construction', j('M2').h[0]), 55, 'first housing: Aerial +35% too'); eq(E.speedBonus(s, j('M2'), 'construction', j('M2').h[1]), 20, 'second: no');
  });

  test('cards v2 Construction Crew Morale: each housing built this week adds speed, up to 15%; its face counts; a new week starts over', function () {
    const s = ceGame([cj('A', 0.2, { housings: 3 }), cj('L', 40)], {}, [['construction-morale', 'B']]);
    const card = s.equipped[0];
    E.startWeek(s, T0); E.syncClock(s, T0 + 2 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'L'), 'construction'), 4.5, '3 housings x 1.5% (B)');
    eq(E.cardCounter(s, card), '+4.5% (3 housings this week)'); eq(conStat(s, 'construction-morale'), 'on ON');
    s.cardStacks['construction-morale'].n = 20; eq(E.speedBonus(s, E.jobById(s, 'L'), 'construction'), 15, 'capped at 15%');
    E.syncClock(s, T0 + W(s)); E.endWeek(s); pickAny(s); E.startWeek(s, T0);
    eq(E.speedBonus(s, E.jobById(s, 'L'), 'construction'), 0, 'next week: 0'); eq(E.cardCounter(s, card), '+0% (0 housings this week)');
  });

  test('cards v2 Construction Spare Parts Van: each Construction issue adds a slot for workdays', function () {
    const s = conIssueGame([['construction-spareVan', 'B']]), issue = toIssue(s);
    assert(issue, 'the issue');
    eq(E.stageSlots(s, 'construction'), 4, '3 + 1'); eq(conStat(s, 'construction-spareVan'), 'on ON');
    E.resolveIssue(s, 0, T0);
    E.syncClock(s, T0 + 2.1 * D(s)); eq(E.stageSlots(s, 'construction'), 3, 'gone after 2 workdays (B)'); eq(conStat(s, 'construction-spareVan'), 'none');
     // 17.0 step 6: the slot lasts its full workdays, into next week: an issue at 4.5 workdays with S (4) ends at 3.5 next week.
    const t = conIssueGame([['construction-spareVan', 'S']], null, null, { issues: { at: 0.9, templates: ['cons-locate-miss'] } });
    toIssue(t); E.resolveIssue(t, 0, T0);
    E.syncClock(t, T0 + W(t)); eq(t.phase, 'friday'); eq(E.endWeek(t).ok, true);
    if (t.phase === 'draft') { t.draft.offered = [PLAIN_PICK[0]]; pickAny(t); }
    t.config.issues.chance = 0; t.nextIssuePlan = null;
    E.startWeek(t, T0); E.syncClock(t, T0 + 3.4 * D(t));
    eq(E.stageSlots(t, 'construction'), 4, 'still +1 at 3.4 workdays next week'); eq(conStat(t, 'construction-spareVan'), 'on ON');
    E.syncClock(t, T0 + 3.6 * D(t)); eq(E.stageSlots(t, 'construction'), 3, 'gone at 3.5');
    eq(E.describeCard(t, { familyId: 'construction-spareVan', rarity: 'B' }).effect, 'Each Construction issue gives +1 Construction slot for 2 full workdays, carried into next week if the week ends first.');
  });

  test('cards v2 Construction Summer Season: faster June to August, a flat 10% slower in December and January (rule 12), its tags', function () {
    const s = ceGame([cj('A', 40)], {}, [['construction-summer', 'B']]), a = function () { return E.jobById(s, 'A'); };
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, a(), 'construction'), -10, 'January: 10% slower'); eq(conStat(s, 'construction-summer'), 'warn SLOW');
    eq(E.cardWarnings(s).join(), 'Summer Season: Construction slow season, 10% slower');
    s.week = 9; eq(E.speedBonus(s, a(), 'construction'), 0, 'March: none'); eq(conStat(s, 'construction-summer'), 'none');
    s.week = 21; eq(E.speedBonus(s, a(), 'construction'), 35, 'June: +35% (B)'); eq(conStat(s, 'construction-summer'), 'on ON');
    s.week = 32; eq(E.speedBonus(s, a(), 'construction'), 35, 'August'); s.week = 33; eq(E.speedBonus(s, a(), 'construction'), 0, 'September');
    s.week = 45; eq(E.speedBonus(s, a(), 'construction'), -10, 'December');
    const g = endsGame({ 'construction-ribbon-cutting': 3 }); g.equipped.push({ familyId: 'construction-summer', rarity: 'S' });
    eq(E.cardEffects(g, 'speed', 'speedPct', 'construction', null).filter(function (x) { return x.value < 0; })[0].value, -10, 'the slowdown never grows');
  });

  test('cards v2 Construction Subcontractor (rule 16): +slots; a Job that starts in one needs a flat 10% more work', function () {
    const s = ceGame(['A', 'B', 'C', 'D', 'E'].map(function (id) { return cj(id, 2); }), {}, [['construction-subcontractor', 'B']]);
    eq(E.stageSlots(s, 'construction'), 5, '3 + 2 (B)');
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    const works = ['A', 'B', 'C', 'D', 'E'].map(function (id) { return E.jobById(s, id).h[0].work; });
    eq(works.map(function (w) { return Math.round(w * 100) / 100; }).join(), '2,2,2,2.2,2.2', 'the two Jobs started in its slots');
    assert(E.jobById(s, 'E').notes.some(function (n) { return /Subcontractor slot, \+10% work/.test(n); }));
  });

  test('cards v2 Construction Bonus Drops and Crew Bonus Pay: each housing built adds raw passings to its Job / pays', function () {
    const s = ceGame([cj('A', 0.2, { housings: 3, passings: 100 })], {}, [['construction-bonusDrops', 'B'], ['construction-crewPay', 'B']]);
    runWeek(s, T0);
    const a = E.jobById(s, 'A');
    eq(a.stage, 'cleared'); eq(a.extraRaw, 6, '3 housings x 2% (B) of 100 passings');
    E.endWeek(s);
    const l = wkLine(s, 'construction-crewPay'); eq(l && l.amount, 60, '3 x 20 (B), one line'); eq(l.reason, 'Housings built');
  });

  test('cards v2 Construction Daily Huddle and Mutual Aid: faster on Mondays; more slots on Monday and Tuesday', function () {
    const s = ceGame([cj('A', 40)], {}, [['construction-huddle', 'B'], ['construction-mutualAid', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'construction'), 35, 'Monday +35% (B)'); eq(E.stageSlots(s, 'construction'), 6, '3 + 3 (B)');
    eq(conStat(s, 'construction-huddle'), 'on ON'); eq(conStat(s, 'construction-mutualAid'), 'on ON');
    E.syncClock(s, T0 + 1.5 * D(s)); eq(E.speedBonus(s, E.jobById(s, 'A'), 'construction'), 0, 'Tuesday'); eq(E.stageSlots(s, 'construction'), 6);
    eq(conStat(s, 'construction-huddle'), 'none');
    E.syncClock(s, T0 + 2.5 * D(s)); eq(E.stageSlots(s, 'construction'), 3, 'Wednesday'); eq(conStat(s, 'construction-mutualAid'), 'none');
  });

  test('cards v2 Construction Material Stockpile: a Job arriving in Construction starts its first housing part done', function () {
    const s = ceGame([cj('A', 10, { housings: 2 }), jd({ id: 'P', permit: true, work: { ce: 0.01, design: 0.01, permit: 0.05, construction: 10 } })], {}, [['construction-stockpile', 'A']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    const a = E.jobById(s, 'A'), p = E.jobById(s, 'P');
    assert(a.h[0].progress >= 3 && a.h[0].progress < 3.3, 'from Design: 30% (A) ' + a.h[0].progress); assert(a.h[1].progress < 0.3, 'its second housing: no');
    assert(p.h[0].progress >= 3, 'from Permitting too ' + p.h[0].progress);
    assert(a.notes.some(function (n) { return /Material Stockpile first housing 30% done/.test(n); }));
  });

  test('cards v2 Construction Lowball Bid: faster, but Construction issues 50% more likely (rule 13; Build 18: its share x 1.5)', function () {
    const s = conIssueGame([['construction-lowball', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'construction'), 45, '+45% (B)');
    const rate = function (g) { g.config.issues.chance = 0.4; let n = 0; for (let i = 0; i < 1000; i++) if (E.planIssue(g, 1, 2).atMs !== null) n++; return n / 1000; };
    const base = conIssueGame([]); E.startWeek(base, T0);
    const a = rate(base), b = rate(s);
    assert(a > 0.34 && a < 0.46, 'without it about 40%: ' + a); assert(b > 0.54 && b < 0.66, 'with it 40% x 1.5 = 60% (Build 18): ' + b);
  });

  test('cards v2 Construction Safety Bonus: a week with no Construction issue pays; its face says if the week is clean', function () {
    const s = ceGame([cj('A', 2)], {}, [['construction-safety', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.cardCounter(s, s.equipped[0]), 'This week: clean so far');
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    const l = wkLine(s, 'construction-safety'); eq(l && l.amount, 55, '55 (B)'); eq(l.reason, 'Clean week');
    const t = conIssueGame([['construction-safety', 'B']]); toIssue(t);
    eq(E.cardCounter(t, t.equipped[0]), 'This week: an issue, no pay');
    E.resolveIssue(t, 0, T0); E.syncClock(t, T0 + 2 * W(t)); E.endWeek(t);
    eq(wkLine(t, 'construction-safety'), null, 'an issue this week: nothing');
  });

  test('cards v2 Construction Crew Swap: a built housing gives the oldest other active Job workdays of progress', function () {
    const play = function (cards) {
      const s = ceGame([cj('A', 0.3), cj('B', 9)], {}, cards);
      E.startWeek(s, T0); E.syncClock(s, T0 + D(s));
      return E.jobById(s, 'B');
    };
    const with_ = play([['construction-crewSwap', 'B']]), without = play([]);
    near(with_.h[0].progress - without.h[0].progress, 0.5, '+0.5 workday (B)', 1e-6);
    assert(with_.notes.some(function (n) { return /Crew Swap \+0\.5 workdays from A/.test(n); }), with_.notes.join('|'));
  });

  test('cards v2 Construction Restoration Crew and Inspector On Site: less Activation work; front of the Activation queue and faster there', function () {
    const s = ceGame([cj('A', 0.05, { work: { activation: 10 } })], { slots: { activation: 0 } }, [['construction-restoration', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    near(E.jobById(s, 'A').h[0].work, 9, '10% less (B)', 1e-9);
    // Q reaches the Activation queue in week 1; Inspector On Site runs in week 2, when X finishes Construction.
    const t = ceGame([cj('L', 0.01, { work: { activation: 50 } }), cj('Q', 0.02, { work: { activation: 5 } }), cj('X', 6, { work: { activation: 5 } })],
      { slots: { activation: 1 } });
    runWeek(t, T0); E.endWeek(t); t.draft.offered = [{ familyId: 'construction-inspector', rarity: 'B' }]; eq(E.pickCard(t, 0).ok, true);
    E.startWeek(t, T0); E.syncClock(t, T0 + 1.5 * D(t));
    eq(E.jobById(t, 'X').stage, 'activation');
    eq(E.queueOrder(t, 'activation').map(function (j) { return j.id; }).join(), 'X,Q', 'X finished Construction later but goes first');
    eq(E.speedBonus(t, E.jobById(t, 'X'), 'activation'), 20, 'Activation +20% (B) on its Jobs'); eq(E.speedBonus(t, E.jobById(t, 'Q'), 'activation'), 0, 'not on others');
    near(E.jobById(t, 'X').h[0].work, 5, 'no cut', 1e-9);
  });

  test('cards v2 Construction Double Shift: Construction faster, Activation one slot fewer (rule 8)', function () {
    const s = ceGame([cj('A', 9)], {}, [['construction-doubleShift', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'construction'), 75, '+75% (B)'); eq(E.stageSlots(s, 'activation'), 1, 'Activation 2 - 1');
  });

  test('cards v2 Construction Rain Delay: no Construction work Monday and Tuesday (RAIN), then faster (ON)', function () {
    const s = ceGame([cj('A', 40)], {}, [['construction-rain', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 1.5 * D(s));
    const a = E.jobById(s, 'A');
    eq(a.h[0].progress, 0, 'no work Mon-Tue'); eq(E.clickMult(s, 'construction'), 0, 'Follow Ups too');
    eq(conStat(s, 'construction-rain'), 'warn RAIN'); eq(E.cardWarnings(s).join(), 'Rain Delay: Construction rained out today');
    E.syncClock(s, T0 + 2.5 * D(s));
    near(a.h[0].progress, 0.5 * 2.4, 'Wednesday at +140% (B)', 1e-6); eq(conStat(s, 'construction-rain'), 'on ON'); eq(E.cardWarnings(s).length, 0);
  });

  test('cards v2 Construction Punch-List Day: at the week\'s end a Job with one housing left finishes it if that housing is over the share built', function () {
    const s = ceGame([cj('X', [0.1, 100]), cj('Y', [0.1, 100]), cj('Z', [0.1, 100, 100])], {}, [['construction-punchList', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 4.9 * D(s));
    const j = function (id) { return E.jobById(s, id); };
    j('X').h[1].progress = 50; j('Y').h[1].progress = 40; j('Z').h[1].progress = 90; j('Z').h[2].progress = 90;
    E.syncClock(s, T0 + W(s));
    eq(j('X').stage, 'activation', 'X: 50% built > 45% (B): finished'); eq(j('Y').stage, 'construction', 'Y: 40%: not');
    eq(j('Z').stage, 'construction', 'Z: two housings left: not');
    assert(j('X').notes.some(function (n) { return /Punch-List Day finished its last housing/.test(n); }));
  });

  test('cards v2 Construction Crew on Standby (Ready): the next Crew no-show costs nothing and pays, named on its lines', function () {
    const s = conIssueGame([['construction-standby', 'B']], 'cons-crew-no-show'), issue = toIssue(s);
    issue.options.forEach(function (o) { (o.kind === 'risky' ? [o.success, o.failure] : [o]).forEach(function (l) { eq(l.consequences.join(' '), 'No delay. Pays 35 bonus passings · Crew on Standby'); }); });
    E.resolveIssue(s, 0, T0);
    eq(s.readyCards.length, 0, 'used'); E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    eq(wkLine(s, 'construction-standby').amount, 35);
    const t = conIssueGame([['construction-standby', 'B']]); toIssue(t); E.resolveIssue(t, 0, T0);
    eq(t.readyCards.length, 1, 'a Locate miss: still ready');
  });

  // ---------- cards v2, step 6: Activation's 27 new cards (ArtBoards/cards-v2.md section 10) ----------
  // A Job that reaches Activation at once (no permit; CE, Design and Construction take 0.01 workday each). work: per housing.
  function aj(id, work, more) {
    more = more || {};
    return jd(Object.assign({}, more, { id: id, work: Object.assign({ ce: 0.01, design: 0.01, construction: 0.01, activation: work }, more.work) }));
  }
  function actIssueGame(cards, tpl, jobs, opts) {
    return ceGame(jobs || [aj('A', 6), aj('B', 6)], Object.assign({ issues: { at: 0.3, templates: [tpl || 'act-light-levels'] } }, opts), cards);
  }
  const actStat = function (s, id) { const c = s.equipped.concat(s.activeWeekCards).find(function (x) { return x.familyId === id; }); const v = E.cardStatus(s, c); return v ? v.kind + ' ' + v.tag : 'none'; };
  const NEW_ACT = { 'activation-bridgeLine': '25,45,70,100', 'activation-fusionSplicer': '50,65,80,100', 'activation-cutSheet': '10,20,30,40',
    'activation-remoteTurnUp': '0.5,0.75,1,1.25', 'activation-nightOwl': '20,35,60,80', 'activation-lightMeter': '10,20,30,40', 'activation-firstLight': '5,10,15,20',
    'activation-softLaunch': '10,15,20,25', 'activation-waitlist': '2,4,6,8', 'activation-sweep': '5,10,15,20', 'activation-hotCut': '25,45,70,100',
    'activation-doubleBooked': '50,40,30,20', 'activation-cutoverCalendar': '30,55,85,120', 'activation-fiveStar': '5,10,15,20', 'activation-spareOptics': '10,20,30,40',
    'activation-preProvisioned': '10,20,30,40', 'activation-truckRoll': '25,45,70,100', 'activation-allNight': '50,75,115,150', 'activation-holdMusic': '2,2.5,3,4',
    'activation-changeFreeze': '5,10,15,20', 'activation-cleanBill': '20,35,60,80', 'activation-launchWeek': '5,10,15,20', 'activation-bonusTurnUp': '30,55,85,120',
    'activation-massCutover': '85,75,65,55', 'activation-fieldVerification': '10,20,30,40', 'activation-callback': '1.25,1.5,1.75,2', 'activation-quietNight': '1,2,3,4' };
  // Clear every Job through to the week's end and settle it.
  function settle(s, t) { E.syncClock(s, (t || T0) + W(s)); eq(s.phase, 'friday'); eq(E.endWeek(s).ok, true); return s.settlements[s.settlements.length - 1]; }
  const jobRaw = function (st, id) { return st.lines.find(function (l) { return l.jobId === id; }).raw; };

  test('cards v2 Activation: the 27 new cards with their tier values (rule 1), kinds, stars, Opening and Ready flags and words', function () {
    const ids = Object.keys(NEW_ACT), s = E.createGame(PM.config, { seed: 1 });
    eq(ids.length, 27);
    ids.forEach(function (id) {
      const d = E.cardDef(s, id);
      assert(d, id + ' exists'); eq(d.stage, 'activation', id);
      eq(['C', 'B', 'A', 'S'].map(function (r) { return d.tiers[r]; }).join(), NEW_ACT[id], id + ' tiers');
      ['C', 'S'].forEach(function (r) { const t = E.describeCard(s, { familyId: id, rarity: r }); assert(!/[{}]/.test(t.effect + t.trigger), id + ' words filled: ' + t.effect); });
    });
    const kinds = function (k) { return ids.filter(function (id) { return E.cardDef(s, id).kind === k; }).length; };
    eq(kinds('year'), 17, '17 year perks (cards 7-23)'); eq(kinds('week'), 10, '10 week cards (26-35)');
    const flag = function (f) { return PM.config.cardDefs.filter(function (d) { return d[f] && d.stage === 'activation'; }).map(function (d) { return d.id; }).sort().join(); };
    eq(flag('star'), 'activation-firstLight,activation-fiveStar,activation-fusionSplicer,activation-hotCut,activation-launchWeek,activation-massCutover', 'six stars');
    eq(flag('opening'), 'activation-bridgeLine,activation-cutSheet,activation-hubStreak,activation-queueAging,activation-reworkShield,activation-smallLane,activation-speed', 'seven Opening cards');
    eq(flag('ready'), 'activation-cleanBill', 'Clean Bill is Ready (rule 14)');
    eq(E.cardDef(s, 'activation-quietNight').weeks, 2, 'Quiet Night: two weeks (rule 5)');
    // Thresholds and downsides (rule 12): a boost lowers Mass Cutover's and Double-Booked Window's numbers; the flat ones stay.
    const g = endsGame({ 'construction-ribbon-cutting': 3 }); // week cards +20%
    eq(E.cardValue(g, { familyId: 'activation-massCutover', rarity: 'C' }), 70, 'Mass Cutover 85% / 1.2 = 70.8: 70');
    eq(E.cardValue(g, { familyId: 'activation-massCutover', rarity: 'S' }), 45, '55% / 1.2 = 45.8: 45');
    eq(E.describeCard(s, { familyId: 'activation-softLaunch', rarity: 'S' }).effect, 'Jobs clear with 25% of their Activation work still left, but deliver 5% fewer raw passings.');
    eq(E.describeCard(s, { familyId: 'activation-truckRoll', rarity: 'S' }).effect, 'Activation works 100% faster, but clearing Jobs deliver 3% fewer raw passings.');
    eq(E.describeCard(s, { familyId: 'activation-doubleBooked', rarity: 'S' }).effect, '+1 Activation slot, but Activation issues are 20% more likely.');
  });

  test('cards v2 Activation Bridge Line Regular, Hold Music and Remote Turn-Up: Follow Ups worth more and counted more; an auto-clicker', function () {
    const s = ceGame([aj('A', 9)], {}, [['activation-bridgeLine', 'B'], ['activation-holdMusic', 'B'], ['activation-remoteTurnUp', 'A']]);
    E.startWeek(s, T0);
    near(E.clickMult(s, 'activation'), 1.45 * 2.5, '+45% (B), then x2.5 (B)', 1e-9);
    assert(E.autoStages(s).indexOf('activation') >= 0, 'Activation auto-clicks'); eq(E.cardAutoRate(s, 'activation'), 1, 'once a second (A)');
    E.syncClock(s, T0 + D(s)); assert(s.abilities.auto.count.activation > 0, 'its clicks counted on the stopwatch');
  });

  test('cards v2 Activation Fusion Splicer, Light Meter Calibration and Change Freeze: issues called off (rule 13)', function () {
    const s = actIssueGame([['activation-fusionSplicer', 'S']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + W(s)); eq(s.issue, null, 'Fusion Splicer S: no Light levels failing');
    const o = actIssueGame([['activation-fusionSplicer', 'S']], 'act-window-missed', null, { slots: { activation: 3 } });
    E.startWeek(o, T0); E.syncClock(o, T0 + W(o)); assert(o.issue && o.issue.templateId === 'act-window-missed', 'another issue still comes');
    const f = actIssueGame([['activation-lightMeter', 'S']]);
    E.startWeek(f, T0);
    let off = 0;
    for (let i = 0; i < 400; i++) if (E.planIssue(f, 1, 2).atMs === null) off++;
    assert(off > 120 && off < 200, 'Light Meter S: about 40% called off: ' + off + ' / 400');
    const c = actIssueGame([['activation-changeFreeze', 'B']]);
    E.startWeek(c, T0); E.syncClock(c, T0 + 0.5 * D(c));
    eq(E.stageSlots(c, 'activation'), 1, '2 - 1'); eq(E.speedBonus(c, E.jobById(c, 'A'), 'activation'), 10, '+10% (B)');
    E.syncClock(c, T0 + W(c)); eq(c.issue, null, 'no Activation issue this week');
  });

  test('cards v2 Activation Cut Sheet, Sweep & Balance, Night Owl NOC and Cutover Calendar: multi-housing Jobs, later housings, Wed-Thu, after a month close', function () {
    const s = ceGame([aj('M', 9, { housings: 3 }), aj('S', 9)], { slots: { activation: 4 } },
      [['activation-cutSheet', 'B'], ['activation-sweep', 'B'], ['activation-nightOwl', 'B'], ['activation-cutoverCalendar', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    const m = E.jobById(s, 'M'), one = E.jobById(s, 'S');
    eq(E.speedBonus(s, m, 'activation', m.h[0]), 20, 'Cut Sheet +20% (B); first housing'); eq(E.speedBonus(s, m, 'activation', m.h[1]), 30, 'second housing: Sweep & Balance +10% too');
    eq(E.speedBonus(s, one, 'activation', one.h[0]), 0, 'single housing: none; Year 1 Week 1: no month close yet');
    eq(actStat(s, 'activation-nightOwl'), 'none'); eq(actStat(s, 'activation-cutoverCalendar'), 'none');
    E.syncClock(s, T0 + 2.5 * D(s)); eq(E.speedBonus(s, one, 'activation', one.h[0]), 35, 'Wednesday: Night Owl +35% (B)'); eq(actStat(s, 'activation-nightOwl'), 'on ON');
    E.syncClock(s, T0 + 3.5 * D(s)); eq(E.speedBonus(s, one, 'activation', one.h[0]), 35, 'Thursday');
    E.syncClock(s, T0 + 4.5 * D(s)); eq(E.speedBonus(s, one, 'activation', one.h[0]), 0, 'Friday');
    s.week = 5; eq(E.speedBonus(s, one, 'activation', one.h[0]), 55, 'February Week 1: Cutover Calendar +55% (B)'); eq(actStat(s, 'activation-cutoverCalendar'), 'on ON');
    s.week = 6; eq(E.speedBonus(s, one, 'activation', one.h[0]), 0, 'Week 2');
  });

  test('cards v2 Activation Hot Cut: a Job that starts without waiting in the queue works faster; one that waited does not', function () {
    const s = ceGame([aj('A', 9), aj('B', 9)], { slots: { activation: 1 } }, [['activation-hotCut', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    const a = E.jobById(s, 'A'), b = E.jobById(s, 'B');
    eq(E.speedBonus(s, a, 'activation'), 45, 'A walked in: +45% (B)');
    a.h[0].progress = a.h[0].work; E.syncClock(s, T0 + 0.6 * D(s));
    eq(b.stage, 'activation'); assert(b.h[0].active, 'B started after waiting');
    eq(E.speedBonus(s, b, 'activation'), 0, 'B waited: none');
    const plain = ceGame([aj('A', 9)], {});
    E.startWeek(plain, T0); E.syncClock(plain, T0 + 0.5 * D(plain));
    eq(E.jobById(plain, 'A').noWait, undefined, 'no mark without the card (saves stay as they were)');
  });

  test('cards v2 Activation First Light, Launch Week, Truck Roll Avoidance and Soft Launch: raw passings as Jobs clear', function () {
    const s = ceGame([aj('A', 0.2, { passings: 100 }), aj('B', 0.6, { passings: 100 })], {}, [['activation-firstLight', 'B'], ['activation-launchWeek', 'B']]);
    const fl = s.equipped[0];
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s)); eq(E.cardCounter(s, fl), 'This week: ready');
    const st = settle(s);
    eq(jobRaw(st, 'A'), 120, 'the first clear: +10% First Light (B) and +10% Launch Week (B)'); eq(jobRaw(st, 'B'), 110, 'the second: Launch Week only');
    const t = ceGame([aj('A', 0.2, { passings: 200 })], {}, [['activation-truckRoll', 'B']]);
    E.startWeek(t, T0); E.syncClock(t, T0 + 0.05 * D(t)); eq(E.speedBonus(t, E.jobById(t, 'A'), 'activation'), 45, '+45% (B)');
    eq(jobRaw(settle(t), 'A'), 194, 'Truck Roll Avoidance: 3% fewer (flat, rule 12)');
    const u = ceGame([aj('A', 10, { passings: 200 })], {}, [['activation-softLaunch', 'B']]);
    E.startWeek(u, T0); E.syncClock(u, T0 + 0.1 * D(u));
    near(E.jobById(u, 'A').h[0].work, 8.5, 'clears with 15% (B) of the work left', 1e-9);
    assert(E.jobById(u, 'A').notes.some(function (n) { return /Soft Launch, clears with 15% of the work left/.test(n); }));
    E.jobById(u, 'A').h[0].progress = 8.5;
    eq(jobRaw(settle(u), 'A'), 190, '5% fewer raw passings (flat)');
  });

  test('cards v2 Activation Customer Waitlist, Bonus Turn-Up and Five-Star Install: clearing Jobs pay bonus passings', function () {
    const s = ceGame([aj('A', 0.2, { passings: 100 }), aj('B', 0.3, { passings: 300 })], {}, [['activation-waitlist', 'B'], ['activation-bonusTurnUp', 'B']]);
    E.startWeek(s, T0); settle(s);
    eq(wkLine(s, 'activation-waitlist').amount, 16, '4% (B) of 100 and of 300, one line'); eq(wkLine(s, 'activation-bonusTurnUp').amount, 110, '2 x 55 (B)');
    // Five-Star Install S (20%): a chance on the cards stream for each clearing Job to pay its passings.
    const jobs = []; for (let i = 0; i < 40; i++) jobs.push(aj('J' + i, 0.01, { passings: 100 }));
    const f = ceGame(jobs, { slots: { activation: 40, construction: 40, design: 40, ce: 40 } }, [['activation-fiveStar', 'S']]);
    E.startWeek(f, T0); settle(f);
    const l = wkLine(f, 'activation-fiveStar'), n = l ? l.amount / 100 : 0;
    assert(n >= 3 && n <= 15 && n === Math.round(n), 'about 8 of 40 pay their 100 passings: ' + n);
  });

  test('cards v2 Activation Double-Booked Window: +1 slot, but Activation issues more likely (rule 13; lower is better)', function () {
    const s = actIssueGame([['activation-doubleBooked', 'B']]);
    eq(E.stageSlots(s, 'activation'), 3);
    E.startWeek(s, T0);
    const rate = function (g) { g.config.issues.chance = 0.4; let n = 0; for (let i = 0; i < 1000; i++) if (E.planIssue(g, 1, 2).atMs !== null) n++; return n / 1000; };
    const base = actIssueGame([]); E.startWeek(base, T0);
    const a = rate(base), b = rate(s);
    assert(a > 0.34 && a < 0.46, 'without it about 40%: ' + a); assert(b > 0.44 && b < 0.56, 'with it 40% + 60% x 40% x 40% = 49.6%: ' + b);
  });

  test('cards v2 Activation Spare Optics: Light levels failing adds less work to one housing, named on the lines', function () {
    const s = actIssueGame([['activation-spareOptics', 'B']], null, [aj('A', 6, { housings: 3 }), aj('B', 6)]), issue = toIssue(s);
    const safe = issue.options.find(function (o) { return o.kind === 'safe'; }), risky = issue.options.find(function (o) { return o.kind === 'risky'; });
    eq(JSON.stringify(safe.effects.map(function (e) { return [e.type, e.days]; })), JSON.stringify([['delay', 0.4], ['slot', 1]]), 'one housing, 0.5 x 80%; the Construction slot as it is');
    assert(/ · Spare Optics$/.test(safe.consequences.join(' ')), safe.consequences.join(' '));
    eq(risky.failure.effects[0].type, 'delay'); near(risky.failure.effects[0].days, 0.4, '0.5 x 80%', 1e-9);
    eq(risky.success.consequences.join(' ').indexOf('Spare Optics'), -1, 'no work on a win: not named');
  });

  test('cards v2 Activation Pre-Provisioned and Field Verification: Jobs arrive part done; Jobs that start need less work', function () {
    const s = ceGame([aj('A', 10, { housings: 2 })], { slots: { activation: 0 } }, [['activation-preProvisioned', 'B'], ['activation-fieldVerification', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    const a = E.jobById(s, 'A');
    eq(a.stage, 'activation'); eq(a.h.map(function (h) { return h.progress; }).join(), '2,2', 'every housing 20% done (B)');
    s.config.stages.find(function (st) { return st.id === 'activation'; }).slots = 2;
    E.syncClock(s, T0 + 0.3 * D(s));
    near(a.h[0].work, 8, 'starting: 20% (B) less work', 1e-9);
  });

  test('cards v2 Activation All-Night Cutover: faster, Construction one slot fewer (rule 8)', function () {
    const s = ceGame([aj('A', 9)], {}, [['activation-allNight', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.1 * D(s));
    eq(E.speedBonus(s, E.jobById(s, 'A'), 'activation'), 75, '+75% (B)'); eq(E.stageSlots(s, 'construction'), 2, 'Construction 3 - 1');
  });

  test('cards v2 Activation Clean Bill (Ready): the next Activation issue costs nothing and pays, named on its lines', function () {
    const s = actIssueGame([['activation-cleanBill', 'B']], 'act-window-missed', null, { slots: { activation: 3 } }), issue = toIssue(s);
    issue.options.forEach(function (o) { (o.kind === 'risky' ? [o.success, o.failure] : [o]).forEach(function (l) { eq(l.consequences.join(' '), 'No delay. Pays 35 bonus passings · Clean Bill'); }); });
    E.resolveIssue(s, 0, T0);
    eq(s.readyCards.length, 0, 'used'); E.syncClock(s, T0 + 2 * W(s)); E.endWeek(s);
    eq(wkLine(s, 'activation-cleanBill').amount, 35);
    const t = actIssueGame([['activation-cleanBill', 'B']]); toIssue(t); eq(t.issue.free, 'activation-cleanBill', 'Light levels failing too: any Activation issue');
  });

  test('cards v2 Activation Mass Cutover: at the week\'s end every Activation Job over the share done clears', function () {
    const s = ceGame([aj('X', [100, 100]), aj('Y', [100, 100]), aj('Z', 100)], { slots: { activation: 5 } }, [['activation-massCutover', 'B']]);
    E.startWeek(s, T0); E.syncClock(s, T0 + 4.9 * D(s));
    const j = function (id) { return E.jobById(s, id); };
    j('X').h[0].progress = 100; j('X').h[1].progress = 52; j('Y').h[0].progress = 90; j('Y').h[1].progress = 55; j('Z').h[0].progress = 74;
    E.syncClock(s, T0 + W(s));
    eq(j('X').stage, 'cleared', 'X: 76% done > 75% (B): clears'); eq(j('Y').stage, 'activation', 'Y: 72.5%: not'); eq(j('Z').stage, 'activation', 'Z: 74%: not');
    assert(j('X').notes.some(function (n) { return /Mass Cutover finished it at the week's end/.test(n); }));
  });

  test('cards v2 Activation Customer Callback (rule 17): Jobs clearing count more for Fiscal Close cards, clears and payouts', function () {
    const s = ceGame([aj('A', 0.2, { passings: 100 }), aj('B', 0.3, { passings: 200 })], {}, [['activation-callback', 'B']]);
    s.equipped.push({ familyId: 'strong-finish', rarity: null });
    E.startWeek(s, T0);
    const st = settle(s), sf = st.weeklyBonuses.find(function (b) { return b.cardId === 'strong-finish'; });
    eq(sf.applied, true, '2 clears at 1.5 (B) count as 3'); eq(sf.amount, 90, '20% of 300, at 1.5x'); eq(sf.reason, '2 Jobs cleared (counted as 3)');
    const t = E.describeCard(s, s.activeWeekCards.find(function (c) { return c.familyId === 'activation-callback'; }) || { familyId: 'activation-callback', rarity: 'B' });
    eq(t.effect, 'Jobs clearing next week count 1.5\u00D7 for Fiscal Close cards.', 'the face (17.0 step 7)');
    eq(t.trigger, 'A Job clears next week: it counts as 1.5 clears, and its passings 1.5\u00D7 in their payouts.', 'the details explain clears and passings');
  });

  // 17.0 step 7: Quiet Night with its card taken after week 1; returns the game at the start of its second week, with
  // the given Jobs arriving that week (the Jobs A and B were already in Activation, A first).
  function quietGame(rarity, arrivals) {
    const s = ceGame([aj('A', 40), aj('B', 40)], { slots: { activation: 1 } });
    s.config.maxPermanentPerks = 0;
    runWeek(s, T0); E.endWeek(s);
    s.draft.offered = [{ familyId: 'activation-quietNight', rarity: rarity }]; eq(E.pickCard(s, 0).ok, true);
    E.startWeek(s, T0);
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    s.draft.offered = [{ familyId: 'ce-kickoff', rarity: 'C' }]; E.pickCard(s, 0);
    s.schedule[s.week] = [{ atMs: 0.5 * D(s), jobs: arrivals }];
    return s;
  }
  test('cards v2 Activation Quiet Night (two weeks, rule 5): no Activation work (QUIET), then N Jobs clear at once, the oldest there first (ON)', function () {
    const s = ceGame([aj('A', 40), aj('B', 40)], { slots: { activation: 1 } });
    s.config.maxPermanentPerks = 0;
    runWeek(s, T0); E.endWeek(s);
    s.draft.offered = [{ familyId: 'activation-quietNight', rarity: 'B' }]; eq(E.pickCard(s, 0).ok, true);
    eq(s.nextWeekCards[0].weeks, 2, 'two weeks');
    E.startWeek(s, T0);
    const a = E.jobById(s, 'A'), p = a.h[0].progress;
    E.syncClock(s, T0 + 0.5 * D(s));
    eq(a.h[0].progress, p, 'its first week: no Activation work'); eq(E.clickMult(s, 'activation'), 0, 'Follow Ups too');
    eq(actStat(s, 'activation-quietNight'), 'warn QUIET'); eq(E.cardWarnings(s).join(), 'Quiet Night: Activation quiet this week');
    eq(E.describeCard(s, s.activeWeekCards[0]).effect, 'Activation does no work next week, Follow Ups included. The week after, it clears 2 Jobs at once, the oldest there first.');
    // Its second week (A, 3): A and B, already in Activation, clear at its start (no slot needed); one more count is left,
    // so D, the first to arrive, clears as it reaches Activation; E does not.
    const t = quietGame('A', [aj('D', 40), aj('E', 40)]);
    E.startWeek(t, T0);
    const card = t.activeWeekCards.find(function (c) { return c.familyId === 'activation-quietNight'; }), j = function (id) { return E.jobById(t, id).stage; };
    eq(actStat(t, 'activation-quietNight'), 'on ON', 'its second week');
    eq(j('A') + ',' + j('B'), 'cleared,cleared', 'the Jobs already there cleared at the week\'s start');
    eq(E.cardCounter(t, card), '2 of 3 cleared');
    E.syncClock(t, T0 + 0.7 * D(t));
    eq(j('D') + ',' + j('E'), 'cleared,activation', 'then the first to arrive; not the next');
    eq(E.cardCounter(t, card), '3 of 3 cleared');
    assert(E.jobById(t, 'A').notes.some(function (n) { return /Quiet Night cleared it at once/.test(n); }));
    // C (1): only the oldest Job there clears; the one that arrived later stays, and so do new arrivals.
    const u = quietGame('C', [aj('F', 40)]);
    E.jobById(u, 'B').enteredAbs = -1; // B reached Activation first
    E.startWeek(u, T0); E.syncClock(u, T0 + 0.7 * D(u));
    eq(['A', 'B', 'F'].map(function (id) { return E.jobById(u, id).stage; }).join(), 'activation,cleared,activation', 'the oldest there (B) only');
  });



  // ---------- cards v2, step 7: the 8 new Fiscal Close cards (ArtBoards/cards-v2.md section 11, cards 3-10) ----------
  const NEW_FC = ['clean-sweep', 'over-goal', 'big-job-energy', 'hub-hat-trick', 'quarter-close', 'clearing-streak', 'comeback-story', 'audit-proof'];
  // A game holding these Fiscal Close cards (and stage cards [id, rarity]), with Jobs that reach Activation and clear at
  // once (aj), plenty of slots. week: the week it plays; before: earlier weeks of this year as settled
  // [{ n: clears, raw, cards }], their raw added to the month's total when they are in this month.
  function fcGame(fiscal, jobs, opts) {
    opts = opts || {};
    const s = ceGame(jobs, { slots: { ce: 20, design: 20, construction: 20, activation: 20 }, target: opts.target }, opts.cards);
    fiscal.forEach(function (id) { s.equipped.push({ familyId: id, rarity: null }); });
    const wk = opts.week || 1;
    if (wk !== 1) { s.week = wk; s.schedule[wk] = s.schedule[1]; delete s.schedule[1]; }
    const first = wk - ((wk - 1) % 4);
    (opts.before || []).forEach(function (b, i) {
      const w = wk - (opts.before.length - i);
      s.settlements.push({ week: w, lines: new Array(b.n).fill({ jobId: 'x', raw: 0 }), rawPassings: b.raw, cardsInEffect: b.cards || [], weeklyBonuses: [], notApplied: [], bonusPassings: 0 });
      if (w >= first) { s.totals.rawPassings += b.raw; }
    });
    return s;
  }
  const fcJobs = function (n, passings, more) { const out = []; for (let i = 0; i < n; i++) out.push(aj('J' + i, 0.01 * (i + 1), Object.assign({ passings: passings || 100 }, more))); return out; };
  const lastLine = function (s, id) { const st = s.settlements[s.settlements.length - 1]; return st.weeklyBonuses.find(function (b) { return b.cardId === id; }) || null; };
  const counter = function (s, id) { return E.cardCounter(s, s.equipped.find(function (c) { return c.familyId === id; })); };

  test('cards v2 Fiscal Close: the 8 new cards: no tier, a perk slot, their words; Champion boosts their shares (a cap too), never Audit Proof (rule 7)', function () {
    const s = E.createGame(PM.config, { seed: 1 });
    const words = {
      'clean-sweep': 'Bonus passings worth 10% of the month\'s raw passings, in a month where every week had 5+ clears.',
      'over-goal': 'At a month close, bonus passings worth 25% of the amount the month beat its goal by, on top of the month-end payout.',
      'big-job-energy': 'Bonus passings worth 15% of the passings of each Job with 4+ housings that clears.',
      'hub-hat-trick': 'When 3 Jobs from the same hub clear in one week, they pay bonus worth 30% of their passings (once per hub each week).',
      'quarter-close': 'At each quarter close, bonus passings worth 5% of the quarter\'s raw passings, on top of the quarterly budget.',
      'clearing-streak': 'Bonus passings worth 2% of the week\'s passings for each week in a row with 6+ clears, up to 20%.',
      'comeback-story': 'Bonus passings worth 20% of the month\'s raw passings, in a month below 75% of its goal after Week 3 that still beats it.',
      'audit-proof': 'Bonus payouts from your other cards are 25% bigger: year perks, week cards and other Fiscal Close cards.' };
    NEW_FC.forEach(function (id) {
      const d = E.cardDef(s, id);
      assert(d, id); eq(d.kind, 'fiscal', id); eq(d.tiers, null, id + ': no tier'); eq(!!(d.star || d.opening), false, id);
      eq(E.describeCard(s, { familyId: id, rarity: null }).effect, words[id], id); eq(E.describeCard(s, { familyId: id, rarity: null }).rarityName, 'Scoring');
      eq(E.cardSlug(d.name), id, id + ': its ?offer= name is its id');
    });
    const g = endsGame({ 'activation-fiscal-close-champion': 2 });
    eq(E.describeCard(g, { familyId: 'clearing-streak', rarity: null }).effect, 'Bonus passings worth 2.2% of the week\'s passings for each week in a row with 6+ clears, up to 22%.', 'Champion level 2: +10%, its cap too');
    eq(E.describeCard(g, { familyId: 'big-job-energy', rarity: null }).effect, 'Bonus passings worth 16.5% of the passings of each Job with 4+ housings that clears.');
    eq(E.describeCard(g, { familyId: 'audit-proof', rarity: null }).effect, words['audit-proof'], 'Audit Proof is a boost: Champion does not boost it');
    // A perk slot: taken like any perk.
    const p = ceGame([aj('A', 0.2)], {});
    p.equipped = [];
    runWeek(p, T0); E.endWeek(p);
    p.draft.offered = [{ familyId: 'hub-hat-trick', rarity: null }]; eq(E.pickCard(p, 0).ok, true); eq(p.equipped[0].familyId, 'hub-hat-trick', 'into the perk hand');
  });

  test('cards v2 Fiscal Close Clean Sweep: every week of the month with 5+ clears pays 10% of the month\'s raw passings at its close; counter', function () {
    const s = fcGame(['clean-sweep'], fcJobs(5), { week: 4, before: [{ n: 5, raw: 1000 }, { n: 4, raw: 1000, cards: [{ familyId: 'activation-callback', rarity: 'B' }] }, { n: 6, raw: 1000 }] });
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    eq(counter(s, 'clean-sweep'), 'This month: 3 of 4 weeks with 5+ clears', 'Week 2 had 4 clears at 1.5 (Customer Callback): 6');
    const st = settle(s), l = lastLine(s, 'clean-sweep');
    eq(st.rawPassings, 500, 'never raw'); eq(l.close, 'month');
    eq(l.amount, 400, '10% of 1000 + 1000 x 1.5 + 1000 + 500 (Customer Callback weights that week\'s passings)'); eq(l.label, 'Clean Sweep +400');
    eq(l.reason, 'every week had 5+ clears: 10% of the month\'s raw passings');
    const m = fcGame(['clean-sweep'], fcJobs(5), { week: 4, before: [{ n: 5, raw: 1000 }, { n: 4, raw: 1000 }, { n: 6, raw: 1000 }] });
    E.startWeek(m, T0); E.syncClock(m, T0 + 0.5 * D(m));
    eq(counter(m, 'clean-sweep'), 'This month: missed (a week had fewer than 5 clears)');
    settle(m);
    eq(lastLine(m, 'clean-sweep').amount, 0); eq(lastLine(m, 'clean-sweep').reason, '1 week had fewer than 5 clears');
    const w = fcGame(['clean-sweep'], fcJobs(5), { week: 2 });
    settle(w, (E.startWeek(w, T0), T0)); eq(lastLine(w, 'clean-sweep'), null, 'no line before the month close');
  });

  test('cards v2 Fiscal Close Over Goal: at the month close 25% of the amount over the goal, on top of the month-end payout', function () {
    const s = fcGame(['over-goal'], fcJobs(5), { week: 4, target: 3000, before: [{ n: 3, raw: 1000 }, { n: 3, raw: 1000 }, { n: 3, raw: 1000 }] });
    E.startWeek(s, T0); settle(s);
    const l = lastLine(s, 'over-goal');
    eq(l.amount, 125, '3500 beat 3000 by 500: 25%'); eq(l.reason, 'the month beat its goal by 500: 25% of that'); eq(l.close, 'month');
    eq(s.recap.payout, 500, 'the month-end payout is unchanged'); eq(s.recap.bonusPassings, 125 + 500);
    const m = fcGame(['over-goal'], fcJobs(1), { week: 4, target: 3000, before: [{ n: 3, raw: 900 }, { n: 3, raw: 900 }, { n: 3, raw: 900 }] });
    E.startWeek(m, T0); settle(m);
    eq(lastLine(m, 'over-goal').amount, 0); eq(lastLine(m, 'over-goal').reason, 'the month did not beat its goal');
  });

  test('cards v2 Fiscal Close Big Job Energy: each clearing Job with 4+ housings pays 15% of its passings (a Job line)', function () {
    const s = fcGame(['big-job-energy'], [aj('A', 0.01, { housings: 4, passings: 200 }), aj('B', 0.01, { housings: 3, passings: 200 }), aj('C', 0.01, { housings: 6, passings: 300 })]);
    E.startWeek(s, T0);
    const st = settle(s), line = function (id) { return st.lines.find(function (l) { return l.jobId === id; }); };
    eq(line('A').bonus, 30); eq(line('A').bonuses[0].label, 'Big Job Energy +30'); eq(line('A').bonuses[0].kind, 'fiscal');
    eq(line('B').bonus, 0, '3 housings: none'); eq(line('C').bonus, 45);
    eq(st.rawPassings, 700, 'never raw'); eq(E.bonusBySource(st).fiscal, 75, 'counted with the Fiscal Close cards');
    const n = fcGame(['big-job-energy'], [aj('B', 0.01, { housings: 2 })]);
    E.startWeek(n, T0); eq(settle(n).notApplied[0].reason, 'no Job with 4+ housings cleared');
  });

  test('cards v2 Fiscal Close Hub Hat Trick: once a hub each week, its third Job to clear pays 30% of those three Jobs\' passings; counter', function () {
    const jobs = [aj('N1', 0.01, { hub: 'North', passings: 100 }), aj('N2', 0.02, { hub: 'North', passings: 200 }), aj('S1', 0.03, { hub: 'South' }),
      aj('N3', 0.6, { hub: 'North', passings: 300 }), aj('N4', 0.7, { hub: 'North', passings: 400 }), aj('S2', 0.8, { hub: 'South' })];
    const s = fcGame(['hub-hat-trick'], jobs);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.3 * D(s));
    eq(counter(s, 'hub-hat-trick'), 'Best hub this week: 2 of 3 clears');
    const st = settle(s), b = function (id) { return st.lines.find(function (l) { return l.jobId === id; }).bonus; };
    eq([b('N1'), b('N2'), b('N3'), b('N4'), b('S1'), b('S2')].join(), '30,60,90,0,0,0', '30% of 600, on the three lines; not the fourth; South had 2');
    // Customer Callback (B, 1.5): two clears count as three.
    const c = fcGame(['hub-hat-trick'], [aj('N1', 0.01, { hub: 'North', passings: 100 }), aj('N2', 0.02, { hub: 'North', passings: 200 })], { cards: [['activation-callback', 'B']] });
    E.startWeek(c, T0);
    const ct = settle(c);
    eq(ct.lines.reduce(function (a, l) { return a + l.bonus; }, 0), 135, '30% of 300, at 1.5x');
  });

  test('cards v2 Fiscal Close Quarter Close: at each quarter close (and the year\'s end) 5% of the quarter\'s raw passings, on top of the quarterly budget', function () {
    const before = []; for (let i = 0; i < 11; i++) before.push({ n: 3, raw: 1000 });
    const s = fcGame(['quarter-close'], fcJobs(5), { week: 12, before: before });
    E.startWeek(s, T0); settle(s);
    const l = lastLine(s, 'quarter-close');
    eq(l.amount, 575, '5% of 11500'); eq(l.reason, '5% of Q1\'s raw passings'); eq(l.close, 'quarter');
    eq(s.recap.quarter.budget, 345, 'the quarterly budget is still 3%');
    const y = fcGame(['quarter-close'], fcJobs(5), { week: 48, before: before });
    E.startWeek(y, T0); settle(y);
    eq(lastLine(y, 'quarter-close').amount, 575, 'the year\'s end'); eq(lastLine(y, 'quarter-close').close, 'year'); eq(lastLine(y, 'quarter-close').reason, '5% of Q4\'s raw passings');
    const m = fcGame(['quarter-close'], fcJobs(5), { week: 8 });
    E.startWeek(m, T0); settle(m); eq(lastLine(m, 'quarter-close'), null, 'not at an ordinary month close');
  });

  test('cards v2 Fiscal Close Clearing Streak: each week in a row with 6+ clears pays 2% of its passings per week in the streak, up to 20%; counter', function () {
    const s = fcGame(['clearing-streak'], fcJobs(6));
    const week = function (n) {
      if (s.phase === 'recap') eq(E.continueToNextMonth(s).ok, true);
      if (s.phase === 'draft') {
        s.draft.offered = [{ familyId: 'ce-speed', rarity: 'C' }]; // a plain card: no change to the clears
        eq(E.pickCard(s, 0, s.equipped.length >= s.config.maxPermanentPerks ? 'ce-speed' : undefined).ok, true);
        s.schedule[s.week] = s.schedule[1].map(function (b) { return { atMs: b.atMs, jobs: fcJobs(n) }; });
      }
      E.startWeek(s, T0); settle(s); return lastLine(s, 'clearing-streak');
    };
    eq(week(6).amount, 12, 'week 1: 2% of 600');
    eq(counter(s, 'clearing-streak'), 'Streak: 1 week');
    const two = week(6);
    eq(two.amount, 24, 'week 2: 4%'); eq(two.reason, '2 weeks in a row with 6+ clears: 4% of the week\'s passings');
    const three = week(5);
    eq(three.amount, 0); eq(three.reason, 'needs 6+ clears, had 5: the streak of 2 ended'); eq(counter(s, 'clearing-streak'), 'Streak: 0 weeks');
    eq(week(6).amount, 12, 'starts again');
    s.cardStacks['clearing-streak'].n = 14; // 14 weeks in a row so far
    eq(week(6).amount, 120, 'capped at 20%');
  });

  test('cards v2 Fiscal Close Comeback Story: below 75% of the goal after Week 3, then the month beats its goal: 20% of the month\'s raw passings', function () {
    const s = fcGame(['comeback-story'], fcJobs(10), { week: 4, target: 3000, before: [{ n: 3, raw: 700 }, { n: 3, raw: 700 }, { n: 3, raw: 700 }] });
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
    eq(counter(s, 'comeback-story'), 'Behind after Week 3: yes', '2100 is below 75% of 3000');
    settle(s);
    const l = lastLine(s, 'comeback-story');
    eq(l.amount, 620, '20% of 3100'); eq(l.reason, 'behind after Week 3, then beat the goal: 20% of the month\'s raw passings'); eq(l.close, 'month');
    const n = fcGame(['comeback-story'], fcJobs(7), { week: 4, target: 3000, before: [{ n: 3, raw: 800 }, { n: 3, raw: 800 }, { n: 3, raw: 800 }] });
    E.startWeek(n, T0); E.syncClock(n, T0 + 0.5 * D(n));
    eq(counter(n, 'comeback-story'), 'Behind after Week 3: no');
    settle(n); eq(lastLine(n, 'comeback-story').amount, 0); eq(lastLine(n, 'comeback-story').reason, 'not behind after Week 3 (2400 of 3000)');
    const e = fcGame(['comeback-story'], fcJobs(2), { week: 2 });
    E.startWeek(e, T0); eq(counter(e, 'comeback-story'), null, 'nothing to show before Week 3 is settled');
  });

  test('cards v2 Fiscal Close Audit Proof: other cards\' payouts +25%, its own line; it adds to Champion\'s and Ribbon Cutting\'s boosts (rule 7)', function () {
    const s = fcGame(['strong-finish', 'audit-proof'], fcJobs(3), { cards: [['activation-bonusTurnUp', 'B']] });
    E.startWeek(s, T0);
    const st = settle(s), l = lastLine(s, 'audit-proof');
    eq(lastLine(s, 'strong-finish').amount, 60); eq(lastLine(s, 'activation-bonusTurnUp').amount, 165);
    eq(l.amount, 56, '25% of 60 + 165 = 56.25'); eq(l.label, 'Audit Proof +56'); eq(l.reason, '25% of 225 bonus passings from other cards');
    eq(st.bonusPassings, 60 + 165 + 56); eq(st.rawPassings, 300, 'never raw');
    // Champion level 2 (+10%) and Ribbon Cutting level 3 (+20% on week cards): Audit Proof adds its 25% to them.
    const b = fcGame(['strong-finish', 'audit-proof'], fcJobs(3), { cards: [['activation-bonusTurnUp', 'B']] });
    b.tree.levels['activation-fiscal-close-champion'] = 2; b.tree.levels['construction-ribbon-cutting'] = 3;
    E.startWeek(b, T0); settle(b);
    eq(lastLine(b, 'strong-finish').amount, 66); eq(lastLine(b, 'activation-bonusTurnUp').amount, 198);
    eq(lastLine(b, 'audit-proof').amount, 56, '25% of the payouts without their boosts: 60 + 165');
    const n = fcGame(['audit-proof'], fcJobs(1));
    E.startWeek(n, T0); settle(n); eq(lastLine(n, 'audit-proof'), null, 'no other card paid: no line');
    // A year perk's sign-off (Activation Credit, B: 40 a multi-housing Job) and a Fiscal Close Job line (Big Job Energy, 15%).
    const y = fcGame(['big-job-energy', 'audit-proof'], [aj('A', 0.01, { housings: 4, passings: 200 }), aj('B', 0.02, { housings: 2 })], { cards: [['activation-milestoneCredit', 'B']] });
    E.startWeek(y, T0); settle(y);
    eq(lastLine(y, 'audit-proof').reason, '25% of 110 bonus passings from other cards', 'sign-offs 40 + 40, Big Job Energy 30'); eq(lastLine(y, 'audit-proof').amount, 28);
  });

  // ---------- release 17.1: the start screen (design/start-screen.md) ----------
  test('17.1 start screen: the lettering, the route and the sheet lines come out the same on every call (fixed ids, no randomness)', function () {
    const SS = PM.start;
    ['desk', 'phone'].forEach(function (k) {
      const a = SS.lettering(k), b = SS.lettering(k);
      eq(a.body, b.body, k + ' lettering'); eq(a.defs, b.defs, k + ' lettering defs');
      eq(SS.route(k), SS.route(k), k + ' route');
      eq(SS.sheetFrame(k, 366, 820), SS.sheetFrame(k, 366, 820), k + ' sheet frame');
      const spec = { panels: [{ id: 'saved', x: 10, y: 20, w: 300, h: 120, main: true, delay: 1.3 }], backs: [{ x: 10, y: 20, w: 300, h: 120 }], cross: { y: 200, from: 20, to: 340, xs: [28], top: 20, bottom: 800 } };
      eq(SS.panelLines(k, spec), SS.panelLines(k, spec), k + ' panel lines');
      assert(!/NaN|undefined/.test(a.body + SS.route(k) + SS.panelLines(k, spec) + SS.sheetFrame(k, 366, 820)), k + ': no NaN or undefined in the drawings');
    });
    assert(SS.lettering('desk').body !== SS.lettering('phone').body, 'the phone has its own (smaller) lettering');
  });
  // Node only (it reads the boards in design/boards).
  if (typeof module === 'object' && module.exports) test('17.1 start screen: the "Idle PM" lettering and the plant map (17.1b: the redrawn cul-de-sacs; every path\'s look and timing) are the boards\' drawings (design/boards, both layouts)', function () {
    const fs = require('fs'), path = require('path'), SS = PM.start;
    const ds = function (h) { return Array.from(h.matchAll(/ d="([^"]+)"/g), function (m) { return m[1].replace(/9\.899999999999999/g, '9.9'); }); };
    // Absolute points of a path (M, L, l, h, v, Z), to 0.1 px: the map's data is stored relative, the boards' absolute.
    const pts = function (d) {
      const n = []; let cx = 0, cy = 0, sx = 0, sy = 0, cmd; const t = d.match(/[MLlhvZ]|-?[0-9.]+/g);
      for (let k = 0; k < t.length;) {
        if (/[A-Za-z]/.test(t[k])) { cmd = t[k++]; if (cmd === 'Z') { cx = sx; cy = sy; } continue; }
        if (cmd === 'M') { cx = +t[k]; cy = +t[k + 1]; sx = cx; sy = cy; k += 2; cmd = 'L'; } else if (cmd === 'L') { cx = +t[k]; cy = +t[k + 1]; k += 2; }
        else if (cmd === 'l') { cx += +t[k]; cy += +t[k + 1]; k += 2; } else if (cmd === 'h') cx += +t[k++]; else cy += +t[k++];
        n.push(cx.toFixed(1) + ',' + cy.toFixed(1));
      }
      return n.join(' ');
    };
    [['desk', 'start-screen-desktop'], ['phone', 'start-screen-phone']].forEach(function (b) {
      const html = fs.readFileSync(path.join(__dirname, '..', 'design', 'boards', b[1] + '.dc.html'), 'utf8');
      const after = html.slice(html.indexOf('hatch3"'));
      const board = new Set(ds(after.slice(0, after.indexOf('<div'))));
      const mine = ds(SS.lettering(b[0]).body).filter(function (d) { return d.indexOf('M0 ') !== 0; });
      assert(mine.length > 25, b[0] + ': the lettering has its outlines and marks (' + mine.length + ' paths)');
      // The 53 side and top faces: the board's polygons, in the board's order (back to front).
      const polys = function (h) { return Array.from(h.matchAll(/<polygon [^>]*?points="([^"]+)"/g), function (m) { return m[1]; }); };
      const bp = polys(after.slice(0, after.indexOf('<div'))), mp = polys(SS.lettering(b[0]).body);
      eq(mp.length, 53, b[0] + ': 53 faces'); eq(mp.join('|'), bp.join('|'), b[0] + ': the faces are the board\'s, in its order');
      const off = mine.filter(function (d) { return !board.has(d); });
      // The desktop width dimension (its line and its arrowheads): the board drew it at an unrounded y of 69.164 and 75.164;
      // ours is to 0.1 px (69.2, 75.2), 0.04 px lower.
      assert(off.length <= (b[0] === 'desk' ? 2 : 0) && off.every(function (d) { return /^M70\.0 (69|75)\.2 /.test(d); }), b[0] + ': lettering paths not on the board: ' + off.map(function (d) { return d.slice(0, 60); }).join(' | '));
      const i = html.indexOf('style="opacity:.68"'), j = html.indexOf('</g>', html.lastIndexOf('class="mpf"'));
      const bm = ds(html.slice(i, j)), mm = ds(SS.map(b[0]));
      eq(mm.length, bm.length, b[0] + ' map: as many paths as the board');
      eq(mm.filter(function (d, k) { return pts(d) !== pts(bm[k]); }).length, 0, b[0] + ' map: every path is the board\'s');
      // 17.1b: and each path's look and timing: class, fill, stroke, its opacity and width, and its delay in the loop.
      const look = function (h) {
        return Array.from(h.matchAll(/<path class="(mpf?)"[^>]*?fill="([^"]+)" stroke="([^"]+)" stroke-opacity="([^"]+)" stroke-width="([^"]+)" style="[^"]*?animation-delay:([0-9.]+)s/g), function (m) {
          return [m[1], m[2], m[3], +m[4], +m[5], +(+m[6]).toFixed(1)].join(' ');
        });
      };
      const bl = look(html.slice(i, j)), ml = look(SS.map(b[0]));
      eq(bl.length, bm.length, b[0] + ' map: the board\'s paths read'); eq(ml.length, mm.length, b[0] + ' map: our paths read');
      const lookOff = ml.filter(function (x, k) { return x !== bl[k]; });
      eq(lookOff.length, 0, b[0] + ' map: every path looks and times as on the board' + (lookOff.length ? ' (first: ' + lookOff[0] + ')' : ''));
    });
  });
  test('17.1 start screen: the plant map draws four neighbourhoods 32 s apart on a 128 s loop, in both layouts', function () {
    const SS = PM.start;
    eq(SS.MAP_CYCLE_S, 128); eq(SS.MAP_STEP_S * SS.MAP_AREAS, SS.MAP_CYCLE_S, 'four 32 s steps fill the loop');
    ['desk', 'phone'].forEach(function (k) {
      const st = SS.mapStarts(k);
      eq(st.length, 4, k + ': four neighbourhoods');
      for (let i = 1; i < st.length; i++) near(st[i] - st[i - 1], 32, k + ': 32 s apart', 0.05);
      const m = SS.map(k);
      assert(/data-test="start-map"/.test(m) && /class="mp"/.test(m) && /class="mpf"/.test(m), k + ': drawn lines and blinking marks');
      const delays = Array.from(m.matchAll(/animation-delay:(-?[0-9.]+)s/g), function (x) { return +x[1]; });
      assert(delays.length > 100 && delays.every(function (d) { return d >= 0 && d < 128; }), k + ': every delay inside the loop');
    });
  });
  test('17.1 start screen: the Saved run panel says month, week, year, seed and Paused (or the opening pick, or a finished year)', function () {
    const SS = PM.start;
    const m = SS.savedModel({ month: 'March', weekOfMonth: 2, year: 1, seed: 4021, phase: 'ready', runComplete: false });
    eq(m.heading, 'March · Week 2'); eq(m.year, 1); eq(m.seed, 4021); eq(m.status, 'Paused');
    eq(SS.savedModel({ month: 'January', weekOfMonth: 1, year: 1, seed: 1, phase: 'opening' }).status, 'Opening pick');
    eq(SS.savedModel({ month: 'December', weekOfMonth: 4, year: 1, seed: 1, phase: 'recap', runComplete: true }).status, 'Year complete');
    // From a real save: summarize gives what the panel needs.
    const s = E.newRun(PM.config, { seed: 77 }), run = { id: 'r', build: PM.save.BUILD, seed: 77, seedSource: 'chosen', custom: false, customOptions: [], startedAt: new Date(0).toISOString() };
    const env = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, run, {}, new Date(0).toISOString(), [])));
    assert(env.ok, 'the save parses');
    const sm = SS.savedModel(PM.save.summarize(env.envelope));
    eq(sm.heading, 'January · Week 1'); eq(sm.seed, 77); eq(sm.year, 1);
  });
  test('17.1 start screen: Last run is the latest Finished or Abandoned game; stamps PASSED BY, MISSED BY, ABANDONED; Not tracked kept', function () {
    const SS = PM.start, NT = PM.stats.NOT_TRACKED;
    const stats = function (raw, goal, met, issues, clicks) { return { delivery: { yearRaw: raw, yearTarget: goal, monthsMet: met, met: new Array(12).fill(false) }, issues: { count: issues }, clicks: clicks }; };
    eq(SS.lastRun([]), null, 'no history: nothing');
    eq(SS.lastRun([{ id: 'a', status: 'in progress', lastPlayed: '2026-01-02', seed: 1, year: 1, stats: stats(1, 2, 0, 0, { total: 0 }) }]), null, 'a game in progress is not a last run');
    const h = [
      { id: 'old', status: 'finished', lastPlayed: '2026-01-01T00:00:00Z', seed: 5, year: 1, stats: stats(70000, 63900, 9, 14, { total: 1200 }) },
      { id: 'new', status: 'finished', lastPlayed: '2026-03-01T00:00:00Z', seed: 4021, year: 2, stats: stats(48210, 63900, 7, 31, { total: 2480 }) },
      { id: 'now', status: 'in progress', lastPlayed: '2026-04-01T00:00:00Z', seed: 9, year: 1, stats: stats(1, 1, 0, 0, { total: 0 }) }
    ];
    const L = SS.lastRun(h);
    eq(L.id, 'new', 'the most recently played ended game'); eq(L.seed, 4021); eq(L.year, 2);
    eq(L.raw, 48210); eq(L.goal, 63900); near(L.share, 48210 / 63900, 'the bar');
    eq(L.stamp.kind, 'missed'); eq(L.stamp.text, 'MISSED BY 15,690');
    eq(L.monthsMet, 7); eq(L.months, 12); eq(L.issues, 31); eq(L.followUps, 2480);
    const P = SS.lastRun([h[0]]);
    eq(P.stamp.kind + ' ' + P.stamp.text, 'passed PASSED BY 6,100'); eq(P.share, 1, 'the bar stops at the goal');
    const A = SS.lastRun([{ id: 'x', status: 'abandoned', lastPlayed: '2026-05-01', seed: 3, year: 1, stats: stats(900, 63900, 0, NT, NT) }]);
    eq(A.stamp.kind + ' ' + A.stamp.text, 'abandoned ABANDONED');
    eq(A.issues, NT, 'issues not tracked'); eq(A.followUps, NT, 'Follow Ups not tracked'); eq(A.monthsMet, 0);
    const old = SS.lastRun([{ id: 'y', status: 'finished', lastPlayed: '2026-05-01', seed: 3, year: 1, stats: {} }]);
    eq(old.raw, null); eq(old.monthsMet, NT); eq(old.issues, NT); eq(old.followUps, NT);
  });


  // ---------- issues v2, step 1: the weekly plan (design/issues-v2.md sections 1 and 10) ----------
  // A board at week 13 (ready) with Jobs placed in milestones; active: true makes a Job active there.
  function planGame(jobs, cfg) {
    const s = treeGame(jobs.map(function (x) { return jd({ id: x[0], work: { ce: 5, design: 5, permit: 5, construction: 5, activation: 5 } }); }), {}, 1e6,
      { cfg: function (c) { c.issues.chance = 0.6; if (cfg) cfg(c); } });
    jobs.forEach(function (x) {
      place(s, x[0], x[1], 5, { active: !!x[2] });
      if (x[3]) E.jobById(s, x[0]).exposure = x[3];
    });
    return s;
  }
  // A test issue made from one of today's (same choices), of a kind, in some months.
  function addTemplate(s, from, id, more) {
    const t = Object.assign(clone(s.config.issues.templates.find(function (x) { return x.id === from; })), { id: id, title: 'Test ' + id }, more);
    s.config.issues.templates.push(t);
    return t;
  }
  const shares = function (s, year, week, n) {
    const out = {};
    for (let i = 0; i < n; i++) { const p = E.planIssue(s, year, week); const k = p.templateId || '-'; out[k] = (out[k] || 0) + 1; }
    Object.keys(out).forEach(function (k) { out[k] /= n; });
    return out;
  };

  test('issues v2: each plan draws 5 numbers from the issues stream whatever is owned or held (a tree upgrade, a cancel card); cards draw from their own stream, and their order in the hand never matters', function () {
    eq(E.PLAN_DRAWS, 5);
    const g = function () { return planGame([['A', 'ce', true], ['C', 'construction', true, 2], ['P', 'permit']]); };
    const a = g(), b = g();
    ownPath(b, TT.nodes('ce').find(function (n) { return n.name === 'Data Hygiene'; }).id);
    b.equipped.push({ familyId: 'ce-dataHygiene', rarity: 'S' }, { familyId: 'construction-flagger', rarity: 'S' });
    for (let i = 0; i < 60; i++) { E.planIssue(a, 1, 14); E.planIssue(b, 1, 14); }
    eq(b.rng.issues, a.rng.issues, 'the issues stream is where it would be without them');
    assert(b.rng.cards !== a.rng.cards, 'the cards drew from their own stream');
    const h = function (order) {
      const s = g();
      s.equipped = order.map(function (id) { return { familyId: id, rarity: 'B' }; });
      const plans = []; for (let i = 0; i < 80; i++) plans.push(E.planIssue(s, 1, 14));
      return JSON.stringify([plans, s.rng]);
    };
    eq(h(['construction-hydroVac', 'construction-flagger', 'ce-dataHygiene']), h(['ce-dataHygiene', 'construction-flagger', 'construction-hydroVac']), 'the same plans and draws in any order');
  });

  test('issues v2: a milestone can have the week\'s issue with a Job there (active or queued) or Jobs due to arrive; its share blends an even share with its active exposure, times its weight', function () {
    const s = planGame([['A', 'ce', true], ['C', 'construction', true, 3], ['P', 'permit']]);
    Object.keys(s.config.issues.stageWeight).forEach(function (id) { s.config.issues.stageWeight[id] = 1; }); // even weights first
    const b = E.planBase(s, 1, 14);
    eq(Object.keys(b).join(), 'ce,permit,construction', 'Design and Activation: no Job, none due');
    near(b.ce, 0.6 * (0.5 / 3 + 0.5 * 1 / 4), 'CE: an even third, a quarter of the exposure');
    near(b.permit, 0.6 * (0.5 / 3), 'Permitting: queued only, its even share');
    near(b.construction, 0.6 * (0.5 / 3 + 0.5 * 3 / 4), 'Construction');
    s.config.issues.stageWeight.construction = 2;
    const w = E.planBase(s, 1, 14), sum = (0.5 / 3 + 0.5 / 4) + 0.5 / 3 + 2 * (0.5 / 3 + 0.5 * 3 / 4);
    near(w.construction, 0.6 * 2 * (0.5 / 3 + 0.5 * 3 / 4) / sum, 'a weight, then scaled back to the weekly chance');
    near(w.ce + w.permit + w.construction, 0.6, 'the weekly chance in all');
    // Jobs due to arrive: the milestone they work in first (CE for every generated Job).
    const t = planGame([['C', 'construction', true]]);
    eq(Object.keys(E.planBase(t, 1, 14)).join(), 'construction');
    t.schedule[14] = [{ atMs: 3000, jobs: [jd({ id: 'N' })] }];
    eq(Object.keys(E.planBase(t, 1, 14)).join(), 'ce,construction', 'CE: Jobs due to arrive that week');
    t.schedule[14] = [{ atMs: 3000, jobs: [jd({ id: 'N', work: { ce: 0 } })] }];
    eq(Object.keys(E.planBase(t, 1, 14)).join(), 'design,construction', 'a Job with no CE work counts in Design');
    t.config.arrivals.minJobsPerWeek = 2;
    eq(Object.keys(E.planBase(t, 2, 1)).join(), 'ce,construction', 'next year\'s first week: Jobs always arrive');
    const e = planGame([]);
    eq(JSON.stringify(E.planBase(e, 1, 14)), '{}', 'nothing on the board, none due: no issue');
    eq(E.planIssue(e, 1, 14).atMs, null);
  });

  // Build 18's pools are full: these checks keep Construction's two 17.x issues (and every other milestone's) so the shares
  // they count stay exact.
  const oldTwo = function (t) { return t.stage !== 'construction' || t.id === 'cons-locate-miss' || t.id === 'cons-crew-no-show'; };
  test('issues v2: an issue is picked from its milestone\'s pool: calendar and weather issues only in their months (calendar x3), x0.25 once seen this year, never the last one there (this week\'s issue still to come counts) unless it is the only one', function () {
    const s = planGame([['C', 'construction', true]], function (c) { c.issues.chance = 1; c.issues.templates = c.issues.templates.filter(oldTwo); });
    addTemplate(s, 'cons-locate-miss', 'test-cal', { kind: 'calendar', months: [7] });
    addTemplate(s, 'cons-locate-miss', 'test-wx', { kind: 'weather', months: [1] });
    const jan = shares(s, 1, 2, 3000);
    eq(jan['test-cal'], undefined, 'January: no July calendar issue');
    near(jan['test-wx'], 1 / 3, 'January: the weather issue with the two milestone ones', 0.03);
    const jul = shares(s, 1, 25, 3000);
    eq(jul['test-wx'], undefined, 'July: no January weather');
    near(jul['test-cal'], 3 / 5, 'July: the calendar issue at x3', 0.03);
    s.config.issues.templates = s.config.issues.templates.filter(function (t) { return t.stage !== 'construction' || !t.kind; });
    s.issueSeenYear = ['cons-locate-miss'];
    near(shares(s, 1, 14, 3000)['cons-locate-miss'], 0.25 / 1.25, 'seen this year: x0.25', 0.03);
    s.issueLast = { construction: 'cons-locate-miss' };
    eq(shares(s, 1, 14, 300)['cons-crew-no-show'], 1, 'the last one there: not again');
    s.week = 13; s.issuePlan = { atMs: 9000, stage: 'construction', templateId: 'cons-crew-no-show' };
    eq(shares(s, 1, 14, 300)['cons-locate-miss'], 1, 'this week\'s issue still to come is the last one (spec 10.4)');
    s.issuePlan = null;
    s.config.issues.templates = s.config.issues.templates.filter(function (t) { return t.id !== 'cons-crew-no-show'; });
    eq(shares(s, 1, 14, 100)['cons-locate-miss'], 1, 'the only one: picked even so');
  });

  test('issues v2: the fun roll (5%) picks a fun issue of an eligible milestone not seen since the pool rotated; at 75% seen the pool rotates, keeping the 3 most recent', function () {
    const s = planGame([['C', 'construction', true]], function (c) { c.issues.chance = 1; c.issues.templates = c.issues.templates.filter(function (t) { return oldTwo(t) && t.kind !== 'fun'; }); });
    for (let i = 1; i <= 8; i++) addTemplate(s, 'cons-locate-miss', 'test-fun-' + i, { kind: 'fun' });
    addTemplate(s, 'act-light-levels', 'test-fun-act', { kind: 'fun' });
    const a = shares(s, 1, 14, 4000);
    let fun = 0; Object.keys(a).forEach(function (k) { if (/^test-fun-\d/.test(k)) fun += a[k]; });
    near(fun, 0.05, 'about 5% of issues are fun', 0.015);
    eq(a['test-fun-act'], undefined, 'never one of a milestone with no Job');
    s.config.issues.fun.chance = 1;
    s.funSeen = ['test-fun-1', 'test-fun-2', 'test-fun-3', 'test-fun-4', 'test-fun-5'];
    const b = shares(s, 1, 14, 600);
    eq(Object.keys(b).sort().join(), 'test-fun-6,test-fun-7,test-fun-8', 'only the fun issues not seen');
    const tpl = function (id) { return s.config.issues.templates.find(function (t) { return t.id === id; }); };
    E.issueSeen(s, tpl('test-fun-6'));
    eq(s.funSeen.length, 6, '6 of 9 seen: not yet');
    E.issueSeen(s, tpl('test-fun-7'));
    eq(s.funSeen.join(), 'test-fun-5,test-fun-6,test-fun-7', '7 of 9 (75%): the pool rotates, keeping the 3 most recent');
    eq(s.funEver.join(), 'test-fun-6,test-fun-7', 'every fun issue seen in the run (for stats)');
    eq(s.issueSeenYear.join() + ' ' + s.issueLast.construction, 'test-fun-6,test-fun-7 test-fun-7', 'and seen this year, the last in its milestone');
  });

  test('issues v2: ?issue= plans the listed issues in order, one a week, at 10%, whatever the months, repeats or chance; one waits until its milestone has a Job; then issues come as usual', function () {
    eq(JSON.stringify(E.issueIds(PM.config.issues.templates, ['locate-miss', 'Permit-Drawings', 'cons-locate-miss', 'nope'])),
      '{"ids":["cons-locate-miss","permit-drawings","cons-locate-miss"],"unknown":["nope"]}', 'by id or title, any case, repeats kept');
    const s = planGame([['P', 'permit', true]], function (c) { c.issues.chance = 0; c.testIssue = ['permit-drawings', 'test-jul', 'permit-drawings']; });
    addTemplate(s, 'cons-locate-miss', 'test-jul', { kind: 'calendar', months: [7] });
    s.issueLast = { permit: 'permit-drawings' };
    const p1 = E.planIssue(s, 1, 14);
    eq(p1.templateId + ' ' + p1.atMs + ' ' + p1.test, 'permit-drawings ' + 0.1 * W(s) + ' true', 'the first, at 10% (the repeat rules ignored)');
    eq(E.planIssue(s, 1, 15).atMs, null, 'the next is in Construction, with no Job: it waits');
    place(s, 'P', 'construction', 5);
    eq(E.planIssue(s, 1, 16).templateId, 'test-jul', 'then comes, in April');
    eq(E.planIssue(s, 1, 17).templateId, null, 'Permitting now has no Job: the third waits');
    s.testIssueNext = 3;
    for (let i = 0; i < 50; i++) eq(E.planIssue(s, 1, 18).atMs, null, 'the list done: issues as usual (chance 0 here)');
  });

  test('issues v2: a card picked at the Friday draft calls the coming week\'s issue off at once; one with no Job to take it is called off too', function () {
    const s = abGame([jd({ id: 'C', work: { construction: 30 } })], []);
    place(s, 'C', 'construction', 30); E.startWeek(s, T0);
    s.config.testIssue = ['cons-locate-miss']; s.nextIssuePlan = E.planIssue(s, 1, 14); eq(s.nextIssuePlan.templateId, 'cons-locate-miss');
    E.syncClock(s, T0 + W(s)); E.endWeek(s); if (s.phase === 'recap') E.continueToNextMonth(s);
    eq(s.phase, 'draft'); s.draft.offered[0] = { familyId: 'construction-paintMarks', rarity: 'C' }; eq(E.pickCard(s, 0).ok, true);
    eq(JSON.stringify(s.nextIssuePlan.off), '{"stage":"construction","templateId":"cons-locate-miss","by":"Paint Marks Week"}', 'called off, by the card');
    E.startWeek(s, T0 + 2 * W(s)); E.syncClock(s, T0 + 3 * W(s)); eq(s.issueLog.length, 0, 'and it does not happen');
    const g = issueGame(['cons-locate-miss'], [jd({ id: 'A', work: { ce: 50 } })], null, 0.2); E.syncClock(g, T0 + W(g));
    eq(JSON.stringify(g.weekPlan.off), '{"stage":"construction","templateId":"cons-locate-miss","by":null,"why":"noJob"}');
  });

  test('save: a Build 17 (v8) save migrates to Build 18 (v9): the issue rules replaced (its chance kept), the repeat rules from this year\'s issue log, an issue plan made already kept', function () {
    const s = issueGame(['ce-survey-gap'], [jd({ id: 'A', work: { ce: 4 } })], { ce: 1 }, 0.2);
    E.syncClock(s, T0 + W(s) / 2); assert(s.issue, 'an issue'); E.resolveIssue(s, 0, T0 + W(s) / 2);
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 8; e.build = '17'; e.run.build = '17';
    const st = e.state, r = st.issueLog[0];
    st.issueLog.push(Object.assign(clone(r), { templateId: 'cons-locate-miss', stage: 'construction' }), Object.assign(clone(r), { templateId: 'ce-node-conflict', stage: 'ce' }));
    ['issueSeenYear', 'issueLast', 'funSeen', 'funEver', 'weekPlan'].forEach(function (k) { delete st[k]; });
    ['blend', 'stageWeight', 'maxAdd', 'repeat', 'calendarWeight', 'fun', 'eligibleAll'].forEach(function (k) { delete st.config.issues[k]; });
    st.config.issues.chance = 0.35;
    st.nextIssuePlan = { year: 1, week: 2, atMs: 9000, stage: 'construction' };
    st.abilities.forecast = { year: 1, week: 2, stage: 'construction' };
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.fromVersion, 8); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '17', 'the run keeps its build');
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(L.issueSeenYear.join(), 'ce-survey-gap,cons-locate-miss,ce-node-conflict', 'seen this year');
    eq(JSON.stringify(L.issueLast), '{"ce":"ce-node-conflict","construction":"cons-locate-miss"}', 'the last in each milestone');
    eq(L.funSeen.length + L.funEver.length, 0); eq(L.weekPlan, null);
    eq(L.config.issues.blend, 0.5, 'the new rules'); eq(L.config.issues.chance, 0.35, 'the run\'s chance kept');
    eq(L.config.issues.templates.length, PM.config.issues.templates.length);
    eq(JSON.stringify(L.nextIssuePlan), '{"year":1,"week":2,"atMs":18000,"stage":"construction"}', 'the plan made already, kept (its time on Build 19\'s longer week)');
  });

  // ---------- save version 10 (Build 19, Special Jobs spec section 1): the new week length and speeds ----------
  // A game stopped mid-week with everything timed in it: an auto-clicker with a fraction owed, a card's effect and a week-long
  // and a delayed issue effect, an ability's effect, a planned issue this week and next, arrivals to come and a hand-off mark.
  const absOf = function (s) { return (s.week - 1) * W(s) + s.simMs; };
  function midWeekGame() {
    const s = E.newRun(rules19(uiCfg(function (c) { c.issues.chance = 1; })), { seed: 9 }); // on 19.0's Job rules, as every save up to v10
    s.tree.levels['construction-start'] = 3; ownPath(s, 'construction-check-in-radio'); s.tree.levels['construction-check-in-radio'] = 2;
    ['night-shift'].forEach(function (id) { s.tree.levels[AB.get(id).node] = 1; }); s.abilities.slots[0] = 'night-shift';
    E.pickOpening(s, 0); E.startWeek(s, T0);
    let t = T0;
    for (let w = 0; w < 3; w++) { // three played weeks, so Jobs stand in every milestone
      while (s.phase === 'running') { t += 5000; E.syncClock(s, t); if (s.issue) { const r = E.resolveIssue(s, 0, t); if (r.pending) E.acceptResult(s, t); } }
      if (s.phase === 'draft') pickAny(s);
      E.startWeek(s, t);
    }
    s.issuePlan = Object.assign({}, s.issuePlan, { atMs: W(s) * 0.62 });
    s.reserveCheckMs = Infinity;
    t += W(s) * 0.4 + 137; E.syncClock(s, t); // Wednesday morning
    s.tempMods = [{ stage: 'design', add: 1, untilAbs: absOf(s) + 0.8 * D(s), card: 'activation-spareParts' },
      { stage: 'ce', speed: 0.6, untilAbs: absOf(s) + 1.5 * D(s), fromAbs: absOf(s) + 0.5 * D(s), issueId: 'x', title: 'Late' }];
    E.fireAbility(s, 'night-shift', t);
    s.jobs[s.jobs.length - 1].cardFlags = { 'handoff:permit': absOf(s) - 500, 'by:other': 5 };
    return { s: s, t: t };
  }
  const noStats = function (st) { const e = PM.save.encodeState(st); delete e.stats; delete e.config.nextYear; // (what its next year starts with: v11's step)
    e.timeSpeed = 0; return JSON.stringify(e); };
  test('save: a Build 18 (v9) save migrates to Build 19 (v10) at each old speed, mid-week: same day and hour, effects, plans and arrivals on time, clicks at this build\'s value, 1x to slow, 1.5x to medium, 3x and 5x to fast', function () {
    [[1, 0], [1.5, 1], [3, 2], [5, 2]].forEach(function (x) {
      const g = midWeekGame(), s = g.s, at = x[0] + 'x: ', old = asV9(s, x[0]);
      E.pause(s, g.t);
      s.abilities.effects = []; delete s.abilities.readyAt['night-shift']; // what an ability still did ends with the old version (v14)
      const p = PM.save.parseSave(JSON.stringify(old));
      eq(p.ok, true, at + p.reason); eq(p.migrated, true); eq(p.fromVersion, 9); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '18', 'the run keeps its build');
      const L = PM.save.loadEnvelope(p.envelope, g.t).state;
      eq(L.timeSpeed, PM.config.timeSpeeds[x[1]], at + 'the new speed'); eq(JSON.stringify(L.config.timeSpeeds), JSON.stringify(PM.config.timeSpeeds));
      eq(L.config.weekSeconds, 120); eq(L.config.followUp.workDaysPerClickAt1x, 0.01, 'this build\'s click value');
      eq(L.paused, true, 'a running week comes back paused');
      eq(E.clockView(L).day, E.clockView(s).day, at + 'the same day and hour'); eq(old.state.simMs * 2, L.simMs);
      near(L.simMs / E.weekMs(L), old.state.simMs / 60000, at + 'the same share of the week', 1e-12);
      // Everything else stands exactly where a game played on the new week stands (times are halved, then doubled: exact).
      eq(noStats(L), noStats(s), at + 'the whole state');
      eq(L.tempMods.length, 2, 'both effects still running');
      eq(L.abilities.auto.next, old.state.abilities.auto.next * 2); eq(L.abilities.auto.acc.construction, old.state.abilities.auto.acc.construction, 'the click owed carries');
      // Real time per speed: the old times unchanged under their old keys, the new ones start at 0.
      eq(JSON.stringify([1, 1.5, 3, 5].map(function (k) { return L.stats.sim.runMsBySpeed[k]; })), JSON.stringify([1, 1.5, 3, 5].map(function (k) { return old.state.stats.sim.runMsBySpeed[k]; })), 'old real times not scaled');
      eq(L.stats.sim.runMsBySpeed.slow + L.stats.sim.runMsBySpeed.medium + L.stats.sim.runMsBySpeed.fast, 0);
      eq(JSON.stringify(PM.stats.snapshot(L, E).stages), JSON.stringify(PM.stats.snapshot(s, E).stages), 'use and queue shares unchanged');
      // Played on, both games stay the same: the issue comes at its time, the auto-clicker's next click too.
      E.setTimeSpeed(s, L.timeSpeed, g.t);
      const play = function (z) {
        let t = g.t; const seen = []; E.resume(z, t);
        while (z.phase === 'running') { t += 700; E.syncClock(z, t); if (z.issue) { seen.push(z.issue.templateId + '@' + z.simMs); const r = E.resolveIssue(z, 0, t); if (r.pending) E.acceptResult(z, t); } }
        return seen.join() + ' ' + z.abilities.auto.count.construction;
      };
      const a = play(L), b = play(s);
      eq(a, b, at + 'the rest of the week'); assert((a.match(/@([\d.]+) /) && Math.abs(RegExp.$1 - 74400) < 1e-6), at + 'the planned issue fires at 62% of the week: ' + a); eq(noStats(L), noStats(s), at + 'and its end');
      // Saved again, it loads unmigrated.
      const again = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(L, p.envelope.run, null, SAVE_AT))); eq(again.ok, true, again.reason); eq(again.migrated, false);
    });
  });
  test('save: moving to v10 sets this build\'s click value from any older version, keeps a queue check still to come, an open issue and a test week length doubled; Game history keeps its old speeds', function () {
    const g = midWeekGame(), e2 = asV2(g.s), p2 = PM.save.parseSave(JSON.stringify(e2));
    eq(p2.ok, true, p2.reason); eq(p2.envelope.state.config.followUp.workDaysPerClickAt1x, 0.01, 'from version 2: this build\'s value');
    const s = E.newRun(uiCfg(function (c) { c.issues.chance = 1; }), { seed: 4, weekSeconds: 20 });
    E.pickOpening(s, 0); E.startWeek(s, T0); E.syncClock(s, T0 + 20000); assert(s.issue, 'an issue is open'); s.reserveCheckMs = 15000;
    const e = asV9(s, 3), p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason);
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(e.state.config.weekSeconds, 10); eq(L.config.weekSeconds, 20, 'a ?week=10 run: its own length doubled like every time in it');
    eq(L.issue.atMs, e.state.issue.atMs * 2); eq(L.issue.templateId, s.issue.templateId); eq(L.reserveCheckMs, 15000); eq(L.timeSpeed, FAST);
    eq(E.resolveIssue(L, 0, 0).ok, true, 'and is answered as usual');
    // A backup's history section: its entries hold real time per old speed and are read as they are.
    const entry = PM.history.entry(g.s, Object.assign({}, RUN_META, { id: 'old', build: '18' }), null, SAVE_AT); entry.stats.time.runSecBySpeed = { 1: 100, 3: 20, 5: 60, 1.5: 0 };
    e.history = PM.history.section([entry]);
    const h = PM.save.parseSave(JSON.stringify(e)).history;
    eq(h.ok, true); eq(JSON.stringify(h.entries[0].stats.time.runSecBySpeed), '{"1":100,"3":20,"5":60,"1.5":0}');
  });

  test('speeds are compared safely: 4/3 and 8/3 rounded or saved as text still name their speed; the player\'s name and week length', function () {
    const s = E.newRun(uiCfg(), { seed: 3 });
    eq([1, 1.3333333, 2.66666667].map(function (v) { return E.speedIndex(s, v); }).join(), '0,1,2'); eq(E.speedIndex(s, 1.5), -1);
    eq(E.setTimeSpeed(s, 2.66666667, T0).ok, false, 'not at the opening pick'); E.pickOpening(s, 0);
    eq(E.setTimeSpeed(s, 2.66666667, T0).ok, true); eq(s.timeSpeed, FAST, 'kept as the exact speed'); eq(E.setTimeSpeed(s, 5, T0).ok, false);
    eq(PM.config.timeSpeeds.map(function (v) { return E.speedName(s, v) + ' ' + E.weekRealSeconds(s, v); }).join(), 'slow 120,medium 90,fast 45');
  });

  // ---------- Issues v2, step 2: the effect kinds ----------
  // A test issue on a Job (or milestone-wide: no Job) whose Safe option has the given effects; its Risky loss has `loss`.
  const fxTpl = function (stage, safe, loss, extra) {
    return Object.assign({ id: 'test-fx', stage: stage, title: 'Test issue', text: 'A test.', options: [{ kind: 'safe', label: 'Safe', effects: safe },
      { kind: 'risky', label: 'Risky', chance: 0.5, success: { label: 'Win', effects: [] }, failure: { label: 'Lose', effects: loss || [] } }] }, extra || {});
  };
  const fxRun = function (s, stage, jobId, safe, t) {
    s.issue = E.buildIssue(s, fxTpl(stage, safe), jobId ? E.jobById(s, jobId) : null);
    const iss = s.issue;
    eq(E.resolveIssue(s, 0, t === undefined ? T0 : t).ok, true, 'resolved');
    return iss;
  };
  // A (3 housings) and B (2) in Construction, every housing active (5 slots); C in Design.
  const fxGame = function (cards) {
    const s = abGame([jd({ id: 'A', housings: 3, work: { construction: 4 } }), jd({ id: 'B', housings: 2, work: { construction: 4 } }), jd({ id: 'C', work: { design: 2 } })], [], { slots: { construction: 5 } });
    place(s, 'A', 'construction', 4); place(s, 'B', 'construction', 4); place(s, 'C', 'design', 2);
    s.equipped = (cards || []).map(function (c) { return { familyId: c[0], rarity: c[1] }; });
    E.startWeek(s, T0);
    return s;
  };
  const works = function (s, id) { const j = E.jobById(s, id); return j.cur ? String(j.cur.work) : j.h.map(function (h) { return h.work; }).join(); };

  test('issues v2 effects: delay, everyHousing, every (carrying delay, everyHousing or later), other (shielded; this Job when none), later (once or per housing), passings', function () {
    let s = fxGame();
    eq(E.jobById(s, 'A').h.every(function (h) { return h.active; }), true, 'every housing active');
    let iss = fxRun(s, 'construction', 'A', [{ type: 'delay', days: 1 }]);
    eq(iss.housing, 0); eq(works(s, 'A'), '5,4,4', 'delay: the issue\'s housing'); eq(works(s, 'B'), '4,4');
    fxRun(s, 'design', 'C', [{ type: 'delay', days: 0.5 }]); eq(works(s, 'C'), '2.5', 'delay on a job-level milestone');
    s = fxGame(); fxRun(s, 'construction', 'A', [{ type: 'everyHousing', days: 1 }]); eq(works(s, 'A'), '5,5,5', 'everyHousing'); eq(works(s, 'B'), '4,4');
    s = fxGame(); fxRun(s, 'construction', 'A', [{ type: 'every', days: 1 }]); eq(works(s, 'A') + ' ' + works(s, 'B'), '5,4,4 5,4', 'every: each active Job\'s first active housing');
    s = fxGame(); fxRun(s, 'construction', 'A', [{ type: 'every', carry: 'everyHousing', days: 0.5 }]); eq(works(s, 'A') + ' ' + works(s, 'B'), '4.5,4.5,4.5 4.5,4.5', 'every x everyHousing');
    s = fxGame(); fxRun(s, 'construction', null, [{ type: 'every', carry: 'later', stage: 'activation', days: 1 }]);
    eq(JSON.stringify([E.jobById(s, 'A').extraOnce, E.jobById(s, 'B').extraOnce]), '[{"activation":1},{"activation":1}]', 'every x later (once), milestone-wide too');
    // other: named when built (the first other active Job), shielded by the milestone's shields; this Job when none.
    s = fxGame([['construction-reworkShield', 'B']]);
    iss = fxRun(s, 'construction', 'A', [{ type: 'other', days: 1 }]);
    eq(iss.otherJobId, 'B'); eq(works(s, 'B'), '4.6,4', 'other: +1 x 60% on the other Job'); eq(works(s, 'A'), '4,4,4');
    assert(/\+0\.6 workdays on B, another active Construction Job · Locate Shield$/.test(iss.options[0].consequences[0]), iss.options[0].consequences[0]);
    const solo = abGame([jd({ id: 'A', housings: 2, work: { construction: 4 } })], []); place(solo, 'A', 'construction', 4); E.startWeek(solo, T0);
    iss = fxRun(solo, 'construction', 'A', [{ type: 'other', days: 1 }]);
    eq(iss.otherJobId, null); eq(works(solo, 'A'), '5,4', 'no other active Job: this Job (spec 10.8)');
    assert(/this Job \(no other Construction Job is active\)/.test(iss.options[0].consequences[0]), iss.options[0].consequences[0]);
    // later: once (the first housing) unless perHousing; it lands when the Job reaches that milestone.
    const lt = abGame([jd({ id: 'X', housings: 2, work: { construction: 0.01, activation: 1 } }), jd({ id: 'Y', housings: 2, work: { construction: 0.01, activation: 1 } })], [], { slots: { construction: 4, activation: 4 } });
    place(lt, 'X', 'construction', 0.01); place(lt, 'Y', 'construction', 0.01); E.startWeek(lt, T0);
    iss = fxRun(lt, 'construction', 'X', [{ type: 'later', stage: 'activation', days: 0.5 }]);
    assert(/\+0\.5 workdays of Activation work later, on its first housing\./.test(iss.options[0].consequences[0]), iss.options[0].consequences[0]);
    fxRun(lt, 'construction', 'Y', [{ type: 'later', stage: 'activation', days: 0.5, perHousing: true }]);
    E.syncClock(lt, T0 + 0.05 * D(lt));
    eq(E.jobById(lt, 'X').stage + ' ' + works(lt, 'X') + ' ' + works(lt, 'Y'), 'activation 1.5,1 1.5,1.5', 'once on the first housing; per housing on each');
    eq(E.jobById(lt, 'X').extraOnce, undefined, 'used up');
    // passings on the Job; nothing on a milestone-wide issue.
    s = fxGame(); fxRun(s, 'construction', 'A', [{ type: 'passings', pct: -10 }]); eq(E.jobById(s, 'A').passings, 90);
    s = fxGame(); iss = fxRun(s, 'construction', null, [{ type: 'passings', pct: -10 }, { type: 'delay', days: 1 }, { type: 'sendBack', to: 'design' }]);
    eq(iss.wide + ' ' + iss.jobId, 'true null'); eq(E.jobById(s, 'A').passings + ' ' + works(s, 'A') + ' ' + E.jobById(s, 'A').stage, '100 4,4,4 construction', 'a Job effect on a milestone-wide issue does nothing');
  });

  test('issues v2 effects: slow and stop (rate, Follow Ups, several multiply, stop wins), slot losses, the slot NaN guard', function () {
    const s = fxGame(), A = E.jobById(s, 'A');
    const r0 = E.rate(s, A, 'construction', A.h[0]);
    let iss = fxRun(s, 'construction', null, [{ type: 'slow', pct: 50, days: 1 }]);
    assert(/^Construction works 50% slower for 1 workday \(2 Jobs active\)\.$/.test(iss.options[0].consequences[0]), iss.options[0].consequences[0]);
    near(E.rate(s, A, 'construction', A.h[0]), r0 * 0.5, 'half speed', 1e-12);
    eq(E.stageSlots(s, 'construction'), 5, 'a slow is not a slot (no NaN)');
    eq(E.followUpView(s, 'A').available, true, 'a slow does not stop Follow Ups');
    fxRun(s, 'construction', null, [{ type: 'slow', pct: 20, days: 2 }]);
    near(E.rate(s, A, 'construction', A.h[0]), r0 * 0.5 * 0.8, 'two slows multiply', 1e-12);
    iss = fxRun(s, 'construction', null, [{ type: 'stop', days: 0.5 }]);
    eq(iss.options[0].consequences[0], 'Construction does no work for 0.5 workdays (2 Jobs active).');
    eq(E.rate(s, A, 'construction', A.h[0]), 0, 'stopped (and slowed: just stopped)');
    eq(E.stopBy(s, 'construction'), 'Test issue');
    const f = E.followUpView(s, 'A'); eq(f.available, false); eq(f.reason, 'Test issue: Construction does no work now.');
    eq(E.rate(s, E.jobById(s, 'C'), 'design', E.jobById(s, 'C').cur) > 0, true, 'other milestones work');
    E.syncClock(s, T0 + 0.6 * D(s)); near(E.rate(s, A, 'construction', A.h[0]), r0 * 0.4, 'the stop ended', 1e-12);
    E.syncClock(s, T0 + 1.1 * D(s)); near(E.rate(s, A, 'construction', A.h[0]), r0 * 0.8, 'the first slow ended', 1e-12);
    // slot: -1 for its days, marked with its issue (it carries over the week's end); 'week' slows end with the week.
    const t = fxGame();
    fxRun(t, 'construction', null, [{ type: 'slot', add: -2, days: 1 }]);
    eq(E.stageSlots(t, 'construction'), 3); eq(t.tempMods[0].issueId, 'ISS-W13-1');
    fxRun(t, 'design', 'C', [{ type: 'slow', pct: 30, days: 'week' }]);
    const m = t.tempMods.find(function (x) { return x.stage === 'design'; });
    eq(m.week + ' ' + (m.untilAbs === t.week * E.weekMs(t)), 'true true', 'for the rest of the week');
  });

  test('issues v2: an issue\'s slot, slow and stop carry over the week\'s end and Start Year (spec 10.1); a slow for the rest of the week does not', function () {
    const s = fxGame();
    E.syncClock(s, T0 + 4 * D(s));
    s.issue = E.buildIssue(s, fxTpl('construction', [{ type: 'slot', add: -1, days: 2 }, { type: 'slow', pct: 50, days: 1.5 }, { type: 'stop', stage: 'design', days: 3 }, { type: 'slow', stage: 'ce', pct: 50, days: 'week' }]), E.jobById(s, 'A'));
    E.resolveIssue(s, 0, T0 + 4 * D(s));
    E.syncClock(s, T0 + W(s)); eq(s.phase, 'friday');
    eq(s.tempMods.map(function (x) { return x.stage + ':' + Math.round(x.leftMs / D(s) * 100) / 100; }).join(), 'construction:1,construction:0.5,design:2', 'workdays left at Friday close (the week-only slow ended with it)');
    eq(E.endWeek(s).ok, true);
    if (s.phase === 'draft') { s.draft.offered = [PLAIN_PICK[0]]; pickAny(s); }
    s.config.issues.chance = 0; s.nextIssuePlan = null;
    E.startWeek(s, T0);
    eq(s.tempMods.map(function (x) { return x.stage + ':' + Math.round((x.untilAbs - (s.week - 1) * E.weekMs(s)) / D(s) * 100) / 100; }).join(), 'construction:1,construction:0.5,design:2', 'next week: the days they had left');
    eq(E.stageSlots(s, 'construction'), 4); eq(E.stopBy(s, 'design'), 'Test issue');
    E.syncClock(s, T0 + 0.6 * D(s)); eq(E.issueSpeed(s, 'construction'), 1, 'the slow ended half a workday in');
    // Start Year keeps them the same way (and drops a week-only one).
    const y = shortYear([1100, 1000, 1300, 900, 1000, 1000, 1200, 1000, 1000, 1000, 1000, 1500], 10);
    y.tempMods = [{ stage: 'design', speed: 0, untilAbs: 1, issueId: 'ISS-W48-9', title: 'Ice', leftMs: D(y) },
      { stage: 'ce', speed: 0.5, untilAbs: 1, issueId: 'ISS-W48-9', title: 'Ice', week: true, leftMs: D(y) }, { stage: 'ce', add: -1, untilAbs: 1, leftMs: D(y) }];
    eq(E.startNextYear(y).ok, true);
    eq(y.tempMods.map(function (x) { return x.stage + ':' + x.issueId; }).join(), 'design:ISS-W48-9', 'only the carried issue effect');
  });

  test('issues v2 send-backs (spec 4.2): Construction -> Design -> Permitting -> Construction with its housings as they were; Construction -> Permitting -> Construction; a Job with no permit skips Permitting', function () {
    const mk = function (permit) {
      const s = abGame([jd({ id: 'K', housings: 2, permit: permit, work: { design: 2, permit: 1, construction: 3 } }), jd({ id: 'L', housings: 1, work: { construction: 9 } })], [], { slots: { construction: 2 } });
      place(s, 'K', 'construction', 3); place(s, 'L', 'construction', 9);
      E.startWeek(s, T0); E.syncClock(s, T0 + 0.5 * D(s));
      return s;
    };
    let s = mk(true), K = E.jobById(s, 'K');
    const had = K.h.map(function (h) { return h.progress; });
    assert(had[0] > 0 && K.h[1].active, 'K worked on two housings');
    let iss = fxRun(s, 'construction', 'K', [{ type: 'sendBack', to: 'design' }]);
    eq(iss.options[0].consequences[0], 'Goes back to Design for a redo (+1 workday), then Permitting (+0.4 workdays), then back to Construction where it left off.');
    eq(K.stage + ' ' + K.cur.work + ' ' + K.redo.permit, 'design 1 0.4', 'Design redo 35% of 2, at least 1 workday (Step 3); Permitting 40% of 1 waits');
    eq([K.sentBack, K.backFrom, K.backTo, K.backVisit].join(), '1,construction,design,design');
    eq(K.parked.construction.h.map(function (h) { return h.progress + ':' + h.active; }).join(), had.map(function (p) { return p + ':false'; }).join(), 'its housings parked as they were');
    eq(E.jobById(s, 'L').h[0].active, true, 'the slots it freed go to the queue');
    const seen = [];
    for (let t = T0 + 0.5 * D(s); t < T0 + 3 * D(s) && K.stage !== 'construction'; t += D(s) / 40) { E.syncClock(s, t); if (seen[seen.length - 1] !== K.stage) seen.push(K.stage); }
    eq(seen.join('>'), 'design>permit>construction');
    eq(K.backVisit, undefined, 'the visit mark ends as it leaves Design');
    eq(K.h.map(function (h) { return h.work; }).join(), '3,3', 'Construction resumes with its own work');
    assert(K.h[0].progress >= had[0] - 1e-9, 'and its progress');
    eq(K.parked, undefined); eq(K.redo, undefined);
    // To Permitting: 60% of its Permitting work, then back (front of the queue), with later Construction work on it.
    s = mk(true); K = E.jobById(s, 'K');
    iss = fxRun(s, 'construction', 'K', [{ type: 'sendBack', to: 'permit' }, { type: 'later', stage: 'construction', days: 1 }]);
    eq(iss.options[0].consequences[0], 'Goes back to Permitting for a new permit (+0.6 workdays), then back to Construction where it left off.');
    eq(K.stage + ' ' + K.cur.work, 'permit 0.6');
    for (let t = T0 + 0.5 * D(s); t < T0 + 2 * D(s) && K.stage !== 'construction'; t += D(s) / 40) E.syncClock(s, t);
    eq(K.stage, 'construction'); eq(K.h[0].work, 4, 'the later day on its first unfinished housing'); eq(K.h[1].work, 3);
    // No permit needed: Design, then straight back to Construction.
    s = mk(false); K = E.jobById(s, 'K');
    iss = fxRun(s, 'construction', 'K', [{ type: 'sendBack', to: 'design' }]);
    eq(iss.options[0].consequences[0], 'Goes back to Design for a redo (+1 workday), then back to Construction where it left off.');
    eq(K.redo, undefined, 'no Permitting work waits');
    const seen2 = [];
    for (let t = T0 + 0.5 * D(s); t < T0 + 2 * D(s) && K.stage !== 'construction'; t += D(s) / 40) { E.syncClock(s, t); if (seen2[seen2.length - 1] !== K.stage) seen2.push(K.stage); }
    eq(seen2.join('>'), 'design>construction');
  });

  test('issues v2 send-backs: the Design shield and Post-Mortem cut the redo, Paperless Filing speeds any Design redo (spec 10.6), Billable Revisions pays', function () {
    const k = abGame([jd({ id: 'K', housings: 1, permit: true, work: { design: 4, permit: 1, construction: 3 } })], []);
    k.equipped = [{ familyId: 'design-reworkShield', rarity: 'B' }, { familyId: 'permit-billable', rarity: 'B' }];
    ownPath(k, 'permit-paperless-filing'); k.tree.levels['permit-paperless-filing'] = 2;
    place(k, 'K', 'construction', 3); E.startWeek(k, T0);
    const tpl = fxTpl('construction', [{ type: 'sendBack', to: 'design' }]);
    const w = E.sendBackWork(k, E.jobById(k, 'K'), E.buildIssue(k, tpl, E.jobById(k, 'K')).options[0].effects[0]);
    const fast = E.buildIssue(k, tpl, E.jobById(k, 'K')).options[0].effects[0].fast;
    assert(fast > 0, 'Paperless Filing\'s faster redo on a Construction send-back');
    k.tree.flags['postMortem:construction'] = true;
    const half = E.buildIssue(k, tpl, E.jobById(k, 'K')).options[0].effects[0];
    eq(half.scale, 0.5, 'Post-Mortem: half the redo');
    near(E.sendBackWork(k, E.jobById(k, 'K'), half).design, Math.round(0.35 * 4 * 0.5 * 0.6 / (1 + fast / 100) * 10) / 10, 'half of it', 1e-9);
    delete k.tree.flags['postMortem:construction'];
    near(w.design, Math.round(0.35 * 4 * 0.6 / (1 + fast / 100) * 10) / 10, 'redo: 35% x the Design shield / (1 + Paperless %)', 1e-9);
    // Step 3 (Balance): the redo is at least 1 workday before the shield and the cuts (35% of 2 = 0.7 -> 1).
    const small = E.jobById(k, 'K'), dw = small.work.design; small.work.design = 2;
    near(E.sendBackWork(k, small, half).design, Math.round(1 * 0.5 * 0.6 / (1 + fast / 100) * 10) / 10, 'the floor, then half, the shield and Paperless', 1e-9);
    near(E.sendBackWork(k, small, { type: 'sendBack', to: 'design' }).design, 0.6, 'the floor x the shield (60%)', 1e-9);
    small.work.design = dw;
    fxRun(k, 'construction', 'K', [{ type: 'sendBack', to: 'design' }]);
    E.syncClock(k, T0 + W(k)); E.endWeek(k);
    eq(k.settlements[0].weeklyBonuses.find(function (b) { return b.cardId === 'permit-billable'; }).reason, 'Sent back', 'Billable Revisions pays on any send-back');
  });

  test('issues v2: an issue that can send its Job back to Permitting only lands on a Job that needed a permit (spec 10.10); milestone-wide issues draw no Job', function () {
    const tpl = fxTpl('construction', [{ type: 'delay', days: 1 }], [{ type: 'sendBack', to: 'permit' }], { id: 'test-co5' });
    const s = E.createGame(testCfg([jd({ id: 'N', work: { construction: 9 } }), jd({ id: 'P', permit: true, work: { construction: 9 } })], { issues: { at: 0.2, templates: [] }, slots: { construction: 3 } }));
    s.config.issues.templates = [tpl];
    ['N', 'P'].forEach(function (id) { place(s, id, 'construction', 9); });
    for (let i = 0; i < 8; i++) {
      const g = clone(s); g.rng.issues = 1000 + i; E.startWeek(g, T0);
      for (let t = T0; t <= T0 + W(g) && !g.issue; t += D(g) / 20) E.syncClock(g, t);
      eq(g.issue && g.issue.jobId, 'P', 'only the Job with a permit');
    }
    const none = clone(s); E.jobById(none, 'P').permitRequired = false; E.startWeek(none, T0); E.syncClock(none, T0 + W(none));
    eq(none.issue, null, 'no Job needed a permit: it waits, then is called off');
    eq(none.weekPlan.off && none.weekPlan.off.why, 'noJob');
    const wide = clone(s); wide.config.issues.templates = [fxTpl('construction', [{ type: 'stop', days: 0.5 }], [], { id: 'test-wide', shape: 'wide' })];
    E.startWeek(wide, T0); for (let t = T0; t <= T0 + W(wide) && !wide.issue; t += D(wide) / 20) E.syncClock(wide, t);
    eq(wide.issue.jobId + ' ' + wide.issue.wide + ' ' + wide.issue.housing, 'null true null', 'milestone-wide: no Job');
    const n = PM.sheet.notes({ issue: { jobId: null, milestone: 'Construction', title: 'Ice storm' } });
    eq(n[0].text, 'OPEN ISSUE IN CONSTRUCTION: ICE STORM. CLOCK STOPPED.');
    eq(PM.sheet.notes({ issue: { jobId: 'K1', milestone: 'Construction', title: 'Locate miss' } })[0].text, 'OPEN ISSUE ON K1: LOCATE MISS. CLOCK STOPPED.');
  });

  test('issues v2: a bonus effect pays at the settlement ("Risky win · <issue>"); a free issue keeps it; the autoplay values every kind', function () {
    const s = fxGame();
    s.issue = E.buildIssue(s, fxTpl('construction', [], []), E.jobById(s, 'A'));
    s.issue.options[1].success.effects = [{ type: 'bonus', size: 'M' }]; s.issue.options[1].chance = 1; delete s.issue.options[1].same;
    eq(E.describeEffect(s, s.issue, { type: 'bonus', size: 'M' }), 'Pays 60 bonus passings.');
    E.resolveIssue(s, 1, T0);
    E.syncClock(s, T0 + W(s));
    const set = E.endWeek(s).settlement, b = set.weeklyBonuses.find(function (x) { return x.issue === 'test-fx'; });
    eq(b.label + ' | ' + b.amount + ' | ' + b.reason, 'Risky win · Test issue +60 | 60 | Risky roll won');
    eq(PM.scoring.bonusBySource(set).signOff >= 60, true, 'counted with the milestones\' bonus passings');
    // The autoplay's costs (step 6b), in Construction workdays: a day elsewhere counts less (Activation 0.1, x 0.7 for later work).
    const t = fxGame(), A = E.jobById(t, 'A');
    t.issue = E.buildIssue(t, fxTpl('construction', []), A);
    const c = function (e) { return Math.round(AP.effectsCost(E, t, t.issue, [e]) * 1000) / 1000; };
    eq([c({ type: 'delay', days: 1 }), c({ type: 'everyHousing', days: 1 }), c({ type: 'every', days: 1 }), c({ type: 'slot', add: -1, days: 2 }),
      c({ type: 'slow', pct: 50, days: 2 }), c({ type: 'stop', days: 1 }), c({ type: 'passings', pct: -10 }), c({ type: 'bonus', size: 'L' }),
      c({ type: 'later', stage: 'activation', days: 1, perHousing: true })].join(), '1,3,2,1.8,7.5,7.5,0.357,-0.8,0.21', 'delay, everyHousing x3, every x2 Jobs, slot, slow and stop (5 housings being worked on x 1.5), passings, bonus, later per housing');
    const w = E.sendBackWork(t, A, { type: 'sendBack', to: 'design' });
    eq(w.permit, 0, 'no permit: no Permitting work');
    eq(c({ type: 'sendBack', to: 'design' }), Math.round((w.design * 0.25 + 0.1) * 1000) / 1000, 'a send-back: its real redo at Design\'s weight, plus a short wait');
  });

  test('issues v2 step 6: the autoplay weighs Risky against Safe on every issue of all five milestones; always Safe, always Risky and a covered issue', function () {
    const seen = {};
    PM.config.issues.templates.forEach(function (t) {
      const g = atStage(t.stage), s = g.s || g;
      const job = E.stageJobs(s, t.stage)[0];
      s.issue = E.buildIssue(s, t, t.shape === 'wide' ? null : job);
      const o = s.issue.options, set = function (safe, chance, win, loss) { o[0].effects = safe; o[1].chance = chance; o[1].success.effects = win; o[1].failure.effects = loss; return AP.issueChoice(E, s, 'cheap'); };
      eq(AP.issueChoice(E, s, 'cheap'), AP.issueCost(E, s, o[1]) < AP.issueCost(E, s, o[0]) ? 1 : 0, t.id + ': its own choice is the lower cost');
      eq(AP.issueChoice(E, s, 'A') + ' ' + AP.issueChoice(E, s, 'risky'), '0 1', t.id);
      if (seen[t.stage]) return;
      seen[t.stage] = 1;
      const d = function (n) { return [{ type: 'delay', days: n }]; };
      eq(set(d(1), 0.5, [], d(1.5)), 1, t.stage + ': a good bet is taken');
      eq(set(d(0.5), 0.5, [], d(1.5)), 0, t.stage + ': a bad one is not');
      eq(set(d(0.5), 0.5, [{ type: 'bonus', size: 'W' }], d(1.5)), 1, t.stage + ': unless the Risky bonus makes up for it');
      eq(set(d(1), 0.5, [], [{ type: 'stop', days: 3 }]), 0, t.stage + ': a stopped milestone counts');
      eq(set(d(1), 0.5, [], [{ type: 'slow', pct: 100, days: 3 }]), 0, t.stage + ': a slowed one too');
      eq(set(d(0.5), 0.5, [], [{ type: 'slot', add: -1, days: 4 }]), 0, t.stage + ': and a lost slot');
      if (job && ['permit', 'construction'].indexOf(t.stage) >= 0 && t.shape !== 'wide') eq(set(d(0.1), 0.5, [], [{ type: 'sendBack', to: 'design' }]), 0, t.stage + ': and a send-back (its redo and a short wait)');
      s.issue.covered = { by: 'x', card: null, pay: 0 };
      eq(AP.issueChoice(E, s, 'risky') + ' ' + AP.issueChoice(E, s, 'cheap'), '0 0', 'a covered issue has nothing to weigh');
    });
    eq(Object.keys(seen).length, 5, 'all five milestones');
  });

  test('save (Build 18 step 2): an open issue in a Build 17 save keeps its options in the new effect kinds and resolves as it said; a Step 1 save\'s templates get them too', function () {
    const s = issueGame(['permit-drawings'], [jd({ id: 'P', permit: true, work: { design: 2, permit: 2 } })], null, 0.2);
    E.syncClock(s, T0 + W(s) / 2); assert(s.issue, 'an issue');
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 8; e.build = '17'; e.run.build = '17';
    const iss = e.state.issue;
    iss.divertJobId = null; delete iss.otherJobId;
    iss.options[0].effects = [{ type: 'addWork', days: 1.5 }];
    iss.options[1].failure.effects = [{ type: 'reworkTo', stage: 'design', days: 0.5, permitFactor: 1, keep: 0.5 }];
    iss.options[1].success.effects = [{ type: 'tempSlots', stage: 'permit', add: -1, days: 1 }, { type: 'passingsPct', pct: -5 }, { type: 'addLaterWork', stage: 'construction', days: 1 }];
    e.state.config.issues.templates.forEach(function (t) { t.options[0].effects = [{ type: 'addWork', scope: 'allHousings', days: 1 }]; });
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason);
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(JSON.stringify(L.issue.options[0].effects), '[{"type":"delay","days":1.5}]');
    eq(JSON.stringify(L.issue.options[1].failure.effects), '[{"type":"sendBack","to":"design","redoDays":0.5,"keep":0.5}]', 'the old fixed redo kept');
    eq(JSON.stringify(L.issue.options[1].success.effects), '[{"type":"slot","stage":"permit","add":-1,"days":1},{"type":"passings","pct":-5},{"type":"later","stage":"construction","days":1,"perHousing":true}]');
    eq(L.issue.otherJobId + ' ' + ('divertJobId' in L.issue), 'null false');
    eq(L.config.issues.templates[0].options[0].effects[0].type, 'delay', 'a Build 17 save takes this build\'s templates');
    const P = E.jobById(L, 'P'); P.cur.progress = 1;
    L.issue.options[1].chance = 0; L.phase = 'running'; L.paused = false;
    E.resolveIssue(L, 1, 0);
    eq(P.stage + ' ' + P.cur.work + ' ' + P.permitKept, 'design 0.5 0.5', 'resolves as it said: 0.5 workday of redo, half the progress kept');
    // A version 9 save from step 1 (the old kinds in its templates) gets the new kinds as it loads.
    const e9 = asV9(s);
    e9.state.config.issues.templates.forEach(function (t) { t.options[0].effects = [{ type: 'addWork', scope: 'allHousings', days: 1 }]; });
    e9.state.issue.options[0].effects = [{ type: 'divert', days: 1 }]; e9.state.issue.divertJobId = 'P'; delete e9.state.issue.otherJobId;
    const p9 = PM.save.parseSave(JSON.stringify(e9));
    eq(p9.ok, true, p9.reason); eq(p9.migrated, true);
    const L9 = PM.save.loadEnvelope(p9.envelope, 0).state;
    eq(L9.config.issues.templates[0].options[0].effects[0].type, 'everyHousing');
    eq(JSON.stringify(L9.issue.options[0].effects) + ' ' + L9.issue.otherJobId, '[{"type":"other","days":1,"raw":true}] P', 'an open divert stays unshielded');
  });
  // 18.0's rounding: every amount an issue shows has at most one decimal, is what is applied, and is never 0.
  test('issues v2 step 7: issue amounts are shown and applied to one decimal, never 0 unless covered; an issue open in an older save keeps its numbers', function () {
    const game = function (id, cut) {
      const t = PM.config.issues.templates.find(function (x) { return x.id === id; }), s = perIssueGame([]), job = E.jobById(s, toIssue(s).jobId);
      // Every milestone's rework shield, at an awkward share.
      s.config.stages.forEach(function (st) { hold(s, st.id + '-reworkShield', 'C'); });
      s.config.cardFamilies.forEach(function (d) { if (/-reworkShield$/.test(d.id)) d.tiers.C = cut; });
      return { s: s, t: t, job: job };
    };
    let amounts = 0;
    PM.config.issues.templates.filter(function (t) { return t.stage === 'permit'; }).forEach(function (t) {
      [8, 37, 54, 97].forEach(function (cut) {
        const g = game(t.id, cut), issue = E.buildIssue(g.s, g.t, t.shape === 'wide' ? null : g.job);
        eq(issue.tenths, true);
        issue.options.forEach(function (o) {
          const lines = (o.kind === 'risky' ? o.success.consequences.concat(o.failure.consequences) : o.consequences).join(' ');
          (lines.match(/[+-]?\d+(\.\d+)? workdays?/g) || []).forEach(function (m) {
            const n = Math.abs(parseFloat(m)); amounts++;
            assert(n >= 0.1 && Math.abs(n * 10 - Math.round(n * 10)) < 1e-9 && !/\.0 /.test(m) && (n === 1) === / workday$/.test(m), t.id + ' at ' + cut + '%: "' + m + '" in ' + lines);
          });
        });
      });
    });
    assert(amounts > 100, amounts + ' amounts read');
    // The work added is the number in the line: 3 workdays, 8% off = 2.76, shown and applied as 2.8. 97% off: 0.09, so 0.1.
    [[3, 8, 2.8], [4, 8, 3.7], [1, 54, 0.5], [3, 97, 0.1], [3, 100, 0], [2, 50, 1]].forEach(function (c) {
      const g = game('permit-drawings', c[1]), s = g.s, w = g.job.cur.work;
      s.config.issues.templates[0].options[0] = { kind: 'safe', label: 'X', effects: [{ type: 'delay', days: c[0] }] };
      s.issue = E.buildIssue(s, s.config.issues.templates[0], g.job);
      eq(s.issue.options[0].consequences[0], '+' + E.dayCount(c[2]) + ' of Permitting work · Resubmittal Kit');
      E.resolveIssue(s, 0, T0);
      near(g.job.cur.work - w, c[2], c[0] + ' workdays, ' + c[1] + '% off', 1e-9);
    });
    // The same issue open in a save from before the rounding (no mark): 2.76 shown, 2.76 applied, through a save and a load.
    const g = game('permit-drawings', 8), s = g.s, w = g.job.cur.work;
    s.config.issues.templates[0].options[0] = { kind: 'safe', label: 'X', effects: [{ type: 'delay', days: 3 }] };
    s.issue = E.buildIssue(s, s.config.issues.templates[0], g.job);
    delete s.issue.tenths; s.issue.options[0].consequences = ['+2.76 workdays of Permitting work.'];
    const p = PM.save.parseSave(saveText(s)); eq(p.ok, true, p.reason);
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(L.issue.options[0].consequences[0], E.describeEffect(L, L.issue, L.issue.options[0].effects[0]), 'the old number, still');
    L.phase = 'running'; L.paused = false; E.resolveIssue(L, 0, 0);
    near(E.jobById(L, g.job.id).cur.work - w, 2.76, 'and it is what is applied', 1e-9);
  });
  // ---------- Issues v2, step 3: the content and the Risky rule ----------
  const IDS_18 = ['ce-survey-gap', 'ce-node-conflict', 'ce-license-lapsed', 'ce-engineer-pulled', 'ce-file-format', 'ce-address-count',
    'design-row-conflict', 'design-reviewer-out', 'design-overnight-questions', 'design-holiday-overseas', 'design-old-base-map', 'design-remote-desktop', 'design-three-redlines',
    'permit-drawings', 'permit-traffic-plan', 'permit-missed-permit', 'permit-pole-owner', 'permit-pole-loading', 'permit-new-checklist', 'permit-railroad', 'permit-trees-first', 'permit-wetland', 'permit-work-hours',
    'cons-crew-no-show', 'cons-locate-miss', 'cons-not-my-property', 'cons-property-manager', 'cons-phantom-bore', 'cons-missing-power', 'cons-bad-cable', 'cons-no-entry',
    'cons-paved-over', 'cons-field-mismatch', 'cons-late-locates', 'cons-cross-bore', 'cons-mud-in-yard', 'cons-collapsed-duct', 'cons-fresh-driveway', 'cons-backordered-cable',
    'act-window-missed', 'act-light-levels', 'act-no-ports', 'act-missing-device', 'act-node-down', 'act-core-router', 'act-provisioning-down', 'act-landscaper', 'act-no-splicers', 'act-labels-missing',
    'cal-holiday-closure', 'cal-budget-freeze', 'cal-summer-vacations', 'cal-weight-limits',
    'wx-ice-storm', 'wx-atmospheric-river', 'wx-heat-wave', 'wx-wildfire-smoke', 'wx-windstorm', 'wx-snow-day',
    'fun-badger', 'fun-overflow', 'fun-november-wave', 'fun-goose', 'fun-fish-friday', 'fun-coffee-machine', 'fun-reply-all', 'fun-squirrels', 'fun-drone-tree', 'fun-retirement-party',
    'fun-knocking-vault', 'fun-rack-spider', 'fun-parade', 'fun-wrong-scale', 'fun-wasps', 'fun-printer-jam', 'fun-clocks-changed', 'fun-keys-in-truck', 'fun-fire-drill', 'fun-lost-translation',
    'fun-pottery', 'fun-woodpecker', 'fun-beavers', 'fun-back-scratcher', 'fun-team-building'];
  const tpl18 = function (id) { return PM.config.issues.templates.find(function (t) { return t.id === id; }); };

  test('issues v2 step 3: the 84 issues of the spec with Step 0\'s ids (the 10 existing ids kept); kinds, months, shapes; only Crew no-show keeps a fallback', function () {
    const T = PM.config.issues.templates;
    eq(T.map(function (t) { return t.id; }).join(), IDS_18.join(), 'the ids, in the spec\'s order');
    ['ce-survey-gap', 'ce-node-conflict', 'design-row-conflict', 'design-reviewer-out', 'permit-drawings', 'permit-traffic-plan', 'cons-crew-no-show', 'cons-locate-miss', 'act-window-missed', 'act-light-levels']
      .forEach(function (id) { assert(tpl18(id), id + ' kept'); });
    const count = function (f) { return T.filter(f).length; };
    eq([count(function (t) { return t.kind === 'fun'; }), count(function (t) { return t.kind === 'weather'; }), count(function (t) { return t.kind === 'calendar'; }), count(function (t) { return !t.kind; })].join(), '25,6,4,49', 'fun, weather, calendar, milestone');
    eq(['ce', 'design', 'permit', 'construction', 'activation'].map(function (st) { return count(function (t) { return !t.kind && t.stage === st; }); }).join(), '6,7,10,16,10', 'the milestone issues');
    eq(count(function (t) { return t.shape === 'wide'; }), 25, 'milestone-wide: 6 milestone issues, the 4 calendar, the 6 weather, 9 fun');
    T.filter(function (t) { return t.kind === 'weather' || t.kind === 'calendar'; }).forEach(function (t) { eq(t.shape, 'wide', t.id + ' is milestone-wide'); assert(t.months && t.months.length, t.id + ' has months'); });
    eq(JSON.stringify(['wx-ice-storm', 'wx-atmospheric-river', 'wx-heat-wave', 'wx-wildfire-smoke', 'wx-windstorm', 'wx-snow-day', 'cal-holiday-closure', 'cal-budget-freeze', 'cal-summer-vacations', 'cal-weight-limits',
      'fun-november-wave', 'fun-goose', 'fun-knocking-vault', 'fun-parade', 'fun-wasps', 'fun-clocks-changed'].map(function (id) { return tpl18(id).months; })),
      '[[12,1,2],[10,11,12,1,2,3,4],[6,7,8],[7,8,9],[10,11,12,1,2,3],[1,2],[12],[11,12],[7,8],[3,4],[11],[3,4,5],[10],[6,7],[5,6,7,8,9],[3,11]]', 'months');
    eq(count(function (t) { return t.months && !(t.kind === 'weather' || t.kind === 'calendar' || t.kind === 'fun'); }), 0, 'no months on a milestone issue');
    eq(T.filter(function (t) { return t.options[1].fallback || t.options[1].requires; }).map(function (t) { return t.id; }).join(), 'cons-crew-no-show', 'one fallback (spec 2.3)');
    eq(JSON.stringify(tpl18('cons-crew-no-show').options[1].requires), '{"otherActive":true}');
    eq(JSON.stringify(tpl18('fun-retirement-party').options[1].failure.effects), '[{"type":"stop","days":1},{"type":"every","days":0.75}]', 'Step 4: Permitting stops 1 day, plus +0.75 day on every active Permitting Job');
    eq(JSON.stringify(tpl18('cons-phantom-bore').options[0].effects), '[{"type":"sendBack","to":"permit"},{"type":"later","stage":"construction","days":4,"perHousing":true}]', 'The bore that wasn\'t: Safe back to Permitting, +4 days a housing when it returns');
  });

  test('issues v2 step 3: no issue title, text, option label or outcome label uses a plant-map word or "stage" / "milestone credit" (spec 10.16)', function () {
    const bad = /\b(taps?|tapped|tapping|amplifiers?|splitters?|fiber[ -]nodes?|legs?|terminators?|end[ -]of[ -]line|plant[ -]maps?|stages?|milestone[ -]credits?)\b/i, hits = [];
    PM.config.issues.templates.forEach(function (t) {
      const words = [t.title, t.text];
      t.options.forEach(function (o) {
        words.push(o.label);
        [o, o.fallback].forEach(function (u) { if (u && u.success) words.push(u.label, u.success.label, u.failure.label); });
      });
      words.forEach(function (w) { const m = bad.exec(w || ''); if (m) hits.push(t.id + ': ' + m[0]); });
    });
    eq(hits.join(', '), '', 'issue words with a forbidden word');
    // Every issue's lines as the player reads them (built on a board with Jobs everywhere) pass too.
    const s = abGame(['ce', 'design', 'permit', 'construction', 'activation'].map(function (st, i) { return jd({ id: 'J' + i, housings: 2, permit: true }); }), []);
    ['ce', 'design', 'permit', 'construction', 'activation'].forEach(function (st, i) { place(s, 'J' + i, st, 3); });
    E.startWeek(s, T0);
    PM.config.issues.templates.forEach(function (t) {
      const issue = E.buildIssue(s, t, t.shape === 'wide' ? null : E.jobById(s, 'J' + ['ce', 'design', 'permit', 'construction', 'activation'].indexOf(t.stage)));
      issue.options.forEach(function (o) { o.consequences.forEach(function (c) { const m = bad.exec(c); if (m) hits.push(t.id + ' line: ' + m[0]); }); });
    });
    eq(hits.join(', '), '', 'issue lines with a forbidden word');
  });

  test('issues v2 step 3: the Risky rule (spec 3): a win pays its bonus (S 40, M 60, L 80, W 160) on top of its effects; the chance always rounded, 80% cap; the outcome keeps the deciding roll\'s chance', function () {
    const s = abGame(['ce', 'design', 'permit', 'construction', 'activation'].map(function (st, i) { return jd({ id: 'J' + i, housings: 2, permit: true }); }), []);
    ['ce', 'design', 'permit', 'construction', 'activation'].forEach(function (st, i) { place(s, 'J' + i, st, 3); });
    E.startWeek(s, T0);
    const job = function (t) { return t.shape === 'wide' ? null : E.jobById(s, 'J' + ['ce', 'design', 'permit', 'construction', 'activation'].indexOf(t.stage)); };
    const SIZE = { S: 40, M: 60, L: 80, W: 160 };
    PM.config.issues.templates.forEach(function (t) {
      const o = E.buildIssue(s, t, job(t)).options[1], want = SIZE[t.options[1].bonus];
      const pay = o.success.effects.filter(function (e) { return e.type === 'bonus'; });
      eq(JSON.stringify(pay), JSON.stringify([{ type: 'bonus', size: t.options[1].bonus }]), t.id + ': one bonus on the win');
      eq(o.success.effects.length, t.options[1].success.effects.length + 1, t.id + ': its listed effects plus the bonus');
      assert(o.success.consequences[o.success.consequences.length - 1].indexOf('Pays ' + want + ' bonus passings.') === 0, t.id + ': ' + o.success.consequences.join(' '));
      eq(o.failure.effects.some(function (e) { return e.type === 'bonus'; }), false, t.id + ': none on a loss');
    });
    // Won: the bonus is paid at the settlement as the issue's line.
    const w = tpl18('wx-ice-storm');
    s.issue = E.buildIssue(s, w, null); s.issue.options[1].chance = 1;
    eq(E.resolveIssue(s, 1, T0).outcome.success, true);
    eq(JSON.stringify(s.issuePay), '[{"templateId":"wx-ice-storm","title":"Ice storm","amount":160,"win":true}]', 'W: 160');
    // Always rounded, even with nothing raising it (oddity 6); the 80% cap.
    const odd = clone(tpl18('ce-survey-gap')); odd.options[1].chance = 0.4537;
    eq(E.buildIssue(s, odd, E.jobById(s, 'J0')).options[1].chance, 0.45, '45.37% shows and rolls as 45%');
    // The outcome keeps the chance of the roll that decided it (the toast shows it): a plain roll, its own.
    s.issue = E.buildIssue(s, tpl18('ce-survey-gap'), E.jobById(s, 'J0'));
    eq(E.resolveIssue(s, 1, T0).outcome.chance, 0.45, 'a plain roll: the option\'s chance');
  });

  test('issues v2 step 3: a slow that starts later ("stops for 1 day, then 40% slower for 1 day"), across the week\'s end too; later Permitting work only on a Job that needs a permit', function () {
    const s = abGame([jd({ id: 'C', work: { ce: 9 } }), jd({ id: 'K', work: { ce: 9 } })], []);
    place(s, 'C', 'ce', 9); place(s, 'K', 'ce', 9); E.startWeek(s, T0);
    // License lapsed with a 1-day stop, then a 1-day slow (its own loss is 2 and 2 since step 6b).
    const lapsed = clone(tpl18('ce-license-lapsed')); lapsed.options[1].failure.effects = [{ type: 'stop', days: 1 }, { type: 'slow', pct: 40, days: 1, after: 1 }];
    s.issue = E.buildIssue(s, lapsed, null);
    eq(s.issue.options[1].failure.consequences.join(' '), 'Capacity Engineering does no work for 1 workday (2 Jobs active). Then Capacity Engineering works 40% slower for 1 workday.');
    s.issue.options[1].chance = 0; E.resolveIssue(s, 1, T0);
    E.syncClock(s, T0 + 0.5 * D(s)); eq(E.issueSpeed(s, 'ce'), 0, 'day 1: stopped'); eq(E.stopBy(s, 'ce'), 'License lapsed');
    E.syncClock(s, T0 + 1.5 * D(s)); near(E.issueSpeed(s, 'ce'), 0.6, 'day 2: 40% slower'); eq(E.stopBy(s, 'ce'), null);
    E.syncClock(s, T0 + 2.5 * D(s)); eq(E.issueSpeed(s, 'ce'), 1, 'then as usual');
    // On a Thursday afternoon: the stop runs to Friday's end and half into next week; the slow follows it.
    const t = abGame([jd({ id: 'C', work: { ce: 30 } })], []); place(t, 'C', 'ce', 30); E.startWeek(t, T0);
    E.syncClock(t, T0 + 4.5 * D(t));
    t.issue = E.buildIssue(t, lapsed, null); t.issue.options[1].chance = 0; E.resolveIssue(t, 1, T0 + 4.5 * D(t));
    E.syncClock(t, T0 + W(t)); eq(t.phase, 'friday'); eq(E.endWeek(t).ok, true);
    if (t.phase === 'draft') { t.draft.offered = [PLAIN_PICK[0]]; pickAny(t); }
    t.config.issues.chance = 0; t.nextIssuePlan = null; E.startWeek(t, T0);
    const wk = (t.week - 1) * E.weekMs(t);
    t.simMs = 0.25 * D(t); eq(E.issueSpeed(t, 'ce'), 0, 'next week: the stop\'s half day left');
    t.simMs = 0.75 * D(t); near(E.issueSpeed(t, 'ce'), 0.6, 'then the slow');
    t.simMs = 1.6 * D(t); eq(E.issueSpeed(t, 'ce'), 1, 'and done');
    assert(t.tempMods.some(function (m) { return Math.abs(m.fromAbs - wk - 0.5 * D(t)) < 1; }), 'the slow\'s start carried with it');
    // Later Permitting work needs a permit (Three sets of redlines with the loss it had in step 3).
    const red = clone(tpl18('design-three-redlines')); red.options[1].failure.effects = [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'permit', days: 1 }];
    const r = abGame([jd({ id: 'P', permit: true, work: { design: 5 } }), jd({ id: 'N', work: { design: 5 } })], []);
    place(r, 'P', 'design', 5); place(r, 'N', 'design', 5); E.startWeek(r, T0);
    const lossOf = function (id) { r.issue = E.buildIssue(r, red, E.jobById(r, id)); const l = r.issue.options[1].failure.consequences.join(' '); r.issue.options[1].chance = 0; E.resolveIssue(r, 1, T0); return l; };
    eq(lossOf('P'), '+1.5 workdays of Design work. +1 workday of Permitting work later.'); eq(E.jobById(r, 'P').extra.permit, 1, 'a permit Job: +1 later');
    eq(lossOf('N'), '+1.5 workdays of Design work. No Permitting work later: this Job needs no permit.'); eq(E.jobById(r, 'N').extra.permit || 0, 0, 'no permit: none');
  });

  // ---------- Issues v2, step 4: cards and tree ----------
  test('issues v2 step 4: a covered issue (Crew on Standby; tree Standby Crew) is one card, no roll, no ability, CLEARED; it pays "Covered · <issue> · <card>" and counts as covered', function () {
    const s = abGame([jd({ id: 'K', housings: 2, work: { construction: 5 } }), jd({ id: 'L', housings: 2, work: { construction: 5 } })], ['emergency-locate'], { slots: { construction: 4 } });
    equipAll(s, ['emergency-locate']); place(s, 'K', 'construction', 5); place(s, 'L', 'construction', 5);
    hold(s, 'construction-standby', 'B');
    E.startWeek(s, T0);
    s.issue = E.buildIssue(s, tplOf(s, 'cons-crew-no-show'), E.jobById(s, 'K'));
    eq(JSON.stringify(s.issue.covered), '{"by":"Crew on Standby","card":"construction-standby","pay":35}');
    eq(s.issue.options.length, 2, 'the state keeps both options');
    eq(E.issueAbility(s), null, 'Emergency Locate is not offered on a covered issue (spec 5.3)');
    const risk = s.rng.risk, before = E.jobById(s, 'K').h.map(function (h) { return h.work; }).join();
    const r = E.resolveIssue(s, 1, T0);
    eq(r.outcome.kind, 'covered'); eq(r.outcome.label, 'Covered by Crew on Standby'); eq(r.outcome.consequences.join(' '), 'No delay. Pays 35 bonus passings.');
    eq(s.rng.risk, risk, 'no roll'); eq(s.readyCards.length, 0, 'the card is used');
    eq(E.jobById(s, 'K').h.map(function (h) { return h.work; }).join(), before, 'no delay');
    eq(JSON.stringify(PM.feedback.issueStamp(s.lastIssueResult)), '{"kind":"cleared","word":"CLEARED","say":"Cleared: no delay. Pays 35 bonus passings."}');
    assert(E.cooldownLeft(s, 'emergency-locate') <= 1e-9, 'Emergency Locate stays ready');
    E.syncClock(s, T0 + W(s));
    const set = E.endWeek(s).settlement, b = set.weeklyBonuses.find(function (x) { return x.cardId === 'construction-standby'; });
    eq(b.label + ' | ' + b.reason, 'Covered · Crew no-show · Crew on Standby +35 | Issue covered');
    const st = PM.stats.snapshot(s, E);
    eq([st.issues.covered, st.issues.safe, st.issues.risky].join(), '1,0,0', 'stats: covered, not Safe or Risky');
    // The tree's Standby Crew covers it too, paying nothing.
    const t = abGame([jd({ id: 'K', housings: 2, work: { construction: 5 } })], [], {});
    t.tree.levels['construction-standby-crew'] = 1; place(t, 'K', 'construction', 5); E.startWeek(t, T0);
    t.issue = E.buildIssue(t, tplOf(t, 'cons-crew-no-show'), E.jobById(t, 'K'));
    eq(JSON.stringify(t.issue.covered), '{"by":"Standby Crew","card":null,"pay":0}');
    eq(E.resolveIssue(t, 0, T0).outcome.consequences.join(' '), 'No delay.');
    // Standing Window takes only the slot: Maintenance window missed is not covered.
    const w = abGame([jd({ id: 'A', housings: 2, work: { activation: 5 } })], [], {});
    w.tree.levels['activation-standing-window'] = 1; place(w, 'A', 'activation', 5); E.startWeek(w, T0);
    w.issue = E.buildIssue(w, tplOf(w, 'act-window-missed'), E.jobById(w, 'A'));
    eq(w.issue.covered, undefined, 'Standing Window: not covered');
  });

  test('issues v2 step 4: Safe and Risky that end the same show "Same result either way" and confirm without a roll (FILED); none of the 84 issues does', function () {
    const sameTpl = { id: 'same-fx', stage: 'ce', title: 'Same', text: 'A test.', options: [{ kind: 'safe', label: 'Wait', effects: [{ type: 'delay', days: 1 }] },
      { kind: 'risky', label: 'Push', chance: 0.4, success: { label: 'Win', effects: [{ type: 'delay', days: 1 }] }, failure: { label: 'Lose', effects: [{ type: 'delay', days: 1 }] } }] };
    const s = abGame([jd({ id: 'C', work: { ce: 5 } })], []); place(s, 'C', 'ce', 5); E.startWeek(s, T0);
    s.issue = E.buildIssue(s, sameTpl, E.jobById(s, 'C'));
    const rk = s.issue.options[1];
    eq(rk.same, true); eq(rk.consequences.join(), 'Same result either way: +1 workday of Capacity Engineering work.');
    const risk = s.rng.risk, out = E.resolveIssue(s, 1, T0).outcome;
    eq(s.rng.risk, risk, 'no roll'); eq(out.kind + ' ' + out.same, 'safe true'); eq(PM.feedback.issueStamp(s.lastIssueResult).kind, 'filed');
    near(E.jobById(s, 'C').cur.work, 6, 'the shared result applies', 1e-9);
    // The 84 issues, with no card: every Risky win pays its bonus, so none is the same either way.
    const g = abGame([jd({ id: 'A', permit: true, housings: 2, work: { ce: 5, design: 5, permit: 5, construction: 5, activation: 5 } })], []);
    E.startWeek(g, T0);
    const same = [];
    g.config.issues.templates.forEach(function (t) {
      const j = E.jobById(g, 'A'); place(g, 'A', t.stage, 5);
      const iss = E.buildIssue(g, t, t.shape === 'wide' ? null : j);
      if (iss.options[1].same) same.push(t.id);
    });
    eq(same.join(), '', 'no issue ends the same either way');
  });

  test('issues v2 step 4: Knows a Guy covers every Permitting send-back (Safe too); Lucky Stamp acts in any milestone; As-Built Library speeds the visit a send-back caused', function () {
    // Railroad crossing's Safe sends the Job back to Design: with Knows a Guy (B) it adds 1 workday of Permitting work.
    const g = perIssueGame([['permit-knowsGuy', 'B']], 'permit-railroad'), gi = toIssue(g);
    eq(JSON.stringify(gi.options[0].effects), '[{"type":"delay","days":1},{"type":"later","stage":"construction","days":2.5,"perHousing":true}]', 'Safe: no send-back');
    assert(gi.treeNotes.some(function (n) { return /^Knows a Guy: no Job is sent back; 1 workday of Permitting work instead\.$/.test(n); }), gi.treeNotes.join(' | '));
    E.resolveIssue(g, 0, T0); eq(E.jobById(g, gi.jobId).stage, 'permit', 'stays in Permitting');
    // Lucky Stamp (Ready, a Permitting card) on Property manager says no, a Construction issue whose loss goes to Design.
    const c = ceGame([pj('A', 0.2, { work: { construction: [4, 4] }, housings: 2 })], { slots: { construction: 3 }, issues: { at: 0.2, templates: ['cons-property-manager'] } }, [['permit-luckyStamp', 'B']]);
    const ci = toIssue(c), cf = ci.options[riskyAt(ci)].failure;
    assert(cf.effects.every(function (e) { return e.type !== 'sendBack'; }) && cf.effects.some(function (e) { return e.type === 'delay' && e.days === 0.8; }), JSON.stringify(cf.effects));
    assert(/ · Lucky Stamp$/.test(cf.consequences[cf.consequences.length - 1]), cf.consequences.join(' '));
    lost(c, ci);
    eq(E.jobById(c, ci.jobId).stage, 'construction', 'not sent back'); eq(c.readyCards.length, 0, 'Lucky Stamp used');
    // As-Built Library (C): a Job sent back from Construction to Permitting works 25% faster there, for that visit.
    const a = ceGame([pj('A', 0.2, { work: { construction: [20, 20] }, housings: 2 })], { slots: { construction: 3 }, issues: { at: 0.2, templates: ['cons-missing-power'] } }, [['design-asBuilt', 'C']]);
    const ai = toIssue(a), aj = E.jobById(a, ai.jobId);
    E.resolveIssue(a, 0, T0);
    eq(aj.stage + ' ' + aj.backVisit, 'permit permit');
    eq(E.speedBonus(a, aj, 'permit'), 25, 'Permitting: 25% faster (C)'); eq(E.speedBonus(a, aj, 'design'), 0, 'not in Design');
    E.syncClock(a, T0 + W(a));
    eq(aj.stage, 'construction'); eq(aj.backVisit, undefined, 'the visit is over');
    eq(E.speedBonus(a, aj, 'construction'), 0, 'and no speed after it');
    eq(E.describeCard(a, { familyId: 'design-asBuilt', rarity: 'C' }).effect, 'Jobs sent back work 25% faster in the milestone they were sent back to, for that visit.');
  });

  test('issues v2 step 4: the card and tree words (spec 5.2, Step 0 section 3) and Window Buffer capped at 6 levels', function () {
    const s = E.createGame(PM.config, { seed: 1 });
    const w = function (id, r) { return E.describeCard(s, { familyId: id, rarity: r || 'C' }).effect; };
    eq(w('design-secondChance'), 'The next lost Risky choice on a Design issue is rolled again once, 5% more likely to win (up to a 95% chance).');
    eq(w('construction-standby', 'B'), 'The next Crew no-show is covered: no delay, no choice, and it pays 35 bonus passings.');
    eq(w('activation-cleanBill'), 'The next Activation issue is covered: no delay, no choice, and it pays 20 bonus passings.');
    eq(w('permit-billable', 'S'), 'Each Job sent back pays 240 bonus passings.');
    eq(w('permit-trafficTemplates', 'A'), 'A lost Risky choice on Traffic control plan rejected costs 60% less.');
    eq(w('permit-resubmittalDay', 'S'), 'The next Job sent back returns at once to where it came from, its progress restored plus 40% more.');
    eq(w('permit-luckyStamp', 'S'), 'The next lost Risky choice that would send a Job back, in any milestone, adds 0.3 workdays instead.');
    eq(w('construction-hydroVac'), 'Locate miss is 50% less likely: a chance to call it off each time it is planned.');
    eq(w('design-reworkShield'), 'Work that issues add to Design is 25% smaller (not slot losses, slowdowns or stops).');
    eq(E.cardDef(s, 'permit-resubmittalDay').ready, true, 'Resubmittal Day is a Ready card');
    eq(TT.effectText(TT.node('permit-saved-progress')), 'A Job sent back from Permitting keeps 10% of its Permitting progress per level.');
    eq(TT.effectText(TT.node('permit-paperless-filing')), 'Jobs sent back from Permitting keep all their Permitting progress.');
    eq(TT.node('activation-window-buffer').maxLevel, 6);
    const t = treeGame([jd({ id: 'J' })], { 'activation-start': 1, 'activation-light-meter': 1 });
    eq(TT.cap(t, 'activation-window-buffer'), 6, 'its triangle would raise it to 7: capped at 6 (90%)');
    eq(TT.cap(treeGame([jd({ id: 'J' })], { 'activation-start': 1 }), 'activation-window-buffer'), 4, 'without its triangle: the square\'s 4');
  });

  // ---------- Build 18 step 5: what the player sees ----------
  // A game with one issue on a Job, built from the shipped template (or a changed one).
  function uiIssue(s, id, jobId) {
    const tpl = clone(PM.config.issues.templates.find(function (t) { return t.id === id; }));
    return E.buildIssue(s, tpl, tpl.shape === 'wide' ? null : E.jobById(s, jobId || 'A'));
  }
  // Job A (and any more) working at a milestone early in the week: next to no work before it.
  function atStage(stage, tree, more) {
    const work = {}; let before = true;
    PM.config.stages.forEach(function (st) { if (st.id === stage) before = false; work[st.id] = before ? 0.001 : st.id === stage ? 6 : 1; });
    const s = treeGame(['A'].concat(more || []).map(function (id) { return jd({ id: id, permit: true, work: work }); }), tree || {}, 0);
    E.startWeek(s, T0); E.syncClock(s, T0 + 0.2 * D(s));
    eq(E.stageJobs(s, stage).length, s.jobs.length, 'every Job is at ' + stage);
    return s;
  }

  test('issues v2 step 5: an issue\'s slowdown or stop as the board\'s tag and general note: days left, a stop first, slows multiplied, what comes later left out, and the time left kept between weeks', function () {
    const s = E.createGame(testCfg([jd({ id: 'A' })]), {}); E.startWeek(s, T0);
    eq(E.issueEffect(s, 'design'), null); eq(E.issueWarnings(s).length, 0);
    const add = function (speed, days, title, from) { const m = { stage: 'design', speed: speed, untilAbs: days * D(s), title: title, week: 1 }; if (from) m.fromAbs = from * D(s); s.tempMods.push(m); };
    add(0.5, 1.5, 'Fish Friday');
    let x = E.issueEffect(s, 'design');
    eq([x.kind, x.pct, x.days, x.titles.join()].join('|'), 'slow|50|1.5|Fish Friday');
    eq(E.issueWarnings(s).join(), 'Design 50% slower: Fish Friday');
    add(0.8, 1, 'Overflow');
    x = E.issueEffect(s, 'design'); eq([x.pct, x.days].join('|'), '60|1', 'half times 80% is 60% slower, until the first one ends');
    add(0, 2, 'Holiday closure', 0.5);
    x = E.issueEffect(s, 'design'); eq([x.kind, x.days].join('|'), 'slow|0.5', 'a stop still to come changes it in half a day');
    E.syncClock(s, T0 + 0.6 * D(s));
    x = E.issueEffect(s, 'design'); eq([x.kind, x.pct, x.days, x.titles.join()].join('|'), 'stop|100|1.4|Holiday closure', 'the stop wins');
    eq(E.issueWarnings(s).join(), 'Design stopped: Holiday closure');
    const n = PM.sheet.notes({ issue: null, effects: E.issueWarnings(s) }).filter(function (y) { return y.kind === 'effects'; });
    eq(n.length, 1, 'one general note');
    E.syncClock(s, T0 + 2.5 * D(s)); eq(E.issueEffect(s, 'design'), null, 'over');
    s.tempMods.push({ stage: 'design', speed: 0, untilAbs: 6 * D(s), title: 'Ice storm', week: 1 });
    E.syncClock(s, T0 + W(s)); E.endWeek(s);
    eq(E.issueEffect(s, 'design').days, 1, 'what is left at Friday shows between the weeks');
  });

  test('issues v2 step 5: each option of the popup keeps the notes of the cards and upgrades that change it', function () {
    const t = {}; t['activation-start'] = 1; t['activation-window-buffer'] = 2;
    const s = atStage('activation', t);
    const slotTpl = PM.config.issues.templates.find(function (x) { return x.id === TT.node('activation-window-buffer').effect.template; });
    const iss = uiIssue(s, slotTpl.id);
    assert(iss.treeNotes && /^Window Buffer: slot loss \d+% shorter\.$/.test(iss.treeNotes[0]), 'a slot loss, not a delay: ' + iss.treeNotes);
    iss.options.forEach(function (o, i) {
      const has = JSON.stringify([slotTpl.options[i].effects, slotTpl.options[i].success, slotTpl.options[i].failure]).indexOf('"slot"') >= 0;
      eq(E.optionNotes(iss, i).length, has ? 1 : 0, o.kind + ': the note only where a slot is lost');
    });
    // An issue saved before step 5 has only the whole list.
    const old = { options: [{ kind: 'safe' }, { kind: 'risky' }], treeNotes: ['Rubber Stamp: the Risky choice wins for sure and pays 70 bonus passings.', 'Post-Mortem: this issue costs half.'] };
    eq(E.optionNotes(old, 0).join(), 'Post-Mortem: this issue costs half.'); eq(E.optionNotes(old, 1).length, 2);
    eq(E.optionNotes({ options: [{ kind: 'safe' }, { kind: 'risky' }] }, 0).length, 0, 'no notes at all');
  });

  test('issues v2 step 5: a slot loss says how many Jobs wait, a slowdown or stop how many it affects; no issue line has a wrong plural', function () {

    const bad = /(^|[^\d.,])1 (workdays|Jobs|slots|bonus passings|housings|days)\b|(^|[^\d.,])(0|[2-9]|\d{2,}|\d+\.\d+) (workday|Job|slot|bonus passing|housing)\b(?! of \d)|\(s\)|\bday\(/;
    let seen = 0, waits = 0;
    ['ce', 'design', 'permit', 'construction', 'activation'].forEach(function (st) {
      [[], ['X1', 'X2', 'X3', 'X4', 'X5', 'X6']].forEach(function (more) {
        const s = atStage(st, {}, more);
        PM.config.issues.templates.filter(function (t) { return t.stage === st; }).forEach(function (t) {
          const iss = uiIssue(s, t.id);
          iss.options.forEach(function (o) {
            [o, o.success, o.failure].forEach(function (u) { if (u) (u.consequences || (u.effects || []).map(function (e) { return E.describeEffect(s, iss, e); })).forEach(function (line) {
              seen++; assert(!bad.test(line), t.id + ': "' + line + '"');
              if (/ slots? for /.test(line) && /^-/.test(line)) { waits++; const n = E.stageJobs(s, st).filter(function (j) { return E.activeCount(j) === 0; }).length;
                assert(/\d+ Jobs? waiting in /.test(line), line); if (new RegExp('waiting in ' + PM.config.stages.find(function (x) { return x.id === st; }).name).test(line)) assert(line.indexOf(n + ' Job' + (n === 1 ? '' : 's') + ' waiting') >= 0, line + ' / ' + n); }
              if (/ works \d+% slower for | does no work for /.test(line) && !/^Then /.test(line)) assert(/\(\d+ Jobs? active\)/.test(line), line);
            }); });
          });
        });
      });
    });
    assert(seen > 300 && waits > 4, 'lines read: ' + seen + ', slot lines ' + waits);
  });

  test('issues v2 step 5: Job notes keep the last 5, name a send-back and its issue, and Resubmittal Day\'s note counts work added after the send-back', function () {
    const s = atStage('construction', {}), job = E.jobById(s, 'A');
    s.readyCards.push({ familyId: 'permit-resubmittalDay', rarity: 'B' });
    job.notes = ['1', '2', '3', '4', '5'];
    s.issue = uiIssue(s, 'cons-phantom-bore'); E.resolveIssue(s, 0, T0 + 0.2 * D(s));
    eq(job.notes.length, 5, 'five kept'); eq(job.notes.slice(0, 3).join(), '3,4,5', 'the oldest go');
    eq(job.notes[3], 'Construction: sent back to Permitting (The bore that wasn\'t)');
    eq(job.stage, 'construction', 'Resubmittal Day brought it back');
    const u = job.cur || job.h.find(function (h) { return !h.done; });
    eq(job.notes[4], 'Construction: Resubmittal Day returned it at once, ' + Math.round(u.progress / u.work * 100) + '% done', 'the progress after the added workday');
  });

  test('issues v2 step 5: the week report\'s issues and the called-off one, and the stats counts of covered issues, send-backs and odd issues', function () {
    const s = atStage('permit', {});
    s.issue = uiIssue(s, 'permit-railroad'); E.resolveIssue(s, 0, T0 + 0.2 * D(s));
    let w = E.weekIssues(s, s.week);
    eq(w.issues.length, 1); eq(w.issues[0].title, 'Railroad crossing'); eq(w.off, null); eq(E.weekIssues(s, s.week + 1).issues.length, 0);
    s.weekPlan = { year: s.year, week: s.week, atMs: null, stage: null, templateId: null, off: { stage: 'construction', templateId: 'cons-locate-miss', by: 'Paint Marks Week' } };
    w = E.weekIssues(s, s.week); eq([w.off.title, w.off.by].join('|'), 'Locate miss|Paint Marks Week'); eq(E.weekIssues(s, s.week + 1).off, null, 'only in its own week');
    s.weekPlan.year = s.year + 1; eq(E.weekIssues(s, s.week).off, null, 'nor another year\'s');
    eq(E.issueKind(s, 'wx-ice-storm'), 'weather'); eq(E.issueKind(s, 'gone'), 'milestone');
    s.funEver = ['fun-badger', 'fun-overflow'];
    let i = PM.stats.snapshot(s, E).issues;
    eq([i.sentBack, i.covered, i.odd.seen, i.odd.of].join(), '1,0,2,25');
    // Fast Resubmit undoes a send-back, a covered issue has none, and a save from before Build 18 used 'reworkTo'.
    const r = clone(s.issueLog[0]); r.outcome.ability = 'fast-resubmit'; s.issueLog.push(r);
    const c = clone(s.issueLog[0]); c.outcome.kind = 'covered'; s.issueLog.push(c);
    const o = clone(s.issueLog[0]); o.options[0].effects = [{ type: 'reworkTo', stage: 'design' }]; s.issueLog.push(o);
    i = PM.stats.snapshot(s, E).issues; eq([i.sentBack, i.covered].join(), '2,1');
    delete s.funEver; eq(PM.stats.snapshot(s, E).issues.odd.seen, 0, 'a save without the list');
  });

  test('issues v2 step 6: played for real, the stats\' covered and odd counts go up, each once: a fun issue, then a Crew no-show covered by Crew on Standby', function () {
    const c = clone(PM.config); c.testIssue = ['fun-coffee-machine', 'cons-crew-no-show']; c.testOffer = E.offerIds(c.cardFamilies, ['crew-on-standby']).ids;
    const s = E.newRun(c, { seed: 8, weekSeconds: 60 }), seen = [];
    const count = function () { const i = PM.stats.snapshot(s, E).issues; return [i.count, i.covered, i.odd.seen].join(); };
    eq(count(), '0,0,0');
    let t = T0; E.pickOpening(s, 0);
    for (let w = 0; w < 4 && seen.length < 2; w++) {
      E.startWeek(s, t);
      while (s.phase === 'running') { t += D(s) / 10; E.syncClock(s, t); if (s.issue) { const id = s.issue.templateId; E.resolveIssue(s, 0, t); seen.push(id + ' ' + count()); } }
      E.endWeek(s); if (s.phase === 'draft') E.pickCard(s, 0, s.equipped[0].familyId);
    }
    eq(seen.join(' / '), 'fun-coffee-machine 1,0,1 / cons-crew-no-show 2,1,1');
  });

  test('issues v2 step 5: a triangle\'s label shows the real raise: Window Buffer +2 (to its 6), every other upgrade +3', function () {
    const base = PM.config.tree.baseCaps;
    eq(TT.raiseOf('activation-window-buffer', base, 3), 2); eq(TT.raiseOf('activation-calculated-risk', base, 3), 3);
    TT.nodes().filter(function (n) { return n.kind === 'tri'; }).forEach(function (n) {
      eq(TT.capsText(n.id), n.id === 'activation-light-meter' ? 'CAPS +2/+3' : 'CAPS +3', n.id);
      n.span.forEach(function (id) { // the caps the game really gives, with and without the triangle
        const lv = {}, a = treeGame([jd({ id: 'J' })], lv), before = TT.cap(a, id); lv[n.id] = 1;
        eq(TT.cap(treeGame([jd({ id: 'J' })], lv), id) - before, TT.raiseOf(id, base, 3), n.id + ' raises ' + id);
      });
    });
    assert(/by 3 \(Window Buffer by 2, to its limit of 6\)\.$/.test(TT.detailsText(TT.node('activation-light-meter')).join(' ')), 'the details say so');
  });

  test('save (Build 18 step 4): a Build 17 save gets the new card list, a running Resubmittal Day as Ready, and Window Buffer level 7 refunded at its plain price', function () {
    const s = treeGame([jd({ id: 'J' })], { 'activation-start': 1, 'activation-light-meter': 1, 'activation-window-buffer': 6 }, 1000);
    const e = JSON.parse(saveText(s));
    olden(e); e.version = 8; e.build = '17'; e.run.build = '17';
    e.state.tree.levels['activation-window-buffer'] = 7;
    e.state.activeWeekCards = [{ familyId: 'permit-resubmittalDay', rarity: 'B' }, { familyId: 'permit-expedite', rarity: 'C' }];
    e.state.nextWeekCards = [{ familyId: 'permit-resubmittalDay', rarity: 'A' }];
    const rd = e.state.config.cardFamilies.find(function (f) { return f.id === 'permit-resubmittalDay'; });
    delete rd.ready; rd.text = 'Jobs back in Design for more drawings return to {stage} at once.';
    e.state.config.cardFamilies.find(function (f) { return f.id === 'permit-billable'; }).tiers = { C: 30, B: 55, A: 85, S: 120 };
    const p = PM.save.parseSave(JSON.stringify(e));
    eq(p.ok, true, p.reason); eq(p.migrated, true);
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(JSON.stringify(L.config.cardFamilies), JSON.stringify(PM.save.cards19()), 'the card list is this build\'s (as in 19.0 until the next year, Build 20)');
    eq(E.cardDef(L, 'permit-billable').tiers.B, 110, 'retuned values');
    eq(L.activeWeekCards.map(function (c) { return c.familyId; }).join(), 'permit-expedite', 'the running Resubmittal Day left the week cards');
    eq(L.nextWeekCards.length, 0);
    eq(JSON.stringify(L.readyCards), '[{"familyId":"permit-resubmittalDay","rarity":"B"}]', 'held as Ready (one per family)');
    eq(L.tree.levels['activation-window-buffer'], 6, 'level 7 removed');
    eq(L.bonusBank, 1000 + TT.price(L, 'activation-window-buffer', 6, true), 'refunded at its plain price');
    eq(JSON.stringify(L.tree.capRefund), JSON.stringify({ refund: TT.price(L, 'activation-window-buffer', 6, true), levels: 1 }), 'the one-time notice');
  });

  // ---------- Special Jobs (Build 19 step 2; design/special-jobs.md) ----------
  // A game whose first week brings the given Jobs at its start, with the given special plan ([{ kind, week, at }]).
  function specialGame(jobs, plan, opts) {
    const c = testCfg((opts && opts.starters) || [], opts);
    if (opts && opts.cfg) opts.cfg(c);
    const s = E.createGame(c, { seed: 5 });
    s.schedule[1] = [{ atMs: 0, jobs: jobs }];
    s.special.plan = plan;
    return s;
  }
  const LONG = { ce: 3, design: 3, permit: 3, construction: 3, activation: 3 };
  const jobOf = function (s, id) { return E.jobById(s, id); };
  const hit = function (s, id, t, n) { return E.followUp(s, id, t, jobOf(s, id).stage, n); };
  const planText = function (s) { return JSON.stringify(s.special.plan); };
  // Plays a year: whoever ignores the Special Jobs, or hits them (hits a second), with a card and queue policy of its own.
  const specialYear = function (seed, strategy, clicks, cfg) { return AP.playRun(E, cfg || PM.config, { seed: seed, strategy: strategy, clicks: clicks }).state; };
  let specialRuns = null;
  function runsOf() { return specialRuns || (specialRuns = [[4, 'passive', 0], [4, 'good', 6], [9, 'passive', 0], [9, 'good', 6]].map(function (x) {
    const s = E.newRun(PM.config, { seed: x[0] }), start = planText(s);
    return { seed: x[0], start: start, end: specialYear(x[0], x[1], x[2]) };
  })); }

  test('special: the year\'s weeks are fixed by the seed, whether the player fights or ignores every Escalation', function () {
    const r = runsOf();
    r.forEach(function (x) { eq(planText(x.end), x.start, 'seed ' + x.seed + ': the plan at the year\'s end is the one at its start'); });
    eq(r[0].start, r[1].start); eq(r[2].start, r[3].start); assert(r[0].start !== r[2].start, 'another seed, other weeks');
    assert(r[1].end.special.count.cleared > 0 && r[0].end.special.count.cleared === 0, 'one fought, the other did not: ' + JSON.stringify([r[0].end.special.count, r[1].end.special.count]));
    eq(r[0].end.special.count.escalations, r[1].end.special.count.escalations, 'as many Escalations came');
    // Year 2 too: its weeks come from the seed and the year, not from what was played in Year 1.
    const year2 = function (x) { const s = clone(PM.save.encodeState(x.end)); const e = PM.save.parseSave(PM.save.stringify({ format: 'idlepm-save', version: 10, run: RUN_META, ui: {}, state: s })); assert(e.ok, e.reason);
      const l = PM.save.loadEnvelope(e.envelope, 0).state; l.runTotals.rawPassings = 1e6; eq(E.startNextYear(l).ok, true); return planText(l); };
    eq(year2(r[0]), year2(r[1]), 'Year 2, same weeks'); assert(year2(r[0]) !== r[0].start, 'not Year 1\'s');
  });

  test('special: 60 years of plans keep the counts, the weeks, three clear weeks after each Escalation and no Rework in a month\'s first week', function () {
    const c = PM.config.special;
    for (let seed = 1; seed <= 60; seed++) {
      const s = E.createGame(PM.config, { seed: seed }), of = function (k) { return s.special.plan.filter(function (p) { return p.kind === k; }).map(function (p) { return p.week; }); };
      const e = of('escalation'), g = of('golden'), r = of('rework');
      assert(e.length >= 4 && e.length <= 8 && g.length >= 4 && g.length <= 8 && r.length <= 7, 'seed ' + seed + ' ' + planText(s));
      assert(e.every(function (w, i) { return w >= 3 && w <= 44 && (!i || w - e[i - 1] >= 4); }), 'Escalations: ' + e);
      assert(g.every(function (w) { return w >= 1 && w <= 46; }), 'Golden Jobs: ' + g);
      assert(r.every(function (w) { return w >= 14 && w <= 44 && (w - 1) % 4 !== 0 && !e.some(function (x) { return w >= x && w <= x + 3; }); }), 'Reworks: ' + r + ' beside ' + e);
      e.forEach(function (w) { assert(s.schedule[w].some(function (b) { return b.jobs.some(function (d) { return d.housings <= c.escalation.maxHousings; }); }), 'a Job that fits arrives'); });
    }
  });

  test('special: a hit is 3, 4 and 8 at the three speeds, times the click bonuses, to one decimal', function () {
    const s = specialGame([jd({ id: 'Job-B', work: LONG })], [{ kind: 'escalation', week: 1 }]);
    E.startWeek(s, T0);
    const j = jobOf(s, 'Job-B');
    eq(j.special, 'escalation');
    [[SLOW, 3], [MEDIUM, 4], [FAST, 8]].forEach(function (x) {
      s.timeSpeed = x[0];
      const was = j.hp.ce.left, work = j.cur.progress, r = hit(s, 'Job-B', T0);
      eq(r.ok, true); eq(r.hit, x[1], 'shown'); near(was - j.hp.ce.left, x[1], 'applied'); eq(r.workDays, 0); eq(j.cur.progress, work, 'no work added');
    });
    s.tree.levels['ce-quick-check'] = 0;
    const node = E.tree.nodes('ce').find(function (n) { return n.effect.type === 'click'; });
    s.tree.levels[node.id] = 1;
    const want = Math.round(8 * E.clickBonus(s, 'ce') * 10) / 10;
    assert(want > 8, 'a click upgrade: ' + want); eq(hit(s, 'Job-B', T0).hit, want);
    // A stopped milestone: a hit counts, with the bonuses, and no work is done.
    s.tempMods.push({ stage: 'ce', speed: 0, untilAbs: 1e9, issueId: 'x', title: 'Stop' });
    eq(E.clickMult(s, 'ce'), 0); eq(hit(s, 'Job-B', T0).hit, want, 'in a stopped milestone');
    // The last hit takes what is left, and says so.
    j.hp.ce.left = 2.5; eq(hit(s, 'Job-B', T0).hit, 2.5); eq(j.hp.ce.left, 0);
    eq(hit(s, 'Job-B', T0).ok, false, 'HP gone: a stopped milestone takes no click');
  });

  test('special: an Escalation leaves a milestone when its work and its HP are both done, and keeps one slot until then', function () {
    const s = specialGame([jd({ id: 'Job-B', housings: 2, work: { ce: 0.2, design: 0.1, construction: [0.6, 1.2], activation: 0.1 } }), jd({ id: 'Job-N', work: { ce: 5 } })], [{ kind: 'escalation', week: 1 }], { slots: { ce: 1 } });
    // Job-N has more passings but comes with 3 housings: too big for an Escalation.
    s.schedule[1][0].jobs[1].housings = 3; s.schedule[1][0].jobs[1].passings = 900;
    let t = T0; E.startWeek(s, t);
    const j = jobOf(s, 'Job-B');
    eq(j.special, 'escalation'); eq(jobOf(s, 'Job-N').special, undefined);
    t += D(s) * 0.5; E.syncClock(s, t);
    eq(j.stage, 'ce'); eq(E.activeCount(j), 1); eq(E.specialView(s, j).workDone, true, 'work done: HP left');
    eq(E.stageJobs(s, 'ce')[0].id, 'Job-B'); eq(E.activeCount(jobOf(s, 'Job-N')), 0, 'its slot is still taken'); eq(E.bottleneck(s), 'ce', 'and counts as busy');
    hit(s, 'Job-B', t, 1000);
    eq(j.stage, 'design', 'HP gone too: it moves on'); assert(j.hp.design.left === j.hp.design.max, 'the next milestone has its own HP');
    eq(E.activeCount(jobOf(s, 'Job-N')), 1);
    hit(s, 'Job-B', t, 1000); eq(j.stage, 'design', 'HP gone, work left'); eq(E.specialView(s, j).hp, 0);
    t += D(s) * 0.2; E.syncClock(s, t); eq(j.stage, 'construction', 'then the work'); eq(j.hp.permit.left, j.hp.permit.max, 'Permitting skipped');
    eq(E.activeCount(j), 2);
    t += D(s) * 0.6; E.syncClock(s, t); eq(E.activeCount(j), 1, 'a finished housing frees its slot');
    t += D(s) * 0.8; E.syncClock(s, t); eq(E.activeCount(j), 1, 'the last one is kept'); eq(j.h.filter(function (h) { return h.done; }).length, 1);
    hit(s, 'Job-B', t, 1000); eq(j.stage, 'activation');
    hit(s, 'Job-B', t, 1000); t += D(s); E.syncClock(s, t);
    eq(j.stage, 'cleared');
    E.syncClock(s, T0 + W(s)); const st = E.endWeek(s).settlement;
    const b = st.weeklyBonuses.filter(function (x) { return x.special; });
    eq(b.length, 1); eq(b[0].amount, 500); eq(st.bonusPassings, 500); eq(E.bonusBySource(st).special, 500); eq(st.rawPassings, 100, 'and its normal passings');
  });

  test('special: an Escalation past its 15 workdays becomes a normal Job on the spot; a stop does not hold the due date', function () {
    const s = specialGame([jd({ id: 'Job-B', work: { ce: 0.2, design: 9 } })], [{ kind: 'escalation', week: 1 }]);
    let t = T0;
    for (let w = 1; w <= 3; w++) {
      E.startWeek(s, t); s.tempMods.push({ stage: 'ce', speed: 0, untilAbs: 1e12, issueId: 'x', title: 'Stop', week: true });
      eq(jobOf(s, 'Job-B').special, 'escalation', 'week ' + w);
      t += W(s); E.syncClock(s, t); E.endWeek(s); if (s.phase === 'draft') pickAny(s);
    }
    const j = jobOf(s, 'Job-B');
    eq(j.special, undefined, 'due at the end of the third week'); eq(j.hp, undefined); eq(j.wasEscalation, 'ce'); eq(j.passings, 100, 'full passings');
    eq(s.runTotals.bonusPassings, 0, 'no reward, no penalty'); eq(s.special.count.cleared, 0);
  });

  test('special: nothing passes an Escalation in a queue: dragging, sending back, queue cards, hub batching or a front card', function () {
    const jobs = [jd({ id: 'Job-A', hub: 'Hub A', work: LONG }), jd({ id: 'Job-C', hub: 'Hub B', work: LONG }), jd({ id: 'Job-D', hub: 'Hub A', work: LONG }), jd({ id: 'Job-B', hub: 'Hub A', housings: 2, passings: 700, work: LONG })];
    const s = specialGame(jobs, [{ kind: 'escalation', week: 1 }], { slots: { ce: 0, design: 0 } });
    E.startWeek(s, T0); E.pause(s, T0);
    const order = function (st) { return E.queueOrder(s, st).map(function (j) { return j.id; }).join(); };
    eq(order('ce'), 'Job-B,Job-A,Job-C,Job-D', 'it arrived last and is first');
    eq(E.reorder(s, 'Job-A', 'up').ok, false); eq(E.reorder(s, 'Job-A', 'front').ok, false); eq(E.reorder(s, 'Job-B', 'down').ok, false);
    eq(E.reorder(s, 'Job-D', 'front').ok, true); eq(order('ce'), 'Job-B,Job-D,Job-A,Job-C', 'to the front, behind it');
    eq(E.reorder(s, 'Job-A', 'up').ok, true); eq(order('ce'), 'Job-B,Job-A,Job-D,Job-C');
    // Any place a Job is given (a send-back or a front card sets seq below every other): still behind.
    jobOf(s, 'Job-C').seq = -1e9; eq(order('ce'), 'Job-B,Job-C,Job-A,Job-D');
    // A queue card (fewest housings first) and Hub Batching place the next arrival among the others only.
    const rule = PM.config.cardFamilies.find(function (f) { return (f.effects || []).some(function (e) { return e.type === 'place' && f.stage === 'ce'; }); });
    if (rule) s.equipped.push({ familyId: rule.id, rarity: 'C' });
    s.schedule[1].push({ atMs: 1, jobs: [jd({ id: 'Job-E', hub: 'Hub A', work: LONG })] });
    E.resume(s, T0); E.syncClock(s, T0 + 10); eq(order('ce').indexOf('Job-B,'), 0, order('ce'));
  });

  test('special: no card or ability takes HP off an Escalation: finishing cards do its work, and it stays', function () {
    // Every card that finishes or shortens work, one at a time, beside an Escalation with a normal Job as the control.
    const types = ['instant', 'startCut', 'softLaunch', 'startDone', 'headStart', 'workCut', 'finishOver', 'lastOver', 'jobOver', 'quietClear', 'progressDays', 'queuedPct', 'expedite', 'allDone', 'firstDone', 'swap', 'queuedRate'];
    let tried = 0;
    PM.config.cardFamilies.forEach(function (f) {
      const fx = (f.effects || []).filter(function (e) { return types.indexOf(e.type) >= 0; });
      if (!fx.length) return;
      const st = fx[0].stage || f.stage;
      const w = { ce: 0.01, design: 0.01, permit: 0.01, construction: 0.01, activation: 0.01 }; w[st] = 0.6;
      const s = specialGame([jd({ id: 'Job-B', permit: true, work: w })], [{ kind: 'escalation', week: 1 }]);
      s.bonusBank = 1000;
      (f.kind === 'week' ? s.nextWeekCards : s.equipped).push(f.kind === 'week' ? { familyId: f.id, rarity: 'S', weeks: 1 } : { familyId: f.id, rarity: 'S' });
      let t = T0; E.startWeek(s, t);
      const j = jobOf(s, 'Job-B'), total = Object.keys(j.hp).reduce(function (a, k) { return a + j.hp[k].max; }, 0);
      // Take it to the card's milestone by HP, never touching it there.
      for (let n = 0; n < 400 && s.phase === 'running' && j.stage !== st; n++) { t += D(s) / 100; E.syncClock(s, t); if (j.stage !== st && E.followUpView(s, 'Job-B').available) hit(s, 'Job-B', t, 1000); }
      eq(j.stage, st, f.id);
      E.syncClock(s, T0 + W(s)); eq(s.phase, 'friday', f.id);
      eq(j.stage, st, f.name + ': it stays in ' + st); eq(j.hp[st].left, j.hp[st].max, f.name + ' took no HP'); assert(total > 0);
      eq(E.specialView(s, j).workDone, true, f.name + ': its work is done');
      tried++;
    });
    assert(tried >= 12, 'cards tried: ' + tried);
    // The abilities, fired beside one.
    const s = specialGame([jd({ id: 'Job-B', permit: true, work: LONG })], [{ kind: 'escalation', week: 1 }]);
    E.startWeek(s, T0);
    const j = jobOf(s, 'Job-B'), hp = JSON.stringify(j.hp);
    E.abilities.LIST.forEach(function (a) { s.tree.levels[a.node] = 1; s.abilities.slots[0] = a.id; ['ce', 'design', 'permit', 'activation'].forEach(function () { E.fireAbility(s, a.id, T0); }); delete s.abilities.readyAt[a.id]; });
    eq(JSON.stringify(j.hp), hp, 'abilities took no HP'); eq(j.stage, 'ce');
  });

  test('special: automatic clicks go to the Escalation, then a Golden Job, then the rest; never to a Rework', function () {
    const s = specialGame([jd({ id: 'Job-N', work: LONG, housings: 3, passings: 700 }), jd({ id: 'Job-G', work: LONG }), jd({ id: 'Job-B', work: LONG, passings: 600 })], [{ kind: 'escalation', week: 1 }, { kind: 'golden', week: 1 }], { slots: { ce: 5 } });
    E.startWeek(s, T0);
    const g = jobOf(s, 'Job-G'), b = jobOf(s, 'Job-B');
    eq(b.special, 'escalation'); eq(g.special, 'golden');
    const line = E.tree.nodes('ce').find(function (n) { return n.effect.type === 'auto'; });
    s.tree.levels[line.id] = 4; // one click a second
    eq(E.autoTargets(s, 'ce').map(function (j) { return j.id; }).join(), 'Job-B');
    E.syncClock(s, T0 + 10000);
    const n = Math.round((b.hp.ce.max - b.hp.ce.left) * 10) / 10;
    assert(n >= 3 * Math.floor(10 * E.autoRate(s, 'ce') - 1) * E.autoWeight(s, 'ce') && n > 0, 'HP off: ' + n); eq(g.meter, 0);
    jobOf(s, 'Job-B').stage = 'design'; eq(E.autoTargets(s, 'ce')[0].id, 'Job-G', 'the Escalation is elsewhere: the Golden Job');
    E.syncClock(s, T0 + 15000); assert(g.meter > 0); g.meter = 800; eq(E.autoTargets(s, 'ce')[0].id, 'Job-N', 'at ×3 it takes its turn like any Job');
    b.stage = 'ce';
    b.hp.ce.left = 0; const was = b.cur.progress; E.syncClock(s, T0 + 20000);
    assert(b.cur.progress - was > 5000 / D(s) + 0.002, 'HP gone: automatic clicks add work to it, still first');
    const all = E.tree.nodes('ce').find(function (x) { return x.effect.type === 'autoAll'; }); if (all) { g.meter = 0; s.tree.levels[all.id] = 1; eq(E.autoTargets(s, 'ce').length, 3, 'every Job stays every Job'); }
  });

  test('special: a Golden Job tells what a point of its meter is worth and, when it clears, its final multiplier; a hit shows the bonus it gained', function () {
    const s = specialGame([jd({ id: 'Job-G', passings: 160, work: { ce: 0.5 } })], [{ kind: 'golden', week: 1 }]);
    E.startWeek(s, T0); const j = jobOf(s, 'Job-G'), v = E.specialView(s, j);
    near(v.per, 160 * 1.5 / 800, 'per point'); near(v.per * v.full, 160 * 1.5, 'the whole meter is worth x3 less x1.5');
    j.meter = 500; const mult = Math.round(E.specialView(s, j).mult * 100) / 100; E.syncClock(s, T0 + W(s));
    const e = s.special.events.find(function (x) { return x.what === 'goldenCleared'; }); eq(e.mult, mult); eq(e.amount, Math.round(160 * (1.5 + 1.5 * 500 / 800 - 1)));
    const F = PM.feedback; eq([0.9, 12.34, 0.3, 0.05, 0.001].map(F.gainLabel).join(), '+0.9,+12.3,+0.3,+0.05,+0.01'); eq(F.gainLabel(0), null);
  });

  test('special: a Golden Job pays its passings and round(passings x (multiplier - 1)) as its own line, on its own passings only', function () {
    [[0, 1.5], [400, 2.25], [800, 3]].forEach(function (x) {
      const s = specialGame([jd({ id: 'Job-G', passings: 155, work: { ce: 0.5 } }), jd({ id: 'Job-X', passings: 241 })], [{ kind: 'golden', week: 1 }]);
      E.startWeek(s, T0);
      const j = jobOf(s, 'Job-G');
      eq(j.special, 'golden'); eq(jobOf(s, 'Job-X').special, undefined, 'over 240');
      if (x[0]) { hit(s, 'Job-G', T0, x[0] / 3 + 1); if (x[0] < 800) j.meter = x[0]; }
      near(E.specialView(s, j).mult, x[1], 'multiplier'); eq(j.cur.progress, 0, 'hits add no work');
      j.passings = 200; // Redesign and the like raise the Job's passings, never the Golden bonus
      E.syncClock(s, T0 + W(s)); const st = E.endWeek(s).settlement, b = st.weeklyBonuses.filter(function (l) { return l.special === 'golden'; });
      eq(b.length, 1); eq(b[0].amount, Math.round(155 * (x[1] - 1)), '×' + x[1]); eq(st.rawPassings, 441); eq(s.special.count.goldenBonus, b[0].amount);
    });
  });

  test('special: special Jobs never get an issue, and an issue on every active Job passes them by; the special weeks have none', function () {
    const s = specialGame([jd({ id: 'Job-B', work: LONG }), jd({ id: 'Job-N', work: LONG, housings: 3 })], [{ kind: 'escalation', week: 1 }], { slots: { ce: 5 } });
    s.config.issues.chance = 1; s.nextIssuePlan = null;
    E.startWeek(s, T0);
    eq(s.issuePlan, null, 'no issue in its week'); eq(s.weekPlan.special, true);
    const tpl = clone(PM.config.issues.templates.find(function (t) { return t.stage === 'ce'; }));
    s.issue = E.buildIssue(s, tpl, jobOf(s, 'Job-N')); eq(s.issue.otherJobId, null, 'never the other Job');
    s.issue.options[0].effects = [{ type: 'every', days: 1 }];
    E.resolveIssue(s, 0, T0);
    eq(jobOf(s, 'Job-B').cur.issue || 0, 0, 'no work added'); assert(jobOf(s, 'Job-N').cur.issue > 0);
    runsOf().forEach(function (x) { x.end.special.plan.filter(function (p) { return p.kind !== 'golden'; }).forEach(function (p) { assert(!x.end.issueLog.some(function (i) { return i.week === p.week; }), 'week ' + p.week); }); });
  });

  // A January with two settled Jobs, at the start of Week 2, a Rework planned in it.
  function reworkGame(opts) {
    const s = E.createGame(testCfg([jd({ id: 'Job-1', passings: 300, housings: 2 }), jd({ id: 'Job-2', passings: 80, work: { ce: 7 } })].concat((opts && opts.more) || [])), { seed: 5 });
    let t = runWeek(s, T0); E.endWeek(s); pickAny(s);
    s.special.plan = [{ kind: 'rework', week: 2, at: 0.1 }];
    s.equipped = []; s.nextWeekCards = [];
    E.startWeek(s, t); t += W(s) * 0.1 + 1; E.syncClock(s, t);
    return { s: s, t: t };
  }
  test('special: a Rework takes a Job settled earlier this month, needs 20 hits in 20 real seconds, and keeps its passings', function () {
    [SLOW, MEDIUM, FAST].forEach(function (v) {
      const g = reworkGame(), s = g.s; let t = g.t;
      s.timeSpeed = v;
      eq(E.reworkView(s).jobId, 'Job-1'); eq(E.reworkView(s).passings, 300); eq(E.reworkView(s).rising, true); eq(E.hitRework(s, t).left, 19, 'it can be hit while it rises'); s.special.rework.hits = 0;
      t += 600; E.syncClock(s, t); eq(E.reworkView(s).seconds, 20);
      E.pause(s, t); t += 60000; eq(E.hitRework(s, t).ok, false, 'paused'); E.resume(s, t);
      eq(E.reworkView(s).seconds, 20, 'a pause stops the countdown');
      t += 19000; for (let i = 0; i < 19; i++) eq(E.hitRework(s, t).left, 19 - i, 'one a hit, at every speed');
      const r = E.hitRework(s, t); eq(r.kept, true); eq(E.reworkView(s), null);
      E.syncClock(s, t + 200000); const st = E.endWeek(s).settlement;
      eq(st.missed, undefined); eq(s.totals.rawPassings, 300 + st.rawPassings); eq(s.special.count.kept, 1); eq(E.reworkCandidates(s).length, 0, 'not twice a year');
    });
    // Left alone, it is gone after 20 seconds of its own, whatever the speed.
    [SLOW, FAST].forEach(function (v) { const g = reworkGame(), s = g.s; s.timeSpeed = v; E.syncClock(s, g.t + 20400); assert(E.reworkView(s), 'up'); E.syncClock(s, g.t + 20700); eq(E.reworkView(s), null); eq(s.special.count.missed, 1); });
  });

  test('special: a Rework gives 20 seconds in week 14, down to 14 in week 44, in whole seconds; its messages say so; one already up in a save keeps its time', function () {
    const g = reworkGame(), s = g.s;
    [[2, 20], [14, 20], [16, 20], [17, 19], [29, 17], [41, 15], [42, 14], [44, 14], [48, 14]].forEach(function (x) { s.week = x[0]; eq(E.reworkSeconds(s), x[1], 'week ' + x[0]); });
    s.week = 2; s.config.special.rework.weeks = [1, 2]; s.special.rework = null; s.jobs.forEach(function (j) { delete j.roseYear; }); s.special.today.reworkAt = s.simMs; E.syncClock(s, g.t + 20);
    const v = E.reworkView(s), e = s.special.events[s.special.events.length - 1]; eq(v.seconds, 14); near(v.share, 1, 'a full clock', 0.01); eq(e.seconds, 14);
    eq(PM.feedback.specialText(e, null, true), 'Rework: 20 hits in 14 seconds'); assert(/20 hits in 14 seconds \(R key\)/.test(PM.feedback.specialText(e, null)));
    const o = reworkGame().s; o.special.rework.leftMs = 9000; delete o.special.rework.seconds; o.config.special.rework.seconds = 20; const r = reload(o, T0);
    eq(r.special.rework.leftMs, 9000); near(E.reworkView(r).share, 0.45, 'its own time'); eq(r.config.special.rework.seconds.join(), '20,14');
  });

  test('special: messages use the game\'s words, never "escalate" or a week\'s or speed\'s old numbers, and a phone\'s fit its line of 38 letters', function () {
    const bad = /\b(taps?|amplifiers?|splitters?|legs?|stages?|milestone credits?|escalate[sd]?|add(s|ed)? work)\b/i, seen = [];
    ['escalation', 'golden', 'goldenFull', 'bossCleared', 'bossMissed', 'goldenCleared', 'rework', 'reworkKept', 'reworkMissed', 'returned'].forEach(function (what) {
      [false, true].forEach(function (phone) { const t = PM.feedback.specialText({ what: what, jobId: 'Job-25001', amount: 1500, mult: 3, passings: 1500, hits: 20, seconds: 14 }, null, phone); seen.push(t);
        assert(t && !bad.test(t) && !/undefined|NaN/.test(t), what + ': ' + t); if (phone && ['golden', 'goldenFull'].indexOf(what) < 0) assert(t.length <= 38, what + ' is ' + t.length + ' letters: ' + t); });
    });
    eq(seen.length, 20);
  });

  test('special: the Rework\'s clock stands still while the board can\'t be seen, and the week\'s end waits for it; a save in the middle keeps its hits and time', function () {
    const g = reworkGame(), s = g.s; let t = g.t + 550 + 5000; E.syncClock(s, t); for (let i = 0; i < 7; i++) E.hitRework(s, t);
    const left = s.special.rework.leftMs, sim = s.simMs; near(left, 15000, 'time left', 5);
    E.holdSpecials(true);
    try { t += 40000; E.syncClock(s, t); eq(s.special.rework.leftMs, left, 'its clock stood still'); assert(s.simMs > sim, 'the week ran on'); t += W(s) * 2; E.syncClock(s, t); eq(s.phase, 'running', 'the week waits'); eq(s.special.rework.leftMs, left); } finally { E.holdSpecials(false); }
    const r = reload(s, t); eq(r.paused, true, 'back paused'); eq(r.special.rework.hits, 7); eq(r.special.rework.leftMs, left);
    E.syncClock(r, t + 90000); eq(r.special.rework.leftMs, left, 'and it waits'); E.resume(r, t + 90000); for (let i = 0; i < 13; i++) E.hitRework(r, t + 90000); eq(r.special.count.kept, 1);
    t += 15100; E.syncClock(s, t); eq(s.special.count.missed, 1); eq(s.phase, 'friday', 'then the week ends');
  });

  test('special: the Rework\'s way over the board: always whole inside its area, at its own speed, a turn on each hit and a dash after every 4th', function () {
    const R = PM.rework; let seed = 7; const rand = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const bodies = [[{ l: -3, t: -3, r: 239, b: 193 }, { l: 70, t: -78, r: 166, b: 0 }, { l: -26, t: 84, r: 8, b: 136 }, { l: 228, t: 84, r: 262, b: 136 }], [{ l: -3, t: -3, r: 199, b: 127 }, { l: 74, t: -39, r: 122, b: 0 }, { l: -17, t: 55, r: 7, b: 92 }, { l: 189, t: 55, r: 213, b: 92 }]];
    [[1392, 560, 0, R.DRIFT], [1053, 420, 0, R.DRIFT], [362, 380, 0, R.DRIFT_PHONE], [292, 190, 1, R.DRIFT_PHONE], [347, 230, 1, R.DRIFT_PHONE], [260, 178, 1, R.DRIFT_PHONE]].forEach(function (x) {
      const at = x[0] + 'x' + x[1] + ': ', a = { l: 20, t: 100, r: 20 + x[0], b: 100 + x[1] }, e = R.extents(bodies[x[2]], -3), rg = R.range(a, e), flat = rg.b - rg.t < 40;
      const inside = function (m, r, to) { assert(m.x + e.l >= to.l - 1e-6 && m.x + e.r <= to.r + 1e-6 && m.y + e.t >= to.t - 1e-6 && m.y + e.b <= to.b + 1e-6, at + 'whole inside: ' + [m.x, m.y]); };
      assert(rg.r - rg.l > 15, at + 'room to move sideways: ' + (rg.r - rg.l));
      for (let n = 0; n < 40; n++) {
        const m = R.create(rg, rand); let dashes = 0, went = 0, cur = rg, area = a;
        for (let hits = 1; hits <= 20; hits++) {
          for (let i = 0; i < 25; i++) {
            const x0 = m.x, y0 = m.y, was = m.dashing(), ms = 8 + rand() * 40; m.step(ms, cur, x[3]); inside(m, cur, area);
            const d = Math.hypot(m.x - x0, m.y - y0); if (!was) { assert(d <= x[3] * ms / 1000 + 1e-6, at + 'never faster than its speed'); went = Math.max(went, d / ms * 1000); }
          }
          eq(m.hit(hits, cur), hits % 4 === 0, at + 'a dash after every 4th hit'); if (m.dashing()) { dashes++; let ms = 0; while (m.dashing()) { m.step(10, cur, x[3]); inside(m, cur, area); ms += 10; } eq(ms, 320); }
          if (hits === 10) { area = { l: a.l + 5, t: a.t - 30, r: a.r - 5, b: a.b - 30 }; cur = R.range(area, e); m.keep(cur); inside(m, cur, area); } // the page was scrolled
        }
        eq(dashes, 5); near(went, x[3], at + 'its speed', 1);
      }
    });
    const none = R.range({ l: 0, t: 0, r: 100, b: 50 }, { l: -20, t: -40, r: 220, b: 130 }), still = R.create(none, rand); still.step(100, none, 270); eq(still.x, none.l, 'no room at all: it stays in the middle');
  });

  test('special: the Rework\'s way over the board changes no rule and draws from no seeded stream', function () {
    const play = function (moves) {
      const g = reworkGame(), s = g.s, R = PM.rework, rg = { l: 0, t: 0, r: 900, b: 300 }, m = moves && R.create(rg, Math.random); let t = g.t + 600; E.syncClock(s, t);
      for (let i = 1; i <= 20; i++) { t += 330; if (m) { for (let k = 0; k < 20; k++) m.step(16.5, rg, R.DRIFT); m.hit(i, rg); } E.syncClock(s, t); eq(E.hitRework(s, t).left, 20 - i); }
      E.syncClock(s, t + W(s)); E.endWeek(s); return JSON.stringify(PM.save.encodeState(s));
    };
    eq(play(true), play(false)); eq(play(true), play(true));
  });

  test('special: a missed Rework: its line, the Subtotal, and the month and year totals agree; the Job returns next month', function () {
    const g = reworkGame({ more: [jd({ id: 'Job-3', passings: 50, work: { ce: 6.5 } })] }), s = g.s; let t = g.t;
    E.syncClock(s, t += W(s)); eq(s.phase, 'friday');
    const st = E.endWeek(s).settlement;
    eq(st.missed.length, 1); eq(st.missed[0].jobId, 'Job-1'); eq(st.missed[0].passings, 300);
    const lines = st.lines.reduce(function (a, l) { return a + l.raw; }, 0);
    eq(st.clearedRaw, lines, 'what really cleared'); eq(st.rawPassings, lines - 300, 'the net number'); assert(st.rawPassings < 0, 'a week can be below 0: ' + st.rawPassings);
    const sum = function () { return s.settlements.reduce(function (a, x) { return a + x.rawPassings; }, 0); };
    eq(s.totals.rawPassings, sum()); eq(s.runTotals.rawPassings, sum()); assert(sum() >= 0);
    for (let w = 3; w <= 4; w++) { pickAny(s); s.equipped = []; s.nextWeekCards = []; t = runWeek(s, t); E.endWeek(s); }
    eq(s.monthResults[0].rawPassings, sum(), 'the month\'s result'); eq(jobOf(s, 'Job-1').stage, 'cleared', 'not back before the next month');
    E.continueToNextMonth(s); pickAny(s); E.startWeek(s, t);
    const j = jobOf(s, 'Job-1');
    eq(j.stage, 'ce'); eq(j.returned, true); eq(j.special, undefined); eq(j.passings, 300); eq(j.clearedWeek, null); eq(j.signOffs.length, 0);
    eq(s.jobs.filter(function (x) { return x.id === 'Job-1'; }).length, 1, 'the same number, once');
    t += W(s); E.syncClock(s, t); eq(E.endWeek(s).settlement.lines.filter(function (l) { return l.jobId === 'Job-1'; })[0].raw, 300, 'and pays again');
  });

  test('special: after a missed Rework Over Goal and the quarter budget use the net number, other cards what really cleared', function () {
    const g = reworkGame({ more: [jd({ id: 'Job-3', passings: 200, work: { ce: 6.5 } })] }), s = g.s;
    s.config.months[0].target = 100;
    s.config.tree.closeWeeks = [2, 24, 36, 48]; s.config.weeksPerMonth = 2; // Week 2 closes the month and the quarter
    ['over-goal', 'quarter-close'].forEach(function (n) { const f = s.config.cardFamilies.find(function (x) { return x.kind === 'fiscal' && (x.effects || []).some(function (e) { return e.type === (n === 'over-goal' ? 'overGoal' : 'quarterClose'); }); }); s.equipped.push({ familyId: f.id, rarity: null }); });
    s.special.returns = [];
    E.syncClock(s, g.t + W(s) * 2);
    const st = E.endWeek(s).settlement, line = function (type) { const f = s.config.cardFamilies.find(function (x) { return (x.effects || []).some(function (e) { return e.type === type; }); }); return { f: f.effects.find(function (e) { return e.type === type; }), l: st.weeklyBonuses.find(function (b) { return b.cardId === f.id; }) }; };
    const net = s.settlements[0].rawPassings + st.rawPassings, real = s.settlements[0].rawPassings + st.clearedRaw;
    eq(real - net, 300); assert(st.clearedRaw > 0);
    eq(line('overGoal').l.amount, Math.round(Math.max(0, net - 100) * line('overGoal').f.share), 'Over Goal: net');
    eq(line('quarterClose').l.amount, Math.round(real * line('quarterClose').f.share), 'Quarter Close: really cleared');
    eq(s.monthResults[0].quarter.rawPassings, net, 'the quarter budget: net');
  });

  test('special: a year that ignores every Rework adds up: each week is its lines less its missed ones, each month and the year their weeks', function () {
    runsOf().forEach(function (x) {
      const s = x.end;
      s.settlements.forEach(function (w) { eq(w.rawPassings, w.lines.reduce(function (a, l) { return a + l.raw; }, 0) - (w.missed || []).reduce(function (a, m) { return a + m.passings; }, 0), 'week ' + w.week); });
      s.monthResults.forEach(function (m, i) { eq(m.rawPassings, s.settlements.slice(i * 4, i * 4 + 4).reduce(function (a, w) { return a + w.rawPassings; }, 0), m.month); assert(m.rawPassings >= 0); });
      eq(s.runTotals.rawPassings, s.monthResults.reduce(function (a, m) { return a + m.rawPassings; }, 0));
      const c = s.special.count; eq(c.reworks, c.kept + c.missed); eq(c.lost, s.settlements.reduce(function (a, w) { return a + (w.missed || []).reduce(function (b, m) { return b + m.passings; }, 0); }, 0));
    });
    assert(runsOf()[0].end.special.count.missed > 0 && runsOf()[1].end.special.count.kept > 0);
  });

  test('special: the week\'s end waits for a Rework the player sped up to; the perk sheet holds one back but does not dodge it', function () {
    const g = reworkGame(), s = g.s; let t = g.t;
    s.simMs = W(s) - 1000; s.timeSpeed = FAST;
    t += 5000; E.syncClock(s, t); eq(s.phase, 'running', 'the week waits'); eq(s.simMs, W(s)); assert(E.reworkView(s).seconds < 20 && E.reworkView(s).seconds > 10);
    t += 30000; E.syncClock(s, t); eq(s.phase, 'friday', 'then it ends'); eq(E.endWeek(s).settlement.missed.length, 1);
    const h = E.createGame(testCfg([jd({ id: 'Job-1', passings: 300 })]), { seed: 5 });
    t = runWeek(h, T0); E.endWeek(h); pickAny(h); h.special.plan = [{ kind: 'rework', week: 2, at: 0.1 }];
    E.startWeek(h, t); E.holdSpecials(true);
    try { E.syncClock(h, t + W(h) * 0.5); eq(E.reworkView(h), null, 'held back'); E.syncClock(h, t + W(h) * 0.96); assert(E.reworkView(h), 'near the week\'s end it rises'); } finally { E.holdSpecials(false); }
  });

  test('special: a save and a reload in the middle of each special Job change nothing', function () {
    const same = function (s, t, more) {
      const r = reload(s, t); if (s.phase === 'running' && !s.paused) E.resume(r, t);
      [s, r].forEach(function (x) { more(x); E.syncClock(x, t + W(x) * 1.5); if (x.phase === 'friday') E.endWeek(x); });
      const strip = function (x) { const e = PM.save.encodeState(x); return JSON.stringify(e); };
      eq(strip(r), strip(s));
    };
    const e = specialGame([jd({ id: 'Job-B', work: { ce: 0.2, design: 0.4, activation: 0.2 } })], [{ kind: 'escalation', week: 1 }]);
    E.startWeek(e, T0); E.syncClock(e, T0 + D(e)); hit(e, 'Job-B', T0 + D(e), 20); assert(E.specialView(e, jobOf(e, 'Job-B')).workDone);
    same(e, T0 + D(e), function (x) { hit(x, 'Job-B', T0 + D(x), 1000); });
    const g = specialGame([jd({ id: 'Job-G', work: { ce: 2 } })], [{ kind: 'golden', week: 1 }]);
    E.startWeek(g, T0); hit(g, 'Job-G', T0, 50); assert(jobOf(g, 'Job-G').meter === 150);
    same(g, T0, function (x) { hit(x, 'Job-G', T0, 10); });
    const r = reworkGame(), t = r.t + 5000; E.syncClock(r.s, t); for (let i = 0; i < 4; i++) E.hitRework(r.s, t);
    same(r.s, t, function (x) { for (let i = 0; i < 3; i++) eq(E.hitRework(x, t).left, 15 - i); });
    // Also between a missed Rework and the Job's return, and while a Special Job is still to arrive.
    const w = specialGame([], [{ kind: 'escalation', week: 1 }]); w.schedule[1] = [{ atMs: 5000, jobs: [jd({ id: 'Job-B', work: LONG })] }];
    E.startWeek(w, T0); same(w, T0, function () {}); eq(jobOf(w, 'Job-B').special, 'escalation');
  });

  // An Escalation arriving in, or moving on to, a milestone whose slots others hold.
  const FIVE = ['ce', 'design', 'permit', 'construction', 'activation'];
  // The others start in that milestone first (the ones before it take them no time); the Escalation arrives half a day in.
  function atArrival(stage, slots, opts) {
    const w = { ce: 0.02, design: 0.02, permit: 0.02, construction: 0.02, activation: 0.02 }; w[stage] = 3;
    const own = opts && opts.jobs || ['Job-1', 'Job-2', 'Job-3'].map(function (id) { return jd({ id: id, permit: true, housings: 1, passings: 90, work: LONG }); });
    own.forEach(function (d) { d.work = Object.assign({}, d.work); FIVE.slice(0, FIVE.indexOf(stage)).forEach(function (k) { d.work[k] = 0.001; }); });
    const s = specialGame([jd({ id: 'Job-B', permit: true, passings: 200, housings: (opts && opts.housings) || 1, work: w })], [{ kind: 'escalation', week: 1 }], { starters: own, slots: Object.assign({ ce: 6, design: 6, permit: 6, construction: 6, activation: 6 }, { [stage]: slots }) });
    s.schedule[1][0].atMs = D(s) / 2;
    if (opts && opts.before) opts.before(s);
    let t = T0; E.startWeek(s, t); if (opts && opts.during) opts.during(s); t += D(s) / 2 + 1; E.syncClock(s, t);
    const b = jobOf(s, 'Job-B');
    for (let n = 0; n < 400 && b.stage !== stage; n++) { t += D(s) / 100; if (b.hp[b.stage]) b.hp[b.stage].left = 0; E.syncClock(s, t); }
    eq(b.stage, stage, 'the Escalation reached ' + stage);
    return { s: s, t: t, b: b };
  }
  const waitingIn = function (s, st) { return E.queueOrder(s, st).filter(function (j) { return !E.activeCount(j); }).map(function (j) { return j.id; }).join(); };

  test('special: an Escalation takes a slot at once in every milestone: free slots, full slots, one slot and no slot', function () {
    FIVE.forEach(function (st) {
      let g = atArrival(st, 4), n = function (id) { return E.activeCount(jobOf(g.s, id)); };
      eq(['Job-1', 'Job-2', 'Job-3', 'Job-B'].map(n).join(), '1,1,1,1', st + ', a free slot: nobody moves'); eq(g.s.special.events.some(function (e) { return e.what === 'bumped'; }), false);
      g = atArrival(st, 2);
      eq(['Job-1', 'Job-2', 'Job-3', 'Job-B'].map(n).join(), '1,0,0,1', st + ', full: the bottom active Job makes room'); eq(E.stageJobs(g.s, st)[0].id, 'Job-B', 'and it shows at the top');
      eq(waitingIn(g.s, st), 'Job-2,Job-3', st + ': front of the queue, before the one that waited'); eq(jobOf(g.s, 'Job-2').bumped, st);
      const u = jobOf(g.s, 'Job-2'); assert((u.cur || u.h[0]).progress > 0.3, st + ': with its work done so far');
      g = atArrival(st, 1); eq(['Job-1', 'Job-2', 'Job-3', 'Job-B'].map(n).join(), '0,0,0,1', st + ', one slot'); eq(waitingIn(g.s, st), 'Job-1,Job-2,Job-3');
      g = atArrival(st, 0); eq(['Job-1', 'Job-2', 'Job-3', 'Job-B'].map(n).join(), '0,0,0,0', st + ', no slot: it waits'); eq(waitingIn(g.s, st), 'Job-B,Job-1,Job-2,Job-3', 'first in the queue');
      g.s.config.stages.find(function (x) { return x.id === st; }).slots = 1; E.syncClock(g.s, g.t + 100); eq(n('Job-B'), 1, 'and takes the first slot there is');
    });
    // Slots lost to an issue while Jobs keep working in them: it still gets in, and no more units work than before.
    const g = atArrival('ce', 3, { during: function (s) { s.tempMods.push({ stage: 'ce', add: -2, untilAbs: 1e9, issueId: 'x', title: 'Crane' }); } }), s = g.s;
    eq(E.stageSlots(s, 'ce'), 1); eq(E.stageJobs(s, 'ce').map(E.activeCount).join(), '1,1,1,0', 'three still work, the Escalation among them');
  });

  test('special: the Job that made room keeps its work, comes back first, before a Golden Job is asked, and starts nothing a second time', function () {
    // A card that acts on every start in Design, one that pays there, and the tree's count of starts.
    const jobs = [jd({ id: 'Job-1', work: { design: 4 } }), jd({ id: 'Job-2', work: { design: 5 } }), jd({ id: 'Job-3', work: { design: 5 } })];
    const over = PM.config.cardFamilies.filter(function (f) { return f.stage === 'design' && (f.effects || []).some(function (e) { return e.hook === 'onStart'; }); });
    assert(over.length >= 3);
    over.forEach(function (f) {
      const g = atArrival('design', 2, { jobs: jobs, before: function (s) { s.equipped.push({ familyId: f.id, rarity: 'S' }); s.tree.levels['design-start'] = 1; } }), s = g.s, two = jobOf(s, 'Job-2');
      eq(two.bumped, 'design', f.name); eq(two.sentBack || 0, 0, 'not a send-back'); assert(two.cur.progress > 0, 'it had work done');
      const was = { work: two.cur.work, progress: two.cur.progress, cards: s.rng.cards, starts: s.tree.week.designStarts, hub: JSON.stringify(s.tree.hubCount), notes: two.notes.length, last: s.lastHub.design, stacks: JSON.stringify(s.cardStacks) };
      E.syncClock(s, g.t + D(s) / 2); eq(two.cur.progress, was.progress, 'it waits');
      const one = jobOf(s, 'Job-1'); one.cur.progress = one.cur.work; E.syncClock(s, g.t + D(s) / 2 + 1);
      eq(E.activeCount(two), 1, f.name + ': the next free slot is its own'); eq(two.bumped, undefined); eq(E.activeCount(jobOf(s, 'Job-3')), 0);
      near(two.cur.work, was.work, f.name + ': no card cut or added work'); assert(two.cur.progress - was.progress < 0.01, f.name + ': no head start');
      eq([s.rng.cards, s.tree.week.designStarts, JSON.stringify(s.tree.hubCount), two.notes.length, s.lastHub.design].join('/'), [was.cards, was.starts, was.hub, was.notes, was.last].join('/'), f.name + ': nothing counted twice');
    });
    // Expedite Fee at the next week's start passes it by.
    const x = atArrival('permit', 2, { jobs: jobs.map(function (j) { return jd({ id: j.id, permit: true, work: { permit: 9 } }); }) }), y = x.s, due = jobOf(y, 'Job-2');
    x.b.cur.work = 90; E.syncClock(y, x.t + W(y)); E.endWeek(y); pickAny(y); y.equipped = []; y.bonusBank = 1000; y.nextWeekCards = [{ familyId: 'permit-expedite', rarity: 'S', weeks: 1 }];
    const at = due.cur.progress; eq(due.bumped, 'permit'); E.startWeek(y, x.t + W(y)); eq(due.cur.progress, at, 'Expedite Fee'); assert(y.bonusBank < 1000 && jobOf(y, 'Job-3').cur.progress > 0, 'the next one in line is started');
    // A Golden Job keeps its slot while a normal Job can make room, and makes room when it is alone.
    let g = atArrival('ce', 2, { before: function (s) { jobOf(s, 'Job-2').special = 'golden'; jobOf(s, 'Job-2').meter = 0; } });
    eq(jobOf(g.s, 'Job-1').bumped, 'ce'); eq(E.activeCount(jobOf(g.s, 'Job-2')), 1, 'the Golden Job stays');
    g = atArrival('ce', 1, { before: function (s) { jobOf(s, 'Job-1').special = 'golden'; jobOf(s, 'Job-1').meter = 40; } });
    eq(jobOf(g.s, 'Job-1').bumped, 'ce'); eq(jobOf(g.s, 'Job-1').meter, 40); eq(E.followUpView(g.s, 'Job-1').available, false, 'no hits while it waits');
    // A Job sent to the front of the queue goes behind it.
    g = atArrival('design', 2, { jobs: [jd({ id: 'Job-9', permit: true, work: { design: 0.001, permit: 4 } })].concat(jobs) }); const s = g.s, late = jobOf(s, 'Job-9');
    eq(late.stage, 'permit'); eq(waitingIn(s, 'design'), 'Job-2,Job-3');
    s.issue = E.buildIssue(s, clone(PM.config.issues.templates.find(function (x) { return x.stage === 'permit'; })), late); s.issue.options[0].effects = [{ type: 'sendBack', to: 'design' }];
    E.resolveIssue(s, 0, g.t); eq(waitingIn(s, 'design'), 'Job-2,Job-9,Job-3');
  });

  test('special: by housing, one of its housings gets a slot this way and its others take the next free ones', function () {
    ['construction', 'activation'].forEach(function (st) {
      const jobs = [jd({ id: 'Job-1', housings: 2, passings: 90, work: LONG }), jd({ id: 'Job-2', housings: 2, passings: 90, work: LONG })];
      const g = atArrival(st, 3, { jobs: jobs, housings: 2 }), s = g.s, n = function (id) { return E.activeCount(jobOf(s, id)); };
      eq(['Job-1', 'Job-2', 'Job-B'].map(n).join(), '2,0,1', st + ': one housing made room');
      const u = jobOf(s, 'Job-1').h[0]; u.progress = u.work; E.syncClock(s, g.t + 1);
      eq(['Job-1', 'Job-2', 'Job-B'].map(n).join(), '1,0,2', st + ': its other housing is next');
      const v = jobOf(s, 'Job-1').h[1]; v.progress = v.work; const h = jobOf(s, 'Job-2').h[0].progress; E.syncClock(s, g.t + 2);
      eq(['Job-2', 'Job-B'].map(n).join(), '1,2', st + ': then the Job that made room'); assert(jobOf(s, 'Job-2').h[0].progress >= h && h > 0, 'with its work');
      // A Job with two housings in slots gives up one and keeps the other.
      const k = atArrival(st, 2, { jobs: [jobs[0]], housings: 1 }); eq(E.activeCount(jobOf(k.s, 'Job-1')), 1); eq(E.activeCount(k.b), 1); eq(jobOf(k.s, 'Job-1').bumped, st);
    });
  });

  test('special: clicks only take HP while there is some, then add work; a Golden Job at ×3 the same; no rest of a hit becomes work', function () {
    const s = specialGame([jd({ id: 'Job-B', passings: 300, work: LONG }), jd({ id: 'Job-G', work: LONG })], [{ kind: 'escalation', week: 1 }, { kind: 'golden', week: 1 }]);
    E.startWeek(s, T0); s.timeSpeed = FAST;
    const b = jobOf(s, 'Job-B'), g = jobOf(s, 'Job-G'), per = E.clickWorkDays(s);
    let r = hit(s, 'Job-B', T0); eq(r.hit, 8); eq(r.workDays, 0); eq(b.cur.progress, 0);
    b.hp.ce.left = 3; r = hit(s, 'Job-B', T0); eq(r.hit, 3, 'the last of it'); eq(r.workDays, 0); eq(b.cur.progress, 0, 'the rest of the hit is gone');
    eq(b.stage, 'ce', 'its work is still to do'); r = hit(s, 'Job-B', T0); eq(r.hit, undefined); near(r.workDays, per); near(b.cur.progress, per, 'like on a normal Job');
    b.cur.progress = b.cur.work - per / 2; hit(s, 'Job-B', T0); eq(b.stage, 'design', 'a click finishes the work'); eq(E.activeCount(b), 1); eq(b.cur.progress, 0);
    r = hit(s, 'Job-B', T0); eq(r.hit, 8, 'new HP in the next milestone');
    eq(g.special, 'golden'); g.meter = 795; r = hit(s, 'Job-G', T0); eq(r.hit, 5); eq(r.workDays, 0); eq(g.cur.progress, 0);
    r = hit(s, 'Job-G', T0); eq(r.hit, undefined); near(r.workDays, per); near(g.cur.progress, per); eq(g.meter, 800); near(E.specialView(s, g).mult, 3);
    // Golden Jobs keep their place in the queue.
    const q = specialGame([jd({ id: 'Job-1', housings: 3, passings: 700, work: LONG }), jd({ id: 'Job-G', work: LONG })], [{ kind: 'golden', week: 1 }], { slots: { ce: 1 } });
    E.startWeek(q, T0); eq(jobOf(q, 'Job-G').special, 'golden'); eq(waitingIn(q, 'ce'), 'Job-G'); eq(E.activeCount(jobOf(q, 'Job-1')), 1);
  });

  test('special: a save and a reload with a Job waiting that made room change nothing', function () {
    ['design', 'construction'].forEach(function (st) {
      const g = atArrival(st, 2), s = g.s, r = reload(s, g.t); E.resume(r, g.t);
      eq(jobOf(r, 'Job-2').bumped, st); eq(waitingIn(r, st), waitingIn(s, st));
      [s, r].forEach(function (x) { const j = jobOf(x, 'Job-1'), u = j.cur || j.h[0]; u.progress = u.work; E.syncClock(x, g.t + D(x)); });
      eq(E.activeCount(jobOf(r, 'Job-2')), 1, 'it came back'); eq(JSON.stringify(PM.save.encodeState(r)), JSON.stringify(PM.save.encodeState(s)));
    });
  });

  if (typeof module === 'object' && module.exports) test('special: a piece of the HP bar stays until the last of its HP is gone', function () {
    const F = require('../src/specialfx.js'), left = [[320, 12], [319.9, 12], [293.4, 12], [293.3, 11], [160, 6], [26.7, 2], [26.6, 1], [0.1, 1], [0, 0], [-1, 0]];
    left.forEach(function (x) { eq(F.cellsLeft(x[0], 320), x[1], x[0] + ' of 320'); });
    eq(F.cellsLeft(0, 0), 0); assert(F.MAX_FX_PHONE < F.MAX_FX && F.MAX_FX <= 100);
  });

  test('special: an Escalation neither adds nor leaves a slot in any milestone, on arrival, at each move, when it clears and when it is missed', function () {
    [false, true].forEach(function (miss) { [1, 2, 4].forEach(function (n) {
      const s = specialGame([jd({ id: 'Job-B', permit: true, passings: 200, housings: 2, work: { ce: 0.2, design: 0.2, permit: 0.2, construction: 0.2, activation: 0.2 } })], [{ kind: 'escalation', week: 1 }],
        { starters: ['Job-1', 'Job-2', 'Job-3', 'Job-4', 'Job-5'].map(function (id) { return jd({ id: id, permit: true, work: { ce: 0.3, design: 0.3, permit: 0.3, construction: 0.3, activation: 0.3 } }); }), slots: { ce: n, design: n, permit: n, construction: n, activation: n } });
      s.schedule[1][0].atMs = D(s) / 10;
      const base = s.config.stages.map(function (x) { return x.slots; }).join(), seen = {}; let t = T0; E.startWeek(s, t);
      for (let i = 0; i < 480 && s.phase === 'running'; i++) {
        t += D(s) / 100; const b = s.jobs.find(function (j) { return j.id === 'Job-B'; });
        if (b && b.special && b.hp[b.stage]) { b.hp[b.stage].left = 0; if (miss && b.stage === 'design') b.dueAbs = 0; }
        E.syncClock(s, t); if (b) seen[b.stage] = 1;
        s.config.stages.forEach(function (x) { eq(E.stageSlots(s, x.id), n, x.id); assert(E.stageJobs(s, x.id).reduce(function (a, j) { return a + E.activeCount(j); }, 0) <= n, x.id + ': no more at work than slots'); });
      }
      eq(s.config.stages.map(function (x) { return x.slots; }).join(), base); assert(seen.activation || seen.cleared, 'it went all the way');
      eq(s.special.count.cleared, miss ? 0 : 1);
    }); });
  });

  test('special: an Escalation\'s HP is what it draws times 0.65 in week 3, up to 1.25 in week 44, in whole numbers; one in an older save keeps its HP', function () {
    const at = function (week, scale) {
      const c = testCfg([], {}); if (scale) c.special.escalation.hpScale = scale;
      const s = E.createGame(c, { seed: 5 }); s.week = week; s.schedule[week] = [{ atMs: 0, jobs: [jd({ id: 'Job-B' })] }]; s.special.plan = [{ kind: 'escalation', week: week }];
      E.startWeek(s, T0); const b = jobOf(s, 'Job-B'); eq(b.special, 'escalation'); return { s: s, hp: ['ce', 'design', 'permit', 'construction', 'activation'].map(function (k) { return b.hp[k].max; }), rng: s.rng.special };
    };
    [[3, 0.65], [44, 1.25], [23, 0.65 + 0.6 * 20 / 41], [1, 0.65]].forEach(function (x) {
      const plain = at(x[0], [1, 1]), now = at(x[0]);
      eq(now.hp.join(), plain.hp.map(function (n) { return Math.round(n * x[1]); }).join(), 'week ' + x[0]); eq(now.rng, plain.rng, 'the draw is the same');
    });
    const s = at(10, [1, 1]).s, hp = JSON.stringify(jobOf(s, 'Job-B').hp); delete s.config.special.escalation.hpScale;
    [undefined, [0.9, 1.2]].forEach(function (old) { if (old) s.config.special.escalation.hpScale = old; const r = reload(s, T0); eq(JSON.stringify(jobOf(r, 'Job-B').hp), hp); eq(r.config.special.escalation.hpScale.join(), '0.65,1.25', 'the ones still to come follow the rule'); });
  });

  test('special: a save without Special Jobs (18.x, and 19.0 step 1) loads and gets them for the weeks still to come', function () {
    const plan = E.newRun(uiCfg(), { seed: 77 }).special.plan;
    [10, 9].forEach(function (version) {
      const s = AP.playMonth(E, uiCfg(function (c) { c.special.on = false; }), { seed: 77, months: 3 }).state;
      const env = clone(JSON.parse(saveText(s))), x = env.state;
      delete x.special; delete x.config.special; delete x.rng.special;
      if (version === 9) { env.version = 9; x.config.weekSeconds /= 2; x.config.timeSpeeds = [1, 1.5, 3, 5]; x.timeSpeed = 1; x.config.followUp.workDaysPerClickAt1x *= 2;
        x.jobs.forEach(function (j) { j.arrivedAbs /= 2; j.enteredAbs /= 2; if (j.clearedAtMs) j.clearedAtMs /= 2; }); Object.keys(x.schedule).forEach(function (w) { x.schedule[w].forEach(function (b) { b.atMs /= 2; }); }); x.simMs /= 2; }
      const p = PM.save.parseSave(JSON.stringify(env)); assert(p.ok, 'version ' + version + ': ' + p.reason);
      const l = PM.save.loadEnvelope(p.envelope, T0).state, from = l.nextIssuePlan.week + 1;
      eq(l.special.year, 1); eq(planText(l), JSON.stringify(plan.filter(function (q) { return q.week >= from; })), 'the seed\'s own weeks from week ' + from + ' on');
      assert(l.special.plan.length >= 5, 'weeks to come: ' + l.special.plan.length); eq(l.config.special.on, true);
      AP.playOneWeek; let t = T0; // it plays on, with them
      if (l.phase === 'recap') E.continueToNextMonth(l);
      for (let w = 0; w < 24; w++) { if (l.phase === 'draft') pickAny(l); E.startWeek(l, t); while (l.phase === 'running') { t += 10000; E.syncClock(l, t); if (l.issue) E.resolveIssue(l, 0, t); if (l.issue) E.acceptResult(l, t); } E.endWeek(l); if (l.phase === 'recap') E.continueToNextMonth(l); }
      assert(l.special.count.escalations + l.special.count.golden + l.special.count.reworks >= 3, JSON.stringify(l.special.count));
    });
  });

  test('special: the test options start one as soon as they can; ?issue= wins its week and the special Job moves on', function () {
    const run = function (kind, weeks) { const c = clone(PM.config); c.testSpecial = kind; const s = E.newRun(c, { seed: 4 }), r = AP.playMonth(E, c, { seed: 4, months: weeks / 4 }).state; return { plan: s.special.plan, end: r }; };
    const e = run('escalation', 4), g = run('golden', 4), r = run('rework', 4);
    eq(e.plan.filter(function (p) { return p.kind === 'escalation'; })[0].week, 1); eq(e.end.special.count.escalations, 1);
    eq(g.plan.filter(function (p) { return p.kind === 'golden'; })[0].week, 1); assert(g.end.special.count.golden >= 1);
    eq(r.end.special.count.reworks, 1, 'a Rework in January'); assert(r.end.special.plan.some(function (p) { return p.kind === 'rework' && p.week <= 4; }));
    const c = clone(PM.config); c.testSpecial = 'escalation'; c.testIssue = ['ce-survey-gap'];
    const s = E.newRun(c, { seed: 4 }); E.pickOpening(s, 0); E.startWeek(s, T0);
    eq(s.weekPlan.test, true, 'the issue has its week'); const w = s.special.plan.filter(function (p) { return p.kind === 'escalation'; })[0].week; assert(w > 1, 'moved to week ' + w);
    const off = clone(PM.config); off.special.on = false; eq(E.newRun(off, { seed: 4 }).special.plan.length, 0);
  });

  // ---------- Build 20: how Jobs are made and what is known of them (design/jobs.md) ----------
  const yearOf = function (seed, year, cfg) { const s = E.newRun(cfg || PM.config, { seed: seed }); while (year && s.year < year) { Object.assign(s, { phase: 'recap', runComplete: true }); s.runTotals.rawPassings = 1e6; E.startNextYear(s); } return s; };
  const scheduled = function (s) { return Object.keys(s.schedule).reduce(function (l, w) { s.schedule[w].forEach(function (b) { l = l.concat(b.jobs); }); return l; }, []); };
  const sum = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
  const yearText = function (s) { return JSON.stringify([s.schedule, s.jobs.map(function (j) { return [j.passings, j.lines, j.load, j.made]; })]); };
  test('jobs: on 200 seeds Year 1\'s scheduled Jobs add up to exactly 46,500, each housing a fair part, 1 to 4 housings, loads and lines in range', function () {
    const r = PM.config.jobRules, count = [0, 0, 0, 0], lines = {}; let jobs = 0, noLoad = 0, shares = [];
    for (let seed = 1; seed <= 200; seed++) {
      const list = scheduled(yearOf(seed)); let multi = 0;
      eq(sum(list.map(function (d) { return d.passings; })), 46500, 'seed ' + seed);
      list.forEach(function (d) {
        jobs++; count[d.housings - 1]++; if (d.housings > 1) multi++;
        if (d.passings < r.passings.min || d.lines.length !== d.housings || d.load.length !== d.housings || sum(d.housingDetails.map(function (h) { return h.passings; })) !== d.passings) throw new Error('seed ' + seed + ': ' + JSON.stringify(d));
        const even = d.passings / d.housings;
        d.housingDetails.forEach(function (h) { if (Math.abs(h.passings - even) > 0.2 * even + d.housings) throw new Error('seed ' + seed + ': an uneven housing ' + JSON.stringify(d.housingDetails)); });
        const none = d.load.every(function (x) { return x === 0; }); if (none) noLoad++;
        if (!none && !d.load.every(function (x) { return x >= 1 && x <= 24; })) throw new Error('seed ' + seed + ': load ' + d.load);
        d.lines.forEach(function (l) { lines[l] = (lines[l] || 0) + 1; });
      });
      shares.push(multi / list.length);
    }
    near(noLoad / jobs, 0.12, 'Jobs without any load', 0.01);
    near(count[0] / jobs, 0.65, 'one housing', 0.03); near(count[3] / jobs, 0.02, 'four housings', 0.01);
    eq(Object.keys(lines).sort().join(), 'aerial,both,underground'); near(lines.aerial / lines.underground, 1, 'as many aerial as underground', 0.05);
    assert(Math.max.apply(null, shares) - Math.min.apply(null, shares) > 0.1, 'some years have many more multi-housing Jobs than others');
  });
  test('years: Year 1 is exactly Build 20\'s on 200 seeds (Jobs, their make-up and numbers, the Special Jobs\' weeks, every random stream)', function () {
    const streams = ['arrivals', 'issues', 'draft', 'opening', 'risk', 'reroll', 'scope', 'reserve', 'reserveBase', 'ends', 'cards', 'special'], parts = [];
    for (let seed = 1; seed <= 200; seed++) {
      const s = yearOf(seed);
      parts.push(fnv(JSON.stringify([s.schedule, s.jobs, s.special.plan, s.config.months, s.nextId, streams.map(function (k) { return s.rng[k]; })])));
    }
    eq(fnv(parts.join()), '2944c67b:3199', 'as recorded with release 20.0');
  });
  test('years: on 60 seeds every later year has 12% more scheduled Jobs than the last and its own total (46,500, then x passingsGrowth), numbered as they arrive, with small Jobs still coming', function () {
    const g = PM.config.years, share = [0, 0, 0, 0], small = [0, 0, 0, 0];
    for (let seed = 1; seed <= 60; seed++) {
      let before = 0;
      for (let y = 1; y <= 4; y++) {
        const s = yearOf(seed, y), list = scheduled(s), pass = list.map(function (d) { return d.passings; }), at = 'seed ' + seed + ' year ' + y;
        eq(sum(pass), Math.round(g.passingsGrowth.slice(0, y - 1).reduce(function (t, x) { return t * x; }, 46500)), at + ': passings');
        if (y > 1) eq(list.length, Math.round(before * g.jobsGrowth), at + ': Jobs');
        const ids = list.map(function (d) { return +d.id.slice(4); }); eq(ids.every(function (n, i) { return !i || n === ids[i - 1] + 1; }), true, at + ': numbered in order'); eq(s.nextId, ids[ids.length - 1] + 1, at + ': the next number');
        Object.keys(s.schedule).forEach(function (w) { const n = s.schedule[w].reduce(function (a, b) { return a + b.jobs.length; }, 0); if (n < s.config.arrivals.minJobsPerWeek) throw new Error(at + ': ' + n + ' Jobs in week ' + w); });
        const mean = sum(pass) / pass.length; share[y - 1] += pass.filter(function (p) { return p <= 0.4 * mean; }).length / pass.length / 60; small[y - 1] += pass.filter(function (p) { return p <= 60; }).length / pass.length / 60; before = list.length;
      }
    }
    // The spread keeps its shape as the average Job grows, so each year has as many Jobs far under its own average.
    share.forEach(function (x, i) { near(x, share[0], 'Year ' + (i + 1) + ': Jobs under 0.4 x the year\'s average', 0.025); });
    assert(small.every(function (x) { return x > 0.12; }), 'Jobs of 60 passings or fewer, by year: ' + small.map(function (x) { return (100 * x).toFixed(1) + '%'; }).join(', '));
  });
  test('jobs: the same seed always makes the same year, whatever the player does; Year 2 is another year; another seed too', function () {
    [1, 4, 77].forEach(function (seed) {
      eq(yearText(yearOf(seed)), yearText(yearOf(seed)), 'seed ' + seed + ' twice');
      assert(yearText(yearOf(seed)) !== yearText(yearOf(seed + 1)), 'another seed');
      const a = yearOf(seed), b = yearOf(seed, 2), pass = function (s) { return scheduled(s).map(function (d) { return d.passings; }).join(); };
      assert(pass(a) !== pass(b) && JSON.stringify(E.yearCharacter(a)) !== JSON.stringify(E.yearCharacter(b)), 'Year 2 differs from Year 1'); eq(sum(scheduled(b).map(function (d) { return d.passings; })), E.yearTotal(b), 'and has its own total');
    });
    // Two ways to play the same seed: every scheduled Job that arrived in both is the same Job, to its permits.
    const cfg = clone(PM.config); cfg.special.on = false;
    const one = AP.playRun(E, cfg, { seed: 12, strategy: 'passive' }).state, two = AP.playRun(E, cfg, { seed: 12, strategy: 'mixed-plus' }).state;
    const facts = function (s) { return s.jobs.filter(function (j) { return !j.reserveIntake && j.permits && j.housingDetails; }).map(function (j) { return [j.name, j.basePassings, j.lines.join('+'), j.load.join('+'), j.housingDetails.map(function (h) { return h.scope.join('/'); }).join(';'), j.permits.join('/'), j.noPermit].join('|'); }); };
    const x = facts(one), y = facts(two), both = x.filter(function (f) { return y.indexOf(f) >= 0; });
    assert(both.length > 150 && both.length >= Math.min(x.length, y.length) - 8, 'the same Jobs with the same finds: ' + both.length + ' of ' + x.length + ' and ' + y.length);
  });
  test('jobs: permits come from what Design finds (at most 3), and a Job without one says why: private property, or nothing to dig or string', function () {
    const seen = { private: 0, nothing: 0, permits: 0 }, names = {}, d = PM.config.scopedJobs.design; let jobs = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = yearOf(seed);
      scheduled(s).forEach(function (def) {
        const m = E.madeOf(s, def), under = def.lines.some(function (l) { return l !== 'aerial'; }), above = def.lines.some(function (l) { return l !== 'underground'; }), has = function (n) { return m.permits.indexOf(n) >= 0; }; jobs++;
        const work = function (n) { return m.scope.some(function (x) { return x.indexOf(n) >= 0; }); };
        const bad = has('Bore') && !(under && (work(d.fiber) || work(d.coax))) || (has('Vault') || has('Pedestals')) && !work(d.pedestal) || (has('Overlash') || has('Power supply')) && !above || m.permits.length > 3 ||
          (m.permits.length ? m.noPermit !== null || !(m.permit > 0) : ['private', 'nothing'].indexOf(m.noPermit) < 0 || m.permit !== 0) || new Set(m.permits).size !== m.permits.length;
        if (bad) throw new Error('seed ' + seed + ': ' + JSON.stringify([def.lines, m]));
        if (work(d.pedestal) && !(under && def.load.some(function (x) { return x > 0; }))) throw new Error('pedestal work without a line below the ground');
        seen[m.noPermit || 'permits']++; m.permits.forEach(function (n) { names[n] = 1; });
      });
    }
    near(seen.permits / jobs, 0.63, 'Jobs that need a permit', 0.03); assert(seen.private > 0 && seen.nothing > 0, JSON.stringify(seen));
    eq(Object.keys(names).sort().join(), 'Bore,Bus stop,Overlash,Pedestals,Power supply,Streetcar line,Traffic plan,Vault');
    eq(PM.feedback.NO_PERMIT.private + ' / ' + PM.feedback.NO_PERMIT.nothing, 'private property / nothing to dig or string');
    // In a game: no permit skips Permitting, and the Job keeps its reason.
    const s = AP.playRun(E, PM.config, { seed: 5, strategy: 'passive' }).state;
    const done = s.jobs.filter(function (j) { return j.scopeRevealed && j.load; });
    assert(done.length > 100 && done.every(function (j) { return j.permitRequired === j.permits.length > 0 && !!j.noPermit === !j.permitRequired && !j.made; }), 'every designed Job');
    assert(done.some(function (j) { return !j.permitRequired && !j.started.permit; }), 'without a permit: no Permitting');
  });
  test('jobs: Small Jobs (150 passings or fewer) and Big Jobs (more) decide the cards, sign-offs, upgrades and queue rule in Capacity Engineering and Design; the field still goes by housings; an old year by housings everywhere', function () {
    const game = function (cards, cfg) { const s = E.createGame(Object.assign(cfg || testCfg([]), { starter: { count: 0, jobs: [jd({ id: 'S', housings: 3, passings: 150 }), jd({ id: 'B', passings: 151 })] } })); s.equipped = (cards || []).map(function (id) { return { familyId: id, rarity: 'C' }; }); return s; };
    const bonus = function (s, id, st) { return E.speedBonus(s, E.jobById(s, id), st); };
    [['ce', 'ce-smallLane', 'S', 'B'], ['design', 'design-smallLane', 'S', 'B'], ['ce', 'ce-overbuilt', 'B', 'S'], ['design', 'design-poleLoading', 'B', 'S'], ['construction', 'construction-smallLane', 'B', 'S']].forEach(function (x) {
      const s = game([x[1]]); assert(bonus(s, x[2], x[0]) > 0, x[1] + ' speeds ' + x[2]); eq(bonus(s, x[3], x[0]), 0, x[1] + ' not ' + x[3]);
    });
    const old = function (id) { return game([id], rules19(testCfg([]))); };
    assert(bonus(old('ce-smallLane'), 'B', 'ce') > 0 && bonus(old('ce-smallLane'), 'S', 'ce') === 0, 'an old year: one housing'); assert(bonus(old('ce-overbuilt'), 'S', 'ce') > 0 && bonus(old('ce-overbuilt'), 'B', 'ce') === 0, 'an old year: 2+ housings');
    // No card, upgrade or queue rule of the two milestones goes by housings any more, in its rule or its words.
    PM.config.cardFamilies.filter(function (f) { return f.stage === 'ce' || f.stage === 'design'; }).forEach(function (f) {
      f.effects.forEach(function (e) { const at = e.stage || f.stage; if ((at === 'ce' || at === 'design') && e.if && (e.if.housings !== undefined || e.if.housingsAtLeast !== undefined)) throw new Error(f.id + ' still goes by housings'); if (e.rule === 'smallestFirst') throw new Error(f.id); });
      assert(!/(single|multi|one|1|2\+)[- ]housing/i.test(f.text + ' ' + (f.trigger || '')), f.id + ': ' + f.text);
    });
    eq(PM.save.cards19().filter(function (f, i) { return JSON.stringify(f) !== JSON.stringify(PM.config.cardFamilies[i]); }).map(function (f) { return f.id; }).sort().join(), 'ce-milestoneCredit,ce-overbuilt,ce-smallLane,ce-stickyNote,design-milestoneCredit,design-poleLoading,design-smallLane', 'the seven cards that changed');
  });
  test('jobs: what is known comes step by step (housings halfway through Design, the rest when it is finished) and stays known when a Job is sent back', function () {
    const cfg = clone(PM.config); cfg.special.on = false; cfg.issues.chance = 0;
    const s = E.newRun(cfg, { seed: 4 }), FB = PM.feedback; E.pickOpening(s, 0); E.startWeek(s, T0);
    const j = s.jobs.find(function (x) { return x.housings === 2 && x.load; }) || s.jobs[0], level = function () { const k = E.jobKnown(j); return [k.housings, k.scope, k.lines !== null].join(); }, say = function () { return FB.tileStatus(j, false, null, E.jobKnown(j)).text; };
    eq(level(), 'false,false,false'); eq(say(), 'Not designed');
    s.config.stages[0].slots = 20; s.config.stages[1].slots = 20; let t = T0; const step = function () { t += 200; E.syncClock(s, t); };
    while (j.stage === 'ce') step();
    eq(say(), 'Drawing'); while (j.cur.progress < j.cur.work * 0.49 - 0.02) step(); eq(level(), 'false,false,false', 'not before half of Design');
    while (j.cur && j.cur.progress < j.cur.work * 0.5) step(); eq(level(), 'true,false,false', 'halfway: the housings'); const n = j.housings + (j.housings === 1 ? ' housing' : ' housings'); eq(say(), n); eq(FB.revealText(j, E.jobKnown(j)), n);
    j.cur.work += 5; step(); eq(level(), 'true,false,false', 'more work hides nothing again'); j.cur.work -= 5;
    while (j.stage === 'design') step(); eq(level(), 'true,true,true', 'Design finished: everything');
    assert(/^(Aerial|Underground|Mixed), (\d permits?|no permit)$/.test(FB.revealText(j, E.jobKnown(j))), FB.revealText(j, E.jobKnown(j)));
    if (j.stage === 'permit') eq(say(), j.permits[0] + (j.permits.length > 1 ? ' +' + (j.permits.length - 1) : '')); else eq(say(), FB.LINE_NAMES[E.jobKnown(j).lines]);
    eq(FB.tileStatus(j, false, { count: 2, pos: 3 }, E.jobKnown(j)).text, 'Queue #3'); eq(FB.tileStatus(j, true, { count: 2, pos: 3 }, E.jobKnown(j)).text, 'Issue');
    // Sent back to Design by an issue: its scope, lines and permits stay.
    let g = null;
    for (let rs = 1; rs < 200 && !g; rs++) { // a real send-back, of a Job of the new kind
      const q = issueGame(['permit-drawings'], [jd({ id: 'P', housings: 2, permit: true, work: { permit: 2 } })], null, 0.2, rs), p = E.jobById(q, 'P');
      Object.assign(p, { lines: ['aerial', 'both'], load: [3, 0], housingsKnown: true, permits: ['Bore', 'Overlash'], noPermit: null, scoped: true, scopeRevealed: true });
      for (let u = T0; u <= T0 + W(q) && !q.issue; u += D(q) / 20) E.syncClock(q, u);
      if (E.resolveIssue(clone(q), 1, T0).outcome.success === false) g = q;
    }
    const p = E.jobById(g, 'P'); E.resolveIssue(g, 1, T0); eq(p.stage, 'design', 'sent back');
    eq(JSON.stringify(E.jobKnown(p)), '{"housings":true,"scope":true,"lines":"mixed"}', 'still known'); eq(FB.tileStatus(p, false, null, E.jobKnown(p)).text, 'Mixed'); eq(p.permits.join(), 'Bore,Overlash');
  });
  test('jobs: the drawing has one box per housing, always, once the housings are known (every Job of ten years, in every milestone)', function () {
    const count = function (s, re) { return (s.match(re) || []).length; }, seen = {};
    for (let seed = 1; seed <= 10; seed++) scheduled(yearOf(seed)).forEach(function (d) {
      const n = d.lines.length, draw = function (known, stage, units) { return PM.feedback.jobCells({ lines: d.lines, housings: n }, known, units || [], stage); };
      const none = draw({ housings: false, scope: false }, 'ce'); eq(count(none, /<rect/g), 1); assert(/>\?</.test(none), 'one question mark');
      const some = draw({ housings: true, scope: false }, 'design'); eq(count(some, /<rect/g), n); eq(count(some, /class="cell"/g), n, 'nothing says which kind');
      ['design', 'permit', 'construction', 'activation'].forEach(function (stage) {
        const cells = draw({ housings: true, scope: true }, stage, d.lines.map(function (_, i) { return { done: i === 0, active: i === 1 }; })).split('<span class="cell').slice(1);
        eq(cells.length, n);
        cells.forEach(function (c, i) {
          const line = d.lines[i]; seen[line + (n > 1 ? '+' : '')] = 1;
          eq(count(c, /<rect/g), 1, line + ': one box'); eq(/ y="18.5"/.test(c), line === 'underground', line + ': where its box is');
          eq(count(c, /class="pole( left)?"/g), line === 'underground' ? 0 : 2); eq(count(c, /pole down/g), line === 'both' ? 1 : 0, line + ': the line down the pole'); eq(/underground/.test(c), line !== 'aerial', 'the dashed line');
          if (stage === 'construction' || stage === 'activation') eq(/^[^"]* (done|busy)"/.exec(c) ? 1 : 0, i < 2 ? 1 : 0, 'filled as its housing is');
        });
      });
    });
    eq(Object.keys(seen).sort().join(), 'aerial,aerial+,both,both+,underground,underground+', 'every kind, alone and with others');
  });
  test('jobs: every issue still works on the new Jobs, known or not (each option, a win and a loss), and before Design no issue text differs with what is hidden', function () {
    const cfg = clone(PM.config); cfg.special.on = false; cfg.issues.chance = 0;
    const base = E.newRun(cfg, { seed: 21 }); base.config.issues.chance = 0; E.pickOpening(base, 0); E.startWeek(base, T0);
    let t = T0; while (base.week < 5) { t += 2000; E.syncClock(base, t); if (base.phase === 'friday') E.endWeek(base); if (base.phase === 'recap') E.continueToNextMonth(base); if (base.phase === 'draft') pickAny(base); if (base.phase === 'ready') E.startWeek(base, t); }
    t += W(base) * 0.4; E.syncClock(base, t); let tried = 0;
    cfg.issues.templates.forEach(function (tpl) {
      const at = base.jobs.find(function (j) { return j.stage === tpl.stage && E.activeCount(j) > 0; }); if (!at) return;
      const texts = [0, 1].map(function (v) {
        const s = clone(base); s.lastRealMs = t; const j = E.jobById(s, at.id);
        if (v && j.made) { j.housings = j.housings === 1 ? 3 : 1; j.lines = Array(j.housings).fill('both'); j.load = Array(j.housings).fill(24); j.housingDetails = Array.from({ length: j.housings }, function (_, i) { const n = Math.floor(j.passings / j.housings); return { scope: null, passings: i ? n : j.passings - n * (j.housings - 1) }; }); j.made = { scope: Array(j.housings).fill([]), construction: Array(j.housings).fill(1), permits: ['Bore'], noPermit: null, permit: 1 }; j.work.construction = Array(j.housings).fill(null); j.work.activation = Array(j.housings).fill(0.2); j.housingsKnown = false; }
        s.issue = E.buildIssue(s, tpl, tpl.wide ? null : j); const say = JSON.stringify([s.issue.title, s.issue.text, s.issue.options.map(function (o, i) { return [o.label, o.consequences, o.success && o.success.consequences, o.failure && o.failure.consequences, E.optionNotes(s.issue, i)]; })]);
        [[0], [1, 1], [1, 0]].forEach(function (c) {
          const q = clone(s); q.lastRealMs = t; if (c.length > 1 && q.issue.options[1].chance !== undefined) q.issue.options[1].chance = c[1];
          const r = E.resolveIssue(q, c[0], t); if (r.pending) E.acceptResult(q, t); eq(r.ok, true, tpl.id); const job = E.jobById(q, at.id);
          if (job.housings !== j.housings || job.lines.join() !== j.lines.join()) throw new Error(tpl.id + ' changed the Job\'s make-up'); tried++;
          for (let k = 1; k < 40 && q.phase === 'running'; k++) E.syncClock(q, t + k * 2000); // and plays on
        });
        return say;
      });
      if (tpl.stage === 'ce' || tpl.stage === 'design' && !E.jobKnown(E.jobById(base, at.id)).housings) eq(texts[0], texts[1], tpl.id + ': its words give nothing away');
    });
    assert(tried > 200, 'choices tried: ' + tried);
  });
  test('stats (Build 20): aerial, underground and mixed Jobs, Jobs with and without permits, only of what is known; a history entry from before still opens', function () {
    const s = E.newRun(PM.config, { seed: 4 }); let j = PM.stats.snapshot(s, E).jobs;
    eq(JSON.stringify([j.lines, j.permits, j.avgHousings]), '[{"aerial":0,"underground":0,"mixed":0},{"needed":0,"none":0},null]', 'nothing is known yet, and nothing is given away');
    const y = AP.playRun(E, PM.config, { seed: 4, strategy: 'passive' }).state; j = PM.stats.snapshot(y, E).jobs; const seen = y.jobs.filter(function (x) { return x.scopeRevealed; });
    eq(j.lines.aerial + j.lines.underground + j.lines.mixed, seen.length); eq(j.permits.needed + j.permits.none, seen.length); eq(j.permits.needed, seen.filter(function (x) { return x.permits.length; }).length);
    const snap = PM.stats.snapshot(y, E), meta = { status: 'finished', seed: 4, seedSource: 'chosen', build: '20', custom: false, customOptions: [], progressLabel: 'Year complete' }, page = function (x) { return PM.statsui.tabHtml('jobs', x, meta, PM.config); };
    assert(/Aerial, underground and mixed Jobs/.test(page(snap)) && /Jobs with and without permits/.test(page(snap)), 'both rows');
    const before = clone(snap); delete before.jobs.lines; delete before.jobs.permits; const text = page(before); assert(!/with and without permits|undefined|NaN/.test(text) && /Needed permits/.test(text), 'without them');
  });
  test('save: a mid-year 19.0 (v10) save migrates to Build 20 (v11): clicks at the new value at once, its Jobs and the rest of its year on the old rules, the new rules from the next year', function () {
    const cfg = rules19(); cfg.special.on = false; cfg.months.forEach(function (m) { m.target = 10; }); cfg.starter.count = 4; cfg.autoWeekReport = true; // as the page starts a run
    const make = function () { const s = E.newRun(cfg, { seed: 31 }); let t = T0; E.pickOpening(s, 0); E.startWeek(s, t); return { s: s, t: t }; };
    const run = function (s, t, until) { // passes the time with Safe choices and the first card, until (week, share) or the year's end
      while (!(s.week > until[0] || s.week === until[0] && s.phase === 'running' && s.simMs >= until[1] * W(s))) {
        if (s.phase === 'running') { t += 3000; E.syncClock(s, t); if (s.issue) { const r = E.resolveIssue(s, 0, t); if (r.pending) E.acceptResult(s, t); } }
        else if (s.phase === 'friday') E.endWeek(s); else if (s.phase === 'draft') pickAny(s); else if (s.phase === 'ready') E.startWeek(s, t); else if (s.runComplete) break; else E.continueToNextMonth(s);
      } return t; };
    const a = make(); let t = run(a.s, a.t, [10, 0.4]); E.pause(a.s, t);
    const e = JSON.parse(saveText(a.s)); asBuild20(e.state); e.version = 10; e.build = '19'; e.run.build = '19'; e.state.config.followUp.workDaysPerClickAt1x = 0.002;
    const p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); eq(p.fromVersion, 10); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '19', 'the run keeps its build');
    // Nothing else of the run changes: not one setting is lost (the page's own autoWeekReport among them), added or replaced.
    const was = clone(e.state), now = clone(p.envelope.state); eq(was.config.autoWeekReport, true); eq(now.stats.feats, PM.stats.NOT_TRACKED, 'the best moments (25.0) are not tracked this year'); now.stats.feats = was.stats.feats; delete now.config.nextYear; asBuild20(now); now.config.followUp.workDaysPerClickAt1x = 0.002; eq(JSON.stringify(now), JSON.stringify(was), 'the rest of the run as it was');
    const L = PM.save.loadEnvelope(p.envelope, t).state;
    eq(L.config.autoWeekReport, true); eq(L.config.followUp.workDaysPerClickAt1x, 0.01, 'the new click value'); eq(L.config.jobRules, undefined, 'the old Job rules'); assert(L.config.nextYear, 'the new ones wait');
    eq(JSON.stringify(PM.save.encodeState(L).jobs), JSON.stringify(e.state.jobs), 'every Job as it was'); eq(JSON.stringify(L.schedule), JSON.stringify(a.s.schedule), 'and every Job to come');
    const old = L.jobs.find(function (j) { return j.stage === 'ce' || j.stage === 'design'; }) || L.jobs[0]; eq(JSON.stringify(E.jobKnown(old)), JSON.stringify({ housings: true, scope: old.scopeRevealed, lines: null }), 'an old Job shows its housings (its row of dots)');
    assert(/multi-housing/i.test(E.describeCard(L, { familyId: 'ce-milestoneCredit', rarity: 'C' }).effect), 'the cards keep their words');
    E.resume(a.s, t); E.resume(L, t); run(a.s, t, [48, 2]); t = run(L, t, [48, 2]);
    eq(play(L), play(a.s), 'the rest of its year is the game it would have been'); eq(L.runComplete, true); eq(L.jobs.some(function (j) { return j.load; }), false, 'no new Jobs in it');
    const saved = reload(L, t); eq(JSON.stringify(saved.config.nextYear), JSON.stringify(L.config.nextYear), 'saved again, the new rules still wait');
    const before = E.scheduledJobs(saved.schedule), r = E.startNextYear(saved); eq(r.ok, true, r.reason); eq(saved.config.nextYear, undefined); eq(JSON.stringify(saved.config.jobRules), JSON.stringify(PM.config.jobRules)); eq(JSON.stringify(saved.config.cardFamilies), JSON.stringify(PM.config.cardFamilies), 'the cards by passings');
    const list = scheduled(saved); eq(sum(list.map(function (d) { return d.passings; })), E.yearTotal(saved, 2), 'the next year has new Jobs'); eq(list.length, Math.round(before * 1.12), '12% more of them'); assert(list.every(function (d) { return d.load && d.lines; }));
    assert(saved.jobs.filter(function (j) { return j.stage !== 'cleared'; }).every(function (j) { return !j.load; }) , 'what came along from the old year stays an old Job'); eq(PM.save.parseSave(saveText(saved)).ok, true);
    // Damaged data is refused.
    const bad = JSON.parse(saveText(yearOf(4))); bad.state.jobs[0].load.push(1); eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'a load too many'); const bad2 = JSON.parse(saveText(yearOf(4))); bad2.state.config.jobRules = {}; eq(PM.save.parseSave(JSON.stringify(bad2)).ok, false, 'broken rules');
  });

  test('save: a 20.0 (v11) save mid-year: the year keeps its goal, its Jobs and its unlocks; the next year follows the new goal and growth', function () {
    const s = E.newRun(PM.config, { seed: 9 }); E.pickOpening(s, 0); s.bonusBank = 1e6; ['ce-start', 'ce-load-study-templates', 'ce-desk-follow-ups', 'ce-second-analyst'].forEach(function (id) { s.tree.levels[id] = 1; });
    const e = JSON.parse(saveText(s)); asBuild20(e.state); e.version = 11; e.build = '20'; e.run.build = '20';
    const p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); eq(p.fromVersion, 11); eq(p.envelope.version, PM.save.VERSION);
    const L = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(E.fiscalYearView(L).target, 53900); eq(JSON.stringify(L.schedule), JSON.stringify(s.schedule)); eq(JSON.stringify(L.tree.levels), JSON.stringify(s.tree.levels)); eq(JSON.stringify(L.config.years), JSON.stringify(PM.config.years));
    const before = scheduled(L).length; Object.assign(L, { phase: 'recap', runComplete: true }); L.runTotals.rawPassings = 70000;
    eq(E.startNextYear(L).goal, 61990, 'nothing for the overshoot'); eq(scheduled(L).length, Math.round(before * 1.12)); eq(sum(scheduled(L).map(function (d) { return d.passings; })), E.yearTotal(L, 2));
    const bad = JSON.parse(saveText(s)); delete bad.state.config.years.jobsGrowth; eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'a growth missing');
  });

  // ---------- Build 21: the "Bring in a Job" pad (the tree's Intake Calls and Standing Intake) ----------
  // A running week on a quiet board: no Jobs, arrivals, reserve intake, issues or Special Jobs unless o asks for them.
  function padGame(levels, o) {
    o = o || {}; const c = clone(PM.config); c.issues.chance = 0; c.special.on = false; c.intakeReserve.enabled = false; if (o.cfg) o.cfg(c);
    const s = E.newRun(c, { seed: o.seed || 5 }); E.pickOpening(s, 0); s.equipped = []; s.jobs = []; s.schedule = {};
    Object.assign(s.tree.levels, { 'ce-start': 1, 'ce-load-study-templates': 1, 'ce-intake-calls': 1 }, levels || {});
    s.week = o.week || 13; E.startWeek(s, T0); return s;
  }
  const clicks = function (s, n, at) { let r = null; for (let i = 0; i < n; i++) r = E.padClick(s, at === undefined ? T0 : at); return r; };
  const away = function (s) { s.jobs.forEach(function (j) { if (j.stage === 'ce') { j.stage = 'cleared'; j.cur = null; j.clearedWeek = s.week; j.clearedAtMs = s.simMs; j.settledWeek = null; } }); }; // Capacity Engineering empty again
  const nextWeek = function (s) { away(s); s.phase = 'ready'; s.week++; s.simMs = 0; E.startWeek(s, T0); };
  test('pad: it shows only when Intake Calls is unlocked, the week is running and no Job is in Capacity Engineering, working or queued', function () {
    const s = padGame(); eq(JSON.stringify(E.padView(s)), JSON.stringify({ n: 0, of: 10, left: 1, thisWeek: false, fills: false }));
    s.tree.levels['ce-intake-calls'] = 0; eq(E.padView(s), null, 'not unlocked'); eq(E.padClick(s, T0).ok, false); s.tree.levels['ce-intake-calls'] = 1;
    E.pause(s, T0); eq(E.padView(s), null, 'paused'); eq(E.padClick(s, T0).ok, false); E.resume(s, T0); assert(E.padView(s));
    s.issue = { options: [{}, {}] }; eq(E.padView(s), null, 'an issue is open'); s.issue = null;
    s.phase = 'ready'; eq(E.padView(s), null, 'between weeks'); s.phase = 'running';
    clicks(s, 10); eq(E.stageJobs(s, 'ce').length, 1); eq(E.padView(s), null, 'a Job working'); s.jobs[0].cur.active = false; eq(E.padView(s), null, 'or queued');
    away(s); assert(E.padView(s), 'and it is back when it has left');
    const old = padGame(null, { cfg: function (c) { delete c.jobRules; } }); eq(E.padView(old), null, 'a year on the old Job rules has none'); eq(E.padClick(old, T0).ok, false);
    assert(/Starts with the next year\./.test(TT.effectText(TT.node('ce-intake-calls'), old)) && !/next year/.test(TT.effectText(TT.node('ce-intake-calls'), s)), 'and the unlock says so');
  });
  test('pad: 10 clicks bring in one Job; clicks already made stay when a Job arrives by itself, at the week\'s end and into the next year', function () {
    const s = padGame({ 'ce-intake-calls': 4 }); let r = clicks(s, 9); eq(r.ok, true); eq(r.job, null); eq(E.padView(s).n, 9); eq(s.jobs.length, 0);
    r = clicks(s, 1); eq(r.job.id, 'Job-45001'); eq(s.jobs.length, 1); eq(r.job.stage, 'ce'); eq(E.activeCount(r.job), 1, 'at work at once'); eq(s.intake.meter, 0); eq(E.padClick(s, T0).ok, false, 'an 11th click does nothing');
    away(s); clicks(s, 4); s.schedule = { 13: [{ atMs: 1000, jobs: [Object.assign(scheduled(yearOf(5))[0], { id: 'Job-1' })] }] }; s.arrivalCursor = 0; E.syncClock(s, T0 + 2000);
    eq(E.padView(s), null, 'a Job came by itself'); eq(s.intake.meter, 4); away(s); eq(E.padView(s).n, 4, 'the four clicks are still there');
    nextWeek(s); eq(E.padView(s).n, 4, 'next week too'); eq(clicks(s, 6).job.id, 'Job-45002');
    away(s); clicks(s, 3); Object.assign(s, { phase: 'recap', runComplete: true }); s.runTotals.rawPassings = 1e6; E.startNextYear(s); eq(s.intake.meter, 3, 'and in Year 2'); eq(s.intake.used.length, 0, 'which counts from none'); eq(s.intake.nextId, 45003, 'its Jobs are numbered on');
  });
  test('pad: Jobs by level: 1 every other week, 1 a week, 3 every two weeks, 2 a week; then it has none left', function () {
    const play = function (lv) { const s = padGame({ 'ce-intake-calls': lv }), got = []; for (let w = 0; w < 6; w++) { let n = 0; while (E.padView(s).left) { clicks(s, 10); away(s); n++; } eq(E.padClick(s, T0).ok, false); got.push(n); nextWeek(s); } return got.join(); };
    eq(play(1), '1,0,1,0,1,0'); eq(play(2), '1,1,1,1,1,1'); eq(play(3), '3,0,3,0,3,0'); eq(play(4), '2,2,2,2,2,2');
    const s = padGame({ 'ce-intake-calls': 3 }); clicks(s, 10); away(s); eq([E.padView(s).left, E.padView(s).thisWeek].join(), '2,false', 'the rest can wait'); nextWeek(s); eq([E.padView(s).left, E.padView(s).thisWeek].join(), '2,true', 'one more week for them');
    clicks(s, 20); eq(s.intake.used.join(), '13,14');
  });
  test('pad: Standing Intake fills it over one workday while Capacity Engineering is empty, the same in any steps; clicks still help; no filling without a Job left, while paused or without it; auto-clickers never fill it', function () {
    const own = { 'ce-intake-calls': 2, 'ce-standing-intake': 1 }, day = E.dayMs(padGame());
    const at = function (steps, first) { const s = padGame(own); if (first) clicks(s, first); let t = T0, came = null; for (let i = 0; i < steps && !came; i++) { t += 1.5 * day / steps; E.syncClock(s, t); if (s.jobs.length) came = s.jobs[0].arrivedAbs - 12 * W(s); } return came; };
    near(at(1), day, 'one workday', 1e-6); near(at(7), day, 'in seven steps', 1e-6); near(at(500), day, 'in 500', 1e-6); near(at(9, 5), day / 2, 'five clicks save half of it', 1e-6);
    const s = padGame(own); E.syncClock(s, T0 + 0.35 * day); eq(E.padView(s).n, 3); eq(E.padView(s).fills, true); E.pause(s, T0 + 0.35 * day); E.syncClock(s, T0 + 2 * day); near(s.intake.meter, 3.5, 'not while paused', 1e-6);
    E.resume(s, T0 + 2 * day); E.syncClock(s, T0 + 3 * day); eq(s.jobs.length, 1); away(s); eq(E.padView(s).left, 0); const m = s.intake.meter; E.syncClock(s, T0 + 4 * day); eq(s.intake.meter, m, 'nor with none left');
    const auto = padGame({ 'ce-intake-calls': 2, 'ce-desk-autopilot': 2, 'ce-macro-library': 2 }); E.syncClock(auto, T0 + 3 * day); eq(auto.intake.meter, 0, 'the auto-clicker leaves it alone'); eq(auto.jobs.length, 0);
  });
  test('pad: its Jobs follow the reserve intake size rules, never become Special Jobs and never come back as a Rework', function () {
    const r = PM.config.jobRules.reserve, n = [0, 0, 0, 0], total = 300, s = padGame({ 'ce-intake-calls': 4 }); let small = Infinity, big = 0;
    for (let i = 0; i < total; i++) { s.intake.used = []; const j = clicks(s, 10).job; n[j.housings - 1]++; small = Math.min(small, j.passings / j.housings); big = Math.max(big, j.passings / j.housings); assert(j.padJob && !j.reserveIntake); assert(j.load && j.lines && j.made, 'made like any new Job'); away(s); }
    eq(E.reworkCandidates(Object.assign(s, { week: 15 })).length, 0); s.jobs.forEach(function (j) { j.settledWeek = 13; }); eq(E.reworkCandidates(s).length, 0, 'settled ones too'); s.jobs[0].padJob = false; eq(E.reworkCandidates(s).length, 1, 'any other Job could');
    const all = r.weights.reduce(function (a, b) { return a + b; }, 0); r.weights.forEach(function (w, i) { near(n[i] / total, w / all, (i + 1) + ' housings: ' + n.join(), 0.08); });
    assert(small >= r.passings[0] - 1 && big <= r.passings[1] + 1, 'passings per housing ' + small + ' to ' + big); eq(new Set(s.jobs.map(function (j) { return j.id; })).size, total); eq(s.jobs.some(function (j) { return j.special; }), false);
    eq(PM.feedback.tileStatus(Object.assign({}, s.jobs[1], { stage: 'ce', load: null, scoped: false, complexity: null, permitRequired: true }), false, null, null).text, 'Brought in');
  });
  test('pad: using it changes nothing else of the year: the same scheduled Jobs, numbers and Special Jobs; bringing a Job in draws from no other random stream and touches no issue plan', function () {
    const others = function (s) { const g = Object.assign({}, s.rng); delete g.intake; return JSON.stringify([g, s.issuePlan, s.weekPlan, s.nextIssuePlan, s.special, s.nextId, s.schedule]); };
    const both = [false, true].map(function (use) {
      const cfg = clone(PM.config); cfg.autoWeekReport = true; cfg.months.forEach(function (m) { m.target = 10; });
      const s = E.newRun(cfg, { seed: 14 }); Object.assign(s.tree.levels, { 'ce-start': 1, 'ce-load-study-templates': 1, 'ce-intake-calls': 4 }); E.pickOpening(s, 0); E.startWeek(s, T0); let t = T0;
      const schedule = JSON.stringify(s.schedule), special = JSON.stringify(s.special.plan);
      while (s.week < 14) {
        if (s.phase === 'running') { t += 1500; E.syncClock(s, t); if (use) while (E.padView(s) && E.padView(s).left) { const was = others(s); E.padClick(s, t); eq(others(s), was, 'week ' + s.week); } if (s.issue) { const r = E.resolveIssue(s, 0, t); if (r.pending) E.acceptResult(s, t); } }
        else if (s.phase === 'friday') E.endWeek(s); else if (s.phase === 'draft') pickAny(s); else if (s.phase === 'ready') { E.startWeek(s, t); } else E.continueToNextMonth(s);
      }
      eq(JSON.stringify(s.schedule), schedule); eq(JSON.stringify(s.special.plan), special);
      return { s: s, jobs: s.jobs.filter(function (j) { return !j.padJob && !j.reserveIntake; }).map(function (j) { return [j.id, j.name, j.basePassings, j.lines, j.load, j.arrivedAbs, j.special]; }) };
    });
    const pads = both[1].s.jobs.filter(function (j) { return j.padJob; }).length; assert(pads >= 8, pads + ' Jobs brought in'); eq(both[0].s.jobs.some(function (j) { return j.padJob; }), false);
    eq(JSON.stringify(both[1].jobs), JSON.stringify(both[0].jobs), 'every other Job, as it came and when');
    ['arrivals', 'scope', 'opening'].forEach(function (k) { eq(both[1].s.rng[k], both[0].s.rng[k], 'stream ' + k); }); assert(both[1].s.rng.intake !== both[0].s.rng.intake);
    eq(E.newRun(PM.config, { seed: 14 }).rng.intake, both[0].s.rng.intake, 'unused, its own stream has not moved');
  });
  test('pad: the two unlocks: normal prices for their positions, limits of 4 levels and 1 whatever is bought, nothing raises them, their words', function () {
    const s = treeGame(null, { 'ce-start': 1, 'ce-load-study-templates': 1 }, 1e7);
    eq(TT.cost(s, 'ce-intake-calls'), 1630, '900 x 1.5 x 1.1^2'); eq(TT.cost(s, 'ce-intake-calls'), TT.cost(s, 'ce-desk-follow-ups'), 'as its neighbour at the same position');
    eq(TT.canBuy(s, 'ce-standing-intake').reason, 'Needs Intake Calls first.');
    for (let i = 1; i <= 4; i++) eq(E.buyUnlock(s, 'ce-intake-calls').level, i); eq(E.buyUnlock(s, 'ce-intake-calls').ok, false, 'never a 5th'); eq(TT.status(s, 'ce-intake-calls'), 'owned');
    eq(TT.price(s, 'ce-standing-intake', 0, true), 20250, 'an end: 10 x 900 x 1.5^2'); eq(E.buyUnlock(s, 'ce-standing-intake').level, 1); eq(E.buyUnlock(s, 'ce-standing-intake').ok, false, 'one level');
    s.tree.levels['ce-start'] = 3; s.tree.levels['ce-second-analyst'] = 1; eq(TT.cap(s, 'ce-intake-calls') + ',' + TT.cap(s, 'ce-standing-intake') + ',' + TT.cap(s, 'ce-desk-follow-ups'), '4,1,6');
    eq(TT.raisedBy('ce-intake-calls').length + TT.raisedBy('ce-standing-intake').length, 0); eq(TT.node('ce-desk-follow-ups').needs, 'ce-load-study-templates', 'the main line goes on as before');
    eq(TT.effectText(TT.node('ce-intake-calls'), s), 'While Capacity Engineering has no Job, 10 clicks bring in an extra one. Level 1: 1 Job every other week. Level 2: 1 Job a week. Level 3: 3 Jobs every two weeks. Level 4: 2 Jobs a week.');
    eq(TT.effectText(TT.node('ce-standing-intake'), s), '“Bring in a Job” fills by itself in about a workday. Your clicks still make it faster.');
  });
  test('pad: Year stats count the Jobs brought in, apart from regular, reserve and starting ones', function () {
    const s = padGame({ 'ce-intake-calls': 4 }); clicks(s, 10); away(s); clicks(s, 10);
    const r = PM.stats.snapshot(s, E).jobs.received; eq([r.pad, r.reserve].join(), '2,0'); eq(r.regular + r.reserve + r.pad + r.starter, s.jobs.length);
  });
  test('player text: quote marks are proper opening and closing ones, in the issues, the cards, the abilities and every tree effect; a 20.0 run gets the changed issue text', function () {
    const s = E.newRun(PM.config, { seed: 5 }), said = [], walk = function (o, seen) { if (typeof o === 'string') said.push(o); else if (o && typeof o === 'object' && seen.indexOf(o) < 0) { seen.push(o); Object.keys(o).forEach(function (k) { walk(o[k], seen); }); } };
    walk(PM.config.issues.templates, []); walk(PM.config.cardFamilies.map(function (f) { return [f.name, f.text, f.trigger]; }), []); walk(E.abilities.LIST, []);
    TT.STAGES.forEach(function (st) { TT.nodes(st).forEach(function (n) { said.push(TT.effectText(n, s)); walk(TT.detailsText(n, s), []); }); });
    const bad = said.filter(function (t) { return /"|(^|[\s(])'[A-Za-z]/.test(t) || (t.match(/“/g) || []).length !== (t.match(/”/g) || []).length; });
    assert(said.length > 700, said.length + ' texts read'); eq(bad.join(' | '), '');
    assert(said.some(function (t) { return /^“Bring in a Job” fills/.test(t); }) && said.some(function (t) { return /“pedestal” as “statue base”/.test(t); }), 'the quoted ones are there');
    const e = JSON.parse(saveText(s)), statue = function (z) { return z.config.issues.templates.find(function (t) { return /statue base/.test(t.text); }); }; asBuild20(e.state); e.version = 11;
    statue(e.state).text = statue(e.state).text.replace(/[“”]/g, "'"); const p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); eq(statue(p.envelope.state).text, statue(s).text);
  });
  test('save: the pad: a 20.0 save gets its rules, stream and state, and every unlock stays; saved and loaded it goes on alike; damaged data is refused', function () {
    const s = padGame({ 'ce-intake-calls': 3, 'ce-standing-intake': 1, 'ce-desk-follow-ups': 2 }); clicks(s, 12); away(s); clicks(s, 4); E.syncClock(s, T0 + 3000); E.pause(s, T0 + 3000);
    const L = reload(s, T0 + 3000); eq(JSON.stringify(L.intake), JSON.stringify(s.intake)); eq(L.jobs[0].padJob, true);
    [s, L].forEach(function (z) { E.resume(z, T0 + 3000); E.syncClock(z, T0 + 20000); }); eq(JSON.stringify(PM.save.encodeState(L).jobs), JSON.stringify(PM.save.encodeState(s).jobs), 'the same next Job'); assert(s.intake.used.length === 2);
    const o = E.newRun(PM.config, { seed: 9 }); E.pickOpening(o, 0); Object.assign(o.tree.levels, { 'ce-start': 2, 'ce-load-study-templates': 2, 'ce-desk-follow-ups': 3, 'ce-second-analyst': 1 });
    const e = JSON.parse(saveText(o)); asBuild20(e.state); e.version = 11; const p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason);
    eq(JSON.stringify(p.envelope.state.config.intakePad), JSON.stringify(PM.config.intakePad)); eq(p.envelope.state.rng.intake, o.rng.intake, 'the stream a new run of this seed has'); eq(JSON.stringify(p.envelope.state.intake), JSON.stringify(o.intake)); eq(JSON.stringify(p.envelope.state.tree.levels), JSON.stringify(o.tree.levels));
    [function (z) { delete z.intake; }, function (z) { z.intake.meter = 11; }, function (z) { z.intake.used = ['x']; }, function (z) { delete z.config.intakePad.levels; }, function (z) { delete z.rng.intake; }, function (z) { z.tree.levels['ce-intake-calls'] = 5; }].forEach(function (f, i) {
      const bad = JSON.parse(saveText(o)); f(bad.state); eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'damage ' + (i + 1)); });
  });

  // ---------- Build 22: holding (Construction's Steady Hand and Next in Line; design/hold-and-robots.md) ----------
  const STEADY = 'construction-steady-hand', NEXT = 'construction-next-in-line';
  // Jobs at work in Capacity Engineering, in line order; levels: the tree's. The special rules are the real ones.
  function holdGame(list, levels) {
    const s = E.createGame(testCfg(list.map(function (o) { return jd(Object.assign({ work: { ce: 40 } }, o)); }), { slots: 4 }), { weekSeconds: 120 });
    s.config.special = clone(PM.config.special); s.config.hold = clone(PM.config.hold); s.config.stages.forEach(function (st) { st.slots = 4; });
    Object.assign(s.tree.levels, levels || {}); E.startWeek(s, T0); return s;
  }
  function boss(s, id, left) { const j = E.jobById(s, id); j.special = 'escalation'; j.hp = {}; s.config.stages.forEach(function (st) { j.hp[st.id] = { max: 100, left: left }; }); j.dueAbs = 1e15; return j; }
  function gold(s, id, meter) { const j = E.jobById(s, id); j.special = 'golden'; j.meter = meter; return j; }
  const own1 = { 'construction-steady-hand': 1 };
  test('holding: only with Steady Hand; 2, 3, 4, 5 a second by its level; Next in Line; the numbers are the run\'s own', function () {
    const s = holdGame([{ id: 'A' }]); eq(E.holdRules(s), null); eq(E.heldClick(s, 'A', T0, 'ce').ok, false, 'no held click without it'); near(E.jobById(s, 'A').cur.progress, 0);
    eq([1, 2, 3, 4].map(function (l) { s.tree.levels[STEADY] = l; return E.holdRules(s).perSecond; }).join(), '2,3,4,5'); eq(E.holdRules(s).next, false); s.tree.levels[NEXT] = 1; eq(E.holdRules(s).next, true);
    eq(E.holdRules(s).waitMs + ' ' + E.holdRules(s).slip, '300 24'); s.config.hold.perSecond[3] = 6; eq(E.holdRules(s).perSecond, 6);
  });
  test('holding: a held click takes off half of what a real click would at that moment, click upgrades included, in every milestone and at every speed', function () {
    ['ce', 'design', 'permit', 'construction', 'activation'].forEach(function (st) { [SLOW, MEDIUM, FAST].forEach(function (sp) {
      const make = function () { const s = holdGame([{ id: 'A', work: { ce: 40 } }], own1), j = E.jobById(s, 'A'); s.tree.levels[TT.nodes(st).find(function (n) { return n.effect.type === 'click'; }).id] = 2; s.timeSpeed = sp;
        if (st !== 'ce') { j.stage = st; if (st === 'design' || st === 'permit') j.cur = { work: 40, progress: 0, active: true }; else { j.cur = null; j.h = [{ work: 40, progress: 0, active: true, done: false }]; } } return s; };
      const a = make(), b = make(), ra = E.followUp(a, 'A', T0, st), rb = E.heldClick(b, 'A', T0, st); eq(rb.ok, true, st + ' ' + rb.reason); near(ra.workDays, 0.01 * sp * 1.2, st + ': the real click'); near(rb.workDays, ra.workDays / 2, st + ' at ' + sp); near(E.jobById(b, 'A').h ? E.jobById(b, 'A').h[0].progress : E.jobById(b, 'A').cur.progress, ra.workDays / 2, 'and that is what comes off'); }); });
  });
  test('holding: the half is one number of the run\'s config; with click cards too it is half of the whole; the press, later real clicks and automatic clicks stay as they were', function () {
    eq(PM.config.hold.heldClickWorth, 0.5); const HALF = PM.config.hold.heldClickWorth;
    const s = holdGame([{ id: 'A' }, { id: 'B' }], own1); s.config.cardFamilies = clone(PM.config.cardFamilies); s.tree.levels[TT.nodes('ce').find(function (n) { return n.effect.type === 'click'; }).id] = 2;
    const card = s.config.cardFamilies.find(function (f) { return (f.stage === 'ce' || !f.stage) && (f.effects || []).some(function (e) { return e.type === 'clickPct' || e.type === 'clickTimes'; }); }); if (card) s.equipped.push({ familyId: card.id, rarity: 'S' });
    const real = E.followUpView(s, 'A').workDays; assert(real > 0.01, 'boosted: ' + real);
    // The press is a real click, whole, as it was without Steady Hand; the repeats are half; a real click after them is whole again.
    near(E.followUp(s, 'A', T0, 'ce').workDays, real, 'the first press'); near(E.heldClick(s, 'A', T0, 'ce').workDays, real * HALF); near(E.heldClick(s, 'A', T0, 'ce').workDays, real * HALF); near(E.followUp(s, 'A', T0, 'ce').workDays, real, 'and the next real click'); near(E.jobById(s, 'A').cur.progress, real * (2 + 2 * HALF));
    const was = clone(s); was.tree.levels[STEADY] = 0; near(E.followUp(was, 'B', T0, 'ce').workDays, E.followUp(s, 'B', T0, 'ce').workDays, 'Steady Hand changes no real click');
    s.config.hold.heldClickWorth = 0.25; near(E.heldClick(s, 'A', T0, 'ce').workDays, real / 4, 'the run\'s own number');
    // Less work left than half a click: only that comes off.
    const j = E.jobById(s, 'A'); j.cur.progress = j.cur.work - real / 10; near(E.heldClick(s, 'A', T0, 'ce').workDays, real / 10);
    // Automatic clicks: the same work on the same clock, whatever a held click is worth.
    const auto = function (worth, lv) { const g = holdGame([{ id: 'A' }], lv ? own1 : {}); g.config.hold.heldClickWorth = worth; TT.nodes('ce').filter(function (d) { return d.effect && d.effect.type === 'auto'; }).forEach(function (d) { g.tree.levels[d.id] = 2; }); const seen = []; E.onAutoClick(function (ev) { if (ev.state === g) seen.push(ev.workDays); }); E.advance(g, E.weekMs(g) / 5); E.onAutoClick(null); return seen; };
    const a1 = auto(0.5, 1), a2 = auto(1, 0); assert(a1.length > 3, 'some land: ' + a1.length); eq(JSON.stringify(a1), JSON.stringify(a2)); near(a1[0], 0.01, 'each a whole click at the slow speed');
  });
  test('holding: held clicks never take HP from an Escalation; without HP left they speed it up', function () {
    const s = holdGame([{ id: 'A' }, { id: 'B' }], own1), j = boss(s, 'A', 50), was = JSON.stringify([j.hp, j.cur, s.special]);
    for (let i = 0; i < 20; i++) eq(E.heldClick(s, 'A', T0, 'ce').ok, false); eq(JSON.stringify([j.hp, j.cur, s.special]), was, 'nothing about it changed'); eq(E.heldState(s, 'A', 'ce'), 'wait');
    assert(E.followUp(s, 'A', T0, 'ce').hit > 0, 'a real click hits'); j.hp.ce.left = 0; eq(E.heldState(s, 'A', 'ce'), 'work'); const r = E.heldClick(s, 'A', T0, 'ce'); eq(r.ok, true); near(r.workDays, 0.005); eq(r.hit, undefined);
  });
  test('holding: held clicks never raise a Golden Job\'s multiplier; at its full multiplier they speed it up', function () {
    const s = holdGame([{ id: 'A' }], own1), full = PM.config.special.golden.meter, j = gold(s, 'A', 100);
    for (let i = 0; i < 20; i++) eq(E.heldClick(s, 'A', T0, 'ce').ok, false); eq(j.meter, 100); near(j.cur.progress, 0); assert(E.followUp(s, 'A', T0, 'ce').hit > 0 && j.meter > 100);
    j.meter = full; const r = E.heldClick(s, 'A', T0, 'ce'); eq(r.ok, true); near(r.workDays, 0.005); eq(j.meter, full);
  });
  test('holding: Redline Party passes a held click on as work only', function () {
    const party = PM.config.cardFamilies.find(function (f) { return (f.effects || []).some(function (e) { return e.type === 'chain'; }); }), stage = party.stage;
    const make = function () { const s = holdGame([{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }], own1); s.config.cardFamilies = clone(PM.config.cardFamilies); s.equipped.push({ familyId: party.id, rarity: 'S' });
      s.jobs.forEach(function (j) { j.stage = stage; j.cur = { work: 40, progress: 0, active: true }; }); return s; };
    const s = make(), hp = boss(s, 'B', 50), up = gold(s, 'C', 100); eq(E.cardSum(s, 'click', 'chain', stage) >= 3, true, 'it reaches three more Jobs');
    const r = E.heldClick(s, 'A', T0, stage); eq(r.ok, true, r.reason); assert(r.workDays > 0); eq((r.also || []).map(function (x) { return x.jobId; }).join(), 'D', 'only the normal Job gets it'); near(r.also[0].workDays, r.workDays, 'half a click there too'); near(E.jobById(s, 'D').cur.progress, r.workDays);
    eq(hp.hp[stage].left, 50); eq(up.meter, 100); near(hp.cur.progress, 0); near(up.cur.progress, 0);
    hp.hp[stage].left = 0; up.meter = PM.config.special.golden.meter; const r2 = E.heldClick(s, 'A', T0, stage); eq(r2.also.map(function (x) { return x.jobId + (x.hit ? '!' : ''); }).sort().join(), 'B,C,D', 'with nothing to hit they all get work'); eq(up.meter, PM.config.special.golden.meter);
    const t = make(); boss(t, 'B', 50); gold(t, 'C', 100); eq(E.followUp(t, 'A', T0, stage).also.map(function (x) { return x.jobId + (x.hit ? '!' : ''); }).sort().join(), 'B!,C!,D', 'a real click still hits them');
  });
  test('holding: held clicks never hit a Rework or fill the “Bring in a Job” pad', function () {
    const s = padGame({ 'ce-intake-calls': 4, 'construction-steady-hand': 4, 'construction-next-in-line': 1 }); eq(E.padView(s).n, 0); s.jobs.concat([{ id: 'x' }]).forEach(function (j) { E.heldClick(s, j.id, T0, 'ce'); }); eq(E.padView(s).n, 0); eq(s.intake.meter, 0);
    const w = holdGame([{ id: 'A' }], own1); w.special.rework = { jobId: 'Z', name: 'Z', passings: 90, hits: 20, left: 20, ms: 9000, leftMs: 9000, stage: 'ce' }; const was = JSON.stringify(w.special.rework);
    for (let i = 0; i < 5; i++) { E.heldClick(w, 'A', T0, 'ce'); eq(E.heldClick(w, 'Z', T0, 'ce').ok, false); } eq(JSON.stringify(w.special.rework), was); assert(E.jobById(w, 'A').cur.progress > 0, 'the held Job goes on');
  });
  test('holding: the hold belongs to the Job: it waits while paused, stopped or without a slot, and is over when the Job leaves the milestone', function () {
    const s = holdGame([{ id: 'A' }, { id: 'B' }], own1); eq(E.heldState(s, 'A', 'ce'), 'work'); E.pause(s, T0); eq(E.heldState(s, 'A', 'ce'), 'wait'); eq(E.heldClick(s, 'A', T0, 'ce').ok, false); E.resume(s, T0); eq(E.heldState(s, 'A', 'ce'), 'work');
    const j = E.jobById(s, 'A'); j.cur.active = false; eq(E.heldState(s, 'A', 'ce'), 'wait'); j.cur.active = true; j.cur.progress = j.cur.work - 0.001; eq(E.heldClick(s, 'A', T0, 'ce').ok, true); eq(j.stage, 'design'); eq(E.heldState(s, 'A', 'ce'), 'gone'); eq(E.heldClick(s, 'A', T0, 'ce').ok, false, 'not on it in Design'); eq(E.heldState(s, 'none', 'ce'), 'gone');
  });
  test('holding: Next in Line: the first working Job of that milestone, never one that only real clicks count on', function () {
    const s = holdGame([{ id: 'A' }, { id: 'B' }, { id: 'C' }], own1); eq(E.nextToHold(s, 'ce').id, 'A'); boss(s, 'A', 50); eq(E.nextToHold(s, 'ce').id, 'B'); gold(s, 'B', 0); eq(E.nextToHold(s, 'ce').id, 'C'); E.jobById(s, 'C').cur.active = false; eq(E.nextToHold(s, 'ce'), null); E.jobById(s, 'A').hp.ce.left = 0; eq(E.nextToHold(s, 'ce').id, 'A'); eq(E.nextToHold(s, 'design'), null);
  });
  test('holding: the unlocks: four levels and one, never more; the main line goes on as before; their texts', function () {
    const s = treeGame(null, null, 1e6); eq(TT.canBuy(s, STEADY).reason, 'Needs Check-In Radio first.'); ownPath(s, 'construction-check-in-radio'); eq(TT.cost(s, STEADY), 1630, '900 x 1.5 x 1.1^2, as any square at its position');
    for (let i = 1; i <= 4; i++) eq(E.buyUnlock(s, STEADY).level, i); eq(E.buyUnlock(s, STEADY).ok, false, 'never a 5th'); eq(E.buyUnlock(s, NEXT).level, 1); eq(E.buyUnlock(s, NEXT).ok, false, 'one level');
    s.tree.levels['construction-start'] = 3; eq(TT.cap(s, STEADY) + ',' + TT.cap(s, NEXT), '4,1', 'nothing raises them'); eq(TT.node('construction-crew-app').needs, 'construction-check-in-radio');
    eq(TT.effectText(TT.node(STEADY), s), 'Press and hold on a working Job, in any milestone, to keep clicking it: 2, 3, 4, then 5 times a second. A held click counts for half a click. It speeds up the Job but doesn\'t hit Special Jobs.'); eq(TT.effectText(TT.node(NEXT), s), 'When the Job you are holding leaves the milestone, your hold moves on to the next working Job there.');
  });
  // ---------- Build 22: the robot helpers (src/robots.js; design/hold-and-robots.md, section 4) ----------
  const RB = PM.robots, STAGES5 = ['ce', 'design', 'permit', 'construction', 'activation'];
  // A tile as the page describes it: 200 x 113 with its words, the card above and the card or open slot below, on a desktop where
  // the next column's tiles start 30px further on; o: what differs. name, hub, status, above: how wide the words are.
  function robotTile(o) {
    o = Object.assign({ w: 200, name: 100, hub: 71, status: 83, above: [71, 63], first: false, last: false, phone: false }, o);
    const w = o.w, gap = o.phone ? 7 : 8, foot = function (y, l) { return [[9, y, 9 + l[0], y + 9], [w - 7 - l[1], y, w - 7, y + 9]]; };
    const text = [[7, 13, 65, 21], [w - 46, 10, w - 5, 26], [7, 32, 11 + o.name, 46]].concat(foot(97, [o.hub, o.status]), o.first ? (o.phone ? [] : [[60, -80, 140, -52]]) : foot(97 - 113 - gap, o.above),
      o.last ? [[w / 2 - 38, 113 + gap + 15, w / 2 + 38, 113 + gap + 24], [24, 113 + 62, 70, 113 + 71]] : [[7, 113 + gap + 13, 65, 113 + gap + 21], [w - 46, 113 + gap + 10, w - 5, 113 + gap + 26]]);
    return Object.assign({ stage: 'ce', h: 113, special: false, one: true, ground: 65, foot: 95, left: o.phone ? 20 : 38, right: o.phone ? 10 : 30, up: o.phone ? (o.first ? 10 : 130) : 999, text: text, drawing: [[w / 2 - 21, 50, w / 2 + 21, 76]] }, o);
  }
  test('robots: one per milestone, named in its auto-clicker upgrade\'s text and in no other unlock, ability or card', function () {
    eq(STAGES5.map(RB.nameOf).join(), 'Tally,Dot,Stamp,Rivet,Blink');
    STAGES5.forEach(function (st) { TT.nodes(st).forEach(function (n) { const said = STAGES5.map(RB.nameOf).filter(function (x) { return new RegExp('\\b' + x + '\\b').test(TT.effectText(n)); });
      eq(said.join(), n.effect && n.effect.type === 'auto' ? RB.nameOf(st) : '', n.id); }); });
  });
  test('robots: a Job\'s look comes from the Job alone, the same in every milestone and all its life; over 250 passings the determined face', function () {
    const big = PM.config.robots.bigJob, all = { shade: {}, face: {}, extra: {} };
    eq(big, 250); eq(PM.config.robots.size, 46); eq(RB.SIZE, 46);
    for (let i = 0; i < 400; i++) { const id = 'JOB-' + (25000 + i), a = RB.look(id, 100, null, big); eq(JSON.stringify(RB.look(id, 100, null, big)), JSON.stringify(a));
      Object.keys(all).forEach(function (k) { all[k][a[k]] = 1; }); eq(RB.look(id, 251, null, big).face, 'determined'); assert(a.face !== 'determined' && RB.look(id, 250, null, big).face === a.face, '250 is not over');
      ['shade', 'extra'].forEach(function (k) { eq(RB.look(id, 251, ['underground'], big)[k], a[k], 'nothing found out later changes it'); }); }
    eq(Object.keys(all.shade).length, 3); eq(Object.keys(all.face).sort().join(), 'happy,plain,sleepy,wink'); eq(Object.keys(all.extra).sort().join(), 'bow,flower,headphones,none,scarf');
    // A real year: every Job looks the same whenever it is looked at, from Capacity Engineering to the end, gear apart.
    const s = E.newRun(uiCfg(), { seed: 5, weekSeconds: 60 }), seen = {}, stages = {}; E.pickOpening(s, 0);
    for (let w = 0; w < 8; w++) { E.startWeek(s, T0); while (s.phase === 'running') { E.advance(s, E.weekMs(s) / 40); if (s.issue) E.resolveIssue(s, 0, T0);
      s.jobs.forEach(function (j) { const k = E.jobKnown(j), l = RB.look(j.id, j.basePassings || j.passings, k.lines ? j.lines : null, big), gear = l.gear; delete l.gear; const t = JSON.stringify(l);
        if (seen[j.id]) eq(t, seen[j.id], j.id + ' in ' + j.stage); seen[j.id] = t; (stages[j.id] = stages[j.id] || {})[j.stage] = 1;
        if (j.stage === 'ce' || !k.lines) eq(gear, 'none', j.id + ': no gear before Design has found its lines'); else if (j.lines.some(function (x) { return x !== 'aerial'; })) eq(gear, 'headlamp', j.id); else assert(gear !== 'headlamp', j.id); }); }
      if (s.phase === 'draft') E.skipDraft ? E.skipDraft(s) : E.takeCard(s, 0); if (s.phase !== 'ready') break; }
    assert(Object.keys(stages).some(function (id) { return Object.keys(stages[id]).length >= 5; }), 'some Jobs went through every milestone');
  });
  test('robots: gear only from the lines: a headlamp with anything underground, a harness on some fully aerial Jobs, none without them', function () {
    const gear = function (id, lines) { return RB.look('JOB-' + id, 100, lines, 250).gear; }; let harness = 0;
    for (let i = 0; i < 40; i++) { eq(gear(i, null), 'none'); eq(gear(i, []), 'none'); eq(gear(i, ['underground']), 'headlamp'); eq(gear(i, ['aerial', 'both']), 'headlamp'); const a = gear(i, ['aerial', 'aerial']); assert(a === 'none' || a === 'harness'); harness += a === 'harness'; }
    assert(harness > 5 && harness < 35, 'some: ' + harness);
    const n = function (html, q) { return html.split(q).length - 1; }, look = { shade: 0, face: 'happy', extra: 'none', gear: 'headlamp' };
    STAGES5.forEach(function (st) { eq(n(RB.svg(st, look), 'opacity=".28"'), 1, st + ' wears it'); eq(n(RB.svg(st, Object.assign({}, look, { gear: 'none' })), 'opacity=".28"'), 0); eq(/<text|<title/.test(RB.svg(st, look)), false, 'no words'); });
  });
  test('robots: which Jobs get one: those the automatic clicks land on now (the oldest, two, all); Crew Check-In alone counts; none without clicks', function () {
    const g = E.createGame(testCfg(['A', 'B', 'C'].map(function (id) { return jd({ id: id, work: { ce: 40 } }); }), { slots: 4 }), { weekSeconds: 120 }); g.config.stages.forEach(function (st) { st.slots = 4; }); E.startWeek(g, T0);
    const on = function () { return E.autoRate(g, 'ce') > 0 ? E.autoTargets(g, 'ce').map(function (j) { return j.id; }).join() : ''; }, d = TT.nodes('ce').filter(function (n) { return n.effect && /^auto/.test(n.effect.type); }), own = function (type) { g.tree.levels[d.find(function (n) { return n.effect.type === type; }).id] = 1; };
    eq(on(), ''); own('auto'); eq(on(), 'A'); own('autoSecond'); eq(on(), 'A,B'); own('autoAll'); eq(on(), 'A,B,C');
    g.config.cardFamilies = PM.config.cardFamilies; eq(E.autoRate(g, 'construction'), 0); g.equipped.push({ familyId: 'construction-hoverFollowUp', rarity: 'C' }); assert(E.autoRate(g, 'construction') > 0, 'Crew Check-In brings Rivet out'); eq(E.autoRate(g, 'design'), 0);
  });
  // What is wrong with a robot there: '' when all of it is off every text and inside its room.
  function robotFault(t, x, p) {
    const c = RB.covers(x.at, p[0], p[1], t.stage), hit = t.text.find(function (k) { return c.some(function (r) { return RB.hits(r, k); }); });
    return hit ? 'on the words at ' + hit : c.some(function (r) { return r[0] < -t.left || r[2] > t.w + t.right || r[1] < -t.up; }) ? 'cut off' : '';
  }
  test('robots: the spots: what a tile allows, on desktop and phone', function () {
    const at = function (o) { return RB.spots(robotTile(o)).map(function (x) { return x.at + (x.spare ? '?' : ''); }).join(); };
    eq(at(), 'in,sit,peek,wall,wall-left'); eq(at({ stage: 'design' }), 'in,sit,peek,wall', 'the left side only in Capacity Engineering'); eq(at({ left: 12, right: 12 }), 'in,sit,peek', 'no room beside it');
    eq(at({ first: true, last: true, w: 230 }), 'in,sit,peek,wall,wall-left,top,under'); eq(at({ one: false }), 'sit,peek,wall,wall-left,in?', 'two housings: the ground line only if nothing else will do'); eq(at({ name: 185 }), 'sit,peek,wall,wall-left,in?', 'a long name'); eq(at({ special: true }), 'sit,peek,wall,wall-left,in?');
    eq(at({ phone: true, w: 322 }), 'in,sit,peek'); eq(at({ phone: true, w: 322, first: true, last: true }), 'in,sit', 'not over the first tile of a phone');
    // The card above has no gap between its words: no robot on this one's edge.
    eq(at({ above: [90, 88] }), 'in,wall,wall-left'); STAGES5.forEach(function (st) { assert(RB.spots(robotTile({ stage: st, above: [95, 90], name: 185, one: false, right: 12, left: 5, w: 200 })).length === 1, st + ': still somewhere to stand'); });
  });
  test('robots: all five in every spot, on desktop and phone: no part of one (hat, antenna, tool and its whole swing) touches any card\'s words or is cut off', function () {
    const seen = {}, bad = []; let n = 0;
    STAGES5.forEach(function (st) { [false, true].forEach(function (phone) { (phone ? [246, 296, 322, 340] : [110, 150, 172, 200, 230, 280]).forEach(function (w) { [[71, 63], [50, 83], [80, 40]].forEach(function (above) { [60, 110, 170].forEach(function (name) { [[1, 0], [0, 0], [0, 1], [1, 1]].forEach(function (e) { [true, false].forEach(function (one) { [30, 34, 60].forEach(function (right) {
      const t = robotTile({ stage: st, phone: phone, w: w, above: above, name: Math.min(name, w - 20), first: !!e[0], last: !!e[1], one: one, right: phone ? 10 : right });
      RB.spots(t).forEach(function (x) { x.places.forEach(function (p) { n++; const f = robotFault(t, x, p); if (f) bad.push(st + ' ' + x.at + ' ' + p + ' ' + f); }); seen[(phone ? 'phone ' : '') + st + ' ' + x.at] = 1; });
    }); }); }); }); }); }); }); });
    eq(bad.slice(0, 5).join('; '), '', n + ' places'); assert(n > 10000, 'many places: ' + n);
    STAGES5.forEach(function (st) { eq(['in', 'sit', 'peek', 'wall', 'top', 'under'].filter(function (a) { return !seen[st + ' ' + a]; }).join(), '', st + ' on a desktop'); eq(['in', 'sit', 'peek'].filter(function (a) { return !seen['phone ' + st + ' ' + a]; }).join(), '', st + ' on a phone'); }); assert(seen['ce wall-left']);
    // Dot, as it was in 22.0: its hat on "1 HOUSING" of the card above, and on the next column.
    const d = robotTile({ stage: 'design', above: [71, 63] }); assert(/words/.test(robotFault(d, { at: 'peek' }, [d.w - 74, -24])), 'the check sees a hat on the words above'); eq(robotFault(d, { at: 'wall' }, [d.w - 13, 30]), 'cut off', 'and one cut off by the next column');
    assert(RB.spots(d).find(function (x) { return x.at === 'wall'; }).places.every(function (p) { return p[0] < d.w - 13; }), 'it stands a few px further in');
  });
  test('robots: a column: neighbours never share a spot, a robot stays while its spot fits, and moves when it no longer does', function () {
    const row = function (id, o, was) { return { id: 'JOB-' + id, t: robotTile(o), was: was }; }, fam = function (x) { return x.at.slice(0, 4); }; const seen = {};
    for (let n = 0; n < 300; n++) { const phone = n % 3 === 0, st = STAGES5[n % 5], tiles = [0, 1, 2, 3].map(function (i) { return row(25000 + n * 7 + i, { stage: st, phone: phone, w: phone ? 322 : 200, first: i === 0, last: i === 3, one: (n + i) % 2 === 0 }); });
      const a = RB.column(tiles); a.forEach(function (x, i) { assert(x, 'one each'); seen[x.at] = 1; if (i) assert(fam(x) !== fam(a[i - 1]), n + ': ' + a.map(function (y) { return y.at; })); });
      eq(JSON.stringify(RB.column(tiles.map(function (o, i) { return Object.assign({}, o, { was: a[i] }); }))), JSON.stringify(a), 'nothing changed: everyone stays'); }
    eq(Object.keys(seen).sort().join(), 'in,peek,sit,top,under,wall,wall-left');
    const was = { at: 'in', x: 150, y: 31 }; eq(RB.column([row(1, {}, was)])[0].at, 'in'); assert(RB.column([row(1, { one: false }, was)])[0].at !== 'in', 'Design found a second housing');
    const kept = { at: 'sit', x: 90, y: -20 }; eq(RB.column([row(1, { one: false }, kept)])[0].x, 90);
    eq(RB.column([null, row(1, {}), null]).map(Boolean).join(), 'false,true,false', 'a tile without a robot has none');
    const m = RB.column([row(1, {}, { at: 'sit', x: 90, y: -20 }), row(2, {}, { at: 'sit', x: 90, y: -20 })]); eq(m.filter(function (x) { return x.at === 'sit'; }).length, 1, 'two that become neighbours: only one moves');
  });
  test('save: a 21.0 (v12) save: the numbers of a held press come in, held clicks start at none, every unlock and the rest of the game stay; damaged data is refused', function () {
    const s = E.newRun(PM.config, { seed: 9 }); E.pickOpening(s, 0); Object.assign(s.tree.levels, { 'construction-start': 2, 'construction-tool-trailer': 2, 'construction-foreman-calls': 3, 'construction-second-crew-truck': 1, 'construction-single-drop-crew': 2 });
    const e = JSON.parse(saveText(s)); e.version = 12; e.build = '21'; e.run.build = '21'; delete e.state.config.hold; delete e.state.config.robots; e.state.config.years.passingsGrowth = 1.25; delete e.state.stats.input.held; const was = clone(e.state);
    const p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); eq(p.fromVersion, 12); eq(p.envelope.version, PM.save.VERSION); eq(p.envelope.run.build, '21'); const now = clone(p.envelope.state);
    eq(JSON.stringify(now.config.hold), JSON.stringify(PM.config.hold)); eq(now.stats.input.held, 0); eq(JSON.stringify(now.tree), JSON.stringify(was.tree)); eq(JSON.stringify(now.config.robots), JSON.stringify(PM.config.robots)); eq(String(now.config.years.passingsGrowth), String(PM.config.years.passingsGrowth), 'the next years grow as new runs do'); now.config.years.passingsGrowth = 1.25; delete now.config.hold; delete now.config.robots; delete now.stats.input.held; eq(now.stats.feats, PM.stats.NOT_TRACKED); now.stats.feats = was.stats.feats; eq(JSON.stringify(now), JSON.stringify(was), 'nothing else changed');
    [function (z) { delete z.config.hold; }, function (z) { z.config.hold.perSecond = [2]; }, function (z) { z.config.hold.heldClickWorth = 0; }, function (z) { z.config.hold.heldClickWorth = 2; }, function (z) { z.config.hold.perSecond[0] = 999; }, function (z) { z.tree.levels['construction-steady-hand'] = 5; }, function (z) { z.tree.levels['construction-next-in-line'] = 2; }].forEach(function (f, i) { const bad = JSON.parse(saveText(s)); f(bad.state); eq(PM.save.parseSave(JSON.stringify(bad)).ok, false, 'damage ' + (i + 1)); });
  });
  test('years: passings growth by year (24.0): one value into Year 2, one into Year 3, one for every later year; a 22.0 or 23.0 run keeps its year and grows by them from the next one', function () {
    const G = PM.config.years.passingsGrowth, tot = function (n) { return Math.round(G.slice(0, n).reduce(function (t, x) { return t * x; }, 1) * 46500); };
    eq(G.length, 3); eq([1, 2, 3].map(function (y) { return E.yearTotal(E.newRun(PM.config, { seed: 3 }), y); }).join(), [46500, tot(1), tot(2)].join());
    const own = clone(PM.config); own.years.passingsGrowth = [1.5, 1.2, 1.1]; const o = E.newRun(own, { seed: 3 });
    eq([1, 2, 3, 4, 5].map(function (y) { return E.yearTotal(o, y); }).join(), [46500, 69750, 83700, 92070, 101277].join(), 'Year 2, Year 3, then the last value again and again'); eq([2, 3, 4, 9].map(function (y) { return E.growthInto(o, y); }).join(), '1.5,1.2,1.1,1.1');
    [1.235, 1.26].forEach(function (g) {
      // As that release played it: one value for every year.
      const old = clone(PM.config); old.years.passingsGrowth = [g, g, g]; const s = E.newRun(old, { seed: 9 }); E.pickOpening(s, 0);
      const load = function (st) { const e = JSON.parse(saveText(st)); e.state.config.years.passingsGrowth = g; const was = clone(e.state), p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); const now = clone(p.envelope.state); eq(String(now.config.years.passingsGrowth), String(G)); now.config.years.passingsGrowth = g; eq(JSON.stringify(now), JSON.stringify(was), 'the year under way: nothing else changed'); return p.envelope.state; };
      const finish = function (st) { Object.assign(st, { week: E.totalWeeks(st), simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null }); st.runTotals.rawPassings = 1e6; const r = E.startNextYear(st); eq(r.ok, true, r.reason); return sum(scheduled(st).map(function (d) { return d.passings; })); };
      const y1 = load(s); eq(sum(scheduled(y1).map(function (d) { return d.passings; })), 46500, 'Year 1 as it was'); eq(finish(y1), tot(1), 'its Year 2');
      const was2 = Math.round(46500 * g); eq(finish(s), was2, 'Year 2 as that release made it'); if (s.phase === 'opening') E.pickOpening(s, 0); const y2 = load(s); eq(sum(scheduled(y2).map(function (d) { return d.passings; })), was2, 'Year 2 keeps its Jobs'); eq(finish(y2), tot(2), 'its Year 3, as in a new run');
    });
    [[], [1.2, 0, 1.2], 'x', [1.2, 'a']].forEach(function (bad) { const e = JSON.parse(saveText(E.newRun(PM.config, { seed: 3 }))); e.state.config.years.passingsGrowth = bad; eq(PM.save.parseSave(JSON.stringify(e)).ok, false, 'refused: ' + JSON.stringify(bad)); });
    const b = JSON.parse(saveText(E.newRun(PM.config, { seed: 3 }))); b.state.config.years.passingsGrowth = [1.18, 1.17, 1.17]; eq(String(PM.save.parseSave(JSON.stringify(b)).envelope.state.config.years.passingsGrowth), String(G), 'a test build of 24.0');
  });
  test('save: a run begun in a test build of 22.0 gets the half held click and the new growth; its own numbers otherwise stay', function () {
    const s = E.newRun(PM.config, { seed: 9 }); E.pickOpening(s, 0); const e = JSON.parse(saveText(s)); delete e.state.config.hold.heldClickWorth; e.state.config.years.passingsGrowth = 1.21; const was = clone(e.state);
    const p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); const now = clone(p.envelope.state); eq(now.config.hold.heldClickWorth, PM.config.hold.heldClickWorth); eq(String(now.config.years.passingsGrowth), String(PM.config.years.passingsGrowth));
    delete now.config.hold.heldClickWorth; now.config.years.passingsGrowth = 1.21; eq(JSON.stringify(now), JSON.stringify(was), 'nothing else changed');
    const own = JSON.parse(saveText(s)); own.state.config.years.passingsGrowth = 1.3; eq(PM.save.parseSave(JSON.stringify(own)).envelope.state.config.years.passingsGrowth.join(), '1.3,1.3,1.3', 'a value of its own holds for every year');
  });

  // ---------- 23.0: the scripted player "automation first" and the openings (tests/autoplay.js) ----------
  test('autoplay: automation first buys the auto-clickers in the order of the bottlenecks, then Steady Hand, then what speeds up the bottleneck; a board player keeps to its board in Year 1', function () {
    const buy = function (bank, mode, necks, levels, year) { const s = treeGame(null, levels, bank); s.year = year || 1; return AP.buyTree(E, s, mode, necks).map(function (b) { return b.id; }).join(); };
    const N = { construction: 5, design: 9, ce: 1 };
    const ROBOT = { design: 'design-start,design-batch-plot', construction: 'construction-start,construction-check-in-radio', ce: 'ce-start,ce-desk-autopilot', permit: 'permit-start,permit-status-bot', activation: 'activation-start,activation-auto-provisioning' }, robots = function (l) { return l.map(function (k) { return ROBOT[k]; }).join(); };
    const starts = function (mode, want) { const got = buy(1e5, mode, N).split(','); eq(got.slice(0, want.split(',').length).join(), want, mode); };
    const wayOf = function () { const w = []; for (let n = TT.node(AB.get('reroute').node); n.needs && n.kind !== 'start'; n = TT.node(n.needs)) w.unshift(n.id); return w.join(); };
    starts('auto', robots(['design', 'construction']) + ',' + wayOf() + ',' + robots(['ce', 'permit', 'activation']) + ',construction-steady-hand,' + NEXT);
    starts('auto-robots', robots(['design', 'construction', 'ce', 'permit', 'activation']) + ',' + wayOf() + ',construction-steady-hand,' + NEXT);
    starts('auto-plain', robots(['design', 'construction', 'ce', 'permit', 'activation']) + ',construction-steady-hand,' + NEXT); eq(buy(1e5, 'auto-plain', N).split(',').filter(function (id) { return TT.node(id).effect.type === 'ability'; }).length, 0, 'no ability at all'); eq(buy(1e5, 'auto-v1', N).indexOf(NEXT), -1, 'not the first version');
    eq(buy(1500, 'auto', N), 'design-start', 'then it saves up for the auto-clicker');
    // The bottleneck changed after two auto-clickers: the ability of the new one's board comes next all the same.
    eq(TT.node(buy(1e5, 'auto', { permit: 9 }, { 'design-start': 1, 'design-batch-plot': 1, 'construction-start': 1, 'construction-check-in-radio': 1 }).split(',').find(function (id) { return id !== 'permit-start'; })).stage, 'permit');
    const own = { 'construction-steady-hand': 1, 'construction-next-in-line': 1 }; TT.STAGES.forEach(function (st) { own[st + '-start'] = 1; own[TT.nodes(st).find(function (n) { return n.effect.type === 'auto'; }).id] = 1; });
    eq(buy(3000, 'auto-plain', N, own), 'design-cad-templates'); eq(buy(3000, 'auto-plain', { construction: 3 }, own), 'construction-tool-trailer');
    TT.STAGES.forEach(function (st) { buy(3e4, 'board-' + st, N).split(',').forEach(function (id) { const n = TT.node(id); assert(n.stage === st && n.line !== 3 && ['signOff', 'issueWork', 'issueChance', 'risky'].indexOf(n.effect.type) < 0, st + ' board: ' + id); }); });
    eq(buy(3000, 'board-ce', { construction: 3 }, { 'ce-start': 1 }, 2).split(',')[0], 'construction-start', 'Year 2: the bottleneck');
  });
  test('autoplay: the first version of automation first clicks as the distracted player does, and holds only in the time that one does nothing, once Steady Hand is there', function () {
    const play = function (who, lv) { let work; const r = AP.playMonth(E, clone(PM.config), { seed: 5, strategy: 'good', clicker: who, setup: function (s) { if (lv) s.tree.levels[STEADY] = lv; }, afterEndWeek: function (s, ctx) { work = ctx.clickWork[1]; } }); return { work: clone(work), end: play1(r.state) }; };
    const play1 = function (s) { return JSON.stringify([s.jobs, s.runTotals, s.rng]); };
    const a = play('distracted', 0), b = play('automation-v1', 0); eq(JSON.stringify(b), JSON.stringify(a), 'the same game without Steady Hand'); eq(a.work.held, 0); assert(a.work.real > 1);
    const c = play('automation-v1', 4); assert(c.work.held > 0.5, 'held ' + c.work.held); assert(c.work.real > a.work.real * 0.9, 'and hardly any real click lost: ' + c.work.real + ' of ' + a.work.real);
  });
  test('autoplay: automation first taps 75% of the time with no auto-clicker, then in even steps down to 25% with all five; Special Jobs get what they always got; it holds in half of the rest', function () {
    eq(JSON.stringify(AP.OWNER), JSON.stringify({ tap: [0.75, 0.25], holdIdle: 0.5 })); const autos = TT.STAGES.map(function (st) { return TT.nodes(st).find(function (n) { return n.effect.type === 'auto'; }).id; });
    const who = AP.CLICKERS.automation, own = function (n) { const l = {}; autos.slice(0, n).forEach(function (id) { l[id] = 1; }); return l; };
    eq([0, 1, 2, 3, 4, 5].map(function (n) { return AP.tapShare(E, treeGame(null, own(n)), who).toFixed(2); }).join(), '0.75,0.65,0.55,0.45,0.35,0.25');
    const off = clone(PM.config); off.issues.chance = 0;
    const play = function (name, n, steady) { let work, clicks = {}; const f = E.followUp, h = E.heldClick, EE = Object.assign({}, E, { followUp: function (s, id) { const r = f.apply(E, arguments); if (r.ok) { const k = r.hit ? 'hit' : 'real'; clicks[k] = (clicks[k] || 0) + 1; } return r; }, heldClick: function () { const r = h.apply(E, arguments); if (r.ok) clicks.held = (clicks.held || 0) + 1; return r; } });
      const r = AP.playMonth(EE, clone(off), { seed: 5, strategy: 'good', months: 2, clicker: name, setup: function (s) { Object.assign(s.tree.levels, own(n)); if (steady) { s.tree.levels[STEADY] = 1; s.tree.levels[NEXT] = 1; } }, afterEndWeek: function (s, ctx) { work = ctx.clickWork[1]; } });
      return { clicks: clicks, work: work, end: JSON.stringify([r.state.jobs, r.state.rng, r.state.runTotals]) }; };
    const d = play('distracted', 0), a = play('automation', 0); eq(a.end, d.end, 'no robots, no Steady Hand: the distracted player\'s game');
    const five = play('automation', 5), held = play('automation', 5, true); assert(five.clicks.real < a.clicks.real * 0.5 && five.clicks.real > a.clicks.real * 0.15, 'real clicks on Jobs ' + five.clicks.real + ' of ' + a.clicks.real); eq(five.clicks.held, undefined);
    assert(d.clicks.hit > 20 && five.clicks.hit > d.clicks.hit * 0.6, 'Special Jobs still get theirs: ' + five.clicks.hit + ' hits of ' + d.clicks.hit); assert(held.clicks.held > 100 && held.work.held > 0, 'held ' + held.clicks.held); assert(five.work.auto > a.work.auto, 'the robots work');
  });

  // ---------- 25.0: Project lengths and the permanent record (src/projects.js, src/record.js) ----------
  const PJ = PM.projects, REC = PM.record, NT25 = PM.stats.NOT_TRACKED;
  // A finished year without playing it: year, won, and its run. A few numbers are set so the rows can be checked.
  function endedState(year, won) {
    const s = E.newRun(PM.config, { seed: 7 }); s.year = year || 1; s.runComplete = true; s.phase = 'recap';
    s.runTotals.rawPassings = E.fiscalYearView(s).target + (won ? 0 : -1);
    return s;
  }
  function runOf(id, o) { return Object.assign({ id: id, projectId: id, build: PM.save.BUILD, seed: 7, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso(T0), length: 0 }, o); }
  function entryOf(id, o, won, at) { o = o || {}; const y = o.year || 1; return PM.history.entry(endedState(y, won !== false), runOf(id, Object.assign({}, o, { year: undefined })), 'finished', iso(at || T0)); }
  const rowOf = function (id, o, won, at) { return REC.row(entryOf(id, o, won, at)); };
  const recWith = function (rows, moments) { return { rows: rows, moments: moments || [] }; };

  test('projects: 1, 3, 5 and Endless; labels, the length still to play, and how a year leaves its Project', function () {
    eq(PJ.LENGTHS.map(function (l) { return l.years; }).join(), '1,3,5,0'); [1, 3, 5, 0].forEach(function (n) { eq(PJ.isLength(n), true); }); [2, -1, '3', null, undefined, 1.5].forEach(function (n) { eq(PJ.isLength(n), false, String(n)); });
    eq(PJ.label(3), '3-year Project'); eq(PJ.label(0), 'Endless Project'); eq(PJ.runLabel({ length: 5 }), '5-year Project'); eq(PJ.runLabel({ length: 5, kept: true }), 'Endless Project'); eq(PJ.runLabel(null), 'Endless Project');
    eq(PJ.fullLabel({ length: 1, kept: true }), 'Endless Project, kept going after completing 1 year'); eq(PJ.fullLabel({ length: 3 }), '3-year Project'); eq(PJ.fullLabel({ length: 3, kept: true }, true), 'Endless Project, kept going after 3 years', 'not completed: it had a missed year');
    const out = function (length, year, won, kept) { return PJ.outcome({ length: length, kept: kept }, year, won); };
    eq([out(1, 1, true), out(3, 1, true), out(3, 2, true), out(3, 3, true), out(5, 4, true), out(5, 5, true), out(0, 9, true)].join(), 'complete,passed,passed,complete,passed,complete,passed');
    eq([out(1, 1, false), out(3, 3, false), out(0, 4, false), out(3, 4, false, true)].join(), 'missed,missed,missed,missed'); eq(out(3, 4, true, true), 'passed', 'kept going: Endless from then on');
  });
  test('projects: the drawing has each year once, passed or missed, and a target only where there is a finish', function () {
    const stops = function (length, o) { return Array.from(PJ.route(length, o).matchAll(/ry-stop (\w+)" data-year="(\d+)"/g), function (m) { return m[2] + m[1][0]; }).join(' '); };
    const goal = function (length, o) { const m = /class="ry-goal( won)?"/.exec(PJ.route(length, o)); return !m ? 'none' : m[1] ? 'won' : 'open'; };
    eq(stops(1), '1o'); eq(stops(3), '1o 2o 3o'); eq(stops(5), '1o 2o 3o 4o 5o'); eq(stops(0), '1o 2o 3o 4o'); eq([1, 3, 5, 0].map(function (n) { return goal(n); }).join(), 'open,open,open,none');
    eq(stops(3, { done: 3 }), '1p 2p 3p'); eq(goal(3, { done: 3 }), 'won'); eq(goal(3, { done: 3, open: true }), 'open', 'a finish that does not count'); eq(stops(5, { done: 1, lost: 2 }), '1p 2m 3o 4o 5o'); eq(goal(5, { done: 1, lost: 2 }), 'open');
    eq(stops(0, { done: 2 }), '1p 2p 3o 4o'); eq(stops(0, { done: 7 }), '5p 6p 7p 8o', 'Endless: the latest years and the next one'); eq(stops(0, { done: 7, lost: 8 }), '5p 6p 7p 8m'); eq(stops(0, { done: 0, lost: 1 }), '1m 2o 3o 4o');
    assert(!/NaN|undefined/.test([1, 3, 5, 0].map(function (n) { return PJ.route(n, { w: 480, h: 64, r: 17, done: 120 }); }).join('')));
  });
  test('projects: the length is in the save, the backup and the history, and never in the game state; a wrong one is refused', function () {
    const s = E.newRun(PM.config, { seed: 5 }), text = function (run) { return PM.save.stringify(PM.save.makeSave(s, run, {}, iso(T0))); };
    [1, 3, 5, 0].forEach(function (n) {
      const p = PM.save.parseSave(text(runOf('r', { length: n }))); eq(p.ok, true, p.reason); eq(p.envelope.run.length, n); eq(JSON.stringify(p.envelope.state), JSON.stringify(PM.save.parseSave(text(runOf('r'))).envelope.state), 'the same state at length ' + n);
      eq(PM.history.entry(s, runOf('r', { length: n }), 'in-progress', iso(T0)).length, n);
    });
    const kept = PM.save.parseSave(text(runOf('r', { length: 3, kept: true }))); eq(kept.envelope.run.kept, true, 'kept going is saved'); eq(PM.history.entry(s, kept.envelope.run, 'in-progress', iso(T0)).kept, true);
    [2, -1, 'x', null, 1.5].forEach(function (n) { eq(PM.save.parseSave(text(runOf('r', { length: n }))).ok, false, 'refused: ' + n); });
  });
  test('projects: the same seed and choices play the same weeks at every length, through saves and reloads', function () {
    const play = function (length, kept) {
      return savePlayYear(6, { weeks: 5, at: function (label, s, t) {
        if (label !== 'draft' && label !== 'midweek' && label !== 'month-close') return null;
        const p = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, runOf('r', kept ? { length: length, kept: true } : { length: length }), {}, iso(T0)))); eq(p.ok, true, p.reason); return PM.save.loadEnvelope(p.envelope, t).state;
      } });
    };
    const end = function (r) { return JSON.stringify([r.marks, PM.save.encodeState(r.state)]); }, want = end(play(0));
    [1, 3, 5].forEach(function (n) { eq(end(play(n)) === want, true, 'length ' + n); }); eq(end(play(3, true)) === want, true, 'kept going');
  });
  test('save: a run from 24.0 or before is Endless, its new counters not tracked', function () {
    const s = E.newRun(PM.config, { seed: 5 }), e = JSON.parse(saveText(s)); e.version = 14; delete e.run.length; delete e.state.stats.feats;
    const was = clone(e.state), p = PM.save.parseSave(JSON.stringify(e)); eq(p.ok, true, p.reason); eq(p.envelope.version, 17); eq(p.envelope.run.pm, null); eq(p.envelope.run.length, 0); eq(p.envelope.state.stats.feats, NT25);
    const now = clone(p.envelope.state); delete now.stats.feats; eq(JSON.stringify(now), JSON.stringify(was), 'nothing else changed');
    // The next year is counted again.
    const l = PM.save.loadEnvelope(p.envelope, T0).state; Object.assign(l, { week: E.totalWeeks(l), simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null }); l.runTotals.rawPassings = 1e6; eq(E.startNextYear(l).ok, true); eq(l.stats.feats.built, 0); eq(l.stats.feats.bank, Math.floor(l.bonusBank));
  });

  test('record: a row for each year that ended, passed or missed, with a place for the PM; none for a year still going, abandoned or with test options', function () {
    const r = rowOf('a', { length: 3, projectId: 'p', year: 2 }, true); eq([r.id, r.project, r.year, r.length, r.pm, r.won, r.kept].join(), 'a,p,2,3,,true,'); eq(r.pm, null); eq(r.ended, iso(T0)); eq(r.raw, r.goal); eq(r.spent, 0); eq(r.used.length, 0); eq(r.best.built, 0);
    eq(rowOf('b', {}, false).won, false); eq(rowOf('c', { length: 3, kept: true, year: 4 }).kept, true);
    ['in-progress', 'abandoned'].forEach(function (st) { eq(REC.row(PM.history.entry(endedState(1, true), runOf('a'), st, iso(T0))), null, st); });
    eq(rowOf('a', { custom: true, customOptions: ['week'] }), null, 'test options');
    const p = REC.parse(JSON.parse(JSON.stringify(REC.section(recWith([r]))))); eq(p.ok, true, p.reason); eq(JSON.stringify(p.record.rows[0]), JSON.stringify(r));
  });
  test('record: a finished year is never added or replaced again', function () {
    const a = REC.add(REC.empty(), rowOf('a', {}, true)), text = JSON.stringify(a);
    eq(REC.add(a, rowOf('a', {}, true)), a, 'a reload'); eq(REC.add(a, null), a);
    // The same year with another result (played again from an old backup, or in an imported one): the row stays as it was, and only says that and when.
    const b = REC.add(a, rowOf('a', {}, false, T0 + 9e6)), other = REC.section(recWith([rowOf('a', {}, false, T0 + 9e6)])); eq(b.rows.length, 1); const r = clone(b.rows[0]); eq(r.missed, iso(T0 + 9e6)); delete r.missed; eq(JSON.stringify(r), JSON.stringify(a.rows[0]), 'its result and numbers are unchanged');
    eq(REC.add(b, rowOf('a', {}, false, T0 + 9e7)), b, 'missed once more: nothing new'); eq(JSON.stringify(REC.merge(a, REC.parse(other).record)), JSON.stringify(b)); eq(REC.parse(JSON.parse(JSON.stringify(REC.section(b)))).ok, true); eq(JSON.stringify(a), text);
    eq([REC.wants(a, 'a', true), REC.wants(a, 'a', false), REC.wants(b, 'a', false), REC.wants(b, 'x', true)].join(), 'false,true,false,true'); eq(REC.add(a, rowOf('b')).rows.length, 2);
  });
  test('record: importing merges both records, each year once and nothing lost, in either order and any number of times', function () {
    const a = recWith([rowOf('a'), rowOf('b')]), b = recWith([rowOf('b'), rowOf('c'), rowOf('d')]), ids = function (r) { return r.rows.map(function (x) { return x.id; }).sort().join(); };
    const ab = REC.merge(a, b); eq(ids(ab), 'a,b,c,d'); eq(ids(REC.merge(b, a)), 'a,b,c,d'); eq(REC.merge(ab, b), ab, 'again: the same record'); eq(REC.merge(ab, a), ab); eq(REC.merge(a, REC.empty()), a); eq(ids(REC.merge(REC.empty(), b)), 'b,c,d'); eq(ids(a) + '|' + ids(b), 'a,b|b,c,d', 'the originals are untouched');
    // A row filled from the history gets what a fuller copy of the same year knows; a known value never changes.
    const poor = clone(rowOf('a')); poor.best.built = NT25; poor.used = NT25; poor.spent = 5; const rich = clone(rowOf('a')); rich.best.built = 9; rich.used = ['redesign']; rich.spent = 70;
    const m = REC.merge(recWith([poor]), recWith([rich])).rows[0]; eq(m.best.built, 9); eq(m.used.join(), 'redesign'); eq(m.spent, 5); const lost = clone(rich); lost.raw -= 1; lost.won = false; eq(REC.merge(recWith([poor]), recWith([lost])).rows[0].best.built, NT25, 'not from a different result');
  });
  test('record: never trimmed, while the history keeps its last games', function () {
    let rec = REC.empty(); const base = rowOf('x'); for (let i = 0; i < 400; i++) rec = REC.add(rec, Object.assign({}, base, { id: 'y' + i, project: 'y' + i }));
    const p = REC.parse(JSON.parse(JSON.stringify(REC.section(rec)))); eq(p.ok, true); eq(p.record.rows.length, 400); const size = JSON.stringify(rec).length / 400; assert(size < 1100, 'a compact row: ' + size + ' characters');
  });
  test('record: a moment keeps the best value and when it was reached; only a higher one replaces it, also when records are merged', function () {
    const run = runOf('a', { length: 3 }); let r = REC.note(REC.empty(), run, 1, { risky: 3, built: 6 }, iso(T0)); eq(r.moments.length, 1); eq(r.moments[0].length, 3); eq(r.moments[0].pm, null); eq(r.moments[0].got.risky[3], iso(T0));
    eq(REC.note(r, run, 1, { risky: 3, built: 5 }, iso(T0 + 5000)), r, 'nothing new'); const n = REC.note(r, run, 1, { risky: 4 }, iso(T0 + 9000)); eq(n.moments.length, 1); eq(JSON.stringify(n.moments[0].got.risky), JSON.stringify({ 4: iso(T0 + 9000) }), 'beaten: the new best and its date'); eq(JSON.stringify(n.moments[0].got.built), JSON.stringify({ 6: iso(T0) }), 'not beaten');
    eq(REC.note(r, runOf('z', { custom: true }), 1, { risky: 5 }, iso(T0)), r, 'never with test options');
    // Once the year is over (a replay from an old backup), only the tech tree can still add.
    const over = REC.add(n, rowOf('a', { length: 3 })); eq(REC.note(over, run, 1, { risky: 9, day: 6 }, iso(T0)), over); eq(REC.note(over, run, 1, { risky: 9, lit: 1 }, iso(T0)).moments[0].got.lit[1], iso(T0)); eq(REC.note(over, run, 1, { risky: 9, lit: 1 }, iso(T0)).moments[0].got.risky[9], undefined);
    // Merged, in both orders: the higher value wins with its own date, whichever was first.
    [[n, r], [r, n]].forEach(function (x) { const m = REC.merge(x[0], x[1]); eq(m.moments.length, 1); eq(JSON.stringify(m.moments[0].got.risky), JSON.stringify({ 4: iso(T0 + 9000) })); eq(JSON.stringify(m.moments[0].got.built), JSON.stringify({ 6: iso(T0) })); });
    // A record kept while 25.0 was being made has every step: it is read, and only the best stays.
    const steps = REC.section(n); steps.moments = clone(steps.moments); steps.moments[0].got.risky[3] = iso(T0); const read = REC.parse(steps); eq(read.ok, true); eq(JSON.stringify(read.record.moments), JSON.stringify(n.moments));
    // The same value twice: the earlier date stays.
    const late = REC.note(REC.empty(), run, 1, { risky: 3, day: 4 }, iso(T0 + 99000)), m = REC.merge(late, r); eq(m.moments.length, 1); eq(m.moments[0].got.risky[3], iso(T0)); eq(m.moments[0].got.day[4], iso(T0 + 99000)); eq(m.moments[0].got.built[6], iso(T0)); eq(REC.merge(m, r), m);
    const p = REC.parse(JSON.parse(JSON.stringify(REC.section(m)))); eq(p.ok, true, p.reason); eq(JSON.stringify(p.record), JSON.stringify(m));
  });
  test('record: an abandoned year still counts what it reached: a streak, a big night, an S card, five robots, a full hand', function () {
    const s = E.newRun(PM.config, { seed: 7 }), f = s.stats.feats; eq(JSON.stringify(REC.reached(s, PM.tree)), '{}', 'a new year');
    Object.assign(f, { risky: 3, day: 4, built: 6, robots: 5, bank: 52345, reach: 5, clean: 1, golden: 2, used: ['redesign'] }); s.stats.perks.push({ w: 1, a: 'take', f: 'x', r: 'S' }, { w: 2, a: 'skip', r: 'S' });
    const got = REC.reached(s, PM.tree); eq(JSON.stringify([got.risky, got.day, got.built, got.robots, got.bank, got.reach, got.clean, got.golden, got.sCards, got['used:redesign'], got.slots]), JSON.stringify([3, 4, 6, 5, 52345, 5, 1, 2, 1, 1, undefined]));
    // No target is known here: every number is kept as it is, however small.
    const low = E.newRun(PM.config, { seed: 7 }); Object.assign(low.stats.feats, { risky: 1, day: 1, built: 2, robots: 1, bank: 37, reach: 1 }); eq(JSON.stringify(REC.reached(low, PM.tree)), JSON.stringify({ built: 2, day: 1, risky: 1, bank: 37, reach: 1, robots: 1 }));
    while (s.equipped.length < s.config.maxPermanentPerks) s.equipped.push({ familyId: 'x' }); eq(REC.reached(s, PM.tree).slots, 1);
    PM.tree.nodes('ce').forEach(function (n) { if (n.kind === 'end') s.tree.levels[n.id] = 1; }); eq(REC.reached(s, PM.tree).lit, 1); eq(REC.reached(s, PM.tree).boards, undefined);
    s.stats.feats = NT25; const nt = REC.reached(s, PM.tree); eq(nt.risky, undefined, 'not tracked: nothing claimed'); eq(nt.sCards, 1);
  });
  test('record: filled once from the history as Endless, with only what it proves', function () {
    const old = clone(entryOf('old', { year: 1 }, true)); delete old.length; old.stats.feats = undefined; delete old.stats.feats; delete old.stats.boards; old.stats.input = NT25; old.stats.clicks = NT25;
    const going = PM.history.entry(endedState(1, true), runOf('now'), 'in-progress', iso(T0)), left = clone(PM.history.entry(endedState(1, true), runOf('left'), 'abandoned', iso(T0 + 7))); left.stats.perks.log = [{ w: 3, a: 'take', f: 'x', r: 'S' }];
    const r = REC.fromHistory([old, going, left, entryOf('test', { custom: true, customOptions: ['week'] })]); eq(r.rows.map(function (x) { return x.id; }).join(), 'old');
    const o = r.rows[0]; eq(o.length, 0); eq(o.won, true); eq([o.best.built, o.best.risky, o.best.bank, o.spent, o.used, o.clicks.hand, o.clicks.robots, o.boards.lit].every(function (v) { return v === NT25; }), true, 'not tracked, never zero ' + JSON.stringify(o));
    eq(r.moments.length, 1); eq(r.moments[0].id, 'left'); eq(r.moments[0].got.sCards[1], iso(T0 + 7)); eq(REC.parse(JSON.parse(JSON.stringify(REC.section(r)))).ok, true);
    const again = REC.merge(r, REC.fromHistory([old, going, left])); eq(again, r, 'filling again changes nothing');
  });
  test('record: the best result for each length', function () {
    const b = function (rows, length) { return REC.best(recWith(rows), length).text; };
    eq([1, 3, 5, 0].map(function (n) { return b([], n); }).join(), 'Not yet,Not yet,Not yet,Not yet');
    eq(b([rowOf('a', { length: 3 })], 3), '1 of 3', 'the years passed, not the year reached'); eq(b([rowOf('a', { length: 3 }, false)], 3), 'Not yet'); eq(b([rowOf('a', { length: 1 }, false)], 1), 'Not yet'); eq(b([rowOf('a', { length: 3, year: 2 }, false), rowOf('b', { length: 3 })], 3), '1 of 3'); eq(b([rowOf('a', { length: 3, year: 3 }, false)], 3), '2 of 3');
    eq(b([rowOf('a', { length: 1 })], 1), 'Completed'); eq(b([rowOf('a', { length: 5, year: 4 })], 5), '4 of 5'); eq(b([rowOf('a', { length: 5, year: 5 })], 5), 'Completed'); eq(b([rowOf('a', { length: 5, year: 5 })], 3), 'Not yet', 'each length by itself');
    const kept = [rowOf('a', { length: 3, projectId: 'p', year: 3 }), rowOf('b', { length: 3, projectId: 'p', kept: true, year: 4 }), rowOf('c', { length: 3, projectId: 'p', kept: true, year: 5 }, false)]; eq(b(kept, 3), 'Completed', 'whatever happens later'); eq(b(kept, 0), '4 years'); eq(b(kept.slice(2), 3), 'Completed', 'a kept-on year proves it');
    eq(b([rowOf('a')], 0), '1 year'); eq(b([rowOf('a', {}, false)], 0), 'Not yet');
  });
  test('record: a missed year ends its Project for good: an older backup played on from there never completes it or raises a best result', function () {
    const y = function (n, won, at, o) { return rowOf(n > 1 ? 'p-y' + n : 'p', Object.assign({ length: 3, projectId: 'p', year: n }, o), won, T0 + at); }, b = function (rec, n) { return REC.best(rec, n).text; };
    // Year 1 passed, Year 2 missed; then the backup from before it: Years 2 and 3 passed.
    let r = REC.empty(); [y(1, true, 1), y(2, false, 2)].forEach(function (x) { r = REC.add(r, x); }); eq(b(r, 3), '1 of 3'); eq(REC.spoiled(r, 'p', 1), false); eq(REC.spoiled(r, 'p', 3), true);
    [y(2, true, 3), y(3, true, 4)].forEach(function (x) { r = REC.add(r, x); }); eq(r.rows.length, 3); eq(r.rows[1].won, false, 'the missed year stays missed'); eq(b(r, 3), '1 of 3'); eq(REC.spoiled(r, 'p', 3), true);
    // Kept going as Endless: nothing there either.
    const on = REC.add(REC.add(r, y(4, true, 5, { kept: true })), y(5, false, 6, { kept: true })); eq(b(on, 3), '1 of 3'); eq(b(on, 0), 'Not yet'); eq(REC.spoiled(on, 'p', 3), true);
    // The same for every length, and for an Endless Project.
    const five = [y(1, true, 1, { length: 5 }), y(2, false, 2, { length: 5 })].concat([3, 4, 5].map(function (n) { return y(n, true, n, { length: 5 }); })); eq(b(recWith(five), 5), '1 of 5');
    const end = [y(1, true, 1, { length: 0 }), y(2, true, 2, { length: 0 }), y(3, false, 3, { length: 0 }), y(4, true, 5, { length: 0 }), y(5, true, 6, { length: 0 })]; eq(b(recWith(end), 0), '2 years');
    const one = REC.add(recWith([y(1, false, 1, { length: 1 })]), y(1, true, 2, { length: 1 })); eq(b(one, 1), 'Not yet'); eq(REC.spoiled(one, 'p', 1), true);
    // Another Project is not touched by it, and one without a miss is never spoiled.
    const both = recWith(r.rows.concat([1, 2, 3].map(function (n) { return rowOf('q' + n, { length: 3, projectId: 'q', year: n }); }))); eq(b(both, 3), 'Completed'); eq(REC.spoiled(both, 'q', 3), false); eq(REC.spoiled(both, 'nobody', 3), false);
  });
  test('record: a missed year is recognised in every order the records and backups arrive', function () {
    const y = function (n, won, at) { return rowOf(n > 1 ? 'p-y' + n : 'p', { length: 3, projectId: 'p', year: n }, won, T0 + at); }, text = function (r, n) { return REC.best(r, n).text + '|' + REC.spoiled(r, 'p', 3); };
    const orders = function (list) { return list.length < 2 ? [list] : list.reduce(function (all, x, i) { return all.concat(orders(list.filter(function (q, j) { return j !== i; })).map(function (o) { return [x].concat(o); })); }, []); };
    // One browser missed Year 2; another never saw that and passed Years 2 and 3 later. Whichever record gets the other.
    const A = recWith([y(1, true, 1), y(2, false, 2)]), B = recWith([y(1, true, 1), y(2, true, 3), y(3, true, 4)]); eq(text(B, 3), 'Completed|false', 'as far as that browser knows');
    [REC.merge(A, B), REC.merge(B, A), REC.merge(REC.merge(REC.empty(), B), A)].forEach(function (m) { eq(text(m, 3), '1 of 3|true'); eq(m.rows.length, 3); eq(REC.merge(m, A), m, 'again: nothing new'); eq(REC.merge(m, B), m); });
    eq(orders([y(1, true, 1), y(2, false, 2), y(2, true, 3), y(3, true, 4)]).every(function (o) { return text(o.reduce(REC.add, REC.empty()), 3) === '1 of 3|true'; }), true, 'one row at a time, in all 24 orders');
    // Read back from a backup it is the same.
    eq(text(REC.parse(JSON.parse(JSON.stringify(REC.section(REC.merge(B, A))))).record, 3), '1 of 3|true');
    // A clock that was set back does not help: Year 2 was missed before it was passed.
    eq(text(recWith([y(1, true, 5), y(2, false, 6), y(3, true, 2)]), 3), '1 of 3|true');
    // Completed first, and Year 2 missed later in a replay from an old backup: it stays completed, in every order.
    eq(orders([y(1, true, 1), y(2, true, 2), y(3, true, 3), y(2, false, 9)]).every(function (o) { return text(o.reduce(REC.add, REC.empty()), 3) === 'Completed|false'; }), true, 'completed for good');
  });
  // ---------- 27.0: achievements (src/achievements.js) ----------
  const ACH = PM.achievements, has = function (rec, id) { return !!(rec.ach && rec.ach[id]); }, NOW = iso(T0 + 1e10);
  // A row with some of its numbers changed: { 'issues.safe': 8 }.
  const rowWith = function (id, o, won, at, more) { const r = clone(rowOf(id, o, won, at)); Object.keys(more || {}).forEach(function (k) { const p = k.split('.'); if (p[1]) r[p[0]][p[1]] = more[k]; else r[k] = more[k]; }); return r; };
  const earnedBy = function (rows, moments) { const r = ACH.earn(REC.unlocks(recWith(rows, moments), NOW), NOW); return ACH.earned(r); };
  const gives = function (id, rows, moments) { return earnedBy(rows, moments).indexOf(id) >= 0; };
  const project = function (name, length, years, pm, more) { return years.map(function (won, i) { return rowWith(name + i, { length: length, projectId: name, year: i + 1, pm: pm }, won, T0 + i * 1000, more); }); };
  const moment = function (id, pm, got) { const g = {}; Object.keys(got).forEach(function (k) { g[k] = {}; g[k][got[k]] = iso(T0); }); return { id: id, project: id, year: 1, length: 0, pm: pm || null, got: g }; };
  const won3 = [true, true, true];

  test('achievements: 61, three for each PM and 31 general ones; every one can be read, and none uses a word players must not see', function () {
    eq(ACH.LIST.length, 61); eq(ACH.TABS.map(function (t) { return ACH.LIST.filter(function (a) { return a.tab === t[0]; }).length; }).join(), '30,10,11,10'); eq(new Set(ACH.LIST.map(function (a) { return a.id; })).size, 61);
    PM.pms.IDS.forEach(function (id) { eq(ACH.mine(id).map(function (a) { return a.name; }).join(), 'On the Job,Trusted,Signature Move'); });
    ACH.LIST.forEach(function (a) { assert(a.name && /\.$/.test(a.how) && a.target > 0, a.id); assert(!/\b(add work|tap|amplifier|splitter|fiber node|leg|terminator|end of line|plant map|stage|milestone credit)s?\b/i.test(a.name + ' ' + a.how), a.id + ': ' + a.how); });
    eq(ACH.LIST.filter(function (a) { return a.unlocks; }).map(function (a) { return a.unlocks; }).sort().join(), 'gordon,hank,mina,peg,priya,rosalind,vic'); ACH.LIST.forEach(function (a) { if (a.unlocks) { const u = PM.pms.get(a.unlocks).unlock; eq(a.target, u.target); eq(a.how, u.text); } });
    eq(earnedBy([]).length, 0, 'an empty record earns nothing');
  });
  test('achievements: the Projects, with a missed year ending one for good', function () {
    eq(gives('first-close', project('p', 3, [true])), true); eq(gives('first-close', project('p', 3, [false])), false); eq(gives('signed-off', project('p', 1, [true])), true); eq(gives('signed-off', project('p', 3, [true])), false);
    eq(gives('three-peat', project('p', 3, won3)), true); eq(gives('three-peat', project('p', 5, won3)), false); eq(gives('three-peat', project('p', 3, [true, false, true])), false, 'passed after a miss'); eq(gives('long-haul', project('p', 5, [1, 1, 1, 1, 1].map(Boolean))), true);
    const ten = Array.from({ length: 10 }, function () { return true; }); eq(gives('still-here', project('p', 0, ten)), true); eq(gives('still-here', project('p', 0, ten.slice(1))), false); eq(gives('still-here', project('p', 1, ten)), false, 'not kept going'); eq(gives('still-here', project('p', 1, ten).map(function (r, i) { return i ? Object.assign(r, { kept: true }) : r; })), true, 'kept going: all of its years');
    eq(gives('every-kind', project('a', 1, [true]).concat(project('b', 3, won3))), false); eq(gives('every-kind', project('a', 1, [true]).concat(project('b', 3, won3), project('c', 5, ten.slice(5)))), true); eq(gives('seen-it-all', project('p', 0, won3)), true);
    eq(gives('flying-solo', project('p', 3, won3)), true); eq(gives('flying-solo', project('p', 3, won3, 'dana')), false);
    const g = rowOf('x').goal; eq(gives('over-delivered', [rowWith('x', {}, true, T0, { raw: Math.round(g * 1.1) })]), true); eq(gives('over-delivered', [rowWith('x', {}, true, T0, { raw: Math.round(g * 1.1) - 1 })]), false);
    const all = recWith([]); all.pms = {}; PM.pms.LIST.forEach(function (p) { if (p.unlock) all.pms[p.id] = { at: iso(T0) }; }); eq(has(ACH.earn(all, NOW), 'full-roster'), true); delete all.pms.peg; const nine = ACH.earn(all, NOW); eq(has(nine, 'full-roster'), false); eq(ACH.progress(nine, 'full-roster').text, '9 of 10');
  });
  test('achievements: three for a PM: five Projects begun and a year ended, a completed 3-year Project, and each Signature Move', function () {
    const five = [].concat.apply([], [1, 2, 3, 4, 5].map(function (i) { return project('p' + i, 1, [i > 2], 'dana'); })); eq(gives('dana:job', five), true, 'missed ones count'); eq(gives('dana:job', five.slice(1)), false); eq(gives('theo:job', five), false);
    eq(gives('hank:trusted', project('p', 3, won3, 'hank')), true); eq(gives('hank:trusted', project('p', 5, [1, 1, 1, 1, 1].map(Boolean), 'hank')), false, 'another length'); eq(gives('hank:trusted', project('p', 3, won3)), false);
    const one = function (pm, won, more) { return gives(pm + ':move', [rowWith('x', { pm: pm }, won, T0, more)]); };
    eq([one('dana', true, { monthsMet: 9 }), one('dana', true, { monthsMet: 8 }), one('dana', false, { monthsMet: 9 })].join(), 'true,false,false');
    eq([one('theo', true, { 'clicks.hand': 200, 'clicks.held': 99, 'clicks.robots': 9999 }), one('theo', true, { 'clicks.hand': 200, 'clicks.held': 100 }), one('theo', false, { 'clicks.hand': 0, 'clicks.held': 0 }), one('theo', true, { 'clicks.hand': 1, 'clicks.held': NT25 })].join(), 'true,false,false,false');
    const safe = { 'issues.safe': 8, 'issues.won': 0, 'issues.lost': 0, 'issues.ability': 0, 'issues.covered': 3 }; eq([one('rosalind', true, safe), one('rosalind', true, Object.assign({}, safe, { 'issues.safe': 7 })), one('rosalind', true, Object.assign({}, safe, { 'issues.won': 1 })), one('rosalind', true, Object.assign({}, safe, { 'issues.lost': 1 })), one('rosalind', true, Object.assign({}, safe, { 'issues.ability': 1 })), one('rosalind', false, safe)].join(), 'true,false,false,false,false,false');
    [['jules', 120], ['hank', 600], ['priya', 3], ['vic', 4], ['gordon', 10000], ['peg', 3]].forEach(function (x) { eq([one(x[0], false, { move: x[1] }), one(x[0], true, { move: x[1] - 1 })].join(), 'true,false', x[0]); eq(gives(x[0] + ':move', [], [moment('m', x[0], { move: x[1] })]), true, x[0] + ', in a year that was left'); eq(gives(x[0] + ':move', [], [moment('m', null, { move: x[1] })]), false); });
    eq([one('mina', false, { 'best.day': 8 }), one('mina', true, { 'best.day': 7 }), gives('mina:move', [], [moment('m', 'mina', { day: 8 })])].join(), 'true,false,true');
  });
  test('achievements: on the board and building up, in ended years and in years that were left', function () {
    const row = function (more, won) { return [rowWith('x', {}, won !== false, T0, more)]; };
    eq([gives('boots-on', row({ 'best.built': 14 })), gives('clean-month', row({ 'best.clean': 1 })), gives('by-the-book', row({ 'issues.safe': 8 })), gives('by-the-book', row({ 'issues.safe': 8 }, false)), gives('hot-streak', row({ 'best.risky': 3 })), gives('big-night', row({ 'best.day': 6 })), gives('rainy-day-fund', row({ bankEnd: 10000 }))].join(), 'true,true,true,false,true,true,true');
    // Totals: an ended year's row and a left year's moments together, and a year that has both only once.
    const two = function (n) { return [[rowWith('a', {}, true, T0, { 'issues.won': 30, 'escalations.beaten': 15, 'reworks.caught': 30, 'clicks.hand': 15000, spent: 60000 })], [moment('a', null, { won: 30, beaten: 15, caught: 30, hand: 15000, spent: 60000 }), moment('b', null, n)]]; };
    const ids = ['rubber-stamped', 'boss-level', 'rest-in-peace', 'persistent', 'big-spender'], full = two({ won: 20, beaten: 10, caught: 20, hand: 10000, spent: 40000 }), less = two({ won: 19, beaten: 9, caught: 19, hand: 9999, spent: 39999 }); ids.forEach(function (id) { eq(gives(id, full[0], full[1]), true, id); eq(gives(id, less[0], less[1]), false, id); });
    const all = PM.engine.abilities.LIST.map(function (a) { return a.id; }); eq(all.length, 15); const m = {}; all.slice(7).forEach(function (id) { m['used:' + id] = 1; }); eq(gives('full-toolbox', row({ used: all.slice(0, 7) }), [moment('b', null, m)]), true); eq(gives('full-toolbox', row({ used: all.slice(0, 6) }), [moment('b', null, m)]), false);
    eq([gives('first-robot', [], [moment('b', null, { robots: 1 })]), gives('robot-parade', [], [moment('b', null, { robots: 4 })]), gives('robot-parade', [], [moment('b', null, { robots: 5 })]), gives('big-moment', [], [moment('b', null, { reach: 20 })]), gives('full-hand', [], [moment('b', null, { slots: 1 })]), gives('full-hand', row({ perks: 6 })), gives('full-hand', row({ perks: 5 })), gives('s-tier', [], [moment('b', null, { sCards: 1 })]), gives('lit-up', row({ 'boards.ends': 1 })), gives('branching-out', row({ 'boards.owned': 19 })), gives('branching-out', [], [moment('b', null, { unlocks: 20 })]), gives('pure-gold', row({ 'golden.full': 1 }))].join(), 'true,false,true,true,true,true,false,true,true,false,true,true');
  });
  test('achievements: Nothing Escapes, a completed 3-year Project with every Escalation of each year beaten; one counts for the year it appeared in', function () {
    // Each year: [met, beaten, late] or, as a year before 27.0 has it, [met, beaten].
    const p = function (years, length, won) { return years.map(function (y, i) { const o = { 'escalations.met': y[0], 'escalations.beaten': y[1], 'escalations.late': y[2] }; return rowWith('p' + i, { length: length === undefined ? 3 : length, projectId: 'p', year: i + 1 }, won ? won[i] : true, T0 + i * 1000, o); }); };
    const ok = function (years, length, won) { return gives('nothing-escapes', p(years, length, won)); }, t = function (rows, moments) { return ACH.progress(recWith(rows, moments), 'nothing-escapes').text; };
    eq([ok([[5, 5, 0], [4, 4, 0], [6, 6, 0]]), ok([[5, 5, 0], [0, 0, 0], [6, 6, 0]]), ok([[0, 0, 0], [0, 0, 0], [0, 0, 0]]), ok([[5, 5, 0], [4, 3, 0], [6, 6, 0]]), ok([[5, 5, 0], [4, 4, 0], [6, 6, 0]], 5), ok([[5, 5, 0], [4, 4, 0], [6, 6, 0]], 3, [true, true, false]), ok([[5, 5, 0], [4, 4, 0]])].join(), 'true,true,false,false,false,false,false');
    eq(ok([[5, 4, 0], [4, 5, 1], [6, 6, 0]]), true, 'beaten in January: it counts for the year it appeared in'); eq(ok([[5, 4, 0], [4, 4, 1], [6, 6, 0]]), false, 'the loophole: it hides none that was missed in the new year'); eq(ok([[5, 4, 0], [4, 4, 0], [6, 6, 0]]), false, 'never beaten: against its own year');
    eq(t(p([[5, 5, 0], [4, 4, 1]])), '1 of 3 years'); eq(t(p([[5, 5, 0], [4, 4, 0]])), '2 of 3 years'); eq(t(p([[0, 0, 0], [0, 0, 0], [0, 0, 0]])), '2 of 3 years', 'it needs at least one');
    // The third year's own, beaten in a fourth one the Project was kept going for: with that day's date.
    const three = p([[5, 5, 0], [4, 4, 0], [6, 5, 0]]), m = moment('p3', null, { late: 1 }); Object.assign(m, { project: 'p', year: 4, length: 3, kept: true }); m.got.late = { 1: iso(T0 + 9000) }; eq(gives('nothing-escapes', three), false); eq(gives('nothing-escapes', three, [m]), true); eq(ACH.earn(recWith(three, [m]), NOW).ach['nothing-escapes'].at, iso(T0 + 9000));
    // Years from before 27.0: proved when nothing can have come along, otherwise not tracked.
    eq(ok([[5, 5], [4, 4], [6, 6]]), true); eq(ok([[5, 4], [4, 4], [6, 6]]), false); eq(t(p([[5, 4], [4, 4], [6, 6]])), 'Not tracked'); eq(t(p([[5, 5], [4, 3], [6, 6]])), '1 of 3 years · some years not tracked'); eq(t(p([[5, NT25], [4, 4], [6, 6]])), 'Not tracked'); eq(t([]), '0 of 3 years');
  });
  test('special: an Escalation beaten in the year after it appeared is told apart; with the game\'s own weeks none lives that long', function () {
    const c = PM.config.special.escalation; assert(c.weeks[1] + c.dueDays / 5 < 48, 'the last one is due before the year ends');
    const s = E.newRun(PM.config, { seed: 5 }), base = { stage: 'cleared', special: 'escalation' }; s.jobs = [Object.assign({ arrivedWeek: 3 }, base), Object.assign({ arrivedWeek: -2 }, base), { stage: 'ce', special: 'escalation', arrivedWeek: -1 }, { stage: 'cleared', arrivedWeek: -1 }]; eq(PM.stats.lateEscalations(s), 1); s.special.count.cleared = 2; eq(REC.reached(s, PM.tree).late, 1);
    // In a played Project what the jobs say and what was counted agree.
    AP.playYears(E, clone(PM.config), { seed: 4, policy: AP.PRESETS.good, clicker: 'by-hand', years: 2, afterYear: function (y) { const st = y.state, own = st.jobs.filter(function (j) { return j.special === 'escalation' && j.stage === 'cleared' && j.arrivedWeek >= 1; }).length; eq(own + PM.stats.lateEscalations(st), st.special.count.cleared); eq(PM.stats.lateEscalations(st), 0); } });
  });
  test('achievements: Peg keeps a perk from Year 1 through a passed Year 3; the perk must still be in the hand', function () {
    const peg = function (years) { return years.map(function (y, i) { const o = { move: y[0], keeps: y[1] }; return rowWith('p' + i, { length: 3, projectId: 'p', year: i + 1, pm: 'peg' }, y[2] !== false, T0 + i * 1000, o); }); }, t = function (rows) { return ACH.progress(recWith(rows), 'peg:move').text; };
    eq(gives('peg:move', peg([[0, 1], [1, 2], [2, 3]])), true); eq(gives('peg:move', peg([[0, 1], [1, 2], [2, 3, false]])), false, 'the third must be passed'); eq(gives('peg:move', peg([[0, 1], [1, 2], [2, 1]])), false, 'replaced in the third'); eq(t(peg([[0, 1], [1, 2]])), '2 of 3 years'); eq(t(peg([[0], [1], [2]])), '2 of 3 years · some years not tracked', 'from before 27.0');
    // What the row says, from the year's own log and hand.
    const keeps = function (move, log, hand) { const s = pmGame('peg'); s.stats.feats.move = move; const e = PM.history.entry(s, runOf('k', { pm: 'peg' }), 'finished', NOW); Object.assign(e.stats.delivery, { yearRaw: 2, yearTarget: 1 }); e.stats.perks.log = log; e.stats.perks.loadout = hand.map(function (f) { return { f: f, r: 'C' }; }); return REC.row(e).keeps; };
    eq([keeps(undefined, [], ['pm-peg', 'a']), keeps(2, [{ w: 1, a: 'keep', f: 'a', r: 'C' }], ['pm-peg', 'a', 'b']), keeps(2, [{ w: 1, a: 'keep', f: 'a', r: 'C' }], ['pm-peg', 'b']), keeps(undefined, [], ['pm-peg'])].join(), '1,3,1,0');
  });
  test('achievements: end rewards and unlocks owned are counted in the year and in the tree open after it; one the game no longer knows is carried, not counted', function () {
    const s = E.newRun(PM.config, { seed: 5 }), nodes = PM.tree.nodes(), end = nodes.find(function (n) { return n.kind === 'end'; }); let g = REC.reached(s, PM.tree); eq([g.ends, g.unlocks].join(), ',');
    nodes.filter(function (n) { return n !== end && n.kind !== 'end'; }).slice(0, 19).forEach(function (n) { s.tree.levels[n.id] = 2; }); g = REC.reached(s, PM.tree); eq([g.ends, g.unlocks].join(), ',19', 'levels count once'); s.tree.levels[end.id] = 1; g = REC.reached(s, PM.tree); eq([g.ends, g.unlocks].join(), '1,20');
    const snap = PM.stats.snapshot(s, E).boards; eq([snap.ends, snap.owned].join(), '1,20');
    const over = REC.note(recWith([rowWith('z', {}, true, T0, { 'boards.ends': 0, 'boards.owned': 12 })]), runOf('z'), 1, g, NOW), e = ACH.earned(ACH.earn(over, NOW)); eq(e.indexOf('lit-up') >= 0 && e.indexOf('branching-out') >= 0, true, 'bought after the year had closed');
    eq(ACH.progress(recWith([rowWith('z', {}, true, T0, { 'boards.ends': undefined, 'boards.owned': undefined })]), 'branching-out').text, 'Not tracked', 'a year from before');
    const gone = { rows: [], moments: [], ach: { 'fully-built': { at: iso(T0), old: true } } }, p = REC.parse(JSON.parse(JSON.stringify(REC.section(gone)))); eq(p.ok, true, p.reason); eq(p.record.ach['fully-built'].at, iso(T0)); const r = ACH.earn(p.record, NOW); eq([ACH.earned(r).length, ACH.waiting(r).length, ACH.untold(r).length, ACH.news(r, 'w').length].join(), '0,0,0,0'); eq(ACH.get('fully-built'), null);
  });
  test('achievements: what can\'t be proved is not tracked, never zero and never earned', function () {
    const nt = rowWith('a', { pm: 'dana' }, true, T0, { monthsMet: NT25, spent: NT25, used: NT25, 'issues.won': NT25, 'clicks.hand': NT25, 'escalations.met': NT25, 'escalations.beaten': NT25, 'boards.owned': undefined }), r = recWith([nt]), t = function (rec, id) { return ACH.progress(rec, id).text; };
    eq(['dana:move', 'big-spender', 'full-toolbox', 'rubber-stamped', 'persistent', 'branching-out'].map(function (id) { return t(r, id); }).join(), Array.from({ length: 6 }, function () { return 'Not tracked'; }).join()); eq(ACH.earned(ACH.earn(r, NOW)).filter(function (id) { return /spender|toolbox|persistent|branching/.test(id); }).length, 0);
    eq(t(recWith([nt, rowWith('b', {}, true, T0, { 'issues.won': 7 })]), 'rubber-stamped'), '7 of 50 · some years not tracked'); eq(t(recWith([]), 'rubber-stamped'), '0 of 50');
    eq(t(recWith([rowWith('a', { pm: 'jules' }, true, T0, { move: 0 })]), 'jules:move'), 'Not tracked', 'a streak nobody counted yet'); eq(t(recWith([rowWith('a', { pm: 'jules' }, true, T0, { move: 41 })]), 'jules:move'), '41 of 120 seconds'); eq(t(recWith([rowWith('a', { pm: 'theo' }, true, T0, { 'clicks.hand': 400, 'clicks.held': 12 })]), 'theo:move'), 'Fewest in a passed year: 412');
    const s = ACH.records(r, 'dana').find(function (x) { return x.key === 'won'; }); eq(s.value, NT25); eq(s.skipped, 1);
  });
  test('achievements: once earned it stays with its first date, whatever happens to rows, targets or backups', function () {
    const rows = project('p', 3, won3), a = ACH.earn(recWith(rows), NOW); eq(a.ach['three-peat'].at, iso(T0 + 2000), 'the day the third year ended, not today'); eq(a.ach['first-close'].at, iso(T0)); eq(ACH.earn(a, iso(T0 + 2e10)), a, 'again: the same record');
    const lost = { rows: [], moments: [], ach: a.ach }; eq(ACH.progress(lost, 'three-peat').earned, iso(T0 + 2000), 'without the rows'); eq(ACH.earn(lost, NOW), lost);
    const early = { rows: [], moments: [], ach: { 'three-peat': { at: iso(T0 - 5000), told: 'x' }, 'something-newer': { at: iso(T0) } } };
    [REC.merge(a, early), REC.merge(early, a)].forEach(function (m) { eq(m.ach['three-peat'].at, iso(T0 - 5000)); eq(m.ach['three-peat'].told, 'x'); eq(!!m.ach['something-newer'], true, 'one this version does not know is kept'); eq(REC.merge(m, a), m); eq(REC.merge(m, early), m); });
    const p = REC.parse(JSON.parse(JSON.stringify(REC.section(a)))); eq(p.ok, true, p.reason); eq(JSON.stringify(p.record), JSON.stringify(a)); const bad = JSON.parse(JSON.stringify(REC.section(a))); bad.ach['three-peat'].at = 'x'; eq(REC.parse(bad).skipped, 1); eq(REC.parse(bad).record.rows.length, 3); bad.ach = []; eq(REC.parse(bad).skipped, 1);
    eq(REC.section(recWith(rows)).ach, undefined, 'an older record has none'); eq(JSON.stringify(Object.keys(REC.section(REC.empty()))), '["format","version","rows","moments"]');
    // Every other change of the record carries it along.
    eq(REC.note(a, runOf('n'), 1, { risky: 1 }, NOW).ach, a.ach); const u = clone(a); u.pms = { hank: { at: iso(T0) } }; eq(JSON.stringify(REC.told(u, 'w').ach), JSON.stringify(a.ach)); eq(JSON.stringify(REC.add(a, rowOf('z')).ach), JSON.stringify(a.ach));
  });
  test('achievements: an older record says all of it in one message; later ones are listed in one report; a PM and its achievement go together', function () {
    const old = ACH.earn(REC.unlocks(recWith(project('p', 3, won3)), NOW), NOW, true), ids = ACH.waiting(old); eq(ids.indexOf('three-peat') >= 0 && ids.indexOf('seen-it-all') >= 0, true); eq(ACH.news(old, 'w1').length, 0, 'never in a report'); eq(REC.news(old, 'w1').join(), 'peg');
    const said = ACH.told(old, ids, 'message'); eq(ACH.waiting(said).length, 0); eq(REC.news(said, 'w1').length, 0, 'Peg was said with Seen It All'); eq(ACH.told(said, ids, 'again'), said); eq(said.ach['three-peat'].old, undefined);
    const live = ACH.earn(REC.unlocks(REC.note(said, runOf('n'), 1, { built: 14, sCards: 1 }, NOW), NOW), NOW); eq(ACH.untold(live).join(), 'boots-on,s-tier'); eq(ACH.news(live, 'w2').join(), 'boots-on,s-tier'); const t2 = ACH.told(live, ACH.news(live, 'w2'), 'w2'); eq(ACH.news(t2, 'w2').join(), 'boots-on,s-tier', 'the same report drawn again'); eq(ACH.news(t2, 'w3').length, 0); eq(REC.news(t2, 'w3').length, 0);
    // A backup from before the message, and one from before 27.0, joined back: nothing to say again.
    [old, recWith(project('p', 3, won3))].forEach(function (b) { [REC.merge(t2, b), REC.merge(b, t2)].forEach(function (m) { const e = ACH.earn(REC.unlocks(m, NOW), NOW, true); eq(ACH.waiting(e).length + ACH.untold(e).length, 0); eq(ACH.earned(e).length, ACH.earned(t2).length); }); });
    eq(has(ACH.earn({ rows: [], moments: [], pms: { hank: { at: iso(T0), told: 'x' } } }, NOW), 'boots-on'), true, 'a PM that is unlocked has its achievement, whatever the target is now');
  });
  test('achievements: a year with test options earns nothing; a left year counts its clicks, rolls, Escalations, Reworks and spending', function () {
    const s = E.newRun(PM.config, { seed: 7 }); s.stats.input.mouse = 130; s.stats.input.keyboard = 7; s.stats.feats.spent = 900; s.special.count.cleared = 2; s.special.count.kept = 1; s.issueLog.push({ outcome: { kind: 'risky', success: true } }, { outcome: { kind: 'risky', success: false } }, { outcome: { kind: 'safe' } });
    const g = REC.reached(s, PM.tree); eq([g.hand, g.spent, g.beaten, g.caught, g.won].join(), '137,900,2,1,1'); eq(REC.reached(s, PM.tree, true).hand, 125, 'an ordinary checkpoint counts in steps'); eq(REC.note(REC.empty(), runOf('z', { custom: true }), 1, g, NOW).moments.length, 0);
    const r = REC.note(REC.empty(), runOf('z'), 1, g, NOW); eq(ACH.progress(r, 'persistent').value, 137); eq(REC.parse(JSON.parse(JSON.stringify(REC.section(r)))).ok, true);
  });
  test('achievements: the records of each PM, of No PM and of all together', function () {
    const rec = recWith(project('a', 3, won3, 'dana').concat(project('b', 1, [false]), project('c', 0, [true, false], 'dana'))), of = function (who) { const o = {}; ACH.records(rec, who).forEach(function (x) { o[x.key] = x.of === null ? x.value : x.value + '/' + x.of; }); return o; };
    const d = of('dana'), n = of('none'), all = of('all'); eq([d.completed, d.passed, d.run].join(), '1/2,4/5,3'); eq([n.completed, n.passed, n.run].join(), '0/1,0/1,0'); eq([all.completed, all.passed, all.run].join(), '1/3,4/6,3'); eq(all.raw, rec.rows.reduce(function (x, r) { return x + r.raw; }, 0)); eq(ACH.records(rec, 'theo').length, 0); eq(ACH.stars(ACH.earn(rec, NOW), 'dana').join(), 'false,true,' + (rec.rows[0].monthsMet >= 9));
  });
  test('record: damaged data is set aside and what can be read is kept; a newer version is refused whole', function () {
    const kept = [], keep = function (t) { kept.push(JSON.parse(t)); }, good = REC.section(recWith([rowOf('a'), rowOf('b')])); let r = REC.load(JSON.stringify(good), keep, iso(T0)); eq(r.ok, true); eq(kept.length, 0); eq(REC.load(null, keep, iso(T0)).present, false); eq(kept.length, 0);
    const bad = clone(good); bad.rows[1].goal = 'x'; r = REC.load(JSON.stringify(bad), keep, iso(T0)); eq(r.ok, false); eq(r.skipped, 1); eq(r.record.rows.length, 1); eq(kept.length, 1); eq(kept[0].raw, JSON.stringify(bad)); eq(kept[0].format, 'idlepm-record-damaged');
    const twice = clone(good); twice.rows.push(twice.rows[0]); eq(REC.parse(twice).record.rows.length, 2, 'a year twice is counted once'); const lie = clone(good); lie.rows[0].won = false; eq(REC.parse(lie).skipped, 1, 'a result that its numbers do not support');
    ['{', 'null', '[]', '{"format":"x"}'].forEach(function (t) { const n = kept.length, l = REC.load(t, keep, iso(T0)); eq(l.ok, false, t); eq(l.record.rows.length, 0); eq(kept.length, n + 1); }); const newer = clone(good); newer.version = 2; eq(REC.parse(newer).ok, false); eq(REC.parse(newer).record.rows.length, 0);
  });
  test('record: in backups only, never in the run\'s own save; a backup without one, or with a damaged one, still loads', function () {
    const s = E.newRun(PM.config, { seed: 5 }), rec = recWith([rowOf('a')]); eq(JSON.parse(PM.save.stringify(PM.save.makeSave(s, runOf('r'), {}, iso(T0)))).record, undefined);
    const env = JSON.parse(PM.save.stringify(PM.save.makeSave(s, runOf('r'), {}, iso(T0), [], rec))); let p = PM.save.parseSave(JSON.stringify(env)); eq(p.ok, true, p.reason); eq(JSON.stringify(p.record.record), JSON.stringify(rec)); eq(p.envelope.record, undefined, 'and it does not stay in the loaded run');
    env.record.rows[0].raw = null; p = PM.save.parseSave(JSON.stringify(env)); eq(p.ok, true); eq(p.record.skipped, 1); delete env.record; eq(PM.save.parseSave(JSON.stringify(env)).record.present, false);
  });
  test('feats: the best week, day, streak, month, bank and spending of a year; an ability\'s Jobs do not count for the day', function () {
    const s = E.newRun(PM.config, { seed: 5 }), f = s.stats.feats, S = PM.stats; s.week = 2; ['a', 'b', 'b', 'c'].forEach(function (id) { S.onBuilt(s, id); }); eq(f.built, 3, 'each Job once a week'); s.week = 3; S.onBuilt(s, 'a'); eq(f.built, 3);
    S.onCleared(s, 1); S.onCleared(s, 1); S.onCleared(s, 2); s.week = 4; S.onCleared(s, 2); eq(f.day, 2, 'one workday of one week'); [true, true, false, true, true, true].forEach(function (w) { S.onRisky(s, w); }); eq(f.risky, 3); S.onMonth(s, false); S.onMonth(s, true); eq(f.clean, 1);
    s.bonusBank = 1200.7; S.onBank(s); s.bonusBank = 100; S.onBank(s); eq(f.bank, 1200); S.onSpend(s, 300); S.onAbility(s, 'redesign', ['a', 'b']); S.onAbility(s, 'redesign', ['c']); eq(f.reach, 2); eq(f.used.join(), 'redesign'); S.onAbility(s, 'redesign', ['d', 'e'], true); eq(f.reach, 3, 'the same use goes on'); S.onRobots(s, 5); eq(f.robots, 5);
    s.runComplete = true; S.onSpend(s, 50); eq(f.spent, 300, 'spent after the year closed'); eq(S.nextFeats(s).spent, 50, 'counts for the next one'); const off = E.newRun(PM.config, { seed: 5 }); off.stats.feats = NT25; ['onBuilt', 'onRisky', 'onBank', 'onSpend', 'onRobots'].forEach(function (k) { S[k](off, 1); }); eq(off.stats.feats, NT25);
  });
  test('feats: what the engine counted in a played year is what its Jobs, issues and weeks say', function () {
    const s = AP.playMonth(E, clone(PM.config), { seed: 3, strategy: 'good', months: 12 }).state, f = s.stats.feats, day = E.dayMs(s); eq(s.runComplete, true); eq(f.used.length, 0, 'no ability was used');
    const cleared = s.jobs.filter(function (j) { return j.stage === 'cleared'; }), nights = {}; cleared.forEach(function (j) { const k = j.clearedWeek + ':' + Math.min(4, Math.floor(j.clearedAtMs / day + 1e-6)); nights[k] = (nights[k] || 0) + 1; }); eq(f.day, Math.max.apply(null, Object.values(nights)), 'the most Jobs cleared on one workday');
    let run = 0, most = 0; s.issueLog.forEach(function (i) { if (i.outcome && i.outcome.kind === 'risky') { run = i.outcome.success ? run + 1 : 0; most = Math.max(most, run); } }); eq(f.risky, most, 'the longest Risky winning streak');
    const busy = new Set(s.issueLog.map(function (i) { return Math.floor((i.week - 1) / 4); })); eq(f.clean, 12 - busy.size, 'months with no issue');
    const r = REC.row(PM.history.entry(s, runOf('y'), 'finished', iso(T0))); eq(r.jobs, cleared.length); eq(r.issues.all, s.issueLog.length); eq(r.monthsMet, s.monthResults.filter(function (m) { return m.met; }).length); eq(r.bankEnd, s.bonusBank); eq(r.best.built, f.built); assert(f.built >= 1 && f.bank >= Math.floor(s.bonusBank)); eq(REC.parse(JSON.parse(JSON.stringify(REC.section(recWith([r]))))).ok, true);
  });

  // ---------- 26.0: PMs, part one (src/pms.js; design/projects-and-pms.md, section 3) ----------
  const PMS = PM.pms, PB = PMS.BALANCE, OWN = 1 - PB.theo.own / 100, ROB = 1 - PB.jules.robots / 100, STEP = PB.jules.step, TIERS = ['C', 'B', 'A', 'S'], sigOf = function (s) { return PMS.inHand(s); };
  // A running week with a PM (or none): no issues, no Special Jobs, one plain Job at work in the stage.
  function pmGame(pm, stage, o) {
    o = o || {}; const cfg = clone(PM.config); cfg.issues.chance = 0; if (!o.special) cfg.special.enabled = false;
    const s = E.newRun(cfg, { seed: o.seed || 5, pm: pm || undefined }); E.pickOpening(s, 0); s.equipped = s.equipped.filter(function (c) { return PMS.card(c.familyId); }); E.startWeek(s, 0);
    if (o.tier) setTier(s, o.tier);
    return s;
  }
  function setTier(s, t) { s.pm.tier = t; if (sigOf(s)) sigOf(s).rarity = t; }
  function drop(s) { s.equipped = s.equipped.filter(function (c) { return !PMS.card(c.familyId); }); return s; }
  const busy = function (s, st) { return s.jobs.find(function (j) { return (!st || j.stage === st) && E.followUpView(s, j.id).available; }); };
  test('pm: without one nothing is there: no state.pm, no card, the same game; with one the signature card is first in the hand, at C, beside the opening pick', function () {
    const a = E.newRun(PM.config, { seed: 5 }), b = E.newRun(PM.config, { seed: 5, pm: undefined }); eq('pm' in a, false); eq(JSON.stringify(a), JSON.stringify(b));
    PMS.IDS.forEach(function (id) {
      const s = E.newRun(PM.config, { seed: 5, pm: id }); eq(s.equipped.length, 1); eq(s.equipped[0].familyId, 'pm-' + id); eq(s.equipped[0].rarity, 'C'); eq(JSON.stringify(s.opening.offered), JSON.stringify(a.opening.offered), 'the same opening offers');
      E.pickOpening(s, 0); if (id === 'peg') E.pickOpening(s, 0); eq(s.phase, 'ready'); eq(s.equipped.length, id === 'peg' ? 3 : 2, 'it takes one of the six slots');
    });
    eq(PMS.IDS.join(), 'dana,theo,jules,hank,priya,rosalind,mina,vic,gordon,peg');
  });
  test('pm: the signature card is never dealt: in no list of cards, no opening draft and no weekly draft', function () {
    eq(PM.config.cardFamilies.some(function (f) { return PMS.card(f.id); }), false);
    PMS.IDS.forEach(function (id) {
      AP.playMonth(E, clone(PM.config), { seed: 8, strategy: 'good', months: 6, pm: id, afterEndWeek: function (s) { if (s.draft) s.draft.offered.forEach(function (c) { eq(!!PMS.card(c.familyId), false, 'week ' + s.week); }); } });
    });
  });
  test('pm: the signature card is upgraded with tokens in a draft, C to B to A to S and no further, and the PM keeps the tier', function () {
    const s = E.newRun(clone(PM.config), { seed: 5, pm: 'dana' }); E.pickOpening(s, 0);
    ['B', 'A', 'S'].forEach(function (t) {
      s.phase = 'draft'; s.draft = { offered: [], rerolled: false, free: 0 }; s.tokens = s.config.rerolls.upgradeCost; const r = E.upgradePerk(s, 'pm-dana'); eq(r.ok, true, r.reason); eq(r.to, t); eq(s.tokens, 0); eq(sigOf(s).rarity, t); eq(s.pm.tier, t);
    });
    s.phase = 'draft'; s.draft = { offered: [], rerolled: false, free: 0 }; s.tokens = 9; eq(E.upgradePerk(s, 'pm-dana').ok, false);
    s.tokens = 1; s.equipped[0].rarity = s.pm.tier = 'C'; eq(E.upgradePerk(s, 'pm-dana').ok, false, 'not without the tokens');
  });
  // The year's end without playing it: won, ready for the next one.
  function endYear(s) { Object.assign(s, { week: E.totalWeeks(s), simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null, draft: null }); s.runTotals.rawPassings = 1e6; const r = E.startNextYear(s); eq(r.ok, true, r.reason); return s; }
  test('pm: the tier is kept over the years, other perks go; replaced, the card is gone for the year and is back the next one at its tier; a new Project starts at C', function () {
    const s = E.newRun(clone(PM.config), { seed: 5, pm: 'theo' }); E.pickOpening(s, 0); setTier(s, 'B');
    endYear(s); eq(s.year, 2); eq(JSON.stringify(s.equipped), '[{"familyId":"pm-theo","rarity":"B"}]'); assert(s.opening && s.opening.offered.length > 0, 'and the opening pick as well');
    E.pickOpening(s, 0); s.phase = 'draft'; const held = s.equipped.map(function (c) { return c.familyId; }), pool = s.config.cardFamilies.filter(function (f) { return f.kind === 'year' && held.indexOf(f.id) < 0; });
    while (s.equipped.length < s.config.maxPermanentPerks) s.equipped.push({ familyId: pool.pop().id, rarity: 'C' });
    s.draft = { offered: [{ familyId: pool.pop().id, rarity: 'A' }], rerolled: false, free: 0 };
    const r = E.pickCard(s, 0, 'pm-theo'); eq(r.ok, true, r.reason); eq(sigOf(s), null); eq(s.pm.tier, 'B'); eq(PMS.robotClicks(s), 1); eq(PMS.ownClicks(s), 1);
    const L = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, runOf('t', { pm: 'theo' }), {}, iso(T0)))); eq(L.ok, true, L.reason);
    endYear(s); eq(JSON.stringify(s.equipped), '[{"familyId":"pm-theo","rarity":"B"}]'); eq(PMS.inHand(E.newRun(PM.config, { seed: 5, pm: 'theo' })).rarity, 'C');
  });
  test('pm: the ability changes go through value(), for that PM only, with the card in the hand or not, at the usual price', function () {
    const N = PM.abilitynumbers, game = function (id) { return E.newRun(clone(PM.config), { seed: 5, pm: id }); }, none = E.newRun(PM.config, { seed: 5 });
    PM.engine.abilities.LIST.forEach(function (a) {
      eq(N.value(none, a.id, 'every'), 12, a.id); eq(N.value(game('dana'), a.id, 'every'), 10, a.id); eq(N.value(drop(game('dana')), a.id, 'every'), 10, 'without the card'); eq(N.value(game('theo'), a.id, 'every'), 12);
      eq(N.value(game('jules'), a.id, 'every'), a.id === 'escalate' ? 8 : 12, a.id);
    });
    eq(N.value(none, 'redesign', 'pct'), 65); eq(N.value(game('theo'), 'redesign', 'pct'), 80); eq(N.value(drop(game('theo')), 'redesign', 'pct'), 80); eq(N.value(game('dana'), 'redesign', 'pct'), 65);
    const node = PM.engine.abilities.LIST.find(function (a) { return a.id === 'redesign'; }).node; eq(PM.tree.cost(game('theo'), node), PM.tree.cost(none, node));
  });
  test('pm Dana: on Mondays only, all day, it follows the bottleneck, and the card says ON; nothing without the card', function () {
    const s = pmGame('dana', null, { tier: 'S' }), day = E.weekMs(s) / 5, sum = function (st) { return E.cardSum(s, 'speed', 'speedPct', st); };
    [[0, true], [day / 2, true], [day - 1, true], [day, false], [day * 2.5, false], [day * 4.9, false]].forEach(function (x) {
      s.simMs = x[0]; const at = E.bottleneck(s); assert(at, 'a bottleneck'); eq(sum(at), x[1] ? PB.dana.tiers.S : 0, 'at ' + x[0]); eq(!!E.cardStatus(s, sigOf(s)), x[1], 'ON at ' + x[0]);
    });
    s.simMs = day / 2; const first = E.bottleneck(s), other = s.config.stages.find(function (st) { return st.id !== first; }).id;
    s.jobs = s.jobs.filter(function (j) { return j.stage !== first; }); eq(sum(first), 0, 'no longer the bottleneck'); const now = E.bottleneck(s); eq(s.config.stages.filter(function (st) { return sum(st.id) > 0; }).map(function (st) { return st.id; }).join(), now || '', 'it moved along, ' + other);
  });
  test('pm Dana: on a Monday the bottleneck, and only the bottleneck, works faster by its tier; nothing without the card', function () {
    const s = pmGame('dana'), at = E.bottleneck(s); assert(at, 'there is a bottleneck'); const plain = drop(clone(s));
    ['C', 'B', 'A', 'S'].forEach(function (t) { setTier(s, t); s.config.stages.forEach(function (st) { const j = s.jobs[0]; eq(+(E.speedBonus(s, j, st.id) - E.speedBonus(plain, j, st.id)).toFixed(6), st.id === at ? PB.dana.tiers[t] : 0, t + ' ' + st.id); }); });
  });
  test('pm Theo: Dot clicks the oldest Design Job from the start, added to the Design auto-clicker\'s; gone with the card', function () {
    const s = pmGame('theo'); eq(E.autoRate(s, 'design'), PB.theo.dot); s.config.stages.forEach(function (st) { if (st.id !== 'design') eq(E.autoRate(s, st.id), 0, st.id); }); eq(E.autoStages(s).join(), 'design'); eq(E.autoRate(drop(clone(s)), 'design'), 0);
    const auto = PM.tree.nodes('design').find(function (n) { return n.effect.type === 'auto'; }).id, a = clone(s), b = drop(clone(s)); a.tree.levels[auto] = 1; b.tree.levels[auto] = 1; eq(+(E.autoRate(a, 'design') - E.autoRate(b, 'design')).toFixed(6), PB.theo.dot);
  });
  test('pm Theo and Jules: what a click is worth: automatic ones more with Theo by its tier and less with Jules, the player\'s own less with Theo; nothing without the card', function () {
    TIERS.forEach(function (t) {
      const s = pmGame('theo', null, { tier: t }), j = pmGame('jules', null, { tier: t }), job = busy(s), base = E.followUpView(drop(clone(s)), job.id).workDays;
      eq(PMS.robotClicks(s), 1 + PB.theo.tiers[t] / 100); eq(PMS.ownClicks(s), OWN); eq(PMS.robotClicks(j), ROB); eq(PMS.ownClicks(j), 1);
      eq(+(E.followUpView(s, job.id).workDays / base).toFixed(6), OWN, 'the click\'s own number'); [s, j].forEach(function (x) { drop(x); eq(PMS.robotClicks(x), 1); eq(PMS.ownClicks(x), 1); });
    });
    const d = pmGame('dana'); eq(PMS.robotClicks(d), 1); eq(PMS.ownClicks(d), 1);
  });
  test('pm Theo: a click by hand takes less work off, a held one too', function () {
    [false, true].forEach(function (held) {
      const s = pmGame('theo'), p = drop(clone(s)), id = busy(s).id, work = function (x) { const r = held ? (x.tree.levels['construction-steady-hand'] = 1, E.heldClick(x, id, 0)) : E.followUp(x, id, 0); eq(r.ok, true, r.reason); return r.workDays; };
      eq(+(work(s) / work(p)).toFixed(4), OWN, held ? 'held' : 'clicked');
    });
  });
  test('pm: automatic clicks do their share of work: more with Theo, less with Jules', function () {
    const auto = PM.tree.nodes('ce').find(function (n) { return n.effect.type === 'auto'; }).id;
    const done = function (pm) { const s = pmGame(pm); s.tree.levels[auto] = 1; let n = 0; for (let t = 200; t <= 4000; t += 200) E.syncClock(s, t); n = s.stats.clicks ? JSON.stringify(s.abilities.auto.count) : ''; return { s: s, n: n }; };
    const work = function (s) { return s.jobs.reduce(function (a, j) { return a + (j.stage === 'ce' && j.cur ? j.cur.progress : 0); }, 0); }, base = done(null), stay = pmGame(null); for (let t = 200; t <= 4000; t += 200) E.syncClock(stay, t);
    const gain = function (x) { return work(x.s) - work(stay); }; assert(gain(base) > 0.01, 'the robot worked: ' + gain(base));
    eq(+(gain(done('jules')) / gain(base)).toFixed(3), ROB); eq(+(gain(done('theo')) / gain(base)).toFixed(3), 1 + PB.theo.tiers.C / 100);
  });
  test('pm Jules: each click within 2 seconds of the last makes the next one stronger by a step, up to the tier\'s limit, across all Jobs; then it is gone', function () {
    TIERS.forEach(function (t) {
      const cap = PB.jules.tiers[t], s = pmGame('jules', null, { tier: t }), got = []; for (let n = 0; n < 200; n++) { got.push(PMS.streak(s).pct); PMS.clicked(s, false); }
      eq(got.slice(0, 4).join(), [0, 0, STEP, 2 * STEP].join(), 'the first click starts it, the second is the first within 2 seconds'); eq(got[199], cap); eq(Math.max.apply(null, got), cap); eq(PMS.ownClicks(s), 1 + cap / 100);
    });
    const s = pmGame('jules'), jobs = s.jobs.filter(function (j) { return E.followUpView(s, j.id).available; }); assert(jobs.length > 1, 'several Jobs at work'); jobs.slice(0, 2).forEach(function (j) { eq(E.followUp(s, j.id, 0).ok, true); }); eq(PMS.streak(s).pct, STEP);
  });
  test('pm Jules: the 2 seconds are real ones at every speed; just under they hold, at 2 the streak is gone', function () {
    PM.config.timeSpeeds.forEach(function (sp) {
      const s = pmGame('jules', null, { tier: 'S' }); eq(E.setTimeSpeed(s, sp, 0).ok, true); for (let n = 0; n < 6; n++) PMS.clicked(s, false); eq(PMS.streak(s).pct, 5 * STEP);
      let t = 0; const run = function (ms) { for (let k = 0; k < ms; k += 50) E.syncClock(s, t += 50); }; run(1950); eq(PMS.streak(s).alive, true, 'speed ' + sp); eq(PMS.streak(s).pct, 5 * STEP); run(50); eq(PMS.streak(s).alive, false); eq(PMS.streak(s).pct, 0); PMS.clicked(s, false); eq(PMS.streak(s).pct, 0);
    });
  });
  test('pm Jules: held clicks get the bonus and keep the streak alive, but neither raise nor start it', function () {
    const s = pmGame('jules', null, { tier: 'S' }), id = busy(s).id; s.tree.levels['construction-steady-hand'] = 1; PMS.clicked(s, true); eq(PMS.streak(s).alive, false, 'not started');
    for (let n = 0; n < 11; n++) PMS.clicked(s, false); eq(PMS.streak(s).pct, 10 * STEP); PMS.tick(s, 1900); const p = drop(clone(s)), a = E.heldClick(s, id, 0), b = E.heldClick(p, id, 0); eq(a.ok && b.ok, true, a.reason); eq(+(a.workDays / b.workDays).toFixed(3), +(1 + STEP / 10).toFixed(3)); eq(PMS.streak(s).pct, 10 * STEP, 'not raised'); eq(PMS.streak(s).left, 1);
  });
  test('pm Jules: a pause, an issue, a report and an ability\'s effect stop the 2 seconds', function () {
    const left = function (s) { return s.pm.streak.left; }, s = pmGame('jules'); let t = 0; const go = function (ms) { E.syncClock(s, t += ms); }; for (let n = 0; n < 3; n++) PMS.clicked(s, false); go(200); eq(left(s), 1800);
    eq(E.pause(s, t).ok, true); go(200); go(200); eq(left(s), 1800, 'paused'); E.resume(s, t); go(200); eq(left(s), 1600);
    s.issue = { id: 'x' }; go(200); eq(left(s), 1600, 'an issue is open'); s.issue = null; s.lastRealMs = t; const ph = s.phase; ['draft', 'ready', 'friday'].forEach(function (p) { s.phase = p; s.config.autoWeekReport = false; go(200); eq(left(s), 1600, p); }); s.phase = ph; s.lastRealMs = t; go(200); eq(left(s), 1400); E.standStill(s, 1000, t); go(400); go(400); eq(left(s), 1400, 'an effect plays'); E.goOn(s, t); go(200); eq(left(s), 1200); E.holdSpecials(true); go(200); E.holdSpecials(false); eq(left(s), 1200, 'the board can\'t be seen');
  });
  test('pm Jules: the streak is saved with the run and is as it was after a reload', function () {
    const s = pmGame('jules', null, { tier: 'S' }); for (let n = 0; n < 8; n++) PMS.clicked(s, false); PMS.tick(s, 700); const p = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, runOf('j', { pm: 'jules' }), {}, iso(T0)))); eq(p.ok, true, p.reason);
    eq(JSON.stringify(PM.save.loadEnvelope(p.envelope, 0).state.pm), '{"id":"jules","tier":"S","streak":{"n":7,"left":1300,"run":700}}');
  });
  test('pm Theo and Jules: an Escalation\'s HP follows what a click is worth; a Golden Job, a Rework and the “Bring in a Job” pad count clicks one by one', function () {
    [['theo', OWN], ['jules', 1 + STEP / 10]].forEach(function (x) {
      const s = pmGame(x[0], null, { special: true, tier: 'S' }); if (x[0] === 'jules') for (let n = 0; n < 11; n++) PMS.clicked(s, false);
      const plain = drop(clone(s)), view = function (st, how) { const c = clone(st), j = busy(c); how(j); return E.followUpView(c, j.id).hit; };
      const boss = function (j) { j.special = 'escalation'; j.hp = {}; s.config.stages.forEach(function (st) { j.hp[st.id] = { max: 100, left: 100 }; }); j.dueAbs = 1e15; }, gold = function (j) { j.special = 'golden'; j.meter = 0; };
      const a = view(s, boss), b = view(plain, boss); assert(Math.abs(a - b * x[1]) <= 0.051, x[0] + ' on an Escalation (HP go by tenths) ' + a + ' / ' + b); eq(view(s, gold), view(plain, gold), x[0] + ' on a Golden Job'); assert(b > 0, 'an Escalation was hit');
    });
    ['theo', 'jules'].forEach(function (id) {
      const s = pmGame(id, null, { special: true }); for (let n = 0; n < 11; n++) PMS.clicked(s, false); s.special.rework = { jobId: busy(s).id, name: 'Z', passings: 90, hits: 0, ms: 9000, leftMs: 9000, riseMs: 0, stage: 'ce' }; const r = E.hitRework(s, 0); eq(r.ok, true, r.reason); eq(s.config.special.rework.hits - r.left, 1, 'one hit');
      s.jobs = s.jobs.filter(function (j) { return j.stage !== 'ce'; }); s.tree.levels['ce-intake-calls'] = 1; assert(E.padView(s), 'the pad is open'); const m = s.intake.meter; eq(E.padClick(s, 0).ok, true); eq(s.intake.meter - m, 1);
    });
  });
  test('pm: the text of a signature card names its tier\'s number and its downside, with none of the words that are not for players', function () {
    const s = pmGame('theo', null, { tier: 'A' }), d = E.describeCard(s, sigOf(s)); assert(d.effect.indexOf(PB.theo.tiers.A + '% more') > 0 && /every 2 seconds/.test(d.effect) && d.effect.indexOf(PB.theo.own + '% less') > 0, d.effect); eq(d.category, 'signature'); eq(d.name, 'Macros');
    eq(E.describeCard(pmGame('dana', null, { tier: 'S' }), { familyId: 'pm-dana', rarity: 'S' }).effect, 'Every Monday, whichever milestone is the bottleneck works ' + PB.dana.tiers.S + '% faster.'); assert(PMS.signText('jules', 'S').indexOf('up to ' + PB.jules.tiers.S + '%') > 0); eq(PM.statsui.cardName(PM.config, 'pm-dana', 'B').indexOf('All Hands'), 0);
    const banned = /\b(tap|amplifier|splitter|node|terminator|plant map|span|stage|milestone credit)\b/i; PMS.LIST.forEach(function (p) { [p.sign.text, E.abilities.favorite(p.id), p.down || '', p.unlock ? p.unlock.text : ''].forEach(function (x) { assert(!banned.test(x), p.id + ': ' + x); assert(!/—|\.\.\./.test(x), x); }); });
  });
  test('pm: saves: a run from before 26.0 has no PM and is otherwise as it was; a wrong PM or card is refused; the history and the record name the PM', function () {
    const s = E.newRun(PM.config, { seed: 5 }), env = JSON.parse(PM.save.stringify(PM.save.makeSave(s, runOf('o', { pm: null }), {}, iso(T0)))), old = clone(env); old.version = 15; old.build = '25'; delete old.run.pm;
    const p = PM.save.parseSave(JSON.stringify(old)); eq(p.ok, true, p.reason); eq(p.envelope.run.pm, null); eq('pm' in p.envelope.state, false); eq(JSON.stringify(p.envelope.state), JSON.stringify(env.state));
    const g = JSON.parse(PM.save.stringify(PM.save.makeSave(E.newRun(PM.config, { seed: 5, pm: 'dana' }), runOf('d', { pm: 'dana' }), {}, iso(T0)))), bad = function (f) { const c = clone(g); f(c); return PM.save.parseSave(JSON.stringify(c)).ok; };
    eq(bad(function () {}), true); eq(bad(function (c) { c.run.pm = 'theo'; }), false); eq(bad(function (c) { c.run.pm = c.state.pm.id = 'nobody'; }), false); eq(bad(function (c) { c.state.pm.tier = 'Z'; }), false); eq(bad(function (c) { c.state.equipped[0].rarity = 'S'; }), false, 'a card of another tier'); eq(bad(function (c) { delete c.state.pm; c.run.pm = null; }), false, 'a card without its PM');
    const e = entryOf('h', { pm: 'jules' }); eq(e.pm, 'jules'); eq(REC.row(e).pm, 'jules'); eq(REC.row(entryOf('n')).pm, null); eq('pm' in entryOf('n'), false);
  });
  test('pm: the best result of a length says who ran it, the latest of equals; none before there is a result', function () {
    eq(REC.best(REC.empty(), 1).pm, undefined); eq(REC.best(recWith([rowOf('a', { length: 1 }, true, 1)]), 1).pm, null);
    const a = rowOf('a', { length: 1, pm: 'theo' }, true, 1), b = rowOf('b', { length: 1, pm: 'dana' }, true, 9), c = rowOf('c', { length: 1, pm: 'jules' }, false, 20); eq(REC.best(recWith([a, b, c]), 1).pm, 'dana'); eq(REC.best(recWith([b, a]), 1).pm, 'dana');
  });
  test('pm unlocks: each of the seven at its target and not one short, from a year or a moment', function () {
    const kinds = { hank: ['built', 14], priya: ['clean', 1], mina: ['day', 6], vic: ['risky', 3], gordon: ['bank', 10000] };
    const zero = function () { const r = rowOf('z', {}, true); Object.keys(r.best).forEach(function (k) { if (typeof r.best[k] === 'number') r.best[k] = 0; }); r.bankEnd = 0; r.issues = Object.assign({}, r.issues, { safe: 0, won: 0, lost: 1 }); return r; };
    Object.keys(kinds).forEach(function (id) { [[-1, false], [0, true]].forEach(function (x) { const r = zero(); r.best[kinds[id][0]] = kinds[id][1] + x[0]; const u = REC.unlock(recWith([r]), id); eq(u.open, x[1], id); eq(u.best, kinds[id][1] + x[0]); eq(u.target, kinds[id][1]); }); });
    const safe = function (n, won) { const r = zero(); r.issues.safe = n; r.won = won; return REC.unlock(recWith([r]), 'rosalind').open; }; eq(safe(7, true), false); eq(safe(8, true), true); eq(safe(8, false), false, 'only a year that was won');
    const years = function (n) { const rows = []; for (let y = 1; y <= n; y++) rows.push(rowOf('p' + y, { projectId: 'p', year: y }, true, T0 + y)); return REC.unlock(recWith(rows), 'peg'); }; eq(years(2).open, false); eq(years(2).best, 2); eq(years(3).open, true);
    const bank = zero(); bank.best.bank = NT25; bank.bankEnd = 12000; eq(REC.unlock(recWith([bank]), 'gordon').open, true, 'proved by an older year\'s bank'); ['dana', 'theo', 'jules'].forEach(function (id) { eq(REC.unlock(REC.empty(), id).open, true); });
  });
  test('pm unlocks: written down for good, mentioned in one report only, and joined with another record', function () {
    const r = rowOf('a'); r.best.built = 20; const base = recWith([r]), a = REC.unlocks(base, iso(T0)); eq(a.pms.hank.at, iso(T0)); eq(REC.unlocks(a, iso(T0 + 5)), a, 'once'); eq(REC.news(a, 'w1').indexOf('hank') >= 0, true);
    const b = REC.told(a, 'w1'); eq(REC.news(b, 'w1').indexOf('hank') >= 0, true, 'the same report again, after a reload'); eq(REC.news(b, 'w2').length, 0); eq(REC.told(b, 'w2'), b);
    const c = REC.parse(JSON.parse(JSON.stringify(REC.section(b)))); eq(c.ok, true); eq(JSON.stringify(c.record.pms), JSON.stringify(b.pms)); const gone = { rows: [], moments: [], pms: b.pms }; eq(REC.unlock(gone, 'hank').open, true, 'for good');
    [REC.merge(a, b), REC.merge(b, a)].forEach(function (m) { eq(REC.news(m, 'w2').length, 0, 'mentioned anywhere is mentioned'); eq(m.pms.hank.at, iso(T0)); }); eq(REC.section(REC.empty()).pms, undefined, 'left out while there is none');
  });
  test('pm balance numbers: as in design/projects-and-pms.md, section 8', function () {
    eq(JSON.stringify(PB), JSON.stringify({ dana: { tiers: { C: 10, B: 15, A: 20, S: 25 }, every: 10 }, theo: { tiers: { C: 100, B: 150, A: 200, S: 300 }, dot: 0.5, own: 25, redesign: 80 },
      jules: { tiers: { C: 30, B: 45, A: 60, S: 80 }, step: 3, seconds: 2, robots: 25, escalate: 8 },
      hank: { tiers: { C: 40, B: 55, A: 70, S: 85 }, crew: 3 }, priya: { tiers: { C: 25, B: 40, A: 60, S: 80 }, forecast: 15 }, rosalind: { tiers: { C: 50, B: 60, A: 70, S: 85 }, each: 2, meeting: 250 },
      mina: { tiers: { C: 15, B: 20, A: 25, S: 30 }, from: 4, resplice: 75 }, vic: { tiers: { C: 3, B: 4, A: 5, S: 6 }, safe: 2, look: 8 }, gordon: { tiers: { C: 9, B: 12, A: 15, S: 18 }, most: 1000, less: 20 }, peg: { tiers: { C: 1, B: 2, A: 3, S: 4 }, rollback: 8 } }));
  });
  test('pm balance: every tier is clearly better than the one before, by a sixth or more', function () {
    Object.keys(PB).forEach(function (id) { const t = PB[id].tiers; TIERS.slice(1).forEach(function (k, i) { assert(t[k] >= t[TIERS[i]] * 1.16, id + ' ' + k); }); });
  });
  test('pm balance: a signature card can be felt: Dana\'s at least 8%, Jules\' at least 24% in steps of 3%', function () {
    assert(PB.dana.tiers.C >= 8); assert(PB.jules.tiers.C >= 24); eq(PB.jules.step, 3);
  });
  // ---------- 26.1: PMs, part two: the seven (design/projects-and-pms.md, section 3) ----------
  const again = function (s) { const p = PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, Object.assign({}, RUN_META, { pm: s.pm.id }), {}, SAVE_AT))); assert(p.ok, 'parseSave: ' + p.reason); return PM.save.loadEnvelope(p.envelope, 0).state; };
  const site = function (s, stage, n, work) { const js = s.jobs.filter(function (j) { return j.stage !== 'cleared'; }).slice(0, n); js.forEach(function (j) { j.stage = stage; j.enteredStageAt = 0; const h = stage === 'construction' || stage === 'activation'; j.cur = h ? null : { work: work, progress: 0, active: true, issue: 0 }; j.h = h ? Array.from({ length: j.housings }, function (_, i) { return { work: work, progress: 0, active: i === 0, done: false, issue: 0 }; }) : j.h; }); return js; };
  const done = function (j) { return j.h.reduce(function (n, x) { return n + x.progress; }, 0); };
  // The first issue of a run that has one as soon as it can.
  function firstIssue(s) { s.config.issues.chance = 1; for (let i = 0; i < 4000 && !s.issue; i++) { if (s.phase === 'draft') E.pickCard(s, 0); else if (s.phase === 'ready') E.startWeek(s, 0); else if (s.phase === 'running') E.advance(s, 500); else if (s.phase === 'friday') E.endWeek(s); else if (s.phase === 'recap') E.continueToNextMonth(s); } assert(s.issue, 'an issue came (week ' + s.week + ', ' + s.phase + ')'); return s; }
  test('pm Hank: a click by hand in Construction also lands on the next working Job, from the last back to the top, at each tier\'s strength; alone, elsewhere, by a robot or without the card it does not', function () {
    TIERS.forEach(function (t) {
      const s = pmGame('hank', null, { tier: t }), js = site(s, 'construction', 3, 40), at = function (i) { return js.map(done)[i]; }; const w = js.filter(function (j) { return E.followUpView(s, j.id).available; }); assert(w.length >= 2, 'two at work');
      const was = js.map(done); E.followUp(s, w[0].id); const d0 = done(w[0]) - was[js.indexOf(w[0])], d1 = done(w[1]) - was[js.indexOf(w[1])]; near(d1 / d0, PB.hank.tiers[t] / 100, t, 1e-6);
      const b = w.map(done), last = w[w.length - 1]; E.followUp(s, last.id); near((done(w[0]) - b[0]) / (done(last) - b[w.length - 1]), PB.hank.tiers[t] / 100, 'back to the top', 1e-6);
    });
    const one = pmGame('hank'), a = site(one, 'construction', 1, 40)[0], n = pmGame(null), b = site(n, 'construction', 1, 40)[0]; E.followUp(one, a.id); E.followUp(n, b.id); eq(done(a), done(b), 'one Job: nothing extra');
    const off = drop(pmGame('hank')), js = site(off, 'construction', 2, 40), had = done(js[1]); E.followUp(off, js[0].id); eq(done(js[1]), had, 'replaced: nothing');
    const ce = pmGame('hank'), c = ce.jobs.filter(function (j) { return j.stage === 'ce' && j.cur.active; }), p = c[1].cur.progress; E.followUp(ce, c[0].id); eq(c[1].cur.progress, p, 'not in Capacity Engineering');
  });
  test('pm Priya: all the work an issue adds is smaller by the tier, and the choices say the smaller numbers', function () {
    TIERS.forEach(function (t) { const s = pmGame('priya', null, { tier: t }); near(PMS.issueShare(s), 1 - PB.priya.tiers[t] / 100); eq(PMS.issueShare(drop(s)), 1); });
    const at = function (pm) { const s = pmGame(pm, null, { seed: 3 }); firstIssue(s); return s; }, a = at(null), b = at('priya'); assert(a.issue && b.issue, 'an issue came'); assert(JSON.stringify(a.issue.options) !== JSON.stringify(b.issue.options), 'smaller numbers on the cards');
    eq(E.pivot(pmGame('priya')).stage, null, 'none planned'); eq(E.pivot(drop(pmGame('priya'))), null); eq(E.pivot(pmGame('dana')), null);
  });
  test('pm Rosalind: the count goes up with Safe only, the second approves, a new year starts it again; a save in the middle keeps it', function () {
    TIERS.forEach(function (t) { const s = pmGame('rosalind', null, { tier: t }); eq(PMS.safeTaken(s), false); eq(PMS.safeCount(s).n, 1); const r = again(s); eq(r.pm.safe, 1, 'saved at 1 of 2'); eq(PMS.safeTaken(r), true); eq(r.pm.safe, 0); });
    const s = pmGame('rosalind'); s.pm.safe = 1; s.equipped = []; PMS.startYear(s); eq(s.pm.safe, 0); eq(PMS.safeTaken(drop(s)), false); eq(s.pm.safe, 0, 'replaced: it does not count');
    const bad = pmGame('rosalind'); bad.pm.safe = 2; assert(PMS.invalid(bad)); bad.pm.safe = 1; eq(PMS.invalid(bad), null);
  });
  test('pm Safe costs less with Rosalind and double with Vic: every issue\'s delays, added work and durations, shown before choosing; never nothing; the rest as without a PM', function () {
    const safeOf = function (pm, id, tier, off) { const s = pmGame(pm, null, { seed: 3, tier: tier }), t = PM.config.issues.templates.find(function (x) { return x.id === id; }); if (off) drop(s); s.config.issues.templates = [t]; const js = site(s, t.stage, 2, 40); js.forEach(function (j) { if (t.stage !== 'construction' && t.stage !== 'activation') j.cur.active = true; }); s.config.testIssue = id; return { s: s, t: t }; };
    let seen = 0;
    PM.config.issues.templates.forEach(function (t) {
      const o = t.options[0]; if (o.kind !== 'safe' || !o.effects.some(function (e) { return typeof e.days === 'number' || e.type === 'sendBack'; })) return;
      const build = function (pm, tier, off) { const g = safeOf(pm, t.id, tier, off), j = g.s.jobs.find(function (x) { return x.stage === t.stage; }); return E.buildIssue(g.s, t, j); };
      const plain = build(null), vic = build('vic', 'C'), gone = build('rosalind', 'S', true); if (!plain || plain.covered) return; seen++;
      const cost = function (i) { return i.options[0].effects.map(function (e) { return typeof e.days === 'number' ? e.days : e.type === 'sendBack' ? e.scale === undefined ? 1 : e.scale : null; }); }, a = cost(plain), v = cost(vic), e10 = function (i) { return plain.options[0].effects[i].type === 'sendBack' ? .01 : .1; }; // days are in tenths, as shown
      eq(JSON.stringify(gone.options[0]), JSON.stringify(plain.options[0]), t.id + ': without the card nothing changes');
      TIERS.forEach(function (k) { const r = build('rosalind', k), c = cost(r); a.forEach(function (x, i) { if (x === null) return; near(c[i], Math.max(e10(i), x * (1 - PB.rosalind.tiers[k] / 100)), t.id + ' ' + k, .0501); assert(c[i] > 0, 'never nothing'); near(v[i], 2 * x, t.id + ' Vic', 1e-9); });
        assert(/Good Standing/.test(r.options[0].consequences.join(' ')), t.id + ' says why'); assert(!/(^|[^.\d])0 workdays/.test(r.options[0].consequences.join(' ')), t.id + ': ' + r.options[0].consequences.join(' '));
        if (r.options[1]) eq(JSON.stringify(r.options[1]), JSON.stringify(plain.options[1]), t.id + ': Risky is the same'); });
    });
    assert(seen > 60, seen + ' issues');
  });
  test('pm Rosalind: a save from the first 26.1 with her open issue goes on: its numbers as they were, the approval without a bonus, the next issue cheaper', function () {
    if (typeof require === 'undefined') return;
    const p = PM.save.parseSave(require('fs').readFileSync(require('path').join(__dirname, 'saves-26.1/26.1-first-rosalind-issue.json'), 'utf8')); assert(p.ok, p.reason); const s = PM.save.loadEnvelope(p.envelope, 0).state;
    eq(p.migrated, false); eq(s.pm.safe, 1); assert(/\+1 workday of/.test(s.issue.options[0].consequences[0]), s.issue.options[0].consequences[0]); const pay = (s.cardPay || []).length; if (s.paused) E.resume(s, 0); E.resolveIssue(s, 0, 0); eq(s.pm.safe, 0); assert(s.lastIssueResult.approved && s.lastIssueResult.approved.bonus === undefined); eq((s.cardPay || []).filter(function (x) { return x.card === 'pm-rosalind'; }).length, 0); eq((s.cardPay || []).length, pay);
    s.equipped = s.equipped.slice(0, 3); firstIssue(s); eq(PM.save.parseSave(PM.save.stringify(PM.save.makeSave(s, Object.assign({}, RUN_META, { pm: 'rosalind' }), {}, SAVE_AT))).ok, true);
  });
  test('pm Jules: the longest streak of the year is recorded in whole seconds, from its first click to its last, on the streak\'s own clock', function () {
    const s = pmGame('jules'), at = function () { return s.stats.feats.move; }, wait = function (ms) { PMS.tick(s, ms); }, go = function (held) { const j = busy(s); j.cur.work = 1e6; E.followUp(s, j.id, 0, null, held); };
    go(); eq(at(), undefined, 'one click is no streak yet'); for (let i = 0; i < 7; i++) { wait(1500); go(); } eq(at(), 10, '7 times 1.5 s'); const r = again(s); eq(r.stats.feats.move, 10); near(r.pm.streak.run, 10500, 'in the save'); assert(PMS.invalid(r) === null);
    wait(1500); wait(600); go(); eq(at(), 10, 'it broke: the waiting after the last click is not counted'); near(s.pm.streak.run, 0, 'and a new one starts'); for (let i = 0; i < 4; i++) { wait(1900); go(); } eq(at(), 10, 'a shorter one changes nothing');
    const old = pmGame('jules'); old.pm.streak = { n: 3, left: 1200 }; eq(PMS.invalid(old), null, 'a 26.0 save has no run yet'); PMS.tick(old, 1000); PMS.clicked(old, false); eq(old.pm.streak.run, 1000);
    const row = REC.row(PM.history.entry(s, Object.assign({}, RUN_META, { pm: 'jules' }), 'finished', SAVE_AT)); eq(row.move, 10); const d = pmGame('dana'); PMS.tick(d, 500); eq(d.pm.streak.run, undefined, 'only for Jules');
  });
  test('pm Mina: nothing for three Jobs, then more for each one of the same workday; the next day starts again; a save in the middle keeps the day', function () {
    TIERS.forEach(function (t) { const s = pmGame('mina', null, { tier: t }), k = PB.mina.tiers[t]; eq([1, 2, 3, 4, 5].map(function () { return PMS.cleared(s, '1:0').pct; }).join(), [0, 0, 0, k, 2 * k].join()); const r = again(s); eq(PMS.clearedToday(r, '1:0').next, 3 * k, 'after a reload'); eq(PMS.cleared(r, '1:1').pct, 0, 'Tuesday'); });
    eq(PMS.cleared(drop(pmGame('mina')), '1:0'), null); eq(PMS.cleared(pmGame('dana'), '1:0'), null);
    const clear = function (pm) { const s = pmGame(pm); let sum = 0; for (let i = 0; i < 5; i++) { const j = site(s, 'activation', 1, .0001)[0]; const p = j.passings; for (let k = 0; k < 4; k++) E.advance(s, 20); eq(j.stage, 'cleared'); sum += p; } return s; };
    const m = clear('mina').jobs.filter(function (j) { return j.stage === 'cleared'; }); eq(m.filter(function (j) { return j.jackpot; }).length, 2, 'the fourth and the fifth');
  });
  // Vic's issue, won by a certain roll.
  function wonRisky(pm, seed) { const s = pmGame(pm, null, { seed: seed }); firstIssue(s); const k = s.issue.options.findIndex(function (o) { return o.kind === 'risky'; }); s.issue.options[k].chance = 1; const r = E.resolveIssue(s, k, 0); return { s: s, r: r }; }
  test('pm Vic: a Risky win waits for the coin; keeping it is the plain win; heads pays the tier\'s times and finishes the Job, tails pays nothing and stays won', function () {
    let heads = 0, tails = 0;
    for (let seed = 1; seed <= 12; seed++) { const g = wonRisky('vic', seed), s = g.s, o = E.coinOffer(s); if (g.r.outcome.kind === 'covered') continue; /* a perk took the whole issue: no roll, no coin */ eq(g.r.coin, true); assert(o && o.times === PB.vic.tiers.C && o.heads === o.bonus * o.times); const before = JSON.stringify(Object.assign({}, s.rng, { coin: 0 }));
      const twin = again(s); eq(JSON.stringify(E.coinOffer(twin)), JSON.stringify(o), 'the offer is in the save'); E.flipCoin(s, 0); E.flipCoin(twin, 0); const c = s.lastIssueResult.outcome.coin; eq(JSON.stringify(twin.lastIssueResult.outcome.coin), JSON.stringify(c), 'a reload gives the same side'); eq(JSON.stringify(Object.assign({}, s.rng, { coin: 0 })), before, 'no other stream moves');
      eq(s.lastIssueResult.outcome.success, true); eq(E.flipCoin(s, 0).ok, false, 'never twice'); if (c.heads) { heads++; eq(c.bonus, o.heads); if (o.jobId) assert(s.jobs.find(function (j) { return j.id === o.jobId; }).stage !== o.stage, 'the Job moved on'); eq(s.pm.run, 1); } else { tails++; eq(c.bonus, 0); eq(s.pm.run, 0); } }
    assert(heads > 1 && tails > 1, heads + ' heads, ' + tails + ' tails'); const k = wonRisky('vic', 3).s; E.acceptResult(k, 0); eq(k.issue, null); eq(k.lastIssueResult.outcome.coin, undefined); eq(!!wonRisky(null, 3).r.pending, false, 'without him there is no coin');
  });
  test('pm Vic: the coin is honest: 50 of 100 over 20,000 flips of its stream', function () {
    const s = pmGame('vic'); let n = 0; for (let i = 0; i < 20000; i++) { const g = { issue: { options: [{ kind: 'risky', success: { effects: [] } }], stage: 'ce', jobId: 'none', pending: { choice: 0, coin: true, outcome: { kind: 'risky', success: true, consequences: [] } } } }; s.issue = g.issue; s.issueLog = []; E.flipCoin(s, 0); if (s.lastIssueResult.outcome.coin.heads) n++; s.phase = 'running'; } assert(Math.abs(n / 20000 - .5) < .012, n + ' heads');
  });
  test('pm Gordon: interest on the unspent bank at each tier, never more than the most; abilities cost a fifth less, other unlocks do not', function () {
    TIERS.forEach(function (t) { const s = pmGame('gordon', null, { tier: t }); eq(PMS.interest(s, 1000).amount, 10 * PB.gordon.tiers[t]); eq(PMS.interest(s, 1e6).amount, PB.gordon.most); eq(PMS.interest(s, 0).amount, 0); eq(PMS.interest(drop(s), 1000), null); });
    const g = pmGame('gordon'), n = pmGame(null), T = PM.tree; T.nodes().forEach(function (x) { const a = T.price(g, x.id, 0), b = T.price(n, x.id, 0); eq(a, x.effect.type === 'ability' ? Math.round(b * .8) : b, x.id); });
    const s = drop(g); T.nodes().filter(function (x) { return x.effect.type === 'ability'; }).forEach(function (x) { assert(T.price(s, x.id, 0) < T.price(n, x.id, 0), 'the favorite stays without the card'); });
  });
  test('pm Peg: a second opening pick in Year 1 only; then one kept perk at its tier and the opening pick; saves in the middle go on', function () {
    let s = E.newRun(clone(PM.config), { seed: 5, pm: 'peg' }); E.pickOpening(s, 0); eq(s.phase, 'opening'); s = again(s); eq(s.phase, 'opening'); E.pickOpening(s, 0); eq(s.phase, 'ready'); eq(s.equipped.length, 3);
    s.equipped[1].rarity = 'A'; const kept = s.equipped[1].familyId; Object.assign(s, { week: E.totalWeeks(s), phase: 'recap', runComplete: true }); s.runTotals.rawPassings = 1e6; eq(E.startNextYear(s).ok, true); eq(s.phase, 'opening'); eq(s.opening.keep.length, 2); assert(!s.opening.keep.some(function (c) { return PMS.card(c.familyId); }), 'never her signature card');
    s = again(s); eq(s.opening.keep.length, 2, 'the choice is in the save'); eq(E.keepPerk(s, 'pm-peg').ok, false); eq(E.keepPerk(s, kept).ok, true); eq(s.equipped[1].rarity, 'A'); assert(s.opening.offered.every(function (c) { return c.familyId !== kept; }), 'the opening pick offers others'); E.pickOpening(s, 0); eq(s.phase, 'ready', 'one opening pick from Year 2 on'); eq(s.equipped.length, 3); eq(s.pm.keep.f, kept);
  });
  test('pm Peg: free rerolls each month by tier, none carried over, and the count is in the save', function () {
    TIERS.forEach(function (t) { const s = pmGame('peg', null, { tier: t }), n = PB.peg.tiers[t]; eq(PMS.rerolls(s, '1:0'), n); PMS.reroll(s, '1:0'); eq(PMS.rerolls(again(s), '1:0'), n - 1); eq(PMS.rerolls(s, '1:1'), n, 'the next month'); eq(PMS.rerolls(drop(s), '1:1'), 0); });
    const draft = function (n) { const s = pmGame('peg', null, { tier: 'S', seed: n }); for (let i = 0; i < 40000 && s.phase !== 'draft'; i++) { if (s.phase === 'friday') E.endWeek(s); else if (s.phase === 'running' && !s.issue) E.advance(s, 1000); else if (s.issue) E.resolveIssue(s, 0, 0); else if (s.phase === 'opening') E.pickOpening(s, 0); else if (s.phase === 'ready') E.startWeek(s, 0); else break; } return s; };
    const up = function (s) { return s.draft.offered.filter(function (c) { return c.up; }).length; }, s = draft(3); eq(s.phase, 'draft'); s.draft.free = 0;
    eq(E.rerollDraft(s).free, true); assert(up(s) > 0, 'the first comes a tier higher'); assert(s.draft.offered.every(function (c) { return c.rarity !== null; }), 'an S card stays S'); eq(E.rerollDraft(s).free, true); eq(up(s), 0, 'the second is a plain one');
  });
  test('pm favorites: with its PM each ability has its own number, card or no card; the others keep theirs', function () {
    const n = pmGame(null), AB = E.abilities, want = { hank: ['spare-crew', 'days'], priya: ['forecast', 'days'], rosalind: ['pre-submittal-meeting', 'pay'], mina: ['re-splice', 'pct'], vic: ['second-look', 'every'], peg: ['rollback', 'every'] };
    Object.keys(want).forEach(function (id) { const s = drop(pmGame(id)); AB.LIST.forEach(function (a) { ['days', 'pay', 'pct', 'every'].forEach(function (k) { eq(PMS.ability(s, a.id, k, 7) !== undefined, a.id === want[id][0] && k === want[id][1], id + ' ' + a.id + ' ' + k); }); }); assert(AB.favorite(id).length > 10); });
  });
  test('pm marks on the tech tree: a cloud and a face for every favorite, on both maps, none over a name, another mark or the edge', function () {
    const T = PM.tree, all = function (st) { return T.nodes(st).filter(function (x) { return x.effect.type === 'ability'; }).map(function (x) { return x.id; }); };
    T.STAGES.forEach(function (st) { ['wide', 'phone'].forEach(function (kind) { const L = T.layout(st, kind); [all(st)].concat(all(st).map(function (x) { return [x]; })).forEach(function (ids) { const m = T.favoriteMarks(st, kind, ids); ids.forEach(function (id) { const f = m[id].face; assert(m[id].cloud && f, id); Object.keys(L.nodes).forEach(function (o) { const b = L.nodes[o].label.box, d = Math.hypot(Math.max(b[0] - f.x, 0, f.x - b[2]), Math.max(b[1] - f.y, 0, f.y - b[3])); assert(d >= f.r, kind + ' ' + id + ' over ' + o); }); ids.forEach(function (o) { if (o !== id) assert(Math.hypot(f.x - m[o].face.x, f.y - m[o].face.y) > 2 * f.r, id + ' and ' + o); }); assert(f.x - f.r >= L.vb[0] && f.x + f.r <= L.vb[0] + L.vb[2] && f.y - f.r >= L.vb[1] && f.y + f.r <= L.vb[1] + L.vb[3], id + ' in the map'); assert(m[id].line.length <= 3, 'one bend at most'); }); }); }); });
  });
  test('pm: the counters read nothing, and break nothing, once the signature card is replaced', function () {
    PMS.IDS.forEach(function (id) { const s = drop(pmGame(id)); eq(E.signatureCounter(s, id), null, id); eq(PMS.invalid(s), null); again(s); });
    PMS.IDS.forEach(function (id) { again(pmGame(id)); });
  });
  test('portraits: all ten PMs, the robots and the dice, each with its four poses, hidden from screen readers', function () {
    const A = PM.pmart; eq(PMS.LIST.every(function (p) { return A.ART[p.id]; }), true); eq(A.MOODS.join(), 'calm,win,lose,go');
    PMS.LIST.forEach(function (p) { A.MOODS.forEach(function (m) { const h = A.portrait(p.id, m); assert(h.indexOf('data-mood="' + m + '"') > 0 && h.indexOf('pma-' + m) > 0 && h.indexOf('aria-hidden="true"') > 0, p.id + ' ' + m); }); assert(!/class="(?!pma|pmw|pmart|bot)/.test(A.portrait(p.id, 'calm')), p.id + ': no class of the game\'s'); });
    assert(/pmw-locked/.test(A.portrait('peg', 'calm', true)));
  });

  return { run: run };
});
