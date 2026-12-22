import type { AdminPolicyBody, AdminPolicyDto } from "@starterkit/shared/contracts/aidlc-admin";
import { AREA_LIMITS, type ExtraArea, ORG_RULE_RANGE, ORG_RULES, type OrgRule } from "@starterkit/shared/aidlc/org-policy";
import type { Rule, Schema } from "@starterkit/ui/lib/validate";
import type { T } from "../i18n";

/**
 * Settings / Ground rules (Q12, Q35): the form's numbers as typed, the Admin's extra careful areas, how many changes wait
 * to be saved, and the body a save sends. A save names the version it was made on, so another Admin's save meanwhile is
 * a 409 and never overwritten unseen.
 */
export type RuleValues = Record<OrgRule, string>;

export const rulesOf = (d: AdminPolicyDto): RuleValues => Object.fromEntries(ORG_RULES.map((k) => [k, String(d[k])])) as RuleValues;

const same = (a: ExtraArea, b: ExtraArea) => a.name === b.name && a.paths.join("\n") === b.paths.join("\n");

/** One per rule whose number changed, one per area added and one per area removed: the footer's "N changes not saved yet". */
/** `latest` when it is a later version than the one the form edits; the screen's data may lag behind a save. */
export const newerThan = (latest: AdminPolicyDto, d: AdminPolicyDto): AdminPolicyDto | null => ((latest.version ?? 0) > (d.version ?? 0) ? latest : null);

export function changeCount(v: RuleValues, areas: readonly ExtraArea[], d: AdminPolicyDto): number {
  const rules = ORG_RULES.filter((k) => v[k].trim() !== String(d[k])).length;
  const added = areas.filter((a) => !d.extraAreas.some((b) => same(a, b))).length;
  const removed = d.extraAreas.filter((b) => !areas.some((a) => same(a, b))).length;
  return rules + added + removed;
}

export function policyBody(v: RuleValues, areas: readonly ExtraArea[], d: AdminPolicyDto): AdminPolicyBody {
  const n = Object.fromEntries(ORG_RULES.map((k) => [k, Number(v[k].trim())])) as Record<OrgRule, number>;
  return { ...n, baseVersion: d.version, extraAreas: areas.map((a) => ({ name: a.name, paths: [...a.paths] })) };
}

/** Each number is required and whole, within the range the database allows (`ORG_RULE_RANGE`). */
export function rulesSchema(t: T): Schema<RuleValues> {
  const check = (k: OrgRule): Rule[] => {
    const [min, max] = ORG_RULE_RANGE[k];
    return [(v) => {
      const x = String(v ?? "").trim();
      return /^\d+$/.test(x) && Number(x) >= min && Number(x) <= max ? null : t("admin.rules.range", { min, max });
    }];
  };
  return Object.fromEntries(ORG_RULES.map((k) => [k, check(k)])) as Schema<RuleValues>;
}

/** Folders typed one per line or separated by commas. */
const folders = (text: string) => [...new Set(text.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))];

/** A new area from the add form: its words, or the first thing to fix (the contract's checks, worded). */
export function newArea(name: string, foldersText: string, areas: readonly ExtraArea[], t: T): { area: ExtraArea } | { field: "name" | "paths"; error: string } {
  const n = name.trim(), paths = folders(foldersText);
  if (!n) return { field: "name", error: t("admin.rules.area.nameNeeded") };
  if (n.length > AREA_LIMITS.name) return { field: "name", error: t("admin.rules.area.nameLong", { max: AREA_LIMITS.name }) };
  if (areas.some((a) => a.name.toLowerCase() === n.toLowerCase())) return { field: "name", error: t("admin.rules.area.nameTwice") };
  if (!paths.length) return { field: "paths", error: t("admin.rules.area.pathsNeeded") };
  if (paths.length > AREA_LIMITS.paths) return { field: "paths", error: t("admin.rules.area.pathsMany", { max: AREA_LIMITS.paths }) };
  if (paths.some((p) => p.length > AREA_LIMITS.path)) return { field: "paths", error: t("admin.rules.area.pathLong", { max: AREA_LIMITS.path }) };
  return { area: { name: n, paths } };
}
