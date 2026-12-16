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
