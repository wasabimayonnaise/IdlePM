# Build 14.0: abilities and auto-clickers

From the design chat, Dec 6, 2026. Source of truth for the effects: `design/economy.md` (the milestone tables). Mockups (Round 7, markup references only; they need a `support.js` that isn't included, so read them, don't run them):

**Since 24.0 the 15 abilities work as `design/big-abilities.md` says:** their effects, prices, the 12-week recharge, what plays on the screen and how the week stands still. This file keeps what did not change: owning and equipping, the dock, the picker, issue-added work and the auto-clickers. Sections 10 and 12 to 14 are the history of Build 14.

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
- **Years:** equipped abilities carry over between years with the tree. A missed year ends the Project as now; a New Project starts with nothing.

## 2. Cooldowns

- Measured in **game time**, in weeks (5 workdays = 1 week; use whatever the game's week length is).
- Every ability recharges in **12 weeks** *(Balance, 24.0)*.
- A cooldown **starts when the ability fires**.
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
| Running | milestone-colour ring, a bar along the bottom that drains | an effect that lasts is active |
| Waiting | dim fill, milestone-colour inset outline, hollow dot, short reason ("ON A LOSS", "ON AN ISSUE", "NO JOBS HERE", "NOTHING TO UNDO") | ready, but it can't be used from the dock right now |
| Cooling | dim fill with the 13.1 section hatch, a pie filling in the milestone colour, weeks left | cooling down |
| Empty | dashed outline, "Empty slot" | no ability in that slot |

- Under reduced motion: no flash; states change instantly.

## 4. The 15 abilities

Kinds: **Instant** (fired from the dock), **Issue** (Escalate: a third card on the issue popup) and **After a loss** (Second Look: offered on a lost Risky's result). Kind tags in the picker are plain grey chips. The rules in full, with Escalations, Golden Jobs and empty milestones: `design/big-abilities.md`, section 2.

| Ability | Milestone | Triangle | Kind | Effect | Price |
|---|---|---|---|---|---|
| Forecast | CE | Utilization Dashboard | Instant | No issue hits any milestone for 2 weeks, and every milestone works 25% faster | 1,400 |
| Escalate | CE | War Room | Issue | An open issue on any milestone is settled as a win | 7,000 |
| Node Split | CE | Node Split Program | Instant | Every Job in Capacity Engineering splits into two, each with full passings and half the Construction work | 9,000 |
| Reroute | Design | Right-of-Way Desk | Instant | Every Job in Design skips Permitting, goes straight to Construction and needs only a quarter of the work there | 1,400 |
| Second Look | Design | Peer Review | After a loss | A lost Risky roll on any milestone turns into a win | 7,000 |
| Redesign | Design | Value Engineering | Instant | Every Job in Design gets +65% passings | 9,000 |
| Pre-Submittal Meeting | Permitting | Plan Checker Liaison | Instant | Every Job in Permitting is approved on the spot and pays 150 bonus passings | 1,400 |
| Fast Resubmit | Permitting | Revision Desk | Instant | Every Job that was sent back returns to where it was, finishes there and moves on | 7,000 |
| Blanket Permit | Permitting | Master Agreement | Instant | For a week, Jobs pass straight through Permitting and Construction works at double the speed | 9,000 |
| Spare Crew | Construction | Spare Crew | Instant | For 2 workdays, crews work on every Job in Construction at once, even the queue; then the extra crews go home | 1,400 |
| Emergency Locate | Construction | Utility Coordinator | Instant | Clears every slowdown, stop, lost slot and all issue-added work on the whole board | 7,000 |
| Night Shift | Construction | Night Shift | Instant | Construction works at three times the speed for a week | 9,000 |
| Re-Splice | Activation | Light Meter | Instant | Every Job in Activation finishes on the spot and delivers +50% raw passings | 1,400 |
| Rollback | Activation | NOC Liaison | Instant | Undoes every bad thing the last issue did | 7,000 |
| Launch Party | Activation | Launch Party | Instant | For a week, Jobs that clear deliver +50% raw passings | 9,000 |

- **Issue plans** are made a week ahead, whether or not Forecast is owned (`planIssue`), so a used Forecast never changes the seed's other dice.
- **On the issue popup** Escalate is a third card on an issue of any milestone, in its own milestone's colour: "CAP ABILITY", a 100% bar, the win's outcome and "starts its 12-week cooldown". While it cools the card is hatched, "Ready in Nw", and can't be picked. A covered issue does not offer it.
- **On a lost Risky** the result holds open while Second Look is ready: "Accept result" and the primary "Second Look · make it a win". Accepting keeps it ready.

## 5. Issue-added work (new tracking)

Emergency Locate and Rollback need to know how much of a Job's work came from issues.

- Track, per Job and per milestone, the issue-added work still remaining. Raise it when an issue adds work. The issue-added part counts as the **last** part of the work: the amount still remaining is `min(issueAdded, workRemaining)`.
- Rollback removes what is left of the work the last issue added. Emergency Locate removes all of it, on the whole board.
- **Progress bars** show that remaining issue-added part as an orange hatched segment at the end of the bar (`#FF8A5C`, 2px lines every 6px at 135°, as in the 13.1 spec). This is the piece 13.1 skipped.
- Migration: existing Jobs start with zero issue-added work.

## 6. Feedback when an ability fires

1. **The effect** (24.0): the ability's own full-board scene, 2.5 to 3.2 seconds, while the week stands still (`design/big-abilities.md`, sections 4 and 5). With low motion a flat stamp with the ability's name on its milestone's column instead, and nothing stands still.
2. **Targets:** the active Jobs of a milestone with a lasting effect are outlined in its colour, and the board keeps a small glow while it runs.
3. **Column chip:** effects that last add a chip to the column head with the time left (desktop), or a small label under the stage badge (phone).
4. **Log:** one line ("Apr · Wk 2 · Tue 09:00 · Night Shift: construction works at three times the speed for a week.").
5. **Button:** flashes white, then Running or Cooling.

Screen readers: "Night Shift fired: …" once, politely; the effect itself is hidden from them.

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

- The ability triangles' "Ability: coming in the next update." became "Ability: <name> (every 12 weeks): <effect>".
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
