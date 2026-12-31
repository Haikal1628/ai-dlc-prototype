import { describe, expect, it } from "vitest";
import { newRun } from "@starterkit/shared/aidlc/run";
import type { AidlcProductDto, AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { getT } from "./i18n";
import { planAbout, planBlock, planHref, planStatus } from "./plan-model";

const en = getT("en");
const run = (x: object = {}, from: "idea" | "code" = "idea") => ({ ...newRun({ id: 1, title: "Shop", text: "A shop for one branch.", requester: "u", at: 0, product: from }), ...x });
const row = (x: Partial<AidlcRequestRowDto> = {}) => ({ id: "r", projectId: "p", run: run(), waitingFor: null, decidedBy: null, turn: null, part: null, ...x }) as unknown as AidlcRequestRowDto;
const plan = (approved: boolean, requests: number) => ({ approved, requests, sent: 5, done: 4 });

describe("a plan in the Planning list", () => {
  it("an approved plan says how far its requests are and opens the project, where they are sent", () => {
    const r = row({ plan: plan(true, 9) });
    expect(planStatus(en, r)).toEqual({ tone: "done", text: "Approved, 4 of 9 requests done" });
    expect(planHref(r)).toBe("/aidlc/projects/p");
  });
  it("one written from code has no list, so it is saved and opens itself", () => {
    const r = row({ run: run({ stage: "merged" }, "code") as never, plan: plan(true, 0) });
    expect([planStatus(en, r).text, planHref(r), planAbout(en, r)]).toEqual(["Approved and saved in the project", "/aidlc/requests/r?from=plans", "Written from the code the project already has"]);
  });
  it("one being made, waiting or closed says so in the request's own words, and shows the idea as it was written", () => {
    const tone = (x: Partial<AidlcRequestRowDto>) => planStatus(en, row({ plan: plan(false, 0), ...x })).tone;
    expect([tone({}), tone({ run: run({ stage: "g1" }) as never, waitingFor: { you: true, names: [] } }), tone({ run: run({ stage: "rejected" }) as never })]).toEqual(["working", "waiting", "ended"]);
    expect(planAbout(en, row())).toBe("A shop for one branch.");
  });
});

it("a project that can't get a plan now says why; one that can says nothing", () => {
  const p = (x: Partial<AidlcProductDto>): AidlcProductDto => ({ from: null, why: null, agentsOff: [], plan: null, requests: [], ...x });
  expect(planBlock(en, p({ from: "code" }))).toBeNull();
  expect(planBlock(en, p({ why: "going", plan: { runId: "r", number: 3, from: "idea", approved: false } }))).toContain("#3");
  expect(planBlock(en, p({ why: "made" }))).toContain("already has an approved plan");
  expect(planBlock(en, p({ why: "started" }))).toContain("already at work");
  expect(planBlock(en, p({ from: "idea", agentsOff: ["Designer"] }))).toContain("UI/UX Designer");
});
