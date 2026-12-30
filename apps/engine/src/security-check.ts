import { rmSync } from "node:fs";
import { SEVERITIES } from "@starterkit/shared/aidlc/run";
import { CHECK_MAX, NO_COUNTS, type CheckActivity, type CheckFailure, type CheckFinding, type CheckLanguage, type CheckScan, type CheckStep, type DismissedFinding, type FindingKind, type SecurityReport, type StepState, type UncheckedPart } from "@starterkit/shared/aidlc/security-check";
import type { Runner } from "./claude";
import { copyRepo, type RepoSource } from "./security-copy";
import { excerptsOf } from "./security-excerpt";
import { scanLibraries, type Osv } from "./security-libraries";
import { cleanText, reviewCode, type Reviewed } from "./security-review";
import { scanCode, scanSecrets, type Raw, type ScanOut, type Scanners } from "./security-scan";

/**
 * A whole security check (PRD 19.9): copy, scanners, Security Engineer, report. It only reads, needs no build, test or setting of
 * the repository, and makes no project, commit or branch. The copy is gone when it returns, whatever happened.
 */
export interface CheckJob {
  source: RepoSource;
  /** An empty or missing folder of its own for the copy; removed at the end. */
  dir: string;
  language: CheckLanguage;
  /** What to look for; left out: everything. */
  kinds?: readonly FindingKind[];
  scanners: Scanners;
  osv: Osv;
  /** null: AI is switched off, and the report holds the scanners' word alone. */
  runner: Runner | null;
  onStep?: (step: CheckStep, state: StepState) => void | Promise<void>;
  /** What happens, for the terminal of the check: no secret, and of the code only what `excerptsOf` lets through. */
  onActivity?: (step: CheckStep, a: CheckActivity) => void;
  /** The check itself is not wanted any more: it throws the signal's reason. */
  signal?: AbortSignal;
  /** AI was switched off meanwhile: the agent stops, the report is still made. */
  aiOff?: AbortSignal;
}
export interface CheckCost { cost: number; ms: number; costLowerBound: boolean }
export type CheckResult = ({ report: SecurityReport } | { failure: CheckFailure }) & CheckCost;

const NOTHING: Reviewed = { weighed: new Map(), added: [], unchecked: [], cost: 0, ms: 0, costLowerBound: false };
const level = (f: { level: CheckFinding["level"] }) => SEVERITIES.indexOf(f.level);
const cut = <T>(list: readonly T[], max: number): T[] => [...new Set(list)].slice(0, max);

/** The scanners' findings and the agent's word on them, as the report holds them. `readable`: a scanner's sentence can't hold a secret. */
export function findingsOf(raw: readonly Raw[], r: Pick<Reviewed, "weighed" | "added">, readable: boolean): Pick<SecurityReport, "findings" | "dismissed" | "leftOut"> {
  const joined = new Map<number, number[]>();
  for (const [n, w] of r.weighed) if (w.is === "same") joined.set(w.as, [...(joined.get(w.as) ?? []), n]);
  const base = (n: number) => {
    const all = [raw[n]!, ...(joined.get(n) ?? []).map((m) => raw[m]!)], places = all.flatMap((x) => x.places);
    return {
      keys: cut(all.flatMap((x) => x.keys), CHECK_MAX.keys), kind: raw[n]!.kind, places: places.slice(0, CHECK_MAX.places), morePlaces: Math.max(0, places.length - CHECK_MAX.places),
      tool: raw[n]!.tool, refs: cut(all.flatMap((x) => x.refs), CHECK_MAX.refs), exempted: all.some((x) => x.exempted),
    };
  };
  const says = (x: Raw) => cleanText((readable || x.kind !== "code" ? x.message : x.rule).replace(/\s+/g, " "), CHECK_MAX.title);
  const findings: Omit<CheckFinding, "id">[] = [], dismissed: Omit<DismissedFinding, "id">[] = [];
  raw.forEach((x, n) => {
    const w = r.weighed.get(n);
    if (w?.is === "same") return;
    if (w?.is === "false") { dismissed.push({ ...base(n), level: x.level, title: w.title || says(x), reason: w.reason }); return; }
    findings.push({ ...base(n), ...(w ? { level: w.level, title: w.title, effect: w.effect, fix: w.fix } : { level: x.level, title: says(x), effect: "", fix: x.fix }), source: "scanner", library: x.library, needs: x.needs, reviewed: Boolean(w) });
  });
  for (const { places, refs, ...a } of r.added) findings.push({ ...a, keys: [], places: places.slice(0, CHECK_MAX.places), morePlaces: Math.max(0, places.length - CHECK_MAX.places), source: "agent", tool: null, refs, library: null, needs: a.kind === "secret" ? "rotateSecret" : null, exempted: false, reviewed: true });
  findings.sort((a, b) => level(b) - level(a) || Number(b.reviewed) - Number(a.reviewed));
  dismissed.sort((a, b) => level(b) - level(a));
  const kept = findings.slice(0, CHECK_MAX.findings), leftOut = { ...NO_COUNTS };
  for (const f of findings.slice(CHECK_MAX.findings)) leftOut[f.level]++;
  return { findings: kept.map((f, i) => ({ id: `F-${i + 1}`, ...f })), dismissed: dismissed.slice(0, CHECK_MAX.dismissed).map((f, i) => ({ id: `F-${kept.length + i + 1}`, ...f })), leftOut };
}

export async function checkRepository(j: CheckJob): Promise<CheckResult> {
  const step = async (s: CheckStep, state: StepState) => { j.signal?.throwIfAborted(); await j.onStep?.(s, state); }, spent: CheckCost = { cost: 0, ms: 0, costLowerBound: false }, wants = (k: FindingKind) => !j.kinds || j.kinds.includes(k);
  const left = (s: CheckScan["step"]): ScanOut => ({ raw: [], unchecked: [{ step: s, why: "notChosen", what: null, files: null }], scan: { step: s, state: "unchecked", tool: null, version: null, ms: 0 } });
  const tell = ({ raw, unchecked, scan: s }: ScanOut) => j.onActivity?.(s.step, s.state !== "unchecked" && s.tool ? { kind: "scanned", step: s.step, tool: s.tool, version: s.version, count: raw.length }
    : { kind: "notScanned", step: s.step, tool: s.tool ?? unchecked[0]?.what ?? null, why: unchecked[0]?.why ?? "failed" });
  try {
    await step("copy", "running");
    const c = await copyRepo(j.source, j.dir, j.signal);
    j.signal?.throwIfAborted();
    if ("failure" in c) return { failure: c.failure, ...spent };
    j.onActivity?.("copy", { kind: "copied", files: c.files.length, branch: c.branch, commit: c.commit });
    await step("copy", "done");
    // Secrets first and alone: the next steps read files it has blanked.
    await step("secrets", "running");
    // Also when nobody asked for them: the agent reads no code whose secrets still stand in it.
    const all = await scanSecrets(j.scanners, wants("secret") ? c : { ...c, git: null }, j.signal), secrets = wants("secret") ? all : { ...left("secrets"), blanked: all.blanked };
    tell(secrets);
    const excerpts = excerptsOf(c.code, c.files, secrets.blanked);
    let flags: number = CHECK_MAX.flagged;
    // The places themselves, the most severe first. What becomes of each only the report says.
    const point = (step: "secrets" | "code" | "libraries", raw: readonly Raw[]) => {
      if (j.onActivity) for (const r of [...raw].sort((a, b) => level(b) - level(a))) for (const p of r.places) if (flags-- > 0)
        j.onActivity(step, { kind: "flagged", step, tool: r.tool, rule: r.rule || null, file: cleanText(p.file, CHECK_MAX.text), line: p.line, code: excerpts.flagged(p) });
    };
    point("secrets", secrets.raw);
    await step("secrets", secrets.scan.state);
    await step("code", "running");
    const code = wants("code") ? await scanCode(j.scanners, c.code, c.files, j.signal) : left("code");
    if (wants("code") && c.missing) code.unchecked.push({ step: "code", why: "unreadable", what: null, files: c.missing });
    if (wants("code")) for (const s of c.submodules.slice(0, 20)) code.unchecked.push({ step: "code", why: "unreadable", what: s, files: null });
    if (code.scan.state === "done" && code.unchecked.length) code.scan.state = "partly";
    tell(code);
    point("code", code.raw);
    await step("code", code.scan.state);
    await step("libraries", "running");
    const libraries = wants("library") ? await scanLibraries(c.code, c.files, j.osv, j.signal) : left("libraries");
    tell(libraries);
    point("libraries", libraries.raw);
    await step("libraries", libraries.scan.state);

    const raw = [...secrets.raw, ...code.raw, ...libraries.raw], none = (why: UncheckedPart["why"]): Reviewed => ({ ...NOTHING, unchecked: [{ step: "review", why, what: null, files: null }] });
    await step("review", "running");
    const t0 = performance.now(), stops = [j.signal, j.aiOff].filter((s) => s !== undefined);
    const review = !j.runner || j.aiOff?.aborted ? none("aiOff") : !secrets.blanked ? none("secretsOpen")
      : await reviewCode({ runner: j.runner, copy: c, raw, look: wants("code"), language: j.language, onActivity: (a) => j.onActivity?.("review", a), excerpt: excerpts.read, unread: code.unchecked.flatMap((u) => (u.why === "language" && u.what ? [u.what] : [])), ...(stops.length ? { signal: AbortSignal.any(stops) } : {}) });
    Object.assign(spent, { cost: review.cost, ms: review.ms, costLowerBound: review.costLowerBound });
    const did = review.weighed.size > 0 || review.added.length > 0 || !review.unchecked.length;
    const looked: CheckScan = { step: "review", state: !did ? "unchecked" : review.unchecked.length ? "partly" : "done", tool: null, version: null, ms: Math.round(performance.now() - t0) };
    await step("review", looked.state);
    const report: SecurityReport = {
      v: 1, language: j.language, branch: c.branch, commit: c.commit, files: c.files.length, ...findingsOf(raw, review, secrets.blanked),
      unchecked: [...secrets.unchecked, ...code.unchecked, ...libraries.unchecked, ...review.unchecked].slice(0, CHECK_MAX.unchecked), exceptions: c.exceptions.slice(0, CHECK_MAX.exceptions),
      scans: [secrets.scan, code.scan, libraries.scan, looked],
    };
    return { report, ...spent };
  } finally { rmSync(j.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}
