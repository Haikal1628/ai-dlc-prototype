/**
 * The engine from the command line: people's decisions and running steps, with stub agents (E1; no model, no cost).
 *
 *   bun apps/engine/src/cli.ts <command> [args] --project <dir> [--home <dir>] [--as Name:Role] [--reason text]
 *
 * Every person's command says who acts (`--as Rina:Owner`); the engine enforces roles and separation of duties.
 * Exit 0 = done, 1 = refused (the reason is printed), 2 = wrong usage.
 */
import { computeMetrics, HUMAN_WAIT_LABEL, type Metrics } from "@starterkit/shared/aidlc/metrics";
import { actorName } from "@starterkit/shared/aidlc/names";
import { statusLine } from "@starterkit/shared/aidlc/status";
import { existsSync } from "node:fs";
import path from "node:path";
import { CONDITIONAL_AGENTS, ROLES, limits, status, steps, waitingOn, type ConditionalAgent, type Role, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "./engine";
import { createAppFixture, createFixture } from "./fixture";
import { Fleet } from "./fleet";
import type { Agents } from "./agents";
import { stubAgents } from "./stub";

const USAGE = `Usage: bun apps/engine/src/cli.ts <command> --project <dir> [--home <dir>] [--as Name:Role] [--reason text]
Commands:
  sample [--kind app]                      create the sample project (or the tasks app) in --project
  submit --title <t> --text <x>            open a run (an Owner)
  advance <id>                             run agent and system steps until a person is needed
  show <id>                                status, steps and limits
  g1 <id> approve|change|reject            decide G1 (an Owner)
  g2 <id> approve|rework|reject            decide G2 (an Approver who did not request the run)
  answer <id> <option>                     answer a blocking question (an Owner)
  parked <id> resume|replan|close          act on a parked run
  kill                                     stop every active run (an Admin)
  fleet advance|summary|kill               every project of a fleet: --fleet <home> --projects a=dir,b=dir [--cap n]
  fleet submit|show|g1|g2|answer|parked <project> ...   one run of one fleet project
--as takes Name:Role, Role one of ${ROLES.join(", ")}.
--roles all|${CONDITIONAL_AGENTS.join(",")} lets new runs call the conditional agents (PRD 4.5); none by default.`;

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
/** `--roles`: "all", or a comma list of conditional roles; nothing when not given. */
export function rolesOpt(x: string | undefined): ConditionalAgent[] {
  if (!x) return [];
  if (x === "all") return [...CONDITIONAL_AGENTS];
  const list = x.split(",").map((r) => r.trim()).filter(Boolean);
  const bad = list.filter((r) => !(CONDITIONAL_AGENTS as readonly string[]).includes(r));
  if (bad.length) throw new Usage(`--roles takes all, or some of: ${CONDITIONAL_AGENTS.join(", ")}. Not a role: ${bad.join(", ")}.`);
  return list as ConditionalAgent[];
}
const id = (x: string | undefined) => { if (!x || !/^\d+$/.test(x)) throw new Usage("Give the run number."); return Number(x); };
function oneOf<T extends string>(x: string | undefined, all: readonly T[]): T {
  if (!x || !(all as readonly string[]).includes(x)) throw new Usage(`Choose one of: ${all.join(", ")}.`);
  return x as T;
}

function cardLines(r: RunState): string[] {
  const c = [...r.log].reverse().find((e) => e.card)?.card;
  return c ? [`  What failed: ${c.what}`, `  Cause: ${c.cause}`, `  Caused by: ${c.causedBy}`, `  Impact: ${c.impact}`, `  Attempts: ${c.attempts}`, `  Next: ${c.next}`] : [];
}
/** What `show` and every command print: the status line, the failure card on a park, path, limits and steps. */
export function describeRun(r: RunState): string {
  const l = limits(r), who = waitingOn(r);
  return [
    `Run ${r.id}: ${r.title}`,
    `Now: ${statusLine(r)}`,
    ...(r.stage === "parked" ? cardLines(r) : []),
    `Status: ${status(r).label}${who ? ` (turn: ${actorName(who)})` : ""}${r.parkCause ? `. Parked by: ${r.parkCause}${r.blockedBy ? ` (${r.blockedBy})` : ""}` : ""}`,
    `Path: ${r.triage ? `${r.triage.path}. ${r.triage.rule}` : "not triaged yet"}`,
    `Limits this run: CI ${l.ci.used}/${l.ci.max}, rework ${l.rework.used}/${l.rework.max}, replan ${l.replan.used}/${l.replan.max}`,
    ...steps(r).map((s) => `  ${s.label.padEnd(18)}${s.state}${s.count ? `  ${s.count}` : ""}`),
    ...(r.question && !r.question.answer ? [`Question: ${r.question.text} Options: ${r.question.options.join(" | ")}`] : []),
  ].join("\n");
}

const pct = (x: number | null) => (x == null ? "no data" : `${Math.round(x * 100)}%`);
const money = (x: number | null, lower: boolean) => (x == null ? "no delivery" : `${lower ? "at least " : ""}$${x.toFixed(2)}`);
/** The five metrics of PRD 11.1 as text, under their label. */
export function metricsText(m: Metrics): string {
  const q = m.qa;
  return [
    m.label,
    `Runs ${m.runs} (settled ${m.settled}, open ${m.open}), delivered ${m.delivered}.`,
    `VDR: ${pct(m.vdr)}`,
    `CVD: ${money(m.cvd, m.costLowerBound)} (total ${money(m.cost, m.costLowerBound)}, failed attempts included)`,
    `pass^3: ${m.pass3.tasks ? `${m.pass3.passed} of ${m.pass3.tasks} tasks (${pct(m.pass3.rate)})` : "no task run three times"}`,
    `False PASS QA: ${q.falsePassRate == null ? "not measured (no blind human review of a PASS yet; a defect the criteria did not cover counts as an AC gap, not here)" : `${pct(q.falsePassRate)}. Matrix: PASS+defect ${q.passDefect}, PASS+clean ${q.passClean}, not PASS+defect ${q.notPassDefect}, not PASS+clean ${q.notPassClean}`}`,
    `AC gap rate: ${m.acGap.rate == null ? "not measured (no human review yet)" : `${pct(m.acGap.rate)} (${m.acGap.gaps} of ${m.acGap.reviews} reviews found a defect the acceptance criteria did not cover)`}`,
    `${HUMAN_WAIT_LABEL}: ${m.humanWaitMinutesPerDelivery == null ? "no delivery" : `${m.humanWaitMinutesPerDelivery.toFixed(1)} min over ${m.humanDecisions} decisions`}`,
  ].join("\n");
}

export type MakeAgents = (project: string, opt: Record<string, string>) => Promise<Agents>;

export async function runCli(argv: string[], makeAgents: MakeAgents): Promise<number> {
  const { pos, opt } = parse(argv);
  const [cmd, a1, a2] = pos;
  if (cmd === "fleet") return runFleet(pos.slice(1), opt, makeAgents);
  if (!opt.project) throw new Usage("--project is required.");
  const project = path.resolve(opt.project);
  if (cmd === "sample") {
    if (existsSync(project)) throw new Error(`${project} already exists.`);
    await (opt.kind === "app" ? createAppFixture(project) : createFixture(project));
    console.log(`${opt.kind === "app" ? "Tasks app" : "Sample project"} created in ${project}`);
    return 0;
  }
  const engine = new Engine({ dir: project, home: path.resolve(opt.home ?? `${project}.aidlc-home`), agents: await makeAgents(project, opt), roles: rolesOpt(opt.roles) });
  if (cmd === "metrics") { console.log(metricsText(computeMetrics(await engine.logs(path.basename(project))).total)); return 0; }
  if (cmd === "kill") { await engine.killAll(viewer(opt.as), opt.reason ?? ""); console.log("Kill switch on. Every active run is stopped."); return 0; }
  console.log(describeRun(await act(engine, cmd, a1, a2, opt)));
  return 0;
}

/** One person's or the Orchestrator's command on one run of one project's engine. */
async function act(engine: Engine, cmd: string | undefined, a1: string | undefined, a2: string | undefined, opt: Record<string, string>): Promise<RunState> {
  const reason = opt.reason ?? "";
  switch (cmd) {
    case "submit":
      if (!opt.title || !opt.text) throw new Usage("submit needs --title and --text.");
      return engine.submit(viewer(opt.as), opt.title, opt.text);
    case "advance": return engine.advance(id(a1));
    case "show": return engine.load(id(a1));
    case "g1": return engine.decideG1(id(a1), viewer(opt.as), oneOf(a2, ["approve", "change", "reject"] as const), reason);
    case "g2": return engine.decideG2(id(a1), viewer(opt.as), oneOf(a2, ["approve", "rework", "reject"] as const), reason);
    case "answer": if (!a2) throw new Usage("answer needs the option text."); return engine.answer(id(a1), viewer(opt.as), a2);
    case "parked": return engine.decideParked(id(a1), viewer(opt.as), oneOf(a2, ["resume", "replan", "close"] as const), reason);
    default: throw new Usage(`Unknown command: ${cmd ?? "(none)"}.`);
  }
}

/**
 * `fleet <command>`: several projects in one fleet (parallel runs across projects, level 1). `--projects a=dir,b=dir`,
 * `--fleet <home>`, `--cap n`. `advance` works every open run of every project at once and prints the wall time.
 * Per-run commands name the project first: `fleet g2 a 1 approve --as Dimas:Approver`.
 */
async function runFleet(pos: string[], opt: Record<string, string>, makeAgents: MakeAgents): Promise<number> {
  const [cmd, name, a1, a2] = pos;
  if (!opt.fleet || !opt.projects) throw new Usage("fleet needs --fleet <home> and --projects name=dir,name=dir.");
  const pairs = opt.projects.split(",").map((p) => p.split("=") as [string, string | undefined]);
  if (pairs.some(([, d]) => !d)) throw new Usage("--projects takes name=dir pairs, separated by commas.");
  const agents = new Map<string, Agents>();
  for (const [, d] of pairs) agents.set(path.resolve(d!), await makeAgents(path.resolve(d!), opt));
  const cap = opt.cap ? Number(opt.cap) : undefined;
  const fleet = new Fleet({ home: path.resolve(opt.fleet), agents: (dir) => agents.get(dir)!, ...(cap ? { cap } : {}), roles: rolesOpt(opt.roles) });
  for (const [n, d] of pairs) fleet.add(n, path.resolve(d!));
  const line = (p: string, r: RunState) => `${p} run ${r.id}: ${status(r).label}${r.parkCause ? ` (parked by: ${r.parkCause})` : ""}`;
  switch (cmd) {
    case "advance": {
      const t0 = performance.now();
      const names = pairs.map(([n]) => n);
      const runs = await fleet.advanceAll();
      const owner = new Map<number, string>();
      for (const n of names) for (const id of await fleet.runsOf(n)) owner.set(id, n);
      for (const r of runs) console.log(line(owner.get(r.id) ?? "?", r));
      console.log(`Wall time: ${Math.round((performance.now() - t0) / 1000)} s`);
      return 0;
    }
    case "summary": {
      const s = await fleet.summary();
      console.log(`Projects ${s.projects}, runs ${s.runs}. Waiting on people ${s.waitingOnHumans}, parked ${s.parked}, merged ${s.merged}.`);
      console.log(`By stage: ${Object.entries(s.byStage).map(([k, v]) => `${k} ${v}`).join(", ")}`);
      return 0;
    }
    case "kill": await fleet.killAll(viewer(opt.as), opt.reason ?? ""); console.log("Kill switch on in every project."); return 0;
    case "submit": case "show": case "g1": case "g2": case "answer": case "parked": {
      if (!name) throw new Usage("Name the project first.");
      const r = cmd === "submit" ? await fleet.with(name, (e) => act(e, cmd, undefined, undefined, opt)) : await fleet.with(name, (e) => act(e, cmd, a1, a2, opt));
      console.log(describeRun(r));
      return 0;
    }
    default: throw new Usage(`Unknown fleet command: ${cmd ?? "(none)"}.`);
  }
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
