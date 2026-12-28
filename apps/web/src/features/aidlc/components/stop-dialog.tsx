"use client";
import { type FormEvent, useId, useState } from "react";
import { Field } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon, StopAiIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { returnToMore } from "@/components/shell/page-header";
import { toast } from "@starterkit/ui/ui/toast";
import { useT } from "../i18n/lang";
import { useAidlcActions } from "../use-aidlc";

const REASON_MAX = 2000;

/**
 * Stops this one request (PRD 1.34): whoever sent it (`own`), a Product Owner or an Admin. Said before the press: it is
 * paused, not closed, what becomes of the work, and who may let it go on. Loaded on first use; the route checks the rule
 * again and its refusal stays in the dialog, with the reason still typed.
 */
export default function StopDialog({ space, id, own, onClose }: { space: string; id: string; own: boolean; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const actions = useAidlcActions(space);
  const [reason, setReason] = useState("");
  const busy = actions.busy === "stop";
  const field = useId();
  // Opened from the card's button or the ⋯ menu: focus goes back to that button, or to ⋯ once it is gone (the request stopped).
  const [opener] = useState(() => document.activeElement);
  const giveBack = (e: Event) => {
    if (!(opener instanceof HTMLElement) || opener === document.body || !opener.isConnected) return returnToMore(e);
    e.preventDefault();
    opener.focus();
  };
  const submit = async () => {
    if (await actions.stop(id, reason.trim())) { toast(t("stop.done")); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)]" onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) void submit(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2"><Icon icon={StopAiIcon} className="size-5 shrink-0 text-down-mark" />{t("stop.title")}</DialogTitle>
            <DialogDescription>{t("stop.what")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="grid min-w-0 gap-4">
              <div className="grid gap-1.5 rounded-lg bg-tray p-4 text-body-sm text-fg-2">
                <p className="m-0">{t("side.kill.kept")}</p>
                <p className="m-0">{t(own ? "stop.backYours" : "stop.backTheirs")}</p>
              </div>
              <Field id={field} label={t("path.reason")} optional note={t("stop.reasonHint")}>
                <Textarea id={field} value={reason} limit={REASON_MAX} kit={kit} rows={3} readOnly={busy} onChange={(e) => setReason(e.target.value)} />
              </Field>
              {actions.problem && <p role="alert" className="text-body-sm text-down-ink" title={actions.problem.original}>{actions.problem.text}</p>}
            </div>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("members.cancel")}</Button>
            <Button type="submit" variant="destructive" pending={busy}><Icon icon={busy ? SpinnerIcon : StopAiIcon} className={busy ? "motion-safe:animate-spin" : undefined} />{t(busy ? "stop.stopping" : "stop.menu")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
