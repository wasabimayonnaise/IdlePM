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
// Two side branches (square, end), each right after a line's first upgrade: on Capacity Engineering's line A (Build 21) and
// on Construction's line D (holding; until 23.0 it left line A after Foreman Calls).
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
  const isNode = typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('./config.js') : root.IdlePM.config, isNode ? require('./abilitynumbers.js') : root.IdlePM.abilitynumbers);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.tree = api; }
})(typeof self !== 'undefined' ? self : this, function (CFG, AN) {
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
  const SIDE_PATTERN = ['square', 'end']; // a side branch: a line's `side: { after: position, nodes }`, its branch is 'S'

  const slug = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  // Effect specs (per level for upgrades and ends). Types the engine applies:
  //   speed, click, slot, housings {min|max}, aged, closeout, issueWork, issueChance, risky, signOff, rawPct, sameHub,
  //   lessons, postMortem, riskyWin {amount, lossShare, streak, cleanMonth, perfectMonth}, passProtect, noLossPassings,
  //   templateCut {template, field}, templateFree {template, field}, hubBatch, typical, standingPermit, mobilized, cutover,
  //   intakePad and intakeFill (the "Bring in a Job" pad), holdClick and holdNext (holding, config.hold), ability, amp (a plain triangle), and line D's auto (clicks a second), autoWeight (%), autoSecond, autoRate, autoAll.
  // An end's level 1 is its effect; each further level adds `next` ({ type, per }: read by value() like any upgrade's).
  // The ten draft, token and perk ends (Build 16): draftCards, tokenBank, freeRerolls, designPerks, permitUpgrade, cityHall,
  // reserve, weekCards, sOdds, champion. The engine reads their levels (endLevel); their numbers are config.ends.
  const U = function (name, effect, extra) { return Object.assign({ name: name, effect: effect }, extra || {}); };
  // An ability's triangle: its words here ({pct}, {days}... are filled in), its numbers in abilitynumbers.js. Its price never
  // changes, like Next in Line's: nothing raises it, and owning one raises no other price (see bought).
  const ability = function (name, text) { return { type: 'ability', ability: name, id: slug(name), text: text }; };
  const amp = { type: 'amp' };
  const RISKY_WIN = 150; // (Balance) bonus passings for a Risky win with the milestone's line B end

  const MAPS = {
    ce: {
      start: U('Capacity Desk', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Throughput', nodes: [
          U('Load Study Templates', { type: 'speed', per: 4 }),
          U('Desk Follow-Ups', { type: 'click', per: 10 }),
          U('Second Analyst', { type: 'slot', add: 1 }),
          U('Single-Drop Path', { type: 'housings', max: 1, per: 6 }),
          U('Queue Sweep', { type: 'aged', per: 8 }),
          U('Capacity Planner', amp),
          U('Capacity Lead', { type: 'draftCards', text: 'Drafts offer 4 cards instead of 3.' })],
          // The "Bring in a Job" pad (Build 21; engine padView, numbers in config.intakePad). Both stop at these levels for good.
          side: { after: 0, nodes: [
            U('Intake Calls', { type: 'intakePad' }, { maxLevel: 4 }),
            U('Standing Intake', { type: 'intakeFill' }, { maxLevel: 1 })] } },
        { name: 'Forecasting', nodes: [
          U('Survey Margin', { type: 'issueWork', per: 8 }),
          U('Data Hygiene', { type: 'issueChance', per: 4 }),
          U('Utilization Dashboard', ability('Forecast', 'no issue hits any milestone for {days}, and every milestone works {pct}% faster'))],
          A: [
            U('Calculated Risk', { type: 'risky', per: 3 }),
            U('War Room', ability('Escalate', 'an open issue on any milestone is settled as a win')),
            U('Risk Register', { type: 'riskyWin', amount: RISKY_WIN })],
          B: [
            U('Lessons Learned', { type: 'lessons', per: 10 }),
            U('Post-Mortem', { type: 'postMortem' })] },
        { name: 'Delivery', nodes: [
          U('Closeout Push', { type: 'closeout', per: 8 }),
          U('Sign-off Pay', { type: 'signOff', per: 15 }),
          U('Hub Batching', { type: 'hubBatch', pct: 10 }),
          U('Headroom', { type: 'rawPct', per: 1 }),
          U('Node Split Program', ability('Node Split', 'every Job in Capacity Engineering splits into two, each with full passings and {work} the Construction work')),
          U('Long-Range Plan', { type: 'tokenBank', text: 'The token bank holds 5 instead of 3, plus 1 free token at each quarter close.' })] }
      ]
    },
    design: {
      start: U('Drafting Table', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Drafting', nodes: [
          U('CAD Templates', { type: 'speed', per: 4 }),
          U('Hotkeys', { type: 'click', per: 10 }),
          U('Second Drafter', { type: 'slot', add: 1 }),
          U('Simple Route Path', { type: 'housings', max: 1, per: 6 }),
          U('Block Library', { type: 'housings', min: 2, per: 5 }),
          U('CAD Station', amp),
          U('Design Lead', { type: 'freeRerolls', text: 'One free reroll at each month-close draft (no token used; unused ones are lost when the draft ends).' })] },
        { name: 'Walkout', nodes: [
          U('Walkout Notes', { type: 'issueWork', per: 8 }),
          U('Easement Check', { type: 'issueChance', per: 4 }),
          U('Right-of-Way Desk', ability('Reroute', 'every Job in Design skips Permitting, goes straight to Construction and needs only {work} the work there'))],
          A: [
            U('Calculated Risk', { type: 'risky', per: 3 }),
            U('Peer Review', ability('Second Look', 'a lost Risky roll on any milestone turns into a win')),
            U('Design Review Board', { type: 'riskyWin', amount: RISKY_WIN, streak: 3 })],
          B: [
            U('Passing Protection', { type: 'passProtect', per: 3 }),
            U('Contingency Route', { type: 'noLossPassings' })] },
        { name: 'Delivery', nodes: [
          U('Plot Review', { type: 'closeout', per: 8 }),
          U('Approval Pay', { type: 'signOff', per: 15 }),
          U('Typical Section', { type: 'typical', per: 2, max: 10 }),
          U('Efficient Route', { type: 'rawPct', per: 1 }),
          U('Value Engineering', ability('Redesign', 'every Job in Design gets +{pct}% passings')),
          U('Design Standards', { type: 'designPerks', text: 'Design perks are worth 10% more (their cards show the new numbers).' })] }
      ]
    },
    permit: {
      start: U('Permit Counter', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Filing', nodes: [
          U('Form Library', { type: 'speed', per: 4 }),
          U('Status Calls', { type: 'click', per: 10 }),
          U('Second Permit Tech', { type: 'slot', add: 1 }),
          U('Over-the-Counter Path', { type: 'housings', max: 1, per: 6 }),
          U('Bundled Submittal', { type: 'sameHub', per: 4 }),
          U('Permit Clerk', amp),
          U('Permit Lead', { type: 'permitUpgrade', text: 'An upgrade raises a perk two tiers instead of one (never past S).' })] },
        { name: 'Plan Check', nodes: [
          U('Pre-Check', { type: 'issueWork', per: 8 }),
          U('Complete Packets', { type: 'issueChance', per: 4 }),
          U('Plan Checker Liaison', ability('Pre-Submittal Meeting', 'every Job in Permitting is approved on the spot and pays {pay} bonus passings'))],
          A: [
            U('Calculated Risk', { type: 'risky', per: 3 }),
            U('Revision Desk', ability('Fast Resubmit', 'every Job that was sent back returns to where it was, finishes there and moves on')),
            U('Resubmittal Record', { type: 'riskyWin', amount: RISKY_WIN, lossShare: 0.25 })],
          B: [
            U('Saved Progress', { type: 'savedProgress', per: 10 }),
            U('Paperless Filing', { type: 'keepAllProgress' })] },
        { name: 'City Hall', nodes: [
          U('Final Review', { type: 'closeout', per: 8 }),
          U('Issued Pay', { type: 'signOff', per: 15 }),
          U('Standing Permit', { type: 'standingPermit', every: 3, pct: 25 }),
          U('Wider Scope', { type: 'rawPct', per: 1 }),
          U('Master Agreement', ability('Blanket Permit', 'for {days}, Jobs pass straight through Permitting and Construction works at {mult} the speed')),
          U('Friends at City Hall', { type: 'cityHall', text: '+1 extra token at any month close that beats its goal by 10% or more.' })] }
      ]
    },
    construction: {
      start: U('Laydown Yard', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Crews', nodes: [
          U('Tool Trailer', { type: 'speed', per: 3 }), // 4 until 23.0, as on the other maps (Balance: Construction was the best opening by far)
          U('Foreman Calls', { type: 'click', per: 10 }),
          U('Second Crew Truck', { type: 'slot', add: 1 }),
          U('Single-Drop Crew', { type: 'housings', max: 1, per: 6 }),
          U('Crew Coordination', { type: 'housings', min: 3, per: 5 }),
          U('Crew Dispatch', amp),
          U('Construction Manager', { type: 'reserve', text: 'Once a month, reserve one draft card on top of your pick, and take it at any later draft. One reserve slot; a reserved card never expires.' })] },
        { name: 'Locates', nodes: [
          U('Pothole First', { type: 'issueWork', per: 8 }),
          U('Locate Tickets', { type: 'issueChance', per: 4 }),
          U('Spare Crew', ability('Spare Crew', 'for {days}, crews work on every Job in Construction at once, even the queue; then the extra crews go home'))],
          A: [
            U('Calculated Risk', { type: 'risky', per: 3 }),
            U('Utility Coordinator', ability('Emergency Locate', 'clears every slowdown, stop, lost slot and all issue-added work on the whole board')),
            U('Zero Incident Record', { type: 'riskyWin', amount: RISKY_WIN, cleanMonth: 600 })],
          B: [
            U('Backup Crew', { type: 'templateCut', template: 'cons-crew-no-show', per: 10 }),
            U('Standby Crew', { type: 'templateFree', template: 'cons-crew-no-show' })] },
        { name: 'Closeout', nodes: [
          U('Punch List', { type: 'closeout', per: 8 }),
          U('Build Pay', { type: 'signOff', per: 15 }),
          U('Mobilized Crew', { type: 'mobilized', pct: 10 }),
          U('Extra Drops', { type: 'rawPct', per: 1 }),
          U('Night Shift', ability('Night Shift', 'Construction works at {mult} the speed for {days}')),
          U('Ribbon Cutting', { type: 'weekCards', text: 'Week cards last two weeks.' })] }
      ]
    },
    activation: {
      start: U('Cut Window', { type: 'speed', flat: 5 }),
      lines: [
        { name: 'Cut Night', nodes: [
          U('Splice Kits', { type: 'speed', per: 4 }),
          U('Bridge Calls', { type: 'click', per: 10 }),
          U('Second Splice Crew', { type: 'slot', add: 1 }),
          U('Quick Cut Path', { type: 'housings', max: 1, per: 6 }),
          U('Same-Hub Cut', { type: 'sameHub', per: 4 }),
          U('Cutover Desk', amp),
          U('Activation Lead', { type: 'sOdds', text: 'S-tier odds in drafts doubled (3% to 6%).' })] },
        { name: 'Light Levels', nodes: [
          U('Clean Connectors', { type: 'issueWork', per: 8 }),
          U('Pre-Sweep', { type: 'issueChance', per: 4 }),
          U('Light Meter', ability('Re-Splice', 'every Job in Activation finishes on the spot and delivers +{pct}% raw passings'))],
          A: [
            U('Calculated Risk', { type: 'risky', per: 3 }),
            U('NOC Liaison', ability('Rollback', 'undoes every bad thing the last issue did')),
            U('Five Nines', { type: 'riskyWin', amount: RISKY_WIN, perfectMonth: true })],
          B: [
            // Issues v2 (spec 5.2, oddity 15): capped at 6 levels (90%), so it never reaches 100%; level 7 in an old save is
            // refunded at its plain price (save.js migration 8 -> 9).
            U('Window Buffer', { type: 'templateCut', template: 'act-window-missed', per: 15, field: 'slots' }, { maxLevel: 6 }),
            U('Standing Window', { type: 'templateFree', template: 'act-window-missed', field: 'slots' })] },
        { name: 'Turn-Up', nodes: [
          U('Final Sweep', { type: 'closeout', per: 8 }),
          U('Turn-Up Pay', { type: 'signOff', per: 15 }),
          U('Cutover Batch', { type: 'cutover', pct: 5 }),
          U('Subscriber Count', { type: 'rawPct', per: 1 }),
          U('Launch Party', ability('Launch Party', 'for {days}, Jobs that clear deliver +{pct}% raw passings')),
          U('Fiscal Close Champion', { type: 'champion', text: 'Every month-close draft includes one Fiscal Close card.' })] }
      ]
    }
  };

  // Line D: the auto-clicker line, the same five unlocks on every map with the milestone's own names (Balance numbers), and
  // the name of its robot (src/robots.js), which only the first one's text says. AUTO_SIDE: a side branch on one of them.
  const AUTO_LINES = {
    ce: ['Autopilot', ['Desk Autopilot', 'Macro Library', 'Second Monitor', 'Batch Queries', 'Lights-Out Desk'], 'Tally'],
    design: ['Plotting', ['Batch Plot', 'Script Library', 'Second Plotter', 'Plot Spooler', 'Overnight Plotting'], 'Dot'],
    permit: ['Bots', ['Status Bot', 'Form Autofill', 'Second Bot', 'Portal Sync', 'Auto-Filing'], 'Stamp'],
    construction: ['Dispatch', ['Check-In Radio', 'Crew App', 'Dispatch Board', 'GPS Tracking', 'Self-Dispatch'], 'Rivet'],
    activation: ['Provisioning', ['Auto-Provisioning', 'Config Templates', 'Provisioning Server', 'Bulk Turn-Up', 'Zero-Touch Turn-Up'], 'Blink']
  };
  // Holding (engine holdRules, numbers in config.hold). Both stop at these levels for good.
  // Next in Line's one price (Balance), whatever else is owned; owning it does not raise other prices either (see bought). By its
  // place it would be a line's end, 10 x 900 x 1.5^2 = 20,250, the price of a line's biggest payoff; but it is a comfort upgrade,
  // meant to be bought soon after Steady Hand's first level.
  const NEXT_IN_LINE_PRICE = 2500;
  const AUTO_SIDE = {
    construction: { after: 0, nodes: [
      U('Steady Hand', { type: 'holdClick' }, { maxLevel: 4 }),
      U('Next in Line', { type: 'holdNext' }, { maxLevel: 1, fixedPrice: NEXT_IN_LINE_PRICE })] }
  };
  const AUTO_RATE = 0.25, AUTO_WEIGHT = 15, AUTO_RATE2 = 0.15, AUTO_ALL = 20;
  function autoLine(stage) {
    const d = AUTO_LINES[stage], N = d[1];
    return { name: d[0], side: AUTO_SIDE[stage], nodes: [
      U(N[0], { type: 'auto', per: AUTO_RATE }),
      U(N[1], { type: 'autoWeight', per: AUTO_WEIGHT }),
      U(N[2], { type: 'autoSecond' }),
      U(N[3], { type: 'autoRate', per: AUTO_RATE2 }),
      U(N[4], { type: 'autoAll', next: { type: 'autoWeight', per: AUTO_ALL } }, { more: 'Each further level: auto-clicks are worth ' + AUTO_ALL + '% more.' })] };
  }
  // Ends: what each further level adds (design/tree-v2.md section 3; Balance). `next` is read by the engine; the ten
  // draft, token and perk ends describe theirs here and the engine reads their levels (config.ends has the numbers).
  const PAYOUT = { type: 'riskyPayout', per: 50 };
  const END_MORE = {
    'Capacity Lead': ['Level 2: drafts offer 5 cards. After that, each level: +10% chance each draft card rolls one tier higher.'],
    'Risk Register': ['Each further level: payouts +50%.', PAYOUT],
    'Post-Mortem': ['Each further level: that issue costs 10% less again (40%, then 30%, and so on).', { type: 'postMortemCut', per: 10 }],
    'Long-Range Plan': ['Each further level: the token bank holds 1 more.'],
    'Design Lead': ['Each further level: +1 free reroll at each quarter-close draft.'],
    'Design Review Board': ['Each further level: payouts +50%.', PAYOUT],
    'Contingency Route': ['Each further level: Design Risky losses add 15% less work.', { type: 'riskyLossWork', per: 15 }],
    'Design Standards': ['Each further level: Design perks are worth 5% more.'],
    'Permit Lead': ['Each further level: +15% chance an upgrade uses no token.'],
    'Resubmittal Record': ['Each further level: payouts +50%.', PAYOUT],
    'Paperless Filing': ['Each further level: any Design redo is 15% faster.', { type: 'redoDesign', per: 15 }],
    'Friends at City Hall': ['Each further level: the goal needs 2% less (8%, then 6%, and so on).'],
    'Construction Manager': ['Level 2: twice a month. After that, each level: +20% chance a reserved card rises a tier.'],
    'Zero Incident Record': ['Each further level: both payouts +50%.', PAYOUT],
    'Standby Crew': ['Each further level: Construction issues 3% less likely.', { type: 'issueChance', per: 3 }],
    'Ribbon Cutting': ['Each further level: week cards are worth 10% more.'],
    'Activation Lead': ['Each further level: S odds +1 point.'],
    'Five Nines': ['Each further level: payouts +50%.', PAYOUT],
    'Standing Window': ['Each further level: Activation issues 3% less likely.', { type: 'issueChance', per: 3 }],
    'Fiscal Close Champion': ['Each further level: Fiscal Close cards pay 10% more.']
  };

  // An unlock whose own limit is its shape's plain cap or less: nothing raises it.
  const fixed = function (n) { return n.maxLevel <= LABEL_CAPS[n.shape]; };
  const LABEL_CAPS = { circle: 2, square: 4, hex: 8, end: 2 };

  // ---------- build the node list from the maps and the pattern ----------
  // Node: { id, stage, kind: 'start'|'upgrade'|'tri'|'end', shape: 'start'|'circle'|'square'|'hex'|'tri'|'end',
  //   line: 0..3 (null for start), branch: null|'A'|'B'|'S' (a side branch), pos (0-based along the line; branch nodes continue after the split),
  //   needs: id|null, amp: the triangle before it on its line (null: fed by the start node), name, effect, more,
  //   span (triangles: the upgrades and end they raise), order (line order, for focus) }
  const NODES = [], BY_ID = {}, BY_STAGE = {}, FEEDS = {};
  STAGES.forEach(function (stage) {
    const map = MAPS[stage];
    const list = [];
    const add = function (n) { n.stage = stage; n.order = list.length; list.push(n); NODES.push(n); BY_ID[n.id] = n; return n; };
    const start = add(Object.assign({ id: stage + '-start', kind: 'start', shape: 'start', line: null, branch: null, pos: -1, needs: null, amp: null,
      more: 'Each level after the first raises the level cap of the first upgrades on every line by 1.' }, map.start));
    map.lines.concat([autoLine(stage)]).forEach(function (ln, li) {
      const pat = PATTERN[li];
      const seq = (ln.A ? ln.nodes.concat(ln.A, ln.B) : ln.nodes).concat(ln.side ? ln.side.nodes : []), main = [];
      let prev = start.id, branch = null, pos = 0, k = 0, ampId = null, split = null;
      pat.concat(ln.side ? ['side'].concat(SIDE_PATTERN) : []).forEach(function (shape) {
        if (shape === 'side') { const at = main[ln.side.after]; branch = 'S'; prev = at.id; pos = at.pos + 1; ampId = at.amp; return; }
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
          amp: kind === 'tri' ? null : ampId }, u.effect.type === 'ability' ? { fixedPrice: true } : {}, u, extra));
        if (kind === 'tri') ampId = n.id;
        if (!branch) main.push(n);
        prev = n.id; pos++;
      });
      if (k !== seq.length) throw new Error('tree: ' + stage + ' line ' + PORTS[li] + ' does not match the shape pattern');
    });
    BY_STAGE[stage] = list;
    FEEDS[stage] = list.filter(function (n) { return n.kind === 'upgrade' && !n.amp && !fixed(n); }).map(function (n) { return n.id; });
  });
  // Each triangle's span: the upgrades and ends after it whose triangle it is (up to the next triangle, into every branch).
  NODES.forEach(function (n) { if (n.kind === 'tri') n.span = NODES.filter(function (u) { return u.amp === n.id; }).map(function (u) { return u.id; }); });
  NODES.forEach(function (n) { Object.freeze(n); });
  const ROUTES = {};
  // Capacity Engineering, "four corners": each line runs out from the node and turns its corners; A keeps to the top and left edge, B to a lower row.
  ROUTES.ce = { route: 'corners',
    wide: { node: [437, 265],
      lines: [
        { name: [409, 141, 'end'], split: [310, 58, 180, 'R'], S: [[277, 158, 'l'], [277, 222, 'l']],
          pts: [[352, 58, 'b', [[412, 58]]], [237, 47, 'b'], [166, 47, 'b'], [99, 47, 'b'], [50, 143, 'r', [[50, 47]]], [50, 205, 'r'], [50, 267, 'r']] },
        { name: [400, 385, 'end'], pts: [[346, 350, 'a', [[412, 350]]], [262, 350, 'a'], [181, 350, 'a']], s2: [120, 385, 90, 'L'], stub: [[120, 350]],
          A: [[188, 463, 'b', [[131, 463]]], [266, 463, 'b'], [341, 463, 'b']], B: [[109, 438, 'l'], [109, 480, 'l']] },
        { name: [474, 150, 'start'], pts: [[529, 58, 'b', [[462, 58]]], [604, 58, 'b'], [679, 58, 'b'], [749, 130, 'l', [[749, 58]]], [749, 192, 'l'], [749, 254, 'l']] },
        { name: [474, 385, 'start'], pts: [[518, 352, 'a', [[462, 352]]], [602, 352, 'a'], [680, 352, 'a'], [745, 352, 'a'], [814, 352, 'a']] }
      ],
      dim: ['ce-closeout-push', 'ce-hub-batching', -28], over: ['ce-headroom', 'ce-single-drop-path'] },
    phone: null };
  // Design, "staircase": each line leaves the node and steps outwards in short runs and 45 degree corners.
  ROUTES.design = { route: 'staircase',
    wide: { node: [437, 265],
      lines: [
        { name: [330, 258, 'end'], pts: [[412, 217, 'l', [], 75], [356, 181, 'a', [[412, 189], [404, 181]]], [300, 153, 'l', [[308, 181], [300, 173]]], [244, 123, 'a', [[300, 131], [292, 123]]], [172, 123, 'a'], [116, 89, 'l', [[124, 123], [116, 115]]], [44, 59, 'a', [[116, 67], [108, 59]]]] },
        { name: [330, 285, 'end'], pts: [[412, 315, 'l', [], 72], [356, 351, 'b', [[412, 343], [404, 351]]], [300, 379, 'l', [[308, 351], [300, 359]]]], s2: [252, 409, 180, 'R'], stub: [[300, 401], [292, 409]],
          A: [[177, 398, 'a'], [107, 398, 'a'], [28, 398, 'a']], B: [[171, 472, 'b', [[219, 464], [211, 472]]], [91, 472, 'b']] },
        { name: [578, 232, 'start'], pts: [[462, 217, 'r'], [518, 181, 'a', [[462, 189], [470, 181]]], [574, 153, 'r', [[566, 181], [574, 173]], null, 17], [630, 123, 'a', [[574, 131], [582, 123]]], [686, 89, 'r', [[678, 123], [686, 115]], null, 17], [754, 59, 'a', [[686, 67], [694, 59]]]] },
        { name: [578, 305, 'start'], pts: [[462, 313, 'r'], [518, 343, 'b', [[462, 335], [470, 343]]], [574, 377, 'r', [[566, 343], [574, 351]], null, 17], [630, 407, 'b', [[574, 399], [582, 407]]], [686, 441, 'r', [[678, 407], [686, 415]]]] }
      ],
      dim: ['design-passing-protection', 'design-contingency-route', -28], over: ['design-easement-check'] },
    phone: null };
  // Permitting, "fan": the four lines leave the node at four different angles and run long and straight.
  ROUTES.permit = { route: 'fan',
    wide: { node: [437, 265],
      lines: [
        { name: [388, 238, 'end'], pts: [[348, 167, 'b', [[412, 167]], 80], [296, 167, 'a'], [244, 167, 'b'], [192, 167, 'a'], [140, 167, 'b'], [88, 167, 'a'], [36, 167, 'b']] },
        { name: [385, 294, 'end'], pts: [[376, 323, 'l', [], 140, 14], [340, 359, 'l', [], 140, 21], [304, 395, 'r', [], 140, 14]], s2: [274, 425, 135, 'R'],
          A: [[190.887, 440.556, 'a', [], 100], [105.887, 440.556, 'a', [], 60], [27.887, 440.556, 'a']], B: [[232.444, 482.113, 'r', [], 140, 14], [196.444, 518.113, 'r', [], 140, 14]] },
        { name: [488, 240, 'start'], pts: [[499, 200, 'r', [[462, 237]], 140, 14], [536, 163, 'l', [], 140, 14], [573, 126, 'r', [], 140, 14], [610, 89, 'l', [], 140, 14], [647, 52, 'r', [], 140, 14], [684, 15, 'l', [], 140, 14]] },
        { name: [560, 300, 'start'], pts: [[500, 341, 'l', [[462, 303]], 140, 14], [538, 379, 'r', [], 140, 14], [576, 417, 'r', [], 140, 14], [614, 455, 'l', [], 140, 14], [652, 493, 'r', [], 140, 14]] }
      ],
      dim: ['permit-revision-desk', 'permit-resubmittal-record', 28], over: ['permit-form-library', 'permit-status-bot'] },
    phone: null };
  // Construction, "street grid": right-angle runs on a shared grid of streets around whole blocks; line B splits at an intersection.
  ROUTES.construction = { route: 'grid',
    wide: { node: [437, 265],
      lines: [
        { name: [400, 226, 'end'], pts: [[351, 150, 'b', [[412, 150]]], [290, 100, 'r', [[290, 150]]], [230, 50, 'b', [[290, 50]]], [150, 50, 'a', [], 100], [70, 100, 'r', [[70, 50]]], [140, 150, 'b', [[70, 150]]], [210, 220, 'l', [[210, 150]]]] },
        { name: [400, 312, 'end'], pts: [[412, 345, 'l', [], 80], [347, 380, 'b', [[412, 380]]], [271, 380, 'b']], s2: [230, 380, 180, 'R'],
          A: [[150, 369, 'a'], [100, 419, 'l', [[100, 369]]], [40, 470, 'b', [[100, 470]]]], B: [[260, 470, 'b', [[197, 470]]], [348, 470, 'b']] },
        { name: [474, 226, 'start'], pts: [[524, 150, 'b', [[462, 150]]], [604, 150, 'b'], [670, 100, 'l', [[670, 150]]], [740, 50, 'b', [[670, 50]]], [810, 110, 'l', [[810, 50]]], [810, 180, 'l']] },
        { name: [474, 312, 'start'], split: [500, 385, 0, 'L', [[462, 385]]], S: [[545, 440, 'r', [[545, 396]]], [545, 492, 'r']],
          pts: [[462, 345, 'r'], [590, 374, 'a'], [665, 374, 'a'], [735, 411, 'r', [[735, 374]]], [735, 489, 'r']] }
      ],
      dim: ['construction-gps-tracking', 'construction-self-dispatch', -32], over: ['construction-mobilized-crew', 'construction-crew-coordination'] },
    phone: null };
  // Activation, "U-turn": every line runs out, turns twice and comes back towards the node; line B's branches nest.
  ROUTES.activation = { route: 'uturn',
    wide: { node: [437, 265],
      lines: [
        { name: [400, 215, 'end'], pts: [[350, 50, 'b', [[412, 50]]], [265, 50, 'b'], [180, 50, 'b'], [105, 110, 'l', [[105, 50]]], [175, 170, 'a', [[105, 170]]], [255, 170, 'a'], [335, 170, 'a']] },
        { name: [400, 304, 'end'], pts: [[354, 480, 'a', [[412, 480]], 130], [268, 480, 'a'], [190, 480, 'a']], s2: [110, 440, 270, 'R'], stub: [[110, 480]],
          A: [[190, 368, 'b', [[121, 368]]], [280, 368, 'b'], [360, 368, 'b']], B: [[165, 310, 'a', [[99, 310]]], [245, 310, 'a']] },
        { name: [474, 215, 'start'], pts: [[524, 50, 'b', [[462, 50]]], [609, 50, 'b'], [694, 50, 'b'], [769, 110, 'r', [[769, 50]]], [703, 170, 'a', [[769, 170]]], [618, 170, 'a']] },
        { name: [474, 320, 'start'], pts: [[524, 480, 'a', [[462, 480]]], [609, 480, 'a'], [694, 420, 'r', [[694, 480]]], [629, 345, 'b', [[694, 345]]], [543, 345, 'b']] }
      ],
      dim: ['activation-final-sweep', 'activation-cutover-batch', -28], over: ['activation-same-hub-cut', 'activation-zero-touch-turn-up'] },
    phone: null };
  // Phone maps (342 wide, text scale 1): each follows its desktop map's idea, lines A and C up, B and D down.
  ROUTES.ce.phone = { node: [171, 392], h: 744,
    lines: [
      { name: [60, 357, 'start'], split: [50, 290, 270, 'L'], S: [[134, 236, 'r', [[134, 260]]], [134, 202, 'r', [], 130]],
        pts: [[50, 328, 'r', [[152, 362], [50, 362]], 130], [40, 230, 'r'], [40, 194, 'r'], [40, 142, 'r', [], 130], [40, 106, 'r'], [40, 70, 'r'], [40, 22, 'r']] },
      { name: [60, 439, 'start'], pts: [[50, 466, 'r', [[152, 422], [50, 422]]], [50, 502, 'r'], [50, 538, 'r']], s2: [50, 578, 90, 'R'],
        A: [[40, 638, 'r'], [40, 674, 'r'], [40, 720, 'r']], B: [[160, 648, 'r', [[60, 618], [160, 618]]], [160, 684, 'r']] },
      { name: [287, 357, 'end'], pts: [[302, 332, 'l', [[190, 362], [302, 362]]], [302, 296, 'l'], [302, 260, 'l'], [302, 214, 'l'], [302, 178, 'l', [], 130], [302, 118, 'l', [], 130]] },
      { name: [287, 439, 'end'], pts: [[302, 466, 'l', [[190, 422], [302, 422]]], [302, 502, 'l'], [302, 538, 'l'], [302, 584, 'l'], [302, 620, 'l']] }
    ] };
  ROUTES.design.phone = { node: [171, 372], h: 810,
    lines: [
      { name: [20, 362, 'start'], pts: [[152, 329, 'l'], [152, 295, 'l'], [122, 225, 'l', [[152, 279], [122, 249]]], [122, 191, 'l'], [92, 121, 'r', [[122, 175], [92, 145]]], [92, 75, 'r'], [92, 35, 'r']] },
      { name: [20, 392, 'start'], pts: [[152, 415, 'l'], [152, 449, 'l'], [112, 529, 'l', [[152, 465], [112, 505]]]], s2: [112, 569, 90, 'R'],
        A: [[52, 689, 'r', [[52, 649]]], [52, 737, 'r'], [52, 783, 'r']], B: [[152, 663, 'r', [[152, 629]]], [152, 709, 'r']] },
      { name: [322, 349, 'end'], pts: [[190, 325, 'r'], [190, 293, 'r'], [220, 225, 'r', [[190, 279], [220, 249]]], [220, 179, 'r'], [250, 109, 'r', [[220, 163], [250, 133]]], [250, 63, 'r']] },
      { name: [340, 403, 'end'], pts: [[190, 419, 'r'], [190, 451, 'r'], [230, 529, 'r', [[190, 465], [230, 505]]], [230, 575, 'r'], [230, 611, 'r']] }
    ] };
  ROUTES.permit.phone = { node: [171, 278], h: 622,
    lines: [
      { name: [20, 268, 'start'], pts: [[152, 235, 'l'], [152, 201, 'l'], [152, 167, 'l'], [152, 127, 'l'], [152, 87, 'l'], [152, 53, 'l'], [152, 19, 'l']] },
      { name: [20, 298, 'start'], pts: [[152, 321, 'l'], [152, 355, 'l'], [152, 389, 'l']], s2: [152, 429, 90, 'R'],
        A: [[112, 509, 'l', [[142, 479]], null, 14], [68, 553, 'r', [], null, 14], [28, 593, 'r', [], null, 14]], B: [[162, 539, 'r'], [162, 579, 'r']] },
      { name: [322, 255, 'end'], pts: [[224, 217, 'r', [[190, 251]]], [258, 183, 'r'], [258, 149, 'l'], [258, 115, 'l'], [258, 81, 'l'], [258, 47, 'r']] },
      { name: [322, 309, 'end'], pts: [[224, 339, 'r', [[190, 305]]], [258, 373, 'r'], [258, 407, 'l'], [258, 441, 'l'], [258, 475, 'l']] }
    ] };
  ROUTES.construction.phone = { node: [171, 330], h: 724,
    lines: [
      { name: [20, 320, 'start'], pts: [[152, 287, 'l'], [96, 257, 'a', [[152, 257]]], [40, 205, 'r', [[40, 257]]], [40, 155, 'r', [], 130], [90, 121, 'a', [[40, 121]], 130], [140, 66, 'l', [[140, 121]]], [140, 28, 'l']] },
      { name: [20, 350, 'start'], pts: [[152, 373, 'l'], [96, 403, 'b', [[152, 403]]], [40, 469, 'r', [[40, 403]]]], s2: [40, 509, 90, 'R'],
        A: [[30, 604, 'r', [], 130], [30, 658, 'r'], [30, 698, 'r']], B: [[80, 549, 'b', [[50, 549]], 44], [132, 549, 'b', [], 44]] },
      { name: [322, 307, 'end'], pts: [[190, 282, 'r'], [248, 251, 'a', [[190, 251]]], [302, 205, 'l', [[302, 251]], 130], [302, 149, 'l'], [251, 105, 'b', [[302, 105]]], [200, 60, 'r', [[200, 105]]]] },
      { name: [322, 360, 'end'], split: [190, 424, 90, 'L'], S: [[180, 500, 'r'], [180, 560, 'r']],
        pts: [[190, 383, 'r'], [302, 530, 'l', [[200, 464], [302, 464]]], [302, 590, 'l'], [302, 640, 'l'], [302, 688, 'l']] }
    ] };
  ROUTES.activation.phone = { node: [171, 362], h: 750,
    lines: [
      { name: [20, 337, 'start'], pts: [[152, 149, 'l'], [152, 113, 'l'], [112, 51, 'b', [[152, 51]]], [72, 51, 'a'], [40, 191, 'r', [[40, 51]]], [40, 237, 'r'], [40, 277, 'r']] },
      { name: [20, 392, 'start'], pts: [[152, 415, 'l', [], 130], [152, 445, 'l'], [110, 585, 'a', [[152, 585]]]], s2: [71, 585, 180, 'L'], // 15.3: Light Meter's name above, so CAPS +3 fits below it, clear of the raised boundary
        A: [[31.0, 635.0, 'r', [[31.0, 595.0]], 130], [31.0, 681.0, 'r'], [31.0, 723.0, 'r']], B: [[31.0, 535.0, 'r', [[31.0, 575.0]]], [31.0, 499.0, 'r']] },
      { name: [322, 339, 'end'], pts: [[190, 149, 'r'], [190, 113, 'r'], [246, 45, 'b', [[190, 45]]], [302, 181, 'l', [[302, 45]], 130], [302, 231, 'l'], [302, 271, 'l']] },
      { name: [322, 393, 'end'], pts: [[190, 419, 'r'], [190, 457, 'r', [], 130], [246, 607, 'a', [[190, 607]]], [302, 547, 'l', [[302, 607]]], [302, 507, 'l']] }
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
  //   branch points). A line with a side branch has split: [x, y, dir, leg, via] (the main line goes on from leg, the side branch
  //   from the other one; via: bend points between the unlock before it and the split) and S (the side branch's points). Only straight and 45 degree segments.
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
  // The upgrade before it keeps clear of the circle: 16 or more between their edges (a unit test), so the two never read as one.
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
  // The rings round a shape (ui.js): selected (SEL_RING: a circle of radius r; the node's rectangle gap outside it), keyboard
  // focus (FOCUS_RING) and affordable (AFFORD past the shape). RING_CLEAR: the clear space every label keeps from the edge of
  // the selected and affordable rings, its own shape's and any other's (checkDrawing).
  const SEL_RING = { wide: { r: 19, gap: 5 }, phone: { r: 17, gap: 4 } }, FOCUS_RING = { r: 22, gap: 7 }, AFFORD = 4, RING_LINE = 0.75, RING_CLEAR = { wide: 4, phone: 2.5 };
  // How far the outer edge of a shape's rings is from its centre.
  function ringEdge(half, kind) { return Math.max(SEL_RING[kind].r, half + AFFORD) + RING_LINE; }
  // How far a line's letters reach above and below its baseline, at text scale 1 (names have descenders, levels a slash).
  const INK = { name: [8.1, 2.4], bold: [8.1, 2.4], lv: [7.2, 1.4], cost: [7.2, 1.4], line: [6.8, 0.3], small: [6, 0.3] };
  // Lines [{ text, kind: 'name'|'lv'|'cost'|'bold' }] placed on one side of a shape (half width hw, half height hh) at text
  // scale k, gap from its edge (left and right), at least `clear` from its centre; returns { anchor, x, side, lines (with baselines), box }.
  function placeLabel(x, y, hw, hh, side, items, k, gap, clear) {
    const n = items.length, step = 11 * k;
    gap = gap || 7; clear = clear || 0;
    let b0, lx, anchor;
    if (side === 'b') { b0 = y + Math.max(hh + 2 + 10 * k, clear + INK[items[0].kind][0] * k); lx = x; anchor = 'middle'; }
    else if (side === 'a') { b0 = y - Math.max(hh + 2 + 3 * k, clear + INK[items[n - 1].kind][1] * k) - (n - 1) * step; lx = x; anchor = 'middle'; }
    else { const d = Math.max(hw + gap, clear); b0 = y - (n - 1) * step / 2 + 3.5 * k; lx = side === 'r' ? x + d : x - d; anchor = side === 'r' ? 'start' : 'end'; }
    const w = Math.max.apply(null, items.map(function (it) { return textWidth(it.text, it.kind, k); }));
    const x0 = anchor === 'middle' ? lx - w / 2 : anchor === 'start' ? lx : lx - w;
    return { anchor: anchor, x: lx, side: side,
      lines: items.map(function (it, i) { return { text: it.text, kind: it.kind, y: b0 + i * step }; }),
      box: [x0, b0 - 10 * k, x0 + w, b0 + (n - 1) * step + 3 * k],
      ink: [x0, b0 - INK[items[0].kind][0] * k, x0 + w, b0 + (n - 1) * step + INK[items[n - 1].kind][1] * k] };
  }
  // The rings of a drawing (the outer edge of what can be drawn round each shape), and the clear space from a label's letters to one.
  function ringsOf(L) {
    return Object.keys(L.nodes).map(function (id) {
      const nd = L.nodes[id], g = SEL_RING[L.kind].gap + RING_LINE;
      return BY_ID[id].kind === 'start' ? { id: id, box: grow(shapeBox(nd), g) } : { id: id, x: nd.x, y: nd.y, r: ringEdge(nd.half, L.kind) };
    });
  }
  // Texts side by side: the clear space in CSS pixels between two lines of text on the same row, so that they don't read as one: two names
  // (or levels), and a name beside a line's heading ("A · CREWS"). Placement keeps SIDE_SAFE more, as its text widths are estimates.
  const SIDE_GAP = { wide: { name: 12, heading: 18 }, phone: { name: 8, heading: 10 } }, SIDE_SAFE = 1.5;
  // A label's lines of text, each its own letters' box.
  function rowsOf(lb, k) {
    return lb.lines.map(function (ln) {
      const w = textWidth(ln.text, ln.kind, k), x0 = lb.anchor === 'middle' ? lb.x - w / 2 : lb.anchor === 'start' ? lb.x : lb.x - w;
      return [x0, ln.y - INK[ln.kind][0] * k, x0 + w, ln.y + INK[ln.kind][1] * k];
    });
  }
  // The least such space between two labels' rows (Infinity when no two rows are level with each other).
  function sideGap(a, b) {
    return a.reduce(function (m, p) { return b.reduce(function (n, q) { return Math.max(p[1] - q[3], q[1] - p[3]) < 0 ? Math.min(n, Math.max(p[0] - q[2], q[0] - p[2])) : n; }, m); }, Infinity);
  }
  function ringGap(b, o) {
    const q = o.box || [o.x, o.y, o.x, o.y], dx = Math.max(b[0] - q[2], q[0] - b[2], 0), dy = Math.max(b[1] - q[3], q[1] - b[3], 0);
    return Math.sqrt(dx * dx + dy * dy) - (o.r || 0);
  }
  // The desktop map area in CSS pixels: each desktop drawing is centred on its start node, cropped to its extent (plus PAD,
  // PADX at the sides; the sheet numbers sit in the right one) and scaled to fill it, its text scale k chosen so that names show at
  // NAME_PX or more.
  const WIDE_AREA = { w: 874, h: 530 }, NAME_PX = 12, PAD = 12, PADX = 20;
  const LAYOUTS = {};
  // How far a label may move from its place beside its shape to clear what is near it, nearest first.
  const NUDGES = [];
  for (let x = -12; x <= 12; x++) for (let y = -12; y <= 12; y++) if (x || y) NUDGES.push([x, y]);
  NUDGES.sort(function (a, b) { return a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]; });
  const res = function (p, prev) { return [p[0] === null || p[0] === undefined ? prev[0] : p[0], p[1] === null || p[1] === undefined ? prev[1] : p[1]]; };
  // One drawing at text scale k: nodes (centre, half sizes, direction, label), edges (the polyline into each unlock, centre
  // to centre, or port to centre for a line's first unlock), the splitters (each with its line, the unlock before it and the
  // stub: the line from that unlock to it), line names, the junction points (ports and leg ends) and the drafting details (decor: segs, texts, rings).
  function build(stage, kind, k) {
    const R = ROUTES[stage][kind], wide = kind === 'wide', list = BY_STAGE[stage], start = list[0], g = NODE[kind];
    const out = { stage: stage, kind: kind, route: ROUTES[stage].route, k: k, nodes: {}, edges: {}, splitters: [], names: [], junctions: [], ports: {},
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
      specs[n.id] = { side: p[2], max: p[4], gap: p[5] };
      return at;
    };
    R.lines.forEach(function (L, li) {
      const ns = list.filter(function (n) { return n.line === li; });
      let from = out.ports[PORTS[li]];
      out.junctions.push(from);
      const main = ns.filter(function (n) { return !n.branch; });
      // A splitter after the unlock `id` (its centre: from), its two legs' ends [the one named, the other], and a branch's unlocks.
      const split = function (sid, at, id, stub) {
        const sp = Object.assign(splitter(sid, at[0], at[1], at[2] || 0, 2, kind), { line: li, from: id, stub: [from].concat(stub || [], [[at[0], at[1]]]) });
        out.splitters.push(sp);
        const leg = at[3] || 'L', ends = [sp.legs[leg][1], sp.legs[leg === 'L' ? 'R' : 'L'][1]];
        out.junctions.push(ends[0], ends[1]);
        return ends;
      };
      const branch = function (b, f) { ns.filter(function (n) { return n.branch === b; }).forEach(function (n, i) { f = put(n, L[b][i], f); }); };
      const side = L.split ? list.find(function (n) { return n.line === li && n.branch === 'S'; }).needs : null;
      main.forEach(function (n, i) {
        from = put(n, L.pts[i], from);
        if (n.id !== side) return;
        const e = split('split1', L.split, n.id, L.split[4]);
        branch('S', e[1]); from = e[0];
      });
      if (L.s2) { const e = split('split2', L.s2, main[main.length - 1].id, L.stub); branch('A', e[0]); branch('B', e[1]); }
      const nm = PORTS[li] + ' · ' + MAPS_LINE_NAME(stage, li).toUpperCase(), nw = textWidth(nm, 'line', k), anchor = L.name[2] || 'start';
      const x0 = anchor === 'start' ? L.name[0] : anchor === 'end' ? L.name[0] - nw : L.name[0] - nw / 2;
      out.names.push({ text: nm, line: li, x: L.name[0], y: L.name[1], anchor: anchor, box: [x0, L.name[1] - 10 * k, x0 + nw, L.name[1] + 3 * k], ink: [x0, L.name[1] - INK.line[0] * k, x0 + nw, L.name[1] + INK.line[1] * k] });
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
        out.decor.texts.push({ id: 'dimension', text: text, x: cx, y: y + 3 * k, anchor: 'middle', cls: 'tt-dim', box: [cx - tw / 2, y - 6 * k, cx + tw / 2, y + 6 * k], ink: [cx - tw / 2, y - 3 * k, cx + tw / 2, y + 3.3 * k], arrows: [[x1, y, 0], [x2, y, 180]] });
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
    const startItems = wrapName(start.name, (wide ? 130 : 60) * k, k).map(function (t) { return { text: t, kind: 'bold' }; }).concat([{ text: LV_WIDEST.start, kind: 'lv' }]);
    sn.label = placeLabel(sn.x, sn.y, sn.hw, sn.hh, R.node[2] || 'r', startItems, k, g.gap);
    placed.push(sn.label.box);
    list.slice(1).forEach(function (n) {
      const nd = out.nodes[n.id], sp = specs[n.id];
      const sides = sp.side ? [sp.side] : wide ? ['b', 'a', 'r', 'l'] : ['r', 'l', 'b', 'a'];
      const maxes = sp.max ? [sp.max] : wide ? [70, 56, 44] : [72, 56, 44];
      let first = null, pick = null;
      for (let i = 0; i < sides.length && !pick; i++) {
        for (let j = 0; j < maxes.length && !pick; j++) {
          const items = wrapName(n.name, maxes[j] * k, k).map(function (t) { return { text: t, kind: 'name' }; });
          if (n.kind !== 'tri') items.push({ text: LV_WIDEST[n.kind], kind: 'lv' });
          const lb = placeLabel(nd.x, nd.y, nd.hw, nd.hh, sides[i], items, k, sp.gap, ringEdge(nd.half, kind) + RING_CLEAR[kind]);
          if (!first) first = lb;
          if (free(lb.box)) pick = lb;
        }
      }
      nd.label = pick || first;
      placed.push(nd.label.box);
    });
    // Then each label that is too close to a ring or to anything else moves a little, the least that clears it.
    const rings = ringsOf(out), others = out.names.map(function (nm) { return nm.box; }).concat(out.decor.texts.map(function (t) { return t.box; }));
    const room = lg + 0.5; // a font's real line boxes are a little taller than the ones reckoned with here
    const per = wide ? 10 * k / NAME_PX : 1, side = { name: (SIDE_GAP[kind].name + SIDE_SAFE) * per, heading: (SIDE_GAP[kind].heading + SIDE_SAFE) * per }; // in map units
    const clears = function (id, lb) {
      const rows = rowsOf(lb, k);
      if (out.names.some(function (nm) { return sideGap(rows, [nm.ink || nm.box]) < side.heading; }) || list.some(function (n) { return n.id !== id && sideGap(rows, rowsOf(out.nodes[n.id].label, k)) < side.name; })) return false;
      if (frame && (lb.box[0] < 0 || lb.box[1] < 0 || lb.box[2] > frame[2] || lb.box[3] > frame[3])) return false;
      return !rings.some(function (o) { return ringGap(lb.ink, o) < RING_CLEAR[kind] - 0.01; }) && !shapes.some(function (s) { return boxHit(grow(lb.box, 1), s.box); }) &&
        !others.some(function (o) { return boxHit(grow(lb.box, room), o); }) && !segs.some(function (s) { return segHitsBox(s.a, s.b, grow(lb.box, 1.5)); }) &&
        !list.some(function (n) { return n.id !== id && boxHit(grow(lb.box, room), out.nodes[n.id].label.box); });
    };
    const moved = function (lb, d) { const b = function (q) { return [q[0] + d[0], q[1] + d[1], q[2] + d[0], q[3] + d[1]]; };
      return Object.assign({}, lb, { x: lb.x + d[0], lines: lb.lines.map(function (ln) { return Object.assign({}, ln, { y: ln.y + d[1] }); }), box: b(lb.box), ink: b(lb.ink) }); };
    for (let pass = 0; pass < 3; pass++) list.slice(1).forEach(function (n) {
      const lb = out.nodes[n.id].label;
      if (clears(n.id, lb)) return;
      const to = NUDGES.find(function (d) { return clears(n.id, moved(lb, d)); });
      if (to) out.nodes[n.id].label = moved(lb, to);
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
    L.splitters.forEach(function (sp) { add(sp.stub, [sp.from, sp.id], sp.id + '-stub'); });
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
  // What a triangle adds to the cap of an upgrade after it: add (capPerTriangle), less where the upgrade has its own limit
  // (Window Buffer, a square's 4 levels up to its 6: +2). base: the shape caps (config.tree.baseCaps).
  function raiseOf(id, base, add) {
    const n = BY_ID[id], b = base[n.kind === 'end' ? 'end' : n.shape];
    return n.maxLevel ? Math.max(0, Math.min(n.maxLevel, b + add) - b) : add;
  }
  // The map's label beside a selected triangle: "CAPS +3", or both raises where they differ ("CAPS +2/+3").
  function capsText(id) {
    const r = BY_ID[id].span.map(function (u) { return raiseOf(u, LABEL_CAPS, 3); }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
    return 'CAPS ' + (r.length ? r : [3]).map(function (v) { return '+' + v; }).join('/');
  }
  // A selected unlock's raise: a triangle's span (the upgrades after it) with "CAPS +3" on a short leader line beside it;
  // the start node's first upgrades on every line (no label). null for anything else.
  function caps(stage, kind, id) {
    const L = layout(stage, kind), n = BY_ID[id];
    if (!n || n.stage !== stage) return null;
    if (n.kind === 'start') return { ids: FEEDS[stage].slice(), label: null, leader: null };
    if (n.kind !== 'tri') return null;
    const nd = L.nodes[id], k = L.k, text = capsText(id), lw = textWidth(text, 'band', k), x = nd.x, y = nd.y, wide = kind === 'wide';
    const lg = wide ? LABEL_GAP_PX / L.scale + LABEL_SAFE : 2;
    const segs = segmentsOf(L).concat(L.decor.segs), sh = shapesOf(L), boxes = sh.map(function (s) { return s.box; }), labels = [];
    const rings = ringsOf(L), selIdx = sh.findIndex(function (s) { return s.id === id; });
    Object.keys(L.nodes).forEach(function (i) { labels.push(L.nodes[i].label.box); });
    L.names.forEach(function (nm) { labels.push(nm.box); });
    L.decor.texts.forEach(function (t) { labels.push(t.box); });
    const r0 = wide ? 14 : 11;
    // 15.3: the label and its leader keep clear of the selection's raised boundary (its edge, and inside it).
    const band = (bandsFor(L, id) || []).reduce(function (a, g) { return a.concat(g.loops); }, []);
    const bandSegs = [];
    band.forEach(function (lp) { lp.outline.forEach(function (p, i) { bandSegs.push([p, lp.outline[(i + 1) % lp.outline.length]]); }); });
    const inBand = function (p) { return band.some(function (lp) { return pointInPoly(p, lp.outline); }); };
    const touchesBand = function (box, lead) {
      const gb = grow(box, 3);
      if (bandSegs.some(function (bs) { return segHitsBox(bs[0], bs[1], gb); }) || inBand([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2])) return true;
      return lead.some(function (ls) { return bandSegs.some(function (bs) { return segsMeet(ls[0], ls[1], bs[0], bs[1], 2); }) || inBand(ls[1]); });
    };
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
    // 15.3: last, the leader runs on along before the label (past a neighbour's label), where the raised boundary takes the
    // nearer places.
    [8, 16, 24, 32, 40, 48, 56, 64, 72].forEach(function (run) {
      [10, 16, 24, 34, 46, 58].forEach(function (len) {
        [[1, -1], [-1, -1], [1, 1], [-1, 1]].forEach(function (d) { [false, true].forEach(function (u) { tries.push({ d: d, len: len, diag: true, t: d[0], under: u, run: run }); }); });
      });
    });
    tries.forEach(function (tr) {
      if (pick) return;
      const d = tr.d, t = tr.t, p0 = tr.diag ? [x + d[0] * r0, y + d[1] * r0] : [x + d[0] * (r0 + 6), y];
      const run = tr.run || 0, p1 = tr.diag ? [p0[0] + d[0] * tr.len, p0[1] + d[1] * tr.len] : [p0[0] + d[0] * tr.len, y], p2 = [p1[0] + t * (lw + 5 + run), p1[1]];
      const tx = p1[0] + t * (3 + run), by = tr.under ? p1[1] + 3 + 10 * k : p1[1] - 3;
      const box = t > 0 ? [tx, by - 10 * k, tx + lw, by + 3 * k] : [tx - lw, by - 10 * k, tx, by + 3 * k];
      const c = { ids: n.span.slice(), label: { x: r3(tx), y: r3(by), anchor: t > 0 ? 'start' : 'end', box: box, ink: [box[0], by - INK.lv[0] * k, box[2], by + INK.lv[1] * k], text: text },
        leader: (tr.diag ? [p0, p1, p2] : [p0, p2]).map(function (p) { return [r3(p[0]), r3(p[1])]; }) };
      if (!first) first = c;
      const lead = tr.diag ? [[p0, p1], [p1, p2]] : [[p0, p2]], all = [Math.min(box[0], p2[0], p0[0], p1[0]), Math.min(box[1], p0[1], p1[1]), Math.max(box[2], p2[0], p0[0], p1[0]), Math.max(box[3], p1[1], p0[1])];
      if (all[0] < L.x0 || all[1] < L.y0 || all[2] > L.x0 + L.w || all[3] > L.y0 + L.h) return;
      if (boxes.some(function (o) { return boxHit(grow(box, 2), o); }) || labels.some(function (o) { return boxHit(grow(box, lg), o); })) return;
      if (segs.some(function (sg) { return segHitsBox(sg.a, sg.b, grow(box, 2)); })) return;
      if (touchesBand(box, lead) || rings.some(function (o) { return ringGap(c.label.ink, o) < RING_CLEAR[kind] - 1; })) return;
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
  // own ends; no label touches another label, a shape, a line or a ring that can be drawn round any shape; everything inside the map. Drafting details (owner
  // 'decor:...') follow the same rules except among themselves; a label may sit on its own leader line (owner 'leader',
  // label id 'caps').
  // d = { x0, y0, w, h, segs: [{ a, b, ends, owner, i }], shapes: [{ id, box }], labels: [{ id, box, ink (its letters) }],
  // junctions: [[x, y]], rings: [{ id, x, y, r } or { id, box }], ringClear (the least space from a label's letters to a ring) }.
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
      if (d.side && lb.rows) d.labels.forEach(function (o, m) {
        const g = m > k && o.rows ? sideGap(lb.rows, o.rows) : Infinity, need = lb.heading || o.heading ? d.side.heading : d.side.name;
        if (g < need) bad.push('labels read as one line: ' + lb.id + ' and ' + o.id + ' (' + g.toFixed(1) + ' of ' + need.toFixed(1) + ')');
      });
      d.shapes.forEach(function (sh) { if (boxHit(grow(lb.box, 0.5), grow(sh.box, 0.5))) bad.push('label touches a shape: ' + lb.id + ' and ' + sh.id); });
      d.segs.forEach(function (s) { if (!(lb.id === 'caps' && s.owner === 'leader') && segHitsBox(s.a, s.b, grow(lb.box, 1))) bad.push('label touches a line: ' + lb.id + ' and ' + name(s)); });
      (d.rings || []).forEach(function (o) { const g = ringGap(lb.ink || lb.box, o); if (g < d.ringClear) bad.push('label touches a ring: ' + lb.id + ' and the one round ' + o.id + ' (' + g.toFixed(1) + ')'); });
    });
    return bad;
  }
  // ---------- the raised boundary (15.3; design/tree-v2.md, "Selected triangle or node") ----------
  // A selected triangle draws ONE dashed boundary round the stretch it raises: the lines into its span (when it sits just
  // before the splitter: on through the splitter and along both legs, as one shape), from just outside the triangle's
  // selected ring to BAND.d past the last upgrade before the next triangle. The selected node draws one per line, round the
  // upgrades before the line's first triangle, from just outside its selected ring. The boundary keeps BAND.d from the
  // line's centre on every side (the biggest shape is 13, its stroke 1.25): it is the exact union of each straight run's band
  // (a rectangle) and each bend's mitre wedge, its corners rounded to BAND.r, inside and out. It starts with a square cut
  // across one straight run, never across a bend (pieces near the start are clipped to the cut); thin slots where two runs'
  // bands meet are closed and tiny stairs filled (fillSlots), so it has no notches. Where the splitter's legs leave the line
  // it widens by the splitter's radius in one step (an even distance from both legs). Built from the drawing's own lines,
  // so it follows any route, diagonals included. The node's boundaries (one per line) may touch, never overlap (checked on
  // all ten maps for 15.3). Nothing on the map moves for it: where its edge meets a label, the label's text knocks the
  // dashes out (raisedGaps); CAPS +3 keeps clear of it (caps). It carries no tag: the details panel
  // lists what is raised. Sizes are map units (desktop: about CSS px).
  const BAND = { d: 18, r: 8, clear: 3 };
  // The boundary of a selected triangle or node and the rings round it (SEL_RING, FOCUS_RING above): the boundary starts outside both (except where the splitter
  // nearly touches the selected ring: then midway between the two).
  const vsub = function (a, b) { return [a[0] - b[0], a[1] - b[1]]; };
  const vcross = function (a, b) { return a[0] * b[1] - a[1] * b[0]; };
  const vdot = function (a, b) { return a[0] * b[0] + a[1] * b[1]; };
  const vlen = function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1]); };
  const vnear = function (a, b, e) { return Math.abs(a[0] - b[0]) < (e || 1e-4) && Math.abs(a[1] - b[1]) < (e || 1e-4); };
  const lnorm = function (u) { return [-u[1], u[0]]; };
  function pointInPoly(q, p) {
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
    }
    return inside;
  }
  function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
  // The distance from point c to the segment a-b.
  function segDist(c, a, b) {
    const r = vsub(b, a), rr = vdot(r, r), t = rr ? Math.max(0, Math.min(1, vdot(vsub(c, a), r) / rr)) : 0;
    return vlen(vsub(c, [a[0] + r[0] * t, a[1] + r[1] * t]));
  }
  // The points of a polyline without repeats or straight-through bends.
  function cleanLine(pts) {
    const out = [];
    pts.forEach(function (p) { if (!out.length || !vnear(out[out.length - 1], p, 1e-6)) out.push(p.slice()); });
    for (let i = out.length - 2; i > 0; i--) {
      const u = vsub(out[i], out[i - 1]), v = vsub(out[i + 1], out[i]);
      if (Math.abs(vcross(u, v)) < 1e-6 * vlen(u) * vlen(v) && vdot(u, v) > 0) out.splice(i, 1);
    }
    return out;
  }
  // The stretches a selection raises, as chains (polylines) each with the shape it starts from (keep: a circle [x, y, r] or
  // a box the start of the band must clear). null when the selection raises nothing (an upgrade, an end, another map).
  function raisedChains(L, id) {
    const stage = L.stage, kind = L.kind, n = BY_ID[id], list = BY_STAGE[stage];
    if (!n || n.stage !== stage || (n.kind !== 'tri' && n.kind !== 'start')) return null;
    // The splitter between an unlock and the one before it, and the line's way through it: along the stub, through the
    // splitter's centre and out along the leg this unlock's line leaves from.
    const splitTo = function (h) {
      const e = L.edges[h.id];
      for (let i = 0; i < L.splitters.length; i++) {
        const sp = L.splitters[i], leg = [sp.legs.L, sp.legs.R].find(function (lg) { return sp.from === h.needs && vnear(lg[1], e[0], 1e-3); });
        if (leg) return { sp: sp, pts: sp.stub.concat([leg[0]], e) };
      }
      return null;
    };
    const follow = function (head, pts, set) {
      let cur = head;
      for (;;) {
        const next = list.find(function (m) { return m.needs === cur && set.indexOf(m.id) >= 0; });
        if (!next) return pts;
        const through = splitTo(next);
        pts = pts.concat((through ? through.pts : L.edges[next.id]).slice(1));
        cur = next.id;
      }
    };
    const nd = L.nodes[id], sel = SEL_RING[kind], keepR = Math.max(sel.r, FOCUS_RING.r) + BAND.clear;
    if (n.kind === 'tri') {
      const set = n.span, heads = list.filter(function (m) { return m.needs === id && set.indexOf(m.id) >= 0; });
      // A branch head's line starts at the splitter's leg: its chain runs from the triangle along the stub, through the
      // splitter's centre and out along that leg, so the boundary takes the splitter in and starts at the selected ring.
      const chains = heads.map(function (h) {
        const through = splitTo(h);
        if (!through) return { pts: follow(h.id, L.edges[h.id], set), keep: { circle: [nd.x, nd.y, keepR] } };
        // The cut stays before the splitter (its circle inside the boundary): where the splitter sits close to the triangle
        // (the two rings nearly touch), it falls midway between the selected ring and the splitter's circle.
        const sp = through.sp, stub = sp.stub;
        let run = 0; for (let i = 1; i < stub.length; i++) run += vlen(vsub(stub[i], stub[i - 1]));
        const ringOut = sel.r + 0.75, splitNear = run - sp.r - 1;
        const R = splitNear >= keepR + 0.5 ? keepR : Math.max(ringOut + 0.5, (ringOut + splitNear) / 2);
        return { pts: follow(h.id, through.pts, set), keep: { circle: [nd.x, nd.y, R] }, before: [sp.x, sp.y] };
      });
      return [{ ids: set.slice(), chains: chains }];
    }
    const g = Math.max(sel.gap, FOCUS_RING.gap) + BAND.clear, box = [nd.x - nd.hw - g, nd.y - nd.hh - g, nd.x + nd.hw + g, nd.y + nd.hh + g];
    return [0, 1, 2, 3].map(function (li) {
      const set = FEEDS[stage].filter(function (f) { return BY_ID[f].line === li; });
      const head = set.find(function (f) { return BY_ID[f].needs === id; });
      return head ? { ids: set, line: li, chains: [{ pts: follow(head, L.edges[head], set), keep: { box: box } }] } : null;
    }).filter(Boolean);
  }
  // Where the boundary starts: { pts, cut: [point, direction] }, the chain from the first point where the band's
  // cross-section (BAND.d either side of the line) clears the keep shape, preferring one with at least BAND.d of the same
  // straight run after it (unless it is the last run). before: a point the cut may not pass (the splitter's centre); before
  // it, the first clear point is taken. Every band piece is then clipped to the far side of the cut (clipCut), so the
  // boundary always starts with one straight cut across one run.
  function trimStart(pts, keep, before) {
    pts = cleanLine(pts);
    const stop = before ? pts.findIndex(function (p) { return vnear(p, before, 1e-3); }) : -1;
    const clear = function (p, u) {
      const nv = lnorm(u), a = [p[0] + nv[0] * BAND.d, p[1] + nv[1] * BAND.d], b = [p[0] - nv[0] * BAND.d, p[1] - nv[1] * BAND.d];
      return keep.circle ? segDist(keep.circle, a, b) >= keep.circle[2] : !segHitsBox(a, b, keep.box);
    };
    // First a clear point with BAND.d of its run after it (not past the splitter); failing that, before the splitter, the
    // first clear point.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < pts.length; i++) {
        if (stop >= 0 && i > stop) break;
        const a = pts[i - 1], b = pts[i], len = vlen(vsub(b, a)), u = unit(a, b), last = i === pts.length - 1;
        for (let s = 0; s < (last || pass ? len : len - BAND.d + 1e-9); s += 0.25) {
          const p = [a[0] + u[0] * s, a[1] + u[1] * s];
          if (clear(p, u)) return { pts: [p].concat(pts.slice(i)), cut: [p, u] };
        }
      }
      if (stop < 0) break;
    }
    return null;
  }
  // A convex polygon clipped to the side of the cut its direction points to.
  function clipCut(poly, cut) {
    const side = function (q) { return vdot(vsub(q, cut[0]), cut[1]); }, out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
      if (sa >= -1e-9) out.push(a);
      if ((sa < -1e-9 && sb > 1e-9) || (sa > 1e-9 && sb < -1e-9)) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out.length >= 3 && Math.abs(polyArea(out)) > 1e-6 ? out : null;
  }
  // The convex pieces of one chain's band: a rectangle per straight run (the last one runs on BAND.d past the chain's end:
  // the end cap) and a mitre wedge on the outside of each bend. The start is cut square.
  function bandPieces(pts) {
    const p = cleanLine(pts), polys = [], d = BAND.d;
    let at = 0; // each piece's distance along the chain (pieces near the start are clipped to the cut)
    if (p.length < 2) return polys;
    const m = p.length - 1, ue = unit(p[m - 1], p[m]);
    p[m] = [p[m][0] + ue[0] * d, p[m][1] + ue[1] * d];
    for (let i = 1; i <= m; i++) {
      const a = p[i - 1], b = p[i], nv = lnorm(unit(a, b));
      const rect = [[a[0] + nv[0] * d, a[1] + nv[1] * d], [b[0] + nv[0] * d, b[1] + nv[1] * d], [b[0] - nv[0] * d, b[1] - nv[1] * d], [a[0] - nv[0] * d, a[1] - nv[1] * d]];
      rect.at = at; polys.push(rect);
      at += vlen(vsub(b, a));
      if (i === m) break;
      const u = unit(a, b), v = unit(b, p[i + 1]), c = vcross(u, v);
      if (Math.abs(c) < 1e-9) continue;
      const s = c > 0 ? -1 : 1, nu = lnorm(u), nw = lnorm(v), f = s * d / (1 + vdot(u, v));
      const wedge = [b, [b[0] + s * d * nu[0], b[1] + s * d * nu[1]], [b[0] + f * (nu[0] + nw[0]), b[1] + f * (nu[1] + nw[1])], [b[0] + s * d * nw[0], b[1] + s * d * nw[1]]];
      wedge.at = at; polys.push(wedge);
    }
    return polys;
  }
  // The exact outline of a union of convex polygons: every edge is split where other polygons' edges meet it, the pieces
  // inside another polygon (or on an edge shared from the other side) are dropped, an edge two polygons share the same way
  // is kept once, and the rest are joined into loops (positive area: an outline; negative: a hole).
  function unionOutline(polys) {
    const P = polys.map(function (p) { return polyArea(p) < 0 ? p.slice().reverse() : p; }), E = 1e-7, kept = [];
    const keepPiece = function (mid, dir, i) {
      for (let j = 0; j < P.length; j++) {
        if (j === i) continue;
        const Q = P[j];
        let inside = true, on = 0;
        for (let f = 0; f < Q.length && inside; f++) {
          const c = Q[f], s = vsub(Q[(f + 1) % Q.length], c), sl = vlen(s), cr = vcross(s, vsub(mid, c)) / sl;
          if (cr < -1e-6) inside = false;
          else if (cr < 1e-6) { const t = vdot(vsub(mid, c), s) / (sl * sl); if (t > -1e-9 && t < 1 + 1e-9) on = vdot(dir, s) > 0 ? 1 : -1; }
        }
        if (inside && (!on || on < 0 || j < i)) return false;
      }
      return true;
    };
    P.forEach(function (Pi, i) {
      for (let e = 0; e < Pi.length; e++) {
        const a = Pi[e], r = vsub(Pi[(e + 1) % Pi.length], a), rr = vdot(r, r);
        if (rr < 1e-12) continue;
        const ts = [0, 1];
        P.forEach(function (Q, j) {
          if (j === i) return;
          for (let f = 0; f < Q.length; f++) {
            const c = Q[f], s = vsub(Q[(f + 1) % Q.length], c), ca = vsub(c, a), den = vcross(r, s);
            if (Math.abs(den) > 1e-9) {
              const t = vcross(ca, s) / den, u = vcross(ca, r) / den;
              if (t > E && t < 1 - E && u > -E && u < 1 + E) ts.push(t);
            } else if (Math.abs(vcross(ca, r)) / Math.sqrt(rr) < 1e-6) {
              [c, Q[(f + 1) % Q.length]].forEach(function (q) { const t = vdot(vsub(q, a), r) / rr; if (t > E && t < 1 - E) ts.push(t); });
            }
          }
        });
        ts.sort(function (x, y) { return x - y; });
        for (let k = 1; k < ts.length; k++) {
          if (ts[k] - ts[k - 1] < 1e-7) continue;
          const p0 = [a[0] + r[0] * ts[k - 1], a[1] + r[1] * ts[k - 1]], p1 = [a[0] + r[0] * ts[k], a[1] + r[1] * ts[k]];
          if (keepPiece([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], r, i)) kept.push({ a: p0, b: p1 });
        }
      }
    });
    const loops = [], used = kept.map(function () { return false; });
    for (let s = 0; s < kept.length; s++) {
      if (used[s]) continue;
      const loop = [];
      let cur = s;
      while (cur >= 0 && !used[cur]) {
        used[cur] = true; loop.push(kept[cur].a);
        const end = kept[cur].b;
        cur = kept.findIndex(function (q, qi) { return !used[qi] && vnear(q.a, end, 1e-4); });
      }
      const clean = cleanLine(loop.concat([loop[0]])).slice(0, -1);
      // cleanLine keeps the first point; drop it too when it sits on a straight run.
      if (clean.length > 3) {
        const u = vsub(clean[0], clean[clean.length - 1]), v = vsub(clean[1], clean[0]);
        if (Math.abs(vcross(u, v)) < 1e-6 * vlen(u) * vlen(v) && vdot(u, v) > 0) clean.shift();
      }
      if (clean.length >= 3) loops.push(clean);
    }
    return loops;
  }
  // Closes the thin slots where bands meet (two inward corners less than 2 * BAND.r apart, its sides running back the way
  // they came): the edge goes straight across the slot's mouth, as a closing by the corner radius would, so no notch is left.
  // Then fills the tiny stairs (a step whose tread and riser are both shorter than 2 * BAND.r, too short for its corners to
  // round): the inward corner moves out, so the two pairs of edges each run straight. keepOut(point): false where a moved
  // corner would come too near the selection.
  function fillSlots(loop, keepOut) {
    let p = loop.slice(), changed = true, guard = 0;
    const sgn = polyArea(p) > 0 ? 1 : -1; // inward corners turn against the loop
    while (changed && guard++ < 50 && p.length > 4) {
      changed = false;
      for (let i = 0; i < p.length && !changed; i++) {
        const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], d = p[(i + 3) % p.length];
        const e1 = vsub(b, a), e2 = vsub(c, b), e3 = vsub(d, c), l1 = vlen(e1), l2 = vlen(e2), l3 = vlen(e3);
        if (l2 >= 2 * BAND.r || l1 < 1e-6 || l3 < 1e-6 || vdot(e1, e3) / (l1 * l3) > -0.999) continue;
        if (sgn * vcross(e1, e2) >= 0 || sgn * vcross(e2, e3) >= 0) continue;
        const u1 = [e1[0] / l1, e1[1] / l1], m = Math.min(l1, l3), nb = [b[0] - u1[0] * m, b[1] - u1[1] * m], nc = [c[0] - u1[0] * m, c[1] - u1[1] * m];
        const repl = l1 > l3 + 1e-6 ? [nb] : l3 > l1 + 1e-6 ? [nc] : [];
        const at = (i + 1) % p.length, ids = [at, (i + 2) % p.length].sort(function (x, y) { return y - x; });
        ids.forEach(function (k) { p.splice(k, 1); });
        p.splice(Math.min(at, p.length), 0, ...repl);
        p = cleanLine(p.concat([p[0]])).slice(0, -1);
        changed = true;
      }
      for (let i = 0; i < p.length && !changed; i++) {
        const n = p.length, v0 = p[i], v1 = p[(i + 1) % n], v2 = p[(i + 2) % n], v3 = p[(i + 3) % n], v4 = p[(i + 4) % n];
        const E1 = vsub(v1, v0), E2 = vsub(v2, v1), E3 = vsub(v3, v2), E4 = vsub(v4, v3);
        const L1 = vlen(E1), L2 = vlen(E2), L3 = vlen(E3), L4 = vlen(E4);
        if (Math.min(L1, L2, L3, L4) < 1e-6 || L2 >= 2 * BAND.r || L3 >= 2 * BAND.r) continue;
        if (vdot(E1, E3) / (L1 * L3) < 0.999 || vdot(E2, E4) / (L2 * L4) < 0.999) continue; // a stair: E1 with E3, E2 with E4
        if (sgn * vcross(E2, E3) >= 0) continue; // its middle corner turns inward
        const nv = [v1[0] + E3[0], v1[1] + E3[1]];
        if (keepOut && !keepOut(nv)) continue;
        p[(i + 2) % n] = nv;
        p = cleanLine(p.concat([p[0]])).slice(0, -1);
        changed = true;
      }
    }
    return p;
  }
  // A loop with its corners rounded (radius BAND.r, less where an edge is too short): the SVG path, an outline of points
  // (arcs sampled, for tests) and the straight stretches between the corners.
  function roundLoop(loop) {
    const n = loop.length, cs = [];
    for (let i = 0; i < n; i++) {
      const p = loop[(i - 1 + n) % n], v = loop[i], q = loop[(i + 1) % n], u1 = unit(p, v), u2 = unit(v, q);
      const half = Math.acos(Math.max(-1, Math.min(1, vdot(u1, u2)))) / 2, tn = Math.tan(half);
      const t = Math.min(BAND.r * tn, vlen(vsub(v, p)) / 2, vlen(vsub(q, v)) / 2);
      cs.push({ v: v, a: [v[0] - u1[0] * t, v[1] - u1[1] * t], b: [v[0] + u2[0] * t, v[1] + u2[1] * t], rad: tn > 1e-9 ? t / tn : 0, sweep: vcross(u1, u2) > 0 ? 1 : 0 });
    }
    const f = function (p) { return (+p[0].toFixed(2)) + ' ' + (+p[1].toFixed(2)); };
    let d = 'M' + f(cs[0].b);
    const outline = [];
    for (let i = 1; i <= n; i++) {
      const c = cs[i % n], prev = cs[i - 1];
      d += ' L' + f(c.a) + ' A' + (+c.rad.toFixed(2)) + ' ' + (+c.rad.toFixed(2)) + ' 0 0 ' + c.sweep + ' ' + f(c.b);
      for (let s = 0; s <= 6; s++) { // the corner as a quadratic through its point (close to the arc)
        const t = s / 6, w = 1 - t;
        outline.push([w * w * c.a[0] + 2 * w * t * c.v[0] + t * t * c.b[0], w * w * c.a[1] + 2 * w * t * c.v[1] + t * t * c.b[1]]);
      }
    }
    return { d: d + ' Z', outline: outline };
  }
  // A selection's boundaries on a drawing: [{ ids, line, loops: [{ d, outline }] }], or null. The
  // shapes are cached (caps and raisedBounds both read them); each caller copies what it adds.
  const BANDS = {};
  function bandsFor(L, id) {
    const key = L.stage + ':' + L.kind + ':' + id;
    if (!(key in BANDS)) BANDS[key] = bandsBuild(L, id);
    return BANDS[key] && BANDS[key].map(function (g) { return Object.assign({}, g); });
  }
  function bandsBuild(L, id) {
    const groups = raisedChains(L, id);
    if (!groups) return null;
    return groups.map(function (g) {
      const polys = [];
      const kp = g.chains[0].keep, ring = SEL_RING[L.kind];
      const keepOut = function (q) {
        if (kp.circle) return vlen(vsub(q, kp.circle)) >= ring.r + 1.5;
        const nd = L.nodes[id], gg = ring.gap + 1.5;
        return q[0] <= nd.x - nd.hw - gg || q[0] >= nd.x + nd.hw + gg || q[1] <= nd.y - nd.hh - gg || q[1] >= nd.y + nd.hh + gg;
      };
      g.chains.forEach(function (c) {
        const t = trimStart(c.pts, c.keep, c.before);
        if (!t) return;
        // Only the pieces that start near the cut can reach back past it (a run far beyond may cross its line).
        bandPieces(t.pts).forEach(function (q) { const k = q.at < 2 * BAND.d ? clipCut(q, t.cut) : q; if (k) polys.push(k); });
      });
      const loops = unionOutline(polys).map(function (lp) { return roundLoop(fillSlots(lp, keepOut)); });
      return { ids: g.ids, line: g.line === undefined ? null : g.line, loops: loops };
    });
  }
  // Every raised boundary of a selection: [{ ids, line (the node's: which line), path, loops (outlines of points) }], or
  // null when the selection raises nothing (15.3: no tag; the details panel lists what is raised). Cached per drawing.
  const BOUNDS = {};
  function raisedBounds(stage, kind, id) {
    const key = stage + ':' + kind + ':' + id;
    if (key in BOUNDS) return BOUNDS[key];
    const L = layout(stage, kind), groups = BY_ID[id] && BY_ID[id].stage === stage ? bandsFor(L, id) : null;
    if (!groups) return (BOUNDS[key] = null);
    return (BOUNDS[key] = groups.map(function (g) {
      return { ids: g.ids, line: g.line, path: g.loops.map(function (lp) { return lp.d; }).join(' '), loops: g.loops.map(function (lp) { return lp.outline; }) };
    }));
  }
  // Where a boundary's dashes stop for a selection's labels: every row of text, GAP_PX of clear space round it as rendered
  // (names, levels, line names, small notes and CAPS +3), as boxes in map units.
  const GAP_PX = 5;
  function raisedGaps(stage, kind, sel) {
    const L = layout(stage, kind), g = GAP_PX / (L.scale || 1), r2 = function (v) { return Math.round(v * 100) / 100; };
    return [].concat.apply([], drawingOf(stage, kind, sel).labels.map(function (l) {
      const nd = L.nodes[l.id], bold = nd && (l.id === sel || BY_ID[l.id].kind === 'start');
      const rows = bold ? rowsOf(Object.assign({}, nd.label, { lines: nd.label.lines.map(function (n) { return Object.assign({}, n, { kind: n.kind === 'name' ? 'bold' : n.kind }); }) }), L.k) : l.rows || [l.ink || l.box];
      return rows.map(function (b) { return [r2(b[0] - g), r2(b[1] - g), r2(b[2] + g), r2(b[3] + g)]; });
    }));
  }
  // ---------- a PM's favorite abilities on a board (26.1) ----------
  // Round each one a square revision cloud, as drafters draw round what has to be looked at (three humps a side, their tops `ring`
  // from the middle), and the PM's face in a circle of radius `face` on the nearest clear spot, joined by a plain line. A spot is clear
  // of every name, level, line name, note, shape, cloud and other face, and of the CAPS label of every unlock, selected or not: so
  // nothing here ever moves with the selection. near: the closest a face comes; room: the air round it. A phone's map is tighter.
  const MARK = { wide: { face: 14, ring: 20, room: 4, near: 47 }, phone: { face: 12, ring: 17.2, room: 2, near: 36 } }, FAR = 190, LINE = 5, TURNS = 48, HUMPS = 3, SAG = 3.4;
  const MARKS = {};
  function cloudPath(x, y, r) {
    const b = r - SAG, c = 2 * b / HUMPS, R = ((c * c / 4 + SAG * SAG) / (2 * SAG)).toFixed(2), f = function (v) { return v.toFixed(2); };
    let d = 'M' + f(x - b) + ' ' + f(y - b);
    [[-1, -1, 1, 0], [1, -1, 0, 1], [1, 1, -1, 0], [-1, 1, 0, -1]].forEach(function (s) { for (let i = 1; i <= HUMPS; i++) d += ' A' + R + ' ' + R + ' 0 0 1 ' + f(x + s[0] * b + s[2] * c * i) + ' ' + f(y + s[1] * b + s[3] * c * i); });
    return d + ' Z';
  }
  const boxDist = function (x, y, b) { return Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])); };
  // ids: the unlocks to mark. { id: { cloud (a path), box (the cloud's), face: { x, y, r }, line: the points from the cloud to the face } }.
  function favoriteMarks(stage, kind, ids) {
    const key = stage + kind + ids.join();
    if (MARKS[key]) return MARKS[key];
    const L = layout(stage, kind), Z = MARK[kind], air = Z.face + Z.room, texts = [], shapes = [], lines = segmentsOf(L), drawn = [], out = {};
    Object.keys(L.nodes).forEach(function (id) { const n = L.nodes[id]; texts.push(n.label.box); if (BY_ID[id].kind === 'start') texts.push(shapeBox(n)); else shapes.push({ x: n.x, y: n.y, r: 17, id: id }); });
    L.names.concat(L.decor.texts).forEach(function (t) { texts.push(t.box); });
    BY_STAGE[stage].forEach(function (n) { const c = caps(stage, kind, n.id); if (c && c.label) texts.push(c.label.box); });
    L.splitters.forEach(function (sp) { shapes.push({ x: sp.x, y: sp.y, r: sp.r }); });
    ids.forEach(function (id) { shapes.push({ x: L.nodes[id].x, y: L.nodes[id].y, r: Z.ring * 1.25, id: id }); });
    const inside = function (x, y) { return x - air >= L.vb[0] && y - air >= L.vb[1] && x + air <= L.vb[0] + L.vb[2] && y + air <= L.vb[1] + L.vb[3]; };
    const faceFits = function (x, y) {
      return inside(x, y) && !texts.some(function (b) { return boxDist(x, y, b) < air; }) && !shapes.some(function (s) { return Math.hypot(x - s.x, y - s.y) < air + s.r; }) &&
        !drawn.some(function (l) { return segDist([x, y], l[0], l[1]) < air; });
    };
    // A stretch of the line to a face: how much it costs (it may cross the tree's own lines), or null where it can't go.
    const stretch = function (id, a, b, gap) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); let cost = l;
      for (let u = 0; u <= l; u += 2) {
        const q = [a[0] + (b[0] - a[0]) * u / l, a[1] + (b[1] - a[1]) * u / l];
        if (texts.some(function (t) { return boxDist(q[0], q[1], t) < gap; }) || shapes.some(function (s) { return s.id !== id && Math.hypot(q[0] - s.x, q[1] - s.y) < s.r + gap; }) ||
          drawn.some(function (d) { return segDist(q, d[0], d[1]) < 3; })) return null;
        if (lines.some(function (s) { return segDist(q, s.a, s.b) < 3; })) cost += 8;
      }
      return cost;
    };
    ids.forEach(function (id) {
      const o = L.nodes[id]; let best = null;
      const take = function (x, y, points, gap, least) {
        if ((best && least >= best.cost) || !faceFits(x, y)) return;
        let cost = lines.some(function (s) { return segDist([x, y], s.a, s.b) < air; }) ? 90 : 0;
        for (let i = 1; i < points.length; i++) { const c = stretch(id, points[i - 1], points[i], gap); if (c === null) return; cost += c; }
        if (vlen(vsub(points[points.length - 1], points[0])) < LINE) cost += 30; // so near that no line would show
        if (!best || cost < best.cost) best = { cost: cost, x: x, y: y, line: points };
      };
      const ways = Array.from({ length: TURNS }, function (_, i) { const a = i * 2 * Math.PI / TURNS, c = Math.cos(a), s = Math.sin(a), edge = (Z.ring - 1) / Math.max(Math.abs(c), Math.abs(s)); return { c: c, s: s, from: [o.x + edge * c, o.y + edge * s] }; });
      for (let d = Z.near; d <= FAR; d += 3) ways.forEach(function (w) { take(o.x + d * w.c, o.y + d * w.s, [w.from, [o.x + (d - Z.face) * w.c, o.y + (d - Z.face) * w.s]], 3, d - Z.ring * 1.5 - Z.face); });
      // No clear spot straight out: the line leaves at an angle, bends once and runs level to the face.
      if (!best) for (let e = Z.ring + 9; e <= 60; e += 2) ways.forEach(function (w) {
        [-1, 1].forEach(function (side) {
          if (w.c * side < 0) return;
          const bend = [o.x + e * w.c, o.y + e * w.s];
          for (let run = Z.face + 2; run <= 220; run += 3) take(bend[0] + side * run, bend[1], [w.from, bend, [bend[0] + side * (run - Z.face), bend[1]]], 1.5, e + run - Z.ring * 1.5 - Z.face);
        });
      });
      out[id] = { cloud: cloudPath(o.x, o.y, Z.ring), box: [o.x - Z.ring, o.y - Z.ring, o.x + Z.ring, o.y + Z.ring], face: best && { x: best.x, y: best.y, r: Z.face }, line: best && best.line };
      if (best) { shapes.push({ x: best.x, y: best.y, r: Z.face }); for (let i = 1; i < best.line.length; i++) drawn.push([best.line[i - 1], best.line[i]]); }
    });
    return (MARKS[key] = out);
  }

  // The drawing with the estimated label boxes (the browser test measures the real ones), drafting details included.
  // Splitters are shapes too. gap: the least gap between two labels, in map units. sel: a selected unlock whose CAPS +3
  // label and leader line join the drawing.
  function drawingOf(stage, kind, sel) {
    const L = layout(stage, kind);
    const d = { x0: L.x0, y0: L.y0, w: L.w, h: L.h, segs: segmentsOf(L).concat(L.decor.segs.map(function (s, i) { return Object.assign({ i: i }, s); })),
      shapes: shapesOf(L), labels: [], junctions: L.junctions.slice(),
      gap: kind === 'wide' ? LABEL_GAP_PX / L.scale : 1, // map units: LABEL_GAP_PX as rendered on desktop
      rings: ringsOf(L), ringClear: RING_CLEAR[kind] - 1,
      side: { name: SIDE_GAP[kind].name / L.scale, heading: SIDE_GAP[kind].heading / L.scale } }; // placement keeps 1 more, as its text widths are estimates
    Object.keys(L.nodes).forEach(function (id) {
      const nd = L.nodes[id];
      d.labels.push({ id: id, box: nd.label.box, ink: nd.label.ink, rows: rowsOf(nd.label, L.k) });
      d.junctions.push([nd.x, nd.y]);
    });
    L.names.forEach(function (nm) { d.labels.push({ id: 'line ' + PORTS[nm.line] + ' name', box: nm.box, ink: nm.ink, rows: [nm.ink || nm.box], heading: true }); });
    L.decor.texts.forEach(function (t) { d.labels.push({ id: t.id, box: t.box, ink: t.ink }); });
    const cp = sel ? caps(stage, kind, sel) : null;
    if (cp && cp.label) {
      d.labels.push({ id: 'caps', box: cp.label.box, ink: cp.label.ink });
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
  // An upgrade with a maxLevel (Window Buffer, Issues v2) never goes past it, whatever raises its cap.
  function cap(state, id) {
    const n = BY_ID[id], c = cfg(state);
    if (n.kind === 'tri') return 1;
    if (n.kind === 'start') return c.startLevels || 1;
    const base = c.baseCaps[n.kind === 'end' ? 'end' : n.shape];
    const raw = n.amp ? base + (owned(state, n.amp) ? c.capPerTriangle : 0) : base + (c.capPerStartLevel || 0) * Math.max(0, level(state, n.stage + '-start') - 1);
    return n.maxLevel ? Math.min(n.maxLevel, raw) : raw;
  }
  // What raises an unlock's cap: its triangle, or the start node (for the first upgrades on each line); [] otherwise.
  function raisedBy(id) { const n = BY_ID[id]; return n.kind === 'start' || n.kind === 'tri' || fixed(n) ? [] : [BY_ID[n.amp || n.stage + '-start']]; }
  function round(state, v) { const r = cfg(state).roundTo || 1; return Math.max(r, Math.round(v / r) * r); }
  function levelOneCost(state, n) { const c = cfg(state); return c.baseCost * Math.pow(c.posGrowth, n.pos); }
  // Levels bought in the whole tree (each level of an upgrade, end or the start node, and each triangle, counts once), as the
  // prices count them: an unlock with a fixedPrice (Next in Line, the abilities) stays out.
  function bought(state) {
    const lv = (state.tree && state.tree.levels) || {};
    return Object.keys(lv).reduce(function (t, k) { return t + (BY_ID[k] && BY_ID[k].fixedPrice ? 0 : lv[k]); }, 0);
  }
  // The price of the next level (or of the triangle): by kind and position along the line, raised by ownedGrowth for every
  // level already bought anywhere in the tree (so each purchase makes the next a little dearer). The start node:
  // startCost, x startGrowth per level; an end: endMult x the level-1 price at its position, x levelGrowth per level like
  // any upgrade. An unlock with a fixedPrice (Next in Line, the abilities) always costs that. null when there is nothing left to buy.
  // atLevel: the price of level atLevel + 1 instead.
  function cost(state, id, atLevel) {
    const lv = atLevel !== undefined ? atLevel : level(state, id);
    return lv >= cap(state, id) ? null : price(state, id, lv);
  }
  // The price of level lv + 1 under the state's price rules, cap or not. plain: without the ownedGrowth multiplier for
  // levels already bought (the Build 14 save migration refunds removed levels at this plain price).
  function price(state, id, lv, plain) {
    const n = BY_ID[id], c = cfg(state);
    if (n.effect.type === 'ability') return AN.value(state, n.effect.id, 'price');
    if (n.fixedPrice) return n.fixedPrice;
    const g = plain ? 1 : Math.pow(c.ownedGrowth || 1, bought(state));
    if (n.kind === 'start') return round(state, c.startCost * Math.pow(c.startGrowth || 1, lv) * g);
    if (n.kind === 'tri') return round(state, c.triangleMult * levelOneCost(state, n) * g);
    const mult = n.kind === 'end' ? c.endMult : 1;
    return round(state, mult * levelOneCost(state, n) * Math.pow(c.levelGrowth, lv) * g);
  }
  // An unlock already owned stays open whatever is before it: Steady Hand bought before it moved to line D (23.0) needs no
  // Check-In Radio, to use it or to raise it.
  function needsMet(state, id) { const n = BY_ID[id]; return !n.needs || owned(state, n.needs) || owned(state, id); }
  // 'owned' (a triangle bought, or anything else at its level cap), 'buyable' (its next level can be bought now, bank
  // permitting), 'locked' (needs the unlock before it).
  function status(state, id) {
    if (!needsMet(state, id)) return 'locked';
    return level(state, id) >= cap(state, id) ? 'owned' : 'buyable';
  }
  // Can this be bought now (ignoring the quarter-close window, which the engine checks)?
  function canBuy(state, id) {
    const n = BY_ID[id];
    if (!n) return { ok: false, reason: 'Unknown unlock.' };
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
  // for triangles and ends; an end's further levels add its `next` (per x (level - 1)).
  function value(state, stage, type, pick) {
    if (!state.tree) return 0;
    let sum = 0;
    const list = BY_STAGE[stage];
    for (let i = 0; i < list.length; i++) {
      const n = list[i], e = n.effect;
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
    return BY_STAGE[stage].find(function (n) { return n.effect.type === type && owned(state, n.id); }) || null;
  }
  // The level of the end with this effect type (the ten draft, token and perk ends, one each), 0 when not owned.
  const END_OF = {};
  NODES.forEach(function (n) { if (n.kind === 'end') END_OF[n.effect.type] = n.id; });
  function endLevel(state, type) { return state.tree && END_OF[type] ? level(state, END_OF[type]) : 0; }
  function any(state) { return !!state.tree && Object.keys(state.tree.levels).some(function (k) { return state.tree.levels[k] > 0; }); }

  // ---------- player-facing text ----------
  // Capacity Engineering and Design come before a Job's housings are known, so since Build 20 their upgrades go by its passings.
  // A year begun earlier (no jobRules in its config) keeps housings to its end. state: none reads as a new run.
  function bySize(state, stage) { return (stage === 'ce' || stage === 'design') && !(state && !state.config.jobRules); }
  const SIZES = { small: 'Small Jobs (' + CFG.jobRules.bigOver + ' passings or fewer)', big: 'Big Jobs (over ' + CFG.jobRules.bigOver + ' passings)' };
  // A level of Intake Calls in words: "1 Job every other week", "2 a week".
  function padRate(l) {
    if (l.weeks === 1) return l.jobs + (l.jobs === 1 ? ' Job' : ' Jobs') + ' a week';
    return l.jobs === 1 && l.weeks === 2 ? '1 Job every other week' : l.jobs + ' Jobs every ' + (l.weeks === 2 ? 'two' : l.weeks) + ' weeks';
  }
  const nextYearOnly = function (state) { return state && !state.config.jobRules ? ' Starts with the next year.' : ''; }; // a year on the old Job rules
  function effectText(n, state) {
    const S = STAGE_NAMES[n.stage], e = n.effect;
    switch (e.type) {
      case 'speed': return e.flat ? 'Opens the ' + S + ' upgrades. ' + S + ' works ' + e.flat + '% faster.' : S + ' works ' + e.per + '% faster per level.';
      case 'click': return 'Follow Ups on ' + S + ' Jobs are worth ' + e.per + '% more per level.';
      case 'slot': return '+1 permanent ' + S + ' slot.';
      case 'housings': return (bySize(state, n.stage) ? SIZES[e.max === 1 ? 'small' : 'big'] : e.max === 1 ? 'Single-housing Jobs' : 'Jobs with ' + e.min + '+ housings') + ' work ' + e.per + '% faster in ' + S + ' per level.';
      case 'aged': return 'Jobs that waited 1+ day in the ' + S + ' queue work ' + e.per + '% faster per level.';
      case 'closeout': return 'The last 20% of each ' + (n.stage === 'construction' ? 'housing\'s' : 'Job\'s') + ' ' + S + ' work goes ' + e.per + '% faster per level.';
      case 'issueWork': return 'Work added by ' + S + ' issues is ' + e.per + '% smaller per level.';
      case 'issueChance': return S + ' issues are ' + e.per + '% less likely per level.';
      case 'risky': return S + ' Risky win chance +' + e.per + '% per level (a Risky roll tops out at 80%).';
      case 'signOff': return (bySize(state, n.stage) ? SIZES.big : 'Jobs with 2+ housings') + ' that finish ' + S + ' pay ' + e.per + ' bonus passings per level, once per Job (paid when the Job clears).';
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
      case 'savedProgress': return 'A Job sent back from ' + S + ' keeps ' + e.per + '% of its ' + S + ' progress per level.';
      case 'keepAllProgress': return 'Jobs sent back from ' + S + ' keep all their ' + S + ' progress.';
      case 'templateCut': return e.template === 'cons-crew-no-show' ? '“Crew no-show” delays are ' + e.per + '% shorter per level.'
        : 'Slot losses from a missed maintenance window are ' + e.per + '% shorter per level.';
      case 'templateFree': return e.template === 'cons-crew-no-show' ? '“Crew no-show” never costs anything.' : '“Maintenance window missed” never costs a slot.';
      case 'hubBatch': return 'Same-hub Jobs in the ' + S + ' queue line up back to back. A Job that starts right after one from the same hub needs ' + e.pct + '% less ' + S + ' work.';
      case 'typical': return 'Each ' + S + ' Job after the first in a week needs ' + e.per + '% less work, up to ' + e.max + '%.';
      case 'standingPermit': return 'Every ' + (e.every === 3 ? '3rd' : e.every + 'th') + ' Job from the same hub needs ' + e.pct + '% less ' + S + ' work.';
      case 'mobilized': return 'When a housing finishes, the same Job\'s other housings build ' + e.pct + '% faster.';
      case 'cutover': return 'When 2+ Jobs clear on the same workday, each pays bonus passings worth ' + e.pct + '% of its passings.';
      case 'ability': return 'Ability: ' + e.ability + ' (every ' + AN.value(state, e.id, 'every') + ' weeks): ' + AN.words(state, e.id, e.text) + '.';
      case 'auto': return 'Turns on ' + AUTO_LINES[n.stage][2] + ', the ' + S + ' auto-clicker: ' + e.per + ' clicks a second per level at slow speed, faster at the faster speeds. It clicks the oldest active ' + S + ' Job, each click worth a full Follow Up.';
      case 'autoWeight': return S + ' auto-clicks are worth ' + e.per + '% more per level.';
      case 'autoSecond': return 'The ' + S + ' auto-clicker also clicks the second-oldest active Job.';
      case 'autoRate': return 'The ' + S + ' auto-clicker clicks ' + e.per + ' more times a second per level.';
      case 'autoAll': return 'The ' + S + ' auto-clicker clicks every active ' + S + ' Job.';
      case 'holdClick': return 'Press and hold on a working Job, in any milestone, to keep clicking it: ' + CFG.hold.perSecond.map(function (n, i, a) { return (i && i === a.length - 1 ? 'then ' : '') + n; }).join(', ') + ' times a second. A held click counts for half a click. It speeds up the Job but doesn\'t hit Special Jobs.';
      case 'holdNext': return 'When the Job you are holding leaves the milestone, your hold moves on to the next working Job there.';
      case 'intakePad': return 'While ' + S + ' has no Job, ' + CFG.intakePad.clicks + ' clicks bring in an extra one. ' + CFG.intakePad.levels.map(function (l, i) { return 'Level ' + (i + 1) + ': ' + padRate(l) + '.'; }).join(' ') + nextYearOnly(state);
      case 'intakeFill': return '“Bring in a Job” fills by itself in about ' + (CFG.intakePad.fillDays === 1 ? 'a workday' : CFG.intakePad.fillDays + ' workdays') + '. Your clicks still make it faster.' + nextYearOnly(state);
      case 'amp': return '';
      default: return e.text || '';
    }
  }
  // The full details text, as sentences: the effect, then what raises or grows: a triangle's level-cap raise, the start
  // node's and an end's further levels.
  function detailsText(n, state) {
    const parts = [], t = effectText(n, state);
    if (t) parts.push(t);
    if (n.kind === 'tri') parts.push('Raises the level cap of the ' + (n.span.length === 1 ? 'upgrade' : n.span.length + ' upgrades') + ' after it by 3' +
      n.span.filter(function (u) { return raiseOf(u, LABEL_CAPS, 3) < 3; }).map(function (u) { return ' (' + BY_ID[u].name + ' by ' + raiseOf(u, LABEL_CAPS, 3) + ', to its limit of ' + BY_ID[u].maxLevel + ')'; }).join('') + '.');
    if (n.more) parts.push(n.more);
    return parts;
  }

  return {
    favoriteMarks: favoriteMarks,
    STAGES: STAGES, STAGE_NAMES: STAGE_NAMES, BADGES: BADGES, SHEETS: SHEETS, PORTS: PORTS, LINE_COLORS: LINE_COLORS, LINE_DASH: LINE_DASH,
    TRUNK_COLOR: TRUNK_COLOR, PATTERN: PATTERN,
    nodes: function (stage) { return stage ? BY_STAGE[stage] : NODES; }, node: function (id) { return BY_ID[id] || null; },
    lineNames: function (stage) { return [0, 1, 2, 3].map(function (li) { return MAPS_LINE_NAME(stage, li); }); },
    feeds: function (stage) { return FEEDS[stage].slice(); }, raisedBy: raisedBy,
    create: create, level: level, owned: owned, cap: cap, cost: cost, price: price, status: status, canBuy: canBuy, buy: buy, count: count,
    needsMet: needsMet, bought: bought, levelText: levelText,
    value: value, ownedOf: ownedOf, any: any, bySize: bySize, effectText: effectText, detailsText: detailsText, endLevel: endLevel, END_OF: END_OF,
    ROUTES: ROUTES, layout: layout, caps: caps, raiseOf: raiseOf, capsText: capsText, raisedBounds: raisedBounds, raisedGaps: raisedGaps, BAND: BAND, SEL_RING: SEL_RING, FOCUS_RING: FOCUS_RING, INK: INK, SIDE_GAP: SIDE_GAP, sideGap: sideGap, ringGap: ringGap, splitter: splitter, segmentsOf: segmentsOf, shapesOf: shapesOf, checkDrawing: checkDrawing, drawingOf: drawingOf,
    textWidth: textWidth, wrapName: wrapName, routeOf: function (stage) { return ROUTES[stage].route; }, WIDE_AREA: WIDE_AREA, NAME_PX: NAME_PX, NODE: NODE
  };
});
