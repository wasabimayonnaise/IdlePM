// Idle PM - the 61 achievements (release 27.0; design/projects-and-pms.md, section 5). No DOM, no storage. Looks only: nothing in
// the game reads them.
//
// Three for each PM (ids <pm>:job, <pm>:trusted, <pm>:move) and 31 general ones. Each is worked out from the permanent record alone
// (record.js) and, once earned, written down in it for good: rec.ach. What the record can't prove is 'not tracked'.
//
// An entry: { id, tab ('pms', 'projects', 'board', 'build'), name, how, target, pm (whose it is), unlocks (the PM it unlocks; its goal is that
//   unlock's, in pms.js), count, of(facts), unit, note(facts) }
//   of: what the record has on it: a list of { n, at (ms), key }, or NT for a year that can't say.
//   count: 'most' (the highest n), 'sum' (all n together) or 'kinds' (how many different keys).
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./config.js'), require('./pms.js'), require('./abilities.js'), require('./record.js'))
    : factory(root.IdlePM.config, root.IdlePM.pms, root.IdlePM.abilities, root.IdlePM.record);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.achievements = api; }
})(typeof self !== 'undefined' ? self : this, function (C, PMS, AB, REC) {
  'use strict';

  // Every target. The seven that unlock a PM have theirs in pms.js (TARGETS), shared with the unlock.
  const TARGETS = {
    job: 5, trusted: 3, // Projects played; the length of the completed one
    dana: 9, theo: 300, jules: 120, hank: 600, priya: 3, rosalind: 8, vic: 4, mina: 8, gordon: 10000, peg: 3,
    endless: 10, over: 10, escapes: 3, // years; % over the goal; the length of the Project
    risky: 50, escalations: 25, reworks: 50, clicks: 25000,
    spent: 100000, robots: 5, reach: 20, abilities: AB.LIST.length, slots: C.maxPermanentPerks, unlocks: 20, pms: PMS.LIST.length
  };
  const T = TARGETS, NT = REC.NOT_TRACKED;
  const num = function (n) { return n.toLocaleString('en-US'); };
  const known = function (v) { return typeof v === 'number'; };
  const ms = function (iso) { return Date.parse(iso); };

  // ---------- what the record says, year by year and Project by Project ----------
  // years: [{ id, pm, row (once it ended), got (its moments) }]; projects: record.js projects, with pm, length and kept.
  function facts(rec) {
    const by = new Map();
    rec.rows.forEach(function (r) { by.set(r.id, { id: r.id, pm: r.pm, row: r, got: {} }); });
    rec.moments.forEach(function (m) { const y = by.get(m.id); if (y) y.got = m.got; else by.set(m.id, { id: m.id, pm: m.pm, row: null, got: m.got }); });
    return { rec: rec, years: Array.from(by.values()),
      // left: the years of it that have not ended (moments).
      projects: REC.projects(rec).map(function (p) { const r = p.rows[0]; return Object.assign(p, { left: rec.moments.filter(function (m) { return m.project === p.id && !REC.has(rec, m.id); }), pm: r.pm, length: r.length, from: Math.min.apply(null, p.rows.map(function (x) { return ms(x.ended); })) }); }) };
  }
  // One number of a year: the most its row and its moments say (an unfinished year has only moments). null: nothing to say.
  function value(y, kind, fromRow) {
    const a = y.row && fromRow ? fromRow(y.row) : undefined, g = kind && y.got[kind], m = g ? REC.high(g) : 0;
    if (m && !(known(a) && a > m)) return { n: m, at: ms(g[m]) };
    return known(a) ? { n: a, at: ms(y.row.ended) } : y.row ? NT : null;
  }
  const yearly = function (kind, fromRow, pm) { return function (f) { return f.years.filter(function (y) { return !pm || y.pm === pm; }).map(function (y) { return value(y, kind, fromRow); }); }; };
  const best = function (kind) { return function (r) { return r.best[kind]; }; };
  // The years that count as passed (record.js proves), with their own numbers: n(row) a number, or NT.
  function passed(f, pm, n) {
    const out = [];
    f.projects.forEach(function (p) { if (!pm || p.pm === pm) p.proof.forEach(function (x) { if (x.passed && x.row.won) { const v = n(x.row); out.push(v === NT ? NT : { n: v, at: x.at }); } }); });
    return out;
  }
  // The Projects completed: [{ n: 1, at, key: its length }]. length: only these; pm: only that PM's (null: with no PM).
  function completed(f, length, pm) {
    return f.projects.filter(function (p) { return p.length && (!length || p.length === length) && (pm === undefined || p.pm === pm); }).map(function (p) {
      const done = p.proof.filter(function (x) { return x.years >= p.length; }).map(function (x) { return x.at; });
      return done.length ? { n: 1, at: Math.min.apply(null, done), key: p.length } : null;
    });
  }
  const passedYears = function (filter) { return function (f) { return [].concat.apply([], f.projects.map(function (p) { return p.proof.filter(filter || Boolean).map(function (x) { return { n: x.years, at: x.at }; }); })); }; };
  const all = function (list, n) { return list.some(function (v) { return v === NT; }) ? NT : n; };
  const handAndHeld = function (r) { return known(r.clicks.hand) && known(r.clicks.held) ? r.clicks.hand + r.clicks.held : NT; };

  // ---------- every Escalation of a Project ----------
  // An Escalation belongs to the year it appeared in. Of the years of one Project: how many had each of theirs beaten ({ n, at }), NT
  // beside it when a year can't say. Every one of them needs the Project completed and at least one Escalation met.
  function escapes(p) {
    const years = [], out = [];
    let clean = 0, met = 0, at = 0, blind = false, carried = 0; // carried: how many came along from the year before (null: nobody knows)
    for (let y = 1; y <= T.escapes + 1; y++) years.push(p.rows.find(function (r) { return r.year === y; }));
    for (let y = 0; y < T.escapes; y++) {
      const r = years[y], e = r && r.escalations, next = years[y + 1], left = p.left.find(function (x) { return x.year === y + 2; });
      if (!r) { if (p.rows.some(function (x) { return x.year > y + 1; })) blind = true; carried = null; continue; }
      // Beaten in its own year: what a year before 27.0 counted holds only when nothing can have come along.
      const own = !known(e.beaten) ? NT : known(e.late) ? e.beaten - e.late : carried === 0 ? e.beaten : NT;
      const after = next && known(next.escalations.late) ? next.escalations.late : left && left.got.late ? REC.high(left.got.late) : next ? NT : 0;
      carried = own !== NT && own >= e.met ? 0 : null;
      met += known(e.met) ? e.met : 0;
      if (!r.won && !r.passed) continue; // a missed year ends the Project
      if (e.met === 0 || (known(e.met) && own !== NT && own >= e.met)) { clean++; at = Math.max(at, ms(r.ended)); }
      else if (known(e.met) && own !== NT && after !== NT && own + after >= e.met) { clean++; at = Math.max(at, next ? ms(next.ended) : ms(left.got.late[after])); }
      else if (!known(e.met) || own === NT || after === NT) blind = true;
    }
    const done = completed({ projects: [p] }, T.escapes)[0];
    if (clean >= T.escapes && !(done && met)) clean = T.escapes - 1;
    if (clean || !blind) out.push({ n: clean, at: done ? Math.max(at, done.at) : at });
    return blind ? out.concat(NT) : out;
  }

  // ---------- the PMs' Signature Moves ----------
  // move: what the year counted for that PM. Jules' streak is counted since 26.1: a 0 says nothing.
  const move = function (pm) { return yearly('move', function (r) { return r.move === undefined || (pm === 'jules' && !r.move) ? NT : r.move; }, pm); };
  const SIGNATURE = {
    dana: { how: 'Pass a year with at least ' + T.dana + ' months met.', target: T.dana, of: function (f) { return passed(f, 'dana', function (r) { return r.monthsMet; }); } },
    theo: { how: 'Pass a year with fewer than ' + T.theo + ' clicks by hand. Held clicks count too; the robots\' and Dot\'s don\'t.', target: 1,
      of: function (f) { return passed(f, 'theo', function (r) { const n = handAndHeld(r); return n === NT ? NT : n < T.theo ? 1 : 0; }); },
      note: function (f) { const l = passed(f, 'theo', handAndHeld).filter(function (x) { return x !== NT; }); return l.length ? 'Fewest in a passed year: ' + num(Math.min.apply(null, l.map(function (x) { return x.n; }))) : ''; } },
    jules: { how: 'Keep one click streak going for ' + T.jules / 60 + ' minutes.', target: T.jules, unit: ' seconds', of: move('jules') },
    hank: { how: 'Build ' + T.hank + ' housings in one year.', target: T.hank, of: move('hank') },
    priya: { how: 'Dodge ' + T.priya + ' issues with Forecast in one year.', target: T.priya, of: move('priya') },
    rosalind: { how: 'Pass a year with at least ' + T.rosalind + ' issues taken Safe, none taken Risky and none settled by an ability. Covered ones don\'t matter.', target: T.rosalind,
      of: function (f) { return passed(f, 'rosalind', function (r) { const i = r.issues; return all([i.safe, i.won, i.lost, i.ability], i.won || i.lost || i.ability ? 0 : i.safe); }); } },
    vic: { how: 'Win ' + T.vic + ' coin flips in a row.', target: T.vic, of: move('vic') },
    mina: { how: 'Clear ' + T.mina + ' Jobs on one workday. Jobs finished by an ability don\'t count.', target: T.mina, of: yearly('day', best('day'), 'mina') },
    gordon: { how: 'Earn ' + num(T.gordon) + ' interest in one year.', target: T.gordon, of: move('gordon') },
    // In the hand at the end of each (record.js keeps), the last one passed. Or what the next year says as it starts: kept for so many.
    peg: { how: 'Keep the same perk for ' + T.peg + ' years in a row and pass the third. Year 1 counts as the first.', target: T.peg, unit: ' years',
      of: function (f) { return passed(f, 'peg', function (r) { return known(r.keeps) ? r.keeps : NT; }).concat(move('peg')(f)); } }
  };

  // ---------- the list ----------
  const LIST = [], BY_ID = {};
  const add = function (tab, id, name, how, target, of, o) { const a = Object.assign({ id: id, tab: tab, name: name, how: how, target: target, of: of, count: 'most' }, o); LIST.push(a); BY_ID[id] = a; };
  PMS.LIST.forEach(function (p) {
    const s = SIGNATURE[p.id];
    add('pms', p.id + ':job', 'On the Job', 'Play ' + T.job + ' Projects as ' + p.first + '. One counts once its first year has ended.', T.job,
      function (f) { return f.projects.filter(function (x) { return x.pm === p.id; }).map(function (x) { return { n: 1, at: x.from }; }); }, { pm: p.id, count: 'sum' });
    add('pms', p.id + ':trusted', 'Trusted', 'Complete a ' + T.trusted + '-year Project as ' + p.first + '.', 1, function (f) { return completed(f, T.trusted, p.id); }, { pm: p.id });
    add('pms', p.id + ':move', 'Signature Move', s.how, s.target, s.of, { pm: p.id, unit: s.unit, note: s.note });
  });
  // One that unlocks a PM: the unlock's own goal and words.
  const opens = function (tab, id, name, pm, of) { const u = PMS.get(pm).unlock; add(tab, id, name, u.text, u.target, of, { unlocks: pm }); };

  add('projects', 'first-close', 'First Close', 'Pass your first year.', 1, passedYears());
  add('projects', 'signed-off', 'Signed Off', 'Complete a 1-year Project.', 1, function (f) { return completed(f, 1); });
  add('projects', 'three-peat', 'Three-Peat', 'Complete a 3-year Project.', 1, function (f) { return completed(f, 3); });
  add('projects', 'long-haul', 'Long Haul', 'Complete a 5-year Project.', 1, function (f) { return completed(f, 5); });
  add('projects', 'still-here', 'Still Here', 'Pass ' + T.endless + ' years in an Endless Project.', T.endless, passedYears(function (x) { return !x.row.length || x.row.kept; }));
  add('projects', 'every-kind', 'Every Kind', 'Complete a 1-year, a 3-year and a 5-year Project.', 3, function (f) { return completed(f); }, { count: 'kinds' });
  opens('projects', 'seen-it-all', 'Seen It All', 'peg', passedYears());
  add('projects', 'over-delivered', 'Over Delivered', 'Beat a year\'s goal by ' + T.over + '%.', T.over, function (f) { return passed(f, null, function (r) { return Math.floor(100 * r.raw / r.goal + 1e-9) - 100; }); }, { unit: '%' });
  add('projects', 'flying-solo', 'Flying Solo', 'Complete a 3-year Project with no PM.', 1, function (f) { return completed(f, 3, null); });
  add('projects', 'full-roster', 'Full Roster', 'Unlock all ten PMs.', T.pms, function (f) {
    return PMS.LIST.map(function (p) { const x = f.rec.pms && f.rec.pms[p.id]; return !p.unlock ? { n: 1, at: 0 } : x ? { n: 1, at: ms(x.at) } : null; });
  }, { count: 'sum' });

  opens('board', 'boots-on', 'Boots On', 'hank', yearly('built', best('built')));
  opens('board', 'clean-month', 'Clean Month', 'priya', yearly('clean', best('clean')));
  opens('board', 'by-the-book', 'By the Book', 'rosalind', function (f) { return f.rec.rows.filter(function (r) { return r.won; }).map(function (r) { return known(r.issues.safe) ? { n: r.issues.safe, at: ms(r.ended) } : NT; }); });
  opens('board', 'hot-streak', 'Hot Streak', 'vic', yearly('risky', function (r) { const b = r.best.risky, w = r.issues.lost === 0 ? r.issues.won : NT; return known(b) && known(w) ? Math.max(b, w) : known(b) ? b : w; })); // record.js most
  opens('board', 'big-night', 'Big Night', 'mina', yearly('day', best('day')));
  add('board', 'rubber-stamped', 'Rubber Stamped', 'Win ' + T.risky + ' Risky rolls in total.', T.risky, yearly('won', function (r) { return r.issues.won; }), { count: 'sum' });
  add('board', 'boss-level', 'Boss Level', 'Beat ' + T.escalations + ' Escalations in total.', T.escalations, yearly('beaten', function (r) { return r.escalations.beaten; }), { count: 'sum' });
  add('board', 'nothing-escapes', 'Nothing Escapes', 'Complete a ' + T.escapes + '-year Project and beat every Escalation in each of its years. An Escalation counts for the year it appeared in.', T.escapes,
    function (f) { return [].concat.apply([], f.projects.filter(function (p) { return p.length === T.escapes; }).map(escapes)); }, { unit: ' years' });
  add('board', 'pure-gold', 'Pure Gold', 'Take a Golden Job to its full multiplier.', 1, yearly('golden', function (r) { return r.golden.full; }));
  add('board', 'rest-in-peace', 'Rest in Peace', 'Catch ' + T.reworks + ' Reworks in total.', T.reworks, yearly('caught', function (r) { return r.reworks.caught; }), { count: 'sum' });
  add('board', 'persistent', 'Persistent', 'Make ' + num(T.clicks) + ' clicks by hand in total.', T.clicks, yearly('hand', function (r) { return r.clicks.hand; }), { count: 'sum' });

  opens('build', 'rainy-day-fund', 'Rainy Day Fund', 'gordon', yearly('bank', function (r) { const b = r.best.bank, e = r.bankEnd; return known(b) && known(e) ? Math.max(b, e) : known(b) ? b : e; }));
  add('build', 'big-spender', 'Big Spender', 'Spend ' + num(T.spent) + ' bonus passings in total.', T.spent, yearly('spent', function (r) { return r.spent; }), { count: 'sum' });
  add('build', 'first-robot', 'First Robot', 'Put a robot to work.', 1, yearly('robots', best('robots')));
  add('build', 'robot-parade', 'Robot Parade', 'Have all five robots working at once.', T.robots, yearly('robots', best('robots')));
  add('build', 'big-moment', 'Big Moment', 'Use one ability that reaches ' + T.reach + ' Jobs at once.', T.reach, yearly('reach', best('reach')));
  add('build', 'full-toolbox', 'Full Toolbox', 'Use all ' + T.abilities + ' abilities at least once.', T.abilities, function (f) {
    const out = [];
    f.years.forEach(function (y) {
      if (y.row && y.row.used === NT) out.push(NT); else if (y.row) y.row.used.forEach(function (id) { out.push({ n: 1, at: ms(y.row.ended), key: id }); });
      Object.keys(y.got).forEach(function (k) { if (k.indexOf('used:') === 0) out.push({ n: 1, at: ms(y.got[k][REC.high(y.got[k])]), key: k.slice(5) }); });
    });
    return out;
  }, { count: 'kinds' });
  add('build', 'full-hand', 'Full Hand', 'Fill every perk slot.', 1, yearly('slots', function (r) { return r.perks === NT ? NT : r.perks >= T.slots ? 1 : 0; }));
  add('build', 's-tier', 'S-Tier', 'Take an S card.', 1, yearly('sCards', function (r) { return r.sCards; }));
  // Since 27.0 a year says how many ends and unlocks it had; before, only a whole board's ends prove one.
  add('build', 'lit-up', 'Lit Up', 'Own one end reward, on any board.', 1, yearly('ends', function (r) { return known(r.boards.ends) ? r.boards.ends : r.boards.lit > 0 ? 1 : NT; }));
  add('build', 'branching-out', 'Branching Out', 'Own ' + T.unlocks + ' unlocks at once in one Project.', T.unlocks, yearly('unlocks', function (r) { return known(r.boards.owned) ? r.boards.owned : NT; }), { unit: ' unlocks' });
  const TABS = [['pms', 'PMs'], ['projects', 'Projects'], ['board', 'On the board'], ['build', 'Building up']];

  // ---------- how far one is ----------
  // { value, target, known (false: nothing in the record can say), more (some years can't), done, at (ms: when the record reached it) }
  function look(a, f) {
    const list = a.of(f).filter(Boolean), sure = list.filter(function (x) { return x !== NT && (x.n > 0 || a.count !== 'most'); }).sort(function (x, y) { return x.at - y.at; });
    const says = list.some(function (x) { return x !== NT; }), more = list.indexOf(NT) >= 0, seen = {};
    let v = 0, at = null;
    sure.forEach(function (x) {
      if (a.count === 'sum') v += x.n; else if (a.count === 'kinds') { if (!seen[x.key]) { seen[x.key] = true; v++; } } else v = Math.max(v, x.n);
      if (at === null && v >= a.target) at = x.at;
    });
    return { value: v, target: a.target, known: says || !more, more: more, done: v >= a.target, at: at };
  }
  // The same with its date once earned: { ..., earned: ISO or null, text: the progress in words ('' where there is no number) }.
  function progress(rec, id, f) {
    f = f || facts(rec);
    const a = BY_ID[id], x = look(a, f), own = rec.ach && rec.ach[id], u = a.unit || '', note = a.note ? a.note(f) : '';
    x.earned = own ? own.at : null;
    const older = x.more ? ' · some years not tracked' : '';
    x.text = own ? '' : !x.known ? 'Not tracked' : a.target > 1 ? num(Math.min(x.value, a.target)) + (u === '%' ? u : '') + ' of ' + num(a.target) + u + older : note ? note + older : '';
    return x;
  }

  // ---------- earning ----------
  // The record with every achievement it proves written down, with the day it was reached; the same record when there is no new one.
  // old: they come from an older record, a saved game or a backup, and wait for the one message that says them all.
  function earn(rec, iso, old) {
    const left = LIST.filter(function (a) { return !(rec.ach && rec.ach[a.id]); });
    if (!left.length) return rec;
    const f = facts(rec), ach = Object.assign({}, rec.ach);
    let fresh = false;
    left.forEach(function (a) {
      const x = look(a, f), pm = a.unlocks && rec.pms && rec.pms[a.unlocks]; // a PM that is unlocked stays so, and its achievement with it
      if (pm && (!x.at || ms(pm.at) < x.at)) { x.done = true; x.at = ms(pm.at); }
      if (!x.done) return;
      ach[a.id] = { at: x.at ? new Date(Math.min(x.at, ms(iso))).toISOString() : iso };
      if (old) ach[a.id].old = true;
      fresh = true;
    });
    return fresh ? REC.change(rec, { ach: ach }) : rec;
  }
  const idsWhere = function (rec, test) { return LIST.filter(function (a) { const x = rec.ach && rec.ach[a.id]; return !!x && test(x); }).map(function (a) { return a.id; }); };
  // Those waiting for the one message about an older record.
  const waiting = function (rec) { return idsWhere(rec, function (x) { return x.old && !x.told; }); };
  // Those to list at `where` (one week report or one year's result): never listed, or listed there.
  const news = function (rec, where) { return idsWhere(rec, function (x) { return !x.old && (!x.told || x.told === where); }); };
  const untold = function (rec) { return idsWhere(rec, function (x) { return !x.old && !x.told; }); };
  // These were said at `where`, and with them the PMs they unlock.
  function told(rec, ids, where) {
    const ach = Object.assign({}, rec.ach), pms = Object.assign({}, rec.pms);
    let fresh = false;
    ids.forEach(function (id) {
      const x = ach[id], pm = BY_ID[id].unlocks;
      if (x && !x.told) { ach[id] = { at: x.at, told: where }; fresh = true; }
      if (pm && pms[pm] && !pms[pm].told) { pms[pm] = { at: pms[pm].at, told: where }; fresh = true; }
    });
    return fresh ? REC.change(rec, { ach: ach, pms: pms }) : rec;
  }
  const earned = function (rec) { return idsWhere(rec, function () { return true; }); };

  // ---------- a PM's stars and records ----------
  const mine = function (pm) { return LIST.filter(function (a) { return a.pm === pm; }); };
  const stars = function (rec, pm) { return mine(pm).map(function (a) { return !!(rec.ach && rec.ach[a.id]); }); };
  // who: a PM's id, 'none' (no PM) or 'all'. From the years that ended. Each: { key, label, value, of, skipped (years that can't say) };
  // value NT when none can. An empty list: no year has ended yet.
  function records(rec, who) {
    const is = function (pm) { return who === 'all' || (who === 'none' ? !pm : pm === who); };
    const rows = rec.rows.filter(function (r) { return is(r.pm); }), projects = facts(rec).projects.filter(function (p) { return is(p.pm); }), out = [];
    if (!rows.length) return out;
    const put = function (key, label, value, of, skipped) { out.push({ key: key, label: label, value: value, of: of === undefined ? null : of, skipped: skipped || 0 }); };
    const total = function (get) { const l = rows.map(get), k = l.filter(known); return { n: k.length ? k.reduce(function (a, b) { return a + b; }, 0) : NT, skipped: l.length - k.length }; };
    const sum = function (key, label, get, of) { const a = total(get); put(key, label, a.n, of && total(of).n, a.skipped); };
    const top = function (l) { return Math.max.apply(null, [0].concat(l)); };
    put('completed', 'Projects completed', completed({ projects: projects }).filter(Boolean).length, projects.length);
    put('passed', 'Years passed', projects.reduce(function (n, p) { return n + p.proof.filter(function (x) { return x.passed; }).length; }, 0), rows.length);
    put('run', 'Best run', top(projects.map(function (p) { return top(p.proof.map(function (x) { return x.years; })); })));
    put('best', 'Best year, raw passings', top(rows.map(function (r) { return r.raw; })));
    sum('raw', 'Raw passings in all', function (r) { return r.raw; });
    sum('hand', 'Clicks by hand', function (r) { return r.clicks.hand; });
    sum('held', 'Clicks held', function (r) { return r.clicks.held; });
    sum('robots', 'Clicks by robots', function (r) { return r.clicks.robots; });
    sum('escalations', 'Escalations beaten', function (r) { return r.escalations.beaten; }, function (r) { return r.escalations.met; });
    sum('golden', 'Golden Jobs at full multiplier', function (r) { return r.golden.full; }, function (r) { return r.golden.met; });
    sum('reworks', 'Reworks caught', function (r) { return r.reworks.caught; }, function (r) { return all([r.reworks.caught, r.reworks.missed], r.reworks.caught + r.reworks.missed); });
    sum('safe', 'Issues taken Safe', function (r) { return r.issues.safe; });
    sum('won', 'Risky rolls won', function (r) { return r.issues.won; });
    sum('lost', 'Risky rolls lost', function (r) { return r.issues.lost; });
    return out;
  }
  const fullName = function (id) { const a = BY_ID[id]; return (a.pm ? PMS.get(a.pm).first + ': ' : '') + a.name; };

  return { TARGETS: TARGETS, TABS: TABS, LIST: LIST, get: function (id) { return BY_ID[id] || null; }, fullName: fullName, facts: facts, progress: progress, earn: earn, earned: earned,
    waiting: waiting, news: news, untold: untold, told: told, mine: mine, stars: stars, records: records };
});
