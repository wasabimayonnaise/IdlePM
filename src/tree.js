// Idle PM - the tech tree (Build 15, design/tree-v2.md): five milestone maps as data, and the pure rules on top of them:
// levels and level caps, unlock order, costs, buying with bonus passings, the effect values the engine reads, and each
// map's drawing (desktop and phone) with the rules it must keep. No DOM.
//
// Every milestone uses the same shape pattern (design/tech-tree.md section 1); a start node in the middle has four ports,
// A and C on its top edge, B and D on its bottom edge, and one line leaves each:
//   A: circle, square, triangle, hexagon, circle, triangle, end
//   B: square, circle, triangle, then two branches that never re-join: branch A hexagon, triangle, end; branch B square, end
//   C: hexagon, circle, triangle, square, triangle, end
//   D: circle, square, triangle, hexagon, end (the milestone's auto-clicker)
// Level caps by shape: circle 2, square 4, hexagon 8, end 2. An owned triangle adds +3 to every upgrade after it on its
// line, up to the next triangle or the end (through a split into both branches); it never raises anything before it. The
// upgrades before a line's first triangle are fed by the start node, which has 3 levels: each level after the first adds
// +1 to their caps. Triangles are bought once; everything else has levels. Words shown to the player: upgrade, level,
// level cap, the line and unlock names (never the design names of the pieces).
//
// State (state.tree, kept for the whole Project): { levels: { id: n }, flags: { 'lessons:<stage>': pct, 'postMortem:<stage>':
// share }, week: { designStarts }, hubCount: { hub: n }, streak: { stage: n }, pending: [{ label, amount }], redrawn? }.
// Costs and caps come from state.config.tree. Effect sizes below are placeholders for Balance.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.tree = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STAGES = ['ce', 'design', 'permit', 'construction', 'activation'];
  const STAGE_NAMES = { ce: 'Capacity Engineering', design: 'Design', permit: 'Permitting', construction: 'Construction', activation: 'Activation' };
  const BADGES = { ce: 'CAP', design: 'DES', permit: 'PER', construction: 'CON', activation: 'ACT' };
  const SHEETS = { ce: 'CE-1', design: 'DES-2', permit: 'PER-3', construction: 'CON-4', activation: 'ACT-5' };
  const PORTS = ['A', 'B', 'C', 'D'];
  const LINE_COLORS = ['#5AB8FF', '#FFB547', '#B79BFF', '#D6CEF5']; // A blue, B tree-amber, C light violet, D silver
  const LINE_DASH = ['9 5', '12 4 2 4', '5 4', '2 4 8 4'];          // A long dashes, B dash-dot, C short dashes, D dot-dash
  const TRUNK_COLOR = '#9B7BFF';
  // The shape pattern, by line; '|' marks the split on line B (branch A, then branch B).
  const PATTERN = [
    ['circle', 'square', 'tri', 'hex', 'circle', 'tri', 'end'],
    ['square', 'circle', 'tri', '|', 'hex', 'tri', 'end', '|', 'square', 'end'],
    ['hex', 'circle', 'tri', 'square', 'tri', 'end'],
    ['circle', 'square', 'tri', 'hex', 'end']
  ];

  // Effect specs (per level for upgrades and ends). Types the engine applies:
  //   speed, click, slot, housings {min|max}, aged, closeout, issueWork, issueChance, risky, signOff, rawPct, sameHub,
  //   lessons, postMortem, riskyWin {amount, lossShare, streak, cleanMonth, perfectMonth}, passProtect, noLossPassings,
  //   templateCut {template, field}, templateFree {template, field}, hubBatch, typical, standingPermit, mobilized, cutover,
  //   ability, amp (a plain triangle), and line D's auto (clicks a second), autoWeight (%), autoSecond, autoRate, autoAll.
  // An end's level 1 is its effect; each further level adds `next` ({ type, per }: read by value() like any upgrade's).
  // deferred: 'end' (shown, no effect yet; a deferred end cannot be bought): the ten draft, token and perk ends.
  const U = function (name, short, effect, extra) { return Object.assign({ name: name, short: short, effect: effect }, extra || {}); };
  const ability = function (name, every, text) { return { type: 'ability', ability: name, every: every, text: text }; };
  const amp = { type: 'amp' };
  const RISKY_WIN = 150; // (Balance) bonus passings for a Risky win with the milestone's line B end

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
          U('Capacity Planner', 'Capacity Planner', amp),
          U('Capacity Lead', 'Cap. Lead', { type: 'none', text: 'Drafts offer 4 cards instead of 3.' }, { deferred: 'end' })] },
        { name: 'Forecasting', nodes: [
          U('Survey Margin', 'Survey', { type: 'issueWork', per: 8 }),
          U('Data Hygiene', 'Data Hygiene', { type: 'issueChance', per: 4 }),
          U('Utilization Dashboard', 'Dashboard', ability('Forecast', 2, 'shows which milestone next week\'s issue will hit, if any'))],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('War Room', 'War Room', ability('Escalate', 6, 'the open Capacity Engineering issue\'s Risky roll is an automatic win')),
            U('Risk Register', 'Risk Register', { type: 'riskyWin', amount: RISKY_WIN })],
          B: [
            U('Lessons Learned', 'Lessons', { type: 'lessons', per: 10 }),
            U('Post-Mortem', 'Post-Mortem', { type: 'postMortem' })] },
        { name: 'Delivery', nodes: [
          U('Closeout Push', 'Closeout', { type: 'closeout', per: 8 }),
          U('Sign-off Pay', 'Sign-off Pay', { type: 'signOff', per: 15 }),
          U('Hub Batching', 'Hub Batch', { type: 'hubBatch', pct: 10 }),
          U('Headroom', 'Headroom', { type: 'rawPct', per: 1 }),
          U('Node Split Program', 'Node Split', ability('Node Split', 5, 'the next 5 Jobs to finish Capacity Engineering get +25% passings')),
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
          U('CAD Station', 'CAD Station', amp),
          U('Design Lead', 'Design Lead', { type: 'none', text: 'One free reroll at each month close (no token used).' }, { deferred: 'end' })] },
        { name: 'Walkout', nodes: [
          U('Walkout Notes', 'Walkout Notes', { type: 'issueWork', per: 8 }),
          U('Easement Check', 'Easement', { type: 'issueChance', per: 4 }),
          U('Right-of-Way Desk', 'Right-of-Way', ability('Reroute', 4, 'the open Design issue\'s Safe cost is cut by 75%'))],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('Peer Review', 'Peer Review', ability('Second Look', 4, 'a failed Design Risky roll is rolled again at +15% odds')),
            U('Design Review Board', 'Review Board', { type: 'riskyWin', amount: RISKY_WIN, streak: 3 })],
          B: [
            U('Passing Protection', 'Protection', { type: 'passProtect', per: 3 }),
            U('Contingency Route', 'Contingency', { type: 'noLossPassings' })] },
        { name: 'Delivery', nodes: [
          U('Plot Review', 'Plot Review', { type: 'closeout', per: 8 }),
          U('Approval Pay', 'Approval Pay', { type: 'signOff', per: 15 }),
          U('Typical Section', 'Typical Section', { type: 'typical', per: 2, max: 10 }),
          U('Efficient Route', 'Efficient Route', { type: 'rawPct', per: 1 }),
          U('Value Engineering', 'Value Eng.', ability('Redesign', 5, 'the 2 Jobs in Design with the most housings get +30% passings')),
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
          U('Permit Clerk', 'Permit Clerk', amp),
          U('Permit Lead', 'Permit Lead', { type: 'none', text: 'Upgrade tokens raise a card two tiers instead of one.' }, { deferred: 'end' })] },
        { name: 'Plan Check', nodes: [
          U('Pre-Check', 'Pre-Check', { type: 'issueWork', per: 8 }),
          U('Complete Packets', 'Packets', { type: 'issueChance', per: 4 }),
          U('Plan Checker Liaison', 'Liaison', ability('Pre-Submittal Meeting', 5, 'the next 2 Permitting issues are skipped'))],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('Revision Desk', 'Revision Desk', ability('Fast Resubmit', 5, 'a Job sent back to Design stays in Permitting, progress kept')),
            U('Resubmittal Record', 'Resubmittal', { type: 'riskyWin', amount: RISKY_WIN, lossShare: 0.25 })],
          B: [
            U('Saved Progress', 'Saved Progress', { type: 'savedProgress', per: 10 }),
            U('Paperless Filing', 'Paperless', { type: 'keepAllProgress' })] },
        { name: 'City Hall', nodes: [
          U('Final Review', 'Final Review', { type: 'closeout', per: 8 }),
          U('Issued Pay', 'Issued Pay', { type: 'signOff', per: 15 }),
          U('Standing Permit', 'Standing Permit', { type: 'standingPermit', every: 3, pct: 25 }),
          U('Wider Scope', 'Wider Scope', { type: 'rawPct', per: 1 }),
          U('Master Agreement', 'Master Agmt.', ability('Blanket Permit', 5, 'the 4 Jobs at the front of the Permitting queue start 75% done')),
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
          U('Crew Dispatch', 'Crew Dispatch', amp),
          U('Construction Manager', 'Const. Manager', { type: 'none', text: 'Once a month, keep one draft card in reserve to take in a later draft.' }, { deferred: 'end' })] },
        { name: 'Locates', nodes: [
          U('Pothole First', 'Pothole First', { type: 'issueWork', per: 8 }),
          U('Locate Tickets', 'Locate Tickets', { type: 'issueChance', per: 4 }),
          U('Spare Crew', 'Spare Crew', ability('Spare Crew', 4, '+3 Construction slots for the rest of the week'))],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('Utility Coordinator', 'Utility Coord.', ability('Emergency Locate', 6, 'the open Construction issue costs nothing')),
            U('Zero Incident Record', 'Zero Incident', { type: 'riskyWin', amount: RISKY_WIN, cleanMonth: 600 })],
          B: [
            U('Backup Crew', 'Backup Crew', { type: 'templateCut', template: 'cons-crew-no-show', per: 10 }),
            U('Standby Crew', 'Standby Crew', { type: 'templateFree', template: 'cons-crew-no-show' })] },
        { name: 'Closeout', nodes: [
          U('Punch List', 'Punch List', { type: 'closeout', per: 8 }),
          U('Build Pay', 'Build Pay', { type: 'signOff', per: 15 }),
          U('Mobilized Crew', 'Mobilized', { type: 'mobilized', pct: 10 }),
          U('Extra Drops', 'Extra Drops', { type: 'rawPct', per: 1 }),
          U('Night Shift', 'Night Shift', ability('Night Shift', 5, 'Construction works at double speed for 3 workdays')),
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
          U('Cutover Desk', 'Cutover Desk', amp),
          U('Activation Lead', 'Act. Lead', { type: 'none', text: 'S-tier odds in drafts doubled (3% to 6%).' }, { deferred: 'end' })] },
        { name: 'Light Levels', nodes: [
          U('Clean Connectors', 'Connectors', { type: 'issueWork', per: 8 }),
          U('Pre-Sweep', 'Pre-Sweep', { type: 'issueChance', per: 4 }),
          U('Light Meter', 'Light Meter', ability('Re-Splice', 5, 'removes all issue-added work from every Activation Job'))],
          A: [
            U('Calculated Risk', 'Calc. Risk', { type: 'risky', per: 3 }),
            U('NOC Liaison', 'NOC Liaison', ability('Rollback', 5, 'undoes the added work from the last failed Activation Risky roll')),
            U('Five Nines', 'Five Nines', { type: 'riskyWin', amount: RISKY_WIN, perfectMonth: true })],
          B: [
            U('Window Buffer', 'Window Buffer', { type: 'templateCut', template: 'act-window-missed', per: 15, field: 'slots' }),
            U('Standing Window', 'Standing Window', { type: 'templateFree', template: 'act-window-missed', field: 'slots' })] },
        { name: 'Turn-Up', nodes: [
          U('Final Sweep', 'Final Sweep', { type: 'closeout', per: 8 }),
          U('Turn-Up Pay', 'Turn-Up Pay', { type: 'signOff', per: 15 }),
          U('Cutover Batch', 'Cutover Batch', { type: 'cutover', pct: 5 }),
          U('Subscriber Count', 'Subscribers', { type: 'rawPct', per: 1 }),
          U('Launch Party', 'Launch Party', ability('Launch Party', 5, 'Jobs clearing in the next 3 workdays deliver +25% raw passings')),
          U('Fiscal Close Champion', 'FC Champion', { type: 'none', text: 'Every month-close draft includes one Fiscal Close card.' }, { deferred: 'end' })] }
      ]
    }
  };

  // Line D: the auto-clicker line, the same five unlocks on every map with the milestone's own names (Balance numbers).
  const AUTO_LINES = {
    ce: ['Autopilot', ['Desk Autopilot', 'Macro Library', 'Second Monitor', 'Batch Queries', 'Lights-Out Desk'], ['Desk Autopilot', 'Macro Library', 'Second Monitor', 'Batch Queries', 'Lights-Out Desk']],
    design: ['Plotting', ['Batch Plot', 'Script Library', 'Second Plotter', 'Plot Spooler', 'Overnight Plotting'], ['Batch Plot', 'Script Library', 'Second Plotter', 'Plot Spooler', 'Overnight Plotting']],
    permit: ['Bots', ['Status Bot', 'Form Autofill', 'Second Bot', 'Portal Sync', 'Auto-Filing'], ['Status Bot', 'Form Autofill', 'Second Bot', 'Portal Sync', 'Auto-Filing']],
    construction: ['Dispatch', ['Check-In Radio', 'Crew App', 'Dispatch Board', 'GPS Tracking', 'Self-Dispatch'], ['Check-In Radio', 'Crew App', 'Dispatch Board', 'GPS Tracking', 'Self-Dispatch']],
    activation: ['Provisioning', ['Auto-Provisioning', 'Config Templates', 'Provisioning Server', 'Bulk Turn-Up', 'Zero-Touch Turn-Up'], ['Auto-Provisioning', 'Config Templates', 'Prov. Server', 'Bulk Turn-Up', 'Zero-Touch']]
  };
  const AUTO_RATE = 0.25, AUTO_WEIGHT = 15, AUTO_RATE2 = 0.15, AUTO_ALL = 20;
  function autoLine(stage) {
    const d = AUTO_LINES[stage], N = d[1], S = d[2];
    return { name: d[0], nodes: [
      U(N[0], S[0], { type: 'auto', per: AUTO_RATE }),
      U(N[1], S[1], { type: 'autoWeight', per: AUTO_WEIGHT }),
      U(N[2], S[2], { type: 'autoSecond' }),
      U(N[3], S[3], { type: 'autoRate', per: AUTO_RATE2 }),
      U(N[4], S[4], { type: 'autoAll', next: { type: 'autoWeight', per: AUTO_ALL } }, { more: 'Each further level: auto-clicks are worth ' + AUTO_ALL + '% more.' })] };
  }
  // Ends: what each further level adds (design/tree-v2.md section 3; Balance). `next` is read by the engine; the ten
  // deferred ends only describe theirs.
  const PAYOUT = { type: 'riskyPayout', per: 50 };
  const END_MORE = {
    'Capacity Lead': ['Level 2: drafts offer 5 cards. After that, each level: +10% chance a draft card rolls one tier higher.'],
    'Risk Register': ['Each further level: payouts +50%.', PAYOUT],
    'Post-Mortem': ['Each further level: that issue costs 10% less again (40%, then 30%, and so on).', { type: 'postMortemCut', per: 10 }],
    'Long-Range Plan': ['Each further level: the token bank holds 1 more.'],
    'Design Lead': ['Each further level: +1 free reroll at each quarter close.'],
    'Design Review Board': ['Each further level: payouts +50%.', PAYOUT],
    'Contingency Route': ['Each further level: Design Risky losses add 15% less work.', { type: 'riskyLossWork', per: 15 }],
    'Design Standards': ['Level 2: an 8th perk slot. After that, each level: Design perks +5%.'],
    'Permit Lead': ['Each further level: +15% chance an upgrade uses no token.'],
    'Resubmittal Record': ['Each further level: payouts +50%.', PAYOUT],
    'Paperless Filing': ['Each further level: those Jobs redo Design 15% faster.', { type: 'redoDesign', per: 15 }],
    'Friends at City Hall': ['Each further level: the goal needs 2% less (8%, then 6%, and so on).'],
    'Construction Manager': ['Level 2: twice a month. After that, each level: 20% chance the kept card rises a tier.'],
    'Zero Incident Record': ['Each further level: both payouts +50%.', PAYOUT],
    'Standby Crew': ['Each further level: Construction issues 3% less likely.', { type: 'issueChance', per: 3 }],
    'Ribbon Cutting': ['Each further level: week card effects +10%.'],
    'Activation Lead': ['Each further level: S odds +1 point.'],
    'Five Nines': ['Each further level: payouts +50%.', PAYOUT],
    'Standing Window': ['Each further level: Activation issues 3% less likely.', { type: 'issueChance', per: 3 }],
    'Fiscal Close Champion': ['Each further level: Fiscal Close card payouts +10%.']
  };

  const slug = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };

  // ---------- build the node list from the maps and the pattern ----------
  // Node: { id, stage, kind: 'start'|'upgrade'|'tri'|'end', shape: 'start'|'circle'|'square'|'hex'|'tri'|'end',
  //   line: 0..3 (null for start), branch: null|'A'|'B', pos (0-based along the line; branch nodes continue after the split),
  //   needs: id|null, amp: the triangle before it on its line (null: fed by the start node), name, short, effect, more,
  //   deferred, span (triangles: the upgrades and end they raise), order (line order, for focus) }
  const NODES = [], BY_ID = {}, BY_STAGE = {}, FEEDS = {};
  STAGES.forEach(function (stage) {
    const map = MAPS[stage];
    const list = [];
    const add = function (n) { n.stage = stage; n.order = list.length; list.push(n); NODES.push(n); BY_ID[n.id] = n; return n; };
    const start = add(Object.assign({ id: stage + '-start', kind: 'start', shape: 'start', line: null, branch: null, pos: -1, needs: null, amp: null,
      more: 'Each level after the first raises the level cap of the first upgrades on every line by 1.' }, map.start));
    map.lines.concat([autoLine(stage)]).forEach(function (ln, li) {
      const pat = PATTERN[li];
      const seq = (ln.A ? ln.nodes.concat(ln.A, ln.B) : ln.nodes);
      let prev = start.id, branch = null, pos = 0, k = 0, ampId = null, split = null;
      pat.forEach(function (shape) {
        if (shape === '|') {
          if (branch === null) { split = { prev: prev, pos: pos, amp: ampId }; branch = 'A'; }
          else { branch = 'B'; prev = split.prev; pos = split.pos; ampId = split.amp; }
          return;
        }
        const u = seq[k++];
        const kind = shape === 'tri' ? 'tri' : shape === 'end' ? 'end' : 'upgrade';
        const m = END_MORE[u.name];
        const extra = kind === 'end' && m ? { more: m[0], effect: m[1] ? Object.assign({}, u.effect, { next: m[1] }) : u.effect } : {};
        const n = add(Object.assign({ id: stage + '-' + slug(u.name), kind: kind, shape: shape, line: li, branch: branch, pos: pos, needs: prev,
          amp: kind === 'tri' ? null : ampId }, u, extra));
        if (kind === 'tri') ampId = n.id;
        prev = n.id; pos++;
      });
      if (k !== seq.length) throw new Error('tree: ' + stage + ' line ' + PORTS[li] + ' does not match the shape pattern');
    });
    BY_STAGE[stage] = list;
    FEEDS[stage] = list.filter(function (n) { return n.kind === 'upgrade' && !n.amp; }).map(function (n) { return n.id; });
  });
  // Each triangle's span: the upgrades and ends after it whose triangle it is (up to the next triangle, into every branch).
  NODES.forEach(function (n) { if (n.kind === 'tri') n.span = NODES.filter(function (u) { return u.amp === n.id; }).map(function (u) { return u.id; }); });
  NODES.forEach(function (n) { Object.freeze(n); });
  const ROUTES = {
    ce: { route: 'corners',
      wide: { node: [290, 281],
        lines: [
          { name: [259, 163, 'end'], pts: [[226, 62, 'b', [[265, 62]]], [170, 62, 'b'], [114, 62, 'b'], [75, 132, 'r', [[75, 62]]], [75, 186, 'r'], [75, 226, 'r'], [75, 262, 'r']] },
          { name: [259, 359, 'end'], pts: [[240, 490, 'b', [[265, 490]]], [184, 490, 'b'], [126, 490, 'a']], s2: [86, 448, 270, 'L'], stub: [[86, 490]],
            A: [[null, 382, 'r'], [null, 336, 'r'], [null, 302, 'r']], B: [[150, 415, 'b'], [212, 415, 'b']] },
          { name: [325, 160, 'start'], pts: [[362, 86, 'b', [[315, 86]]], [422, 86, 'b'], [482, 86, 'b'], [540, 140, 'l', [[540, 86]]], [540, 196, 'l'], [540, 258, 'l']] },
          { name: [325, 350, 'start'], pts: [[365, 400, 'b', [[315, 400]]], [425, 400, 'b'], [485, 400, 'b'], [540, 468, 'l', [[510, 400], [540, 430]]], [540, 512, 'l']] }
        ],
        dim: ['ce-closeout-push', 'ce-hub-batching', -24], over: ['ce-headroom', 'ce-single-drop-path'] },
      phone: null }
  };
  // Design, "staircase": each line leaves the node, runs out along an edge and steps outwards in 45 degree drops.
  ROUTES.design = { route: 'staircase',
    wide: { node: [290, 281],
      lines: [
        { name: [150, 252, 'end'], pts: [[265, 239, 'l'], [235, 203, 'a', [[265, 211], [257, 203]]], [189, 173, 'l', [[197, 203], [189, 195]]], [159, 143, 'a', [[189, 151], [181, 143]]], [113, 115, 'l', [[121, 143], [113, 135]]], [113, 75, 'l'], [75, 45, 'a', [[113, 53], [105, 45]]]] },
        { name: [150, 318, 'end'], pts: [[265, 323, 'l'], [235, 359, 'b', [[265, 351], [257, 359]]], [189, 389, 'l', [[197, 359], [189, 367]]]], s2: [189, 417, 90, 'R'],
          A: [[134, 458, 'b', [[170, 458]]], [96, 488, 'l', [[104, 458], [96, 466]]], [66, 518, 'b', [[96, 510], [88, 518]]]], B: [[224, 482, 'b', [[200, 474], [208, 482]]], [296, 482, 'b']] },
        { name: [430, 252, 'start'], pts: [[315, 239, 'r'], [345, 203, 'a', [[315, 211], [323, 203]]], [391, 173, 'r', [[383, 203], [391, 195]]], [421, 143, 'a', [[391, 151], [399, 143]]], [467, 113, 'r', [[459, 143], [467, 135]]], [497, 83, 'a', [[467, 91], [475, 83]]]] },
        { name: [430, 318, 'start'], pts: [[315, 323, 'r'], [345, 359, 'b', [[315, 351], [323, 359]]], [391, 389, 'r', [[383, 359], [391, 367]]], [421, 419, 'b', [[391, 411], [399, 419]]], [467, 457, 'r', [[459, 419], [467, 427]]]] }
      ],
      dim: ['design-passing-protection', 'design-contingency-route', -28], over: ['design-calculated-risk'] },
    phone: null };
  // Permitting, "fan": the four lines leave the node at four different angles and run long and straight.
  ROUTES.permit = { route: 'fan',
    wide: { node: [290, 281],
      lines: [
        { name: [150, 252, 'end'], pts: [[265, 231, 'l'], [265, 197, 'l'], [265, 161, 'l'], [265, 121, 'l'], [265, 79, 'l'], [265, 45, 'l'], [265, 15, 'l']] },
        { name: [210, 290, 'end'], pts: [[231, 337, 'r'], [197, 371, 'r'], [167, 401, 'r']], s2: [145, 423, 135, 'R'],
          A: [[113.887, 408.556, 'l'], [113.887, 374.556, 'l'], [113.887, 340.556, 'l']], B: [[159.444, 468.113, 'b', [[129.444, 468.113]]], [229.444, 468.113, 'b']] },
        { name: [432, 256, 'start'], pts: [[349, 215, 'r', [[315, 249]]], [383, 181, 'l'], [417, 147, 'l'], [451, 113, 'l'], [485, 79, 'l'], [519, 45, 'l']] },
        { name: [452, 345, 'start'], pts: [[351, 349, 'r', [[315, 313]]], [387, 385, 'l'], [423, 421, 'l'], [459, 457, 'l'], [495, 493, 'l']] }
      ],
      dim: ['permit-saved-progress', 'permit-paperless-filing', -26], over: ['permit-saved-progress'] },
    phone: null };
  // Construction, "street grid": right-angle turns around blocks; line B splits at an intersection.
  ROUTES.construction = { route: 'grid',
    wide: { node: [290, 281],
      lines: [
        { name: [150, 255, 'end'], pts: [[265, 235, 'l'], [229, 200, 'a', [[265, 200]]], [149, 200, 'a'], [94, 135, 'r', [[94, 200]]], [94, 100, 'r'], [166, 60, 'a', [[94, 60]]], [258, 60, 'a']] },
        { name: [150, 300, 'end'], pts: [[265, 333, 'l'], [265, 375, 'l'], [265, 411, 'l']], s2: [265, 441, 90, 'R'],
          A: [[200, 491, 'a', [[254, 491]]], [140, 491, 'a'], [80, 491, 'a']], B: [[316, 491, 'b', [[276, 491]]], [384, 491, 'a']] },
        { name: [432, 256, 'start'], pts: [[315, 233, 'r'], [315, 197, 'r'], [365, 150, 'a', [[315, 150]]], [435, 150, 'a'], [485, 90, 'l', [[485, 150]]], [485, 45, 'l']] },
        { name: [452, 345, 'start'], pts: [[315, 333, 'r'], [360, 400, 'a', [[315, 400]]], [425, 400, 'a'], [460, 445, 'r', [[460, 400]]], [460, 485, 'r']] }
      ],
      dim: ['construction-pothole-first', 'construction-spare-crew', 26], over: ['construction-mobilized-crew'] },
    phone: null };
  // Activation, "U-turn": every line runs out, turns twice and comes back towards the node; line B's branches nest.
  ROUTES.activation = { route: 'uturn',
    wide: { node: [290, 281],
      lines: [
        { name: [200, 120, 'middle'], pts: [[265, 224, 'l'], [265, 184, 'l'], [225, 50, 'b', [[265, 50]]], [170, 50, 'a'], [130, 120, 'l', [[130, 50]]], [130, 170, 'l'], [130, 220, 'l']] },
        { name: [175, 300, 'middle'], pts: [[265, 331, 'l'], [265, 365, 'l'], [229, 510, 'a', [[265, 510]]]], s2: [189, 510, 180, 'L'],
          A: [[100, 461, 'l', [[100, 521]]], [100, 411, 'l'], [100, 361, 'l']], B: [[150, 454, 'r', [[150, 499]]], [150, 408, 'r']] },
        { name: [385, 120, 'middle'], pts: [[315, 224, 'r'], [315, 184, 'r'], [355, 50, 'b', [[315, 50]]], [410, 50, 'a'], [450, 130, 'r', [[450, 50]]], [450, 190, 'r']] },
        { name: [382, 466, 'middle'], pts: [[315, 338, 'r'], [315, 384, 'r'], [355, 510, 'a', [[315, 510]]], [410, 510, 'b'], [450, 440, 'r', [[450, 510]]]] }
      ],
      dim: ['activation-launch-party', 'activation-fiscal-close-champion', -26], over: ['activation-same-hub-cut', 'activation-zero-touch-turn-up'] },
    phone: null };
  // Phone maps (342 wide, text scale 1): each follows its desktop map's idea, lines A and C up, B and D down.
  ROUTES.ce.phone = { node: [171, 330], h: 672,
    lines: [
      { name: [55, 295, 'start'], pts: [[40, 270, 'r', [[152, 300], [40, 300]]], [40, 234, 'r'], [40, 198, 'r'], [40, 152, 'r'], [40, 116, 'r'], [40, 80, 'r'], [40, 30, 'r']] },
      { name: [60, 377, 'start'], pts: [[50, 404, 'r', [[152, 360], [50, 360]]], [50, 440, 'r'], [50, 476, 'r']], s2: [50, 506, 90, 'R'],
        A: [[40.0, 566.0, 'r'], [40.0, 602.0, 'r'], [40.0, 648.0, 'r']], B: [[160.0, 576.0, 'r', [[60.0, 546.0], [160.0, 546.0]]], [160.0, 612.0, 'r']] },
      { name: [287, 295, 'end'], pts: [[302, 270, 'l', [[190, 300], [302, 300]]], [302, 234, 'l'], [302, 198, 'l'], [302, 152, 'l'], [302, 116, 'l'], [302, 66, 'l']] },
      { name: [287, 377, 'end'], pts: [[302, 404, 'l', [[190, 360], [302, 360]]], [302, 440, 'l'], [302, 476, 'l'], [302, 522, 'l'], [302, 558, 'l']] }
    ] };
  ROUTES.design.phone = { node: [171, 372], h: 784,
    lines: [
      { name: [20, 362, 'start'], pts: [[152, 329, 'l'], [152, 295, 'l'], [122, 225, 'l', [[152, 279], [122, 249]]], [122, 191, 'l'], [92, 121, 'r', [[122, 175], [92, 145]]], [92, 75, 'r'], [92, 35, 'r']] },
      { name: [20, 392, 'start'], pts: [[152, 415, 'l'], [152, 449, 'l'], [112, 529, 'l', [[152, 465], [112, 505]]]], s2: [112, 559, 90, 'R'],
        A: [[52.0, 679.0, 'r', [[52.0, 639.0]]], [52.0, 715.0, 'r'], [52.0, 761.0, 'r']], B: [[152.0, 639.0, 'r', [[152.0, 619.0]]], [152.0, 673.0, 'r']] },
      { name: [322, 349, 'end'], pts: [[190, 325, 'r'], [190, 293, 'r'], [220, 225, 'r', [[190, 279], [220, 249]]], [220, 179, 'r'], [250, 109, 'r', [[220, 163], [250, 133]]], [250, 63, 'r']] },
      { name: [340, 403, 'end'], pts: [[190, 419, 'r'], [190, 451, 'r'], [230, 529, 'r', [[190, 465], [230, 505]]], [230, 575, 'r'], [230, 611, 'r']] }
    ] };
  ROUTES.permit.phone = { node: [171, 278], h: 600,
    lines: [
      { name: [20, 268, 'start'], pts: [[152, 235, 'l'], [152, 201, 'l'], [152, 167, 'l'], [152, 133, 'l'], [152, 99, 'l'], [152, 65, 'l'], [152, 31, 'l']] },
      { name: [20, 298, 'start'], pts: [[152, 321, 'l'], [152, 355, 'l'], [152, 389, 'l']], s2: [152, 419, 90, 'R'],
        A: [[108.0, 483.0, 'l'], [74.0, 517.0, 'r'], [40.0, 551.0, 'r']], B: [[162.0, 529.0, 'r'], [162.0, 569.0, 'r']] },
      { name: [322, 255, 'end'], pts: [[224, 217, 'r', [[190, 251]]], [258, 183, 'r'], [258, 149, 'l'], [258, 115, 'l'], [258, 81, 'l'], [258, 47, 'l']] },
      { name: [322, 309, 'end'], pts: [[224, 339, 'r', [[190, 305]]], [258, 373, 'r'], [258, 407, 'l'], [258, 441, 'l'], [258, 475, 'l']] }
    ] };
  ROUTES.construction.phone = { node: [171, 330], h: 716,
    lines: [
      { name: [20, 320, 'start'], pts: [[152, 287, 'l'], [96, 257, 'a', [[152, 257]]], [40, 205, 'r', [[40, 257]]], [40, 155, 'r'], [90, 121, 'a', [[40, 121]]], [140, 74, 'l', [[140, 121]]], [140, 36, 'l']] },
      { name: [20, 350, 'start'], pts: [[152, 373, 'l'], [96, 403, 'b', [[152, 403]]], [40, 469, 'r', [[40, 403]]]], s2: [40, 509, 90, 'R'],
        A: [[30.0, 604.0, 'r'], [30.0, 650.0, 'r'], [30.0, 690.0, 'r']], B: [[86.0, 549.0, 'b', [[50.0, 549.0]]], [160.0, 549.0, 'b']] },
      { name: [322, 307, 'end'], pts: [[190, 287, 'r'], [246, 257, 'a', [[190, 257]]], [302, 205, 'l', [[302, 257]]], [302, 159, 'l'], [251, 115, 'b', [[302, 115]]], [200, 70, 'r', [[200, 115]]]] },
      { name: [322, 360, 'end'], pts: [[190, 383, 'r'], [270, 403, 'b', [[190, 403]]], [302, 455, 'l', [[302, 403]]], [302, 501, 'l'], [251, 535, 'b', [[302, 535]]]] }
    ] };
  ROUTES.activation.phone = { node: [171, 362], h: 722,
    lines: [
      { name: [20, 337, 'start'], pts: [[152, 149, 'l'], [152, 113, 'l'], [112, 51, 'b', [[152, 51]]], [72, 51, 'a'], [40, 191, 'r', [[40, 51]]], [40, 237, 'r'], [40, 277, 'r']] },
      { name: [20, 392, 'start'], pts: [[152, 409, 'l'], [152, 443, 'l'], [110, 602, 'b', [[152, 602]]]], s2: [71, 602, 180, 'R'],
        A: [[31.0, 552.0, 'r', [[31.0, 592.0]]], [31.0, 516.0, 'r'], [31.0, 470.0, 'r']], B: [[31.0, 652.0, 'r', [[31.0, 612.0]]], [31.0, 688.0, 'r']] },
      { name: [322, 339, 'end'], pts: [[190, 149, 'r'], [190, 113, 'r'], [246, 45, 'b', [[190, 45]]], [302, 185, 'l', [[302, 45]]], [302, 231, 'l'], [302, 271, 'l']] },
      { name: [322, 393, 'end'], pts: [[190, 419, 'r'], [190, 457, 'r'], [246, 589, 'a', [[190, 589]]], [302, 529, 'l', [[302, 589]]], [302, 489, 'l']] }
    ] };

  // ---------- drawings ----------
  // Each milestone has its own layout (same unlocks, rules and colours; only the drawing differs), for the desktop map
  // ('wide': centred on the start node and scaled to fill the map area) and the phone map ('phone', 342 wide). Per drawing:
  //   node: [x, y, side] the start node's centre (a rectangle with ports A and C on its top edge, B and D on its bottom
  //   edge) and its label side; h: the phone map's height. lines: [A, B, C, D], line i leaving port PORTS[i]:
  //   name: [x, y, anchor] of the line label (its baseline); pts: one point per unlock in line order, [x, y, side, via, max]:
  //   side of its label ('b' below, 'a' above, 'r' right, 'l' left; left out, the first free side is used, wide b a r l,
  //   phone r l b a), via: bend points between the previous point and this one, max: the label width before the name wraps
  //   (left out, the widest wrap that fits). A null x or y repeats the previous point's. Line B also has s2: [x, y, dir, legA]
  //   (its 2-way splitter after the triangle; branch A leaves from legA, branch B from the other leg; dir = the direction of
  //   travel in degrees: 0 right, 90 down, 180 left, 270 up), stub (bend points from the triangle to it), and A and B (the
  //   branch points). Only straight and 45 degree segments.
  // Drafting details (desktop): dim: [fromId, toId, offset] a dimension line over a straight run (offset from it, negative
  // above or left) with its unlock count; over: [ids] construction overshoots at the bends of these unlocks' incoming lines.
  // Every drawing also gets centre lines on the start node, and on desktop sheet reference numbers down its right edge.
  const NODE = { wide: { hw: 40, hh: 22, port: 25, gap: 13 }, phone: { hw: 33, hh: 17, port: 19, gap: 9 } };
  function portsOf(x, y, kind) {
    const g = NODE[kind];
    return { A: [x - g.port, y - g.hh], C: [x + g.port, y - g.hh], B: [x - g.port, y + g.hh], D: [x + g.port, y + g.hh] };
  }
  // The splitter symbol: a circle the incoming line arrives at; two legs run from its sides (tangent, in the direction of
  // travel) past it by about one diameter. The branches leave from the legs' ends. r: radius; out: the legs' reach.
  const SPLIT = { wide: { r: 11, out: 33 }, phone: { r: 10, out: 30 } };
  const r3 = function (v) { const q = Math.round(v * 1000) / 1000; return q === 0 ? 0 : q; };
  function splitter(id, x, y, dir, ways, kind) {
    const g = SPLIT[kind], a = dir * Math.PI / 180, d = [Math.cos(a), Math.sin(a)], nv = [d[1], -d[0]]; // nv: left of travel
    const P = function (side, along) { return [r3(x + nv[0] * side + d[0] * along), r3(y + nv[1] * side + d[1] * along)]; };
    return { id: id, x: x, y: y, r: g.r, dir: dir, ways: ways, legs: { L: [P(g.r, 0), P(g.r, g.out)], R: [P(-g.r, 0), P(-g.r, g.out)] } };
  }
  // Label metrics, measured in the game's fonts at text scale 1: Space Grotesk at 10px, per character (other characters count
  // 6.2); Space Mono at 9px is 5.5 a character (6.5 with the line names' letter spacing), at 8px 4.9. A text box reaches 10
  // above its baseline and 3 below; label lines are 11 apart. Everything scales with the map's text scale k.
  const CW = { ' ': 2.6, '-': 4.6, '.': 2.5, ',': 2.5, '/': 3.7, '&': 6, '+': 6.2, '1': 4.2, f: 4.4, i: 2.5, j: 2.5, l: 2.5, r: 3.8, s: 5.3, t: 4.6,
    k: 5.4, v: 5.4, z: 5.2, a: 5.8, m: 8.6, w: 8, I: 2.5, M: 8.7, W: 8.8, E: 5.6, F: 5.4, L: 5.5, T: 5.9, Z: 5.8 };
  function textWidth(s, kind, k) {
    k = k || 1;
    if (kind === 'lv' || kind === 'cost' || kind === 'band') return s.length * 5.5 * k;
    if (kind === 'small') return s.length * 4.9 * k;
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
  // Half sizes of the shapes (map units): the hexagon's corners are 13 from its centre, the triangle is 24 long.
  const HALF = { circle: 11, square: 10, hex: 13, tri: 13, end: 12 };
  // The least gap between two labels on desktop, in CSS pixels as rendered (checkDrawing; on a phone labels may not touch).
  // Placement keeps LABEL_SAFE map units more, since its text widths are estimates.
  const LABEL_GAP_PX = 4, LABEL_SAFE = 1.5;
  // The level text of an unlock: 'lv/cap' (an end adds ' · END'); the widest it can get, for placing labels.
  const LV_WIDEST = { upgrade: '11/11', end: '5/5 · END', start: '3/3' };
  function levelText(n, lv, cap) { return lv + '/' + cap + (n.kind === 'end' ? ' · END' : ''); }
  // Lines [{ text, kind: 'name'|'lv'|'cost'|'bold' }] placed on one side of a shape (half width hw, half height hh) at text
  // scale k, gap from its edge (left and right); returns { anchor, x, side, lines (with baselines), box }.
  function placeLabel(x, y, hw, hh, side, items, k, gap) {
    const n = items.length, step = 11 * k;
    gap = gap || 7;
    let b0, lx, anchor;
    if (side === 'b') { b0 = y + hh + 2 + 10 * k; lx = x; anchor = 'middle'; }
    else if (side === 'a') { b0 = y - hh - 2 - 3 * k - (n - 1) * step; lx = x; anchor = 'middle'; }
    else { b0 = y - (n - 1) * step / 2 + 3.5 * k; lx = side === 'r' ? x + hw + gap : x - hw - gap; anchor = side === 'r' ? 'start' : 'end'; }
    const w = Math.max.apply(null, items.map(function (it) { return textWidth(it.text, it.kind, k); }));
    const x0 = anchor === 'middle' ? lx - w / 2 : anchor === 'start' ? lx : lx - w;
    return { anchor: anchor, x: lx, side: side,
      lines: items.map(function (it, i) { return { text: it.text, kind: it.kind, y: b0 + i * step }; }),
      box: [x0, b0 - 10 * k, x0 + w, b0 + (n - 1) * step + 3 * k] };
  }
  // The desktop map area in CSS pixels: each desktop drawing is centred on its start node, cropped to its extent (plus PAD,
  // PADX at the sides; the sheet numbers sit in the right one) and scaled to fill it, its text scale k chosen so that names show at
  // NAME_PX or more.
  const WIDE_AREA = { w: 590, h: 566 }, NAME_PX = 11, PAD = 12, PADX = 20;
  const LAYOUTS = {};
  const res = function (p, prev) { return [p[0] === null || p[0] === undefined ? prev[0] : p[0], p[1] === null || p[1] === undefined ? prev[1] : p[1]]; };
  // One drawing at text scale k: nodes (centre, half sizes, direction, label), edges (the polyline into each unlock, centre
  // to centre, or port to centre for a line's first unlock), the stub (line B's triangle to its splitter), the splitter,
  // line names, the junction points (ports and leg ends) and the drafting details (decor: segs, texts, rings).
  function build(stage, kind, k) {
    const R = ROUTES[stage][kind], wide = kind === 'wide', list = BY_STAGE[stage], start = list[0], g = NODE[kind];
    const out = { stage: stage, kind: kind, route: ROUTES[stage].route, k: k, nodes: {}, edges: {}, stub: null, splitters: [], names: [], junctions: [], ports: {},
      decor: { segs: [], texts: [], rings: [] } };
    const nx = R.node[0], ny = R.node[1];
    out.nodes[start.id] = { x: nx, y: ny, half: g.hw, hw: g.hw, hh: g.hh, dir: 0 };
    out.ports = portsOf(nx, ny, kind);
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
      let from = out.ports[PORTS[li]];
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
      const nm = PORTS[li] + ' · ' + MAPS_LINE_NAME(stage, li).toUpperCase(), nw = textWidth(nm, 'line', k), anchor = L.name[2] || 'start';
      const x0 = anchor === 'start' ? L.name[0] : anchor === 'end' ? L.name[0] - nw : L.name[0] - nw / 2;
      out.names.push({ text: nm, line: li, x: L.name[0], y: L.name[1], anchor: anchor, box: [x0, L.name[1] - 10 * k, x0 + nw, L.name[1] + 3 * k] });
    });
    // Drafting details: centre lines through the start node (and a dashed ring inside it), overshoots past chosen bends,
    // and a dimension line over one straight run with its unlock count. None of them may touch a label, a shape or a line.
    const dseg = function (a, b, owner, ends) { out.decor.segs.push({ a: [r3(a[0]), r3(a[1])], b: [r3(b[0]), r3(b[1])], owner: owner, ends: ends || [] }); };
    dseg([nx, ny - g.hh - (wide ? 12 : 8)], [nx, ny + g.hh + (wide ? 12 : 8)], 'decor:centre', [start.id]);
    dseg([nx - g.hw - (wide ? 8 : 5), ny], [nx + g.hw + (wide ? 8 : 5), ny], 'decor:centre', [start.id]);
    out.decor.rings.push({ x: nx, y: ny, r: wide ? 30 : 23 });
    (R.over || []).forEach(function (id) {
      const pts = out.edges[id];
      for (let i = 1; i < pts.length - 1; i++) {
        const u = unit(pts[i - 1], pts[i]), v = unit(pts[i], pts[i + 1]), P = pts[i];
        if (Math.abs(u[0] - v[0]) < 1e-6 && Math.abs(u[1] - v[1]) < 1e-6) continue;
        const o = wide ? [7, 19] : [6, 14];
        dseg([P[0] + u[0] * o[0], P[1] + u[1] * o[0]], [P[0] + u[0] * o[1], P[1] + u[1] * o[1]], 'decor:over');
        dseg([P[0] - v[0] * o[0], P[1] - v[1] * o[0]], [P[0] - v[0] * o[1], P[1] - v[1] * o[1]], 'decor:over');
      }
    });
    if (R.dim && R.dim.length) {
      const a = out.nodes[R.dim[0]], b = out.nodes[R.dim[1]], off = R.dim[2], horiz = Math.abs(a.y - b.y) < 0.01;
      const ids = list.filter(function (n) { return n.line === BY_ID[R.dim[0]].line && n.branch === BY_ID[R.dim[0]].branch; }).map(function (n) { return n.id; });
      // The text's box is the font's glyph box (Space Mono: about 1.12em above the baseline, 0.36em below), as browsers measure it.
      const count = Math.abs(ids.indexOf(R.dim[1]) - ids.indexOf(R.dim[0])) + 1, text = count + ' UPGRADES', tw = textWidth(text, 'small', k);
      const sgn = off < 0 ? -1 : 1, e0 = function (nd) { return nd.half + 4; };
      if (horiz) {
        const y = a.y + off, x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), cx = (x1 + x2) / 2;
        dseg([a.x, a.y + sgn * e0(a)], [a.x, y + sgn * 5], 'decor:dim'); dseg([b.x, b.y + sgn * e0(b)], [b.x, y + sgn * 5], 'decor:dim');
        dseg([x1, y], [cx - tw / 2 - 6, y], 'decor:dim'); dseg([cx + tw / 2 + 6, y], [x2, y], 'decor:dim');
        out.decor.texts.push({ id: 'dimension', text: text, x: cx, y: y + 3 * k, anchor: 'middle', cls: 'tt-dim', box: [cx - tw / 2, y - 6 * k, cx + tw / 2, y + 6 * k], arrows: [[x1, y, 0], [x2, y, 180]] });
      } else {
        const x = a.x + off, y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y), cy = (y1 + y2) / 2;
        dseg([a.x + sgn * e0(a), a.y], [x + sgn * 5, a.y], 'decor:dim'); dseg([b.x + sgn * e0(b), b.y], [x + sgn * 5, b.y], 'decor:dim');
        // A vertical dimension's text runs along it, reading upwards (rot -90 about its own point).
        dseg([x, y1], [x, cy - tw / 2 - 6], 'decor:dim'); dseg([x, cy + tw / 2 + 6], [x, y2], 'decor:dim');
        out.decor.texts.push({ id: 'dimension', text: text, x: r3(x + 3 * k), y: r3(cy), anchor: 'middle', rot: -90, cls: 'tt-dim', box: [x - 6 * k, cy - tw / 2, x + 6 * k, cy + tw / 2], arrows: [[x, y1, 90], [x, y2, 270]], vertical: true });
      }
    }
    // Labels, in line order once every line and shape is known: a fixed side, or the first side (and the widest wrap) where
    // the label touches nothing.
    const segs = segmentsOf(out).concat(out.decor.segs), shapes = shapesOf(out);
    const placed = out.names.map(function (nm) { return nm.box; }).concat(out.decor.texts.map(function (t) { return t.box; }));
    const frame = wide ? null : [0, 0, 342, R.h];
    // On desktop the scale is about NAME_PX / (10 k) pixels per unit, so the label gap in units is about LABEL_GAP_PX x 10 k / NAME_PX.
    const lg = wide ? LABEL_GAP_PX * 10 * k / NAME_PX + LABEL_SAFE : 1;
    const free = function (b) {
      const gb = grow(b, 1);
      if (frame && (b[0] < frame[0] || b[1] < frame[1] || b[2] > frame[2] || b[3] > frame[3])) return false;
      return !shapes.some(function (s) { return boxHit(gb, s.box); }) && !placed.some(function (o) { return boxHit(grow(b, lg), o); }) &&
        !segs.some(function (s) { return segHitsBox(s.a, s.b, grow(gb, 1)); });
    };
    const sn = out.nodes[start.id];
    const startItems = wrapName(start.name, (wide ? 70 : 60) * k, k).map(function (t) { return { text: t, kind: 'bold' }; }).concat([{ text: LV_WIDEST.start, kind: 'lv' }]);
    sn.label = placeLabel(sn.x, sn.y, sn.hw, sn.hh, R.node[2] || 'r', startItems, k, g.gap);
    placed.push(sn.label.box);
    list.slice(1).forEach(function (n) {
      const nd = out.nodes[n.id], sp = specs[n.id];
      const sides = sp.side ? [sp.side] : wide ? ['b', 'a', 'r', 'l'] : ['r', 'l', 'b', 'a'];
      const maxes = sp.max ? [sp.max] : wide ? [70, 56, 44] : [72, 56, 44];
      let first = null, pick = null;
      for (let i = 0; i < sides.length && !pick; i++) {
        for (let j = 0; j < maxes.length && !pick; j++) {
          const items = wrapName(n.short, maxes[j] * k, k).map(function (t) { return { text: t, kind: 'name' }; });
          if (n.kind !== 'tri') items.push({ text: LV_WIDEST[n.kind], kind: 'lv' });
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
  function unit(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy) || 1; return [dx / l, dy / l]; }
  // The finished drawing of one milestone's map (cached). Desktop: its viewBox (vb) is centred on the start node and
  // cropped to the drawing; scale is the CSS pixels per unit that fill WIDE_AREA; k grows until names show at NAME_PX; sheet
  // reference numbers go down the left margin. Phone: 342 x h at scale 1.
  function layout(stage, kind) {
    const key = stage + ':' + kind;
    if (LAYOUTS[key]) return LAYOUTS[key];
    let out;
    if (kind === 'wide') {
      let k = 1;
      for (let i = 0; i < 30; i++) {
        out = build(stage, kind, k);
        const bb = extentOf(out), nx = out.nodes[stage + '-start'].x, ny = out.nodes[stage + '-start'].y;
        const hx = Math.max(nx - bb[0], bb[2] - nx) + PADX, hy = Math.max(ny - bb[1], bb[3] - ny) + PAD;
        const s = Math.min(WIDE_AREA.w / (2 * hx), WIDE_AREA.h / (2 * hy));
        out.vb = [r3(nx - hx), r3(ny - hy), r3(2 * hx), r3(2 * hy)]; out.scale = s;
        const need = NAME_PX / 10 / s;
        if (need <= k + 1e-9) break;
        k = Math.ceil(need * 200 - 1e-9) / 200;
      }
      for (let i = 0; i < 5; i++) {
        const x = out.vb[0] + out.vb[2] - 5, y = out.vb[1] + out.vb[3] * (i + 0.5) / 5 + 3 * out.k, w = textWidth('1', 'small', out.k);
        out.decor.texts.push({ id: 'sheet ' + (i + 1), text: String(i + 1), x: r3(x), y: r3(y), anchor: 'end', cls: 'tt-ref', box: [x - w, y - 6 * out.k, x, y + 2 * out.k] });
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
  function MAPS_LINE_NAME(stage, li) { return li < 3 ? MAPS[stage].lines[li].name : AUTO_LINES[stage][0]; }
  // Every segment of a drawing, with the shapes at its ends (a segment may touch those): each unlock's incoming line (from
  // a port for a line's first unlock), the splitter's legs, the stub.
  function segmentsOf(L) {
    const segs = [];
    const add = function (pts, ends, owner) { for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], ends: ends, owner: owner, i: i }); };
    const startId = BY_STAGE[L.stage][0].id;
    L.splitters.forEach(function (sp) { Object.keys(sp.legs).forEach(function (key) { add(sp.legs[key], [sp.id], sp.id + '-' + key); }); });
    Object.keys(L.edges).forEach(function (id) {
      const n = BY_ID[id], pts = L.edges[id];
      const from = n.needs && L.nodes[n.needs] && L.nodes[n.needs].x === pts[0][0] && L.nodes[n.needs].y === pts[0][1] ? n.needs : n.needs === startId ? startId : null;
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
  // The drawing's extent: shapes, labels, line names, lines and drafting details.
  function extentOf(L) {
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    const take = function (b) { bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; };
    shapesOf(L).forEach(function (s) { take(s.box); });
    Object.keys(L.nodes).forEach(function (id) { take(L.nodes[id].label.box); });
    L.names.forEach(function (nm) { take(nm.box); });
    L.decor.texts.forEach(function (t) { take(t.box); });
    segmentsOf(L).concat(L.decor.segs).forEach(function (s) { take([s.a[0], s.a[1], s.a[0], s.a[1]]); take([s.b[0], s.b[1], s.b[0], s.b[1]]); });
    return bb;
  }
  // A selected unlock's raise: a triangle's span (the upgrades after it) with "CAPS +3" on a short leader line beside it;
  // the start node's first upgrades on every line (glow only). null for anything else.
  function caps(stage, kind, id) {
    const L = layout(stage, kind), n = BY_ID[id];
    if (!n || n.stage !== stage) return null;
    if (n.kind === 'start') return { ids: FEEDS[stage].slice(), label: null, leader: null };
    if (n.kind !== 'tri') return null;
    const nd = L.nodes[id], k = L.k, lw = textWidth('CAPS +3', 'band', k), x = nd.x, y = nd.y, wide = kind === 'wide';
    const lg = wide ? LABEL_GAP_PX / L.scale + LABEL_SAFE : 2;
    const segs = segmentsOf(L).concat(L.decor.segs), sh = shapesOf(L), boxes = sh.map(function (s) { return s.box; }), labels = [];
    const selIdx = sh.findIndex(function (s) { return s.id === id; });
    Object.keys(L.nodes).forEach(function (i) { labels.push(L.nodes[i].label.box); });
    L.names.forEach(function (nm) { labels.push(nm.box); });
    L.decor.texts.forEach(function (t) { labels.push(t.box); });
    const r0 = wide ? 14 : 11;
    let pick = null, first = null;
    // Candidates, nearest first: a leader out at 45 degrees then along, or straight out to one side; the label sits on the
    // outer part of the leader, above it.
    const tries = [];
    // Then the same with the label under the leader, and a leader straight up or down with its tail to either side.
    [10, 16, 24, 34, 46].forEach(function (len) {
      [[1, -1], [-1, -1], [1, 1], [-1, 1]].forEach(function (d) { tries.push({ d: d, len: len, diag: true, t: d[0] }); });
      [[1, 0], [-1, 0]].forEach(function (d) { tries.push({ d: d, len: len, diag: false, t: d[0] }); });
    });
    [10, 16, 24, 34, 46].forEach(function (len) {
      [[1, -1], [-1, -1], [1, 1], [-1, 1]].forEach(function (d) { tries.push({ d: d, len: len, diag: true, t: d[0], under: true }); });
      [[0, -1], [0, 1]].forEach(function (d) { [1, -1].forEach(function (t) { [false, true].forEach(function (u) { tries.push({ d: d, len: len, diag: true, t: t, under: u }); }); }); });
    });
    tries.forEach(function (tr) {
      if (pick) return;
      const d = tr.d, t = tr.t, p0 = tr.diag ? [x + d[0] * r0, y + d[1] * r0] : [x + d[0] * (r0 + 6), y];
      const p1 = tr.diag ? [p0[0] + d[0] * tr.len, p0[1] + d[1] * tr.len] : [p0[0] + d[0] * tr.len, y], p2 = [p1[0] + t * (lw + 5), p1[1]];
      const tx = p1[0] + t * 3, by = tr.under ? p1[1] + 3 + 10 * k : p1[1] - 3;
      const box = t > 0 ? [tx, by - 10 * k, tx + lw, by + 3 * k] : [tx - lw, by - 10 * k, tx, by + 3 * k];
      const c = { ids: n.span.slice(), label: { x: r3(tx), y: r3(by), anchor: t > 0 ? 'start' : 'end', box: box },
        leader: (tr.diag ? [p0, p1, p2] : [p0, p2]).map(function (p) { return [r3(p[0]), r3(p[1])]; }) };
      if (!first) first = c;
      const lead = tr.diag ? [[p0, p1], [p1, p2]] : [[p0, p2]], all = [Math.min(box[0], p2[0], p0[0], p1[0]), Math.min(box[1], p0[1], p1[1]), Math.max(box[2], p2[0], p0[0], p1[0]), Math.max(box[3], p1[1], p0[1])];
      if (all[0] < L.x0 || all[1] < L.y0 || all[2] > L.x0 + L.w || all[3] > L.y0 + L.h) return;
      if (boxes.some(function (o) { return boxHit(grow(box, 2), o); }) || labels.some(function (o) { return boxHit(grow(box, lg), o); })) return;
      if (segs.some(function (sg) { return segHitsBox(sg.a, sg.b, grow(box, 2)); })) return;
      if (lead.some(function (ls) { return boxes.some(function (o) { return o !== boxes[selIdx] && segHitsBox(ls[0], ls[1], grow(o, 2)); }) || labels.some(function (o) { return segHitsBox(ls[0], ls[1], grow(o, 2)); }) ||
        segs.some(function (sg) { return segsMeet(ls[0], ls[1], sg.a, sg.b, 2); }); })) return;
      pick = c;
    });
    return pick || first;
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
  // Do two segments come within d of each other? (sampled: fine for the short leader lines)
  function segsMeet(a, b, c, e, d) {
    for (let i = 0; i <= 20; i++) {
      const t = i / 20, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (segHitsBox(c, e, [p[0] - d, p[1] - d, p[0] + d, p[1] + d])) return true;
    }
    return false;
  }

  // The drawing rules, for the tests: only straight and 45 degree segments; no line crosses, overlaps or touches another
  // except at a junction (a port, a splitter leg's end) or an unlock's centre; no line runs through a shape other than its
  // own ends; no label touches another label, a shape or a line; everything inside the map. Drafting details (owner
  // 'decor:...') follow the same rules except among themselves; a label may sit on its own leader line (owner 'leader',
  // label id 'caps').
  // d = { x0, y0, w, h, segs: [{ a, b, ends, owner, i }], shapes: [{ id, box }], labels: [{ id, box }], junctions: [[x, y]] }.
  function checkDrawing(d) {
    const bad = [], eps = 0.01;
    const near = function (p, q) { return Math.abs(p[0] - q[0]) < 0.5 && Math.abs(p[1] - q[1]) < 0.5; };
    const isJoint = function (p) { return d.junctions.some(function (q) { return near(p, q); }); };
    const cross = function (u, v) { return u[0] * v[1] - u[1] * v[0]; };
    const name = function (s) { return s.owner + ' (' + s.a.join(',') + ' to ' + s.b.join(',') + ')'; };
    const decor = function (s) { return /^(decor|leader)/.test(s.owner); };
    d.segs.forEach(function (s) {
      const dx = Math.abs(s.b[0] - s.a[0]), dy = Math.abs(s.b[1] - s.a[1]);
      if ((dx < eps && dy < eps) || (dx > eps && dy > eps && Math.abs(dx - dy) > eps)) bad.push('not straight or 45 degrees: ' + name(s));
    });
    for (let i = 0; i < d.segs.length; i++) {
      for (let j = i + 1; j < d.segs.length; j++) {
        const s = d.segs[i], t = d.segs[j];
        if (s.owner === t.owner && (Math.abs(s.i - t.i) <= 1 || decor(s))) continue;
        if (decor(s) && decor(t)) continue;
        const r = [s.b[0] - s.a[0], s.b[1] - s.a[1]], q = [t.b[0] - t.a[0], t.b[1] - t.a[1]], pq = [t.a[0] - s.a[0], t.a[1] - s.a[1]];
        const den = cross(r, q);
        if (Math.abs(den) < eps) {
          if (Math.abs(cross(pq, r)) > eps) continue; // parallel
          const rr = r[0] * r[0] + r[1] * r[1];
          const u0 = (pq[0] * r[0] + pq[1] * r[1]) / rr, u1 = u0 + (q[0] * r[0] + q[1] * r[1]) / rr;
          const lo = Math.max(0, Math.min(u0, u1)), hi = Math.min(1, Math.max(u0, u1));
          if (hi - lo > eps) bad.push('lines overlap: ' + name(s) + ' and ' + name(t));
          else if (hi - lo > -eps) { const p = [s.a[0] + lo * r[0], s.a[1] + lo * r[1]]; if (decor(s) || decor(t) || !isJoint(p)) bad.push('lines touch: ' + name(s) + ' and ' + name(t)); }
          continue;
        }
        const tt = cross(pq, q) / den, uu = cross(pq, r) / den;
        if (tt < -eps || tt > 1 + eps || uu < -eps || uu > 1 + eps) continue;
        const p = [s.a[0] + tt * r[0], s.a[1] + tt * r[1]];
        if (tt > eps && tt < 1 - eps && uu > eps && uu < 1 - eps) bad.push('lines cross: ' + name(s) + ' and ' + name(t));
        else if (decor(s) || decor(t) || !isJoint(p)) bad.push('lines touch: ' + name(s) + ' and ' + name(t));
      }
    }
    const x0 = d.x0 || 0, y0 = d.y0 || 0;
    const inside = function (b) { return b[0] >= x0 && b[1] >= y0 && b[2] <= x0 + d.w && b[3] <= y0 + d.h; };
    d.shapes.forEach(function (sh) {
      if (!inside(sh.box)) bad.push('shape outside the map: ' + sh.id);
      d.segs.forEach(function (s) { if (s.ends.indexOf(sh.id) < 0 && segHitsBox(s.a, s.b, grow(sh.box, decor(s) ? 1 : -1))) bad.push('line through a shape: ' + name(s) + ' through ' + sh.id); });
    });
    const gap = (d.gap || 1) / 2; // labels keep at least d.gap apart
    d.labels.forEach(function (lb, k) {
      if (!inside(lb.box)) bad.push('label outside the map: ' + lb.id);
      d.labels.forEach(function (o, m) { if (m > k && boxHit(grow(lb.box, gap), grow(o.box, gap))) bad.push('labels too close: ' + lb.id + ' and ' + o.id); });
      d.shapes.forEach(function (sh) { if (boxHit(grow(lb.box, 0.5), grow(sh.box, 0.5))) bad.push('label touches a shape: ' + lb.id + ' and ' + sh.id); });
      d.segs.forEach(function (s) { if (!(lb.id === 'caps' && s.owner === 'leader') && segHitsBox(s.a, s.b, grow(lb.box, 1))) bad.push('label touches a line: ' + lb.id + ' and ' + name(s)); });
    });
    return bad;
  }
  // The drawing with the estimated label boxes (the browser test measures the real ones), drafting details included.
  // Splitters are shapes too. gap: the least gap between two labels, in map units. sel: a selected unlock whose CAPS +3
  // label and leader line join the drawing.
  function drawingOf(stage, kind, sel) {
    const L = layout(stage, kind);
    const d = { x0: L.x0, y0: L.y0, w: L.w, h: L.h, segs: segmentsOf(L).concat(L.decor.segs.map(function (s, i) { return Object.assign({ i: i }, s); })),
      shapes: shapesOf(L), labels: [], junctions: L.junctions.slice(),
      gap: kind === 'wide' ? LABEL_GAP_PX / L.scale : 1 }; // map units: LABEL_GAP_PX as rendered on desktop
    Object.keys(L.nodes).forEach(function (id) {
      const nd = L.nodes[id];
      d.labels.push({ id: id, box: nd.label.box });
      d.junctions.push([nd.x, nd.y]);
    });
    L.names.forEach(function (nm) { d.labels.push({ id: 'line ' + PORTS[nm.line] + ' name', box: nm.box }); });
    L.decor.texts.forEach(function (t) { d.labels.push({ id: t.id, box: t.box }); });
    const cp = sel ? caps(stage, kind, sel) : null;
    if (cp && cp.label) {
      d.labels.push({ id: 'caps', box: cp.label.box });
      for (let i = 1; i < cp.leader.length; i++) d.segs.push({ a: cp.leader[i - 1], b: cp.leader[i], ends: [sel], owner: 'leader', i: i });
    }
    return d;
  }

  // ---------- rules ----------
  function cfg(state) { return state.config.tree; }
  function create() { return { levels: {}, flags: {}, week: { designStarts: 0 }, hubCount: {}, streak: {}, pending: [] }; }
  function level(state, id) { return (state.tree && state.tree.levels[id]) || 0; }
  function owned(state, id) { return level(state, id) > 0; }
  // A level cap: the start node's levels (startLevels); 1 for a triangle; an upgrade's or end's shape base, +3 when the
  // triangle before it is owned, or (fed by the start node) +1 for each start level after the first.
  function cap(state, id) {
    const n = BY_ID[id], c = cfg(state);
    if (n.kind === 'tri') return 1;
    if (n.kind === 'start') return c.startLevels || 1;
    const base = c.baseCaps[n.kind === 'end' ? 'end' : n.shape];
    if (n.amp) return base + (owned(state, n.amp) ? c.capPerTriangle : 0);
    return base + (c.capPerStartLevel || 0) * Math.max(0, level(state, n.stage + '-start') - 1);
  }
  // What raises an unlock's cap: its triangle, or the start node (for the first upgrades on each line); [] otherwise.
  function raisedBy(id) { const n = BY_ID[id]; return n.kind === 'start' || n.kind === 'tri' ? [] : [BY_ID[n.amp || n.stage + '-start']]; }
  function round(state, v) { const r = cfg(state).roundTo || 1; return Math.max(r, Math.round(v / r) * r); }
  function levelOneCost(state, n) { const c = cfg(state); return c.baseCost * Math.pow(c.posGrowth, n.pos); }
  // Levels bought in the whole tree (each level of an upgrade, end or the start node, and each triangle, counts once).
  function bought(state) {
    const lv = (state.tree && state.tree.levels) || {};
    return Object.keys(lv).reduce(function (t, k) { return t + lv[k]; }, 0);
  }
  // The price of the next level (or of the triangle): by kind and position along the line, raised by ownedGrowth for every
  // level already bought anywhere in the tree (so each purchase makes the next a little dearer). The start node:
  // startCost, x startGrowth per level; an end: endMult x the level-1 price at its position, x levelGrowth per level like
  // any upgrade. null when there is nothing left to buy. atLevel: the price of level atLevel + 1 instead.
  function cost(state, id, atLevel) {
    const lv = atLevel !== undefined ? atLevel : level(state, id);
    return lv >= cap(state, id) ? null : price(state, id, lv);
  }
  // The price of level lv + 1 under the state's price rules, cap or not (the save migration's buy-back refunds).
  function price(state, id, lv) {
    const n = BY_ID[id], c = cfg(state);
    const g = Math.pow(c.ownedGrowth || 1, bought(state));
    if (n.kind === 'start') return round(state, c.startCost * Math.pow(c.startGrowth || 1, lv) * g);
    if (n.kind === 'tri') return round(state, c.triangleMult * levelOneCost(state, n) * g);
    const mult = n.kind === 'end' ? c.endMult : 1;
    return round(state, mult * levelOneCost(state, n) * Math.pow(c.levelGrowth, lv) * g);
  }
  function needsMet(state, id) { const n = BY_ID[id]; return !n.needs || owned(state, n.needs); }
  // 'owned' (a triangle bought, or anything else at its level cap), 'buyable' (its next level can be bought now, bank
  // permitting), 'locked' (needs the unlock before it), 'deferred' (an end that comes in the next update).
  function status(state, id) {
    const n = BY_ID[id];
    if (n.kind === 'end' && n.deferred) return 'deferred';
    if (!needsMet(state, id)) return 'locked';
    return level(state, id) >= cap(state, id) ? 'owned' : 'buyable';
  }
  // Can this be bought now (ignoring the quarter-close window, which the engine checks)?
  function canBuy(state, id) {
    const n = BY_ID[id];
    if (!n) return { ok: false, reason: 'Unknown unlock.' };
    if (n.kind === 'end' && n.deferred) return { ok: false, reason: 'Coming in the next update.' };
    if (!needsMet(state, id)) return { ok: false, reason: 'Needs ' + BY_ID[n.needs].name + ' first.' };
    const price = cost(state, id);
    if (price === null) return { ok: false, reason: n.kind === 'tri' ? n.name + ' is already unlocked.' : n.name + ' is at its level cap.' };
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
  // Unlocks owned in a milestone (anything with level 1 counts), out of its total.
  function count(state, stage) {
    const list = BY_STAGE[stage];
    return { owned: list.filter(function (n) { return owned(state, n.id); }).length, total: list.length };
  }

  // ---------- effect values the engine reads ----------
  // The sum of one effect type in a milestone: per x level for upgrades, `flat` for the start, the spec itself (via pick)
  // for triangles and ends; an end's further levels add its `next` (per x (level - 1)). Deferred unlocks give nothing.
  function value(state, stage, type, pick) {
    if (!state.tree) return 0;
    let sum = 0;
    const list = BY_STAGE[stage];
    for (let i = 0; i < list.length; i++) {
      const n = list[i], e = n.effect;
      if (n.deferred) continue;
      const lv = level(state, n.id);
      if (!lv) continue;
      if (e.type === type && (!pick || pick(e))) sum += e.per !== undefined ? e.per * lv : e.flat !== undefined ? e.flat : e.pct !== undefined ? e.pct : e.add !== undefined ? e.add : 1;
      if (e.next && e.next.type === type && lv > 1) sum += e.next.per * (lv - 1);
    }
    return Math.round(sum * 1e6) / 1e6;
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
      case 'auto': return 'Turns on the ' + S + ' auto-clicker: ' + e.per + ' clicks a second per level at 1× (game time). It clicks the oldest active ' + S + ' Job, each click worth a full Follow Up.';
      case 'autoWeight': return S + ' auto-clicks are worth ' + e.per + '% more per level.';
      case 'autoSecond': return 'The ' + S + ' auto-clicker also clicks the second-oldest active Job.';
      case 'autoRate': return 'The ' + S + ' auto-clicker clicks ' + e.per + ' more times a second per level.';
      case 'autoAll': return 'The ' + S + ' auto-clicker clicks every active ' + S + ' Job.';
      case 'amp': return '';
      default: return e.text || '';
    }
  }
  // The full details text, as sentences: the effect, then what raises or grows: a triangle's level-cap raise, the start
  // node's and an end's further levels.
  function detailsText(n) {
    const parts = [], t = effectText(n);
    if (t) parts.push(t);
    if (n.kind === 'tri') parts.push('Raises the level cap of the ' + (n.span.length === 1 ? 'upgrade' : n.span.length + ' upgrades') + ' after it by 3.');
    if (n.more) parts.push(n.more);
    return parts;
  }
  function deferredNote(n) {
    if (!n.deferred) return '';
    return 'Coming in the next update.';
  }

  return {
    STAGES: STAGES, STAGE_NAMES: STAGE_NAMES, BADGES: BADGES, SHEETS: SHEETS, PORTS: PORTS, LINE_COLORS: LINE_COLORS, LINE_DASH: LINE_DASH,
    TRUNK_COLOR: TRUNK_COLOR, PATTERN: PATTERN,
    nodes: function (stage) { return stage ? BY_STAGE[stage] : NODES; }, node: function (id) { return BY_ID[id] || null; },
    lineNames: function (stage) { return [0, 1, 2, 3].map(function (li) { return MAPS_LINE_NAME(stage, li); }); },
    feeds: function (stage) { return FEEDS[stage].slice(); }, raisedBy: raisedBy,
    create: create, level: level, owned: owned, cap: cap, cost: cost, price: price, status: status, canBuy: canBuy, buy: buy, count: count,
    needsMet: needsMet, bought: bought, levelText: levelText,
    value: value, ownedOf: ownedOf, any: any, effectText: effectText, detailsText: detailsText, deferredNote: deferredNote,
    ROUTES: ROUTES, layout: layout, caps: caps, splitter: splitter, segmentsOf: segmentsOf, shapesOf: shapesOf, checkDrawing: checkDrawing, drawingOf: drawingOf,
    textWidth: textWidth, wrapName: wrapName, routeOf: function (stage) { return ROUTES[stage].route; }, WIDE_AREA: WIDE_AREA, NAME_PX: NAME_PX, NODE: NODE
  };
});
