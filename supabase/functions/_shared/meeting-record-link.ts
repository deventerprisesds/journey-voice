// WHAT:       Builds the Huddle "record this meeting" link that rides in the push data of journey's
//             full-screen MEETING alarm (calendar_event_reminder only), and forwards it into FCM data.
// WHY:        Owner-approved 2026-12-18: the meeting alarm gets a Record button. The Android bridge shows it
//             only when the push carries recordPath + recordPackage. FCM data is an allow-list
//             (send-push-notification fcmData), so the keys must be forwarded there explicitly too.
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   docs/evidence/ALARM-RECORD-LINK.md; meeting-record-link.test.ts.
//
// The link only OPENS Huddle's recorder for that meeting; it never starts recording.

// Huddle's public Static Web App origin and its Android package. Both are PUBLIC (they ship in the app),
// so they are constants, not secrets. Other call sites hardcode the same origin with an API path.
export const HUDDLE_APP_BASE_URL = 'https://icy-flower-0f415200f.7.azurestaticapps.net';
export const HUDDLE_ANDROID_PACKAGE = 'com.bridgetemplate.huddle';

// The ONLY notification type whose alarm gets a Record link.
export const MEETING_RECORD_TYPE = 'calendar_event_reminder';

const TITLE_MAX = 120;

export interface MeetingRecordLink {
  recordPath: string;
  recordUrl: string;
  recordPackage: string;
}

/** Strip the scheduler's leading "📅 " and cap at 120 characters (code points, so an emoji is never split). */
export function recordTitle(title: string | null | undefined): string {
  const t = String(title ?? '').replace(/^\u{1F4C5}\s*/u, '').trim();
  return Array.from(t).slice(0, TITLE_MAX).join('');
}

/** Pure. Null when there is no event id. Every value is URL-encoded with encodeURIComponent. */
export function meetingRecordLink(
  eventId: string | null | undefined,
  title: string | null | undefined,
  startIso: string | null | undefined,
): MeetingRecordLink | null {
  const id = typeof eventId === 'string' ? eventId.trim() : '';
  if (!id) return null;
  const recordPath =
    `/?meeting=${encodeURIComponent(id)}&do=record` +
    `&t=${encodeURIComponent(recordTitle(title))}` +
    `&s=${encodeURIComponent(String(startIso ?? ''))}`;
  return { recordPath, recordUrl: `${HUDDLE_APP_BASE_URL}${recordPath}`, recordPackage: HUDDLE_ANDROID_PACKAGE };
}

/**
 * The extra push-data keys for ONE claimed scheduled_notifications row. Empty for every type except
 * calendar_event_reminder, so spreading it leaves every other alarm/notification payload byte-identical.
 */
export function meetingRecordPushFields(row: any): Partial<MeetingRecordLink> {
  if (row?.notification_type !== MEETING_RECORD_TYPE) return {};
  const link = meetingRecordLink(row?.metadata?.external_event_id, row?.title, row?.metadata?.event_start);
  return link ?? {};
}

/** send-push-notification side: copy the three keys into FCM data only when each is a non-empty string. */
export function recordLinkFcmFields(data: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['recordPath', 'recordUrl', 'recordPackage'] as const) {
    const v = data?.[k];
    if (typeof v === 'string' && v) out[k] = v;
  }
  return out;
}
