"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@starterkit/ui/affect/resizable";
import { usePrefs } from "@/lib/client/prefs-context";
import { WORK_SPLIT } from "@/lib/shared/prefs";
import { useT } from "../i18n/lang";

/** The cookie is written once the line rests, not at every pixel of a drag. */
const SAVE_MS = 300;
/** The panel is dark in both themes, so its line and grip are too. */
const INK = {
  "--ui-rsz-line": "var(--code-sep)", "--ui-rsz-line-active": "var(--code-mute)", "--ui-rsz-grip": "var(--code-surface)",
  "--ui-rsz-grip-edge": "var(--code-mute)", "--ui-rsz-focus": "var(--code-cyan)",
} as CSSProperties;

/** A side is as wide as the panel, never as its longest row of tabs: a wider one would scroll as a whole, with the browser's own thick bar. */
const SIDE = "grid grid-cols-[minmax(0,1fr)]";

/**
 * The change over the Terminal in one dark panel (PRD 0.68), with a line between them to drag (Alvien, 29 Dec 2026): either
 * gets the larger share, neither goes away. Arrow keys move it, a double-click puts it back, and the choice stays.
 */
export function WorkSplit({ change, terminal }: { change: ReactNode; terminal: ReactNode }) {
  const t = useT(), { prefs, update } = usePrefs();
  // The panel takes its first size from here; once someone is at the line it is only where a double-click goes back to.
  const [start, setStart] = useState(prefs.workSplit);
  const save = useRef<{ timer: ReturnType<typeof setTimeout>; now: () => void } | null>(null);
  useEffect(() => () => save.current?.now(), []);
  const keep = (workSplit: number) => {
    if (save.current) clearTimeout(save.current.timer);
    const now = () => { if (save.current) clearTimeout(save.current.timer); save.current = null; update({ workSplit }); };
    save.current = { now, timer: setTimeout(now, SAVE_MS) };
  };
  return (
    <div data-slot="work-split" className="min-h-0 overflow-hidden rounded-xl bg-code-panel text-code-ink ring-1 ring-code-sep">
      <ResizablePanelGroup direction="vertical" style={INK} onLayout={(sizes) => keep(Math.round(sizes[0]!))}>
        <ResizablePanel className={SIDE} defaultSize={start} minSize={WORK_SPLIT.min} maxSize={WORK_SPLIT.max}>{change}</ResizablePanel>
        <ResizableHandle withHandle aria-label={t("work.split")} title={t("work.split.hint")} onFocus={() => setStart(WORK_SPLIT.start)} />
        <ResizablePanel className={SIDE} defaultSize={100 - start} minSize={100 - WORK_SPLIT.max} maxSize={100 - WORK_SPLIT.min}>{terminal}</ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
