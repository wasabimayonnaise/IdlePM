// Idle PM - simulation engine. Pure state + functions, no DOM. Wall-clock time is always passed in.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const scoring = isNode ? require('./scoring.js') : root.IdlePM.scoring;
  const stats = isNode ? require('./stats.js') : root.IdlePM.stats;
  const api = factory(scoring, stats);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.engine = api; }
})(typeof self !== 'undefined' ? self : this, function (scoring, stats) {
  'use strict';

  const DAYS = 5;
  const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const KICKOFF_DAYS = 2;
  const EPS = 1e-9;
  const WORK_TOL = 1e-7;
  const RARITIES = ['C', 'B', 'A', 'S'];
  const RARITY_NAMES = { C: 'Common', B: 'Uncommon', A: 'Rare', S: 'Superior' };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function deepFreeze(o) {
    Object.values(o).forEach(function (v) { if (v && typeof v === 'object') deepFreeze(v); });
    return Object.freeze(o);
  }
  function round2(n) { return Math.round(n * 100) / 100; }

  // ---------- seeded random streams (mulberry32, state kept as integers) ----------
  function rand(state, stream) {
    let t = (state.rng[stream] = (state.rng[stream] + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randInt(state, stream, range) { return range[0] + Math.floor(rand(state, stream) * (range[1] - range[0] + 1)); }
  function randDays(state, stream, range, scale) {
    return Math.max(0.05, Math.round((range[0] + rand(state, stream) * (range[1] - range[0])) * (scale || 1) * 20) / 20);
  }
  function pick(state, stream, list) { return list[Math.floor(rand(state, stream) * list.length)]; }

  // ---------- lookups ----------
  function stageIndex(state, id) { return state.config.stages.findIndex(function (s) { return s.id === id; }); }
  function stageById(state, id) { return state.config.stages[stageIndex(state, id)]; }
  function jobById(state, id) { return state.jobs.find(function (j) { return j.id === id; }); }
  function family(state, id) { return state.config.cardFamilies.find(function (f) { return f.id === id; }); }
  function weekMs(state) { return state.config.weekSeconds * 1000; }
  function dayMs(state) { return weekMs(state) / DAYS; }
  function absNow(state) { return (state.week - 1) * weekMs(state) + state.simMs; }

  function nextStageId(state, job, id) {
    const stages = state.config.stages;
    for (let i = stageIndex(state, id) + 1; i < stages.length; i++) {
      if (stages[i].skippable && job.permitRequired === false) continue;
      return stages[i].id;
    }
    return null;
  }

  // ---------- cards ----------
  function cardValue(state, card) {
    const f = family(state, card.familyId);
    return f.category === 'stage' ? f.tiers[card.rarity] : null;
  }
  function describeCard(state, card) {
    const f = family(state, card.familyId);
    const stageName = f.stage ? stageById(state, f.stage).name : 'Fiscal Close';
    const fill = function (s) { return s.replace(/\{v\}/g, cardValue(state, card)).replace(/\{stage\}/g, stageName); };
    return {
      familyId: f.id, name: f.name, category: f.category, stage: stageName,
      rarity: card.rarity, rarityName: card.rarity ? RARITY_NAMES[card.rarity] : 'Scoring',
      effect: fill(f.text), trigger: fill(f.trigger),
      duration: f.duration === 'permanent' ? 'Permanent perk' : 'Next week only'
    };
  }
  function activeCards(state) { return state.equipped.concat(state.activeWeekCards); }

  // Sum of one mechanic's values for a stage across cards in effect (each family is unique, so no double-dipping).
  function perk(state, mechanic, stageId) {
    return activeCards(state).reduce(function (sum, card) {
      const f = family(state, card.familyId);
      return f.category === 'stage' && f.mechanic === mechanic && f.stage === stageId ? sum + f.tiers[card.rarity] : sum;
    }, 0);
  }
  function fiscalCards(state) {
    return activeCards(state).map(function (c) { return family(state, c.familyId); })
      .filter(function (f) { return f.category === 'fiscal'; })
      .map(function (f) { return { id: f.id, name: f.name, effects: f.effects }; });
  }

  function stageSlots(state, stageId) {
    let slots = stageById(state, stageId).slots + perk(state, 'slots', stageId);
    const now = absNow(state);
    state.tempMods.forEach(function (m) { if (m.stage === stageId && m.untilAbs > now + EPS) slots += m.add; });
    return Math.max(0, Math.floor(slots));
  }

  // Speed bonuses are additive percentages on the stage's base speed.
  function speedBonus(state, job, stageId) {
    let pct = perk(state, 'speed', stageId);
    if (job.housings === 1) pct += perk(state, 'smallLane', stageId);
    if (job.aged[stageId]) pct += perk(state, 'queueAging', stageId);
    if (state.simMs < KICKOFF_DAYS * dayMs(state) - EPS) pct += perk(state, 'kickoff', stageId);
    return pct;
  }
  function rate(state, job, stageId) {
    return stageById(state, stageId).speed * (1 + speedBonus(state, job, stageId) / 100) * DAYS / weekMs(state);
  }

  function weighted(state, stream, list, weight) {
    let r = rand(state, stream) * list.reduce((sum, item) => sum + weight(item), 0);
    for (const item of list) { r -= weight(item); if (r < 0) return item; }
    return list[list.length - 1];
  }
  function scopedDefinition(state, old, limits, stream) {
    const cfg = state.config.scopedJobs;
    if (!cfg || !cfg.enabled) return old;
    const g = state.config.jobGen, scale = limits.workScale || 1;
    const weights = cfg.housingWeights;
    const counts = weights.map((_, i) => i + 1);
    const housings = weighted(state, stream, counts, n => weights[n - 1]);
    const band = weighted(state, stream, cfg.passingBands, x => x.weight);
    const details = Array.from({length: housings}, () => ({scope: null,
      passings: Math.min(cfg.maxPassings, randInt(state, stream, band.passings))}));
    const w = g.workDays;
    return Object.assign({}, old, {housings, housingDetails: details, scoped: true,
      designSeed: Math.floor(rand(state, stream) * 4294967296),
      permitSeed: Math.floor(rand(state, stream) * 4294967296), workScale: scale,
      passings: details.reduce((n, h) => n + h.passings, 0), permitRequired: null,
      work: {ce: old.work.ce, design: old.work.design, permit: old.work.permit,
        construction: Array(housings).fill(null),
        activation: details.map(() => randDays(state, stream, w.activation, scale))}});
  }
  function revealDesign(state, job) {
    if (!job.scoped || job.scopeRevealed) return;
    const d = state.config.scopedJobs.design;
    const roll = {rng: {local: job.designSeed}};
    const avg = job.passings / job.housings;
    const heavy = job.housings >= d.heavyMinHousings &&
      (avg >= d.heavyMinAverage || job.passings >= d.heavyMinTotal);
    let peak = 0;
    job.housingDetails.forEach((h, i) => {
      if (h.passings > job.housingDetails[peak].passings) peak = i;
      const p = h.passings;
      const fiberOdds = p >= 480 ? 0.95 : p >= 230 ? 0.75 : p >= 155 ? 0.40 : p >= 100 ? 0.10 : 0.015;
      const coaxOdds = p >= 480 ? 0.90 : p >= 230 ? 0.72 : p >= 155 ? 0.52 : p >= 100 ? 0.30 : p >= 70 ? 0.12 : 0.04;
      const fiber = rand(roll,'local') < fiberOdds;
      const coax = rand(roll,'local') < coaxOdds;
      const pedestal = rand(roll,'local') < (fiber || coax ? 0.29 : 0.025);
      h.scope = [fiber && d.fiber, coax && d.coax, pedestal && d.pedestal].filter(Boolean);
    });
    if (heavy && !job.housingDetails.some(h => h.scope.includes(d.fiber))) job.housingDetails[peak].scope.unshift(d.fiber);
    const counts = label => job.housingDetails.filter(h => h.scope.includes(label)).length;
    const fibers = counts(d.fiber), coaxes = counts(d.coax), peds = counts(d.pedestal);
    job.complexity = fibers ? (coaxes ? 'Fiber + coax build' : 'Fiber build') : coaxes ? 'Coax build' : peds ? 'Pedestal work' : 'Light field work';
    job.exposure = 1 + 0.5 * fibers + 0.23 * coaxes + 0.15 * peds;
    job.work.construction = job.housingDetails.map(h => randDays(roll, 'local', state.config.jobGen.workDays.construction,
      job.workScale * (0.64 + 1.18 * h.scope.includes(d.fiber) + 0.56 * h.scope.includes(d.coax) + 0.40 * h.scope.includes(d.pedestal))));
    job.scopeRevealed = true;
  }
  function reviewPermits(state, job) {
    if (!job.scoped || job.permitRequired !== null) return;
    const cfg = state.config.scopedJobs, d = cfg.design, r = cfg.permitReview;
    const roll = {rng: {local: job.permitSeed}};
    const scope = job.housingDetails.flatMap(h => h.scope);
    const fiber = scope.includes(d.fiber), coax = scope.includes(d.coax), pedestal = scope.includes(d.pedestal);
    const odds = Math.min(r.maxChance, (fiber ? r.fiberChance : coax ? r.coaxChance : pedestal ? r.pedestalChance : r.lightChance) +
      (job.housings - 1) * r.extraHousingChance);
    const permits = [];
    if (rand(roll,'local') < odds) {
      permits.push(fiber ? (rand(roll, 'local') < 0.55 ? 'Bore' : 'Overlash') : coax || pedestal ? 'Right-of-way' : 'Access');
      if (rand(roll, 'local') < (fiber ? 0.65 : coax || pedestal ? 0.43 : 0.22)) permits.push('Traffic control');
      if (fiber && job.housings >= 3 && rand(roll, 'local') < 0.38) permits.push(permits[0] === 'Bore' ? 'Overlash' : 'Bore');
    }
    job.permits = permits;
    job.permitRequired = permits.length > 0;
    job.work.permit = job.permitRequired ? round2(job.work.permit * (1 + 0.28 * (permits.length - 1))) : 0;
    job.exposure += 0.2 * permits.length;
  }
  // ---------- legacy generation (also preserves the arrival stream) ----------
  function genJob(state, limits, baseStream = 'arrivals', scopeStream = 'scope') {
    const g = state.config.jobGen;
    const housings = randInt(state, baseStream, limits.housings || g.housings);
    const permitRequired = rand(state, baseStream) < (limits.permitChance !== undefined ? limits.permitChance : g.permitChance);
    const scale = limits.workScale || 1;
    const w = g.workDays;
    const def = {
      hub: pick(state, baseStream, g.hubs),
      name: pick(state, baseStream, g.streets) + ' ' + pick(state, baseStream, g.suffixes),
      housings: housings,
      passings: 0,
      permitRequired: permitRequired,
      work: { ce: randDays(state, baseStream, w.ce, scale), design: randDays(state, baseStream, w.design, scale),
        permit: randDays(state, baseStream, w.permit, scale), construction: [], activation: [] }
    };
    for (let h = 0; h < housings; h++) {
      def.passings += randInt(state, baseStream, g.passingsPerHousing);
      def.work.construction.push(randDays(state, baseStream, w.construction, scale));
      def.work.activation.push(randDays(state, baseStream, w.activation, scale));
    }
    const permitWork = def.work.permit;
    if (!permitRequired) def.work.permit = 0;
    const scoped = scopedDefinition(state, Object.assign({}, def, {work: Object.assign({},def.work,{permit:permitWork})}), limits, scopeStream);
    return state.config.scopedJobs && state.config.scopedJobs.enabled ? scoped : def;
  }

  function newJobId(state) { return 'Job-' + (state.nextId++); }

  function materializeJob(state, def) {
    const housings = Math.max(1, def.housings || 1);
    const work = clone(def.work);
    ['construction', 'activation'].forEach(function (k) {
      if (!Array.isArray(work[k])) work[k] = new Array(housings).fill(work[k]);
    });
    const job = {
      id: def.id || newJobId(state), name: def.name || 'Fictional Job', hub: def.hub, passings: def.passings, basePassings: def.passings,
      housings: housings, permitRequired: def.scoped ? null : def.permitRequired !== false, work: work, extra: {},
      scoped: !!def.scoped, scopeRevealed: !def.scoped, permits: null,
      designSeed: def.designSeed, permitSeed: def.permitSeed, workScale: def.workScale,
      housingDetails: def.housingDetails ? clone(def.housingDetails) : null, complexity: def.complexity || null, exposure: def.exposure || 1, reserveIntake: !!def.reserveIntake,
      stage: null, seq: 0, enteredAbs: 0, cur: null, h: null, started: {}, aged: {}, signOffs: [], notes: [],
      arrivedWeek: state.week, arrivedAbs: absNow(state), clearedWeek: null, clearedAtMs: null, settledWeek: null
    };
    state.jobs.push(job);
    enterStage(state, job, state.config.stages[0].id);
    return job;
  }

  function buildSchedule(state) {
    const cfg = state.config;
    const a = cfg.arrivals;
    const schedule = {};
    for (let w = 1; w <= totalWeeks(state); w++) {
      const batches = [];
      const count = randInt(state, 'arrivals', a.batchesPerWeek);
      for (let b = 0; b < count; b++) {
        batches.push({ atMs: Math.round(rand(state, 'arrivals') * a.windowEnd * weekMs(state)), size: randInt(state, 'arrivals', a.batchSize) });
      }
      let total = batches.reduce(function (s, b) { return s + b.size; }, 0);
      if (total < a.minJobsPerWeek) {
        if (!batches.length) batches.push({ atMs: Math.round(rand(state, 'arrivals') * a.windowEnd * weekMs(state)), size: 0 });
        batches[batches.length - 1].size += a.minJobsPerWeek - total;
      }
      batches.sort(function (x, y) { return x.atMs - y.atMs; });
      schedule[w] = batches.map(function (b) {
        const defs = [];
        for (let i = 0; i < b.size; i++) { const d = genJob(state, {}); d.id = newJobId(state); defs.push(d); }
        return { atMs: b.atMs, jobs: defs };
      });
    }
    return schedule;
  }

  // ---------- setup ----------
  function createGame(config, opts) {
    opts = opts || {};
    const cfg = clone(config);
    if (opts.weekSeconds) cfg.weekSeconds = opts.weekSeconds;
    const seeds = Object.assign({}, cfg.seeds);
    if (opts.seed !== undefined) {
      seeds.arrivals = opts.seed; seeds.issues = opts.seed * 31 + 7; seeds.draft = opts.seed * 131 + 17; seeds.opening = opts.seed * 733 + 29;
      seeds.risk = opts.seed * 977 + 41; seeds.reroll = opts.seed * 389 + 53;
    }
    seeds.scope = ((seeds.arrivals ^ 0x7d315a0b) >>> 0);
    Object.assign(seeds, opts.seeds || {});
    const state = {
      config: cfg,
      seeds: seeds,
      rng: { arrivals: seeds.arrivals >>> 0, issues: seeds.issues >>> 0, draft: seeds.draft >>> 0, opening: seeds.opening >>> 0,
        risk: seeds.risk >>> 0, reroll: seeds.reroll >>> 0, scope: seeds.scope >>> 0,
        reserve: (seeds.scope ^ 0x5c39a221) >>> 0, reserveBase: (seeds.scope ^ 0x1234bd80) >>> 0 },
      tokens: cfg.rerolls.startTokens,
      lastIssueResult: null,
      week: 1, // run-wide week number; month and week-of-month are derived
      phase: 'ready', // [opening ->] ready -> running -> friday -> draft | recap (month close) -> draft -> ready
      paused: false,
      issue: null,
      simMs: 0,
      lastRealMs: null,
      timeSpeed: 1,
      jobs: [],
      nextId: cfg.jobGen.idStart,
      seq: 0,
      schedule: null,
      arrivalCursor: 0,
      reserveCount: 0, reserveCheckMs: Infinity,
      issuePlan: null,
      issueLog: [],
      tempMods: [],
      lastHub: {},
      equipped: [],
      activeWeekCards: [],
      nextWeekCards: [],
      settlements: [],
      totals: { rawPassings: 0, bonusPassings: 0 }, // current month only (bonus includes the month-end payout)
      runTotals: { rawPassings: 0, bonusPassings: 0 }, // current year
      bonusBank: 0, // bonus passings banked; carries over to the next year, never counts towards a goal
      year: 1,
      pastYears: [], // [{ year, goal, raw, bonus, monthsMet }] for the years already played in this Project
      yearStartTokens: cfg.rerolls.startTokens,
      monthResults: [],
      runComplete: false,
      openingDealt: false,
      opening: null,
      draft: null,
      recap: null,
      stats: stats.create(cfg) // counters only; see stats.js. Never read by the rules.
    };
    const starterDefs = cfg.starter.jobs ? cfg.starter.jobs.map(clone)
      : Array.from({ length: cfg.starter.count }, function () { return genJob(state, cfg.starter); });
    starterDefs.forEach(function (d) { materializeJob(state, d); });
    state.schedule = buildSchedule(state);
    fillSlots(state);
    return state;
  }

  // ---------- stage entry, queues, slots ----------
  function enterStage(state, job, stageId, opts) {
    opts = opts || {};
    const st = stageById(state, stageId);
    const extra = job.extra[stageId] || 0;
    job.extra[stageId] = 0;
    job.stage = stageId;
    job.enteredAbs = absNow(state);
    if (opts.front) {
      const q = stageJobs(state, stageId).filter(function (j) { return j !== job; });
      job.seq = (q.length ? Math.min.apply(null, q.map(function (j) { return j.seq; })) : state.seq) - 1;
    } else job.seq = ++state.seq;
    if (st.level === 'job') {
      job.cur = { work: (opts.work !== undefined ? opts.work : job.work[stageId]) + extra, progress: 0, active: false };
      job.h = null;
    } else {
      job.cur = null;
      job.h = job.work[stageId].map(function (w) { return { work: w + extra, progress: 0, active: false, done: false }; });
    }
  }

  function stageJobs(state, stageId) {
    return state.jobs.filter(function (j) { return j.stage === stageId; }).sort(function (a, b) { return a.seq - b.seq || (a.id < b.id ? -1 : 1); });
  }
  function activeCount(job) {
    if (job.cur) return job.cur.active ? 1 : 0;
    return job.h ? job.h.filter(function (h) { return h.active; }).length : 0;
  }
  function queuedCount(job) {
    if (job.cur) return job.cur.active ? 0 : 1;
    return job.h ? job.h.filter(function (h) { return !h.active && !h.done; }).length : 0;
  }
  function queueOrder(state, stageId) { return stageJobs(state, stageId).filter(function (j) { return queuedCount(j) > 0; }); }

  function onFirstStart(state, job, stageId) {
    if (job.started[stageId]) return;
    job.started[stageId] = true;
    const streak = perk(state, 'hubStreak', stageId);
    if (streak && state.lastHub[stageId] === job.hub) {
      const f = 1 - streak / 100;
      if (job.cur) job.cur.work *= f;
      else job.h.forEach(function (h) { if (!h.done) h.work *= f; });
      job.notes.push(stageById(state, stageId).name + ': same-hub streak -' + streak + '% work');
    }
    state.lastHub[stageId] = job.hub;
    if (absNow(state) - job.enteredAbs >= dayMs(state) - EPS) job.aged[stageId] = true;
  }

  function fillSlots(state) {
    state.config.stages.forEach(function (st) {
      let free = stageSlots(state, st.id) - stageJobs(state, st.id).reduce(function (s, j) { return s + activeCount(j); }, 0);
      queueOrder(state, st.id).forEach(function (job) {
        if (free <= 0) return;
        if (job.cur) { job.cur.active = true; free--; onFirstStart(state, job, st.id); return; }
        job.h.forEach(function (h) {
          if (free > 0 && !h.active && !h.done) { h.active = true; free--; onFirstStart(state, job, st.id); }
        });
      });
    });
  }

  function completeStage(state, job) {
    const stageId = job.stage;
    // Sign-off cards: bonus passings, recorded now and paid when the whole Job clears. At most once per Job per milestone:
    // a Job sent back (e.g. Permitting rework into Design) does not earn it again.
    const mc = perk(state, 'milestoneCredit', stageId);
    const paid = job.signOffs.some(function (m) { return m.stage === stageId; });
    if (mc && job.housings >= 2 && !paid) {
      job.signOffs.push({ label: family(state, stageId + '-milestoneCredit').name, bonus: mc, stage: stageId });
    }
    if (stageId === 'design') {
      revealDesign(state, job);
      // Review at the Permitting gate, before deciding whether there is work to queue.
      reviewPermits(state, job);
    }
    const next = nextStageId(state, job, stageId);
    if (next === null) {
      job.stage = 'cleared'; job.cur = null;
      job.clearedWeek = state.week;
      // Rounded so float drift between tick sizes can't reorder the scoring tie-breaker.
      job.clearedAtMs = Math.round(state.simMs * 1000) / 1000;
      return;
    }
    enterStage(state, job, next);
  }

  function activeUnits(state) {
    const units = [];
    state.jobs.forEach(function (job) {
      if (job.cur && job.cur.active) units.push({ job: job, unit: job.cur, rate: rate(state, job, job.stage) });
      else if (job.h) job.h.forEach(function (h) { if (h.active) units.push({ job: job, unit: h, rate: rate(state, job, job.stage) }); });
    });
    return units;
  }

  function completeUnits(state, units) {
    units.filter(function (u) { return u.unit.active && u.unit.progress >= u.unit.work - WORK_TOL; })
      .sort(function (a, b) { return stageIndex(state, b.job.stage) - stageIndex(state, a.job.stage) || a.job.seq - b.job.seq; })
      .forEach(function (u) {
        const job = u.job;
        u.unit.active = false;
        u.unit.progress = u.unit.work;
        if (job.cur) { completeStage(state, job); return; }
        u.unit.done = true;
        // Construction gate: the Job moves on only when every housing is done.
        if (job.h.every(function (h) { return h.done; })) completeStage(state, job);
      });
  }

  function processArrivals(state) {
    const batches = state.schedule[state.week] || [];
    while (state.arrivalCursor < batches.length && batches[state.arrivalCursor].atMs <= state.simMs + EPS) {
      batches[state.arrivalCursor].jobs.forEach(function (d) { materializeJob(state, d); });
      state.arrivalCursor++;
    }
  }

  function checkReserve(state) {
    const c = state.config.intakeReserve;
    if (!c || !c.enabled || state.simMs < state.reserveCheckMs - EPS) return;
    const next = state.reserveCheckMs + Math.max(0.01,c.intervalDays) * dayMs(state);
    state.reserveCheckMs = next < weekMs(state) - EPS ? next : Infinity;
    if (state.reserveCount >= c.maxJobsPerWeek || queueOrder(state, 'ce').length >= c.minWaiting) return;
    const queued = stageJobs(state, 'construction').reduce((n,j) => n + queuedCount(j),0);
    if (queued >= c.maxConstructionQueuedHousings) return;
    if ((state.schedule[state.week] || []).slice(state.arrivalCursor, state.arrivalCursor + 1).some(b => b.atMs <= next)) return;
    const def = genJob(state, {}, 'reserveBase', 'reserve');
    def.reserveIntake = true;
    materializeJob(state, def);
    state.reserveCount++;
  }

  // ---------- issues ----------
  function optionAvailable(state, job, opt) {
    const r = opt.requires;
    if (!r) return true;
    if (r.minSlots && stageSlots(state, r.stage) < r.minSlots) return false;
    if (r.otherActive && !otherActiveJob(state, job)) return false;
    return true;
  }
  function otherActiveJob(state, job) {
    return stageJobs(state, job.stage).find(function (j) { return j !== job && activeCount(j) > 0; }) || null;
  }

  function describeEffect(state, issue, eff) {
    const stageName = function (id) { return stageById(state, id).name; };
    switch (eff.type) {
      case 'addWork': {
        const days = round2(eff.days * (1 - perk(state, 'reworkShield', issue.stage) / 100));
        const who = eff.scope === 'allHousings' ? ' on every unfinished housing' : eff.scope === 'housing' ? ' on housing ' + (issue.housing + 1) : '';
        return '+' + days + ' day(s) of ' + stageName(issue.stage) + ' work' + who + '.';
      }
      case 'addLaterWork': return '+' + round2(eff.days * (1 - perk(state, 'reworkShield', eff.stage) / 100)) + ' day(s) of ' + stageName(eff.stage) + ' work later' +
        (stageById(state, eff.stage).level === 'housing' ? ' (per housing)' : '') + '.';
      case 'tempSlots': return (eff.add > 0 ? '+' : '') + eff.add + ' ' + stageName(eff.stage) + ' slot for ' + eff.days + ' day(s). Active work is not interrupted.';
      case 'passingsPct': {
        const job = jobById(state, issue.jobId);
        return 'Passings ' + job.passings + ' -> ' + passingChange(state, job, eff.pct).total + ' (' + eff.pct + '%).';
      }
      case 'reworkTo': return 'Leaves Permitting, re-enters ' + stageName(eff.stage) + ' at the front of the queue for ' + eff.days +
        ' day(s) of rework, then Permitting restarts at ' + Math.round(eff.permitFactor * 100) + '% of its original work.';
      case 'divert': return 'No delay here; ' + issue.divertJobId + ' takes +' + eff.days + ' day(s) on its active housing.';
      default: return '';
    }
  }

  function buildIssue(state, tpl, job) {
    const activeIdx = job.h ? job.h.findIndex(function (h) { return h.active; }) : null;
    const issue = { id: 'ISS-W' + state.week + '-' + (state.issueLog.length + 1), templateId: tpl.id, jobId: job.id, stage: tpl.stage,
      week: state.week, atMs: state.simMs, title: tpl.title, text: tpl.text, housing: activeIdx, divertJobId: null, options: [] };
    const other = otherActiveJob(state, job);
    if (other) issue.divertJobId = other.id;
    const describe = function (effects) {
      return effects.length ? effects.map(function (e) { return describeEffect(state, issue, e); }) : ['No delay.'];
    };
    issue.options = tpl.options.map(function (opt) {
      const use = optionAvailable(state, job, opt) ? opt : opt.fallback;
      const o = { kind: opt.kind, label: use.label, substituted: use !== opt };
      if (opt.kind === 'risky') {
        o.chance = use.chance;
        ['success', 'failure'].forEach(function (k) {
          o[k] = { label: use[k].label, effects: clone(use[k].effects), consequences: describe(use[k].effects) };
        });
        const pct = Math.round(use.chance * 100);
        o.consequences = [pct + '% ' + o.success.label + ': ' + o.success.consequences.join(' '),
          (100 - pct) + '% ' + o.failure.label + ': ' + o.failure.consequences.join(' ')];
      } else {
        o.effects = clone(use.effects);
        o.consequences = describe(use.effects);
      }
      return o;
    });
    return issue;
  }

  function checkIssue(state) {
    const plan = state.issuePlan;
    if (!plan || state.issue || state.simMs < plan.atMs - EPS) return false;
    const candidates = [];
    state.config.issues.templates.forEach(function (tpl) {
      stageJobs(state, tpl.stage).forEach(function (job) { if (activeCount(job) > 0) candidates.push({ tpl: tpl, job: job }); });
    });
    if (!candidates.length) {
      const next = state.simMs + state.config.issues.retryDays * dayMs(state);
      state.issuePlan = next <= state.config.issues.lastRetry * weekMs(state) ? { atMs: next } : null;
      return false;
    }
    const c = weighted(state, 'issues', candidates, x => x.job.exposure);
    state.issue = buildIssue(state, c.tpl, c.job);
    state.issuePlan = null;
    return true;
  }

  function passingChange(state, job, pct) {
    const factor = 1 + pct / 100;
    if (!job.housingDetails) return {total: Math.max(1, Math.round(job.passings * factor))};
    const each = job.housingDetails.map(h => Math.min(state.config.scopedJobs.maxPassings, Math.max(1, Math.round(h.passings * factor))));
    return {each, total: each.reduce((a,b) => a+b, 0)};
  }
  function applyEffect(state, issue, eff) {
    const job = jobById(state, issue.jobId);
    const shield = function (stageId) { return 1 - perk(state, 'reworkShield', stageId) / 100; };
    switch (eff.type) {
      case 'addWork': {
        const d = eff.days * shield(issue.stage);
        if (job.cur) job.cur.work += d;
        else if (eff.scope === 'allHousings') job.h.forEach(function (h) { if (!h.done) h.work += d; });
        else (job.h[issue.housing] && !job.h[issue.housing].done ? job.h[issue.housing] : job.h.find(function (h) { return !h.done; })).work += d;
        break;
      }
      case 'addLaterWork': job.extra[eff.stage] = (job.extra[eff.stage] || 0) + eff.days * shield(eff.stage); break;
      case 'tempSlots': state.tempMods.push({ stage: eff.stage, add: eff.add, untilAbs: absNow(state) + eff.days * dayMs(state) }); break;
      case 'passingsPct': {
        const revised = passingChange(state, job, eff.pct);
        job.passings = revised.total;
        if (revised.each) job.housingDetails.forEach((h, i) => { h.passings = revised.each[i]; });
        break;
      }
      case 'reworkTo':
        job.work.permit = round2(job.work.permit * eff.permitFactor);
        enterStage(state, job, eff.stage, { work: eff.days * shield(eff.stage), front: true });
        break;
      case 'divert': {
        const other = jobById(state, issue.divertJobId);
        const h = other.h.find(function (x) { return x.active; });
        h.work += eff.days;
        break;
      }
    }
  }

  function resolveIssue(state, choiceIndex, nowMs) {
    const issue = state.issue;
    if (!issue) return { ok: false, reason: 'No issue is waiting for a decision.' };
    const opt = issue.options[choiceIndex];
    if (!opt) return { ok: false, reason: 'Choose one of the two options.' };
    let branch;
    let outcome;
    if (opt.kind === 'risky') {
      // Only a confirmed Risky choice draws from the risk stream; Safe never does.
      const roll = rand(state, 'risk');
      const success = roll < opt.chance;
      branch = success ? opt.success : opt.failure;
      outcome = { kind: 'risky', success: success, roll: roll, label: branch.label, consequences: branch.consequences };
    } else {
      branch = opt;
      outcome = { kind: 'safe', success: null, label: opt.label, consequences: opt.consequences };
    }
    branch.effects.forEach(function (e) { applyEffect(state, issue, e); });
    const record = Object.assign(clone(issue), { choice: choiceIndex, choiceLabel: opt.label, outcome: outcome });
    state.issueLog.push(record);
    state.lastIssueResult = record;
    state.issue = null;
    state.lastRealMs = nowMs; // time spent deciding is discarded
    fillSlots(state);
    return { ok: true, outcome: outcome };
  }

  // ---------- time ----------
  function canRun(state) { return state.phase === 'running' && !state.paused && !state.issue; }

  // Event-driven: steps exactly to each completion, arrival, issue, or modifier boundary in time order.
  function followUpView(state, jobId) {
    const cfg = state.config.followUp, job = state.jobs.find(j => j.id === jobId);
    if (!cfg || !job || !stageById(state, job.stage)) return { available: false, autoHz: 0, reason: 'Follow Up unavailable.' };
    const reason = !canRun(state) ? 'Available while the week is running.' :
      !activeCount(job) ? 'This Job is waiting for a slot.' : '';
    return { stage: job.stage, autoHz: perk(state, 'hoverFollowUp', job.stage), workDays: clickWorkDays(state), available: !reason, reason };
  }
  // Clicks count in game time: a manual click (per real second) is worth the 1x value times the speed, so a steady clicking
  // pace credits the same work per game week at every speed (see config followUp).
  function clickWorkDays(state) { return state.config.followUp.workDaysPerClickAt1x * state.timeSpeed; }
  // autoClicks: Crew Check-In autoclicks to apply at once (their rate already scales with the speed), each worth the 1x value.
  function followUp(state, jobId, nowMs, expectedStage, autoClicks) {
    const before = followUpView(state, jobId);
    if (!before.available) return { ok: false, reason: before.reason };
    syncClock(state, nowMs);
    const v = followUpView(state, jobId);
    if (!v.available) return { ok: false, reason: v.reason };
    if (v.stage !== before.stage || (expectedStage && v.stage !== expectedStage)) return { ok: false, reason: 'This Job moved to another milestone.' };
    const target = activeUnits(state).filter(u => u.job.id === jobId)
      .sort((a,b) => (a.unit.work-a.unit.progress)-(b.unit.work-b.unit.progress))[0];
    if (!target) return { ok: false, reason: 'No active work to follow up on.' };
    const want = autoClicks > 0 ? state.config.followUp.workDaysPerClickAt1x * autoClicks : v.workDays;
    const work = Math.min(want, target.unit.work - target.unit.progress);
    target.unit.progress += work;
    // Apply the usual milestone gate; unused boost never spills to another housing or stage.
    completeUnits(state, [target]);
    fillSlots(state);
    return { ok: true, jobId: target.job.id, workDays: work };
  }
  function advance(state, dtMs) {
    if (!canRun(state) || !(dtMs > 0)) return 0;
    const total = weekMs(state);
    const start = state.simMs;
    const end = Math.min(total, start + dtMs);
    const weekStartAbs = (state.week - 1) * total;
    fillSlots(state);
    while (state.simMs < end - EPS) {
      const units = activeUnits(state);
      let next = end;
      units.forEach(function (u) { if (u.rate > 0) next = Math.min(next, state.simMs + Math.max(0, u.unit.work - u.unit.progress) / u.rate); });
      const batch = (state.schedule[state.week] || [])[state.arrivalCursor];
      if (batch) next = Math.min(next, Math.max(batch.atMs, state.simMs));
      next = Math.min(next, Math.max(state.reserveCheckMs, state.simMs));
      if (state.issuePlan) next = Math.min(next, Math.max(state.issuePlan.atMs, state.simMs));
      state.tempMods.forEach(function (m) { const t = m.untilAbs - weekStartAbs; if (t > state.simMs) next = Math.min(next, t); });
      const kick = KICKOFF_DAYS * dayMs(state);
      if (state.simMs < kick - EPS) next = Math.min(next, kick);

      const step = next - state.simMs;
      recordStep(state, step);
      units.forEach(function (u) { u.unit.progress += u.rate * step; });
      state.simMs = next;
      completeUnits(state, units);
      const now = absNow(state);
      state.tempMods = state.tempMods.filter(function (m) { return m.untilAbs > now + EPS; });
      processArrivals(state);
      if (checkIssue(state)) break;
      fillSlots(state);
      checkReserve(state);
      fillSlots(state);
    }
    if (!state.issue && state.simMs >= total - EPS) {
      state.simMs = total;
      state.phase = 'friday';
    }
    return state.simMs - start;
  }

  // Stats: slot use and queue length per stage during one step (the board does not change inside a step).
  function recordStep(state, step) {
    if (!state.stats || typeof state.stats.sim !== 'object' || !(step > 0)) return;
    const by = {};
    state.config.stages.forEach(function (st) { by[st.id] = { active: 0, queued: 0, slots: stageSlots(state, st.id) }; });
    state.jobs.forEach(function (j) { const b = by[j.stage]; if (b) { b.active += activeCount(j); b.queued += queuedCount(j); } });
    stats.onStep(state, step, by);
  }

  // Applies real elapsed time since the last sync. Stops at the first issue or Friday; leftover time is discarded.
  function syncClock(state, nowMs) {
    if (!canRun(state)) { state.lastRealMs = nowMs; return 0; }
    const dt = Math.max(0, nowMs - state.lastRealMs);
    state.lastRealMs = nowMs;
    const advanced = advance(state, dt * state.timeSpeed);
    stats.onClock(state, advanced, state.timeSpeed);
    if (state.config.autoWeekReport && state.phase === 'friday') {
      endWeek(state);
      if (state.phase === 'recap' && !state.runComplete) continueToNextMonth(state);
    }
    return advanced;
  }

  function setTimeSpeed(state, speed, nowMs) {
    if (!state.config.timeSpeeds.includes(speed) || state.issue || !['ready', 'running'].includes(state.phase)) return { ok: false };
    syncClock(state, nowMs);
    if (state.issue || !['ready', 'running'].includes(state.phase)) return { ok: false };
    state.timeSpeed = speed;
    return { ok: true };
  }

  function startWeek(state, nowMs) {
    if (state.phase !== 'ready') return { ok: false, reason: 'Week is not ready to start.' };
    const iss = state.config.issues;
    state.activeWeekCards = state.nextWeekCards;
    state.nextWeekCards = [];
    state.tempMods = [];
    state.phase = 'running';
    state.paused = false;
    state.simMs = 0;
    state.lastRealMs = nowMs;
    state.arrivalCursor = 0;
    state.reserveCount = 0;
    const reserve = state.config.intakeReserve;
    state.reserveCheckMs = reserve && reserve.enabled ? Math.max(0.01,reserve.intervalDays) * dayMs(state) : Infinity;
    // Always draw both numbers so the issue stream stays aligned week to week.
    const roll = rand(state, 'issues');
    const at = rand(state, 'issues');
    state.issuePlan = roll < iss.chance ? { atMs: (iss.earliest + at * (iss.latest - iss.earliest)) * weekMs(state) } : null;
    processArrivals(state);
    fillSlots(state);
    return { ok: true };
  }

  function pause(state, nowMs) {
    if (state.phase !== 'running' || state.paused) return { ok: false, reason: 'Nothing to pause.' };
    syncClock(state, nowMs);
    if (state.issue || state.phase !== 'running') return { ok: false, reason: 'The clock already stopped.' };
    state.paused = true;
    return { ok: true };
  }

  function resume(state, nowMs) {
    if (state.phase !== 'running' || !state.paused) return { ok: false, reason: 'Not paused.' };
    state.paused = false;
    state.lastRealMs = nowMs; // paused wall time never becomes work
    fillSlots(state);
    return { ok: true };
  }

  // ---------- queue control ----------
  function canReorder(state) { return !state.issue && (state.phase === 'ready' || (state.config.autoWeekReport && state.phase === 'draft') || (state.phase === 'running' && state.paused)); }

  function reorder(state, jobId, dir) {
    if (!canReorder(state)) return { ok: false, reason: 'Pause the week to reorder queues.' };
    const job = jobById(state, jobId);
    if (!job || !job.stage || job.stage === 'cleared') return { ok: false, reason: 'Unknown Job.' };
    const order = queueOrder(state, job.stage);
    const idx = order.indexOf(job);
    if (idx < 0) return { ok: false, reason: 'That Job has no queued work to move.' };
    let swap = null;
    if (dir === 'up' && idx > 0) swap = order[idx - 1];
    else if (dir === 'down' && idx < order.length - 1) swap = order[idx + 1];
    else if (dir === 'front' && idx > 0) { job.seq = order[0].seq - 1; return { ok: true }; }
    if (!swap) return { ok: false, reason: 'Already at that end of the queue.' };
    const t = job.seq; job.seq = swap.seq; swap.seq = t;
    return { ok: true };
  }

  // ---------- settlement and draft ----------
  function endWeek(state) {
    const existing = state.settlements.find(function (s) { return s.week === state.week; });
    if (existing) return { ok: false, reason: 'Week ' + state.week + ' is already settled.', settlement: existing };
    if (state.phase !== 'friday') return { ok: false, reason: 'End Week is only available on Friday.' };

    const eligible = state.jobs.filter(function (j) { return j.clearedWeek !== null && j.settledWeek === null; });
    const result = scoring.scoreWeek(eligible, fiscalCards(state));
    eligible.forEach(function (j) { j.settledWeek = state.week; });

    const settlement = deepFreeze(Object.assign({ week: state.week, cardsInEffect: clone(activeCards(state)) }, clone(result)));
    state.settlements.push(settlement);
    addBonus(state, settlement.rawPassings, settlement.bonusPassings);

    if (weekOfMonth(state) >= state.config.weeksPerMonth) {
      // Reroll token: monthly RAW passings must strictly exceed the target; bonus passings never count.
      const target = monthView(state).target;
      let status = 'notEarned';
      if (state.totals.rawPassings > target) {
        if (state.tokens < state.config.rerolls.maxTokens) { state.tokens += 1; status = 'earned'; } else status = 'bankFull';
      }
      // Month-end payout: raw passings over the base goal, 1:1 into the bonus bank (they still count towards the year).
      const payout = Math.max(0, state.totals.rawPassings - target);
      addBonus(state, 0, payout);
      state.phase = 'recap';
      state.recap = buildRecap(state, { status: status, tokensAfter: state.tokens, maxTokens: state.config.rerolls.maxTokens }, payout);
      state.monthResults.push(state.recap);
      state.runComplete = state.week >= totalWeeks(state);
    } else {
      state.phase = 'draft';
      state.draft = { offered: dealCards(state, state.config.cardsPerDraft), rollover: false, rerolled: false };
    }
    return { ok: true, settlement: settlement };
  }

  function addBonus(state, raw, bonus) {
    state.totals.rawPassings += raw; state.runTotals.rawPassings += raw;
    state.totals.bonusPassings += bonus; state.runTotals.bonusPassings += bonus;
    state.bonusBank += bonus;
  }

  // From a month-close recap to the draft for the next month's Week 1.
  function continueToNextMonth(state) {
    if (state.phase !== 'recap' || state.runComplete) return { ok: false, reason: 'No next month to continue to.' };
    state.phase = 'draft';
    state.draft = { offered: dealCards(state, state.config.cardsPerDraft), rollover: true, rerolled: false };
    return { ok: true };
  }

  // ---------- one-time opening draft (own random stream) ----------
  function newRun(config, opts) {
    const state = createGame(config, opts);
    dealOpeningDraft(state);
    return state;
  }

  function dealOpeningDraft(state) {
    if (state.openingDealt || state.week !== 1 || state.phase !== 'ready' || state.simMs !== 0) return { ok: false, reason: 'The opening draft is only dealt once a year, before January Week 1.' };
    const od = state.config.openingDraft;
    const pool = state.config.cardFamilies.filter(function (f) {
      return f.category === 'stage' && f.duration === 'permanent' && od.mechanics.indexOf(f.mechanic) >= 0;
    }).map(function (f) { return f.id; });
    for (let i = pool.length - 1; i > 0; i--) {
      const k = Math.floor(rand(state, 'opening') * (i + 1));
      const t = pool[i]; pool[i] = pool[k]; pool[k] = t;
    }
    const usedStages = [];
    const offered = [];
    pool.forEach(function (id) {
      const f = family(state, id);
      if (offered.length >= od.count || usedStages.indexOf(f.stage) >= 0) return;
      usedStages.push(f.stage);
      offered.push({ familyId: id, rarity: null });
    });
    const w = state.config.rarityWeights;
    const total = od.rarities.reduce(function (s, r) { return s + w[r]; }, 0);
    offered.forEach(function (c) {
      let x = rand(state, 'opening') * total;
      c.rarity = od.rarities.find(function (r) { x -= w[r]; return x < 0; }) || od.rarities[0];
    });
    state.openingDealt = true;
    state.opening = { offered: offered };
    state.phase = 'opening';
    return { ok: true };
  }

  function pickOpening(state, offerIndex) {
    if (state.phase !== 'opening') return { ok: false, reason: 'No opening draft in progress.' };
    const card = state.opening.offered[offerIndex];
    if (!card) return { ok: false, reason: 'Card was not offered.' };
    state.equipped.push(clone(card));
    stats.onPerk(state, state.week, { a: 'opening', f: card.familyId, r: card.rarity });
    state.opening = null;
    state.phase = 'ready';
    fillSlots(state);
    return { ok: true };
  }

  function rollRarity(state, stream) {
    const w = state.config.rarityWeights;
    const total = RARITIES.reduce(function (s, r) { return s + w[r]; }, 0);
    let x = rand(state, stream || 'draft') * total;
    for (let i = 0; i < RARITIES.length; i++) { x -= w[RARITIES[i]]; if (x < 0) return RARITIES[i]; }
    return 'C';
  }

  function draftPool(state, avoid) {
    const equippedIds = state.equipped.map(function (c) { return c.familyId; });
    const pool = state.config.cardFamilies.filter(function (f) { return equippedIds.indexOf(f.id) < 0; }).map(function (f) { return f.id; });
    if (!avoid) return pool;
    const fresh = pool.filter(function (id) { return avoid.indexOf(id) < 0; });
    return fresh.length >= state.config.cardsPerDraft ? fresh : pool;
  }

  function dealCards(state, count, stream, avoid) {
    stream = stream || 'draft';
    const pool = draftPool(state, avoid);
    for (let i = pool.length - 1; i > 0; i--) {
      const k = Math.floor(rand(state, stream) * (i + 1));
      const t = pool[i]; pool[i] = pool[k]; pool[k] = t;
    }
    return pool.slice(0, count).map(function (id) {
      return { familyId: id, rarity: family(state, id).category === 'stage' ? rollRarity(state, stream) : null };
    });
  }

  // Replaces all offers using the reroll stream, so standard draft draws are unaffected.
  function rerollDraft(state) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    if (state.draft.rerolled) return { ok: false, reason: 'Only one reroll per draft.' };
    if (state.tokens < 1) return { ok: false, reason: 'No reroll tokens.' };
    const count = state.config.cardsPerDraft;
    const discarded = state.draft.offered.map(function (c) { return c.familyId; });
    if (draftPool(state, discarded).length < count) return { ok: false, reason: 'Not enough eligible cards to reroll; token kept.' };
    state.draft.offered = dealCards(state, count, 'reroll', discarded);
    state.draft.rerolled = true;
    state.draft.discarded = discarded;
    state.tokens -= 1;
    stats.onPerk(state, state.week, { a: 'reroll' });
    return { ok: true };
  }

  function nextRarity(rarity) { const i = RARITIES.indexOf(rarity); return i >= 0 && i < RARITIES.length - 1 ? RARITIES[i + 1] : null; }
  function upgradeOptions(state) {
    return state.equipped.filter(function (c) { return family(state, c.familyId).category === 'stage' && nextRarity(c.rarity); });
  }

  // Uses the draft pick: one equipped permanent perk goes up exactly one tier, effective from the next week.
  function upgradePerk(state, familyId) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    const card = upgradeOptions(state).find(function (c) { return c.familyId === familyId; });
    if (!card) return { ok: false, reason: 'That perk cannot be upgraded.' };
    const cost = state.config.rerolls.upgradeCost;
    if (state.tokens < cost) return { ok: false, reason: 'An upgrade needs ' + cost + ' tokens.' };
    state.tokens -= cost;
    const from = card.rarity;
    card.rarity = nextRarity(from);
    stats.onPerk(state, state.week, { a: 'upgrade', f: card.familyId, r: card.rarity, from: from });
    resolveDraft(state);
    return { ok: true, from: from, to: card.rarity };
  }

  function skipDraft(state) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    if (state.equipped.length < state.config.maxPermanentPerks) return { ok: false, reason: 'Skip is only available with all permanent slots filled.' };
    stats.onPerk(state, state.week, { a: 'skip' });
    resolveDraft(state);
    return { ok: true };
  }

  function pickCard(state, offerIndex, replaceFamilyId) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    const card = state.draft.offered[offerIndex];
    if (!card) return { ok: false, reason: 'Card was not offered.' };
    if (family(state, card.familyId).duration === 'permanent') {
      if (state.equipped.length >= state.config.maxPermanentPerks) {
        const idx = state.equipped.findIndex(function (c) { return c.familyId === replaceFamilyId; });
        if (idx < 0) return { ok: false, needsReplace: true, reason: 'Perks are full; choose one to replace.' };
        stats.onPerk(state, state.week, { a: 'replace', f: card.familyId, r: card.rarity, x: state.equipped[idx].familyId, xr: state.equipped[idx].rarity });
        state.equipped[idx] = clone(card);
      } else { state.equipped.push(clone(card)); stats.onPerk(state, state.week, { a: 'take', f: card.familyId, r: card.rarity }); }
    } else { state.nextWeekCards.push(clone(card)); stats.onPerk(state, state.week, { a: 'take', f: card.familyId, r: card.rarity }); }
    resolveDraft(state);
    return { ok: true };
  }

  // Every draft outcome (take, replace, upgrade, skip) ends here exactly once; the next week waits for Start.
  function resolveDraft(state) {
    if (state.draft.rollover) {
      state.totals = { rawPassings: 0, bonusPassings: 0 };
      state.recap = null;
    }
    state.draft = null;
    state.activeWeekCards = [];
    state.week += 1;
    state.phase = 'ready';
    state.simMs = 0;
    if (!state.config.autoWeekReport) fillSlots(state);
  }


  // ---------- read-only views ----------
  function jobView(state, job) {
    const v = { housings: job.housings, active: activeCount(job), queued: queuedCount(job), done: 0, units: [] };
    if (job.cur) v.units.push({ progress: job.cur.progress, work: job.cur.work, active: job.cur.active, done: false });
    if (job.h) {
      v.done = job.h.filter(function (h) { return h.done; }).length;
      job.h.forEach(function (h) { v.units.push({ progress: h.progress, work: h.work, active: h.active, done: h.done }); });
    }
    return v;
  }

  function whereIs(state, job) {
    if (job.stage === 'cleared') return 'Cleared (Week ' + job.clearedWeek + ')';
    const v = jobView(state, job);
    const name = stageById(state, job.stage).name;
    return job.h ? name + ' (' + v.done + '/' + job.housings + ' housings done)' : name;
  }

  function clockView(state) {
    const total = weekMs(state);
    const frac = Math.min(1, state.simMs / total);
    const dayFloat = frac * DAYS;
    const dayIdx = Math.min(DAYS - 1, Math.floor(dayFloat));
    const hour = 8 + Math.floor((dayFloat - dayIdx) * 10);
    return {
      remainingMs: total - state.simMs, fraction: frac,
      day: frac >= 1 ? 'Friday close' : DAY_NAMES[dayIdx] + ' ' + String(hour).padStart(2, '0') + ':00'
    };
  }

  // Progress detail for a pushed Job: how far along it is, not just where.
  function pushDetail(state, job) {
    const v = jobView(state, job);
    const stages = state.config.stages.filter(function (s) { return !(s.skippable && job.permitRequired === false); });
    const stagesLeft = stages.length - stages.findIndex(function (s) { return s.id === job.stage; });
    let progress;
    // Floor with a tiny margin so float drift from different tick sizes can't flip the displayed percent.
    if (job.cur) progress = Math.floor(100 * job.cur.progress / job.cur.work + 1e-6) + '% of ' + stageById(state, job.stage).name + (job.cur.active ? ' (active)' : ' (queued)');
    else progress = v.done + '/' + job.housings + ' housings ' + (job.stage === 'construction' ? 'built' : 'activated') + ', ' + v.active + ' active, ' + v.queued + ' queued';
    return {
      jobId: job.id, name: job.name, passings: job.passings, stage: job.stage, stageName: stageById(state, job.stage).name,
      stagesLeft: stagesLeft, progress: progress,
      readiness: stagesLeft <= 1 ? 'Nearly ready' : stagesLeft === 2 ? 'Late pipeline' : 'Early pipeline',
      where: whereIs(state, job)
    };
  }

  // A month is met when its raw passings reach the fixed base goal (bonus passings and the catch-up target do not decide it).
  // The one rule for "met": month close records it, and the stats screen marks met months with it.
  function monthMet(rawPassings, target) { return rawPassings >= target; }

  function buildRecap(state, tokenAward, payout) {
    const m = monthView(state);
    const pushes = state.jobs.filter(function (j) { return j.stage !== 'cleared'; }).map(function (j) { return pushDetail(state, j); })
      .sort(function (a, b) { return a.stagesLeft - b.stagesLeft || (a.jobId < b.jobId ? -1 : 1); });
    const pushGroups = state.config.stages.map(function (st) {
      const jobs = pushes.filter(function (p) { return p.stage === st.id; });
      return { stage: st.id, stageName: st.name, count: jobs.length, passings: jobs.reduce(function (a, p) { return a + p.passings; }, 0), jobs: jobs };
    }).filter(function (g) { return g.count > 0; });
    return deepFreeze({
      month: m.name, monthIndex: m.index, target: m.target,
      carryIn: m.carryIn, catchUpTarget: m.catchUpTarget, carryOut: m.remainingRaw,
      rawPassings: state.totals.rawPassings, bonusPassings: state.totals.bonusPassings, payout: payout || 0, bankAfter: state.bonusBank,
      met: monthMet(state.totals.rawPassings, m.target), pushes: pushes, pushGroups: pushGroups, tokenAward: tokenAward || null,
      weeks: state.settlements.filter(function (s) { return Math.floor((s.week - 1) / state.config.weeksPerMonth) === m.index; })
        .map(function (s) { return { week: s.week, rawPassings: s.rawPassings, bonusPassings: s.bonusPassings }; })
    });
  }

  // ---------- months ----------
  function totalWeeks(state) { return state.config.months.length * state.config.weeksPerMonth; }
  function weekOfMonth(state) { return ((state.week - 1) % state.config.weeksPerMonth) + 1; }
  function fiscalYearView(state) {
    const target = state.config.months.reduce((sum, m) => sum + m.target, 0);
    const raw = state.runTotals.rawPassings;
    const won = !!state.runComplete && raw >= target;
    return { year: state.year || 1, target, raw, remaining: Math.max(0, target - raw), won, nextGoal: won ? nextYearGoal(state) : null };
  }

  // ---------- years ----------
  // Next year's goal after a won year: goal x goalGrowth + overshootShare x (raw - goal), rounded to roundTo.
  function nextYearGoal(state) {
    const y = state.config.years, months = state.config.months;
    const goal = months.reduce((sum, m) => sum + m.target, 0), raw = state.runTotals.rawPassings;
    const step = y.roundTo || 1;
    return Math.round((goal * y.goalGrowth + y.overshootShare * Math.max(0, raw - goal)) / step) * step;
  }
  // The twelve monthly goals scaled to a new year goal, keeping their shape: each scaled and rounded to roundTo, then the
  // largest month takes the rounding difference so they add up to the year goal exactly.
  function scaledMonthTargets(state, goal) {
    const months = state.config.months, step = state.config.years.roundTo || 1;
    const old = months.reduce((sum, m) => sum + m.target, 0);
    const t = months.map(m => Math.round(m.target * goal / old / step) * step);
    let big = 0;
    t.forEach((v, i) => { if (v > t[big]) big = i; });
    t[big] += goal - t.reduce((a, b) => a + b, 0);
    return t;
  }
  // Start the next year of the Project after a won year. Kept: unfinished Jobs (with their work done and queue order),
  // tokens, the bonus bank and every random stream. Reset: the perks (all equipped cards and one-shots), the months, weeks,
  // settlements, issue log and stats. The year then begins with an opening draft, as before January Week 1 of Year 1.
  function startNextYear(state) {
    if (state.phase !== 'recap' || !state.runComplete) return { ok: false, reason: 'The year is not over yet.' };
    const y = fiscalYearView(state);
    if (!y.won) return { ok: false, reason: 'A missed year ends the Project. Start a New Run to play Year 1 again.' };
    const goal = y.nextGoal;
    state.pastYears.push({ year: state.year, goal: y.target, raw: y.raw, bonus: state.runTotals.bonusPassings,
      monthsMet: state.monthResults.filter(r => r.met).length });
    scaledMonthTargets(state, goal).forEach((v, i) => { state.config.months[i].target = v; });
    // Settled Jobs leave the board; unfinished ones keep going, their times moved back one year so durations stay right.
    const weeks = totalWeeks(state), shift = weeks * weekMs(state);
    state.jobs = state.jobs.filter(j => j.stage !== 'cleared');
    state.jobs.forEach(j => { j.arrivedAbs -= shift; j.enteredAbs -= shift; j.arrivedWeek -= weeks; });
    Object.assign(state, {
      year: state.year + 1, week: 1, phase: 'ready', paused: false, issue: null, issuePlan: null, simMs: 0, runComplete: false,
      recap: null, draft: null, settlements: [], monthResults: [], issueLog: [], lastIssueResult: null, tempMods: [],
      totals: { rawPassings: 0, bonusPassings: 0 }, runTotals: { rawPassings: 0, bonusPassings: 0 }, activeWeekCards: [],
      arrivalCursor: 0, reserveCount: 0, reserveCheckMs: Infinity, yearStartTokens: state.tokens,
      equipped: [], nextWeekCards: [], opening: null, openingDealt: false
    });
    state.schedule = buildSchedule(state);
    state.stats = stats.create(state.config);
    fillSlots(state);
    dealOpeningDraft(state); // from the opening stream, which continues from Year 1
    return { ok: true, year: state.year, goal: goal };
  }
  function monthView(state) {
    const index = Math.min(state.config.months.length - 1, Math.floor((state.week - 1) / state.config.weeksPerMonth));
    const m = state.config.months[index];
    const next = state.config.months[index + 1] || null;
    const plannedBefore = state.config.months.slice(0, index).reduce((sum, x) => sum + x.target, 0);
    const deliveredBefore = state.monthResults.slice(0, index).reduce((sum, x) => sum + x.rawPassings, 0);
    const balanceIn = plannedBefore - deliveredBefore;
    const carryIn = Math.max(0, balanceIn);
    const catchUpTarget = Math.max(0, m.target + balanceIn);
    return { index: index, name: m.name, target: m.target, carryIn, surplusIn: Math.max(0, -balanceIn), catchUpTarget,
      remainingRaw: Math.max(0, catchUpTarget - state.totals.rawPassings), weekOfMonth: weekOfMonth(state), weeksInMonth: state.config.weeksPerMonth,
      nextName: next ? next.name : null, isLastWeekOfMonth: weekOfMonth(state) === state.config.weeksPerMonth };
  }

  return {
    DAYS: DAYS, RARITIES: RARITIES, RARITY_NAMES: RARITY_NAMES,
    createGame: createGame, newRun: newRun, dealOpeningDraft: dealOpeningDraft, pickOpening: pickOpening,
    startWeek: startWeek, syncClock: syncClock, setTimeSpeed: setTimeSpeed, advance: advance,
    pause: pause, resume: resume, canReorder: canReorder, reorder: reorder,
    buildIssue: buildIssue, resolveIssue: resolveIssue, endWeek: endWeek, continueToNextMonth: continueToNextMonth, pickCard: pickCard, dealCards: dealCards,
    rerollDraft: rerollDraft, upgradeOptions: upgradeOptions, upgradePerk: upgradePerk, skipDraft: skipDraft, nextRarity: nextRarity,
    followUp: followUp, followUpView: followUpView, clickWorkDays: clickWorkDays,
    bonusBySource: scoring.bonusBySource,
    nextYearGoal: nextYearGoal, scaledMonthTargets: scaledMonthTargets, startNextYear: startNextYear,
    stageJobs: stageJobs, queueOrder: queueOrder, activeCount: activeCount, queuedCount: queuedCount,
    stageSlots: stageSlots, speedBonus: speedBonus, perk: perk, family: family, describeCard: describeCard,
    jobById: jobById, jobView: jobView, whereIs: whereIs, pushDetail: pushDetail, clockView: clockView, monthView: monthView, fiscalYearView: fiscalYearView, monthMet: monthMet,
    totalWeeks: totalWeeks, dayMs: dayMs, weekMs: weekMs
  };
});
