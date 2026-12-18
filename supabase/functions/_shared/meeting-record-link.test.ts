// WHAT:       Proves the meeting-alarm Record link: URL encoding, the null case, that ONLY
//             calendar_event_reminder alarms carry the keys, and that both edge functions actually wire it.
// WHY:        Owner-approved 2026-12-18 (ACT:alarm-record-link). The Android bridge shows Record only when the
//             push carries recordPath + recordPackage; FCM data is an allow-list, so the forward is tested too.
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   docs/evidence/ALARM-RECORD-LINK.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  meetingRecordLink,
  meetingRecordPushFields,
  recordLinkFcmFields,
  recordTitle,
  HUDDLE_APP_BASE_URL,
  HUDDLE_ANDROID_PACKAGE,
} from './meeting-record-link.ts';

const qs = (path: string) => new URLSearchParams(path.replace(/^\/\?/, ''));

test('a Graph id with + / = is encoded and round-trips', () => {
  const id = 'AAMkAGI2+TG93/AAA=';
  const l = meetingRecordLink(id, '📅 Weekly sync', '2026-12-18T15:00:00Z')!;
  assert.equal(
    l.recordPath,
    '/?meeting=AAMkAGI2%2BTG93%2FAAA%3D&do=record&t=Weekly%20sync&s=2026-12-18T15%3A00%3A00Z',
  );
  assert.equal(l.recordUrl, `${HUDDLE_APP_BASE_URL}${l.recordPath}`);
  assert.equal(l.recordPackage, 'com.bridgetemplate.huddle');
  assert.equal(HUDDLE_ANDROID_PACKAGE, 'com.bridgetemplate.huddle');
  const q = qs(l.recordPath);
  assert.equal(q.get('meeting'), id);
  assert.equal(q.get('do'), 'record');
  assert.equal(q.get('s'), '2026-12-18T15:00:00Z');
});

test('a work-feed id with @ and : is encoded and round-trips', () => {
  const id = 'feed:von.ellis@enterpriseds.io:abc123';
  const l = meetingRecordLink(id, 'X', '2026-12-18T15:00:00Z')!;
  assert.ok(l.recordPath.startsWith('/?meeting=feed%3Avon.ellis%40enterpriseds.io%3Aabc123&do=record&'));
  assert.equal(qs(l.recordPath).get('meeting'), id);
});

test('a title with & # and an emoji is encoded, 📅 prefix stripped', () => {
  const l = meetingRecordLink('id1', '📅 R&D #3 review 🚀', '2026-12-18T15:00:00Z')!;
  assert.match(l.recordPath, /&t=R%26D%20%233%20review%20%F0%9F%9A%80&s=/);
  assert.equal(qs(l.recordPath).get('t'), 'R&D #3 review 🚀');
  // nothing unencoded can break out of the query
  assert.equal(qs(l.recordPath).get('do'), 'record');
  assert.equal([...qs(l.recordPath).keys()].join(','), 'meeting,do,t,s');
});

test('title is capped at 120 characters without splitting an emoji', () => {
  assert.equal(recordTitle('📅 ' + 'a'.repeat(200)).length, 120);
  const t = recordTitle('🚀'.repeat(130));
  assert.equal(Array.from(t).length, 120);
  assert.equal(t, '🚀'.repeat(120));
  assert.equal(recordTitle('Plain'), 'Plain');
  assert.equal(recordTitle(null), '');
});

test('null when there is no event id', () => {
  assert.equal(meetingRecordLink(null, 't', 's'), null);
  assert.equal(meetingRecordLink(undefined, 't', 's'), null);
  assert.equal(meetingRecordLink('', 't', 's'), null);
  assert.equal(meetingRecordLink('   ', 't', 's'), null);
});

const calendarRow = {
  id: 'n1',
  notification_type: 'calendar_event_reminder',
  title: '📅 Board meeting',
  task_id: null,
  metadata: { external_event_id: 'AAMk+1/=', event_start: '2026-12-18T15:00:00Z', event_end: 'x', calendar_id: 'c', channels: ['PUSH'] },
};

test('calendar_event_reminder rows get exactly the three keys', () => {
  const f = meetingRecordPushFields(calendarRow);
  assert.deepEqual(Object.keys(f).sort(), ['recordPackage', 'recordPath', 'recordUrl']);
  assert.equal(f.recordPackage, 'com.bridgetemplate.huddle');
  assert.equal(qs(f.recordPath!).get('meeting'), 'AAMk+1/=');
  assert.equal(qs(f.recordPath!).get('t'), 'Board meeting');
});

test('a calendar reminder with no event id gets no keys', () => {
  assert.deepEqual(meetingRecordPushFields({ ...calendarRow, metadata: { event_start: 'x' } }), {});
  assert.deepEqual(meetingRecordPushFields({ ...calendarRow, metadata: null }), {});
});

// Mirrors the single-row alarm data object notification-delivery builds; the spread must change nothing
// for any other type, even when that row happens to carry an external_event_id.
for (const type of ['task_start_now', 'task_start_reminder', 'deadline_reminder', 'due_reminder', 'overdue_reminder', 'batched_reminders']) {
  test(`${type} payload is byte-identical`, () => {
    const row = { ...calendarRow, notification_type: type, task_id: 't1' };
    const base = { type, taskId: 't1', notificationIds: ['n1'], batchSize: 1, notificationId: 'n1', tag: 'n-n1', deepLink: '/calendar?task=t1' };
    assert.equal(JSON.stringify({ ...base, ...meetingRecordPushFields(row) }), JSON.stringify(base));
  });
}

test('FCM forward copies only non-empty string record keys', () => {
  assert.deepEqual(recordLinkFcmFields(undefined), {});
  assert.deepEqual(recordLinkFcmFields({ type: 'task_start_now', taskId: 't1' }), {});
  assert.deepEqual(recordLinkFcmFields({ recordPath: '', recordUrl: 5, recordPackage: null }), {});
  const f = meetingRecordPushFields(calendarRow);
  assert.deepEqual(recordLinkFcmFields({ type: 'calendar_event_reminder', ...f, other: 'x' }), f);
});

// The two edge functions are Deno.serve handlers with network side effects, so (like sticky.test.ts)
// these read their source to prove the wiring exists where the payload is built.
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('notification-delivery spreads meetingRecordPushFields into the single-row alarm push data', () => {
  const src = read('../notification-delivery/index.ts');
  const start = src.indexOf("supabaseClient.functions.invoke('send-push-notification', {\n            body: {\n              userId: userId,");
  assert.ok(start > 0, 'alarm push invoke not found');
  const block = src.slice(start, src.indexOf('if (pushError)', start));
  assert.match(block, /batchNotifications\.length === 1 \? \{[\s\S]*deepLink: alarmDeepLink\(batchNotifications\[0\]\.task_id\),[\s\S]*\.\.\.meetingRecordPushFields\(batchNotifications\[0\]\),[\s\S]*\} : \{\}\)/);
});

test('send-push-notification forwards the record keys into FCM data', () => {
  const src = read('../send-push-notification/index.ts');
  const start = src.indexOf('const fcmData: Record<string, string> = {');
  const block = start < 0 ? '' : src.slice(start, src.indexOf('};', start));
  assert.ok(block, 'fcmData object not found');
  assert.match(block, /\.\.\.recordLinkFcmFields\(data/);
});
