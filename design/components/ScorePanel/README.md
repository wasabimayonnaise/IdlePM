# ScorePanel

The month's score, Balatro-style: the raw passings chip + the bonus credit chip = the goal-credit total.

- **Raw chip:** `chip-raw` fill, `chip` text in `on-brand`.
- **Bonus chip:** `chip-bonus` fill. This is the scoring cards' and perks' contribution.
- **Total:** `score-total` in `gold` with a glow. Animate it counting up when a week settles.
- **Bar:** progress toward the month's base goal, a `brand-deep` to `gold` gradient.

Sits top-center on desktop (500px wide) and full width under the clock row on phone. The "plan to stay on pace" line moves into the bar's tooltip.
