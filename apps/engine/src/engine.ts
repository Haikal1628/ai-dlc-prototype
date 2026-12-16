import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { projectProblem, viewerFor, type Act, type Project } from "@starterkit/shared/aidlc/members";
import { ARTIFACTS, eventsSince, makeEvent, readEvents, runDir, type EventInput, type EventKind, type RunEvent } from "@starterkit/shared/aidlc/events";
import {
  POLICY, answerQuestion, askQuestion, decisionProblem, withBaseline, withReviewSha, buildReady, ciResult, decideG1, decideG2, decideParked, gateFailed, gateTimeout, intakeDone,
  isAgentActor, kill, lockedTestsNamed, newRun, planReady, qaResult, triaged, type Actor, type Agent, type Policy, type RunState, type Viewer,
} from "@starterkit/shared/aidlc/run";
import type { Agents, QaOut } from "./agents";
import { runCi, type CiRun } from "./ci";
import { evidenceMarkdown } from "./evidence";
import { apply, gate, type GateRole } from "./gate";
import { git, head, ORCHESTRATOR } from "./git";
import { readProject, type ProjectConfig } from "./project";

/**
 * The Orchestrator as code (PRD §4.2, §8): it routes a run through the shared state machine, calls one agent per step,
 * runs CI and the deterministic gate, applies what passed to the run branch `aidlc/run-<id>`, and writes the run's
 * artifacts, `state.json` and `events.jsonl` there. People decide through decideG1, decideG2, answer, decideParked and
 * killAll; a refused decision throws with the reason. Nothing approves itself; an engine error parks or throws.
 *
 * One working copy per target project: every call checks out the run's branch first. State outside git (the run
 * counter, the kill switch) lives in `home`, a folder outside the target project that agents never see.
 */
export interface EngineOptions {
  dir: string;
  home: string;
  agents: Agents;
  policy?: Policy;
  now?: () => number;
  /** Gate SLA in ms; DEFAULT_GATE_SLA_MS when not given, so a run never waits forever. */
  gateSlaMs?: number;
  /** The kill switch file; `<home>/KILL` by default. A fleet shares one across its projects. */
  killFile?: string;
  /** Run numbers; this engine's own counter by default. A fleet gives every project one counter. */
  ids?: () => Promise<number>;
  /**
   * Members and their roles (PRD §4.3). With it, a person's role comes from the project, not from what the caller claims,
   * and the project must have one Owner and two Approvers. Without it (tests, demos) the caller's viewer is trusted.
   */
  project?: Project;
}
interface State {
  run: RunState;
  /** main when the run started. */
  base: string;
  /** The commit at G1 (full path) or at the start (light path): locked acceptance tests must not change after it. */
  lockedAt: string;
  attempts: Record<Agent, number>;
  findings: string[];
  lastCi: CiRun | null;
  lastQa: QaOut | null;
  /** The effort of each agent's latest call, written on its log events (TR-12). */
  effort: Partial<Record<Agent, string>>;
  events: RunEvent[];
  /** How many entries of run.log are already in `events`. */
  logged: number;
}
/** [TBD] in the PRD (§6 gate timeouts): 24 hours, the engine's own default until the owner sets one. */
export const DEFAULT_GATE_SLA_MS = 24 * 3_600_000;
const ENDED: RunState["stage"][] = ["merged", "rejected", "killed"];
const branch = (id: number) => `aidlc/run-${id}`;

export class Engine {
  private readonly o: Required<Omit<EngineOptions, "ids" | "project">> & Pick<EngineOptions, "ids" | "project">;
  constructor(o: EngineOptions) {
    this.o = { policy: POLICY, now: Date.now, gateSlaMs: DEFAULT_GATE_SLA_MS, killFile: path.join(o.home, "KILL"), ...o };
    if (o.project) this.o.policy = { ...this.o.policy, highRiskApprovals: o.project.highRiskApprovals };
    mkdirSync(o.home, { recursive: true });
  }
  private get killFile() { return this.o.killFile; }
  private get killed() { return existsSync(this.o.killFile); }
  /** The runs of this project, oldest first. */
  runs(): number[] { return [...this.index().runs]; }
  private get indexFile() { return path.join(this.o.home, "index.json"); }
  private index(): { next: number; runs: number[] } {
    return existsSync(this.indexFile) ? JSON.parse(readFileSync(this.indexFile, "utf8")) : { next: 1, runs: [] };
  }
  private file(id: number, name: string) { return path.join(this.o.dir, runDir(id), name); }

  // ------------------------------------------------------------ state on the run branch

  private async checkout(ref: string) {
    await git(this.o.dir, "reset", "-q", "--hard");
    await git(this.o.dir, "clean", "-q", "-fd");
    await git(this.o.dir, "checkout", "-q", ref);
  }
  async load(id: number): Promise<RunState> { return (await this.state(id)).run; }
  /** Reads a run without checking out its branch: safe while another call works in this project. */
  async peek(id: number): Promise<RunState> {
    if (!this.index().runs.includes(id)) throw new Error(`Run ${id} does not exist.`);
    return (JSON.parse((await git(this.o.dir, "show", `${branch(id)}:${runDir(id)}state.json`)).out) as State).run;
  }
  /**
   * What changed on a run after a time (`at`, ms) or a sequence number (`seq`), read from the run branch without checking
   * it out. Lines of an older schema are upgraded; a line that does not parse is left out, never guessed, and counted.
   */
  async since(id: number, after: { at?: number; seq?: number }): Promise<{ events: RunEvent[]; refused: number }> {
    if (!this.index().runs.includes(id)) throw new Error(`Run ${id} does not exist.`);
    const raw = (await git(this.o.dir, "show", `${branch(id)}:${runDir(id)}${ARTIFACTS.events}`)).out;
    const { events, refused } = readEvents(raw);
    return { events: eventsSince(events, after), refused };
  }
  /** An Orchestrator event that changes nothing in the run (it waited in the queue, for instance). */
  async note(id: number, kind: EventKind, title: string, text: string): Promise<void> {
    const s = await this.state(id);
    this.sync(s);
    this.push(s, "Orchestrator", kind, title, text);
    await this.commit(s, title);
  }
  private async state(id: number): Promise<State> {
    if (!this.index().runs.includes(id)) throw new Error(`Run ${id} does not exist.`);
    await this.checkout(branch(id));
    return JSON.parse(readFileSync(this.file(id, "state.json"), "utf8")) as State;
  }
  /** Adds the run's new log entries to the event list, in order, before any event recorded after them. */
  private sync(s: State) {
    for (; s.logged < s.run.log.length; s.logged++) {
      const e = s.run.log[s.logged]!;
      this.push(s, e.actor, e.person ? "decision" : "step", e.title, e.text, {
        at: e.at, ...(e.person ? { person: e.person } : {}), ...(e.cost != null ? { cost: e.cost } : {}), ...(e.ms != null ? { ms: e.ms } : {}),
        ...(e.version ? { version: e.version } : {}), ...(e.directed ? { directed: true } : {}), ...(e.viaEscalation ? { viaEscalation: true } : {}),
        ...(e.card ? { card: e.card } : {}),
        ...(isAgentActor(e.actor) ? { model: s.run.models[e.actor], ...(s.effort?.[e.actor] ? { effort: s.effort[e.actor] } : {}) } : {}),
      });
    }
  }
  private push(s: State, actor: Actor, kind: EventKind, title: string, text: string, extra: Partial<EventInput> = {}) {
    s.events.push(makeEvent({ run: s.run.id, seq: s.events.length + 1, at: this.o.now(), actor, kind, title, text, policyVersion: s.run.policyVersion, ...extra }));
  }
  /** Writes state and events, then the Orchestrator commits everything that passed to the run branch. */
  private async commit(s: State, message: string) {
    this.sync(s);
    const dir = path.join(this.o.dir, runDir(s.run.id));
    mkdirSync(dir, { recursive: true });
    const sha = await head(this.o.dir);
    this.push(s, "Orchestrator", "apply", "Applied to the run branch", `${branch(s.run.id)} after ${sha.slice(0, 7)}: ${message}`);
    writeFileSync(path.join(dir, "state.json"), `${JSON.stringify(s, null, 2)}\n`);
    writeFileSync(path.join(dir, ARTIFACTS.events), s.events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    await apply(this.o.dir, `aidlc run ${s.run.id}: ${message}`);
  }

  // ------------------------------------------------------------ opening and moving a run

  async submit(v: Viewer, title: string, text: string): Promise<RunState> {
    if (existsSync(this.killFile)) throw new Error("The kill switch is active: no new run starts.");
    if (this.o.project) {
      const problem = projectProblem(this.o.project);
      if (problem) throw new Error(problem);
    }
    v = this.as(v, "request", null);
    if (v.role !== "Owner") throw new Error(`Only an Owner opens a run. You act as ${v.role}.`);
    const id = this.o.ids ? await this.o.ids() : this.index().next;
    await this.checkout("main");
    const base = await head(this.o.dir);
    await git(this.o.dir, "checkout", "-q", "-b", branch(id));
    const run = newRun({ id, title, text, requester: v.person, at: this.o.now(), models: this.o.agents.models, policy: this.o.policy });
    const s: State = { run, base, lockedAt: base, attempts: { Planner: 0, Builder: 0, QA: 0 }, findings: [], lastCi: null, lastQa: null, effort: {}, events: [], logged: 0 };
    mkdirSync(path.dirname(this.file(id, ARTIFACTS.request)), { recursive: true });
    writeFileSync(this.file(id, ARTIFACTS.request), `# ${run.title}\n\n${run.text}\n\nRequested by ${v.person}.\n`);
    const idx = this.index();
    writeFileSync(this.indexFile, JSON.stringify({ next: Math.max(idx.next, id + 1), runs: [...idx.runs, id] }));
    await this.commit(s, "request");
    return s.run;
  }

  /** Runs agent and system steps until a person is needed or the run ended; applies gate SLAs. */
  async advance(id: number): Promise<RunState> {
    const s = await this.state(id);
    for (let guard = 0; guard < 60; guard++) {
      const r = s.run, now = this.o.now(), sla = this.o.gateSlaMs;
      if (ENDED.includes(r.stage) || this.killed) return r;
      // A gate past its SLA is escalated to the project Admin, then parked after a second SLA (PRD §4.4).
      const due = r.at + sla * (r.escalated ? 2 : 1);
      if ((r.stage === "g1" || r.stage === "needsInput" || r.stage === "verified") && now >= due) {
        s.run = gateTimeout(r, due);
        await this.commit(s, "gate timeout");
        continue;
      }
      if (r.stage === "intake") s.run = intakeDone(r, now);
      else if (r.stage === "triage") s.run = triaged(r, now);
      else if (r.stage === "ci") await this.ci(s, now);
      else if (r.stage === "planning" || r.stage === "building" || r.stage === "qa") await this.agentStep(s, now);
      else return r;
      await this.commit(s, s.run.log.at(-1)?.title ?? s.run.stage);
    }
    throw new Error(`Run ${id} did not settle after 60 steps.`);
  }

  private async ci(s: State, now: number) {
    const cfg = await readProject(this.o.dir);
    const ci = await runCi(this.o.dir, cfg);
    this.sync(s);
    for (const c of ci.commands) this.push(s, "CI", "command", `Ran ${c.command}`, c.tail.slice(-2000), { command: c.command, exit: c.exit, ms: c.ms });
    s.lastCi = ci;
    s.run = ciResult(s.run, ci.pass, now, ci.ms, this.o.policy);
  }

  private async agentStep(s: State, now: number) {
    const r = s.run, cfg = await readProject(this.o.dir);
    const actor: Agent = r.stage === "planning" ? "Planner" : r.stage === "building" ? "Builder" : "QA";
    const role: GateRole = actor === "Planner" ? (r.replanning ? "replanner" : "planner") : actor === "Builder" ? "builder" : "qa";
    const base = await head(this.o.dir);
    const attempt = ++s.attempts[actor];
    const input = { run: r, dir: this.o.dir, runDir: runDir(r.id), attempt, findings: s.findings, ci: s.lastCi };
    const t0 = performance.now();
    let out: Awaited<ReturnType<Agents["planner"]>> | Awaited<ReturnType<Agents["qa"]>>;
    try {
      out = actor === "Planner" ? await this.o.agents.planner(input) : actor === "Builder" ? await this.o.agents.builder(input) : await this.o.agents.qa(input);
    } catch (e) {
      const g = await gate(this.o.dir, { role: "qa", runId: r.id, cfg, base, killFile: this.killFile });
      void g; // undo whatever the agent left
      s.run = gateFailed(r, `The ${actor} failed to run: ${(e as Error).message}`, now);
      return;
    }
    if (out.effort) (s.effort ??= {})[actor] = out.effort;
    const meter = { cost: out.meter.cost, ms: Math.max(out.meter.ms, Math.round(performance.now() - t0)) };
    if ("question" in out && out.question && actor !== "QA") {
      await git(this.o.dir, "reset", "-q", "--hard", base);
      await git(this.o.dir, "clean", "-q", "-fd");
      s.run = askQuestion(r, actor, out.question, now, meter);
      return;
    }
    const g = await gate(this.o.dir, { role, runId: r.id, cfg, base, killFile: this.killFile });
    this.sync(s);
    this.push(s, "Orchestrator", "gate", g.ok ? "Gate passed" : "Gate refused", g.ok ? `${g.files.length} files, ${g.lines} lines.` : g.reason);
    if (!g.ok) { s.run = gateFailed(r, g.reason, now, meter, actor); return; }
    for (const f of g.files) this.push(s, actor, "edit", `Edited ${f}`, "", { file: f });
    if (actor === "Planner") {
      const defaults = "defaults" in out ? out.defaults ?? [] : [];
      s.run = planReady(r, now, meter, defaults);
      s.run = lockedTestsNamed(s.run, await this.lockedNamed(cfg, base, g.files, defaults), now);
      const gb = this.file(r.id, ARTIFACTS.goalBaseline);
      if (s.run.stage === "g1" && existsSync(gb)) s.run = withBaseline(s.run, createHash("sha256").update(readFileSync(gb)).digest("hex").slice(0, 12));
    } else if (actor === "Builder") {
      s.run = buildReady(r, now, meter);
    } else {
      const qa = out as QaOut;
      s.lastQa = qa;
      s.findings = qa.findings.filter((x) => !x.met).map((x) => `${x.criterion}: ${x.evidence}`);
      writeFileSync(this.file(r.id, ARTIFACTS.qaVerdict), `${JSON.stringify({ verdict: qa.verdict, blockedBy: qa.blockedBy ?? null, findings: qa.findings }, null, 2)}\n`);
      s.run = qaResult(r, qa.verdict, now, meter, this.o.policy, qa.blockedBy, qa.note);
      if (s.run.stage === "verified") {
        s.run = withReviewSha(s.run, base, now); // G2 is bound to the commit QA judged
        await this.writeEvidence(s, cfg);
      }
    }
  }

  /**
   * The G1 backstop: existing locked tests (at `base`, so not the Planner's own new ones) whose path or file name appears in
   * the Planner's artifacts or default answers. Plain text matching: deterministic, and it may over-flag, never under-flag a path.
   */
  private async lockedNamed(cfg: ProjectConfig, base: string, own: string[], defaults: string[]): Promise<string[]> {
    if (!cfg.lockedPaths.length) return [];
    const existing = (await git(this.o.dir, "ls-tree", "-r", "--name-only", base, "--", ...cfg.lockedPaths)).out.trim().split(/\r?\n/).filter((f) => f && !own.includes(f));
    const texts = [...defaults, ...own.filter((f) => !cfg.lockedPaths.some((l) => f.startsWith(l))).map((f) => { try { return readFileSync(path.join(this.o.dir, f), "utf8"); } catch { return ""; } })].join("\n");
    return existing.filter((f) => texts.includes(f) || texts.includes(path.posix.basename(f)));
  }

  private async writeEvidence(s: State, cfg: ProjectConfig) {
    const d = this.o.dir, names = async (...a: string[]) => (await git(d, "diff", "--name-only", ...a)).out.trim().split(/\r?\n/).filter(Boolean);
    const changed = (await names(`${s.base}..HEAD`)).filter((f) => !f.startsWith(".aidlc/"));
    const gb = this.file(s.run.id, ARTIFACTS.goalBaseline);
    const acceptance = (await git(d, "ls-files", ...cfg.lockedPaths)).out.trim().split(/\r?\n/).filter(Boolean);
    writeFileSync(this.file(s.run.id, ARTIFACTS.evidence), evidenceMarkdown(s.run, {
      goalBaseline: existsSync(gb) ? readFileSync(gb, "utf8") : null,
      ci: s.lastCi,
      acceptanceTests: acceptance,
      lockedUnchanged: (await names(`${s.lockedAt}..HEAD`, "--", ...cfg.lockedPaths)).length === 0,
      changedFiles: changed,
      testsChanged: changed.filter((f) => /(^|\/)test\/|\.test\.ts$/.test(f)),
      builderTests: changed.filter((f) => /(^|\/)test\/|\.test\.ts$/.test(f) && !cfg.lockedPaths.some((l) => f.startsWith(l))),
      projectConfigUnchanged: (await names(`${s.base}..HEAD`, "--", ".aidlc/project.json")).length === 0,
      killSwitchActive: existsSync(this.killFile),
      qa: s.lastQa,
    }));
  }

  // ------------------------------------------------------------ people

  /** The viewer a person acts as: from the project's members when there is a project, else as the caller says. */
  private as(v: Viewer, act: Act, r: RunState | null): Viewer {
    if (!this.o.project) return v;
    const w = viewerFor(this.o.project, v.person, act, r ?? newRun({ id: 0, title: "-", text: "-", requester: "-", at: 0 }), this.o.now());
    if (typeof w === "string") throw new Error(w);
    return w;
  }
  private async decide(id: number, d: "g1" | "g2" | "answer" | "parked", v0: Viewer, choice: string, reason: string, version: string | undefined,
    f: (r: RunState, v: Viewer) => RunState | null, message: string): Promise<State> {
    const s = await this.state(id);
    const v = this.as(v0, d, s.run);
    const nr = f(s.run, v);
    if (!nr) throw new Error(decisionProblem(v, s.run, d, choice, reason, version) ?? "This decision is not possible on this run now.");
    s.run = nr;
    await this.commit(s, `${message} by ${v.person}`);
    return s;
  }
  /** `version`: the Goal Baseline version the person read (refused when it changed since). */
  async decideG1(id: number, v: Viewer, d: "approve" | "change" | "reject", reason: string, version?: string): Promise<RunState> {
    const s = await this.decide(id, "g1", v, d, reason, version, (r, w) => decideG1(r, w, d, reason, this.o.now(), version), `G1 ${d}`);
    if (d === "approve") { s.lockedAt = await head(this.o.dir); await this.commit(s, "acceptance tests locked"); }
    return s.run;
  }
  /** `sha`: the commit the person read (refused when the change moved on). A high-risk run merges after enough approvals. */
  async decideG2(id: number, v: Viewer, d: "approve" | "rework" | "reject", reason: string, sha?: string): Promise<RunState> {
    const s = await this.decide(id, "g2", v, d, reason, sha, (r, w) => decideG2(r, w, d, reason, this.o.now(), this.o.policy, sha), `G2 ${d}`);
    if (s.run.stage === "merged") {
      await git(this.o.dir, "checkout", "-q", "main");
      await git(this.o.dir, ...ORCHESTRATOR, "merge", "-q", "--no-ff", "-m", `Merge run ${id}: ${s.run.title}`, branch(id));
    }
    return s.run;
  }
  async answer(id: number, v: Viewer, answer: string): Promise<RunState> {
    return (await this.decide(id, "answer", v, "answer", "", undefined, (r, w) => answerQuestion(r, w, answer, this.o.now()), "question answered")).run;
  }
  async decideParked(id: number, v: Viewer, d: "resume" | "replan" | "close", reason: string): Promise<RunState> {
    return (await this.decide(id, "parked", v, d, reason, undefined, (r, w) => decideParked(r, w, d, reason, this.o.now()), `parked run: ${d}`)).run;
  }
  /** The kill switch (FR-UI-13, FR-PL-07): an Admin stops every run that has not ended; no step and no new run follow. */
  async killAll(v: Viewer, reason: string): Promise<void> {
    v = this.as(v, "kill", null);
    if (v.role !== "Admin") throw new Error(`The kill switch is for an Admin. You act as ${v.role}.`);
    writeFileSync(this.killFile, `${v.person}: ${reason}\n`);
    for (const id of this.index().runs) {
      const s = await this.state(id);
      const nr = kill(s.run, v, reason, this.o.now());
      if (nr) { s.run = nr; await this.commit(s, `killed by ${v.person}`); }
    }
  }
}
