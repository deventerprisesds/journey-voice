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

## journey suite
- `npm test` (worktree on 84c38216): `# tests 978 # pass 978 # fail 0`.

## C1 execute-tool create paths -- PASS
- `create_task` L351-358 -> parseAndCreateTasks with buildTaskOrigin(tool create_task); `parse_and_create_tasks` L413-414; `quick_create_task` L498-501 -> quickCreateTask L3374-3385 -> parseAndCreateTasks(origin).
- parseAndCreateTasks L1799 `origin ?? buildTaskOrigin({tool:'parse_and_create_tasks', input})` (fallback when absent); taskData L1949 `origin: taskOrigin`; the only insert in that function is L1968-1969 with taskData.
- Other inserts into `tasks` in execute-tool: only `createTask` L922-967, which has NO origin -- but it has no callers (`grep -n "createTask("` finds only its definition; create_task is redirected at L351). Dead code; if ever re-wired it would land 'unrecorded'.
- dedup skip stores `candidate: taskData` (with origin); undo restore `_shared/task-dedup.ts` L481-482 inserts `restorePayloadFromLog(row.candidate)` which only deletes `id` (L412-414) -> origin kept (loop-1 item, re-read).

## C2 huddle-proxy + buildTaskOrigin -- PASS
- huddle-proxy L155 reads `context: huddleContext` from the body; L213 forwards `context: { interface: "chat", origin: huddleOriginHint(huddleContext) }`. huddleOriginHint (task-origin.ts) always sets via 'huddle' and copies agentId/huddleId/turnId (strings, trimmed, <=200).
- buildTaskOrigin: `isVia` excludes 'unrecorded' -> falls to voice-call (interface phone/webrtc) or tool-unspecified; input capped at TASK_ORIGIN_INPUT_MAX=1000, tool at 64, ids at 200.
- Observation: any OTHER enumerated via (e.g. 'taskos-quick-add') is accepted from any execute-tool caller as-is; via is self-declared by the caller, not authenticated. Provenance label, not a security boundary.

## C3 migration trigger -- PASS (by code; live probe not re-run, DB tools barred)
- `IF NEW.origin IS NOT NULL THEN RETURN NEW` first -> a provided origin is never overwritten. BEFORE INSERT only (no UPDATE).
- jwt-claims and headers reads each wrapped in their own EXCEPTION block; whole body has `EXCEPTION WHEN others THEN RETURN NEW` -> cannot fail the insert.
- Stamp: `{via:'unrecorded', db_role: coalesce(claims->>'role', current_user), client, at}`. An MCP/SQL probe has no request.jwt.claims, so db_role=current_user=postgres -- consistent with the claimed live probe.
- Edge: a JSON `null` literal (jsonb 'null', not SQL NULL) would be kept as-is. supabase-js `origin: null` sends SQL NULL, so not reachable from the normal clients.

## C5 other writers -- PASS for the named writers; UNSTAMPED sites listed (report only)
Stamped: QuickTaskInput.tsx L82 (taskos-quick-add, via execute-tool context); hybrid-assistant-api L307 (taskos-chat, every tool call); work-session-pass.ts L175-181 (work-session); nightly-assignment-sync L139-141 (assignment-sync, ref=assignment_id); mcp: src/lib/mcp/tools/create-task.ts L61 and supabase/functions/mcp/index.ts L89 (identical `{via:"mcp", input:title, at}`).
Direct `from('tasks').insert` sites with NO origin (trigger will label them 'unrecorded'):
| file:line | what |
|---|---|
| src/components/KanbanBoard.tsx:705 | board quick task |
| src/components/KanbanBoard.tsx:967 | sample task |
| src/components/EnhancedTaskGridView.tsx:529 | grid "new task" |
| src/components/SmartTaskInput.tsx:122 | smart input suggestion |
| src/components/TaskCreationModal.tsx:682 | task creation modal |
| src/utils/assignmentSync.ts:97, :224 | client-side assignment sync |
| src/utils/RealtimeVoiceAssistant.ts:1666 | Iris voice direct insert (would be 'unrecorded', not 'voice-call') |
| src/utils/demoData.ts:130 | demo data |
| supabase/functions/twilio-voice-handler/index.ts:333 | phone call task |
| supabase/functions/_shared/deadline-reminders-run.ts:106 | deadline reminder task |
| supabase/functions/create-test-task/index.ts:127, create-quick-test-task/index.ts:108 | test fns |
(method: node scan of every `from('tasks')` followed within 4 lines by `.insert(`/`.upsert(`, excluding *.test.*; calendar-integration-manager:254 was a false hit -- an update.)

## C4 Huddle mirror + confirm-ask (huddle origin/main c409b40) -- PASS
- tasks.server.ts L56 `ADD COLUMN IF NOT EXISTS origin JSONB`; upsert L409-433: 24 columns, 24 values ($1..$22, now(), $23::jsonb), 23 params with origin last (object -> JSON.stringify, else null). L422 `origin=COALESCE(EXCLUDED.origin, tasks.journey_tasks.origin)` -> a null never erases a known origin.
- getDueConfirmAsks L1237 selects `jt.origin`; autowork.server.ts L659 passes `origin: row.origin ?? null` into confirmIntentDirective; L199 puts `describeTaskOrigin(task.origin)` in the ask text.
- Webhook routes/api/public/tasks-sync.ts L47-59 passes the whole `payload.task` to upsertJourneyTask; journey trigger posts to_jsonb(NEW), and the journey origin trigger is BEFORE INSERT so the stamped value is in NEW.
- **turn_id**: `turnId = opts?.turnId` (huddle.functions.ts L810). The only caller that passes it is the durable runner L8626 (`turnId: record.id`). The direct server fn L8189 `runHuddleTurn(data)` and ceremonies.server.ts L52 pass no opts. So a create from the test harness (direct `sendHuddleMessage`) or a ceremony carries agent_id+huddle_id but NO turn_id -- the live probe without turn_id is EXPECTED from the code. Real client turns (durable path) carry turn_id at the 3 sites L1791, L3393, L3644. Not live-proven here: a durable-path create showing turn_id.
- Huddle suites: task-origin.test.ts ALL PASS; confirm-ask-context.test.ts 21/21.

## Verdict
C1 PASS, C2 PASS, C3 PASS (code), C4 PASS, C5 PASS (+14 unstamped insert sites listed), C6 PASS, C7 PARTIAL: A8 real, A10 does not guard --use-api, A12 INERT against dropping `$extra` from the by-name deploy lines.
