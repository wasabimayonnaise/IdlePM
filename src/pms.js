// Idle PM - the ten PMs (releases 26.0 and 26.1; design/projects-and-pms.md, sections 2 and 3). No DOM.
// A PM is optional and belongs to the Project. Without one there is no state.pm at all, and the game plays exactly as 25.0.
//
// state.pm: { id, tier (the signature card's, kept for the whole Project), streak: { n (clicks that raised it), left (ms of real
//   time until it is gone), run (Jules only: ms it has been kept going; 26.1) } }, and for four of them something of their own (OWN): Rosalind's safe (Safe choices since the last
//   approval), Mina's today ({ d: 'week:day', n: Jobs cleared on it }), Vic's run (coins won in a row), Peg's keep (null or { f:
//   the perk kept, n: how many years in a row }) and rerolls ({ key: the month, n: free ones used in it }).
// The signature card sits in state.equipped as { familyId: 'pm-<id>', rarity: the tier }. Its definition is not in the run's card
// list (state.config.cardFamilies), so no draft can deal it: the engine finds it here (card). Whatever it does stops with it.
// The favorite ability belongs to the PM, card or no card: abilitynumbers.js asks ability(state, id, key, plain).
//
// Every number of a PM is in BALANCE, and nowhere else: the rules and the texts read it.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.pms = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BALANCE = {
    // on Mondays the bottleneck works tiers % faster; every ability recharges in `every` weeks
    dana: { tiers: { C: 10, B: 15, A: 20, S: 25 }, every: 10 },
    // automatic clicks are worth tiers % more; Dot clicks `dot` times a second; own clicks lose `own` %; Redesign adds `redesign` %
    theo: { tiers: { C: 100, B: 150, A: 200, S: 300 }, dot: 0.5, own: 25, redesign: 80 },
    // the streak goes up to tiers %, `step` % for each click within `seconds`; automatic clicks lose `robots` %; Escalate recharges in `escalate` weeks
    jules: { tiers: { C: 30, B: 45, A: 60, S: 80 }, step: 3, seconds: 2, robots: 25, escalate: 8 },
    // own clicks in Construction also hit the next working Job, at tiers % strength; Spare Crew stays `crew` workdays
    hank: { tiers: { C: 40, B: 55, A: 70, S: 85 }, crew: 3 },
    // the work an issue adds is tiers % smaller; Forecast lasts `forecast` workdays
    priya: { tiers: { C: 25, B: 40, A: 60, S: 80 }, forecast: 15 },
    // Safe costs tiers % less, and every `each`th Safe choice approves everything in Permitting; Pre-Submittal Meeting pays `meeting`
    rosalind: { tiers: { C: 50, B: 60, A: 70, S: 85 }, each: 2, meeting: 250 },
    // from the `from`th Job cleared on a workday each pays tiers % more than the one before; Re-Splice adds `resplice` %
    mina: { tiers: { C: 15, B: 20, A: 25, S: 30 }, from: 4, resplice: 75 },
    // heads pays tiers times the issue's bonus; Safe costs `safe` times as much; Second Look recharges in `look` weeks
    vic: { tiers: { C: 3, B: 4, A: 5, S: 6 }, safe: 2, look: 8 },
    // the bank earns tiers % at a month's close, `most` at the most; abilities cost `less` % less
    gordon: { tiers: { C: 9, B: 12, A: 15, S: 18 }, most: 1000, less: 20 },
    // tiers free rerolls a month, the first with its cards a tier higher; Rollback recharges in `rollback` weeks
    peg: { tiers: { C: 1, B: 2, A: 3, S: 4 }, rollback: 8 }
  };
  const TARGETS = { hank: 14, priya: 1, rosalind: 8, vic: 3, mina: 6, gordon: 10000, peg: 3 };
  // What a year counts for a PM's Signature Move (27.0; record.js, `move`), where nothing counted it yet: housings built in the year,
  // the longest click streak kept going in it (Jules; whole seconds, from its first click to its last), issues Forecast called off in it, the most coins won in a row, interest earned in it, and for how many years in a row the
  // perk kept at its start had been kept.
  const MOVES = { jules: 'streak', hank: 'housings', priya: 'dodged', vic: 'coins', gordon: 'interest', peg: 'kept' };
  const D = BALANCE.dana, T = BALANCE.theo, J = BALANCE.jules, R = BALANCE.rosalind, M = BALANCE.mina, V = BALANCE.vic, G = BALANCE.gordon;
  const nth = function (k) { return ['', 'first', 'second', 'third', 'fourth', 'fifth'][k] || k + 'th'; };
  const every = function (seconds) { return seconds === 1 ? 'every second' : 'every ' + seconds + ' seconds'; };
  const n = function (x) { return x.toLocaleString('en-US'); };

  // id, first (the short name), name, role, sign (the signature card: its name, what it does, and what a tier's number counts),
  // fav (the favorite ability: its id, or 'all'; does: what it does with this PM, where {new} and {old} are the number `key` with
  // and without them, counted in `per`: abilitynumbers.js favorite), down (the downside), unlock: { kind (what the permanent
  // record counts: record.js, most), target, text }. The three without an unlock are open from the start.
  const LIST = [
    { id: 'dana', first: 'Dana', name: 'Dana Whitfield', role: 'The Generalist', sign: { name: 'All Hands', unit: '%', text: 'Every Monday, whichever milestone is the bottleneck works {v}% faster.' },
      fav: { ability: 'all', key: 'every', does: 'They recharge in {new} weeks, not {old}.', one: 'Recharges in {new} weeks, not {old}.' } },
    { id: 'theo', first: 'Theo', name: 'Theo Marchetti', role: 'The CAD Jockey', sign: { name: 'Macros', unit: '%', text: 'Dot clicks the oldest Design Job ' + every(1 / T.dot) + ' from the start. Automatic clicks are worth {v}% more.' },
      fav: { ability: 'redesign', key: 'pct', does: 'Every Job in Design gets +{new}% passings, not {old}%.' }, down: 'Your own clicks are worth ' + T.own + '% less.' },
    { id: 'jules', first: 'Jules', name: 'Jules Ferreira', role: 'The Follow-Up Machine', sign: { name: 'Just Checking In', unit: '%', text: 'Each click within ' + J.seconds + ' seconds of the last makes the next ' + J.step + '% stronger, up to {v}%.' },
      fav: { ability: 'escalate', key: 'every', does: 'Settles an open issue as a win. Recharges in {new} weeks, not {old}.' }, down: 'Automatic clicks are worth ' + J.robots + '% less.' },
    { id: 'hank', first: 'Hank', name: 'Hank Delacroix', role: 'The Field Walker', sign: { name: 'Double Time', unit: '%', text: 'Your clicks on a Construction Job also hit the next one, at {v}% strength.' },
      fav: { ability: 'spare-crew', key: 'days', does: 'Works on every Job in Construction at once, for {new} days, not {old}.' }, unlock: { kind: 'built', target: TARGETS.hank, text: 'Finish ' + TARGETS.hank + ' Jobs in Construction in one week.' } },
    { id: 'priya', first: 'Priya', name: 'Priya Venkataraman', role: 'The Spreadsheet Wizard', sign: { name: 'Pivot Table', unit: '%', text: 'See which milestone next week\'s issue will hit, and on what day. The work an issue adds is {v}% smaller.' },
      fav: { ability: 'forecast', key: 'days', per: 5, does: 'No issues, and everything is {pct}% faster, for {new} weeks, not {old}.' }, unlock: { kind: 'clean', target: TARGETS.priya, text: 'Go a whole month with no issues.' } },
    { id: 'rosalind', first: 'Rosalind', name: 'Rosalind Okonkwo', role: 'The Permit Whisperer', sign: { name: 'Good Standing', unit: '%', text: 'Safe choices cost {v}% less. Every ' + nth(R.each) + ' one also approves everything in Permitting.' },
      fav: { ability: 'pre-submittal-meeting', key: 'pay', does: 'Approves every Job in Permitting and pays {new} bonus for each, not {old}.' }, unlock: { kind: 'safe', target: TARGETS.rosalind, text: 'Win a year with ' + TARGETS.rosalind + ' or more issues taken Safe.' } },
    { id: 'mina', first: 'Mina', name: 'Mina Sato', role: 'The Cutover Lead', sign: { name: 'Jackpot', unit: '%', text: 'From the ' + nth(M.from) + ' Job cleared on the same day, each one pays {v}% more than the one before.' },
      fav: { ability: 're-splice', key: 'pct', does: 'Finishes every Job in Activation with +{new}% raw passings, not {old}%.' }, unlock: { kind: 'day', target: TARGETS.mina, text: 'Clear ' + TARGETS.mina + ' Jobs on one workday, without an ability finishing them.' } },
    { id: 'vic', first: 'Vic', name: 'Vic Calloway', role: 'The Gambler', sign: { name: 'Double or Nothing', unit: '×', text: 'After a Risky win, you can flip a coin. Heads: {v} times the bonus, and that Job finishes its milestone. Tails: no bonus.' },
      fav: { ability: 'second-look', key: 'every', does: 'Turns a lost Risky roll into a win. Recharges in {new} weeks, not {old}.' }, down: 'Safe costs ' + (V.safe === 2 ? 'double' : V.safe + ' times as much') + '.', unlock: { kind: 'risky', target: TARGETS.vic, text: 'Win ' + TARGETS.vic + ' Risky rolls in a row.' } },
    { id: 'gordon', first: 'Gordon', name: 'Gordon Pruitt', role: 'The Bean Counter', sign: { name: 'Compound Interest', unit: '%', text: 'At each month close, unspent bonus earns {v}% interest, up to ' + n(G.most) + '.' },
      fav: { ability: 'all', key: 'price', does: 'They cost ' + G.less + '% less.', one: 'Costs ' + G.less + '% less.' }, unlock: { kind: 'bank', target: TARGETS.gordon, text: 'Have ' + n(TARGETS.gordon) + ' bonus passings banked at once.' } },
    { id: 'peg', first: 'Peg', name: 'Margaret "Peg" Holloway', role: 'The Veteran', sign: { name: 'Seen It All', unit: '', text: 'Keep one perk from last year (Year 1: a second opening pick instead). Free rerolls each month: {v}; the first comes a tier higher.' },
      fav: { ability: 'rollback', key: 'every', does: 'Undoes everything bad the last issue did. Recharges in {new} weeks, not {old}.' }, unlock: { kind: 'years', target: TARGETS.peg, text: 'Pass ' + TARGETS.peg + ' years in one Project.' } }
  ];
  const BY_ID = {};
  LIST.forEach(function (p) { BY_ID[p.id] = p; });
  const get = function (id) { return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null; };
  const IDS = LIST.map(function (p) { return p.id; });
  // Whether this is the favorite ability of a PM (every ability is, for two of them).
  const favors = function (id, ability) { const p = get(id); return !!p && (p.fav.ability === 'all' || p.fav.ability === ability); };
  // "Dana", or "No PM".
  const nameOf = function (id) { const p = get(id); return p ? p.first : 'No PM'; };

  // ---------- the signature cards, in the engine's card format (config.js) ----------
  // everyStage: the effect acts on every milestone (each one it holds for), not on the card's own: it has none.
  const EFFECTS = {
    dana: [{ hook: 'speed', type: 'speedPct', value: 'v', everyStage: true, if: { bottleneck: true, weekday: 0 } }],
    theo: [{ hook: 'auto', type: 'autoRate', value: T.dot, stage: 'design' }],
    jules: [], hank: [], rosalind: [], mina: [], vic: [], gordon: [], peg: [],
    priya: [{ hook: 'issueWork', type: 'issueWorkCut', value: 'v', everyStage: true }] // the engine takes it off a new permit too
  };
  const CARDS = {};
  IDS.forEach(function (id) {
    const p = BY_ID[id];
    CARDS['pm-' + id] = { id: 'pm-' + id, signature: id, stage: null, name: p.sign.name, kind: 'year', star: false, opening: false, tiers: BALANCE[id].tiers, effects: EFFECTS[id],
      text: p.sign.text + (p.down ? ' ' + p.down : ''), trigger: 'In your hand from the start of every year.', mechanic: 'signature' };
  });
  const cardId = function (id) { return 'pm-' + id; };
  function card(familyId) { return Object.prototype.hasOwnProperty.call(CARDS, familyId) ? CARDS[familyId] : undefined; }
  // The signature card's text at a tier (C when none is given).
  function signText(id, tier) { const p = BY_ID[id]; return p.sign.text.replace('{v}', BALANCE[id].tiers[tier || 'C']); }
  // A tier's number as the card's row of tiers shows it: "50%", "×3", "25".
  function tierText(id, tier) { const v = BALANCE[id].tiers[tier], u = BY_ID[id].sign.unit; return u === '×' ? u + v : v + u; }

  // ---------- in a run ----------
  // What only one PM has in state.pm (see the top). year: what starts again with every year.
  const OWN = {
    rosalind: { year: function () { return { safe: 0 }; } },
    mina: { year: function () { return { today: { d: '', n: 0 } }; } },
    vic: { all: function () { return { run: 0 }; } },
    peg: { all: function () { return { keep: null }; }, year: function () { return { rerolls: { key: '', n: 0 } }; } }
  };
  const own = function (id, when) { return OWN[id] && OWN[id][when] ? OWN[id][when]() : {}; };
  const create = function (id) { return Object.assign({ id: id, tier: 'C', streak: { n: 0, left: 0 } }, own(id, 'all'), own(id, 'year')); };
  // The signature card, while it is in the hand.
  function inHand(state) { return state.pm ? state.equipped.find(function (c) { return c.familyId === cardId(state.pm.id); }) || null : null; }
  const holds = function (state, id) { return !!state.pm && state.pm.id === id && !!inHand(state); };
  const top = function (state) { return BALANCE[state.pm.id].tiers[inHand(state).rarity]; };
  // A number the PM changes about an ability, or undefined. plain: the number without a PM.
  function ability(state, id, key, plain) {
    const pm = state && state.pm ? state.pm.id : null;
    if (pm === 'dana' && key === 'every') return D.every;
    if (pm === 'theo' && id === 'redesign' && key === 'pct') return T.redesign;
    if (pm === 'jules' && id === 'escalate' && key === 'every') return J.escalate;
    if (pm === 'hank' && id === 'spare-crew' && key === 'days') return BALANCE.hank.crew;
    if (pm === 'priya' && id === 'forecast' && key === 'days') return BALANCE.priya.forecast;
    if (pm === 'rosalind' && id === 'pre-submittal-meeting' && key === 'pay') return R.meeting;
    if (pm === 'mina' && id === 're-splice' && key === 'pct') return M.resplice;
    if (pm === 'vic' && id === 'second-look' && key === 'every') return V.look;
    if (pm === 'gordon' && key === 'price') return Math.round(plain * (1 - G.less / 100));
    if (pm === 'peg' && id === 'rollback' && key === 'every') return BALANCE.peg.rollback;
    return undefined;
  }
  // What a click is worth, times its usual work time or an Escalation's HP (1 without a PM). Reworks, a Golden Job's multiplier and
  // the "Bring in a Job" pad count clicks one by one and never ask.
  function ownClicks(state) { return holds(state, 'theo') ? 1 - T.own / 100 : holds(state, 'jules') ? 1 + streakPct(state) / 100 : 1; }
  function robotClicks(state) { return holds(state, 'theo') ? 1 + top(state) / 100 : holds(state, 'jules') ? 1 - J.robots / 100 : 1; }

  // ---------- Jules' streak ----------
  // What it adds to the next click, in %.
  function streakPct(state) { return Math.min(top(state), J.step * state.pm.streak.n); }
  // Returns for how many whole seconds the streak has been kept going, up to this click.
  function clicked(state, held) {
    if (!holds(state, 'jules')) return 0;
    const s = state.pm.streak, alive = s.left > 0;
    if (held && !alive) return 0; // a held click keeps it alive, but never starts or raises it
    if (!held) s.n = alive ? Math.min(s.n + 1, Math.ceil(top(state) / J.step)) : 0;
    if (!alive) s.run = 0;
    s.left = J.seconds * 1000;
    return Math.floor((s.run || 0) / 1000);
  }
  // ms of real time the week's clock ran.
  function tick(state, ms) {
    const s = state.pm && state.pm.streak;
    if (!s || !(s.left > 0) || !(ms > 0)) return;
    if (state.pm.id === 'jules') s.run = Math.round(((s.run || 0) + Math.min(ms, s.left)) * 1000) / 1000;
    s.left = Math.max(0, Math.round((s.left - ms) * 1000) / 1000);
    if (!s.left) s.n = 0;
  }
  // { pct (what the next click gets), max, left (0 to 1), alive }, or null when this run has none.
  function streak(state) {
    if (!holds(state, 'jules')) return null;
    const s = state.pm.streak;
    return { pct: streakPct(state), max: top(state), left: s.left / (J.seconds * 1000), alive: s.left > 0 };
  }

  // ---------- the seven of 26.1: what each card is worth now (0 or null without it) ----------
  // Hank: how strong a click by hand in Construction lands on the next working Job.
  function echo(state) { return holds(state, 'hank') ? top(state) / 100 : 0; }
  // Priya: the share of an issue's work that stays.
  function issueShare(state) { return holds(state, 'priya') ? 1 - top(state) / 100 : 1; }
  // Rosalind: a Safe choice was made. Whether it is the one that approves everything in Permitting.
  function safeTaken(state) {
    if (!holds(state, 'rosalind')) return false;
    state.pm.safe = (state.pm.safe + 1) % R.each;
    return !state.pm.safe;
  }
  function safeCount(state) { return holds(state, 'rosalind') ? { n: state.pm.safe, of: R.each } : null; }
  // Mina: a Job cleared on this workday ('week:day'). { n: which one of the day, pct: what it pays more }, or null.
  function cleared(state, day) {
    if (!holds(state, 'mina')) return null;
    const t = state.pm.today; if (t.d !== day) { t.d = day; t.n = 0; }
    t.n++;
    return { n: t.n, pct: jackpot(state, t.n) };
  }
  function jackpot(state, k) { return Math.max(0, k - M.from + 1) * top(state); }
  // { n: Jobs cleared on this workday, next: what the next one pays more }.
  function clearedToday(state, day) { if (!holds(state, 'mina')) return null; const k = state.pm.today.d === day ? state.pm.today.n : 0; return { n: k, next: jackpot(state, k + 1) }; }
  // Vic: how many times the bonus heads pays. What Safe costs, as a share of the usual: more with Vic, less with Rosalind.
  function coin(state) { return holds(state, 'vic') ? top(state) : 0; }
  function safeCost(state) { return holds(state, 'vic') ? V.safe : holds(state, 'rosalind') ? 1 - top(state) / 100 : 1; }
  // Gordon: what this bank earns at a month's close.
  function interest(state, bank) {
    if (!holds(state, 'gordon')) return null;
    const all = Math.round(bank * top(state) / 100);
    return { pct: top(state), amount: Math.min(G.most, all), capped: all >= G.most };
  }
  // Peg: the free rerolls left in this month (its key), and one used.
  function rerolls(state, key) { return holds(state, 'peg') ? Math.max(0, top(state) - (state.pm.rerolls.key === key ? state.pm.rerolls.n : 0)) : 0; }
  // The month's first one deals its cards a tier higher.
  function firstReroll(state, key) { return holds(state, 'peg') && !(state.pm.rerolls.key === key && state.pm.rerolls.n); }
  function reroll(state, key) { const r = state.pm.rerolls; if (r.key !== key) { r.key = key; r.n = 0; } r.n++; }
  // The perks she can keep one of: what was in the hand as the year ended, without her own card.
  function keepable(state) { return state.pm && state.pm.id === 'peg' ? state.equipped.filter(function (c) { return !card(c.familyId); }) : []; }
  // One was kept (null: there was none to keep). Returns for how many years in a row it was this one.
  function kept(state, familyId) {
    const was = state.pm.keep;
    state.pm.keep = familyId ? { f: familyId, n: was && was.f === familyId ? was.n + 1 : 1 } : null;
    return state.pm.keep ? state.pm.keep.n : 0;
  }

  // ---------- through the Project ----------
  // At the start of every year: the card is the first of the hand, at the tier it had.
  function startYear(state) {
    if (!state.pm) return;
    state.pm.streak = { n: 0, left: 0 };
    Object.assign(state.pm, own(state.pm.id, 'year'));
    state.equipped.unshift({ familyId: cardId(state.pm.id), rarity: state.pm.tier });
  }
  function upgraded(state, c) { if (state.pm && c.familyId === cardId(state.pm.id)) state.pm.tier = c.rarity; }
  function replaced(state, familyId) { if (state.pm && familyId === cardId(state.pm.id)) state.pm.streak = { n: 0, left: 0 }; }
  // Why a saved state.pm can't be right, or null.
  function invalid(state) {
    const pm = state.pm, mine = state.equipped.filter(function (c) { return !!card(c.familyId); });
    if (pm === undefined) return mine.length ? 'a signature card without its PM' : null;
    if (!pm || !get(pm.id) || !BALANCE[pm.id].tiers[pm.tier] || !pm.streak || !(pm.streak.n >= 0) || !(pm.streak.left >= 0 && pm.streak.left <= J.seconds * 1000) || !(pm.streak.run === undefined || pm.streak.run >= 0)) return 'the PM is invalid';
    const whole = function (v, most) { return Number.isInteger(v) && v >= 0 && v <= most; }, words = function (v) { return typeof v === 'string'; };
    if (pm.id === 'rosalind' && !whole(pm.safe, R.each - 1)) return 'the count of Safe choices is invalid';
    if (pm.id === 'mina' && !(pm.today && words(pm.today.d) && whole(pm.today.n, Infinity))) return 'the Jobs cleared today are invalid';
    if (pm.id === 'vic' && !(whole(pm.run, Infinity) && whole(state.rng.coin, 4294967295))) return 'the coin is invalid';
    if (pm.id === 'peg' && !(pm.rerolls && words(pm.rerolls.key) && whole(pm.rerolls.n, Infinity) && (pm.keep === null || (pm.keep && words(pm.keep.f) && whole(pm.keep.n, Infinity))))) return 'the kept perk or the free rerolls are invalid';
    return mine.length > 1 || mine.some(function (c) { return c.familyId !== cardId(pm.id) || c.rarity !== pm.tier; }) ? 'the signature card is not the PM\'s' : null;
  }

  return { BALANCE: BALANCE, TARGETS: TARGETS, MOVES: MOVES, LIST: LIST, IDS: IDS, get: get, favors: favors, nameOf: nameOf, card: card, cardId: cardId, signText: signText, tierText: tierText,
    create: create, inHand: inHand, ability: ability, ownClicks: ownClicks, robotClicks: robotClicks, streak: streak, clicked: clicked, tick: tick,
    echo: echo, issueShare: issueShare, safeTaken: safeTaken, safeCount: safeCount, cleared: cleared, clearedToday: clearedToday, coin: coin, safeCost: safeCost, interest: interest,
    firstReroll: firstReroll, rerolls: rerolls, reroll: reroll, keepable: keepable, kept: kept,
    startYear: startYear, upgraded: upgraded, replaced: replaced, invalid: invalid };
});
