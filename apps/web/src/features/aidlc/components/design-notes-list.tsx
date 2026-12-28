"use client";
import { Button } from "@starterkit/ui/ui/button";
import { useT } from "../i18n/lang";

/** The notes on the design that go out with "Ask for changes", each under the name of its picture (mockup penampil-desain). */
export default function DesignNotesList({ notes, onRemove }: { notes: readonly { key: string; name: string; text: string }[]; onRemove: (key: string) => void }) {
  const t = useT();
  return (
    <div data-slot="design-notes-list" className="grid gap-2">
      <p className="m-0 text-body-sm font-semibold text-fg">{t("design.notes.title")}</p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {notes.map((n) => (
          <li key={n.key} className="grid grid-cols-[13rem_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line pb-2 text-body-sm">
            <span className="font-semibold text-fg">{n.name}</span>
            <span className="wrap-anywhere text-fg-2">{n.text}</span>
            <Button type="button" size="sm" variant="ghost" aria-label={t("design.notes.removeOne", { s: n.name })} onClick={() => onRemove(n.key)}>{t("design.notes.remove")}</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
