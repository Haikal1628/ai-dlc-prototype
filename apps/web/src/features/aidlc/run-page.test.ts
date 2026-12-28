import { describe, expect, it } from "vitest";
import { effectApplied, newRun, type RunState } from "@starterkit/shared/aidlc/run";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { pushEntry } from "@starterkit/shared/aidlc/source-push";
import { nextDecision, personNext as next, ownDecisionOff, runMode, decisionBody, deskActor, finalApproval, saidReason, g3Ready, gateOf, pendingKey, personName, productionHealth, releasedWith, rolledBack, rollbackBody, workActor, runTab } from "./run-page";

const base = newRun({ id: 5, title: "Fix the date format", text: "Steps to reproduce: 1.", requester: "Owner", at: 0 });
const at = (r: Partial<RunState>): RunState => ({ ...base, ...r }) as RunState;


describe("run page: when a person is needed next (so the page can be left until then)", () => {
  const effect = (kind: string) => ({ kind }) as RunState["applying"];
  /** In a project whose code lives in the engine's own folder, unless a test says otherwise. */
  const personNext = (r: RunState, source: string | null = null) => next(r, source, r.at + 1);
  it("the next approval while the agents work, also while an approved plan is being locked", () => {
    expect(personNext(at({ stage: "planning" }))).toBe("planApproval");
    for (const stage of ["building", "ci", "qa"] as const) expect(personNext(at({ stage }))).toBe("finalApproval");
    expect(personNext(at({ stage: "g1", applying: effect("lock") }))).toBe("finalApproval");
    expect(personNext(at({ stage: "staging" }))).toBe("releaseApproval");
    expect(personNext(at({ stage: "merged", applying: effect("staging") }))).toBe("releaseApproval");
  });
  it("after a sync with main an approval that still stands is not said to be needed again; one asked again is", () => {
    const synced = (overlap: string[]) => ({ sha: "b".repeat(40), by: "Owen", overlap });
    expect(personNext(at({ stage: "ci", synced: synced([]) }))).toBeNull();
    expect(personNext(at({ stage: "qa", synced: synced(["a.ts"]) }))).toBe("finalApproval");
  });
  it("a plan rewritten after QA's failures goes back to the code without the plan's approval: the final one is next", () => {
    expect(personNext(at({ stage: "planning", replanning: true }))).toBe("finalApproval");
  });
  it("nobody while an approved release runs; done once the change is in the app and nothing is left", () => {
    expect(personNext(at({ stage: "releasing", applying: effect("release") }))).toBe("nobody");
    expect(personNext(at({ stage: "g3", applying: effect("release") }))).toBe("nobody");
    expect(personNext(at({ stage: "live" }))).toBe("done");
    expect(personNext(at({ stage: "merged" }))).toBe("done");
  });
  it("no release is said to finish on its own while an unhealthy one is taken back or a cancelled one's test server stops", () => {
    expect(personNext(at({ stage: "releasing", applying: effect("rollback") }))).toBeNull();
    expect(personNext(at({ stage: "g3", applying: effect("stopStaging") }))).toBeNull();
  });
  it("a change still to be sent to the project's folder or GitHub is on its way, not done; nothing is said before that place is known", () => {
    const merged = { actor: "Orchestrator" as const, title: "Merged", text: "Merged into main as abc1234.", at: 1 };
    for (const stage of ["merged", "live"] as const) {
      const r = (...log: RunState["log"]) => at({ stage, log: [merged, ...log] });
      expect(personNext(r(), "D:/shop"), stage).toBe("sending");
      expect(next(r(), undefined, 2), stage).toBeNull();
      expect(personNext(r(pushEntry("sent", { source: "D:/shop", sha: "abc1234" }, 2)), "D:/shop"), stage).toBe("done");
      expect(personNext(r(pushEntry("dirty", { source: "D:/shop" }, 2)), "D:/shop"), stage).toBeNull();
    }
  });
  it("nothing while the decision card asks someone, before the path is known, during a rollback, or for a request that ended otherwise", () => {
    for (const stage of ["g1", "verified", "g3", "needsInput", "parked", "intake", "triage", "rejected", "killed", "rolledBack"] as const) expect(personNext(at({ stage })), stage).toBeNull();
    expect(personNext(at({ stage: "live", applying: effect("rollback") }))).toBeNull();
  });
});

describe("run page: which decision the run waits on", () => {
  it("G1 at g1, G2 when verified, a question when input is needed, the parked choice when parked, else none", () => {
    expect(gateOf(at({ stage: "g1" }))).toBe("g1");
    expect(gateOf(at({ stage: "verified" }))).toBe("g2");
    // Real runs 1 and 2: a run parked with its approved merge still pending waits on a person; the card must show.
    expect(gateOf(at({ stage: "parked", parkCause: "liveOff", applying: { kind: "merge", sha: "a".repeat(40), by: "u" } }))).toBe("parked");
    expect(gateOf(at({ stage: "verified", applying: { kind: "merge", sha: "a".repeat(40), by: "u" } }))).toBeNull();
    expect(gateOf(at({ stage: "needsInput" }))).toBe("answer");
    expect(gateOf(at({ stage: "parked" }))).toBe("parked");
    expect(gateOf(at({ stage: "building" }))).toBeNull();
  });
  it("no decision while an earlier decision's git step is still being applied", () => {
    expect(gateOf(at({ stage: "verified", applying: { kind: "merge", sha: "abc", by: "u1" } }))).toBeNull();
  });
});

describe("run page: the decision sent to the API", () => {
  it("G1 is bound to the plan version and G2 to the reviewed commit; without them nothing is sent", () => {
    expect(decisionBody(at({ stage: "g1", baselineVersion: "v1" }), "g1", "approve", "")).toEqual({ gate: "g1", choice: "approve", reason: "", version: "v1" });
    expect(decisionBody(at({ stage: "verified", reviewSha: "abc" }), "g2", "rework", "Dates still wrong")).toEqual({ gate: "g2", choice: "rework", reason: "Dates still wrong", sha: "abc" });
    // A new app's design goes with the approval only: asking for changes or rejecting names none.
    expect(["approve", "change"].map((c) => (decisionBody(at({ stage: "g1", baselineVersion: "v1" }), "g1", c, "", "d1") as { design?: string }).design)).toEqual(["d1", undefined]);
    expect(decisionBody(at({ stage: "g1", baselineVersion: null }), "g1", "approve", "")).toBeNull();
    expect(decisionBody(at({ stage: "verified", reviewSha: null }), "g2", "approve", "")).toBeNull();
  });
  it("an answer carries the text; a parked run its way and note", () => {
    expect(decisionBody(base, "answer", "answer", "Use day first")).toEqual({ gate: "answer", answer: "Use day first" });
    expect(decisionBody(base, "parked", "replan", "")).toEqual({ gate: "parked", choice: "replan", reason: "" });
  });
  it("the pressed option shows pending: a question's option by its text, a typed answer as answer, else the choice", () => {
    const q = at({ question: { text: "Which format?", options: ["Day first", "Month first"] } as RunState["question"] });
    expect(pendingKey(q, "answer", "answer", "Day first")).toBe("Day first");
    expect(pendingKey(q, "answer", "answer", "Something else")).toBe("answer");
    expect(pendingKey(q, "g2", "approve", "")).toBe("approve");
  });
});

describe("run page: activity", () => {
  it("a desk opens the activity of whoever works there; an unknown desk opens nothing", () => {
    expect(deskActor("builder")).toBe("Builder");
    // See the work (PRD 12.11): only the agents with a coding view open it from the URL; anything else is no view.
    expect(workActor("Builder")).toBe("Builder");
    expect(workActor("TestAutomation")).toBe("TestAutomation");
    expect(workActor("CI")).toBe("CI"); // the full terminal (PRD 12.11)
    expect(workActor("QA")).toBe("QA"); // the goals and their evidence (QA Evaluator)
    expect(workActor("Owner")).toBeNull();
    expect(workActor("<script>")).toBeNull();
    expect(workActor(null)).toBeNull();
    for (const gone of ["ba", "testauto", "verified"]) expect(deskActor(gone)).toBeNull(); // the network view v3 has no such desk
    expect(deskActor("nowhere")).toBeNull();
  });
  it("a stored user id is never shown as a person's name", () => {
    expect(personName("01a28217-1014-76f4-b0ab-8b22c8d982d9")).toBeUndefined();
    expect(personName("Rina Saputri")).toBe("Rina Saputri");
    expect(personName(undefined)).toBeUndefined();
  });
});

describe("run page: G3 and the release (PRD 8.6 step 3)", () => {
  const readiness = { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: true }, { name: "SMTP_KEY", set: false }] };
  const staging = { target: "staging" as const, url: "http://127.0.0.1:4801/health", status: 200, ms: 3, ok: true, checks: 2 };
  const ev = (x: Partial<RunState["log"][number]>) => ({ actor: "Orchestrator" as const, title: "x", text: "", at: 1, ...x });
  it("G3 waits at g3, not while its release is being applied", () => {
    expect(gateOf(at({ stage: "g3" }))).toBe("g3");
    expect(gateOf(at({ stage: "g3", applying: { kind: "stopStaging", by: "u" } }))).toBeNull();
    expect(decisionBody(at({ stage: "g3" }), "g3", "cancel", "Not this week")).toEqual({ gate: "g3", choice: "cancel", reason: "Not this week" });
    expect(rollbackBody("  Broke the greeting ")).toEqual({ gate: "rollback", reason: "Broke the greeting" });
  });
  it("Ready to release: the latest readiness check and the test server's health after it; none before the check", () => {
    expect(g3Ready(base)).toBeNull();
    const old = { ...staging, ok: false, status: 500 };
    const r = at({ log: [ev({ health: old }), ev({ readiness }), ev({ health: staging }), ev({ health: { ...staging, target: "production", url: "http://127.0.0.1:4802/health" } })] });
    expect(g3Ready(r)).toEqual({ settings: true, keys: { set: 1, total: 2 }, server: { ok: true, status: 200, ms: 3, checks: 2, url: "http://127.0.0.1:4801/health" } });
    expect(g3Ready(at({ log: [ev({ health: staging }), ev({ readiness })] }))?.server).toBeNull();
  });
  it("the final approval: who, when and the reason as given, also through escalation", () => {
    expect(finalApproval(base)).toBeNull();
    const text = 'Evidence bundle read. The merge is applied next. Reason: "Looks "good" to me".';
    expect(finalApproval(at({ log: [ev({ title: "G2 approved", person: "u1", at: 7, text })] }))).toEqual({ person: "u1", at: 7, reason: 'Looks "good" to me' });
    expect(saidReason(`${text} Decided through escalation by the project Admin; the decision belonged to the Approvers.`)).toBe('Looks "good" to me');
    expect(saidReason("The merge is applied next. No reason given.")).toBeNull();
    // The log keeps 160 characters: a cut reason says so.
    expect(saidReason(`x Reason: "${"a".repeat(160)}".`)).toBe(`${"a".repeat(160)}…`);
  });
  it("a rolled back run: who asked and why, or the health check that failed, and the version put back", () => {
    expect(rolledBack(base)).toBeNull();
    const back = ev({ title: "Rolled back", text: "Rolled back to abc1234.", version: "abc1234def" });
    const bad = ev({ title: "Production not healthy", health: { ...staging, target: "production", ok: false, status: 500, checks: 3 } });
    const asked = ev({ title: "Roll back asked", person: "u1", text: 'The previous version is put back next. Reason: "Wrong name".' });
    expect(rolledBack(at({ stage: "rolledBack", log: [asked, back] }))).toEqual({ cause: { code: "person", person: "u1", reason: "Wrong name" }, sha: "abc1234def", stopped: false });
    expect(rolledBack(at({ stage: "rolledBack", log: [bad, back] }))?.cause).toEqual({ code: "unhealthy", checks: 3 });
    expect(rolledBack(at({ stage: "rolledBack", log: [ev({ title: "Release failed" }), back] }))?.cause).toEqual({ code: "failed" });
  });
  it("a first release rolled back leaves production stopped, in the words the shared rules log", () => {
    const live = at({ stage: "live", applying: { kind: "rollback", by: "u1" }, log: [] });
    const done = effectApplied(live, { kind: "rollback", sha: "" }, 9, { nothingBefore: true });
    expect(rolledBack(done)).toMatchObject({ sha: null, stopped: true });
    expect(rolledBack(effectApplied(live, { kind: "rollback", sha: "" }, 9))).toMatchObject({ sha: null, stopped: false });
  });
  it("how it was released: the production command and the version it replaced", () => {
    const e = (x: object) => ({ kind: "command", title: "x", text: "", ...x }) as unknown as RunEvent;
    expect(releasedWith([e({ deploy: "staging", command: "bun run test" })])).toBeNull();
    expect(releasedWith([e({ deploy: "production", command: "bun run deploy", version: "abc" })])).toEqual({ command: "bun run deploy", before: "abc" });
  });
  it("production's address and time come from its latest healthy check", () => {
    const prod = { ...staging, target: "production" as const, url: "http://127.0.0.1:4802/health" };
    expect(productionHealth(at({ log: [ev({ health: prod, at: 5 }), ev({ health: { ...prod, ok: false, status: 503 }, at: 9 })] }))).toEqual({ url: prod.url, at: 5 });
    expect(productionHealth(base)).toBeNull();
  });
});

describe("Q5: the run's mode beside its title (PRD 12.4, less text)", () => {
  it("a recorded run reads Recorded, a sample project's made-up run Sample (TR-09), every other run Live (decision 34: no Practice mode)", () => {
    expect(runMode("simulation")).toBe("sample");
    expect(runMode("recorded")).toBe("recorded");
    expect(runMode("live")).toBe("live");
  });
});

describe("runTab (Q18): Flow, Activity, Files in the URL", () => {
  it("reads ?tab=, Flow by default and for anything unknown", () => {
    const at = (q: string) => runTab(new URLSearchParams(q));
    expect([at(""), at("tab=activity"), at("tab=files"), at("tab=flow"), at("tab=nope")]).toEqual(["flow", "activity", "files", "flow", "flow"]);
  });
  it("a link from before the tabs that filters Activity by an agent (?actor=) opens Activity", () => {
    expect(runTab(new URLSearchParams("actor=Builder"))).toBe("activity");
    expect(runTab(new URLSearchParams("actor=Builder&tab=files"))).toBe("files");
  });
});

describe("Q21: the next decision waiting for the viewer (PRD 12.4, G2: an Approver deciding one after another)", () => {
  const row = (runId: string, title: string) => ({ runId, title });
  it("the first one waiting that is not this run, as the list's order (soonest due first) gives it", () => {
    expect(nextDecision([row("a", "Fix the date"), row("b", "Export CSV")], "a")).toEqual({ href: "/aidlc/requests/b#decision", title: "Export CSV" });
    expect(nextDecision([row("b", "Export CSV"), row("a", "Fix the date")], "a")).toEqual({ href: "/aidlc/requests/b#decision", title: "Export CSV" });
  });
  it("none when nothing else waits, or the list is not read", () => {
    expect(nextDecision([row("a", "Fix the date")], "a")).toBeNull();
    expect(nextDecision([], "a")).toBeNull();
    expect(nextDecision(undefined, "a")).toBeNull();
  });
  it("the id is encoded in the address", () => {
    expect(nextDecision([row("x/y", "Odd")], "a")?.href).toBe("/aidlc/requests/x%2Fy#decision");
  });
});

describe("run page: a Member's own request they may not approve (PRD 4.3, 1.18)", () => {
  const needs = { code: "needsRole" as const };
  it("read-only at G1, G2 and G3 for the requester the API blocks with needsRole", () => {
    for (const g of ["g1", "g2", "g3"] as const) expect(ownDecisionOff(g, needs, "u1", "u1")).toBe(true);
  });
  it("not for someone else's request, another block, no block, or another gate", () => {
    expect(ownDecisionOff("g1", needs, "u2", "u1")).toBe(false);
    expect(ownDecisionOff("g1", { code: "alreadyDecided" }, "u1", "u1")).toBe(false);
    expect(ownDecisionOff("g2", null, "u1", "u1")).toBe(false);
    expect(ownDecisionOff("answer", needs, "u1", "u1")).toBe(false);
    expect(ownDecisionOff("parked", needs, "u1", "u1")).toBe(false);
    expect(ownDecisionOff(null, needs, "u1", "u1")).toBe(false);
  });
});
