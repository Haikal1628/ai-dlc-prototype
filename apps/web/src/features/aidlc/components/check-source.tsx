"use client";
import { memo, useEffect, useRef, type ReactNode } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { CodeIcon, SearchIcon } from "@starterkit/ui/ui/icons";
import { TYPING } from "@starterkit/ui/motion";
import type { CheckEvent, Hit, LogInk, Source } from "../checks-model";
import { logWords } from "../checks-model";
import { codeTokens, langOf, type CodeKind } from "../code-tokens";
import { useT } from "../i18n/lang";
import { useStick } from "../use-stick";
import { useTyped } from "../use-typed";
import { Masked } from "./masked";

const INK: Record<CodeKind, string> = { keyword: "text-code-pink", fn: "text-code-cyan", string: "text-code-mint", comment: "text-code-mute italic", plain: "" };
const LOG_INK: Record<LogInk, string> = { cyan: "text-code-cyan", mint: "text-code-mint", gold: "text-code-gold", red: "text-code-red", pink: "text-code-pink" };
export const PanelHead = ({ icon, children }: { icon: Parameters<typeof Icon>[0]["icon"]; children: ReactNode }) => (
  <div className="flex min-w-0 items-center gap-2 border-b border-code-sep px-5 py-2 text-caption text-code-mute"><Icon icon={icon} size={16} className="size-4 shrink-0" />{children}</div>
);

/** What a marked line says beside it: who marked it, and at the end what the Security Engineer made of it. */
function Said({ hit }: { hit: Hit }) {
  const t = useT(), v = hit.verdict;
  return (
    <p data-slot="check-hit" className="m-0 flex items-start gap-2 py-1 pr-4 pl-16 font-sans text-caption">
      <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", v ? (v.real ? "bg-code-red" : "bg-code-mute") : "bg-code-gold")} />
      <span className={v ? (v.real ? "text-code-red" : "text-code-mute") : "text-code-gold"}>{v ? (v.real ? t("checks.work.real", { title: v.title }) : t("checks.work.aside", { reason: v.reason })) : t("checks.work.flaggedBy", { tool: hit.tool })}</span>
    </p>
  );
}

const Line = memo(function Line({ no, text, file, tone, dim }: { no: number; text: string; file: string; tone: "bad" | "warn" | "aside" | "read" | null; dim: boolean }) {
  const lang = langOf(file);
  return (
    <div data-line={no} data-hit={tone && tone !== "read" ? tone : undefined}
      className={cn("grid grid-cols-[3rem_minmax(0,1fr)] border-l-2 pr-4 pl-1.5 transition-opacity duration-(--dur-enter)", tone === "bad" ? "border-code-red bg-code-del" : tone === "warn" ? "border-code-gold bg-code-surface" : tone === "aside" ? "border-code-mute bg-code-surface" : tone === "read" ? "border-code-cyan" : "border-transparent", dim && "opacity-45")}>
      <span className="pr-3 text-right text-code-mute tabular select-none">{no}</span>
      <span className="whitespace-pre-wrap [overflow-wrap:anywhere]"><Masked line={text} render={(x) => codeTokens(x, lang).map((k, i) => (k.kind === "plain" ? k.text : <span key={i} className={INK[k.kind]}>{k.text}</span>))} /></span>
    </div>
  );
});

/**
 * The code under the eye of the check (K-12): the pieces of the file a scanner marked or the Security Engineer opened, with
 * their own line numbers, never the whole file. `looking`: someone is at it now, so a band passes over it and the lines
 * not being read step back. Its secrets were blanked by the engine before they were sent.
 */
export function CheckSource({ source: s, looking, small = false }: { source: Source; looking: boolean; small?: boolean }) {
  const t = useT(), box = useRef<HTMLDivElement>(null);
  const reading = looking && s.span, at = (reading ? s.span!.from : s.hits.find((h) => h.verdict?.real)?.line ?? s.hits.at(-1)?.line) ?? null;
  const read = (no: number) => !!s.span && no >= s.span.from && no <= s.span.to;
  // The line it is about comes into view, a third down: what stands above it tells where one is.
  useEffect(() => {
    const el = box.current, line = at && el?.querySelector<HTMLElement>(`[data-line="${at}"]`);
    if (el && line) el.scrollTop = Math.max(0, line.offsetTop - el.clientHeight / 3);
  }, [s.file, at]);
  return (
    <section aria-label={t("checks.work.source")} className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
      <PanelHead icon={CodeIcon}>
        <span className="min-w-0 truncate font-mono text-body-sm text-code-ink">{s.file}</span>
        {reading && <span className="ml-auto flex shrink-0 items-center gap-2 text-code-cyan"><span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-code-cyan" />{t("checks.work.reading")}, {t("checks.work.lines", { a: s.span!.from, b: s.span!.to })}</span>}
      </PanelHead>
      {!s.parts.length ? <Blank>{t(s.hidden ? "checks.work.hidden" : "checks.work.noCode")}{s.hits.map((h, i) => <Said key={i} hit={h} />)}</Blank> : (
        <div className="relative min-h-0">
          <div ref={box} className={cn("scroll-quiet absolute inset-0 overflow-auto py-2 font-mono text-body-sm text-code-ink", small && "text-caption")}>
            {s.parts.map((p, i) => (
              <div key={p.from} className={cn(i > 0 && "mt-2 border-t border-code-sep pt-2")}>
                {p.lines.map((text, n) => {
                  const no = p.from + n, hits = s.hits.filter((h) => h.line === no), real = hits.some((h) => h.verdict?.real), aside = hits.length > 0 && hits.every((h) => h.verdict && !h.verdict.real);
                  return (
                    <div key={no}>
                      <Line no={no} text={text} file={s.file} tone={real ? "bad" : aside ? "aside" : hits.length ? "warn" : reading && read(no) ? "read" : null} dim={!!reading && !read(no) && !hits.length} />
                      {hits.map((h, k) => <Said key={k} hit={h} />)}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {looking && <Sweep />}
        </div>
      )}
    </section>
  );
}
const Blank = ({ children }: { children: ReactNode }) => <div className="grid content-center justify-items-center gap-1 scroll-quiet overflow-auto p-6 text-center font-sans text-body-sm text-code-mute">{children}</div>;
/** The scanner's band: down over the code and again, only while something is really being looked at. None with reduced motion. */
const Sweep = () => <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden"><span data-slot="scan-sweep" className="absolute inset-0"><span className="absolute inset-x-0 bottom-0 h-10 border-b-2 border-code-cyan bg-code-cyan/10" /></span></span>;

/** A scanner at work that has marked nothing yet: it says what it goes through, and shows no file it was not told of. */
export function CheckScanning({ tool, files }: { tool: string; files: number | null }) {
  const t = useT();
  return (
    <section aria-label={t("checks.work.source")} className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
      <PanelHead icon={SearchIcon}><span className="text-body-sm text-code-ink">{tool}</span></PanelHead>
      <div className="relative grid min-h-0">
        <Blank><p className="m-0 text-body text-code-ink">{files === null ? t("checks.work.scanningAll", { tool }) : t("checks.work.scanning", { tool, n: files })}</p><p className="m-0 max-w-100">{t("checks.work.noFlag")}</p></Blank>
        <Sweep />
      </div>
    </section>
  );
}
export function CheckNoSource() {
  const t = useT();
  return <section aria-label={t("checks.work.source")} className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]"><PanelHead icon={CodeIcon}>{t("checks.work.source")}</PanelHead><Blank>{t("checks.work.noFlag")}</Blank></section>;
}

/** What the check does, line by line; what is new is typed letter by letter, what was there already shows at once. */
export function CheckLog({ events, live, tail, empty }: { events: readonly CheckEvent[]; live: boolean; /** Only the last few, for the small panel. */ tail?: number; empty: ReactNode }) {
  const t = useT();
  const rows = events.map((e) => ({ seq: e.seq, ...logWords(t, e.what) })), total = rows.reduce((n, r) => n + r.head.length + r.rest.length, 0);
  const shown = useTyped(total, { whole: true, within: TYPING.live });
  const { ref, onScroll } = useStick<HTMLDivElement>(shown, live);
  // Where each line ends in what is typed so far.
  const ends = rows.reduce<number[]>((l, r) => [...l, (l.at(-1) ?? 0) + r.head.length + r.rest.length], []);
  const typed = rows.flatMap((r, i) => { const from = ends[i - 1] ?? 0; return shown > from ? [{ ...r, n: shown - from, last: live && shown < total ? shown <= ends[i]! : live && i === rows.length - 1 }] : []; });
  if (!typed.length) return <p className="m-0 p-5 font-sans text-body-sm text-code-mute">{empty}</p>;
  return (
    <div ref={ref} onScroll={onScroll} className={cn("scroll-quiet min-h-0 overflow-auto font-mono text-body-sm text-code-ink", tail && "flex flex-col justify-end overflow-hidden py-2")}>
      {(tail ? typed.slice(-tail) : typed).map((r) => (
        <div key={r.seq} className={cn("pr-5 pl-10", tail ? "truncate py-0.5" : "border-b border-code-sep py-2 wrap-anywhere last:border-b-0")}>
          <span aria-hidden="true" className={cn("-ml-5 inline-block w-5", LOG_INK[r.ink])}>❯</span>
          {r.head && <span className={cn("font-medium", LOG_INK[r.ink])}>{r.head.slice(0, r.n)}</span>}
          <span className={r.head ? undefined : "font-sans"}><Masked line={r.rest.slice(0, Math.max(0, r.n - r.head.length))} /></span>
          {r.last && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-code-cyan align-middle" />}
        </div>
      ))}
    </div>
  );
}
