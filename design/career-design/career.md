# Crystals and the Career tree: design

Status: designed in chat, Dec 22, 2026. **Not built.** It is roadmap step 6. Don't build any of it during Special Jobs. Numbers marked *(Balance)* are starting values.

**The look** is in `playable/`: open `playable/index.html` in a browser and choose **Crystals** or **Career tree**. The Crystals are in `playable/crystals.js`, the tree in `playable/career.html`. Copy the look, shapes, colours and timing, not the code structure. Where the mockup and this file differ on rules, this file wins.

## 1. Crystals

**What they are:** the rare currency that lasts a whole career. They buy permanent unlocks, across every Project.

**Drops**, about 35 in a good year *(Balance)*:

| Source | Crystals |
| --- | --- |
| A normal Job clears | 1, about 1 time in 30 |
| An Escalation is beaten in time | 3 |
| A Rework is cleared | 1 |
| A Golden Job clears at ×3 | 1 |

**Collecting**
- A Crystal pops out of the Job, bounces, and settles on the ground along the bottom of the board.
- One click or tap collects it. It never fades and can't be lost. Any left on the board are collected by themselves when the week ends.
- Auto-clickers don't collect them.
- On a phone they land clear of every button, and one tap also collects any others right beside it.
- The board's counter is only the Crystal icon and the number, with no word. Screen readers still hear "N Crystals".

**Missing the year:** the player keeps **half of that year's Crystals, rounded up**. Passing the year keeps them all. Crystals from earlier years are never touched.

**Look**
- A small, real 3D gem: pointed at the top and the bottom, tall and slim, straight-cut facets, thin white edges.
- Prismatic: each facet runs through part of the spectrum, and the colours slide as it turns.
- It throws rainbow light: fans that sweep round as it spins, and a rainbow pool on the ground. The light stops at the ground and never covers cards or buttons.
- Reduced motion: no bouncing, spinning or sparkles. It keeps its colours and a still light.

## 2. The Career tree

- Its own **Career** screen, opened from the start screen or between years, never in the middle of a week.
- The tech tree is drawn as coax. **The Career tree is drawn as fiber.** One cable opens into **12 strands in the standard colour order**. Each strand is a theme with **3 unlocks**.
- No levels and no boosters. Every unlock is bought once and lasts forever.
- **An unlock stays hidden until the one before it is bought.** A new player sees 12 names and 12 first unlocks. If testers seem lost, add a faint empty outline for the next one.
- Prices are 5, 15 and 40, except Second chance at 10, 25 and 60. The whole tree costs **755 Crystals**, about 21 good years *(Balance)*.
- **PMs unlock through achievements and Areas by beating the Area before.** Neither is ever sold for Crystals.
- Game history notes which unlocks a run had, so records stay fair.

| Strand | Colour | 1st | 2nd | 3rd |
| --- | --- | --- | --- | --- |
| **Head start** | Blue | **Welcome Kit** (5): The first tech tree unlock on every map is free in each new Project. | **Deep Pockets** (15): Start every year with 2 extra tokens. | **Dream Team** (40): Take two opening perks each year instead of one. |
| **Automation** | Orange | **Night Shift** (5): Start every Project with one auto-clicker running, in a milestone you choose. | **Full Staff** (15): Start every Project with all five auto-clickers running. | **Round the Clock** (40): Auto-clickers do double the work. |
| **Crew** | Green | **Extra Desk** (5): +1 slot for good, in Capacity Engineering or Design. You choose. | **Field Office** (15): +1 slot for good, in Permitting or Activation. You choose. | **Third Shift** (40): +1 Construction slot for good. |
| **Boss hunter** | Brown | **Trophy** (5): Beating an Escalation also pays 1 token. | **Spoils** (15): Beating an Escalation also lets you pick a Rare card. | **Weak Points** (40): Your hits do double damage to Escalations. |
| **Weather Desk** | Slate | **Long Forecast** (5): Always see the next two weeks of issues. | **Rain Check** (15): Cancel one issue each quarter. | **Clear Skies** (40): Issues happen a quarter less often. |
| **Memory** | White | **Good Notes** (5): From Year 2 on, choose from 5 opening perks. | **Keepsake** (15): Keep one perk card from year to year. | **Old Friends** (40): Keep two perk cards from year to year. |
| **Second chance** | Red | **Grace Period** (10): Missing the year goal by 5% or less still counts as a pass. | **Second Wind** (25): Once per Project, a missed year does not end it. | **Comeback** (60): After a Second Wind, the next goal does not go up. |
| **Gravedigger** | Black (drawn dark violet-grey, so it shows) | **Steady Hands** (5): Reworks give you 5 more seconds. | **Grave Goods** (15): A cleared Rework pays its passings again as bonus passings. | **Helping Hands** (40): Clearing a Rework also finishes your oldest Construction housing. |
| **Midas** | Yellow | **Gold Rush** (5): Two more Golden Jobs every year. | **Fool’s Gold** (15): Golden Jobs can reach ×4. | **Solid Gold** (40): Golden Jobs can reach ×5. |
| **New cards** | Violet | **Field Notes** (5): Adds 5 new Uncommon cards to the drafts. | **Trade Secrets** (15): Adds 5 new Rare cards to the drafts. | **Legends** (40): Adds 3 new Superior cards to the drafts. |
| **Toolbelt** | Rose | **Quick Hands** (5): Abilities are ready again 15% sooner. | **Extra Pocket** (15): A 4th ability slot. | **Encore** (40): Once a quarter, make a used ability ready again at once. |
| **Prospector** | Aqua | **Keen Eye** (5): Normal Jobs drop Crystals a quarter more often. | **Rich Vein** (15): Escalations drop 5 Crystals instead of 3. | **Motherlode** (40): Every year you pass pays 10 extra Crystals. |

**Rules to settle when it is built**
- Fool's Gold and Solid Gold change how much a Golden Job can pay. In the Special Jobs rules an Escalation should stay the best payout, so its bonus may need to grow too.
- Good Notes shows 5 opening perks; check it against the tech tree's extra draft choices.
- Third Shift and Second Wind change the game most. Test them first.
- The new cards themselves (5 Uncommon, 5 Rare, 3 Superior) aren't designed.

## 3. Looks

- A second bundle further down the same screen, with its own cable and **6 strands**: looks only, no effect on play.
- Same rules: 3 per strand, each hidden until the one before is bought. Prices are 3, 5 and 15, 138 in all.
- A bought look can be used or put away at any time.

| Strand | Colour | 1st | 2nd | 3rd |
| --- | --- | --- | --- | --- |
| **Sheath** | Blue | **Safety Orange** (3): An orange cable sheath. | **Aqua** (5): An aqua cable sheath. | **Prismatic** (15): A cable sheath that shifts through every colour. |
| **Board lines** | Orange | **Blueprint** (3): Your board is drawn in blueprint blue. | **Amber** (5): Your board is drawn in warm amber. | **Rainbow** (15): Your board’s lines slowly change colour. |
| **Crystals** | Green | **Long Cut** (3): Crystals are cut tall and thin. | **Star Cut** (5): Crystals are cut like stars. | **Black Crystal** (15): Dark Crystals that throw even brighter light. |
| **Hits** | Brown | **Sawdust** (3): Clicks throw sawdust. | **Confetti** (5): Clicks throw paper confetti. | **Lightning** (15): Clicks crackle with lightning. |
| **Stamps** | Slate | **Red Ink** (3): Stamps land in red ink. | **Gold Foil** (5): Stamps land in gold foil. | **Neon** (15): Stamps light up like a sign. |
| **Perk cards** | White | **Linen** (3): Perk cards get a woven texture. | **Foil** (5): Perk cards catch the light. | **Holographic** (15): Perk cards shimmer in every colour. |

## 4. How the tree is drawn

- **The cable:** a plain round sheath with a clean cut, coming in from the left edge (from the top on a phone). Its cut end faces the player: a whole ring with the dark inside showing. Yellow yarn comes out all round a tube, which runs from deep inside the sheath to its own open end, also facing the player. The tube is blue on the main cable and orange on the looks cable.
- **Decided against:** peeled-back sheath strips, words on the cable, and a cable joining the two bundles.
- **The fibers** come out from inside the tube and fan out in one smooth curve each. On a phone they run down the left edge and peel off into rows.
- **Light:** a strand is dim until its first unlock is bought. Then it lights along its whole length, brighter with each unlock, and small rainbow pulses run along it. The end throws a **still** fan of prismatic light that grows with each unlock. The fibers' light never falls on the tube.
- **Unlocks** are drawn in the Crystal's shape: outlined in the strand's colour when they can be bought, prismatic when owned.
- Selecting an unlock shows its name, effect and price in a bar at the bottom, with one button to buy it.
- Player text never uses "splitter", "tap", "node" or other plant words. "Strand" and "sheath" are fine.
- Reduced motion: the pulses stay still.

## 5. Still open

- Whether any of the 36 unlocks should change.
- Whether about 21 good years for the whole tree is right.
- How goals grow from year to year once players have permanent unlocks.
