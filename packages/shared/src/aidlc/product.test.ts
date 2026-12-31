import { describe, expect, it } from "vitest";
import { betterLook, kindUnnamed, LOOK_ASPECTS, logoFile, logoNames, parseLook, toImprove, parsePlaces, parsePlan, planProblems, PRODUCT_MAX, restyleProblems, waves, type IdentityItem, type ProductPlan, type Restyle } from "./product";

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
  requests: [{ id: "R-1", title: "Stock list", text: "Show every item with its count.", priority: "Must", covers: ["E-1"], screens: ["stock"], dependsOn: [] }, { id: "R-2", title: "Low stock", text: "Mark every item that runs out.", priority: "Should", covers: ["E-2"], screens: ["stock"], dependsOn: ["R-1"] }], ...over,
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
    expect(planProblems(PRD, plan({ requests: [one, { ...two, covers: ["E-2", "E-9"], dependsOn: ["R-7"] }] }), 1)).toEqual(["R-2 says it builds E-9, which section E does not have.", "R-2 depends on R-7, which is not on the list."]);
    expect(planProblems(PRD, plan({ requests: [{ ...one, dependsOn: ["R-2"] }, { ...two, priority: "Must" }] }), 1)).toEqual(["These requests wait for each other: R-1, R-2."]);
    expect(planProblems(PRD, plan({ requests: [one, { ...two, id: "R-1", dependsOn: [] }] }), 1)).toEqual(["The id R-1 is used twice."]);
    expect(planProblems(PRD, plan({ screens: Array.from({ length: PRODUCT_MAX.screens + 1 }, (_, i) => ({ id: `s${i}`, name: "S" })) }), 1).join()).toContain("At most 12 screens");
    expect(planProblems(PRD, plan({ screens: [{ id: "../x", name: "S" }] }), 1).join()).toContain("may hold only");
  });
  it("of an app that exists: a fact names a line the project has, a guess stands apart, and nothing has to be built", () => {
    const files: Record<string, number> = { "src/app/(shop)/page.tsx": 40, "README.md": 9 }, lines = (f: string) => files[f] ?? null;
    const code = PRD.replace("every item with its count. (brief)", "every item with its count. (file src/app/(shop)/page.tsx:12-20; file README.md:3)") + "## J. Guesses\n- The owner prints it on Friday. (guess)\n";
    const none = plan({ requests: [] }), said = (prd: string) => planProblems(prd, none, 1, lines);
    expect(said(code)).toEqual([]);
    expect(said(code.replace("page.tsx:12-20", "page.tsx:12-41")).join()).toContain("page.tsx has 40 lines, not 12-41");
    expect(said(code.replace("README.md:3", "docs/NO.md:3")).join()).toContain("the project has no file docs/NO.md");
    expect(said(code.replace("(guess)", "(brief)")).join()).toContain("does not end with (guess)");
    expect(said(code.replace("Selling online. (brief)", "Selling online. (guess)")).join()).toContain("does not end with where it comes from");
    expect(said(PRD).join()).toContain('Section "## J. Guesses" is missing');
    expect(planProblems(code, plan(), 1).join()).toMatch(/does not end with where it comes from[\s\S]*Section J is only for an app that exists/);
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

describe("what stays of an app that gets a new look", () => {
  const logo = (source: string): IdentityItem => ({ part: "logo", value: "The mark", source });
  it("takes a colour in the ways code writes one, and no name of one", () => {
    const said = (value: string) => restyleProblems(plan({ restyle: { asked: "modern", decide: [], identity: [{ part: "colour", value, source: "file a.css:1" }] } }), ["Make it modern"], () => [`--x: ${value};`]).filter((x) => x.includes("a colour is one value"));
    for (const ok of ["#0a5bd3ff", "0xFF0A5BD3", "rgb(10, 91, 211)", "222.2 47.4% 11.2%", "oklch(0.6 0.2 250 / 80%)", "color(display-p3 0.1 0.3 0.8)", "navy", "indigo-600", "Colors.indigo", "Color(0xFF0A5BD3)", "DarkSlateGray", "stone-50"]) expect(said(ok), ok).toEqual([]);
    for (const bad of ["blue and white", "#xyz", "primary", "theme.primary", "var(--brand)", "rgb(var(--brand))"]) expect(said(bad), bad).toHaveLength(1);
  });
  it("a colour the person names is theirs to word", () => {
    expect(restyleProblems(plan({ restyle: { asked: "modern", decide: [], identity: [{ part: "colour", value: "hijau daun", source: "brief" }] } }), ["Make it modern, hijau daun"], () => null).filter((x) => x.startsWith("Identity,"))).toEqual([]);
  });
  it("two logos of one name stay two, and only a logo's file is one", () => {
    expect([logoFile(logo("file public/logo.svg")), logoFile(logo("file src/Logo.tsx:3-9")), logoFile(logo("brief")), logoFile({ part: "font", value: "Inter", source: "file a.woff2" })]).toEqual(["public/logo.svg", "src/Logo.tsx", null, null]);
    expect([...logoNames(["a/logo.svg", "b/logo.svg", "b/logo.svg", "x/b/Logo.svg"])]).toEqual([["a/logo.svg", "logo.svg"], ["b/logo.svg", "b-logo.svg"], ["x/b/Logo.svg", "x-b-Logo.svg"]]);
  });
  it("the search on the internet is told the kind without the app's name", () => {
    const told = (kind: string, name = "Toko Ana") => kindUnnamed({ kind, restyle: { asked: "x", decide: [], identity: [{ part: "name", value: name, source: "brief" }] } });
    expect(told("Stock list of TOKO-ANA in Bandung")).toBe("Stock list of in Bandung");
    expect(told("A stock list for toko anak shops")).toBe("A stock list for toko anak shops");
    expect(told("Aplikasi kasir untuk warung kecil", "Kasir")).toBe("Aplikasi untuk warung kecil");
    expect(kindUnnamed({ kind: "A list" })).toBe("A list");
  });
});

describe("which requests may run at the same time", () => {
  const at = (id: string, touches: string[], dependsOn: string[] = []) => ({ id, touches, dependsOn });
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
    expect(say([at("R-1", ["layout"]), at("R-2", ["stock data"], ["R-8"])])).toEqual({ problems: ['R-2 touches "stock data", which is not in "parts".', "R-2 depends on R-8, which is not on the list of requests."] });
    expect(say([at("R-1", []), at("R-2", ["stock"])])).toEqual({ problems: ["R-1 names no part it touches."] });
    expect(parsePlaces({ requests: [] }, rs)).toEqual({ problems: ["Your answer was not in the shape asked for."] });
  });
});

it("a request names screens that exist, and a Must never waits for less", () => {
  const [one, two] = plan().requests as [ProductPlan["requests"][0], ProductPlan["requests"][0]];
  expect(planProblems(PRD, plan({ requests: [{ ...one, screens: ["admin"] }, two] }), 1)).toEqual(['R-1 names the screen "admin", which is not among the screens.']);
  expect(planProblems(PRD, plan({ requests: [{ ...one, priority: "Could" }, { ...two, priority: "Must" }] }), 1)).toEqual(["R-2 is a Must and depends on R-1, which is not."]);
  expect(parsePlan(plan({ requests: [{ ...one, priority: "Won't" as "Must" }] }))).toBeNull();
});

describe("QA's scores for the look", () => {
  const scores = (low: Partial<Record<(typeof LOOK_ASPECTS)[number], number>> = {}) => LOOK_ASPECTS.map((aspect) => ({ aspect, score: low[aspect] ?? 4, evidence: "home.png" }));
  const f = { screen: "stock", aspect: "colour" as const, picture: "a.png", what: "Grey on grey.", fix: "Darker text." };
  it("a whole judgement scores every aspect once and says what to do for each that does not pass", () => {
    expect(parseLook({ scores: scores(), findings: [], notSeen: [] })).toEqual({ scores: scores(), findings: [], notSeen: [] });
    expect(parseLook({ scores: scores({ colour: 3 }), findings: [f], notSeen: [] })?.findings).toEqual([f]);
    for (const bad of [{ scores: scores({ colour: 3 }), findings: [], notSeen: [] }, { scores: scores().slice(1), findings: [], notSeen: [] }, { scores: [...scores().slice(1), scores()[1]], findings: [], notSeen: [] }, { scores: scores({ type: 6 }), findings: [], notSeen: [] }, { scores: scores(), findings: [{ ...f, fix: "" }], notSeen: [] }, { findings: [] }]) expect(parseLook(bad)).toBeNull();
  });
  it("only what does not pass goes back, and what the browser found broken always does", () => {
    const broken = { screen: "stock", aspect: "broken" as const, picture: "", what: "Script error", fix: "x" };
    expect(toImprove({ scores: scores(), findings: [f], notSeen: [] }, [])).toEqual([]);
    expect(toImprove({ scores: scores({ colour: 3 }), findings: [f, { ...f, aspect: "type" }], notSeen: [] }, [broken])).toEqual([broken, f]);
  });
  it("the better version: nothing broken first, then fewer that do not pass, then the higher sum", () => {
    const v = (broken: number, low = {}) => ({ broken, scores: scores(low) });
    expect(betterLook(v(0, { colour: 1, type: 1 }), v(1))).toBe(true);
    expect(betterLook(v(0, { colour: 2 }), v(0, { colour: 3, type: 3 }))).toBe(true);
    expect(betterLook(v(0, { colour: 5 }), v(0))).toBe(true);
    expect(betterLook(v(0), v(0))).toBe(false);
    expect(betterLook(v(1, { colour: 5 }), v(0))).toBe(false);
  });
});

describe("a new look for an app that exists (PRD 19.8)", () => {
  const files: Record<string, string[]> = { "src/app.css": [":root {", "  --brand: #C2410C;", "  font-family: \"Inter\", sans-serif;", "}"], "src/page.html": ["<h1>Toko Rina</h1>"], "public/logo.svg": ["<svg/>"] };
  const code = (f: string) => files[f] ?? null, said = ["Shop\n\nTolong rombak  tampilannya, biar modern.", "Belum ada, pakai nama saja"];
  const look = (over: Partial<Restyle> = {}): Restyle => ({
    asked: "rombak tampilannya", decide: [],
    identity: [{ part: "name", value: "Toko Rina", source: "file src/page.html:1" }, { part: "logo", value: "The mark", source: "file public/logo.svg" }, { part: "colour", value: "#c2410c", source: "file src/app.css:2" }, { part: "font", value: "Inter", source: "file src/app.css:1-3" }], ...over,
  });
  const problems = (over: Partial<Restyle> = {}, p: Partial<ProductPlan> = {}) => restyleProblems(plan({ restyle: look(over), ...p }), said, code).join("\n");
  it("holds when the person asked for it and every part of the identity stands where it says", () => {
    expect(problems()).toBe("");
    expect(restyleProblems(plan(), said, code)).toEqual([]);
  });
  it("is never the agent's own idea: the wish is quoted from the person", () => {
    expect(problems({ asked: "make it look better" })).toContain("not in the person's own words");
    expect(parsePlan({ ...plan(), restyle: { asked: " ", identity: [], decide: [] } })).toEqual(plan());
    expect(parsePlan({ ...plan(), restyle: look() })?.restyle).toEqual(look());
    expect(parsePlan({ ...plan(), restyle: { asked: "x" } })).toBeNull();
  });
  it("nothing of the identity is made up: not a value, a line, a file or an answer", () => {
    const one = (part: "name" | "colour", value: string, source: string) => problems({ identity: look().identity.map((i) => (i.part === part ? { part, value, source } : i)) });
    expect(one("colour", "#0000ff", "file src/app.css:2")).toContain("that is not in src/app.css:2");
    expect(one("colour", "#c2410c", "file src/app.css:9")).toContain("has 4 lines, not 9");
    expect(one("colour", "#c2410c", "file src/no.css:1")).toContain("no file src/no.css");
    expect(one("name", "Toko Rina", "file src/page.html")).toContain("name the line");
    expect(one("name", "Toko Rina", "README")).toContain("is no source");
    expect(one("name", "Toko Baru", "brief")).toContain("does not say that");
    expect(one("name", "pakai nama saja", "Q&A §1")).toBe("");
    expect(one("name", "x", "Q&A §7")).toContain("there is no Q&A §7");
  });
  it("what the code does not show is asked, and only a question that is answered first counts", () => {
    const identity = look().identity.filter((i) => i.part !== "logo"), q = { about: "logo" as const, text: "Which logo?", options: ["None", "I'll send it"], blocking: true };
    expect(problems({ identity })).toContain("The logo is neither");
    expect(problems({ identity }, { questions: [{ ...q, blocking: false }] })).toContain("The logo is neither");
    expect(problems({ identity }, { questions: [q], requests: [] })).toBe("");
    expect(parsePlan(plan({ questions: [q] }))?.questions[0]).toEqual(q);
  });
  it("a screen that is drawn anew has a request that brings it in", () => {
    expect(problems({}, { requests: [] })).toContain('No request brings the new look to the screen "stock"');
    expect(problems({}, { screens: [] })).toContain("needs the screens");
  });
  it("a request takes a function away only when the person said it may go", () => {
    const [one, two] = plan().requests as [ProductPlan["requests"][0], ProductPlan["requests"][0]], p = plan({ requests: [one, { ...two, removes: ["E-2"] }] });
    expect(planProblems(PRD, p, 1).join()).toContain("R-2 removes E-2, and no line of section F");
    expect(planProblems(PRD.replace("- Selling online. (brief)", "- E-2 goes. (unspecified)"), p, 1).join()).toContain("R-2 removes E-2");
    expect(planProblems(PRD.replace("- Selling online. (brief)", "- E-2 goes. (Q&A §1)"), p, 1)).toEqual([]);
    expect(planProblems(PRD, plan({ requests: [one, { ...two, removes: ["E-9"] }] }), 1).join()).toContain("removes E-9, which section E does not have");
    expect(parsePlan(p)?.requests[1]!.removes).toEqual(["E-2"]);
  });
});
