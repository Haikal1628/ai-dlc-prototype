import { describe, expect, it } from "vitest";
import { LOCATION_LABEL, projectSlug, readLocation, starterConfig } from "./new-project";

// PRD 0.74 "Project baru": one field takes a folder on this computer or a GitHub address; the app tells which.
describe("readLocation", () => {
  it("a GitHub address: https://github.com/<owner>/<repo>, with or without .git or a trailing slash", () => {
    for (const s of ["https://github.com/new-order-aidlc/leave-requests", "https://github.com/new-order-aidlc/leave-requests.git", " https://github.com/new-order-aidlc/leave-requests/ "]) {
      expect(readLocation(s)).toEqual({ kind: "github", owner: "new-order-aidlc", repo: "leave-requests", url: "https://github.com/new-order-aidlc/leave-requests.git" });
    }
    expect(LOCATION_LABEL.github).toBe("GitHub");
  });

  it("the owner is matched without case, so the allow-list check can't be dodged by capitals", () => {
    expect(readLocation("https://github.com/New-Order-AIDLC/x")).toMatchObject({ kind: "github", owner: "new-order-aidlc" });
  });

  it("refuses another host, http, ssh, credentials in the address, a query, and extra path parts", () => {
    for (const s of [
      "https://gitlab.com/a/b", "http://github.com/a/b", "git@github.com:a/b.git", "ssh://git@github.com/a/b", "https://user:pw@github.com/a/b",
      "https://github.com/a/b?x=1", "https://github.com/a/b/tree/main", "https://github.com/a", "https://github.com.evil.io/a/b", "file:///D:/x",
      "https://github.com/../b", "https://github.com/a/..",
    ]) expect(readLocation(s), s).toMatchObject({ problem: expect.stringContaining("GitHub") });
  });

  it("a folder: an absolute path on this computer", () => {
    expect(readLocation("D:/work/shop-checkout")).toEqual({ kind: "folder", path: "D:/work/shop-checkout" });
    expect(readLocation("D:\\work\\shop-checkout")).toEqual({ kind: "folder", path: "D:/work/shop-checkout" });
    expect(readLocation("/srv/repos/shop")).toEqual({ kind: "folder", path: "/srv/repos/shop" });
    expect(LOCATION_LABEL.folder).toBe("Folder on this computer");
  });

  it("refuses a network share or device path (\\\\server\\share, //server, \\\\?\\): reading one would reach another computer", () => {
    for (const s of ["\\\\attacker\\share\\repo", "//attacker/share/repo", "\\\\?\\D:\\work\\app", "\\\\.\\pipe\\x"]) {
      expect(readLocation(s)).toMatchObject({ problem: expect.stringContaining("network") });
    }
  });

  it("refuses a relative folder, a '..' segment (path traversal), a leading '-' and control characters", () => {
    expect(readLocation("work/shop")).toMatchObject({ problem: expect.stringContaining("full path") });
    expect(readLocation("D:/work/../secret")).toMatchObject({ problem: expect.stringContaining("..") });
    expect(readLocation("D:\\work\\..\\secret")).toMatchObject({ problem: expect.stringContaining("..") });
    expect(readLocation("--upload-pack=evil")).toMatchObject({ problem: expect.any(String) });
    expect(readLocation("-c x=y")).toMatchObject({ problem: expect.any(String) });
    expect(readLocation("D:/work/a\u0000b")).toMatchObject({ problem: expect.any(String) });
    expect(readLocation("   ")).toMatchObject({ problem: expect.any(String) });
  });
});

describe("projectSlug", () => {
  it("never a name Windows keeps for a device (con, nul, aux, prn, com1, lpt1)", () => {
    for (const n of ["CON", "nul", "Aux", "prn", "com1", "LPT9"]) expect(projectSlug(n)).toBe(`${n.toLowerCase()}-app`);
    expect(projectSlug("console")).toBe("console");
  });

  it("the folder name and space code: lowercase letters, digits and dashes, 2 to 32 long", () => {
    expect(projectSlug("Leave requests")).toBe("leave-requests");
    expect(projectSlug("  Shop / Checkout (v2)!  ")).toBe("shop-checkout-v2");
    expect(projectSlug("Ünïcode café")).toBe("unicode-cafe");
    expect(projectSlug("a".repeat(50))).toHaveLength(32);
    expect(projectSlug("x")).toMatch(/^[a-z0-9-]{2,32}$/);
    expect(projectSlug("!!!")).toMatch(/^[a-z0-9-]{2,32}$/);
    expect(projectSlug("a".repeat(31) + " b")).not.toMatch(/-$/);
  });
});

describe("starterConfig", () => {
  it("checks run the project's tests when package.json has a test script, else a placeholder", () => {
    expect(starterConfig({ testScript: true, entries: [] }).ci).toEqual([["bun", "test"]]);
    expect(starterConfig({ testScript: false, entries: [] }).ci).toEqual([["git", "diff", "--check"]]);
  });

  it("the Software Engineer may change the repository's own top-level parts (never .aidlc, .git or the locked tests)", () => {
    const c = starterConfig({ testScript: true, entries: [{ name: "src", dir: true }, { name: "package.json", dir: false }, { name: ".aidlc", dir: true }, { name: ".git", dir: true }, { name: "test", dir: true }] });
    expect(c.builderPaths).toEqual(["src/", "package.json", "test/", "index.html", "README.md", ".gitignore"]);
    // A repository with only a README: the first request must be able to add src/ (the gate refused it).
    expect(starterConfig({ testScript: false, entries: [{ name: "README.md", dir: false }] }).builderPaths).toContain("src/");
    expect(c.lockedPaths).toEqual(["test/acceptance/"]);
    // No limit on the size of a change (Alvien, 29 Dec 2026).
    expect(c).not.toHaveProperty("maxDiffLines");
  });

  it("an empty repository gets the usual starting parts", () => {
    expect(starterConfig({ testScript: false, entries: [] }).builderPaths).toEqual(["src/", "test/", "index.html", "package.json", "README.md", ".gitignore"]);
  });
});

describe("location problems: one text each, read back to its key so the screen can say it in the page's language", () => {
  it("every problem fills its values and reads back to the same key and values", async () => {
    const { LOCATION_PROBLEM, problemText, problemOf } = await import("./new-project");
    const vars = { app: "App", owner: "acme", root: "D:/projects" };
    for (const key of Object.keys(LOCATION_PROBLEM) as (keyof typeof LOCATION_PROBLEM)[]) {
      const text = problemText(key, vars);
      expect(text).not.toContain("{");
      expect(problemOf(text)?.key).toBe(key);
    }
    expect(problemOf(problemText("rootMissing", vars))).toEqual({ key: "rootMissing", vars: { root: "D:/projects" } });
    expect(problemOf("Something the server said")).toBeNull();
  });

  it("readLocation answers with these texts", () => {
    expect(readLocation("work/app")).toEqual({ problem: "Enter the folder's full path, like D:/work/my-app." });
  });
});
