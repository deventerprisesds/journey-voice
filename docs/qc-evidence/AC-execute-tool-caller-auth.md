<!--
WHAT:          Tier 1 acceptance criteria for gating every POST to the execute-tool edge function on a
               proven caller (a working server key for this project, or the user's own access token).
WHY:           execute-tool is verify_jwt=false (supabase/config.toml:72-73), takes `userId` from the
               body (execute-tool/index.ts:3399) and runs a service-role client (index.ts:49, 3384).
               Anyone with the URL can act as any user. Only register_push_token is gated (index.ts:3416).
SUPERSEDES:    nothing
SUPERSEDED-BY: nothing -- current
EVIDENCE:      written cold by an independent AC subagent, 2026-12-12, from the files cited inline.
-->

# Acceptance Criteria: execute-tool caller authentication (Tier 1)

Task: every POST to `execute-tool` must prove its caller is (a) a server holding a working
service/secret key for THIS project, or (b) the signed-in user whose access token resolves via
`auth.getUser` to exactly the body `userId`. Anything else gets 401 and no tool runs.

Sources read: `supabase/functions/execute-tool/index.ts` (1-50, 235-244, 3378-3440),
`supabase/functions/_shared/push-auth.ts` (all), `_shared/push-auth.test.ts` (all),
`supabase/config.toml` (72-131), `huddle-proxy/index.ts` (26, 194-212),
`hybrid-assistant-api/index.ts` (12, 274-305), `conversation-relay-handler/index.ts` (8, 53-118, 334),
`_shared/tool-executor.ts` (15-105), `twilio-realtime-bridge/index.ts` (25, 689, 729-741),
`twilio-voice-handler/index.ts` (10, 237-275), `cloudflare/src/TwilioCallSession.ts` (14, 234, 491, 718-735, 1765-1800),
`.github/workflows/deploy-cloudflare.yml` (45-57), `src/components/QuickTaskInput.tsx` (60-80),
`src/hooks/useChatAssistant.ts` (455-560), `src/utils/RealtimeVoiceAssistant.ts` (495-515, 1225-1260),
`src/utils/UnifiedVoiceToolHandler.ts` (25-60), `src/utils/directLog.ts` (190-205),
`src/integrations/supabase/client.ts` (1-45).
NOT read: supabase-js source (`node_modules` is not installed in this checkout), so how
`functions.invoke` chooses its Authorization header is cited from Supabase docs, not from code.

Existing system this extends (not duplicates): `mintCaller` in `_shared/push-auth.ts:58-69`, already
wired at `execute-tool/index.ts:3416` for `register_push_token`. The change must widen that one
check (and its call site) to cover every tool. A second, parallel auth helper inside execute-tool
is an AC failure (AC-17).

## 1. Caller table

Swept with `grep -rn "execute-tool"` over `src/`, `cloudflare/`, `supabase/`, `.github/`, `scripts/`.

| # | Caller | file:line | Credential sent (Authorization) | `userId` source | Verdict after change |
|---|---|---|---|---|---|
| C1 | Web: quick task input | `src/components/QuickTaskInput.tsx:69` (`userId: user.id`, :78) | `supabase.functions.invoke`: the session access token when signed in (supabase-js fetchWithAuth; see Gaps G1) | session `user.id` | ALLOW as `owner_jwt` |
| C2 | Web: chat topic pick | `src/hooks/useChatAssistant.ts:473` (`userId: user.id`, :477) | same as C1 | session `user.id` | ALLOW `owner_jwt` |
| C3 | Web: chat schedule loop | `src/hooks/useChatAssistant.ts:542` (`userId: user.id`, :546) | same as C1 | session `user.id` | ALLOW `owner_jwt` |
| C4 | Web: WebRTC voice tools | `src/utils/RealtimeVoiceAssistant.ts:1242` (`userId: this.userId`, ~:1246) | same as C1 | `supabase.auth.getUser()` id, **or demo id `00000000-0000-0000-0000-000000000001` when signed out** (:506-508) | Signed in: ALLOW `owner_jwt`. Signed out (demo id + anon key): **401**. That is a behaviour change: demo voice loses every tool. See AC-14. |
| C5 | huddle-proxy | `supabase/functions/huddle-proxy/index.ts:198-209` | `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` (:26, :203) plus the same in `apikey` | resolved server-side after its own JOURNEY_PROXY_TOKEN check (per index.ts:3413-3414 comment) | ALLOW `service_role` |
| C6 | hybrid-assistant-api | `supabase/functions/hybrid-assistant-api/index.ts:294-303` | `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` (:12, :298) | its own request (see Gaps G4) | ALLOW `service_role` |
| C7 | conversation-relay-handler | `supabase/functions/conversation-relay-handler/index.ts:103-105` | `createClient(url, SUPABASE_SERVICE_ROLE_KEY).functions.invoke`: no session, so Bearer is the service key (:8, :103) | Twilio WS `customParameters.userId` (:334) | ALLOW `service_role` |
| C8 | twilio-realtime-bridge via `_shared/tool-executor.ts` | `tool-executor.ts:45-49` (hang_up safety net) and `:88-92` (every tool); called at `twilio-realtime-bridge/index.ts:689` | `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` (bridge :25) | WS `customParams.userId` or the session row (:729, :741) | ALLOW `service_role`, both call sites |
| C9 | Cloudflare TwilioCallSession | `cloudflare/src/TwilioCallSession.ts:1774-1780` | `Bearer ${env.SUPABASE_SERVICE_KEY}`, **no `apikey` header**; env set from GitHub secret `CF_SUPABASE_SERVICE_KEY` (`deploy-cloudflare.yml:57`) | WS start `customParameters.userId` (:491) | ALLOW if the key is a working server key for this project, byte-equal or not (AC-4, AC-5). Highest-risk caller: the key's format is unknown from code. |
| C10 | GET /definitions readers | `conversation-relay-handler/index.ts:58`, `hybrid-assistant-api/index.ts:33`, `sync-assistant-tools/index.ts:29`, `huddle-proxy/index.ts:~45`, `cloudflare/src/TwilioCallSession.ts:725` | various server keys | none | ALLOW, unchanged: the catalog stays unauthenticated (AC-12) |
| -- | twilio-voice-handler | `supabase/functions/twilio-voice-handler/index.ts:237` | n/a | n/a | **NOT a caller.** Its `executeTool` is a local switch over a service-role client (:238), not an HTTP call to execute-tool. The brief's list was wrong on this one. Out of scope here. |
| -- | `UnifiedVoiceToolHandler.executeToolUnified` | `src/utils/UnifiedVoiceToolHandler.ts:37-44` | `Bearer ${SUPABASE_PUBLISHABLE_KEY}` (the anon key) | caller-supplied | **Dead code:** `grep -rn "executeToolUnified\|from.*UnifiedVoiceToolHandler"` over src/cloudflare/supabase returns nothing. If revived it would get 401, which is correct. |
| -- | `directLog.probeEdgeFunction` | `src/utils/directLog.ts:200` | anon key | none | Only ever called with `'ping'` (`src/pages/Debug.tsx:236`). Not a caller. |

Internal: execute-tool calls other functions (`index.ts:1841, 1999, 2072, 2242-2597`) but never itself,
so there is no self-call to keep working.

### Observed live traffic (ground truth for which callers matter today)

Platform logs, project `wwxgajrtmslzklnyplah`, `function_edge_logs`, path like `%execute-tool%`,
read 2026-12-12 for two 24h slices (2026-12-10T12Z..12-11T12Z, and the 24h ending at read time):

| slice | method | status | `authorization` JWT role | user agent | count |
|---|---|---|---|---|---|
| last 24h | POST | 200 | service_role (iss `supabase`) | `Deno/2.1.4 (variant; SupabaseEdgeRuntime` | 141 |
| last 24h | GET /definitions | 200 | service_role | same | 2 |
| 12-10..12-11 | POST | 200 | service_role | same | 122 |
| 12-10..12-11 | GET /definitions | 200 | service_role | same | 1 |

**Observation:** in 48h every call was server-to-server with the legacy service-role JWT. There were
zero `authenticated`-role calls (browser) and zero calls from a Cloudflare user agent or ASN.
**Interpretation:** the web paths (C1-C4) and the Cloudflare path (C9) are rarely or never used
right now, so a regression there would NOT show in a day of logs. Their ACs must be proven by
deliberate test calls (section 4), not by waiting for traffic.

## 2. Acceptance criteria

Every AC is checked against the REAL handler through the existing probe harness
(`docs/qc-evidence/probes/harness.ts`, as used by `execute-tool/index.register-auth.test.ts:10-23`)
unless it says "live". "No side effect" means the harness `ops` log (`index.register-auth.test.ts:10`)
records zero insert/update/upsert/delete and zero outbound `functions.invoke`/`fetch` to another function.

### Happy paths
| # | Given / When / Then | Category | Observed via |
|---|---|---|---|
| AC-1 | Given `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>` (byte-equal), when POST `{toolName:'get_today_tasks', userId:X}`, then status 200 and the tool runs for X | happy | harness: status + tool read op present |
| AC-2 | Given `Bearer <jwt>` that `auth.getUser` resolves to X, when POST with `userId:X`, then 200 and the tool runs for X | happy | harness `jwtUsers` stub |
| AC-3 | Given `Bearer <k>` where k is byte-equal to ANY value in `JSON.parse(SUPABASE_SECRET_KEYS)` (the env var Supabase adds for new keys, per migration guide step 4), then 200, with no outbound verification call | happy (migration-proof) | harness with that env set; assert zero probe calls |
| AC-4 | Given `Bearer <k>` where k is not byte-equal to any configured key but IS a working server key for THIS project (the privileged probe against `SUPABASE_URL` env succeeds), then 200 | happy (C9) | harness stub of the probe returns success |
| AC-5 | Given AC-4 passed for key k within the cache TTL, when a second request carries k, then 200 with ZERO additional probe calls | perf | harness counts probe calls == 1 across 2 requests |
| AC-6 | Given each caller C1-C9 in section 1 at its cited line, when a static check reads its request construction, then C5-C9 send a server key on `Authorization: Bearer` and C1-C4 use `supabase.functions.invoke` on the shared signed-in client | regression | a source-reading test like `_shared/rebuild-schedule.test.ts:174-175` |

### Refusals (all: status 401, body exactly `{"success":false,"error":"unauthorized"}`, CORS headers present, no side effect)
| # | Given | Category |
|---|---|---|
| AC-7 | no `Authorization` header (with or without `apikey`) | error |
| AC-8 | `Bearer <legacy anon key>` (`src/integrations/supabase/client.ts:6`) and `Bearer sb_publishable_…`. The publishable key must ALSO fail the AC-4 probe path: refused even when the probe stub is called with it (the probe must report failure for a publishable key, see S-15) | error |
| AC-9 | `Bearer <jwt of user Z>` with body `userId: X` | error |
| AC-10 | expired, forged-signature, `alg:none`, or other-project JWT (getUser returns an error) and getUser THROWING (network down): refused, never allowed (fail closed, same as `push-auth.ts:62-68`) | error |
| AC-11 | the probe errors, times out or returns 5xx for an unknown opaque token: refused, and that failure is NOT cached as success (the next request probes again) | error |

### Shape, ordering and logging
| # | Given / When / Then | Category | Observed via |
|---|---|---|---|
| AC-12 | Given NO credential, when `GET …/execute-tool/definitions`, then 200 with `{tools, count}`, unchanged (`index.ts:3388-3395`). Kept open: the body is the static `toolDefinitions` catalog with no user data, and five server readers (caller table C10) depend on it. Gating it gains nothing, because knowing a tool name no longer lets anyone run it once AC-7..11 hold. Residual: it maps the attack surface for the relays in Gap G4. | regression | harness GET |
| AC-13 | Given no credential, when `POST …/execute-tool/definitions` (a POST is not routed to the catalog, `index.ts:3388` checks `GET`), then it is treated as a tool call and refused 401 | edge | harness |
| AC-14 | Given the web voice assistant signed OUT (`RealtimeVoiceAssistant.ts:506-508` demo id `0000…0001` with the anon key), when a tool fires, then 401 and the assistant shows its existing tool-error path (`:1256-1262`), not a crash. **This is a behaviour change: demo voice loses tools. Owner must accept it (Gap G3).** | error / regression | harness for 401; Playwright for the UI message |
| AC-15 | Given any refusal, then exactly one `console.warn` line `[EXECUTE-TOOL] refused <toolName>: <reason>` with reason drawn from a fixed set (e.g. `no_bearer`, `malformed_auth`, `not_a_key_or_user`, `jwt_user_mismatch`, `verify_error`). The line never contains the bearer value, any 8+ char substring of it, or the `apikey` value | error | harness captures console; assert `!line.includes(token.slice(0,8))` for every refused token |
| AC-16 | Given an ALLOWED call, then one log line names the caller kind (`service_key` / `secret_key_probe` / `owner_jwt`) and toolName, never the token. It is needed so section 4 can prove each caller live | observability | harness console |
| AC-17 | The check is ONE function in `_shared/push-auth.ts` (extended `mintCaller`, or a function it delegates to), called once before `executeToolCall` (`index.ts:3425`). There is no second token-comparison or getUser call written inline in execute-tool | architecture | `grep -c "getUser\|constantTimeEqual" execute-tool/index.ts` == 0 |
| AC-18 | The `userId` compared by the gate is the same binding passed to `executeToolCall` (`index.ts:3399`, `:3425`). No re-read from `args`/`context`. A non-string userId never reaches a tool on either path (service-key caller + `userId:123` gets 400, no side effect) | edge | harness |
| AC-19 | Existing 400 for missing `toolName`/`userId` (`index.ts:3401-3409`) is unchanged for every caller | regression | harness |

### register_push_token and shared-module regression
| # | Given / When / Then | Category |
|---|---|---|
| AC-20 | Every assertion in `execute-tool/index.register-auth.test.ts:27-53` passes UNCHANGED (service role 200 + row; own JWT 200; other JWT / anon / apikey-only / forged gets 401 and zero upserts) | regression |
| AC-21 | The test at `index.register-auth.test.ts:55-59` ("other tools are not newly refused") is the one test this change is meant to break. It is INVERTED (anon key on a non-register tool gives 401), with a comment saying it supersedes the old assertion, never deleted | regression |
| AC-22 | `send-push-notification` behaviour is unchanged: `_shared/push-auth.test.ts` (all) and `send-push-notification/index.auth.test.ts` pass unchanged. If `mintCaller` itself gains the probe/secret-keys paths, the change to send-push (`index.ts:265, :284`) is named in the PR as a deliberate widening. Otherwise the new paths are opt-in (a parameter) so send-push keeps byte-equal-only | regression / scope |
| AC-23 | Explicit statement in the PR: register_push_token now also accepts a probe-verified or `SUPABASE_SECRET_KEYS` server key (today: byte-equal service-role only, `index.ts:3416`). That follows the "service role" intent; it is a widening, and it is named | scope |
| AC-24 | `npm test` (`scripts/run-tests.mjs`) exits 0, the per-root floors still hold, and the new handler tests are discovered (count rises) | regression |
| AC-25 | Mutation-proved with `mutate.sh`: (a) remove the gate call, so AC-7/8/9 tests FAIL; (b) make the probe accept on error, so AC-11 FAILS; (c) skip the userId equality, so AC-9 FAILS; (d) log the token, so AC-15 FAILS. Each needs a `FIRED (control EQUIVALENT)` verdict | guard |

### Performance
| # | Given / When / Then |
|---|---|
| AC-26 | A byte-equal server-key call (the 140/day path observed above) makes ZERO extra network calls for auth. Harness: zero getUser, zero probe |
| AC-27 | An owner_jwt call makes exactly one `auth.getUser`. A random unknown token makes at most one getUser plus one probe, and a repeat of the same refused token within TTL makes zero probe calls (negative cache keyed by SHA-256 of the token, bounded size) |
| AC-28 | Probe positive-cache TTL is bounded (<= 10 min, proposed default, owner to confirm), so a revoked key stops working within that bound. The probe always targets `Deno.env SUPABASE_URL`, never a host from the request |

## 3. Spelling table (Tier 1: the change parses the Authorization header and matches `userId`)

Sources:
- **[6750]** RFC 6750 §2.1: `credentials = "Bearer" 1*SP b64token`.
- **[9110]** RFC 9110 §11.1: the auth-scheme is case-insensitive.
- **[FETCH]** WHATWG Fetch: `Headers` normalizes values by stripping leading/trailing HTTP whitespace, and `get()` returns repeated headers joined with `", "`.
- **[PA]** the existing parser, `push-auth.ts:27-30`: regex `^Bearer\s+(\S+)\s*$`, case-insensitive, after `trim()`.
- **[KEYS]** Supabase "API keys" guide (`supabase.com/docs/guides/getting-started/api-keys`): `sb_` keys are opaque, not JWTs, and should go on the `apikey` header; Edge Functions do not verify `apikey` for them ("implement your own `apikey`-header authorization logic inside the Edge Function").
- **[MIG]** Supabase "Migrating to publishable and secret API keys": `SUPABASE_SECRET_KEYS` / `SUPABASE_PUBLISHABLE_KEYS` env JSON; legacy keys "keep working until the end of 2026".
- **[GU]** Supabase auth `getUser(jwt)` validates the token on the Auth server (signature, expiry, revocation), unlike decoding locally.

Fixtures: `SK` = the edge function's `SUPABASE_SERVICE_ROLE_KEY`; `SS` = a working `sb_secret_…` for this project NOT byte-equal to SK; `jx` = a valid access token of user X; `jz` = one of user Z. Body `userId: X` unless stated.

| # | Input | Documented by | Expected | Wrong answer would be |
|---|---|---|---|---|
| S-1 | `Authorization: Bearer SK` | [6750][PA] | ALLOW service_key | FALSE REFUSAL (all C5-C8 break) |
| S-2 | `bearer SK` / `BEARER SK` | [9110][PA] `/i` | ALLOW | FALSE REFUSAL |
| S-3 | `Bearer  SK` (2 spaces), `Bearer\tSK` (tab), `  Bearer SK  ` | [6750] 1*SP; [FETCH] trim; [PA] `\s+`, `\s*$` | ALLOW (tab is a harmless over-acceptance vs 6750) | FALSE REFUSAL |
| S-4 | `BearerSK` (no separator) | [6750] | DENY | FALSE PASS |
| S-5 | `SK` (no scheme) | [6750][PA] | DENY | FALSE PASS |
| S-6 | `Basic SK`, `Token SK` | [9110] other schemes | DENY | FALSE PASS |
| S-7 | header absent; `""`; `Bearer`; `Bearer ` | [PA] returns '' | DENY | FALSE PASS |
| S-8 | `Bearer a b` (embedded space) | [6750] b64token has no SP | DENY | FALSE PASS |
| S-9 | two `Authorization` headers `Bearer jz` + `Bearer SK` (get() gives `Bearer jz, Bearer SK`) | [FETCH] combine | DENY (regex sees `jz,` then more text) | FALSE PASS if the second value were picked |
| S-10 | `apikey: <user jwt jx>`, no Authorization | [KEYS] apikey carries API keys, not sessions; `push-auth.test.ts:76` | DENY | FALSE PASS |
| S-11 | `apikey: SK` or `apikey: SS`, no Authorization | [KEYS] says new keys belong on `apikey` | **DECISION D1.** Recommended: ALLOW for execute-tool only, through the same server-key check (never the user path). Today `mintCaller` says none (`push-auth.test.ts:76`) | FALSE REFUSAL after a key migration if denied; FALSE PASS if any `apikey` value were accepted unverified |
| S-12 | `Bearer <JWT role=service_role, forged signature>` | [GU]; never trust unverified claims | DENY | FALSE PASS (decoding the `role` claim locally) |
| S-13 | `Bearer <legacy anon JWT, role=anon>` (`client.ts:6`) | [KEYS] | DENY | FALSE PASS |
| S-14 | `Bearer jx`, userId X / `Bearer jz`, userId X / `Bearer jx` expired | [GU] | ALLOW owner_jwt / DENY / DENY | FALSE PASS / FALSE PASS / FALSE PASS |
| S-15 | `Bearer sb_publishable_…` (this project) | [KEYS]: publishable has low privilege, so the probe fails | DENY | FALSE PASS through the probe path |
| S-16 | `Bearer SS` (working, not byte-equal) | [KEYS][MIG] | ALLOW via probe (AC-4) or via `SUPABASE_SECRET_KEYS` (AC-3) | FALSE REFUSAL (C9 breaks) |
| S-17 | `Bearer sb_secret_…` of ANOTHER project; revoked `SS`; `SS` + trailing char; `SB_SECRET_…` (case-changed) | keys are opaque and case-sensitive [KEYS] | DENY (revoked: DENY once TTL expires, AC-28) | FALSE PASS |
| S-18 | `Bearer x` while `SUPABASE_SERVICE_ROLE_KEY` is unset/empty | `push-auth.test.ts:80-81` | DENY | FALSE PASS (empty-equals-empty) |
| S-19 | `Bearer SK`, userId `""` / missing / `null` | `index.ts:3401` | 400, no tool | tool runs on an empty user |
| S-20 | `Bearer SK`, userId `123` / `{}` / `["X"]` | AC-18 | 400, no tool | tool runs with a non-string id |
| S-21 | `Bearer SK`, userId = any other non-empty string | server chooses the user (design) | ALLOW | n/a, by design |
| S-22 | `Bearer jx`, userId = X upper-cased, or `" X"` | exact match; Postgres uuid compare is case-insensitive so a server caller would still match | DENY | FALSE REFUSAL is the safe direction; web sends the lowercase `user.id` |
| S-23 | **over-match:** JSON body contains `"authorization":"Bearer SK"` or `"apikey":"SK"`, no header | gate reads headers only | DENY | FALSE PASS |
| S-24 | **over-match:** header `X-Authorization: Bearer SK` or `?apikey=SK` in the query | not read | DENY | FALSE PASS |
| S-25 | **over-match:** `Bearer SK` with body `userId: X` and `args.user_id: Z` / `context.userId: Z` | AC-18: only the top-level userId binds | the tool acts for X only | acting for Z |
| S-26 | `GET /execute-tool/definitions` with no credential; `GET /execute-tool/definitions/` (trailing slash) | `index.ts:3388` `endsWith('/definitions')` | 200 catalog / falls through to POST handling, so no tool runs (non-2xx) | n/a / tool run on GET |

## 4. How to verify live after deploy

The deploy is automatic on merge to `main` (`deploy-supabase-functions.yml`, per journey CLAUDE.md).
Read the deployed version first: `function_edge_logs.version` / `deployment_id`.

1. **Unauthenticated refusal (attacker view):** `curl -X POST …/functions/v1/execute-tool -d '{"toolName":"get_today_tasks","userId":"<owner id>"}'`, then again with `Authorization: Bearer <publishable/anon key>`. Expect 401 `{"success":false,"error":"unauthorized"}`, plus the AC-15 log line in the function logs. Use a read-only tool so a failure of the gate does no harm.
2. **Server callers still 200:** `query_logs` with `source='function_edge_logs'`, path `%execute-tool%`, grouped by `response.status_code` and `request.sb.jwt.authorization.payload.role` (the query in section 1). Expect the ~120-140/day service_role POSTs to stay 200 with zero 401s, plus AC-16 `service_key` lines. Huddle (C5): run `verify-push-channels.yml` (`huddle-proxy /tool` through execute-tool) and require success.
3. **Web user (C1-C4):** one Playwright run (GHA `verify-uat` pattern) signed in as a real user, using a `Test-` task title: Quick Task input creates a `Test-…` task. Expect a POST with `authorization.payload.role = authenticated` and status 200 in logs, then delete the task.
4. **Cloudflare (C9):** BEFORE merging, do the $1 check (Gap G2): from the Cloudflare worker logs or one test call, record whether `CF_SUPABASE_SERVICE_KEY` is the legacy JWT (logs show `authorization.payload.role=service_role`) or an opaque key (role empty). After deploy, place one test phone call that triggers a read tool and require status 200 plus an AC-16 line of kind `service_key` or `secret_key_probe`.
5. **Phone bridges (C7, C8):** one test call through each, with a read tool; require 200 in the logs.

## 5. Goal to AC coverage

- "Nobody can act as another user with just the URL": AC-7..11, S-4..S-15, S-17, S-23..S-25.
- "Every legitimate caller keeps working": AC-1..6, AC-12, AC-20, S-1..S-3, S-16, section 4.
- "Fix extends the existing check": AC-17, AC-22.
- "Refusals are diagnosable without leaking secrets": AC-15, AC-16.
- No AC lacks a goal; AC-26..28 serve the "keep working" goal (no latency regression on the hot path).

## 6. Gaps, decisions and open questions

- **D1 (decision):** should a server key presented ONLY in the `apikey` header count (S-11)? Supabase's own docs say new `sb_secret_` keys belong there. Recommended: yes for execute-tool, verified by the same server-key check. Reversible.
- **G1 (not read):** supabase-js `functions.invoke` header behaviour (session token if signed in, else the anon key) is cited from Supabase docs (self-hosted-auth-keys: "when authenticated, this contains the user session JWT"), not from source; `node_modules` is absent. Section 4 step 3 is the proof.
- **G2 (premise check before coding the probe):** the format of `CF_SUPABASE_SERVICE_KEY` is unknown. Also, the docs say a `Bearer sb_…` that does not match `apikey` may be rejected by the platform (`api-keys` guide: "You cannot send a publishable or secret key in the Authorization: Bearer header, except if the value exactly equals the apikey header"). C9 sends `Bearer` with NO `apikey` (`TwilioCallSession.ts:1777-1780`). If the key is `sb_secret_`, C9 may already fail TODAY, before this change: 48h of logs show zero C9 calls. Settle it first. If it is the legacy JWT, AC-4/5 are cheap insurance; if it is `sb_secret_`, C9 likely also needs `apikey` added.
- **G3 (behaviour change):** signed-out voice demo mode (`RealtimeVoiceAssistant.ts:508`) loses all tools (AC-14). Owner to accept.
- **G4 (residual, NOT closed by this change):** the server callers are only as safe as their own input checks. `conversation-relay-handler` (:334), `twilio-realtime-bridge` (:729), the Cloudflare worker (`TwilioCallSession.ts:491`) and `hybrid-assistant-api` are all `verify_jwt=false` (`config.toml:69-88`) and take `userId` from their own caller. If any of them accepts an unauthenticated request, it becomes the new open door and forwards it with a service key. Recommend one backlog row per relay.
- **G5 (residual):** body `context.userProfile` is trusted and forwarded (`index.ts:415`, `sendEmail` :2233-2249 skips the profile lookup when supplied). A signed-in user could probably supply someone else's email or phone. That is "acting as themselves" with a spoofed profile, so it is outside this gate, but it should get a row.
- **G6 (deadline):** legacy keys "keep working until the end of 2026" [MIG], which is 19 days from now. Every server caller and `index.ts:49` reads `SUPABASE_SERVICE_ROLE_KEY`. AC-3 makes the gate itself migration-proof, but the callers' outbound headers would still need the `apikey` change. Flag to the owner separately.
- **Performance defaults proposed (owner to confirm):** probe TTL <= 10 min; negative cache bounded (for example 500 entries); owner_jwt adds one getUser round trip.
