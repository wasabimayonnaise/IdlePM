# Idle PM design reference (for Claude Code)

This folder is the visual direction for Idle PM's restyle. It was designed in claude.ai chat from mockups the user picked: the "Game columns" boards, built on the "Neon drafting" look. Use it as the **basis** for the restyle, not a pixel-exact spec.

## What's here

| Path | What |
| --- | --- |
| `design-system.md` | The brand book: principles, color and type rules, desktop and phone layouts, popup and action-bar rules, Job tile states. **Read this first.** |
| `tokens.json` / `tokens.css` | Every color, type style, spacing step, radius, shadow and layout size, with a usage note on each. `tokens.css` is generated from `tokens.json`; use its CSS custom properties rather than hard-coding values. |
| `components/<Name>/README.md` | Guidelines for each part: JobTile, StageColumn, ScorePanel, PerkCard, Button, ClockRing, Counter, IssueToast, PopupFrame. |
| `components/<Name>/preview.html` | A static picture of that part in its states. Open it directly in a browser; it loads `../../tokens.css`. |
| `boards/game-columns-desktop.html` | The chosen desktop board mockup (1440 × 900). |
| `boards/game-columns-phone.html` | The earlier phone board mockup (390 × 844); the `phone-*` pages below replace it where they differ. |
| `boards/drafted-sheet-desktop.html` | The approved "Drafted sheet" desktop board (1440 × 900): the board as a hand-drafted technical drawing sheet under the rounded, glowing pieces (frames, construction lines, dimensions, general notes, title block). See "Drafted sheet" in `design-system.md`. Plain HTML like the other boards (fonts from Google Fonts); open it directly in a browser. |
| `boards/popup-report-draft.html` | The approved popup reference: the week report with its draft, in the drafted-sheet frame. Perk choice cards as playing cards (corner rarity index, stage, technical-drawing window, name, effect, Trigger and Lasts), select-then-confirm with a "Selected" tab, and the action bar. Plain HTML, fonts from Google Fonts. |
| `boards/popup-issue.html` | The approved issue popup reference: Safe and Risky cards with badge, odds bar and outcome percentages, in the same frame. |
| `economy.md` | Economy design: currencies, tech tree, cards, Risky; reference for Build 12 and later. |
| `tech-tree.md` | The tech tree as built (Build 15.0: rules, the tree screen and maps on desktop and phone, saves from Build 14, costs). Earlier: Build 13 tech tree spec: shapes are levels, the shape pattern, splits that never re-join, line colours and names, player-facing words, the tree screen (desktop and phone), what Build 13 includes and defers; with notes on how Build 13 applied it. |
| `tree-v2.md` | The Build 15.0 tree rework spec from the design chat, kept as written (four lines, line D, caps by shape, node and end levels, the ten ends' levels in section 3). How it was applied is in `tech-tree.md`. |
| `abilities.md` | Build 14 abilities and auto-clickers spec, with the decisions as built. |
| `phone.md` | The phone spec (restyle phase 3): board, perk hand, popups at 390 × 844, what stays as on desktop, and the phase 3 checklist. **Read it before any phone work.** |
| `boards/phone-board.html` | The approved phone board (390 × 844): one stage column, stage tabs on the route line, dock, one-line title block. Plain HTML, fonts from Google Fonts. |
| `boards/phone-perks.html` | The approved phone perk hand: a bottom sheet over the dimmed board, six slots in a 3 × 2 grid, the selected card's details below. |
| `boards/phone-draft.html` | The approved phone popup: the week report with its draft at full width, tabs, three cards in one row, a details box, a two-row action bar. |
| `boards/R7-Colours.dc.html`, `boards/R7-Texture.dc.html`, `boards/R7-Result-Ability.dc.html` | Release 13.1 references (design chat, Dec 6, 2026): the milestone colours, the three textures, and the issue result with its stamp. Markup references only: they load a `support.js` from the design tool that is not included, so read them rather than open them. See "Milestone colours", "Textures" and "Result stamp" in `design-system.md`. |
| `boards/R10-Corners.dc.html`, `boards/R10-Corners-CD.dc.html` | Release 16.1 references (design chat, Round 10): the corner options considered, and the chosen ones (C and D): chamfered cards drawn as 8 separate lines, the drafting mark kit, buttons with two cut corners. Markup references only (read them rather than open them). See "Corners" in `design-system.md`; where a board and the game differ, the game wins. |
| `projects-and-pms.md` | Release 25.0: Project lengths and the permanent record (as built: section 7). Release 26.0: PMs, part one (section 8). The other seven PMs (26.1) and the achievements (27.0) are **not built** yet. Its mockup is not in the repository. |
| `issues-v2.md` | Release 18.0: how issues work (the weekly plan, effects, Risky, send-backs, covered issues, rounding) and the full list of 84. |
| `jobs.md` | Release 20.0: how a year's Jobs are made, what each milestone uncovers, the tile's drawing, Small and Big Jobs, with every number. |
| `special-jobs.md` | Release 19.0: how Special Jobs work (Escalations, Golden Jobs, Reworks), the longer week and the three speeds, with every number. |
| `career-design/` | Working files of the career roadmap: `career.md` (Crystals and the Career tree, **not built**), `special-jobs-v3.md` (the working spec `special-jobs.md` replaced) and `playable/`, the mockups to open in a browser. |
| `start-screen.md`, `boards/start-screen-desktop.dc.html`, `boards/start-screen-phone.dc.html` | Release 17.1: the start screen spec as built (size, intro, the drawn "Idle PM" lettering, the looping plant map, the panels, where the game differs from the boards), and the two design-canvas boards it was ported from, copied unchanged (updated for 17.1b: the cul-de-sacs redrawn like subdivision plans). Markup references (the canvas wrapper's `support.js` is not included): read them rather than open them. |

**Since Build 12** the score panel shows the month's raw passings as the gold total and this month's bonus passings as a small outlined chip, and the mockups' Surplus counter is the Bonus counter (the bonus passings bank). The `boards/` mockups still draw the older panel (blue raw chip + pink bonus chip = total); where they differ, `components/ScorePanel` and `components/Counter` win.

## How to use it

1. **Adapt, don't copy.** The mockups were drawn without the real code. You know what the game actually tracks and renders, so map the design onto the real data and screens. Where the mockup and the game disagree about what exists, the game wins, and you report the difference.
2. **Keep the card content and its presentation.** The user likes the information on the Job tiles and how it's laid out:
   - the ID and the big passings number on top
   - the name and hub on one line
   - a progress bar (one segment per housing)
   - one short status line (scope pending, no permit, golden, crew check-in)

   Everything else that's on today's cards (the housing scope and passings breakdown, the full tag list) moves into a hover/focus tooltip. Present real fields the same way, even where they differ from the mockup's.
3. **The whole Job tile is the Follow Up control.** There is no separate "Click to follow up" button or label; the tile is a real `<button>`. Hover autoclick and Crew Check-In act on the tile.
4. **Placeholders in the mockups:** all names, hubs, numbers and perk names are invented. Crystals and crystal drops belong to the planned economy and do **not** exist yet (Escalations, Golden Jobs and Reworks do, since 19.0). Leave space for them in the layout where it's cheap, but don't build their game logic during the restyle.
5. **Testing panels are not part of the game look.** "Run, autosave and backup" and "Stage settings (slots / speed) and seeds" stay available for testing, but move them out of the board, for example behind a small dev/settings button or into a popup. Don't style them as board panels.
6. **Popups follow the PopupFrame rules exactly.**
   - Every popup is the same size and position, with a fixed header and a fixed action bar at the bottom.
   - In the action bar: secondary actions on the left, tools after a divider, and one primary action on the right.
   - Choice cards are laid out identically everywhere.
   - These rules are decided; don't change them.
7. **Fonts:** Space Grotesk and Space Mono come from Google Fonts. If the game must stay fully offline, bundle the font files locally instead (both are under the SIL Open Font License) and say so in your summary.
8. **When you deviate, say so.** Each summary should list where you adapted the design and why.
