import type { AidlcProjectDto, UpdateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { DEFAULT_SLA_HOURS, PATHS_MAX, PATH_MAX_LENGTH, PROJECT_AGENTS, isRepoPath, type ProjectAgent, SLA_RANGE } from "@starterkit/shared/aidlc/settings";
import type { Rule, Schema } from "@starterkit/ui/lib/validate";
import type { T } from "./i18n";

/**
 * The project Settings tab (PRD 12.4, Admin project only): the decision SLA and the triage limits, each the project's
 * own or the org's; no spend limit (PRD 1.27). A field left empty uses the org value, shown as its placeholder; saving
 * sends only what changed (`settingsBody`). The SLA has no "unset" in the contract, so empty means the default 24 hours.
 */
export type SettingsValues = { sla: string; paths: string; maxFiles: string; maxLines: string };

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export function settingsValues(p: AidlcProjectDto): SettingsValues {
  return {
    sla: p.slaHours === DEFAULT_SLA_HOURS ? "" : String(p.slaHours),
    paths: p.settings.highRiskPaths?.join("\n") ?? "",
    maxFiles: p.settings.lightMaxFiles == null ? "" : String(p.settings.lightMaxFiles),
    maxLines: p.settings.lightMaxLines == null ? "" : String(p.settings.lightMaxLines),
  };
}

const n = (s: string) => (s.trim() === "" ? null : Number(s.trim()));

/** The PATCH body: only the fields whose meaning changed; empty means the org value. */
export function settingsBody(v: SettingsValues, p: AidlcProjectDto): UpdateAidlcProjectBody {
  const was = settingsValues(p);
  const body: UpdateAidlcProjectBody = {};
  if (n(v.sla) !== n(was.sla)) body.slaHours = n(v.sla) ?? DEFAULT_SLA_HOURS;
  if (lines(v.paths).join("\n") !== lines(was.paths).join("\n")) body.highRiskPaths = lines(v.paths).length ? lines(v.paths) : null;
  if (n(v.maxFiles) !== n(was.maxFiles)) body.lightMaxFiles = n(v.maxFiles);
  if (n(v.maxLines) !== n(was.maxLines)) body.lightMaxLines = n(v.maxLines);
  return body;
}

const filled = (rule: (x: string) => string | null): Rule => (v) => (typeof v === "string" && v.trim() !== "" ? rule(v.trim()) : null);
const number = (t: T): Rule => filled((x) => (Number.isFinite(Number(x)) ? null : t("settings.number")));

/** The contract's checks, worded, so a bad value fails before the request. */
export function settingsSchema(t: T): Schema<SettingsValues> {
  const whole = filled((x) => (Number.isInteger(Number(x)) ? null : t("settings.whole")));
  const atLeastOne = [number(t), whole, filled((x) => (Number(x) >= 1 ? null : t("settings.atLeastOne")))];
  return {
    sla: [number(t), whole, filled((x) => (Number(x) >= SLA_RANGE.min && Number(x) <= SLA_RANGE.max ? null : t("settings.slaRange", SLA_RANGE)))],
    paths: [(v) => {
      const all = lines(String(v ?? ""));
      if (all.length > PATHS_MAX) return t("settings.pathsMany", { max: PATHS_MAX });
      if (all.some((l) => l.length > PATH_MAX_LENGTH)) return t("settings.pathLong", { max: PATH_MAX_LENGTH });
      if (all.some((l) => !isRepoPath(l))) return t("settings.pathInside");
      return new Set(all).size === all.length ? null : t("settings.pathTwice");
    }],
    maxFiles: atLeastOne,
    maxLines: atLeastOne,
  };
}

/**
 * The AI team (owner, 22 Dec 2026): one switch per agent the project may add, saved at once like the org's switches. It
 * shows the project's own choice; one an Admin turned off in every project is marked (`orgOff`) and cannot be pressed
 * until it is on again, since a new run would not call it either way.
 */
export function agentSwitches(p: AidlcProjectDto): { agent: ProjectAgent; on: boolean; orgOff: boolean }[] {
  return PROJECT_AGENTS.map((agent) => ({ agent, on: p.agentRoles.includes(agent), orgOff: p.orgAgentsOff.includes(agent) }));
}
/** The choice a press saves: the whole list, in `PROJECT_AGENTS` order. */
export function agentRolesWith(p: AidlcProjectDto, agent: ProjectAgent, on: boolean): ProjectAgent[] {
  return PROJECT_AGENTS.filter((a) => (a === agent ? on : p.agentRoles.includes(a)));
}
/** The agents a product plan can't be made without: its technical guide and its design are theirs. */
export const PLAN_AGENTS: readonly ProjectAgent[] = ["Architect", "Designer"];
/** What the "plan the product first" switch saves: turned on, the agents it needs come with it; turned off, they stay. */
export function productPlanBody(p: AidlcProjectDto, on: boolean): { productPlan: boolean; agentRoles?: ProjectAgent[] } {
  const roles = PROJECT_AGENTS.filter((a) => p.agentRoles.includes(a) || PLAN_AGENTS.includes(a));
  return on && roles.length !== p.agentRoles.length ? { productPlan: on, agentRoles: roles } : { productPlan: on };
}
