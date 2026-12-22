# Special Jobs: spec, version 3 (release 19.0, Build 19)

Status: rules agreed in chat, Dec 21, 2026. Steps 1 to 5 of section 8 are built (Dec 22, 2026): the rules below, and the look and effects of all three. Step 6, the tuning, is left. The answers to the questions raised while planning step 2 are written into the sections they belong to. After the hand check of step 2, an Escalation takes a slot at once, clicks speed up the work once the HP or the golden meter is done, and a Rework needs 20 hits. Version 2 added the answers to Claude Code's first report. Version 3 fixes the weeks at the start of the year (section 2), so ignoring an Escalation can't dodge a Rework. Nothing else changed. Numbers marked *(Balance)* are starting values to tune with the simulations.

Three special Jobs, each with its own role:

| | Role | Per year | Player does | Good result | Bad result |
| --- | --- | --- | --- | --- | --- |
| **Escalation** | Boss | 4–8 | Clicks down an HP bar in every milestone | +500 bonus passings | Becomes a normal Job, no penalty |
| **Golden** | Reward | 4–8 | Clicks to raise its bonus | ×1.5 up to ×3 passings | None |
| **Rework** | Interruption | about 6 | 20 hits in 20 real seconds, down to 14 late in the year | Keeps its passings | Loses them; the Job returns next month |

**Look and motion:** `special-jobs-mockup-v2.css` and `special-jobs-mockup-v2.js` in `ArtBoards/`, and playable in `playable/index.html`, are the source of truth for the look. They are a mockup over a still board: copy the look, sizes, colours, timing and SVG drawings, not the code structure. Where the mockup's rules differ from this spec, the spec wins.

---

## 1. Week length and speeds (built first)

- A week lasts **120 / 90 / 45 real seconds** at the slowest / middle / fastest speed. Three speeds replace the old four.
- **The player never sees a multiplier for speed.** The speed button shows one, two or three arrows. Its tooltip gives the week's length in seconds. The title block's Scale cell reads `1:1`. The accessible name is "Speed: slow / medium / fast". Remove the speed "×" everywhere else it shows, the Stats lines ("At 1.5×") included. The "×1" under milestone names is work speed, not game speed: hide it too, and show only a real change, such as "+10%".
- In the code, slowest = 1×: `weekSeconds` 120, `timeSpeeds` [1, 4/3, 8/3]. Compare speeds safely, because 4/3 and 8/3 are not exact numbers.
- **Balance must not move.** The week has twice as many game seconds, so a click's work halves: `workDaysPerClickAt1x` 0.004 becomes **0.002**. Steady clicking and the auto-clickers then do the same work per game week as in 18.0. That one constant drives both the player's clicks and the auto-clickers, so halve it once.
- Saves store their own rules and speed. An old save moves to the new week length and speeds, keeps its place in the week (same day and hour), and maps 1× to slow, 1.5× to medium, 3× and 5× to fast. Every stored game time is multiplied by new ÷ old week length. Per-speed stats are real time, so they are not scaled; entries recorded at old speeds, in Game history too, keep a label that is still true ("Older speeds").

## 2. Rules for all three

- **Planned from the seed**, in their own random stream, so the same seed gives the same special Jobs and existing streams don't shift.
- **The weeks are fixed at the start of the year, and nothing the player does changes them.** Each Escalation keeps its arrival week and the 3 weeks after it clear of Reworks and of other Escalations (its due date falls in the third). The plan holds the weeks; which Job is chosen when its week comes. Reworks are only planned outside those weeks. Ignoring an Escalation never cancels or delays a Rework, and beating one early never brings a Rework sooner. A year with 7 or 8 Escalations may have fewer Reworks, because there is less room. A Rework week in which no Job qualifies passes without one, and still has no issue.
- **One at a time:** only one Escalation or Rework is active at once. A Golden Job can be on the board beside either.
- **Special weeks:** a week in which an Escalation or a Rework starts has no issue. These weeks are planned first and the issue plan skips them, so issues drop from about 27 to about 20 a year *(Balance)*. That is intended: fewer stops. A week in which a Golden Job arrives can have an issue. The test option `issue=` wins over this: its issue keeps its week, and the special Job moves to the next free week.
- **Nothing starts while an issue or any popup is open.** The phone's perk sheet is the one layer that doesn't pause the game: a Rework waits until it is closed, or until 95% of the week has passed.
- **Special Jobs never get issues.** Issues that hit "every active Job", or add work to other Jobs, skip them. A milestone-wide slow, stop or lost slot still affects their work time. It never affects HP, the golden meter or the Rework.
- An issue can still hit another Job while an Escalation is on the board. Everything pauses during the issue, as always.
- Special Jobs can't be sent back, and an Escalation or Golden Job can't come back as a Rework.
- **Pause** stops everything, the Rework's countdown and drift included. Clicks do nothing while paused.
- **Hits:** a player's hit is worth **3 / 4 / 8** at slow / medium / fast (3 × the speed), so the same clicking pace does the same per game week at every speed. The milestone's click upgrades and click cards multiply it. Round to one decimal, and show the number that is applied.
- **Auto-clickers** (line D and Crew Check-In) do **3** per click, times the same bonuses and their own weight, at their normal rate. The Escalation takes the first of their places, a Golden Job below ×3 the next, and normal targets the rest; an auto-clicker that works on every Job still works on every Job. They never hit a Rework. Their hits show smaller, in violet.
- Player hits count as Follow Ups in the stats. Clicks on an Escalation with HP, or on a Golden Job below ×3, never speed up its work, and what is left over from the last hit isn't turned into work. Once the HP is gone in a milestone, or the golden meter is full, clicks and auto-clicks add work exactly like on a normal Job. In a milestone that is stopped, hits still count (added work doesn't), with the click bonuses it would have without the stop.
- **Queues:** an Escalation is first in every queue, and nothing passes it: not dragging, send-backs, cards or abilities. This belongs in the queue sorting itself.
- **Cards that finish or shorten work at once** (Same-Day Permit, Mass Cutover, End-of-Week Flush, Punch-List Day, Soft Launch and any like them) act on an Escalation's work, never its HP. It stays until the HP is gone. The same goes for cards that clear Jobs at once, Quiet Night too: they finish the work, and the Job stays until its HP is gone.
- **A slot held** by an Escalation whose work is done counts as busy, for the bottleneck and for cards about slots.
- **Cards that stop a milestone** still do, and an Escalation's due date keeps running.
- **Counting:** Escalations and Golden Jobs count as ordinary Jobs for cards that count Jobs or clears. A Rework never counts, whether it is cleared or missed, and no card or ability can target it or spend a charge on it.
- Leave room for Crystals from Escalations, Reworks and Golden Jobs (roadmap step 6, see `career.md`). Don't build them.

## 3. Escalation

**Arrival**
- 4 to 8 a year, chosen by the seed, spread over weeks 3 to 44, never overlapping.
- A Job arriving that week becomes the Escalation: at most 2 housings, and of those the one with the most passings.
- A red band crosses the board: "ESCALATION", with the Job and "DUE IN 3 WEEKS".
- **It takes the top slot at once:** when it arrives, and each time it moves to a new milestone, it goes straight into the first slot and shows at the top.
  - If every slot is full, the bottom active Job goes back to the front of the queue and takes the next free slot. A normal Job is chosen before a Golden Job.
  - The bumped Job keeps all the work it has done. Being bumped is not a send-back, and starting again triggers no card, ability or count a second time. A Job sent to the front of the queue goes behind it; the player can still reorder it.
  - In milestones that work by housing, one of its housings gets a slot this way. Its other housings take the next free slots before anything else. A Job with two housings in slots gives up only one.
  - If slots were lost while Jobs kept working in them, it still swaps with one of those Jobs. If a milestone has no usable slot at all, it waits first in the queue. Queue cards and dragging can't move it.

**HP and work**
- It does its normal work in each milestone **and** has HP there. It leaves only when both are done.
- HP is drawn at random per milestone when it arrives *(Balance)*, then multiplied by the week it arrives in: **0.9 in week 3, rising in a straight line to 1.2 in week 44** (0.65 and 1.25 before step 6) *(Balance)*, rounded to whole numbers. One already on the board keeps its HP. The draws:

| Milestone | HP |
| --- | --- |
| Capacity Engineering | 270–370 |
| Design | 340–460 |
| Permitting, if the Job needs it | 340–460 |
| Construction | 510–690 |
| Activation | 270–370 |

- HP belongs to the whole Job in that milestone, not to each housing.
- HP can only be hit while the Job is active in a slot. HP left over never carries to the next milestone.
- If the work finishes first, the Job **keeps one slot** until its HP is gone: "WORK DONE: HP LEFT". If the HP goes first: "HP GONE: CLICK TO SPEED UP": clicks and auto-clicks then speed its work up, exactly like on a normal Job, until it leaves that milestone.
- Cards and abilities that finish or speed up work act on the work only.

**Due date**
- **15 workdays (3 weeks)** from arrival, shown on the tile as "DUE N DAYS" *(Balance)*. The work alone takes about 4.5 workdays when first in every queue, and 8 or more for the slowest tenth. The HP adds to that: about 5 workdays of steady fast clicking at any speed, or 9 to 10 at half that pace.
- If it is still active at a year change, the due date moves with it. This is only a safeguard: the last can arrive in week 44 and is due in week 47.
- **Win:** it clears Activation in time. +500 bonus passings *(Balance)*, plus its normal passings. Stamp: "BOSS CLEARED".
- **Miss:** no penalty. It becomes a normal Job on the spot, with its full passings and no HP. Its tile says "Now a normal Job".

**Tile:** as in the mockup: red ring, HP bar in 12 pieces that break off, a work bar, the milestone path, jolts, damage numbers. It has no bottom row: its housing dots stand by the Job number, and WORK stands on the bar's own line (a longer message may take its own). HP shows as whole numbers, rounded up, so 0 means gone; damage numbers show what was applied. At 320 × 640 the whole tile is in view.
- When it bumps a Job, the folded queue says "JOB-N WAITS FIRST" for 3 seconds; where the queue's cards show, that Job's card is marked instead. On a desktop the folded queue always stands above the perk hand. Where it covers the QUEUE heading, the heading and its line hide completely.
- **Bands** (Escalation and Golden) stand still for about a second before they slide out.
- **Stamps** (Escalation and Golden) are never skipped or cut short: a popup makes one wait, or start again after it. Two play one after the other. A pause leaves a stamp playing. It pulses under 20% HP.

**Phone**
- When an Escalation arrives, and each time it moves to another milestone, the board switches to that milestone's tab.
- The switch waits while a Job is being dragged or a popup or sheet is open. Taps on the board are ignored for 300 ms after it.
- The player can switch away. A red marker on the tab shows where the Escalation is.

**Names:** the ability "Escalate" is unrelated and keeps its name. Player text always says "Escalation" for the Job and never "escalate" as a verb.

## 4. Golden

- 4 to 8 a year, chosen by the seed, spread over weeks 1 to 46. It isn't an upgrade or a card.
- An arriving Job of up to **240 passings**, judged by the estimate shown on arrival, turns golden, so ×3 pays about 480 at most (a little more when the estimate was low) and an Escalation stays the best payout *(Balance)*.
- It works, queues and moves like a normal Job, and never jumps the queue.
- It starts at **×1.5**. Hits fill a meter of **800** up to **×3**. The meter carries through every milestone, and can be hit only while the Job is active. At ×3 clicks and auto-clicks speed its work up, exactly like on a normal Job, and its tile says "CLICK TO SPEED UP".
- When it clears, it pays its normal raw passings, plus **passings × (multiplier − 1)** as bonus passings, rounded. That extra is its own bonus line: it uses the Job's normal passings before any card, and no card or tree unlock raises it. Cards that use a Job's passings see its normal passings.
- **Tile:** as in the mockup: gold ground, a moving shine, sparks that grow with the meter, the multiplier, "+N bonus", a meter with a mark at each third. Glow, shine and the multiplier's size grow with the meter. A hit shows the bonus it gained; the number pops off to the side and never covers the multiplier. Passing a third gives a bigger burst, and the tile's own multiplier jumps in size for a moment. At ×3, a gold band crosses the board: "×3 GOLDEN", and the strip says "MAXED". In a queue its card is gold too, with the multiplier and the bonus, and can't be hit.
- **Arrival:** gold sparks and a soft flash, no band. **Clearing:** a gold stamp, "×N GOLDEN", "+N bonus passings", after the Escalation's when both clear together.
- **Phone:** the board does not switch for it. A gold star on the tab shows where it is, across from the Escalation's red marker.
- While its passings are an estimate, the bonus is one too.

## 5. Rework

**Which Job, and when**
- About 6 a year (5 to 7 by seed), from April to November (weeks 14 to 44, never a month's first week). None in December, because there's no next month to win the passings back.
- It takes a Job that cleared **earlier in the current month and has already been settled on a Friday**, so a closed month never changes. It therefore can't happen in a month's first week. If no Job qualifies, it is skipped.
- **More work means better odds.** Weight = the Job's total Construction workdays + 1 per housing *(Balance)*. Tiny Jobs come back rarely.
- The same Job can't come back twice in one year.

**The fight**
- The finished Job rises out of a crack in the board (550 ms) and drifts in straight lines.
- It needs **20 hits in 20 real seconds** in week 14, going down in a straight line to **14 seconds in week 44**, in whole seconds *(Balance)*. Every hit counts as one at every speed, whatever the click upgrades. The countdown starts once it has risen; it can be hit while it rises.
- The week keeps running. The Rework starts in the first half of the week, and if it is still going when the week is over, the week's end waits for it.
- **When the board can't be seen, the fight stands still:** pause, a popup, the phone's perk sheet, or another browser tab. Its clock and movement go on when the board is back, and the week's end waits. A reload brings it back paused, with the same hits and time.
- About 14 px around its edge also count as a hit. A click that misses it does what it always does on the board.
- It drifts inside the board's columns only: never over the milestone tabs or badges, the dock, the perk hand or the top panels, and always whole, skull and hands included, also when the page is scrolled or resized. In a low column (a phone of 320x640) it has a small skull and a lower sheet, and moves sideways. It drifts at **270 px a second on a desktop and 170 on a phone**, and turns a random way on each hit.
- **After every 4th hit it dashes** to a far part of the board in 0.32 seconds, and can't be hit on the way, by mouse, touch or R.
- With reduced motion it stays still and still needs 20 hits.
- **Clear it:** the passings are kept. Stamp: "LAID TO REST", "N passings kept".
- **Miss it:** the passings settled for that Job are lost, as their own line in that Friday's settlement ("Rework missed"). Over Goal, the quarter budget and the month and year totals use the net number (a card that asks whether the month's goal was met reads the month total, so the net one). Every other card uses the passings that really cleared that week. A week's total may go below 0 and is shown that way, in red; month and year totals and the budget stay at 0 or more. The Subtotal must match its lines. The Job arrives again in the **first week of the next month** in Capacity Engineering, as a normal Job with the same number, the same passings and full work, on top of that week's normal arrivals. Its tile says "returned". It can't become an Escalation or a Golden Job. Stamp: "IT GOT AWAY", "−N passings · rises next month".

**Look:** as in the mockup: a pure black sheet, bone-white edge, violet light behind it, a skull on top and hands on the sides. All straight cuts. The 20 hits are 20 bones, in two rows of 10, and each hit knocks one off. In the last 6 seconds the eyes and clock turn red and the jaw speeds up. The tag always says "REWORK". A hit gives a jolt, a few bone-coloured sparks and one bone knocked flying, with no "-1". Cleared, it bursts into bones; missed, it drops back into a crack, and the stamp lands once it is gone. The Job that returns carries a small bone beside "returned". The old pink `rework` colours are retired; the tokens are `rework-sheet`, `-bone`, `-gone`, `-eye`, `-late` and `glow-rework`.

**Not to be confused with** an issue's send-back. A send-back is an unfinished Job returning to Design or Permitting, and player text never calls that "rework".

## 6. Keyboard and reduced motion

- Escalation and Golden tiles are buttons, like every Job tile: Enter or Space hits, and holding the key doesn't repeat.
- A Rework is announced to screen readers when it rises, doesn't take the focus, and is the next Tab stop. **R** hits it from anywhere on the board, one hit per press. R does nothing with Ctrl, Cmd or Alt, in a text field, while a popup is open, or for 300 ms after a phone's tab switch, the same as taps.
- **Reduced motion:** no shaking, sparks, flying pieces, shine, drift or crack. The Rework appears in place and stays still. Bands and stamps fade in and out. Colours, numbers and bars stay.

## 7. Everything else

- **Forecast** cards and abilities show a coming Escalation or Rework for the week they cover, but not a Golden Job. The special weeks are known from the start of the year, but Forecast still looks no further ahead than it does for issues.
- **Stats:** Escalations met and cleared, Golden Jobs and their bonus, Reworks met, cleared and missed, passings lost to Rework.
- **Week report:** its own lines for the Escalation bonus, the Golden bonus and a missed Rework.
- **Saves:** version 10. A special Job survives a reload in the state it was in, paused. A save without a plan (18.x, or 19.0 from before step 2) gets special Jobs for the weeks still to come.
- **Test options:** `special=<escalation|golden|rework>` starts one as soon as it can (an Escalation or a Golden Job in week 1, a Rework in week 2), and `special=0` switches all three off.
- **Simulated players** need a clicking pace, so the simulations can report win rates for bosses, average Golden multipliers and Reworks missed.

## 8. Build order

Each step is hand-checked before the next.

1. Week length and speeds.
2. The rules of all three in the engine: planning, saves, stats, test options, unit tests. Plain tiles.
3. Escalation: the tile, effects, and the phone switch.
4. Golden: the tile and effects.
5. Rework: the skeleton, drift, keyboard, reduced motion. *(Done)*
6. Simulations, tuning, documents, full tests in Firefox and Brave, release 19.0.
