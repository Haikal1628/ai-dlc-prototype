/**
 * The New request dialog's attached files (F-A7, PRD 0.92, mockup request-baru-modal): one card per picked file with its
 * own progress, error and Remove. A file is checked here before it is sent (the shared rules) and again on the server;
 * the request waits while one uploads and carries only the uploaded ones.
 */
import { ATTACHMENT_LIMITS, type AttachmentKind, type AttachmentRefusal, kindOfName, refusal } from "@starterkit/shared/aidlc/attachments";
import type { CategorySlot } from "@starterkit/ui/ds";
import { categoryChip } from "@/lib/shared/categories";

/** Why a card failed: the shared refusals, one too many, or the server's own words (`server`, with `message`). */
export type AttachError = AttachmentRefusal | "many" | "server";
export interface Attached {
  key: string; name: string; size: number; kind: AttachmentKind | null;
  status: "uploading" | "done" | "failed"; progress: number;
  /** The staged file's id once uploaded. */
  id?: string; error?: AttachError; message?: string;
}

/** Adds the picked files: allowed ones start uploading (`taken`), the rest show why; at most 5 that aren't refused. */
export function addFiles(list: readonly Attached[], picked: readonly { name: string; size: number }[], key: (n: number) => string): { list: Attached[]; taken: Attached[] } {
  const out = [...list], taken: Attached[] = [];
  let live = list.filter((x) => x.status !== "failed").length;
  picked.forEach((f, n) => {
    const base = { key: key(n), name: f.name, size: f.size, kind: kindOfName(f.name), progress: 0 };
    const why = refusal(f) ?? (live >= ATTACHMENT_LIMITS.perRequest ? "many" : null);
    if (why) { out.push({ ...base, status: "failed", error: why }); return; }
    const a: Attached = { ...base, status: "uploading" };
    live++;
    out.push(a);
    taken.push(a);
  });
  return { list: out, taken };
}

export const uploading = (list: readonly Attached[]) => list.some((x) => x.status === "uploading");
export const attachedIds = (list: readonly Attached[]) => list.flatMap((x) => (x.status === "done" && x.id ? [x.id] : []));

const LABEL: Record<AttachmentKind, string> = { pdf: "PDF", docx: "DOC", md: "MD", png: "PNG", jpeg: "JPG", gif: "GIF", webp: "WEBP" };
/** The short word in the card's kind tile. */
export const kindLabel = (k: AttachmentKind | null) => (k ? LABEL[k] : "FILE");
/** Flat token classes per hue (Tailwind needs whole class names): the hue's letters on its own colour at 10%. */
const TINT: Partial<Record<CategorySlot, string>> = {
  violet: "bg-cat-violet/10 text-cat-violet", indigo: "bg-cat-indigo/10 text-cat-indigo", teal: "bg-cat-teal/10 text-cat-teal", pink: "bg-cat-pink/10 text-cat-pink",
};
/** The kind tile's tint, from the kind's category hue (`CATEGORIES.attachmentKind`); an unknown kind stays plain. */
export const kindTint = (k: AttachmentKind | null) =>
  (k && TINT[categoryChip("attachmentKind", k === "pdf" || k === "docx" || k === "md" ? k : "image")]) || "bg-tray text-fg-2";
/** A file's size in the unit people read: KB under a megabyte, MB above. */
export const sizeText = (b: number) => (b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
/** The names a restored draft had attached (files are never kept in the draft, only named), or null. */
export const filesNote = (names: readonly string[]) => (names.length ? names.join(", ") : null);
