// Idle PM - the 15 abilities and 5 auto-clickers of Build 14 (design/abilities.md). Data and wording only: the rules that
// fire them live in engine.js. Each ability belongs to one tech-tree triangle (its name, cooldown and effect line come from
// that triangle in tree.js, so the tree and the game never disagree); each auto-clicker is line 1's second triangle.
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
    'Node Split': { kind: 'instant', count: 3, pct: 15, sub: '+15% PASSINGS · NEXT 3 JOBS' },
    'Reroute': { kind: 'issue', card: 'Safe cost halved', share: 0.5 },
    'Second Look': { kind: 'loss', offer: 'roll again at the same odds', button: 'roll again' },
    'Redesign': { kind: 'instant', pct: 20, sub: '+20% PASSINGS' },
    'Pre-Submittal Meeting': { kind: 'armed', sub: 'NEXT PERMITTING ISSUE SKIPPED' },
    'Fast Resubmit': { kind: 'loss', offer: 'the Job skips the trip to Design and keeps its Permitting progress', button: 'skip the trip' },
    'Blanket Permit': { kind: 'instant', count: 3, share: 0.5, sub: 'NEXT 3 START 50% DONE' },
    'Spare Crew': { kind: 'instant', slots: 2, sub: '+2 SLOTS · THIS WEEK' },
    'Emergency Locate': { kind: 'issue', card: 'This issue costs nothing' },
    'Night Shift': { kind: 'instant', days: 2, mult: 2, sub: '×2 SPEED · 2 WORKDAYS' },
    'Re-Splice': { kind: 'instant', sub: 'ISSUE WORK REMOVED' },
    'Rollback': { kind: 'loss', offer: 'undo the work this roll added', button: 'undo the added work' },
    'Launch Party': { kind: 'instant', days: 2, pct: 10, sub: '+10% RAW · 2 WORKDAYS' }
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
