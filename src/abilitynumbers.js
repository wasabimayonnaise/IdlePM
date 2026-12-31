// Idle PM - every number of the 15 abilities, in one place (24.0; design/big-abilities.md). All of them are Balance numbers.
//   price  bonus passings, always the same (design/economy.md)      every  weeks it recharges
//   days   workdays it runs (5 are a week); none: it acts at once    pct    percent: passings, raw passings or speed
//   mult   how many times the speed in Construction                 work   the share of its Construction work a Job still needs
//   pay    bonus passings for each Job
// Nothing else reads the table: the tree, the rules, the page and the texts all ask value(state, id, key). What a PM changes about
// an ability (26.0, pms.js) comes in there and only there; the texts follow by themselves, because words() fills them in from it.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('./pms.js') : root.IdlePM.pms);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.abilitynumbers = api; }
})(typeof self !== 'undefined' ? self : this, function (PMS) {
  'use strict';
  const FIRST = 1400, MIDDLE = 7000, DEEP = 9000, EVERY = 12; // prices by the place on the board; the recharge they all share
  const NUMBERS = {
    'forecast': { price: FIRST, every: EVERY, days: 10, pct: 25 },
    'escalate': { price: MIDDLE, every: EVERY },
    'node-split': { price: DEEP, every: EVERY, work: 0.5 },
    'reroute': { price: FIRST, every: EVERY, work: 0.25 },
    'second-look': { price: MIDDLE, every: EVERY },
    'redesign': { price: DEEP, every: EVERY, pct: 65 },
    'pre-submittal-meeting': { price: FIRST, every: EVERY, pay: 150 },
    'fast-resubmit': { price: MIDDLE, every: EVERY },
    'blanket-permit': { price: DEEP, every: EVERY, days: 5, mult: 2 },
    'spare-crew': { price: FIRST, every: EVERY, days: 2 },
    'emergency-locate': { price: MIDDLE, every: EVERY },
    'night-shift': { price: DEEP, every: EVERY, days: 5, mult: 3 },
    're-splice': { price: FIRST, every: EVERY, pct: 50 },
    'rollback': { price: MIDDLE, every: EVERY },
    'launch-party': { price: DEEP, every: EVERY, days: 5, pct: 50 }
  };
  const LEAST_WORK = 0.25; // Reroute and Node Split together never leave a Job less than this share of its Construction work
  // One number of one ability in this run (state may be missing: the plain number). 0 when the ability has no such number.
  function value(state, id, key) {
    const n = NUMBERS[id];
    if (!n) throw new Error('abilities: no numbers for ' + id);
    const own = PMS.ability(state, id, key, n[key]); // the PM's favorite ability (26.0)
    return own === undefined ? n[key] || 0 : own;
  }
  const many = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };
  const SAY = {
    price: String, every: String, pct: String, pay: String,
    mult: function (n) { return n === 2 ? 'double' : n === 3 ? 'three times' : n + ' times'; },
    work: function (n) { return n === 0.5 ? 'half' : n === 0.25 ? 'a quarter of' : Math.round(n * 100) + '% of'; },
    days: function (n) { return n % 5 ? many(n, 'workday') : n === 5 ? 'a week' : many(n / 5, 'week'); }
  };
  // A text with its numbers in words: {days} "a week", {mult} "three times", {work} "half", {pct}, {pay}. For the short capital
  // lines: {x} "3", {time} "1 week".
  function words(state, id, text) {
    return text.replace(/\{(\w+)\}/g, function (_, k) {
      if (k === 'x') return String(value(state, id, 'mult'));
      if (k === 'time') { const n = value(state, id, 'days'); return n % 5 ? many(n, 'workday') : many(n / 5, 'week'); }
      return SAY[k](value(state, id, k));
    });
  }
  // What the favorite ability does with this PM, in a sentence, with the number they change and the plain one. {pct} and the
  // others that they don't change are filled in as in words().
  function favorite(pmId, one) { // one: said of a single ability (Dana's and Gordon's favorites are all of them)
    const f = PMS.get(pmId).fav, id = f.ability === 'all' ? 'forecast' : f.ability, per = f.per || 1; // all: every one has the same recharge
    return (one && f.one || f.does).replace('{new}', value({ pm: { id: pmId } }, id, f.key) / per).replace('{old}', NUMBERS[id][f.key] / per).replace(/\{(\w+)\}/g, function (_, k) { return SAY[k](value({ pm: { id: pmId } }, id, k)); });
  }
  return { favorite: favorite, NUMBERS: NUMBERS, LEAST_WORK: LEAST_WORK, value: value, words: words };
});
