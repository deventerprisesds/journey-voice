<!--
WHAT:          Independent verification, loop 1, of PR #150 (journey half of email-autotask-categories).
WHY:           Tier 1 change to nightly archive + scheduling; the builder's claims need a cold check.
SUPERSEDES:    nothing.
SUPERSEDED-BY: nothing -- current.
EVIDENCE:      commands and outputs below, run against origin/claude/gallant-pasteur-4z4dn7 @ eeae791f.
-->
# VERIFY: email-autotask-journey, loop 1

Head verified: `eeae791f` (base `90e18f57`). Started 15:01 UTC.

## Claim 1: npm test 925/925 -- CONFIRMED
`npm test` at eeae791f: `# tests 925 / # pass 925 / # fail 0 / # cancelled 0 / # skipped 0`.

## Claim 3: mutation proofs actually guard -- CONFIRMED for the 4 named areas, with ONE GAP
My own anchors/replacements (files under the verifier's scratchpad), `mutate.sh`, test command
`node --experimental-strip-types --no-warnings --test supabase/functions/_shared/until-done-tags.test.ts`.
Several mutations are deliberately a DIFFERENT shape from the builder's m1..m10.

| # | area | defect put back | named test | outcome |
|---|---|---|---|---|
| v1 | archive exemption (Q-4) | `isArchiveExempt` drops `keep-until-done` (training no longer exempt) | UD-10 | FIRED (control EQUIVALENT). (First run named UD-6 -> UNDETERMINED: UD-6 never asserts the exemption, see note) |
| v2 | exact match (S-35) | `t.trim().toLowerCase() === tag` | UD-3 | FIRED (control EQUIVALENT) |
| v3 | preferred-window-only (RT-2) | index.ts tagged windows = category windows + every other active window | RT-2 tagged windows | FIRED (control EQUIVALENT) -- a source-text guard |
| v5 | preferred-window-only displacement (RT-3) | planner may displace in any window, not only the task's windows | RT-3 nothing is evicted | FIRED (control EQUIVALENT) |
| v6 | minimal eviction (RT-1) | give-back disabled (`if (false)`) | RT-1 minimal | FIRED (control EQUIVALENT) |
| v4 | minimal eviction, exact-fit boundary | give-back `>=` becomes `>` | RT-1 minimal | **INERT** |

v4 is NOT behaviour-equivalent. Probe (`selected=[big 25, small 5]`, 5 free, tagged 30): HEAD evicts
`["big"]` (observed output `{"evicted":["big"],...,"windowRemaining":{"w":0}}`); with `>` the give-back test
`35-5 > 30` is false, so `small` is evicted too. No test pins the exact-fit case, so an off-by-one over-eviction
would ship green. The CODE at HEAD is correct; the GUARD has a boundary hole. Fix = one test with an exact fit.

Note: UD-6's title says "keep-until-done exempts from archive" but its only assertion is
`isDailyUntilDone(['keep-until-done']) === false`. The exemption is guarded by UD-2/UD-10 (v1 fired there), so
this is a misleading test name, not a missing guard.

## Claim 4: untagged scheduling decision-identical on a day with no tagged candidate -- CONFIRMED (by reading)
Line-by-line on `git diff 90e18f57..eeae791f -- nightly-schedule-builder/index.ts`, STEP 3/4:
- Candidate select adds `tags` only (read).
- Cross-day filter: `passesCrossDayTitleFilter` = `isDailyUntilDone(tags) || !scheduledTitles.has(title)`; untagged -> the old `!scheduledTitles.has(t.title)` exactly.
- Same-day dedup: `sameDayTitleDedup` with no tagged item -> `taggedTitles` empty, same `toLowerCase().trim()` key, first-in-rank-order wins, same input order (`scoredCandidates`) = old filter. `seenTitlesThisDay` has no other reader (grep: 0 hits at HEAD). Randomised equivalence test (500 cases) also passes.
- `titleDedup.droppedTagged` loop: empty when nothing is tagged.
- Fill loop: byte-unchanged.
- DAILY-UNTIL-DONE pass gated by `if (untilDoneToPlace.length > 0)`; with no tagged candidate nothing in it runs.
- RT-15 block runs only on the pre-existing `no_capacity` early exit, keeps the unchanged `weekResults[...] = {scheduled:0, reason:'no_capacity'}` line, is read-only, and adds trace/field only if tagged rows exist. Cost: one extra query on such days (disclosed by builder).
Caveat: the inspected surface is source; the STEP 4 block has never been executed end to end (no Deno/Supabase runtime), same as the builder states.

## Claim 6: no crash path added to a user's nightly run -- CONFIRMED (by reading; inference, not executed)
Per-user `try` at index.ts:336, `catch (userError)` at :2044: a throw anywhere in the day loop aborts the rest of THAT user's run.
- STEP 1.5/1.6 additions: `isArchiveExempt(x)` cannot throw for any `x` (non-array -> false; `===` only).
- RT-15 block: wrapped in its own try/catch (index.ts:1063/:1082). Its free variables (`unscheduledOrPending` :439, `sessionManagedIds` :697, `scheduledTaskIds` :760) are in scope; `weekResults` is `Record<string, any>` (:980) so the extra field type-checks.
- STEP 4 pass is NOT wrapped. Every call in it is throw-safe: `getPreferredWindows` / `resolveCategoryDailyCap` tolerate null/unknown category (read scheduling-defaults.ts:59-82, :302-318) and are already called with the same args by the unchanged fill loop; `durationOf` uses `?.`; the two `find(...)!` look up ids that came from `untilDoneToPlace` itself; the planner is pure array work. `sameDayTitleDedup` throws on a null `title` exactly as the OLD inline `task.title.toLowerCase()` did -- no new crash surface.
- `deferredAssignmentsToday` (a tagged assignment can end up both deferred and placed) has no reader at HEAD (grep: only pushes at :1339/:1420), so no double effect.
