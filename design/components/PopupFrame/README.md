# PopupFrame

The one frame every popup uses: the week report and draft, Upgrade, Replace, week ready, issues, the year recap, the starting perk, the start screen, New Run, every confirmation, Stats, Game history and the Menu. It is drawn as a drafted-sheet frame like the board panels (see `../../boards/popup-report-draft.html`).

- **Size:** always the same: `popup-w` × `popup-h` (880 × 620) on desktop, centered over a dimmed board. On phone it's full width minus 24px and full height minus 24px. Only the body changes. A choice popup (starting perk, draft, Upgrade, Replace, issue, week ready, year closed, start, New Run, confirmations) fits with no scrolling at 1440 × 900; only Stats, Game history, the Menu's long panels and a report's Settlement / Breakdown views scroll, inside their own panel.
- **Header:** fixed, `popup-header-h`. A `label` line, the title in `popup-title`, then an optional counter on the right. Tabs (Stats, history, Menu, and the report's **Report · Equipped n/6 · Settlement** or **Report · Breakdown**) sit at the top of the body, drafted the same way, the active tab underlined. A report tab other than Report swaps the body in the same frame; the action bar's left side then shows **Back to report** (Escape too) and the primary stays what it was. Clicking the active tab does nothing.
- **Body:** the month banner (Week 4), a slim strip with the week's numbers on one line, then the choice cards (for a draft or issue) or content (recaps, stats charts at full body width).
- **Action bar:** fixed, `action-bar-h`, along the bottom.
  - Left: secondary actions (Minimize, Skip draft, Back, Cancel).
  - Then, after a divider, tools (Reroll · 1 token, Upgrade perk · 2 tokens).
  - Right: the one primary action, named for what it does.

**Choice cards:** playing cards in a row (see `design-system.md`, Popups). Nothing is selected on open and the primary is disabled. Selecting one lifts it 10px with a "Selected" tab and dims the others; the primary names the choice and confirms it. Enter on the selected card takes it at once; a double click only selects. A superior card uses the gold set.

**Escape** triggers Minimize, Back, Cancel or Close where one exists, never during an issue.

**Never:** buttons above the cards, a lone button at the bottom of the screen, or a popup that changes size after a choice.
