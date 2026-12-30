"use client";

import type { CSSProperties } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { NewOrderMark } from "@/components/brand";
import { useT } from "../i18n/lang";
import css from "./office-loader.module.css";

/** How far the office is: its code on the way, the scene being built, its shaders, its first picture. */
export type LoadStep = 0 | 1 | 2 | 3;
/** In seconds: the logo is drawn before the scene is built (building holds up the page), the loader stays at least this long, its
 * last line stands a moment, and after a while it says that it takes long. */
export const LOAD = { logo: 1.25, least: 1.7, last: 0.25, slow: 8 } as const;
/** The office behind the clouds comes nearer with this. */
export const NEAR = css.near;
/** Each puff: where its middle is, in percent of the screen, and how wide it is. */
const PUFFS = [
  [50, 50, 62], [22, 28, 48], [78, 28, 48], [22, 74, 50], [78, 74, 50], [50, 6, 44], [50, 96, 46], [0, 50, 40], [100, 50, 40],
  [2, 2, 38], [98, 2, 38], [2, 98, 38], [98, 98, 38], [36, 48, 40], [64, 52, 40],
] as const;

/**
 * What stands over the office until its first picture is drawn (PRD §12.12.7a): nobody sees it being built. The logo, a line from
 * office life (never about the request: its scene is not up yet) and how far it is; then all of it goes and the screen parts like
 * clouds. `onGone` once the last puff is away.
 */
export function OfficeLoader({ step, slow, leaving, onGone }: { step: LoadStep; slow: boolean; leaving: boolean; onGone: () => void }) {
  const t = useT();
  return (
    <div data-slot="office-loader" data-leaving={leaving || undefined} className={cn(css.loader, leaving && css.leaving)}>
      {leaving && (
        <div aria-hidden="true" className={css.clouds}>
          <b />
          {PUFFS.map(([x, y, wide], i) => {
            const far = Math.hypot(x - 50, y - 50) || 1;
            return <i key={i} onAnimationEnd={i === PUFFS.length - 1 ? onGone : undefined}
              style={{ left: `${x}%`, top: `${y}%`, width: `${wide}vmax`, height: `${wide}vmax`, "--to-x": `${((x - 50) / far) * 60}vw`, "--to-y": `${((y - 50) / far) * 60}vh` } as CSSProperties} />;
          })}
        </div>
      )}
      <div role="status" className={css.middle}>
        <NewOrderMark className={css.mark} />
        <span key={step} className={cn(css.line, "text-label text-fg-2")}>{t(`office.load.${step}`)}</span>
        <span aria-hidden="true" className={css.bar}><i style={{ transform: `scaleX(${(step + 1) / 4})` }} /></span>
        <span className="min-h-5 text-body-sm text-fg-3">{slow && <span className={css.line}>{t("office.load.slow")}</span>}</span>
      </div>
    </div>
  );
}
