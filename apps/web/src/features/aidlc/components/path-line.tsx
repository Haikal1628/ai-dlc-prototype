"use client";
import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";

/**
 * New request's path (U13, Q33): which path the request takes and the rule that chose it. When the words typed move it to
 * the other path, the text fades in anew, once per change; never on first paint, never under reduced motion.
 */
export function PathLine({ id, path, why }: { id: string; path: "light" | "full"; why: string }) {
  const t = useT();
  const [seen, setSeen] = useState({ path, moved: false });
  if (seen.path !== path) setSeen({ path, moved: true });
  return (
    <div key={path} data-slot="request-path" className={cn("grid gap-1", seen.moved && "animate-fade motion-reduce:animate-none")}>
      <h4 id={id} className="text-title-3 text-fg">{t(path === "full" ? "req.pathFull" : "req.pathLight")}</h4>
      <p className="text-body-sm text-fg-2">{why}</p>
    </div>
  );
}
