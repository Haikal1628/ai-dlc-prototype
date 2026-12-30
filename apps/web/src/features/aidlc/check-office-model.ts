import type { CheckState, CheckStep } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { firstOf, logWords, resultOf, sourcesOf, stepsOf, whoOf, type CheckEvent, type LogInk, type Shown, type Source } from "./checks-model";
import { codeTokens, langOf } from "./code-tokens";
import { hiddenParts } from "./hidden-model";
import type { T } from "./i18n";
import type { Dash } from "./office-dash";
import { restScene, type OfficeScene } from "./office-model";
import type { Dot, Ink, Monitor, Part, Row, Screens } from "./office-monitor";

/** The 3D office at a security check (PRD 19.9), made of what the check told and nothing else. Pure; `check-office.tsx` shows it. */
export function checkScene(now: CheckStep | null, state: CheckState): OfficeScene {
  const rest = restScene(), scanning = !!now && now !== "copy" && now !== "review", done = state === "done";
  return {
    ...rest, stage: done ? "done" : scanning ? "ci" : now === "review" ? "qa" : "rest", ci: scanning ? "run" : now === "review" || done ? "pass" : "off",
    who: { ...rest.who, security: { place: "desk", doing: now === "review" ? "work" : now ? "wait" : "idle" } },
  };
}
export const checkWall = (t: T, steps: readonly CheckStep[], now: CheckStep | null, state: CheckState): Pick<Dash, "steps" | "step" | "line"> => ({
  steps: steps.map((s) => t(`checks.step.${s}`)), step: now ? steps.indexOf(now) : state === "done" ? steps.length : null,
  line: now ? t(`checks.doing.${now}`) : t(state === "done" ? "checks.office.done" : `checks.state.${state}`),
});

const DOT: Record<Shown, Dot> = { done: "pass", partly: "warn", unchecked: "warn", running: "busy", waiting: "open", off: "open" };
const INK: Record<LogInk, Ink> = { cyan: "prompt", mint: "pass", gold: "warn", red: "fail", pink: "strong" };
const KEPT = 60;

/** The opened code as the desk's screen draws it: its own line numbers, the marked lines banded. */
function codeRows(t: T, s: Source): Row[] {
  const lang = langOf(s.file);
  return s.parts.flatMap((p) => p.lines.flatMap((line, n): Row[] => {
    const no = p.from + n, hit = s.hits.find((h) => h.line === no), read = !!s.span && no >= s.span.from && no <= s.span.to;
    const parts = hiddenParts(line).flatMap((x): Part[] => ("text" in x ? codeTokens(x.text.replace(/\t/g, "  "), lang).map((k) => ({ text: k.text, ink: k.kind === "plain" ? "ink" as const : k.kind })) : [{ text: `[${t(`ui.run.hidden.${x.hidden}`)}]`, ink: "hidden" }]));
    const said = hit && (hit.verdict ? (hit.verdict.real ? t("checks.work.real", { title: hit.verdict.title }) : t("checks.work.aside", { reason: hit.verdict.reason })) : t("checks.work.flaggedBy", { tool: hit.tool }));
    return [{ no, parts, ...(hit ? { band: hit.verdict?.real ? "del" as const : "active" as const, sub: said } : read ? { band: "active" as const } : {}) }];
  }));
}

export function checkMonitors(t: T, c: SecurityCheckDto, events: readonly CheckEvent[]): Screens {
  const st = stepsOf(c), working = st.review === "running", scanning = (["secrets", "code", "libraries"] as const).some((s) => st[s] === "running");
  const { files, now } = sourcesOf(events, c.report), open = files.find((f) => f.file === (working ? now : firstOf(files)) && f.parts.length > 0);
  const rows = open ? codeRows(t, open) : [], at = Math.max(0, rows.findIndex((r) => r.band) - 3);
  const talk = events.filter((e) => e.step === "review").slice(-KEPT).map((e): Row => { const w = logWords(t, e.what); return { parts: [{ text: w.head, ink: INK[w.ink] }, { text: w.rest, ink: "ink" }] }; });
  const code: Monitor | null = open && (working || c.report) ? { look: "code", id: `check:${open.file}`, title: open.file.split("/").pop()!, files: files.slice(-7).map((f) => ({ name: f.file.split("/").pop()!, on: f === open })), rows, at, live: working } : null;
  const said: Monitor = c.report
    ? { look: "sec", id: "check:found", title: t("checks.kpi.found"), side: String(c.report.findings.length), rows: c.report.findings.length ? c.report.findings.map((f): Row => ({ dot: f.level === "Low" ? "open" : f.level === "Medium" ? "warn" : "fail", parts: [{ text: f.title, ink: "ink" }], sub: f.places[0] && `${f.places[0].file}${f.places[0].line ? `:${f.places[0].line}` : ""}` })) : [{ dot: "pass", parts: [{ text: t("checks.out.none"), ink: "ink" }] }] }
    : { look: "sec", id: "check:review", title: t("checks.step.review"), at: "end", live: working, typing: working, rows: talk.length ? talk : [{ parts: [{ text: t("checks.office.wait"), ink: "mute" }] }] };
  const rack = (["copy", "secrets", "code", "libraries"] as const).map((s): Row => ({ dot: DOT[st[s]], parts: [{ text: whoOf(t, s), ink: "strong" }, { text: `  ${st[s] === "running" || st[s] === "waiting" ? t(`checks.step.${s}`) : resultOf(t, c, events, s, st[s])}`, ink: "mute" }] }));
  return { desks: { security: code ? [code, said] : [said] }, rack: { look: "rack", id: "check:rack", title: t("checks.office.rack"), side: t(scanning ? "checks.state.running" : st.copy === "running" ? "checks.state.pending" : "checks.state.done"), rows: rack, typing: scanning, live: scanning } };
}
