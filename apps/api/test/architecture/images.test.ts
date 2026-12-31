// The Docker images and the dev stack against the workspaces they are made from, read from the files. A new workspace, or a
// folder the AI-DLC engine starts to read, breaks an image only when somebody builds one, on a server; here it fails first.
// Each rule has a fixture that proves it fails. CI builds and starts both images (.github/workflows/ci.yml, job `images`).
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "../../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

/** A workspace: its folder, its package name and the workspaces it depends on, by name. */
type Workspace = { dir: string; name: string; needs: string[] };
type Copy = { from: string | null; paths: string[] };
type Stage = { copies: Copy[]; manifests: Copy[] | null };

function workspaces(): Workspace[] {
  const { workspaces: globs } = JSON.parse(read("package.json")) as { workspaces: string[] };
  return globs.flatMap((g) => [...new Bun.Glob(`${g}/package.json`).scanSync(ROOT)]).map((f) => f.replaceAll("\\", "/")).sort().map((f) => {
    const { name, dependencies = {} } = JSON.parse(read(f)) as { name: string; dependencies?: Record<string, string> };
    return { dir: path.posix.dirname(f), name, needs: Object.entries(dependencies).flatMap(([n, v]) => (v.startsWith("workspace:") ? [n] : [])) };
  });
}

/** The stages of a Dockerfile: what each copies, and what it had copied when it installed (null: it installs nothing). */
function stagesOf(dockerfile: string): Stage[] {
  const out: Stage[] = [];
  for (const line of dockerfile.split(/\r?\n/)) {
    if (/^FROM /.test(line)) out.push({ copies: [], manifests: null });
    const stage = out.at(-1), words = /^COPY (.+)$/.exec(line)?.[1]!.split(/\s+/);
    if (stage && /^RUN bun install\b/.test(line)) stage.manifests ??= [...stage.copies];
    if (stage && words) stage.copies.push({ from: words.find((w) => w.startsWith("--from="))?.slice(7) ?? null, paths: words.filter((w) => !w.startsWith("--")).slice(0, -1) });
  }
  return out;
}
const covers = (copied: string, wanted: string) => copied === wanted || wanted.startsWith(`${copied}/`);
const context = (copies: Copy[], wanted: string) => copies.some((c) => c.from === null && c.paths.some((p) => covers(p, wanted)));

/** (1) `bun install --frozen-lockfile` refuses when a workspace the lockfile names is not there. */
function missingManifests(dockerfile: string, all: Workspace[]): string[] {
  const installs = stagesOf(dockerfile).flatMap((s) => (s.manifests ? [s.manifests] : []));
  if (!installs.length) return ["no stage installs"];
  return installs.flatMap((copies) => all.flatMap((w) => (context(copies, `${w.dir}/package.json`) ? [] : [`${w.dir}/package.json is not copied before the install`])));
}

/** (2) An app needs the source of each workspace it depends on, theirs included, with that workspace's own packages. */
function missingSources(dockerfile: string, app: string, all: Workspace[], beside: string[] = []): string[] {
  const own = all.find((w) => w.dir === app)!, reached = new Set<Workspace>();
  const reach = (w: Workspace) => { for (const n of w.needs) { const x = all.find((y) => y.name === n)!; if (!reached.has(x)) { reached.add(x); reach(x); } } };
  reach(own);
  const stage = stagesOf(dockerfile).findLast((s) => context(s.copies, `${app}/src`));
  if (!stage) return [`${app}/src is not copied`];
  return [
    ...[...reached].flatMap(({ dir }) => [
      ...(stage.copies.some((c) => c.from === null && c.paths.some((p) => covers(p, `${dir}/src`) || p.startsWith(`${dir}/src/`))) ? [] : [`${dir}/src is not copied`]),
      ...(stage.manifests || stage.copies.some((c) => c.from !== null && c.paths.some((p) => covers(p, `/app/${dir}`))) ? [] : [`${dir} comes without its packages`]),
    ]),
    ...beside.flatMap((dir) => (context(stage.copies, dir) ? [] : [`${dir} is not copied`])),
  ];
}
/** The folders beside its `src` that the engine reads or starts programs from. */
const besideSource = (dir: string, sources: string[]) =>
  [...new Set(sources.flatMap((s) => [...s.matchAll(/import\.meta\.dir,\s*"\.\.\/([\w-]+)/g)].map((m) => `${dir}/${m[1]}`)))].sort();

/** (3) The dev stack mounts the checkout: packages for Linux must not land in the folders this computer uses. */
const missingVolumes = (compose: string, all: Workspace[]) =>
  ["", ...all.map((w) => `/${w.dir}`)].flatMap((dir) => (new RegExp(`^\\s*- \\w+:/app${dir}/node_modules\\s*$`, "m").test(compose) ? [] : [`/app${dir}/node_modules has no volume`]));

/** (4) The security check's scanners (PRD 19.9): the image and the dev stack install the same ones, each at a version that cannot move. */
function scannerProblems(files: Record<string, string>, list: string): string[] {
  const tags = new Set<string>(), out: string[] = [];
  for (const [name, text] of Object.entries(files)) {
    const tag = /--from=ghcr\.io\/gitleaks\/gitleaks:(\S+) /.exec(text)?.[1];
    if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "")) out.push(`${name} has no Gitleaks at an exact version`);
    else tags.add(tag!);
    if (!/^\s*RUN sh \S*install-semgrep\.sh\s*$/m.test(text)) out.push(`${name} does not install Semgrep`);
  }
  if (tags.size > 1) out.push(`Gitleaks differs: ${[...tags].sort().join(", ")}`);
  if (!/^semgrep==\d+\.\d+\.\d+ \\$/m.test(list)) out.push("semgrep.txt does not name an exact Semgrep");
  return out;
}

describe("the Docker images follow the workspaces", () => {
  const all = workspaces();
  const engine = () => [...new Bun.Glob("apps/engine/src/*.ts").scanSync(ROOT)].map(read);

  it("both images install with every workspace's manifest there", () => {
    expect(all.map((w) => w.dir)).toContain("apps/engine");
    for (const app of ["apps/api", "apps/web"]) expect({ app, missing: missingManifests(read(`${app}/Dockerfile`), all) }).toEqual({ app, missing: [] });
  });

  it("each image holds the source it runs or is built from; the API's also what the AI-DLC engine reads beside its code", () => {
    const beside = besideSource("apps/engine", engine());
    expect(beside).toEqual(["apps/engine/rules", "apps/engine/tools", "apps/engine/vendor"]);
    expect(missingSources(read("apps/api/Dockerfile"), "apps/api", all, beside)).toEqual([]);
    expect(missingSources(read("apps/web/Dockerfile"), "apps/web", all)).toEqual([]);
  });

  it("the dev stack keeps the packages of every workspace in a volume of its own", () => {
    expect(missingVolumes(read("docker-compose.dev.yml"), all)).toEqual([]);
  });

  it("the image and the dev stack hold the security check's scanners, the same ones", () => {
    const files = { "apps/api/Dockerfile": read("apps/api/Dockerfile"), "docker-compose.dev.yml": read("docker-compose.dev.yml") };
    expect(scannerProblems(files, read("scripts/semgrep.txt").replaceAll("\r\n", "\n"))).toEqual([]);
  });

  describe("fixture: each rule fails on a violation", () => {
    const some: Workspace[] = [{ dir: "apps/api", name: "api", needs: ["engine"] }, { dir: "apps/engine", name: "engine", needs: ["shared"] }, { dir: "packages/shared", name: "shared", needs: [] }];
    const good = ["FROM bun AS deps", "COPY apps/api/package.json apps/api/", "COPY apps/engine/package.json apps/engine/", "COPY packages/shared/package.json packages/shared/", "RUN bun install --frozen-lockfile",
      "FROM bun", "COPY --from=deps /app/packages packages", "COPY --from=deps /app/apps/engine apps/engine", "COPY packages/shared/src packages/shared/src", "COPY apps/engine/src apps/engine/src",
      "COPY apps/engine/rules apps/engine/rules", "COPY apps/api/src apps/api/src"];
    const without = (line: string) => { expect(good).toContain(line); return good.filter((l) => l !== line).join("\n"); };
    const sources = (file: string) => missingSources(file, "apps/api", some, ["apps/engine/rules"]);

    it("a manifest that is missing, or comes only after the install", () => {
      expect(missingManifests(good.join("\n"), some)).toEqual([]);
      const line = "COPY apps/engine/package.json apps/engine/", missing = ["apps/engine/package.json is not copied before the install"];
      expect(missingManifests(without(line), some)).toEqual(missing);
      expect(missingManifests(without(line).replace("--frozen-lockfile", `--frozen-lockfile\n${line}`), some)).toEqual(missing);
      expect(missingManifests("FROM bun\nCOPY . .", some)).toEqual(["no stage installs"]);
    });

    it("a workspace without its source or its packages, a dependency's own included, and a folder beside the engine's source", () => {
      expect(sources(good.join("\r\n"))).toEqual([]);
      expect(sources(without("COPY apps/engine/src apps/engine/src"))).toEqual(["apps/engine/src is not copied"]);
      expect(sources(without("COPY packages/shared/src packages/shared/src"))).toEqual(["packages/shared/src is not copied"]);
      expect(sources(without("COPY --from=deps /app/apps/engine apps/engine"))).toEqual(["apps/engine comes without its packages"]);
      expect(sources(without("COPY apps/engine/rules apps/engine/rules"))).toEqual(["apps/engine/rules is not copied"]);
      expect(besideSource("apps/engine", ['path.resolve(import.meta.dir, "../rules/a.md")', 'path.join(import.meta.dir, "../tools")', 'path.join(import.meta.dir, "same.ts")'])).toEqual(["apps/engine/rules", "apps/engine/tools"]);
    });

    it("a workspace whose packages land in the checkout", () => {
      const compose = "    volumes:\n      - .:/app\n      - node_modules:/app/node_modules\n      - api_node_modules:/app/apps/api/node_modules\n      - shared_node_modules:/app/packages/shared/node_modules\n";
      expect(missingVolumes(compose, some)).toEqual(["/app/apps/engine/node_modules has no volume"]);
    });

    it("a scanner that is missing, may move, or differs between the two", () => {
      const both = (tag: string) => `COPY --from=ghcr.io/gitleaks/gitleaks:${tag} /usr/bin/gitleaks /usr/local/bin/gitleaks\nRUN sh /opt/install-semgrep.sh\n`, list = "semgrep==1.2.3 \\\n    --hash=sha256:0\n";
      expect(scannerProblems({ a: both("v1.2.3"), b: both("v1.2.3") }, list)).toEqual([]);
      expect(scannerProblems({ a: both("v1.2.3"), b: both("v1.2.4") }, list)).toEqual(["Gitleaks differs: v1.2.3, v1.2.4"]);
      expect(scannerProblems({ a: both("latest"), b: "FROM bun" }, "semgrep>=1.2.3")).toEqual(["a has no Gitleaks at an exact version", "b has no Gitleaks at an exact version", "b does not install Semgrep", "semgrep.txt does not name an exact Semgrep"]);
    });
  });
});
