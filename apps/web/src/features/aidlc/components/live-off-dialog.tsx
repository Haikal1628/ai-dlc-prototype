"use client";
import { useId, useState } from "react";
import { Field } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { dialogWords } from "../dialog-words";
import { useT } from "../i18n/lang";

/** Turning the live app off (PRD 8.6) says what people lose and asks why; from "In production" and the project's ⋯ menu. */
export function LiveOffDialog({ onClose, onConfirm, onCloseAutoFocus }: { onClose: () => void; onConfirm: (reason: string) => Promise<unknown>; onCloseAutoFocus?: (e: Event) => void }) {
  const t = useT();
  const kit = useKitT();
  const id = useId();
  const [reason, setReason] = useState("");
  return (
    <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) onClose(); }} auditFields={false} reasons={[]} destructive onCloseAutoFocus={onCloseAutoFocus}
      title={t("liveSwitch.offTitle")} description={t("liveSwitch.offBody")} impact={[t("liveSwitch.offImpact1"), t("liveSwitch.offImpact2")]} actionLabel={t("liveSwitch.off")}
      extra={(
        <Field id={`${id}-reason`} label={t("rollback.reason")} note={t("rollback.reasonNote")} required>
          <Textarea id={`${id}-reason`} value={reason} rows={3} limit={500} kit={kit} autoFocus placeholder={t("liveSwitch.placeholder")} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      onConfirm={async () => {
        if (!reason.trim()) throw new Error(t("liveSwitch.needReason"));
        await onConfirm(reason.trim());
      }} />
  );
}
