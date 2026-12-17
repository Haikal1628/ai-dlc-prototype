import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * Shared card geometry (decision 33), also usable by error boundaries without interactive panel dependencies: one white
 * card on the canvas, radius 20, no border, the thin card shadow (none in dark). No `children` = the header alone.
 * `cards` = no card of its own: the header and the caller's cards sit on the canvas.
 */
export function CardSurface({ children, header, footer, className, bodyClassName, flush, cards }: {
  children?: ReactNode; header?: ReactNode; footer?: ReactNode; className?: string; bodyClassName?: string; flush?: boolean; cards?: boolean;
}) {
  const body = children === undefined ? null
    : cards ? <div className={cn("min-w-0 flex-1", header && "pt-2", bodyClassName)}>{children}</div>
    : flush ? <div className={cn("min-w-0 flex-1 overflow-clip", header ? "rounded-b-xl" : "rounded-xl", bodyClassName)}>{children}</div>
    : <div className={cn("min-w-0 flex-1", header ? "px-card pb-card" : "p-card", bodyClassName)}>{children}</div>;
  return <section className={cn("flex min-w-0 flex-col", !cards && "rounded-xl bg-card shadow-card", className)}>{header}{body}{footer}</section>;
}
