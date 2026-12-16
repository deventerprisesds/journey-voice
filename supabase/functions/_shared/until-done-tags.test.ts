// WHAT:       Tests for until-done-tags.ts and its wiring into nightly-schedule-builder STEP 1.5, STEP 1.6
//             and the STEP 4 daily-until-done pass.
// WHY:        Owner 2026-12-16: approval / own-time / expense tasks must be there every day until done, and
//             training tasks must not silently vanish. Tier 1: decides whether the nightly job closes or
//             schedules a task.
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   huddle-extension-app docs/qc-evidence/AC-email-autotask-categories.md D-2..D-7, S-35, Q-4, G-4;
//             docs/qc-evidence/BUILD-email-autotask-journey.md (mutation results).
// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/until-done-tags.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DAILY_UNTIL_DONE_TAG,
  KEEP_UNTIL_DONE_TAG,
  hasExactTag,
  isArchiveExempt,
  isDailyUntilDone,
  planDailyPlacement,
} from './until-done-tags.ts';

const src = readFileSync(new URL('../nightly-schedule-builder/index.ts', import.meta.url), 'utf8');

describe('UD tag spelling (D-6, S-35, G-4): only the exact lower-case string counts', () => {
  it('UD-1 the canonical strings are what the Huddle writer sends', () => {
    assert.equal(DAILY_UNTIL_DONE_TAG, 'daily-until-done');
    assert.equal(KEEP_UNTIL_DONE_TAG, 'keep-until-done');
  });
  it('UD-2 exact tag matches, alongside other tags', () => {
    assert.equal(isDailyUntilDone(['daily-until-done']), true);
    assert.equal(isDailyUntilDone(['email', 'daily-until-done', 'expense']), true);
    assert.equal(isArchiveExempt(['keep-until-done']), true);
    assert.equal(isArchiveExempt(['daily-until-done']), true);
  });
  it('UD-3 case, spacing, and near-miss spellings do NOT match (S-35)', () => {
    for (const bad of [
      'Daily-Until-Done', 'DAILY-UNTIL-DONE', ' daily-until-done', 'daily-until-done ',
      'daily_until_done', 'daily until done', 'daily-until-done,', 'dailyuntildone',
      'Keep-Until-Done', ' keep-until-done', 'keep-until-done\n',
    ]) {
      assert.equal(isDailyUntilDone([bad]), false, `daily: ${JSON.stringify(bad)}`);
      assert.equal(isArchiveExempt([bad]), false, `archive: ${JSON.stringify(bad)}`);
    }
  });
  it('UD-4 substring / containing-string tags do NOT match (over-match negatives)', () => {
    assert.equal(isDailyUntilDone(['not-daily-until-done']), false);
    assert.equal(isDailyUntilDone(['daily-until-done-later']), false);
    assert.equal(isArchiveExempt(['keep-until-done-v2']), false);
    // A STRING (not an array) that contains the tag is not a tags array.
    assert.equal(isDailyUntilDone('daily-until-done' as any), false);
    assert.equal(isArchiveExempt('{keep-until-done}' as any), false);
  });
  it('UD-5 null / undefined / empty / non-string elements have no tags', () => {
    for (const v of [null, undefined, [], [null], [1], {}, [['daily-until-done']]]) {
      assert.equal(hasExactTag(v as any, 'daily-until-done'), false, JSON.stringify(v));
      assert.equal(isArchiveExempt(v as any), false);
    }
  });
  it('UD-6 keep-until-done exempts from archive but does NOT ask for a daily slot', () => {
    assert.equal(isDailyUntilDone(['keep-until-done']), false);
  });
});

describe('UD archive exemption wiring (D-2, D-7, Q-4)', () => {
  const s15 = src.indexOf('STEP 1.5: ARCHIVE STALE TASKS');
  const s16 = src.indexOf('STEP 1.6: ARCHIVE STALE EDUCATION TASKS');
  const after16 = src.indexOf('PULL EXTERNAL CALENDAR EVENTS', s16);
  const step15 = src.slice(s15, s16);
  const step16 = src.slice(s16, after16);

  it('UD-7 STEP 1.5 selects tags and skips exempt tasks BEFORE the DONE update', () => {
    assert.ok(s15 > 0 && s16 > s15 && after16 > s16);
    assert.match(step15, /\.select\('[^']*\btags\b[^']*'\)/);
    const guard = step15.indexOf('if (isArchiveExempt((stale as any).tags))');
    const write = step15.indexOf("status: 'DONE'");
    assert.ok(guard > 0 && write > guard, 'exemption sits before the archive write');
    assert.match(step15.slice(guard, write), /continue;/);
  });
  it('UD-8 STEP 1.6 (education / training) selects tags and skips exempt tasks BEFORE the DONE update', () => {
    assert.match(step16, /\.select\('[^']*\btags\b[^']*'\)/);
    const guard = step16.indexOf('if (isArchiveExempt((stale as any).tags))');
    const write = step16.indexOf("status: 'DONE'");
    assert.ok(guard > 0 && write > guard, 'exemption sits before the archive write');
    assert.match(step16.slice(guard, write), /continue;/);
  });
  it('UD-9 D-7: the untagged archive filters are unchanged (pushed_count >= 5, 30 days, priority keep)', () => {
    assert.match(step15, /\.gte\('pushed_count', 5\)/);
    assert.match(step15, /\.lt\('due_date', thirtyDaysAgoStr\)/);
    assert.match(step15, /is_priority === true \|\| stale\.priority === 'HIGH' \|\| stale\.priority === 'URGENT'/);
    assert.match(step16, /\.in\('category', \['EDUCATION', 'PROF_EDUCATION'\]\)/);
    assert.match(step16, /\.is\('assignment_id', null\)/);
  });

  // Behavioural model of both archive loops: the exemption is the only new branch.
  const archive15 = (rows: any[]) =>
    rows.filter((r) => !isArchiveExempt(r.tags))
      .filter((r) => !(r.is_priority === true || r.priority === 'HIGH' || r.priority === 'URGENT'))
      .map((r) => r.id);
  it('UD-10 D-2: tagged stale task kept, identical untagged task archived', () => {
    const base = { pushed_count: 6, due_date: '2026-10-01', priority: 'MEDIUM', is_priority: false };
    assert.deepEqual(
      archive15([
        { ...base, id: 'tagged', tags: ['daily-until-done'] },
        { ...base, id: 'training', tags: ['keep-until-done'] },
        { ...base, id: 'untagged', tags: [] },
        { ...base, id: 'nulltags', tags: null },
        { ...base, id: 'wrongcase', tags: ['Daily-Until-Done'] },
      ]),
      ['untagged', 'nulltags', 'wrongcase'],
    );
  });
});

describe('UD daily placement planner (D-3, D-4)', () => {
  it('UD-11 room in a preferred window: placed there, nothing displaced', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning', 'evening'] }],
      selected: [{ id: 'a', duration: 60, window: 'morning', tagged: false }],
      windowRemaining: { morning: 30, evening: 120 },
    });
    assert.deepEqual(plan.placed, [{ id: 'T', window: 'morning', displaced: [] }]);
    assert.deepEqual(plan.evicted, []);
    assert.deepEqual(plan.windowRemaining, { morning: 0, evening: 120 });
  });
  it('UD-12 preferred window full, a later allowed window has room: uses it, displaces nothing', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning', 'evening'] }],
      selected: [{ id: 'a', duration: 60, window: 'morning', tagged: false }],
      windowRemaining: { morning: 0, evening: 45 },
    });
    assert.deepEqual(plan.placed, [{ id: 'T', window: 'evening', displaced: [] }]);
    assert.deepEqual(plan.evicted, []);
  });
  it('UD-13 FULL DAY: displaces the LOWEST-ranked untagged candidate, not a higher one', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning'] }],
      selected: [
        { id: 'high', duration: 60, window: 'morning', tagged: false },
        { id: 'mid', duration: 60, window: 'morning', tagged: false },
        { id: 'low', duration: 60, window: 'morning', tagged: false },
      ],
      windowRemaining: { morning: 0 },
    });
    assert.deepEqual(plan.evicted, ['low']);
    assert.deepEqual(plan.placed, [{ id: 'T', window: 'morning', displaced: ['low'] }]);
    assert.deepEqual(plan.windowRemaining, { morning: 30 });
    assert.deepEqual(plan.unplaced, []);
  });
  it('UD-14 displaces only as many as needed, lowest first', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 90, windows: ['morning'] }],
      selected: [
        { id: 'high', duration: 60, window: 'morning', tagged: false },
        { id: 'mid', duration: 60, window: 'morning', tagged: false },
        { id: 'low', duration: 60, window: 'morning', tagged: false },
      ],
      windowRemaining: { morning: 0 },
    });
    assert.deepEqual(plan.evicted, ['low', 'mid']);
    assert.deepEqual(plan.windowRemaining, { morning: 30 });
  });
  it('UD-15 never displaces another tagged task or a protected (Tier A/B) one', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning'] }],
      selected: [
        { id: 'untagged', duration: 60, window: 'morning', tagged: false },
        { id: 'tierA', duration: 60, window: 'morning', tagged: false, protected: true },
        { id: 'otherTagged', duration: 60, window: 'morning', tagged: true },
      ],
      windowRemaining: { morning: 0 },
    });
    assert.deepEqual(plan.evicted, ['untagged']);
  });
  it('UD-16 only tagged / protected in the day (or only events = empty selection): unplaced, nothing evicted', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning'] }],
      selected: [{ id: 'otherTagged', duration: 60, window: 'morning', tagged: true }],
      windowRemaining: { morning: 0 },
    });
    assert.deepEqual(plan.evicted, []);
    assert.deepEqual(plan.unplaced, [{ id: 'T', reason: 'no_displaceable_room' }]);
    const empty = planDailyPlacement({ tagged: [{ id: 'T', duration: 30, windows: ['morning'] }], selected: [], windowRemaining: { morning: 0 } });
    assert.deepEqual(empty.unplaced, [{ id: 'T', reason: 'no_displaceable_room' }]);
  });
  it('UD-17 a candidate in a window the tagged task may not use is never displaced', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning'] }],
      selected: [{ id: 'eveningTask', duration: 60, window: 'evening', tagged: false }],
      windowRemaining: { morning: 0, evening: 0 },
    });
    assert.deepEqual(plan.evicted, []);
    assert.equal(plan.unplaced.length, 1);
  });
  it('UD-18 two tagged tasks on a full day: the second never displaces the first', () => {
    const plan = planDailyPlacement({
      tagged: [
        { id: 'T1', duration: 60, windows: ['morning'] },
        { id: 'T2', duration: 60, windows: ['morning'] },
      ],
      selected: [{ id: 'u', duration: 60, window: 'morning', tagged: false }],
      windowRemaining: { morning: 0 },
    });
    assert.deepEqual(plan.placed.map((p) => p.id), ['T1']);
    assert.deepEqual(plan.evicted, ['u']);
    assert.deepEqual(plan.unplaced, [{ id: 'T2', reason: 'no_displaceable_room' }]);
  });
  it('UD-19 D-4: the plan carries only id / window / displaced — no priority or is_priority', () => {
    const plan = planDailyPlacement({
      tagged: [{ id: 'T', duration: 30, windows: ['morning'] }],
      selected: [],
      windowRemaining: { morning: 60 },
    });
    assert.deepEqual(Object.keys(plan.placed[0]).sort(), ['displaced', 'id', 'window']);
  });
  it('UD-20 pure: inputs are not mutated', () => {
    const selected = [{ id: 'low', duration: 60, window: 'morning', tagged: false }];
    const windowRemaining = { morning: 0 };
    planDailyPlacement({ tagged: [{ id: 'T', duration: 30, windows: ['morning'] }], selected, windowRemaining });
    assert.deepEqual(selected, [{ id: 'low', duration: 60, window: 'morning', tagged: false }]);
    assert.deepEqual(windowRemaining, { morning: 0 });
  });
  it('UD-21 D-7: no tagged task means an identical plan (no evictions, remaining unchanged)', () => {
    const plan = planDailyPlacement({
      tagged: [],
      selected: [{ id: 'a', duration: 60, window: 'morning', tagged: false }],
      windowRemaining: { morning: 0, evening: 15 },
    });
    assert.deepEqual(plan, { placed: [], evicted: [], unplaced: [], windowRemaining: { morning: 0, evening: 15 } });
  });
});

describe('UD daily placement wiring in STEP 4 (D-3, D-4, D-7)', () => {
  const s4 = src.indexOf('STEP 4: SCORE and FILL');
  const ud = src.indexOf('DAILY-UNTIL-DONE (D-3', s4);
  const placementStep = src.indexOf('`PLACEMENT_${targetISO}`', s4);
  const s5 = src.indexOf('STEP 5: Call batch-calendar-scheduler', s4);
  const udBlock = src.slice(ud, placementStep);

  it('UD-22 the candidate fetch selects tags', () => {
    const s3 = src.indexOf('STEP 3: GATHER CANDIDATES');
    const sel = src.slice(s3, s4);
    assert.match(sel, /\.select\('[^']*\btags'\)\s*\n\s*\.in\('id', allCandidateIds\)/);
  });
  it('UD-23 the pass runs after the fill loop and before the scheduler payload is built', () => {
    assert.ok(s4 > 0 && ud > s4 && placementStep > ud && s5 > placementStep);
    assert.match(udBlock, /if \(untilDoneToPlace\.length > 0\)/, 'no tagged candidate = no-op (D-7)');
    assert.match(udBlock, /isDailyUntilDone\(\(t as any\)\.tags\) && !selectedCandidates\.includes\(t\)/);
    assert.match(udBlock, /selectedCandidates\.splice\(/, 'evicted candidates leave the scheduler payload');
    assert.match(udBlock, /selectedCandidates\.push\(t\)/, 'placed tagged task enters the scheduler payload');
  });
  it('UD-24 D-4: the pass writes no priority, is_priority or score', () => {
    assert.doesNotMatch(udBlock, /is_priority\s*[:=]/);
    assert.doesNotMatch(udBlock, /\.priority\s*=/);
    assert.doesNotMatch(udBlock, /\bpriority\s*:/);
    assert.doesNotMatch(udBlock, /\.score\s*[+\-]?=/);
    assert.doesNotMatch(udBlock, /\.update\(/, 'no DB write from the pass itself');
  });
  it('UD-25 Tier A/B assignments are protected from displacement', () => {
    assert.match(udBlock, /protected: tr === 'A' \|\| tr === 'B'/);
  });
});
