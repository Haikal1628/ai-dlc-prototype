"use client";

import { useEffect, useId, useState } from "react";

/**
 * Logo v2's drawing (PRD 0.71, decision 33 item 7): a rounded tile in --brand-ink with the bold N and the decision dot
 * cut out, so the background shows through. Monochrome. `small` (16 and 20 px) cuts both wider so they don't close up.
 *
 * The opening motion (base.css, `[data-brand-intro]`): the tile fades and grows in, then the dot is cut out. It plays
 * once per full page load: marks drawn by the server and hydrated carry it; a mark mounted later by a client navigation
 * (another layout's sidebar) is drawn whole. Reduced motion draws it whole always.
 */
let played = false;

export function MarkTile({ small = false }: { small?: boolean }) {
  const id = `brand-cut-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [intro] = useState(() => !played);
  useEffect(() => {
    played = true;
  }, []);
  return (
    <g data-brand-intro={intro ? "" : undefined}>
      <mask id={id} maskUnits="userSpaceOnUse">
        <rect width="48" height="48" fill="white" />
        <path d="M15 34 V14 L31 32" fill="none" stroke="black" strokeWidth={small ? 7 : 6} strokeLinecap="round" strokeLinejoin="round" />
        <circle data-brand-hole="" cx="33" cy="15.5" r={small ? 5.4 : 4.6} fill="black" />
      </mask>
      <rect data-brand-tile="" x="3" y="3" width="42" height="42" rx="13" fill="var(--brand-ink)" mask={`url(#${id})`} />
    </g>
  );
}
