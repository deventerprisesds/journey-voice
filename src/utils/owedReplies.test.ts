// WHAT:       Tests for the "You still owe" section of the window briefing email: the Huddle pull
//             (fetchOwedReplies / loadOwedReplies) and both renderers.
// WHY:        owner-approved option A (2026-12-18). Two guards matter most: an empty or failed pull
//             must leave the email BYTE-IDENTICAL, and a failed pull must return null, never throw.
// EVIDENCE:   docs/qc-evidence/BUILD-owed-replies-briefing.md (run output + mutation results).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  renderBriefingBody,
  renderBriefingHtml,
  buildOwedSection,
  OWED_FOOTER,
} from '../../supabase/functions/notification-delivery/notification-body.ts';
import {
  fetchOwedReplies,
  loadOwedReplies,
} from '../../supabase/functions/_shared/digest-source-owed-replies.ts';
import { HUDDLE_OWED_REPLIES_URL_DEFAULT } from '../../supabase/functions/_shared/digest-source.ts';

const NOW = new Date('2026-12-18T16:00:00Z');

const BASE = {
  callName: 'Business Hours Start',
  context: 'Business hours start. [WINDOW:business_hours]',
  todayTasks: [{ title: 'Ship the API', start_time: '2026-12-18T15:00:00Z', status: 'TODO' }],
  upcomingTasks: [],
  meetings: [{ title: 'Standup', start_time: '2026-12-18T14:30:00Z', end_time: '2026-12-18T14:45:00Z' }],
  upcomingMeetings: [],
  window: { name: 'business_hours', start: 9, end: 17 },
  timezone: 'America/New_York',
  dateLabel: 'Friday, December 18',
};

const LEGACY = { callName: 'Custom', context: 'hello', tasks: [], timezone: 'America/New_York' };

const OWED = {
  total: 3,
  items: [
    { kind: 'email' as const, fromName: 'Jane <b>Doe</b>', fromAddress: 'jane@x.com', subject: 'Re: <script>alert(1)</script> & terms', receivedAt: '2026-12-16T15:00:00Z', drafted: true, draftWebLink: 'https://outlook.office.com/mail/drafts/id/AAA?x=1&y="2"' },
    { kind: 'chat' as const, fromName: '', fromAddress: 'bob@x.com', subject: '', receivedAt: '2026-12-18T11:00:00Z', drafted: false },
    { kind: 'email' as const, fromName: 'Evil', fromAddress: 'e@x.com', subject: 'Click', receivedAt: null, drafted: true, draftWebLink: 'javascript:alert(1)' },
  ],
};

const envOf = (vars: Record<string, string>) => ({ get: (k: string) => vars[k] });

function stubFetch(body: unknown, init: { ok?: boolean; status?: number; badJson?: boolean } = {}) {
  const seen: { url: string; init: any }[] = [];
  const impl = (async (url: any, opts: any) => {
    seen.push({ url: String(url), init: opts });
    return {
      ok: init.ok !== false,
      status: init.status ?? 200,
      json: async () => { if (init.badJson) throw new SyntaxError('Unexpected token <'); return body; },
    } as any;
  }) as unknown as typeof fetch;
  return { impl, seen };
}

describe('owed section omitted => email byte-identical', () => {
  for (const [label, owed] of [
    ['undefined', undefined],
    ['null', null],
    ['total 0, no items', { total: 0, items: [] }],
    ['items empty but total>0', { total: 4, items: [] }],
  ] as const) {
    it(`empty-omits: ${label} leaves text and HTML unchanged`, () => {
      const t0 = renderBriefingBody(BASE);
      const h0 = renderBriefingHtml(BASE);
      assert.equal(renderBriefingBody({ ...BASE, owedReplies: owed as any, now: NOW }), t0);
      assert.equal(renderBriefingHtml({ ...BASE, owedReplies: owed as any, now: NOW }), h0);
      assert.equal(renderBriefingBody({ ...LEGACY, owedReplies: owed as any, now: NOW }), renderBriefingBody(LEGACY));
      assert.ok(!t0.includes('You still owe'));
    });
  }
  it('empty-omits: buildOwedSection returns null for nothing to show', () => {
    assert.equal(buildOwedSection(null, NOW), null);
    assert.equal(buildOwedSection({ total: 0, items: [] }, NOW), null);
    assert.equal(buildOwedSection({ total: 2, items: [] }, NOW), null);
  });
});

describe('owed section renders', () => {
  it('text: heading with count, sender, quoted subject, age, chat label, footer, after the schedule', () => {
    const out = renderBriefingBody({ ...BASE, owedReplies: OWED, now: NOW });
    const base = renderBriefingBody(BASE);
    assert.ok(out.startsWith(base), 'owed section is appended after the existing content, which is unchanged');
    assert.match(out, /You still owe 3 replies:/);
    assert.match(out, /Jane <b>Doe<\/b> — "Re: <script>alert\(1\)<\/script> & terms" · waiting 2d · draft saved — send it: https:\/\/outlook/);
    assert.match(out, /bob@x\.com — Teams chat · waiting 5h/);
    // javascript: link dropped, but the draft is still mentioned
    assert.match(out, /Evil — "Click" · draft saved — send it$/m);
    assert.ok(!out.includes('javascript:'));
    assert.ok(out.endsWith(OWED_FOOTER));
  });
  it('text: legacy (no timeline) path also gets the section', () => {
    const out = renderBriefingBody({ ...LEGACY, owedReplies: OWED, now: NOW });
    assert.ok(out.startsWith(renderBriefingBody(LEGACY)));
    assert.match(out, /You still owe 3 replies:/);
  });
  it('singular and "more" line when total exceeds the capped list', () => {
    assert.equal(buildOwedSection({ total: 1, items: [OWED.items[1]] }, NOW)!.heading, 'You still owe 1 reply');
    const out = renderBriefingBody({ ...BASE, owedReplies: { total: 30, items: OWED.items }, now: NOW });
    assert.match(out, /You still owe 30 replies:/);
    assert.match(out, /…and 27 more\./);
  });
  it('HTML: every sender string escaped, section before the footer', () => {
    const html = renderBriefingHtml({ ...BASE, owedReplies: OWED, now: NOW })!;
    assert.ok(!html.includes('<script>'), 'raw script tag must not survive');
    assert.ok(!html.includes('<b>Doe</b>'), 'raw sender markup must not survive');
    assert.ok(html.includes('Jane &lt;b&gt;Doe&lt;/b&gt;'));
    assert.ok(html.includes('&quot;Re: &lt;script&gt;alert(1)&lt;/script&gt; &amp; terms&quot;'));
    assert.ok(html.includes('You still owe 3 replies'));
    assert.ok(html.includes('Teams chat'));
    assert.ok(html.indexOf('You still owe') < html.indexOf('Sent by TaskOS'));
    assert.ok(html.indexOf('Rest of today') < html.indexOf('You still owe'));
    assert.ok(html.includes(OWED_FOOTER.replace(/'/g, '&#39;')));
  });
  it('HTML: drafted item links to its draft (escaped href); non-https link is not linked', () => {
    const html = renderBriefingHtml({ ...BASE, owedReplies: OWED, now: NOW })!;
    assert.ok(html.includes('<a href="https://outlook.office.com/mail/drafts/id/AAA?x=1&amp;y=&quot;2&quot;"'));
    assert.match(html, /draft saved &mdash; send it<\/a>/);
    assert.ok(!html.includes('javascript:'));
    // the Evil item still says draft saved, unlinked
    assert.equal((html.match(/draft saved &mdash; send it/g) ?? []).length, 2);
    assert.equal((html.match(/<a href=/g) ?? []).length, 1);
  });
});

describe('fetchOwedReplies: never throws, null on any failure', () => {
  const P = { userEmail: 'owner@x.com', timeZone: 'America/New_York', proxyToken: 'tok' };
  it('happy path: POSTs the contract with x-webhook-secret and returns the list', async () => {
    const { impl, seen } = stubFetch({ ok: true, total: 3, items: OWED.items });
    const r = await fetchOwedReplies({ ...P, fetchImpl: impl });
    assert.equal(r!.total, 3);
    assert.equal(r!.items.length, 3);
    assert.equal(seen[0].url, HUDDLE_OWED_REPLIES_URL_DEFAULT);
    assert.equal(seen[0].init.method, 'POST');
    assert.equal(seen[0].init.headers['x-webhook-secret'], 'tok');
    assert.deepEqual(JSON.parse(seen[0].init.body), { caller: { entra_email: 'owner@x.com' }, timeZone: 'America/New_York' });
  });
  const failures: [string, () => typeof fetch][] = [
    ['non-200', () => stubFetch({ ok: true, total: 3, items: OWED.items }, { ok: false, status: 500 }).impl],
    ['malformed JSON', () => stubFetch(null, { badJson: true }).impl],
    ['network throw', () => (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch],
    ['ok:false body', () => stubFetch({ ok: false, total: 3, items: OWED.items }).impl],
    ['total 0', () => stubFetch({ ok: true, total: 0, items: [] }).impl],
    ['items not an array', () => stubFetch({ ok: true, total: 2, items: 'nope' }).impl],
    ['body not an object', () => stubFetch('html page').impl],
  ];
  for (const [label, mk] of failures) {
    it(`fetch-failure-null: ${label} => null`, async () => {
      assert.equal(await fetchOwedReplies({ ...P, fetchImpl: mk() }), null);
    });
  }
  it('fetch-failure-null: timeout (fetch never resolves) => null within the timeout', async () => {
    const hang = ((_u: any, _o: any) => new Promise(() => {})) as unknown as typeof fetch;
    const t0 = Date.now();
    assert.equal(await fetchOwedReplies({ ...P, fetchImpl: hang, timeoutMs: 50 }), null);
    assert.ok(Date.now() - t0 < 2000);
  });
});

describe('loadOwedReplies: gated on integration + email', () => {
  it('not integrated (no JOURNEY_PROXY_TOKEN) => null without calling Huddle', async () => {
    const { impl, seen } = stubFetch({ ok: true, total: 3, items: OWED.items });
    assert.equal(await loadOwedReplies({ userEmail: 'o@x.com', timeZone: 'UTC', env: envOf({}), fetchImpl: impl }), null);
    assert.equal(seen.length, 0);
  });
  it('no email => null without calling Huddle', async () => {
    const { impl, seen } = stubFetch({ ok: true, total: 3, items: OWED.items });
    assert.equal(await loadOwedReplies({ userEmail: null, timeZone: 'UTC', env: envOf({ JOURNEY_PROXY_TOKEN: 't' }), fetchImpl: impl }), null);
    assert.equal(seen.length, 0);
  });
  it('HUDDLE_OWED_REPLIES_URL overrides the default endpoint', async () => {
    const { impl, seen } = stubFetch({ ok: true, total: 1, items: [OWED.items[1]] });
    const r = await loadOwedReplies({
      userEmail: 'o@x.com', timeZone: 'UTC', fetchImpl: impl,
      env: envOf({ JOURNEY_PROXY_TOKEN: 't', HUDDLE_OWED_REPLIES_URL: 'https://h.example/api/public/owed-replies' }),
    });
    assert.equal(r!.total, 1);
    assert.equal(seen[0].url, 'https://h.example/api/public/owed-replies');
  });
});
