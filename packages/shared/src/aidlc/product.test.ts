import { describe, expect, it } from "vitest";
import { parseLook, parsePlaces, parsePlan, planProblems, PRODUCT_MAX, waves, type ProductPlan } from "./product";

const PRD = `# Product PRD
## A. Product
A list of what a small shop has in stock. (brief)
## B. Target users
- **Shop owner**: checks the stock by phone. (brief; Q&A §1)
## C. Problem and motivation
Counting by hand takes too long. (brief)
## D. Goals
- How success is measured. (unspecified)
## E. In the first version
- **E-1 Stock list**: every item with its count. (brief)
- **E-2 Low stock**: items that run out are marked. (Q&A §1)
## F. Not in the first version
- Selling online. (brief)
## G. Constraints
- Rules it must follow. (unspecified)
## H. User journeys
The owner looks up an item. (brief)
\`\`\`mermaid
flowchart LR
  a --> b
\`\`\`
## I. Open questions
- How is success measured?
`;
const plan = (over: Partial<ProductPlan> = {}): ProductPlan => ({
  kind: "A stock list for small shops", screens: [{ id: "stock", name: "Stock" }], questions: [],
  requests: [{ id: "R-1", title: "Stock list", text: "Show it.", covers: ["E-1"], needs: [] }, { id: "R-2", title: "Low stock", text: "Mark it.", covers: ["E-2"], needs: ["R-1"] }], ...over,
});

describe("a product PRD in Mega-SDD's form", () => {
  it("passes when every claim says where it comes from and the requests cover the first version", () => {
    expect(planProblems(PRD, plan(), 1)).toEqual([]);
    expect(planProblems(PRD.replaceAll("\n", "\r\n"), plan(), 1)).toEqual([]);
    expect(planProblems(PRD.replaceAll("(brief)", "`(brief)`").replace("```mermaid", "  ```mermaid "), plan(), 1)).toEqual([]);
  });
  it("a claim nobody made is named: no source, or an answer that was never given", () => {
    expect(planProblems(PRD.replace("Selling online. (brief)", "Selling online."), plan(), 1)).toEqual(['Section F: this line does not end with where it comes from: "- Selling online."']);
    expect(planProblems(PRD, plan(), 0).join()).toContain("there is no Q&A §1");
    expect(planProblems(PRD.replace("every item with its count. (brief)", "every item with its count. (unspecified)"), plan(), 1).join()).toContain("is a question, not a part of the first version");
  });
  it("a missing or empty section and a journey without a diagram are named", () => {
    expect(planProblems(PRD.replace("## G. Constraints\n- Rules it must follow. (unspecified)\n", ""), plan(), 1)).toEqual(['Section "## G. Constraints" is missing.']);
    expect(planProblems(PRD.replace("- How is success measured?\n", ""), plan(), 1)).toEqual(["Section I is empty."]);
    expect(planProblems(PRD.replace("```mermaid", "```"), plan(), 1)).toEqual(["Section H has no Mermaid diagram."]);
  });
  it("the list of requests leaves nothing out, invents nothing and has an order", () => {
    const [one, two] = plan().requests as [ProductPlan["requests"][0], ProductPlan["requests"][0]];
    expect(planProblems(PRD, plan({ requests: [one] }), 1)).toEqual(["No request builds E-2."]);
    expect(planProblems(PRD, plan({ requests: [one, { ...two, covers: ["E-2", "E-9"], needs: ["R-7"] }] }), 1)).toEqual(["R-2 says it builds E-9, which section E does not have.", "R-2 needs R-7, which is not on the list."]);
    expect(planProblems(PRD, plan({ requests: [{ ...one, needs: ["R-2"] }, two] }), 1)).toEqual(["These requests wait for each other: R-1, R-2."]);
    expect(planProblems(PRD, plan({ requests: [one, { ...two, id: "R-1", needs: [] }] }), 1)).toEqual(["The id R-1 is used twice."]);
    expect(planProblems(PRD, plan({ screens: Array.from({ length: PRODUCT_MAX.screens + 1 }, (_, i) => ({ id: `s${i}`, name: "S" })) }), 1).join()).toContain("At most 8 screens");
    expect(planProblems(PRD, plan({ screens: [{ id: "../x", name: "S" }] }), 1).join()).toContain("may hold only");
  });
  it("a vague idea ends in its questions, not in a refusal: the first version may wait for the answer", () => {
    const vague = PRD.replace(/(## E\..*\n)[^#]*/, "$1").replace(/(## H\..*\n)[\s\S]*(?=## I)/, "$1").replaceAll("Q&A §1", "brief");
    const asks = plan({ requests: [], screens: [], questions: [{ text: "What must it do first?", options: ["Stock", "Bills"], blocking: true }] });
    expect(planProblems(vague, asks, 0)).toEqual([]);
    expect(planProblems(vague.replace("## F.", "- What it does first. (unspecified)\n## F."), asks, 0)).toEqual([]);
    expect(planProblems(vague, { ...asks, questions: [] }, 0)).toEqual(["Section E is empty.", "Section H is empty.", "Section H has no Mermaid diagram.", "The list of requests is empty."]);
    expect(planProblems(vague.replace("- Selling online. (brief)", "- Selling online."), asks, 0).join()).toContain("does not end with where it comes from");
  });
  it("with everything answered there may be nothing left to ask", () => {
    const answered = PRD.replaceAll("(unspecified)", "(Q&A §1)").replace("- How is success measured?\n", "");
    expect(planProblems(answered, plan(), 1)).toEqual([]);
  });
  it("a claim can't hide in a heading, a quote or a code block, and more than one source may be named", () => {
    for (const hidden of ["### Card payments are a must", "> Everyone signs in with Google.", "```\nCard payments\n```", "| Pay | by card |"]) {
      expect(planProblems(PRD.replace("## F.", `${hidden}\n## F.`), plan(), 1).join(), hidden).toContain("no heading, quote, table or code block");
    }
    expect(planProblems(PRD.replace("(brief; Q&A §1)", "(brief, Q&A §1, §2)"), plan(), 2)).toEqual([]);
    expect(planProblems(PRD.replace("(brief; Q&A §1)", "(unspecified; brief)"), plan(), 1)).toHaveLength(1);
  });
  it("an answer of another shape is no plan", () => {
    expect(parsePlan(plan())).toEqual(plan());
    for (const bad of [null, {}, { ...plan(), kind: "" }, { ...plan(), requests: [{ id: "R-1" }] }, { ...plan(), questions: [{ text: "Which?", options: ["one"], blocking: true }] }]) expect(parsePlan(bad)).toBeNull();
    expect(parsePlan({ ...plan(), questions: [{ text: "Which?", options: ["a", "b"], blocking: true, suggested: 5 }] })?.questions[0]).toEqual({ text: "Which?", options: ["a", "b"], blocking: true });
  });
});

describe("which requests may run at the same time", () => {
  const at = (id: string, touches: string[], needs: string[] = []) => ({ id, touches, needs });
  it("together when they touch different things, one after another when they share one or need one", () => {
    expect(waves([at("R-1", ["layout"]), at("R-2", ["stock"], ["R-1"]), at("R-3", ["report"], ["R-1"]), at("R-4", ["stock"], ["R-1"])])).toEqual([["R-1"], ["R-2", "R-3"], ["R-4"]]);
  });
  it("one that names nothing it touches goes alone", () => {
    expect(waves([at("R-1", []), at("R-2", ["a"]), at("R-3", ["b"])])).toEqual([["R-1"], ["R-2", "R-3"]]);
    expect(waves([at("R-2", ["a"]), at("R-1", []), at("R-3", ["b"])])).toEqual([["R-2", "R-3"], ["R-1"]]);
  });
  const rs = plan().requests, say = (requests: unknown, parts = ["Layout", "stock"]) => parsePlaces({ parts, requests }, rs);
  it("the Solution Architect's answer covers every request and keeps the needs the plan had", () => {
    expect(say([at("R-2", ["Stock", "stock"]), at("R-1", ["layout"])])).toEqual({ places: [at("R-1", ["layout"]), at("R-2", ["stock"], ["R-1"])] });
  });
  it("it may turn two requests around: the technical order is its own to judge", () => {
    expect(say([at("R-1", ["layout"], ["R-2"]), at("R-2", ["stock"])])).toEqual({ places: [at("R-1", ["layout"], ["R-2"]), at("R-2", ["stock"])] });
  });
  it("what is wrong with it is named, so it can be corrected", () => {
    expect(say([at("R-1", ["layout"])])).toEqual({ problems: ["R-2 must be in your answer once."] });
    expect(say([at("R-1", ["layout"], ["R-2"]), at("R-2", ["stock"], ["R-1"])])).toEqual({ problems: ["These requests wait for each other: R-1, R-2."] });
    expect(say([at("R-1", ["layout"]), at("R-2", ["stock data"], ["R-8"])])).toEqual({ problems: ['R-2 touches "stock data", which is not in "parts".', "R-2 needs R-8, which is not on the list of requests."] });
    expect(say([at("R-1", []), at("R-2", ["stock"])])).toEqual({ problems: ["R-1 names no part it touches."] });
    expect(parsePlaces({ requests: [] }, rs)).toEqual({ problems: ["Your answer was not in the shape asked for."] });
  });
});

it("QA's look at the pictures: whole findings only", () => {
  const f = { screen: "stock", rule: "M-01", picture: "a.png", what: "Grey on grey.", fix: "Darker text." };
  expect(parseLook({ findings: [f], notSeen: [] })).toEqual({ findings: [f], notSeen: [] });
  expect(parseLook({ findings: [{ ...f, fix: "" }], notSeen: [] })).toBeNull();
  expect(parseLook({ findings: [] })).toBeNull();
});
