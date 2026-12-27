# Big-moment abilities (Build 24)

The design notes from the design chat, corrected to match what was built. The rules are in `src/engine.js`, the words in `src/tree.js` and `src/abilities.js`, every number in `src/abilitynumbers.js`, and the effects in `src/abilityfx.js`; owning, equipping and the picker are in `design/abilities.md`. Numbers marked *(Balance)* were adjusted after measuring; what one use is worth is measured in `design/economy.md`.

## 1. The idea

An ability is a big moment. The player saves it for the right time, presses it, and the whole board changes in front of them. Good timing (letting Jobs pile up first) is part of the fun. The player always presses it: nothing ever fires an ability by itself.

- Three slots, equipping at a quarter close, the dock buttons and keys 1 to 3 stay as they are.
- **Every ability recharges in 12 weeks** *(Balance)*, counted as now.
- The names and the triangles they belong to stay as they are.

## 2. The 15 abilities

"Every Job here" means every Job in that milestone, working or waiting.

| Milestone | Ability | Kind | What it does |
|---|---|---|---|
| Capacity Engineering | Forecast (first) | Instant | No issue hits any milestone for 2 weeks, and every milestone works 25% faster |
| | Escalate (middle) | On an issue | An open issue on **any** milestone is settled as its Risky win, bonus included, without a roll |
| | Node Split (deep) | Instant | Every Job here splits into two, each with full passings and half the Construction work |
| Design | Reroute (first) | Instant | Every Job here finishes Design, skips Permitting, goes straight to Construction and needs only a quarter of the work there |
| | Second Look (middle) | After a loss | A lost Risky roll on **any** milestone turns into a win |
| | Redesign (deep) | Instant | Every Job here gets +65% passings |
| Permitting | Pre-Submittal Meeting (first) | Instant | Every Job here is approved on the spot and pays 150 bonus passings |
| | Fast Resubmit (middle) | Instant | Every Job that was sent back returns to where it was, finishes there and moves on |
| | Blanket Permit (deep) | Instant | Every Job here is approved; for 1 week Jobs pass straight through Permitting and Construction works at double the speed |
| Construction | Spare Crew (first) | Instant | For 2 workdays, crews work on every Job here at once, even the queue; then the extra crews go home |
| | Emergency Locate (middle) | Instant | Clears every slowdown, stop and lost slot caused by issues, and all issue-added work, on the whole board |
| | Night Shift (deep) | Instant | Construction works at 3 times the speed for 1 week |
| Activation | Re-Splice (first) | Instant | Every Job here finishes on the spot and delivers +50% raw passings |
| | Rollback (middle) | Instant | Undoes every bad thing the last issue did |
| | Launch Party (deep) | Instant | For 1 week, Jobs that clear deliver +50% raw passings |

### Rules

- **Escalations** are left alone by every ability that finishes, moves, splits or changes Jobs. They are not skipped past Permitting either.
- **Golden Jobs** count as normal Jobs and keep the bonus already earned. A copy made by Node Split is always a normal Job.
- **Finishing on the spot** goes through the normal end of a milestone: sign-off pay, perks, reveals and notes all happen as usual, once.
- **Node Split:** the copy keeps the original's hidden details and progress, gets its own Job number, and waits right behind the original.  It is named "… Node 2"; a copy of a copy is "… Node 3", counted from the first Job. Split Jobs are extra: they have their own number range (from Job-70001), and the year's planned Jobs, totals and random numbers stay as they are. The stats count them apart, "from Node Split".
- **Redesign** respects the game's limit on how large a Job can grow.
- **Forecast:** issues already planned for those weeks are called off, and so are any planned while it runs. The week report names Forecast, as it does for other called-off issues. An issue that is already open stays.
- **Spare Crew:** a Job that arrives while it runs is worked on at once too. When its time is up, the extra crews go home and Construction is back to its normal slots at once. An Escalation keeps its slot. Then the Jobs (housing by housing) that were worked on before it was fired keep theirs, then the rest in queue order. Every other Job waits again, at its old place in the queue and with all its progress.
- **Escalate** is offered on every open issue except a covered one, and counts as a won Risky choice for the upgrades and perks that pay for one. **Second Look** is offered on every lost Risky roll. It makes the loss the win: nothing is rolled.
- **Blanket Permit** also approves Jobs that are sent back to Permitting while it runs. **Reroute** skips Permitting, so a rerouted Job earns no Permitting sign-off pay. If it is sent back to Permitting later, it does that visit.
- **Emergency Locate** also takes away the redo work of Jobs that were sent back, and issue work still waiting in later milestones. It leaves an Escalation's own work, and the downsides of perks, alone.
- **Fast Resubmit:** the redo work is dropped. The milestone the Job returns to is finished for it at once, through the normal end of a milestone, so it moves on (from Activation it clears).
- **Less Construction work** (Reroute a quarter, Node Split half): only a Job's own Construction work, not what an issue added. The two combine, but a Job never needs less than **a quarter** of its normal work. A Job sent back from Construction keeps the share it had done.
- **Speed:** Forecast's 25% counts in every milestone and on top of the others. In Construction Night Shift (three times) and Blanket Permit (double) don't add up: the faster of the two counts, day by day.
- **Raw passings:** Re-Splice's +50% goes to the Jobs it finishes. With Launch Party running the two add up to +100%.
- **Pre-Submittal Meeting's** bonus passings are settled at the end of the week, as a line of their own in the week report, like other bonus pay.
- **Rollback** undoes slowdowns, stops, lost slots, added work (now or waiting in a later milestone), lost passings and send-backs from the last issue only. Anything good the issue gave stays. Of added work, only what is still to do goes. Time already lost is not given back, and Jobs that have cleared are not touched. What the last issue did must be in the save, so it still works after a reload.
- **Nothing to do:** an ability that would do nothing can't be fired and doesn't use its recharge. Its button says why in a few words, as now (for example NO JOBS HERE, NOTHING TO UNDO).

## 3. Prices *(Balance)*

Every ability has a fixed price, by the same rule as Next in Line: it does not rise with other upgrades, and does not make others dearer.

| Place on the board | Now, in total | Ability's own price | New total, buying nothing else |
|---|---|---|---|
| First | about 14,400 | 1,400 | about 5,000 |
| Middle | about 48,000 | 7,000 | about 16,000 |
| Deep | about 48,000 | 9,000 | about 27,000 |

Nothing is free: players earn their first ability. Only the 15 ability triangles change. Other triangles keep their prices. An ability triangle still raises the level caps after it, as now.

## 4. The week stands still

- From the press until the effect ends, **no game time passes**: no work, no arrivals, no due dates, no Special Job or Rework timers, no recharge, no automatic or held clicks. Afterwards the week goes on from the same moment.
- **A tap, click or key press skips the rest of the effect**, once it has played for half a second. Before that it does nothing. That press never reaches the board, a popup or a button, so nobody hits a Job by accident or gets free work.
- A second ability can't be fired until the first effect is over or skipped.
- If the page is hidden, reloaded or closed during an effect, nothing is lost: the ability has already done its work and been saved, and time never stays stopped.
- Frozen time does not count in the stats.

## 5. The effects

The playable is the reference for looks and timing. Each lasts 2.5 to 3.2 seconds. The name appears in large letters between two dimension lines, near the top, clear of the action, with one line under it that says what happened ("4 JOBS APPROVED").

| Ability | Effect |
|---|---|
| Forecast | A scan line draws a weather map and leaves a ticked sun over each milestone |
| Escalate | A red phone rings, then a crane hook yanks the issue popup off the screen, with the result behind it |
| Node Split | Each Job is cut down the middle, and both halves grow back whole |
| Reroute | A detour road and sign over Permitting; the Jobs drive along it |
| Second Look | A magnifying glass over the result; under the lens DENIED flips to APPROVED |
| Redesign | Red pencils draw revision clouds round the Jobs, then the added passings pop up |
| Pre-Submittal Meeting | APPROVED stamps slam down one by one, and the Jobs leave with the ink on them |
| Fast Resubmit | Jobs fold into paper planes, loop, and land where they go on |
| Blanket Permit | A giant permit unrolls down the column and is sealed OPEN |
| Spare Crew | Construction's robots parachute in, one per Job |
| Emergency Locate | Coloured locate paint sprays across the board, then a wave wipes it clean: ALL CLEAR |
| Night Shift | Night falls, a moon is drawn with a compass, and work lights swing over Construction |
| Re-Splice | Glowing fiber strands join, spark, and carry the Jobs to the finish |
| Rollback | A tape rewinds, the board tears and jitters, then UNDONE |
| Launch Party | Bunting, fireworks and drafting-shape confetti |

- **While they run,** Blanket Permit, Spare Crew, Night Shift and Launch Party keep the small glow from the playable on the board. A Job that clears during Launch Party gets a small burst.
- **Phone:** the milestone it happens in opens first. A milestone that isn't open is shown by its badge in the row.
- **Low motion:** none of this plays. The board changes at once, with the present stamp. No freeze is needed then.
- **Over a popup** (Escalate, Second Look) the board doesn't shake: it lies all but unseen under two dimmed layers.
- **At most one flash of light per effect.** Never a repeated flash.
- The effects are pictures only: hidden from screen readers, never in the way of a click. The result is announced once, as now.

## 6. As built (24.0)

- **Every number in one place** (`src/abilitynumbers.js`): price, recharge, length in workdays, strength. Nothing reads the table but `value(state, id, key)`; the tree, the rules, the page and all texts (`words`) go through it. Characters come in a later release and will probably change abilities (a shorter recharge, a stronger effect): that one function is where they hook in, and prices and texts follow. Nothing of them is built.
- **Effects** (`src/abilityfx.js`): pictures only. `play()` gets what happened from ui.js (`fireSlot`, `popupFx`): the tiles before and after, the milestones' boxes, the words. Copies of tiles and of the issue popup are cloned nodes without ids or hooks; the popup's copy has the class `dialog-copy`, which every `#dialog` rule in styles.css names too.
- **Standing still:** `standStill(state, ms, now)` and `goOn(state, now)` in the engine. The standstill belongs to the run (`state.still`), ends by itself when its time is up, whatever becomes of the page, and is never saved. The ability has done its work and is saved before its effect starts.
- **Presses** are taken on the window, before every other handler: a press during an effect, with its release and its click, reaches nothing. Browser shortcuts and reloading stay the browser's.
- **Against the design's first version:** the work lights of Night Shift do not flicker when they come on, and Re-Splice's strands and Rollback's scratches are drawn once and carried along instead of anew every frame. At most one flash of light an effect, and nothing that flickers. The dimmed sheet's grid is drawn once on a canvas: as CSS gradients it halved Firefox's frame rate on a desktop. For the same reason every piece that does not change (the title's glowing letters, the red phone, the hook, the magnifying glass) is drawn once, glow included, and then only put down (`piece`). While Night Shift runs, the other milestones are a little see-through rather than filtered.
- **Nothing to do** on the button: NO JOBS HERE, JOBS AT THE LIMIT (Redesign), NOTHING SENT BACK, NOTHING TO UNDO, NOTHING TO CLEAR, ON AN ISSUE (Escalate), ON A LOSS (Second Look), WEEK CLOSED.
- **Forecast** can't be fired while an issue is open (the issue popup is over the dock). It calls off the issues whose time falls within its two weeks.
- **Old saves** (save version 14): abilities stay owned and equipped, nothing is refunded. One that was recharging keeps the time it had left; one that was running or armed ends and is ready. A running Spare Crew keeps in the save what was worked on before it (`effects[].had`); a test save without that ends by the queue alone. A lost roll that was waiting for Rollback or Fast Resubmit is offered to Second Look if that is equipped and ready, else it can only be accepted.
