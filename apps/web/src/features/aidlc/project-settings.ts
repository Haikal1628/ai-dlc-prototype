import type { AidlcProjectDto, UpdateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { CAP_RANGE_CENTS, DEFAULT_CAPS } from "@starterkit/shared/aidlc/caps";
import { DEFAULT_SLA_HOURS, PATHS_MAX, PATH_MAX_LENGTH, SLA_RANGE } from "@starterkit/shared/aidlc/settings";
import type { Rule, Schema } from "@starterkit/ui/lib/validate";
import type { T } from "./i18n";

/**
 * The project Settings tab (PRD 12.4, Admin project only): the decision SLA, the spend caps and the triage limits, each
 * the project's own or the org's. A field left empty uses the org value, shown as its placeholder; saving sends only
 * what changed (`settingsBody`). The SLA has no "unset" in the contract, so empty means the default 24 hours; a cap equal
 * to the default reads as the org value.
 */
export type SettingsValues = { sla: string; runCap: string; dayCap: string; paths: string; maxFiles: string; maxLines: string };

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export function settingsValues(p: AidlcProjectDto): SettingsValues {
  return {
    sla: p.slaHours === DEFAULT_SLA_HOURS ? "" : String(p.slaHours),
    runCap: p.caps.runUsd === DEFAULT_CAPS.runUsd ? "" : String(p.caps.runUsd),
    dayCap: p.caps.dayUsd === DEFAULT_CAPS.dayUsd ? "" : String(p.caps.dayUsd),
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
  if (n(v.runCap) !== n(was.runCap)) body.runCapUsd = n(v.runCap);
  if (n(v.dayCap) !== n(was.dayCap)) body.dayCapUsd = n(v.dayCap);
  if (lines(v.paths).join("\n") !== lines(was.paths).join("\n")) body.highRiskPaths = lines(v.paths).length ? lines(v.paths) : null;
  if (n(v.maxFiles) !== n(was.maxFiles)) body.lightMaxFiles = n(v.maxFiles);
  if (n(v.maxLines) !== n(was.maxLines)) body.lightMaxLines = n(v.maxLines);
  return body;
}

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const filled = (rule: (x: string) => string | null): Rule => (v) => (typeof v === "string" && v.trim() !== "" ? rule(v.trim()) : null);
const number = (t: T): Rule => filled((x) => (Number.isFinite(Number(x)) ? null : t("settings.number")));

/** The contract's checks, worded, so a bad value fails before the request. */
export function settingsSchema(t: T): Schema<SettingsValues> {
  const whole = filled((x) => (Number.isInteger(Number(x)) ? null : t("settings.whole")));
  const cap = (range: { min: number; max: number }): Rule[] => [number(t),
    filled((x) => (Number(x) * 100 >= range.min - 1e-6 && Number(x) * 100 <= range.max + 1e-6 ? null : t("settings.capRange", { min: usd(range.min), max: usd(range.max) }))),
    filled((x) => (Math.abs(Number(x) * 100 - Math.round(Number(x) * 100)) < 1e-6 ? null : t("settings.cents")))];
  const atLeastOne = [number(t), whole, filled((x) => (Number(x) >= 1 ? null : t("settings.atLeastOne")))];
  return {
    sla: [number(t), whole, filled((x) => (Number(x) >= SLA_RANGE.min && Number(x) <= SLA_RANGE.max ? null : t("settings.slaRange", SLA_RANGE)))],
    runCap: cap(CAP_RANGE_CENTS.run),
    dayCap: cap(CAP_RANGE_CENTS.day),
    paths: [(v) => {
      const all = lines(String(v ?? ""));
      if (all.length > PATHS_MAX) return t("settings.pathsMany", { max: PATHS_MAX });
      if (all.some((l) => l.length > PATH_MAX_LENGTH)) return t("settings.pathLong", { max: PATH_MAX_LENGTH });
      return new Set(all).size === all.length ? null : t("settings.pathTwice");
    }],
    maxFiles: atLeastOne,
    maxLines: atLeastOne,
  };
}
