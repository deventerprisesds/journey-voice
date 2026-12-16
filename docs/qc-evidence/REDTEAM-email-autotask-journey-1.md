# WHAT:       Red-team pre-pass, loop 1, on the daily-until-done / keep-until-done nightly-builder change.
# WHY:        Tier 1 (decides whether a task is archived / gets a slot). Pre-PR adversarial pass per verify-work 0b2.
# SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
# EVIDENCE:   target commits 9d331fa9, 36571838 (branch claude/gallant-pasteur-4z4dn7, base 90e18f57);
#             probe script docs/qc-evidence/REDTEAM-email-autotask-journey-1.probe.mjs
#             (run: node --experimental-strip-types docs/qc-evidence/REDTEAM-email-autotask-journey-1.probe.mjs);
#             contract huddle-extension-app docs/qc-evidence/AC-email-autotask-categories.md section D, S-35.

No implementation edits were made. "Observed" = executed the pure helper with node 22 (strip-types).
"Code-read" = traced in nightly-schedule-builder/index.ts or batch-calendar-scheduler/index.ts, not executed.

## Findings

| # | Attack (input) | Expected | Observed | Verdict |
|---|---|---|---|---|
| RT-1 | `planDailyPlacement` tagged T 30m, window w remaining 20, selected in rank order `[big 120m, small 5m]` | evict the minimum needed (a single candidate whose removal makes room); `small` kept, it fits in the leftover | **evicted `small` AND `big`**; `windowRemaining.w = 115` left unused; `small` (5m) lost its slot though it fits in the leftover | **BREAKS** (over-displacement: greedy lowest-first accumulation never re-checks; freed room is never refilled) |
| RT-2 | tagged T windows `[pref, other]` (pref = category window full of untagged work, `other` = a non-category active window with room) | slot the scheduler will accept | observed: T assigned to `other` with no eviction. Code-read: index.ts builds windows as `[...pref, ...activeWindowNames.filter(w => !pref.includes(w))]`, so ANY active window is a fallback; the chosen window is NOT sent to `batch-calendar-scheduler` (payload carries only category), and that scheduler REJECTS a placement outside the category's windows (`WINDOW VIOLATION ... REJECTED`, batch-calendar-scheduler/index.ts ~581-599, applied regardless of `allowOverflow`) and tells the model "Do NOT force it into a different window" (~418). So the tagged task can be bookkept as placed while the real scheduler rejects it: **no slot that day**, and evicting in `pref` (which would have worked) is never tried because free room in `other` wins first. | **BREAKS** (D-3 guarantee not met; inference on scheduler behaviour from code-read, confidence high on the rejection path, not executed live) |
| RT-3 | same as RT-2 but `other` has no room, so T evicts an untagged task in `other` | eviction only when it yields a real slot | code-read: the evicted untagged task loses its day (`displaced_by_daily_until_done`), then the scheduler rejects T for window violation. **Both tasks unscheduled** - an untagged task changed outcome for nothing | **BREAKS** (D-7 regression for that bystander; inference, code-read) |
| RT-4 | 4 tagged x 60m, window w remaining 0, one untagged 60m candidate | no loop/crash/over-book; never displace a tagged task | T1 placed (evicts u1), T2..T4 `unplaced: no_displaceable_room`, `w` remains 0 (not negative) | HOLDS |
| RT-5 | tagged T2 vs selected `[T1 tagged, A protected]`, w=0 | T2 unplaced, T1 and A untouched | unplaced, nothing evicted | HOLDS |
| RT-6 | zero untagged candidates / windows `[]` / victim with `window: null` | unplaced, no crash | unplaced in all three | HOLDS |
| RT-7 | purity: same input object before and after | unchanged | unchanged (`JSON` equal) | HOLDS |
| RT-8 | tag spellings: `null`, `undefined`, string `"daily-until-done"`, `"{daily-until-done}"`, `[null]`, `["Daily-Until-Done"]`, `[" daily-until-done"]`, `["daily-until-done "]`, `["DAILY-UNTIL-DONE"]`, `["daily_until_done"]`, zero-width-space suffix, fullwidth `ｄ`, nested array, array-like object, `[]` | not the marker (false/false) | all false/false | HOLDS (S-35, D-6) |
| RT-9 | `[null,"daily-until-done"]`, duplicates, both tags, `["parking-lot","daily-until-done"]` | daily true, exempt true | true/true for all; `["keep-until-done"]` -> daily false, exempt true | HOLDS |
| RT-10 | tagged + parking-lot in the nightly run | (contract silent) | code-read: STEP 3 candidate query excludes `tags cs {parking-lot}`, so no slot; STEP 1.5 still exempts it from archive. Parking-lot wins for scheduling | HOLDS (note: unspecified precedence, owner should know) |
| RT-11 | tagged + DONE | never scheduled, never archived | code-read: STEP 1.5/1.6 and STEP 3 all filter `status != DONE` / `completed_at is null` | HOLDS |
| RT-12 | tagged + is_priority | no priority write | code-read: new block writes no `priority`/`is_priority`; only `selectedCandidates`/`dayPlacements` arrays | HOLDS (D-4) |
| RT-13 | day with no tagged candidate | identical decisions | code-read: whole block guarded by `untilDoneToPlace.length > 0`; tagged task already selected by the fill is excluded from `untilDoneToPlace` -> no-op | HOLDS (D-7) |
| RT-14 | tagged task whose title equals (case/space-insensitively) a higher-scored untagged candidate, or equals the title of anything already scheduled this run | tagged task still gets a slot | code-read: `scheduledTitles` cross-day filter (index.ts:1123) and same-day `seenTitlesThisDay` dedup (lowercase+trim) run BEFORE `untilDoneToPlace` is computed from `dedupedCandidates`, so the tagged twin is dropped silently, no rejection row | **BREAKS** (D-3 edge; realistic for a recurring "Approve timesheet" / "Submit expenses" title) |
| RT-15 | day where `totalRemainingMinutes <= 0` (events fill every window) | D-3 text: "still placed ... or visibly listed" | code-read: `continue` at index.ts ~1055 runs before STEP 3, so the new pass never runs and no `daily_until_done_no_displaceable_room` row is written. Nothing displaceable exists (events never move), so no slot is correct, but it is SILENT | HOLDS on behaviour, gap on visibility |
| RT-16 | tagged Tier B/C assignment rejected by the fill for `assignment_cap_N_per_day` | cap respected or explicitly overridden | code-read: new pass places it anyway and does NOT increment `dailyAssignmentCount`, so the per-day assignment cap is bypassed and that day's count is understated (the fill loop has already finished, so no other same-day decision reads it); the day's trace holds both an `assignment_cap` rejection and a placement for the same id | **BREAKS** (cap bypass, likely unintended; only if an assignment is ever tagged) |
| RT-17 | keyword override / caveats on a tagged task | same window rules as the fill | code-read: new pass uses `getPreferredWindows` only, ignoring `getKeywordWindowOverride` and `applyCaveats` | minor divergence; NOT a wrong slot by itself |
| RT-18 | crash path in the new block | none | code-read: `!` non-null on `find` is safe (ids come from the same array); null category -> `getPreferredWindows` returns all windows; no await/throw in the block | HOLDS |

Builder's own suite for the helper: `node --experimental-strip-types --test supabase/functions/_shared/until-done-tags.test.ts` -> pass 25, fail 0 (it does not cover RT-1..RT-3, RT-14, RT-16).

## NOT REACHED (20-minute budget)

- Live run: no `Test-` task was tagged and pushed through a real nightly run; RT-2/RT-3 scheduler rejection is code-read only.
- Multi-day roll-over: within one run `scheduledTaskIds` excludes the tagged task from days 2..7 after day 1 commits; whether the next night's run re-offers it (what clears yesterday's `start_time`) was not traced.
- The reshuffle pass (`allowOverflow: true`) as a rescue for RT-2: it can fetch next-day busy slots; whether it lands the task on the NEXT day (wrong day for D-3) was not traced.
- G-4 (PostgREST `cs` case-sensitivity) is moot here: the exemption is decided in JS on the selected `tags` column, not by a SQL filter.

## Test suggestions (become tests before the PR)

1. RT-1: `planDailyPlacement` with selected `[big 120 w, small 5 w]`, remaining 20, tagged 30 -> expect `evicted` to be exactly `["big"]` (or whatever minimal-set rule is chosen) and `small` kept.
2. RT-2: a tagged task must only be offered its category's allowed windows (what `batch-calendar-scheduler` will accept), or the chosen window must be passed through; test: pref full of untagged work + free non-category window -> expect eviction in pref, not placement in the non-category window.
3. RT-3: never evict in a window the scheduler will reject for that tagged task's category.
4. RT-14: tagged task with the same normalized title as a higher-scored untagged candidate -> tagged task still placed (or an explicit rejection row is written).
5. RT-16: tagged Tier C assignment over the daily cap -> decide and assert: either cap respected or count incremented.
6. RT-15: day with zero capacity and a tagged candidate -> a visible `daily_until_done_no_displaceable_room` row (if D-3's "visibly listed" is required).
