// Idle PM - the tech tree (Build 13): five milestone maps as data, and the pure rules on top of them: levels and level
// caps, unlock order, costs, buying with bonus passings, and the effect values the engine reads. No DOM.
//
// Every milestone uses the same shape pattern (design/tech-tree.md section 1):
//   Line 1: circle, square, triangle, octagon, circle, triangle, end
//   Line 2: square, circle, triangle, then two branches that never re-join:
//           branch A octagon, triangle, end; branch B square, end
//   Line 3: octagon, circle, triangle, square, triangle, end
// A start node opens the milestone and feeds all three lines. Upgrades (circle / square / octagon) have levels: 3 / 4 / 5
// before any triangle. Each owned triangle raises the level cap of every upgrade around it by 3: back along its line to the
// previous triangle or the start, and on to the next triangle or end; after the split that reaches into both branches.
// Triangles and ends are bought once. Words shown to the player: upgrade, level, level cap, the line and unlock names.
//
// State (state.tree, kept for the whole Project): { levels: { id: n }, flags: { 'lessons:<stage>': pct, 'postMortem:<stage>':
// true }, week: { designStarts }, hubCount: { hub: n }, streak: { stage: n }, pending: [{ label, amount }] }. Costs and caps come from state.config.tree. Effect sizes below are placeholders for Balance.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.tree = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STAGES = ['ce', 'design', 'permit', 'construction', 'activation'];
  const STAGE_NAMES = { ce: 'Capacity Engineering', design: 'Design', permit: 'Permitting', construction: 'Construction', activation: 'Activation' };
  const BADGES = { ce: 'CAP', design: 'DES', permit: 'PER', construction: 'CON', activation: 'ACT' };
  const LINE_COLORS = ['#5AB8FF', '#FFB547', '#B79BFF']; // line 1 blue, line 2 tree-amber, line 3 light violet
  const TRUNK_COLOR = '#9B7BFF';
  // The shape pattern, by line; '|' marks the split on line 2 (branch A, then branch B).
  const PATTERN = [
    ['circle', 'square', 'tri', 'octagon', 'circle', 'tri', 'end'],
    ['square', 'circle', 'tri', '|', 'octagon', 'tri', 'end', '|', 'square', 'end'],
    ['octagon', 'circle', 'tri', 'square', 'tri', 'end']
  ];

  // Effect specs (per level for upgrades). Types the engine applies:
  //   speed, click, slot, housings {min|max}, aged, closeout, issueWork, issueChance, risky, signOff, rawPct, sameHub,
  //   lessons, postMortem, riskyWin {amount, lossShare, streak, cleanMonth, perfectMonth}, passProtect, noLossPassings,
  //   templateCut {template, field}, templateFree {template, field}, hubBatch, typical, standingPermit, mobilized, cutover.
  // deferred: 'ability' | 'auto' | 'end' (shown, no effect yet; a deferred end cannot be bought).
  const U = function (name, short, effect, extra) { return Object.assign({ name: name, short: short, effect: effect }, extra || {}); };
  const ability = function (name, every, text) { return { type: 'ability', ability: name, every: every, text: text }; };
  const auto = { type: 'auto' };
  const RISKY_WIN = 150; // (Balance) bonus passings for a Risky win with the milestone's line 2 end

  const MAPS = {
    ce: {
      start: U('Capacity Desk', 'Capacity Desk', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Throughput', nodes: [
          U('Load Study Templates', 'Templates', { type: 'speed', per: 4 }),
          U('Desk Follow-Ups', 'Follow-Ups', { type: 'click', per: 10 }),
          U('Second Analyst', '2nd Analyst', { type: 'slot', add: 1 }),
          U('Single-Drop Path', 'Single-Drop', { type: 'housings', max: 1, per: 6 }),
          U('Queue Sweep', 'Queue Sweep', { type: 'aged', per: 8 }),
          U('Desk Autopilot', 'Autopilot', auto, { deferred: 'auto' }),
          U('Capacity Lead', 'Cap. Lead', { type: 'none', text: 'Drafts offer 4 cards instead of 3.' }, { deferred: 'end' })] },
        { name: 'Forecasting', nodes: [
          U('Survey Margin', 'Survey', { type: 'issueWork', per: 8 }),
          U('Data Hygiene', 'Data Hygiene', { type: 'issueChance', per: 4 }),
          U('Utilization Dashboard', 'Dashboard', ability('Forecast', 4, 'shows which milestone next week\'s issue will hit, if any'), { deferred: 'ability' })],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('War Room', 'War Room', ability('Escalate', 8, 'the open Capacity Engineering issue\'s Risky roll is an automatic win'), { deferred: 'ability' }),
            U('Risk Register', 'Risk Register', { type: 'riskyWin', amount: RISKY_WIN })],
          B: [
            U('Lessons Learned', 'Lessons', { type: 'lessons', per: 10 }),
            U('Post-Mortem', 'Post-Mortem', { type: 'postMortem' })] },
        { name: 'Delivery', nodes: [
          U('Closeout Push', 'Closeout', { type: 'closeout', per: 8 }),
          U('Sign-off Pay', 'Sign-off Pay', { type: 'signOff', per: 15 }),
          U('Hub Batching', 'Hub Batch', { type: 'hubBatch', pct: 10 }),
          U('Headroom', 'Headroom', { type: 'rawPct', per: 1 }),
          U('Node Split Program', 'Node Split', ability('Node Split', 6, 'the next 3 Jobs to finish Capacity Engineering get +15% passings'), { deferred: 'ability' }),
          U('Long-Range Plan', 'Long-Range', { type: 'none', text: 'Token bank holds 5 instead of 3, plus 1 free token at each quarter close.' }, { deferred: 'end' })] }
      ]
    },
    design: {
      start: U('Drafting Table', 'Drafting Table', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Drafting', nodes: [
          U('CAD Templates', 'CAD Templates', { type: 'speed', per: 4 }),
          U('Hotkeys', 'Hotkeys', { type: 'click', per: 10 }),
          U('Second Drafter', '2nd Drafter', { type: 'slot', add: 1 }),
          U('Simple Route Path', 'Simple Route', { type: 'housings', max: 1, per: 6 }),
          U('Block Library', 'Block Library', { type: 'housings', min: 2, per: 5 }),
          U('Batch Plot', 'Batch Plot', auto, { deferred: 'auto' }),
          U('Design Lead', 'Design Lead', { type: 'none', text: 'One free reroll at each month close (no token used).' }, { deferred: 'end' })] },
        { name: 'Walkout', nodes: [
          U('Walkout Notes', 'Walkout Notes', { type: 'issueWork', per: 8 }),
          U('Easement Check', 'Easement', { type: 'issueChance', per: 4 }),
          U('Right-of-Way Desk', 'Right-of-Way', ability('Reroute', 6, 'the open Design issue\'s Safe cost is halved'), { deferred: 'ability' })],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('Peer Review', 'Peer Review', ability('Second Look', 6, 'a failed Design Risky roll is rolled again'), { deferred: 'ability' }),
            U('Design Review Board', 'Review Board', { type: 'riskyWin', amount: RISKY_WIN, streak: 3 })],
          B: [
            U('Passing Protection', 'Protection', { type: 'passProtect', per: 3 }),
            U('Contingency Route', 'Contingency', { type: 'noLossPassings' })] },
        { name: 'Delivery', nodes: [
          U('Plot Review', 'Plot Review', { type: 'closeout', per: 8 }),
          U('Approval Pay', 'Approval Pay', { type: 'signOff', per: 15 }),
          U('Typical Section', 'Typical Section', { type: 'typical', per: 2, max: 10 }),
          U('Efficient Route', 'Efficient Route', { type: 'rawPct', per: 1 }),
          U('Value Engineering', 'Value Eng.', ability('Redesign', 6, 'the Job in Design with the most housings gets +20% passings'), { deferred: 'ability' }),
          U('Design Standards', 'Standards', { type: 'none', text: 'A 7th perk slot.' }, { deferred: 'end' })] }
      ]
    },
    permit: {
      start: U('Permit Counter', 'Permit Counter', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Filing', nodes: [
          U('Form Library', 'Form Library', { type: 'speed', per: 4 }),
          U('Status Calls', 'Status Calls', { type: 'click', per: 10 }),
          U('Second Permit Tech', '2nd Permit Tech', { type: 'slot', add: 1 }),
          U('Over-the-Counter Path', 'Over-the-Counter', { type: 'housings', max: 1, per: 6 }),
          U('Bundled Submittal', 'Bundled', { type: 'sameHub', per: 4 }),
          U('Status Bot', 'Status Bot', auto, { deferred: 'auto' }),
          U('Permit Lead', 'Permit Lead', { type: 'none', text: 'Upgrade tokens raise a card two tiers instead of one.' }, { deferred: 'end' })] },
        { name: 'Plan Check', nodes: [
          U('Pre-Check', 'Pre-Check', { type: 'issueWork', per: 8 }),
          U('Complete Packets', 'Packets', { type: 'issueChance', per: 4 }),
          U('Plan Checker Liaison', 'Liaison', ability('Pre-Submittal Meeting', 6, 'the next Permitting issue is skipped'), { deferred: 'ability' })],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('Revision Desk', 'Revision Desk', ability('Fast Resubmit', 8, 'a Job sent back to Design skips the trip and resumes Permitting where it left off'), { deferred: 'ability' }),
            U('Resubmittal Record', 'Resubmittal', { type: 'riskyWin', amount: RISKY_WIN, lossShare: 0.25 })],
          B: [
            U('Saved Progress', 'Saved Progress', { type: 'savedProgress', per: 10 }),
            U('Paperless Filing', 'Paperless', { type: 'keepAllProgress' })] },
        { name: 'City Hall', nodes: [
          U('Final Review', 'Final Review', { type: 'closeout', per: 8 }),
          U('Issued Pay', 'Issued Pay', { type: 'signOff', per: 15 }),
          U('Standing Permit', 'Standing Permit', { type: 'standingPermit', every: 3, pct: 25 }),
          U('Wider Scope', 'Wider Scope', { type: 'rawPct', per: 1 }),
          U('Master Agreement', 'Master Agmt.', ability('Blanket Permit', 6, 'the 3 Jobs at the front of the Permitting queue start 50% done'), { deferred: 'ability' }),
          U('Friends at City Hall', 'Friends', { type: 'none', text: '+1 extra token at any month close that beat its goal by 10% or more.' }, { deferred: 'end' })] }
      ]
    },
    construction: {
      start: U('Laydown Yard', 'Laydown Yard', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Crews', nodes: [
          U('Tool Trailer', 'Tool Trailer', { type: 'speed', per: 4 }),
          U('Foreman Calls', 'Foreman Calls', { type: 'click', per: 10 }),
          U('Second Crew Truck', '2nd Crew Truck', { type: 'slot', add: 1 }),
          U('Single-Drop Crew', 'Single-Drop', { type: 'housings', max: 1, per: 6 }),
          U('Crew Coordination', 'Coordination', { type: 'housings', min: 3, per: 5 }),
          U('Check-In Radio', 'Check-In Radio', auto, { deferred: 'auto' }),
          U('Construction Manager', 'Const. Manager', { type: 'none', text: 'Once a month, keep one draft card in reserve to take in a later draft.' }, { deferred: 'end' })] },
        { name: 'Locates', nodes: [
          U('Pothole First', 'Pothole First', { type: 'issueWork', per: 8 }),
          U('Locate Tickets', 'Locate Tickets', { type: 'issueChance', per: 4 }),
          U('Spare Crew', 'Spare Crew', ability('Spare Crew', 6, '+2 Construction slots for the rest of the week'), { deferred: 'ability' })],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('Utility Coordinator', 'Utility Coord.', ability('Emergency Locate', 8, 'the open Construction issue costs nothing'), { deferred: 'ability' }),
            U('Zero Incident Record', 'Zero Incident', { type: 'riskyWin', amount: RISKY_WIN, cleanMonth: 600 })],
          B: [
            U('Backup Crew', 'Backup Crew', { type: 'templateCut', template: 'cons-crew-no-show', per: 10 }),
            U('Standby Crew', 'Standby Crew', { type: 'templateFree', template: 'cons-crew-no-show' })] },
        { name: 'Closeout', nodes: [
          U('Punch List', 'Punch List', { type: 'closeout', per: 8 }),
          U('Build Pay', 'Build Pay', { type: 'signOff', per: 15 }),
          U('Mobilized Crew', 'Mobilized', { type: 'mobilized', pct: 10 }),
          U('Extra Drops', 'Extra Drops', { type: 'rawPct', per: 1 }),
          U('Night Shift', 'Night Shift', ability('Night Shift', 6, 'Construction works at double speed for 2 workdays'), { deferred: 'ability' }),
          U('Ribbon Cutting', 'Ribbon Cutting', { type: 'none', text: 'Week cards last two weeks.' }, { deferred: 'end' })] }
      ]
    },
    activation: {
      start: U('Cut Window', 'Cut Window', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Cut Night', nodes: [
          U('Splice Kits', 'Splice Kits', { type: 'speed', per: 4 }),
          U('Bridge Calls', 'Bridge Calls', { type: 'click', per: 10 }),
          U('Second Splice Crew', '2nd Splice Crew', { type: 'slot', add: 1 }),
          U('Quick Cut Path', 'Quick Cut', { type: 'housings', max: 1, per: 6 }),
          U('Same-Hub Cut', 'Same-Hub Cut', { type: 'sameHub', per: 4 }),
          U('Auto-Provisioning', 'Auto-Prov.', auto, { deferred: 'auto' }),
          U('Activation Lead', 'Act. Lead', { type: 'none', text: 'S-tier odds in drafts doubled (3% to 6%).' }, { deferred: 'end' })] },
        { name: 'Light Levels', nodes: [
          U('Clean Connectors', 'Connectors', { type: 'issueWork', per: 8 }),
          U('Pre-Sweep', 'Pre-Sweep', { type: 'issueChance', per: 4 }),
          U('Light Meter', 'Light Meter', ability('Re-Splice', 6, 'removes all issue-added work from one Activation Job'), { deferred: 'ability' })],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('NOC Liaison', 'NOC Liaison', ability('Rollback', 8, 'undoes the added work from the last failed Activation Risky roll'), { deferred: 'ability' }),
            U('Five Nines', 'Five Nines', { type: 'riskyWin', amount: RISKY_WIN, perfectMonth: true })],
          B: [
            U('Window Buffer', 'Window Buffer', { type: 'templateCut', template: 'act-window-missed', per: 15, field: 'slots' }),
            U('Standing Window', 'Standing Window', { type: 'templateFree', template: 'act-window-missed', field: 'slots' })] },
        { name: 'Turn-Up', nodes: [
          U('Final Sweep', 'Final Sweep', { type: 'closeout', per: 8 }),
          U('Turn-Up Pay', 'Turn-Up Pay', { type: 'signOff', per: 15 }),
          U('Cutover Batch', 'Cutover Batch', { type: 'cutover', pct: 5 }),
          U('Subscriber Count', 'Subscribers', { type: 'rawPct', per: 1 }),
          U('Launch Party', 'Launch Party', ability('Launch Party', 6, 'Jobs clearing in the next 2 workdays deliver +10% raw passings'), { deferred: 'ability' }),
          U('Fiscal Close Champion', 'FC Champion', { type: 'none', text: 'Every month-close draft includes one Fiscal Close card.' }, { deferred: 'end' })] }
      ]
    }
  };

  const slug = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };

  // ---------- build the node list from the maps and the pattern ----------
  // Node: { id, stage, kind: 'start'|'upgrade'|'tri'|'end', shape: 'start'|'circle'|'square'|'octagon'|'tri'|'end',
  //   line: 0..2 (null for start), branch: null|'A'|'B', pos (0-based along the line; branch nodes continue after the split),
  //   needs: id|null, name, short, effect, deferred, span (triangles: upgrade ids), order (line order, for focus) }
  const NODES = [], BY_ID = {}, BY_STAGE = {};
  STAGES.forEach(function (stage) {
    const map = MAPS[stage];
    const list = [];
    const add = function (n) { n.stage = stage; n.order = list.length; list.push(n); NODES.push(n); BY_ID[n.id] = n; return n; };
    const start = add(Object.assign({ id: stage + '-start', kind: 'start', shape: 'start', line: null, branch: null, pos: -1, needs: null }, map.start));
    map.lines.forEach(function (ln, li) {
      const pat = PATTERN[li];
      const seq = (ln.A ? ln.nodes.concat(ln.A, ln.B) : ln.nodes);
      let prev = start.id, branch = null, pos = 0, k = 0, splitPrev = null, splitPos = 0;
      pat.forEach(function (shape) {
        if (shape === '|') {
          if (branch === null) { splitPrev = prev; splitPos = pos; branch = 'A'; }
          else { branch = 'B'; prev = splitPrev; pos = splitPos; }
          return;
        }
        const u = seq[k++];
        const kind = shape === 'tri' ? 'tri' : shape === 'end' ? 'end' : 'upgrade';
        const n = add(Object.assign({ id: stage + '-' + slug(u.name), kind: kind, shape: shape, line: li, branch: branch, pos: pos, needs: prev }, u));
        prev = n.id; pos++;
      });
      if (k !== seq.length) throw new Error('tree: ' + stage + ' line ' + (li + 1) + ' does not match the shape pattern');
    });
    BY_STAGE[stage] = list;
  });
  // Each triangle's upgrades: back along its path to the previous triangle or the start, and on to the next triangle or end,
  // down every branch that starts after it.
  NODES.forEach(function (n) {
    if (n.kind !== 'tri') return;
    const span = [];
    let p = BY_ID[n.needs];
    while (p && p.kind === 'upgrade') { span.unshift(p.id); p = BY_ID[p.needs]; }
    const walk = function (fromId) {
      NODES.filter(function (c) { return c.needs === fromId; }).forEach(function (c) {
        if (c.kind === 'upgrade') { span.push(c.id); walk(c.id); }
      });
    };
    walk(n.id);
    n.span = span;
  });
  NODES.forEach(function (n) { Object.freeze(n); });

  // ---------- rules ----------
  function cfg(state) { return state.config.tree; }
  function create() { return { levels: {}, flags: {}, week: { designStarts: 0 }, hubCount: {}, streak: {}, pending: [] }; }
  function level(state, id) { return (state.tree && state.tree.levels[id]) || 0; }
  function owned(state, id) { return level(state, id) > 0; }
  // An upgrade's level cap: its shape's base, +3 for every owned triangle around it.
  function cap(state, id) {
    const n = BY_ID[id];
    if (n.kind !== 'upgrade') return 1;
    const c = cfg(state);
    return c.baseCaps[n.shape] + c.capPerTriangle * BY_STAGE[n.stage].filter(function (t) { return t.kind === 'tri' && owned(state, t.id) && t.span.indexOf(id) >= 0; }).length;
  }
  function trianglesAround(id) { const n = BY_ID[id]; return BY_STAGE[n.stage].filter(function (t) { return t.kind === 'tri' && t.span.indexOf(id) >= 0; }); }
  function round(state, v) { const r = cfg(state).roundTo || 1; return Math.max(r, Math.round(v / r) * r); }
  function levelOneCost(state, n) { const c = cfg(state); return c.baseCost * Math.pow(c.posGrowth, n.pos); }
  // Cost of the next level (upgrades) or of the unlock (start, triangles, ends); null when there is nothing left to buy.
  function cost(state, id, atLevel) {
    const n = BY_ID[id], c = cfg(state);
    const lv = atLevel !== undefined ? atLevel : level(state, id);
    if (n.kind === 'start') return lv ? null : c.startCost;
    if (n.kind === 'tri') return lv ? null : round(state, c.triangleMult * levelOneCost(state, n));
    if (n.kind === 'end') return lv ? null : round(state, c.endMult * levelOneCost(state, n));
    if (lv >= cap(state, id)) return null;
    return round(state, levelOneCost(state, n) * Math.pow(c.levelGrowth, lv));
  }
  function needsMet(state, id) { const n = BY_ID[id]; return !n.needs || owned(state, n.needs); }
  // 'owned' (start, triangle, end; or an upgrade at its cap), 'buyable' (next step can be bought now, bank permitting),
  // 'locked' (needs the unlock before it), 'deferred' (an end that comes in the next update).
  function status(state, id) {
    const n = BY_ID[id];
    if (n.kind === 'end' && n.deferred) return 'deferred';
    if (!needsMet(state, id)) return 'locked';
    if (n.kind === 'upgrade') return level(state, id) >= cap(state, id) ? 'owned' : 'buyable';
    return owned(state, id) ? 'owned' : 'buyable';
  }
  // Can this be bought now (ignoring the quarter-close window, which the engine checks)?
  function canBuy(state, id) {
    const n = BY_ID[id];
    if (!n) return { ok: false, reason: 'Unknown unlock.' };
    if (n.kind === 'end' && n.deferred) return { ok: false, reason: 'Coming in the next update.' };
    if (!needsMet(state, id)) return { ok: false, reason: 'Needs ' + BY_ID[n.needs].name + ' first.' };
    const price = cost(state, id);
    if (price === null) return { ok: false, reason: n.kind === 'upgrade' ? n.name + ' is at its level cap.' : n.name + ' is already unlocked.' };
    if (state.bonusBank < price) return { ok: false, reason: 'Needs ' + price.toLocaleString('en-US') + ' bonus passings; the bank has ' + Math.floor(state.bonusBank).toLocaleString('en-US') + '.', cost: price };
    return { ok: true, cost: price };
  }
  function buy(state, id) {
    const r = canBuy(state, id);
    if (!r.ok) return r;
    state.bonusBank -= r.cost;
    state.tree.levels[id] = level(state, id) + 1;
    return { ok: true, cost: r.cost, level: state.tree.levels[id], id: id };
  }
  // Unlocks owned in a milestone (an upgrade counts once it has level 1), out of its total.
  function count(state, stage) {
    const list = BY_STAGE[stage];
    return { owned: list.filter(function (n) { return owned(state, n.id); }).length, total: list.length };
  }

  // ---------- effect values the engine reads ----------
  // The sum of one effect type in a milestone: per x level for upgrades, `flat` for the start, the spec itself (via pick)
  // for triangles and ends. Deferred unlocks give nothing.
  function value(state, stage, type, pick) {
    if (!state.tree) return 0;
    let sum = 0;
    const list = BY_STAGE[stage];
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.effect.type !== type || n.deferred) continue;
      const lv = level(state, n.id);
      if (!lv) continue;
      if (pick && !pick(n.effect)) continue;
      sum += n.effect.per !== undefined ? n.effect.per * lv : n.effect.flat !== undefined ? n.effect.flat : n.effect.pct !== undefined ? n.effect.pct : n.effect.add !== undefined ? n.effect.add : 1;
    }
    return sum;
  }
  // The owned unlock of one effect type in a milestone (triangles and ends), or null.
  function ownedOf(state, stage, type) {
    if (!state.tree) return null;
    return BY_STAGE[stage].find(function (n) { return n.effect.type === type && !n.deferred && owned(state, n.id); }) || null;
  }
  function any(state) { return !!state.tree && Object.keys(state.tree.levels).some(function (k) { return state.tree.levels[k] > 0; }); }

  // ---------- player-facing text ----------
  function effectText(n) {
    const S = STAGE_NAMES[n.stage], e = n.effect;
    switch (e.type) {
      case 'speed': return e.flat ? 'Opens the ' + S + ' upgrades. ' + S + ' works ' + e.flat + '% faster.' : S + ' works ' + e.per + '% faster per level.';
      case 'click': return 'Follow Ups on ' + S + ' Jobs are worth ' + e.per + '% more per level.';
      case 'slot': return '+1 permanent ' + S + ' slot.';
      case 'housings': return (e.max === 1 ? 'Single-housing Jobs' : 'Jobs with ' + e.min + '+ housings') + ' work ' + e.per + '% faster in ' + S + ' per level.';
      case 'aged': return 'Jobs that waited 1+ day in the ' + S + ' queue work ' + e.per + '% faster per level.';
      case 'closeout': return 'The last 20% of each ' + (n.stage === 'construction' ? 'housing\'s' : 'Job\'s') + ' ' + S + ' work goes ' + e.per + '% faster per level.';
      case 'issueWork': return 'Work added by ' + S + ' issues is ' + e.per + '% smaller per level.';
      case 'issueChance': return S + ' issues are ' + e.per + '% less likely per level.';
      case 'risky': return S + ' Risky win chance +' + e.per + '% per level (a Risky roll tops out at 80%).';
      case 'signOff': return 'Jobs with 2+ housings that finish ' + S + ' pay ' + e.per + ' bonus passings per level, once per Job (paid when the Job clears).';
      case 'rawPct': return (n.stage === 'activation' ? 'Jobs clearing' : 'Jobs finishing ' + S) + ' deliver ' + e.per + '% more raw passings per level.';
      case 'sameHub': return 'A Job that starts ' + S + ' right after a Job from the same hub needs ' + e.per + '% less work per level.';
      case 'lessons': return 'After a ' + S + ' Risky loss, the next Job to start ' + S + ' works ' + e.per + '% faster there per level.';
      case 'postMortem': return 'After a ' + S + ' Risky loss, the next ' + S + ' issue costs half.';
      case 'riskyWin': return S + ' Risky wins pay ' + e.amount + ' bonus passings.' +
        (e.lossShare ? ' Losses pay a quarter as much.' : '') + (e.streak ? ' Three wins in a row pay double.' : '') +
        (e.cleanMonth ? ' A month with no ' + S + ' issue pays ' + e.cleanMonth + ' bonus passings.' : '') +
        (e.perfectMonth ? ' A month where every ' + S + ' Risky roll won pays its wins again.' : '');
      case 'passProtect': return S + ' Risky losses that cost passings cost ' + e.per + '% less per level.';
      case 'noLossPassings': return S + ' Risky losses never cost passings.';
      case 'savedProgress': return 'A Job sent back for more drawings keeps ' + e.per + '% of its ' + S + ' progress per level.';
      case 'keepAllProgress': return 'Jobs sent back for more drawings keep all their ' + S + ' progress.';
      case 'templateCut': return e.template === 'cons-crew-no-show' ? '"Crew no-show" delays are ' + e.per + '% shorter per level.'
        : 'Slot losses from a missed maintenance window are ' + e.per + '% shorter per level.';
      case 'templateFree': return e.template === 'cons-crew-no-show' ? '"Crew no-show" never costs anything.' : '"Maintenance window missed" never costs a slot.';
      case 'hubBatch': return 'Same-hub Jobs in the ' + S + ' queue line up back to back. A Job that starts right after one from the same hub needs ' + e.pct + '% less ' + S + ' work.';
      case 'typical': return 'Each ' + S + ' Job after the first in a week needs ' + e.per + '% less work, up to ' + e.max + '%.';
      case 'standingPermit': return 'Every ' + (e.every === 3 ? '3rd' : e.every + 'th') + ' Job from the same hub needs ' + e.pct + '% less ' + S + ' work.';
      case 'mobilized': return 'When a housing finishes, the same Job\'s other housings build ' + e.pct + '% faster.';
      case 'cutover': return 'When 2+ Jobs clear on the same workday, each pays bonus passings worth ' + e.pct + '% of its passings.';
      case 'ability': return 'Ability: ' + e.ability + ' (every ' + e.every + ' weeks): ' + e.text + '.';
      case 'auto': return 'Auto Follow Up: clicks the oldest active ' + S + ' Job about once a second at 1×.';
      default: return e.text || '';
    }
  }
  // The full details text: the effect, then (triangles) the level-cap raise, then what is not in this build yet.
  function detailsText(n) {
    const parts = [];
    if (n.kind === 'tri') {
      if (n.effect.type === 'ability' || n.effect.type === 'auto') parts.push(effectText(n).replace(/^Ability: /, 'Ability: '));
      else parts.push(effectText(n));
      parts.push('Raises the level cap of the ' + n.span.length + ' upgrade' + (n.span.length === 1 ? '' : 's') + ' around it by 3.');
    } else parts.push(effectText(n));
    return parts;
  }
  function deferredNote(n) {
    if (!n.deferred) return '';
    return n.kind === 'end' ? 'Coming in the next update.' : 'Ability: coming in the next update.';
  }

  return {
    STAGES: STAGES, STAGE_NAMES: STAGE_NAMES, BADGES: BADGES, LINE_COLORS: LINE_COLORS, TRUNK_COLOR: TRUNK_COLOR, PATTERN: PATTERN,
    nodes: function (stage) { return stage ? BY_STAGE[stage] : NODES; }, node: function (id) { return BY_ID[id] || null; },
    lineNames: function (stage) { return MAPS[stage].lines.map(function (l) { return l.name; }); },
    create: create, level: level, owned: owned, cap: cap, cost: cost, status: status, canBuy: canBuy, buy: buy, count: count,
    trianglesAround: trianglesAround, needsMet: needsMet,
    value: value, ownedOf: ownedOf, any: any, effectText: effectText, detailsText: detailsText, deferredNote: deferredNote
  };
});
