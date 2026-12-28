# Idle PM: economy design

Agreed in design chat, Dec 5, 2026. This is the reference for the economy build (Build 12). Numbers marked *(Balance)* are starting points to tune in roadmap step 5, not final values.

---

## 1. Two currencies

| Currency | What it does | Where it comes from |
|---|---|---|
| **Raw passings** | Wins or loses the year (goal 53,900 in year 1). Also decides month MET/MISSED, tokens and the catch-up target. | Cleared Jobs, as now. |
| **Bonus passings** | Spent on the tech tree. **Never** counts towards any goal. | Month-end payout, cards, tree unlocks, Risky wins, Escalations cleared in time and Golden Jobs (19.0). |

- "Goal credit" is removed. Everything that used to add goal credit now pays **bonus passings** instead. Month MET/MISSED now uses raw passings, like everything else.
- The board's reserved **Surplus counter** space becomes the **Bonus counter**.

### Bonus sources

1. **Month-end payout:** raw passings over that month's base goal, 1:1. For example, beat the month by 800 and get 800 bonus. Those raw passings still count towards the year.
2. **Quarterly budget** (Build 13.0): every quarter close (weeks 12, 24, 36, 48) pays **3% of that quarter's raw passings**, whether or not any goal was met. The recap's month banner shows "Quarterly budget +X". `config.tree.quarterBudget` *(Balance)*. The Fiscal Close card Quarter Close (section 11) pays its 5% on top.
3. **Drops during play:** cards, tree unlocks and Risky wins (see the milestone sections), plus Special Jobs since 19.0 (`special-jobs.md`): 500 for an Escalation cleared in time, and a Golden Job's passings × (multiplier − 1).

### Spending: quarter close

- A **tech tree screen** opens at each quarter close: after weeks 12, 24, 36 and 48. Week 48's screen is also the year-end screen.
- Between closes, the Tech tree button opens the tree **view-only**.
- **No respec.** Purchases are locked in.

### Carry-over

- Within a Project, the tech tree and any unspent bonus carry over between years.
- Perks (equipped cards) reset at the start of each year, followed by an opening draft.
- A missed year ends the Project, and the tree and bonus bank are lost with it. Crystals and the Career layer are designed later.

### Future prestige ideas

- Keep one or more hand cards from year to year: a candidate permanent unlock for the Crystals/Career layer.
  - **Kept cards take regular hand slots.** They are not extra slots: the hand is always 6. A kept card fills one of the six at the start of the year, and the opening draft and later drafts fill the rest (or replace it) as usual. *(Settled in 15.1.)*

### Goal growth

- Next year's goal = **last goal × 1.15**, rounded to 10, however far the year was beaten *(21.0; until then × 1.3 plus half of the overshoot)*.
  - 53,900, then **61,990**, then **71,290**.
- Monthly base goals scale by the same factor, keeping their shape.
- More work comes in as well: each year has **12% more scheduled Jobs** than the last, and their passings grow by a value for each year *(24.0)*: **18%** into Year 2, **21%** into Year 3 and **24%** into every later year (26% every year in 23.0, 23.5% in 22.0, 25% in 21.0): 46,500, then 54,870, then 66,393. A run under way keeps its year and grows by these from the next one. Sizes keep the same spread, so small Jobs still come.
- *(Balance)* All of them: `config.years` (`passingsGrowth` is the list: into Year 2, into Year 3, every year after).

**Measured in 22.0, with holding** (`node tests/sim-years.js --clickers=distracted,holding`, seeds 1 to 200, the good player, a held click worth half a click, 23.5% more passings a year). Both click 4 times a second when they click. The holding player is the distracted one who buys the way to Intake Calls, then to Steady Hand, and in 60% of the spells holds a normal Job when there is no Special Job to click; while holding, only the first press is a real click. Won out of the years started, average raw passings:

| Year | Goal | Clicking only | Average | With holding | Average |
|---|---|---|---|---|---|
| 1 | 53,900 | 177 of 200 (88.5%) | 57,509 | 190 of 200 (95.0%) | 58,224 |
| 2 | 61,990 | 114 of 177 (64.4%) | 63,915 | 168 of 190 (88.4%) | 66,000 |
| 3 | 71,290 | 51 of 114 (44.7%) | 71,261 | 123 of 168 (73.2%) | 74,367 |
| 4 | 81,980 | 18 of 51 (35.3%) | 80,907 | 75 of 123 (61.0%) | 83,834 |
| 5 | 94,280 | 4 of 18 (22.2%) | 90,285 | 27 of 75 (36.0%) | 92,641 |

The aims: with holding about 75% in Year 2 and 65% in Year 3; clicking only at least 60 and 45%. No single growth meets all four; **23.5%** misses by the least in all (200 seeds each, Year 2 / Year 3):

| Growth | Clicking only | With holding |
|---|---|---|
| 22% | 57.6 / 30.4% | 83.7 / 62.3% |
| 23% | 65.5 / 37.9% | 87.4 / 71.1% |
| **23.5%** | 64.4 / 44.7% | 88.4 / 73.2% |
| 24% | 64.4 / 49.1% | 90.0 / 77.2% |

The holding player's lead in Year 1 is not from holding: on the 180 seeds where Steady Hand came at the year's last close or later, it still won 170 against 157. It buys other upgrades, and its dice fall differently.

*(22.0, when Steady Hand sat on line A; since 23.0 it is 1,000 + 990 + 1,630 = **3,620**, below.)* Steady Hand's first level costs 2,700, with what it needs 1,000 + 990 + 1,630 + 2,700 = **6,320**. The bank at Year 1's first three closes, in the middle, before buying: 3,962, 3,042 and 3,026 (going for the pad first). Going straight for Steady Hand it is bought at the first close on 16 of 200 seeds, the second on 94, the third on 79, the fourth on 9; after the pad (the player in the table) it was bought in Year 1 on 136 of 200 seeds: at the second close on 2, the third on 18, the fourth on 116.

**Release 23.0, final numbers** (seeds 1 to 200, "automation first" as described below, 26% growth, Next in Line at a fixed 2,500, Tool Trailer at 3%). Won out of started, beside the aims:

| | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| Aim | 80% | 70% | 60% |
| **Automation first** | 175 of 200 (87.5%) | 109 of 175 (62.3%) | 73 of 109 (67.0%) |

How simulations are run: at the lowest priority on no more than half of the CPU cores, never beside the browser flows, 60 seeds to explore and 200 for a final check.

**The owner's way of playing, measured before the release** (23.5% growth where nothing else is said, Next in Line at 2,500 × 1.1 per level owned; seeds 1 to 200, Next in Line at 2,500, Tool Trailer at 3%). "Automation first" now taps like the game's owner, and **win-rate targets (about 80 / 70 / 60%) are measured on this version**: 4 taps a second, for 75% of the time with no auto-clicker, in even steps down to 25% with all five on; Special Jobs and Reworks get the time the clicking-only player gives them; with Steady Hand it holds a normal Job in half of the time it isn't tapping (`OWNER` in `tests/autoplay.js`). It buys the five auto-clickers, Steady Hand, Next in Line, then for its bottleneck. The version of the table further down is `automation-v1`. Won out of started:

| Player | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| **Automation first** | 175 of 200 (87.5%) | 97 of 175 (55.4%) | 44 of 97 (45.4%) |
| The same, 3 taps a second | 155 of 200 (77.5%) | 79 of 155 (51.0%) | 26 of 79 (32.9%) |
| The same, 21% yearly growth | 175 of 200 (87.5%) | 86 of 175 (49.1%) | 28 of 86 (32.6%) |
| The same, 26% yearly growth | 175 of 200 (87.5%) | 106 of 175 (60.6%) | 67 of 106 (63.2%) |
| Automation first, first version | 185 of 200 (92.5%) | 154 of 185 (83.2%) | 110 of 154 (71.4%) |
| Clicking only | 177 of 200 (88.5%) | 114 of 177 (64.4%) | 51 of 114 (44.7%) |
| Capacity Engineering first | 171 of 200 (85.5%) | 138 of 171 (80.7%) | 110 of 138 (79.7%) |
| Design first | 165 of 200 (82.5%) | 124 of 165 (75.2%) | 87 of 124 (70.2%) |
| Permitting first | 160 of 200 (80.0%) | 116 of 160 (72.5%) | 75 of 116 (64.7%) |
| Construction first | 192 of 200 (96.0%) | 187 of 192 (97.4%) | 163 of 187 (87.2%) |
| Activation first | 163 of 200 (81.5%) | 121 of 163 (74.2%) | 87 of 121 (71.9%) |

- Tool Trailer at 3% took about 160 raw passings off Construction's Year 1 lead: 707 over Capacity Engineering (868 before), about 1,340 to 1,450 over the others. It is the best board on 132 seeds (141 before), Capacity Engineering on 63, Design on 4, Activation on 1.
- Work taken off by automation first's clicks, workdays a year (automatic / held / real): Year 1 22.0 / 0 / 96.2 (19 / 0 / 81%), Year 2 50.3 / 9.4 / 45.2 (48 / 9 / 43%), Year 3 55.6 / 19.0 / 42.1 (48 / 16 / 36%).
- It buys Steady Hand mostly at Year 2's first three closes (150 of 200 seeds; 10 in Year 1), and Next in Line two or three closes later, most often at the end of Year 2. By then it owns 11 upgrades, so Next in Line cost about 7,130 (since then its price is fixed).
- What would close the gap in Years 2 and 3 (same seeds, tried on a copy, **not in the game**): never buying Next in Line 87.5 / 58.3 / 53.9%; auto-clickers at 0.35 clicks a second per level instead of 0.25, 90.0 / 56.1 / 50.5%; yearly growth of 29%, 87.5 / 71.4 / 80.0%.

**Release 24.0, final numbers** (seeds 1 to 200; abilities as in `design/big-abilities.md`, the first at 1,400; growth 18% / 21% / 24%). Won out of started, beside the aims:

| | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| Aim | 78 to 94% (no growth, only watched) | 70% (62 to 78) | 60% (52 to 68) |
| **Automation first** | 180 of 200 (90.0%) | 130 of 180 (72.2%) | 82 of 130 (63.1%) |

- **Year 4** (60 seeds, 25 games reach it): 19 of 25 (76.0%) at 24%. Only reported, not tuned.
- How the values were found, 60 seeds (Year 2 from 54 wins of Year 1, Year 3 from the 36 wins of Year 2): Year 2 at 18%: 66.7%. Year 3 at 17 / 18 / 19 / 20 / 21 / 22 / 23%: 52.8 / 50.0 / 52.8 / 63.9 / 69.4 / 75.0 / 83.3%. The pass before had come out 9 points lower on 200 seeds than on 60 in Year 3, so 21% was taken.
- **"Automation first" since 24.0** (tree `auto`): two auto-clickers, then the first ability on its commonest bottleneck's board, then the other three auto-clickers, Steady Hand, Next in Line, then for its bottleneck. The old order (all five auto-clickers first) is `auto-robots`; the same without any ability is `auto-plain`.
- **An early ability is clearly better** than finishing the auto-clickers first (60 seeds, measured in the pass before: growth 18% / 17% / 17%, Spare Crew's Jobs worked on to their end, Redesign +50%):

| Buying order | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| Two auto-clickers, ability, three more (`auto`) | 55 of 60 (91.7%) | 38 of 55 (69.1%) | 22 of 38 (57.9%) |
| Five auto-clickers, then the ability (`auto-robots`) | 53 of 60 (88.3%) | 23 of 53 (43.4%) | 12 of 23 (52.2%) |
| No ability (`auto-plain`) | 53 of 60 (88.3%) | 20 of 53 (37.7%) | 7 of 20 (35.0%) |

- The first ability comes in Year 1 on 163 of the 200 seeds (Q2 15, Q3 45, Q4 103), in Year 2 on 21, never on 16; Spare Crew 130 times, Reroute 54. Fired a year: 0.4 / 3.9 / 4.1 times.

What one use is worth in Year 2 (`tests/sim-abilities.js`, method below; 60 seeds, 53 games in Year 2, still at 26% growth; the player is `auto-plain`), before and after this pass. Raw passings over the 12 weeks that follow, ± the 95% range; bonus: the bonus passings that come in more in the same weeks (a month over its goal pays them, Pre-Submittal Meeting too).

| Ability | Before | After | ± | Bonus |
|---|---|---|---|---|
| *First, aim 250 to 600* | | | | |
| Spare Crew | 1,138 | **759** | 144 | 451 |
| Forecast | 28 | **367** | 103 | 245 |
| Reroute | 48 | **342** | 121 | 214 |
| Re-Splice | -3 | **341** | 57 | 196 |
| Pre-Submittal Meeting | 37 | **55** | 67 | 483 |
| *Middle, rescues* | | | | |
| Second Look | 324 | 324 | 101 | 238 |
| Rollback | 233 | 233 | 90 | 49 |
| Escalate | 222 | 222 | 102 | 156 |
| Emergency Locate | 208 | 208 | 87 | 73 |
| Fast Resubmit | 5 | **147** | 74 | -36 |
| *Deep, aim 500 to 900* | | | | |
| Night Shift | 891 | 891 | 162 | 595 |
| Launch Party | 827 | 827 | 59 | 540 |
| Node Split | 319 | **645** | 115 | 375 |
| Blanket Permit | -3 | **611** | 123 | 382 |
| Redesign | 412 | **487** | 82 | 257 |

- Adjusted after the first measurement: Reroute's Construction work from half to a quarter (203 to 342).
- **Spare Crew:** when its extra crews went on with every Job they had started, any length was worth about 1,000 (996 at 2 workdays). Since they go home it is worth 849 ± 158 at 3 workdays and 759 ± 144 at 2, the shortest tried (the middle one of the 106 uses: 573). Its aim was then 350 to 650.
- Spare Crew and Redesign (+65%) were measured again for the release, at 18% growth into Year 2; the others stand from the pass before.

**Abilities as first built (24.0), 60 seeds, "automation first" of then (`auto-robots`; without: `auto-plain`), 26% growth, 2,400 for a first ability.** The same player and seeds, once without abilities and once buying the first ability on its commonest bottleneck's board after the five auto-clickers (`tests/sim-years.js`). Won out of started:

| | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| Aim | 80% | 70% | 60% |
| Without abilities | 53 of 60 (88.3%) | 33 of 53 (62.3%) | 24 of 33 (72.7%) |
| With abilities | 53 of 60 (88.3%) | 34 of 53 (64.2%) | 32 of 34 (94.1%) |

The first ability comes in Year 2 for 27 of the 60 and in Year 3 for 8 more; 25 runs end without one. It is Spare Crew 30 times and Reroute 5. Fired a year: 0.0 / 0.5 / 3.9.

What one use is worth in Year 2 (`tests/sim-abilities.js`: the same game twice from the moment of the use, with and without it; raw passings gained over the 12 weeks that follow; up to two uses in each of the 53 games that reach Year 2; ± is the 95% range). Bonus passings and work clicked off are not counted.

| Ability | Worth | ± | | Ability | Worth | ± |
|---|---|---|---|---|---|---|
| Spare Crew | 1,138 | 213 | | Emergency Locate | 208 | 87 |
| Night Shift | 891 | 162 | | Reroute | 48 | 96 |
| Launch Party | 827 | 59 | | Pre-Submittal Meeting | 37 | 58 |
| Redesign | 412 | 98 | | Forecast | 28 | 82 |
| Second Look | 324 | 101 | | Fast Resubmit | 5 | 67 |
| Node Split | 319 | 104 | | Re-Splice | -3 | 46 |
| Rollback | 233 | 90 | | Blanket Permit | -3 | 69 |
| Escalate | 222 | 102 | | | | |

The six at the bottom can't be told from nothing: they move Jobs on faster in milestones that are not what holds this player's year back.

**Openings, first measured for 23.0** (Tool Trailer still at 4%, Next in Line at 20,250; automation first is `automation-v1`). Seeds 1 to 200, 23.5% growth, holding on line D; the command is at the top of `tests/sim-years.js`. "Automation first" buys the first level of all five auto-clickers, the milestone that was the bottleneck most often first; then Steady Hand; then the cheapest upgrade that speeds up the bottleneck. It clicks exactly like the clicking-only player, and in 60% of the spells that one does nothing it holds a normal Job. The board players click like the clicking-only one, buy the cheapest work upgrades of one board in Year 1 (none of line D, so that they compare with automation), then for the bottleneck. Won out of started:

| Player | Year 1 | Year 2 | Year 3 | All three |
|---|---|---|---|---|
| **Automation first** | 185 of 200 (92.5%) | 155 of 185 (83.8%) | 114 of 155 (73.5%) | 114 |
| Clicking only | 177 of 200 (88.5%) | 114 of 177 (64.4%) | 51 of 114 (44.7%) | 51 |
| Capacity Engineering first | 171 of 200 (85.5%) | 143 of 171 (83.6%) | 119 of 143 (83.2%) | 119 |
| Design first | 165 of 200 (82.5%) | 127 of 165 (77.0%) | 97 of 127 (76.4%) | 97 |
| Permitting first | 160 of 200 (80.0%) | 122 of 160 (76.3%) | 84 of 122 (68.9%) | 84 |
| Construction first | 196 of 200 (98.0%) | 193 of 196 (98.5%) | 171 of 193 (88.6%) | 171 |
| Activation first | 163 of 200 (81.5%) | 124 of 163 (76.1%) | 87 of 124 (70.2%) | 87 |

- Construction is the best opening board: the most raw passings in Year 1 on 141 of 200 seeds (Capacity Engineering on 56, Design on 3), 868 more than Capacity Engineering on average and about 1,500 more than the other three.
- Automation is second of the six on average: 591 raw passings behind Construction in Year 1, 277 ahead of Capacity Engineering, about 900 to 1,000 ahead of the rest.
- It buys its first auto-clicker at Year 1's first close on 183 of 200 seeds, and Steady Hand mostly at Year 2's first or second close (134 seeds; in Year 1 on 13).
- Work taken off by its clicks, workdays a year: Year 1 real 130.4, automatic 22.2, held 0; Year 2 real 134.6, automatic 50.5, held 4.7. (Automatic counts Crew Check-In's clicks too, about 5 a year.)

**Measured in 21.0** (25% growth; `node tests/sim-years.js`, seeds 1 to 200, the good player buying upgrades, Intake Calls first). Years won out of the years started, average raw passings:

| Year | Goal | Clicking distracted | Average | No clicks | Average |
|---|---|---|---|---|---|
| 1 | 53,900 | 177 of 200 (88.5%) | 57,509 | 85 of 200 (42.5%) | 53,149 |
| 2 | 61,990 | 122 of 177 (68.9%) | 64,310 | 22 of 85 (25.9%) | 59,229 |
| 3 | 71,290 | 69 of 122 (56.6%) | 72,518 | 4 of 22 (18.2%) | 66,468 |
| 4 | 81,980 | 36 of 69 (52.2%) | 82,687 | 1 of 4 | 80,777 |
| 5 | 94,280 | 13 of 36 (36.1%) | 92,705 | 0 of 1 | 80,224 |

The aims for the distracted player are 80, 70 and 60% in Years 1 to 3, each within 5 points. With 20% more passings a year, Years 2 and 3 came to 52.0 and 28.3%; 24% gives 64.4 and 49.1%, so it is **25%**. Year 1 is above its aim because of the pad (about 15 extra Jobs): the same player without going for it wins 81.5%. **Decided for 21.0:** Year 1's 88.5% stays, as the reward for going for the pad early, and the passings growth stays at 25%.

At the first quarter close this player has 3,854 bonus passings in the middle (2,960 to 4,940 for the middle half); the way to Intake Calls costs 3,620 and is in the bank on 122 of 200 seeds.

### Tokens

- Reroll and upgrade tokens: +1 at month close when the month's raw passings are strictly above the base goal. A reroll costs 1, an upgrade 2.
- **The token bank limit** is 3. Long-Range Plan raises it to 5 (+1 a level) and pays +1 token at every quarter close. Friends at City Hall pays +1 at a month close beaten by 10% or more (2 points less a level). Tokens never exceed the limit: a token earned with the bank full is lost. Every token counter shows the limit ("3 / 5"). *(16.0)*
- Design Lead's free rerolls (month-close drafts) cost nothing and are lost when the draft ends; Permit Lead's upgrades raise two tiers and from level 2 may cost nothing. *(16.0)*

### Reserved card *(16.0)*

- Construction Manager keeps one draft card in its **one reserve slot**, on top of the draft's pick (once a month; twice at level 2). It waits there, doing nothing, until a later draft takes it as that draft's pick.
- **Carry-over:** a reserved card **never expires**: it stays through month closes, quarter closes and the year end (perks reset; the reserve does not), and it is saved with the run. Replacing it sends the old card back to the draw pool.

---

## 2. Tech tree rules

Each milestone has its own **plant map**, styled like an HFC plant map. Redrawn in Build 15.0 (design chat, Dec 7, 2026; the spec is `design/tree-v2.md`, the screen and maps are `design/tech-tree.md`).

### Pieces and shapes

The design names on the left are ours only; the game never shows them (see "Player-facing words").

| Piece (design name) | Shape in the diagrams | Rules |
|---|---|---|
| Fiber node | ▭ start node, ports A, B (left corners) and C, D (right corners) | The first unlock of a milestone. All five are open from the start and cheap. **3 levels:** each level after the first adds **+1** to the level cap of every upgrade it feeds *(Balance)*. |
| Tap | ○ circle, □ square, ⬡ hexagon | An **upgrade** with levels. **The shape is the level cap** before any triangle: circle **2**, square **4**, hexagon **8**. |
| Amplifier | ▷ triangle | Bought once. Raises the level cap of every upgrade **after** it by **+3**, up to the next triangle or the end of its line, never before it *(Balance)*. Some also give an ability or a slot. |
| Splitter | ┬ | Not an unlock: the point where line B forks into branch 1 and branch 2. |
| Terminator | ◎ end (a bullseye) | The capstone of a line or a branch: an upgrade with **cap 2**, raised by the triangle before it. Level 1 is its effect; each further level adds its step (below). |

- **Node-fed:** the upgrades on each line before its first triangle (eight per map).
- **Level caps add up:** a hexagon after an owned triangle caps at 8 + 3 = 11; Templates with the node at level 3 caps at 2 + 2 = 4.
- **Order:** an unlock needs the one before it on its line (level 1 for an upgrade). Every line's first unlock needs the node at level 1.

### The shape pattern

The same pattern on every milestone's map:

| Line | Pattern (▷ = triangle, ◎ = end) |
|---|---|
| Line A | ○ circle, □ square, ▷, ⬡ hexagon, ○ circle, ▷, ◎ |
| Line B | □ square, ○ circle, ▷, then a split: **branch 1** ⬡ hexagon, ▷, ◎ · **branch 2** □ square, ◎ |
| Line C | ⬡ hexagon, ○ circle, ▷, □ square, ▷, ◎ |
| Line D | ○ circle, □ square, ▷, ⬡ hexagon, ◎ (the auto-clicker line) |

Line A's second triangle used to hold the auto-clicker. Since Build 15.0 it is a plain triangle with a new name (Capacity Planner, CAD Station, Permit Clerk, Crew Dispatch, Cutover Desk), and the auto-clicker is line D's circle, under its old name.

### Splits never re-join

After the split on line B, each branch is its own line with its own end.

- **Unlock order:** both branches need the triangle just before the split.
- **Raises:** that triangle raises **both** branches, up to the next triangle or end on each (branch 1's hexagon; branch 2's square and its end). Branch 1's own triangle raises only branch 1's end.

### Line D: the auto-clicker *(Balance)*

| Shape | Effect |
|---|---|
| ○ | Turns the milestone's auto-clicker on: **0.25 clicks a second per level** at slow speed (game time). It clicks the oldest active Job in the milestone, each click worth a player's click (with that milestone's click upgrades). Fractions carry over, so 0.25 is a click every four seconds. |
| □ | Auto-clicks worth **+15% per level** |
| ▷ | +3 to the caps after it; the auto-clicker **also clicks the second-oldest** active Job |
| ⬡ | **+0.15 clicks a second per level** |
| ◎ | Level 1: clicks **every** active Job in the milestone; each further level: auto-clicks +20% |

The ticking icon by the milestone's name shows it is running; its tooltip gives the rate, the weight and which Jobs it clicks. No hover is needed, so it works the same on a phone.

**15.1: Crew Check-In auto-clicks too.** The perk no longer needs a hover (hovering a Job does nothing special any more). It follows up on the oldest active Job in its milestone (Construction) automatically, at its rate (1 / 1.25 / 2 / 2.5 a second at C / B / A / S, game time), with the same stopwatch. With line D owned in that milestone it is still one stopwatch: the rates add up, and the line's weight and targets (second-oldest, every Job) apply to all of its clicks. Every automatic click shows the time-off number over its Job, like a player's click; clicks landing on one Job within about 0.4 s merge into one bigger number.

### End levels *(Balance)*

Level 1 is the end's effect. The ten draft, token and perk ends (*16.0*) were built in Build 16; `design/tree-v2.md` section 3 has their level 1 effects and the rules across them.

| Milestone | End | Each further level |
|---|---|---|
| Capacity Engineering | Capacity Lead *(16.0)* | L2: 5 cards; after that +10% chance a draft card rolls one tier higher |
| | Risk Register | Payout +50% |
| | Post-Mortem | That issue costs 10 points less (40%, 30%…, never below 10%) |
| | Long-Range Plan *(16.0)* | Token bank +1 |
| Design | Design Lead *(16.0)* | +1 free reroll at each quarter close |
| | Design Review Board | Payout +50% |
| | Contingency Route | Design Risky losses add 15% less work |
| | Design Standards *(16.0)* | Design perks +5% (15.1: no longer a perk slot) |
| Permitting | Permit Lead *(16.0)* | 15% chance an upgrade uses no token |
| | Resubmittal Record | Payout +50% |
| | Paperless Filing | Any Design redo is 15% faster (Issues v2: whatever sent the Job back) |
| | Friends at City Hall *(16.0)* | The threshold drops 2 points (8%, 6%…) |
| Construction | Construction Manager *(16.0)* | L2: twice a month; after that 20% chance the reserved card rises a tier |
| | Zero Incident Record | Both payouts +50% |
| | Standby Crew | Construction issues 3% less likely |
| | Ribbon Cutting *(16.0)* | Week card effects +10% |
| Activation | Activation Lead *(16.0)* | S odds +1 point |
| | Five Nines | Payout +50% |
| | Standing Window | Activation issues 3% less likely |
| | Fiscal Close Champion *(16.0)* | Fiscal Close card payouts +10% |
| Every milestone | Line D's end | Auto-clicks +20% |

"Payout +50%" applies to all of that end's bonus payouts (Risky wins, and Zero Incident Record's clean month and Five Nines's perfect month).

### Size

**27 unlocks per milestone, 135 in total:** the node, 7 on line A, 8 on line B (3 before the split, 3 in branch 1, 2 in branch 2), 6 on line C and 5 on line D. The tab counts read "x / 27". Capacity Engineering *(21.0)* and Construction *(22.0)* have two more on a side branch, of line A and (since 23.0) of line D: 29 each, 139 in total.

### Line colours and names

| Part | Colour | Dashes |
|---|---|---|
| Line A | blue `#5AB8FF` | long `9 5` |
| Line B | amber `#FFB547` (token `tree-amber`) | dash-dot `12 4 2 4` |
| Line C | light violet `#B79BFF` (`brand-light`) | short `5 4` |
| Line D | silver `#D6CEF5` | dot-dash `2 4 8 4` |
| Node | brand violet `#9B7BFF` (`brand`) | |

Lines are never drawn solid. Every milestone uses the same colours and dashes by line. Line names, shown as "A · THROUGHPUT":

| Milestone | Line A | Line B | Line C | Line D |
|---|---|---|---|---|
| Capacity Engineering | Throughput | Forecasting | Delivery | Autopilot |
| Design | Drafting | Walkout | Delivery | Plotting |
| Permitting | Filing | Plan Check | City Hall | Bots |
| Construction | Crews | Locates | Closeout | Dispatch |
| Activation | Cut Night | Light Levels | Turn-Up | Provisioning |

### Player-facing words

The game never shows the words tap, amplifier, splitter, terminator, fiber node, leg, span, end of line or plant map, nor the shape names. Those are our design names only. (Unlock names such as Node Split Program are fine.)

- In the game, say **upgrade**, **level**, **level cap**, the line name and the unlock name.
- For example: "Raises the level cap of the 2 upgrades after it by 3." The details panel's row reads "Raises: Single-Drop Path, Queue Sweep"; for the node, "Raises: the first upgrades on every line".

### Scope and abilities

- **Scope:**
  - Every unlock affects **only its own milestone**.
  - Capacity Engineering and Design come before a Job's housings are known, so their unlocks go by its passings (Small and Big Jobs, `design/jobs.md` section 9).
  - The exceptions are ends that change drafts, perk slots or tokens, because those aren't tied to a milestone.
- **Abilities** (`design/abilities.md`):
  - Since 24.0 they are big moments (`design/big-abilities.md`): every one recharges in 12 weeks *(Balance)*.
  - **At most 3 can be ready at once:** the player picks which 3 to equip, at a quarter close.
  - They appear as buttons on the dock. On a phone, 3 fit with no tray.

### Costs (`src/config.js` `tree`) *(Balance)*

The price of the next step, in bonus passings, with *n* = the levels already owned anywhere in the tree (every upgrade, node and end level and every triangle counts once) and *p* = the position along the line from the node (0-based; branch positions continue after the split):

- **The 15 ability triangles have a fixed price** *(24.0, Balance)*, by the same rule as Next in Line: **1,400** for the first on a board, **7,000** for the middle one, **9,000** for the deep one. It does not rise with other upgrades and makes none dearer; the triangle still raises the caps after it. With everything before them, and nothing else bought, about 5,000 / 16,000 / 27,000. Every number of an ability is in `src/abilitynumbers.js`.
- Node, level *L* + 1: **1,000 × 3^L × 1.1^n**.
- Upgrade, level *L* + 1: **900 × 1.5^p × 1.6^L × 1.1^n**.
- Triangle: **4 ×** the level-1 price at its position (**900 × 1.5^p × 1.1^n**).
- End, level *L* + 1: **10 ×** the level-1 price at its position, then **× 1.6** per further level, like any upgrade.
- Every price is rounded to 10.
- The 1.1^n term means each purchase makes the next a little dearer, so a player does not sweep up every cheap first step at once. The runaway it causes in long games is in the Balance backlog. Next in Line stands outside it *(23.0)*: a fixed 2,500, not counted in n.
- Checked with `tests/tree-costs.js` (10 seeds, the `good` autoplay player buying the cheapest affordable unlock at each quarter close, preferring lines it has started) against about one unlock per close and two at the first two. See `design/tech-tree.md` "Costs".

### When it opens, and what is kept

- **At each quarter close** (after weeks 12, 24, 36, 48), after the week report and draft (the next week is ready, not started). At week 48 it opens from the year result of a **passed** year, before Start Year 2.
- **Between closes**, the Tech tree button opens it **view-only**: the primary button is disabled and reads "Opens at Q<n> close (week <w>)"; the details still work.
- **Kept:** the tree is the Project's. It carries over between years with the bonus bank. A missed year ends the Project, and a New Project starts with an empty tree and bank.
- **Layouts:** each milestone's map has its own drawing, centred on the node: Capacity Engineering four corners, Design a staircase, Permitting a fan, Construction a street grid, Activation a U-turn, each with its own phone layout. See `design/tech-tree.md`.
- **Saves from Build 14** are redrawn on load: unlocks keep their ids, levels over a new cap are refunded to the bank at the price of buying them back (Build 14 saves don't record what each level cost), and an owned auto-clicker triangle becomes the renamed triangle plus line D's circle at level 2. See `design/tech-tree.md` section 3.
- **Built in 16.0:** the ten draft, token and perk ends (Capacity Lead, Long-Range Plan, Design Lead, Design Standards, Permit Lead, Friends at City Hall, Construction Manager, Ribbon Cutting, Activation Lead, Fiscal Close Champion), bought like every other end. Before 16.0 they said "Coming in the next update".

---

## 3. Cards

**Built in release 17.0 (cards v2); the reference is now [`design/cards-v2.md`](cards-v2.md).** It holds the pool (185 families: 35 per milestone, 23 year perks and 12 week cards each, plus 10 Fiscal Close cards; 27 ★ cards), the rules every card follows, the draft rules (★ weight 1/3, the previous draft's cards ×0.25, at most 2 from one milestone, at most one Fiscal Close card), the Ready, tag and counter rules, and every card's final C/B/A/S values. The 165-card plan that stood here (Dec 5, 2026) grew to 185 in the cards v2 design chat: the single-housing lanes and the other 16.3 cards were kept as cards rather than moved into the tree.

---

## 4. Issues and Risky

**Since release 18.0 the rules and the 84 issues are in `issues-v2.md`.** Where this section differs, that file is right.

- **Risky odds go down, rewards go up:**
  - The better result's chance drops from ~62% to about **40–45%** *(Balance)*.
  - A Risky **win** is bigger than now and also **pays bonus passings**.
  - A Risky **loss** is a bit worse than now.
- **Safe** stays a fixed, known penalty with no roll. Some cards make Safe pay (Paper Trail).
- **Crew no-show:** the Risky option gets a real downside. It no longer just moves the delay onto another Job.
- **Win/loss animation:** a **permit stamp** slams down, green **APPROVED** or red **DENIED**. It also has a quick version for reduced motion.
- Tree and card odds bonuses can stack high (for example CE: Calculated Risk + Second Opinion + Rubber Stamp). *(Balance)*: cap the total win chance, around 80%.

---

## 5. Clicking

- Clicks count in **game time**, so every speed is worth the same. This fixes clicks being worth 5× more at 1×.
- The **starting click value is lowered**, so click upgrades from the tree and cards feel noticeable without getting out of hand *(Balance)*.
- Each milestone has a click tap, a click card and an auto-clicker amplifier.
- Holding Enter on a Job tile must not repeat clicks (ignore key repeat). This is fixed in release 11.3.

---

## 6. Capacity Engineering

### Plant map

```
[▭] Capacity Desk  (3 levels; ports A B C D)
 │
 ├─ THROUGHPUT   ○ Load Study Templates ─┬─ □ Desk Follow-Ups ─ ▷ Second Analyst ─ ⬡ Single-Drop Path ─ ○ Queue Sweep ─ ▷ Capacity Planner ─ ◎ Capacity Lead
 │                                       └─ □ Intake Calls ─ ◎ Standing Intake
 │
 ├─ FORECASTING  □ Survey Margin ─ ○ Data Hygiene ─ ▷ Utilization Dashboard ─┬─ 1 ⬡ Calculated Risk ─ ▷ War Room ─ ◎ Risk Register
 │                                                                           └─ 2 □ Lessons Learned ─ ◎ Post-Mortem
 │
 ├─ DELIVERY     ⬡ Closeout Push ─ ○ Sign-off Pay ─ ▷ Hub Batching ─ □ Headroom ─ ▷ Node Split Program ─ ◎ Long-Range Plan
 │
 └─ AUTOPILOT    ○ Desk Autopilot ─ □ Macro Library ─ ▷ Second Monitor ─ ⬡ Batch Queries ─ ◎ Lights-Out Desk
```

| Unlock | Effect |
|---|---|
| ▭ Capacity Desk | Opens the CE map. CE +5% speed. Levels 2 and 3: +1 to the level cap of the first upgrades on every line (1,000, then ×3 a level). |
| ○ Load Study Templates | CE +4% speed per level |
| □ Desk Follow-Ups | Clicks on CE Jobs +10% per level |
| □ Intake Calls *(21.0)* | The "Bring in a Job" pad: 10 clicks bring an extra Job into an empty CE. Level 1: 1 every other week; 2: 1 a week; 3: 3 every two weeks; 4: 2 a week. Never more levels. |
| ◎ Standing Intake *(21.0)* | The pad fills by itself in about a workday; clicks still help. One level. |
| ▷ Second Analyst | +1 permanent CE slot |
| ⬡ Single-Drop Path | Small Jobs (150 passings or fewer; Build 20, by housings before) +6% faster in CE per level |
| ○ Queue Sweep | Jobs that waited 1+ day in the CE queue +8% faster per level |
| ▷ Capacity Planner | **Renamed in Build 15.0** (it was Desk Autopilot, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Capacity Lead | Drafts offer 4 cards instead of 3 |
| □ Survey Margin | Issue-added CE work −8% per level |
| ○ Data Hygiene | CE issues 4% less likely per level |
| ▷ Utilization Dashboard | **Ability: Forecast** (every 12 weeks): no issue hits any milestone for 2 weeks |
| ⬡ Calculated Risk | CE Risky win chance +3% per level |
| ▷ War Room | **Ability: Escalate** (every 12 weeks): an open issue on any milestone is settled as its Risky win, bonus included |
| ◎ Risk Register | Every CE Risky win pays bonus passings |
| □ Lessons Learned | After a CE Risky loss, the next CE Job is +10% faster per level |
| ◎ Post-Mortem | **New in Build 13 (branch 2's own end).** After a CE Risky loss, the next CE issue costs half |
| ⬡ Closeout Push | The last 20% of each Job's CE work goes +8% faster per level |
| ○ Sign-off Pay | Bonus passings per Big Job (over 150 passings) finishing CE, once per Job, more per level |
| ▷ Hub Batching | Same-hub Jobs in the CE queue line up back to back. The second needs 10% less CE work. |
| □ Headroom | Jobs finishing CE deliver +1% raw passings per level |
| ▷ Node Split Program | **Ability: Node Split** (every 12 weeks): every Job in CE splits into two, each with full passings |
| ◎ Long-Range Plan | Token bank holds 5 instead of 3, plus 1 free token at each quarter close |
| ○ Desk Autopilot | **Line D.** Turns on Tally, the Capacity Engineering auto-clicker: 0.25 clicks a second per level at slow speed, faster at the faster speeds. It clicks the oldest active Capacity Engineering Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Macro Library | Capacity Engineering auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Second Monitor | The Capacity Engineering auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Batch Queries | The Capacity Engineering auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Lights-Out Desk | The Capacity Engineering auto-clicker clicks every active Capacity Engineering Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Utilization Dashboard, War Room, Node Split Program (`design/abilities.md`) and the auto-clicker line D. The ends Capacity Lead and Long-Range Plan came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

### Cards

Capacity Engineering's 35 cards (23 year perks, 12 week cards) and their final values are in [`design/cards-v2.md`](cards-v2.md) section 6.

---

## 7. Design

### Plant map

```
[▭] Drafting Table  (3 levels; ports A B C D)
 │
 ├─ DRAFTING  ○ CAD Templates ─ □ Hotkeys ─ ▷ Second Drafter ─ ⬡ Simple Route Path ─ ○ Block Library ─ ▷ CAD Station ─ ◎ Design Lead
 │
 ├─ WALKOUT   □ Walkout Notes ─ ○ Easement Check ─ ▷ Right-of-Way Desk ─┬─ 1 ⬡ Calculated Risk ─ ▷ Peer Review ─ ◎ Design Review Board
 │                                                                      └─ 2 □ Passing Protection ─ ◎ Contingency Route
 │
 ├─ DELIVERY  ⬡ Plot Review ─ ○ Approval Pay ─ ▷ Typical Section ─ □ Efficient Route ─ ▷ Value Engineering ─ ◎ Design Standards
 │
 └─ PLOTTING  ○ Batch Plot ─ □ Script Library ─ ▷ Second Plotter ─ ⬡ Plot Spooler ─ ◎ Overnight Plotting
```

| Unlock | Effect |
|---|---|
| ▭ Drafting Table | Opens the Design map. Design +5% speed. Levels 2 and 3: +1 to the level cap of the first upgrades on every line (1,000, then ×3 a level). |
| ○ CAD Templates | Design +4% speed per level |
| □ Hotkeys | Clicks on Design Jobs +10% per level |
| ▷ Second Drafter | +1 permanent Design slot |
| ⬡ Simple Route Path | Small Jobs (150 passings or fewer) +6% faster in Design per level |
| ○ Block Library | Big Jobs (over 150 passings) +5% faster in Design per level |
| ▷ CAD Station | **Renamed in Build 15.0** (it was Batch Plot, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Design Lead | One free reroll at each month close (no token used) |
| □ Walkout Notes | Issue-added Design work −8% per level |
| ○ Easement Check | Design issues 4% less likely per level |
| ▷ Right-of-Way Desk | **Ability: Reroute** (every 12 weeks): every Job in Design skips Permitting and goes straight to Construction |
| ⬡ Calculated Risk | Design Risky win chance +3% per level |
| ▷ Peer Review | **Ability: Second Look** (every 12 weeks): a lost Risky roll on any milestone turns into a win |
| ◎ Design Review Board | Design Risky wins pay bonus. Three wins in a row pay double. |
| □ Passing Protection | Design Risky losses that cost passings cost 3% less per level |
| ◎ Contingency Route | **New in Build 13 (branch 2's own end).** Design Risky losses never cost passings |
| ⬡ Plot Review | The last 20% of each Job's Design work goes +8% faster per level |
| ○ Approval Pay | Bonus per Big Job (over 150 passings) finishing Design, once per Job |
| ▷ Typical Section | Each Design Job after the first in a week needs 2% less work, up to 10% |
| □ Efficient Route | Jobs finishing Design deliver +1% raw passings per level |
| ▷ Value Engineering | **Ability: Redesign** (every 12 weeks): every Job in Design gets +65% passings |
| ◎ Design Standards | Design perks +10%; each further level +5% *(Balance; 15.1: it no longer gives a perk slot; built in 16.0)* |
| ○ Batch Plot | **Line D.** Turns on Dot, the Design auto-clicker: 0.25 clicks a second per level at slow speed, faster at the faster speeds. It clicks the oldest active Design Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Script Library | Design auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Second Plotter | The Design auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Plot Spooler | The Design auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Overnight Plotting | The Design auto-clicker clicks every active Design Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Right-of-Way Desk, Peer Review, Value Engineering (`design/abilities.md`) and the auto-clicker line D. The ends Design Lead and Design Standards came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

### Cards

Design's 35 cards (23 year perks, 12 week cards) and their final values are in [`design/cards-v2.md`](cards-v2.md) section 7.

---

## 8. Permitting

### Plant map

```
[▭] Permit Counter  (3 levels; ports A B C D)
 │
 ├─ FILING      ○ Form Library ─ □ Status Calls ─ ▷ Second Permit Tech ─ ⬡ Over-the-Counter Path ─ ○ Bundled Submittal ─ ▷ Permit Clerk ─ ◎ Permit Lead
 │
 ├─ PLAN CHECK  □ Pre-Check ─ ○ Complete Packets ─ ▷ Plan Checker Liaison ─┬─ 1 ⬡ Calculated Risk ─ ▷ Revision Desk ─ ◎ Resubmittal Record
 │                                                                         └─ 2 □ Saved Progress ─ ◎ Paperless Filing
 │
 ├─ CITY HALL   ⬡ Final Review ─ ○ Issued Pay ─ ▷ Standing Permit ─ □ Wider Scope ─ ▷ Master Agreement ─ ◎ Friends at City Hall
 │
 └─ BOTS        ○ Status Bot ─ □ Form Autofill ─ ▷ Second Bot ─ ⬡ Portal Sync ─ ◎ Auto-Filing
```

| Unlock | Effect |
|---|---|
| ▭ Permit Counter | Opens the Permitting map. Permitting +5% speed. Levels 2 and 3: +1 to the level cap of the first upgrades on every line (1,000, then ×3 a level). |
| ○ Form Library | Permitting +4% speed per level |
| □ Status Calls | Clicks on Permitting Jobs +10% per level |
| ▷ Second Permit Tech | +1 permanent Permitting slot |
| ⬡ Over-the-Counter Path | Single-housing Jobs +6% faster in Permitting per level |
| ○ Bundled Submittal | A Job starting Permitting after a same-hub Job needs 4% less work per level |
| ▷ Permit Clerk | **Renamed in Build 15.0** (it was Status Bot, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Permit Lead | Upgrade tokens raise a card two tiers instead of one |
| □ Pre-Check | Issue-added Permitting work −8% per level |
| ○ Complete Packets | Permitting issues 4% less likely per level |
| ▷ Plan Checker Liaison | **Ability: Pre-Submittal Meeting** (every 12 weeks): every Job in Permitting is approved on the spot |
| ⬡ Calculated Risk | Permitting Risky win chance +3% per level |
| ▷ Revision Desk | **Ability: Fast Resubmit** (every 12 weeks): every Job that was sent back returns to where it was |
| ◎ Resubmittal Record | Permitting Risky wins pay bonus. Losses pay a quarter as much. |
| □ Saved Progress | A Job sent back from Permitting keeps 10% of its Permitting progress per level |
| ◎ Paperless Filing | **New in Build 13 (branch 2's own end).** Jobs sent back from Permitting keep all their Permitting progress |
| ⬡ Final Review | The last 20% of each Job's Permitting work goes +8% faster per level |
| ○ Issued Pay | Bonus per multi-housing Job finishing Permitting, once per Job |
| ▷ Standing Permit | Every 3rd Job from the same hub needs 25% less Permitting work |
| □ Wider Scope | Jobs finishing Permitting deliver +1% raw passings per level |
| ▷ Master Agreement | **Ability: Blanket Permit** (every 12 weeks): Jobs pass straight through Permitting for a week |
| ◎ Friends at City Hall | +1 extra token at any month close that beat its goal by 10% or more |
| ○ Status Bot | **Line D.** Turns on Stamp, the Permitting auto-clicker: 0.25 clicks a second per level at slow speed, faster at the faster speeds. It clicks the oldest active Permitting Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Form Autofill | Permitting auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Second Bot | The Permitting auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Portal Sync | The Permitting auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Auto-Filing | The Permitting auto-clicker clicks every active Permitting Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Plan Checker Liaison, Revision Desk, Master Agreement (`design/abilities.md`) and the auto-clicker line D. The ends Permit Lead and Friends at City Hall came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

### Cards

Permitting's 35 cards (23 year perks, 12 week cards) and their final values are in [`design/cards-v2.md`](cards-v2.md) section 8.

---

## 9. Construction

Construction works per housing, so many effects act on single housings.

### Plant map

```
[▭] Laydown Yard  (3 levels; ports A B C D)
 │
 ├─ CREWS     ○ Tool Trailer ─ □ Foreman Calls ─ ▷ Second Crew Truck ─ ⬡ Single-Drop Crew ─ ○ Crew Coordination ─ ▷ Crew Dispatch ─ ◎ Construction Manager
 │
 ├─ LOCATES   □ Pothole First ─ ○ Locate Tickets ─ ▷ Spare Crew ─┬─ 1 ⬡ Calculated Risk ─ ▷ Utility Coordinator ─ ◎ Zero Incident Record
 │                                                               └─ 2 □ Backup Crew ─ ◎ Standby Crew
 │
 ├─ CLOSEOUT  ⬡ Punch List ─ ○ Build Pay ─ ▷ Mobilized Crew ─ □ Extra Drops ─ ▷ Night Shift ─ ◎ Ribbon Cutting
 │
 └─ DISPATCH  ○ Check-In Radio ─┬─ □ Crew App ─ ▷ Dispatch Board ─ ⬡ GPS Tracking ─ ◎ Self-Dispatch
                                └─ □ Steady Hand ─ ◎ Next in Line
```

| Unlock | Effect |
|---|---|
| ▭ Laydown Yard | Opens the Construction map. Construction +5% speed. Levels 2 and 3: +1 to the level cap of the first upgrades on every line (1,000, then ×3 a level). |
| ○ Tool Trailer | Construction +3% speed per level *(23.0; 4% before, as on the other maps)* |
| □ Foreman Calls | Clicks on Construction Jobs +10% per level |
| □ Steady Hand *(22.0; on line D since 23.0)* | Hold a working Job, in any milestone, to keep clicking it: 2, 3, 4, then 5 times a second. A held click counts for half a click and only speeds up the Job: no HP, no Golden multiplier, no Rework, no pad. Never more levels. |
| ◎ Next in Line *(22.0; on line D since 23.0)* | When the Job you are holding leaves the milestone, the hold moves on to the next working Job there. One level, always 2,500. |
| ▷ Second Crew Truck | +1 permanent Construction slot |
| ⬡ Single-Drop Crew | Single-housing Jobs +6% faster in Construction per level |
| ○ Crew Coordination | Jobs with 3+ housings +5% faster in Construction per level |
| ▷ Crew Dispatch | **Renamed in Build 15.0** (it was Check-In Radio, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Construction Manager | Once a month, keep one draft card in reserve to take in a later draft |
| □ Pothole First | Issue-added Construction work −8% per level |
| ○ Locate Tickets | Construction issues 4% less likely per level |
| ▷ Spare Crew | **Ability: Spare Crew** (every 12 weeks): for 2 workdays, crews work on every Job in Construction at once, even the queue; then the extra crews go home |
| ⬡ Calculated Risk | Construction Risky win chance +3% per level |
| ▷ Utility Coordinator | **Ability: Emergency Locate** (every 12 weeks): clears every slowdown, stop, lost slot and all issue-added work on the board |
| ◎ Zero Incident Record | Construction Risky wins pay bonus. A month with no Construction issue pays a large bonus. |
| □ Backup Crew | Crew no-show delays −10% per level |
| ◎ Standby Crew | **New in Build 13 (branch 2's own end).** "Crew no-show" never costs anything |
| ⬡ Punch List | The last 20% of each housing's work goes +8% faster per level |
| ○ Build Pay | Bonus per multi-housing Job finishing Construction, once per Job |
| ▷ Mobilized Crew | When a housing finishes, the same Job's next housing builds 10% faster |
| □ Extra Drops | Jobs finishing Construction deliver +1% raw passings per level |
| ▷ Night Shift | **Ability: Night Shift** (every 12 weeks): Construction works at three times the speed for a week |
| ◎ Ribbon Cutting | Week cards last two weeks |
| ○ Check-In Radio | **Line D.** Turns on Rivet, the Construction auto-clicker: 0.25 clicks a second per level at slow speed, faster at the faster speeds. It clicks the oldest active Construction Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Crew App | Construction auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Dispatch Board | The Construction auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ GPS Tracking | The Construction auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Self-Dispatch | The Construction auto-clicker clicks every active Construction Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Spare Crew, Utility Coordinator, Night Shift (`design/abilities.md`) and the auto-clicker line D. The ends Construction Manager and Ribbon Cutting came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

### Cards

Construction's 35 cards (23 year perks, 12 week cards) and their final values are in [`design/cards-v2.md`](cards-v2.md) section 9.

---

## 10. Activation

Activation is where Jobs clear and are scored, so raw-passing effects here pay out at once.

### Plant map

```
[▭] Cut Window  (3 levels; ports A B C D)
 │
 ├─ CUT NIGHT     ○ Splice Kits ─ □ Bridge Calls ─ ▷ Second Splice Crew ─ ⬡ Quick Cut Path ─ ○ Same-Hub Cut ─ ▷ Cutover Desk ─ ◎ Activation Lead
 │
 ├─ LIGHT LEVELS  □ Clean Connectors ─ ○ Pre-Sweep ─ ▷ Light Meter ─┬─ 1 ⬡ Calculated Risk ─ ▷ NOC Liaison ─ ◎ Five Nines
 │                                                                  └─ 2 □ Window Buffer ─ ◎ Standing Window
 │
 ├─ TURN-UP       ⬡ Final Sweep ─ ○ Turn-Up Pay ─ ▷ Cutover Batch ─ □ Subscriber Count ─ ▷ Launch Party ─ ◎ Fiscal Close Champion
 │
 └─ PROVISIONING  ○ Auto-Provisioning ─ □ Config Templates ─ ▷ Provisioning Server ─ ⬡ Bulk Turn-Up ─ ◎ Zero-Touch Turn-Up
```

| Unlock | Effect |
|---|---|
| ▭ Cut Window | Opens the Activation map. Activation +5% speed. Levels 2 and 3: +1 to the level cap of the first upgrades on every line (1,000, then ×3 a level). |
| ○ Splice Kits | Activation +4% speed per level |
| □ Bridge Calls | Clicks on Activation Jobs +10% per level |
| ▷ Second Splice Crew | +1 permanent Activation slot |
| ⬡ Quick Cut Path | Single-housing Jobs +6% faster in Activation per level |
| ○ Same-Hub Cut | A Job starting Activation after a same-hub Job needs 4% less work per level |
| ▷ Cutover Desk | **Renamed in Build 15.0** (it was Auto-Provisioning, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Activation Lead | S-tier odds in drafts doubled (3% → 6%) |
| □ Clean Connectors | Issue-added Activation work −8% per level |
| ○ Pre-Sweep | Activation issues 4% less likely per level |
| ▷ Light Meter | **Ability: Re-Splice** (every 12 weeks): every Job in Activation finishes on the spot |
| ⬡ Calculated Risk | Activation Risky win chance +3% per level |
| ▷ NOC Liaison | **Ability: Rollback** (every 12 weeks): undoes every bad thing the last issue did |
| ◎ Five Nines | Activation Risky wins pay bonus. A month where every Activation Risky roll won pays double. |
| □ Window Buffer | Slot losses from a missed maintenance window are 15% shorter per level (Issues v2: at most 6 levels, 90%; a 7th in an old save is refunded at its plain price) |
| ◎ Standing Window | **New in Build 13 (branch 2's own end).** "Maintenance window missed" never costs a slot |
| ⬡ Final Sweep | The last 20% of each Job's Activation work goes +8% faster per level |
| ○ Turn-Up Pay | Bonus per multi-housing Job finishing Activation, once per Job |
| ▷ Cutover Batch | When 2+ Jobs clear on the same workday, each pays bonus worth 5% of its passings |
| □ Subscriber Count | Jobs clearing deliver +1% raw passings per level |
| ▷ Launch Party | **Ability: Launch Party** (every 12 weeks): Jobs that clear in the next week deliver +50% raw passings |
| ◎ Fiscal Close Champion | Every month-close draft includes one Fiscal Close card |
| ○ Auto-Provisioning | **Line D.** Turns on Blink, the Activation auto-clicker: 0.25 clicks a second per level at slow speed, faster at the faster speeds. It clicks the oldest active Activation Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Config Templates | Activation auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Provisioning Server | The Activation auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Bulk Turn-Up | The Activation auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Zero-Touch Turn-Up | The Activation auto-clicker clicks every active Activation Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Light Meter, NOC Liaison, Launch Party (`design/abilities.md`) and the auto-clicker line D. The ends Activation Lead and Fiscal Close Champion came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

### Cards

Activation's 35 cards (23 year perks, 12 week cards) and their final values are in [`design/cards-v2.md`](cards-v2.md) section 10.

---

## 11. Fiscal Close cards (10)

Scoring cards that turn good weeks and months into bonus passings; no tier, a permanent perk slot, never raw passings. The ten cards, their final rules and how Fiscal Close Champion and Audit Proof boost them are in [`design/cards-v2.md`](cards-v2.md) section 11.

---

## 12. Proposed build order

1. **Release 11.3, small fixes:**
   - Design Approval Bonus double-pay.
   - Holding Enter repeating clicks.
   - Stale "tokens start with one" comment in `src/config.js`.
   - The out-of-date PerkCard preview in `design/components/`.
2. **Build 12.0, currencies:**
   - Bonus passings replace goal credit, and month MET uses raw.
   - Month-end payout and Bonus counter.
   - Clicks in game time with a lower base value.
   - Goal growth between years.
   - Save migration from Build 11 (bumps `SV.BUILD`).
3. **Build 13.0, tech tree:**
   - Mockups first (`ArtBoards/R6-Tree.dc.html`, `R6-Tree-Phone.dc.html`), then the build spec `design/tech-tree.md`.
   - Engine: the five maps as data, level caps by shape and triangles, spans across the split, unlock order, costs, buying with bonus passings, every passive effect.
   - Quarter-close screen and view-only tree; save migration from Build 12 (empty tree, bank kept).
   - Deferred to the next update: abilities and the 3-ability limit, auto-clickers, and the draft, token and perk ends.
4. **Build 14.0, abilities:** the 15 abilities, the 3-slot picker, dock buttons and keys 1-3, the ability card on an issue and the offer on a lost roll, per-Job tracking of issue-added work, the 5 auto-clickers, and each week's issue planned a week ahead (so Forecast is exact); save migration from Build 13 (`design/abilities.md`).
5. **Build 15.0, tech tree rework** (done; `design/tree-v2.md`, `design/tech-tree.md`): four lines from a centred node, line D auto-clickers, caps by shape, node and end levels; save migration from Build 14. **Next:** the ten draft, token and perk ends (Round 9 mockups first; levels in `design/tree-v2.md` section 3).
6. **Release 17.0, cards v2** (done; `design/cards-v2.md`): the 185-card pool, the new draft rules, Ready cards and "in effect now" tags; save migration from Build 16 (Build 17).
7. **Issues (done, release 18.0):** 84 issues, new Risky odds and bonus passings, send-backs, covered issues (`issues-v2.md`).

Then roadmap step 5, Balance, tunes everything marked *(Balance)*.
