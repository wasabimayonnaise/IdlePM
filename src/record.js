// Idle PM - the permanent record (release 25.0; design/projects-and-pms.md, section 4). No DOM, no storage.
// One small row for every year that ended, passed or missed, never trimmed (the history keeps only its last 100 games). Every
// total is worked out from the rows; none is stored, so nothing can be counted twice.
// Stored under idlepm:record and in backups as { format: 'idlepm-record', version: 1, rows: [...], moments: [...] }.
//
// Row: { id (the year's run id), project (its first year's run id), year, length (0 = Endless), kept (true: kept going after it
//   was completed), pm (null until there are PMs), seed, build, ended (ISO), won, raw, goal, bonus, bankEnd, monthsMet,
//   clicks: { hand, held, robots }, escalations: { met, beaten }, golden: { met, full }, reworks: { caught, missed },
//   issues: { all, safe, covered, ability, won, lost } (won and lost: Risky rolls), jobs (cleared), sCards (taken), perks (equipped
//   at the end), boards: { lit, built } (milestones with every end reward, or every unlock, owned),
//   best: { built, day, risky, clean, bank, reach, robots } (stats.js, newFeats), spent, used: [ability ids] }
// A value nothing can prove is 'not tracked', never 0.
//
// Moments: what was reached during a year, written when it happens, so a year that is abandoned still counts for it:
//   { id, project, year, length, kept, pm, got: { kind: { value: ISO date } } }. A date never changes once written.
//   Kinds: built, day, risky, clean, bank (each full 10,000), reach, robots, golden, sCards, slots (1: every perk slot filled),
//   lit, boards, and used:<ability id>.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./stats.js'), require('./projects.js')) : factory(root.IdlePM.stats, root.IdlePM.projects);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.record = api; }
})(typeof self !== 'undefined' ? self : this, function (ST, PJ) {
  'use strict';

  const FORMAT = 'idlepm-record', VERSION = 1, NT = ST.NOT_TRACKED;
  const isObj = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
  const num = function (v) { return typeof v === 'number' && isFinite(v) ? v : NT; };
  const known = function (v) { return typeof v === 'number'; };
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
    const r = { id: e.id, project: e.project || e.id, year: e.year || 1, length: PJ.isLength(e.length) ? e.length : PJ.ENDLESS, pm: null, seed: e.seed, build: e.build, ended: e.finished || e.lastPlayed,
      won: raw >= goal, raw: raw, goal: goal, bonus: num(d.yearBonus), bankEnd: num(d.bank), monthsMet: num(d.monthsMet),
      clicks: { hand: c && known(num(c.mouse)) && known(num(c.keyboard)) ? c.mouse + c.keyboard : NT, held: c ? num(c.held) : NT, robots: c ? num(c.crew) : NT },
      escalations: { met: num(sp.escalations), beaten: num(sp.cleared) }, golden: { met: num(sp.golden), full: f ? num(f.golden) : NT }, reworks: { caught: num(sp.kept), missed: num(sp.missed) },
      issues: { all: num(i.count), safe: num(i.safe), covered: num(i.covered), ability: num(i.ability), won: num(i.riskyBetter), lost: num(i.riskyWorse) },
      jobs: num(st.jobs && st.jobs.completed), sCards: log ? log.filter(tookS).length : NT, perks: st.perks && Array.isArray(st.perks.loadout) ? st.perks.loadout.length : NT,
      boards: { lit: num(b.lit), built: num(b.built) }, best: best, spent: f ? num(f.spent) : NT, used: f && Array.isArray(f.used) ? f.used.slice() : NT };
    if (e.kept) r.kept = true;
    return r;
  }
  const BEST = ['built', 'day', 'risky', 'clean', 'bank', 'reach', 'robots'];
  const tookS = function (x) { return x.r === 'S' && (x.a === 'opening' || x.a === 'take' || x.a === 'replace'); };
  // Two copies of one finished year: the first stays. Only what it could not track is filled in, and only when the other copy
  // has the same result (the same year, from a fuller record).
  function fill(a, b) {
    if (a.year !== b.year || a.raw !== b.raw || a.goal !== b.goal || a.project !== b.project) return a;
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
  // The record with a year added. The same record when the year is in it already.
  function add(rec, r) { return !r || has(rec, r.id) ? rec : { rows: rec.rows.concat([r]), moments: rec.moments }; }

  // ---------- moments ----------
  // What this year has reached so far: { kind: value }. Only what this game can prove.
  const FLOOR = { built: 3, day: 3, risky: 2, clean: 1, bank: 10000, reach: 5, robots: 1, golden: 1, sCards: 1, slots: 1, lit: 1, boards: 1 };
  function reached(state, tree) {
    const st = state.stats || {}, f = isObj(st.feats) ? st.feats : null, out = {};
    const put = function (k, n) { if (n >= FLOOR[k]) out[k] = n; };
    if (f) {
      ['built', 'day', 'risky', 'clean', 'reach', 'robots', 'golden'].forEach(function (k) { put(k, f[k]); });
      put('bank', Math.floor(f.bank / 10000) * 10000);
      f.used.forEach(function (id) { out['used:' + id] = 1; });
    }
    if (Array.isArray(st.perks)) put('sCards', st.perks.filter(tookS).length);
    if (state.equipped.length >= state.config.maxPermanentPerks) out.slots = 1;
    if (state.tree && tree) {
      const own = function (n) { return tree.owned(state, n.id); }, boards = { lit: 0, boards: 0 };
      tree.STAGES.forEach(function (s) {
        const all = tree.nodes(s);
        if (all.filter(function (n) { return n.kind === 'end'; }).every(own)) boards.lit++;
        if (all.every(own)) boards.boards++;
      });
      put('lit', boards.lit); put('boards', boards.boards);
    }
    return out;
  }
  // The tree is the only thing that still changes after a year has closed (the tech tree at the Q4 close).
  const AFTER = ['lit', 'boards'];
  // The record with this year's new moments, dated now; the same record when there are none. run: save.js's run.
  function note(rec, run, year, got, iso) {
    if (run.custom) return rec;
    const over = has(rec, run.id), at = rec.moments.findIndex(function (m) { return m.id === run.id; }), was = at >= 0 ? rec.moments[at].got : {};
    const fresh = Object.keys(got).filter(function (k) { return (!over || AFTER.indexOf(k) >= 0) && !(was[k] && Object.keys(was[k]).some(function (n) { return Number(n) >= got[k]; })); });
    if (!fresh.length) return rec;
    const now = Object.assign({}, was);
    fresh.forEach(function (k) { const o = {}; o[got[k]] = iso; now[k] = Object.assign({}, was[k], o); });
    const m = { id: run.id, project: run.projectId || run.id, year: year, length: PJ.isLength(run.length) ? run.length : PJ.ENDLESS, pm: null, got: now };
    if (run.kept) m.kept = true;
    const list = rec.moments.slice();
    if (at >= 0) list[at] = m; else list.push(m);
    return { rows: rec.rows, moments: list };
  }
  function joinMoments(a, b) {
    const got = Object.assign({}, a.got);
    Object.keys(b.got).forEach(function (k) {
      const o = got[k] = Object.assign({}, got[k]);
      Object.keys(b.got[k]).forEach(function (n) { if (!o[n] || b.got[k][n] < o[n]) o[n] = b.got[k][n]; });
    });
    return Object.assign({}, a, { got: got });
  }

  // ---------- merging, and filling from the history ----------
  // Every year and moment of both, each year once; `rec` wins where both have a year. The same record when nothing is new.
  function merge(rec, other) {
    const join = function (list, more, both) {
      const at = new Map(), out = list.slice();
      let changed = false;
      out.forEach(function (x, i) { at.set(x.id, i); });
      more.forEach(function (x) {
        if (!at.has(x.id)) { at.set(x.id, out.length); out.push(x); changed = true; return; }
        const i = at.get(x.id), y = both(out[i], x);
        if (JSON.stringify(y) !== JSON.stringify(out[i])) { out[i] = y; changed = true; }
      });
      return changed ? out : list;
    };
    const rows = join(rec.rows, other.rows, fill), moments = join(rec.moments, other.moments, joinMoments);
    return rows === rec.rows && moments === rec.moments ? rec : { rows: rows, moments: moments };
  }
  // What the history proves: a row for each finished game; an S card taken in a game that was abandoned (its perk log says so,
  // without a date: the day it was last played).
  function fromHistory(entries) {
    const out = empty();
    entries.slice().sort(function (a, b) { return (a.finished || a.lastPlayed) < (b.finished || b.lastPlayed) ? -1 : 1; }).forEach(function (e) {
      const r = row(e);
      if (r) out.rows.push(r);
      const log = e.status === 'abandoned' && !e.custom && e.stats.perks && Array.isArray(e.stats.perks.log) ? e.stats.perks.log.filter(tookS).length : 0;
      if (log) { const got = { sCards: {} }; got.sCards[log] = e.lastPlayed; const m = { id: e.id, project: e.project || e.id, year: e.year || 1, length: PJ.isLength(e.length) ? e.length : PJ.ENDLESS, pm: null, got: got }; if (e.kept) m.kept = true; out.moments.push(m); }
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
    return head(r) && Number.isInteger(r.seed) && typeof r.build === 'string' && isDate(r.ended) && typeof r.won === 'boolean' && typeof r.raw === 'number' && typeof r.goal === 'number' && r.won === (r.raw >= r.goal) &&
      values(r, ['bonus', 'bankEnd', 'monthsMet', 'jobs', 'sCards', 'perks', 'spent']) && values(r.clicks, ['hand', 'held', 'robots']) && values(r.escalations, ['met', 'beaten']) && values(r.golden, ['met', 'full']) &&
      values(r.reworks, ['caught', 'missed']) && values(r.issues, ['all', 'safe', 'covered', 'ability', 'won', 'lost']) && values(r.boards, ['lit', 'built']) && values(r.best, BEST) && (r.used === NT || Array.isArray(r.used));
  }
  function validMoments(m) {
    return head(m) && isObj(m.got) && Object.keys(m.got).every(function (k) { return isObj(m.got[k]) && Object.keys(m.got[k]).every(function (n) { return Number(n) > 0 && isDate(m.got[k][n]); }); });
  }
  function section(rec) { return { format: FORMAT, version: VERSION, rows: rec.rows.slice(), moments: rec.moments.slice() }; }
  // From storage or a backup. Damaged rows are skipped and counted, never guessed at.
  function parse(s) {
    if (s === undefined || s === null) return { ok: true, present: false, record: empty(), skipped: 0 };
    const bad = function (why) { return { ok: false, present: true, record: empty(), skipped: 0, reason: why }; };
    if (!isObj(s) || s.format !== FORMAT || !Array.isArray(s.rows) || !Array.isArray(s.moments)) return bad('the permanent record is not in the expected format');
    if (!Number.isInteger(s.version) || s.version > VERSION) return bad('the permanent record was made by a newer version of Idle PM');
    let skipped = 0;
    const good = function (list, valid) { const seen = new Set(); return list.filter(function (x) { const ok = valid(x) && !seen.has(x.id); if (ok) seen.add(x.id); else skipped++; return ok; }); };
    const rec = { rows: good(s.rows, validRow), moments: good(s.moments, validMoments) };
    return { ok: !skipped, present: true, record: rec, skipped: skipped, reason: skipped ? skipped + (skipped === 1 ? ' entry' : ' entries') + ' of the permanent record ' + (skipped === 1 ? 'was' : 'were') + ' damaged and skipped' : null };
  }
  // Stored text. If any of it is damaged, the raw text goes to keepDamaged first, so it can still be exported.
  function load(text, keepDamaged, nowIso) {
    let p;
    if (!text) p = parse(null);
    else { let s, ok = true; try { s = JSON.parse(text); } catch (e) { ok = false; } p = ok && s !== null ? parse(s) : { ok: false, present: true, record: empty(), skipped: 0, reason: 'the stored record is not valid JSON' }; }
    if (p.present && !p.ok && keepDamaged) keepDamaged(JSON.stringify({ format: 'idlepm-record-damaged', savedAt: nowIso, reason: p.reason, raw: text }));
    return p;
  }

  // ---------- the best result for a length (on its card) ----------
  // 1, 3 and 5 years: 'Completed', else the furthest year reached (passing a year reaches the next). Endless: the most years
  // passed; a Project kept going counts all of its years there. A later year proves the ones before it.
  function best(rec, length) {
    let done = false, top = 0;
    rec.rows.forEach(function (r) {
      if (length) {
        if (r.length !== length) return;
        if (r.kept || (r.won && r.year >= length)) done = true;
        top = Math.max(top, Math.min(length, r.won ? r.year + 1 : r.year));
      } else if (!r.length || r.kept) top = Math.max(top, r.won ? r.year : r.year - 1);
    });
    return { done: done, years: top, text: done ? 'Completed' : !top ? 'Not yet' : length ? 'Year ' + top : PJ.years(top) };
  }

  return { FORMAT: FORMAT, VERSION: VERSION, NOT_TRACKED: NT, empty: empty, row: row, has: has, add: add, reached: reached, note: note, merge: merge, fromHistory: fromHistory,
    section: section, parse: parse, load: load, best: best };
});
