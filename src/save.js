// Idle PM - save format, autosave storage, tab lock, backup validation and run seeds. No DOM; storage is passed in.
//
// Envelope (one JSON object, stored under KEYS.run and used as the backup file format):
//   { format: 'idlepm-save', version, savedAt (ISO), build,
//     run:   { id, build, seed, seedSource: 'random'|'chosen'|'url', custom, customOptions[], startedAt, projectId?, length, kept?, pm }, (run identity, for later history;
//            projectId, from Year 2 on: the first year's run id; each year of a Project is its own run id, '<projectId>-y<N>';
//            length, kept: the Project's length, see projects.js; pm: its PM's id, or null, see pms.js;
//            build = the game build the run started in, kept when continued; 'unknown' for saves made before it existed)
//     ui:    { reportMinimized, recapHidden, view: null|'upgrade'|'replace', replaceOffer, upgradeSel, treeSeen }, (which report view was
//            open; treeSeen: the last quarter close whose tech tree already opened on its own, e.g. 'y1q1')
//     state: the engine state as plain JSON (non-finite numbers tagged, wall-clock time dropped), including state.stats,
//     history: (backup files only) the game history section, see history.js,
//     record: (backup files only) the permanent record, see record.js }
// Version 2 (Build 10) added state.stats. Version-1 saves are migrated with every counted stat marked "not tracked".
// Version 3 (Build 12) replaced goal credit with bonus passings (state.bonusBank) and added years (state.year).
// Version 4 (Build 13) added the tech tree (state.tree, rules in state.config.tree).
// Version 5 (Build 14) added abilities and auto-clickers (state.abilities), the issue plan a week ahead
// (state.nextIssuePlan) and issue-added work on each unit of work (unit.issue).
// Version 6 (Build 15) redrew the tech tree: four lines from a levelled start node, levelled ends, caps by shape, the
// auto-clickers on their own line D (state.abilities.auto.acc), and state.tree.redrawn for the one-time notice.
// Version 7 (Build 16) made the ten draft, token and perk ends buyable: their numbers (state.config.ends), the 'ends'
// random stream, Construction Manager's reserved card (state.cardReserve), the free rerolls left in an open draft
// (state.draft.free), and on cards: weeks (a week card's weeks left, Ribbon Cutting), up (a draft card's tier rise) and
// champion (Fiscal Close Champion's card in a draft).
// Version 8 (Build 17) is cards v2 (design: ArtBoards/cards-v2.md until it moves to design/): the run's card list in the
// definition format (kind, star, opening, effects), its draft rules (state.config.dealing), the 'cards' random stream,
// Ready cards (state.readyCards), the previous draft's families (state.lastDraft), the open draft's shown families
// (state.draft.shown), and on Jobs: sentBack (times sent back to an earlier milestone), slotCard (the card whose extra slot
// it started in, by milestone) and moved (milestones where the player reordered it).
// Version 10 (Build 19, Special Jobs; it stays 10 for all of release 19.0) has the new week: 120 / 90 / 45 real seconds at three
// speeds, so every stored game time doubled, and real time per speed is counted under the speed's name (stats.speedKey).
// It also has the Special Jobs: their rules (state.config.special), random stream (rng.special) and state (state.special), and
// on Jobs: special, hp and dueAbs, or meter; wasEscalation, returned, roseYear, bumped (it made room for an Escalation). A save without them is filled in on load.
// Version 11 (Build 20, new Jobs; design/jobs.md) has the rules a year's Jobs are made by (state.config.jobRules) and, on such a
// Job: lines, load, housingsKnown, noPermit, and made (what Design and the permit review will find, until they do). A year begun
// before it has none of them: it ends on the old Job rules, and state.config.nextYear holds what its next year starts with.
// Version 12 (Build 21, later years) has the new growth from year to year (state.config.years) and the "Bring in a Job" pad: its
// numbers (state.config.intakePad), random stream (rng.intake) and state (state.intake), and padJob on the Jobs it brought in.
// Version 13 (Build 22, holding) has the numbers of a held press (state.config.hold) and counts held clicks (stats.input.held).
// Version 14 (Release 24.0, new abilities; design/big-abilities.md) has their new rules: what an ability still running or armed did
// ends with the old version; state.abilities.splits counts the Jobs Node Split made (each has split: { root, name, n });
// state.undo is what the last issue did, for Rollback; a Job sent back from Permitting keeps permitWas (its work there).
// Version 15 (Release 25.0, Project lengths) has run.length (0, Endless, for every run begun before) and run.kept, and counts the
// year's best moments (stats.feats: not tracked for the year under way when an older save is loaded).
// Version 16 (Release 26.0, PMs) has run.pm and, only in a Project with a PM, state.pm (pms.js); the PM's signature card is in
// state.equipped. Every run begun before has no PM.
// Version 17 (Release 26.1, the other seven PMs) lets run.pm be any of the ten. state.pm has more for four of them (pms.js), Vic's runs
// have rng.coin and a held win issue.pending.coin, Peg's year can begin with state.opening.keep (the perks she can keep), a month's
// result can have `interest`, and a cleared Job `jackpot`. Nothing changes for a game begun before.
// The gameplay snapshot never holds timers, pointer, focus, hover or Crew Check-In state.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const config = isNode ? require('./config.js') : root.IdlePM.config;
  const engine = isNode ? require('./engine.js') : root.IdlePM.engine;
  const stats = isNode ? require('./stats.js') : root.IdlePM.stats;
  const history = isNode ? require('./history.js') : root.IdlePM.history;
  const tree = isNode ? require('./tree.js') : root.IdlePM.tree;
  const record = isNode ? require('./record.js') : root.IdlePM.record;
  const projects = isNode ? require('./projects.js') : root.IdlePM.projects;
  const pms = isNode ? require('./pms.js') : root.IdlePM.pms;
  const api = factory(engine, stats, history, config, tree, record, projects, pms);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.save = api; }
})(typeof self !== 'undefined' ? self : this, function (E, ST, H, CFG, TR, REC, PJ, PMS) {
  'use strict';

  const FORMAT = 'idlepm-save';
  const VERSION = 17;
  const BUILD = '27';                  // game build; also recorded in each run's metadata when it starts
  const KEYS = { run: 'idlepm:run', history: 'idlepm:history', historyDamaged: 'idlepm:history-damaged', record: 'idlepm:record', recordDamaged: 'idlepm:record-damaged', lock: 'idlepm:lock', ping: 'idlepm:ping', probe: 'idlepm:probe' };
  const CHECKPOINT_MS = 5000;          // autosave interval while a week is running
  const MAX_IMPORT_CHARS = 20 * 1024 * 1024;
  const SEED_MAX = 4294967295;         // seeds are 32-bit unsigned integers
  const RANDOM_SEED_MAX = 999999999;   // random seeds stay at most 9 digits so they are easy to type
  const PHASES = ['opening', 'ready', 'running', 'friday', 'draft', 'recap'];
  const RNG_STREAMS = ['arrivals', 'issues', 'draft', 'opening', 'risk', 'reroll', 'scope', 'reserve', 'reserveBase', 'ends', 'cards', 'special', 'intake'];

  // Older saves are upgraded one version at a time: MIGRATIONS[n] turns a version-n envelope into version n+1.
  // A later phase that adds fields (stat counters, history) adds a step here that marks them not tracked.
  const MIGRATIONS = {
    // v1 (Build 9) -> v2 (Build 10): stats did not exist, so every counted group is "not tracked" for the whole run.
    // Stats that the saved game already records exactly (deliveries, Jobs, issues, tokens, one-shots, loadout) are
    // computed from it by stats.snapshot(), so they are complete for a migrated run too. run.build is kept as it was.
    1: function (e) { e.version = 2; e.state.stats = ST.notTracked(); return e; },
    // v2 (Builds 10-11) -> v3 (Build 12): goal credit is gone. All progress is kept (Jobs, perks, tokens, the weeks and
    // months played); the bonus bank starts at 0 and the run is Year 1. The rules stored in the save are brought up to
    // Build 12: the sign-off and Fiscal Close cards (now bonus passings), the click value and the year growth.
    // Settled weeks and closed months keep their raw passings and lose their goal credit; a closed month's MET is
    // recomputed on raw passings (the Build 12 rule). Sign-offs that Jobs still in progress already earned are kept at
    // their Build 12 value (x4: 5/10/15/25 became 20/40/60/100) and pay bonus passings when those Jobs clear.
    2: function (e) { e.version = 3; migrateToBonus(e.state); return e; },
    // v3 (Build 12) -> v4 (Build 13): the tech tree starts empty and the bonus bank is kept to spend in it.
    3: function (e) {
      e.version = 4;
      e.state.config.tree = JSON.parse(JSON.stringify(CFG.tree));
      e.state.tree = TR.create();
      return e;
    },
    // v4 (Build 13) -> v5 (Build 14): abilities. Nothing is running or cooling and no Job has issue-added work. Abilities
    // whose triangles are bought are owned and fill the slots in the order they were bought (the tree keeps its levels in
    // purchase order); auto-clickers already bought start working. The coming week's issue is planned when it starts.
    4: function (e) {
      e.version = 5;
      const s = e.state, ab = E.newAbilities();
      Object.keys((s.tree && s.tree.levels) || {}).forEach(function (id) {
        const a = E.abilities.LIST.find(function (x) { return x.node === id; });
        const slot = ab.slots.indexOf(null);
        if (a && s.tree.levels[id] > 0 && slot >= 0) ab.slots[slot] = a.id;
      });
      s.abilities = ab;
      s.nextIssuePlan = null;
      s.jobs.forEach(function (j) {
        if (j.cur) j.cur.issue = 0;
        if (Array.isArray(j.h)) j.h.forEach(function (h) { h.issue = 0; });
      });
      return e;
    },
    // v5 (Build 14) -> v6 (Build 15): the tech tree is redrawn (design/tree-v2.md section 6). Every owned unlock keeps its
    // id and ownership; a bought start node is level 1 and bought ends are level 1. Line A's second triangle was the
    // auto-clicker: it is renamed (a new id, still owned), and the old id is now line D's first upgrade, which starts at
    // level 2 when the old triangle was owned. The save's price rules are kept; the caps are Build 15's. Levels above a
    // new cap are removed, highest first, and each is refunded to the bonus bank at its plain price (that level's price under
    // the save's rules without the ownedGrowth multiplier, so a long game cannot refund a huge sum); levels under a new,
    // higher cap stay. Abilities, slots and cooldowns are kept.
    5: function (e) {
      e.version = 6;
      const s = e.state, c = s.config.tree;
      ['capPerTriangle', 'startLevels', 'startGrowth', 'capPerStartLevel'].forEach(function (k) { c[k] = CFG.tree[k]; });
      c.baseCaps = JSON.parse(JSON.stringify(CFG.tree.baseCaps));
      const old = (s.tree && s.tree.levels) || {}, levels = {};
      Object.keys(old).forEach(function (id) {
        if (!(old[id] > 0) || !TR.node(id)) return;
        if (AMP_RENAMES_15[id]) { levels[AMP_RENAMES_15[id]] = 1; levels[id] = 2; }
        else levels[id] = TR.node(id).kind === 'upgrade' ? old[id] : 1;
      });
      s.tree.levels = levels;
      let refund = 0, removed = 0;
      Object.keys(levels).forEach(function (id) {
        while (levels[id] > TR.cap(s, id)) {
          levels[id]--; removed++;
          refund += TR.price(s, id, levels[id], true);
        }
      });
      s.bonusBank += refund;
      // The one-time notice (ui.js startRun) only for a game that owned something in the old tree.
      if (Object.keys(levels).length) s.tree.redrawn = { refund: refund, levels: removed };
      if (s.abilities) s.abilities.auto.acc = {};
      return e;
    },
    // v6 (Build 15) -> v7 (Build 16): the ten draft, token and perk ends can be bought. Their rules (config.ends) and
    // random stream are added; no card is reserved and no reserve is used; an open draft has no free rerolls; week cards
    // already in play keep their one week. The ten ends could not be bought in Build 15, so their levels start at 0 (a
    // level an older build sold is refunded at its plain price, like the Build 15 redraw).
    6: function (e) {
      e.version = 7;
      const s = e.state;
      s.config.ends = JSON.parse(JSON.stringify(CFG.ends));
      s.rng.ends = E.endsSeed(s.seeds);
      s.cardReserve = E.newCardReserve();
      if (s.draft) s.draft.free = 0;
      const levels = (s.tree && s.tree.levels) || {};
      let refund = 0;
      Object.keys(TR.END_OF).forEach(function (type) {
        const id = TR.END_OF[type];
        if (['draftCards', 'tokenBank', 'freeRerolls', 'designPerks', 'permitUpgrade', 'cityHall', 'reserve', 'weekCards', 'sOdds', 'champion'].indexOf(type) < 0) return;
        while (levels[id] > 0) { levels[id]--; refund += TR.price(s, id, levels[id], true); }
        delete levels[id];
      });
      s.bonusBank += refund;
      return e;
    },
    // v7 (Build 16) -> v8 (Build 17): cards v2. A run keeps its own copy of the card list, so the list is replaced with this
    // build's pool (or new cards would never appear in an old run); the 43 families a Build 16 game could hold keep their ids
    // and numbers, so hands, the reserved card and running week cards keep working. The opening and draft rules come with
    // it; the previous-draft memory starts empty, no card is Ready, and an open draft has shown only its offers (and its
    // rerolled-away cards).
    7: function (e) {
      e.version = 8;
      const s = e.state, c = s.config;
      c.cardFamilies = cards19();
      c.openingDraft = JSON.parse(JSON.stringify(CFG.openingDraft));
      c.dealing = JSON.parse(JSON.stringify(CFG.dealing));
      s.rng.cards = E.cardsSeed(s.seeds);
      s.readyCards = [];
      s.lastDraft = [];
      if (s.draft) {
        const shown = (s.draft.discarded || []).slice();
        (s.draft.offered || []).forEach(function (x) { if (shown.indexOf(x.familyId) < 0) shown.push(x.familyId); });
        s.draft.shown = shown;
      }
      return e;
    },
    // v8 (Build 17) -> v9 (Build 18): issues v2. The run's issue rules are replaced with this build's (its weekly chance and
    // timing kept, as a test option may have set them). An issue plan made already is kept as it was (a milestone, no
    // issue named): it happens as in Build 17, the issue drawn when it fires, so a Forecast shown stays true. The repeat
    // rules start from this year's issue log (and an open issue): each issue seen, and the last one in each milestone.
    // The fun issues seen start empty. An open issue keeps its options and its held result, its effects translated one to
    // one into Build 18's kinds (engine upgradeIssueKinds: City requests more drawings keeps its fixed 0.5-day redo).
    8: function (e) {
      e.version = 9;
      const s = e.state, c = s.config, old = c.issues;
      c.issues = JSON.parse(JSON.stringify(CFG.issues));
      ['chance', 'earliest', 'latest', 'retryDays', 'lastRetry'].forEach(function (k) { if (typeof old[k] === 'number') c.issues[k] = old[k]; });
      const seen = [], last = {};
      s.issueLog.concat(s.issue ? [s.issue] : []).forEach(function (r) {
        if (!r || typeof r.templateId !== 'string') return;
        if (seen.indexOf(r.templateId) < 0) seen.push(r.templateId);
        if (typeof r.stage === 'string') last[r.stage] = r.templateId;
      });
      s.issueSeenYear = seen; s.issueLast = last;
      s.funSeen = []; s.funEver = [];
      s.weekPlan = null;
      if (s.nextIssuePlan === undefined) s.nextIssuePlan = null;
      // An open issue keeps its options, in Build 18's effect kinds (spec 10.15).
      E.upgradeIssueKinds(s);
      // Issues v2 step 4 (spec 8): the run's card list is refreshed (the retuned cards' words and effects; every id is
      // kept, so hands, the reserve and running cards keep working). Resubmittal Day is a Ready card now: a running or
      // queued one is held as Ready instead (one per family, rule 14).
      c.cardFamilies = cards19();
      ['activeWeekCards', 'nextWeekCards'].forEach(function (k) {
        if (!Array.isArray(s[k])) return;
        s[k] = s[k].filter(function (card) {
          const def = c.cardFamilies.find(function (f) { return f.id === card.familyId; });
          if (!def || !def.ready) return true;
          s.readyCards = s.readyCards || [];
          if (!s.readyCards.some(function (r) { return r.familyId === card.familyId; })) s.readyCards.push({ familyId: card.familyId, rarity: card.rarity });
          return false;
        });
      });
      // Window Buffer tops out at 6 levels (spec 10.14): a 7th is removed and refunded at its plain price, like the Build 15
      // redraw, and the board says so once (ui.js startRun).
      const lv = (s.tree && s.tree.levels) || {};
      let refund = 0, removed = 0;
      Object.keys(lv).forEach(function (id) {
        if (!TR.node(id)) return;
        while (lv[id] > TR.cap(s, id)) { lv[id]--; removed++; refund += TR.price(s, id, lv[id], true); }
      });
      if (removed) { s.bonusBank += refund; s.tree.capRefund = { refund: refund, levels: removed }; }
      return e;
    },
    // v9 (Build 18) -> v10 (Build 19): the new week length and speeds (Special Jobs spec, section 1). A week went from 60 to
    // 120 game seconds, so the run's week and every stored game time double (a test run's own week length too): the board
    // stands at the same day and hour, a running effect and a planned issue keep their workdays. A click is worth half, so
    // clicks do the same work per game week. The value is this build's, not the old one halved: the step from version 2
    // already copies it, and it must be halved only once. 1x becomes slow, 1.5x medium, 3x and 5x fast. Real time played at
    // the old speeds stays as it was, under the old keys ("Older speeds" in the stats).
    // Not scaled, as they are not in game ms: cooldowns and ability effects (weeks), effects' days, work (workdays).
    9: function (e) {
      e.version = 10;
      const s = e.state, c = s.config, k = WEEK_SCALE_10;
      E.upgradeIssueKinds(s); // a version 9 save made before Build 18's effect kinds (an unreleased build's); no change otherwise
      // Numbers only: an unset time is null, missing or the saved form of Infinity.
      const scale = function (o, keys) { if (o) keys.forEach(function (n) { if (typeof o[n] === 'number') o[n] *= k; }); };
      const old = c.timeSpeeds.indexOf(s.timeSpeed);
      c.weekSeconds *= k;
      c.timeSpeeds = CFG.timeSpeeds.slice();
      c.followUp = JSON.parse(JSON.stringify(CFG.followUp));
      s.timeSpeed = c.timeSpeeds[Math.min(Math.max(0, old), c.timeSpeeds.length - 1)];
      scale(s, ['simMs', 'reserveCheckMs']);
      Object.keys(s.schedule || {}).forEach(function (w) { (s.schedule[w] || []).forEach(function (b) { scale(b, ['atMs']); }); });
      s.jobs.forEach(function (j) {
        scale(j, ['arrivedAbs', 'enteredAbs', 'clearedAtMs']);
        Object.keys(j.cardFlags || {}).forEach(function (f) { if (f.indexOf('handoff:') === 0) scale(j.cardFlags, [f]); });
      });
      s.tempMods.forEach(function (m) { scale(m, ['untilAbs', 'fromAbs', 'leftMs', 'fromLeftMs']); });
      [s.issuePlan, s.weekPlan, s.nextIssuePlan, s.issue, s.lastIssueResult].concat(s.issueLog).forEach(function (x) { scale(x, ['atMs']); });
      if (s.abilities) { scale(s.abilities.auto, ['next']); s.abilities.log.forEach(function (x) { scale(x, ['simMs']); }); }
      const sim = s.stats && s.stats.sim;
      if (sim && typeof sim === 'object') {
        scale(sim, ['ms']);
        Object.keys(sim.stages).forEach(function (id) { scale(sim.stages[id], ['busy', 'avail', 'queue']); });
        ST.SPEED_NAMES.forEach(function (n) { sim.runMsBySpeed[n] = 0; });
      }
      return e;
    },
    // v10 (Build 19) -> v11 (Build 20): new Jobs (design/jobs.md, section 11). A click is worth this build's value at once. The
    // Jobs, the schedule and the rest of the year stay on the old Job rules, with the old words of the cards that go by
    // passings now; the new rules and those cards wait in config.nextYear for the next year (engine startNextYear).
    10: function (e) {
      e.version = 11;
      const c = e.state.config, ids = Object.keys(jobCards19());
      c.followUp.workDaysPerClickAt1x = CFG.followUp.workDaysPerClickAt1x;
      c.nextYear = JSON.parse(JSON.stringify({ jobRules: CFG.jobRules, cards: CFG.cardFamilies.filter(function (f) { return ids.indexOf(f.id) >= 0; }) }));
      return e;
    },
    // v11 (Build 20) -> v12 (Build 21): a year under way keeps its goal and its Jobs; the next one follows this build's rules,
    // which are read only as it starts (engine startNextYear).
    11: function (e) {
      e.version = 12;
      const s = e.state;
      s.config.years = JSON.parse(JSON.stringify(CFG.years));
      s.config.intakePad = JSON.parse(JSON.stringify(CFG.intakePad));
      s.rng.intake = E.intakeSeed(s.seeds);
      s.intake = E.newIntake(CFG.intakePad);
      // One issue's text has proper quote marks now; a run keeps its own copy of the issues.
      const said = CFG.issues.templates.find(function (t) { return /“pedestal”/.test(t.text); });
      ((s.config.issues && s.config.issues.templates) || []).forEach(function (t) { if (t.id === said.id) t.text = said.text; });
      return e;
    },
    // v12 (Build 21) -> v13 (Build 22): holding. The two new unlocks sit on a split of Construction's line A; every unlock keeps
    // its id, so what is bought stays where it is.
    12: function (e) {
      e.version = 13;
      const s = e.state;
      s.config.hold = JSON.parse(JSON.stringify(CFG.hold));
      s.config.robots = JSON.parse(JSON.stringify(CFG.robots));
      // Holding makes later years easier, so they grow less (25% before): from the run's next year on, as this year's Jobs are made.
      s.config.years = JSON.parse(JSON.stringify(CFG.years));
      if (s.stats && s.stats.input && typeof s.stats.input === 'object') s.stats.input.held = 0;
      return e;
    },
    // v13 (22.0 and 23.0) -> v14 (24.0): the 15 abilities have new effects. Bought and equipped ones stay so, without refunds.
    // One that is recharging keeps its remaining time; one that was running or armed ends here and is ready to use. A lost
    // roll held for an old ability's offer keeps its result; Second Look is offered on it when it is equipped and ready.
    13: function (e) {
      e.version = 14;
      const s = e.state, ab = s.abilities;
      if (!isObj(ab)) return e; // validateRawState says what is wrong
      const over = (Array.isArray(ab.effects) ? ab.effects : []).map(function (fx) { return fx && fx.id; }).concat(Object.keys(ab.armed || {}));
      ab.readyAt = ab.readyAt || {};
      over.forEach(function (id) { delete ab.readyAt[id]; });
      ab.effects = [];
      ab.splits = 0;
      delete ab.armed; delete ab.forecast; delete ab.avoided;
      (Array.isArray(s.jobs) ? s.jobs : []).forEach(function (j) { if (j) delete j.blanket; });
      const p = s.issue && s.issue.pending, look = Array.isArray(ab.slots) ? ab.slots.indexOf('second-look') : -1;
      if (p && p.ability !== 'second-look') { if (look >= 0 && ab.readyAt['second-look'] === undefined) { p.ability = 'second-look'; p.slot = look; } else p.ability = null; }
      return e;
    },
    // v14 (24.0) -> v15 (25.0): the Project is Endless, which is how it was played. The year's best moments were not counted.
    14: function (e) {
      e.version = 15;
      if (isObj(e.run)) { e.run.length = PJ.ENDLESS; delete e.run.kept; }
      if (isObj(e.state) && isObj(e.state.stats)) e.state.stats.feats = ST.NOT_TRACKED;
      return e;
    },
    // v15 (25.0) -> v16 (26.0): no PM, which is how it was played.
    15: function (e) {
      e.version = 16;
      if (isObj(e.run)) e.run.pm = null;
      if (isObj(e.state)) delete e.state.pm;
      return e;
    },
    // v16 (26.0) -> v17 (26.1): no PM, Dana, Theo or Jules, which all play on as they were.
    16: function (e) { e.version = 17; return e; }
  };
  // The seven cards that went by housings in Capacity Engineering and Design until Build 19 (by passings since), as they were.
  function jobCards19() {
    const out = {}, multi = { effects: [{ hook: 'speed', type: 'speedPct', value: 'v', if: { housingsAtLeast: 2 } }], text: 'Multi-housing Jobs work {v}% faster in {stage}.', trigger: 'Job has 2+ housings.' };
    ['ce', 'design'].forEach(function (stage) { ['milestoneCredit', 'smallLane'].forEach(function (m) { // the other milestones' cards still go by housings
      const f = CFG.cardFamilies.find(function (x) { return x.id === 'permit-' + m; });
      out[stage + '-' + m] = { effects: f.effects, text: f.text, trigger: f.trigger };
    }); });
    out['ce-overbuilt'] = out['design-poleLoading'] = multi;
    out['ce-stickyNote'] = { effects: [{ hook: 'queueOrder', type: 'place', rule: 'smallestFirst' }, { hook: 'speed', type: 'speedPct', value: 'v' }], text: '{stage} Jobs start smallest first (fewest housings) and work {v}% faster.' };
    return out;
  }
  // This build's card list with those seven as in Build 19, for the steps that give an old run the current list.
  function cards19() {
    const old = jobCards19();
    return JSON.parse(JSON.stringify(CFG.cardFamilies.map(function (f) { return Object.assign({}, f, old[f.id]); })));
  }
  const WEEK_SCALE_10 = 120 / 60; // Build 19's week over Build 18's, in game seconds
  // Build 14's line A second triangles (the auto-clickers) and their Build 15 ids; the old ids are line D's first upgrades.
  const AMP_RENAMES_15 = { 'ce-desk-autopilot': 'ce-capacity-planner', 'design-batch-plot': 'design-cad-station', 'permit-status-bot': 'permit-permit-clerk',
    'construction-check-in-radio': 'construction-crew-dispatch', 'activation-auto-provisioning': 'activation-cutover-desk' };
  const SIGN_OFF_V3 = { 5: 20, 10: 40, 15: 60, 25: 100 };
  function migrateToBonus(s) {
    const c = s.config;
    const now = function (id) { return CFG.cardFamilies.find(function (f) { return f.id === id; }); };
    c.cardFamilies = c.cardFamilies.map(function (f) {
      const cur = now(f.id);
      return cur && (f.mechanic === 'milestoneCredit' || f.category === 'fiscal') ? JSON.parse(JSON.stringify(cur)) : f;
    });
    c.followUp = JSON.parse(JSON.stringify(CFG.followUp));
    c.years = JSON.parse(JSON.stringify(CFG.years));
    s.year = 1; s.bonusBank = 0; s.pastYears = [];
    s.yearStartTokens = c.rerolls.startTokens;
    s.totals = { rawPassings: s.totals.rawPassings, bonusPassings: 0 };
    s.runTotals = { rawPassings: s.runTotals.rawPassings, bonusPassings: 0 };
    s.settlements = s.settlements.map(function (st) {
      return { week: st.week, cardsInEffect: st.cardsInEffect, rawPassings: st.rawPassings, bonusPassings: 0, migrated: true,
        lines: st.lines.map(function (l) { return { jobId: l.jobId, name: l.name, hub: l.hub, raw: l.raw, bonus: 0, bonuses: [] }; }),
        weeklyBonuses: [], notApplied: [] };
    });
    // The open recap is the same object as the latest month result; both get the same change so they still match.
    const month = function (r) {
      const out = {};
      Object.keys(r).forEach(function (k) { if (k !== 'goalCredit') out[k] = r[k]; });
      out.met = r.rawPassings >= r.target;
      out.bonusPassings = 0; out.payout = 0; out.bankAfter = 0; out.migrated = true;
      out.weeks = (r.weeks || []).map(function (w) { return { week: w.week, rawPassings: w.rawPassings, bonusPassings: 0 }; });
      return out;
    };
    s.monthResults = s.monthResults.map(month);
    if (s.recap) s.recap = month(s.recap);
    s.jobs.forEach(function (j) {
      j.signOffs = (j.milestoneCredits || []).map(function (m) {
        return { label: m.label, bonus: SIGN_OFF_V3[m.credit] !== undefined ? SIGN_OFF_V3[m.credit] : m.credit * 4, stage: m.stage };
      });
      delete j.milestoneCredits;
    });
  }

  // ---------- seeds ----------
  function parseSeed(text) {
    const s = String(text === undefined || text === null ? '' : text).trim().replace(/[,_\s]/g, '');
    if (!s) return { ok: true, seed: null }; // blank = random
    if (!/^\d+$/.test(s)) return { ok: false, reason: 'A seed is a whole number from 0 to ' + SEED_MAX.toLocaleString('en-US') + ' (digits only).' };
    const n = Number(s);
    if (!Number.isSafeInteger(n) || n > SEED_MAX) return { ok: false, reason: 'That seed is too large. Use a whole number from 0 to ' + SEED_MAX.toLocaleString('en-US') + '.' };
    return { ok: true, seed: n };
  }
  // uint32: optional source of a random 32-bit integer (crypto when available). Only picks the seed;
  // all gameplay randomness stays on the engine's seeded streams.
  function randomSeed(uint32) {
    let u;
    if (uint32) u = uint32();
    else if (typeof crypto !== 'undefined' && crypto.getRandomValues) u = crypto.getRandomValues(new Uint32Array(1))[0];
    else u = Math.floor(Math.random() * 4294967296);
    return 1 + (u % RANDOM_SEED_MAX);
  }

  // ---------- gameplay snapshot ----------
  // Deep copy to plain JSON: frozen objects become plain, Infinity/NaN are tagged, wall-clock time is dropped.
  function encodeValue(v) {
    if (typeof v === 'number') return isFinite(v) ? v : { $nonFinite: String(v) };
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(function (x) { return x === undefined ? null : encodeValue(x); });
    const out = {};
    Object.keys(v).forEach(function (k) { if (v[k] !== undefined && typeof v[k] !== 'function') out[k] = encodeValue(v[k]); });
    return out;
  }
  function decodeValue(v) {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(decodeValue);
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === '$nonFinite') {
      const t = v.$nonFinite;
      if (t === 'Infinity') return Infinity;
      if (t === '-Infinity') return -Infinity;
      if (t === 'NaN') return NaN;
      throw new Error('Unknown number tag ' + JSON.stringify(t));
    }
    const out = {};
    keys.forEach(function (k) { out[k] = decodeValue(v[k]); });
    return out;
  }
  function encodeState(state) {
    const s = encodeValue(state);
    s.lastRealMs = null; // a browser timestamp, rebased on load
    delete s.still;      // an ability's effect is over after a reload; what it did is in the save
    return s;
  }
  function deepFreeze(o) {
    Object.values(o).forEach(function (v) { if (v && typeof v === 'object') deepFreeze(v); });
    return Object.freeze(o);
  }
  const same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  function relinkPushes(r) {
    if (!r || !Array.isArray(r.pushGroups) || !Array.isArray(r.pushes)) return;
    r.pushGroups.forEach(function (g) {
      g.jobs = g.jobs.map(function (j) { return r.pushes.find(function (p) { return p.jobId === j.jobId && same(p, j); }) || j; });
    });
  }
  // Rebuild a live engine state. The engine shares a few read-only objects (a recap's pushGroups list its pushes,
  // the open recap is the latest monthResults entry, lastIssueResult is the latest issueLog entry) and freezes
  // settlements and recaps; both are restored here. A running week comes back paused (manual Resume) and the
  // clock is rebased to nowMs, so no time passes while the game was closed.
  function decodeState(raw, nowMs) {
    const s = decodeValue(raw);
    s.monthResults.forEach(relinkPushes);
    if (s.recap) {
      relinkPushes(s.recap);
      const m = s.monthResults.find(function (r) { return r.monthIndex === s.recap.monthIndex && same(r, s.recap); });
      if (m) s.recap = m;
    }
    if (s.lastIssueResult) {
      const l = s.issueLog.find(function (x) { return x.id === s.lastIssueResult.id && same(x, s.lastIssueResult); });
      if (l) s.lastIssueResult = l;
    }
    s.settlements.forEach(deepFreeze);
    s.monthResults.forEach(deepFreeze);
    if (s.recap) deepFreeze(s.recap);
    if (s.phase === 'running') s.paused = true;
    s.lastRealMs = nowMs;
    return s;
  }

  // ---------- envelope ----------
  function cleanUi(ui) {
    ui = ui || {};
    return { reportMinimized: !!ui.reportMinimized, recapHidden: !!ui.recapHidden,
      view: ui.view === 'upgrade' || ui.view === 'replace' ? ui.view : null,
      replaceOffer: Number.isInteger(ui.replaceOffer) ? ui.replaceOffer : null,
      upgradeSel: typeof ui.upgradeSel === 'string' ? ui.upgradeSel : null, treeSeen: typeof ui.treeSeen === 'string' ? ui.treeSeen : null };
  }
  // historyEntries: only for backup files (Export); the autosave keeps history under its own key.
  // record: only for backup files too.
  function makeSave(state, run, ui, savedAt, historyEntries, record) {
    const env = { format: FORMAT, version: VERSION, savedAt: savedAt || new Date().toISOString(), build: BUILD,
      run: Object.assign({}, run), ui: cleanUi(ui), state: encodeState(state) };
    if (historyEntries) env.history = H.section(historyEntries);
    if (record) env.record = REC.section(record);
    return env;
  }
  function stringify(env) { return JSON.stringify(env); }

  function migrate(env, migrations, target) {
    migrations = migrations || MIGRATIONS;
    target = target || VERSION;
    let e = env;
    while (e.version < target) {
      const step = migrations[e.version];
      if (!step) throw new Error('No upgrade path from save version ' + e.version + '.');
      const from = e.version;
      e = step(JSON.parse(JSON.stringify(e)));
      if (e.version !== from + 1) throw new Error('Save upgrade from version ' + from + ' did not produce version ' + (from + 1) + '.');
    }
    return e;
  }

  // ---------- validation ----------
  const isObj = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
  const isInt = function (v, lo, hi) { return Number.isInteger(v) && v >= (lo === undefined ? -Infinity : lo) && v <= (hi === undefined ? Infinity : hi); };
  function check(cond, msg) { if (!cond) throw new Error(msg); }
  function validateRun(run) {
    check(isObj(run), 'run details are missing');
    check(isInt(run.seed, 0, SEED_MAX), 'the run seed is missing or invalid');
    check(['random', 'chosen', 'url'].indexOf(run.seedSource) >= 0, 'the seed source is invalid');
    check(typeof run.custom === 'boolean', 'the custom-settings flag is missing');
    check(Array.isArray(run.customOptions) && run.customOptions.every(function (x) { return typeof x === 'string'; }), 'the custom options list is invalid');
    if (run.length === undefined) run.length = PJ.ENDLESS; // a run made without one
    check(PJ.isLength(run.length), 'the Project length is invalid');
    check(run.kept === undefined || (run.kept === true && run.length > 0), 'the Project length is invalid');
    if (run.pm === undefined) run.pm = null;
    check(run.pm === null || !!PMS.get(run.pm), 'the PM is not one this version can play');
    check(run.build === undefined || typeof run.build === 'string', 'the run build is invalid');
  }
  // Build 19: a save without Special Jobs (18.x, or 19.0 before they came) gets its rules and the special weeks still to
  // come: the year's own plan for its seed, from the first week whose issue is not planned yet.
  function fillSpecial(s) {
    if (!isObj(s) || !isObj(s.config) || !isObj(s.rng) || !isObj(s.seeds) || !isObj(s.schedule) || !isInt(s.week, 1)) return; // validateRawState says what is wrong
    if (!s.config.special) s.config.special = JSON.parse(JSON.stringify(CFG.special));
    if (isObj(s.config.special.rework) && s.config.special.rework.hits === 12) s.config.special.rework.hits = CFG.special.rework.hits; // 12 was only in test builds of 19.0
    if (isObj(s.config.special.rework) && !Array.isArray(s.config.special.rework.seconds)) s.config.special.rework.seconds = CFG.special.rework.seconds.slice(); // the same; a Rework already up keeps its 20
    if (isObj(s.special) && isObj(s.special.rework) && s.special.rework.seconds === undefined) s.special.rework.seconds = 20;
    if (isObj(s.config.special.escalation) && (!Array.isArray(s.config.special.escalation.hpScale) || s.config.special.escalation.hpScale.join() === '0.9,1.2')) s.config.special.escalation.hpScale = CFG.special.escalation.hpScale.slice(); // earlier test builds of 19.0; an Escalation on the board keeps its HP
    // Test builds of 22.0 before release: a held click was worth a whole one, and later years grew by 21%.
    if (isObj(s.config.hold) && s.config.hold.heldClickWorth === undefined) {
      s.config.hold.heldClickWorth = CFG.hold.heldClickWorth;
      if (isObj(s.config.years) && s.config.years.passingsGrowth === 1.21) s.config.years.passingsGrowth = CFG.years.passingsGrowth.slice();
    }
    // 22.0's yearly growth, 23.5%: the year under way keeps its Jobs, the next ones grow as a new run's do (as 22.0 did with 21.0's).
    // 24.0: a value for each year. The releases' own single value (23.5%, and 26% in 23.0) becomes the new ones; any other is kept for every year.
    const y = s.config.years, g = isObj(y) && y.passingsGrowth;
    // Test builds of 24.0 before release: 18%, 17%, 17%.
    if (Array.isArray(g) && g.join() === '1.18,1.17,1.17') y.passingsGrowth = CFG.years.passingsGrowth.slice();
    if (typeof g === 'number') y.passingsGrowth = g === 1.235 || g === 1.26 ? CFG.years.passingsGrowth.slice() : [g, g, g];
    if (s.rng.special === undefined) s.rng.special = E.specialSeed(s.seeds);
    if (s.special) return;
    s.special = E.newSpecial();
    const p = s.nextIssuePlan;
    E.planSpecials(s, p ? (p.year > s.year ? E.totalWeeks(s) : p.week) + 1 : s.phase === 'ready' || s.phase === 'opening' ? s.week : s.week + 1);
  }
  function validateRawState(s) {
    check(isObj(s), 'game data is missing');
    const c = s.config;
    check(isObj(c) && Array.isArray(c.stages) && c.stages.length > 0 && Array.isArray(c.months) && c.months.length > 0 &&
      isInt(c.weeksPerMonth, 1) && typeof c.weekSeconds === 'number' && c.weekSeconds > 0 && Array.isArray(c.cardFamilies) &&
      isObj(c.rerolls) && Array.isArray(c.timeSpeeds) && isObj(c.issues), 'the rules (config) are incomplete');
    check(isObj(s.rng) && RNG_STREAMS.every(function (k) { return isInt(s.rng[k], 0, SEED_MAX); }), 'the random streams are incomplete');
    check(isObj(s.seeds), 'the seeds are missing');
    const weeks = c.months.length * c.weeksPerMonth;
    check(isInt(s.week, 1, weeks), 'the week number is out of range');
    check(PHASES.indexOf(s.phase) >= 0, 'the phase is unknown');
    check(typeof s.paused === 'boolean', 'the pause flag is missing');
    check(typeof s.simMs === 'number' && s.simMs >= 0 && s.simMs <= c.weekSeconds * 1000 + 1e-6, 'the week clock is out of range');
    check(E.speedIndex(s) >= 0, 'the game speed is invalid');
    check(Array.isArray(s.jobs) && s.jobs.every(function (j) { return isObj(j) && typeof j.id === 'string'; }), 'the Job list is invalid');
    check(new Set(s.jobs.map(function (j) { return j.id; })).size === s.jobs.length, 'the Job list has duplicate IDs');
    check(isInt(s.nextId) && isInt(s.seq) && isInt(s.arrivalCursor, 0) && isInt(s.reserveCount, 0), 'the intake counters are invalid');
    check(isObj(s.schedule), 'the arrival schedule is missing');
    const famIds = c.cardFamilies.map(function (f) { return f.id; });
    const cards = function (list) { return Array.isArray(list) && list.every(function (x) { return isObj(x) && famIds.indexOf(x.familyId) >= 0; }); };
    const hand = Array.isArray(s.equipped) ? s.equipped.filter(function (x) { return !isObj(x) || !PMS.card(x.familyId); }) : null; // a signature card is in no list
    check(cards(hand) && cards(s.activeWeekCards) && cards(s.nextWeekCards) && cards(s.readyCards), 'a perk list refers to an unknown card');
    check(Array.isArray(s.lastDraft) && s.lastDraft.every(function (id) { return famIds.indexOf(id) >= 0; }), 'the previous draft refers to an unknown card');
    check(isObj(c.dealing) && c.cardFamilies.every(function (f) { return isObj(f) && ['year', 'week', 'fiscal'].indexOf(f.kind) >= 0 && Array.isArray(f.effects); }),
      'the card rules (config) are incomplete');
    ['settlements', 'monthResults', 'issueLog', 'tempMods'].forEach(function (k) { check(Array.isArray(s[k]), k + ' is missing'); });
    check(isObj(s.totals) && isObj(s.runTotals) && typeof s.totals.bonusPassings === 'number' && typeof s.runTotals.bonusPassings === 'number', 'the totals are missing');
    check(isInt(s.year, 1), 'the year number is invalid');
    check(typeof s.bonusBank === 'number' && isFinite(s.bonusBank) && s.bonusBank >= 0, 'the bonus bank is invalid');
    check(Array.isArray(s.pastYears), 'the past years are missing');
    check(isObj(c.followUp) && typeof c.followUp.workDaysPerClickAt1x === 'number' && isObj(c.years) &&
      ['goalGrowth', 'jobsGrowth'].every(function (k) { return c.years[k] > 0; }) && Array.isArray(c.years.passingsGrowth) && c.years.passingsGrowth.length > 0 && c.years.passingsGrowth.every(function (g) { return g > 0; }), 'the rules (config) are incomplete');
    const pad = c.intakePad, most = TR.node('ce-intake-calls').maxLevel;
    check(isObj(pad) && isInt(pad.clicks, 1) && pad.fillDays > 0 && Array.isArray(pad.levels) && pad.levels.length >= most && pad.levels.every(function (l) { return isObj(l) && isInt(l.jobs, 1) && isInt(l.weeks, 1); }) &&
      isObj(s.intake) && typeof s.intake.meter === 'number' && s.intake.meter >= 0 && s.intake.meter <= pad.clicks && isInt(s.intake.nextId, 1) &&
      Array.isArray(s.intake.used) && s.intake.used.every(function (w) { return isInt(w, 1, weeks); }), '“Bring in a Job” is invalid');
    const hold = c.hold;
    check(isObj(hold) && hold.waitMs > 0 && hold.heldClickWorth > 0 && hold.heldClickWorth <= 1 && hold.slip > 0 && Array.isArray(hold.perSecond) && hold.perSecond.length >= TR.node('construction-steady-hand').maxLevel && hold.perSecond.every(function (n) { return n > 0 && n <= 20; }),
      'the numbers of a held press are invalid');
    check(s.jobs.every(function (j) { return Array.isArray(j.signOffs); }), 'a Job has no sign-off list');
    check(isObj(c.tree) && isObj(c.tree.baseCaps) && Array.isArray(c.tree.closeWeeks), 'the tech tree rules (config) are missing');
    check(isObj(s.tree) && isObj(s.tree.levels) && isObj(s.tree.flags) && isObj(s.tree.week) && isObj(s.tree.hubCount) && isObj(s.tree.streak) &&
      Array.isArray(s.tree.pending), 'the tech tree is missing');
    check(Object.keys(s.tree.levels).every(function (id) {
      const n = TR.node(id);
      return n && isInt(s.tree.levels[id], 0) && (n.kind !== 'tri' || s.tree.levels[id] <= 1) && !(s.tree.levels[id] > n.maxLevel);
    }), 'the tech tree has an unknown unlock');
    check(s.tree.redrawn === undefined || (isObj(s.tree.redrawn) && typeof s.tree.redrawn.refund === 'number'), 'the tech tree notice is invalid');
    check(isObj(c.ends) && Array.isArray(c.ends.draftCards) && Array.isArray(c.ends.reserves), 'the end reward rules (config) are missing');
    check(isInt(s.tokens, 0, E.maxTokens(s)), 'the token count is out of range');
    const rs = s.cardReserve;
    check(isObj(rs) && (rs.card === null || cards([rs.card])) && isInt(rs.used, 0) && (rs.card === null || (isInt(rs.year, 1) && isInt(rs.week, 1) && isInt(rs.month, 0))),
      'the reserved card is invalid');
    check(s.issue === null || (isObj(s.issue) && Array.isArray(s.issue.options) && s.issue.options.length === 2 && s.phase === 'running' &&
      (s.issue.pending === undefined || (isObj(s.issue.pending) && isInt(s.issue.pending.choice, 0, 1) && isObj(s.issue.pending.outcome) &&
        (s.issue.pending.ability === null || !!E.abilities.get(s.issue.pending.ability)) &&
        (s.issue.pending.coin === undefined || (s.issue.pending.coin === true && !!E.coinOffer(s) && s.issue.pending.outcome.success === true))))), 'the pending issue is invalid');
    const ab = s.abilities, known = function (id) { return !!E.abilities.get(id); };
    check(isObj(ab) && Array.isArray(ab.slots) && ab.slots.length === E.abilities.SLOTS && ab.slots.every(function (id) { return id === null || known(id); }) &&
      ab.slots.filter(Boolean).length === new Set(ab.slots.filter(Boolean)).size && isObj(ab.readyAt) && Object.keys(ab.readyAt).every(known) &&
      isInt(ab.splits, 0) && Array.isArray(ab.effects) && ab.effects.every(function (fx) { return isObj(fx) && known(fx.id) && typeof fx.from === 'number' && typeof fx.until === 'number' && Array.isArray(fx.targets) &&
        (fx.had === undefined || (isObj(fx.had) && Object.keys(fx.had).every(function (j) { return Array.isArray(fx.had[j]) && fx.had[j].every(function (i) { return isInt(i, 0); }); }))); }) &&
      Array.isArray(ab.log) && isObj(ab.auto) && typeof ab.auto.next === 'number' && isObj(ab.auto.count) &&
      (s.abilityPay === undefined || (Array.isArray(s.abilityPay) && s.abilityPay.every(function (p) { return isObj(p) && known(p.ability) && isInt(p.amount, 0) && isInt(p.jobs, 0); }))), 'the abilities are invalid');
    check(!s.undo || (isObj(s.undo) && isObj(s.undo.jobs)), 'the last issue\'s effects are invalid');
    const plan = function (p) { return p === null || (isObj(p) && isInt(p.week, 1) && isInt(p.year, 1) && (p.atMs === null || typeof p.atMs === 'number')); };
    check(plan(s.nextIssuePlan) && plan(s.weekPlan) && (s.issuePlan === null || (isObj(s.issuePlan) && typeof s.issuePlan.atMs === 'number')), 'the issue plan is invalid');
    const ids = function (list) { return Array.isArray(list) && list.every(function (x) { return typeof x === 'string'; }); };
    check(ids(s.issueSeenYear) && isObj(s.issueLast) && ids(s.funSeen) && ids(s.funEver) &&
      (s.testIssueNext === undefined || isInt(s.testIssueNext, 0)), 'the issues seen are invalid');
    const sp = s.special, kinds = ['escalation', 'golden', 'rework'];
    check(isObj(c.special) && isObj(c.special.escalation) && isObj(c.special.golden) && isObj(c.special.rework) && isObj(sp) && isInt(sp.year, 0) &&
      Array.isArray(sp.plan) && sp.plan.every(function (p) { return isObj(p) && kinds.indexOf(p.kind) >= 0 && isInt(p.week, 1, weeks); }) &&
      (sp.today === null || isObj(sp.today)) && isObj(sp.count) && Array.isArray(sp.missed) && Array.isArray(sp.pay) && Array.isArray(sp.returns) && Array.isArray(sp.events) && isInt(sp.seq, 0) &&
      (sp.rework === null || (isObj(sp.rework) && typeof sp.rework.leftMs === 'number' && typeof sp.rework.riseMs === 'number' && isInt(sp.rework.hits, 0) && typeof sp.rework.passings === 'number')),
    'the Special Jobs are invalid');
    check(s.jobs.every(function (j) { return !j.special || (j.special === 'golden' && typeof j.meter === 'number') || (j.special === 'escalation' && isObj(j.hp) && typeof j.dueAbs === 'number'); }),
      'a Special Job is invalid');
    // Build 20: a year has the new Job rules, or none and what its next year starts with.
    const jr = function (r) { return isObj(r) && isObj(r.housings) && isObj(r.passings) && isObj(r.load) && isObj(r.design) && isObj(r.permits) && isObj(r.work) && typeof r.total === 'number' && typeof r.bigOver === 'number'; };
    check(c.jobRules === undefined || jr(c.jobRules), 'the Job rules (config) are invalid');
    check(c.nextYear === undefined || (isObj(c.nextYear) && jr(c.nextYear.jobRules) && Array.isArray(c.nextYear.cards) && c.nextYear.cards.every(function (f) { return isObj(f) && famIds.indexOf(f.id) >= 0 && Array.isArray(f.effects); })),
      'the next year\'s rules (config) are invalid');
    check(s.jobs.every(function (j) {
      return j.load === undefined || (Array.isArray(j.load) && j.load.length === j.housings && j.load.every(function (n) { return typeof n === 'number'; }) &&
        Array.isArray(j.lines) && j.lines.length === j.housings && j.lines.every(function (l) { return ['aerial', 'underground', 'both'].indexOf(l) >= 0; }) && typeof j.housingsKnown === 'boolean' &&
        (j.made === undefined || (isObj(j.made) && Array.isArray(j.made.scope) && Array.isArray(j.made.construction) && Array.isArray(j.made.permits) && typeof j.made.permit === 'number')) &&
        (!j.scopeRevealed || Array.isArray(j.permits)));
    }), 'a Job\'s make-up is invalid');
    check(s.phase !== 'draft' || (isObj(s.draft) && cards(s.draft.offered) && isInt(s.draft.free, 0) &&
      (s.draft.shown === undefined || (Array.isArray(s.draft.shown) && s.draft.shown.every(function (id) { return famIds.indexOf(id) >= 0; })))), 'the draft offers are missing');
    check(s.phase !== 'opening' || (isObj(s.opening) && cards(s.opening.offered) && (s.opening.keep === undefined || (cards(s.opening.keep) && s.opening.keep.length > 0 && isObj(s.pm) && s.pm.id === 'peg'))), 'the opening offers are missing');
    check(s.phase !== 'recap' || isObj(s.recap), 'the month recap is missing');
    const bad = ST.validate(s.stats, c);
    check(!bad, bad);
  }
  // Rehydrate a copy and run the read-only views the board and reports use, so a file that would only fail later is rejected now.
  function dryRun(raw) {
    const s = decodeState(raw, 0);
    E.monthView(s); E.clockView(s); E.fiscalYearView(s);
    s.config.stages.forEach(function (st) { E.stageJobs(s, st.id); E.queueOrder(s, st.id); E.stageSlots(s, st.id); });
    s.jobs.forEach(function (j) { if (j.stage !== 'cleared') { E.jobView(s, j); E.whereIs(s, j); E.followUpView(s, j.id); } });
    s.equipped.concat(s.activeWeekCards, s.nextWeekCards, s.readyCards, s.draft ? s.draft.offered : [], s.opening ? s.opening.offered.concat(s.opening.keep || []) : [], s.cardReserve.card ? [s.cardReserve.card] : [])
      .forEach(function (card) { E.describeCard(s, card); });
    ST.snapshot(s, E);
    return s;
  }

  // Parse save or backup text. Never touches any live state; returns { ok, envelope, migrated, history } or { ok: false, reason }.
  // A backup's history section is checked on its own: a damaged one is reported in history.reason and never blocks the run.
  function parseSave(text, options) {
    options = options || {};
    if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'The file is empty.' };
    if (text.length > MAX_IMPORT_CHARS) return { ok: false, reason: 'The file is too large to be an Idle PM backup.' };
    let env;
    try { env = JSON.parse(text); } catch (e) { return { ok: false, reason: 'The file is not valid JSON.' }; }
    if (!isObj(env) || env.format !== FORMAT) return { ok: false, reason: 'This is not an Idle PM save file.' };
    const target = options.version || VERSION;
    if (!isInt(env.version, 1)) return { ok: false, reason: 'The save has no valid format version.' };
    if (env.version > target) return { ok: false, reason: 'This save was made by a newer version of Idle PM (format ' + env.version + '; this page reads up to ' + target + ').' };
    const from = env.version;
    const hist = H.parse(env.history);
    delete env.history;
    const rec = REC.parse(env.record);
    delete env.record;
    try { env = migrate(env, options.migrations, target); } catch (e) { return { ok: false, reason: e.message }; }
    try {
      validateRun(env.run);
      if (env.version === VERSION) fillSpecial(env.state);
      validateRawState(env.state);
      const pm = env.state.pm ? env.state.pm.id : null, wrong = PMS.invalid(env.state);
      check(!wrong && (env.run.pm === pm), wrong || 'the run and the game name different PMs');
      dryRun(env.state);
    } catch (e) { return { ok: false, reason: 'The save is damaged or incomplete: ' + e.message + '.' }; }
    env.ui = cleanUi(env.ui);
    // run.build arrived after the first v1 saves (format not yet released, so no version bump): fill it in, never guess.
    if (typeof env.run.build !== 'string' || !env.run.build) env.run.build = 'unknown';
    return { ok: true, envelope: env, migrated: from !== env.version, fromVersion: from, history: hist, record: rec };
  }

  // Load a parsed envelope into a live state (running weeks come back paused) plus sanitized UI view state.
  function loadEnvelope(env, nowMs) {
    const state = decodeState(env.state, nowMs);
    const ui = cleanUi(env.ui);
    // replaceOffer -1 (E.RESERVED): taking the reserved card (Construction Manager, Build 16) asked which perk it replaces.
    const taking = state.phase === 'draft' ? (ui.replaceOffer === E.RESERVED ? E.reservedOffer(state) : state.draft.offered[ui.replaceOffer]) : null;
    if (state.phase !== 'draft' || (ui.view === 'replace' && !taking)) { ui.view = null; ui.replaceOffer = null; }
    if (ui.view === 'upgrade' && ui.upgradeSel && !E.upgradeOptions(state).some(function (c) { return c.familyId === ui.upgradeSel; })) ui.upgradeSel = null;
    if (ui.view !== 'upgrade') ui.upgradeSel = null;
    return { state: state, run: Object.assign({}, env.run), ui: ui };
  }

  // ---------- describing a run ----------
  function phaseLabel(state) {
    const m = E.monthView(state);
    const wk = m.name + ' Week ' + m.weekOfMonth;
    if (state.phase === 'opening') return 'Opening perk pick (before January Week 1)';
    if (state.phase === 'ready') return state.settlements.length ? 'Before ' + wk + ' (draft done, waiting for Start)' : 'Before ' + wk;
    if (state.phase === 'running') return wk + ' in progress, ' + E.clockView(state).day + (state.issue ? ', waiting on an issue' : '');
    if (state.phase === 'friday') return wk + ', Friday close';
    if (state.phase === 'draft') return wk + ' report, draft open';
    if (state.phase === 'recap') return state.runComplete ? 'Year ' + (state.year || 1) + ' complete (' + m.name + ' closed)' : m.name + ' closed';
    return state.phase;
  }
  // The phase label with the year in front once the Project is past Year 1.
  function yearPhaseLabel(state) {
    const l = phaseLabel(state);
    return (state.year || 1) > 1 && state.phase !== 'recap' ? 'Year ' + state.year + ': ' + l : l;
  }
  function summarize(env) {
    const s = decodeState(env.state, 0);
    const m = E.monthView(s);
    return { month: m.name, weekOfMonth: m.weekOfMonth, week: s.week, phase: s.phase, label: yearPhaseLabel(s), year: s.year || 1, bonusBank: s.bonusBank || 0, seed: env.run.seed,
      seedSource: env.run.seedSource, custom: env.run.custom, customOptions: env.run.customOptions.slice(), savedAt: env.savedAt,
      runComplete: !!s.runComplete, rawPassings: s.runTotals.rawPassings, build: env.run.build || 'unknown' };
  }
  function backupFileName(state, run) {
    const m = E.monthView(state);
    return 'idle-pm-' + m.name.toLowerCase() + '-week-' + m.weekOfMonth + '-seed-' + run.seed + '.json';
  }

  // ---------- storage with a tab lock ----------
  // storage: a Storage-like object (window.localStorage) or null. Every access is guarded: a browser that blocks
  // storage or throws on write never breaks the game, it only reports the failure.
  // Lock protocol: the tab in control writes { tab, at } under KEYS.lock and refreshes it about once a second; it removes
  // the lock when the page goes away (browsers do not always get the chance). A tab never writes the save while another
  // tab holds the lock; it reports 'lost' instead. Whether a lock belongs to a live tab is judged by watching it being
  // refreshed (a tab that asks writes KEYS.ping, and the tab in control answers at once), never by its age alone.
  function createStore(storage, opts) {
    opts = opts || {};
    const tab = opts.tabId || ('tab-' + randomSeed());
    const now = opts.now || Date.now;
    let available = !!storage;
    let lastError = storage ? null : 'Storage is not available.';
    function errText(e) { return (e && (e.name || e.message)) ? String(e.name || '') + (e.message ? ': ' + e.message : '') : String(e); }
    function get(key) { try { return storage.getItem(key); } catch (e) { lastError = errText(e); return null; } }
    function readLock() {
      if (!available) return null;
      const t = get(KEYS.lock);
      if (!t) return null;
      try { const l = JSON.parse(t); return isObj(l) && typeof l.tab === 'string' ? l : null; } catch (e) { return null; }
    }
    function writeLock() { storage.setItem(KEYS.lock, JSON.stringify({ tab: tab, at: now() })); }
    return {
      tabId: tab,
      probe: function () {
        if (!storage) { available = false; return { ok: false, error: lastError }; }
        try { storage.setItem(KEYS.probe, '1'); storage.removeItem(KEYS.probe); available = true; lastError = null; return { ok: true }; }
        catch (e) { available = false; lastError = errText(e); return { ok: false, error: lastError }; }
      },
      isAvailable: function () { return available; },
      lastError: function () { return lastError; },
      readRun: function () { return available ? get(KEYS.run) : null; },
      // The other tab holding the lock, if any: { tab, at }.
      otherOwner: function () { const l = readLock(); return l && l.tab !== tab ? l : null; },
      // Ask a live tab in control to refresh its lock now (it listens for this key's storage event).
      ping: function () { if (available) { try { storage.setItem(KEYS.ping, JSON.stringify({ tab: tab, at: now() })); } catch (e) { lastError = errText(e); } } },
      claim: function () {
        if (!available) return { ok: false, error: lastError };
        try { writeLock(); return { ok: true }; } catch (e) { lastError = errText(e); return { ok: false, error: lastError }; }
      },
      // While in control: 'ok' (lock refreshed), 'lost' (another tab took it) or 'error'.
      heartbeat: function () {
        if (!available) return 'error';
        const l = readLock();
        if (l && l.tab !== tab) return 'lost';
        try { writeLock(); return 'ok'; } catch (e) { lastError = errText(e); return 'error'; }
      },
      write: function (text) { return this.writeKey(KEYS.run, text); },
      readHistory: function () { return available ? get(KEYS.history) : null; },
      writeHistory: function (text) { return this.writeKey(KEYS.history, text); },
      // Damaged history is preserved by whichever tab finds it (no lock needed: it only ever adds a copy, never removes data).
      keepDamagedHistory: function (text) {
        if (!available) return { ok: false };
        try { storage.setItem(KEYS.historyDamaged, text); return { ok: true }; } catch (e) { lastError = errText(e); return { ok: false, error: lastError }; }
      },
      // The permanent record (25.0), the same way.
      readRecord: function () { return available ? get(KEYS.record) : null; },
      writeRecord: function (text) { return this.writeKey(KEYS.record, text); },
      keepDamagedRecord: function (text) {
        if (!available) return { ok: false };
        try { storage.setItem(KEYS.recordDamaged, text); return { ok: true }; } catch (e) { lastError = errText(e); return { ok: false, error: lastError }; }
      },
      readDamagedRecord: function () { return available ? get(KEYS.recordDamaged) : null; },
      // Going back from the opening pick (25.0): the run that never began is not kept.
      removeRun: function () {
        const l = readLock();
        if (!available || (l && l.tab !== tab)) return false;
        try { storage.removeItem(KEYS.run); return true; } catch (e) { lastError = errText(e); return false; }
      },
      readDamagedHistory: function () { return available ? get(KEYS.historyDamaged) : null; },
      // Only the tab in control writes (save or history); another tab's lock means 'lost'.
      writeKey: function (key, text) {
        if (!available) return { ok: false, reason: 'unavailable', error: lastError };
        const l = readLock();
        if (l && l.tab !== tab) return { ok: false, reason: 'lost', owner: l };
        try { storage.setItem(key, text); writeLock(); lastError = null; return { ok: true }; }
        catch (e) { lastError = errText(e); return { ok: false, reason: 'error', error: lastError }; }
      },
      release: function () {
        if (!available) return;
        const l = readLock();
        if (l && l.tab === tab) { try { storage.removeItem(KEYS.lock); } catch (e) { lastError = errText(e); } }
      }
    };
  }

  return {
    FORMAT: FORMAT, VERSION: VERSION, BUILD: BUILD, KEYS: KEYS, CHECKPOINT_MS: CHECKPOINT_MS, SEED_MAX: SEED_MAX, RANDOM_SEED_MAX: RANDOM_SEED_MAX,
    MIGRATIONS: MIGRATIONS, cards19: cards19, parseSeed: parseSeed, randomSeed: randomSeed,
    encodeState: encodeState, decodeState: decodeState, makeSave: makeSave, stringify: stringify, migrate: migrate,
    parseSave: parseSave, loadEnvelope: loadEnvelope, summarize: summarize, phaseLabel: phaseLabel, backupFileName: backupFileName,
    createStore: createStore
  };
});
