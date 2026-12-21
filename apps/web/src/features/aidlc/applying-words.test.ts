import { describe, expect, it } from "vitest";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { plainLine } from "@starterkit/shared/aidlc/plain";
import { getT } from "./i18n";
import { lineWords } from "./localize";
import { plainLineWords } from "./plain-words";

/** A decision taken, its effect not applied yet (run.applying): the run page's Now line and the rows say so, in both languages. */
const at = 1_800_000_000_000;
const verified = { id: 5, stage: "verified", log: [], at, applying: null } as unknown as RunState;
const merging = { ...verified, applying: { kind: "merge", sha: null, by: "dimas" } } as RunState;
const locking = { ...verified, stage: "building", applying: { kind: "lock", version: null, by: "ana" } } as RunState;

describe("words for a decision being applied", () => {
  it("the Now line: English from the shared line, Indonesian from its code, never 'waiting on'", () => {
    expect(lineWords(getT("en"), merging).text).toBe("Applying the decision: merging.");
    expect(lineWords(getT("id"), merging).text).toBe("Keputusan sedang diterapkan: perubahan digabungkan ke aplikasi.");
    expect(lineWords(getT("id"), locking).text).toBe("Keputusan sedang diterapkan: tes penerimaan dikunci.");
  });
  it("the plain sentence of Home, Decisions and Requests rows", () => {
    expect(plainLineWords(getT("en"), plainLine(merging), null, null)).toBe("Approved. Adding the change to the app.");
    expect(plainLineWords(getT("id"), plainLine(merging), null, null)).toBe("Disetujui. Perubahan sedang ditambahkan ke aplikasi.");
    expect(plainLineWords(getT("en"), plainLine(locking), null, null)).toBe("Plan approved. Locking the tests it must pass.");
  });
});
