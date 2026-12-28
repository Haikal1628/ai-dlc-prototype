"use client";
import { BlockedButton } from "@starterkit/ui/ds";
import { changeReason, noteList, REASON_MAX } from "../design-notes";
import { useT } from "../i18n/lang";
import type { DecisionCardProps, DecisionVariant } from "./decision-card";
import { NoteField } from "./decision-fields";
import DesignNotesList from "./design-notes-list";

/** What opens under the choices once one that takes a note is pressed: the notes on the design, the note itself and Send. */
export default function PickedNote({ id, variant, picked, required, label, text, onText, design, blocked, pending, onSend }: {
  id: string; variant: DecisionVariant; picked: string; required: boolean; label: string; text: string; onText: (v: string) => void;
  design: DecisionCardProps["design"]; blocked: string | null; pending?: boolean; onSend: (reason: string) => void;
}) {
  const t = useT();
  // What goes out with "Ask for changes" of a plan with a design: the notes on its pictures and whatever else was written.
  const own = picked === "change" ? design : undefined, notes = own ? noteList(t, own, own.notes) : [];
  const reason = own ? changeReason(notes, text) : text.trim(), over = own ? reason.length - REASON_MAX : 0;
  return (
    <div className="grid gap-3">
      {picked === "cancel" && <p data-slot="g3-cancel-effect" className="m-0 text-body-sm text-degraded-ink">{t("g3.cancelEffect")}</p>}
      {own && notes.length > 0 && <DesignNotesList notes={notes} onRemove={own.onRemove} />}
      <NoteField key={picked} id={id} label={t("decision.reason")} note={t(required ? "decision.noteNeeded" : "decision.note")}
        value={text} onChange={onText} placeholder={t(own ? "placeholder.g1Design" : `placeholder.${variant as "g1"}`)} focus />
      <div>
        <BlockedButton variant={required ? "caution" : "secondary"} pending={pending} onClick={() => onSend(reason)}
          reason={blocked ?? (over > 0 ? t("decision.tooLong", { n: over }) : required && !text.trim() ? t("decision.needReason") : null)}>
          {t("decision.send", { choice: label })}
        </BlockedButton>
      </div>
    </div>
  );
}
