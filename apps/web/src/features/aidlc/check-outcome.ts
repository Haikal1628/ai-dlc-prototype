import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { CI_UNTRIED, ciPassed } from "@starterkit/shared/aidlc/untried";

/** `untried`: nothing failed, but the app's tools are not on this computer, so nobody built or tried it. Never shown as passed. */
export type CheckOutcome = "passed" | "failed" | "untried";
type Titled = Pick<RunEvent, "title" | "actor">;

/** How a round of the automatic checks ended, by the title of its own event; null for any other event. */
export const roundOutcome = (title: string): CheckOutcome | null =>
  title === CI_UNTRIED || title === "App still not tried" ? "untried" : ciPassed(title) ? "passed" : title.startsWith("CI failed") ? "failed" : null;

/** The checks' last result, from the run's own log: its events may be only partly here. */
export const checksResult = (run: { log: readonly Titled[] }): CheckOutcome | null => run.log.reduce<CheckOutcome | null>((last, e) => roundOutcome(e.title) ?? last, null);

/** QA's latest verdict came after checks that could not try the app: QA had the code to read and nothing else. */
export function qaOnlyRead(log: readonly Titled[]): boolean {
  const at = log.findLastIndex((e) => e.actor === "QA" && e.title.startsWith("QA verdict"));
  return at >= 0 && checksResult({ log: log.slice(0, at) }) === "untried";
}
