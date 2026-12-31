import { type AgentSetting, type Effort, effortOnTry, type ModelId, MODELS, type Preset, PRESETS } from "@starterkit/shared/aidlc/model";
import { TEAM, type TeamAgent } from "@starterkit/shared/aidlc/org-policy";
import type { AdminAgentsDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { T } from "../i18n";
import { usdText } from "../usd";

/** What each agent thinks with on Settings / AI helpers (PRD 19.7): pure, so the screen only draws it. */
export type TeamSettings = AdminAgentsDto["settings"];
export const PRESET_KEYS = Object.keys(PRESETS) as Preset[];

const same = (a: AgentSetting, b: AgentSetting) => a.model === b.model && a.effort === b.effort;
export const differing = (a: TeamSettings, b: TeamSettings): TeamAgent[] => TEAM.filter((x) => !same(a[x], b[x]));

/** The ready-made choice the settings come closest to (the first one on a tie), and the agents that differ from it: none, that choice itself. */
export function nearestPreset(s: TeamSettings): { preset: Preset; differs: TeamAgent[] } {
  return PRESET_KEYS.map((preset) => ({ preset, differs: differing(s, PRESETS[preset]) })).reduce((a, b) => (b.differs.length < a.differs.length ? b : a));
}

export function modelText(t: T, id: ModelId): string {
  const m = MODELS.find((x) => x.id === id)!, price = { in: usdText(m.in).replace(/\.00$/, ""), out: usdText(m.out).replace(/\.00$/, "") };
  return `${t(`admin.models.about.${id}`)} ${t("from" in m ? "admin.models.priceFrom" : "admin.models.price", price)}`;
}
export function againText(t: T, effort: Effort): string {
  const next = effortOnTry(effort, 2);
  return next === effort ? t("admin.models.againSame") : t("admin.models.again", { effort: next });
}

type Compare = AdminAgentsDto["compare"][number];
/** Fewer requests than this say little: the row says so instead of comparing. */
const COMPARE_MIN = 5;
/** What a row says beside the agent's most used model (`base`); "": nothing, that model itself. */
export function compareNote(t: T, x: Compare, base: Compare): string {
  if (x.requests < COMPARE_MIN) return x.requests === 1 ? t("admin.compare.note.fewOne") : t("admin.compare.note.few", { n: x.requests });
  if (x === base || base.requests < COMPARE_MIN) return "";
  const more = x.retries - base.retries;
  if (x.usd < base.usd * 0.9) return t(more > 0.2 ? "admin.compare.note.cheaperMore" : "admin.compare.note.cheaperSame");
  if (x.usd > base.usd * 1.1) return t(more < -0.2 ? "admin.compare.note.dearerFewer" : "admin.compare.note.dearer");
  return t("admin.compare.note.same");
}
/** The table's rows: an agent's most used model first, its name shown on that row only. */
export const compareRows = (t: T, rows: readonly Compare[]) => rows.map((x) => {
  const base = rows.find((y) => y.agent === x.agent)!;
  return { key: `${x.agent} ${x.model}`, first: x === base, ...x, note: compareNote(t, x, base) };
});
