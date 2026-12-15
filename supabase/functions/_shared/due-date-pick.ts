// WHAT:       Which raw due date a newly created task gets: the caller's explicit target_date, or the
//             AI parser's guess when the caller gave none.
// WHY:        2026-12-14, owner: "why would tasks added for tomorrow say they are due in 15 minutes at
//             midnight?" Huddle sent target_date "tomorrow", journey resolved it to 2026-12-15, then the
//             parser returned its own due_date 2026-12-14 and `task.due_date || targetDate` let the guess
//             win -- so both tasks were due 11:59 PM that night and the 11:45 PM reminder fired
//             (execute-tool logs, 2026-12-15T02:07Z and 04:04Z: "Resolved target_date: 2026-12-15" then
//             "raw_due=2026-12-14").
// SUPERSEDES: the inline `task.due_date || targetDate || null` in execute-tool parseAndCreateTasks.
// SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   supabase/functions/_shared/due-date-pick.test.ts

/**
 * An explicit target_date from the caller is authoritative; the parser's due_date fills in only when the
 * caller named no date. `resolvedTarget` is the already-resolved YYYY-MM-DD ("tomorrow" -> a date).
 */
export function pickRawDueDate(
  explicitTarget: string | undefined | null,
  resolvedTarget: string | undefined | null,
  parserDueDate: string | undefined | null,
): string | null {
  if (explicitTarget && resolvedTarget) return resolvedTarget;
  return parserDueDate || resolvedTarget || null;
}
