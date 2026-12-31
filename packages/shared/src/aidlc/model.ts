/**
 * The model every AI-DLC agent runs on (PRD 0.89, §10 point 3; Alvien, 19 Dec 2026: one default for every role, no
 * per-agent setting for now). The full id, not an alias, so the model is pinned. The live worker passes it to the agents;
 * the engine's own CLI default is Haikal's to point here.
 */
export const AGENT_MODEL = "claude-opus-5-5";

/** A model id as a person reads it ("claude-opus-5-5" is "Opus 5.5"); an id of another shape stays as it is. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}` : id;
}

/**
 * Model and effort per agent (PRD 19.7), chosen by an Admin from fixed lists: full ids, no free text. Every model here takes every
 * effort (platform.claude.com, "Effort", 31 Dec 2026).
 */
export const AGENT_MODELS = ["claude-fable-5-2", "claude-opus-5-6", "claude-opus-5-5", "claude-sonnet-5-6", "claude-haiku-5-5"] as const;
export type AgentModel = (typeof AGENT_MODELS)[number];
/** From the least to the most work put in an answer. */
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];
/** The agents a person sees on the Agents page; the plan check works as the System Analyst's. */
export const SETTABLE_AGENTS = ["Planner", "Architect", "Designer", "Builder", "QA", "Security"] as const;
export type SettableAgent = (typeof SETTABLE_AGENTS)[number];
/** What is not said stays as it always was: AGENT_MODEL, and the step's own effort. */
export interface AgentSetting { model?: AgentModel; effort?: Effort }
export type AgentSettings = Partial<Record<SettableAgent, AgentSetting>>;

/** Why a step does not start on settings that hold something else. */
export const SETTINGS_UNREADABLE = "The model or effort chosen for the agents is not on the list, so no agent was started.";

/** The settings in a stored value, or null when any of it is none: a wrong one is never left out quietly. */
export function readAgentSettings(x: unknown): AgentSettings | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out: AgentSettings = {};
  for (const [agent, v] of Object.entries(x)) {
    if (!(SETTABLE_AGENTS as readonly string[]).includes(agent) || !v || typeof v !== "object" || Array.isArray(v)) return null;
    const { model, effort, ...more } = v as Record<string, unknown>;
    if (Object.keys(more).length || (model !== undefined && !(AGENT_MODELS as readonly unknown[]).includes(model)) || (effort !== undefined && !(EFFORTS as readonly unknown[]).includes(effort))) return null;
    out[agent as SettableAgent] = { ...(model === undefined ? {} : { model: model as AgentModel }), ...(effort === undefined ? {} : { effort: effort as Effort }) };
  }
  return out;
}
/** The effort of a try (PRD 19.7 M-4): the first at the one chosen, every later one a step higher, `xhigh` at most; `xhigh` and `max` stay. */
export function effortAt(chosen: Effort, attempt: number): Effort {
  return attempt <= 1 || chosen === "xhigh" || chosen === "max" ? chosen : EFFORTS[EFFORTS.indexOf(chosen) + 1]!;
}
