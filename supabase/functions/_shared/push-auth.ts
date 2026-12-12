/**
 * WHAT: the checks send-push-notification runs before it mints a phone alarm action token.
 * WHY:  VERIFY-restore-j13-alarm-actions-1 C2-SEC1: send-push is `verify_jwt = false` and takes
 *       `userId` and `data.taskId` from the body, so any caller could get a 7-day token minted for
 *       a task that is not that user's. These checks gate ONLY the minting, never the push itself
 *       (browser callers use it too; see the record).
 * SUPERSEDES: nothing. SUPERSEDED-BY: nothing -- current.
 * EVIDENCE: docs/qc-evidence/RESTORE-step3-j13-j14-security.md
 */

// deno-lint-ignore no-explicit-any
type Client = any;

/** True only when `tasks.id = taskId` exists and its `user_id` is exactly `userId`. One read. */
export async function taskBelongsTo(client: Client, taskId: unknown, userId: unknown): Promise<boolean> {
  if (typeof taskId !== "string" || !taskId || typeof userId !== "string" || !userId) return false;
  try {
    const { data, error } = await client.from("tasks").select("user_id").eq("id", taskId).maybeSingle();
    if (error || !data) return false;
    return typeof data.user_id === "string" && data.user_id === userId;
  } catch {
    return false;
  }
}

/** The bearer credential of a request, or '' when there is none. */
export function bearerToken(req: Request): string {
  const m = /^Bearer\s+(\S+)\s*$/i.exec((req.headers.get("authorization") ?? "").trim());
  return m ? m[1] : "";
}

/**
 * Constant-time string equality: both sides are hashed to 32 bytes first, so neither the
 * position of the first difference nor the secret's length shows up in the timing.
 */
export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = (await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ])).map((d) => new Uint8Array(d));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export type MintCaller = "service_role" | "owner_jwt" | "none";

/**
 * Who may cause an action token to be minted for `userId`:
 *  - "service_role": the bearer is SUPABASE_SERVICE_ROLE_KEY (every server caller: scheduler,
 *    notification-delivery, send-unified-notification, send-chat-message, execute-tool);
 *  - "owner_jwt": the bearer is a user access token that auth.getUser() resolves to exactly `userId`
 *    (the signed-in web app pushing about its own task);
 *  - "none": anything else (no bearer, the anon key, another user's JWT, a forged JWT).
 */
export async function mintCaller(req: Request, client: Client, userId: unknown, serviceKey: string): Promise<MintCaller> {
  const tok = bearerToken(req);
  if (!tok) return "none";
  if (serviceKey && await constantTimeEqual(tok, serviceKey)) return "service_role";
  if (typeof userId !== "string" || !userId || !client?.auth?.getUser) return "none";
  try {
    const { data, error } = await client.auth.getUser(tok);
    const id = data?.user?.id;
    return !error && typeof id === "string" && id === userId ? "owner_jwt" : "none";
  } catch {
    return "none";
  }
}

/**
 * Device REGISTRATION (owner-approved Option A, 2026-10-27): true only when the request's bearer is a
 * user access token that `auth.getUser()` resolves to exactly `userId`. Unlike `mintCaller`, the
 * service-role key does NOT count here — nothing server-side registers through manage-push, and the
 * only legitimate callers (web app, Android native registrar >= 1.0.13) hold the user's own login.
 * No bearer, the anon key, another user's JWT, a forged/expired JWT, or a getUser error -> false.
 */
export async function callerIsUser(req: Request, client: Client, userId: unknown): Promise<boolean> {
  return (await mintCaller(req, client, userId, "")) === "owner_jwt";
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// execute-tool caller gate (2026-12-12, docs/qc-evidence/AC-execute-tool-caller-auth.md).
// WHY: execute-tool is verify_jwt=false, takes `userId` from the body and runs a service-role client,
//      so anyone with the URL could act as any user (send email, place calls, delete tasks). Every POST
//      must now prove a SERVER key for this project, or the signed-in user's own token for exactly
//      `userId`. `mintCaller` above is deliberately unchanged, so send-push-notification keeps its
//      byte-equal-service-role-only behaviour (AC-22); this function is opt-in for execute-tool.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

export type ToolCallerKind = "service_key" | "owner_jwt";
export type ToolRefusal = "no_credential" | "malformed_auth" | "not_a_key_or_user" | "jwt_user_mismatch" | "verify_error";
export type ToolCaller = { ok: true; kind: ToolCallerKind } | { ok: false; reason: ToolRefusal };

/**
 * The server keys this project accepts: the legacy `SUPABASE_SERVICE_ROLE_KEY` plus every value of
 * `SUPABASE_SECRET_KEYS` (a JSON object of name -> sb_secret_ key that Supabase adds for the new keys;
 * "Migrating to publishable and secret API keys", step 4). Empty and non-string values are dropped,
 * so an unset env never makes "" a valid key. Unparseable JSON contributes nothing (fail closed).
 */
export function serverKeys(serviceKey: string | undefined, secretKeysJson: string | undefined): string[] {
  const out: string[] = [];
  if (typeof serviceKey === "string" && serviceKey.trim()) out.push(serviceKey.trim());
  if (secretKeysJson && secretKeysJson.trim()) {
    try {
      const parsed = JSON.parse(secretKeysJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const v of Object.values(parsed)) if (typeof v === "string" && v.trim()) out.push(v.trim());
      }
    } catch { /* not JSON: no new keys */ }
  }
  return out;
}

async function isServerKey(candidate: string, keys: string[]): Promise<boolean> {
  if (!candidate) return false;
  let hit = false;
  // Compare against every key (no early exit) so timing does not say which key, or whether any, matched.
  for (const k of keys) if (await constantTimeEqual(candidate, k)) hit = true;
  return hit;
}

/**
 * Who is calling execute-tool, on whose behalf:
 *  - "service_key": the Authorization bearer OR the `apikey` header is one of this project's server keys
 *    (huddle-proxy, hybrid-assistant-api, the phone bridges send the legacy key as Bearer; Supabase's new
 *    sb_secret_ keys belong on `apikey`). The server has already chosen the user.
 *  - "owner_jwt": the bearer is an access token that auth.getUser() resolves to exactly `userId`.
 *  - refused otherwise: no credential, an unparseable Authorization header, the anon/publishable key,
 *    another user's token, a forged or expired token, or getUser failing (fail closed).
 * Only HEADERS are read. Never the body, the query string or any other header name.
 */
export async function toolCaller(
  req: Request,
  client: Client,
  userId: unknown,
  keys: string[],
): Promise<ToolCaller> {
  const rawAuth = (req.headers.get("authorization") ?? "").trim();
  const tok = bearerToken(req);
  const apikey = (req.headers.get("apikey") ?? "").trim();

  if (tok && await isServerKey(tok, keys)) return { ok: true, kind: "service_key" };
  if (apikey && await isServerKey(apikey, keys)) return { ok: true, kind: "service_key" };

  if (!tok) return { ok: false, reason: rawAuth ? "malformed_auth" : "no_credential" };
  if (typeof userId !== "string" || !userId || !client?.auth?.getUser) return { ok: false, reason: "not_a_key_or_user" };
  try {
    const { data, error } = await client.auth.getUser(tok);
    const id = data?.user?.id;
    if (error || typeof id !== "string" || !id) return { ok: false, reason: "not_a_key_or_user" };
    return id === userId ? { ok: true, kind: "owner_jwt" } : { ok: false, reason: "jwt_user_mismatch" };
  } catch {
    return { ok: false, reason: "verify_error" };
  }
}
