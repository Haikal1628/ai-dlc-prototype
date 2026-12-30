"use client";
import { type FormEvent, useId, useState } from "react";
import { Field } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { returnToMore } from "@/components/shell/page-header";
import { toast } from "@starterkit/ui/ui/toast";
import { useT } from "../i18n/lang";
import { useAidlcActions } from "../use-aidlc";

const REASON_MAX = 2000;

/**
 * Q20 (PRD §5.2): the requester, a Product Owner or an Admin moves a light request up to the full path. What happens is
 * said before the press: the System Analyst writes a Goal Baseline, then G1; the work so far stays in the log, and nobody
 * moves a request back down. Loaded on first use; the route checks the rule again and its refusal stays in the dialog.
 */
export default function MoveFullDialog({ space, id, onClose }: { space: string; id: string; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const actions = useAidlcActions(space);
  const [reason, setReason] = useState("");
  const busy = actions.busy === "path";
  const field = useId();
  const submit = async () => {
    const ok = await actions.moveFull(id, reason.trim());
    if (ok) { toast(t("path.moved", { analyst: t.actor("Planner") })); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)]" onCloseAutoFocus={returnToMore}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) void submit(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("path.title")}</DialogTitle>
            <DialogDescription>{t("path.what", { analyst: t.actor("Planner") })}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="grid min-w-0 gap-4">
              <p className="text-body-sm text-fg-2">{t("path.keep")}</p>
              <Field id={field} label={t("path.reason")} optional note={t("path.reasonHint")}>
                <Textarea id={field} value={reason} limit={REASON_MAX} kit={kit} rows={3} readOnly={busy} onChange={(e) => setReason(e.target.value)} />
              </Field>
              {actions.problem && <p role="alert" className="text-body-sm text-down-ink" title={actions.problem.original}>{actions.problem.text}</p>}
            </div>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("members.cancel")}</Button>
            <Button type="submit" pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("path.submit")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
