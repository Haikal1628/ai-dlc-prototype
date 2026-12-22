import type { HomeSummary } from "@starterkit/shared/aidlc/home";
import type { T } from "./i18n";
import type { OfficeScene } from "./office-model";
import { usdText } from "./run-page";

/**
 * The big screen on the office wall (PRD §12.12.7a "Dashboard dinding"): today's summary with the same numbers as Home
 * (working now, waiting for a person, finished today, spent today against the daily cap), and the focused request's
 * stage on six steps with its cost against the run's cap (v2 mockup, PRD 0.64). Words only; office/dash.ts draws them.
 */
export interface Dash {
  title: string; sub: string;
  tiles: { label: string; value: string; of?: string; part?: number }[];
  /** Why the tiles are missing (Home not loaded or not allowed), or null. */
  note: string | null;
  request: string; project: string;
  steps: string[];
  /** The step the request is on (0 to 5), 6 once live, null while parked or once stopped for good. */
  step: number | null;
  line: string;
  cost: { text: string; over: boolean };
}

type Stage = OfficeScene["stage"];
const STEP: Record<Stage, number | null> = {
  arrival: 0, gather: 0, planning: 1, g1: 2, build: 3, ci: 3, qa: 3, verified: 3, g2: 4, merge: 5, done: 6, parked: null, ended: null, rest: null,
};
const LINE: Record<Stage, string> = {
  arrival: "sorting", gather: "sorting", planning: "working", g1: "g1", build: "working", ci: "working", qa: "working",
  verified: "working", g2: "g2", merge: "merge", done: "done", parked: "parked", ended: "ended", rest: "rest",
};

/** What the screen reads of Home (the summary or its DTO, the same shape). */
export type DashHome = { tiles: Pick<HomeSummary["tiles"], "runningByStage" | "waitingOnPeople">; runs: Pick<HomeSummary["runs"], "ended" | "spentUsd" | "capUsd"> };

export function dashOf(t: T, home: DashHome | null, run: { title: string; project: string; stage: Stage; cost: { spentUsd: number; capUsd: number } }): Dash {
  const tiles: Dash["tiles"] = [];
  if (home) {
    const working = Object.values(home.tiles.runningByStage).reduce((n, x) => n + (x ?? 0), 0);
    const { spentUsd, capUsd } = home.runs;
    tiles.push(
      { label: t("office.dash.working"), value: String(working) },
      { label: t("office.dash.waiting"), value: String(home.tiles.waitingOnPeople) },
      { label: t("office.dash.finished"), value: String(home.runs.ended) },
      {
        label: t("office.dash.spent"), value: spentUsd === null ? "-" : usdText(spentUsd),
        ...(capUsd !== null && spentUsd !== null ? { of: t("office.dash.of", { cap: usdText(capUsd) }), part: Math.round(Math.min(1, capUsd > 0 ? spentUsd / capUsd : 0) * 100) / 100 } : {}),
      },
    );
  }
  const over = run.cost.capUsd > 0 && run.cost.spentUsd > run.cost.capUsd;
  const money = { cost: usdText(run.cost.spentUsd), cap: usdText(run.cost.capUsd) };
  return {
    title: t("office.dash.title"), sub: run.project, tiles, note: home ? null : t("office.dash.none"),
    request: run.title, project: run.project,
    steps: [0, 1, 2, 3, 4, 5].map((i) => t(`office.dash.step.${i as 0}`)),
    step: STEP[run.stage], line: t(`office.dash.line.${LINE[run.stage] as "working"}`),
    cost: { text: t(over ? "office.dash.costOver" : "office.dash.cost", money), over },
  };
}
