// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AidlcProductDto } from "@starterkit/shared/contracts/aidlc";
import { PROPOSAL } from "@starterkit/shared/aidlc/event-flows.test-util";
import { DecisionCard } from "./components/decision-card";
import ProductPlan from "./components/product-plan";
import { inApp } from "./components/render.test-util";
import { ProjectProduct } from "./project-product";

let product: AidlcProductDto;
let sent: { title?: string; productRequest?: string; text: () => string } | undefined;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("./project-runs", () => ({ runHref: (id: string) => `/aidlc/requests/${id}` }));
vi.mock("./top-bar", () => ({ useNewRequest: (fix: typeof sent) => ({ reason: null, start: () => undefined, dialog: (sent = fix, h("i", { "data-dialog": "" })) }) }));
vi.mock("./use-product", () => ({ useProduct: () => ({ data: product }), useRunProduct: () => ({ data: { prd: "# PRD\n\n<img src=x onerror=alert(1)>", guide: "g", design: null } }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(el: React.ReactElement) {
  const at = document.createElement("div");
  document.body.append(at);
  root = createRoot(at);
  await act(async () => root!.render(inApp(el)));
  return at;
}
const one = (id: string, x: Partial<AidlcProductDto["requests"][number]> = {}) => ({ id, title: `Title ${id}`, text: `The words of ${id} as planned.`, priority: "Must" as const, wave: 1, sent: null, waitsFor: [], ...x });
const base: AidlcProductDto = { on: true, from: null, why: null, agentsOff: [], plan: null, requests: [] };
const project = () => show(h(ProjectProduct, { space: "s", projectId: "p", settingsHref: null }));

describe("the product plan on the project page", () => {
  it("shows nothing for a project that does not plan its product, so its page stays as it was", async () => {
    product = { ...base, on: false, why: "off" };
    expect((await project()).textContent).toBe("");
  });
  it("sends a suggested request as itself, with its own words, only when pressed", async () => {
    product = { ...base, why: "made", plan: { runId: "r1", number: 1, from: "idea", approved: true }, requests: [one("R-1", { sent: { runId: "r2", number: 2, done: true } }), one("R-2"), one("R-3", { waitsFor: ["R-2"] })] };
    const at = await project();
    expect([...at.querySelectorAll("[data-suggested]")].map((x) => x.getAttribute("data-suggested"))).toEqual(["R-2"]);
    expect(sent?.productRequest).toBeUndefined();
    await act(async () => at.querySelector<HTMLButtonElement>('[data-suggested="R-2"] button')!.click());
    expect([sent?.title, sent?.productRequest, sent?.text()]).toEqual(["Title R-2", "R-2", "The words of R-2 as planned."]);
  });
  it("keeps what a person writes on screen when someone else's request changes the panel under it", async () => {
    product = { ...base, from: "idea" };
    const at = await project();
    expect(at.querySelector("button")!.textContent).toBe("Write the idea");
    product = { ...base, why: "started" };
    await act(async () => root!.render(inApp(h(ProjectProduct, { space: "s", projectId: "p", settingsHref: null }))));
    expect([at.querySelector("button"), at.querySelector("[data-dialog]") !== null]).toEqual([null, true]);
  });
  it("keeps the approved list when the switch is turned off later, and says why no plan can start without its agents", async () => {
    product = { ...base, on: false, why: "made", plan: { runId: "r1", number: 1, from: "idea", approved: true }, requests: [one("R-1")] };
    expect((await project()).querySelector("[data-suggested]")).not.toBeNull();
    await act(async () => root?.unmount());
    product = { ...base, from: "code", agentsOff: ["Designer"] };
    expect((await project()).textContent).toContain("UI/UX Designer");
  });
});

describe("a product plan to approve", () => {
  const card = (ready: boolean) => h(DecisionCard, { variant: "g1", request: "An idea", product: { view: h("p", { id: "plan" }, "Plan"), ready }, onDecide: decided });
  const decided = vi.fn();
  const approve = (at: Element) => [...at.querySelectorAll("button")].find((b) => b.textContent === "Approve the product plan")!;
  it("can't be approved before it can be seen, and shows no empty plan of a request", async () => {
    const at = await show(card(false));
    await act(async () => approve(at).click());
    expect(decided).not.toHaveBeenCalled();
    expect([at.querySelector("#plan") !== null, at.querySelector('[data-slot="plan-none"]')]).toEqual([true, null]);
    await act(async () => root!.render(inApp(card(true))));
    await act(async () => approve(at).click());
    expect(decided).toHaveBeenCalledWith(expect.objectContaining({ choice: "approve" }));
  });
  it("says that nobody could see the design also when there is no picture of it at all", async () => {
    const plan = { ...PROPOSAL, pictures: [], look: { passed: false, rounds: 0, scores: [], open: [], unseen: "The browser took no picture." } };
    expect((await show(h(ProductPlan, { space: "s", id: "r", from: "idea", plan, deciding: true }))).textContent).toContain("Nobody has judged this design.");
  });
  it("says what nobody judged and what is still not good, and runs nothing an agent wrote", async () => {
    const plan = { ...PROPOSAL, references: [{ title: "Bad", url: "javascript:alert(1)", field: "same" as const }], look: { passed: false, rounds: 5, scores: [{ aspect: "type" as const, score: 2 }], open: [{ screen: "stock", what: "Too crowded." }], unseen: "No browser." } };
    const at = await show(h(ProductPlan, { space: "s", id: "r", from: "idea", plan, deciding: true }));
    for (const words of ["Nobody has judged this design.", "Too crowded.", "Not passed yet"]) expect(at.textContent).toContain(words);
    expect(at.querySelector('a[href^="javascript"]')).toBeNull();
    await act(async () => { const d = at.querySelector("details")!; d.open = true; d.dispatchEvent(new Event("toggle")); });
    expect(at.querySelector('img[src="x"]')).toBeNull();
    expect(at.textContent).toContain("<img src=x onerror=alert(1)>");
  });
});
