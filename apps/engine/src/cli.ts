/**
 * The engine from the command line: people's decisions and running steps, with stub agents (E1; no model, no cost).
 *
 *   bun apps/engine/src/cli.ts <command> [args] --project <dir> [--home <dir>] [--as Name:Role] [--reason text]
 *
 * Every person's command says who acts (`--as Rina:Owner`); the engine enforces who may decide (PRD 0.78: the requester,
 * a Product Owner or an Admin; no separation of duties).
 * Exit 0 = done, 1 = refused (the reason is printed), 2 = wrong usage.
 */
import { computeMetrics, HUMAN_WAIT_LABEL, type Metrics } from "@starterkit/shared/aidlc/metrics";
import { actorName } from "@starterkit/shared/aidlc/names";
import { statusLine } from "@starterkit/shared/aidlc/status";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import path from "node:path";
import { ROLES, isEnded, limits, usedOf, status, steps, waitingOn, type ConditionalAgent, type Policy, type Role, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "./engine";
import { createAppFixture, createFixture } from "./fixture";
import { Fleet } from "./fleet";
import { LiveRunStore } from "./store";
import { projectPolicy } from "./project";
import { gitRun, names } from "./git";
import { ENGINE_ROLES, type Agents } from "./agents";
import { CAP_RANGE_CENTS } from "@starterkit/shared/aidlc/caps";
import { stubAgents } from "./stub";

/** The three roles with the job name people see on screen: G2 waits on "the Tech Lead", who acts as Approver. */
const ROLE_HELP = ROLES.map((r) => `${r} (${actorName(r)})`).join(", ");
const USAGE = `Usage: bun apps/engine/src/cli.ts <command> --project <dir> [--home <dir>] [--as Name:Role] [--reason text]
Commands:
  sample [--kind app]                      create the sample project (or the tasks app) in --project
  pipeline [<id>] --as <Name> [--title <t> --text <x>]
                                           the whole run on screen: opens it (or takes run <id>), runs every agent in
                                           order and asks Setuju / Ubah / Tolak in this terminal at G1 and G2
  submit --title <t> --text <x> [--area <id>]
                                           open a run (an Owner); --area names one part of the app from the project's
                                           settings, and the Software Engineer then writes only there and in shared code
  advance <id>                             run agent and system steps until a person is needed
  show <id>                                status, steps and limits
  g1 <id> approve|change|reject            decide G1 (the requester, a Product Owner or an Admin)
  g2 <id> approve|rework|reject            decide G2 (the requester, a Product Owner or an Admin)
  g3 <id> release|hold|cancel              decide G3 (the requester, a Product Owner or an Admin): release the version on the test server,
                                           keep the test server, or cancel the release (the change stays in main)
  release-again <id>                       release the version in main that is not live: the test server, then G3 (as for G3)
  rollback <id> --reason <why>             put the version before back in production (the requester, a Product Owner or an Admin; latest live run)
  answer <id> <answer>                     answer a blocking question with an option or in your own words; --reason adds a note for the agent
  parked <id> resume|replan|close          act on a parked run
  kill                                     stop every active run (an Admin)
  fleet advance|summary|kill               every project of a fleet: --fleet <home> --projects a=dir,b=dir [--cap n]
  fleet submit|show|g1|g2|g3|rollback|answer|parked <project> ...   one run of one fleet project
--as takes Name:Role, Role one of ${ROLE_HELP}; the job name works too (Dimas:"Tech Lead").
--roles all|${ENGINE_ROLES.join(",")} lets new runs call the conditional agents (PRD 4.5; six agents since 1.06); none by default.
--live prints every step of the run on screen as it happens.
--push <remote> pushes main to that git remote right after a G2 merge (real-cli.ts: origin).
No cost, time or turn limit unless you set one; what each step cost stays in the log. --max-run-usd <n> (up to $${CAP_RANGE_CENTS.run.max / 100}) warns when the run costs more; it never stops the run.
--max-turns <n>, --max-minutes <n>, --max-step-usd <n> put the standard limits on every agent call (real-cli.ts), with the given one raised.`;

class Usage extends Error {}
function parse(argv: string[]) {
  const pos: string[] = [], opt: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--live") opt.live = "";
    else if (a.startsWith("--")) opt[a.slice(2)] = argv[++i] ?? "";
    else pos.push(a);
  }
  return { pos, opt };
}
const squash = (x: string) => x.toLowerCase().replace(/[\s_-]+/g, "");
/** Job names people may still type from before decision 31 revised, when the G2 seat and the Admin had their own. */
const OLD_NAMES: Record<string, Role> = { techlead: "Approver", projectadmin: "Admin" };
/**
 * A role by its id or its job name, any case or spacing: "Approver", "Tech Lead" and "techlead" are one role. The id wins:
 * the G2 seat now shows as "Admin" too (decision 31 revised), so "Admin" stays the Admin role.
 */
export function roleOf(x: string): Role | null {
  const k = squash(x);
  return ROLES.find((r) => squash(r) === k) ?? ROLES.find((r) => squash(actorName(r)) === k) ?? OLD_NAMES[k] ?? null;
}
export function viewer(as: string | undefined): Viewer {
  const m = as?.match(/^([^:]+):(.+)$/);
  const role = m ? roleOf(m[2]!) : null;
  if (!m || !role) throw new Usage(`--as needs Name:Role, Role one of ${ROLE_HELP}.`);
  return { person: m[1]!.trim(), role };
}
/** The command that moves a run waiting on a person, with the role that may type it. */
export function nextCommand(r: RunState): string | null {
  const as = (role: Role) => `--as <Name>:${role} (the ${actorName(role)})`;
  if (r.stage === "g1") return `g1 ${r.id} approve|change|reject ${as("Owner")}`;
  if (r.stage === "verified") return `g2 ${r.id} approve|rework|reject ${as("Approver")}`;
  if (r.stage === "g3") return `g3 ${r.id} release|hold|cancel ${as("Owner")}`;
  if (r.stage === "needsInput") return `answer ${r.id} <answer> ${as("Owner")}`;
  const who = r.stage === "parked" ? waitingOn(r) : null;
  return who ? `parked ${r.id} resume|replan|close ${as(who)}` : null;
}
/** `--roles`: "all", or a comma list of conditional roles; nothing when not given. */
export function rolesOpt(x: string | undefined): ConditionalAgent[] {
  if (!x) return [];
  if (x === "all") return [...ENGINE_ROLES];
  const list = x.split(",").map((r) => r.trim()).filter(Boolean);
  const bad = list.filter((r) => !(ENGINE_ROLES as readonly string[]).includes(r));
  if (bad.length) throw new Usage(`--roles takes all, or some of: ${ENGINE_ROLES.join(", ")}. Not a role: ${bad.join(", ")}.`);
  return list as ConditionalAgent[];
}
const id = (x: string | undefined) => { if (!x || !/^\d+$/.test(x)) throw new Usage("Give the run number."); return Number(x); };
function oneOf<T extends string>(x: string | undefined, all: readonly T[]): T {
  if (!x || !(all as readonly string[]).includes(x)) throw new Usage(`Choose one of: ${all.join(", ")}.`);
  return x as T;
}

/**
 * What follows the run number: an answer may be several words, quoted or not; any other choice is one word, so more of them
 * are refused, never dropped without a word.
 */
export function choiceOf(cmd: string | undefined, rest: readonly string[]): string | undefined {
  if (cmd === "answer") return rest.join(" ") || undefined;
  if (rest.length > 1) throw new Usage(`Not understood: ${rest.slice(1).join(" ")}. Give a reason with --reason "...".`);
  return rest[0];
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
    `Limits this run: CI ${usedOf(l.ci)}, rework ${usedOf(l.rework)}, replan ${usedOf(l.replan)}`,
    ...steps(r).map((s) => `  ${s.label.padEnd(18)}${s.state}${s.count ? `  ${s.count}` : ""}`),
    ...(r.question && !r.question.answer ? [`Question: ${r.question.text} Options: ${r.question.options.join(" | ")}`] : []),
    ...(nextCommand(r) ? [`Decide with: ${nextCommand(r)}`] : []),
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

/** `--live`: every event printed as the engine saves it. */
const live = (project: string, opt: Record<string, string>, on: boolean) => (on ? { store: new LiveRunStore(path.join(path.resolve(opt.home ?? `${project}.aidlc-home`), "runs")) } : {});

export type MakeAgents = (project: string, opt: Record<string, string>) => Promise<Agents>;

const pushOpt = (opt: Record<string, string>, d: CliDefaults) => { const to = opt.push ?? d.pushTo; return to ? { pushTo: to } : {}; };
/** A question to the person at the terminal; the answer as typed. */
export type Ask = (question: string) => Promise<string>;
const stdinAsk: Ask = async (q) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return await rl.question(q); } finally { rl.close(); }
};

/** What a CLI sets for every command: `pushTo`, the remote main goes to after a G2 merge (`--push <remote>` overrides). */
export interface CliDefaults { pushTo?: string }

/**
 * The run's cost cap in the terminal: none, like the web worker (PRD 1.27), unless the person sets one with
 * `--max-run-usd`. A warning only (PRD 0.64): past it the log says "Over the cost cap" once and the run goes on.
 */
export function runCapOf(opt: Record<string, string>): number | undefined {
  const v = opt["max-run-usd"];
  if (v === undefined) return undefined;
  const n = Number(v), { min, max } = CAP_RANGE_CENTS.run;
  if (!v.trim() || !Number.isFinite(n) || Math.round(n * 100) < min || Math.round(n * 100) > max) {
    throw new Usage(`--max-run-usd takes a dollar amount from $${(min / 100).toFixed(2)} to $${(max / 100).toFixed(2)}; leave it out for no cap.`);
  }
  return Math.round(n * 100) / 100;
}
/** Commands on an existing run that may call an agent, so the cap they run under must be the one in the run's log. */
const CALLS_AGENTS = new Set(["advance", "g1", "g2", "answer", "parked", "pipeline"]);
const CAP_CHANGED = /^Run cap changed to \$(\d+\.\d{2})$/;
/**
 * A run continued under another cap than its log shows (design ruling, 17 Dec 2026): one Orchestrator event "Run cap
 * changed to $X" first, so the log never shows a cap that is not the one applied. The last such event wins over the
 * policy version's start value; a run from before PRD 0.49 (no value) gets the event too.
 */
async function recordCap(engine: Engine, id: number, runUsd: number): Promise<void> {
  const run = await engine.peek(id);
  const changed = (await engine.since(id, { seq: 0 })).events.map((e) => e.title.match(CAP_CHANGED)).filter((m) => m).at(-1);
  const logged = changed ? changed[1] : run.policyVersion.match(/\+run-cap-(\d+\.\d{2})/)?.[1];
  if (logged !== runUsd.toFixed(2)) await engine.note(id, "step", `Run cap changed to $${runUsd.toFixed(2)}`, `This run's spend cap is now $${runUsd.toFixed(2)} (--max-run-usd)${logged ? `, was $${logged}` : ""}.`);
}
/** The cap a run starts with goes in its log: the policy version, which every event line and the evidence bundle carry. */
const withRunCap = (p: Policy, runUsd: number): Policy => ({ ...p, version: `${p.version}+run-cap-${runUsd.toFixed(2)}` });

export async function runCli(argv: string[], makeAgents: MakeAgents, ask: Ask = stdinAsk, defaults: CliDefaults = {}): Promise<number> {
  const { pos, opt } = parse(argv);
  const [cmd, a1, ...rest] = pos;
  if (cmd === "fleet") return runFleet(pos.slice(1), opt, makeAgents);
  const a2 = choiceOf(cmd, rest);
  if (!opt.project) throw new Usage("--project is required.");
  const project = path.resolve(opt.project);
  const cap = runCapOf(opt);
  if (cmd === "sample") {
    if (existsSync(project)) throw new Error(`${project} already exists.`);
    await (opt.kind === "app" ? createAppFixture(project) : createFixture(project));
    console.log(`${opt.kind === "app" ? "Tasks app" : "Sample project"} created in ${project}`);
    return 0;
  }
  // `pipeline` always shows the run as it works, the agents' own steps included (makeAgents reads `live`).
  if (cmd === "pipeline") opt.live ??= "";
  const engine = new Engine({ dir: project, home: path.resolve(opt.home ?? `${project}.aidlc-home`), agents: await makeAgents(project, opt), ...(cap === undefined ? {} : { runCapUsd: async () => cap }), roles: rolesOpt(opt.roles), policy: cap === undefined ? await projectPolicy(project) : withRunCap(await projectPolicy(project), cap), ...pushOpt(opt, defaults), ...live(project, opt, "live" in opt) });
  if (cap !== undefined && a1 && /^\d+$/.test(a1) && CALLS_AGENTS.has(cmd ?? "")) await recordCap(engine, Number(a1), cap);
  if (cmd === "pipeline") return pipeline(engine, project, a1, opt, ask);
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
      return engine.submit(viewer(opt.as), opt.title, opt.text, opt.area ? { area: opt.area } : {});
    case "advance": return engine.advance(id(a1));
    case "show": return engine.load(id(a1));
    case "g1": return engine.decideG1(id(a1), viewer(opt.as), oneOf(a2, ["approve", "change", "reject"] as const), reason);
    case "g2": return engine.decideG2(id(a1), viewer(opt.as), oneOf(a2, ["approve", "rework", "reject"] as const), reason);
    case "g3": return engine.decideG3(id(a1), viewer(opt.as), oneOf(a2, ["release", "hold", "cancel"] as const), reason);
    case "release-again": return engine.decideReleaseAgain(id(a1), viewer(opt.as), reason);
    case "rollback": return engine.decideRollback(id(a1), viewer(opt.as), reason);
    case "answer": if (!a2) throw new Usage("answer needs the answer: one of the options, or your own words."); return engine.answer(id(a1), viewer(opt.as), a2, reason);
    case "parked": return engine.decideParked(id(a1), viewer(opt.as), oneOf(a2, ["resume", "replan", "close"] as const), reason);
    default: throw new Usage(`Unknown command: ${cmd ?? "(none)"}.`);
  }
}

/** The answer typed at an agent's question: an option by its number, or the person's own words. Null: ask again, since a number no option has is more likely a slip than an answer. */
export function pickAnswer(typed: string, options: readonly string[]): string | null {
  const a = typed.trim();
  return /^\d+$/.test(a) ? options[Number(a) - 1] ?? null : a || null;
}

type Pick = "setuju" | "ubah" | "tolak";
/** "setuju", "iya", "s"... as one of the three choices; null for anything else. */
export function pickOf(x: string): Pick | null {
  const a = x.trim().toLowerCase();
  if (/^(s|y|ya|iya|yes|ok|oke|setuju)\b/.test(a)) return "setuju";
  if (/^(u|ubah|change)\b/.test(a)) return "ubah";
  if (/^(t|tolak|reject)\b/.test(a)) return "tolak";
  return null;
}
async function choose(ask: Ask, q: string): Promise<{ pick: Pick; reason: string }> {
  for (;;) {
    const pick = pickOf(await ask(`${q} Setuju / Ubah / Tolak? `));
    if (!pick) { console.log("Jawab setuju, ubah atau tolak."); continue; }
    if (pick === "setuju") return { pick, reason: "" };
    for (;;) {
      const reason = (await ask(pick === "ubah" ? "Apa yang harus diubah? " : "Alasan menolak? ")).trim();
      if (reason) return { pick, reason };
    }
  }
}
const rule = (t: string) => console.log(`\n===== ${t} ${"=".repeat(Math.max(0, 70 - t.length))}`);
/** The run's own files on its branch (requirements, spec, design...), printed whole for the person to read at G1. */
async function showPlan(project: string, id: number) {
  const b = `aidlc/run-${id}`;
  for (const f of (await names(project, "ls-tree", "-r", "--name-only", b, `.aidlc/runs/${id}/`).catch(() => [])).filter((x) => x.endsWith(".md"))) {
    rule(f);
    console.log((await gitRun(["show", `${b}:${f}`], project)).out.trimEnd());
  }
}
/** What the run changed against main, for the person to read at G2. */
async function showChange(project: string, id: number) {
  rule(`Perubahan aidlc/run-${id} dibanding main`);
  console.log((await gitRun(["diff", "--stat", `refs/heads/main...aidlc/run-${id}`], project)).out.trimEnd());
}

/**
 * `pipeline`: one person drives a whole run from this terminal. Agents run in order with every step printed (`--live`);
 * at G1 and G2 the engine stops and asks; only after the answer do the next agents start. Questions and parked runs are
 * asked here too, and G3 when the project has a deploy set up. Ends when the run has ended, is live, or is held at G3.
 */
async function pipeline(engine: Engine, project: string, a1: string | undefined, opt: Record<string, string>, ask: Ask): Promise<number> {
  const person = opt.as?.split(":")[0]?.trim();
  if (!person) throw new Usage("pipeline needs --as <Name>, the person who requests and decides.");
  const as = (role: Role): Viewer => ({ person, role });
  let r: RunState;
  if (a1) r = await engine.load(id(a1));
  else {
    if (!opt.title || !opt.text) throw new Usage("pipeline needs --title and --text, or the number of a run to continue.");
    r = await engine.submit(as("Owner"), opt.title, opt.text);
  }
  for (;;) {
    rule(`Run ${r.id}: agent bekerja`);
    const before = r.log.length;
    r = await engine.advance(r.id);
    rule(`Run ${r.id}: status`);
    console.log(describeRun(r));
    try {
      if (r.stage === "g1") {
        await showPlan(project, r.id);
        rule("G1: persetujuan rencana");
        const c = await choose(ask, "G1, rencana ini:");
        r = await engine.decideG1(r.id, as("Owner"), ({ setuju: "approve", ubah: "change", tolak: "reject" } as const)[c.pick], c.reason);
      } else if (r.stage === "verified") {
        await showChange(project, r.id);
        rule("G2: persetujuan hasil kerja");
        const c = await choose(ask, "G2, gabungkan hasil ini ke main:");
        r = await engine.decideG2(r.id, as("Approver"), ({ setuju: "approve", ubah: "rework", tolak: "reject" } as const)[c.pick], c.reason);
      } else if (r.stage === "g3") {
        rule("G3: rilis ke produksi");
        const url = r.log.findLast((e) => e.health?.target === "staging" && e.health.ok)?.health?.url;
        if (url) console.log(`Server uji: ${new URL(url).origin} (cek dulu di browser).`);
        const d = pickG3(await ask("G3, rilis versi di server uji ke produksi? Rilis / Tahan / Batal: "));
        if (!d) { console.log("Jawab rilis, tahan atau batal."); continue; }
        const reason = (await ask("Alasan? ")).trim() || (d === "release" ? "Dicek di server uji" : "Diputuskan dari terminal");
        r = await engine.decideG3(r.id, as("Owner"), d, reason);
        if (d === "hold") {
          console.log(`Run ${r.id} menunggu di G3; server uji tetap jalan. Lanjutkan dengan: ${nextCommand(r)}`);
          return 0;
        }
      } else if (r.stage === "needsInput" && r.question) {
        const opts = r.question.options;
        console.log(`Pertanyaan agent: ${r.question.text}`);
        opts.forEach((o, i) => console.log(`  ${i + 1}. ${o}`));
        let words: string | null;
        while (!(words = pickAnswer(await ask(`Pilih nomor 1-${opts.length}, atau tulis jawabanmu sendiri: `), opts))) console.log(`Nomornya 1 sampai ${opts.length}. Kalau jawabannya memang angka, tulis lengkap, misalnya "20 baris".`);
        r = await engine.answer(r.id, as("Owner"), words);
      } else if (r.stage === "parked") {
        const m = pickParked(await ask("Run berhenti. Lanjut / Rencana ulang / Tutup? "));
        if (!m) { console.log("Jawab lanjut, rencana ulang atau tutup."); continue; }
        const reason = m === "close" ? (await ask("Alasan menutup? ")).trim() || "Ditutup dari terminal" : "";
        r = await engine.decideParked(r.id, as(waitingOn(r) ?? "Owner"), m, reason);
      } else if (r.log.length === before) {
        console.log("Run tidak bergerak dan tidak menunggu keputusan. Berhenti di sini.");
        return 1;
      }
    } catch (e) {
      if (e instanceof Usage) throw e;
      console.log(`Ditolak engine: ${(e as Error).message}`);
      return 1;
    }
    if (isEnded(r) || r.stage === "live") {
      rule(`Run ${r.id}: selesai`);
      console.log(describeRun(r));
      return 0;
    }
  }
}
function pickG3(x: string): "release" | "hold" | "cancel" | null {
  const a = x.trim().toLowerCase();
  if (/^(r|rilis|release)\b/.test(a)) return "release";
  if (/^(t|tahan|hold)\b/.test(a)) return "hold";
  if (/^(b|batal|cancel)\b/.test(a)) return "cancel";
  return null;
}
function pickParked(x: string): "resume" | "replan" | "close" | null {
  const a = x.trim().toLowerCase();
  if (/^(l|lanjut|resume)\b/.test(a)) return "resume";
  if (/^(r|rencana|replan)\b/.test(a)) return "replan";
  if (/^(t|tutup|close)\b/.test(a)) return "close";
  return null;
}

/**
 * `fleet <command>`: several projects in one fleet (parallel runs across projects, level 1). `--projects a=dir,b=dir`,
 * `--fleet <home>`, `--cap n`. `advance` works every open run of every project at once and prints the wall time.
 * Per-run commands name the project first: `fleet g2 a 1 approve --as Dimas:Approver`.
 */
async function runFleet(pos: string[], opt: Record<string, string>, makeAgents: MakeAgents): Promise<number> {
  const [cmd, name, a1, ...rest] = pos;
  const a2 = choiceOf(cmd, rest);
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
    case "submit": case "show": case "g1": case "g2": case "g3": case "rollback": case "answer": case "parked": {
      if (!name) throw new Usage("Name the project first.");
      const r = cmd === "submit" ? await fleet.with(name, (e) => act(e, cmd, undefined, undefined, opt)) : await fleet.with(name, (e) => act(e, cmd, a1, a2, opt));
      console.log(describeRun(r));
      return 0;
    }
    default: throw new Usage(`Unknown fleet command: ${cmd ?? "(none)"}.`);
  }
}

/** Runs the CLI and exits: 0 done, 1 refused (reason printed), 2 wrong usage. Ctrl+C ends the project's checks at work too (`proc.ts`). */
export function main(argv: string[], makeAgents: MakeAgents, defaults: CliDefaults = {}): void {
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(sig, () => process.exit(1));
  runCli(argv, makeAgents, stdinAsk, defaults).then(
    (code) => process.exit(code),
    (e: unknown) => {
      if (e instanceof Usage) { console.log(`${e.message}\n\n${USAGE}`); process.exit(2); }
      console.log(`Refused: ${(e as Error).message}`);
      process.exit(1);
    },
  );
}

if (import.meta.main) main(process.argv.slice(2), async () => stubAgents());
