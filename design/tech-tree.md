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

| Line | Pattern (▷ = triangle, ⊣ = end) |
|---|---|
| Line 1 | circle, square, ▷, octagon, circle, ▷, ⊣ |
| Line 2 | square, circle, ▷, then a split: **branch A** octagon, ▷, ⊣ · **branch B** square, ⊣ |
| Line 3 | octagon, circle, ▷, square, ▷, ⊣ |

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

That gives **23 unlocks per milestone, 115 in total.** Update the five plant-map diagrams and the unlock tables in economy.md to match.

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

- Five tabs styled like the route stations: a round badge with CAP / DES / PER / CON / ACT and an unlock count (e.g. 4 / 23).
- The selected tab has a filled violet badge and a glowing underline.
- A badge whose milestone has any unlock gets a violet ring.

### Map

**Desktop:**
- The start node sits at the left and feeds a vertical trunk.
- Three lines run left to right, with the line name above each in its colour.
- The upgrade name goes under each shape, with its level (e.g. "2/3") under the name.

**Phone:**
- The start node sits at the top and feeds a horizontal bus.
- Three columns run top to bottom, with short names to the right of each shape (full names in the details box).
- Branch A continues down, and branch B ends beside it.

### States, in the line's colour

| State | Shape | Line into it |
|---|---|---|
| Owned | Stroke 2.5px in the line colour. Fill in the line colour at about 20% + 45% × (level / cap) opacity, so fuller means more levels. | Solid 2.5px |
| Buyable now | Dark fill, 2px stroke in the line colour, soft glow | Solid 2px at 75% |
| Locked | Dark fill, dashed stroke in the line colour at 45% | Dashed, line colour at 35% |

- **Ends:** a short line plus a bar, in the line colour at 50% until owned.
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
- **Costs** go in src/config.js as placeholders for Balance:
  - Start node 100.
  - An upgrade's level 1 costs 150 × 1.5^(its position along the line, 0-based). Each further level costs 1.6× the one before.
  - A triangle costs 4× the level-1 cost at its position.
  - An end costs 10× the level-1 cost at its position.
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

## Build 13 notes

How Build 13.0 applied this spec (the rules themselves are in `design/economy.md` section 2; the code is `src/tree.js` and `config.tree` in `src/config.js`).

- **Unlock count:** the shape pattern above gives **22 unlocks per milestone, 110 in total** (start node 1, line 1 7, line 2 8, line 3 6), which is also what the mockups count ("x / 22"). The "23 / 115" in section 1 came from the old count of 22, which included the splitter. To be confirmed.
- **Mockups:** `R6-Tree.dc.html` and `R6-Tree-Phone.dc.html` live in the git-ignored `ArtBoards/` folder, not in this repository.
- **Tech tree button:** on desktop it sits in the top-right row with Stats and Menu, under the Bonus counter (lit while buying is open). On a phone the top row has no room: the Bonus counter in the score panel opens the tree.
- **After a quarter close**, "Back to board" leaves the week report minimized, so the board shows; the main button reopens the report and its Start.
- **Placeholder effect sizes** *(Balance)* where the spec or economy.md gives none: line 2 branch A ends pay 150 bonus passings per Risky win (Design Review Board: double from the 3rd win in a row; Resubmittal Record: losses pay a quarter); Zero Incident Record also pays 600 for a month with no Construction issue; Five Nines pays its wins again in a month where every Activation Risky roll won; sign-off pay upgrades pay 15 per level; Saved Progress keeps 10% of the Permitting progress per level; Window Buffer shortens slot losses by 15% per level; Typical Section cuts 2% per earlier Design start that week, up to 10%; Standing Permit cuts every 3rd Job per hub by 25%; Mobilized Crew +10%; Cutover Batch 5%. The Risky win chance tops out at 80% (never below an issue's own odds).
