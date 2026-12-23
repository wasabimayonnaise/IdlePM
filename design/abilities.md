# Build 14.0: abilities and auto-clickers

From the design chat, Dec 6, 2026. Source of truth for the effects: `design/economy.md` (the milestone tables). Mockups (Round 7, markup references only; they need a `support.js` that isn't included, so read them, don't run them):

| Board | Shows |
|---|---|
| `ArtBoards/R7-Picker.dc.html` | Desktop ability picker at a quarter close |
| `ArtBoards/R7-Picker-Phone.dc.html` | Phone picker (slots, milestone tabs, cards) |
| `ArtBoards/R7-Dock-States.dc.html` | The seven dock-button states, and the desktop dock |
| `ArtBoards/R7-Phone-Dock.dc.html` | Phone: the ability row above the dock, one ability firing |
| `ArtBoards/R7-Fire.dc.html` | Desktop: what happens when an ability fires; Forecast's flag |
| `ArtBoards/R7-Issue-Ability.dc.html` | Issue popup with an ability as a third card |
| `design/boards/R7-Result-Ability.dc.html` | Issue result with Second Look offered (already in the repo) |

Where a board and this spec disagree, this spec wins. The boards predate 13.1: use 13.1's real components (stamps, outcome box, mini cards, milestone colours, hatching) rather than copying the boards' markup.

**Not in 14.0:** the 10 draft, token and perk ends (Capacity Lead, Long-Range Plan, Design Lead, Design Standards, Permit Lead, Friends at City Hall, Construction Manager, Ribbon Cutting, Activation Lead, Fiscal Close Champion). They stay "Coming in the next update" until the end-rewards build (after Build 15.0; Round 9 mockups first).

This is a new build: bump `SV.BUILD`, add a save migration from Build 13, release 14.0, `?v=14.0`.

---

## 1. Owning and equipping

- Each of the 15 abilities is **owned** once its triangle is bought (see the table in section 4). Each of the 5 auto-clickers is **active** once its triangle is bought.
- **Three slots.** The player chooses which owned abilities fill them.
- **Where:** the Abilities button in the tech tree footer opens the picker. The tree header's "Abilities x / 3" counts equipped abilities.
- **When:** slots change only at a quarter close (the same moments the tree can buy). Between closes the picker opens **view-only**: the primary button is disabled and reads "Change at Q<n> close (week <w>)", the same pattern as the tree.
- **Buying an ability's triangle** puts the ability into the first empty slot automatically. If all three are full it stays unequipped (the picker shows it as owned).
- **Equipping:** tap a card, then confirm ("Equip Forecast · slot 3"). Tapping a filled slot empties it. Equipping into a full set needs a slot emptied first.
- **Empty slots** show in the dock only once the player owns at least one ability. Before that the dock shows no ability buttons at all.
- **Years:** equipped abilities carry over between years with the tree. A missed year ends the Project as now; a New run starts with nothing.

## 2. Cooldowns

- Measured in **game time**, in weeks (5 workdays = 1 week; use whatever the game's week length is).
- A cooldown **starts when the ability fires**. Exception: Pre-Submittal Meeting (armed) starts its cooldown when it is used up.
- Cooldowns **keep counting through quarter closes and into the next year**. Popups that pause the board pause them, like everything else.
- An ability **equipped fresh starts ready**, even if it was cooling when it was unequipped.
- Display: whole weeks rounded up ("3w"); under one week show "<1w".

## 3. The dock

- **Desktop:** an ability group of three buttons at the left of the existing dock panel, before Pause, separated by a thin divider (`R7-Dock-States`, "In the desktop dock").
- **Phone:** a row of three equal buttons directly above the dock row (`R7-Phone-Dock`). No tray.
- **Keys 1, 2, 3** fire the slots. Check they don't clash with existing shortcuts; if they do, report it and don't change the existing ones. Ignore key repeat.
- Firing **works while paused**. Effects that last count game time, so they don't tick down until the board runs.
- **Hover (desktop) / long-press (phone):** the ability's effect in one line, plus why it can't fire right now if it can't.
- **Button states** (the milestone colour is the ability's milestone colour token from 13.1):

| State | Look | When |
|---|---|---|
| Ready | milestone-colour ring and glow, filled indicator dot | can fire now |
| Just fired | white ring and white glow for about 0.5 s | right after firing |
| Running | milestone-colour ring, a bar along the bottom that drains | an effect with a duration or a count is active |
| Armed | milestone-colour ring, pulsing dot | Pre-Submittal Meeting waiting for its issue |
| Waiting | dim fill, milestone-colour inset outline, hollow dot, short reason ("ON A LOSS", "NEEDS A CE ISSUE", "NO JOB IN DESIGN") | ready, but it can't be used from the dock right now |
| Cooling | dim fill with the 13.1 section hatch, a pie filling in the milestone colour, weeks left | cooling down |
| Empty | dashed outline, "Empty slot" | no ability in that slot |

- Under reduced motion: no pulse and no flash; states change instantly.

## 4. The 15 abilities

Kinds: **Instant** (fire from the dock), **Armed** (fire from the dock, waits for an event), **Issue** (used from the issue popup), **After a loss** (used from the issue result). Kind tags in the picker are the plain grey chips from the mockups.

**(Balance) First pass, 14.0 follow-up:** the cooldowns and effects below are the reworked ones (the original 14.0 numbers are in brackets). A first pass only: they are to be tuned again with the tree's prices and Year 2 (HANDOFF, Balance).

| Ability | Milestone | Triangle | Cooldown | Kind | Effect |
|---|---|---|---|---|---|
| Forecast | CE | Utilization Dashboard | 2w (was 4w) | Instant | Shows which milestone(s) next week's issue(s) will hit, if any |
| Escalate | CE | War Room | 6w (was 8w) | Issue | The open CE issue's Risky choice wins without a roll, bonus included (Issues v2; not offered on a covered issue) |
| Node Split | CE | Node Split Program | 5w (was 6w) | Instant | The next 5 Jobs to finish CE get +25% passings (was 3, +15%) |
| Reroute | Design | Right-of-Way Desk | 4w (was 6w) | Issue | The open Design issue's Safe cost is cut by 75% (was halved) |
| Second Look | Design | Peer Review | 4w (was 6w) | After a loss | A failed Design Risky roll is rolled again at +15% odds (15 percentage points, up to 95%; was the same odds) |
| Redesign | Design | Value Engineering | 5w (was 6w) | Instant | The 2 Jobs in Design with the most passings get +30% passings (was 1 Job, +20%) |
| Pre-Submittal Meeting | Permitting | Plan Checker Liaison | 5w (was 6w) | Armed | The next 2 Permitting issues planned are called off (was 1) |
| Fast Resubmit | Permitting | Revision Desk | 5w (was 8w) | After a loss | A Job sent back by a lost roll stays put, progress kept |
| Blanket Permit | Permitting | Master Agreement | 5w (was 6w) | Instant | The 4 Jobs at the front of the Permitting queue start 75% done (was 3, 50%) |
| Spare Crew | Construction | Spare Crew | 4w (was 6w) | Instant | +3 Construction slots for the rest of the week (was +2) |
| Emergency Locate | Construction | Utility Coordinator | 6w (was 8w) | Issue | The open Construction issue costs nothing |
| Night Shift | Construction | Night Shift | 5w (was 6w) | Instant | Construction works at double speed for 3 workdays (was 2) |
| Re-Splice | Activation | Light Meter | 5w (was 6w) | Instant | Removes all issue-added work from every Activation Job (was one Job) |
| Rollback | Activation | NOC Liaison | 5w (was 8w) | After a loss | Undoes the added work from a failed Activation Risky roll; slowdowns, stops and slot losses stay |
| Launch Party | Activation | Launch Party | 5w (was 6w) | Instant | Jobs clearing in the next 3 workdays deliver +25% raw passings (was 2 workdays, +10%) |

### Details and targets

- **Forecast:** to show next week's issues truthfully, the game must decide each week's issue plan (which milestones get an issue, and when) one week ahead, always, whether or not Forecast is owned. Forecast only reveals it. Keep runs deterministic from the seed (a new build may change what a given seed produces; that's fine). The flag: an orange "FORECAST · ISSUE HERE NEXT WEEK" tag on each affected column header (phone: an orange "!" on the stage badge and "next wk" under it), or "No issue forecast" by the week title. It stays until next week ends.
- **Node Split:** a count, not a duration. The running bar shows Jobs left (5, 4, … 1).
- **Redesign:** the 2 Jobs with the most passings; ties go to the oldest Job. With no Job in Design: Waiting, "NO JOB IN DESIGN".
- **Pre-Submittal Meeting:** the next 2 Permitting issues don't happen. Log each ("Pre-Submittal Meeting: the Permitting issue on Job-… was avoided (1 more to skip)", then "… was avoided"). Its cooldown starts when the second is used up. While armed the dock button shows the skips left ("ARMED · 2 LEFT", then "ARMED · 1 LEFT").
- **Blanket Permit:** marks up to 4 queued Jobs; each starts Permitting 75% done when it reaches a slot. With an empty queue: Waiting, "QUEUE IS EMPTY".
- **Spare Crew:** +3 slots, running until the end of the current week.
- **Night Shift, Launch Party:** running for 3 workdays of game time.
- **Second Look:** the new roll uses the option's odds plus 15 percentage points, capped at 95% (never lower than the option's own odds).
- **Re-Splice:** every Activation Job with issue-added work remaining (section 5) loses all of it. With none: Waiting, "NO ISSUE WORK".

### Issue abilities (third card)

- When an issue opens in a milestone, and an equipped Issue ability for that milestone is **ready**, the popup shows a third card beside Safe and Risky (`R7-Issue-Ability`): a "<MILESTONE> ABILITY" tag in the milestone colour, the ability name, a 100% bar, the outcome, and "Starts its N-week cooldown".
  - Escalate: "Risky wins without a roll, bonus included" and the Risky win outcome. Issues v2: Escalate, Reroute and Emergency Locate are not offered on a covered issue (spec 5.3).
  - Reroute: the Safe outcome at a quarter of its cost.
  - Emergency Locate: "This issue costs nothing".
- If that ability is **cooling**, the third card shows greyed with the 13.1 hatch and "Ready in Nw", and can't be picked.
- Choosing it resolves the issue that way. The result stamp is the **ability's name** in its milestone colour (inked, same size as APPROVED), and the outcome box shows what happened.
- If more than two cards don't fit on phone, stack the cards vertically; say what you did.

### After-a-loss abilities (on the result)

- When a result is a loss that an equipped, **ready** After-a-loss ability covers, the result popup **holds open** (13.1's hold hook) and shows the offer strip under the cards (`R7-Result-Ability`): "<MILESTONE> ABILITY · SLOT n", the ability name, one line on what it does, and "Starts its N-week cooldown".
  - Second Look: a Design Risky loss. Footer: "Accept result" and primary "Second Look · roll again". Rolling again uses the odds plus 15 percentage points (up to 95%; "at +15% odds"); the stamp lifts, the card rolls again, and the new stamp lands. The new result stands (no second offer).
  - Rollback: an Activation Risky loss. Primary "Rollback · undo the added work". The stamp changes to ROLLBACK in the Activation colour and the added work is removed.
  - Fast Resubmit: a lost Risky roll that sends a Job back (18.0: from Permitting or Construction, to Design or Permitting). Primary "Fast Resubmit · skip the trip". The Job stays where it is with its progress kept.
- "Accept result" (or closing) keeps the ability ready for the next time.
- When no such ability is ready, the result shows with Continue (14.0 follow-up: it no longer closes by itself; see section 14).

## 5. Issue-added work (new tracking)

Re-Splice and Rollback need to know how much of a Job's work came from issues.

- Track, per Job and per milestone, the issue-added work still remaining. Raise it when an issue adds work. The issue-added part counts as the **last** part of the work: the amount still remaining is `min(issueAdded, workRemaining)`.
- Rollback removes the work its roll added. Re-Splice removes all remaining issue-added work in Activation for its Job.
- **Progress bars** show that remaining issue-added part as an orange hatched segment at the end of the bar (`#FF8A5C`, 2px lines every 6px at 135°, as in the 13.1 spec). This is the piece 13.1 skipped.
- Migration: existing Jobs start with zero issue-added work.

## 6. Feedback when an ability fires

As in `R7-Fire` and `R7-Phone-Dock`, using the milestone colour:

1. **Stamp** with the ability name (and a short subline such as "×2 SPEED · 2 WORKDAYS") lands on that milestone's column, inked, rotated about −7°. It fades after about 1.5 s. Phone: on the stage panel if that stage is showing; otherwise over the stage badge row.
2. **Targets** (the Jobs it affects) get an outline in the milestone colour while the effect lasts.
3. **Column chip:** effects that last add a chip to the column header with the time or count left (desktop), or a small label under the stage badge (phone).
4. **Log:** one line ("Wk 14 Tue 09:00 · Night Shift: Construction works at double speed for 2 workdays.").
5. **Button:** flashes white, then Running or Cooling.

Reduced motion: no slam or flash; the stamp fades in flat. Screen readers: announce "Night Shift fired: …" once, politely.

Forecast is the exception: no stamp; it places its flags (section 4).

## 7. The picker

Desktop (`R7-Picker`), inside the tree popup's 880 frame:

- Header: "Quarter close · Q<n> · Year <y>", title "Abilities", "Bought x / 15", "Equipped x / 3".
- Three slots across the top. Filled: slot number, name with its state beside it (a filled dot when ready, as on the dock; the pie and weeks when cooling), milestone code and state words, outlined in the milestone colour, and its own **Unequip** button on the right. Empty: dashed. (14.0 follow-up: the slot itself no longer empties when activated.)
- With all three full, selecting an unequipped ability turns each slot's button into **Swap in**; the primary reads "Pick a slot to swap into" until one is pressed, which swaps in one step.
- "All abilities" with the four grey kind chips as a legend, then a 5 × 3 grid: one column per milestone (code in its colour, 3px underline), three cards each.
  - Owned: name, kind chip, cooldown ("every 6w"), the one-line effect.
  - Equipped: outlined in the milestone colour, slot number badge.
  - Selected: milestone ring plus a white outer ring, raised slightly.
  - Not owned: the 13.1 lock hatch, greyed, the triangle's name and line ("War Room · Forecasting").
- Footer: "Back to tree" left; primary "Equip <name> · slot <n>" right (disabled between closes, as in section 1; the Unequip buttons show, disabled).

Phone (`R7-Picker-Phone`): slots stacked (each with Unequip); milestone badges as tabs with "x/3 bought", each ring and code in its milestone's colour (the open tab filled, as the board's stage tabs); the chosen milestone's three cards as full-width rows; footer "Back" plus the primary.

Keyboard: all of it reachable with Tab, Enter and Space; Unequip, Swap in and the cards are real buttons.

## 8. Auto-clickers

| Auto-clicker | Milestone | Triangle |
|---|---|---|
| Desk Autopilot | CE | line D's circle (Build 15; until then line 1's second triangle) |
| Batch Plot | Design | same |
| Status Bot | Permitting | same |
| Check-In Radio | Construction | same |
| Auto-Provisioning | Activation | same |

**Build 15.0** moved the auto-clickers to their own line D (`design/tree-v2.md`, `design/economy.md` section 2, "Line D"): the circle clicks **0.25 times a second per level**; the square makes each click worth +15% a level; the triangle adds the second-oldest Job; the hexagon adds 0.15 clicks a second a level; the end clicks every active Job (+20% a further level). The Build 14 rules below hold otherwise.

- Always on once bought. Each clicks the **oldest active Job** in its milestone (Build 14: about **once a second at slow speed**), in game time (so it scales with game speed and stops while paused). A click is worth exactly what a player click on that Job is worth, with every click bonus applied.
- No hover needed; works the same on phone and desktop.
- It stacks with the Crew Check-In perk (both run). Since 15.1 Crew Check-In is an auto-clicker too (no hover): in the same milestone the two rates add up under one stopwatch (`design/economy.md`, "Line D").
- A small ticking icon in the milestone's column header (desktop) or under its stage badge (phone) pulses with each click. No pulse under reduced motion.
- Its tree text changes from "Ability: coming in the next update." to its real effect.

## 9. Tree text

- The ability triangles' "Ability: coming in the next update." becomes "Ability: <name> (every Nw): <effect>".
- The 10 ends stayed "Coming in the next update" until the end-rewards build (Build 16, release 16.0).

## 10. Migration from Build 13

- Empty slots, no cooldowns running, no running effects, zero issue-added work on every Job.
- Abilities whose triangles are already bought are owned. Fill empty slots with them in the order their triangles were bought (or unlock order, if purchase order isn't stored).
- Auto-clickers whose triangles are already bought start working.

## 11. Words

Player-facing text follows the existing rules in `design/` (no plant-map words). Ability and auto-clicker names are as in the tables above.

## 12. Tests

- Unit: each ability's effect and target choice, cooldown counting (including through a quarter close and a year change), fresh equip is ready, armed timing, issue-added work tracking and removal, auto-clicker rate at different speeds and while paused, deterministic issue planning (Forecast matches what then happens), migration from a Build 13 save.
- Browser flows (Brave and Firefox, desktop and phone): equip at a quarter close; view-only between closes; each dock state; firing an Instant from a button and from a key; the issue third card (ready and cooling); Second Look holding the result and rolling again; Accept keeps it ready; auto-clicker icon; Forecast flag; reduced motion.
- If the `good` autoplay player can be taught to fire Instant abilities when ready and take Issue and After-a-loss offers, do it, and report Year 1 and Year 2 results with and without abilities across the usual seeds (pass/fail counts and average margin only).
- Screenshots with the prefix `14.0-`: desktop picker, phone picker, desktop dock with three different states, phone ability row, desktop and phone firing (Night Shift), Forecast flag, issue third card (ready and cooling), Second Look offer, an auto-clicker icon, a progress bar with issue-added work.

---

## 13. As built in 14.0 (decisions)

- **Keys 1, 2, 3** were free (no other shortcut uses digits). They fire slots 1-3 except on key repeat, with Ctrl, Alt or Meta,
  while typing in a field, or while any popup, the perk sheet or a held result is open. The `R7-*` boards other than
  `design/boards/R7-Result-Ability.dc.html` live in the design chat's folder, not in the repo.
- **The issue plan a week ahead** (engine `planIssue`): each week's issue roll, its time and its milestone are drawn from the
  issues stream when the week before starts (week 1 and saves from Build 13 plan at their own start). The milestone is
  weighted by its number of templates times how busy it is (active Jobs) on the board at plan time. When the issue fires it
  picks a Job in the planned milestone only; if none is active through the retries it falls back to any milestone, the one
  case where Forecast can be wrong. Forecast reads the plan and draws nothing, so using it never changes a run. With issues
  off every seed plays exactly as in Build 13.
- **Game time:** cooldowns, lasting effects and Forecast count game weeks (year, week and the time into the week), so a
  pause, a popup or a quarter close stops them, and they carry into the next year.
- **Instants can fire before Start Week** (the effect then starts with the week), and while paused. In the week report,
  the recap or a draft they wait ("WEEK CLOSED").
- **Waiting reasons** on the dock: "NEEDS A <MILESTONE> ISSUE" (Issue abilities), "ON A LOSS" (After a loss), "NO JOB IN
  DESIGN" (Redesign), "QUEUE IS EMPTY" (Blanket Permit), "NO ISSUE WORK" (Re-Splice), "WEEK CLOSED".
- **Equipping:** a fresh equip starts ready; an ability taken out and put back at the same quarter close keeps the cooldown
  it had (so taking it out is not a way to reset it).
- **Escalate** counts as a Risky win for the tree's Risky upgrades, with no risk draw. **Rollback** undoes the added work of a
  lost Activation roll (added work, later work, a diverted housing); a lost slot stays lost. **Fast Resubmit** keeps the Job in
  Permitting on any Permitting result that would send it back.
- **Auto-clickers** tick once per second of game time (1000 sim ms) on the unit nearest done of the oldest active Job in
  their milestone, each worth `followUp.workDaysPerClickAt1x x` that milestone's click multiplier.
- **Tree wording** stays "Ability: Night Shift (every 6 weeks): ..." (the tree's and economy.md's wording) rather than "6w".
- **A held result** (a loss an After-a-loss ability covers) keeps the issue open in the save (`issue.pending`), so a reload
  shows the offer again. Escape or Accept result takes the loss and the ability stays ready; Enter and Space only work the
  focused button. Stats count an Issue ability chosen as the third card as "Abilities used on issues", not as Safe.
- **Autoplay** (`tests/autoplay.js`): `opts.abilities` fires Instants as soon as they can fire, takes a ready Issue ability
  and answers every held loss with its ability; without it held losses are accepted. `tree: 'abilities'` saves up for the
  cheapest ability chain. `node tests/ability-play.js` prints Year 1 and Year 2 with and without abilities.

## 14. 14.0 follow-up (after the first hand test)

- **(Balance) Ability power, first pass:** section 4's table (cooldowns and effects; the old values in brackets). Pre-Submittal
  Meeting keeps a count of skips while armed (`abilities.armed[id]` = skips left; a save with `true` from before counts one).
  Tree, picker, dock and hover text read the new numbers from `src/tree.js` and `src/abilities.js`.
- **Issue result:** stays up until Continue (no automatic close; `config.ui.resultHoldMs` removed). Continue has focus, so
  Enter, Space or Escape close it; a held Enter that confirmed does not (repeats and the first task are ignored); a click on
  a card or outside does nothing. The board stays paused until then. The held result (an After-a-loss offer) is unchanged.
- **Dock:** never covers the perk hand on a desktop, and (14.0 finish) never lifts above it either: hand and dock share
  the bottom row, with Play/Pause and one speed button; when tight, compact ability buttons (name, dot, key number; the
  state in the hover text), then a fanned hand, then a short phase label (see design-system.md).
- **Picker text (14.0 finish):** Second Look "A failed Design Risky roll is rolled again at +15% odds", Fast Resubmit "A Job
  sent back to Design stays in Permitting, progress kept", so every card's text fits (desktop and phone).
- **Log times** match the header: "Apr · Wk 1 · Mon 08:00".
- **Phone stamp** with another stage open: a small stamp (the name only) inside the badge row, centred on the badge.
- **Board columns** are rows of one grid (subgrid): every head and trough start and end on the same lines; each head keeps
  the auto-clicker icon's room whether or not it has one.
