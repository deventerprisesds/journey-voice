<!--
WHAT:          Acceptance criteria for "deadline group beats stars" in the nightly scheduler's candidate sort.
WHY:           Dec 15 2026 run (activity_log.metadata.steps SCORING_AUDIT): two tasks due that night were
               placed on Dec 17 and Dec 21, because the comparator orders conflict weight > is_priority >
               priority_rank > score > due, and the owner had 24 starred tasks. Every star beat the unstarred
               task due tonight (score 36).
SUPERSEDES:    nothing.  SUPERSEDED-BY: nothing -- current.
EVIDENCE:      supabase/functions/nightly-schedule-builder/index.ts @ 90e18f57 (comparator ~L1201-1238,
               targetISO L972, isDueSoon L56, SCORING_AUDIT L1241-1257); _shared/nightly-switch.ts;
               _shared/conflict-rules.ts; _shared/timezone.ts (localDateOf L196, normalizeDueDate L93).
-->

# Acceptance Criteria: deadline group beats priority stars (nightly-schedule-builder)

**Task:** In the nightly builder's candidate sort, add a "deadline group" after assignment Tier A/B and before
conflict weights and stars. The group holds tasks whose `due_date`, read as a date in `userPref.timezone`, is the
target day or up to N days before it (N defaults to 1). The existing comparator still decides order inside the
group and outside it. A per-user `userPref.config` key, shaped like `nightlySchedule`, can switch the rule off.
It is ON by default.

**Tier:** 1. It decides who wins a scheduling slot, which is a gate.

**Sources read (at 90e18f57):**
- `supabase/functions/nightly-schedule-builder/index.ts`: L56 `isDueSoon`, L290-310 (config, timezone, nightly switch),
  L715-741 (assignment tiers), L801 `totalDays`, L963-1000 (day loop, `targetISO`), L1086-1275 (candidate fetch,
  scoring map, comparator, SCORING_AUDIT, same-day dedup)
- `supabase/functions/_shared/nightly-switch.ts` (the whole file), `supabase/functions/_shared/conflict-rules.ts` (L1-80)
- `supabase/functions/_shared/timezone.ts`: `normalizeDueDate`, `getTodayInTimezone`, `localDateOf`, `isDateInTimezone`
- migrations: `tasks.due_date` is `TIMESTAMP WITH TIME ZONE`

**The existing system this extends:** the single `scoredCandidates.sort` comparator. The new key sits beside
`config.nightlySchedule` and `config.conflictRules`, and it reuses the existing `localDateOf` timezone helper.
This must not become a second sort pass, a pre-placement pass like the Tier A loop at L955, or a new scoring term.

**Names used below.** The brief does not name the key, so this document uses `config.deadlineGroup = { enabled?: boolean,
overdueDays?: number }` as the working name (Gap G1). "Group member" means: Tier A/B does not apply, the switch is on,
and `0 <= (targetISO - localDate(due_date, tz)) in calendar days <= N`.

## 1. Acceptance criteria

| # | Given / When / Then | Category | Observed via |
|---|---|---|---|
| AC-1 | **(Dec 15 replay.)** Given tz `America/New_York`, targetISO `2026-12-15`, 24 starred unstarred-Tier candidates (`is_priority=true`, ranks 1..24, each score ≥ 37) and one unstarred non-assignment task with `due_date "2026-12-16T04:59:59+00:00"` (23:59:59 EST Dec 15) and score 36, when the comparator sorts, then the due-tonight task is at index 0 of the non-Tier-A/B section, ahead of all 24 stars. | happy-path | unit test on the comparator with fixtures; `SCORING_AUDIT_2026-12-15.topTwenty[0].taskId` |
| AC-2 | Given AC-1's fixture and enough free time today for the due-tonight task, when the day loop places day 1, then that task is placed with a start time inside 2026-12-15 local (`localDateToUtcBounds('2026-12-15', tz)`). It is not placed on Dec 17 or Dec 21. | happy-path | builder run against a fixture user, or the placement trace `dayPlacements` for day 1 |
| AC-3 | Given the switch is OFF (`config.deadlineGroup = {enabled:false}`) and AC-1's fixture, when sorted, then the order is byte-identical to the comparator at 90e18f57: the 24 stars come first and the due-tonight task comes after them. | regression / switch | golden test: the sorted id list with the switch off equals the recorded output of the pre-change comparator for the same fixture |
| AC-4 | Given a Tier A assignment (due in 30h) and a Tier B assignment (due in 4d), plus a group member due today that is starred with rank 1 and has conflict weight 100, when sorted, then the order is Tier A, then Tier B, then the group member. Tier A/B order inside itself (A before B, due ASC) is unchanged. | regression | comparator unit test |
| AC-5 | Given two group members where one is unstarred with score 50 and one is starred with rank 3 and score 10, when sorted, then the starred one is first. Inside the group the existing comparator still applies: conflict weight, then star, then rank, then score, then due ASC NULLS LAST. | happy-path | comparator unit test |
| AC-6 | Given three starred group members with ranks 5, 1 and null, when sorted, then they are ordered 1, 5, null. Null is treated as 9999, as today. Given three starred non-members with ranks 2, 7 and null, then they are ordered 2, 7, null, and all three come after every group member. | happy-path | comparator unit test |
| AC-7 | Given two group members, A overdue by 1 day with score 20 and B due today with score 30, both unstarred with no conflict weight, when sorted, then B comes first, because score decides. Membership in the group does NOT add "more overdue goes first". If that is wrong, it is Gap G4. | edge | comparator unit test |
| AC-8 | Given two group members with equal weight, star, rank and score, and dues of `"2026-12-15T15:00:00+00:00"` and `"2026-12-16T04:59:59+00:00"`, when sorted, then the earlier instant comes first. The existing due ASC tie-break is kept. | edge | comparator unit test |
| AC-9 | Given `due_date = null`, when sorted, then the task is never a group member. Its position matches the comparator at 90e18f57 relative to other non-members, including NULLS LAST on the final tie-break. | edge | comparator unit test; audit row `deadline_group:false` |
| AC-10 | Given an unparseable `due_date` (e.g. `"not-a-date"`, `""`), when sorted, then it is not a member, nothing throws, and the day goes on to place other candidates. | error | unit test; the builder run completes with `weekResults[targetISO].scheduled` set and no exception in the log |
| AC-11 | Given N=1 and targetISO `2026-12-15`: a task due on local date Dec 15 is a member (overdue 0); one due on Dec 14 is a member (overdue 1, exactly N); one due on Dec 13 is NOT a member (overdue 2, which is N+1); one due on Dec 16 is NOT a member (future). | edge | unit test on the membership function with the rows in section 2 |
| AC-12 | Given N=3: local dues Dec 12 to Dec 15 are members and Dec 11 is not (target Dec 15). Given N=0: only Dec 15 is a member, and Dec 14 is not. | edge | unit test |
| AC-13 | **(7-day loop.)** Given tz ET, todayISO `2026-12-15`, a task due Dec 15 local that is NOT placed on day 1 because capacity is full, when day 2 (`2026-12-16`) is planned, then the task is a member with overdue 1 and still sorts ahead of non-member stars. On day 3 (`2026-12-17`) it is NOT a member and competes on the old comparator. | happy-path | builder run with a fixture that has zero capacity on day 1, or a comparator test called with targetISO Dec 16 and then Dec 17; `SCORING_AUDIT_2026-12-16` row `deadline_group:true, overdue_days:1`, and `SCORING_AUDIT_2026-12-17` row `deadline_group:false` |
| AC-14 | Membership is computed from the **loop's `targetISO`**, not from `todayISO` or `Date.now()`. A task due Dec 18 is a member when targetISO = `2026-12-18` (day 4), and not when targetISO = `2026-12-15`. | edge | unit test passing different targetISO values; day-4 audit row |
| AC-15 | **(Capacity.)** Given a day whose total free minutes are at least the sum of all candidates' estimates, when the builder runs with the switch ON and then OFF, then the SET of task ids placed that day is identical. Only the order of claims may differ. | regression | two fixture runs; compare the sets of placed ids per day |
| AC-16 | **(Capacity, contested.)** Given a single 60-minute window, a 60-min star with rank 1 and a 60-min unstarred task due today, then with the switch ON the due-today task is placed and the star is not; with OFF it is the reverse. Placed minutes in the window never exceed its capacity in either run. | happy-path | fixture run; `windowRemaining` is never negative; check the placement trace |
| AC-17 | **(Nothing else in scoring changes.)** Given any fixture, when the scoring `.map` runs with the switch ON and OFF, then every candidate's `score` is identical, and so are `isDueSoon` (still `Date.now()` + 48h, still +5), the 3-7 day +3, the staleness penalties, assignment grace, the `_overridePriority` side effect, and the Tier A pre-pass placements (L955). The diff touches the comparator, a membership helper, config resolution and the audit only. | regression | unit test comparing score maps; `git diff --stat` of the PR lists no change inside the `.map(task => …)` block or `isDueSoon` |
| AC-18 | **(Same-day title dedup.)** Given two candidates with the same normalized title, one a group member with score 5 and one a starred non-member with score 40, when the dedup at ~L1260 keeps the first in sort order, then the group member is the one kept. This follows from the new order and is expected. The test pins it so it cannot change silently. | edge | unit test on sort + dedup |
| AC-19 | **(Audit.)** Every `SCORING_AUDIT_<targetISO>` step's `topTwenty[]` rows carry `deadline_group: boolean` and `overdue_days: number \| null` (null when not a member or no due). The step input carries the resolved setting `{ enabled, overdueDays }` and the `timezone` used. All existing fields are kept with the same names and values. | happy-path | read `activity_log.metadata.steps` of a real run; JSON shape check |
| AC-20 | **(Audit agrees with the sort.)** For every audit row, `deadline_group:true` rows are contiguous and come right after any Tier A/B rows. No `deadline_group:false` non-A/B row comes before a `true` row. | reconciliation | assertion over a real run's `topTwenty` |
| AC-21 | **(Switch: default.)** Given `config` is `{}`, `null`, `undefined`, or has no `deadlineGroup`, then the rule is ON with N=1. | edge | unit test on the config resolver |
| AC-22 | **(Switch scope.)** The switch changes only the deadline group. It does not change `nightlySchedule` (scheduled runs are still skipped only by `nightlySchedule.enabled === false`), `conflictRules`, or `categoryWeights`. It applies to both `cron` and `manual_reschedule` / `singleDay` runs. | regression | unit tests; a run with `triggerSource:'manual_reschedule'` and the switch OFF shows `deadline_group:false` for every row |
| AC-23 | **(Timezone fallback.)** Given `userPref.timezone` null, then membership uses `America/New_York`, the same fallback as L295. It never uses UTC. | edge | unit test |
| AC-24 | **(Extend, don't duplicate.)** The setting lives in `user_scheduling_prefs.config` beside `nightlySchedule` and `conflictRules`. It is resolved by one pure `_shared/` function with its own `*.test.ts`, like the two siblings. Date math reuses `_shared/timezone.ts` (`localDateOf`). There is NOT a second comparator, a second placement pass, or a new score term. | regression | code read of the PR; `grep -n "scoredCandidates.sort" index.ts` returns exactly one hit |
| AC-25 | **(Performance.)** The local date is computed once per candidate per day, not inside the comparator (a new `Intl.DateTimeFormat` on every compare is O(n log n) formatter builds). Sorting 1,000 fixture candidates with the switch ON takes < 50 ms locally and < 2x the OFF time. | performance | timed unit test; code read confirms a precomputed map |
| AC-26 | **(Mutation proof.)** The tests for AC-1, AC-11 (the N+1 row), AC-13 (the day-3 row), AC-3 and the timezone rows S-1..S-6 each FIRE under `scripts/mutate.sh`-style mutations. The mutations are: remove the group check; use `<` instead of `<=` for N; derive local date with `toISOString().slice(0,10)`; ignore the switch. | regression | mutate.sh output `FIRED (control EQUIVALENT)` for each |
| AC-27 | **(Live.)** After deploy, the next nightly run for the owner shows, in `SCORING_AUDIT_<today>`, every task due today or yesterday (local) with `deadline_group:true`, ranked above starred non-members. Any such task that fits today's capacity is placed today. | live | Supabase query on `activity_log` for the run; the owner confirms on the calendar |
