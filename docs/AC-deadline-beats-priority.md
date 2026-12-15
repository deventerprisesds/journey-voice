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

## 2. Spelling tables (Tier 1 matcher: `due_date` string to local date, and the config key)

Every local date below was **measured**, not recalled. Command: `new Intl.DateTimeFormat('en-CA',{timeZone}).format(new Date(s))`,
which is what `_shared/timezone.ts` `localDateOf` does, run in node on a UTC runtime (the same as the Supabase edge runtime) on 2026-12-15.
"Wrong answer would be" means: FALSE PASS = the task wrongly enters the group and jumps the stars; FALSE REFUSAL = a task due
tonight is wrongly left out, which is the owner's bug.

### 2a. `due_date` spellings (target day and timezone as stated; N=1 unless noted)

| # | `due_date` input | tz | Documented by | Measured local date | Target | Expected | Wrong answer would be |
|---|---|---|---|---|---|---|---|
| S-1 | `2026-12-16T04:59:59+00:00` (23:59:59 EST, the PostgREST timestamptz form) | America/New_York | ISO 8601 / ECMA-262 Date Time String Format; `normalizeDueDate` writes 23:59:59 local | 2026-12-15 | 2026-12-15 | MEMBER (overdue 0) | FALSE REFUSAL |
| S-2 | `2026-12-16T04:59:59Z` (same instant, `Z` form) | America/New_York | ECMA-262 | 2026-12-15 | 2026-12-15 | MEMBER | FALSE REFUSAL |
| S-3 | `2026-12-16T04:59:59.000+00:00` (fractional seconds) | America/New_York | ECMA-262 | 2026-12-15 | 2026-12-15 | MEMBER | FALSE REFUSAL |
| S-4 | `2026-12-15 23:59:59+00` (Postgres text output: a space and a short offset) | America/New_York | PostgreSQL datetime output; parsed by V8 | 2026-12-15 | 2026-12-15 | MEMBER | FALSE REFUSAL |
| S-5 | `2026-12-15T23:59:59-05:00` (explicit local offset) | America/New_York | ISO 8601 | 2026-12-15 | 2026-12-15 | MEMBER | FALSE REFUSAL |
| S-6 | `2026-12-16T00:30:00+00:00` (**UTC-midnight edge**: the UTC date is the 16th, the local date is the 15th) | America/New_York | ECMA-262 | 2026-12-15 | 2026-12-15 | MEMBER. A `toISOString().slice(0,10)` implementation says 12-16 and gets it wrong. | FALSE REFUSAL |
| S-7 | `2026-12-16T05:00:00+00:00` (one second after local midnight) | America/New_York | ECMA-262 | 2026-12-16 | 2026-12-15 | NOT member (future) | FALSE PASS |
| S-8 | `2026-12-15T04:59:59+00:00` (23:59:59 EST Dec 14) | America/New_York | ECMA-262 | 2026-12-14 | 2026-12-15 | MEMBER (overdue 1 = N) | FALSE REFUSAL |
| S-9 | `2026-12-15T04:59:59+00:00` | America/New_York | ECMA-262 | 2026-12-14 | 2026-12-16 | NOT member (overdue 2 = N+1) | FALSE PASS |
| S-10 | `2027-03-15T03:59:59+00:00` (23:59:59 **EDT** on the DST-start day Mar 14, a 23-hour day) | America/New_York | IANA tzdb US rules; ECMA-262 | 2027-03-14 | 2027-03-15 | MEMBER (overdue 1). The count must be in calendar days, not `ms / 86400000`. | FALSE REFUSAL |
| S-11 | `2027-03-14T04:59:59+00:00` (23:59:59 EST Mar 13) | America/New_York | IANA tzdb | 2027-03-13 | 2027-03-15 | NOT member (overdue 2) | FALSE PASS |
| S-12 | `2026-11-02T04:59:59+00:00` (23:59:59 EST on the DST-end day Nov 1, a 25-hour day) | America/New_York | IANA tzdb | 2026-11-01 | 2026-11-02 | MEMBER (overdue 1) | FALSE REFUSAL |
| S-13 | `2026-11-01T03:59:59+00:00` (23:59:59 EDT Oct 31) | America/New_York | IANA tzdb | 2026-10-31 | 2026-11-02 | NOT member (overdue 2) | FALSE PASS |
| S-14 | `2026-12-14T15:00:00+00:00` (00:00 JST Dec 15, **east of UTC**) | Asia/Tokyo | ECMA-262 | 2026-12-15 | 2026-12-15 | MEMBER | FALSE REFUSAL |
| S-15 | `2026-12-14T14:59:59+00:00` (23:59:59 JST Dec 14) | Asia/Tokyo | ECMA-262 | 2026-12-14 | 2026-12-15 | MEMBER (overdue 1) | FALSE REFUSAL |
| S-16 | `2026-12-15T11:00:00+00:00` (00:00 NZDT Dec 16, UTC+13) | Pacific/Auckland | ECMA-262 | 2026-12-16 | 2026-12-15 | NOT member (future) | FALSE PASS |
| S-17 | `2026-12-15` (**date-only**; not returned for a timestamptz column, but reachable from fixtures or other callers) | America/New_York | ECMA-262 parses date-only as **UTC** midnight; `normalizeDueDate` treats date-only as **that local date** | `new Date()` gives 2026-12-14 (measured) | 2026-12-15 | MEMBER (overdue 0). Date-only means that calendar date, as `normalizeDueDate` reads it. A bare `localDateOf` returns 12-14, which is wrong for target 12-16 (it would count overdue 2) and right for 12-15 only by accident. | FALSE REFUSAL (and FALSE PASS when target = 12-17) |
| S-18 | `2026-12-15T02:00:00` (**naive**, no offset) | America/New_York | ECMA-262 parses naive date-time as runtime-local (UTC on edge); `normalizeDueDate` treats naive as **user-local** | `new Date()` gives 2026-12-14 (measured) | 2026-12-15 | MEMBER (local date 12-15, as `normalizeDueDate` reads it) | FALSE REFUSAL |
| S-19 | `null` | any | (no due date) | n/a | any | NOT member, and nothing throws | FALSE PASS |
| S-20 | `""` / `"not-a-date"` | any | `localDateOf` returns null on NaN | null | any | NOT member, and nothing throws | FALSE PASS / crash |

**Over-match negatives (an axis must not leak into the group):**
- N1. A task due 2 days ago is not a member, however high its score and even if starred (S-9, S-11, S-13). Old overdue work must not crowd the window.
- N2. A task due tomorrow (S-7, S-16) is not a member, even when `isDueSoon` (48h, `Date.now()`-based) is true for it. `isDueSoon` and membership are different tests and must not be merged.
- N3. A Tier A/B assignment due today is ordered by the Tier A/B rule. It is not "promoted" into the group or ranked against group members (AC-4).
- N4. A title containing a date string (e.g. "Pay bill due 2026-12-15") is not a member unless its `due_date` field qualifies. Only `due_date` is read.

### 2b. Config key spellings: `config.deadlineGroup` (working name, see G1)

The pattern is `_shared/nightly-switch.ts`: default ON, and only a literal off value turns it off. N follows the `_shared/conflict-rules.ts`
pattern: an invalid value is dropped back to the default and never guessed or coerced.

| # | `config.deadlineGroup` value | Documented by | Expected `{enabled, overdueDays}` | Wrong answer would be |
|---|---|---|---|---|
| K-1 | key absent / `config` = `{}` / `null` / `undefined` | nightly-switch.ts "DEFAULT IS ON" | `{true, 1}` | FALSE REFUSAL (rule silently off) |
| K-2 | `{ enabled: true }` | nightly-switch pattern | `{true, 1}` | FALSE REFUSAL |
| K-3 | `{ enabled: false }` | nightly-switch pattern (literal `false`) | `{false, -}`. The comparator is identical to 90e18f57 (AC-3). | FALSE PASS (owner's off ignored) |
| K-4 | `true` (bare boolean) | brief: "absent, true, false" | `{true, 1}` | FALSE REFUSAL |
| K-5 | `false` (bare boolean) | brief lists bare `false`; **G1** | `{false, -}`, the recommended reading. Note that `nightlySetting` would treat a bare `false` as ON, so this differs from that pattern on purpose. | FALSE PASS |
| K-6 | `{ enabled: "false" }` (string) | nightly-switch: only a literal `false` | `{true, 1}` | owner surprise; pinned so it does not drift |
| K-7 | `{ enabled: 0 }` / `{ enabled: null }` / `[]` / `"off"` / `42` | nightly-switch pattern | `{true, 1}` | FALSE PASS if treated as off |
| K-8 | `{ overdueDays: 0 }` | brief "up to N days before" | `{true, 0}`: today only | FALSE PASS if coerced to 1 |
| K-9 | `{ overdueDays: 3 }` | brief | `{true, 3}` | — |
| K-10 | `{ overdueDays: -1 }` / `-0.5` | conflict-rules: drop invalid, never guess | `{true, 1}` | FALSE REFUSAL if `-1` gives an empty group; crash if unchecked |
| K-11 | `{ overdueDays: 1.5 }` | integers only | `{true, 1}` (default; no floor or round) | — |
| K-12 | `{ overdueDays: "2" }` (string) | conflict-rules: non-numeric is dropped | `{true, 1}` | FALSE PASS if coerced to 2 |
| K-13 | `{ overdueDays: 1e309 }` (JSON parses this to `Infinity`) / `NaN` / `null` | `Number.isFinite` check | `{true, 1}` | FALSE PASS: the whole overdue backlog jumps the stars |
| K-14 | `{ overdueDays: 10000 }` (huge but finite) | **G2** | clamp to **7**, the day-loop length and the Tier B overdue window | FALSE PASS: months-old overdue tasks crowd out the stars |
| K-15 | `{ enabled: false, overdueDays: 3 }` | — | `{false, -}`: off wins | FALSE PASS |

## 3. Goal to AC coverage

- Goal "a task due tonight gets tonight, even with many stars" → AC-1, AC-2, AC-16, AC-27, S-1..S-6
- Goal "a task not placed today is still pushed hard tomorrow, then stops jumping the stars" → AC-13, AC-14, S-8, S-9
- Goal "stars still work as an ordering" → AC-5, AC-6
- Goal "assignment deadlines keep precedence" → AC-4, N3
- Goal "the owner can turn it off" → AC-3, AC-21, AC-22, K-1..K-15
- Goal "nothing else moves" → AC-15, AC-17, AC-18, AC-24
- Goal "the next audit explains why" → AC-19, AC-20
- Goal "the timezone is right" → AC-23, S-1..S-18
- Supporting ACs with no direct owner goal: AC-25 (performance) and AC-26 (mutation proof). Both are kept because the process requires them for Tier 1.

## 4. Gaps / open questions

- **G1. Key name and bare boolean.** The brief gives no name; this doc uses `deadlineGroup`. The brief lists `true`/`false`, but the
  nightly-switch pattern reads a bare `false` as ON. Recommended: accept both `false` and `{enabled:false}` as off (K-5), and have
  Settings write the object form. If the owner wants the strict nightly-switch reading, K-5 flips to ON.
- **G2. Upper bound for N.** Recommended clamp: 7 (K-14). Alternative: reject values above 7 back to the default of 1. Either is safe.
  Passing an uncapped value through is not.
- **G3. Naive and date-only strings (S-17, S-18).** The live column is timestamptz, so production rows come back offset-qualified.
  These rows exist because a raw `localDateOf` gets them wrong. The implementation must either reuse `normalizeDueDate`'s reading
  or reject the formats explicitly. Using `new Date()` silently on them is not acceptable.
- **G4. Order inside the group.** The brief says "existing comparator applies unchanged", so a higher-score task due today beats a
  lower-score task that is overdue by 1 day (AC-7). If the owner wants overdue-first inside the group, that is a different AC.
- **G5. Settings UI.** No AC covers a Settings toggle. It is out of scope per the brief, but without one the switch is only reachable by
  editing `config` JSON.
- **G6. Live confirmation (AC-27)** needs the owner's next real nightly run. Sandbox fixtures prove only the mechanism.
