// Abilities hand-test save (Build 14.0; Build 15.0 since the tree rework): a backup file for the game's Import backup.
// Plays seed 3 to the Q1 close (week 13 ready, the tech tree's window open), buys every unlock on the way to all 15 ability
// triangles and all 5 auto-clickers (line D's first circles since Build 15) through the engine's own buyUnlock (each line
// from its node, level 1 of everything before them), leaves the ends unbought, equips Night Shift, Emergency Locate and
// Second Look, and sets the bonus bank to 50,000. Issues stay on at the normal chance. Not part of the test suite.
// Usage: node tests/make-ability-save.js [output file]   (default ArtBoards/test-saves/<release>-abilities-test.json)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js'));
const T = require(path.join(ROOT, 'src/tree.js')), AB = require(path.join(ROOT, 'src/abilities.js'));
const AP = require(path.join(ROOT, 'tests/autoplay.js'));

const SEED = 3, BANK = 50000, EQUIP = ['night-shift', 'emergency-locate', 'second-look'];
const out = process.argv[2] || path.join(ROOT, 'ArtBoards/test-saves/' + SV.BUILD + '.0-abilities-test.json');
const fail = (m) => { console.error('make-ability-save: ' + m); process.exit(1); };

// The game's own new-run config (ui.js createRun): the shipped config with the week report shown automatically.
const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js'))));
cfg.autoWeekReport = true;
const s = AP.playMonth(E, cfg, { seed: SEED, strategy: 'good', months: 3 }).state;
if (s.phase === 'recap') E.continueToNextMonth(s);
if (s.phase === 'draft') E.pickCard(s, 0);
const w = E.treeWindow(s);
if (!w.open || w.quarter !== 1 || w.yearEnd) fail('not at the Q1 close (phase ' + s.phase + ', week ' + s.week + ')');

// Buy each target's line from its start, in order, with the engine's buyUnlock (it checks the window, needs and price).
const chain = (id) => { const c = []; for (let n = T.node(id); n; n = n.needs ? T.node(n.needs) : null) c.unshift(n.id); return c; };
const targets = AB.LIST.map((a) => a.node).concat(AB.AUTOS.map((a) => a.node));
s.bonusBank = 1e12; // enough for every price on the way; set to 50,000 afterwards
let buys = 0;
targets.forEach((id) => chain(id).forEach((nid) => {
  if (T.owned(s, nid)) return;
  const r = E.buyUnlock(s, nid);
  if (!r.ok) fail('could not buy ' + nid + ': ' + r.reason);
  buys++;
}));

// Slots: empty them (buyUnlock auto-equipped the first three bought), then equip the three asked for.
for (let i = 0; i < AB.SLOTS; i++) if (s.abilities.slots[i]) { const r = E.unequipAbility(s, i); if (!r.ok) fail('unequip ' + i + ': ' + r.reason); }
EQUIP.forEach((id, i) => { const r = E.equipAbility(s, id, i); if (!r.ok) fail('equip ' + id + ': ' + r.reason); });
s.bonusBank = BANK;

// Checks against the engine's own view.
const notOwned = AB.LIST.filter((a) => !T.owned(s, a.node)).map((a) => a.id).concat(AB.AUTOS.filter((a) => !T.owned(s, a.node)).map((a) => a.node));
if (notOwned.length) fail('not owned: ' + notOwned.join(', '));
const ends = T.nodes().filter((n) => n.kind === 'end' && T.owned(s, n.id));
if (ends.length) fail('ends bought: ' + ends.map((n) => n.id).join(', '));
if (s.config.issues.chance !== require(path.join(ROOT, 'src/config.js')).issues.chance) fail('issue chance changed');

const iso = new Date().toISOString();
const run = { id: 'run-abilities-test-' + Date.now().toString(36), build: SV.BUILD, seed: SEED, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
const text = SV.stringify(SV.makeSave(s, run, {}, iso));
const p = SV.parseSave(text);
if (!p.ok) fail('the save does not parse: ' + p.reason);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, text);
console.log(JSON.stringify({ file: path.relative(ROOT, out), bytes: Buffer.byteLength(text), build: SV.BUILD, version: p.envelope.version,
  year: s.year, week: s.week, phase: s.phase, window: w, nodesBought: buys, treeLevels: Object.keys(s.tree.levels).length,
  abilitiesOwned: AB.LIST.filter((a) => T.owned(s, a.node)).length, autosOwned: AB.AUTOS.filter((a) => T.owned(s, a.node)).length,
  slots: s.abilities.slots, bonusBank: s.bonusBank, issueChance: s.config.issues.chance, issueOpen: !!s.issue }, null, 1));
