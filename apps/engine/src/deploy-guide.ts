import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deployOf, previewOf } from "@starterkit/shared/aidlc/deploy";
import { withOwnPorts } from "@starterkit/shared/aidlc/own-ports";
import type { AgentInput } from "./agents";
import { deployAt, isLoopback, ownPortMoves } from "./deploy";
import { freePorts, type PortsFolder } from "./ports";
import { PROJECT_FILE } from "./project";
import { isPhoneApp } from "./phone-app";
import type { PromptRole } from "./prompts";

/**
 * How a project gets its deploy settings (kontrak G3 section 9): no agent of its own, an ordinary request whose agents read
 * this guide. A file in the run folder for the length of a call, like the antislop rules: it is too long for a prompt of
 * which most requests need nothing. The project's own state and its own two ports are filled in.
 */
export const DEPLOY_GUIDE = "deploy-guide.md";
const GUIDE = path.resolve(import.meta.dir, "../rules/deploy.md");

/** Whether a `deploy` value names this port, valid or not: on a port main names, the project's own app answers. */
export function namesPort(raw: unknown): (port: number) => boolean {
  const text = JSON.stringify(raw ?? null);
  return (port) => new RegExp(`:${port}(?!\\d)`).test(text);
}

/** The guide for the project `repo` is a working copy of. */
export async function deployGuide(repo: string, ports: PortsFolder): Promise<string> {
  // As the file has it: on ports of its own (PRD 19.6 R-4) the project keeps the ones in the code, which another project may use.
  const moves = await ownPortMoves(repo), moved = Object.entries(moves);
  const main = await deployAt(repo, "refs/heads/main", true), raw = main && "raw" in main ? main.raw : undefined;
  const all = main && !("raw" in main) ? main : deployOf(raw), each = previewOf(raw), bad = [all, each].find((x) => x?.ok === false);
  const own = await freePorts(ports, namesPort(withOwnPorts(raw, moves))), d = all?.ok ? all.deploy : null;
  const port = (url: string | undefined, else_: number) => (url && isLoopback(url) && new URL(url).port) || String(else_);
  const now = bad ? `Main has deploy settings, but they are not valid: ${bad.ok === false ? bad.problem : ""}. Repair that and keep the rest.`
    : d ? "Main has deploy settings, and they are valid. Change only what the request asks for, and keep their addresses."
      + (moved.length ? ` On this computer the project runs on ports of its own: the Orchestrator reads ${moved.map(([from, to]) => `${from} as ${to}`).join(" and ")}, so leave the ports in the file as they are.` : "")
    : each && await isPhoneApp(repo, "refs/heads/main") ? "Main has `preview`, and that is all an app for phones has. Keep it, and add no `staging` or `production`."
    : each ? "Main has `preview` only: each request gets a server to try, and nothing goes live yet. Keep it and add the others."
    : "Main has no deploy settings yet.";
  return readFileSync(GUIDE, "utf8").replace(/\r\n/g, "\n").replaceAll("{{now}}", () => now)
    .replaceAll("{{staging}}", port(d?.staging.health, own.staging)).replaceAll("{{production}}", port(d?.production.health, own.production));
}

/**
 * Who reads it: whoever plans or builds on the full path (a change of these settings never stays on the light one), and
 * whoever judges a change that touches them.
 */
function wanted(role: PromptRole, i: AgentInput): boolean {
  if (role === "qa" || role === "security") return i.diff?.split("\n").some((l) => l.startsWith("diff --git ") && l.endsWith(PROJECT_FILE)) === true;
  return role !== "designer" && i.run.triage?.path !== "light";
}
/** Puts the guide in the run folder when this role may need it, and names it. */
export async function placeDeployGuide(role: PromptRole, i: AgentInput): Promise<string | null> {
  if (!i.ports || !existsSync(i.dir) || !wanted(role, i)) return null;
  const text = await deployGuide(i.dir, i.ports);
  mkdirSync(path.join(i.dir, i.runDir), { recursive: true });
  writeFileSync(path.join(i.dir, i.runDir, DEPLOY_GUIDE), text);
  return `${i.runDir}${DEPLOY_GUIDE}`;
}
export const removeDeployGuide = (i: AgentInput) => rmSync(path.join(i.dir, i.runDir, DEPLOY_GUIDE), { force: true });
