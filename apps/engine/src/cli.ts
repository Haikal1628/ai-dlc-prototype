/**
 * The engine from the command line: people's decisions and running steps, with stub agents (E1; no model, no cost).
 *
 *   bun apps/engine/src/cli.ts <command> [args] --project <dir> [--home <dir>] [--as Name:Role] [--reason text]
 *
 * Every person's command says who acts (`--as Rina:Owner`); the engine enforces roles and separation of duties.
 * Exit 0 = done, 1 = refused (the reason is printed), 2 = wrong usage.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { ROLES, limits, status, steps, waitingOn, type Role, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "./engine";
import { createFixture } from "./fixture";
import type { Agents } from "./agents";
import { stubAgents } from "./stub";

const USAGE = `Usage: bun apps/engine/src/cli.ts <command> --project <dir> [--home <dir>] [--as Name:Role] [--reason text]
Commands:
  sample                                   create the sample project in --project
  submit --title <t> --text <x>            open a run (an Owner)
  advance <id>                             run agent and system steps until a person is needed
  show <id>                                status, steps and limits
  g1 <id> approve|change|reject            decide G1 (an Owner)
  g2 <id> approve|rework|reject            decide G2 (an Approver who did not request the run)
  answer <id> <option>                     answer a blocking question (an Owner)
  parked <id> resume|replan|close          act on a parked run
  kill                                     stop every active run (an Admin)
--as takes Name:Role, Role one of ${ROLES.join(", ")}.`;

class Usage extends Error {}
function parse(argv: string[]) {
  const pos: string[] = [], opt: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) opt[a.slice(2)] = argv[++i] ?? "";
    else pos.push(a);
  }
  return { pos, opt };
}
function viewer(as: string | undefined): Viewer {
  const m = as?.match(/^([^:]+):(\w+)$/);
  if (!m || !(ROLES as readonly string[]).includes(m[2]!)) throw new Usage(`--as needs Name:Role, Role one of ${ROLES.join(", ")}.`);
  return { person: m[1]!, role: m[2] as Role };
}
const id = (x: string | undefined) => { if (!x || !/^\d+$/.test(x)) throw new Usage("Give the run number."); return Number(x); };
function oneOf<T extends string>(x: string | undefined, all: readonly T[]): T {
  if (!x || !(all as readonly string[]).includes(x)) throw new Usage(`Choose one of: ${all.join(", ")}.`);
  return x as T;
}

function describe(r: RunState): string {
  const l = limits(r), who = waitingOn(r);
  return [
    `Run ${r.id}: ${r.title}`,
    `Status: ${status(r).label}${who ? ` (turn: ${who})` : ""}${r.parkCause ? `. Parked by: ${r.parkCause}${r.blockedBy ? ` (${r.blockedBy})` : ""}` : ""}`,
    `Path: ${r.triage ? `${r.triage.path}. ${r.triage.rule}` : "not triaged yet"}`,
    `Limits this run: CI ${l.ci.used}/${l.ci.max}, rework ${l.rework.used}/${l.rework.max}, replan ${l.replan.used}/${l.replan.max}`,
    ...steps(r).map((s) => `  ${s.label.padEnd(12)}${s.state}${s.count ? `  ${s.count}` : ""}`),
    ...(r.question && !r.question.answer ? [`Question: ${r.question.text} Options: ${r.question.options.join(" | ")}`] : []),
  ].join("\n");
}

export type MakeAgents = (project: string, opt: Record<string, string>) => Promise<Agents>;

export async function runCli(argv: string[], makeAgents: MakeAgents): Promise<number> {
  const { pos, opt } = parse(argv);
  const [cmd, a1, a2] = pos;
  if (!opt.project) throw new Usage("--project is required.");
  const project = path.resolve(opt.project);
  if (cmd === "sample") {
    if (existsSync(project)) throw new Error(`${project} already exists.`);
    await createFixture(project);
    console.log(`Sample project created in ${project}`);
    return 0;
  }
  const engine = new Engine({ dir: project, home: path.resolve(opt.home ?? `${project}.aidlc-home`), agents: await makeAgents(project, opt) });
  const reason = opt.reason ?? "";
  let r: RunState;
  switch (cmd) {
    case "submit":
      if (!opt.title || !opt.text) throw new Usage("submit needs --title and --text.");
      r = await engine.submit(viewer(opt.as), opt.title, opt.text);
      break;
    case "advance": r = await engine.advance(id(a1)); break;
    case "show": r = await engine.load(id(a1)); break;
    case "g1": r = await engine.decideG1(id(a1), viewer(opt.as), oneOf(a2, ["approve", "change", "reject"] as const), reason); break;
    case "g2": r = await engine.decideG2(id(a1), viewer(opt.as), oneOf(a2, ["approve", "rework", "reject"] as const), reason); break;
    case "answer": if (!a2) throw new Usage("answer needs the option text."); r = await engine.answer(id(a1), viewer(opt.as), a2); break;
    case "parked": r = await engine.decideParked(id(a1), viewer(opt.as), oneOf(a2, ["resume", "replan", "close"] as const), reason); break;
    case "kill": await engine.killAll(viewer(opt.as), reason); console.log("Kill switch on. Every active run is stopped."); return 0;
    default: throw new Usage(`Unknown command: ${cmd ?? "(none)"}.`);
  }
  console.log(describe(r));
  return 0;
}

/** Runs the CLI and exits: 0 done, 1 refused (reason printed), 2 wrong usage. */
export function main(argv: string[], makeAgents: MakeAgents): void {
  runCli(argv, makeAgents).then(
    (code) => process.exit(code),
    (e: unknown) => {
      if (e instanceof Usage) { console.log(`${e.message}\n\n${USAGE}`); process.exit(2); }
      console.log(`Refused: ${(e as Error).message}`);
      process.exit(1);
    },
  );
}

if (import.meta.main) main(process.argv.slice(2), async () => stubAgents());
