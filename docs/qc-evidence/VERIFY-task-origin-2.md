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

## C7 tests -- PARTIAL (A8 real; A10 does not test --use-api; A12 has an INERT gap)
Hand mutations on the worktree, each restored with `git checkout --`, tree clean after:
| mutation | result |
|---|---|
| M1 workflow all-mode `DEPLOY_SERVER_BUNDLE-mcp` -> `-` (no --use-api in all-mode) | FIRED: A1, A8, A9 fail. **A10 still ok** |
| M2 workflow single+list: drop `$extra` from the `supabase functions deploy ... --yes $extra` lines (the `extra=` case line and its `--use-api` text remain) | **INERT: all checks pass** |
| M3 script L86: drop `"${extra[@]}"` | FIRED: A1, A8, A9 fail |
- A10 (test L134-138) asserts mcp is DEPLOYED (not excluded); it never inspects flags, so it cannot fail on --use-api removal. The claim "A10 would fail if --use-api were removed" is wrong.
- A12 (test L140-145) is a regex over the step text: `/--use-api/` and `/" mcp "/` anywhere in the block. The `extra="--use-api"` assignment satisfies it even when `$extra` is not passed to the deploy command (M2). So A12 guards "the case line exists", not "mcp is deployed with --use-api" in single/list mode. Live run 50717731149 is what actually proves the single-mode path today.
