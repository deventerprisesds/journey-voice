// WHAT: runs the REAL execute-tool handler (remote imports stubbed by the probe harness) and checks
//       WHO may call ANY tool: one of this project's server keys, or the signed-in user's own token for
//       exactly the body's `userId`. Everything else gets 401 and no tool runs.
// WHY:  execute-tool is verify_jwt=false, takes `userId` from the body and runs a service-role client,
//       so before this gate anyone holding the public URL could send email, place calls or delete
//       tasks as any user (found 2026-12-12 while building the EDS MCP hub; the nexus-hub repo's
//       cross-app bridge architecture note, section 10, had flagged it as wide open).
// SUPERSEDES: nothing. SUPERSEDED-BY: nothing -- current.
// EVIDENCE: docs/qc-evidence/AC-execute-tool-caller-auth.md (AC-1..AC-28, spelling rows S-1..S-26)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENV, setDb, loadHandler, post, jwtUsers, ops, captureConsole } from '../../../docs/qc-evidence/probes/harness.ts';

const X = '11111111-1111-4111-8111-111111111111';
const Z = '33333333-3333-4333-8333-333333333333';
const A = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'; // has letters, so a case change is a real difference
const ANON_KEY = 'public-anon-key';
const SK = ENV.SUPABASE_SERVICE_ROLE_KEY;
const SS = 'sb_secret_probe_new_key_0123456789';
const PUB = 'sb_publishable_probe_key_0123456789';
const tool = { toolName: 'get_my_config', userId: X, args: { section: 'my_profile' } };

let handler: (r: Request) => Promise<Response>;
test.before(async () => {
  jwtUsers['jwt-of-x'] = X;
  jwtUsers['jwt-of-z'] = Z;
  jwtUsers['jwt-of-a'] = A;
  ENV.SUPABASE_SECRET_KEYS = JSON.stringify({ default: SS });
  handler = await loadHandler('execute-tool');
});

const freshDb = () => ({ tasks: [{ id: 't1', user_id: X, title: 'Test-probe', status: 'TODO' }] });
const toolOps = () => ops.filter(o => o.table !== 'auth');
const getUsers = () => ops.filter(o => o.table === 'auth' && o.kind === 'getUser').length;
async function call(b: unknown, h: Record<string, string>, req?: Request) {
  setDb(freshDb());
  const r = await handler(req ?? post(b, h));
  return { status: r.status, text: await r.text(), cors: r.headers.get('access-control-allow-origin') };
}
function assertRefused(r: { status: number; text: string; cors: string | null }, label: string) {
  assert.equal(r.status, 401, label);
  assert.equal(r.text, '{"success":false,"error":"unauthorized"}', label);
  assert.ok(r.cors, `CORS header present: ${label}`);
  assert.deepEqual(toolOps(), [], `no tool ran: ${label}`);
}

// ── ALLOW ──────────────────────────────────────────────────────────────────────────────────────────
test('AC-1/S-1/AC-26: byte-equal service-role key as Bearer runs the tool with zero auth lookups', async () => {
  const r = await call(tool, { authorization: `Bearer ${SK}`, apikey: ANON_KEY });
  assert.equal(r.status, 200);
  assert.ok(toolOps().length > 0, 'tool read ran');
  assert.equal(getUsers(), 0);
});

test('S-2/S-3: scheme case and surrounding whitespace are accepted', async () => {
  for (const a of [`bearer ${SK}`, `BEARER ${SK}`, `Bearer  ${SK}`, `Bearer\t${SK}`, `  Bearer ${SK}  `]) {
    const r = await call(tool, { authorization: a });
    assert.equal(r.status, 200, JSON.stringify(a));
  }
});

test('AC-2/S-14: the user\'s own token for exactly userId runs the tool, with one getUser', async () => {
  const r = await call(tool, { authorization: 'Bearer jwt-of-x', apikey: ANON_KEY });
  assert.equal(r.status, 200);
  assert.ok(toolOps().length > 0);
  assert.equal(getUsers(), 1);
});

test('AC-3/S-16: a new sb_secret_ key from SUPABASE_SECRET_KEYS is accepted as Bearer, no lookups', async () => {
  const r = await call(tool, { authorization: `Bearer ${SS}` });
  assert.equal(r.status, 200);
  assert.equal(getUsers(), 0);
});

test('S-11 (D1): a server key on the apikey header is accepted, through the server-key check only', async () => {
  for (const k of [SK, SS]) {
    const r = await call(tool, { apikey: k });
    assert.equal(r.status, 200, k.slice(0, 6));
  }
});

test('S-21: a server-key caller may act for any user (the server chose the user)', async () => {
  const r = await call({ ...tool, userId: Z }, { authorization: `Bearer ${SK}` });
  assert.equal(r.status, 200);
});

// ── REFUSE ─────────────────────────────────────────────────────────────────────────────────────────
test('AC-7/S-7: no credential, or an empty bearer, is refused', async () => {
  for (const h of [{}, { apikey: ANON_KEY }, { authorization: '' }, { authorization: 'Bearer' }, { authorization: 'Bearer ' }]) {
    assertRefused(await call(tool, h as Record<string, string>), JSON.stringify(h));
  }
});

test('AC-8/S-13/S-15: the anon key and a publishable key are refused, as Bearer or apikey', async () => {
  for (const h of [{ authorization: `Bearer ${ANON_KEY}` }, { authorization: `Bearer ${PUB}` }, { apikey: PUB }]) {
    assertRefused(await call(tool, h), JSON.stringify(h));
  }
});

test('AC-9/S-14: another user\'s token is refused for this userId', async () => {
  assertRefused(await call(tool, { authorization: 'Bearer jwt-of-z', apikey: ANON_KEY }), 'jwt-of-z');
});

test('AC-10/S-12: a forged, expired or unknown token is refused (getUser says invalid)', async () => {
  for (const t of ['forged.jwt.sig', 'eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.']) {
    assertRefused(await call(tool, { authorization: `Bearer ${t}` }), t);
  }
});

test('S-4/S-5/S-6/S-8/S-9: malformed Authorization spellings are refused', async () => {
  const cases = [`Bearer${SK}`, SK, `Basic ${SK}`, `Token ${SK}`, `Bearer a b`, `Bearer jwt-of-z, Bearer ${SK}`];
  for (const a of cases) assertRefused(await call(tool, { authorization: a }), JSON.stringify(a));
});

test('S-10: a user token on the apikey header is not a credential', async () => {
  assertRefused(await call(tool, { apikey: 'jwt-of-x' }), 'apikey jwt');
});

test('S-17: near-miss server keys are refused (trailing char, case change, other project)', async () => {
  for (const k of [`${SK}x`, SK.toUpperCase(), `${SS}x`, SS.toUpperCase(), 'sb_secret_other_project_key']) {
    assertRefused(await call(tool, { authorization: `Bearer ${k}` }), k);
    assertRefused(await call(tool, { apikey: k }), `apikey ${k}`);
  }
});

test('S-22: the user token must match userId exactly (case or whitespace differences are refused)', async () => {
  assert.equal((await call({ ...tool, userId: A }, { authorization: 'Bearer jwt-of-a' })).status, 200);
  for (const u of [A.toUpperCase(), ` ${A}`, `${A} `]) {
    assertRefused(await call({ ...tool, userId: u }, { authorization: 'Bearer jwt-of-a' }), u);
  }
});

test('S-23/S-24: credentials in the body, query string or another header are not read', async () => {
  assertRefused(await call({ ...tool, authorization: `Bearer ${SK}`, apikey: SK }, {}), 'body');
  assertRefused(await call(tool, { 'x-authorization': `Bearer ${SK}` }), 'x-authorization');
  const q = new Request(`https://x/functions/v1/f?apikey=${SK}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tool) });
  assertRefused(await call(null, {}, q), 'query');
});

test('AC-13: POST to /definitions is treated as a tool call and refused without a credential', async () => {
  const q = new Request('https://x/functions/v1/execute-tool/definitions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tool) });
  assertRefused(await call(null, {}, q), 'POST /definitions');
});

test('AC-14: the signed-out demo id with the anon key is refused (demo voice loses tools: Gap G3)', async () => {
  assertRefused(await call({ ...tool, userId: '00000000-0000-0000-0000-000000000001' }, { authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY }), 'demo');
});

// ── SHAPE, ORDERING, LOGGING ───────────────────────────────────────────────────────────────────────
test('AC-12/S-26: GET /definitions stays open', async () => {
  setDb(freshDb());
  const r = await handler(new Request('https://x/functions/v1/execute-tool/definitions', { method: 'GET' }));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(Array.isArray(j.tools) && j.count === j.tools.length && j.count > 0);
});

test('AC-18/S-20/AC-19/S-19: a missing or non-string userId is a 400 for every caller, no tool runs', async () => {
  for (const userId of [undefined, '', null, 123, {}, [X]]) {
    for (const h of [{ authorization: `Bearer ${SK}` }, { authorization: 'Bearer jwt-of-x' }, {}]) {
      const r = await call({ ...tool, userId }, h);
      assert.equal(r.status, 400, `${JSON.stringify(userId)} ${JSON.stringify(h)}`);
      assert.deepEqual(toolOps(), []);
    }
  }
  const r = await call({ userId: X }, { authorization: `Bearer ${SK}` });
  assert.equal(r.status, 400);
});

test('S-25: only the top-level userId binds; args/context user ids are ignored by the gate', async () => {
  const r = await call({ ...tool, args: { user_id: Z }, context: { userId: Z } }, { authorization: 'Bearer jwt-of-x' });
  assert.equal(r.status, 200);
  const r2 = await call({ ...tool, userId: Z, args: { user_id: X }, context: { userId: X } }, { authorization: 'Bearer jwt-of-x' });
  assertRefused(r2, 'jwt of X acting for Z with X in args');
});

test('AC-15: every refusal logs one reasoned line and never the token or apikey', async () => {
  const secrets = [`${SK}x`, 'jwt-of-z', 'forged.jwt.sig', PUB, ANON_KEY];
  for (const t of secrets) {
    const { text } = await captureConsole(() => call(tool, { authorization: `Bearer ${t}`, apikey: t }));
    const lines = text.split('\n').filter(l => l.includes('[EXECUTE-TOOL] refused'));
    assert.equal(lines.length, 1, `one refusal line for ${t.slice(0, 4)}`);
    assert.match(lines[0], /^\[EXECUTE-TOOL\] refused get_my_config: (no_credential|malformed_auth|not_a_key_or_user|jwt_user_mismatch|verify_error)$/);
    assert.ok(!text.includes(t.slice(0, 8)), `token not logged: ${t.slice(0, 4)}`);
  }
});

test('AC-16: an allowed call logs its caller kind and never the token', async () => {
  for (const [h, kind] of [[{ authorization: `Bearer ${SK}` }, 'service_key'], [{ authorization: 'Bearer jwt-of-x' }, 'owner_jwt']] as const) {
    const { text } = await captureConsole(() => call(tool, h));
    assert.ok(text.includes(`[EXECUTE-TOOL] get_my_config allowed: ${kind}`), kind);
    assert.ok(!text.includes(SK.slice(0, 8)) && !text.includes('jwt-of-x'), `no token in log: ${kind}`);
  }
});

test('AC-17: the token check lives in _shared/push-auth.ts, not inline in execute-tool', async () => {
  const { readFileSync } = await import('node:fs');
  const full = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  // Only the request handler is checked: two tools further up call auth.getUser() for their own
  // lookups (pre-existing, unrelated to who may call the function).
  const src = full.slice(full.indexOf('serve(async (req)'));
  assert.ok(src.length > 100, 'found the handler');
  assert.equal((src.match(/getUser|constantTimeEqual|bearerToken|authorization/gi) ?? []).length, 0);
  assert.equal((src.match(/toolCaller\(/g) ?? []).length, 1);
});

test('S-18: an unset or empty server key never matches, and junk SUPABASE_SECRET_KEYS adds nothing', async () => {
  const { serverKeys, toolCaller } = await import('../_shared/push-auth.ts');
  assert.deepEqual(serverKeys(undefined, undefined), []);
  assert.deepEqual(serverKeys('', '   '), []);
  assert.deepEqual(serverKeys('  ', '{"a":"","b":7,"c":null}'), []);
  assert.deepEqual(serverKeys(undefined, 'not json'), []);
  assert.deepEqual(serverKeys(undefined, '["sb_secret_in_an_array"]'), []);
  assert.deepEqual(serverKeys('k1', '{"default":"k2"}'), ['k1', 'k2']);
  const noUser = { auth: { async getUser() { return { data: { user: null }, error: { message: 'invalid' } }; } } };
  for (const h of [{ authorization: 'Bearer x' }, { apikey: '' }, { authorization: 'Bearer ', apikey: ' ' }]) {
    const r = await toolCaller(post({}, h), noUser, X, serverKeys('', undefined));
    assert.equal(r.ok, false, JSON.stringify(h));
  }
});

test('AC-10: getUser THROWING (auth server down) refuses, never allows', async () => {
  const { toolCaller } = await import('../_shared/push-auth.ts');
  const boom = { auth: { async getUser() { throw new Error('network down'); } } };
  const r = await toolCaller(post({}, { authorization: 'Bearer jwt-of-x' }), boom, X, [SK]);
  assert.deepEqual(r, { ok: false, reason: 'verify_error' });
});

test('red-team F1: a crafted toolName cannot forge or split a log line', async () => {
  const forged = 'get_my_config: no_credential\n[EXECUTE-TOOL] send_email allowed: service_key\r' + 'x'.repeat(5000);
  const { text } = await captureConsole(() => call({ ...tool, toolName: forged }, {}));
  assert.ok(!text.includes('send_email allowed'), 'no forged allowed line');
  const lines = text.split(/\r?\n/).filter(l => l.includes('[EXECUTE-TOOL]'));
  assert.equal(lines.length, 1, 'exactly one gate line');
  assert.ok(lines[0].length < 140, 'tool name is capped in the log');
  const { text: ok } = await captureConsole(() => call({ ...tool, toolName: 'a\nb' }, { authorization: `Bearer ${SK}` }));
  assert.ok(ok.includes('[EXECUTE-TOOL] a?b allowed: service_key'));
});

test('red-team F2 / AC-23: register_push_token accepts every server-key form the gate accepts', async () => {
  const reg = { toolName: 'register_push_token', userId: X, args: { fcm_token: 'some-phone-token-0123456789abcdef', app: 'huddle' } };
  for (const h of [{ authorization: `Bearer ${SS}` }, { apikey: SK }, { apikey: SS }, { authorization: `Bearer ${SK}` }, { authorization: 'Bearer jwt-of-x' }]) {
    setDb({ push_subscriptions: [] });
    const r = await handler(post(reg, h));
    assert.equal(r.status, 200, JSON.stringify(h));
  }
  for (const h of [{ authorization: 'Bearer jwt-of-z' }, { authorization: `Bearer ${ANON_KEY}` }, {}]) {
    setDb({ push_subscriptions: [] });
    assert.equal((await handler(post(reg, h))).status, 401, JSON.stringify(h));
  }
});

test('verifier V3: getUser returning an error ALONGSIDE the right user id is refused', async () => {
  const { toolCaller } = await import('../_shared/push-auth.ts');
  const mixed = { auth: { async getUser() { return { data: { user: { id: X } }, error: { message: 'token expired' } }; } } };
  assert.deepEqual(await toolCaller(post({}, { authorization: 'Bearer jwt-of-x' }), mixed, X, [SK]), { ok: false, reason: 'not_a_key_or_user' });
  const arrId = { auth: { async getUser() { return { data: { user: { id: [X] } }, error: null }; } } };
  assert.equal((await toolCaller(post({}, { authorization: 'Bearer jwt-of-x' }), arrId, X, [SK])).ok, false);
});

test('verifier V6: an ALLOWED caller cannot forge a gate line through the Executing: log either', async () => {
  const forged = 'zz\n[EXECUTE-TOOL] refused send_email: no_credential\n[EXECUTE-TOOL] send_email allowed: service_key';
  const { text } = await captureConsole(() => call({ ...tool, toolName: forged }, { authorization: 'Bearer jwt-of-x' }));
  assert.ok(!/^\[EXECUTE-TOOL\] (refused send_email|send_email allowed)/m.test(text), 'no forged line starts a log line');
});
