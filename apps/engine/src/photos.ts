import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cleanName, PICTURE_KINDS, type AttachmentKind } from "@starterkit/shared/aidlc/attachments";
import type { PlanPhoto } from "@starterkit/shared/aidlc/plan-summary";
import { builderMay } from "./gate";
import { gitRun } from "./git";

/**
 * Attached pictures as files of the project (B8). Agents write text only, so a photo that came with a request could be
 * looked at but never used. The System Analyst names it in the plan's short form (`photos`), a person sees it at the plan
 * approval, and the engine copies it, byte for byte, before the Software Engineer starts and again before the gate reads
 * the change: what is committed is the attachment itself, whatever an agent wrote over it.
 */
const ATTACH_MAX = 5, ATTACH_LINE_MAX = 300, ATTACH_INDEX_MAX = 8_192;
const ATTACH_KINDS: ReadonlySet<string> = new Set<AttachmentKind>(["pdf", "docx", "md", "png", "jpeg", "gif", "webp"]);
const ATTACH_LINE = /^- (.+) \(([a-z]+), (\d{1,9}) bytes\): (.+?)(?:, its text: (.+))?$/;

/** One attached file: `file` and `text` (a Word file's words) are relative to the working copy. */
export interface AttachedFile { name: string; kind: AttachmentKind; size: number; file: string; text?: string }

/**
 * The run's attachments, from the INDEX.md the worker writes in the run folder's `attachments/` before every step. An
 * agent could write there too, so only checked lines count: at most 5, each short, a clean name, a known kind, the path
 * of that name in that folder, a file of that size there.
 */
export function attachedFiles(dir: string, runDir: string): AttachedFile[] {
  const rel = `${runDir}attachments/`;
  let index: string;
  try {
    index = readFileSync(path.join(dir, rel, "INDEX.md"), "utf8").slice(0, ATTACH_INDEX_MAX);
  } catch {
    return [];
  }
  const sized = (file: string, size?: number) => {
    try {
      const s = statSync(path.join(dir, file));
      return s.isFile() && (size === undefined || s.size === size);
    } catch {
      return false;
    }
  };
  const out: AttachedFile[] = [];
  for (const l of index.split(/\r?\n/)) {
    if (out.length >= ATTACH_MAX) break;
    const m = l.length <= ATTACH_LINE_MAX ? ATTACH_LINE.exec(l) : null;
    if (!m) continue;
    const [, name, kind, size, file, text] = m as unknown as [string, string, string, string, string, string | undefined];
    if (cleanName(name) !== name || !ATTACH_KINDS.has(kind) || file !== `${rel}${name}` || !sized(file, Number(size))) continue;
    if (text !== undefined && (text !== `${rel}${name}.md` || !sized(text))) continue;
    out.push({ name, kind: kind as AttachmentKind, size: Number(size), file, ...(text ? { text } : {}) });
  }
  return out;
}
/** The attached pictures: the only attachments a plan may put in the project. */
export const attachedPictures = (dir: string, runDir: string) => attachedFiles(dir, runDir).filter((f) => PICTURE_KINDS.includes(f.kind));

/** Whether writing `to` would go through a link, or replace something that is not a plain file. */
function blocked(dir: string, to: string): boolean {
  let at = dir;
  const parts = to.split("/");
  for (const [i, part] of parts.entries()) {
    at = path.join(at, part);
    const s = lstatSync(at, { throwIfNoEntry: false });
    if (!s) return false;
    if (i === parts.length - 1 ? !s.isFile() : !s.isDirectory()) return true;
  }
  return false;
}

export interface PhotoRules { builderPaths: string[]; lockedPaths: string[] }
/** Why the plan's photos cannot be put in the project, as the gate would say it; null when all can. */
export async function photoProblem(dir: string, runDir: string, photos: readonly PlanPhoto[], cfg: PhotoRules): Promise<string | null> {
  const pictures = attachedPictures(dir, runDir);
  for (const p of photos) {
    if (!pictures.some((f) => f.name === p.from)) return `The plan puts the photo ${p.from} in the project, but no attached picture has that name.`;
    if (!builderMay(p.to, cfg)) return `The plan puts the photo ${p.from} where the Software Engineer may not write: ${p.to}.`;
    if (blocked(dir, p.to)) return `The plan puts the photo ${p.from} at a place that is not a plain file of the project: ${p.to}.`;
    if ((await gitRun(["check-ignore", "-q", "--", p.to], dir)).exit === 0) return `The plan puts the photo ${p.from} where git ignores it in this project: ${p.to}.`;
  }
  return null;
}

export interface PhotoFile extends PlanPhoto { bytes: Buffer }
/** The plan's photos, read before an agent starts: it could write over the attachments too. Call after `photoProblem`. */
export function readPhotos(dir: string, runDir: string, photos: readonly PlanPhoto[]): PhotoFile[] {
  const pictures = attachedPictures(dir, runDir);
  return photos.map((p) => ({ ...p, bytes: readFileSync(path.join(dir, pictures.find((f) => f.name === p.from)!.file)) }));
}
/** Writes each photo at its place unless it is there already, byte for byte; returns the ones it wrote. */
export function placePhotos(dir: string, photos: readonly PhotoFile[]): PhotoFile[] {
  return photos.filter((p) => {
    if (blocked(dir, p.to)) throw new Error(`The photo ${p.from} was not copied: ${p.to} is not a plain file of the project.`);
    const at = path.join(dir, p.to);
    if (existsSync(at) && readFileSync(at).equals(p.bytes)) return false;
    mkdirSync(path.dirname(at), { recursive: true });
    writeFileSync(at, p.bytes);
    return true;
  });
}
