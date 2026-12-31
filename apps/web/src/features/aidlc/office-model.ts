import type { ParkCause, Step, StepKey } from "@starterkit/shared/aidlc/run";
import type { Desk, Network } from "./network";

/**
 * The 3D office's state (PRD §12.12.3 to 12.12.5): where each one is and what they do, from the run's steps and its
 * network (the same desks the 2D network draws), so the office shows only what the log says (§12.12.8). The scene and the
 * still version both draw this; neither decides anything of its own.
 */
/** `ended`: the run stopped for good before its release. `rest`: no run is active (the sidebar's View in 3D, PRD 0.93): everyone at their desk, idle. */
export type OfficeStage = "arrival" | "gather" | "planning" | "g1" | "build" | "ci" | "qa" | "verified" | "g2" | "merge" | "done" | "parked" | "ended" | "rest";
export type OfficeWho = "owner" | "planner" | "architect" | "designer" | "builder" | "security" | "qa" | "approver";
/** `console`: the Software Engineer at the rack's console while the checks run; `out`: a person not in the room. */
export type OfficePlace = "desk" | "table" | "console" | "out";
export type OfficeDoing = "work" | "wait" | "idle";
/** Why nobody works on the run although a step is due: it waits for its turn, or the worker is off. */
export type Held = "queued" | "workerOff";
export interface OfficeScene {
  /** Nobody works on it now: no typing, no checks, no one gathered. Null while someone does, or a person decides. */
  held?: Held | null;
  stage: OfficeStage; light: boolean;
  who: Record<OfficeWho, { place: OfficePlace; doing: OfficeDoing }>;
  /** Whose decision the run waits for. */
  turn: "owner" | "approver" | null;
  /** What they are asked in the middle of a stage that is otherwise the agents' or the release's: an open question, or the release approval. */
  asks?: "question" | "release" | null;
  /** The change is in the app's code and only its release is left: the request's own steps are all done. */
  added?: boolean;
  /** The empty chair lit for them (§12.12.3); dark on the waiting shelf. */
  chair: "owner" | "approver" | null;
  /** A decision's time ran out: the run lies on the waiting shelf, nobody gathers and the chair is dark (§12.12.4). */
  shelved: boolean;
  /** dim: no one gathered; lit: gathered at a run's start or end; turn: a person decides (yellow). */
  table: "dim" | "lit" | "turn";
  /**
   * The rack's lamp, as the network's gate: checks running, passed (also when a later check sent the work back), the run sent back by them,
   * or nothing failed and nobody could try the app.
   */
  ci: "off" | "run" | "pass" | "fail" | "untried";
  /**
   * The release lamp beside the wall dashboard (v2 mockup): green once the change is live, red when the release is taken back
   * (`back`) or the live app is not well (`down`), dark before the release, once a person turned the app off, and while nobody knows (`releaseNow`).
   */
  release: "off" | "live" | "back" | "down";
}

export const OFFICE_WHO: readonly OfficeWho[] = ["owner", "planner", "architect", "designer", "builder", "security", "qa", "approver"];
const STAGE: Record<StepKey, OfficeStage> = { request: "arrival", triage: "gather", planning: "planning", g1: "g1", building: "build", ci: "ci", qa: "qa", verified: "verified", g2: "g2", merge: "merge",
  // The office has no room for the deploy steps yet (kontrak G3): the test server, the release approval and the
  // release itself read as the release stage. Once live, every step is done and so is the office.
  staging: "merge", g3: "merge", live: "merge" };
const DEPLOYING: readonly StepKey[] = ["staging", "g3", "live"];
/** The stages when everyone on the run sits at the round table (§12.12.3): a run comes in, or a person is needed. A question and
 * the release approval keep their own stage; the person they wait for gathers everyone too. */
const GATHERED: readonly OfficeStage[] = ["gather", "planning", "g1", "verified", "g2", "parked"];
/** The stops where a person's time ran out: the run goes to the waiting shelf (§12.12.4, "G1 timeout"). */
const TIMED_OUT: readonly ParkCause[] = ["g1Timeout", "questionTimeout", "g2Timeout"];

/** What the steps and the network don't say. */
export interface OfficeFacts {
  applying?: "start" | "rebase" | "lock" | "merge" | null;
  parkCause?: ParkCause | null;
  /** Nobody works on the run although a step is due. */
  held?: Held | null;
  /** The release is being taken back, or was. */
  back?: boolean;
}

/**
 * `applying`: a decision's git effect the worker has yet to apply (the run's `applying`). The decision is taken, so no chair
 * is lit for it: a G1 being locked has no Owner's turn left, and a G2 being merged is the release stage (§12.12.4 no 11).
 * Once the run is paused a person decides first, whatever still waits.
 */
export function officeOf(steps: readonly Step[], network: Network, o: OfficeFacts = {}): OfficeScene {
  const desks = new Map(network.columns.flat().map((d) => [d.id, d] as const));
  const desk = (id: string): Desk | undefined => desks.get(id);
  const at = steps.find((s) => s.state === "current" || s.state === "stopped");
  const decided = at?.state !== "stopped" && (o.applying === "lock" || o.applying === "merge");
  const stage: OfficeStage = o.applying === "merge" && at?.state !== "stopped" ? "merge"
    : !at ? (steps.every((s) => s.state === "done" || s.state === "skipped") ? "done" : "arrival") : at.state === "stopped" ? (network.ended ? "ended" : "parked") : STAGE[at.key];
  const light = steps.find((s) => s.key === "planning")?.state === "skipped";
  const waiting = (id: string) => desk(id)?.state === "waiting";
  const turn: OfficeScene["turn"] = decided || network.ended ? null : stage === "g1" ? "owner" : stage === "g2" ? "approver"
    : stage === "parked" ? (waiting("approver") ? "approver" : "owner") : waiting("owner") ? "owner" : waiting("approver") ? "approver" : null;

  const asks = !turn || stage === "g1" || stage === "g2" || stage === "parked" ? null : at?.key === "g3" ? "release" : "question";
  const shelved = stage === "parked" && !!o.parkCause && TIMED_OUT.includes(o.parkCause);
  const held = turn || stage === "parked" || stage === "ended" || stage === "done" ? null : o.held ?? null;
  const chair = shelved ? null : turn, gathered = !shelved && !held && (GATHERED.includes(stage) || !!chair);
  // While it queues, whoever has the step is free, also for another request; with the worker off they wait at their desk.
  const busy: OfficeDoing = held === "queued" ? "idle" : held ? "wait" : "work";

  const who = {} as OfficeScene["who"];
  for (const id of OFFICE_WHO) {
    if (id === "owner" || id === "approver") {
      const present = chair === id || (id === "owner" && !held && (stage === "arrival" || stage === "gather" || stage === "planning"));
      who[id] = { place: present ? "table" : "out", doing: chair === id ? "wait" : "idle" };
      continue;
    }
    const d = desk(id);
    const onRun = !!d && d.state !== "unassigned" && d.state !== "skipped";
    const working = d?.state === "working";
    if (id === "builder" && stage === "ci" && !held) { who[id] = { place: "console", doing: "work" }; continue; }
    if (gathered && onRun) { who[id] = { place: "table", doing: working ? "work" : "wait" }; continue; }
    who[id] = { place: "desk", doing: working ? busy : d?.state === "asking" ? "wait" : "idle" };
  }

  const gate = desk("ci");
  const ci: OfficeScene["ci"] = stage === "ci" && !held ? "run" : gate?.sentBack && !gate.sentBack.by ? "fail" : gate?.state === "done" ? (gate.untried ? "untried" : "pass") : "off";
  return { held, stage, light, who, turn, asks, added: stage === "merge" && !!at && DEPLOYING.includes(at.key), chair, shelved, table: chair ? "turn" : gathered ? "lit" : "dim", ci, release: o.back ? "back" : stage === "done" ? "live" : "off" };
}

/** The office with no run (PRD 0.93): the agents rest at their desks, the Owner and the Approver are out. */
export function restScene(): OfficeScene {
  const who = Object.fromEntries(OFFICE_WHO.map((w) => [w, { place: w === "owner" || w === "approver" ? "out" : "desk", doing: "idle" }])) as OfficeScene["who"];
  return { stage: "rest", light: false, who, turn: null, chair: null, shelved: false, table: "dim", ci: "off", release: "off" };
}
