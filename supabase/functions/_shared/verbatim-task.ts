// WHAT:       The "store it as written" option of quick_create_task: when a caller sends `verbatim: true`, the
//             create skips journey's AI task parser and makes exactly ONE task with the caller's own title.
// WHY:        2026-12-26, owner-approved "one owner per job". Huddle's email classifier already decides the exact
//             task ("Approve Robert A Pozun's December Expenses report"). Sending it through ai-task-parser
//             rewrote it ("Approve Expense Report"), split one request into two tasks ("Reply to contact
//             requester" + "Manage user access in organization settings"), and took a median 5.1 s (max 10.7 s,
//             function_edge_logs 2026-12-26) -- longer than Huddle's 4 s wait, so every create was recorded as a
//             failure and retried while journey created it anyway.
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   huddle-extension-app docs/qc-evidence/AC-email-autotask-one-owner.md (AC-J1..J18, S-J1..S-J8).
//
// The flag is strict (`=== true`): a string "true", 1, or a differently-cased key keeps today's parser path, so
// no model-driven caller can switch it on by accident. It is deliberately NOT in the model-facing tool schema.

/** S-J1..S-J6: only the JSON boolean `true` under the exact key `verbatim` selects the verbatim path. */
export function isVerbatim(args: unknown): boolean {
  return !!args && typeof args === 'object' && (args as Record<string, unknown>).verbatim === true;
}

/**
 * The one-element task list that stands in for the parser's output on the verbatim path. The title is kept as
 * sent (only surrounding whitespace trimmed); the description is kept when it is a non-blank string. Everything
 * else (category, priority, duration) comes from the caller's overrides exactly as on the parser path.
 */
export function verbatimTasks(title: unknown, description?: unknown): Array<{ title: string; description: string | null }> {
  const t = typeof title === 'string' ? title.trim() : '';
  if (!t) return [];
  const d = typeof description === 'string' && description.trim() ? description : null;
  return [{ title: t, description: d }];
}
