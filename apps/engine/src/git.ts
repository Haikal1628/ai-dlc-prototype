import { sh, type Ran } from "./proc";

/** git in `dir`; throws with the command and its output when git fails. */
export async function git(dir: string, ...args: string[]): Promise<Ran> {
  const r = await sh(["git", ...args], dir);
  if (r.exit !== 0) throw new Error(`git ${args.join(" ")} failed (${r.exit}): ${r.out.trim()}`);
  return r;
}
export const head = async (dir: string) => (await git(dir, "rev-parse", "HEAD")).out.trim();
/** The Orchestrator's own identity: every commit on a run branch is made by it, never by an agent. */
export const ORCHESTRATOR = ["-c", "user.name=aidlc-orchestrator", "-c", "user.email=orchestrator@aidlc.local"];
