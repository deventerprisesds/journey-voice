# Actions — journey-voice

Persistent checklist of what the owner has asked for, what is open, and the evidence for
anything called done. One ACT entry per request. Pairs with `.claude/memory.md` (which holds
the technical findings) and `.claude/accuracy-log.md` (wrong-first-answers).

---

## ACT:task-origin — make task creation traceable (2026-12-20/21)
- **Ask (owner, verbatim):** "Task creation needs to be improved to be more traceable. Without more proof as to why I can't tell if we have a problem with weak task creation logic"
- **Trigger case:** journey task eace1c41 "Send minor update to Jayson" (2026-12-14 21:07 ET, parse_and_create stage): source_id NULL, no tags, no voice call, quick-add trace dead since July, huddle-proxy dropped Huddle's context -> quick-add vs Huddle agent undecidable.
- **Built (journey-voice branch claude_task-origin, 364d33a2):** `tasks.origin jsonb` + BEFORE INSERT trigger stamping {via:'unrecorded', db_role, client}; `_shared/task-origin.ts`; execute-tool stamps create_task/parse_and_create_tasks/quick_create_task; huddle-proxy forwards Huddle context; quick-add, TaskOS chat, work-session, assignment-sync, MCP identify themselves. 978/978 tests.
- **Built (huddle-extension-app branch claude_task-origin, ceb75b2e+caf6244b):** turnId sent on all 3 journey task creates; mirror `tasks.journey_tasks.origin`; confirm-ask directive gets one factual origin line. task-origin ALL PASS; directive-length 9/9; confirm-ask-context 21/21. (confirm-reask-rotation AC-53 fails identically on main -- pre-existing.)
- **Mutation:** FIRED (control EQUIVALENT) x5: proxy forwards, insert carries origin, 'unrecorded' hint refused, confirm-ask origin line, mirror never erases origin.
- **Shipped 2026-12-21 (owner: "apply the database change and ship it"):** migration `task_origin` applied (column + trigger confirmed live). journey #154 squash `8a67a347`; Deploy Supabase Functions run 50714084716 attempt 2 success (attempt 1 died on a GitHub rate limit resolving the CLI version; 52 of 53 deployed, `mcp` excluded). Huddle deventerpriseds-org/huddle-extension-app#393 squash `c30fab0e`, SWA deploy success. Independent verifier stopped on a permission prompt; its partial read found no defects (Tier 2 change).
- **Live proof:** a Huddle 1:1 turn ("Test-origin trace check" to cam-post) created a task the agent retitled "Conduct test-origin trace check"; its origin = {via:huddle, agent_id:cam-post, huddle_id:dm-cam-post, tool:quick_create_task, input:"Test-origin trace check"}. Deleted after. turn_id absent on that sync-path turn (only durable turns carry one).
- **MCP (owner: "Mcp recorded items have to work correctly"):** live `mcp` was July v168, missing the stamp AND the Nov priority fix. Deployed v253 with server-side bundling; 401 + OAuth metadata live; DB insert as MCP writes it keeps via:mcp and priority HIGH (rolled back). Pipeline now bundles mcp server-side instead of excluding it (branch claude_mcp-server-bundle). Evidence: docs/qc-evidence/FIX-deploy-all-per-function.md section 6. Not yet seen: a real OAuth MCP create (no MCP client has ever registered).
- **Verifier loop 2 (docs/qc-evidence/VERIFY-task-origin-2.md):** C1-C6 PASS, C7 PARTIAL. No defect in the origin code; two gaps: (1) A12 read the workflow text only, so removing `$extra` from the real deploy line stayed green; (2) 13 task writers set no origin and landed as `unrecorded`.
- **Gaps closed (branch claude_task-origin-writers, db34534f):** origin stamped on KanbanBoard (quick + sample), EnhancedTaskGridView, SmartTaskInput, TaskCreationModal, assignmentSync (EMBA + MIT), RealtimeVoiceAssistant (Iris web voice), demoData, twilio-voice-handler (phone), deadline-reminders-run, create-test-task, create-quick-test-task, and a 14th the new sweep found: task-dedup undo restores. New via values + wording; `origin` added to the generated tasks types. New guards: a sweep test (every file inserting into public.tasks stamps an origin; every via is known) and A13 (runs both by-name deploy steps with a stub `supabase` and reads the argv). 982/982; mutate.sh FIRED (control EQUIVALENT) x4. Web-app (`src/`) stamps go live only on a Lovable publish (parked row web-origin-stamps).
- **EDS MCP (owner: "Mcp recorded items have to work correctly"; owner had just refreshed the EDS MCP connector):** the owner's MCP connector is Huddle's EDS MCP, not journey's own `mcp` function (which has no registered OAuth client and 0 calls). EDS MCP creates were recorded as an Iris chat; fixed by #157 (`a833a2e6`) + deventerpriseds-org/huddle-extension-app#395. Live: origin {via:mcp, ref:eds-mcp:mcp-dm-iris-chase-2026-12-21}.
- **quick_create_task args (#158, `9d914e53`, deploy run 50743271310 success):** priority/category/duration were dropped (LOW asked -> MEDIUM stored). Live after deploy through EDS MCP: LOW + CAREER stored. Test tasks deleted. Not changed: `window` still unwired; the parser still rewords titles ("Test-EDS MCP priority check" -> "Check priority for Test-EDS MCP").
- **Web stamps live (owner published Lovable 2026-12-21):** journey-voice.lovable.app bundle `index-D3zYiOEi.js` (1.66 MB, fetched via pg_net) contains taskos-quick-add, taskos-board, taskos-smart-input, taskos-task-dialog, taskos-sample, assignment-sync, voice-call; demo-data not in that chunk (demo path only).
- **Status:** live; NOT yet confirmed by the owner on a real task.

## ACT:owed-replies-briefing — "You still owe" in the window briefing email (2026-12-17/18)
- **Ask (owner):** 2026-11-05 "a rich chat and email update on correspondences. if none are due i get nothing ... if 1+ ... who I still owe ... ability to dismiss"; 2026-12-17 chose option A ("A, go ahead and ship it"): ride the existing window briefing, not a new sender.
- **Built:** `_shared/digest-source-owed-replies.ts` (POST Huddle `/api/public/owed-replies`, `JOURNEY_PROXY_TOKEN`, 5s timeout, null on any failure/empty), section in `notification-delivery/notification-body.ts` (text + HTML, escaped), wired in `notification-delivery/index.ts` for `window_*` calls only. Empty/unreachable => email byte-identical to before.
- **Evidence:** PR #151 squash `cfffcce0`; `npm test` 948/948 (new `src/utils/owedReplies.test.ts` 22/22); CI Tests + symbols guard + parse green; mutate.sh FIRED (control EQUIVALENT) x3 (empty-omits, thrown->null, non-200->null); Deploy Supabase Functions run 50218538215 success (all 53 functions, `_shared` changed). Huddle side: deventerpriseds-org/huddle-extension-app#364 (`41552176`, deploy run 50218178070 success; endpoint answers 401 without the token). Build log: `docs/qc-evidence/BUILD-owed-replies-briefing.md`.
- **Status:** merged + deployed; NOT yet seen by the owner — first real check is the next window email (8am 2026-12-18). Pending owner call: dismiss the 67 owed emails older than 14 days (Huddle ledger).

## ACT:execute-tool-caller-auth — close the open execute-tool hole (2026-12-12)
- **Ask:** owner, 2026-12-12, "Go with all is your recommendations" — one of which was "fix the open `execute-tool` hole now, as a separate fix", found while designing the EDS MCP hub (Claude/ChatGPT connector reaching journey + Nexus + Huddle).
- **The hole:** `execute-tool` is `verify_jwt=false`, takes `userId` from the body, runs a service-role client. Anyone with the URL could run any tool (send email, call, delete tasks) as any user. Only `register_push_token` was gated.
- **MERGED #147 (squash `84b3e737`) + DEPLOYED 2026-12-12** (Deploy Supabase Functions run 49021481113 success). **Live check** `verify-execute-tool-callers.yml` run 49021868919: no credential 401, junk bearer 401, Cloudflare C9 key 200, GET /definitions 200, huddle-proxy C5 200 ok=True. Live logs show `allowed: service_key` x2 and `refused ...: no_credential` / `not_a_key_or_user`. **NOT owner-confirmed** (web + Android owner_jwt traffic not yet seen in logs). Drift check red is the pre-existing `mcp` (TaskOS MCP) function, not this change.
- **Built:** `toolCaller` + `serverKeys` in `_shared/push-auth.ts`; one call in `execute-tool/index.ts` before `executeToolCall`. Allows a server key (legacy service_role or any `SUPABASE_SECRET_KEYS` value) as Bearer or apikey, or the user's own token for exactly `userId`. Else 401 `{"success":false,"error":"unauthorized"}`. `mintCaller` unchanged (send-push untouched). GET /definitions open.
- **Evidence:** ACs `docs/qc-evidence/AC-execute-tool-caller-auth.md` (independent AC agent). `npm test` 874/874 (+25 new in `execute-tool/index.caller-auth.test.ts`; AC-21 test inverted, not deleted). mutate.sh FIRED (control EQUIVALENT) x3: gate off (AC-7), userId equality skipped (AC-9), token logged (AC-15). Red-team pre-pass running → `docs/qc-evidence/REDTEAM-execute-tool-caller-auth.md`.
- **Not built, by choice:** the "probe unknown keys against Supabase" path (AC-4/5/11, 27-28) — Cloudflare caller C9 had zero traffic in 48h and sends the service key; the probe adds attack surface.
- **Behaviour changes to report:** signed-out demo voice (RealtimeVoiceAssistant demo id + anon key) loses tools (G3). register_push_token now also accepts an sb_secret_ key (AC-23 widening).
- **Red-team pre-pass (2026-12-12):** no false pass found. Fixed its two real findings: F1 caller-chosen toolName could forge/split log lines (now defanged + capped); F2 the old register_push_token mintCaller check refused sb_secret_/apikey keys (removed; the gate covers it). Record: `docs/qc-evidence/REDTEAM-execute-tool-caller-auth.md`. Probe suite 20/20 after fixes.
- **Backlog rows (NOT this fix, owner not asked):** (1) red-team F3 = G5: a signed-in user can set `context.userProfile.email` and send_email mails that address (execute-tool/index.ts:415-430, :2233; send-unified-notification/index.ts:631-632); (2) F4: the outer catch returns the exception message in a 500 body to unauthenticated callers; (3) G4: relays (conversation-relay-handler, twilio bridges) are verify_jwt=false and take userId from their callers; (4) every server caller sends the LEGACY service_role key as Bearer, and legacy keys stop at end of 2026.
- **Verifier loop 1:** MERGE-PENDING-UAT, no false pass; its follow-ups fixed (Executing: log defanged, V3 test). Record `docs/qc-evidence/VERIFY-execute-tool-caller-auth-loop1.md`. Android widget `SupabaseTaskClient.kt` also calls execute-tool with the user token (passes as owner_jwt; relies on its refresh-and-retry when stale).
- **Open:** owner confirms TaskOS web/voice/widget still run tools.

## ACT:task-parser-strict — stop the AI task reader writing status words into priority (2026-11-28)
- **Owner:** "This doesn't solve the fact it is suddenly tagging with bad priority values etc... what changed?" then "Go on your recommendations as long as reversible".
- **Measured 2026-11-26:** 15 replays of the 2026-11-19 failing input ("Create a Trinnex RAG similar to the Azure agent RAG" / "Build a Trinnex chatbot widget in Huddle") through the live ai-task-parser (pg_net, no userId, nothing written): function logs show priority "BACKLOG" normalised on 26 of 30 tasks. Cause: the prompt only DESCRIBED the JSON shape (no response_format), and repeated `status: "BACKLOG"` in ~15 examples. Whether it is new could not be proven: logs keep ~1 day, error_log never recorded it, repo history starts 2026-10-15; the prompt near priority/status is unchanged since then.
- **Fix (branch claude_task-parser-strict):** `_shared/task-parse-schema.ts` -> OpenAI `response_format` json_schema strict (priority/category/status/intent enums from the DB enums); trimmed the BACKLOG example repetition; explicit "no urgency words -> MEDIUM". Tests S-1..S-6; S-1 and S-6 mutation-FIRED; npm test 849/849. Reversible: revert the one commit.
- [ ] Merge -> deploy -> re-run the same 30-task replay, expect 0 normalisations.
- [ ] Owner confirms Iris's new tasks carry sensible priorities. NOT owner-confirmed.

## ACT:task-priority-enum — Iris could not create tasks: parser put "BACKLOG" in priority (2026-11-19)
- **Owner:** "why is iris failing at creating tasks? check the chat thread"
- **Ground truth (execute-tool logs 2026-11-19 18:21:10Z / 18:22:23Z):** two `parse_and_create_tasks` calls ("Create a Trinnex RAG similar to the Azure agent RAG", "Build a Trinnex chatbot widget in Huddle") -> each task failed `22P02 invalid input value for enum task_priority: "BACKLOG"`. ai-task-parser (gpt-4o-mini) returned a STATUS word as priority; execute-tool wrote `(task.priority||'MEDIUM').toUpperCase()` unchecked.
- **Fix:** `_shared/task-priority.ts` (`normalizePriority` for creates -> MEDIUM fallback; `recognizePriority` for updates -> ignore a bad value). Used at all four execute-tool priority writes. Tests P-1..P-6 (`task-priority.test.ts`), npm test 724/724 + new. MERGED #133 (13d68d8c), deploy run 44589871490 success. Not yet owner-confirmed live.
- **Trace of every priority writer (2026-11-20):** DB enum is LOW|MEDIUM|HIGH|URGENT, case-sensitive (`'medium'` refused, checked live). Two more writers would fail: `twilio-voice-handler` offered "CRITICAL" and wrote it raw; MCP `create_task` (src/lib/mcp/tools/create-task.ts + bundled supabase/functions/mcp/index.ts) wrote lower-case. Fixed: twilio uses `normalizePriority` and offers URGENT; "CRITICAL" maps to URGENT; MCP upper-cases. Other writers checked clean: task-dedup/work-session-pass/nightly-assignment-sync carry no free-form priority. Tests P-7, P-8; npm test 726/726.
- **Verifier loop 1 PARTIAL (docs/qc-evidence/VERIFY-task-priority-enum-1.md on `claude_verify-task-priority-enum` @ 22bf8552):** claims 1-4,6,7 confirmed; claim 5 refuted -- web `TaskCreationModal.tsx:656` and `SmartTaskInput.tsx:124` insert the parser priority raw. Fixed at the SOURCE (ai-task-parser normalises every task's priority) plus both web inserts guarded (TaskCreationModal/SmartTaskInput import `normalizePriority`). Test P-9. Web part reaches users only when Lovable publishes.
- **Verifier loop 2 CONFIRMED all 7 claims (VERIFY-task-priority-enum-2.md @ 768a5378)**; open D3: a bad priority on update was dropped silently (a title+bad-priority update returned success, so the agent could say "priority set"). Fixed: update_task returns `priority_not_changed` + says so in its message; a priority-only bad update explains why; batch update reports `priority_not_changed` per task. Test P-10; npm test 728/728. D4 (RealtimeVoiceAssistant.ts keeps its own copy; "CRITICAL" -> MEDIUM there) noted, cannot store a bad value, not changed.
- **Landed 2026-11-20:** #134 (D1/D2/D3 fixes) merged; deploy-supabase-functions run 44664258412 success -> server side LIVE (execute-tool, ai-task-parser, twilio-voice-handler, mcp). #135 (ledger: parked row `priority-web-inserts`) merged @ 90307305.
- [ ] Web inserts (TaskCreationModal/SmartTaskInput) reach users only on a Lovable publish -- parked go/skip. NOT YET UAT-VERIFIED in a browser (nothing to test until published).
- [ ] Owner retries "create those tasks" with Iris and confirms the Trinnex tasks appear. NOT owner-confirmed.

## ACT:meeting-15min-reminder — no warning 15 minutes before a meeting (2026-11-12)
Owner: *"my executive assistant agent is not letting me know that a meeting is about to start in 15 minutes"*.
- [x] Root cause (live, owner account a3378f93): notification_prefs calendar reminders ON, 15 min, PUSH; 23 synced
      meetings in 7 days, all at :00/:30; 0 calendar_event_reminder rows EVER. Scheduler is hourly ('0 * * * *') but
      looked only lead+5 min ahead, strictly after now, so a :00 or :30 meeting could never be in a run's window.
- [x] Fix on claude_calendar-reminder-window: window = lead + 60 + 5 (calendarReminderWindowEnd). reminder-rules
      13/13 (day-replay guard + wiring guard, both FIRED); npm test 682/682.
- [ ] Merge -> deploy notification-scheduler -> first reminder row appears before the next meeting.
- [ ] Owner confirms the 15-minute warning reaches the phone. NOT owner-confirmed.
- Note: this is journey's alarm (calendar_event_reminder is an alarm type), so it rings in the journey/TaskOS app,
  not as a Huddle agent message. Huddle never built its own pre-meeting reminder (ACT:schedule-brief step 5).

## ACT:activities — recurring activities (lunch, gym, church, haircut, 1:1s) + "headed to the gym" push

**Asked (2026-10-27/29, owner):** sub-windows inside the time windows for repeatable activities
(standup, direct-report 1:1, peer 1:1, LinkedIn writing, research, lunch), locked or not; a gym slot
that pushes the day when the owner tells Iris/Flex "I'm headed to the gym"; and (2026-10-29) "a
recurring activities concept so that things like church, gym, haircut, lunch get the same treatment
instead of treated like a regular task when i tell the AI about them". Storage: owner chose option A
(reserved blocks from config, never task rows).

**Status: MERGED + DEPLOYED 2026-10-29 (PR #76 → main `ab9834b`), NOT yet confirmed by the owner live.**
Deploy run 40891523934: 50 deployed / 0 failed. Deployed source read back via get_edge_function:
execute-tool v516, batch-calendar-scheduler v503, smart-calendar-scheduler v583, nightly-schedule-builder
v312 all contain the activities code + `_shared/activities.ts`. The CLIENT half (Settings card, week view)
ships via Lovable publish — not observable from a session; owner may need to hit Publish.
Verified by two independent verifier loops (loop 1 REFUTED 4 claims incl. a config-wipe → fixed in
`8295739`; loop 2 CONFIRMED all, one LOW display gap → fixed `55f0672`; follow-ups `5f16912`).
Evidence branches: `claude_verify-activities-reserved-time-1`, `-2`.

Evidence:
- `5b5605c` shared model `supabase/functions/_shared/activities.ts` + 17 tests
  (`src/utils/activities.test.ts`); mutate.sh FIRED on the push wall-hop and floating-lunch guards.
- `dd70feb` wired into nightly-schedule-builder (capacity), batch-calendar-scheduler (busy list +
  hard post-AI overlap rejection), smart-calendar-scheduler, execute-tool find_open_slots; tools
  add/list/update/remove/skip_activity, start_activity (push), undo_activity_start.
- Settings card `src/components/ActivitiesSettings.tsx`; week view draws activity blocks.
- Open: Phase 2 "research/LinkedIn blocks attract matching tasks" not built; ceremony_schedule is
  not read through (owner's saved list is empty, so nothing would change today).

---

## ACT-jv-2: PR triage pass — 5 open PRs

**Asked (2026-09-21, owner):** "go ahead with the triage pass" (across all repos with open PRs).

**Status: DONE for 2/5 PRs, 3 left open pending owner review.**

Evidence:
- Full per-PR findings → `.claude/pr-triage-2026-09-21.md` (committed `f2e1c26`).
- #16 merged → `b7cf46d`. #21 closed as superseded → PR comment + close, evidence cites merged #24
  (`54f12c7`).
- #13 (app-load caching), #17 (scheduler trait model), #26 (dryRun harness, 97 files/~29.5k lines,
  much bigger than its title) — real, un-landed, non-stale, but each has genuine merge conflicts in
  actively-evolving files. Left OPEN for the owner's own scoping/merge-vs-reimplement call.

---

## ACT-jv-1: Temporary scheduling caveats — a way to add expiring rules the scheduler obeys until cleared

**Asked (2026-08-26, owner):** a model following existing patterns that allows *temporary*
instructions about when things get scheduled — e.g. "push research-related items to the evening
for now" — explicitly NOT an edit to the core instructions/windows, but an extension holding
temporary rows of caveats the scheduler follows until cleared.

**Owner constraint stated in the same message (standing, applies beyond this ACT):** journey and
Huddle must each run independently OR integrated. Integrated → Huddle handles agents + prioritizing,
journey handles scheduling; each must still be able to do its own on its own.

**Status: DESIGN COMPLETE, NOT IMPLEMENTED — awaiting owner decision on one fork.**

Evidence:
- Investigation + architecture map → `.claude/memory.md` ("Scheduling architecture map +
  temporary-caveats design — 2026-08-26")
- Full design note → `.claude/design-scheduling-caveats.md`
- Correction of the first (wrong-app) answer → `.claude/accuracy-log.md`

Findings that change the shape of the work:
- **ALREADY BUILT:** journey Settings → Scheduling ships an editable "Keyword Detection Rules"
  section (`src/components/SchedulingSettings.tsx:575`). `research → evening` is addable today with
  no code. Only the *temporary/expiring* half is missing.
- Core module is `supabase/functions/_shared/scheduling-defaults.ts::resolveConfig` — four consumers.
- `evening` is an existing named window = 19–22, all 7 days.

**[SETTLED 2026-08-26] Both forks answered by the owner.**
1. Caveats **re-place** already-scheduled tasks (nightly rebuild moves them), not new-only.
2. Overflow = **relax** — anything that will not fit the caveat's window falls back to the regular
   placement rules *as if the caveat never existed*.

ACs written: `.claude/ac-scheduling-caveats.md` (10 criteria + feasibility table). Status: awaiting
go-ahead to implement.

**Key finding that shrank the work:** `nightly-schedule-builder:1203` ALREADY walks `preferredWindows`
in order and falls through on exhausted capacity, so "relax" needs no overflow code — a caveat just
PREPENDS its windows to the ordered list. Note the trap: a keyword override does
`preferredWindows = [win]` (replaces → hard constraint, task goes unplaced when full), which is the
opposite of relax. A caveat must prepend, never replace. Two real regressions are covered by AC-7
(aggregate-fit eligibility must be judged on the BASE list, since prepending changes its length) and
AC-2's guard (a caveat must never reduce the number of tasks placed).

---

## Open items surfaced during this investigation (NOT requested — do not action without sign-off)

- **[OPEN — gap] Keyword rules bind on the nightly path only.** Full `contextRules` sweep:
  `execute-tool` / `batch-calendar-scheduler` / `smart-calendar-scheduler` call `resolveConfig`, which
  does not return `contextRules`, so keyword window overrides do not apply on ad-hoc/agent scheduling.
  Closing this falls out naturally if caveats land in the shared module.
- **[DONE 2026-08-26] Frontend↔backend window parity — `after_work` Saturday.** `after_work.days` was
  `[1,2,3,4,5]` in `_shared/scheduling-defaults.ts` vs `[1,2,3,4,5,6]` (incl. Saturday) in
  `src/config/schedulingRules.ts`, despite the "must stay in sync" contract. Owner settled which side
  was right: *"afterwork should not include Saturday"*. Frontend default corrected to `[1,2,3,4,5]`.
  Evidence: `tsc --noEmit` clean; both files now read `[1, 2, 3, 4, 5]`; `PROF_EDUCATION`/`VENTURES`
  still pair `after_work` with `weekends` so no category lost Saturday coverage. Deliberately did NOT
  touch `end: 22` — the owner's stored row has `end: 19`, which is their own setting.
  **Scope:** affects new users, Settings "Reset to defaults", and pre-load renders only — the owner's
  stored row already excluded Saturday (verified against `user_scheduling_prefs`).
- **[OPEN — guard] A parity test between `src/config/schedulingRules.ts` and
  `supabase/functions/_shared/scheduling-defaults.ts`.** The "must stay in sync" contract is a comment,
  and it drifted. Per the org rule, this earns a deterministic check, not another prose line. Not built
  — needs sign-off.
- **[OPEN — trap, documented] `resolveConfig` prefers `userConfig.timeWindows` WHOLESALE.** A code-default
  fix is invisible to any user who has ever saved their windows. Any future "fixed the default" claim
  must be verified against the stored row, not the source file.
- **[OPEN — design, mirrored from huddle `.claude/actions.md`]** Integration toggle: exactly one driver
  when integrated (journey = natural driver); Huddle consumes but retains the equivalent engine for
  journey-off. The caveat record is the portable contract between the two sides.


## ACT-jv-2 — temporary scheduling caveats: IMPLEMENTED (2026-08-27)

Owner rulings applied: caveats RE-PLACE already-scheduled tasks; overflow **relaxes** to the regular
rules "as if the caveat never existed"; `after_work` excludes Saturday (shipped earlier, `e389201`).

**Extends the ONE core system** — `supabase/functions/_shared/scheduling-defaults.ts::resolveConfig`,
which all four schedulers import. No parallel resolver was created.

- `SchedulingCaveat` / `activeCaveats()` / `caveatMatches()` / `applyCaveats()` in the shared module.
- Wired into `nightly-schedule-builder` placement: caveat windows PREPEND to the ordered preference
  list, so the existing fall-through loop delivers "relax" with **no overflow code written**.
- **AC-7 handled:** the aggregate-fit gate now keys on `baseWindowCount`, not the caveat-modified
  length. Prepending changes `preferredWindows.length` and would otherwise silently disqualify a task
  that qualified without a caveat.
- **Zero migration.** `user_scheduling_prefs.config` is already JSONB, so `config.caveats` needs no DDL.
- **Round-trip bug found and fixed:** `mergeSchedulingConfig` rebuilds the config object explicitly,
  so it would have DROPPED caveats on every save — wiping the owner's active caveats the moment they
  touched any other setting.

**Guard: `src/utils/schedulingCaveats.test.ts`, 9 tests, MUTATION-PROVEN (5/5 classes).** The decisive
one: flipping prepend→REPLACE (the keyword-override shape) fails 3 tests. That is the bug the naive
implementation would have shipped — a task whose single caveat window is full gets dropped entirely
instead of relaxing.

### DECIDED 2026-08-27 — owner ACCEPTED the jitter (was: open decision)

**A caveat can change GLOBAL placement count by ±1 task.** Measured over 4000 fixtures: **1.4% place
one fewer, 1.4% place one more, 97.2% identical; worst case one task either way.** Cause: greedy
first-fit is order-sensitive, so reordering preferences changes what packs. This is inherent to ANY
preference change — the existing `contextRules.keywords` overrides behave identically.

The owner's stated rule is PER TASK ("any research that would not fit the slot should fall back to
the regular placement rules") and that holds exhaustively — asserted and mutation-proven. The
stronger global invariant I originally drafted into the ACs is NOT achievable with a pure prepend.
It was corrected in the open rather than weakened quietly.

**If the ±1 is unacceptable:** a day-level fallback (if the caveat pass places fewer, use the
no-caveat placement for that day) eliminates it, at the cost of a second placement pass per day and
the caveat occasionally doing nothing for a whole day. Not built — needs sign-off.

### Surfacing — BUILT 2026-08-27 (owner said yes)
- **Settings → Scheduling → Temporary Caveats** (`SchedulingSettings.tsx`). Placed ABOVE Keyword
  Detection Rules, because a caveat overrides what those rules would otherwise do. Shows each
  caveat's plain-English text, what it matches, which windows it prefers, and whether it expires or
  runs until cleared; expired ones render as "expired — no longer applied" rather than vanishing.
- **Three agent tools** (`_shared/tool-definitions.ts` + `execute-tool`): `set_scheduling_caveat`,
  `list_scheduling_caveats`, `clear_scheduling_caveat`. The set tool REJECTS an invented window name
  rather than storing a caveat that can never match — a caveat that silently does nothing is the
  worst failure here, because the user believes it works. Tool descriptions steer temporary language
  ("for now", "this week") to a caveat and permanent changes to Settings.
- **Duplication removed:** the handlers' expiry check delegates to the shared `activeCaveats()`
  instead of re-implementing it. Two copies would drift, and the scheduler and the tool disagreeing
  about which caveats are live is the hardest version of this bug to see.
- **New guard, mutation-proven (3/3):** tool vocabulary vs the real `DEFAULT_TIME_WINDOWS`. Proven by
  dropping a real window, inventing a fake one, and renaming a window without updating the tool.
  Suite now 10 tests. `tsc --noEmit` clean.
- Visualization of the ±1 jitter for the owner's decision:
  https://claude.ai/code/artifact/2656015e-c032-4d5f-bbb4-1f57b809b307

### STILL NOT BUILT (needs sign-off)
- Applying caveats on the ad-hoc paths (`execute-tool` / `batch-` / `smart-calendar-scheduler`) —
  they call `resolveConfig` but do not consume `contextRules` either; same pre-existing gap.


**Resolution of the ±1 jitter (2026-08-27).** Owner reviewed the measurement + both worked examples
(artifact 2656015e) and **accepted it**; the day-level fallback was explicitly declined. Full finding,
the numbers, the rejected alternative and the reason are in `.claude/memory.md` under
"DECISION (owner, 2026-08-27)". Made self-explaining at runtime: a rejection while caveats are active
is now `reason: 'no_window_capacity_caveats_active'` and the run log states the tradeoff and the
remedy, so the eventual "why wasn't this scheduled?" answers itself without anyone remembering this
conversation.


## ACT:digest-delivery-journey — three morning digests, journey side (2026-09-13)

**Origin:** owner request — an 8am brief (schedule + current ranking + widget deep link), a meetings
digest (with-a-person, today + 7 days by day), and Terry's stand-up delivered like the others.
**Owner ruling:** both apps standalone; integrated ⇒ journey is source and switch.

**Status: IMPLEMENTED + PUSHED on `claude/huddle-workflows-setup-cucecs`. NOT merged, NOT deployed,
NOT live-confirmed.** ACs `.claude/AC-digest-delivery.md` (45, subagent-authored before code).
83/83 tests; 12/12 mutations FIRED across four lanes.

**BLOCKING before anything delivers:**
- `supabase secrets set APP_BASE_URL=https://<app-host>` + add to `deploy-supabase-functions.yml`
  secret sync. No default by design — digests fail closed.
- The meetings **migration is written and deliberately UNAPPLIED**, so AC-MTG-1's DB read-back is
  unobserved.
- After deploying the `$select` change: `update calendar_connections set sync_token = null;` —
  prospective only, because all 6 rows are already NULL.

**NOT REACHED:** the multi-select CONTROL (`VoiceAssistantSettings.tsx:862` — the brief named the
wrong file; `NotificationSettings.tsx` holds the already-multi-select global channel prefs); the
digest renderer's live wire-up at `notification-delivery:239` (one line, written verbatim in
`IMPL-digest-builder.md`); independent verifier for the journey lanes.

### Live defects found while doing this — OUT OF SCOPE, owner not yet asked
- **Delta sync is not incremental.** All 6 `calendar_connections` rows have `sync_token = NULL`
  while rows sync daily, so every sync takes the full-fetch branch. `update_calendar_sync_token`'s
  result is UNCHECKED at both call sites — a silent failure would look exactly like this.
- **Three more UTC-vs-user-timezone defects** in `notification-scheduler` — `:202` quiet hours,
  `:280` due-today 9am, `:337` overdue 9am. Identical class to the digest bug just fixed.
  `shouldSendAtLocalHour` is exported; one-line swap each.
- `nightly-schedule-builder:432,:717` still inline their own `7` rather than importing
  `MEETING_HORIZON_DAYS`.

---

### ACT:digest-delivery-journey — UPDATE 2026-09-13 (second pass)

**Status: still on `claude/huddle-workflows-setup-cucecs`, pushed. NOT merged, NOT deployed, NOT
live-confirmed.** 150/150 tests; 12/12 mutations FIRED this pass (23/23 cumulative across lanes).

**Closed since the entry above:**
- ✅ **Multi-select CONTROL** — `VoiceAssistantSettings.tsx` now writes `commsModes` from a checkbox
  popover. The backend had resolved the array since the channel lane; only the control was single.
  The last checked channel cannot be unchecked (a call with no channel schedules and delivers nowhere).
- ✅ **`notification-delivery` wire-up** — the scheduled-call body is `renderScheduledCall(...)`,
  not the phone script interpolated into every channel. Mutation FIRED.
- ✅ **The owner's source ruling has a home** — `_shared/digest-source.ts`. Standalone ⇒ journey
  answers all three; integrated ⇒ journey keeps the day plan and the calendar and pulls only the
  stand-up. Mutation FIRED.
- ✅ **Digest 3 (Terry's stand-up) is no longer chat-only** — Huddle's `runScheduledStandup` returns
  `result.digest` and accepts `deliver:false`; journey pulls it over the existing
  `JOURNEY_PROXY_TOKEN`. 3 mutations FIRED (2 Huddle-side).
- ✅ **Digest 2 (meetings)** — `_shared/digest-source-meetings.ts`, wired into `send-digests`.
  6 mutations FIRED.
- ✅ **`send-digests` exists** — the caller that was missing. Channels grouped by rendered body;
  per-channel result read rather than "no transport error"; 503 on a missing `APP_BASE_URL`.
- ✅ **Morning Kickstart back to 08:00** — it was at **15:21** (`user_scheduling_prefs`, user
  `a3378f93-…`, `scheduled_calls[7]`). This is the session's ONLY live change.

**ROOT CAUSE of "I get no digests", found this pass:** `notification-scheduler`'s
`generateDailyDigest` reads the channel preference into `userChannels` at `index.ts:523` and NEVER
USES IT — `send-push-notification` is invoked unconditionally. Switching the setting to email could
not have worked on any run, for anyone. `send-digests` is the replacement path.

**STILL OPEN:**
- ⏳ **Digest 1 (daily brief) source** — `_shared/digest-source-daily.ts`, lane in flight. Its slot
  in `send-digests` is marked NOT YET WIRED in the file itself.
- ⏳ **Independent verifier** for the journey lanes (batched, after the daily lane lands).
- ⏳ One mutation deferred: `digest-source-standup.ts` "fails closed BEFORE the network call". It
  returned PRE-DIRTY because a background lane was mid-write on a file in the `src/utils/*.test.ts`
  glob. Nothing was proven; re-run once the tree is quiet.
- ⏳ Cron trigger for `send-digests` (every 15 min) not yet added.

**BLOCKING, owner action (unchanged and now harder-gating):**
- `supabase secrets set APP_BASE_URL=https://<app-host>` — every digest fails closed without it.
  `send-digests` returns 503 rather than emailing a dead relative link.

---

### ACT:digest-delivery-journey — UPDATE 2026-09-13 (verifier loops 1 + 2 closed)

**Verification: loop 1 (6/10 claims, killed mid-run) + loop 2 (14 CONFIRMED / 1 REFUTED / 0 NOT
REACHED, 7 min of a 25-min budget). Artifacts `.claude/VERIFY-digest-delivery-loop{1,2}.md`.**
175/175 tests. 31/32 mutations FIRED cumulatively; the 32nd reported INERT (behaviourally
equivalent → NOT PROVEN, not passed).

**Every loop-2 finding, and what happened to it:**
| # | Finding | Outcome |
|---|---|---|
| 1 | commit `f5556e4` certified a prose fix it did not make | FIXED `4de2964` — the comment now says journey cannot produce a stand-up alone |
| 2 | `meetings.test.ts` outside the `npm test` glob (ran by hand only) | FIXED — glob now includes `supabase/functions/_shared/*.test.ts` |
| 3 | `handleToggleCallCommsMode` untested (the one unprovable claim) | FIXED — extracted to `src/utils/commsModes.ts`, 9 tests, 3/3 mutations FIRED |
| 4 | `mutate.sh` matcher still armed for the next caller | FIXED in eds-claude-skills PR #89, 3 regression cases, 28 guard suites green |
| 5 | "`app_message` script leak still open" | **NOT A DEFECT — verifier misread the mechanism.** See below |
| 6 | `tsc` typechecks no edge function | ACKNOWLEDGED, see below |
| challenge | the `send-digests` loop is untested and cheaply extractable | DONE — `_shared/digest-run.ts`, 12 tests incl. a brute-forced completeness sweep, 3/3 mutations FIRED |

**Finding 5 REJECTED after grounding — do not "fix" this again.** The verifier reported
`notification-delivery:245-258` as the same verbatim script leak as the email path. It is not.
- Email/Slack (the real defect): `callConfig.context` was concatenated **directly into `body`** and
  shipped verbatim — a phone script reached a human unchanged.
- `app_message`: `context` → `buildCallContext` → `contextualInstructions` → `userInput` to
  `hybrid-assistant-api` with *"Generate your opening message for this check-in based on the context
  above"* (`send-chat-message/index.ts:517`). The user receives the **LLM's generated message**.
That is an LLM-generation path by design — the same role the script plays on a phone call — not
verbatim delivery, so AC-REND-1 is not breached there.

**Finding 6 stands and is worth knowing:** `tsconfig.app.json` includes `src` only, so `npx tsc
--noEmit` typechecks **no edge function**. A green `tsc` reads as coverage it does not have. The
widened test glob partly compensates (`_shared/*` is now imported by the node suite, which does
typecheck-by-execution), but `supabase/functions/*/index.ts` remains unchecked by anything —
which is exactly how a raw NUL byte survived in `send-digests/index.ts` through a green suite.

**STILL BLOCKING, owner action:** `supabase secrets set APP_BASE_URL=https://<app-host>` + add to
the `deploy-supabase-functions.yml` secret sync. Every digest fails closed without it.

---

### ACT:digest-delivery-journey — DEPLOYED 2026-09-13, TWO LIVE BLOCKERS REMAIN

**All three repos merged to `main` and deployed. Verified against the LIVE project, not against a
green checkmark.**

| What | Proof |
|---|---|
| `send-digests` live | status ACTIVE, `verify_jwt:false`; bundle contains `runDigestsForUser`, `digestRunIsComplete`, `standup_requires_huddle` |
| script-leak fix live | `notification-delivery` v521 ACTIVE; `renderScheduledCall` present, old verbatim interpolation ABSENT |
| cron live | `cron.job` row `send-digests-job` `*/15 * * * *` active — applied by MCP, NOT by the deploy workflow |
| pipeline runs | pg_net probe → HTTP 200, `{"ok":true,"integrated":true,"users":26}`, every user skipped with a reason |

**THREE deploy defects found and fixed (`06147c9`), all of which let a green run ship less than it
claimed:**
1. `paths:` trigger reads the whole push; the deploy diffed `HEAD~1..HEAD`. A merge whose LAST commit
   touched no function deployed NOTHING and reported success. Measured: `send-digests` absent from the
   live project after a green run.
2. `fetch-depth: 2` made the push range unavailable to that diff.
3. `grep -v '^_'` stripped `_shared/`, so a pure `_shared` change deployed nothing while every
   consumer BUNDLES it — they would have run the old copy indefinitely.

**Pre-existing, NOT caused here, NOT fixed here:** `function_name: all` cannot succeed on this project.
The `mcp` function bundles to **26 MB** and Supabase returns `413 request entity too large`; the deploy
loop is alphabetical and exits on first failure, so nothing after `m` ever deploys. Worked around by
deploying the 8 changed functions individually. **Any future full redeploy is blocked until `mcp` is
shrunk.**

**BLOCKER 1 — `APP_BASE_URL` unset.** Every digest fails closed without it (no default, by design).

**BLOCKER 2 — the owner's channels contain no EMAIL.** `notification_prefs` for
`a3378f93-…` (dev@enterpriseds.io): `daily_digest_enabled: true`, but
`channels = {GOOGLE_EVENT, OUTLOOK_EVENT, PUSH}`. `selectDigestChannels` maps the two calendar-event
channels to NO render target (correct — you deliver to them, you never render one), leaving `PUSH`
only. **So the digest would arrive as a phone push, not the 8am email requested.** This is the
original symptom, and its cause is data, not code.
**Not changed unilaterally:** `notification_prefs.channels` is ALSO read by
`notification-delivery:673` for batched task reminders, so adding EMAIL there starts emailing every
task reminder too — a side effect the owner did not ask for. Real fork, put to the owner.

---

### ACT:digest-delivery-journey — STOOD DOWN 2026-09-13 at the owner's direction

**`send-digests-job` is UNSCHEDULED. Nothing from this work runs on a timer.** Live `cron.job` is
back to its five pre-existing entries (`drain-huddle-turns`, `nightly-schedule-builder`,
`notification-delivery`, `notification-scheduler`, `run-scheduled-ceremonies`).

**Owner's correction, and it was right on both counts:**
> *"you broke it by doing something that requires a supabase secret update. I asked for nothing new
> and for supabase to be skipped if can be helped given the azure migration... digests weren't
> failing when initially created."*

- **Nothing was broken.** Measured: `daily_digest` 7 created / 7 delivered / 0 failed over 7 days;
  `weekly_digest` 1/1; every cron HTTP 200. The pre-existing digest path was never touched.
- **`APP_BASE_URL` should never have existed.** Its justifying comment claimed "journey has no
  absolute base URL anywhere (verified: zero repo-wide hits for APP_URL / PUBLIC_URL / VITE_APP_URL
  / SITE_URL)". That grep searched variable NAMES, never the VALUE, which sat in
  `public/bridge.config.json:4` (`https://journey-voice.lovable.app`), `bootTrace.ts:50` and
  `dailyReviewPipeline.ts:609`. Fixed in `e0cd7fd`: the published host is the default, the env var
  is an optional override (the `HUDDLE_SYNC_URL` shape). **No secret is required by anyone.**

**KNOWN BROKEN, do not re-enable the cron without fixing this first:** a live run returned
`[digest-source-meetings] event query failed: column external_calendar_events.attendees does not
exist`. The table has 16 columns and carries NO `attendees` and NO `show_as`. The meetings digest
cannot work without a schema migration — which is exactly the Supabase work the owner has ruled out
during the Azure migration. The daily-brief and stand-up lanes also returned `partial_or_failed` at
delivery and were never root-caused.

**To resume later (one statement, after the schema question is settled):**
`supabase/migrations/20260913170000_send_digests_cron.sql` re-creates the job verbatim.

---

## ACT:task-status-mapping — task creation silently failing. SHIPPED AND LIVE 2026-10-08.

Owner, 2026-10-06: *"It is also failing to create tasks on the board with no clear cause after
asking for two tasks to be created back to back"*, then 2026-10-08: *"Approved, fix the prompt and
SmartTaskInput and cleanup"*.

| # | What | State | Evidence |
|---|---|---|---|
| 1 | `ai-task-parser` prompt — BOTH blocks told the model to set `status` = `category` | **LIVE** | PR #28 → `0920e1c`; deploy of `b272540` succeeded; deployed fn is **version 560, ACTIVE**, source read back and carries the fix |
| 2 | `SmartTaskInput.tsx` — `mapCategoryToStatus()` deleted | **LIVE** | PR #28 |
| 3 | `TaskCreationModal.tsx` — a byte-identical copy of that helper (`:620`) plus a hardcoded `status:'PROF_EDUCATION'` (`:943`) | **LIVE** | PR #28; found by the repo-wide sweep, not in the original two |
| 4 | Data cleanup, 11 rows | **DONE** | 10 → `BACKLOG`, `8e1b45a4` → `UP_NEXT`, category preserved; post-state verified 0 remaining |
| 5 | Deploy fix — backticks closed the prompt template literal | **LIVE** | PR #29 → `b272540`; reproduced the parse error, proved the fix |
| 6 | Guard — `parse-edge-functions.yml`, the repo's first `pull_request` check | **LIVE** | PR #29; mutation-proved FIRED |
| 7 | Stale comment telling the next reader to reinstate the defect | PR #30 open | `315c84b` |
| 8 | Huddle: log journey's real refusal reason instead of dropping it | **MERGED** | huddle PR #64 → `eba25f0` |

**NOT YET USER-CONFIRMED.** Every mechanism above is verified — the deployed function source was
read back, not inferred — but the owner has not created a task in the app since. Per the standing
rule this stays "implemented, mechanism verified, NOT confirmed live" until they report back.

### Open, deliberately not done
- **Four near-duplicate pairs** among those 11 ("Build **a** responsive Geo-AI…" / "Build
  responsive Geo-AI…", "AppBuilder **App**" / "**app**", "Research AI-assisted SDLC" / "…SDLC
  **practices**"). The cross-turn dedup normalises titles but not case or trailing-word variants.
- **`todayStr` UTC/local off-by-one** (`ai-task-parser` ~:344): `new Date('2026-10-08')` parses as
  UTC midnight while `.toDateString()` renders local, so "is this for today → `UP_NEXT`" can be a
  day out for a user behind UTC. Pre-existing, behaviour change, out of scope.
- **UNRESOLVED, recorded as unknown rather than guessed:** the lane query grouped by `boards.name`,
  not `boards.id`, so "123 `VENTURES` lane rows" cannot distinguish *123 boards with one lane each*
  (benign — the seed migration `CROSS JOIN`s every default board) from *one board with 123 duplicate
  lanes* (~1,627 columns on the Dashboard board, a visible defect). One `group by board_id` settles
  it.
- **Original request #3, still never started:** a settings page to add calendars to be monitored —
  *"my University of michigan inbox is not currently being monitored"*.

### ACT:task-status-mapping — REOPENED and re-shipped the same day

Item 1-8 above were reported done. They were not: the **main** writer was still live.

| # | What | State | Evidence |
|---|---|---|---|
| 9 | `smart-calendar-scheduler` PRIORITY 3 returned `mapping.defaultStatus` (a CATEGORY); `taskScheduling.ts:133` wrote it to `tasks.status`. **This, not the parser, produced the 11 rows** — they would have returned on the next scheduling pass | **LIVE** | PR #31 → `3c30427`; deploy run `37803250420` success, log reads `✅ smart-calendar-scheduler deployed` to project `wwxgajrtmslzklnyplah` |
| 10 | Guard `src/utils/workflowStatus.ts` + test — nine real lanes, the four category-shaped enum members deliberately omitted | **LIVE** | PR #31; `mutate.sh` **FIRED**; 179/179; `tsc` 0 |

**Found by accident**, grepping `PERSONAL` for an unrelated product question. My sweep had grepped
the helper NAME and a LITERAL; this site assigns a VARIABLE holding a category, which neither
pattern can match. Logged in `.claude/accuracy-log.md` with the guard it earns: sweep the
**assignment target** (`status[:=]`), never the value.

### Open decision for the owner — `PERSONAL` vs `LIFE`

Owner, 2026-10-08: *"I don't think one of either personal or life should have exist."* Correct, and
`PERSONAL` is worse than redundant — it is settable by agents and invisible to the category filter.
Three options put to them; **recommended A: retire it** — drop it from the two agent tool enums,
map any existing row to `LIFE`, leave the DB enum value in place (inert, so re-enabling is one
line). Not actioned: it is a product call, and nothing is bleeding while it waits.

### Also open
- **Dead UI:** `SchedulingSettings.tsx:506` still offers a per-category `defaultStatus` editor that
  now affects nothing. Either remove the control or make it offer real workflow lanes.
- **Three stale copies** of the category→status map remain (`_shared/scheduling-defaults.ts:39-44`,
  `src/config/schedulingRules.ts:121-147`, `smart-calendar-scheduler:261-265`), unread for status
  purposes but a landmine for the next reader.
- Still outstanding from before: the four near-duplicate task titles, the `todayStr` UTC/local
  off-by-one, the `boards.name`-vs-`boards.id` lane-count question, and **original request #3, the
  calendar-monitoring settings page**, which has never been started.

| # | What | State | Evidence |
|---|---|---|---|
| 11 | **`RealtimeVoiceAssistant.ts:1676`** wrote `status: normalizedCategory` into a real `.insert([taskData])` — every task created BY VOICE. A SIXTH writer, and the likeliest origin of the 11 rows (their titles are dictated work items) | merged | PR #33 → `e7588ed`; re-swept clean; tsc 0; 179/179 |
| 12 | `RealtimeVoiceAssistant.tools.backup.ts` — no importers (verified), annotated not changed so it can't be restored as a working copy of the defect | merged | PR #33 |
| 13 | `assignmentFetching.ts` ×3 — verified NOT writers (no `.from('tasks')`, consumer uses them as context, engine only compares `'DONE'`), changed to `BACKLOG` to remove the decoy | merged | PR #33 |

**THE `EDUCATION → PROF_EDUCATION` TERNARY IS WHY #11 SURVIVED SIX YEARS OF THIS CODEBASE.**
`EDUCATION` is not a `task_status` member, so without the special case the insert would have failed
loudly. It silenced the error without fixing the mapping — a loud failure became a quiet wrong
value.

### What is verified live vs what needs the owner

| Layer | Status |
|---|---|
| `ai-task-parser`, `smart-calendar-scheduler` (edge fns) | **LIVE, verified** — deploy runs succeeded; the parser's deployed source was read back (v560 ACTIVE) |
| `SmartTaskInput`, `TaskCreationModal`, `taskScheduling`, `RealtimeVoiceAssistant` (client) | **MERGED to `main`.** NOT verifiable from here: nothing in Actions builds `src/` — journey's client is a **Lovable** app deployed outside GitHub. The owner hard-refreshing and creating a task is the only confirmation |

## ACT:personal-category-label — the shown word is now "Personal". MERGED 2026-10-12.

Owner, 2026-10-12: *"Read to see where we would need to change life in scripts and filters to swap
life and persona terms?"* — a survey request; the survey is in `.claude/memory.md`.

| # | What | State | Evidence |
|---|---|---|---|
| 1 | Survey: all 153 `LIFE` occurrences in journey (51 files) + ~24 in Huddle, bucketed by surface — enums, defaults, colour/label maps, pickers, prompt text, tool enums, lane definitions, and the CSS token `--category-life` | **DONE** | recorded in `memory.md` |
| 2 | Nine CATEGORY labels → "Personal" | **MERGED** | PR #35 → `833d650`; tsc 0; 179/179; codepoint-scanned all 7 files for smart quotes |
| 3 | The `value`/`path` literals and the four status/lane labels left alone, deliberately | **MERGED** | reasons in the PR body and `memory.md` |

**NOT verifiable from here** — `src/` only, and journey's client deploys via Lovable, not Actions.
Status is "merged, mechanism sound, NOT confirmed live" until the owner hard-refreshes.

### Open decision for the owner — retire the five empty category lanes?

Measured 2026-10-12: `LIFE`, `CAREER`, `VENTURES`, `PROF_EDUCATION` and `PLANNING` each have **123
lane rows and ZERO tasks in them** — 615 empty columns across the boards, and the reason the
Dashboard board still shows a lane headed "Life". Deleting them moves no task. It is still a
615-row delete against the live board and a visible change, so it waits on the owner. Put to them
2026-10-12; not actioned.

### Also still open
- **`PERSONAL` as a settable value** — reachable only via the agent tool enums
  (`tool-definitions.ts:48,270`) and invisible to the category filter. Recommended: drop it from
  those two enums. Unchanged by #35, which touched labels only.
- The dead `defaultStatus` control (`SchedulingSettings.tsx:506`); the four near-duplicate task
  titles; the `todayStr` UTC/local off-by-one; the `boards.name`-vs-`boards.id` lane-count
  question; and **original request #3, the calendar-monitoring settings page**, never started.

| # | What | State | Evidence |
|---|---|---|---|
| 4 | `.claude/memory.md` header read `Last updated: 2026-09-21` while carrying 2026-10-08 and 2026-10-12 sections. Stamped, with a note to trust per-section dates over the file-level one | **MERGED** | PR #37 |
| 5 | Ledger commits verified to exist against `origin`, not a local tree: `git cat-file -t` returns `commit` for both `833d650` (#35) and `4576ea5` (#36) | **DONE** | `4576ea5` is `origin/main`'s tip |

## ACT:empty-board-cleanup — boards of zero-task users deleted. DONE 2026-10-15.

Owner, 2026-10-15: *"those users are from a different app i built. first, dropp all the ones that
have 0 tasks"* then *"dont ever drop von.ellis@, go with option A"* — Option A = delete only the
journey **boards** (lanes cascade) of zero-task users; never `auth.users`, never anything of
`von.ellis@enterpriseds.io`.

| # | What | State | Evidence |
|---|---|---|---|
| 1 | `delete from public.boards` where the owner has 0 tasks, no task points at the board, and the owner is not von.ellis@ | **DONE** | 28 boards / 23 users deleted (created 2026-02-07..2026-03-13); 120 lanes cascaded |
| 2 | Post-state | **VERIFIED** | boards 176→148; tasks **446 unchanged**; von.ellis@ boards 1; only remaining zero-task user with a board is von.ellis@ |
| 3 | Demo user `00000000-…0001` (14 tasks) **not** touched — fails the 0-task condition | **VERIFIED** | both boards present: "Test Board" (14 tasks) + "Personal Tasks" (0) |

### Found while doing it — dev@enterpriseds.io has 145 boards (NOT actioned, awaiting owner)

`KanbanBoard.tsx fetchBoardColumns` looks up the board with `.eq('is_default', true).maybeSingle()`.
`maybeSingle()` THROWS on 2+ rows, and the `catch` calls `createDefaultBoardAndColumns()`, which
inserts ANOTHER `is_default=true` board — so once two defaults exist, every board-view load adds
more. Measured: 145/145 of dev@'s boards are `is_default=true`; the first (2025-09-25) holds 425 of
432 tasks, one from 2026-02-03 holds 7, the other 143 are empty; the second board appeared
2026-01-29; 49 same-second pairs (the view loads twice per visit — cause unconfirmed). Proposed to
the owner: fix the lookup + delete dev@'s 143 empty boards. Not started.

## ACT:board-default-lookup — stop the duplicate-board loop. Owner: *"the new option a"* (2026-10-15)

| # | What | State | Evidence |
|---|---|---|---|
| 1 | Every single-row board read (11 client sites, 7 edge-fn sites) takes the OLDEST board: `.order('created_at', { ascending: true }).limit(1)` — the shape the MCP `create_task` path already used | **MERGED** (see PR) | `boardLookup.test.ts` 3/3; suite 182/182 |
| 2 | `KanbanBoard` no longer creates a board inside its `catch`; a lane-less board gets lanes, not a second board; `Calendar` no longer creates on a read error; `demoData` resolves oldest (was newest) | **MERGED** | same |
| 3 | Guards mutation-proved with `mutate.sh`: order removed (KanbanBoard) FIRED; create-in-catch reinstated FIRED; order removed (twilio edge fn) FIRED; sourceHygiene `.tsx` regex fix reverted FIRED | **DONE** | 4/4 FIRED, all restored to HEAD |
| 4 | Data: deleted 145 empty boards (144 dev@, 1 demo `00000000-…0001`), never the oldest board, never a board a task points at, von.ellis@ excluded by name; 1,479 lanes cascaded | **DONE** | boards 149→4; tasks **446 unchanged**; 0 orphan tasks |
| 5 | dev@'s 7-task board set `is_default=false` so the OLD live client stops looping before Lovable ships the fix. Reversible: `update boards set is_default=true where id='14e07332-94f3-493d-9644-849e6b642e74'` | **DONE** | 0 users with 2+ defaults |
| 6 | Loop was still live at fix time: dev@ gained board #146 at 2026-10-15 16:56 UTC | observed | |

**Client half NOT confirmed live** — journey's `src/` deploys via Lovable, outside Actions. Edge fns
deploy on merge. The 7 tasks on dev@'s second board stay where they are (not moved — not asked).


## ACT:kickstart-email-dupes — "no meeting schedule email; emails empty and duplicated" (2026-10-15)
| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Calendar sync stored nothing since 09-13 (PGRST204 `attendees` column missing; migration 20260913140000 never applied) | applied live | post-apply delta sync: +8 / +2 events |
| 2 | Kickstart ×3 / Business ×2 per day: `schedule_next_call` re-booked each duplicate | applied live (`schedule_next_call_dedupe`), 4 pending dupes deleted | rolled-back probe: 2 calls → same id, 1 row |
| 3 | Email body: rest of today's meetings added to the briefing | merged #44 (275ecc4), deploy run 38775916287 | npm test 194/194; AC-M2/M3 mutations FIRED |
| 4 | Iris 8am/8pm brief silent since 10-06 | huddle #73 (7b0656a) | see huddle actions |

**NOT confirmed live by the owner yet** — next check is tomorrow's 8:00 ET email (expect ONE email with a meetings section).
| 5 | ALL emails 401'd after 15:00: main's send-unified-notification lacked `x-webhook-secret` (only on unmerged branch a0c87e7) | merged #46 (6d42c86), deploy run 38780447213 | live test 17:44 -> 401; after deploy, test 17:52 -> relay 200, delivered_at set; guard AC-AUTH-1 mutation FIRED |
| 6 | Iris brief live test (morning edition, real send) | delivered | chat.pending_turns schedule-brief-morning-2026-10-15-manual-…: done; FCM push 1 success; owner screenshot 1:43 PM |

**Live-tested 2026-10-15 ~1:50 PM ET; owner to confirm the 1:52 PM "Test-Morning Kickstart" email arrived.**
| 7 | Owner: "show meetings for the day and a section for the rest of the work week" | merged #49 (ad1a751), deploy run 38782253228 | live test 18:04 listed Haircut + Test Event 1; SUPERSEDED by row 8 |
| 8 | Owner: "where are the tasks scheduled for that day?" + "show the window, rest of the day, and then the next 7 days (as available)" | merged #50 (b53fbca), deploy run 38786859013 success | live test 18:38 UTC: graph 202, delivered_at set; body = "This window — morning, 6 AM–9 AM: nothing scheduled" / "Rest of today (2 meetings, 11 tasks)" / "Next 7 days (0 meetings, 39 tasks)" by day; npm test 201/201; tomorrow's window_morning still 1 pending row after the test (dedupe held) |

| 9 | Owner: "Meetings should be pulled out separately from the tasks ... their own summary section" | merged #53 (1e0d9ad), deployed | every section: Tasks (n) then Meetings (n); "Meetings: none." only when the read succeeded; 201/201, guards FIRED |
| 10 | Owner: "It should be a rich clean email format" (approved preview: "I love it!") | merged #55 (93aede9); worker run 38793512485 + functions run 38793512387 success | renderBriefingHtml (inline-styled tables, escaped); send-unified POSTs html to /notify; worker sends contentType HTML; npm test 266/266; AC-N-HTML / AC-H2 / AC-HTML-RELAY FIRED. Live test 19:50 UTC graph 202 (19:25 test raced the deploy: functions updated 19:25:45). **NOT yet confirmed in the owner's inbox** |
| 11 | TRAP removed: the live Worker (/notify, /slack/events) had been deployed from unmerged branch claude/huddle-journey-integration-xokgv1 (4ed84fc); main had no /notify, and a push to main under cloudflare/** would have deployed a worker that 404s every email | ported byte-identical in #55 (15 files cmp'd) | main now == live + HTML |

**Format live-tested 2026-10-15 2:38 PM ET; NOT yet confirmed by the owner in their inbox.** Iris meeting list still blocked on Huddle Graph Calendars.Read (Exchange RBAC steps, owner action — huddle ACT:schedule-brief-403).

## ACT:alarm-sound-any-file — custom alarm sound "doesn't stick" + pick any mp3 (2026-10-15)

**Asked:** why the alarm sound picked in Settings plays on the Test button but not on the real full-screen
alarm; why only Android's built-in sounds can be chosen. Then: "go ahead and add the mp3 solution".

**Findings (observed):** the real alarm's first ring was the notification channel's fixed sound
(Android default) until android-bridge-template `f8d4cc1` (Journey APK v1.0.6, 2026-10-12) moved it to
AlarmSoundService. The alarm log (`activity_log`, `android_alarm_trace`) shows 58 full-screen alarms since
that build and **zero** `GATE_TONE` lines, which v1.0.6 always writes. Inference: the phone's ring step is
still the pre-v1.0.6 code. The owner disputes this; the APK version on the phone is not yet confirmed.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Android: any-audio-file picker, copied to private storage, decode-probed | PR open | deventerprisesds/android-bridge-template#4, CI green run 38786739773 |
| 2 | Android: one play order (file → picked → bundled → system) + `ALARM_SOUND played=` trace | PR open | same PR; mutation FIRED run 38786992685 (`customFileIsTriedFirstWhenPresent`) |
| 3 | Journey Settings: "File" button + error toast (shows only on APKs with `openAlarmFilePicker`) | PR open | vite build OK; lint 27→27, tsc errors unchanged (2 pre-existing `testAlarmSound`) |
| 4 | Journey Voice APK rebuild + owner installs + real alarm logs `ALARM_SOUND played=custom-file` | **NOT confirmed live** | v1.0.7 built (run 38792129314); alarm log 17:00 shows phone still on 1.0.6 (GATE_TONE yes, ALARM_SOUND no) |
| 5 | REGRESSION reported 2026-10-15: alarm became a heads-up banner; full screen only on tap | merged (1b1d7b8) | deventerprisesds/android-bridge-template#5. Cause: v1.0.6 `setSilent(true)` on the gate notification → NotificationCompat GROUP_ALERT_SUMMARY → Android suppresses fullScreenIntent. Log: 16:30 (pre-1.0.6) full screen +0.3s; 16:45/17:00 (1.0.6) +43s/+36s on tap. Mutation FIRED run 38807499950 |
| 6 | Rebuild Journey Voice + Huddle APKs with #5; owner confirms full screen opens without a banner | built, **NOT confirmed live** | Journey v1.0.8 run 38809669594 (metadata hand-written 1ac01b0 after the build's own push failed); Huddle v1.0.8 336c509 |

## ACT:iris-window-trigger — each journey window call also triggers Iris's window message (2026-10-15)
Owner: *"i have tasks everyday and i do want a similar message for day in the morning and for each window as they pop up and to confirm prioritization ahead of scheduling the next day's build."*

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | notification-delivery POSTs Huddle run-schedule-brief with the window (iris-window.ts) | merged #57 (1d2dcf2), functions run 38807029267 | npm test 269/269; AC-IW2/AC-IW3 FIRED |
| 2 | Live test | PASSED (mechanism) | Test-Daily Wrap-up delivered 21:07:03 UTC; log `Iris window brief (after_work): HTTP 200 ... delivered:true`; Iris's reply recorded in huddle ACT:iris-day-and-window-briefs |

Huddle side + evening priority check: see huddle-extension-app ACT:iris-day-and-window-briefs. **NOT yet confirmed by the owner.**

## ACT:alarm-side-buttons-sound-settings (2026-10-17)
Side buttons silence the alarm; gear on the alarm screen opens the sound pickers. Android side:
deventerprisesds/android-bridge-template#6, Journey Voice v1.0.9 / Huddle v1.0.9 built. **NOT confirmed live.**
Full ledger: android-bridge-template `.claude/actions.md`.

## ACT:scheduling-config-restore (2026-10-19) — owner's September scheduling settings RESTORED
**Asked:** owner: *"critical restore … make sure the app is showing the accurate settings I used in September"*,
then the final decisions (windows as proposed; Sep 9–13 categories except Prof. education → evenings, Ventures →
weekends, Education = Prof. education, Personal = Life; remove keywords bill/business/project/startup; exercise
morning or after work).
**Backup (row before the write):** `user_scheduling_prefs` owner `a3378f93…`, updated_at
2026-09-13 16:12:41.80443Z, config = `{customAIInstructions}` ONLY (the 565-char default-style text, kept as is).
**Written 2026-10-19 16:27:07Z** (`config || {…}`, guarded on the old updated_at):
| item | value |
|---|---|
| timeWindows | morning 6–9 Mon–Fri · business_hours 9–17 Mon–Fri · after_work 17–19 Mon–Fri · evening 19–22 daily · flexible 9–22 daily · weekends 10–20 Sat/Sun |
| CAREER | business_hours, weekends · 120m |
| PROF_EDUCATION = EDUCATION | evening, weekends · 90m · maxPerDay 2 |
| VENTURES | weekends · 120m |
| LIFE = PERSONAL (status LIFE) | after_work, weekends · 60m |
| keywords | 46 = code defaults minus bill/business/project/startup; study + assignment → evening/PROF_EDUCATION; exercise stays morning/LIFE and relaxes to LIFE's windows via `withKeywordWindow` (#59) |
| workingHours / workloadBalance / priorityMappings | code defaults · caveats [] |
**Readback (same session):** all of the above confirmed by SELECT; removed keywords absent; AI text length 565.
**Code (this PR):** `src/utils/resolveKeywords.ts` — the app no longer spreads the 50 default keywords under the
stored list, so a removed keyword stays removed on screen and on the next Save (nightly builder already read the
stored list as-is). Tests R1–R5; R1 mutation FIRED. Zero impact on other users (only the system/test user stores
keywords, full list).
**Status:** written + read back. **NOT yet confirmed by the owner in the app / in a nightly run.**

## ACT:rename-taskos — the app is called TaskOS everywhere the owner sees it (2026-10-19)
Owner: "TaskOS. I don't need a new url or repo" / "staged B is fine, I don't need the url renamed or anything
else that is strictly backend". Labels only; URL, repos, Supabase, secrets and the Android package stay.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Web client says TaskOS | already done before this ACT | `src/` has no user-visible "Journey" on main 990b60d |
| 2 | Email footer "Sent by Journey" → "Sent by TaskOS" | **deployed** | deventerprisesds/journey-voice#60 (990b60d); deploy run 39287074527 success; live `notification-delivery` v591 source contains "Sent by TaskOS" |
| 3 | Android app name + widget → TaskOS | built | android-bridge-template f5e549a → TaskOS v1.0.11 (run 39288362792) |
| 4 | Owner sees TaskOS on emails / launcher / widget | **NOT confirmed live** | — |

## ACT:deploy-all-per-function — all-mode no longer silently skips everything after a failure (2026-10-27)
Defect: the bulk deploy stopped at mcp's 413 (runs 39159443758, 40575132776). Tier 2.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Per-function all-mode with summary + fail-at-end | implemented on `claude_deploy-all-per-function` | `scripts/deploy-all-functions.sh`; test A1–A11 pass; `npm test` 329/0 |
| 2 | Root-cause mcp 27 MB | done | `docs/qc-evidence/FIX-deploy-all-per-function.md` §2 (deno info 94 MB; build-tool binaries via mcp-js deps) |
| 3 | mcp excluded from all-mode with printed reason, deployable by name | implemented | test A8/A9 |
| 4 | Mutations | 6 FIRED, 1 behaviourally equivalent | evidence file §4 |
| 5 | PR opened, not merged | open | (PR link in branch history) |
| 6 | Seen working in a real all-mode run | **NOT confirmed** | needs the first `_shared` change after merge |

### ACT:assignment-sessions-live — 2026-11-04: #78 merged + deployed, NOT yet confirmed on the owner's board
- **Ask (owner, 2026-10-29 → 11-03):** assignments must be worked "a little at a time" as `📚 <assignment> — session N of M` cards, not one block then cram.
- **Why it sat unshipped 5 days:** #78 went `dirty` (merge conflict) against #76/#79 Activities right after it was opened; nobody resolved it. Resolved in `873d3d2` keeping both sides, plus PASS 0 now reserves Activity time as busy (test PASS-3b, mutate.sh FIRED). Merged `0796822`.
- **Deploy was blocked estate-wide** by the latest Supabase CLI requiring `--yes` without a TTY (run 41687535826 secret sync; run 41692583533 50/50 deploy). Fixed by #81 (workflow) + #82 (`scripts/deploy-all-functions.sh`, test A1, mutate.sh FIRED). Dispatch run 41758220778 on `8bbef70`: **success**. Live `nightly-schedule-builder` v315 contains `runWorkSessionPass` + `activityBusySlots`.
- **Status:** implemented + deployed, mechanism verified; **NOT confirmed live** — first session cards are created by the 05:00 UTC build. Check: `select title,start_time from tasks where assignment_id like '%::session-%'`.

## ACT:job-category — a JOB lane for employer work, separate from CAREER (2026-11-03 → shipped 2026-11-04)
Owner rulings: JOB = employer work (Trinnex), business hours by default, editable in Settings; CAREER = next role;
client work + own apps = VENTURES; Esri / Power BI / SDLC / ops decks = JOB; no start date; keywords extended
(lane gates the window), never removed; shared category list.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | VENTURES windows → evening + weekends | **live** (read back) | user_scheduling_prefs owner row |
| 2 | Re-sort 22 CAREER tasks (19 VENTURES, 2 PROF_EDUCATION, 1 LIFE) | **live** (read back) | undo SQL in session scratchpad |
| 3 | JOB enum value | **live** | apply_migration `task_category_job`; enum_range shows JOB |
| 4 | Code: shared list, keyword lane gate (scheduler + QC), resolveConfig fill, category AI guide, write-path normalising, screens, Settings lane dropdown | **merged + edge fns deployed** | deventerprisesds/journey-voice#80 (7dad873); deployed ai-task-parser v608, nightly-schedule-builder v319, execute-tool v523 read back |
| 5 | Verification | 3 independent loops; loop 3: 0 refuted | `docs/qc-evidence/VERIFY-job-category-server-{1,2,3}.md`; 17 mutations FIRED |
| 6 | Data: 5 tasks → JOB, Company = Trinnex, JOB row, CAREER → after_work+weekends, 13 keywords → JOB, 13 name hints | **live** (read back: 5 / Trinnex / 13 / 59 keywords) | `docs/qc-evidence/ROLLOUT-job-category.sql` |
| 7 | Huddle: Job before Career, hue 200, Cole owns JOB | **merged + SWA deploy success** | deventerpriseds-org/huddle-extension-app#130 (18778f6) |
| 8 | journey→Huddle sync carries JOB | **verified live** (Test- task synced as JOB, deleted, 0 left; 5 owner tasks JOB in mirror) | — |
| 9 | Scorecard on the live parser | **27/27** after the owner re-ruled E-21 (runs 1-2 were 26/27) | `docs/qc-evidence/EVAL-job-category-live-2026-11-04.md`; eval runs 41871280229, 41876505166, 41889221051 |
| 10 | Owner sees Job tab / Settings rows / dropdowns in TaskOS; Job row in Huddle | **NOT confirmed** (Lovable deploy, owner hard-refresh needed) | — |
| 11 | Phone widget JOB | reaches phone on next Android build | f5f17f9 |
| 12 | Owner re-ruling 2026-11-04: SDLC work naming an own product ("SDLC doc for Sidecar") = VENTURES; unnamed SDLC = JOB | **merged + deployed**, scorecard 27/27 | deventerprisesds/journey-voice#89 (d25124e) |

| 13 | Owner 2026-11-05: control in Settings which accounts the nightly schedule runs for; demo labelled, madison off | **merged + deployed + verified live** (madison skipped, demo ran) | deventerprisesds/journey-voice#96 (c64e4b2) |
| 14 | Owner 2026-11-05: von.ellis@ and dev@ "must be linked" | **OPEN — decision**: linked in `user_email_aliases` (Huddle) but NOT in journey's Supabase Auth (separate account 4132de9e) | memory.md "two account-linking systems" |

## ACT:trinnex-onedrive-taskos — work-calendar meetings in TaskOS from the EDS OneDrive snapshot (2026-11-08)
- **Asked for:** owner 2026-11-08 "For task os both A and B" (A: work meetings in TaskOS calendar/planning; B: work email + meetings in TaskOS daily messages) and "TaskOS should be enabled to read OneDrive" (TaskOS reads the file itself, not via Huddle).
- **Approach (A):** delegated Files.Read on the EXISTING EDS Outlook sign-in (calendar-token-manager scope); calendar-delta-sync mints a never-stored Files.Read token from the refresh token and writes feed rows into external_calendar_events on that connection (calendar_id `onedrive-feed`, ids `feed:<mailbox>:<id>`). OFF unless edge secret `TASKOS_ONEDRIVE_FEED` binds it. Orphan sweep skips feed rows; calendar-edit refuses them (read-only).
- **Status:** PR https://github.com/deventerprisesds/journey-voice/pull/102 (branch claude_trinnex-onedrive-taskos, 51db4312). NOT merged. Evidence: onedrive-feed.test.ts 13/13, calendar-edit 16/16, npm test 669/669, check:symbols 0 new, 4 mutations FIRED (D1 account match, D3 stale filter, D4 rejected-changes-nothing, FEED read-only).
- **Live binding (observed 2026-11-08):** calendar_connections bb04653a (office365, von.ellis@enterpriseds.io, active, READ+WRITE) is the connection the feed binds to.
- **Owner steps after merge:** set TASKOS_ONEDRIVE_FEED; re-sign in to the EDS Outlook account in TaskOS (adds Files.Read; until then the feed reports needs_reconnect and writes nothing).
- **Not done:** B (work EMAIL in TaskOS daily digests) -- meetings already reach digests via external_calendar_events once A is live.
- **2026-11-08 owner correction -> app key.** Owner: "graph unlocks it all with the existing key" -- the delegated sign-in (#102) depended on a personal sign-in staying valid (password change / sign-out / revocation / 90 idle days stop it) and needed a re-consent; that was a patch. PR https://github.com/deventerprisesds/journey-voice/pull/103 switches to client credentials with the SAME Graph app key as Huddle (AZURE_TENANT_ID/CLIENT_ID/CLIENT_SECRET), reverts the Files.Read sign-in scope, and syncs the key + TASKOS_ONEDRIVE_FEED from repo secrets in deploy. Tests 29/29, npm test 669/669, needs_key guard mutation FIRED. Key delivery: huddle-extension-app taskos-feed-key.yml (copies the existing key; journey-voice is a personal-account repo so the org's secrets cannot reach it). The earlier owner steps (set secret by hand, re-sign in) are CANCELLED.
- **B decided (owner 2026-11-08):** work email stays in Huddle (Iris alerts); TaskOS daily messages carry the work meetings only. Verified TaskOS digests read tasks/calendar/prefs only and nothing in journey reads an inbox.
- **2026-11-08 LIVE (observed).** #103 merged (f8faf93e); huddle-extension-app #160 merged and taskos-feed-key.yml run 42448691432 copied the existing Graph app key + feed binding (synthetic false) to journey-voice repo secrets; deploy run 42448699765 synced all 4 to edge secrets ("present" x4). The scheduled calendar sync at 2026-11-08 05:00:08 UTC wrote 19 work meetings (calendar_id onedrive-feed, all feed: ids, on connection bb04653a / owner user, 18 upcoming, 14 in Nov 9-13, all with attendees + organizer, no bodies). No sign-in dependency; the Files.Read sign-in scope is gone. NOT yet confirmed by the owner in the TaskOS app.

## ACT:huddle-push-report-back — Huddle alerts accepted by FCM but not shown; app reports back (2026-11-08) — LIVE, awaiting v1.0.17 install
- **Asked for (owner 2026-11-08):** "Update the huddle app to report back and make debugging cleaner" — after Huddle phone alerts stopped showing (~9:14am ET onward) while every one was sent.
- **Observed (send-push-notification logs, token dKdD…):** since 14:14Z every Huddle push logged "FCM sent … 1 success" (9:31 email alert, 10:00 Iris, 10:43 Tess, 10:54/10:58/11:00 Iris, two test alerts at 9:57 and 10:12) and none showed. Ruled out: stale token (same since 10-05, re-registered 15:06Z), battery restriction (owner: unrestricted), today's Huddle APK diffs (v1.0.14 file picker, v1.0.15/16 mic — no notification code). The Huddle app had no way to report (no native sign-in, no trace token) — that is the gap fixed here.
- **Built:** journey-voice #108 (branch claude_push-trace-token): TRACE_ONLY_TASK trace token on pushes with no task; verifyActionToken refuses it unless allowTraceOnly (alarm-action trace op only). Tests 677/677 + new; refusal mutation FIRED. android-bridge-template #29 (branch claude_huddle-report-back): FCM_RX/FCM_FIRE traces use the trace token; new NOTIF_DIAG line (app notifications allowed, channel importance, DND, posted-in-shade, version -> verdict).
- **2026-11-08 ~11:45 ET MERGED + DEPLOYED:** journey #108 (2e99e251, deploy-supabase-functions 42500560678 success); android #29 (65ae836) + build trigger #30; build-apk 42500621633 success -> Huddle **v1.0.17** (577e3df). NOT yet installed by owner; once installed, read `NOTIF_DIAG ... verdict=` rows in activity_log (activity_type android_alarm_trace).
- **Also answered:** the 9:30 work email WAS nudged (Iris 9:31 + push accepted); the 10:23 email was skipped as "no-ask" by the existing needs-reply rule. Owner choice pending: keep needs-reply or switch to people/all.

## ACT:download-tab — latest TaskOS + Huddle APK links in a Settings "Download" tab (2026-11-10) — LIVE (edge fn + Huddle); owner NOT yet confirmed
- **Asked for (owner 2026-11-10):** "Like nexus add the latest huddle and TaskOS apk download links in a settings tab of those apps" -> approved option A, "the tab with the link would be labeled download".
- **Facts that shaped it (runner probes 42807531417 / 42807535269, branch claude_secret-probe):** the APK blob container is private (unsigned URL -> HTTP 409), so links must be freshly signed; bridge-builder's Actions hold only a publish profile, while journey's hold `JOURNEY_PROXY_TOKEN` + an Azure principal that can see `bridge-builder-api`.
- **Built + shipped:** bridge-builder #2 (31edc9f, deploy-api success) `GET /api/getLatestApk` (token in `x-journey-proxy-token`; 503 unset / 401 mismatch; token guard mutation FIRED). journey #110 (4b498cb): edge fn `app-downloads` (ACTIVE v1, verify_jwt + getUser), `_shared/app-downloads.ts` (signed-blob-link filter), `sync-bridge-builder-token.yml` (run 42812484523: token written, 200 with token -> TaskOS 1.0.18 / Huddle 1.0.17, 401 without), Settings tab "Download". Huddle #189 (d0ac835, deploy-swa success): server fn + Settings tab "Download" (link-filter mutation FIRED). Web typecheck + vite build passed on runner probe 42815756501.
- **Open:** TaskOS web is published by Lovable (outside GitHub) and has lagged main before — the tab appears there once Lovable publishes. Owner to confirm the tab + a download on the phone. Probe branches claude_secret-probe (journey, bridge-builder) and claude_download-tab-typecheck (journey) could not be deleted (proxy hangs on ref delete); inert.
- **Verify loop 2 (2026-11-12):** 0 refuted (`VERIFY-download-tab-2.md`, huddle branch claude_verify-download-tab). Fixed in #112 (deadad69): D4 error reason now read from `err.context` (was always the generic message); D1 token-sync smoke test now exits 1 without 200-with-token / 401-without — live run 43153560539: 200 + 401, passed. OPEN for owner: D5 Huddle `getAppDownloadsFn` trusts the client caller email (same as 18 of 20 Huddle server fns; no Entra token check).
| 15 | Owner 2026-11-12: "multiple assignments due this week, only Checkpoint 2 scheduled" | **Root cause found**: never captured into Nexus (extension-only intake, last capture 10-27). Fix = decision pending | memory.md 2026-11-12 |
| 16 | Owner 2026-11-12: "why aren't all slots filled anymore?" | **merged + deployed** #115 (week build no longer cut off at 150s); morning slot was freed by an early Done tap | deventerprisesds/journey-voice#115 (5af9f54) |
| 17 | Owner 2026-11-12: "it shouldn't be removed from the schedule because it was done" | **merged + deployed** #117 (e93bcd7, run 43727767655); NOT yet confirmed by owner | deventerprisesds/journey-voice#117 |
| 18 | Owner 2026-11-12: "why didn't it add the Dec 9 assignment / what about 702" | **Root causes found** (180-min default, week-out re-plan, current-course rule); fix = decision pending | memory.md 2026-11-15 |
| 19 | Owner 2026-11-15: "I use openai. Just make loveable the fallback" | **merged + deployed** #119/#120 (OpenAI first, Lovable fallback; failed day restored, not emptied) | deventerprisesds/journey-voice#120 |
| 20 | Owner 2026-11-15: "lectures mean the course is active" (MGT-702) | **merged + deployed** #121 (lecture course codes count as current) | deventerprisesds/journey-voice#121 |
| 21 | Owner 2026-11-15: "discussions are usually 2 hours" + sizing | **merged + deployed** #122 (Discussion 120 / Checkpoint 180 / Paper 480; missed sessions front-load); #123 no sessions in past slots; #124 rejected placements go to first free gap | #122 #123 #124 |
| 22 | Owner 2026-11-17: "filter 'work block' out up front" (TaskOS + Huddle) | **merged + deployed** journey #125/#126 (both calendar writer paths; #126 deployed by manual dispatch 44234453616 — merge push did not auto-trigger), huddle #279 (run 44225970504). Live: 0 Work Blocks stored after sync 2026-11-18 04:0x UTC. NOT yet confirmed by owner | #125 #126 huddle#279 |
| 23 | Owner 2026-11-17: "go on the account merge" + delete test copies | **applied + recorded** #127 (cd047c3): von.ellis@ Google identity moved onto main account, duplicate deleted (backup `_acct_merge_backup_20261118`); 4 Test-Checkpoint copies deleted (backup `_test_task_cleanup_20261118`) | deventerprisesds/journey-voice#127 |
| 24 | Owner 2026-11-15: "if the done slot hasn't passed, backfill it or cross it out — never blank" | **OPEN — not built yet** | — |
| 25 | Owner 2026-11-15: "assignments make it to Nexus fine; the miss is scheduling" | **OPEN** — content.assignments shows only Checkpoint 2 + Research Paper for Nov–Dec; second db-query run not yet read | — |

## ACT:tentative-group-only — ignore tentative only for group invites; accepted-mid-day reaches today's plan (2026-11-20)
Owner: *"The ignore tentative should be adjusted to only when it isn't a meeting with me alone but is instead a group meeting or when I update it from tentative to accepted it has to immediately update on my schedule"*.
- **Built (branch `claude_tentative-group-only`, NOT merged, NOT deployed, migration NOT applied):** group threshold 2 others; targeted purge; feed mailbox counted as owner; calendar-integration-manager filters; 15-min delta-sync cron; today-change rebuild.
- **Evidence:** docs/qc-evidence/BUILD-tentative-group-only.md (npm test 743/743; mutate.sh FIRED control EQUIVALENT x4).
- **Shipped 2026-11-20:** #138 squash `7061bdc`. Deploy Supabase Functions run 44672973773 success; drift check 52/53 match
  (the 1 drift is `mcp`, untouched by #138, pre-existing). Cron migration applied via MCP (`calendar-delta-sync-job`, */15).
  First live run 05:45 UTC: full re-sync of both Outlook connections (no sync_token) + feed upserted 69; log "Ignored 6 event(s)
  (titles: work block; tentative groups: true)". Solo/1:1 tentatives restored by that full sync (no manual reset needed).
- **Open:** owner to confirm live: accept a tentative meeting mid-day -> appears on today's schedule within ~15 min. NOT owner-confirmed.

## ACT:ignore-tentative — tentative calendar items excluded like "work block" (2026-11-19)
Owner: *"Items that are tentative on my schedule should be on the same exclusion list as 'work block' items"*.
- **Shipped:** #130 `f858760`. `_shared/calendar-ignore.ts` rule = title phrase OR `show_as='tentative'` (`config.calendarIgnoreTentative`, default on); delta-sync (Outlook/Google) + OneDrive feed filter with it; delta-sync purges stored tentative rows; Settings checkbox "Also ignore events marked Tentative"; meetings.ts AC-MTG-7 marked superseded. Huddle side: huddle-extension-app #284.
- **Evidence:** run-tests 718/718; calendar-ignore 9/9; mutate.sh FIRED (control EQUIVALENT) CI-6 x2, CI-9. Deploy Supabase Functions success (all functions: `_shared` changed).
- **Live:** calendar-delta-sync triggered via pg_net (request 1012651, 200): owner's stored tentative events 37 → 0; 63 busy feed events kept.
- **Open:** the Settings checkbox reaches the web app when Lovable publishes `main`. NOT owner-confirmed.

## ACT:timecard-nag — weekly time-card reminder, hourly until submitted (2026-11-22) — DESIGN ONLY, nothing built
Owner: *"receive a chat and email starting 7pm on friday evening respecting quiet time settings and starting again saturday morning through saturday at 8pm reminding me every hour after dismissed until confirmed submitted... if i click submitted, it stops."*
- **Fact-finding (origin/main journey `1d3a53d8`, huddle `0e31ec69`, bridge `577e3df`):** already there: task-linked phone alarm with Done (bridge `NotificationEngine.kt:229-244`); reminders cancel themselves when the task is DONE (huddle `reminders.ts:185-193`); chat close-out (`reminders.ts:278-313`); journey quiet hours (`reminder-rules.ts:34`, owner 22:00-06:00 America/New_York in `notification_prefs`); digest-style weekday clock (`digest-content.ts:665` `shouldSendAtLocalHour(..., weekday)`); digest email channel (`digest-delivery.ts`). Missing: a recurring TASK, repeat hourly until DONE, plus quiet hours and email on Huddle reminders.
- **Corrected claim:** I first said "no recurrence exists". It was wrong (one-file grep). Logged in `.claude/accuracy-log.md`, PR #140 (open, CI green, NOT merged).
- **Owner decided 2026-11-22:** *"go with A, 8am, keep Done, build it. make sure its an actual feature and that i can edit turn on and off or add a similar but different item on my own."* So: engine A (journey/TaskOS), Saturday start 08:00, keep the "Done" label, build it as an editable Settings list (on/off, edit, add your own).
- **Facts for the build:** owner `notification_prefs.channels` = {GOOGLE_EVENT,OUTLOOK_EVENT,PUSH}, so no EMAIL. Email has to be a per-item switch, not the global channel. Delivery already skips DONE tasks (`notification-delivery/index.ts:759,804`); alarm types are listed at `:17`.
- **Open:** where the list lives (beside Activities vs inside it), put to the owner; #140 merge go/skip.

## ACT:tentative-off-category-ignore — stop ignoring tentative for now; ignore by Outlook category instead (2026-11-22)
Owner: *"It shoudld be an option for ignore tentative, or ignore a category with purple beingthe category to turn on for ignoring now. I dont want all tentative ignored at the moment"*. Then: *"have we confirmed that category is available in the email db or onedrive file?"*
- **Done (data, live):** owner's `user_scheduling_prefs.config.calendarIgnoreTentative` set to `false` (it was absent, so default on). All 6 owner connections have `sync_token` null, so every 15-min `calendar-delta-sync-job` run is a full sync and group tentatives return on the next run. Stored tentative before: 9. NOT owner-confirmed.
- **Category: NOT confirmed available anywhere.** Our code never asks for it: the Graph delta `$select` at `calendar-delta-sync/index.ts:238` has no `categories`; `external_calendar_events` has no column for it; `onedrive-feed.ts mapFeedEventRows` reads none; Huddle stores none. Whether the OneDrive `appointments.json` snapshot (owner's Power Automate flow) contains `categories` is UNVERIFIED. Blocked on that check before building.
- **Shipped 2026-11-22:** #140 squash `aff9cf7f`. Migration `categories text[]` applied BEFORE merge (AC-12). Deploy Supabase Functions run 45085126445 success (all functions). Independent verifier: PASS, 0 code defects; its one test gap (flipped dropped-id filter was INERT) fixed with `droppedExternalIds` + CC-11, mutate.sh FIRED control EQUIVALENT. Typed custom name now kept on blur. Tests 765/765.
- **Live:** owner `config.calendarIgnoreCategories = ["Purple category"]` set (1 row, all other keys byte-identical, tentative still false). 2026-11-24 13:45 UTC feed sync: 129 feed rows stored, 129 carry `categories`, **0 Purple**. NOT owner-confirmed in the app yet.
- **Open:** Huddle reads the same feed with its own hardcoded rule (`graph-email.server.ts:664-683`, `["work block"]` only), so Purple events still show in Huddle. Owner to decide. Settings card visible after the next Lovable publish.
- **Huddle check 2026-11-24 (owner: "it must not be set to import the field in the huddle database"):** Huddle's DB DOES hold it. `chat.external_feed_state` appointments `last_good` (published 2026-11-24 10:45 UTC): 264 records, 264 with `categories`, 135 Purple (azure-pg-query run 45411075990, counts only). The field is DROPPED one step later: `mapFeedAppointments` (huddle `external-feeds/onedrive-feed.ts:659-697`) builds `FeedCalendarEvent` with no categories, and Huddle's own rule `isIgnoredCalendarEvent` (`email/graph-email.server.ts:664-683`) is hardcoded (titles ["work block"] + EVERY tentative), and reads none of the owner's TaskOS settings. Effect today: Huddle shows Purple meetings and hides ALL tentatives even though the owner turned tentative-ignore off. Change put to the owner (Huddle hard rule: existing behaviour changes need a thumbs-up).
- [ ] ACT:email-autotask-categories (journey half) 2026-12-16 -- nightly builder honours tags `daily-until-done` (never stale-archived + a slot every day, displacing the lowest-ranked untagged candidate) and `keep-until-done` (never archived). Commits 9d331fa9 + 36571838 on claude/gallant-pasteur-4z4dn7; npm test 910/910; 10 mutation proofs FIRED (docs/qc-evidence/BUILD-email-autotask-journey.md). Not merged, not deployed; red-team + verifier pending.
- [ ] FINDING (not fixed, behaviour change needs owner): nightly-schedule-builder STEP 1.6 education archive passes `thirtyDaysAgo` (a number array) to `.lt('due_date', ...)` where STEP 1.5 uses the string `thirtyDaysAgoStr`; inference (not run live): the query errors and STEP 1.6 archives nothing today. Fixing it would START auto-closing EDUCATION tasks.
- [ ] ACT:alarm-record-link (journey half) 2026-12-18 -- meeting alarm (calendar_event_reminder only) push data carries recordPath/recordUrl/recordPackage (Huddle /?meeting=<id>&do=record&t=&s=), forwarded through send-push-notification's fcmData allow-list; every other type unchanged. Branch claude_alarm-record-link; tests + 3 mutation proofs FIRED (control EQUIVALENT) in docs/evidence/ALARM-RECORD-LINK.md. Not merged, not deployed. Needs the Android bridge Record button + Huddle &t/&s support to be visible.
