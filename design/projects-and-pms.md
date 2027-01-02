# Project lengths, PMs and achievements

Design settled in the design chat on Dec 27, 2026. It replaces the Dec 6 character draft (`characters/characters.md`) and its portraits. Numbers marked *(Balance)* are first guesses.

**Reference:** `mockup/index.html` (open it in a browser; it runs from disk). It uses the game's own stylesheet, frames and fonts over pictures of the real board. Every record, score and progress number in it is a made-up sample. The strip along the bottom is for testing only and is never built. Where the mockup and the game's design system disagree, the design system wins.

## Release plan

| Release | What |
| --- | --- |
| 25.0 | Project lengths, the New Project length screen, Project complete, the permanent record |
| 26.0 | PMs, part one: choosing one, the rules every PM follows, Dana, Theo and Jules, all ten portraits, the unlocks and their progress |
| 26.1 | PMs, part two: Hank, Priya, Rosalind, Mina, Vic, Gordon and Peg can be played |
| 27.0 | Achievements: the screen, PM records, stars and gold frames, the notices when one is earned |

The PMs were split in two: 26.0 shows all ten, and three can be played; from 26.1 on all ten can.

## 1. Project lengths

| Length | Shown as | Ends when |
| --- | --- | --- |
| 1 year | Easy | Its year is passed (complete) or missed |
| 3 years | Medium | Three years passed in a row (complete), or any year missed |
| 5 years | Hard | Five years passed in a row (complete), or any year missed |
| Endless | No finish | A year is missed |

- The rules, goals and growth are the same for every length. The length is the difficulty.
- The tech tree and bonus bank last for the Project, as now.
- **Project complete:** after the last year is passed, the player can finish, or **keep going as Endless** with the same tech tree, bonus and PM. The completed Project stays completed whatever happens next.
- **A missed year ends a Project for good.** An older backup can still be loaded and played on, but nothing played in that Project after the miss completes it or raises a best result.
- **Projects begun before 25.0** are Endless, with no PM. That is how they already play.
- **Best result, one for each length**, on its card. 1, 3 and 5 years: "Not yet", the years passed ("1 of 3"), or that it has been completed. Endless: the most years passed. A Project kept going as Endless counts all of its years there. From 26.0 it also shows which PM was used.
- At the win-rate targets (80 / 70 / 60%), about 1 in 3 three-year Projects is completed, and about 1 in 8 five-year Projects if later years stay at 60%. That is intended and can change after real play.

## 2. New Project

1. The start screen's New run panel keeps its seed field. Its button says **New Project**.
2. **How long is this Project?** Four cards, like perk cards: each year is a station on the milestone line, with the gold target at the finish. Endless runs off the card and has no target.
3. **Who's running it?** (26.0) No PM, the ten PMs, and Random (one of the PMs that can be played). Locked PMs are dashed shadows. Choosing one shows what they do and the progress toward unlocking them.
4. The opening perk pick, as now.

Every step has a Back button, and so does the opening pick in Year 1. Back never loses the seed, length or PM already chosen.

## 3. The ten PMs (26.0 and 26.1)

Choosing a PM is optional. **No PM is exactly today's game**, and the balance targets go on describing it. PMs make the game easier; none may land far from the others.

**The balance aim, for every PM (26.1's seven too).** What counts is the share of seeds on which all three of Years 1 to 3 are won, against No PM played the same way on the same seeds:

- Each PM, played the way it is made for: 10 to 25 percentage points above No PM.
- Jules with a player who clicks less and less ("automation first"): not below No PM, and at most 25 points above.
- Nobody wins all three years on more than 88% of the seeds.
- **Two exceptions, accepted on Dec 30, 2026.** Gordon stays at 8 points above No PM: more interest alone hardly wins years. Hank wins 99% when he is played by hand with Construction first, because that player wins 82% with No PM already; by hand without that he is at 86%.
- Raw passings are reported, but are no aim: 1% more of them can win many more years.
- **A signature card must be noticeable in play.** If a bonus is too strong, make it happen less often instead of making it tiny. Dana's C tier is never below 8%, Jules' never below 24% with 3% a click.

Each PM has a **signature card** (it bends a rule) and a **favorite ability** (it works better for them, but must still be bought).

**Rules for every PM**

1. A PM is optional and belongs to the Project. No PM plays exactly as 25.0: same seed, same choices, same year.
2. The favorite ability's change belongs to the PM. It works whether or not the signature card is in the hand. The ability is still bought at the normal price unless its rule says otherwise.
3. The signature card comes **as well as** the opening pick, at the start of every year. It takes one of the six perk slots and never appears in drafts. It has tiers C / B / A / S and is upgraded with tokens like any perk, starting at C.
4. **The signature card keeps its tier for the whole Project.** If it is replaced, it is gone for the rest of that year and returns the next at the tier it had. A new Project starts at C. Other perks reset each year.
5. Everything the card does, its downside included, stops while it isn't in the hand.
- Nothing ever fires an ability by itself.

| PM | Signature card *(Balance)* | Favorite ability *(Balance)* | Downside |
| --- | --- | --- | --- |
| Dana Whitfield, The Generalist | All Hands: every Monday, whichever milestone is the bottleneck works 10 / 15 / 20 / 25% faster | All abilities recharge in 10 weeks, not 12 | |
| Theo Marchetti, The CAD Jockey | Macros: Dot clicks the oldest Design Job every 2 seconds from the start; automatic clicks are worth 100 / 150 / 200 / 300% more | Redesign adds 80%, not 65% | Own clicks, held ones too, are worth 25% less |
| Jules Ferreira, The Follow-Up Machine | Just Checking In: each click within 2 seconds of the last makes the next 3% stronger, up to 30 / 45 / 60 / 80% | Escalate recharges in 8 weeks, not 12 | Automatic clicks are worth 25% less |
| Hank Delacroix, The Field Walker | Double Time: a click by hand on a working Construction Job, a held one too, also hits the next working one, at 40 / 55 / 70 / 85% strength; after the last comes the first | Spare Crew lasts 3 days, not 2 | |
| Priya Venkataraman, The Spreadsheet Wizard | Pivot Table: shows which milestone next week's issue will hit and on which day, or that none is planned; all work an issue adds is 25 / 40 / 60 / 80% smaller | Forecast lasts 3 weeks, not 2 | |
| Rosalind Okonkwo, The Permit Whisperer | Good Standing: Safe choices cost 50 / 60 / 70 / 85% less (their delays, added work and durations), and every second one also approves everything in Permitting. The count starts again each year | Pre-Submittal Meeting pays 250, not 150 | |
| Mina Sato, The Cutover Lead | Jackpot: from the fourth Job cleared on the same workday, each pays 15 / 20 / 25 / 30% more raw passings than the one before | Re-Splice adds 75%, not 50% | |
| Vic Calloway, The Gambler | Double or Nothing: after a Risky win, flip a coin or keep the win. Heads, 50%: 3 / 4 / 5 / 6 times that issue's bonus, and the Job finishes its milestone. Tails: no bonus, the issue stays won | Second Look recharges in 8 weeks, not 12 | Safe costs double |
| Gordon Pruitt, The Bean Counter | Compound Interest: at each month close unspent bonus earns 9 / 12 / 15 / 18%, up to 1,000, before the tech tree opens | All abilities cost 20% less | |
| Margaret "Peg" Holloway, The Veteran | Seen It All: from Year 2 on, keeps one permanent perk from last year at its tier, as well as the opening pick; in Year 1, a second opening pick instead. 1 / 2 / 3 / 4 free rerolls a month, not carried over; the first of each month deals its cards a tier higher | Rollback recharges in 8 weeks, not 12 | |

**Open from the start:** Dana, Theo, Jules. Theo and Jules are opposites on purpose.

**Unlocked by achievements,** in any Project, with any PM or none:

| PM | Achievement | How *(Balance)* |
| --- | --- | --- |
| Hank | Boots On | Finish 14 Jobs in Construction in one week |
| Priya | Clean Month | A whole month with no issues (one called off by Forecast never came; one covered by a card did) |
| Rosalind | By the Book | Win a year with 8 or more issues taken Safe |
| Vic | Hot Streak | Win 3 Risky rolls in a row (Safe choices and abilities don't break it; a win through Second Look counts) |
| Mina | Big Night | Clear 6 Jobs on one workday, without an ability finishing them |
| Gordon | Rainy Day Fund | Have 10,000 bonus passings banked at once |
| Peg | Seen It All | Pass 3 years in one Project, of any length |

Hank's, Mina's and Gordon's targets were set on Dec 27, 2026, after measuring Year 1 (section 7). Years played in a Project after it ended with a missed year don't count for Peg.

### Portraits

- `portraits.json` holds the drawings (SVG, 240 x 240) and `portraits.css` their colours and poses. They are drawn in the robots' style: chunky shapes, straight lines, one big prop. The old `characters/` PNG portraits are not used.
- Four poses through `data-mood`: `calm`, `win`, `lose`, `go` (an ability is fired).
- They stand on graph paper with a thin outline in the PM's own colour. No filled colour behind them.
- **On the board:** beside the clock on desktop, beside the raw passings on a phone. It reacts to abilities, year results and other big moments.
- **At a year's end:** large, on a card with a stamp: YEAR PASSED, YEAR MISSED or PROJECT COMPLETE.
- With no PM, the five robots stand in.

## 4. The permanent record (25.0)

History keeps only 100 years played, so lifetime totals can't come from it. The record is kept separately, never trimmed, and goes into backups.

- One small row for each year played, for ever. Totals are always worked out from the rows and never stored, so nothing is counted twice.
- **A Project counts as played** once its first year ends, passed or missed.
- **Kept for every PM and for No PM:** Projects played and completed, years passed and played, best run, best year, raw passings, clicks by hand, held and by robots, Escalations beaten, Golden Jobs, Reworks caught, issues taken Safe, Risky rolls won and lost.
- **Older games** count for what the history can prove, as Endless with no PM. What it can't prove stays "not tracked", never zero.
- Years played with test options in the address bar are not recorded.

## 5. Achievements (27.0)

Permanent, across all Projects. Looks only, never power. Progress is recorded from 25.0 on.

A Project that had a missed year never counts as completed, and years played in it after the miss (from an older backup) don't count as years passed in that Project.

**For each PM (30).** Each earns a star on the PM's card; all three make its frame gold.
- **On the Job:** play 5 Projects as them. One counts once its first year has ended (section 4).
- **Trusted:** complete a 3-year Project as them. Other lengths don't count.
- **Signature Move** *(Balance)*:

| PM | Signature Move |
| --- | --- |
| Dana | Pass a year with at least 9 months met |
| Theo | Pass a year with fewer than 300 clicks by hand, held ones included; the robots' and Dot's don't count |
| Jules | Keep one click streak going for 2 minutes |
| Hank | Build 600 housings in one year |
| Priya | Dodge 3 issues with Forecast in one year |
| Rosalind | Pass a year with at least 8 issues taken Safe, none Risky and none settled by an ability; covered ones don't matter |
| Vic | Win 4 coin flips in a row |
| Mina | Clear 8 Jobs on one workday; Jobs finished by an ability don't count |
| Gordon | Earn 10,000 interest in one year |
| Peg | Keep the same perk for 3 years in a row and pass the third. Year 1 counts as the first, so a 3-year Project is enough |

Goals that say "pass a year" need a passed year. The others also count in a year that was missed or left.

**Projects (10):**

| Achievement | How |
| --- | --- |
| First Close | Pass your first year |
| Signed Off | Complete a 1-year Project |
| Three-Peat | Complete a 3-year Project |
| Long Haul | Complete a 5-year Project |
| Still Here | Pass 10 years in an Endless Project |
| Every Kind | Complete a 1, 3 and 5-year Project |
| Seen It All | Pass 3 years in one Project (unlocks Peg) |
| Over Delivered | Beat a year's goal by 10% |
| Flying Solo | Complete a 3-year Project with no PM |
| Full Roster | Unlock all ten PMs |

**On the board (11):**

| Achievement | How |
| --- | --- |
| Boots On, Clean Month, By the Book, Hot Streak, Big Night | The five unlocks in section 3, with the same targets (14 Jobs, a month without an issue, 8 taken Safe, 3 Risky wins, 6 Jobs) |
| Rubber Stamped | Win 50 Risky rolls in total |
| Boss Level | Beat 25 Escalations in total |
| Nothing Escapes | Complete a 3-year Project and beat every Escalation in each of its three years. A year without one is fine, but the Project needs at least one. An Escalation counts for the year it appeared in |
| Pure Gold | Take a Golden Job to its full multiplier |
| Rest in Peace | Catch 50 Reworks in total |
| Persistent | 25,000 clicks by hand in total |

**Building up (10):**

| Achievement | How |
| --- | --- |
| Rainy Day Fund | The unlock in section 3 (10,000 banked at once) |
| Big Spender | Spend 100,000 bonus in total |
| First Robot | Put a robot to work |
| Robot Parade | Have all five robots working at once |
| Big Moment | Fire one ability that reaches 20 Jobs at once |
| Full Toolbox | Use all 15 abilities at least once |
| Full Hand | Fill every perk slot |
| S-Tier | Take an S card |
| Lit Up | Own one end reward, on any board |
| Branching Out | Own 20 unlocks at once in one Project (levels don't count). It replaces Fully Built, every unlock on every board, which may return later |



## 6. Left for later

Crystals pay more for longer Projects (about x1 / x4 / x8) once they exist. Areas join the New Project steps when they are designed.

## 7. As built in 25.0

Sections 1 and 4 are built, and section 2 without its step 3. The code: `src/projects.js`, `src/record.js`, the counters in `src/stats.js`, the screens in `src/ui.js`.

**Lengths**
- A run has `length` (1, 3, 5, or 0 for Endless) and `kept: true` once a completed Project was kept going. Neither reaches the engine: the same seed and choices play the same year at every length.
- The seed is chosen before the length. The start screen, Menu and the year result ask for a seed first; "Play this seed" already has one and goes straight to the cards.
- "Same choices again" keeps the length and takes a new random seed. It still asks before it replaces the result on screen.
- Back from the Year 1 opening pick removes the run that never began from the save and from the history. If a run was replaced to get there, Back leads on to the start screen, because the screen before belonged to that run.
- A year's result shows the Project's years on the milestone line and has the length in its label. Titles: "Project complete", "Year 2 complete", "The Project ends in Year 2", and for Endless "You lasted 4 years". Endless shows four years: the latest ones.
- A length card shows the years passed: "Not yet", "1 of 3", "Completed"; Endless "4 years".
- **Passing the last year of a Project that had already ended with a missed year** (an older backup was played on) is "Year 3 complete", with the target not filled in, and says "This Project already ended with a missed year, so it doesn't count in the records." Keep going and New Project are both there.
- The mockup's strip and its sample numbers are not built. Where it differed, the game's own frame, card parts and button rules won.

**The record**
- Stored under `idlepm:record`, apart from the history, as `{ format, version, rows, moments }`. A row's fields are listed at the top of `src/record.js`.
- A row is written when a year ends. It is never replaced: not by a reload, another tab, a backup, or the same year played again from an old backup with another result. When a backup has the same year with the same result, it only fills in what was "not tracked".
- **A missed year is recognised in any order.** When another play of a recorded year had the other result, the row keeps its own result and numbers and only notes when the year was `missed` or `passed` elsewhere. What a Project has proved goes by when things happened, not by the order in which records and backups were joined: a year counts if it was passed before the Project's first miss. So a miss blocks everything after it, and a Project completed before a later replay missed a year stays completed (`proves` in `src/record.js`).
- Moments are written as they happen. Each keeps the best value of the year and the date it was reached, replaced only by a higher one; when two records are merged the higher value wins (the earlier date if they are equal). They are: the most Jobs through Construction in one week, the most cleared on one workday, the longest Risky winning streak, months with no issues, the highest bonus bank, the most Jobs one ability reached, robots at work, a full Golden Job, an S card, every perk slot filled, a board with every end reward or every unlock, and each ability used. No target is known to the record, so targets can change later. Once a year has its row, a replay of it on the same browser adds no moments.
- **Issues.** One that Forecast called off never came, so it does not count. A covered one did.
- **Risky streak.** Safe choices and issues solved by an ability neither lengthen nor break it. A win through Second Look is a win.
- **Bonus spent** in the tech tree after December closed counts for the next year.
- Damaged entries are set aside under `idlepm:record-damaged` and reported, with a button to export them; the rest is kept.

**How often each unlock happens in Year 1** (the simulated player "automation first", 60 seeds): 54 of the 60 years were won.

| Needs | Years with it | First seen (median week) | Best value: median | Middle half | Range |
| --- | --- | --- | --- | --- | --- |
| 6 Jobs finishing Construction in one week | 60 of 60 (100%) | 2 | 13 | 12 to 14 | 10 to 22 |
| A month with no issue | 42 of 60 (70%) | 24 | 1 | 0 to 2 | 0 to 3 |
| 3 Risky wins in a row | 27 of 60 (45%) | 23 | 2 | 2 to 3 | 0 to 7 |
| 4 Jobs cleared on one workday, without an ability | 60 of 60 (100%) | 8 | 5 | 5 to 6 | 4 to 8 |
| 50,000 bonus banked at once | none of 60 | - | 5,786 | 4,940 to 7,245 | 2,798 to 11,183 |

These were the first targets. The new ones for Hank (14), Mina (6) and Gordon (10,000) come from this table:

- Boots On and Big Night were free: every year had both, Boots On within the first weeks. In the same years: 14 Jobs through Construction in a week 37%, 16 Jobs 10%; 6 Jobs on one workday 48%, 7 Jobs 13%.
- Rainy Day Fund was out of reach in Year 1: a year earns 13,557 bonus on average (22,394 at most), before anything is spent. 10,000 at once: 2% (this player buys at every quarter close).
- The player does take Risky: 11.8 rolls a year, 4.8 of them won, and never fewer than 3 in a year. So the streak is a fair number. It takes Risky whenever its own estimate says so; a player who goes for a streak would get it more often.

The game itself was not changed for this. Run it again with `node tests/sim-moments.js`.

## 8. As built in 26.0

Section 2's step 3, and section 3 for Dana, Theo and Jules. **The other seven came in 26.1** (section 9): in 26.0 they were shown, their unlocks counted, and they couldn't be chosen yet. The code: `src/pms.js` (rules, numbers, texts and targets), `src/pmart.js` (the portraits), hooks in `src/engine.js`, the unlocks in `src/record.js`, the screens in `src/ui.js`. Every number of a PM is in `BALANCE` at the top of `src/pms.js`.

**The game**
- A run has `pm` (an id, or null). With a PM the game state has `pm: { id, tier, streak }`. With no PM it has nothing at all, so its years are the same as 25.0's to the last number.
- A run's PM numbers come from the release, like an ability's, not from the save.
- **Dana** uses the bottleneck of the game's own badge and follows it all Monday. With no bottleneck, and from Tuesday to Friday, her card does nothing. While it works, the bottleneck's head shows the bonus beside its slots and the card in the hand says ON. Her portrait shows "go" as each Monday starts, after a month's result if one is showing.
- **Theo:** Dot's clicks are added to what the Design auto-clicker and cards already do.
- **What a click is worth** applies to work time and an Escalation's HP. Reworks, a Golden Job's multiplier and the "Bring in a Job" pad count clicks one by one.
- **Jules' streak:** a first click starts it and adds nothing. The next one within 2 seconds is worth the usual, the third 3% more, and so on, up to the tier's limit. It counts across Jobs and milestones. Hits on a Rework and on the pad are clicks by hand too, so they raise it, though they get nothing from it. Held clicks get the bonus and keep it alive, but neither start nor raise it.
- The 2 seconds are real ones at every speed, and stand still in a pause, a popup, a report and an ability's effect, and while the board can't be seen (the phone's perk sheet, another tab). The streak is saved with the run. It is gone when a year starts and when the card is replaced.

**Choosing**
- "New Project" is two steps: 1 of 2 the length, 2 of 2 the PM. Dana is selected at first, so the step shows a card at once.
- Back never loses the seed, length or PM, however far back it goes. The Year 1 opening pick's Back leads to the PMs. With Random it comes back with the PM that was drawn.
- Unlocks are kept in the record (`pms`), for good. They are mentioned once, in the next week report or year result.
- A length card shows who ran the best Project. When several are equally good, it is the latest.

**On the board**
- The portrait stands beside the clock from 1300px wide. In a narrower window, where the longest month name leaves no room, it is first in the row of the raw passings, as on a phone.
- A pose holds for 1.5 to 2.6 seconds and waits under a popup, so a month's result is still seen after the report.

- Numbers of fast clicks by hand rise inside the Job's card, between its name and its bottom row, in up to three lanes, as a hold's do. A click that finds no free lane shows no number; it counts all the same. Since 26.1 hits on an Escalation and on a Golden Job, and the "+1" of Bring in a Job, use lanes as well.

**Balance**

100 seeds, Years 1 to 3, `tests/sim-pms.js` (section 3 has the aim). "Automation first" clicks less as robots take over; "by hand" keeps clicking.

| Player | PM | Year 1 | Year 2 | Year 3 | All three years | Against No PM | Raw passings, Years 1 / 2 / 3 |
|---|---|---|---|---|---|---|---|
| Automation first | No PM | 89 of 100 | 64 of 89 | 42 of 64 | 42% | | 56,825 / 63,846 / 72,613 |
| Automation first | Dana | 90 of 100 | 79 of 90 | 67 of 79 | 67% | +25 | 57,059 / 64,929 / 73,743 |
| Automation first | Theo | 87 of 100 | 75 of 87 | 63 of 75 | 63% | +21 | 56,694 / 65,103 / 73,889 |
| Automation first | Jules | 96 of 100 | 72 of 96 | 49 of 72 | 49% | +7 | 57,397 / 63,988 / 72,365 |
| By hand | No PM | 90 of 100 | 80 of 90 | 62 of 80 | 62% | | 57,224 / 65,073 / 73,721 |
| By hand | Jules | 97 of 100 | 90 of 97 | 80 of 90 | 80% | +18 | 58,080 / 66,006 / 75,133 |

How the numbers got there (all three years, against No PM; the first two on 60 seeds):

| Tiers C / B / A / S | Start | Round 1 | Round 2 | New shape: final |
|---|---|---|---|---|
| Dana: bottleneck faster | 8 / 12 / 16 / 20%: +53 | 3 / 5 / 7 / 9%: +32 | 2 / 3 / 4 / 5%: +19 | Mondays only, 10 / 15 / 20 / 25%: **+25** |
| Theo: automatic clicks | 25 / 40 / 55 / 75%: +7 | 50 / 80 / 110 / 150%: +7 | 100 / 150 / 200 / 300%: +21 | the same: **+21** |
| Jules: limit (by hand; automation first) | 50 / 75 / 100 / 130%: +28; +12 | 30 / 45 / 60 / 80%: +27; +17 | 16 / 24 / 32 / 40%: +11; +2 | 3% a click, not 4%, 30 / 45 / 60 / 80%: **+18**; **+7** |

- Round 2 met the aim, but its two small cards could not be felt: Dana's 2 to 5%, and a streak that was full after about four clicks. So both got a new shape. Dana's +25 is the most the aim allows: don't make her stronger.
- The simulated players never buy Redesign or Escalate: Theo's and Jules' favorite abilities are worth nothing in these numbers. Dana's shorter recharge is in hers.
- About four fifths of Theo's extra work lands in Design, while Construction is mostly the bottleneck.
- Nearly every player has the signature card at S by the end of Year 1.

## 9. As built in 26.1

All ten PMs can be played. The seven's rules are the table in section 3; every number is in `BALANCE` in `src/pms.js`, and the texts, prices and screens read it from there.

**The rules in detail**
- **Hank:** a click by hand on a working Construction Job, a held one too, also lands on the next working one in the order of the board, and from the last on the first. It is not a click of its own: nothing counts it, and no card answers it. With one working Job nothing happens. Automatic clicks don't do it.
- **Priya:** all work an issue adds is smaller: days on a Job, days later in Construction, days on every Job of a milestone. A Job sent back needs less of a new permit too. Slots and pauses are not work. What the choices say is what happens. Her note and portrait read next week's plan as it stands, so an issue that is called off, or moved by Forecast, is gone from them at once.
- **Rosalind:** Safe's days, later work and pauses, and the redo when Safe sends a Job back, are smaller, through the same function that doubles them for Vic. The Safe card shows the smaller numbers and names her card. A cost never comes down to nothing: 0.1 workdays is the least a card says. Only Safe choices count, and an issue a perk covers is no choice. The second one approves every Job in Permitting after its own effects. With nothing in Permitting the count starts again all the same. The count is gone at a year's start and stays, unused, while the card is out of the hand.
- **Mina:** the workday is the board's own (Monday to Friday). Every Job cleared on it counts, one finished by an ability too; that doesn't count for her unlock. The extra is raw passings and is a line of its own in the settlement.
- **Vic:** the win is held, as a loss is for Second Look, until he keeps it or flips. Offer and flip are in the save; the side comes from a random stream of its own, `rng.coin`, and is saved before it is shown. Heads multiplies only the issue's bonus and finishes the Job's milestone; an Escalation is never finished by it. On an issue of a whole milestone it is the oldest working Job there. An issue a perk covers has no roll and so no coin. Safe's days, later work and pauses are doubled, and the Safe card shows them doubled and names his card.
- **Gordon:** interest is worked out on the bank after the month's own payouts, before the tech tree opens, rounded, and is no part of the month's bonus. Everything that shows, sums up or takes an ability's price asks the same function.
- **Peg:** in Year 1 the second opening pick is a new deal. From Year 2 on she first chooses among the permanent perks she ended the year with, then takes the opening pick, which never offers the kept one. With nothing to keep, the choice is left out. Her free rerolls are used before a token and can be used several times in one draft.
- A signature card that is replaced stops all of it at once; the favorite ability goes on.

**The card and the tech tree**
- Every card in "Who's running it?" is as high as the tallest one, measured again when the width changes or the fonts arrive.
- A price is the unlock's and every unlock before it that isn't owned, from the tree itself, with Gordon's discount.
- The clouds and faces are placed by `favoriteMarks` in `src/tree.js` once for each board and set of favorites, from the board's own boxes, for every selection at once. So a face can't move with the selection. A line may cross one of the tree's own lines where there is no other way; it touches nothing else.
- Milestone colours and the yellow are the design system's tokens (`--ms-*`, `--gold`), not the mockup's slightly different ones.

**Saves:** version 17. New in `state.pm`: Jules' `streak.run`, Rosalind's `safe`, Mina's `today`, Vic's `run`, Peg's `keep` and `rerolls`; `rng.coin` for Vic; `opening.keep` and `opening.second`; `issue.pending.coin`. A version 16 save gets nothing new unless it needs it: No PM, Dana, Theo and Jules play on exactly as in 26.0.

**For 27.0** a record's row and the moments have `move`: the year's best for the PM's own Signature Move where nothing counted it yet. Hank: housings built in the year. Priya: issues Forecast called off. Vic: the most coins won in a row. Gordon: interest earned in the year (a Project is the sum of its years). Peg: how many years in a row the perk she keeps has been kept. Rosalind's and Mina's were there already (issues taken Safe, Jobs cleared on one workday). Jules: the longest click streak kept going in the year, in whole seconds, from its first click to the last one that kept it alive. It runs on the streak's own clock, so pauses and popups don't count, and neither do the 2 seconds after the last click. While it runs it is in `state.pm.streak.run`.

**Balance** (100 seeds, Years 1 to 3, three rounds; the aim is section 3's: 10 to 25 points above No PM, nobody above 88%). Every simulated player is "automation first" with one difference, and "No PM" is the same player without a PM. A PM's player never replaces the signature card and upgrades it as soon as there are tokens.

| PM | How it plays | All three years | No PM, same way | Points | Raw passings, Years 1 / 2 / 3 |
|---|---|---|---|---|---|
| Hank | By hand: clicks on while the robots work | 86% | 62% | +24 | 58,122 / 66,212 / 75,419 |
| Hank | Field: by hand, Construction first | 99% | 82% | +17 | 59,362 / 67,509 / 77,647 |
| Priya | Automation first | 54% | 42% | +12 | 56,902 / 64,583 / 72,938 |
| Rosalind (new card) | Every issue Safe | 53% | 40% | +13 | 57,317 / 64,708 / 72,656 |
| Rosalind (new card), for information | Automation first | 58% | 42% | +16 | 57,276 / 64,625 / 73,012 |
| Mina | Automation first | 56% | 42% | +14 | 56,922 / 64,577 / 73,886 |
| Vic | Every issue Risky, flips every coin | 43% | 33% | +10 | 56,304 / 63,928 / 72,477 |
| Gordon | Automation first | 50% | 42% | **+8** | 56,814 / 63,997 / 73,301 |
| Peg | Automation first; keeps her best perk, uses her free rerolls | 62% | 42% | +20 | 57,380 / 64,998 / 74,304 |

| Points above No PM | Round 1 | Round 2 | Round 3: final |
|---|---|---|---|
| Hank, by hand / field | - / +17 | 50 / 70 / 85 / 100%: +27 / +17 | 40 / 55 / 70 / 85%: **+24 / +17** |
| Priya | -9 | the same numbers: +12 | the same: **+12** |
| Rosalind | every third Safe, 25 / 50 / 75 / 100: -30 | the same numbers: +1 | every second Safe, 100 / 200 / 300 / 400: **+2** |
| Mina | from the third Job, 10 / 15 / 20 / 25%: -1 | the same numbers: +34 | from the fourth, 15 / 20 / 25 / 30%: **+14** |
| Vic | +10 | the same numbers: +10 | the same: **+10** |
| Gordon | 5 / 7 / 9 / 12%, up to 500: +6 | 7 / 9 / 12 / 15%, up to 750: +8 | 9 / 12 / 15 / 18%, up to 1,000: **+8** |
| Peg | 1 / 2 / 3 / 4 rerolls: +9 | 2 / 3 / 4 / 5: +5 | 1 / 2 / 3 / 4, the month's first a tier higher: **+20** |

- In round 1 the simulated player bought a PM's favorite ability before anything else, which cost Priya, Rosalind and Mina their second year. From round 2 on it buys as it does with No PM. So rounds 1 and 2 are not comparable for those three.
- With 100 seeds a difference of a few points is chance. Vic's +10 and Gordon's +8 are close to the edge.
- **Rosalind** got a new card after the three rounds, because approvals and bonus passings alone did little for the year's goal: Permitting holds only a Job or two when she approves it. Safe choices that cost less, in two more rounds: 35 / 45 / 55 / 65%: 49%, +9 (automation first 59%, +17); 50 / 60 / 70 / 85%: 53%, **+13** (automation first 58%, +16). The other six were not played again: their rules are the same.
- **Gordon** misses it by a little. Raising the interest twice changed nothing: more bonus alone hardly wins years. Accepted (section 3).
- **Hank in the field** is above 88%. That player wins 82% with No PM, so there no PM can be both 10 points better and under 88%. Accepted (section 3).

## 10. As built in 27.0

Section 5 is built. The code: `src/achievements.js` (all 61, with every target in `TARGETS` at its top; the seven that unlock a PM share theirs with `src/pms.js`), the optional `ach` in `src/record.js`, the screens and the notice in `src/ui.js`. Nothing in the engine changed: the game plays as 26.1 to the last number.

**Earning**
- An achievement is worked out from the record alone, never from a counter of its own. Once earned it is in the record as `ach: { <id>: { at, told } }`, for good, whatever later happens to rows or targets. Joining two records keeps the earlier date. The record's version stays 1 and a save's 17: an older record has no `ach`, and that is valid.
- `at` is the day the record says it was reached, not the day it was found.
- Eight more moments are written down during a year, so a year that is left counts too: Risky rolls won, Escalations beaten, and how many of those had appeared in the year before, Reworks caught, clicks by hand, bonus spent, and the end rewards and unlocks owned. While a week runs, the clicks are written in steps of 25; at every pause, popup and week's end exactly. Years left before 27.0 don't have them.
- **Over Delivered** counts when its year ends.
- **Nothing Escapes:** an Escalation belongs to the year it appeared in. Every year says how many of the Escalations it beat had appeared in the year before (`late`; the game's state is unchanged: a beaten one stays in the year's list of Jobs with its arrival week). Those count for the year before and never for the new one; one that is never beaten counts against its own year. One of Year 3 can still be beaten in a Year 4 when the Project is kept going. Stats still shows all that were beaten in a year. With today's numbers none lives that long: the last one appears in Week 44 and is due by Week 47. A year from before 27.0 doesn't say `late`: it is proved when it beat all of its own and nothing can have come along into it, otherwise it is not tracked.
- **Lit Up** and **Branching Out** count what is owned during a year and in the tree open after it. A year from before 27.0 isn't tracked.
- **Jules' streak** was not counted before 26.1, so a 0 from then is "not tracked".
- **Peg:** the perk kept at the start of Years 2 and 3 must still be in the hand at the end of a passed Year 3 (`keeps` in the year's row; one that is replaced starts again at 1). A year from before 27.0 doesn't say what was in the hand, but the next year's start does.
- An achievement this version doesn't know (Fully Built, from the first drafts of 27.0) stays in the record and is neither shown nor counted.
- A PM that is unlocked has the achievement that unlocks it, even if its target was changed since.
- A year with test options earns nothing.

**Saying so**
- What an older record, a saved game or a backup proves is said in one popup, with the PMs it unlocks, over the start screen or the loaded game. It comes back until it is closed.
- One earned during a week: a notice for 7 seconds in the place of the last issue's result (on a phone, and up to 1100px, the strip over the board). What stood there comes back after it. It waits while a popup is open. Several share it.
- The next week report or year result lists them once. One that unlocks a PM is said with the PM, as one message.

**The screen**
- On the start screen and in the Menu. Four tabs; the PM tab has No PM, the ten and "All".
- No PM has records but no stars. Records come from years that ended; the achievements' totals also count years that were left, and the screen says so.
- The stars are also on the PM's card in "Who's running it?", on "Your PM" and on a year's result. All three make the frame gold, with a second line inside it. An S card has one line and a gold ground, a year's result one line, so the line count tells them apart without the color.

**Where the mockup broke the design system**, the design system won: its counter and dates are in the game's number font at the design's smallest size or larger (it had 9 to 11px text); its own scrolling box for the PM's file is gone, the tab scrolls as in every popup; its gold frame differed from an S card's only by what was inside it; its "Close" says "Back", as in every popup opened from another.

**Measured** (`tests/sim-achievements.js`, on GitHub: one 3-year Project for each of 60 seeds; No PM "automation first" and each PM the way it is made for, 11 runs). This is the first round, with the targets as they were then. "Reached" is the lowest to the highest run, of 60 seeds.

| Achievement (target) | Reached | When, the middle seed | Middle and highest value | Suggestion |
|---|---|---|---|---|
| Over Delivered (25%) | 0 to 1 | - | 6 to 10%, 27% | 10% (8 to 31 of 60; 15% is 1 to 2) |
| Nothing Escapes (1 year) | 36 to 60 | Year 1 or 2 | - | every year of a 3-year Project: free for anyone who clicks by hand |
| Rest in Peace (10 in total) | 47 to 60 | Year 2, Week 32 | 16 to 18, 21 | 50 |
| Big Spender (100,000 in total) | 0 | - | 34,000 to 52,000, 68,150 | keep: about three Projects |
| Robot Parade (5) | 43 to 58 | Year 2, Week 13 to 37 | - | keep |
| Big Moment (8 Jobs) | 45 to 58 | Year 2, Weeks 1 to 28 | 14 to 17, 61 | 20 (15 to 22 of 60) |
| Full Toolbox (15 in total) | 0 | - | 1, 2 | keep, as a far goal: one ability costs 5,020 to 27,850 with the unlocks before it |
| Fully Built (139 unlocks) | 0 | - | no board | 20 unlocks in one Project (about 52,500): the whole tree costs well over a billion |
| Lit Up (one board's ends) | 0 | - | none | one end reward (from 6,120): a whole board costs about 2.9 million |
| Persistent (5,000 in total) | 60 | Year 1, Week 14 or 15 | 30,000 to 52,000 | 100,000 |

Boss Level and Rubber Stamped take two to four Projects, as meant. First Robot and Full Hand are free, as first steps. Of the Signature Moves, Jules' 60 seconds is reached by every seed in Year 1 (the middle longest streak of three years is 168 seconds). Theo's and Priya's were never reached, but the simulated player makes about 10,000 clicks a year and doesn't go for Forecast, so that says nothing about them; Peg's, as it was then, couldn't come before a fourth year.

**After the new goals (2027-01-02):** measured again below.
