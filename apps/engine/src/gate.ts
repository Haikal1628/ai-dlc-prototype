import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { git, head, ORCHESTRATOR } from "./git";
import { sh } from "./proc";
import { deployOnlyChange, PROJECT_FILE, type ProjectConfig } from "./project";

/**
 * The deterministic gate between an agent and the run branch (PRD §8.2, local form). An agent edits files; it never
 * commits. The gate stages the change and checks it: kill switch absent, no commit by the agent, every file inside the
 * role's paths, no locked acceptance test touched, the diff within the size limit. A refused change is undone, so the
 * branch keeps only what passed. Fail closed: anything unexpected refuses.
 */
/**
 * `analyst`, `architect`, `designer`: their own file in the run folder only. `testAutomation`: new files under the locked
 * test paths only (never an existing locked test, never app code). `qa` stands for every read-only role (QA, Security).
 */
export type GateRole = "planner" | "replanner" | "builder" | "qa" | "analyst" | "architect" | "designer" | "testAutomation";
export interface GateInput { role: GateRole; runId: number; cfg: ProjectConfig; base: string; killFile: string }
const OWN_FILE: Partial<Record<GateRole, string>> = { analyst: "requirements.md", architect: "architecture-review.md", designer: "design.md" };
const RESERVED = ["change.diff", "requirements.md", "architecture-review.md", "design.md", "security-review.md", "qa-verdict.json", "evidence.md", "events.jsonl", "request.md"];
export type GateResult = { ok: true; files: string[]; lines: number } | { ok: false; reason: string };

/**
 * Design decision (a), 2026-12-18: the Builder may tick its own run's tasks.md checkboxes, nothing else. `after` passes
 * only when every line is the same as `before` but for "[ ]" becoming "[x]" on an existing checklist line: no untick, no
 * changed title, no added or removed line.
 */
const BOX = /^(\s*(?:[-*+]|\d+[.)])\s+)\[ \](\s.*)?$/;
export function ticksOnly(before: string, after: string): boolean {
  const lf = (s: string) => s.replace(/\r\n/g, "\n");
  const a = lf(before).split("\n"), b = lf(after).split("\n");
  if (a.length !== b.length || a.every((line, i) => b[i] === line)) return false;
  return a.every((line, i) => {
    if (b[i] === line) return true;
    const m = BOX.exec(line);
    return !!m && b[i] === `${m[1]}[x]${m[2] ?? ""}`;
  });
}

const under = (file: string, dirs: string[]) => dirs.some((d) => file === d || file.startsWith(d.endsWith("/") ? d : `${d}/`));
function allowed(role: GateRole, file: string, i: GateInput): boolean {
  const own = [`.aidlc/runs/${i.runId}/`];
  // The Planner writes its own artifacts, never another role's file or the Orchestrator's (a security review it wrote would pass for one).
  if (role === "planner") return under(file, [...own, ...i.cfg.lockedPaths]) && !RESERVED.some((f) => file === `${own[0]}${f}`);
  // A replan rewrites plan and tasks only; the Goal Baseline, spec and locked tests change only through G1 (design review 2026-12-16).
  if (role === "replanner") return file === `${own[0]}plan.md` || file === `${own[0]}tasks.md`;
  if (role === "builder") return under(file, i.cfg.builderPaths) && !under(file, i.cfg.lockedPaths) && !file.startsWith(".aidlc/");
  if (role === "testAutomation") return under(file, i.cfg.lockedPaths);
  const own1 = OWN_FILE[role];
  return !!own1 && file === `${own[0]}${own1}`;
}
const ROLE: Record<GateRole, string> = {
  planner: "Planner", replanner: "Planner (replan)", builder: "Builder", qa: "QA", analyst: "Business Analyst", architect: "Solution Architect",
  designer: "UI/UX Designer", testAutomation: "QA Automation Engineer",
};

async function undo(dir: string, base: string) {
  await git(dir, "reset", "-q", "--hard", base);
  await git(dir, "clean", "-q", "-fd");
}

export async function gate(dir: string, i: GateInput): Promise<GateResult> {
  const refuse = async (reason: string): Promise<GateResult> => { await undo(dir, i.base); return { ok: false, reason }; };
  try {
    if (existsSync(i.killFile)) return await refuse("The kill switch is active: no change is applied.");
    if ((await head(dir)) !== i.base) return await refuse("The agent made a commit itself; only the Orchestrator commits.");
    await git(dir, "add", "-A");
    const rows = (await git(dir, "diff", "--cached", "--numstat", "--no-renames")).out.trim().split(/\r?\n/).filter(Boolean);
    const added = i.role === "testAutomation" ? (await git(dir, "diff", "--cached", "--name-only", "--no-renames", "--diff-filter=A")).out.trim().split(/\r?\n/) : [];
    let lines = 0;
    const files: string[] = [];
    for (const row of rows) {
      const [add, del, file] = row.split("\t") as [string, string, string];
      files.push(file);
      lines += (Number(add) || 0) + (Number(del) || 0);
      if (i.role !== "planner" && under(file, i.cfg.lockedPaths) && !(i.role === "testAutomation" && added.includes(file))) return await refuse(`The ${ROLE[i.role]} changed a locked acceptance test: ${file}.`);
      if (i.role === "builder" && file === `.aidlc/runs/${i.runId}/tasks.md`) {
        // A tasks.md the Planner never committed is not the Builder's to create (git show fails: refused).
        const was = await sh(["git", "show", `${i.base}:${file}`], dir);
        const now = path.join(dir, file);
        if (was.exit !== 0 || !existsSync(now) || !ticksOnly(was.out, readFileSync(now, "utf8"))) return await refuse(`The Software Engineer may only tick boxes in tasks.md: ${file}.`);
        continue;
      }
      if (i.role === "builder" && file === PROJECT_FILE) {
        // Its deploy settings only, on a settings file main already has (kontrak G3 section 9).
        const was = await sh(["git", "show", `${i.base}:${file}`], dir);
        const now = path.join(dir, file);
        if (was.exit !== 0 || !existsSync(now) || !deployOnlyChange(was.stdout ?? was.out, readFileSync(now, "utf8"))) {
          return await refuse(`The Software Engineer may only change the deploy settings in ${PROJECT_FILE}.`);
        }
        continue;
      }
      if (!allowed(i.role, file, i)) return await refuse(`The ${ROLE[i.role]} changed a path it is not allowed to touch: ${file}.`);
    }
    if (lines > i.cfg.maxDiffLines) return await refuse(`The change has ${lines} lines, over the limit of ${i.cfg.maxDiffLines}.`);
    return { ok: true, files, lines };
  } catch (e) {
    return refuse(`The gate could not check the change: ${(e as Error).message}`);
  }
}

/** The Orchestrator commits what passed the gate (and its own run files) to the run branch. */
export async function apply(dir: string, message: string): Promise<string> {
  await git(dir, "add", "-A");
  const staged = (await git(dir, "diff", "--cached", "--name-only")).out.trim();
  if (staged) await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", message);
  return head(dir);
}
