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
- **Run time:** a full run takes about 3.5 minutes; `year-end` takes about 45 s per browser.

The unit tests stay where they were: `node tests/tests.js` or `tests.html` (122/122). The `unit-tests` flow also opens `tests.html` in each browser.

## Flows

| Flow | What it proves |
|---|---|
| `unit-tests` | `tests.html` passes in the browser. |
| `load` | No console errors on load. The board shows Capacity Engineering, Design, Permitting, Construction, Activation and Cleared this week, in order. The opening pick offers 3 perks. The local fonts load, and every SVG icon (the symbols the fonts lack: ◆ ★ ▶ ❚❚ ● ○ ◎ ✓ ✗) draws. |
| `new-run` | New Run (from the opening pick) with a typed seed. Pick a starting perk; the clock waits. Start January Week 1; the clock and the HUD advance. |
| `follow-up` | A mouse click on an active Job credits one click of work (0.04 workdays) to that Job only and counts one mouse Follow Up. A time bubble appears. Nothing else starts: same week, speed and phase, no popup. Also checks Space on a focused Job (keyboard). |
| `pause-speed` | Pause stops the clock (the button then says Play and the clock says PAUSED) and Play restarts it. Each speed button carries its speed as aria-label and tooltip, sets its speed, shows as pressed alone, and runs the clock at about that rate. |
| `week-report` | The week closes by itself and the report with the draft opens. Reroll replaces the offers and spends the token. Minimize, then Open week report, shows the same offers. Taking a card doesn't start the week; Start begins Week 2. |
| `issue` | With `issueChance=1`, an issue offers Safe and Risky and freezes the board. Safe is chosen at one issue and Risky at a later one; each is recorded and shown in the IssueToast. The toast is coloured and labelled by outcome (`data-outcome`: safe / success / failed; badge "SAFE", "RISKY · SUCCESS ✓" or "RISKY · FAILED ✗"). |
| `month-close` | January closes inside the Week 4 report: the month result, the token line and the February draft. Then February Week 1 starts. |
| `queue` | Every stage has one queue divider (no "Queue empty" box). Queued tiles show the waiting Jobs in queue order, and no Job appears as two cards. There are no grips while running. Paused, every queued tile has a grip and keeps its height. Drags with the real mouse move a Job up, move a Job down, and change nothing when dropped outside the stage. Dropping over the active area (above the divider) shows a "plays next" indicator under the divider, makes the Job queue position 1, and starts nothing early. Drops that would change nothing show no indicator; mid-drag the lifted tile, the drop line and the dimmed original show. Up and Home on a focused grip reorder, the new position is announced, and focus stays on the grip. In a short window the deck counts and lists the hidden Jobs in order, offers Pause to reorder while running, and its rows have grips that drag. A partly active Job is one tile with one segment per housing (waiting ones dimmed), the status "n housing(s) waiting · queue #k" and a grip while paused. |
| `board-ui` | A tile's tooltip waits about 600 ms of rest, hides on a press, and comes back only after the pointer leaves and returns. Perk cards and the goal bar have tooltips, the goal bar's holding the raw plan. Menu opens the drawer with year results, the run panel and stage settings, and Close (and Escape) shuts it. The dock icons are centred and the four speed icons are the same size. Triple clicks select no text on the board, HUD and dock. Troughs end just above the perk hand and dock. Keyboard focus shows a 2px ring. At most one bottleneck stage. At 390px the page fits and the board scrolls sideways. |
| `sheet` | The drafted sheet. The sheet SVG has a two-line border (8 strokes) and 4 registration marks; 12 construction lines (4 across, 2 margins, 6 stations) and 6 centre lines. The clock, score, dock, title block and troughs are four-stroke frames; troughs are square while tiles stay rounded; open slots and empty perk slots are dashed. The title block shows the real month · week, speed and build, and sits between the perk hand and the dock. Every general note has its numbered balloon on the board; a bottleneck has its note, its badge balloon and a slot dimension matching its real slot count (none of them without one). No jitter: 10 s at 5× (24 s weeks), sampled every ~200 ms: no stroke changes or moves, and a reload draws the very same strokes. |
| `crew` | With Crew Check-In equipped, a Construction tile shows its rate. Resting the pointer on the tile autoclicks without showing the tooltip, and moving off stops it. |
| `year-end` | A full year of 2 s weeks at 5×. December closes the year in the year-end recap popup, with no final draft. View year stats opens and closes back to the recap. |
| `autosave` | Pause, reload, then Continue gives exactly the same state. Reload during a running week: Continue brings it back paused, in the same week, with no time lost or added. |
| `stats` | Stats so far pauses the week. Every tab selects its panel. Close resumes. |
| `two-tab` | A second tab shows "open in another tab" and does not load or write the run. Continue there stops the first tab. Take control here moves control back. |
| `backup` | Export backup (Menu → Run, autosave and backup) downloads a save with history. A fresh browser context imports it (with the confirm step), and the run matches the exported one exactly. |
| `screenshots` | Opt-in (`--screenshots`). Saves PNGs to `screenshots/` (git-ignored) at 1440×900 and 390×844: the board mid-week, the week report with draft, the stats screen and an issue popup. At desktop size it also saves: `board-queue` (a long Design queue while running: queued tiles and the deck); `board-paused` (the same, paused: the grips); `toast-success` and `toast-fail` (the IssueToast after a Risky roll that succeeded and one that failed). The board shots are taken while the week runs. |

**Removed hooks:** `queue-up`, `queue-down` and `queue-top` (the Up / Down / Move to top buttons) were replaced by `queue-grip`.

**Fixtures and hand checks** (shown in the output):
- `week-report` gives itself one token through `window.idlePMState`, because tokens are only earned at month close.
- `crew` equips Crew Check-In through `window.idlePMState`, so it doesn't have to win the card in a draft.
- `backup` hands the file straight to the hidden file input, so the native file picker is a hand check.
- In headless Firefox the page never gets document focus, so these are a hand check there:
  - the keyboard Follow Up, and typing the seed if typing fails
  - Escape on the Menu drawer, focus rings and tooltips on keyboard focus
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
| `queue-status` | A visually hidden polite live region announcing a Job's new queue position after a keyboard or drag move. |
| `dock` | The dock at the bottom right (Pause, speeds, main action). |
| `sheet` | The drafted sheet: one aria-hidden SVG behind the page (border, registration marks, construction and centre lines, dimensions). |
| `title-block` | The title block between the perk hand and the dock (aria-hidden; it repeats the HUD and dock). |
| `menu`, `menu-close` | The Menu drawer and its Close button. Year results, the run panel and the stage settings live inside it. |
| `year-results`, `year-results-toggle` | The Year results table (a `<details>`) and its summary. |
| `save-notice` | The autosave/storage/import notice. |
| `fx-layer` | The layer that holds Follow Up time bubbles (one child per bubble). |
| `import-file` | The hidden `<input type=file>` behind Import backup. |
| `run-panel`, `run-panel-toggle` | The "Run, autosave and backup" panel (inside the Menu drawer) and the control that opens it. |
| `settings-panel`, `settings-panel-toggle` | The stage settings and seeds panel (inside the Menu drawer) and its toggle. |

### HUD and board (src/ui.js)

| Hook | Element |
|---|---|
| `hud-week` | Month and week text (e.g. "February - Week 1 of 4"). |
| `hud-clock` | The week clock text; it contains PAUSED or ISSUE when stopped. |
| `pause` | The pause button: a text button reading "Pause" while running and "Play" while paused. |
| `speed-1x`, `speed-1.5x`, `speed-3x`, `speed-5x` | Speed buttons (triangle icons), with `aria-pressed` on the active one, and their speed as aria-label and tooltip (`data-tip-title`). |
| `main-action` | The main phase button (Start … Week N / Week running / Open week report). |
| `stats-button` | Stats ("Stats so far" screen). |
| `menu-button` | Menu (opens the drawer; `aria-expanded`). |
| `goal-bar` | The score panel's bar toward the month's base goal (focusable; tooltip with the raw plan). |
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

### Popups (src/ui.js)

`data-test-screen` on `dialog` names the open popup:
- **Game popups:** `opening`, `draft`, `week-ready`, `upgrade`, `replace`, `issue`, `recap` (year end).
- **Start, run and confirm screens:** `start`, `newrun`, `confirm-new`, `confirm-import`, `confirm-clear`, `passive`.
- **Info screens:** `stats`, `history`.

The attribute is removed when no popup is open.

`data-test-primary` marks each popup's one primary action: `report-start`, `recap-continue`, `recap-year-stats`, `upgrade-confirm`, `start-continue`, `start-newrun` (unreadable save), `newrun-submit`, `confirm-replace`, `confirm-clear`, `take-control`, and `dialog-close` (stats, history).

| Hook | Element |
|---|---|
| `opening-pick`, `opening-newrun` | Opening perk "Take" buttons (one per card) and "Start with a different seed". |
| `draft-pick` | Draft card "Take" buttons, one per card, in offer order. |
| `draft-reroll`, `draft-upgrade`, `draft-skip` | Draft tools. |
| `upgrade-select`, `upgrade-confirm` | Upgrade view: pick a perk, confirm. |
| `replace-pick` | Replace view: one button per equipped perk. |
| `dialog-back`, `dialog-close` | Back (draft sub-views, New Run) and Close/Back (stats, history). |
| `report-minimize`, `report-start` | Week report: Minimize to reorder queues, and Start next week. |
| `month-result`, `token-line` | Month-close line in the Week 4 report ("January closed: MET …") and the token award line. |
| `issue-safe`, `issue-risky`, `issue-result-dismiss` | Issue choices and the IssueToast's OK (dismiss) button. |
| `recap-continue`, `recap-export`, `recap-newrun`, `recap-view-board`, `recap-year-stats` | Recap actions (Continue appears only when month recaps are not folded into the report). |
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
| `run-export`, `run-import`, `run-newrun`, `run-history` | Run panel buttons. |

## Files

| File | Purpose |
|---|---|
| `run.js` | Command line, flow runner, results. |
| `flows.js` | The flows and the `Game` helper (hooks only). |
| `cdp.js` | Brave driver (Chrome DevTools Protocol). |
| `bidi.js` | Firefox driver (WebDriver BiDi). |
| `util.js` | Shared helpers. |
