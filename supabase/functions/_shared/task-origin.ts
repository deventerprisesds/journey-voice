// WHAT:       The "where did this task come from" stamp written into public.tasks.origin on create:
//             which surface created it (TaskOS quick-add, voice call, a Huddle agent + chat + turn, a sync),
//             the exact words it was created from, and a link back. Pure -- no I/O.
// WHY:        Owner 2026-12-20: "Task creation needs to be improved to be more traceable. Without more
//             proof as to why I can't tell if we have a problem with weak task creation logic." Measured
//             the same day: task "Send minor update to Jayson" (eace1c41, created 2026-12-14 21:07 ET) had
//             source_id NULL and no tags; activity_log only said stage parse_and_create; the quick-add
//             trace in error_log stopped in July; huddle-proxy dropped Huddle's {source, huddleId, agentId}.
//             Nothing could say whether he typed it or an agent wrote it.
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   .claude/actions.md ACT:task-origin; tests: src/utils/taskOrigin.test.ts

/** Every surface that creates tasks through execute-tool / direct inserts. `unrecorded` is what the DB
 *  trigger writes when a writer sets no origin, so a gap is a countable value, never a silent null. */
export const TASK_ORIGIN_VIA = [
  "taskos-quick-add",
  "taskos-chat",
  "taskos-board",
  "taskos-smart-input",
  "taskos-task-dialog",
  "taskos-sample",
  "voice-call",
  "huddle",
  "assignment-sync",
  "work-session",
  "mcp",
  "dedup-undo",
  "deadline-reminder",
  "demo-data",
  "test-harness",
  "tool-unspecified",
  "unrecorded",
] as const;
export type TaskOriginVia = (typeof TASK_ORIGIN_VIA)[number];

export interface TaskOrigin {
  via: TaskOriginVia;
  /** The execute-tool tool name that created it (parse_and_create_tasks, quick_create_task, create_task). */
  tool?: string;
  /** The exact words the task was created from, as received (capped). For an agent this is the agent's
   *  own wording -- labelled by `via`, never presented as the owner's. */
  input?: string;
  /** Huddle: which agent, which chat (huddle id), which turn. */
  agent_id?: string;
  huddle_id?: string;
  turn_id?: string;
  /** Voice: the call session. */
  call_session_id?: string;
  /** Any other pointer back to the source (an assignment id, an email id, an MCP client). */
  ref?: string;
  at: string;
}

export const TASK_ORIGIN_INPUT_MAX = 1000;
const ID_MAX = 200;

/** What a caller may send as `context.origin` (untrusted: shapes and lengths are enforced here). */
export interface TaskOriginHint {
  via?: unknown;
  agent_id?: unknown;
  huddle_id?: unknown;
  turn_id?: unknown;
  call_session_id?: unknown;
  ref?: unknown;
}

const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
};

const isVia = (v: unknown): v is TaskOriginVia =>
  typeof v === "string" && (TASK_ORIGIN_VIA as readonly string[]).includes(v) && v !== "unrecorded";

/**
 * Build the stamp for one create. `hint` is the caller's `context.origin`; `contextInterface` is
 * execute-tool's existing context.interface ('chat' | 'phone'). When the caller names no surface, a
 * phone call is `voice-call` and anything else is `tool-unspecified` -- a real value that still says
 * "this caller did not identify itself", so the next writer to fix is findable.
 */
export function buildTaskOrigin(opts: {
  hint?: TaskOriginHint | null;
  contextInterface?: string | null;
  tool?: string | null;
  input?: string | null;
  nowIso?: string;
}): TaskOrigin {
  const h = opts.hint ?? {};
  const via: TaskOriginVia = isVia(h.via)
    ? h.via
    : opts.contextInterface === "phone" || opts.contextInterface === "webrtc"
      ? "voice-call"
      : "tool-unspecified";
  const out: TaskOrigin = { via, at: opts.nowIso ?? new Date().toISOString() };
  const tool = str(opts.tool, 64);
  if (tool) out.tool = tool;
  const input = str(opts.input, TASK_ORIGIN_INPUT_MAX);
  if (input) out.input = input;
  for (const k of ["agent_id", "huddle_id", "turn_id", "call_session_id", "ref"] as const) {
    const v = str(h[k], ID_MAX);
    if (v) out[k] = v;
  }
  return out;
}

/** One plain line for an agent or the owner: "Typed in TaskOS quick-add: \"...\"" etc. */
export function describeTaskOrigin(o: Partial<TaskOrigin> | null | undefined): string {
  if (!o || typeof o !== "object" || !o.via) return "Origin not recorded (created before origin tracking).";
  const words = o.input ? ` from: "${o.input.length > 200 ? o.input.slice(0, 200) + "…" : o.input}"` : "";
  switch (o.via) {
    case "taskos-quick-add":
      return `Typed in the TaskOS quick-add box${words}.`;
    case "taskos-chat":
      return `Created in a TaskOS chat${words}.`;
    case "taskos-board":
      return `Added on the TaskOS board${words}.`;
    case "taskos-smart-input":
      return `Created from the TaskOS smart task box${words}.`;
    case "taskos-task-dialog":
      return `Created in the TaskOS new-task dialog${words}.`;
    case "assignment-sync":
      return `Imported from a course assignment${words}.`;
    case "deadline-reminder":
      return `Created by a deadline reminder${words}.`;
    case "test-harness":
      return `Created by a test tool${words}.`;
    case "voice-call":
      return `Created during an Iris voice call${words}.`;
    case "huddle":
      return `Created by Huddle agent ${o.agent_id ?? "(unknown)"} in chat ${o.huddle_id ?? "(unknown)"}${o.turn_id ? ` (turn ${o.turn_id})` : ""}${words}.`;
    case "mcp":
      return `Created through an MCP connector (Claude or ChatGPT)${o.ref?.startsWith("eds-mcp:") ? ", via Huddle's EDS MCP" : ", via TaskOS MCP"}${words}.`;
    case "unrecorded":
      return "Created by a path that does not record its origin yet.";
    default:
      return `Created via ${o.via}${words}.`;
  }
}

/** Huddle's per-call context ({source:"huddle", huddleId, agentId, turnId?}) -> the origin hint huddle-proxy
 *  forwards to execute-tool. Before 2026-12-20 the proxy dropped this context entirely. Only short string
 *  ids pass; buildTaskOrigin enforces the shape again on the other side. */
export function huddleOriginHint(ctx: unknown): TaskOriginHint {
  const c = (ctx && typeof ctx === "object" ? ctx : {}) as Record<string, unknown>;
  // Huddle's voice/MCP executor sends channel + runId (realtime-tools journeyCallContext). An EDS MCP
  // (Claude/ChatGPT) create is recorded as mcp, not as a chat with Iris; a voice run id is the call session.
  const channel = str(c.channel, 16);
  const runId = str(c.runId, ID_MAX);
  const out: TaskOriginHint = { via: channel === "mcp" ? "mcp" : "huddle" };
  if (runId && channel === "mcp") out.ref = `eds-mcp:${runId}`;
  if (runId && channel === "voice") out.call_session_id = runId;
  const agent = str(c.agentId, ID_MAX);
  const huddle = str(c.huddleId, ID_MAX);
  const turn = str(c.turnId, ID_MAX);
  if (agent) out.agent_id = agent;
  if (huddle) out.huddle_id = huddle;
  if (turn) out.turn_id = turn;
  return out;
}
