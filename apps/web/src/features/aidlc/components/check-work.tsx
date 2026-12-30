"use client";
import { useEffect, useState } from "react";
import { CHECK_STEPS, type CheckStep } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { cn } from "@starterkit/ui/lib/cn";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { CommandsIcon } from "@starterkit/ui/ui/icons";
import { filesCopied, firstOf, nowOf, resultOf, sourcesOf, stepsOf, whoOf, type CheckEvent, type Source } from "../checks-model";
import { useGiveBack } from "../use-give-back";
import { useT } from "../i18n/lang";
import { CheckLog, CheckNoSource, CheckScanning, CheckSource, PanelHead } from "./check-source";
import { CHECK_MARK, CheckFace } from "./check-face";
import { WorkSplit } from "./work-split";

/** While a scanner works, the files the ones before it marked are shown one after the other, each this long. */
const TURN_MS = 3_200;

/**
 * What to look at now: the file the agent reads; while a scanner runs, the files marked so far in turn, else that it is
 * going through the code; at the end the first file with a real finding. Only what the check told, never a made-up file.
 */
export function useCheckEye(c: SecurityCheckDto, events: readonly CheckEvent[]): { files: Source[]; file: Source | null; scanning: string | null; looking: boolean } {
  const t = useT(), now = nowOf(c), { files, now: last } = sourcesOf(events, c.report), scan = !!now && now !== "copy" && now !== "review";
  const [turn, setTurn] = useState(0), many = scan && files.length > 0;
  useEffect(() => {
    if (!many) return;
    const id = setInterval(() => setTurn((n) => n + 1), TURN_MS);
    return () => clearInterval(id);
  }, [many]);
  // One place in the round is the scanner's own: what it does now is not hidden behind what the ones before it found.
  const place = turn % (files.length + 1), name = scan ? (many ? files[place]?.file : null) : now ? last : firstOf(files);
  return { files, file: files.find((f) => f.file === name) ?? null, scanning: scan ? whoOf(t, now) : null, looking: now === "review" && !!last };
}

/** The upper half: the file under the eye, or that a scanner goes through the code. */
export function CheckEye({ eye, events, pinned, small }: { eye: ReturnType<typeof useCheckEye>; events: readonly CheckEvent[]; pinned?: Source | null; small?: boolean }) {
  const file = pinned ?? eye.file;
  if (file) return <CheckSource source={file} small={small} looking={eye.looking && file.file === eye.file?.file} />;
  return eye.scanning ? <CheckScanning tool={eye.scanning} files={filesCopied(events)} /> : <CheckNoSource />;
}

/** Its work as a full-screen sheet (PRD 19.9): the steps and the files on the left, the opened code over the terminal on the right. */
export default function CheckWork({ check: c, events, read, failed, onRetry, step, onStep, onClose }: {
  const giveBack = useGiveBack();
  check: SecurityCheckDto; events: readonly CheckEvent[]; read: boolean; failed: boolean; onRetry: () => void;
  /** The one step chosen; null follows the work. */
  step: CheckStep | null; onStep: (s: CheckStep | null) => void; onClose: () => void;
}) {
  const t = useT(), st = stepsOf(c), now = nowOf(c), k = step ?? now ?? "review", eye = useCheckEye(c, events);
  const [pin, setPin] = useState<string | null>(null), pinned = eye.files.find((f) => f.file === pin) ?? null;
  const rows = step ? events.filter((e) => e.step === step) : events, res = resultOf(t, c, events, k, st[k]);
  const open = pinned?.file ?? eye.file?.file;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} onCloseAutoFocus={giveBack} className="inset-4 h-auto w-auto max-w-none translate-x-0 translate-y-0 bg-sheet px-5 pt-3.5 pb-4 md:max-h-none md:grid-rows-[auto_minmax(0,1fr)]">
        <header className="flex min-h-12 items-center gap-3 pr-10">
          <CheckFace step={k} live={st[k] === "running"} />
          <div className="grid min-w-0"><DialogDescription className="m-0 text-body-sm text-fg-2">{whoOf(t, k)}</DialogDescription><DialogTitle className="truncate text-title-sm">{t(`checks.step.${k}`)}{res && `: ${res}`}</DialogTitle></div>
        </header>
        <div className="grid min-h-0 grid-cols-[17rem_minmax(0,1fr)] gap-4">
          <aside className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-4">
            <div className="grid content-start gap-1 rounded-lg bg-card p-4 shadow-xs">
              <h3 className="m-0 mb-1 text-caption text-fg-3">{t("checks.flow.steps")}</h3>
              {CHECK_STEPS.map((s) => (
                <button key={s} type="button" aria-pressed={step === s} onClick={() => onStep(step === s ? null : s)}
                  className={cn("flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-body-sm outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", step === s ? "bg-tray font-semibold text-fg" : st[s] === "running" ? "font-medium text-fg" : "text-fg-2")}>
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", CHECK_MARK[st[s]])} />{t(`checks.step.${s}`)}
                </button>
              ))}
            </div>
            <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2 rounded-lg bg-card p-4 shadow-xs">
              <h3 className="m-0 text-caption text-fg-3">{t("checks.work.files")}</h3>
              {!eye.files.length ? <p className="m-0 text-body-sm text-fg-3">{t("checks.work.filesNone")}</p> : (
                <ul className="scroll-quiet m-0 grid min-h-0 list-none content-start gap-0.5 overflow-auto p-0">
                  {eye.files.map((f) => {
                    const real = f.hits.some((h) => h.verdict?.real), aside = f.hits.length > 0 && f.hits.every((h) => h.verdict && !h.verdict.real), cut = f.file.lastIndexOf("/");
                    return (
                      <li key={f.file}>
                        <button type="button" aria-pressed={pin === f.file} title={f.file} onClick={() => setPin(pin === f.file ? null : f.file)}
                          className={cn("grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 rounded-md px-2 py-1.5 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", open === f.file && "bg-tray")}>
                          <span aria-hidden="true" className={cn("mt-1.5 size-2 rounded-full", real ? "bg-down-mark" : aside || !f.hits.length ? "bg-stopped-mark" : "bg-degraded-mark")} />
                          <span className="grid min-w-0"><span className={cn("truncate text-body-sm", open === f.file ? "font-semibold text-fg" : "text-fg")}>{f.file.slice(cut + 1)}</span>
                            <span className="flex min-w-0 gap-2 text-caption text-fg-3">{cut > 0 && <span className="truncate">{f.file.slice(0, cut)}</span>}<span className="shrink-0">{f.hits.length ? t("checks.work.places", { n: f.hits.length }) : t("checks.work.read")}</span></span></span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
          <WorkSplit change={<CheckEye eye={eye} events={events} pinned={pinned} />} terminal={
            <section aria-label={t("checks.work.terminal")} className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
              <PanelHead icon={CommandsIcon}><span className="tracking-wide uppercase">{t("checks.work.terminal")}</span></PanelHead>
              {/* One step alone starts typed out: `key` keeps the letters of another step's rows out of the count. */}
              <CheckLog key={step ?? "all"} events={rows} live={!!now && (!step || step === now)}
                empty={failed ? <>{t("checks.work.failed")} <button type="button" onClick={onRetry} className="cursor-pointer text-code-cyan underline underline-offset-2">{t("data.retry")}</button></>
                  : !read && c.state !== "pending" ? "" : step && st[step] === "off" ? t("checks.work.off") : c.finishedAt && !events.length ? t("checks.work.gone") : t("checks.work.quiet")} />
            </section>} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
