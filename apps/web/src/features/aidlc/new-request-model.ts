import type { Triage } from "@starterkit/shared/aidlc/run";
import { projectRolesOf } from "@starterkit/shared/aidlc/space-roles";

/**
 * New request (PRD 12.4 "Request baru (modal)", decision 0.25), pure: the title proposed from the text, the kind read from
 * the rubric (never asked; read-only until Alvien rules on letting the requester raise it), the steps of the path, who
 * decides, and the project the modal opens on.
 */
export const TITLE_MAX = 120;

/** The text's first sentence (or line), without a closing full stop, at most 120 characters cut at a word. */
export function titleFrom(text: string): string {
  const first = (text.trim().split(/\r?\n/)[0] ?? "").trim();
  const sentence = (first.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? first).replace(/\.$/, "").trim();
  if (sentence.length <= TITLE_MAX) return sentence;
  const cut = sentence.slice(0, TITLE_MAX + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : sentence.slice(0, TITLE_MAX)).replace(/[\s,;:.-]+$/, "");
}

export type ReadAs = "highRisk" | "feature" | "small" | "bug" | "unclear";

/** The kind in plain words, from the rubric rule that decided the path (layer 1, run.ts `triage`). */
export function readAs(t: Triage): ReadAs {
  if (t.rule.startsWith("High-risk category")) return "highRisk";
  if (t.rule.startsWith("A new feature")) return "feature";
  if (t.rule.startsWith("Small change")) return "small";
  if (/^(Small bug fix|A bug without)/.test(t.rule)) return "bug";
  return "unclear";
}

export type Step = "plan" | "planCheck" | "build" | "checks" | "finalCheck";
/** The steps a request takes: the full path writes and checks a plan first (G1); both end at the final check (G2). */
export const steps = (path: Triage["path"]): Step[] => (path === "full" ? ["plan", "planCheck", "build", "checks", "finalCheck"] : ["build", "checks", "finalCheck"]);

/** Product Owners check the plan (full path only), Tech Leads (Approvers) the finished work; the requester decides neither. */
export function deciders(members: readonly { userId: string; name: string; roles: readonly string[] }[], viewer: string, path: Triage["path"]) {
  const holding = (role: string) => members.filter((m) => m.userId !== viewer && projectRolesOf(m.roles).includes(role as never)).map((m) => m.name);
  return { plan: path === "full" ? holding("Owner") : [], final: holding("Approver") };
}

/** The project the page shows, else the top bar's pick, else the viewer's only one; null leaves the field to fill. */
export function defaultProject(allowed: readonly string[], page: string | null, picked: string | null): string | null {
  for (const id of [page, picked]) if (id && allowed.includes(id)) return id;
  return allowed.length === 1 ? allowed[0]! : null;
}

/** Who may send a request to a project (the API's rule, 0009e51, PRD 4.3): its Requester, Product Owner or Admin. */
export const canRequest = (roles: readonly string[]) => roles.includes("Requester") || roles.includes("Owner") || roles.includes("Admin");
