import { describe, expect, it } from "vitest";
import { SPACE_CODE } from "../spaces";
import { cloneWithLogin, firstConfig, projectFolder, whereCode, PRIVATE_GITHUB_OWNERS } from "./project-location";

// PRD 0.74 "Project baru": one field takes a folder on this computer or a GitHub address, and New Order says which.
describe("whereCode: what the 'Folder or GitHub address' field holds", () => {
  it("a GitHub repository address, with or without .git or a trailing slash; the owner without case", () => {
    for (const s of ["https://github.com/new-order-aidlc/test-private", "https://github.com/New-Order-AIDLC/test-private.git", "  https://github.com/new-order-aidlc/test-private/  "]) {
      expect(whereCode(s)).toEqual({ kind: "github", owner: "new-order-aidlc", repo: "test-private", url: "https://github.com/new-order-aidlc/test-private.git" });
    }
  });
  it("refuses any other host or scheme, a login in the address, a query or fragment, extra path parts and dot segments", () => {
    for (const s of [
      "https://gitlab.com/a/b", "http://github.com/a/b", "git@github.com:a/b.git", "ssh://git@github.com/a/b", "https://user:pw@github.com/a/b",
      "https://token@github.com/a/b", "https://github.com/a/b?x=1", "https://github.com/a/b#x", "https://github.com/a/b/tree/main", "https://github.com/a",
      "https://github.com.evil.io/a/b", "https://evil.io/github.com/a/b", "https://github.com:8443/a/b", "https://github.com/../b", "https://github.com/a/..",
      "https://github.com/a/.git", "https://github.com/-a/b", "file:///D:/x", "ext::sh -c evil",
    ]) expect(whereCode(s), s).toHaveProperty("problem");
  });
  it("a folder: a full path on this computer, slashes either way", () => {
    expect(whereCode("D:\\work\\shop-checkout")).toEqual({ kind: "folder", path: "D:/work/shop-checkout" });
    expect(whereCode("D:/work/shop-checkout/")).toEqual({ kind: "folder", path: "D:/work/shop-checkout" });
    expect(whereCode("/srv/repos/shop")).toEqual({ kind: "folder", path: "/srv/repos/shop" });
  });
  it("refuses a relative folder, a '..' or '.' part, a leading '-', a network share and control characters", () => {
    for (const s of ["work/shop", "D:/work/../secret", "D:\\work\\..\\secret", "D:/work/./x", "-c x=y", "--upload-pack=evil", "\\\\server\\share\\repo", "//server/share", "D:/a\u0000b", "D:/a\nb", "", "   "]) {
      expect(whereCode(s), JSON.stringify(s)).toHaveProperty("problem");
    }
  });
  it("a problem says what to type, in words", () => {
    expect(whereCode("work/shop")).toEqual({ problem: "Type the folder's full path, such as D:/work/shop, or a GitHub address." });
    expect(whereCode("https://gitlab.com/a/b")).toEqual({ problem: "Only GitHub addresses work here: https://github.com/<owner>/<repository>." });
  });
});

describe("cloneWithLogin: private repositories only from the allowed owners (PRD 0.74)", () => {
  it("the computer's GitHub login is used for new-order-aidlc only; anyone else is cloned without it, so only a public repository works", () => {
    expect(PRIVATE_GITHUB_OWNERS).toEqual(["new-order-aidlc"]);
    expect(cloneWithLogin("new-order-aidlc")).toBe(true);
    expect(cloneWithLogin("someone-else")).toBe(false);
  });
});

describe("projectFolder: the folder and space code a project's name gives", () => {
  it("lowercase letters, digits and dashes, 2 to 32 long: a valid space code", () => {
    expect(projectFolder("Leave requests")).toBe("leave-requests");
    expect(projectFolder("  Shop / Checkout (v2)!  ")).toBe("shop-checkout-v2");
    expect(projectFolder("Café ünïcode")).toBe("cafe-unicode");
    expect(projectFolder("a".repeat(31) + " b")).toBe("a".repeat(31));
    for (const s of ["x", "!!!", "a".repeat(80), "Tasks app"]) expect(projectFolder(s), s).toMatch(SPACE_CODE);
  });
});

describe("firstConfig: the .aidlc/project.json a new project starts with", () => {
  it("checks run the tests when package.json has a test script, else git's own check, so the engine always has a CI command", () => {
    expect(firstConfig({ testScript: true, top: [] }).ci).toEqual([["bun", "test"]]);
    expect(firstConfig({ testScript: false, top: [] }).ci).toEqual([["git", "diff", "--check"]]);
  });
  it("the Software Engineer may change the repository's own top-level parts, never .aidlc, .git or the locked tests", () => {
    const c = firstConfig({ testScript: true, top: [{ name: "src", dir: true }, { name: "package.json", dir: false }, { name: ".aidlc", dir: true }, { name: ".git", dir: true }, { name: ".github", dir: true }] });
    expect(c).toEqual({ ci: [["bun", "test"]], builderPaths: ["src/", "package.json"], lockedPaths: ["test/acceptance/"], maxDiffLines: 400 });
  });
  it("an empty repository gets the usual starting parts", () => {
    expect(firstConfig({ testScript: false, top: [] }).builderPaths).toEqual(["src/", "test/", "index.html", "package.json", "README.md"]);
  });
});
