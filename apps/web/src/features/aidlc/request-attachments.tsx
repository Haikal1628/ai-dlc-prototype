"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { AidlcAttachmentDto } from "@starterkit/shared/contracts/aidlc";
import { Progress } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { api, apiUpload, errorText } from "@/lib/client/api";
import { useT } from "./i18n/lang";
import { cn } from "@starterkit/ui/lib/cn";
import { addFiles, attachedIds, kindLabel, kindTint, uploading, type Attached } from "./request-attachments-model";

const ACCEPT = ".pdf,.docx,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp";
const url = (spaceId: string) => `/api/spaces/${encodeURIComponent(spaceId)}/aidlc/attachments`;

/**
 * The New request dialog's attached files (F-A7): each picked file uploads at once to the project's space with its own
 * progress, error and Remove; the dialog sends only the uploaded ones and waits while one uploads. Files staged and not
 * sent are removed when the dialog goes (they would expire after 24 hours anyway); `sent()` keeps them for the request.
 */
export function useRequestAttachments(spaceId: string | null) {
  const [files, setFiles] = useState<Attached[]>([]);
  const ctrls = useRef(new Map<string, AbortController>());
  const latest = useRef<Attached[]>([]);
  const sentRef = useRef(false);
  useEffect(() => { latest.current = files; }, [files]);
  const patch = (key: string, p: Partial<Attached>) => setFiles((fs) => fs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const drop = (x: Attached, at: string | null) => {
    ctrls.current.get(x.key)?.abort();
    ctrls.current.delete(x.key);
    if (x.status === "done" && x.id && at) void api(`/api/spaces/${encodeURIComponent(at)}/aidlc/attachments/${encodeURIComponent(x.id)}`, { method: "DELETE" }).catch(() => undefined);
  };
  // Another project, or the dialog gone without sending: what was staged for it goes.
  useEffect(() => {
    const box = latest, sent = sentRef, running = ctrls;
    return () => {
      if (sent.current) return;
      for (const x of box.current) {
        running.current.get(x.key)?.abort();
        if (x.status === "done" && x.id && spaceId) void api(`/api/spaces/${encodeURIComponent(spaceId)}/aidlc/attachments/${encodeURIComponent(x.id)}`, { method: "DELETE" }).catch(() => undefined);
      }
      running.current.clear();
      setFiles([]);
    };
  }, [spaceId]);

  function add(picked: readonly File[]) {
    if (!spaceId) return;
    const keys = picked.map((_, n) => `${Date.now()}-${n}-${Math.random().toString(36).slice(2, 8)}`);
    const { list, taken } = addFiles(files, picked.map((f) => ({ name: f.name, size: f.size })), (n) => keys[n]!);
    setFiles(list);
    for (const a of taken) {
      const file = picked[keys.indexOf(a.key)]!, ctl = new AbortController();
      ctrls.current.set(a.key, ctl);
      apiUpload<AidlcAttachmentDto>(url(spaceId), file, { signal: ctl.signal, onProgress: (p) => patch(a.key, { progress: p }) })
        .then((dto) => patch(a.key, { status: "done", progress: 1, id: dto.id, name: dto.name }))
        .catch((e: unknown) => { if ((e as Error).name !== "AbortError") patch(a.key, { status: "failed", error: "server", message: errorText(e) }); })
        .finally(() => ctrls.current.delete(a.key));
    }
  }
  function remove(key: string) {
    const x = files.find((f) => f.key === key);
    if (x) drop(x, spaceId);
    setFiles((fs) => fs.filter((f) => f.key !== key));
  }
  return {
    files, add, remove,
    busy: uploading(files), ids: attachedIds(files),
    names: files.filter((x) => x.status !== "failed").map((x) => x.name),
    /** The request carried them: nothing is removed when the dialog goes. */
    sent: () => { sentRef.current = true; },
  };
}

/** Step 1's files, as in the mockup: a card per file, then the dashed box that adds more (5 at most). */
export function RequestAttachments({ files, onAdd, onRemove, onNeedProject, canAdd, disabled }: {
  files: readonly Attached[]; onAdd: (f: File[]) => void; onRemove: (key: string) => void;
  /** No project yet: the box asks for one instead of opening the file picker. */
  onNeedProject: () => void; canAdd: boolean; disabled?: boolean;
}) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const limits = useId();
  const full = files.filter((x) => x.status !== "failed").length >= 5;
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-slot="request-attachments">
      {files.length > 0 && (
        <ul aria-label={t("req.attachList")} className="contents">
          {files.map((x) => (
            <li key={x.key} data-state={x.status}
              className={`flex min-w-0 items-center gap-3 rounded-md border bg-card p-3 shadow-xs ${x.status === "failed" ? "border-down-mark" : "border-line"}`}>
              <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-sm text-caption font-semibold", kindTint(x.kind))}>{kindLabel(x.kind)}</span>
              <div className="grid min-w-0 flex-1 gap-1">
                <span className="truncate text-body-sm font-medium text-fg" title={x.name}>{x.name}</span>
                {x.status === "uploading" ? (
                  <Progress size="sm" label={t("req.attachProgress", { name: x.name })} value={Math.round(x.progress * 100)}
                    valueText={t("req.attachUploading", { pct: Math.round(x.progress * 100) })} hideLabel />
                ) : null}
                <span className={`flex flex-wrap items-center gap-x-1 text-caption ${x.status === "failed" ? "text-down-ink" : "text-fg-3"}`} role={x.status === "failed" ? "alert" : undefined}>
                  {x.status === "done" && <>{t("req.attachAttached")}<span aria-hidden="true">·</span></>}
                  {x.status === "uploading" && <>{t("req.attachUploading", { pct: Math.round(x.progress * 100) })}<span aria-hidden="true">·</span></>}
                  {x.status === "failed" && <span className="min-w-0">{x.error === "server" ? x.message : t(`req.attachError.${x.error ?? "type"}`)}</span>}
                  <Button type="button" variant="link" size="sm" className="h-auto px-0 text-caption" disabled={disabled}
                    aria-label={t(x.status === "uploading" ? "req.attachCancelName" : "req.attachRemoveName", { name: x.name })} onClick={() => onRemove(x.key)}>
                    {t("req.attachRemove")}
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <>
          <button type="button" disabled={disabled} aria-describedby={limits}
            onClick={() => (canAdd ? input.current?.click() : onNeedProject())}
            className="grid min-h-16 content-center gap-0.5 rounded-md border border-dashed border-line px-4 py-3 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary disabled:opacity-40">
            <span className="text-body-sm text-fg">+ {t("req.attachAdd")}</span>
            <span className="text-caption text-fg-3">{t("req.attachAddNote")}</span>
          </button>
          <span id={limits} className="sr-only">{t("req.attachLimits")}</span>
          <input ref={input} type="file" multiple accept={ACCEPT} hidden tabIndex={-1}
            onChange={(e) => { const picked = [...(e.target.files ?? [])]; e.target.value = ""; if (picked.length) onAdd(picked); }} />
        </>
      )}
    </div>
  );
}
