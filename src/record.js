// Idle PM - the permanent record (release 25.0; design/projects-and-pms.md, section 4). No DOM, no storage.
// One small row for every year that ended, passed or missed, never trimmed (the history keeps only its last 100 games). Every
// total is worked out from the rows; none is stored, so nothing can be counted twice.
// Stored under idlepm:record and in backups as { format: 'idlepm-record', version: 1, rows: [...], moments: [...] }.
//
// Row: { id (the year's run id), project (its first year's run id), year, length (0 = Endless), kept (true: kept going after it
//   was completed), pm (its id, or null: none, as in every year before 26.0), seed, build, ended (ISO), won, raw, goal, bonus, bankEnd, monthsMet,
//   clicks: { hand, held, robots }, escalations: { met, beaten }, golden: { met, full }, reworks: { caught, missed },
//   issues: { all, safe, covered, ability, won, lost } (won and lost: Risky rolls), jobs (cleared), sCards (taken), perks (equipped
//   at the end), boards: { lit, built } (milestones with every end reward, or every unlock, owned),
//   best: { built, day, risky, clean, bank, reach, robots } (stats.js, newFeats), spent, used: [ability ids],
//   move (26.1, only with a PM in pms.js MOVES): the year's count for that PM's Signature Move,
//   keeps (27.0, only with Peg): for how many years in a row, this one included, a perk in the hand at its end has been kept }
//   Since 27.0 escalations also has late (of those beaten, how many had appeared in the year before), and boards has ends and owned
//   (end rewards, and unlocks in all, owned). A row from before can't say: they are left out.
//   missed, passed (ISO, only when there is something to say): another play of the same year (an old backup) was missed, or
//   passed, and when. The row's own result and numbers never change; see `proves` for what a miss means.
// A value nothing can prove is 'not tracked', never 0.
//
// Moments: what was reached during a year, written when it happens, so a year that is abandoned still counts for it:
//   { id, project, year, length, kept, pm, got: { kind: { value: ISO date } } }: for each kind the best value reached and when,
//   replaced only by a higher one. No kind knows a target, so a target can change later.
//   Kinds: built, day, risky, clean, bank, reach, robots, golden, sCards, slots (1: every perk slot filled), lit, boards, and
//   used:<ability id> (1); move (26.1): as in a row; and, for the totals of a year that is never finished (27.0): won (Risky rolls),
//   beaten (Escalations), late (of those, the ones that had appeared in the year before), caught (Reworks), hand (clicks by hand),
//   spent (bonus passings); and ends and unlocks (27.0): the end rewards, and the unlocks in all, owned at once.
//
// PMs (26.0): pms: { <PM id>: { at: ISO date, told: where its unlock was mentioned } } for each PM whose target was reached (most,
// unlock). It stays for good, whatever is found out about the rows later. Left out while there is none.
// Achievements (27.0): ach: { <id>: { at, told, old } }, kept the same way (achievements.js works them out). old: it was found in an older
// record and not said yet; all of those are said together, in one message, and never in a report.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./stats.js'), require('./projects.js'), require('./pms.js')) : factory(root.IdlePM.stats, root.IdlePM.projects, root.IdlePM.pms);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.record = api; }
})(typeof self !== 'undefined' ? self : this, function (ST, PJ, PMS) {
  'use strict';

  const FORMAT = 'idlepm-record', VERSION = 1, NT = ST.NOT_TRACKED;
  const isObj = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
  const num = function (v) { return typeof v === 'number' && isFinite(v) ? v : NT; };
  const known = function (v) { return typeof v === 'number'; };
  // The record with some of its parts changed. What was written down for good is left out while it is empty.
  const GIVEN = ['pms', 'ach'];
  function change(rec, o) {
    const out = { rows: o.rows || rec.rows, moments: o.moments || rec.moments };
    GIVEN.forEach(function (k) { const v = o[k] || rec[k]; if (v && Object.keys(v).length) out[k] = v; });
    return out;
  }
  const empty = function () { return { rows: [], moments: [] }; };

  // ---------- rows ----------
  // From a finished game's history entry (history.js: the live year's, or one kept from before 25.0). Null when the year did not
  // end, used test options, or its result is unknown.
  function row(e) {
    const st = e && e.stats;
    if (!st || e.custom || e.status !== 'finished' || !isObj(st.delivery)) return null;
    const d = st.delivery, raw = num(d.yearRaw), goal = num(d.yearTarget);
    if (!known(raw) || !known(goal)) return null;
    const f = isObj(st.feats) ? st.feats : null, c = isObj(st.clicks) ? st.clicks : null, sp = isObj(st.special) ? st.special : {}, i = isObj(st.issues) ? st.issues : {};
    const log = st.perks && Array.isArray(st.perks.log) ? st.perks.log : null, b = isObj(st.boards) ? st.boards : {};
    const best = {};
    BEST.forEach(function (k) { best[k] = f ? num(f[k]) : NT; });
    const r = { id: e.id, project: e.project || e.id, year: e.year || 1, length: PJ.isLength(e.length) ? e.length : PJ.ENDLESS, pm: e.pm || null, seed: e.seed, build: e.build, ended: e.finished || e.lastPlayed,
      won: raw >= goal, raw: raw, goal: goal, bonus: num(d.yearBonus), bankEnd: num(d.bank), monthsMet: num(d.monthsMet),
      clicks: { hand: c && known(num(c.mouse)) && known(num(c.keyboard)) ? c.mouse + c.keyboard : NT, held: c ? num(c.held) : NT, robots: c ? num(c.crew) : NT },
      escalations: said({ met: num(sp.escalations), beaten: num(sp.cleared) }, { late: sp.late }), golden: { met: num(sp.golden), full: f ? num(f.golden) : NT }, reworks: { caught: num(sp.kept), missed: num(sp.missed) },
      issues: { all: num(i.count), safe: num(i.safe), covered: num(i.covered), ability: num(i.ability), won: num(i.riskyBetter), lost: num(i.riskyWorse) },
      jobs: num(st.jobs && st.jobs.completed), sCards: log ? log.filter(tookS).length : NT, perks: st.perks && Array.isArray(st.perks.loadout) ? st.perks.loadout.length : NT,
      boards: said({ lit: num(b.lit), built: num(b.built) }, { ends: b.ends, owned: b.owned }), best: best, spent: f ? num(f.spent) : NT, used: f && Array.isArray(f.used) ? f.used.slice() : NT };
    if (e.kept) r.kept = true;
    if (PMS.MOVES[r.pm]) r.move = f ? num(f.move || 0) : NT;
    if (r.pm === 'peg' && known(r.move) && log && known(r.perks)) {
      const kept = log.find(function (x) { return x.a === 'keep'; }), mine = st.perks.loadout.filter(function (c) { return !PMS.card(c.f); });
      r.keeps = kept && mine.some(function (c) { return c.f === kept.f; }) ? r.move + 1 : mine.length ? 1 : 0;
    }
    return r;
  }
  // `o` with those of `more` that a year could say (27.0: an older one can't).
  function said(o, more) { Object.keys(more).forEach(function (k) { if (known(num(more[k]))) o[k] = more[k]; }); return o; }
  const BEST = ['built', 'day', 'risky', 'clean', 'bank', 'reach', 'robots'];
  const tookS = function (x) { return x.r === 'S' && (x.a === 'opening' || x.a === 'take' || x.a === 'replace'); };
  // When a year was missed, and when it was passed, in any play of it the record knows of (Infinity: never).
  const at = function (iso) { return iso ? Date.parse(iso) : Infinity; };
  const missedAt = function (r) { return Math.min(r.won ? Infinity : at(r.ended), at(r.missed)); };
  const passedAt = function (r) { return Math.min(r.won ? at(r.ended) : Infinity, at(r.passed)); };
  // Two copies of one finished year: the first stays. Only what it could not track is filled in, and only when the other copy
  // has the same result (the same year, from a fuller record). When the other play was missed or passed (earlier), that is
  // added with its date, so both orders of joining know the same.
  function fill(a, b) {
    const m = missedAt(b), p = passedAt(b), more = {};
    if (m < missedAt(a)) more.missed = new Date(m).toISOString();
    if (p < passedAt(a)) more.passed = new Date(p).toISOString();
    const same = a.year === b.year && a.raw === b.raw && a.goal === b.goal && a.project === b.project, out = same ? filled(a, b) : a;
    return more.missed || more.passed ? Object.assign({}, out, more) : out;
  }
  function filled(a, b) {
    const mix = function (x, y) {
      if (x === NT) return y;
      if (!isObj(x) || !isObj(y)) return x;
      const o = {};
      Object.keys(x).forEach(function (k) { o[k] = k in y ? mix(x[k], y[k]) : x[k]; });
      return o;
    };
    return mix(a, b);
  }
  const has = function (rec, id) { return rec.rows.some(function (r) { return r.id === id; }); };
  // The record with a year added. A year that is in it already keeps its row (fill): the same record when that says nothing new.
  function add(rec, r) { return r ? merge(rec, { rows: [r], moments: [] }) : rec; }
  // Whether a year that ended with this result can still tell the record something (asked often, so without making a row).
  function wants(rec, id, won) { const r = rec.rows.find(function (x) { return x.id === id; }); return !r || (won ? passedAt(r) : missedAt(r)) === Infinity; }

  // ---------- moments ----------
  // What this year has reached so far: { kind: value }. Only what this game can prove, and never compared with a target.
  // rough: clicks by hand in steps of ROUGH, so a running week's checkpoints don't write the record again for every click.
  const ROUGH = 25;
  function reached(state, tree, rough) {
    const st = state.stats || {}, f = isObj(st.feats) ? st.feats : null, out = {};
    const put = function (k, n) { if (n > 0) out[k] = n; };
    if (f) {
      BEST.concat('golden').forEach(function (k) { put(k, f[k]); });
      put('move', f.move);
      f.used.forEach(function (id) { out['used:' + id] = 1; });
      put('spent', f.spent);
    }
    const hand = isObj(st.input) ? st.input.mouse + st.input.keyboard : 0, sp = state.special && state.special.count;
    put('hand', rough ? hand - hand % ROUGH : hand);
    put('won', (state.issueLog || []).filter(function (x) { return x.outcome.kind === 'risky' && x.outcome.success; }).length);
    if (sp) { put('beaten', sp.cleared); put('late', ST.lateEscalations(state)); put('caught', sp.kept); }
    if (Array.isArray(st.perks)) put('sCards', st.perks.filter(tookS).length);
    if (state.equipped.length >= state.config.maxPermanentPerks) out.slots = 1;
    if (state.tree && tree) {
      const own = function (n) { return tree.owned(state, n.id); }, boards = { lit: 0, boards: 0, ends: 0, unlocks: 0 };
      tree.STAGES.forEach(function (s) {
        const all = tree.nodes(s);
        if (all.filter(function (n) { return n.kind === 'end'; }).every(own)) boards.lit++;
        if (all.every(own)) boards.boards++;
        boards.ends += all.filter(function (n) { return n.kind === 'end' && own(n); }).length;
        boards.unlocks += all.filter(own).length;
      });
      Object.keys(boards).forEach(function (k) { put(k, boards[k]); });
    }
    return out;
  }
  // The tree is the only thing that still changes after a year has closed (the tech tree at the Q4 close).
  const AFTER = ['lit', 'boards', 'ends', 'unlocks'];
  const high = function (o) { return o ? Math.max.apply(null, Object.keys(o).map(Number)) : 0; }; // the value of a moment
  // The record with this year's new or beaten moments, dated now; the same record when there are none. run: save.js's run.
  function note(rec, run, year, got, iso) {
    if (run.custom) return rec;
    const over = has(rec, run.id), at = rec.moments.findIndex(function (m) { return m.id === run.id; }), was = at >= 0 ? rec.moments[at].got : {};
    const fresh = Object.keys(got).filter(function (k) { return (!over || AFTER.indexOf(k) >= 0) && got[k] > high(was[k]); });
    if (!fresh.length) return rec;
    const now = Object.assign({}, was);
    fresh.forEach(function (k) { const o = {}; o[got[k]] = iso; now[k] = o; });
    const m = { id: run.id, project: run.projectId || run.id, year: year, length: PJ.isLength(run.length) ? run.length : PJ.ENDLESS, pm: run.pm || null, got: now };
    if (run.kept) m.kept = true;
    const list = rec.moments.slice();
    if (at >= 0) list[at] = m; else list.push(m);
    return change(rec, { moments: list });
  }
  // The higher value of each kind, with its date; the earlier date when both are the same.
  function joinMoments(a, b) {
    const got = Object.assign({}, a.got);
    Object.keys(b.got).forEach(function (k) {
      const x = high(got[k]), y = high(b.got[k]);
      if (y > x || (y === x && at(b.got[k][y]) < at(got[k][x]))) got[k] = b.got[k];
    });
    return Object.assign({}, a, { got: got });
  }

  // ---------- merging, and filling from the history ----------
  // Every year and moment of both, each year once; `rec` wins where both have a year. The same record when nothing is new.
  function merge(rec, other) {
    const join = function (list, more, both) {
      const where = new Map(), out = list.slice();
      let changed = false;
      out.forEach(function (x, i) { where.set(x.id, i); });
      more.forEach(function (x) {
        if (!where.has(x.id)) { where.set(x.id, out.length); out.push(x); changed = true; return; }
        const i = where.get(x.id), y = both(out[i], x);
        if (JSON.stringify(y) !== JSON.stringify(out[i])) { out[i] = y; changed = true; }
      });
      return changed ? out : list;
    };
    const rows = join(rec.rows, other.rows, fill), moments = join(rec.moments, other.moments, joinMoments);
    const pms = joinGiven(rec.pms, other.pms), ach = joinGiven(rec.ach, other.ach);
    return rows === rec.rows && moments === rec.moments && pms === rec.pms && ach === rec.ach ? rec : change(rec, { rows: rows, moments: moments, pms: pms, ach: ach });
  }
  // An unlock or an achievement keeps its earliest date, and once it was mentioned anywhere it is not mentioned again.
  function joinGiven(a, b) {
    const out = Object.assign({}, a);
    let changed = false;
    Object.keys(b || {}).forEach(function (id) {
      const x = out[id], y = b[id], z = !x ? y : { at: at(y.at) < at(x.at) ? y.at : x.at };
      if (x && (x.told || y.told)) z.told = x.told || y.told;
      else if (x && x.old && y.old) z.old = true;
      if (!x || z.at !== x.at || z.told !== x.told || z.old !== x.old) { out[id] = z; changed = true; }
    });
    return changed ? out : a;
  }
  // What the history proves: a row for each finished game; an S card taken in a game that was abandoned (its perk log says so,
  // without a date: the day it was last played).
  function fromHistory(entries) {
    const out = empty();
    entries.slice().sort(function (a, b) { return (a.finished || a.lastPlayed) < (b.finished || b.lastPlayed) ? -1 : 1; }).forEach(function (e) {
      const r = row(e);
      if (r) out.rows.push(r);
      const log = e.status === 'abandoned' && !e.custom && e.stats.perks && Array.isArray(e.stats.perks.log) ? e.stats.perks.log.filter(tookS).length : 0;
      if (log) { const got = { sCards: {} }; got.sCards[log] = e.lastPlayed; const m = { id: e.id, project: e.project || e.id, year: e.year || 1, length: PJ.isLength(e.length) ? e.length : PJ.ENDLESS, pm: e.pm || null, got: got }; if (e.kept) m.kept = true; out.moments.push(m); }
    });
    return out;
  }

  // ---------- storage form ----------
  const isDate = function (v) { return typeof v === 'string' && !isNaN(Date.parse(v)); };
  const isId = function (v) { return typeof v === 'string' && !!v; };
  const value = function (v) { return v === NT || (typeof v === 'number' && isFinite(v)); };
  const values = function (o, keys) { return isObj(o) && keys.every(function (k) { return value(o[k]); }); };
  const head = function (r) { return isObj(r) && isId(r.id) && isId(r.project) && Number.isInteger(r.year) && r.year >= 1 && PJ.isLength(r.length) && (r.pm === null || typeof r.pm === 'string') && (r.kept === undefined || r.kept === true); };
  function validRow(r) {
    return head(r) && [r.missed, r.passed].every(function (d) { return d === undefined || isDate(d); }) && Number.isInteger(r.seed) && typeof r.build === 'string' && isDate(r.ended) && typeof r.won === 'boolean' && typeof r.raw === 'number' && typeof r.goal === 'number' && r.won === (r.raw >= r.goal) &&
      values(r, ['bonus', 'bankEnd', 'monthsMet', 'jobs', 'sCards', 'perks', 'spent']) && values(r.clicks, ['hand', 'held', 'robots']) && values(r.escalations, ['met', 'beaten']) && values(r.golden, ['met', 'full']) &&
      values(r.reworks, ['caught', 'missed']) && values(r.issues, ['all', 'safe', 'covered', 'ability', 'won', 'lost']) && values(r.boards, ['lit', 'built']) && values(r.best, BEST) && (r.used === NT || Array.isArray(r.used)) && [r.move, r.keeps, r.escalations.late, r.boards.ends, r.boards.owned].every(function (v) { return v === undefined || value(v); });
  }
  function validMoments(m) {
    return head(m) && isObj(m.got) && Object.keys(m.got).every(function (k) { return isObj(m.got[k]) && Object.keys(m.got[k]).length > 0 && Object.keys(m.got[k]).every(function (n) { return Number(n) > 0 && isDate(m.got[k][n]); }); });
  }
  // Only the highest value of each kind (the first drafts of 25.0 kept every step on the way).
  function highest(m) {
    const got = {};
    Object.keys(m.got).forEach(function (k) { const n = high(m.got[k]), key = Object.keys(m.got[k]).find(function (x) { return Number(x) === n; }); got[k] = {}; got[k][key] = m.got[k][key]; });
    return Object.assign({}, m, { got: got });
  }
  function section(rec) { return Object.assign({ format: FORMAT, version: VERSION }, change(rec, { rows: rec.rows.slice(), moments: rec.moments.slice() })); }
  const given = function (x) { return isObj(x) && isDate(x.at) && (x.told === undefined || typeof x.told === 'string') && (x.old === undefined || x.old === true); };
  const VALID = { pms: function (id, x) { return !!PMS.get(id) && given(x); }, ach: function (id, x) { return isId(id) && given(x); } }; // an achievement this version doesn't know is kept
  // From storage or a backup. Damaged rows are skipped and counted, never guessed at.
  function parse(s) {
    if (s === undefined || s === null) return { ok: true, present: false, record: empty(), skipped: 0 };
    const bad = function (why) { return { ok: false, present: true, record: empty(), skipped: 0, reason: why }; };
    if (!isObj(s) || s.format !== FORMAT || !Array.isArray(s.rows) || !Array.isArray(s.moments)) return bad('the permanent record is not in the expected format');
    if (!Number.isInteger(s.version) || s.version > VERSION) return bad('the permanent record was made by a newer version of Idle PM');
    let skipped = 0;
    const good = function (list, valid) { const seen = new Set(); return list.filter(function (x) { const ok = valid(x) && !seen.has(x.id); if (ok) seen.add(x.id); else skipped++; return ok; }); };
    const rec = { rows: good(s.rows, validRow), moments: good(s.moments, validMoments).map(highest) }, extra = {};
    GIVEN.forEach(function (k) {
      if (s[k] === undefined) return;
      if (!isObj(s[k])) { skipped++; return; }
      extra[k] = {};
      Object.keys(s[k]).forEach(function (id) { if (VALID[k](id, s[k][id])) extra[k][id] = s[k][id]; else skipped++; });
    });
    return { ok: !skipped, present: true, record: change(rec, extra), skipped: skipped, reason: skipped ? skipped + (skipped === 1 ? ' entry' : ' entries') + ' of the permanent record ' + (skipped === 1 ? 'was' : 'were') + ' damaged and skipped' : null };
  }
  // Stored text. If any of it is damaged, the raw text goes to keepDamaged first, so it can still be exported.
  function load(text, keepDamaged, nowIso) {
    let p;
    if (!text) p = parse(null);
    else { let s, ok = true; try { s = JSON.parse(text); } catch (e) { ok = false; } p = ok && s !== null ? parse(s) : { ok: false, present: true, record: empty(), skipped: 0, reason: 'the stored record is not valid JSON' }; }
    if (p.present && !p.ok && keepDamaged) keepDamaged(JSON.stringify({ format: 'idlepm-record-damaged', savedAt: nowIso, reason: p.reason, raw: text }));
    return p;
  }

  // ---------- what a Project has proved, and the best result for a length (on its card) ----------
  // A missed year ends its Project. Whatever is played in it after that (from an older backup) stays in the record but proves
  // nothing here: no completion, no best result. What was passed before the miss stays, so a completed Project stays completed.
  // It goes by when things happened, not by the order in which records and backups were joined.
  // -> [{ row, years, at, passed }] for the rows that prove something: the years in a row passed by then (a later year proves the
  // ones before it), when (ms), and whether it was this year's being passed that proved it.
  function proves(rows) {
    const misses = rows.filter(function (r) { return missedAt(r) < Infinity; });
    // The first year that was missed before it was ever passed: neither it nor any later year can count.
    const wall = Math.min.apply(null, [Infinity].concat(misses.filter(function (r) { return missedAt(r) <= passedAt(r); }).map(function (r) { return r.year; })));
    const free = function (t, year) { return !misses.some(function (m) { return missedAt(m) < t || (missedAt(m) === t && m.year < year); }); };
    const out = [];
    rows.forEach(function (r) {
      const p = passedAt(r), m = missedAt(r);
      if (p < Infinity && r.year < wall && free(p, r.year)) out.push({ row: r, years: r.year, at: p, passed: true });
      else if (m < Infinity && r.year <= wall && free(m, r.year)) out.push({ row: r, years: r.year - 1, at: m, passed: false });
    });
    return out;
  }
  // The same for every Project of the record: [{ id, rows, proof }].
  function projects(rec) {
    const by = new Map();
    rec.rows.forEach(function (r) { if (by.has(r.project)) by.get(r.project).push(r); else by.set(r.project, [r]); });
    return Array.from(by, function (x) { return { id: x[0], rows: x[1], proof: proves(x[1]) }; });
  }
  const mostYears = function (list) { return list.reduce(function (n, x) { return Math.max(n, x.years); }, 0); };
  // Whether passing this year of a Project does not count, because the Project had already ended with a missed year.
  function spoiled(rec, project, year) {
    const rows = rec.rows.filter(function (r) { return r.project === project; });
    return rows.some(function (r) { return missedAt(r) < Infinity; }) && mostYears(proves(rows)) < year;
  }
  // `pm`: who ran the best Project (null: no PM), the latest one when several are as good; undefined without a result.
  // 1, 3 and 5 years: 'Completed', else the most years passed in one Project ('1 of 3'). Endless: the most years passed; a
  // Project kept going counts all of its years there.
  function best(rec, length) {
    const by = new Map();
    rec.rows.forEach(function (r) { if (length ? r.length === length : !r.length || r.kept) by.set(r.project, null); });
    rec.rows.forEach(function (r) { if (by.has(r.project)) by.set(r.project, (by.get(r.project) || []).concat([r])); });
    let top = 0, last = null;
    by.forEach(function (rows) {
      const n = mostYears(proves(rows).filter(function (x) { return length || !x.row.length || x.row.kept; })), end = rows.reduce(function (a, r) { return at(r.ended) > at(a.ended) ? r : a; });
      if (n > top || (n && n === top && at(end.ended) > at(last.ended))) last = end;
      top = Math.max(top, n);
    });
    const done = !!length && top >= length;
    return { done: done, years: length ? Math.min(top, length) : top, text: done ? 'Completed' : !top ? 'Not yet' : length ? top + ' of ' + length : PJ.years(top), pm: last ? last.pm : undefined };
  }

  // ---------- unlocking the PMs (26.0) ----------
  // The most of one kind (a moment's, 'safe': issues taken Safe in a won year, or 'years' passed in one Project) this record proves.
  function most(rec, kind) {
    const list = [0];
    const put = function (v) { if (known(v)) list.push(v); };
    if (kind === 'years') projects(rec).forEach(function (p) { put(mostYears(p.proof)); });
    else if (kind === 'safe') rec.rows.forEach(function (r) { if (r.won) put(r.issues.safe); });
    else {
      rec.moments.forEach(function (m) { if (m.got[kind]) put(high(m.got[kind])); });
      rec.rows.forEach(function (r) {
        put(r.best[kind]);
        // What an older year proves without having counted it: what its bank held at the end, and Risky rolls that were all won.
        if (kind === 'bank') put(r.bankEnd);
        if (kind === 'risky' && r.issues.lost === 0) put(r.issues.won);
      });
    }
    return Math.max.apply(null, list);
  }
  // How far a PM's unlock is: { open, best, target }. The three that are open from the start have no target.
  function unlock(rec, id) {
    const u = PMS.get(id).unlock;
    if (!u) return { open: true, best: 0, target: 0 };
    const n = most(rec, u.kind);
    return { open: n >= u.target || !!(rec.pms && rec.pms[id]), best: n, target: u.target };
  }
  // The record with every PM whose target is reached written down for good; the same record when there is no new one.
  function unlocks(rec, iso) {
    const pms = Object.assign({}, rec.pms);
    let fresh = false;
    PMS.LIST.forEach(function (p) { if (p.unlock && !pms[p.id] && unlock(rec, p.id).open) { pms[p.id] = { at: iso }; fresh = true; } });
    return fresh ? change(rec, { pms: pms }) : rec;
  }
  // The unlocks to mention at `where` (one week report or one year's result): those never mentioned, and those mentioned there.
  function news(rec, where) { return PMS.LIST.filter(function (p) { const x = rec.pms && rec.pms[p.id]; return !!x && (!x.told || x.told === where); }).map(function (p) { return p.id; }); }
  function told(rec, where) {
    const ids = news(rec, where).filter(function (id) { return !rec.pms[id].told; }), pms = Object.assign({}, rec.pms);
    if (!ids.length) return rec;
    ids.forEach(function (id) { pms[id] = { at: pms[id].at, told: where }; });
    return change(rec, { pms: pms });
  }

  return { FORMAT: FORMAT, VERSION: VERSION, NOT_TRACKED: NT, empty: empty, row: row, has: has, add: add, wants: wants, reached: reached, note: note, merge: merge, fromHistory: fromHistory,
    change: change, projects: projects, high: high, section: section, parse: parse, load: load, spoiled: spoiled, best: best, most: most, unlock: unlock, unlocks: unlocks, news: news, told: told };
});
