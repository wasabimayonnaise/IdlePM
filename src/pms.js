// Idle PM - the ten PMs (release 26.0; design/projects-and-pms.md, sections 2 and 3). No DOM.
// A PM is optional and belongs to the Project. Without one there is no state.pm at all, and the game plays exactly as 25.0.
//
// state.pm: { id, tier (the signature card's, kept for the whole Project), streak: { n (clicks that raised it), left (ms of real
//   time until it is gone) } }.
// The signature card sits in state.equipped as { familyId: 'pm-<id>', rarity: the tier }. Its definition is not in the run's card
// list (state.config.cardFamilies), so no draft can deal it: the engine finds it here (card). Whatever it does stops with it.
// The favorite ability belongs to the PM, card or no card: abilitynumbers.js asks ability(state, id, key).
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
    jules: { tiers: { C: 30, B: 45, A: 60, S: 80 }, step: 3, seconds: 2, robots: 25, escalate: 8 }
  };
  const TARGETS = { hank: 14, priya: 1, rosalind: 8, vic: 3, mina: 6, gordon: 10000, peg: 3 };
  const D = BALANCE.dana, T = BALANCE.theo, J = BALANCE.jules;
  const n = function (x) { return x.toLocaleString('en-US'); };

  // id, first (the short name), name, role, sign (the signature card: its name, where it has one yet, and what it does), ability
  // (the favorite one), down (the downside), unlock: { kind (what the permanent record counts: record.js, most), target, text }.
  // The seven with an unlock can't be played before 26.1.
  const LIST = [
    { id: 'dana', first: 'Dana', name: 'Dana Whitfield', role: 'The Generalist', sign: { name: 'All Hands', text: 'Every Monday, whichever milestone is the bottleneck works {v}% faster.' },
      ability: 'Every ability recharges in ' + D.every + ' weeks, not 12.' },
    { id: 'theo', first: 'Theo', name: 'Theo Marchetti', role: 'The CAD Jockey', sign: { name: 'Macros', text: 'Dot clicks the oldest Design Job ' + (T.dot === 1 ? 'once' : T.dot + ' times') + ' a second from the start. Automatic clicks are worth {v}% more.' },
      ability: 'Redesign adds ' + T.redesign + '% passings, not 65%.', down: 'Your own clicks are worth ' + T.own + '% less.' },
    { id: 'jules', first: 'Jules', name: 'Jules Ferreira', role: 'The Follow-Up Machine', sign: { name: 'Just Checking In', text: 'Each click within ' + J.seconds + ' seconds of the last makes the next ' + J.step + '% stronger, up to {v}%.' },
      ability: 'Escalate recharges in ' + J.escalate + ' weeks, not 12.', down: 'Automatic clicks are worth ' + J.robots + '% less.' },
    { id: 'hank', first: 'Hank', name: 'Hank Delacroix', role: 'The Field Walker', sign: { text: 'Clicking a Construction Job also hits the next one.' },
      ability: 'Spare Crew stays a day longer.', unlock: { kind: 'built', target: TARGETS.hank, text: 'Finish ' + TARGETS.hank + ' Jobs in Construction in one week.' } },
    { id: 'priya', first: 'Priya', name: 'Priya Venkataraman', role: 'The Spreadsheet Wizard', sign: { text: 'Sees which milestone the next issue will hit, and when.' },
      ability: 'Forecast lasts 3 weeks.', unlock: { kind: 'clean', target: TARGETS.priya, text: 'Go a whole month with no issues.' } },
    { id: 'rosalind', first: 'Rosalind', name: 'Rosalind Okonkwo', role: 'The Permit Whisperer', sign: { text: 'Every third Safe choice approves everything in Permitting.' },
      ability: 'Pre-Submittal Meeting pays more.', unlock: { kind: 'safe', target: TARGETS.rosalind, text: 'Win a year with ' + TARGETS.rosalind + ' or more issues taken Safe.' } },
    { id: 'mina', first: 'Mina', name: 'Mina Sato', role: 'The Cutover Lead', sign: { text: 'Jobs clearing on the same day pay a growing jackpot.' },
      ability: 'Re-Splice delivers more.', unlock: { kind: 'day', target: TARGETS.mina, text: 'Clear ' + TARGETS.mina + ' Jobs on one workday, without an ability finishing them.' } },
    { id: 'vic', first: 'Vic', name: 'Vic Calloway', role: 'The Gambler', sign: { text: 'After a Risky win, flip a coin: double it or lose it.' },
      ability: 'Second Look recharges faster.', down: 'Safe costs double.', unlock: { kind: 'risky', target: TARGETS.vic, text: 'Win ' + TARGETS.vic + ' Risky rolls in a row.' } },
    { id: 'gordon', first: 'Gordon', name: 'Gordon Pruitt', role: 'The Bean Counter', sign: { text: 'Unspent bonus earns interest at each month close.' },
      ability: 'All abilities cost less.', unlock: { kind: 'bank', target: TARGETS.gordon, text: 'Have ' + n(TARGETS.gordon) + ' bonus passings banked at once.' } },
    { id: 'peg', first: 'Peg', name: 'Margaret "Peg" Holloway', role: 'The Veteran', sign: { text: 'Keeps one perk from last year. In Year 1, a second opening pick instead.' },
      ability: 'Rollback recharges faster.', unlock: { kind: 'years', target: TARGETS.peg, text: 'Pass ' + TARGETS.peg + ' years in one Project.' } }
  ];
  const BY_ID = {};
  LIST.forEach(function (p) { BY_ID[p.id] = p; });
  const get = function (id) { return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null; };
  const PLAYABLE = LIST.filter(function (p) { return !p.unlock; }).map(function (p) { return p.id; });
  const playable = function (id) { return PLAYABLE.indexOf(id) >= 0; };
  // "Dana", or "No PM".
  const nameOf = function (id) { const p = get(id); return p ? p.first : 'No PM'; };

  // ---------- the signature cards, in the engine's card format (config.js) ----------
  // everyStage: the effect acts on every milestone (each one it holds for), not on the card's own: it has none.
  const EFFECTS = {
    dana: [{ hook: 'speed', type: 'speedPct', value: 'v', everyStage: true, if: { bottleneck: true, weekday: 0 } }],
    theo: [{ hook: 'auto', type: 'autoRate', value: T.dot, stage: 'design' }],
    jules: []
  };
  const CARDS = {};
  PLAYABLE.forEach(function (id) {
    const p = BY_ID[id];
    CARDS['pm-' + id] = { id: 'pm-' + id, signature: id, stage: null, name: p.sign.name, kind: 'year', star: false, opening: false, tiers: BALANCE[id].tiers, effects: EFFECTS[id],
      text: p.sign.text + (p.down ? ' ' + p.down : ''), trigger: 'In your hand from the start of every year.', mechanic: 'signature' };
  });
  const cardId = function (id) { return 'pm-' + id; };
  function card(familyId) { return Object.prototype.hasOwnProperty.call(CARDS, familyId) ? CARDS[familyId] : undefined; }
  // The signature card's text at a tier (C when none is given).
  function signText(id, tier) { const p = BY_ID[id]; return playable(id) ? p.sign.text.replace('{v}', BALANCE[id].tiers[tier || 'C']) : p.sign.text; }

  // ---------- in a run ----------
  const create = function (id) { return { id: id, tier: 'C', streak: { n: 0, left: 0 } }; };
  // The signature card, while it is in the hand.
  function inHand(state) { return state.pm ? state.equipped.find(function (c) { return c.familyId === cardId(state.pm.id); }) || null : null; }
  const holds = function (state, id) { return !!state.pm && state.pm.id === id && !!inHand(state); };
  const top = function (state) { return BALANCE[state.pm.id].tiers[inHand(state).rarity]; };
  // A number the PM changes about an ability, or undefined.
  function ability(state, id, key) {
    const pm = state && state.pm ? state.pm.id : null;
    if (pm === 'dana' && key === 'every') return D.every;
    if (pm === 'theo' && id === 'redesign' && key === 'pct') return T.redesign;
    if (pm === 'jules' && id === 'escalate' && key === 'every') return J.escalate;
    return undefined;
  }
  // What a click is worth, times its usual work time or an Escalation's HP (1 without a PM). Reworks, a Golden Job's multiplier and
  // the "Bring in a Job" pad count clicks one by one and never ask.
  function ownClicks(state) { return holds(state, 'theo') ? 1 - T.own / 100 : holds(state, 'jules') ? 1 + streakPct(state) / 100 : 1; }
  function robotClicks(state) { return holds(state, 'theo') ? 1 + top(state) / 100 : holds(state, 'jules') ? 1 - J.robots / 100 : 1; }

  // ---------- Jules' streak ----------
  // What it adds to the next click, in %.
  function streakPct(state) { return Math.min(top(state), J.step * state.pm.streak.n); }
  function clicked(state, held) {
    if (!holds(state, 'jules')) return;
    const s = state.pm.streak, alive = s.left > 0;
    if (held) { if (alive) s.left = J.seconds * 1000; return; } // a held click keeps it alive, but never starts or raises it
    s.n = alive ? Math.min(s.n + 1, Math.ceil(top(state) / J.step)) : 0;
    s.left = J.seconds * 1000;
  }
  // ms of real time the week's clock ran.
  function tick(state, ms) {
    const s = state.pm && state.pm.streak;
    if (!s || !(s.left > 0) || !(ms > 0)) return;
    s.left = Math.max(0, Math.round((s.left - ms) * 1000) / 1000);
    if (!s.left) s.n = 0;
  }
  // { pct (what the next click gets), max, left (0 to 1), alive }, or null when this run has none.
  function streak(state) {
    if (!holds(state, 'jules')) return null;
    const s = state.pm.streak;
    return { pct: streakPct(state), max: top(state), left: s.left / (J.seconds * 1000), alive: s.left > 0 };
  }

  // ---------- through the Project ----------
  // At the start of every year: the card is the first of the hand, at the tier it had.
  function startYear(state) {
    if (!state.pm) return;
    state.pm.streak = { n: 0, left: 0 };
    state.equipped.unshift({ familyId: cardId(state.pm.id), rarity: state.pm.tier });
  }
  function upgraded(state, c) { if (state.pm && c.familyId === cardId(state.pm.id)) state.pm.tier = c.rarity; }
  function replaced(state, familyId) { if (state.pm && familyId === cardId(state.pm.id)) state.pm.streak = { n: 0, left: 0 }; }
  // Why a saved state.pm can't be right, or null.
  function invalid(state) {
    const pm = state.pm, mine = state.equipped.filter(function (c) { return !!card(c.familyId); });
    if (pm === undefined) return mine.length ? 'a signature card without its PM' : null;
    if (!pm || !playable(pm.id) || !BALANCE[pm.id].tiers[pm.tier] || !pm.streak || !(pm.streak.n >= 0) || !(pm.streak.left >= 0 && pm.streak.left <= J.seconds * 1000)) return 'the PM is invalid';
    return mine.length > 1 || mine.some(function (c) { return c.familyId !== cardId(pm.id) || c.rarity !== pm.tier; }) ? 'the signature card is not the PM\'s' : null;
  }

  return { BALANCE: BALANCE, TARGETS: TARGETS, LIST: LIST, PLAYABLE: PLAYABLE, get: get, playable: playable, nameOf: nameOf, card: card, cardId: cardId, signText: signText,
    create: create, inHand: inHand, ability: ability, ownClicks: ownClicks, robotClicks: robotClicks, streak: streak, clicked: clicked, tick: tick,
    startYear: startYear, upgraded: upgraded, replaced: replaced, invalid: invalid };
});
