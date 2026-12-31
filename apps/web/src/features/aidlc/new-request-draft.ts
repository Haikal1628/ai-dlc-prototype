import { isBuildWith, type BuildWith } from "@starterkit/shared/aidlc/build-with";

/**
 * New request drafts (PRD 0.92, "Draf tidak hilang"): what a person wrote stays in their own browser until they discard
 * it, send it or leave it for seven days. One draft per person, starting words (a fix request has its own, PRD 8.6) and
 * project; nothing goes to the server. Every call takes the storage, or null when the browser gives none, and never
 * throws: a browser that refuses storage only means nothing is kept (the dialog then asks before closing).
 */
export const DRAFT_DAYS = 7;
const PREFIX = "aidlc:request-draft:";

/**
 * `project`: "" while none is chosen. `opened`: the project the dialog opened on. `title`: null while it follows the text.
 * `files`: the names of the files that were attached (never the files: they are attached again, F-A7).
 * `buildWith`: what a new app is to be built with, when that was chosen.
 */
export interface RequestDraft { project: string; opened: string; text: string; title: string | null; at: number; files?: string[]; buildWith?: BuildWith }
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
/** Whose draft, and the words the dialog started from ("" for a plain request). */
export interface DraftOwner { user: string; start: string }

const keyOf = (o: DraftOwner, project: string) => PREFIX + JSON.stringify([o.user, o.start, project]);

/** The browser's storage; null when it is blocked (reading the property itself may throw). */
export function draftStore(): Store | null {
  try { return window.localStorage; } catch { return null; }
}

function parse(raw: string | null, now: number): RequestDraft | null {
  try {
    const d = JSON.parse(raw ?? "") as Partial<RequestDraft> | null;
    if (!d || typeof d.project !== "string" || typeof d.opened !== "string" || typeof d.text !== "string" || !d.text.trim()) return null;
    if ((d.title !== null && typeof d.title !== "string") || typeof d.at !== "number" || !(now - d.at < DRAFT_DAYS * 86_400_000)) return null;
    const files = Array.isArray(d.files) && d.files.length > 0 && d.files.length <= 5 && d.files.every((f) => typeof f === "string" && f.length > 0 && f.length <= 120) ? d.files : undefined;
    return { project: d.project, opened: d.opened, text: d.text, title: d.title, at: d.at, ...(files ? { files } : {}), ...(isBuildWith(d.buildWith) ? { buildWith: d.buildWith } : {}) };
  } catch { return null; }
}

/** The person's drafts, newest first. Expired and unreadable drafts are deleted on the way, whoever wrote them. */
export function readDrafts(store: Store | null, o: DraftOwner, now: number): RequestDraft[] {
  try {
    if (!store) return [];
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX));
    const mine: RequestDraft[] = [];
    for (const k of keys) {
      const d = parse(store.getItem(k), now);
      if (!d) store.removeItem(k);
      else if (k === keyOf(o, d.project)) mine.push(d);
    }
    return mine.sort((a, b) => b.at - a.at);
  } catch { return []; }
}

/** Whether the draft is now kept; false when the browser refused it. */
export function writeDraft(store: Store | null, o: DraftOwner, d: RequestDraft): boolean {
  try {
    if (!store) return false;
    store.setItem(keyOf(o, d.project), JSON.stringify(d));
    return true;
  } catch { return false; }
}

export function dropDraft(store: Store | null, o: DraftOwner, project: string): void {
  try { store?.removeItem(keyOf(o, project)); } catch { /* nothing was kept */ }
}

/** Every draft of one person, gone: the guided training leaves none of its example behind. */
export function dropDraftsOf(store: Store | null, user: string): void {
  try {
    const start = PREFIX + JSON.stringify([user]).slice(0, -1);
    for (const k of Array.from({ length: store?.length ?? 0 }, (_, i) => store!.key(i))) if (k?.startsWith(start)) store!.removeItem(k);
  } catch { /* nothing was kept */ }
}

/**
 * The draft the dialog opens with: the project's own; else the one last written from this same place for another project;
 * else one without a project yet. Opened on no project: the newest. Only for projects the person may still send to.
 */
export function draftFor(drafts: readonly RequestDraft[], allowed: readonly string[], initial: string | null): RequestDraft | null {
  const open = drafts.filter((d) => !d.project || allowed.includes(d.project));
  if (!initial) return open[0] ?? null;
  return open.find((d) => d.project === initial) ?? open.find((d) => d.opened === initial) ?? open.find((d) => !d.project) ?? null;
}
