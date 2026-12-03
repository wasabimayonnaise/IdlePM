# JobTile

The pressable tile for one Job on the board: the whole tile is the Follow Up button.

Shows, top to bottom:
- the ID (`tile-id`) and the passings (`tile-number`), with "est" while the estimate isn't settled
- the name and hub, on one line with an ellipsis (`job-name`)
- a progress bar; housing Jobs show one segment per housing
- one status line: housing pips plus one status (SCOPE PENDING, NO PERMIT, GOLDEN ×3, CREW 3/s, ACTIVATING)

Everything else (the housing breakdown, permits, issue exposure) goes in the hover tooltip.

States are listed in the README's Job tile table: at rest, pressed, golden, escalation, rework (floats over the board, tilted, pulsing) and blocked. Width: the column's width on desktop, full width on phone. On press, play the `pressed` transform and float a `pop` number ("−24 min") up from the tile.

The consumer provides the Job data and the press handler. Hover autoclick and Crew Check-In use the same tile.
