// The server's own check of an attached file (F-A7, design condition 1 and 4): its first bytes match its kind, and a
// Word file's text is read into Markdown with bounds (entries, unpacked size), no DTD or entity followed, no dependency.
import { describe, expect, it } from "bun:test";
import { deflateRawSync } from "node:zlib";
import { DOCX_CUT, DOCX_TEXT_MAX, docxText, sniff } from "../../attachment-files";

/** A zip as a .docx is one: local headers, the central directory, its end record. */
function zip(files: Record<string, string | Uint8Array>, o: { stored?: boolean; flags?: number } = {}): Uint8Array {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const raw = typeof body === "string" ? Buffer.from(body) : Buffer.from(body);
    const data = o.stored ? raw : deflateRawSync(raw);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(o.flags ?? 0, 6); local.writeUInt16LE(o.stored ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(o.flags ?? 0, 8); c.writeUInt16LE(o.stored ? 0 : 8, 10);
    c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(local, n, data);
    central.push(c, n);
    at += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`;
const para = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;

describe("sniff: the first bytes match the kind the name says", () => {
  it("each kind by its own signature", () => {
    expect(sniff("pdf", new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true);
    expect(sniff("png", Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(true);
    expect(sniff("jpeg", Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(sniff("gif", new TextEncoder().encode("GIF89a.."))).toBe(true);
    expect(sniff("webp", new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe(true);
    expect(sniff("docx", zip({ "word/document.xml": doc(para("x")) }))).toBe(true);
    expect(sniff("md", new TextEncoder().encode("# Title\n\nSome text, héllo.\n"))).toBe(true);
  });
  it("a renamed file or a binary as Markdown is refused", () => {
    expect(sniff("pdf", new TextEncoder().encode("MZ\u0090\u0000"))).toBe(false);
    expect(sniff("png", new TextEncoder().encode("%PDF-1.7"))).toBe(false);
    expect(sniff("md", Uint8Array.of(0x41, 0x00, 0x42))).toBe(false);
    expect(sniff("md", Uint8Array.of(0xc3, 0x28))).toBe(false);
    expect(sniff("docx", new TextEncoder().encode("PK but not really"))).toBe(false);
  });
});

describe("docxText: a Word file's words as Markdown, bounded", () => {
  it("paragraphs, tabs and breaks; the five XML entities and numbered ones read; tags dropped", () => {
    const text = docxText(zip({ "[Content_Types].xml": "<x/>", "word/document.xml": doc(para("First &amp; best") + `<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>&#8220;c&#x201D;</w:t></w:r></w:p>`) }));
    expect(text).toBe("First & best\n\na\tb\n\u201cc\u201d\n");
  });
  it("a stored (uncompressed) entry reads too", () => {
    expect(docxText(zip({ "word/document.xml": doc(para("plain")) }, { stored: true }))).toBe("plain\n");
  });
  it("refused: no document part, a DOCTYPE or an entity, an encrypted entry, too many entries, or too much unpacked", () => {
    expect(docxText(zip({ "other.xml": "<x/>" }))).toBeNull();
    expect(docxText(zip({ "word/document.xml": `<!DOCTYPE x [<!ENTITY a "b">]>${doc(para("&a;"))}` }))).toBeNull();
    expect(docxText(zip({ "word/document.xml": doc(para("x")) }, { flags: 1 }))).toBeNull();
    const many: Record<string, string> = { "word/document.xml": doc(para("x")) };
    for (let i = 0; i < 2_100; i++) many[`f${i}`] = "";
    expect(docxText(zip(many))).toBeNull();
    // 40 MB of the same letter packs into a few kilobytes: the unpacked cap refuses it while inflating.
    expect(docxText(zip({ "word/document.xml": doc(para("a".repeat(40 * 1024 * 1024))) }))).toBeNull();
    expect(docxText(new TextEncoder().encode("not a zip"))).toBeNull();
  });
});

describe("docxText reads the XML in one linear pass (design review 1, 23 Dec 2026)", () => {
  it("several MB of \"<\" without \">\", and of \"<w:br \", finish quickly", () => {
    for (const fill of ["<", "<w:br ", "<w:tab", "</w:p"]) {
      const xml = fill.repeat(Math.ceil((4 * 1024 * 1024) / fill.length));
      const t0 = performance.now();
      docxText(zip({ "word/document.xml": xml }));
      expect([fill, performance.now() - t0 < 1_500]).toEqual([fill, true]);
    }
  });
  it("the text agents read is capped at DOCX_TEXT_MAX characters, saying so at the end", () => {
    const text = docxText(zip({ "word/document.xml": doc(para("word ".repeat(100_000))) }))!;
    expect(text.length).toBeLessThanOrEqual(DOCX_TEXT_MAX + 200);
    expect(text.trimEnd().endsWith(DOCX_CUT)).toBe(true);
  });
  it("the same words as before: tags gone, tab, break and paragraph kept, entities read", () => {
    expect(docxText(zip({ "word/document.xml": doc(`<w:p><w:r><w:t xml:space="preserve">a &lt;b&gt;</w:t><w:tab/><w:t>c</w:t><w:br w:type="page"/><w:t>d</w:t></w:r></w:p>`) }))).toBe("a <b>\tc\nd\n");
  });
});

