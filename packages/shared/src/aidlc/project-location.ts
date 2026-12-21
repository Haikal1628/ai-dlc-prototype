/**
 * New project (PRD 0.74 "Project baru"): where a project's code comes from, read from the one "Folder or GitHub address"
 * field, and what a new project starts with. Pure and zod-free, so the dialog shows the same answer the API acts on. The
 * API checks everything again before git runs: these rules only decide what may be handed to git, and in which form.
 */
export type CodeAt =
  | { kind: "github"; owner: string; repo: string; url: string }
  | { kind: "folder"; path: string };

/** GitHub owners whose private repositories may be cloned with this computer's GitHub login (PRD 0.74, for now). */
export const PRIVATE_GITHUB_OWNERS = ["new-order-aidlc"] as const;

const GITHUB = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/;
const NO_GITHUB = "Only GitHub addresses work here: https://github.com/<owner>/<repository>.";
const NO_FOLDER = "Type the folder's full path, such as D:/work/shop, or a GitHub address.";

export function whereCode(input: string): CodeAt | { problem: string } {
  const s = input.trim();
  if (!s) return { problem: NO_FOLDER };
  // eslint-disable-next-line no-control-regex -- control characters are what this refuses
  if (/[\u0000-\u001f\u007f]/.test(s)) return { problem: "The address has characters that can't be part of a path." };
  if (s.startsWith("-")) return { problem: NO_FOLDER };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^[a-z][a-z0-9+.-]*::/i.test(s) || /^[^/\\:]+@[^/\\:]+:/.test(s)) {
    const m = GITHUB.exec(s);
    if (!m) return { problem: NO_GITHUB };
    const owner = m[1]!.toLowerCase(), repo = m[2]!;
    if (repo === "." || repo === ".." || repo.startsWith("-") || repo.startsWith(".")) return { problem: NO_GITHUB };
    return { kind: "github", owner, repo, url: `https://github.com/${owner}/${repo}.git` };
  }
  const p = s.replace(/\\/g, "/");
  if (p.startsWith("//")) return { problem: "A network share can't be used. Copy the repository to this computer first." };
  const full = /^[A-Za-z]:\//.test(p) || p.startsWith("/");
  if (!full) return { problem: NO_FOLDER };
  const parts = p.split("/");
  if (parts.some((x) => x === ".." || x === ".")) return { problem: "The path can't contain '.' or '..' parts. Type the folder's own full path." };
  return { kind: "folder", path: p.length > 3 ? p.replace(/\/+$/, "") : p };
}

/** Whether git may use this computer's GitHub login for a repository of `owner`; else it clones without any login. */
export function cloneWithLogin(owner: string): boolean {
  return (PRIVATE_GITHUB_OWNERS as readonly string[]).includes(owner.toLowerCase());
}

/** The project's folder under the repositories root, also its space code: lowercase letters, digits, dashes, 2 to 32. */
export function projectFolder(name: string): string {
  const s = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
  return s.length >= 2 ? s : `project${s ? `-${s}` : ""}`;
}

export interface FirstConfig { ci: string[][]; builderPaths: string[]; lockedPaths: string[]; maxDiffLines: number }
const STARTING_PARTS = ["src/", "test/", "index.html", "package.json", "README.md"];

/**
 * The `.aidlc/project.json` a new project starts with (read by the engine, `apps/engine/src/project.ts`): it needs a
 * CI command, so a repository without a test script gets git's own whitespace check. The Software Engineer may change the
 * repository's top-level parts but none starting with "." (.aidlc, .git, .github); acceptance tests are locked.
 */
export function firstConfig(repo: { testScript: boolean; top: { name: string; dir: boolean }[] }): FirstConfig {
  const own = repo.top.filter((e) => !e.name.startsWith(".")).map((e) => (e.dir ? `${e.name}/` : e.name));
  return {
    ci: repo.testScript ? [["bun", "test"]] : [["git", "diff", "--check"]],
    builderPaths: own.length ? own : [...STARTING_PARTS],
    lockedPaths: ["test/acceptance/"],
    maxDiffLines: 400,
  };
}
