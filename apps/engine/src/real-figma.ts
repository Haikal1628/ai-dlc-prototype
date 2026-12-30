/**
 * One real Figma job from the terminal (rancangan-figma.md, step 2). It spends the owner's plan usage or API credit and
 * writes to the team's Figma account: start it only with the owner's OK for that one trial. No test runs this file.
 *
 *   bun apps/engine/src/real-figma.ts --dir <a copy of the project> --out <new folder> --project <name> --brief <text>
 *     --screens "tasks=Task list;done=Finished tasks" (--file <key> | --plan <planKey> --name <file name>) --basis app|design [--max-usd <n>]
 *     [--again <out>.json]   takes only the pictures again, of a design that a refused result says was drawn (with --file)
 *
 * The pictures go to <out>; what happened, also when the result is refused, to <out>.json: cost, time, each tool call by
 * name, what each agent call cost, the file's key and each picture's size. No token, no download address and no plan key goes in it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DESIGN_BASES } from "@starterkit/shared/aidlc/figma";
import { claudeCli } from "./claude";
import { drawDesign } from "./figma";
import { download } from "./figma-pictures";

const text = { type: "string" } as const;
const { values: v } = parseArgs({ options: { dir: text, out: text, project: text, brief: text, screens: text, file: text, plan: text, name: text, basis: text, "max-usd": text, again: text } });
const need = (k: "dir" | "out" | "project" | "brief" | "screens"): string => { const x = v[k]; if (!x) throw new Error(`--${k} is needed.`); return x; };
if (v.file ? v.plan || v.name : !v.plan || !v.name) throw new Error("Give --file, or --plan and --name for a project without a file.");
const basis = DESIGN_BASES.find((b) => b === v.basis);
if (!basis) throw new Error("--basis is needed: app for an app that is built, design for one drawn before its code.");

const out = path.resolve(need("out"));
const before = v.again ? (JSON.parse(readFileSync(v.again, "utf8")) as { frames?: Record<string, string>; notInCode?: string[] }) : null;
const r = await drawDesign({
  runner: claudeCli, download, dir: path.resolve(need("dir")), runDir: ".aidlc/runs/figma/", outDir: out, project: need("project"), brief: need("brief"), basis,
  file: v.file ? { key: v.file } : { planKey: v.plan!, name: v.name! },
  screens: need("screens").split(";").map((s) => { const [id = "", name = ""] = s.split("=", 2); return { id: id.trim(), name: name.trim() || id.trim() }; }),
  ...(before ? { frames: before.frames ?? {}, notInCode: before.notInCode ?? [] } : {}),
  ...(v["max-usd"] !== undefined ? { maxUsd: Number(v["max-usd"]) } : {}),
});
writeFileSync(`${out}.json`, JSON.stringify(r, null, 2));
console.log(r.ok ? `Done: ${r.pictures.length} pictures in ${out}` : `Not used: ${r.message}`);
console.log(`Cost ${r.costLowerBound ? "at least " : ""}$${r.cost.toFixed(2)}, ${Math.round(r.ms / 1000)} s, ${r.calls.length} tool calls (${r.calls.filter((c) => !c.ok).length} failed)`);
for (const c of r.steps) console.log(`  ${c.step}: ${c.costLowerBound ? "at least " : ""}$${c.cost.toFixed(3)}, ${Math.round(c.ms / 1000)} s`);
if (r.ok) {
  const n = (l: { count: number }[]) => l.reduce((s, x) => s + x.count, 0), c = r.check;
  console.log(c.done ? `Checked in Figma: ${n(c.loose)} not from a variable or style, ${n(c.unsure)} not certain; contrast too low in ${c.contrast.length} colour pairs, not certain in ${n(c.contrastUnsure)} places` : `Not checked in Figma: ${c.why}`);
  if (r.notInCode.length) console.log(`Drawn, but not in the code yet: ${r.notInCode.join(", ")}`);
}
if (r.fileKey) console.log(`File: https://www.figma.com/design/${r.fileKey}`);
process.exitCode = r.ok ? 0 : 1;
