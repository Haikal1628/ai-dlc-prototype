import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import type { AidlcRunDesignDto } from "@starterkit/shared/contracts/aidlc";
import { api } from "@/lib/client/api";
import { aidlcRunDesign } from "@/lib/shared/queries";
import type { DesignNotes } from "./design-notes";

/** A drawing ends long after its run's last event, so while one waits or is drawn it is read again this often. */
const DRAWING_MS = 10_000;

/** The run's newest design in Figma; `design` is null when none was asked for. */
export function useRunDesign(space: string, id: string) {
  const { key, url } = aidlcRunDesign(space, id);
  return useQuery({
    queryKey: key, queryFn: () => api<AidlcRunDesignDto>(url),
    refetchInterval: (q) => (q.state.data?.plan === "waiting" || ["pending", "running"].includes(q.state.data?.design?.state ?? "") ? DRAWING_MS : false),
  });
}

const NO_NOTES: DesignNotes = {};
const keep = (design: string) => `aidlc-design-notes:${design}`;
/** What this page has read or written, so a browser that keeps nothing still holds the notes as long as the page. */
const read = new Map<string, DesignNotes>();
const readers = new Set<() => void>();
function kept(design: string | null): DesignNotes {
  if (!design) return NO_NOTES;
  const had = read.get(design);
  if (had) return had;
  let notes = NO_NOTES;
  try {
    const x: unknown = JSON.parse(window.localStorage.getItem(keep(design)) ?? "{}");
    if (x && typeof x === "object") notes = Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1]));
  } catch { /* Not readable: none. */ }
  read.set(design, notes);
  return notes;
}
/**
 * A person's notes on one design, before they are sent with "Ask for changes". They stay in this browser, so a reload loses
 * nothing; the next design starts without any.
 */
export function useDesignNotes(design: string | null) {
  const notes = useSyncExternalStore((f) => { readers.add(f); return () => readers.delete(f); }, () => kept(design), () => NO_NOTES);
  const save = (next: DesignNotes) => {
    if (!design) return;
    read.set(design, next);
    try {
      if (Object.keys(next).length) window.localStorage.setItem(keep(design), JSON.stringify(next)); else window.localStorage.removeItem(keep(design));
    } catch { /* Kept for this page only. */ }
    for (const f of readers) f();
  };
  return {
    notes,
    // From what is kept now, not from the last render: a picture left with an unsaved note saves it as the next one opens.
    set: (key: string, text: string) => save({ ...kept(design), [key]: text }),
    remove: (key: string) => save(Object.fromEntries(Object.entries(kept(design)).filter(([k]) => k !== key))),
    clear: () => save(NO_NOTES),
  };
}
