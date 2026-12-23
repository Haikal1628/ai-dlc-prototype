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

/**
 * Every refusal of a location, one English text each with its values in braces. The API sends the filled text; the web
 * reads it back to its key (`problemOf`) and says it in the page's language (`location.problem.<key>`).
 */
export const LOCATION_PROBLEM = {
  missing: "Enter a folder on this computer or a GitHub address.",
  control: "The location has a character that can't be in a folder or an address.",
  dash: "A location can't start with '-'.",
  github: "Use a GitHub address like https://github.com/owner/repository, with nothing after the name.",
  network: "A network share or device path can't be a source. Enter a folder on this computer, like D:/work/my-app.",
  fullPath: "Enter the folder's full path, like D:/work/my-app.",
  dotdot: "A folder path can't contain '..'.",
  noFolder: "There's no folder at that path on this computer.",
  isFile: "That path is a file. Enter the repository's folder.",
  appRepo: "That folder is {app}'s own repository. Use another folder.",
  inRoot: "That folder is already in {app}'s projects folder. Enter the repository the code comes from.",
  notGit: "That folder is not a git repository. Run git init there first, or choose Start empty.",
  insideRepo: "That folder is inside a git repository. Enter the repository's top folder.",
  notOwnGit: "That folder has no own .git folder: it is a worktree or points at another repository. Enter the repository's main folder.",
  noMain: "That repository has no main branch. {app} works on main.",
  githubUnread: "This computer can't read that GitHub repository. Check the address. A private repository works only from {owner}.",
  rootMissing: "The server's projects folder {root} doesn't exist. Ask an Admin to create it, then try again.",
  nameTaken: "A project with this name already has a folder. Choose another name.",
} as const;
export type LocationProblem = keyof typeof LOCATION_PROBLEM;

export function problemText(key: LocationProblem, vars: Record<string, string> = {}): string {
  return LOCATION_PROBLEM[key].replace(/\{(\w+)\}/g, (_, v: string) => vars[v] ?? "");
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MATCHERS = (Object.entries(LOCATION_PROBLEM) as [LocationProblem, string][]).map(([key, text]) => {
  const names: string[] = [];
  const source = text.split(/(\{\w+\})/).map((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    if (!m) return escape(part);
    names.push(m[1]!);
    return "(.+?)";
  }).join("");
  return { key, names, re: new RegExp(`^${source}$`) };
});

/** The key and values of a problem text, or null for any other text (then it is shown as the server wrote it). */
export function problemOf(text: string): { key: LocationProblem; vars: Record<string, string> } | null {
  for (const m of MATCHERS) {
    const hit = m.re.exec(text);
    if (hit) return { key: m.key, vars: Object.fromEntries(m.names.map((n, i) => [n, hit[i + 1]!])) };
  }
  return null;
}

export function readLocation(input: string): LocationRead {
  const s = input.trim();
  if (!s) return { problem: problemText("missing") };
  if (/[\u0000-\u001f\u007f]/.test(s)) return { problem: problemText("control") };
  if (s.startsWith("-")) return { problem: problemText("dash") };
  if (s.includes("://") || /^git@|^ssh:/i.test(s)) {
    const m = GITHUB.exec(s);
    if (!m || m[2] === "." || m[2] === "..") return { problem: problemText("github") };
    const owner = m[1]!.toLowerCase(), repo = m[2]!;
    return { kind: "github", owner, repo, url: `https://github.com/${owner}/${repo}.git` };
  }
  const path = s.replaceAll("\\", "/");
  // \\server\share, //server and the \\?\ and \\.\ device forms: opening one reaches another computer (review I1).
  if (path.startsWith("//")) return { problem: problemText("network") };
  if (!/^[A-Za-z]:\//.test(path) && !path.startsWith("/")) return { problem: problemText("fullPath") };
  if (path.split("/").includes("..")) return { problem: problemText("dotdot") };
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
