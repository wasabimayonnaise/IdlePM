# ScorePanel

The month's score, Balatro-style: the raw passings chip + the bonus credit chip = the goal-credit total.

- **Raw chip:** `chip-raw` fill, `chip` text in `on-brand`.
- **Bonus chip:** `chip-bonus` fill. This is the scoring cards' and perks' contribution.
- **Total:** `score-total` in `gold` with a glow. When a week settles it counts up from its old value to the new one over about 1 second, on the visible board: it waits while the week report is open and plays when the report closes (Minimize or Start next week), once per settlement: the raw chip pulses as its part is added (first half), then the bonus chip (second half). The week report's raw passings count up the same way when the report opens. With reduced motion the final values show at once. Display only: the numbers are already final.
- **Bar:** progress toward the month's base goal, a `brand-deep` to `gold` gradient.

Sits top-center on desktop (500px wide) and full width under the clock row on phone. The "plan to stay on pace" line moves into the bar's tooltip.
