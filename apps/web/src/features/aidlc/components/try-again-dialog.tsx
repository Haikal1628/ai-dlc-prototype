"use client";
import { type FormEvent, useId, useState } from "react";
import { Field } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon, SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { returnToMore } from "@/components/shell/page-header";
import { toast } from "@starterkit/ui/ui/toast";
import { useT } from "../i18n/lang";
import { useAidlcActions } from "../use-aidlc";

const REASON_MAX = 2000;

/**
 * Has the automatic checks run once more on an app nobody had built or tried. Said before the press: no AI works on it, tools that are
 * still missing change nothing, and a check that fails opens the request again. The route checks the rule again and its refusal stays
 * in the dialog, with the reason still typed.
 */
export default function TryAgainDialog({ space, id, onClose }: { space: string; id: string; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const actions = useAidlcActions(space);
  const [reason, setReason] = useState("");
  const busy = actions.busy === "tryAgain";
  const field = useId();
  // Focus goes back to the button that opened it, or to ⋯ once it is gone (the request is open again).
  const [opener] = useState(() => document.activeElement);
  const giveBack = (e: Event) => {
    if (!(opener instanceof HTMLElement) || opener === document.body || !opener.isConnected) return returnToMore(e);
    e.preventDefault();
    opener.focus();
  };
  const submit = async () => {
    if (await actions.tryAgain(id, reason.trim())) { toast(t("tryAgain.done")); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)]" onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) void submit(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2"><Icon icon={RefreshIcon} className="size-5 shrink-0 text-fg-3" />{t("tryAgain.title")}</DialogTitle>
            <DialogDescription>{t("tryAgain.what")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="grid min-w-0 gap-4">
              <div className="grid gap-1.5 rounded-lg bg-tray p-4 text-body-sm text-fg-2">
                <p className="m-0">{t("tryAgain.still")}</p>
                <p className="m-0">{t("tryAgain.red")}</p>
              </div>
              <Field id={field} label={t("path.reason")} optional note={t("tryAgain.reasonHint")}>
                <Textarea id={field} value={reason} limit={REASON_MAX} kit={kit} rows={3} readOnly={busy} onChange={(e) => setReason(e.target.value)} />
              </Field>
              {actions.problem && <p role="alert" className="text-body-sm text-down-ink" title={actions.problem.original}>{actions.problem.text}</p>}
            </div>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("members.cancel")}</Button>
            <Button type="submit" pending={busy}><Icon icon={busy ? SpinnerIcon : RefreshIcon} className={busy ? "motion-safe:animate-spin" : undefined} />{t(busy ? "tryAgain.sending" : "untried.again")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
