> Copied from the Build 15.0 design-chat spec (Dec 7, 2026) as agreed; kept as written. How Build 15.0 applied it, and the decisions taken where the spec left room (refunds at the plain price since 15.0b, the larger tree popup, the layouts), are in `design/tech-tree.md`.

# Build 15.0: tech tree rework (four legs, HFC rules)

From the design chat, Dec 7, 2026. Replaces the tree rules in `design/tech-tree.md` and section 2 of `design/economy.md`. Mockup: `ArtBoards/R8-Tree-CE.dc.html` (Capacity Engineering, desktop; a markup reference that needs a `support.js` not included, so read it, don't run it). Numbers marked *(Balance)* are first passes for the Balance step.

The look is ours, inspired by HFC plant maps. Players never see the words tap, amplifier, splitter, fiber node, leg, terminator, end of line or plant map (unlock names such as Node Split Program are fine). They see upgrade, level, level cap, and the line and unlock names.

---

## 1. Rules

### Pieces

| Piece (design name) | Drawn as | Rule |
|---|---|---|
| Start node | rectangle, ports A, B (left corners) and C, D (right corners) | The first unlock of each map. It now has **3 levels**. Each level after the first adds **+1 level cap** to every upgrade fed by the node (see "Node-fed"). *(Balance)* |
| 2-way upgrade | circle | Level cap **2** |
| 4-way upgrade | square | Level cap **4** |
| 8-way upgrade | **hexagon** (6 sides; today's maps draw 8: fix it everywhere, code and docs) | Level cap **8** |
| Amplifier | plain triangle pointing the way the line runs | Bought once. Adds **+3** to the level cap of every upgrade **after** it on its line, up to the next amplifier or the end of the line *(Balance)*. Never raises anything before it. Some also give an ability or a slot (as now). |
| Splitter | the circle with parallel legs (as built in 13.0) | Not an unlock; drawn only. Branches never re-join. An amplifier's boost carries through a splitter into every branch, up to the next amplifier on each. |
| End of line | a circle with a heavy ring and a centre dot (today's bullseye look) | A **normal upgrade with levels**: cap 2, and the amplifier before it raises it like any other upgrade. Level 1 gives the end's effect; each further level adds its step (section 3). The most expensive unlock on its line, and the biggest payoff. |

- **Node-fed:** the upgrades on a line before its first amplifier.
- **Order:** an unlock needs the one before it on its line (level 1 for an upgrade). The node needs nothing; every line's first unlock needs the node at level 1.
- **Nothing is ever drawn as terminated.** Unbuyable things keep today's locked look.

### The four lines

Every map's node has four legs, **A to D**, leaving from the node's **top and bottom edges** (A and C from the top, B and D from the bottom; the port letters sit in the node's corners, A and B on the left). A, B and C are today's three lines, in today's order. **D is new: the auto-clicker line**, the same five unlocks on every map with milestone-specific names.

Shape pattern on every map:

| Line | Pattern |
|---|---|
| A | ○ □ ▷ ⬡ ○ ▷ ◎ |
| B | □ ○ ▷ then a split: branch 1 ⬡ ▷ ◎ · branch 2 □ ◎ |
| C | ⬡ ○ ▷ □ ▷ ◎ |
| D | ○ □ ▷ ⬡ ◎ |

27 unlocks per map (the node, 7 + 8 + 6 + 5), 135 in all. Tab counts read "x / 27".

**Side branches (21.0 to 23.0).** Capacity Engineering's line A also splits right after its first upgrade: ○ then a split into the main line (□ ▷ ⬡ ○ ▷ ◎, as before, with the same positions and prices) and a side branch □ ◎: **Intake Calls** and **Standing Intake** (section 2). That map has 29 unlocks, and its tab reads "x / 29". Every split on every map is an outline only, bought or not, with a clear gap (16 or more between the edges) to the upgrade before it, so it never reads as a bought upgrade. The splitter, the boundaries and the brightness of the lines work as on line B; in the data a side branch is a line's `side: { after, nodes }`, its branch is `'S'`, and the drawing's `split` and `S` place it.

- Intake Calls has 4 levels and Standing Intake 1, never more (`maxLevel`). Nothing raises them, so they are not in the node's "first upgrades" and no boundary holds them.
- Prices are the normal ones for their positions (2 and 3 along the line): 900 × 1.5 for Intake Calls' first level, 10 × 900 × 1.5² for Standing Intake, both × 1.1 per level owned. After the node and Load Study Templates, Intake Calls costs **1,630**, so the three cost 3,620 together.

**Construction's side branch (22.0; moved in 23.0).** Its line D splits right after Check-In Radio: ○ then the main line (□ ▷ ⬡ ◎, same positions and prices as before) and □ ◎: **Steady Hand** and **Next in Line** (`hold-and-robots.md`). That map has 29 unlocks too, 139 in all. In 22.0 the split was on line A, after Foreman Calls; line A is one line again.

- Steady Hand has 4 levels and Next in Line 1, never more (`maxLevel`). A held click counts for half a click.
- **Labels and rings:** every label keeps a small clear gap (about 2 to 4 px) from every ring, its own when selected too.
- **Texts side by side:** two names on one row keep at least 12 px between them on desktop and 8 on a phone; a name beside a line's heading ("A · CREWS") 18 and 10. `SIDE_GAP` in `src/tree.js`; checked by `checkDrawing` and the flows `tree-maps` and `tree-rings-*`.
- Prices are the normal ones for their positions (2 and 3 along the line), before the ×1.1 per level owned:

| | Level 1 | 2 | 3 | 4 | Next in Line |
|---|---|---|---|---|---|
| On line A (22.0) | 2,030 | 3,240 | 5,180 | 8,290 | 30,380 |
| **On line D (23.0)** | **1,350** | **2,160** | **3,460** | **5,530** | **2,500**, always (20,250 by the rule) |

  Bought first, the node, Check-In Radio and Steady Hand cost 1,000 + 990 + 1,630 = **3,620** (6,320 in 22.0).
- **Next in Line always costs 2,500** *(Balance: `NEXT_IN_LINE_PRICE` in `src/tree.js`)*, whatever else is owned: no ×1.1 per level owned, and owning it does not count as a level that makes other unlocks dearer. The rule would price it like a line's biggest payoff; it is a comfort upgrade, meant to be bought soon after Steady Hand, whose first level opens it. Runs that own it keep it, without a refund.
- **Old saves** keep both upgrades, their levels and the bank, with no new save format. An unlock already owned stays open whatever is before it, so Steady Hand works and takes further levels without Check-In Radio; its details then say "Already owned" where its need would be.

### Line A's second amplifier

It no longer holds the auto-clicker (that moves to line D). It becomes a plain amplifier (+3 only) with a new name:

| Map | Old (auto-clicker) | New amplifier |
|---|---|---|
| Capacity Engineering | Desk Autopilot | Capacity Planner |
| Design | Batch Plot | CAD Station |
| Permitting | Status Bot | Permit Clerk |
| Construction | Check-In Radio | Crew Dispatch |
| Activation | Auto-Provisioning | Cutover Desk |

### The D line (auto-clicker)

| Shape | CE | Design | Permitting | Construction | Activation | Effect |
|---|---|---|---|---|---|---|
| ○ | Desk Autopilot | Batch Plot | Status Bot | Check-In Radio | Auto-Provisioning | Turns the milestone's auto-clicker on: **0.25 clicks a second per level** at slow speed (game time; it clicks the oldest active Job; a click is worth a player click) |
| □ | Macro Library | Script Library | Form Autofill | Crew App | Config Templates | Auto-clicks worth **+15% per level** |
| ▷ | Second Monitor | Second Plotter | Second Bot | Dispatch Board | Provisioning Server | +3 caps after it; the auto-clicker **also clicks the second-oldest** active Job |
| ⬡ | Batch Queries | Plot Spooler | Portal Sync | GPS Tracking | Bulk Turn-Up | **+0.15 clicks a second per level** |
| ◎ | Lights-Out Desk | Overnight Plotting | Auto-Filing | Self-Dispatch | Zero-Touch Turn-Up | L1: clicks **every** active Job in the milestone; each further level: auto-clicks +20% |

D line names (shown as "D · NAME"): CE **Autopilot**, Design **Plotting**, Permitting **Bots**, Construction **Dispatch**, Activation **Provisioning**.

All *(Balance)*. The ticking icon and its rules from 14.0 stay.

---

## 2. Unlocks on each map

Every existing unlock keeps its name, shape, effect and line; only its place in the rules above changes. Lines A, B (with branches 1 and 2) and C, in order from the node:

- **CE:** A Throughput: Load Study Templates, Desk Follow-Ups, Second Analyst, Single-Drop Path, Queue Sweep, Capacity Planner, Capacity Lead; its side branch *(21.0)*: Intake Calls, Standing Intake. B Forecasting: Survey Margin, Data Hygiene, Utilization Dashboard, split: 1 Calculated Risk, War Room, Risk Register; 2 Lessons Learned, Post-Mortem. C Delivery: Closeout Push, Sign-off Pay, Hub Batching, Headroom, Node Split Program, Long-Range Plan.
- **Design:** A Drafting: CAD Templates, Hotkeys, Second Drafter, Simple Route Path, Block Library, CAD Station, Design Lead. B Walkout: Walkout Notes, Easement Check, Right-of-Way Desk, split: 1 Calculated Risk, Peer Review, Design Review Board; 2 Passing Protection, Contingency Route. C Delivery: Plot Review, Approval Pay, Typical Section, Efficient Route, Value Engineering, Design Standards.
- **Permitting:** A Filing: Form Library, Status Calls, Second Permit Tech, Over-the-Counter Path, Bundled Submittal, Permit Clerk, Permit Lead. B Plan Check: Pre-Check, Complete Packets, Plan Checker Liaison, split: 1 Calculated Risk, Revision Desk, Resubmittal Record; 2 Saved Progress, Paperless Filing. C City Hall: Final Review, Issued Pay, Standing Permit, Wider Scope, Master Agreement, Friends at City Hall.
- **Construction:** A Crews: Tool Trailer, Foreman Calls, Second Crew Truck, Single-Drop Crew, Crew Coordination, Crew Dispatch, Construction Manager. Line D's side branch *(23.0)*: Steady Hand, Next in Line. B Locates: Pothole First, Locate Tickets, Spare Crew, split: 1 Calculated Risk, Utility Coordinator, Zero Incident Record; 2 Backup Crew, Standby Crew. C Closeout: Punch List, Build Pay, Mobilized Crew, Extra Drops, Night Shift, Ribbon Cutting.
- **Activation:** A Cut Night: Splice Kits, Bridge Calls, Second Splice Crew, Quick Cut Path, Same-Hub Cut, Cutover Desk, Activation Lead. B Light Levels: Clean Connectors, Pre-Sweep, Light Meter, split: 1 Calculated Risk, NOC Liaison, Five Nines; 2 Window Buffer, Standing Window. C Turn-Up: Final Sweep, Turn-Up Pay, Cutover Batch, Subscriber Count, Launch Party, Fiscal Close Champion.

Per-level effects of upgrades stay as in `design/economy.md`; caps change with the new shapes *(Balance)*.

---

## 3. End-of-line levels

Level 1 is today's effect. "Each further level" is the step. *(Balance)*

**Build 16 (release 16.0):** the 10 draft, token and perk ends (marked *16.0* below) are built and buyable like every other end (cap 2, 5 after their triangle); in 15.x they said "Coming in the next update". Their numbers live in `src/config.js` `ends` *(Balance)*. All other ends have worked with levels since 15.0.

| Map | End | Level 1 | Each further level |
|---|---|---|---|
| CE | Capacity Lead *(16.0)* | Drafts offer 4 cards | L2: 5 cards; after that +10% chance a draft card rolls one tier higher |
| CE | Risk Register | CE Risky wins pay bonus | Payout +50% |
| CE | Post-Mortem | After a CE Risky loss, the next CE issue costs half | That issue costs 10 points less (40%, 30%…) |
| CE | Long-Range Plan *(16.0)* | Token bank 5, +1 token each quarter close | Token bank +1 |
| Design | Design Lead *(16.0)* | One free reroll at each month close | +1 free reroll at each quarter close |
| Design | Design Review Board | Design Risky wins pay bonus; three in a row pay double | Payout +50% |
| Design | Contingency Route | Design Risky losses never cost passings | Design Risky losses add 15% less work |
| Design | Design Standards *(16.0)* | Design perks +10% *(15.1: no longer a perk slot)* | Design perks +5% |
| PER | Permit Lead *(16.0)* | Upgrade tokens raise a card two tiers | 15% chance an upgrade uses no token |
| PER | Resubmittal Record | Permitting Risky wins pay bonus; losses pay a quarter as much | Payout +50% |
| PER | Paperless Filing | Jobs sent back from Permitting keep all Permitting progress | Any Design redo is 15% faster |
| PER | Friends at City Hall *(16.0)* | +1 token at a month close beaten by 10%+ | The threshold drops 2 points (8%, 6%…) |
| CON | Construction Manager *(16.0)* | Once a month, keep one draft card in reserve | L2: twice a month; after that 20% chance the reserved card rises a tier |
| CON | Zero Incident Record | Construction Risky wins pay bonus; a month with no Construction issue pays a large bonus | Both payouts +50% |
| CON | Standby Crew | "Crew no-show" never costs anything | Construction issues 3% less likely |
| CON | Ribbon Cutting *(16.0)* | Week cards last two weeks | Week card effects +10% |
| ACT | Activation Lead *(16.0)* | S odds in drafts doubled (3% → 6%) | S odds +1 point |
| ACT | Five Nines | Activation Risky wins pay bonus; a month where every Activation Risky roll won pays double | Payout +50% |
| ACT | Standing Window | "Maintenance window missed" never costs a slot | Activation issues 3% less likely |
| ACT | Fiscal Close Champion *(16.0)* | Every month-close draft includes one Fiscal Close card | Fiscal Close card payouts +10% |
| all | the D-line end | see section 1 | auto-clicks +20% |

*15.1 change (agreed after the spec):* Design Standards no longer gives perk slots. The hand is always 6 perks (see also `design/economy.md`, "Future prestige ideas": cards kept from year to year take regular slots). Its new effect is Design perks +10% at level 1 and +5% for each further level *(Balance)*. Built in 16.0.

### Round 9 screen rules (settled)

Settled in 15.1 for the end-reward screens that come with the ten ends. Built in 16.0 (boards `design/boards/R9-*.dc.html`; `design/design-system.md`, "End reward marks").

- **Capacity Lead (4 or 5 draft cards).** On a phone the draft uses the same two-column grid of tilted card faces as every other card grid (an odd last card centred on its own row). On the desktop the cards stay in one row.
- **Design Lead (free rerolls).** Free rerolls are use-it-or-lose-it at that draft: any not used are gone when the draft closes. They are used before any paid reroll. The button reads **"Reroll · FREE"** with a count of the free rerolls left.
- **Construction Manager (reserve).** The reserve is an **extra** card on top of the normal pick (it does not use the pick). There is one reserve slot, to the left of the hand, drawn with a dashed outline and a **RESERVED** stamp, and hidden until the end is owned. A reserved card shows at the left of later drafts behind a dimension-line divider and can be taken as that draft's pick. It never expires. Reserving a new card while one is held asks before replacing it.

---

## 4. Costs

Keep the 13.0 formula, applied to the new positions *(Balance)*:

- Node: level 1 1,000; each further level ×3.
- Upgrade level L+1 at position p along its line from the node: 900 × 1.5^p × 1.6^L. Branch positions continue after the split.
- Amplifier 4×, end of line 10× the level-1 price at its position, then ×1.6 per further level like any upgrade.
- Everything × 1.1^(levels owned anywhere), except Next in Line *(23.0)*: a fixed 2,500, and not counted. The runaway this causes in long games is already in the Balance backlog; don't fix it here.
- Re-run `tests/tree-costs.js` and report the unlocks-per-close table. Re-tune constants only if early closes buy clearly more than about 1 unlock (2 at Y1 Q1–Q2).

---

## 5. Drawing

Each map keeps the look of `R8-Tree-CE`:

- **Node centred** in the map area; legs leave from its top and bottom edges and every line builds outwards from the middle.
- **Lines are never solid:** each line has its own dash pattern (A long dashes, B dash-dot, C short dashes, D dot-dash), the same on every map. Bought stretches are brighter and thicker; locked ones faint.
- **Unlock states as now:** not bought = dotted outline (locked ones also faded with the hatch); bought = solid outline and fill.
- **Colours:** A blue `#5AB8FF`, B amber `#FFB547`, C light violet `#B79BFF`, **D silver `#D6CEF5`**; node brand violet.
- **Line labels:** "A · THROUGHPUT" and so on, near where each leg leaves the node.
- **Selected amplifier (15.3; board `R8-Raised-Marker`, panel B, without its tag):** one dashed boundary round the stretch it raises: the line from just outside its selected ring (and outside the keyboard focus ring) to the next amplifier (not including it). When the amplifier sits just before the splitter, the boundary takes the splitter in and follows both legs as one shape; where the two rings nearly touch, it starts midway between them. Selecting the node draws one per line round the upgrades before that line's first amplifier (up to four); they may touch but never overlap. The boundary is `#F2EEFF` at 0.8, 1.4px, dashed `5 3`, filled `#F2EEFF` at 0.035. It keeps an even 18px from the line's centre on every side, diagonals included, with corners rounded to 8px inside and out. It starts with one square cut across one straight run, never across a bend, and has no notches: thin slots where two runs' bands meet are closed, and tiny stairs (both sides under 16px, too short to round) are filled. Where the splitter's two legs leave the single line, the band widens by the splitter's radius in one clean step. It sits in front of the grid and behind the upgrade shapes and labels, and is built from each map's own lines, never placed by hand. It carries no tag and its edge is unbroken: the boundary shows where, the details panel lists what is raised. Labels do not move for it: while a boundary shows, label text knocks the dashes out under its letters. "CAPS +3" and its leader never touch the boundary: the note flips to another side of the amplifier, or runs further out on its leader (phone Capacity Engineering, Utilization Dashboard). On the phone Activation map, Light Meter's name sits above it to leave room. The selected ring, the affordable ring and the tab dots are unchanged; the boundary is a dashed shape round a whole stretch, never a ring round one shape. Keyboard focus on an unlock shows the map's own dashed focus ring; a click or tap shows none.
- **Info panel** on the right as today, now with a "Raises" row for amplifiers (and for the node: "Raises: the first upgrades on every line").
- **CAD details**, faint and never over labels: centre lines on the node, a dimension line over one run with its upgrade count, construction overshoots at a few corners, sheet reference numbers on an edge, and a small title block under the info panel ("SHEET CE-1 CAPACITY ENGINEERING", "DES-2", "PER-3", "CON-4", "ACT-5"). Add other drafting touches that fit the established aesthetic (`design/design-system.md`), sparingly.
- **A different layout on each map**, all following the rules above:
  - CE, "four corners": each line runs out and turns one corner (the mockup).
  - Design, "staircase": lines step outwards in short runs and 45° drops.
  - Permitting, "fan": the four lines spread at different angles and run long and straight.
  - Construction, "street grid": right-angle turns around blocks; the split sits at an intersection.
  - Activation, "U-turn": lines loop back around the node so the ends finish near where they started.
- **Phone:** each map gets its own phone layout following the same rules (as 13.0 did).
- Readability rules: no crossings, no overlaps, labels at least 4px apart, desktop names at least 11px and levels at least 9px.

### Built in 16.0: rules across the ends, and the defaults kept

The Round 9 spec and this table agree on every number; where the spec left a choice open, 16.0 does this:

- **Tier rises** (Capacity Lead from level 3, the reserve from level 3) never go past S; Fiscal Close cards have no tier and never rise. A risen card shows a green **+1 TIER** stamp and its new tier; the mark stays in the draft (the card goes into play plain).
- **Capacity Lead** adds its cards to every draft: weekly, month close and the once-a-year opening draft (5 + 2 = 5 cards there at level 2, one per milestone), and its tier roll applies there too, so an opening card can rise above its usual C/B.
- **Tokens never exceed the bank limit** (3; Long-Range Plan 5, +1 a level). A token earned at the limit is lost, the month's own, Friends at City Hall's and Long-Range Plan's alike. The counters show the limit ("3 / 5").
- **Long-Range Plan's quarter token** is paid at every quarter close (weeks 12, 24, 36, 48), met or missed.
- **Friends at City Hall:** the month's raw passings must beat its base goal by at least the threshold (10%, 2 points lower a level, never below 0). The month banner shows how far the month beat (or missed) its goal only when this end is owned.
- **Design Lead:** a quarter close is also a month close, so it gets both (level 1: one; level 3: 1 + 2). None at a weekly draft. Free rerolls go first; they do not use the one paid reroll (that stays available). A free reroll redraws every offer except Fiscal Close Champion's card.
- **Permit Lead:** the upgrade still costs 2 tokens and needs both to press (`rerolls.upgradeCost`); from level 2 the free chance rolls when the upgrade is made, and a free upgrade spends none.
- **Design Standards and Ribbon Cutting** boost the number on the card face (and in play); when both apply to a card they add. Boosted numbers round to whole numbers (a 1-slot card stays 1 slot).
- **Activation Lead:** the extra S weight is taken from C, so the weights still total 100 (S 6% at level 1, exactly).
- **Fiscal Close Champion:** a month-close draft (quarter closes too) always holds a Fiscal Close card, tagged **CHAMPION**: a dealt one is tagged, or the last offer becomes one of the Fiscal Close cards not in play. None when both are in play. Its payout boost shows on the Fiscal Close card faces.
- **Ribbon Cutting:** a week card taken while it is owned lasts two weeks ("2 wk", then "1 wk"); it is not dealt again while it is still in play.
- **Construction Manager:** reserving does not use the pick; the reserved card leaves that draft and its family is never dealt while it waits. The month-close draft counts toward the month it closes. Level 2 labels the buttons "Reserve · 2 left" / "Reserve · 1 left". The reserve is never offered in the opening draft (it waits for the first draft of the year). Replacing returns the old card to the pool. It never expires, over a year end too. The level 3+ tier roll happens when the card is reserved.
- **Migration from Build 15:** no card reserved, no reserves used, no free rerolls, week cards in play keep their one week, and the ten ends start at level 0 (Build 15 could not sell them; any level found is refunded at its price).

---

## 6. Migration from Build 14

Bump `SV.BUILD`; the release is 15.0.

- Every owned unlock keeps its id and ownership. The node becomes level 1.
- Caps are recomputed under the new rules. Any level above its new cap is removed and its exact cost refunded to the bonus bank. Levels below a new, higher cap stay.
- Ends that were bought become level 1.
- If the player owned line A's second amplifier (the old auto-clicker), the D line's first upgrade starts at **level 2** (so the auto-clicker keeps running). The amplifier itself stays owned under its new name.
- Abilities, slots and cooldowns are unchanged.
- Tell the player once, at load, in plain words: "The tech tree was redrawn. Your upgrades carried over; any levels above a new cap were refunded."

---

## 7. Tests and docs

- Unit: caps by shape; amplifier boosts only after itself, through a split, up to the next amplifier; node levels; D-line effects (rate, weight, second-oldest, every Job); end levels; costs; migration (clamp, refund, auto-clicker carry-over).
- Browser: every map, desktop and phone, passes the no-crossing / no-overlap / label-gap checks; a selected amplifier's boundary holds exactly the right upgrades (15.3; one per line for the node); the info panel's Raises row.
- `tests/tree-costs.js` table.
- Docs: rewrite `design/tech-tree.md`; update section 2 and the per-milestone maps in `design/economy.md` (hexagon, not octagon, everywhere); copy this spec to `design/tree-v2.md`.
- Screenshots `15.0-`: all five maps on desktop (an amplifier selected) and on phone; the node selected; the migration message.
