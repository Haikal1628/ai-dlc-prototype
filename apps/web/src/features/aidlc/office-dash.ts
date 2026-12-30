import type { HomeSummary } from "@starterkit/shared/aidlc/home";
import type { PlainStepKey } from "@starterkit/shared/aidlc/plain";
import type { T } from "./i18n";
import type { OfficeScene } from "./office-model";
import { asksLine, heldWord } from "./office-nav";
import { usdText } from "./run-page";

/**
 * The big screen on the office wall (PRD §12.12.7a "Dashboard dinding"): today's summary with the same numbers as Home
 * (working now, waiting for a person, finished today, spent today), and the focused request's stage on the request page's own six steps with
 * what it has cost (v2 mockup; no cap since PRD 1.27). Words only; office/dash.ts draws them.
 */
export interface Dash {
  title: string; sub: string;
  tiles: { label: string; value: string }[];
  /** Why the tiles are missing (Home not loaded or not allowed), or null. */
  note: string | null;
  request: string; project: string;
  steps: string[];
  /** The step the request is on (0 to 5), 6 once added to the app, null while parked or once stopped for good. */
  step: number | null;
  line: string;
  cost: string;
}

/** PLAIN_STEPS, held equal by the test: importing the list would pull the page's plain words into the office's own file (bundle budget). */
export const DASH_STEPS = ["request", "plan", "planApproval", "build", "finalApproval", "added"] as const satisfies readonly PlainStepKey[];

type Stage = OfficeScene["stage"];
const STEP: Record<Stage, number | null> = {
  arrival: 0, gather: 0, planning: 1, g1: 2, build: 3, ci: 3, qa: 3, verified: 3, g2: 4, merge: 5, done: 6, parked: null, ended: null, rest: null,
};
const LINE: Record<Stage, string> = {
  arrival: "sorting", gather: "sorting", planning: "working", g1: "g1", build: "working", ci: "working", qa: "working",
  verified: "working", g2: "g2", merge: "merge", done: "done", parked: "parked", ended: "ended", rest: "rest",
};

/** What the screen reads of Home (the summary or its DTO, the same shape). */
export type DashHome = { tiles: Pick<HomeSummary["tiles"], "runningByStage" | "waitingOnPeople">; runs: Pick<HomeSummary["runs"], "ended" | "spentUsd"> };

export function dashOf(t: T, home: DashHome | null, run: Pick<OfficeScene, "stage" | "held" | "asks" | "added"> & { turn?: OfficeScene["turn"]; title: string; project: string; cost: { spentUsd: number } }): Dash {
  const tiles: Dash["tiles"] = [];
  if (home) {
    const working = Object.values(home.tiles.runningByStage).reduce((n, x) => n + (x ?? 0), 0);
    const { spentUsd } = home.runs;
    tiles.push(
      { label: t("office.dash.working"), value: String(working) },
      { label: t("office.dash.waiting"), value: String(home.tiles.waitingOnPeople) },
      { label: t("office.dash.finished"), value: String(home.runs.ended) },
      { label: t("office.dash.spent"), value: spentUsd === null ? "-" : usdText(spentUsd) },
    );
  }
  return {
    title: t("office.dash.title"), sub: run.project, tiles, note: home ? null : t("office.dash.none"),
    request: run.title, project: run.project,
    steps: DASH_STEPS.map((s) => t(`plain.step.${s}`)),
    step: run.added ? DASH_STEPS.length : STEP[run.stage], line: run.held ? heldWord(t, run.held) : asksLine(t, run) ?? t(`office.dash.line.${LINE[run.stage] as "working"}`),
    cost: t("office.dash.cost", { cost: usdText(run.cost.spentUsd) }),
  };
}
