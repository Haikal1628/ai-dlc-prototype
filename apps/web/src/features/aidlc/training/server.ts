import type { Stage } from "@starterkit/shared/aidlc/run";
import { AIDLC_ROLE_NAMES, type AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";
import type { CheckActivity, CheckFinding, CheckStep } from "@starterkit/shared/aidlc/security-check";
import { CHECK_STEPS, FINDING_KINDS } from "@starterkit/shared/aidlc/security-check";
import type { Lang } from "../i18n/core";
import { EXAMPLES } from "./example";
import type { Training } from "./list";

/**
 * The server of a training: it answers the real screens' calls from memory, with one example project, in the shapes of the
 * contracts. Its requests play the states the real state machine went through (`recorded.ts`), each step over after a few
 * seconds; no agent works, nothing costs anything and nothing leaves the page. Gone when the training closes.
 */
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** The person in training: never the viewer's own id, so nothing the screens keep per person is theirs. */
export const TRAINEE = uuid(99);
const SPACE = uuid(51), PROJECT = uuid(1), CHECK = uuid(101);
export const SHA = "b".repeat(40), PLAN_SHA = "a".repeat(64);
const COMMIT = "4c1f09a".padEnd(40, "0"), FILES = 214;
export const runPath = (n: number) => `/aidlc/requests/${uuid(200 + n)}`;
export const checkPath = `/aidlc/security/${CHECK}`;
export const projectPath = `/aidlc/projects/${PROJECT}`;
/** How long the security check seems to take. */
const CHECK_MS = 9000;
/** How long the AI seems to look for the app's parts. */
export const SUGGEST_MS = 2200;
/** The trainings about the project itself: its people, its parts and its settings. */
const ABOUT: readonly Training[] = ["members", "parts", "settings"];
/** The username of the person in training, as the tables show it. */
export const TRAINEE_NAME = "training";
interface Mate { userId: string; name: string; username: string; role: AidlcSpaceRole; canRequest: boolean; canApproveOwn: boolean }
interface PartRow { id: string; name: string; sentence: string; paths: string[] }
/** One state of a request. `ms`: how long until the next one; null: a person decides, or it is the last. */
export interface Frame { stage: Stage; applying: boolean; ms: number | null; status: string; run: Shown; listed: Record<string, unknown>; events: { seq: number; at: number; event: Record<string, unknown> }[] }
/** What the answers read of a request's state; the screens read the rest of it as they do a real one. */
type Shown = Record<string, unknown> & { id: number; title: string; triage?: { path: string; risk: string } };
interface Played { title: string; text: string; frames: Frame[] }
export interface Recorded { /** The new project's plan; only in its training. */ plan: Played | null; change: Played }
/** A frame's times are `T0` plus the number of the frame they belong to: the page puts in when that one really began. */
export const T0 = 1_000_000_000_000;
const iso = (at: number) => new Date(at).toISOString();
const page = <T>(items: T[], size = 15) => ({ items: items.slice(0, size), total: items.length, page: 1, pageSize: size });

interface Item { id: number; plan: boolean; frames: Frame[]; at: number; /** When each frame so far began. */ began: number[]; words: (s: string) => string; /** The request of the plan it was sent as. */ of?: string }
/** Where a training can go on from: everything before it is as if done. */
export type Mark = "start" | "sent" | "planned" | "building" | "built" | "approved" | "checking" | "checked" | "joined" | "split";
/** The stage a request stands at when a training goes on from there; sent: its first. */
const STAND: Partial<Record<Mark, Stage>> = { planned: "g1", building: "building", built: "verified", approved: "merged" };
export interface TrainingServer {
  answer(path: string, init: RequestInit): unknown;
  /** Where the example stands, told anew each time it is read: a screen reads again once it changed. */
  now(): string;
  /** The newest request's stage; null while none was sent. */
  stage(): Stage | null;
  checked(): boolean;
  /** The project's rules were saved. */
  saved(): boolean;
  jump(mark: Mark): void;
}

export function trainingServer(kind: Training, lang: Lang, rec: Recorded, clock: () => number = Date.now): TrainingServer {
  const x = EXAMPLES[lang];
  let made = kind !== "project", name = x.shop, items: Item[] = [], checkAt: number | null = null, fixes: { runId: string; number: number; findings: string[] }[] = [];

  // ---- the project's people, parts and settings
  const others = x.others.map((o, n): Mate => ({ ...o, userId: uuid(301 + n), role: "aidlc_member", canRequest: true, canApproveOwn: true }));
  const parted = x.parts.map((p, n): PartRow => ({ id: `part-${n + 1}`, name: p.name, sentence: p.sentence, paths: [p.folder] }));
  const alone = (): Mate[] => [{ userId: TRAINEE, name: x.you, username: TRAINEE_NAME, role: "aidlc_owner", canRequest: true, canApproveOwn: true }];
  const rulesAt = () => ({ slaHours: kind === "settings" ? 24 : 8, agentRoles: [] as string[], figma: "off", highRiskPaths: null as unknown, lightMaxFiles: null as unknown, lightMaxLines: null as unknown });
  let team = alone(), parts: PartRow[] = [], rules = rulesAt(), saved = false;
  const found = (q: URLSearchParams, p: { name: string; username: string }) => `${p.name} ${p.username}`.toLowerCase().includes((q.get("q") ?? "").trim().toLowerCase());
  const mate = (path: string) => { const id = path.split("/").at(-1); return team.find((m) => m.userId === id); };
  const permsOf = (m: Mate) => ({ userId: m.userId, name: m.name, canRequest: m.canRequest, canApproveOwn: m.canApproveOwn });
  const members = (q: URLSearchParams) => page(team.filter((m) => found(q, m)).map((m) => ({ userId: m.userId, name: m.name, username: m.username, roles: [m.role], roleNames: [AIDLC_ROLE_NAMES[m.role]], active: true, lastSignInAt: null })), 100);
  const candidates = (q: URLSearchParams) => page([...alone(), ...others].filter((m) => found(q, m)).map((m) => ({ userId: m.userId, name: m.name, username: m.username, active: true, member: team.some((k) => k.userId === m.userId) })), 100);
  const partsNow = () => ({ parts: parts.map((p) => ({ ...p, runsThisWeek: 0, usual: [] })), sharedPaths: [], suggestsLeft: 5, write: { state: parts.length ? "written" : "idle", error: null, reason: null, at: null, commit: null } });
  /** What a person wrote before the colon is the new part's name. */
  const place = (sentence: string) => {
    const name = sentence.split(":")[0]!.trim().slice(0, 60);
    return { part: { id: `part-${parts.length + 1}`, name, sentence, paths: [`src/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "new"}/`] }, takenFrom: null };
  };

  const frame = (i: Item) => i.frames[i.at]!, since = (i: Item) => i.began[i.at]!;
  const on = (i: Item) => { if (i.at < i.frames.length - 1) { i.at++; i.began.push(clock()); } };
  const step = () => { for (const i of items) { const { ms } = frame(i); if (ms !== null && clock() - since(i) >= ms) on(i); } };
  /** A part of a frame with the person's own words and the times it really went at. */
  const told = <T>(i: Item, part: T): T => JSON.parse(JSON.stringify(part), (_, v: unknown) =>
    typeof v === "number" && v >= T0 && v < T0 + i.frames.length ? i.began[v - T0] ?? since(i) : typeof v === "string" ? i.words(v) : v) as T;
  function send(p: Played, title: string, text: string, of?: string): Item {
    const own = new RegExp([p.text, p.title].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
    const i: Item = { id: items.length + 1, plan: p === rec.plan, frames: p.frames, at: 0, began: [clock()], words: (s) => s.replace(own, (m) => (m === p.text ? text : title)), ...(of ? { of } : {}) };
    items.push(i);
    return i;
  }

  // ---- the project
  const merged = (i: Item) => frame(i).stage === "merged";
  const waits = (i: Item) => (frame(i).stage === "g1" || frame(i).stage === "verified") && !frame(i).applying;
  const going = (i: Item) => !waits(i) && !merged(i);
  const homeProject = () => ({
    id: PROJECT, spaceId: SPACE, name, roles: ["Owner"], canRequest: true, decidesOwn: true, running: items.filter(going).length, waiting: items.filter(waits).length, killed: false, setup: "ready", live: true, kill: null,
    idle: !items.some(going), archived: false, lastFinished: null, members: { names: team.map((m) => m.name), total: team.length }, notLive: null, hourly: Array.from({ length: 24 }, () => ({ merged: 0, running: 0, paused: 0, rejected: 0, queued: 0 })), lastActivityAt: null, parts: [],
  });
  const home = () => ({
    canCreateProject: kind === "project", projectsRoot: null, githubPush: false, orgKill: { on: false, at: null, byName: null, reason: null, canChange: false }, needsAction: { items: [], total: 0, typicalWaitMs: null },
    runs: { range: "today", from: clock() - 8 * 3_600_000, started: items.length, previous: 0, ended: 0, merged: 0, typicalMs: null, spentUsd: 0, queued: 0, dots: [] }, projectsLeftOut: 0,
    tiles: { projects: { active: made ? 1 : 0, total: made ? 1 : 0 }, runningByStage: {}, waitingOnPeople: items.filter(waits).length, parked: 0, mergedThisWeek: 0, openRequests: items.filter((i) => !merged(i)).length, cost: { usd: 0, lowerBound: false } },
    projects: made ? [homeProject()] : [],
  });
  const project = () => ({
    id: PROJECT, name, repoPath: name.toLowerCase().replace(/\s+/g, "-"), slaHours: rules.slaHours, live: true, killed: null, notLive: null, settings: { highRiskPaths: rules.highRiskPaths, lightMaxFiles: rules.lightMaxFiles, lightMaxLines: rules.lightMaxLines },
    defaults: { policyVersion: "1", highRiskPaths: [], lightMaxFiles: 3, lightMaxLines: 80 }, agentRoles: rules.agentRoles, orgAgentsOff: [], setup: { state: "ready", error: null, reason: null, source: null, sentTo: null },
    figma: { choice: rules.figma, url: null, version: null, screens: 0, last: null, beforePlan: false }, archived: false, liveApp: null, createdAt: iso(clock()),
  });
  const planRun = () => items.find((i) => i.plan);
  const product = () => {
    const p = planRun(), approved = !!p && merged(p);
    const sentAs = (id: string) => { const n = items.findIndex((i) => i.of === id); return n < 0 ? null : { runId: uuid(201 + n), number: n + 1, done: false }; };
    return { from: "idea", why: p ? (approved ? "made" : "going") : null, agentsOff: [], plan: p ? { runId: uuid(200 + p.id), number: p.id, from: "idea", approved } : null,
      requests: approved ? x.product.requests.map((r) => ({ id: r.id, title: r.title, text: r.text, priority: r.priority, wave: r.wave, sent: sentAs(r.id), waitsFor: r.dependsOn })) : [] };
  };

  // ---- the requests
  const row = (i: Item) => {
    const f = frame(i), t = f.run.triage;
    return { id: uuid(200 + i.id), number: i.id, title: i.words(f.run.title), requester: TRAINEE, stage: f.stage, source: "live", seq: f.events.length, createdAt: iso(i.began[0]!), updatedAt: iso(since(i)), path: t?.path ?? null, risk: t?.risk ?? null, status: f.status,
      limits: { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } }, rules: { ci: 2, rework: 2, replan: 1 }, waitingOn: waits(i) ? "Owner" : null,
      requesterName: x.you, waitingFor: waits(i) ? { you: true, names: [x.you] } : null };
  };
  const listed = (i: Item) => ({
    ...row(i), spaceId: SPACE, projectId: PROJECT, projectName: name, decidedBy: null, cost: { usd: 0, lowerBound: false }, part: null, turn: null, run: told(i, frame(i).listed),
    ...(i.plan ? { plan: { approved: merged(i), requests: x.product.requests.length, sent: items.filter((k) => k.of).length, done: 0 } } : {}),
  });
  const detail = (i: Item) => ({
    ...row(i), recorded: null, run: told(i, frame(i).run), people: { [TRAINEE]: x.you },
    viewer: { roles: ["Owner"], blocked: { g1: null, g2: null, g3: null, rollback: null, answer: null, parked: null, release: null }, moveFull: false, stop: false, reopen: false, tryAgain: false, review: null },
  });
  const events = (i: Item) => page(told(i, frame(i).events).map((e) => ({ ...e, at: iso(e.at) })), 100);
  function activity(i: Item, q: URLSearchParams) {
    const actor = q.get("actor") ?? "", after = Number(q.get("after") ?? 0);
    const all = (x.typed[actor] ?? []).map((block, n) => ({ seq: n + 1, at: iso(since(i) + n * 1200), actor, block })).filter((b) => Date.parse(b.at) <= clock() && b.seq > after);
    return page(q.get("sort") === "-seq" ? all.reverse() : all, 100);
  }

  // ---- the security check
  const PLACES = [{ file: "src/search.ts", line: 17 }, { file: "src/mail/config.ts", line: 6 }, { file: "src/auth/session.ts", line: 12 }];
  const SORT = [{ level: "Critical", kind: "code", tool: "Semgrep", refs: ["CWE-89"], needs: null }, { level: "High", kind: "secret", tool: "Gitleaks", refs: ["CWE-798"], needs: "rotateSecret" }, { level: "Low", kind: "code", tool: null, refs: ["CWE-614"], needs: null }] as const;
  const findings = x.findings.map((f, n): CheckFinding => ({
    id: `F-${n + 1}`, keys: [], ...SORT[n]!, refs: [...SORT[n]!.refs], ...f, places: [{ ...PLACES[n]!, commit: null }], morePlaces: 0, source: SORT[n]!.tool ? "scanner" : "agent", library: null, exempted: false, reviewed: true,
  }));
  const CODE = [
    { from: 14, lines: ["export async function search(word: string) {", "  if (!word.trim()) return latest();", "", "  const rows = await db.query(\"SELECT * FROM cakes WHERE name LIKE '%\" + word + \"%'\");", "  return rows.map(toCake);", "}"] },
    { from: 3, lines: ["export const mailer = createTransport({", "  host: \"mail.example.invalid\",", "  user: \"shop\",", "  pass: \"********\",", "});"] },
  ];
  const flagged = (n: 0 | 1, step: "secrets" | "code", rule: string): CheckActivity => ({ kind: "flagged", step, tool: SORT[n].tool, rule, file: PLACES[n]!.file, line: PLACES[n]!.line, code: CODE[n]! });
  /** What the check tells while it goes, by the part of its time it comes at. */
  const LINES: [number, CheckStep, CheckActivity][] = [
    [0.04, "copy", { kind: "copied", files: FILES, branch: "main", commit: COMMIT.slice(0, 7) }],
    [0.15, "secrets", { kind: "scanned", step: "secrets", tool: "Gitleaks", version: "8.30.1", count: 1 }], [0.15, "secrets", flagged(1, "secrets", "generic-password")],
    [0.32, "code", { kind: "scanned", step: "code", tool: "Semgrep", version: "1.182.1", count: 2 }], [0.32, "code", flagged(0, "code", "sql-injection")],
    [0.45, "libraries", { kind: "scanned", step: "libraries", tool: "OSV", version: null, count: 0 }],
    [0.52, "review", { kind: "reading", file: PLACES[0]!.file, from: CODE[0]!.from, to: CODE[0]!.from + CODE[0]!.lines.length - 1, code: CODE[0]! }],
    [0.72, "review", { kind: "says", text: x.says }], [0.9, "review", { kind: "answering" }],
  ];
  const ENDS = [0.04, 0.15, 0.32, 0.45, 1];
  const share = () => (checkAt === null ? -1 : (clock() - checkAt) / CHECK_MS);
  const checked = () => share() >= 1;
  const checkRow = () => {
    const done = checked();
    return { id: CHECK, name, target: { kind: "project", projectId: PROJECT, spaceId: SPACE }, kinds: [...FINDING_KINDS], state: done ? "done" : "running", waits: null, failure: null, counts: done ? { Low: 1, Medium: 0, High: 1, Critical: 1 } : null, unchecked: done ? 0 : null,
      startedByName: x.you, createdAt: iso(checkAt!), startedAt: iso(checkAt!), finishedAt: done ? iso(checkAt! + CHECK_MS) : null };
  };
  const check = () => {
    const done = checked(), s = share(), now = ENDS.findIndex((e) => s < e);
    return { ...checkRow(), steps: CHECK_STEPS.map((step, n) => ({ step, state: done || n < now ? "done" : n === now ? "running" : "waiting" })), codeMoved: false,
      report: done ? { v: 1, language: lang, branch: "main", commit: COMMIT, files: FILES, findings, dismissed: [{ id: "F-4", keys: [], level: "Medium", kind: "code", title: x.aside.title, places: [{ file: "src/server.ts", line: 9, commit: null }], morePlaces: 0, tool: "Semgrep", refs: ["CWE-489"], exempted: false, reason: x.aside.reason }],
        leftOut: { Low: 0, Medium: 0, High: 0, Critical: 0 }, unchecked: [], exceptions: [], scans: [{ step: "secrets", state: "done", tool: "Gitleaks", version: "8.30.1", ms: 990 }, { step: "code", state: "done", tool: "Semgrep", version: "1.182.1", ms: 1530 }, { step: "libraries", state: "done", tool: "OSV", version: null, ms: 1170 }] } : null,
      fixes: fixes.map((f) => ({ ...f, spaceId: SPACE, projectId: PROJECT, done: false, closed: false })), can: { fix: done, fixBlock: null, fixBy: [], again: false, remove: false }, cost: { usd: 0, lowerBound: false } };
  };
  const checkLines = (after: number) => page(LINES.map(([at, step, what], n) => ({ seq: n + 1, at: iso(checkAt! + at * CHECK_MS), step, what, from: at })).filter((l) => share() >= l.from && l.seq > after).map(({ from: _, ...l }) => l), 100);

  function fix(ids: string[]): Item {
    const i = send(rec.change, ids.length === 2 ? x.fixTitle : x.fixTitle.replace("2", String(ids.length)), [x.fixText, ...findings.filter((f) => ids.includes(f.id)).map((f) => `- ${f.id}: ${f.title}`)].join("\n"));
    fixes = [{ runId: uuid(200 + i.id), number: i.id, findings: ids }];
    return i;
  }
  function post(path: string, b: Record<string, unknown>, method: string): unknown {
    if (/\/members\/[^/]+$/.test(path)) {
      const id = path.split("/").at(-1), was = mate(path);
      if (method === "DELETE") team = team.filter((m) => m !== was);
      else {
        const role = (b.roles as string[]).includes("aidlc_owner") ? "aidlc_owner" : "aidlc_member", who = others.find((o) => o.userId === id);
        if (was) team = team.map((m) => (m === was ? { ...m, role } : m));
        else if (who) team = [...team, { ...who, role }];
      }
      return {};
    }
    if (path.includes("/member-permissions/")) {
      const was = mate(path)!;
      team = team.map((m) => (m === was ? { ...m, ...b } : m));
      return permsOf(mate(path)!);
    }
    if (path.endsWith("/parts/suggest")) return new Promise((done) => setTimeout(() => done({ parts: parted, suggestsLeft: 5 }), SUGGEST_MS));
    if (path.endsWith("/parts/place")) return place(String(b.sentence));
    if (path.endsWith("/aidlc/parts")) { parts = (b.parts as (Omit<PartRow, "id"> & { id?: string })[]).map((p, n) => ({ ...p, id: p.id ?? `part-${n + 1}` })); return partsNow(); }
    if (path.endsWith("/aidlc/project")) { rules = { ...rules, ...b }; if (!("agentRoles" in b) && !("figma" in b)) saved = true; return project(); }
    if (path === "/api/aidlc/projects") {
      name = String(b.name); made = true;
      const p = send(rec.plan!, x.planTitle, String(b.idea));
      return { spaceId: SPACE, project: project(), plan: { runId: uuid(200 + p.id), number: p.id } };
    }
    if (path === "/api/aidlc/security-checks") { checkAt = clock(); return check(); }
    if (path.endsWith("/fix")) {
      const i = fix(b.findings as string[]);
      return { spaceId: SPACE, projectId: PROJECT, runId: uuid(200 + i.id), number: i.id };
    }
    if (path.endsWith("/aidlc/runs")) return { ...detail(send(rec.change, String(b.title), String(b.text), b.productRequest ? String(b.productRequest) : undefined)), aiStopped: null };
    if (path.endsWith("/parts/match")) return { id: "app", name: null, word: null, parts: 0, choices: [], ahead: null, aiStopped: false };
    if (path.endsWith("/decisions")) { const i = itemOf(path); if (i) { if (b.choice === "approve" && waits(i)) on(i); return detail(i); } }
    return {};
  }
  const itemOf = (path: string) => { const id = /\/runs\/([^/]+)/.exec(path)?.[1]; return items.find((i) => uuid(200 + i.id) === id); };
  function read(path: string, q: URLSearchParams): unknown {
    if (path === "/api/aidlc/home") return home();
    if (path === "/api/aidlc/worker") return { on: true, at: iso(clock()) };
    if (path === "/api/aidlc/security-checks") return page(checkAt === null ? [] : [checkRow()]);
    if (path.startsWith("/api/aidlc/security-checks/")) return path.endsWith("/activity") ? checkLines(Number(q.get("after") ?? 0)) : check();
    if (path === "/api/aidlc/requests") {
      const kindOf = q.get("kind"), rows = items.filter((i) => (kindOf === "plan" ? i.plan : kindOf === "change" ? !i.plan : true)).map(listed).reverse(), of = (s: string) => rows.filter((r) => r.status === s).length;
      return { ...page(rows), counts: { mine: rows.length, all: rows.length, running: of("working"), waiting: of("waiting"), parked: 0, done: of("done") } };
    }
    if (path.startsWith("/api/aidlc/runs/") || path.startsWith("/api/aidlc/projects/")) return { spaceId: SPACE };
    if (path.endsWith("/aidlc/project")) return project();
    if (path.endsWith("/aidlc/product")) return product();
    if (path.endsWith("/members")) return members(q);
    if (path.endsWith("/candidates")) return candidates(q);
    if (path.endsWith("/member-permissions")) return page(team.filter((m) => m.role === "aidlc_member" && found(q, m)).map(permsOf), 100);
    if (path.endsWith("/aidlc/parts")) return partsNow();
    if (path.endsWith("/deploy-keys")) return { settings: "ok", keys: [{ name: "MAIL_PASSWORD", needed: true, from: null, at: null, byName: null }], waiting: [], mayEdit: false };
    const i = itemOf(path);
    if (i) {
      if (path.endsWith("/activity")) return activity(i, q);
      if (path.endsWith("/events")) return events(i);
      if (path.endsWith("/design")) return { design: null, plan: "none" };
      if (path.endsWith("/product")) return { version: PLAN_SHA, prd: null, guide: null, design: null };
      if (/\/runs\/[^/]+$/.test(path)) return detail(i);
    }
    return page([]);
  }

  return {
    answer(path, init) {
      step();
      const u = new URL(path, "http://training.invalid");
      const method = (init.method ?? "GET").toUpperCase();
      return method === "GET" ? read(u.pathname, u.searchParams) : post(u.pathname, init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {}, method);
    },
    now() { step(); return JSON.stringify([made, checked(), ...items.map((i) => i.at)]); },
    stage() { step(); const i = items.at(-1); return i ? frame(i).stage : null; },
    checked,
    saved: () => saved,
    jump(mark) {
      const now = clock();
      made = kind !== "project"; name = x.shop; items = []; fixes = []; checkAt = null; team = alone(); parts = []; rules = rulesAt(); saved = false;
      if (mark === "start") return;
      if (ABOUT.includes(kind)) {
        if (mark === "joined") team = [...team, others[0]!];
        if (mark === "split") parts = parted;
        return;
      }
      if (kind === "security") {
        checkAt = mark === "checking" ? now : now - CHECK_MS;
        if (mark === "sent") fix(findings.slice(0, 2).map((f) => f.id));
        return;
      }
      made = true;
      const p = rec.plan ?? rec.change, i = send(p, p.title, p.text), to = STAND[mark];
      while (to && (frame(i).stage !== to || frame(i).applying) && i.at < i.frames.length - 1) on(i);
    },
  };
}
