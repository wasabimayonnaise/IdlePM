# Idle PM on a phone (restyle phase 3)

The spec for the phone build step. The phone is portrait, 390 × 844, the same game as on desktop: same engine, same rules, same save format. Only the layout and the way you touch things change.

References (plain HTML, open directly in a browser):

| Page | What it shows |
| --- | --- |
| `boards/phone-board.html` | The board: one stage column, stage tabs on the route line, dock, title block. |
| `boards/phone-perks.html` | The perk hand open as a bottom sheet over the dimmed board, a card selected and its details below. |
| `boards/phone-draft.html` | The week report with its draft in the phone popup frame: tabs, month banner, three cards in one row, the details box, the two-row action bar. |

`boards/game-columns-phone.html` is the earlier phone mockup; where they differ, these three pages win. The mockups use invented names, hubs and numbers. The game wins wherever it disagrees with them (see "Where the mockups differ from the game" at the end).

## Board (portrait phone)

**One stage column at a time.**
- The six station badges sit on the dotted route line and work as **stage tabs**. Tapping a tab shows that stage's column.
- **Swipe** left or right on the column to move to the next or previous stage. A swipe must never get in the way of scrolling up and down, or of dragging a queued Job: only a clearly sideways move counts as a swipe.

**The badges.**
- The open stage: a filled violet badge with a small pointer under it.
- The bottleneck (since the 13.1 follow-up): its milestone colour with a white outer ring that glows, BOTTLENECK under it, plus the numbered callout balloon (the number matches its General note). Both can apply to the same badge at once.
- Under each stage badge: the slots in use, for example "2/3" ("4/4 full" when full).
- Under Cleared: the Jobs cleared this week.

**Order, top to bottom.**
1. HUD: clock ring, month, week and day, Tech tree, Menu (Stats is in the Menu since 15.0). (The Bonus counter is not in this row; see 2.)
2. Score panel: "Year N · Month" and "Goal · Year" on the head line; the month's raw passings (gold total, 24px), this month's bonus passings as a small outlined chip (14px), and the **Bonus counter** as a stacked pill (label 9px over a 15px number) at the end of that row; then the bar. Labels under the numbers are hidden.
3. Issue toast: one line, only when there is one.
4. General notes as one line: the first note plus the numbered balloons. Tap to expand to all notes.
5. Stage tabs on the route line.
6. The open stage's name, with its slot dots and multiplier.
7. The column.
8. The dock.
9. A one-line title block: Project · Sheet · Scale · Build. The last field is labelled "Build" and shows the real build number, as on desktop. Under 360px wide (e.g. 320) the Project cell drops its key ("IDLE PM" names itself) and the cells' padding tightens; every value keeps its size.

**The clock block (top row), decided in Build 12.0.** Three lines: the month (19px), the week ("Wk 2 of 4", 10.5px) and the day with its status (10.5px: "Mon 08:00 · not started", "Wed 13:00", "Thu 09:00 PAUSED", "Fri 13:00 ISSUE", "Fri close", "Fri close PAUSED"). Every line stays inside the block and clear of Stats at every phone width from 320px up, with any bonus bank (the Bonus counter is no longer in this row). Where a line does not fit, the game shortens its wording, never the type size: the month to three letters ("Sep"), the week to "Wk 2/4", "Mon 08:00 · not started" to "Not started" then "Mon 08:00", a time with a status to "09:00 PAUSED" (and "Close PAUSED" at the close), then the status alone. The shortened line keeps the full wording as its title. An ellipsis is only the last resort. At 320px the month and the not-started line shorten; from 360px only "not started" does, and from 390px nothing does. The main button in the dock shortens the same way on the narrowest screens ("Start Sep Week 1"), and under 360px the dock's Pause and Perks buttons have 8px side padding so it has room.

**The column.**
- The same Job tiles as on desktop, at full width, one card per Job.
- The QUEUE divider, then compact, dimmed queued tiles (each as tall as its words: the name and hub in full, on one line or two), then a "QUEUE +N" deck for the rest.
- A drafted dimension line along the active slots shows the real slot count ("4 SLOTS").

**Touch.**
- Tap a tile: Follow Up, as on desktop. It counts when the finger lands (Build 20): a finger that slides a little and a second thumb both count, and so does the landing of a long press or a swipe that starts on a tile (once).
- Long-press an active tile: show its details. This replaces the hover tooltip. Once **Steady Hand** is owned *(22.0)* a long press on a working tile holds it instead (`hold-and-robots.md`): after 0.3 s it clicks on by itself, each held click worth half a click, until the finger lifts, moves more than 24 px, or a popup opens. Queued tiles keep the long press.
- **Robot helpers** *(22.0)* are 46 px here too, in three spots only: sitting inside the top edge, peeking over it (not on the column's first tile, where the scroll area would cut it off) and on the drawing's ground line. Where a narrow phone's top row is full (a returned Job with its "i" and grip), the robot stands over the drawing instead.
- The round **"i"** beside the Job number of a working tile *(22.0; any `pointer: coarse` screen)* opens the same details, before and after Steady Hand. Its ring is 18 px, its touch area 44 px, and it is never a click.
- Queued tiles: hold, then drag. Only while paused. The column auto-scrolls when the dragged tile nears its top or bottom edge. A plain swipe still scrolls.
- Dropping above the divider still means "plays next".

**The dock.**
- Play / Pause, a text button.
- One speed button that cycles slow → medium → fast → slow on each tap: three arrows, one, two or three of them filled.
- Perks, with the equipped count ("4/6").
- The phase button (Start week, Open week report and so on, as on desktop).

**The drafted sheet on a phone.**
- Grid, heavy and light sheet border, faint blue construction lines, registration marks, drafted frames on the panels.
- Centre and dimension lines only where they show real state.
- All deterministic, as on desktop: the same game draws the same lines every time.
- Every note, dimension and title-block field shows real game state only.

## Perk hand (phone)

- The Perks button opens a **bottom sheet** over the dimmed board. It does **not** pause the week (the sheet's label says so: "Week keeps running", one line at 320 with six token pips too).
- The six permanent slots as small playing cards in a 3 × 2 grid; empty slots are dashed. Below them, this week's perks.
- Long names wrap (hyphenated) at the same size as every other name (15.1: names never shrink). Never cut off with "…".
- Tapping a card shows its **full card face** in the details box under the grid (15.1; design-system.md, "Perk cards").
- A Close button closes the sheet.

## Popups (phone)

> **15.1 changes these rules** (design-system.md, "Popups" and "Perk cards"): a popup is a **sheet at the bottom of the screen**, the screen's full width, as tall as its content up to the screen less 40px (the paused board shows dimmed above), and its body scrolls past that. Every perk card is the full card face; every card grid is **two columns** of faces, each leaning a little (fixed per card), straight when selected or pressed, an odd last card centred. The perk choices have no details box any more (Upgrade keeps it for Now / After; the issue keeps its outcome box). Older rules below that say otherwise (cards in one row, minis in a 3 × 2 grid, popups that never scroll, drawings dropped on short screens) are history.

- **Frame:** the screen's full width at the bottom of the screen (15.1; before: full width minus 24px, centred), the same drafted frame as on desktop, a fixed header, a tab row where the popup has tabs, and a fixed action bar.
- **Sheet corners (16.1, design-system.md "Corners"):** a bottom sheet (every popup, and the perk sheet) has its **top corners chamfered** (10px, a frame stroke across each cut) and its **bottom corners square**, where it meets the screen edge. Its cards keep the 8px card chamfer; marks that do not fit the two-column grid are skipped. A large popup keeps its title-block corner (SHT n / 12); the section-cut arrow is left out (no room beside a full-width sheet).
- **Action bar: two rows.**
  - Row 1: the secondary actions and the tools, with a divider between them.
  - Row 2: the one primary, full width, named for its action ("Take Crew Productivity").
- **Choice cards shrink** so all the choices fit in one row with no scrolling (except the issue popup, which stacks its options as rows since 15.0; see below). The selected card's full text shows in a **details box** under the cards, with a small drafted arrow from the card to the box.
- **Tap selects** (the card lifts with its "Selected" tab, the others dim); the primary confirms. A double tap must **not** take a card.
- **Choice popups never scroll at 390 × 844**, the same rule as at 1440 × 900 on desktop. Only Stats, history, the Menu's long panels and the report's Settlement and Breakdown tabs may scroll, inside their own panel.

## Unchanged from desktop

- **Rarity:** C Common grey, B Uncommon blue, A Rare violet with glow, S Superior gold with glow, FC scoring orange. Same tokens, same rings.
- **Placeholder economy items stay hidden:** Crystals. (Special Jobs are real since 19.0: see `special-jobs.md`, and the tabs' red marker and gold star there.)
- **Top row (Build 15.0):** the clock block, then **Tech tree** and **Menu**; Stats moved into the Menu (Menu → Stats).
- **Tech tree (Build 15):** the Tech tree button and the Bonus counter in the score panel both open the tree. The tree popup: header with the Bonus bank only, five badge tabs with "x/27" ("x/29" for Capacity Engineering and Construction), the map (342 wide, 622–810 tall) scrolling in its own area: the node in the middle with lines A and C running up and B and D down, each milestone with its own phone layout following its desktop idea, full names beside the shapes (two lines where needed) and labels never touching (see `tech-tree.md`), the drafting reduced to centre lines, ring and overshoots; the details below the map (no title block), and the footer's Board / Abilities row over the full-width primary.
- **Abilities (Build 14; 15.0: name and dot):** a row of three equal ability buttons directly above the dock row (no tray), each the ability's name (ending in "…" if long) and its coloured dot only, down to 360px wide; the state is in the long-press text; a long press shows the line, and the release after it fires nothing. The firing stamp lands on the stage panel if that stage is open, else a small stamp (the name only) sits inside the badge row, centred on that stage's badge. Under a stage badge, a running ability's short label ("×2", "+2 SLOTS") replaces the slot count; Forecast puts a "!" on the badge and "next wk" under it; an auto-clicker's timer sits on the badge's top left. The picker: the slots stacked (each with Unequip, or Swap in), milestone badges as tabs with "x/3 bought" (each ring and code in its milestone's colour), that milestone's three cards as full-width rows, Back and the primary. The issue's ability card shares the row with Safe and Risky (three narrow cards, the details box below as before).
- **Message strip (14.0 follow-up):** one fixed 38px row above the stage badges holds the latest of the result message and the HUD message, else the general notes, else nothing; the badges and the board never move when a message comes or goes.
- **Tall phones (14.0 follow-up, 820px or more of height):** the week report's equipped minis grow with the height and spread across the row, three across; the Upgrade and Equipped minis fill the row; the draft cards grow taller and show their effect text; the issue cards and their text are bigger, the outcome box right under them. 375 × 667 keeps the compact layout.
- **Tables:** three-letter months and short headings (the full words in each heading's tooltip); a table that is still too wide scrolls sideways inside its box.
- **Testing panels stay in the Menu popup.** Opening Menu or Stats pauses the week; closing it carries on.

## Where the mockups differ from the game

The game wins in each case.

- **Hubs and names:** the mockups use invented hubs (Larkspur, Fenwick) and Job names. The game's hubs are North Yard, South Hub, East Ridge and West Gate. The title block's Project shows "IDLE PM" only, as on desktop, not a hub.
- **Tile status lines:** "DRAWINGS", "REVIEW" and "−24 MIN" are mock labels. Tiles show the game's real status lines, as on desktop (not designed, drawing, "3 housings", "Bore +2", mixed, "Queue #1"; `design/jobs.md` section 10).
- **The drawing (Build 20):** every tile has the Job's drawing over its work bars, 26px high as on desktop. At 320px the longest street name takes two lines and hub and status one line each; then every tile there has that height.
- **Rev in the title block:** the mockups label the last field "Rev". Decided: it is labelled "Build" on a phone too and shows the real build number, as on desktop.
- **Draft report numbers:** the mockup shows three boxes (Raw wk 4, Bonus, and a third box for a score the game no longer has since Build 12). The game's report has the one-line strip (raw passings this week, bonus this week, month raw / goal, the bonus bank; since Build 12); on a phone it may wrap or use boxes, with the same values.
- **Short button labels:** "Skip", "Reroll · 1" and "Upgrade · 2" in the mockup are the game's "Skip draft", "Reroll · 1 token" and "Upgrade perk · 2". Decided: the short labels are used on phone widths only (≤ 600px); desktop keeps the full labels. Each button's title keeps the full meaning.
- **The draft's tabs** in the mockup match the game: Report · Equipped n/6 · Settlement.

## Decisions made while building (step 2)

Approved by the user after the step 2 review (2026-12-04), as built.

- **Breakpoint:** the phone layout applies at **600px wide and below** (every phone in portrait). From 601px to 1100px the existing narrow board stays (six columns that scroll sideways). Widened in release 11.2 to upright touch screens up to 760px (see "Touch screens held upright").
- **Popups up to 760px** use the phone popup frame too (cards in one row with the details box, the two-row action bar), with the full button labels above 600px. Below about 750px three full-size cards no longer fit the 880px frame: before phase 3 the draft there had its third card cut off and its tools under the primary.
- **Title block:** last field labelled "Build" with the real build number (see above).
- **Short popup labels** on phone widths only (see above).
- **Replace and Upgrade:** the six equipped perks are mini cards (70 × 92, 13:17; design-system.md, "Perk cards") in a **3 × 2 grid**, not one row (six in a row would be about 53px wide each); the selected card's full text is in the details box.
- **Grips stay** on queued tiles: a grip drags at once (and keeps keyboard reordering); hold-then-drag works on the rest of a queued tile.
- **Long-press details** stay up until the next touch anywhere.

## After the real-phone check (release 11.1, 2026-12-04)

Found on real iPhones with the live Build 11 site. Approved by the user (2026-12-04), as built:

- **Release numbering:** a fix without a new build is a release of that build: `11.1`, then `11.2`; a new build starts at `12.0`. The one version lives in `index.html` (`IDLEPM_RELEASE`) and is added as `?v=` to every loaded file.
- **Card drawings hidden on short screens:** on popups 760px tall or less, the choice cards drop their drawing and mirrored corner index (see below).
- **The details box keeps its scroll fallback** for the longest texts on very small phones (320×640, an iPhone SE in a browser), with the "More ↓" hint.

- **Nothing reaches past the screen's sides.** An iPhone laid the page out about 660px wide, so the narrow board showed instead of the phone layout. iOS WebKit lays a page that is wider than the screen out wider still; past 600px the phone layout gives way. Fixed and guarded:
  - the frame strokes of the popup and the perk sheet are clipped by their layer;
  - Follow Up time bubbles stay inside the screen;
  - a dragged tile cannot be pulled past a side;
  - the Settlement table fits 320px;
  - a long Stats label wraps;
  - the page itself never scrolls sideways and clips anything that would widen it;
  - the viewport meta has `shrink-to-fit=no`.
- **The issue popup (Build 15.0)** stacks its cards as full-width rows: Safe, Risky, then the ability card when there is one. Each row shows its whole text (title and every outcome); before choosing there is no details box. After choosing, the stamp (APPROVED, DENIED, FILED or the ability's name) sits in its own band at the foot of the chosen row, over no text, and the outcome box and Continue follow below. The popup body scrolls if the rows do not fit (at 375×667 with an ability card it does); the result opens scrolled to the chosen row.
- **The details box always shows its full text** above the action bar: rarity line, name, effect, Trigger, Lasts; an issue option's outcomes. The popup still never scrolls. In order:
  1. On short screens (popup height 760px or less, which is most phones once the browser's bars are counted), the choice cards are only as tall as their content and drop their drawing and mirrored corner index, and the header, report strip and action bar tighten.
  2. Text that still does not fit steps down one size.
  3. Only then does the box scroll inside itself, with a "More ↓" hint.
- **Where it applies:** at 360×800, 375×667, 390×844, 393×852, 430×932 and with the browser's bars (390×664, 430×746) every perk and issue option fits without scrolling. At 320×640 and on an iPhone SE in a browser (375×553), the longest texts use the box's scroll.

## Touch screens held upright (release 11.2, 2026-12-04)

Decided by the user after a real Android phone (Firefox) reported a 612px wide screen (devicePixelRatio 1.76): its zoom or display-size setting lays pages out wider than usual, so the 600px rule missed it and the cramped six-column board showed. The game must not depend on the player's zoom or display-size settings.

- **The phone layout applies when EITHER** the width is 600px or less, **OR** the main input is touch and the screen is held upright, up to 760px wide: `(pointer: coarse) and (orientation: portrait) and (max-width: 760px)`.
- A mouse at any width and a touch screen held sideways keep the board for their width, unchanged.
- **One definition:** `PHONE_RULES` in `src/viewport.js` for the code (swipe, perk sheet, short labels, the board's layout); the phone block in `styles.css` uses the same text as its media query, and a unit test checks they match.
- **Turning the screen** switches layout without losing the open stage, an open popup (and its selected card) or the perk hand: sideways, the hand shows on the board; turned back, the sheet is open again.
- **Also affected:** small tablets held upright up to 760px wide (an iPad mini at 744, 7 and 8 inch Android tablets) and a foldable's inner screen held upright, if 760px or less, now get the phone layout.

## Phase 3 checklist

From HANDOFF.md (2026-12-04, after the phase 2 merge `1d4220e`):

1. **Phone layout** at 390 × 844:
   - station badges as **stage tabs** on the route line (with count bubbles);
   - **one stage column**, full width;
   - a bottom **dock** (Pause, a single cycling speed button, the phase button);
   - the **perk hand behind a button** (opens the hand instead of showing it on the board).
2. **The drafted sheet adapted to narrow screens:** today at ≤ 1100px only the sheet border and registration marks are drawn; the phone needs its own construction and centre lines, frames that fit, the title block and general notes placed for a narrow screen.
3. **Popups at phone size:** the phase 2 frame at 390 × 844 (today it gets basic ≤ 480px rules only: one-column swap, two-column grids, a scrolling body; the briefing and report tabs stack). Design them properly: header, tabs, cards and action bar sized for a phone, and decide what may scroll there.
4. **Touch drag** for queue reordering, with **auto-scroll** when the dragged tile nears the top or bottom edge (and the board's sideways edges where it scrolls).
5. **Tap, then confirm:** one tap selects a card and the primary confirms. A double tap only selects, as a double click does since 18.1 (the double-click-to-take shortcut is gone). For the first 400 ms after a popup opens, taps in it are ignored (`design-system.md`, Popup guard).
6. **Long perk names cut off in the board's perk hand** (e.g. "Same-Municipality Bundle" clips at the bottom of its card); the briefing's hand row already wraps them (`overflow-wrap: anywhere; hyphens: auto`). Fix the board hand the same way or give it room.
7. Hand checks on a real phone.
8. **Bump to Build 11** (`SV.BUILD` in `src/save.js`, README build history) when phase 3 merges.

Status (2026-12-04, on `restyle-phase3`, not merged): items 1 to 6 are built and covered by the `phone-board` and `phone-popups` browser flows (Brave and Firefox at 390 × 844 with touch); item 6 also changes the desktop hand (a name that does not fit steps down one or two sizes, and only then breaks a word). Item 7: the layout was hand-tested in Firefox's responsive mode with no problems; a real phone comes after the merge. Item 8: done (Build 11), ahead of the merge. Also fixed: the desktop "Selected" tab under a choice card was half clipped by the card's edge; it now shows in full, as on a phone.
