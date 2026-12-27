// Idle PM - run statistics. No DOM. Never reads or advances a random stream and never changes timing or scoring.
//
// Counted while playing, stored in state.stats (so they save and reload with the run):
//   sim    (recorded by the engine)  simulated time, per-stage busy/available slot-time and queue length over
//                                    simulated time, real time the clock ran at each speed
//   perks  (recorded by the engine)  the perk log: opening pick, take, replace, upgrade, skip, reroll
//   input  (recorded by ui.js)       Follow Ups by source, work credited by clicks, clicks per week, peak clicks in
//                                    one real second, real time loaded with the tab visible, manual pauses
// Everything the saved game state already records exactly (monthly delivery, Jobs, issues, tokens, one-shots,
// loadout) is computed from it by snapshot() rather than counted twice.
// A run saved before stats existed has its counted groups set to NOT_TRACKED (never zero) for the whole run.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.stats = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NOT_TRACKED = 'not tracked';
  const MINUTES_PER_WORKDAY = 600;
  const SOURCES = ['mouse', 'keyboard', 'held', 'crew'], BY_HAND = ['mouse', 'keyboard'];
  const live = function (g) { return !!g && typeof g === 'object'; };
  const r2 = function (n) { return Math.round(n * 100) / 100; };
  const r3 = function (n) { return Math.round(n * 1000) / 1000; };

  // The key real running time is counted under: the speed's name. Up to Build 18 it was the speed itself ('1', '1.5', '3',
  // '5'); those times stay under their old keys and show as "Older speeds" (statsui.js), as those speeds are gone.
  const SPEED_NAMES = ['slow', 'medium', 'fast'];
  function speedKey(config, speed) {
    const i = config.timeSpeeds.length === SPEED_NAMES.length ? config.timeSpeeds.findIndex(function (x) { return Math.abs(x - speed) < 1e-6; }) : -1;
    return i >= 0 ? SPEED_NAMES[i] : String(speed);
  }

  function create(config) {
    const stages = {};
    config.stages.forEach(function (st) { stages[st.id] = { busy: 0, avail: 0, queue: 0 }; });
    const bySpeed = {};
    config.timeSpeeds.forEach(function (v) { bySpeed[speedKey(config, v)] = 0; });
    return {
      sim: { ms: 0, stages: stages, runMsBySpeed: bySpeed },
      perks: [],
      input: { mouse: 0, keyboard: 0, held: 0, crew: 0, workMinutes: 0, perWeek: new Array(config.months.length * config.weeksPerMonth).fill(0),
        peakPerSecond: 0, visibleMs: 0, pauses: 0 }
    };
  }
  function notTracked() { return { sim: NOT_TRACKED, perks: NOT_TRACKED, input: NOT_TRACKED }; }

  // ---------- engine hooks ----------
  // One simulated step of length ms with the board unchanged during it. perStage: { id: { active, queued, slots } }.
  function onStep(state, ms, perStage) {
    const sim = state.stats && state.stats.sim;
    if (!live(sim) || !(ms > 0)) return;
    sim.ms += ms;
    Object.keys(perStage).forEach(function (id) {
      const g = sim.stages[id] || (sim.stages[id] = { busy: 0, avail: 0, queue: 0 });
      const p = perStage[id];
      g.busy += p.active * ms; g.avail += p.slots * ms; g.queue += p.queued * ms;
    });
  }
  // The clock advanced simMs at speed: that took simMs / speed of real running time.
  function onClock(state, simMs, speed) {
    const sim = state.stats && state.stats.sim;
    if (!live(sim) || !(simMs > 0)) return;
    const k = speedKey(state.config, speed);
    sim.runMsBySpeed[k] = (sim.runMsBySpeed[k] || 0) + simMs / speed;
  }
  // entry: { a: 'opening'|'take'|'replace'|'upgrade'|'skip'|'reroll', f?, r?, x? (replaced), xr?, from? }
  function onPerk(state, week, entry) {
    const log = state.stats && state.stats.perks;
    if (!Array.isArray(log)) return;
    log.push(Object.assign({ w: week }, entry));
  }

  // ---------- ui hooks (input) ----------
  // recent: a transient list of recent click times (not saved) used for the peak within any 1 real second.
  // count: how many Follow Ups this call credited (an automatic tick applies several at once); default 1. Source 'crew' is
  // every automatic click (line D and Crew Check-In, counted by the engine since 15.1; before, Crew Check-In's hover); 'held'
  // (Build 22) the clicks of a press that stays down. Only the clicks made by hand count for the peak.
  function onFollowUp(state, source, workDays, realMs, recent, count) {
    const inp = state.stats && state.stats.input;
    if (!live(inp) || SOURCES.indexOf(source) < 0) return;
    const n = count > 0 ? count : 1;
    inp[source] = (inp[source] || 0) + n;
    inp.workMinutes += workDays * MINUTES_PER_WORKDAY;
    if (state.week >= 1 && state.week <= inp.perWeek.length) inp.perWeek[state.week - 1] += n;
    if (recent && BY_HAND.indexOf(source) >= 0) {
      for (let k = 0; k < n; k++) recent.push(realMs);
      while (recent.length && recent[0] <= realMs - 1000) recent.shift();
      if (recent.length > inp.peakPerSecond) inp.peakPerSecond = recent.length;
    }
  }
  function onVisible(state, ms) { const inp = state.stats && state.stats.input; if (live(inp) && ms > 0) inp.visibleMs += ms; }
  function onPause(state) { const inp = state.stats && state.stats.input; if (live(inp)) inp.pauses++; }

  // ---------- snapshot: compact aggregates for the panel and the history ----------
  function snapshot(state, E) {
    const cfg = state.config, stats = state.stats || notTracked();
    const dayMs = E.dayMs(state), weekMs = E.weekMs(state);
    const fam = function (id) { return E.family(state, id); };

    // Delivery: closed months from their results, the open month from its running totals, later months null.
    const idx = E.monthView(state).index;
    // bonus: bonus passings earned in each month (cards and the month-end payout); snapshots made before Build 12 have
    // `credit` (goal credit) instead, which the stats screen still reads.
    const raw = [], bonus = [], base = cfg.months.map(function (m) { return m.target; });
    cfg.months.forEach(function (m, i) {
      const r = state.monthResults[i];
      if (r) { raw.push(r.rawPassings); bonus.push(r.bonusPassings || 0); }
      else if (i === idx) { raw.push(state.totals.rawPassings); bonus.push(state.totals.bonusPassings); }
      else { raw.push(null); bonus.push(null); }
    });
    const bySource = { signOff: 0, fiscal: 0, payout: 0, special: 0 };
    state.settlements.forEach(function (s) {
      const b = E.bonusBySource(s);
      bySource.signOff += b.signOff; bySource.fiscal += b.fiscal; bySource.special += b.special;
    });
    state.monthResults.forEach(function (r) { bySource.payout += r.payout || 0; });
    const year = E.fiscalYearView(state);

    // Jobs, from the Job list (every Job ever received stays in it).
    const jobs = state.jobs;
    // Starting Jobs: the starter batch in Year 1; in later years, the unfinished Jobs carried in from the year before.
    const starterN = (state.year || 1) > 1 ? jobs.filter(function (j) { return j.arrivedWeek < 1; }).length
      : Math.min(jobs.length, cfg.starter.jobs ? cfg.starter.jobs.length : cfg.starter.count);
    const reserve = jobs.filter(function (j) { return j.reserveIntake; }).length;
    // Build 21: brought in with the "Bring in a Job" pad this year (one carried over from last year is a starting Job).
    const pad = jobs.filter(function (j) { return j.padJob && j.arrivedWeek >= 1; }).length;
    const split = jobs.filter(function (j) { return j.split && j.arrivedWeek >= 1; }).length; // the ability Node Split's copies
    const done = jobs.filter(function (j) { return j.stage === 'cleared'; });
    const activated = jobs.reduce(function (n, j) {
      return n + (j.stage === 'cleared' ? j.housings : j.stage === 'activation' && j.h ? j.h.filter(function (h) { return h.done; }).length : 0);
    }, 0);
    let biggest = null, fastest = null, slowest = null, cycleSum = 0;
    done.forEach(function (j) {
      if (!biggest || j.passings > biggest.passings) biggest = { id: j.id, passings: j.passings };
      const days = ((j.clearedWeek - 1) * weekMs + j.clearedAtMs - j.arrivedAbs) / dayMs;
      cycleSum += days;
      if (!fastest || days < fastest.days) fastest = { id: j.id, days: r2(days) };
      if (!slowest || days > slowest.days) slowest = { id: j.id, days: r2(days) };
    });
    const known = jobs.filter(function (j) { return j.permitRequired !== null; });
    const permits = known.filter(function (j) { return j.permitRequired; }).length;
    // What the player does not know yet is not counted.
    const counted = jobs.filter(function (j) { return E.jobKnown(j).housings; }), lines = { aerial: 0, underground: 0, mixed: 0 };
    jobs.forEach(function (j) { const l = E.jobKnown(j).lines; if (l) lines[l]++; });
    const d = cfg.scopedJobs && cfg.scopedJobs.design;
    const scope = { fiber: 0, coax: 0, pedestal: 0, basic: 0 };
    jobs.forEach(function (j) {
      if (!j.scopeRevealed || !j.housingDetails || !d) return;
      j.housingDetails.forEach(function (h) {
        if (!h.scope || !h.scope.length) scope.basic++;
        if (h.scope.indexOf(d.fiber) >= 0) scope.fiber++;
        if (h.scope.indexOf(d.coax) >= 0) scope.coax++;
        if (h.scope.indexOf(d.pedestal) >= 0) scope.pedestal++;
      });
    });

    // Bottlenecks and run time (counted in simulated time by the engine).
    let stages = NOT_TRACKED, runSecBySpeed = NOT_TRACKED;
    if (live(stats.sim)) {
      stages = {};
      Object.keys(stats.sim.stages).forEach(function (id) {
        const g = stats.sim.stages[id];
        stages[id] = { util: g.avail > 0 ? r3(g.busy / g.avail) : null, avgQueue: stats.sim.ms > 0 ? r2(g.queue / stats.sim.ms) : null };
      });
      runSecBySpeed = {};
      Object.keys(stats.sim.runMsBySpeed).forEach(function (k) { runSecBySpeed[k] = r2(stats.sim.runMsBySpeed[k] / 1000); });
    }
    let clicks = NOT_TRACKED, visibleSec = NOT_TRACKED, pauses = NOT_TRACKED;
    if (live(stats.input)) {
      const inp = stats.input;
      let bw = 0;
      inp.perWeek.forEach(function (n, i) { if (n > inp.perWeek[bw]) bw = i; });
      clicks = { mouse: inp.mouse, keyboard: inp.keyboard, held: inp.held || 0, crew: inp.crew, total: inp.mouse + inp.keyboard + (inp.held || 0) + inp.crew,
        notHeld: inp.mouse + inp.keyboard + inp.crew, // what the record counts (23.0): a hold's first press is a real click
        workMinutes: Math.round(inp.workMinutes * 10) / 10, perWeek: inp.perWeek.slice(),
        busiestWeek: inp.perWeek[bw] > 0 ? { week: bw + 1, count: inp.perWeek[bw] } : null, peakPerSecond: inp.peakPerSecond };
      visibleSec = Math.round(inp.visibleMs / 1000);
      pauses = inp.pauses;
    }

    // Issues, from the issue log.
    const log = state.issueLog;
    // A send-back: the effects that landed sent the Job back ('reworkTo': a Build 17 log). Fast Resubmit, Reroute, Emergency
    // Locate and Rollback were used on the issue itself until 24.0.
    const landed = function (x) {
      const o = x.outcome, op = x.options || [], sends = function (l) { return (l || []).some(function (e) { return e.type === 'sendBack' || e.type === 'reworkTo'; }); };
      if (o.kind === 'covered' || o.ability === 'fast-resubmit' || o.ability === 'emergency-locate' || o.ability === 'rollback') return false;
      if (o.ability === 'escalate') return !!op[1] && !!op[1].success && sends(op[1].success.effects);
      if (o.ability === 'reroute') return !!op[0] && sends(op[0].effects);
      const c = op[x.choice];
      return !!c && sends(c.effects || (o.success === false ? c.failure : c.success || {}).effects);
    };
    const risky = log.filter(function (x) { return x.outcome.kind === 'risky'; });

    // Perks: tokens from month closes and the bank; one-shots from the cards each settled week used.
    // Build 16: Friends at City Hall's extra token and Long-Range Plan's quarter-close tokens count as earned too.
    const earned = state.monthResults.reduce(function (n, r) {
      const a = r.tokenAward;
      return a ? n + (a.status === 'earned' ? 1 : 0) + (a.cityHall === 'earned' ? 1 : 0) + (a.quarterTokens || 0) : n;
    }, 0);
    const oneShots = state.settlements.reduce(function (n, s) {
      return n + s.cardsInEffect.filter(function (c) { const f = fam(c.familyId); return f && (f.kind ? f.kind === 'week' : f.duration !== 'permanent'); }).length;
    }, 0);

    return {
      // met: each closed month's own result, as month close recorded it (the same flags "Months met" counts); null while open.
      delivery: { raw: raw, bonus: bonus, base: base, met: cfg.months.map(function (m, i) { return state.monthResults[i] ? !!state.monthResults[i].met : null; }),
        monthsClosed: state.monthResults.length,
        monthsMet: state.monthResults.filter(function (r) { return r.met; }).length,
        yearRaw: year.raw, yearTarget: year.target, yearBalance: year.raw - year.target, yearFinal: !!state.runComplete,
        year: year.year, yearBonus: state.runTotals.bonusPassings, bank: state.bonusBank, bonusBySource: bySource },
      jobs: { received: { regular: jobs.length - reserve - pad - split - starterN, reserve: reserve, pad: pad, split: split, starter: starterN }, completed: done.length,
        unfinished: jobs.length - done.length, housingsActivated: activated,
        avgHousings: counted.length ? r2(counted.reduce(function (n, j) { return n + j.housings; }, 0) / counted.length) : null,
        biggest: biggest, cycleDays: { avg: done.length ? r2(cycleSum / done.length) : null, fastest: fastest, slowest: slowest },
        permitShare: known.length ? r3(permits / known.length) : null, permitKnown: known.length, scope: scope,
        // Build 20: Jobs whose lines Design has shown, and reviewed Jobs with and without permits.
        lines: lines, permits: { needed: permits, none: known.length - permits } },
      // Build 19: this year's Special Jobs (engine state.special.count).
      special: Object.assign({}, state.special.count),
      stages: stages,
      clicks: clicks,
      // ability: an Issue ability chosen as the third card (Build 14); Second Look, Rollback and Fast Resubmit stay Risky.
      issues: { count: log.length, safe: log.filter(function (x) { return x.outcome.kind === 'safe'; }).length, risky: risky.length,
        ability: log.filter(function (x) { return x.outcome.kind === 'ability'; }).length,
        // Issues v2 (spec 5.3): covered by a card or upgrade, neither Safe nor Risky.
        covered: log.filter(function (x) { return x.outcome.kind === 'covered'; }).length,
        // Step 5: Jobs sent back by issues this year; odd: the fun issues seen in the whole run, of those there are (spec 1.5).
        sentBack: log.filter(landed).length,
        odd: { seen: (state.funEver || []).length, of: cfg.issues.templates.filter(function (t) { return t.kind === 'fun'; }).length },
        riskyBetter: risky.filter(function (x) { return x.outcome.success; }).length, riskyWorse: risky.filter(function (x) { return !x.outcome.success; }).length },
      perks: { log: Array.isArray(stats.perks) ? stats.perks.slice() : NOT_TRACKED, tokensEarned: earned,
        tokensSpent: (typeof state.yearStartTokens === 'number' ? state.yearStartTokens : cfg.rerolls.startTokens) + earned - state.tokens, oneShotsUsed: oneShots,
        loadout: state.equipped.map(function (c) { return { f: c.familyId, r: c.rarity }; }) },
      time: { visibleSec: visibleSec, runSecBySpeed: runSecBySpeed, pauses: pauses }
    };
  }

  // Structural check for a saved stats object (save validation).
  function validate(stats, config) {
    if (!live(stats)) return 'stats are missing';
    if (stats.sim !== NOT_TRACKED && !(live(stats.sim) && typeof stats.sim.ms === 'number' && live(stats.sim.stages) && live(stats.sim.runMsBySpeed))) return 'simulated-time stats are invalid';
    if (stats.perks !== NOT_TRACKED && !Array.isArray(stats.perks)) return 'the perk log is invalid';
    if (stats.input !== NOT_TRACKED) {
      const i = stats.input;
      if (!live(i) || !Array.isArray(i.perWeek) || i.perWeek.length !== config.months.length * config.weeksPerMonth ||
        !SOURCES.concat(['workMinutes', 'peakPerSecond', 'visibleMs', 'pauses']).every(function (k) { return typeof i[k] === 'number' && i[k] >= 0; })) return 'input stats are invalid';
    }
    return null;
  }

  // A run's custom settings in the player's words (a save keeps the Settings tab's edits as 'stage settings').
  function optionsText(list) { return list.map(function (o) { return o === 'stage settings' ? 'edited slots or speeds' : o; }).join(', '); }

  return { SPEED_NAMES: SPEED_NAMES, speedKey: speedKey, optionsText: optionsText, NOT_TRACKED: NOT_TRACKED, SOURCES: SOURCES, create: create, notTracked: notTracked, onStep: onStep, onClock: onClock, onPerk: onPerk,
    onFollowUp: onFollowUp, onVisible: onVisible, onPause: onPause, snapshot: snapshot, validate: validate };
});
