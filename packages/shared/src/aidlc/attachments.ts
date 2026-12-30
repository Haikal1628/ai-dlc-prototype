/**
 * A request's attachments (F-A7, PRD 0.25 and 0.94): what may be attached and the name agents see. zod-free, so the
 * New request dialog refuses a file before it is sent, and the server says the same.
 */
export const ATTACHMENT_LIMITS = { perRequest: 5, maxBytes: 10 * 1024 * 1024, staged: 20, nameMax: 120 } as const;

export type AttachmentKind = "pdf" | "docx" | "md" | "png" | "jpeg" | "gif" | "webp";
const ENDINGS: Record<string, AttachmentKind> = { pdf: "pdf", docx: "docx", md: "md", markdown: "md", png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", webp: "webp" };

/** The kinds that are pictures: the only attachments a plan may put in the project as files (B8). */
export const PICTURE_KINDS: readonly AttachmentKind[] = ["png", "jpeg", "gif", "webp"];

/** The kind a name says it is, by its last ending; the server also checks the file's first bytes. */
export function kindOfName(name: string): AttachmentKind | null {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? (ENDINGS[m[1]!.toLowerCase()] ?? null) : null;
}

const DEVICE = /^(con|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])$/i;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/** Characters a shell, a prompt or a terminal could read as more than a name. */
const UNSAFE = /[\p{Cc}\p{Cf}`$(){}[\]<>|;&*?"'\\/:]/gu;

/**
 * The name agents and people see: the last part of a path only, no control, formatting or shell characters, no leading
 * dot, spaces collapsed, at most `nameMax` characters with its ending kept. "" when nothing is left before the ending.
 */
export function cleanName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  const ext = dot > -1 && /^\.[a-z0-9]{1,10}$/i.test(base.slice(dot)) ? base.slice(dot) : "";
  const stem = (ext ? base.slice(0, dot) : base).replace(UNSAFE, "").replace(LONE_SURROGATE, "").replace(/\s+/g, " ").replace(/^[\s.]+/, "").trim();
  if (!stem) return "";
  // Cut by UTF-16 units, never inside a pair: half an emoji makes a name that can't be encoded (blind review).
  const cut = stem.slice(0, ATTACHMENT_LIMITS.nameMax - ext.length).replace(/[\uD800-\uDBFF]$/, "");
  const name = `${cut.trimEnd()}${ext}`;
  // Windows reads CON, NUL, COM1 … before the first dot as a device, whatever follows: an underscore after it.
  const first = name.split(".")[0]!;
  return DEVICE.test(first) ? `${first}_${name.slice(first.length)}` : name;
}

export type AttachmentRefusal = "type" | "name" | "empty" | "tooBig";
/** Why a file can't be attached, or null; checked in the dialog before it is sent and again on the server. */
export function refusal(f: { name: string; size: number }): AttachmentRefusal | null {
  if (!kindOfName(f.name)) return "type";
  if (!cleanName(f.name)) return "name";
  if (f.size <= 0) return "empty";
  if (f.size > ATTACHMENT_LIMITS.maxBytes) return "tooBig";
  return null;
}
