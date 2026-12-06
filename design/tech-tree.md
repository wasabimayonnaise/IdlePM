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
| Start node, its feed and 3-way splitter | brand violet `#9B7BFF` |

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

Each milestone has its own **route shape**: the same unlocks, rules, prerequisites and line colours, only the drawing differs. The drawings are per-milestone data in `src/tree.js` (`ROUTES`; `layout()` turns them into points, bends and label boxes; a label's side is fixed in the data or, where left out, the first side where it touches nothing).

**Every map** starts the same way: the **start node** (a rectangle) feeds a short violet line into a **3-way splitter**, and the three lines leave from its three legs. Line 2 meets a **2-way splitter** right after its triangle; branch A and branch B leave from its two legs.

**Desktop:** each drawing is cropped to its own extent and scaled to fill the map area (578 × 406 px beside the details panel), with its text sized so that names show at **11px or more** and levels and line names at **9px or more** (`layout()`'s text scale k; the unit tests and the browser flow `tree-maps` check both).

| Milestone | Route | Drawing |
|---|---|---|
| Capacity Engineering | **Trunk** | The splitter's outer legs turn up and down into a trunk on either side of line 2; the three lines run left to right; branch B drops from the 2-way splitter and runs beside branch A. |
| Design | **Staircase** | As the trunk, then each line runs right and steps down with 45° jogs; at the split, branch A steps on and branch B drops straight down. |
| Permitting | **Fan** | The start node at the left middle; from the splitter's legs the lines fan out up-right, straight and down-right (the first upgrades of lines 1 and 3 sit on the slopes), then run level; branch B rises above its line. |
| Construction | **Street** | The splitter's three legs run on as three parallel tracks along the top; line 3 drops first and deepest, then line 2, then line 1, and each runs right; branch B goes straight down. Line 1's names alternate above and below. |
| Activation | **U-turn** | As the trunk; lines 1 and 3 run out, bend round with 45° corners and come back towards the start (line 1 above, line 3 below); line 2 runs straight through the middle with its split, branch B rising into the space the U-turn leaves. |

- The line name sits by each line's start, in its colour. Names go under the shapes (or beside them on slopes and drops), with the level ("2/3") under the name.

**Phone** (342 wide; the map is 482–527 tall and the popup body scrolls): three columns top to bottom, short names beside the shapes (full names in the details box), the 3-way splitter pointing down under the start node, each milestone with its own bends and split direction:

| Milestone | Phone drawing |
|---|---|
| Capacity Engineering | The start node at the top middle; lines 1 and 3 turn out to the side columns, line 2 runs straight down; branch A continues down the middle, branch B crosses right and runs under line 3. |
| Design | The start node in the top-left corner; line 1 drops straight down, lines 2 and 3 step right and down like a staircase (each column starts lower); branch B drops straight down the middle, branch A crosses right and runs under line 3. |
| Permitting | The three lines fan out from the splitter (the first upgrades of lines 1 and 3 on the slopes); branch A continues down, branch B crosses right under line 3. |
| Construction | A street from the start node in the top-left corner: line 1 drops straight down, lines 3 and 2 run right along the top and drop into their columns; branch A continues down the middle, branch B runs right into the space under the Closeout column. |
| Activation | Lines 1 and 3 run down the outer columns and turn back along the bottom towards the middle, their names under the shapes on up to two lines; line 2 runs down the middle, branch B to its right. |

**Drawing rules** (every map, desktop and phone; checked by the unit tests with estimated text widths and by the browser flow `tree-maps` with the real ones, in both browsers, also with each triangle selected):
- Only straight and 45° segments.
- No line crosses or touches another line, except where a line leaves a splitter leg.
- No line runs through a shape (a splitter included) other than the two it joins.
- No label touches another label, a shape or a line: a long name wraps to two lines (at a space or after a hyphen, e.g. "Over-the- / Counter") instead. On desktop two labels (names, line names and "CAPS +3") also keep **at least 4px apart** as rendered, so neighbouring names never run together (Build 13.0d: "Splice Kits" / "Bridge Calls" looked like one label).
- Everything fits the map area.

### Splitters

Splitters are drawn on the map only: they are not unlocks, cannot be focused or selected, and have no state of their own. Each takes the colour and the owned or locked look of the line that feeds it (the 3-way: the start node's violet, solid once the start node is owned; the 2-way: line 2's amber, as bright as the brighter of its two branches).

- **2-way:** a circle where the incoming line arrives. From the top and bottom of the circle (relative to the direction of travel), two straight legs run out tangentially in the direction of travel, past the circle by about one diameter. The two branches leave from the ends of the legs.
- **3-way:** the same, plus a third, shorter leg from the middle of the circle's far side. The three lines leave from the ends of the three legs.
- The symbol **rotates to follow its line**: horizontal, vertical or 45°. It is about the size of a circle upgrade, so it reads as the symbol (a smaller one looked like a stray bracket). Desktop: radius 11 (the circle upgrade's), the outer legs reaching 33 from the centre (one diameter past the circle), the middle leg 27. Phone: radius 10, 30 and 25. Points that leave a leg end follow it in the route data (a null coordinate repeats the leg end's), so a size change moves the routes with it.

### Start node

A **rectangle** in brand violet, 44 × 30 on desktop and 36 × 24 on a phone (the start node used to be a circle). Owned: filled violet with a light stroke, a glow and a dark dot in the middle; buyable: dark fill, violet stroke and glow. Its selected ring is a rounded rectangle. Its name sits under it on desktop and beside it (with its price, or OWNED) on a phone.

### States, in the line's colour

| State | Shape | Line into it |
|---|---|---|
| Owned | Stroke 2.5px in the line colour. Fill in the line colour at about 20% + 45% × (level / cap) opacity, so fuller means more levels. | Solid 2.5px |
| Buyable now | Dark fill, 2px stroke in the line colour, soft glow | Solid 2px at 75% |
| Locked | Dark fill, dashed stroke in the line colour at 45% | Dashed, line colour at 35% |

- **Ends:** a **bullseye** in the line colour, a circle with a dot in the middle, the size of a circle upgrade. Filled (line colour at 65%, the dot dark) once owned; buyable and locked like the other shapes (the dot in the line colour, at 45% when locked). No level count under it.
- **Triangles** point along their line (right, down, along a slope, or back towards the start on a U-turn).
- **Selected unlock:** a white ring.
- **Selected triangle:** each upgrade it actually raises gets a **soft glow** (a blurred halo in its line's colour) behind its shape, and a small **"CAPS +3"** label sits beside the triangle (in the first free spot around it, outside its selected ring). Nothing else is highlighted. (Build 13.0 drew a dashed bounding box instead, which covered unrelated upgrades on several maps.)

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

## Quarterly budget

Every quarter close (the month close of weeks 12, 24, 36 and 48) pays **3% of that quarter's raw passings** into the bonus bank, whether or not any goal was met. The month-close banner in the recap shows it as **"Quarterly budget +X"** beside the month-end payout, with a tooltip (the same banner in the Week 4 report and its draft, which have less room, says "Budget +X"). It is `config.tree.quarterBudget` (0.03; a save whose rules have none pays none). The Fiscal Close card **Quarter Close** (5% of the quarter's raw passings, `design/economy.md` section 11, comes with the card pool) pays on top of it.

## Costs (tuned in the Build 13.0 follow-ups)

The price of the next step in bonus passings, with *n* = levels already bought anywhere in the tree (each upgrade level, start node, triangle and end counts once) and *p* = the unlock's position along its line (0-based; branch positions continue after the split):

| Step | Price |
|---|---|
| Start node | 1,000 × 1.1^n |
| Upgrade, level L + 1 | 900 × 1.5^p × 1.6^L × 1.1^n |
| Triangle | 4 × 900 × 1.5^p × 1.1^n |
| End | 10 × 900 × 1.5^p × 1.1^n |

Rounded to 10. `config.tree`: `startCost 1000, baseCost 900, posGrowth 1.5, levelGrowth 1.6, triangleMult 4, endMult 10, ownedGrowth 1.1, roundTo 10`. The 1.1^n term makes every purchase raise later prices; without it a player sweeps up every cheap first step at once (five start nodes and fifteen first upgrades all cost about the same).

**How it was tuned:** `node tests/tree-costs.js` plays seeds 1–10 with the `good` autoplay player through Year 1 and, where won, Year 2. At each quarter close it buys the cheapest unlock it can afford, counting one that continues a line it has started at 0.7 of its price, until the bank runs short. The first follow-up set start 800 and base 700; the quarterly budget then pushed Y1 Q1 to a median of 3, so a second grid search (36 settings) moved them to 1,000 and 900. The table counts purchases (each upgrade level is one) and gives medians over the runs that reached that close, with the quarterly budget:

| Close | Runs | Unlocks bought (median) | Bank before | Bank left after (median) |
|---|---:|---:|---:|---:|
| Y1 Q1 | 10 | 2 | 2600.5 | 541.5 |
| Y1 Q2 | 10 | 1.5 | 2167.5 | 324 |
| Y1 Q3 | 10 | 1 | 1428.5 | 558 |
| Y1 Q4 | 4 | 2.5 | 5216 | 419.5 |
| Y2 Q1 | 4 | 1 | 2980.5 | 765.5 |
| Y2 Q2 | 4 | 1 | 2312 | 701 |
| Y2 Q3 | 4 | 0 | 1736.5 | 1026.5 |
| Y2 Q4 | 0 | – | – | – |

Y2 Q4 never opens in these runs: no seed won Year 2 (its goal is 1.3× Year 1's plus half the overshoot). Bank values are medians, so some end in .5.

**Limit:** before the quarterly budget, some quarters brought no bonus at all (a month payout needs the month to beat its goal), so Y1 Q3 and Y2 Q2–Q3 sat at 0–0.5 whatever the prices. The budget gives every close some income: Y1 Q3 now reaches 1 and Y2 Q2 reaches 1. Y2 Q3 is still 0 for 3 of the 4 Year 2 runs (3% of a summer quarter is about 400, below the cheapest unlock left by then), and Y1 Q4 is above target because it adds December's payout and the year's last months.

---

## Build 13 notes

How Build 13.0 applied this spec (the rules themselves are in `design/economy.md` section 2; the code is `src/tree.js` and `config.tree` in `src/config.js`).

- **Unlock count:** **22 unlocks per milestone, 110 in total** (start node 1, line 1 7, line 2 8, line 3 6), as the mockups count ("x / 22"). Confirmed by the designer in the follow-up; section 1 is corrected.
- **Mockups:** `R6-Tree.dc.html` and `R6-Tree-Phone.dc.html` live in the git-ignored `ArtBoards/` folder, not in this repository.
- **Tech tree button:** on desktop it sits in the top-right row with Stats and Menu, under the Bonus counter (lit while buying is open). On a phone the top row has no room: the Bonus counter in the score panel opens the tree.
- **After a quarter close**, "Back to board" leaves the week report minimized, so the board shows; the main button reopens the report and its Start.
- **Placeholder effect sizes** *(Balance)* where the spec or economy.md gives none: line 2 branch A ends pay 150 bonus passings per Risky win (Design Review Board: double from the 3rd win in a row; Resubmittal Record: losses pay a quarter); Zero Incident Record also pays 600 for a month with no Construction issue; Five Nines pays its wins again in a month where every Activation Risky roll won; sign-off pay upgrades pay 15 per level; Saved Progress keeps 10% of the Permitting progress per level; Window Buffer shortens slot losses by 15% per level; Typical Section cuts 2% per earlier Design start that week, up to 10%; Standing Permit cuts every 3rd Job per hub by 25%; Mobilized Crew +10%; Cutover Batch 5%. The Risky win chance tops out at 80% (never below an issue's own odds).
