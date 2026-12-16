"use client";
import { useId, useState } from "react";
import { Button } from "@starterkit/ui/ui/button";
import { useT } from "../i18n/lang";
import type { Words } from "../localize";

/**
 * A line in the viewer's language (content-language ruling (a)). When it was worded from an English source, "Show original"
 * reveals that source under it, marked as English (principle 11). In English there is no original, so no toggle.
 */
export function Translated({ words, defaultOpen = false }: { words: Words; defaultOpen?: boolean }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  if (!words.original) return <span>{words.text}</span>;
  return (
    <span data-slot="translated" className="inline-grid gap-1">
      <span>
        {words.text}{" "}
        <Button type="button" variant="link" size="sm" className="text-body-sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {t(open ? "original.hide" : "original.show")}
        </Button>
      </span>
      {open ? <span id={id} lang="en" className="text-body-sm text-fg-3">{words.original}</span> : null}
    </span>
  );
}
