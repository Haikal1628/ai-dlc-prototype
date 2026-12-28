import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "./components/render.test-util";
// Imported here, not in the test: the screen's module graph is large, and its load must not count against the test's time.
import { AidlcProjectsScreen } from "./projects-screen";

// U5 (PRD l.759) and U14 (tampilan-kosong) on Projects: the page head with its line, 24 px between stacked cards, a roomy
// card, fixed columns, no badge in a row, and the three states with their way out.
const P = { id: "11111111-1111-4111-8111-111111111111", spaceId: "22222222-2222-4222-8222-222222222222", name: "Billing portal", roles: ["Owner"], canRequest: true, decidesOwn: true, running: 2, waiting: 1, killed: false,
  setup: "ready", live: true, kill: null, idle: false, archived: false, lastFinished: null, members: { names: ["Rina"], total: 1 }, notLive: { code: "owner", owners: 0, approvers: 0 } };
const s = vi.hoisted(() => ({ data: null as unknown, error: null as unknown, search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/projects", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(s.search) }));
vi.mock("./use-aidlc", () => ({ useAidlcHome: () => ({ data: s.data, error: s.error, refetch: vi.fn(), dataUpdatedAt: 0, isFetching: false }) }));
vi.mock("./new-project-dialog", () => ({ NewProjectDialog: () => null }));
const home = (projects: unknown[], canCreateProject = false) => ({ projects, canCreateProject, projectsRoot: null, githubPush: false });
const render = (p: Partial<typeof s>) => { Object.assign(s, { data: null, error: null, search: "" }, p); return html(h(AidlcProjectsScreen)); };

describe("Projects: the shared /aidlc layout (U5)", () => {
  it("the page head has its line, 24 px between stacked cards, the card is roomy", () => {
    const out = render({ data: home([P]) });
    expect(out).toContain("Every project you belong to. Each one is a repository the AI works in.");
    expect(out).toMatch(/^<div class="grid gap-6"/);
    expect(out).toContain('data-card="roomy"');
  });
  it("every column but the project has a fixed width; a project below the minimum team says so as a dot and words, no badge", () => {
    const out = render({ data: home([P]) });
    const heads = [...out.matchAll(/<th\s[^>]*class="([^"]*)"/g)].map((m) => m[1]!);
    expect(heads.filter((c) => !/(?<![\w-])w-\d+\b/.test(c))).toHaveLength(1);
    expect(out).not.toContain('data-slot="status-chip"');
  });
});

describe("Projects: its states (U14)", () => {
  it("none yet: No projects yet, when one appears, and How it works", () => {
    const out = render({ data: home([]) });
    expect(out).toContain("No projects yet");
    expect(out).toContain("You see a project here once an Admin adds you to one. Until then, Help explains how a request becomes part of the app.");
    expect(out).toMatch(/href="\/aidlc\/help"[^>]*>(?:(?!<\/a>).)*How it works/s);
  });
  it("a search that finds nothing offers Clear filters", () => {
    const out = render({ data: home([P]), search: "q=zzz" });
    expect(out).toContain("No project matches your search");
    expect(out).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Clear filters/s);
  });
  it("more projects than the list holds: it says how many, and where to find them, also when the search here finds none", () => {
    const left = (projectsLeftOut: number, search = "") => render({ data: { ...home([P]), projectsLeftOut }, search });
    expect(left(7)).toContain("This list holds 1 projects. You have 7 more: find one by name with Search in the sidebar.");
    expect(left(1, "q=zzz")).toContain("You have 1 more: find it by name with Search in the sidebar.");
    expect(left(0)).not.toContain("This list holds");
  });
  it("couldn't reach the server: nothing is lost, Try again, in the middle of the card", () => {
    const out = render({ error: new TypeError("Failed to fetch") });
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain('data-slot="error-state"');
  });
});

// /aidlc/projects sits at the 300 KiB first-load budget (design, 23 Dec 2026): the New project dialog opens on a press,
// so it loads then (next/dynamic, ssr: false, in a ChunkBoundary), never with the page.
describe("Projects: what loads with the page", () => {
  it("the New project dialog is not imported with the screen", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./projects-screen.tsx", import.meta.url), "utf8");
    expect(src).not.toMatch(/^import [^;]*from "\.\/new-project-dialog";/m);
    expect(src).toMatch(/dynamic\(\(\) => import\("\.\/new-project-dialog"\)[^;]*ssr: false/);
    expect(src).toMatch(/<ChunkBoundary>\s*<NewProjectDialog/);
  });
});
