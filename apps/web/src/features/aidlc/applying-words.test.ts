import { describe, expect, it } from "vitest";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { plainLine } from "@starterkit/shared/aidlc/plain";
import { getT } from "./i18n";
import { lineWords } from "./localize";
import { plainLineWords } from "./plain-words";
import { stateWord } from "./lists-model";

/** A decision taken, its effect not applied yet (run.applying): the run page's Now line and the rows say so, in both languages. */
const at = 1_800_000_000_000;
const verified = { id: 5, stage: "verified", log: [], at, applying: null } as unknown as RunState;
const merging = { ...verified, applying: { kind: "merge", sha: null, by: "dimas" } } as RunState;
const locking = { ...verified, stage: "building", applying: { kind: "lock", version: null, by: "ana" } } as RunState;

describe("words for a decision being applied", () => {
  it("the Now line: English from the shared line, Indonesian from its code, never 'waiting on'", () => {
    expect(lineWords(getT("en"), merging).text).toBe("Applying the decision: adding the change to the app.");
    expect(lineWords(getT("id"), merging).text).toBe("Keputusan sedang diterapkan: perubahan dimasukkan ke aplikasi.");
    expect(lineWords(getT("id"), locking).text).toBe("Keputusan sedang diterapkan: tes penerimaan dikunci.");
  });
  it("the plain sentence of Home, Decisions and Requests rows", () => {
    expect(plainLineWords(getT("en"), plainLine(merging), null, null)).toBe("Approved. Adding the change to the app.");
    expect(plainLineWords(getT("id"), plainLine(merging), null, null)).toBe("Disetujui. Perubahan sedang ditambahkan ke aplikasi.");
    expect(plainLineWords(getT("en"), plainLine(locking), null, null)).toBe("Plan approved. Locking the tests it must pass.");
  });
});

describe("the run header's state word while a decision is applied (run #5: approved at G2, the merge still to run)", () => {
  it("says what is pending, never the gate that was already decided", () => {
    expect(stateWord(getT("en"), merging)).toBe("Approved, adding to the app");
    expect(stateWord(getT("id"), merging)).toBe("Disetujui, sedang dimasukkan ke aplikasi");
    expect(stateWord(getT("en"), locking)).toBe("Approved, locking tests");
    expect(stateWord(getT("id"), locking)).toBe("Disetujui, tes sedang dikunci");
    expect(stateWord(getT("en"), verified)).not.toBe("Approved, adding to the app");
  });
  it("a run a person closed is Closed; one refused at a gate is Rejected", () => {
    expect(stateWord(getT("en"), { ...verified, stage: "rejected", closed: true })).toBe("Closed");
    expect(stateWord(getT("id"), { ...verified, stage: "rejected", closed: true })).toBe("Ditutup");
    expect(stateWord(getT("en"), { ...verified, stage: "rejected", closed: false })).toBe("Rejected");
  });
  it("a parked run keeps its own word: a parked decision still waits there", () => {
    expect(stateWord(getT("en"), { ...merging, stage: "parked" } as RunState)).toBe(stateWord(getT("en"), { ...verified, stage: "parked" } as RunState));
  });
  it("a run waiting for its turn is Queued, never Starting", () => {
    const waiting = { ...verified, stage: "intake", applying: { kind: "start" }, log: [{ actor: "Orchestrator", title: "Queued", text: "Waiting.", at: 1 }] } as unknown as RunState;
    expect(stateWord(getT("en"), waiting)).toBe("Queued");
    expect(stateWord(getT("id"), waiting)).toBe("Masuk antrean");
  });
});
