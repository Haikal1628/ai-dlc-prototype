/**
 * One real product phase from the terminal: idea to PRD, requests, references, design and technical guide. It spends the owner's plan usage or
 * API credit: start it only with the owner's OK for that one trial. No test runs this file.
 *
 *   bun apps/engine/src/real-product.ts --idea <text file> --out <new folder> [--answers <file.json>] [--no-internet] [--code <folder> [--redo]] [--before <folder>]
 *
 * --code: a clean copy of a project that exists (`git worktree add`): its PRD is written from its code. --redo: with a new look
 * for it, its functions and identity kept. --before: the folder of an earlier
 * result; the last answer says what is to change.
 * --answers: [{ "question": "...", "answer": "..." }], after a round that ended with questions. What each agent does shows here
 * while it happens; the result and its cost are in <out>/product.json.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DESIGNED_SCREENS, type ProductAnswer, type ProductPlan } from "@starterkit/shared/aidlc/product";
import { LOOK_ROUNDS } from "@starterkit/shared/aidlc/run";
import { realBrowserCheck } from "./browser";
import { claudeCli } from "./claude";
import { makeProduct } from "./product";
import type { ProductRole } from "./product-prompts";
import { realReferenceShots } from "./reference-shots";

const text = { type: "string" } as const;
const { values: v } = parseArgs({ options: { idea: text, out: text, answers: text, code: text, redo: { type: "boolean" }, before: text, "no-internet": { type: "boolean" } } });
if (!v.idea || !v.out) throw new Error("--idea and --out are needed.");
const WHO: Record<ProductRole, string> = { prd: "System Analyst", prdCode: "System Analyst, reading the code", style: "UI/UX Designer, reading the code", guide: "Solution Architect", references: "UI/UX Designer, searching", read: "UI/UX Designer, references", design: "UI/UX Designer", fix: "UI/UX Designer", look: "QA Engineer" };
const out = path.resolve(v.out);
const r = await makeProduct({
  runner: claudeCli, browser: realBrowserCheck, photograph: realReferenceShots, idea: readFileSync(v.idea, "utf8"), outDir: out, internet: !v["no-internet"],
  ...(v.answers ? { answers: JSON.parse(readFileSync(v.answers, "utf8")) as ProductAnswer[] } : {}),
  ...(v.code ? { code: path.resolve(v.code), redo: !!v.redo } : {}), ...(v.before ? { before: path.resolve(v.before) } : {}),
  onActivity: (role, line) => console.log(`[${WHO[role]}] ${line}`),
  onStep: (s) => console.log(`-- ${WHO[s.role]} done: ${s.costLowerBound ? "at least " : ""}$${s.cost.toFixed(2)}, ${Math.round(s.ms / 1000)} s`),
});
const asked = (plan: ProductPlan) => plan.questions.map((q, i) => `  ${i + 1}. ${q.text} [${q.options.join(" / ")}]${q.suggested === undefined ? "" : ` suggested: ${q.options[q.suggested]}`}`).join("\n");
if (!r.ok) console.log(`Not finished: ${r.message}${r.problems ? `\n${r.problems.map((p) => `  - ${p}`).join("\n")}` : ""}${r.plan?.questions.length ? `\nIts questions:\n${asked(r.plan)}` : ""}${r.designed ? "\nThe design was made and is in the folder." : ""}`);
else if (r.state === "asks") console.log(`Questions first:\n${asked(r.plan)}`);
else {
  console.log(`Ready: ${r.plan.requests.length} requests in ${r.waves.length} waves (${r.waves.map((w) => w.join(" + ")).join(", then ")}), ${r.plan.screens.length} screens (${Math.min(r.plan.screens.length, DESIGNED_SCREENS)} designed), ${r.references.length} references`);
  if (r.fewReferences) console.log(r.fewReferences);
  const l = r.look;
  console.log(l.unseen ? `Nobody judged the pages: ${l.unseen}` : `The look ${l.passed ? "passed" : "did not pass"}: ${l.scores.map((s) => `${s.aspect} ${s.score}`).join(", ")}; ${l.rounds} of ${LOOK_ROUNDS} rounds used, ${l.open.length} points left${l.cutShort ? `; ended early: ${l.cutShort}` : ""}`);
}
console.log(`Cost ${r.costLowerBound ? "at least " : ""}$${r.cost.toFixed(2)}, ${Math.round(r.ms / 1000)} s. Documents: ${out}`);
process.exitCode = r.ok ? 0 : 1;
