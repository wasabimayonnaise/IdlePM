# PopupFrame

The one frame every popup uses: the week report and draft, issues, month and year recaps, the starting perk, stats, history and New Run.

- **Size:** always the same: `popup-w` × `popup-h` (880 × 620) on desktop, centered over a dimmed board. On phone it's full width minus 24px and full height minus the safe areas. Only the body changes, and it scrolls inside the frame.
- **Header:** fixed, `popup-header-h`. A `label` line, the title in `popup-title`, and an optional counter on the right.
- **Body:** KPIs, then the choice cards (for a draft or issue) or content (recaps, stats charts at full body width).
- **Action bar:** fixed, `action-bar-h`, along the bottom.
  - Left: secondary actions (Minimize, Skip draft, Back, Cancel).
  - Then, after a divider, tools (Reroll · 1 token, Upgrade perk · 2 tokens).
  - Right: the one primary action, named for what it does.

**Choice cards:** equal width in a row, with the same layout for perks and Safe/Risky. Selecting one lifts it 6px with a `brand` ring; the primary button confirms. A legendary card uses the gold set.

**Never:** buttons above the cards, a lone button at the bottom of the screen, or a popup that changes size after a choice.
