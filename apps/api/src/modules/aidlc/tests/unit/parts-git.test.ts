import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { codeFolders, readSettings, topFolders, writeAreas } from "../../parts-git";

let dir = "";
const g = (...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const SETTINGS = { ci: [["bun", "test"]], builderPaths: ["src/"], sharedPaths: ["src/lib/"] };

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "aidlc-parts-"));
  g("init", "-q", "-b", "main");
  mkdirSync(path.join(dir, ".aidlc"));
  mkdirSync(path.join(dir, "src/admin"), { recursive: true });
  mkdirSync(path.join(dir, "src/shop"), { recursive: true });
  writeFileSync(path.join(dir, ".aidlc/project.json"), JSON.stringify(SETTINGS));
  writeFileSync(path.join(dir, "src/admin/a.ts"), "1");
  writeFileSync(path.join(dir, "src/shop/b.ts"), "2");
  g("add", "-A");
  g("commit", "-q", "-m", "init");
});
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); }); // rmSync("") empties the working folder

const AREAS = [{ id: "shop", name: "Shop", paths: ["src/shop/"] }];

describe("parts in the target repository (PRD 0.85, contract 0.79 §3.1)", () => {
  it("reads main's settings and its top folders under builderPaths", async () => {
    expect(await readSettings(dir)).toMatchObject({ builderPaths: ["src/"], sharedPaths: ["src/lib/"] });
    expect(await topFolders(dir, ["src/"])).toEqual(["src/admin/", "src/shop/"]);
  });

  it("names a folder with an accent, a space or another script as it is, not the way git quotes it", async () => {
    for (const d of ["résumé", "toko kue", "挨拶", "(shop)"]) {
      mkdirSync(path.join(dir, "src", d));
      writeFileSync(path.join(dir, "src", d, "a.ts"), "1");
    }
    g("add", "-A");
    g("commit", "-q", "-m", "more");
    expect((await topFolders(dir, ["src/"])).sort()).toEqual(["src/(shop)/", "src/admin/", "src/résumé/", "src/shop/", "src/toko kue/", "src/挨拶/"].sort());
  });

  it("finds the code folders that came after the settings, beside those they name, and never the engine's own", async () => {
    expect(await codeFolders(dir, ["src/"])).toEqual(["src/"]);
    for (const d of ["app/menu", "src/shop/kasir"]) {
      mkdirSync(path.join(dir, d), { recursive: true });
      writeFileSync(path.join(dir, d, "a.ts"), "1");
    }
    g("add", "-A");
    g("commit", "-q", "-m", "another framework");
    expect(await codeFolders(dir, ["src/"])).toEqual(["src/", "app/"]);
    // The settings name a folder deeper down: the ones beside it are found, the folder around them is not taken whole.
    expect(await codeFolders(dir, ["src/shop"])).toEqual(["src/shop", "app/", "src/admin/"]);
  });

  it("commits the areas on main, keeps the other settings, and a second write of the same areas changes nothing", async () => {
    const tip = g("rev-parse", "main");
    const w = await writeAreas(dir, AREAS, "Parts: Shop");
    expect(w).toMatchObject({ ok: true, changed: true });
    if (!w.ok) return;
    expect(g("rev-parse", "main")).toBe(w.commit);
    expect(g("rev-parse", "main~1")).toBe(tip);
    expect(JSON.parse(g("show", "main:.aidlc/project.json"))).toEqual({ ...SETTINGS, areas: AREAS });
    // The working copy is on main: it takes the new file, so nothing shows as changed.
    expect(g("status", "--porcelain")).toBe("");
    expect(await writeAreas(dir, AREAS, "Parts: Shop")).toEqual({ ok: true, commit: w.commit, changed: false });
  });

  it("a project whose commit hooks refuse everything, and whose owner signs every commit: the parts are written all the same", async () => {
    mkdirSync(path.join(dir, "hooks"));
    for (const h of ["reference-transaction", "post-checkout", "post-index-change"]) writeFileSync(path.join(dir, "hooks", h), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    for (const [k, v] of [["commit.gpgSign", "true"], ["gpg.program", "false"], ["core.hooksPath", path.join(dir, "hooks").replaceAll("\\", "/")]]) g("config", k!, v!);
    expect(() => g("branch", "mine")).toThrow();
    expect(await writeAreas(dir, AREAS, "Parts: Shop")).toMatchObject({ ok: true, changed: true });
  });

  it("leaves a working copy on a run branch as it was", async () => {
    g("checkout", "-q", "-b", "aidlc/run-1");
    writeFileSync(path.join(dir, "src/shop/b.ts"), "work in progress");
    const w = await writeAreas(dir, AREAS, "Parts: Shop");
    expect(w.ok).toBe(true);
    expect(g("rev-parse", "--abbrev-ref", "HEAD")).toBe("aidlc/run-1");
    expect(readFileSync(path.join(dir, "src/shop/b.ts"), "utf8")).toBe("work in progress");
    expect(JSON.parse(readFileSync(path.join(dir, ".aidlc/project.json"), "utf8")).areas).toBeUndefined();
    expect(JSON.parse(g("show", "main:.aidlc/project.json")).areas).toEqual(AREAS);
  });

  it("no parts removes the areas key; no settings file or no main is a failure in words", async () => {
    await writeAreas(dir, AREAS, "Parts");
    await writeAreas(dir, [], "Parts: none");
    expect(JSON.parse(g("show", "main:.aidlc/project.json"))).toEqual(SETTINGS);
    g("branch", "-m", "main", "trunk");
    expect(await writeAreas(dir, AREAS, "x")).toEqual({ ok: false, error: "The project's repository has no main branch." });
  });

  it("a tag named main on another commit never stands in for main (23 Dec 2026)", async () => {
    g("checkout", "-q", "-b", "aidlc/run-1");
    mkdirSync(path.join(dir, "src/planted"));
    writeFileSync(path.join(dir, "src/planted/x.ts"), "3");
    writeFileSync(path.join(dir, ".aidlc/project.json"), JSON.stringify({ ...SETTINGS, ci: [["planted"]] }));
    g("add", "-A");
    g("commit", "-q", "-m", "planted");
    g("tag", "main");
    g("checkout", "-q", "refs/heads/main");
    g("symbolic-ref", "HEAD", "refs/heads/main");
    expect(await readSettings(dir)).toMatchObject({ raw: { ci: SETTINGS.ci } });
    expect(await topFolders(dir, ["src/"])).toEqual(["src/admin/", "src/shop/"]);
    expect((await writeAreas(dir, AREAS, "Parts: Shop")).ok).toBe(true);
    expect(JSON.parse(g("show", "refs/heads/main:.aidlc/project.json"))).toEqual({ ...SETTINGS, areas: AREAS });
    expect(g("ls-tree", "-r", "--name-only", "refs/heads/main")).not.toContain("planted");
    expect(g("status", "--porcelain")).toBe("");
  });
});
