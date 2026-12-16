<!--
WHAT:          Build log for the journey half of email-autotask-categories: the nightly builder honours
               the `daily-until-done` and `keep-until-done` task tags (archive exemption + a slot every day).
WHY:           Owner 2026-12-16: approval / own-time / expense items "should be there each day if existing
               and roll over each day until complete"; training emails must become tasks that do not
               silently vanish. Nightly STEP 1.5 / 1.6 auto-close such tasks and STEP 4 drops them on a
               full day (Huddle AC doc F-17..F-19).
SUPERSEDES:    nothing.
SUPERSEDED-BY: nothing -- current.
EVIDENCE:      supabase/functions/_shared/until-done-tags.test.ts; mutation results below; contract in
               huddle-extension-app docs/qc-evidence/AC-email-autotask-categories.md section D.
-->
# BUILD: email-autotask-categories, journey lane (Tier 1)

Base: `origin/main` 90e18f57. Branch: `claude/gallant-pasteur-4z4dn7`. Nothing merged or deployed.

## Re-checked line numbers (AC doc vs this tree at 90e18f57)

| AC ref | AC doc said | this tree (before edit) | note |
|---|---|---|---|
| F-18 STEP 1.5 | 566-614 | 566-614 | matches; did not select `tags` |
| F-19 STEP 1.6 | 618-655 | 618-655 | matches; did not select `tags` |
| F-20 tag filters | 449, 714, 1073, 1097 | 449, 481, 714, 1057, 1073, 1077, 1097 | all PostgREST `.not('tags','cs','{...}')` |
| F-17 no_capacity | 1045-1046, 1394 | 1046, 1394 | |

## Observed facts found while reading (not fixed: out of scope / behaviour change)

- **STEP 1.6 passes the wrong variable.** `.lt('due_date', thirtyDaysAgo)` where `thirtyDaysAgo` is a
  `number[]` (`[2026,12,16]`), not the string `thirtyDaysAgoStr` STEP 1.5 uses. Inference (not run live):
  supabase-js serialises it as `lt.2026,12,16`, Postgres rejects it as a date, `staleEduError` is set and
  the loop never runs, so STEP 1.6 has probably archived nothing. Fixing it would START archiving education
  tasks, a behaviour change needing the owner's thumbs-up. The `keep-until-done` exemption is in place
  either way, so a later fix cannot close tagged training tasks.
- G-4: this build never relies on PostgREST `cs` for the new tags. Both decisions are made in JS by
  `hasExactTag` (`===` per element), tested against case, spacing and substring spellings (UD-3, UD-4).
  Postgres `@>` on `text[]` uses text equality, which is case-sensitive under a deterministic collation;
  that is from documentation knowledge, not a live query.

## Design

- `supabase/functions/_shared/until-done-tags.ts` (new, pure): `hasExactTag`, `isDailyUntilDone`,
  `isArchiveExempt`, `planDailyPlacement`.
- STEP 1.5 and STEP 1.6: `tags` added to the select; `if (isArchiveExempt(tags)) continue;` before the
  DONE update. Untagged rows reach exactly the old code.
- STEP 3: `tags` added to the candidate select.
- STEP 4: after the capacity fill loop, before the `PLACEMENT_` step trace and STEP 5 scheduler payload,
  a DAILY-UNTIL-DONE pass. If no deduped candidate carries the tag, the block is skipped entirely, so an
  untagged day's selection is unchanged. Otherwise each unselected tagged task is placed in a window it
  may use (category windows first, then any other active window). On a full day it displaces the
  lowest-ranked untagged candidate in that window (selection order = rank order). Never displaced:
  another tagged task, a Tier A/B assignment, calendar events and fixed-time tasks (these are
  already-used capacity, never candidates). Displaced tasks get a `displaced_by_daily_until_done`
  rejection row and stay candidates for later days. No priority, `is_priority` or score is written (D-4).

## Chunk log

- Chunk 1: helper + wiring + 25 tests (`until-done-tags.test.ts`): 25/25 pass. `undef-check` on both
  files: 0 new undefined symbols. Both files parse with node `stripTypeScriptTypes` (control: a broken
  file is rejected). No Deno or tsc in this container, so there is no typecheck.
- Chunk 2: full suite and mutation proofs.
  - `npm test` (node scripts/run-tests.mjs): **tests 910, pass 910, fail 0, exit 0**. The output shows
    25 `ok … UD-` lines, so the collector picks up the new file.
  - Mutation proofs: `mutate.sh`, anchors and replacements read from files, test command
    `node --experimental-strip-types --no-warnings --test supabase/functions/_shared/until-done-tags.test.ts`.
    Every one restored to HEAD with a clean tree.

| # | file | defect put back | named test | outcome |
|---|---|---|---|---|
| m1 | until-done-tags.ts | `isArchiveExempt` returns false (archive exemption gone) | UD-2 exact tag matches | FIRED (control EQUIVALENT) |
| m2 | until-done-tags.ts | exact match becomes trim + lower-case | UD-3 case, spacing | FIRED (control EQUIVALENT) |
| m3 | until-done-tags.ts | full-day displacement removed | UD-13 FULL DAY | FIRED (control EQUIVALENT) |
| m4 | until-done-tags.ts | displaces highest-ranked first instead of lowest | UD-13 FULL DAY | FIRED (control EQUIVALENT) |
| m5 | until-done-tags.ts | another tagged task can be displaced | UD-18 two tagged | FIRED (control EQUIVALENT) |
| m10 | until-done-tags.ts | Tier A/B (protected) can be displaced | UD-15 never displaces | FIRED (control EQUIVALENT) |
| m6 | index.ts | STEP 1.5 exemption guard becomes `if (false)` | UD-7 STEP 1.5 | FIRED (control EQUIVALENT) |
| m7 | index.ts | STEP 1.6 exemption guard becomes `if (false)` | UD-8 STEP 1.6 | FIRED (control EQUIVALENT) |
| m8 | index.ts | STEP 4 daily pass disabled | UD-23 the pass runs | FIRED (control EQUIVALENT) |
| m9 | index.ts | STEP 1.6 stops selecting `tags` | UD-8 STEP 1.6 | FIRED (control EQUIVALENT) |

  The first attempt passed `not ok .* UD-2` as the name. mutate.sh adds `not ok .*` itself, so it
  reported UNDETERMINED (no verdict, nothing proven). Re-run with bare names, results above.
  m6..m9 are guarded by **source-structure** tests (no Deno or Supabase runtime here), not by executing
  the STEP 4 block.

## AC status

| AC | status | evidence |
|---|---|---|
| D-2 tagged stale task not archived in 1.5; untagged archived as today | DONE (unit + wiring) | UD-7, UD-9, UD-10; m1, m6 |
| D-2/Q-4 training (`keep-until-done`) not archived in 1.5 or 1.6 | DONE (unit + wiring) | UD-2, UD-6, UD-8, UD-10; m7, m9 |
| D-3 slot each day; full day displaces lowest-ranked untagged | DONE in the planner + wiring; NOT live-verified | UD-11..UD-18, UD-23; m3, m4, m5, m8, m10 |
| D-3 when the day has zero room even before candidates (`no_capacity` early exit) | NOT REACHED | see residual risk 1 |
| D-4 no is_priority / priority / score write | DONE | UD-19, UD-24 |
| D-6 / S-35 / G-4 exact string only | DONE (JS exact match; PG `cs` not used for these tags) | UD-3, UD-4, UD-5; m2 |
| D-7 untagged unchanged | DONE by construction (pass skipped when no tagged candidate) + suite green | UD-9, UD-21, UD-23; npm test 910/910 |
| D-3 live check (Test- task on 3 consecutive nights) | NOT REACHED (needs merge + deploy + 3 nightly runs) | |

## Residual risks

1. **A day with no free time before candidates are gathered** (`totalRemainingMinutes <= 0`, then
   `continue` with `no_capacity`): the pass never runs because events, fixed-time tasks or Tier A
   pre-placements fill the day, and none of those may be displaced. The task lands on the next day of
   the same run that has room. It stays visible on the board (not DONE). The same applies to days with
   no active windows.
2. **The AI batch scheduler can still reject the placement** (STEP 5). The reshuffle pass then retries
   with `allowOverflow`. The builder guarantees selection, not the final slot. If both fail, the next
   day of the run picks it up.
3. **Window choice**: a tagged task may fall back to any active window, not only its category's windows.
   This is deliberate so it gets a slot every day, but it is a policy choice.
4. **`parking-lot` wins**: a task tagged both `parking-lot` and `daily-until-done` is never a candidate,
   because the explicit opt-out filter runs at the query.
5. **Untagged scheduling** changes only on a day where a tagged task needs displacement room. Then exactly
   the displaced task(s) move, with a `displaced_by_daily_until_done` rejection row in the `PLACEMENT_`
   trace. They stay candidates for later days of the same run.

## Fix loop 1: red-team `REDTEAM-email-autotask-journey-1.md` (5 BREAKS + RT-15)

Coordinator decisions taken as given. Rebased onto origin head 43435d72 first.

| RT | Fix | Test(s) | Mutation (named test) | Outcome |
|---|---|---|---|---|
| RT-1 over-eviction | planner gives back unneeded victims, highest-ranked first (minimal set) | RT-1 minimal eviction ([big 120, small 5], 20 free, T 30 -> evicted `[big]`, small kept) | give-back disabled | FIRED (control EQUIVALENT) |
| RT-2 out-of-category window | tagged windows = `getPreferredWindows(...)` only (same rule as `validateTaskWindow` in batch-calendar-scheduler); any-active-window fallback removed | RT-2 planner + RT-2 wiring | fallback reinstated | FIRED (control EQUIVALENT) |
| RT-3 eviction in an unusable window | displacement only inside the tagged task's windows; otherwise `daily_until_done_no_room` row, nothing evicted | RT-3 planner + RT-3 wiring | planner may evict in any window | FIRED (control EQUIVALENT) |
| RT-14 title dedup drops tagged twin | `passesCrossDayTitleFilter` (tagged exempt from `scheduledTitles`); `sameDayTitleDedup` (tagged beats untagged twin; tagged-vs-tagged drop gets a `daily_until_done_title_duplicate` row); untagged-only identical to the old rule (500 randomised cases) | 4 RT-14 tests + RT-14 wiring | (a) tagged no longer beats twin, (b) cross-day exemption removed, (c) tagged twin dropped silently | all FIRED (control EQUIVALENT) |
| RT-16 cap bypass | `admitUnderAssignmentCap`: a tagged Tier B/C assignment at the cap is turned away (cap row only if not already written) and never reaches the planner; a placed assignment increments `dailyAssignmentCount` | 2 RT-16 tests + RT-16 wiring | (a) helper ignores cap, (b) planner fed all tagged tasks | both FIRED (control EQUIVALENT) |
| RT-15 silent no-capacity day | after the unchanged `weekResults[...] = { scheduled: 0, reason: 'no_capacity' }` line: a read-only query for exactly-tagged, unscheduled, not parking-lot / work-session tasks; `noRoomRejections` rows in a `PLACEMENT_<day>` trace and `weekResults[day].dailyUntilDoneNoRoom`; wrapped in try/catch | RT-15 only + RT-15 wiring | (a) rows for untagged too, (b) trace write removed | both FIRED (control EQUIVALENT) |

- Unit and wiring tests: 40/40 (UD-1..25 plus 15 RT tests). Full `npm test`: **tests 925, pass 925, fail 0, exit 0**.
- **Three existing exact-count guards were RAISED, not lowered**, each with a comment naming the new site:
  - `per-day-rebuild.test.ts` PD-5: `.or(unscheduledOrPending())` 3 -> 4 (RT-15 listing query);
  - `scheduling-caps.test.ts` AC-P2-1b: `resolveCategoryDailyCap(` 3 -> 4 (RT-16 admission). The new call
    uses the guarded `targetDayOfWeek === 0 || targetDayOfWeek === 6` weekend form;
  - `work-session-pass.test.ts` WIRE-1: `.not('tags','cs','{work-session}')` 4 -> 5 (RT-15 listing query).
- `undef-check`: 0 new undefined symbols. Both files parse with `stripTypeScriptTypes`. There is no Deno typecheck.
- D-7 and UD-9 guards stay green. On a day with no tagged candidate, the STEP 4 decisions are unchanged:
  title dedup reduces to the old rule (randomised equivalence test), and the pass is skipped.
  **One new cost on untagged days:** a no-capacity day now runs one extra read-only query (RT-15).
- RT-15's listing uses PostgREST `contains` (`cs`) for the tag. Its exactness is documentation
  knowledge (G-4), and `noRoomRejections` re-checks each row in JS with exact `===`, so a stray
  case-variant can never produce a row.

### Still NOT REACHED
- Live D-3 check: a `Test-` task over 3 nightly runs. It needs merge, deploy and 3 nights.
- The STEP 4 block is still covered only by source-structure tests plus pure-helper tests. It has not
  been executed end to end; there is no Deno or Supabase runtime here.
