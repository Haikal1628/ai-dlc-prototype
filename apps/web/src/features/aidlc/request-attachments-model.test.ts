import { describe, expect, it } from "vitest";
import { addFiles, attachedIds, filesNote, kindLabel, kindTint, sizeText, uploading, type Attached } from "./request-attachments-model";

const file = (name: string, size = 100) => ({ name, size });

describe("the request's attached files (F-A7, mockup request-baru-modal)", () => {
  it("each picked file gets its own card: allowed ones wait to upload, others show the reason in words", () => {
    const { list, taken } = addFiles([], [file("Spec v2.pdf"), file("run.exe"), file("big.png", 10 * 1024 * 1024 + 1), file("empty.md", 0), file("...pdf")], (n) => `k${n}`);
    expect(list.map((x) => [x.name, x.status, x.error ?? null])).toEqual([
      ["Spec v2.pdf", "uploading", null], ["run.exe", "failed", "type"], ["big.png", "failed", "tooBig"], ["empty.md", "failed", "empty"], ["...pdf", "failed", "name"],
    ]);
    expect(taken.map((x) => x.key)).toEqual(["k0"]);
  });

  it("at most 5 per request: the sixth is refused, counting only those not refused", () => {
    const five = addFiles([], [1, 2, 3, 4, 5].map((n) => file(`f${n}.pdf`)), (n) => `a${n}`).list;
    const { list, taken } = addFiles(five, [file("f6.pdf")], (n) => `b${n}`);
    expect(taken).toEqual([]);
    expect(list.at(-1)).toMatchObject({ name: "f6.pdf", status: "failed", error: "many" });
  });

  it("send waits while one uploads; only the uploaded ones go with the request", () => {
    const list: Attached[] = [
      { key: "a", name: "a.pdf", size: 1, kind: "pdf", status: "done", progress: 1, id: "id-a" },
      { key: "b", name: "b.pdf", size: 1, kind: "pdf", status: "uploading", progress: 0.4 },
      { key: "c", name: "c.exe", size: 1, kind: null, status: "failed", progress: 0, error: "type" },
    ];
    expect(uploading(list)).toBe(true);
    expect(attachedIds(list)).toEqual(["id-a"]);
    expect(uploading(list.filter((x) => x.key !== "b"))).toBe(false);
  });

  it("words: the kind tile, the size, and the restored-draft note", () => {
    expect(kindLabel("jpeg")).toBe("JPG");
    expect(kindLabel(null)).toBe("FILE");
    expect(sizeText(1536)).toBe("1.5 KB");
    expect(sizeText(2 * 1024 * 1024)).toBe("2.0 MB");
    expect([sizeText(45), sizeText(1023)]).toEqual(["45 B", "1023 B"]);
    expect(filesNote([])).toBeNull();
    expect(filesNote(["a.pdf", "b.png"])).toBe("a.pdf, b.png");
  });
});

describe("kind tile tint (mockup request-baru-modal, design 23 Dec 2026)", () => {
  it("each kind its category hue as flat token classes, the four image kinds one hue, an unknown kind plain", () => {
    expect(kindTint("pdf")).toBe("bg-cat-violet/10 text-cat-violet");
    expect(kindTint("docx")).toBe("bg-cat-indigo/10 text-cat-indigo");
    expect(kindTint("md")).toBe("bg-cat-teal/10 text-cat-teal");
    expect(new Set(["png", "jpeg", "gif", "webp"].map((k) => kindTint(k as "png")))).toEqual(new Set(["bg-cat-pink/10 text-cat-pink"]));
    expect(kindTint(null)).toBe("bg-tray text-fg-2");
  });
});
