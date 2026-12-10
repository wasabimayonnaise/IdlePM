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
2. **Quarterly budget** (Build 13.0): every quarter close (weeks 12, 24, 36, 48) pays **3% of that quarter's raw passings**, whether or not any goal was met. The recap's month banner shows "Quarterly budget +X". `config.tree.quarterBudget` *(Balance)*. The Fiscal Close card Quarter Close (section 11) pays its 5% on top.
3. **Drops during play:** cards, tree unlocks and Risky wins (see the milestone sections), plus golden, escalation and rework Jobs when those are designed.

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

- Next year's goal = **last goal × 1.3 + half of what you beat it by**.
  - Example: a 53,900 goal beaten by 6,000 gives 70,070 + 3,000 = **73,070**.
- Monthly base goals scale by the same factor, keeping their shape.
- *(Balance)* The 1.3 factor and the half-overshoot share.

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
| ○ | Turns the milestone's auto-clicker on: **0.25 clicks a second per level** at 1× (game time). It clicks the oldest active Job in the milestone, each click worth a player's click (with that milestone's click upgrades). Fractions carry over, so 0.25 is a click every four seconds. |
| □ | Auto-clicks worth **+15% per level** |
| ▷ | +3 to the caps after it; the auto-clicker **also clicks the second-oldest** active Job |
| ⬡ | **+0.15 clicks a second per level** |
| ◎ | Level 1: clicks **every** active Job in the milestone; each further level: auto-clicks +20% |

The ticking icon by the milestone's name shows it is running; its tooltip gives the rate, the weight and which Jobs it clicks. No hover is needed, so it works the same on a phone.

**15.1: Crew Check-In auto-clicks too.** The perk no longer needs a hover (hovering a Job does nothing special any more). It follows up on the oldest active Job in its milestone (Construction) automatically, at its rate (1 / 1.25 / 2 / 2.5 a second at C / B / A / S, game time), with the same stopwatch. With line D owned in that milestone it is still one stopwatch: the rates add up, and the line's weight and targets (second-oldest, every Job) apply to all of its clicks. Every automatic click shows the time-off number over its Job, like a player's click; clicks landing on one Job within about 0.3 s merge into one bigger number.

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
| | Paperless Filing | Those Jobs redo Design 15% faster |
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

**27 unlocks per milestone, 135 in total:** the node, 7 on line A, 8 on line B (3 before the split, 3 in branch 1, 2 in branch 2), 6 on line C and 5 on line D. The tab counts read "x / 27".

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
  - The exceptions are ends that change drafts, perk slots or tokens, because those aren't tied to a milestone.
- **Abilities** (`design/abilities.md`):
  - Abilities have cooldowns in weeks.
  - **At most 3 can be ready at once:** the player picks which 3 to equip, at a quarter close.
  - They appear as buttons on the dock. On a phone, 3 fit with no tray.

### Costs (`src/config.js` `tree`) *(Balance)*

The price of the next step, in bonus passings, with *n* = the levels already owned anywhere in the tree (every upgrade, node and end level and every triangle counts once) and *p* = the position along the line from the node (0-based; branch positions continue after the split):

- Node, level *L* + 1: **1,000 × 3^L × 1.1^n**.
- Upgrade, level *L* + 1: **900 × 1.5^p × 1.6^L × 1.1^n**.
- Triangle: **4 ×** the level-1 price at its position (**900 × 1.5^p × 1.1^n**).
- End, level *L* + 1: **10 ×** the level-1 price at its position, then **× 1.6** per further level, like any upgrade.
- Every price is rounded to 10.
- The 1.1^n term means each purchase makes the next a little dearer, so a player does not sweep up every cheap first step at once. The runaway it causes in long games is in the Balance backlog.
- Checked with `tests/tree-costs.js` (10 seeds, the `good` autoplay player buying the cheapest affordable unlock at each quarter close, preferring lines it has started) against about one unlock per close and two at the first two. See `design/tech-tree.md` "Costs".

### When it opens, and what is kept

- **At each quarter close** (after weeks 12, 24, 36, 48), after the week report and draft (the next week is ready, not started). At week 48 it opens from the year result of a **passed** year, before Start Year 2.
- **Between closes**, the Tech tree button opens it **view-only**: the primary button is disabled and reads "Opens at Q<n> close (week <w>)"; the details still work.
- **Kept:** the tree is the Project's. It carries over between years with the bonus bank. A missed year ends the Project, and a New Run starts with an empty tree and bank.
- **Layouts:** each milestone's map has its own drawing, centred on the node: Capacity Engineering four corners, Design a staircase, Permitting a fan, Construction a street grid, Activation a U-turn, each with its own phone layout. See `design/tech-tree.md`.
- **Saves from Build 14** are redrawn on load: unlocks keep their ids, levels over a new cap are refunded to the bank at the price of buying them back (Build 14 saves don't record what each level cost), and an owned auto-clicker triangle becomes the renamed triangle plus line D's circle at level 2. See `design/tech-tree.md` section 3.
- **Built in 16.0:** the ten draft, token and perk ends (Capacity Lead, Long-Range Plan, Design Lead, Design Standards, Permit Lead, Friends at City Hall, Construction Manager, Ribbon Cutting, Activation Lead, Fiscal Close Champion), bought like every other end. Before 16.0 they said "Coming in the next update".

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

- **Year perk:** takes one of the permanent perk slots (always 6; since 15.1 no end adds a slot) until replaced.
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
[▭] Capacity Desk  (3 levels; ports A B C D)
 │
 ├─ THROUGHPUT   ○ Load Study Templates ─ □ Desk Follow-Ups ─ ▷ Second Analyst ─ ⬡ Single-Drop Path ─ ○ Queue Sweep ─ ▷ Capacity Planner ─ ◎ Capacity Lead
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
| ▷ Second Analyst | +1 permanent CE slot |
| ⬡ Single-Drop Path | Single-housing Jobs +6% faster in CE per level |
| ○ Queue Sweep | Jobs that waited 1+ day in the CE queue +8% faster per level |
| ▷ Capacity Planner | **Renamed in Build 15.0** (it was Desk Autopilot, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Capacity Lead | Drafts offer 4 cards instead of 3 |
| □ Survey Margin | Issue-added CE work −8% per level |
| ○ Data Hygiene | CE issues 4% less likely per level |
| ▷ Utilization Dashboard | **Ability: Forecast** (every 2 weeks): shows which milestone next week's issue will hit, if any |
| ⬡ Calculated Risk | CE Risky win chance +3% per level |
| ▷ War Room | **Ability: Escalate** (every 6 weeks): the open CE issue's Risky roll is an automatic win |
| ◎ Risk Register | Every CE Risky win pays bonus passings |
| □ Lessons Learned | After a CE Risky loss, the next CE Job is +10% faster per level |
| ◎ Post-Mortem | **New in Build 13 (branch 2's own end).** After a CE Risky loss, the next CE issue costs half |
| ⬡ Closeout Push | The last 20% of each Job's CE work goes +8% faster per level |
| ○ Sign-off Pay | Bonus passings per multi-housing Job finishing CE, once per Job, more per level |
| ▷ Hub Batching | Same-hub Jobs in the CE queue line up back to back. The second needs 10% less CE work. |
| □ Headroom | Jobs finishing CE deliver +1% raw passings per level |
| ▷ Node Split Program | **Ability: Node Split** (every 5 weeks): the next 5 Jobs to finish CE get +25% passings |
| ◎ Long-Range Plan | Token bank holds 5 instead of 3, plus 1 free token at each quarter close |
| ○ Desk Autopilot | **Line D.** Turns on the Capacity Engineering auto-clicker: 0.25 clicks a second per level at 1× (game time). It clicks the oldest active Capacity Engineering Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Macro Library | Capacity Engineering auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Second Monitor | The Capacity Engineering auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Batch Queries | The Capacity Engineering auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Lights-Out Desk | The Capacity Engineering auto-clicker clicks every active Capacity Engineering Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Utilization Dashboard, War Room, Node Split Program (`design/abilities.md`) and the auto-clicker line D. The ends Capacity Lead and Long-Range Plan came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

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
| ⬡ Simple Route Path | Single-housing Jobs +6% faster in Design per level |
| ○ Block Library | Multi-housing Jobs +5% faster in Design per level |
| ▷ CAD Station | **Renamed in Build 15.0** (it was Batch Plot, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Design Lead | One free reroll at each month close (no token used) |
| □ Walkout Notes | Issue-added Design work −8% per level |
| ○ Easement Check | Design issues 4% less likely per level |
| ▷ Right-of-Way Desk | **Ability: Reroute** (every 4 weeks): the open Design issue's Safe cost is cut by 75% |
| ⬡ Calculated Risk | Design Risky win chance +3% per level |
| ▷ Peer Review | **Ability: Second Look** (every 4 weeks): a failed Design Risky roll is rolled again at +15% odds (15 percentage points, up to 95%) |
| ◎ Design Review Board | Design Risky wins pay bonus. Three wins in a row pay double. |
| □ Passing Protection | Design Risky losses that cost passings cost 3% less per level |
| ◎ Contingency Route | **New in Build 13 (branch 2's own end).** Design Risky losses never cost passings |
| ⬡ Plot Review | The last 20% of each Job's Design work goes +8% faster per level |
| ○ Approval Pay | Bonus per multi-housing Job finishing Design, once per Job |
| ▷ Typical Section | Each Design Job after the first in a week needs 2% less work, up to 10% |
| □ Efficient Route | Jobs finishing Design deliver +1% raw passings per level |
| ▷ Value Engineering | **Ability: Redesign** (every 5 weeks): the 2 Jobs in Design with the most housings get +30% passings |
| ◎ Design Standards | Design perks +10%; each further level +5% *(Balance; 15.1: it no longer gives a perk slot; built in 16.0)* |
| ○ Batch Plot | **Line D.** Turns on the Design auto-clicker: 0.25 clicks a second per level at 1× (game time). It clicks the oldest active Design Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Script Library | Design auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Second Plotter | The Design auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Plot Spooler | The Design auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Overnight Plotting | The Design auto-clicker clicks every active Design Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Right-of-Way Desk, Peer Review, Value Engineering (`design/abilities.md`) and the auto-clicker line D. The ends Design Lead and Design Standards came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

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
| ▷ Plan Checker Liaison | **Ability: Pre-Submittal Meeting** (every 5 weeks): the next 2 Permitting issues are skipped |
| ⬡ Calculated Risk | Permitting Risky win chance +3% per level |
| ▷ Revision Desk | **Ability: Fast Resubmit** (every 5 weeks): a Job sent back to Design stays in Permitting, progress kept |
| ◎ Resubmittal Record | Permitting Risky wins pay bonus. Losses pay a quarter as much. |
| □ Saved Progress | A Job sent back for more drawings keeps 10% of its Permitting progress per level |
| ◎ Paperless Filing | **New in Build 13 (branch 2's own end).** Jobs sent back for more drawings keep all their Permitting progress |
| ⬡ Final Review | The last 20% of each Job's Permitting work goes +8% faster per level |
| ○ Issued Pay | Bonus per multi-housing Job finishing Permitting, once per Job |
| ▷ Standing Permit | Every 3rd Job from the same hub needs 25% less Permitting work |
| □ Wider Scope | Jobs finishing Permitting deliver +1% raw passings per level |
| ▷ Master Agreement | **Ability: Blanket Permit** (every 5 weeks): the 4 Jobs at the front of the Permitting queue start 75% done |
| ◎ Friends at City Hall | +1 extra token at any month close that beat its goal by 10% or more |
| ○ Status Bot | **Line D.** Turns on the Permitting auto-clicker: 0.25 clicks a second per level at 1× (game time). It clicks the oldest active Permitting Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Form Autofill | Permitting auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Second Bot | The Permitting auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Portal Sync | The Permitting auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Auto-Filing | The Permitting auto-clicker clicks every active Permitting Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Plan Checker Liaison, Revision Desk, Master Agreement (`design/abilities.md`) and the auto-clicker line D. The ends Permit Lead and Friends at City Hall came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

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
[▭] Laydown Yard  (3 levels; ports A B C D)
 │
 ├─ CREWS     ○ Tool Trailer ─ □ Foreman Calls ─ ▷ Second Crew Truck ─ ⬡ Single-Drop Crew ─ ○ Crew Coordination ─ ▷ Crew Dispatch ─ ◎ Construction Manager
 │
 ├─ LOCATES   □ Pothole First ─ ○ Locate Tickets ─ ▷ Spare Crew ─┬─ 1 ⬡ Calculated Risk ─ ▷ Utility Coordinator ─ ◎ Zero Incident Record
 │                                                               └─ 2 □ Backup Crew ─ ◎ Standby Crew
 │
 ├─ CLOSEOUT  ⬡ Punch List ─ ○ Build Pay ─ ▷ Mobilized Crew ─ □ Extra Drops ─ ▷ Night Shift ─ ◎ Ribbon Cutting
 │
 └─ DISPATCH  ○ Check-In Radio ─ □ Crew App ─ ▷ Dispatch Board ─ ⬡ GPS Tracking ─ ◎ Self-Dispatch
```

| Unlock | Effect |
|---|---|
| ▭ Laydown Yard | Opens the Construction map. Construction +5% speed. Levels 2 and 3: +1 to the level cap of the first upgrades on every line (1,000, then ×3 a level). |
| ○ Tool Trailer | Construction +4% speed per level |
| □ Foreman Calls | Clicks on Construction Jobs +10% per level |
| ▷ Second Crew Truck | +1 permanent Construction slot |
| ⬡ Single-Drop Crew | Single-housing Jobs +6% faster in Construction per level |
| ○ Crew Coordination | Jobs with 3+ housings +5% faster in Construction per level |
| ▷ Crew Dispatch | **Renamed in Build 15.0** (it was Check-In Radio, the auto-clicker, now line D's circle): +3 to the caps of the upgrades after it |
| ◎ Construction Manager | Once a month, keep one draft card in reserve to take in a later draft |
| □ Pothole First | Issue-added Construction work −8% per level |
| ○ Locate Tickets | Construction issues 4% less likely per level |
| ▷ Spare Crew | **Ability: Spare Crew** (every 4 weeks): +3 Construction slots for the rest of the week |
| ⬡ Calculated Risk | Construction Risky win chance +3% per level |
| ▷ Utility Coordinator | **Ability: Emergency Locate** (every 6 weeks): the open Construction issue costs nothing |
| ◎ Zero Incident Record | Construction Risky wins pay bonus. A month with no Construction issue pays a large bonus. |
| □ Backup Crew | Crew no-show delays −10% per level |
| ◎ Standby Crew | **New in Build 13 (branch 2's own end).** "Crew no-show" never costs anything |
| ⬡ Punch List | The last 20% of each housing's work goes +8% faster per level |
| ○ Build Pay | Bonus per multi-housing Job finishing Construction, once per Job |
| ▷ Mobilized Crew | When a housing finishes, the same Job's next housing builds 10% faster |
| □ Extra Drops | Jobs finishing Construction deliver +1% raw passings per level |
| ▷ Night Shift | **Ability: Night Shift** (every 5 weeks): Construction works at double speed for 3 workdays |
| ◎ Ribbon Cutting | Week cards last two weeks |
| ○ Check-In Radio | **Line D.** Turns on the Construction auto-clicker: 0.25 clicks a second per level at 1× (game time). It clicks the oldest active Construction Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Crew App | Construction auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Dispatch Board | The Construction auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ GPS Tracking | The Construction auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Self-Dispatch | The Construction auto-clicker clicks every active Construction Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Spare Crew, Utility Coordinator, Night Shift (`design/abilities.md`) and the auto-clicker line D. The ends Construction Manager and Ribbon Cutting came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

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
| ▷ Light Meter | **Ability: Re-Splice** (every 5 weeks): removes all issue-added work from every Activation Job |
| ⬡ Calculated Risk | Activation Risky win chance +3% per level |
| ▷ NOC Liaison | **Ability: Rollback** (every 5 weeks): undoes the added work from the last failed Activation Risky roll |
| ◎ Five Nines | Activation Risky wins pay bonus. A month where every Activation Risky roll won pays double. |
| □ Window Buffer | Slot losses from a missed maintenance window are 15% shorter per level |
| ◎ Standing Window | **New in Build 13 (branch 2's own end).** "Maintenance window missed" never costs a slot |
| ⬡ Final Sweep | The last 20% of each Job's Activation work goes +8% faster per level |
| ○ Turn-Up Pay | Bonus per multi-housing Job finishing Activation, once per Job |
| ▷ Cutover Batch | When 2+ Jobs clear on the same workday, each pays bonus worth 5% of its passings |
| □ Subscriber Count | Jobs clearing deliver +1% raw passings per level |
| ▷ Launch Party | **Ability: Launch Party** (every 5 weeks): Jobs clearing in the next 3 workdays deliver +25% raw passings |
| ◎ Fiscal Close Champion | Every month-close draft includes one Fiscal Close card |
| ○ Auto-Provisioning | **Line D.** Turns on the Activation auto-clicker: 0.25 clicks a second per level at 1× (game time). It clicks the oldest active Activation Job, each click worth a full Follow Up. **(Build 15.0; Build 14's auto-clicker triangle)** |
| □ Config Templates | Activation auto-clicks are worth 15% more per level. **(Build 15.0; new)** |
| ▷ Provisioning Server | The Activation auto-clicker also clicks the second-oldest active Job. **(Build 15.0; new)** |
| ⬡ Bulk Turn-Up | The Activation auto-clicker clicks 0.15 more times a second per level. **(Build 15.0; new)** |
| ◎ Zero-Touch Turn-Up | The Activation auto-clicker clicks every active Activation Job. Each further level: auto-clicks are worth 20% more. **(Build 15.0; new)** |

**Build 15.0:** every unlock above is in the game, including the abilities of Light Meter, NOC Liaison, Launch Party (`design/abilities.md`) and the auto-clicker line D. The ends Activation Lead and Fiscal Close Champion came with Build 16 (release 16.0). Ends have levels (section 2, "End levels"). Level caps: ○ 2, □ 4, ⬡ 8, ◎ 2 before any triangle; a triangle adds +3 to what comes after it; each node level after the first adds +1 to the first upgrades of every line. **(Balance)** The 14.0 follow-up reworked these abilities' cooldowns and effects (first pass, shown above; the original numbers are in `design/abilities.md` section 4).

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
| Quarter Close | Each quarter close pays bonus worth 5% of the quarter's raw passings (on top of the 3% quarterly budget every close pays) |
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
3. **Build 13.0, tech tree:**
   - Mockups first (`ArtBoards/R6-Tree.dc.html`, `R6-Tree-Phone.dc.html`), then the build spec `design/tech-tree.md`.
   - Engine: the five maps as data, level caps by shape and triangles, spans across the split, unlock order, costs, buying with bonus passings, every passive effect.
   - Quarter-close screen and view-only tree; save migration from Build 12 (empty tree, bank kept).
   - Deferred to the next update: abilities and the 3-ability limit, auto-clickers, and the draft, token and perk ends.
4. **Build 14.0, abilities:** the 15 abilities, the 3-slot picker, dock buttons and keys 1-3, the ability card on an issue and the offer on a lost roll, per-Job tracking of issue-added work, the 5 auto-clickers, and each week's issue planned a week ahead (so Forecast is exact); save migration from Build 13 (`design/abilities.md`).
5. **Build 15.0, tech tree rework** (done; `design/tree-v2.md`, `design/tech-tree.md`): four lines from a centred node, line D auto-clickers, caps by shape, node and end levels; save migration from Build 14. **Next:** the ten draft, token and perk ends (Round 9 mockups first; levels in `design/tree-v2.md` section 3).
6. **Cards:** the 165-card pool and the new draft rules.
7. **Issues:** new Risky odds and rewards, Crew no-show fix, permit-stamp animation.

Then roadmap step 5, Balance, tunes everything marked *(Balance)*.
