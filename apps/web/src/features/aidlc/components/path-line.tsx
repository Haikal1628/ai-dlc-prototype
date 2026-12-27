"use client";
import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";

/**
 * New request's type (U13, U16): small or larger, so which path it takes; the caller keeps the rule that chose it behind
 * an "i". When the words typed move it to the other path, the text fades in anew, once per change; never on first paint,
 * never under reduced motion.
 */
export function PathLine({ path }: { path: "light" | "full" }) {
  const t = useT();
  const [seen, setSeen] = useState({ path, moved: false });
  if (seen.path !== path) setSeen({ path, moved: true });
  return (
    <span key={path} data-slot="request-path" className={cn("text-body-sm text-fg", seen.moved && "animate-fade motion-reduce:animate-none")}>
      {t(path === "full" ? "req.pathFull" : "req.pathLight")}
    </span>
  );
}
