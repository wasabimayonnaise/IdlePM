# ScorePanel

The month's score: this month's **raw passings** (the gold total), the month's **bonus passings** beside it, the goal and the bar. Since Build 12 raw passings are the only score that counts towards a goal; bonus passings never do (they go to the bonus bank, shown in the Bonus counter). There is no chip arithmetic any more (no "raw + bonus = total").

- **Head:** left "Year N · Month" (`label`); right "Goal 4,500 · Year 53,900": the month's base goal, then the year's goal in `ink-dim`.
- **Raw total:** `score-total` in `gold` with a glow, under its label "Raw passings". When a week settles it counts up from its old value to the new one over about 1 second, on the visible board: it waits while the week report is open and plays when the report closes (Minimize or Start next week), once per settlement, and pulses. The week report's raw passings count up the same way when the report opens. With reduced motion the final values show at once. Display only: the numbers are already final.
- **Bonus chip:** this month's bonus passings ("+275"), under its label "Bonus this month". Clearly secondary to the raw total: small (18px desktop, 14px phone) and **outlined**, not filled: a `gold` number on the panel's `bg-100`, inside a 2px `line-100` outline, no glow. These are the Bonus counter's colours (see Counter). It shows "+0" at the start of a month. Never pink: `chip-bonus` is unused and reserved for rework Jobs.
- **Bar:** progress toward the month's base goal in raw passings, a `brand-deep` to `gold` gradient. The "plan to stay on pace" line is in the bar's tooltip.

Sits top-center on desktop (500px wide), and full width under the clock row on phone, where the labels are hidden, the raw total is 24px, and the **Bonus counter** sits at the right end of the number row (raw total, bonus chip, Bonus counter), so the top row keeps its width for the clock block.
