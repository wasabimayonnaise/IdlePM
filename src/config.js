// Idle PM - editable game data. All jobs, hubs, and numbers are fictional.
// Work is measured in work days; a simulated week is 5 work days (Mon-Fri).
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.config = data; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- cards (cards v2 format; ArtBoards/cards-v2.md, design/economy.md section 3) ----------
  // One card family = one definition (CARD_DEFS below):
  //   { id, stage (milestone id; null for Fiscal Close), name, kind ('year' | 'week' | 'fiscal'), star (offered a third as
  //     often), opening (in the opening draft's pool), tiers ({ C, B, A, S }: the number the tier sets; null for Fiscal
  //     Close), effects (what it does: [{ hook, type, value, if, ... }], read by the engine's effect hooks; value 'v' = the
  //     card's tier value), text and trigger (the player's words; {v} and {stage} are filled in, "slot(s)" reads slot/slots),
  //     mechanic (today's shared effect id, kept so saves and history still read) }
  //   ready (a "next issue" / "next Risky roll" week card: it waits in play as Ready until an effect uses it; rule 14)
  // Effect hooks: speed (speed %, with conditions), slots (slotAdd; mark: true marks a Job that starts in the card's extra
  // slot, rule 16), issueWork (issue-added work cut), onStart (when a Job first starts the milestone), onStageFinish
  // (sign-off pay), auto (auto-click rate), scoring (Fiscal Close weekly lines; clearWeight: clears this week count this many
  // times, rule 17), issueOdds (cancelPct / addPct on the coming week's issue plan, or on one named issue: template, rule 13),
  // queueOrder (where a Job entering the milestone's queue is placed: fewestPassings / multiFirst, rule 4).
  // A numeric value is the effect's own (never raised by boosts: the downside of a card, rule 12); 'v' is the tier value.
  // Conditions (if): housings (exactly), housingsAtLeast, aged (waited 1+ work day in the queue), firstDays (the week's first
  // N days), sameHub (the milestone's last start was a Job from the same hub).
  // 8 shared mechanics x 5 milestones = 40 families (C / B / A / S values of the same effect), plus Crew Check-In and the
  // two Fiscal Close cards.
  // size ('small' | 'big'): Capacity Engineering's and Design's own condition since Build 20 (design/jobs.md, section 9): a
  // Job's housings are not known there yet, so their cards go by its passings.
  const BIG_OVER = 150, SMALL_JOBS = 'Small Jobs (' + BIG_OVER + ' passings or fewer)', BIG_JOBS = 'Big Jobs (over ' + BIG_OVER + ' passings)';
  const mechanics = {
    speed: { kind: 'year', opening: true, tiers: { C: 10, B: 20, A: 35, S: 50 },
      effects: [{ hook: 'speed', type: 'speedPct', value: 'v' }],
      text: '{stage} works {v}% faster.', trigger: 'Always on.' },
    slots: { kind: 'week', opening: false, tiers: { C: 1, B: 2, A: 3, S: 4 },
      effects: [{ hook: 'slots', type: 'slotAdd', value: 'v' }],
      text: '+{v} {stage} slot(s).', trigger: 'Always on during next week.' }, // "slot(s)" reads as slot / slots (engine describeCard)
    hubStreak: { kind: 'year', opening: true, tiers: { C: 10, B: 20, A: 30, S: 45 },
      effects: [{ hook: 'onStart', type: 'workCut', value: 'v', if: { sameHub: true } }],
      text: '{v}% less {stage} work for a Job that starts {stage} right after a Job from the same hub.',
      trigger: 'Consecutive same-hub start in {stage}.' },
    reworkShield: { kind: 'year', opening: true, tiers: { C: 25, B: 40, A: 60, S: 80 },
      effects: [{ hook: 'issueWork', type: 'issueWorkCut', value: 'v' }],
      // Issues v2 (spec 5.2): shields cut added work (delay, every, other, later, the Design redo), never slots, slowdowns or stops.
      text: 'Work that issues add to {stage} is {v}% smaller (not slot losses, slowdowns or stops).', trigger: 'An issue adds {stage} work.' },
    milestoneCredit: { kind: 'year', opening: false, tiers: { C: 20, B: 40, A: 60, S: 100 },
      effects: [{ hook: 'onStageFinish', type: 'signOff', value: 'v', if: { housingsAtLeast: 2 } }],
      text: '+{v} bonus passings once per multi-housing Job that completes {stage}. Paid when the whole Job clears.',
      trigger: 'A Job with 2+ housings completes {stage}.' },
    smallLane: { kind: 'year', opening: true, tiers: { C: 15, B: 30, A: 50, S: 75 },
      effects: [{ hook: 'speed', type: 'speedPct', value: 'v', if: { housings: 1 } }],
      text: 'Single-housing Jobs work {v}% faster in {stage}.', trigger: 'Job has exactly 1 housing.' },
    kickoff: { kind: 'week', opening: false, tiers: { C: 25, B: 50, A: 75, S: 100 },
      effects: [{ hook: 'speed', type: 'speedPct', value: 'v', if: { firstDays: 2 } }],
      text: '{stage} works {v}% faster on Monday and Tuesday.', trigger: 'Monday-Tuesday of next week.' },
    queueAging: { kind: 'year', opening: true, tiers: { C: 20, B: 35, A: 50, S: 75 },
      effects: [{ hook: 'speed', type: 'speedPct', value: 'v', if: { aged: true } }],
      text: 'Jobs that waited 1+ day in the {stage} queue work {v}% faster once started.',
      trigger: 'Job queued 1+ work day before starting {stage}.' }
  };
  // The same two mechanics, by passings.
  const bySize = {
    milestoneCredit: Object.assign({}, mechanics.milestoneCredit, {
      effects: [{ hook: 'onStageFinish', type: 'signOff', value: 'v', if: { size: 'big' } }],
      text: '+{v} bonus passings once per Big Job (over ' + BIG_OVER + ' passings) that completes {stage}. Paid when the whole Job clears.',
      trigger: 'A Job with over ' + BIG_OVER + ' passings completes {stage}.' }),
    smallLane: Object.assign({}, mechanics.smallLane, {
      effects: [{ hook: 'speed', type: 'speedPct', value: 'v', if: { size: 'small' } }],
      text: SMALL_JOBS + ' work {v}% faster in {stage}.', trigger: 'Job has ' + BIG_OVER + ' passings or fewer.' })
  };

  const familyNames = {
    ce: { speed: 'Load Study Fast Track', slots: 'CE Overtime', hubStreak: 'Hub Batch Review', reworkShield: 'Survey Buffer',
      milestoneCredit: 'Capacity Sign-off Bonus', smallLane: 'Single-Drop Lane', kickoff: 'Monday Intake Blitz', queueAging: 'Stale Ticket Sweep' },
    design: { speed: 'Design Fast Track', slots: 'Contract Drafters', hubStreak: 'Hub Template Reuse', reworkShield: 'Redline Shield',
      milestoneCredit: 'Design Approval Bonus', smallLane: 'Simple Route Lane', kickoff: 'Design Sprint Kickoff', queueAging: 'Backlog Triage' },
    permit: { speed: 'Permit Expediter', slots: 'Permit Runner', hubStreak: 'Same-Municipality Bundle', reworkShield: 'Resubmittal Kit',
      milestoneCredit: 'Permit Issued Bonus', smallLane: 'Over-the-Counter Lane', kickoff: 'Monday Filing Push', queueAging: 'Aged Permit Escalation' },
    construction: { speed: 'Crew Productivity', slots: 'Second Crew', hubStreak: 'Hub Staging Yard', reworkShield: 'Locate Shield',
      milestoneCredit: 'Build Complete Bonus', smallLane: 'Single-Housing Crew', kickoff: 'Early Mobilization', queueAging: 'Idle Site Restart' },
    activation: { speed: 'Splice Crew Surge', slots: 'Extra Cut Window', hubStreak: 'Same-Hub Cut Night', reworkShield: 'Light Level Buffer',
      milestoneCredit: 'Activation Credit', smallLane: 'Quick Cut Lane', kickoff: 'Monday Cut Window', queueAging: 'Overdue Cut Priority' }
  };

  const CARD_DEFS = [];
  Object.keys(familyNames).forEach(function (stage) {
    Object.keys(mechanics).forEach(function (mech) {
      const m = (stage === 'ce' || stage === 'design') && bySize[mech] || mechanics[mech];
      CARD_DEFS.push({ id: stage + '-' + mech, stage: stage, name: familyNames[stage][mech], kind: m.kind, star: false, opening: m.opening,
        tiers: m.tiers, effects: m.effects, text: m.text, trigger: m.trigger, mechanic: mech });
    });
  });

  // Crew Check-In auto-clicks (15.1; it used to need a hover): it adds its rate to the milestone's automatic clicks, the
  // same stream as the tech tree's line D (engine autoRate / runAutos). The id and mechanic name stay for saves.
  CARD_DEFS.push({ id: 'construction-hoverFollowUp', stage: 'construction', name: 'Crew Check-In', kind: 'year', star: false, opening: false,
    tiers: { C: 1, B: 1.25, A: 2, S: 2.5 }, effects: [{ hook: 'auto', type: 'autoRate', value: 'v' }],
    text: 'Follows up on the oldest {stage} Job automatically, {v} time(s) a second.', trigger: 'Always on while the week runs.',
    mechanic: 'hoverFollowUp' });

  // Rule 1's tier curve for a new card given as a range: C at 0%, B at 25%, A at 62.5%, S at 100% of the way from lo to hi,
  // each rounded to the nearest step (.5 up); a tier that rounds onto the one below moves up one step (no two tiers equal).
  function curve(lo, hi, step) {
    const out = {};
    let prev = null;
    [['C', 0], ['B', 0.25], ['A', 0.625], ['S', 1]].forEach(function (t) {
      let v = Math.round(Math.floor((lo + (hi - lo) * t[1]) / step + 0.5 + 1e-9) * step * 100) / 100;
      if (prev !== null && v <= prev) v = Math.round((prev + step) * 100) / 100;
      out[t[0]] = prev = v;
    });
    return out;
  }
  // A new card (cards v2): kind and flags, its tiers, effects and words. star, opening and ready default to false.
  function card(id, stage, name, kind, tiers, effects, text, trigger, more) {
    return Object.assign({ id: id, stage: stage, name: name, kind: kind, star: false, opening: false, tiers: tiers, effects: effects,
      text: text, trigger: trigger, mechanic: id.slice(id.indexOf('-') + 1) }, more || {});
  }

  // ---------- Capacity Engineering's new cards (ArtBoards/cards-v2.md section 6, cards 7-23 and 26-35) ----------
  // Small percentages (3-12%, 2-8%, 1-4%) round to whole numbers: rounding them to 5 would leave two tiers equal.
  // More effect hooks (engine): click (clickPct, clickTimes: Follow Ups and automatic ones, rule 3), risky (winPct,
  // lossPay, autoWin), weekStart (progressDays on active Jobs, queuedPct on queued Jobs), weekEnd (finishOver), draft
  // (token, freeRerolls: at the draft after the card's week), stop (the milestone does no work). Speed types: speedPct,
  // perQueued (per Job in the queue, up to max), perStack (per week stacked, up to cap). onStart: headStart. onStageFinish:
  // signOff, rawPct, everyNth, handoff. Conditions: bottleneck, queueEmpty (a milestone id). An effect's stage (where given) is the milestone it acts on.
  // step: the card's boosted value rounds to this step; lowerIsBetter: a boost lowers the value (a threshold, rule 12).
  CARD_DEFS.push(
    card('ce-stickyNote', 'ce', 'Sticky-Note Queue', 'year', curve(5, 20, 5),
      [{ hook: 'queueOrder', type: 'place', rule: 'fewestPassings' }, { hook: 'speed', type: 'speedPct', value: 'v' }],
      '{stage} Jobs start smallest first (fewest passings) and work {v}% faster.', 'A Job joins the {stage} queue.'),
    card('ce-peakSeason', 'ce', 'Peak Season Forecast', 'year', { C: 3, B: 5, A: 9, S: 12 },
      [{ hook: 'speed', type: 'perQueued', value: 'v', max: 5 }],
      '{stage} works {v}% faster for each Job waiting in its queue (up to 5 Jobs).', 'Jobs wait in the {stage} queue.'),
    card('ce-pivotTable', 'ce', 'Pivot Table Wizard', 'year', curve(25, 100, 5),
      [{ hook: 'click', type: 'clickPct', value: 'v' }],
      'Follow Ups on {stage} Jobs are worth {v}% more, automatic ones too.', 'A Follow Up on a {stage} Job.', { opening: true }),
    card('ce-peakHour', 'ce', 'Peak-Hour Snapshot', 'year', curve(20, 80, 5),
      [{ hook: 'onStart', type: 'headStart', value: 'v' }],
      'The first Job to start {stage} each week starts {v}% done.', 'The week\'s first {stage} start.', { star: true }),
    card('ce-cleanHandoff', 'ce', 'Clean Handoff', 'year', { C: 3, B: 5, A: 9, S: 12 },
      [{ hook: 'onStageFinish', type: 'handoff', value: 'v', stage: 'ce', to: 'design' }],
      'Jobs finishing {stage} go to the front of the Design queue and need {v}% less Design work.', 'A Job finishes {stage}.'),
    card('ce-headroom', 'ce', 'Headroom Margin', 'year', { C: 2, B: 4, A: 6, S: 8 },
      [{ hook: 'onStageFinish', type: 'rawPct', value: 'v' }],
      'Jobs finishing {stage} deliver {v}% more raw passings when they clear.', 'A Job finishes {stage}.', { star: true }),
    card('ce-overbuilt', 'ce', 'Overbuilt Node', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { size: 'big' } }],
      BIG_JOBS + ' work {v}% faster in {stage}.', 'Job has over ' + BIG_OVER + ' passings.', { opening: true }),
    card('ce-secondOpinion', 'ce', 'Second Opinion', 'year', curve(5, 20, 5),
      [{ hook: 'risky', type: 'winPct', value: 'v' }],
      'Risky choices on {stage} issues win {v}% more often (up to an 80% chance).', 'A {stage} issue.'),
    card('ce-nearMiss', 'ce', 'Near-Miss Reporting', 'year', curve(20, 100, 5),
      [{ hook: 'risky', type: 'lossPay', value: 'v' }],
      'A lost Risky choice on a {stage} issue pays {v} bonus passings.', 'A {stage} Risky choice is lost.'),
    card('ce-dataHygiene', 'ce', 'Data Hygiene Audit', 'year', curve(10, 40, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }],
      '{stage} issues are {v}% less likely.', 'A {stage} issue is planned.'),
    card('ce-spreadsheet', 'ce', 'Spreadsheet of Truth', 'year', curve(50, 200, 5),
      [{ hook: 'onStageFinish', type: 'everyNth', value: 'v', every: 5 }],
      'Every 5th Job to finish {stage} pays {v} bonus passings. Paid when the whole Job clears.', 'The 5th, 10th, 15th... Job finishes {stage}.'),
    card('ce-utilAlarm', 'ce', 'Utilization Alarm', 'year', curve(15, 60, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { bottleneck: true } }],
      'While {stage} is the bottleneck (full, with the longest queue), it works {v}% faster.', '{stage} is the bottleneck.'),
    card('ce-aheadSchedule', 'ce', 'Ahead of Schedule', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', stage: 'design', if: { queueEmpty: 'ce' } }],
      'While the {stage} queue is empty, Design works {v}% faster.', 'No Job waits in the {stage} queue.'),
    card('ce-deskAssistant', 'ce', 'Desk Assistant', 'year', { C: 0.5, B: 0.75, A: 1, S: 1.25 },
      [{ hook: 'auto', type: 'autoRate', value: 'v' }],
      'Follows up on the oldest {stage} Job automatically, {v} time(s) a second.', 'Always on while the week runs.', { step: 0.05 }),
    card('ce-tribal', 'ce', 'Tribal Knowledge', 'year', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'speed', type: 'perStack', value: 'v', cap: 10 }],
      '{stage} works {v}% faster for each week in a row without an issue there (up to 10 weeks). An issue resets the count.',
      'A week ends with no {stage} issue.'),
    card('ce-committee', 'ce', 'Capacity Committee', 'year', curve(5, 20, 5),
      [{ hook: 'slots', type: 'slotAdd', value: -1 }, { hook: 'onStageFinish', type: 'rawPct', value: 'v' }],
      '{stage} has 1 slot fewer, but Jobs finishing it deliver {v}% more raw passings when they clear.', 'A Job finishes {stage}.'),
    card('ce-shadow', 'ce', 'Shadow Analyst', 'year', curve(25, 100, 5),
      [{ hook: 'shadow', type: 'queuedRate', value: 'v' }],
      'When every {stage} slot is busy, the first Job waiting in the queue still moves along at {v}% speed.', 'Every {stage} slot is busy.', { star: true }),
    card('ce-weekendStudy', 'ce', 'Weekend Load Study', 'week', curve(0.5, 2, 0.25),
      [{ hook: 'weekStart', type: 'progressDays', value: 'v' }],
      'Every active {stage} Job starts next week {v} workday(s) further along.', 'Start of next week.', { step: 0.25 }),
    card('ce-tripleShot', 'ce', 'Triple-Shot Analyst', 'week', { C: 2, B: 2.5, A: 3, S: 4 },
      [{ hook: 'click', type: 'clickTimes', value: 'v' }],
      'Follow Ups on {stage} Jobs do {v} times the work, automatic ones too.', 'A Follow Up on a {stage} Job next week.', { step: 0.25 }),
    card('ce-marathon', 'ce', 'Load Study Marathon', 'week', curve(50, 150, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'speed', type: 'speedPct', value: -20, stage: 'design' }],
      '{stage} works {v}% faster, but Design works 20% slower.', 'Always on during next week.'),
    card('ce-borrowed', 'ce', 'Borrowed Designer', 'week', { C: 2, B: 3, A: 4, S: 5 },
      [{ hook: 'slots', type: 'slotAdd', value: 'v' }, { hook: 'slots', type: 'slotAdd', value: -1, stage: 'design' }],
      '+{v} {stage} slot(s), but Design has 1 slot fewer.', 'Always on during next week.'),
    card('ce-issueFreeze', 'ce', 'Issue Freeze', 'week', curve(50, 100, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }],
      '{v}% chance that a {stage} issue planned for next week is called off.', 'A {stage} issue is planned for next week.'),
    card('ce-rubberStamp', 'ce', 'Rubber Stamp', 'week', curve(20, 100, 5),
      [{ hook: 'risky', type: 'autoWin', value: 'v' }],
      'The next Risky choice on a {stage} issue wins for sure and pays {v} bonus passings.', 'The next {stage} Risky choice.',
      { star: true, ready: true }),
    card('ce-bulkSurvey', 'ce', 'Bulk Survey Pull', 'week', curve(10, 40, 5),
      [{ hook: 'weekStart', type: 'queuedPct', value: 'v' }],
      'Every Job waiting in the {stage} queue when next week starts is {v}% done.', 'Start of next week.'),
    card('ce-flush', 'ce', 'End-of-Week Flush', 'week', { C: 70, B: 60, A: 50, S: 40 },
      [{ hook: 'weekEnd', type: 'finishOver', value: 'v' }],
      'When next week ends, every {stage} Job more than {v}% done finishes {stage}.', 'End of next week.',
      { star: true, lowerIsBetter: true }),
    card('ce-offsite', 'ce', 'Planning Offsite', 'week', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'stop', type: 'noWork' }, { hook: 'draft', type: 'token', value: 1 }, { hook: 'draft', type: 'freeRerolls', value: 'v' }],
      '{stage} does no work next week, Follow Ups included. Then +1 reroll token and {v} free reroll(s) at the draft.',
      'All next week; the draft after it.', { weeks: 1 }),
    card('ce-bonusWeek', 'ce', 'Capacity Bonus Week', 'week', curve(30, 120, 5),
      [{ hook: 'onStageFinish', type: 'signOff', value: 'v' }],
      'Each Job finishing {stage} next week pays {v} bonus passings. Paid when the whole Job clears.', 'A Job finishes {stage} next week.')
  );

  // ---------- Design's new cards (ArtBoards/cards-v2.md section 7, cards 7-23 and 26-35) ----------
  // More effect hooks and types (engine): onStart workAdd (more work: the effect's own number, never raised by tier or
  // boosts, rule 12; an effect may also give its own tiers: { C, B, A, S }, {w} in the words), startCut (less work for Jobs that start while it is in
  // play), startDone (start part done); speed markedRate (a Job marked as the card's, rule 16, works at that share of its
  // speed), perStack with count: 'finish' (one per Job finishing the milestone) and reset: 'month'; boost weekCards (the
  // milestone's week cards are stronger, rule 7); risky winDays (a win takes workdays off the Job), lossSkip (after a loss,
  // a chance to call off the next issue there, rule 13), reroll (Ready: a lost roll is rolled again once, rule 15); issue
  // free (Ready: the named issue costs nothing and pays); click chain (the player's clicks also land on the next Jobs in
  // line, rule 3); issueOdds addPct (100: twice as likely) and skipWeeks (issues called off for weeks); onStageFinish
  // handoff with front: false (only less work there) or done: true (start part done instead). Conditions: lastDoneHub,
  // sentBack, lostRisky, full, oldestActive, weekday (0 Monday ... 4 Friday).
  CARD_DEFS.push(
    card('design-redlineReader', 'design', 'Redline Reader', 'year', curve(25, 100, 5),
      [{ hook: 'click', type: 'clickPct', value: 'v' }],
      'Follow Ups on {stage} Jobs are worth {v}% more, automatic ones too.', 'A Follow Up on a {stage} Job.', { opening: true }),
    card('design-copyPaste', 'design', 'Copy-Paste Engineering', 'year', curve(20, 80, 5),
      [{ hook: 'onStart', type: 'startDone', value: 'v', if: { lastDoneHub: true } }],
      'A Job from the same hub as the last Job to finish {stage} starts {stage} {v}% done.', 'A Job starts {stage} after one from its hub finished it.',
      { star: true }),
    card('design-asBuilt', 'design', 'As-Built Library', 'year', curve(25, 100, 5),
      // Issues v2 (spec 5.2): faster in whichever milestone the Job was sent back to (Design or Permitting), for that visit.
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { backVisit: true } }, { hook: 'speed', type: 'speedPct', value: 'v', stage: 'permit', if: { backVisit: true } }],
      'Jobs sent back work {v}% faster in the milestone they were sent back to, for that visit.', 'A Job sent back works where it was sent.'),
    card('design-poleLoading', 'design', 'Pole Loading Shortcut', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { size: 'big' } }],
      BIG_JOBS + ' work {v}% faster in {stage}.', 'Job has over ' + BIG_OVER + ' passings.', { opening: true }),
    card('design-satellite', 'design', 'Satellite Walkout', 'year', curve(10, 40, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }],
      '{stage} issues are {v}% less likely.', 'A {stage} issue is planned.'),
    card('design-planB', 'design', 'Plan B Route', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { lostRisky: true } }],
      'After a lost Risky choice on a {stage} issue, {stage} works {v}% faster for the rest of the week.', 'A {stage} Risky choice is lost.'),
    card('design-peerPressure', 'design', 'Peer Pressure', 'year', curve(0.5, 2, 0.25),
      [{ hook: 'risky', type: 'winDays', value: 'v' }],
      'A won Risky choice on a {stage} issue also takes {v} workday(s) off that Job\'s {stage} work (not on issues that hit all of {stage}).', 'A {stage} Risky choice is won.', { step: 0.1 }),
    card('design-busyBoard', 'design', 'Busy Board', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { full: true } }],
      'While every {stage} slot is busy, {stage} works {v}% faster.', 'Every {stage} slot is busy.'),
    card('design-sheetSet', 'design', 'Sheet Set Standards', 'year', curve(20, 80, 5),
      [{ hook: 'boost', type: 'weekCards', value: 'v' }],
      'Your {stage} week cards are {v}% stronger.', 'A {stage} week card is in play.'),
    card('design-senior', 'design', 'Senior Drafter', 'year', curve(50, 200, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { oldestActive: true } }],
      'The oldest active {stage} Job works {v}% faster.', 'Always on.', { star: true }),
    card('design-overdesign', 'design', 'Overdesign', 'year', { C: 4, B: 6, A: 9, S: 12 },
      [{ hook: 'onStart', type: 'workAdd', value: 10 }, { hook: 'onStageFinish', type: 'rawPct', value: 'v' }],
      'Jobs need 10% more {stage} work, but deliver {v}% more raw passings when they clear.', 'A Job starts and finishes {stage}.', { star: true }),
    card('design-standardDetails', 'design', 'Standard Details', 'year', { C: 2, B: 4, A: 6, S: 8 },
      [{ hook: 'speed', type: 'perStack', value: 'v', cap: 5, count: 'finish', reset: 'month' }],
      '{stage} works {v}% faster for each Job that finished it this month (up to 5 Jobs). The count resets at each month\'s end.',
      'A Job finishes {stage}.'),
    card('design-deadlinePanic', 'design', 'Deadline Panic', 'year', curve(20, 80, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { weekday: 3 } }],
      '{stage} works {v}% faster on Thursdays.', 'Thursday.'),
    card('design-interns', 'design', 'Interns', 'year', curve(25, 75, 5),
      [{ hook: 'slots', type: 'slotAdd', value: 1, mark: true }, { hook: 'speed', type: 'markedRate', value: 'v' }],
      '+1 {stage} slot. A Job that starts in it works at {v}% speed until it finishes {stage}.', 'A Job starts in the extra slot.'),
    card('design-rubberDucky', 'design', 'Rubber Ducky Review', 'year', curve(50, 100, 5),
      [{ hook: 'risky', type: 'lossSkip', value: 'v' }],
      'After a lost Risky choice on a {stage} issue, the next {stage} issue planned has a {v}% chance to be called off.', 'A {stage} Risky choice is lost.'),
    card('design-cleanPlot', 'design', 'Clean Plot', 'year', curve(5, 20, 5),
      [{ hook: 'onStageFinish', type: 'handoff', value: 'v', to: 'permit', front: false }],
      'Jobs finishing {stage} need {v}% less Permitting work.', 'A Job finishes {stage} and needs a permit.'),
    card('design-macroDrafter', 'design', 'Macro Drafter', 'year', { C: 0.5, B: 0.75, A: 1, S: 1.25 },
      [{ hook: 'auto', type: 'autoRate', value: 'v' }],
      'Follows up on the oldest {stage} Job automatically, {v} time(s) a second.', 'Always on while the week runs.', { step: 0.05 }),
    card('design-charrette', 'design', 'Design Charrette', 'week', curve(50, 150, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'speed', type: 'speedPct', value: -20, stage: 'permit' }],
      '{stage} works {v}% faster, but Permitting works 20% slower.', 'Always on during next week.'),
    card('design-crunch', 'design', 'Crunch Week', 'week', curve(50, 200, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'issueOdds', type: 'addPct', value: 100 }],
      '{stage} works {v}% faster, but {stage} issues are twice as likely.', 'Always on during next week.'),
    card('design-redlineParty', 'design', 'Redline Party', 'week', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'click', type: 'chain', value: 'v' }],
      'Each of your Follow Ups on a {stage} Job also follows up on the next {v} active {stage} Job(s) in line (your own clicks only).',
      'Your Follow Up on a {stage} Job next week.'),
    card('design-loaner', 'design', 'Loaner Drafter', 'week', { C: 2, B: 3, A: 4, S: 5 },
      [{ hook: 'slots', type: 'slotAdd', value: 'v' }, { hook: 'slots', type: 'slotAdd', value: -1, stage: 'ce' }],
      '+{v} {stage} slot(s), but Capacity Engineering has 1 slot fewer.', 'Always on during next week.'),
    card('design-templateSprint', 'design', 'Template Sprint', 'week', curve(10, 40, 5),
      [{ hook: 'onStart', type: 'startCut', value: 'v' }],
      'Jobs that start {stage} next week need {v}% less {stage} work.', 'A Job starts {stage} next week.'),
    card('design-stampDay', 'design', 'Stamp Day', 'week', curve(10, 40, 5),
      [{ hook: 'onStageFinish', type: 'handoff', value: 'v', to: 'permit', done: true }],
      'Jobs finishing {stage} go to the front of the Permitting queue and start Permitting {v}% done.', 'A Job finishes {stage} next week and needs a permit.',
      { star: true }),
    card('design-reviewerPTO', 'design', 'Reviewer Back From PTO', 'week', curve(50, 100, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }],
      '{v}% chance that a {stage} issue planned for next week is called off.', 'A {stage} issue is planned for next week.'),
    card('design-secondChance', 'design', 'Second Chance', 'week', curve(5, 20, 5),
      [{ hook: 'risky', type: 'reroll', value: 'v' }],
      'The next lost Risky choice on a {stage} issue is rolled again once, {v}% more likely to win (up to a 95% chance).',
      'The next {stage} Risky choice that is lost.', { star: true, ready: true }),
    card('design-easement', 'design', 'Easement Signed', 'week', curve(20, 80, 5),
      [{ hook: 'issue', type: 'free', value: 'v', template: 'design-row-conflict' }],
      'The next Right-of-way conflict is covered: no delay, no choice, and it pays {v} bonus passings.', 'The next Right-of-way conflict.',
      { ready: true }),
    card('design-fieldDay', 'design', 'Field Day', 'week', { C: 2, B: 3, A: 4, S: 5 },
      [{ hook: 'stop', type: 'noWork' }, { hook: 'issueOdds', type: 'skipWeeks', value: 'v' }],
      '{stage} does no work next week, Follow Ups included. {stage} issues are called off for {v} week(s), counting that one.',
      'All next week, and the weeks after it.', { weeks: 1 })
  );

  // ---------- Permitting's new cards (ArtBoards/cards-v2.md section 8, cards 7-23 and 26-35) ----------
  // Only some Jobs need a permit (about 63% since Build 20, 36% before): these cards act on fewer Jobs, with the same numbers.
  // More effect hooks and types (engine): issue noSendBack (the milestone's issues add workdays instead of sending the Job
  // back) and lossCut (a lost Risky choice on the named issue costs less: workdays and lost passings); risky noSendBack
  // (Ready: the next lost Risky choice that would send a Job back adds workdays instead); sentBack pay (any Job sent back
  // pays) and resubmit (Ready: the next Job sent back returns at once, progress restored and more). anyStage: a Ready
  // card's effect acts on every milestone's issues and send-backs, not only its own; onStart instant (a chance to finish the
  // milestone at once); onStageFinish cost (bonus passings spent, never more than the bank holds, rule 6); click pay (the
  // player's Follow Ups pay, up to cap a week, rule 3); issue safePay; month cleanPay (a month with no issue there pays at
  // its close); weekStart expedite (queued Jobs start part done for bonus passings each, as many as the bank covers).
  // Value '-v': the card's value as a slowdown (Council Recess; lowerIsBetter: a boost makes it smaller, rule 12).
  // Conditions: monthWeek (the week of the month, or 'last'), hubCount (Jobs from the Job's hub in the milestone),
  // hubPeer (another Job from its hub is there), longWait (waited 2+ workdays in the queue), runWeek (the week of a
  // two-week card: 1, then 2).
  CARD_DEFS.push(
    card('permit-phoneTag', 'permit', 'Phone Tag Champion', 'year', curve(25, 100, 5),
      [{ hook: 'click', type: 'clickPct', value: 'v' }],
      'Follow Ups on {stage} Jobs are worth {v}% more, automatic ones too.', 'A Follow Up on a {stage} Job.', { opening: true }),
    card('permit-knowsGuy', 'permit', 'Knows a Guy', 'year', { C: 1.5, B: 1, A: 0.8, S: 0.5 }, // one decimal, as the issue applies it
      // Issues v2 (spec 5.2): every Permitting issue, Safe included (City requests more drawings, Pole owner says no, Poles
      // fail loading, New checklist, Railroad crossing).
      [{ hook: 'issue', type: 'noSendBack', value: 'v' }],
      '{stage} issues never send a Job back; they add {v} workday(s) of {stage} work instead.',
      'A {stage} issue would send a Job back.', { star: true, step: 0.1, lowerIsBetter: true }),
    // Issues v2 (spec 5.2): Traffic control plan rejected's loss no longer takes a slot; its workdays and lost passings shrink.
    card('permit-trafficTemplates', 'permit', 'Traffic Control Templates', 'year', { C: 25, B: 40, A: 60, S: 80 },
      [{ hook: 'issue', type: 'lossCut', value: 'v', template: 'permit-traffic-plan' }],
      'A lost Risky choice on Traffic control plan rejected costs {v}% less.',
      'A Risky choice on Traffic control plan rejected is lost.'),
    // Issues v2 (spec 5.2): any send-back, from any milestone.
    card('permit-billable', 'permit', 'Billable Revisions', 'year', { C: 60, B: 110, A: 170, S: 240 },
      [{ hook: 'sentBack', type: 'pay', value: 'v' }],
      'Each Job sent back pays {v} bonus passings.', 'A Job is sent back.'),
    card('permit-sameDay', 'permit', 'Same-Day Permit', 'year', curve(10, 40, 5),
      [{ hook: 'onStart', type: 'instant', value: 'v', if: { housings: 1 } }],
      'Single-housing Jobs have a {v}% chance to finish {stage} the moment they start it.', 'A single-housing Job starts {stage}.',
      { star: true }),
    card('permit-neighborhood', 'permit', 'Neighborhood Batch', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { hubCount: 2 } }],
      'While 2+ Jobs from the same hub are in {stage}, they work {v}% faster.', '2+ Jobs from one hub are in {stage}.'),
    card('permit-autoDialer', 'permit', 'Auto-Dialer', 'year', { C: 0.5, B: 0.75, A: 1, S: 1.25 },
      [{ hook: 'auto', type: 'autoRate', value: 'v' }],
      'Follows up on the oldest {stage} Job automatically, {v} time(s) a second.', 'Always on while the week runs.', { step: 0.05 }),
    card('permit-fax', 'permit', 'Fax Machine', 'year', curve(30, 120, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'stop', type: 'noWork', if: { monthWeek: 4, weekday: 0 }, tag: 'JAMMED', note: '{stage} jammed today' }],
      '{stage} works {v}% faster, but the fax jams on the Monday of each month\'s Week 4: no {stage} work that day.',
      'Always on; jams on Week 4 Mondays.', { star: true }),
    card('permit-calendar', 'permit', 'Permit Calendar', 'year', curve(20, 80, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { monthWeek: 'last' } }],
      '{stage} works {v}% faster in the last week of each month.', 'The last week of a month.'),
    card('permit-longWait', 'permit', 'Long Wait Payoff', 'year', { C: 2, B: 4, A: 6, S: 8 },
      [{ hook: 'onStageFinish', type: 'rawPct', value: 'v', if: { longWait: true } }],
      'Jobs that waited 2+ days in the {stage} queue deliver {v}% more raw passings when they clear.',
      'A Job that waited 2+ days finishes {stage}.', { star: true }),
    card('permit-preFiled', 'permit', 'Pre-Filed', 'year', curve(10, 40, 5),
      [{ hook: 'onStart', type: 'startDone', value: 'v' }],
      'Jobs arriving from Design start {stage} {v}% done.', 'A Job starts {stage}.', { opening: true }),
    card('permit-donuts', 'permit', 'Counter Donuts', 'year', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'slots', type: 'slotAdd', value: 'v', if: { firstDays: 2 } }],
      '+{v} {stage} slot(s) on Mondays and Tuesdays.', 'Monday and Tuesday.'),
    card('permit-priorityLane', 'permit', 'Priority Lane', 'year', curve(5, 20, 5),
      [{ hook: 'queueOrder', type: 'place', rule: 'multiFirst' }, { hook: 'speed', type: 'speedPct', value: 'v', if: { housingsAtLeast: 2 } }],
      'Multi-housing Jobs start {stage} before single-housing ones and work {v}% faster there.', 'A Job joins the {stage} queue.'),
    card('permit-paperTrail', 'permit', 'Paper Trail', 'year', curve(30, 120, 5),
      [{ hook: 'issue', type: 'safePay', value: 'v' }],
      'Each {stage} issue you take Safe pays {v} bonus passings.', 'A Safe choice on a {stage} issue.'),
    card('permit-cleanRecord', 'permit', 'Clean Record', 'year', curve(100, 400, 5),
      [{ hook: 'month', type: 'cleanPay', value: 'v' }],
      'A month with no {stage} issue pays {v} bonus passings at its close.', 'A month ends with no {stage} issue.'),
    card('permit-inspectionReady', 'permit', 'Inspection Ready', 'year', curve(5, 20, 5),
      [{ hook: 'onStageFinish', type: 'handoff', value: 'v', to: 'construction', front: false }],
      'Jobs finishing {stage} need {v}% less Construction work.', 'A Job finishes {stage}.'),
    card('permit-rushFee', 'permit', 'Rush Fee', 'year', curve(25, 100, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'onStageFinish', type: 'cost', value: 10 }],
      '{stage} works {v}% faster, but each Job finishing {stage} costs 10 bonus passings (no more than the bank holds).',
      'A Job finishes {stage}.'),
    card('permit-campOut', 'permit', 'Camp Out at City Hall', 'week', curve(50, 150, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'slots', type: 'slotAdd', value: -1, stage: 'design' }],
      '{stage} works {v}% faster, but Design has 1 slot fewer.', 'Always on during next week.'),
    card('permit-speedDial', 'permit', 'Speed Dial', 'week', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'click', type: 'pay', value: 'v', cap: 200 }],
      'Each of your Follow Ups on a {stage} Job pays {v} bonus passing(s), up to 200 a week (your own clicks only).',
      'Your Follow Up on a {stage} Job next week.'),
    card('permit-councilRecess', 'permit', 'Council Recess', 'week', { C: 20, B: 15, A: 10, S: 5 },
      [{ hook: 'issueOdds', type: 'cancelPct', value: 100 }, { hook: 'speed', type: 'speedPct', value: '-v' }],
      'No {stage} issues next week, but {stage} works {v}% slower.', 'All next week.', { lowerIsBetter: true }),
    card('permit-expedite', 'permit', 'Expedite Fee', 'week', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'weekStart', type: 'expedite', value: 'v', cost: 50, pct: 50 }],
      'When next week starts, {v} queued {stage} Job(s) start 50% done for 50 bonus passings each, as many as the bank covers.',
      'Start of next week.'),
    // Issues v2 (spec 5.2): a Ready card, used by the next send-back from any milestone (anyStage).
    card('permit-resubmittalDay', 'permit', 'Resubmittal Day', 'week', curve(10, 40, 5),
      [{ hook: 'sentBack', type: 'resubmit', value: 'v', anyStage: true }],
      'The next Job sent back returns at once to where it came from, its progress restored plus {v}% more.',
      'The next Job sent back.', { star: true, ready: true }),
    card('permit-blanket', 'permit', 'Blanket Week', 'week', curve(20, 60, 5),
      [{ hook: 'onStart', type: 'startCut', value: 'v', if: { hubPeer: true } }],
      'A Job that starts {stage} next week while another Job from its hub is there needs {v}% less work.',
      'A Job starts {stage} next week.'),
    card('permit-walkIn', 'permit', 'Walk-In Window', 'week', curve(30, 90, 5),
      [{ hook: 'onStart', type: 'startCut', value: 'v', if: { housings: 1 } }],
      'Single-housing Jobs that start {stage} next week need {v}% less {stage} work.', 'A single-housing Job starts {stage} next week.'),
    card('permit-holiday', 'permit', 'Holiday Week', 'week', curve(100, 250, 5),
      [{ hook: 'stop', type: 'noWork', if: { runWeek: 1 }, tag: 'HOLIDAY', note: '{stage} off this week' }, { hook: 'speed', type: 'speedPct', value: 'v', if: { runWeek: 2 } }],
      '{stage} does no work next week, Follow Ups included, then works {v}% faster the week after.', 'Next week and the week after.',
      { weeks: 2 }),
    card('permit-tcp', 'permit', 'TCP Pre-Approved', 'week', curve(20, 80, 5),
      [{ hook: 'issue', type: 'free', value: 'v', template: 'permit-traffic-plan' }],
      'The next Traffic control plan rejected is covered: no delay, no choice, and it pays {v} bonus passings.',
      'The next Traffic control plan rejected.', { ready: true }),
    card('permit-luckyStamp', 'permit', 'Lucky Stamp', 'week', { C: 1, B: 0.8, A: 0.5, S: 0.3 },
      [{ hook: 'risky', type: 'noSendBack', value: 'v', anyStage: true }],
      'The next lost Risky choice that would send a Job back, in any milestone, adds {v} workday(s) instead.',
      'The next Risky loss that would send a Job back.', { star: true, ready: true, step: 0.1, lowerIsBetter: true })
  );

  // ---------- Construction's new cards (ArtBoards/cards-v2.md section 9, cards 8-23 and 26-35) ----------
  // Construction works one housing at a time per slot. More effect hooks and types (engine): housing (when one of a Job's
  // housings is built: stack, Crew Morale's count this week; rawPct, added to that Job's raw passings; swap, workdays
  // given to another active Job; pay); issue issueSlots (each issue there adds a slot for workdays, a tempMod carrying the
  // card); onEnter firstDone (a Job entering the milestone starts its first housing part done); onMark workAdd (rule 16: a
  // Job marked as the card's, started in its extra slot, needs more work; slots mark: true); week weekCleanPay (a week with
  // no issue there pays); weekEnd lastOver (a Job with one housing left finishes it when that housing is over the share;
  // lowerIsBetter); handoff noCut (front of the next queue only) with mark (the card's Jobs: the byCard condition).
  // Speed perStack: count 'housing' with reset 'week' and capPct (a cap in %, rule 9). Conditions: months (month numbers,
  // January = 1), afterDays (from that many workdays into the week), firstHousing (the Job's first housing), byCard (a Job
  // the card handed on). An effect's tag and note: a downside's words while it holds (17.0 step 5, the hand's tags).
  CARD_DEFS.push(
    card('construction-whistle', 'construction', 'Foreman\'s Whistle', 'year', curve(25, 100, 5),
      [{ hook: 'click', type: 'clickPct', value: 'v' }],
      'Follow Ups on {stage} Jobs are worth {v}% more, automatic ones too.', 'A Follow Up on a {stage} Job.', { opening: true }),
    card('construction-hydroVac', 'construction', 'Hydro-Vac Truck', 'year', curve(50, 100, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v', template: 'cons-locate-miss' }],
      'Locate miss is {v}% less likely: a chance to call it off each time it is planned.', 'A Locate miss is planned.', { star: true }),
    card('construction-boring', 'construction', 'Boring Machine', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { housingsAtLeast: 2 } }],
      'Multi-housing Jobs work {v}% faster in {stage}.', 'Job has 2+ housings.', { opening: true }),
    card('construction-aerial', 'construction', 'Aerial Strand Crew', 'year', curve(20, 80, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { firstHousing: true } }],
      'Each Job\'s first housing builds {v}% faster.', 'A Job\'s first housing is built.'),
    card('construction-morale', 'construction', 'Crew Morale', 'year', { C: 1, B: 1.5, A: 2.5, S: 3 },
      [{ hook: 'speed', type: 'perStack', value: 'v', count: 'housing', reset: 'week', capPct: 15 }],
      'Each housing built this week makes {stage} {v}% faster for the rest of the week, up to 15%.', 'A housing is built.'),
    card('construction-spareVan', 'construction', 'Spare Parts Van', 'year', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'issue', type: 'issueSlots', value: 'v' }],
      'Each {stage} issue gives +1 {stage} slot for {v} full workday(s), carried into next week if the week ends first.', 'A {stage} issue comes up.'),
    card('construction-summer', 'construction', 'Summer Season', 'year', curve(20, 80, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { months: [6, 7, 8] } },
        { hook: 'speed', type: 'speedPct', value: -10, if: { months: [12, 1] }, tag: 'SLOW', note: '{stage} slow season, 10% slower' }],
      '{stage} works {v}% faster June to August, but 10% slower in December and January.', 'June to August; December and January.'),
    card('construction-flagger', 'construction', 'Traffic Flagger', 'year', curve(10, 40, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }],
      '{stage} issues are {v}% less likely: a chance to call each planned one off.', 'A {stage} issue is planned.'),
    card('construction-subcontractor', 'construction', 'Subcontractor', 'year', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'slots', type: 'slotAdd', value: 'v', mark: true }, { hook: 'onMark', type: 'workAdd', value: 10 }],
      '+{v} {stage} slot(s), but a Job that starts in one needs 10% more {stage} work.', 'A Job starts in a Subcontractor slot.',
      { star: true }),
    card('construction-bonusDrops', 'construction', 'Bonus Drops', 'year', curve(1, 4, 1),
      [{ hook: 'housing', type: 'rawPct', value: 'v' }],
      'Each housing built adds {v}% to its Job\'s raw passings when it clears.', 'A housing is built.', { star: true }),
    card('construction-huddle', 'construction', 'Daily Huddle', 'year', curve(20, 80, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { weekday: 0 } }],
      '{stage} works {v}% faster on Mondays.', 'Mondays.'),
    card('construction-stockpile', 'construction', 'Material Stockpile', 'year', curve(10, 40, 5),
      [{ hook: 'onEnter', type: 'firstDone', value: 'v' }],
      'Jobs arriving in {stage} start their first housing {v}% done.', 'A Job arrives in {stage}.'),
    card('construction-lowball', 'construction', 'Lowball Bid', 'year', curve(25, 100, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'issueOdds', type: 'addPct', value: 50 }],
      '{stage} works {v}% faster, but {stage} issues are 50% more likely.', 'Always on.'),
    card('construction-safety', 'construction', 'Safety Bonus', 'year', curve(30, 120, 5),
      [{ hook: 'week', type: 'weekCleanPay', value: 'v' }],
      'A week with no {stage} issue pays {v} bonus passings.', 'A week ends with no {stage} issue.'),
    card('construction-crewSwap', 'construction', 'Crew Swap', 'year', curve(0.25, 1, 0.25),
      [{ hook: 'housing', type: 'swap', value: 'v' }],
      'When a housing is built, its crew gives the oldest other active {stage} Job {v} workday(s) of progress.', 'A housing is built.',
      { star: true, step: 0.25 }),
    card('construction-restoration', 'construction', 'Restoration Crew', 'year', curve(5, 20, 5),
      [{ hook: 'onStageFinish', type: 'handoff', value: 'v', to: 'activation', front: false }],
      'Jobs finishing {stage} need {v}% less Activation work.', 'A Job finishes {stage}.'),
    card('construction-doubleShift', 'construction', 'Double Shift', 'week', curve(50, 150, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'slots', type: 'slotAdd', value: -1, stage: 'activation' }],
      '{stage} works {v}% faster, but Activation has 1 slot fewer.', 'Always on during next week.'),
    card('construction-pizza', 'construction', 'Pizza Lunch', 'week', { C: 2, B: 2.5, A: 3, S: 4 },
      [{ hook: 'click', type: 'clickTimes', value: 'v' }],
      'Follow Ups on {stage} Jobs count ×{v} next week, automatic ones too.', 'A Follow Up on a {stage} Job next week.', { step: 0.25 }),
    card('construction-mutualAid', 'construction', 'Mutual Aid', 'week', { C: 2, B: 3, A: 4, S: 5 },
      [{ hook: 'slots', type: 'slotAdd', value: 'v', if: { firstDays: 2 } }],
      '+{v} {stage} slots on Monday and Tuesday next week.', 'Monday and Tuesday next week.'),
    card('construction-paintMarks', 'construction', 'Paint Marks Week', 'week', curve(10, 40, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 100, template: 'cons-locate-miss' }, { hook: 'speed', type: 'speedPct', value: 'v' }],
      'No Locate miss next week, and {stage} works {v}% faster.', 'All next week.'),
    card('construction-rain', 'construction', 'Rain Delay', 'week', curve(100, 250, 5),
      [{ hook: 'stop', type: 'noWork', if: { firstDays: 2 }, tag: 'RAIN', note: '{stage} rained out today' },
        { hook: 'speed', type: 'speedPct', value: 'v', if: { afterDays: 2 } }],
      'No {stage} work next Monday and Tuesday, Follow Ups included; then {stage} works {v}% faster the rest of the week.',
      'Next week: Monday and Tuesday, then Wednesday to Friday.'),
    card('construction-crewPay', 'construction', 'Crew Bonus Pay', 'week', curve(10, 40, 5),
      [{ hook: 'housing', type: 'pay', value: 'v' }],
      'Each housing built next week pays {v} bonus passings.', 'A housing is built next week.'),
    card('construction-punchList', 'construction', 'Punch-List Day', 'week', { C: 60, B: 45, A: 30, S: 15 },
      [{ hook: 'weekEnd', type: 'lastOver', value: 'v' }],
      'When next week ends, every Job with one housing left to build finishes it, if that housing is over {v}% built.',
      'The end of next week.', { star: true, step: 5, lowerIsBetter: true }),
    card('construction-equipment', 'construction', 'Equipment Rental', 'week', curve(30, 90, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { housingsAtLeast: 3 } }],
      'Jobs with 3+ housings work {v}% faster in {stage} next week.', 'A Job with 3+ housings, next week.'),
    card('construction-inspector', 'construction', 'Inspector On Site', 'week', curve(10, 40, 5),
      [{ hook: 'onStageFinish', type: 'handoff', value: 0, to: 'activation', noCut: true, mark: true },
        { hook: 'speed', type: 'speedPct', value: 'v', stage: 'activation', if: { byCard: 'construction-inspector' } }],
      'Jobs finishing {stage} next week jump to the front of the Activation queue, and Activation works {v}% faster on them.',
      'A Job finishes {stage} next week.'),
    card('construction-standby', 'construction', 'Crew on Standby', 'week', curve(20, 80, 5),
      [{ hook: 'issue', type: 'free', value: 'v', template: 'cons-crew-no-show' }],
      'The next Crew no-show is covered: no delay, no choice, and it pays {v} bonus passings.', 'The next Crew no-show.',
      { ready: true })
  );

  // ---------- Activation's new cards (ArtBoards/cards-v2.md section 10, cards 7-23 and 26-35) ----------
  // Jobs clear and are scored here, so raw-passing effects pay out at once. Activation works one housing at a time per
  // slot. More effect hooks and types (engine): clear (as a Job clears: rawPct, added to its raw passings, flat when a
  // number, rule 12; firstRaw, the week's first clear only; pay, payPct (of its passings), chancePay (a chance, the cards
  // stream, to pay its passings)); onStart softLaunch (less work, and the Job's raw passings 5% lower when it clears);
  // onEnter allDone (every housing part done) and quietClear (in the card's second week N Jobs clear at once: at its start the
  // oldest already there, then the next to arrive; 17.0 step 7);
  // issue oneHousing (a named issue that adds work to every housing adds it to one, and less); weekEnd jobOver (every Job
  // there over the share done clears). Conditions: weekdays (a list), afterClose (the first week of a month after a
  // month close), laterHousing (a Job's housings after its first), noWait (the Job started without waiting in the queue).
  CARD_DEFS.push(
    card('activation-bridgeLine', 'activation', 'Bridge Line Regular', 'year', curve(25, 100, 5),
      [{ hook: 'click', type: 'clickPct', value: 'v' }],
      'Follow Ups on {stage} Jobs are worth {v}% more, automatic ones too.', 'A Follow Up on an {stage} Job.', { opening: true }),
    card('activation-fusionSplicer', 'activation', 'Fusion Splicer', 'year', curve(50, 100, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v', template: 'act-light-levels' }],
      'Light levels failing is {v}% less likely: a chance to call it off each time it is planned.', 'Light levels failing is planned.', { star: true }),
    card('activation-cutSheet', 'activation', 'Cut Sheet', 'year', curve(10, 40, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { housingsAtLeast: 2 } }],
      'Multi-housing Jobs work {v}% faster in {stage}.', 'Job has 2+ housings.', { opening: true }),
    card('activation-remoteTurnUp', 'activation', 'Remote Turn-Up', 'year', { C: 0.5, B: 0.75, A: 1, S: 1.25 },
      [{ hook: 'auto', type: 'autoRate', value: 'v' }],
      'Follows up on the oldest {stage} Job automatically, {v} time(s) a second.', 'Always on while the week runs.', { step: 0.05 }),
    card('activation-nightOwl', 'activation', 'Night Owl NOC', 'year', curve(20, 80, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { weekdays: [2, 3] } }],
      '{stage} works {v}% faster on Wednesdays and Thursdays.', 'Wednesday and Thursday.'),
    card('activation-lightMeter', 'activation', 'Light Meter Calibration', 'year', curve(10, 40, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 'v' }],
      '{stage} issues are {v}% less likely: a chance to call each planned one off.', 'An {stage} issue is planned.'),
    card('activation-firstLight', 'activation', 'First Light', 'year', curve(5, 20, 5),
      [{ hook: 'clear', type: 'firstRaw', value: 'v' }],
      'The first Job to clear each week delivers {v}% more raw passings.', 'The week\'s first clear.', { star: true }),
    card('activation-softLaunch', 'activation', 'Soft Launch', 'year', curve(10, 25, 5),
      [{ hook: 'onStart', type: 'softLaunch', value: 'v', rawPct: -5 }],
      'Jobs clear with {v}% of their {stage} work still left, but deliver 5% fewer raw passings.', 'A Job starts {stage}.'),
    card('activation-waitlist', 'activation', 'Customer Waitlist', 'year', { C: 2, B: 4, A: 6, S: 8 },
      [{ hook: 'clear', type: 'payPct', value: 'v' }],
      'Each Job that clears pays bonus passings worth {v}% of its passings.', 'A Job clears.'),
    card('activation-sweep', 'activation', 'Sweep & Balance', 'year', curve(5, 20, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { laterHousing: true } }],
      'Within a Job, each housing after the first works {v}% faster in {stage}.', 'A Job\'s second housing or later.'),
    card('activation-hotCut', 'activation', 'Hot Cut', 'year', curve(25, 100, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { noWait: true } }],
      'A Job that starts {stage} without waiting in its queue works {v}% faster there.', 'A Job walks straight into a free {stage} slot.',
      { star: true }),
    card('activation-doubleBooked', 'activation', 'Double-Booked Window', 'year', { C: 50, B: 40, A: 30, S: 20 },
      [{ hook: 'slots', type: 'slotAdd', value: 1 }, { hook: 'issueOdds', type: 'addPct', value: 'v' }],
      '+1 {stage} slot, but {stage} issues are {v}% more likely.', 'Always on.', { step: 5, lowerIsBetter: true }),
    card('activation-cutoverCalendar', 'activation', 'Cutover Calendar', 'year', curve(30, 120, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v', if: { afterClose: true } }],
      '{stage} works {v}% faster in the week after each month close.', 'The first week of a month.'),
    card('activation-fiveStar', 'activation', 'Five-Star Install', 'year', curve(5, 20, 5),
      [{ hook: 'clear', type: 'chancePay', value: 'v' }],
      'Each Job that clears has a {v}% chance to pay bonus passings equal to its passings.', 'A Job clears.', { star: true }),
    card('activation-spareOptics', 'activation', 'Spare Optics', 'year', curve(10, 40, 5),
      [{ hook: 'issue', type: 'oneHousing', value: 'v', template: 'act-light-levels' }],
      'Light levels failing adds work to one housing instead of all, and {v}% less.', 'Light levels failing comes up.'),
    card('activation-preProvisioned', 'activation', 'Pre-Provisioned', 'year', curve(10, 40, 5),
      [{ hook: 'onEnter', type: 'allDone', value: 'v' }],
      'Jobs arriving from Construction start {stage} {v}% done, every housing.', 'A Job arrives in {stage}.'),
    card('activation-truckRoll', 'activation', 'Truck Roll Avoidance', 'year', curve(25, 100, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'clear', type: 'rawPct', value: -3 }],
      '{stage} works {v}% faster, but clearing Jobs deliver 3% fewer raw passings.', 'Always on.'),

    card('activation-allNight', 'activation', 'All-Night Cutover', 'week', curve(50, 150, 5),
      [{ hook: 'speed', type: 'speedPct', value: 'v' }, { hook: 'slots', type: 'slotAdd', value: -1, stage: 'construction' }],
      '{stage} works {v}% faster, but Construction has 1 slot fewer.', 'All next week.'),
    card('activation-holdMusic', 'activation', 'Hold Music', 'week', { C: 2, B: 2.5, A: 3, S: 4 },
      [{ hook: 'click', type: 'clickTimes', value: 'v' }],
      'Follow Ups on {stage} Jobs do {v} times the work, automatic ones too.', 'A Follow Up on an {stage} Job next week.', { step: 0.25 }),
    card('activation-changeFreeze', 'activation', 'Change Freeze', 'week', curve(5, 20, 5),
      [{ hook: 'issueOdds', type: 'cancelPct', value: 100 }, { hook: 'slots', type: 'slotAdd', value: -1 },
        { hook: 'speed', type: 'speedPct', value: 'v' }],
      'No {stage} issues next week; {stage} has 1 slot fewer but works {v}% faster.', 'All next week.'),
    card('activation-cleanBill', 'activation', 'Clean Bill', 'week', curve(20, 80, 5),
      [{ hook: 'issue', type: 'free', value: 'v' }],
      'The next {stage} issue is covered: no delay, no choice, and it pays {v} bonus passings.', 'The next {stage} issue.',
      { ready: true }),
    card('activation-launchWeek', 'activation', 'Launch Week', 'week', curve(5, 20, 5),
      [{ hook: 'clear', type: 'rawPct', value: 'v' }],
      'Jobs clearing next week deliver {v}% more raw passings.', 'A Job clears next week.', { star: true }),
    card('activation-bonusTurnUp', 'activation', 'Bonus Turn-Up', 'week', curve(30, 120, 5),
      [{ hook: 'clear', type: 'pay', value: 'v' }],
      'Each Job clearing next week pays {v} bonus passings.', 'A Job clears next week.'),
    card('activation-massCutover', 'activation', 'Mass Cutover', 'week', { C: 85, B: 75, A: 65, S: 55 },
      [{ hook: 'weekEnd', type: 'jobOver', value: 'v' }],
      'When next week ends, every {stage} Job over {v}% done clears.', 'The end of next week.',
      { star: true, step: 5, lowerIsBetter: true }),
    card('activation-fieldVerification', 'activation', 'Field Verification', 'week', curve(10, 40, 5),
      [{ hook: 'onStart', type: 'startCut', value: 'v' }],
      'Jobs that start {stage} next week need {v}% less {stage} work.', 'A Job starts {stage} next week.'),
    card('activation-callback', 'activation', 'Customer Callback', 'week', { C: 1.25, B: 1.5, A: 1.75, S: 2 },
      [{ hook: 'scoring', type: 'clearWeight', value: 'v' }],
      'Jobs clearing next week count {v}\u00D7 for Fiscal Close cards.',
      'A Job clears next week: it counts as {v} clears, and its passings {v}\u00D7 in their payouts.', { step: 0.25 }),
    card('activation-quietNight', 'activation', 'Quiet Night', 'week', { C: 1, B: 2, A: 3, S: 4 },
      [{ hook: 'stop', type: 'noWork', if: { runWeek: 1 }, tag: 'QUIET', note: '{stage} quiet this week' },
        { hook: 'onEnter', type: 'quietClear', value: 'v', if: { runWeek: 2 } }],
      '{stage} does no work next week, Follow Ups included. The week after, it clears {v} Job(s) at once, the oldest there first.',
      'Next week, then the week after: Jobs already in {stage} (oldest first), then new arrivals.', { weeks: 2 })
  );

  // Fiscal Close scoring cards: fixed values, no rarity. They pay bonus passings and never change raw passings.
  CARD_DEFS.push(
    { id: 'same-hub-same-night', stage: null, name: 'Same Hub, Same Night', kind: 'fiscal', star: false, opening: false, tiers: null,
      effects: [{ hook: 'scoring', type: 'pairBonus', share: 0.5 }],
      text: 'Bonus passings worth 50% of the passings of the first pair of same-hub Jobs to clear in a week.',
      trigger: 'Two cleared Jobs share a hub (pair chosen by clear time, then Job ID).' },
    { id: 'strong-finish', stage: null, name: 'Strong Finish', kind: 'fiscal', star: false, opening: false, tiers: null,
      effects: [{ hook: 'scoring', type: 'weeklyBonus', minJobs: 3, share: 0.2 }],
      text: 'Bonus passings worth 20% of the week\'s raw passings, in a week with 3+ clears.', trigger: '3+ Jobs clear in the week.' }
  );
  // 17.0 step 7: the 8 new Fiscal Close cards (cards-v2.md section 11, cards 3-10). No tier; a perk slot; bonus passings only.
  // Shares (share, cap) carry Fiscal Close Champion's boost; Customer Callback weights clears and passings (rule 17); Audit
  // Proof (a boost: Champion never boosts it, rule 7) adds its share to every other card's payout. Effect types (all hook
  // scoring): streak (each week, engine fiscalWeekLines), monthEveryWeek / overGoal / comeback (at a month close),
  // quarterClose (at a quarter close and the year's end), bigJob / hatTrick (on the Job lines, scoring.js); boost payouts.
  const fiscal = function (id, name, effects, text, trigger) {
    return { id: id, stage: null, name: name, kind: 'fiscal', star: false, opening: false, tiers: null, effects: effects, text: text, trigger: trigger };
  };
  CARD_DEFS.push(
    fiscal('clean-sweep', 'Clean Sweep', [{ hook: 'scoring', type: 'monthEveryWeek', minJobs: 5, share: 0.1 }],
      'Bonus passings worth 10% of the month\'s raw passings, in a month where every week had 5+ clears.',
      'Every week of the month clears 5+ Jobs; paid at the month close.'),
    fiscal('over-goal', 'Over Goal', [{ hook: 'scoring', type: 'overGoal', share: 0.25 }],
      'At a month close, bonus passings worth 25% of the amount the month beat its goal by, on top of the month-end payout.',
      'The month beats its goal.'),
    fiscal('big-job-energy', 'Big Job Energy', [{ hook: 'scoring', type: 'bigJob', minHousings: 4, share: 0.15 }],
      'Bonus passings worth 15% of the passings of each Job with 4+ housings that clears.', 'A Job with 4+ housings clears.'),
    fiscal('hub-hat-trick', 'Hub Hat Trick', [{ hook: 'scoring', type: 'hatTrick', minJobs: 3, share: 0.3 }],
      'When 3 Jobs from the same hub clear in one week, they pay bonus worth 30% of their passings (once per hub each week).',
      'A third Job from one hub clears in the week.'),
    fiscal('quarter-close', 'Quarter Close', [{ hook: 'scoring', type: 'quarterClose', share: 0.05 }],
      'At each quarter close, bonus passings worth 5% of the quarter\'s raw passings, on top of the quarterly budget.',
      'A quarter closes (Weeks 12, 24, 36 and the year\'s end).'),
    fiscal('clearing-streak', 'Clearing Streak', [{ hook: 'scoring', type: 'streak', minJobs: 6, share: 0.02, cap: 0.2 }],
      'Bonus passings worth 2% of the week\'s passings for each week in a row with 6+ clears, up to 20%.',
      'A week clears 6+ Jobs; a week with fewer ends the streak.'),
    fiscal('comeback-story', 'Comeback Story', [{ hook: 'scoring', type: 'comeback', below: 0.75, share: 0.2 }],
      'Bonus passings worth 20% of the month\'s raw passings, in a month below 75% of its goal after Week 3 that still beats it.',
      'Behind after Week 3, then the month beats its goal.'),
    fiscal('audit-proof', 'Audit Proof', [{ hook: 'boost', type: 'payouts', share: 0.25 }],
      'Bonus payouts from your other cards are 25% bigger: year perks, week cards and other Fiscal Close cards.',
      'Another card pays bonus passings.')
  );

  // A run stores these definitions as its card list (Build 17; the save migration replaces an older run's 16.3-shape list).
  const cardFamilies = CARD_DEFS;

  const rules = {
    // Year 1's seasonal base goals. The annual raw goal is their sum. Later years scale them (see `years`).
    months: [
      { name: 'January', target: 3100 },
      { name: 'February', target: 3800 },
      { name: 'March', target: 4200 },
      { name: 'April', target: 4600 },
      { name: 'May', target: 5000 },
      { name: 'June', target: 5350 },
      { name: 'July', target: 5600 },
      { name: 'August', target: 5450 },
      { name: 'September', target: 4850 },
      { name: 'October', target: 4400 },
      { name: 'November', target: 3900 },
      { name: 'December', target: 3650 }
    ],
    weeksPerMonth: 4,
    weekSeconds: 120,
    // Follow Up clicks count in game time. A click credits workDaysPerClickAt1x x the current speed, so clicking at a
    // steady pace (per real second) credits the same work per game week at every speed. 0.01 workdays (6 work
    // minutes) at slow, 8 minutes at medium, 16 at fast. Automatic clicks (line D, Crew Check-In) run in game time too:
    // their rate is per second of game time and each is worth the slow value. Build 20 made a click worth five times as
    // much (it was 0.002). Hits on Special Jobs have their own values (special, below) and did not change.
    followUp: { workDaysPerClickAt1x: 0.01 },
    // Holding (Build 22; the tree's Steady Hand and Next in Line). waitMs: a press that stays down starts to repeat after this
    // long. perSecond (Balance): held clicks a second, by Steady Hand's level. heldClickWorth (Balance): the share of a real
    // click's work time each of them takes off, after everything that boosts clicks (the press itself is a full click). slip: a
    // finger that moves further than this many pixels lets go.
    hold: { waitMs: 300, perSecond: [2, 3, 4, 5], heldClickWorth: 0.5, slip: 24 },
    // The robot helpers (Build 22; src/robots.js). size: every robot, in px. bigJob: a Job over this many passings gets the
    // determined face. swingMs: one swing.
    robots: { size: 46, bigJob: 250, swingMs: 380 },
    // The "Bring in a Job" pad (Build 21, all Balance; the tree's Intake Calls and Standing Intake). clicks: a full pad brings in
    // one Job. levels: by Intake Calls' level, so many Jobs in every so many weeks (counted from Week 1). fillDays: the workdays
    // Standing Intake takes to fill an empty pad. idStart: the pad's Jobs are numbered from here, so no other Job's number moves.
    intakePad: { clicks: 10, levels: [{ jobs: 1, weeks: 2 }, { jobs: 1, weeks: 1 }, { jobs: 3, weeks: 2 }, { jobs: 2, weeks: 1 }], fillDays: 1, idStart: 45001 },
    // After a won year (Build 21, all Balance): next goal = last goal x goalGrowth, rounded to roundTo; the twelve monthly base
    // goals scale by the same factor and keep their shape. The year has jobsGrowth times the scheduled Jobs of the year before,
    // and its scheduled passings grow by passingsGrowth: into Year 2, into Year 3, and into every year after (engine growthInto).
    years: { goalGrowth: 1.15, jobsGrowth: 1.12, passingsGrowth: [1.18, 1.17, 1.17], roundTo: 10 },
    // Tech tree (src/tree.js holds the maps and effects). Placeholders for Balance. Costs in bonus passings: the start node
    // startCost; an upgrade's level 1 costs baseCost x posGrowth^(its position along the line, 0-based) and each further
    // level levelGrowth x the one before; a triangle triangleMult x and an end endMult x the level-1 cost at its position;
    // every price x ownedGrowth^(levels already bought anywhere in the tree); all rounded to roundTo. Tuned with
    // tests/tree-costs.js (10 seeds, 'good' autoplay, cheapest-first buying) to about one unlock per quarter close. Build 15:
    // the start node has startLevels levels, each startGrowth x the one before. Level caps: baseCaps by shape (an end's is
    // baseCaps.end), +capPerTriangle when the triangle before the upgrade on its line is owned; the upgrades before a
    // line's first triangle get +capPerStartLevel for each start level after the first.
    // Buying opens at each quarter close: after closeWeeks (the week report and draft are done), and at the last one from
    // the result of a won year. Quarterly budget: each quarter close (the month close of a closeWeeks week) pays
    // quarterBudget x that quarter's raw passings into the bonus bank, rounded, whether or not any goal was met.
    tree: { startCost: 1000, baseCost: 900, posGrowth: 1.5, levelGrowth: 1.6, triangleMult: 4, endMult: 10, ownedGrowth: 1.1, roundTo: 10,
      capPerTriangle: 3, baseCaps: { circle: 2, square: 4, hex: 8, end: 2 }, startLevels: 3, startGrowth: 3, capPerStartLevel: 1, closeWeeks: [12, 24, 36, 48], riskyCap: 0.8, quarterBudget: 0.03 },
    maxPermanentPerks: 6,
    // Slow, medium, fast: a week lasts 120 / 90 / 45 real seconds. The player never sees these multipliers (Build 19).
    // 4/3 and 8/3 are not exact numbers: compare speeds with engine speedIndex, never with ===.
    timeSpeeds: [1, 4 / 3, 8 / 3],
    cardsPerDraft: 3,
    // Independent seeded streams; changing one does not shift the others.
    seeds: { arrivals: 1101, issues: 2202, draft: 3303, opening: 4404, risk: 5505, reroll: 6606 },
    rarityWeights: { C: 55, B: 30, A: 12, S: 3 },

    // Special Jobs (Build 19; design/special-jobs.md). on: false (?special=0) switches all three off.
    // hit: what a player's hit is worth at the slow speed (x the speed: 3 / 4 / 8), and what one automatic click does.
    // count: how many a year, weeks: the weeks they may start in, gap: the least distance between two of a kind.
    // escalation.clear: the weeks after its own that no other Escalation or Rework may start in. Passings are raw ones.
    special: {
      on: true, hit: 3,
      escalation: { count: [4, 8], weeks: [3, 44], clear: 3, dueDays: 15, bonus: 500, maxHousings: 2,
        hp: { ce: [270, 370], design: [340, 460], permit: [340, 460], construction: [510, 690], activation: [270, 370] },
        // (Balance) the drawn HP times this: the first number in the first of `weeks`, the second in the last, a straight line between.
        hpScale: [0.65, 1.25] },
      golden: { count: [4, 8], weeks: [1, 46], gap: 3, maxPassings: 240, meter: 800, from: 1.5, to: 3 },
      // Never in a month's first week (its Job must have cleared earlier in the month and be settled). earliest, latest: when
      // it starts, as a share of the week; seconds: (Balance) the first number in the first of `weeks`, the second in the last, a
      // straight line between, in whole seconds; perHousing: its weight is its Construction workdays plus this for each housing.
      rework: { count: [5, 7], weeks: [14, 44], gap: 1, hits: 20, seconds: [20, 14], riseMs: 550, earliest: 0.05, latest: 0.45, perHousing: 1 }
    },

    // One-time starting perk, dealt before January Week 1: the cards marked opening, one per milestone, C or B.
    openingDraft: { count: 3, rarities: ['C', 'B'] },
    // Regular drafts (cards v2, ArtBoards/cards-v2.md section 4): each family is drawn by weight without replacement; a star
    // card weighs starWeight, and a card shown in the previous draft (rerolled-away ones too) is multiplied by
    // previousWeight. No more than maxPerMilestone cards from one milestone and maxFiscal Fiscal Close cards in one draft
    // (Fiscal Close Champion's guaranteed card stays within that). All Balance.
    dealing: { starWeight: 1 / 3, previousWeight: 0.25, maxPerMilestone: 2, maxFiscal: 1 },

    stages: [
      { id: 'ce', name: 'Capacity Engineering', level: 'job', slots: 3, speed: 1 },
      { id: 'design', name: 'Design', level: 'job', slots: 2, speed: 1 },
      { id: 'permit', name: 'Permitting', level: 'job', slots: 3, speed: 1, skippable: true },
      { id: 'construction', name: 'Construction', level: 'housing', slots: 3, speed: 1 },
      { id: 'activation', name: 'Activation', level: 'housing', slots: 2, speed: 1 }
    ],

    // Limits for generated Jobs. Ranges are [min, max]; housing-stage work is per housing. Since Build 20 housings and passings come
    // from jobRules, and it scales the Permitting and Construction work and sets Activation's.
    jobGen: {
      idStart: 25001,
      hubs: ['North Yard', 'South Hub', 'East Ridge', 'West Gate'],
      streets: ['Birchwood', 'Harbor', 'Quarry', 'Elm', 'Cedar Bluff', 'Old Mill', 'Lakeview', 'Granite Park', 'Sparrow Hill',
        'Pine Hollow', 'Maple Ridge', 'Foxglove', 'Juniper', 'Copper Creek', 'Willow Bend', 'Stonegate'],
      suffixes: ['Ct Extension', 'Lane Infill', 'Rd Rebuild', 'MDU Riser', 'Loop', 'Spur', 'Terrace', 'Phase 2', 'Drop', 'Lateral'],
      passingsPerHousing: [30, 80],
      housings: [1, 4],
      permitChance: 0.6,
      workDays: { ce: [0.5, 1.25], design: [0.75, 1.75], permit: [1, 2.5], construction: [0.75, 1.75], activation: [0.25, 0.6] }
    },

    // How a year's Jobs are made (Build 20; design/jobs.md). All Balance; none of it is a field rule. A pair is [least, most].
    jobRules: {
      total: 46500,                  // Year 1's scheduled Jobs add up to this (later years: years.passingsGrowth)
      // One to four housings, by weight; the weights of 2+ are multiplied by bigYear, somewhere in its range each year.
      housings: { weights: [65, 24, 9, 2], bigYear: [0.7, 1.3] },
      // Passings of one housing: log-normal (sigma for Jobs of 1 / 2 / 3 / 4 housings), kept in range, then scaled to the
      // total; min: the least a Job has. split: each housing's part of an even share.
      passings: { mean: 105, sigma: [0.75, 0.45, 0.33, 0.3], range: [12, 420], min: 8, split: [0.8, 1.2] },
      busy: { swing: [0.05, 0.35], calmAfter: 40, calm: 0.3 }, // busier and quieter months; after calmAfter weeks, that much of the swing
      starter: { passings: [57, 133] },                        // per housing; on top of the total (as the reserve's Jobs are)
      reserve: { weights: [70, 30], passings: [80, 150] },
      lines: { aerial: 35, underground: 35, mixed: 30 },
      // A hidden number per housing that only sets times. It is never shown or named in the game.
      load: { none: 0.12, perPassings: 13, vary: [0.6, 1.4], range: [1, 24] },
      housingsAt: 0.5, // Design this far done: the housings are known
      // What Design finds in a housing: a chance, plus more of it the nearer its passings are to bigAt (fiber: 1 / 2+ housings).
      design: { bigAt: 260, fiber: [0.16, 0.36], fiberBig: 0.3, coax: 0.1, coaxBig: 0.45, pedestal: 0.62 },
      permits: { bore: 0.9, vault: 0.25, overlash: 0.9, power: 0.2, traffic: 0.2, bus: 0.07, streetcar: 0.05, privateProperty: 0.25, most: 3 },
      // Permitting: jobGen's range x permit x (1 + permitMore for each permit after the first). Construction, a housing:
      // jobGen's range x (1 + underground, halved for both) x (size[0] + size[1] x passings / sizeAt, up to sizeMax) x (base +
      // what Design found) x construction, the main difficulty dial. Activation, a housing: activation + activationPerLoad x load.
      work: { permit: 0.62, permitMore: 0.35, underground: 0.5, size: [0.5, 0.5], sizeAt: 100, sizeMax: 2.4, base: 0.5, fiber: 0.64, coax: 0.4, pedestal: 0.28,
        construction: 0.938, activation: 0.16, activationPerLoad: 0.05 },
      bigOver: BIG_OVER // Capacity Engineering and Design: a Big Job has more passings than this, a Small Job this many or fewer
    },

    // enabled: Jobs come with a scope that Design finds. housingWeights, passingBands and permitReview are Build 19's Jobs: a
    // run saved before Build 20 finishes its year with them.
    scopedJobs: {
      enabled: true,
      housingWeights: [50, 30, 15, 5],
      maxPassings: 800,
      passingBands: [
        { weight: 59, passings: [25, 65] }, { weight: 24, passings: [55, 120] },
        { weight: 10, passings: [90, 180] }, { weight: 6, passings: [230, 480] },
        { weight: 1, passings: [480, 800] }
      ],
      // Fictional probabilities and workload values for game tuning, not field rules.
      design: { heavyMinHousings: 3, heavyMinAverage: 155, heavyMinTotal: 500,
        fiber: 'Fiber construction', coax: 'Coax construction', pedestal: 'Pedestal replacement' },
      permitReview: { lightChance: 0.18, coaxChance: 0.67, fiberChance: 0.90,
        pedestalChance: 0.67, extraHousingChance: 0.025, maxChance: 0.97 }
    },
    // Scheduled reserve checks can add at most two Jobs per week, and stop if Construction is backed up.
    intakeReserve: { enabled: true, minWaiting: 2, intervalDays: 0.5, maxJobsPerWeek: 2, maxConstructionQueuedHousings: 8 },
    // Week 1 starts with this batch queued in Capacity Engineering (nothing preloaded downstream).
    // Set `jobs` to an array of explicit job definitions to replace the generated batch.
    starter: { count: 6, housings: [1, 2], permitChance: 0.4, workScale: 0.7, jobs: null },

    arrivals: { minJobsPerWeek: 3, batchesPerWeek: [2, 4], batchSize: [1, 3], windowEnd: 0.9 },

    // chance: odds a week schedules an issue; at most one decision per week.
    // earliest/latest: fraction of the week; retryDays: re-check delay when no Job is eligible.
    // Each template has options [Safe, Risky]. Safe = one known effect list. Risky = `chance` of `success`,
    // otherwise `failure` (worse than Safe). `requires`/`fallback` swap in a valid Risky choice when the board can't support it
    // (Build 18: only Crew no-show keeps one, spec 2.3).
    issues: {
      chance: 0.6, earliest: 0.1, latest: 0.85, retryDays: 0.5, lastRetry: 0.95,
      // Issues v2 (Build 18): the weekly plan (engine planIssue). Each eligible milestone's share of the weekly chance:
      // blend x an even share + (1 - blend) x its share of the active exposure, times stageWeight (tuned in step 6b with
      // tests/sim-issues.js; aimed at CE 4 / Design 6 / Permitting 5 / Construction 7 / Activation 4.5 issues a year).
      blend: 0.5,
      stageWeight: { ce: 0.7, design: 1, permit: 1.2, construction: 0.8, activation: 1.35 },
      maxAdd: 0.9, // "more likely" cards never take a milestone's chance above this
      repeat: { seen: 0.25, last: 0 }, // an issue seen this year; the last issue in its milestone (spec 1.4)
      calendarWeight: 3, // a calendar issue in its months (spec 10.9)
      fun: { chance: 0.05, clearAt: 0.75, keep: 3 }, // the fun roll, and when the fun pool rotates (spec 1.5)
      // A `bonus` effect's sizes in bonus passings (spec 2.2; `size` S/M/L/W, or a plain `amount`).
      bonus: { S: 40, M: 60, L: 80, W: 160 },
      // Step 6b: an issue's cost sits in Construction time (the bottleneck; a day lost elsewhere is mostly made up in the queues),
      // and one side of most issues grows with the Job (its housings, passings), so the better option depends on the Job.
      // A `sendBack` (spec 4.2): the Design redo is design x the Job's original Design work; Permitting after that redo (a Job
      // sent back from Construction) is permitAfterDesign x its Permitting work; a new permit (sent back to Permitting) is
      // permit x its Permitting work.
      // minDesign (Step 3, Balance): the Design redo is at least this many workdays, before the shield and the tree's cuts.
      sendBack: { design: 0.35, minDesign: 1, permitAfterDesign: 0.4, permit: 0.6 },
      // A re-roll (Second Chance, Second Look) is the chance plus its points, up to this cap (spec 3, Balance).
      rerollCap: 0.95,
      // Each template: kind 'milestone' (default) | 'calendar' | 'weather' | 'fun'; months: [1..12] when only in those months;
      // shape 'job' (default: the drawn Job) | 'wide' (the milestone as a whole: no Job).
      // Effects (workdays; spec 2.2): delay {days} (the Job, or its housing); everyHousing {days} (every unfinished housing of
      // the Job); every {days, carry: delay | everyHousing | later, stage, perHousing} (every active Job in the milestone);
      // other {days} (another active Job there, or this one if none); later {stage, days, perHousing} (when the Job reaches
      // that milestone; once, on the first housing, unless perHousing); slot {stage, add, days}; slow {stage, pct, days |
      // 'week', after (starts that many workdays later: "then 40% slower")}; stop {stage, days}; passings {pct}; sendBack {to:
      // design | permit}; bonus {size | amount}. A slot, slow or
      // stop without a stage acts on the issue's milestone. Work effects are cut by the milestone's shields; slot, slow and
      // stop carry over the week's end (spec 10.1), apart from a slow for the rest of the week ('week').
      // A Risky option's `bonus` (S / M / L / W, spec 3) is paid on a win on top of its listed effects (buildIssue adds it).
      // The 84 issues of design/issues-v2.md's appendix (Build 18); win chances and numbers are Balance.
      templates: [
        { id: 'ce-survey-gap', stage: 'ce', title: 'Stale usage data',
          text: 'The usage data for this node is months out of date.',
          options: [
            { kind: 'safe', label: 'Wait for fresh data', effects: [{ type: 'delay', days: 1 }, { type: 'later', stage: 'construction', days: 1.5 }] },
            { kind: 'risky', label: 'Size it from the old numbers', chance: 0.45, bonus: 'S',
              success: { label: 'The old numbers hold', effects: [] },
              failure: { label: 'Usage has grown since', effects: [{ type: 'later', stage: 'construction', days: 2, perHousing: true }] } }
          ] },
        { id: 'ce-node-conflict', stage: 'ce', title: 'Node capacity conflict',
          text: 'An adjacent build already reserved the node capacity this Job needs.',
          options: [
            { kind: 'safe', label: 'Wait for the node split', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }] },
            { kind: 'risky', label: 'Re-route to an alternate node', chance: 0.45, bonus: 'M',
              success: { label: 'Alternate node has room', effects: [] },
              failure: { label: 'Alternate node needs a longer build', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 2.5 }] } }
          ] },
        { id: 'ce-license-lapsed', stage: 'ce', title: 'License lapsed', shape: 'wide',
          text: 'The planning software\'s license expired overnight. Nobody got the renewal email.',
          options: [
            { kind: 'safe', label: 'Use the old backup tool', effects: [{ type: 'slow', pct: 40, days: 1.5 }] },
            { kind: 'risky', label: 'Call the vendor\'s emergency line', chance: 0.45, bonus: 'M',
              success: { label: 'Renewed within the hour', effects: [] },
              failure: { label: 'On hold all day', effects: [{ type: 'stop', days: 2 }, { type: 'slow', pct: 40, days: 2, after: 2 }] } }
          ] },
        { id: 'ce-engineer-pulled', stage: 'ce', title: 'Pulled to another area',
          text: 'The engineer on this Job was moved to a different area mid-design.',
          options: [
            { kind: 'safe', label: 'Write handover notes for the next engineer', effects: [{ type: 'delay', days: 1 }, { type: 'later', stage: 'construction', days: 2 }] },
            { kind: 'risky', label: 'Have them finish it between other Jobs', chance: 0.45, bonus: 'S',
              success: { label: 'Finished between Jobs', effects: [] },
              failure: { label: 'Two Jobs half done', effects: [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 2, perHousing: true }] } }
          ] },
        { id: 'ce-file-format', stage: 'ce', title: 'File format mismatch',
          text: 'The new software version saves files the design team can\'t open.',
          options: [
            { kind: 'safe', label: 'Convert the files by hand', effects: [{ type: 'delay', days: 0.75 }, { type: 'later', stage: 'construction', days: 1 }] },
            { kind: 'risky', label: 'Send them as they are', chance: 0.45, bonus: 'S',
              success: { label: 'Design opens them fine', effects: [] },
              failure: { label: 'Design can\'t open them', effects: [{ type: 'later', stage: 'design', days: 1, perHousing: true }, { type: 'later', stage: 'construction', days: 1, perHousing: true }] } }
          ] },
        { id: 'ce-address-count', stage: 'ce', title: 'Address count mismatch',
          text: 'The home count in the records doesn\'t match what the survey found.',
          options: [
            { kind: 'safe', label: 'Recount from the field data', effects: [{ type: 'delay', days: 1 }, { type: 'later', stage: 'construction', days: 1 }] },
            { kind: 'risky', label: 'Go with the records', chance: 0.4, bonus: 'M',
              success: { label: 'The records were right', effects: [] },
              failure: { label: 'The records were wrong', effects: [{ type: 'later', stage: 'construction', days: 1 }, { type: 'passings', pct: -10 }] } }
          ] },
        { id: 'design-row-conflict', stage: 'design', title: 'Right-of-way conflict',
          text: 'The planned route crosses a parcel without an easement.',
          options: [
            { kind: 'safe', label: 'Redesign the route', effects: [{ type: 'delay', days: 1 }, { type: 'later', stage: 'construction', days: 2.5 }] },
            { kind: 'risky', label: 'Request a temporary easement', chance: 0.45, bonus: 'M',
              success: { label: 'Easement granted', effects: [] },
              failure: { label: 'Easement denied; route trimmed', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 2.5 }, { type: 'passings', pct: -15 }] } }
          ] },
        { id: 'design-reviewer-out', stage: 'design', title: 'Design reviewer out',
          text: 'The assigned design reviewer is out for two days.',
          options: [
            { kind: 'safe', label: 'Wait for the reviewer', effects: [{ type: 'delay', days: 0.75 }, { type: 'later', stage: 'construction', days: 1.5 }] },
            { kind: 'risky', label: 'Approve with field notes', chance: 0.45, bonus: 'S',
              success: { label: 'Field notes are enough', effects: [] },
              failure: { label: 'Field notes cause rework', effects: [{ type: 'later', stage: 'construction', days: 2, perHousing: true }] } }
          ] },
        { id: 'design-overnight-questions', stage: 'design', title: 'Overnight questions',
          text: 'Your questions reached the design team after they\'d gone home. Their answers will reach you after you\'ve gone home.',
          options: [
            { kind: 'safe', label: 'Wait a full round trip', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 1, perHousing: true }] },
            { kind: 'risky', label: 'Make the call yourself and flag it for review', chance: 0.45, bonus: 'S',
              success: { label: 'The review agrees', effects: [] },
              failure: { label: 'The review disagrees', effects: [{ type: 'delay', days: 2.5 }, { type: 'later', stage: 'construction', days: 1, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 2 }] } }
          ] },
        { id: 'design-holiday-overseas', stage: 'design', title: 'Holiday overseas', shape: 'wide',
          text: 'The design team is off for a public holiday nobody here knew about.',
          options: [
            { kind: 'safe', label: 'Wait it out', effects: [{ type: 'slow', pct: 50, days: 2 }] },
            { kind: 'risky', label: 'Pay for weekend overtime', chance: 0.4, bonus: 'M',
              success: { label: 'The weekend shift catches up', effects: [] },
              failure: { label: 'Nobody takes the overtime', effects: [{ type: 'stop', days: 2.5 }] } }
          ] },
        { id: 'design-old-base-map', stage: 'design', title: 'Out-of-date base map',
          text: 'Permitting\'s walkout shows the base map is years out of date.',
          options: [
            { kind: 'safe', label: 'Redraw from the walkout', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 3 }] },
            { kind: 'risky', label: 'Draw from the old map', chance: 0.4, bonus: 'M',
              success: { label: 'The old map was close enough', effects: [] },
              failure: { label: 'The field finds the changes', effects: [{ type: 'delay', days: 0.5 }, { type: 'later', stage: 'construction', days: 3.5, perHousing: true }] } }
          ] },
        { id: 'design-remote-desktop', stage: 'design', title: 'Remote desktop down', shape: 'wide',
          text: 'The remote desktop the design team uses has gone down.',
          options: [
            { kind: 'safe', label: 'Wait for IT', effects: [{ type: 'slow', pct: 50, days: 1 }] },
            { kind: 'risky', label: 'Work from local copies', chance: 0.45, bonus: 'S',
              success: { label: 'Everything syncs', effects: [] },
              failure: { label: 'Merge conflicts', effects: [{ type: 'every', days: 2.5 }] } }
          ] },
        { id: 'design-three-redlines', stage: 'design', title: 'Three sets of redlines',
          text: 'Three reviewers sent back three different sets of redlines. They disagree with each other.',
          options: [
            { kind: 'safe', label: 'Get everyone in one meeting', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 1.5 }] },
            { kind: 'risky', label: 'Merge them yourself', chance: 0.45, bonus: 'S',
              success: { label: 'Everyone signs off', effects: [] },
              failure: { label: 'Nobody signs off', effects: [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 2, perHousing: true }] } }
          ] },
        { id: 'permit-drawings', stage: 'permit', title: 'City requests more drawings',
          text: 'The municipality wants revised plan sheets before issuing.',
          options: [
            { kind: 'safe', label: 'Accept the permit delay', effects: [{ type: 'delay', days: 1.5 }, { type: 'slot', stage: 'construction', add: -1, days: 3 }] },
            { kind: 'risky', label: 'Push back with the current drawings', chance: 0.4, bonus: 'M',
              success: { label: 'City accepts the drawings', effects: [] },
              failure: { label: 'City rejects; revise the Design and resubmit', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }] } }
          ] },
        { id: 'permit-traffic-plan', stage: 'permit', title: 'Traffic control plan rejected',
          text: 'The traffic control plan was returned with comments.',
          options: [
            { kind: 'safe', label: 'Wait for the city traffic review', effects: [{ type: 'delay', days: 1.5 }, { type: 'slot', stage: 'construction', add: -1, days: 1.5 }] },
            { kind: 'risky', label: 'Narrow the work zone', chance: 0.45, bonus: 'S',
              success: { label: 'Narrow zone approved', effects: [] },
              failure: { label: 'Narrow zone rejected', effects: [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'permit-missed-permit', stage: 'permit', title: 'Missed permit',
          text: 'One road crossing on this Job never got a permit.',
          options: [
            { kind: 'safe', label: 'File it now', effects: [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }] },
            { kind: 'risky', label: 'Ask the city to add it to the open permit', chance: 0.4, bonus: 'M',
              success: { label: 'The city adds it', effects: [] },
              failure: { label: 'The city wants the crossing redrawn', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 2 }] } }
          ] },
        { id: 'permit-pole-owner', stage: 'permit', title: 'Pole owner objects',
          text: 'The pole owner won\'t allow your new cable or a power supply on their poles without a study.',
          options: [
            { kind: 'safe', label: 'Order the engineering study', effects: [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 2, perHousing: true }] },
            { kind: 'risky', label: 'Argue the existing agreement covers it', chance: 0.4, bonus: 'M',
              success: { label: 'The agreement covers it', effects: [] },
              failure: { label: 'The pole owner says no; route around the poles', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 2, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 3 }] } }
          ] },
        { id: 'permit-pole-loading', stage: 'permit', title: 'Poles fail loading',
          text: 'The pole owner says three poles fail loading and wants you to pay to replace them. The quote is eye-watering.',
          options: [
            { kind: 'safe', label: 'Reroute around them', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }] },
            { kind: 'risky', label: 'Negotiate a shared cost', chance: 0.4, bonus: 'L',
              success: { label: 'They split the cost', effects: [] },
              failure: { label: 'They hold out; wait for the new poles', effects: [{ type: 'passings', pct: -15 }, { type: 'delay', days: 2.5 }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 3 }] } }
          ] },
        { id: 'permit-new-checklist', stage: 'permit', title: 'New checklist',
          text: 'The jurisdiction changed its submittal checklist last week and told no one.',
          options: [
            { kind: 'safe', label: 'Resubmit on the new checklist', effects: [{ type: 'delay', days: 2 }, { type: 'later', stage: 'construction', days: 2 }] },
            { kind: 'risky', label: 'Submit on the old one', chance: 0.45, bonus: 'S',
              success: { label: 'Nobody notices', effects: [] },
              failure: { label: 'Rejected; redo the Design to the new checklist', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 2, perHousing: true }] } }
          ] },
        { id: 'permit-railroad', stage: 'permit', title: 'Railroad crossing',
          text: 'The route crosses a railroad. The railroad\'s review takes as long as it takes, and the fee is whatever they say it is.',
          options: [
            { kind: 'safe', label: 'Reroute to a road crossing', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }] },
            { kind: 'risky', label: 'Apply for the crossing', chance: 0.4, bonus: 'L',
              success: { label: 'The railroad approves', effects: [] },
              failure: { label: 'The railroad takes its time and its fee', effects: [{ type: 'delay', days: 3 }, { type: 'passings', pct: -10 }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 3 }] } }
          ] },
        { id: 'permit-trees-first', stage: 'permit', title: 'Trees first',
          text: 'The pole owner says the trees along the route have to be trimmed before anyone can attach.',
          options: [
            { kind: 'safe', label: 'Hire a tree crew', effects: [{ type: 'delay', days: 1.5 }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }] },
            { kind: 'risky', label: 'Ask the city\'s tree crew to fit you in', chance: 0.45, bonus: 'S',
              success: { label: 'They fit you in', effects: [] },
              failure: { label: 'They fit you in next month; reroute instead', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 2.5 }] } }
          ] },
        { id: 'permit-wetland', stage: 'permit', title: 'Wetland buffer',
          text: 'Part of the route is inside a wetland buffer, which means an environmental review.',
          options: [
            { kind: 'safe', label: 'File for the review', effects: [{ type: 'delay', days: 2 }, { type: 'slot', stage: 'construction', add: -1, days: 3 }] },
            { kind: 'risky', label: 'Argue the route is outside the buffer', chance: 0.4, bonus: 'M',
              success: { label: 'The city agrees', effects: [] },
              failure: { label: 'The city disagrees; move the route', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 2.5, perHousing: true }] } }
          ] },
        { id: 'permit-work-hours', stage: 'permit', title: 'Work-hour limits',
          text: 'The permit only allows work from 9 to 3 on weekdays, with no lane closures at rush hour.',
          options: [
            { kind: 'safe', label: 'Accept the hours', effects: [{ type: 'later', stage: 'construction', days: 1.5, perHousing: true }] },
            { kind: 'risky', label: 'Request extended hours', chance: 0.45, bonus: 'S',
              success: { label: 'Extended hours granted', effects: [] },
              failure: { label: 'Request denied', effects: [{ type: 'delay', days: 0.5 }, { type: 'later', stage: 'construction', days: 1.5, perHousing: true }, { type: 'slot', stage: 'construction', add: -1, days: 2.5 }] } }
          ] },
        { id: 'cons-crew-no-show', stage: 'construction', title: 'Crew no-show',
          text: 'The scheduled crew did not arrive for one housing.',
          options: [
            { kind: 'safe', label: 'Wait for a crew', effects: [{ type: 'delay', days: 3 }, { type: 'slot', add: -1, days: 3 }] },
            { kind: 'risky', label: 'Divert a crew from another Construction Job', requires: { otherActive: true }, chance: 0.45, bonus: 'M',
              success: { label: 'Diverted crew takes the job now', effects: [] },
              failure: { label: 'Diverted crew cannot start; both Jobs wait', effects: [{ type: 'everyHousing', days: 4 }, { type: 'other', days: 2 }] },
              fallback: { label: 'Call a backup contractor', chance: 0.45, bonus: 'M',
                success: { label: 'Backup crew takes the job now', effects: [] },
                failure: { label: 'Backup crew unavailable', effects: [{ type: 'everyHousing', days: 5 }, { type: 'slot', add: -1, days: 1 }] } } }
          ] },
        { id: 'cons-locate-miss', stage: 'construction', title: 'Locate miss',
          text: 'Crews hit an unmarked conduit at one housing.',
          options: [
            { kind: 'safe', label: 'Repair and continue', effects: [{ type: 'everyHousing', days: 3.5 }] },
            { kind: 'risky', label: 'Reroute around the strike', chance: 0.4, bonus: 'M',
              success: { label: 'Reroute works', effects: [] },
              failure: { label: 'Reroute hits another line; redraw it', effects: [{ type: 'everyHousing', days: 3.5 }, { type: 'delay', days: 3 }, { type: 'sendBack', to: 'design' }] } }
          ] },
        { id: 'cons-not-my-property', stage: 'construction', title: 'Not on my property',
          text: 'A homeowner came out to say you\'re not allowed on their property.',
          options: [
            { kind: 'safe', label: 'Have the easement team talk to them', effects: [{ type: 'delay', days: 4 }, { type: 'slot', add: -1, days: 1 }] },
            { kind: 'risky', label: 'Show them the easement and keep working', chance: 0.45, bonus: 'S',
              success: { label: 'They go back inside', effects: [] },
              failure: { label: 'They call the office; go around them', effects: [{ type: 'everyHousing', days: 5 }, { type: 'sendBack', to: 'design' }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'cons-property-manager', stage: 'construction', title: 'Property manager says no',
          text: 'The apartment complex won\'t allow the pedestal swap or the bore.',
          options: [
            { kind: 'safe', label: 'Find another way in', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 6 }] },
            { kind: 'risky', label: 'Escalate to the property owner', chance: 0.4, bonus: 'M',
              success: { label: 'The owner says yes', effects: [] },
              failure: { label: 'The owner says no too', effects: [{ type: 'delay', days: 3 }, { type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 3.5, perHousing: true }] } }
          ] },
        { id: 'cons-phantom-bore', stage: 'construction', title: 'The bore that wasn\'t',
          text: 'The bore reported finished last month was never drilled. It also never had a permit.',
          options: [
            { kind: 'safe', label: 'Get it permitted properly', effects: [{ type: 'sendBack', to: 'permit' }, { type: 'later', stage: 'construction', days: 4, perHousing: true }] },
            { kind: 'risky', label: 'Drill it under the old permit', chance: 0.4, bonus: 'L',
              success: { label: 'Nobody checks', effects: [] },
              failure: { label: 'The city stops the work', effects: [{ type: 'slot', add: -1, days: 3 }, { type: 'passings', pct: -10 }, { type: 'sendBack', to: 'permit' }, { type: 'later', stage: 'construction', days: 4, perHousing: true }] } }
          ] },
        { id: 'cons-missing-power', stage: 'construction', title: 'Missing power supply',
          text: 'The power supply on the drawings isn\'t in the field.',
          options: [
            { kind: 'safe', label: 'Permit a new one', effects: [{ type: 'sendBack', to: 'permit' }, { type: 'later', stage: 'construction', days: 5 }] },
            { kind: 'risky', label: 'Re-power from the next supply over', chance: 0.45, bonus: 'M',
              success: { label: 'The next supply has room', effects: [] },
              failure: { label: 'It doesn\'t have room', effects: [{ type: 'delay', days: 3 }, { type: 'sendBack', to: 'permit' }, { type: 'later', stage: 'construction', days: 3, perHousing: true }] } }
          ] },
        { id: 'cons-bad-cable', stage: 'construction', title: 'Bad cable',
          text: 'The new cable on one run tested bad off the reel.',
          options: [
            { kind: 'safe', label: 'Replace the run', effects: [{ type: 'delay', days: 4 }, { type: 'slot', add: -1, days: 2 }] },
            { kind: 'risky', label: 'Splice around the bad section', chance: 0.45, bonus: 'S',
              success: { label: 'The splice tests clean', effects: [] },
              failure: { label: 'The splice fails at cutover', effects: [{ type: 'everyHousing', days: 5 }, { type: 'slot', add: -1, days: 1 }] } }
          ] },
        { id: 'cons-no-entry', stage: 'construction', title: 'No entry downtown',
          text: 'Building management won\'t let crews into the equipment room.',
          options: [
            { kind: 'safe', label: 'Go through the building\'s approval process', effects: [{ type: 'delay', days: 3 }, { type: 'slot', add: -1, days: 3 }] },
            { kind: 'risky', label: 'Ask the tenant who wanted service to vouch for you', chance: 0.45, bonus: 'S',
              success: { label: 'The tenant gets you in', effects: [] },
              failure: { label: 'The tenant is on vacation', effects: [{ type: 'everyHousing', days: 4 }, { type: 'slot', add: -1, days: 2 }] } }
          ] },
        { id: 'cons-paved-over', stage: 'construction', title: 'Paved over',
          text: 'The city repaved the street and paved right over the vault you need.',
          options: [
            { kind: 'safe', label: 'Get the city to dig it out', effects: [{ type: 'everyHousing', days: 4 }] },
            { kind: 'risky', label: 'Core through the pavement yourselves', chance: 0.4, bonus: 'M',
              success: { label: 'A clean core; nobody minds', effects: [] },
              failure: { label: 'The city fines you', effects: [{ type: 'everyHousing', days: 4 }, { type: 'delay', days: 3 }, { type: 'passings', pct: -10 }] } }
          ] },
        { id: 'cons-field-mismatch', stage: 'construction', title: 'Doesn\'t match the drawings',
          text: 'What\'s in the field doesn\'t match what\'s on the drawings.',
          options: [
            { kind: 'safe', label: 'Send it back for a redesign', effects: [{ type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 6 }] },
            { kind: 'risky', label: 'Redline it in the field', chance: 0.45, bonus: 'M',
              success: { label: 'The redlines hold', effects: [] },
              failure: { label: 'The redlines miss things', effects: [{ type: 'everyHousing', days: 2.5 }, { type: 'sendBack', to: 'design' }, { type: 'later', stage: 'construction', days: 6 }] } }
          ] },
        { id: 'cons-late-locates', stage: 'construction', title: 'Late locates',
          text: 'The locate tickets weren\'t marked by the start date. Crews are standing around.',
          options: [
            { kind: 'safe', label: 'Wait for the markings', effects: [{ type: 'everyHousing', days: 3 }] },
            { kind: 'risky', label: 'Pothole and dig carefully', chance: 0.4, bonus: 'M',
              success: { label: 'Careful digging pays off', effects: [] },
              failure: { label: 'Careful wasn\'t careful enough', effects: [{ type: 'everyHousing', days: 3 }, { type: 'slot', add: -1, days: 3 }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'cons-cross-bore', stage: 'construction', title: 'Cross bore',
          text: 'The drill went straight through a sewer line nobody had mapped.',
          options: [
            { kind: 'safe', label: 'Stop and repair it properly', effects: [{ type: 'everyHousing', days: 4.5 }] },
            { kind: 'risky', label: 'Patch it and push on', chance: 0.35, bonus: 'M',
              success: { label: 'The patch holds', effects: [] },
              failure: { label: 'The homeowner files a claim', effects: [{ type: 'everyHousing', days: 4.5 }, { type: 'delay', days: 3 }, { type: 'slot', add: -1, days: 1 }, { type: 'passings', pct: -10 }] } }
          ] },
        { id: 'cons-mud-in-yard', stage: 'construction', title: 'Mud in the yard',
          text: 'Drilling fluid is bubbling up in someone\'s front yard.',
          options: [
            { kind: 'safe', label: 'Stop and clean up', effects: [{ type: 'everyHousing', days: 4 }] },
            { kind: 'risky', label: 'Keep drilling and clean up after', chance: 0.4, bonus: 'M',
              success: { label: 'The bore finishes first', effects: [] },
              failure: { label: 'The neighbors complain', effects: [{ type: 'everyHousing', days: 4 }, { type: 'delay', days: 3 }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'cons-collapsed-duct', stage: 'construction', title: 'Collapsed duct',
          text: 'The existing duct you planned to reuse has collapsed halfway along.',
          options: [
            { kind: 'safe', label: 'Dig out the collapsed section', effects: [{ type: 'everyHousing', days: 4 }] },
            { kind: 'risky', label: 'Try to push the cable through anyway', chance: 0.4, bonus: 'M',
              success: { label: 'It goes through', effects: [] },
              failure: { label: 'It jams halfway; redraw the run', effects: [{ type: 'everyHousing', days: 4 }, { type: 'delay', days: 3 }, { type: 'sendBack', to: 'design' }] } }
          ] },
        { id: 'cons-fresh-driveway', stage: 'construction', title: 'Fresh driveway',
          text: 'The homeowner paved a new driveway the day before your bore.',
          options: [
            { kind: 'safe', label: 'Bore under it', effects: [{ type: 'everyHousing', days: 3 }] },
            { kind: 'risky', label: 'Ask to cut a narrow slot', chance: 0.45, bonus: 'S',
              success: { label: 'They say yes', effects: [] },
              failure: { label: 'They say no, loudly; go around it', effects: [{ type: 'everyHousing', days: 3 }, { type: 'delay', days: 2 }, { type: 'sendBack', to: 'design' }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'cons-backordered-cable', stage: 'construction', title: 'Backordered cable',
          text: 'The cable this build calls for is backordered for weeks.',
          options: [
            { kind: 'safe', label: 'Swap in a cable that\'s in stock', effects: [{ type: 'everyHousing', days: 4 }] },
            { kind: 'risky', label: 'Wait for the order and hope it ships early', chance: 0.4, bonus: 'M',
              success: { label: 'It ships early', effects: [] },
              failure: { label: 'It ships late', effects: [{ type: 'everyHousing', days: 4 }, { type: 'delay', days: 3.5 }] } }
          ] },
        { id: 'act-window-missed', stage: 'activation', title: 'Maintenance window missed',
          text: 'The cut window closed before one housing was spliced.',
          options: [
            { kind: 'safe', label: 'Wait for the next window', effects: [{ type: 'delay', days: 1 }, { type: 'slot', stage: 'construction', add: -1, days: 1 }] },
            { kind: 'risky', label: 'Request an emergency window', chance: 0.45, bonus: 'S',
              success: { label: 'Emergency window approved', effects: [] },
              failure: { label: 'Emergency window denied', effects: [{ type: 'delay', days: 2 }, { type: 'slot', stage: 'construction', add: -1, days: 2 }] } }
          ] },
        { id: 'act-light-levels', stage: 'activation', title: 'Light levels failing',
          text: 'Optical light levels are out of spec at the node.',
          options: [
            { kind: 'safe', label: 'Re-splice every housing', effects: [{ type: 'everyHousing', days: 0.5 }, { type: 'slot', stage: 'construction', add: -1, days: 1 }] },
            { kind: 'risky', label: 'Re-test once and cut over', chance: 0.4, bonus: 'M',
              success: { label: 'Re-test passes', effects: [] },
              failure: { label: 'Re-test fails; full re-splice plus cleanup', effects: [{ type: 'everyHousing', days: 0.5 }, { type: 'slot', stage: 'construction', add: -1, days: 2 }] } }
          ] },
        { id: 'act-no-ports', stage: 'activation', title: 'No free ports',
          text: 'The hub has no free fiber ports for this Job.',
          options: [
            { kind: 'safe', label: 'Wait for a new port card', effects: [{ type: 'delay', days: 1.5 }] },
            { kind: 'risky', label: 'Borrow ports from a finished Job', chance: 0.45, bonus: 'M',
              success: { label: 'The ports are free', effects: [] },
              failure: { label: 'Both Jobs need them back', effects: [{ type: 'delay', days: 1 }, { type: 'other', days: 1 }] } }
          ] },
        { id: 'act-missing-device', stage: 'activation', title: 'Nobody can find it',
          text: 'A device on the drawings can\'t be found in the field. Three people have looked.',
          options: [
            { kind: 'safe', label: 'Walk the whole route', effects: [{ type: 'delay', days: 1 }, { type: 'slot', stage: 'construction', add: -1, days: 1 }] },
            { kind: 'risky', label: 'Activate without it', chance: 0.4, bonus: 'M',
              success: { label: 'It wasn\'t needed', effects: [] },
              failure: { label: 'It was needed', effects: [{ type: 'delay', days: 2.5 }, { type: 'slot', stage: 'construction', add: -1, days: 1 }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'act-node-down', stage: 'activation', title: 'Node won\'t come up',
          text: 'The node powers on but won\'t activate.',
          options: [
            { kind: 'safe', label: 'Swap the module', effects: [{ type: 'everyHousing', days: 1 }] },
            { kind: 'risky', label: 'Reboot it and hope', chance: 0.45, bonus: 'S',
              success: { label: 'It comes up', effects: [] },
              failure: { label: 'It doesn\'t', effects: [{ type: 'everyHousing', days: 1 }, { type: 'slot', stage: 'construction', add: -1, days: 0.75 }] } }
          ] },
        { id: 'act-core-router', stage: 'activation', title: 'Core router fault', shape: 'wide',
          text: 'The hub\'s core router threw a fault in the middle of a change.',
          options: [
            { kind: 'safe', label: 'Roll the change back', effects: [{ type: 'stop', days: 1 }] },
            { kind: 'risky', label: 'Push the change through', chance: 0.4, bonus: 'L',
              success: { label: 'The change goes through', effects: [] },
              failure: { label: 'The fault spreads', effects: [{ type: 'stop', days: 1.5 }, { type: 'every', days: 0.5, carry: 'everyHousing' }] } }
          ] },
        { id: 'act-provisioning-down', stage: 'activation', title: 'Provisioning down', shape: 'wide',
          text: 'The provisioning system is down for an upgrade that was supposed to take an hour.',
          options: [
            { kind: 'safe', label: 'Wait for it', effects: [{ type: 'slow', pct: 50, days: 1 }] },
            { kind: 'risky', label: 'Provision by hand', chance: 0.45, bonus: 'S',
              success: { label: 'Every entry checks out', effects: [] },
              failure: { label: 'Typos', effects: [{ type: 'every', days: 1 }] } }
          ] },
        { id: 'act-landscaper', stage: 'activation', title: 'Landscaper strike',
          text: 'A landscaper put a shovel through the new line the day before cutover.',
          options: [
            { kind: 'safe', label: 'Re-splice the damaged section', effects: [{ type: 'delay', days: 1.5 }, { type: 'slot', stage: 'construction', add: -1, days: 1 }] },
            { kind: 'risky', label: 'Patch it with what\'s on the truck', chance: 0.45, bonus: 'S',
              success: { label: 'The patch holds', effects: [] },
              failure: { label: 'The patch fails', effects: [{ type: 'delay', days: 2 }, { type: 'slot', stage: 'construction', add: -1, days: 2 }] } }
          ] },
        { id: 'act-no-splicers', stage: 'activation', title: 'No splicers', shape: 'wide',
          text: 'Every splicing crew in the region is booked.',
          options: [
            { kind: 'safe', label: 'Wait for an opening', effects: [{ type: 'slot', add: -1, days: 3 }, { type: 'slot', stage: 'construction', add: -1, days: 2 }] },
            { kind: 'risky', label: 'Hire a crew from another contractor', chance: 0.4, bonus: 'M',
              success: { label: 'A crew is free', effects: [] },
              failure: { label: 'Their crew is booked too', effects: [{ type: 'slot', add: -1, days: 4 }, { type: 'slot', stage: 'construction', add: -1, days: 3 }] } }
          ] },
        { id: 'act-labels-missing', stage: 'activation', title: 'Labels missing',
          text: 'The closeout inspection flagged missing labels on every housing.',
          options: [
            { kind: 'safe', label: 'Label everything', effects: [{ type: 'everyHousing', days: 0.5 }] },
            { kind: 'risky', label: 'Label only the ones they checked', chance: 0.45, bonus: 'S',
              success: { label: 'They check the same ones', effects: [] },
              failure: { label: 'They check different ones', effects: [{ type: 'everyHousing', days: 0.5 }, { type: 'slot', stage: 'construction', add: -1, days: 0.5 }] } }
          ] },
        { id: 'cal-holiday-closure', stage: 'permit', title: 'Holiday closure', kind: 'calendar', shape: 'wide', months: [12],
          text: 'The city\'s permit office is closing for the holidays.',
          options: [
            { kind: 'safe', label: 'Wait for the new year', effects: [{ type: 'stop', days: 2 }] },
            { kind: 'risky', label: 'Get everything stamped before close', chance: 0.4, bonus: 'M',
              success: { label: 'Stamped before close', effects: [] },
              failure: { label: 'They closed early', effects: [{ type: 'stop', days: 2.5 }, { type: 'every', days: 0.5, carry: 'later', stage: 'construction' }] } }
          ] },
        { id: 'cal-budget-freeze', stage: 'construction', title: 'Budget freeze', kind: 'calendar', shape: 'wide', months: [11, 12],
          text: 'Finance has frozen new spending until next year.',
          options: [
            { kind: 'safe', label: 'Hold new work', effects: [{ type: 'slot', add: -1, days: 3 }] },
            { kind: 'risky', label: 'Get an exception signed', chance: 0.4, bonus: 'M',
              success: { label: 'Exception signed', effects: [] },
              failure: { label: 'Exception denied', effects: [{ type: 'slot', add: -1, days: 3 }, { type: 'every', days: 0.75 }] } }
          ] },
        { id: 'cal-summer-vacations', stage: 'design', title: 'Summer vacations', kind: 'calendar', shape: 'wide', months: [7, 8],
          text: 'Half the design team is on vacation at the same time.',
          options: [
            { kind: 'safe', label: 'Spread the work out', effects: [{ type: 'slot', add: -1, days: 3 }] },
            { kind: 'risky', label: 'Ask the rest to cover', chance: 0.45, bonus: 'S',
              success: { label: 'They cover it', effects: [] },
              failure: { label: 'They cover it, slowly', effects: [{ type: 'slow', pct: 50, days: 'week' }] } }
          ] },
        { id: 'cal-weight-limits', stage: 'construction', title: 'Spring weight limits', kind: 'calendar', shape: 'wide', months: [3, 4],
          text: 'Spring weight limits keep heavy trucks off the back roads.',
          options: [
            { kind: 'safe', label: 'Wait for the limits to lift', effects: [{ type: 'slot', add: -1, days: 4 }] },
            { kind: 'risky', label: 'Use smaller rigs', chance: 0.45, bonus: 'M',
              success: { label: 'Smaller rigs do the job', effects: [] },
              failure: { label: 'Smaller rigs, smaller progress', effects: [{ type: 'slow', pct: 50, days: 2.5 }, { type: 'every', days: 2 }] } }
          ] },
        { id: 'wx-ice-storm', stage: 'construction', title: 'Ice storm', kind: 'weather', shape: 'wide', months: [12, 1, 2],
          text: 'An ice storm is forecast for tomorrow.',
          options: [
            { kind: 'safe', label: 'Stand the crews down', effects: [{ type: 'stop', days: 1.5 }] },
            { kind: 'risky', label: 'Work through it', chance: 0.35, bonus: 'W',
              success: { label: 'The storm misses', effects: [] },
              failure: { label: 'Ice damage', effects: [{ type: 'stop', days: 1.5 }, { type: 'every', days: 2 }] } }
          ] },
        { id: 'wx-atmospheric-river', stage: 'construction', title: 'Atmospheric river', kind: 'weather', shape: 'wide', months: [10, 11, 12, 1, 2, 3, 4],
          text: 'Days of heavy rain are on the way. Bore pits will flood.',
          options: [
            { kind: 'safe', label: 'Slow down and pump', effects: [{ type: 'slow', pct: 50, days: 3 }] },
            { kind: 'risky', label: 'Keep drilling', chance: 0.35, bonus: 'W',
              success: { label: 'The pits hold', effects: [] },
              failure: { label: 'The pits flood', effects: [{ type: 'slow', pct: 50, days: 3 }, { type: 'every', days: 2 }] } }
          ] },
        { id: 'wx-heat-wave', stage: 'activation', title: 'Heat wave', kind: 'weather', shape: 'wide', months: [6, 7, 8],
          text: 'The hub\'s cooling can\'t keep up with the heat.',
          options: [
            { kind: 'safe', label: 'Hold all cutovers', effects: [{ type: 'stop', days: 1.5 }] },
            { kind: 'risky', label: 'Keep cutting over', chance: 0.35, bonus: 'W',
              success: { label: 'The cooling holds', effects: [] },
              failure: { label: 'The equipment overheats', effects: [{ type: 'stop', days: 2 }, { type: 'every', days: 1, carry: 'everyHousing' }] } }
          ] },
        { id: 'wx-wildfire-smoke', stage: 'construction', title: 'Wildfire smoke', kind: 'weather', shape: 'wide', months: [7, 8, 9],
          text: 'Smoke has made outdoor work unsafe.',
          options: [
            { kind: 'safe', label: 'Send crews home', effects: [{ type: 'stop', days: 1.5 }] },
            { kind: 'risky', label: 'Move crews to indoor work', chance: 0.4, bonus: 'W',
              success: { label: 'Enough indoor work', effects: [] },
              failure: { label: 'The indoor work runs out', effects: [{ type: 'stop', days: 2.5 }, { type: 'every', days: 0.5 }] } }
          ] },
        { id: 'wx-windstorm', stage: 'construction', title: 'Windstorm', kind: 'weather', shape: 'wide', months: [10, 11, 12, 1, 2, 3],
          text: 'High winds took lines down across the region. The utilities want every crew for storm repair.',
          options: [
            { kind: 'safe', label: 'Lend them your crews', effects: [{ type: 'slow', pct: 50, days: 3 }] },
            { kind: 'risky', label: 'Keep your contractors on your Jobs', chance: 0.35, bonus: 'W',
              success: { label: 'Nobody minds', effects: [] },
              failure: { label: 'The pole owners hold your permits for a week', effects: [{ type: 'slot', add: -1, days: 5 }, { type: 'stop', days: 1 }, { type: 'every', days: 1 }] } }
          ] },
        { id: 'wx-snow-day', stage: 'ce', title: 'Snow day', kind: 'weather', shape: 'wide', months: [1, 2],
          text: 'Snow has closed the roads. Everyone\'s working from home and the VPN can\'t keep up.',
          options: [
            { kind: 'safe', label: 'Work offline where you can', effects: [{ type: 'slow', pct: 50, days: 2 }] },
            { kind: 'risky', label: 'Push everyone onto the VPN', chance: 0.4, bonus: 'W',
              success: { label: 'The VPN holds', effects: [] },
              failure: { label: 'The VPN goes down', effects: [{ type: 'stop', days: 1.5 }] } }
          ] },
        { id: 'fun-badger', stage: 'construction', title: 'Badger', kind: 'fun',
          text: 'A badger has dug up the freshly placed line. It looks pleased with itself.',
          options: [
            { kind: 'safe', label: 'Call wildlife services', effects: [{ type: 'delay', days: 2 }] },
            { kind: 'risky', label: 'Negotiate with the badger', chance: 0.4, bonus: 'M',
              success: { label: 'It accepts a granola bar and leaves', effects: [] },
              failure: { label: 'It brought friends', effects: [{ type: 'everyHousing', days: 2.5 }] } }
          ] },
        { id: 'fun-overflow', stage: 'design', title: 'Overflow', kind: 'fun', shape: 'wide',
          text: 'A toilet on the design floor has overflowed. The carpet is involved.',
          options: [
            { kind: 'safe', label: 'Work from the break room', effects: [{ type: 'slow', pct: 50, days: 1 }] },
            { kind: 'risky', label: 'Hand someone a plunger', chance: 0.45, bonus: 'S',
              success: { label: 'Hero of the floor', effects: [] },
              failure: { label: 'It was not a plunger problem', effects: [{ type: 'stop', days: 1.5 }] } }
          ] },
        { id: 'fun-november-wave', stage: 'ce', title: 'The November wave', kind: 'fun', shape: 'wide', months: [11],
          text: 'Four engineers start parental leave the same week. Someone counts back nine months and goes very quiet.',
          options: [
            { kind: 'safe', label: 'Spread their Jobs around', effects: [{ type: 'slot', add: -1, days: 4 }] },
            { kind: 'risky', label: 'Bring in a contractor', chance: 0.4, bonus: 'M',
              success: { label: 'The contractor starts Monday', effects: [] },
              failure: { label: 'The contractor\'s baby arrives early', effects: [{ type: 'slot', add: -1, days: 5 }] } }
          ] },
        { id: 'fun-goose', stage: 'construction', title: 'Goose', kind: 'fun', months: [3, 4, 5],
          text: 'A goose has nested on top of the pedestal you need to swap.',
          options: [
            { kind: 'safe', label: 'Wait for the goslings', effects: [{ type: 'delay', days: 2.5 }] },
            { kind: 'risky', label: 'Approach the goose', chance: 0.35, bonus: 'M',
              success: { label: 'The goose allows it', effects: [] },
              failure: { label: 'The goose won', effects: [{ type: 'everyHousing', days: 2.5 }, { type: 'slot', add: -1, days: 1 }] } }
          ] },
        { id: 'fun-fish-friday', stage: 'design', title: 'Fish Friday', kind: 'fun', shape: 'wide',
          text: 'Someone microwaved fish. The design floor has emptied.',
          options: [
            { kind: 'safe', label: 'Wait for it to air out', effects: [{ type: 'slow', pct: 40, days: 1 }] },
            { kind: 'risky', label: 'Open every window', chance: 0.45, bonus: 'S',
              success: { label: 'Fresh air', effects: [] },
              failure: { label: 'It\'s in the carpet now', effects: [{ type: 'slow', pct: 60, days: 2 }] } }
          ] },
        { id: 'fun-coffee-machine', stage: 'ce', title: 'Coffee machine', kind: 'fun', shape: 'wide',
          text: 'The coffee machine is broken. Morale is a concept now.',
          options: [
            { kind: 'safe', label: 'Suffer', effects: [{ type: 'slow', pct: 40, days: 1 }] },
            { kind: 'risky', label: 'Buy a new one on the company card', chance: 0.45, bonus: 'S',
              success: { label: 'Morale restored', effects: [] },
              failure: { label: 'Finance noticed', effects: [{ type: 'stop', days: 1 }] } }
          ] },
        { id: 'fun-reply-all', stage: 'permit', title: 'Reply-all', kind: 'fun', shape: 'wide',
          text: 'Someone replied all to the whole company. Then 300 people replied all asking to be removed.',
          options: [
            { kind: 'safe', label: 'Mute it and wait', effects: [{ type: 'slow', pct: 50, days: 1 }] },
            { kind: 'risky', label: 'Reply all asking everyone to stop', chance: 0.45, bonus: 'S',
              success: { label: 'It worked, somehow', effects: [] },
              failure: { label: 'You are now part of it', effects: [{ type: 'stop', days: 1 }] } }
          ] },
        { id: 'fun-squirrels', stage: 'activation', title: 'Squirrels', kind: 'fun',
          text: 'Squirrels chewed through the new cable overnight. They left the old one alone.',
          options: [
            { kind: 'safe', label: 'Replace it', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Patch it and add a squirrel guard', chance: 0.45, bonus: 'S',
              success: { label: 'The guard works', effects: [] },
              failure: { label: 'They\'re back', effects: [{ type: 'delay', days: 2 }] } }
          ] },
        { id: 'fun-drone-tree', stage: 'permit', title: 'Drone in a tree', kind: 'fun',
          text: 'The drone on this Job\'s pole walkout is stuck in a tree.',
          options: [
            { kind: 'safe', label: 'Wait for a ladder', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Throw a shoe at it', chance: 0.4, bonus: 'S',
              success: { label: 'Direct hit', effects: [] },
              failure: { label: 'The shoe is also in the tree', effects: [{ type: 'delay', days: 1.5 }] } }
          ] },
        { id: 'fun-retirement-party', stage: 'permit', title: 'Retirement party', kind: 'fun', shape: 'wide',
          text: 'The permit reviewer\'s retirement party is today. The whole office is there.',
          options: [
            { kind: 'safe', label: 'Wait until tomorrow', effects: [{ type: 'stop', days: 1 }] },
            { kind: 'risky', label: 'Bring a card and your permit', chance: 0.45, bonus: 'M',
              success: { label: 'Signed between slices', effects: [] },
              failure: { label: 'Read the room', effects: [{ type: 'stop', days: 1 }, { type: 'every', days: 0.75 }] } }
          ] },
        { id: 'fun-knocking-vault', stage: 'construction', title: 'The knocking vault', kind: 'fun', months: [10],
          text: 'Crews refuse to open the vault behind the old cemetery. They say they heard knocking.',
          options: [
            { kind: 'safe', label: 'Wait for a daylight crew', effects: [{ type: 'delay', days: 2 }] },
            { kind: 'risky', label: 'Open it anyway', chance: 0.4, bonus: 'M',
              success: { label: 'Just a raccoon', effects: [] },
              failure: { label: 'Definitely not just a raccoon', effects: [{ type: 'everyHousing', days: 2 }, { type: 'slot', add: -1, days: 1 }] } }
          ] },
        { id: 'fun-rack-spider', stage: 'activation', title: 'Rack spider', kind: 'fun',
          text: 'A very large spider lives in the hub rack now.',
          options: [
            { kind: 'safe', label: 'Wait for someone brave', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Relocate it with a cup', chance: 0.45, bonus: 'S',
              success: { label: 'Relocated', effects: [] },
              failure: { label: 'There were two', effects: [{ type: 'delay', days: 2 }] } }
          ] },
        { id: 'fun-parade', stage: 'construction', title: 'Parade', kind: 'fun', months: [6, 7],
          text: 'A parade is on your work route today. Your crew is technically in it.',
          options: [
            { kind: 'safe', label: 'Pack up until it passes', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Wave and keep working', chance: 0.45, bonus: 'M',
              success: { label: 'Great photos for the newsletter', effects: [] },
              failure: { label: 'Very bad photos', effects: [{ type: 'everyHousing', days: 1.5 }, { type: 'passings', pct: -5 }] } }
          ] },
        { id: 'fun-wrong-scale', stage: 'design', title: 'Wrong scale', kind: 'fun',
          text: 'The plotter printed every sheet at the wrong scale. All 400 of them.',
          options: [
            { kind: 'safe', label: 'Reprint everything', effects: [{ type: 'delay', days: 1.5 }] },
            { kind: 'risky', label: 'Tell everyone to squint', chance: 0.4, bonus: 'S',
              success: { label: 'Everyone squints', effects: [] },
              failure: { label: 'Construction squints too', effects: [{ type: 'later', stage: 'construction', days: 1, perHousing: true }] } }
          ] },
        { id: 'fun-wasps', stage: 'activation', title: 'Wasps', kind: 'fun', months: [5, 6, 7, 8, 9],
          text: 'Wasps have moved into the housing.',
          options: [
            { kind: 'safe', label: 'Call pest control', effects: [{ type: 'delay', days: 1.5 }] },
            { kind: 'risky', label: 'Work fast and quietly', chance: 0.4, bonus: 'M',
              success: { label: 'In and out', effects: [] },
              failure: { label: 'The wasps noticed', effects: [{ type: 'delay', days: 2 }, { type: 'slot', add: -1, days: 1 }] } }
          ] },
        { id: 'fun-printer-jam', stage: 'permit', title: 'Printer jam', kind: 'fun',
          text: 'The printer has jammed with the permit application inside it.',
          options: [
            { kind: 'safe', label: 'Wait for the repair tech', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Hit it', chance: 0.45, bonus: 'S',
              success: { label: 'It respects you now', effects: [] },
              failure: { label: 'It printed 600 blank pages', effects: [{ type: 'delay', days: 1.5 }] } }
          ] },
        { id: 'fun-clocks-changed', stage: 'design', title: 'Clocks changed', kind: 'fun', shape: 'wide', months: [3, 11],
          text: 'The clocks changed here but not where the design team is. Every meeting is an hour off.',
          options: [
            { kind: 'safe', label: 'Reschedule everything', effects: [{ type: 'slow', pct: 40, days: 1 }] },
            { kind: 'risky', label: 'Just show up and see', chance: 0.45, bonus: 'S',
              success: { label: 'Everyone shows up', effects: [] },
              failure: { label: 'Nobody showed up, twice', effects: [{ type: 'stop', days: 1.5 }] } }
          ] },
        { id: 'fun-keys-in-truck', stage: 'construction', title: 'Keys in the truck', kind: 'fun',
          text: 'The crew locked the keys in the bucket truck. With the truck running.',
          options: [
            { kind: 'safe', label: 'Call a locksmith', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Coat hanger', chance: 0.45, bonus: 'S',
              success: { label: 'Like a pro', effects: [] },
              failure: { label: 'The coat hanger is in the truck too', effects: [{ type: 'everyHousing', days: 1.5 }] } }
          ] },
        { id: 'fun-fire-drill', stage: 'ce', title: 'Fire drill', kind: 'fun', shape: 'wide',
          text: 'Surprise fire drill. Then a second one, because nobody left during the first.',
          options: [
            { kind: 'safe', label: 'Go outside like an adult', effects: [{ type: 'stop', days: 0.5 }] },
            { kind: 'risky', label: 'Stay at your desk', chance: 0.45, bonus: 'S',
              success: { label: 'Nobody checks', effects: [] },
              failure: { label: 'The fire marshal took names', effects: [{ type: 'stop', days: 1.5 }] } }
          ] },
        { id: 'fun-lost-translation', stage: 'design', title: 'Lost in translation', kind: 'fun',
          text: 'The design team translated “pedestal” as “statue base”. The drawings are very fancy now.',
          options: [
            { kind: 'safe', label: 'Send corrections', effects: [{ type: 'delay', days: 1.5 }] },
            { kind: 'risky', label: 'Let Construction figure it out', chance: 0.45, bonus: 'S',
              success: { label: 'Construction figures it out', effects: [] },
              failure: { label: 'Construction builds a statue base', effects: [{ type: 'later', stage: 'construction', days: 1, perHousing: true }] } }
          ] },
        { id: 'fun-pottery', stage: 'construction', title: 'Very old pottery', kind: 'fun',
          text: 'Crews dug up what looks like very old pottery.',
          options: [
            { kind: 'safe', label: 'Stop and call an archaeologist', effects: [{ type: 'delay', days: 2.5 }] },
            { kind: 'risky', label: 'It\'s probably just a flowerpot', chance: 0.35, bonus: 'L',
              success: { label: 'It was a flowerpot', effects: [] },
              failure: { label: 'It was not a flowerpot', effects: [{ type: 'everyHousing', days: 2.5 }, { type: 'passings', pct: -10 }] } }
          ] },
        { id: 'fun-woodpecker', stage: 'construction', title: 'Woodpecker', kind: 'fun',
          text: 'A woodpecker is working on the new pole. Diligently.',
          options: [
            { kind: 'safe', label: 'Wait it out', effects: [{ type: 'delay', days: 1.5 }] },
            { kind: 'risky', label: 'Hang a plastic owl', chance: 0.4, bonus: 'S',
              success: { label: 'The owl works', effects: [] },
              failure: { label: 'The woodpecker likes the owl', effects: [{ type: 'everyHousing', days: 2 }] } }
          ] },
        { id: 'fun-beavers', stage: 'construction', title: 'Beavers', kind: 'fun',
          text: 'Beavers chewed through a conduit buried three feet down. Nobody knows how.',
          options: [
            { kind: 'safe', label: 'Replace the section', effects: [{ type: 'everyHousing', days: 2 }] },
            { kind: 'risky', label: 'Relocate the beavers', chance: 0.35, bonus: 'M',
              success: { label: 'The beavers move on', effects: [] },
              failure: { label: 'The beavers relocated you', effects: [{ type: 'everyHousing', days: 2 }, { type: 'delay', days: 2 }] } }
          ] },
        { id: 'fun-back-scratcher', stage: 'activation', title: 'Back scratcher', kind: 'fun',
          text: 'A herd of cows is using the new pedestal as a back scratcher.',
          options: [
            { kind: 'safe', label: 'Put up a fence', effects: [{ type: 'delay', days: 1 }] },
            { kind: 'risky', label: 'Ask the farmer to move them', chance: 0.45, bonus: 'S',
              success: { label: 'The farmer was delighted to help', effects: [] },
              failure: { label: 'The cows were delighted to stay', effects: [{ type: 'delay', days: 1.5 }] } }
          ] },
        { id: 'fun-team-building', stage: 'ce', title: 'Team-building day', kind: 'fun', shape: 'wide',
          text: 'Today is the mandatory team-building day. There will be trust falls.',
          options: [
            { kind: 'safe', label: 'Go and fall', effects: [{ type: 'stop', days: 1 }] },
            { kind: 'risky', label: 'Claim a site visit', chance: 0.45, bonus: 'S',
              success: { label: 'Nobody checks', effects: [] },
              failure: { label: 'Your manager saw your car in the lot', effects: [{ type: 'stop', days: 1.5 }] } }
          ] }
      ]
    },

    // Reroll tokens: start with none (earned at month close), bank at most three, one reroll per regular draft.
    rerolls: { startTokens: 0, maxTokens: 3, upgradeCost: 2 },

    // The ten end rewards of the tech tree (Build 16; design/tree-v2.md section 3, all Balance). "lv" is the end's level;
    // per-level steps start at level 2 unless said otherwise.
    //   draftCards: cards in every draft at Capacity Lead level 1, 2 (opening drafts add the same number); tierUpPer: from
    //     level 3, the chance (%) per level after 2 that a dealt stage card rises one tier (never past S).
    //   bank, bankPer: Long-Range Plan's token bank limit at level 1, and +bankPer per further level; quarterTokens: its
    //     free tokens at each quarter close.
    //   monthRerolls: Design Lead's free rerolls at each month-close draft; quarterRerollsPer: + this many per further level
    //     at a quarter-close draft (a quarter close is also a month close). Unused free rerolls are lost when the draft ends.
    //   standards, standardsPer: Design Standards' boost (%) to Design perk values at level 1, and per further level.
    //   permitTiers: tiers an upgrade raises a perk with Permit Lead; permitFreePer: % per further level that it spends no token.
    //   cityHall, cityHallPer: Friends at City Hall's extra token when a month close beats its goal by this % or more; the
    //     threshold drops cityHallPer points per further level.
    //   reserves: Construction Manager's reserves a month at level 1, 2 (then the last); reserveTierPer: from level 3, the
    //     chance (%) per level after 2 that a reserved card rises a tier.
    //   ribbonWeeks: how long week cards last with Ribbon Cutting; ribbonPer: week card value boost (%) per further level.
    //   sOddsMult, sOddsPer: Activation Lead's S weight multiplier at level 1, + points per further level (taken from C, so the
    //     weights still add up to 100).
    //   championPer: Fiscal Close Champion's Fiscal Close payout boost (%) per further level.
    ends: { draftCards: [4, 5], tierUpPer: 10, bank: 5, bankPer: 1, quarterTokens: 1, monthRerolls: 1, quarterRerollsPer: 1,
      standards: 10, standardsPer: 5, permitTiers: 2, permitFreePer: 15, cityHall: 10, cityHallPer: 2, reserves: [1, 2], reserveTierPer: 20,
      ribbonWeeks: 2, ribbonPer: 10, sOddsMult: 2, sOddsPer: 1, championPer: 10 },

    cardFamilies: cardFamilies
  };

  // Presentation timing (release 13.1), not a game rule: non-enumerable, so it never enters a run's copy of the rules (newRun
  // copies the config as JSON), its saves or the whole-state test. The UI reads it from IdlePM.config.ui. (Build 14.0: the
  // issue result no longer closes by itself, so its hold time is gone; it waits for Continue.)
  // The card definitions (the same list as cardFamilies; non-enumerable, so a run does not save it twice). E.cardDef reads a
  // pre-Build 17 (16.3-shape) family through the definition of the same id here.
  Object.defineProperty(rules, 'cardDefs', { enumerable: false, value: CARD_DEFS });
  Object.defineProperty(rules, 'ui', { enumerable: false, value: Object.freeze({
    stampMs: 250,       // the stamp's slam (scale 1.4 to 1 with a small rotate settle)
    stampFadeMs: 150    // with reduced motion: a plain fade-in instead of the slam
  }) });
  return rules;
});
