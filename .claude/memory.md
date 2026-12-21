# Project Memory — journey-voice
Last updated: 2026-12-21

> **MOVE THE DATE ABOVE IN THE SAME COMMIT THAT APPENDS A SECTION.** It read `2026-09-21` while
> this file already carried sections dated 2026-10-08 and 2026-10-12 — three weeks of the header
> claiming the document was current when it was not. Caught by the Stop gate, not by a reader.
>
> **Trust a section's own date over this header.** Every section below names its date and PR
> (`## … (#35, 2026-10-12)`), which is the shape that cannot rot: a section is stamped by the
> commit that writes it, so the stamp and the content arrive together. This file-level date is a
> convenience and is structurally the most likely thing here to be stale — so it is the one to
> distrust, never the sections. `actions.md` has no file-level stamp at all, deliberately, for
> the same reason: its ACT entries each carry their own date.





- [2026-11-19] Calendar ignore list now also drops TENTATIVE events (show_as) — `_shared/calendar-ignore.ts` isIgnoredCalendarEvent; config.calendarIgnoreTentative (default on). AC-MTG-7 superseded for stored calendar. #130. NOT owner-confirmed.
- [2026-11-20] SUPERSEDES the line above (branch `claude_tentative-group-only`, NOT merged/deployed): tentative is ignored only for GROUP invites (>= `TENTATIVE_GROUP_MIN_OTHERS`=2 other people via meetings.ts otherPeople; `attendees:[]` kept). Delta-sync purge is targeted by id (`purgeTentativeGroups`). New: 15-min `calendar-delta-sync-job` cron (migration 20261120120000, NOT applied) and a today-change single-day rebuild (`calendar-today-change.ts` + `kickCalendarChangeRebuild`, triggerSource `calendar_change`). Evidence: docs/qc-evidence/BUILD-tentative-group-only.md.

## Feature status / Active work — task origin: every task says where it came from (2026-12-21, #154-#158 merged + deployed; owner NOT yet confirmed on a real task)
- `public.tasks.origin jsonb`: `{via, tool, input, agent_id, huddle_id, turn_id, call_session_id, ref, at}`. Vocabulary in
  `supabase/functions/_shared/task-origin.ts` (`TASK_ORIGIN_VIA`). A BEFORE INSERT trigger writes `{via:'unrecorded'}` when a
  writer sets none, so a gap is countable. Web-app (`src/`) stamps go live only on a Lovable publish.
- **Guard:** `src/utils/taskOrigin.test.ts` sweeps every file that inserts into `public.tasks`; a new writer with no origin, or an
  unknown `via`, fails the suite. Verifier loop 2 found 13 unlabelled writers a per-file list never named; the sweep found a 14th.
- **The owner's MCP is Huddle's EDS MCP, not journey's `mcp` function.** journey `mcp` has no registered OAuth client and 0 calls.
  EDS MCP runs through Huddle's voice executor (`dm-iris-chase`), so its creates looked like an Iris chat until Huddle began sending
  `channel:'mcp'` + `runId` (`huddleOriginHint` -> `via:'mcp'`, `ref:'eds-mcp:<runId>'`). Test MCP behaviour with the
  `mcp__EDS_MCP__*` tools once the connector is connected, then read the row's `origin`.
- **Hardening — a tool that advertises an argument must honour it.** `quick_create_task` advertised priority/category/duration and
  passed only title+date to the parser (its comment claimed the hints were "injected by prefixing"; nothing was). Measured: LOW asked,
  MEDIUM stored. Fixed #158 (`args.overrides`). Still NOT wired: `window`; the parser still rewords titles. When adding a tool
  parameter, test that it reaches the insert, not just the definition.
- **mcp deploy:** its local bundle is 27 MB (HTTP 413), so `deploy-all-functions.sh` deploys it with `--use-api` (`DEPLOY_SERVER_BUNDLE`);
  A13 in `scripts/deploy-all-functions.test.mjs` runs the by-name steps with a stub `supabase` to prove it.

## Feature status / Active work — "You still owe" in window briefings (2026-12-18, #151 merged + deployed; owner NOT yet confirmed)
- Window-call emails (`call_id` `window_*`) fetch Huddle `POST /api/public/owed-replies` (`HUDDLE_OWED_REPLIES_URL` or the SWA default; `JOURNEY_PROXY_TOKEN`; owner email = `profiles.email`) and render a "You still owe" section; null/empty/timeout => section omitted, email unchanged. Huddle lists `chat.email_replies` kind email owed|drafted from the last 14 days (oldest 25), and puts the same list as a Dismiss card on Iris's window message.
- Owner-facing cause of the 2026-12-17 10pm alert batch: Trinnex mail reaches Huddle only via the Power Automate `emails.json` feed, last published 22:13:45 ET that day — not a journey or Huddle delay.

## execute-tool caller gate (#147, 2026-12-12, merged + deployed; owner NOT yet confirmed)
- Every execute-tool POST must now prove a caller: `toolCaller()` in `_shared/push-auth.ts`. Server keys = `SUPABASE_SERVICE_ROLE_KEY` + every value of `SUPABASE_SECRET_KEYS` JSON, accepted on `Authorization: Bearer` OR `apikey`. User path = `auth.getUser(bearer).id === body.userId`, exact.
- All real server callers (huddle-proxy, hybrid-assistant-api, conversation-relay-handler, `_shared/tool-executor.ts`, Cloudflare TwilioCallSession) send the service key as Bearer — they keep working. Web callers use `functions.invoke` with the signed-in session.
- **Supabase legacy keys deadline (read in Supabase docs 2026-12-12):** "The legacy anon and service_role keys keep working until the end of 2026" — 19 days out. New `sb_secret_` keys go on the `apikey` header, not Bearer. Every server-to-server caller above sends the legacy key as Bearer; the gate already accepts sb_secret_ on either header, but each CALLER must be migrated before the cut-off. Not done — flagged to owner.
- Known residual gaps (not this fix): the relays (conversation-relay-handler, twilio bridges) are verify_jwt=false and take userId from their own callers (G4); `context.userProfile` is trusted by sendEmail (G5).
- Logs: `[EXECUTE-TOOL] refused <tool>: <reason>` / `[EXECUTE-TOOL] <tool> allowed: <kind>` — use these in query_logs to prove live callers.

## Ignore by Outlook category -- LIVE (2026-11-22 #140; owner NOT yet confirmed in the app)
- `config.calendarIgnoreCategories` (names, exact match after trim + case-fold) in `_shared/calendar-ignore.ts`; every writer (OneDrive feed, delta-sync, integration-manager) stores `external_calendar_events.categories`. Owner has `["Purple category"]`.
- The OneDrive snapshot carries `categories` arrays on every record (probe huddle run 44970672964). Outlook delta links never persist (`update_calendar_sync_token` filters on auth.uid(), null under service role), so every delta run is a full sync and new `$select` fields reach all connections.
- Huddle is NOT covered: its own hardcoded feed rule.
## Recurrence already exists in 5 forms; NOT a recurring task (2026-11-22, design question, nothing built)
- Digests: hourly `notification-scheduler-job` plus `shouldSendAtLocalHour(now,tz,hour,weekday)` (daily 8am, weekly Sun 9am). Activities: days/everyNWeeks, busy blocks only, no alerts. Scheduled calls, ceremonies (`days_of_week`), Huddle `scheduling-config` cadences.
- Absent: a task that recurs, or a reminder that repeats until DONE. Huddle reminders are one-shot, skip quiet hours, and send no email. See ACT:timecard-nag.
- Hardening: never claim "X doesn't exist" from one file. Sweep `information_schema` + `cron.job` + both repos (accuracy-log 2026-11-22).

## Done tasks kept on the schedule; Research Paper under-sized; MGT-702 dropped (2026-11-15, #117 merged + deployed; owner NOT yet confirmed)
- **#117 (e93bcd7, deploy run 43727767655 success):** STEP 1.25 took EVERY scheduled DONE task off the schedule
  on each build. Midnight runs hid it; the 11-12 08:34 rebuild removed a task Done at 07:45 from 08:00-10:00.
  Now only DONE tasks whose slot has NOT started are freed (`_shared/done-slot.ts`, DS-1..4, mutation-proved).
  Owner rule: "it shouldn't be removed from the schedule because it was done ... views cross out, never disappear".
  The owner's mistaken Done on "Create two Trinnex images" was reverted to UP_NEXT (owner said it was a mistake).
- **Correction:** I told the owner on 11-12 the morning slot was "freed early and nothing refills it". Wrong --
  the rebuild REMOVED the task (log 13:34:29 "Cleared scheduling from 1 completed tasks").
- **Research Paper (MGT-782, due 12-09):** WAS scheduled -- session 1 on Sun 11-08 10:00, then Thu 11-12 19:00,
  now Thu 11-19 19:00; session 2 planned 11-26. Defects: (1) default 180 min effort for every assignment =
  2 x 90 min for a whole paper; (2) a missed session is re-spread evenly to finish-by (12-02), so it moves a
  WEEK out, not to the next free evening. Decision pending (type-based effort + next-slot re-plan).
- **MGT-702:** `currentCourseKeys` (assignment-intake.ts:116) counts a course only if it has an open dated
  assignment today or later. Last dated MGT-702 item = Checkpoint 2 (11-08), so since 11-09 sync lists
  only MGT-782. The class still meets Tue 19:00; Nexus has no future MGT-702 rows (never captured).
- **11-13 build died after day 4** (shutdown ~05:04, about 4 min in); days 5-7 kept old placements. 11-14 and
  11-15 completed. Risk remains for long runs.

## Week builds cut off at 150s; coursework never reaches Nexus (2026-11-12, #115 merged + deployed)
- **Cut-off:** the gateway ends a WAITING request at 150s. The owner's 7-day build took longer on 11-11 and
  11-12 (edge log `POST 504` at 05:02:33): days 5-7 unbuilt, top-up skipped, no `nightly_schedule_built` row.
  #115: week runs answer 202 and finish under `EdgeRuntime.waitUntil` (`_shared/builder-background.ts`).
  Single-day runs unchanged. Live: 202 in 3ms (request 985262).
  Deploy attempt 1 failed at `supabase/setup-cli@v1 version: latest` -- "rate limit exceeded" resolving the
  CLI version; the re-run passed.
- **"Empty morning" 11-12:** NOT a builder gap. 8-10 held "Create two Trinnex images"; the owner tapped Done
  on its phone alarm at 07:45 (activity_log `android_alarm_action`). Nothing refills a slot freed early.
- **Missing assignments:** Nexus holds only what the browser extension captures while the owner browses
  Canvas (`extension/manifest.json`: "as you browse, for when the LMS API isn't available"). No Canvas
  timer exists. Last real capture 2026-10-27, so nothing due 11-09..15 except Checkpoint 2. The sync is
  fine (569 rows read nightly). Decision pending: Canvas calendar feed + "no coursework captured" warning.
- Leftover `Test-Checkpoint 2 (UAT …)` rows from another session's tests: 4 on the journey board, 3 in Nexus.
  Delete blocked by an unanswered tool approval; awaiting owner yes.

## Settings "Download" tab — how APK links are served (2026-11-10, LIVE; owner NOT yet confirmed in the app)
- TaskOS (`src/components/AppDownloadsSettings.tsx`) -> edge fn `app-downloads` -> bridge-builder `GET /api/getLatestApk?appId=..`; Huddle's server fn calls the same endpoint. Auth = `JOURNEY_PROXY_TOKEN` in `x-journey-proxy-token` (no new secret).
- The token reaches the bridge-builder Function via THIS repo's `sync-bridge-builder-token.yml` (journey's Azure principal can write `bridge-builder-api` settings; bridge-builder's own Actions cannot). **Rotating `JOURNEY_PROXY_TOKEN` => re-dispatch that workflow**, or both Download tabs return `bridge_401`.
- `bridge-apks` blob container is PRIVATE (unsigned URL = 409); links in bridge.config.json expire 30 days after each build. The CCR proxy blocks `*.blob.core.windows.net` and `*.supabase.co` — check from a runner.
- Installed version comes from `AndroidBridge.getCapabilities().version` (no Android change needed).
## Phone push "sent but not shown" — read the phone's own report (2026-11-08)
- `send-push-notification` logging "FCM sent … success" only proves Google accepted the push. Whether the phone SHOWED it is reported by the app: activity_log rows with activity_type `android_alarm_trace`, messages `FCM_RX`, `FCM_FIRE`, and (from Huddle v1.0.17 / android-bridge-template #29) `NOTIF_DIAG … verdict=<SHOWN|APP_NOTIFICATIONS_OFF|CHANNEL_OFF|CHANNEL_MISSING|POSTED_BUT_NOT_IN_SHADE|NOT_POSTED_BY_APP>`.
- Pushes with no task now carry a TRACE-ONLY token (journey-voice #108); `verifyActionToken` refuses it unless `allowTraceOnly` — never pass that flag outside alarm-action's trace op.

## Feature status / Active work — work-calendar feed from EDS OneDrive (2026-11-08, LIVE; owner NOT yet confirmed in the app)
- **What:** the owner's work mailbox sits in another company's tenant that refuses our Graph app. His Power Automate flow publishes `/automation/appointments/appointments.json` to his EDS OneDrive. TaskOS reads it in `calendar-delta-sync` (`_shared/onedrive-feed.ts` + `onedrive-feed-sync.ts`) and writes read-only rows to `external_calendar_events` (`calendar_id='onedrive-feed'`, ids `feed:<mailbox>:<id>`, no bodies), anchored to the EDS Outlook connection. Daily brief, meetings digest and planner pick them up with no per-feature code.
- **Key:** the SAME app-only Graph key as Huddle (`AZURE_TENANT_ID/CLIENT_ID/CLIENT_SECRET` edge secrets) + `TASKOS_ONEDRIVE_FEED` binding. journey-voice is a PERSONAL-account repo, so the Huddle org's secrets cannot reach it: huddle-extension-app `taskos-feed-key.yml` copied them into journey repo secrets (run 42448691432); `deploy-supabase-functions.yml` syncs them to edge secrets when set.
- **Evidence:** #102 (feed), #103 (app key; reverted the Files.Read sign-in scope), #104 (ledger). The 2026-11-08 05:00:08 UTC sync stored 19 meetings (18 upcoming, 14 in Nov 9-13), all on connection bb04653a. Ledger: `.claude/actions.md` ACT:trinnex-onedrive-taskos.
- **Decided (owner):** email stays in Huddle (TaskOS has NO email in its daily messages — none existed before); the existing Huddle "same-inbox self" rule (since 2026-10-19) stays.

## Hardening — 2026-11-08: chose a delegated sign-in token where the owner's existing app key fit
- **Miss:** built #102 on the owner's delegated Outlook refresh token (Files.Read). Owner: "This seems like a patch instead of a long term solution... use graph like huddle using same key". A personal sign-in lapses on password change / sign-out / revocation / 90 idle days and needed a re-consent.
- **Rule:** for server-side reads of EDS-tenant data, use the existing app-only Graph key; check up front whether the target repo can actually SEE that key (personal-account repos cannot read org secrets) and say so, instead of picking a weaker auth path silently.

## Nightly scheduling: assignment work spread over time + account switch (#77-#96, 2026-11-04/05; owner NOT yet confirmed in the app)
- Coursework source = Nexus `content.assignments` (#77); journey `public.assignments` is stale since 2026-04-06.
- Work sessions `📚 <title> k of m (<course>)` spread before finish-by (#78, #87); Activities count as busy (PASS-3b).
- Conflict rules `config.conflictRules` (#92); owner rule: coursework weight 10. Old `categoryWeights` +20 education seed
  stays ON until the owner turns it off ("better than nothing").
- Per-category `keywordsCanLeaveWindows` (#91); VENTURES=false, so Ventures never leak into daytime.
- Per-day rebuild (#94): STEP 1.1 no longer empties the week up front; each day clears its own leftovers when reached.
  cron job 11 = one POST per account. Verified live 2026-11-05 18:46Z (7/7 days, no day lost blocks).
- Per-account nightly switch `config.nightlySchedule = {enabled,label}` (#96), default ON, cron runs only.
  Data 2026-11-05: madison (`cce61d43`) OFF; demo `00000000-…-0001` labelled "DEMO MODE placeholder", left on.
  Verified live: madison cron run -> `skipped: nightly_schedule_off`.
- **TRAP — two account-linking systems.** `public.user_email_aliases` (von.ellis@ -> dev@ account `a3378f93`) is read
  ONLY by `huddle-proxy` (Huddle's Entra sign-in). journey's own Google sign-in (`src/pages/Auth.tsx`, Supabase Auth)
  never reads it, so signing in to journey as von.ellis@ on 2026-08-01 created a SEPARATE auth user `4132de9e`
  (0 tasks). "The emails are linked" is true in the alias table and false in Supabase Auth. Check BOTH.
- Hardening: answered "which accounts / are they linked" from `auth.identities` alone and missed the alias table;
  the owner had to say "look deeper". Grep for every table holding emails (`information_schema.columns`) first.
- Unmerged: `claude_grouped-sessions` (one card with "1 of x" blocks, option B default). Snapshots
  `_sched_snapshot_2026110*` to drop later.

## JOB category, Phase 1 — SHIPPED 2026-11-04 (#80 + #86 merged, edge fns deployed, data applied; owner NOT yet confirmed in the app)
Owner accepted a role at Trinnex. **JOB** = employer work (business hours by default); **CAREER** = next role
(after work + weekends); client work and own apps = **VENTURES**; SDLC / ops decks / ops diagrams / Esri / Power BI =
JOB. No employment start date (owner: "a moot point, stop applying that logic").
- **One category list**: `supabase/functions/_shared/categories.ts` (JOB directly before CAREER). LIFE's label is
  **Life** — the #35 swap to "Personal" was reverted by #40 (7401f71); the "LIFE vs PERSONAL" section below
  describes the pre-revert state.
- **Keyword lanes gate keyword windows**: `_shared/keyword-rules.ts`, used by the nightly scheduler AND the daily
  QC. A lane that is not a category (e.g. `flexible`) applies to all. PERSONAL counts as LIFE, EDUCATION as
  PROF_EDUCATION for this rule only. `schedulingService.extractSchedulingContext` (uncategorised tasks) left as is.
- **Name hints** = keyword rows with window Flexible + a category lane: the category AI reads them, the scheduler
  skips them. Employer name comes from `profiles.company`.
- **resolveConfig now fills missing categories from defaults** (saved rows still win) — without this JOB showed in
  Settings but the scheduler placed it anywhere.
- **Scorecard** must run off-box (`eval-job-category.yml`): this session's proxy refuses the project host (CONNECT
  403), and `npm ci` cannot run here (149 lockfile entries resolve to europe-west1-npm.pkg.dev, refused) — use
  `npm install --package-lock=false --ignore-scripts` for local typechecks, never commit the lock change.
- Huddle side: deventerpriseds-org/huddle-extension-app#130 (hue 200, "Job" before Career, cole-blake owns JOB).
- Phone widget list gains JOB in `public/bridge.config.json` (f5f17f9) — only reaches the phone on the next APK build.
- Status: live. Scorecard 26/27 (E-21 SDLC+product name is 2/3). journey screens ship via Lovable — owner must hard-refresh to confirm.

## Activities — reserved time that is NOT a task (2026-10-29, MERGED #76 `ab9834b`, edge fns DEPLOYED; owner not yet confirmed live)

- **undef-check trap:** its import regex `import\s+([^;]*?)\s+from` stops at the FIRST "from", so an
  imported name starting with `from` (e.g. `fromMinutes`) makes it misread the whole import line and
  report every name in it as undefined. Hence `minutesToHHMM`.
- **Every settings writer must REFUSE on a failed read** (`readActivityPrefs`, `readCaveats`): writers
  save `{...config, key}`, so `{}` after a read error wipes timeWindows/categoryMappings/caveats/activities.

- **Contract:** `supabase/functions/_shared/activities.ts`. Stored at `user_scheduling_prefs.config.activities`.
  `undefined` = never saved → seed applies (Lunch floating 11:30–13:30 weekdays, length =
  `workingHours.breakMinutes`; Gym on-demand 120 min, pushes the day). `[]` = owner removed all. Never
  default it to `[]` (client `mergeSchedulingConfig` carries it as `undefined` when absent for this reason).
- **Busy time had exactly two sources before this** (scheduled `tasks` + `external_calendar_events`);
  activities are the third, expanded by `activityBusySlots()` in all four readers: nightly capacity,
  batch busy list AND its hard post-AI overlap rejection (`OVERLAPS_ACTIVITY`), smart scheduler prompt,
  execute-tool `findOpenSlots` (so `move_task_to_day` too). A fifth reader must call the same function.
- **The app imports the edge module directly** (`../../supabase/functions/_shared/activities.ts`;
  `allowImportingTsExtensions` is on) — no client mirror to drift.
- **start_activity (gym push):** writes the block as a `one_off` activity for today, shifts displaced
  tasks via `planPush` (meetings + locked activities never move → conflicts), unschedules what passes
  its category's latest window end, saves `config.lastActivityStart` for `undo_activity_start`.
  Past one-offs are pruned on every write.
- **deno.land is denied by this sandbox's egress** — `deno check` cannot run here; CI's
  `parse-edge-functions.yml` uses `deno fmt --check` (parse only) for the same reason.

## Edge deploy all-mode: one call per function; `mcp` excluded (2026-10-27, branch claude_deploy-all-per-function, NOT merged)
- **The trap:** all-mode (any `_shared` change, or dispatch `all`) used to be ONE bulk `supabase functions deploy`.
  It stops at the first failure. `mcp` bundles to 27 MB → HTTP 413, so runs 39159443758 (10-18) and 40575132776
  (10-27) deployed agenda-manager…manage-push-subscription and NEVER attempted anything after `mcp`.
- **Fix (on the branch):** `scripts/deploy-all-functions.sh` deploys per folder, keeps going, prints a table, and
  fails at the END. `DEPLOY_ALL_EXCLUDE` in the step defaults to `mcp: <reason>`. Tested by
  `scripts/deploy-all-functions.test.mjs` (stub `supabase`); evidence `docs/qc-evidence/FIX-deploy-all-per-function.md`.
- **Why mcp is 27 MB (deno info, 94 MB graph):** `@lovable.dev/mcp-js@0.20.0` declares `esbuild` as a dep and
  `vite >=5 <9` as a peer. Deno resolves vite 8 → rolldown + lightningcss native binaries. The duplicate imports
  are NOT a cause. `supabase/functions/mcp/index.ts` is generated by the Lovable Vite plugin, so do not hand-edit it.
  Live `mcp` is v168 (2026-07-09), and showed 0 requests in the last 24h.
- `mode=list` still aborts on its first failure (unchanged by request).

## App name is TaskOS (2026-10-19) — labels only
Owner chose **TaskOS**. Only what a person sees changes; `journey-voice.lovable.app`, repo names,
`JOURNEY_PROXY_TOKEN`, Supabase project and the Android package stay. `Google.en-US-Journey-D` is a Google TTS
voice name, not our brand — leave it. Email footer done (#60, live v591); Android app is "TaskOS" from v1.0.11.
The Settings alarm-sound row is only rendered inside the Android app (needs `window.AndroidBridge`) — its absence
in a phone BROWSER is expected. The web "File" button (merged 2026-10-15) was NOT on the owner's in-app page on
2026-10-19, so the Lovable-published page lags `main`; the APK's Settings gear now offers "Audio file" itself.

## Phone alarm (android-bridge-template) — traps (2026-10-15)
- **Never `setSilent(true)` on the gate (full-screen) notification.** NotificationCompat implements it as a
  GROUP_ALERT_SUMMARY group child, and Android then SUPPRESSES the fullScreenIntent — the alarm degrades to a
  heads-up banner. The gate posts on channel `alarm_fullscreen` (HIGH importance, no sound); the ring is
  AlarmSoundService's. Guarded by `GateNotificationSourceTest`.
- **Which APK is on the phone is answerable from the alarm log** (`activity_log`, `android_alarm_trace`):
  `GATE_TONE start` ⇒ ≥1.0.6; `ALARM_SOUND played=` ⇒ ≥1.0.7. Full-screen auto-open shows as
  `ALARM_CONFIRM_LAUNCHED` within ~1s of `GATE→FULLSCREEN`; a gap of tens of seconds means it opened on a tap.
- Alarm sound order: custom file → system-picked → bundled wav → system default (`AlarmSoundChoice`).

## Scheduled-call emails + calendar sync — traps (2026-10-15)
- **`notification-delivery` was LIVE from an unmerged branch** (`claude/mobile-widget-web-bridge-debug-nsishi`, c529ff3 briefing + alarm changes). Before deploying any edge fn, compare the deployed bundle (MCP `get_edge_function`) to main — a deploy from main can silently roll back live behaviour.
- **A `_shared/` change redeploys EVERY function** (deploy-supabase-functions.yml). Keep single-consumer helpers inside the function's own dir.
- **A migration in the repo is not a migration in the DB.** `20260913140000_calendar_attendee_capture` sat unapplied for a month; every `calendar-delta-sync` upsert failed (PGRST204) and `external_calendar_events` stayed empty. Check `supabase_migrations.schema_migrations` against `supabase/migrations/` when a feature "never works".
- `schedule_next_call` is now idempotent per (user, call_id, scheduled_for) among pending rows.

## PR triage pass (2026-09-21) — 5 open PRs read-evidence-checked, 2 acted on
Full per-PR evidence in `.claude/pr-triage-2026-09-21.md`. Method: content-grepped against
`origin/main` (never `git log` ancestry alone — this repo's history has been rewritten) plus real
3-way `git merge-file` against each PR's actual historical base commit where `git merge-base` with
current main didn't resolve.
- **#16 MERGED** (`b7cf46d`) — test-custom-alarm-sound bugfix, 0 conflicts, target file untouched
  since PR's base.
- **#21 CLOSED-SUPERSEDED** — its core feature (`definition_of_done` wiring) already landed via
  merged PR #24 (`54f12c7`), confirmed by reading #24's own commit content. Two small unlanded
  pieces still worth a fresh edit: `tool-definitions.ts`'s `update_task` schema entry (cosmetic —
  the write path works without it), and the `cleanup-board` skill.
- **#13, #17, #26 → NEEDS-HUMAN-CALL, left open.** All three are real, un-landed, non-stale
  features with genuine merge conflicts in files that have kept evolving on main (app-load caching
  vs. `CommsConsoleContext.tsx`/`useUnifiedTasks.ts`; scheduler trait-model vs.
  `nightly-schedule-builder`/`execute-tool`; the 97-file/29.5k-line dryRun-harness branch whose
  title undersells its real scope). None is safe to auto-merge or auto-close — see the triage file.

## get_tasks now honors the advertised `query` param (fuzzy title search) — 2026-08-02
`getTasks` (`supabase/functions/execute-tool/index.ts`) previously IGNORED the `query`/`keyword` param
its own tool schema (`_shared/tool-definitions.ts`) advertised. On the large real board (234 tasks, 208
DONE) the legacy terminal `.order('start_time', {ascending:true, nullsFirst:false}).limit(50)` truncates
unscheduled/DONE tasks out of the top 50, so an agent couldn't resolve them BY NAME to then update them.
- **Fix (additive, executor-only):** when `args.query`/`args.keyword` is non-empty → tokenize, sanitize
  each token to alphanumerics only (`replace(/[^a-z0-9]/g,'')` — this is what makes the PostgREST `.or()`
  string injection-proof: no `,`/`(`/`)`/`.`/`*` can survive), drop stopwords + <2-char tokens, then
  `query.or(tokens.map(t=>\`title.ilike.*${t}*\`).join(','))`, SKIP the time_filter branch, order
  `created_at` desc, limit 50. Status/category filters still AND-compose. Zero significant tokens (e.g.
  "the task") → returns EMPTY (not a board dump). Absent/empty query → byte-identical legacy path.
- **Both consumers inherit it with zero extra work:** journey's own assistant AND Huddle (which fetches
  journey's tool catalog dynamically and proxies `get_tasks` through this same executor). No schema edit.
- **Proven (real rows, user `a3378f93-…`):** "Prepare investor pitch" (DONE, unscheduled) is ABSENT from
  the legacy top-50 but PRESENT via `query:"investor pitch"`; injection token collapses to a harmless
  single alnum ILIKE; query+status AND-composes. Deployed via `deploy-supabase-functions.yml` run
  30753410276 ("Deploy single function → success"). Chosen over a parallel Huddle-side fuzzy search
  (the "extend, don't duplicate" call).


## Scheduling architecture map + temporary-caveats design — 2026-08-26 (DESIGN, not implemented)

**journey owns scheduling.** Huddle owns agents + prioritizing. Both apps must run independently
OR integrated; when integrated there is exactly ONE driver (journey), and Huddle retains an
equivalent engine for journey-off. (Standing owner constraint, 2026-08-26.)

**The ONE core module:** `supabase/functions/_shared/scheduling-defaults.ts` → `resolveConfig(userConfig)`
returns `{ timeWindows, categoryMappings }`. Four consumers: `nightly-schedule-builder`,
`batch-calendar-scheduler`, `execute-tool` (`find_open_slots`, 2 call sites), `smart-calendar-scheduler`.
Frontend mirror `src/config/schedulingRules.ts`; store `public.user_scheduling_prefs` (JSONB `config`),
loaded by `schedulingService.ts::loadUserSchedulingConfig` (cached per user).

**Named time windows** (the correct term — NOT "fan windows", which is Huddle's separate confirm-ask
ping concept): `morning` 06–09 M–F | `business_hours` 09–17 M–F | `after_work` 17–22 M–F |
`evening` **19–22 all 7 days** | `flexible` 09–22 all 7 | `weekends` 10–20 Sat/Sun.

**Per-task resolution (nightly-schedule-builder):** `getKeywordWindowOverride(title, contextRules.keywords)`
BEATS `getPreferredWindows(category, categoryMappings)`, both bounded by `getActiveWindows(timeWindows, dow)`.

**ALREADY BUILT:** Settings → Scheduling ships an editable "Keyword Detection Rules" section
(`src/components/SchedulingSettings.tsx:575`) with add/edit/delete over
`contextRules.keywords[kw] = [timeWindow, status]`. `research → evening` is addable TODAY, no code.
Only the *temporary/expiring* part is missing.

**Two gaps found (both open, neither fixed):**
1. Keyword rules bind on the NIGHTLY path only. Full `contextRules` sweep across `supabase/functions/`
   + `src/`: consumers are `nightly-schedule-builder`, `schedulingService.extractSchedulingContext`,
   `dailyReviewPipeline` QC_VIOLATIONS, and the settings editor. `execute-tool` /
   `batch-calendar-scheduler` / `smart-calendar-scheduler` call only `resolveConfig`, which does NOT
   return `contextRules` — so keyword rules do not apply on ad-hoc/agent scheduling paths.
2. Frontend↔backend drift: `after_work.days` = `[1,2,3,4,5]` in `_shared/scheduling-defaults.ts` but
   `[1,2,3,4,5,6]` (incl. Saturday) in `src/config/schedulingRules.ts`, despite "must stay in sync".

**Proposed model** (full note: `.claude/design-scheduling-caveats.md`): a `caveats` JSONB array on the
existing `user_scheduling_prefs` row — a READ-TIME overlay never written into the config, so clearing a
caveat restores prior behaviour with zero migration. `resolveConfig(userConfig, now)` filters expired
ones (no cron) and returns active caveats; applied where the keyword override already applies.
Precedence **caveat > keyword > category default**. Placing it in the shared module is also what closes
gap 1. Huddle-integrated reads/writes via `invokeJourneyTool` (no second copy); Huddle-standalone
overlays the same caveat shape on its own `resolveConfirmFanWindows`/`resolveJobCadence`.

**Open fork for the owner:** does a caveat RE-PLACE already-scheduled tasks (nightly rebuild moves
research off 10am) or apply only to newly-scheduled ones? Not answerable from code — needs the owner.

## Hardening — 2026-08-26: answered a scheduling question from the wrong app
Asked to design temporary scheduling caveats, the session traced ONLY `huddle-extension-app` and closed
by asking the owner whether "evening" meant 18–22 or 20–22 — a fact sitting in journey's
`_shared/scheduling-defaults.ts` (`evening` = 19–22, all 7 days). It also failed to lead with
ALREADY BUILT. Root cause: the sweep was scoped to the repo the request was PHRASED in ("workflows for
the huddle app") rather than the SUBSYSTEM it was ABOUT (scheduling); then an unresearched fact was
raised as if it were a fork in intent.
**Guards:** (1) in a multi-app session, grep EVERY attached repo for the domain noun before designing,
and state which app OWNS the subsystem as a finding; (2) never turn a discoverable fact into a question
to the owner — discovering it IS the work; (3) ALREADY BUILT is a verdict and goes first, so grep the
settings UI + config schema before proposing a mechanism. Full row: `.claude/accuracy-log.md`.

## Purpose
journey is the primary life-assistant app (voice + chat, Iris the voice agent). It owns the OUTBOUND
half of the journey→Huddle task-sync mirror (see `CLAUDE.md`), and its `RealtimeVoiceAssistant.ts` is
the org's reference implementation for a live, barge-in voice agent.

## Voice architecture — OpenAI Realtime + ElevenLabs voices DO compose (reference impl lives HERE)
`src/utils/RealtimeVoiceAssistant.ts` is the canonical example, referenced across the org (Huddle's 1:1
`useVoiceCallRealtime.ts` is a lighter variant). The key fact, often re-litigated: you are NOT forced to
choose between OpenAI Realtime and your own ElevenLabs voices. Only OpenAI's *native end-to-end
speech-to-speech* is OpenAI-voice-only. Iris runs both together:

- **Realtime in text mode** — `modalities:['text']`; OpenAI generates the reply as **text**, not native
  speech-to-speech audio.
- **OpenAI's own audio track is muted** — `RealtimeVoiceAssistant.ts:~598` comments "OpenAI still sends
  audio via RTC track even with modalities:['text']" and disables that track in ElevenLabs mode.
- **Native turn-taking + barge stay OpenAI's** — on `input_audio_buffer.speech_started` it sends
  `response.cancel` (`:~897`) + `pauseAgendaForTangent`. Real interruption, not a freeze/re-speak hack.
- **ElevenLabs voices the text** — on `response.text.done` → `playElevenLabsAudio(text)` → the
  `elevenlabs-tts` edge function with that agent's `elevenlabsVoiceId` → MP3 → a **unified audio queue**
  that plays both OpenAI PCM and ElevenLabs MP3 sequentially.
- The `ttsProvider: 'openai' | 'elevenlabs'` field selects the path; server sends `tts_config` with the
  provider + `elevenlabs_voice_id`.

**The "one voice per session / voice can't change mid-session" limit is MOOT** in this pattern — the
voice comes from ElevenLabs per `playElevenLabsAudio` call, not the Realtime session — so distinct
per-agent voices are free. `gpt-realtime-2` (May 2026) did not change the native-S2S-is-OpenAI-voice-only
constraint. (OpenAI's own docs 403 the CCR WebFetch tool; confirm Realtime specifics by reading this
file / the SDK source, not web search alone.)

**Two roles Realtime can play — pick deliberately:**
- **AS BRAIN** (what Iris does here): the Realtime model generates the reply from its own
  instructions/thread. Lowest latency, but it REPLACES any app-side routing/snapshot/owner-awareness.
- **AS EAR ONLY** (Huddle `useVoiceCallRealtime`): `create_response:false` — Realtime does VAD/STT/barge
  only and never generates a reply; every utterance routes through the app's OWN pipeline (semantic
  router + agent snapshot + tools), ElevenLabs voices it. Keeps all app-side intelligence. Choose this
  when routing/snapshots/ownership must be preserved (Huddle's multi-agent ceremony needs this).

## Related
- Huddle side of the task-sync mirror + agent brains: `deventerpriseds-org/huddle-extension-app`.
- Supabase project ref, edge-function deploy, and the outbound task-sync trigger facts: see `CLAUDE.md`.


## Scheduling config — traps worth more than the code (2026-08-26)

- **(2026-10-19) Keywords: stored list is authoritative in BOTH places now.** The nightly builder reads
  `config.contextRules.keywords` as stored; the app used to spread the 50 defaults UNDER it, so deleting a
  default keyword could never stick. `resolveKeywords` (src/utils) fixed the app side. The owner's config was
  restored 2026-10-19 after the 2026-09-13 wipe (ACT:scheduling-config-restore in actions.md).

**`resolveConfig(userConfig)` takes `userConfig.timeWindows` WHOLESALE**, not key-by-key, so a shipped
default is only ever a fallback for users who have never saved. Changing a default in
`src/config/schedulingRules.ts` or `_shared/scheduling-defaults.ts` does NOTHING for an existing user.
Verify any default change against `public.user_scheduling_prefs`, never against the source file.

**The owner's live row** (`a3378f93-…`) is `after_work {17→19, Mon–Fri}`, `evening {19→22, all days}`.
The `end: 19` is theirs, not the known 17–19/17–22 drift — do not "correct" it to 22.

**Two copies of the same defaults must stay in sync and already drifted once:**
`src/config/schedulingRules.ts` (frontend) and `supabase/functions/_shared/scheduling-defaults.ts`
(backend authority, used by all four schedulers). Saturday in `after_work` was the drift; fixed
2026-08-26 on the owner's call. There is still no test enforcing the contract.

## Hardening — 2026-08-26

**Answered a scheduling question from the wrong app.** Asked to design temporary scheduling caveats, I
swept only `huddle-extension-app` and then asked the owner what "evening" meant — when `evening` is a
NAMED TIME WINDOW (19–22, all days) defined in journey's `_shared/scheduling-defaults.ts`. The owner:
*"you havent investigated enough. you woud know the answer... if you had."*
Root cause: I scoped the sweep to the repo the request was PHRASED in rather than the subsystem it was
ABOUT, then converted an unresearched fact into a question to the owner — offloading investigation while
appearing to make progress. Guard: in a multi-app session, grep EVERY attached repo for the domain noun
and name which app OWNS the subsystem before designing anything; and never put a code-discoverable fact
to the owner as a fork in intent. Full row in `.claude/accuracy-log.md`.

**Standing architectural constraint (owner, 2026-08-26):** journey and Huddle must each run
independently OR integrated. Integrated: Huddle owns agents + prioritizing, journey owns scheduling.
Each must retain the ability to do the other's job standalone. So scheduling features land in journey;
Huddle reaches them through the proxy rather than keeping a second engine.


## DECISION (owner, 2026-08-27) — the caveat placement jitter is ACCEPTED, not a bug

**Read this before "fixing" a task that didn't get scheduled while a caveat was active.**

### What was found
A temporary scheduling caveat ("push research to the evening for now") moves matching work into a
preferred window. That work then CONSUMES capacity something else was using. Greedy first-fit
placement is order-sensitive, so changing preference order changes what packs.

**Measured over 4,000 simulated days** by running the real `applyCaveats()` from
`_shared/scheduling-defaults.ts`:

| outcome | days | share |
|---|---|---|
| identical placement | 3,887 | 97.2% |
| **one FEWER** task placed | 56 | 1.4% |
| **one MORE** task placed | 57 | 1.4% |

Worst case is **one task either way**. Losses and gains are near-exactly balanced (56 vs 57) — this
is arithmetic, not a bias in the caveat.

### The part that matters
**The cost never lands on the work the caveat is about.** Worked example, seed 269 (verbatim
algorithm output): both research tasks placed fine — one in the evening, one relaxed to the morning,
exactly per the owner's rule. The task that fell out was `Draft 3`, which is not research at all. It
had been using the evening slot the research task moved into.

So the per-task rule the owner stated — *"anything that would not fit the slot falls back to the
regular placement rules as if the caveat never existed"* — **holds exactly**, and is asserted and
mutation-proven in `src/utils/schedulingCaveats.test.ts`. The ±1 is about BYSTANDERS.

**This is not specific to caveats.** The existing `contextRules.keywords` overrides have had the
identical property all along.

### The agreement
The owner reviewed the measurement and both worked examples
(https://claude.ai/code/artifact/2656015e-c032-4d5f-bbb4-1f57b809b307) and **ACCEPTED the jitter**,
declining the day-level fallback.

**The rejected alternative, and why:** place the day twice and keep the no-caveat result whenever the
caveat version seats fewer tasks. It removes the ±1 entirely, but costs a second placement pass per
day, forfeits the 57 days where the caveat currently HELPS, and on those days the caveat silently
does nothing with no visible reason. That trade was considered and declined — do not re-open it as
though it were an oversight.

### How this will resurface, and what to do
Expect roughly **one day a month** where something unrelated is not scheduled. The complaint will
sound like a bug. It is not.

`nightly-schedule-builder` now says so at the moment it happens: a rejection while caveats are in
force is recorded as `reason: 'no_window_capacity_caveats_active'` with `caveatsActive` and
`caveatMatchedThisTask`, and the run log spells out the tradeoff and the remedy. **Check the run log
before treating it as a defect.** Clearing the caveat in Settings restores the previous placement
exactly — that is the whole point of the overlay design.

Only re-open this if the owner says the ±1 is costing more than it is worth. Then build the
day-level fallback; the analysis above is the starting point, not something to redo.


## Active work — 2026-09-13: three-digest delivery (journey side)

**Owner's architecture ruling, applied throughout:** both apps must run standalone; **when integrated,
journey is the source AND the switch** (the owner's case). journey owns the send and the content
builder; Huddle keeps the whole capability for a journey-less user.

ACs: `.claude/AC-digest-delivery.md` — 45 ACs from an independent `ac-writer` subagent, BEFORE code.
Branch `claude/huddle-workflows-setup-cucecs`. **Nothing merged, nothing deployed, nothing
live-confirmed.**

| Lane | What landed | Mutations | Record |
|---|---|---|---|
| Channels (F2/F3, AC-CH-*) | `_shared/notification-channels.ts`; delivery truth; multi-select behind the UI | 4/4 FIRED | `.claude/IMPL-channels.md` |
| Content builder (A/B/D/E) | `_shared/digest-content.ts` (654 ln); true-local 8am; deep link | 4/4 FIRED | `.claude/IMPL-digest-builder.md` |
| Meetings (F, AC-MTG-*) | `_shared/meetings.ts`; attendee capture both providers; 7-day buckets | 3/3 FIRED | `.claude/IMPL-meetings.md` |
| Vocabulary merge | `canonicalChannel` delegates to `toCanonicalChannel` | 1/1 FIRED | this file |

83/83 tests.

### Facts worth not re-deriving
- **UPPERCASE is the canonical channel vocabulary, by evidence** — `user_preferences.channels`
  STORES uppercase, so lowercasing needs a data migration. Normalisation happens at the SENDER's
  entry, which repairs every caller at once.
- **Partial delivery invariant:** clean success ⟺ `delivered_at IS NOT NULL AND failure_reason IS
  NULL`. A partial keeps `delivered_at` but ALWAYS carries `failure_reason: 'partial: …'`.
- **`APP_BASE_URL` has no default ON PURPOSE.** Digests fail closed without it; a silent
  `app.example.com` in a real email is worse than no email.
- **The two `buildDayContext` copies were NOT merged, deliberately.** They have diverged (Deno-safe
  vs Vite-aliased imports; `score: number|null` vs `number`; +5 client-only fields). Merging is a
  refactor of the client scoring pipeline, not a delete. `interface DayContext` still appears in
  exactly 2 files — no third copy.
- **A calendar-event channel maps to NO render target.** You deliver to `OUTLOOK_EVENT`; you never
  render one. Asking `canonicalChannel` for it returns null by design.

## Hardening — 2026-09-13

**Two lanes independently built the same alias table, and only the MERGE could see the bug.**
`canonicalChannel` (render, lowercase) and `toCanonicalChannel` (transport, UPPERCASE) were both
correct about their own concern. The defect was the second LIST. Delegating one to the other
instantly broke `canonicalChannel('app')` — the renderer knew `app`, `in_app`, `message`, `sms` and
the transport did not. **That gap was invisible while both existed and would have stayed invisible.**
Reconcile parallel lookups by DELEGATION, never by picking a winner: the delegation is what surfaces
the entries only one side had.

**A vocabulary mismatch is never one site.** The reported case bug was in `notification-delivery`;
`twilio-voice-handler:1757` had the identical defect, silently dropping the email branch from the
missed-call fallback. Sweep every producer AND consumer of a vocabulary before calling it fixed.

**`UNDETERMINED` from `mutate.sh` is not a soft pass — nothing was proven.** Hit twice in one
session: once `NOT-APPLIED` (dirty file, a correct refusal), once `UNDETERMINED` because the
must-fail marker was a count (`fail 1`) while `mutate.sh:114` matches `not ok .*<name>`. The fix was
to READ the matcher, not to guess a second literal.

## Session continuation — 2026-09-13 (delivery wired, digests still PARTIAL)

Branch `claude/huddle-workflows-setup-cucecs`, pushed. **Nothing merged to `main`, nothing deployed,
nothing live-confirmed.** The one live change is a DATA edit, below.

| Lane | What landed | Mutations | State |
|---|---|---|---|
| Multi-select control | `VoiceAssistantSettings.tsx` checkbox popover → `commsModes` | n/a (UI) | done |
| Scheduled-call body | `notification-delivery` calls `renderScheduledCall` | 1/1 FIRED | done |
| Source switch | `_shared/digest-source.ts` — the owner's integrated/standalone ruling | 1/1 FIRED | done |
| Stand-up pull | `_shared/digest-source-standup.ts` + Huddle `deliver:false` | 3/3 FIRED (2 Huddle-side) | done |
| Delivery planner | `_shared/digest-delivery.ts` — channels, quiet hours, local 8am | pending | done |
| `send-digests` fn | orchestrator; **stand-up only so far** | pending | **PARTIAL** |
| Daily-brief source | `_shared/digest-source-daily.ts` | — | in flight (subagent) |
| Meetings source | `_shared/digest-source-meetings.ts` | — | in flight (subagent) |

### Facts worth not re-deriving
- **THE REASON NO DIGEST EVER ARRIVED, root-caused from source.** `notification-scheduler`'s
  `generateDailyDigest` reads the user's channel preference into `userChannels` at `index.ts:523`
  and **never uses it** — it invokes `send-push-notification` unconditionally. So "I changed it to
  email" could not have worked on any run, for anyone. The variable is read and discarded in the
  same function, which is why the symptom read as a delivery failure rather than a missing branch.
  `send-digests` is the replacement path; notification-scheduler's count-only push is left alone.
- **The Morning Kickstart row was at `15:21`, not 6am or 8am** (`user_scheduling_prefs`, user
  `a3378f93-…`, `scheduled_calls[7]`, commsMode `email`). Set back to `08:00` on 2026-09-13. The
  `06:00` in `VoiceAssistantSettings.tsx:118` is the code DEFAULT for the window-transition call and
  was never the user's live value — do not "fix" the default when the live row is the thing that drifted.
- **Huddle's stand-up now has a content mode.** `runScheduledStandup(caller, {deliver:false})`
  assembles and RETURNS `result.digest` without posting in Terry's DM and without advancing
  `setLastStandupAt`. That watermark is the trap: a content pull that advanced it would make the
  real stand-up an hour later report "nothing to report" about work it never told anyone.
- **Huddle priorities arrive ALREADY ranked** by `rankTasks`. Position IS the rank; journey records
  `rank: i+1` and never re-sorts. A second ordering brain could disagree with what the user sees.
- **`phone` is deliberately NOT a digest channel.** A digest is a document — a schedule, a ranked
  list, a drag-to-rank link. Read down a phone line it reproduces the scheduled call that already
  exists. Phone stays the CALL channel; `selectDigestChannels` drops it.

## Hardening — 2026-09-13 (continuation)

**Never run `mutate.sh` while background subagents are writing the same tree.** A mutation returned
`PRE-DIRTY` — the suite already failing before the mutation — because a lane was mid-write on a test
file the `src/utils/*.test.ts` glob picks up. `mutate.sh` refused correctly and proved nothing; the
suite was green seconds later at 112/112. Batch mutations AFTER the fan-out lands, or the harness
reports damage it did not cause.

**A partial implementation must SAY it is partial, in the file.** `send-digests` delivers the
stand-up only until the two source lanes land, and the comment at the empty slot says exactly that.
A file that looks finished is how a session strands itself on a dead path (the provenance rule).

## Verification closed — 2026-09-13 (loops 1 + 2)

175/175 tests. 31/32 mutations FIRED cumulatively. Artifacts:
`.claude/VERIFY-digest-delivery-loop{1,2}.md`. Branch pushed, PR #27. **Not merged, not deployed,
no digest observed reaching an inbox.**

### Facts worth not re-deriving
- **`app_message` is NOT a verbatim-delivery channel, and finding 5 of loop 2 was wrong about it.**
  Email/Slack concatenated `callConfig.context` (the phone script) straight into `body` — that was
  the real leak and it is fixed. `app_message` passes the same string to `buildCallContext` →
  `contextualInstructions` → `userInput` for `hybrid-assistant-api`, with *"Generate your opening
  message for this check-in based on the context above"* (`send-chat-message/index.ts:517`). The user
  gets the MODEL'S message. It is an LLM-generation path by design, the same role the script plays on
  a phone call. **Do not "fix" it into a rendered body — that would break the in-app assistant.**
- **`tsc` typechecks NO edge function.** `tsconfig.app.json` includes `src` only. A green `tsc`
  reads as coverage it does not have, and that is exactly how a raw NUL byte survived in
  `send-digests/index.ts` through an entirely green suite. `_shared/*` is now partly covered because
  the node test glob imports it (typecheck-by-execution); `supabase/functions/*/index.ts` is checked
  by nothing.
- **An edge function's `index.ts` is unreachable by tests** — its only entry is `serve()` and nothing
  imports it. Any logic that must be guarded has to live in `_shared/`. `digest-run.ts` exists for
  exactly this reason; the loop was there, undefended, when loop 1 found the silent drop in it.

## Hardening — 2026-09-13 (post-verification)

**A `continue` that emits no outcome row is invisible to a reading and to a single-branch test.**
The silent stand-up drop looked fine in isolation; it showed only as "three digests planned, two rows
emitted". The guard is now an explicit invariant (`digestRunIsComplete`) asserted over EVERY
combination of integrated/standalone x ok/null/throw x which loader — brute-forced on purpose,
because the defect was one uncovered branch among many that each looked correct alone.

**I certified a fix I had not made.** A commit message stated the misleading prose in
`digest-source.ts` "was wrong and is corrected"; the diff shows that commit touched only two lines
of the EVIDENCE header. A verifier caught it by reading the diff rather than the message. **A commit
message is a claim about a diff — check it against the diff before writing it.**

**Do not take a verifier's severity at face value.** Loop 2's finding 5 named a real code path and
drew the wrong conclusion from it. Reading the two paths side by side settled it in one look; acting
on the report would have broken the in-app assistant. The rule cuts both ways: a verifier catching me
in a false claim, and me catching a verifier in a misread, came from the same habit of reading the
primary source.

---

## Task creation silently failing — ROOT-CAUSED AND SHIPPED (2026-10-08)

**The two enums are different and only partly overlap. This is the fact to keep:**

| enum | values |
|---|---|
| `task_status` | `BACKLOG, TODO, DOING, DONE, BLOCKED, CAREER, PROF_EDUCATION, VENTURES, PLANNING, READY, UP_NEXT, LIFE, IN_REVIEW` |
| `task_category` | `LIFE, CAREER, VENTURES, EDUCATION, PROF_EDUCATION, PERSONAL` |

**`EDUCATION` and `PERSONAL` are categories but NOT statuses.** Four writers copied the chosen
category into `status`, so anything categorised `EDUCATION` or `PERSONAL` was rejected by the enum
and the create failed with no visible cause. The other four values saved into a lane the task did
not belong in. Fixed in #28/#29/#30; each writer now sets `UP_NEXT` when dated, `BACKLOG` when not
— journey's own existing server-side rule at `execute-tool/index.ts:1482`, which was never at fault.

**THE BOARD HAS TWO SURFACES AND THEY RESOLVE LANES DIFFERENTLY. This is the non-obvious part and
it cost a wrong diagnosis:**
- `TasksPage` → `TabbedKanbanBoard` → `KanbanBoard useStandardColumns={true}` → the hardcoded
  `STANDARD_COLUMNS` (Backlog/Blocked/Ready/Up Next/Doing/Done). `TabbedKanbanBoard:22-37` also
  rewrites a category-shaped status to `{category, status:'BACKLOG'}` **in memory**, never in the DB.
- `Dashboard` → `KanbanBoard` with the prop **omitted** (it defaults to `false`) → lanes come from
  the live **`public.columns` table**. Measured 2026-10-08: `LIFE`/`CAREER`/`PROF_EDUCATION`/
  `VENTURES` each have 123 lane rows labelled Life / Career / Prof. Education / Ventures. **On that
  surface a category-shaped status IS a real, rendered lane** — the older board model, seeded by
  migration `20250925163916`. So those rows were never invisible; I claimed they were and was wrong.
- No task can fall through either way: `KanbanBoard.tsx:571` `mapTaskStatusForColumns` falls back to
  the task's own status if a lane exists, then `PROF_EDUCATION` for an `EDUCATION` category, then
  `BACKLOG`, then the first lane.

**Data cleanup applied:** 11 rows had `status = VENTURES` (all with `category = VENTURES`). 10 →
`BACKLOG`, `8e1b45a4` (the only dated one) → `UP_NEXT`, all keeping their category. Verified 0 rows
now carry a category-shaped status; the 68 open `category = VENTURES` tasks sit in
`BACKLOG/DONE/IN_REVIEW/TODO/UP_NEXT`.

**`supabase/functions/**` IS NOT TYPE-CHECKED BY THE APP's tsc.** Reporting "tsc exits 0" for an edge
function is meaningless — the file is not in that program. The right parser is Deno's, locally and
with no network: `deno fmt --check <file>`, and a `SyntaxError` in its output is a real parse
failure. `deno check` would resolve the module graph for 51 functions over the network and fail for
unrelated reasons. A syntax error merged this way on #28 and only surfaced in the post-merge deploy.

**A delimiter is never punctuation inside its own string.** Backticks around `category`/`status`
inside the backtick-delimited prompt closed the template literal. Same trap as the smart-quote rule,
one delimiter over. This file's prose style (plain CAPS for emphasis) is the safe form.

**NEW GUARD: `.github/workflows/parse-edge-functions.yml`** — this repo's FIRST `pull_request` check.
Before it, all nine workflows were `workflow_dispatch` or `push`-to-`main`, so PRs ran **zero**
checks. It fails only on a `SyntaxError` (these files are not deno-fmt formatted, so a bare
`fmt --check` would be red from run one and get ignored) and fails if the glob matches nothing.
Mutation-proved FIRED.

**Two pre-existing red workflows, NOT ours:** `test-priorities-widget-query.yml` and
`read-widget-debug-log.yml` have failed on every `push` to `main` back to 2026-09-21, including
`0459770` before any of this work. Do not read them as a regression.

## The scheduler was the OTHER category→status writer — fixed 2026-10-08 (#31)

**There were TWO sources, and the parser was the smaller one.** PRs #28/#29/#30 fixed the parser and
three client writers. This is the one that actually produced the 11 rows:

```
smart-calendar-scheduler:531  PRIORITY 3 (no AI suggestion, no timeWindow: in context)
                                suggestedStatus = mapping.defaultStatus   <- a CATEGORY
      v over HTTP
taskScheduling.ts:133         status: scheduleResult.suggestedStatus || task.status || 'BACKLOG'
      v
supabase.from('tasks').update({ status })
```

PRIORITY 3 fires for any task whose title matches **none** of the keyword table
(`standup`/`lunch`/`gym`/`doctor`/…) — i.e. most real work. Line ~509 already said
`// Don't suggest status changes - preserve existing status`; line 540 overrode it. Removed.

**THERE ARE FOUR COPIES OF THE CATEGORY→STATUS MAP. They disagree with each other, and none of them
should be read for status:** `_shared/scheduling-defaults.ts:39-44`,
`src/config/schedulingRules.ts:121-147`, `smart-calendar-scheduler:261-265` (this one maps
`EDUCATION→'PROF_EDUCATION'`, a third variant), and the user's own `user_scheduling_config` row.
`defaultStatus` is also still a **user-editable control** at `SchedulingSettings.tsx:506` — now
**dead UI**, since nothing reads it for status any more.

**`src/utils/workflowStatus.ts` IS THE SINGLE SOURCE OF TRUTH NOW.** Use it rather than writing a
status literal:
- `WORKFLOW_STATUSES` — the nine real lanes. The four category-shaped `task_status` members are
  deliberately ABSENT and **that absence is the guard** — do not "complete" it from the enum.
- `asWorkflowStatus(v)` — null unless `v` names a real lane.
- `defaultStatusForNewTask({dated})` — `UP_NEXT` / `BACKLOG`, journey's own server rule
  (`execute-tool:1482`) stated once.

**A TYPE CHECK CANNOT CATCH THIS.** `task_status` contains `LIFE`/`CAREER`/`PROF_EDUCATION`/
`VENTURES`, so `Task['status']` admits a category and `tsc` passes either way. Only a runtime list
distinguishes them. Mutation-proved FIRED; `npm test` 179/179.

## `PERSONAL` is a vestigial category and a TRAP — `LIFE` is the real one

Reachable **only** by agents (`_shared/tool-definitions.ts:48` and `:270`). Absent from everything
a person touches: the parser's schema (`LIFE|CAREER|VENTURES|PROF_EDUCATION|EDUCATION`),
`TaskFilters.categoryOptions` (5 options), and `EnhancedTaskGridView:1169`'s category editor. So an
agent setting `PERSONAL` creates a row that is **invisible to the category filter and uneditable
from the grid**. Everywhere the code does know about it, it means Life: `classify-task-topic:109`
buckets `LIFE || PERSONAL` together, `Priorities.tsx:50` gives it `--category-life`,
`scheduling-defaults.ts:44` set its own `defaultStatus: 'LIFE'`, and huddle's `workability.ts:50`
groups `LIFE, PERSONAL, HEALTH` (and `HEALTH` isn't even in the enum).

**`EDUCATION` vs `PROF_EDUCATION` is a DIFFERENT case — leave it.** That split is deliberate and
documented in the parser prompt: formal degree programme with fixed deadlines vs self-paced online
course.

## SIX writers wrote a category into `tasks.status`, not four — and the VOICE one was the big one

Final count after the full sweep, 2026-10-08. **The order matters: the two found LAST were the ones
that actually produced the bad rows.**

| # | Writer | Kind | Fixed in |
|---|---|---|---|
| 1 | `ai-task-parser` prompt — TWO separate blocks | edge fn | #28 |
| 2 | `SmartTaskInput.tsx` `mapCategoryToStatus()` | client | #28 |
| 3-4 | `TaskCreationModal.tsx` — a byte-identical copy (`:620`) + a hardcoded literal (`:943`) | client | #28 |
| 5 | `smart-calendar-scheduler` PRIORITY 3 → `taskScheduling.ts:133` → `.update({status})` | edge fn + client | #31 |
| 6 | **`RealtimeVoiceAssistant.ts:1676` → `.insert([taskData])`** — every task created BY VOICE | client | #33 |

**#6 IS THE ONE THAT HID BEST, AND THE REASON IS WORTH REMEMBERING.** It read
`normalizedCategory === 'EDUCATION' ? 'PROF_EDUCATION' : normalizedCategory`. `EDUCATION` is a
`task_category` but NOT a `task_status` member, so without that ternary Postgres would have
rejected the insert loudly and it would have been found years ago. **The workaround silenced the
error without fixing the mapping** — it converted a loud failure into a quiet wrong value, and a
quiet wrong value survives indefinitely. Whenever you find a special case that exists only to dodge
a constraint, suspect the mapping it is protecting.

**HOW TO SWEEP FOR THIS CLASS, because two attempts failed first.** Grepping the helper NAME
(`mapCategoryToStatus`) and the LITERAL (`status: 'PROF_EDUCATION'`) found #1-#4 and could never
find #5 or #6, which assign a VARIABLE holding a category. The sweep that works is the
**ASSIGNMENT TARGET**:

    grep -rnE "status: *['\"]|status *= *['\"]|status: *[a-zA-Z_.]*(ategory|Status)" src supabase/functions

Then separate real writers from board-LANE definitions (a column's `status` legitimately IS the lane
name, including the category-named lanes in `KanbanBoard` `STANDARD_COLUMNS` and the demo columns).

**`src/utils/workflowStatus.ts` is the one place to get a status from.** `WORKFLOW_STATUSES` (nine
lanes, the four category-shaped enum members deliberately absent), `asWorkflowStatus()`,
`defaultStatusForNewTask({dated})`.

## journey's CLIENT does NOT deploy from GitHub Actions — it is a LOVABLE app

**Nothing in `.github/workflows/` builds `src/`.** Verified 2026-10-08 by checking every workflow's
paths. `deploy-cloudflare.yml` watches `cloudflare/**` only (a Worker, not the React app).

The live app is **https://journey-voice.lovable.app** (`README.md:7`, `public/bridge.config.json:4`),
there is a `.lovable` directory and `lovable-tagger` in `package.json` — so the client is built and
deployed by **Lovable's own pipeline** on push to `main`, outside GitHub and NOT observable from a
CCR session.

**CONSEQUENCE FOR ANY "is it live?" ANSWER — these two halves have different evidence:**

| Change | Can I verify it live? |
|---|---|
| `supabase/functions/**` | **YES.** `deploy-supabase-functions.yml` run conclusion, and `mcp__Supabase__get_edge_function` reads the DEPLOYED source back (that is how `ai-task-parser` v560 was confirmed, and how a failed deploy was caught) |
| `src/**` | **NO.** Merged to `main` is all that can be shown. Lovable's deploy is not in Actions, and the SWA/bundle is not reachable from the session. The owner hard-refreshing is the only confirmation |

Never report a `src/` change as "live" from a green Actions run — there is no Actions run for it.

## "LIFE" vs "PERSONAL" — the key stays LIFE, the LABEL says Personal (#35, 2026-10-12)

Owner: *"I don't think one of either personal or life should have exist"*, then *"swap life and
persona terms"*. Correct — and the code's own prose already agreed: `ai-task-parser:206` reads
`LIFE (Personal/non-work activities)` and `:241` `LIFE: Personal activities, health, family,
hobbies, self-care`. **Only the key said LIFE.**

**MEASURED BEFORE DECIDING — the asymmetry is the whole argument:**

| | `LIFE` | `PERSONAL` |
|---|---|---|
| `tasks.category` rows | **153** (largest category) | **0** |
| `columns.status` lanes | **123** | 0 |
| journey code | 153 lines / 51 files | ~13 |
| Huddle | treated as **CANONICAL** | folded INTO it, `widgets.server.ts:503-504`, labelled `"Life & Personal"` |

**TWO THINGS MAKE A TRUE RENAME HARD, not merely long, and both are easy to miss:**
1. **Postgres has no `ALTER TYPE … DROP VALUE`.** Retiring an enum member means recreating BOTH
   `task_category` and `task_status` and rewriting every dependent column. You can add a value
   forever; you can never remove one cheaply.
2. **Huddle's alias map points the OTHER WAY** — `PERSONAL → LIFE`. A rename has to invert it in
   the other app, in the same change, or the two disagree about which term is canonical.

**So the swap was done at the LABEL layer**, which is where the word is actually read. Nine sites:
`TaskDetailModal:543`, `EditableTaskSuggestion:170`, `TaskCreationModal:1343` and `:1692`,
`TaskFilters:45` and `:66`, `Priorities:58`, `TabbedKanbanBoard:171`, `MainLayout:106`.
`PROF_EDUCATION` is the precedent — an internal key nobody ever sees.

**NOT changed, and this is deliberate, not an oversight:**
- `TabbedKanbanBoard:171`'s `value: 'life'` and `MainLayout:106`'s `path=…&tab=life` — a URL
  contract; renaming breaks saved links.
- The FOUR status/lane label sites — `KanbanBoard:55` (`statusLabels`, used once, in the drag
  toast "Task moved to Life"), `AddColumnModal:30`, `KanbanBoard:826` and `:873` (demo/default
  column seeds). These name the legacy **category-as-LANE**, which is what #28/#31/#33 stopped
  writing to task rows. Renaming them to Personal would ENTRENCH that model instead of letting it
  die.

**CONSEQUENCE TO EXPECT: one lane still reads "Life".** Board lane headers render the DB's
`columns.name`, not a code map, and there are 123 rows with `name = 'Life'`.

**MEASURED 2026-10-12 — every category-shaped lane is now EMPTY**, which is what makes retiring
them cheap whenever that is decided:

| lane | lane rows | tasks sitting in it |
|---|---|---|
| `LIFE` / `CAREER` / `VENTURES` / `PROF_EDUCATION` / `PLANNING` | 123 each | **0** each |

615 empty column rows across the boards. No task would move if they were deleted.

## The category LANES: original intent, and why deleting them does NOT work yet (2026-10-13)

Owner demanded proof before a destructive delete: *"I need proof that it won't hurt something
upstream or downstream and that we know the original intent and cause with certainty."* The proof
**refuted the plan.** Recorded in full because the refutation is the valuable part.

### ORIGINAL INTENT — certain, from the migrations' own comments

| when | migration | what |
|---|---|---|
| 2025-09-24 | `20250924210213` | `task_status` = BACKLOG, TODO, DOING, DONE — **workflow only**. `task_category` = LIFE, CAREER, VENTURES, EDUCATION |
| 2025-09-25 16:36 | `20250925163653` | `ALTER TYPE task_status ADD VALUE` ×9 — **deliberately widened** to hold CAREER, PROF_EDUCATION, VENTURES, PLANNING |
| 2025-09-25 16:39 | `20250925163916` | *"use new 9-column structure"* — DELETE + re-seed lanes **Career / Prof. Education / Ventures** alongside the workflow ones |
| 2025-09-25 19:55 | `20250925195540` | `ADD VALUE 'LIFE'` |
| 2025-09-25 19:56 | `20250925195628` | INSERT the **Life** lane at position 1 |
| 2025-10-20 | `20251020185713` | `UPDATE tasks SET status = <category>`, commented *"their correct **category-based status**"* |
| 2025-10-30 | `20251030160017` | the same mapping again, for scheduled tasks |

**So category-as-status was a DELIBERATE DESIGN, not a bug.** The board's lanes were meant to BE
the categories, and the status enum was widened on purpose to allow it. In October 2025 that was
considered *correct* — the migration says so in its own comment.

**THE CAUSE of the 2026 bug is the ABANDONMENT, not the design.** The model was dropped without
removing its writers: `TabbedKanbanBoard` gained an in-memory repair, `STANDARD_COLUMNS` dropped the
category lanes, `execute-tool:1482` started writing workflow statuses — but five writers kept
writing category-into-status until #28/#31/#33. A half-retired design is what caused this.

### DOWNSTREAM — proven safe

- **`task_columns.column_id REFERENCES columns(id) ON DELETE CASCADE` exists** — and
  `task_columns` holds **0 rows**. The cascade is real and has nothing to delete. (Found only by
  introspecting `pg_constraint`; it is invisible from the app code.)
- **`tasks` has NO foreign key to `columns`.** No task can be deleted by removing a lane.
- `mapTaskStatusForColumns` (`KanbanBoard:571`) falls back own-status → `PROF_EDUCATION` for an
  EDUCATION category → `BACKLOG` → first lane. No task can become unrenderable.
- `statusToCategory` (`:243`) returns `null` for non-lane statuses and the write is spread-guarded
  (`...(mappedCategory ? {category} : {})`), so with the lanes gone that branch never fires.
- 0 tasks in all five lanes; no view reads `columns`; the only trigger on it is `updated_at`.

### UPSTREAM — **NOT safe. This is why the delete fails.**

- The DB trigger `on_profile_created → create_default_board_for_user()` seeds only **four**
  workflow lanes (Backlog, To Do, In Progress, Done). Harmless.
- **BUT `KanbanBoard.tsx:806 createDefaultBoardAndColumns` does a real
  `supabase.from('columns').insert()` of ALL ELEVEN lanes, including the five category ones** — and
  it is called from **five** sites (`:161, :168, :195, :219, :231`) whenever the board lookup comes
  back empty.
- **Falsifiable test, and it REFUTED the "nothing re-creates them" story:** 175 boards created
  AFTER 2025-09-26 carry **610 category lanes**. The one-off migrations cannot have made those.
- It is also why there are **176 boards, all `is_default=true`, across 26 users** — ~6.8 "default"
  boards each. A lookup miss mints another board. That duplication is a separate, larger defect.

**So deleting the lanes now is FUTILE: the next board-create brings all eleven back.** Correct
order is seeder-first, delete-second.

## Boards — what they are and the duplicate-default runaway (2026-10-15)

- A **board** = one `boards` row + its lanes in `columns`; `tasks.board_id` points at it.
  `columns.board_id` and `tasks.board_id` are both `ON DELETE CASCADE` — deleting a board deletes
  its tasks too, so any board delete must exclude boards a task points at.
- Two seeders, both naming the board "Personal Tasks": DB trigger `on_profile_created` →
  `create_default_board_for_user()` (4 lanes), and the client `KanbanBoard.createDefaultBoardAndColumns`
  (11 lanes) whenever its lookup comes back empty OR errors.
- **Runaway:** the lookup is `.eq('is_default',true).maybeSingle()`; 2+ defaults → error → catch
  creates another default → permanent. dev@enterpriseds.io reached 145 (all default, 2 with tasks).
- Many `auth.users` rows belong to the owner's OTHER app (courses, programs, class_schedules…) —
  never delete auth users from journey cleanup; delete boards only.
- 2026-10-15: deleted 28 empty boards of 23 zero-task users (owner-approved, von.ellis@ excluded).
- **Fixed 2026-10-15 (ACT:board-default-lookup):** every single-row `boards` read now uses
  `.order('created_at', { ascending: true }).limit(1)` — enforced by `src/utils/boardLookup.test.ts`,
  which also forbids `KanbanBoard` creating a board inside a `catch`. Data: 4 boards remain estate-wide.
- `sourceHygiene.test.ts`'s path regex used to read `Foo.tsx` as `Foo.ts` (alternation order); fixed.


## Window calls also trigger Iris (2026-10-15, DEPLOYED, NOT owner-confirmed)
- `notification-delivery` → `iris-window.ts`: a delivered `window_*` call POSTs Huddle
  `/api/public/run-schedule-brief` with `{caller, timeZone, window}` (JOURNEY_PROXY_TOKEN, URL derived from
  HUDDLE_SYNC_URL). The window name comes from the script's `[WINDOW:x]` marker + WINDOW_RANGES. The 8am
  morning window is sent WITHOUT a window (Huddle morning edition) so it shares Huddle's own 8am turn key.
- Runs in `EdgeRuntime.waitUntil` — never delays/fails the email. Huddle must be deployed BEFORE any
  change that sends new body fields (an old Huddle route ignores `window` and would run an hour-derived
  edition, e.g. 5pm -> the EVENING edition, pre-empting the 8pm brief).
- The live email relay (Cloudflare worker /notify) is now on main (#55); never deploy it from a side branch.

## Hardening — 2026-11-04
- **The Supabase CLI is installed at `latest`; a 2026-11 release made `secrets set` and `functions deploy` refuse to run without a TTY unless `--yes`.** Every CLI call in CI must pass `--yes` — including the one inside `scripts/deploy-all-functions.sh`, which mode=all uses instead of the workflow's own lines (missed once: #81 fixed the workflow, #82 the script).
- **A workflow-only change to `deploy-supabase-functions.yml` does not trigger a deploy** (`paths: supabase/functions/**`); dispatch with `function_name: all` from `main` afterwards.
- **An open PR can silently go `dirty` and strand approved work for days.** #78 (work sessions) sat conflicted 10-29 → 11-03 while the owner believed it shipped. Read `mergeable_state` of any open PR carrying approved work before reporting status.

## Hardening 2026-11-03 — keyword rules ignored their own lane field
`contextRules.keywords` is `{keyword: [timeWindow, lane]}` and Settings edits both, but
`nightly-schedule-builder` (`getKeywordWindowOverride`) and `dailyReviewPipeline` QC read ONLY `mapping[0]`, by
plain substring, and put that window FIRST for every category. So "Work on Nexus application" (VENTURES) is pulled to
business_hours by the "work" keyword, and because jsonb stores keys shortest-first, "work" is tested before
"workout"/"homework". Owner's direction: EXTEND (lane gates the window), never remove keywords. Also: do not
reintroduce an employment start date into the JOB design — owner ruled it moot.

## Feature status / Active work — work-block filter, account merge, OpenAI-first scheduler (#119-#128, 2026-11-18; LIVE, owner NOT yet confirmed)
- **Active (open):** Done-before-slot backfill or crossed-out display (actions row 24); Nexus assignments coverage (row 25); #126 auto-deploy did not fire (cause unknown).
- **Calendar ignore list** (`_shared/calendar-ignore.ts`, config key `calendarIgnoreTitles`, default `['work block']`) is applied on BOTH writer paths: `calendar-delta-sync` (Outlook/Google) AND the OneDrive appointments feed (`_shared/onedrive-feed-sync.ts`, `calendar_id='onedrive-feed'`). #125 covered only the first; the feed re-added Work Blocks until #126. Test CI-5 fails if a new external-calendar writer skips the filter. Huddle reads Graph directly and filters in `graph-email.server.ts` (#279).
- **#126 merge push did NOT auto-trigger deploy-supabase-functions** — deployed by manual dispatch from main. Cause not yet investigated.
- **Supabase MCP write approvals never reach the owner** — use `apply-supabase-migration.yml` (inputs `migration`, `ref`) for data writes.
- **Accounts:** dev@ and von.ellis@ Google identities both point at a3378f93 (merged 2026-11-18, #127). Backups `_acct_merge_backup_20261118`, `_test_task_cleanup_20261118` — drop later.
- Scheduler AI: OpenAI gpt-4o-mini first, Lovable fallback (`_shared/scheduler-ai.ts`).
- Settings fields (Nightly schedule toggle, Ignore-these-calendar-events) are NOT YET UAT-VERIFIED.

## Feature status / Active work — ACT:task-priority-enum: task priority enum guard (#133-#136, 2026-11-20; server LIVE, web part awaits Lovable publish and is NOT YET UAT-VERIFIED, owner NOT yet confirmed)
- **Cause of "Iris can't create tasks":** ai-task-parser (gpt-4o-mini) returned the STATUS word "BACKLOG" as priority; DB enum `task_priority` is LOW|MEDIUM|HIGH|URGENT, case-sensitive -> 22P02, whole insert refused.
- **Single source:** `supabase/functions/_shared/task-priority.ts` -- `normalizePriority` (creates: unknown -> MEDIUM, CRITICAL -> URGENT), `recognizePriority` (updates: unknown -> leave unchanged and SAY so via `priority_not_changed`). Any new task writer must use it; the parser normalises at the source too.
- **Live:** server functions deployed (run 44664258412). **Not live:** web New Task dialog + SmartTaskInput guard -- needs a Lovable publish (parked `priority-web-inserts`). NOT YET UAT-VERIFIED in the browser.

## Hardening 2026-11-20 — an enum column is a contract every writer must meet
A free-form model field (priority) was written straight into a Postgres enum. Five writers did this independently (execute-tool x4, twilio, MCP, two web screens). Guard: normalise at the producer AND at each writer through the one shared helper; test P-1..P-10 pins it.

## Hardening 2026-11-28 — a model that "returns JSON" must be schema-enforced
ai-task-parser described its JSON shape in prose only; on replay gpt-4o-mini put "BACKLOG" in priority 26/30 times. Any LLM call whose output is written to an enum column uses `response_format` json_schema strict with enums taken from the DB enum (`_shared/task-parse-schema.ts`), plus the writer-side normaliser as a second line. Repeating one literal in many prompt examples pulls it into neighbouring fields.
