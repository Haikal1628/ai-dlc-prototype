/**
 * New project (PRD 0.74 "Project baru", F-A5): one field takes a folder on this computer or a GitHub address, and the app
 * says which. Read here, the same in the browser (the label under the field) and the API (the check before anything is
 * made). Only a plain https GitHub address or a full folder path passes: no other host, no credentials, no query, no
 * `..`, nothing git could read as an option.
 */
export type Location =
  | { kind: "github"; owner: string; repo: string; url: string }
  | { kind: "folder"; path: string };
export type LocationRead = Location | { problem: string };

/** The only owner whose private repositories this computer's own GitHub sign-in may read (PRD 0.74 "GitHub"). */
export const SIGN_IN_OWNER = "new-order-aidlc";

export const LOCATION_LABEL: Record<Location["kind"], string> = { github: "GitHub", folder: "Folder on this computer" };

const GITHUB = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/;
const GITHUB_PROBLEM = "Use a GitHub address like https://github.com/owner/repository, with nothing after the name.";

export function readLocation(input: string): LocationRead {
  const s = input.trim();
  if (!s) return { problem: "Enter a folder on this computer or a GitHub address." };
  if (/[\u0000-\u001f\u007f]/.test(s)) return { problem: "The location has a character that can't be in a folder or an address." };
  if (s.startsWith("-")) return { problem: "A location can't start with '-'." };
  if (s.includes("://") || /^git@|^ssh:/i.test(s)) {
    const m = GITHUB.exec(s);
    if (!m || m[2] === "." || m[2] === "..") return { problem: GITHUB_PROBLEM };
    const owner = m[1]!.toLowerCase(), repo = m[2]!;
    return { kind: "github", owner, repo, url: `https://github.com/${owner}/${repo}.git` };
  }
  const path = s.replaceAll("\\", "/");
  // \\server\share, //server and the \\?\ and \\.\ device forms: opening one reaches another computer (review I1).
  if (path.startsWith("//")) return { problem: "A network share or device path can't be a source. Enter a folder on this computer, like D:/work/my-app." };
  if (!/^[A-Za-z]:\//.test(path) && !path.startsWith("/")) return { problem: "Enter the folder's full path, like D:/work/my-app." };
  if (path.split("/").includes("..")) return { problem: "A folder path can't contain '..'." };
  return { kind: "folder", path: path.length > 3 && path.endsWith("/") ? path.slice(0, -1) : path };
}

/** The project's folder name under the projects root and its space code: lowercase letters, digits and dashes, 2 to 32. */
export function projectSlug(name: string): string {
  const s = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
  // A name Windows keeps for a device can't be a folder there (con, nul, aux, prn, com1-9, lpt1-9).
  if (/^(con|nul|aux|prn|com[0-9]|lpt[0-9])$/.test(s)) return `${s}-app`;
  if (s.length >= 2) return s;
  return s ? `${s}-app` : "project";
}

/** What the Software Engineer may always make: a repository with only a README has no src/ yet, and still needs one. */
const STARTER_PATHS = ["src/", "test/", "index.html", "package.json", "README.md"];
/** Never the Software Engineer's: the app's own settings and git's folder. */
const NOT_BUILDER = new Set([".aidlc", ".git"]);

export interface StarterConfig { ci: string[][]; builderPaths: string[]; lockedPaths: string[]; maxDiffLines: number; highRiskPaths: string[] }
/**
 * `.aidlc/project.json` for a repository that has none (the starter commit): checks run the project's
 * tests when package.json has a test script, else a placeholder; the Software Engineer may change the repository's own
 * top-level parts and make the usual ones it lacks; the acceptance tests stay locked.
 */
export function starterConfig(repo: { testScript: boolean; entries: readonly { name: string; dir: boolean }[] }): StarterConfig {
  const own = repo.entries.filter((e) => !NOT_BUILDER.has(e.name)).map((e) => (e.dir ? `${e.name}/` : e.name));
  return {
    ci: repo.testScript ? [["bun", "test"]] : [["git", "diff", "--check"]],
    builderPaths: [...new Set([...own, ...STARTER_PATHS])],
    lockedPaths: ["test/acceptance/"],
    maxDiffLines: 400,
    highRiskPaths: [],
  };
}
