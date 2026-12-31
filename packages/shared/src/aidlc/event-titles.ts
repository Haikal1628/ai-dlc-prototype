/**
 * Every event title the run rules (`run.ts`) and the engine write, as a key and an English template (design ruling on W1):
 * the event log keeps the English title; the web words a known one in the viewer's language from its key and parameters.
 * Each template matches whole titles only (anchored), and a parameter matches only its own kind of value, so a title
 * either is one of these or is shown as recorded (an older log's title, for one). `event-titles.test.ts` drives every
 * writer and fails on a title with no entry.
 */
const PARAM = {
  n: "\\d+", max: "\\d+", need: "\\d+",
  path: "light|full", risk: "High|Medium|Low", verdict: "PASS|FAIL|INCONCLUSIVE|BLOCKED",
  gate: "G1|G2|The question", applied: "G1|G2",
  command: ".+", file: ".+",
} as const;
export type TitleParam = keyof typeof PARAM;

export const EVENT_TITLES = {
  requestSent: "Request sent",
  requestSnapshot: "Request snapshot taken",
  triage: "Triage: {path} path, risk {risk}",
  blockingQuestion: "Blocking question for the Owner",
  questionAnswered: "Question answered",
  defaultAnswer: "Non-blocking question answered by default",
  planReady: "Goal Baseline, spec and acceptance tests ready",
  replanReady: "Replan ready",
  waitingG1: "Waiting for G1",
  lockedTestsNamed: "Locked tests named in the plan",
  planCheckApprove: "Plan check: approve suggested",
  planCheckChange: "Plan check: change suggested",
  planCheckNone: "Plan check gave no suggestion",
  g1Approved: "G1 approved",
  g1Change: "G1: changes requested",
  g1Rejected: "G1 rejected",
  codePushed: "Code and self-tests pushed (effort medium)",
  fixPushed: "Fix pushed (effort high)",
  // at an effort an Admin chose, which stands on the event (PRD 19.7)
  codePushedAt: "Code and self-tests pushed",
  fixPushedAt: "Fix pushed",
  ciGreen: "CI green",
  ciUntried: "CI green, app not tried",
  // an app whose tools are not on this computer, and a person who has it checked once they are
  stillUntried: "App still not tried",
  checkedAgain: "App checked again",
  appTried: "App tried",
  notReleased: "Not released",
  ciFailed: "CI failed ({n}/{max})",
  ciFailedN: "CI failed ({n})",
  retryHigh: "Retry at high effort",
  retryAgain: "The Software Engineer tries again",
  qaVerdict: "QA verdict: {verdict}",
  // the agents get past a standstill in QA by themselves (PRD 19.1)
  evidenceAsked: "Evidence asked for",
  evidenceShort: "Evidence still not enough",
  qaAgain: "QA judges again",
  causeAsked: "Root cause asked for",
  causeFound: "Root cause found",
  anotherWay: "Another way asked for",
  // a request made from a security report looks at its findings once more when the code went on (PRD 19.9)
  findingsAgain: "Findings looked at again",
  rework: "Rework {n}/{max}",
  replan: "Replan {n}/{max}",
  reworkOpen: "Rework {n}",
  replanOpen: "Replan {n}",
  waitingG2: "Verified PR: waiting for G2",
  g2Approved: "G2 approved",
  g2Rework: "G2: rework requested",
  g2ReworkN: "G2: rework requested ({n}/{max})",
  g2ReworkOpen: "G2: rework requested ({n})",
  g2Rejected: "G2 rejected",
  escalated: "{gate} escalated",
  runParked: "Run parked",
  budgetReached: "Budget limit reached",
  costOverCap: "Over the cost cap",
  repoMissing: "Repository not found",
  liveOff: "Live mode not available",
  projectNotLive: "Project not live",
  stepFailed: "Step could not be finished",
  killSwitchOn: "Kill switch is on",
  changeRefused: "Change refused",
  gateFailed: "Gate failed",
  stepCostStopped: "Step stopped at its cost limit",
  stepUnanswered: "Step ended without an answer",
  // areas (engine contract 0.79 section 3)
  areaMissing: "Area not found",
  sharedTouched: "Touches shared code",
  planAlsoChanges: "Plan changes another part",
  outsideArea: "Change outside the area",
  stepRetried: "Step retried",
  stepInterrupted: "Step interrupted, cost unknown",
  changeSetAside: "Change set aside",
  rerouted: "Rerouted to the full path",
  movedToFull: "Moved to the full path",
  runResumed: "Run resumed",
  manualReplan: "Manual replan",
  parkedClosed: "Parked run closed",
  requestReopened: "Request reopened",
  killed: "Kill switch",
  requestStopped: "Request stopped",
  humanReview: "Human review",
  branchCreated: "Run branch created",
  branchRestarted: "Run branch restarted from main",
  testsLocked: "Acceptance tests locked",
  testsRetired: "Old tests retired",
  planSentBack: "Plan sent back",
  structureRecorded: "Code structure recorded",
  phoneApp: "App for phones",
  merged: "Merged",
  // sync before merge (PRD section 7, kontrak-agent-0.79 section 2)
  syncedWithMain: "Synced with main",
  mergeAfterSync: "Merging after the sync",
  finalAskedAgain: "Final approval asked again",
  clash: "Same files as another run",
  previewReady: "Test server ready",
  previewUnhealthy: "Test server is not healthy",
  previewNotStopped: "Test server of this run did not stop",
  previewNotStarted: "Test server not started",
  notApplied: "{applied} approval not applied",
  // a run that writes the product's plan (PRD 19.2)
  productPrd: "Product PRD ready",
  productReferences: "References looked up",
  productDesign: "Product design ready",
  productStyle: "Look of the app written down",
  productJudged: "Product design judged",
  productFixed: "Product design improved",
  productGuide: "Technical guide ready",
  // the conditional agents (PRD §4.5)
  rosterSet: "Agents for this run",
  rosterChanged: "Agents for this run changed",
  requirementsReady: "Business requirements ready",
  reviewReady: "Architecture review ready",
  designReady: "Screen design ready",
  autoTestsReady: "Automated tests ready",
  securityBack: "Security review: work sent back",
  securityClear: "Security review: no blocking finding",
  // deploy, G3 and rollback (kontrak G3)
  noDeploy: "No deploy set up",
  readinessChecked: "Deploy readiness checked",
  stagingHealthy: "Test server healthy",
  stagingUnhealthy: "Test server not healthy",
  waitingG3: "Waiting for G3",
  g3Released: "G3 released",
  g3Held: "G3 held",
  g3Cancelled: "G3 cancelled",
  releaseCancelled: "Release cancelled",
  releaseNotStarted: "Release not started",
  releaseAsked: "Release asked again",
  stagingStopped: "Test server stopped",
  productionHealthy: "Production healthy",
  productionUnhealthy: "Production not healthy",
  live: "Live",
  rollingBack: "Rolling back",
  rollbackAsked: "Roll back asked",
  rolledBack: "Rolled back",
  rollbackFailed: "Rollback failed",
  stagingNotStarted: "Test server did not start",
  releaseFailed: "Release failed",
  stagingNotStopped: "Test server did not stop",
  appFilesAside: "Live app's own files set aside",
  appFilesBack: "Live app's own files put back",
  appFilesStay: "Live app's own files left in place",
  // the engine's own (apps/engine)
  stepStarted: "Step started",
  appliedToBranch: "Applied to the run branch",
  gatePassed: "Gate passed",
  tasksUpdated: "Task list updated",
  gateRefused: "Gate refused",
  photosPlaced: "Photos put in the project",
  edited: "Edited {file}",
  ran: "Ran {command}",
  didNotRun: "Did not run {command}",
  queued: "Queued",
  handoff: "Work handed over",
  autoTestsLocked: "Automated tests locked",
  pushed: "Pushed to the remote",
  pushFailed: "Push failed",
  pushOff: "Not sent",
  pushAsked: "Push or hold",
  pushHeld: "Push held",
  tookSource: "Took changes from the source",
  // the demo seed's note on illustrative costs (apps/api db/seed/aidlc.ts; aidlc-seed.test.ts)
  demoData: "Demo data",
} as const satisfies Record<string, string>;
export type EventTitleKey = keyof typeof EVENT_TITLES;
export interface ParsedTitle { key: EventTitleKey; params: Partial<Record<TitleParam, string>> }

const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
const MATCHERS = (Object.entries(EVENT_TITLES) as [EventTitleKey, string][]).map(([key, template]) => {
  const names: TitleParam[] = [];
  const body = template.split(/(\{\w+\})/).map((part) => {
    const m = /^\{(\w+)\}$/.exec(part);
    if (!m) return escape(part);
    names.push(m[1] as TitleParam);
    return `(${PARAM[m[1] as TitleParam]})`;
  }).join("");
  return { key, names, re: new RegExp(`^${body}$`) };
});

/** The key and parameters of a known title, or null: an unknown title is shown as recorded. */
export function parseTitle(title: string): ParsedTitle | null {
  for (const { key, names, re } of MATCHERS) {
    const m = re.exec(title);
    if (m) return { key, params: Object.fromEntries(names.map((n, i) => [n, m[i + 1]!])) };
  }
  return null;
}
