// The server's check of an attached file's bytes (F-A7, design conditions 1 and 4). Pure: no database, no disk.
import type { AttachmentKind } from "@starterkit/shared/aidlc/attachments";
import { inflateRawSync } from "node:zlib";

const starts = (b: Uint8Array, sig: readonly number[], at = 0) => sig.every((x, i) => b[at + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const utf8 = (b: Uint8Array): string | null => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return null;
  }
};

/** The file's first bytes are the kind its name says: a renamed program or a binary as Markdown is refused. */
export function sniff(kind: AttachmentKind, b: Uint8Array): boolean {
  switch (kind) {
    case "pdf": return starts(b, ascii("%PDF-"));
    case "png": return starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpeg": return starts(b, [0xff, 0xd8, 0xff]);
    case "gif": return starts(b, ascii("GIF87a")) || starts(b, ascii("GIF89a"));
    case "webp": return starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8);
    case "docx": return starts(b, [0x50, 0x4b, 0x03, 0x04]) && docxText(b) !== null;
    case "md": { const t = utf8(b); return t !== null && !t.includes("\u0000"); }
  }
}

/** Bounds for reading a Word file: a zip may claim anything, so each is checked before or while it is unpacked. */
export const DOCX_BOUNDS = { entries: 2_000, unpacked: 20 * 1024 * 1024 } as const;
const XML_ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * A Word file's words as Markdown text: its `word/document.xml` only, paragraphs as blank lines. Null (refused) when it
 * isn't a readable zip, has more than `entries` entries, claims or unpacks more than `unpacked` bytes, is encrypted or
 * zip64, or its XML has a DOCTYPE or an entity declaration: nothing external is ever followed.
 */
export function docxText(b: Uint8Array, bounds = DOCX_BOUNDS): string | null {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    // The end record sits in the last 22 bytes plus a comment of at most 64 KiB.
    let end = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65_535); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) return null;
    const count = v.getUint16(end + 10, true), cdAt = v.getUint32(end + 16, true);
    if (count > bounds.entries || count === 0xffff || cdAt === 0xffffffff) return null;
    let at = cdAt, claimed = 0, part: { method: number; size: number; local: number } | null = null;
    for (let i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== 0x02014b50) return null;
      const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), raw = v.getUint32(at + 24, true);
      const nameLen = v.getUint16(at + 28, true), extra = v.getUint16(at + 30, true), comment = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
      if (flags & 1) return null;
      claimed += raw;
      if (claimed > bounds.unpacked) return null;
      const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nameLen));
      if (name === "word/document.xml") part = { method, size, local };
      at += 46 + nameLen + extra + comment;
    }
    if (!part || v.getUint32(part.local, true) !== 0x04034b50) return null;
    const start = part.local + 30 + v.getUint16(part.local + 26, true) + v.getUint16(part.local + 28, true);
    const packed = b.subarray(start, start + part.size);
    const bytes = part.method === 0 ? packed : part.method === 8 ? inflateRawSync(packed, { maxOutputLength: bounds.unpacked }) : null;
    if (!bytes || bytes.length > bounds.unpacked) return null;
    const xml = utf8(bytes);
    if (xml === null || /<!DOCTYPE|<!ENTITY/i.test(xml)) return null;
    const text = xml
      .replace(/<w:tab\s*\/>/g, "\t").replace(/<w:br\b[^>]*\/>/g, "\n").replace(/<\/w:p>/g, "\n\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
        if (e[0] !== "#") return XML_ENTITY[e] ?? m;
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      })
      .replace(/\n{3,}/g, "\n\n").trim();
    return `${text}\n`;
  } catch {
    // Out of bounds, a bad deflate stream, or past maxOutputLength: unreadable.
    return null;
  }
}
