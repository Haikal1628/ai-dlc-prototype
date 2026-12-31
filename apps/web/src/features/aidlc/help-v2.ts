import type { T } from "./i18n";
import type { HelpRole } from "./help-open";

export { helpRole, opensHelp, type HelpRole } from "./help-open";

/**
 * Help v2 (PRD 12 "Help v2", mockup `.superpowers/scratch/review/help-v2.html`): the side panel's content. Questions for
 * the open page then the five asked most, the eight lay steps of PRD 12.5 with whose step each is, the words (plain word
 * first, technical name after), and one search over all three. Who decides follows PRD 0.78: the requester decides
 * their own plan approval, final approval and release approval, a project's Product Owners and Admins can too
 * (kontrak-agent-0.79.md §1).
 */
export type HelpPage = "home" | "decisions" | "decision" | "requests" | "request" | "plans" | "security" | "projects";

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
  if (p === "/aidlc/plans") return "plans";
  if (/^\/aidlc\/security(\/[^/]+)?$/.test(p)) return "security";
  if (p === "/aidlc/projects") return "projects";
  return null;
}

/** One coach note of Show me: the control it points at (its `data-help` anchor) and two lines. */
export interface ShowMeStep { anchor: string; title: string; text: string }
export interface HelpQuestion { key: string; question: string; answer: string; showMe: ShowMeStep[] }

const PAGE_QUESTIONS: Record<HelpPage, readonly { key: string; showMe?: readonly string[] }[]> = {
  home: [{ key: "home.needs" }, { key: "home.running" }],
  decisions: [{ key: "decisions.waiting" }, { key: "often.who" }],
  decision: [{ key: "decision.deciding", showMe: ["decide-approve", "decide-changes", "decide-reject"] }, { key: "decision.notSure" }, { key: "decision.after" }],
  requests: [{ key: "often.change", showMe: ["new-request"] }, { key: "requests.states" }],
  request: [{ key: "request.now", showMe: ["see-work"] }, { key: "request.log", showMe: ["system-steps"] }, { key: "request.long" }],
  plans: [{ key: "plans.what" }, { key: "plans.after" }],
  security: [{ key: "security.what" }, { key: "security.fix" }, { key: "security.clean" }],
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
    // A question the page already asks (the twins merged, Q48) is not asked again under "Often asked".
    often: OFTEN_ASKED.filter((k) => !page || !PAGE_QUESTIONS[page].some((q) => q.key === `often.${k}`)).map((k) => question(t, `often.${k}`)),
  };
}

export const HELP_STEPS = ["request", "plan", "planApproval", "build", "finalApproval", "testServer", "releaseApproval", "live"] as const;
export type HelpStep = (typeof HELP_STEPS)[number];
type Doer = "anyone" | "ai" | "decide" | "auto";
const DOER: Record<HelpStep, Doer> = {
  request: "anyone", plan: "ai", planApproval: "decide", build: "ai", finalApproval: "decide", testServer: "auto", releaseApproval: "decide", live: "auto",
};
const ROLE_KEY: Record<HelpRole, "admin" | "owner" | "member"> = { Admin: "admin", Owner: "owner", Member: "member" };

/** The eight steps with one sentence and who does or decides each; `mine`: the viewer's own (shown bold). */
export function helpSteps(t: T, role: HelpRole): { key: HelpStep; name: string; text: string; who: string; mine: boolean }[] {
  return HELP_STEPS.map((key) => {
    const d = DOER[key];
    const mine = d === "anyone" || d === "decide";
    const who = d === "decide" ? t(`hstep.who.${d}.${ROLE_KEY[role]}` as never) : t(`hstep.who.${d}` as never);
    return { key, name: t(`hstep.${key}.name` as never), text: t(`hstep.${key}.text` as never), who, mine };
  });
}

/** Checking security and fixing what it finds (PRD 19.9), step by step: all of them are the reader's own. */
export const SECURITY_STEPS = ["choose", "check", "read", "pick", "plan", "result"] as const;
export function securitySteps(t: T): { key: string; name: string; text: string; who: null; mine: true }[] {
  return SECURITY_STEPS.map((key) => ({ key: `security.${key}`, name: t(`hstep.security.${key}.name` as never), text: t(`hstep.security.${key}.text` as never), who: null, mine: true }));
}

const WORDS = ["planApproval", "finalApproval", "releaseApproval", "paused", "review", "verifiedPr", "weakSpot", "leakedSecret", "riskyLibrary"] as const;
const TECH: Record<(typeof WORDS)[number], string> = {
  planApproval: "G1", finalApproval: "G2", releaseApproval: "G3", paused: "parked", review: "QA verdict", verifiedPr: "Verified PR",
  weakSpot: "SQL injection, XSS", leakedSecret: "secret", riskyLibrary: "CVE",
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
    security: securitySteps(t).filter((x) => has(x.name, x.text)),
    words: helpWords(t).filter((x) => has(x.word, x.tech, x.meaning)),
  };
}
