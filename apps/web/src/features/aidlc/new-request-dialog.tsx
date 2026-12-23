"use client";

import { useQueryClient } from "@tanstack/react-query";
import { dialogWords } from "./dialog-words";
import { ruleWords } from "./localize";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { triage } from "@starterkit/shared/aidlc/run";
import type { SubmitAidlcRunAnswer } from "@starterkit/shared/contracts/aidlc";
import { BlockedButton, Field, InfoTip } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronLeftIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Select } from "@starterkit/ui/ui/select";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { formatTime } from "@starterkit/ui/lib/format";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { draftFor, draftStore, dropDraft, readDrafts, writeDraft, type RequestDraft } from "./new-request-draft";
import { readAs, steps, TITLE_MAX, titleFrom, whoDecides } from "./new-request-model";
import { useAidlcMemberFaces, useAidlcPartMatch } from "./use-aidlc";
import { RequestAttachments, useRequestAttachments } from "./request-attachments";
import { filesNote } from "./request-attachments-model";
import { RequestPart, RequestWhen } from "./request-part";

/** The API's limits on a request's text (SubmitAidlcRunBody). */
const TEXT_MIN = 20, TEXT_MAX = 2000;
const ROW = "grid grid-cols-[8rem_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line px-4 py-2.5 last:border-b-0";

type Option = { id: string; spaceId: string; name: string; decidesOwn: boolean };

/**
 * New request (PRD 12.4 "Request baru (modal)", decision 0.25, mockup request-baru-modal): two steps in the shared
 * dialog. 1, Tell it: the project and the request in the person's own words; the kind is never asked. 2, Check before you
 * send: the project, the request and its proposed title (editable), the kind read from the rubric with the rule that
 * decided it (read-only, design ruling until Alvien rules), the path, its steps and who decides. What is written is kept
 * as a draft in this browser on every change (PRD 0.92, new-request-draft.ts): X, Esc or a press outside only closes;
 * Cancel asks first, and only discarding, clearing or sending deletes it. Attached files (F-A7): up to 5, each uploaded
 * at once with its own progress, error and Remove; the draft keeps their names only, so a restored draft asks to attach
 * them again; the request waits while one uploads.
 */
export function NewRequestDialog({ projects, initial, initialText = "", onClose }: {
  projects: readonly Option[]; initial: string | null;
  /** Words to start from (a fix request, PRD 8.6); the person edits and sends them. */
  initialText?: string; onClose: () => void;
}) {
  const t = useT();
  const kit = useKitT();
  const id = useId();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const owner = { user: user.id, start: initialText };
  // The draft this dialog opens with, read once.
  const [first] = useState(() => {
    const now = Date.now();
    return { now, draft: draftFor(readDrafts(draftStore(), owner, now), projects.map((p) => p.id), initial) };
  });
  const [project, setProject] = useState(first.draft?.project || (initial ?? ""));
  const [text, setText] = useState(first.draft?.text ?? initialText);
  const [title, setTitle] = useState<string | null>(first.draft?.title ?? null);
  /** When the draft on screen was last changed; null when nothing was restored. */
  const [restored, setRestored] = useState<number | null>(first.draft?.at ?? null);
  /** False once the browser refused to keep the draft: closing then asks first. */
  const [kept, setKept] = useState(true);
  /** The projects this text may be filed under: one, or also the earlier one while a move could not be written. */
  const slots = useRef<ReadonlySet<string>>(new Set([first.draft?.project ?? initial ?? ""]));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The question on screen: discard this request, or replace its unsaved text with the picked project's own draft. */
  const [asking, setAsking] = useState<"discard" | RequestDraft | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const projectRef = useRef<HTMLSelectElement>(null);

  const chosen = projects.find((p) => p.id === project) ?? null;
  const files = useRequestAttachments(chosen?.spaceId ?? null);
  /** The names a restored draft had attached: they are attached again by hand. */
  const again = filesNote(first.draft?.files ?? []);
  const trimmed = text.trim();
  const shownTitle = title ?? titleFrom(trimmed);
  const read = useMemo(() => triage(shownTitle, trimmed), [shownTitle, trimmed]);
  const faces = useAidlcMemberFaces(chosen?.spaceId ?? "");
  // The part of the app read from the words (PRD 0.85); a project without parts shows no part line.
  /** The part chosen by hand in the check step; it belongs to its project only. */
  const [picked, setPicked] = useState<{ project: string; part: string } | null>(null);
  const pickedPart = picked && picked.project === project ? picked.part : null;
  const match = useAidlcPartMatch(chosen?.spaceId ?? "", `${shownTitle.trim()}\n${trimmed}`, pickedPart, step === 2);
  const part = match.data;
  // Whether the viewer decides their own request: the server's answer ("Can approve own requests" included, PRD 1.18).
  const who = whoDecides({ members: faces.data?.items ?? [], decidesOwn: chosen?.decidesOwn ?? true, viewer: user.id, path: read.path });
  const whoLines = [
    t(`req.who${who.you ? "You" : "Po"}.${who.plan ? "full" : "light"}`),
    who.you
      ? (who.owners.length ? t("req.whoBackup", { names: who.owners.join(", ") }) : t("req.whoBackupAdmin"))
      : (who.owners.length ? t("req.whoOwners", { names: who.owners.join(", ") }) : t("req.whoOwnersNone")),
  ];
  const textError = tried && trimmed.length < TEXT_MIN ? t("req.textShort", { min: TEXT_MIN }) : null;
  const projectError = tried && !chosen ? t("req.pickProject") : null;
  const titleError = step === 2 && !shownTitle.trim() ? t("req.titleEmpty") : null;

  const written = (x: { text: string; title: string | null }) => !!x.text.trim() && (x.text.trim() !== initialText.trim() || x.title !== null);
  /** Shows a change and keeps it in the browser; a dialog without words of its own keeps no draft. */
  function change(next: { project?: string; text?: string; title?: string | null; files?: string[] }) {
    if (busy) return; // being sent: a change now would bring the sent draft back
    const { files: names = files.names, ...rest } = next;
    const d = { project, text, title, ...rest }, store = draftStore();
    setProject(d.project); setText(d.text); setTitle(d.title);
    const has = written(d);
    const ok = has && writeDraft(store, owner, { ...d, opened: initial ?? "", at: Date.now(), ...(names.length ? { files: names } : {}) });
    if (ok || !has) {
      for (const s of slots.current) if (!has || s !== d.project) dropDraft(store, owner, s);
      slots.current = new Set([d.project]);
    } else slots.current = new Set([...slots.current, d.project]);
    if (!has) setRestored(null);
    setKept(ok || !has);
  }
  function dropAll() {
    for (const s of slots.current) dropDraft(draftStore(), owner, s);
  }
  /**
   * Another project shows its own draft when it has one (this one stays kept under its project, or is asked about when
   * the browser could not keep it); else the text moves along.
   */
  function pickProject(id: string) {
    const own = slots.current.has(id) ? undefined : readDrafts(draftStore(), owner, Date.now()).find((d) => d.project === id);
    if (!own) change({ project: id });
    else if (!kept) setAsking(own);
    else show(own);
  }
  function show(own: RequestDraft) {
    setProject(own.project); setText(own.text); setTitle(own.title); setRestored(own.at); setKept(true);
    slots.current = new Set([own.project]);
  }
  function clear() {
    change({ text: initialText, title: null });
    setRestored(null);
    textRef.current?.focus();
  }
  const cancel = () => { if (busy) return; if (written({ text, title })) setAsking("discard"); else onClose(); };
  const close = () => { if (kept) { if (!busy) onClose(); } else cancel(); };
  const next = () => {
    setTried(true);
    if (!chosen) { projectRef.current?.focus(); return; }
    if (trimmed.length < TEXT_MIN) { textRef.current?.focus(); return; }
    setError(null); setStep(2);
  };
  const back = (focus?: "project" | "text") => {
    setStep(1);
    requestAnimationFrame(() => (focus === "project" ? projectRef.current : textRef.current)?.focus());
  };
  async function send() {
    if (busy || !chosen || titleError) return;
    setBusy(true); setError(null);
    try {
      const run = await api<SubmitAidlcRunAnswer>(`/api/spaces/${encodeURIComponent(chosen.spaceId)}/aidlc/runs`, {
        method: "POST", body: JSON.stringify({ title: shownTitle.trim(), text: trimmed, ...(files.ids.length ? { attachments: files.ids } : {}), ...(pickedPart ? { part: pickedPart } : {}) }),
      });
      files.sent();
      dropAll();
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t(run.aiStopped ? `req.sentStopped.${run.aiStopped}` : "req.sent", { n: run.number, name: chosen.name }));
      onClose();
      router.push(`/aidlc/requests/${encodeURIComponent(run.id)}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const stepWords = steps(read.path).map((s) => t(`req.step.${s}`));
  return (
    <>
      <Dialog open={!asking} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)] sm:max-w-170">
          <form noValidate className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); if (step === 1) next(); else void send(); }}>
            <DialogHeader className="shrink-0">
              <DialogTitle className="flex items-baseline gap-2">{t("req.title")}<span className="text-caption font-normal text-fg-3">{t("req.stepOf", { n: step, of: 2 })}</span></DialogTitle>
              <DialogDescription className="sr-only">{t(step === 1 ? "req.ask" : "req.check")}</DialogDescription>
            </DialogHeader>
            <DialogBody className="grid gap-4">
              {step === 1 ? (
                <>
                  {restored !== null && (
                    <p data-slot="draft-restored" role="status" className="m-0 flex flex-wrap items-center gap-x-2 text-body-sm text-fg-2">
                      {t("req.draftRestored", { time: t.date(restored) === t.date(first.now) ? formatTime(restored) : t.dateTime(restored) })}
                      <Button type="button" variant="link" size="sm" className="px-0" onClick={clear}>{t("req.draftClear")}</Button>
                      {again && <span className="basis-full">{t("req.attachAgain", { names: again })}</span>}
                    </p>
                  )}
                  <Field id={`${id}-project`} label={t("req.project")} required error={projectError}>
                    <Select ref={projectRef} id={`${id}-project`} value={project} onChange={(e) => pickProject(e.target.value)} className="w-64">
                      <option value="" disabled>{t("req.pickProjectOption")}</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </Field>
                  {/* Less text (PRD 0.57): the helper line is one press away behind the ⓘ. */}
                  <div className="flex items-center gap-1">
                    <h3 className="font-heading text-title-2 text-fg">{t("req.ask")}</h3>
                    <InfoTip label={t("req.ask")}>{t("req.askHelp")}</InfoTip>
                  </div>
                  <Field id={`${id}-text`} label={t("req.textLabel")} required error={textError} note={t("req.textNote", { min: TEXT_MIN })}>
                    <Textarea ref={textRef} id={`${id}-text`} rows={7} limit={TEXT_MAX} kit={kit} value={text} onChange={(e) => change({ text: e.target.value })} placeholder={t("req.placeholder")} />
                  </Field>
                  <RequestAttachments files={files.files} canAdd={!!chosen}
                    onNeedProject={() => { setTried(true); projectRef.current?.focus(); }}
                    onAdd={(picked) => { files.add(picked); change({ files: [...files.names, ...picked.map((f) => f.name)].slice(0, 5) }); }}
                    onRemove={(key) => { const gone = files.files.find((x) => x.key === key)?.name; files.remove(key); change({ files: files.names.filter((n) => n !== gone) }); }} />
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1">
                    <h3 className="font-heading text-title-2 text-fg">{t("req.check")}</h3>
                    <InfoTip label={t("req.check")}>{t("req.checkHelp")}</InfoTip>
                  </div>
                  <dl className="rounded-lg border border-line">
                    <div className={ROW}>
                      <dt className="text-body-sm text-fg-3">{t("req.project")}</dt><dd className="truncate text-body-sm text-fg">{chosen?.name}</dd>
                      <Button type="button" variant="link" size="sm" disabled={busy} onClick={() => back("project")}>{t("req.change")}</Button>
                    </div>
                    <div className={ROW}>
                      <dt className="text-body-sm text-fg-3">{t("req.yourRequest")}</dt><dd className="line-clamp-2 text-body-sm text-fg">{trimmed}</dd>
                      <Button type="button" variant="link" size="sm" disabled={busy} onClick={() => back("text")}>{t("req.edit")}</Button>
                    </div>
                    {files.ids.length > 0 && (
                      <div className={ROW} data-slot="request-documents">
                        <dt className="text-body-sm text-fg-3">{t(files.ids.length > 1 ? "req.attachDocuments" : "req.attachDocument")}</dt>
                        <dd className="truncate text-body-sm text-fg">{files.files.filter((x) => x.status === "done").map((x) => x.name).join(", ")}</dd>
                        <Button type="button" variant="link" size="sm" disabled={busy} onClick={() => back()}>{t("req.change")}</Button>
                      </div>
                    )}
                    <div className={ROW}>
                      <dt className="text-body-sm text-fg-3"><label htmlFor={`${id}-title`}>{t("req.titleLabel")}</label></dt>
                      <dd className="col-span-2 grid gap-1">
                        <Input id={`${id}-title`} value={shownTitle} maxLength={TITLE_MAX} readOnly={busy} onChange={(e) => change({ title: e.target.value })} aria-invalid={!!titleError || undefined}
                          aria-describedby={`${id}-title-note`} />
                        <span id={`${id}-title-note`} className={titleError ? "text-body-sm text-down-ink" : "text-caption text-fg-3"}>{titleError ?? t("req.titleNote")}</span>
                      </dd>
                    </div>
                    <div className={ROW}>
                      <dt className="text-body-sm text-fg-3">{t("req.readAs")}</dt>
                      <dd className="col-span-2 flex items-center gap-1"><span className="text-body-sm text-fg">{t(`req.kind.${readAs(read)}`)}</span><InfoTip label={t("req.readAs")}>{t("req.readAsNote")}</InfoTip></dd>
                    </div>
                    {part && part.parts > 0 && (
                      <div className={ROW} data-slot="request-part">
                        <dt className="text-body-sm text-fg-3">{t("req.part")}</dt>
                        <RequestPart match={part} chosen={!!pickedPart} disabled={busy} onChoose={(p) => setPicked({ project, part: p })} />
                      </div>
                    )}
                  </dl>
                  {part ? <RequestWhen match={part} /> : match.isError && <p role="status" className="m-0 text-body-sm text-fg-2">{t("req.when.failed")}</p>}
                  <section aria-labelledby={`${id}-path`} className="grid gap-1 rounded-lg bg-tray p-4">
                    <h4 id={`${id}-path`} className="text-title-3 text-fg">{t(read.path === "full" ? "req.pathFull" : "req.pathLight")}</h4>
                    <p className="text-body-sm text-fg-2">{ruleWords(t, read.rule).text}</p>
                  </section>
                  <section aria-labelledby={`${id}-who`} className="grid gap-2 rounded-lg bg-tray p-4">
                    <h4 id={`${id}-who`} className="text-title-3 text-fg">{t("req.whoDecides")}</h4>
                    <p className="text-body-sm text-fg-2">
                      {faces.isPending ? t("req.whoLoading")
                        : faces.isError ? t("req.whoFailed")
                        // No "·" chain (PRD 0.57): who decides, then the backup, each on its own line.
                        : whoLines.map((line) => <span key={line} className="block">{line}</span>)}
                    </p>
                    <ol aria-label={t("req.steps")} className="flex flex-wrap items-center gap-1.5">
                      {stepWords.map((w, i) => (
                        <li key={w} className="flex items-center gap-1.5">
                          {i > 0 && <span aria-hidden="true" className="text-fg-3">→</span>}
                          <span className="rounded-sm border border-line bg-card px-2 py-0.5 text-caption text-fg-2">{w}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                </>
              )}
              {error && <p role="alert" className="text-body-sm text-down-ink">{error}</p>}
            </DialogBody>
            <DialogFooter className="shrink-0 sm:justify-between">
              {step === 1
                ? <span className="self-center text-caption text-fg-3">{t(kept ? "req.escNote" : "req.escNoteAsk")}</span>
                : <Button type="button" variant="ghost" disabled={busy} onClick={() => back()}><Icon icon={ChevronLeftIcon} className="size-4" />{t("req.back")}</Button>}
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>{t("dialog.cancel")}</Button>
                {step === 1
                  ? <Button type="submit">{t("req.continue")}</Button>
                  : <BlockedButton type="submit" variant="create-solid" pending={busy} reason={files.busy ? t("req.attachWait") : null}>{t("req.send")}</BlockedButton>}
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {asking === "discard" && (
        <LazyConfirmActionDialog {...dialogWords(t)} cancelLabel={t("req.keepEditing")} open onOpenChange={(o) => { if (!o) setAsking(null); }} auditFields={false} reasons={[]} destructive
          title={t("req.discardTitle")} description={t("req.discardBody")} impact={[t("req.discardImpact")]} actionLabel={t("req.discardAction")}
          onConfirm={async () => { dropAll(); onClose(); }} />
      )}
      {asking && asking !== "discard" && (
        <LazyConfirmActionDialog {...dialogWords(t)} cancelLabel={t("req.keepEditing")} open onOpenChange={(o) => { if (!o) setAsking(null); }} auditFields={false} reasons={[]} destructive
          title={t("req.replaceTitle")} description={t("req.replaceBody", { name: projects.find((p) => p.id === asking.project)?.name ?? "" })} impact={[t("req.discardImpact")]} actionLabel={t("req.replaceAction")}
          onConfirm={async () => show(asking)} />
      )}
    </>
  );
}
