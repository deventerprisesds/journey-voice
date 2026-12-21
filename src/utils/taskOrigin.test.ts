// WHAT:       Tests for task traceability: the origin stamp builder, the Huddle context mapping the proxy
//             used to drop, the plain-language description agents will see, and the wiring that puts the
//             stamp on every task execute-tool, quick-add, chat, voice, Huddle and the direct writers create.
// WHY:        Owner 2026-12-20: "Task creation needs to be improved to be more traceable." Task eace1c41
//             (2026-12-14) could not be traced to the quick-add box or to a Huddle agent.
// SUPERSEDES: nothing.  SUPERSEDED-BY: nothing -- current.
// EVIDENCE:   .claude/actions.md ACT:task-origin.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildTaskOrigin,
  describeTaskOrigin,
  huddleOriginHint,
  TASK_ORIGIN_INPUT_MAX,
} from '../../supabase/functions/_shared/task-origin.ts';

const AT = '2026-12-21T12:00:00.000Z';
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('buildTaskOrigin', () => {
  it('quick-add hint + words', () => {
    assert.deepEqual(
      buildTaskOrigin({ hint: { via: 'taskos-quick-add' }, tool: 'parse_and_create_tasks', input: ' Send minor update to Jayson ', nowIso: AT }),
      { via: 'taskos-quick-add', tool: 'parse_and_create_tasks', input: 'Send minor update to Jayson', at: AT },
    );
  });
  it('huddle hint carries agent, chat and turn', () => {
    const o = buildTaskOrigin({ hint: { via: 'huddle', agent_id: 'cam-post', huddle_id: 'dm-cam-post', turn_id: 'u-1' }, tool: 'parse_and_create_tasks', input: 'x', nowIso: AT });
    assert.equal(o.via, 'huddle');
    assert.equal(o.agent_id, 'cam-post');
    assert.equal(o.huddle_id, 'dm-cam-post');
    assert.equal(o.turn_id, 'u-1');
  });
  it('no hint: phone and webrtc are voice-call; anything else is tool-unspecified (never null)', () => {
    assert.equal(buildTaskOrigin({ contextInterface: 'phone', nowIso: AT }).via, 'voice-call');
    assert.equal(buildTaskOrigin({ contextInterface: 'webrtc', nowIso: AT }).via, 'voice-call');
    assert.equal(buildTaskOrigin({ contextInterface: 'chat', nowIso: AT }).via, 'tool-unspecified');
    assert.equal(buildTaskOrigin({ nowIso: AT }).via, 'tool-unspecified');
  });
  it('untrusted hint: unknown via, "unrecorded" and non-string ids are refused', () => {
    assert.equal(buildTaskOrigin({ hint: { via: 'made-up' }, nowIso: AT }).via, 'tool-unspecified');
    assert.equal(buildTaskOrigin({ hint: { via: 'unrecorded' }, nowIso: AT }).via, 'tool-unspecified');
    const o = buildTaskOrigin({ hint: { via: 'huddle', agent_id: { evil: 1 }, turn_id: 42 }, nowIso: AT });
    assert.equal(o.agent_id, undefined);
    assert.equal(o.turn_id, undefined);
  });
  it('input and ids are capped', () => {
    const o = buildTaskOrigin({ hint: { via: 'huddle', agent_id: 'a'.repeat(500) }, input: 'w'.repeat(5000), nowIso: AT });
    assert.equal(o.input?.length, TASK_ORIGIN_INPUT_MAX);
    assert.equal(o.agent_id?.length, 200);
  });
});

describe('huddleOriginHint (the context huddle-proxy used to drop)', () => {
  it('maps Huddle context to an origin hint', () => {
    assert.deepEqual(huddleOriginHint({ source: 'huddle', huddleId: 'dm-iris-chase', agentId: 'iris-chase', turnId: 'u-9' }),
      { via: 'huddle', agent_id: 'iris-chase', huddle_id: 'dm-iris-chase', turn_id: 'u-9' });
  });
  it('missing or junk context still says huddle', () => {
    assert.deepEqual(huddleOriginHint(undefined), { via: 'huddle' });
    assert.deepEqual(huddleOriginHint({ agentId: 7 }), { via: 'huddle' });
  });
});

describe('describeTaskOrigin (what an agent or the owner reads)', () => {
  it('names the surface and the words', () => {
    assert.match(describeTaskOrigin({ via: 'taskos-quick-add', input: 'Send minor update to Jayson' }), /quick-add box from: "Send minor update to Jayson"/);
    assert.match(describeTaskOrigin({ via: 'huddle', agent_id: 'cam-post', huddle_id: 'dm-cam-post' }), /Huddle agent cam-post in chat dm-cam-post/);
    assert.match(describeTaskOrigin(null), /not recorded/);
    assert.match(describeTaskOrigin({ via: 'unrecorded' }), /does not record its origin/);
  });
});

describe('huddleOriginHint: EDS MCP and voice', () => {
  it('an EDS MCP call is recorded as mcp with its run, not as an Iris chat', () => {
    const h = huddleOriginHint({ source: 'huddle', agentId: 'iris-chase', huddleId: 'dm-iris-chase', channel: 'mcp', runId: 'mcp-dm-iris-chase-2026-12-21' });
    assert.equal(h.via, 'mcp');
    assert.equal(h.ref, 'eds-mcp:mcp-dm-iris-chase-2026-12-21');
    const o = buildTaskOrigin({ hint: h, tool: 'quick_create_task', input: 'x', nowIso: AT });
    assert.equal(o.via, 'mcp');
    assert.match(describeTaskOrigin(o), /MCP connector .*EDS MCP/);
  });
  it('a voice run is the call session and stays huddle', () => {
    const h = huddleOriginHint({ agentId: 'iris-chase', huddleId: 'dm-iris-chase', channel: 'voice', runId: 'call-1' });
    assert.equal(h.via, 'huddle');
    assert.equal(h.call_session_id, 'call-1');
  });
  it('no channel = unchanged chat behaviour', () => {
    assert.deepEqual(huddleOriginHint({ agentId: 'cam-post', huddleId: 'dm-cam-post' }), { via: 'huddle', agent_id: 'cam-post', huddle_id: 'dm-cam-post' });
  });
});

describe('wiring: every create path stamps an origin', () => {
  const et = read('supabase/functions/execute-tool/index.ts');
  it('parseAndCreateTasks puts the stamp on the insert payload', () => {
    assert.match(et, /user_id: userId,\n\s+\/\/ Traceability[^\n]*\n\s+origin: taskOrigin,/);
    assert.match(et, /const taskOrigin: TaskOrigin = origin \?\? buildTaskOrigin\(/);
  });
  it('create_task, parse_and_create_tasks and quick_create_task all pass an origin built from the caller context', () => {
    assert.equal((et.match(/buildTaskOrigin\(\{ hint: context\?\.origin, contextInterface: context\?\.interface/g) ?? []).length, 3);
    assert.match(et, /\} as any, timezone, origin\);/);
  });
  it('huddle-proxy forwards Huddle context instead of dropping it', () => {
    const hp = read('supabase/functions/huddle-proxy/index.ts');
    assert.match(hp, /const \{ toolName, args, caller, context: huddleContext \} = body/);
    assert.match(hp, /origin: huddleOriginHint\(huddleContext\)/);
  });
  it('quick-add and TaskOS chat identify themselves', () => {
    assert.match(read('src/components/QuickTaskInput.tsx'), /origin: \{ via: 'taskos-quick-add' \}/);
    assert.match(read('supabase/functions/hybrid-assistant-api/index.ts'), /origin: \{ via: 'taskos-chat' \}/);
  });
  it('direct writers stamp too', () => {
    assert.match(read('supabase/functions/_shared/work-session-pass.ts'), /origin: \{ via: 'work-session'/);
    assert.match(read('supabase/functions/nightly-assignment-sync/index.ts'), /origin: \{ via: 'assignment-sync'/);
    assert.match(read('supabase/functions/mcp/index.ts'), /payload\.origin = \{ via: "mcp"/);
    assert.match(read('src/lib/mcp/tools/create-task.ts'), /payload\.origin = \{ via: "mcp"/);
  });
  it('the migration adds the column and the unrecorded safety net', () => {
    const m = read('supabase/migrations/20261221120000_task_origin.sql');
    assert.match(m, /ADD COLUMN IF NOT EXISTS origin jsonb/);
    assert.match(m, /BEFORE INSERT ON public\.tasks/);
    assert.match(m, /'via', 'unrecorded'/);
  });
});

// Sweep, not a list: every file that inserts into public.tasks must stamp an origin, and every
// `via` it writes must be in TASK_ORIGIN_VIA. Added 2026-12-21 after verifier loop 2 found 13
// writers (web board, smart input, task dialog, Iris web voice, phone calls, deadline reminders,
// assignment sync, test tools) that the per-file list above never named, so they all landed as
// `unrecorded`. A new writer now fails here until it says where its tasks come from.
import { readdirSync, statSync } from 'node:fs';
import { TASK_ORIGIN_VIA } from '../../supabase/functions/_shared/task-origin.ts';

describe('sweep: no task writer is left unlabelled', () => {
  const root = new URL('../../', import.meta.url);
  const EXEMPT: Record<string, string> = {
    // Not imported anywhere; a saved copy of an older tool table.
    'src/utils/RealtimeVoiceAssistant.tools.backup.ts': 'dead backup file',
  };
  const files: string[] = [];
  const walk = (rel: string) => {
    for (const name of readdirSync(new URL(rel, root))) {
      const p = `${rel}${name}`;
      if (name === 'node_modules' || name.startsWith('.')) continue;
      if (statSync(new URL(p, root)).isDirectory()) walk(`${p}/`);
      else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(p);
    }
  };
  walk('src/');
  walk('supabase/functions/');
  const INSERT = /from\(\s*['"]tasks['"]\s*\)\s*\.(insert|upsert)\(/;
  const writers = files.filter((f) => INSERT.test(read(f)));

  it('finds the known writers (the sweep itself works)', () => {
    assert.ok(writers.length >= 15, `only ${writers.length} writers found: ${writers.join(', ')}`);
    assert.ok(writers.includes('src/components/KanbanBoard.tsx'));
    assert.ok(writers.includes('supabase/functions/twilio-voice-handler/index.ts'));
  });
  it('every writer stamps an origin', () => {
    const missing = writers.filter((f) => !EXEMPT[f] && !/\borigin(\??\s*:|\s*=[^=])|\.origin\s*=/.test(read(f)));
    assert.deepEqual(missing, [], `these files insert tasks with no origin: ${missing.join(', ')}`);
  });
  it('every via a writer writes is a known value', () => {
    const known = new Set<string>(TASK_ORIGIN_VIA);
    const bad: string[] = [];
    for (const f of writers) {
      for (const m of read(f).matchAll(/origin[^\n]{0,40}?via:\s*['"]([a-z-]+)['"]/g)) {
        if (!known.has(m[1])) bad.push(`${f}: ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
  });
  it('the database types know the column, so typed inserts can carry it', () => {
    const t = read('src/integrations/supabase/types.ts');
    assert.equal((t.match(/\n\s+origin\??: Json \| null\n\s+pushed_count/g) ?? []).length, 3);
  });
});

// quick_create_task advertised priority/category/duration and dropped all three (measured 2026-12-21
// through EDS MCP: LOW asked, MEDIUM stored). The caller's recognized values must reach the insert.
describe('quick_create_task honours the caller\'s priority, category and duration', () => {
  const et = read('supabase/functions/execute-tool/index.ts');
  const qc = et.slice(et.indexOf('async function quickCreateTask'), et.indexOf('// HTTP SERVER'));
  it('quickCreateTask passes recognized values as overrides', () => {
    assert.match(qc, /const p = recognizePriority\(args\.priority\);\n\s+if \(p\) overrides\.priority = p;/);
    assert.match(qc, /const c = recognizeCategory\(args\.category\);\n\s+if \(c\) overrides\.category = c;/);
    assert.match(qc, /overrides\.estimate_minutes = Math\.round\(d\)/);
    assert.match(qc, /auto_schedule: auto,\n\s+overrides,\n/);
  });
  it('parseAndCreateTasks puts the overrides on the insert ahead of the parser\'s values', () => {
    assert.match(et, /priority: args\.overrides\?\.priority \?\? normalizePriority\(task\.priority\),/);
    assert.match(et, /category: args\.overrides\?\.category \?\? normalizeCategory\(task\.category\),/);
    assert.match(et, /estimate_minutes: args\.overrides\?\.estimate_minutes \|\| task\.estimate_minutes/);
  });
});
