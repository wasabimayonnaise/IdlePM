// Idle PM - weekly settlement scoring. Pure functions, no DOM.
// Raw passings are the cleared Jobs' passings, nothing else. Bonus passings are paid on top and never change raw:
// sign-off cards (per Job, recorded when the Job finished that milestone), then the Fiscal Close cards (a same-hub pair,
// then the whole week). Each card applies once and each payout is rounded once.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.scoring = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Stable order: earliest clear first, then Job ID.
  function clearOrder(a, b) {
    if (a.clearedAtMs !== b.clearedAtMs) return a.clearedAtMs - b.clearedAtMs;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  // clearedJobs: [{id, name, hub, passings, clearedAtMs, extraRaw?, signOffs?: [{label, bonus, tree?}]}]
  // cards: [{id, name, effects: [{type: 'pairBonus', share} | {type: 'weeklyBonus', minJobs, share} | {type: 'bigJob',
  // minHousings, share} | {type: 'hatTrick', minJobs, share}]} (clearedJobs carry housings for bigJob)
  // Line bonuses: { kind: 'signOff'|'pair'|'fiscal'|'tree', label, amount }. Weekly bonuses: { cardId, label, applied, amount, reason }.
  // opts.clearWeight (cards v2 rule 17): each cleared Job counts this many clears against "N+ clears" (2 at 1.5 count as 3),
  // and (17.0 step 6, Customer Callback) its passings count that many times in the cards' percentage payouts.
  function scoreWeek(clearedJobs, cards, opts) {
    const weight = opts && opts.clearWeight > 0 ? opts.clearWeight : 1;
    const ordered = clearedJobs.slice().sort(clearOrder);
    const lines = ordered.map(function (j) {
      const line = { jobId: j.id, name: j.name, hub: j.hub, raw: j.passings, bonus: 0, bonuses: [] };
      // Tech tree raw-passings upgrades: extra raw passings fixed when the Job cleared (treeRaw shows how many).
      if (j.extraRaw) { line.raw += j.extraRaw; line.treeRaw = j.extraRaw; }
      if (j.jackpot) line.jackpot = j.jackpot; // Mina's part of it, in % (26.1)
      (j.signOffs || []).forEach(function (m) {
        line.bonus += m.bonus;
        line.bonuses.push({ kind: m.tree ? 'tree' : 'signOff', label: m.label + ' +' + m.bonus, amount: m.bonus });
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
            // The pair's bonus is rounded once on its combined passings, then split: the first Job gets its own share
            // rounded, the second the rest, so the two lines add up to the pair's bonus exactly.
            const total = Math.round((lines[i].raw + lines[k].raw) * eff.share * weight);
            const first = Math.min(total, Math.round(lines[i].raw * eff.share * weight));
            [[i, first], [k, total - first]].forEach(function (p) {
              lines[p[0]].bonus += p[1];
              lines[p[0]].bonuses.push({ kind: 'pair', cardId: card.id, label: card.name + ' +' + p[1], amount: p[1] });
            });
            paired.add(i); paired.add(k);
            return;
          }
        }
        notApplied.push({ cardId: card.id, label: card.name, reason: 'no same-hub pair cleared' });
      });
    });

    // 17.0 step 7: Big Job Energy (each Job with N+ housings) and Hub Hat Trick (once a hub each week, the Jobs up to its N-th
    // clear from one hub, by clear order; weighted clears count as fractions, rule 17). Lines of kind 'fiscal'; a Hat Trick's
    // bonus is rounded once on the Jobs' passings, then split like a pair's.
    cards.forEach(function (card) {
      card.effects.forEach(function (eff) {
        if (eff.type === 'bigJob') {
          let paid = 0;
          lines.forEach(function (l, i) {
            if ((ordered[i].housings || 1) < eff.minHousings) return;
            const amount = Math.round(l.raw * eff.share * weight);
            if (!(amount > 0)) return;
            l.bonus += amount; paid++;
            l.bonuses.push({ kind: 'fiscal', cardId: card.id, label: card.name + ' +' + amount, amount: amount });
          });
          if (!paid) notApplied.push({ cardId: card.id, label: card.name, reason: 'no Job with ' + eff.minHousings + '+ housings cleared' });
        }
        if (eff.type === 'hatTrick') {
          const by = {}, done = {};
          let paid = 0;
          lines.forEach(function (l, i) {
            if (done[l.hub]) return;
            const g = by[l.hub] = by[l.hub] || [];
            g.push(i);
            if (g.length * weight < eff.minJobs - 1e-9) return;
            done[l.hub] = true; paid++;
            const total = Math.round(g.reduce(function (a, k) { return a + lines[k].raw; }, 0) * eff.share * weight);
            let left = total;
            g.forEach(function (k, n) {
              const part = n === g.length - 1 ? left : Math.min(left, Math.round(lines[k].raw * eff.share * weight));
              left -= part;
              lines[k].bonus += part;
              lines[k].bonuses.push({ kind: 'fiscal', cardId: card.id, label: card.name + ' +' + part, amount: part });
            });
          });
          if (!paid) notApplied.push({ cardId: card.id, label: card.name, reason: 'no hub had ' + eff.minJobs + ' Jobs clear' });
        }
      });
    });

    const rawPassings = lines.reduce(function (s, l) { return s + l.raw; }, 0);
    const weeklyBonuses = [];
    cards.forEach(function (card) {
      card.effects.forEach(function (eff) {
        if (eff.type !== 'weeklyBonus') return;
        const clears = Math.round(lines.length * weight * 100) / 100, counted = weight === 1 ? '' : ' (counted as ' + clears + ')';
        const applied = clears >= eff.minJobs;
        const amount = applied ? Math.round(rawPassings * eff.share * weight) : 0;
        weeklyBonuses.push({ cardId: card.id, label: card.name + (applied ? ' +' + amount : ''), applied: applied, amount: amount,
          reason: applied ? lines.length + ' Jobs cleared' + counted : 'needs ' + eff.minJobs + '+ Jobs, had ' + lines.length + counted });
      });
    });

    const lineBonus = lines.reduce(function (s, l) { return s + l.bonus; }, 0);
    const bonusPassings = lineBonus + weeklyBonuses.reduce(function (s, b) { return s + b.amount; }, 0);
    return { lines: lines, rawPassings: rawPassings, weeklyBonuses: weeklyBonuses, notApplied: notApplied, bonusPassings: bonusPassings };
  }

  // Bonus passings in a settlement by source: sign-off cards, Fiscal Close cards (pair and weekly), the tech tree (sign-off
  // pay lines and its weekly lines, marked tree: true).
  function bonusBySource(settlement) {
    let signOff = 0, fiscal = 0, tree = 0, special = 0;
    (settlement.lines || []).forEach(function (l) {
      (l.bonuses || []).forEach(function (b) {
        if (typeof b.amount !== 'number') return;
        if (b.kind === 'signOff') signOff += b.amount; else if (b.kind === 'pair' || b.kind === 'fiscal') fiscal += b.amount; else if (b.kind === 'tree') tree += b.amount;
      });
    });
    // 17.0: a milestone card's weekly line (stage: Rubber Stamp, Near-Miss Reporting) counts with the milestone cards.
    (settlement.weeklyBonuses || []).forEach(function (b) { if (typeof b.amount === 'number') { if (b.special) special += b.amount; else if (b.tree) tree += b.amount; else if (b.stage) signOff += b.amount; else fiscal += b.amount; } });
    return { signOff: signOff, fiscal: fiscal, tree: tree, special: special };
  }

  return { scoreWeek: scoreWeek, clearOrder: clearOrder, bonusBySource: bonusBySource };
});
