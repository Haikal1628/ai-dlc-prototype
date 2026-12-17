"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import { Button } from "@starterkit/ui/ui/button";

const LABEL = "Switch theme";
/** The sun's eight rays, from the top clockwise (mockup theme-button.html). */
const RAYS = [[12, 1.5, 12, 4.5], [19.4, 4.6, 17.3, 6.7], [22.5, 12, 19.5, 12], [19.4, 19.4, 17.3, 17.3], [12, 22.5, 12, 19.5], [4.6, 19.4, 6.7, 17.3], [1.5, 12, 4.5, 12], [4.6, 4.6, 6.7, 6.7]] as const;

/**
 * The theme as a drawing (PRD 0.48): the sun in light, the moon in dark. Both are drawn and the `.dark` class shows one,
 * so the server needs no theme and nothing flickers. `enter` plays the switch: the sun rises and draws its rays one by
 * one with a glow, the moon swings in and its three stars pop; on hover the rays turn and the stars twinkle. The motion
 * lives in base.css ("theme glyph"); reduced motion keeps a fade.
 */
export function ThemeGlyph({ enter = false, show, className }: { enter?: boolean; show?: "sun" | "moon"; className?: string }) {
  return (
    <svg data-slot="theme-glyph" data-enter={enter ? "" : undefined} data-show={show} viewBox="0 0 24 24" aria-hidden="true" className={className ?? "size-5 overflow-visible"}>
      <g className="theme-sun">
        <circle className="theme-glow" cx="12" cy="12" r="5" />
        <g className="theme-rays">
          {RAYS.map(([x1, y1, x2, y2], i) => <line key={i} className="theme-ray" style={{ "--i": i } as React.CSSProperties} x1={x1} y1={y1} x2={x2} y2={y2} />)}
        </g>
        <circle className="theme-core" cx="12" cy="12" r="4.6" />
      </g>
      <g className="theme-moon">
        <path className="theme-moon-body" d="M13.5 4A8.5 8.5 0 1 0 20.5 16.2 7 7 0 0 1 13.5 4Z" />
        <path className="theme-star" style={{ "--i": 0 } as React.CSSProperties} d="M19.5 0.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" />
        <path className="theme-star" style={{ "--i": 1 } as React.CSSProperties} d="M23 9.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" />
        <circle className="theme-star" style={{ "--i": 2 } as React.CSSProperties} cx="16.2" cy="9.6" r="1" />
      </g>
    </svg>
  );
}

/**
 * The theme in the top bar (decision 33; Alvien 17 Dec: in the bar and still in the account menu of the sidebar footer).
 * One press switches light and dark and plays the new theme's entrance; a later press replays it (a new drawing).
 */
export function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const [presses, setPresses] = useState(0);
  return (
    <Button type="button" variant="secondary" size="icon" aria-label={LABEL} title={LABEL} className="shrink-0"
      onClick={() => { setTheme(resolvedTheme === "dark" ? "light" : "dark"); setPresses((n) => n + 1); }}>
      <ThemeGlyph key={presses} enter={presses > 0} />
    </Button>
  );
}
