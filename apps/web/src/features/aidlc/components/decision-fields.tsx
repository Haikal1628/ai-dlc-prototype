"use client";

import { Field, RadioGroup } from "@starterkit/ui/ds";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { useEffect, useRef } from "react";

/** The Decision card's fields, on some decisions only (an answer, a note after a choice, a parked run's ways): loaded on demand so the run page stays light. */
export function NoteField({ id, label, note, value, onChange, placeholder, focus = false }: {
  id: string; label: string; note?: string; value: string; onChange: (v: string) => void; placeholder: string; focus?: boolean;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  // A choice asked for the note: the field takes the focus as it appears.
  useEffect(() => { if (focus) box.current?.focus(); }, [focus]);
  return (
    <Field id={id} label={label} note={note}>
      <Textarea ref={box} id={id} value={value} onChange={(e) => onChange(e.target.value)} rows={2} placeholder={placeholder} />
    </Field>
  );
}

export function WayPicker<T extends string>({ name, legend, value, onChange, options }: {
  name: string; legend: string; value: T | ""; onChange: (v: T) => void; options: { value: T; label: string; description?: string }[];
}) {
  return <RadioGroup name={name} legend={legend} className="[&>legend]:sr-only" value={value} onChange={(v) => onChange(v as T)} options={options} />;
}
