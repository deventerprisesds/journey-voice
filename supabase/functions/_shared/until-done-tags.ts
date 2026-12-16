// WHAT:       The two "until done" task tags the nightly builder honours, as pure decisions:
//             (1) whether a task is exempt from the STEP 1.5 / STEP 1.6 stale auto-archive, and
//             (2) how a `daily-until-done` task still gets a slot on a full day by displacing the
//             lowest-ranked untagged candidate (planDailyPlacement). Read by nightly-schedule-builder.
// WHY:        Owner 2026-12-16: "cash or expense or approval items dont have to be the first item of the
//             day but should be there each day if existing and roll over each day until complete", and
//             training emails must become tasks that do not silently vanish. Today STEP 1.5 closes a task
//             pushed 5+ times and 30+ days past due, STEP 1.6 closes any non-assignment EDUCATION task 30
//             days past due, and STEP 4 places by capacity only, so a full day drops the task (F-17..F-19).
//             Huddle tags these tasks via journey update_task: `daily-until-done` (approval, own time,
//             expense) and `keep-until-done` (training).
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   huddle-extension-app docs/qc-evidence/AC-email-autotask-categories.md section D (D-1..D-7),
//             F-17..F-20, S-35, Q-4, Q-5, G-4; tests in _shared/until-done-tags.test.ts;
//             journey-voice docs/qc-evidence/BUILD-email-autotask-journey.md.

/** Approval / own-time / expense tasks: a slot every day the builder runs, never stale-archived. */
export const DAILY_UNTIL_DONE_TAG = 'daily-until-done';
/** Training tasks: never stale-archived (no daily-slot guarantee). */
export const KEEP_UNTIL_DONE_TAG = 'keep-until-done';

/**
 * Exact string membership. No trimming, no case folding (D-6 / S-35): `Daily-Until-Done` or
 * ` daily-until-done` is NOT the marker. Anything that is not an array of strings has no tags.
 */
export function hasExactTag(tags: unknown, tag: string): boolean {
  if (!Array.isArray(tags)) return false;
  for (const t of tags) {
    if (t === tag) return true;
  }
  return false;
}

/** True when the task carries `daily-until-done`. */
export function isDailyUntilDone(tags: unknown): boolean {
  return hasExactTag(tags, DAILY_UNTIL_DONE_TAG);
}

/** True when STEP 1.5 / STEP 1.6 must NOT auto-archive the task (either until-done tag). */
export function isArchiveExempt(tags: unknown): boolean {
  return hasExactTag(tags, DAILY_UNTIL_DONE_TAG) || hasExactTag(tags, KEEP_UNTIL_DONE_TAG);
}

export interface TaggedToPlace {
  id: string;
  duration: number;
  /** Windows the task may use, most preferred first. */
  windows: string[];
}

export interface AlreadySelected {
  id: string;
  duration: number;
  /** The window the fill loop assigned it to. */
  window: string | null;
  /** Carries daily-until-done: never displaced. */
  tagged: boolean;
  /** Never displaced either (e.g. deadline-critical Tier A/B assignments). */
  protected?: boolean;
}

export interface DailyPlacementPlan {
  placed: Array<{ id: string; window: string; displaced: string[] }>;
  /** Untagged candidates removed from the day, in the order they were displaced. */
  evicted: string[];
  unplaced: Array<{ id: string; reason: 'no_room' }>;
  windowRemaining: Record<string, number>;
}

/**
 * Give each `daily-until-done` task that the capacity fill did not select a slot on this day.
 *
 * `selected` is in rank order (highest first), exactly as the fill loop appended it, so the
 * lowest-ranked candidate is the LAST one. For each tagged task, in its window preference order:
 *   1. if the window has room, take it;
 *   2. otherwise displace untagged, unprotected candidates in that window from the lowest rank
 *      upward until the window has room, and take it.
 * Calendar events and fixed-time tasks are never in `selected` (they are already-used capacity), so
 * they can never be displaced. A tagged task, or one placed by this function, is never displaced.
 * Pure: inputs are not mutated.
 */
export function planDailyPlacement(input: {
  tagged: TaggedToPlace[];
  selected: AlreadySelected[];
  windowRemaining: Record<string, number>;
}): DailyPlacementPlan {
  const remaining: Record<string, number> = { ...input.windowRemaining };
  const pool: AlreadySelected[] = input.selected.map((s) => ({ ...s }));
  const evicted: string[] = [];
  const placed: DailyPlacementPlan['placed'] = [];
  const unplaced: DailyPlacementPlan['unplaced'] = [];

  for (const t of input.tagged) {
    let done = false;

    for (const w of t.windows) {
      if ((remaining[w] ?? 0) >= t.duration) {
        remaining[w] = (remaining[w] ?? 0) - t.duration;
        placed.push({ id: t.id, window: w, displaced: [] });
        pool.push({ id: t.id, duration: t.duration, window: w, tagged: true });
        done = true;
        break;
      }
    }
    if (done) continue;

    for (const w of t.windows) {
      const victims: AlreadySelected[] = [];
      let room = remaining[w] ?? 0;
      for (let i = pool.length - 1; i >= 0 && room < t.duration; i--) {
        const c = pool[i];
        if (c.tagged || c.protected || c.window !== w) continue;
        victims.push(c);
        room += c.duration;
      }
      if (room < t.duration) continue;
      // RT-1: minimal set. Victims were gathered lowest-ranked first, so the last one is the
      // highest-ranked. Give back (re-admit) every victim whose removal is not needed, highest first.
      for (let k = victims.length - 1; k >= 0; k--) {
        if (room - victims[k].duration >= t.duration) {
          room -= victims[k].duration;
          victims.splice(k, 1);
        }
      }
      for (const v of victims) {
        pool.splice(pool.indexOf(v), 1);
        evicted.push(v.id);
      }
      remaining[w] = room - t.duration;
      placed.push({ id: t.id, window: w, displaced: victims.map((v) => v.id) });
      pool.push({ id: t.id, duration: t.duration, window: w, tagged: true });
      done = true;
      break;
    }

    if (!done) unplaced.push({ id: t.id, reason: 'no_room' });
  }

  return { placed, evicted, unplaced, windowRemaining: remaining };
}

/**
 * RT-14, cross-day title dedup (STEP 4 `scheduledTitles`): a `daily-until-done` task is never
 * dropped because something with the same title was already scheduled this run. An untagged task
 * is decided exactly as before.
 */
export function passesCrossDayTitleFilter(
  task: { title: string; tags?: unknown },
  scheduledTitles: ReadonlySet<string>,
): boolean {
  return isDailyUntilDone(task.tags) || !scheduledTitles.has(task.title);
}

/**
 * RT-14, same-day title dedup (STEP 4 `seenTitlesThisDay`, lower-case + trim). Input in rank order.
 * With no tagged task this is exactly the old rule: the first instance of a title wins. When a tagged
 * task shares a title with an untagged one, the TAGGED one is kept wherever it ranks. A tagged task
 * dropped as the twin of an earlier tagged one is returned in `droppedTagged` so it gets a rejection row.
 */
export function sameDayTitleDedup<T extends { title: string; tags?: unknown }>(
  ranked: T[],
): { kept: T[]; droppedTagged: T[] } {
  const norm = (t: T) => t.title.toLowerCase().trim();
  const taggedTitles = new Set(ranked.filter((t) => isDailyUntilDone(t.tags)).map(norm));
  const seen = new Set<string>();
  const kept: T[] = [];
  const droppedTagged: T[] = [];
  for (const t of ranked) {
    const n = norm(t);
    const tagged = isDailyUntilDone(t.tags);
    if (!tagged && taggedTitles.has(n)) continue;
    if (seen.has(n)) {
      if (tagged) droppedTagged.push(t);
      continue;
    }
    seen.add(n);
    kept.push(t);
  }
  return { kept, droppedTagged };
}

/**
 * RT-16: tagged assignments get no bypass of the per-day assignment cap. `capOf` returns the cap for a
 * capped item (a Tier B/C assignment) or null for an uncapped one (not an assignment, or Tier A).
 * Items are admitted in rank order while the running count stays under each item's cap.
 */
export function admitUnderAssignmentCap<T>(
  ranked: T[],
  placedToday: number,
  capOf: (t: T) => number | null,
): { admitted: T[]; turnedAway: Array<{ item: T; cap: number }> } {
  let count = placedToday;
  const admitted: T[] = [];
  const turnedAway: Array<{ item: T; cap: number }> = [];
  for (const t of ranked) {
    const cap = capOf(t);
    if (cap === null) {
      admitted.push(t);
      continue;
    }
    if (count >= cap) {
      turnedAway.push({ item: t, cap });
      continue;
    }
    count++;
    admitted.push(t);
  }
  return { admitted, turnedAway };
}

/**
 * RT-15: on a day that exits early with no capacity at all (events / fixed-time work fill every window),
 * nothing can be displaced, so a tagged task gets no slot. These rows make that VISIBLE in the day's
 * PLACEMENT_ trace instead of silent. Only tasks that actually carry the exact tag produce a row.
 */
export function noRoomRejections(
  tasks: Array<{ id: string; title: string; category?: string | null; tags?: unknown }>,
): Array<{ taskId: string; title: string; category: string | null; reason: 'daily_until_done_no_room' }> {
  return tasks
    .filter((t) => isDailyUntilDone(t.tags))
    .map((t) => ({ taskId: t.id, title: t.title, category: t.category ?? null, reason: 'daily_until_done_no_room' as const }));
}
