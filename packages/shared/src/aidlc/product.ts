/**
 * The product phase (owner, 30 Dec 2026): before any request of a new app, its idea becomes a product PRD, a first version
 * and a list of requests. What can be checked without an AI is checked here: the PRD's form, where each claim comes from,
 * that the requests cover the first version, and which of them may be built at the same time.
 * The PRD's form is Mega-SDD's seed PRD (apps/engine/rules/product-prd.md).
 */
/** `title` and `text`: a request of the list, as long as one a person sends (`SubmitAidlcRunBody`), so it can be sent as it stands. */
export const PRODUCT_MAX = { idea: 20_000, screens: 12, requests: 30, questions: 8, references: 10, title: 120, text: 2000 } as const;
/** How many screens are designed before the first request: the most important ones, the others follow DESIGN.md. */
export const DESIGNED_SCREENS = 2;
/** With fewer pictures than this the design rests on the rules alone, and whoever approves it is told. */
export const REFERENCES_MIN = 3;
/** `path`: for an app that exists and gets a new look, the address its screen opens at today. */
export interface ProductScreen { id: string; name: string; path?: string }
/** What a new look keeps (PRD 19.8 D-3), as the code or the person says it: each is found, or asked, never made up. */
export const IDENTITY_KINDS = ["name", "logo", "colour", "type"] as const;
export type IdentityKind = (typeof IDENTITY_KINDS)[number];
/** `value`: the name, the logo's file, one colour, or a typeface's name; "none" when the person says there is none. `source`: as in the PRD. */
export interface IdentityPart { kind: IdentityKind; value: string; source: string }
/** A screen as the app shows it today, by its pictures; `why`: there is none (PRD 19.8 D-4). */
export interface ScreenNow { screen: string; pictures: string[]; why?: string }
/** Of the first version's requests; what is not built at all stands in section F of the PRD. */
export const PRIORITIES = ["Must", "Should", "Could"] as const;
export type Priority = (typeof PRIORITIES)[number];
/** One request to send later. `covers`: the first version's items it builds; `screens`: the ids of the screens it changes; `dependsOn`: the requests that must be in the app first. */
export interface ProductRequest { id: string; title: string; text: string; priority: Priority; covers: string[]; screens: string[]; dependsOn: string[] }
export interface ProductQuestion { text: string; options: string[]; suggested?: number; suggestedWhy?: string; blocking: boolean }
/** `kind`: the sort of product, its users and its region in one general sentence: all the search for references is told. `screens`: the most important ones first. */
export interface ProductPlan { kind: string; screens: ProductScreen[]; requests: ProductRequest[]; questions: ProductQuestion[]; /** Only for a new look of an app that exists. */ identity?: IdentityPart[] }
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
  /** A new look of an app that exists (PRD 19.8): what stays as it is, and the drawn screens as they are today (files in the run's folder, `product/now/`). */
  identity?: IdentityPart[];
  now?: ScreenNow[];
  /** The pictures of the drawn screens, as files in the run's folder. */
  pictures: string[];
}
/** A run that writes the product's plan instead of code (PRD 19.2, rancangan-agent-produk.md). */
export interface ProductRun {
  from: ProductFrom;
  /** An app that exists gets a new look (PRD 19.8 D-1); absent: its look stays and is only written down. */
  redo?: true;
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
  const screens = all(o?.screens, (s) => { const id = text(s.id), name = text(s.name), path = text(s.path); return id && name ? { id, name, ...(path ? { path } : {}) } : null; });
  const identity = o?.identity === undefined ? undefined : all(o.identity, (p) => {
    const part = IDENTITY_KINDS.find((k) => k === p.kind), value = text(p.value), source = text(p.source);
    return part && value && source ? { kind: part, value, source } : null;
  });
  const requests = all(o?.requests, (r) => {
    const id = text(r.id), title = text(r.title), body = text(r.text), covers = texts(r.covers), screens = texts(r.screens), dependsOn = texts(r.dependsOn);
    const priority = PRIORITIES.find((p) => p === r.priority);
    return id && title && body && priority && covers && screens && dependsOn ? { id, title, text: body, priority, covers, screens, dependsOn } : null;
  });
  const questions = all(o?.questions, (q) => {
    const said = text(q.text), options = texts(q.options);
    if (!said || !options || options.length < 2 || options.length > 4 || typeof q.blocking !== "boolean") return null;
    const why = text(q.suggestedWhy), n = q.suggested;
    return { text: said, options, blocking: q.blocking, ...(typeof n === "number" && Number.isInteger(n) && n >= 0 && n < options.length ? { suggested: n, ...(why ? { suggestedWhy: why } : {}) } : {}) };
  });
  return kind && screens && requests && questions && identity !== null ? { kind, screens, requests, questions, ...(identity ? { identity } : {}) } : null;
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
    for (const n of r.dependsOn) if (r.priority === "Must" && plan.requests.some((o) => o.id === n && o.priority !== "Must")) out.push(`${r.id} is a Must and depends on ${n}, which is not.`);
  }
  const loop = circle(plan.requests);
  if (loop.length) out.push(`These requests wait for each other: ${loop.join(", ")}.`);
  return out;
}

/** One colour the way some code writes it: #0a5bd3, 0xFF0A5BD3, rgb(...), "222.2 47.4% 11.2%", navy, indigo-600. */
const COLOUR = /^(?:#[0-9a-f]{3,8}|0x[0-9a-f]{6,8}|(?!var|theme)[a-z][\w.-]*\([\w#%.,/ +-]{1,70}\)|(?:\w+\.)?(?:light|dark|medium|pale|deep|hot|dim|royal|steel|midnight|forest|sea|spring|lawn|sky|slate|cadet|cornflower|dodger|powder|alice|rosy|saddle|sandy|fire|indian|orange|yellow|green|blue|violet|ghost|floral|white|navajo|goldenrod|golden|rebecca)*(?:red|blue|green|gr[ae]y|navy|teal|aqua|cyan|magenta|fuchsia|lime|olive|maroon|silver|gold|goldenrod|indigo|violet|purple|pink|brown|black|white|yellow|orange|coral|salmon|khaki|beige|ivory|crimson|tomato|turquoise|orchid|plum|lavender|tan|sienna|chocolate|amber|emerald|rose|sky|slate|zinc|stone|neutral|brick|wood)(?:[.-]\d{2,3})?|[\d.]+(?:deg|%)?(?:[\s,/]+[\d.]+(?:deg|%)?){2,3})$/i;
/** A picture by its name: any other file of a project (a key, a source file) is no logo. */
export const isLogoFile = (f: string): boolean => /\.(?:svg|png|jpe?g|webp|avif|gif|ico)$/i.test(f) && !f.split(/[\\/]/).some((x) => x.startsWith(".") && x !== ".");
/** A logo that the app draws in code, in a file of its own or in a page: no picture to copy, so the Designer redraws it from there. */
export const isDrawnLogo = (f: string): boolean => /\.(?:[jt]sx|vue|svelte|astro|html?)$/i.test(f) && !f.split(/[\\/]/).some((x) => x.startsWith(".") && x !== ".");
/** The name each logo gets beside the pages, by its file: two of one name (light and dark) stay two. */
export function logoNames(identity: readonly IdentityPart[]): Map<string, string> {
  const out = new Map<string, string>(), taken = new Set<string>();
  for (const p of identity) {
    if (p.kind !== "logo" || !isLogoFile(p.value) || out.has(p.value)) continue;
    const parts = p.value.split("/"), base = parts.at(-1)!;
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = parts.length >= i ? `${parts.at(-i)}-${name}` : `${i}-${base}`;
    taken.add(name.toLowerCase());
    out.set(p.value, name);
  }
  return out;
}
/**
 * What is wrong with an answer for a new look of an app that exists (PRD 19.8), beside `planProblems`; none: []. Its name, logo,
 * brand colours and typefaces each have a place in the code or an answer, or a blocking question asks for them. `logo`: whether such a
 * picture is there, in the project or sent with the request, or a file of the project draws it.
 */
export function redoProblems(plan: ProductPlan, answers: number, code: CodeLines, logo: (file: string) => boolean = (f) => (isLogoFile(f) || isDrawnLogo(f)) && code(f) !== null): string[] {
  const out: string[] = [], parts = plan.identity ?? [], asks = waitsForAnswers(plan);
  for (const p of parts) {
    const m = CODE_MARKER.exec(`(${p.source.replace(/^\(|\)$/g, "")})`), said = `the ${p.kind} "${short(p.value)}"`;
    if (!m || m[1] === "unspecified") { out.push(`identity: ${said} does not say where it comes from: "file <path>:<line>", "brief" or "Q&A §1".`); continue; }
    for (const q of m[1]!.matchAll(/§(\d+)/g)) if (Number(q[1]) < 1 || Number(q[1]) > answers) out.push(`identity: ${said} points at Q&A §${q[1]}, which is not there.`);
    for (const f of m[1]!.matchAll(/file ([^\s;,]+):(\d+)/g)) { const has = p.kind === "logo" && logo(f[1]!) ? 1 : code(f[1]!); if (has === null || (p.kind !== "logo" && Number(f[2]) > has)) out.push(`identity: ${said} points at ${short(f[1]!)}:${f[2]}, which is not there.`); }
    if (p.value === "none") { if (!/§|brief/.test(m[1]!)) out.push(`identity: only the person can say that there is no ${p.kind}.`); continue; }
    if (p.kind === "colour" && !COLOUR.test(p.value)) out.push(`identity: a colour is one value, as the code writes it, such as #0a5bd3, not "${short(p.value)}". For a name the code gives a colour, give the value behind it.`);
    if (p.kind === "logo" && !logo(p.value)) out.push(`identity: the logo is a picture of the project, one sent with the request (attachments/...), or the file of the project that draws it, and "${short(p.value)}" is none.`);
  }
  if (asks) return out;
  for (const k of IDENTITY_KINDS) if (!parts.some((p) => p.kind === k)) out.push(`identity names no ${k}: give it with its place, or ask the person in a blocking question. Never make one up.`);
  if (plan.screens.length && !plan.requests.length) out.push("The list of requests is empty: nothing would bring the new look into the app.");
  return out;
}
/** What the search on the internet is told: the sort of product, without the app's own name, which stays here. */
export function kindUnnamed(plan: Pick<ProductPlan, "kind" | "identity">): string {
  let kind = plan.kind;
  for (const p of plan.identity ?? []) {
    const words = p.kind === "name" && p.value !== "none" ? p.value.split(/[^\p{L}\p{N}]+/u).filter(Boolean) : [];
    if (words.join("").length > 1) kind = kind.replace(new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "giu"), " ");
  }
  return kind.replace(/\s+/g, " ").trim();
}
/** What of the identity a DESIGN.md does not name, to be put right like anything else that is broken. */
export const identityLost = (design: string, identity: readonly IdentityPart[]): LookFinding[] => {
  const has = design.toLowerCase();
  return identity.filter((p) => p.value !== "none" && !has.includes(p.value.toLowerCase())).map((p) => ({ screen: "any", aspect: "broken" as const, picture: "", what: `DESIGN.md does not name the ${p.kind} that stays: ${p.value}.`, fix: "Name it there under \"Identity\" and use it on every page." }));
};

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
