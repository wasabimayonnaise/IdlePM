// Idle PM - scripted players for balance checks and tests. Uses only the public engine API and a fake clock.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = factory();
  if (isNode) module.exports = api; else root.IdlePMAutoplay = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const THROUGHPUT = ['slots', 'speed', 'smallLane', 'kickoff', 'queueAging', 'hubStreak', 'reworkShield'];

  function remainingWork(job) {
    const units = job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; });
    return units.reduce(function (s, u) { return s + u.work - u.progress; }, 0);
  }

  // Passings per remaining work day (current stage + Construction/Activation still ahead), highest first.
  function density(job) {
    let ahead = 0;
    if (job.cur) ahead = job.work.construction.reduce(function (s, x) { return s + x; }, 0) + job.work.activation.reduce(function (s, x) { return s + x; }, 0);
    else if (job.stage === 'construction') ahead = job.work.activation.reduce(function (s, x) { return s + x; }, 0);
    return job.passings / (remainingWork(job) + ahead);
  }

  // Applied with Move to front, last-to-first, so the final queue matches the desired order.
  function manageQueues(E, s) {
    s.config.stages.forEach(function (st) {
      const desired = E.queueOrder(s, st.id).slice().sort(function (a, b) { return density(b) - density(a) || (a.id < b.id ? -1 : 1); });
      desired.reverse().forEach(function (j) { E.reorder(s, j.id, 'front'); });
    });
  }

  // What a workday is worth in each milestone, in Construction workdays (Issues v2, step 6b). Measured in Year 1 by giving
  // one milestone the same delay in every issue: Construction is the bottleneck (a day costs about 28 raw passings); a day
  // lost elsewhere is mostly made up while Jobs wait in the queues before Design and Construction.
  const DAY = { ce: 0.1, design: 0.25, permit: 0.1, construction: 1, activation: 0.1 };
  // An issue's effects in Construction workdays lost (spec 7, Issues v2): work as its days (on every housing or every active
  // Job it reaches) x its milestone's DAY; a slot loss as 0.9 of its days; a slow or stop as its days x the units being
  // worked on x 1.5 x the speed lost; lost passings as |pct|/100 x the Job's passings / 28; a send-back as its real redo
  // (Design and Permitting work; from Permitting, the progress lost) plus a short wait; a bonus as -amount/100.
  function effectsCost(E, s, issue, effects) {
    const job = issue.jobId ? E.jobById(s, issue.jobId) : null;
    const actives = function (st) { return E.stageJobs(s, st).filter(function (j) { return E.activeCount(j) > 0; }); };
    const units = function (st) { return actives(st).reduce(function (n, j) { return n + E.activeCount(j); }, 0); };
    const w8 = function (st) { return DAY[st] === undefined ? 1 : DAY[st]; }, here = w8(issue.stage);
    const later = function (st) { return w8(st) * 0.7; }; // further down the line: partly absorbed on the way there
    const open = function (j) { return j && j.h ? j.h.filter(function (h) { return !h.done; }).length : 1; };
    const days = function (e) { return e.days === 'week' ? Math.max(0, 5 * (1 - s.simMs / E.weekMs(s))) : e.days; };
    return effects.reduce(function (c, e) {
      switch (e.type) {
        case 'delay': case 'other': return c + e.days * here;
        case 'everyHousing': return c + e.days * open(job) * here;
        case 'later': return e.stage === 'permit' && job && job.permitRequired === false ? c : c + e.days * (e.perHousing && job ? (e.stage === issue.stage ? open(job) : job.housings) : 1) * later(e.stage); // no permit: never there
        case 'every': return c + actives(issue.stage).reduce(function (n, j) {
          return n + e.days * (e.carry === 'everyHousing' ? open(j) : e.carry === 'later' && e.perHousing ? j.housings : 1);
        }, 0) * (e.carry === 'later' ? later(e.stage) : here);
        case 'slot': return c + e.days * 0.9 * Math.abs(e.add) * (e.stage && e.stage !== issue.stage ? later(e.stage) : here);
        case 'slow': return c + days(e) * units(e.stage || issue.stage) * 1.5 * e.pct / 100 * w8(e.stage || issue.stage);
        case 'stop': return c + days(e) * units(e.stage || issue.stage) * 1.5 * w8(e.stage || issue.stage);
        case 'passings': return job ? c - e.pct / 100 * job.passings / 28 : c;
        case 'sendBack': {
          if (!job) return c;
          const w = E.sendBackWork(s, job, e, !issue.tenths);
          const lost = w.from === 'permit' && job.cur ? job.cur.progress * (1 - (w.keep || 0)) : 0;
          return c + (w.design || 0) * DAY.design + (w.permit || 0) * DAY.permit + lost * DAY.permit + 0.1;
        }
        case 'bonus': return c - (typeof e.amount === 'number' ? e.amount : (s.config.issues.bonus || {})[e.size] || 0) / 100;
        default: return c;
      }
    }, 0);
  }
  // 'cheap' issue policy: Safe cost vs Risky expected cost (chance-weighted); no peeking at the roll.
  function issueCost(E, s, o) {
    const i = s.issue;
    if (o.kind === 'risky') return o.chance * effectsCost(E, s, i, o.success.effects) + (1 - o.chance) * effectsCost(E, s, i, o.failure.effects);
    return effectsCost(E, s, i, o.effects);
  }
  // The choice on the open issue, in every milestone alike: 'cheap' weighs Risky (its chance x a win's cost, bonus
  // included, plus the rest x a loss's cost) against Safe and takes the lower; 'risky' always Risky; anything else always
  // Safe. A covered issue has one card, so there is nothing to weigh.
  function issueChoice(E, s, how) {
    const o = s.issue.options;
    if (s.issue.covered || !o[1]) return 0;
    if (how === 'risky') return 1;
    return how === 'cheap' && issueCost(E, s, o[1]) < issueCost(E, s, o[0]) ? 1 : 0;
  }

  const RANK = { S: 4, A: 3, B: 2, C: 1 };
  function draftGood(E, s) {
    const offers = s.draft.offered.map(function (c, i) { return { c: c, i: i, f: E.family(s, c.familyId) }; })
      .filter(function (o) { return o.f.kind !== 'fiscal' && THROUGHPUT.indexOf(o.f.mechanic) >= 0; })
      .sort(function (a, b) { return (THROUGHPUT.indexOf(a.f.mechanic) - THROUGHPUT.indexOf(b.f.mechanic)) || RANK[b.c.rarity] - RANK[a.c.rarity]; });
    const nextWeekOnly = s.draft.offered.findIndex(function (c) { return E.family(s, c.familyId).kind === 'week'; });
    let idx = offers.length ? offers[0].i : (nextWeekOnly >= 0 ? nextWeekOnly : 0);
    return E.pickCard(s, idx, weakestPerk(s));
  }
  function weakestPerk(s) {
    if (!s.equipped.length) return undefined;
    return s.equipped.slice().sort(function (a, b) { return (RANK[a.rarity] || 0) - (RANK[b.rarity] || 0); })[0].familyId;
  }
  function draftPassive(E, s) {
    return E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined);
  }
  function openingPick(E, s, mode) {
    if (s.phase !== 'opening') return;
    let idx = 0;
    if (mode === 'throughput') {
      idx = s.opening.offered.map(function (c, i) { return { i: i, m: E.family(s, c.familyId).mechanic, r: RANK[c.rarity] }; })
        .sort(function (a, b) { return THROUGHPUT.indexOf(a.m) - THROUGHPUT.indexOf(b.m) || b.r - a.r; })[0].i;
    } else if (mode === 'mixed') {
      const b = boardStats(E, s);
      idx = bestIndex(s.opening.offered.map(function (c) { return mixedValue(E, s, b, c); }));
    }
    E.pickOpening(s, idx);
  }

  // ---------- mixed card policy ----------
  // Values every card in "passings over the rest of the run" using only the current board and settled history:
  // - Bottleneck = stage with the highest (active + queued units) / slots right now; throughput cards on it count
  //   fully, on other stages at 25%.
  // - speed/smallLane/queueAging/hubStreak scale recent weekly raw passings by the bonus (with fixed shares for
  //   conditional ones); slots and kickoff are one-week effects; reworkShield is valued as minor.
  // - milestoneCredit pays per multi-housing Job that recently cleared; Strong Finish pays only if recent weeks
  //   cleared 3+ Jobs; Same Hub pays ~one average Job per week if a same-hub pair cleared recently.
  //   Since Build 12 these cards pay bonus passings, which never count towards a goal. The policy still values them as
  //   it valued their Build 11 goal credit (sign-offs at a quarter of today's value, the Fiscal Close shares as the old
  //   multipliers), so its decisions, and the balance fixtures built on them, stay exactly as before. Revisit when the
  //   bonus bank can be spent.
  // - Permanent values cover the remaining weeks (capped at 8). When perks are full, a permanent card must beat
  //   the weakest equipped perk's value; otherwise the best next-week card is taken.
  function boardStats(E, s) {
    const recent = s.settlements.slice(-2);
    const lines = recent.reduce(function (a, x) { return a.concat(x.lines); }, []);
    const raw = recent.length ? recent.reduce(function (a, x) { return a + x.rawPassings; }, 0) / recent.length : 450;
    const jobsPerWeek = recent.length ? lines.length / recent.length : 2.5;
    const live = s.jobs.filter(function (j) { return j.stage !== 'cleared'; });
    const pressure = {};
    s.config.stages.forEach(function (st) {
      const units = E.stageJobs(s, st.id).reduce(function (a, j) { return a + E.activeCount(j) + E.queuedCount(j); }, 0);
      pressure[st.id] = units / Math.max(1, E.stageSlots(s, st.id));
    });
    const bottleneck = Object.keys(pressure).sort(function (a, b) { return pressure[b] - pressure[a]; })[0];
    return {
      raw: raw, jobsPerWeek: jobsPerWeek,
      avgJob: lines.length ? lines.reduce(function (a, l) { return a + l.raw; }, 0) / lines.length : 110,
      pairSeen: recent.some(function (x) { const hubs = x.lines.map(function (l) { return l.hub; }); return hubs.some(function (h, i) { return hubs.indexOf(h) !== i; }); }),
      multiShare: lines.length ? lines.filter(function (l) { const j = E.jobById(s, l.jobId); return j && j.housings >= 2; }).length / lines.length : 0.5,
      singleShare: live.length ? live.filter(function (j) { return j.housings === 1; }).length / live.length : 0.3,
      bottleneck: bottleneck,
      weeksLeft: Math.min(8, E.totalWeeks(s) - s.week)
    };
  }
  function mixedValue(E, s, b, card) {
    const f = E.family(s, card.familyId);
    const perm = f.kind !== 'week';
    const weeks = perm ? Math.max(1, b.weeksLeft) : 1;
    if (f.kind === 'fiscal') {
      const eff = f.effects[0];
      if (eff.type === 'weeklyBonus') return b.jobsPerWeek >= eff.minJobs ? eff.share * b.raw * weeks : 0;
      if (eff.type === 'pairBonus') return b.pairSeen ? eff.share * 2 * b.avgJob * weeks : 0;
      return 0;
    }
    const v = f.tiers[card.rarity];
    const w = f.stage === b.bottleneck ? 1 : 0.25;
    switch (f.mechanic) {
      case 'speed': return v / 100 * b.raw * w * weeks;
      case 'smallLane': return v / 100 * b.singleShare * b.raw * w * weeks;
      case 'queueAging': return v / 100 * 0.5 * b.raw * w * weeks;
      case 'hubStreak': return v / 100 * 0.3 * b.raw * w * weeks;
      case 'slots': return v / Math.max(1, E.stageSlots(s, f.stage)) * 0.5 * b.raw * w;
      case 'kickoff': return v / 100 * 0.4 * b.raw * w;
      case 'reworkShield': return v / 100 * 0.05 * b.raw * weeks;
      case 'milestoneCredit': return v / 4 * b.jobsPerWeek * b.multiShare * weeks;
      default: return 0;
    }
  }
  function bestIndex(values) { return values.reduce(function (bi, v, i, a) { return v > a[bi] ? i : bi; }, 0); }
  function draftMixed(E, s) {
    const b = boardStats(E, s);
    const offers = s.draft.offered.map(function (c, i) { return { i: i, v: mixedValue(E, s, b, c), perm: E.family(s, c.familyId).kind !== 'week' }; })
      .sort(function (x, y) { return y.v - x.v || x.i - y.i; });
    const full = s.equipped.length >= s.config.maxPermanentPerks;
    if (!full) return E.pickCard(s, offers[0].i);
    const weakest = s.equipped.map(function (c) { return { id: c.familyId, v: mixedValue(E, s, b, c) }; }).sort(function (x, y) { return x.v - y.v; })[0];
    const choice = offers.find(function (o) { return !o.perm || o.v > weakest.v; }) || offers[0];
    return E.pickCard(s, choice.i, weakest.id);
  }

  // mixed-plus = mixed valuation plus the new draft actions, using only the current board:
  // 1. Reroll (once, if a token is banked) when the best offer is worth less than 25% of a recent week's raw passings.
  // 2. Upgrade gain = value(next tier) - value(current tier) for each eligible equipped perk.
  // 3. With free slots: take the best offer unless the best upgrade gain is larger.
  // 4. With four perks: compare a permanent replacement (offer value - weakest perk value), a next-week card (its value),
  //    and the best upgrade gain; take the largest positive one, otherwise Skip Draft.
  function draftMixedPlus(E, s) {
    let b = boardStats(E, s);
    const value = function () { return s.draft.offered.map(function (c, i) { return { i: i, v: mixedValue(E, s, b, c), perm: E.family(s, c.familyId).kind !== 'week' }; }); };
    let offers = value();
    if (s.tokens > 0 && !s.draft.rerolled && Math.max.apply(null, offers.map(function (o) { return o.v; })) < 0.25 * b.raw) {
      if (E.rerollDraft(s).ok) { b = boardStats(E, s); offers = value(); }
    }
    const upgrades = (s.tokens >= s.config.rerolls.upgradeCost ? E.upgradeOptions(s) : []).map(function (c) {
      return { id: c.familyId, gain: mixedValue(E, s, b, { familyId: c.familyId, rarity: E.nextRarity(c.rarity) }) - mixedValue(E, s, b, c) };
    }).sort(function (x, y) { return y.gain - x.gain; });
    const bestUp = upgrades[0] || null;
    offers.sort(function (x, y) { return y.v - x.v || x.i - y.i; });
    const full = s.equipped.length >= s.config.maxPermanentPerks;
    if (!full) {
      if (bestUp && bestUp.gain > offers[0].v) return E.upgradePerk(s, bestUp.id);
      return E.pickCard(s, offers[0].i);
    }
    const weakest = s.equipped.map(function (c) { return { id: c.familyId, v: mixedValue(E, s, b, c) }; }).sort(function (x, y) { return x.v - y.v; })[0];
    const moves = offers.map(function (o) { return { kind: 'take', i: o.i, gain: o.perm ? o.v - weakest.v : o.v }; });
    if (bestUp) moves.push({ kind: 'upgrade', id: bestUp.id, gain: bestUp.gain });
    moves.sort(function (x, y) { return y.gain - x.gain; });
    const m = moves[0];
    if (!m || m.gain <= 0) return E.skipDraft(s);
    return m.kind === 'upgrade' ? E.upgradePerk(s, m.id) : E.pickCard(s, m.i, weakest.id);
  }

  // ---------- diagnostics (read-only sampling of sim time; never changes the run) ----------
  function makeDiagnostics(s) {
    const d = { stages: {}, months: [], waitsSeen: {} };
    s.config.stages.forEach(function (st) { d.stages[st.id] = { samples: 0, active: 0, slots: 0, full: 0, queued: 0, waits: [] }; });
    return d;
  }
  function sampleDiagnostics(E, s, d) {
    const month = Math.floor((s.week - 1) / s.config.weeksPerMonth);
    const nowAbs = (s.week - 1) * E.weekMs(s) + s.simMs;
    if (!d.months[month]) {
      d.months[month] = {};
      s.config.stages.forEach(function (st) { d.months[month][st.id] = { samples: 0, active: 0, slots: 0, full: 0, queued: 0, waits: [] }; });
    }
    s.config.stages.forEach(function (st) {
      const jobs = E.stageJobs(s, st.id);
      const active = jobs.reduce(function (a, j) { return a + E.activeCount(j); }, 0);
      const queued = jobs.reduce(function (a, j) { return a + E.queuedCount(j); }, 0);
      const slots = E.stageSlots(s, st.id);
      [d.stages[st.id], d.months[month][st.id]].forEach(function (b) {
        b.samples++; b.active += active; b.slots += slots; b.queued += queued; if (active >= slots && queued > 0) b.full++;
      });
      jobs.forEach(function (j) {
        const key = j.id + '|' + st.id + '|' + j.enteredAbs;
        if (E.activeCount(j) > 0 && !d.waitsSeen[key]) {
          d.waitsSeen[key] = true;
          const wait = (nowAbs - j.enteredAbs) / E.dayMs(s);
          d.stages[st.id].waits.push(wait); d.months[month][st.id].waits.push(wait);
        }
      });
    });
  }

  // ---------- policies ----------
  // queue: re-sort every queue by value density every half day (paused); cards: 'throughput' | 'first' | 'mixed';
  // issues: 'cheap' (lower estimated delay) | 'A' (always Safe) | 'risky' (always Risky), or opts.issues for one run; opening:
  // same names as cards.
  const PRESETS = {
    good: { queue: true, cards: 'throughput', issues: 'cheap', opening: 'throughput' },
    passive: { queue: false, cards: 'first', issues: 'A', opening: 'first' },
    'throughput-queue': { queue: true, cards: 'throughput', issues: 'cheap', opening: 'throughput' },
    'throughput-noqueue': { queue: false, cards: 'throughput', issues: 'cheap', opening: 'throughput' },
    'mixed-queue': { queue: true, cards: 'mixed', issues: 'cheap', opening: 'mixed' },
    'mixed-noqueue': { queue: false, cards: 'mixed', issues: 'cheap', opening: 'mixed' },
    'mixed-plus': { queue: true, cards: 'mixed-plus', issues: 'cheap', opening: 'mixed' }
  };
  const DRAFTS = { throughput: draftGood, first: draftPassive, mixed: draftMixed, 'mixed-plus': draftMixedPlus };

  // ---------- tech tree buying (opt-in: opts.tree) ----------
  // 'progress': at each quarter close, while the bank allows, buy the cheapest unlock that can be bought, counting an
  // unlock that continues a line already started (its line owns something) at 0.7 of its cost, so the player keeps
  // building lines rather than opening every milestone. Returns the unlocks bought, in order.
  // 'abilities' (Build 14): until three abilities are owned, save up for the ability triangle whose unowned chain (the
  // unlocks it needs, upgrades to their cap) costs least, buying that chain from its root; then as 'progress'.
  // 'pad' (Build 21): first the way to Intake Calls, saving up for it (clickFor then uses the pad); then as 'progress'.
  function abilityTarget(E, s) {
    const T = E.tree;
    let best = null;
    T.nodes().forEach(function (n) {
      if (n.effect.type !== 'ability' || T.owned(s, n.id)) return;
      const chain = [];
      for (let m = n; m && !T.owned(s, m.id); m = m.needs ? T.node(m.needs) : null) chain.unshift(m);
      const total = chain.reduce(function (a, m) { return a + (T.cost(s, m.id) || 0) * (m.kind === 'upgrade' ? Math.max(1, T.cap(s, m.id) - T.level(s, m.id)) : 1); }, 0);
      if (!best || total < best.total) best = { chain: chain, total: total };
    });
    return best;
  }
  const PAD_WAY = ['ce-start', 'ce-load-study-templates', 'ce-intake-calls'];
  const HOLD_WAY = ['construction-start', 'construction-tool-trailer', 'construction-foreman-calls', 'construction-steady-hand'];
  function buyTree(E, s, mode) {
    const T = E.tree, bought = [];
    if (!E.treeWindow(s).open) return bought;
    while (mode === 'abilities' && T.nodes().filter(function (n) { return n.effect.type === 'ability' && T.owned(s, n.id); }).length < 3) {
      const t = abilityTarget(E, s);
      if (!t) break;
      const id = t.chain[0].id;
      if (!T.canBuy(s, id).ok) return bought; // save up for it
      const r = E.buyUnlock(s, id);
      if (!r.ok) return bought;
      bought.push({ id: id, cost: r.cost, level: r.level });
    }
    // 'pad': Intake Calls first; 'hold' (Build 22): then the way to Steady Hand too, or that alone ('holdOnly').
    const way = mode === 'holdOnly' ? HOLD_WAY : mode === 'hold' ? PAD_WAY.concat(HOLD_WAY) : mode === 'pad' ? PAD_WAY : [];
    while (way.some(function (x) { return !T.owned(s, x); })) {
      const id = way.find(function (x) { return !T.owned(s, x); }), r = E.buyUnlock(s, id);
      if (!r.ok) return bought; // save up for it
      bought.push({ id: id, cost: r.cost, level: r.level });
    }
    for (;;) {
      let best = null;
      T.nodes().forEach(function (n) {
        const c = T.canBuy(s, n.id);
        if (!c.ok) return;
        const started = n.line !== null && T.nodes(n.stage).some(function (m) { return m.line === n.line && T.owned(s, m.id); });
        const score = c.cost * (started ? 0.7 : 1);
        if (!best || score < best.score) best = { id: n.id, score: score };
      });
      if (!best) break;
      const r = E.buyUnlock(s, best.id);
      if (!r.ok) break;
      bought.push({ id: best.id, cost: r.cost, level: r.level });
    }
    return bought;
  }

  // opts.strategy: a PRESETS name (or opts.policy); opts.months: months to play (default 1);
  // opts.diagnostics: true to sample utilization/queues every 0.1 day of sim time (returned as result.diagnostics).
  // opts.tree: 'progress' (or 'abilities', 'pad') to buy from the tech tree at each quarter close (buyTree); result.closes lists each close:
  //   { year, quarter, bankBefore, bankAfter, bought }. opts.years (playYears): years to play while each is won.
  // opts.abilities (Build 14): use the abilities the tree equips (Instants as soon as they can fire, Issue abilities when
  // ready, After-a-loss abilities on every held loss); without it held losses are accepted.
  // Build 19, opts.clicks: hits a second (real seconds; the scripts play at the slow speed, and a steady pace does the same per
  // game week at every speed). They go to a running Rework, else to the active Escalation, else to the active Golden Job;
  // normal Jobs get none, so a run differs from one without clicks only through its Special Jobs.
  function hitFor(E, s, ctx, ms, clicks) {
    for (let left = ms; left > 1e-6 && s.phase === 'running' && !s.issue; left -= 1000) {
      ctx.t += Math.min(1000, left);
      E.syncClock(s, ctx.t);
      ctx.owed = (ctx.owed || 0) + clicks * Math.min(1000, left) / 1000;
      for (; ctx.owed >= 1; ctx.owed--) {
        if (s.phase !== 'running' || s.issue) return;
        if (E.reworkView(s)) { E.hitRework(s, ctx.t); continue; }
        const up = s.jobs.filter(function (j) { return j.special && j.stage !== 'cleared' && E.followUpView(s, j.id).available; });
        const j = up.find(function (x) { return x.special === 'escalation'; }) || up[0];
        if (j) E.followUp(s, j.id, ctx.t, j.stage);
      }
    }
  }
  // 19.0 step 6, opts.clicker: a name in CLICKERS (or such an object): a player who clicks all year, Special Jobs or not, so runs
  // with and without them compare. rate: clicks a second. special: the share of the time spent on the Special Jobs (an
  // Escalation first, then a Golden Job; without one, on a normal Job); other: the share spent on normal Jobs only; the rest
  // of the time they don't click. The time goes in spells of 2 to 6 seconds. A Rework gets every click until it is over
  // (away: true: only in the time for Special Jobs), once found: `find` ms after it is up and after each dash.
  const CLICKERS = {
    steady: { rate: 4, special: 1, other: 0, find: 400 },
    distracted: { rate: 4, special: 0.5, other: 0.25, find: 600 },
    // Build 22: the distracted player with Steady Hand (hold: the share of the spells in which, whenever there is no Special Job
    // to click, they hold a normal Job instead; the other spells are the distracted player's). When the held Job leaves, they
    // press the next one `find` ms later, unless Next in Line moves on by itself.
    holding: { rate: 4, special: 0.5, other: 0.25, find: 600, hold: 0.6 }
  };
  const DASH = { every: 4, ms: 320 }; // src/rework.js
  function clickFor(E, s, ctx, ms, who) {
    const step = 1000 / who.rate, r = ctx.clicker = ctx.clicker || { seed: (ctx.seed * 7919 + 17) % 2147483647 || 1, until: 0, on: 'special', rework: 0, at: 0, owed: 0 };
    const rand = function () { r.seed = (r.seed * 16807) % 2147483647; return r.seed / 2147483647; };
    for (r.owed += ms; r.owed >= step - 1e-6 && s.phase === 'running' && !s.issue; r.owed -= step) {
      ctx.t += step;
      E.syncClock(s, ctx.t);
      if (s.phase !== 'running' || s.issue) return;
      if (ctx.t >= r.until) { const x = rand(); r.on = x < who.special ? 'special' : x < who.special + who.other ? 'other' : 'none'; r.until = ctx.t + 2000 + 4000 * rand(); if (who.hold) r.holds = rand() < who.hold; }
      const w = E.reworkView(s);
      if (w) {
        if (r.rework !== s.special.count.reworks) { r.rework = s.special.count.reworks; r.at = ctx.t + w.riseMs + who.find; }
        if (ctx.t < r.at || (who.away && r.on !== 'special')) continue;
        const h = E.hitRework(s, ctx.t);
        if (h.ok && h.left % DASH.every === 0) r.at = ctx.t + DASH.ms + who.find;
        continue;
      }
      if (who.hold && holdFor(E, s, ctx, r, who, step)) continue;
      if (r.on === 'none') continue;
      // A Special Job while it can be clicked; else the normal Job of the last click, or a new one: the most passings.
      const can = function (j) { return j.stage !== 'cleared' && E.followUpView(s, j.id).available; };
      let job = null;
      if (r.on === 'special') { const sp = s.jobs.filter(function (j) { return j.special && can(j); }); job = sp.find(function (j) { return j.special === 'escalation'; }) || sp[0]; }
      // Capacity Engineering stands empty and the "Bring in a Job" pad has a Job left: that first (Build 21).
      if (!job) { const pad = E.padView(s); if (pad && pad.left) { E.padClick(s, ctx.t); continue; } }
      if (!job && r.last) { job = E.jobById(s, r.last); if (!job || job.special || !can(job)) job = null; }
      if (!job) job = s.jobs.filter(function (j) { return !j.special && can(j); }).sort(function (a, b) { return b.passings - a.passings || (a.id < b.id ? -1 : 1); })[0];
      r.last = job && !job.special ? job.id : r.last;
      if (job) E.followUp(s, job.id, ctx.t, job.stage);
    }
  }
  // One step of a holding spell: true when the time went into holding. A press is a click by hand; after the wait the held clicks
  // follow at Steady Hand's pace. A Special Job to click and an open "Bring in a Job" pad come first.
  function holdFor(E, s, ctx, r, who, step) {
    const rules = r.holds && E.holdRules(s);
    if (!rules) { r.held = null; return false; }
    const can = function (j) { return j.stage !== 'cleared' && E.heldState(s, j.id, j.stage) === 'work'; }, pad = E.padView(s);
    if (r.on !== 'none' && ((pad && pad.left) || (r.on === 'special' && s.jobs.some(function (j) { return j.special && !can(j) && E.followUpView(s, j.id).available; })))) { r.held = null; return false; }
    let h = r.held;
    if (h && E.heldState(s, h.id, h.stage) === 'gone') {
      const next = rules.next && E.nextToHold(s, h.stage);
      if (next) h.id = next.id; else { h = null; r.again = ctx.t + who.find; }
    }
    if (!h) {
      r.held = null;
      if (ctx.t < (r.again || 0)) return true;
      const j = s.jobs.filter(can).sort(function (a, b) { return b.passings - a.passings || (a.id < b.id ? -1 : 1); })[0];
      if (!j) return true;
      r.held = { id: j.id, stage: j.stage, from: ctx.t + rules.waitMs, owed: 1 }; r.last = j.id; r.stats = r.stats || { held: 0, presses: 0 }; r.stats.presses++;
      E.followUp(s, j.id, ctx.t, j.stage);
      return true;
    }
    r.held = h;
    r.stats.ms = (r.stats.ms || 0) + step;
    if (ctx.t < h.from) return true;
    for (h.owed += rules.perSecond * step / 1000; h.owed >= 1; h.owed--) if (E.heldClick(s, h.id, ctx.t, h.stage).ok) r.stats.held++;
    return true;
  }
  function playWeeks(E, s, pol, opts, weeks, ctx) {
    const diag = ctx.diag;
    // Build 14: an equipped Issue ability that is ready is taken (opts.abilities); a held result (a Risky loss an After-a-loss
    // ability covers) is answered with the ability (opts.abilities) or accepted.
    const resolve = function (w) {
      const o = s.issue.options, ab = opts.abilities && E.issueAbility ? E.issueAbility(s) : null;
      const choice = ab && ab.ready ? 2 : issueChoice(E, s, opts.issues || pol.issues);
      ctx.log.push('W' + w + ' ' + s.issue.templateId + ' ' + s.issue.jobId + ' -> ' + (choice === 2 ? ab.name : o[choice].label));
      const r = E.resolveIssue(s, choice, ctx.t);
      if (r.pending) { if (opts.abilities) E.useLossAbility(s, ctx.t); else E.acceptResult(s, ctx.t); }
      if (s.issue) throw new Error('autoplay: the issue on ' + s.issue.jobId + ' is still open');
    };
    // Build 14 (opts.abilities): fire every equipped Instant or Armed ability as soon as it can fire.
    const fire = function () {
      if (!opts.abilities || !s.abilities) return;
      s.abilities.slots.forEach(function (id) { if (id && E.abilityCheck(s, id).ok) E.fireAbility(s, id); });
    };
    for (let w = 1; w <= weeks; w++) {
      if (opts.beforeWeek) opts.beforeWeek(s, ctx, w);
      if (pol.queue) manageQueues(E, s);
      E.startWeek(s, ctx.t);
      const step = E.dayMs(s) / 2;
      while (s.phase === 'running') {
        if (pol.queue) { E.pause(s, ctx.t); manageQueues(E, s); E.resume(s, ctx.t); }
        if (!diag) {
          fire();
          if (opts.clicker) clickFor(E, s, ctx, step, CLICKERS[opts.clicker] || opts.clicker);
          else if (opts.clicks) hitFor(E, s, ctx, step, opts.clicks);
          else { ctx.t += step; E.syncClock(s, ctx.t); }
          if (s.issue) resolve(w);
          continue;
        }
        // Same sim-time boundaries as above, split into 5 samples; an issue ends the step exactly as above.
        for (let k = 0; k < 5 && s.phase === 'running'; k++) {
          ctx.t += step / 5;
          E.syncClock(s, ctx.t);
          if (s.issue) { ctx.t += step - (k + 1) * step / 5; resolve(w); break; }
          sampleDiagnostics(E, s, diag);
        }
      }
      E.endWeek(s);
      if (opts.afterEndWeek) opts.afterEndWeek(s, ctx, w);
      if (s.phase === 'recap' && w < weeks) E.continueToNextMonth(s);
      if (s.phase === 'draft') DRAFTS[pol.cards](E, s);
      if (opts.tree) treeClose(E, s, ctx, opts.tree);
    }
  }
  // One week as playWeeks plays it, without abilities or diagnostics: tests/sim-cards.js replays a week with one card
  // taken out to see whether the card did anything (it checks each run that an empty replay gives the same week).
  // opts.beforeWeek(s, ctx, w) and opts.afterEndWeek(s, ctx, w), in playWeeks, are its hooks; nothing else uses them.
  function playOneWeek(E, s, pol, opts, ctx) {
    const resolve = function () {
      const o = s.issue.options, ab = opts.abilities && E.issueAbility ? E.issueAbility(s) : null;
      const choice = ab && ab.ready ? 2 : issueChoice(E, s, opts.issues || pol.issues);
      const r = E.resolveIssue(s, choice, ctx.t);
      if (r.pending) { if (opts.abilities) E.useLossAbility(s, ctx.t); else E.acceptResult(s, ctx.t); }
    };
    if (pol.queue) manageQueues(E, s);
    E.startWeek(s, ctx.t);
    const step = E.dayMs(s) / 2;
    while (s.phase === 'running') {
      if (pol.queue) { E.pause(s, ctx.t); manageQueues(E, s); E.resume(s, ctx.t); }
      ctx.t += step;
      E.syncClock(s, ctx.t);
      if (s.issue) resolve();
    }
    E.endWeek(s);
  }
  function treeClose(E, s, ctx, mode) {
    const win = E.treeWindow(s);
    if (!win.open) return;
    const before = s.bonusBank, bought = buyTree(E, s, mode);
    ctx.closes.push({ year: s.year, quarter: win.quarter, bankBefore: Math.round(before), bankAfter: Math.round(s.bonusBank), bought: bought });
  }
  function playMonth(E, config, opts) {
    const pol = opts.policy || PRESETS[opts.strategy || 'passive'];
    const s = E.newRun(config, { seed: opts.seed, seeds: opts.seeds });
    openingPick(E, s, pol.opening);
    if (opts.setup) opts.setup(s);
    const ctx = { t: 0, log: [], closes: [], seed: opts.seed || 1, diag: opts.diagnostics ? makeDiagnostics(s) : null };
    playWeeks(E, s, pol, opts, (opts.months || 1) * s.config.weeksPerMonth, ctx);
    return { state: s, log: ctx.log, diagnostics: ctx.diag, closes: ctx.closes };
  }
  function playRun(E, config, opts) { return playMonth(E, config, Object.assign({}, opts, { months: config.months.length })); }
  // Whole years of one Project: after a won year, the tree's Q4 close (opts.tree), Start Year N+1 and its opening pick.
  function playYears(E, config, opts) {
    const pol = opts.policy || PRESETS[opts.strategy || 'passive'];
    // opts.resume: the { state, ctx, years } an opts.afterYear hook was given after a won year, to play on from there.
    const from = opts.resume, s = from ? from.state : E.newRun(config, { seed: opts.seed, seeds: opts.seeds });
    if (opts.setup && !from) opts.setup(s); // a test's own starting state (e.g. abilities owned from the start)
    const ctx = from ? from.ctx : { t: 0, log: [], closes: [], diag: null, seed: opts.seed || 1 }, years = from ? from.years : [];
    if (from) E.startNextYear(s);
    for (let y = years.length + 1; y <= (opts.years || 1); y++) {
      openingPick(E, s, pol.opening);
      playWeeks(E, s, pol, opts, config.months.length * s.config.weeksPerMonth, ctx);
      const won = E.fiscalYearView(s).won;
      years.push({ year: s.year, won: won, raw: E.fiscalYearView(s).raw, goal: E.fiscalYearView(s).target });
      if (opts.afterYear) opts.afterYear({ state: s, ctx: ctx, years: years });
      if (!won || y === opts.years) break;
      E.startNextYear(s); // the Q4 close already ran in playWeeks (week 48, from the year result)
    }
    return { state: s, log: ctx.log, closes: ctx.closes, years: years };
  }

  return { CLICKERS: CLICKERS, playOneWeek: playOneWeek, playMonth: playMonth, playRun: playRun, playYears: playYears, buyTree: buyTree, manageQueues: manageQueues, remainingWork: remainingWork, effectsCost: effectsCost, issueCost: issueCost, issueChoice: issueChoice, PRESETS: PRESETS };
});
