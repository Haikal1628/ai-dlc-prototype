"use client";

import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import type { Room } from "../room-left";
import { useT } from "../i18n/lang";

/**
 * Room left (PRD 0.95, Q18): one small line, no "·" chain (PRD 12.4 bar rules): the label, then each limit with its own
 * dot. A limit used up is drawn in the warning ink with its effect in words.
 */
export function RoomLine({ rooms }: { rooms: readonly Room[] }) {
  const t = useT();
  const out = rooms.filter((r) => r.out);
  // U13 (Q33): a limit used since the last answer pops once, as the event happens; never on first paint or a refetch that
  // changed nothing. The number remounts with its value, so each new use plays it again.
  const now = rooms.map((r) => `${r.kind}:${r.left}`).join();
  const [seen, setSeen] = useState({ now, popped: [] as string[] });
  if (seen.now !== now) {
    const before = new Map(seen.now.split(",").map((x) => x.split(":") as [string, string]));
    setSeen({ now, popped: rooms.filter((r) => before.has(r.kind) && r.left < Number(before.get(r.kind))).map((r) => r.kind) });
  }
  return (
    <div data-slot="room-left" className="grid gap-1 text-body-sm">
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-fg-2">
        <span className="text-fg-3">{t("room.title")}</span>
        {rooms.map((r) => (
          <span key={`${r.kind}-${r.left}`} data-slot="room-count" data-kind={r.kind} className={cn("inline-flex items-center gap-1.5 tabular", r.out && "text-degraded-ink", seen.popped.includes(r.kind) && "animate-pop")}>
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", r.out ? "bg-degraded-mark" : "bg-fg-3")} />
            {t(`room.${r.kind}`, { left: r.left, max: r.max })}
          </span>
        ))}
      </p>
      {out.map((r) => <p key={r.kind} className="m-0 text-degraded-ink">{t(`room.out.${r.kind}`)}</p>)}
    </div>
  );
}
