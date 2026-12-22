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

/**
 * Who decides a request (PRD 1.09, 4.3): the requester decides their own plan (full path only) and finished work, and the
 * project's other Product Owners or an Admin are the backup (`you`, `owners`). A Member whose "Can approve own requests"
 * is off (PRD 1.18) does not: a Product Owner (or an Admin) decides. A Product Owner and the app's Admin always decide
 * their own. `members`: the names the page has (the first page of the project's members); `perms`: the Members' two
 * permissions found (no row: on).
 */
export function whoDecides(i: {
  members: readonly { userId: string; name: string; roles: readonly string[] }[]; perms: readonly { userId: string; canApproveOwn: boolean }[];
  viewer: string; appAdmin: boolean; path: Triage["path"];
}): { you: boolean; plan: boolean; owners: string[] } {
  const isOwner = (m: { roles: readonly string[] }) => projectRolesOf(m.roles).includes("Owner");
  const owner = i.members.some((m) => m.userId === i.viewer && isOwner(m));
  const you = i.appAdmin || owner || i.perms.find((p) => p.userId === i.viewer)?.canApproveOwn !== false;
  return { you, plan: i.path === "full", owners: i.members.filter((m) => m.userId !== i.viewer && isOwner(m)).map((m) => m.name) };
}

/** The project the page shows, else the top bar's pick, else the viewer's only one; null leaves the field to fill. */
export function defaultProject(allowed: readonly string[], page: string | null, picked: string | null): string | null {
  for (const id of [page, picked]) if (id && allowed.includes(id)) return id;
  return allowed.length === 1 ? allowed[0]! : null;
}


