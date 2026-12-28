import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { allowPushToMain, removeSetupFolder, setupRepo, STARTER_MESSAGE } from "../../new-project-setup";

// F-A5 (design option C): the job that makes the project's folder. It may run again after a crash: never a second folder,
// never a second commit, and it removes only a folder it made itself.
let base = "", root = "";
const ID = "0194f0b0-0000-7000-8000-000000000001";
const run = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const source = (files: Record<string, string>) => {
  const dir = path.join(base, "src-" + Object.keys(files).length + "-" + Math.random().toString(36).slice(2, 7));
  mkdirSync(dir, { recursive: true });
  run(dir, "init", "-q", "-b", "main");
  for (const [f, s] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), s);
  }
  run(dir, "add", "-A");
  run(dir, "commit", "-q", "-m", "init");
  return dir.replaceAll("\\", "/");
};
const target = () => path.join(root, "shop");
const log = () => run(target(), "log", "--format=%s", "main").split("\n");
const settings = () => JSON.parse(run(target(), "show", "main:.aidlc/project.json"));

beforeEach(() => {
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-setup-")));
  root = path.join(base, "projects");
  mkdirSync(root);
});
afterEach(() => { if (base) rmSync(base, { recursive: true, force: true }); }); // rmSync("") empties the working folder

describe("setupRepo", () => {
  it("Start empty: a new repository on main with the starter settings as its first commit", async () => {
    expect(await setupRepo({ kind: "empty" }, { root, slug: "shop", projectId: ID })).toMatchObject({ ok: true });
    expect(run(target(), "branch", "--show-current")).toBe("main");
    expect(log()).toEqual([STARTER_MESSAGE]);
    expect(settings()).toMatchObject({ builderPaths: ["src/", "test/", "index.html", "package.json", "README.md", ".gitignore"], maxDiffLines: 400 });
  });

  it("a folder: copied with the source as origin; the starter commit reads the repository's own parts and test script", async () => {
    const src = source({ "src/a.ts": "1", "package.json": JSON.stringify({ scripts: { test: "bun test" } }) });
    expect(await setupRepo({ kind: "folder", path: src }, { root, slug: "shop", projectId: ID })).toMatchObject({ ok: true });
    expect(run(target(), "remote", "get-url", "origin").replaceAll("\\", "/")).toBe(src);
    expect(log()).toEqual([STARTER_MESSAGE, "init"]);
    expect(settings()).toMatchObject({ ci: [["bun", "test"]], builderPaths: ["package.json", "src/", "test/", "index.html", "README.md", ".gitignore"] });
    // Nothing is pushed: the source has no new commit.
    expect(run(src, "log", "--format=%s", "main")).toBe("init");
  });

  it("a repository that already has its settings gets no starter commit", async () => {
    const src = source({ ".aidlc/project.json": JSON.stringify({ ci: [["make"]], builderPaths: ["lib/"] }), "lib/x": "1" });
    await setupRepo({ kind: "folder", path: src }, { root, slug: "shop", projectId: ID });
    expect(log()).toEqual(["init"]);
  });

  it("an empty GitHub repository is Start empty, with the address as origin", async () => {
    const out = await setupRepo({ kind: "github", url: "https://github.com/someone/empty.git", owner: "someone", repo: "empty", empty: true }, { root, slug: "shop", projectId: ID });
    expect(out).toMatchObject({ ok: true });
    expect(run(target(), "remote", "get-url", "origin")).toBe("https://github.com/someone/empty.git");
    expect(log()).toEqual([STARTER_MESSAGE]);
  });

  it("run again after it finished, or after a crash mid-copy: one folder, one starter commit", async () => {
    const src = source({ "src/a.ts": "1" });
    const o = { root, slug: "shop", projectId: ID };
    await setupRepo({ kind: "folder", path: src }, o);
    expect(await setupRepo({ kind: "folder", path: src }, o)).toMatchObject({ ok: true });
    expect(log()).toEqual([STARTER_MESSAGE, "init"]);
    // A crash during the copy leaves only the half-made copy beside it, which the next try clears.
    rmSync(target(), { recursive: true, force: true });
    mkdirSync(path.join(root, `.shop.setup-${ID}`, "half"), { recursive: true });
    expect(await setupRepo({ kind: "folder", path: src }, o)).toMatchObject({ ok: true });
    expect(existsSync(path.join(root, `.shop.setup-${ID}`))).toBe(false);
    expect(log()).toEqual([STARTER_MESSAGE, "init"]);
  });

  it("a folder that is not this project's is never used or touched", async () => {
    mkdirSync(target());
    writeFileSync(path.join(target(), "keep.txt"), "mine");
    expect(await setupRepo({ kind: "empty" }, { root, slug: "shop", projectId: ID })).toMatchObject({ ok: false, error: expect.stringContaining("already") });
    expect(readFileSync(path.join(target(), "keep.txt"), "utf8")).toBe("mine");
  });

  it("a source whose .aidlc is a file fails in words, writing nothing outside the copy (review I5)", async () => {
    const src = source({ ".aidlc": "not a folder", "README.md": "x" });
    const out = await setupRepo({ kind: "folder", path: src }, { root, slug: "shop", projectId: ID });
    expect(out).toMatchObject({ ok: false, error: expect.stringContaining(".aidlc") });
  });

  it("a source that can't be copied fails in words and leaves nothing behind", async () => {
    const out = await setupRepo({ kind: "folder", path: path.join(base, "gone").replaceAll("\\", "/") }, { root, slug: "shop", projectId: ID });
    expect(out).toMatchObject({ ok: false });
    expect(existsSync(target())).toBe(false);
    expect(existsSync(path.join(root, `.shop.setup-${ID}`))).toBe(false);
  });

  it("a source's hooks never run during the copy", async () => {
    const src = source({ "src/a.ts": "1" });
    const marker = path.join(base, "hook-ran");
    mkdirSync(path.join(src, ".git", "hooks"), { recursive: true });
    writeFileSync(path.join(src, ".git", "hooks", "post-checkout"), `#!/bin/sh\necho x > "${marker.replaceAll("\\", "/")}"\n`, { mode: 0o755 });
    run(src, "config", "core.hooksPath", ".git/hooks");
    await setupRepo({ kind: "folder", path: src }, { root, slug: "shop", projectId: ID });
    expect(existsSync(marker)).toBe(false);
  });
});

describe("allowPushToMain and removeSetupFolder", () => {
  it("lets the source take a push to its checked-out main", async () => {
    const src = source({ "a": "1" });
    await allowPushToMain(src);
    expect(run(src, "config", "receive.denyCurrentBranch")).toBe("updateInstead");
  });

  it("removes only the folder this project's job made, found again inside the projects root", async () => {
    await setupRepo({ kind: "empty" }, { root, slug: "shop", projectId: ID });
    expect(await removeSetupFolder({ root, slug: "shop", projectId: "0194f0b0-0000-7000-8000-000000000999" })).toBe(false);
    expect(existsSync(target())).toBe(true);
    expect(await removeSetupFolder({ root, slug: "../shop", projectId: ID })).toBe(false);
    expect(await removeSetupFolder({ root, slug: "shop", projectId: ID })).toBe(true);
    expect(existsSync(target())).toBe(false);
    mkdirSync(target());
    expect(await removeSetupFolder({ root, slug: "shop", projectId: ID })).toBe(false);
    expect(existsSync(target())).toBe(true);
  });
});
