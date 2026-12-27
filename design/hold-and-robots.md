# Holding and robot helpers (Build 22)

Numbers are marked *(Balance)*. Click by hand, then hold, then robots: that is the order the player should grow through.

## 1. Holding

- A press that stays down on a working Job goes on clicking it. The press itself counts as one normal click when it lands, as now. After 0.3 seconds the held clicks start.
- **A held click is worth half a click** *(Balance: `config.hold.heldClickWorth`, 0.5)*. It takes off half the work time a real click would at that moment, after everything that boosts clicks. The first press is a real click and counts in full. Real clicks and automatic clicks are unchanged.
- **Held clicks only speed up the Job.** They never take HP from an Escalation, never raise a Golden Job's multiplier, never hit a Rework and never fill the "Bring in a Job" pad. On an Escalation without HP left, or a Golden Job at its full multiplier, they speed the Job up like any other.
- This also covers perks that pass a click on to other Jobs (Redline Party): a held click passed on only speeds those Jobs up, by half a click too.
- **Speed Dial** pays half for a held click too: two held clicks pay what one real click pays. Only whole passings are shown and banked; a half waits for the next held click that completes it. The first press pays in full, and the cap of 200 a week stays.
- A held click is otherwise the player's own click, with the same bonuses.
- **Its number** shows the work time really taken off, so about half of a real click's. The numbers of a hold rise inside the held tile, between the Job's name and its bottom row, in up to three lanes. They never overlap each other and never reach the milestone's name or status line, at 5 a second too. Automatic clicks' numbers that would cross them are left out; their robot still swings.
- It works in every milestone, from one unlock.
- One hold at a time. The hold belongs to the Job, not to the spot on the screen: if tiles move, it stays with its Job.
- It ends when the finger or button is let go, a finger moves more than 24 px (so swiping and scrolling still work), a popup opens, the week ends, or the window loses focus. While paused it waits.
- The held tile has a white outline.
- Keyboard: holding Space or Enter on a working Job does the same, at the same speed. Without the unlock, a held key counts once. Check this: a browser may repeat the click of a held Enter key by itself.
- Without the unlock nothing changes: a held press is one click.

## 2. The unlocks

Tech tree, Construction, Dispatch line: a split right after Check-In Radio, drawn like the other splits *(23.0; in 22.0 on the Crews line, after Foreman Calls)*. Steady Hand needs Laydown Yard and Check-In Radio. Whoever bought it at its old place keeps it, with or without Check-In Radio.

| Unlock | Shape | Levels | Effect |
| --- | --- | --- | --- |
| Steady Hand | square | 4, never more (`maxLevel`) | Hold to click 2, 3, 4, then 5 times a second *(Balance)*; a held click counts for half a click |
| Next in Line | end | 1 | When the Job you are holding leaves the milestone, your hold moves on to the next working Job there |

Without Next in Line, the hold ends with its Job. Steady Hand has the normal prices for its position; Next in Line, a comfort upgrade, one fixed price (always 2,500, `tree-v2.md`).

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
- **No part of a robot touches any text** on any tile or in the milestone's heading, counting hats, antennas, tools and the whole swing. It also keeps off the "i" and the heading's stopwatch.
- **No part is cut off**, by the next column, the edge of the board or the top of a phone's column. A robot moves a few px, or takes another spot; it never gets smaller.
- **Numbers:** the time-off number of an automatic click is small and starts beside the robot's tool. It never lies over a robot. Reveal floats ("3 housings") are drawn above robots and must stay readable.
- They are decoration: hidden from screen readers, and presses go through them.
- **Low motion:** no movement at all, Blink's bulb stays lit.
- Idle leg swings and blinks stop while the game is paused or the tab is hidden.

## 5. Stats

Count held clicks apart from hand clicks and automatic clicks. "Most clicks in a second" counts hand clicks only. The record "Most Follow Ups in a game" leaves held clicks out *(23.0)*; a hold's first press is a real click and counts. A game saved before keeps the number it was saved with.

## As built (22.0)

- `covers` in `src/robots.js` holds the room each robot takes in each spot, its swing and widest gear included; the browser flow `robot-outline` checks it against what is really drawn. `spots` keeps that room off every text in reach.
- The spots are chosen for a whole column at once (`column` in `src/robots.js`), from each tile's real size and words, so neighbours never share one; a robot stays while its spot fits.
- Upside down, the feet stand exactly on the tile's lower edge and the robot keeps clear of the open slot's words, so it needs a column of about 170 px or more.
- On the left side in Capacity Engineering it needs 34 px beside the tile, so there is none on narrow desktops.
- A phone's tile can have its top row full (320 wide, a returned Job, the "i" and the grip). Then the robot stands over the drawing, even with two or more housings, rather than over words that must stay readable.
- A swing is drawn in a few poses, not on every frame: at the highest rate all 15 robots strike at the same moment.
