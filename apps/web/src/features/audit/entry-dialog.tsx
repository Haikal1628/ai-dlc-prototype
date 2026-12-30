"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/lib/client/auth-context";
import { DiffView } from "./diff-view";
import { useScreenT } from "@/components/screen-words";
import { AUDIT_ENTRY_WORDS } from "@/lib/shared/words/audit-entry-words";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";

/**
 * One log entry in full (row → detail), read-only. `rows` = label/value pairs; `children` = extra sections (the diff).
 * In App activity (the starter modules hidden) it is a panel on the right, like a decision on Run decisions (PRD l.1026);
 * with them shown, the starter kit's dialog.
 */
export function EntryDialog({ title, summary, rows, changes, beforeRows, afterRows, children, returnFocus, onClose }: {
  title: string; summary?: string; changes?: { action: string; before: unknown; after: unknown }; rows: [string, ReactNode][]; beforeRows?: ReactNode; afterRows?: ReactNode; children?: ReactNode; returnFocus: () => void; onClose: () => void;
}) {
  const panel = !useAuth().starter, t = useScreenT(AUDIT_ENTRY_WORDS);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      {/* Focus the panel, not the first focusable (a copy button or chip whose tooltip would swallow the first Escape). */}
      <DialogContent onCloseAutoFocus={event => { event.preventDefault(); returnFocus(); }} tabIndex={-1} onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus(); }}
        className={panel ? "top-4 right-4 bottom-4 left-auto h-auto w-full max-w-xl translate-x-0 translate-y-0 bg-sheet md:max-h-none md:grid-rows-[auto_minmax(0,1fr)]" : changes ? "max-w-200" : "max-w-160"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-words">{summary ?? t("audit.addOnly")}</DialogDescription>
        </DialogHeader>
        <div className={`scroll-quiet grid content-start gap-5 overflow-y-auto px-6 py-5 ${panel ? "" : "max-h-[calc(100vh-12rem)]"}`}>
          {beforeRows}
          {changes && <DiffView {...changes} />}
          {rows.length > 0 && <dl className="grid">
            {rows.map(([k, v]) => (
              <div key={k} className="grid min-w-0 gap-1 border-b border-line py-2 last:border-b-0 md:grid-cols-[9rem_minmax(0,1fr)] md:gap-4">
                <dt className="text-label font-normal text-fg-2">{k}</dt>
                <dd className="min-w-0 break-words text-body-sm text-fg">{v}</dd>
              </div>
            ))}
          </dl>}
          {afterRows}
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
