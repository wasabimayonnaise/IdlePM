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

  function effectsCost(effects) {
    return effects.reduce(function (c, e) {
      if (e.type === 'addWork') return c + e.days * (e.scope === 'allHousings' ? 2 : 1);
      if (e.type === 'addLaterWork') return c + e.days;
      if (e.type === 'tempSlots') return c + e.days * 0.5;
      if (e.type === 'passingsPct') return c + 5;
      if (e.type === 'reworkTo') return c + e.days + 0.5;
      if (e.type === 'divert') return c + e.days * 0.6;
      return c;
    }, 0);
  }
  // 'cheap' issue policy: Safe cost vs Risky expected cost (chance-weighted); no peeking at the roll.
  function issueCost(o) {
    if (o.kind === 'risky') return o.chance * effectsCost(o.success.effects) + (1 - o.chance) * effectsCost(o.failure.effects);
    return effectsCost(o.effects);
  }

  const RANK = { S: 4, A: 3, B: 2, C: 1 };
  function draftGood(E, s) {
    const offers = s.draft.offered.map(function (c, i) { return { c: c, i: i, f: E.family(s, c.familyId) }; })
      .filter(function (o) { return o.f.category === 'stage' && THROUGHPUT.indexOf(o.f.mechanic) >= 0; })
      .sort(function (a, b) { return (THROUGHPUT.indexOf(a.f.mechanic) - THROUGHPUT.indexOf(b.f.mechanic)) || RANK[b.c.rarity] - RANK[a.c.rarity]; });
    const nextWeekOnly = s.draft.offered.findIndex(function (c) { return E.family(s, c.familyId).duration === 'nextWeek'; });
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
    const perm = f.duration === 'permanent';
    const weeks = perm ? Math.max(1, b.weeksLeft) : 1;
    if (f.category === 'fiscal') {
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
    const offers = s.draft.offered.map(function (c, i) { return { i: i, v: mixedValue(E, s, b, c), perm: E.family(s, c.familyId).duration === 'permanent' }; })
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
    const value = function () { return s.draft.offered.map(function (c, i) { return { i: i, v: mixedValue(E, s, b, c), perm: E.family(s, c.familyId).duration === 'permanent' }; }); };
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
  // issues: 'cheap' (lower estimated delay) | 'A'; opening: same names as cards.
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

  // opts.strategy: a PRESETS name (or opts.policy); opts.months: months to play (default 1);
  // opts.diagnostics: true to sample utilization/queues every 0.1 day of sim time (returned as result.diagnostics).
  function playMonth(E, config, opts) {
    const pol = opts.policy || PRESETS[opts.strategy || 'passive'];
    const s = E.newRun(config, { seed: opts.seed, seeds: opts.seeds, weekSeconds: 60 });
    openingPick(E, s, pol.opening);
    const weeks = (opts.months || 1) * s.config.weeksPerMonth;
    const diag = opts.diagnostics ? makeDiagnostics(s) : null;
    let t = 0;
    const log = [];
    const resolve = function (w) {
      const o = s.issue.options;
      const choice = pol.issues === 'cheap' ? (issueCost(o[1]) < issueCost(o[0]) ? 1 : 0) : 0;
      log.push('W' + w + ' ' + s.issue.templateId + ' ' + s.issue.jobId + ' -> ' + o[choice].label);
      E.resolveIssue(s, choice, t);
    };
    for (let w = 1; w <= weeks; w++) {
      if (pol.queue) manageQueues(E, s);
      E.startWeek(s, t);
      const step = E.dayMs(s) / 2;
      while (s.phase === 'running') {
        if (pol.queue) { E.pause(s, t); manageQueues(E, s); E.resume(s, t); }
        if (!diag) {
          t += step;
          E.syncClock(s, t);
          if (s.issue) resolve(w);
          continue;
        }
        // Same sim-time boundaries as above, split into 5 samples; an issue ends the step exactly as above.
        for (let k = 0; k < 5 && s.phase === 'running'; k++) {
          t += step / 5;
          E.syncClock(s, t);
          if (s.issue) { t += step - (k + 1) * step / 5; resolve(w); break; }
          sampleDiagnostics(E, s, diag);
        }
      }
      E.endWeek(s);
      if (s.phase === 'recap' && w < weeks) E.continueToNextMonth(s);
      if (s.phase === 'draft') DRAFTS[pol.cards](E, s);
    }
    return { state: s, log: log, diagnostics: diag };
  }
  function playRun(E, config, opts) { return playMonth(E, config, Object.assign({}, opts, { months: config.months.length })); }

  return { playMonth: playMonth, playRun: playRun, manageQueues: manageQueues, remainingWork: remainingWork, PRESETS: PRESETS };
});
