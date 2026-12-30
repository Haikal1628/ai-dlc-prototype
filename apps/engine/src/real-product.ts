/**
 * One real product phase from the terminal: idea to PRD, requests, technical guide and pages. It spends the owner's plan usage or
 * API credit: start it only with the owner's OK for that one trial. No test runs this file.
 *
 *   bun apps/engine/src/real-product.ts --idea <text file> --out <new folder> [--answers <file.json>] [--no-internet]
 *
 * --answers: [{ "question": "...", "answer": "..." }], after a round that ended with questions. What each agent does shows here
 * while it happens; the result and its cost are in <out>/product.json.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { ProductAnswer, ProductPlan } from "@starterkit/shared/aidlc/product";
import { LOOK_ROUNDS } from "@starterkit/shared/aidlc/run";
import { realBrowserCheck } from "./browser";
import { claudeCli } from "./claude";
import { makeProduct } from "./product";
import type { ProductRole } from "./product-prompts";

const text = { type: "string" } as const;
const { values: v } = parseArgs({ options: { idea: text, out: text, answers: text, "no-internet": { type: "boolean" } } });
if (!v.idea || !v.out) throw new Error("--idea and --out are needed.");
const WHO: Record<ProductRole, string> = { prd: "System Analyst", guide: "Solution Architect", references: "UI/UX Designer, internet", design: "UI/UX Designer", fix: "UI/UX Designer", look: "QA Engineer" };
const out = path.resolve(v.out);
const r = await makeProduct({
  runner: claudeCli, browser: realBrowserCheck, idea: readFileSync(v.idea, "utf8"), outDir: out, internet: !v["no-internet"],
  ...(v.answers ? { answers: JSON.parse(readFileSync(v.answers, "utf8")) as ProductAnswer[] } : {}),
  onActivity: (role, line) => console.log(`[${WHO[role]}] ${line}`),
  onStep: (s) => console.log(`-- ${WHO[s.role]} done: ${s.costLowerBound ? "at least " : ""}$${s.cost.toFixed(2)}, ${Math.round(s.ms / 1000)} s`),
});
const asked = (plan: ProductPlan) => plan.questions.map((q, i) => `  ${i + 1}. ${q.text} [${q.options.join(" / ")}]${q.suggested === undefined ? "" : ` suggested: ${q.options[q.suggested]}`}`).join("\n");
if (!r.ok) console.log(`Not finished: ${r.message}${r.problems ? `\n${r.problems.map((p) => `  - ${p}`).join("\n")}` : ""}${r.plan?.questions.length ? `\nIts questions:\n${asked(r.plan)}` : ""}`);
else if (r.state === "asks") console.log(`Questions first:\n${asked(r.plan)}`);
else {
  console.log(`Ready: ${r.plan.requests.length} requests in ${r.waves.length} waves (${r.waves.map((w) => w.join(" + ")).join(", then ")}), ${r.plan.screens.length} screens, ${r.references.length} references`);
  console.log(r.look.unseen ? `Nobody saw the pages: ${r.look.unseen}` : `The look: ${r.look.rounds} of ${LOOK_ROUNDS} rounds used, ${r.look.open.length} points left`);
}
console.log(`Cost ${r.costLowerBound ? "at least " : ""}$${r.cost.toFixed(2)}, ${Math.round(r.ms / 1000)} s. Documents: ${out}`);
process.exitCode = r.ok ? 0 : 1;
