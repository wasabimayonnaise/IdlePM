// Idle PM - the 15 abilities and 5 auto-clickers (Build 14; design/abilities.md). Data and wording only: the rules that
// fire them live in engine.js. Each ability belongs to one tech-tree triangle (its name, cooldown and effect line come from
// that triangle in tree.js, so the tree and the game never disagree); each auto-clicker is the first circle of line D
// (Build 15, design/tree-v2.md), which the rest of line D speeds up, weights and spreads to more Jobs.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const tree = isNode ? require('./tree.js') : root.IdlePM.tree;
  const api = factory(tree);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.abilities = api; }
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  const SLOTS = 3;
  // kind: 'instant' (fire from the dock), 'armed' (fire from the dock, waits for its event), 'issue' (a third card on an open
  // issue in its milestone), 'loss' (offered on the result of a loss it covers).
  // sub: the short line under the stamp when it fires. days: how long a lasting effect runs, in workdays. count: how many
  // Jobs a counting effect covers. Balance numbers (pct, slots, share) are the effect's own.
  const EXTRA = {
    'Forecast': { kind: 'instant' },
    'Escalate': { kind: 'issue', card: 'Risky is an automatic win' },
    'Node Split': { kind: 'instant', count: 5, pct: 25, sub: '+25% PASSINGS · NEXT 5 JOBS' },
    'Reroute': { kind: 'issue', card: 'Safe cost cut by 75%', share: 0.25 },
    'Second Look': { kind: 'loss', offer: 'roll again at +15% odds', button: 'roll again', boost: 0.15, maxChance: 0.95 },
    'Redesign': { kind: 'instant', count: 2, pct: 30, sub: '+30% PASSINGS · 2 JOBS' },
    'Pre-Submittal Meeting': { kind: 'armed', count: 2, sub: 'NEXT 2 PERMITTING ISSUES SKIPPED' },
    'Fast Resubmit': { kind: 'loss', offer: 'the Job skips the trip to Design and keeps its Permitting progress', button: 'skip the trip' },
    'Blanket Permit': { kind: 'instant', count: 4, share: 0.75, sub: 'NEXT 4 START 75% DONE' },
    'Spare Crew': { kind: 'instant', slots: 3, sub: '+3 SLOTS · THIS WEEK' },
    'Emergency Locate': { kind: 'issue', card: 'This issue costs nothing' },
    'Night Shift': { kind: 'instant', days: 3, mult: 2, sub: '×2 SPEED · 3 WORKDAYS' },
    'Re-Splice': { kind: 'instant', sub: 'ISSUE WORK REMOVED · ALL JOBS' },
    'Rollback': { kind: 'loss', offer: 'undo the work this roll added', button: 'undo the added work' },
    'Launch Party': { kind: 'instant', days: 3, pct: 25, sub: '+25% RAW · 3 WORKDAYS' }
  };
  const KIND_NAMES = { instant: 'Instant', armed: 'Armed', issue: 'Issue', loss: 'After a loss' };
  const slug = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  const cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };

  // In milestone order, then line order (the picker's 5 x 3 grid reads this way).
  const LIST = [], BY_ID = {}, AUTOS = [];
  T.STAGES.forEach(function (stage) {
    T.nodes(stage).forEach(function (n) {
      if (n.effect.type === 'auto') AUTOS.push({ stage: stage, node: n.id, name: n.name });
      if (n.effect.type !== 'ability') return;
      const e = n.effect, x = EXTRA[e.ability];
      if (!x) throw new Error('abilities: no rules for ' + e.ability);
      const a = Object.assign({ id: slug(e.ability), name: e.ability, stage: stage, node: n.id, triangle: n.name,
        line: T.lineNames(stage)[n.line], every: e.every, text: cap(e.text) }, x);
      LIST.push(a); BY_ID[a.id] = a;
    });
  });
  // The picker groups three per milestone, in line order.
  const byStage = function (stage) { return LIST.filter(function (a) { return a.stage === stage; }); };
  // A short label of what blocks an ability (dock "waiting" reasons, upper case on the button).
  const SHORT = { ce: 'CE', design: 'DESIGN', permit: 'PERMITTING', construction: 'CONSTRUCTION', activation: 'ACTIVATION' };
  const NEEDS_ISSUE = function (a) { return 'NEEDS A ' + SHORT[a.stage] + ' ISSUE'; };
  // "3w", "<1w" (whole weeks rounded up; under one week).
  function weeksText(w) { return w <= 0 ? '' : w < 1 ? '<1w' : Math.ceil(w - 1e-9) + 'w'; }
  function weeksLong(w) { const n = Math.ceil(w - 1e-9); return w < 1 ? 'under a week' : n + ' week' + (n === 1 ? '' : 's'); }

  return { SLOTS: SLOTS, LIST: LIST, AUTOS: AUTOS, KIND_NAMES: KIND_NAMES, get: function (id) { return BY_ID[id] || null; },
    byStage: byStage, needsIssue: NEEDS_ISSUE, weeksText: weeksText, weeksLong: weeksLong, slug: slug };
});
