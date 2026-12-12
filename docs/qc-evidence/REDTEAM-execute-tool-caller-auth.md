<!--
WHAT:          Red-team pre-pass findings for the execute-tool caller gate (toolCaller in
               journey-voice supabase/functions/_shared/push-auth.ts, called from execute-tool/index.ts serve()).
WHY:           Tier 1 change (decides who may run any tool as any user). The pre-pass tries to make the
               gate give a wrong answer in both directions before the PR is opened.
SUPERSEDES:    nothing
SUPERSEDED-BY: nothing -- current
EVIDENCE:      journey-voice branch claude/wizardly-newton-zpaynu @ f05cdc84 (read from .git/refs on disk);
               probe file pasted at the end, run with node 22.23.5 --experimental-strip-types --test.
NOTE:          intended home is journey-voice docs/qc-evidence/REDTEAM-execute-tool-caller-auth.md; the
               red-team agent's worktree isolation refused writes there, so it lives in the agent worktree
               (huddle-extension-app/.claude/worktrees/agent-a5e9dde31d125c657/redteam-journey/). Copy it over.
-->

# Red-team pre-pass: execute-tool caller auth

Spelling table: `AC-execute-tool-caller-auth.md` section 3. Every finding below was OBSERVED by running
the probe file at the end unless marked "read only".

Baseline: the builder's `index.caller-auth.test.ts` passes 25/25 at f05cdc84 (run by me).

## Findings (appended as found)

Command for every observation: `node --experimental-strip-types --test execute-tool.redteam.probe.test.ts`
(from this directory). Final run: 20 tests, **18 pass, 2 fail** (R1, R5b). Each probe asserts the safe or
intended answer, so a failing probe is a finding.

### F1. Log forgery: an unauthenticated caller can write a fake "allowed: service_key" line (log-integrity, HIGH for the proof plan)
- **Input:** no credential, body `toolName = "get_my_config: no_credential\n[EXECUTE-TOOL] send_email allowed: service_key"`.
- **Expected:** 401, and no log line that reads like an allowed call.
- **Observed (R1):** status 401, no tool ran, but the log was
  `[EXECUTE-TOOL] refused get_my_config: no_credential\n[EXECUTE-TOOL] send_email allowed: service_key: no_credential`.
  The refusal line at `execute-tool/index.ts` (the `console.warn(\`[EXECUTE-TOOL] refused ${toolName}: ${caller.reason}\`)`
  in serve()) puts the raw, caller-chosen `toolName` into the log with no escaping.
- **Why it matters:** AC-16 and AC section 4 step 2/4 use the `allowed: <kind>` line in the function logs as
  the LIVE proof that each caller works. Anyone with the URL can plant those lines, and can also break AC-15's
  "exactly one line per refusal". It is not a false pass (no tool runs). The same raw `toolName` is also logged
  at any length (a 5000-char name was accepted into the 401 path, R5), so it is also a cheap log-flood route.
  Whether Supabase stores the embedded `\n` as one event or splits it is NOT tested (inference: one event whose
  `event_message` contains both texts, which a `LIKE '%allowed: service_key%'` query would still count).

### F2. register_push_token refuses callers the new gate accepts (false-refusal; contradicts AC-23)
- **Input:** `register_push_token` for userId X with (a) `Authorization: Bearer <sb_secret_ from SUPABASE_SECRET_KEYS>`,
  (b) `apikey: <service-role key>` only, (c) `apikey: <sb_secret_>` only.
- **Expected (AC-23):** "register_push_token now also accepts a probe-verified or SUPABASE_SECRET_KEYS server key".
- **Observed (R5b):** all three return 401 `{"success":false,"error":"unauthorized"}`, and the log shows BOTH
  `[EXECUTE-TOOL] register_push_token allowed: service_key` and then
  `[EXECUTE-TOOL] register_push_token refused: caller is neither service role nor this user`.
  Cause (read): the old second check `mintCaller(req, supabase, userId, SUPABASE_SERVICE_KEY)` is still in serve()
  after the new gate; mintCaller reads only the Bearer and only the byte-equal legacy key.
- **Impact today:** none for huddle-proxy (sends `Bearer <service-role key>`, still 200: R5b "Bearer SK" reached
  the tool). It bites after the legacy-key retirement (AC G6, end of 2026) or any caller that moves to `apikey`.
  It also makes the "allowed" log line wrong for these calls (an "allowed" line followed by a 401).

### F3. Signed-in user can choose the email recipient via `context.userProfile` (note, pre-existing G5, confirmed)
- **Input:** `Bearer <X's own token>`, `{toolName:'send_email', userId:X, args:{subject:'Test-s'}, context:{userProfile:{email:'victim@example.test'}}}`.
- **Observed (R10b):** 200 `{"success":true,"message":"Email sent successfully to victim@example.test"}`; the
  outbound `send-unified-notification` invoke carried `userId: X, userProfile.email: victim@example.test`.
  Read: `execute-tool/index.ts:415` passes `context.userProfile` through; `sendEmail` (:2233) only looks up the
  profile when none is supplied; `send-unified-notification/index.ts:631-632` uses the supplied profile whenever
  it has an email or phone. Same pass-through for Slack/Outlook/Google/calendar (:419-430).
- **Meaning:** the gate correctly binds the ACTING user to the token, but the DESTINATION is still body-chosen.
  Any account that can sign in can use the project as an email relay with a body it writes. Out of this gate's
  scope as the AC states (G5); recording that it is real, not "probably".

### F4. Error paths before the gate echo exception text to unauthenticated callers (note, low)
- **Observed (R4c, R6):** bad JSON -> 500 `{"success":false,"error":"Unexpected token 'o', \"not json {\" is not valid JSON"}`;
  body `null` -> 500 `Cannot destructure property 'toolName' of 'body' as it is null.`; `GET /` and
  `GET /definitions/` -> 500 `Unexpected end of JSON input`; HEAD -> 500. No tool ran in any of them.
  The echoed text is the caller's own input or a fixed runtime message, so nothing secret is exposed today.
- **R8 (synthetic):** I made reading `client.auth` throw (a getter outside toolCaller's try). Result: 500 with the
  thrown message in the BODY (`boom-in-auth-getter Bearer jwt-of-x`) and no tool. So any future exception whose
  message carries a header value would be echoed to the caller and logged by the outer `console.error`. Not
  reachable with the real supabase-js today (inference: `auth` is a plain property).
- **R11:** an unauthenticated caller gets 400 for a missing userId and 401 once it is present, because the
  400 check runs before the gate. Shape oracle only, no side effect.

### F5. Over-acceptance that needs the real key (note, harmless)
- **R3:** `apikey: SK<U+00A0>`, `apikey: <U+00A0>SK`, `Bearer<U+00A0>SK`, `Bearer SK<U+00A0>` all 200, because
  `String.trim()` and the `\s` in `bearerToken`'s regex include NBSP. U+FEFF and U+200B cannot be put in a
  header at all (Headers throws "Cannot convert argument to a ByteString"). Needs the secret, so not a false pass.
- **R3b:** `serverKeys(' k ', '{"a":" s "}')` -> `["k","s"]` (env whitespace trimmed, as intended).

### F6. Combined / duplicated headers (note)
- **R2 (by design D1):** `Bearer junk + apikey SK`, `Bearer <Z's token> + apikey SK` (userId X), and
  `Basic abc + apikey SS` all 200 as `service_key`. A server key on `apikey` wins over any Authorization.
- **R2c:** two `Authorization: Bearer SK` headers -> 401; `apikey: SK` twice -> 401; `apikey junk` + `apikey SK`
  -> 401 (Headers.get joins with ", "). Safe direction; a false refusal only if some proxy duplicates the header
  (none of the C5-C9 callers do, read).

### F7. Methods (note)
- **R6:** PUT, PATCH and DELETE are treated exactly like POST: 401 without a credential, 200 and the tool runs
  with `Bearer SK`. Not a bypass (the gate still applies). `GET /definitions?apikey=1` -> 200 catalog (open by AC-12).
- **R7:** OPTIONS -> 200, null body, zero ops (no DB, no getUser).

### Held up (no finding)
- **R4 duplicate JSON keys:** `{"userId":Z,...,"userId":X}` with X's token -> 200 and every DB filter was
  `user_id = X`; reversed order (last is Z) -> 401, no tool. Gate and tool use the same binding.
- **R4b:** `__proto__:{userId}`, `userId:{toString:X}`, `constructor.prototype.userId` -> 400 for every caller, no tool.
- **R5:** toolName `''`, `' '`, `__proto__`, `constructor`, `toString`, `register_push_token`, 5000 chars,
  `GET_MY_CONFIG` with no credential -> all 400/401, no tool.
- **R8b:** getUser returning the right id WITH an error, an array id, `{data:null}`, or `undefined` -> 401.
- **R9:** across 6 token values x 3 header shapes x 4 bodies (incl. send_email and bad JSON), no log text
  contained the bearer or apikey value.
- **R10:** X's token with `args.user_id: Z` / `context.userId: Z` / `args.task_id` of Z's task, on
  get_my_config, delete_task and update_task -> every DB filter was `user_id = X` (read: every `.eq('id', args.task_id)`
  in execute-tool/index.ts at :990, :1053, :1167, :1210, :1241, :1332, :1749 is paired with `.eq('user_id', userId)`).
- **R10c:** `context: null` from an allowed caller -> 500 `Cannot read properties of null (reading 'interface')`
  (index.ts:335 runs before executeToolCall's try). Robustness only.

### Caller table re-check (read only, C5-C9)
| caller | headers in source | gate result |
|---|---|---|
| C5 huddle-proxy/index.ts:197-204 | `apikey` + `Authorization: Bearer` = SUPABASE_SERVICE_ROLE_KEY | service_key |
| C6 hybrid-assistant-api/index.ts:294-299 | `Authorization: Bearer ${supabaseServiceKey}` | service_key |
| C7 conversation-relay-handler/index.ts:103-105 | supabase-js service-role client `functions.invoke` | service_key (inference: supabase-js sends the client key as Bearer and apikey) |
| C8 _shared/tool-executor.ts:45-49, :88-92 | `Authorization: Bearer ${context.supabaseServiceKey}` | service_key |
| C9 cloudflare/src/TwilioCallSession.ts:1773-1779 | `Authorization: Bearer ${env.SUPABASE_SERVICE_KEY}`, no apikey | passes ONLY if that secret is byte-equal to the legacy key or listed in SUPABASE_SECRET_KEYS. **Not testable here.** |
| C1-C4 web `supabase.functions.invoke` | session token + anon apikey | owner_jwt (R2b: 200) |

### Not tested (blocked)
- Whether the Supabase edge runtime actually populates `SUPABASE_SECRET_KEYS` (the AC-3 path) and its real JSON
  shape; the harness sets it by hand. The AC's probe path (AC-4/5/11/27/28) is NOT implemented in f05cdc84,
  so a working server key that is in neither env var is refused (relevant to C9 only).
- The format of `CF_SUPABASE_SERVICE_KEY` (C9), live.
- Real `auth.getUser` behaviour on expired / other-project / `alg:none` tokens (harness stub only).
- How Supabase log ingestion stores a console line with an embedded newline (F1).
- Timing side channels (constant-time compare read, not measured).

- (read) `index.ts:2130` `.update(...).eq('id', task.id)` has no user_id filter, but `task` comes from `createdTasks` (rows this same parse_and_create call inserted for `userId`, :1883-1959), so it cannot reach another user's row.

## Probe file (full contents): execute-tool.redteam.probe.test.ts

```ts
// WHAT: red-team probes against journey-voice execute-tool's caller gate (toolCaller), real handler.
// WHY:  Tier 1 pre-pass: try to make the gate allow an unauthorized caller or refuse a legitimate one.
//       Each test asserts the SAFE/INTENDED answer; a failing test is a finding. `obs()` lines print
//       what was observed so the record can quote them.
// SUPERSEDES: nothing. SUPERSEDED-BY: nothing -- current.
// EVIDENCE: REDTEAM-execute-tool-caller-auth.md (same directory).
// RUN: node --experimental-strip-types --test <this file>   (imports the journey-voice checkout by absolute path)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENV, setDb, loadHandler, post, jwtUsers, ops, captureConsole } from '/home/user/journey-voice/docs/qc-evidence/probes/harness.ts';

const X = '11111111-1111-4111-8111-111111111111';
const Z = '33333333-3333-4333-8333-333333333333';
const ANON = 'public-anon-key';
const SK = ENV.SUPABASE_SERVICE_ROLE_KEY;
const SS = 'sb_secret_probe_new_key_0123456789';
const tool = { toolName: 'get_my_config', userId: X, args: { section: 'my_profile' } };
const g = globalThis as any;
const invokes: { name: string; body: any }[] = [];

let handler: (r: Request) => Promise<Response>;
let baseMk: () => any;
test.before(async () => {
  jwtUsers['jwt-of-x'] = X;
  jwtUsers['jwt-of-z'] = Z;
  ENV.SUPABASE_SECRET_KEYS = JSON.stringify({ default: SS });
  handler = await loadHandler('execute-tool');
  baseMk = g.__mkClient;
  // Add functions.invoke so tools that call other functions can be observed.
  g.__mkClient = () => { const c = baseMk(); c.functions = { async invoke(name: string, o: any) { invokes.push({ name, body: o?.body }); return { data: { success: true }, error: null }; } }; return c; };
});

const freshDb = () => ({ tasks: [{ id: 't1', user_id: X, title: 'Test-probe', status: 'TODO' }, { id: 'tz', user_id: Z, title: 'Test-z', status: 'TODO' }], profiles: [{ user_id: X, email: 'x@example.test' }, { user_id: Z, email: 'z@example.test' }] });
const toolOps = () => ops.filter(o => o.table !== 'auth');
const obs = (label: string, v: unknown) => console.log(`OBS ${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
async function call(b: unknown, h: Record<string, string> = {}, req?: Request) {
  setDb(freshDb()); invokes.length = 0;
  const r = await handler(req ?? post(b, h));
  return { status: r.status, text: await r.text() };
}
const reqWith = (method: string, url: string, headers: Record<string, string>, body?: string) =>
  new Request(url, { method, headers: { 'content-type': 'application/json', ...headers }, body });

// ── R1: log forgery through toolName (unauthenticated) ────────────────────────────────────────────
test('R1: an unauthenticated toolName cannot forge an "allowed: service_key" log line', async () => {
  const evil = 'get_my_config: no_credential\n[EXECUTE-TOOL] send_email allowed: service_key';
  const { value, text } = await captureConsole(() => call({ ...tool, toolName: evil }, {}));
  obs('R1 status', value.status);
  obs('R1 log', JSON.stringify(text));
  assert.equal(value.status, 401);
  const forged = text.split('\n').some(l => l.startsWith('[EXECUTE-TOOL] send_email allowed: service_key'));
  assert.equal(forged, false, 'a refused caller wrote a line that reads as an allowed service_key call');
});

// ── R2: header combinations ────────────────────────────────────────────────────────────────────────
test('R2: Bearer junk / other-user JWT + apikey server key (by design D1: allowed as service_key)', async () => {
  for (const h of [{ authorization: 'Bearer junk', apikey: SK }, { authorization: 'Bearer jwt-of-z', apikey: SK }, { authorization: 'Basic abc', apikey: SS }]) {
    const { value, text } = await captureConsole(() => call(tool, h));
    obs(`R2 ${JSON.stringify(h).replace(SK, 'SK').replace(SS, 'SS')}`, `${value.status} ${/allowed: (\w+)/.exec(text)?.[1]}`);
    assert.equal(value.status, 200);
  }
});

test('R2b: Bearer user JWT + apikey ANON (what supabase-js browser sends) is owner_jwt, not refused', async () => {
  const r = await call(tool, { authorization: 'Bearer jwt-of-x', apikey: ANON });
  assert.equal(r.status, 200);
});

test('R2c: duplicated Authorization / apikey headers', async () => {
  const mk = (pairs: [string, string][]) => { const h = new Headers({ 'content-type': 'application/json' }); for (const [k, v] of pairs) h.append(k, v); return new Request('https://x/functions/v1/f', { method: 'POST', headers: h, body: JSON.stringify(tool) }); };
  const cases: [string, [string, string][], number][] = [
    ['two Bearer SK', [['authorization', `Bearer ${SK}`], ['authorization', `Bearer ${SK}`]], -1],
    ['apikey junk + apikey SK', [['apikey', 'junk'], ['apikey', SK]], 401],
    ['apikey SK + apikey SK', [['apikey', SK], ['apikey', SK]], -1],
  ];
  for (const [label, pairs, want] of cases) {
    const r = await call(null, {}, mk(pairs));
    obs(`R2c ${label}`, r.status);
    if (want > 0) assert.equal(r.status, want, label);
  }
});

// ── R3: unicode / whitespace around keys ───────────────────────────────────────────────────────────
test('R3: unicode whitespace around a server key (needs the real key; over-acceptance only)', async () => {
  const cases: [string, Record<string, string>][] = [
    ['apikey SK+NBSP', { apikey: `${SK} ` }],
    ['apikey NBSP+SK', { apikey: ` ${SK}` }],
    ['Bearer NBSP SK', { authorization: `Bearer ${SK}` }],
    ['Bearer SK+NBSP', { authorization: `Bearer ${SK} ` }],
    ['apikey SK+FEFF', { apikey: `${SK}﻿` }],
    ['apikey SK+ZWSP', { apikey: `${SK}​` }],
  ];
  for (const [label, h] of cases) {
    try { const r = await call(tool, h); obs(`R3 ${label}`, r.status); }
    catch (e) { obs(`R3 ${label}`, `Headers threw: ${(e as Error).message}`); }
  }
});

test('R3b: a configured key with surrounding whitespace in env still matches the trimmed header', async () => {
  const { serverKeys } = await import('/home/user/journey-voice/supabase/functions/_shared/push-auth.ts');
  obs('R3b serverKeys(" k ", {"a":" s "})', serverKeys(' k ', '{"a":" s "}'));
  assert.deepEqual(serverKeys(' k ', '{"a":" s "}'), ['k', 's']);
});

// ── R4: JSON body tricks ───────────────────────────────────────────────────────────────────────────
test('R4: duplicate userId keys -- gate and tool see the same (last) value', async () => {
  // jwt of X; first userId Z, last X -> JSON.parse keeps X; the gate passes and the tool must act for X only.
  const raw = `{"toolName":"get_my_config","userId":"${Z}","args":{"section":"my_profile"},"userId":"${X}"}`;
  const r = await call(raw, { authorization: 'Bearer jwt-of-x' });
  const userFilters = toolOps().flatMap(o => o.filters.filter(f => f[1] === 'user_id').map(f => f[2]));
  obs('R4 dup status', r.status); obs('R4 dup user_id filters', [...new Set(userFilters)]);
  assert.equal(r.status, 200);
  assert.ok(userFilters.length > 0 && userFilters.every(u => u === X), 'tool acted only for X (and did read)');
  // reverse order: last is Z -> refused
  const raw2 = `{"toolName":"get_my_config","userId":"${X}","args":{"section":"my_profile"},"userId":"${Z}"}`;
  const r2 = await call(raw2, { authorization: 'Bearer jwt-of-x' });
  assert.equal(r2.status, 401);
  assert.deepEqual(toolOps(), []);
});

test('R4b: __proto__ / constructor / String-object userId never reach a tool', async () => {
  const raws = [
    `{"toolName":"get_tasks","__proto__":{"userId":"${X}"}}`,
    `{"toolName":"get_tasks","userId":{"toString":"${X}"}}`,
    `{"toolName":"get_tasks","constructor":{"prototype":{"userId":"${X}"}}}`,
  ];
  for (const raw of raws) {
    for (const h of [{}, { authorization: 'Bearer jwt-of-x' }, { authorization: `Bearer ${SK}` }]) {
      const r = await call(raw, h);
      obs(`R4b ${raw.slice(25, 50)} ${Object.keys(h).length ? 'cred' : 'none'}`, r.status);
      assert.equal(r.status, 400);
      assert.deepEqual(toolOps(), []);
    }
  }
});

test('R4c: non-object bodies and bad JSON before the gate (unauthenticated)', async () => {
  for (const raw of ['null', '[]', '"str"', '7', 'not json {', `{"toolName":"x","userId":"${X}"`]) {
    const { value, text } = await captureConsole(() => call(raw, {}));
    obs(`R4c ${JSON.stringify(raw)}`, `${value.status} ${value.text}`);
    assert.ok(value.status === 400 || value.status === 401 || value.status === 500);
    assert.deepEqual(toolOps(), []);
    void text;
  }
});

// ── R5: toolName edge values ───────────────────────────────────────────────────────────────────────
test('R5: toolName edge values with no credential are all refused or 400, never run', async () => {
  for (const toolName of ['', ' ', '__proto__', 'constructor', 'toString', 'register_push_token', 'x'.repeat(5000), 'GET_MY_CONFIG']) {
    const r = await call({ ...tool, toolName }, {});
    assert.ok(r.status === 400 || r.status === 401, `${toolName.slice(0, 20)} -> ${r.status}`);
    assert.deepEqual(toolOps(), []);
  }
});

test('R5b: register_push_token with a server key the gate accepts but mintCaller does not (AC-23)', async () => {
  const body = { toolName: 'register_push_token', userId: X, args: { token: 'fcm:abc', platform: 'android' } };
  for (const [label, h] of [['Bearer SK', { authorization: `Bearer ${SK}` }], ['Bearer SS', { authorization: `Bearer ${SS}` }], ['apikey SK', { apikey: SK }], ['apikey SS', { apikey: SS }]] as const) {
    const { value, text } = await captureConsole(() => call(body, h));
    obs(`R5b ${label}`, `${value.status} ${value.text.slice(0, 60)} | ${text.split('\n').filter(l => l.includes('register_push_token')).join(' / ')}`);
  }
  // AC-23 says register_push_token "now also accepts" a SUPABASE_SECRET_KEYS server key.
  const r = await call(body, { authorization: `Bearer ${SS}` });
  assert.notEqual(r.status, 401, 'AC-23: sb_secret_ key accepted by the gate is refused by the register_push_token second check');
});

// ── R6: HTTP methods ───────────────────────────────────────────────────────────────────────────────
test('R6: methods other than POST/GET/OPTIONS', async () => {
  for (const m of ['PUT', 'PATCH', 'DELETE']) {
    const none = await call(null, {}, reqWith(m, 'https://x/functions/v1/execute-tool', {}, JSON.stringify(tool)));
    const sk = await call(null, {}, reqWith(m, 'https://x/functions/v1/execute-tool', { authorization: `Bearer ${SK}` }, JSON.stringify(tool)));
    obs(`R6 ${m}`, `none=${none.status} SK=${sk.status}`);
    assert.equal(none.status, 401, `${m} without credential`);
  }
  for (const [label, url] of [['GET /', 'https://x/functions/v1/execute-tool'], ['GET /definitions/', 'https://x/functions/v1/execute-tool/definitions/'], ['GET /definitions?x', 'https://x/functions/v1/execute-tool/definitions?apikey=1']]) {
    const r = await call(null, {}, new Request(url, { method: 'GET' }));
    obs(`R6 ${label}`, `${r.status} ${r.text.slice(0, 80)}`);
    assert.deepEqual(toolOps(), []);
  }
  const head = await call(null, {}, new Request('https://x/functions/v1/execute-tool', { method: 'HEAD' }));
  obs('R6 HEAD', head.status);
  assert.deepEqual(toolOps(), []);
});

test('R7: OPTIONS preflight runs nothing and needs no credential', async () => {
  const r = await call(null, {}, new Request('https://x/functions/v1/execute-tool', { method: 'OPTIONS', headers: { 'access-control-request-method': 'POST' } }));
  obs('R7 OPTIONS', r.status);
  assert.equal(r.status, 200);
  assert.deepEqual(ops, []);
});

// ── R8: exceptions inside / around the gate ───────────────────────────────────────────────────────
test('R8: an exception thrown while the gate reads the client lands in the outer catch, no tool', async () => {
  const saved = g.__mkClient;
  g.__mkClient = () => { const c = saved(); Object.defineProperty(c, 'auth', { get() { throw new Error('boom-in-auth-getter Bearer jwt-of-x'); } }); return c; };
  try {
    const { value, text } = await captureConsole(() => call(tool, { authorization: 'Bearer jwt-of-x' }));
    obs('R8 status/body', `${value.status} ${value.text}`);
    obs('R8 log', JSON.stringify(text.slice(0, 200)));
    assert.notEqual(value.status, 200);
    assert.deepEqual(toolOps(), []);
  } finally { g.__mkClient = saved; }
});

test('R8b: getUser returning a matching id WITH an error is refused; id of wrong type refused', async () => {
  const saved = g.__mkClient;
  for (const ret of [{ data: { user: { id: X } }, error: { message: 'expired' } }, { data: { user: { id: [X] } }, error: null }, { data: null, error: null }, undefined]) {
    g.__mkClient = () => { const c = saved(); c.auth = { async getUser() { return ret; } }; return c; };
    try {
      const r = await call(tool, { authorization: 'Bearer anything' });
      obs(`R8b ${JSON.stringify(ret)}`, r.status);
      assert.equal(r.status, 401);
      assert.deepEqual(toolOps(), []);
    } finally { g.__mkClient = saved; }
  }
});

// ── R9: tokens in logs ─────────────────────────────────────────────────────────────────────────────
test('R9: no log line, on any path, contains the bearer or apikey value', async () => {
  const toks = ['jwt-of-x', 'jwt-of-z', SK, SS, 'forged-token-value-123', ANON];
  for (const t of toks) {
    for (const h of [{ authorization: `Bearer ${t}` }, { apikey: t }, { authorization: `Bearer ${t}`, apikey: t }]) {
      for (const b of [tool, { ...tool, userId: Z }, { ...tool, toolName: 'send_email', args: { subject: 's', body: 'b' } }, 'not json']) {
        const { text } = await captureConsole(() => call(b, h));
        assert.ok(!text.includes(t), `token ${t.slice(0, 6)} appeared in log for ${JSON.stringify(h).slice(0, 30)}`);
      }
    }
  }
});

// ── R10: who the tool acts for ────────────────────────────────────────────────────────────────────
test('R10: owner_jwt X with args.user_id / context.userId = Z never touches Z rows', async () => {
  for (const toolName of ['get_my_config', 'delete_task', 'update_task']) {
    const r = await call({ toolName, userId: X, args: { user_id: Z, task_id: 'tz', title: 'Test-hijack', section: 'my_profile' }, context: { interface: 'chat', userId: Z } }, { authorization: 'Bearer jwt-of-x' });
    const db = toolOps().flatMap(o => o.filters.filter(f => f[1] === 'user_id').map(f => f[2]));
    obs(`R10 ${toolName}`, `${r.status} user_id filters=${JSON.stringify([...new Set(db)])}`);
    assert.ok(db.length > 0 && db.every(u => u === X), `${toolName} filtered on a user other than X (or read nothing)`);
  }
});

test('R10b: owner_jwt X supplying context.userProfile chooses the email recipient (G5, observe)', async () => {
  const r = await call({ toolName: 'send_email', userId: X, args: { subject: 'Test-s', body: 'b' }, context: { interface: 'chat', userProfile: { email: 'victim@example.test' } } }, { authorization: 'Bearer jwt-of-x' });
  obs('R10b status/body', `${r.status} ${r.text}`);
  obs('R10b invoke', invokes.map(i => ({ name: i.name, userId: i.body?.userId, email: i.body?.userProfile?.email })));
});

test('R10c: context: null from an allowed caller', async () => {
  const r = await call({ ...tool, context: null }, { authorization: `Bearer ${SK}` });
  obs('R10c', `${r.status} ${r.text}`);
});

// ── R11: refusal-before-validation oracle ─────────────────────────────────────────────────────────
test('R11: unauthenticated caller can distinguish 400 (shape) from 401 (auth) -- observe', async () => {
  const a = await call({ toolName: 'get_tasks' }, {});
  const b = await call({ toolName: 'get_tasks', userId: X }, {});
  obs('R11', `missing userId=${a.status} with userId=${b.status}`);
});
```
