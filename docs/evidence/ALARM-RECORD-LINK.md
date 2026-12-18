<!--
WHAT:          Progress + evidence log for ACT:alarm-record-link: a Huddle "record this meeting" link carried
               in the push data of journey's full-screen MEETING alarm (calendar_event_reminder only).
WHY:           Owner-approved 2026-12-18: add a Record action to the meeting alarm. The Android bridge shows a
               Record button only when the push carries recordPath + recordPackage; journey must put them there.
SUPERSEDES:    nothing.
SUPERSEDED-BY: nothing -- current.
EVIDENCE:      this file; branch claude_alarm-record-link; tests listed under "Verification".
-->
# ALARM-RECORD-LINK — journey half

## Step 0 — facts read from origin/main (012122ac)

| fact | where |
|---|---|
| `calendar_event_reminder` rows: title `📅 <event title>`, `metadata.external_event_id`, `metadata.event_start` | `supabase/functions/notification-scheduler/index.ts` ~455-468 |
| claimed rows are whole `scheduled_notifications` rows (metadata included) | `claim_due_notifications` RETURNS SETOF scheduled_notifications |
| ALARM_TYPES / alarmDeepLink | `supabase/functions/notification-delivery/index.ts:21-23` |
| alarms are never batched (one row per push) | `notification-delivery/index.ts` ~729 |
| THE alarm push: `send-push-notification` invoked with `data: {type, taskId, notificationIds, batchSize, ...single-row {notificationId, tag, deepLink}}` | `notification-delivery/index.ts` ~976-993 |
| `send-unified-notification` path never carries PUSH (deliveryChannelsFor strips PUSH) | `_shared/deadline-reminders.ts:376-379` |
| **FCM data is an ALLOW-LIST**: `fcmData` copies only title/body/type/taskId/notificationId/channel/deepLink/tag/sticky. An extra key in `data` reaches the WEB payload (spread) but NOT FCM. | `send-push-notification/index.ts:244-254` |
| `sendFcmNotification` sends `fcmData` verbatim as `message.data` | `send-push-notification/index.ts:101-129` |
| No shared Huddle base-URL constant exists; 6 call sites hardcode `https://icy-flower-0f415200f.7.azurestaticapps.net/...` | grep |

Consequence: adding keys in notification-delivery alone would NOT reach the phone. `send-push-notification`
must forward `recordPath` / `recordUrl` / `recordPackage` too (additive, only when present).

## Step 1-2 — built (commit on claude_alarm-record-link)

- `supabase/functions/_shared/meeting-record-link.ts` (new): `HUDDLE_APP_BASE_URL`, `HUDDLE_ANDROID_PACKAGE`,
  `meetingRecordLink(eventId, title, startIso)` → `{recordPath, recordUrl, recordPackage}` | null,
  `meetingRecordPushFields(row)` (empty `{}` for every type except `calendar_event_reminder`),
  `recordLinkFcmFields(data)` (copies the three keys into FCM data only when each is a non-empty string).
- `notification-delivery/index.ts`: `...meetingRecordPushFields(batchNotifications[0])` inside the single-row
  block of the alarm push `data`, after the unchanged `deepLink`.
- `send-push-notification/index.ts`: `...recordLinkFcmFields(data)` at the end of the `fcmData` allow-list, plus
  the three optional fields on the request type. Absent keys → `fcmData` byte-identical.

Push data keys added (calendar_event_reminder only):
`recordPath` = `/?meeting=<enc id>&do=record&t=<enc title>&s=<enc start>`, `recordUrl` = base + recordPath,
`recordPackage` = `com.bridgetemplate.huddle`. Title: leading "📅 " stripped, capped at 120 code points.

## Verification

- `node --experimental-strip-types --test` on `_shared/meeting-record-link.test.ts` + existing
  `send-push-notification/*.test.ts` + `notification-delivery/*.test.ts`: **35/35 pass** (new file: 17 tests).
- `npm test` (whole repo collector): **964/964 pass**, 0 fail.
- `npm run check:symbols`: 0 NEW undefined symbols (1 pre-existing baselined, unrelated).
- `mutate.sh` (all exit 0):
  - type guard `if (row?.notification_type !== MEETING_RECORD_TYPE) return {};` → `if (false) return {};`:
    **FIRED (control EQUIVALENT)** on `task_start_now payload is byte-identical`.
  - remove the FCM forward line in send-push-notification: **FIRED (control EQUIVALENT)**.
  - remove the spread in notification-delivery: **FIRED (control EQUIVALENT)**.

## Risk / not covered

- The two edge-function wiring tests read source (same approach as `sticky.test.ts`); the handlers are not
  invoked. No live push was sent.
- `send-push-notification` is shared by every caller: the forward is additive and only fires when a caller
  sets the keys, so other callers are unaffected.
- The journey-native alarm goes to TaskOS tokens (not `fcm:app:*`). The Record button appears only once the
  Android bridge reads `recordPath`/`recordPackage`; Huddle must accept `&t=`/`&s=` (tolerated as extra params otherwise).
