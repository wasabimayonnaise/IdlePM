# Special Jobs (release 19.0)

How Special Jobs work since release 19.0 (Build 19): Escalations, Golden Jobs and Reworks, when they come, what the player does and what they pay. The same release made the week longer and changed the speeds (section 1). Everything here is invented for the game.

Numbers marked *(Balance)* are the ones to tune. The code is in `src/config.js` (`special`), `src/engine.js`, `src/rework.js` (how a Rework moves), `src/specialfx.js` (effects) and `src/ui.js`.

---

## 0. In short

| | Role | A year | The player | Good result | Bad result |
|---|---|---|---|---|---|
| **Escalation** | Boss | 4–8 | Clicks an HP bar down in every milestone, within 15 workdays | +500 bonus passings | It becomes a normal Job; no penalty |
| **Golden Job** | Reward | 4–8 | Clicks to raise its bonus | ×1.5 up to ×3 of its passings | None |
| **Rework** | Interruption | about 6 | 20 hits in 20 seconds, down to 14 late in the year | Its passings are kept | They are lost, and the Job returns next month |

1. **The weeks are fixed at the start of the year.** Nothing the player does changes them.
2. **An Escalation and a Rework never run at the same time.** A Golden Job can be on the board beside either.
3. **A week with a new Escalation or Rework has no issue.**
4. **The same clicking pace is worth the same per game week at every speed.**

---

## 1. Week length and speeds

- A week lasts **120 / 90 / 45 real seconds** at slow / medium / fast (`weekSeconds` 120, `timeSpeeds` 1, 4/3, 8/3).
- **The player never sees a multiplier for speed.** The speed button shows one, two or three arrows, and its tooltip the week's length in seconds. Its accessible name is "Speed: slow / medium / fast". The title block's Scale cell reads `1:1`.
- A click on a normal Job adds 0.01 workdays × the speed (`workDaysPerClickAt1x`; 0.002 until Build 20), before the milestone's click bonuses.
- **Older saves** keep their place in the week (same day and hour). 1× becomes slow, 1.5× medium, 3× and 5× fast. Times recorded at the old speeds are listed as "Older speeds".

---

## 2. Rules for all three

### 2.1 The year's plan
- It comes from the seed, in a random stream of its own, so the same seed gives the same Special Jobs and moves nothing else.
- The plan holds the weeks. Which Job it is, is chosen when its week comes.
- An Escalation keeps its own week and the 3 weeks after it clear of Reworks and other Escalations. A year with 7 or 8 Escalations may therefore have fewer Reworks.
- So ignoring an Escalation never cancels or delays a Rework, and beating one early never brings a Rework sooner.
- Golden Jobs arrive at least 3 weeks apart.
- A Rework week in which no Job qualifies passes without one, and still has no issue.

### 2.2 Issues
- A week in which an Escalation or a Rework starts has no issue *(Balance)*. A week in which a Golden Job arrives can have one.
- Special Jobs never get issues. Issues that hit "every active Job", or add work to other Jobs, skip them.
- A slowed or stopped milestone, or a lost slot, still affects their work, but never HP, the golden meter or a Rework.
- An issue can hit another Job while an Escalation is on the board. Everything pauses during it.
- Special Jobs can't be sent back. An Escalation or a Golden Job can't come back as a Rework.

### 2.3 Hits
- A player's hit is worth **3 / 4 / 8** at slow / medium / fast. The milestone's click upgrades and click cards multiply it. It is rounded to one decimal, and the number shown is the number applied.
- **Auto-clickers** (line D of the tech tree and Crew Check-In) do **3** a click, with the same bonuses and their own weight. An Escalation takes the first of their places, a Golden Job below ×3 the next, and normal Jobs the rest. They never hit a Rework. Their hits show smaller, in violet.
- A player's hits count as Follow Ups in the stats.
- A hit never speeds up work, and what is left of the last hit isn't turned into work. Once the HP is gone in a milestone, or the golden meter is full, clicks and auto-clicks speed the work up as on a normal Job.
- In a stopped milestone hits still count; added work doesn't.

### 2.4 Pauses, cards and counting
- Pause stops everything, and clicks do nothing. Nothing starts while an issue or a popup is open.
- Cards and abilities that finish or shorten work act on an Escalation's work, never on its HP. The same goes for cards that clear Jobs at once: the Job stays until its HP is gone.
- An Escalation that holds a slot with its work done counts as busy, for the bottleneck and for cards about slots.
- Cards that stop a milestone still do, and an Escalation's due date keeps running.
- Escalations and Golden Jobs count as ordinary Jobs for cards that count Jobs or clears. A Rework never counts, and no card or ability can target it.

---

## 3. Escalation

### 3.1 Arrival and slots
- 4 to 8 a year, in weeks 3 to 44, never overlapping.
- An arriving Job of at most 2 housings becomes the Escalation; of those, the one with the most passings.
- **It takes the top slot at once,** when it arrives and in each new milestone. It is first in every queue, and nothing passes it.
- If every slot is full, the bottom active Job goes back to the front of the queue and takes the next free slot. A normal Job makes room before a Golden Job does.
- That Job keeps the work it has done. It is not a send-back, and starting again triggers nothing a second time.
- In milestones that work by housing, one housing of the Escalation gets a slot this way, and its others take the next free slots.
- If a milestone has no usable slot at all, it waits first in the queue.

### 3.2 HP and work
- It does its normal work in each milestone **and** has HP there. It moves on only when both are done.
- HP is drawn per milestone when it arrives *(Balance)*:

| Milestone | HP drawn |
|---|---|
| Capacity Engineering | 270–370 |
| Design | 340–460 |
| Permitting, if the Job needs it | 340–460 |
| Construction | 510–690 |
| Activation | 270–370 |

- The draw is multiplied by the week it arrives in: **×0.65 in week 3, rising in a straight line to ×1.25 in week 44** *(Balance)*, in whole numbers.
- HP belongs to the whole Job in that milestone, not to each housing. It can be hit only while the Job is in a slot. What is left never carries over.
- Work done first: the Job keeps one slot, and its tile says "WORK DONE: HP LEFT". HP gone first: "HP GONE: CLICK TO SPEED UP".

### 3.3 Due date
- **15 workdays (3 weeks)** from its arrival, shown as "DUE N DAYS" *(Balance)*.
- **In time:** +500 bonus passings *(Balance)* on top of its normal passings. Stamp: "BOSS CLEARED".
- **Too late:** it becomes a normal Job on the spot, with its full passings and no HP. Its tile says "Now a normal Job".

### 3.4 On the board
- Red tile: an HP bar of 12 pieces that break off, a work bar and the path through the milestones. HP shows as whole numbers, rounded up, so 0 means gone. It pulses under 20% HP.
- On arrival a red band crosses the board: "ESCALATION", the Job, "DUE IN 3 WEEKS".
- When a Job makes room, the folded queue says "JOB-N WAITS FIRST" for 3 seconds; where the queue's cards show, that card is marked instead.
- **On a phone** the board switches to the Escalation's milestone when it arrives and each time it moves, but never while a Job is dragged or a popup or sheet is open. Taps on the board are ignored for 300 ms after a switch. A red marker on a tab shows where it is.

### 3.5 Names
The ability **Escalate** (an extra choice on an issue) is unrelated. Player text always says "Escalation" for the Job, and never uses "escalate" as a verb.

---

## 4. Golden Job

- 4 to 8 a year, in weeks 1 to 46. It isn't a card or an upgrade.
- An arriving Job of up to **240 passings**, by the estimate it arrives with, turns golden *(Balance)*. It never jumps the queue.
- It starts at **×1.5**. Hits fill a meter of **800** up to **×3** *(Balance)*. The meter carries through every milestone, and can be hit only while the Job is in a slot. At ×3 its tile says "MAXED" and "CLICK TO SPEED UP".
- When it clears, it pays its normal raw passings, and **passings × (multiplier − 1)** as bonus passings, on a line of their own. No card or tree unlock raises that bonus.
- While its passings are an estimate, the bonus shown is one too.
- **On the board:** a gold tile whose glow, shine and multiplier grow with the meter. A hit shows the bonus it gained, beside the multiplier. At each third of the meter the multiplier jumps in size. At ×3 a gold band crosses the board: "×3 GOLDEN". When it clears, a gold stamp shows its multiplier and bonus.
- **On a phone** the board doesn't switch for it. A gold star on a tab shows where it is.

---

## 5. Rework

### 5.1 Which Job, and when
- 5 to 7 are planned a year, in weeks 14 to 44, never in a month's first week, and between 5% and 45% of the way through the week.
- It takes a Job that cleared earlier in the same month and has been settled on a Friday, so a closed month never changes.
- More work means better odds: its weight is its Construction workdays + 1 for each housing *(Balance)*. The same Job can't rise twice in a year.

### 5.2 The fight
- The Job climbs out of a crack in the board in 0.55 seconds. It can be hit from the first moment; its clock starts once it is up.
- **20 hits.** Every hit counts as one, at every speed and with any upgrade.
- **The time depends on the week it rises:** 20 seconds in week 14, going down in a straight line to 14 seconds in week 44, in whole seconds *(Balance)*. The message and the screen reader text give the real number.
- It drifts in straight lines at 270 px a second on a desktop and 170 on a phone, and turns a random way on each hit. After every 4th hit it dashes to a far part of the board in 0.32 seconds, and can't be hit on the way.
- It stays over the board's columns, whole, also when the page is scrolled or resized. In a low column (a 320×640 phone) it is smaller and moves sideways. About 14 px around its edge still count as a hit.
- The week keeps running, and its end waits for the fight.
- **While the board can't be seen the fight stands still:** pause, a popup, the phone's perk sheet, another browser tab. On a phone a Rework also waits for the perk sheet to close before it rises, until 95% of the week has passed.
- In the last 6 seconds its eyes and clock turn red.

### 5.3 How it ends
- **Cleared:** the passings are kept. Stamp: "LAID TO REST".
- **Missed:** it drops back into its crack, then the stamp lands: "IT GOT AWAY". The passings settled for that Job are lost, on a line of their own in that Friday's settlement ("Rework missed").
- The month and year totals, the quarter budget, Over Goal, and cards that ask whether the month's goal was met use the net number. Every other card uses what really cleared that week.
- A week's total can go below 0 and is then shown in red. Month and year totals and the budget stay at 0 or more.
- **The Job returns in the first week of the next month,** in Capacity Engineering, on top of that week's arrivals: a normal Job with the same number, passings and full work. Its tile says "returned", with a small bone. It can't become an Escalation or a Golden Job.

### 5.4 Not a send-back
A send-back is an unfinished Job that an issue returns to Design or Permitting. Player text never calls that a "rework".

---

## 6. Bands, stamps, keyboard and reduced motion

- Bands stand still for about a second. Stamps are never skipped or cut short: a popup makes one wait, or start again after it, and two play one after the other. A stamp that was still waiting is lost if the page is reloaded.
- Escalation and Golden tiles are buttons, like every Job tile: Enter or Space hits, and holding the key doesn't repeat.
- A Rework is announced to screen readers, doesn't take the focus and is the next Tab stop. **R** hits it from anywhere on the board, one hit a press; not with Ctrl, Cmd or Alt, in a text field, under a popup, or for 300 ms after a phone's tab switch.
- **Reduced motion:** no shaking, sparks, flying pieces, shine, drift or crack. A Rework appears in place and stays still, and still needs its 20 hits. Bands and stamps fade.

---

## 7. Everything else

- **Forecast** shows a coming Escalation or Rework for the week it covers, but not a Golden Job.
- **Stats** count Escalations met and cleared, Golden Jobs and their bonus, Reworks met, cleared and missed, and the passings lost to them.
- **The week report** has a line each for the Escalation bonus, the Golden bonus and a missed Rework.
- **Saves:** version 10. A Special Job survives a reload as it was, paused; a Rework keeps its hits and its time. A save from before 19.0 gets Special Jobs for the weeks still to come.
- **Test options:** `?special=escalation`, `golden` or `rework` brings one as soon as it can (week 1; week 2 for a Rework), and `?special=0` switches all three off. `?issue=` wins over a special week: its issue keeps the week, and the Special Job moves to the next free one.

---

## 8. Simulation

`node tests/sim-special.js`: Year 1 on 200 seeds, two autoplay players (400 years a column), without the tech tree. "None" never clicks. "Distracted" clicks 4 times a second, half of the time on Special Jobs, a quarter on other Jobs and a quarter not at all, and needs 0.6 seconds to find a Rework after it rises and after each dash. "Steady" clicks 4 times a second all year and needs 0.4 seconds. "Off" is the same clicking without Special Jobs.

| Year 1 | None | None, off | Distracted | Distracted, off | Steady | Steady, off |
|---|---|---|---|---|---|---|
| Escalations beaten, weeks 1–16 | 0% | – | 99% | – | 100% | – |
| weeks 17–32 | 0% | – | 88% | – | 100% | – |
| weeks 33–48 | 0% | – | 47% | – | 100% | – |
| Golden Job multiplier when it clears | ×1.51 | – | ×2.22 | – | ×2.77 | – |
| Reworks missed | 100% | – | 0% | – | 0% | – |
| Raw passings | 55,115 | 55,307 | 55,722 | 55,834 | 56,162 | 56,051 |
| Bonus passings | 15,460 | 15,047 | 18,676 | 15,695 | 19,904 | 15,822 |
| Years won | 60.0% | 62.5% | 65.3% | 65.5% | 68.5% | 69.0% |
| Issues | 20.4 | 27.3 | 20.3 | 27.2 | 20.4 | 27.5 |

- A distracted player who also looks away from a Rework half of the time misses 46% of them.
- "Distracted" was played with the HP numbers above. "None" and "Steady" were played with a trial of ×0.9 to ×1.2; they beat none and all of the Escalations with it.
- That trial brought the distracted player to 88 / 73 / 50% of Escalations, but in a play test it was too hard early in the year, so the numbers went back to ×0.65 and ×1.25.
- The share of years won is left as it is for the Balance pass.
