import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { blockFile, hiddenParts, noLinesWhy, SECRET_NAME } from "./hidden-model";

describe("hidden content says what it is and why (Q26, TR-08)", () => {
  it("the secret-looking names are the engine's own list", () => {
    const engine = readFileSync(path.resolve(__dirname, "../../../../engine/src/patch.ts"), "utf8");
    const list = /const SECRET_NAME = (\[.*\]);/.exec(engine)?.[1];
    expect(list).toBe(`[${SECRET_NAME.map(String).join(", ")}]`);
  });
  it("a file without a line view: a run file, a locked test, a secret-looking name, else binary or past the first 20", () => {
    expect(noLinesWhy(".aidlc/runs/3/plan.md", false)).toBe("run");
    expect(noLinesWhy("tests/accept.test.ts", true)).toBe("locked");
    expect(noLinesWhy("config/.env.local", false)).toBe("secret");
    expect(noLinesWhy("keys/server.pem", false)).toBe("secret");
    expect(noLinesWhy("public/logo.png", false)).toBe("other");
  });
  it("a masked value inside a line, and a secret-looking file's whole content under its header", () => {
    expect(hiddenParts("token=[redacted] for [redacted]")).toEqual([{ text: "token=" }, { hidden: "value" }, { text: " for " }, { hidden: "value" }]);
    expect(hiddenParts("  [redacted]", ".env")).toEqual([{ text: "  " }, { hidden: "file" }]);
    expect(hiddenParts("  [redacted]", "src/a.ts")).toEqual([{ text: "  " }, { hidden: "value" }]);
    expect(hiddenParts("nothing hidden")).toEqual([{ text: "nothing hidden" }]);
    expect([blockFile("Reading .env"), blockFile("Writing src/a.ts (3 lines)"), blockFile("Running bun test")]).toEqual([".env", "src/a.ts", undefined]);
  });
});

describe("Masked: the hidden part in words, its reason as its title", () => {
  it("a masked value and a secret file's content, in both languages, never a bare [redacted]", async () => {
    const { createElement: h } = await import("react");
    const { both } = await import("./components/render.test-util");
    const { Masked } = await import("./components/masked");
    const v = both(h("p", null, h(Masked, { line: "key=[redacted]" })));
    expect(v.en).toContain("key=<span data-slot=\"hidden\" title=\"The engine hid it before it left the run: it looked like a password, a key, a token, an email address or a phone number.\" class=\"italic text-code-mute\">[hidden: secret or personal data]</span>");
    expect(v.id).toContain("[disembunyikan: rahasia atau data pribadi]");
    const f = both(h("p", null, h(Masked, { line: "  [redacted]", file: ".env" })));
    expect(f.en).toContain("[hidden: the file&#x27;s name looks like it holds secrets]");
    for (const s of [v.en, v.id, f.en, f.id]) expect(s).not.toContain("[redacted]");
  });
});

describe("Masked in documents, diff lines and Security findings", () => {
  it("takes the place's own ink, and code around a hidden value keeps its colours while the hidden part is never coloured as code", async () => {
    const { createElement: h } = await import("react");
    const { both } = await import("./components/render.test-util");
    const { Masked } = await import("./components/masked");
    const doc = both(h("p", null, h(Masked, { line: "Mail [redacted] for access.", ink: "italic text-fg-3" }))).en;
    expect(doc).toContain("Mail <span data-slot=\"hidden\"");
    expect(doc).toContain("class=\"italic text-fg-3\">[hidden: secret or personal data]</span> for access.");
    const code = both(h("p", null, h(Masked, { line: "const k = [redacted];", render: (s: string) => h("b", null, s) }))).en;
    expect(code).toBe("<p><b>const k = </b><span data-slot=\"hidden\" title=\"The engine hid it before it left the run: it looked like a password, a key, a token, an email address or a phone number.\" class=\"italic text-code-mute\">[hidden: secret or personal data]</span><b>;</b></p>");
  });
});
