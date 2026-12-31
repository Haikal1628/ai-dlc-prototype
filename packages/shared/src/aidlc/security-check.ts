import type { Severity } from "./run";

/**
 * A security check of a whole repository (PRD 19.9), as its report holds it. It is work of its own, not a request: the
 * scanners run without AI, the Security Engineer weighs what they found, and nothing in the repository changes.
 *
 * What it says of itself is as important as what it found: a part that was not looked at is in `unchecked`, never left out,
 * and an empty `findings` means "nothing found by this check", never "safe". A secret's value is in no field: only its
 * kind, file and line. The words an agent wrote (`title`, `effect`, `fix`, `reason`) are in the report's `language`; every
 * other word is a code the web puts in the page's language.
 */
export const CHECK_LANGUAGES = ["id", "en"] as const;
export type CheckLanguage = (typeof CHECK_LANGUAGES)[number];

/** pending: waits for the worker. failed: no report could be made (`CHECK_FAILURES`); a scanner that fails alone never fails the check. */
export const CHECK_STATES = ["pending", "running", "done", "failed"] as const;
export type CheckState = (typeof CHECK_STATES)[number];
/** Why a check that has not started waits: AI is stopped everywhere, or in this project. */
export const CHECK_WAITS = ["orgStopped", "projectStopped", "archived"] as const;
export const CHECK_FAILURES = ["copy", "empty", "tooLarge", "interrupted", "failed"] as const;
export type CheckFailure = (typeof CHECK_FAILURES)[number];

/** The steps in the order they run and show. Secrets first: their values are blanked in the copy before any other step reads it. */
export const CHECK_STEPS = ["copy", "secrets", "code", "libraries", "review"] as const;
export type CheckStep = (typeof CHECK_STEPS)[number];
/** partly: it ran, and something it should have read is in `unchecked`. unchecked: it did not run at all. */
export const STEP_STATES = ["waiting", "running", "done", "partly", "unchecked"] as const;
export type StepState = (typeof STEP_STATES)[number];

/** What a finding is about, which is also the scanner that would see it again, and what a person chooses when a check starts (one or more). */
export const FINDING_KINDS = ["code", "secret", "library"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];
/** The step that looks for each kind. */
export const KIND_STEP = { code: "code", secret: "secrets", library: "libraries" } as const satisfies Record<FindingKind, CheckStep>;
/** Who saw it first. A scanner's finding the Security Engineer explained keeps "scanner". */
export const FINDING_SOURCES = ["scanner", "agent"] as const;
/** What an agent can't finish alone: the owner replaces the secret, no fixed version exists, or the fix is a new major version. */
export const PERSON_NEEDS = ["rotateSecret", "noFixYet", "majorUpgrade"] as const;
export type PersonNeed = (typeof PERSON_NEEDS)[number];

/** `line` null: the finding is the file's as a whole. `commit`: it is in that commit of the history and no longer in the code. */
export interface CheckPlace { file: string; line: number | null; commit: string | null }
export interface CheckLibrary { name: string; version: string | null; fixedIn: string | null }

export interface CheckFinding {
  /** "F-1", in this report only. */
  id: string;
  /** What the scanners know it by: the same weakness has the same keys in a later check, also when its line moved. Empty for one only the agent saw. */
  keys: string[];
  level: Severity;
  kind: FindingKind;
  /** What is wrong, in plain words, as one line. */
  title: string;
  /** What somebody could do with it. Empty, like `fix`, when only a scanner spoke and it does not say. */
  effect: string;
  fix: string;
  /** Every place it was seen, the first one first; the same weakness in several places is one finding. */
  places: CheckPlace[];
  /** Places left out because there were more than CHECK_MAX.places. */
  morePlaces: number;
  source: (typeof FINDING_SOURCES)[number];
  /** The scanner that saw it ("Semgrep"); null when only the agent did. */
  tool: string | null;
  /** Public names of the weakness: "CWE-89", "CVE-2026-1234", "GHSA-...". */
  refs: string[];
  library: CheckLibrary | null;
  needs: PersonNeed | null;
  /** A comment there tells the scanner to skip it. It is shown all the same. */
  exempted: boolean;
  /** The Security Engineer read it in the code. False: a scanner's word alone, which may be a false alarm. */
  reviewed: boolean;
}

/** What the Security Engineer set aside as a false alarm, kept in sight with why. */
export interface DismissedFinding extends Pick<CheckFinding, "id" | "keys" | "level" | "kind" | "title" | "places" | "morePlaces" | "tool" | "refs" | "exempted"> { reason: string }

/**
 * Why a part was not looked at. `language`: no rules for it. `noLockfile`: which versions are used can't be told. `bundled`:
 * other people's code copied into the repository. `notChosen`: whoever started the check left this kind out. `secretsOpen`: the agent reads no code whose secrets could not be blanked first.
 */
export const UNCHECKED_WHY = ["notInstalled", "failed", "timeout", "offline", "language", "noLockfile", "packageManager", "unreadable", "tooMany", "bundled", "notChosen", "secretsOpen", "aiOff"] as const;
export type UncheckedWhy = (typeof UNCHECKED_WHY)[number];
/** `what`: the language, the file or the program it is about, as a name; null when the whole step is meant. */
export interface UncheckedPart { step: Exclude<CheckStep, "copy">; why: UncheckedWhy; what: string | null; files: number | null }

/** A scanner's own run. `tool` null: none could start. */
export interface CheckScan { step: Exclude<CheckStep, "copy">; state: Extract<StepState, "done" | "partly" | "unchecked">; tool: string | null; version: string | null; ms: number }

/**
 * A few lines of the code beside what happened, from line `from` on. They come from the copy whose secrets are blanked, with whatever
 * looks like a key or a password masked once more. Null: not to be shown (secrets could not be blanked, a file that keeps secrets, not
 * in the files any more, or CHECK_MAX.excerpts reached), and the file's name is all there is.
 */
export type CheckCode = { from: number; lines: string[] } | null;
/**
 * What happens during a check, for its terminal: codes and values the web puts in the page's language; only `says` and `thinks` are
 * the agent's own words. `flagged`: one place a scanner points at, after its `scanned`; what became of it only the report says. `reading`:
 * `from` and `to` are the lines the agent asked for, both null for the whole file. `found`: how many places the last search gave.
 * `shortened`: the last one; so much happened that the rest is not kept.
 */
export type CheckActivity =
  | { kind: "copied"; files: number; branch: string; commit: string }
  | { kind: "scanned"; step: UncheckedPart["step"]; tool: string; version: string | null; count: number }
  | { kind: "notScanned"; step: UncheckedPart["step"]; tool: string | null; why: UncheckedWhy }
  | { kind: "flagged"; step: Exclude<UncheckedPart["step"], "review">; tool: string; rule: string | null; file: string; line: number | null; code: CheckCode }
  | { kind: "reading"; file: string; from: number | null; to: number | null; code: CheckCode }
  | { kind: "listing" | "searching"; pattern: string }
  | { kind: "found"; count: number }
  | { kind: "refused" }
  | { kind: "says" | "thinks"; text: string }
  | { kind: "answering" }
  | { kind: "shortened" };

/** Exceptions written in the repository (".semgrepignore", "nosemgrep"): the check ignores them, and says they are there. */
export interface CheckException { file: string; what: string }

export interface SecurityReport {
  v: 1;
  language: CheckLanguage;
  /** What was read: the default branch, whatever it is called, at this commit. */
  branch: string;
  commit: string;
  /** Files in that commit. */
  files: number;
  /** The most severe first. */
  findings: CheckFinding[];
  dismissed: DismissedFinding[];
  /** Findings above CHECK_MAX.findings, the least severe, by level: counted, never silently gone. */
  leftOut: Record<Severity, number>;
  unchecked: UncheckedPart[];
  exceptions: CheckException[];
  scans: CheckScan[];
}

/**
 * A finding a request was made for ("Fix selected"), as the report had it. `gone`: the code went on since, and a scanner no longer sees it.
 * `byHand`: every place of it is in a file no agent may change (one that holds keys, a locked test, `.aidlc/`), so it stays open until a person sees to it.
 */
export type FixFinding = Pick<CheckFinding, "id" | "keys" | "level" | "kind" | "title" | "effect" | "fix" | "places" | "morePlaces" | "tool" | "refs" | "library" | "needs"> & { gone?: true; byHand?: true };
/** What a request made from a report carries (K-4 to K-6). `commit`: what the report read. `looked`: compared with the code as the request found it. */
export interface SecurityFixes { check: string; commit: string; findings: FixFinding[]; looked?: true }

export const CHECK_MAX = { findings: 200, dismissed: 200, places: 20, title: 200, text: 1_000, refs: 10, keys: 100, unchecked: 100, exceptions: 100, selected: 50, name: 100, codeLines: 24, codeLine: 200, excerpts: 300, flagged: 200 } as const;

export const NO_COUNTS: Readonly<Record<Severity, number>> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
export function countLevels(list: readonly { level: Severity }[]): Record<Severity, number> {
  const out = { ...NO_COUNTS };
  for (const f of list) out[f.level]++;
  return out;
}
/** "3 berbahaya" in the list: High and Critical. */
export const dangerous = (c: Readonly<Record<Severity, number>>): number => c.High + c.Critical;
/** Ticked when the report opens (K-4): Medium and up, unless nothing an agent does can fix it, or it was sent already. */
export const preselected = (f: Pick<CheckFinding, "level" | "needs">, sent = false): boolean => f.level !== "Low" && f.needs !== "noFixYet" && !sent;
/** A report is clean only when nothing was found and nothing was left unread. */
export const nothingFound = (r: Pick<SecurityReport, "findings" | "unchecked" | "leftOut">): "clean" | "partly" | "found" =>
  r.findings.length || Object.values(r.leftOut).some(Boolean) ? "found" : r.unchecked.length ? "partly" : "clean";
