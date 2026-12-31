import { existsSync, lstatSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { git, gitRun, head, lineCounts, names, ORCHESTRATOR, PLAIN } from "./git";
import { holdIgnored } from "./leftovers";
import type { Area } from "@starterkit/shared/aidlc/run";
import { deployOnlyChange, PROJECT_FILE, type ProjectConfig } from "./project";
import { mayWriteCode, underAny } from "@starterkit/shared/aidlc/writable";
import { PRODUCT_PRD, productMay } from "./product-files";
import { EVIDENCE_SCREENS_FILE, SCREENS_FILE } from "./screens";

/** Files that are no text to begin with. Any other one has to be readable: an ending nobody knows may be code too. */
const BINARY = /\.(?:png|jpe?g|gif|webp|avif|ico|icns|bmp|tiff?|heic|woff2?|ttf|otf|eot|pdf|docx?|xlsx?|pptx?|zip|gz|tgz|br|zst|7z|rar|tar|wasm|mp[34]|m4[av]|webm|og[gav]|wav|flac|mov|avi|sqlite3?|db|lockb|jar|keystore|jks|p12|pfx|psd|ai|fig|sketch|glb|bin|exe|dll|so|dylib|node|class|pyc|parquet|onnx)$/i;
/**
 * The deterministic gate between an agent and the run branch (PRD §8.2, local form). An agent edits files; it never
 * commits. The gate stages the change and checks it: kill switch absent, no commit by the agent, every file inside the
 * role's paths, no locked acceptance test touched, the diff within the size limit (the documents and sketches in the run's
 * own folder do not count against it). A refused change is undone, so the branch keeps only what passed. Fail closed:
 * anything unexpected refuses.
 */
/**
 * `architect`, `designer`: their own file in the run folder only; `causeFinder`: the Solution Architect while the change is built; `product`: the documents of a product plan, which the engine puts there. `qa` stands for every read-only role (QA, Security).
 * Locked tests come from the System Analyst alone, before G1 (PRD 1.06: no second set written after it), and only this
 * run's own: one that main already holds is changed by a person alone (PRD 7.3).
 */
export type GateRole = "planner" | "replanner" | "builder" | "qa" | "architect" | "causeFinder" | "designer" | "product";
/**
 * `area`: the run's own area as it was resolved at run start (contract 0.79 section 3.3); absent: the whole app.
 * `from`: the commit of main the run is measured against, whose locked tests are not this run's; absent: `base`.
 */
export interface GateInput { role: GateRole; runId: number; cfg: ProjectConfig; base: string; killFile: string; area?: Area; from?: string }
/** The UI/UX Designer also writes its rough sketch (pesanan C4 a). */
const OWN_FILE: Partial<Record<GateRole, readonly string[]>> = { architect: ["architecture-review.md", "structure.md"], causeFinder: ["root-cause.md"], designer: ["design.md", "sketch.svg"] };
const RESERVED = ["change.diff", "deploy-guide.md", "structure-rules.md", "requirements.md", "architecture-review.md", "root-cause.md", EVIDENCE_SCREENS_FILE, "design.md", "sketch.svg", "security-review.md", "qa-verdict.json", "evidence.md", "events.jsonl", "request.md"];
/**
 * `lines`: every line of the change, the run's documents included.
 * `shared`: the changed files under the project's shared folders, for a run with an area (allowed, and a full-path change).
 * `kept`: a refusal for size or for the area alone keeps the files this role may write, as a patch, so the next try goes on
 * from them instead of paying for the same work again (first real web run, 23 Dec 2026). The gate judges it all again.
 * `outsideArea`: the refusal is the Software Engineer writing outside the run's area, which goes back as a rework.
 */
export type GateResult = { ok: true; files: string[]; lines: number; shared: string[] } | { ok: false; reason: string; outsideArea?: true; kept?: string };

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

export const under = (file: string, dirs: readonly string[]) => dirs.some((d) => file === d || file.startsWith(d.endsWith("/") ? d : `${d}/`));
/** Where the Software Engineer may write in this project (a run's area narrows it further). */
export const builderMay = (file: string, cfg: Pick<ProjectConfig, "builderPaths" | "lockedPaths">) => mayWriteCode(file, cfg);
/** The run's own folder: its documents and sketches, never code. */
const runFolder = (i: GateInput) => `.aidlc/runs/${i.runId}/`;
function allowed(role: GateRole, file: string, i: GateInput): boolean {
  const own = [runFolder(i)];
  // The Planner writes its own artifacts, never another role's file or the Orchestrator's (a security review it wrote would pass for one).
  if (role === "planner") return under(file, [...own, ...i.cfg.lockedPaths]) && !RESERVED.some((f) => file === `${own[0]}${f}`);
  // A replan rewrites the plan, the tasks and the screens QA gets to see (a wrong word in them would hold every try back); the
  // Goal Baseline, spec and locked tests change only through G1 (design review 2026-12-16).
  if (role === "replanner") return ["plan.md", "tasks.md", SCREENS_FILE].some((f) => file === `${own[0]}${f}`);
  if (role === "builder") return builderMay(file, i.cfg);
  if (role === "product") return productMay(file, own[0]!);
  return (OWN_FILE[role] ?? []).some((f) => file === `${own[0]}${f}`);
}
const ROLE: Record<GateRole, string> = {
  planner: "System Analyst", replanner: "System Analyst (replan)", builder: "Software Engineer", qa: "QA Engineer", architect: "Solution Architect", causeFinder: "Solution Architect",
  designer: "UI/UX Designer", product: "work on the product's plan",
};

/** The working copy as it was at `base`: nothing an agent wrote stays. */
export async function undo(dir: string, base: string) {
  await git(dir, "reset", "-q", "--hard", base);
  await git(dir, "clean", "-q", "-fd");
}

export async function gate(dir: string, i: GateInput): Promise<GateResult> {
  const refuse = async (reason: string, outsideArea = false, keep: string[] = []): Promise<GateResult> => {
    const patch = keep.length ? (await git(dir, "diff", ...PLAIN, "--cached", "--binary", "--no-renames", i.base, "--", ...keep.map((f) => `:(literal)${f}`))).stdout ?? "" : "";
    await undo(dir, i.base);
    return { ok: false, reason, ...(outsideArea ? { outsideArea: true as const } : {}), ...(patch.trim() ? { kept: patch } : {}) };
  };
  /** What this role may write in this run: the part of a refused change worth keeping. */
  const mayWrite = (f: string) => !under(f, i.cfg.lockedPaths) && allowed(i.role, f, i) && (i.role !== "builder" || !i.area || under(f, i.area.paths) || under(f, i.cfg.sharedPaths));
  const shared: string[] = [];
  try {
    if (existsSync(i.killFile)) return await refuse("The kill switch is active: no change is applied.");
    if ((await head(dir)) !== i.base) return await refuse("The agent made a commit itself; only the Orchestrator commits.");
    await holdIgnored(dir, i.cfg.lockedPaths);
    await git(dir, "add", "-A");
    // A folder with a git file of its own goes in as one link: what is in it would pass unseen.
    for (const row of ((await git(dir, "diff", ...PLAIN, "--cached", "--raw", "-z", "--no-renames", i.base)).stdout ?? "").matchAll(/:(\d+) 160000 [^\0]*\0([^\0]+)/g)) {
      if (row[1] === "160000") continue;
      const own = path.join(dir, row[2]!, ".git");
      // `git clean` leaves such a folder alone, so without that file it goes with the rest.
      if (lstatSync(own, { throwIfNoEntry: false })?.isFile()) rmSync(own);
      return await refuse(`The ${ROLE[i.role]} changed a path it is not allowed to touch: ${row[2]}/.git.`);
    }
    const rows = await lineCounts(dir, i.base, "--cached");
    // One NUL makes git take a file for a binary one: whoever judges the change would read that it differs, and none of its lines.
    for (const { path: file, added, removed } of rows) if (!added && !removed && !BINARY.test(file) && ((await gitRun(["show", `:${file}`], dir)).stdout ?? "").includes("\0")) {
      return await refuse(`The ${ROLE[i.role]} saved a file nobody can read as text: ${file}. It holds a NUL character or is not UTF-8.`);
    }
    let lines = 0;
    const files: string[] = [];
    for (const { path: file, added, removed } of rows) {
      files.push(file);
      lines += added + removed;
      if (underAny(file, i.cfg.lockedPaths) && (i.role !== "planner" || (await gitRun(["cat-file", "-e", `${i.from ?? i.base}:${file}`], dir)).exit === 0)) {
        return await refuse(`The ${ROLE[i.role]} changed a locked acceptance test: ${file}.`);
      }
      if (i.role === "builder" && file === `.aidlc/runs/${i.runId}/tasks.md`) {
        // A tasks.md the Planner never committed is not the Builder's to create (git show fails: refused).
        const was = await gitRun(["show", `${i.base}:${file}`], dir);
        const now = path.join(dir, file);
        if (was.exit !== 0 || !existsSync(now) || !ticksOnly(was.out, readFileSync(now, "utf8"))) return await refuse(`The Software Engineer may only tick boxes in tasks.md: ${file}.`);
        continue;
      }
      // A request that changes a rule of the product changes its PRD too (PRD 19.2), when the project has one; approved with the plan.
      if (i.role === "planner" && file === PRODUCT_PRD && existsSync(path.join(dir, file)) && (await gitRun(["cat-file", "-e", `${i.from ?? i.base}:${file}`], dir)).exit === 0) continue;
      if (i.role === "builder" && file === PROJECT_FILE) {
        // Its deploy settings only, on a settings file main already has (kontrak G3 section 9).
        const was = await gitRun(["show", `${i.base}:${file}`], dir);
        const now = path.join(dir, file);
        if (was.exit !== 0 || !existsSync(now) || !deployOnlyChange(was.stdout ?? was.out, readFileSync(now, "utf8"))) {
          return await refuse(`The Software Engineer may only change the deploy settings in ${PROJECT_FILE}.`);
        }
        continue;
      }
      if (i.role === "builder" && file === `${runFolder(i)}${EVIDENCE_SCREENS_FILE}`) continue; // states for QA to see, its own
      if (!allowed(i.role, file, i)) return await refuse(`The ${ROLE[i.role]} changed a path it is not allowed to touch: ${file}.`);
      // A run for one area (section 3.3): its own folders, or the shared ones; never another area's, nor code no area holds.
      if (i.role === "builder" && i.area && !under(file, i.area.paths)) {
        if (under(file, i.cfg.sharedPaths)) { shared.push(file); continue; }
        const other = i.cfg.areas.find((a) => a.id !== i.area!.id && under(file, a.paths));
        return await refuse(other
          ? `The change touches the area ${other.name}, which this request is not for: ${file}.`
          : `The change is outside the area ${i.area.name}, which this request is for: ${file}.`, true, rows.map((x) => x.path).filter(mayWrite));
      }
    }
    return { ok: true, files, lines, shared };
  } catch (e) {
    return refuse(`The gate could not check the change: ${(e as Error).message}`);
  }
}

/** The Orchestrator commits what passed the gate (and its own run files) to the run branch. */
export async function apply(dir: string, message: string): Promise<string> {
  await holdIgnored(dir);
  await git(dir, "add", "-A");
  if ((await names(dir, "diff", "--cached", "--name-only")).length) await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", message);
  return head(dir);
}
