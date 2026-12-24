# Holding and robot helpers (Build 22)

Numbers are marked *(Balance)*. Click by hand, then hold, then robots: that is the order the player should grow through.

## 1. Holding

- A press that stays down on a working Job goes on clicking it. The press itself counts as one normal click when it lands, as now. After 0.3 seconds the held clicks start.
- **Held clicks only do work.** They never take HP from an Escalation, never raise a Golden Job's multiplier, never hit a Rework and never fill the "Bring in a Job" pad. On an Escalation without HP left, or a Golden Job at its full multiplier, they speed the Job up like any other.
- This also covers perks that pass a click on to other Jobs (Redline Party): a held click passed on does work only.
- A held click is otherwise the player's own click, with the same worth and the same bonuses.
- It works in every milestone, from one unlock.
- One hold at a time. The hold belongs to the Job, not to the spot on the screen: if tiles move, it stays with its Job.
- It ends when the finger or button is let go, a finger moves more than 24 px (so swiping and scrolling still work), a popup opens, the week ends, or the window loses focus. While paused it waits.
- The held tile has a white outline.
- Keyboard: holding Space or Enter on a working Job does the same, at the same speed. Without the unlock, a held key counts once. Check this: a browser may repeat the click of a held Enter key by itself.
- Without the unlock nothing changes: a held press is one click.

## 2. The unlocks

Tech tree, Construction, Crews line: a split right after Foreman Calls, drawn like the other splits.

| Unlock | Shape | Levels | Effect |
| --- | --- | --- | --- |
| Steady Hand | square | 4, never more (`maxLevel`) | Hold to click 2, 3, 4, then 5 times a second *(Balance)* |
| Next in Line | end | 1 | When the Job you are holding leaves the milestone, your hold moves on to the next working Job there |

Without Next in Line, the hold ends with its Job. Normal prices for their positions.

## 3. Details on phones

- Working tiles get a small round "i" beside the Job number on touch screens (`pointer: coarse`), with a 44 px touch area. It opens the details that a long press opens today. It never counts as a click.
- A long press on a working tile still opens the details until Steady Hand is owned. After that it holds. Queued tiles keep the long press.

## 4. Robots

One robot per milestone: Tally (Capacity Engineering), Dot (Design), Stamp (Permitting), Rivet (Construction), Blink (Activation). The names appear in the milestone's auto-clicker upgrade text and nowhere else on the board.

- **When:** a robot sits on every Job the milestone's automatic clicks land on now (`autoTargets`), so it follows the oldest Job, the oldest two, or all. Crew Check-In alone brings Rivet out. Never on a Rework.
- **Swing:** one swing for each automatic click that lands, not a loop. At high rates a new swing replaces the one before.
- **Look:** from the Job, the same in every milestone: face, shade of the milestone colour, accessory (scarf, bow tie, headphones, flower or none). Jobs over 250 passings get the determined face.
- **Gear:** only once Design has found the lines, never before: a headlamp when any housing is underground or both, a harness on some fully aerial Jobs.
- **Size:** always 46 px, everywhere.
- **Spots:** from the Job and the milestone, kept while the spot still fits, and never the same spot on two neighbouring tiles:
  - sitting on the top edge, legs over it
  - peeking over the top edge from behind
  - standing on the first tile
  - standing on the drawing's ground line, when at most one housing is known and the name is short enough
  - walking up the right side (in Capacity Engineering also the left)
  - hanging upside down from the bottom edge, when an open slot is below
  - on phones only: sitting, peeking (not on the first tile) and the ground line
- A robot never covers the Job number, the passings, the "i", or its own tile's hub and status. An antenna or hat may touch the foot of the tile above.
- **Numbers:** the time-off number of an automatic click is small and starts beside the robot's tool. It never lies over a robot. Reveal floats ("3 housings") are drawn above robots and must stay readable.
- They are decoration: hidden from screen readers, and presses go through them.
- **Low motion:** no movement at all, Blink's bulb stays lit.
- Idle leg swings and blinks stop while the game is paused or the tab is hidden.

## 5. Stats

Count held clicks apart from hand clicks and automatic clicks. "Most clicks in a second" counts hand clicks only.

## As built (22.0)

- The spots are chosen for a whole column at once (`column` in `src/robots.js`), from each tile's real size and words, so neighbours never share one; a robot stays while its spot fits.
- Upside down, the feet stand exactly on the tile's lower edge and the robot keeps clear of the open slot's words, so it needs a column of about 170 px or more.
- On the left side in Capacity Engineering it needs 34 px beside the tile, so there is none on narrow desktops.
- A phone's tile can have its top row full (320 wide, a returned Job, the "i" and the grip). Then the robot stands over the drawing, even with two or more housings, rather than over words that must stay readable.
- A swing is drawn in a few poses, not on every frame: at the highest rate all 15 robots strike at the same moment.
