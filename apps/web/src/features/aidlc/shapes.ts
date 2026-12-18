import type { Section } from "@/components/route-skeleton";

// Loading shapes of the AI-DLC screens: imported by each route's loading.tsx and by the screen itself (LoadingShape), kept
// apart so a loading.tsx never pulls a screen's code into the route's first load. Heights at the 1440 px reference.

/** /aidlc: the header, the tiles, Needs your action and Your projects. */
export const AIDLC_HOME_SHAPE: readonly Section[] = [{ kind: "header", h: 50 }, { kind: "kpi", h: 110, count: 3 }, { kind: "panels", panels: [[12, 220]] }, { kind: "panels", panels: [[12, 160]] }];
/** /aidlc/requests/[id]: the header, the KPI strip, the decision card, the flow and the activity. */
export const AIDLC_RUN_SHAPE: readonly Section[] = [{ kind: "header", h: 70 }, { kind: "kpi", h: 64, count: 4 }, { kind: "panels", panels: [[12, 260]] }, { kind: "panels", panels: [[12, 320]] }, { kind: "panels", panels: [[12, 240]] }];
/** /aidlc/projects: the header and the project cards. */
export const AIDLC_PROJECTS_SHAPE: readonly Section[] = [{ kind: "header", h: 50 }, { kind: "panels", panels: [[12, 160]] }];
/** /aidlc/projects/[id]: the header, the tabs and the runs table. */
export const AIDLC_PROJECT_SHAPE: readonly Section[] = [{ kind: "header", h: 70 }, { kind: "panels", panels: [[12, 40]] }, { kind: "panels", panels: [[12, 420]] }];
