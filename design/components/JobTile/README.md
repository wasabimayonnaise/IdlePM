# JobTile

The pressable tile for one Job on the board: the whole tile is the Follow Up button.

Shows, top to bottom:
- the ID (`tile-id`) and the passings (`tile-number`; exact since Build 20)
- the name in full (`job-name`)
- the Job's drawing, one cell per housing (`design/jobs.md`, section 10)
- a progress bar; housing Jobs show one segment per housing
- the hub on the left and one status on the right (NOT DESIGNED, DRAWING, 3 HOUSINGS, BORE +2, MIXED, QUEUE #1)

Everything else (the housing breakdown, permits, issue exposure) goes in the hover tooltip.

States are listed in the README's Job tile table: at rest, pressed, golden, escalation, rework (a Rework is no tile: it moves over the board) and blocked. Width: the column's width on desktop, full width on phone. On press, play the `pressed` transform and float a `pop` number ("−24 min") up from the tile.

The consumer provides the Job data and the press handler. Hover autoclick and Crew Check-In use the same tile.
