import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AidlcActivityDto, AidlcAwayDto, AidlcEventDto, AidlcHomeDto, AidlcMemberPermissionsDto, AidlcNewProjectDto, AidlcPartsDto, AidlcProductDto, AidlcProjectDto, AidlcRequestPage, AidlcRunDetailDto, AidlcRunProductDto, AidlcWorkerDto, DeployKeysDto, PlacePartDto, SavePartsBody, SuggestPartsDto } from "@starterkit/shared/contracts/aidlc";
import { SecurityActivityDto, SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { SpaceCandidateDto, SpaceMemberDto } from "@starterkit/shared/contracts/spaces";
import { DEFAULT_SLA_HOURS } from "@starterkit/shared/aidlc/settings";
import { dropDraftsOf } from "./new-request-draft";
import { helpParts } from "./help-v2";
import { getT, messagesOf } from "./i18n";
import { technical } from "./i18n/technical.test-util";
import { EXAMPLES } from "./training/example";
import { readProgress, type Training, TRAININGS, writeProgress } from "./training/list";
import { recorded } from "./training/recorded";
import { checkPath, projectPath, runPath, SUGGEST_MS, trainingServer, TRAINEE } from "./training/server";
import { resumeAt, STEPS } from "./training/steps";
import { TOUR_WORDS, TRAINING_WORDS } from "./training/words";

// The guided trainings of Help (Alvien, 31 Dec 2026): real screens over an example that lives in the page.
const LANGS = ["en", "id"] as const;
const BANNED = /\b(sorry|oops|simply|just|easily|successfully|utilize|in order to|N\/A)\b|!|—|–/i;
const flat = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(flat) : []);
const pageOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), total: z.int(), page: z.int(), pageSize: z.int() });
const src = (f: string) => readFileSync(path.join(import.meta.dirname, f), "utf8");

/** A server whose time this test moves. */
function served(kind: Training, lang: "en" | "id" = "en") {
  let now = Date.UTC(2026, 11, 31, 5);
  const s = trainingServer(kind, lang, recorded(kind, lang), () => now);
  const get = <T extends z.ZodType>(shape: T, p: string): z.infer<T> => { const r = shape.safeParse(JSON.parse(JSON.stringify(s.answer(p, {})))); if (!r.success) throw new Error(`${p}: ${r.error.message}`); return r.data; };
  const post = (p: string, body: unknown) => s.answer(p, { method: "POST", body: JSON.stringify(body) }) as { id: string; project?: { id: string } };
  /** Time goes on until the example stands at `stage`. */
  const until = (stage: string) => { for (let i = 0; i < 400 && s.stage() !== stage; i++) now += 250; expect(s.stage()).toBe(stage); };
  return { s, get, post, until, wait: (ms: number) => { now += ms; } };
}
const run = (n: number) => { const id = runPath(n).split("/").at(-1)!; return `/api/spaces/00000000-0000-4000-8000-000000000051/aidlc/runs/${id}`; };

describe("the words", () => {
  it("name, title and text for every step of every training, in both languages", () => {
    for (const l of LANGS) for (const k of TRAININGS) {
      expect(TRAINING_WORDS[l][k].steps, `${l} ${k}`).toHaveLength(STEPS[k].length);
      for (const [title, text] of TRAINING_WORDS[l][k].steps) { expect(title.length).toBeGreaterThan(3); expect(text.length).toBeGreaterThan(20); }
    }
  });
  it("name every button by the catalog's own word, and hold no banned, technical or unknown one", () => {
    for (const l of LANGS) {
      const t = getT(l), all = flat([TRAINING_WORDS[l], TOUR_WORDS[l], EXAMPLES[l]]);
      for (const s of flat(TRAINING_WORDS[l])) {
        for (const [, key] of s.matchAll(/\{([\w.]+)\}/g)) expect(messagesOf(l), `${key} in "${s}"`).toHaveProperty([key!]);
        expect(helpParts(t, s).map((p) => p.text).join("")).not.toMatch(/[{}]/);
      }
      for (const s of all.filter((x) => !x.startsWith("Writing ") && !/^https?:/.test(x))) expect(s).not.toMatch(BANNED);
      expect(technical(Object.fromEntries(all.map((s, i) => [`w${i}`, s])), l)).toEqual([]);
      if (l === "id") for (const s of all) expect(s).not.toMatch(/\bpermintaan\b|masuk aplikasi|\bpemeriksaan\b/i);
    }
  });
});

describe("the example's server answers in the shapes of the contracts", () => {
  for (const l of LANGS) {
    it(`asking for a change (${l})`, () => {
      const { get, post, until, s } = served("request", l), x = EXAMPLES[l];
      expect(get(AidlcHomeDto, "/api/aidlc/home").projects.map((p) => p.name)).toEqual([x.shop]);
      expect(get(AidlcWorkerDto, "/api/aidlc/worker").on).toBe(true);
      const made = post("/api/spaces/00000000-0000-4000-8000-000000000051/aidlc/runs", { title: x.title, text: x.request });
      expect(`/aidlc/requests/${made.id}`).toBe(runPath(1));
      expect(get(AidlcRunDetailDto, run(1)).stage).toBe("planning");
      until("g1");
      const plan = get(AidlcRunDetailDto, run(1));
      expect(plan.waitingFor?.you).toBe(true);
      post(`${run(1)}/decisions`, { choice: "approve", reason: "" });
      until("verified");
      for (const e of (s.answer(`${run(1)}/events?pageSize=100`, {}) as { items: unknown[] }).items) AidlcEventDto.parse(e);
      post(`${run(1)}/decisions`, { choice: "approve", reason: "" });
      until("merged");
      expect(get(AidlcRequestPage, "/api/aidlc/requests?kind=change").counts.done).toBe(1);
    });
    it(`a new project (${l})`, () => {
      const { get, post, until, s } = served("project", l), x = EXAMPLES[l];
      expect(get(AidlcHomeDto, "/api/aidlc/home").projects).toEqual([]);
      AidlcNewProjectDto.parse(post("/api/aidlc/projects", { name: "Kedai", idea: x.idea }));
      expect(get(AidlcRequestPage, "/api/aidlc/requests?kind=plan").items[0]).toMatchObject({ projectName: "Kedai", status: "working" });
      until("g1");
      expect(get(AidlcRunDetailDto, run(1)).stage).toBe("g1");
      get(AidlcRunProductDto, `${run(1)}/product`);
      post(`${run(1)}/decisions`, { choice: "approve", reason: "" });
      until("merged");
      get(AidlcProjectDto, "/api/spaces/x/aidlc/project");
      const p = get(AidlcProductDto, "/api/spaces/x/aidlc/product");
      expect(p.requests).toHaveLength(3);
      post("/api/spaces/x/aidlc/runs", { title: p.requests[0]!.title, text: p.requests[0]!.text, productRequest: "R-1" });
      expect(get(AidlcProductDto, "/api/spaces/x/aidlc/product").requests[0]!.sent).toMatchObject({ number: 2 });
      expect(s.stage()).toBe("planning");
    });
    it(`a security check (${l})`, () => {
      const { get, post, wait, s } = served("security", l);
      post("/api/aidlc/security-checks", { target: "x" });
      expect(s.checked()).toBe(false);
      wait(20_000);
      expect(s.checked()).toBe(true);
      const id = checkPath.split("/").at(-1)!;
      get(SecurityCheckDto, `/api/aidlc/security-checks/${id}`);
      for (const a of (s.answer(`/api/aidlc/security-checks/${id}/activity`, {}) as { items: unknown[] }).items) SecurityActivityDto.parse(a);
      const made = post(`/api/aidlc/security-checks/${id}/fix`, { findings: ["F-1", "F-2"] }) as unknown as { runId: string };
      expect(`/aidlc/requests/${made.runId}`).toBe(runPath(1));
      expect(get(AidlcRunDetailDto, run(1)).title).toBe(EXAMPLES[l].fixTitle);
    });
    it(`adding a member (${l})`, () => {
      const { get, s } = served("members", l), at = "/api/spaces/x", who = EXAMPLES[l].others[1]!;
      expect(get(pageOf(SpaceMemberDto), `${at}/members?q=`).items).toHaveLength(1);
      const people = get(pageOf(SpaceCandidateDto), `${at}/candidates?pageSize=100`).items;
      expect(people.map((p) => p.member)).toEqual([true, false, false, false]);
      expect(get(pageOf(SpaceCandidateDto), `${at}/candidates?q=${who.username.toUpperCase()}`).items.map((p) => p.name)).toEqual([who.name]);
      const id = people.find((p) => p.name === who.name)!.userId;
      s.answer(`${at}/members/${id}`, { method: "PUT", body: JSON.stringify({ roles: ["aidlc_member"] }) });
      expect(get(pageOf(SpaceMemberDto), `${at}/members`).items[1]).toMatchObject({ userId: id, name: who.name, roles: ["aidlc_member"] });
      AidlcMemberPermissionsDto.parse(s.answer(`${at}/aidlc/member-permissions/${id}`, { method: "PATCH", body: JSON.stringify({ canApproveOwn: false }) }));
      expect(get(pageOf(AidlcMemberPermissionsDto), `${at}/aidlc/member-permissions?pageSize=100`).items).toEqual([{ userId: id, name: who.name, canRequest: true, canApproveOwn: false }]);
      get(pageOf(AidlcAwayDto), `${at}/aidlc/away?page=1`);
      get(AidlcHomeDto, "/api/aidlc/home");
      s.answer(`${at}/members/${id}`, { method: "DELETE" });
      expect(get(pageOf(SpaceMemberDto), `${at}/members`).items).toHaveLength(1);
    });
    it(`the app's parts (${l})`, async () => {
      const { get, s } = served("parts", l), at = "/api/spaces/x/aidlc/parts", x = EXAMPLES[l];
      expect(get(AidlcPartsDto, at).parts).toEqual([]);
      vi.useFakeTimers();
      const asked = s.answer(`${at}/suggest`, { method: "POST", body: JSON.stringify({ description: x.about, again: false }) }) as Promise<unknown>;
      vi.advanceTimersByTime(SUGGEST_MS);
      vi.useRealTimers();
      const { parts } = SuggestPartsDto.parse(await asked);
      s.answer(at, { method: "PUT", body: JSON.stringify(SavePartsBody.parse({ parts })) });
      expect(get(AidlcPartsDto, at).parts.map((p) => p.name)).toEqual(x.parts.map((p) => p.name));
      const { part } = PlacePartDto.parse(s.answer(`${at}/place`, { method: "POST", body: JSON.stringify({ sentence: x.newPart }) }));
      expect(x.newPart.startsWith(`${part.name}:`)).toBe(true);
      s.answer(at, { method: "PUT", body: JSON.stringify(SavePartsBody.parse({ parts: [...parts, part] })) });
      expect(get(AidlcPartsDto, at).parts).toHaveLength(x.parts.length + 1);
    });
    it(`the project's settings (${l})`, () => {
      const { get, s } = served("settings", l), at = "/api/spaces/x/aidlc/project", patch = (body: unknown) => AidlcProjectDto.parse(s.answer(at, { method: "PATCH", body: JSON.stringify(body) }));
      expect(get(AidlcProjectDto, at).slaHours).toBe(DEFAULT_SLA_HOURS);
      expect(get(DeployKeysDto, `${at}/deploy-keys`).mayEdit).toBe(false);
      expect(patch({ agentRoles: ["Security"] }).agentRoles).toEqual(["Security"]);
      expect(s.saved()).toBe(false);
      expect(patch({ slaHours: 8 })).toMatchObject({ slaHours: 8, agentRoles: ["Security"] });
      expect(s.saved()).toBe(true);
    });
  }
  it("the person's own words and the times it really went at, in every answer", () => {
    const { s, post, until, wait } = served("request");
    post("/api/spaces/x/aidlc/runs", { title: "Opening hours", text: "Show the opening hours on the home page." });
    wait(1000); until("g1");
    const d = JSON.stringify([s.answer(run(1), {}), s.answer(`${run(1)}/events`, {}), s.answer("/api/aidlc/requests", {})]);
    expect(d).toContain("Show the opening hours on the home page.");
    expect(d).not.toContain(EXAMPLES.en.request);
    expect(d).not.toMatch(/\b1000000000\d{3}\b|"2001-/);
  });
  it("what the AI seems to type is live activity of the agent at work", () => {
    const { s, post, wait } = served("request");
    post("/api/spaces/x/aidlc/runs", { title: "A page", text: "A page with the address of the shop" });
    wait(4000);
    const items = (s.answer(`${run(1)}/activity?actor=Planner`, {}) as { items: unknown[] }).items.map((i) => AidlcActivityDto.parse(i));
    expect(items.length).toBeGreaterThan(1);
  });
});

describe("going on where a person stopped", () => {
  it("starts at the nearest step the example can stand at, never past the one kept", () => {
    for (const k of TRAININGS) {
      expect(STEPS[k][0]!.from).toMatchObject({ mark: "start", path: "/aidlc" });
      STEPS[k].forEach((_, i) => { const b = resumeAt(STEPS[k], i); expect(b).toBeLessThanOrEqual(i); expect(STEPS[k][b]!.from).toBeDefined(); });
    }
  });
  it("the example stands where each such step needs it", () => {
    const stands = { sent: "planning", planned: "g1", building: "building", built: "verified", approved: "merged" } as const;
    for (const k of TRAININGS) for (const { from } of STEPS[k]) {
      if (!from) continue;
      const { s } = served(k);
      s.jump(from.mark);
      if (from.mark in stands) expect(s.stage(), `${k} ${from.mark}`).toBe(stands[from.mark as keyof typeof stands]);
      else expect(s.stage(), `${k} ${from.mark}`).toBeNull();
      expect(s.checked(), `${k} ${from.mark}`).toBe(from.mark === "checked" || (k === "security" && from.mark === "sent"));
    }
  });
  it("is kept per person and per training; anything unreadable starts over", () => {
    const m = new Map<string, string>(), store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    writeProgress(store, "a", "request", { at: 4, done: false });
    expect(readProgress(store, "a", "request")).toEqual({ at: 4, done: false });
    expect(readProgress(store, "b", "request")).toEqual({ at: 0, done: false });
    expect(readProgress(store, "a", "project")).toEqual({ at: 0, done: false });
    for (const k of m.keys()) m.set(k, "{oops");
    expect(readProgress(store, "a", "request")).toEqual({ at: 0, done: false });
    expect(readProgress(null, "a", "request")).toEqual({ at: 0, done: false });
  });
  it("leaves no draft of the example behind, and everyone else's alone", () => {
    const m = new Map([[`aidlc:request-draft:["${TRAINEE}","x",null]`, "1"], [`aidlc:request-draft:["someone","x",null]`, "2"], ["other", "3"]]);
    dropDraftsOf({ get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: () => {}, removeItem: (k: string) => void m.delete(k) } as unknown as Storage, TRAINEE);
    expect([...m.values()]).toEqual(["2", "3"]);
  });
});

describe("what a step points at is there to be pointed at", () => {
  const code = [...readdirSync(import.meta.dirname).filter((f) => f.endsWith(".tsx")).map(src), ...readdirSync(path.join(import.meta.dirname, "components")).filter((f) => f.endsWith(".tsx")).map((f) => src(`components/${f}`))].join("\n");
  it("every data-help anchor and every part it names is on a screen", () => {
    const steps = src("training/steps.ts");
    for (const [, name] of steps.matchAll(/data-help="([\w-]+)"/g)) expect(code, name).toMatch(new RegExp(`"${name}"`));
    for (const [, name] of steps.matchAll(/data-slot="([\w-]+)"/g)) if (!["dialog-content", "button", "textarea-kit"].includes(name!)) expect(code, name).toMatch(new RegExp(`data-slot="${name}"`));
    expect(code).toContain("data-suggested");
  });
  it("the state machine stays out of the browser's code: only the page's server part records", () => {
    for (const f of ["training/server.ts", "training/tour.tsx", "training/training-app.tsx", "training/steps.ts", "training-screen.tsx"])
      expect(src(f), f).not.toMatch(/import (?!type)[^;]*(aidlc\/(run|events|lists)"|\.\/recorded")/);
  });
  it("lives on its own page, outside the signed-in frame, and only Help leads to it", () => {
    expect(existsSync(path.join(import.meta.dirname, "../../app/(aidlc-training)/aidlc/training/[kind]/page.tsx"))).toBe(true);
    expect(code.match(/\/aidlc\/training\//g)).toHaveLength(1);
    expect(projectPath).toMatch(/^\/aidlc\/projects\//);
  });
});
