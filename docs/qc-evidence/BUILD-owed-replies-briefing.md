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
