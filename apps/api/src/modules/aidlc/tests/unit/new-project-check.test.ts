import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readLocation, type Location } from "@starterkit/shared/aidlc/new-project";
import { checkLocation, isNewApp, newAppSettings, type LsRemote, type Source } from "../../new-project-check";

// F-A5 (PRD 0.74 "Project baru", design option C): the quick check before anything is made. A problem is a 400 under the
// field, a taken name a 409; nothing on disk changes.
let base = "", root = "", app = "";
const g = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
};
const repo = (dir: string, branch = "main") => {
  mkdirSync(dir, { recursive: true });
  g(dir, "init", "-q", "-b", branch);
  writeFileSync(path.join(dir, "a.txt"), "1");
  g(dir, "add", "-A");
  g(dir, "commit", "-q", "-m", "init");
  return dir;
};
const at = (input: string) => readLocation(input) as Location;
const never: LsRemote = async () => { throw new Error("no network in tests"); };
const check = (loc: Location | null, o: { slug?: string; ls?: LsRemote } = {}) =>
  checkLocation(loc, { root, appRoot: app, slug: o.slug ?? "shop", lsRemote: o.ls ?? never });

beforeEach(() => {
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-new-")));
  root = path.join(base, "projects");
  app = path.join(base, "app");
  mkdirSync(root);
  repo(app);
});
afterEach(() => { if (base) rmSync(base, { recursive: true, force: true }); }); // rmSync("") empties the working folder

describe("a new app or code that was there (PRD 1.33: only the first starts with the UI/UX Designer on)", () => {
  it("started empty and an empty GitHub repository are new; a repository or a folder with code is not", () => {
    const repo = { kind: "github", url: "https://github.com/new-order-aidlc/shop.git", owner: "new-order-aidlc", repo: "shop" } as const;
    expect([{ kind: "empty" } as const, { ...repo, empty: true }, { ...repo, empty: false }, { kind: "folder", path: "C:/code/shop" } as const].map(isNewApp)).toEqual([true, true, false, false]);
  });
});

describe("Start empty", () => {
  it("passes while the project's folder is free; a taken name is duplicate", async () => {
    expect(await check(null)).toEqual({ ok: true, source: { kind: "empty" } });
    mkdirSync(path.join(root, "shop"));
    expect(await check(null)).toMatchObject({ ok: false, code: "duplicate" });
  });
});

describe("a folder on this computer", () => {
  it("a git repository with main passes as its real path", async () => {
    const src = repo(path.join(base, "work", "shop-src"));
    expect(await check(at(src))).toEqual({ ok: true, source: { kind: "folder", path: src.replaceAll("\\", "/") } });
  });

  it("refuses a missing folder, a plain folder, a subfolder of a repository and a repository without main", async () => {
    expect(await check(at(path.join(base, "nope")))).toMatchObject({ ok: false, code: "bad_request" });
    mkdirSync(path.join(base, "plain"));
    expect(await check(at(path.join(base, "plain")))).toMatchObject({ ok: false, code: "bad_request", problem: expect.stringContaining("git repository") });
    const src = repo(path.join(base, "work", "deep"));
    mkdirSync(path.join(src, "sub"));
    expect(await check(at(path.join(src, "sub")))).toMatchObject({ ok: false, code: "bad_request" });
    const dev = repo(path.join(base, "work", "dev-only"), "dev");
    expect(await check(at(dev))).toMatchObject({ ok: false, code: "bad_request", problem: expect.stringContaining("main") });
  });

  it("refuses a worktree or a .git file that points at another repository's store (it would be the app's own, shared)", async () => {
    const wt = path.join(base, "work", "app-worktree");
    g(app, "worktree", "add", "-q", "-b", "wt-branch", wt);
    expect(await check(at(wt))).toMatchObject({ ok: false, problem: expect.stringContaining("own .git folder") });
    const pointer = path.join(base, "work", "pointer");
    mkdirSync(pointer, { recursive: true });
    writeFileSync(path.join(pointer, ".git"), `gitdir: ${path.join(app, ".git")}\n`);
    expect(await check(at(pointer))).toMatchObject({ ok: false, problem: expect.stringContaining("own .git folder") });
  });

  it("refuses the app's own repository when the app runs from a linked worktree of it (design, 23 Dec 2026)", async () => {
    const wt = path.join(base, "app-wt");
    g(app, "worktree", "add", "-q", "-b", "wt-run", wt);
    const out = await checkLocation(at(app.replaceAll("\\", "/")), { root, appRoot: wt, slug: "shop", lsRemote: never });
    expect(out).toMatchObject({ ok: false, problem: expect.stringContaining("own repository") });
  });

  it("a plain folder inside a repository is told to use the top folder", async () => {
    const sub = path.join(repo(path.join(base, "work", "top")), "inner");
    mkdirSync(sub);
    expect(await check(at(sub))).toMatchObject({ ok: false, problem: expect.stringContaining("inside a git repository") });
  });

  it("a projects folder that doesn't exist on the server is said in words", async () => {
    const out = await checkLocation(at(repo(path.join(base, "work", "x"))), { root: path.join(base, "no-such-root"), appRoot: app, slug: "shop", lsRemote: never });
    expect(out).toMatchObject({ ok: false, code: "bad_request", problem: expect.stringContaining("projects folder") });
    expect(await checkLocation(null, { root: path.join(base, "no-such-root"), appRoot: app, slug: "shop" })).toMatchObject({ ok: false, problem: expect.stringContaining("projects folder") });
  });

  it("refuses this application's repository and anything inside the projects root, links resolved first", async () => {
    expect(await check(at(app))).toMatchObject({ ok: false, code: "bad_request" });
    const inside = repo(path.join(root, "other"));
    expect(await check(at(inside))).toMatchObject({ ok: false, code: "bad_request" });
    const link = path.join(base, "link-to-app");
    try { symlinkSync(app, link, "junction"); } catch { return; } // no link rights on this machine: the realpath rule is above
    expect(await check(at(link))).toMatchObject({ ok: false, code: "bad_request" });
  });
});

describe("a GitHub address", () => {
  const HEADS = "ref: refs/heads/main\tHEAD\nabc\tHEAD\nabc\trefs/heads/main\n";
  it("reads it without the machine's sign-in first; a repository with main passes", async () => {
    const calls: boolean[] = [];
    const ls: LsRemote = async (_url, signIn) => { calls.push(signIn); return { ok: true, out: HEADS }; };
    expect(await check(at("https://github.com/someone/shop"), { ls })).toEqual({ ok: true, source: { kind: "github", url: "https://github.com/someone/shop.git", owner: "someone", repo: "shop", empty: false } });
    expect(calls).toEqual([false]);
  });

  it("uses the machine's sign-in only for new-order-aidlc; any other private repository is refused", async () => {
    const calls: [string, boolean][] = [];
    const ls: LsRemote = async (url, signIn) => { calls.push([url, signIn]); return signIn ? { ok: true, out: HEADS } : { ok: false, out: "" }; };
    expect(await check(at("https://github.com/new-order-aidlc/test-private"), { ls })).toMatchObject({ ok: true });
    expect(await check(at("https://github.com/someone/secret"), { ls })).toMatchObject({ ok: false, code: "bad_request", problem: expect.stringContaining("new-order-aidlc") });
    expect(calls.filter(([u]) => u.includes("someone"))).toEqual([["https://github.com/someone/secret.git", false]]);
  });

  it("an empty repository is Start empty; one without main is refused", async () => {
    expect(await check(at("https://github.com/someone/empty"), { ls: async () => ({ ok: true, out: "" }) })).toMatchObject({ ok: true, source: { kind: "github", empty: true } });
    expect(await check(at("https://github.com/someone/dev"), { ls: async () => ({ ok: true, out: "abc\trefs/heads/dev\n" }) })).toMatchObject({ ok: false, code: "bad_request", problem: expect.stringContaining("main") });
  });

  it("both tries share one deadline, at most 8 s away, so the check ends inside the web's 10 s (review I2)", async () => {
    const seen: (number | undefined)[] = [];
    const ls: LsRemote = async (_url, _signIn, deadline) => { seen.push(deadline); return { ok: false, out: "" }; };
    const before = Date.now();
    await check(at("https://github.com/new-order-aidlc/shop"), { ls });
    const after = Date.now();
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[0]!).toBeGreaterThanOrEqual(before + 8_000);
    expect(seen[0]!).toBeLessThanOrEqual(after + 8_000);
  });

  it("a taken name is checked before GitHub is asked", async () => {
    mkdirSync(path.join(root, "shop"));
    expect(await check(at("https://github.com/someone/shop"))).toMatchObject({ ok: false, code: "duplicate" });
  });
});

describe("a new app (Alvien, 28 Dec 2026)", () => {
  const gh = (empty: boolean): Source => ({ kind: "github", url: "https://github.com/new-order-aidlc/shop", owner: "new-order-aidlc", repo: "shop", empty });
  it("starting empty or from an empty GitHub repository is one, and starts with the UI/UX Designer, no other agent, and Figma on; code that exists is not", () => {
    for (const s of [{ kind: "empty" } as const, gh(true)]) expect([isNewApp(s), newAppSettings(s)]).toEqual([true, { agentRoles: ["Designer"], figma: "on" }]);
    for (const s of [{ kind: "folder", path: "C:/shop" } as const, gh(false)]) expect([isNewApp(s), newAppSettings(s)]).toEqual([false, {}]);
  });
});
