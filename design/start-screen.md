# The start screen (release 17.1)

The screen a player sees every time the page opens. It replaces the Continue / New run popup of Builds 9 to 17.0.

**Since 25.0** the button says **New Project** everywhere, and it opens the length cards ("How long is this Project?", `projects-and-pms.md`) before anything starts. The question about replacing a run comes after the length; Cancel goes back to the cards.

**Reference boards:** `design/boards/start-screen-desktop.dc.html` and `design/boards/start-screen-phone.dc.html`. They are copied unchanged from the design canvas: plain HTML, SVG and CSS inside the canvas's `<x-dc>`, `<helmet>` and support.js wrapper, which can be ignored. Every number on them is example data; the game shows real state.

**Code:**
- `src/start.js`: the drawings and the panel models. These are pure functions.
- `src/startmap.js`: the plant map's data, taken from the boards.
- `src/ui.js`, section "the start screen": the layer, the intro, the panels and the input.
- `styles.css`, block "17.1: the start screen".

## What it is

- **When it shows.** On every page load, with or without a saved run, and from **Menu → Start screen** without a reload.
- **The board behind it.** The real game board renders behind the screen, paused and dimmed: a dark overlay (rgba(6, 5, 11, .74)) with a 1.5px blur and saturation at .8.
  - **Before a run is live in this tab,** the board is a picture of the saved run, or of a fresh run (the `?seed=` seed, else a random one) when nothing is saved. It is drawn once. It never ticks, is never saved and never takes the tab lock.
  - **From the Menu,** it is the live run, paused by the Menu's own pause.
- **Rules kept exactly.**
  - The two-tab lock: the start screen warns when another tab is live, and Continue takes control as before.
  - Every save and seed rule.
  - The replace-your-run confirmation.
  - Import and export (in **Menu → Run and backup**; with nothing saved, Import backup is also on the start screen, 17.1c), and the unreadable-save download (on the start screen, as the only way to keep a damaged save).

## Size

- **Desktop:** a 1120 × 740 sheet, centred. It is scaled down (never up) to fit a smaller window: `min(1, (w − 40) / 1148, (h − 40) / 752)`. Nothing scrolls.
- **Phone:** the screen less 12px on each side, so full width less 24px and full height less 24px. The phone layout is the game's own rule (`viewport.js`): ≤ 600px, or touch and portrait ≤ 760px.
  - At 390 × 844 the content fits exactly, as on the board.
  - With less to show (nothing saved, no Last run), the spare height is shared evenly between the blocks (17.1b): the gaps under the route, between the panels and above Stats / History grow together, so no empty band is left.
  - On shorter phones (375 × 667, 320 × 640), the gaps stay at their minimum and the column scrolls inside the sheet when it must. The page never scrolls. Below 390px the tagline takes two lines and Play this seed goes under the numbers (18.0).

## The intro (about 3 seconds)

The order follows the boards:
1. The board dims.
2. A paper roll unrolls the sheet from right to left (0.25 s to 1.15 s). The roll stays at the left edge.
3. The sheet's double border and registration marks draw in.
4. The panels' drafted frames, the construction lines and the backings fade in, from 1.3 s.
5. The "Idle PM" lettering draws in: guides, faces, outlines, hatching, centre marks, then the dimensions.
6. The route line and its five stations pop in.
7. The panels rise in.
8. The tagline appears last (3.1 s on desktop, 2.8 s on a phone).

**Skipping.** A click, tap or key during the intro skips straight to the finished sheet.
- That press does nothing else: its click is swallowed, and a held key's repeats are swallowed until it is released.
- After the intro (finished or skipped), focus goes to the primary button: **Continue**, or **New Project** when nothing is saved.
- **Focus ring (17.1b):** the design system's 2px brand-light ring, for keyboard use only. After a click or tap (or with no input yet), the button gets focus without a ring; a key press shows it. When the intro was skipped with a key, it shows at once. The other buttons keep the game's ring inside their cut corners. The glowing primary has no clip of its own (its glow spills out), so an outline would be a plain square: since 17.1c its ring is a layer of its own (`::after`), a 2px brand-light band 3px outside the button cut to the same chamfer (top-left and bottom-right), on desktop and phone.

**Reduced motion** (`prefers-reduced-motion: reduce`):
- There is no intro and no roll.
- The sheet shows finished, and the plant map is still and fully drawn.

## The "Idle PM" name

The name is not a font. It is the boards' drawn 3D block lettering, built in `start.js` from glyph outlines on a unit grid:
- **Grid unit u:** 12.2px on desktop and 6.1px on a phone.
- **Extrusion:** (1.86u, −1.38u).
- **Arcs:** sampled 14 steps a quarter.
- **Faces:**
  - A face is drawn when its outward normal faces the extrusion.
  - It is a top face (#2E2650) if its edge runs more across than up, else a side face (#1A1630 with a shade pattern).
  - Faces are drawn back to front.
- **On top of the faces:** the front outlines, section hatching, centre marks, guide lines and (on desktop) the 43.4 and 10 dimensions.

Every number is rounded as the boards wrote it. A unit test checks the result against both boards:
- All 53 faces match, in the same order, and every outline and mark matches.
- The one exception is the desktop width dimension. The board drew it at an unrounded y = 69.164; the game draws 69.2.

## The plant map

Behind the panels, four made-up neighbourhoods are drawn and erased in turn: one every 32 s, on a 128 s loop.
- The lines draw with a stroke dash; the drop marks blink.
- The group is at .68 opacity, as on the boards.
- **Cul-de-sacs (17.1b boards):** drawn like real subdivision plans. The road opens into a wide turning circle (radius about 2.6 × the road's half-width), pie-shaped lots fan round its far side with a curved back lot line, and the cable wraps round the circle with taps and drops into the lots.
- **Data:** the boards' 142 paths per layout, stored relative in `startmap.js` (about 127 KB). The unit test checks that they decode to the boards' exact geometry, and that every path's class, fill, stroke, opacity, width and delay match.
- **Pausing:** the map's animations pause whenever the start screen is hidden. The screen keeps its map between showings, so the loop never restarts.

## Panels

- **Saved run.**
  - Shows the month and week, the year, the seed and the status, read from the real save. The status is "Paused", or "Opening pick" before the first pick, or "Year complete" at a finished year's recap.
  - **Continue** is the glowing primary.
  - **No save:** "No saved run" and "Start a new Project below". New Project then becomes the glowing primary. An **Import backup** button sits under it (17.1c): the existing import, which loads the backup's run and merges its history (nothing is replaced, so it does not ask first).
  - **Unreadable save:** "Can't be loaded", the reason, and the unreadable-save download.
  - **Another tab live:** the warning appears under the summary.
- **New Project.**
  - A labelled **Seed** field (blank = random; 0 to 4,294,967,295, with the same validation and messages as the New Project popup). It always starts empty, with the placeholder "Random": on a page load, after a run, and from Menu → Start screen (17.1b). A seed typed before a confirmation or a popup is kept when the start screen comes back.
  - With the test option `?seed=N` in the address, a blank field means seed N (as a page load without a save used to start it), and the hint says so.
  - The **New Project** button: the length cards.
  - Over a run that would be lost, the existing confirmation comes last, once the length is chosen. Cancel returns to the length cards, and Back from them to the start screen, with the typed seed kept.
- **Last run.**
  - Shows the most recently played Finished or Abandoned game in History.
  - Raw passings against the annual goal, with a bar. The gold mark is the goal.
  - A stamp:
    - "PASSED BY n" in the success colour;
    - "MISSED BY n" in warn;
    - "ABANDONED" in grey.
  - Months met (n / 12), issues and Follow Ups. "Not tracked" appears where the save could not count a value.
  - **Play this seed** goes straight to the length cards with that seed, as the History screen's does.
  - **No ended game in History:** "No finished runs yet" and no numbers.
- **Stats and History.** They open the existing screens over the start screen, and closing them returns to it (focus back on the button).
  - **Stats** is the live run's. Without one, it is the saved run's. Without that, it is the Last run's. It is disabled when none exists.
- **Menu (18.0).** On a phone it sits in the sheet's top right corner, level with SHEET 00 · START and 44px tall, so it shows without scrolling at every size (that corner has no registration mark). On desktop, where the Saved run panel fills that corner and the sheet never scrolls, it is the third button in the row with Stats and History. It opens the game's own Menu over the start screen; closing it returns here with focus back on Menu, and nothing is started or saved.
  - With no run open in this tab it shows **Run and backup**: Import backup, Export backup (the saved run; off when there is none), New Project and Game history. Year results and Settings need a run, so they are greyed out. Stats works as the start screen's own Stats button does.
  - Import backup over a saved run asks first, with the existing confirmation. A file that cannot be loaded is reported in the Menu.
  - From **Menu → Start screen** (a run open behind it) every tab works.
- **Title block.** IDLE PM · START · 1 : 1 · the release (`IDLEPM_RELEASE`), with the build in a revision triangle.

## Buttons

The game's own chamfered buttons, not the boards' outline buttons (the game has no outline style):
- The glowing primary uses `.st-primary` with the 16.1 glow round its cut corners.
- The other buttons use the ghost style.
- The unreadable-save download uses the mini style.

Every button and the seed field are real elements with labels.

## Where the game differs from the boards

The game wins where they disagree:
- **Buttons:** ghost and primary, as above, instead of outline buttons.
- **Phone tagline:** the board put it over the route line. The game sets it between the name and the route, on one line (12px; below 390px two lines, with the header 14px taller and the route that much lower to give them room).
- **Phone Last run:** the board leaves out months met, issues and Follow Ups and stamps a short "MISSED". The game shows all three and the full stamp text ("MISSED BY 15,690"), as the spec asks. Its heading drops the year to stay on one line.
- **Import backup and Export backup** live in **Menu → Run and backup**. Since 18.0 the start screen has a Menu button that opens it. With nothing saved, Import backup is also on the start screen, under "No saved run" (17.1c), with the same import behaviour. With a save, neither is on the start screen.
- **Status words:** the boards only show "Paused". The game also says "Opening pick" and "Year complete" when those are true.
- **Width dimension:** rounded to 0.1px (69.2, not the board's 69.164).
