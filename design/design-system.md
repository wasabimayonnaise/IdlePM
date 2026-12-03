# Idle PM

Neon drafting, played as a game. Idle PM is a browser game about running a network-upgrade pipeline across a fiscal year. It should feel like a game (Balatro's tactile cards and punchy numbers, Mini Motorways' clean route lines), not a dashboard. This system is the reference every screen follows, on desktop and on phones.

Reference boards: the "Round 2 · Game columns" desktop and phone artboards on the **Idle PM look: board mockups** canvas.

## Principles

1. **A playfield, not a form.** The board is the screen. Stats, settings and history live behind buttons and popups, never as panels on the board. Testing panels (Run, autosave and backup; Stage settings) are not part of the game look.
2. **The whole thing is the button.** A Job tile is pressed directly: there is no separate Follow Up button. Anything pressable has the `press` lip and collapses to `pressed` while held.
3. **Color is a reward.** The ground is dark violet. Saturated color is saved for moments that pay out: `gold` (golden Jobs, big totals, surplus), `crystal` (crystals), `boss` (escalations), `rework` (reworks), `warn` (issues and failed rolls), `success` (Risky rolls that succeed). If something is gold and isn't worth something, it's wrong.
4. **Numbers are the hero.** Passings, totals and score chips are big Space Mono numerals. Labels are small, uppercase and quiet.
5. **Drafting-table details.** A faint grid on the ground, a dashed route line joining the stages, station badges like CAD nodes, dashed outlines for empty slots. Keep them as texture; they never compete with the numbers.
6. **Juice on every payoff.** Pops (`−24 min`, `+224`), glows and a quick press are what make clicking feel good. Effects stay readable: a pop lasts under a second and never covers the tile it came from for long.

## Color

One dark theme. Surfaces climb from `bg-000` (ground) through `bg-100` (panels, troughs) and `bg-300` (tiles) to `bg-400` (buttons). Text is `ink`, `ink-muted` for names and descriptions, and `ink-dim` for labels.

`brand` violet is the interface's own color: progress fills, the selected stage, the active speed and the primary button. Text on any bright fill uses `on-brand`.

Reward and alert colors each have a `-deep` ground and a `-light` text partner. Use them as a set, for example a golden tile is `gold-deep` ground, `gold` ring and glow, `gold` number and `gold-light` small text.

Issue results are colored by outcome: `success` / `success-deep` only for Risky rolls that succeed, `warn` / `warn-deep` for rolls that fail, and `brand` for Safe choices. `success` is never used for anything else.

Status text on tiles: `alert-text` for blockers (No permit, Permits not reviewed), `scope-text` for Scope pending, `crystal-light` for Crew Check-In.

Score panel chips: `chip-raw` (blue) + `chip-bonus` (red) = gold total, the way Balatro shows chips × mult.

## Type

Two Google fonts: **Space Grotesk** (`display`) for words and **Space Mono** (`mono`) for every number, ID and label. Load: `https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap`.

Every number uses `mono`. Labels are `label`: 10px uppercase with 0.1em tracking in `ink-dim`. A Job tile has only one line of words, its name (`job-name`), cut with an ellipsis.

## Shape and depth

Everything is rounded: tiles `radius-lg`, panels `radius-xl`, the score panel and popups `radius-2xl`, bars and pips `radius-pill`. Depth comes from the `press` lip (a dark bottom inset) instead of drop shadows. Glows (`glow-*`) are only for reward and alert states and the selected or primary thing.

## Desktop board (1440 × 900 reference)

- **Top-left:** the clock HUD. A ring counting down the week, the month in `month`, and "Week 2 of 4 · Tue 14:20".
- **Top-center:** the score panel. Raw chip + bonus chip = goal-credit total, with a progress bar toward the month's base goal.
- **Top-right:** the Surplus and Crystals counters, then the Tech tree and Stats buttons.
- **Under the clock:** the issue toast, when there is one.
- **Middle:** six columns: Capacity Engineering, Design, Permitting, Construction, Activation, Cleared this week. Each stage column has a station badge on the dashed route line, the stage name, slot pips and a speed label. Under them sits a sunk trough with that stage's Job tiles stacked one per row, then dashed open slots, then the queue as a stacked deck ("QUEUE +3"). The bottleneck stage's badge and trough get a gold ring.
- **Cleared this week:** the last column. The week's raw total in `bin-total`, one block per cleared Job (crystal drops glow), and "Settles Friday".
- **Bottom-left:** the perk hand. Permanent perks as fanned cards, dashed empty slots, the token pips, then the week-only and [FC] month-end cards, which are smaller.
- **Bottom-right:** the control dock. Pause, four speed steps (▶ to ▶▶▶▶) and the primary phase button ("Start March Week 3", or dashed "Week running…" while the week runs).
- **Floating:** rework Jobs float over the board, tilted, with a pulsing `rework` glow.

## Phone board (390 × 844 reference)

The same parts, stacked vertically:

1. Top row: the clock ring, month and week, then the Surplus and Crystals counters.
2. The score panel, smaller.
3. Station badges on the route line, used as tabs. The selected stage is filled `brand` and slightly enlarged. Each badge has a count bubble.
4. One stage column filling the screen, with its tiles full width.
5. The bottom dock: Pause, a single speed button that cycles, a Perks button (opens the hand) and the primary phase button.

Tap targets are at least `touch-min`.

## Popups

- **One frame.** Every popup uses the same frame, size and position: `popup-w` × `popup-h`, centered, `radius-2xl`, `line-300` border. Only the body changes, and it scrolls inside the frame if it's too tall.
- **Fixed header:** `popup-header-h` tall. A small `label` line on top (for example "Week report · draft"), the title in `popup-title`, and an optional counter on the right (Tokens 2/3).
- **Fixed action bar:** `action-bar-h` tall, along the bottom, the same in every popup. Secondary actions sit on the left (Minimize, Skip draft, Back, Cancel). Tools follow after a divider (Reroll · 1 token, Upgrade perk · 2 tokens). The one primary action sits on the right in `brand` with `glow-brand`, named for what it does ("Take Critical Path II", "Continue to April").
- **Choice cards:** draft perks and Safe/Risky issue choices are laid out the same way everywhere: equal-width cards in a row, each with a rarity or odds label, a name and a description. Picking a card selects it (brand ring, lifted 6px). The primary button then confirms it. A card may keep a small "Take" button for one-click play.
- **Nothing outside the frame:** never put buttons above the cards or alone at the bottom of the screen.

## Job tile states

| State | Look |
| --- | --- |
| At rest | `bg-300`, `line-200` 1px ring, `press` lip |
| Hover / Crew Check-In under the pointer | `brand-light` ring; autoclick rate shown in the status line |
| Pressed | `pressed` lip, translateY(3px) scale(.97), `brand-light` 2px ring + `glow-brand`, a `pop` floats up |
| Golden | `gold-deep` ground, `gold` 2px ring + `glow-gold`, gold number, "GOLDEN ×3" |
| Escalation | `boss-deep` ground, `boss` 3px ring + `glow-boss`, ESCALATION badge, bigger number, HP bar (12px) |
| Rework (floats) | `rework-deep` ground, `rework` ring + pulsing `glow-rework`, countdown, a pip per click left |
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
- Reward states never rely on color alone: golden says "GOLDEN ×3", escalation says "ESCALATION", rework says "REWORK" with a countdown.
