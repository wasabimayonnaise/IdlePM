# Idle PM

Neon drafting, played as a game. Idle PM is a browser game about running a network-upgrade pipeline across a fiscal year. It should feel like a game (Balatro's tactile cards and punchy numbers, Mini Motorways' clean route lines), not a dashboard. This system is the reference every screen follows, on desktop and on phones.

Reference boards: the "Round 2 · Game columns" desktop and phone artboards on the **Idle PM look: board mockups** canvas, and the "Round 3 · Drafted sheet (technical drawing)" desktop artboard (`boards/drafted-sheet-desktop.html`) for the sheet the pieces sit on (see **Drafted sheet**).

## Principles

1. **A playfield, not a form.** The board is the screen. Stats, settings and history live behind buttons and popups, never as panels on the board. Testing panels (Run, autosave and backup; Stage settings) are not part of the game look.
2. **The whole thing is the button.** A Job tile is pressed directly: there is no separate Follow Up button. Anything pressable has the `press` lip and collapses to `pressed` while held.
3. **Color is a reward.** The ground is dark violet. Saturated color is saved for moments that pay out: `gold` (golden Jobs, big totals, raw passings, bonus passings), `crystal` (crystals), `boss` (escalations), `rework-late` (a Rework's last seconds), `warn` (issues and failed rolls), `success` (Risky rolls that succeed). If something is gold and isn't worth something, it's wrong.
4. **Numbers are the hero.** Passings, totals and score chips are big Space Mono numerals. Labels are small, uppercase and quiet.
5. **Drafting-table details.** A faint grid on the ground, a dashed route line joining the stages, station badges like CAD nodes, dashed outlines for empty slots. Keep them as texture; they never compete with the numbers.
6. **Juice on every payoff.** Pops (`−24 min`, `+224`), glows and a quick press are what make clicking feel good. Effects stay readable: a pop lasts under a second and never covers the tile it came from for long.

## Color

One dark theme. Surfaces climb from `bg-000` (ground) through `bg-100` (panels, troughs) and `bg-300` (tiles) to `bg-400` (buttons). Text is `ink`, `ink-muted` for names and descriptions, and `ink-dim` for labels.

`brand` violet is the interface's own color: progress fills, the selected stage, the active speed and the primary button. Text on any bright fill uses `on-brand`.

Reward and alert colors each have a `-deep` ground and a `-light` text partner. Use them as a set, for example a golden tile is `gold-deep` ground, `gold` ring and glow, `gold` number and `gold-light` small text.

Issue results are colored by outcome: `success` / `success-deep` only for Risky rolls that succeed, `warn` / `warn-deep` for rolls that fail, and `brand` for Safe choices. `success` is never used for anything else. The result stamp (since 13.1) is `success`, `deny` and `filed` (see **Result stamp**); 18.0's CLEARED, on a covered issue's one card ("Covered by <card>", no roll), is `brand`, the Ready cards' violet.

Status text on tiles: `alert-text` for blockers (No permit, Permits not reviewed), `scope-text` for what is not known yet (Not designed, Drawing, "3 housings"; an older year's Scope pending). (Crew Check-In's tile status went with the hover in 15.1: its clicks show on the column's stopwatch.)

Score panel (since Build 12): the month's raw passings are the big `gold` total with a glow; the month's bonus passings sit beside them as a small outlined chip, a `gold` number inside a 2px `line-100` outline, the same colours as the Bonus counter. There is no chip arithmetic: bonus never counts towards a goal. `chip-raw` and `chip-bonus` are unused.

**Rarity** has its own tokens, used everywhere a perk's rarity shows (draft and opening cards, corner indexes, the perk hand, Upgrade / Replace, Equipped, tooltips, the pills in reports). Each rarity has a ring color and a text color for its corner letter and label; they differ in hue and in lightness:

| Rarity | Ring | Letter and label | Glow | Ground in the board's perk hand | Ground on popup and phone cards |
| --- | --- | --- | --- | --- | --- |
| C Common | `rarity-common` #6E6A7E (grey, no purple) | `rarity-common-text` #B8B5C6 | none | `bg-300` | `bg-200` |
| B Uncommon | `rarity-uncommon` #5AB8FF | `rarity-uncommon-text` | none | `bg-300` | `bg-200` |
| A Rare | `rarity-rare` #9B7BFF, 2.5px | `rarity-rare-text` #B79BFF | `rarity-rare-glow` | `bg-300` | `bg-200` |
| S Superior | `rarity-superior` #FFD54A | `rarity-superior-text` #FFE28A | `rarity-superior-glow` | gold gradient: `linear-gradient(160deg, gold-shine, gold-deep)`, name in `gold` | `gold-deep` |
| [FC] Scoring | `rarity-scoring` #FF8A5C | `rarity-scoring-text` | none | `bg-300` (full size, like any permanent perk) | `warn-deep` |

"Popup and phone cards" are the card faces (every perk card outside the hands) and the minis of the board's perk hand and the phone's perk sheet (15.1).

Every corner letter is at least 4.5:1 on its card ground (lowest 6.4:1). The browser tests check it.

### Milestone colours (since 13.1)

Each milestone has a colour, used only where the milestone is named (`boards/R7-Colours.dc.html`):

| Token | Milestone | Hex |
| --- | --- | --- |
| `ms-cap` | Capacity Engineering | #5AB8FF |
| `ms-des` | Design | #B8E86A |
| `ms-per` | Permitting | #FF8FC0 |
| `ms-con` | Construction | #FFB547 |
| `ms-act` | Activation | #39F2C3 |

- **Desktop column headers:** the station badge's ring and code in the colour, and a 3px underline in it under the column name. A bottleneck badge keeps its colour too (see **Bottleneck** below).
- **Phone stage tabs:** the ring and code in the colour; the current tab fills with it, with `on-brand` text, and its pointer takes the colour. A bottleneck tab keeps its colour too.
- **Tech tree tabs:** the same as the phone tabs. A tab's ring is at half strength until something on that map is owned.
- **Never** on the tree's line colours (blue, amber, light violet by line position) or on any colour that already means something: `brand` (interface), orange (issues, Risky), `success` (wins), `gold` (bonus). In code each column, stage tab and tree tab carries `ms-<stage>`, which sets `--ms`.

## Type

Two Google fonts: **Space Grotesk** (`display`) for words and **Space Mono** (`mono`) for every number, ID and label. Load: `https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap`.

Every number uses `mono`. Labels are `label`: 10px uppercase with 0.1em tracking in `ink-dim`. A Job tile has only one line of words, its name (`job-name`), cut with an ellipsis.

## Shape and depth

Nothing is rounded (16.1). Corners are square or cut (see **Corners**): perk cards, popups, sheets and the framed HUD panels are chamfered; buttons have two cut corners; tiles, slots, bars, panels and boxes are square. Only two things keep a curve: **true circles** (station and tree badges, the affordable ring, the focus ring of a circle, stopwatches, token dots, pips, the ability icons) and a **2px radius** (`radius-chip`) on chips, tags and stamps (ADDED, CHAMPION, SELECTED, +1 TIER, 2 wk, count badges). Depth comes from the `press` lip (a dark bottom inset) instead of drop shadows. Glows (`glow-*`) are only for reward and alert states and the selected or primary thing.

## Corners (16.1)

The corners are drafted, not rounded: each is cut at 45°, and each edge is a separate straight line drawn with a T-square, so the lines cross or stop short at the corners. The lines stay perfectly straight; the hand shows only in where they end. Board: `boards/R10-Corners-CD.dc.html` (options C and D of `boards/R10-Corners.dc.html`).

- **Cut sizes** (tokens `cut-*`): a full card face **11px** (on a phone too, since 16.3), a mini card **6px**, popups, sheets and the framed HUD panels **12px** (10px on a phone), buttons **8px** (`cut-btn`), small buttons such as Reserve and `mini` **6px**.
- **Seeding.** Every imperfection and mark comes from a seed tied to the thing it decorates: a card's family id and tier (`design-speed:A`), a fixed id for each popup kind or panel. The same card looks the same in the draft, Upgrade, the Equipped grid, the hover card and the hand, every time and after a reload. Nothing shimmers, re-rolls on hover or animates; each frame is drawn once (`cardFrame` and `frame` in `src/sheet.js`).
- **Card frame (full face).** The fill is clipped to the chamfer on its own layer, which also carries the Rare, Superior and Fiscal Close glows (a drop-shadow, so the glow follows the cut) and the selection ring. The outline is **8 separate straight lines** (4 edges, 4 cuts) in the rarity colour, 2px wide: each runs past its corner or stops short of it by a seeded amount (−1.5 to +6px), sits up to ±0.6px off its line, at an opacity of 0.85 to 1. **One edge per card is heavier** (2.6px, gone over twice). On about **6 cards in 10**, one faint construction line (`ink-line`, ~.35) runs just outside the top or left edge, past both ends.
- **The mark kit.** Each full face gets **two marks**, picked by its seed, in `ink-line` at about .55 to .65 (the revision triangle in `warn`):
  - **dimension line** under the card: end ticks, arrowheads and the card's width in px on a gap;
  - **callout balloon:** a small circle with a label (3, 7, B2, A1...) on a leader from the right edge;
  - **revision triangle** with a number, just outside the left edge;
  - **centre-line marks:** dash-dot lines crossing the top and bottom edges at the middle (the only mark that crosses the outline, by 3px, into the card's padding, never as far as its text);
  - **redrawn edge:** a faint duplicate of part of one edge, just outside it;
  - **registration mark:** a circle with a cross outside one corner;
  - **scale ticks:** 7 ticks along part of the left edge, outside it.
- **Marks never touch anything.** Marks sit outside the face, never over text. After a card grid is drawn, `placeMarks` (`src/ui.js`) measures each mark once: one that would touch another card, a button, a label or another card's mark, or run out of the area that scrolls or clips the card, is drawn **smaller** (70%) or, if that still touches, **skipped**. Tightly packed rows (the draft with Reserve buttons under each card, the phone's two-column grids) keep few marks; that is intended. Selected, dimmed and leaning cards keep their frame and marks, which move with the card.
- **Mini cards** (the desktop hand, the reserve slot, the phone perk sheet, Replace's minis): the 6px chamfer and the 8 lines only; no marks, no construction line.
- **Popups, sheets and panels.** Chamfered 12px (19.0: at every width; from 16.2 to 18.1 the dock and the title block were square up to 1100px. Any framed panel must stay positioned, because its fill layer is placed against it); the fill (with the grain on a popup) is on a layer clipped to the chamfer, and a popup's drop shadow falls under the cuts. The frame keeps its overshooting edge strokes, which now stop at the cuts, and a line crosses each cut, running past its ends like the edges.
  - **Title-block corner:** the large popups (week report, draft, tree, Upgrade, Stats, History, Menu) have a small ruled box in the bottom-right of the header, against the frame and the header line, with a fixed sheet reference in Space Mono: week report SHT 2 / 12, draft 3, Upgrade 4, tree 7, Stats 9, History 10, Menu 12.
  - **Section-cut arrow:** each large popup has one, outside its left or right edge (side fixed by the kind), level with the middle of the content: a circle split in two, its letter over its sheet number (A / 3), and a short arrow pointing in. Skipped where the window leaves no room beside the popup (the tree fills the window) and on a phone.
- **The board sheet** has grid references in its side margins: five zones, numbered 1 to 5 down the left and lettered A to E down the right (the top and bottom margins are too thin for type), each on a cleared patch, with a tick across the border lines at each zone boundary, and a long faint construction line down each margin with seeded ends. Nothing is drawn over the columns, Jobs or controls.
- **Buttons:** square with **two cut corners**, top-left and bottom-right, 8px (6px on small buttons such as Reserve and `mini`). The violet glow of a primary (the popup and perk-sheet primaries, Open week report, the speed button) follows the cut: the fill is a layer clipped to the shape and the glow a drop-shadow round it; a disabled primary has none. The Open week report cue is a gold ring round the same shape. An outlined button (Reserve, the ability buttons) carries its outline across the cuts. The cut clips anything outside the button, so its keyboard focus ring is drawn inside it (on the violet primary in `ink`). No marks, no overshoots, no texture.
- **What stays clean.** Text, buttons, chips, tags, stamps and small controls never get marks, overshoots or textures. Cards, tiles, tabs, the deck and the tree's map shapes keep their own shapes (not the button cut).

## Desktop board (1440 × 900 reference)

- **Top-left:** the clock HUD. A ring counting down the week, the month in `month`, and "Week 2 of 4 · Tue 14:20".
- **Top-center:** the score panel. Head: "Year 1 · March" and "Goal 4,500 · Year 53,900". The month's raw passings as the gold total, this month's bonus passings as a small outlined chip beside it, and a progress bar toward the month's base goal (raw passings only). See `components/ScorePanel`.
- **Top-right:** the Bonus counter (the mockups' Surplus counter: the bonus passings bank) as a slim row above Tech tree and Menu (13px; since Build 15.0 Stats is in the Menu); the general notes hang to their left, and the one-line status message sits under them in their own column. The Tech tree button is lit (brand ring and glow) while the tree can be bought from, at a quarter close; the Bonus counter opens the tree too. Crystals come later.
- **Tech tree popup (Build 15; `tech-tree.md` section 2, mockup `R8-Tree-CE`):** on desktop its own larger frame, as tall as the window allows (1402 × 876 at 1440 × 900, 1185 × 744 at 1366 × 768; the Abilities picker uses the same frame); milestone tabs with round badges (CAP, DES, PER, CON, ACT) and "x / 27"; the map centred on its node, a `brand` rectangle with the port letters A–D in its corners and four lines leaving them, each in its colour and dashes (A `#5AB8FF` long `9 5`, B `tree-amber` dash-dot `12 4 2 4`, C `brand-light` short `5 4`, D silver `#D6CEF5` dot-dash `2 4 8 4`; never solid; bought stretches brighter and thicker, locked ones faint); each milestone its own layout (four corners, staircase, fan, street grid, U-turn: straight and 45° lines, nothing crossing, no label touching anything); circles, squares, hexagons, triangles pointing along their line and bullseye ends; bought = solid outline and fill, not bought = dotted outline, locked = dotted, faded and section-hatched; a dotted white ring on the selected unlock; for a selected triangle one dashed boundary round the stretch it raises (from just outside its ring, the split taken in) (no tag; the details panel lists what is raised), and "CAPS +3" on a short leader clear of the boundary, for the selected node one boundary per line round the upgrades it feeds (15.3, `tree-v2.md` section 5); faint drafting details that never touch a label (centre lines and a dashed ring on the node, overshoots at a few corners, one dimension line with arrows reading "3 UPGRADES", sheet numbers 1–5 on the right edge); full unlock names (two lines where needed); a soft breathing ring in the line's colour around every unlock affordable now and a dot on its milestone tab; on desktop the map fills its area with names at 12px or more and levels at 10px or more, labels 4px apart; the details panel (260px on desktop, with a Raises row) and under it a small title block ("SHEET CE-1", the milestone, "UNLOCKS x/27 · REV 15.0"); below the map on a phone, without the title block; the footer's Back and Abilities buttons and one primary.
- **Under the clock:** the issue toast, when there is one.
- **Middle:** six columns: Capacity Engineering, Design, Permitting, Construction, Activation, Cleared this week. Each stage column has a station badge on the dashed route line, the stage name, slot pips and a speed label. Under them sits a sunk trough with that stage's Job tiles stacked one per row, then dashed open slots, then the queue as a stacked deck ("QUEUE +3"). The bottleneck stage's badge gets a gold ring and its trough frame is inked in gold.
- **Cleared this week:** the last column. The week's raw total in `bin-total`, one block per cleared Job (crystal drops glow), and "Settles Friday".
- **Bottom-left:** the perk hand. Permanent perks as fanned cards (an equipped [FC] month-end scoring card is a permanent perk: full size, in the fan, on `bg-300`), dashed empty slots, the token pips, then the week-only cards, which are smaller.
- **Bottom-right:** the control dock. The ability buttons (once owned), Play/Pause, one speed button that cycles slow → medium → fast (three arrows, one, two or three of them filled; never a multiplier: Build 19) and the primary phase button ("Start March Week 3", or dashed "Week running…" while the week runs).
- **Bottom row fit (14.0 finish):** the perk hand and the dock always share the bottom row and never overlap; the troughs keep their full height. When it is tight they give way in this order: the ability buttons show only name, dot and key number (the state moves into the hover text); the perk cards fan out (more overlap, the one-shots tucked in after the perks; a hovered or focused card lifts 18px); the phase button takes a short label ("Week report", "Start week"; the full one is its title). Only below 1180px wide do the ability names shorten with "…". The top bar keeps the General Notes' 234px beside the buttons, so the score panel narrows instead of being covered.
- **Year result tables:** the Result column shows MET (green) or the shortfall as "−1,418" (red; "Missed by 1,418" for screen readers and as the title).
- **Floating:** a Rework drifts over the board's columns, tilted: a black sheet with a bone edge and violet light behind it, cut off at the edge of the columns.

## Drafted sheet

The board is an old hand-drafted technical drawing sheet; tiles, cards, chips, buttons, toasts and badges are the glowing game pieces sitting on it. Reference: `boards/drafted-sheet-desktop.html`.

- **Straight lines only.** Every line is drawn with a T-square and triangle: never wobbly, never a displacement or turbulence filter. The hand shows in uneven line ends: overshoot past corners, a fade where the pen lifts, a fraction of a degree off level.
- **Deterministic.** Every irregularity (overshoot lengths, tilts, fades, pencil offsets, where a construction line starts and stops) is derived from a stable id (a panel name such as `score`, or a stage key such as `design`). The same element draws the same lines on every refresh and after a reload; nothing jitters. Plain CSS and inline SVG only.
- **Colors.** `ink-line` for drafted linework (frames, sheet border, registration marks, centre lines, dimensions, hidden lines). `construction` for construction lines. `pencil` for pencil underdrawing and compass circles. None of them is ever used for text or fills.
- **Sheet.** A heavy outer border and a light inner border around the page, four strokes each, corners crossing unevenly. A fine 8px paper grid under the 40px grid. Small registration marks (circle and cross) at the four sheet corners.
- **Frames.** Stage troughs and the Cleared this week bin are square-cornered frames drawn as four separate straight strokes; the clock panel, the score panel, the general notes, the dock and the title block are chamfered the same way (16.1, see **Corners**), with a stroke across each cut. Each stroke overshoots its corners by its own amount, fades at both ends and may sit a hair off level. The score panel is inked a little heavier (`ink-dim`); the bottleneck's trough frame is inked in `gold`. Faint `pencil` layout lines peek out past the top and left edges of some frames.
- **Construction lines.** Very faint `construction` lines run across the sheet at the HUD baseline, the route line and the trough tops and bottoms, and down the sheet margins and through each station. Each starts and stops unevenly.
- **Hidden lines.** Open slots and empty perk slots are drawn dashed (1px `line-300`) with square corners.
- **Centre lines and compass.** A dash-dot centre line below each column, through its station. A faint `pencil` compass circle slightly off-centre behind each station badge.
- **Section hatching** (45°, faint gold) fills the Cleared this week bin; its figures sit on cleared patches of paper.
- **Dimensions** use open arrowheads, extension lines that start a small gap from the edge they measure, and the value on a cleared patch. Only real values the game has: today one dimension, the bottleneck stage's slot count ("4 SLOTS") under its trough. Never invent numbers.
- **General notes and callouts.** A "General notes" panel at the top lists live notes from the real game state, in a fixed order, each with a numbered balloon; the same balloon sits beside what the note refers to. Notes today: an open issue (balloon on the Job's tile), the bottleneck (on its badge), a week report's draft waiting (on the phase button), the month's goal met (on the score panel) and a full token bank (beside the tokens). No notes means no panel.
- **Title block** between the perk hand and the dock: Project (IDLE PM), Sheet (month · week, "MAR·2"), Scale (always 1:1; it showed the speed until Build 19) and Build with the revision triangle. It repeats what the HUD and dock say, so it is hidden from assistive tech, and it steps aside when the perk hand needs the room.

## Phone board (390 × 844 reference)

The full spec is `phone.md`; it applies at 600px wide and below. The same parts, stacked vertically, with no page scroll:

1. Top row: the clock ring, month, week and day, then Tech tree and Menu. Each clock line stays inside its block and shortens on the narrowest screens (see `phone.md`). (Crystals stay hidden until their economy exists.)
2. The score panel, smaller: the raw total, this month's bonus chip, then the Bonus counter at the end of the number row.
3. The General notes as one line (tap for all).
4. Station badges on the route line, used as tabs. The open stage is filled `brand` with a pointer under it; the bottleneck has the white outer ring and its balloon, with BOTTLENECK under it. Under each other badge, the slots in use.
5. One stage column filling the rest of the screen, its tiles full width; the column scrolls by itself, and a drafted dimension along its active slots gives the real slot count.
6. The bottom dock: Pause, a single speed button that cycles, a Perks button (opens the hand as a bottom sheet) and the primary phase button.
7. A one-line title block: Project · Sheet · Scale · Build.

Tap targets are at least `touch-min`. Touch: tap = Follow Up or select; long-press a tile = its details, or a hold once Steady Hand is owned (22.0; the "i" beside the Job number then shows the details); hold a queued tile (paused) = drag; swipe sideways on the column = next or previous stage; a double tap never takes a card or zooms.

**Held tile (22.0).** While held clicks land on a tile it has a 2px white outline and stays pressed 2px; nothing shows while a hold waits. The numbers of its held clicks (14px, dark outline) rise inside the tile, between the name and the bottom row, and never overlap.

**Robot helpers (22.0; `src/robots.js`, `hold-and-robots.md` section 4).** One per milestone on every Job its automatic clicks land on: Tally, Dot, Stamp, Rivet, Blink, in the milestone's colour (three shades), dark outline `#15101f`, 1.2px. Always 46px, never scaled. They are decoration: `aria-hidden`, no pointer events, over the tiles but under floats, popups and the queue deck. They keep clear of the Job number, the passings, the "i", and their own tile's hub and status; a hat may touch the foot of the tile above. Movement: a swing in poses (380 ms) for each automatic click, a blink every 4 s, and swinging legs when sitting; all of it stops with a pause, and there is none with low motion. An automatic click's number is 11px and starts beside the tool.

## Textures (since 13.1)

Three textures, each with one job (`boards/R7-Texture.dc.html`). Never on text, buttons or small controls, and never drawn live: each is a small static image or a plain pattern, so older phones do not slow down.

- **Vellum grain:** a faint paper speckle on exactly two surfaces: the board's sheet (under its grid) and the popup background. Nothing that sits on them carries it: cards, panels and boxes inside popups, the week report's stat strip, buttons, the stage troughs and the board's panels all have solid fills, so the grain stops at their edges (the browser tests check that nothing on either surface is see-through). A 256 × 256 tile (`assets/grain.png`, at most 5% opaque), with a slow density field so some patches are thicker than others rather than an even film. Drawn as a background layer, so it never takes a click and never sits on top of text. Off for `prefers-reduced-transparency`. (13.1 had it at 8% and even; lowered in the 13.1 follow-up.)
- **Section hatching (45°):** straight drafted lines, `rgba(138,127,181,.22)` 1px every 7px, rising to the right. It fills the tech tree unlocks that cannot be bought yet (their needs are not met); nothing else. (Until 16.0 it also filled the ten ends then "Coming in the next update".) The tree is SVG, so the hatch is an SVG pattern (`#tt-hatch`) rather than a CSS gradient; the shapes carry `data-texture="hatch"`. (The spec's orange hatch for issue-added work on a Job's progress bar is not drawn: the game does not track issue-added work apart from the rest of a Job's work.)
- **Inked stamps:** a speckled ink fill, dense with small gaps, with straight edges. A 64 × 64 mask tile (`assets/ink.png`, alpha = −2.4 × noise + 2.1, as in the mockup's ink filter). A mask image is fetched with CORS, which a page opened from `file://` cannot pass, so `styles.css` carries the tile inline (`--ink-mask`, a `data:` URL). Only the issue result stamp uses it.

`node assets/make-textures.js` makes both tiles (seeded, so the same files every time) and rewrites the `--ink-mask` line.

## Popups

- **One frame.** Every popup uses the same frame: `popup-w` wide, centered over the dimmed board. It is drawn like the board panels: a drafted-sheet frame (straight strokes, chamfered corners with a stroke across each cut, pencil underdrawing, the same for each popup every time; see **Corners**).
- **Popups fit their content (15.1).** A popup is only as tall as its content, up to the screen's height (less 12px a side); past that its body scrolls inside the frame (header and action bar stay put). No empty paper under the content. A **tabbed popup** (the week report, a month or year close) is as tall as its **tallest tab**, so switching tabs never changes the frame. The tabbed screens (Menu, Stats, Game history) keep the fixed `popup-h` frame. The tech tree and the Abilities picker keep their own larger frame. The Menu (Year results, Run and backup, Stage settings), Stats, Game history, the start screen, New Run and every confirmation use it too. See `boards/popup-report-draft.html` and `boards/popup-issue.html`.
- **Fixed header:** `popup-header-h` tall. A small `label` line on top (for example "Week report · draft"), the title in `popup-title`, and an optional counter on the right (Tokens 2 / 3; the bank limit, 5 or more with Long-Range Plan).
- **Widths (Build 16):** every popup is `popup-w` (880) wide except the tech tree and the Abilities picker, a draft of 4 or 5 cards (1040; 1200 with six cards in a row) and "Replace your reserved card?" (560).
- **Fixed action bar:** `action-bar-h` tall, along the bottom, the same in every popup. Secondary actions sit on the left (Minimize, Skip draft, Back, Cancel). Tools follow after a divider (Reroll · 1 token, Upgrade perk · 2 tokens). The one primary action sits on the right in `brand` with `glow-brand`, named for what it does ("Take Critical Path II", "Continue to April").
- **Choice cards** are playing cards, the same for the starting perk, the draft, Upgrade and Replace. Every perk card is the one card face (see **Perk cards** below).
  - **Issue cards:** a minimum height, growing with their text; every card in the row takes the tallest card's height (18.0: their text is never cut). A SAFE or RISKY badge, the title, an odds bar (Safe one solid bar; Risky split success `success` / failure `warn` by its real odds), and each outcome as a big percentage beside what happens. Outcome text is never shrunk, clamped or cut: the card grows to fit it.
- **Select, then confirm.** Nothing is selected when a popup opens and the primary is disabled. A click, Enter or Space selects a card: it lifts 10px with a "Selected" tab, and the others dim (about 50% opacity, desaturated). The arrow keys move the selection. The primary names the action ("Take Crew Productivity", "Choose Risky · roll"). Enter on the selected card takes it at once; a double click only selects (18.1).
- **Popup guard (18.1).** For the first 400 ms after a popup opens or changes to another screen, presses inside it (mouse, touch, Enter, Space) are ignored, so fast Follow Up clicking can't select a card or press a button. A press that began before the popup opened, or during the guard, does nothing when it is released. Nothing shows the guard, and it delays neither the popup's animation nor its announcement. Switching tabs, selecting and rerolling stay on the same screen and start no new guard; Escape and the arrow keys are never held back. Since 21.0 each finger's press is judged by itself, also one the browser takes for a second finger.
- **Scrolling (15.1).** Only a popup that has reached the screen's height scrolls, and then only its body (a tabbed report: its tab area, under the tabs), up and down, never sideways. Stats, Game history and the Menu scroll in their own panels. Nothing inside a popup has a scroll box of its own.
- **The week report** shows one slim strip (about 40px) with the week's numbers on one line: raw passings (week), bonus (week), month raw / goal, and the bonus bank. A tab row at the top of the body, **Report · Equipped n/6 · Settlement**, swaps the body in the same frame; **Back to report** (left of the action bar, or Escape) returns. Settlement holds the cleared Jobs, the bonuses, the raw plan and, at a month close, the pushed Jobs. The year result has **Report · Breakdown** the same way.
- **Week ready** is a briefing for the next week: on the left the perk this week's draft added as a full card tagged ADDED (or a dashed empty card, "No perk taken", after Skip draft); on the right the raw passings still needed per remaining week toward the month's base goal with a month-to-date bar, the bottleneck stage and its queue (or "No bottleneck"), open slots per stage, and the next-week-only perks (or "None"); below, the equipped perks as card faces (three a row on desktop, two on a phone). The hint "Reorder your queues before starting" sits beside Minimize. Every value comes from the game state.
- **Replace a perk:** the incoming perk as one card face labelled "Taking" on the left (on a phone, centred above); the six equipped perks as card faces, two a row, on the right (it stays in view while the grid scrolls). The selected perk is struck through and stamped **REPLACED**, like a revision on a drawing; the primary reads "Replace <perk>".
- **Upgrade:** the same card-face grid; once one is selected, the left shows it one tier up as a card face, with its current effect underneath, and the details box under the grid says Now and After (on a phone the preview is left out and the details box says it).
- **Escape** triggers Minimize, Back, Cancel or Close where the popup has one. Never during an issue (on the issue's result it closes it, like any key).
- **Month close** stays in the Week 4 report, as a one-line banner at the top of the body, above the strip: gold "JANUARY CLOSED · MET ✓" or `warn` "· MISSED ✗", with raw passings vs the goal, pushed Jobs, the month-end payout into the bonus bank ("+1,184 bonus"), at a quarter close the quarterly budget in gold ("Quarterly budget +394") and the token result ("+1 token", "Token bank full · no token", "No token").
- **Issue result** (since 13.1): see **Result stamp** below. After it closes, the toast keeps a record.
- **Issue result toast:** one line (badge and a short result, full text in its tooltip), under the clock and clear of the route line and station badges.
- **Nothing outside the frame:** never put buttons above the cards or alone at the bottom of the screen.
- **Phone** (≤ 600px, and popups up to 760px; `phone.md`; 15.1): a popup is a **sheet at the bottom of the screen**, the screen's full width, as tall as its content up to the screen less 40px, so the paused board shows dimmed above it. The action bar is at the bottom, in two rows: secondary and tools, then the primary at full width. Every card grid is **two columns** of card faces (see **Perk cards**); the issue cards are full-width rows (15.0). The body scrolls when the sheet reaches its full height.


## Perk cards (15.1: one card face)

**One card face everywhere.** Every perk card the game draws is the same face, S and Fiscal Close cards included (they keep their own colours): the draft and the starting perk, Upgrade and Replace, the week report's ADDED card and its Equipped grid, the Equipped tab, the phone perk sheet's details, and the tooltip of a hand card or a one-shot chip. In code it is one component, `cardFace` in `src/ui.js`.

- **What it shows:** the tier letter and rarity (FC · Scoring for a Fiscal Close card) top-left, mirrored bottom-right; the milestone on top; the card's drawing on graph paper (one per milestone, inline SVG in the ink line colour); the name; the description of what it does, in full; and how long it lasts (Permanent, Next week only, This week only, Used in <week>). The frame (see **Corners**) and letter use the rarity tokens (see Color).
- **Size:** on desktop at least 13:17 (208 wide, so 208 × 272); on a phone no ratio at all (16.3). A card is as tall as its text, and a grid row takes its tallest card. **Nothing shrinks to fit**: every name is the same size (a long name wraps), every description is whole (no clamping, no smaller step).
- **Build 16 face rule:** the drawing's window is about **72px** tall on desktop (on a phone, 16.3: in proportion to the card's width, 72px at 178px wide, so about 53px at 320, 67px at 390 and 75px at 430), and the name and description sit **centred vertically** between the window and the Lasts line. Every card in a row or grid takes the height of the tallest card. (A card face must keep `min-height: auto`: that is what lets a 13:17 box grow with its text.)
- **4 and 5 card drafts (Capacity Lead):** desktop keeps **one row**, the cards narrower (4 cards 232px, 5 cards 184px; with a reserved card in front, 172px) in a wider draft popup (1040px; 1200px for six cards); the text never shrinks, so cards grow taller instead. Only a desktop window too narrow for a row of five or six (761 to 1119px wide) wraps them, as many a row as fit at their full width, centred, the reserved card on its own row above a level divider (as on the phone). Phone: the same two-column tilted grid, an odd last card centred.
- **Desktop:** no tilt. Offers sit in one row; the Equipped grids are three a row (six in one row only if a popup is ever wide enough for six); Upgrade and Replace are two a row beside their featured card.
- **Phone (16.3: the desktop face):** the same face as desktop, not a squat variant: the milestone centred (clear of the tier letter, and for a two-word milestone of the rarity word too), the same parts in the same places, the same 11px chamfer, frame and marks. The window, spacing and type follow the card's width in the desktop's proportions (type up to the desktop's 17 / 12 / 9px, never below the phone's earlier 14 / 11.5 / 8px; all faces on one screen share one type size). Every card grid (Equipped, the week report, drafts, Upgrade, Replace) is **two columns**, each card the column's width, at most 208px (wider screens get room around the grid, not wider cards); with an odd number of cards the last sits centred on its own row. Each card **leans** by its own small angle between about -2° and +2° (never quite straight), fixed by the card's family id so it is the same on every redraw. A **selected or pressed card straightens** (and lifts a little).
- **The hands are the one exception.** The desktop board's perk hand (bottom left) and the phone's perk sheet keep the **mini card** (the face's 13:17 at 78 × 102, 70 × 92 on a phone): the rarity letter (and ★), the rarity (or This week / Next week for a week card, Ready for a Ready card; see **Cards v2 marks**) and the name, which wraps at the same size and never shrinks. Hovering or focusing a hand card shows its **full card face** as its tooltip; on the phone, tapping a card in the perk sheet shows its full face in the sheet's details box.
- **Names break only between words (16.0; 16.1: whole words first).** A name wraps between words or after a hyphen. A word keeps its hyphenation points only where it cannot fit on a line by itself at that card's size (`fitNameBreaks` in `src/feedback.js`, measured after drawing by `fitNames` in `src/ui.js`), so "Overdue Cut / Priority" wraps whole and never "Pri- / ority". The points are dictionary points that leave readable parts ("Prior-ity", "Capac-ity", "Expe-diter"): three letters or more before a break, except the prefix Re- and Ap-proval. A single word too long for its line breaks only at those points, with a real hyphen ("Permit Expe- / diter", "Crew Produc- / tivity"), never a bare split. The game puts soft hyphens in the long words of card names (`nameBreaks` in `src/feedback.js`; a unit test asks every word of seven letters or more to be listed), because the browsers' own hyphenation (`hyphens: auto` with `lang="en"`) does not do it: Firefox never hyphenates a capitalized word and Brave has no dictionary until it downloads one. The CSS allows no other break inside a word (`overflow-wrap` and `word-break` normal). This holds at every card size: full faces, the hands' minis (78 × 102, 70 × 92, 62 × 81 on a short phone, whose padding is tighter so a four-line name shows whole), the reserve slot and the replace popup's minis.
- **The Lasts line is one line (16.0).** LASTS, the value and the "2 wk" chip never wrap and never shrink: the gaps are 4px and the line keeps only the room the mirrored tier letter needs. Where a card is too narrow even so, the wording steps down, like the phone clock: "Next two weeks" → "Next week" → "Next wk", "This week and next" → "This week" → "This wk", "Used in September Week 4" → "Used Sep Wk 4" → "Used", and with a chip the last step is the chip alone ("LASTS [2 wk]"). A shortened line keeps the full wording as its title (and in the card's label). At 1440 wide the six-card row keeps "Week card [2 wk]" whole; a 320-wide phone shows "LASTS [2 wk]".
- **Scrollbars (16.0; drawn by the game since 19.0):** inside popups and the phone's perk sheet a scrollbar is 10px wide: the thumb `--ink-faint` on a visible `--bg-000` track with a `--line-200` outline, beside the text and never over it. It is drawn by `ui.js` (`syncBars`), because Firefox can't be given a width and shows a hairline on Linux. The thumb drags, a press on the track moves one screen. On a phone it only shows the place. A report's tab has one only when that tab's own content scrolls; the frame keeps the tallest tab's height. The hover face keeps the browser's thin bar.
- **Disabled primary (19.0):** a flat `--line-100` plate with `--ink-muted` words, full opacity, no glow: at least 4.5:1, and plainly not the live violet button.
- **Empty circles (19.0):** slot and token circles are drawn with a border, not an inset shadow (Firefox drops a shadow's edge row between two pixels).
- **Chips stay chips:** the one-shots in a report ("One-shots used this week", "Next week only", "Cards used in the settled week") are small pills; hovering one shows its card face.
- An empty slot is a dashed outline at the face's size (in the hands, at the mini's).

## Cards v2 marks (17.0)

The card pool and its rules are in `design/cards-v2.md`. These are the marks it added; nothing else on a card changed.

- **★ (a star card, offered about a third as often):** a small star right after the tier letter, raised (top −.1em), .55em wide, in the letter's own rarity colour. It shows wherever the letter does: the full face's corner indexes and the mini's top line. On a full face the milestone label keeps at least 4px clear of it: a star card's label gets the star's room (14px) on its left. No other visual change.
- **"In effect now" tags** (`cardStatus` in the engine, `cardTag` in `src/ui.js`): a small chip, Space Mono 700 8px, letter-spacing .06em, padding 2px 3px, dark `bg-000` text.
  - **ON**, green `success`: a card whose effect switches on and off (a weekday, a season, a full or empty queue, a stack above 0, a timed slot), while its condition holds. Always-on cards never get a tag, and none shows between weeks.
  - **Warning**, orange `warn`, with the downside's own word: Fax Machine JAMMED, Holiday Week HOLIDAY, Summer Season SLOW, Rain Delay RAIN, Quiet Night QUIET (STOPPED or SLOWER where a card names no word). A warning also adds a general note ("Fax Machine: Permitting jammed today").
  - Where: hung on a mini hand card's top edge (top −6px, right 4px; −8px on the short phone), out of the top line so the name keeps its room; after the name on the phone Perks sheet's chips. One short pulse (600ms, scale 1.3) when a tag switches on; none with reduced motion.
- **Ready cards** (wait until used, rule 14 of the spec): the violet UI colour, `brand` ring and `brand-light` letter and word, never a milestone's colour: the hand's small card, the phone Perks sheet's chip ("· ready") and the report's chips. The mini's word is READY. The Equipped tab lists them.
- **Week cards in their rarity colour** (17.0 step 7): a week card's ring, letter and glow come from its rarity like any card's; its word (THIS WEEK, NEXT WEEK) says it is a week card. Until 17.0 they were teal, Activation's colour.
- **The mini's top line:** the tier letter, its star in a spot of its own right after it, then the rarity word, which never shrinks or cuts: it moves whole to a second row where the line is too narrow.
  - Desktop mini (78 × 102): letter 14px, word 8px. The word wraps for B★ UNCOMMON and S★ SUPERIOR (the top line is then 23px tall instead of 14).
  - Phone mini (70 × 92) and short-phone mini (62 × 81): letter 12px, word 7px (letter-spacing 0 on the phone mini). Every rarity word fits on the line, ★ included; a four-line name (Copy-Paste Engineering) is never cut.
  - A Fiscal Close mini's FC letter is 11px. `tests/name-widths.json` (the opt-in `name-widths` flow) holds the measured widths; a unit test checks that every card name fits every mini.
- **The phone Perks sheet's "This week" row** (its footer): the label This week, then a chip for each running week card, each card for next week ("· next week") and each Ready card ("· ready", violet), each with its tag; "none" when there are none. The row takes the line's room first. Where its chips and Close do not fit side by side, Close moves to a line of its own under them (right-aligned) and the chips wrap; a chip is never wider than the row. Checked from 320 to 430 wide with 0–4 week cards (`mini-labels`, `phone-check`).
- **Counters:** a stacking or streak card shows its running count ("3 of 5 Jobs", "Streak: 2 weeks", "Best hub this week: 2 of 3 clears") on its full face where it is in play: the hand's hover face, the phone's details box and the Equipped tab. Never on a mini.
- **Settlement lines:** every card's line starts with when it pays: "Weekly:", "Month close:", "Quarter close:" or "Year end:" (since 19.0 Audit Proof's starts "When other cards pay:", because it adds to them whenever they pay), the "not paid" lines too ("Weekly: Hub Hat Trick - not paid (no hub had 3 Jobs clear)").

## End reward marks (Build 16)

The ten draft, token and perk ends of the tech tree mark the cards and screens they change. Boards: `boards/R9-*.dc.html` (their perk names, such as Quarter-End Push, are placeholders, not game cards; where a board and the game differ, the game wins). Stamps follow the result-stamp style at card size: Space Mono 700 11px, letter-spacing .14em, a 2px border in the stamp's colour, radius 4, a dark see-through fill, rotated about -9°.

- **+1 TIER** (green `success`), at the top right of the drawing: the card rose a tier when it was dealt (Capacity Lead) or reserved (Construction Manager). The card shows its new tier.
- **RESERVED** (violet `brand`), over the drawing: Construction Manager's reserved card, in drafts, in the desktop reserve slot and on the phone Perks sheet.
- **CHAMPION** tag (orange `warn`, dark text, like ADDED): the Fiscal Close card Fiscal Close Champion guarantees in a month-close draft.
- **"2 wk" chip** (lime `#B8E86A`, dark text) beside Lasts: a week card that lasts two weeks (Ribbon Cutting); "1 wk" in its second week. Lasts reads "Week card" on an offer.
- **Reroll · FREE** (Design Lead): FREE in green and a round green count badge (`success` with `#0E1A12` text) of the free rerolls left; once they are used the button is the paid reroll as before.
- **Upgrade · +2 tiers** (Permit Lead; "+2 tiers" on a phone).
- **+1 TOKEN** stamp (green) on the month-close banner beside "beat by n%" (Friends at City Hall). The banner's token result counts every token the close paid ("+2 tokens").
- **Reserve** button under each draft card (Construction Manager): a small secondary button (32px, transparent, a `line-300` outline, a bookmark icon), "Reserve · 1 left" at level 2. The buttons hide once the month's reserves are used.
- **The reserved card in a draft** comes first, with "Reserved in <month>" under it, behind a **dimension-line divider** labelled "RESERVED · 1 / 1" (vertical with arrowheads on the desktop, across the sheet on a phone).
- **Replace your reserved card?** A small popup (560 wide on the desktop): "Construction Manager · 1 slot", the old and new mini cards with an arrow, what happens, "Keep <old>" and the primary "Reserve <new>".
- **Reserve slot:** desktop, just left of the perk hand: a dashed violet outline (1.5px, square since 16.1) round the mini card, stamped, then a short divider; hovering shows the full face. Phone: at the top of the Perks sheet under "Reserved · take it at any draft"; a tap shows the full face in the details box. Only with Construction Manager.

## Bottleneck (since the 13.1 follow-up)

The bottleneck stage (the full stage with the longest queue) keeps its milestone colour. On top of it:

- a second ring outside the badge: 3px of white, 3px out from the badge's own ring (on desktop the badge ring is 5px; on a phone tab 3px), with a soft white glow; the pencil compass circle is hidden there so the two don't cross;
- the glow pulses slowly (2 s); with reduced motion it is a still glow;
- the label under the badge reads **BOTTLENECK** in white (desktop: in place of FULL, between the slot pips and the speed; phone: in place of "2/2 full", 8px so it stays within its tab); screen readers still hear the slots in use and "bottleneck";
- its column's frame, the queue deck's count and its note balloon are white (desktop and phone).

Gold is not used for the bottleneck any more: the gold cleared bullseye, bonuses and golden Jobs keep it.

## Result stamp (since 13.1)

Confirming Safe or Risky no longer closes the issue at once: the same popup shows the result (`boards/R7-Result-Ability.dc.html`). The roll and its effects are exactly as before.

- **Cards:** the chosen card stays raised with a ring and glow in the result's colour; the other fades to 35%. On a chosen Risky card the outcome that did not happen (its row, and its part of the odds bar) dims to 40%.
- **Outcome box** (desktop since the 13.1 follow-up; the phone had it from 13.1): under the cards, the outcome that happened in bold with its text, and on Risky the one that did not happen dimmed under it. On desktop it is as wide as the two cards (746px).
- **The stamp** lands across the middle of the chosen card, turned −9°: **APPROVED** in `success` on a Risky win, **DENIED** in `deny` on a Risky loss, **FILED** in `filed` on Safe. Space Mono bold, 40px (18px on a phone), letter-spacing .14em, a 4px border in the same colour (3px on a phone), radius 10px, a dark translucent fill so the word reads over the card's text, and the ink texture.
- **Motion:** it slams in over 250ms (scale 1.4 to 1, with a small rotate settle). With reduced motion it fades in over 150ms instead.
- **Closing (since the 14.0 follow-up):** it stays up until the player presses **Continue** (no automatic close; `config.ui` holds presentation timings only and never enters a run or a save). Continue has focus, so Enter, Space or Escape close it; a click on a card or outside does nothing. The key that confirmed does not count, and a held key (key repeat) never does. The board stays paused until then.
- **Paused:** the board stays paused until it closes.
- **Screen readers:** a polite live region in the popup announces the result once ("Approved: no delay.", "Denied: +1.5 day(s) of Construction work."). The toast is no longer a live region.
- **Build 14:** an Issue ability chosen as the third card stamps its name (**EMERGENCY LOCATE**, 28px) in its milestone colour; a loss an After-a-loss ability covers is held (`feedback.shouldHoldResult`, true for a record with `pending`): see Abilities below.
- **Covered issues (18.0, issues v2 spec 5.3):** when a card or upgrade makes the issue cost nothing whatever the choice (Crew on Standby, Easement Signed, TCP Pre-Approved, Clean Bill, the tree's Standby Crew), the popup shows **one card**, badge COVERED, "Covered by <card>" and its payout, already selected, with **Continue**: no roll, no Safe or Risky, no Issue ability. The result stamps **CLEARED** in `brand` (the Ready cards' violet), placed in the card's lower half on desktop so it covers no text; the toast badge reads COVERED. A Risky choice that ends exactly like Safe either way shows one row, "Same result either way", and confirms without a roll (FILED).

## Issues on the board (18.0, `issues-v2.md`)

- **CLEARED stamp:** the result stamp of a covered issue, in `brand` (violet, like the Ready cards). See "Covered issues" above.
- **SLOW and STOPPED tags:** while an issue slows or stops a milestone, its column has an orange tag under its name, "SLOW 40% · 1.5 DAYS" or "STOPPED · 2 DAYS": the cards' warning tag (`warn`), with what is left of the time. Several slowdowns show as one tag; a stop wins over them. On a phone the milestone's tab says SLOW or STOPPED too.
- **Milestone balloon:** a general note about a whole milestone (an open milestone-wide issue, a slowdown or a stop) has its numbered balloon on the column's badge, because there is no tile to pin it to. On a phone it is on the milestone's tab. The bottleneck keeps its own balloon beside its word.
- **WEATHER tag:** a plain grey tag in the popup's header, for weather issues only.
- **Issue cards never shrink or cut their text.** The card grows, and the other card in the row takes its height.
- **Start screen Menu button:** a ghost button. On a phone it is 44px tall and sits in the sheet's top right corner, level with SHEET 00 · START, in place of that corner's registration mark. On desktop it is in the row with Stats and History. See `start-screen.md`.

## Abilities (Build 14, `abilities.md`)

- **Colour:** each ability takes its milestone's colour token (`--ms` from the `.ms-<stage>` class); nothing new is added to the palette. Issue-added work is `warn`, hatched.
- **Dock buttons** (150 × 46 on desktop; on a phone a third of the row, the name and the dot only, the state in the long-press text): the name (Space Grotesk 13px bold) over a Space Mono 9px status line ("1 · READY", "2 · 4W", "1 · 2.0D", "NEEDS A CE ISSUE"), with an indicator at the right. Ready: a 2px ring in `--ms` with its glow, the dot filled. Just fired (0.5 s): a white ring and white glow. Running: the ring and a 3px bar along the bottom that drains. Armed: the ring and a pulsing dot. Waiting: `bg-500`, a 1px inset outline in `--ms` at 55%, a hollow dot. Cooling: the same with the section hatch (white at 6%, 45°, 9px) and a conic pie filling in `--ms`. Empty: dashed `line-300`, "Empty slot". Desktop: left of Pause, after a 1px `line-200` divider.
- **Firing:** a stamp on the milestone's column (the issue stamp's ink and border, 3px, Space Mono 20px name over a 10px subline, turned −7°, landing in 220ms, fading at 1.2 s, gone at 1.5 s; flat fade with reduced motion); a 2px outline in `--ms` on the Jobs it affects while it lasts; a chip on the column head (`--ms` fill, dark Space Mono 9px: "×2 · 1.4d", "+15% · 2 LEFT"); a log line above the dock for 10 s.
- **Forecast:** a hatched `warn` flag "FORECAST · ISSUE HERE NEXT WEEK" on the column head; "No issue forecast" by the week title.
- **Auto-clickers:** a 14px timer glyph in `--ms` on the column head, scaling 1.3 → 1 on each click (still with reduced motion).
- **Issue card:** the third card is 252px wide (Safe and Risky shrink to match), its badge "<CODE> ABILITY" on `--ms`, a full bar in `--ms`, "100%" and the effect, and the footer "starts its N-week cooldown". Cooling: hatched, 70% opacity, "Ready in Nw", not a choice. Result cards are 232px tall on desktop so the outcome box and the offer fit 880 × 620. On a phone (15.0) the issue cards are stacked full-width rows (Safe, Risky, the ability) and the stamp sits in its own band at the foot of the chosen row (20px), over no text; see `phone.md`.
- **Offer strip** (a held result): under the outcome box, a 4px `--ms` rule at the left, "<CODE> ABILITY · SLOT n" and the cooldown on one line, "<Name> is ready: <offer>." under it. Footer: Accept result (secondary) and "<Name> · <action>" (primary).
- **Picker:** the tree popup's frame; three slots (filled: number, name with its state beside it (the dock's filled dot when ready, a pie and weeks when cooling), code and state words, a 2px `--ms` ring, and a ghost **Unequip** button on the right, or **Swap in** (outlined in `--ms`) when all three are full and an unequipped ability is selected; empty: dashed; the slot itself is not a button); phone milestone tabs: ring and code in `--ms`, the open one filled; a legend of the four grey kind chips; a 5 × 3 grid, one column per milestone under its code and a 2px underline, 104px cards (owned: name, kind chip, "every Nw", the effect clamped to 3 lines; equipped: `--ms` tint and a slot badge; selected: raised 3px, `--ms` ring and a white outer ring; not owned: the lock hatch, the triangle and line).

## Text selection and tables (14.0 follow-up)

- **No selection:** every element has `user-select: none` and `-webkit-touch-callout: none`; inputs, text areas, selects and `contenteditable` stay selectable.
- **Tables** sit in a `.tbl` box that scrolls sideways (`overscroll-behavior-x: contain`) if a table is still too wide; column headings never wrap and are short (Raw, Bonus, Target, Short, …) with the full words in `title`; months are three letters; words are never split inside a word (a Job id stays whole, `.nw`).

## Job tile states

**The drawing (Build 20, `design/jobs.md` section 10):** a section through the street, 26px high, one cell per housing with the work bars' 6px gap, so each stands over its bar and nothing crosses the gap. Ground line `ink-faint`; aerial a line on two poles, underground a dashed line below the ground, both `ink-dim`; a housing that is both has a thin `ink-dim` line down its right-hand pole to the dashed one; every housing is one 10 × 6 box (on the pole line, or on the dashed line when only underground), `bg-100` with an `ink-muted` edge, `brand-deep` while worked on, `brand-light` when done (`ms-act` in Activation). Not known yet: a dashed `scope-text` box with a question mark (14 × 14) before the housings are known, then one whole 12 × 12 box per housing, just above the ground line. A reveal floats up from the tile's middle in `brand-light` for 1.8 seconds. Every normal tile is the same height, and its text wraps: nothing is cut off or shrunk.

| State | Look |
| --- | --- |
| At rest | `bg-300`, `line-200` 1px ring, `press` lip |
| Hover | `brand-light` ring (since 15.1 hovering a Job does nothing else; Crew Check-In auto-clicks without it) |
| Pressed | `pressed` lip, translateY(3px) scale(.97), `brand-light` 2px ring + `glow-brand`, a `pop` floats up |
| Golden | `gold-deep` ground with a moving shine, `gold` 2px ring and two corner marks, a `gold` strip (★ GOLDEN, CLICK FOR MORE or MAXED), gold number 24px, the Job's drawing in gold, the multiplier (24 to 38px) with "+N bonus", a 12px meter (`gold-well`, `gold-line`, filled `gold-dark` to `gold`) with a `gold-light` mark at each third, the work bar with its message. Glow, shine and multiplier grow with the meter. Its text wraps, and is never cut off or shrunk. In a queue: the ring, the strip with multiplier and bonus, no shine |
| Escalation | `boss-deep` ground with diagonal hatching that thickens as HP drops, `boss` 3px ring + `glow-boss` and two corner marks, a `boss` strip (ESCALATION, DUE N DAYS), number 30px, an HP bar in 12 pieces (16px, phone 18px), the work bar on one line with its message, no bottom row, the Job's drawing in `boss` colours between the name and the HP, the milestone path (`boss-done`, `boss`, `boss-line`). Under 20% HP the ring pulses white. Its text wraps, and is never cut off or shrunk. `boss` red and `warn` orange are close for red-green colour blindness, so red never stands alone: it always comes with the word, the strip or the corner marks |
| Rework (floats) | `rework-sheet` ground, `rework-bone` 3px edge, `glow-rework` and turning rays behind; a skull with `rework-eye` eyes on top, hands at the sides, 20 bones (a hit one turns `rework-gone`), seconds and a clock bar; the last 6 seconds in `rework-late` |
| Blocked | normal tile with `alert-text` status line |
| Queued | not shown as tiles; counted in the deck |

## Icons and glyphs

There's no icon font yet. Use plain text glyphs in the current color: ◆ crystal, ★ golden, ▶ speed, ❚❚ pause, ● ○ slot pips, ◎ cleared. Never use emoji. Icon-only buttons need an `aria-label`.

## Content

- Jobs are `Job-25001` style IDs (`JOB-25001` on tiles).
- All names and places are fictional.
- Write in sentence case, except `label` text, which is uppercase.
- Keep words short on the board: a tile shows its number, its name and one status. The rest goes in tooltips and popups.
- "Fiscal Close" survives only as the [FC] month-end scoring cards.

## Accessibility

- Text meets 4.5:1 on its ground. `ink-faint` is only for 10px+ labels on `bg-000`/`bg-100`.
- Tiles, cards and badges are real `<button>`s.
- Focus shows a 2px `brand-light` ring.
- Reward states never rely on color alone: golden says "GOLDEN" and its multiplier, escalation says "ESCALATION", rework says "REWORK" with a countdown.
