import { DESIGNED_SCREENS, type ProductProposal } from "@starterkit/shared/aidlc/product";
import { BUILD_NAMES, type BuildWith } from "@starterkit/shared/aidlc/build-with";
import { ARTIFACTS } from "@starterkit/shared/aidlc/events";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { blobHash, git, gitRun, names, ORCHESTRATOR } from "./git";
import type { ProductJob, ProductResult, Reference } from "./product";
import { BEFORE, PAGES, PICTURES, PLACES, PRODUCT_DOCS, productMay, REFERENCES_FILE, REQUESTS, SHOWN } from "./product-files";

/**
 * A run that writes the product's plan (PRD 19.2, docs/aidlc/rancangan-agent-produk.md), on the project's side: which of
 * the phase's documents go into the project and where, and the one file its approval is bound to. The phase itself is
 * product.ts; what the project gets is documents only, which the gate checks like any agent's change.
 */
export type ProductInput = Omit<ProductJob, "runner" | "photograph" | "model">;
const filesUnder = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll("\\", "/")).sort() : []);

/** Names, addresses and what was learned: the pictures of other people's pages stay out of the project. */
const referencesText = (rs: readonly Reference[]): string =>
  `# References\n\nProducts the design learned from. Nothing of theirs was copied.\n\n${rs.map((r) => `## ${r.title}\n\n${r.url} (${r.field === "same" ? "the same kind of product" : "another field"})\n\n${r.notes}\n`).join("\n")}`;

/**
 * The pictures of the drawn screens themselves, by the name each gets in the project ("stock-desktop-light.png"): the browser
 * check calls the page it starts with "home" and the others by their file. Those of empty and error states stay outside.
 */
export function mainPictures(names: readonly string[], drawn: readonly { id: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [n, s] of drawn.entries()) for (const f of names) {
    const m = new RegExp(`^(?:${n === 0 ? "home" : `${s.id}-html`.slice(0, 40)})-(desktop|phone)-(light|dark)\\.png$`).exec(f);
    if (m) out[`${s.id}-${m[1]}-${m[2]}.png`] = f;
  }
  return out;
}

/** What the person reads when they approve, from the phase's own result. */
function proposalOf(r: ProductResult & { ok: true; state: "ready" }, dir: string): ProductProposal {
  const placed = JSON.parse(readFileSync(path.join(dir, REQUESTS), "utf8")) as ProductProposal["requests"];
  const drawn = existsSync(path.join(dir, PAGES)) ? r.plan.screens.slice(0, DESIGNED_SCREENS) : [], l = r.look;
  return {
    kind: r.plan.kind, screens: r.plan.screens.map((s) => ({ ...s, drawn: drawn.includes(s) })), requests: placed, questions: r.plan.questions.map((q) => q.text),
    references: r.references.map(({ title, url, field }) => ({ title, url, field })), ...(r.fewReferences ? { fewReferences: r.fewReferences } : {}),
    look: { passed: l.passed, rounds: l.rounds, scores: l.scores.map(({ aspect, score }) => ({ aspect, score })), open: l.open.map(({ screen, what }) => ({ screen, what })), ...(l.unseen ? { unseen: l.unseen } : {}), ...(l.cutShort ? { cutShort: l.cutShort } : {}) },
    pictures: Object.keys(mainPictures(filesUnder(path.join(dir, PICTURES)), drawn)).sort(),
    ...(r.plan.restyle ? { restyle: { ...r.plan.restyle, before: filesUnder(path.join(dir, BEFORE)), unseen: r.unseen ?? [] } } : {}),
  };
}

/**
 * Puts the documents of a finished phase in the project's working copy, and product.json, which names each by its sha256 as
 * git holds it. `version`: product.json's own, which the approval is bound to. What the run's branch changed besides (someone
 * committed to it) is put back first, so the branch holds this plan and nothing else.
 */
export async function placeProduct(from: string, r: ProductResult & { ok: true; state: "ready" }, wd: string, runDir: string, base: string): Promise<{ proposal: ProductProposal; version: string }> {
  const shown = path.join(wd, runDir, SHOWN), proposal = proposalOf(r, from), put: string[] = [], own = `${runDir}${ARTIFACTS.product}`;
  await onlyThePlan(wd, base, runDir);
  rmSync(shown, { recursive: true, force: true });
  const place = (file: string, to: string) => { mkdirSync(path.dirname(path.join(wd, to)), { recursive: true }); cpSync(file, path.join(wd, to)); put.push(to); };
  for (const [f, to] of Object.entries(PLACES)) if (existsSync(path.join(from, f))) place(path.join(from, f), to);
  if (r.references.length) { mkdirSync(path.join(wd, PRODUCT_DOCS), { recursive: true }); writeFileSync(path.join(wd, REFERENCES_FILE), referencesText(r.references)); put.push(REFERENCES_FILE); }
  for (const f of filesUnder(path.join(from, PAGES))) place(path.join(from, PAGES, f), `${runDir}${SHOWN}/${PAGES}/${f}`);
  const pictures = mainPictures(filesUnder(path.join(from, PICTURES)), proposal.screens.filter((s) => s.drawn));
  for (const f of proposal.pictures) place(path.join(from, PICTURES, pictures[f]!), `${runDir}${SHOWN}/${PICTURES}/${f}`);
  for (const f of proposal.restyle?.before ?? []) place(path.join(from, BEFORE, f), `${runDir}${SHOWN}/${BEFORE}/${f}`);
  /** Staged by name, also one the project's .gitignore would keep out: it is asked for, and an approval must find it. */
  const staged = async (files: string[]) => {
    for (let i = 0; i < files.length; i += 50) await git(wd, "add", "-f", "--", ...files.slice(i, i + 50).map((f) => `:(literal)${f}`));
    return Promise.all(files.map(async (f) => [f, (await blobHash(wd, `:${f}`))!] as const));
  };
  const documents = Object.fromEntries(await staged(put.sort()));
  writeFileSync(path.join(wd, own), `${JSON.stringify({ ...proposal, documents }, null, 2)}\n`);
  return { proposal, version: (await staged([own]))[0]![1] };
}

/** Puts back every file outside the run's folder that its branch changed; what is no document of a plan in a commit of its own. */
async function onlyThePlan(wd: string, base: string, runDir: string): Promise<void> {
  const changed = (await names(wd, "diff", "--name-only", "--no-renames", base, "HEAD")).filter((f) => !f.startsWith(runDir)), foreign = changed.filter((f) => !productMay(f, runDir));
  const back = async (f: string) => {
    if ((await gitRun(["cat-file", "-e", `${base}:${f}`], wd)).exit === 0) await git(wd, "checkout", base, "--", `:(literal)${f}`);
    else await git(wd, "rm", "-q", "-f", "--ignore-unmatch", "--", `:(literal)${f}`);
  };
  for (const f of foreign) await back(f);
  if (foreign.length) await git(wd, ...ORCHESTRATOR, "commit", "-q", "-m", `Only the product plan: ${foreign.length} other files as they were`);
  for (const f of changed) if (!foreign.includes(f)) await back(f);
}

/**
 * What stands between the run's branch and the plan a person approved, by file name; none: the branch holds exactly that plan.
 * `version`: the product.json they read. Read from git, which is what goes into main: a document that is another one now, one
 * that is gone, and any file the plan does not name.
 */
export async function productMoved(wd: string, base: string, runDir: string, version: string | null): Promise<string[]> {
  const named = `${runDir}${ARTIFACTS.product}`;
  if (!version || (await blobHash(wd, `HEAD:${named}`)) !== version) return [named];
  const { documents } = JSON.parse((await git(wd, "show", `HEAD:${named}`)).stdout!) as { documents: Record<string, string> };
  const now = await Promise.all(Object.entries(documents).map(async ([f, was]) => ((await blobHash(wd, `HEAD:${f}`)) === was ? [] : [f])));
  const other = (await names(wd, "diff", "--name-only", "--no-renames", base, "HEAD")).filter((f) => !(f in documents) && (!f.startsWith(runDir) || f.startsWith(`${runDir}${SHOWN}/`)));
  return [...now.flat(), ...other];
}

/** The project's documents as they lie there now, put in an earlier result: a person may have changed them since. */
export function takeCurrent(wd: string, before: string): void {
  for (const [f, at] of Object.entries(PLACES)) if (f !== REQUESTS && existsSync(path.join(wd, at))) cpSync(path.join(wd, at), path.join(before, f));
}

/** The project's files as git holds them on the run's branch, without AI-DLC's own: never an ignored file of a person's. */
export async function exportCode(wd: string, to: string): Promise<void> {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  await git(wd, "checkout-index", "-a", "-f", `--prefix=${to.replaceAll("\\", "/")}/`);
  rmSync(path.join(to, ".aidlc"), { recursive: true, force: true });
}

/** The idea as the phase takes it: the request's title and text. */
/** What the person chose to build it with, before their idea: the plan of the product is made for that. */
const builtWith = (k?: BuildWith): string => (k ? `Built with, chosen by the person who sent this: ${BUILD_NAMES[k]}.\n\n` : "");
export const productIdea = (r: { title: string; text: string; buildWith?: BuildWith }, max: number): string => builtWith(r.buildWith) + (r.text.includes(r.title) ? r.text : `${r.title}\n\n${r.text}`).slice(0, max - builtWith(r.buildWith).length);
