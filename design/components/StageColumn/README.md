# StageColumn

One milestone stage on the board: a station badge on the route line, then the stage's active Job tiles stacked in a sunk trough.

Top to bottom:
- **Station badge:** a 52px disc with a `brand` ring and the stage code (CAP, DES, PER, CON, ACT). It sits on the dashed route line that runs across all the badges.
- **Stage name** in `stage`, then one `label` line: slot pips (● used, ○ free), "FULL" when no slot is free, and the milestone's work speed when something changes it ("+10%"; never the game speed).
- **Trough:** `bg-100`, `radius-xl`, `trough` inset. It holds the active Job tiles one per row, then a dashed open slot for each free slot.
- **Queue deck:** at the bottom of the trough. A stacked card showing "QUEUE +N" (dashed "QUEUE EMPTY" when there's none). Pressing it while paused opens the reorder view.

The bottleneck stage (most slot use) gets a `gold` badge ring, `glow-gold` and a gold ring on its trough. On phone, the badges become tabs and one column fills the screen.

The last column, "Cleared this week", uses the same badge (◎) and trough, holding the week total in `bin-total`.
