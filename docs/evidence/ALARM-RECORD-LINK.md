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
