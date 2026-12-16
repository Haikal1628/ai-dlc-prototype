import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { scrubbedEnv, sh } from "./proc";
import type { ProjectConfig } from "./project";

export interface CiCommand { command: string; exit: number; ms: number; tail: string }
export interface CiRun { pass: boolean; ms: number; commands: CiCommand[] }

/**
 * Runs the project's CI commands in order and stops at the first failure; keeps the last lines of each output.
 * The commands run code an agent wrote, so they get an empty home folder: no sign-in or key files of the person to read.
 */
export async function runCi(dir: string, cfg: ProjectConfig): Promise<CiRun> {
  const home = mkdtempSync(path.join(tmpdir(), "aidlc-ci-home-"));
  const env = { ...scrubbedEnv(), HOME: home, USERPROFILE: home, HOMEPATH: home, APPDATA: home, LOCALAPPDATA: home };
  const commands: CiCommand[] = [];
  for (const cmd of cfg.ci) {
    const r = await sh(cmd, dir, 120_000, env);
    commands.push({ command: cmd.join(" "), exit: r.exit, ms: r.ms, tail: r.out.trim().split(/\r?\n/).slice(-20).join("\n") });
    if (r.exit !== 0) break;
  }
  return { pass: commands.every((c) => c.exit === 0), ms: commands.reduce((n, c) => n + c.ms, 0), commands };
}
