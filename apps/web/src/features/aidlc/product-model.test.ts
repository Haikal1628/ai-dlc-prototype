import { describe, expect, it } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { newRun, productDoing, triaged, intakeDone, type RunState } from "@starterkit/shared/aidlc/run";
import { PRODUCT_PIECES } from "@starterkit/shared/aidlc/product";
import { plainLine, plainSteps } from "@starterkit/shared/aidlc/plain";
import { flowRows } from "./detail-model";
import { getT } from "./i18n";
import { lineWords } from "./localize";
import { plainLineWords, plainStepLabel } from "./plain-words";
import { productPlanBody } from "./project-settings";
import { nextUp, pictureName, productPictureUrl, waves, webAddress } from "./product-model";

const T = 1_800_000_000_000;
const start = (): RunState => triaged(intakeDone(newRun({ id: 1, title: "A stock app", text: "An app that counts our stock.", requester: "Rina", at: T, product: "idea" }), T), T);

describe("a product plan on the pages", () => {
  it("offers next what needs nothing more, and the first left when everything waits", () => {
    const r = (id: string, sent: boolean, ...waitsFor: string[]) => ({ id, sent: sent ? {} : null, waitsFor });
    expect(nextUp([r("R-1", true), r("R-2", false), r("R-3", false, "R-1"), r("R-4", false)]).map((x) => x.id)).toEqual(["R-2", "R-4"]);
    expect(nextUp([r("R-1", true), r("R-2", false, "R-1")]).map((x) => x.id)).toEqual(["R-2"]);
    expect(nextUp([r("R-1", true)])).toEqual([]);
  });
  it("groups the list by the wave it may be built in, in order", () => {
    expect(waves([{ id: "b", wave: 2 }, { id: "a", wave: 1 }, { id: "c", wave: 2 }]).map((w) => [w.wave, w.requests.map((r) => r.id)])).toEqual([[1, ["a"]], [2, ["b", "c"]]]);
  });
  it("links a reference only to a web page, never to what else an agent wrote as an address", () => {
    expect(webAddress("https://example.com/a")?.host).toBe("example.com");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "example.com", ""]) expect(webAddress(bad)).toBeNull();
  });
  it("asks for a picture by its own name, whatever is in it", () => {
    expect(productPictureUrl("s", "r", pictureName("stock", "phone", "dark"))).toBe("/api/spaces/s/aidlc/runs/r/product/pictures/stock-phone-dark.png");
    expect(productPictureUrl("s", "r", "../../x")).toContain("..%2F..%2Fx");
  });
  it("words every piece in both languages, with no key left over", () => {
    for (const lang of ["en", "id"] as const) for (const p of PRODUCT_PIECES) {
      const t = getT(lang), r = productDoing(start(), p, 1);
      for (const s of [lineWords(t, r).text, plainLineWords(t, plainLine(r), null, null)]) expect(s).not.toMatch(/line\.|plain\.|\{/);
    }
    expect(lineWords(getT("id"), productDoing(start(), "references", 1)).text).toBe("Desainer UI/UX sedang mencari referensi di internet.");
  });
  it("shows the steps it really has: no building, no checks, one approval", () => {
    const r = start();
    expect(flowRows(r, [], () => undefined, T, false).map((x) => x.key)).toEqual(["request", "triage", "plan", "planApproval", "added"]);
    expect(plainStepLabel(getT("en"), plainSteps({ ...r, stage: "merged" }))).toBe("Done");
  });
  it("turning it on brings the two agents it needs, and turning it off takes none away", () => {
    const p = (agentRoles: string[]) => ({ agentRoles, orgAgentsOff: [] }) as unknown as AidlcProjectDto;
    expect(productPlanBody(p(["Security"]), true)).toEqual({ productPlan: true, agentRoles: expect.arrayContaining(["Architect", "Designer", "Security"]) });
    expect(productPlanBody(p(["Architect", "Designer"]), true)).toEqual({ productPlan: true });
    expect(productPlanBody(p(["Architect", "Designer"]), false)).toEqual({ productPlan: false });
  });
});
