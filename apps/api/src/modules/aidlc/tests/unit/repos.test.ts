// A project's repository is a name under one allowed root (AIDLC_REPOS_ROOT), resolved with symlinks followed.
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { CreateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { prepareRoot, resolveRepo } from "../../repos";

const APP = path.resolve(import.meta.dir, "../../../../../../..");
const BASE = path.join(APP, ".superpowers", "scratch", `repos-unit-${process.pid}`);
const ROOT = path.join(BASE, "root"), OUTSIDE = path.join(BASE, "outside");

beforeAll(() => {
  rmSync(BASE, { recursive: true, force: true });
  mkdirSync(path.join(ROOT, "tasks-app"), { recursive: true });
  mkdirSync(path.join(ROOT, "team", "billing"), { recursive: true });
  mkdirSync(OUTSIDE, { recursive: true });
  // Junctions: directory links Windows makes without admin rights; on Linux the type is ignored.
  symlinkSync(OUTSIDE, path.join(ROOT, "escape"), "junction");
  symlinkSync(APP, path.join(ROOT, "app"), "junction");
});
afterAll(() => rmSync(BASE, { recursive: true, force: true }));

describe("repoPath in the body", () => {
  const parse = (repoPath: string) => CreateAidlcProjectBody.safeParse({ name: "Tasks", repoPath }).success;
  it("is a relative name: an absolute path, a drive, '..' and a dot segment are refused", () => {
    expect(parse("tasks-app")).toBe(true);
    expect(parse("team/billing")).toBe(true);
    expect(parse("/srv/tasks")).toBe(false);
    expect(parse("C:\\repos\\tasks")).toBe(false);
    expect(parse("../tasks")).toBe(false);
    expect(parse("team/../../x")).toBe(false);
    expect(parse("./tasks")).toBe(false);
  });
});

describe("resolveRepo", () => {
  it("a folder under the root resolves to its real path", () => {
    expect(resolveRepo("tasks-app", ROOT, APP)).toEqual({ path: path.join(ROOT, "tasks-app") });
    expect(resolveRepo("team/billing", ROOT, APP)).toEqual({ path: path.join(ROOT, "team", "billing") });
  });
  it("a symlink that leads out of the root is refused", () => {
    expect(resolveRepo("escape", ROOT, APP)).toEqual({ problem: "The repository must be a folder inside the repositories root." });
  });
  it("this application's repository is refused, also through a symlink", () => {
    expect(resolveRepo("app", ROOT, APP)).toEqual({ problem: "The repository must be a folder inside the repositories root." });
    expect(resolveRepo("x", APP, APP)).toMatchObject({ problem: expect.stringMatching(/outside this application/) });
  });
  it("a folder that does not exist, or the root itself, is refused", () => {
    expect(resolveRepo("missing", ROOT, APP)).toEqual({ problem: "No folder named missing in the repositories root." });
    expect(resolveRepo(".", ROOT, APP)).toEqual({ problem: "The repository must be a folder inside the repositories root." });
  });
  it("no root configured: refused with what to set", () => {
    expect(resolveRepo("tasks-app", null, APP)).toEqual({ problem: "AI-DLC projects are not set up on this server: set AIDLC_REPOS_ROOT." });
  });
});

describe("the repositories root when the API and the worker start", () => {
  const at = (...x: string[]) => path.join(BASE, "start", ...x);
  it("a new checkout has none: it is made, also by both at once, and one that is there stays as it is", () => {
    expect(prepareRoot(at("a", "b"), false)).toBe("made");
    expect(existsSync(at("a", "b"))).toBe(true);
    writeFileSync(at("a", "b", "keep.txt"), "x");
    expect(prepareRoot(at("a", "b"), false)).toBe("there");
    expect(readFileSync(at("a", "b", "keep.txt"), "utf8")).toBe("x");
  });
  it("in production a folder that is not there is said, never made: it may be a disk that is not mounted", () => {
    expect(prepareRoot(at("srv"), true)).toBe("missing");
    expect(existsSync(at("srv"))).toBe(false);
    expect(prepareRoot(null, true)).toBe("unset");
  });
  it("one that can't be made, or is a file, is said and stops nothing", () => {
    mkdirSync(at(), { recursive: true });
    writeFileSync(at("file"), "x");
    expect(prepareRoot(at("file"), false)).toBe("missing");
    expect(prepareRoot(at("file", "below"), false)).toBe("missing");
  });
  it("both programs do it as they start", () => {
    for (const f of ["index.ts", "worker.ts"]) expect(readFileSync(path.join(APP, "apps/api/src", f), "utf8")).toContain("ensureReposRoot();");
  });
});
