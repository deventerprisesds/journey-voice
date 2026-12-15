// WHAT:       The nightly builder's candidate ORDER, plus the "deadline group": a task due on the day being
//             planned (or up to N days before it, N=1 by default) sorts ahead of the priority stars. Pure;
//             read by nightly-schedule-builder's per-day candidate sort and its SCORING_AUDIT step.
// WHY:        Owner 2026-12-15: "if I say things need to be done right away and it puts it in the mud several
//             days down the road". Dec 15 run (activity_log SCORING_AUDIT_2026-12-15): "Contact professor"
//             (score 36, due 23:59 that night) sorted behind all 24 starred tasks, because the comparator read
//             is_priority before anything about the deadline, and was placed on Dec 17. "Send minor update to
//             Jayson" (due the same night) was placed on Dec 21.
// SUPERSEDES: the inline comparator in nightly-schedule-builder/index.ts (moved here unchanged so it can be
//             unit-tested; the only new rule is the deadline-group check after Tier A/B).
// SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   docs/AC-deadline-beats-priority.md; _shared/deadline-group.test.ts.
//
// Switch: user_scheduling_prefs.config.deadlineGroup, beside nightlySchedule and conflictRules.
//   absent / {} / true / {enabled:true}  -> ON, N=1        false / {enabled:false} -> OFF (old order exactly)
//   {overdueDays: n} with n a whole number >= 0 -> N = min(n, 7); anything else -> N=1 (never guessed or coerced)

import { conflictWeightOf, type ConflictRule } from './conflict-rules.ts';

export const DEADLINE_GROUP_DEFAULT_DAYS = 1;
/** The builder plans 7 days; a bigger window would let weeks-old overdue work crowd out the stars. */
export const DEADLINE_GROUP_MAX_DAYS = 7;

export interface DeadlineGroupSetting { enabled: boolean; overdueDays: number }

export function resolveDeadlineGroup(config: unknown): DeadlineGroupSetting {
  const raw = (config && typeof config === 'object') ? (config as Record<string, unknown>).deadlineGroup : undefined;
  if (raw === false) return { enabled: false, overdueDays: DEADLINE_GROUP_DEFAULT_DAYS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: true, overdueDays: DEADLINE_GROUP_DEFAULT_DAYS };
  }
  const obj = raw as Record<string, unknown>;
  const n = obj.overdueDays;
  const overdueDays = (typeof n === 'number' && Number.isInteger(n) && n >= 0)
    ? Math.min(n === 0 ? 0 : n, DEADLINE_GROUP_MAX_DAYS)
    : DEADLINE_GROUP_DEFAULT_DAYS;
  return { enabled: obj.enabled !== false, overdueDays };
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
// A time followed by an explicit zone: Z, +00, +0000, +00:00 (ISO 8601 and Postgres text output).
const HAS_ZONE = /\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:[Zz]|[+-]\d{2}(?::?\d{2})?)$/;

function validCalendarDate(s: string): boolean {
  const m = DATE_ONLY.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/**
 * The LOCAL calendar date of a due_date in `tz`, read the way normalizeDueDate (timezone.ts) reads it:
 * a date-only string IS that local date, a naive date-time is user-local, and anything with a zone is
 * converted. Never `toISOString().slice(0,10)` (the UTC date, a day late for every evening deadline
 * west of UTC). Null for null/blank/unparseable input; never throws.
 */
export function dueLocalDate(due: unknown, tz: string): string | null {
  if (typeof due !== 'string') return null;
  const s = due.trim();
  if (!s) return null;
  try {
    if (DATE_ONLY.test(s)) return validCalendarDate(s) ? s : null;
    if (!HAS_ZONE.test(s)) {
      const datePart = s.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(s) && validCalendarDate(datePart)) return datePart;
    }
    const d = new Date(s);
    if (isNaN(d.getTime())) return null;
    const out = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
    return validCalendarDate(out) ? out : null;
  } catch {
    return null;
  }
}

/** Whole calendar days from `fromISO` to `toISO` (both YYYY-MM-DD). DST-proof: counts dates, not hours. */
function calendarDaysBetween(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export interface DeadlineMembership { member: boolean; overdueDays: number | null }

/**
 * Is a (non Tier A/B) task in the deadline group for the day being planned? `targetISO` is the day-loop's
 * day, never "now". overdueDays is 0 for due-on-the-day, 1 for due the day before, and null when the task
 * is not a member (switch off, no/unparseable due, due later, or overdue by more than N).
 */
export function deadlineMembership(
  due: unknown, targetISO: string, tz: string, setting: DeadlineGroupSetting,
): DeadlineMembership {
  if (!setting.enabled || !validCalendarDate(targetISO)) return { member: false, overdueDays: null };
  const local = dueLocalDate(due, tz || 'America/New_York');
  if (!local) return { member: false, overdueDays: null };
  const overdue = calendarDaysBetween(local, targetISO);
  if (overdue < 0 || overdue > setting.overdueDays) return { member: false, overdueDays: null };
  return { member: true, overdueDays: overdue };
}

export interface OrderContext {
  /** 'A' | 'B' | 'C' for an assignment-linked task, null otherwise. */
  tierOf: (t: any) => 'A' | 'B' | 'C' | null;
  conflictRules: ConflictRule[];
  /** Precomputed per candidate per day (never inside the comparator). Absent = not a member. */
  inDeadlineGroup?: (t: any) => boolean;
}

/**
 * The builder's candidate comparator: Tier A -> Tier B (due ASC) -> DEADLINE GROUP -> owner conflict weight
 * -> is_priority -> priority_rank -> score -> due_date ASC NULLS LAST. Inside and outside the group the
 * order is exactly what it was; with the group empty (switch off) the result is identical to the old
 * comparator.
 */
export function compareCandidates(a: any, b: any, ctx: OrderContext): number {
  const aTier = ctx.tierOf(a);
  const bTier = ctx.tierOf(b);

  const aIsAB = aTier === 'A' || aTier === 'B';
  const bIsAB = bTier === 'A' || bTier === 'B';
  if (aIsAB && !bIsAB) return -1;
  if (!aIsAB && bIsAB) return 1;

  if (aIsAB && bIsAB) {
    if (aTier !== bTier) return aTier === 'A' ? -1 : 1;
    const aDue = a.due_date ? new Date(a.due_date).getTime() : Infinity;
    const bDue = b.due_date ? new Date(b.due_date).getTime() : Infinity;
    return aDue - bDue;
  }

  // Deadline group: due on the planned day (or up to N days overdue) beats the stars.
  if (ctx.inDeadlineGroup) {
    const aG = ctx.inDeadlineGroup(a);
    const bG = ctx.inDeadlineGroup(b);
    if (aG !== bG) return aG ? -1 : 1;
  }

  const aW = conflictWeightOf(a, ctx.conflictRules);
  const bW = conflictWeightOf(b, ctx.conflictRules);
  if (aW !== bW) return bW - aW;
  const aPri = a.is_priority ? 1 : 0;
  const bPri = b.is_priority ? 1 : 0;
  if (aPri !== bPri) return bPri - aPri;
  if (aPri && bPri) {
    const aRank = a.priority_rank ?? 9999;
    const bRank = b.priority_rank ?? 9999;
    if (aRank !== bRank) return aRank - bRank;
  }
  if (b.score !== a.score) return b.score - a.score;
  if (a.due_date && b.due_date) return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
  if (a.due_date) return -1;
  if (b.due_date) return 1;
  return 0;
}
