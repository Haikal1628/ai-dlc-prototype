import { LOOK_ASPECTS, type LookAspect } from "@starterkit/shared/aidlc/product";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ProductRole } from "../src/product-prompts";

/** Fake answers of the product phase's agents, as the CLI would log them. */
export const PRD = `# Shop
## A. Product
A stock list for a small shop. (brief)
## B. Target users
- **Owner**: looks up what is left. (brief)
## C. Problem and motivation
Counting by hand is slow. (brief)
## D. Goals
- How success is measured. (unspecified)
## E. In the first version
- **E-1 Stock list**: every item with its count. (brief)
- **E-2 Low stock**: what runs out is marked. (brief)
## F. Not in the first version
- Selling online. (brief)
## G. Constraints
- Which rules it must follow. (unspecified)
## H. User journeys
The owner looks up an item.
\`\`\`mermaid
flowchart LR
  a --> b
\`\`\`
## I. Open questions
- How is success measured?
`;
export const PLAN = {
  kind: "A stock list for small shops", screens: [{ id: "stock", name: "Stock" }, { id: "low", name: "Low stock" }, { id: "help", name: "Help" }],
  requests: [{ id: "R-1", title: "Stock list", text: "Show every item with its count.", priority: "Must", covers: ["E-1"], screens: ["stock"], dependsOn: [] }, { id: "R-2", title: "Low stock", text: "Mark every item that runs out.", priority: "Should", covers: ["E-2"], screens: ["low"], dependsOn: [] }],
  questions: [{ text: "How is success measured?", options: ["Time", "Errors"], blocking: false }],
};
export const FINDING = { screen: "stock", aspect: "colour" as LookAspect, picture: "stock.png", what: "Grey on grey.", fix: "Darker text." };
export type Use = { name: string; input: Record<string, unknown>; error?: boolean };
export const log = (structured: unknown, uses: Use[] = [], end: Record<string, unknown> = {}) => [
  { type: "system", subtype: "init" },
  ...uses.flatMap((u, i) => [
    { type: "assistant", message: { content: [{ type: "tool_use", id: `t${i}`, name: u.name, input: u.input }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: `t${i}`, is_error: u.error === true, content: "page" }] } },
  ]),
  { type: "result", subtype: "success", is_error: false, total_cost_usd: 0.1, duration_ms: 10, structured_output: structured, ...end },
].map((l) => JSON.stringify(l)).join("\n");

export type Act = (cwd: string, turn: number) => string | void;
export const put = (cwd: string, files: Record<string, string>) => { for (const [f, t] of Object.entries(files)) { mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); writeFileSync(path.join(cwd, f), t); } };
export const CODE_PRD = `${PRD.replaceAll("(brief)", "(file src/stock.ts:2)")}## J. Guesses\n- It is printed on Friday. (guess)\n`;
export const GOOD: Record<ProductRole, Act> = {
  prdCode: (cwd) => { put(cwd, { "product/prd.md": CODE_PRD }); return log({ ...PLAN, requests: [] }); },
  style: (cwd) => { put(cwd, { "product/DESIGN.md": "# As it is\n" }); return log({ done: true }); },
  prd: (cwd) => { put(cwd, { "product/prd.md": PRD }); return log(PLAN); },
  guide: (cwd) => { put(cwd, { "product/architecture.md": "# Guide\n" }); return log({ parts: ["stock", "marks"], requests: [{ id: "R-1", touches: ["stock"], dependsOn: [] }, { id: "R-2", touches: ["marks"], dependsOn: [] }] }); },
  references: () => log({ references: ["a", "b", "c"].map((x) => ({ url: `https://${x}.example.com/`, title: x.toUpperCase(), field: "same" })) }),
  read: () => log({ pages: [1, 2, 3].map((n) => ({ n, keep: true, why: "clear", take: "Counts first." })) }),
  design: (cwd) => { put(cwd, { "product/DESIGN.md": "# Design\n", "product/prototype/stock.html": "<h1>Stock</h1>", "product/prototype/low.html": "<h1>Low</h1>", "product/prototype/style.css": "h1{}" }); return log({ done: true }); },
  fix: (cwd, turn) => { put(cwd, { "product/prototype/style.css": `h1{order:${turn}}` }); return log({ left: [] }); },
  look: () => judged(),
};
/** QA's answer: 4 for every aspect, or what `low` says. */
export function judged(low: Partial<Record<LookAspect, number>> = {}, findings: unknown[] = [], notSeen: string[] = []) {
  return log({ scores: LOOK_ASPECTS.map((aspect) => ({ aspect, score: low[aspect] ?? 4, evidence: "stock.png" })), findings, notSeen });
}
