import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Budget fix B (decision 33 step 3d): the AI-DLC bar is in the first load of every signed-in page, so it stays off the
 * modules that turn API data into words (`localize`, which pulls the run rules and the event titles) and the run cards.
 * It reads Home's data through `use-aidlc-home` and words a duration through `components/dur-text`.
 */
const imports = (file: string) => [...readFileSync(path.join(import.meta.dirname, file), "utf8").replace(/\r\n/g, "\n")
  .matchAll(/^import[^;]*?from "([^"]+)";/gms)].map((m) => m[1]!);

describe("the AI-DLC bar's first load stays small", () => {
  it("top-bar.tsx imports neither localize, the full data hooks nor the run cards", () => {
    const from = imports("top-bar.tsx");
    for (const heavy of ["./localize", "./use-aidlc", "./components/cards"]) expect(from, heavy).not.toContain(heavy);
    expect(from).toContain("./use-aidlc-home");
  });
  it("lib/shared/queries.ts, in every page's first load, takes the run stages from their own module, not the run rules", () => {
    const from = imports("../../lib/shared/queries.ts");
    expect(from).not.toContain("@starterkit/shared/aidlc/run");
    expect(from).toContain("@starterkit/shared/aidlc/stages");
  });
  it("use-aidlc-home.ts and components/dur-text.ts import no localize either", () => {
    for (const f of ["use-aidlc-home.ts", "components/dur-text.ts"]) expect(imports(f).some((s) => s.endsWith("localize")), f).toBe(false);
  });
});
