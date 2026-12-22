"use client";

import { useQueryClient } from "@tanstack/react-query";
import { dialogWords } from "./dialog-words";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { triage } from "@starterkit/shared/aidlc/run";
import type { AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import { Field, InfoTip } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronLeftIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Select } from "@starterkit/ui/ui/select";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { readAs, steps, TITLE_MAX, titleFrom, whoDecides } from "./new-request-model";
import { useAidlcMemberFaces, useAidlcMemberPermissions, useAidlcPartMatch } from "./use-aidlc";

/** The API's limits on a request's text (SubmitAidlcRunBody). */
const TEXT_MIN = 20, TEXT_MAX = 2000;
const ROW = "grid grid-cols-[8rem_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line px-4 py-2.5 last:border-b-0";

type Option = { id: string; spaceId: string; name: string };

/**
 * New request (PRD 12.4 "Request baru (modal)", decision 0.25, mockup request-baru-modal): two steps in the shared
 * dialog. 1, Tell it: the project and the request in the person's own words; the kind is never asked. 2, Check before you
 * send: the project, the request and its proposed title (editable), the kind read from the rubric with the rule that
 * decided it (read-only, design ruling until Alvien rules), the path, its steps and who decides. Closing with text asks
 * first. Attachments come once their limits are set (PRD [TBD]); no control for them until then.
 */
export function NewRequestDialog({ projects, initial, initialText = "", onClose }: {
  projects: readonly Option[]; initial: string | null;
  /** Words to start from (a fix request, PRD 8.6); the person edits and sends them. */
  initialText?: string; onClose: () => void;
}) {
  const t = useT();
  const id = useId();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [project, setProject] = useState(initial ?? "");
  const [text, setText] = useState(initialText);
  const [title, setTitle] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const projectRef = useRef<HTMLSelectElement>(null);

  const chosen = projects.find((p) => p.id === project) ?? null;
  const trimmed = text.trim();
  const shownTitle = title ?? titleFrom(trimmed);
  const read = useMemo(() => triage(shownTitle, trimmed), [shownTitle, trimmed]);
  const faces = useAidlcMemberFaces(chosen?.spaceId ?? "");
  // The part of the app read from the words (PRD 0.85); a project without parts shows no part line.
  const part = useAidlcPartMatch(chosen?.spaceId ?? "", `${shownTitle.trim()}\n${trimmed}`, step === 2).data;
  // The viewer's "Can approve own requests" (PRD 1.18) from the project's Members found (the first 100, as the Members tab).
  const perms = useAidlcMemberPermissions(chosen?.spaceId ?? "");
  const who = whoDecides({ members: faces.data?.items ?? [], perms: perms.data?.items ?? [], viewer: user.id, appAdmin: isAppAdmin(user.roles), path: read.path });
  const whoLines = [
    t(`req.who${who.you ? "You" : "Po"}.${who.plan ? "full" : "light"}`),
    who.you
      ? (who.owners.length ? t("req.whoBackup", { names: who.owners.join(", ") }) : t("req.whoBackupAdmin"))
      : (who.owners.length ? t("req.whoOwners", { names: who.owners.join(", ") }) : t("req.whoOwnersNone")),
  ];
  const textError = tried && trimmed.length < TEXT_MIN ? t("req.textShort", { min: TEXT_MIN }) : null;
  const projectError = tried && !chosen ? t("req.pickProject") : null;
  const titleError = step === 2 && !shownTitle.trim() ? t("req.titleEmpty") : null;

  const close = () => { if (busy) return; if (trimmed && trimmed !== initialText.trim()) setAsking(true); else onClose(); };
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
      const run = await api<AidlcRunDetailDto>(`/api/spaces/${encodeURIComponent(chosen.spaceId)}/aidlc/runs`, {
        method: "POST", body: JSON.stringify({ title: shownTitle.trim(), text: trimmed }),
      });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t("req.sent", { n: run.number, name: chosen.name }));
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
                  <Field id={`${id}-project`} label={t("req.project")} required error={projectError}>
                    <Select ref={projectRef} id={`${id}-project`} value={project} onChange={(e) => setProject(e.target.value)} className="w-64">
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
                    <Textarea ref={textRef} id={`${id}-text`} rows={7} limit={TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("req.placeholder")} />
                  </Field>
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
                      <Button type="button" variant="link" size="sm" onClick={() => back("project")}>{t("req.change")}</Button>
                    </div>
                    <div className={ROW}>
                      <dt className="text-body-sm text-fg-3">{t("req.yourRequest")}</dt><dd className="line-clamp-2 text-body-sm text-fg">{trimmed}</dd>
                      <Button type="button" variant="link" size="sm" onClick={() => back("text")}>{t("req.edit")}</Button>
                    </div>
                    <div className={ROW}>
                      <dt className="text-body-sm text-fg-3"><label htmlFor={`${id}-title`}>{t("req.titleLabel")}</label></dt>
                      <dd className="col-span-2 grid gap-1">
                        <Input id={`${id}-title`} value={shownTitle} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} aria-invalid={!!titleError || undefined}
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
                        <dd className="col-span-2 grid gap-0.5">
                          <span className="text-body-sm text-fg">{part.name ?? t("req.partWhole")}</span>
                          <span className="text-caption text-fg-3">{part.word ? `${t("req.partRead", { word: part.word })} ${t("req.partWrong")}` : t("req.partWholeNote")}</span>
                        </dd>
                      </div>
                    )}
                  </dl>
                  <section aria-labelledby={`${id}-path`} className="grid gap-1 rounded-lg bg-tray p-4">
                    <h4 id={`${id}-path`} className="text-title-3 text-fg">{t(read.path === "full" ? "req.pathFull" : "req.pathLight")}</h4>
                    <p className="text-body-sm text-fg-2">{read.rule}</p>
                  </section>
                  <section aria-labelledby={`${id}-who`} className="grid gap-2 rounded-lg bg-tray p-4">
                    <h4 id={`${id}-who`} className="text-title-3 text-fg">{t("req.whoDecides")}</h4>
                    <p className="text-body-sm text-fg-2">
                      {faces.isPending || perms.isPending ? t("req.whoLoading")
                        : faces.isError || perms.isError ? t("req.whoFailed")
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
                ? <span className="self-center text-caption text-fg-3">{t("req.escNote")}</span>
                : <Button type="button" variant="ghost" disabled={busy} onClick={() => back()}><Icon icon={ChevronLeftIcon} className="size-4" />{t("req.back")}</Button>}
              {step === 1
                ? <Button type="submit">{t("req.continue")}</Button>
                : <Button type="submit" variant="create-solid" pending={busy}>{t("req.send")}</Button>}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {asking && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setAsking(false); }} auditFields={false} reasons={[]} destructive
          title={t("req.discardTitle")} description={t("req.discardBody")} impact={[t("req.discardImpact")]} actionLabel={t("req.discardAction")}
          onConfirm={async () => onClose()} />
      )}
    </>
  );
}
