// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement as h } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toEvents } from "@starterkit/shared/aidlc/events";
import { decideG1, decideParked, effectApplied, intakeDone, newRun, planReady, reviewReady, rosterUpdate, stopRun, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { pushEntry } from "@starterkit/shared/aidlc/source-push";
import type { AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";
import { aidlcEvents, aidlcProject, aidlcRun, aidlcRunDesign, aidlcRunPlace, aidlcWaitingForMe } from "@/lib/shared/queries";
import { messagesOf } from "./i18n";
import { DEFAULT_PREFS } from "@/lib/shared/prefs";
import { PrefsProvider } from "@/lib/client/prefs-context";
import { LangProvider } from "./i18n/lang";

/**
 * The run page's first paint with its on-demand parts (AGENTS §8 No flicker, bundle budget): the decision card and the Flow
 * tab are in the server's HTML and hydrating asks the API for nothing; the Activity tab and the network arrive when opened.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002", P = "0190a0b0-0000-7000-8000-000000000003";
const urls: string[] = [];
let query = "";
vi.mock("next/navigation", () => ({ usePathname: () => `/aidlc/requests/${R}`, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(query) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "rina" } }) }));
type More = { label: string; onSelect?: () => void };
vi.mock("@/components/shell/page-header", () => ({ returnToMore: () => {}, PageHeader: ({ title, description, more = [] }: { title: string; description?: unknown; more?: More[] }) =>
  h("header", { "data-slot": "test-head" }, h("h1", null, title), description as never, ...more.map((m) => h("button", { key: m.label, type: "button", "data-more": "", onClick: m.onSelect }, m.label))) }));
vi.mock("./use-back", () => ({ useBack: () => undefined }));
vi.mock("./live-runs", () => ({ connectAidlcRuns: () => () => {} }));
// Its own tests cover New request; here only where the page offers it.
vi.mock("./top-bar", () => ({ NewRequest: ({ fix }: { fix?: { label: string } }) => h("button", { type: "button" }, fix?.label) }));
vi.mock("@/lib/client/api", async (real) => ({ ...await real<object>(), api: (url: string) => { urls.push(url); return new Promise(() => {}); } }));
const { AidlcRunScreen } = await import("./run-screen");

const M = { cost: 0.01, ms: 1000 }, T0 = Date.UTC(2026, 11, 17, 2, 0);
const run: RunState = withBaseline(reviewReady(planReady(rosterUpdate(triaged(intakeDone(newRun({
  id: 7, title: "Add a date filter", text: "New filter on the report", requester: "rina", at: T0, roles: ["Architect", "Designer", "Security"],
}), T0 + 1), T0 + 2), "Designer", true, T0 + 3), T0 + 3, M), T0 + 4, M), "a".repeat(64));
let shown: RunState = run;
/** Where the project's approved changes are sent (null: nowhere), and whether the run's log can be read. */
let sentTo: string | null = null, logHere = true, source = "live";
/** Push or Hold pressed and not done yet, as the API says. */
let pushing: AidlcRunDetailDto["pushing"];
/** Whether this viewer may stop the request, and the names behind the ids in its record. */
let mayStop = false, mayReopen = false, known: Record<string, string> = {};
let lastQc: QueryClient | undefined;
/** Whether the project's main has deploy settings by now, as the server says of a request that ended without a deploy. */
let deployReady: boolean | undefined;
/** How the version in production is doing, as the worker last saw it. */
let liveCheck: AidlcRunDetailDto["liveCheck"];
const detail = (r: RunState) => ({ ...(pushing ? { pushing } : {}), ...(liveCheck === undefined ? {} : { liveCheck, liveOff: null, liveSwitch: true }), ...(deployReady === undefined ? {} : { deployReady }), id: R, number: 7, title: r.title, source, stage: r.stage, requester: "rina", requesterName: "Rina", recorded: null, rules: { ci: 2, rework: 2, replan: 1 },
  run: r, viewer: { roles: ["Owner"], blocked: { g1: null, g2: null, g3: null, rollback: null, answer: null, parked: null, release: null }, moveFull: false, stop: mayStop, reopen: mayReopen }, waitingFor: waiting, people: known });
/** What the API says of the run's design: whether the plan waits for one, and the newest. */
const NO_DESIGN = { design: null, plan: "none" };
let planDesign: { design: object | null; plan: string } = NO_DESIGN;
const client = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  qc.setQueryData(aidlcRunPlace(R).key, { spaceId: S });
  qc.setQueryData(aidlcProject(S).key, { id: P, name: "Reports", slaHours: 8, figma: { url: null }, agentRoles: ["Designer"], orgAgentsOff: [], setup: { state: "ready", error: null, source: sentTo ? "folder" : null, sentTo } });
  qc.setQueryData(aidlcRun(S, R).key, detail(shown));
  qc.setQueryData(aidlcRunDesign(S, R).key, planDesign);
  const items = toEvents(shown).map((e) => ({ seq: e.seq, at: new Date(e.at).toISOString(), event: e }));
  if (logHere) qc.setQueryData(aidlcEvents(S, R, 1).key, { items, total: items.length, page: 1, pageSize: 100 });
  qc.setQueryData(aidlcWaitingForMe().key, { items: [], total: 0, page: 1, pageSize: 15 });
  lastQc = qc;
  return qc;
};
const app = () => h(QueryClientProvider, { client: client() }, h(TooltipProvider, null, h(PrefsProvider, { initial: DEFAULT_PREFS, secure: false, children: h(LangProvider, { value: "en", messages: messagesOf("en"), children: h(AidlcRunScreen, { id: R }) }) })));
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; shown = run; sentTo = null; logHere = true; source = "live"; mayStop = false; mayReopen = false; known = {}; deployReady = undefined; liveCheck = undefined; pushing = undefined; });
/** The server's HTML for `?…`, then hydrated in the browser; a page opened before it is closed first. */
async function open(q: string) {
  await act(async () => root?.unmount());
  query = q; urls.length = 0;
  const server = renderToString(app());
  document.body.innerHTML = `<div id="root">${server}</div>`;
  const wrong: unknown[] = [];
  await act(async () => { root = hydrateRoot(document.getElementById("root")!, app(), { onRecoverableError: (e) => wrong.push(e) }); });
  return { server, wrong };
}
const settle = (ok: () => void) => vi.waitFor(async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); ok(); }, { timeout: 30_000 });

let waiting: { you: boolean; names: string[] } = { you: true, names: ["Rina"] };
describe("who the run waits for, in the head (Alvien, 23 Dec 2026)", () => {
  it("a viewer who can decide reads Waiting for you; the others who also can are named only in its tooltip", async () => {
    waiting = { you: true, names: ["Taufik Fauzi", "Citra Lestari", "Cahya Santoso"] };
    const { server } = await open("");
    const headOf = (html: string) => { const at = html.indexOf('data-slot="test-head"'); return html.slice(at, html.indexOf("</header>", at)); };
    const head = headOf(server);
    expect(head).toMatch(/data-slot="waiting-you"[^>]*title="Taufik Fauzi, Citra Lestari, and Cahya Santoso can also decide."[^>]*>[\s\S]*?Waiting for you/);
    expect(head).not.toContain('data-slot="avatar-disc"');
    waiting = { you: false, names: ["Taufik Fauzi", "Citra Lestari"] };
    const other = (await open("")).server;
    expect(headOf(other)).not.toContain("Waiting for you");
    waiting = { you: true, names: ["Rina"] };
  }, 60_000);
});

describe("a new app: the plan is approved with its design (Figma step 6)", () => {
  const design = { id: "d1", state: "done", basis: "design", screens: [{ id: "cart", name: "Cart" }], pictures: [], notInCode: [], check: null, version: "1.0.0", laterApp: false, reason: null, mayRetry: false, begun: true, keptVersion: null };
  it("while it is drawn there is nothing to decide; once its pictures are there, one card asks about both and nothing shows it twice", async () => {
    planDesign = { design: { ...design, state: "running" }, plan: "waiting" };
    const { server } = await open("");
    expect(server).toContain("Drawing the design");
    expect(server).not.toContain('data-slot="waiting-you"');
    await settle(() => expect(document.querySelector("#decision")?.textContent).toContain("The UI/UX Designer is drawing the design"));
    expect(document.querySelector("[data-slot='decision-card']")).toBeNull();
    // A way on meanwhile: the plan can be read, sent back or rejected, and only its approval waits.
    const press = (name: string) => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
    await press("See the plan now");
    await settle(() => expect(document.querySelector("[data-slot='decision-card']")?.textContent).toContain("You can approve once the design can be seen."));
    expect([...document.querySelectorAll("[data-slot='decision-card'] button")].map((b) => b.textContent)).toEqual(expect.arrayContaining(["Ask for changes", "Reject the request"]));
    planDesign = { design, plan: "ready" };
    await open("");
    await settle(() => expect(document.querySelector("[data-slot='decision-card'] [data-slot='run-design']")).not.toBeNull());
    expect(document.querySelector("#decision")?.textContent).toContain("Are the plan and the design right?");
    expect(document.querySelectorAll("[data-slot='run-design']")).toHaveLength(1);
    // Notes written before are still there after a reload, and those of another design are not.
    localStorage.setItem("aidlc-design-notes:d2", JSON.stringify({ "cart.loading": "Too dark" }));
    expect(document.querySelector("#decision")?.textContent).not.toContain("not sent");
    planDesign = { design: { ...design, id: "d2" }, plan: "ready" };
    await open("");
    await settle(() => expect(document.querySelector("#decision")?.textContent).toContain("1 note not sent."));
    planDesign = NO_DESIGN;
  }, 60_000);
});

describe("the decision card's deadline (PRD 4.4)", () => {
  it("counts the project's own hours from when the request came to the decision; a request a person stopped has none", async () => {
    const H = 3_600_000;
    shown = { ...run, at: Date.now() - 2.5 * H };
    await open("");
    await settle(() => expect(document.querySelector("#decision [data-slot='decision-due']")?.textContent).toBe("Due in 5 h. After that, the Admins are told too."));
    await act(async () => root?.unmount());
    const building = effectApplied(decideG1(run, { person: "rina", role: "Owner" }, "approve", "", T0 + 5, "a".repeat(64))!, { kind: "lock", sha: "b".repeat(40) }, T0 + 6);
    shown = { ...stopRun(building, { person: "rina", role: "Owner" }, "", T0 + 9)!, at: Date.now() - 2.5 * H };
    await open("");
    await settle(() => expect(document.querySelector("#decision [data-variant='parked']")).not.toBeNull());
    expect(document.querySelector("[data-slot='decision-due']")).toBeNull();
  }, 60_000);
});

describe("when a person is needed next", () => {
  const line = () => document.querySelector("[data-slot='person-next']")?.textContent ?? null;
  const approved = decideG1(run, { person: "rina", role: "Owner" }, "approve", "", T0 + 5, "a".repeat(64))!;
  it("while the agents work the page says it may be left until the final approval; at a decision the card asks instead", async () => {
    shown = effectApplied(approved, { kind: "lock", sha: "b".repeat(40) }, T0 + 6);
    await open("");
    expect(line()).toBe("You can leave this page. A person is needed next for the final approval, or sooner if the AI has a question or cannot go on.");
    await act(async () => root?.unmount());
    shown = run;
    await open("");
    expect(line()).toBeNull();
  });
  it("a request in the app says it is done, without the tries the AI had left; one still to be sent to its source does not", async () => {
    const merged: RunState = { ...approved, applying: null, stage: "live", log: [...approved.log, { actor: "Orchestrator", title: "Merged", text: "main is at abc.", at: T0 + 8 }] };
    shown = merged;
    await open("");
    expect(line()).toBe("Done. There is nothing more to do for this request.");
    expect(document.querySelector("[data-slot='room-left']")).toBeNull();
    for (const [key, done] of [["dirty", false], ["githubOff", true]] as const) {
      await act(async () => root?.unmount());
      shown = { ...merged, log: [...merged.log, pushEntry(key, { source: "D:/shop" }, T0 + 9)] };
      await open("");
      expect(line() !== null, key).toBe(done);
    }
  });
  it("a request that is done asks Push or Hold; held, only Push is left (Alvien, 29 Dec 2026)", async () => {
    const merged: RunState = { ...approved, applying: null, stage: "merged", log: [...approved.log, { actor: "Orchestrator", title: "Merged", text: "main is at abc.", at: T0 + 8 }] };
    const vars = { source: "https://github.com/a/b", who: "Ana" };
    const buttons = () => [...document.querySelectorAll("button")].map((b) => b.textContent).filter((x) => x === "Push" || x === "Hold");
    sentTo = vars.source;
    shown = { ...merged, log: [...merged.log, pushEntry("asking", vars, T0 + 9)] };
    await open("");
    await settle(() => expect(buttons()).toEqual(["Push", "Hold"]));
    expect(document.body.textContent).toContain("Push it to https://github.com/a/b, or hold it?");
    await act(async () => root?.unmount());
    shown = { ...shown, log: [...shown.log, pushEntry("held", vars, T0 + 10)] };
    await open("");
    await settle(() => expect(buttons()).toEqual(["Push"]));
    expect(document.body.textContent).toContain("held by Ana");
  }, 60_000);
  it("from the press on the page says it is being pushed, by whom and since when, with nothing left to press; then where it went", async () => {
    const merged: RunState = { ...approved, applying: null, stage: "merged", log: [...approved.log, { actor: "Orchestrator", title: "Merged", text: "main is at abc.", at: T0 + 8 }] };
    const vars = { source: "https://github.com/a/b", who: "Ana", sha: "abc1234" };
    const press = () => [...document.querySelectorAll("button")].filter((b) => ["Push", "Hold", "Send again"].includes(b.textContent ?? ""));
    const notice = () => document.querySelector("[data-slot='notice'][data-tone='progress']");
    sentTo = vars.source;
    // Also after a held one is pushed: never "Done" while it is on its way.
    shown = { ...merged, log: [...merged.log, pushEntry("held", vars, T0 + 9)] };
    pushing = { what: "push", who: "Ana Kusuma", at: Date.now() - 5_000 };
    await open("");
    await settle(() => expect(notice()?.textContent).toContain("Pushing to https://github.com/a/b."));
    expect(notice()!.getAttribute("role")).toBe("status");
    expect(notice()!.textContent).toContain("Ana Kusuma pressed it less than a minute ago.");
    expect(press()).toEqual([]);
    expect(line()).toBeNull();
    expect(document.querySelector("[data-slot='test-head']")!.textContent).toContain("Pushing");
    pushing = { ...pushing, at: Date.now() - 3 * 60_000 };
    await open("");
    await settle(() => expect(notice()?.textContent).toContain("It takes longer than usual."));
    pushing = { what: "hold", who: "Ana Kusuma", at: Date.now() };
    await open("");
    await settle(() => expect(notice()?.textContent).toContain("Holding this request."));
    pushing = undefined;
    shown = { ...merged, log: [...merged.log, pushEntry("sent", vars, T0 + 9)] };
    await open("");
    expect(notice()).toBeNull();
    expect(line()).toBe("In the app and sent to https://github.com/a/b as abc1234. Done. There is nothing more to do for this request.");
  }, 60_000);
  it("a request whose live app is down is not said to be done: the page says what is wrong and asks again by itself", async () => {
    shown = { ...approved, applying: null, stage: "live", log: [...approved.log, { actor: "Orchestrator", title: "Merged", text: "main is at abc.", at: T0 + 8 }] };
    liveCheck = { ok: false, at: Date.now(), since: Date.now() - 5 * 60_000, why: "taken", detail: null, restartedAt: null };
    await open("");
    expect(line()).toBeNull();
    await settle(() => expect(document.querySelector("[data-slot='in-production']")?.textContent).toContain("another program on this computer uses its address"));
    // The API says whether the viewer may turn it off.
    expect(document.querySelector("[data-slot='in-production']")!.textContent).toContain("Turn off the live app");
    const every = lastQc!.getQueryCache().find({ queryKey: aidlcRun(S, R).key })!.observers[0]!.options.refetchInterval;
    expect(typeof every === "function" && every(lastQc!.getQueryCache().find({ queryKey: aidlcRun(S, R).key })!)).toBe(60_000);
  });
  it("before the send was tried the page says the change is on its way, not that it is done", async () => {
    sentTo = "D:/shop";
    shown = { ...approved, applying: null, stage: "merged", at: Date.now(), log: [...approved.log, { actor: "Orchestrator", title: "Merged", text: "main is at abc.", at: T0 + 8 }] };
    await open("");
    expect(line()).toBe("Nobody is needed now: the change is being sent to D:/shop.");
  });
  it("a send that failed shows its notice with Send again at once, also while the log is still being read or could not be", async () => {
    sentTo = "D:/shop"; logHere = false;
    shown = { ...approved, applying: null, stage: "merged", log: [...approved.log, { actor: "Orchestrator", title: "Merged", text: "main is at abc.", at: T0 + 8 }, pushEntry("dirty", { source: "D:/shop" }, T0 + 9)] };
    await open("");
    await settle(() => expect(document.body.textContent).toContain("that folder has changes that aren't committed"));
    expect([...document.querySelectorAll("button")].some((b) => b.textContent === "Send again")).toBe(true);
    expect(line()).toBeNull();
  }, 60_000);
});

describe("a merge with no deploy set up (kontrak G3 section 9)", () => {
  const approved = decideG1(run, { person: "rina", role: "Owner" }, "approve", "", T0 + 5, "a".repeat(64))!;
  /** As the engine ends it, its sentences included: the page tells the two cases apart by them. */
  const merged = (o: { added?: boolean; fixed?: boolean }) => effectApplied({ ...approved, stage: "verified", applying: { kind: "merge", sha: null, by: "rina" } }, { kind: "merge", sha: "c".repeat(40) }, T0 + 8, { deploy: false, ...o });
  const note = () => document.querySelector("[data-slot='no-deploy']")?.textContent ?? "";
  const button = () => [...document.querySelectorAll("button")].some((b) => b.textContent === "Set up deploy");
  it("offers Set up deploy where the project has none", async () => {
    shown = merged({}); deployReady = false;
    expect(shown.stage).toBe("merged");
    await open("");
    await settle(() => expect(note()).toContain("This change is in the app's code, but nothing is released."));
    await settle(() => expect(button()).toBe(true));
  }, 60_000);
  it.each([["wrote the settings itself", { added: true }, true, "This request wrote the deploy settings."], ["repaired them", { fixed: true }, true, "This request wrote the deploy settings."],
    ["was merged before another request wrote them", {}, true, "This request went into the app before the project had deploy settings"],
    // Its own settings taken away again since: then there are none, and they are offered.
    ["wrote settings that are gone again", { added: true }, false, null]] as const)("a request that %s says what comes next, in the server's HTML", async (_, o, ready, text) => {
    shown = merged(o); deployReady = ready;
    const { server } = await open("");
    if (text === null) return void await settle(() => expect(button()).toBe(true));
    expect(server.replaceAll("&#x27;", "'")).toContain(text);
    expect(button()).toBe(false);
  }, 60_000);
});

describe("See the work says Live only while an agent works", () => {
  const approved = decideG1(run, { person: "rina", role: "Owner" }, "approve", "", T0 + 5, "a".repeat(64))!;
  const locked = effectApplied(approved, { kind: "lock", sha: "b".repeat(40) }, T0 + 6);
  const building: RunState = { ...locked, turn: "Builder" };
  const head = () => [...document.querySelectorAll("[data-slot='work-heading'] span")].map((x) => x.textContent);
  it("a request being built is live; a sample one and one that waits for its turn are not", async () => {
    const waits: RunState = { ...building, log: [...building.log, { actor: "Orchestrator", title: "Queued", text: "Waits for run 5.", at: T0 + 7 }] };
    for (const [state, from, live] of [[building, "live", true], [building, "simulation", false], [waits, "live", false]] as const) {
      shown = state; source = from;
      await open("work=Builder");
      await settle(() => expect(head()).toContain("Software Engineer"));
      expect(head().includes("Live"), `${from}, ${state.log.at(-1)!.title}`).toBe(live);
    }
  }, 60_000);
});

describe("stopping one request (PRD 1.34)", () => {
  const building: RunState = { ...effectApplied(decideG1(run, { person: "rina", role: "Owner" }, "approve", "", T0 + 5, "a".repeat(64))!, { kind: "lock", sha: "b".repeat(40) }, T0 + 6), turn: "Builder" };
  const named = (text: string, within: ParentNode = document) => [...within.querySelectorAll("button")].filter((b) => b.textContent === text);
  const dialog = () => document.querySelector('[role="dialog"]');
  const card = () => document.querySelector('[data-slot="decision-card"]')!;
  const stopped = (by: string, role: "Owner" | "Admin", reason = "") => stopRun(building, { person: by, role }, reason, T0 + 9)!;
  it("while an agent works, someone who may finds it in the \u22ef menu and on the Working now card, and both ask first; anyone else finds neither", async () => {
    shown = building; mayStop = true;
    await open("");
    await settle(() => expect(named("Stop this request").length).toBe(2));
    const [menu, onCard] = [named("Stop this request")[0]!, named("Stop this request")[1]!];
    expect([menu.hasAttribute("data-more"), onCard.closest("section")!.textContent!.includes("See the work")]).toEqual([true, true]);
    for (const b of [menu, onCard]) {
      await act(async () => b.click());
      await settle(() => expect(dialog()?.textContent).toContain("Stop this request?"));
      // This viewer sent the request, so it is theirs to let go on.
      expect(dialog()!.textContent).toContain("You can let it go on from there, or close it.");
      expect(urls.filter((u) => u.endsWith("/stop"))).toEqual([]);
      await act(async () => named("Cancel", dialog()!)[0]!.click());
      await settle(() => expect(dialog()).toBeNull());
    }
    await act(async () => root?.unmount());
    mayStop = false;
    await open("");
    await settle(() => expect(named("See the work").length).toBe(1));
    expect(named("Stop this request")).toEqual([]);
  }, 60_000);
  it("a stopped request says who stopped it and why, and goes on where it was; no way is chosen for the person, and nothing can be stopped twice", async () => {
    shown = stopped("owen", "Owner", "Wrong page."); known = { owen: "Owen Hart" };
    const { server } = await open("");
    expect(card().textContent).toContain("Owen Hart stopped this request.");
    expect(card().textContent).toContain('The work was stopped on purpose; nothing failed. Reason: "Wrong page."');
    expect(card().textContent).toContain("Go on where it stopped");
    expect(card().textContent).not.toMatch(/Try again|tries reset|AI suggests/);
    expect([...card().querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((x) => [x.value, x.checked])).toEqual([["replan", false], ["resume", false], ["close", false]]);
    expect(named("Stop this request")).toEqual([]);
    expect(server).toContain("Paused: A person stopped this request. Waiting on you or Rina.");
    await act(async () => root?.unmount());
    // An account that is gone: said without a name, never with its id.
    shown = stopped("0190a0b0-0000-7000-8000-00000000000f", "Admin"); known = {};
    await open("");
    expect(card().textContent).toContain("A person stopped this request.");
    expect(document.body.textContent).not.toContain("0190a0b0-0000-7000-8000-00000000000f");
  }, 60_000);
  it("closed, whoever may open it again has a button for it that asks first; anyone else has none", async () => {
    shown = decideParked(stopped("rina", "Owner"), { person: "rina", role: "Owner" }, "close", "", T0 + 12)!; mayReopen = true;
    await open("");
    expect(card()).toBeNull();
    const [button] = named("Reopen this request");
    await act(async () => button!.click());
    await settle(() => expect(dialog()?.textContent).toContain("Reopen this request?"));
    expect(urls.filter((u) => u.endsWith("/reopen"))).toEqual([]);
    await act(async () => root?.unmount());
    mayReopen = false;
    await open("");
    expect(named("Reopen this request")).toEqual([]);
  }, 60_000);
  it("gone on, the page shows the agent at work again", async () => {
    shown = decideParked(stopped("rina", "Owner"), { person: "rina", role: "Owner" }, "resume", "", T0 + 12)!; mayStop = true;
    await open("");
    expect(card()).toBeNull();
    await settle(() => expect(named("Stop this request").length).toBe(2));
  }, 60_000);
});

describe("the request page as run-rapi (U4)", () => {
  it("Flow / Activity / Files are the head of the flow card, with the path, Stepper | Network and View in 3D on its right", async () => {
    const { server } = await open("");
    const head = server.slice(server.lastIndexOf("<header", server.indexOf("border-b border-line px-card")));
    expect(head).toMatch(/^<header[^>]*border-b border-line[^>]*>[\s\S]*?Flow[\s\S]*?Activity[\s\S]*?Files[\s\S]*?(Larger change|Small change)[\s\S]*?Stepper[\s\S]*?data-slot="office-open"[\s\S]*?<\/header>/);
    expect(server).not.toContain('data-slot="route-tabs"');
  }, 60_000);
});

describe("a parked run's ways (Alvien, 23 Dec 2026)", () => {
  it("parked again with no recommendation, no way is chosen in advance: the card of the earlier stop does not carry over", async () => {
    const triage = { ...run.triage!, path: "full" as const };
    shown = { ...run, stage: "parked", parkCause: "qaLimit", from: "qa", triage, replans: 0, at: T0 + 10 } as RunState;
    await open("");
    const checked = () => [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter((x) => x.checked && x.closest('[data-slot="decision-card"]')).map((x) => x.value);
    await settle(() => expect(checked()).toEqual(["replan"]));
    await act(async () => { lastQc!.setQueryData(aidlcRun(S, R).key, detail({ ...shown, parkCause: "stopped", at: T0 + 20 } as RunState)); });
    await settle(() => expect(checked()).toEqual([]));
  }, 60_000);
});

describe("a release that stopped for its deploy settings (kontrak G3 section 8)", () => {
  it.each([[false, `/aidlc/projects/${P}?tab=settings#deploy-keys`], [true, undefined]] as const)("a key that is set (%s) or not decides whether the card leads to the keys", async (set, href) => {
    const readiness = { config: true, secrets: [{ name: "SHOP_TOKEN", set }], problem: null };
    shown = { ...run, stage: "parked", parkCause: "deployNotReady", from: "staging", at: T0 + 10,
      log: [...run.log, { actor: "Orchestrator", title: "Deploy readiness checked", text: "x", at: T0 + 9, readiness }] } as unknown as RunState;
    await open("");
    await settle(() => expect(document.querySelector('[data-slot="decision-card"]')).toBeTruthy());
    expect([...document.querySelectorAll("#decision a")].find((a) => a.textContent === "Open deploy keys")?.getAttribute("href") ?? undefined).toBe(href);
  }, 60_000);
});

describe("the run page's first paint", () => {
  it("the decision card and the Flow tab's steps are in the server's HTML, and hydrating asks for nothing", async () => {
    const { server, wrong } = await open("");
    expect(server).toContain('data-slot="decision-card"');
    expect(server).toContain('data-variant="g1"');
    expect(server).toContain('data-slot="office-open"');
    expect(server).not.toContain("animate-shimmer");
    expect(wrong).toEqual([]);
    expect(urls).toEqual([]);
  }, 60_000);
  it("the network draws the run itself once chosen", async () => {
    await open("");
    const network = [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find((x) => x.textContent!.includes("Network"))!;
    await act(async () => network.click());
    await settle(() => expect(document.querySelector('[data-desk="planner"]')).not.toBeNull());
    // The run waits on its plan approval, and this viewer decides it.
    expect(document.querySelector('[data-desk="owner"]')!.outerHTML).toMatch(/your turn/i);
    expect(urls).toEqual([]);
  }, 60_000);
  it("a deep link to Activity opens it, filtered by its agent, with the decision card still in the server's HTML", async () => {
    const { server } = await open("tab=activity&actor=Planner");
    expect(server).toContain('data-slot="decision-card"');
    await settle(() => expect(document.querySelectorAll('[data-slot="activity-line"]').length).toBeGreaterThan(0));
    const shown = document.querySelectorAll('[data-slot="activity-line"]').length;
    expect(document.getElementById("activity")!.textContent).toContain("Show all");
    expect(shown).toBeLessThan(toEvents(run).length);
    expect(urls).toEqual([]);
  }, 60_000);
});
