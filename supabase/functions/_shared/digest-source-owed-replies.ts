// WHAT:       pulls the list of email replies / Teams chats the owner still OWES from Huddle, for the
//             "You still owe" section of journey's window briefing email.
// WHY:        owner-approved (option A, 2026-12-18): the window briefing ("Business Hours Start" etc.)
//             should remind the owner of replies still owed, which only Huddle tracks.
// SUPERSEDES: nothing
// SUPERSEDED-BY: nothing -- current
// EVIDENCE:   src/utils/owedReplies.test.ts; docs/qc-evidence/BUILD-owed-replies-briefing.md.
//
// Same pattern as digest-source-standup.ts `fetchHuddleStandup`: POST with `x-webhook-secret:
// JOURNEY_PROXY_TOKEN` (never a new secret), and ANY failure degrades to null ("nothing to show"),
// so the briefing email is never delayed past the timeout nor failed by Huddle.

import {
  HUDDLE_OWED_REPLIES_URL_DEFAULT,
  HUDDLE_OWED_REPLIES_URL_ENV,
  isHuddleIntegrated,
} from "./digest-source.ts";

/** One owed reply, exactly as Huddle's `/api/public/owed-replies` returns it. */
export interface OwedReplyItem {
  kind: "email" | "chat";
  fromName: string;
  fromAddress: string;
  subject: string;
  receivedAt: string | null;
  drafted: boolean;
  draftWebLink?: string;
}

/** What the renderer needs. `total` is the TRUE count; `items` is capped (oldest first). */
export interface OwedReplies {
  total: number;
  items: OwedReplyItem[];
}

export const OWED_REPLIES_TIMEOUT_MS = 5000;

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Keep only well-formed items, coercing every field to the declared type. */
function normalizeItems(raw: unknown): OwedReplyItem[] {
  if (!Array.isArray(raw)) return [];
  const out: OwedReplyItem[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    out.push({
      kind: o.kind === "chat" ? "chat" : "email",
      fromName: str(o.fromName),
      fromAddress: str(o.fromAddress),
      subject: str(o.subject),
      receivedAt: typeof o.receivedAt === "string" ? o.receivedAt : null,
      drafted: o.drafted === true,
      ...(typeof o.draftWebLink === "string" && o.draftWebLink ? { draftWebLink: o.draftWebLink } : {}),
    });
  }
  return out;
}

/**
 * Fetch the owed list. Returns null on: non-2xx, timeout, network error, malformed JSON,
 * `ok:false`, a non-numeric or zero `total`, or no usable items. Never throws.
 */
export async function fetchOwedReplies(params: {
  userEmail: string;
  timeZone: string;
  proxyToken: string;
  url?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<OwedReplies | null> {
  const url = (params.url || "").trim() || HUDDLE_OWED_REPLIES_URL_DEFAULT;
  const doFetch = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const ms = params.timeoutMs ?? OWED_REPLIES_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`timed out after ${ms}ms`));
      }, ms);
    });
    const work = (async () => {
      const res = await doFetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": params.proxyToken,
        },
        body: JSON.stringify({ caller: { entra_email: params.userEmail }, timeZone: params.timeZone }),
        signal: controller.signal,
      });
      if (!res.ok) {
        console.error(`[owed-replies] Huddle returned ${res.status}`);
        return null;
      }
      return await res.json();
    })();
    // Race so a fetch impl that ignores the abort signal still cannot hold the email past `ms`.
    const body = (await Promise.race([work, timeout])) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || body.ok === false) return null;
    const total = typeof body.total === "number" && Number.isFinite(body.total) ? Math.floor(body.total) : 0;
    const items = normalizeItems(body.items);
    if (total <= 0 || items.length === 0) return null;
    return { total: Math.max(total, items.length), items };
  } catch (err) {
    // Best-effort section: Huddle being slow, down or malformed means "omit the section", never
    // "fail or delay the briefing".
    console.error(`[owed-replies] fetch failed:`, err instanceof Error ? err.message : err);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The whole lane for one user: gate on integration (URL + JOURNEY_PROXY_TOKEN), then fetch.
 * Null when not integrated, when there is no email, or when there is nothing to show.
 */
export async function loadOwedReplies(params: {
  userEmail: string | null | undefined;
  timeZone: string;
  env?: { get(key: string): string | undefined };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<OwedReplies | null> {
  const env = params.env ?? Deno.env;
  const email = (params.userEmail || "").trim();
  if (!email) return null;
  const proxyToken = (env.get("JOURNEY_PROXY_TOKEN") ?? "").trim();
  const huddleUrl = (env.get(HUDDLE_OWED_REPLIES_URL_ENV) ?? HUDDLE_OWED_REPLIES_URL_DEFAULT).trim();
  if (!isHuddleIntegrated({ huddleUrl, proxyToken })) return null;
  return fetchOwedReplies({
    userEmail: email,
    timeZone: params.timeZone,
    proxyToken,
    url: huddleUrl,
    fetchImpl: params.fetchImpl,
    timeoutMs: params.timeoutMs,
  });
}
// mutate.sh negative control: comment-only edit, runtime bytes unchanged
