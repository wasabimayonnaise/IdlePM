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
  // ('wide': the drawing is cropped to its own extent and scaled to fill the map area) and the phone map ('phone', 342 wide,
  // three columns top to bottom). Per map:
  //   start: [x, y, side] of the start node (a rectangle); s3: [x, y, dir] of the 3-way splitter that feeds the three lines
  //   (dir = the direction of travel in degrees: 0 right, 90 down, 180 left, 270 up; 45 steps also work); feed: bend points
  //   from the start node to the splitter.
  // Per line: leg: the splitter leg it leaves from ('L' or 'R', left or right of the direction of travel, or 'M' the middle);
  //   name: [x, y, anchor] of the line name (its baseline); pts: one point per unlock in line order, [x, y, side, via, max]:
  //   side of its label ('b' below, 'a' above, 'r' right, 'l' left; left out, the first free side is used, wide b a r l,
  //   phone r l b a), via: bend points between the previous point and this one, max: the label width before the name wraps
  //   (left out, the widest wrap that fits). A null x or y repeats the previous point's. Line 2 also has s2: [x, y, dir, legA]
  //   (its 2-way splitter after the triangle; branch A leaves from legA, branch B from the other leg), stub (bend points from
  //   the triangle to it), and A and B (the branch points). Only straight and 45 degree segments.
  const ROUTES = {
    ce: { route: 'trunk',
      wide: { start: [30, 190], s3: [72, 190, 0],
        lines: [
          { leg: 'L', name: [111, 40], pts: [[144, 60, null, [[null, 60]]], [208, 60], [272, 60], [336, 60], [400, 60], [464, 60], [528, 60]] },
          { leg: 'M', name: [111, 170], pts: [[144, 190], [208, 190], [272, 190]], s2: [312, 190, 0, 'L'],
            A: [[376, null], [440, null], [504, null]], B: [[376, 252, null, [[null, 252]]], [444, 252]] },
          { leg: 'R', name: [111, 300], pts: [[144, 320, null, [[null, 320]]], [208, 320], [272, 320], [336, 320], [400, 320], [464, 320]] }
        ] },
      phone: { h: 482, start: [137, 20], s3: [137, 50, 90],
        lines: [
          { leg: 'R', name: [36, 104], pts: [[24, 122, null, [[null, 88], [24, null]]], [24, 168], [24, 214], [24, 260], [24, 306], [24, 352], [24, 398]] },
          { leg: 'M', name: [149, 104], pts: [[137, 124], [137, 174], [137, 224]], s2: [137, 260, 90, 'R'],
            A: [[null, 322], [null, 372], [null, 422]], B: [[250, 392, null, [[164, 307], [227, 307], [227, 369]]], [250, 442]] },
          { leg: 'L', name: [262, 104], pts: [[250, 122, null, [[null, 88], [250, null]]], [250, 166], [250, 210], [250, 254], [250, 298], [250, 342]] }
        ] } },
    design: { route: 'staircase',
      wide: { start: [30, 150], s3: [72, 150, 0],
        lines: [
          { leg: 'L', name: [111, 19], pts: [[144, 40, null, [[null, 40]]], [204, 40], [264, 40], [349, 70, null, [[289, 40], [319, 70]]], [409, 70], [494, 100, null, [[434, 70], [464, 100]]], [554, 100]] },
          { leg: 'M', name: [111, 129], pts: [[144, 150], [204, 150], [264, 150]], s2: [304, 150, 0, 'L'],
            A: [[424, 180, null, [[361, null], [402, 180]]], [484, 180], [569, 210, null, [[509, 180], [539, 210]]]], B: [[null, 215], [null, 272]] },
          { leg: 'R', name: [111, 259], pts: [[144, 280, null, [[null, 280]]], [204, 280], [284, 310, null, [[229, 280], [259, 310]]], [344, 310], [424, 340, null, [[369, 310], [399, 340]]], [484, 340]] }
        ] },
      phone: { h: 527, start: [30, 20], s3: [30, 50, 90],
        lines: [
          { leg: 'R', name: [32, 112], pts: [[null, 136], [null, 182], [null, 228], [null, 274], [null, 320], [null, 366], [null, 412]] },
          { leg: 'M', name: [149, 134], pts: [[137, 152, null, [[null, 98], [117, null], [137, 118]]], [137, 198], [137, 244]], s2: [137, 278, 90, 'L'],
            A: [[250, 418, null, [[164, 325], [229, 325], [229, 397]]], [250, 462], [250, 506]], B: [[null, 342], [null, 392]] },
          { leg: 'L', name: [262, 154], pts: [[250, 172, null, [[null, 84], [230, null], [250, 104]]], [250, 214], [250, 256], [250, 298], [250, 340], [250, 382]] }
        ] } },
    permit: { route: 'fan',
      wide: { start: [30, 202], s3: [72, 202, 0],
        lines: [
          { leg: 'L', name: [224, 36], pts: [[151, 145], [205, 91, 'l'], [288, 60, null, [[236, 60]]], [348, 60], [408, 60], [468, 60], [528, 60]] },
          { leg: 'M', name: [150, 186], pts: [[172, 202], [230, 202], [288, 202]], s2: [328, 202, 0, 'R'],
            A: [[396, null], [452, null], [508, null]], B: [[424, 162, 'a', [[null, 162]]], [490, 162, 'a']] },
          { leg: 'R', name: [224, 372], pts: [[151, 259], [205, 313, 'l'], [288, 344, 'a', [[236, 344]]], [348, 344, 'a'], [408, 344, 'a'], [468, 344, 'a']] }
        ] },
      phone: { h: 524, start: [137, 20], s3: [137, 50, 90],
        lines: [
          { leg: 'R', name: [12, 104], pts: [[86, 129, null, [[null, 88]]], [24, 212, null, [[24, 191]]], [24, 258], [24, 304], [24, 350], [24, 396], [24, 442]] },
          { leg: 'M', name: [149, 188], pts: [[137, 208], [137, 254], [137, 300]], s2: [137, 332, 90, 'R'],
            A: [[null, 396], [null, 442], [null, 488]], B: [[250, 454, null, [[164, 379], [227, 379], [227, 431]]], [250, 500]] },
          { leg: 'L', name: [330, 104, 'end'], pts: [[188, 129, null, [[null, 88]]], [250, 212, null, [[250, 191]]], [250, 258], [250, 304], [250, 350], [250, 396]] }
        ] } },
    construction: { route: 'street',
      wide: { start: [28, 26], s3: [70, 26, 0],
        lines: [
          { leg: 'L', name: [202, 72], pts: [[230, 90, null, [[190, null], [190, 90]]], [286, 90], [342, 90], [398, 90], [454, 90], [510, 90], [566, 90]] },
          { leg: 'M', name: [162, 182], pts: [[190, 200, null, [[150, null], [150, 200]]], [250, 200], [310, 200]], s2: [350, 200, 0, 'L'],
            A: [[412, null], [468, null], [524, null]], B: [[null, 262], [null, 318]] },
          { leg: 'R', name: [122, 336], pts: [[150, 360, null, [[110, null], [110, 360]]], [210, 360], [270, 360], [330, 360], [390, 360], [450, 360]] }
        ] },
      phone: { h: 492, start: [24, 20], s3: [24, 50, 90],
        lines: [
          { leg: 'R', name: [30, 118], pts: [[null, 136], [null, 182], [null, 228], [null, 274], [null, 320], [null, 366], [null, 412]] },
          { leg: 'M', name: [149, 117], pts: [[137, 136, null, [[null, 100], [137, null]]], [137, 184], [137, 232]], s2: [137, 268, 90, 'R'],
            A: [[null, 330], [null, 380], [null, 430]], B: [[250, 400, null, [[164, 315], [229, 315], [229, 379]]], [250, 448]] },
          { leg: 'L', name: [262, 104], pts: [[250, 122, null, [[null, 86], [250, null]]], [250, 166], [250, 210], [250, 254], [250, 298], [250, 342]] }
        ] } },
    activation: { route: 'u-turn',
      wide: { start: [30, 190], s3: [72, 190, 0],
        lines: [
          { leg: 'L', name: [111, 86], pts: [[144, 104, null, [[null, 104]]], [204, 104], [264, 104], [324, 104], [324, 30, null, [[354, 104], [384, 74], [384, 60], [354, 30]]], [264, 30], [204, 30]] },
          { leg: 'M', name: [111, 172], pts: [[144, 190], [204, 190], [264, 190]], s2: [304, 190, 0, 'R'],
            A: [[368, null], [434, null], [500, null]], B: [[396, 150, null, [[null, 150]]], [462, 150]] },
          { leg: 'R', name: [111, 258], pts: [[144, 276, null, [[null, 276]]], [204, 276], [264, 276], [324, 276], [324, 350, null, [[354, 276], [384, 306], [384, 320], [354, 350]]], [264, 350], [204, 350]] }
        ] },
      phone: { h: 502, start: [165, 20], s3: [165, 50, 90],
        lines: [
          { leg: 'R', name: [36, 104], pts: [[24, 122, null, [[null, 88], [24, null]]], [24, 168], [24, 214], [24, 260], [24, 306], [70, 452, 'b', [[24, 432], [44, 452]], 46], [124, 452, 'b', null, 46]] },
          { leg: 'M', name: [177, 104], pts: [[165, 122, 'r', null, 50], [165, 168, 'r', null, 50], [165, 214, 'r', null, 50]], s2: [165, 246, 90, 'R'],
            A: [[null, 306, 'r', null, 50], [null, 352, 'r', null, 50], [null, 398, 'r', null, 50]], B: [[250, 310, 'r', [[null, 286], [226, null]], 44], [250, 360, 'r', null, 44]] },
          { leg: 'L', name: [306, 78, 'end'], pts: [[318, 140, 'l', [[null, 88], [318, null]], 60], [318, 186, 'l', null, 60], [318, 232, 'l', null, 60], [290, 452, 'b', [[318, 432], [298, 452]], 46], [236, 452, 'b', null, 46], [182, 452, 'b', null, 46]] }
        ] } }
  };
  // The splitter symbol: a circle the incoming line arrives at; two legs run from its sides (tangent, in the direction of
  // travel) past it by about one diameter; a 3-way splitter has a shorter middle leg from its far side. The lines leave from
  // the legs' ends. r: radius; out: the outer legs' reach from the centre; mid: the middle leg's.
  const SPLIT = { wide: { r: 11, out: 33, mid: 27 }, phone: { r: 10, out: 30, mid: 25 } };
  const r3 = function (v) { const q = Math.round(v * 1000) / 1000; return q === 0 ? 0 : q; };
  function splitter(id, x, y, dir, ways, kind) {
    const g = SPLIT[kind], a = dir * Math.PI / 180, d = [Math.cos(a), Math.sin(a)], nv = [d[1], -d[0]]; // nv: left of travel
    const P = function (side, along) { return [r3(x + nv[0] * side + d[0] * along), r3(y + nv[1] * side + d[1] * along)]; };
    const legs = { L: [P(g.r, 0), P(g.r, g.out)], R: [P(-g.r, 0), P(-g.r, g.out)] };
    if (ways === 3) legs.M = [P(0, g.r), P(0, g.mid)];
    return { id: id, x: x, y: y, r: g.r, dir: dir, ways: ways, legs: legs };
  }
  // Label metrics, measured in the game's fonts at text scale 1: Space Grotesk at 10px, per character (other characters count
  // 6.2); Space Mono at 9px is 5.5 a character (6.5 with the line names' letter spacing). A text box reaches 10 above its
  // baseline and 3 below; label lines are 11 apart. Everything scales with the map's text scale k.
  const CW = { ' ': 2.6, '-': 4.6, '.': 2.5, ',': 2.5, '/': 3.7, '&': 6, '+': 6.2, '1': 4.2, f: 4.4, i: 2.5, j: 2.5, l: 2.5, r: 3.8, s: 5.3, t: 4.6,
    k: 5.4, v: 5.4, z: 5.2, a: 5.8, m: 8.6, w: 8, I: 2.5, M: 8.7, W: 8.8, E: 5.6, F: 5.4, L: 5.5, T: 5.9, Z: 5.8 };
  function textWidth(s, kind, k) {
    k = k || 1;
    if (kind === 'lv' || kind === 'cost' || kind === 'band') return s.length * 5.5 * k;
    if (kind === 'line') return (s.length * 6.5 - 1) * k;
    let w = 0;
    for (let i = 0; i < s.length; i++) w += CW[s[i]] || 6.2;
    return (kind === 'bold' ? w * 1.07 : w) * k;
  }
  // A name wider than max wraps to two lines at the space or hyphen that keeps the longer line shortest.
  function wrapName(s, max, k) {
    if (textWidth(s, 'name', k) <= max) return [s];
    let best = null;
    for (let i = 1; i < s.length - 1; i++) {
      if (s[i] !== ' ' && s[i] !== '-') continue;
      const a = s[i] === ' ' ? s.slice(0, i) : s.slice(0, i + 1), b = s.slice(i + 1);
      const w = Math.max(textWidth(a, 'name', k), textWidth(b, 'name', k));
      if (!best || w < best.w) best = { w: w, lines: [a, b] };
    }
    return best ? best.lines : [s];
  }
  const HALF = { circle: 11, square: 10, octagon: 13, tri: 13, end: 11 };
  const START = { wide: [22, 15], phone: [18, 12] };
  // The least gap between two labels on desktop, in CSS pixels as rendered (checkDrawing; on a phone labels may not touch).
  // Placement keeps LABEL_SAFE map units more, since its text widths are estimates.
  const LABEL_GAP_PX = 4, LABEL_SAFE = 1.5; // the start rectangle's half width and half height (44 x 30; 36 x 24)
  // Lines [{ text, kind: 'name'|'lv'|'cost'|'bold' }] placed on one side of a shape (half width hw, half height hh) at text
  // scale k; returns { anchor, x, side, lines (with baselines), box }.
  function placeLabel(x, y, hw, hh, side, items, k) {
    const n = items.length, gap = 11 * k;
    let b0, lx, anchor;
    if (side === 'b') { b0 = y + hh + 2 + 10 * k; lx = x; anchor = 'middle'; }
    else if (side === 'a') { b0 = y - hh - 2 - 3 * k - (n - 1) * gap; lx = x; anchor = 'middle'; }
    else { b0 = y - (n - 1) * gap / 2 + 3.5 * k; lx = side === 'r' ? x + hw + 7 : x - hw - 7; anchor = side === 'r' ? 'start' : 'end'; }
    const w = Math.max.apply(null, items.map(function (it) { return textWidth(it.text, it.kind, k); }));
    const x0 = anchor === 'middle' ? lx - w / 2 : anchor === 'start' ? lx : lx - w;
    return { anchor: anchor, x: lx, side: side,
      lines: items.map(function (it, i) { return { text: it.text, kind: it.kind, y: b0 + i * gap }; }),
      box: [x0, b0 - 10 * k, x0 + w, b0 + (n - 1) * gap + 3 * k] };
  }
  // The desktop map area in CSS pixels: each desktop drawing is cropped to its extent (plus PAD) and scaled to fill it, with
  // its text scale k chosen so that names show at NAME_PX or more.
  const WIDE_AREA = { w: 578, h: 406 }, NAME_PX = 11, PAD = 12;
  const LAYOUTS = {};
  const res = function (p, prev) { return [p[0] === null || p[0] === undefined ? prev[0] : p[0], p[1] === null || p[1] === undefined ? prev[1] : p[1]]; };
  // One drawing at text scale k: nodes (centre, half sizes, direction, label), edges (the polyline into each unlock, centre
  // to centre), the feed (start node to the 3-way splitter), the stub (line 2's triangle to its 2-way splitter), the
  // splitters, line names and the junction points (leg ends).
  function build(stage, kind, k) {
    const R = ROUTES[stage][kind], wide = kind === 'wide', list = BY_STAGE[stage], start = list[0];
    const out = { stage: stage, kind: kind, route: ROUTES[stage].route, k: k, nodes: {}, edges: {}, feed: null, stub: null, splitters: [], names: [], junctions: [] };
    const sz = START[kind];
    out.nodes[start.id] = { x: R.start[0], y: R.start[1], half: sz[0], hw: sz[0], hh: sz[1], dir: 0 };
    const s3 = splitter('split3', R.s3[0], R.s3[1], R.s3[2] || 0, 3, kind);
    out.splitters.push(s3);
    out.feed = [[R.start[0], R.start[1]]].concat(R.feed || [], [[s3.x, s3.y]]);
    const specs = {};
    const put = function (n, p, from) {
      if (!p) throw new Error('tree: the ' + stage + ':' + kind + ' drawing has no point for ' + n.id);
      const pts = [from];
      (p[3] || []).forEach(function (v) { pts.push(res(v, pts[pts.length - 1])); });
      const at = res(p, pts[pts.length - 1]);
      pts.push(at);
      const a = pts[pts.length - 2], b = pts[pts.length - 1], half = HALF[n.shape];
      out.edges[n.id] = pts;
      out.nodes[n.id] = { x: at[0], y: at[1], half: half, hw: half, hh: half, dir: Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) };
      specs[n.id] = { side: p[2], max: p[4] };
      return at;
    };
    R.lines.forEach(function (L, li) {
      const ns = list.filter(function (n) { return n.line === li; });
      let from = s3.legs[L.leg][1];
      out.junctions.push(from);
      ns.filter(function (n) { return !n.branch; }).forEach(function (n, i) { from = put(n, L.pts[i], from); });
      if (L.s2) {
        const s2 = splitter('split2', L.s2[0], L.s2[1], L.s2[2] || 0, 2, kind), legA = L.s2[3] || 'L';
        out.splitters.push(s2);
        out.stub = [from].concat(L.stub || [], [[s2.x, s2.y]]);
        [['A', legA], ['B', legA === 'L' ? 'R' : 'L']].forEach(function (b) {
          let f = s2.legs[b[1]][1];
          out.junctions.push(f);
          ns.filter(function (n) { return n.branch === b[0]; }).forEach(function (n, i) { f = put(n, L[b[0]][i], f); });
        });
      }
      const nm = LINE_NAMES_OF(stage)[li].toUpperCase(), nw = textWidth(nm, 'line', k), anchor = L.name[2] || 'start';
      const x0 = anchor === 'start' ? L.name[0] : anchor === 'end' ? L.name[0] - nw : L.name[0] - nw / 2;
      out.names.push({ text: nm, line: li, x: L.name[0], y: L.name[1], anchor: anchor, box: [x0, L.name[1] - 10 * k, x0 + nw, L.name[1] + 3 * k] });
    });
    // Labels, in line order once every line and shape is known: a fixed side, or the first side (and the widest wrap) where
    // the label touches nothing.
    const segs = segmentsOf(out), shapes = shapesOf(out), placed = out.names.map(function (nm) { return nm.box; });
    const frame = wide ? null : [0, 0, 342, R.h];
    // On desktop the scale is about NAME_PX / (10 k) pixels per unit, so the label gap in units is about LABEL_GAP_PX x 10 k / NAME_PX.
    const lg = wide ? LABEL_GAP_PX * 10 * k / NAME_PX + LABEL_SAFE : 1;
    const free = function (b) {
      const g = grow(b, 1);
      if (frame && (b[0] < frame[0] || b[1] < frame[1] || b[2] > frame[2] || b[3] > frame[3])) return false;
      return !shapes.some(function (s) { return boxHit(g, s.box); }) && !placed.some(function (o) { return boxHit(grow(b, lg), o); }) &&
        !segs.some(function (s) { return segHitsBox(s.a, s.b, grow(g, 1)); });
    };
    const sn = out.nodes[start.id];
    const startItems = wide ? wrapName(start.name, 48 * k, k).map(function (t) { return { text: t, kind: 'bold' }; })
      : [{ text: start.name, kind: 'bold' }, { text: '10,000', kind: 'cost' }];
    sn.label = placeLabel(sn.x, sn.y, sn.hw, sn.hh, R.start[2] || (wide ? 'b' : 'r'), startItems, k);
    placed.push(sn.label.box);
    list.slice(1).forEach(function (n) {
      const nd = out.nodes[n.id], sp = specs[n.id];
      const sides = sp.side ? [sp.side] : wide ? ['b', 'a', 'r', 'l'] : ['r', 'l', 'b', 'a'];
      const maxes = sp.max ? [sp.max] : wide ? [62, 50, 40] : [72, 56, 44];
      let first = null, pick = null;
      for (let i = 0; i < sides.length && !pick; i++) {
        for (let j = 0; j < maxes.length && !pick; j++) {
          const items = wrapName(n.short, maxes[j] * k, k).map(function (t) { return { text: t, kind: 'name' }; });
          if (n.kind === 'upgrade') items.push({ text: '10/10', kind: 'lv' });
          const lb = placeLabel(nd.x, nd.y, nd.hw, nd.hh, sides[i], items, k);
          if (!first) first = lb;
          if (free(lb.box)) pick = lb;
        }
      }
      nd.label = pick || first;
      placed.push(nd.label.box);
    });
    return out;
  }
  // The finished drawing of one milestone's map (cached). Desktop: its viewBox (vb) is cropped to the drawing and scale is
  // the CSS pixels per unit that fill WIDE_AREA; k grows until names show at NAME_PX. Phone: 342 x h at scale 1.
  function layout(stage, kind) {
    const key = stage + ':' + kind;
    if (LAYOUTS[key]) return LAYOUTS[key];
    let out;
    if (kind === 'wide') {
      let k = 1;
      for (let i = 0; i < 30; i++) {
        out = build(stage, kind, k);
        const bb = extentOf(out), w = bb[2] - bb[0] + 2 * PAD, h = bb[3] - bb[1] + 2 * PAD;
        const s = Math.min(WIDE_AREA.w / w, WIDE_AREA.h / h);
        out.vb = [r3(bb[0] - PAD), r3(bb[1] - PAD), r3(w), r3(h)]; out.scale = s;
        const need = NAME_PX / 10 / s;
        if (need <= k + 1e-9) break;
        k = Math.ceil(need * 200 - 1e-9) / 200;
      }
    } else {
      out = build(stage, kind, 1);
      out.vb = [0, 0, 342, ROUTES[stage][kind].h]; out.scale = 1;
    }
    out.x0 = out.vb[0]; out.y0 = out.vb[1]; out.w = out.vb[2]; out.h = out.vb[3];
    out.px = [Math.round(out.w * out.scale), Math.round(out.h * out.scale)];
    LAYOUTS[key] = out;
    return out;
  }
  function LINE_NAMES_OF(stage) { return MAPS[stage].lines.map(function (l) { return l.name; }); }
  // Every segment of a drawing, with the shapes at its ends (a segment may touch those): the feed, the splitter legs, each
  // unlock's incoming line, the stub.
  function segmentsOf(L) {
    const segs = [];
    const add = function (pts, ends, owner) { for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], ends: ends, owner: owner, i: i }); };
    const startId = BY_STAGE[L.stage][0].id;
    add(L.feed, [startId, 'split3'], 'feed');
    L.splitters.forEach(function (sp) { Object.keys(sp.legs).forEach(function (key) { add(sp.legs[key], [sp.id], sp.id + '-' + key); }); });
    Object.keys(L.edges).forEach(function (id) {
      const n = BY_ID[id], pts = L.edges[id];
      const from = n.needs && L.nodes[n.needs] && L.nodes[n.needs].x === pts[0][0] && L.nodes[n.needs].y === pts[0][1] ? n.needs : null;
      add(pts, from ? [from, id] : [id], id);
    });
    if (L.stub) add(L.stub, [BY_STAGE[L.stage].filter(function (n) { return n.branch === 'A'; })[0].needs, 'split2'], 'stub');
    return segs;
  }
  function shapeBox(nd) { return [nd.x - nd.hw, nd.y - nd.hh, nd.x + nd.hw, nd.y + nd.hh]; }
  function shapesOf(L) {
    return Object.keys(L.nodes).map(function (id) { return { id: id, box: shapeBox(L.nodes[id]) }; })
      .concat(L.splitters.map(function (sp) { return { id: sp.id, box: [sp.x - sp.r, sp.y - sp.r, sp.x + sp.r, sp.y + sp.r] }; }));
  }
  // The drawing's extent: shapes, labels, line names and lines.
  function extentOf(L) {
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    const take = function (b) { bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; };
    shapesOf(L).forEach(function (s) { take(s.box); });
    Object.keys(L.nodes).forEach(function (id) { take(L.nodes[id].label.box); });
    L.names.forEach(function (nm) { take(nm.box); });
    segmentsOf(L).forEach(function (s) { take([s.a[0], s.a[1], s.a[0], s.a[1]]); take([s.b[0], s.b[1], s.b[0], s.b[1]]); });
    return bb;
  }
  // A selected triangle: the upgrades it raises (they glow) and a free spot beside it for "CAPS +3".
  function caps(stage, kind, triId) {
    const L = layout(stage, kind), n = BY_ID[triId];
    if (!n || n.kind !== 'tri' || n.stage !== stage) return null;
    const nd = L.nodes[triId], k = L.k, lw = textWidth('CAPS +3', 'band', k), x = nd.x, y = nd.y;
    const lg = kind === 'wide' ? LABEL_GAP_PX / L.scale + LABEL_SAFE : 2;
    const segs = segmentsOf(L), boxes = shapesOf(L).map(function (s) { return s.box; }), labels = [];
    Object.keys(L.nodes).forEach(function (id) { labels.push(L.nodes[id].label.box); });
    L.names.forEach(function (nm) { labels.push(nm.box); });
    const spots = [];
    // Each spot keeps the label's near edge D away from the centre, outside the selected ring (r 23 on desktop).
    [25, 31, 38, 46].forEach(function (D) {
      const c = D * 0.72;
      spots.push([x + D, y + 3.5 * k, 'start'], [x - D, y + 3.5 * k, 'end'], [x, y - D - 3 * k, 'middle'], [x, y + D + 10 * k, 'middle'],
        [x + c, y - c - 3 * k, 'start'], [x - c, y - c - 3 * k, 'end'], [x + c, y + c + 10 * k, 'start'], [x - c, y + c + 10 * k, 'end']);
    });
    const boxAt = function (s) { const x0 = s[2] === 'end' ? s[0] - lw : s[2] === 'middle' ? s[0] - lw / 2 : s[0]; return [x0, s[1] - 10 * k, x0 + lw, s[1] + 3 * k]; };
    let pick = null;
    for (let i = 0; i < spots.length && !pick; i++) {
      const b = boxAt(spots[i]), g = grow(b, 2);
      if (b[0] < L.x0 || b[1] < L.y0 || b[2] > L.x0 + L.w || b[3] > L.y0 + L.h) continue;
      if (boxes.some(function (o) { return boxHit(g, o); }) || labels.some(function (o) { return boxHit(grow(b, lg), o); })) continue;
      if (segs.some(function (sg) { return segHitsBox(sg.a, sg.b, grow(g, 1)); })) continue;
      pick = spots[i];
    }
    pick = pick || spots[0];
    return { ids: n.span.slice(), label: { x: r3(pick[0]), y: r3(pick[1]), anchor: pick[2], box: boxAt(pick) } };
  }
  function grow(b, g) { return [b[0] - g, b[1] - g, b[2] + g, b[3] + g]; }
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
  // except at a junction (a splitter leg's end) or an unlock's centre; no line runs through a shape other than its own
  // ends; no label touches another label, a shape or a line; everything inside the map.
  // d = { x0, y0, w, h, segs: [{ a, b, ends, owner, i }], shapes: [{ id, box }], labels: [{ id, box }], junctions: [[x, y]] }.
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
    const x0 = d.x0 || 0, y0 = d.y0 || 0;
    const inside = function (b) { return b[0] >= x0 && b[1] >= y0 && b[2] <= x0 + d.w && b[3] <= y0 + d.h; };
    d.shapes.forEach(function (sh) {
      if (!inside(sh.box)) bad.push('shape outside the map: ' + sh.id);
      d.segs.forEach(function (s) { if (s.ends.indexOf(sh.id) < 0 && segHitsBox(s.a, s.b, grow(sh.box, -1))) bad.push('line through a shape: ' + name(s) + ' through ' + sh.id); });
    });
    const gap = (d.gap || 1) / 2; // labels keep at least d.gap apart
    d.labels.forEach(function (lb, k) {
      if (!inside(lb.box)) bad.push('label outside the map: ' + lb.id);
      d.labels.forEach(function (o, m) { if (m > k && boxHit(grow(lb.box, gap), grow(o.box, gap))) bad.push('labels too close: ' + lb.id + ' and ' + o.id); });
      d.shapes.forEach(function (sh) { if (boxHit(grow(lb.box, 0.5), grow(sh.box, 0.5))) bad.push('label touches a shape: ' + lb.id + ' and ' + sh.id); });
      d.segs.forEach(function (s) { if (segHitsBox(s.a, s.b, grow(lb.box, 1))) bad.push('label touches a line: ' + lb.id + ' and ' + name(s)); });
    });
    return bad;
  }
  // The drawing with the estimated label boxes (the browser test measures the real ones). Splitters are shapes too. gap: the
  // least gap between two labels, in map units.
  function drawingOf(stage, kind) {
    const L = layout(stage, kind);
    const d = { x0: L.x0, y0: L.y0, w: L.w, h: L.h, segs: segmentsOf(L), shapes: shapesOf(L), labels: [], junctions: L.junctions.slice(),
      gap: kind === 'wide' ? LABEL_GAP_PX / L.scale : 1 }; // map units: LABEL_GAP_PX as rendered on desktop
    Object.keys(L.nodes).forEach(function (id) {
      const nd = L.nodes[id];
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
    ROUTES: ROUTES, layout: layout, caps: caps, splitter: splitter, segmentsOf: segmentsOf, shapesOf: shapesOf, checkDrawing: checkDrawing, drawingOf: drawingOf,
    textWidth: textWidth, wrapName: wrapName, routeOf: function (stage) { return ROUTES[stage].route; }, WIDE_AREA: WIDE_AREA, NAME_PX: NAME_PX
  };
});
