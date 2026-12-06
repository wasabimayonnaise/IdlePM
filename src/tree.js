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

  // ---------- route drawings ----------
  // Each milestone has its own route shape (same unlocks, rules and colours; only the drawing differs), for the desktop map
  // ('wide', 560 x 404) and the phone map ('phone', 342 wide, three columns top to bottom). Per line:
  //   head: where the line leaves the trunk (or the start node); name: [x, y, anchor] of the line name (its baseline);
  //   pts: one point per unlock in line order, [x, y, side, via, max]: side of its label ('b' below, 'a' above, 'r' right,
  //   'l' left; default 'b' wide, 'r' phone), via: bend points between the previous unlock (or head or split) and this one,
  //   max: the label width before the name wraps to two lines. Line 2 also has split (the fork point after its triangle), and
  //   A and B (the branch points). trunk: polylines in the start node's violet. Only straight and 45 degree segments.
  const ROUTES = {
    ce: { route: 'trunk',
      wide: { start: [30, 205], trunk: [[[46, 205], [70, 205]], [[70, 70], [70, 340]]],
        lines: [
          { head: [70, 70], name: [84, 38], pts: [[115, 70], [180, 70], [245, 70], [310, 70], [375, 70], [441, 70], [505, 70]] },
          { head: [70, 180], name: [84, 148], pts: [[115, 180], [180, 180], [245, 180]], split: [285, 180],
            A: [[335, 180], [431, 180], [500, 180]], B: [[335, 240, 'b', [[285, 240]]], [400, 240]] },
          { head: [70, 340], name: [84, 308], pts: [[115, 340], [180, 340], [246, 340], [310, 340], [376, 340], [445, 340]] }
        ] },
      phone: { h: 470, start: [171, 18], trunk: [[[171, 31], [171, 44]], [[24, 44], [250, 44]]],
        lines: [
          { head: [24, 44], name: [36, 62], pts: [[24, 90], [24, 136], [24, 182], [24, 228], [24, 274], [24, 320], [24, 366]] },
          { head: [137, 44], name: [149, 62], pts: [[137, 90], [137, 150], [137, 210]], split: [137, 250],
            A: [[137, 300], [137, 352], [137, 404]], B: [[250, 372, 'r', [[160, 273], [227, 273], [227, 349]]], [250, 420]] },
          { head: [250, 44], name: [262, 62], pts: [[250, 90], [250, 136], [250, 182], [250, 228], [250, 274], [250, 320]] }
        ] } },
    design: { route: 'staircase',
      wide: { start: [30, 150], trunk: [[[46, 150], [62, 150]], [[62, 40], [62, 280]]],
        lines: [
          { head: [62, 40], name: [76, 24], pts: [[100, 40], [160, 40], [220, 40], [305, 70, 'b', [[245, 40], [275, 70]]], [365, 70], [450, 100, 'b', [[390, 70], [420, 100]]], [510, 100]] },
          { head: [62, 150], name: [76, 134], pts: [[100, 150], [160, 150], [220, 150]], split: [255, 150],
            A: [[330, 180, 'b', [[275, 150], [305, 180]]], [390, 180], [475, 210, 'b', [[415, 180], [445, 210]]]], B: [[255, 205, 'l'], [255, 262, 'l']] },
          { head: [62, 280], name: [76, 262], pts: [[100, 280], [160, 280], [240, 310, 'b', [[185, 280], [215, 310]]], [300, 310], [380, 340, 'b', [[325, 310], [355, 340]]], [440, 340]] }
        ] },
      phone: { h: 490, start: [24, 20], trunk: [[[24, 33], [24, 45], [117, 45], [137, 65], [230, 65], [250, 85]]],
        lines: [
          { head: [24, 45], name: [36, 62], pts: [[24, 90], [24, 136], [24, 182], [24, 228], [24, 274], [24, 320], [24, 366]] },
          { head: [137, 65], name: [149, 82], pts: [[137, 110], [137, 156], [137, 202]], split: [137, 236],
            A: [[250, 386, 'r', [[160, 259], [227, 259], [227, 363]]], [250, 430], [250, 474]], B: [[137, 290], [137, 345]] },
          { head: [250, 85], name: [262, 102], pts: [[250, 128], [250, 172], [250, 216], [250, 260], [250, 304], [250, 348]] }
        ] } },
    permit: { route: 'fan',
      wide: { start: [30, 202], trunk: [[[46, 202], [66, 202]]],
        lines: [
          { head: [66, 202], name: [214, 36], pts: [[125, 143, 'l'], [179, 89, 'l'], [245, 60, 'b', [[208, 60]]], [305, 60], [365, 60], [425, 60], [485, 60]] },
          { head: [66, 202], name: [124, 186], pts: [[130, 202], [185, 202], [240, 202]], split: [272, 202],
            A: [[320, 202], [382, 202], [445, 202]], B: [[360, 152, 'a', [[322, 152]]], [425, 152, 'a']] },
          { head: [66, 202], name: [214, 326], pts: [[125, 261, 'l'], [179, 315, 'l'], [245, 344, 'b', [[208, 344]]], [305, 344], [365, 344], [425, 344]] }
        ] },
      phone: { h: 500, start: [137, 22], trunk: [[[137, 35], [137, 48]]],
        lines: [
          { head: [137, 48], name: [12, 60], pts: [[80, 105, 'l'], [24, 190, 'r', [[24, 161]]], [24, 236], [24, 282], [24, 328], [24, 374], [24, 420]] },
          { head: [137, 48], name: [149, 172], pts: [[137, 190], [137, 236], [137, 282]], split: [137, 315],
            A: [[137, 355], [137, 401], [137, 447]], B: [[250, 420, 'r', [[160, 338], [227, 338], [227, 397]]], [250, 466]] },
          { head: [137, 48], name: [330, 60, 'end'], pts: [[194, 105, 'r'], [250, 190, 'r', [[250, 161]]], [250, 236], [250, 282], [250, 328], [250, 374]] }
        ] } },
    construction: { route: 'street',
      wide: { start: [28, 26], trunk: [[[44, 26], [168, 26]]],
        lines: [
          { head: [168, 26], name: [180, 72], pts: [[200, 90, 'b', [[168, 90]]], [256, 90, 'a'], [312, 90], [368, 90, 'a'], [424, 90], [480, 90, 'a'], [536, 90]] },
          { head: [112, 26], name: [124, 182], pts: [[150, 200, 'b', [[112, 200]]], [210, 200], [270, 200]], split: [305, 200],
            A: [[345, 200], [405, 200], [465, 200]], B: [[305, 262, 'l'], [305, 312, 'l']] },
          { head: [56, 26], name: [68, 326], pts: [[100, 344, 'b', [[56, 344]]], [160, 344], [220, 344], [280, 344], [340, 344], [400, 344]] }
        ] },
      phone: { h: 480, start: [24, 20], trunk: [[[24, 33], [24, 44], [250, 44]]],
        lines: [
          { head: [24, 44], name: [36, 62], pts: [[24, 90], [24, 138], [24, 186], [24, 234], [24, 282], [24, 330], [24, 378]] },
          { head: [137, 44], name: [149, 62], pts: [[137, 90], [137, 140], [137, 190]], split: [137, 230],
            A: [[137, 280], [137, 330], [137, 380]], B: [[114, 410, 'l', [[114, 253]]], [114, 456, 'l']] },
          { head: [250, 44], name: [262, 62], pts: [[250, 90], [250, 136], [250, 182], [250, 228], [250, 274], [250, 320]] }
        ] } },
    activation: { route: 'u-turn',
      wide: { start: [30, 190], trunk: [[[46, 190], [60, 190]], [[60, 104], [60, 276]]],
        lines: [
          { head: [60, 104], name: [74, 88], pts: [[100, 104], [160, 104], [220, 104], [280, 104], [280, 30, 'b', [[310, 104], [340, 74], [340, 60], [310, 30]]], [220, 30], [160, 30]] },
          { head: [60, 190], name: [74, 174], pts: [[100, 190], [160, 190], [220, 190]], split: [262, 190],
            A: [[320, 190], [390, 190], [460, 190]], B: [[345, 150, 'a', [[302, 150]]], [420, 150, 'a']] },
          { head: [60, 276], name: [74, 258], pts: [[100, 276], [160, 276], [220, 276], [220, 356, 'b', [[245, 276], [275, 306], [275, 326], [245, 356]]], [160, 356], [100, 356]] }
        ] },
      phone: { h: 470, start: [165, 22], trunk: [[[165, 35], [165, 44]], [[24, 44], [318, 44]]],
        lines: [
          { head: [24, 44], name: [36, 62], pts: [[24, 90], [24, 136], [24, 182], [24, 228], [24, 274], [64, 440, 'a', [[24, 420], [44, 440]], 46], [108, 440, 'a', null, 46]] },
          { head: [165, 44], name: [177, 62], pts: [[165, 90, 'r', null, 50], [165, 136, 'r', null, 50], [165, 182, 'r', null, 50]], split: [165, 215],
            A: [[165, 250, 'r', null, 50], [165, 296, 'r', null, 50], [165, 342, 'r', null, 50]], B: [[250, 262, 'r', [[222, 215], [250, 243]], 44], [250, 312, 'r', null, 44]] },
          { head: [318, 44], name: [306, 76, 'end'], pts: [[318, 108, 'l', null, 60], [318, 154, 'l', null, 60], [318, 200, 'l', null, 60], [276, 440, 'a', [[318, 420], [298, 440]], 46], [228, 440, 'a', null, 46], [180, 440, 'a', null, 46]] }
        ] } }
  };
  // Label metrics, measured in the game's fonts: Space Grotesk at 10px, per character (other characters count 6.2);
  // Space Mono at 9px is 5.5 a character (6.5 with the line names' letter spacing). A text box reaches 10 above its baseline
  // and 3 below; label lines are 11 apart.
  const CW = { ' ': 2.6, '-': 4.6, '.': 2.5, ',': 2.5, '/': 3.7, '&': 6, '+': 6.2, '1': 4.2, f: 4.4, i: 2.5, j: 2.5, l: 2.5, r: 3.8, s: 5.3, t: 4.6,
    k: 5.4, v: 5.4, z: 5.2, a: 5.8, m: 8.6, w: 8, I: 2.5, M: 8.7, W: 8.8, E: 5.6, F: 5.4, L: 5.5, T: 5.9, Z: 5.8 };
  function textWidth(s, kind) {
    if (kind === 'lv' || kind === 'cost' || kind === 'band') return s.length * 5.5;
    if (kind === 'line') return s.length * 6.5 - 1;
    let w = 0;
    for (let i = 0; i < s.length; i++) w += CW[s[i]] || 6.2;
    return kind === 'bold' ? w * 1.07 : w;
  }
  // A name wider than max wraps to two lines at the space or hyphen that keeps the longer line shortest.
  function wrapName(s, max) {
    if (textWidth(s) <= max) return [s];
    let best = null;
    for (let i = 1; i < s.length - 1; i++) {
      if (s[i] !== ' ' && s[i] !== '-') continue;
      const a = s[i] === ' ' ? s.slice(0, i) : s.slice(0, i + 1), b = s.slice(i + 1);
      const w = Math.max(textWidth(a), textWidth(b));
      if (!best || w < best.w) best = { w: w, lines: [a, b] };
    }
    return best ? best.lines : [s];
  }
  const HALF = { circle: 11, square: 10, octagon: 13, tri: 13, end: 11 };
  // Lines [{ text, kind: 'name'|'lv'|'cost' }] placed on one side of a shape; returns { anchor, x, lines (with baselines), box }.
  function placeLabel(x, y, half, side, items) {
    const n = items.length, gap = 11;
    let b0, lx, anchor;
    if (side === 'b') { b0 = y + half + 12; lx = x; anchor = 'middle'; }
    else if (side === 'a') { b0 = y - half - 5 - (n - 1) * gap; lx = x; anchor = 'middle'; }
    else { b0 = y - (n - 1) * gap / 2 + 3.5; lx = side === 'r' ? x + half + 7 : x - half - 7; anchor = side === 'r' ? 'start' : 'end'; }
    const w = Math.max.apply(null, items.map(function (it) { return textWidth(it.text, it.kind); }));
    const x0 = anchor === 'middle' ? lx - w / 2 : anchor === 'start' ? lx : lx - w;
    return { anchor: anchor, x: lx, side: side,
      lines: items.map(function (it, i) { return { text: it.text, kind: it.kind, y: b0 + i * gap }; }),
      box: [x0, b0 - 10, x0 + w, b0 + (n - 1) * gap + 3] };
  }
  const LAYOUTS = {};
  // The finished drawing of one milestone's map: nodes (centre, half size, direction, label), edges (the polyline into each
  // unlock, centre to centre), the stub from line 2's triangle to the split, trunk, line names and the junction points.
  function layout(stage, kind) {
    const key = stage + ':' + kind;
    if (LAYOUTS[key]) return LAYOUTS[key];
    const R = ROUTES[stage][kind], wide = kind === 'wide', list = BY_STAGE[stage], start = list[0];
    const out = { stage: stage, kind: kind, route: ROUTES[stage].route, w: R.w || (wide ? 560 : 342), h: R.h || (wide ? 404 : 392),
      nodes: {}, edges: {}, stub: null, split: null, trunk: R.trunk || [], names: [], junctions: [] };
    const sh = wide ? 16 : 13, sx = R.start[0], sy = R.start[1];
    const startItems = wide ? wrapName(start.name, 48).map(function (t) { return { text: t, kind: 'bold' }; })
      : [{ text: start.name, kind: 'bold' }, { text: '10,000', kind: 'cost' }];
    out.nodes[start.id] = { x: sx, y: sy, half: sh, dir: 0, label: placeLabel(sx, sy, sh, R.start[2] || (wide ? 'b' : 'r'), startItems) };
    out.junctions.push([sx, sy]);
    out.trunk.forEach(function (pl) { out.junctions.push(pl[0], pl[pl.length - 1]); });
    const put = function (n, p, from) {
      if (!p) throw new Error('tree: the ' + key + ' drawing has no point for ' + n.id);
      const pts = [from].concat(p[3] || [], [[p[0], p[1]]]);
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const half = HALF[n.shape];
      const items = wrapName(n.short, p[4] || (wide ? 62 : 72)).map(function (t) { return { text: t, kind: 'name' }; });
      if (n.kind === 'upgrade') items.push({ text: '10/10', kind: 'lv' });
      out.edges[n.id] = pts;
      out.nodes[n.id] = { x: p[0], y: p[1], half: half, dir: Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI),
        label: placeLabel(p[0], p[1], half, p[2] || (wide ? 'b' : 'r'), items) };
      return [p[0], p[1]];
    };
    R.lines.forEach(function (L, li) {
      const ns = list.filter(function (n) { return n.line === li; });
      out.junctions.push(L.head);
      let from = L.head;
      ns.filter(function (n) { return !n.branch; }).forEach(function (n, i) { from = put(n, L.pts[i], from); });
      if (L.split) {
        out.split = L.split; out.stub = [from, L.split]; out.junctions.push(L.split);
        ['A', 'B'].forEach(function (br) {
          let f = L.split;
          ns.filter(function (n) { return n.branch === br; }).forEach(function (n, i) { f = put(n, L[br][i], f); });
        });
      }
      const nm = LINE_NAMES_OF(stage)[li].toUpperCase(), nw = textWidth(nm, 'line'), anchor = L.name[2] || 'start';
      const x0 = anchor === 'start' ? L.name[0] : anchor === 'end' ? L.name[0] - nw : L.name[0] - nw / 2;
      out.names.push({ text: nm, line: li, x: L.name[0], y: L.name[1], anchor: anchor, box: [x0, L.name[1] - 10, x0 + nw, L.name[1] + 3] });
    });
    LAYOUTS[key] = out;
    return out;
  }
  function LINE_NAMES_OF(stage) { return MAPS[stage].lines.map(function (l) { return l.name; }); }
  // Every segment of a drawing, with the unlocks at its ends (a segment may touch their shapes).
  function segmentsOf(L) {
    const segs = [];
    const add = function (pts, ends, owner) { for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], ends: ends, owner: owner, i: i }); };
    const startId = BY_STAGE[L.stage][0].id;
    L.trunk.forEach(function (pl, k) { add(pl, [startId], 'trunk' + k); });
    Object.keys(L.edges).forEach(function (id) {
      const n = BY_ID[id], pts = L.edges[id];
      const from = n.needs && L.nodes[n.needs] && L.nodes[n.needs].x === pts[0][0] && L.nodes[n.needs].y === pts[0][1] ? n.needs : null;
      add(pts, from ? [from, id] : [id], id);
    });
    if (L.stub) add(L.stub, [BY_STAGE[L.stage].filter(function (n) { return n.branch === 'A'; })[0].needs], 'stub');
    return segs;
  }
  function shapeBox(nd) { return [nd.x - nd.half, nd.y - nd.half, nd.x + nd.half, nd.y + nd.half]; }
  // The band around the upgrades a triangle raises, and a free spot for its "CAPS +3" label.
  function band(stage, kind, triId) {
    const L = layout(stage, kind), n = BY_ID[triId];
    if (!n || n.kind !== 'tri' || !n.span.length) return null;
    let box = null;
    n.span.forEach(function (id) {
      const nd = L.nodes[id];
      [shapeBox(nd), nd.label.box].forEach(function (b) {
        box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b.slice();
      });
    });
    box = [box[0] - 6, box[1] - 6, box[2] + 6, box[3] + 6].map(Math.round);
    const lw = textWidth('CAPS +3', 'band');
    // Candidate spots: above the band's top edge, then below its bottom edge, then just inside either, each sliding from
    // the right end to the left; then beside the band.
    const spots = [];
    [box[1] - 5, box[3] + 12, box[1] + 13, box[3] - 5].forEach(function (y) {
      for (let x = box[2] - 4; x - lw >= box[0] + 4; x -= 8) spots.push([x, y, 'end']);
    });
    for (let y = box[1] + 13; y <= box[3] - 5; y += 8) { spots.push([box[2] + 5, y, 'start']); spots.push([box[0] - 5, y, 'end']); }
    const segs = segmentsOf(L), boxes = [];
    Object.keys(L.nodes).forEach(function (id) { boxes.push(shapeBox(L.nodes[id]), L.nodes[id].label.box); });
    L.names.forEach(function (nm) { boxes.push(nm.box); });
    let pick = spots[0];
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i], x0 = s[2] === 'end' ? s[0] - lw : s[0], b = [x0 - 3, s[1] - 12, x0 + lw + 3, s[1] + 5];
      if (b[0] < 0 || b[1] < 0 || b[2] > L.w || b[3] > L.h) continue;
      if (boxes.some(function (o) { return boxHit(b, o); })) continue;
      if (segs.some(function (sg) { return segHitsBox(sg.a, sg.b, b); })) continue;
      pick = s; break;
    }
    return { box: box, label: { x: pick[0], y: pick[1], anchor: pick[2] } };
  }
  function boxHit(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }
  // Does the segment a-b pass through the box (Liang-Barsky clipping)?
  function segHitsBox(a, b, box) {
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const p = [-dx, dx, -dy, dy], q = [a[0] - box[0], box[2] - a[0], a[1] - box[1], box[3] - a[1]];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] <= 0) return false; continue; }
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return t0 < t1;
  }

  // The drawing rules, for the tests: only straight and 45 degree segments; no line crosses, overlaps or touches another
  // except at a junction (the trunk, the split) or an unlock's centre; no line runs through a shape other than its own
  // ends; no label touches another label, a shape or a line; everything inside the map.
  // d = { w, h, segs: [{ a, b, ends, owner, i }], shapes: [{ id, box }], labels: [{ id, box }], junctions: [[x, y]] }.
  function checkDrawing(d) {
    const bad = [], eps = 0.01;
    const near = function (p, q) { return Math.abs(p[0] - q[0]) < 0.5 && Math.abs(p[1] - q[1]) < 0.5; };
    const isJoint = function (p) { return d.junctions.some(function (q) { return near(p, q); }); };
    const cross = function (u, v) { return u[0] * v[1] - u[1] * v[0]; };
    const name = function (s) { return s.owner + ' (' + s.a.join(',') + ' to ' + s.b.join(',') + ')'; };
    d.segs.forEach(function (s) {
      const dx = Math.abs(s.b[0] - s.a[0]), dy = Math.abs(s.b[1] - s.a[1]);
      if ((dx < eps && dy < eps) || (dx > eps && dy > eps && Math.abs(dx - dy) > eps)) bad.push('not straight or 45 degrees: ' + name(s));
    });
    for (let i = 0; i < d.segs.length; i++) {
      for (let j = i + 1; j < d.segs.length; j++) {
        const s = d.segs[i], t = d.segs[j];
        if (s.owner === t.owner && Math.abs(s.i - t.i) <= 1) continue;
        const r = [s.b[0] - s.a[0], s.b[1] - s.a[1]], q = [t.b[0] - t.a[0], t.b[1] - t.a[1]], pq = [t.a[0] - s.a[0], t.a[1] - s.a[1]];
        const den = cross(r, q);
        if (Math.abs(den) < eps) {
          if (Math.abs(cross(pq, r)) > eps) continue; // parallel
          const rr = r[0] * r[0] + r[1] * r[1];
          const u0 = (pq[0] * r[0] + pq[1] * r[1]) / rr, u1 = u0 + (q[0] * r[0] + q[1] * r[1]) / rr;
          const lo = Math.max(0, Math.min(u0, u1)), hi = Math.min(1, Math.max(u0, u1));
          if (hi - lo > eps) bad.push('lines overlap: ' + name(s) + ' and ' + name(t));
          else if (hi - lo > -eps) { const p = [s.a[0] + lo * r[0], s.a[1] + lo * r[1]]; if (!isJoint(p)) bad.push('lines touch: ' + name(s) + ' and ' + name(t)); }
          continue;
        }
        const tt = cross(pq, q) / den, uu = cross(pq, r) / den;
        if (tt < -eps || tt > 1 + eps || uu < -eps || uu > 1 + eps) continue;
        const p = [s.a[0] + tt * r[0], s.a[1] + tt * r[1]];
        if (tt > eps && tt < 1 - eps && uu > eps && uu < 1 - eps) bad.push('lines cross: ' + name(s) + ' and ' + name(t));
        else if (!isJoint(p)) bad.push('lines touch: ' + name(s) + ' and ' + name(t));
      }
    }
    const inside = function (b) { return b[0] >= 0 && b[1] >= 0 && b[2] <= d.w && b[3] <= d.h; };
    const grow = function (b, g) { return [b[0] - g, b[1] - g, b[2] + g, b[3] + g]; };
    d.shapes.forEach(function (sh) {
      if (!inside(sh.box)) bad.push('shape outside the map: ' + sh.id);
      d.segs.forEach(function (s) { if (s.ends.indexOf(sh.id) < 0 && segHitsBox(s.a, s.b, grow(sh.box, -1))) bad.push('line through a shape: ' + name(s) + ' through ' + sh.id); });
    });
    d.labels.forEach(function (lb, k) {
      if (!inside(lb.box)) bad.push('label outside the map: ' + lb.id);
      d.labels.forEach(function (o, m) { if (m > k && boxHit(grow(lb.box, 0.5), grow(o.box, 0.5))) bad.push('labels touch: ' + lb.id + ' and ' + o.id); });
      d.shapes.forEach(function (sh) { if (boxHit(grow(lb.box, 0.5), grow(sh.box, 0.5))) bad.push('label touches a shape: ' + lb.id + ' and ' + sh.id); });
      d.segs.forEach(function (s) { if (segHitsBox(s.a, s.b, grow(lb.box, 1))) bad.push('label touches a line: ' + lb.id + ' and ' + name(s)); });
    });
    return bad;
  }
  // The drawing with the estimated label boxes (the browser test measures the real ones).
  function drawingOf(stage, kind) {
    const L = layout(stage, kind);
    const d = { w: L.w, h: L.h, segs: segmentsOf(L), shapes: [], labels: [], junctions: L.junctions.slice() };
    Object.keys(L.nodes).forEach(function (id) {
      const nd = L.nodes[id];
      d.shapes.push({ id: id, box: shapeBox(nd) });
      d.labels.push({ id: id, box: nd.label.box });
      d.junctions.push([nd.x, nd.y]);
    });
    L.names.forEach(function (nm) { d.labels.push({ id: 'line ' + (nm.line + 1) + ' name', box: nm.box }); });
    return d;
  }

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
  // Levels bought in the whole tree (each upgrade level, start node, triangle and end counts once).
  function bought(state) {
    const lv = (state.tree && state.tree.levels) || {};
    return Object.keys(lv).reduce(function (t, k) { return t + lv[k]; }, 0);
  }
  // The price of the next step: by kind and position along the line, raised by ownedGrowth for every step already
  // bought anywhere in the tree (so each purchase makes the next a little dearer).
  function cost(state, id, atLevel) {
    const n = BY_ID[id], c = cfg(state);
    const lv = atLevel !== undefined ? atLevel : level(state, id);
    const g = Math.pow(c.ownedGrowth || 1, bought(state));
    if (n.kind === 'start') return lv ? null : round(state, c.startCost * g);
    if (n.kind === 'tri') return lv ? null : round(state, c.triangleMult * levelOneCost(state, n) * g);
    if (n.kind === 'end') return lv ? null : round(state, c.endMult * levelOneCost(state, n) * g);
    if (lv >= cap(state, id)) return null;
    return round(state, levelOneCost(state, n) * Math.pow(c.levelGrowth, lv) * g);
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
    trianglesAround: trianglesAround, needsMet: needsMet, bought: bought,
    value: value, ownedOf: ownedOf, any: any, effectText: effectText, detailsText: detailsText, deferredNote: deferredNote,
    ROUTES: ROUTES, layout: layout, band: band, segmentsOf: segmentsOf, checkDrawing: checkDrawing, drawingOf: drawingOf,
    textWidth: textWidth, wrapName: wrapName, routeOf: function (stage) { return ROUTES[stage].route; }
  };
});
