import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Finding } from "@starterkit/shared/aidlc/findings";
import type { RosterReason, SecurityCount, Severity } from "@starterkit/shared/aidlc/run";
import { workFiles, type WorkFile } from "./work-model";

/** Worst first: the order findings are listed and placed above their file's diff. */
export const LEVELS: readonly Severity[] = ["Critical", "High", "Medium", "Low"];

export type SecurityView = {
  /** Whether a review finished (an event with its counts). */
  reviewed: boolean;
  counts: SecurityCount["counts"] | null;
  returned: boolean;
  /** An older review event carries counts but not the findings in words: say so, never invent them. */
  wordsMissing: boolean;
  findings: Finding[];
  /** The findings on a file the Software Engineer changed, shown above that file's diff. */
  byFile: Map<string, Finding[]>;
  /** Why the Security Engineer was called (the run's agent list). */
  reason: RosterReason | null;
  /** The change it reads: the Software Engineer's files. */
  files: WorkFile[];
};

const WHYS = ["highRiskPath", "highRisk", "newFinding", "securityFix"] as const;
/** Why the review runs, as a text of the catalog. */
export const securityWhy = (reason: SecurityView["reason"]) => { const known = WHYS.find((x) => x === reason); return known ? `work.sec.why.${known}` as const : "work.sec.why.other"; };

/**
 * See the work for the Security Engineer (PRD 12.11, 0.62): the Software Engineer's diff it reviews and its latest
 * review's findings in words, worst first. Read from the run's events only.
 */
export function securityView(events: readonly RunEvent[]): SecurityView {
  const last = events.findLast((e) => e.actor === "Security" && e.security);
  const rank = (f: Finding) => LEVELS.indexOf(f.level);
  const findings = [...(last?.findings ?? [])].sort((a, b) => rank(a) - rank(b));
  const files = workFiles(events, "Builder");
  const changed = new Set(files.map((f) => f.file));
  const byFile = new Map<string, Finding[]>();
  for (const f of findings) if (f.file && changed.has(f.file)) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  const reason = events.findLast((e) => e.roster?.some((x) => x.agent === "Security"))?.roster?.find((x) => x.agent === "Security")?.reason ?? null;
  return {
    reviewed: !!last, counts: last?.security?.counts ?? null, returned: last?.security?.returned ?? false,
    wordsMissing: !!last && last.findings === undefined && Object.values(last.security!.counts).some((n) => n > 0),
    findings, byFile, reason, files,
  };
}
