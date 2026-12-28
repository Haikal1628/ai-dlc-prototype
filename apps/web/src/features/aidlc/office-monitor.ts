import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { shortPlan } from "@starterkit/shared/aidlc/plan-summary";
import { turnOf, type Agent as Role, type RunState } from "@starterkit/shared/aidlc/run";
import { safeSketch } from "@starterkit/shared/aidlc/sketch";
import { formatNumber } from "@starterkit/ui/lib/format";
import { codeTokens, langOf, outputTone, type CodeKind } from "./code-tokens";
import { docSections, workDocs, workSteps, type WorkDoc } from "./doc-model";
import { blockFile, hiddenParts, noLinesWhy } from "./hidden-model";
import type { T } from "./i18n";
import type { TermBlock } from "./live-activity";
import { liveFiles, liveText, quietBlocks, type LiveFile } from "./live-files";
import { titleWords } from "./title-words";
import { stepStartedAt } from "./now-model";
import type { OfficeScene, OfficeWho } from "./office-model";
import { qaProgress, qaRound } from "./qa-progress-model";
import { LEVELS, securityView } from "./security-model";
import { ciRounds, patchLines, plainHeadline, qaReview, workCommands, workFiles, workTasks, type PatchLine } from "./work-model";

/**
 * What the 3D office's screens show (PRD §12.12.7a "Isi layar = data nyata dari run"): the last lines of what See the work
 * shows for the same agent, read by the same models from the same log and live activity. Nothing is made up: a screen with
 * nothing to show yet says so in the words of See the work. Pure; office/monitor.ts draws it.
 */
export type OfficeAgent = Exclude<OfficeWho, "owner" | "approver">;
export type Ink = "ink" | "strong" | "mute" | "prompt" | "pass" | "fail" | "warn" | "hidden" | Exclude<CodeKind, "plain">;
export interface Part { text: string; ink: Ink }
export type Dot = "pass" | "fail" | "warn" | "open" | "busy";
export interface Row {
  parts: readonly Part[];
  /** A code line's number (0: the agent named none), and its band. */
  no?: number; band?: "add" | "del" | "active";
  dot?: Dot; size?: "head" | "small";
  /** At the right edge: a command's result and time. */
  end?: Part;
  /** Under the row, smaller: a goal's evidence, a finding's advice. */
  sub?: string;
}
export interface Monitor {
  /** The colours and the type: `code`, `term` and `sec` are dark, `doc` and `check` are paper, `rack` is the console's. */
  look: "code" | "term" | "sec" | "doc" | "check" | "rack";
  /** What is on it: another one replaces the picture whole, the same one grows by its new rows. */
  id: string;
  title: string; side?: string;
  /** The files the agent touched, beside the code. */
  files?: readonly { name: string; on: boolean }[];
  rows: readonly Row[];
  /** The last line of a check: the verdict, shown once every goal has turned. */
  foot?: { text: string; dot: Dot };
  /** Something is written here now: a cursor after the last row. */
  typing?: boolean;
  /** The agent is at work on it: a page longer than the screen is read through, line by line. */
  live?: boolean;
  /** Where it opens: at its end (a log), or at this row (a document's part just written). */
  at?: number | "end";
  /** The Designer's sketch, a checked SVG (`safeSketch`): drawn whole in place of the rows. */
  picture?: string;
}

/** Everything on the office's screens, by desk, and the console of the automatic checks. */
export interface Screens { desks: Partial<Record<OfficeAgent, readonly Monitor[] | null>>; rack: Monitor | null }

/** As many rows as a screen keeps: it shows the last ones, See the work has the rest. */
export const ROWS_KEPT = 60;
const SHOWN_FILES = 7;

/** The role a desk's screens show: its own, or the older one it sits in for while that one works. */
const ROLE: Record<OfficeAgent, Role> = { planner: "Planner", architect: "Architect", designer: "Designer", builder: "Builder", security: "Security", qa: "QA" };
const DESK_OF_ROLE: Partial<Record<Role, OfficeAgent>> = {
  ...Object.fromEntries(Object.entries(ROLE).map(([w, r]) => [r, w])), BusinessAnalyst: "planner", TestAutomation: "builder",
};

export interface MonitorWork {
  run: RunState; log: readonly RunEvent[];
  /** The live activity of the agent at work (`useLiveActivity`), empty when there is none. */
  blocks: readonly TermBlock[];
  /** The kinds of work on the Software Engineer's desk (pesanan C3), in words. */
  fields?: string | null;
  /** Nobody works on the run now: every screen keeps its last work. */
  held?: boolean;
}

const text = (s: string, ink: Ink = "ink"): Part => ({ text: s.replace(/\t/g, "  "), ink });
/** Names what the engine hid, as See the work's `Masked` does. */
const masked = (t: T, line: string, ink: Ink, file?: string): Part[] =>
  hiddenParts(line, file).map((p) => ("text" in p ? text(p.text, ink) : text(`[${t(`ui.run.hidden.${p.hidden}`)}]`, "hidden")));
const plain = (s: string, ink: Ink = "mute"): Row => ({ parts: [text(s, ink)] });
const last = <X>(rows: readonly X[], n = ROWS_KEPT) => rows.slice(-n);

/** The agent's activity as the Terminal lists it: what it does, and the lines that show it. */
function activityRows(t: T, blocks: readonly TermBlock[], shown: (file: string) => boolean): Row[] {
  return last(quietBlocks(blocks, shown).flatMap((b): Row[] => [
    { parts: [text("❯ ", "prompt"), text(b.head)] }, ...b.lines.map((l) => ({ parts: masked(t, l, "mute", blockFile(b.head)) })),
  ]));
}
/** The agent's own steps from the log, its plain words; the newest is under way while it works. */
function stepRows(t: T, log: readonly RunEvent[], role: Role, live: boolean): Row[] {
  const steps = workSteps(log, role);
  if (!steps.length) return [plain(t(live ? "work.justStarted" : "work.noHeadline"))];
  return last(steps.map((s, i) => ({ dot: live && i === steps.length - 1 ? "busy" as const : "pass" as const, parts: [text(plainHeadline(titleWords(t, s.title).text))] })));
}

const DOC_NAMES = ["goal-baseline", "spec", "plan", "requirements", "architecture-review", "design", "sketch"];
const docName = (t: T, name: string) => (DOC_NAMES.includes(name) ? t(`work.doc.${name}` as "work.doc.plan") : name);

function codeRow(l: PatchLine, file: string, t: T): Row {
  if (l.kind === "hunk") return { parts: [text(l.text, "comment")] };
  if (l.kind === "note") return { parts: masked(t, l.text, "mute", file) };
  const no = l.kind === "del" ? l.old : l.new, band = l.kind === "ctx" ? undefined : l.kind;
  const parts = hiddenParts(l.text, file).flatMap((p): Part[] => ("text" in p
    ? codeTokens(p.text, langOf(file)).map((k) => text(k.text, k.kind === "plain" ? "ink" : k.kind)) : [text(`[${t(`ui.run.hidden.${p.hidden}`)}]`, "hidden")]));
  return { no, ...(band ? { band } : {}), parts };
}

/** The Software Engineer's change: the file being typed, else its latest one, beside the files it touched. */
function codeOf(t: T, w: MonitorWork, role: Role, live: boolean, typing: readonly LiveFile[]): Monitor {
  const done = workFiles(w.log, role), typed = typing.at(-1);
  const names = [...done.map((f) => f.file).filter((f) => !typing.some((x) => x.file === f)), ...typing.map((x) => x.file)];
  // The one with lines to show; a file without a line view only when no other has any.
  const open = typed ? null : done.findLast((f) => f.patch) ?? done.at(-1) ?? null, file = typed?.file ?? open?.file ?? null;
  const base = { look: "code" as const, live, title: file ?? t("work.editor"), ...(w.fields ? { side: w.fields } : {}),
    ...(names.length > 1 ? { files: names.slice(-SHOWN_FILES).map((f) => ({ name: f.split("/").pop() ?? f, on: f === file })) } : {}) };
  if (typed) return { ...base, id: `typed:${typed.file}`, typing: !typed.done, at: "end", rows: last(typed.lines.map((x) => codeRow(x.line, typed.file, t)), ROWS_KEPT * 2) };
  if (!open) return { ...base, id: "code:none", rows: [plain(t("work.editor.empty"))] };
  if (!open.patch) return { ...base, id: `code:${open.file}`, rows: [plain(t("work.editor.none"), "ink"), plain(t(`ui.run.noLines.${noLinesWhy(open.file, open.locked)}`))] };
  const lines = patchLines(open.patch), first = lines.findIndex((l) => l.kind === "add" || l.kind === "del");
  return { ...base, id: `code:${open.file}:${open.at}`, at: Math.max(0, first - 2), rows: lines.map((l) => codeRow(l, open.file, t)) };
}

/** The Software Engineer's terminal, with the task it is on: what it does now (the lines it types are in the editor), else the commands the system ran, else the tasks. */
function terminalOf(t: T, w: MonitorWork, live: boolean, typed: readonly LiveFile[]): Monitor {
  const tasks = workTasks(w.log), now = tasks && tasks.current >= 0 ? tasks.items[tasks.current]! : null;
  const title = now ? `${t("work.role.task", { n: tasks!.current + 1, m: tasks!.items.length })}: ${now.title}` : t("work.terminal");
  const base = { look: "term" as const, title, live, at: "end" as const };
  if (live && w.blocks.length) return { ...base, id: "activity", typing: true, rows: activityRows(t, w.blocks, (f) => typed.some((x) => x.file === f)) };
  const commands = workCommands(w.log).slice(-6);
  if (commands.length) {
    return { ...base, id: "commands", rows: last(commands.flatMap((c): Row[] => [
      { parts: [text("❯ ", "prompt"), text(c.command)], ...(c.exit == null ? {} : { end: text(result(t, c), c.exit === 0 ? "mute" : "fail") }) },
      ...c.lines.map((l) => { const tone = outputTone(l); return { parts: masked(t, l, tone === "plain" ? "mute" : tone) }; }),
    ])) };
  }
  if (tasks) return { ...base, id: "tasks", at: Math.max(0, tasks.current), rows: tasks.items.map((x, i) => ({ dot: x.done ? "pass" : i === tasks.current ? "busy" : "open", parts: [text(x.title, x.done ? "mute" : "ink")] })) };
  return { ...base, id: "none", rows: [plain(t("work.terminal.empty"))] };
}
const result = (t: T, c: { exit: number | undefined; ms: number | undefined }) =>
  [...(c.exit == null ? [] : [t("work.exit", { code: c.exit })]), ...(c.ms == null ? [] : [`${formatNumber(c.ms)} ms`])].join(" · ");

/** The agent's documents, the one being written now with its words so far. */
function docsOf(log: readonly RunEvent[], role: Role, typing: readonly LiveFile[]): (WorkDoc & { typed?: boolean })[] {
  const now = typing.flatMap((f): (WorkDoc & { typed: boolean })[] => {
    // A sketch half drawn is no picture yet: the page before it stays until it is whole.
    const words = f.file.endsWith(".md") ? liveText(f) : f.file.endsWith(".svg") ? safeSketch(liveText(f) ?? "") : null;
    return words === null ? [] : [{ file: f.file, name: (f.file.split("/").pop() ?? f.file).replace(/\.(md|svg)$/i, ""), text: words, prev: undefined, at: Number.MAX_SAFE_INTEGER, typed: !f.done }];
  });
  return [...workDocs(log, role).filter((d) => !now.some((x) => x.file === d.file)), ...now];
}
function docPage(t: T, d: WorkDoc & { typed?: boolean }, live: boolean): Monitor {
  const rows: Row[] = [];
  let at = 0;
  for (const s of docSections(d.text, d.prev)) {
    const band = s.active && !d.typed ? { band: "active" as const } : {};
    if (s.active) at = rows.length;
    if (s.heading !== null) rows.push({ size: "head", parts: [text(s.heading, s.empty ? "mute" : "strong")], ...band });
    if (s.empty) rows.push(plain(t("work.doc.unwritten")));
    for (const b of s.blocks) for (const l of b.text.split("\n")) rows.push({ parts: [...(b.kind === "li" ? [text("•  ", "mute")] : []), ...masked(t, l, "ink")], ...band });
  }
  return { look: "doc", id: `doc:${d.file}`, title: docName(t, d.name), live, typing: live && !!d.typed, at: d.typed ? "end" : at, rows };
}
/** A document role's page: the latest document, or the Designer's sketch as the picture it is. */
function pageOf(t: T, docs: readonly (WorkDoc & { typed?: boolean })[], role: Role, live: boolean): Monitor {
  const open = docs.reduce<(WorkDoc & { typed?: boolean }) | null>((a, d) => (!a || d.at >= a.at ? d : a), null);
  if (!open) return { look: "doc", id: "doc:none", title: t("work.docs"), rows: [plain(t("work.docs.empty", { role: t.actor(role) }))] };
  if (!open.file.endsWith(".svg")) return docPage(t, open, live);
  const picture = safeSketch(open.text);
  return { look: "doc", id: `sketch:${open.at}`, title: docName(t, open.name), rows: picture ? [] : [plain(t("work.doc.unwritten"))], ...(picture ? { picture } : {}) };
}
/** Beside the page: what the agent does now, else the plan's goals (System Analyst), else its other document, else its steps. */
function besidePage(t: T, w: MonitorWork, role: Role, live: boolean, docs: readonly WorkDoc[], shown: Monitor): Monitor {
  if (live && w.blocks.length) return { look: "term", id: "activity", title: t("work.terminal"), at: "end", typing: true, live, rows: activityRows(t, w.blocks, (f) => /\.(md|svg)$/i.test(f)) };
  const goals = role === "Planner" ? shortPlan(w.run.planSummary, w.run.baselineVersion)?.criteria : null;
  if (goals) return { look: "check", id: "goals", title: t("work.qa.goals"), rows: goals.map((g) => ({ dot: "open", parts: [text(g)] })) };
  const other = role === "Designer" && shown.picture ? docs.findLast((d) => !d.file.endsWith(".svg")) : undefined;
  if (other) return docPage(t, other, live);
  return { look: "check", id: "steps", title: t("work.steps"), at: "end", live, rows: stepRows(t, w.log, role, live) };
}

/** The QA Engineer's goals: ticked one by one as it tells them, then met or not with their evidence, and the verdict last. */
function qaOf(t: T, w: MonitorWork, live: boolean): Monitor {
  const plan = shortPlan(w.run.planSummary, w.run.baselineVersion)?.criteria ?? null;
  const p = qaProgress(w.log, w.blocks.map((b) => [b.head, ...b.lines].join("\n")), plan, live);
  const base = { look: "check" as const, id: "goals", title: t("work.qa.goals"), live };
  if (p) return { ...base, side: t("work.qa.told", { n: p.told, m: p.goals.length }),
    rows: p.goals.map((g) => ({ dot: g.tick === null ? "open" : g.tick ? "pass" : "fail", parts: [text(g.criterion, g.tick === null ? "mute" : "strong")] })) };
  const review = live && qaRound(w.log)?.judged === false ? null : qaReview(w.log);
  if (!review) return live ? atWork(t, w, "QA") : { ...base, rows: [plain(t("work.qa.waiting"))] };
  const met = review.criteria?.filter((c) => c.met).length ?? 0;
  return { ...base, ...(review.criteria ? { side: t("work.qa.met", { n: met, m: review.criteria.length }) } : {}),
    rows: review.criteria?.length ? review.criteria.map((c) => ({ dot: c.met ? "pass" : "fail", parts: [text(c.criterion, "strong")], sub: c.evidence })) : [plain(t("work.qa.noGoals"))],
    foot: { dot: review.verdict === "PASS" ? "pass" : review.verdict === "FAIL" ? "fail" : "warn", text: t("work.qa.verdict", { verdict: t(`out.verdict.${review.verdict}`), means: t(`help.verdict.${review.verdict}.means`) }) } };
}

/** The Security Engineer's review in plain words: why it runs and what it reads, then what it found, worst first. */
function securityOf(t: T, w: MonitorWork, live: boolean): Monitor {
  const v = securityView(w.log), since = stepStartedAt(w.log), at = w.log.findLast((e) => e.actor === "Security" && e.security)?.at ?? 0;
  if (!v.reviewed || (live && at < since)) {
    const why: Row = { size: "small", parts: [text(t(v.reason === "highRiskPath" ? "work.sec.why.highRiskPath" : "work.sec.why.other"), "mute")] };
    const rows = live && w.blocks.length ? activityRows(t, w.blocks, () => false) : v.files.length ? v.files.map((f): Row => ({ dot: "open", parts: [text(f.file)] })) : [plain(t("work.sec.change.empty"))];
    return { look: "sec", id: "review", title: t("work.sec.change"), at: "end", live, typing: live, rows: [why, ...rows] };
  }
  const words = v.wordsMissing ? t("work.sec.wordsMissing", { counts: LEVELS.filter((l) => v.counts![l] > 0).map((l) => `${v.counts![l]} ${t(`work.sec.level.${l}`)}`).join(", ") }) : t("work.sec.none");
  return { look: "sec", id: "findings", title: t("work.sec.findings"), ...(v.findings.length ? { side: t("work.sec.found", { n: v.findings.length }) } : {}),
    rows: v.findings.length ? v.findings.map((f) => ({
      dot: f.level === "Low" ? "open" : f.level === "Medium" ? "warn" : "fail", sub: [f.file, f.advice].filter(Boolean).join(" · "),
      parts: [text(`${t(`work.sec.level.${f.level}`)}: `, f.level === "Low" ? "mute" : f.level === "Medium" ? "warn" : "fail"), text(f.title)],
    })) : [{ dot: v.wordsMissing ? "open" : "pass", parts: [text(words)] }] };
}

/** An agent at work with nothing of its own to show yet: its live activity, else its steps. */
function atWork(t: T, w: MonitorWork, role: Role): Monitor {
  return w.blocks.length ? { look: "term", id: "activity", title: t("work.terminal"), at: "end", typing: true, live: true, rows: activityRows(t, w.blocks, () => false) }
    : { look: "check", id: "steps", title: t("work.steps"), at: "end", live: true, rows: stepRows(t, w.log, role, true) };
}

/**
 * An agent's screens on this run, left to right (QA and Security have one); null when it has done nothing here, so its desk
 * keeps the wallpaper. `at` in the run's own words (`turnOf`) says who works now: only their screens move.
 */
export function monitorsOf(t: T, who: OfficeAgent, w: MonitorWork): readonly Monitor[] | null {
  const turn = w.held ? null : turnOf(w.run), live = !!turn && DESK_OF_ROLE[turn] === who, role = live ? turn : ROLE[who];
  if (!live && !w.log.some((e) => e.actor === role && e.title !== "Step started")) return null;
  const mine = live ? w : { ...w, blocks: [] };
  if (who === "qa") return [qaOf(t, mine, live)];
  if (who === "security") return [securityOf(t, mine, live)];
  const since = stepStartedAt(w.log), typing = live ? liveFiles(w.blocks.filter((b) => (b.at ?? since) >= since)) : [];
  if (who === "builder") {
    const typed = typing.filter((f) => !f.file.startsWith(".aidlc/"));
    return [codeOf(t, mine, role, live, typed), terminalOf(t, mine, live, typed)];
  }
  const docs = docsOf(w.log, role, typing), page = pageOf(t, docs, role, live);
  return [page, besidePage(t, mine, role, live, docs, page)];
}

/** The rack's console (§12.12.7a): the latest round's commands with their exit code and time; a failed one shows its last lines. */
export function rackOf(t: T, log: readonly RunEvent[], ci: OfficeScene["ci"], max: number | null): Monitor {
  const rounds = ciRounds(log), end = rounds.at(-1), running = ci === "run", open = running && end?.result !== "running";
  const round = open ? { n: rounds.length + 1, result: "running" as const, checks: [] } : end;
  if (!round) return { look: "rack", id: "rack:none", title: t("net.role.CI"), rows: [plain(t("office.ci.off"))] };
  // Cut off (the worker stopped, or a person paused the run): neither running nor judged.
  const cut = round.result === "running" && ci === "off";
  const rows: Row[] = round.checks.flatMap((c): Row[] => [
    { dot: c.exit == null ? "busy" : c.exit === 0 ? "pass" : "fail", parts: [text(t(`work.ci.kind.${c.kind}`), "strong"), text(`  ${c.command}`, "mute")], end: text(result(t, c), c.exit ? "fail" : "mute") },
    ...(c.exit ? c.lines.filter((l) => l.trim()).slice(-4).map((l): Row => ({ size: "small", parts: masked(t, l, outputTone(l) === "fail" ? "fail" : "mute") })) : []),
  ]);
  if (running) rows.push({ dot: "busy", parts: [text(t("office.ci.run"))] });
  else if (!rows.length) rows.push(plain(t(cut ? "office.ci.off" : "work.ci.noCommands")));
  return { look: "rack", id: `rack:${round.n}`, title: max != null && round.n <= max ? t("work.ci.round", { n: round.n, max }) : t("work.ci.roundN", { n: round.n }),
    ...(cut ? {} : { side: t(`work.ci.result.${running ? "running" : round.result === "running" ? ci === "pass" ? "passed" : "failed" : round.result}`) }), rows, typing: running, live: running, at: "end" };
}

/** The work an agent does on another run than the one on screen (§12.12.7: it shows at work there, not at rest). */
export interface Elsewhere { runId: string; spaceId: string; number: number; title: string; /** What was asked for, in the requester's words. */ text: string; project: string; role: Role }
export type AllElsewhere = Partial<Record<OfficeAgent, Elsewhere>>;
/** The run waits for its turn, so nobody works on it: its last event says so (home-runs.ts `dotState`; a row keeps that one). */
export const queuedNow = (run: Pick<RunState, "log">): boolean => run.log?.at(-1)?.title === "Queued";
/** Who works on another run now, by desk; the first run listed for each. `shown`: the run on screen. */
export function elsewhereOf(rows: readonly AidlcRequestRowDto[], shown: string | null): AllElsewhere {
  const out: AllElsewhere = {};
  for (const x of rows) {
    const run = x.run as unknown as RunState, role = x.id === shown || queuedNow(run) ? null : turnOf(run), who = role && DESK_OF_ROLE[role];
    if (who) out[who] ??= { runId: x.id, spaceId: x.spaceId, number: x.number, title: x.title, text: run.text, project: x.projectName, role };
  }
  return out;
}
/** The scene with them at work: only who has nothing on this run, at their desk. */
export function withElsewhere(scene: OfficeScene, away: AllElsewhere): OfficeScene {
  const who = { ...scene.who };
  let any = false;
  for (const w of Object.keys(away) as OfficeAgent[]) if (atOther(scene, w)) { who[w] = { place: "desk", doing: "work" }; any = true; }
  return any ? { ...scene, who, ...(who.builder !== scene.who.builder ? { builderLabel: null } : {}) } : scene;
}
/** Nothing on this run needs them: their other work shows. */
export const atOther = (scene: OfficeScene, w: OfficeAgent) => scene.who[w].place === "desk" && scene.who[w].doing === "idle";
/** Their screens: the request's name on each, and what they do there as they do it. */
export function elsewhereMonitors(t: T, who: OfficeAgent, e: Elsewhere, blocks: readonly TermBlock[]): readonly Monitor[] {
  const name = `#${e.number} ${e.title}`;
  const work: Monitor = { look: "term", id: `run:${e.runId}`, title: name, side: e.project, at: "end", live: true, typing: true,
    rows: blocks.length ? activityRows(t, blocks, () => false) : [plain(t("work.justStarted"))] };
  if (who === "qa" || who === "security") return [work];
  return [{ look: "doc", id: `about:${e.runId}`, title: e.project, rows: [{ size: "head", parts: [text(name, "strong")] }, ...e.text.split(/\n+/).filter((l) => l.trim()).map((l) => plain(l, "ink"))] }, work];
}

const same = (a: Row | undefined, b: Row | undefined) => JSON.stringify(a) === JSON.stringify(b);
/**
 * The rows of `to` that came after `from` was drawn, in the order they appear on the screen: a list of goals turns in place, a
 * log or a page being written grows at its end (also once its first rows are no longer kept). Empty: the picture is
 * replaced whole, as on the first look; nothing that happened before is played again.
 */
export function freshRows(from: Monitor | null, to: Monitor): number[] {
  if (!from || from.id !== to.id || from.look !== to.look) return [];
  if (to.look === "check") return from.rows.length === to.rows.length ? to.rows.flatMap((r, i) => (same(r, from.rows[i]) ? [] : [i])) : [];
  if (!to.typing && to.look !== "term" && to.look !== "rack") return [];
  // Where the old rows' end meets the new ones: the longest tail of the old that opens the new; its last row may have grown.
  const n = from.rows.length;
  for (let cut = 0; cut < n; cut++) {
    const kept = n - cut;
    if (kept <= to.rows.length && same(from.rows[cut], to.rows[0]) && from.rows.slice(cut).every((r, i) => same(r, to.rows[i]) || (i > 0 && i === kept - 1))) {
      return Array.from({ length: to.rows.length - kept }, (_, i) => kept + i);
    }
  }
  return [];
}

/** A row's words over lines no wider than `width`: broken at spaces, and inside a word only when it is wider than a line itself. */
export function wrapParts(parts: readonly Part[], width: number, measure: (s: string) => number): Part[][] {
  const lines: Part[][] = [[]];
  let used = 0;
  const put = (s: string, ink: Ink, w: number) => { const l = lines.at(-1)!, prev = l.at(-1); if (prev?.ink === ink) prev.text += s; else l.push({ text: s, ink }); used += w; };
  for (const p of parts) for (const word of p.text.match(/\s+|\S+/g) ?? []) {
    let w = measure(word);
    if (used + w <= width) { put(word, p.ink, w); continue; }
    if (/^\s/.test(word)) continue;
    if (used > 0) { lines.push([]); used = 0; }
    let rest = word;
    while (w > width && rest.length > 1) {
      let k = rest.length - 1;
      while (k > 1 && measure(rest.slice(0, k)) > width) k--;
      put(rest.slice(0, k), p.ink, 0); lines.push([]); used = 0;
      rest = rest.slice(k); w = measure(rest);
    }
    put(rest, p.ink, w);
  }
  return lines;
}
