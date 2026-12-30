import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Severity } from "@starterkit/shared/aidlc/run";
import type { UncheckedPart } from "@starterkit/shared/aidlc/security-check";
import type { Raw, ScanOut } from "./security-scan";

/**
 * The libraries a repository uses against the public list of known weaknesses (PRD 19.9, K-2): osv.dev, one service for
 * every package manager, so nothing has to be installed per language. Only names and versions of public packages are sent:
 * no code, no file name, no address, and no package that comes from a folder, git or a registry of the owner's own.
 */
export interface Package { ecosystem: string; name: string; version: string }
/** `null`: this file can't be read as what its name says. `loose`: packages named without the version in use. */
type Read = { packages: Package[]; loose?: number } | null;

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const arr = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.map(obj) : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
const PUBLIC = /^(https?:\/\/(registry\.npmjs\.org|registry\.yarnpkg\.com|registry\.npmmirror\.com)\/|$)/;
/** A version as a registry gives it: never a link, a folder or a git address. */
const VERSION = /^v?\d[\w.+!-]*$/;
const list = (ecosystem: string, all: [name: string, version: string][]): Package[] =>
  all.filter(([n, v]) => n && VERSION.test(v)).map(([name, version]) => ({ ecosystem, name, version: ecosystem === "Go" || ecosystem === "Packagist" ? version.replace(/^v/, "") : version }));

function npmLock(text: string): Read {
  const j = obj(JSON.parse(text)), out: [string, string][] = [];
  const add = (name: string, x: Record<string, unknown>) => { if (x.link !== true && PUBLIC.test(str(x.resolved))) out.push([str(x.name) || name, str(x.version)]); };
  if (j.packages) {
    for (const [at, x] of Object.entries(obj(j.packages))) if (at.includes("node_modules/")) add(at.slice(at.lastIndexOf("node_modules/") + 13), obj(x));
  } else {
    const walk = (deps: unknown) => { for (const [name, x] of Object.entries(obj(deps))) { add(name, obj(x)); walk(obj(x).dependencies); } };
    walk(j.dependencies);
  }
  return { packages: list("npm", out) };
}
/** "name@1.2.3", the name's own "@" in front left alone. */
const cut = (s: string): [string, string] => { const at = s.indexOf("@", 1); return at < 0 ? [s, ""] : [s.slice(0, at), s.slice(at + 1)]; };
const bunLock = (text: string): Read => ({
  packages: list("npm", Object.values(obj(obj(Bun.JSONC.parse(text)).packages)).flatMap((x) => (Array.isArray(x) && typeof x[0] === "string" && PUBLIC.test(str(x[1])) ? [cut(x[0])] : []))),
});
function yarnLock(text: string): Read {
  const out: [string, string][] = [];
  for (const block of text.replace(/\r/g, "").split(/\n(?=\S)/)) {
    const head = /^"?((?:@[^@/"]+\/)?[^@"\s,]+)@(?:npm:((?:@[^@/"]+\/)?[^@"\s,^~<>=*\d][^@"\s,]*)@)?/.exec(block), version = /^ {2}version:? "?([^"\n]+)"?/m.exec(block)?.[1];
    const from = /^ {2}resolved "([^"]+)"/m.exec(block)?.[1] ?? "", berry = /^ {2}resolution: "([^"]+)"/m.exec(block)?.[1];
    if (!head || !version || !PUBLIC.test(from) || (berry && !berry.includes("@npm:"))) continue;
    out.push([berry ? cut(berry)[0] : head[2] ?? head[1]!, version]);
  }
  return { packages: list("npm", out) };
}
function pnpmLock(text: string): Read {
  return { packages: list("npm", Object.entries(obj(obj(Bun.YAML.parse(text)).packages)).flatMap(([key, x]) => {
    const k = key.replace(/^\//, "").replace(/\(.*$/, "");
    if (obj(obj(x).resolution).tarball && !PUBLIC.test(str(obj(obj(x).resolution).tarball))) return [];
    const [n, v] = cut(k);
    // Before version 6 of the format: "/name/1.2.3_peers".
    return [v ? [n, v] : [k.slice(0, k.lastIndexOf("/")), k.slice(k.lastIndexOf("/") + 1).replace(/_.*$/, "")]] as [string, string][];
  })) };
}
const composerLock = (text: string): Read => {
  const j = obj(JSON.parse(text));
  return { packages: list("Packagist", [...arr(j.packages), ...arr(j["packages-dev"])].map((x) => [str(x.name), str(x.version)])) };
};
function requirements(text: string): Read {
  const out: [string, string][] = [];
  let loose = 0;
  for (const l of text.replace(/\r/g, "").replace(/\\\n/g, " ").split("\n")) {
    const s = l.replace(/(^|\s)#.*$/, "").trim();
    if (!s || s.startsWith("-") || s.includes("://")) continue;
    const m = /^([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*===?\s*([\w.+!-]+)\s*(?:;.*|--.*)?$/.exec(s);
    if (m) out.push([m[1]!, m[2]!]); else loose++;
  }
  return { packages: list("PyPI", out), loose };
}
const tomlLock = (ecosystem: string) => (text: string): Read => ({
  packages: list(ecosystem, arr(obj(Bun.TOML.parse(text)).package).filter((x) => {
    const s = typeof x.source === "string" ? x.source : JSON.stringify(x.source ?? "");
    // Cargo names a source only for a package that is not the repository's own; uv and Poetry name one for the other kinds.
    return ecosystem === "crates.io" ? s.includes("crates.io-index") : !/"(editable|virtual|directory|path|git|url)"|"type":"legacy"/.test(s) && (!/"registry"/.test(s) || s.includes("pypi.org"));
  }).map((x) => [str(x.name), str(x.version)])),
});
const pipfileLock = (text: string): Read => {
  const j = obj(JSON.parse(text));
  return { packages: list("PyPI", [...Object.entries(obj(j.default)), ...Object.entries(obj(j.develop))].map(([n, x]) => [n, str(obj(x).version).replace(/^==/, "")])) };
};
const goMod = (text: string): Read => ({
  packages: list("Go", [...text.replace(/\/\/.*$/gm, "").matchAll(/^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/\S+|[\w-]+\.[\w.-]+)\s+(v\d\S*)\s*$/gm)].map((m) => [m[1]!, m[2]!])),
});
function gemLock(text: string): Read {
  const gem = /^GEM\r?\n([\s\S]*?)(?=^\S)/m.exec(`${text}\nEND`)?.[1] ?? "";
  return { packages: list("RubyGems", /remote: (?!https:\/\/rubygems\.org)/.test(gem) ? [] : [...gem.matchAll(/^ {4}([\w.-]+) \(([^)\s]+)\)/gm)].map((m) => [m[1]!, m[2]!.replace(/-(x86|x64|arm|aarch|java|universal).*$/, "")])) };
}
const pubLock = (text: string): Read => ({
  packages: list("Pub", Object.entries(obj(obj(Bun.YAML.parse(text)).packages)).filter(([, x]) => str(obj(x).source) === "hosted").map(([n, x]) => [n, str(obj(x).version)])),
});
const nugetLock = (text: string): Read => ({
  packages: list("NuGet", Object.values(obj(obj(JSON.parse(text)).dependencies)).flatMap((fw) => Object.entries(obj(fw)).map(([n, x]) => [n, str(obj(x).resolved)] as [string, string]))),
});

const LOCKS: Record<string, (text: string) => Read> = {
  "package-lock.json": npmLock, "npm-shrinkwrap.json": npmLock, "bun.lock": bunLock, "yarn.lock": yarnLock, "pnpm-lock.yaml": pnpmLock,
  "composer.lock": composerLock, "poetry.lock": tomlLock("PyPI"), "uv.lock": tomlLock("PyPI"), "Pipfile.lock": pipfileLock, "go.mod": goMod,
  "Gemfile.lock": gemLock, "Cargo.lock": tomlLock("crates.io"), "pubspec.lock": pubLock, "packages.lock.json": nugetLock,
};
/** What a project names its libraries in, and the files that would say which versions it uses. None: this check can't read that package manager. */
const NAMES: [file: RegExp, locks: readonly string[]][] = [
  [/^package\.json$/, ["package-lock.json", "npm-shrinkwrap.json", "bun.lock", "bun.lockb", "yarn.lock", "pnpm-lock.yaml"]], [/^composer\.json$/, ["composer.lock"]],
  [/^pyproject\.toml$/, ["poetry.lock", "uv.lock", "requirements.txt"]], [/^Pipfile$/, ["Pipfile.lock"]], [/^Gemfile$/, ["Gemfile.lock"]], [/^Cargo\.toml$/, ["Cargo.lock"]], [/^pubspec\.yaml$/, ["pubspec.lock"]],
  [/\.(cs|fs|vb)proj$/, ["packages.lock.json"]], [/^(pom\.xml|build\.gradle(\.kts)?|build\.sbt|Package\.swift|Podfile|mix\.exs|bun\.lockb)$/, []],
];
/** Names a library, in words each file kind uses. */
const NAMES_ONE = /ependenc(y|ies)|require|PackageReference|gem ['"]|pod ['"]|\.package\(|deps/;
const base = path.posix.basename, dirOf = path.posix.dirname;
const reader = (f: string) => LOCKS[base(f)] ?? (/^requirements[\w.-]*\.txt$/.test(base(f)) ? requirements : undefined);
/** A file that decides which libraries are used: a change of one is why they are looked at again. */
export const isLibraryFile = (f: string): boolean => reader(f) !== undefined || NAMES.some(([re]) => re.test(base(f)));

export function readLibraries(code: string, files: readonly string[]): { used: { file: string; pkg: Package }[]; unchecked: UncheckedPart[] } {
  const used: { file: string; pkg: Package }[] = [], unchecked: UncheckedPart[] = [], there = new Set(files);
  const not = (why: UncheckedPart["why"], what: string, n: number | null = null) => unchecked.push({ step: "libraries", why, what, files: n });
  for (const f of files) {
    const read = reader(f);
    if (read) {
      let r: Read = null;
      try { r = read(readFileSync(path.join(code, f), "utf8")); } catch { /* told below */ }
      if (!r) not("unreadable", f);
      else { for (const pkg of r.packages) used.push({ file: f, pkg }); if (r.loose) not("noLockfile", f, r.loose); }
      continue;
    }
    const kind = NAMES.find(([re]) => re.test(base(f)));
    if (!kind) continue;
    if (!kind[1].length) { not("packageManager", f); continue; }
    // In a workspace one lock at the top serves every folder below it.
    let dir = dirOf(f), locked = false;
    for (;;) { if (kind[1].some((l) => there.has(dir === "." ? l : `${dir}/${l}`))) locked = true; if (locked || dir === ".") break; dir = dirOf(dir); }
    if (!locked && NAMES_ONE.test(readFileSync(path.join(code, f), "utf8"))) not("noLockfile", f);
  }
  return { used, unchecked };
}

/** One call of the weakness list, JSON in and out; it throws when the service can't be reached. */
export type Osv = (path: string, body?: unknown, signal?: AbortSignal) => Promise<unknown>;
export const osvDev: Osv = async (at, body, signal) => {
  const limit = AbortSignal.timeout(30_000);
  const r = await fetch(`https://api.osv.dev/v1/${at}`, { ...(body ? { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}), redirect: "error", credentials: "omit", signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (!r.ok) throw new Error(`osv.dev answered ${r.status}`);
  return r.json();
};

/** Versions compared number by number, a version before its own pre-releases; good enough to choose which fix comes first. */
export function compareVersions(a: string, b: string): number {
  const cutUp = (v: string) => { const [main, pre] = v.replace(/^v/, "").split("+")[0]!.split(/-(.*)/s) as [string, string?]; return { n: main.split(".").map((x) => parseInt(x, 10) || 0), pre: pre ?? "" }; };
  const x = cutUp(a), y = cutUp(b);
  for (let i = 0; i < Math.max(x.n.length, y.n.length); i++) if ((x.n[i] ?? 0) !== (y.n[i] ?? 0)) return (x.n[i] ?? 0) - (y.n[i] ?? 0);
  return x.pre === y.pre ? 0 : !x.pre ? 1 : !y.pre ? -1 : x.pre < y.pre ? -1 : 1;
}
const LEVEL: Record<string, Severity> = { LOW: "Low", MODERATE: "Medium", MEDIUM: "Medium", HIGH: "High", CRITICAL: "Critical" };
const ORDER: readonly Severity[] = ["Low", "Medium", "High", "Critical"];

interface Weakness { id: string; names: string[]; level: Severity; summary: string; fixedIn: string | null }
/** What the list says of one weakness for this package at this version; null: withdrawn. */
function weakness(v: Record<string, unknown>, p: Package): Weakness | null {
  if (v.withdrawn) return null;
  const id = str(v.id), fixed = arr(v.affected).filter((a) => str(obj(a.package).name).toLowerCase() === p.name.toLowerCase() && str(obj(a.package).ecosystem).split(":")[0] === p.ecosystem)
    .flatMap((a) => arr(a.ranges)).filter((r) => r.type !== "GIT").flatMap((r) => arr(r.events).map((e) => str(e.fixed))).filter((f) => f && compareVersions(f, p.version) > 0).sort(compareVersions);
  const malware = id.startsWith("MAL-"), names = [id, ...(Array.isArray(v.aliases) ? v.aliases.map(str) : [])].filter((n) => /^(CVE|GHSA|MAL|PYSEC|RUSTSEC|GO)-/.test(n));
  return { id, names, level: malware ? "Critical" : LEVEL[str(obj(v.database_specific).severity).toUpperCase()] ?? "Medium", summary: str(v.summary) || str(v.details).split("\n")[0]!.slice(0, 200), fixedIn: fixed[0] ?? null };
}
const BATCH = 500, ASK_AT_ONCE = 8, WEAKNESSES_MAX = 2_000;
const major = (v: string) => { const [a, b] = v.replace(/^v/, "").split("."); return a === "0" ? `0.${b}` : a; };

export async function scanLibraries(code: string, files: readonly string[], osv: Osv, signal?: AbortSignal): Promise<ScanOut> {
  const t0 = performance.now(), { used, unchecked } = readLibraries(code, files), TOOL = "OSV";
  const end = (raw: Raw[], ran = true): ScanOut => ({ raw, unchecked, scan: { step: "libraries", state: !ran ? "unchecked" : unchecked.length ? "partly" : "done", tool: ran ? TOOL : null, version: null, ms: Math.round(performance.now() - t0) } });
  const by = new Map<string, { pkg: Package; files: Set<string> }>();
  for (const { file, pkg } of used) { const k = `${pkg.ecosystem}|${pkg.name}|${pkg.version}`, x = by.get(k) ?? { pkg, files: new Set<string>() }; x.files.add(file); by.set(k, x); }
  const all = [...by.values()], ids = all.map(() => new Set<string>()), details = new Map<string, Record<string, unknown>>();
  try {
    let ask = all.map((x, i) => ({ i, token: undefined as string | undefined, pkg: x.pkg }));
    while (ask.length) {
      const now = ask.slice(0, BATCH), rest = ask.slice(BATCH);
      const got = arr(obj(await osv("querybatch", { queries: now.map(({ pkg, token }) => ({ package: { name: pkg.name, ecosystem: pkg.ecosystem }, version: pkg.version, ...(token ? { page_token: token } : {}) })) }, signal)).results);
      if (got.length !== now.length) throw new Error("osv.dev left out an answer");
      const more = got.flatMap((r, n) => { for (const v of arr(r.vulns)) ids[now[n]!.i]!.add(str(v.id)); return str(r.next_page_token) ? [{ ...now[n]!, token: str(r.next_page_token) }] : []; });
      ask = [...more, ...rest];
    }
    const wanted = [...new Set(ids.flatMap((s) => [...s]))].filter((id) => /^[\w.:-]+$/.test(id));
    if (wanted.length > WEAKNESSES_MAX) unchecked.push({ step: "libraries", why: "tooMany", what: null, files: null });
    const queue = wanted.slice(0, WEAKNESSES_MAX);
    await Promise.all(Array.from({ length: ASK_AT_ONCE }, async () => { for (let id = queue.shift(); id; id = queue.shift()) details.set(id, obj(await osv(`vulns/${id}`, undefined, signal))); }));
  } catch {
    if (signal?.aborted) throw signal.reason;
    unchecked.push({ step: "libraries", why: "offline", what: "osv.dev", files: null });
    return end([], false);
  }
  const raw = all.flatMap(({ pkg, files: at }, i): Raw[] => {
    const seen: Weakness[] = [];
    // The same weakness under two lists' names counts once, with what either knows.
    for (const id of ids[i]!) {
      const w = details.has(id) ? weakness(details.get(id)!, pkg) : null, same = w && seen.find((s) => s.names.some((n) => w.names.includes(n)));
      if (!w) continue;
      if (!same) seen.push(w); else Object.assign(same, { names: [...new Set([...same.names, ...w.names])], fixedIn: same.fixedIn ?? w.fixedIn, level: same.id.startsWith("GHSA") ? same.level : w.level, summary: same.summary || w.summary });
    }
    if (!seen.length) return [];
    seen.sort((a, b) => ORDER.indexOf(b.level) - ORDER.indexOf(a.level));
    const fixes = seen.flatMap((w) => (w.fixedIn ? [w.fixedIn] : [])).sort(compareVersions), fixedIn = fixes.at(-1) ?? null, open = seen.filter((w) => !w.fixedIn).length;
    return [{
      keys: seen.map((w) => createHash("sha256").update(`library|${pkg.ecosystem}|${pkg.name}|${w.names.find((n) => n.startsWith("CVE-")) ?? w.id}`).digest("hex").slice(0, 32)),
      kind: "library", rule: seen[0]!.id, level: seen[0]!.level, tool: TOOL, exempted: false,
      message: `${pkg.name} ${pkg.version}: ${seen.slice(0, 5).map((w) => w.summary).join("; ")}${seen.length > 5 ? `; and ${seen.length - 5} more` : ""}`,
      fix: fixedIn ? `Update ${pkg.name} to ${fixedIn}${open ? `; ${open} of ${seen.length} weaknesses have no fixed version yet` : ""}.` : "",
      places: [...at].map((file) => ({ file, line: null, commit: null })), refs: [...new Set(seen.map((w) => w.names.find((n) => n.startsWith("CVE-")) ?? w.id))],
      library: { name: pkg.name, version: pkg.version, fixedIn }, needs: !fixedIn ? "noFixYet" : major(fixedIn) !== major(pkg.version) ? "majorUpgrade" : null,
    }];
  });
  return end(raw);
}
