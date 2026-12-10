// End rewards hand-test save (Build 16): a backup file for the game's Import backup.
// Plays seed 3 to the Q1 close (week 13 ready, the tech tree's window open), buys every unlock on the way to all ten draft,
// token and perk ends through the engine's own buyUnlock (each line from its node, level 1 of everything before them, the
// triangle before each end included, so their caps are 5), raises each end to the level below, fills the reserve with one
// card (as if Construction Manager had reserved it in March), and sets 3 tokens and a bonus bank of 50,000. Issues stay on
// at the normal chance. Not part of the test suite.
// Usage: node tests/make-ends-save.js [output file]   (default ArtBoards/test-saves/<release>-ends-test.json)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js'));
const T = require(path.join(ROOT, 'src/tree.js'));
const AP = require(path.join(ROOT, 'tests/autoplay.js'));

const SEED = 3, BANK = 50000, TOKENS = 3;
// Each end's level: enough to show its further steps (Capacity Lead 5: 5 cards and a 30% tier rise each; Construction
// Manager 3: twice a month and a 20% tier rise; Design Lead 2: two free rerolls at a quarter close).
const LEVELS = { 'ce-capacity-lead': 5, 'ce-long-range-plan': 2, 'design-design-lead': 2, 'design-design-standards': 2, 'permit-permit-lead': 2,
  'permit-friends-at-city-hall': 1, 'construction-construction-manager': 3, 'construction-ribbon-cutting': 2, 'activation-activation-lead': 1,
  'activation-fiscal-close-champion': 2 };
// The reserved card: the first of these Rare permanent perks not already in play (as if reserved in March).
const RESERVE_PREFS = ['permit-speed', 'activation-speed', 'construction-speed', 'design-speed', 'ce-speed', 'permit-queueAging', 'activation-smallLane'];
const out = process.argv[2] || path.join(ROOT, 'ArtBoards/test-saves/' + SV.BUILD + '.0-ends-test.json');
const fail = (m) => { console.error('make-ends-save: ' + m); process.exit(1); };

// The game's own new-run config (ui.js createRun): the shipped config with the week report shown automatically.
const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js'))));
cfg.autoWeekReport = true;
const s = AP.playMonth(E, cfg, { seed: SEED, strategy: 'good', months: 3 }).state;
if (s.phase === 'recap') E.continueToNextMonth(s);
if (s.phase === 'draft') E.pickCard(s, 0);
const w = E.treeWindow(s);
if (!w.open || w.quarter !== 1 || w.yearEnd) fail('not at the Q1 close (phase ' + s.phase + ', week ' + s.week + ')');

// Buy each end's line from its start, in order, then its levels, with the engine's buyUnlock (window, needs and price).
const chain = (id) => { const c = []; for (let n = T.node(id); n; n = n.needs ? T.node(n.needs) : null) c.unshift(n.id); return c; };
s.bonusBank = 1e12; // enough for every price on the way; set to 50,000 afterwards
let buys = 0;
Object.keys(LEVELS).forEach((id) => {
  chain(id).forEach((nid) => {
    if (T.owned(s, nid)) return;
    const r = E.buyUnlock(s, nid);
    if (!r.ok) fail('could not buy ' + nid + ': ' + r.reason);
    buys++;
  });
  while (T.level(s, id) < LEVELS[id]) {
    const r = E.buyUnlock(s, id);
    if (!r.ok) fail('could not raise ' + id + ' to ' + LEVELS[id] + ': ' + r.reason);
    buys++;
  }
});
s.bonusBank = BANK;
s.tokens = TOKENS;
const inPlay = s.equipped.concat(s.nextWeekCards).map((c) => c.familyId);
const reservedId = RESERVE_PREFS.find((id) => inPlay.indexOf(id) < 0);
if (!reservedId) fail('every reserve choice is already in play');
Object.assign(s.cardReserve, { card: { familyId: reservedId, rarity: 'A' }, year: 1, week: 12, month: 2, used: 1, key: '1:2' });

// Checks against the engine's own view.
const wrong = Object.keys(LEVELS).filter((id) => T.level(s, id) !== LEVELS[id]);
if (wrong.length) fail('levels not as asked: ' + wrong.join(', '));
if (Object.keys(T.END_OF).length < 10) fail('the engine does not know the ten ends');
if (s.config.issues.chance !== require(path.join(ROOT, 'src/config.js')).issues.chance) fail('issue chance changed');

const iso = new Date().toISOString();
const run = { id: 'run-ends-test-' + Date.now().toString(36), build: SV.BUILD, seed: SEED, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
const text = SV.stringify(SV.makeSave(s, run, {}, iso));
const p = SV.parseSave(text);
if (!p.ok) fail('the save does not parse: ' + p.reason);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, text);
console.log(JSON.stringify({ file: path.relative(ROOT, out), bytes: Buffer.byteLength(text), build: SV.BUILD, version: p.envelope.version,
  year: s.year, week: s.week, phase: s.phase, window: w, nodesBought: buys, ends: LEVELS, reserved: s.cardReserve.card,
  tokens: s.tokens + ' / ' + E.maxTokens(s), draftCards: E.draftCount(s), bonusBank: s.bonusBank, equipped: s.equipped.map((c) => c.familyId + ':' + c.rarity) }, null, 1));
