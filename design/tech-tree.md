# Idle PM: tech tree (Build 15.0)

The tree's rules are `design/economy.md` section 2; the Build 15.0 spec from the design chat (Dec 7, 2026) is kept as `design/tree-v2.md`. Each unlock's per-level effect is in economy.md's plant maps. This file describes the tree as built: the screen, the five maps, the drawing rules, saves from Build 14, and costs. The mockup is `ArtBoards/R8-Tree-CE.dc.html` (Capacity Engineering, desktop; git-ignored, a markup reference only). Build 13.0 introduced the tree; Build 14.0 added the abilities and auto-clickers (`design/abilities.md`).

---

## 1. Rules in short

- **Four lines** per map, **A to D**, leaving the node's corners: A and C from the top edge, B and D from the bottom (A and B on the left). A, B and C are Build 13's three lines; **D is the auto-clicker line**.
- **27 unlocks per map, 135 in all:** the node, 7 on A, 8 on B (3 before the split, 3 in branch 1, 2 in branch 2), 6 on C and 5 on D. Tabs read "x / 27". **Capacity Engineering has 29 since 21.0:** a side branch after line A's first upgrade, □ Intake Calls and ◎ Standing Intake. **Construction has 29 since 22.0** (139 in all): a side branch after line D's first upgrade (until 23.0 after line A's second), □ Steady Hand and ◎ Next in Line (`tree-v2.md`, "Side branches").

| Line | Pattern (▷ triangle, ◎ end) |
|---|---|
| A | ○ □ ▷ ⬡ ○ ▷ ◎ |
| B | □ ○ ▷ then a split: branch 1 ⬡ ▷ ◎ · branch 2 □ ◎ |
| C | ⬡ ○ ▷ □ ▷ ◎ |
| D | ○ □ ▷ ⬡ ◎ |

- **Level caps by shape:** circle 2, square 4, **hexagon** 8, end 2. Triangles are bought once.
- **A triangle raises only what comes after it:** +3 to every upgrade after it on its line, up to the next triangle or the end; through line B's split into both branches (branch 1 up to its own triangle). Nothing before it.
- **The node has 3 levels** (1,000, then ×3 a level). Each level after the first gives +1 to the caps of the upgrades it feeds: on each line, those before the first triangle (eight per map).
- **Ends have levels.** Level 1 is the end's effect; each further level adds its step (economy.md section 2, "End levels"). Every end follows a triangle that must be owned to reach it, so in practice an end caps at 5. The ten draft, token and perk ends work since Build 16 (release 16.0; `tree-v2.md` section 3).
- **Line D** (`src/engine.js` autoRate, autoWeight, autoTargets): the circle turns the auto-clicker on at **0.25 clicks a second per level** of game time; the square makes each auto-click worth **+15% a level**; the triangle also clicks the **second-oldest** active Job; the hexagon adds **0.15 clicks a second a level**; the end clicks **every** active Job, and each further end level adds +20% to each click. Fractions carry from second to second (`state.abilities.auto.acc`), so 0.25 a second is a click every four seconds. The ticking icon is the same as in 14.0; its tooltip states the rate, the weight and which Jobs it clicks.
- **Line A's second triangle** used to be the auto-clicker. It is a plain triangle now, with a new name (Capacity Planner, CAD Station, Permit Clerk, Crew Dispatch, Cutover Desk), and the old name and id belong to line D's circle.

---

## 2. The tree screen

On desktop the tree has its own, larger frame (15.0b): **as tall as the window allows** (the window height minus 24px, at most 900) and as wide as that height wants for the map (`(height − 214) × 1.65 + 310`, at most the window width minus 24px): **1185 × 744** at 1366 × 768, **1402 × 876** at 1440 × 900. It fits a 1366 × 768 window and up without the page scrolling. The Abilities picker behind it uses the same frame. On a phone both are the full screen minus 24px.

### Header, tabs and footer (as in Build 13)

- Overline "Quarter close · Q1 · Year 1", the title "Tech tree", Abilities 0 / 3 (desktop) and the bonus bank in gold.
- Five tabs: a round badge (CAP, DES, PER, CON, ACT) and the count "x / 27" ("x/27" on a phone).
- Footer: "Back to board" (phone "Board") and "Abilities · 0 / 3"; one primary, "Buy <name> · <cost>", or "Buy <name> level <n> · <cost>" once the unlock has a level.
- It opens on its own at each quarter close and is view-only between closes ("Opens at Q<n> close (week <w>)").

### Map

Each map is centred on its node: the desktop view box is symmetric around it. Every line builds outwards from the middle. Desktop: each drawing is laid out for an **874 × 530** map area and scaled to **fill the map area** beside the 260px details column, with a text scale k chosen so that at 1366 × 768 names show at **12px or more** and levels and line names at **10px or more** (larger in a larger window). Unlocks show their **full names**, on two lines where needed (no abbreviations). Phone: 342 wide, text scale 1, the map in its own scrolling area that ends right above the details (no gap between them).

| Milestone | Desktop layout | Phone layout |
|---|---|---|
| Capacity Engineering | **Four corners** (the mockup): each line runs out from its port and turns one corner; A and C along the top and down the outer edges, B and D along the lower middle. Line A has the left column to itself; its side branch (21.0) drops from the split beside Load Study Templates into the space inside the corner. B runs left and splits, one branch along the bottom and one down its own short column, so the two never share a run. | The lines run out to the four corners and along the edges. |
| Design | **Staircase:** each line runs out along an edge and steps outwards in 45° drops (risers and treads, labels alternating); line B's split runs down, its branches stepping on. | Each line climbs or drops in short columns joined by 45° steps. |
| Permitting | **Fan:** the four lines leave at four angles (A straight up, C up-right, D down-right, B down-left) and run long and straight; B splits at 135°, branch 1 up, branch 2 down then right. | Straight rays at different angles; B splits into two diverging rays. |
| Construction | **Street grid:** each line runs along streets with right-angle turns round rectangular blocks, with a label in every block and on every street; line B splits at a T. Line D's side branch (23.0; on line A in 22.0) turns down at the split after Check-In Radio while the line runs on above it. | The same, with line B's split at a corner; line D's split sends the side branch straight down the middle and the line out to the right. |
| Activation | **U-turn:** every line runs out, turns twice and comes back towards the node; line B's branches nest. | Lines run out, turn twice and come back towards the node. |

The layouts are data in `src/tree.js` (`ROUTES`, phone ones after "Phone maps"); `layout()` turns them into points, bends, ports, label boxes and drafting details.

### Pieces as drawn

- **Node:** a brand-violet rectangle (80 × 44 desktop, 66 × 34 phone) with the port letters A, B, C, D in its corners on desktop, its name and level ("1/3") beside it. Bought: filled violet with a glow; not bought: dark fill with a dotted violet outline.
- **Upgrades:** circle, square, **hexagon**; **triangles** point along their line; **ends** are a bullseye (a heavy ring with a dot). Labels are the name with the level under it ("1/2", or "0/2 · END" for an end).
- **Unlock states**, in the line's colour: **bought** = solid outline and fill (fuller with more levels); **not bought** = a dotted outline on the dark fill; **locked** = the dotted outline faded, over the 45° section hatch.
- **Lines are never solid:** A long dashes `9 5`, B dash-dot `12 4 2 4`, C short dashes `5 4`, D dot-dash `2 4 8 4`. Bought stretches are brighter and thicker (2.5px, full), the next stretch to buy lighter (2px, 75%), locked ones faint (1.6px, 35%). Colours: A blue `#5AB8FF`, B amber `#FFB547`, C light violet `#B79BFF`, D silver `#D6CEF5`, the node brand violet.
- **Line labels** "A · THROUGHPUT" and so on, in the line's colour, near where each leg leaves the node.
- **Line B's split:** the 2-way splitter (a circle with two parallel legs, drawn only, not an unlock), in line B's dashes and as bright as the brighter branch, always an outline only and 16 or more clear of the upgrade before it *(21.0)*. The Build 13 3-way splitter is gone: the node's ports replace it.
- **Affordable unlocks (15.0b):** a soft ring in the line's colour (the node's violet for the node) just outside the shape of every unlock that could be bought next: the one before it owned, not at its cap, and the bank covers the next price. It breathes about every 2 s (steady under reduced motion) and is a solid ring round one shape, unlike the selected triangle's dashed boundary round a whole stretch. A milestone tab shows a dot in its colour when its map has something affordable. Rings and dots also show between closes, view-only (the buy button stays disabled).
- **Selected unlock:** a dotted white ring. **Selected triangle (15.3, board `R8-Raised-Marker` B, without its tag):** one dashed boundary round the stretch it raises (the lines and upgrades after it, up to the next triangle), from just outside its selected ring; when it sits just before the split, the boundary takes the split in and follows both legs as one shape. "CAPS +3" sits on a short leader beside it, never touching the boundary (it flips side or runs further out). **Selected node:** one boundary per line round the eight upgrades its levels raise (no CAPS label); they may touch, never overlap. The boundary: `#F2EEFF` at 0.8, 1.4px, dashed `5 3`, a fill of `#F2EEFF` at 0.035, an even 18px from the line's centre, 8px rounded corners, one square cut at its start (never across a bend), no notches, behind the shapes and labels and in front of the grid; built from the map's own lines (`raisedBounds` in `src/tree.js`). It carries no tag and its edge is unbroken: the details panel lists what is raised. No label moves for it: while it shows, label text knocks its dashes out. Keyboard focus shows the map's dashed focus ring; a click shows none.
- **Drafting details** (desktop, faint, never over labels): centre lines and a dashed ring on the node; construction overshoots at a few corners; a dimension line with arrows over one straight run, reading "3 UPGRADES" or "2 UPGRADES" (its count of unlocks); sheet reference numbers 1–5 down the right edge. Construction's and Activation's dimensions run vertically, with the text rotated. On a phone only the centre lines, ring and overshoots are drawn.

### Details panel

The line ("A · THROUGHPUT", "B · FORECASTING · branch A"), the name, the effect, then what each further level adds (for the node and ends). Then:

- for an upgrade, the node or an end: **Level** n / cap, and **Raised by** the triangle before it (or the node);
- for the node: **Raises:** the first upgrades on every line;
- for a triangle: **Raises:** the names of the upgrades after it, and each one's old → new cap ("Single-Drop Path 0/8 → 0/11");
- needs, cost and the bank after.

Under the panel on desktop sits the sheet's **title block**: "SHEET CE-1" (DES-2, PER-3, CON-4, ACT-5, always on one line), the milestone in capitals, and "UNLOCKS x/27 · REV 15.0".

### Drawing rules

Every map, desktop and phone, with nothing selected, the node selected and each triangle selected. The unit tests check them with estimated text boxes; the browser flow `tree-maps` checks them with the real ones in Brave and Firefox:

- Only straight and 45° segments.
- No line crosses or touches another, except where a line leaves a port or a splitter leg.
- No line runs through a shape other than the two it joins.
- No label (names, levels, line labels, CAPS +3, the dimension and sheet numbers) touches another label, a shape or a line. On desktop labels keep **at least 4px apart** as rendered; on a phone they may not touch. The dimension text's box is the font's full glyph box, because that is what browsers measure.
- Everything fits the map area.
- Desktop names render at 12px or more, levels and line names at 10px or more (at 1366 × 768; larger in larger windows).

---

## 3. Saves from Build 14

Save version 6 (`src/save.js` migration 5 → 6, design/tree-v2.md section 6):

- Every owned unlock keeps its id. A bought node or end is level 1.
- An owned Build 14 auto-clicker triangle (line A's second triangle) stays owned under its new id (`ce-capacity-planner`, `design-cad-station`, `permit-permit-clerk`, `construction-crew-dispatch`, `activation-cutover-desk`). Its old id is now line D's circle, which starts at **level 2**, so the auto-clicker carries on at 0.5 clicks a second.
- Caps are Build 15's. Levels above a new cap are removed, highest first, and each is **refunded to the bonus bank at its plain price** (15.0b): that level's price under the save's rules without the ×1.1-per-level-owned multiplier, so a long game cannot refund a huge sum. Levels under a new, higher cap (hexagons, ends) stay.
- Abilities, slots and cooldowns are unchanged.
- If the old tree owned anything, the board shows once, at load: "The tech tree was redrawn. Your upgrades carried over; any levels above a new cap were refunded." The flag (`state.tree.redrawn`) is removed as soon as it is shown, so a reload doesn't repeat it.

---

## 4. Costs

The formula is Build 13.0's, applied to the new positions. With *n* = levels owned anywhere in the tree (each upgrade, node and end level and each triangle counts once, except Next in Line, which always costs 2,500 *(23.0)*) and *p* = the position along the line from the node (0-based; branch positions continue after the split):

| Step | Price |
|---|---|
| Node, level L + 1 | 1,000 × 3^L × 1.1^n |
| Upgrade, level L + 1 | 900 × 1.5^p × 1.6^L × 1.1^n |
| Triangle | 4 × 900 × 1.5^p × 1.1^n |
| End, level L + 1 | 10 × 900 × 1.5^p × 1.6^L × 1.1^n |

Rounded to 10. `config.tree`: `startCost 1000, startGrowth 3, startLevels 3, capPerStartLevel 1, baseCost 900, posGrowth 1.5, levelGrowth 1.6, triangleMult 4, endMult 10, ownedGrowth 1.1, roundTo 10, capPerTriangle 3, baseCaps { circle 2, square 4, hex 8, end 2 }`. The runaway the 1.1^n term causes in long games is in the Balance backlog.

`node tests/tree-costs.js` (seeds 1–10, the `good` autoplay player, buying the cheapest unlock it can afford at each close, lines already started at 0.7 of their price). Purchases per close (each level counts one), medians over the runs that reached the close:

| Close | Runs | Unlocks bought | Bank before | Bank left after |
|---|---:|---:|---:|---:|
| Y1 Q1 | 10 | 2.5 | 2666.5 | 465 |
| Y1 Q2 | 10 | 1 | 1991.5 | 540.5 |
| Y1 Q3 | 10 | 1 | 1679 | 457 |
| Y1 Q4 | 4 | 1.5 | 4825 | 1668 |
| Y2 Q1 | 4 | 1.5 | 3728 | 693 |
| Y2 Q2 | 4 | 0.5 | 1336 | 417.5 |
| Y2 Q3 | 4 | 0 | 1002 | 1002 |

Not re-tuned. Y1 Q1's 2.5 is the same as Build 14 on the same seeds (the node's level 1 and the first two upgrades cost the same as before), and every later close buys the same or fewer. The spec allows about 2 at Y1 Q1–Q2 and re-tunes only if early closes buy clearly more.

---

## 5. Quarterly budget (unchanged)

Every quarter close pays **3% of that quarter's raw passings** into the bonus bank, whether or not any goal was met ("Quarterly budget +X" in the recap; `config.tree.quarterBudget`).

---

## 6. Build 15.0 notes

- **Ids:** unchanged (`<stage>-<name slug>`), so Build 14 saves keep their unlocks; the five renamed triangles got new ids, and the old ids moved to line D's circles (section 3).
- **15.0b (the last round before release):** larger desktop tree and picker frame with maps that fill it, full names, Capacity Engineering's lines A and B apart, Construction as a street grid, the one-line sheet id, the phone map against its details, plain-price refunds, affordable rings and tab dots; outside the tree: the phone issue popup as stacked rows, the phone ability row as name and dot, and Tech tree in the top bar with Stats moved into the Menu.
- **Tests:** unit tests for caps by shape, triangle spans through the split, node levels, line D (rate, carried fractions, weight, second-oldest, every Job, end levels), end levels in play, costs and the migration; browser flows `tree`, `phone-tree`, `tree-maps` (every map, desktop and phone, every selection) and `tree-migration` (a Build 14 backup through Import: refund, renamed triangle, line D at level 2, the notice once).
- **Hand-test saves** (git-ignored): `ArtBoards/test-saves/14.0-tree-migration.json` is a genuine Build 14 save (made with Build 14's code) at the Y1 Q1 close with Capacity Engineering bought deep: loading it refunds four levels and shows the notice. `14.0-abilities-test.json` (all abilities and auto-clickers, every level 1) migrates without a refund.
- Earlier builds: `R6-Tree.dc.html` and `R6-Tree-Phone.dc.html` were the Build 13 mockups. The Build 13 placeholder effect sizes (Risky win payouts 150, Zero Incident Record's 600, and so on) are unchanged and listed in economy.md.
