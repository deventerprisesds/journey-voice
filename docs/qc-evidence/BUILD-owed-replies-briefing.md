# BUILD — "You still owe" section in the window briefing email

WHAT:       progress log for adding the owed-replies section (pulled from Huddle) to journey's window briefing email.
WHY:        owner-approved option A: the window email should list the email replies / Teams chats still owed.
SUPERSEDES: nothing. SUPERSEDED-BY: nothing -- current.
EVIDENCE:   this file; branch `claude_owed-replies-briefing`.

## Step 1 — read the code on origin/main (a3183b50)
Observed (read this session):
- Email branch: `supabase/functions/notification-delivery/index.ts` ~L284-430 builds `briefingInput`, calls
  `renderBriefingBody` / `renderBriefingHtml`, then `send-unified-notification`.
- Iris POST (~L593-615) reads `profiles.email` by `user_id`, gates on `JOURNEY_PROXY_TOKEN`, URL derived from
  `HUDDLE_SYNC_URL` -> `/api/public/run-schedule-brief`. `irisWindowRequest` only fires for `call_id` starting `window_`.
- Huddle pull pattern: `_shared/digest-source-standup.ts` `fetchHuddleStandup` (POST, `x-webhook-secret`,
  returns null on non-2xx/throw); URL = env `HUDDLE_STANDUP_URL` || `HUDDLE_STANDUP_URL_DEFAULT`
  (constants in `_shared/digest-source.ts`); gate `isHuddleIntegrated({huddleUrl, proxyToken})`.
- Tests: `npm test` -> `scripts/run-tests.mjs` (node --experimental-strip-types --test over src, supabase/functions, ...).

## Step 2 — implementation (commit 2370e3be)
- `_shared/digest-source.ts`: `HUDDLE_OWED_REPLIES_URL_ENV = "HUDDLE_OWED_REPLIES_URL"`, default
  `https://icy-flower-0f415200f.7.azurestaticapps.net/api/public/owed-replies` (same host and override
  convention as `HUDDLE_STANDUP_URL`).
- `_shared/digest-source-owed-replies.ts` (new): `fetchOwedReplies` (POST `{caller:{entra_email}, timeZone}`,
  `x-webhook-secret: JOURNEY_PROXY_TOKEN`, 5s timeout via AbortController + Promise.race; null on non-2xx,
  timeout, throw, malformed JSON, `ok:false`, `total<=0`, no usable items) and `loadOwedReplies` (gated on
  `isHuddleIntegrated({huddleUrl, proxyToken})` + a non-empty email).
- `notification-delivery/notification-body.ts`: `BriefingInput.owedReplies` / `now`; `buildOwedSection`
  (null when nothing to show) feeds BOTH renderers. Text: appended after the schedule on both the timeline
  and legacy paths. HTML: a row after the schedule sections, before the "Sent by TaskOS" footer; every
  sender string escaped; draft link only when `https://`.
- `notification-delivery/index.ts`: for `call_id` starting `window_` only (the same set Iris's window
  brief fires for), reads `profiles.email` by `user_id` (same source as the run-schedule-brief POST) and
  calls `loadOwedReplies`, wrapped in try/catch, then passes `owedReplies` into `briefingInput`.

## Step 3 — tests (src/utils/owedReplies.test.ts)
`node --experimental-strip-types --test src/utils/owedReplies.test.ts` -> tests 22, pass 22, fail 0.
`npm test` -> tests 948, pass 948, fail 0. `npm run check:symbols` -> 0 NEW undefined symbols.

## Step 4 — mutation proofs (mutate.sh, anchors in the scratchpad)
| guard | mutation | test name | verdict | exit |
|---|---|---|---|---|
| empty omits section | `buildOwedSection` guard -> `if (!owed) return null;` | empty-omits | FIRED (control EQUIVALENT) | 0 |
| failure returns null | catch `return null;` -> `throw err;` | fetch-failure-null | FIRED (control EQUIVALENT) | 0 |
| non-200 returns null | `if (!res.ok) {` -> `if (false) {` | fetch-failure-null | FIRED (control EQUIVALENT) | 0 |

## Not verified
- No `deno`/`tsc` in this container: no typecheck of the edge function ran (node strip-types only executes).
- Not deployed, not run against the live Huddle endpoint (being built in parallel).
