// Idle PM - the 15 abilities and 5 auto-clickers (Build 14; design/abilities.md). Data and wording only: the rules that
// fire them live in engine.js. Each ability belongs to one tech-tree triangle (its name, cooldown and effect line come from
// that triangle in tree.js, so the tree and the game never disagree); each auto-clicker is the first circle of line D
// (Build 15, design/tree-v2.md), which the rest of line D speeds up, weights and spreads to more Jobs.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const tree = isNode ? require('./tree.js') : root.IdlePM.tree;
  const api = factory(tree, isNode ? require('./abilitynumbers.js') : root.IdlePM.abilitynumbers);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.abilities = api; }
})(typeof self !== 'undefined' ? self : this, function (T, AN) {
  'use strict';

  const SLOTS = 3;
  // kind: 'instant' (fire from the dock), 'issue' (a third card on any open issue), 'loss' (offered on the result of any lost
  // Risky roll). sub: the line under the name while its effect plays, when nothing better is known (engine fireAbility's
  // line). Prices, recharge, lengths and strengths are in abilitynumbers.js: read them with num(state, id, key), and the texts
  // with text(state, id) and sub(state, id), never from here.
  const EXTRA = {
    'Forecast': { kind: 'instant', sub: 'NO ISSUES, +{pct}% SPEED EVERYWHERE · {time}' },
    'Escalate': { kind: 'issue', card: 'Settled as a win, no roll' },
    'Node Split': { kind: 'instant', sub: 'EVERY JOB BECOMES TWO' },
    'Reroute': { kind: 'instant', sub: 'STRAIGHT TO CONSTRUCTION' },
    'Second Look': { kind: 'loss', offer: 'turn this loss into a win', button: 'make it a win' },
    'Redesign': { kind: 'instant', sub: '+{pct}% PASSINGS ON EVERY JOB' },
    'Pre-Submittal Meeting': { kind: 'instant', sub: 'EVERY PERMIT APPROVED AND PAID' },
    'Fast Resubmit': { kind: 'instant', sub: 'EVERY JOB BACK AND MOVING ON' },
    'Blanket Permit': { kind: 'instant', sub: 'NO PERMIT WAITS, CONSTRUCTION ×{x} · {time}' },
    'Spare Crew': { kind: 'instant', sub: 'EVERY JOB WORKED ON AT ONCE · {time}' },
    'Emergency Locate': { kind: 'instant', sub: 'EVERY PROBLEM WIPED OUT' },
    'Night Shift': { kind: 'instant', sub: 'CONSTRUCTION AT {x} TIMES THE SPEED · {time}' },
    'Re-Splice': { kind: 'instant', sub: 'EVERY JOB HERE FINISHED · +{pct}% RAW' },
    'Rollback': { kind: 'instant', sub: 'THE LAST ISSUE IS UNDONE' },
    'Launch Party': { kind: 'instant', sub: '+{pct}% ON EVERY JOB THAT CLEARS · {time}' }
  };
  const KIND_NAMES = { instant: 'Instant', issue: 'Issue', loss: 'After a loss' };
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
        line: T.lineNames(stage)[n.line], words: cap(e.text) }, x);
      LIST.push(a); BY_ID[a.id] = a;
    });
  });
  function num(state, id, key) { return AN.value(state, id, key); }
  function text(state, id) { return AN.words(state, id, BY_ID[id].words); }
  function sub(state, id) { return AN.words(state, id, BY_ID[id].sub || '').toUpperCase(); }
  // The picker groups three per milestone, in line order.
  const byStage = function (stage) { return LIST.filter(function (a) { return a.stage === stage; }); };
  // "3w", "<1w" (whole weeks rounded up; under one week).
  function weeksText(w) { return w <= 0 ? '' : w < 1 ? '<1w' : Math.ceil(w - 1e-9) + 'w'; }
  function weeksLong(w) { const n = Math.ceil(w - 1e-9); return w < 1 ? 'under a week' : n + ' week' + (n === 1 ? '' : 's'); }

  return { SLOTS: SLOTS, LIST: LIST, AUTOS: AUTOS, KIND_NAMES: KIND_NAMES, get: function (id) { return BY_ID[id] || null; },
    LEAST_WORK: AN.LEAST_WORK, num: num, text: text, words: AN.words, favorite: AN.favorite, sub: sub, byStage: byStage, weeksText: weeksText, weeksLong: weeksLong, slug: slug };
});
