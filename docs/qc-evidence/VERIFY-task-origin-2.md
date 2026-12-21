# VERIFY-task-origin-2
# WHAT:       loop-2 independent verification of task-origin (journey #154, huddle #393) and the mcp --use-api deploy change (journey #155)
# WHY:        loop 1 was stopped mid-pass on a DB permission prompt; this loop re-checks from source only (no DB tools)
# SUPERSEDES: nothing (loop 1 left no artifact)
# SUPERSEDED-BY: nothing -- current
# EVIDENCE:   journey origin/main 84c38216, huddle origin/main c409b40; run 50717731149 job 156502637212 log

## Suites (re-run by verifier)
- `node scripts/deploy-all-functions.test.mjs` -> A1..A12 all `ok`, "all deploy-all checks passed", exit 0
- huddle `bun scripts/task-origin.test.ts` -> ALL PASS; `bun scripts/confirm-ask-context.test.ts` -> 21/21 passed

## C6 deploy pipeline -- PASS
- workflow L174-176: all-mode sets `DEPLOY_ALL_EXCLUDE` empty and `DEPLOY_SERVER_BUNDLE=mcp`; script L83-86 adds `--use-api` only when the slug is in that list (exact space-delimited match).
- single L183 / list L192: `case " mcp " in *" $FN "*)` -> only FN=mcp matches (empty FN gives pattern `*"  "*`, no double space in " mcp ", no match). Unquoted empty `$extra` word-splits to nothing: safe.
- script `"${extra[@]}"` on an empty array under `set -u` is safe on bash >= 4.4 (GHA ubuntu runners ship bash 5).
- Live: run 50717731149 (workflow_dispatch, head 84c38216, success). Log L533 `Deploying mcp to wwxgajrtmslzklnyplah... --use-api`, L538 `Deployed Functions on project wwxgajrtmslzklnyplah: mcp`. NOTE: that was mode=single; the all-mode path with --use-api has NOT been exercised live, only by the stubbed test.
- Observation (not a defect): the server-bundle list exists twice -- `DEPLOY_SERVER_BUNDLE-mcp` (all-mode) and the literal `" mcp "` (single/list). Adding a second big function needs both edited.
