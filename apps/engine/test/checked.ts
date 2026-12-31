import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ciPlan, runChecks } from "../src/ci";
import { git, head, names } from "../src/git";
import { prepOf, scriptsOf } from "../src/packages";

export const T = 'import { expect, test } from "bun:test";\n', A = "test/acceptance/a.test.ts", B = "test/acceptance/b.test.ts";
export const PRICE = { "src/a.ts": "export const harga = 5000;\n", [A]: `${T}import { harga } from "../../src/a";\ntest("AC-1", () => expect(harga).toBe(5000));\n` }, WRONG = { "src/a.ts": "export const harga = 1;\n" };
export const pkg = (scripts: Record<string, string>, more = {}) => ({ "package.json": JSON.stringify({ name: "x", scripts, ...more }) });
/** A test of another tool; no file here imports one itself. */
export const VITEST = `import { test } from ${JSON.stringify("vitest")};\n`;
export const STARTER = [["git", "diff", "--check"]], TEST = [["bun", "run", "test"]];

/** A small project as it was and as a change leaves it, through the same checks a run gets. */
export async function checked(was: Record<string, string>, change: Record<string, string>, ci: string[][], locked: string[], stopped?: (why: string) => boolean) {
  const dir = mkdtempSync(path.join(tmpdir(), "aidlc-named-"));
  const commit = async (files: Record<string, string>) => {
    for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
    await git(dir, "add", "-A");
    await git(dir, "-c", "user.name=a", "-c", "user.email=a@b", "commit", "-q", "--allow-empty", "-m", "x");
    return head(dir);
  };
  await git(dir, "init", "-q", "-b", "main");
  const base = await commit({ ".gitignore": "node_modules/\n", ...was }), now = await commit(change);
  const plan = ciPlan(ci, locked, await names(dir, "ls-files"), scriptsOf(dir)), cfg = { ci: plan.commands, builderPaths: ["src/"], lockedPaths: ["test/acceptance/", "apps/web/test/acceptance/"], highRiskPaths: [], areas: [], sharedPaths: [] };
  const r = await runChecks(dir, cfg, prepOf(dir, ci), { base, head: now, locked, own: true, ci, extra: plan.extra, ...(plan.unrun ? { unrun: plan.unrun } : {}), ...(stopped ? { stopped } : {}) });
  return { ...r, dir, base, now, said: r.commands.map((c) => `${c.command} [${c.exit}]\n${c.tail}`).join("\n") };
}
