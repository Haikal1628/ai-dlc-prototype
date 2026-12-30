import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compareVersions, type Osv, readLibraries, scanLibraries } from "../src/security-libraries";

const root = mkdtempSync(path.join(tmpdir(), "security-libs-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
function repo(files: Record<string, string>) {
  const dir = path.join(root, String(n++));
  for (const [f, t] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), t); }
  return { dir, files: Object.keys(files) };
}
const read = (files: Record<string, string>) => { const r = repo(files), x = readLibraries(r.dir, r.files); return { names: x.used.map(({ pkg: p }) => `${p.ecosystem} ${p.name} ${p.version}`).sort(), unchecked: x.unchecked.map((u) => [u.why, u.what, u.files]) }; };
const REG = "https://registry.npmjs.org/x.tgz";

describe("which libraries a repository uses, per package manager", () => {
  const cases: Record<string, [file: string, text: string, names: string[]]> = {
    "npm, without the owner's own registry, links and git": ["package-lock.json", JSON.stringify({ packages: { "": { version: "1.0.0" }, "node_modules/a": { version: "1.0.0", resolved: REG }, "node_modules/a/node_modules/@s/b": { version: "2.0.0-rc.1", resolved: REG }, "node_modules/own": { version: "1.0.0", resolved: "https://npm.corp.example/own.tgz" }, "node_modules/l": { link: true }, "node_modules/g": { version: "1.0.0", resolved: "git+ssh://git@github.com/x/g.git" } } }), ["npm @s/b 2.0.0-rc.1", "npm a 1.0.0"]],
    "npm, the old format": ["package-lock.json", JSON.stringify({ dependencies: { a: { version: "1.0.0", resolved: REG, dependencies: { b: { version: "2.0.0", resolved: REG } } } } }), ["npm a 1.0.0", "npm b 2.0.0"]],
    "Bun": ["bun.lock", `{ "lockfileVersion": 1, "packages": { "a": ["a@1.0.0", "", {}, "sha512-x"], "@s/b": ["@s/b@2.0.0", "", {}, "x"], "w": ["w@workspace:packages/w"], }, }`, ["npm @s/b 2.0.0", "npm a 1.0.0"]],
    "Yarn 1": ["yarn.lock", `# yarn lockfile v1\n\n\n"@s/b@^2.0.0", "@s/b@^2.1.0":\n  version "2.1.0"\n  resolved "https://registry.yarnpkg.com/x"\n\na@^1.0.0:\n  version "1.0.0"\n  resolved "https://registry.yarnpkg.com/x"\n`, ["npm @s/b 2.1.0", "npm a 1.0.0"]],
    "Yarn 4": ["yarn.lock", `__metadata:\n  version: 8\n\n"a@npm:^1.0.0":\n  version: 1.0.0\n  resolution: "a@npm:1.0.0"\n\n"w@workspace:.":\n  version: 0.0.0-use.local\n  resolution: "w@workspace:."\n`, ["npm a 1.0.0"]],
    "pnpm": ["pnpm-lock.yaml", `lockfileVersion: '9.0'\npackages:\n  a@1.0.0:\n    resolution: {integrity: x}\n  '@s/b@2.0.0(a@1.0.0)':\n    resolution: {integrity: x}\n`, ["npm @s/b 2.0.0", "npm a 1.0.0"]],
    "Composer": ["composer.lock", JSON.stringify({ packages: [{ name: "x/y", version: "v1.2.3" }], "packages-dev": [{ name: "x/z", version: "dev-main" }] }), ["Packagist x/y 1.2.3"]],
    "Poetry": ["poetry.lock", `[[package]]\nname = "jinja2"\nversion = "2.10"\n\n[[package]]\nname = "own"\nversion = "1.0"\n[package.source]\ntype = "git"\nurl = "https://example.com/x"\n`, ["PyPI jinja2 2.10"]],
    "uv": ["uv.lock", `[[package]]\nname = "jinja2"\nversion = "2.10"\nsource = { registry = "https://pypi.org/simple" }\n\n[[package]]\nname = "own"\nversion = "1.0"\nsource = { editable = "." }\n`, ["PyPI jinja2 2.10"]],
    "Go": ["go.mod", "module example.com/me\n\ngo 1.22\n\nrequire (\n\tgolang.org/x/net v0.1.0\n\tgithub.com/a/b v1.2.3 // indirect\n)\n", ["Go github.com/a/b 1.2.3", "Go golang.org/x/net 0.1.0"]],
    "Bundler": ["Gemfile.lock", "GEM\n  remote: https://rubygems.org/\n  specs:\n    rack (2.0.1)\n      x (>= 1)\n    nokogiri (1.10.0-x86_64-linux)\n\nPLATFORMS\n  ruby\n", ["RubyGems nokogiri 1.10.0", "RubyGems rack 2.0.1"]],
    "Cargo": ["Cargo.lock", `[[package]]\nname = "me"\nversion = "0.1.0"\n\n[[package]]\nname = "time"\nversion = "0.1.40"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n`, ["crates.io time 0.1.40"]],
  };
  for (const [name, [file, text, names]] of Object.entries(cases)) test(name, () => expect(read({ [file]: text })).toEqual({ names, unchecked: [] }));
  test("Python's requirements: a version that is not fixed is said to be unread", () => {
    expect(read({ "requirements.txt": "# x\nJinja2==2.10 ; python_version > '3'\nflask>=1\n-r other.txt\ngit+https://example.com/x\n" })).toEqual({ names: ["PyPI Jinja2 2.10"], unchecked: [["noLockfile", "requirements.txt", 1]] });
  });
  test("no lock file, a manager it can't read and a broken file are named, never left out", () => {
    expect(read({ "package.json": `{"dependencies":{"a":"^1"}}`, "java/pom.xml": "<dependencies/>", "php/composer.lock": "{", "tools/package.json": `{"name":"x"}` }).unchecked).toEqual([["noLockfile", "package.json", null], ["packageManager", "java/pom.xml", null], ["unreadable", "php/composer.lock", null]]);
    expect(read({ "package-lock.json": `{"packages":{}}`, "apps/a/package.json": `{"dependencies":{"a":"^1"}}` }).unchecked).toEqual([]);
  });
});

describe("known weaknesses of the libraries", () => {
  const LOCK = { "package-lock.json": JSON.stringify({ packages: { "node_modules/a": { version: "1.2.0", resolved: REG }, "node_modules/b": { version: "1.0.0", resolved: REG }, "node_modules/c": { version: "1.0.0", resolved: REG } } }) };
  const vuln = (id: string, name: string, severity: string, fixed?: string, alias?: string) => ({ id, summary: `${id} text`, ...(alias ? { aliases: [alias] } : {}), database_specific: { severity }, affected: [{ package: { name, ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, ...(fixed ? [{ fixed }] : [])] }] }] });
  const known: Record<string, unknown> = { "GHSA-1": vuln("GHSA-1", "a", "MODERATE", "1.2.5", "CVE-2020-1"), "GHSA-2": vuln("GHSA-2", "a", "CRITICAL", "2.0.0", "CVE-2020-2"), "OTHER-1": vuln("OTHER-1", "a", "LOW", "1.2.5", "CVE-2020-1"), "GHSA-3": vuln("GHSA-3", "b", "HIGH"), "GHSA-4": { ...vuln("GHSA-4", "c", "HIGH"), withdrawn: "2021-01-01" } };
  const run = async (osv: Osv) => { const r = repo(LOCK); return scanLibraries(r.dir, r.files, osv); };
  test("one finding per library, with the version that fixes all of it; paging is followed; a withdrawn one is none", async () => {
    const sent: unknown[] = [], got = await run(async (at, body) => {
      if (at !== "querybatch") return known[at.slice(6)];
      sent.push(body);
      const q = (body as { queries: { page_token?: string }[] }).queries;
      return q.length === 1 ? { results: [{ vulns: [{ id: "GHSA-2" }, { id: "OTHER-1" }] }] } : { results: [{ vulns: [{ id: "GHSA-1" }], next_page_token: "p2" }, { vulns: [{ id: "GHSA-3" }] }, { vulns: [{ id: "GHSA-4" }] }] };
    });
    expect(got.raw.map((r) => [r.library, r.level, r.needs, r.refs, r.keys.length])).toEqual([
      [{ name: "a", version: "1.2.0", fixedIn: "2.0.0" }, "Critical", "majorUpgrade", ["CVE-2020-2", "CVE-2020-1"], 2], [{ name: "b", version: "1.0.0", fixedIn: null }, "High", "noFixYet", ["GHSA-3"], 1],
    ]);
    // Names and versions of packages, and nothing else, leave the computer.
    expect(sent[0]).toEqual({ queries: ["a", "b", "c"].map((name) => ({ package: { name, ecosystem: "npm" }, version: name === "a" ? "1.2.0" : "1.0.0" })) });
    expect(got.scan).toMatchObject({ state: "done", tool: "OSV" });
  });
  test("a service that can't be reached is not a clean result", async () => {
    const got = await run(async () => { throw new Error("offline"); });
    expect(got).toMatchObject({ raw: [], scan: { state: "unchecked" }, unchecked: [{ step: "libraries", why: "offline", what: "osv.dev" }] });
  });
  test("versions in order", () => {
    expect(["1.10.0", "1.2.0", "1.2.0-rc.1", "v1.9"].sort(compareVersions)).toEqual(["1.2.0-rc.1", "1.2.0", "v1.9", "1.10.0"]);
  });
});
