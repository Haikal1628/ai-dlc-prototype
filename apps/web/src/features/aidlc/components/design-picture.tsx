"use client";
import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { useT } from "../i18n/lang";

/** How much larger than its own size "Zoom in" shows a picture; the area around it scrolls. */
const ZOOM = 1.5;

/**
 * One picture of a design, from the app's own copy (no Figma account needed). `tile`: its top, cut to the board's shape.
 * `fit`: all of it inside its area; `zoom`: larger, to scroll. It says so when it can't be loaded; the large one can be
 * asked for again.
 */
export function DesignPicture({ src, alt, width, height, look }: { src: string; alt: string; width: number; height: number; look: "tile" | "fit" | "zoom" }) {
  const t = useT();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [tries, setTries] = useState(0);
  const waiting = useDelayedFlag(state === "loading");
  const tile = look === "tile";
  return (
    <span className={cn("relative block", tile && "size-full")}
      // The largest that fits the area around it (a size container), its caption's line kept free, and never blown up.
      style={look === "fit" ? { width: `min(100cqw, (100cqh - 2rem) * ${width / height}, ${width}px)`, aspectRatio: `${width} / ${height}` } : undefined}>
      {waiting && <Skeleton className={cn("absolute inset-0 size-full", tile ? "rounded-md" : "rounded-lg")} />}
      {state === "failed" ? (
        <span role={tile ? undefined : "alert"} className="grid size-full min-h-24 place-content-center justify-items-center gap-3 p-3 text-center text-body-sm text-fg-2">
          {t("design.pictureFailed")}
          {!tile && <Button type="button" size="sm" variant="secondary" onClick={() => { setTries((n) => n + 1); setState("loading"); }}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>}
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a stored picture behind the session; next/image is not used (AGENTS.md section 9).
        <img key={tries} src={src} alt={alt} width={width} height={height} loading={tile ? "lazy" : "eager"} decoding="async"
          onLoad={() => setState("ready")} onError={() => setState("failed")} style={look === "zoom" ? { width: width * ZOOM } : undefined}
          className={cn("transition-opacity duration-(--dur-enter)", state === "ready" ? "opacity-100" : "opacity-0",
            tile ? "size-full rounded-md object-cover object-top" : look === "fit" ? "size-full rounded-lg shadow-overlay" : "h-auto max-w-none rounded-lg shadow-overlay")} />
      )}
    </span>
  );
}
