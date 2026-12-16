import path from "node:path";

/**
 * Why a target repository path is refused, or null (DEC-066, AGENTS §1): the target lives outside this repository, so a
 * run never writes the app that runs it, except a project folder in the gitignored scratch area (AGENTS §1: target projects
 * live under `.superpowers/scratch/`). `appRoot` is this repository's root. Both are compared resolved and, on a
 * Windows drive, case-insensitively.
 */
export function repoPathProblem(repoPath: string, appRoot: string): string | null {
  const norm = (p: string) => {
    const r = path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "");
    return /^[A-Za-z]:/.test(r) ? r.toLowerCase() : r;
  };
  const target = norm(repoPath), root = norm(appRoot), scratch = `${root}/.superpowers/scratch/`;
  if (target.startsWith(scratch) && target.length > scratch.length) return null;
  if (target === root || target.startsWith(`${root}/`) || root.startsWith(`${target}/`)) return "The target repository must be outside this application's repository.";
  return null;
}
