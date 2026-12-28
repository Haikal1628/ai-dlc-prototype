"use client";
import { type FormEvent, useId, useState } from "react";
import { REVIEW_NOTE_MAX, reviewCounts } from "@starterkit/shared/aidlc/human-review";
import type { ReviewLabel } from "@starterkit/shared/aidlc/run";
import { Field, RadioGroup } from "@starterkit/ui/ds";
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

type When = "blind" | "seen";

/**
 * PRD 11.1: the seat of the final approval checks the change and says what they found, the label Results' "Did the AI
 * reviewer miss a problem?" counts. Whether they checked before reading QA's result is asked, kept and said honestly:
 * only a check made before counts. QA's verdict (`pass`) is not shown here, so the dialog
 * itself never breaks a blind check; it only picks what is said once the check is saved.
 * "Take back" is offered once the person has a check of this verdict. Loaded on first use; the route checks again.
 */
export default function CheckQaDialog({ space, id, verdictSeq, pass, mine, onClose }: { space: string; id: string; verdictSeq: number; pass: boolean; mine: ReviewLabel | null; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const actions = useAidlcActions(space);
  const qa = t.actor("QA");
  const [found, setFound] = useState<ReviewLabel | "">("");
  const [when, setWhen] = useState<When | "">("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const busy = actions.busy === "review";
  const field = useId();
  const back = found === "retracted";
  const foundError = tried && !found ? t("review.pickFound") : null;
  const whenError = tried && !back && !when ? t("review.pickWhen") : null;
  const options = (["confirmed", "qaMissed", "acGap", ...(mine && mine !== "retracted" ? ["retracted"] as const : [])] as const).map((v) => ({
    value: v, label: t(`review.found.${v}`, { qa }), description: t(`review.found.${v}Hint`, { qa }),
  }));
  const submit = async () => {
    setTried(true);
    if (!found || (!back && !when)) return;
    const blind = !back && when === "blind";
    const ok = await actions.review(id, { label: found, blind, note: note.trim(), verdictSeq });
    if (ok) { toast(t(back ? "review.savedBack" : !blind ? "review.savedSeen" : reviewCounts(found, blind, pass) ? "review.saved" : "review.savedAside", { qa })); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)]" onCloseAutoFocus={returnToMore}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) void submit(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("review.title")}</DialogTitle>
            <DialogDescription>{t("review.what", { qa })}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="grid min-w-0 gap-5">
              {mine && <p className="text-body-sm text-fg-2">{t(`review.mine.${mine}`, { qa })}</p>}
              <RadioGroup name={`${field}-found`} legend={t("review.found")} required value={found} onChange={setFound} options={options} error={foundError} />
              {!back && <RadioGroup name={`${field}-when`} legend={t("review.when")} required value={when} onChange={setWhen} error={whenError} options={[
                { value: "blind", label: t("review.when.blind", { qa }), description: t("review.when.blindHint") },
                { value: "seen", label: t("review.when.seen", { qa }), description: t("review.when.seenHint") },
              ]} />}
              <Field id={field} label={t("review.note")} optional note={t("review.noteHint")}>
                <Textarea id={field} value={note} limit={REVIEW_NOTE_MAX} kit={kit} rows={3} readOnly={busy} onChange={(e) => setNote(e.target.value)} />
              </Field>
              {actions.problem && <p role="alert" className="text-body-sm text-down-ink" title={actions.problem.original}>{actions.problem.text}</p>}
            </div>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("members.cancel")}</Button>
            <Button type="submit" pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("review.submit")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
