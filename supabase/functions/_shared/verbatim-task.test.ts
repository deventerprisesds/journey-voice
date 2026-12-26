// WHAT:       Tests for verbatim-task.ts and its wiring into execute-tool quickCreateTask / parseAndCreateTasks.
// WHY:        Huddle's email auto-task sends the exact task; journey's parser rewrote and split it and was slower
//             than Huddle's wait (owner-approved fix 2026-12-26, "one owner per job").
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   huddle-extension-app docs/qc-evidence/AC-email-autotask-one-owner.md (AC-J*, S-J1..S-J8).
// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/verbatim-task.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isVerbatim, verbatimTasks } from './verbatim-task.ts';

const src = readFileSync(new URL('../execute-tool/index.ts', import.meta.url), 'utf8');
const defs = readFileSync(new URL('./tool-definitions.ts', import.meta.url), 'utf8');

describe('the verbatim flag is strict (S-J1..S-J6)', () => {
  it('S-J1 the JSON boolean true selects it', () => assert.equal(isVerbatim({ verbatim: true }), true));
  it('S-J2 absent keeps the parser', () => assert.equal(isVerbatim({ title: 'x' }), false));
  it('S-J3 false keeps the parser', () => assert.equal(isVerbatim({ verbatim: false }), false));
  it('S-J4 the string "true" keeps the parser', () => assert.equal(isVerbatim({ verbatim: 'true' }), false));
  it('S-J5 the number 1 keeps the parser', () => assert.equal(isVerbatim({ verbatim: 1 }), false));
  it('S-J6 a differently-cased key keeps the parser', () => assert.equal(isVerbatim({ Verbatim: true }), false));
  it('non-objects are never verbatim', () => {
    for (const v of [null, undefined, 'verbatim', true, 1]) assert.equal(isVerbatim(v), false);
  });
});

describe('verbatimTasks makes exactly one task, as written (AC-J1..J3, J15, S-J7, S-J8)', () => {
  it('AC-J1 the title is kept exactly', () => {
    assert.deepEqual(verbatimTasks("Approve or reject Ronnie Riley's timecard"), [{ title: "Approve or reject Ronnie Riley's timecard", description: null }]);
  });
  it('AC-J2 / S-J7 a sentence break and "or" are never split', () => {
    const t = 'You can add the user or reply to contact the requester. Also reject Y';
    const out = verbatimTasks(t);
    assert.equal(out.length, 1);
    assert.equal(out[0].title, t);
  });
  it('AC-J3 a description is carried; blank or missing is null', () => {
    assert.equal(verbatimTasks('A', 'From email: details')[0].description, 'From email: details');
    assert.equal(verbatimTasks('A', '   ')[0].description, null);
    assert.equal(verbatimTasks('A')[0].description, null);
    assert.equal(verbatimTasks('A', 42)[0].description, null);
  });
  it('AC-J15 an empty or whitespace title makes no task', () => {
    assert.deepEqual(verbatimTasks(''), []);
    assert.deepEqual(verbatimTasks('   '), []);
    assert.deepEqual(verbatimTasks(undefined), []);
  });
  it('S-J8 journey adds no clamp of its own (only surrounding whitespace is trimmed)', () => {
    const long = 'x'.repeat(300);
    assert.equal(verbatimTasks(`  ${long} `)[0].title, long);
  });
});

describe('wiring in execute-tool (AC-J8..J12)', () => {
  it('AC-J8 the parser call sits on the non-verbatim branch only', () => {
    const v = src.indexOf('if (isVerbatim(args)) {');
    const fetchAt = src.indexOf('/functions/v1/ai-task-parser');
    const elseAt = src.indexOf('} else {', v);
    assert.ok(v > 0, 'verbatim branch present');
    assert.ok(elseAt > v && fetchAt > elseAt, 'ai-task-parser is fetched only inside the else branch');
    assert.match(src.slice(v, elseAt), /tasks = verbatimTasks\(args\.text, \(args as any\)\.description\);/);
  });
  it('AC-J8 still exactly one parseAndCreateTasks and the plain createTask is untouched', () => {
    assert.equal(src.split('async function parseAndCreateTasks(').length - 1, 1);
    assert.match(src, /case 'create_task':/);
    assert.match(src, /async function createTask\(supabase: any, userId: string, args: any\): Promise<ExecuteToolResponse> \{/);
  });
  it('AC-J10 quickCreateTask forwards verbatim ONLY when the flag is the boolean true', () => {
    assert.match(src, /\.\.\.\(isVerbatim\(args\) \? \{ verbatim: true, description: typeof args\.description === 'string' \? args\.description : undefined \} : \{\}\),/);
  });
  it('AC-J11 / J12 / J13 both response entry kinds carry the matched task id, additively', () => {
    assert.match(src, /action: 'skipped', matched: d\.matchedTitle, method: d\.method, similarity: d\.similarity, matchedTaskId: d\.matchedTaskId \?\? null \}/);
    assert.match(src, /action: 'flagged', matched: dedupOutcome\.decision\.matchedTitle, method: dedupOutcome\.decision\.method, similarity: dedupOutcome\.decision\.similarity, matchedTaskId: dedupOutcome\.decision\.matchedTaskId \?\? null \}/);
  });
  it('AC-J9 the model-facing quick_create_task schema does not offer verbatim', () => {
    const at = defs.indexOf('name: "quick_create_task"');
    assert.ok(at > 0, 'quick_create_task definition found');
    const next = defs.indexOf('name: "', at + 10);
    const block = defs.slice(at, next > 0 ? next : undefined);
    assert.doesNotMatch(block, /\bverbatim\s*:/);
  });
});
