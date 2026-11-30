// WHAT:       journey checks for scripts/uat/run-uat.mjs: open the task detail modal the way Huddle's
//             "Open in journey" link does (/tasks?view=kanban&task=<id>) and record WHERE it crashes.
// WHY:        2026-11-30 the owner reported React error #130 ("element type is undefined") on every task
//             opened this way, old and new. The session cannot reach lovable.app; GitHub's runner can.
// SUPERSEDES: nothing
// SUPERSEDED-BY: nothing -- current
// EVIDENCE:   the verify-uat run log for this checks file
//
// READ-ONLY and PUBLIC-SAFE: this repo is public, so this module takes NO screenshots and prints NO page
// text. It prints only error messages, stack frames, and short excerpts of the served JS bundle around a
// stack frame (application code, not user data).
import { readFileSync, existsSync } from "node:fs";

const STORAGE_KEY = "sb-wwxgajrtmslzklnyplah-auth-token"; // src/integrations/supabase/client.ts
const TASK_ID = process.env.PROBE_TASK_ID || "347393cf-09ae-4f3d-adf3-7cbcd40525c4";

let origin = null;
const errors = [];

async function excerpt(url, line, col) {
  try {
    const js = await (await fetch(url)).text();
    const lines = js.split("\n");
    const l = lines[Math.max(0, line - 1)] || "";
    const at = Math.max(0, col - 1);
    return l.slice(Math.max(0, at - 700), at + 300).replace(/\s+/g, " ");
  } catch (e) {
    return "excerpt failed: " + e.message;
  }
}

async function signInAndOpen({ page, check }) {
  origin = new URL(page.url()).origin;
  page.on("pageerror", (e) => errors.push({ kind: "pageerror", msg: String(e.message), stack: String(e.stack || "") }));
  page.on("console", (m) => { if (m.type() === "error") errors.push({ kind: "console", msg: m.text(), stack: "" }); });
  const f = process.env.UAT_SESSION_FILE;
  if (!f || !existsSync(f)) { check("P1 signed in", false, "no UAT_SESSION_FILE"); return; }
  const session = JSON.parse(readFileSync(f, "utf8"));
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
  // 1) the board alone, no task param
  await page.goto(origin + "/tasks?view=kanban", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(8000);
  const boardCrashed = await page.getByText("Something went wrong").count();
  check("P2 /tasks?view=kanban renders without the error screen", boardCrashed === 0, `errors so far ${errors.length}`);
  // 2) the deep link Huddle builds
  const before = errors.length;
  await page.goto(`${origin}/tasks?view=kanban&task=${encodeURIComponent(TASK_ID)}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(10000);
  const linkCrashed = await page.getByText("Something went wrong").count();
  check("P3 deep link opens the task without the error screen", linkCrashed === 0, `new errors ${errors.length - before}`);
}

async function report({ check }) {
  const seen = new Set();
  for (const e of errors) {
    const key = e.msg.slice(0, 200);
    if (seen.has(key)) continue;
    seen.add(key);
    console.log(`--- ${e.kind}: ${e.msg.slice(0, 1500)}`);
    const text = `${e.stack}\n${e.msg}`;
    const frames = [...text.matchAll(/(https?:\/\/[^\s)]+\/assets\/[^\s):]+\.js):(\d+):(\d+)/g)].slice(0, 6);
    for (const [, url, line, col] of frames) {
      console.log(`    frame ${url.replace(origin, "")}:${line}:${col}`);
      console.log(`      code: ${await excerpt(url, Number(line), Number(col))}`);
    }
  }
  check("P4 crash details captured", errors.length > 0, `${errors.length} error(s), ${seen.size} distinct`);
}

export const checks = [signInAndOpen, report];
