import type { WaitStep } from "@starterkit/shared/aidlc/admin-results";
import type { AdminResultsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { formatNumber, formatPercent } from "@starterkit/ui/lib/format";
import type { T } from "../i18n";
import { usdText } from "../usd";

type M = AdminResultsDto["total"];
export const RESULT_CARDS = ["vdr", "cvd", "pass3", "falsePass", "wait"] as const;
export type ResultCard = (typeof RESULT_CARDS)[number];
/** One question card: the number (null: not measured yet), the line under it and the metric's code for the tooltip. */
export type CardView = { key: ResultCard; question: string; value: string | null; caption: string; code: string };

/** A step of "Where requests wait longest"; the release decision by its name everywhere else in the app (Home, the Decision card). */
export const stepName = (t: T, s: WaitStep): string => (s === "releaseApproval" ? t("home4.kind.g3") : t(`admin.step.${s}`));

const of = (t: T, x: number, y: number) => t("admin.of", { x: formatNumber(x), y: formatNumber(y) });
/** Whole minutes; a wait under one reads "under 1 min", never 0. */
const minutes = (t: T, n: number) => (n < 1 ? t("admin.underMinute") : t("admin.minutes", { n: formatNumber(Math.round(n)) }));

/**
 * Insights / Results (Q9, PRD "Area admin"): the five decision metrics as five questions, counts written "X of Y", never
 * a percentage; a metric with nothing to measure says so in words instead of a zero.
 */
export function resultCards(t: T, m: M): CardView[] {
  const card = (key: ResultCard, value: string | null, caption: string): CardView =>
    ({ key, question: t(`admin.q.${key}`), value, caption: value === null ? t(`admin.q.${key}.none`) : caption, code: t(`admin.q.${key}.code`) });
  return [
    card("vdr", m.settled > 0 ? of(t, m.delivered, m.settled) : null, t("admin.q.vdr.caption")),
    card("cvd", m.cvd !== null ? usdText(m.cvd) : null, t(m.costLowerBound ? "admin.q.cvd.lowerBound" : "admin.q.cvd.caption")),
    card("pass3", m.pass3.tasks > 0 ? of(t, m.pass3.passed, m.pass3.tasks) : null, t("admin.q.pass3.caption")),
    card("falsePass", m.falsePass.labelled > 0 ? of(t, m.falsePass.missed, m.falsePass.labelled) : null, t("admin.q.falsePass.caption")),
    card("wait", m.waitMinutes !== null ? minutes(t, m.waitMinutes) : null, t("admin.q.wait.caption")),
  ];
}

export const GOALS = ["asIs", "oneRound", "cost", "oneTry", "allTries", "missed", "wrongFail", "wait"] as const;
export type Goal = (typeof GOALS)[number];
/** `early`: too few results to judge it, or a cost that is only a floor. `notSet`: the team hasn't chosen the number yet. */
export type GoalState = "reached" | "notReached" | "early" | "notMeasured" | "notSet";
export type GoalRow = { key: Goal; name: string; state: GoalState; text: string };

/** PRD §11.1 (Alvien, 19 Dec 2026). A share is kept as "x of y" and compared by multiplying, so no rounding decides it. */
const AT_LEAST = { asIs: [6, 10], oneRound: [8, 10], oneTry: [7, 10], allTries: [7, 20] } as const;
const MISSED_AT_MOST = [1, 20] as const;
const COST_AT_MOST = 13;
/** Judged from this many results on, so that one request never decides a goal; a share of 1 in 20 needs its 20. */
const ENOUGH = 10;

/** The goals of the trial beside the range's own numbers: what the team decided, how far it is, and whether that is enough. */
export function goalRows(t: T, m: M): GoalRow[] {
  const row = (key: Goal, state: GoalState, now: string | null): GoalRow =>
    ({ key, name: t(`admin.goals.${key}`), state, text: `${t(`admin.goals.${key}.goal`)}${now === null ? "" : ` ${now}`}` });
  const soFar = (value: string | null) => (value === null ? t("admin.goals.none") : t("admin.goals.now", { value }));
  const share = (key: keyof typeof AT_LEAST, x: number, y: number, counted: number) => {
    const [a, b] = AT_LEAST[key];
    return row(key, counted < ENOUGH ? "early" : x * b >= a * y ? "reached" : "notReached", soFar(y > 0 ? of(t, x, y) : null));
  };
  const over = m.cvd !== null && m.cvd > COST_AT_MOST;
  const cost: GoalState = m.delivered < ENOUGH || (m.costLowerBound && !over) ? "early" : over ? "notReached" : "reached";
  const { missed, labelled } = m.falsePass;
  const tries = 3 * m.pass3.tasks;
  return [
    share("asIs", m.approved.asIs, m.settled, m.settled),
    share("oneRound", m.approved.oneRound, m.settled, m.settled),
    row("cost", cost, m.cvd !== null && m.costLowerBound ? t("admin.goals.nowFloor", { value: usdText(m.cvd) }) : soFar(m.cvd !== null ? usdText(m.cvd) : null)),
    share("oneTry", m.pass3.triesPassed, tries, m.pass3.tasks),
    share("allTries", m.pass3.passed, m.pass3.tasks, m.pass3.tasks),
    row("missed", labelled < MISSED_AT_MOST[1] ? "early" : missed * MISSED_AT_MOST[1] <= MISSED_AT_MOST[0] * labelled ? "reached" : "notReached", soFar(labelled > 0 ? of(t, missed, labelled) : null)),
    row("wrongFail", "notMeasured", null),
    row("wait", "notSet", soFar(m.waitMinutes !== null ? minutes(t, m.waitMinutes) : null)),
  ];
}

export type ProjectRow = {
  id: string; name: string; requests: string; made: string; cost: string; wait: string;
  longest: { label: string; share: number; shareText: string } | null;
};

/** The "By project" table: one row per project with requests in the range; an empty measure reads "None yet". */
export function projectRows(t: T, rows: AdminResultsDto["byProject"]): ProjectRow[] {
  const dash = t("admin.dash");
  return rows.map((r) => ({
    id: r.projectId, name: r.name,
    requests: r.runs === 1 ? t("admin.requestOne") : t("admin.requests", { n: formatNumber(r.runs) }),
    made: r.settled > 0 ? of(t, r.delivered, r.settled) : dash,
    cost: r.cvd !== null ? usdText(r.cvd) : dash,
    wait: r.waitMinutes !== null ? minutes(t, r.waitMinutes) : dash,
    longest: r.waitLongest ? { label: stepName(t, r.waitLongest.step), share: r.waitLongest.share, shareText: t("admin.share", { p: formatPercent(r.waitLongest.share) }) } : null,
  }));
}

export const PROOF_LAYERS = ["L1", "L2", "L3", "L4"] as const;
export type ProofLayer = (typeof PROOF_LAYERS)[number];
/** One proof layer (PRD §11.2): its name, whether the app records it, and one sentence: what it holds, or what it needs. */
/** `empty`: recorded in the app, but nothing in this range (a neutral dot, never the green "Recorded"). */
export type ProofState = "recorded" | "empty" | "notRecorded";
export type ProofRow = { key: ProofLayer; name: string; state: ProofState; text: string };

/**
 * The four proof layers (PRD §11.2, Q39, F-B5): only L4, the live pilot, is in the app (live runs, never a recorded or
 * simulated one); L1 to L3 come from outside it, so they say what they need instead of a number that was never measured.
 */
export function proofRows(t: T, live: AdminResultsDto["livePilot"]): ProofRow[] {
  const row = (key: ProofLayer, state: ProofState, text: string): ProofRow => ({ key, name: t(`admin.proof.${key}`), state, text });
  const l4 = live.runs === 0 ? t("admin.proof.L4.none") : t("admin.proof.L4.text", {
    runs: live.runs === 1 ? t("admin.requestOne") : t("admin.requests", { n: formatNumber(live.runs) }),
    added: formatNumber(live.delivered), stopped: formatNumber(live.settled - live.delivered), open: formatNumber(live.runs - live.settled),
  });
  const gap = (key: Exclude<ProofLayer, "L4">) => row(key, "notRecorded", t(`admin.proof.${key}.needs`));
  return [gap("L1"), gap("L2"), gap("L3"), row("L4", live.runs ? "recorded" : "empty", l4)];
}
