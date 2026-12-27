# Issues v2 (release 18.0)

How issues work since release 18.0 (Build 18): when one comes up, what it does, the Safe and Risky choice, the cards and upgrades that change it, and the full list of 84. Everything here is invented for the game.

Numbers marked *(Balance)* are the ones to tune. The code is in `src/config.js` (`issues`) and `src/engine.js`; the comments there name this file's sections.

---

## 0. In short

1. **84 issues:** 49 by milestone (Capacity Engineering 6, Design 7, Permitting 10, Construction 16, Activation 10), 4 calendar, 6 weather and 25 fun.
2. **Four shapes:** Job (one Job or one of its housings), milestone-wide (every Job in a milestone), weather (milestone-wide, seasonal, the big gamble) and fun (a rare pool).
3. **At most one issue a week,** planned a week ahead, so Forecast can name it (until 24.0). Since 19.0 a week in which an Escalation or a Rework starts has none (`special-jobs.md`), so a year has about 20 instead of 27.
4. **The chance is flat:** 0.6 a week all year. Difficulty comes from the passing goals.
5. **Risky:** a 35–45% base chance. A win means no delay and pays bonus passings. A loss costs more than Safe.
6. **Send-backs** go to Design or Permitting, from Permitting or Construction, about 3 a year.
7. **A covered issue** (a card or upgrade makes it cost nothing) has no roll and no choice.
8. **Amounts have one decimal,** and the number shown is the number applied (section 2.4).

---

## 1. Scheduling

### 1.1 The weekly plan
- As a week starts, the next week's issue is planned: `{ year, week, atMs, stage, templateId }`, or nothing.
- **Does the week get an issue?** `roll < chance` (0.6).
- **Which milestone?** Only milestones with a Job active or queued when the plan is made, or with Jobs due to arrive that week. Weight = (0.5 × an even share + 0.5 × that milestone's share of the active work) × the milestone's own weight: Capacity Engineering 0.7, Design 1, Permitting 1.2, Construction 0.8, Activation 1.35 *(Balance)*. An empty board gives even shares.
- **Which issue?** One from that milestone's pool, by the weights in 1.4: the milestone's own issues, and its calendar and weather issues whose months include the planned week's month. On a fun roll, the fun issues instead (1.5).
- **Which Job?** Drawn when the issue comes up, among the milestone's active Jobs. A milestone-wide issue has no Job.
- **No Job to take it:** it tries again later in the week, then is dropped.
- An issue that can send a Job to Permitting only picks Jobs that needed a permit.

### 1.2 Cards and upgrades that change the odds
They act on the plan, always in this order, so the order of the cards in the hand never matters.
1. **"More likely" cards first,** all in one go and with one draw. The chance that the week's issue lands in milestone M becomes `min(0.9, base × (1 + the cards' % added together / 100))`.
2. **Then every cancel,** each an independent draw: the tree's issue chance upgrades, cards that cancel a milestone's issues or one named issue, Field Day, Rubber Ducky Review.
3. **Forecast** *(24.0)* also acts on the plan: it calls off every issue whose time falls within its 2 weeks. (Pre-Submittal Meeting no longer does.)
4. The plan always makes the same number of random draws, whatever the player owns, so a seed stays stable when the tree changes.
5. Cards taken in Friday's draft act on the coming week's plan at once.

### 1.3 Forecast
*Until 24.0 it named next week's issue on the board. Now it calls issues off for 2 weeks (`design/big-abilities.md`), and there is no flag any more. The old rule:*
- It names the issue, its milestone and when: "FORECAST · Locate miss · next week".
- It is live. If the issue is called off, it says so, with the card, upgrade or ability that did it. If a card adds an issue to an empty week, the flag appears.

### 1.4 Repeats
Every issue has a weight of 1, multiplied by:
- **×0.25** if it has already come up this year *(Balance)*;
- **×0** if it was the last issue in that milestone, this week's own issue included, unless it is the only candidate;
- **×3** for a calendar issue in its months *(Balance)*, so each one turns up every year or two.

Only an issue that came up counts. One that was called off does not.

### 1.5 Fun issues
- **The roll:** 5% of the weeks that get an issue *(Balance)*, about 1 or 2 a year. The issue is picked among the fun issues whose milestone is eligible and whose months fit.
- **Rotation:** a fun issue already seen waits until 75% of the pool has been seen. Then the list clears, apart from the latest 3. It is kept from year to year.
- For cards, upgrades and odds they are ordinary issues of their milestone.
- Nothing labels them on the board or in the popup, so they stay a surprise. The Stats screen counts "Odd issues seen: N of 25".

### 1.6 Test option
`?issue=<id>,<id>,…` plans the named issues, one a week in that order, early in the week, whatever the month or chance. A run that uses it is recorded as using custom settings. The ids are in `tests/browser/README.md`.

---

## 2. Shapes and effects

### 2.1 Shapes
- **Job:** acts on the drawn Job or on one of its housings.
- **Milestone-wide:** acts on the whole milestone. The popup says "Whole milestone" with the Jobs active and waiting there, the general notes say "OPEN ISSUE IN <MILESTONE>", and the balloon sits on the column's badge. Card effects on "that Job" do nothing, and the line says so.
- **Weather:** milestone-wide, in its months, with a grey **WEATHER** tag in the popup.
- **Fun:** any shape, no tag.

### 2.2 Effects
Every option and outcome is a list of these. Days are workdays.

| Effect | What it does | Cut by issue-work shields? |
|---|---|---|
| `delay` | +N days on the Job, or on its housing | Yes |
| `everyHousing` | +N days on every unfinished housing of the Job | Yes |
| `every` | +N days on every active Job in the milestone (or on all their housings, or for later) | Yes |
| `other` | +N days on another active Job there; on this Job when there is no other | Yes |
| `later` | +N days when the Job reaches a later milestone, once or per housing | Yes, by that milestone's shield |
| `slot` | The milestone has fewer slots for N days | No (Window Buffer and Standing Window do) |
| `slow` | The milestone works P% slower for N days | No |
| `stop` | The milestone does no work for N days | No |
| `passings` | The Job's passings change by P% | No |
| `sendBack` | The Job goes back to Design or Permitting (section 4) | The Design redo is |
| `bonus` | Pays bonus passings: S 40, M 60, L 80, W 160 *(Balance)* | – |

- `slot`, `slow` and `stop` carry over the week's end.
- Several slowdowns multiply. A stop wins over any slowdown, and also stops Follow Ups there.
- While one lasts, an orange tag shows on the column ("SLOW 50% · 1.5 DAYS", "STOPPED · 1 DAY") and a general note names the issue.
- `every` and `everyHousing` do nothing in a milestone with no active Job.

### 2.3 A second Risky option
Only Crew no-show has one: with no other active Construction Job, "Call a backup contractor" takes the place of the first.

### 2.4 Rounding
- After every card and upgrade, an amount is rounded to **one decimal**, once: 2.76 workdays is 2.8. The popup's text and the work applied use the same number. The list below gives the amounts before that (0.75 is played as 0.8).
- An effect never rounds down to nothing: the least is 0.1. Only a covered or fully shielded effect is 0.
- "1 workday", "2 workdays", "2.8 workdays".

---

## 3. Risky

- **The base chance** is per issue: 35–45%, weather 35–40%.
- **A win** does what its line says, usually no delay, and pays its bonus in the week's settlement as "Risky win · <issue>". The tree's Risky-win payouts come on top.
- **The chance** is raised by Calculated Risk (+3% a level) and Second Opinion, up to a cap of 80%, and always rounded to a whole percent.
- **A second roll** (Second Chance, Second Look) has its own cap: 95%.
- **The result** shows the chance of the roll that decided it. Rubber Stamp shows "Certain".
- **The better choice depends on the Job.** On some issues the Risky loss grows with the Job's housings or passings, so Risky suits small Jobs. On others the Safe fix grows and the loss is a fixed extra, so Risky suits big ones.

---

## 4. Send-backs

### 4.1 Which issues
- **Safe sends the Job back:** Poles fail loading, Railroad crossing, Property manager says no, Doesn't match the drawings (to Design); The bore that wasn't, Missing power supply (to Permitting).
- **A Risky loss can send it back** on the issues marked ↩ in the list.

### 4.2 What happens
- **The Job leaves its milestone.** From Construction, its housings wait as they are and it comes back to them.
- **To Design:** front of the queue, with a redo of 35% of the Job's Design work, at least 1 workday *(Balance)*. Design's shield and Paperless Filing make it smaller. Then it goes through Permitting again: from Permitting, Permitting restarts (Saved Progress and Paperless Filing keep progress); from Construction, it needs 40% of its Permitting work again *(Balance)*.
- **To Permitting:** front of the queue, with 60% of its Permitting work *(Balance)*, then back to Construction.
- A Job that needed no permit skips Permitting.
- **Fast Resubmit** covers any Risky loss that sends a Job back. It does not cover a Safe choice that does.

---

## 5. Cards and tree

### 5.1 Tied to one issue

| Card or upgrade | Issue |
|---|---|
| Easement Signed | Right-of-way conflict |
| TCP Pre-Approved, Traffic Control Templates | Traffic control plan rejected |
| Hydro-Vac Truck, Paint Marks Week | Locate miss |
| Crew on Standby; Backup Crew, Standby Crew (tree) | Crew no-show |
| Fusion Splicer, Spare Optics | Light levels failing |
| Window Buffer, Standing Window (tree) | Maintenance window missed |

### 5.2 Changed in 18.0 *(Balance)*
- **Traffic Control Templates:** a lost Risky choice on its issue costs 25 / 40 / 60 / 80% less.
- **Billable Revisions:** pays 60 / 110 / 170 / 240 on any send-back.
- **As-Built Library:** a Job sent back works faster in the milestone it was sent to, for that visit.
- **Resubmittal Day ★:** a Ready card. The next Job sent back returns at once, its progress restored plus 10–40%.
- **Knows a Guy ★:** Permitting issues never send a Job back; they add 1.5 / 1 / 0.8 / 0.5 workdays of Permitting work instead. Safe too.
- **Lucky Stamp ★ (Ready):** the next Risky loss that would send a Job back, in any milestone, adds 1 / 0.8 / 0.5 / 0.3 workdays instead.
- **Second Chance ★:** the second roll's cap is 95%.
- **Escalate** wins the Risky roll and pays its bonus.
- **Window Buffer** stops at 6 levels.

### 5.3 Covered issues
- When a card or upgrade makes an issue cost nothing whatever the choice (Crew on Standby, Easement Signed, TCP Pre-Approved, Clean Bill, the tree's Standby Crew), the popup shows one card, "Covered by <name>", with what it pays, and **Continue**. There is no roll. The stamp is **CLEARED**, in violet.
- It counts as "covered" in the stats, neither Safe nor Risky. It is still an issue that came up.
- Issue abilities are not offered on it, so none is wasted.
- If Safe and Risky end exactly the same, Risky says "Same result either way" and confirms without a roll.

### 5.4 Lines name the cards
Every line says what will really happen, and names the cards and upgrades that change it.

---

## 6. What the player sees

1. **Popup:** the Job, or "Whole milestone"; the WEATHER tag; under each option, the cards and upgrades that change it; how many Jobs a lost slot, a slowdown or a stop affects.
2. **Board:** the orange tags; the balloon on the column's badge for a milestone-wide issue.
3. **Week report:** an Issues tab with each issue's Job or milestone, the choice, the result and what it cost or paid, and any issue called off, with the reason.
4. **Job details:** the Job's last 5 notes.
5. **Stats:** covered issues, Jobs sent back, odd issues seen.
6. **Words:** "1 workday", "2 workdays"; never the tech tree's cable words, "stage" or "milestone credit". A unit test checks every issue.
7. **Phone:** all of it from 320 px wide. An issue's text never shrinks and is never cut; its card grows.

---

## 7. (not used)

## 8. Older saves
- A saved run gets the 84 issues and the changed cards when it loads.
- An issue already open keeps its options and its numbers, and resolves as it said.
- Fun issues seen start empty; this year's issues are read from the run's log.
- A running Resubmittal Day becomes a Ready card. A 7th level of Window Buffer is refunded.

## 9. (not used)

## 10. Details
The numbers are the ones the code's comments use.

1. Every timed effect carries over the week's end, lost slots included.
2. Milestones with Jobs due to arrive count as eligible, and each milestone has its own weight (1.1).
3. Retirement party's loss acts on every active Permitting Job, and stops Permitting for a day.
4. The repeat rule counts this week's issue still to come.
5. "More likely" cards in several milestones are worked out together, with one draw.
6. Paperless Filing's faster redo applies to any Design redo.
7. `later` is added once unless the issue says "per housing"; `every` can carry any Job effect.
8. No free ports: with no other active Activation Job, the Risky loss is on this Job.
9. Calendar issues have ×3 weight in their months.
10. Only Jobs that needed a permit can be sent to Permitting.
11. A Safe choice can send a Job back.
12. Shields can reach 100%.
13. Escalate counts as a Risky win.
14. A 7th Window Buffer level in an old save is refunded at its plain price.
15. An issue open in an old save is translated to the effects above and keeps its numbers.
16. (not used)
17. **Where the cost sits:** Construction is the bottleneck, so an issue's real cost is Construction time: its own work, a lost Construction slot, or work added for later. A day lost elsewhere is mostly made up in the queues. Issues take about 3% off the year's raw passings.

---

## Appendix: the 84 issues

Bonus sizes: S 40, M 60, L 80, W 160 *(Balance)*. ↩ = send-back. *Months:* = calendar months the issue can be planned in. Numbers are *(Balance)*.

### Capacity Engineering (6)

**CE-1 · Stale usage data** · Job
"The usage data for this node is months out of date."
- Safe · Wait for fresh data: +1 day, +1.5 days of later Construction work
- Risky 45% · Size it from the old numbers: win nothing + S · loss (Usage has grown since) +2 days of later Construction work per housing

**CE-2 · Node capacity conflict** · Job
"An adjacent build already reserved the node capacity this Job needs."
- Safe · Wait for the node split: +1.5 days, +1.5 days of later Construction work per housing
- Risky 45% · Re-route to an alternate node: win nothing + M · loss (Alternate node needs a longer build) +1.5 days, +1.5 days of later Construction work per housing, Construction −1 slot for 2.5 days

**CE-3 · License lapsed** · Milestone-wide
"The planning software's license expired overnight. Nobody got the renewal email."
- Safe · Use the old backup tool: CE 40% slower for 1.5 days
- Risky 45% · Call the vendor's emergency line: win nothing + M · loss (On hold all day) CE stops for 2 days, CE 40% slower for 2 days, after that

**CE-4 · Pulled to another area** · Job
"The engineer on this Job was moved to a different area mid-design."
- Safe · Write handover notes for the next engineer: +1 day, +2 days of later Construction work
- Risky 45% · Have them finish it between other Jobs: win nothing + S · loss (Two Jobs half done) +2 days, +2 days of later Construction work per housing

**CE-5 · File format mismatch** · Job
"The new software version saves files the design team can't open."
- Safe · Convert the files by hand: +0.75 days, +1 day of later Construction work
- Risky 45% · Send them as they are: win nothing + S · loss (Design can't open them) +1 day of later Design work per housing, +1 day of later Construction work per housing

**CE-6 · Address count mismatch** · Job
"The home count in the records doesn't match what the survey found."
- Safe · Recount from the field data: +1 day, +1 day of later Construction work
- Risky 40% · Go with the records: win nothing + M · loss (The records were wrong) +1 day of later Construction work, this Job's passings −10%

### Design (7)

**DE-1 · Right-of-way conflict** · Job
"The planned route crosses a parcel without an easement."
- Safe · Redesign the route: +1 day, +2.5 days of later Construction work
- Risky 45% · Request a temporary easement: win nothing + M · loss (Easement denied; route trimmed) +1.5 days, +2.5 days of later Construction work, this Job's passings −15%

**DE-2 · Design reviewer out** · Job
"The assigned design reviewer is out for two days."
- Safe · Wait for the reviewer: +0.75 days, +1.5 days of later Construction work
- Risky 45% · Approve with field notes: win nothing + S · loss (Field notes cause rework) +2 days of later Construction work per housing

**DE-3 · Overnight questions** · Job
"Your questions reached the design team after they'd gone home. Their answers will reach you after you've gone home."
- Safe · Wait a full round trip: +1.5 days, +1 day of later Construction work per housing
- Risky 45% · Make the call yourself and flag it for review: win nothing + S · loss (The review disagrees) +2.5 days, +1 day of later Construction work per housing, Construction −1 slot for 2 days

**DE-4 · Holiday overseas** · Milestone-wide
"The design team is off for a public holiday nobody here knew about."
- Safe · Wait it out: Design 50% slower for 2 days
- Risky 40% · Pay for weekend overtime: win nothing + M · loss (Nobody takes the overtime) Design stops for 2.5 days

**DE-5 · Out-of-date base map** · Job
"Permitting's walkout shows the base map is years out of date."
- Safe · Redraw from the walkout: +1.5 days, +3 days of later Construction work
- Risky 40% · Draw from the old map: win nothing + M · loss (The field finds the changes) +0.5 days, +3.5 days of later Construction work per housing

**DE-6 · Remote desktop down** · Milestone-wide
"The remote desktop the design team uses has gone down."
- Safe · Wait for IT: Design 50% slower for 1 day
- Risky 45% · Work from local copies: win nothing + S · loss (Merge conflicts) +2.5 days on every active Design Job

**DE-7 · Three sets of redlines** · Job
"Three reviewers sent back three different sets of redlines. They disagree with each other."
- Safe · Get everyone in one meeting: +1.5 days, +1.5 days of later Construction work
- Risky 45% · Merge them yourself: win nothing + S · loss (Nobody signs off) +2 days, +2 days of later Construction work per housing

### Permitting (10)

**PE-1 · City requests more drawings** · Job
"The municipality wants revised plan sheets before issuing."
- Safe · Accept the permit delay: +1.5 days, Construction −1 slot for 3 days
- Risky 40% · Push back with the current drawings: win nothing + M · loss (City rejects; revise the Design and resubmit) ↩ back to Design, +2.5 days of later Construction work per housing

**PE-2 · Traffic control plan rejected** · Job
"The traffic control plan was returned with comments."
- Safe · Wait for the city traffic review: +1.5 days, Construction −1 slot for 1.5 days
- Risky 45% · Narrow the work zone: win nothing + S · loss (Narrow zone rejected) +2 days, +1.5 days of later Construction work per housing, this Job's passings −5%

**PE-3 · Missed permit** · Job
"One road crossing on this Job never got a permit."
- Safe · File it now: +2 days, +1.5 days of later Construction work per housing
- Risky 40% · Ask the city to add it to the open permit: win nothing + M · loss (The city wants the crossing redrawn) ↩ back to Design, +1.5 days of later Construction work per housing, Construction −1 slot for 2 days

**PE-4 · Pole owner objects** · Job
"The pole owner won't allow your new cable or a power supply on their poles without a study."
- Safe · Order the engineering study: +2 days, +2 days of later Construction work per housing
- Risky 40% · Argue the existing agreement covers it: win nothing + M · loss (The pole owner says no; route around the poles) ↩ back to Design, +2 days of later Construction work per housing, Construction −1 slot for 3 days

**PE-5 · Poles fail loading** · Job
"The pole owner says three poles fail loading and wants you to pay to replace them. The quote is eye-watering."
- Safe · Reroute around them: ↩ back to Design, +2.5 days of later Construction work per housing
- Risky 40% · Negotiate a shared cost: win nothing + L · loss (They hold out; wait for the new poles) this Job's passings −15%, +2.5 days, +2.5 days of later Construction work per housing, Construction −1 slot for 3 days

**PE-6 · New checklist** · Job
"The jurisdiction changed its submittal checklist last week and told no one."
- Safe · Resubmit on the new checklist: +2 days, +2 days of later Construction work
- Risky 45% · Submit on the old one: win nothing + S · loss (Rejected; redo the Design to the new checklist) ↩ back to Design, +2 days of later Construction work per housing

**PE-7 · Railroad crossing** · Job
"The route crosses a railroad. The railroad's review takes as long as it takes, and the fee is whatever they say it is."
- Safe · Reroute to a road crossing: ↩ back to Design, +2.5 days of later Construction work per housing
- Risky 40% · Apply for the crossing: win nothing + L · loss (The railroad takes its time and its fee) +3 days, this Job's passings −10%, +2.5 days of later Construction work per housing, Construction −1 slot for 3 days

**PE-8 · Trees first** · Job
"The pole owner says the trees along the route have to be trimmed before anyone can attach."
- Safe · Hire a tree crew: +1.5 days, +1.5 days of later Construction work per housing
- Risky 45% · Ask the city's tree crew to fit you in: win nothing + S · loss (They fit you in next month; reroute instead) ↩ back to Design, +1.5 days of later Construction work per housing, Construction −1 slot for 2.5 days

**PE-9 · Wetland buffer** · Job
"Part of the route is inside a wetland buffer, which means an environmental review."
- Safe · File for the review: +2 days, Construction −1 slot for 3 days
- Risky 40% · Argue the route is outside the buffer: win nothing + M · loss (The city disagrees; move the route) ↩ back to Design, +2.5 days of later Construction work per housing

**PE-10 · Work-hour limits** · Job
"The permit only allows work from 9 to 3 on weekdays, with no lane closures at rush hour."
- Safe · Accept the hours: +1.5 days of later Construction work per housing
- Risky 45% · Request extended hours: win nothing + S · loss (Request denied) +0.5 days, +1.5 days of later Construction work per housing, Construction −1 slot for 2.5 days

### Construction (16)

Construction gets the most issues, so it gets the most variety.

**CO-1 · Crew no-show** · Job, housing
"The scheduled crew did not arrive for one housing."
- Safe · Wait for a crew: +3 days, Construction −1 slot for 3 days
- Risky 45% · Divert a crew from another Construction Job: win nothing + M · loss (Diverted crew cannot start; both Jobs wait) +4 days on every unfinished housing, +2 days on the other Job
- *(If no other Construction Job is active:* Risky 45% · Call a backup contractor: win nothing + M · loss +5 days on every unfinished housing, Construction −1 slot for 1 day)

**CO-2 · Locate miss** · Job, housing
"Crews hit an unmarked conduit at one housing."
- Safe · Repair and continue: +3.5 days on every unfinished housing
- Risky 40% · Reroute around the strike: win nothing + M · loss (Reroute hits another line; redraw it) +3.5 days on every unfinished housing, +3 days, ↩ back to Design

**CO-3 · Not on my property** · Job, housing
"A homeowner came out to say you're not allowed on their property."
- Safe · Have the easement team talk to them: +4 days, Construction −1 slot for 1 day
- Risky 45% · Show them the easement and keep working: win nothing + S · loss (They call the office; go around them) +5 days on every unfinished housing, ↩ back to Design, this Job's passings −5%

**CO-4 · Property manager says no** · Job
"The apartment complex won't allow the pedestal swap or the bore."
- Safe · Find another way in: ↩ back to Design, +6 days of Construction work when it returns
- Risky 40% · Escalate to the property owner: win nothing + M · loss (The owner says no too) +3 days, ↩ back to Design, +3.5 days of Construction work when it returns per housing

**CO-5 · The bore that wasn't** · Job
"The bore reported finished last month was never drilled. It also never had a permit."
- Safe · Get it permitted properly: ↩ back to Permitting, +4 days of Construction work when it returns per housing
- Risky 40% · Drill it under the old permit: win nothing + L · loss (The city stops the work) Construction −1 slot for 3 days, this Job's passings −10%, ↩ back to Permitting, +4 days of Construction work when it returns per housing

**CO-6 · Missing power supply** · Job
"The power supply on the drawings isn't in the field."
- Safe · Permit a new one: ↩ back to Permitting, +5 days of Construction work when it returns
- Risky 45% · Re-power from the next supply over: win nothing + M · loss (It doesn't have room) +3 days, ↩ back to Permitting, +3 days of Construction work when it returns per housing

**CO-7 · Bad cable** · Job, housing
"The new cable on one run tested bad off the reel."
- Safe · Replace the run: +4 days, Construction −1 slot for 2 days
- Risky 45% · Splice around the bad section: win nothing + S · loss (The splice fails at cutover) +5 days on every unfinished housing, Construction −1 slot for 1 day

**CO-8 · No entry downtown** · Job
"Building management won't let crews into the equipment room."
- Safe · Go through the building's approval process: +3 days, Construction −1 slot for 3 days
- Risky 45% · Ask the tenant who wanted service to vouch for you: win nothing + S · loss (The tenant is on vacation) +4 days on every unfinished housing, Construction −1 slot for 2 days

**CO-9 · Paved over** · Job, housing
"The city repaved the street and paved right over the vault you need."
- Safe · Get the city to dig it out: +4 days on every unfinished housing
- Risky 40% · Core through the pavement yourselves: win nothing + M · loss (The city fines you) +4 days on every unfinished housing, +3 days, this Job's passings −10%

**CO-10 · Doesn't match the drawings** · Job
"What's in the field doesn't match what's on the drawings."
- Safe · Send it back for a redesign: ↩ back to Design, +6 days of Construction work when it returns
- Risky 45% · Redline it in the field: win nothing + M · loss (The redlines miss things) +2.5 days on every unfinished housing, ↩ back to Design, +6 days of Construction work when it returns

**CO-11 · Late locates** · Job
"The locate tickets weren't marked by the start date. Crews are standing around."
- Safe · Wait for the markings: +3 days on every unfinished housing
- Risky 40% · Pothole and dig carefully: win nothing + M · loss (Careful wasn't careful enough) +3 days on every unfinished housing, Construction −1 slot for 3 days, this Job's passings −5%

**CO-12 · Cross bore** · Job, housing
"The drill went straight through a sewer line nobody had mapped."
- Safe · Stop and repair it properly: +4.5 days on every unfinished housing
- Risky 35% · Patch it and push on: win nothing + M · loss (The homeowner files a claim) +4.5 days on every unfinished housing, +3 days, Construction −1 slot for 1 day, this Job's passings −10%

**CO-13 · Mud in the yard** · Job, housing
"Drilling fluid is bubbling up in someone's front yard."
- Safe · Stop and clean up: +4 days on every unfinished housing
- Risky 40% · Keep drilling and clean up after: win nothing + M · loss (The neighbors complain) +4 days on every unfinished housing, +3 days, this Job's passings −5%

**CO-14 · Collapsed duct** · Job
"The existing duct you planned to reuse has collapsed halfway along."
- Safe · Dig out the collapsed section: +4 days on every unfinished housing
- Risky 40% · Try to push the cable through anyway: win nothing + M · loss (It jams halfway; redraw the run) +4 days on every unfinished housing, +3 days, ↩ back to Design

**CO-15 · Fresh driveway** · Job, housing
"The homeowner paved a new driveway the day before your bore."
- Safe · Bore under it: +3 days on every unfinished housing
- Risky 45% · Ask to cut a narrow slot: win nothing + S · loss (They say no, loudly; go around it) +3 days on every unfinished housing, +2 days, ↩ back to Design, this Job's passings −5%

**CO-16 · Backordered cable** · Job, housing
"The cable this build calls for is backordered for weeks."
- Safe · Swap in a cable that's in stock: +4 days on every unfinished housing
- Risky 40% · Wait for the order and hope it ships early: win nothing + M · loss (It ships late) +4 days on every unfinished housing, +3.5 days

### Activation (10)

**AC-1 · Maintenance window missed** · Job, housing
"The cut window closed before one housing was spliced."
- Safe · Wait for the next window: +1 day, Construction −1 slot for 1 day
- Risky 45% · Request an emergency window: win nothing + S · loss (Emergency window denied) +2 days, Construction −1 slot for 2 days

**AC-2 · Light levels failing** · Job, every housing
"Optical light levels are out of spec at the node."
- Safe · Re-splice every housing: +0.5 days on every unfinished housing, Construction −1 slot for 1 day
- Risky 40% · Re-test once and cut over: win nothing + M · loss (Re-test fails; full re-splice plus cleanup) +0.5 days on every unfinished housing, Construction −1 slot for 2 days

**AC-3 · No free ports** · Job
"The hub has no free fiber ports for this Job."
- Safe · Wait for a new port card: +1.5 days
- Risky 45% · Borrow ports from a finished Job: win nothing + M · loss +1 day here and +1 day on another active Activation Job

**AC-4 · Nobody can find it** · Job, housing
"A device on the drawings can't be found in the field. Three people have looked."
- Safe · Walk the whole route: +1 day, Construction −1 slot for 1 day
- Risky 40% · Activate without it: win nothing + M · loss (It was needed) +2.5 days, Construction −1 slot for 1 day, this Job's passings −5%

**AC-5 · Node won't come up** · Job
"The node powers on but won't activate."
- Safe · Swap the module: +1 day on every unfinished housing
- Risky 45% · Reboot it and hope: win nothing + S · loss (It doesn't) +1 day on every unfinished housing, Construction −1 slot for 0.75 days

**AC-6 · Core router fault** · Milestone-wide
"The hub's core router threw a fault in the middle of a change."
- Safe · Roll the change back: Activation stops for 1 day
- Risky 40% · Push the change through: win nothing + L · loss Activation stops for 1.5 days, plus +0.5 day on every unfinished housing

**AC-7 · Provisioning down** · Milestone-wide
"The provisioning system is down for an upgrade that was supposed to take an hour."
- Safe · Wait for it: Activation 50% slower for 1 day
- Risky 45% · Provision by hand: win nothing + S · loss +1 day on every active Activation Job (typos)

**AC-8 · Landscaper strike** · Job, housing
"A landscaper put a shovel through the new line the day before cutover."
- Safe · Re-splice the damaged section: +1.5 days, Construction −1 slot for 1 day
- Risky 45% · Patch it with what's on the truck: win nothing + S · loss (The patch fails) +2 days, Construction −1 slot for 2 days

**AC-9 · No splicers** · Milestone-wide
"Every splicing crew in the region is booked."
- Safe · Wait for an opening: Activation −1 slot for 3 days, Construction −1 slot for 2 days
- Risky 40% · Hire a crew from another contractor: win nothing + M · loss (Their crew is booked too) Activation −1 slot for 4 days, Construction −1 slot for 3 days

**AC-10 · Labels missing** · Job, every housing
"The closeout inspection flagged missing labels on every housing."
- Safe · Label everything: +0.5 days on every unfinished housing
- Risky 45% · Label only the ones they checked: win nothing + S · loss (They check different ones) +0.5 days on every unfinished housing, Construction −1 slot for 0.5 days

### Calendar (4)

**CAL-1 · Holiday closure** · Milestone-wide · *Months: December*
"The city's permit office is closing for the holidays."
- Safe · Wait for the new year: Permitting stops for 2 days
- Risky 40% · Get everything stamped before close: win nothing + M · loss (They closed early) Permitting stops for 2.5 days, +0.5 days of later Construction work on every active Permitting Job

**CAL-2 · Budget freeze** · Milestone-wide · *Months: November, December*
"Finance has frozen new spending until next year."
- Safe · Hold new work: Construction −1 slot for 3 days
- Risky 40% · Get an exception signed: win nothing + M · loss (Exception denied) Construction −1 slot for 3 days, +0.75 days on every active Construction Job

**CAL-3 · Summer vacations** · Milestone-wide · *Months: July, August*
"Half the design team is on vacation at the same time."
- Safe · Spread the work out: Design −1 slot for 3 days
- Risky 45% · Ask the rest to cover: win nothing + S · loss (They cover it, slowly) Design 50% slower for the rest of the week

**CAL-4 · Spring weight limits** · Milestone-wide · *Months: March, April*
"Spring weight limits keep heavy trucks off the back roads."
- Safe · Wait for the limits to lift: Construction −1 slot for 4 days
- Risky 45% · Use smaller rigs: win nothing + M · loss (Smaller rigs, smaller progress) Construction 50% slower for 2.5 days, +2 days on every active Construction Job

### Weather (6)

These are the big gambles. Safe is expensive on purpose, so Risky is tempting when you're behind.

**WX-1 · Ice storm** · Construction · *Months: December–February*
"An ice storm is forecast for tomorrow."
- Safe · Stand the crews down: Construction stops for 1.5 days
- Risky 35% · Work through it: win nothing + W · loss (Ice damage) Construction stops for 1.5 days, +2 days on every active Construction Job

**WX-2 · Atmospheric river** · Construction · *Months: October–April*
"Days of heavy rain are on the way. Bore pits will flood."
- Safe · Slow down and pump: Construction 50% slower for 3 days
- Risky 35% · Keep drilling: win nothing + W · loss (The pits flood) Construction 50% slower for 3 days, +2 days on every active Construction Job

**WX-3 · Heat wave** · Activation · *Months: June–August*
"The hub's cooling can't keep up with the heat."
- Safe · Hold all cutovers: Activation stops for 1.5 days
- Risky 35% · Keep cutting over: win nothing + W · loss Activation stops for 2 days, plus +1 day on every unfinished housing

**WX-4 · Wildfire smoke** · Construction · *Months: July–September*
"Smoke has made outdoor work unsafe."
- Safe · Send crews home: Construction stops for 1.5 days
- Risky 40% · Move crews to indoor work: win nothing + W · loss (The indoor work runs out) Construction stops for 2.5 days, +0.5 days on every active Construction Job

**WX-5 · Windstorm** · Construction · *Months: October–March*
"High winds took lines down across the region. The utilities want every crew for storm repair."
- Safe · Lend them your crews: Construction 50% slower for 3 days
- Risky 35% · Keep your contractors on your Jobs: win nothing + W · loss (The pole owners hold your permits for a week) Construction −1 slot for 5 days, Construction stops for 1 day, +1 day on every active Construction Job

**WX-6 · Snow day** · CE · *Months: January, February*
"Snow has closed the roads. Everyone's working from home and the VPN can't keep up."
- Safe · Work offline where you can: CE 50% slower for 2 days
- Risky 40% · Push everyone onto the VPN: win nothing + W · loss CE stops for 1.5 days

### Fun (25)

Rare: about 1–2 a year from the whole pool.

**FUN-1 · Badger** · Construction, Job
"A badger has dug up the freshly placed line. It looks pleased with itself."
- Safe · Call wildlife services: +2 days
- Risky 40% · Negotiate with the badger: win nothing + M · loss (It brought friends) +2.5 days on every unfinished housing

**FUN-2 · Overflow** · Design, milestone-wide
"A toilet on the design floor has overflowed. The carpet is involved."
- Safe · Work from the break room: Design 50% slower for 1 day
- Risky 45% · Hand someone a plunger: win "Hero of the floor" + S · loss "It was not a plunger problem" Design stops for 1.5 days

**FUN-3 · The November wave** · CE, milestone-wide · *Months: November*
"Four engineers start parental leave the same week. Someone counts back nine months and goes very quiet."
- Safe · Spread their Jobs around: CE −1 slot for 4 days
- Risky 40% · Bring in a contractor: win nothing + M · loss "The contractor's baby arrives early" CE −1 slot for 5 days

**FUN-4 · Goose** · Construction, Job, housing · *Months: March–May*
"A goose has nested on top of the pedestal you need to swap."
- Safe · Wait for the goslings: +2.5 days
- Risky 35% · Approach the goose: win nothing + M · loss (The goose won) +2.5 days on every unfinished housing, Construction −1 slot for 1 day

**FUN-5 · Fish Friday** · Design, milestone-wide
"Someone microwaved fish. The design floor has emptied."
- Safe · Wait for it to air out: Design 40% slower for 1 day
- Risky 45% · Open every window: win nothing + S · loss (It's in the carpet now) Design 60% slower for 2 days

**FUN-6 · Coffee machine** · CE, milestone-wide
"The coffee machine is broken. Morale is a concept now."
- Safe · Suffer: CE 40% slower for 1 day
- Risky 45% · Buy a new one on the company card: win nothing + S · loss "Finance noticed" CE stops for 1 day

**FUN-7 · Reply-all** · Permitting, milestone-wide
"Someone replied all to the whole company. Then 300 people replied all asking to be removed."
- Safe · Mute it and wait: Permitting 50% slower for 1 day
- Risky 45% · Reply all asking everyone to stop: win "It worked, somehow" + S · loss "You are now part of it" Permitting stops for 1 day

**FUN-8 · Squirrels** · Activation, Job, housing
"Squirrels chewed through the new cable overnight. They left the old one alone."
- Safe · Replace it: +1 day
- Risky 45% · Patch it and add a squirrel guard: win nothing + S · loss "They're back" +2 days

**FUN-9 · Drone in a tree** · Permitting, Job
"The drone on this Job's pole walkout is stuck in a tree."
- Safe · Wait for a ladder: +1 day
- Risky 40% · Throw a shoe at it: win "Direct hit" + S · loss "The shoe is also in the tree" +1.5 days

**FUN-10 · Retirement party** · Permitting, milestone-wide
"The permit reviewer's retirement party is today. The whole office is there."
- Safe · Wait until tomorrow: Permitting stops for 1 day
- Risky 45% · Bring a card and your permit: win "Signed between slices" + M · loss "Read the room": Permitting stops for 1 day, plus +0.75 day on every active Permitting Job

**FUN-11 · The knocking vault** · Construction, Job · *Months: October*
"Crews refuse to open the vault behind the old cemetery. They say they heard knocking."
- Safe · Wait for a daylight crew: +2 days
- Risky 40% · Open it anyway: win nothing + M · loss (Definitely not just a raccoon) +2 days on every unfinished housing, Construction −1 slot for 1 day

**FUN-12 · Rack spider** · Activation, Job
"A very large spider lives in the hub rack now."
- Safe · Wait for someone brave: +1 day
- Risky 45% · Relocate it with a cup: win nothing + S · loss "There were two" +2 days

**FUN-13 · Parade** · Construction, Job · *Months: June, July*
"A parade is on your work route today. Your crew is technically in it."
- Safe · Pack up until it passes: +1 day
- Risky 45% · Wave and keep working: win nothing + M · loss (Very bad photos) +1.5 days on every unfinished housing, this Job's passings −5%

**FUN-14 · Wrong scale** · Design, Job
"The plotter printed every sheet at the wrong scale. All 400 of them."
- Safe · Reprint everything: +1.5 days
- Risky 40% · Tell everyone to squint: win nothing + S · loss (Construction squints too) +1 day of later Construction work per housing

**FUN-15 · Wasps** · Activation, Job, housing · *Months: May–September*
"Wasps have moved into the housing."
- Safe · Call pest control: +1.5 days
- Risky 40% · Work fast and quietly: win nothing + M · loss +2 days, Activation −1 slot for 1 day

**FUN-16 · Printer jam** · Permitting, Job
"The printer has jammed with the permit application inside it."
- Safe · Wait for the repair tech: +1 day
- Risky 45% · Hit it: win "It respects you now" + S · loss "It printed 600 blank pages" +1.5 days

**FUN-17 · Clocks changed** · Design, milestone-wide · *Months: March, November*
"The clocks changed here but not where the design team is. Every meeting is an hour off."
- Safe · Reschedule everything: Design 40% slower for 1 day
- Risky 45% · Just show up and see: win nothing + S · loss (Nobody showed up, twice) Design stops for 1.5 days

**FUN-18 · Keys in the truck** · Construction, Job
"The crew locked the keys in the bucket truck. With the truck running."
- Safe · Call a locksmith: +1 day
- Risky 45% · Coat hanger: win nothing + S · loss (The coat hanger is in the truck too) +1.5 days on every unfinished housing

**FUN-19 · Fire drill** · CE, milestone-wide
"Surprise fire drill. Then a second one, because nobody left during the first."
- Safe · Go outside like an adult: CE stops for 0.5 day
- Risky 45% · Stay at your desk: win nothing + S · loss "The fire marshal took names" CE stops for 1.5 days

**FUN-20 · Lost in translation** · Design, Job
"The design team translated “pedestal” as “statue base”. The drawings are very fancy now."
- Safe · Send corrections: +1.5 days
- Risky 45% · Let Construction figure it out: win nothing + S · loss (Construction builds a statue base) +1 day of later Construction work per housing

**FUN-21 · Very old pottery** · Construction, Job
"Crews dug up what looks like very old pottery."
- Safe · Stop and call an archaeologist: +2.5 days
- Risky 35% · It's probably just a flowerpot: win nothing + L · loss (It was not a flowerpot) +2.5 days on every unfinished housing, this Job's passings −10%

**FUN-22 · Woodpecker** · Construction, Job
"A woodpecker is working on the new pole. Diligently."
- Safe · Wait it out: +1.5 days
- Risky 40% · Hang a plastic owl: win nothing + S · loss (The woodpecker likes the owl) +2 days on every unfinished housing

**FUN-23 · Beavers** · Construction, Job
"Beavers chewed through a conduit buried three feet down. Nobody knows how."
- Safe · Replace the section: +2 days on every unfinished housing
- Risky 35% · Relocate the beavers: win nothing + M · loss (The beavers relocated you) +2 days on every unfinished housing, +2 days

**FUN-24 · Back scratcher** · Activation, Job, housing
"A herd of cows is using the new pedestal as a back scratcher."
- Safe · Put up a fence: +1 day
- Risky 45% · Ask the farmer to move them: win "The farmer was delighted to help" + S · loss "The cows were delighted to stay" +1.5 days

**FUN-25 · Team-building day** · CE, milestone-wide
"Today is the mandatory team-building day. There will be trust falls."
- Safe · Go and fall: CE stops for 1 day
- Risky 45% · Claim a site visit: win nothing + S · loss "Your manager saw your car in the lot" CE stops for 1.5 days
