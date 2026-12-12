#!/usr/bin/env node
// Cards simulation report (17.0 step 8). Report only: it never changes the game or any project file except --out.
//
// Plays the autoplay players (tests/autoplay.js PRESETS) over many seeds and writes a Markdown report: for every card how
// often it is offered a year, how often it is taken when offered, and how often it acts while held; repeats from the
// previous draft; pass rates, raw and bonus per year; each effect kind's share of the picks; and, with --compare, the
// same numbers (without "acts") for another build, such as the last release before a card change.
//
//   node tests/sim-cards.js --out=ArtBoards/cards-sim.md                 # this checkout: 3 players x 24 seeds, 2 years
//   node tests/sim-cards.js --compare=2d51ec6 --out=ArtBoards/cards-sim.md   # also 16.3 (any git ref), for comparison
//   node tests/sim-cards.js --seeds=1-2 --players=good --years=1 --no-replay  # a quick look (report to stdout)
//
// Options: --seeds=A-B (default 1-24), --players=a,b (default good,mixed-plus,passive), --years=N (default 2; a lost
// year ends a run, as in the game), --no-replay (skip the "acts" replays, about 5x faster), --jobs=N (parallel runs,
// default the number of CPUs), --compare=<git ref> (played from a `git archive` copy in the system temp folder,
// deleted afterwards), --out=<file> (default: print the report).
// Time: the full default run with replays takes about 10 minutes on 8 cores.
//
// "Acts": each week a card is in effect (a perk, a running week card, a Ready card waiting) the week is played again from
// its start without that card (autoplay playOneWeek). If anything differs at the week's end (the settlement, any Job,
// the bank, tokens, Ready cards, next week's issue plan, stacks, timed slots), the card acted that week. Each run also
// replays every week with nothing removed; the report says how many of those differed (it must be 0, or the replay no
// longer plays a week the way playWeeks does).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');

const ARGS = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) ARGS[m[1]] = m[2] === undefined ? true : m[2]; });
const HERE = path.resolve(__dirname, '..');

// ---------- one run (a child process): node tests/sim-cards.js --one=<root>|<player>|<seed>|<replay 0/1>|<years> ----------
function oneRun(spec) {
  const [ROOT, strategy, seedArg, replayArg, yearsArg] = spec.split('|');
  const E = require(path.join(ROOT, 'src/engine.js')), C = require(path.join(ROOT, 'src/config.js')), AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const seed = +seedArg, replay = replayArg === '1', pol = AP.PRESETS[strategy];
  const out = { strategy, seed, years: [], drafts: [], takes: [], held: {}, heldWeeks: {}, acts: {}, replayWeeks: 0, emptyDiffer: 0, queued: {}, weekStarts: 0 };
  let seen = new Set(), rerollNext = false;
  const yearOf = (s) => s.year || 1;
  const recordOffers = (s, kind) => {
    const arr = kind === 'opening' ? s.opening.offered : s.draft.offered;
    if (seen.has(arr)) return;
    seen.add(arr);
    out.drafts.push({ year: yearOf(s), week: s.week, kind: kind === 'opening' ? 'opening' : (rerollNext ? 'reroll' : 'draft'), ids: arr.map((c) => c.familyId) });
    rerollNext = false;
  };
  // The engine as the autoplay sees it, recording every deal (offers by array identity) and every pick.
  const W = Object.assign({}, E);
  W.pickOpening = function (s, i) { recordOffers(s, 'opening'); out.takes.push({ year: yearOf(s), id: s.opening.offered[i].familyId, kind: 'opening' }); return E.pickOpening.apply(E, arguments); };
  W.pickCard = function (s, i) { recordOffers(s, 'draft'); const id = s.draft.offered[i] && s.draft.offered[i].familyId; const r = E.pickCard.apply(E, arguments); if (r && r.ok) out.takes.push({ year: yearOf(s), id: id, kind: 'draft' }); return r; };
  W.skipDraft = function (s) { recordOffers(s, 'draft'); return E.skipDraft.apply(E, arguments); };
  W.upgradePerk = function (s) { recordOffers(s, 'draft'); return E.upgradePerk.apply(E, arguments); };
  W.rerollDraft = function (s) { recordOffers(s, 'draft'); const r = E.rerollDraft.apply(E, arguments); if (r && r.ok) { rerollNext = true; recordOffers(s, 'draft'); } return r; };
  const round = (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  // A week's result. The removed card is left out of the Ready list; Jobs without their notes (which name the cards).
  const sig = (s, removed) => {
    const st = s.settlements[s.settlements.length - 1];
    return JSON.stringify({ st: st && { r: st.rawPassings, b: st.bonusPassings, l: st.lines.map((l) => [l.jobId, l.raw, l.bonus]), w: st.weeklyBonuses.map((x) => x.amount) },
      j: s.jobs.map((j) => Object.assign({}, j, { notes: undefined })), bank: s.bonusBank, tok: s.tokens, rd: (s.readyCards || []).map((c) => c.familyId).filter((id) => id !== removed),
      plan: s.nextIssuePlan, skips: s.issueSkips, stacks: s.cardStacks, temp: s.tempMods, wait: s.cardWait || null }, round);
  };
  const ids = (list) => (list || []).map((c) => c.familyId);
  let snap = null, tSnap = 0;
  const opts = { seed: seed, strategy: strategy, years: +yearsArg || 2 };
  opts.beforeWeek = function (s, ctx) {
    out.weekStarts++;
    if (E.queueOrder) s.config.stages.forEach((g) => { if (E.queueOrder(s, g.id).some((j) => j.cur && !j.cur.active)) out.queued[g.id] = (out.queued[g.id] || 0) + 1; });
    if (replay) { snap = structuredClone(s); tSnap = ctx.t; }
  };
  const replayWeek = (id) => {
    const s2 = structuredClone(snap);
    if (id) ['equipped', 'activeWeekCards', 'nextWeekCards', 'readyCards'].forEach((k) => { if (s2[k]) s2[k] = s2[k].filter((c) => c.familyId !== id); });
    AP.playOneWeek(E, s2, pol, {}, { t: tSnap, log: [], closes: [], diag: null });
    return s2;
  };
  opts.afterEndWeek = function (s) {
    const y = yearOf(s), st = s.settlements[s.settlements.length - 1];
    const inEffect = ids(st.cardsInEffect).concat(snap ? ids(snap.readyCards) : ids(s.readyCards));
    const uniq = inEffect.filter((id, i) => inEffect.indexOf(id) === i);
    uniq.forEach((id) => { const k = y + ':' + id; out.held[k] = 1; out.heldWeeks[k] = (out.heldWeeks[k] || 0) + 1; });
    if (replay) {
      out.replayWeeks++;
      if (sig(replayWeek(null), null) !== sig(s, null)) out.emptyDiffer++;
      uniq.forEach((id) => { if (sig(replayWeek(id), id) !== sig(s, id)) { const k = y + ':' + id; out.acts[k] = (out.acts[k] || 0) + 1; } });
    }
    if (s.week === s.config.months.length * s.config.weeksPerMonth) {
      const v = E.fiscalYearView(s);
      out.years.push({ year: y, won: v.won, raw: s.monthResults.reduce((a, m) => a + m.rawPassings, 0), bonus: s.monthResults.reduce((a, m) => a + m.bonusPassings, 0), goal: v.target,
        met: s.monthResults.filter((m) => m.met).length });
    }
  };
  if (!AP.playOneWeek) throw new Error(ROOT + ': tests/autoplay.js has no playOneWeek / week hooks');
  AP.playYears(W, C, opts);
  process.stdout.write(JSON.stringify(out));
}

// ---------- an older build (--compare): its autoplay gets the week hooks if it lacks them ----------
function archive(ref) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-sim-'));
  cp.execSync('git archive ' + JSON.stringify(ref) + ' | tar -x -C ' + JSON.stringify(dir), { cwd: HERE, stdio: ['ignore', 'ignore', 'inherit'] });
  const p = path.join(dir, 'tests/autoplay.js');
  let s = fs.readFileSync(p, 'utf8');
  if (s.indexOf('opts.afterEndWeek') < 0) {
    const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('--compare=' + ref + ': its tests/autoplay.js does not match the hook patch'); s = s.replace(a, b); };
    rep('      if (pol.queue) manageQueues(E, s);\n      E.startWeek(s, ctx.t);', '      if (opts.beforeWeek) opts.beforeWeek(s, ctx, w);\n      if (pol.queue) manageQueues(E, s);\n      E.startWeek(s, ctx.t);');
    rep('      E.endWeek(s);\n      if (s.phase === \'recap\' && w < weeks)', '      E.endWeek(s);\n      if (opts.afterEndWeek) opts.afterEndWeek(s, ctx, w);\n      if (s.phase === \'recap\' && w < weeks)');
    rep('  return { playMonth: playMonth,', '  return { playOneWeek: function () { throw new Error("no replays on a --compare build"); }, playMonth: playMonth,');
    fs.writeFileSync(p, s);
  }
  return dir;
}

// ---------- the runs, in parallel ----------
function runAll(specs, jobs) {
  return new Promise((resolve, reject) => {
    const res = new Array(specs.length);
    let next = 0, done = 0, failed = null;
    const start = () => {
      if (failed) return;
      if (done === specs.length) { resolve(res); return; }
      if (next >= specs.length) return;
      const i = next++;
      cp.execFile(process.execPath, [__filename, '--one=' + specs[i]], { maxBuffer: 256 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) { failed = err; reject(new Error(specs[i] + ': ' + (stderr || err.message))); return; }
        res[i] = JSON.parse(stdout);
        done++;
        process.stderr.write('\r' + done + ' / ' + specs.length + ' runs');
        start();
      });
    };
    for (let k = 0; k < Math.min(jobs, specs.length); k++) start();
  });
}

// ---------- the report ----------
const STRATS_DEFAULT = ['good', 'mixed-plus', 'passive'];
const SN = { ce: 'Capacity Engineering', design: 'Design', permit: 'Permitting', construction: 'Construction', activation: 'Activation' };
const pc = (x) => (Math.round(x * 1000) / 10) + '%';
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1), f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const num = (x) => x.toLocaleString('en-US');
const localDate = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };

// Effect kind: the card's first effect (cards keep their ids, so another build's picks sort the same way).
function category(d) {
  const e = d && (d.effects || [])[0]; if (!e) return 'other';
  const k = e.hook + '/' + e.type;
  if (e.hook === 'scoring' || k === 'boost/payouts') return 'scoring';
  if (e.hook === 'speed' || e.hook === 'shadow') return 'speed';
  if (e.hook === 'slots' || k === 'issue/issueSlots' || k === 'issue/slotBack') return 'slots';
  if ((e.hook === 'click' && e.type !== 'pay') || e.hook === 'auto') return 'clicks';
  if (/rawPct|firstRaw/.test(e.type)) return 'raw passings';
  if (['signOff', 'everyNth', 'pay', 'payPct', 'chancePay', 'lossPay', 'safePay', 'cleanPay', 'weekCleanPay', 'cost'].indexOf(e.type) >= 0) return 'bonus';
  if (['issueOdds', 'issueWork', 'issue', 'risky', 'sentBack'].indexOf(e.hook) >= 0) return 'issues';
  if ((e.hook === 'onStart' && e.type !== 'workAdd') || e.hook === 'onEnter' || e.hook === 'weekEnd' || e.hook === 'weekStart' || k === 'onStageFinish/handoff') return 'less work';
  return 'other';
}
// Why a card can act rarely in these runs: what it waits for, and what the autoplay never does.
function why(d, queueShare) {
  const e = (d.effects || [])[0] || {}, text = (d.trigger || '') + ' ' + (d.text || '');
  if (e.hook === 'click' || e.hook === 'auto') return 'Follow Ups: the autoplay never clicks';
  if (d.stage === 'design' && (e.hook === 'risky' || (e.if && e.if.lostRisky))) return 'a Risky choice in Design: the autoplay takes Safe there';
  if (e.hook === 'risky') return 'a Risky choice (passive never takes one)';
  if (e.hook === 'issueOdds' || e.hook === 'issue') return 'issues of one milestone or one named issue';
  if (e.type === 'issueWorkCut') return 'an issue that adds this milestone\'s work';
  if (e.hook === 'sentBack' || /sent back/i.test(text)) return 'a Job sent back to Design';
  const q = d.stage && queueShare[d.stage] !== undefined ? ' (' + SN[d.stage] + ' had a queue at ' + pc(queueShare[d.stage]) + ' of week starts)' : '';
  if (/queue|wait/i.test(text) || e.type === 'expedite' || e.type === 'queuedPct') return 'a Job waiting in a queue' + q;
  if (e.hook === 'slots') return 'more slots help only with a queue' + q;
  if (e.hook === 'scoring') return 'counts only with Fiscal Close cards held';
  if (e.hook === 'weekEnd') return 'a Job over the mark when the week ends';
  return '';
}

function aggregate(runs, defs, strats, years) {
  const per = {}, nYears = runs.reduce((a, r) => a + r.years.length, 0);
  const get = (id) => (per[id] = per[id] || { offers: 0, takes: 0, heldWeeks: 0, acts: 0 });
  runs.forEach((r) => {
    r.drafts.forEach((d) => d.ids.forEach((id) => { get(id).offers++; }));
    r.takes.forEach((t) => { get(t.id).takes++; });
    Object.keys(r.heldWeeks).forEach((k) => { const c = get(k.slice(k.indexOf(':') + 1)); c.heldWeeks += r.heldWeeks[k]; c.acts += r.acts[k] || 0; });
  });
  const diff = [];
  strats.forEach((st) => {
    const rs = runs.filter((r) => r.strategy === st);
    for (let y = 1; y <= years; y++) {
      const ys = rs.map((r) => r.years.find((x) => x.year === y)).filter(Boolean), n = ys.length || 1;
      diff.push({ st, y, runs: rs.length, reached: ys.length, won: ys.filter((x) => x.won).length, raw: Math.round(ys.reduce((a, x) => a + x.raw, 0) / n),
        bonus: Math.round(ys.reduce((a, x) => a + x.bonus, 0) / n), margin: ys.reduce((a, x) => a + 100 * (x.raw - x.goal) / x.goal, 0) / n, met: ys.reduce((a, x) => a + x.met, 0) / n });
    }
  });
  // Repeats: a draft's cards that the previous draft of the same year showed (its first deal and any reroll's cards).
  let drafts = 0, cards = 0, rep = 0, withRep = 0;
  runs.forEach((r) => {
    let prev = null, cur = null;
    r.drafts.forEach((d) => {
      if (d.kind === 'opening') { prev = null; cur = null; return; }
      if (d.kind === 'reroll') { if (cur) cur.shown = cur.shown.concat(d.ids); return; }
      if (cur) prev = cur;
      if (prev && prev.year === d.year) { const n = d.ids.filter((id) => prev.shown.indexOf(id) >= 0).length; drafts++; cards += d.ids.length; rep += n; if (n) withRep++; }
      cur = { year: d.year, shown: d.ids.slice() };
    });
  });
  const share = {}; let picks = 0;
  runs.forEach((r) => r.takes.forEach((t) => { const k = category(defs[t.id]); share[k] = (share[k] || 0) + 1; picks++; }));
  const queued = {}, starts = runs.reduce((a, r) => a + r.weekStarts, 0);
  runs.forEach((r) => Object.keys(r.queued).forEach((k) => { queued[k] = (queued[k] || 0) + r.queued[k]; }));
  const queueShare = {}; Object.keys(SN).forEach((k) => { queueShare[k] = starts ? (queued[k] || 0) / starts : 0; });
  return { per, nYears, diff, rep: { drafts, cards, rep, withRep }, share, picks, queueShare,
    emptyDiffer: runs.reduce((a, r) => a + r.emptyDiffer, 0), replayWeeks: runs.reduce((a, r) => a + r.replayWeeks, 0) };
}

function report(cur, cmp, defs, opt) {
  const Y = cur.nYears;
  const rows = Object.keys(defs).map((id) => {
    const x = cur.per[id] || { offers: 0, takes: 0, heldWeeks: 0, acts: 0 }, d = defs[id], week = d.kind === 'week';
    return { id, d, name: d.name, kind: d.ready ? 'Ready' : d.kind === 'fiscal' ? 'Fiscal Close' : week ? 'week' : 'year', star: !!d.star, stage: d.stage ? SN[d.stage] : 'Fiscal Close',
      offY: x.offers / Y, offers: x.offers, take: x.offers ? x.takes / x.offers : null, takes: x.takes, hw: x.heldWeeks, acts: x.acts,
      rate: x.heldWeeks ? (week ? x.acts / x.heldWeeks : 48 * x.acts / x.heldWeeks) : null, week };
  });
  const label = (r) => r.name + (r.star ? ' ★' : '');
  const replay = opt.replay;
  let md = '# Cards simulation report\n\n';
  md += 'Written by `tests/sim-cards.js` on ' + localDate() + ' from `' + opt.head + '`' + (cmp ? ', compared with `' + opt.compare + '`' : '') + '. Report only: nothing in the game was changed for it.\n\n';
  md += '## Method\n\n';
  md += '- Players: ' + opt.strats.map((s) => '`' + s + '`').join(', ') + ' (`tests/autoplay.js`), seeds ' + opt.seeds[0] + '–' + opt.seeds[opt.seeds.length - 1] + ', up to ' + opt.years + ' year(s): a lost year ends a run. No tech tree purchases.\n';
  md += '- Player-years: ' + Y + (cmp ? ' (compared build: ' + cmp.nYears + ')' : '') + '.\n';
  md += '- **Offered:** every card shown in a draft (the opening draft, each weekly and month-close draft, each reroll\'s new cards), per player-year. **Taken:** picked when offered.\n';
  md += replay ? '- **Acts:** each week a card is in effect, the week is replayed without it; if anything differs at the week\'s end, it acted that week (at most once a week). Year perks and Fiscal Close cards: acts per 48 weeks held; week and Ready cards: the share of the weeks they were in effect. Empty replays that differed: ' + cur.emptyDiffer + ' of ' + cur.replayWeeks + ' weeks (must be 0).\n'
    : '- **Acts:** not measured (`--no-replay`).\n';
  md += '- **Caveats:** the autoplay never clicks, takes Safe on Design issues, and passive never takes Risky; a card\'s effect at the moment it is picked is not counted.' + (cmp ? ' The compared build is not replayed.' : '') + '\n\n';
  md += '## Difficulty\n\n| Player | Year | Runs reaching it | Won | Avg raw | Avg bonus | Avg beat or miss of the goal | Months met |\n|---|---|---|---|---|---|---|---|\n';
  cur.diff.forEach((a) => {
    const b = cmp && cmp.diff.find((x) => x.st === a.st && x.y === a.y);
    const two = (u, v, f) => f(u) + (b ? ' / ' + f(v) : '');
    md += '| ' + a.st + ' | ' + a.y + ' | ' + two(a, b, (x) => x.reached) + ' | ' + two(a, b, (x) => x.won) + ' | ' + two(a, b, (x) => num(x.raw)) + ' | ' + two(a, b, (x) => num(x.bonus)) +
      ' | ' + two(a, b, (x) => (x.margin > 0 ? '+' : '') + f1(x.margin) + '%') + ' | ' + two(a, b, (x) => f1(x.met)) + ' |\n';
  });
  md += '\n' + (cmp ? 'Each cell: this build / `' + opt.compare + '`. ' : '') + '"Beat or miss" is (raw − goal) / goal, averaged over the runs that reached the year.\n\n';
  md += '## Repeats from the previous draft\n\n| Build | Drafts compared | Offered cards | Repeated | Drafts with a repeat |\n|---|---|---|---|---|\n';
  [['this build', cur], cmp && ['`' + opt.compare + '`', cmp]].filter(Boolean).forEach(([n, a]) => {
    md += '| ' + n + ' | ' + a.rep.drafts + ' | ' + a.rep.cards + ' | ' + a.rep.rep + ' (' + pc(a.rep.cards ? a.rep.rep / a.rep.cards : 0) + ') | ' + a.rep.withRep + ' (' + pc(a.rep.drafts ? a.rep.withRep / a.rep.drafts : 0) + ') |\n';
  });
  md += '\n## Effect kinds among the cards picked\n\n| Kind | this build' + (cmp ? ' | `' + opt.compare + '`' : '') + ' |\n|---|---|' + (cmp ? '---|' : '') + '\n';
  ['speed', 'less work', 'bonus', 'raw passings', 'slots', 'clicks', 'issues', 'scoring', 'other'].forEach((k) => {
    md += '| ' + k + ' | ' + pc((cur.share[k] || 0) / (cur.picks || 1)) + (cmp ? ' | ' + pc((cmp.share[k] || 0) / (cmp.picks || 1)) : '') + ' |\n';
  });
  md += '\nPicks: ' + cur.picks + (cmp ? ' and ' + cmp.picks : '') + '. A card counts as its first effect\'s kind.\n\n';
  md += '## Queues at week starts\n\n' + Object.keys(SN).map((k) => SN[k] + ' ' + pc(cur.queueShare[k])).join(', ') + ' of week starts had a Job waiting in the queue.\n\n';
  md += '## Cards\n\n### Rarely offered (under 0.4 a year)\n\n';
  const offs = rows.map((r) => r.offY).sort((a, b) => a - b);
  md += 'Median ' + f2(offs[offs.length >> 1]) + ' a year; ★ cards average ' + f2(rows.filter((r) => r.star).reduce((a, r) => a + r.offY, 0) / Math.max(1, rows.filter((r) => r.star).length)) + '. ';
  md += (rows.filter((r) => r.offY < 0.4).sort((a, b) => a.offY - b.offY).map((r) => label(r) + ' ' + f2(r.offY)).join(', ') || 'None') + '.\n\n';
  md += '### Taken\n\n';
  const often = rows.filter((r) => r.offers >= 10 && r.take >= 0.8), never = rows.filter((r) => r.offers >= 10 && r.takes === 0);
  md += 'Taken 80%+ of the times offered: ' + (often.map((r) => label(r) + ' ' + pc(r.take)).join(', ') || 'none') + '. Most taken: ' +
    rows.filter((r) => r.offers >= 10).sort((a, b) => b.take - a.take).slice(0, 8).map((r) => label(r) + ' ' + pc(r.take)).join(', ') + '. Never taken (offered 10+ times): ' +
    (never.map((r) => label(r) + ' (' + r.offers + ')').join(', ') || 'none') + '.\n\n';
  if (replay) {
    md += '### Year perks and Fiscal Close cards acting less than 4 times per 48 weeks held\n\n| Card | Milestone | Acts per 48 weeks | Acts / weeks held | What it waits for |\n|---|---|---|---|---|\n';
    rows.filter((r) => !r.week && r.hw > 0 && r.rate < 4).sort((a, b) => a.rate - b.rate)
      .forEach((r) => { md += '| ' + label(r) + ' | ' + r.stage + ' | ' + f1(r.rate) + ' | ' + r.acts + ' / ' + r.hw + ' | ' + why(r.d, cur.queueShare) + ' |\n'; });
    md += '\n### Week and Ready cards acting in fewer than half their weeks\n\n| Card | Kind | Weeks in effect | Acted | What it waits for |\n|---|---|---|---|---|\n';
    rows.filter((r) => r.week && r.hw > 0 && r.rate < 0.5).sort((a, b) => a.rate - b.rate)
      .forEach((r) => { md += '| ' + label(r) + ' | ' + r.kind + ' | ' + r.hw + ' | ' + r.acts + ' (' + pc(r.rate) + ') | ' + why(r.d, cur.queueShare) + ' |\n'; });
    md += '\nA Ready card counts every week it waits; it acts once, when used.\n\n### Never acting\n\n' +
      (rows.filter((r) => r.hw > 0 && r.acts === 0).map((r) => label(r) + ' (' + r.kind + ', ' + r.hw + ' weeks)').join('; ') || 'None') + '.\n\nNever held: ' +
      (rows.filter((r) => r.hw === 0).map(label).join(', ') || 'none') + '.\n\n';
  }
  md += '## Worth a look in Balance\n\n_Written by hand from the numbers above (facts only)._\n\n';
  md += '## Appendix: every card\n\n| Card | Milestone | Kind | Offered a year | Taken when offered | Weeks held | Acts | Acts per 48 weeks / share of weeks |\n|---|---|---|---|---|---|---|---|\n';
  Object.values(SN).concat('Fiscal Close').forEach((sn) => rows.filter((r) => r.stage === sn).sort((a, b) => a.name.localeCompare(b.name)).forEach((r) => {
    md += '| ' + label(r) + ' | ' + r.stage + ' | ' + r.kind + ' | ' + f2(r.offY) + ' | ' + (r.take === null ? '–' : pc(r.take)) + ' | ' + r.hw + ' | ' + (replay ? r.acts : '–') + ' | ' +
      (!replay || r.rate === null ? '–' : r.week ? pc(r.rate) : f1(r.rate)) + ' |\n';
  }));
  return md;
}

async function main() {
  if (ARGS.one) { oneRun(ARGS.one); return; }
  const [a, b] = String(ARGS.seeds || '1-24').split('-').map(Number);
  const seeds = []; for (let s = a; s <= (b || a); s++) seeds.push(s);
  const strats = ARGS.players ? String(ARGS.players).split(',') : STRATS_DEFAULT, years = +(ARGS.years || 2), replay = !ARGS['no-replay'];
  const jobs = +(ARGS.jobs || os.cpus().length);
  const C = require(path.join(HERE, 'src/config.js'));
  const defs = {}; (C.cardDefs || []).forEach((d) => { defs[d.id] = d; });
  const specs = (root, rp) => strats.flatMap((st) => seeds.map((sd) => [root, st, sd, rp ? 1 : 0, years].join('|')));
  const cmpDir = ARGS.compare ? archive(String(ARGS.compare)) : null;
  try {
    const curRuns = await runAll(specs(HERE, replay), jobs);
    const cmpRuns = cmpDir ? await runAll(specs(cmpDir, false), jobs) : null;
    process.stderr.write('\n');
    const head = cp.execSync('git rev-parse --short HEAD', { cwd: HERE }).toString().trim();
    const md = report(aggregate(curRuns, defs, strats, years), cmpRuns && aggregate(cmpRuns, defs, strats, years), defs,
      { head, compare: ARGS.compare, strats, seeds, years, replay });
    if (ARGS.out) { fs.writeFileSync(path.resolve(ARGS.out), md); console.log('wrote ' + ARGS.out); } else process.stdout.write(md);
  } finally {
    if (cmpDir) fs.rmSync(cmpDir, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
