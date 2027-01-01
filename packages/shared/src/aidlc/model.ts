import type { TeamAgent } from "./org-policy";

/**
 * The model an AI-DLC agent runs on while no Admin chose another one (PRD 0.89, §10 point 3; per agent since PRD 19.7).
 * The full id, not an alias, so the model is pinned.
 */
export const AGENT_MODEL = "claude-opus-5-5";

/**
 * The models an Admin may pick (PRD 19.7: a fixed, short list; no free text), the strongest first, with their price in
 * USD for a million tokens in and out (Anthropic's documentation, 30 Dec 2026). `from`: the price starts there.
 */
export const MODELS = [
  { id: "claude-fable-5-2", in: 8, out: 40 },
  { id: "claude-opus-5-6", in: 4, out: 20 },
  { id: "claude-opus-5-5", in: 4, out: 20 },
  { id: "claude-sonnet-5-6", in: 2, out: 10 },
  { id: "claude-haiku-5-5", in: 0.1, out: 0.5, from: true },
] as const;
export type ModelId = (typeof MODELS)[number]["id"];
export const MODEL_IDS = MODELS.map((m) => m.id) as [ModelId, ...ModelId[]];

/** How hard an agent thinks, the least first; every model of `MODELS` takes all five. */
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

/** What an agent thinks with: its model, and the effort of its first try. */
export interface AgentSetting { model: ModelId; effort: Effort }
/** The agents an Admin set; one that is not there works as before any setting (`DEFAULT_SETTING`). */
export type AgentSettings = Partial<Record<TeamAgent, AgentSetting>>;
export const DEFAULT_SETTING: AgentSetting = { model: AGENT_MODEL, effort: "medium" };

/** Retries stop climbing here: `max` is only ever a person's choice. */
const TOP = EFFORTS.indexOf("xhigh");
/** The effort of a try (PRD 19.7, M-4): the chosen one first, then one level up, never past `xhigh`. */
export function effortOnTry(effort: Effort, attempt: number): Effort {
  const i = EFFORTS.indexOf(effort);
  return attempt <= 1 || i >= TOP ? effort : EFFORTS[i + 1]!;
}
/**
 * The effort of a step that has one of its own (the product's plan, a drawing in Figma, a security check): as far from its
 * own as the agent's setting is from `medium`, so `medium` leaves every step as it is. A small step that is `low` on
 * purpose stays `low`; only `max` reaches `max`.
 */
export function effortOfStep(own: Effort, chosen: Effort): Effort {
  if (own === "low") return own;
  const i = EFFORTS.indexOf(own) + EFFORTS.indexOf(chosen) - EFFORTS.indexOf("medium");
  return EFFORTS[Math.max(0, Math.min(chosen === "max" ? EFFORTS.length - 1 : TOP, i))]!;
}

/** The three ready-made choices (PRD 19.7, M-2). The checkers (QA, Security) are never made weaker than today. */
const opus = (effort: Effort): AgentSetting => ({ model: "claude-opus-5-5", effort });
const sonnet = (effort: Effort): AgentSetting => ({ model: "claude-sonnet-5-6", effort });
const fable: AgentSetting = { model: "claude-fable-5-2", effort: "high" };
export const PRESETS = {
  saver: { Planner: opus("medium"), Builder: sonnet("high"), QA: opus("medium"), Architect: sonnet("medium"), Designer: sonnet("high"), Security: opus("medium") },
  balanced: { Planner: DEFAULT_SETTING, Builder: DEFAULT_SETTING, QA: DEFAULT_SETTING, Architect: DEFAULT_SETTING, Designer: DEFAULT_SETTING, Security: DEFAULT_SETTING },
  strongest: { Planner: fable, Builder: fable, QA: opus("high"), Architect: opus("high"), Designer: fable, Security: opus("high") },
} as const satisfies Record<string, Record<TeamAgent, AgentSetting>>;
export type Preset = keyof typeof PRESETS;

/** A model id as a person reads it ("claude-opus-5-5" is "Opus 5.5"); an id of another shape stays as it is. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}` : id;
}

/** Why a step does not start on settings that hold something else. */
export const SETTINGS_UNREADABLE = "The model or effort chosen for the agents is not on the list, so no agent was started.";

/** The settings in a stored value, or null when any of it is none: a wrong one is never left out quietly. */
export function readAgentSettings(x: unknown): AgentSettings | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out: AgentSettings = {};
  for (const [agent, v] of Object.entries(x)) {
    if (!Object.hasOwn(PRESETS.balanced, agent) || !v || typeof v !== "object" || Array.isArray(v)) return null;
    const { model, effort, ...more } = v as Record<string, unknown>;
    if (Object.keys(more).length || !(MODEL_IDS as readonly unknown[]).includes(model) || !(EFFORTS as readonly unknown[]).includes(effort)) return null;
    out[agent as TeamAgent] = { model: model as ModelId, effort: effort as Effort };
  }
  return out;
}
/** For who starts a request: the settings it is to keep, or an error when any of them is none. */
export function checkedAgentSettings(x: AgentSettings): AgentSettings {
  const settings = readAgentSettings(x);
  if (!settings) throw new Error(SETTINGS_UNREADABLE);
  return settings;
}
