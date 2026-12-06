# Idle PM browser tests

End-to-end checks that drive the real game in **headless Brave** and **headless Firefox**. They are for guarding the game during changes such as the restyle. They don't change the game: `index.html` still opens directly with no build step and no dependencies.

- **No packages.** Node (22 or newer, for the built-in `WebSocket`) talks to the browsers directly:
  - Brave through the Chrome DevTools Protocol (`cdp.js`).
  - Firefox through WebDriver BiDi (`bidi.js`), with no geckodriver.
- **No visible windows.** Each browser runs headless with a throwaway profile in the system temp folder, deleted afterwards.
- **Real input.** Each flow gets fresh storage (a new browser context). Clicks are real pointer events at the element's position, after checking that the element is visible, enabled, not behind a dialog and not covered.
- **Repeatable.** The game loads from `file://` with a fixed seed (`?seed=4`, or 9 or 777 where a second run is needed). Short weeks (`?week=`) and `?issueChance=1` are used where a flow needs them.

## Running

From the project root:

```sh
node tests/browser/run.js                          # every flow, Brave then Firefox
node tests/browser/run.js --flow=autosave          # one flow (both browsers)
node tests/browser/run.js --flow=issue,stats --browser=firefox
node tests/browser/run.js --list                   # flow names
node tests/browser/run.js --screenshots            # also save screenshots (prefix "baseline")
node tests/browser/run.js --flow=screenshots --browser=brave --screenshots=after
```

- **Exit code:** 0 when every flow passes.
- **Result marks:** each flow is printed as `PASS`, `FAIL`, or `PASS*`. `PASS*` means it passed but lists a "hand check": a part the headless browser cannot test, which a person has to check by hand.
- **Browser paths:** set `BRAVE_BIN` or `FIREFOX_BIN` if the browsers are not on `PATH` as `brave` / `firefox`.
- **Run time:** a full run takes about 5 minutes; `year-end` takes about 50 s per browser.
- **Popup frame:** `waitScreen` also measures the popup frame: at 1440×900 (both browsers' default) every popup must be exactly 880×620, and on a phone exactly the screen minus 12px a side (390×844: 366×820; also 360×800, 375×667 and 430×932), or the flow fails.
- **No scrolling:** at 1440×900 and at the phone sizes, `waitScreen` and `playUntil` also fail the flow when a choice popup (opening, draft, week-ready, upgrade, replace, issue, recap, start, newrun, the confirms, passive) scrolls: its body, or anything inside it. Only Stats, history, the Menu's panels and a report's Settlement / Breakdown views may scroll (in their own panel). So every popup met in every flow is checked, including all the drafts of the `year-end` year. At the end of each browser the run prints which popups were checked (`@390x844` marks the phone checks) and which card texts had to step down a size (`sm`) or clamp (`clamp`) to fit.

- **Touch:** both drivers have `touchDown`, `touchMove`, `touchUp`, `tap` and `doubleTap` (Brave: `Input.dispatchTouchEvent` with touch emulation on from `viewport(w, h, true)`; Firefox: a BiDi pointer source of type touch). `Game` has `tap`, `doubleTap`, `swipe` and `phoneSpeed`.

- **True mobile emulation:** both drivers have `mobileViewport(w, h)`. Brave: `Emulation.setDeviceMetricsOverride` with `mobile: true` (the page's viewport meta applies) and device pixel ratio 3, plus touch (the main pointer is then coarse). Firefox: the size and DPR 3 only; its mobile viewport prefs stall headless Firefox, so the viewport meta is not applied there.

- **Touch screens (coarse pointer):** `env.touchGame()` gives a game on a touch screen; the phone fit flows and `phone-touch-switch` use it. In Brave it is a normal page (touch emulation makes the main pointer coarse). Headless Firefox cannot switch its pointer at run time, so in Firefox the flow gets its own Firefox instance launched with the prefs `ui.primaryPointerCapabilities` and `ui.allPointerCapabilities` = 1 (coarse, no hover; `Browser.launch(extraPrefs)` in `bidi.js`), closed when the flow ends.

The unit tests stay where they were: `node tests/tests.js` (128/128) or `tests.html` (126/126; the release and phone-condition checks read files and run in Node only). The `unit-tests` flow also opens `tests.html` in each browser.

## Flows

| Flow | What it proves |
|---|---|
| `unit-tests` | `tests.html` passes in the browser. |
| `load` | No console errors on load. The board shows Capacity Engineering, Design, Permitting, Construction, Activation and Cleared this week, in order. The opening pick offers 3 perks. The local fonts load, and every SVG icon (the symbols the fonts lack: ◆ ★ ▶ ❚❚ ● ○ ◎ ✓ ✗) draws. |
| `new-run` | New Run (from the opening pick) with a typed seed. Pick a starting perk (select the card, then Take); the clock waits. Start January Week 1; the clock and the HUD advance. |
| `follow-up` | A mouse click on an active Job credits one click of work (0.04 workdays) to that Job only and counts one mouse Follow Up. A time bubble appears. Nothing else starts: same week, speed and phase, no popup. Also checks Space on a focused Job (keyboard), and that holding Enter or Space (12 auto-repeats) counts one Follow Up (Brave only: `holdKey` in `cdp.js`; headless Firefox gives the page no focus, so it is a hand check there). |
| `pause-speed` | Pause stops the clock (the button then says Play and the clock says PAUSED) and Play restarts it. Each speed button carries its speed as aria-label and tooltip, sets its speed, shows as pressed alone, and runs the clock at about that rate. |
| `week-report` | The week closes by itself and the report with the draft opens. Reroll replaces the offers and spends the token. Minimize, then Open week report, shows the same offers. Taking a card (select, then Take) doesn't start the week; Start begins Week 2. |
| `issue` | With `issueChance=1`, an issue offers Safe and Risky and freezes the board. Safe is chosen at one issue and Risky at a later one (select the card, then the primary confirms); each is recorded and shown in the IssueToast. The toast is coloured and labelled by outcome (`data-outcome`: safe / success / failed; badge "SAFE", "RISKY · SUCCESS ✓" or "RISKY · FAILED ✗"). |
| `month-close` | January closes inside the Week 4 report: the month banner ("JANUARY CLOSED · MET" or "· MISSED"), its token chip and the February draft. Then February Week 1 starts. |
| `queue` | Every stage has one queue divider (no "Queue empty" box). Queued tiles show the waiting Jobs in queue order, and no Job appears as two cards. There are no grips while running. Paused, every queued tile has a grip and keeps its height. Drags with the real mouse move a Job up, move a Job down, and change nothing when dropped outside the stage. Dropping over the active area (above the divider) shows a "plays next" indicator under the divider, makes the Job queue position 1, and starts nothing early. Drops that would change nothing show no indicator; mid-drag the lifted tile, the drop line and the dimmed original show. Up and Home on a focused grip reorder, the new position is announced, and focus stays on the grip. In a short window the deck counts and lists the hidden Jobs in order, offers Pause to reorder while running, and its rows have grips that drag. A partly active Job is one tile with one segment per housing (waiting ones dimmed), the status "n housing(s) waiting · queue #k" and a grip while paused. |
| `board-ui` | A tile's tooltip waits about 600 ms of rest, hides on a press, and comes back only after the pointer leaves and returns. Perk cards and the goal bar have tooltips, the goal bar's holding the raw plan. Menu opens the Menu popup (and pauses the running week) with Year results, Run and backup, and Stage settings as tabs; Close shuts it and the week runs again; Escape shuts it and focus returns to Menu. The dock icons are centred and the four speed icons are the same size. Triple clicks select no text on the board, HUD and dock. Troughs end just above the perk hand and dock. Keyboard focus shows a 2px ring. At most one bottleneck stage. At 800px the page fits and the six columns scroll sideways (no stage tabs); at 390px the phone layout fits the screen with no page scroll, six stage tabs and one column. |
| `sheet` | The drafted sheet. The sheet SVG has a two-line border (8 strokes) and 4 registration marks; 12 construction lines (4 across, 2 margins, 6 stations) and 6 centre lines. The clock, score, dock, title block and troughs are four-stroke frames; troughs are square while tiles stay rounded; open slots and empty perk slots are dashed. The title block shows the real month · week, speed and build, and sits between the perk hand and the dock. Every general note has its numbered balloon on the board; a bottleneck has its note, its badge balloon and a slot dimension matching its real slot count (none of them without one). No jitter: 10 s at 5× (24 s weeks), sampled every ~200 ms: no stroke changes or moves, and a reload draws the very same strokes. |
| `popups` | Every popup in one frame, select-then-confirm, Escape, the month banner. Opening pick: nothing selected and the primary disabled; arrow keys select (the selected card lifts with a Selected tab, the others dim to about 50% and desaturate) and the primary names the card; Enter on the selected card takes it. Issue: Escape does nothing; selecting Risky dims Safe and the primary reads "Choose Risky · roll"; the Risky card shows its real odds; a double click on Safe takes it at once. The result toast is one line and ends above the station badges and the route line, with the full text in its tooltip. Draft: the tab row reads Report (active), Equipped, Settlement; Escape minimizes; a reopened report has nothing selected; Upgrade opens and Escape goes back without spending; with six perks the primary says "· replace a perk", Replace shows the six equipped perks, Escape goes back, and the primary names the perk to replace. Week ready: the briefing shows the perk just taken as the ADDED card, the raw per week (checked against the month's goal and weeks left), the bottleneck, open slots and next-week-only perks, the equipped perks as hand cards and the hint by Minimize, without scrolling; Escape minimizes. After Skip draft at Week 4 it shows the "No perk taken" card, and its Settlement tab holds the closed month's banner. Week 4: the month banner tops the body, gold and MET or warn and MISSED to match the real result, with its token chip; a fixture flips the result and the banner follows. Stats, Menu, history, New Run and its confirmation: Escape is Close, Back or Cancel. Every frame measured is the same 880×620 in the same place, including before and after a selection. Score count-up: while the first report is open the score panel keeps the old total; after Minimize goal credit passes through rising values to the real total, and reopening and closing the report does not count again; the raw and bonus chips pulse, and the report's raw passings count up from 0; with reduced motion (matchMedia replaced in the page) each later settlement shows its final value at once. With the longest real perk texts offered and six long-text perks equipped (fixtures): the draft fits; the Equipped tab shows the six perks in place of the cards with Back to report on the left while the primary still takes the selection, the active tab does nothing, and Escape returns with the selection kept; Settlement shows the settlement; Upgrade shows six small cards and, once one is selected, it one tier up as a full card; Replace shows the Taking card, stamps only the selected perk REPLACED and dims the others, with no intro sentence; its small cards are at least 180px tall with the drawing strip and the full effect, nothing cut off, and take the rarity rings (A violet with its glow, C grey, B blue). Every rarity corner letter is at least 4.5:1 on its card ground (tokens and the cards shown). The selected card's Selected tab shows in full below the card, nothing clipping or covering it (hit-tested across the tab), and no card's own content lies outside the card (opening, issue, draft and Upgrade with the longest texts). |
| `crew` | With Crew Check-In equipped, a Construction tile shows its rate. Resting the pointer on the tile autoclicks without showing the tooltip, and moving off stops it. |
| `year-end` | A full year of 2 s weeks at 5×. December closes the year in the year-end recap popup, with no final draft; it fits without scrolling, and Breakdown shows the twelve months, then Back returns. View year stats opens and closes back to the recap. A missed year offers New Run and no Start Year 2; then (raising the year's raw passings past the goal if this play missed) Start Year 2 (its box says perks reset and an opening draft follows) opens the Year 2 opening draft with no perks equipped, 3 offers, the tokens kept and no `opening-newrun` button; after the pick Year 2 is at week 1 with the grown goal, the bank carried over and shown in the Bonus counter, and the history keeps Year 1 as finished. Since Build 13 the won year's result has a Tech tree tool (`recap-tree`), and the first Start Year 2 opens the tree at the Q4 close ("Year-end close · Q4 · Year 1", buying open, "Back to year result"), which goes back to the result; the second Start Year 2 opens the opening draft. |
| `autosave` | Pause, reload, then Continue gives exactly the same state. Reload during a running week: Continue brings it back paused, in the same week, with no time lost or added. |
| `stats` | Stats so far pauses the week. Every tab selects its panel. Close resumes. |
| `two-tab` | A second tab shows "open in another tab" and does not load or write the run. Continue there stops the first tab. Take control here moves control back. |
| `backup` | Export backup (Menu → Run and backup) downloads a save with history. A fresh browser context imports it (with the confirm step), and the run matches the exported one exactly. |
| `screenshots` | Opt-in (`--screenshots`). Saves PNGs to `screenshots/` (git-ignored) at 1440×900 and 390×844: the board mid-week, the week report with draft, the stats screen and an issue popup. At desktop size it also saves: `board-queue` (a long Design queue while running: queued tiles and the deck); `board-paused` (the same, paused: the grips); `toast-success` and `toast-fail` (the IssueToast after a Risky roll that succeeded and one that failed). The board shots are taken while the week runs. With `--flow=...`, `--screenshots` saves only from the flows named. |
| `phone-board` | At 390×844 with touch (Brave: CDP touch emulation; Firefox: BiDi touch pointer actions). The phone layout: six stage tabs, one column (Capacity Engineering first), the one speed button and Perks in the dock, the four speed buttons hidden, a one-line title block ending in Build, no page scroll. A tab tap opens its stage. A swipe left opens the next stage and right the previous; a mostly vertical or short move does not switch, and the first stage stays put. The speed button cycles 1.5×, 3×, 5×, 1× and shows its speed. Perks opens the perk hand; a tapped card shows its details (name, Trigger, Lasts) and is pressed; the week keeps running with the hand open; Close shuts it. A long press on a tile shows its details (the tooltip) with no Follow Up; they stay after the finger lifts and go at the next touch; a plain tap is one Follow Up. Paused: holding a queued tile lifts it, and dragging it above the first queued tile moves it to the front of the queue; dragging near the column's top edge scrolls the column; while running a hold lifts nothing. Brave only: a vertical finger pan scrolls the column natively (a hand check in Firefox, which does not scroll from synthetic touch). |
| `phone-fit-board` | True mobile emulation on a touch screen (Brave: the page's viewport meta, device pixel ratio 3, touch; Firefox: the size, DPR 3 and a coarse main pointer, see `bidi.js` and `touchGame`) at 360×800, 375×667, 390×844 and 430×932 (the width rule), and 612×1300 and 744×1133 (upright touch screens wider than 600px: the touch-portrait rule). In every state the phone layout shows, by the expected rule, innerWidth and clientWidth equal the screen width, the page is no wider, and nothing reaches past the screen's sides (`IdlePM.viewport.measure`): at load, the board on each stage tab, the notes open, the perk hand and a card's details, long-press details at the right edge, Follow Up bubbles at the right edge, a held queued tile dragged to the right, the Menu, and Stats with each tab. |
| `phone-fit-popups` | The same checks at the same six sizes in every game popup: the issue (and Risky selected), the issue result, the draft with each card selected, the report's Equipped and Settlement tabs, Upgrade and Replace with each perk selected (six perks, fixture), and the week-ready briefing. Each popup also fits its frame without scrolling (the frame is the screen minus 12px a side). |
| `phone-details` | At the same six sizes, the longest perk texts (opening, draft, Replace; Upgrade with the effect now and after) and the longest issue options in the game (every template and fallback, through the engine's `buildIssue`) are swapped into a real card of the open popup and the card tapped: the details box shows that text, and every line of it is inside the box and above the action bar with no scrolling (`data-detail-fit` is not `scroll`). |
| `phone-touch-switch` | The two phone rules. A touch screen held sideways (760×360, 844×390) and a mouse at 612×900, 760×900, 1024×768 and 1440×900 keep today's board: no phone layout (rule none), six columns, no stage tabs, nothing escaping the screen, and the pointer is not coarse with a mouse. Turning a touch screen (390×844 by the width rule, 612×1300 by the touch-portrait rule) to landscape and back: the starting-perk popup stays open with the same card selected; the open stage (tab 4) is the same after turning back; the perk hand shows on the board sideways and the sheet is open again after turning back; the Menu popup stays open; and the phone fit checks pass after turning. Firefox turns by resizing (no orientation event). Positions and sizes at the mouse and landscape sizes were compared with `main` by hand when this flow was added (identical in Brave). |
| `phone-title-fit` | The phone top row at portrait touch widths 320, 360, 390, 412 and 612 px, with a 999,999 bonus bank and a 12,345 raw month: in every clock status (not started, running at 1.5×, PAUSED, Friday close, paused at the close) the clock block's three lines (month; week; day and status) fit inside the block and end left of Stats; the block is at most 54px tall; the Bonus counter is in the score panel's number row, inside the panel, with the raw total, the month's bonus and the counter side by side; the title block's cells keep their key and value inside, and the main button's label fits. On the narrowest screens the wordings shorten ("Sep", "Not started", "09:00 PAUSED", "Start Sep Week 1"); the note lists what each width shows. |
| `phone-popups` | At 390×844 with touch. Every popup met fits the phone frame (366×820) without scrolling. Opening pick: a double tap selects the card and takes nothing; a tap selects, the Selected tab shows in full, and the details box shows the card's full text; the primary takes it. Issue: a double tap on Risky only selects it, the details box shows its outcomes, then Safe is taken with tap + confirm. Draft: the short phone labels (Skip, Reroll · 1, Upgrade · n) and three cards in one row; with six perks (fixture) the Equipped tab, Upgrade (the details box shows the perk now and after) and Replace fit; a double tap on a draft card does not take it; the briefing's Start begins the next week. |
| `tree` | Build 13's tech tree at 1440×900, from a Year 1 backup at the Q1 close with a bonus bank of 20,000 (made by Node autoplay, seed 3, imported through Menu → Run and backup). The tree opens on its own at the close ("Quarter close · Q1 · Year 1"), five tabs at 0 / 22, the CE map with its 22 unlocks in line order (start, line 1, line 2 with branch A then B, line 3), none of the design-only words (tap, amplifier, splitter, terminator, fiber node, span, plant map), and it fits 880×620 without scrolling. The start node is selected first and buying it spends 1,000 from the bank; an upgrade is bought level by level; Tab moves to the next unlock in line order; Enter on a triangle selects it (focus stays), makes exactly the upgrades it raises glow, shows CAPS +3 beside it and lists old → new caps, and buying it raises Desk Follow-Ups' cap to 7. An ability triangle says "Ability: coming in the next update."; a deferred end says "Coming in the next update" and can't be bought. ArrowRight moves to the Design tab. Abilities opens its note. Back to board shows week 13 ready with the Tech tree button lit; a reload at the same close keeps the tree closed; the button reopens it with buying open. In week 13 the tree is view-only ("Opens at Q2 close (week 24)", "View only · Year 1"), its details still work, the week stops while it is open and Escape lets it run on. The Bonus counter opens the tree too. |
| `phone-tree` | The same backup at 390×844 with touch: the tree opens at the Q1 close ("Q1 close · Year 1", counts 0/22, 22 unlocks); the details sit below the map, the map inside the frame; the footer has Board and Abilities in a row over the full-width primary, and the header has no Abilities count; buying works and a tap switches milestones; no design-only words; the Bonus counter in the score panel opens the tree. |
| `tree-maps` | Every milestone's map (its route: trunk, staircase, fan, street, U-turn) at 1440×900 and at 390×844 with touch, from the same backup with a large bank and a few unlocks bought on every tab. The page's real text and shape boxes (`getBBox`) go through `checkDrawing` in `src/tree.js`: only straight and 45° lines, no line crossing or touching another except at a splitter leg, no line through a shape (splitters included), no label touching a label, a shape or a line (on desktop two labels keep at least 4px apart as rendered: the drawing's `gap`), everything inside the map. Checked with nothing selected and again with each of the milestone's triangles selected (its CAPS +3 label too, and the glow on exactly the upgrades it raises). A 3-way and a 2-way splitter, drawn only (aria-hidden, not focusable). On desktop the map fills its area and names show at 11px or more, levels and line names at 9px or more (font size times the map's scale). Something is owned on every tab. With `--screenshots=PREFIX` it saves `PREFIX-desktop-tree-<stage>.png` and `PREFIX-phone-tree-<stage>.png` (line 1's first triangle selected; phone at 390 × 1200), plus `PREFIX-desktop-tree-activation-light-meter.png` and `PREFIX-desktop-tree-permit-liaison.png`. |
| `quarter-budget` | A backup at the March recap (the Q1 close): the month banner shows "Quarterly budget +X", X = 3% of the quarter's raw passings, with its tooltip. With `--screenshots=PREFIX` it saves `PREFIX-recap-quarterly-budget.png`. |
| `tree-shots` | Opt-in (`--flow=tree-shots --screenshots=13.0 --browser=brave`). From the same backup: `desktop-tree-ce` (CE tab, Second Analyst selected with its glow), `board-tree-button` (the board at the close, the Tech tree button lit), `desktop-tree-view-only` (in week 13), `phone-tree-ce` and `phone-tree-permit`. |
| `phone-shots` | Opt-in (`--flow=phone-shots --screenshots=p3 --browser=brave`). At 390×844 with touch, from real play: `board-ce`, `board-design`, `board-permit`, `board-construction`, `board-activation`, `board-cleared` (mid-month, paused), `perk-hand` (a card selected), `notes-open`, `stats`, `menu`, `draft` (a card selected), `report-equipped`, `report-settlement`, `upgrade`, `replace`, `week-ready`, `issue` (Risky selected); `desktop-check`, the board at 1440×900; and `selected-desktop` / `selected-phone`, a draft with a card selected at 1440×900 and 390×844. Upgrade and Replace use fixtures (3 tokens, six perks). |
| `popup-shots` | Opt-in (`--flow=popup-shots --screenshots=p2`). From real play, every popup at 1440×900 in both browsers and at 390×844 (mobile emulation) in Brave: `starting-perk`, `issue` (Risky selected), `issue-toast`, `report-draft` (a card selected), `draft-equipped`, `draft-settlement`, `upgrade` (a perk selected), `replace` (a perk selected), `month-close-met` / `month-close-missed` (the real result, then the other with `-fixture`), `week-ready` (the briefing), `week-ready-equipped`, `week-ready-settlement`, `stats`, `menu`, `history`, `newrun`, `start`, `year-closed`, `year-closed-breakdown`; and desktop only, `board-countup` (the first week's report minimized, mid count-up). The Upgrade / Replace shots use fixtures (3 tokens, six perks). |

**Removed hooks:** `queue-up`, `queue-down` and `queue-top` (the Up / Down / Move to top buttons) were replaced by `queue-grip`. Phase 2 and its follow-up removed none.

**Fixtures and hand checks** (shown in the output):
- `week-report` gives itself one token through `window.idlePMState`, because tokens are only earned at month close.
- `crew` equips Crew Check-In through `window.idlePMState`, so it doesn't have to win the card in a draft.
- `popups` grants 3 tokens, offers the three longest real perk texts and fills the six perk slots with long-text perks through `window.idlePMState` (to open Upgrade and Replace and to prove they fit), flips January's met flag to show the other banner, and replaces `window.matchMedia` to stand in for reduced motion.
- `backup` hands the file straight to the hidden file input, so the native file picker is a hand check.
- In headless Firefox the page never gets document focus, so these are a hand check there:
  - the keyboard Follow Up, and typing the seed if typing fails
  - Escape on the Menu popup (and focus back on Menu), focus rings and tooltips on keyboard focus
  - arrow keys, Enter and Escape in popups (`popups` sends them as script keydown events there)
  - Crew Check-In autoclicks, which need window focus

  Crew Check-In's replacement pickup (carrying on to the next Job under a still pointer) is not automated in either browser.

## Test hooks: the restyle must keep these

The tests find elements **only** through `data-test` attributes. They never use classes, ids, colors, text positions or layout. They read game state through the dev-console handle `window.idlePMState`.

The hooks are plain attributes: nothing styles them, and the game's code never reads them. A restyle may change any markup, as long as every hook below stays on the element that does the same job. If the restyle merges elements, put the hook on the new element. For example, when the whole Job tile becomes the Follow Up button, move `job-follow` onto the tile. When adding a new screen or control, add a hook for it.

### Page (index.html)

| Hook | Element |
|---|---|
| `hud` | The HUD bar. |
| `board` | The board that holds the stage columns. |
| `perks` | The perk bar. |
| `dialog` | The one popup element. It carries `data-test-screen` (below). |
| `issue-result` | The IssueToast that shows an issue's outcome. It carries `data-outcome` (safe, success or failed). |
| `issue-result-badge` | The toast's badge: "SAFE", "RISKY · SUCCESS" + ✓ icon, or "RISKY · FAILED" + ✗ icon. |
| `issue-result-text` | The toast's one-line short result (Job id and outcome label); the full text is its tooltip (`data-tip`, hover and focus) and a visually hidden sentence. |
| `queue-status` | A visually hidden polite live region announcing a Job's new queue position after a keyboard or drag move. |
| `dock` | The dock at the bottom right (Pause, speeds, main action). |
| `sheet` | The drafted sheet: one aria-hidden SVG behind the page (border, registration marks, construction and centre lines, dimensions). |
| `title-block` | The title block between the perk hand and the dock (aria-hidden; it repeats the HUD and dock). |
| `save-notice` | The autosave/storage/import notice. |
| `fx-layer` | The layer that holds Follow Up time bubbles (one child per bubble). |
| `import-file` | The hidden `<input type=file>` behind Import backup. |
| `viewport-readout` | Only with `?debug=viewport`: the viewport readout (src/viewport.js), top left, aria-hidden. |

### HUD and board (src/ui.js)

| Hook | Element |
|---|---|
| `hud-week` | Month and week text (e.g. "February - Week 1 of 4"). |
| `hud-clock` | The week clock text; it contains PAUSED or ISSUE when stopped. |
| `pause` | The pause button: a text button reading "Pause" while running and "Play" while paused. |
| `speed-1x`, `speed-1.5x`, `speed-3x`, `speed-5x` | Speed buttons (triangle icons), with `aria-pressed` on the active one, and their speed as aria-label and tooltip (`data-tip-title`). |
| `main-action` | The main phase button (Start … Week N / Week running / Open week report). |
| `stats-button` | Stats ("Stats so far" screen). |
| `menu-button` | Menu (opens the Menu popup; `aria-haspopup="dialog"`). |
| `tree-button` | Tech tree (Build 13; desktop only, hidden on a phone): opens the tech tree, view-only between quarter closes. It carries class `tt-open` (lit) while the tree can be bought from. |
| `station-badge` | A column's station badge (CAP, DES, PER, CON, ACT, the Cleared target), on the route line. |
| `score-raw`, `score-bonus` | The score panel's raw passings total (gold) and this month's bonus passings chip. A settlement's count-up waits while the week report is open and plays when it closes (Minimize or Start), once per settlement; while the raw total counts up it carries `data-counting`; the raw total pulses as it starts, the bonus chip when its value changed. With reduced motion, on load or after a month rollover the values show at once. |
| `goal-bar` | The score panel's bar toward the month's base goal (focusable; tooltip with the raw plan). |
| `score-year`, `year-goal` | The score panel's head ("Year N · Month") and the year's goal. |
| `bonus-counter`, `bonus-bank` | The Bonus counter at the top right (focusable; tooltip) and its number: the bonus passings bank. Since Build 13 a click, Enter or Space on it opens the tech tree (on a phone it is the only way in). |
| `stage-ce`, `stage-design`, `stage-permit`, `stage-construction`, `stage-activation`, `stage-cleared` | The six columns, in board order. |
| `job` | A Job on the board: an active Job tile's wrapper, or a block in Cleared this week. Its `data-job` attribute holds the Job id (e.g. `Job-25001`). A Job with some housings active and others waiting is this one tile (with `data-queue-item` and a grip while the queue can be reordered). Jobs with nothing active are `queue-job` instead; a Job is never both. |
| `job-follow` | The JobTile: the whole tile is the Follow Up `<button>`. When Follow Up is unavailable it has `aria-disabled="true"` (not `disabled`), so it stays focusable and keeps its tooltip. |
| `queue-deck` | A stage's QUEUE +N deck, holding only the queued Jobs that don't fit as tiles (N = that hidden count). It is a button (`data-queue-toggle`, `aria-expanded`) that lists them, and is absent when every queued Job fits. |
| `queue-divider` | The line labelled QUEUE between a stage's active area (active tiles, open slots) and its queued tiles. It is always present, and nothing sits under it when the queue is empty. A dragged Job dropped above it plays next (front of the queue). |
| `queue-job` | A Job with no housing active (`data-job` = the Job id): a queued tile under the active tiles, or a row in the expanded deck list, both in queue order. While the queue can be reordered it carries `data-queue-item` and a grip. |
| `queue-grip` | The drag grip: a button (3×3 dots, `data-grip` = the Job id, aria-label "Reorder Job-…, queue position k of n"). It sits on each queued tile and deck row, and on a partly active Job's tile, only while the queue can be reordered. Drag it with a mouse, pen or touch (pointer events) to move the Job within its stage's queue, or focus it and press Up, Down or Home. |
| `queue-pause` | "Pause to reorder" in the expanded deck list while the week runs. |
| `general-notes` | The General notes panel in the HUD (hidden when there is nothing to say). |
| `note` | One live note in it (`data-note` = issue, neck, report, goal or tokens), in order, starting with its numbered balloon. |
| `note-balloon` | A note's numbered balloon beside what it refers to (`data-note` as above): on the open issue's tile, the bottleneck's badge, the dock, the score panel or the tokens. Hidden when its note is absent. |
| `construction-lines` | The group of construction lines in the sheet SVG (desktop board only). |
| `dimension` | A dimension in the sheet SVG (`data-dim` = `slots-<stage>`): the bottleneck's slot count under its trough. |
| `title-sheet`, `title-scale`, `title-build` | The title block's Sheet (month · week), Scale (speed) and Build values. |
| `tooltip` | The one shared tooltip (`#perk-tip`, `role=tooltip`): perk, tile and button details on hover or focus, and a tile's details after a long press on a touch screen. |

### Phone layout (src/ui.js; shown at 600px wide and below)

These exist at every width and are hidden above 600px.

| Hook | Element |
|---|---|
| `stage-tabs` | The stage tabs (`role=tablist`) on the route line. |
| `stage-tab` | One stage tab (`role=tab`, `data-stage`, `aria-selected`, `aria-controls` = the column's id `col-<stage>`): the station badge (filled when open, gold ring for the bottleneck) and the slots in use under it (Cleared: the Jobs cleared this week). Arrow keys, Home and End move between tabs. |
| `slot-dim` | The drafted dimension along a column's active slots, labelled with its real slot count ("3 SLOTS"). |
| `notes-toggle` | The button over the one-line General notes that shows them all (`aria-expanded`). |
| `phone-speed` | The one speed button in the dock: each tap moves to the next speed (1× → 1.5× → 3× → 5× → 1×). |
| `perks-button` | Perks in the dock, with the equipped count; opens the perk hand (`aria-expanded`). |
| `perk-sheet` | The perk hand as a bottom sheet (inside `perks`; the week keeps running). |
| `perk-card` | A card in the perk hand (a permanent slot or a one-shot; `data-perk-key`, `aria-pressed` when its details show). |
| `perk-detail` | The details box under the hand's cards. |
| `perks-close` | Close (Escape too); focus goes back to Perks. |
| `detail-more` | The details box's "More ↓" hint: shows only when the box has to scroll inside itself (`data-detail-fit="scroll"` on `choice-detail`; `full` or `sm` otherwise). |
| `choice-detail` | In a choice popup, the box under the cards with the selected card's full text (a perk's effect, Trigger and Lasts; Upgrade's now and after; an issue option's outcomes), with a drafted arrow from the card. |

### Popups (src/ui.js)

`data-test-screen` on `dialog` names the open popup:
- **Game popups:** `opening`, `draft`, `week-ready`, `upgrade`, `replace`, `issue`, `recap` (year end), `tree` (the tech tree) and `tree-abilities` (its Abilities note).
- **Start, run and confirm screens:** `start`, `newrun`, `confirm-new`, `confirm-import`, `confirm-clear`, `passive`.
- **Info screens:** `stats`, `history`, `menu`.

The attribute is removed when no popup is open.

`data-test-primary` marks each popup's one primary action (always in the action bar, on the right): `opening-take`, `draft-take`, `replace-confirm`, `upgrade-confirm`, `issue-confirm`, `report-start`, `recap-continue`, `recap-year-stats`, `recap-next-year`, `start-continue`, `start-newrun` (unreadable save), `newrun-submit`, `confirm-replace`, `confirm-clear`, `take-control`, `dialog-close` (stats, history), `menu-close`, `tree-buy` and `abilities-back`.

**Frame parts** (every popup): `popup-header` (label line, title `#dlg-title`, optional counter), `popup-counter` (the counter, e.g. Tokens 2 / 3), `popup-body` (scrolls inside the frame), `action-bar` (secondary actions left, tools after a divider, the primary right). The button Escape triggers carries `data-esc` (none in the issue popup).

**Choice cards** (opening, draft, upgrade, replace, issue): `choices` is the card row or grid (`role=radiogroup`); each card is a `role=radio` button with `aria-checked` and `data-action` (what the primary will say). A click, a tap, Enter or Space selects; arrows, Home and End move the selection; Enter on the selected card or a double click (mouse only: a double tap only selects) confirms. `selected-tab` is the "Selected" tab on each card (shown only on the selected one; Replace shows `replaced-stamp` instead). Perk cards carry `data-perk` and `data-rarity` for the shared perk tooltip (full effect and Trigger); a card whose effect had to fit has `data-fit` (`sm` or `clamp`) on its effect. Issue cards get a tooltip (`data-tip`) only when their outcome text was clamped.

| Hook | Element |
|---|---|
| `opening-pick`, `opening-take`, `opening-newrun` | Opening perk cards (select), Take (primary, disabled until a card is selected) and "Start with a different seed" (Year 1 only; from Year 2 the opening draft has no secondary action). |
| `draft-pick`, `draft-take` | Draft cards (select), in offer order, and Take (primary; "Take X · replace a perk" when the slots are full). |
| `draft-reroll`, `draft-upgrade`, `draft-skip` | Draft tools. |
| `upgrade-select`, `upgrade-preview`, `upgrade-confirm` | Upgrade view: the perks as small cards in a grid (select), the selected perk one tier up as a full card (one per option, only the selected one shown), and Upgrade (primary, always present, disabled until a card is selected). |
| `replace-pick`, `replaced-stamp`, `taking-card`, `replace-confirm` | Replace view: one small card per equipped perk (select), the REPLACED stamp on each (shown on the selected one), the incoming perk as the full "Taking" card, and Replace (primary). |
| `dialog-back`, `dialog-close` | Back (draft sub-views, New Run) and Close/Back (stats, history). Both trigger on Escape. |
| `report-minimize`, `report-start` | Week report: Minimize (to reorder queues; Escape), and Start next week. |
| `report-strip`, `report-raw`, `report-bonus` | The report's one-line strip of the week's numbers (also the year result's annual numbers), its raw passings value and the week's bonus passings (`data-count` = the final value; it counts up from 0 when the report first opens). |
| `report-tabs`, `report-tab-report`, `report-equipped`, `report-settlement`, `report-back` | The report's tab row (`role="tablist"`) at the top of the body (draft, week ready, month close and year result), its Report, Equipped n/6 and Settlement tabs (`aria-selected`), and **Back to report** on the action bar's left while another tab shows (Escape too; the primary keeps its action). |
| `briefing`, `briefing-added`, `briefing-added-label`, `briefing-goal`, `briefing-pick`, `briefing-neck`, `briefing-slots`, `briefing-next`, `briefing-hand`, `ready-hint` | Week ready's briefing: the perk this week's draft added (a full card, or the dashed "No perk taken" card after Skip) and its tag, the goal credit needed per remaining week with the month-to-date bar, what the pick replaced or upgraded (when it did), the bottleneck, open slots per stage, next-week-only perks, the equipped perks as hand cards, and the hint beside Minimize. |
| `equipped-view`, `equipped-card`, `settlement-view` | The Equipped tab (the six slots as small cards, `equipped-card` each, and the one-shots) and the Settlement tab (cleared Jobs, bonuses, raw plan, pushed Jobs; scrolls in its own panel). |
| `month-banner`, `month-result`, `token-line` | The month-close banner at the top of the Week 4 report (also in the year-end popup for December; `data-met` = true/false), its badge ("JANUARY CLOSED · MET" + ✓ or "· MISSED" + ✗) and its token chip ("+1 token", "No token", "Token bank full · no token"; the full sentence in its tooltip and a visually hidden span). |
| `month-payout` | In the month banner: the month-end payout ("+1,184 bonus" or "No payout"), focusable, its tooltip the full sentence. |
| `quarter-budget` | In the month banner at a quarter close (March, June, September, December): "Quarterly budget +X" in the recap, "Budget +X" in the Week 4 report and draft (3% of the quarter's raw passings), focusable, its tooltip the full sentence. |
| `year-result` | The annual banner in the year-end popup ("ANNUAL GOAL MET" / "MISSED"). |
| `next-year`, `next-year-goal`, `project-ended` | In the year-end popup: after a won year, the next year's box and its goal; after a missed year, the line saying the Project ends. |
| `recap-breakdown`, `breakdown-view` | The month or year result's Breakdown tab and its panel (every month, the last week, the unfinished Jobs; scrolls in its own panel). Its Report tab is `report-tab-report`; Back to report is `report-back`. |
| `issue-safe`, `issue-risky`, `issue-confirm`, `issue-result-dismiss` | Issue choice cards (select), the primary ("Choose Safe" / "Choose Risky · roll") and the IssueToast's OK (dismiss) button. |
| `recap-continue`, `recap-export`, `recap-newrun`, `recap-view-board`, `recap-year-stats`, `recap-next-year` | Recap actions (Continue appears only when month recaps are not folded into the report). After a won year the primary is `recap-next-year` (Start Year N+1) and Year stats is a tool; after a missed year the primary is `recap-year-stats`. |
| `start-continue`, `start-newrun`, `start-import`, `start-export`, `start-history`, `start-download-unreadable` | Start screen actions. |
| `owner-warning` | Start screen line: the run is open in another tab. |
| `seed-input`, `newrun-submit` | New Run seed field and Start new run. |
| `confirm-replace`, `confirm-cancel`, `confirm-export`, `confirm-clear` | Confirm screens (replace run, load backup, clear history). |
| `take-control` | "Take control here" on the passive (another tab) screen. |
| `stats-tab-overview`, `stats-tab-jobs`, `stats-tab-bottlenecks`, `stats-tab-clicking`, `stats-tab-issues`, `stats-tab-time` | Stats tabs (`role=tab`, `aria-selected`). |
| `stats-panel`, `stats-play-seed` | Stats tab panel (`aria-labelledby` = the selected tab's id) and Play this seed. |
| `history-tab-games`, `history-tab-records`, `history-panel` | History screen tabs and panel. |
| `history-filter-all`, `history-filter-finished`, `history-filter-abandoned`, `history-filter-in-progress` | History filters. |
| `history-game`, `history-game-stats`, `history-game-play`, `history-clear` | A game row, its Stats and Play this seed buttons, and Clear history. |
| `run-export`, `run-import`, `run-newrun`, `run-history` | Run and backup tab buttons. |
| `tree-map`, `tree-node`, `tree-selected`, `tree-glow`, `tree-caps`, `tree-splitter` | The tech tree's map (an SVG; `data-route` = trunk, staircase, fan, street or u-turn; `--tt-k` its text scale; inside it each shape is a `g.tt-shape` with `data-shape` = the unlock id, each label a `g.tt-lab` with `data-lab`, each line a path with `data-seg` = the unlock it leads to, `feed`, `stub` or a splitter leg (`split3-L`, `split3-M`, `split3-R`, `split2-L`, `split2-R`); `tree-splitter` = a splitter group, `data-ways` 3 or 2, `data-look`, aria-hidden), each unlock on it (`role=button`, focusable in line order, `data-tree-node` = its id, `data-kind` = start / upgrade / tri / end, `data-look` = owned / buyable / locked (deferred ends look locked), `aria-current` on the selected one, aria-label with its name, line, level and state; a click, tap, Enter or Space selects it), the white ring on the selected one (a rounded rectangle on the start node), `tree-glow` = the glow behind each upgrade a selected triangle raises (`data-glow` = its id) and `tree-caps` = the "CAPS +3" label beside the triangle. |
| `tree-tab-ce`, `tree-tab-design`, `tree-tab-permit`, `tree-tab-construction`, `tree-tab-activation`, `tree-count` | The milestone tabs (`role=tab`, `aria-selected`; arrow keys, Home and End move between them) and each tab's unlock count ("4 / 22"; "4/22" on a phone). |
| `tree-bank`, `tree-abilities-count` | The header's Bonus bank (gold) and Abilities 0 / 3 (desktop only). |
| `tree-details`, `tree-detail-name`, `tree-detail-effect`, `tree-detail-deferred`, `tree-detail-caps` | The details panel (right on desktop, below the map on a phone): the selected unlock's name, effect, the deferred note ("Ability: coming in the next update." or "Coming in the next update."), and for a triangle the upgrades it raises with old → new caps. Then Level, Needs (green ✓ when met), Cost and Bank after (or Short by). |
| `tree-back`, `tree-abilities`, `tree-buy` | The footer: Back to board ("Board" on a phone; "Back to year result" / "Year result" when opened from the year result; Escape), Abilities · 0 / 3, and the primary: "Buy <name> · <cost>", or disabled with "Opens at Q<n> close (week <w>)", "Coming in the next update", "Locked: …" or "Not enough bonus: …". |
| `abilities-note`, `abilities-back` | The Abilities note ("Coming in the next update") and its Back to the tree (primary; Escape). |
| `recap-tree` | In a won year's result: Tech tree (a tool), the tree at the Q4 close. |
| `menu`, `menu-close` | The Menu popup's contents (`data-test-screen="menu"`; present only while it is open) and its Close (primary; Escape). |
| `year-results-toggle`, `run-panel-toggle`, `settings-panel-toggle` | The Menu's tabs (`role=tab`, `aria-selected`): Year results, Run and backup, Stage settings and seeds. |
| `year-results`, `run-panel`, `settings-panel` | The Menu's tab panel, carrying the hook of the tab shown (one at a time). |

## Files

| File | Purpose |
|---|---|
| `run.js` | Command line, flow runner, results. |
| `flows.js` | The flows and the `Game` helper (hooks only). |
| `cdp.js` | Brave driver (Chrome DevTools Protocol). |
| `bidi.js` | Firefox driver (WebDriver BiDi). |
| `util.js` | Shared helpers. |
