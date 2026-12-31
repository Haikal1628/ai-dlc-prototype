import { BRAND } from "@starterkit/shared/brand";
import { actorName } from "@starterkit/shared/aidlc/names";
import type { Actor } from "@starterkit/shared/aidlc/run";
import type { MessageKey, T } from "./i18n/core";
import type { HelpRole } from "./help-open";
import { GUIDES, QUESTIONS, WORDS, type GuideKey, type QuestionKey, type WordKey } from "./i18n/help-text";

export { helpRole, opensHelp, type HelpRole } from "./help-open";

/**
 * Help v2 (PRD 12 "Help v2", complete for a lay reader since 31 Dec 2026): questions for the open page then the ones asked
 * most; the guides, each a thing a person wants to do, step by step, the open page's first; the words (plain word first,
 * technical name after); and one search over all three. Who decides follows PRD 0.78: the requester decides their own plan
 * approval, final approval and release approval, a project's Product Owners and Admins can too (kontrak-agent-0.79.md §1).
 */
export type HelpPage = "home" | "decisions" | "decision" | "requests" | "request" | "plans" | "security" | "projects" | "project" | "people" | "insights" | "audit" | "settings";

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
  if (/^\/aidlc\/projects\/[^/]+$/.test(p)) return "project";
  if (p === "/users" || p === "/aidlc/admin/roles") return "people";
  if (p === "/aidlc/admin/metrics" || p === "/aidlc/admin/costs") return "insights";
  if (p === "/aidlc/admin/audit") return "audit";
  if (/^\/aidlc\/admin\/(policy|agents|kill-history)$/.test(p)) return "settings";
  return null;
}

/** A piece of Help's text; `label`: a button, menu or tab as the screen names it, shown in bold. */
export interface HelpPart { text: string; label: boolean }
/** Help's text in pieces: `{key}` as the screen says it, `{@Actor}` as the agent is called, `{app}` the product's name. */
export function helpParts(t: T, s: string): HelpPart[] {
  return s.split(/(\{@?[\w.]+\})/).filter(Boolean).map((x) => {
    const k = /^\{(@?)([\w.]+)\}$/.exec(x);
    if (!k) return { text: x, label: false };
    if (k[1]) return { text: actorName(k[2] as Actor, t.lang), label: false };
    return k[2] === "app" ? { text: BRAND.name, label: false } : { text: t(k[2] as never), label: true };
  });
}
export const helpText = (t: T, s: string) => helpParts(t, s).map((x) => x.text).join("");

/** One coach note of Show me: the control it points at (its `data-help` anchor) and two lines. */
export interface ShowMeStep { anchor: string; title: string; text: string }
export interface HelpQuestion { key: string; question: string; answer: string; parts: HelpPart[]; showMe: ShowMeStep[] }

const PAGE_QUESTIONS: Record<HelpPage, readonly { key: QuestionKey; showMe?: readonly string[] }[]> = {
  home: [{ key: "home.needs" }, { key: "home.running" }],
  decisions: [{ key: "decisions.waiting" }, { key: "often.who" }],
  decision: [{ key: "decision.deciding", showMe: ["decide-approve", "decide-changes", "decide-reject"] }, { key: "decision.notSure" }, { key: "decision.after" }],
  requests: [{ key: "often.change", showMe: ["new-request"] }, { key: "requests.states" }, { key: "requests.queue" }],
  request: [{ key: "request.now", showMe: ["see-work"] }, { key: "request.log", showMe: ["system-steps"] }, { key: "request.long" }],
  plans: [{ key: "plans.what" }, { key: "plans.after" }],
  security: [{ key: "security.what" }, { key: "security.fix" }, { key: "security.clean" }],
  projects: [{ key: "projects.what" }, { key: "projects.who" }],
  project: [{ key: "project.here" }, { key: "project.parts" }, { key: "project.blocked" }],
  people: [{ key: "people.roles" }, { key: "people.mail" }],
  insights: [{ key: "insights.what" }, { key: "insights.cost" }],
  audit: [{ key: "audit.what" }, { key: "audit.find" }],
  settings: [{ key: "settings.when" }, { key: "settings.agents" }],
};
export const OFTEN_ASKED = ["code", "change", "several", "close", "wrong", "safe", "paused", "undo", "cost", "who"] as const;

const question = (t: T, key: QuestionKey, showMe: readonly string[] = []): HelpQuestion => ({
  key, question: helpText(t, QUESTIONS[t.lang][key][0]), answer: helpText(t, QUESTIONS[t.lang][key][1]), parts: helpParts(t, QUESTIONS[t.lang][key][1]),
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

export interface HelpStepRow { key: string; name: string; text: string; parts?: HelpPart[]; who: string | null; mine: boolean }
export interface HelpGuide {
  key: GuideKey | "journey"; name: string; lead: string | null; steps: readonly HelpStepRow[]; note: string | null;
  /** The page the guide starts on, for "Open <page>". */
  link: { href: string; page: string } | null;
}
const GROUPS = {
  start: ["start", "journey"], work: ["request", "watch", "decide", "paused"], project: ["project", "plan", "people"], release: ["live", "github"], safety: ["security", "stop"],
} as const satisfies Record<string, readonly (GuideKey | "journey")[]>;
const LINK: Partial<Record<GuideKey, readonly [href: string, page: MessageKey]>> = {
  start: ["/aidlc", "nav.home"], request: ["/aidlc/requests", "nav.requests"], watch: ["/aidlc/requests", "nav.requests"], decide: ["/aidlc/decisions", "nav.decisions"],
  paused: ["/aidlc/decisions", "nav.decisions"], project: ["/aidlc/projects", "nav.projects"], plan: ["/aidlc/plans", "nav.plans"], people: ["/users", "nav.people"],
  live: ["/aidlc/decisions", "nav.decisions"], github: ["/aidlc/requests", "nav.requests"], security: ["/aidlc/security", "nav.security"],
};
const PAGE_GUIDE: Record<HelpPage, GuideKey | null> = {
  home: "start", decisions: "decide", decision: "decide", requests: "request", request: "watch", plans: "plan", security: "security", projects: "project", project: "request",
  people: "people", insights: null, audit: null, settings: "stop",
};

function guide(t: T, key: GuideKey | "journey", role: HelpRole): HelpGuide {
  if (key === "journey") return { key, name: t("h2.journey"), lead: t("h2.stepsLead"), steps: helpSteps(t, role), note: `${t("h2.yourSteps")}.`, link: null };
  const g = GUIDES[t.lang][key], to = LINK[key];
  return {
    key, name: helpText(t, g.name), lead: g.who ?? null, note: g.note ?? null,
    steps: g.steps.map(([name, text], i) => ({ key: `${key}.${i}`, name: helpText(t, name), text: helpText(t, text), parts: helpParts(t, text), who: null, mine: true })),
    // People and access opens for Admins only.
    link: to && (key !== "people" || role === "Admin") ? { href: to[0], page: t(to[1] as never) } : null,
  };
}
/** The open page's guide first, then every other one under what it is about. */
export function helpGuides(t: T, role: HelpRole, page: HelpPage | null): { page: HelpGuide | null; groups: { key: keyof typeof GROUPS; label: string; guides: HelpGuide[] }[] } {
  const here = page && PAGE_GUIDE[page];
  return {
    page: here ? guide(t, here, role) : null,
    groups: (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((key) => ({ key, label: t(`h2.group.${key}` as never), guides: GROUPS[key].filter((k) => k !== here).map((k) => guide(t, k, role)) }))
      .filter((g) => g.guides.length > 0),
  };
}

const APPROVALS = ["planApproval", "finalApproval", "releaseApproval", "paused", "review", "verifiedPr"] as const;
const TEAM = ["Planner", "Architect", "Designer", "Builder", "QA", "Security"] as const satisfies readonly Actor[];
const TECH: Partial<Record<(typeof APPROVALS)[number] | WordKey, string>> = {
  planApproval: "G1", finalApproval: "G2", releaseApproval: "G3", paused: "parked", review: "QA verdict", verifiedPr: "Verified PR",
  request: "run", repository: "repository", main: "main", push: "push", testServer: "staging", live: "production", rollback: "rollback",
  weakSpot: "SQL injection, XSS", leakedSecret: "secret", riskyLibrary: "CVE",
};
export interface HelpWord { key: string; word: string; tech: string | null; meaning: string }
/** The words by what they are about: plain word first, the technical name (when there is one) after it in grey. */
export function helpWordGroups(t: T): { key: string; label: string; words: HelpWord[] }[] {
  const plain = (keys: readonly WordKey[]) => keys.map((key) => ({ key, word: WORDS[t.lang][key][0], tech: TECH[key] ?? null, meaning: WORDS[t.lang][key][1] }));
  const groups: [string, HelpWord[]][] = [
    ["basics", plain(["project", "request", "agent", "part", "plan"])],
    ["approvals", APPROVALS.map((key) => ({ key, word: t(`hword.${key}.word` as never), tech: TECH[key] ?? null, meaning: t(`hword.${key}.meaning` as never) }))],
    ["release", plain(["repository", "main", "push", "testServer", "live", "rollback"])],
    ["security", plain(["weakSpot", "leakedSecret", "riskyLibrary"])],
    ["team", TEAM.map((a) => ({ key: a, word: actorName(a, t.lang), tech: null, meaning: t(`admin.agents.does.${a}` as never) }))],
  ];
  return groups.map(([key, words]) => ({ key, label: t(`h2.words.${key}` as never), words }));
}
export const helpWords = (t: T): HelpWord[] => helpWordGroups(t).flatMap((g) => g.words);

/** One search over questions, guides and words, case ignored; a blank search finds nothing. */
export function helpSearch(t: T, page: HelpPage | null, role: HelpRole, q: string) {
  const s = q.trim().toLowerCase();
  const has = (...xs: (string | null)[]) => s.length > 0 && xs.some((x) => x?.toLowerCase().includes(s));
  const qs = helpQuestions(t, page), gs = helpGuides(t, role, null).groups.flatMap((g) => g.guides);
  // Every page's questions, the open page's first: a reader searches from wherever they are.
  const all = [...qs.page, ...qs.often, ...(Object.keys(PAGE_QUESTIONS) as HelpPage[]).filter((p) => p !== page).flatMap((p) => helpQuestions(t, p).page)];
  return {
    questions: all.filter((x, i) => all.findIndex((y) => y.question === x.question) === i && has(x.question, x.answer)),
    guides: gs.filter((g) => has(g.name, g.note, ...g.steps.flatMap((x) => [x.name, x.text]))),
    words: helpWords(t).filter((x) => has(x.word, x.tech, x.meaning)),
  };
}
