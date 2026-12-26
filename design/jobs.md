# Jobs: made first, revealed by the milestones (Build 20)

All numbers are invented for the game and marked *(Balance)*.

## 1. The idea

A Job is complete before it reaches any milestone. The milestones uncover it:

| When | What the player learns |
| --- | --- |
| Arrives in Capacity Engineering | Passings only. The number is exact, so "est" goes away. |
| Design is half done | How many housings |
| Design is finished | Aerial, underground or both for each housing, the work needed, and the permits |
| Permitting, Construction, Activation | Nothing new. The drawing fills in as work is done. |

Being sent back to Design by an issue never hides what is already known. A Job that returns after a missed Rework is fully known.

## 2. How a year is made

- The seed and the year number make the year, so Year 2 differs from Year 1.
- Number of Jobs and their arrival times: as in 19.0.
- **Year 1's scheduled Jobs add up to 46,500 passings**, within rounding; each later year's to 26% more (46,500, then 58,590, then 73,823; 23.5% in 22.0, 25% in 21.0). A later year has 12% more scheduled Jobs than the one before *(21.0)*. The seed decides the sizes, the mix and the busy months, never the total.
- Year character, drawn once a year: `big` 0 to 1, `swing` 0 to 1, `wave` 0 to 12 months.
- Housings, by weight: 1: 65, 2: 24 x m, 3: 9 x m, 4: 2 x m, with m = 0.7 to 1.3 from `big`.
- Passings per housing: log-normal, mean 105, sigma 0.75 / 0.45 / 0.33 / 0.30 for 1 / 2 / 3 / 4 housings, kept within 12 to 420.
- Busy months: x (1 + s x sin((week / 48 x 2 + wave / 6) x pi)), s = 0.05 to 0.35 from `swing`; after week 40, s x 0.3.
- Then all Jobs are scaled by one factor to reach the year's total. At least 8 passings a Job.
- A Job's passings are split over its housings, each 0.8 to 1.2 of an even share.
- Reserve intake Jobs: 70% one housing, 30% two; 80 to 150 passings a housing. Starter Jobs: 57 to 133 a housing, work x0.7 as today.

## 3. Aerial and underground

- Per Job: 35% all aerial, 35% all underground, 30% mixed. In a mixed Job each housing is aerial, underground or both, evenly; a mixed Job with one housing is both.
- `ug` per housing: 0 aerial, 0.5 both, 1 underground.
- There are no "underground years". A share per Area comes later with Areas, so keep the 35 / 35 / 30 in config.

## 4. Hidden load

A hidden number per housing that only sets times. **It is never shown or named to the player, in any tile, tooltip, note, stat or label.** Call it `load` in the code.

- 12% of Jobs: 0 on every housing.
- Otherwise passings / 13 x (0.6 to 1.4), rounded, 1 to 24.

## 5. What Design finds

Per housing, with big = min(1, passings / 260):

- Fiber: 16% (36% when the Job has 2+ housings) + 30% x big
- Coax: 10% + 45% x big
- Pedestals: 62%, only when it is at least partly underground and its load is above 0

## 6. Permits

Collected in this order, the first three kept:

| Permit | When |
| --- | --- |
| Bore | An underground housing has fiber or coax: 90% |
| Vault or Pedestals | A housing has pedestal work: Vault 25%, else Pedestals |
| Overlash | An aerial housing has fiber or coax: 90% |
| Power supply | Any aerial housing: 20% |
| Traffic plan | 20% |
| Bus stop | 7% |
| Streetcar line | 5% |

- 25% of Jobs are on private property and need none, whatever was found.
- With no permits, the details say why: "private property" or "nothing to dig or string". These Jobs skip Permitting, as today.
- About 63% of Jobs need at least one.

## 7. Work

- Capacity Engineering and Design: as in 19.0.
- Permitting: the 19.0 range x 0.62 x (1 + 0.35 for each permit after the first).
- Construction, per housing: the 19.0 range x (1 + 0.5 x ug) x (0.5 + 0.5 x min(2.4, passings / 100)) x (0.5 + 0.64 fiber + 0.4 coax + 0.28 pedestals) x **0.938**. The 0.938 is the main difficulty dial.
- Activation, per housing: 0.16 + 0.05 x load.

## 8. Clicks

- A click is worth 5x what it was: `workDaysPerClickAt1x` 0.002 becomes 0.01. Automatic clicks use the same value. Escalation HP, the Golden meter and Rework hits do not change.
- **A press counts when it lands**, not when it is let go (mouse, touch, every finger), as Rework already does. The click event after a press is ignored. Keyboard presses work as before. A finger that slides a little and a second thumb must both count.
- Long press for details, swiping between columns, dragging queued tiles and the popup press guard keep working.

## 9. Perks and upgrades before the housings are known

In **Capacity Engineering and Design only**, everything that asks for a Job's housings asks for its passings instead:

- **Small Jobs:** 150 passings or fewer (was: single-housing)
- **Big Jobs:** over 150 passings (was: multi-housing)
- "Smallest first" sorts by passings.

This covers cards, tree upgrades, sign-off pay, queue rules and all their wording. Permitting, Construction and Activation keep housings.

## 10. The tile

- Rows: ID and passings; the name in full; the drawing; the work bar(s); hub on the left and status on the right.
- **The drawing** is 26 px high with one cell per housing. In Construction and Activation each cell sits exactly over that housing's bar.
  - Not known: a ground line and one dashed "?" box.
  - Housings known: one whole dashed box per housing (12 px, close to the "?" box), standing just above the ground line, all four sides in sight *(21.0)*.
  - Aerial: a line on two poles with the box on it. Underground: a dashed line below the ground with the box on it.
  - Both: one box, on the pole line. The dashed line below the ground stays, and a thin line runs from the pole line down the right-hand pole, through the ground line, to the dashed line. No box below the ground.
  - **One box per housing, always**, so the boxes can be counted.
  - The gap between two housings is 6 px, the same gap as between their work bars and right above it, and no line crosses it. In a narrow cell the poles stand closer together.
  - Construction and Activation: the box fills while worked on and again when done; Activation's done colour is the Activation colour.
- Status words: Not designed / Drawing / 3 housings / the first permit and how many more ("Bore +2") / Aerial, Underground or Mixed / Queue #1. Issue still comes first.
- A small float marks each reveal, centred on the tile: "3 housings", then "Mixed, 2 permits" or "Aerial, no permit".
- Escalation and Golden tiles get the drawing too, between the name and the HP or multiplier, in their own colours. It replaces their row of dots. With two housings or more in Construction or Activation, their work bars take the full width under the word WORK, so each stands under its housing.
- All normal tiles are the same height in every milestone. Nothing is cut off, truncated or shrunk, down to 320 px wide.
- On short phones the queue pile must not cover an Escalation's HP.
- Tooltips and screen reader labels never give away what is not known yet.

## 11. Saves

A run saved in 19.0 keeps its Jobs, and its year keeps the old Job rules to the end; the new rules start with its next year. Old Jobs without this data show the old row of dots. Clicks are worth the new value at once.

## 12. Not in this step

A way to bring in a Job when Capacity Engineering is empty: built in 21.0 as a tech tree unlock (section 14).

## 13. Balance target

Year 1, goal unchanged at 53,900: a player who clicks some of the time wins about 75%, one who never clicks about 45%. No seed should be lost before it starts.

Measured on seeds 1 to 200 with the good player and the factor at 0.938 (`node tests/sim-jobs.js`): 81.5% of the years won clicking distracted, 41.5% without clicks. The two aims pull against each other: 0.94 gives 79.0% and 38.0%, 0.93 gives 84.0% and 46.0% (chance alone moves each by about 3 points).

**Decided for 20.0:** the factor stays 0.938.

## 14. The "Bring in a Job" pad *(21.0)*

Unlocked in the tech tree: Capacity Engineering, line A's side branch, **Intake Calls** (4 levels) and **Standing Intake** (1 level). All numbers in `config.intakePad`.

- **When it shows:** in Capacity Engineering, in place of the open slots, while the week is running and no Job is in that milestone, working or queued. Not while paused or while an issue is open. Only in a year on the new Job rules.
- **Clicks:** 10 bring in one Job, at once. Clicks already made are kept when a Job arrives by itself, at the week's end and into the next year. A press counts when it lands, with every finger; Enter and Space work, and the focus goes on to the new Job.
- **How many** (by Intake Calls' level): 1 every other week, 1 a week, 3 every two weeks, 2 a week. The stretches are counted from Week 1 (Weeks 1 and 2, 3 and 4, ...), so a quarter close is always between two. Jobs not brought in are lost at the end of their stretch.
- **What it says:** "2 left this week", or "1 left, this week or next" in the first week of a two-week stretch. With none left: "All caught up. No more extra Jobs this week". On a phone the CAP tab has a "+" while it can bring one in.
- **Standing Intake** fills an empty pad in one workday of game time while it is open and has a Job left. Auto-clickers never fill it.
- **Its Jobs** follow the reserve intake sizes (section 2), from a random stream of their own (`rng.intake`), with their own numbers from Job-45001 on. They never become Special Jobs and never come back as a Rework. So the year's scheduled Jobs, their numbers and the Special Jobs' weeks are the same with and without the pad. Which milestone an issue hits still goes by the Jobs on the board, as after any other choice the player makes.
- **Year stats** count them on their own row.
