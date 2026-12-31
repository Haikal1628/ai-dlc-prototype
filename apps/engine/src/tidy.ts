import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CODE_FILE } from "@starterkit/shared/aidlc/structure";
import { underAny } from "@starterkit/shared/aidlc/writable";
import type { TidyAnswer, TidyAsk } from "../tools/tidy";
import { TEST_SETUP, type CiCommand } from "./ci";
import { gitRun, movedFiles, names } from "./git";
import { projectEnv, sh } from "./proc";

/**
 * Format and lint in CI (PRD 19.4 S-4), only for a project that has Prettier or ESLint among its packages: what a machine can put right
 * the Orchestrator puts right, before the tests run, and what is left goes back to the Software Engineer. Only files this change touched.
 */
export const TIDY_COMMAND = "format and lint check";
const TOOL = path.resolve(import.meta.dir, "../tools/tidy.ts"), LIMIT_MS = 300_000;
const TOOLS = ["prettier", "eslint"] as const;
/** What a package.json says about one of the tools: its version, its plugins and its settings. */
function entries(text: string | null, tool: string): string {
  try {
    const p = JSON.parse(text ?? "") as Record<string, unknown>, of = (l: unknown) => Object.entries((l ?? {}) as object).filter(([n]) => n.includes(tool));
    return JSON.stringify([of(p.dependencies), of(p.devDependencies), p[tool], p[`${tool}Config`]]);
  } catch { return ""; }
}

/** `files`: what each file holds after it was formatted; it stays in the change, whatever the checks left there. */
export interface Tidied { command: CiCommand; files: Map<string, string> }

/** Tidies the files of `base..head` in the working copy; null when the project has neither tool or the change touches no such file. */
export async function tidyChange(dir: string, o: { base: string; head: string; locked: readonly string[]; generated: (files: string[]) => Promise<readonly string[]>; signal?: AbortSignal }): Promise<Tidied | null> {
  let has: (name: string) => boolean;
  try {
    const p = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as Record<string, Record<string, unknown> | undefined>;
    has = (name) => [p.dependencies, p.devDependencies].some((l) => l?.[name] !== undefined);
  } catch { return null; }
  const format = has("prettier"), lint = has("eslint");
  if (!format && !lint) return null;
  const diff = (filter: string) => names(dir, "diff", "--name-only", "--no-renames", `--diff-filter=${filter}`, `${o.base}..${o.head}`);
  const added = await diff("A"), changed = await diff("M"), all = [...added, ...changed];
  // How the tests run is guarded while they do: those files are left as they are.
  let files = all.filter((f) => CODE_FILE.test(f) && !f.startsWith(".aidlc/") && !underAny(f, o.locked) && !TEST_SETUP.test(f) && existsSync(path.join(dir, f)));
  const made = new Set(files.length ? await o.generated(files) : []);
  files = files.filter((f) => !made.has(f));
  if (!files.length) return null;
  const before = async (file: string) => { const r = await gitRun(["show", `${o.base}:${file}`], dir); return r.exit === 0 ? r.stdout ?? r.out : null; };
  const moved = await movedFiles(dir, o.base, o.head);
  const ask: TidyAsk = { format, lint, files: await Promise.all(files.map(async (file) => {
    const was = added.includes(file) ? moved.get(file) : file;
    return { file, base: was === undefined ? null : await before(was) };
  })) };
  const tmp = mkdtempSync(path.join(tmpdir(), "aidlc-tidy-")), home = path.join(tmp, "home"), [given, answered] = [path.join(tmp, "ask.json"), path.join(tmp, "answer.json")];
  try {
    mkdirSync(home);
    writeFileSync(given, JSON.stringify(ask));
    // Without that flag Bun would fetch a package that is not there from the internet, in any version.
    const r = await sh([process.execPath, "--no-install", TOOL, given, answered], dir, LIMIT_MS, projectEnv(home), { group: true, signal: o.signal });
    if (o.signal?.aborted) return null;
    let a: TidyAnswer | null = null;
    try { a = JSON.parse(readFileSync(answered, "utf8")) as TidyAnswer; } catch { /* it broke off: said below */ }
    const done = new Map(Object.entries(a?.formatted ?? {}).filter(([f]) => files.includes(f)));
    putTidied(dir, done);
    // Settings that do not work hold only a change that touched them; what another request left is said to QA.
    const mine: string[] = [];
    for (const t of TOOLS) if (all.some((f) => new RegExp(`^\\.?${t}`).test(path.posix.basename(f))) || (all.includes("package.json") && entries(await before("package.json"), t) !== entries(readFileSync(path.join(dir, "package.json"), "utf8"), t))) mine.push(t);
    const broken = a ? Object.entries(a.broken).map(([tool, why]) => ({ own: mine.includes(tool), said: `${tool} could not run: ${why.trim().replace(/\.$/, "")}` }))
      : [{ own: mine.length > 0, said: `The check broke off${r.stopped === "time" ? ` after ${LIMIT_MS / 60_000} minutes` : ""}: ${r.out.trim().split(/\r?\n/).slice(-6).join("\n")}` }];
    const problems = [...a?.problems ?? [], ...broken.filter((b) => b.own).map((b) => b.said)], told = problems.slice(0, 30);
    const tail = [
      ...(done.size ? [`The Orchestrator put these in the project's own format: ${[...done.keys()].slice(0, 20).join(", ")}${done.size > 20 ? ` and ${done.size - 20} more` : ""}.`] : []),
      ...broken.filter((b) => !b.own).map((b) => `NOTE ${b.said}. This change did not touch its settings.`),
      ...told.map((p) => `PROBLEM ${p}`), ...(problems.length > told.length ? [`and ${problems.length - told.length} more`] : []),
    ];
    return { files: done, command: { command: TIDY_COMMAND, exit: problems.length ? 1 : 0, ms: r.ms, tail: tail.join("\n") || `${files.length} files looked at, nothing to put right.` } };
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}
/** Puts the formatted files back as they were formatted, whatever a check wrote over them since. */
export function putTidied(dir: string, files: ReadonlyMap<string, string>): void {
  for (const [f, text] of files) writeFileSync(path.join(dir, f), text);
}
