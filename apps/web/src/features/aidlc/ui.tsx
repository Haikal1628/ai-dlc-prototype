"use client";

import Link from "next/link";
import { cn } from "@starterkit/ui/lib/cn";
import { Notice } from "@starterkit/ui/ds/notice";
import { Badge, type BadgeTone } from "@starterkit/ui/ui/badge";
import { Button } from "@starterkit/ui/ui/button";
import { EVIDENCE, STATIONS, clock, ref, stationOf, status, type LogEv, type Req, type Risk, type Tone } from "./model";

/**
 * The AI-DLC prototype's parts, drawn with the kit's own: Badge for chips, Notice for notes, the Panel shape (a tray
 * around a card) for cards, the kit's Button. Colour carries meaning on every screen and comes from the kit's health
 * states (--color-dlc-* names them in base.css): an agent or the system at work = progress, a human gate = degraded,
 * verified = healthy, failed = down.
 */

const BADGE: Record<Tone, BadgeTone> = { agent: "accent", gate: "warning", done: "success", bad: "danger", neutral: "neutral" };
const NOTICE = { agent: "info", gate: "warn", done: "success", bad: "error", neutral: "info" } as const;

/** `code`, **bold** and [[R01]] (an evidence chip) in model copy; everything else is plain text. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[\[R\d\d\]\])/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("`") && p.endsWith("`")) return <Code key={i}>{p.slice(1, -1)}</Code>;
        if (p.startsWith("**")) return <b key={i} className="font-semibold">{p.slice(2, -2)}</b>;
        if (p.startsWith("[[")) return <Evidence key={i} id={p.slice(2, -2)} />;
        return p;
      })}
    </>
  );
}

export const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded-xs bg-dlc-soft px-1 font-mono text-mono text-dlc-ink whitespace-nowrap">{children}</code>
);

export function Evidence({ id, named = false }: { id: string; named?: boolean }) {
  const e = EVIDENCE[id];
  return (
    <span title={e ? `${id} · ${e[0]}: ${e[1]}` : id} className="rounded-xs bg-dlc-agent-soft px-1.5 font-mono text-mono font-semibold whitespace-nowrap text-dlc-agent-note">
      {id}{named && e ? ` · ${e[0]}` : ""}
    </span>
  );
}

/** A chip: the kit's Badge; `dot` marks a live state (waiting, running, failed), never decoration. */
export function Pill({ tone = "neutral", dot = false, children }: { tone?: Tone; dot?: boolean; children: React.ReactNode }) {
  return <Badge tone={BADGE[tone]} dot={dot}>{children}</Badge>;
}

export function StatusPill({ r }: { r: Req }) {
  const [label, tone] = status(r);
  return <Pill tone={tone} dot={tone !== "done" && tone !== "neutral"}>{label}</Pill>;
}
const RISK: Record<Risk, Tone> = { High: "bad", Medium: "gate", Low: "neutral" };
export const RiskPill = ({ risk }: { risk: Risk }) => <Pill tone={RISK[risk]}>{risk}</Pill>;

/** The tray around the card (the kit's Panel / CardSurface); a tone tints the tray only, the card stays white. */
const TRAY: Record<Tone | "plain" | "decide", string> = {
  plain: "bg-tray border-line",
  neutral: "bg-tray border-line",
  decide: "bg-dlc-gate-soft border-dlc-gate-line",
  agent: "bg-dlc-agent-soft border-dlc-agent-line",
  gate: "bg-dlc-gate-soft border-dlc-gate-line",
  done: "bg-dlc-done-soft border-dlc-done-line",
  bad: "bg-dlc-bad-soft border-dlc-bad-line",
};
export function Card({ title, sub, right, tone = "plain", foot, className, children, id }: {
  title?: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; tone?: Tone | "plain" | "decide"; foot?: React.ReactNode; className?: string; children?: React.ReactNode; id?: string;
}) {
  return (
    <section id={id} className={cn("flex min-w-0 flex-col rounded-xl border p-tray", TRAY[tone], className)}>
      {(title || right) && (
        <header className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-1.5">
          {title && <h2 className="text-title-3 text-fg">{title}</h2>}
          {sub && <p className="min-w-0 grow basis-48 text-body-sm text-fg-3 max-md:order-last max-md:basis-full"><span aria-hidden="true" className="mr-2 text-fg-4 max-md:hidden">·</span>{sub}</p>}
          {right && <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>}
        </header>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border border-line bg-card p-card">
        {children}
        {foot && <footer className="flex flex-wrap items-center gap-3 border-t border-line pt-3">{foot}</footer>}
      </div>
    </section>
  );
}

/** A note: the kit's Notice (its icon per tone and its hidden "Warning: " style label for screen readers). */
export function Note({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <Notice tone={NOTICE[tone]}>{children}</Notice>;
}

type Kind = "primary" | "secondary" | "ghost" | "warn" | "danger" | "create";
/** The kit's Button variants: primary = the page's main action, danger = a negative decision (Reject: `caution`). */
const VARIANT = { primary: "default", secondary: "secondary", ghost: "ghost", danger: "caution", warn: "secondary", create: "create" } as const;
/** The one colour the kit has no variant for: the demo's "fail again" buttons are amber, the human-gate colour. */
const WARN = "border-dlc-gate-line bg-dlc-gate-soft text-dlc-gate-note hover:bg-dlc-gate-soft hover:brightness-95";

/** A demo action. Disabled, it stays focusable (aria-disabled) and says why next to it (`why`), not only in a tooltip. */
export function Btn({ kind = "secondary", type = "button", onClick, disabled, why, className, children }: {
  kind?: Kind; type?: "button" | "submit"; onClick?: () => void; disabled?: boolean; why?: string; className?: string; children: React.ReactNode;
}) {
  return (
    <Button type={type} variant={VARIANT[kind]} onClick={disabled ? undefined : onClick} aria-disabled={disabled || undefined} title={disabled ? why : undefined}
      className={cn("pointer-coarse:min-h-11", kind === "warn" && WARN, disabled && "cursor-not-allowed opacity-40 active:scale-100", className)}>
      {children}
    </Button>
  );
}
export function LinkBtn({ kind = "secondary", href, className, children }: { kind?: Kind; href: string; className?: string; children: React.ReactNode }) {
  return (
    <Button asChild variant={VARIANT[kind]} className={cn("pointer-coarse:min-h-11 no-underline", kind === "warn" && WARN, className)}>
      <Link href={href}>{children}</Link>
    </Button>
  );
}

export function Kv({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-body-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="font-medium text-dlc-mute">{k}</dt>
          <dd className="mb-2 text-dlc-ink sm:mb-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="scroll-quiet max-w-full overflow-x-auto rounded-md border border-dlc-line">
      <table className="w-full border-collapse text-body-sm tabular-nums">
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col" className="bg-dlc-soft px-3.5 py-2.5 text-left text-label whitespace-nowrap text-dlc-ink-2">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className="border-t border-dlc-line px-3.5 py-3 align-middle text-dlc-ink">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Ok = ({ ok = true }: { ok?: boolean }) => (
  <span className={cn("font-bold", ok ? "text-dlc-done" : "text-dlc-bad")} aria-label={ok ? "lolos" : "gagal"}>{ok ? "✓" : "✕"}</span>
);

export function Checks({ items }: { items: (string | { ok: boolean; text: string })[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-body-sm">
      {items.map((it, i) => {
        const o = typeof it === "string" ? { ok: true, text: it } : it;
        return <li key={i} className="flex items-start gap-2"><Ok ok={o.ok} /><span className="min-w-0 flex-1"><Rich text={o.text} /></span></li>;
      })}
    </ul>
  );
}

export function PageHead({ title, sub, right }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex min-w-60 flex-1 flex-col gap-1">
        <h1 className="text-title-1 text-dlc-ink">{title}</h1>
        {sub && <p className="text-body text-dlc-ink-2">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

/**
 * The identity motif: the six stations of the research doc with the three human gates as amber markers. The bar
 * segment of the current station is blue (red after a rollback); finished ones turn green as the run moves.
 */
export function Progress({ r }: { r: Req }) {
  const i = stationOf(r), bad = r.stage === "rollback" || (r.stage === "rejected" && !r.closed), st = STATIONS[i];
  return (
    <div className="flex flex-col gap-2.5" role="status">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-label text-dlc-ink-2">{ref(r)} · {i < STATIONS.length ? `tahap ${i + 1} dari ${STATIONS.length}` : "semua tahap selesai"}</span>
        <b className="text-title-2 font-semibold text-dlc-ink">{r.stage === "rollback" ? "Rollback" : st ? st.name : "Selesai"}</b>
        <span className="text-body-sm text-dlc-ink-2">{status(r)[2]}</span>
      </div>
      <div className="grid grid-cols-6 gap-1" aria-hidden="true">
        {STATIONS.map((x, k) => (
          <i key={x.name} className={cn("h-2 rounded-full transition-colors duration-(--dur-slow)",
            k < i ? "bg-dlc-done" : k === i ? (bad ? "bg-dlc-bad ring-3 ring-dlc-bad-soft" : "bg-dlc-agent ring-3 ring-dlc-agent-soft") : "bg-dlc-line")} />
        ))}
      </div>
      <div className="hidden grid-cols-6 gap-1 text-caption text-dlc-mute md:grid">
        {STATIONS.map((x, k) => (
          <span key={x.name} className={cn("truncate text-center", k === i && "font-semibold text-dlc-ink")}>
            {x.name}{x.gate && <> · <b className="font-bold text-dlc-gate">{x.gate}</b></>}
          </span>
        ))}
      </div>
    </div>
  );
}

const WHO: Record<LogEv["who"], [string, string]> = {
  AI: ["AI", "bg-dlc-agent-soft text-dlc-agent-note"], H: ["OR", "bg-dlc-gate-soft text-dlc-gate-note"], Sys: ["SYS", "bg-tray text-fg-2"], X: ["!", "bg-dlc-bad-soft text-dlc-bad-note"],
};
/** Who did what: AI = an agent, OR = a person (orang), SYS = the pipeline, ! = a failure. */
export interface TimelineEv { who: LogEv["who"]; title: string; text: string; at?: number }
export function Timeline({ events }: { events: TimelineEv[] }) {
  if (!events.length) return <p className="text-caption text-dlc-mute">Belum ada aktivitas. Langkah ini masih antre.</p>;
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {events.map((e, i) => (
        <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-start gap-2.5 py-2 text-body-sm">
          <span aria-label={{ AI: "agent", H: "manusia", Sys: "sistem", X: "gagal" }[e.who]} className={cn("grid size-7 place-items-center rounded-sm text-caption font-semibold", WHO[e.who][1])}>{WHO[e.who][0]}</span>
          <div className="min-w-0">
            <b className="font-semibold text-dlc-ink"><Rich text={e.title} /></b>
            {e.text && <span className="block text-dlc-ink-2"><Rich text={e.text} /></span>}
          </div>
          {e.at ? <time dateTime={new Date(e.at).toISOString()} className="text-caption whitespace-nowrap text-dlc-mute">{clock(e.at)}</time> : null}
        </li>
      ))}
    </ol>
  );
}

/** A folded section: the details the decision does not need up front. */
export function Fold({ summary, children, open }: { summary: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group">
      <summary className="cursor-pointer rounded-sm text-body-sm font-medium text-primary-ink outline-none hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary">{summary}</summary>
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </details>
  );
}
