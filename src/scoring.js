// Fiscal Close - weekly settlement scoring. Pure functions, no DOM.
// Order: job-level effects (milestone credit, then same-hub pair) -> weekly multipliers -> round once.
// Stacking: each card applies once; multipliers from different cards multiply together.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.FiscalClose = root.FiscalClose || {}; root.FiscalClose.scoring = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Stable order: earliest clear first, then JB ID.
  function clearOrder(a, b) {
    if (a.clearedAtMs !== b.clearedAtMs) return a.clearedAtMs - b.clearedAtMs;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  // clearedJobs: [{id, name, hub, passings, clearedAtMs, milestoneCredits?: [{label, credit}]}]
  // cards: [{id, name, effects: [{type: 'pairBonus', mult} | {type: 'weeklyBonus', minJobs, mult}]}]
  function scoreWeek(clearedJobs, cards) {
    const ordered = clearedJobs.slice().sort(clearOrder);
    const lines = ordered.map(function (j) {
      const line = { jobId: j.id, name: j.name, hub: j.hub, raw: j.passings, credit: j.passings, bonuses: [] };
      (j.milestoneCredits || []).forEach(function (m) {
        line.credit += m.credit;
        line.bonuses.push({ label: m.label + ' +' + m.credit, applied: true });
      });
      return line;
    });
    const paired = new Set();
    const notApplied = [];

    cards.forEach(function (card) {
      card.effects.forEach(function (eff) {
        if (eff.type !== 'pairBonus') return;
        for (let i = 0; i < lines.length; i++) {
          if (paired.has(i)) continue;
          for (let k = i + 1; k < lines.length; k++) {
            if (paired.has(k) || lines[k].hub !== lines[i].hub) continue;
            [i, k].forEach(function (idx) {
              lines[idx].credit *= eff.mult;
              lines[idx].bonuses.push({ cardId: card.id, label: card.name + ' x' + eff.mult, applied: true });
            });
            paired.add(i); paired.add(k);
            return;
          }
        }
        notApplied.push({ cardId: card.id, label: card.name + ' x' + eff.mult, reason: 'no same-hub pair cleared' });
      });
    });

    const rawPassings = lines.reduce(function (s, l) { return s + l.raw; }, 0);
    const jobLevelCredit = lines.reduce(function (s, l) { return s + l.credit; }, 0);
    let weeklyCredit = jobLevelCredit;
    const weeklyBonuses = [];
    cards.forEach(function (card) {
      card.effects.forEach(function (eff) {
        if (eff.type !== 'weeklyBonus') return;
        const applied = lines.length >= eff.minJobs;
        if (applied) weeklyCredit *= eff.mult;
        weeklyBonuses.push({ cardId: card.id, label: card.name + ' x' + eff.mult, applied: applied,
          reason: applied ? lines.length + ' JBs cleared' : 'needs ' + eff.minJobs + '+ JBs, had ' + lines.length });
      });
    });

    const goalCredit = Math.round(weeklyCredit);
    return {
      lines: lines,
      rawPassings: rawPassings,
      jobLevelCredit: jobLevelCredit,
      weeklyBonuses: weeklyBonuses,
      notApplied: notApplied,
      bonusCredit: goalCredit - rawPassings,
      goalCredit: goalCredit
    };
  }

  return { scoreWeek: scoreWeek, clearOrder: clearOrder };
});
