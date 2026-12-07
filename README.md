# Idle PM

A small browser game about running a fictional network-upgrade project for one year. It mixes three things:

- **An idle pipeline.** Jobs move through five milestones by themselves while the clock runs.
- **Clicking.** Click an active job to push it along faster.
- **Perk drafts.** Every Friday you draft a card that bends the rules in your favour.

The tension is between clearing small jobs quickly and committing scarce capacity to big, high-reward work.

All jobs, hubs, streets, numbers and goals are invented for gameplay. They are not field data.

**Current build:** 11

## Play

Download or clone this repository, then open `index.html` directly in **Brave, Firefox, Chrome or Edge**. You don't need to install anything, run a server or go online.

Your run saves itself in the browser as you play, and reopening the page offers **Continue Run** (see [Saves, backups and seeds](#saves-backups-and-seeds)).

## How a run works

- **The year.** You pick one opening perk, then play January through December. Each month has four weeks, for 48 weeks in total. A week lasts 60 real seconds at 1× speed.
- **The Project.** A won year offers **Start Year 2** (then Year 3, …). The next year's goal is last year's goal × 1.3 plus half of the raw passings you beat it by, rounded to 10 (53,900 beaten by 6,000 gives 73,070), and the twelve monthly goals grow by the same factor, keeping their shape. Your bonus bank, tokens and unfinished Jobs carry over. Perks reset: every equipped card is cleared and the year begins with an opening draft, as before Year 1. A missed year ends the Project: a New Run starts again at Year 1 with the base goals and an empty bonus bank.
- **The pipeline.** Each Job goes through **Capacity Engineering → Design → Permitting (only if required) → Construction → Activation**. Each milestone has a limited number of slots (base 3 / 2 / 3 / 3 / 2).
- **Housings and scope.** A Job has one to four housings, and its scope is only revealed when Design finishes. Every housing must finish Construction before any housing can start Activation. A Job scores its passings once, after all of its housings are activated. There's no partial credit.
- **Issues.** At most one issue per week freezes the board until you choose **Safe** (a known, modest result) or **Risky** (shown odds, a better upside and a worse drawback). The result then shows on the card you chose, stamped **APPROVED**, **DENIED** or **FILED** (or the ability's name), until you press **Continue** (or **Enter**, **Space** or **Esc**); the board stays paused until then. A loss an equipped, ready After-a-loss ability covers waits for you: **Accept result** (or **Esc**) or use the ability.
- **Fridays.** The week settles automatically and a report opens with the week's result and a perk draft. Month-end adds the monthly result. December ends with the year recap and no draft.
- **Perks.** You have six permanent slots. One-shot cards take no slot and last one week. Rarities are **[C]** Common, **[B]** Uncommon, **[A]** Rare and **[S]** Superior. **[FC]** marks the *Fiscal Close* scoring cards, which have no rarity.
- **Bonus passings.** A second number beside raw passings. Sign-off cards (Capacity Sign-off Bonus, Design Approval Bonus, Permit Issued Bonus, Build Complete Bonus, Activation Credit) pay 20 / 40 / 60 / 100 (C / B / A / S) for each multi-housing Job that finishes that milestone, once per Job, when the Job clears. **Same Hub, Same Night** pays 50% of the passings of the week's first same-hub pair, and **Strong Finish** 20% of the week's raw passings. At month close, raw passings over the month's base goal are paid 1:1 into the bank too (they still count towards the year). Bonus passings collect in the **Bonus** counter at the top right and never count towards a goal or change raw passings; you spend them in the tech tree.
- **Tech tree.** Each milestone has its own map of 22 unlocks in three lines (110 in all), each drawn as its own route (a trunk, a staircase, a fan, a street, a U-turn), bought with bonus passings. Each purchase makes the next a little dearer (×1.1), and deeper unlocks cost much more. The start node opens a milestone's map; then each unlock needs the one before it on its line. Upgrades have levels, and their shape is their level cap: circle 3, square 4, octagon 5. Each triangle you own raises the level cap of the upgrades around it by 3, and on the middle line the triangle before the fork raises both branches. Ends cap each line. The tree opens by itself at each quarter close (after weeks 12, 24, 36 and 48, once the week report and draft are done; after week 48 from the result of a won year, before Start Year 2); between closes **Tech tree** opens it view-only. The tree is the Project's: it carries over to the next year with the bank, and a missed year or a New Run starts it empty. Some triangles also bring an ability or an auto-clicker (below). The draft, token and perk ends are on the map but come in the next update (14.1) and can't be bought yet.
- **Abilities and auto-clickers.** Fifteen triangles each bring an **ability**, an action with a cooldown in game weeks: Instant ones fire from the dock (or keys **1**, **2**, **3**), Pre-Submittal Meeting arms itself for the next Permitting issue, Issue abilities appear as a third card on an issue in their milestone, and After-a-loss abilities (Second Look, Fast Resubmit, Rollback) are offered on the result of a roll they cover. Three slots: buying an ability's triangle puts it in the first empty slot, and the **Abilities** button in the tech tree opens the picker, where you change the slots at a quarter close. Five more triangles bring an **auto-clicker**: once bought it Follows Up on the oldest active Job in its milestone about once a second of game time. Issue-added work shows as an orange hatched piece at the end of a Job's progress bar. See `design/abilities.md`.
- **Tokens.** You hold up to three. You earn one at month close when raw passings strictly beat that month's base goal. A reroll costs 1 and replaces all three offers. An upgrade costs 2, raises a permanent C/B/A card one tier, and uses your pick.
- **Winning.** A month is met when its raw passings reach its base goal. The year is won with at least **53,900 raw passings** in Year 1 (the sum of the twelve monthly base goals; later years have their grown goal). Bonus passings never count. Missing a month never ends the run.

## Controls

| Action | How |
|---|---|
| Start the next week | **Start *Month* Week *N*** in the dock at the bottom right, or in the Friday report |
| Pause / resume | **Pause** / **Play** in the dock (one button) |
| Abilities | The three ability buttons left of Pause (shown once you own an ability), or keys **1**, **2**, **3**. They work while paused; not while a popup is open. Hover or focus a button for its effect and, if it can't fire, why. A button shows Ready, Running (a draining bar), Armed, Waiting (with the reason), Cooling (a pie and the weeks left) or Empty. Firing stamps the milestone's column and outlines the Jobs it affects; a lasting effect adds a chip to the column head. |
| Equip abilities | **Abilities** in the tech tree's footer opens the picker: select a card, then **Equip … · slot N**; each filled slot has its own **Unequip** button. With all three full, select another ability and press **Swap in** on the slot it should replace. Only at a quarter close; between closes it's view-only. |
| Game speed | The speed button in the dock, beside Play/Pause: each click moves 1× → 1.5× → 3× → 5× → 1× and it shows the current speed (hover or focus it to see how long a week lasts) |
| Month score | The panel at the top: the year and month, the month's base goal and the year's goal, this month's raw passings (gold) with a bar toward the base goal, and the bonus passings earned this month. When a week settles the raw total counts up as you close the week report (not with reduced motion). Hover or focus the bar for the raw plan to stay on pace. |
| Bonus counter | Top right, above Tech tree, Stats and Menu (on a phone, a small pill at the end of the score panel's number row): the bonus passings bank. Hover or focus it for where bonus passings come from. It pulses when the bank grows. Click it (or press Enter) to open the tech tree. |
| Tech tree | **Tech tree** at the top right (lit while you can buy, at a quarter close), or the Bonus counter. Milestone tabs on top (arrow keys move between them); Tab steps through the unlocks in line order; click or Enter selects one and shows its details (effect, level, what it needs, cost and the bank after; a triangle also shows the level caps it raises); the primary button buys it. **Back to board** or **Esc** closes it. It pauses a running week while open. |
| Follow Up on a Job | Click an active Job tile (the whole tile is the button), or focus it and press **Space** or **Enter**. Rest the pointer on a tile (or focus it) for its housings, scope, permits and tags. Clicks count in game time: each click credits 0.004 simulated workdays × the game speed (2.4 work minutes at 1×, 3.6 at 1.5×, 7.2 at 3×, 12 at 5×) to that Job's task nearest completion, so clicking at the same pace is worth the same share of a game week at every speed. A number pops up with the time taken off (for example **−12 min**). There's no cap or cooldown. |
| Crew Check-In (perk) | Hover over an active Construction Job for automatic Follow Ups (1 / 1.25 / 2 / 2.5 per second at 1× by rarity, in game time: the rate is multiplied by the speed and each is worth a 1× click). If that Job finishes or moves away while your pointer stays still, after half a second Crew Check-In carries on with the next active Construction Job that is now under the pointer. It never starts by itself after a pause, a dialog or the start of a week; move onto a Job to begin. |
| Reorder queued work | Queued Jobs show as small dimmed tiles under the active work, in queue order. While paused or between weeks each has a small dotted grip at its left edge: drag it to a new place in the same stage's queue (drop it over the active area, above the QUEUE line, to make it play next), or focus it and press **Up**, **Down** or **Home** (top). Jobs that don't fit wait in the **QUEUE +N** deck; press it to list them, with the same grips (**Pause to reorder** while a week runs). A Job with some housings active and some waiting is one tile: its waiting housings are dimmed segments and its status says how many wait and their queue number; it gets the grip too. Active work can't be pre-empted. |
| Perk details | Hover a perk card in the hand at the bottom left, or Tab to it, for its rarity, stage, exact effect and (for one-shots) when it expires. **Esc** closes the tooltip. |
| Work on the board during a report | **Minimize** (to reorder queues), or press **Esc**. **Open week report** brings it back. |
| Choose a card or an issue option | Click a card (or focus it and press **Enter** or **Space**) to select it, then press the button at the bottom right, which names the choice (for example **Take Crew Productivity** or **Choose Risky · roll**). The arrow keys move the selection; **Enter** on the selected card or a double click takes it at once. **Esc** is Minimize, Back, Cancel or Close where the popup has one, never during an issue. On an issue's result any click, **Enter**, **Space** or **Esc** closes it. |
| Draft | **Take**, **Take … · replace a perk**, **Reroll · 1 token**, **Upgrade perk · 2**, **Skip draft** (keep build). The **Equipped** and **Settlement** tabs at the top of the report show your perks and the week's settlement; **Back to report** or **Esc** returns. Once the draft is done the report becomes a briefing for the next week: the perk you added, the raw passings needed per remaining week, the bottleneck, open slots and next-week-only perks. Rest the pointer on a card (or focus it) for its full text and trigger. |
| Saves and runs | **Continue Run** or **New Run** when the page opens with a saved run. **Export backup**, **Import backup**, **New Run** and **Game history** are in **Menu** → *Run and backup*. |
| Stats | **Stats** in the top bar; **Year stats** in the December recap; **Game history** for past games and records |
| Next year | **Start Year 2** (Year 3, …) in the December recap after a won year, with the new goal and how it was worked out; then the year's opening draft |

### On a phone

At 600px wide and below, and on a touch screen held upright up to 760px wide (a phone whose zoom or display-size setting lays pages out wider, a small tablet held upright), the same game has a one-column layout. A mouse at any width and a touch screen held sideways keep the board for their width. The rule is defined once in `src/viewport.js` (`PHONE_RULES`), and the phone block in `styles.css` uses the same media query (a unit test checks they match):

| Action | How |
|---|---|
| Switch stage | Tap a station badge on the route line (the stage tabs), or swipe the column left or right. Under each badge: slots in use ("2/3", "4/4 full"); under Cleared, the Jobs cleared this week. The bottleneck has the gold ring and its note number. |
| Speed | The one speed button in the dock cycles 1× → 1.5× → 3× → 5× → 1×. |
| Perks | **Perks** in the dock opens the perk hand as a sheet over the board (the week keeps running). Tap a card for its details; **Close** (or **Esc**) closes it. |
| Job details | Long-press an active Job tile (about half a second). The details stay until your next touch. A tap is a Follow Up, as on desktop. |
| Reorder queued work | While paused: hold a queued tile, then drag it (or drag its grip at once). Near the column's top or bottom edge the column scrolls. |
| General notes | One line under the score; tap it for all the notes. |
| Tech tree | Tap the **Bonus** counter in the score panel (there's no Tech tree button in the phone's top row). The map runs top to bottom, the details sit below it, and **Board** closes it. |
| Abilities | A row of three buttons above the dock (once you own an ability); long-press one for its line. The picker has milestone tabs and the slots stacked. A running ability's label shows under its stage badge, Forecast puts a **!** on the badge, and an auto-clicker a small timer icon. |
| Choose a card | Tap selects (the card's full text shows under the cards), the button at the bottom confirms. A double tap never takes a card. The draft's tools read **Skip**, **Reroll · 1** and **Upgrade · 2** on a phone. |

The queue deck and its buttons never trigger a Follow Up. Text in reports stays selectable. **Menu** (top right) opens a popup with three tabs: *Year results*, *Run and backup*, and *Stage settings and seeds*. Like Stats, it pauses a running week until you close it.

## Saves, backups and seeds

- **Autosave.** The run is saved in this browser's local storage for the page. It saves at every step: the opening pick, Start, Pause and Resume, speed changes, queue changes, issues appearing and being resolved, the Friday report, month and year close, rerolls, and taking, upgrading, replacing or skipping a card. While a week runs it also saves every 5 seconds. Clicks and Crew Check-In autoclicks are covered by that 5-second save, not written one by one.
- **How much can be lost.** Reloading or closing the tab saves first, so normally nothing is lost. If the browser crashes or is killed, a running week loses at most its last 5 real seconds. Nothing else can be lost.
- **Continue Run.** Opening the page with a saved run shows **Continue Run** with the saved month, week, phase and seed, plus **New Run**. A week that was running comes back **paused**: press **Play** when you are ready. No time passes while the game is closed, and no clicks or autoclicks are replayed.
- **New Run.** You can type a seed or leave the field blank for a random one. A seed is a whole number from 0 to 4,294,967,295. Before replacing a run that has progressed past the opening pick, the game asks first and offers a backup.
- **One tab at a time.** If the run is already open in another tab, the start screen says so. Continuing in the new tab takes control: the other tab stops, stops saving and says which tab is in control. **Take control here** switches back. Neither tab can silently overwrite the other's progress.
- **No storage.** If the browser blocks storage for the page, or a save fails, a notice says so. The game stays fully playable; use **Export backup** to keep your progress.
- **Backups.** **Export backup** downloads the run and your game history as a JSON file, and **Import backup** loads one. Damaged files, other files and files from a newer version are rejected with a reason, and the current run is left as it was. Loading a valid backup asks before replacing your run. Its history is merged with yours, one entry per game (the more recently played copy wins). A damaged history section is reported and skipped; it never stops the run from loading.
- **Older saves.** Saves and backups from Build 9 still load. Stats that a Build 9 run never counted show as *not tracked* for that run. A Build 10 or 11 save keeps all its progress and continues as Year 1 with an empty bonus bank: goal credit is dropped, closed months keep their raw passings and are re-marked MET or MISSED on raw passings, and their weeks show no bonus. Sign-offs a Job in progress had already earned are kept at the Build 12 values. A Build 12 save continues with its bonus bank and an empty tech tree. A Build 13 save keeps everything: the abilities it already owns fill the three slots in the order they were bought, no cooldowns run, and its Jobs carry no issue-added work.
- **Where saves live.** Saves stay in one browser and one profile. Private windows and clearing site data remove them. On the website they belong to that site. Export a backup before moving the game folder, switching browsers or clearing data.
- **Seeds.** Each new run picks a random seed, unless you type one or use `?seed=N`. All of the run's randomness comes from that seed: arrivals, issues, drafts and the opening pick. The same seed gives the same opening offers and Job arrivals, and later issues and drafts match as long as your choices and timing match. The seed is shown on the Continue screen, in the year recap, in the *Run, autosave and backup* panel and in the stage settings panel.

## Stats and game history

- **Stats.** Each run counts, as you play, its deliveries (raw passings, bonus passings and base goal per month, months met, year-end shortfall or surplus, bonus passings by source and the bank), its Jobs (received, completed, housings activated, biggest Job, arrival-to-activation time, permits, scope mix), its bottlenecks (how busy each milestone's slots were and how long its queue was, over simulated time), your Follow Ups (mouse, keyboard or Crew Check-In, minutes credited, clicks per week, the most in one second), issues and their outcomes, every perk decision, tokens, one-shots, and play time at each speed. Counting never changes the game: the same seed and choices give exactly the same results.
- **History.** The game keeps a short record of each of your last 100 games in this browser: its seed, build, settings, status (in progress, finished or abandoned), dates, progress and stats. A game starting a new run over one you had played is recorded as abandoned.
- **Stats screen.** **Stats** in the top bar opens the stats for the game you are playing, in six tabs: *Overview* (result, bonus passings, months met, best and worst month, a monthly chart and a year-to-date chart against the plan), *Jobs*, *Bottlenecks* (how busy each milestone was, with the busiest named), *Clicking*, *Issues & perks* (including a perk timeline) and *Time*. Opening it during a running week pauses the week, and closing it carries on; that pause isn't counted as one of yours and no running time passes while it is open. At the end of December, **View year stats** in the year recap opens the same screen. Use the mouse, or Tab to the tabs and the arrow keys to move between them.
- **Charts.** The monthly chart shows two bars per month: raw passings (solid) and bonus passings (hatched), with the month's base goal as a dashed mark. The raw number sits directly above the solid raw bar, and a ✓ under the month marks a month met (the same months that Months met counts). Games played before Build 12 show goal credit as their second bar and keep their ✓ marks. Hover over a month to see its exact raw passings, bonus passings and base goal; with the keyboard the chart is one Tab stop, and Left/Right (Home/End) move between months, showing each month's values. Chart scales use round steps (such as 0 / 2,000 / 4,000 / 6,000 / 8,000) and end on the first step at or above the largest value, and every chart has a written summary for screen readers. The Time tab lists speeds from 1× to 5×.
- **History screen.** **Game history**, on the start screen and in the *Run, autosave and backup* panel, lists your games newest first, filtered by All, Finished, Abandoned or In progress. Each game shows its status, seed, build, dates, progress and raw passings, with **Stats** to open its stats and **Play this seed** to start a New Run with that seed filled in (the usual replace confirmation applies). **Clear history** removes past games after asking; the game you are playing keeps its entry.
- **Records.** The *Records* tab of the history screen shows your best results and which game set each one, with a link to its stats and **Play this seed**. Only games without custom settings count. Each year of a Project is its own game in the history (Year 2 and on are labelled with their year). Year totals (most raw passings, most bonus passings, most months met) come from Finished games; the other records (biggest Job delivered, fastest Job, most Follow Ups in a game, most Follow Ups in one second, most Risky choices that paid off) can come from any game. *Wins in a row* counts consecutive Finished games that met the annual goal; a missed year or an Abandoned game ends the streak, so abandoning a losing year can't protect it (games with custom settings neither end nor extend it, and a game still in progress counts once it ends). Ties go to the earlier game.
- **Not tracked.** Games started before Build 10 never counted some stats (slot use, Follow Ups, the perk timeline and play time). Those show as *Not tracked*, never as zero, and such games are skipped for records that need them. Everything the saved game already recorded (deliveries, Jobs, issues, tokens, loadout) is shown in full.
- **Damaged history.** If part of the stored history can't be read, the readable games are kept and the damaged data is set aside, with an **Export damaged history** button in the notice so nothing is lost.

## URL options

Add these to the address bar after `index.html`, for example `index.html?seed=4&week=5`.

| Option | Effect |
|---|---|
| `seed=N` | Seed for a new run, the same as typing it in **New Run** (without it, each new run gets a random seed) |
| `week=N` | Real seconds per week at 1× (default 60) |
| `issueChance=0..1` | Chance of an issue each week (job eligibility still applies) |
| `arrivalsSeed`, `issuesSeed`, `draftSeed`, `openingSeed` | Override one random stream independently |

These options apply to new runs only; a continued run keeps the settings it started with. A run that uses `week`, `issueChance` or a per-stream seed, or whose stage settings were edited, is recorded in its save as using **custom settings**.

Try `index.html?seed=29&issueChance=0`. Take the first opening perk, pick **Crew Check-In** in the first Friday draft, then hover an active Construction Job in Week 2. If a run is already saved, choose **New Run** first; the seed field is filled in from the address bar.

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css` | The game page and its styling |
| `fonts/` | Space Grotesk and Space Mono (local copies, with their SIL Open Font License texts) |
| `src/config.js` | Editable data: months and goals, year goal growth, milestone slots, job generation, issues, card families and rarity, clock speeds, tokens, Follow Up strength, tech tree costs and caps (`tree`) |
| `src/engine.js` | Run state, seeded random streams, simulation clock, intake, milestones, issues, drafts, tokens, Follow Up, settlement, the bonus bank, month close and the next year. No DOM. |
| `src/scoring.js` | Weekly scoring: raw passings and the bonus passings the cards pay, in a fixed order. No DOM. |
| `src/feedback.js` | Presentation helpers: Follow Up bubble text and cap, perk tooltip contents. No DOM, no game-state changes. |
| `src/sheet.js` | The drafted sheet under the board: four-stroke frames, compass circles, the sheet SVG (border, registration marks, construction and centre lines, dimensions) and the general notes, with every irregularity hashed from a stable id. No DOM. |
| `src/hover.js` | Crew Check-In replacement-pickup decision (wait, cancel on movement, eligibility). No DOM. |
| `src/stats.js` | Run statistics: counters recorded during play and the summary built from the saved game. No DOM. |
| `src/history.js` | Local game history: one compact entry per game, merging, the 100-game limit and records. No DOM. |
| `src/statsui.js` | Stats screen contents: number and time formatting, the inline SVG charts and the six tabs. No DOM. |
| `src/abilities.js` | The 15 abilities and 5 auto-clickers as data (names, kinds, cooldowns and wording, read from their tree triangles). No DOM; the rules are in `engine.js`. |
| `src/tree.js` | The tech tree: the five milestone maps as data (shapes, lines, branches, prerequisites, effects), level caps, costs, buying, the effect values the engine reads and the player-facing texts. No DOM. |
| `src/save.js` | Save format (version 5) and migrations, backup validation, storage with the one-tab lock, and run seeds. No DOM. |
| `src/ui.js` | URL options, board and controls, dialogs, input handling, hover auto-clicks, autosave, the start and New Run screens, and backups |
| `src/viewport.js` | The phone condition (`PHONE_RULES`, `PHONE_QUERY`: 600px or less, or an upright touch screen up to 760px) and the viewport check: the page's layout width and anything reaching past the screen's sides. Used by the game and the browser tests, and shown on screen with `?debug=viewport` (for checking a real phone). |
| `tests.html`, `tests/tests.js` | Regression tests for the browser or Node |
| `tests/tree-costs.js` | Tech tree price check in Node: unlocks bought and bank left per quarter close over 10 autoplay seeds |
| `tests/ability-play.js` | Ability check in Node: Year 1 and Year 2 won/missed and average margin over 10 autoplay seeds, with and without using abilities |
| `tests/browser/` | End-to-end tests that play the real game in headless Brave and Firefox |
| `balance.html`, `tests/autoplay.js` | Scripted, deterministic players for balance comparisons. These aren't human playthroughs. |

## Tests

**Unit tests** cover the game rules, saves and stats.

- **Browser:** open `tests.html`. The page shows the pass count.
- **Node (optional):** from the project root, run:

  ```sh
  node tests/tests.js
  ```

The suite has **162** tests and all pass (159 in the browser; the release, phone-condition and look-token checks read files, so they run in Node only). They include full-year save/reload runs that must match an uninterrupted run exactly, stats included, and fingerprints proving that counting stats, paying bonus passings and an empty tech tree leave every game outcome unchanged (the same seeds and choices play exactly as in Build 12). The tech tree tests cover every milestone's route drawing (straight and 45° lines only, no crossings, no label touching anything), level caps by shape and triangles (across the fork), unlock order, costs, buying, a sample of effects from every milestone, carrying the tree to Year 2, resetting it on a missed year or New Run, and the Build 12 save migration.

**Browser tests** (`tests/browser/`) play the real page in headless Brave and Firefox with real clicks. They cover:

- loading the page, starting a new run and picking a perk
- Follow Up clicks, pause and the speed buttons
- the week report and draft (reroll, minimize, select and take a card)
- every popup in the same fixed frame, select-then-confirm with mouse and keyboard, Escape, and the month banner
- Safe and Risky issues and their result (the APPROVED, DENIED or FILED stamp on the chosen card, staying up until Continue, the fade with reduced motion), month close, a full year, Start Year 2 and its opening draft
- autosave across a reload, the stats screen, the two-tab lock, and backup export and import
- the phone layout at 390×844 with touch: stage tabs and swipes, the speed button, the perk hand, long-press details, hold-and-drag reordering, and every choice popup fitting the screen with tap-then-confirm
- true phone emulation at 360×800, 375×667, 390×844 and 430×932: the phone layout applies and nothing reaches past the screen's sides on the board or in any popup, and the details box shows the longest perk texts and issue options in full above the action bar
- the tech tree at a quarter close on desktop and phone (from a test backup): buying, level caps, the glow and CAPS +3 label of a selected triangle, keyboard order, the deferred notes, view-only between closes, and the tree at the Q4 close before Start Year 2
- every milestone's tree map on desktop and phone, measured with the real fonts: no line crossing another, no label touching a label, shape or line (on desktop labels keep 4px apart), also with each triangle selected (the glow on exactly the upgrades it raises); the splitters; on desktop the map fills its area with names at 11px or more
- the quarterly budget in the March recap (Q1 close)
- abilities (from test backups) on desktop and phone: equipping in the picker at a quarter close and view-only between closes, the dock's states, firing from a button and from a key (the stamp, chip, outlines, log line and announcement; a flat stamp and no flash with reduced motion), Forecast's flag, the hover and long-press line, the issue's third card ready and cooling, Second Look holding a loss and rolling again, Accept keeping it ready, the auto-clicker's icon and issue-added work on a progress bar
- the 13.1 look: milestone colours on the desktop column headers, phone stage tabs and tree tabs, the vellum grain, and the hatch on locked tree unlocks
- the phone top row at 320, 360, 390, 412 and 612 px wide with a 999,999 bonus bank: the clock block's lines stay inside their block and clear of Stats in every clock status (shortening their wording on the narrowest screens), the Bonus counter sits in the score row, and the title block and main button keep their text inside

They need Node 22 or newer and the two browsers, with no packages to install:

```sh
node tests/browser/run.js
```

The same command takes `--flow=NAME` (one flow) and `--browser=brave` or `--browser=firefox`. [`tests/browser/README.md`](tests/browser/README.md) lists every flow and option, and the `data-test` hooks the tests rely on.

Tech tree prices are checked with `node tests/tree-costs.js` (seeds 1–10, the `good` autoplay player buying at every quarter close through Year 1 and, where won, Year 2): it prints the median number of unlocks bought and the bank left at each close. `--set=startCost=900,ownedGrowth=1.12` tries other constants. `node tests/ability-play.js` compares Year 1 and Year 2 with and without using abilities (`--own=night-shift,spare-crew,launch-party` owns three from the start).

The balance harness runs at `balance.html?mode=scope&from=1&to=30`. Other modes are `year`, `matched`, `diag`, `tune` and `opening`. Some modes compare against historical baselines, so check their settings before reading too much into the numbers.

## Releasing

Every file the game loads is fetched with the release in its address (`styles.css?v=14.0`, `src/ui.js?v=14.0`), so after a release a browser fetches the new files instead of mixing cached old ones with new ones. The release is set in one place, `window.IDLEPM_RELEASE` at the top of `index.html`, which writes the stylesheet and script tags.

- **Format:** `BUILD.N`. `BUILD` is the build number (`SV.BUILD` in `src/save.js`, shown in the title block and recorded in saves). `N` counts the releases of that build: a fix without a new build is `11.1`, then `11.2`, `11.3`; a new build starts at `12.0`.
- **On every release:** raise `IDLEPM_RELEASE` in `index.html` (and, for a new build, `SV.BUILD` too). A unit test fails if the release does not start with the current build, if it is set more than once, or if a script or stylesheet is loaded without it.
- **Fonts** keep plain addresses: they never change. If one ever does, give the file a new name.
- **Viewport readout:** add `?debug=viewport` to the address to see the page's layout width (innerWidth, clientWidth, visualViewport), the main pointer (coarse or fine), the orientation, whether the phone layout applies and which rule turned it on (width, touch-portrait or none), and the element reaching furthest past the screen's sides, at load and now.

## Limitations

- **Balance isn't final.** Goals and card strengths are first-pass values.
- **Plain visuals.** The board is functional, and a visual redesign comes after saves and balance.
- **Browser testing.** Firefox has been checked by hand for rapid clicks without text selection, keyboard Follow Up, perk tooltips, Crew Check-In and replacement pickup, and the Friday report. Saves, backups and seeds have been checked with scripted input in headless Brave and Firefox, opened directly from the file, but not yet by hand. Chrome and Edge haven't been checked separately from Brave.

## Build history

- **Build 5: Seasonal goals and the annual win.** Removed the free permanent slot after playtesting. Added seasonal monthly base goals (3,100 to 5,600, summing to 53,900). Split the monthly result (goal credit vs. base goal) from the annual plan (raw passings only), and made raw shortfalls carry forward once as a catch-up target.
- **Builds 6–7: Follow Up experiments.** A limited number of Follow Ups per milestone per day was tried and dropped because it felt like a rationed assist.
- **Build 8: Job-targeted Follow Up.** Clicking now targets individual active Job cards, with no milestone buttons, caps or cooldowns. Added the Crew Check-In hover perk. 78/78 tests.
- **Build 8.1:** Rapid clicking on a job card no longer selects card text.
- **Build 9: Saves and feedback.** Autosave with Continue Run, export/import backups, one tab in control of a run, and random seeds you can see and replay. Follow Up shows the time it took off, perk chips have tooltips, and Crew Check-In carries on to the next Job under a still pointer. 102/102 tests.
- **Build 10: Stats and history.** Each run counts deliveries, Jobs, bottlenecks, Follow Ups, issues, perk decisions and play time, and a local history keeps your last 100 games. A stats screen with charts, a history screen with records, and Stats so far during a game. Save format version 2; Build 9 saves still load. 122/122 tests.
- **Build 11: Phone layout (restyle phase 3).** At 600px wide and below: one stage column at a time (stage tabs or a swipe), a cycling speed button, the perk hand as a bottom sheet, long-press details, hold-and-drag queue reordering with auto-scroll, and popups that fit the screen with tap-then-confirm. On desktop, long perk names in the board's hand step down a size instead of being cut off, and a selected card's "Selected" tab shows in full. Save format unchanged. 125/125 tests.
  - **11.1:** phones. Nothing on a phone reaches past the screen's sides any more (frame strokes, Follow Up time bubbles, a dragged tile, the Settlement table, a long Stats label), with guards so nothing can widen the page and `shrink-to-fit=no` for iOS. The details box under choice cards always shows its full text above the action bar: on short screens the cards drop their drawing and the popup tightens, long text steps down a size, and only as a last resort does the box scroll inside itself, with a "More" hint. Every file now loads with the release in its address. 126/126 tests.
  - **11.2:** the phone layout also applies on a touch screen held upright up to 760px wide, so a phone whose zoom or display-size setting lays pages out wider than 600px (an Android phone in Firefox at 612px) still gets it; small tablets held upright up to 760px (an iPad mini) get it too. A mouse at any width and a touch screen held sideways are unchanged. Turning the screen keeps the open stage, an open popup and the perk hand. 127/127 tests.
  - **11.3:** small fixes. A milestone sign-off bonus (Design Approval Bonus and the others) pays at most once per Job, so a Job sent back to Design by "City requests more drawings" no longer earns it twice. Holding Enter or Space on a Job counts one Follow Up instead of repeating. 128/128 tests.
- **Build 12: Currencies (economy part 1).** Goal credit is gone. Months are met on raw passings; the sign-off and Fiscal Close cards and the month-end payout (raw passings over the base goal) pay **bonus passings** into a bank shown in the new Bonus counter. Follow Up clicks and Crew Check-In count in game time, so a click is worth the same share of a game week at every speed (half of Build 11's value at 5×). A won year offers **Start Year 2** with a grown goal (× 1.3 plus half the overshoot); the bank carries over, and a missed year ends the Project. Perks reset at the start of each year, followed by an opening draft. The score panel's bonus chip is small and outlined in the Bonus counter's gold. On a phone the Bonus counter sits at the end of the score panel's number row, and the clock block's lines shorten their wording on the narrowest screens (320px) instead of running under anything. Save format version 3: Build 10 and 11 saves continue as Year 1 with an empty bank. 135/135 tests.
- **Build 13: Tech tree (economy part 2).** Bonus passings now buy unlocks in a tech tree: five milestone maps of 22 unlocks (110 in all), each with three coloured lines, upgrades whose shape sets their level cap (circle 3, square 4, octagon 5), triangles that raise the caps around them by 3, a fork on the middle line whose branches never re-join, and a bullseye end on every line and branch (five new branch ends: Post-Mortem, Contingency Route, Paperless Filing, Standby Crew, Standing Window). Each milestone's map has its own route shape (trunk, staircase, fan, street, U-turn) on desktop and phone: a rectangular start node feeds a 3-way splitter, line 2 forks at a 2-way splitter, a selected triangle makes the upgrades it raises glow, and the desktop map fills its area with names at 11px or more. Every quarter close pays a quarterly budget of 3% of the quarter's raw passings into the bonus bank. Prices start at 1,000 for a start node and 900 for a first upgrade and rise 10% with every purchase, tuned to about one unlock per quarter close. Every passive effect works: speed, clicks, slots, issue odds and costs, Risky odds and payouts, sign-off pay, extra raw passings, queue batching and more. The tree opens at each quarter close (and before Start Year 2) and view-only between closes; it carries over between years and resets with a missed year or New Run. Abilities, auto-clickers and the draft, token and perk ends are shown and come in the next update. The top-right row is now Tech tree, Stats and Menu; on a phone the Bonus counter opens the tree. Save format version 4: Build 12 saves keep their bank and start with an empty tree. 146/146 tests.
  - **13.1:** a look update; no rule, number or save changes. Each milestone has a colour (Capacity Engineering blue, Design lime, Permitting pink, Construction amber, Activation teal) on the desktop column headers, the phone stage tabs and the tech tree tabs. The board sheet and every popup have a faint paper grain, and tree unlocks that can't be bought yet are hatched. Choosing Safe or Risky now shows the result on the issue itself: the chosen card stays up and is stamped **APPROVED**, **DENIED** or **FILED**, the outcome that didn't happen dims, and the popup closes after about a second, or at once on any click, tap or key. 149/149 tests.
- **Build 14: Abilities.** Fifteen tech tree triangles now bring an ability with a cooldown in game weeks, three of them equipped at a time: Instant abilities fire from three new dock buttons (a row above the dock on a phone) or keys 1, 2 and 3, even while paused; Pre-Submittal Meeting arms itself for the next Permitting issue; Escalate, Reroute and Emergency Locate appear as a third card on an issue in their milestone; Second Look, Fast Resubmit and Rollback are offered on the result of a roll they cover, which then waits for **Accept result** or the ability. Firing stamps the milestone's column, outlines its targets, adds a chip to the column head and a log line. The tech tree's Abilities button opens a picker (5 × 3 cards and the three slots) where slots change at a quarter close. Five more triangles bring auto-clickers that Follow Up on the oldest active Job in their milestone about once a second of game time. Work an issue adds is tracked per Job and shows as an orange hatched piece on the progress bar (Re-Splice and Rollback remove it). Each week's issue is now planned a week ahead, so Forecast is exact; with issues off every seed plays as in Build 13. The ten draft, token and perk ends come later (after the Build 15 tree rework). Save format version 5: Build 13 saves fill the slots with their owned abilities in purchase order. 162/162 tests.
  - **14.0 follow-up:** stronger abilities with shorter cooldowns (a first balance pass), the issue result waits for **Continue**, the picker's Unequip and Swap in buttons, a dock that never covers the perk hand, columns that line up, log times like the header's, game text that can't be selected, tables that scroll sideways on a phone, and a phone layout that uses the room on tall screens and keeps the badges still when a message shows.
  - **14.0 finish:** one bottom row on a desktop at every width: the perk hand and the dock side by side, two controls (Play/Pause and a speed button that cycles) instead of five, and when the row is tight the ability buttons go compact, the perk cards fan out and the phase button takes a short label. The top bar fits down to 1180px, the year result's Result column shows MET or the shortfall ("−1,418") on one line, and Second Look and Fast Resubmit read shorter on their cards.

## License

Idle PM is free software, licensed under **GPL-3.0-or-later**: you can redistribute and modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License or (at your option) any later version. The full text of version 3 is in [LICENSE](LICENSE).

The fonts in `fonts/` (Space Grotesk and Space Mono) are licensed separately under the SIL Open Font License 1.1; their license texts are `fonts/OFL-SpaceGrotesk.txt` and `fonts/OFL-SpaceMono.txt`.
