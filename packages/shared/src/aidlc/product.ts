/**
 * The product phase (owner, 30 Dec 2026): before any request of a new app, its idea becomes a product PRD, a first version
 * and a list of requests. What can be checked without an AI is checked here: the PRD's form, where each claim comes from,
 * that the requests cover the first version, and which of them may be built at the same time.
 * The PRD's form is Mega-SDD's seed PRD (apps/engine/rules/product-prd.md).
 */
/** `title` and `text`: a request of the list, as long as one a person sends (`SubmitAidlcRunBody`), so it can be sent as it stands. */
export const PRODUCT_MAX = { idea: 20_000, screens: 12, requests: 30, questions: 8, identity: 20, decide: 12, references: 10, title: 120, text: 2000 } as const;
/** How many screens are designed before the first request: the most important ones, the others follow DESIGN.md. */
export const DESIGNED_SCREENS = 2;
/** With fewer pictures than this the design rests on the rules alone, and whoever approves it is told. */
export const REFERENCES_MIN = 3;
/** `page`: of an app that exists, where the screen opens ("/stock", "stock.html", "#/stock"), to take its picture; empty when it has no address of its own. */
export interface ProductScreen { id: string; name: string; page?: string }
/** Of the first version's requests; what is not built at all stands in section F of the PRD. */
export const PRIORITIES = ["Must", "Should", "Could"] as const;
export type Priority = (typeof PRIORITIES)[number];
/** One request to send later. `covers`: the first version's items it builds; `screens`: the ids of the screens it changes; `dependsOn`: the requests that must be in the app first. `removes`: what the app does now and this request takes away, by its id in section E; only what a person said may go. */
export interface ProductRequest { id: string; title: string; text: string; priority: Priority; covers: string[]; screens: string[]; dependsOn: string[]; removes?: string[] }
/** `about`: the part of the product's identity the code does not show, which this question asks for. */
export interface ProductQuestion { about?: IdentityPart; text: string; options: string[]; suggested?: number; suggestedWhy?: string; blocking: boolean }
/** `kind`: the sort of product, its users and its region in one general sentence: all the search for references is told. `screens`: the most important ones first. */
export interface ProductPlan { kind: string; screens: ProductScreen[]; requests: ProductRequest[]; questions: ProductQuestion[]; restyle?: Restyle }
/** What stays as it is when an app gets a new look (PRD 19.8, D-3), unless the person asked for another one. */
export const IDENTITY_PARTS = ["name", "logo", "colour", "font"] as const;
export type IdentityPart = (typeof IDENTITY_PARTS)[number];
/** `value`: as the code or the person has it; `source`: "file src/app.css:3", "file public/logo.svg", "brief" or "Q&A §1". Checked, so nothing of it is made up. */
export interface IdentityItem { part: IdentityPart; value: string; source: string }
/** A function a new look would add or take away: no part of it, a person decides (D-5). */
export interface ToDecide { what: "add" | "remove"; text: string; why: string }
/** A new look for an app that exists, which only the person's own words ask for (`asked`, quoted); without it the look stays (D-1). */
export interface Restyle { asked: string; identity: IdentityItem[]; decide: ToDecide[] }
export interface ProductAnswer { question: string; answer: string }

/** The pieces of the product phase, by what each does; the web says which one is at work. `read` and `references`: "Finding references". */
export const PRODUCT_PIECES = ["prd", "prdCode", "references", "read", "design", "style", "look", "fix", "guide"] as const;
export type ProductPiece = (typeof PRODUCT_PIECES)[number];
/** Where a product plan starts: the first sentence of a new app, or the code of one that exists. */
export const PRODUCT_FROM = ["idea", "code"] as const;
export type ProductFrom = (typeof PRODUCT_FROM)[number];
/** A request of the approved list: what it says, what it needs first, and the wave it may be built in. */
export interface PlacedRequest extends ProductRequest { wave: number }
/** What a person reads when they approve a product plan, beside the documents themselves (which stay in git). */
export interface ProductProposal {
  kind: string;
  /** Every screen, the most important first; `drawn`: one of those whose pictures are approved with the plan. */
  screens: (ProductScreen & { drawn: boolean })[];
  requests: PlacedRequest[];
  /** What stays open; none of it kept the plan from being made. */
  questions: string[];
  /** By name and address only: pictures of other people's pages are never passed on. */
  references: { title: string; url: string; field: "same" | "other" }[];
  fewReferences?: string;
  /** `open`: what still did not pass, never hidden; `unseen`: why nobody judged it (then `passed` says nothing). */
  look: { passed: boolean; rounds: number; scores: { aspect: LookAspect; score: number }[]; open: { screen: string; what: string }[]; unseen?: string; cutShort?: string };
  /** The pictures of the drawn screens, as files in the run's folder. */
  pictures: string[];
  /**
   * A new look for an app that exists (PRD 19.8); absent: the look stays as it is. `before`: the pictures of those screens as they
   * are now, by the same names as `pictures`; `unseen`: the drawn screens without one, each with why.
   */
  restyle?: Restyle & { before: string[]; unseen: { screen: string; why: string }[] };
}
/** A run that writes the product's plan instead of code (PRD 19.2, rancangan-agent-produk.md). */
export interface ProductRun {
  from: ProductFrom;
  /** The piece at work, and the round of the look; absent between two. */
  doing?: { piece: ProductPiece; round: number };
  /** What people said since it began: answers, and what they asked to change. */
  answers: ProductAnswer[];
  /** Blocking questions that wait behind the one asked now. */
  asks?: ProductQuestion[];
  result?: ProductProposal;
}

export const PRD_SECTIONS = { A: "Product", B: "Target users", C: "Problem and motivation", D: "Goals", E: "In the first version", F: "Not in the first version", G: "Constraints", H: "User journeys", I: "Open questions" } as const;
/** What a PRD written from a project's code has besides: what the code does not say for certain, kept apart from what it does. */
export const GUESSES = "J. Guesses";
type Section = keyof typeof PRD_SECTIONS;
const SECTIONS = Object.keys(PRD_SECTIONS) as Section[];
/** The sections whose every line is a claim and says where it comes from. */
const CITED: readonly Section[] = ["A", "B", "C", "D", "E", "F", "G"];
const SOURCE = "(?:brief|(?:Q&A )?§\\d+)", FILE = "file [^\\s;,]+:\\d+(?:-\\d+)?";
const marker = (source: string) => new RegExp(`\\((unspecified|${source}(?:[;,] ?${source})*)\\)[.*_\`]*$`);
const MARKER = marker(SOURCE), CODE_MARKER = marker(`(?:${SOURCE}|${FILE})`);
/** The project a PRD is written from: how many lines a file of it has, null when it has no such file. */
export type CodeLines = (file: string) => number | null;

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
  const screens = all(o?.screens, (s) => { const id = text(s.id), name = text(s.name), page = text(s.page); return id && name ? { id, name, ...(page ? { page } : {}) } : null; });
  const requests = all(o?.requests, (r) => {
    const id = text(r.id), title = text(r.title), body = text(r.text), covers = texts(r.covers), screens = texts(r.screens), dependsOn = texts(r.dependsOn), removes = texts(r.removes);
    const priority = PRIORITIES.find((p) => p === r.priority);
    return id && title && body && priority && covers && screens && dependsOn ? { id, title, text: body, priority, covers, screens, dependsOn, ...(removes?.length ? { removes } : {}) } : null;
  });
  const questions = all(o?.questions, (q) => {
    const said = text(q.text), options = texts(q.options);
    if (!said || !options || options.length < 2 || options.length > 4 || typeof q.blocking !== "boolean") return null;
    const why = text(q.suggestedWhy), n = q.suggested, about = IDENTITY_PARTS.find((p) => p === q.about);
    return { ...(about ? { about } : {}), text: said, options, blocking: q.blocking, ...(typeof n === "number" && Number.isInteger(n) && n >= 0 && n < options.length ? { suggested: n, ...(why ? { suggestedWhy: why } : {}) } : {}) };
  });
  const restyle = o?.restyle === undefined || o.restyle === null ? undefined : restyleOf(obj(o.restyle));
  return kind && screens && requests && questions && restyle !== null ? { kind, screens, requests, questions, ...(restyle ? { restyle } : {}) } : null;
}
/** The new look it says the person asked for; undefined: `asked` is empty, so none was; null: another shape. */
function restyleOf(o: Record<string, unknown> | null): Restyle | undefined | null {
  if (!o || typeof o.asked !== "string") return null;
  if (!o.asked.trim()) return undefined;
  const identity = all(o.identity, (i) => { const part = IDENTITY_PARTS.find((p) => p === i.part), value = text(i.value), source = text(i.source); return part && value && source ? { part, value, source } : null; });
  const decide = all(o.decide, (d) => { const what: ToDecide["what"] | null = d.what === "add" || d.what === "remove" ? d.what : null, said = text(d.text), why = text(d.why); return what && said && why ? { what, text: said, why } : null; });
  return identity && decide ? { asked: o.asked.trim(), identity, decide } : null;
}

/** The lines of each section. A heading, a quote or a code block among claims counts as a line too: it could hold a claim without a source. */
function sectionsOf(prd: string): Map<Section | "J", string[]> {
  const out = new Map<Section | "J", string[]>();
  let at: Section | "J" | null = null, fence = false;
  for (const raw of prd.split(/\r?\n/)) {
    const line = raw.trim(), head = /^## ([A-J])\. /.exec(line);
    if (/^(```|~~~)/.test(line)) { if (at && !fence && (at === "J" || CITED.includes(at))) out.get(at)!.push(line); fence = !fence; continue; }
    if (fence) continue;
    if (/^## /.test(line)) { at = head ? (head[1] as Section | "J") : null; if (at && !out.has(at)) out.set(at, []); continue; }
    if (at && line && !/^(---|<!--)/.test(line)) out.get(at)!.push(line);
  }
  return out;
}
/** The first version's items, by their ids ("E-1"). */
export const featuresOf = (prd: string): string[] => (sectionsOf(prd).get("E") ?? []).flatMap((l) => /^[-*] \**(E-\d+)\b/.exec(l)?.[1] ?? []);

/** What a person said may go: the items of section E that a line of section F names with the person as its source. */
const mayGo = (prd: string): string[] => (sectionsOf(prd).get("F") ?? []).flatMap((l) => (/(?:brief|§\d+)/.test(CODE_MARKER.exec(l)?.[1] ?? "") ? l.match(/\bE-\d+\b/g) ?? [] : []));

/** Requests that wait for each other in a circle, by id; none: []. */
function circle(requests: readonly Pick<ProductRequest, "id" | "dependsOn">[]): string[] {
  let left = [...requests];
  for (;;) {
    const ids = new Set(left.map((r) => r.id)), next = left.filter((r) => r.dependsOn.some((n) => ids.has(n)));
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
 * `code`: the PRD of an app that exists. A claim may point at a line of its files, which has to be there; what is only guessed
 * stands in a section of its own; section E is what the app does now, so no request has to build it.
 */
export function planProblems(prd: string, plan: ProductPlan, answers: number, code?: CodeLines): string[] {
  const out: string[] = [], found = sectionsOf(prd), M = PRODUCT_MAX, asks = waitsForAnswers(plan);
  const open = /\(unspecified\)/.test(prd) || plan.questions.length > 0;
  for (const s of SECTIONS) {
    if (!found.has(s)) out.push(`Section "## ${s}. ${PRD_SECTIONS[s]}" is missing.`);
    else if (!found.get(s)!.length && !(s === "I" && !open) && !(asks && (s === "E" || s === "H"))) out.push(`Section ${s} is empty.`);
  }
  for (const s of CITED) for (const line of found.get(s) ?? []) {
    const m = (code ? CODE_MARKER : MARKER).exec(line);
    if (/^(#|>|```|~~~|\|)/.test(line)) { out.push(`Section ${s} holds one claim per line, no heading, quote, table or code block: "${short(line)}"`); continue; }
    if (!m) { out.push(`Section ${s}: this line does not end with where it comes from: "${short(line)}"`); continue; }
    for (const q of m[1]!.matchAll(/§(\d+)/g)) if (Number(q[1]) < 1 || Number(q[1]) > answers) out.push(`Section ${s}: there is no Q&A §${q[1]}: "${short(line)}"`);
    for (const f of m[1]!.matchAll(/file ([^\s;,]+):(\d+)(?:-(\d+))?/g)) {
      const has = code?.(f[1]!) ?? null, from = Number(f[2]), to = Number(f[3] ?? f[2]);
      if (has === null) out.push(`Section ${s}: the project has no file ${short(f[1]!)}: "${short(line)}"`);
      else if (from < 1 || to < from || to > has) out.push(`Section ${s}: ${short(f[1]!)} has ${has} lines, not ${f[3] ? `${from}-${to}` : from}: "${short(line)}"`);
    }
    if (s === "E" && !asks && m[1] === "unspecified") out.push(`Section E: what nobody asked for is a question, not a part of the first version: "${short(line)}"`);
  }
  if (code) {
    if (!found.has("J")) out.push(`Section "## ${GUESSES}" is missing: leave it empty when nothing is guessed.`);
    for (const line of found.get("J") ?? []) if (!/\(guess\)[.*_`]*$/.test(line)) out.push(`Section J: this line does not end with (guess): "${short(line)}"`);
  } else if (found.has("J")) out.push("Section J is only for an app that exists: make it a question.");
  if (!asks && found.has("H") && !/^[ \t]*```mermaid\s*$/m.test(prd)) out.push("Section H has no Mermaid diagram.");
  const features = featuresOf(prd), ids = plan.requests.map((r) => r.id);
  if (!asks && found.get("E")?.length && features.length !== found.get("E")!.length) out.push('Section E: every line starts with its id, "- **E-1 Name**: ...".');
  if (!asks && !code && !plan.requests.length) out.push("The list of requests is empty.");
  for (const [what, n, max] of [["screens", plan.screens.length, M.screens], ["requests", plan.requests.length, M.requests], ["questions", plan.questions.length, M.questions]] as const) if (n > max) out.push(`At most ${max} ${what}; there are ${n}.`);
  for (const id of twice([...features, ...ids, ...plan.screens.map((s) => s.id)])) out.push(`The id ${id} is used twice.`);
  for (const s of plan.screens) if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s.id)) out.push(`The screen id "${short(s.id)}" may hold only small letters, digits and "-".`);
  for (const id of ids) if (!/^R-\d+$/.test(id)) out.push(`The request id "${short(id)}" is not of the form R-1.`);
  for (const r of plan.requests) {
    if (r.title.length > M.title) out.push(`${short(r.id)}: its title has ${r.title.length} characters, at most ${M.title}.`);
    if (r.text.length > M.text || r.text.length < 20) out.push(`${short(r.id)}: its text has ${r.text.length} characters, not 20 to ${M.text}.`);
  }
  if (asks) return out;
  const covered = new Set(plan.requests.flatMap((r) => r.covers));
  if (!code) for (const f of features) if (!covered.has(f)) out.push(`No request builds ${f}.`);
  for (const r of plan.requests) {
    if (!code && !r.covers.length) out.push(`${r.id} builds nothing of the first version.`);
    for (const c of r.covers) if (!features.includes(c)) out.push(`${r.id} says it builds ${c}, which section E does not have.`);
    for (const n of r.dependsOn) if (!ids.includes(n)) out.push(`${r.id} depends on ${n}, which is not on the list.`);
    for (const x of r.screens) if (!plan.screens.some((y) => y.id === x)) out.push(`${r.id} names the screen "${short(x)}", which is not among the screens.`);
    for (const e of r.removes ?? []) {
      if (!features.includes(e)) out.push(`${r.id} removes ${e}, which section E does not have.`);
      else if (!mayGo(prd).includes(e)) out.push(`${r.id} removes ${e}, and no line of section F names ${e} with the person's own words as its source: a function goes only when the person said so. Leave it, and name it under "decide".`);
    }
    for (const n of r.dependsOn) if (r.priority === "Must" && plan.requests.some((o) => o.id === n && o.priority !== "Must")) out.push(`${r.id} is a Must and depends on ${n}, which is not.`);
  }
  const loop = circle(plan.requests);
  if (loop.length) out.push(`These requests wait for each other: ${loop.join(", ")}.`);
  return out;
}

/** One colour the way some code writes it: #0a5bd3, 0xFF0A5BD3, rgb(...), "222.2 47.4% 11.2%", navy, indigo-600. */
const COLOUR = /^(?:#[0-9a-f]{3,8}|0x[0-9a-f]{6,8}|(?!var|theme)[a-z][\w.-]*\([\w#%.,/ +-]{1,70}\)|(?:\w+\.)?(?:light|dark|medium|pale|deep|hot|dim|royal|steel|midnight|forest|sea|spring|lawn|sky|slate|cadet|cornflower|dodger|powder|alice|rosy|saddle|sandy|fire|indian|orange|yellow|green|blue|violet|ghost|floral|white|navajo|goldenrod|golden|rebecca)*(?:red|blue|green|gr[ae]y|navy|teal|aqua|cyan|magenta|fuchsia|lime|olive|maroon|silver|gold|goldenrod|indigo|violet|purple|pink|brown|black|white|yellow|orange|coral|salmon|khaki|beige|ivory|crimson|tomato|turquoise|orchid|plum|lavender|tan|sienna|chocolate|amber|emerald|rose|sky|slate|zinc|stone|neutral|brick|wood)(?:[.-]\d{2,3})?|[\d.]+(?:deg|%)?(?:[\s,/]+[\d.]+(?:deg|%)?){2,3})$/i;
/** The file a logo lies in, by its source ("file public/logo.svg"); null for any other part or source. */
export const logoFile = (i: IdentityItem): string | null => (i.part === "logo" ? /^file (.+?)(?::\d+(?:-\d+)?)?$/.exec(i.source)?.[1] ?? null : null);
/** A logo that the app draws in code, in a file of its own or in a page: no picture to copy, so the Designer takes the drawing over from there. */
export const isDrawnLogo = (f: string): boolean => /\.(?:[jt]sx|vue|svelte|astro|html?)$/i.test(f);
/** The name each logo file gets beside the pages: two of one name (light and dark) stay two. */
export function logoNames(files: readonly string[]): Map<string, string> {
  const out = new Map<string, string>(), taken = new Set<string>();
  for (const f of files) {
    if (out.has(f)) continue;
    const parts = f.split("/"), base = parts.at(-1)!;
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = parts.length >= i ? `${parts.at(-i)}-${name}` : `${i}-${base}`;
    taken.add(name.toLowerCase());
    out.set(f, name);
  }
  return out;
}
/** What the search on the internet is told: the sort of product, without the app's own name, which stays here (PRD 19.8). */
export function kindUnnamed(plan: Pick<ProductPlan, "kind" | "restyle">): string {
  let kind = plan.kind;
  for (const i of plan.restyle?.identity ?? []) {
    const words = i.part === "name" ? i.value.split(/[^\p{L}\p{N}]+/u).filter(Boolean) : [];
    if (words.join("").length > 1) kind = kind.replace(new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "giu"), " ");
  }
  return kind.replace(/\s+/g, " ").trim();
}

/** Case, line ends and quotation marks are how something is written down, not what it says. */
const flat = (s: string) => s.toLowerCase().replace(/[\s"'`\u201c\u201d\u2018\u2019]+/g, " ").trim();
/** The lines of a file of the project, or null when it has no such file. */
export type CodeText = (file: string) => string[] | null;
/**
 * What is wrong with a new look (PRD 19.8), in words the System Analyst can work from; none: []. `said`: the person's idea, then
 * their answers in order. The wish must be in the person's own words; every part of the identity must stand where it says it does,
 * and one the code does not show is asked, never made up; every screen that gets a new look has a request that brings it in.
 */
export function restyleProblems(plan: ProductPlan, said: readonly string[], code: CodeText): string[] {
  const x = plan.restyle, out: string[] = [], quoted = (of: string, words: string) => flat(of).includes(flat(words));
  if (!x) return out;
  if (!flat(x.asked) || !said.some((s) => quoted(s, x.asked))) out.push(`"restyle.asked" is not in the person's own words: "${short(x.asked)}". Quote where they ask for a new look; when they do not, leave "asked" empty and keep the look as it is.`);
  for (const i of x.identity) {
    const line = `Identity, ${i.part} "${short(i.value)}"`, answer = /^(?:Q&A )?§(\d+)$/.exec(i.source), file = /^file (.+?)(?::(\d+)(?:-(\d+))?)?$/.exec(i.source);
    if (i.source === "brief" || answer) {
      const words = said[answer ? Number(answer[1]) : 0];
      if (words === undefined) out.push(`${line}: there is no ${i.source}.`);
      else if (!quoted(words, i.value)) out.push(`${line}: ${i.source} does not say that. Use the person's own words.`);
    } else if (file) {
      const has = code(file[1]!), from = Number(file[2] ?? 0), to = Number(file[3] ?? from);
      if (!has) out.push(`${line}: the project has no file ${short(file[1]!)}.`);
      else if (!file[2]) { if (i.part !== "logo" && i.part !== "font") out.push(`${line}: name the line of ${short(file[1]!)} it stands in.`); }
      else if (from < 1 || to < from || to > has.length) out.push(`${line}: ${short(file[1]!)} has ${has.length} lines, not ${from === to ? from : `${from}-${to}`}.`);
      // A logo drawn in the code is no word one could look for.
      else if (i.part !== "logo" && !quoted(has.slice(from - 1, to).join(" "), i.value)) out.push(`${line}: that is not in ${short(i.source.slice(5))}. Give it as it is written there.`);
      else if (i.part === "colour" && !COLOUR.test(i.value)) out.push(`${line}: a colour is one value, such as #0a5bd3. For a name the code gives a colour, give the value behind it and its line.`);
    } else out.push(`${line}: "${short(i.source)}" is no source. Use "file <path>:<line>", "brief" or "Q&A §1".`);
  }
  for (const p of IDENTITY_PARTS) if (!x.identity.some((i) => i.part === p) && !plan.questions.some((q) => q.about === p && q.blocking)) out.push(`The ${p} is neither in "identity" nor asked: when the code does not show it, ask with a blocking question and "about": "${p}".`);
  for (const [what, n, max] of [["identity items", x.identity.length, PRODUCT_MAX.identity], ["things to decide", x.decide.length, PRODUCT_MAX.decide]] as const) if (n > max) out.push(`At most ${max} ${what}; there are ${n}.`);
  if (waitsForAnswers(plan)) return out;
  if (!plan.screens.length) out.push("A new look needs the screens that get it.");
  for (const s of plan.screens.slice(0, DESIGNED_SCREENS)) if (!plan.requests.some((r) => r.screens.includes(s.id))) out.push(`No request brings the new look to the screen "${s.id}".`);
  return out;
}

/** What the Solution Architect says of each request: which parts of the app it changes, and what it needs first. */
export interface RequestPlace { id: string; touches: string[]; dependsOn: string[] }
/**
 * Its answer for exactly these requests, or what is wrong with it in words it can work from. The parts come from its own list,
 * so two requests that change one part name it alike. A need the plan had and it left out stays, unless the Architect turned
 * the two around: the technical order is its own to judge, dropping one unseen is not.
 */
export function parsePlaces(x: unknown, requests: readonly ProductRequest[]): { places: RequestPlace[] } | { problems: string[] } {
  const low = (ts: string[]) => [...new Set(ts.map((t) => t.toLowerCase()))];
  const said = texts(obj(x)?.parts), list = all(obj(x)?.requests, (r) => {
    const id = text(r.id), touches = texts(r.touches), dependsOn = texts(r.dependsOn);
    return id && touches && dependsOn ? { id, touches: low(touches), dependsOn: [...new Set(dependsOn)] } : null;
  });
  if (!said || !list) return { problems: ["Your answer was not in the shape asked for."] };
  const parts = low(said), ids = requests.map((r) => r.id), problems: string[] = [];
  for (const id of ids) if (list.filter((p) => p.id === id).length !== 1) problems.push(`${id} must be in your answer once.`);
  for (const p of list) {
    if (!ids.includes(p.id)) problems.push(`${short(p.id)} is not on the list of requests.`);
    if (!p.touches.length) problems.push(`${short(p.id)} names no part it touches.`);
    for (const t of p.touches) if (!parts.includes(t)) problems.push(`${short(p.id)} touches "${short(t)}", which is not in "parts".`);
    for (const n of p.dependsOn) if (!ids.includes(n)) problems.push(`${short(p.id)} depends on ${short(n)}, which is not on the list of requests.`);
  }
  const loop = problems.length ? [] : circle(list);
  if (loop.length) problems.push(`These requests wait for each other: ${loop.join(", ")}.`);
  if (problems.length) return { problems };
  const places = requests.map((r) => list.find((p) => p.id === r.id)!);
  for (const [i, r] of requests.entries()) for (const n of r.dependsOn) {
    const p = places[i]!;
    if (p.dependsOn.includes(n)) continue;
    p.dependsOn.push(n);
    if (circle(places).length) p.dependsOn.pop();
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
      if (!p.dependsOn.every((n) => done.has(n))) continue;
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

/** What QA scores on every design, 1 to 5 (rancangan-agent-produk.md, "Penilaian mutu"). */
export const LOOK_ASPECTS = ["focus", "type", "layout", "colour", "material", "density", "identity", "finish"] as const;
export type LookAspect = (typeof LOOK_ASPECTS)[number];
/** A design passes when no score is below this one and the browser found nothing broken. */
export const LOOK_PASS = 4;
export interface LookScore { aspect: LookAspect; score: number; evidence: string }
/** One thing to improve, by the picture that shows it; `aspect` "broken": the browser found it, whatever QA saw. */
export interface LookFinding { screen: string; aspect: LookAspect | "broken"; picture: string; what: string; fix: string }
export interface LookJudgement { scores: LookScore[]; findings: LookFinding[]; notSeen: string[] }
/** QA's whole judgement: every aspect once, and something to do for each that does not pass. Anything less is no judgement. */
export function parseLook(x: unknown): LookJudgement | null {
  const o = obj(x), notSeen = texts(o?.notSeen), aspectOf = (a: unknown) => LOOK_ASPECTS.find((k) => k === a);
  const scores = all(o?.scores, (s) => {
    const aspect = aspectOf(s.aspect), evidence = text(s.evidence), n = s.score;
    return aspect && evidence && typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5 ? { aspect, score: n, evidence } : null;
  });
  const findings = all(o?.findings, (f) => {
    const aspect = aspectOf(f.aspect), [screen, picture, what, fix] = [text(f.screen), text(f.picture), text(f.what), text(f.fix)];
    return aspect && screen && picture && what && fix ? { screen, aspect, picture, what, fix } : null;
  });
  if (!scores || !findings || !notSeen || scores.length !== LOOK_ASPECTS.length || new Set(scores.map((s) => s.aspect)).size !== scores.length) return null;
  if (scores.some((s) => s.score < LOOK_PASS && !findings.some((f) => f.aspect === s.aspect))) return null;
  return { scores, findings, notSeen };
}
/** What still has to be improved: what the browser found broken, and what QA found in the aspects that do not pass. */
export const toImprove = (j: LookJudgement, broken: readonly LookFinding[]): LookFinding[] =>
  [...broken, ...j.findings.filter((f) => j.scores.some((s) => s.aspect === f.aspect && s.score < LOOK_PASS))];
/** Of two versions the better one: fewer faults in the browser, then fewer aspects that do not pass, then the higher sum. */
export function betterLook(a: { scores: readonly LookScore[]; broken: number }, b: { scores: readonly LookScore[]; broken: number }): boolean {
  const low = (s: readonly LookScore[]) => s.filter((x) => x.score < LOOK_PASS).length, sum = (s: readonly LookScore[]) => s.reduce((n, x) => n + x.score, 0);
  return a.broken - b.broken || low(a.scores) - low(b.scores) ? a.broken < b.broken || (a.broken === b.broken && low(a.scores) < low(b.scores)) : sum(a.scores) > sum(b.scores);
}
