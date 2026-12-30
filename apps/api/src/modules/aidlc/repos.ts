import { mkdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { keptText } from "@starterkit/shared/aidlc/kept-problems";
import { repoPathProblem } from "./rules";

// Caught, not `throwIfNoEntry`: a path below a file still throws ENOTDIR on Linux, and that stopped the start.
const isFolder = (at: string) => { try { return statSync(at).isDirectory(); } catch { return false; } };
/**
 * The repositories root as the API and the worker start: a new checkout has none, and "New project" was refused until
 * somebody made it by hand. In production a folder that is not there is only said, since it may be a disk not mounted.
 */
export function prepareRoot(root: string | null, production: boolean): "unset" | "there" | "made" | "missing" {
  if (!root) return "unset";
  if (isFolder(root)) return "there";
  if (production) return "missing";
  try { mkdirSync(root, { recursive: true }); } catch { return "missing"; }
  return "made";
}

/**
 * A project's repository: a name under the one allowed root (AIDLC_REPOS_ROOT; in dev `.superpowers/scratch`), resolved
 * with symlinks followed, so a link cannot lead an agent's writes out of the root. The worker resolves it again before
 * every step: the folder may have changed since the project was saved.
 */
export function resolveRepo(name: string, root: string | null, appRoot: string): { path: string } | { problem: string } {
  if (!root) return { problem: keptText("kept.noRoot") };
  const outside = { problem: keptText("kept.outsideRoot") };
  let realRoot: string, real: string;
  try {
    realRoot = realpathSync(root);
  } catch {
    return { problem: keptText("kept.rootMissing") };
  }
  const app = path.relative(realRoot, realpathSync(appRoot));
  if (!app || !(app.startsWith("..") || path.isAbsolute(app))) return { problem: keptText("kept.rootInApp") };
  try {
    real = realpathSync(path.join(realRoot, name));
  } catch {
    return { problem: keptText("kept.folderMissing", { name }) };
  }
  const rel = path.relative(realRoot, real);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return outside;
  const inApp = repoPathProblem(real, appRoot);
  if (inApp) return { problem: inApp };
  if (!statSync(real).isDirectory()) return outside;
  return { path: real };
}
