# Counter

A currency counter. The mockups call the first one "Surplus"; since Build 12 it is the **Bonus counter**.

- **Bonus** (the Surplus counter in the mockups): the bonus passings bank, which carries over from year to year and never counts towards a goal. A `gold` number on `bg-100` inside a 2px `line-100` outline (`radius-xl`). Its tooltip says where bonus passings come from (sign-off and Fiscal Close cards, and the month-end payout: raw passings over the month's base goal). It pulses when the bank grows.
  - **Desktop:** a slim full-width row (36px) above Tech tree, Stats and Menu, label left, number (20px, a soft gold glow) right, so the top-right group keeps its width and the general notes hang to its left.
  - **Phone:** a small stacked pill (label 9px over a 15px number) at the right end of the score panel's number row, not in the top row: the top row is the clock block, Stats and Menu.
  - The score panel's "Bonus this month" chip uses the same colours.
  - **Since Build 13** it opens the tech tree (click, or Enter / Space when focused; the cursor is a pointer), where bonus passings are spent. On a phone it is the only way in; on desktop the Tech tree button beside Stats and Menu opens it too.
- **Crystals:** the prestige currency (not built yet). `crystal` number with a glow on `crystal-deep`. A crystal drop flies from its tile into this counter, which then pulses.
