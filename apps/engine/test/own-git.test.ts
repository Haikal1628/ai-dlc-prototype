import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { sh } from "../src/proc";
import { stubAgents } from "../src/stub";
import { freshProject } from "./helpers";

/**
 * The engine's own git in a project that has commit hooks (husky and the like) and git settings of its own: a hook may refuse,
 * change files or never end, and a setting may change what a diff looks like. The project's checks are its `ci` commands.
 */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const FULL = ["Add a farewell message", "Users get a farewell message with their name when they leave."] as const;
const HOOKS = ["applypatch-msg", "pre-applypatch", "post-applypatch", "pre-commit", "pre-merge-commit", "prepare-commit-msg", "commit-msg", "post-commit", "post-checkout", "post-merge", "pre-push", "reference-transaction", "post-index-change"];
/** Set with git itself, as a person would: the engine's own `git` is what is under test. */
const config = async (dir: string, all: Record<string, string>) => { for (const [k, v] of Object.entries(all)) await sh(["git", "config", k, v], dir); };

/** A project whose hooks all refuse, and leave a line for each time one ran. */
async function hooked(name: string) {
  const dir = await freshProject(name), ran = `${dir}-home/hooks-ran.txt`, hooks = path.join(dir, ".husky/_");
  mkdirSync(hooks, { recursive: true });
  mkdirSync(path.dirname(ran), { recursive: true });
  for (const h of HOOKS) { const f = path.join(hooks, h); writeFileSync(f, `#!/bin/sh\necho ${h} >> "${ran.replaceAll("\\", "/")}"\necho "lint failed" >&2\nexit 1\n`); chmodSync(f, 0o755); }
  writeFileSync(path.join(hooks, ".gitignore"), "*\n");
  await config(dir, { "core.hooksPath": hooks.replaceAll("\\", "/") });
  return { dir, ran: () => (existsSync(ran) ? readFileSync(ran, "utf8").trim().split(/\r?\n/) : []) };
}
/** From the request to the merged change. */
async function toMerged(engine: Engine) {
  const id = (await engine.submit(RINA, ...FULL)).id;
  let r = await engine.advance(id);
  expect([r.stage, r.log.at(-1)?.text]).toEqual(["g1", expect.any(String)]);
  await engine.decideG1(id, RINA, "approve", "");
  r = await engine.advance(id);
  expect([r.stage, r.log.at(-1)?.text]).toEqual(["verified", expect.any(String)]);
  await engine.decideG2(id, DIMAS, "approve", "Evidence read");
  r = await engine.advance(id);
  expect([r.stage, r.log.at(-1)?.text]).toEqual(["merged", expect.any(String)]);
  return { id, r };
}

describe("the engine's own git in a project with hooks and settings of its own", () => {
  test("the hooks refuse everything: a request goes from start to merge all the same, and none of them ran", async () => {
    const t = await hooked("own-hooks");
    // They do refuse a person's own commit.
    expect((await sh(["git", "commit", "--allow-empty", "-m", "mine"], t.dir)).exit).not.toBe(0);
    const before = t.ran().length;
    expect(before).toBeGreaterThan(0);
    for (const worktrees of [undefined, `${t.dir}-work`]) await toMerged(new Engine({ dir: t.dir, home: `${t.dir}-home`, agents: stubAgents({ builds: [{ [`src/${worktrees ? "two" : "one"}.ts`]: "export const x = 1;\n" }] }), ...(worktrees ? { worktrees } : {}) }));
    expect(t.ran()).toHaveLength(before);
  });

  test("settings that change what git prints or ask for a person: the same files, line counts and patches as without them", async () => {
    const own = { "diff.noprefix": "true", "diff.mnemonicPrefix": "true", "color.ui": "always", "commit.gpgsign": "true", "gpg.program": "false", "tag.gpgsign": "true", "status.showUntrackedFiles": "no", "core.quotePath": "true", "diff.external": "false", "core.pager": "false" };
    const seen = [];
    for (const settings of [{}, own]) {
      const dir = await freshProject("own-settings");
      await config(dir, settings);
      const engine = new Engine({ dir, home: `${dir}-home`, agents: stubAgents() }), { id, r } = await toMerged(engine);
      const events = (await engine.since(id, {})).events;
      seen.push({ files: r.log.findLast((e) => e.evidence)!.evidence!.files, patches: events.filter((e) => e.patch).map((e) => [e.file, e.patch]) });
    }
    expect(seen[0]!.patches.length).toBeGreaterThan(0);
    expect(seen[1]).toEqual(seen[0]!);
  });

  test("every git the engine starts goes through `gitRun`, which sets this", () => {
    const src = path.join(import.meta.dir, "../src");
    const direct = readdirSync(src).filter((f) => f.endsWith(".ts") && f !== "git.ts" && /\[\s*"git"/.test(readFileSync(path.join(src, f), "utf8")));
    expect(direct).toEqual([]);
    expect(/\[\s*"git"/.test('sh(["git", "show"])')).toBe(true);
  });
});
