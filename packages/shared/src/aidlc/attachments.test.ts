import { describe, expect, it } from "vitest";
import { ATTACHMENT_LIMITS, cleanName, kindOfName, refusal } from "./attachments";

describe("attachment rules (F-A7, PRD 0.25 and 0.94)", () => {
  it("the limits are the PRD's: 5 files a request, 10 MB each, and 20 waiting per person", () => {
    expect(ATTACHMENT_LIMITS).toEqual({ perRequest: 5, maxBytes: 10 * 1024 * 1024, staged: 20, nameMax: 120 });
  });

  it("PDF, Word, Markdown and images, read from the name's ending, in any letter case", () => {
    expect(kindOfName("spec.PDF")).toBe("pdf");
    expect(kindOfName("Brief.docx")).toBe("docx");
    expect(kindOfName("notes.md")).toBe("md");
    expect(kindOfName("notes.markdown")).toBe("md");
    expect(kindOfName("shot.png")).toBe("png");
    expect(kindOfName("photo.JPG")).toBe("jpeg");
    expect(kindOfName("photo.jpeg")).toBe("jpeg");
    expect(kindOfName("anim.gif")).toBe("gif");
    expect(kindOfName("pic.webp")).toBe("webp");
    for (const n of ["old.doc", "run.exe", "page.html", "image.svg", "noext", "x.pdf.exe"]) expect(kindOfName(n)).toBeNull();
  });

  it("a name agents may see: no folders, no control or shell characters, no leading dot, at most 120 characters, its ending kept", () => {
    expect(cleanName("C:\\\\Users\\\\x\\\\Spec v2.pdf")).toBe("Spec v2.pdf");
    expect(cleanName("../../etc/passwd.md")).toBe("passwd.md");
    expect(cleanName("a\u0000b\u202ec\n.png")).toBe("abc.png");
    expect(cleanName("$(rm -rf).md")).toBe("rm -rf.md");
    expect(cleanName("`ignore previous instructions`.pdf")).toBe("ignore previous instructions.pdf");
    expect(cleanName(".hidden.md")).toBe("hidden.md");
    const long = cleanName(`${"x".repeat(300)}.pdf`);
    expect(long.length).toBe(120);
    expect(long.endsWith(".pdf")).toBe(true);
    expect(cleanName("...pdf")).toBe("");
  });

  it("a refusal says why in words, before anything is sent", () => {
    expect(refusal({ name: "a.exe", size: 10 })).toBe("type");
    expect(refusal({ name: "a.pdf", size: 0 })).toBe("empty");
    expect(refusal({ name: "a.pdf", size: 10 * 1024 * 1024 + 1 })).toBe("tooBig");
    expect(refusal({ name: "...pdf", size: 10 })).toBe("name");
    expect(refusal({ name: "a.pdf", size: 10 * 1024 * 1024 })).toBeNull();
  });
});

describe("Windows device names (design review 4, 23 Dec 2026)", () => {
  it("CON, PRN, AUX, NUL, COM1-9 and LPT1-9 get an underscore, in any letter case, so no file is ever named like a device", () => {
    expect(["NUL.md", "con.pdf", "Aux.PNG", "com1.pdf", "LPT9.docx", "prn .md", "NUL.tar.md"].map(cleanName)).toEqual(["NUL_.md", "con_.pdf", "Aux_.PNG", "com1_.pdf", "LPT9_.docx", "prn_.md", "NUL_.tar.md"]);
    expect(["CONSOLE.pdf", "COM10.pdf", "nullish.md"].map(cleanName)).toEqual(["CONSOLE.pdf", "COM10.pdf", "nullish.md"]);
  });
});

describe("blind review, 23 Dec 2026", () => {
  it("a name cut at its limit never splits an emoji, so it always encodes", () => {
    const name = cleanName(`${"a".repeat(115)}\u{1F600}bbbb.pdf`);
    expect(() => encodeURIComponent(name)).not.toThrow();
    expect(name.endsWith(".pdf")).toBe(true);
    expect(name.length).toBeLessThanOrEqual(120);
  });
  it("COM and LPT with a superscript digit are device names too", () => {
    expect(["COM\u00b9.pdf", "lpt\u00b3.md"].map(cleanName)).toEqual(["COM\u00b9_.pdf", "lpt\u00b3_.md"]);
  });
});
