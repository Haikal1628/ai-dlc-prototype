import type { ReactNode } from "react";

/**
 * Small pictures for a page with nothing to show (PRD 12.7, the catalogue of 17 Dec 2026, mockup tampilan-kosong): each
 * tells what happens there, moves gently (base.css, `[data-slot=state-art]`) and stands still with reduced motion. No words in them, so
 * they read the same in every language; the title beside them says it. The backdrop is logo v2's rounded grid.
 */
export type StateArtKind = "projects" | "waits" | "request" | "members" | "search" | "error" | "missing";

const LINE = "var(--line-strong)", ACC = "var(--brand-accent)", CARD = "var(--card)", TRAY = "var(--tray)", INK = "var(--fg-3)";
const round = { strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ART: Record<StateArtKind, ReactNode> = {
  // Two tiles are there; the next project lands in the third place.
  projects: <>
    <g fill={CARD} stroke={LINE} strokeWidth="1.6"><rect x="72" y="18" width="26" height="26" rx="8" /><rect x="102" y="18" width="26" height="26" rx="8" /><rect x="87" y="48" width="26" height="26" rx="8" strokeDasharray="4 4" /></g>
    <g className="art-land"><rect x="87" y="48" width="26" height="26" rx="8" fill={ACC} /><circle cx="105.5" cy="55.5" r="3" fill={CARD} /></g>
  </>,
  // A decision drops into the tray, then the tick is drawn.
  waits: <>
    <rect x="62" y="46" width="76" height="32" rx="10" fill={CARD} stroke={LINE} strokeWidth="1.6" />
    <g className="art-land"><rect x="72" y="34" width="56" height="24" rx="7" fill={TRAY} stroke={ACC} strokeWidth="1.4" /><path d="M80 43h30M80 49h18" stroke={ACC} strokeWidth="2" {...round} /></g>
    <circle cx="146" cy="26" r="11" fill="var(--healthy-soft)" /><path className="art-tick" d="M141 26l4 4 7-8" pathLength={1} fill="none" stroke="var(--healthy-ink)" strokeWidth="2.2" {...round} />
  </>,
  // An idea flies, as a paper plane, to New request.
  request: <>
    <rect x="122" y="16" width="44" height="22" rx="8" fill="var(--action)" /><path d="M144 22v10M139 27h10" stroke="var(--action-fg)" strokeWidth="2" {...round} />
    <path d="M40 76c22 2 44-8 66-32" fill="none" stroke={LINE} strokeWidth="1.6" strokeDasharray="3 5" {...round} />
    <path className="art-fly" d="M88 58l28-13-10 28-4.5-11z" fill={CARD} stroke={ACC} strokeWidth="1.8" {...round} />
  </>,
  // Three seats fill one after another.
  members: <>{[60, 100, 140].map((x, i) => (
    <g key={x}><circle cx={x} cy="46" r="16" fill="none" stroke={LINE} strokeWidth="1.6" strokeDasharray="4 4" />
      <g className="art-seat" data-n={i}><circle cx={x} cy="46" r="16" fill={TRAY} stroke={ACC} strokeWidth="1.6" /><circle cx={x} cy="41.5" r="4.5" fill={ACC} /><path d={`M${x - 8} 55a8 6.5 0 0 1 16 0`} fill={ACC} /></g></g>
  ))}</>,
  // The search field with its cursor, and the filters that can go.
  search: <>
    <rect x="42" y="24" width="116" height="26" rx="9" fill={CARD} stroke={ACC} strokeWidth="1.6" /><circle cx="56" cy="36" r="4.5" fill="none" stroke={INK} strokeWidth="1.8" /><path d="M59.5 39.5l3 3" stroke={INK} strokeWidth="1.8" {...round} />
    <path d="M70 37h34" stroke={LINE} strokeWidth="3" {...round} /><path className="art-blink" d="M110 31v12" stroke={ACC} strokeWidth="1.6" {...round} />
    {[42, 92].map((x) => <g key={x}><rect x={x} y="60" width="44" height="16" rx="8" fill={TRAY} /><path d={`M${x + 9} 68h16`} stroke={INK} strokeWidth="2" {...round} /><path d={`M${x + 32} 65.5l5 5M${x + 37} 65.5l-5 5`} stroke={INK} strokeWidth="1.4" {...round} /></g>)}
  </>,
  // Your screen and the server, with the line between them cut.
  error: <>
    <g fill={CARD} stroke={LINE} strokeWidth="1.6"><rect x="34" y="32" width="42" height="28" rx="6" /><path d="M48 66h14M55 60v6" {...round} /><rect x="126" y="28" width="38" height="17" rx="5" /><rect x="126" y="49" width="38" height="17" rx="5" /></g>
    <g fill={INK}><circle cx="134" cy="36.5" r="2" /><circle cx="134" cy="57.5" r="2" /></g>
    <path d="M78 47h12M112 47h12" stroke={LINE} strokeWidth="1.6" strokeDasharray="3 3" />
    <g className="art-bob"><circle cx="101" cy="47" r="10" fill="var(--down-soft)" /><path d="M97.5 43.5l7 7M104.5 43.5l-7 7" stroke="var(--down-ink)" strokeWidth="2" {...round} /></g>
  </>,
  // The place where it should be, looked at closely.
  missing: <>
    <rect x="68" y="14" width="50" height="62" rx="9" fill={CARD} stroke={LINE} strokeWidth="1.6" strokeDasharray="4 4" />
    <g className="art-bob"><path d="M127 65l10 10" stroke={ACC} strokeWidth="3" {...round} /><circle cx="117" cy="55" r="14" fill={CARD} stroke={ACC} strokeWidth="2" /><path d="M113 51.5a4 4 0 1 1 5.5 3.7c-1 .5-1.5 1-1.5 2.3" fill="none" stroke={ACC} strokeWidth="1.8" {...round} /><circle cx="117" cy="61" r="1.2" fill={ACC} /></g>
  </>,
};

/** The faint rounded grid behind each picture. */
const GRID = Array.from({ length: 12 }, (_, i) => <rect key={i} x={6 + (i % 6) * 32} y={i < 6 ? 14 : 46} width="28" height="28" rx="8" />);

export function StateArt({ kind }: { kind: StateArtKind }) {
  return (
    <svg data-slot="state-art" data-art={kind} aria-hidden="true" viewBox="0 0 200 92" className="h-24 w-52 overflow-visible">
      <g fill="none" stroke="var(--line)" strokeWidth="1" opacity="0.55">{GRID}</g>
      {ART[kind]}
    </svg>
  );
}
