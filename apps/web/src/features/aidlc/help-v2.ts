import type { T } from "./i18n";

/**
 * Help v2 (PRD 12 "Help v2", mockup `.superpowers/scratch/review/help-v2.html`): the side panel's content. Questions for
 * the open page then the five asked most, the eight lay steps of PRD 12.5 with whose step each is, the words (plain word
 * first, technical name after), and one search over all three. Who decides follows PRD 0.78: the requester decides
 * their own plan and final approval, a project's Product Owners and Admins can too; the release is a Product Owner's or
 * an Admin's (kontrak-g3.md).
 */
export type HelpPage = "home" | "decisions" | "decision" | "requests" | "request" | "projects";
/** The viewer's role in the open project as Help names it (PRD 0.43: Admin, Product Owner, Member). */
export type HelpRole = "Admin" | "Owner" | "Member";

/**
 * The AI-DLC page a path is, for "On this page"; null where Help has no page questions. A request's page showing its
 * decision card (`decision`) asks the card's questions.
 */
export function helpPage(path: string, on: { decision?: boolean } = {}): HelpPage | null {
  const p = path.replace(/\/+$/, "");
  if (p === "/aidlc") return "home";
  if (p === "/aidlc/decisions") return "decisions";
  if (p === "/aidlc/requests") return "requests";
  if (/^\/aidlc\/requests\/[^/]+$/.test(p)) return on.decision ? "decision" : "request";
  if (p === "/aidlc/projects") return "projects";
  return null;
}

/** One coach note of Show me: the control it points at (its `data-help` anchor) and two lines. */
export interface ShowMeStep { anchor: string; title: string; text: string }
export interface HelpQuestion { key: string; question: string; answer: string; showMe: ShowMeStep[] }

const PAGE_QUESTIONS: Record<HelpPage, readonly { key: string; showMe?: readonly string[] }[]> = {
  home: [{ key: "home.needs" }, { key: "home.running" }],
  decisions: [{ key: "decisions.waiting" }, { key: "decisions.who" }],
  decision: [{ key: "decision.deciding", showMe: ["decide-approve", "decide-changes", "decide-reject"] }, { key: "decision.notSure" }, { key: "decision.after" }],
  requests: [{ key: "requests.send", showMe: ["new-request"] }, { key: "requests.states" }],
  request: [{ key: "request.now", showMe: ["see-work"] }, { key: "request.log", showMe: ["system-steps"] }, { key: "request.long" }],
  projects: [{ key: "projects.what" }, { key: "projects.who" }],
};
export const OFTEN_ASKED = ["change", "paused", "undo", "cost", "who"] as const;

const question = (t: T, key: string, showMe: readonly string[] = []): HelpQuestion => ({
  key: key.split(".").at(-1)!, question: t(`hq.${key}.q` as never), answer: t(`hq.${key}.a` as never),
  showMe: showMe.map((anchor) => ({ anchor, title: t(`hshow.${anchor}.title` as never), text: t(`hshow.${anchor}.text` as never) })),
});

/** "On this page" (two or three, with Show me where the answer names a control) and "Often asked". */
export function helpQuestions(t: T, page: HelpPage | null): { page: HelpQuestion[]; often: HelpQuestion[] } {
  return {
    page: page ? PAGE_QUESTIONS[page].map((q) => question(t, q.key, q.showMe)) : [],
    often: OFTEN_ASKED.map((k) => question(t, `often.${k}`)),
  };
}

export const HELP_STEPS = ["request", "plan", "planApproval", "build", "finalApproval", "testServer", "releaseApproval", "live"] as const;
export type HelpStep = (typeof HELP_STEPS)[number];
type Doer = "anyone" | "ai" | "decide" | "release" | "auto";
const DOER: Record<HelpStep, Doer> = {
  request: "anyone", plan: "ai", planApproval: "decide", build: "ai", finalApproval: "decide", testServer: "auto", releaseApproval: "release", live: "auto",
};
const ROLE_KEY: Record<HelpRole, "admin" | "owner" | "member"> = { Admin: "admin", Owner: "owner", Member: "member" };

/** The eight steps with one sentence and who does or decides each; `mine`: the viewer's own (shown bold). */
export function helpSteps(t: T, role: HelpRole): { key: HelpStep; name: string; text: string; who: string; mine: boolean }[] {
  return HELP_STEPS.map((key) => {
    const d = DOER[key];
    const mine = d === "anyone" || d === "decide" || (d === "release" && role !== "Member");
    const who = d === "decide" || d === "release" ? t(`hstep.who.${d}.${ROLE_KEY[role]}` as never) : t(`hstep.who.${d}` as never);
    return { key, name: t(`hstep.${key}.name` as never), text: t(`hstep.${key}.text` as never), who, mine };
  });
}

const WORDS = ["planApproval", "finalApproval", "releaseApproval", "paused", "review", "verifiedPr", "costCap"] as const;
const TECH: Record<(typeof WORDS)[number], string> = {
  planApproval: "G1", finalApproval: "G2", releaseApproval: "G3", paused: "parked", review: "QA verdict", verifiedPr: "Verified PR", costCap: "cost cap",
};
/** Plain word first, the technical name after it in grey. */
export function helpWords(t: T): { key: string; word: string; tech: string; meaning: string }[] {
  return WORDS.map((key) => ({ key, word: t(`hword.${key}.word` as never), tech: TECH[key], meaning: t(`hword.${key}.meaning` as never) }));
}

/** One search over questions, steps and words, case ignored; a blank search finds nothing. */
export function helpSearch(t: T, page: HelpPage | null, role: HelpRole, q: string) {
  const s = q.trim().toLowerCase();
  const has = (...xs: string[]) => s.length > 0 && xs.some((x) => x.toLowerCase().includes(s));
  const qs = helpQuestions(t, page);
  return {
    questions: [...qs.page, ...qs.often].filter((x) => has(x.question, x.answer)),
    steps: helpSteps(t, role).filter((x) => has(x.name, x.text)),
    words: helpWords(t).filter((x) => has(x.word, x.tech, x.meaning)),
  };
}

/** The ? key opens Help on any page (PRD Help v2), never while typing in a field or with a modifier held. */
export function opensHelp(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; tag: string; editable: boolean }): boolean {
  return e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.editable && !["INPUT", "TEXTAREA", "SELECT"].includes(e.tag);
}

/** The viewer's role as Help names it: in the picked project, else their highest anywhere; no Admin or Owner role is a Member. */
export function helpRole(projects: readonly { id: string; roles: readonly string[] }[], picked: string | null): HelpRole {
  const roles = new Set((picked ? projects.filter((p) => p.id === picked) : projects).flatMap((p) => p.roles));
  return roles.has("Admin") ? "Admin" : roles.has("Owner") ? "Owner" : "Member";
}
