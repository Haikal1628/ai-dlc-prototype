import { ATTACHMENT_LIMITS, cleanName, kindOfName, PICTURE_KINDS } from "./attachments";

/**
 * The plan in short form for the plan approval card (PRD 12.13 item 1, pesanan C1): what is built in one sentence, the
 * acceptance criteria, what is not included and the fields of work. The System Analyst writes it beside goal-baseline.md;
 * the engine reads it when the plan reaches its approval and binds it to the same plan version. Anything that does not
 * pass `planSummaryOf` is no short form: the run goes on and the card says the plan is not available in short form.
 */
export const PLAN_FIELDS = ["frontend", "backend", "database", "devops"] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];
/**
 * An attached picture the plan makes a file of the project (B8): the attachment's name, and the file's full path there.
 * Agents write text only, so the engine copies it once the plan that names it is approved.
 */
export interface PlanPhoto { from: string; to: string }
/**
 * An old locked acceptance test this plan makes untrue (PRD 19.3 M-1): `criterion` is the number of the criterion that replaces
 * it (1 is the first), `test` its name in `file`, or none for the whole file. The engine takes it out of the checks once a
 * person approved the plan that lists it; no agent may. The engine adds to a whole file the names of its tests (`tests`, and how
 * many `more`), for the person who approves; a plan that says them itself is none.
 */
export interface RetiredTest { criterion: number; file: string; test?: string; reason: string; tests?: string[]; more?: number }
/** `photos` only when the plan puts attached pictures in the project, `retiredTests` only when it retires old tests. */
export interface PlanSummary { build: string; criteria: string[]; notIncluded: string[]; fields: PlanField[]; photos?: PlanPhoto[]; retiredTests?: RetiredTest[] }
/** A short form bound to the plan version (`baselineVersion`) it was read with. */
export interface BoundPlanSummary extends PlanSummary { version: string }

export const PLAN_SUMMARY_MAX = { text: 300, criteria: 20, notIncluded: 20, retiredTests: 40 } as const;
const KEYS = ["build", "criteria", "notIncluded", "fields"];
/** No control, line or paragraph separator, or text-direction character: each value is one plain line. */
const ODD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const line = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= PLAN_SUMMARY_MAX.text && !ODD.test(x);
const lines = (x: unknown, min: number, max: number): x is string[] => Array.isArray(x) && x.length >= min && x.length <= max && x.every(line);

/** A project path as `plannedFiles` (run.ts) reads one: plain folder and file names, none starting with a dot. */
const PLAIN_PATH = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/;
const PHOTO_PATH_MAX = 200;
/** The plan's photos when each names an attached picture and a plain path that ends as that kind of picture, each path once. */
function photosOf(x: unknown): PlanPhoto[] | null {
  if (!Array.isArray(x) || x.length > ATTACHMENT_LIMITS.perRequest) return null;
  const out: PlanPhoto[] = [];
  for (const p of x as unknown[]) {
    if (!p || typeof p !== "object" || Object.keys(p).sort().join() !== "from,to") return null;
    const { from, to } = p as Record<string, unknown>;
    if (typeof from !== "string" || typeof to !== "string" || cleanName(from) !== from || to.length > PHOTO_PATH_MAX || !PLAIN_PATH.test(to)) return null;
    const kind = kindOfName(from);
    if (!kind || !PICTURE_KINDS.includes(kind) || kindOfName(to) !== kind) return null;
    if (out.some((o) => o.to.toLowerCase() === to.toLowerCase())) return null;
    out.push({ from, to });
  }
  return out;
}

/** The old tests the plan retires when each names one of its criteria, a plain path and why, and none twice. */
function retiredOf(x: unknown, criteria: number): RetiredTest[] | null {
  if (!Array.isArray(x) || x.length > PLAN_SUMMARY_MAX.retiredTests) return null;
  const out: RetiredTest[] = [];
  for (const r of x as unknown[]) {
    if (!r || typeof r !== "object" || !["criterion,file,reason", "criterion,file,reason,test"].includes(Object.keys(r).sort().join())) return null;
    const { criterion, file, test, reason } = r as Record<string, unknown>;
    if (!Number.isInteger(criterion) || (criterion as number) < 1 || (criterion as number) > criteria) return null;
    if (typeof file !== "string" || file.length > PHOTO_PATH_MAX || !PLAIN_PATH.test(file) || !line(reason) || (test !== undefined && !line(test))) return null;
    if (out.some((o) => o.file === file && (o.test === undefined || test === undefined || o.test === test))) return null;
    out.push({ criterion: criterion as number, file, ...(test === undefined ? {} : { test }), reason: reason.trim() });
  }
  return out;
}

/** The short form when `x` is one (its four keys, and `photos` and `retiredTests` when the plan has some, each within its limits), else null. */
export function planSummaryOf(x: unknown): PlanSummary | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const { photos: listed, retiredTests: old, ...rest } = o;
  if (Object.keys(rest).length !== KEYS.length || !KEYS.every((k) => k in rest)) return null;
  const photos = listed === undefined ? [] : photosOf(listed);
  if (!photos) return null;
  if (!line(o.build) || !lines(o.criteria, 1, PLAN_SUMMARY_MAX.criteria) || !lines(o.notIncluded, 0, PLAN_SUMMARY_MAX.notIncluded)) return null;
  const retiredTests = old === undefined ? [] : retiredOf(old, o.criteria.length);
  if (!retiredTests) return null;
  const f = o.fields;
  if (!Array.isArray(f) || f.length > PLAN_FIELDS.length || new Set(f).size !== f.length || !f.every((v) => (PLAN_FIELDS as readonly unknown[]).includes(v))) return null;
  return { build: o.build.trim(), criteria: o.criteria.map((c) => c.trim()), notIncluded: o.notIncluded.map((c) => c.trim()), fields: [...(f as PlanField[])], ...(photos.length ? { photos } : {}), ...(retiredTests.length ? { retiredTests } : {}) };
}
/** The short form the card may show: only when it was read with the plan version the approval is bound to. */
export function shortPlan(p: BoundPlanSummary | null | undefined, baselineVersion: string | null): PlanSummary | null {
  return p && baselineVersion && p.version === baselineVersion ? { build: p.build, criteria: p.criteria, notIncluded: p.notIncluded, fields: p.fields, ...(p.photos?.length ? { photos: p.photos } : {}), ...(p.retiredTests?.length ? { retiredTests: p.retiredTests } : {}) } : null;
}

/** Tests, docs and run files: no field. */
const NO_FIELD = [/^\.aidlc\//, /(^|\/)(tests?|__tests__|e2e|cypress|playwright)\//i, /\.(test|spec|cy)\.[a-z]+$/i, /(^|\/)test-utils?\.[a-z]+$/i, /\.(md|mdx|txt)$/i];
const DATA = [/(^|\/)(migrations?|drizzle|prisma|db|database|seeds?)\//i, /\.(sql|prisma)$/i, /(^|\/)db\.(ts|js|mjs|py)$/i, /(^|\/)(api|server|backend|modules)\/(.*\/)?schema\.(ts|js)$/i];
const SETUP = [
  /^\.(github|gitlab|circleci|buildkite)\//i, /(^|\/)(deploy|infra|k8s|helm|docker|terraform)\//i, /^ops\//i, /\.(tf|sh)$/i,
  /(^|\/)(Dockerfile(\.[\w-]+)?|[\w.-]+\.dockerfile|(docker-)?compose[\w.-]*\.ya?ml|Procfile|Makefile|Jenkinsfile|\.gitlab-ci\.yml|(vite|webpack|rollup|next|nuxt|astro|svelte|tsup|esbuild|turbo)\.config\.(ts|js|mjs|cjs))$/i,
];
const SERVER = [/(^|\/)(pages|app)\/api\//i, /(^|\/)(server|api|backend|routes|controllers|services|modules|handlers|middleware)\//i, /(^|\/)server\.(ts|js|mjs)$/i];
/** Screen file types win before the folder rules (review C3: SvelteKit and Remix pages sit under routes/). */
const SCREEN_TYPE = /\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html?)$/i;
const SCREEN = [/(^|\/)(components|pages|public|styles|views|hooks|stores?|client|assets|static|frontend|ui)\//i, /^script\.(js|mjs)$/i];
const CODE = /\.(ts|js|mjs|cjs|py|go|rb|java|kt|rs|php|cs)$/i;
const any = (rs: readonly RegExp[], p: string) => rs.some((r) => r.test(p));

/**
 * The fields of work a set of changed files belongs to (pesanan C3, PRD 1.01 and 12.12): what the Software Engineer's
 * build event records. By path, first match wins: data (migrations, schemas of the server, SQL), setup and deploy (CI,
 * containers, deploy folders, build config), server logic (API routes, server folders), screens (components, pages,
 * styles, markup, browser code), other source code as server logic. Tests, docs and run files name no field. A guess
 * from names only: a label, never a rule.
 */
export function fieldsOf(files: readonly string[]): PlanField[] {
  const found = new Set<PlanField>();
  for (const f of files) {
    const p = f.replace(/\\/g, "/").replace(/^\.\//, "");
    if (any(NO_FIELD, p)) continue;
    if (any(DATA, p)) found.add("database");
    else if (any(SETUP, p)) found.add("devops");
    else if (SCREEN_TYPE.test(p) && !/(^|\/)(pages|app)\/api\//i.test(p)) found.add("frontend");
    else if (any(SERVER, p)) found.add("backend");
    else if (any(SCREEN, p)) found.add("frontend");
    else if (CODE.test(p)) found.add("backend");
  }
  return PLAN_FIELDS.filter((x) => found.has(x));
}
