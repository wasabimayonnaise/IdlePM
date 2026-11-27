Fiscal Close | Build 5: Seasonal goals and year-end win

Extract the full ZIP into a new folder and double-click index.html in Chrome
or Edge. No server, install, or VS Code needed. Open tests.html for tests.

The free permanent slot allocation is gone. Base stage slots and capacity
perks are unchanged. Friday reports and their minimize/reopen controls stay.

Jan to Dec base goals: 3100, 3800, 4200, 4600, 5000, 5350, 5600, 5450, 4850,
4400, 3900, 3650. These editable first-pass values sum to 53,900 raw passings.

There are two distinct measures:
- Monthly result: goal credit versus the fixed base goal. Raw passings must
  still strictly beat that base goal to earn a draft token.
- Annual plan: raw passings only. The raw catch-up target is the base goal
  plus cumulative prior underdelivery (or minus prior surplus, floored at
  zero). The same shortfall is never charged twice and never raises the
  annual target. A missed month never ends the run or changes its history.

Win at December close with at least 53,900 raw passings. Score bonuses do
not count toward that win. Year Results shows catch-up targets and shortfalls.

73/73 automated tests passed in Node and Chromium. Browser clicked through
January into February at 1366x768, and used a fast-forward fixture to check
December. In a scripted first pass on seeds 1-30, the throughput policy won
20 runs; mixed with queue management won 19; passive won 16. This is not a
full manual playtest. Follow Up clicks and saves are not in this build.

Build 8 | Job-targeted Follow Up

Click the body of an active JB card, or focus Follow Up on that JB and
press Space or Enter. There are no milestone click buttons, caps or
cooldowns. Up to 24 simulated work minutes go to the closest-to-finish
active task on that JB only. Scope and reorder controls do not follow up.

Crew Check-In automatically follows up only on the active Construction
JB under the pointer. Moving away or losing that card stops the auto
clicks; no transfer to another JB. C/B/A/S rates are 1/1.25/2/2.5 per second.
Try seed 29 with ?seed=29&issueChance=0. Pick the first opening perk, take
Crew Check-In in the first Friday draft, and hover a Construction JB in Week 2.

78/78 tests passed in Node and Chromium. Browser verification included
eight rapid clicks on one JB across re-renders, a keyboard follow-up,
hover targeting, independent scope details, and pause. Goals and capacity
are unchanged. Save/resume, balancing and redesign are pending.
