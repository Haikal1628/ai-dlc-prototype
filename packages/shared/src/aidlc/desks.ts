import type { RunEvent } from "./events";
import type { Agent, StepKey } from "./run";

/**
 * The network's desks (PRD §12.10.1, decision 22, v3), shared by a run's own network (web `network.ts`) and the combined
 * network of all runs in a period (Insights / Results, FR-UI-25): Product Owner; System Analyst, Solution Architect; UI/UX
 * Designer; Software Engineer; the automatic checks' gate; Security Engineer, QA Engineer; Admin. Pure.
 */
export type DeskRole = "Owner" | "Planner" | "Architect" | "Designer" | "Builder" | "CI" | "Security" | "QA" | "Approver";
export type DeskKind = "person" | "agent" | "gate";
export const DESK_IDS = ["owner", "planner", "architect", "designer", "builder", "ci", "security", "qa", "approver"] as const;
export type DeskId = (typeof DESK_IDS)[number];
/** `keys`: the step a core desk follows without a role rail; a conditional agent has none (not assigned without the list). */
export const DESKS: readonly { id: DeskId; role: DeskRole; kind: DeskKind; keys: readonly StepKey[]; column: number }[] = [
  { id: "owner", role: "Owner", kind: "person", keys: ["request", "g1"], column: 0 },
  { id: "planner", role: "Planner", kind: "agent", keys: ["planning"], column: 1 },
  { id: "architect", role: "Architect", kind: "agent", keys: [], column: 1 },
  { id: "designer", role: "Designer", kind: "agent", keys: [], column: 2 },
  { id: "builder", role: "Builder", kind: "agent", keys: ["building"], column: 3 },
  { id: "ci", role: "CI", kind: "gate", keys: ["ci"], column: 4 },
  { id: "security", role: "Security", kind: "agent", keys: [], column: 5 },
  { id: "qa", role: "QA", kind: "agent", keys: ["qa"], column: 5 },
  { id: "approver", role: "Approver", kind: "person", keys: ["g2"], column: 6 },
];
export const ROLE_OF = Object.fromEntries(DESKS.map((d) => [d.id, d.role])) as Record<string, DeskRole>;

/** The two retired roles and who does their job since PRD 1.06: an old run may still have one at work. */
export const TOOK_OVER = { BusinessAnalyst: "Planner", TestAutomation: "Builder" } as const satisfies Partial<Record<Agent, Agent>>;

/** What each desk leaves in the log once it has run. */
const RAN: readonly [string, (e: RunEvent) => boolean][] = [
  ["planner", (e) => e.actor === "Planner" && e.title.endsWith("ready")], ["architect", (e) => e.actor === "Architect" && e.title.endsWith("ready")],
  ["designer", (e) => e.actor === "Designer" && e.title.endsWith("ready")], ["builder", (e) => e.actor === "Builder" && /pushed|^Change set aside$/.test(e.title)],
  ["ci", (e) => e.actor === "CI" && /^CI (green|failed)/.test(e.title)], ["security", (e) => !!e.security],
  ["qa", (e) => e.actor === "QA" && e.title.startsWith("QA verdict")], ["approver", (e) => !!e.person && /^G2( |:)/.test(e.title)],
];
export const ranBefore = (log: readonly RunEvent[]): ReadonlySet<string> => new Set(RAN.filter(([, is]) => log.some(is)).map(([id]) => id));
