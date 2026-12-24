# Idle PM: Cards v2 (release 17.0)

Agreed in design chat on Dec 10, 2026 (with the Step 0 decisions) and built Dec 10–11, 2026 in Steps 0–8 as **release 17.0, save Build 17**. This is the reference for every card. It replaces `design/economy.md` section 3 and the card tables in its sections 6–11 (the tree and economy parts stay there). Every value below is the one the game uses: `src/config.js` `CARD_DEFS`, shown as the card's own text with its C / B / A / S values filled in. Numbers marked *(Balance)* are starting points for the Balance step (roadmap step 5).

The starting point was the 16.3 pool: 43 families, 166 cards, 160 of them from one 8 × 5 grid of shared effects.

---

## 1. Decisions

- **Variety, not replacement.** Every 16.3 card stays, with its id, numbers and name (marked "16.3" in the tables). The goal is fewer repeats: more distinct cards, more cards per milestone and new kinds of effect.
- **Pool:** 35 cards per milestone (23 year perks, 12 week cards) plus 10 Fiscal Close cards = **185 families**. The 165 once planned in `design/economy.md` grew by 20 because the 16.3 single-housing, same-hub, waited-in-queue and Monday cards are kept.
- **Issue cards are built now** against today's issues, and retuned in the Issues overhaul (roadmap step 2).
- **No new card art this round.** Drawing variants per family are a later round.

### Decided while building (Steps 1–8)

- **Cards are data** (Step 1a): each family is one definition: `id`, `stage`, `name`, `kind` (year / week / fiscal), `star`, `opening`, `ready`, `weeks`, `tiers` (C / B / A / S, or null), `effects` (`{ hook, type, value, if, ... }`), `text`, `trigger`, and the 16.3 `mechanic` id. The engine reads every card through its effect hooks, never by name.
- **Tiers** come from rule 1's curve (`curve()` in config). 3–12%, 2–8% and 1–4% round to whole numbers, so no two tiers are equal (Step 2).
- **Overdesign's extra Design work is 10% at every tier** (rule 12); only its raw bonus rises with tier (Step 4a). Workdays and slowdowns that fall with tier (Knows a Guy, Lucky Stamp, Council Recess) round to their step when boosted, never below one step (Step 4).
- **Boosters never boost each other** (rule 7): Design Standards, Sheet Set Standards, Audit Proof and Fiscal Close Champion only add together (Step 4a).
- **Sticky-Note Queue** places every CE Job smallest first and makes every CE Job faster; **Clean Handoff** keeps the order Jobs finished CE in at the front of the Design queue (Step 3a).
- **A Job sent back from Permitting keeps its Permitting progress** (`permitBack`); Resubmittal Day restores it (Step 4).
- **Fax Machine jams on the Monday of each month's Week 4**; its face says when the next jam is (Step 4).
- **Spare Parts Van's** extra slot carries into the next week, so it always lasts its full 1–4 workdays (Step 6a).
- **Quiet Night:** at the start of its second week the oldest Jobs already in Activation clear at once; any count left goes to the next Jobs to arrive (Step 7a). **Customer Callback's** face reads "count 1.5× for Fiscal Close cards"; its trigger line explains clears and passings.
- **Hub Hat Trick** pays once per hub each week (Step 8).
- **Settlement lines** name the card, say why it paid (Sent back, Safe choice, Clean month, Follow Ups) and when ("Weekly:", "Month close:", "Quarter close:", "Year end:"; since 19.0 Audit Proof's says "When other cards pay:"); a card that did not pay says why, with the same prefix (Steps 4, 7, 8).
- **Look** (see `design/design-system.md`, "Cards v2 marks"): the ★ after the tier letter; Ready cards in the violet UI colour; week cards in their rarity colour (Step 7a; they were teal); "in effect now" tags (section 12); counters on the full face only; the mini's top line never cuts a word, and on phones it is 12px letter and 7px word (Step 7a; kept after the Step 8 review); the phone Perks sheet's This week row wraps, Close moving under it.
- **Saved runs:** each run keeps its own copy of the card list, and Build 17's migration replaces it with the new pool. **Any release that adds cards must refresh the card list in saved runs**, or new cards never appear in an old run. (The 16.x wording workaround for Crew Check-In was removed in Step 8 for this reason.)

---

## 2. Pool

| Group | Year perks | Week cards | Total | ★ cards | Opening |
|---|---:|---:|---:|---:|---:|
| Capacity Engineering | 23 | 12 | 35 | 5 | 7 |
| Design | 23 | 12 | 35 | 5 | 7 |
| Permitting | 23 | 12 | 35 | 6 | 7 |
| Construction | 23 | 12 | 35 | 5 | 7 |
| Activation | 23 | 12 | 35 | 6 | 7 |
| Fiscal Close | 10 | 0 | 10 | 0 | 0 |
| **Total** | **125** | **60** | **185** | **27** | **35** |

- **Year perk (P):** takes one of the 6 perk slots until replaced.
- **Week card (W):** no slot; works during the next week (Holiday Week and Quiet Night: two weeks).
- **Ready card:** a week card that waits, with no time limit, until its trigger comes (rule 14). Seven: Rubber Stamp, Second Chance, Easement Signed, TCP Pre-Approved, Lucky Stamp, Crew on Standby, Clean Bill.
- **Fiscal Close:** no tier, takes a perk slot, pays bonus passings only, never raw passings.
- Every milestone has one **auto-click year perk** (Desk Assistant, Macro Drafter, Auto-Dialer, Crew Check-In, Remote Turn-Up).

---

## 3. Rules for every card

1. **Tiers.** Stage cards keep the C/B/A/S tier roll. Every card's tier changes at least one number, and **no two tiers of a card are the same**. Where the design gave a range, the values follow the 16.3 speed-card curve: C at 0%, B at 25%, A at 62.5%, S at 100% of the way from the low value to the high one. Percentages and bonus round to the nearest 5 (small ranges to whole numbers), workdays and click multipliers to 0.25, click rates to 0.05; if rounding makes two tiers equal, the higher moves up one step. 16.3's cards keep their exact numbers. The final values are in the tables. *(Balance)*
2. **Kept ids.** Every 16.3 card keeps its family id, so saves and history still read. New ids follow `<milestone>-<name>` (e.g. `ce-pivotTable`); Fiscal Close ids are the name (e.g. `hub-hat-trick`).
3. **Click cards** ("Follow Ups worth X% more", "×N") also boost automatic clicks (the auto-click cards and the tree's auto-clickers), the same way the tree's click upgrades do. **Exceptions, player clicks only:** Redline Party and Speed Dial. A held click *(22.0)* counts for half a click in both: two pay what one real click pays at Speed Dial, in whole passings only.
4. **Queue order.** Queue-order cards (Sticky-Note Queue, Priority Lane) place a Job **when it enters** the queue. The tree's Hub Batching goes first, then the card's rule, then oldest first. **The player's own reordering always wins** and is never undone by a card. Rework jumping to the front stays.
5. **Two-week cards** (Holiday Week, Quiet Night) already last two weeks. Ribbon Cutting does not stretch them; they get only its value boost. Offers show a card's own weeks ("2 wk"); one-week cards show no Ribbon Cutting chip.
6. **Bonus never goes below 0.** Cards that spend bonus (Rush Fee, Expedite Fee) do what the bank covers and skip the rest. What they spend is listed in the settlement.
7. **Boosts add together.** Design Standards (+10%, +5% a level) and Sheet Set Standards (+20–80% to Design week cards) add: +15% and +40% make +55%. Audit Proof and Fiscal Close Champion add the same way. Cards that boost other cards never boost each other.
8. **Cards never take a milestone below 1 slot.** Issues that take slots work as before.
9. **Stacking cards** state their cap (Tribal Knowledge 10 stacks, Standard Details 5, Crew Morale 15%, Clearing Streak 20%).
10. **"Pays once per Job"** holds for every sign-off and per-milestone pay card, even after rework. Each card's sign-off is a line of its own.
11. **Plant-map words** stay out of every card name and description. A unit test fails if a name or description uses one, or the old words "stage" or "milestone credit".
12. **Boosts raise only the upside.** On a card with a downside (Overdesign, Rush Fee, Lowball Bid, Fax Machine, Truck Roll Avoidance, Capacity Committee, Load Study Marathon, Double-Booked Window and the others), Design Standards, Ribbon Cutting, Sheet Set Standards and tier never make the downside bigger.
13. **Issue odds.** There is at most one issue a week, planned a week ahead. Cards draw on their own random stream (`cards`), so they never shift the base game's rolls.
    - "Issues X% less likely" (a milestone, or one named issue such as Locate miss) is a **chance to call off** a planned issue of that milestone or name, like the tree's Data Hygiene.
    - "Issues X% more likely" (Crunch Week, Lowball Bid, Double-Booked Window): when a week is planned with **no** issue, a chance to add one in that milestone.
    - **Week cards act on next week's plan the moment they are picked.** Forecast shows the updated plan. Council Recess, Change Freeze and Paint Marks Week call off the planned issue of their milestone (or name); Issue Freeze and Reviewer Back From PTO have a chance to; Field Day skips its milestone's issues for 2–5 weeks.
    - Year perks act on every plan from the moment they are equipped.
14. **Ready cards** ("the next issue", "the next Risky roll") stay ready until used, with no time limit. They show with the week cards, in violet, and a Ready card is held out of drafts like a running week card. Ribbon Cutting gives them only its value boost.
15. **Risky win chance** from cards adds to the same per-milestone value as the tree's Calculated Risk, **capped at 80%** (Second Chance included).
16. **Slots have no identity; Jobs are marked instead.** A Job that starts while its milestone uses a card's extra slot (Interns, Subcontractor) is marked as that card's Job until it finishes that milestone, and the card's rule applies to it. Senior Drafter acts on the oldest active Design Job; Shadow Analyst on the front queued Job.
17. **Fractional clears.** Customer Callback's weighted clears count as fractions against "N+ clears" thresholds: 2 clears at 1.5× count as 3.
18. **Rounding.** Whole-number values (slots, Jobs) are rounded **once, after all boosts are added**, to the nearest whole number (.5 rounds up).

### Step 0 results

- All seven named issues exist under those names.
- Construction and Activation track work per housing, so Sweep & Balance and Spare Optics work as written.
- The fiscal year runs January to December, so Summer Season works as written.
- Bottleneck: one engine function (`E.bottleneck`: a full milestone with the longest queue) that the board and Utilization Alarm both use.
- Sent back to Design: only a lost Risky choice on "City requests more drawings" does it (about 2 a year). A Job carries a "sent back" mark. The five cards that depend on it (As-Built Library, Billable Revisions, Resubmittal Day, Knows a Guy, Lucky Stamp) stay; **the Issues overhaul adds more ways to be sent back, aiming for about one a month.**
- Clears per week (good player, 20 seeds, Year 1): median 8, quartiles 6 and 9. N is set in section 11.

---

## 4. Draft rules

`config.dealing`: `{ starWeight: 1/3, previousWeight: 0.25, maxPerMilestone: 2, maxFiscal: 1 }`.

1. **Tier roll kept:** C 55 / B 30 / A 12 / S 3 (Activation Lead as before). Fiscal Close has no tier.
2. **★ cards** are offered about **a third as often**: draw weight 1/3 against 1 *(Balance)*.
3. **No duplicates** within one draft. Family choice is a weighted draw without replacement.
4. **Cards from the previous draft** (every card shown in it, rerolled-away ones too) get weight ×0.25 in the next draft *(Balance)*.
5. **Running week cards are not offered again** until they end, a one-week card in its last week too.
6. **Spread:** a draft never offers 3 or more cards from one milestone; at most 2 from one milestone.
7. **At most one Fiscal Close card** per draft, except where Fiscal Close Champion adds its guaranteed one.
8. **Held families stay out:** equipped cards, running week cards, next week's cards, Ready cards and the reserved card's family.
9. **Rerolls** keep the rule of avoiding families already offered in this draft, on top of the rules above. Planning Offsite's free rerolls add to Design Lead's.
10. **Opening draft:** the cards marked **Opening** (plain, always-on year perks: 7 per milestone, 35 in all). One offer per milestone, C/B only, Capacity Lead's extra cards and tier rise, no reroll, reserve or Fiscal Close. No ★, risk/reward or week cards.
11. **★ on the card face:** a small ★ after the tier letter, in the rarity colour.

**Fiscal Close Champion:** after a reroll its guaranteed card is one not yet offered in this draft; reserving it refills the slot with another Fiscal Close card not yet offered, if one is left.

### Test options

For hand tests and the browser flows; nothing changes without them, and a run that uses one is recorded as custom settings.

- **`?pool=<group>`** (`ce`, `design`, `permitting`, `construction`, `activation`, `fc`): every draft, the opening draft too, deals only that group's cards, with the spread rule lifted.
- **`?offer=<card>,<card>,...`**: the named cards are dealt first in every draft, in the order given (in the opening draft only the Opening cards), unless held or rerolled away in that draft. A card is named by its name with hyphens (`rubber-stamp`), its id (`ce-rubberStamp`) or its id with hyphens, in any case. Works with `?pool=` and `?seed=`. The engine side is `config.testOffer` (family ids); the browser tests' fixtures use it with `PLAIN_CARDS` (the plain speed and slot cards). Every card's name to type is listed in `tests/browser/README.md`.

---

## 5. Bug fixes folded in

1. Plurals for every rate and count ("1 time a second", "1 workday").
2. Strong Finish's face says it needs 3+ clears; any condition in a card's trigger is in its description too.
3. Champion no longer repeats a Fiscal Close card after a reroll (section 4).
4. Reserving the Champion card no longer leaves the month-close draft with no Fiscal Close card (section 4).
5. Boosted whole-number values are rounded once (rule 18). Stacked boosts can now move a slot card: +4 slots with +15% and +40% is 6.2 → 6. *(Balance can revisit.)*
6. The dead `state.nextWeekCards` filter in `draftPool` is folded into the held list (section 4, rule 8).

---

## 6. Capacity Engineering (35)

P = year perk, W = week card. Flags: **16.3** = in the 16.3 game (id and numbers kept); **Opening** = in the opening draft; **★** = offered a third as often; **Ready** = waits until used; **tag** = its warning tag's word.

| # | Card | Kind | Effect (C / B / A / S) | Trigger | Flags |
|---:|---|---|---|---|---|
| 1 | Load Study Fast Track | P | Capacity Engineering works 10 / 20 / 35 / 50% faster. | Always on. | 16.3, Opening |
| 2 | Survey Buffer | P | Work that issues add to Capacity Engineering is 25 / 40 / 60 / 80% smaller (not slot losses, slowdowns or stops; Issues v2). | An issue adds Capacity Engineering work. | 16.3, Opening |
| 3 | Capacity Sign-off Bonus | P | +20 / 40 / 60 / 100 bonus passings once per Big Job (over 150 passings) that completes Capacity Engineering. Paid when the whole Job clears. | A Job with over 150 passings completes Capacity Engineering. | 16.3 |
| 4 | Hub Batch Review | P | 10 / 20 / 30 / 45% less Capacity Engineering work for a Job that starts Capacity Engineering right after a Job from the same hub. | Consecutive same-hub start in Capacity Engineering. | 16.3, Opening |
| 5 | Stale Ticket Sweep | P | Jobs that waited 1+ day in the Capacity Engineering queue work 20 / 35 / 50 / 75% faster once started. | Job queued 1+ work day before starting Capacity Engineering. | 16.3, Opening |
| 6 | Single-Drop Lane | P | Small Jobs (150 passings or fewer) work 15 / 30 / 50 / 75% faster in Capacity Engineering. | Job has 150 passings or fewer. | 16.3, Opening |
| 7 | Sticky-Note Queue | P | Capacity Engineering Jobs start smallest first (fewest passings) and work 5 / 10 / 15 / 20% faster. | A Job joins the Capacity Engineering queue. |  |
| 8 | Peak Season Forecast | P | Capacity Engineering works 3 / 5 / 9 / 12% faster for each Job waiting in its queue (up to 5 Jobs). | Jobs wait in the Capacity Engineering queue. |  |
| 9 | Pivot Table Wizard | P | Follow Ups on Capacity Engineering Jobs are worth 25 / 45 / 70 / 100% more, automatic ones too. | A Follow Up on a Capacity Engineering Job. | Opening |
| 10 | Peak-Hour Snapshot | P | The first Job to start Capacity Engineering each week starts 20 / 35 / 60 / 80% done. | The week's first Capacity Engineering start. | ★ |
| 11 | Clean Handoff | P | Jobs finishing Capacity Engineering go to the front of the Design queue and need 3 / 5 / 9 / 12% less Design work. | A Job finishes Capacity Engineering. |  |
| 12 | Headroom Margin | P | Jobs finishing Capacity Engineering deliver 2 / 4 / 6 / 8% more raw passings when they clear. | A Job finishes Capacity Engineering. | ★ |
| 13 | Overbuilt Node | P | Big Jobs (over 150 passings) work 10 / 20 / 30 / 40% faster in Capacity Engineering. | Job has over 150 passings. | Opening |
| 14 | Second Opinion | P | Risky choices on Capacity Engineering issues win 5 / 10 / 15 / 20% more often (up to an 80% chance). | A Capacity Engineering issue. |  |
| 15 | Near-Miss Reporting | P | A lost Risky choice on a Capacity Engineering issue pays 20 / 40 / 70 / 100 bonus passings. | A Capacity Engineering Risky choice is lost. |  |
| 16 | Data Hygiene Audit | P | Capacity Engineering issues are 10 / 20 / 30 / 40% less likely. | A Capacity Engineering issue is planned. |  |
| 17 | Spreadsheet of Truth | P | Every 5th Job to finish Capacity Engineering pays 50 / 90 / 145 / 200 bonus passings. Paid when the whole Job clears. | The 5th, 10th, 15th... Job finishes Capacity Engineering. |  |
| 18 | Utilization Alarm | P | While Capacity Engineering is the bottleneck (full, with the longest queue), it works 15 / 25 / 45 / 60% faster. | Capacity Engineering is the bottleneck. |  |
| 19 | Ahead of Schedule | P | While the Capacity Engineering queue is empty, Design works 10 / 20 / 30 / 40% faster. | No Job waits in the Capacity Engineering queue. |  |
| 20 | Desk Assistant | P | Follows up on the oldest Capacity Engineering Job automatically, 0.5 / 0.75 / 1 / 1.25 time(s) a second. | Always on while the week runs. |  |
| 21 | Tribal Knowledge | P | Capacity Engineering works 1 / 2 / 3 / 4% faster for each week in a row without an issue there (up to 10 weeks). An issue resets the count. | A week ends with no Capacity Engineering issue. |  |
| 22 | Capacity Committee | P | Capacity Engineering has 1 slot fewer, but Jobs finishing it deliver 5 / 10 / 15 / 20% more raw passings when they clear. | A Job finishes Capacity Engineering. |  |
| 23 | Shadow Analyst | P | When every Capacity Engineering slot is busy, the first Job waiting in the queue still moves along at 25 / 45 / 70 / 100% speed. | Every Capacity Engineering slot is busy. | ★ |
| 24 | CE Overtime | W | +1 / 2 / 3 / 4 Capacity Engineering slot(s). | Always on during next week. | 16.3 |
| 25 | Monday Intake Blitz | W | Capacity Engineering works 25 / 50 / 75 / 100% faster on Monday and Tuesday. | Monday-Tuesday of next week. | 16.3 |
| 26 | Weekend Load Study | W | Every active Capacity Engineering Job starts next week 0.5 / 1 / 1.5 / 2 workday(s) further along. | Start of next week. |  |
| 27 | Triple-Shot Analyst | W | Follow Ups on Capacity Engineering Jobs do 2 / 2.5 / 3 / 4 times the work, automatic ones too. | A Follow Up on a Capacity Engineering Job next week. |  |
| 28 | Load Study Marathon | W | Capacity Engineering works 50 / 75 / 115 / 150% faster, but Design works 20% slower. | Always on during next week. |  |
| 29 | Borrowed Designer | W | +2 / 3 / 4 / 5 Capacity Engineering slot(s), but Design has 1 slot fewer. | Always on during next week. |  |
| 30 | Issue Freeze | W | 50 / 65 / 80 / 100% chance that a Capacity Engineering issue planned for next week is called off. | A Capacity Engineering issue is planned for next week. |  |
| 31 | Rubber Stamp | W | The next Risky choice on a Capacity Engineering issue wins for sure and pays 20 / 40 / 70 / 100 bonus passings. | The next Capacity Engineering Risky choice. | ★, Ready |
| 32 | Bulk Survey Pull | W | Every Job waiting in the Capacity Engineering queue when next week starts is 10 / 20 / 30 / 40% done. | Start of next week. |  |
| 33 | End-of-Week Flush | W | When next week ends, every Capacity Engineering Job more than 70 / 60 / 50 / 40% done finishes Capacity Engineering. | End of next week. | ★ |
| 34 | Planning Offsite | W | Capacity Engineering does no work next week, Follow Ups included. Then +1 reroll token and 1 / 2 / 3 / 4 free reroll(s) at the draft. | All next week; the draft after it. |  |
| 35 | Capacity Bonus Week | W | Each Job finishing Capacity Engineering next week pays 30 / 55 / 85 / 120 bonus passings. Paid when the whole Job clears. | A Job finishes Capacity Engineering next week. |  |

---

## 7. Design (35)

| # | Card | Kind | Effect (C / B / A / S) | Trigger | Flags |
|---:|---|---|---|---|---|
| 1 | Design Fast Track | P | Design works 10 / 20 / 35 / 50% faster. | Always on. | 16.3, Opening |
| 2 | Redline Shield | P | Work that issues add to Design is 25 / 40 / 60 / 80% smaller (not slot losses, slowdowns or stops; Issues v2). | An issue adds Design work. | 16.3, Opening |
| 3 | Design Approval Bonus | P | +20 / 40 / 60 / 100 bonus passings once per Big Job (over 150 passings) that completes Design. Paid when the whole Job clears. | A Job with over 150 passings completes Design. | 16.3 |
| 4 | Hub Template Reuse | P | 10 / 20 / 30 / 45% less Design work for a Job that starts Design right after a Job from the same hub. | Consecutive same-hub start in Design. | 16.3, Opening |
| 5 | Backlog Triage | P | Jobs that waited 1+ day in the Design queue work 20 / 35 / 50 / 75% faster once started. | Job queued 1+ work day before starting Design. | 16.3, Opening |
| 6 | Simple Route Lane | P | Small Jobs (150 passings or fewer) work 15 / 30 / 50 / 75% faster in Design. | Job has 150 passings or fewer. | 16.3, Opening |
| 7 | Redline Reader | P | Follow Ups on Design Jobs are worth 25 / 45 / 70 / 100% more, automatic ones too. | A Follow Up on a Design Job. | Opening |
| 8 | Copy-Paste Engineering | P | A Job from the same hub as the last Job to finish Design starts Design 20 / 35 / 60 / 80% done. | A Job starts Design after one from its hub finished it. | ★ |
| 9 | As-Built Library | P | Jobs sent back work 25 / 45 / 70 / 100% faster in the milestone they were sent back to, for that visit (Issues v2). | A Job sent back works where it was sent. |  |
| 10 | Pole Loading Shortcut | P | Big Jobs (over 150 passings) work 10 / 20 / 30 / 40% faster in Design. | Job has over 150 passings. | Opening |
| 11 | Satellite Walkout | P | Design issues are 10 / 20 / 30 / 40% less likely. | A Design issue is planned. |  |
| 12 | Plan B Route | P | After a lost Risky choice on a Design issue, Design works 10 / 20 / 30 / 40% faster for the rest of the week. | A Design Risky choice is lost. |  |
| 13 | Peer Pressure | P | A won Risky choice on a Design issue also takes 0.5 / 1 / 1.5 / 2 workday(s) off that Job's Design work (not on issues that hit all of Design). | A Design Risky choice is won. |  |
| 14 | Busy Board | P | While every Design slot is busy, Design works 10 / 20 / 30 / 40% faster. | Every Design slot is busy. |  |
| 15 | Sheet Set Standards | P | Your Design week cards are 20 / 35 / 60 / 80% stronger. | A Design week card is in play. |  |
| 16 | Senior Drafter | P | The oldest active Design Job works 50 / 90 / 145 / 200% faster. | Always on. | ★ |
| 17 | Overdesign | P | Jobs need 10% more Design work, but deliver 4 / 6 / 9 / 12% more raw passings when they clear. | A Job starts and finishes Design. | ★ |
| 18 | Standard Details | P | Design works 2 / 4 / 6 / 8% faster for each Job that finished it this month (up to 5 Jobs). The count resets at each month's end. | A Job finishes Design. |  |
| 19 | Deadline Panic | P | Design works 20 / 35 / 60 / 80% faster on Thursdays. | Thursday. |  |
| 20 | Interns | P | +1 Design slot. A Job that starts in it works at 25 / 40 / 55 / 75% speed until it finishes Design. | A Job starts in the extra slot. |  |
| 21 | Rubber Ducky Review | P | After a lost Risky choice on a Design issue, the next Design issue planned has a 50 / 65 / 80 / 100% chance to be called off. | A Design Risky choice is lost. |  |
| 22 | Clean Plot | P | Jobs finishing Design need 5 / 10 / 15 / 20% less Permitting work. | A Job finishes Design and needs a permit. |  |
| 23 | Macro Drafter | P | Follows up on the oldest Design Job automatically, 0.5 / 0.75 / 1 / 1.25 time(s) a second. | Always on while the week runs. |  |
| 24 | Contract Drafters | W | +1 / 2 / 3 / 4 Design slot(s). | Always on during next week. | 16.3 |
| 25 | Design Sprint Kickoff | W | Design works 25 / 50 / 75 / 100% faster on Monday and Tuesday. | Monday-Tuesday of next week. | 16.3 |
| 26 | Design Charrette | W | Design works 50 / 75 / 115 / 150% faster, but Permitting works 20% slower. | Always on during next week. |  |
| 27 | Crunch Week | W | Design works 50 / 90 / 145 / 200% faster, but Design issues are twice as likely. | Always on during next week. |  |
| 28 | Redline Party | W | Each of your Follow Ups on a Design Job also follows up on the next 1 / 2 / 3 / 4 active Design Job(s) in line (your own clicks only). | Your Follow Up on a Design Job next week. |  |
| 29 | Loaner Drafter | W | +2 / 3 / 4 / 5 Design slot(s), but Capacity Engineering has 1 slot fewer. | Always on during next week. |  |
| 30 | Template Sprint | W | Jobs that start Design next week need 10 / 20 / 30 / 40% less Design work. | A Job starts Design next week. |  |
| 31 | Stamp Day | W | Jobs finishing Design go to the front of the Permitting queue and start Permitting 10 / 20 / 30 / 40% done. | A Job finishes Design next week and needs a permit. | ★ |
| 32 | Reviewer Back From PTO | W | 50 / 65 / 80 / 100% chance that a Design issue planned for next week is called off. | A Design issue is planned for next week. |  |
| 33 | Second Chance | W | The next lost Risky choice on a Design issue is rolled again once, 5 / 10 / 15 / 20% more likely to win (up to a 95% chance; Issues v2). | The next Design Risky choice that is lost. | ★, Ready |
| 34 | Easement Signed | W | The next Right-of-way conflict is covered: no delay, no choice, and it pays 20 / 35 / 60 / 80 bonus passings. | The next Right-of-way conflict. | Ready |
| 35 | Field Day | W | Design does no work next week, Follow Ups included. Design issues are called off for 2 / 3 / 4 / 5 week(s), counting that one. | All next week, and the weeks after it. |  |

---

## 8. Permitting (35)

Only some Jobs need a permit (about 63% since Build 20, 36% before), so these cards act on fewer Jobs than other milestones' cards.

| # | Card | Kind | Effect (C / B / A / S) | Trigger | Flags |
|---:|---|---|---|---|---|
| 1 | Permit Expediter | P | Permitting works 10 / 20 / 35 / 50% faster. | Always on. | 16.3, Opening |
| 2 | Resubmittal Kit | P | Work that issues add to Permitting is 25 / 40 / 60 / 80% smaller (not slot losses, slowdowns or stops; Issues v2). | An issue adds Permitting work. | 16.3, Opening |
| 3 | Permit Issued Bonus | P | +20 / 40 / 60 / 100 bonus passings once per multi-housing Job that completes Permitting. Paid when the whole Job clears. | A Job with 2+ housings completes Permitting. | 16.3 |
| 4 | Same-Municipality Bundle | P | 10 / 20 / 30 / 45% less Permitting work for a Job that starts Permitting right after a Job from the same hub. | Consecutive same-hub start in Permitting. | 16.3, Opening |
| 5 | Aged Permit Escalation | P | Jobs that waited 1+ day in the Permitting queue work 20 / 35 / 50 / 75% faster once started. | Job queued 1+ work day before starting Permitting. | 16.3, Opening |
| 6 | Over-the-Counter Lane | P | Single-housing Jobs work 15 / 30 / 50 / 75% faster in Permitting. | Job has exactly 1 housing. | 16.3, Opening |
| 7 | Phone Tag Champion | P | Follow Ups on Permitting Jobs are worth 25 / 45 / 70 / 100% more, automatic ones too. | A Follow Up on a Permitting Job. | Opening |
| 8 | Knows a Guy | P | Permitting issues never send a Job back; they add 1.5 / 1 / 0.8 / 0.5 workday(s) of Permitting work instead (Issues v2: every Permitting issue, Safe too). | A Permitting issue would send a Job back. | ★ |
| 9 | Traffic Control Templates | P | A lost Risky choice on Traffic control plan rejected costs 25 / 40 / 60 / 80% less (Issues v2: its workdays and lost passings). | A Risky choice on Traffic control plan rejected is lost. |  |
| 10 | Billable Revisions | P | Each Job sent back pays 60 / 110 / 170 / 240 bonus passings (Issues v2: any send-back). | A Job is sent back. |  |
| 11 | Same-Day Permit | P | Single-housing Jobs have a 10 / 20 / 30 / 40% chance to finish Permitting the moment they start it. | A single-housing Job starts Permitting. | ★ |
| 12 | Neighborhood Batch | P | While 2+ Jobs from the same hub are in Permitting, they work 10 / 20 / 30 / 40% faster. | 2+ Jobs from one hub are in Permitting. |  |
| 13 | Auto-Dialer | P | Follows up on the oldest Permitting Job automatically, 0.5 / 0.75 / 1 / 1.25 time(s) a second. | Always on while the week runs. |  |
| 14 | Fax Machine | P | Permitting works 30 / 55 / 85 / 120% faster, but the fax jams on the Monday of each month's Week 4: no Permitting work that day. | Always on; jams on Week 4 Mondays. | ★, tag JAMMED |
| 15 | Permit Calendar | P | Permitting works 20 / 35 / 60 / 80% faster in the last week of each month. | The last week of a month. |  |
| 16 | Long Wait Payoff | P | Jobs that waited 2+ days in the Permitting queue deliver 2 / 4 / 6 / 8% more raw passings when they clear. | A Job that waited 2+ days finishes Permitting. | ★ |
| 17 | Pre-Filed | P | Jobs arriving from Design start Permitting 10 / 20 / 30 / 40% done. | A Job starts Permitting. | Opening |
| 18 | Counter Donuts | P | +1 / 2 / 3 / 4 Permitting slot(s) on Mondays and Tuesdays. | Monday and Tuesday. |  |
| 19 | Priority Lane | P | Multi-housing Jobs start Permitting before single-housing ones and work 5 / 10 / 15 / 20% faster there. | A Job joins the Permitting queue. |  |
| 20 | Paper Trail | P | Each Permitting issue you take Safe pays 30 / 55 / 85 / 120 bonus passings. | A Safe choice on a Permitting issue. |  |
| 21 | Clean Record | P | A month with no Permitting issue pays 100 / 175 / 290 / 400 bonus passings at its close. | A month ends with no Permitting issue. |  |
| 22 | Inspection Ready | P | Jobs finishing Permitting need 5 / 10 / 15 / 20% less Construction work. | A Job finishes Permitting. |  |
| 23 | Rush Fee | P | Permitting works 25 / 45 / 70 / 100% faster, but each Job finishing Permitting costs 10 bonus passings (no more than the bank holds). | A Job finishes Permitting. |  |
| 24 | Permit Runner | W | +1 / 2 / 3 / 4 Permitting slot(s). | Always on during next week. | 16.3 |
| 25 | Monday Filing Push | W | Permitting works 25 / 50 / 75 / 100% faster on Monday and Tuesday. | Monday-Tuesday of next week. | 16.3 |
| 26 | Camp Out at City Hall | W | Permitting works 50 / 75 / 115 / 150% faster, but Design has 1 slot fewer. | Always on during next week. |  |
| 27 | Speed Dial | W | Each of your Follow Ups on a Permitting Job pays 1 / 2 / 3 / 4 bonus passing(s), up to 200 a week (your own clicks only). | Your Follow Up on a Permitting Job next week. |  |
| 28 | Council Recess | W | No Permitting issues next week, but Permitting works 20 / 15 / 10 / 5% slower. | All next week. |  |
| 29 | Expedite Fee | W | When next week starts, 1 / 2 / 3 / 4 queued Permitting Job(s) start 50% done for 50 bonus passings each, as many as the bank covers. | Start of next week. |  |
| 30 | Resubmittal Day | W | The next Job sent back returns at once to where it came from, its progress restored plus 10 / 20 / 30 / 40% more (Issues v2). | The next Job sent back. | ★, Ready |
| 31 | Blanket Week | W | A Job that starts Permitting next week while another Job from its hub is there needs 20 / 30 / 45 / 60% less work. | A Job starts Permitting next week. |  |
| 32 | Walk-In Window | W | Single-housing Jobs that start Permitting next week need 30 / 45 / 70 / 90% less Permitting work. | A single-housing Job starts Permitting next week. |  |
| 33 | Holiday Week | W | Permitting does no work next week, Follow Ups included, then works 100 / 140 / 195 / 250% faster the week after. | Next week and the week after. | 2 weeks, tag HOLIDAY |
| 34 | TCP Pre-Approved | W | The next Traffic control plan rejected is covered: no delay, no choice, and it pays 20 / 35 / 60 / 80 bonus passings. | The next Traffic control plan rejected. | Ready |
| 35 | Lucky Stamp | W | The next lost Risky choice that would send a Job back, in any milestone, adds 1 / 0.8 / 0.5 / 0.3 workday(s) instead (Issues v2). | The next Risky loss that would send a Job back. | ★, Ready |

---

## 9. Construction (35)

Construction works one housing at a time.

| # | Card | Kind | Effect (C / B / A / S) | Trigger | Flags |
|---:|---|---|---|---|---|
| 1 | Crew Productivity | P | Construction works 10 / 20 / 35 / 50% faster. | Always on. | 16.3, Opening |
| 2 | Locate Shield | P | Work that issues add to Construction is 25 / 40 / 60 / 80% smaller (not slot losses, slowdowns or stops; Issues v2). | An issue adds Construction work. | 16.3, Opening |
| 3 | Build Complete Bonus | P | +20 / 40 / 60 / 100 bonus passings once per multi-housing Job that completes Construction. Paid when the whole Job clears. | A Job with 2+ housings completes Construction. | 16.3 |
| 4 | Crew Check-In | P | Follows up on the oldest Construction Job automatically, 1 / 1.25 / 2 / 2.5 time(s) a second. | Always on while the week runs. | 16.3 |
| 5 | Hub Staging Yard | P | 10 / 20 / 30 / 45% less Construction work for a Job that starts Construction right after a Job from the same hub. | Consecutive same-hub start in Construction. | 16.3, Opening |
| 6 | Idle Site Restart | P | Jobs that waited 1+ day in the Construction queue work 20 / 35 / 50 / 75% faster once started. | Job queued 1+ work day before starting Construction. | 16.3, Opening |
| 7 | Single-Housing Crew | P | Single-housing Jobs work 15 / 30 / 50 / 75% faster in Construction. | Job has exactly 1 housing. | 16.3, Opening |
| 8 | Foreman's Whistle | P | Follow Ups on Construction Jobs are worth 25 / 45 / 70 / 100% more, automatic ones too. | A Follow Up on a Construction Job. | Opening |
| 9 | Hydro-Vac Truck | P | Locate miss is 50 / 65 / 80 / 100% less likely: a chance to call it off each time it is planned. | A Locate miss is planned. | ★ |
| 10 | Boring Machine | P | Multi-housing Jobs work 10 / 20 / 30 / 40% faster in Construction. | Job has 2+ housings. | Opening |
| 11 | Aerial Strand Crew | P | Each Job's first housing builds 20 / 35 / 60 / 80% faster. | A Job's first housing is built. |  |
| 12 | Crew Morale | P | Each housing built this week makes Construction 1 / 1.5 / 2.5 / 3% faster for the rest of the week, up to 15%. | A housing is built. |  |
| 13 | Spare Parts Van | P | Each Construction issue gives +1 Construction slot for 1 / 2 / 3 / 4 full workday(s), carried into next week if the week ends first. | A Construction issue comes up. |  |
| 14 | Summer Season | P | Construction works 20 / 35 / 60 / 80% faster June to August, but 10% slower in December and January. | June to August; December and January. | tag SLOW |
| 15 | Traffic Flagger | P | Construction issues are 10 / 20 / 30 / 40% less likely: a chance to call each planned one off. | A Construction issue is planned. |  |
| 16 | Subcontractor | P | +1 / 2 / 3 / 4 Construction slot(s), but a Job that starts in one needs 10% more Construction work. | A Job starts in a Subcontractor slot. | ★ |
| 17 | Bonus Drops | P | Each housing built adds 1 / 2 / 3 / 4% to its Job's raw passings when it clears. | A housing is built. | ★ |
| 18 | Daily Huddle | P | Construction works 20 / 35 / 60 / 80% faster on Mondays. | Mondays. |  |
| 19 | Material Stockpile | P | Jobs arriving in Construction start their first housing 10 / 20 / 30 / 40% done. | A Job arrives in Construction. |  |
| 20 | Lowball Bid | P | Construction works 25 / 45 / 70 / 100% faster, but Construction issues are 50% more likely. | Always on. |  |
| 21 | Safety Bonus | P | A week with no Construction issue pays 30 / 55 / 85 / 120 bonus passings. | A week ends with no Construction issue. |  |
| 22 | Crew Swap | P | When a housing is built, its crew gives the oldest other active Construction Job 0.25 / 0.5 / 0.75 / 1 workday(s) of progress. | A housing is built. | ★ |
| 23 | Restoration Crew | P | Jobs finishing Construction need 5 / 10 / 15 / 20% less Activation work. | A Job finishes Construction. |  |
| 24 | Second Crew | W | +1 / 2 / 3 / 4 Construction slot(s). | Always on during next week. | 16.3 |
| 25 | Early Mobilization | W | Construction works 25 / 50 / 75 / 100% faster on Monday and Tuesday. | Monday-Tuesday of next week. | 16.3 |
| 26 | Double Shift | W | Construction works 50 / 75 / 115 / 150% faster, but Activation has 1 slot fewer. | Always on during next week. |  |
| 27 | Pizza Lunch | W | Follow Ups on Construction Jobs count ×2 / 2.5 / 3 / 4 next week, automatic ones too. | A Follow Up on a Construction Job next week. |  |
| 28 | Mutual Aid | W | +2 / 3 / 4 / 5 Construction slots on Monday and Tuesday next week. | Monday and Tuesday next week. |  |
| 29 | Paint Marks Week | W | No Locate miss next week, and Construction works 10 / 20 / 30 / 40% faster. | All next week. |  |
| 30 | Rain Delay | W | No Construction work next Monday and Tuesday, Follow Ups included; then Construction works 100 / 140 / 195 / 250% faster the rest of the week. | Next week: Monday and Tuesday, then Wednesday to Friday. | tag RAIN |
| 31 | Crew Bonus Pay | W | Each housing built next week pays 10 / 20 / 30 / 40 bonus passings. | A housing is built next week. |  |
| 32 | Punch-List Day | W | When next week ends, every Job with one housing left to build finishes it, if that housing is over 60 / 45 / 30 / 15% built. | The end of next week. | ★ |
| 33 | Equipment Rental | W | Jobs with 3+ housings work 30 / 45 / 70 / 90% faster in Construction next week. | A Job with 3+ housings, next week. |  |
| 34 | Inspector On Site | W | Jobs finishing Construction next week jump to the front of the Activation queue, and Activation works 10 / 20 / 30 / 40% faster on them. | A Job finishes Construction next week. |  |
| 35 | Crew on Standby | W | The next Crew no-show is covered: no delay, no choice, and it pays 20 / 35 / 60 / 80 bonus passings. | The next Crew no-show. | Ready |

---

## 10. Activation (35)

Jobs clear and are scored here, so raw-passing effects pay out at once.

| # | Card | Kind | Effect (C / B / A / S) | Trigger | Flags |
|---:|---|---|---|---|---|
| 1 | Splice Crew Surge | P | Activation works 10 / 20 / 35 / 50% faster. | Always on. | 16.3, Opening |
| 2 | Light Level Buffer | P | Work that issues add to Activation is 25 / 40 / 60 / 80% smaller (not slot losses, slowdowns or stops; Issues v2). | An issue adds Activation work. | 16.3, Opening |
| 3 | Activation Credit | P | +20 / 40 / 60 / 100 bonus passings once per multi-housing Job that completes Activation. Paid when the whole Job clears. | A Job with 2+ housings completes Activation. | 16.3 |
| 4 | Same-Hub Cut Night | P | 10 / 20 / 30 / 45% less Activation work for a Job that starts Activation right after a Job from the same hub. | Consecutive same-hub start in Activation. | 16.3, Opening |
| 5 | Overdue Cut Priority | P | Jobs that waited 1+ day in the Activation queue work 20 / 35 / 50 / 75% faster once started. | Job queued 1+ work day before starting Activation. | 16.3, Opening |
| 6 | Quick Cut Lane | P | Single-housing Jobs work 15 / 30 / 50 / 75% faster in Activation. | Job has exactly 1 housing. | 16.3, Opening |
| 7 | Bridge Line Regular | P | Follow Ups on Activation Jobs are worth 25 / 45 / 70 / 100% more, automatic ones too. | A Follow Up on an Activation Job. | Opening |
| 8 | Fusion Splicer | P | Light levels failing is 50 / 65 / 80 / 100% less likely: a chance to call it off each time it is planned. | Light levels failing is planned. | ★ |
| 9 | Cut Sheet | P | Multi-housing Jobs work 10 / 20 / 30 / 40% faster in Activation. | Job has 2+ housings. | Opening |
| 10 | Remote Turn-Up | P | Follows up on the oldest Activation Job automatically, 0.5 / 0.75 / 1 / 1.25 time(s) a second. | Always on while the week runs. |  |
| 11 | Night Owl NOC | P | Activation works 20 / 35 / 60 / 80% faster on Wednesdays and Thursdays. | Wednesday and Thursday. |  |
| 12 | Light Meter Calibration | P | Activation issues are 10 / 20 / 30 / 40% less likely: a chance to call each planned one off. | An Activation issue is planned. |  |
| 13 | First Light | P | The first Job to clear each week delivers 5 / 10 / 15 / 20% more raw passings. | The week's first clear. | ★ |
| 14 | Soft Launch | P | Jobs clear with 10 / 15 / 20 / 25% of their Activation work still left, but deliver 5% fewer raw passings. | A Job starts Activation. |  |
| 15 | Customer Waitlist | P | Each Job that clears pays bonus passings worth 2 / 4 / 6 / 8% of its passings. | A Job clears. |  |
| 16 | Sweep & Balance | P | Within a Job, each housing after the first works 5 / 10 / 15 / 20% faster in Activation. | A Job's second housing or later. |  |
| 17 | Hot Cut | P | A Job that starts Activation without waiting in its queue works 25 / 45 / 70 / 100% faster there. | A Job walks straight into a free Activation slot. | ★ |
| 18 | Double-Booked Window | P | +1 Activation slot, but Activation issues are 50 / 40 / 30 / 20% more likely. | Always on. |  |
| 19 | Cutover Calendar | P | Activation works 30 / 55 / 85 / 120% faster in the week after each month close. | The first week of a month. |  |
| 20 | Five-Star Install | P | Each Job that clears has a 5 / 10 / 15 / 20% chance to pay bonus passings equal to its passings. | A Job clears. | ★ |
| 21 | Spare Optics | P | Light levels failing adds work to one housing instead of all, and 10 / 20 / 30 / 40% less. | Light levels failing comes up. |  |
| 22 | Pre-Provisioned | P | Jobs arriving from Construction start Activation 10 / 20 / 30 / 40% done, every housing. | A Job arrives in Activation. |  |
| 23 | Truck Roll Avoidance | P | Activation works 25 / 45 / 70 / 100% faster, but clearing Jobs deliver 3% fewer raw passings. | Always on. |  |
| 24 | Extra Cut Window | W | +1 / 2 / 3 / 4 Activation slot(s). | Always on during next week. | 16.3 |
| 25 | Monday Cut Window | W | Activation works 25 / 50 / 75 / 100% faster on Monday and Tuesday. | Monday-Tuesday of next week. | 16.3 |
| 26 | All-Night Cutover | W | Activation works 50 / 75 / 115 / 150% faster, but Construction has 1 slot fewer. | All next week. |  |
| 27 | Hold Music | W | Follow Ups on Activation Jobs do 2 / 2.5 / 3 / 4 times the work, automatic ones too. | A Follow Up on an Activation Job next week. |  |
| 28 | Change Freeze | W | No Activation issues next week; Activation has 1 slot fewer but works 5 / 10 / 15 / 20% faster. | All next week. |  |
| 29 | Clean Bill | W | The next Activation issue is covered: no delay, no choice, and it pays 20 / 35 / 60 / 80 bonus passings. | The next Activation issue. | Ready |
| 30 | Launch Week | W | Jobs clearing next week deliver 5 / 10 / 15 / 20% more raw passings. | A Job clears next week. | ★ |
| 31 | Bonus Turn-Up | W | Each Job clearing next week pays 30 / 55 / 85 / 120 bonus passings. | A Job clears next week. |  |
| 32 | Mass Cutover | W | When next week ends, every Activation Job over 85 / 75 / 65 / 55% done clears. | The end of next week. | ★ |
| 33 | Field Verification | W | Jobs that start Activation next week need 10 / 20 / 30 / 40% less Activation work. | A Job starts Activation next week. |  |
| 34 | Customer Callback | W | Jobs clearing next week count 1.25 / 1.5 / 1.75 / 2× for Fiscal Close cards. | A Job clears next week: it counts as 1.25 / 1.5 / 1.75 / 2 clears, and its passings 1.25 / 1.5 / 1.75 / 2× in their payouts. |  |
| 35 | Quiet Night | W | Activation does no work next week, Follow Ups included. The week after, it clears 1 / 2 / 3 / 4 Job(s) at once, the oldest there first. | Next week, then the week after: Jobs already in Activation (oldest first), then new arrivals. | 2 weeks, tag QUIET |

---

## 11. Fiscal Close (10)

No tier. Take a perk slot. Pay bonus passings only. Fiscal Close Champion's further levels raise every share (and Clearing Streak's cap) by 10% a level. Audit Proof pays 25% of the other cards' payouts (sign-offs, week cards, other Fiscal Close lines) counted before their own boosts, so it and Champion add (rule 7). Customer Callback's week weights clears and passings (rule 17). Big Job Energy and Hub Hat Trick pay on the Job lines; the others pay at the week, month or quarter close and show on the Settlement tab.

| # | Card | Effect | Trigger | Flags |
|---:|---|---|---|---|
| 1 | Same Hub, Same Night | Bonus passings worth 50% of the passings of the first pair of same-hub Jobs to clear in a week. | Two cleared Jobs share a hub (pair chosen by clear time, then Job ID). | 16.3 |
| 2 | Strong Finish | Bonus passings worth 20% of the week's raw passings, in a week with 3+ clears. | 3+ Jobs clear in the week. | 16.3 |
| 3 | Clean Sweep | Bonus passings worth 10% of the month's raw passings, in a month where every week had 5+ clears. | Every week of the month clears 5+ Jobs; paid at the month close. |  |
| 4 | Over Goal | At a month close, bonus passings worth 25% of the amount the month beat its goal by, on top of the month-end payout. | The month beats its goal. |  |
| 5 | Big Job Energy | Bonus passings worth 15% of the passings of each Job with 4+ housings that clears. | A Job with 4+ housings clears. |  |
| 6 | Hub Hat Trick | When 3 Jobs from the same hub clear in one week, they pay bonus worth 30% of their passings (once per hub each week). | A third Job from one hub clears in the week. |  |
| 7 | Quarter Close | At each quarter close, bonus passings worth 5% of the quarter's raw passings, on top of the quarterly budget. | A quarter closes (Weeks 12, 24, 36 and the year's end). |  |
| 8 | Clearing Streak | Bonus passings worth 2% of the week's passings for each week in a row with 6+ clears, up to 20%. | A week clears 6+ Jobs; a week with fewer ends the streak. |  |
| 9 | Comeback Story | Bonus passings worth 20% of the month's raw passings, in a month below 75% of its goal after Week 3 that still beats it. | Behind after Week 3, then the month beats its goal. |  |
| 10 | Audit Proof | Bonus payouts from your other cards are 25% bigger: year perks, week cards and other Fiscal Close cards. | Another card pays bonus passings. |  |

**N (from Step 0):** Clean Sweep needs 5+ clears in every week of the month (met in about 64% of months by the autoplay player); Clearing Streak 6+ clears (78% of weeks, runs average about 4 weeks). The autoplay player never clicks, so real players may meet these a little more often. *(Balance)*

---

## 12. Ready cards, tags and counters

- **Ready** (rule 14): the hand's small card, the phone Perks sheet's chip ("· ready") and the report's chips, in violet; the Equipped tab lists them. A Ready card is used by the first trigger that fits, then leaves the hand.
- **"In effect now" tags** (`E.cardStatus`, hook `card-tag`): a card whose effect switches on and off shows a green **ON** tag on its hand card (the desktop minis, week cards, the phone Perks sheet and its chips) while its condition holds: a weekday, a month or season, a full or empty queue, a stack above 0, a timed slot, or a two-week card's week. A downside shows an orange tag with its word (Fax Machine JAMMED, Holiday Week HOLIDAY, Summer Season SLOW, Rain Delay RAIN, Quiet Night QUIET; STOPPED or SLOWER where a card names none) and a general note ("Fax Machine: Permitting jammed today"). Conditions on a Job's own make-up (housings, hub, age) count as always on. Always-on cards get no tag; no tag shows between weeks. 27 cards can show one: Monday Intake Blitz, Design Sprint Kickoff, Monday Filing Push, Early Mobilization, Monday Cut Window, Peak Season Forecast, Utilization Alarm, Ahead of Schedule, Tribal Knowledge, Plan B Route, Busy Board, Standard Details, Deadline Panic, Neighborhood Batch, Fax Machine, Permit Calendar, Counter Donuts, Holiday Week, Crew Morale, Spare Parts Van, Summer Season, Daily Huddle, Mutual Aid, Rain Delay, Night Owl NOC, Cutover Calendar, Quiet Night.
- **Counters** (`E.cardCounter`): a stacking, streak or "every Nth" card shows its running count on its full face where it is in play (the hand's hover face, the phone's details, the Equipped tab), never on a mini: Spreadsheet of Truth ("3 of 5 Jobs"), Tribal Knowledge ("+4% (2 weeks)"), Standard Details, Fax Machine (its next jam), Clean Record, Speed Dial (bonus this week of its cap), Crew Morale, Safety Bonus, First Light, Quiet Night (clears in its second week), Clean Sweep, Hub Hat Trick ("Best hub this week: 2 of 3 clears"), Clearing Streak ("Streak: 2 weeks") and Comeback Story ("Behind after Week 3: yes").

---

## 13. Issue lines that name cards

Each line of an issue option says what will really happen, and ends with " · " and every card that changes its odds, cost or outcome; the result after the roll shows the same line. The combined Risky line uses the adjusted chance.

- Knows a Guy and Lucky Stamp drop the send-back words: "City rejects: +1 workday of Permitting work · Knows a Guy".
- Easement Signed, TCP Pre-Approved, Crew on Standby and Clean Bill say "No delay" and what they pay.
- Rubber Stamp, Second Opinion, Second Chance, Near-Miss Reporting, Peer Pressure, Rubber Ducky Review, Traffic Control Templates, Paper Trail, Spare Optics and the issue-work shield cards are named where they act.
- Issue text counts "workday(s)", as the cards do.

---

## 14. Save data and release

- **Build 17, release 17.0** (save format 8), with a migration from Build 16. Existing hands, reserved cards and running week cards keep working; old saves start with an empty previous-draft memory and the `cards` random stream. Old saves keep their own copy of the card list, so **the migration replaces it with the new pool**. Any later release that adds cards must do the same.
- New state: previous-draft memory, stacks (Tribal Knowledge, Standard Details, Crew Morale, Clearing Streak), Fax Machine's week count, two-week cards, Planning Offsite's free rerolls, Ready cards, Job marks (sent back, extra slot, no wait), each milestone's last finished hub.
- History, Stats and the week report read every card (name, tier, payouts as bonus lines).

## 15. Build steps

On one branch, `cards-v2`, committed step by step and hand-tested in Firefox.

- **Step 0** (read-only report): the checks in section 3 and the clears-per-week spread.
- **Step 1:** 1a the card-definition format with 16.3's 43 families converted (every result unchanged); 1b the draft rules, the Champion fixes, the ★, the section 5 fixes, the engine bottleneck, the "sent back" mark, Ready cards, the issue-odds hook, queue placement on entry, Job marks for extra slots, and save Build 17.
- **Steps 2–6:** one milestone each (CE, Design, Permitting, Construction, Activation), each with a unit test per card and for the tier values, and a browser flow (`ce-cards`, `design-cards`, `permitting-cards`, `construction-cards`, `activation-cards`); each step began with fixes from the review of the one before.
- **Step 7:** the 8 new Fiscal Close cards (flow `fc-cards`).
- **Step 8:** final fixes (Hub Hat Trick's words, every settlement line's prefix, the plant-map word test), a simulation report, the full checks (unit tests, Firefox with the opt-in `draft-fit` and `name-widths`, Brave once, the phone check at 320, 375, 390 and 412 wide in the new flow `phone-check`) and these docs. Merge after a last hand check.

## 16. Step 8 simulation (summary)

The autoplay players (good, mixed-plus, passive; 24 seeds each, up to two years) on 17.0 against 16.3. The autoplay never clicks and never takes Risky on a Design issue, so click cards and Design Risky cards are not measured.

- **Repeats:** 0.4% of offered cards repeat one from the previous draft (16.3: 6.5%).
- **Year 1 wins out of 24:** good 13 (16.3: 15), mixed-plus 14 (16), passive 11 (12). No autoplay player wins Year 2 in either build.
- **Picks** moved from speed (54% → 40%) and slots (25% → 12%) towards issue cards (5% → 13%) and less work (7% → 13%).
- **Rarely acting:** the send-back cards, the cards that call off one milestone's issues, and the Permitting queue cards (Permitting almost never has a queue); Permit Runner is the most-taken card but rarely has a Job for its slots. Left for the Balance step.
