/**
 * The way back from a detail page (Alvien, 18 Dec 2026, via design): the list the page came from, named by `?from=` on
 * the link that opened it, else the page's own list (a request: Requests; its G1 and G2 pages: Decisions; a project:
 * Projects; a security check: Security). Only these six lists, at fixed addresses: `from` picks one, it is never an address. A list page has no back.
 */
export type BackList = "requests" | "plans" | "security" | "decisions" | "projects" | "home";
export const BACK_PATH: Record<BackList, string> = { requests: "/aidlc/requests", plans: "/aidlc/plans", security: "/aidlc/security", decisions: "/aidlc/decisions", projects: "/aidlc/projects", home: "/aidlc" };

const ID = "[0-9a-f-]{36}";
const OWN: [RegExp, BackList][] = [
  [new RegExp(`^/aidlc/requests/${ID}/g[12]$`, "i"), "decisions"],
  [new RegExp(`^/aidlc/requests/${ID}$`, "i"), "requests"],
  [new RegExp(`^/aidlc/projects/${ID}$`, "i"), "projects"],
  [new RegExp(`^/aidlc/security/${ID}$`, "i"), "security"],
];
const isList = (x: string | null): x is BackList => x !== null && Object.hasOwn(BACK_PATH, x);

export function backList(path: string, from: string | null): BackList | null {
  const own = OWN.find(([re]) => re.test(path))?.[1];
  if (!own) return null;
  return isList(from) ? from : own;
}

/** A link to a detail page that says which list it is opened from. */
export function withFrom(href: string, from: BackList): string {
  const [base, hash] = href.split("#") as [string, string | undefined];
  return `${base}${base.includes("?") ? "&" : "?"}from=${from}${hash !== undefined ? `#${hash}` : ""}`;
}

/** The path the sidebar marks (design, 18 Dec 2026): a detail page opened from a list marks that list, so it agrees with the back link. */
export function navPath(path: string, from: string | null): string {
  return isList(from) && backList(path, from) ? BACK_PATH[from] : path;
}
