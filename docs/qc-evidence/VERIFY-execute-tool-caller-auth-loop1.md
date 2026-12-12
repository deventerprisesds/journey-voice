<!--
WHAT:          Independent verification, loop 1, of PR #147 (execute-tool caller gate), head 75a52809.
WHY:           Tier 1 change (decides who may run any tool as any user); needs a cold verifier.
SUPERSEDES:    nothing. SUPERSEDED-BY: nothing -- current.
EVIDENCE:      commands and outputs inline; probe file docs/qc-evidence/probes/verify-caller-auth.probe.test.ts
-->
# VERIFY execute-tool caller auth, loop 1 (head 75a52809)

Worktree detached at 75a52809 (== origin/claude/wizardly-newton-zpaynu). Base origin/main 3c0a4e96.

## AC-24 npm test
`npm test` -> EXIT=0, `# tests 878 # pass 878 # fail 0`. Discovered list includes
`execute-tool/index.caller-auth.test.ts` and `execute-tool/index.register-auth.test.ts`. CONFIRMED.

## AC-20 / AC-21 / AC-22 test files unchanged except AC-21
`git diff origin/main...HEAD --stat -- _shared/push-auth.test.ts send-push-notification/` -> empty (unchanged).
`index.register-auth.test.ts` diff: only the last test renamed, comment added, `assert.notEqual(r.status,401)` ->
`assert.equal(r.status,401)`. Lines 27-53 untouched. CONFIRMED (AC-20, AC-21, AC-22 file-level).
`mintCaller` body unchanged in diff (new code appended after `callerIsUser`). CONFIRMED.

## Caller sweep (no false refusal), source read
| caller | file | credential | verdict under gate |
|---|---|---|---|
| huddle-proxy | huddle-proxy/index.ts:198-205 | Bearer + apikey = SUPABASE_SERVICE_ROLE_KEY | service_key |
| hybrid-assistant-api | hybrid-assistant-api/index.ts:294-298 | Bearer SUPABASE_SERVICE_ROLE_KEY | service_key |
| conversation-relay-handler | :103-105 createClient(url, SERVICE_ROLE).functions.invoke | supabase-js sends apikey=key and Bearer=key (no session) | service_key |
| tool-executor (twilio-realtime-bridge) | _shared/tool-executor.ts:45-49, :88-92; bridge :689 passes SUPABASE_SERVICE_KEY | Bearer service role | service_key |
| Cloudflare TwilioCallSession | cloudflare/src/TwilioCallSession.ts:1774-1780 | Bearer env.SUPABASE_SERVICE_KEY (GitHub secret CF_SUPABASE_SERVICE_KEY) | service_key ONLY IF byte-equal to the edge env's key or listed in SUPABASE_SECRET_KEYS. Secret value not observable. NOT VERIFIED (AC gap G2 still open). |
| Web QuickTaskInput / useChatAssistant / RealtimeVoiceAssistant (signed in) | functions.invoke, userId = session user.id | session JWT | owner_jwt |
| **android-bridge-template SupabaseTaskClient.createTask (widget + VoiceService)** | android-bridge-template/app/src/main/java/com/bridgetemplate/util/SupabaseTaskClient.kt:165-185 | `Authorization: Bearer <stored supabase_access_token>`, `apikey: anon`, userId = stored `supabase_user_id` | owner_jwt while the token is fresh. **NOT in the AC caller table nor the PR caller table.** It has a 401 -> refresh -> retry path (:178-183), so an expired token now costs a refresh; if the refresh fails the widget/voice quick-task fails where before the gate it succeeded. Unnamed behaviour change, low severity. |

Live logs (query_logs, function_edge_logs, path like %execute-tool%, last 24h, read 2026-12-12):
139+1+1 POST 200 and 2 GET 200, all role=service_role, one signature prefix `fDX3dd`, all UA
`Deno/2.1.4 SupabaseEdgeRuntime`. Zero authenticated-role, zero Cloudflare ASN. Observation: every live caller
today uses one single legacy service-role JWT. Interpretation: byte-equal with the edge env key, so the hot
path passes (inference, high confidence; the value itself is not visible).

## Verifier probes (docs/qc-evidence/probes/verify-caller-auth.probe.test.ts, run against the REAL handler)
`node --experimental-strip-types --test docs/qc-evidence/probes/verify-caller-auth.probe.test.ts` -> `# pass 11 # fail 0`.
- V1 duplicate `apikey` (anon, SK) and duplicate Authorization (SK first, then user JWT): 401, zero db ops.
- V2 nine write tools (send_email, initiate_phone_call, delete_task, quick_create_task, update_task, send_push,
  register_push_token, parse_and_create_tasks, delete_calendar_event) x {no cred, anon bearer, other user's JWT}:
  all 401, zero db ops, ZERO outbound fetch.
- V3 getUser throws / returns error WITH a user id / returns non-string id / returns null: all 401, zero db ops.
- V4 `apikey: SK` + `Authorization: Bearer <other user JWT>`: 200 (server key wins; D1 by design).
- V5 refused tokens (sb_secret near-miss, forged JWT, other user JWT) on both headers: no 8-char prefix/suffix in any log; an allowed sb_secret_ key is not logged.
- V6 crafted toolName from an ALLOWED caller (owner_jwt): **1 forged `[EXECUTE-TOOL] refused send_email: no_credential` line appears**, from the PRE-EXISTING `console.log(\`[EXECUTE-TOOL] Executing: ${toolName}\`)` at execute-tool/index.ts:335 (and `Unknown tool: ${toolName}` :511). Gate lines themselves are defanged.
- V7 SUPABASE_SERVICE_ROLE_KEY='' and SECRET_KEYS `{"a":""}` (fresh handler): blank apikey, `Bearer  `, `Bearer undefined`, none -> 401.
- V8 PUT/PATCH/DELETE and POST `/definitions/` without credential: 401, zero db ops; GET `/definitions/` (trailing slash): non-200, zero db ops.
- V9 owner X JWT, body userId Z, args.user_id/context.userId = X, tool delete_task: 401, zero db ops.
- V10 SECRET_KEYS as array / nested object / bare string: not keys, 401.
- V11 `Bearer<NBSP>SK` and `Bearer<VT>SK`: 200 (JS `\s` over-acceptance; needs SK, so not a false pass).

## Mutation checks (mutate.sh, all restored to HEAD, tree clean after)
| mutation | test cmd | result |
|---|---|---|
| index.ts `if (!caller.ok) {` -> `if (false && !caller.ok) {` | caller-auth test, pattern `AC-7/S-7: no credential` | FIRED (control EQUIVALENT), exit 0 |
| push-auth.ts apikey branch -> `if (apikey) return service_key` | caller-auth test, pattern `AC-8/S-13/S-15` | FIRED (control EQUIVALENT), exit 0 |
| push-auth.ts drop `error ||` from getUser result check | builder suites (caller-auth + register-auth + push-auth.test) | **INERT**: builder tests never feed getUser an error alongside a user id |
| same | verifier probe, pattern `V3 getUser throwing` | FIRED (control EQUIVALENT), exit 0 |
Interpretation: the guard is real; the PR's own suite does not cover that branch (real supabase-js does not return both, so low risk). Recommend lifting V3 into index.caller-auth.test.ts.

## Per-AC verdicts
| AC | verdict | evidence |
|---|---|---|
| AC-1 | CONFIRMED | builder test + V4; 200, tool op, 0 getUser |
| AC-2 | CONFIRMED | builder test; 1 getUser |
| AC-3 | CONFIRMED | builder test; 0 getUser |
| AC-4 | NOT MET (deliberate, named in PR) | no probe path; a working non-byte-equal key not in SUPABASE_SECRET_KEYS gets 401 |
| AC-5 | NOT MET (deliberate) | no probe path |
| AC-6 | NOT MET as written (no automated static check); manual source read CONFIRMED for C1-C8; C9 unknown; extra caller Android widget found |
| AC-7 | CONFIRMED | builder test + V2/V7/V8 |
| AC-8 | CONFIRMED (probe clause N/A) | builder test + V2 |
| AC-9 | CONFIRMED | builder + V2/V9 |
| AC-10 | CONFIRMED | builder + V3 (via real handler) |
| AC-11 | NOT APPLICABLE (no probe path) |
| AC-12 | CONFIRMED | builder test (GET /definitions 200 unauthenticated) |
| AC-13 | CONFIRMED | builder test + V8 |
| AC-14 | CONFIRMED for 401 (harness); UI path read in source (RealtimeVoiceAssistant.ts:1256-1263 `if (error)` -> tool-error result, no throw); NOT run in a browser |
| AC-15 | CONFIRMED | builder + V5 |
| AC-16 | CONFIRMED | builder test |
| AC-17 | CONFIRMED | handler slice has 0 getUser/constantTimeEqual/bearerToken/authorization, 1 `toolCaller(` |
| AC-18 | CONFIRMED | builder test (6 userId shapes x 3 callers, 400) + V9 |
| AC-19 | CONFIRMED | builder test |
| AC-20 | CONFIRMED | file diff + npm test |
| AC-21 | CONFIRMED | inverted, comment, not deleted |
| AC-22 | CONFIRMED | push-auth.test.ts, send-push tests, mintCaller unchanged |
| AC-23 | CONFIRMED | named in PR; builder F2 test |
| AC-24 | CONFIRMED | 878/878 |
| AC-25 | CONFIRMED for (a); (c)/(d) claimed by builder, not re-run; (b) N/A; extra INERT found (above) |
| AC-26 | CONFIRMED | builder AC-1 test: 0 getUser |
| AC-27 | CONFIRMED for owner_jwt (1 getUser); probe/negative-cache parts N/A |
| AC-28 | N/A (no probe) |

## Claim (4) logs
Tokens: CONFIRMED never logged (builder AC-15/16 + V5). Forgery: CONFIRMED for the gate's own lines and for
refused callers; **REFUTED for authenticated callers** via the pre-existing index.ts:335 `Executing:` line (V6).
Not a regression, but the red-team F1 test title "a crafted toolName cannot forge or split a log line" over-states it,
and section 4's live proof greps for `allowed: service_key`, which a signed-in user can now inject into a log event.

## (5) Behaviour changes not named in the PR body
1. android-bridge-template `SupabaseTaskClient.createTask` (widget + VoiceService quick task) is a direct execute-tool caller missing from both caller tables. It sends the stored user JWT so it passes as owner_jwt; but a STALE stored token, which the open gate used to accept, now gets 401 and depends on the refresh path (:178-183). If refresh fails the quick task now fails.
2. Cloudflare C9 is listed in the PR as "passes as service_key" without evidence; CF_SUPABASE_SERVICE_KEY's value/format is not observable and zero C9 traffic in 24h logs. Unverified claim.
3. Unrelated pre-existing red: docs/qc-evidence/probes/alarm-action.probe.test.ts C2b fails (regex on action-token.ts); not touched by this PR, not in npm test roots.
