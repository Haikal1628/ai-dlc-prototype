import { ENDED_STAGES, type RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcProductDto, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { withFrom } from "@/lib/shared/back-list";
import type { T } from "./i18n";
import { whereWords } from "./plain-words";

/** An idea is long enough to plan from; the server's own limits (`NewAidlcProjectBody`, `SubmitAidlcRunBody`). */
export const IDEA_MIN = 20, IDEA_MAX = 2000;

export type PlanTone = "done" | "waiting" | "working" | "ended";
/** Where a plan stands, in one line: how far its approved list is, else the request's own sentence. */
export function planStatus(t: T, r: AidlcRequestRowDto): { tone: PlanTone; text: string } {
  if (r.plan?.approved) return { tone: "done", text: r.plan.requests ? t("plans.progress", { done: r.plan.done, n: r.plan.requests }) : t("plans.saved") };
  const stage = (r.run as unknown as RunState).stage;
  return { tone: ENDED_STAGES.includes(stage) ? "ended" : r.waitingFor || stage === "parked" ? "waiting" : "working", text: whereWords(t, r) };
}
/** What the plan is about, under the project's name: the idea as it was written, or that it comes from the code. */
export function planAbout(t: T, r: AidlcRequestRowDto): string {
  const run = r.run as unknown as RunState;
  return run.product?.from === "code" ? t("plans.fromCode") : run.text;
}
/** An approved plan opens where its requests are sent; any other opens its own page, to read or to decide. */
export const planHref = (r: AidlcRequestRowDto) => r.plan?.approved && r.plan.requests
  ? `/aidlc/projects/${encodeURIComponent(r.projectId)}` : withFrom(`/aidlc/requests/${encodeURIComponent(r.id)}`, "plans");

/** Why this project can't get a plan now, in words; null when it can. */
export function planBlock(t: T, p: AidlcProductDto): string | null {
  if (p.why === "going") return t("plans.why.going", { n: p.plan?.number ?? "" });
  if (p.why === "made") return t("plans.why.made");
  if (p.why === "started") return t("product.started");
  return p.agentsOff.length ? t("product.agentsOff", { names: p.agentsOff.map((a) => t.actor(a)).join(" & ") }) : null;
}
