import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { liveTree } from "../src/deploy";
import { git, head, ORCHESTRATOR } from "../src/git";
import { SCRATCH, track } from "./helpers";

/** Production's one folder: what the app wrote there outlives every release and rollback, and nothing of it is deleted. */
setDefaultTimeout(60_000);
let n = 0;
const write = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const read = (dir: string, f: string) => (existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), "utf8").replaceAll("\r\n", "\n") : null);

/** A project with two versions: the second changes a.txt, brings new.txt and drops gone.txt; same.txt stays as it is. */
async function project() {
  const repo = track(path.join(SCRATCH, `live-folder-${process.pid}-${n++}`)), home = `${repo}-home`;
  rmSync(repo, { recursive: true, force: true });
  const commit = async (files: Record<string, string>, gone: string[] = []) => {
    write(repo, files);
    for (const f of gone) rmSync(path.join(repo, f));
    await git(repo, "add", "-A");
    await git(repo, ...ORCHESTRATOR, "commit", "-q", "-m", "version");
    return head(repo);
  };
  mkdirSync(repo, { recursive: true });
  await git(repo, "init", "-q", "-b", "main");
  const one = await commit({ ".gitignore": "data/\n", "a.txt": "a1\n", "same.txt": "s1\n", "gone.txt": "g1\n" });
  const two = await commit({ "a.txt": "a2\n", "new.txt": "n2\n" }, ["gone.txt"]);
  return { repo, home, one, two, kept: path.join(home, "deploy", "kept") };
}

describe("production's folder", () => {
  test("is one folder for every version: ignored files, new ones and changed ones the version leaves alone stay", async () => {
    const { repo, home, one, two } = await project();
    const first = await liveTree(repo, home, one, null, "k1");
    expect(first).toEqual({ dir: path.join(home, "deploy", "production"), aside: null });
    write(first.dir, { "data/app.db": "rows", "uploads/photo.txt": "p", "same.txt": "changed by the app\n" });
    for (const sha of [two, one, two]) {
      expect(await liveTree(repo, home, sha, first.dir, "k2")).toEqual({ dir: first.dir, aside: null });
      expect(await head(first.dir)).toBe(sha);
      expect(["data/app.db", "uploads/photo.txt", "same.txt"].map((f) => read(first.dir, f))).toEqual(["rows", "p", "changed by the app\n"]);
      expect(["a.txt", "new.txt", "gone.txt"].map((f) => read(first.dir, f))).toEqual(sha === two ? ["a2\n", "n2\n", null] : ["a1\n", null, "g1\n"]);
    }
  });

  test("where the app and the version changed the same file, the version's is used and the app's is kept", async () => {
    const { repo, home, one, two, kept } = await project();
    const { dir } = await liveTree(repo, home, one, null, "k1");
    write(dir, { "a.txt": "the app's\n", "new.txt": "the app's own\n", "gone.txt": "still used\n", "same.txt": "stays\n" });
    const { aside } = await liveTree(repo, home, two, dir, "k2");
    expect({ ...aside, files: aside!.files.toSorted() }).toEqual({ files: ["a.txt", "gone.txt", "new.txt"], folder: "kept/k2" });
    expect(["a.txt", "new.txt", "gone.txt", "same.txt"].map((f) => read(dir, f))).toEqual(["a2\n", "n2\n", null, "stays\n"]);
    expect(["a.txt", "new.txt", "gone.txt"].map((f) => read(path.join(kept, "k2"), f))).toEqual(["the app's\n", "the app's own\n", "still used\n"]);
  });

  test("an ignored file the version brings itself is kept too, never written over in silence", async () => {
    const { repo, home, one, kept } = await project();
    const { dir } = await liveTree(repo, home, one, null, "k1");
    write(dir, { "data/app.db": "rows" });
    write(repo, { "data/app.db": "the project's\n" });
    await git(repo, "add", "-f", "data/app.db");
    await git(repo, ...ORCHESTRATOR, "commit", "-q", "-m", "A database file in git");
    const { aside } = await liveTree(repo, home, await head(repo), dir, "k2");
    expect(aside!.files).toEqual(["data/app.db"]);
    expect([read(dir, "data/app.db"), read(path.join(kept, "k2"), "data/app.db")]).toEqual(["the project's\n", "rows"]);
  });

  test("a step cut off half way goes on: the version's files already there are not taken for the app's", async () => {
    const { repo, home, one, two, kept } = await project();
    const { dir } = await liveTree(repo, home, one, null, "k1");
    write(dir, { "a.txt": "a2\n", "data/app.db": "rows" });
    expect(await liveTree(repo, home, two, dir, "k2")).toEqual({ dir, aside: null });
    expect([read(dir, "a.txt"), read(dir, "data/app.db"), existsSync(kept)]).toEqual(["a2\n", "rows", false]);
  });

  test("a folder git no longer knows is kept whole, and production starts in a new one", async () => {
    const { repo, home, one, two, kept } = await project();
    const { dir } = await liveTree(repo, home, one, null, "k1");
    write(dir, { "data/app.db": "rows" });
    // The repository was put there again: its list of worktrees is gone.
    renameSync(path.join(repo, ".git", "worktrees"), path.join(repo, ".git", "worktrees-lost"));
    expect(await liveTree(repo, home, two, dir, "k2")).toEqual({ dir, aside: { files: [], folder: "kept/k2" } });
    expect([await head(dir), read(dir, "a.txt"), read(dir, "data/app.db"), read(path.join(kept, "k2"), "data/app.db")]).toEqual([two, "a2\n", null, "rows"]);
    // One without its own `.git` file neither: git would look upwards and move the repository around it.
    const outer = await head(path.resolve(import.meta.dir, ".."));
    rmSync(path.join(dir, ".git"));
    expect((await liveTree(repo, home, one, dir, "k3")).aside).toEqual({ files: [], folder: "kept/k3" });
    expect(await head(path.resolve(import.meta.dir, ".."))).toBe(outer);
    expect(readdirSync(kept).toSorted()).toEqual(["k2", "k3"]);
  });
});
