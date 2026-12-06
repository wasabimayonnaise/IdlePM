# PerkCard

A perk shown as a small playing card in the perk hand (bottom-left on desktop; behind the Perks button on phone).

- **Permanent perks:** 74 × 100 on `bg-300`, fanned with small rotations. The ring and the rarity label use the rarity tokens: `rarity-common` grey (no glow), `rarity-uncommon` blue, `rarity-rare` violet (2.5px ring, `rarity-rare-glow`), `rarity-superior` gold (`rarity-superior-glow`, on a gold gradient ground `linear-gradient(160deg, gold-shine, gold-deep)` with the name in `gold`). Labels use the matching `-text` token; each is at least 4.5:1 on its ground (see the Color section of `design-system.md`).
- **Empty permanent slots:** dashed `line-100` outlines.
- **Week-only perks:** 62 × 84 with a `crystal` ring.
- **[FC] month-end scoring cards:** permanent perks, so they sit in the fan like the others: full size (74 × 100) on the normal `bg-300` ground, with a `rarity-scoring` ring and `[FC]` label.

Hovering or focusing a card shows the full perk text and stacking rules in a tooltip. Token pips sit beside the hand (●●○). In popups the same perks appear inside the PopupFrame with the same rarity tokens:

- **Grounds in popups** (and in the phone's perk sheet): `bg-200`, except S on plain `gold-deep` and [FC] on `warn-deep`. The gold gradient and `bg-300` are only for the board's hand (see the table in `design-system.md`).
- **Full card** (opening, draft, Replace's "Taking", Upgrade's preview): one fixed size, 208 × 272. Corner rarity index (repeated upside down), the stage, a technical-drawing window, the name (2 lines at most), the effect (4 lines at most: a longer effect steps down one size first, and only then clamps) and Lasts. The full effect and the Trigger are in its tooltip.
- **Small card** (Replace, Upgrade, the report's Equipped tab): three across in two rows that share the available height (about 250 × 200 at 1440 × 900). Corner letter, stage, name, a thin strip (26px) of the stage's line drawing, and the full effect; one font size down if needed, clamped with the tooltip only as a last resort. Same rarity ring and glow as the full card.
