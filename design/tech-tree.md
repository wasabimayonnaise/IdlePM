# Idle PM: tech tree build spec (Build 13.0)

Agreed in design chat, Dec 6, 2026. Read with `design/economy.md`. The mockups are `ArtBoards/R6-Tree.dc.html` (desktop) and `ArtBoards/R6-Tree-Phone.dc.html` (phone). They are canvas files that don't run on their own: read their markup for layout, colours and sizes.

---

## 1. Rule changes to put into economy.md

### Shapes are levels

| Shape | Levels before any triangle |
|---|---|
| Circle | 3 |
| Square | 4 |
| Octagon | 5 |

- Each triangle adds **+3 levels** to the cap of every upgrade around it (its span), as before.
  - Example: a square between two triangles that are both bought caps at 4 + 3 + 3 = 10.
- The same shape pattern is used on every milestone's map:

| Line | Pattern (▷ = triangle, ◎ = end) |
|---|---|
| Line 1 | circle, square, ▷, octagon, circle, ▷, ◎ |
| Line 2 | square, circle, ▷, then a split: **branch A** octagon, ▷, ◎ · **branch B** square, ◎ |
| Line 3 | octagon, circle, ▷, square, ▷, ◎ |

### Splits never re-join

After a split, each branch is its own line with its own end.

- **Branch A:** keeps the old order (tap, triangle, end).
- **Branch B:** its tap now runs to a **new end**.
- **Unlock order:** both branches need the triangle just before the split.
- **Span:** that triangle's span reaches into both branches, up to the next triangle or end on each.

New ends for branch B:

| Milestone | Branch B | New end | Effect |
|---|---|---|---|
| Capacity Engineering | Lessons Learned | **Post-Mortem** | After a CE Risky loss, the next CE issue costs half |
| Design | Passing Protection | **Contingency Route** | Design Risky losses never cost passings |
| Permitting | Saved Progress | **Paperless Filing** | Jobs sent back for more drawings keep all their Permitting progress |
| Construction | Backup Crew | **Standby Crew** | "Crew no-show" never costs anything |
| Activation | Window Buffer | **Standing Window** | "Maintenance window missed" never costs a slot |

That gives **22 unlocks per milestone, 110 in total.** Update the five plant-map diagrams and the unlock tables in economy.md to match.

### Line colours

| Part | Colour |
|---|---|
| Line 1 | blue `#5AB8FF` |
| Line 2 | amber `#FFB547` (a **new token**, `tree-amber`; add it to design/tokens.json and tokens.css) |
| Line 3 | light violet `#B79BFF` |
| Start node and trunk | brand violet `#9B7BFF` |

- Every milestone uses the same three colours by line position.
- Line names:

| Milestone | Line 1 | Line 2 | Line 3 |
|---|---|---|---|
| Capacity Engineering | Throughput | Forecasting | Delivery |
| Design | Drafting | Walkout | Delivery |
| Permitting | Filing | Plan Check | City Hall |
| Construction | Crews | Locates | Closeout |
| Activation | Cut Night | Light Levels | Turn-Up |

### Player-facing words

The game never shows the words tap, amplifier, splitter, terminator, fiber node, span or plant map. Those are our design names only.

- In the game, say **upgrade**, **level**, **level cap**, the line name and the unlock name.
- For example: "Raises the level cap of the 4 upgrades around it by 3."

---

## 2. The tree screen

It uses the standard popup frame: 880 × 620 on desktop, full width minus 24px on phone.

### Header

- Overline "Quarter close · Q1 · Year 1" and the title "Tech tree".
- On the right:
  - Abilities 0 / 3 (desktop only).
  - Bonus bank, as a gold number.

### Milestone tabs

- Five tabs styled like the route stations: a round badge with CAP / DES / PER / CON / ACT and an unlock count (e.g. 4 / 22).
- The selected tab has a filled violet badge and a glowing underline.
- A badge whose milestone has any unlock gets a violet ring.

### Map

Each milestone has its own **route shape**: the same unlocks, rules, prerequisites and line colours, only the drawing differs (Build 13.0 follow-up). The drawings are per-milestone data in `src/tree.js` (`ROUTES`; `layout()` turns them into points, bends and label boxes).

**Desktop** (the map area stays 560 × 404):

| Milestone | Route | Drawing |
|---|---|---|
| Capacity Engineering | **Trunk** | The start node on the left feeds a vertical trunk; the three lines run left to right; branch B leaves the split, drops and runs beside branch A. |
| Design | **Staircase** | A vertical trunk; each line runs right and steps down with 45° jogs; at the split, branch A steps on and branch B drops straight down. |
| Permitting | **Fan** | The start node at the left middle; the three lines fan out up-right, straight and down-right (the first upgrades sit on the slopes), then run level; branch B rises above its line. |
| Construction | **Street** | A main run along the top from the start node; the three lines drop down from it (line 3 first and deepest, line 1 last), then run right; branch B goes straight down. Line 1's names alternate above and below. |
| Activation | **U-turn** | A vertical trunk; lines 1 and 3 run out, bend round with 45° corners and come back towards the start (line 1 above, line 3 below); line 2 runs straight through the middle with its split, branch B rising into the space the U-turn leaves. |

- The line name sits by each line's start, in its colour. Names go under the shapes (or beside them on slopes and drops), with the level ("2/3") under the name.

**Phone** (342 wide; the map is 470–500 tall and the popup body scrolls): three columns top to bottom, short names beside the shapes (full names in the details box), each milestone with its own bends and split direction:

| Milestone | Phone drawing |
|---|---|
| Capacity Engineering | A bus under the start node; branch A continues down the middle column, branch B crosses right and runs under line 3. |
| Design | The bus steps down to the right like a staircase (each column starts lower); branch B drops straight down the middle, branch A crosses right and runs under line 3. |
| Permitting | The three lines fan out from the start node (the first upgrades of lines 1 and 3 on the slopes); branch A continues down, branch B crosses right under line 3. |
| Construction | A street from the start node in the top-left corner; branch A continues down the middle, branch B runs down the gap on the left, its names to its left. |
| Activation | A bus to both sides; lines 1 and 3 run down the outer columns and turn back along the bottom towards the middle; line 2 runs down the middle, branch B to its right. |

**Drawing rules** (every map, desktop and phone; checked by the unit tests with estimated text widths and by the browser flow `tree-maps` with the real ones, in both browsers, also with each triangle selected):
- Only straight and 45° segments.
- No line crosses or touches another line, except where a line leaves the trunk or the split.
- No line runs through a shape other than the two it joins.
- No label touches another label, a shape or a line: a long name wraps to two lines (at a space or after a hyphen, e.g. "Over-the- / Counter") instead.
- Everything fits the map area.

### States, in the line's colour

| State | Shape | Line into it |
|---|---|---|
| Owned | Stroke 2.5px in the line colour. Fill in the line colour at about 20% + 45% × (level / cap) opacity, so fuller means more levels. | Solid 2.5px |
| Buyable now | Dark fill, 2px stroke in the line colour, soft glow | Solid 2px at 75% |
| Locked | Dark fill, dashed stroke in the line colour at 45% | Dashed, line colour at 35% |

- **Ends:** a **bullseye** in the line colour, a circle with a dot in the middle, the size of a circle upgrade. Filled (line colour at 65%, the dot dark) once owned; buyable and locked like the other shapes (the dot in the line colour, at 45% when locked). No level count under it.
- **Triangles** point along their line (right, down, along a slope, or back towards the start on a U-turn).
- **Selected unlock:** a white ring.
- **Selected triangle:** also draws a dashed band, in the line colour, around the upgrades it raises, labelled "CAPS +3".

### Details panel

The panel sits on the right on desktop and below the map on phone. It shows:

- The line name (in its colour) and the unlock name.
- The effect in plain words.
- For a triangle: the list of upgrades it raises, with old → new caps (e.g. "Desk Follow-Ups 1/4 → 1/7").
- What it needs (green ✓ when met), the cost in gold, and the bank after buying.

### Footer

- **Desktop:** "Back to board" and "Abilities · 0 / 3" on the left, and one primary button on the right: "Buy <name> · <cost>".
- **Phone:** a row with "Board" and "Abilities · 0/3", then the full-width primary button.

### When it opens

- **At each quarter close** (after weeks 12, 24, 36, 48), after the week report and draft. At week 48 it opens from the year result of a **passed** year, before Start Year 2.
- **Between closes**, the Tech tree button opens it **view-only**:
  - The primary button is disabled and reads "Opens at Q<n> close (week <w>)".
  - The details panel still works.

---

## 3. What this build includes

- **Engine:**
  - Unlock state per Project: levels per upgrade, owned triangles and ends.
  - Cap maths with spans across splits, unlock order and costs.
  - Effects applied in the game for everything below, except the deferred list.
- **Kept and reset:** tree state carries over between years in a Project. A missed year or New Run resets it, with the bank.
- **Costs** go in src/config.js (`tree`); see "Costs" below for the tuned formula.
- **Deferred to the next build**, but still shown on the map:
  - **Abilities:**
    - Forecast, Escalate, Node Split
    - Reroute, Second Look, Redesign
    - Pre-Submittal Meeting, Fast Resubmit, Blanket Permit
    - Spare Crew, Emergency Locate, Night Shift
    - Re-Splice, Rollback, Launch Party
  - **Auto-clickers:** Desk Autopilot, Batch Plot, Status Bot, Check-In Radio, Auto-Provisioning.
  - **The draft, token and perk ends:**
    - Capacity Lead, Long-Range Plan
    - Design Lead, Design Standards
    - Permit Lead, Friends at City Hall
    - Construction Manager, Ribbon Cutting
    - Activation Lead, Fiscal Close Champion
  - **How deferred items behave:**
    - A **triangle** whose extra is deferred can still be bought for its level-cap raise (and any slot or other passive it has). Its details say "Ability: coming in the next update."
    - A **deferred end** shows "Coming in the next update" and can't be bought yet.
  - The **Abilities button** shows 0 / 3 and opens a simple "Coming in the next update" note.

---

## Costs (tuned in the Build 13.0 follow-up)

The price of the next step in bonus passings, with *n* = levels already bought anywhere in the tree (each upgrade level, start node, triangle and end counts once) and *p* = the unlock's position along its line (0-based; branch positions continue after the split):

| Step | Price |
|---|---|
| Start node | 800 × 1.1^n |
| Upgrade, level L + 1 | 700 × 1.5^p × 1.6^L × 1.1^n |
| Triangle | 4 × 700 × 1.5^p × 1.1^n |
| End | 10 × 700 × 1.5^p × 1.1^n |

Rounded to 10. `config.tree`: `startCost 800, baseCost 700, posGrowth 1.5, levelGrowth 1.6, triangleMult 4, endMult 10, ownedGrowth 1.1, roundTo 10`. The 1.1^n term (new) makes every purchase raise later prices; without it a player sweeps up every cheap first step at once (five start nodes and fifteen first upgrades all cost about the same).

**How it was tuned:** `node tests/tree-costs.js` plays seeds 1–10 with the `good` autoplay player through Year 1 and, where won, Year 2. At each quarter close it buys the cheapest unlock it can afford, counting one that continues a line it has started at 0.7 of its price, until the bank runs short. The table counts purchases (each upgrade level is one) and gives medians over the runs that reached that close:

| Close | Runs | Unlocks bought (median) | Bank before | Bank left after (median) |
|---|---:|---:|---:|---:|
| Y1 Q1 | 10 | 2 | 2202.5 | 612 |
| Y1 Q2 | 10 | 1.5 | 1921 | 652 |
| Y1 Q3 | 10 | 0.5 | 1065.5 | 569.5 |
| Y1 Q4 | 4 | 2 | 4301 | 920 |
| Y2 Q1 | 4 | 1.5 | 2918 | 731 |
| Y2 Q2 | 4 | 0.5 | 1801 | 773 |
| Y2 Q3 | 4 | 0.5 | 1421 | 461.5 |
| Y2 Q4 | 0 | – | – | – |

Y2 Q4 never opens in these runs: no seed won Year 2 (its goal is 1.3× Year 1's plus half the overshoot). Bank values are medians, so some end in .5.

**Limit:** the bonus bank only grows when bonus comes in, and many quarters bring none. Month payouts need a month to beat its goal, which summer months and Year 2's 1.3× goals rarely do, and sign-off cards are perks that reset each year. With nothing bought, 4 of the 10 seeds earn nothing between the Q2 and Q3 closes of Year 1, and in Year 2 almost nothing comes in after Q1. A player who buys what they can afford cannot buy at a close with no new income, whatever the prices, so Y1 Q3 and Y2 Q2–Q3 sit at 0–0.5. A grid search over the five price constants (about 380 settings) found no setting that reaches 1 there without overshooting the closes that do have income (Y1 Q4 brings December's payout and the year's last months). Closing that gap needs income, not prices: see the open decision in HANDOFF.md.

---

## Build 13 notes

How Build 13.0 applied this spec (the rules themselves are in `design/economy.md` section 2; the code is `src/tree.js` and `config.tree` in `src/config.js`).

- **Unlock count:** **22 unlocks per milestone, 110 in total** (start node 1, line 1 7, line 2 8, line 3 6), as the mockups count ("x / 22"). Confirmed by the designer in the follow-up; section 1 is corrected.
- **Mockups:** `R6-Tree.dc.html` and `R6-Tree-Phone.dc.html` live in the git-ignored `ArtBoards/` folder, not in this repository.
- **Tech tree button:** on desktop it sits in the top-right row with Stats and Menu, under the Bonus counter (lit while buying is open). On a phone the top row has no room: the Bonus counter in the score panel opens the tree.
- **After a quarter close**, "Back to board" leaves the week report minimized, so the board shows; the main button reopens the report and its Start.
- **Placeholder effect sizes** *(Balance)* where the spec or economy.md gives none: line 2 branch A ends pay 150 bonus passings per Risky win (Design Review Board: double from the 3rd win in a row; Resubmittal Record: losses pay a quarter); Zero Incident Record also pays 600 for a month with no Construction issue; Five Nines pays its wins again in a month where every Activation Risky roll won; sign-off pay upgrades pay 15 per level; Saved Progress keeps 10% of the Permitting progress per level; Window Buffer shortens slot losses by 15% per level; Typical Section cuts 2% per earlier Design start that week, up to 10%; Standing Permit cuts every 3rd Job per hub by 25%; Mobilized Crew +10%; Cutover Batch 5%. The Risky win chance tops out at 80% (never below an issue's own odds).
