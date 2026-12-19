import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { g2Checks } from "@starterkit/shared/aidlc/evidence";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import type { G2Checks } from "@starterkit/shared/aidlc/recommend";

/**
 * The run page's Files tab (PRD 0.95, Q18, mockup file-dan-bukti): the run's documents and proof in three groups, in
 * the order of the work, read from the events only. A mark is a word with a dot, never a chip (no badges). An item not
 * there yet has no text or rows: the view shows its empty state. Text stays text: the view never renders it as HTML.
 */
export type FileKey = "request" | "goal" | "spec" | "plan" | "tests" | "checks" | "changed" | "review" | "pack";
export type Doc = { file: string; text: string | null; version: number; at: number | null; cut: boolean };
export interface Files {
  groups: { key: "request" | "plan" | "proof"; items: { key: FileKey }[] }[];
  approved: { person: string; at: number } | null;
  items: {
    request: { text: string; requester: string };
    goal: Doc; spec: Doc; plan: Doc;
    tests: { files: string[]; mark: "locked" | null };
    checks: { rounds: { command: string; exit: number; at: number }[]; mark: "passed" | "failed" | null };
    changed: { changes: { path: string; added: number; removed: number; patch: string | null }[]; mark: "lines" | null; added: number; removed: number };
    review: { criteria: { criterion: string; met: boolean; evidence: string }[]; mark: "passed" | "failed" | null };
    pack: { mark: "checks" | null; passed: number; of: number; checks: [keyof G2Checks, boolean][] };
  };
}

/** The engine's note on a document cut at 8,000 characters (apps/engine patch.ts DOC_CUT). */
const CUT = /cut at 8,000 characters/;
const DOCS = { goal: "goal-baseline.md", spec: "spec.md", plan: "plan.md" } as const;
const own = (e: RunEvent) => e.kind === "edit" && !!e.file;

export function filesOf(run: { text: string; requester: string }, events: readonly RunEvent[]): Files {
  const doc = (name: string): Doc => {
    const v = events.filter((e) => own(e) && e.doc !== undefined && e.file!.endsWith(`/${name}`));
    const last = v.at(-1);
    return { file: name, text: last?.doc ?? null, version: v.length, at: last?.at ?? null, cut: !!last?.doc && CUT.test(last.doc) };
  };
  const g1 = events.findLast((e) => e.title === EVENT_TITLES.g1Approved);
  const tests = [...new Set(events.filter((e) => e.actor === "Planner" && own(e) && e.doc === undefined && !e.file!.startsWith(".aidlc/")).map((e) => e.file!))];
  const ci = events.filter((e) => e.actor === "CI" && e.command !== undefined && e.exit !== undefined).map((e) => ({ command: e.command!, exit: e.exit!, at: e.at }));
  const evidence = events.findLast((e) => e.evidence)?.evidence;
  const patch = (path: string) => events.findLast((e) => own(e) && e.file === path && e.patch !== undefined)?.patch ?? null;
  const changes = (evidence?.files ?? []).map((f) => ({ ...f, patch: patch(f.path) }));
  const qa = events.findLast((e) => e.actor === "QA" && e.title.startsWith("QA verdict"));
  const criteria = (qa?.criteria ?? evidence?.qa?.criteria ?? []).map((c) => ({ criterion: c.criterion, met: c.met, evidence: c.evidence }));
  const list = (evidence ? Object.entries(g2Checks(evidence)) : []) as [keyof G2Checks, boolean][];
  const checks = list.map(([, ok]) => ok);
  return {
    groups: [
      { key: "request", items: [{ key: "request" }] },
      { key: "plan", items: [{ key: "goal" }, { key: "spec" }, { key: "plan" }, { key: "tests" }] },
      { key: "proof", items: [{ key: "checks" }, { key: "changed" }, { key: "review" }, { key: "pack" }] },
    ],
    approved: g1?.person ? { person: g1.person, at: g1.at } : null,
    items: {
      request: { text: run.text, requester: run.requester },
      goal: doc(DOCS.goal), spec: doc(DOCS.spec), plan: doc(DOCS.plan),
      tests: { files: tests, mark: tests.length && g1 ? "locked" : null },
      checks: { rounds: ci, mark: ci.length ? (ci.at(-1)!.exit === 0 ? "passed" : "failed") : null },
      changed: { changes, mark: changes.length ? "lines" : null, added: changes.reduce((n, f) => n + f.added, 0), removed: changes.reduce((n, f) => n + f.removed, 0) },
      review: { criteria, mark: qa ? (/PASS$/.test(qa.title) ? "passed" : "failed") : null },
      pack: { mark: checks.length ? "checks" : null, passed: checks.filter(Boolean).length, of: checks.length, checks: list },
    },
  };
}
