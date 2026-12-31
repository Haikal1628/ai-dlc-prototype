import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git, head, ORCHESTRATOR } from "../src/git";
import { disk, liveTold, liveTree, type LiveNote } from "../src/live-folder";
import { SCRATCH, track } from "./helpers";

/** Production's one folder: all of a version or none of it, and what the app wrote there outlives every release and rollback. */
setDefaultTimeout(300_000);
let n = 0;
type Files = Record<string, string>;
const write = (dir: string, files: Files) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
/** Every file under `dir` with its text, git's own aside. */
const all = (dir: string, at = ""): Files => (existsSync(dir) ? Object.assign({}, ...readdirSync(path.join(dir, at), { withFileTypes: true }).filter((e) => e.name !== ".git").map((e) => {
  const p = at ? `${at}/${e.name}` : e.name;
  return e.isDirectory() ? all(dir, p) : { [p]: readFileSync(path.join(dir, p), "utf8").replaceAll("\r\n", "\n") };
})) as Files : {});
const less = (files: Files, ...names: string[]): Files => Object.fromEntries(Object.entries(files).filter(([f]) => !names.includes(f)));

/** A project, one commit per version: a null file is dropped, with its folder when that is empty then. */
async function project(...versions: Record<string, string | null>[]) {
  const repo = track(path.join(SCRATCH, `live-folder-${process.pid}-${n++}`)), home = `${repo}-home`, shas: string[] = [];
  for (const d of [repo, home]) rmSync(d, { recursive: true, force: true });
  mkdirSync(repo, { recursive: true });
  await git(repo, "init", "-q", "-b", "main");
  await git(repo, "config", "core.autocrlf", "false");
  for (const v of versions) {
    for (const [f, text] of Object.entries(v)) if (text === null) {
      rmSync(path.join(repo, f));
      if (!readdirSync(path.dirname(path.join(repo, f))).length) rmSync(path.dirname(path.join(repo, f)), { recursive: true });
    }
    write(repo, Object.fromEntries(Object.entries(v).filter(([, t]) => t !== null)) as Files);
    // From an empty list: git on Windows would go on calling a file by its old letter case.
    await git(repo, "rm", "-r", "-q", "--cached", "--ignore-unmatch", ".");
    await git(repo, "add", "-A", "-f");
    await git(repo, ...ORCHESTRATOR, "commit", "-q", "-m", "version");
    shas.push(await head(repo));
  }
  const dir = path.join(home, "deploy", "production"), kept = path.join(home, "deploy", "kept");
  /** The folder brought to a version; `k` names what gives way. The notes are saved in the log unless `untold`. */
  const to = async (sha: string, k: string, untold = false): Promise<LiveNote[]> => {
    const { notes } = await liveTree(repo, home, sha, existsSync(dir) ? dir : null, k);
    if (!untold) liveTold(home);
    return notes.map((x) => ({ ...x, files: x.files.toSorted() }));
  };
  return { repo, home, dir, kept, shas, to };
}
const ONE = { ".gitignore": "data/\n", "a.txt": "a1\n", "same.txt": "s1\n", "gone.txt": "g1\n" };
const TWO = { "a.txt": "a2\n", "new.txt": "n2\n", "gone.txt": null };
const AT_TWO = { ".gitignore": "data/\n", "a.txt": "a2\n", "same.txt": "s1\n", "new.txt": "n2\n" };

const real = { ...disk };
afterEach(() => { Object.assign(disk, real); });
/**
 * `change` cut off at each of its steps in turn, in two ways: one file that cannot be changed (the rest works, so the
 * folder is as it was at once), and the computer going off (nothing works any more, so `next` finds it so). Ends with
 * `change` done; says how many steps it has.
 */
async function cutEverywhere(dir: string, change: () => Promise<unknown>, next: () => Promise<unknown>): Promise<number> {
  const before = all(dir);
  for (let k = 0; ; k++) {
    for (const how of ["held", "off"]) {
      let left = k, cut = false;
      const wrap = <T extends unknown[]>(f: (...a: T) => void) => (...a: T) => { if (left-- === 0 || (how === "off" && left < 0)) { cut = true; throw new Error("cut"); } f(...a); };
      Object.assign(disk, Object.fromEntries(Object.entries(real).map(([name, f]) => [name, wrap(f as (...a: unknown[]) => void)])));
      const done = await change().then(() => true, () => false);
      Object.assign(disk, real);
      if (!cut) return k;
      if (how === "off") await next();
      expect([how, k, done, all(dir)]).toEqual([how, k, false, before]);
    }
  }
}

describe("production's folder", () => {
  test("is one folder for every version: ignored files, new ones and changed ones the version leaves alone stay", async () => {
    const { dir, to, shas: [one, two] } = await project(ONE, TWO);
    expect(await to(one!, "k1")).toEqual([]);
    expect(all(dir)).toEqual(ONE);
    const app = { "data/app.db": "rows", "uploads/photo.txt": "p", "same.txt": "changed by the app\n" };
    write(dir, app);
    for (const sha of [two!, one!, two!]) {
      expect(await to(sha, "k2")).toEqual([]);
      expect(all(dir)).toEqual({ ...(sha === two ? AT_TWO : ONE), ...app });
      // A build that asks git gets this version, with only the app's own change.
      expect([await head(dir), (await git(dir, "status", "--porcelain")).out.trim().split("\n").map((l) => l.trim())]).toEqual([sha, ["M same.txt", "?? uploads/"]]);
    }
  });

  test("where the app has a file the version brings too, the version's is used and the app's is kept; each version gets its own back", async () => {
    const { dir, kept, to, shas: [one, two] } = await project(ONE, TWO);
    await to(one!, "k1");
    const app = { "a.txt": "the app's\n", "new.txt": "the app's own\n", "same.txt": "stays\n" };
    write(dir, app);
    expect(await to(two!, "k2")).toEqual([{ what: "aside", files: ["a.txt", "new.txt"], folder: "kept/k2" }]);
    expect(all(dir)).toEqual({ ...AT_TWO, "same.txt": "stays\n" });
    expect(all(path.join(kept, "k2"))).toEqual({ "a.txt": "the app's\n", "new.txt": "the app's own\n" });
    write(dir, { "a.txt": "written while two was live\n" });
    expect(await to(one!, "k3")).toEqual([{ what: "aside", files: ["a.txt"], folder: "kept/k3" }, { what: "back", files: ["a.txt", "new.txt"], folder: "kept/k2" }]);
    expect(all(dir)).toEqual({ ...ONE, ...app });
    expect(all(path.join(kept, "k3"))).toEqual({ "a.txt": "written while two was live\n" });
    // Released again, the version finds what the app had written with it; the copies in `kept/` stay.
    expect((await to(two!, "k4")).map((x) => [x.what, x.folder])).toEqual([["aside", "kept/k4"], ["back", "kept/k3"]]);
    expect(all(dir)).toEqual({ ...AT_TWO, "same.txt": "stays\n", "a.txt": "written while two was live\n" });
    expect(readdirSync(kept).toSorted()).toEqual(["k2", "k3", "k4"]);
  });

  test("a data file the project stops keeping in git stays where the app uses it, through the release and back", async () => {
    const { dir, kept, to, shas: [one, two] } = await project({ ...ONE, "orders.json": "[]\n" }, { "orders.json": null, ".gitignore": "data/\norders.json\n" });
    await to(one!, "k1");
    write(dir, { "orders.json": "[1]\n" });
    expect(await to(two!, "k2")).toEqual([{ what: "stay", files: ["orders.json"], folder: "" }]);
    expect(all(dir)["orders.json"]).toBe("[1]\n");
    write(dir, { "orders.json": "[1,2]\n" });
    expect(await to(one!, "k3")).toEqual([]);
    expect([all(dir)["orders.json"], existsSync(kept)]).toEqual(["[1,2]\n", false]);
  });

  test("an ignored file the version brings itself is kept too, never written over in silence", async () => {
    const { dir, kept, to, shas: [one, two] } = await project(ONE, { "data/app.db": "the project's\n" });
    await to(one!, "k1");
    write(dir, { "data/app.db": "rows" });
    expect(await to(two!, "k2")).toEqual([{ what: "aside", files: ["data/app.db"], folder: "kept/k2" }]);
    expect([all(dir)["data/app.db"], all(kept)["k2/data/app.db"]]).toEqual(["the project's\n", "rows"]);
  });

  test("a file of the app's where the version has a folder, and a folder where it has a file, make room and come back, also past what came since", async () => {
    const { dir, kept, to, shas: [one, two] } = await project({ ...ONE, "was": "a file\n", "store/about.txt": "the shop\n" }, { "logs/readme.txt": "logs go here\n", "store/about.txt": null, "store": "a file\n", "was": null, "was/now.txt": "a folder\n" });
    await to(one!, "k1");
    const app = { "logs": "a line\n", "store/orders.txt": "rows\n" };
    write(dir, app);
    expect(await to(two!, "k2")).toEqual([{ what: "aside", files: ["logs", "store"], folder: "kept/k2" }]);
    expect(all(dir)).toEqual({ ...ONE, "logs/readme.txt": "logs go here\n", "store": "a file\n", "was/now.txt": "a folder\n" });
    write(dir, { "logs/today.txt": "written while two was live\n" });
    expect(await to(one!, "k3")).toEqual([{ what: "aside", files: ["logs"], folder: "kept/k3" }, { what: "back", files: ["logs", "store"], folder: "kept/k2" }]);
    expect(all(dir)).toEqual({ ...ONE, ...app, "was": "a file\n", "store/about.txt": "the shop\n" });
    expect(all(path.join(kept, "k3"))["logs/today.txt"]).toBe("written while two was live\n");
  });

  test("what is the version's to the byte is nobody's change; a name whose case alone changes, and line endings alone, arrive", async () => {
    const { dir, kept, to, shas: [one, two] } = await project({ ...ONE, "Readme.md": "r1\n", "run.sh": "one\r\ntwo\r\n" }, { ...TWO, "Readme.md": null, "README.md": "r2\n", "run.sh": "one\ntwo\n" });
    await to(one!, "k1");
    write(dir, { "new.txt": "n2\n" });
    // Read-only, as someone may leave a file they do not want changed by accident.
    chmodSync(path.join(dir, "a.txt"), 0o444);
    expect(await to(two!, "k2")).toEqual([]);
    expect([readdirSync(dir).filter((f) => /readme/i.test(f)), all(dir)["README.md"], all(dir)["a.txt"], readFileSync(path.join(dir, "run.sh"), "utf8"), existsSync(kept)]).toEqual([["README.md"], "r2\n", "a2\n", "one\ntwo\n", false]);
  });

  test("a folder of the app's that lives elsewhere (a link) gives way as a link and comes back as one", async () => {
    const { home, dir, to, shas: [one, two] } = await project(ONE, { "uploads/readme.txt": "photos go here\n" });
    await to(one!, "k1");
    const elsewhere = path.join(home, "elsewhere");
    write(elsewhere, { "photo.txt": "p" });
    symlinkSync(elsewhere, path.join(dir, "uploads"), "junction");
    expect(await to(two!, "k2")).toEqual([{ what: "aside", files: ["uploads"], folder: "kept/k2" }]);
    expect([all(elsewhere), readdirSync(path.join(dir, "uploads"))]).toEqual([{ "photo.txt": "p" }, ["readme.txt"]]);
    await to(one!, "k3");
    expect([lstatSync(path.join(dir, "uploads")).isSymbolicLink(), readdirSync(path.join(dir, "uploads"))]).toEqual([true, ["photo.txt"]]);
  });

  test("cut off at any step, there and back, the folder is as it was and nothing of the app's is lost", async () => {
    const { dir, kept, to, shas: [one, two] } = await project({ ...ONE, "was": "a file\n", "store/about.txt": "the shop\n" }, { ...TWO, "logs/readme.txt": "logs go here\n", "was": null, "was/now.txt": "a folder\n", "store/about.txt": null, "store": "a file\n" });
    await to(one!, "k1");
    const app = { "a.txt": "the app's\n", "data/app.db": "rows", "logs": "a line\n", "same.txt": "changed\n", "gone.txt": "still used\n", "store/orders.txt": "rows\n" };
    write(dir, app);
    expect(await cutEverywhere(dir, () => to(two!, "k2"), () => to(one!, "x"))).toBeGreaterThan(8);
    const atTwo = { ...less(AT_TWO), "same.txt": "changed\n", "gone.txt": "still used\n", "data/app.db": "rows", "logs/readme.txt": "logs go here\n", "was/now.txt": "a folder\n", "store": "a file\n" };
    expect(all(dir)).toEqual(atTwo);
    write(dir, { "a.txt": "written while two was live\n", "logs/today.txt": "two\n" });
    expect(await cutEverywhere(dir, () => to(one!, "k3"), () => to(two!, "x"))).toBeGreaterThan(10);
    expect(all(dir)).toEqual({ ...ONE, "was": "a file\n", "store/about.txt": "the shop\n", ...app });
    const texts = Object.values(all(kept));
    for (const t of ["the app's\n", "a line\n", "rows\n", "written while two was live\n", "two\n"]) expect(texts).toContain(t);
  });

  test.skipIf(process.platform !== "win32")("a file another program holds open stops the change, named; the same release works once it is closed", async () => {
    const { dir, to, shas: [one, two] } = await project(ONE, TWO);
    await to(one!, "k1");
    write(dir, { "new.txt": "the app's\n" });
    const before = all(dir);
    const holder = Bun.spawn(["powershell", "-NoProfile", "-NonInteractive", "-Command", `$f=[IO.File]::Open('${path.join(dir, "a.txt")}','Open','Read','Read'); 'open'; [Console]::In.ReadLine(); $f.Close()`], { stdin: "pipe", stdout: "pipe" });
    expect(new TextDecoder().decode((await holder.stdout.getReader().read()).value)).toContain("open");
    expect(await to(two!, "k2").then(() => "", (e: Error) => e.message)).toBe("a.txt in the live app's folder could not be replaced: another program may have it open.");
    expect(all(dir)).toEqual(before);
    // The version before starts from it: nothing to change.
    expect(await to(one!, "k3")).toEqual([]);
    holder.stdin.write("\n");
    await holder.stdin.end();
    await holder.exited;
    expect(await to(two!, "k4")).toEqual([{ what: "aside", files: ["new.txt"], folder: "kept/k4" }]);
    expect(all(dir)).toEqual(AT_TWO);
  });

  test("what was set aside is told until it is in the log", async () => {
    const { dir, to, shas: [one, two] } = await project(ONE, TWO);
    await to(one!, "k1");
    write(dir, { "a.txt": "the app's\n" });
    for (const untold of [true, false]) expect(await to(two!, "k2", untold)).toEqual([{ what: "aside", files: ["a.txt"], folder: "kept/k2" }]);
    expect(await to(two!, "k3")).toEqual([]);
  });

  test("whatever became of git's own state there, the app's data stays in place", async () => {
    const { repo, dir, to, shas: [one, two] } = await project(ONE, TWO);
    await to(one!, "k1");
    write(dir, { "data/app.db": "rows" });
    const state = path.resolve(dir, /gitdir: (.+)/.exec(readFileSync(path.join(dir, ".git"), "utf8"))![1]!.trim());
    const outer = await head(path.resolve(import.meta.dir, ".."));
    const spoil: [string, () => unknown][] = [
      ["a list of files full of zeros", () => writeFileSync(path.join(state, "index"), Buffer.alloc(400))],
      ["its commit unreadable, a lock left behind", () => { writeFileSync(path.join(state, "HEAD"), Buffer.alloc(41)); writeFileSync(path.join(state, "index.lock"), ""); }],
      ["locked by a person", () => git(repo, "worktree", "lock", dir)],
      ["its .git file gone", () => rmSync(path.join(dir, ".git"))],
      ["the repository put there again", () => renameSync(path.join(repo, ".git", "worktrees"), path.join(repo, ".git", "worktrees-lost"))],
    ];
    for (const [i, [what, spoilt]] of spoil.entries()) {
      await spoilt();
      const sha = i % 2 ? one! : two!;
      expect([what, await to(sha, `s${i}`), await head(dir), all(dir)]).toEqual([what, [], sha, { ...(i % 2 ? ONE : AT_TWO), "data/app.db": "rows" }]);
      expect((await git(dir, "status", "--porcelain")).out.trim()).toBe("");
    }
    // Somebody's own repository there is theirs: neither written to nor moved.
    rmSync(path.join(dir, ".git"));
    await git(dir, "init", "-q", "-b", "theirs");
    expect(await to(one!, "k2")).toEqual([]);
    expect([all(dir)["a.txt"], readFileSync(path.join(dir, ".git", "HEAD"), "utf8").trim()]).toEqual(["a1\n", "ref: refs/heads/theirs"]);
    expect(await head(path.resolve(import.meta.dir, ".."))).toBe(outer);
  });

  test("a version no commit names any more: the data stays, and every file in the way is kept", async () => {
    const { home, dir, kept, to, shas: [one] } = await project(ONE);
    await to(one!, "k1");
    write(dir, { "data/app.db": "rows", "same.txt": "the app's\n" });
    const other = await project({ ...ONE, "a.txt": "a9\n" });
    expect((await liveTree(other.repo, home, other.shas[0]!, dir, "k2")).notes).toEqual([{ what: "aside", files: ["a.txt", "same.txt"], folder: "kept/k2" }]);
    expect(all(dir)).toEqual({ ...ONE, "a.txt": "a9\n", "data/app.db": "rows" });
    expect(all(path.join(kept, "k2"))).toEqual({ "a.txt": "a1\n", "same.txt": "the app's\n" });
    expect(await head(dir)).toBe(other.shas[0]!);
  });

  test("a folder made before this was kept track of goes on from the version its git has", async () => {
    const { repo, dir, to, shas: [one, two] } = await project(ONE, TWO);
    mkdirSync(path.dirname(dir), { recursive: true });
    await git(repo, "worktree", "add", "-q", "--detach", dir, one!);
    const app = { "data/app.db": "rows", "same.txt": "the app's\n" };
    write(dir, app);
    expect(await to(two!, "k1")).toEqual([]);
    expect(all(dir)).toEqual({ ...AT_TWO, ...app });
  });
});
