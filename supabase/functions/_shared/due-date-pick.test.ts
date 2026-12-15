// WHAT:       Tests for due-date-pick.ts and its wiring into execute-tool parseAndCreateTasks.
// WHY:        An explicit "tomorrow" was overridden by the parser's "today" (owner 2026-12-14).
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   execute-tool logs 2026-12-15T02:07Z / 04:04Z (target 2026-12-15, raw_due 2026-12-14).
// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/due-date-pick.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickRawDueDate } from './due-date-pick.ts';

describe('an explicit target date beats the parser guess', () => {
  it('DD-1 the real case: target tomorrow (2026-12-15), parser said 2026-12-14 -> 2026-12-15', () => {
    assert.equal(pickRawDueDate('tomorrow', '2026-12-15', '2026-12-14'), '2026-12-15');
  });
  it('DD-2 no target from the caller: the parser date is used, as before', () => {
    assert.equal(pickRawDueDate(undefined, undefined, '2026-12-15'), '2026-12-15');
  });
  it('DD-3 no target and no parser date: null, as before', () => {
    assert.equal(pickRawDueDate(undefined, undefined, null), null);
  });
  it('DD-4 target given, parser silent: the target', () => {
    assert.equal(pickRawDueDate('2026-12-20', '2026-12-20', null), '2026-12-20');
  });
  it('DD-5 parseAndCreateTasks uses pickRawDueDate with the caller target', () => {
    const src = readFileSync(new URL('../execute-tool/index.ts', import.meta.url), 'utf8');
    assert.match(src, /rawDueDate = pickRawDueDate\(args\.target_date, targetDate, task\.due_date\);/);
  });
});
