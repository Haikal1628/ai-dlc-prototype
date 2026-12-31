import { dangerous } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckRowDto } from "@starterkit/shared/contracts/aidlc-security";
import type { T } from "./i18n";

/** What the Security list says of a check. Apart from checks-model.ts, so the list doesn't carry the reading of a check's log and code. */
export type Tone = "done" | "warn" | "bad" | "busy" | "off";
export const TONE_DOT: Record<Tone, string> = { done: "bg-healthy-mark", warn: "bg-degraded-mark", bad: "bg-down-mark", busy: "bg-progress-mark", off: "bg-fg-3" };

export const checkHref = (id: string) => `/aidlc/security/${encodeURIComponent(id)}`;
export const going = (c: Pick<SecurityCheckRowDto, "state">) => c.state === "pending" || c.state === "running";
/** One of an archived project never starts, so it may go like one that is over. */
export const removable = (c: Pick<SecurityCheckRowDto, "state" | "waits"> & { can: { remove: boolean } }) => c.can.remove && (!going(c) || c.waits === "archived");
export const whereOf = (t: T, c: Pick<SecurityCheckRowDto, "target">) => (c.target.kind === "project" ? t("checks.where.project") : c.target.location);

/** One line of the list: how it went. A part that was not checked keeps "no findings" from reading as clean. */
export function outcomeOf(t: T, c: SecurityCheckRowDto): { text: string; tone: Tone } {
  if (c.state === "failed") return { text: t(`checks.fail.${c.failure ?? "failed"}`), tone: "bad" };
  if (c.state === "pending") return { text: t(c.waits === "archived" ? "checks.out.archived" : c.waits ? "checks.out.stopped" : "checks.out.pending"), tone: "warn" };
  if (c.state === "running") return { text: t("checks.out.running"), tone: "busy" };
  const n = c.counts ? Object.values(c.counts).reduce((a, b) => a + b, 0) : 0, bad = c.counts ? dangerous(c.counts) : 0, lost = c.unchecked ?? 0;
  const text = [n ? t("checks.out.found", { n }) : t("checks.out.none"), ...(bad ? [t("checks.out.bad", { n: bad })] : []), ...(lost ? [t("checks.out.unchecked", { n: lost })] : [])].join(", ");
  return { text, tone: bad ? "bad" : n || lost ? "warn" : "done" };
}
