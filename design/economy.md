# Idle PM: economy design

Agreed in design chat, Dec 5, 2026. This is the reference for the economy build (Build 12). Numbers marked *(Balance)* are starting points to tune in roadmap step 5, not final values.

---

## 1. Two currencies

| Currency | What it does | Where it comes from |
|---|---|---|
| **Raw passings** | Wins or loses the year (goal 53,900 in year 1). Also decides month MET/MISSED, tokens and the catch-up target. | Cleared Jobs, as now. |
| **Bonus passings** | Spent on the tech tree. **Never** counts towards any goal. | Month-end payout, cards, tree unlocks, Risky wins, later golden Jobs and other special Jobs. |

- "Goal credit" is removed. Everything that used to add goal credit now pays **bonus passings** instead. Month MET/MISSED now uses raw passings, like everything else.
- The board's reserved **Surplus counter** space becomes the **Bonus counter**.

### Bonus sources

1. **Month-end payout:** raw passings over that month's base goal, 1:1. For example, beat the month by 800 and get 800 bonus. Those raw passings still count towards the year.
2. **Drops during play:** cards, tree unlocks and Risky wins (see the milestone sections), plus golden, escalation and rework Jobs when those are designed.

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

### Goal growth

- Next year's goal = **last goal × 1.3 + half of what you beat it by**.
  - Example: a 53,900 goal beaten by 6,000 gives 70,070 + 3,000 = **73,070**.
- Monthly base goals scale by the same factor, keeping their shape.
- *(Balance)* The 1.3 factor and the half-overshoot share.

### Tokens (unchanged)

- Reroll and upgrade tokens stay as they are: +1 at month close when the month's raw passings are strictly above the base goal, bank of 3.
- Some tree terminators change this (see Long-Range Plan, Friends at City Hall, Permit Lead).

---

## 2. Tech tree rules

Each milestone has its own **plant map**, styled like an HFC plant map.

| Piece | Symbol | Rules |
|---|---|---|
| Fiber node | ● | The first unlock of that milestone. All five are open from the start and cheap. |
| Tap | ○ | Passive with levels. **Starting cap: 3 levels.** |
| Amplifier | ▷ | Raises the cap of every tap in its **span** by +3 *(Balance)*. Some also give an ability. |
| Splitter | ┬ | A free fork. The two branch taps run side by side, and the amplifier where they rejoin needs **either** branch. |
| Terminator | ⊣ | The capstone at the end of a line. |

- **Span:** the taps on both sides of an amplifier, up to the next amplifier, the fiber node or the terminator on that line. A tap between two amplifiers is raised by both. Buying an amplifier also raises taps already bought behind it.
- **Order:** an unlock needs the one before it on its line (level 1 for a tap).
- **Scope:**
  - Every unlock affects **only its own milestone**.
  - The exceptions are terminators that change drafts, perk slots or tokens, because those aren't tied to a milestone.
- **Abilities:**
  - Abilities have cooldowns in weeks.
  - **At most 3 can be ready at once:** the player picks which 3 to equip, at a quarter close.
  - They appear as buttons on the dock. On phone, 3 fit with no tray.
- **Auto-clickers** (one amplifier per milestone):
  - They click the oldest active Job in that milestone, about 1 a second at 1×, scaling with game speed.
  - No hover is needed, so they work the same on phone and desktop.
- **Size:** 22 unlocks per milestone, 110 in total.
- *(Balance)* Costs. Proposed shape:
  - Fiber node ~100 bonus.
  - Each tap level about 1.6× the last.
  - Deeper unlocks cost more along each line, so totals reach big numbers.

---

## 3. Cards

### Pool

| Group | Cards | Year perks | Week cards |
|---|---:|---:|---:|
| Capacity Engineering | 31 | 20 | 11 |
| Design | 31 | 20 | 11 |
| Permitting | 31 | 20 | 11 |
| Construction | 31 | 20 | 11 |
| Activation | 31 | 20 | 11 |
| Fiscal Close | 10 | 10 | 0 |
| **Total** | **165** | **110** | **55** |

- **Year perk:** takes one of the permanent perk slots (6; a 7th from Design Standards) until replaced.
- **Week card:** takes no slot and works only during the next week. Ribbon Cutting makes week cards last two weeks.
- Each milestone keeps only four of the old shared effects: speed, week slots, issue shield and sign-off bonus. Everything else is unique to that milestone.

### Draft rules

1. **Tier roll kept:** C 55 / B 30 / A 12 / S 3, rolled per offer. The tier sets the number in the effect. Upgrade tokens still raise a tier.
2. **★ cards** are offered about **a third as often** as other cards.
3. **No duplicates** within one draft (as now).
4. **Cards from the previous draft are less likely** to come back (about ×0.25 weight *(Balance)*).
5. **An active week card is not offered again** until it ends.
6. **Fiscal Close cards** have no tier. Fiscal Close Champion guarantees one in each month-close draft.

### Fixes folded in

- Milestone sign-off and pay effects pay **once per Job**, even if the Job finishes that milestone again after rework. This fixes the Design Approval Bonus double-pay.
- Single-Drop Lane, Simple Route Lane, Over-the-Counter Lane, Single-Housing Crew, Quick Cut Lane and Same-Hub Cut Night are now tree taps instead of cards.

---

## 4. Issues and Risky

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
(●) Capacity Desk
 │
 ├─ THROUGHPUT  ○ Load Study Templates ─ ○ Desk Follow-Ups ─ ▷ Second Analyst ─ ○ Single-Drop Path ─ ○ Queue Sweep ─ ▷ Desk Autopilot ─ ⊣ Capacity Lead
 │
 ├─ FORECASTING ○ Survey Margin ─ ○ Data Hygiene ─ ▷ Utilization Dashboard ─┬─ ○ Calculated Risk ─┬─ ▷ War Room ─ ⊣ Risk Register
 │                                                                          └─ ○ Lessons Learned ──┘
 │
 └─ DELIVERY    ○ Closeout Push ─ ○ Sign-off Pay ─ ▷ Hub Batching ─ ○ Headroom ─ ▷ Node Split Program ─ ⊣ Long-Range Plan
```

| Unlock | Effect |
|---|---|
| ● Capacity Desk | Opens the CE map. CE +5% speed. |
| ○ Load Study Templates | CE +4% speed per level |
| ○ Desk Follow-Ups | Clicks on CE Jobs +10% per level |
| ▷ Second Analyst | +1 permanent CE slot |
| ○ Single-Drop Path | Single-housing Jobs +6% faster in CE per level |
| ○ Queue Sweep | Jobs that waited 1+ day in the CE queue +8% faster per level |
| ▷ Desk Autopilot | Auto-clicks the oldest active CE Job, ~1/s at 1× |
| ⊣ Capacity Lead | Drafts offer 4 cards instead of 3 |
| ○ Survey Margin | Issue-added CE work −8% per level |
| ○ Data Hygiene | CE issues 4% less likely per level |
| ▷ Utilization Dashboard | **Ability: Forecast** (every 4 weeks): shows which milestone next week's issue will hit, if any |
| ○ Calculated Risk | CE Risky win chance +3% per level |
| ○ Lessons Learned | After a CE Risky loss, the next CE Job is +10% faster per level |
| ▷ War Room | **Ability: Escalate** (every 8 weeks): the open CE issue's Risky roll is an automatic win |
| ⊣ Risk Register | Every CE Risky win pays bonus passings |
| ○ Closeout Push | The last 20% of each Job's CE work goes +8% faster per level |
| ○ Sign-off Pay | Bonus passings per multi-housing Job finishing CE, once per Job, more per level |
| ▷ Hub Batching | Same-hub Jobs in the CE queue line up back to back. The second needs 10% less CE work. |
| ○ Headroom | Jobs finishing CE deliver +1% raw passings per level |
| ▷ Node Split Program | **Ability: Node Split** (every 6 weeks): the next 3 Jobs to finish CE get +15% passings |
| ⊣ Long-Range Plan | Token bank holds 5 instead of 3, plus 1 free token at each quarter close |

### Year perks (20)

| Card | Effect (C–S) |
|---|---|
| Load Study Fast Track *(kept)* | CE works 10–50% faster |
| Survey Buffer *(kept)* | Issue-added CE work −25–80% |
| Capacity Sign-off Bonus *(kept, pays bonus)* | 20–100 bonus per multi-housing Job finishing CE |
| Sticky-Note Queue | The smallest Job in the CE queue always starts next |
| Peak Season Forecast | CE works 3–12% faster for each Job in its queue (counts up to 5) |
| Pivot Table Wizard | Clicks on CE Jobs worth +25–100% |
| Peak-Hour Snapshot ★ | The first Job to start CE each week starts 20–80% done |
| Clean Handoff | Jobs finishing CE jump to the front of the Design queue. At A/S they also need 5–20% less Design work. |
| Headroom Margin ★ | Jobs finishing CE deliver +2–8% raw passings |
| Overbuilt Node | Multi-housing Jobs work 10–40% faster in CE |
| Second Opinion | CE Risky win chance +5–20% |
| Near-Miss Reporting | A failed CE Risky roll pays 20–100 bonus |
| Data Hygiene Audit | CE issues 10–40% less likely |
| Spreadsheet of Truth | Every 5th Job finishing CE pays 50–200 bonus |
| Utilization Alarm | While CE is the bottleneck, it works 15–60% faster |
| Ahead of Schedule | While the CE queue is empty, Design works 10–40% faster |
| Hub Map Refresh | Same-hub Jobs in the CE queue sort themselves to run back to back |
| Tribal Knowledge | Each week with no CE issue, CE gains +1–4% speed. It stacks and resets on a CE issue. |
| Capacity Committee | CE loses 1 slot, but Jobs finishing CE deliver +5–20% raw passings |
| Shadow Analyst ★ | When CE slots are full, one queued Job still progresses at 25–100% speed |

### Week cards (11)

| Card | Effect (C–S) |
|---|---|
| CE Overtime *(kept)* | +1 to +4 CE slots |
| Weekend Load Study | Every active CE Job starts the week 0.5–2 workdays further along |
| Triple-Shot Analyst | Clicks on CE Jobs ×2 to ×4 |
| Load Study Marathon | CE works 50–150% faster, Design 20% slower |
| Borrowed Designer | +1 to +3 CE slots, Design −1 slot |
| Issue Freeze | 50–100% chance of no CE issues |
| Rubber Stamp ★ | The next CE Risky roll is an automatic win |
| Bulk Survey Pull | Every Job in the CE queue starts 10–40% done |
| End-of-Week Flush ★ | At week's end, every CE Job over half done finishes CE |
| Planning Offsite | CE does no work all week. +1 token and 2 extra choices in the next draft. |
| Capacity Bonus Week | Each Job finishing CE pays 30–120 bonus |

---

## 7. Design

### Plant map

```
(●) Drafting Table
 │
 ├─ DRAFTING   ○ CAD Templates ─ ○ Hotkeys ─ ▷ Second Drafter ─ ○ Simple Route Path ─ ○ Block Library ─ ▷ Batch Plot ─ ⊣ Design Lead
 │
 ├─ WALKOUT    ○ Walkout Notes ─ ○ Easement Check ─ ▷ Right-of-Way Desk ─┬─ ○ Calculated Risk ───┬─ ▷ Peer Review ─ ⊣ Design Review Board
 │                                                                       └─ ○ Passing Protection ─┘
 │
 └─ DELIVERY   ○ Plot Review ─ ○ Approval Pay ─ ▷ Typical Section ─ ○ Efficient Route ─ ▷ Value Engineering ─ ⊣ Design Standards
```

| Unlock | Effect |
|---|---|
| ● Drafting Table | Opens the Design map. Design +5% speed. |
| ○ CAD Templates | Design +4% speed per level |
| ○ Hotkeys | Clicks on Design Jobs +10% per level |
| ▷ Second Drafter | +1 permanent Design slot |
| ○ Simple Route Path | Single-housing Jobs +6% faster in Design per level |
| ○ Block Library | Multi-housing Jobs +5% faster in Design per level |
| ▷ Batch Plot | Auto-clicks the oldest active Design Job, ~1/s at 1× |
| ⊣ Design Lead | One free reroll at each month close (no token used) |
| ○ Walkout Notes | Issue-added Design work −8% per level |
| ○ Easement Check | Design issues 4% less likely per level |
| ▷ Right-of-Way Desk | **Ability: Reroute** (every 6 weeks): the open Design issue's Safe cost is halved |
| ○ Calculated Risk | Design Risky win chance +3% per level |
| ○ Passing Protection | Design Risky losses that cost passings cost 3% less per level |
| ▷ Peer Review | **Ability: Second Look** (every 6 weeks): a failed Design Risky roll is rolled again |
| ⊣ Design Review Board | Design Risky wins pay bonus. Three wins in a row pay double. |
| ○ Plot Review | The last 20% of each Job's Design work goes +8% faster per level |
| ○ Approval Pay | Bonus per multi-housing Job finishing Design, once per Job |
| ▷ Typical Section | Each Design Job after the first in a week needs 2% less work, up to 10% |
| ○ Efficient Route | Jobs finishing Design deliver +1% raw passings per level |
| ▷ Value Engineering | **Ability: Redesign** (every 6 weeks): the Job in Design with the most housings gets +20% passings |
| ⊣ Design Standards | A 7th perk slot |

### Year perks (20)

| Card | Effect (C–S) |
|---|---|
| Design Fast Track *(kept)* | Design works 10–50% faster |
| Redline Shield *(kept)* | Issue-added Design work −25–80% |
| Design Approval Bonus *(kept, pays bonus, once per Job)* | 20–100 bonus per multi-housing Job finishing Design |
| Redline Reader | Clicks on Design Jobs worth +25–100% |
| Copy-Paste Engineering ★ | A Job from the same hub as the last Design Job finished starts Design 20–80% done |
| As-Built Library | Jobs sent back to Design for rework redo it 25–100% faster |
| Pole Loading Shortcut | Multi-housing Jobs work 10–40% faster in Design |
| Satellite Walkout | Design issues 10–40% less likely |
| Plan B Route | Right-of-way losses cost 25–100% fewer passings |
| Peer Pressure | A Design Risky win also cuts 0.5–2 workdays from that Job's Design |
| Busy Board | While every Design slot is full, Design works 10–40% faster |
| Drawing Set Assembly | Every 4th Job finishing Design pays 50–200 bonus |
| Senior Drafter ★ | Design's first slot works 50–200% faster |
| Overdesign ★ | Jobs need 10–30% more Design work, but deliver +4–12% raw passings |
| Standard Details | Each Job finishing Design makes the next 2–8% faster. It stacks up to 5 and resets at month end. |
| Deadline Panic | Design works 20–80% faster on Thursdays |
| Interns | +1 Design slot that works at 25–75% speed |
| Rubber Ducky Review | After a Design Risky loss, the next Design issue has a 50–100% chance to be skipped |
| Clean Plot | Jobs finishing Design need 5–20% less Permitting work |
| Napkin Sketch | The first Design Job each week needs 15–60% less work |

### Week cards (11)

| Card | Effect (C–S) |
|---|---|
| Contract Drafters *(kept)* | +1 to +4 Design slots |
| Design Charrette | Design works 50–150% faster, Permitting 20% slower |
| Crunch Week | Design works 50–200% faster, but Design issues are twice as likely |
| Redline Party | Each click on a Design Job also clicks the next 1–3 Design Jobs in line |
| Loaner Drafter | +1 to +3 Design slots, CE −1 slot |
| Template Sprint | Design Jobs started this week need 10–40% less work |
| Stamp Day ★ | Jobs finishing Design this week skip the Permitting queue |
| Reviewer Back From PTO | 50–100% chance of no Design issues |
| Second Chance ★ | A failed Design Risky roll is rolled again once |
| Easement Signed | The next Right-of-way conflict costs nothing, Safe or Risky |
| Field Day | Design does no work this week. Every Design issue is skipped for the rest of the month. |

---

## 8. Permitting

### Plant map

```
(●) Permit Counter
 │
 ├─ FILING      ○ Form Library ─ ○ Status Calls ─ ▷ Second Permit Tech ─ ○ Over-the-Counter Path ─ ○ Bundled Submittal ─ ▷ Status Bot ─ ⊣ Permit Lead
 │
 ├─ PLAN CHECK  ○ Pre-Check ─ ○ Complete Packets ─ ▷ Plan Checker Liaison ─┬─ ○ Calculated Risk ─┬─ ▷ Revision Desk ─ ⊣ Resubmittal Record
 │                                                                         └─ ○ Saved Progress ───┘
 │
 └─ CITY HALL   ○ Final Review ─ ○ Issued Pay ─ ▷ Standing Permit ─ ○ Wider Scope ─ ▷ Master Agreement ─ ⊣ Friends at City Hall
```

| Unlock | Effect |
|---|---|
| ● Permit Counter | Opens the Permitting map. Permitting +5% speed. |
| ○ Form Library | Permitting +4% speed per level |
| ○ Status Calls | Clicks on Permitting Jobs +10% per level |
| ▷ Second Permit Tech | +1 permanent Permitting slot |
| ○ Over-the-Counter Path | Single-housing Jobs +6% faster in Permitting per level |
| ○ Bundled Submittal | A Job starting Permitting after a same-hub Job needs 4% less work per level |
| ▷ Status Bot | Auto-clicks the oldest active Permitting Job, ~1/s at 1× |
| ⊣ Permit Lead | Upgrade tokens raise a card two tiers instead of one |
| ○ Pre-Check | Issue-added Permitting work −8% per level |
| ○ Complete Packets | Permitting issues 4% less likely per level |
| ▷ Plan Checker Liaison | **Ability: Pre-Submittal Meeting** (every 6 weeks): the next Permitting issue is skipped |
| ○ Calculated Risk | Permitting Risky win chance +3% per level |
| ○ Saved Progress | A Job sent back for more drawings keeps 10% of its Permitting progress per level |
| ▷ Revision Desk | **Ability: Fast Resubmit** (every 8 weeks): a Job sent back to Design skips the trip and resumes Permitting where it left off |
| ⊣ Resubmittal Record | Permitting Risky wins pay bonus. Losses pay a quarter as much. |
| ○ Final Review | The last 20% of each Job's Permitting work goes +8% faster per level |
| ○ Issued Pay | Bonus per multi-housing Job finishing Permitting, once per Job |
| ▷ Standing Permit | Every 3rd Job from the same hub needs 25% less Permitting work |
| ○ Wider Scope | Jobs finishing Permitting deliver +1% raw passings per level |
| ▷ Master Agreement | **Ability: Blanket Permit** (every 6 weeks): the 3 Jobs at the front of the Permitting queue start 50% done |
| ⊣ Friends at City Hall | +1 extra token at any month close that beat its goal by 10% or more |

### Year perks (20)

| Card | Effect (C–S) |
|---|---|
| Permit Expediter *(kept)* | Permitting works 10–50% faster |
| Resubmittal Kit *(kept)* | Issue-added Permitting work −25–80% |
| Permit Issued Bonus *(kept, pays bonus)* | 20–100 bonus per multi-housing Job finishing Permitting |
| Phone Tag Champion | Clicks on Permitting Jobs worth +25–100% |
| Knows a Guy ★ | "City requests more drawings" never sends a Job back to Design. It adds 0.5–1.5 workdays instead. |
| Traffic Control Templates | "Traffic control plan rejected" never costs a slot |
| Saved Drafts | Jobs sent back from Permitting keep 25–100% of their Permitting progress |
| Same-Day Permit ★ | Single-housing Jobs have a 10–40% chance to finish Permitting the moment they start |
| Municipality Bundle | While 2+ Jobs from the same hub are in Permitting, they all work 10–40% faster |
| Fee Schedule Hack | Each Job finishing Permitting pays 10–40 bonus per housing |
| Fax Machine ★ | Permitting works 30–120% faster, but every 4th week it jams and Permitting stops on Monday |
| Permit Calendar | Permitting works 20–80% faster in the last week of each month |
| Long Wait Payoff ★ | Jobs that waited 2+ days in the Permitting queue deliver +2–8% raw passings |
| Pre-Filed | Jobs arriving from Design start Permitting 10–40% done |
| Counter Donuts | +1 Permitting slot on Mondays and Tuesdays (+2 at A/S) |
| Priority Lane | Multi-housing Jobs always start Permitting before single-housing ones, and work 5–20% faster |
| Paper Trail | Each Permitting issue taken Safe pays 30–120 bonus |
| Clean Record | A month with no Permitting issue pays 100–400 bonus |
| Inspection Ready | Jobs finishing Permitting need 5–20% less Construction work |
| Rush Fee | Permitting works 25–100% faster, but each Job finishing Permitting costs 10 bonus |

### Week cards (11)

| Card | Effect (C–S) |
|---|---|
| Permit Runner *(kept)* | +1 to +4 Permitting slots |
| Camp Out at City Hall | Permitting works 50–150% faster, Design −1 slot |
| Speed Dial | Each click on a Permitting Job also pays 1–4 bonus (up to 200 a week) |
| Council Recess | No new Permitting issues, but Permitting works 20% slower |
| Expedite Fee | Spend 50 bonus per Job: 1–4 queued Permitting Jobs start 50% done |
| Resubmittal Day ★ | Jobs back in Design for more drawings return to Permitting at once, progress restored |
| Blanket Week | Jobs from the same hub as one already in Permitting need 20–60% less work |
| Walk-In Window | Single-housing Jobs need 30–90% less Permitting work |
| Holiday Week | Permitting does nothing this week, then works 100–250% faster the week after |
| TCP Pre-Approved | The next "Traffic control plan rejected" costs nothing |
| Lucky Stamp ★ | The next failed Permitting Risky roll can't send a Job back to Design. It becomes +1 workday instead. |

---

## 9. Construction

Construction works per housing, so many effects act on single housings.

### Plant map

```
(●) Laydown Yard
 │
 ├─ CREWS      ○ Tool Trailer ─ ○ Foreman Calls ─ ▷ Second Crew Truck ─ ○ Single-Drop Crew ─ ○ Crew Coordination ─ ▷ Check-In Radio ─ ⊣ Construction Manager
 │
 ├─ LOCATES    ○ Pothole First ─ ○ Locate Tickets ─ ▷ Spare Crew ─┬─ ○ Calculated Risk ─┬─ ▷ Utility Coordinator ─ ⊣ Zero Incident Record
 │                                                               └─ ○ Backup Crew ──────┘
 │
 └─ CLOSEOUT   ○ Punch List ─ ○ Build Pay ─ ▷ Mobilized Crew ─ ○ Extra Drops ─ ▷ Night Shift ─ ⊣ Ribbon Cutting
```

| Unlock | Effect |
|---|---|
| ● Laydown Yard | Opens the Construction map. Construction +5% speed. |
| ○ Tool Trailer | Construction +4% speed per level |
| ○ Foreman Calls | Clicks on Construction Jobs +10% per level |
| ▷ Second Crew Truck | +1 permanent Construction slot |
| ○ Single-Drop Crew | Single-housing Jobs +6% faster in Construction per level |
| ○ Crew Coordination | Jobs with 3+ housings +5% faster in Construction per level |
| ▷ Check-In Radio | Auto-clicks the oldest active Construction Job, ~1/s at 1× |
| ⊣ Construction Manager | Once a month, keep one draft card in reserve to take in a later draft |
| ○ Pothole First | Issue-added Construction work −8% per level |
| ○ Locate Tickets | Construction issues 4% less likely per level |
| ▷ Spare Crew | **Ability: Spare Crew** (every 6 weeks): +2 Construction slots for the rest of the week |
| ○ Calculated Risk | Construction Risky win chance +3% per level |
| ○ Backup Crew | Crew no-show delays −10% per level |
| ▷ Utility Coordinator | **Ability: Emergency Locate** (every 8 weeks): the open Construction issue costs nothing |
| ⊣ Zero Incident Record | Construction Risky wins pay bonus. A month with no Construction issue pays a large bonus. |
| ○ Punch List | The last 20% of each housing's work goes +8% faster per level |
| ○ Build Pay | Bonus per multi-housing Job finishing Construction, once per Job |
| ▷ Mobilized Crew | When a housing finishes, the same Job's next housing builds 10% faster |
| ○ Extra Drops | Jobs finishing Construction deliver +1% raw passings per level |
| ▷ Night Shift | **Ability: Night Shift** (every 6 weeks): Construction works at double speed for 2 workdays |
| ⊣ Ribbon Cutting | Week cards last two weeks |

### Year perks (20)

| Card | Effect (C–S) |
|---|---|
| Crew Productivity *(kept)* | Construction works 10–50% faster |
| Locate Shield *(kept)* | Issue-added Construction work −25–80% |
| Build Complete Bonus *(kept, pays bonus)* | 20–100 bonus per multi-housing Job finishing Construction |
| Crew Check-In *(kept, reworked)* | Auto-clicks the oldest active Construction Job 1–2.5 times a second at 1×. No hover, scales with game speed. |
| Foreman's Whistle | Clicks on Construction Jobs worth +25–100% |
| Hydro-Vac Truck ★ | Locate miss 50–100% less likely |
| Boring Machine | Multi-housing Jobs work 10–40% faster in Construction |
| Aerial Strand Crew | The first housing of each Job builds 20–80% faster |
| Crew Morale | Each housing finished in a week makes Construction 1–3% faster that week, up to 15% |
| Spare Parts Van | Crew no-show delays −25–100% |
| Summer Season | Construction works 20–80% faster June to August, and 10% slower in December and January |
| Traffic Flagger | Construction issues 10–40% less likely |
| Subcontractor ★ | +1 to +3 Construction slots, but Jobs in them need 10% more work |
| Extra Drops ★ | Each finished housing adds +1–4% to its Job's raw passings |
| Daily Huddle | Construction works 20–80% faster on Mondays |
| Material Stockpile | Jobs arriving from Permitting start their first housing 10–40% done |
| Lowball Bid | Construction works 25–100% faster, but Construction issues are 50% more likely |
| Safety Bonus | Each week with no Construction issue pays 30–120 bonus |
| Crew Swap ★ | When a housing finishes, its crew gives another active Construction Job 0.25–1 workday of progress |
| Restoration Crew | Jobs finishing Construction need 5–20% less Activation work |

### Week cards (11)

| Card | Effect (C–S) |
|---|---|
| Second Crew *(kept)* | +1 to +4 Construction slots |
| Night Work | Construction works 50–150% faster, Activation −1 slot |
| Pizza Lunch | Clicks on Construction Jobs ×2 to ×4 |
| Mutual Aid ★ | +2 to +5 Construction slots on Monday and Tuesday |
| Paint Marks Week | No Locate miss, and Construction works 10–40% faster |
| Rain Delay | Construction stops Monday and Tuesday, then works 100–250% faster for the rest of the week |
| Crew Bonus Pay | Each finished housing pays 10–40 bonus |
| Punch-List Day ★ | At week's end, every Job with only one housing left finishes it |
| Equipment Rental | Jobs with 3+ housings work 30–90% faster |
| Inspector On Site | Jobs finishing Construction skip the Activation queue |
| Backup Crew on Call | The next Crew no-show costs nothing |

---

## 10. Activation

Activation is where Jobs clear and are scored, so raw-passing effects here pay out at once.

### Plant map

```
(●) Cut Window
 │
 ├─ CUT NIGHT     ○ Splice Kits ─ ○ Bridge Calls ─ ▷ Second Splice Crew ─ ○ Quick Cut Path ─ ○ Same-Hub Cut ─ ▷ Auto-Provisioning ─ ⊣ Activation Lead
 │
 ├─ LIGHT LEVELS  ○ Clean Connectors ─ ○ Pre-Sweep ─ ▷ Light Meter ─┬─ ○ Calculated Risk ─┬─ ▷ NOC Liaison ─ ⊣ Five Nines
 │                                                                 └─ ○ Window Buffer ────┘
 │
 └─ TURN-UP       ○ Final Sweep ─ ○ Turn-Up Pay ─ ▷ Cutover Batch ─ ○ Subscriber Count ─ ▷ Launch Party ─ ⊣ Fiscal Close Champion
```

| Unlock | Effect |
|---|---|
| ● Cut Window | Opens the Activation map. Activation +5% speed. |
| ○ Splice Kits | Activation +4% speed per level |
| ○ Bridge Calls | Clicks on Activation Jobs +10% per level |
| ▷ Second Splice Crew | +1 permanent Activation slot |
| ○ Quick Cut Path | Single-housing Jobs +6% faster in Activation per level |
| ○ Same-Hub Cut | A Job starting Activation after a same-hub Job needs 4% less work per level |
| ▷ Auto-Provisioning | Auto-clicks the oldest active Activation Job, ~1/s at 1× |
| ⊣ Activation Lead | S-tier odds in drafts doubled (3% → 6%) |
| ○ Clean Connectors | Issue-added Activation work −8% per level |
| ○ Pre-Sweep | Activation issues 4% less likely per level |
| ▷ Light Meter | **Ability: Re-Splice** (every 6 weeks): removes all issue-added work from one Activation Job |
| ○ Calculated Risk | Activation Risky win chance +3% per level |
| ○ Window Buffer | Slot losses from a missed maintenance window are 15% shorter per level |
| ▷ NOC Liaison | **Ability: Rollback** (every 8 weeks): undoes the added work from the last failed Activation Risky roll |
| ⊣ Five Nines | Activation Risky wins pay bonus. A month where every Activation Risky roll won pays double. |
| ○ Final Sweep | The last 20% of each Job's Activation work goes +8% faster per level |
| ○ Turn-Up Pay | Bonus per multi-housing Job finishing Activation, once per Job |
| ▷ Cutover Batch | When 2+ Jobs clear on the same workday, each pays bonus worth 5% of its passings |
| ○ Subscriber Count | Jobs clearing deliver +1% raw passings per level |
| ▷ Launch Party | **Ability: Launch Party** (every 6 weeks): Jobs clearing in the next 2 workdays deliver +10% raw passings |
| ⊣ Fiscal Close Champion | Every month-close draft includes one Fiscal Close card |

### Year perks (20)

| Card | Effect (C–S) |
|---|---|
| Splice Crew Surge *(kept)* | Activation works 10–50% faster |
| Light Level Buffer *(kept)* | Issue-added Activation work −25–80% |
| Activation Credit *(kept, pays bonus)* | 20–100 bonus per multi-housing Job finishing Activation |
| Bridge Line Regular | Clicks on Activation Jobs worth +25–100% |
| Fusion Splicer ★ | "Light levels failing" 50–100% less likely |
| Cut Sheet | Multi-housing Jobs work 10–40% faster in Activation |
| Change Freeze Waiver | "Maintenance window missed" never costs a slot |
| Night Owl NOC | Activation works 20–80% faster on Wednesdays and Thursdays |
| Light Meter Calibration | Activation issues 10–40% less likely |
| First Light ★ | The first Job to clear each week delivers +5–20% raw passings |
| Soft Launch | Jobs clear with 10–25% of their Activation work still left, but deliver 5% fewer passings |
| Customer Waitlist | Each clearing Job pays bonus worth 2–8% of its passings |
| Sweep & Balance | Within a Job, each housing after the first finishes Activation 5–20% faster |
| Hot Cut ★ | A Job that walks straight into a free Activation slot works 25–100% faster |
| Double-Booked Window | +1 Activation slot, but Activation issues are 50% more likely |
| Cutover Calendar | Activation works 30–120% faster in the week after each month close |
| Five-Star Install ★ | Each clearing Job has a 5–20% chance to pay bonus equal to its full passings |
| Spare Optics | "Light levels failing" hits only one housing instead of all |
| Pre-Provisioned | Jobs arriving from Construction start Activation 10–40% done |
| Truck Roll Avoidance | Activation works 25–100% faster, but clearing Jobs deliver 3% fewer raw passings |

### Week cards (11)

| Card | Effect (C–S) |
|---|---|
| Extra Cut Window *(kept)* | +1 to +4 Activation slots |
| All-Night Cutover | Activation works 50–150% faster, Construction −1 slot |
| Hold Music | Clicks on Activation Jobs ×2 to ×4 |
| Change Freeze | No Activation issues, but Activation −1 slot |
| Clean Bill | The next Activation issue costs nothing |
| Launch Week ★ | Clearing Jobs deliver +5–20% raw passings |
| Bonus Turn-Up | Each clearing Job pays 30–120 bonus |
| Mass Cutover ★ | At week's end, every Activation Job more than three-quarters done clears |
| Field Verification | Jobs starting Activation this week need 10–40% less work |
| Customer Callback | Jobs clearing this week count double for Fiscal Close cards |
| Quiet Night | Activation does no work this week. Next week, the first 1–3 Jobs to reach it clear instantly. |

---

## 11. Fiscal Close cards (10)

Scoring cards that turn good weeks and months into bonus passings. They never change raw passings. They have no tier and take a permanent perk slot.

| Card | Effect |
|---|---|
| Same Hub, Same Night *(kept)* | The first same-hub pair to clear in a week pays bonus worth 50% of their passings |
| Strong Finish *(kept)* | A week with 3+ clears pays bonus worth 20% of that week's passings |
| Clean Sweep | A month where every week cleared at least one Job pays bonus worth 10% of the month's raw passings |
| Over Goal | Month close pays an extra 25% of the amount the month beat its goal by |
| Big Job Energy | Jobs with 4+ housings pay bonus worth 15% of their passings |
| Hub Hat Trick | 3 Jobs from the same hub clearing in one week pay bonus worth 30% of their passings |
| Quarter Close | Each quarter close pays bonus worth 5% of the quarter's raw passings |
| Clearing Streak | Each week in a row with a clear pays bonus worth 2% of that week's passings, stacking to 20% |
| Comeback Story | A month that was behind after Week 3 but beats its goal pays bonus worth 20% of its raw passings |
| Audit Proof | All bonus payouts from other cards +25% |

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
3. **Tech tree:**
   - Engine (taps, amplifiers, spans, splitters, terminators, abilities, the 3-ability limit).
   - Quarter-close screen and view-only tree.
   - Mockups first, on the board mockup canvas.
4. **Cards:** the 165-card pool and the new draft rules.
5. **Issues:** new Risky odds and rewards, Crew no-show fix, permit-stamp animation.

Then roadmap step 5, Balance, tunes everything marked *(Balance)*.
