import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { repoPathProblem } from "./rules";

/**
 * A project's repository: a name under the one allowed root (AIDLC_REPOS_ROOT; in dev `.superpowers/scratch`), resolved
 * with symlinks followed, so a link cannot lead an agent's writes out of the root. The worker resolves it again before
 * every step: the folder may have changed since the project was saved.
 */
export function resolveRepo(name: string, root: string | null, appRoot: string): { path: string } | { problem: string } {
  if (!root) return { problem: "AI-DLC projects are not set up on this server: set AIDLC_REPOS_ROOT." };
  const outside = { problem: "The repository must be a folder inside the repositories root." };
  let realRoot: string, real: string;
  try {
    realRoot = realpathSync(root);
  } catch {
    return { problem: "The repositories root (AIDLC_REPOS_ROOT) does not exist on this server." };
  }
  const app = path.relative(realRoot, realpathSync(appRoot));
  if (!app || !(app.startsWith("..") || path.isAbsolute(app))) return { problem: "The repositories root must be outside this application's repository." };
  try {
    real = realpathSync(path.join(realRoot, name));
  } catch {
    return { problem: `No folder named ${name} in the repositories root.` };
  }
  const rel = path.relative(realRoot, real);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return outside;
  const inApp = repoPathProblem(real, appRoot);
  if (inApp) return { problem: inApp };
  if (!statSync(real).isDirectory()) return outside;
  return { path: real };
}
