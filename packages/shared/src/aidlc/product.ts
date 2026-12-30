/**
 * The product phase (owner, 30 Dec 2026): before any request of a new app, its idea becomes a product PRD, a first version
 * and a list of requests. What can be checked without an AI is checked here: the PRD's form, where each claim comes from,
 * that the requests cover the first version, and which of them may be built at the same time.
 * The PRD's form is Mega-SDD's seed PRD (apps/engine/rules/product-prd.md).
 */
export const PRODUCT_MAX = { idea: 20_000, screens: 8, requests: 30, questions: 8, references: 8 } as const;
export interface ProductScreen { id: string; name: string }
/** One request to send later. `covers`: the first version's items it builds; `needs`: the requests that must be in the app first. */
export interface ProductRequest { id: string; title: string; text: string; covers: string[]; needs: string[] }
export interface ProductQuestion { text: string; options: string[]; suggested?: number; suggestedWhy?: string; blocking: boolean }
/** `kind`: the sort of product in one general sentence: all the search for references is told. */
export interface ProductPlan { kind: string; screens: ProductScreen[]; requests: ProductRequest[]; questions: ProductQuestion[] }
export interface ProductAnswer { question: string; answer: string }

export const PRD_SECTIONS = { A: "Product", B: "Target users", C: "Problem and motivation", D: "Goals", E: "In the first version", F: "Not in the first version", G: "Constraints", H: "User journeys", I: "Open questions" } as const;
type Section = keyof typeof PRD_SECTIONS;
const SECTIONS = Object.keys(PRD_SECTIONS) as Section[];
/** The sections whose every line is a claim and says where it comes from. */
const CITED: readonly Section[] = ["A", "B", "C", "D", "E", "F", "G"];
const SOURCE = "(?:brief|(?:Q&A )?§\\d+)", MARKER = new RegExp(`\\((unspecified|${SOURCE}(?:[;,] ?${SOURCE})*)\\)[.*_\`]*$`);

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const text = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const texts = (x: unknown): string[] | null => (Array.isArray(x) && x.every((t) => text(t) !== null) ? x.map((t) => (t as string).trim()) : null);
const all = <T>(x: unknown, read: (o: Record<string, unknown>) => T | null): T[] | null => {
  if (!Array.isArray(x)) return null;
  const out = x.map((v) => { const o = obj(v); return o && read(o); });
  return out.every((v) => v !== null) ? (out as T[]) : null;
};

/** The System Analyst's answer, or null when it has another shape. */
export function parsePlan(x: unknown): ProductPlan | null {
  const o = obj(x), kind = text(o?.kind);
  const screens = all(o?.screens, (s) => { const id = text(s.id), name = text(s.name); return id && name ? { id, name } : null; });
  const requests = all(o?.requests, (r) => {
    const id = text(r.id), title = text(r.title), body = text(r.text), covers = texts(r.covers), needs = texts(r.needs);
    return id && title && body && covers && needs ? { id, title, text: body, covers, needs } : null;
  });
  const questions = all(o?.questions, (q) => {
    const said = text(q.text), options = texts(q.options);
    if (!said || !options || options.length < 2 || options.length > 4 || typeof q.blocking !== "boolean") return null;
    const why = text(q.suggestedWhy), n = q.suggested;
    return { text: said, options, blocking: q.blocking, ...(typeof n === "number" && Number.isInteger(n) && n >= 0 && n < options.length ? { suggested: n, ...(why ? { suggestedWhy: why } : {}) } : {}) };
  });
  return kind && screens && requests && questions ? { kind, screens, requests, questions } : null;
}

/** The lines of each section. A heading, a quote or a code block among claims counts as a line too: it could hold a claim without a source. */
function sectionsOf(prd: string): Map<Section, string[]> {
  const out = new Map<Section, string[]>();
  let at: Section | null = null, fence = false;
  for (const raw of prd.split(/\r?\n/)) {
    const line = raw.trim(), head = /^## ([A-I])\. /.exec(line);
    if (/^(```|~~~)/.test(line)) { if (at && !fence && CITED.includes(at)) out.get(at)!.push(line); fence = !fence; continue; }
    if (fence) continue;
    if (/^## /.test(line)) { at = head ? (head[1] as Section) : null; if (at && !out.has(at)) out.set(at, []); continue; }
    if (at && line && !/^(---|<!--)/.test(line)) out.get(at)!.push(line);
  }
  return out;
}
/** The first version's items, by their ids ("E-1"). */
export const featuresOf = (prd: string): string[] => (sectionsOf(prd).get("E") ?? []).flatMap((l) => /^[-*] \**(E-\d+)\b/.exec(l)?.[1] ?? []);

/** Requests that wait for each other in a circle, by id; none: []. */
function circle(requests: readonly Pick<ProductRequest, "id" | "needs">[]): string[] {
  let left = [...requests];
  for (;;) {
    const ids = new Set(left.map((r) => r.id)), next = left.filter((r) => r.needs.some((n) => ids.has(n)));
    if (next.length === left.length) return left.map((r) => r.id);
    left = next;
  }
}
const twice = (ids: readonly string[]) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
const short = (s: string) => (s.length > 90 ? `${s.slice(0, 87)}...` : s);

/** A question the first version can't be chosen without: the person answers before anything else is made. */
export const waitsForAnswers = (plan: ProductPlan): boolean => plan.questions.some((q) => q.blocking);
/**
 * What is wrong with a PRD and its list, in words the System Analyst can work from; none: []. `answers`: how many of the
 * person's answers there are to point at. A claim that points at nothing the person said is never let through. While a
 * blocking question waits, the first version, its journeys and its requests may still be open: that is why it asks.
 */
export function planProblems(prd: string, plan: ProductPlan, answers: number): string[] {
  const out: string[] = [], found = sectionsOf(prd), M = PRODUCT_MAX, asks = waitsForAnswers(plan);
  const open = /\(unspecified\)/.test(prd) || plan.questions.length > 0;
  for (const s of SECTIONS) {
    if (!found.has(s)) out.push(`Section "## ${s}. ${PRD_SECTIONS[s]}" is missing.`);
    else if (!found.get(s)!.length && !(s === "I" && !open) && !(asks && (s === "E" || s === "H"))) out.push(`Section ${s} is empty.`);
  }
  for (const s of CITED) for (const line of found.get(s) ?? []) {
    const m = MARKER.exec(line);
    if (/^(#|>|```|~~~|\|)/.test(line)) { out.push(`Section ${s} holds one claim per line, no heading, quote, table or code block: "${short(line)}"`); continue; }
    if (!m) { out.push(`Section ${s}: this line does not end with where it comes from: "${short(line)}"`); continue; }
    for (const q of m[1]!.matchAll(/§(\d+)/g)) if (Number(q[1]) < 1 || Number(q[1]) > answers) out.push(`Section ${s}: there is no Q&A §${q[1]}: "${short(line)}"`);
    if (s === "E" && !asks && m[1] === "unspecified") out.push(`Section E: what nobody asked for is a question, not a part of the first version: "${short(line)}"`);
  }
  if (!asks && found.has("H") && !/^[ \t]*```mermaid\s*$/m.test(prd)) out.push("Section H has no Mermaid diagram.");
  const features = featuresOf(prd), ids = plan.requests.map((r) => r.id);
  if (!asks && found.get("E")?.length && features.length !== found.get("E")!.length) out.push('Section E: every line starts with its id, "- **E-1 Name**: ...".');
  if (!asks && !plan.requests.length) out.push("The list of requests is empty.");
  for (const [what, n, max] of [["screens", plan.screens.length, M.screens], ["requests", plan.requests.length, M.requests], ["questions", plan.questions.length, M.questions]] as const) if (n > max) out.push(`At most ${max} ${what}; there are ${n}.`);
  for (const id of twice([...features, ...ids, ...plan.screens.map((s) => s.id)])) out.push(`The id ${id} is used twice.`);
  for (const s of plan.screens) if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s.id)) out.push(`The screen id "${short(s.id)}" may hold only small letters, digits and "-".`);
  for (const id of ids) if (!/^R-\d+$/.test(id)) out.push(`The request id "${short(id)}" is not of the form R-1.`);
  if (asks) return out;
  const covered = new Set(plan.requests.flatMap((r) => r.covers));
  for (const f of features) if (!covered.has(f)) out.push(`No request builds ${f}.`);
  for (const r of plan.requests) {
    if (!r.covers.length) out.push(`${r.id} builds nothing of the first version.`);
    for (const c of r.covers) if (!features.includes(c)) out.push(`${r.id} says it builds ${c}, which section E does not have.`);
    for (const n of r.needs) if (!ids.includes(n)) out.push(`${r.id} needs ${n}, which is not on the list.`);
  }
  const loop = circle(plan.requests);
  if (loop.length) out.push(`These requests wait for each other: ${loop.join(", ")}.`);
  return out;
}

/** What the Solution Architect says of each request: which parts of the app it changes, and what it needs first. */
export interface RequestPlace { id: string; touches: string[]; needs: string[] }
/**
 * Its answer for exactly these requests, or what is wrong with it in words it can work from. The parts come from its own list,
 * so two requests that change one part name it alike. A need the plan had and it left out stays, unless the Architect turned
 * the two around: the technical order is its own to judge, dropping one unseen is not.
 */
export function parsePlaces(x: unknown, requests: readonly ProductRequest[]): { places: RequestPlace[] } | { problems: string[] } {
  const low = (ts: string[]) => [...new Set(ts.map((t) => t.toLowerCase()))];
  const said = texts(obj(x)?.parts), list = all(obj(x)?.requests, (r) => {
    const id = text(r.id), touches = texts(r.touches), needs = texts(r.needs);
    return id && touches && needs ? { id, touches: low(touches), needs: [...new Set(needs)] } : null;
  });
  if (!said || !list) return { problems: ["Your answer was not in the shape asked for."] };
  const parts = low(said), ids = requests.map((r) => r.id), problems: string[] = [];
  for (const id of ids) if (list.filter((p) => p.id === id).length !== 1) problems.push(`${id} must be in your answer once.`);
  for (const p of list) {
    if (!ids.includes(p.id)) problems.push(`${short(p.id)} is not on the list of requests.`);
    if (!p.touches.length) problems.push(`${short(p.id)} names no part it touches.`);
    for (const t of p.touches) if (!parts.includes(t)) problems.push(`${short(p.id)} touches "${short(t)}", which is not in "parts".`);
    for (const n of p.needs) if (!ids.includes(n)) problems.push(`${short(p.id)} needs ${short(n)}, which is not on the list of requests.`);
  }
  const loop = problems.length ? [] : circle(list);
  if (loop.length) problems.push(`These requests wait for each other: ${loop.join(", ")}.`);
  if (problems.length) return { problems };
  const places = requests.map((r) => list.find((p) => p.id === r.id)!);
  for (const [i, r] of requests.entries()) for (const n of r.needs) {
    const p = places[i]!;
    if (p.needs.includes(n)) continue;
    p.needs.push(n);
    if (circle(places).length) p.needs.pop();
  }
  return { places };
}
/**
 * Which requests may be built at the same time, wave by wave: the AI only names what each touches, this decides. A request
 * waits for what it needs and never shares a wave with one that touches the same thing; one that names nothing goes alone.
 */
export function waves(places: readonly RequestPlace[]): string[][] {
  const out: string[][] = [], done = new Set<string>();
  let left = [...places];
  while (left.length) {
    const wave: RequestPlace[] = [];
    for (const p of left) {
      if (!p.needs.every((n) => done.has(n))) continue;
      const clash = wave.some((w) => !p.touches.length || !w.touches.length || w.touches.some((t) => p.touches.includes(t)));
      if (!clash) wave.push(p);
    }
    if (!wave.length) throw new Error("Requests that wait for each other have no order.");
    out.push(wave.map((p) => p.id));
    for (const p of wave) done.add(p.id);
    left = left.filter((p) => !done.has(p.id));
  }
  return out;
}

/** One thing QA found wrong with the look, by the picture that shows it. */
export interface LookFinding { screen: string; rule: string; picture: string; what: string; fix: string }
export function parseLook(x: unknown): { findings: LookFinding[]; notSeen: string[] } | null {
  const o = obj(x), notSeen = texts(o?.notSeen);
  const findings = all(o?.findings, (f) => {
    const [screen, rule, picture, what, fix] = [text(f.screen), text(f.rule), text(f.picture), text(f.what), text(f.fix)];
    return screen && rule && picture && what && fix ? { screen, rule, picture, what, fix } : null;
  });
  return findings && notSeen ? { findings, notSeen } : null;
}
