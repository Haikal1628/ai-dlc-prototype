// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Lang } from "../i18n";
import { DecisionCard, type DecisionCardProps } from "./decision-card";
import { both, inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; localStorage.clear(); delete document.documentElement.dataset.helpReady; });
async function mount(p: DecisionCardProps, lang: Lang = "en") {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(DecisionCard, p), lang)));
  return el;
}
const card = (p: DecisionCardProps) => h(DecisionCard, p);
/** A part that loads on demand (next/dynamic): waited for as the browser would, its update inside act. */
async function part(el: HTMLElement, selector: string): Promise<Element> {
  for (let i = 0; i < 100; i++) {
    const hit = el.querySelector(selector);
    if (hit) return hit;
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  }
  throw new Error(`${selector} never loaded`);
}
const button = (el: HTMLElement, name: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;
const type = async (el: HTMLElement, text: string) => {
  const area = el.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const none = () => {};
/** The text behind an "i" (U16): pressed open, as a person would. */
async function behind(el: HTMLElement, label: string): Promise<string> {
  await act(async () => (await part(el, `button[aria-label="About ${label}"]`) as HTMLButtonElement).click());
  return (await part(document.body, "[role=dialog]")).textContent!;
}
const plan = { build: "An Export CSV button on the Reports page.", criteria: ["A CSV downloads with one row per task", "It has the due date and owner columns"], notIncluded: ["Export to Excel or PDF"] };
const checks = [{ label: "Automatic tests", ok: true }, { label: "Request criteria", ok: true }, { label: "Safety", ok: true }];
const g1 = (p: Partial<DecisionCardProps> = {}): DecisionCardProps => ({ variant: "g1", role: "Product Owner", request: "Your request: export the monthly report as CSV", plan, bound: "b".repeat(64), onDecide: none, ...p });
const g2 = (p: Partial<DecisionCardProps> = {}): DecisionCardProps => ({
  variant: "g2", role: "Tech Lead", request: "Dimas's request: fix the date format", change: { before: "2026-12-17", after: "17/12/2026" }, checks,
  cost: { usd: 0.07 }, bound: "a1b2c3d4e5f6", recommendation: { choice: "approve", because: "allChecks" }, onDecide: none, ...p,
});
const g3 = (p: Partial<DecisionCardProps> = {}): DecisionCardProps => ({
  variant: "g3", role: "Product Owner", request: "Rina's request: fix the greeting", bound: "e".repeat(40),
  ready: { settings: true, keys: { set: 1, total: 1 }, server: { ok: true, status: 200, ms: 3, checks: 2, url: "http://127.0.0.1:4801/health" } },
  release: { title: "Fix the greeting", users: "The greeting says the right name.", approval: { name: "Rina", ago: "2 h ago", reason: "Tried it." }, before: { run: 3, sha: "a1b2c3d4e5f6a7b8" } }, onDecide: none, ...p,
});
// The parts some decisions show load on demand (next/dynamic): load each once, as a browser would, so a test that reads the
// card's markup at once sees them whatever test ran before it.
beforeAll(async () => {
  const question: DecisionCardProps = { variant: "question", request: "Monthly CSV", summary: "Which date format?", options: ["A", "B"], onDecide: none };
  for (const [p, selector] of [[g2(), '[data-slot="recommendation"]'], [g2(), '[data-slot="g2-facts"]'], [g2(), '[data-slot="decision-tip"]'], [g1(), "dl"], [g2(), ".decoration-dashed"], [g1({ clashes: [{ run: 3, files: ["src/a.ts"] }] }), '[data-slot="clash"]'],
    [g3(), '[data-slot="g3-ready"]'], [g3(), '[data-slot="g3-facts"]'], [parked(), 'input[type="radio"]'], [question, "textarea"]] as const) {
    await part(await mount(p), selector);
    await act(async () => root?.unmount());
    root = undefined;
  }
});

describe("a new app's plan, approved with its design (mockup penampil-desain)", () => {
  const notes = [{ key: "cart.loading", name: "Cart, loading", text: "Too dark" }, { key: "pay.data", name: "Payment, with data", text: "Pay is hard to notice" }];
  const design = (x: Partial<NonNullable<DecisionCardProps["design"]>> = {}) => ({ view: h("p", null, "THE DESIGN"), ready: true, notes: [], onRemove: none, ...x });
  it("one question about both, with the design in the card; approving sends no note", async () => {
    const sent: unknown[] = [];
    const el = await mount(g1({ design: design(), onDecide: (d) => { sent.push([d.choice, d.reason]); } }));
    for (const words of ["Are the plan and the design right?", "THE DESIGN", "The AI writes the code to both."]) expect(el.textContent).toContain(words);
    await act(async () => button(el, "Approve plan and design").click());
    expect(sent).toEqual([["approve", ""]]);
  });
  it("until its pictures can be seen Approve is blocked with why, and asking for changes is not", async () => {
    const sent: string[] = [];
    const el = await mount(g1({ design: design({ ready: false }), onDecide: (d) => { sent.push(d.choice); } }));
    expect(el.textContent).toContain("You can approve once the design can be seen.");
    await act(async () => button(el, "Approve plan and design").click());
    expect(sent).toEqual([]);
    await act(async () => button(el, "Ask for changes").click());
    await part(el, "textarea");
    await act(async () => button(el, "Send: Ask for changes").click());
    expect(sent).toEqual(["change"]);
  });
  it("notes: said as not sent under Approve, listed and sent with Ask for changes, each under its picture's name", async () => {
    const sent: string[] = [], removed: string[] = [];
    const el = await mount(g1({ design: design({ notes, onRemove: (k) => { removed.push(k); } }), onDecide: (d) => { sent.push(d.reason); } }));
    expect(el.textContent).toContain("2 notes not sent. Notes only go out with Ask for changes.");
    await act(async () => button(el, "Ask for changes").click());
    await part(el, '[data-slot="design-notes-list"]');
    await part(el, "textarea");
    await act(async () => (el.querySelector('button[aria-label="Remove the note on Cart, loading"]') as HTMLButtonElement).click());
    await type(el, "Add a search field.");
    await act(async () => button(el, "Send: Ask for changes").click());
    expect([removed, sent]).toEqual([["cart.loading"], ["Cart, loading: Too dark\nPayment, with data: Pay is hard to notice\nAdd a search field."]]);
  });
  it("more than one decision can carry is said with how much to cut, and not sent", async () => {
    const sent: string[] = [];
    const el = await mount(g1({ design: design({ notes: [{ key: "a", name: "A", text: "x".repeat(2002) }] }), onDecide: (d) => { sent.push(d.reason); } }));
    await act(async () => button(el, "Ask for changes").click());
    await part(el, "textarea");
    await act(async () => button(el, "Send: Ask for changes").click());
    expect([sent, document.body.textContent!.includes("Shorten them by 5 characters.")]).toEqual([[], true]);
  });
});

describe("the final approval card's Try it (kontrak-agent-0.79 section 5, pesanan B4)", () => {
  it("a healthy test server: the first thing on the card after its title, a box of its own with its address and Open in a new tab (run #3)", async () => {
    const el = await mount(g2({ preview: { url: "http://127.0.0.1:41234/health", healthy: true } }));
    await part(el, '[data-slot="g2-facts"]');
    const box = el.querySelector('[data-slot="g2-try"]')!;
    expect(box.tagName).toBe("SECTION");
    expect(el.querySelector('[data-slot="g2-facts"]')!.previousElementSibling).toBe(box);
    // Nothing of the evidence or the recommendation comes before it.
    const order = [...el.querySelectorAll('[data-slot="g2-try"], [data-slot="g2-facts"], [data-slot="recommendation"], [data-slot="decision-row"]')].map((x) => x.getAttribute("data-slot"));
    expect(order[0]).toBe("g2-try");
    expect(box.querySelector("a")!.dataset.variant).toBe("secondary");
    expect(box.textContent).toContain("Try it");
    expect(box.textContent).toContain("Only this request's changes, on a copy of the app.");
    const link = box.querySelector("a")!;
    expect([link.getAttribute("href"), link.getAttribute("target"), link.getAttribute("rel")]).toEqual(["http://127.0.0.1:41234/", "_blank", "noopener noreferrer"]);
    expect(link.textContent).toContain("Open");
    expect(box.textContent).toContain("127.0.0.1:41234");
  });
  it("an unhealthy one has nothing to open: it says so, offers no address, and the choices stay open", async () => {
    const el = await mount(g2({ preview: { url: "http://127.0.0.1:41234/health", healthy: false } }), "id");
    const box = el.querySelector('[data-slot="g2-try"]')!;
    expect(box.textContent).toContain("tidak lolos cek kesehatan, jadi tidak ada yang bisa dibuka");
    expect(box.querySelector("a")).toBeNull();
    expect(button(el, "Setujui")).toBeTruthy();
  });
  it("the sign-in name from the project's settings sits with a healthy server's address; an unhealthy one names none", async () => {
    const el = await mount(g2({ preview: { url: "http://127.0.0.1:41234/health", healthy: true, account: "demo@shop.test" } }));
    expect(el.querySelector('[data-slot="g2-account"]')!.textContent).toBe("Sign in as demo@shop.test");
    await act(async () => root?.unmount());
    expect((await mount(g2({ preview: { url: "http://127.0.0.1:41234/health", healthy: false, account: "demo@shop.test" } }))).querySelector('[data-slot="g2-account"]')).toBeNull();
  });
  it("what to try: QA's sentence as its words, as plain text; absent, no row", async () => {
    const el = await mount(g2({ whatToTry: "<b>Open</b> Reports and press Export CSV." }));
    const row = el.querySelector('[data-slot="g2-what-to-try"]')!;
    expect(row.textContent).toBe("<b>Open</b> Reports and press Export CSV.In the QA Engineer's words");
    expect(row.querySelector("b")).toBeNull();
    await act(async () => root?.unmount());
    expect((await mount(g2({ whatToTry: null }))).querySelector('[data-slot="g2-what-to-try"]')).toBeNull();
  });
  it("the checks in one line of words, each with its own dot and never a \"·\" chain (U16), in Indonesian too", async () => {
    const said = ["ciPassed", "qaPassed", "securityNotCalled"] as const;
    const words = (el: HTMLElement) => [...el.querySelectorAll('[data-slot="g2-said"] > span')].map((x) => x.textContent);
    expect(words(await mount(g2({ said })))).toEqual(["Automatic tests passed", "QA passed", "Security not called"]);
    await act(async () => root?.unmount());
    expect(words(await mount(g2({ said }), "id"))).toEqual(["Tes otomatis lolos", "QA lolos", "Keamanan tidak dipanggil"]);
  });
  it("no test server: no Try it", async () => {
    expect((await mount(g2())).querySelector('[data-slot="g2-try"]')).toBeNull();
  });
  it("the question is Try it, then approve only with a healthy test server; else the usual one", async () => {
    const title = (el: HTMLElement) => el.querySelector("h3")!.textContent;
    expect(title(await mount(g2({ preview: { url: "http://127.0.0.1:41234/health", healthy: true } })))).toBe("Try it, then approve");
    await act(async () => root?.unmount());
    expect(title(await mount(g2({ preview: { url: "http://127.0.0.1:41234/health", healthy: false } })))).toBe("Can this work go into the app?");
    await act(async () => root?.unmount());
    expect(title(await mount(g2(), "id"))).toBe("Apakah hasil kerjanya boleh masuk ke aplikasi?");
  });
  it("behind How this is recorded: approval adds it to the app's code, never that users have it; G1 has no such line (U16)", async () => {
    const after = "After approval it is added to the app's code, not yet released to its users.";
    const el = await mount(g2());
    expect(el.textContent).not.toContain(after);
    expect(await behind(el, "How this is recorded")).toContain(after);
    await act(async () => root?.unmount());
    expect(await behind(await mount(g1()), "How this is recorded")).not.toContain(after);
  });
});

describe("the G1 card's plan in short form (PRD 12.13 item 1, pesanan C1)", () => {
  it("shows what is built, the criteria, what is left out and the kinds of work", async () => {
    const el = await mount(g1({ plan: { build: "An Export CSV button.", criteria: ["A CSV downloads"], notIncluded: [], fields: ["frontend", "backend"] } }));
    expect(el.textContent).toContain("An Export CSV button.");
    expect(el.textContent).toContain("Work onScreens, Server logic");
    expect(el.querySelector('[data-slot="plan-none"]')).toBeNull();
  });
  it("names each attached photo the plan puts in the app and where, only when there is one (B8)", async () => {
    const photos = [{ from: "Foto toko.png", to: "public/images/toko.png" }];
    expect((await mount(g1({ plan: { ...plan, photos } }))).textContent).toContain("Photos to addFoto toko.png, saved as public/images/toko.png");
    await act(async () => root?.unmount());
    expect((await mount(g1({ plan: { ...plan, photos } }), "id")).textContent).toContain("Foto yang ditambahkanFoto toko.png, disimpan sebagai public/images/toko.png");
    await act(async () => root?.unmount());
    expect((await mount(g1({ plan: { ...plan, photos: [] } }))).textContent).not.toContain("Photos to add");
  });
  it("without one, says the plan is not available in short form; the choices stay open", async () => {
    const el = await mount(g1({ plan: undefined }), "id");
    expect(el.querySelector('[data-slot="plan-none"]')!.textContent).toBe("Rencana singkat tidak tersedia. Rencana lengkapnya ada di Lihat pekerjaannya.");
    expect(el.querySelectorAll("button").length).toBeGreaterThan(0);
  });
});

describe("the G1 card's early clash warning (kontrak-agent-0.79 section 4, pesanan B3)", () => {
  it("names each other run and the files it shares, says nothing is blocked, and keeps every choice open", async () => {
    const el = await mount(g1({ clashes: [{ run: 3, files: ["src/report.ts"] }, { run: 5, files: ["src/a.ts", "src/b.ts"] }] }));
    const box = el.querySelector('[data-slot="clash"]')!;
    expect(box.textContent).toContain("#3 also changes");
    expect(box.textContent).toContain("src/report.ts");
    expect(box.textContent).toContain("src/a.ts, src/b.ts");
    expect(box.textContent).toContain("Nothing is blocked");
    expect(button(el, "Approve the plan")).toBeTruthy();
  });
  it("in Indonesian too, and without a plan in short form", async () => {
    const el = await mount(g1({ plan: undefined, clashes: [{ run: 3, files: ["src/report.ts"] }] }), "id");
    expect(el.querySelector('[data-slot="clash"]')!.textContent).toContain("#3 juga mengubah");
  });
  it("a plan that also changes a busy part says it waits, without the shared-file warning for that request (Q53)", async () => {
    const el = await mount(g1({ clashes: [{ run: 13, files: ["src/a.ts"] }], alsoChanges: [{ part: "Orders and payments", run: 13 }] }));
    expect(el.querySelector('[data-slot="also-changes"]')!.textContent).toContain("Once you approve, it starts after #13 is done");
    expect(el.querySelector('[data-slot="clash"]')).toBeNull();
  });
  it("no clash: no box", async () => {
    expect((await mount(g1())).querySelector('[data-slot="clash"]')).toBeNull();
    expect((await mount(g1({ clashes: [] }))).querySelector('[data-slot="clash"]')).toBeNull();
  });
});

describe("the G3 card (PRD 8.6 step 3, kontrak G3 section 8)", () => {
  it("Ready to release names the settings, the keys and the test server, with its address to open in a new tab", async () => {
    const el = await mount(g3());
    // G3's parts load on demand: wait for them as the browser would.
    const ready = await part(el, '[data-slot="g3-ready"]');
    expect(ready.textContent).toContain("Read from the app's code before the change was added");
    expect(ready.textContent).toContain("1 of 1 set");
    expect(ready.textContent).toContain("Healthy, answered 200 in 3 ms (checks: 2)");
    const a = ready.querySelector("a")!;
    expect([a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")]).toEqual(["http://127.0.0.1:4801/", "_blank", "noopener noreferrer"]);
    expect(el.textContent).toContain('Put "Fix the greeting" live for everyone?');
    expect(el.textContent).toContain("Nothing changes for users until you put it live.");
  });
  it("says what users get, who gave the final approval and why, and the version that goes back if it fails", async () => {
    const el = await mount(g3());
    const facts = await part(el, '[data-slot="g3-facts"]');
    for (const s of ["The greeting says the right name.", "Rina, 2 h ago", "Tried it.", "The version from request #3 goes back on its own.", "a1b2c3d4e5f6"]) expect(facts.textContent).toContain(s);
  });
  it("a first release has no version to put back, and says so", async () => {
    const el = await mount(g3({ release: { title: "x", users: "y", approval: null, before: null } }));
    expect(el.querySelector('[data-slot="g3-facts"]')!.textContent).toContain("This is the first release");
  });
  it("Put it live is the only primary button; cancelling says what it does before it is sent", async () => {
    const el = await mount(g3());
    const cls = (n: string) => button(el, n).className;
    expect(cls("Put it live")).not.toBe(cls("Keep on the test server"));
    expect(cls("Put it live")).not.toBe(cls("Cancel release"));
    await act(async () => button(el, "Cancel release").click());
    expect(el.querySelector('[data-slot="g3-cancel-effect"]')!.textContent).toBe("Cancel stops the test server. The change stays in the app's code.");
  });
  it("release and hold send at once; cancel asks for a reason first and is sent only with one", async () => {
    const onDecide = vi.fn();
    const el = await mount(g3({ onDecide }));
    await act(async () => button(el, "Put it live").click());
    await act(async () => button(el, "Keep on the test server").click());
    expect(onDecide.mock.calls.map((c) => c[0].choice)).toEqual(["release", "hold"]);
    await act(async () => button(el, "Cancel release").click());
    const send = () => button(el, "Send: Cancel release");
    expect(send()).toBeTruthy();
    await act(async () => send().click());
    expect(onDecide).toHaveBeenCalledTimes(2);
    await type(el, "Not this week");
    await act(async () => send().click());
    expect(onDecide.mock.calls.at(-1)![0]).toMatchObject({ choice: "cancel", reason: "Not this week" });
  });
  it("a release blocked by the project (the kill switch) blocks Release alone: hold and cancel stay open", async () => {
    const onDecide = vi.fn();
    const el = await mount(g3({ onDecide, choiceBlocked: { release: "The kill switch is on." } }));
    await act(async () => button(el, "Put it live").click());
    expect(onDecide).not.toHaveBeenCalled();
    expect(el.textContent).toContain("The kill switch is on.");
    await act(async () => button(el, "Keep on the test server").click());
    expect(onDecide.mock.calls.map((c) => c[0].choice)).toEqual(["hold"]);
  });
  it("a key not set and a server not checked are warnings, not checks", async () => {
    const el = await mount(g3({ ready: { settings: true, keys: { set: 0, total: 1 }, server: null } }));
    expect(el.querySelector('[data-slot="g3-ready"]')!.textContent).toContain("Not checked yet");
    expect(el.querySelector('[data-slot="g3-ready"] a')).toBeNull();
  });
});
const parked = (p: Partial<DecisionCardProps> = {}): DecisionCardProps => ({
  variant: "parked", role: "Tech Lead", request: "Export the monthly report as CSV", happened: "The agent tried 3 times, but the CSV column order is still wrong.",
  ways: ["replan", "resume", "close"], recommendation: { choice: "replan", because: "replanFresh" }, onDecide: none, ...p,
});

describe("Decision card: one question, what is judged, the AI recommendation, then the buttons (decision 24)", () => {
  it("the title is one question; above it a plain eyebrow with the viewer's job; under it the request", () => {
    const a = both(card(g1()));
    expect(a.en).toContain(">Is this plan right?<");
    expect(a.en).toContain("Your decision as Product Owner");
    expect(a.en).toContain("Your request: export the monthly report as CSV");
    expect(a.id).toContain(">Apakah rencana ini sudah benar?<");
    expect(a.id).toContain("Keputusan Anda sebagai Product Owner");
    expect(both(card(g2())).en).toContain(">Can this work go into the app?<");
    expect(both(card(g2())).id).toContain(">Apakah hasil kerjanya boleh masuk ke aplikasi?<");
    expect(both(card(parked())).en).toContain(">How should it go on?<");
    expect(both(card(parked())).id).toContain(">Mau dilanjutkan bagaimana?<");
  });

  it("G1 shows the plan itself: what will be built, done when (numbered), not included", () => {
    const { en, id } = both(card(g1()));
    for (const s of ["What will be built", "An Export CSV button on the Reports page.", "Done when", "A CSV downloads with one row per task", "Not included", "Export to Excel or PDF"]) expect(en).toContain(s);
    expect(en).toMatch(/<ol[^>]*>.*It has the due date and owner columns.*<\/ol>/s);
    expect(id).toContain("Dianggap selesai kalau");
  });

  it("G2 shows what changed, N of N checks passed with a bar, the details folded, and the cost against the cap", () => {
    const { en, id } = both(card(g2({ details: h("p", null, "evidence list") })));
    expect(en).toContain("What changed");
    expect(en).toMatch(/2026-12-17.*17\/12\/2026/s);
    expect(en).toContain("3 of 3 checks passed");
    // Less text (U16): the count in one line of words beside its icon; the full sentence stays for screen readers.
    expect(en).toMatch(/<span aria-hidden="true"[^>]*>All 3 passed<\/span>/);
    expect(id).toMatch(/<span aria-hidden="true"[^>]*>Semua 3 lolos<\/span>/);
    expect(both(card(g2({ checks: [...checks, { label: "Cost", ok: false }] }))).en).toMatch(/<span aria-hidden="true"[^>]*>3 of 4 passed<\/span>/);
    expect(en).toContain('role="progressbar"');
    expect(en).toMatch(/<summary[^>]*>.*See the evidence/s);
    expect(en).toContain("evidence list");
    expect(en).toMatch(/>Cost<\/dt><dd[^>]*>\$0\.07<\/dd>/);
    expect(id).toContain("3 dari 3 pengecekan lulus");
    expect(both(card(g2({ checks: [...checks, { label: "Cost", ok: false }] }))).en).toContain("3 of 4 checks passed");
    // A check that did not run still counts in the total and never as passed.
    expect(both(card(g2({ checks: [...checks, { label: "Automatic tests", ok: null }] }))).en).toContain("3 of 4 checks passed");
    expect(en).not.toContain("cost cap");
  });

  it("Low Security findings are a short note under the checks: titles with a small dot, never a badge; none shows nothing", () => {
    const { en, id } = both(card(g2({ notes: ["A cell starting with = could run as a formula", "Logs name the file"] })));
    expect(en).toContain("Security notes");
    expect(en).toMatch(/data-slot="g2-note"[^>]*>[\s\S]*?rounded-full[\s\S]*?A cell starting with = could run as a formula/);
    expect(en.match(/data-slot="g2-note"/g)).toHaveLength(2);
    expect(id).toContain("Catatan keamanan");
    expect(both(card(g2())).en).not.toContain("Security notes");
    expect(both(card(g2({ notes: [] }))).en).not.toContain("Security notes");
  });
  it("the plan check on the plan approval (PRD 12.13 item 4): its choice, its reasons, what to check, and who it comes from, behind the box's i (U16)", async () => {
    const p: DecisionCardProps = { ...g2({}), variant: "g1", recommendation: { choice: "change", because: "planChecked" }, planCheck: { reasons: ["No criterion names the totals.", "The request asks for them."], check: ["Which month comes first?"] } };
    const el = await mount(p);
    expect((await part(el, '[data-slot="recommendation"]')).getAttribute("data-choice")).toBe("change");
    const why = await behind(el, "Why this suggestion");
    for (const s of ["No criterion names the totals.", "The request asks for them.", "Which month comes first?", "Still read the plan yourself", "From an AI that did not write the plan"]) { expect(why).toContain(s); expect(el.textContent).not.toContain(s); }
  });
  it("a parked card says what happened, its cause and where things stand in one paragraph (Alvien, 23 Dec 2026; U16)", async () => {
    const facts = (await mount(parked({ cause: "The automatic check refused the change each time." }))).querySelector('[data-slot="parked-facts"]')!;
    for (let i = 0; i < 100 && facts.querySelector(".invisible"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); // the cause's words load on demand
    expect(facts.tagName).toBe("P");
    expect(facts.textContent).toBe("The agent tried 3 times, but the CSV column order is still wrong. The automatic check refused the change each time. Nothing went into the app; the work is kept.");
  });
  it("a long request is cut at two lines with Show more; a short one has no such button (U16)", async () => {
    const tall = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(80), seen = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(40);
    const el = await mount(g1());
    const words = el.querySelector('[data-slot="decision-request"]')!;
    expect(words.className).toContain("line-clamp-2");
    await act(async () => button(el, "Show more").click());
    expect(words.className).not.toContain("line-clamp-2");
    expect(button(el, "Show less").getAttribute("aria-expanded")).toBe("true");
    await act(async () => root?.unmount());
    tall.mockReturnValue(40);
    expect(button(await mount(g1()), "Show more")).toBeUndefined();
    tall.mockRestore(); seen.mockRestore();
  });
  it("a parked run this viewer may not decide: who decides on top, and no way to pick or button to press", () => {
    const { en } = both(card(parked({ blocked: "This needs an Admin." })));
    expect(en).not.toContain('type="radio"');
    expect(en).not.toContain("Go on with this choice");
    expect(en.indexOf("This needs an Admin.")).toBeLessThan(en.indexOf("The agent tried 3 times"));
    expect(en.match(/This needs an Admin\./g)).toHaveLength(1);
    expect(both(card(parked())).en).toContain("Go on with this choice");
  });
  it("run-rapi: G1 and G2 end in one foot, Room left on the left and the choices on the right, 200 px each", () => {
    const en = both(card(g2({ room: h("span", { "data-slot": "room-test" }, "Room left") }))).en;
    expect(en).toMatch(/data-slot="decision-foot"[^>]*justify-between[^>]*><div class="min-w-0"><span data-slot="room-test">Room left<\/span><\/div><div class="ml-auto flex gap-3"><div class="grid w-50/);
    expect(en.match(/data-slot="room-test"/g)).toHaveLength(1);
    expect(both(card(parked({ room: h("span", { "data-slot": "room-test" }, "Room left") }))).en).not.toContain("decision-foot");
  });
  it("G1 names what the plan changes outside its part, whether or not another request works there (run #3)", () => {
    const { en, id } = both(card(g1({ outside: ["package.json", "Product catalog"] })));
    expect(en).toContain("Also changes outside this part: package.json, Product catalog");
    expect(id).toContain("Juga mengubah di luar bagian ini: package.json, Product catalog");
    expect(both(card(g1())).en).not.toContain("also-outside");
  });
  it("G1 names another part the plan mentions but no task changes, so a forgotten task is seen before the approval", () => {
    const { en, id } = both(card(g1({ named: ["Product catalog"] })));
    expect(en).toContain("The plan mentions Product catalog, but this request will not change it. If it should, ask for changes.");
    expect(id).toContain("Rencana menyebut Product catalog, tetapi request ini tidak akan mengubahnya.");
    expect(both(card(g1())).en).not.toContain("only-named");
  });
  it("Q24: the first-time tip shows once per person per kind of decision; Got it keeps it away, and it is never a second solid primary", async () => {
    const el = await mount(g2());
    const tip = await part(el, '[data-slot="decision-tip"]');
    expect(tip.textContent).toContain("First time giving final approval?");
    // In the card's flow above the evidence, never over it (design 23 Dec 2026: a first G2 is when Try it matters most).
    expect(tip.className).not.toMatch(/\b(absolute|fixed|sticky)\b/);
    expect(tip.parentElement!.className).not.toMatch(/\b(absolute|fixed|relative)\b/);
    expect([...tip.querySelectorAll("button, a")].map((b) => [b.textContent, (b as HTMLElement).dataset.variant, b.getAttribute("href")])).toEqual([["Got it", "secondary", null], ["How it works", "ghost", "/aidlc/help"]]);
    await act(async () => (tip.querySelector("button") as HTMLButtonElement).click());
    expect(el.querySelector('[data-slot="decision-tip"]')).toBeNull();
    await act(async () => root!.unmount());
    const again = await mount(g2());
    await part(again, '[data-slot="recommendation"]');
    expect(again.querySelector('[data-slot="decision-tip"]')).toBeNull();
    // Another kind of decision still has its own tip, in the person's language.
    await act(async () => root!.unmount());
    expect((await part(await mount(g1(), "id"), '[data-slot="decision-tip"]')).textContent).toContain("Pertama kali menyetujui rencana?");
  });
  it("Q24: a person who may not decide gets no tip that says the run waits for them", async () => {
    const el = await mount(g2({ blocked: "This needs a Product Owner." }));
    await part(el, '[data-slot="recommendation"]');
    expect(el.querySelector('[data-slot="decision-tip"]')).toBeNull();
  });
  it("Q24: the tip sits in the flow on G1, a question and a parked card too, before what is decided on", async () => {
    for (const p of [g1(), parked(), { variant: "question", request: "Monthly CSV", summary: "Which date format?", options: ["A", "B"], onDecide: none } as DecisionCardProps]) {
      const el = await mount(p);
      const tip = await part(el, '[data-slot="decision-tip"]');
      expect(tip.className).not.toMatch(/\b(absolute|fixed|sticky)\b/);
      // Everything after the header follows the tip in the page's order.
      const later = el.querySelector('[data-slot="plan-none"], dl, input[type="radio"], textarea, [data-slot="decision-blocked"]');
      if (later) expect(tip.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await act(async () => root!.unmount()); root = undefined; localStorage.clear();
    }
  });
  it("Q24: How it works opens the Help panel once it is on the page, and the tip goes away", async () => {
    document.documentElement.dataset.helpReady = "";
    const opened = vi.fn();
    window.addEventListener("app:help-toggle", opened);
    const el = await mount(parked());
    const tip = await part(el, '[data-slot="decision-tip"]');
    await act(async () => (tip.querySelector("a") as HTMLAnchorElement).click());
    window.removeEventListener("app:help-toggle", opened);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-slot="decision-tip"]')).toBeNull();
  });
  it("Q25: the decision's name is a dashed word whose meaning a press shows and Escape hides; none on G3 or a read-only card", async () => {
    const el = await mount(g2());
    const word = [...el.querySelectorAll("button")].find((b) => b.textContent === "final approval")!;
    expect(word.className).toContain("decoration-dashed");
    expect(word.closest("p")!.textContent).toBe(`You are giving final approval${"The last decision: nothing reaches the app without it."}.`);
    const meaning = document.getElementById(word.getAttribute("aria-describedby")!)!;
    expect(meaning.textContent).toBe("The last decision: nothing reaches the app without it.");
    expect(meaning.hasAttribute("data-open")).toBe(false);
    await act(async () => word.click());
    expect([meaning.hasAttribute("data-open"), word.getAttribute("aria-expanded")]).toEqual([true, "true"]);
    await act(async () => { word.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(meaning.hasAttribute("data-open")).toBe(false);
    expect(both(card(g2({ readOnly: true }))).en).not.toContain("decoration-dashed");
    expect(both(card(g3())).en).not.toContain("decoration-dashed");
    expect(both(card(parked())).id).toContain("Request ini ");
  });
  it("the deadline under the title on every card that has one, also for a viewer who may not decide; late says so with an icon, not by colour alone", async () => {
    const H = 3_600_000, due = { at: Date.now() + 5.5 * H, pauses: Date.now() + 29.5 * H };
    for (const p of [g1({ due }), g2({ due, readOnly: true }), g2({ due, blocked: "This needs a Product Owner." })]) {
      const el = await mount(p);
      const line = await part(el, "[data-slot=decision-due]");
      expect(line.textContent).toBe("Due in 5 h. After that, the Admins are told too.");
      expect(line.closest("header")).not.toBeNull();
      await act(async () => root?.unmount());
    }
    const late = await part(await mount(g1({ due: { at: Date.now() - 2.5 * H, pauses: Date.now() + 21.5 * H } })), "[data-slot=decision-due]");
    expect(late.textContent).toBe("Overdue by 2 h. If it still waits in 21 h, the request is paused.");
    expect(late.querySelector("svg")).not.toBeNull();
    await act(async () => root?.unmount());
    const none = await mount(g3());
    await part(none, '[data-slot="g3-ready"]');
    expect(none.querySelector("[data-slot=decision-due]")).toBeNull();
  });
  it("U7: a question from an agent carries the KPI cards' 36 px icon box", () => {
    expect(both(card({ variant: "question", request: "Monthly CSV", summary: "Which date format?", options: ["A", "B"], onDecide: none })).en)
      .toMatch(/<span aria-hidden="true" class="grid size-9 shrink-0 place-items-center rounded-md bg-tray text-fg-2"><svg/);
    expect(both(card(g2())).en).not.toContain("size-9 shrink-0 place-items-center rounded-md bg-tray");
  });
  it("a stop after the merge never says that nothing went into the app", async () => {
    for (const [impact, now, close] of [["notReleased", "The change is in the code, but it is not released.", "The change stays in the code"], ["rollbackUnfinished", "Production may still run the new version.", "Production stays as it is now."]] as const) {
      const el = await mount({ ...g2({}), variant: "parked", recommendation: null, impact, ways: ["resume", "close"], happened: "The rollback did not finish." });
      expect(el.textContent).toContain(now);
      for (const [way, effect] of [["resume", "The release step runs again."], ["close", close]] as const) {
        await act(async () => el.querySelector<HTMLInputElement>(`input[value="${way}"]`)!.click());
        expect(el.textContent).toContain(effect);
        expect(el.textContent).not.toContain("Nothing went into the app");
      }
      await act(async () => root?.unmount());
    }
    expect(both(card({ ...g2({}), variant: "parked", recommendation: null, ways: ["resume", "close"] })).en).toContain("Nothing went into the app");
  });
  it("Not checked (PRD 12.4): what QA left out, or that nothing was, or that QA did not say", () => {
    expect(both(card(g2({ notChecked: ["No phone was tried."] }))).en).toMatch(/Not checked[\s\S]*?No phone was tried\./);
    expect(both(card(g2({ notChecked: [] }))).en).toContain("Nothing left unchecked.");
    expect(both(card(g2({ notChecked: null }))).id).toContain("QA tidak menyebut apa yang tidak dicek.");
  });

  it("PRD 1.27: the cost row says what the run spent, with no cap and no over-cap warning", () => {
    const { en, id } = both(card(g2({ cost: { usd: 1.4 } })));
    expect(en).toMatch(/>Cost<\/dt><dd[^>]*>\$1\.40<\/dd>/);
    expect(en).not.toMatch(/\bcap\b/i);
    expect(en).not.toContain('data-slot="over-cap"');
    expect(en).toContain("Approve");
    expect(id).not.toMatch(/\bbatas\b/i);
  });

  it("parked shows what happened, that nothing went in, and the ways on as options, only the picked one with its effect (U16)", () => {
    const { en, id } = both(card(parked()));
    expect(en).toContain("The agent tried 3 times, but the CSV column order is still wrong.");
    expect(en).toContain("Nothing went into the app; the work is kept.");
    expect(en).toMatch(/<fieldset[^>]*>.*<legend[^>]*>How should it go on\?<\/legend>.*type="radio"/s);
    // The title already asks it: the group's legend stays for screen readers only, not shown twice.
    expect(en).toMatch(/<fieldset[^>]*class="[^"]*\[&amp;&gt;legend\]:sr-only/);
    for (const s of ["Make a new plan", "Try again", "Close the request"]) expect(en).toContain(s);
    expect(id).toContain("Tidak ada yang masuk ke aplikasi; pekerjaannya disimpan.");
    expect(en).toContain("Plan first, then build.");
    for (const s of ["Same plan, tries reset.", "The work ends here."]) expect(en).not.toContain(s);
    expect(both(card(parked({ ways: ["resume", "close"], recommendation: { choice: "resume", because: "resumeRetry" } }))).en).not.toContain("Make a new plan");
    // A project that is not live only closes (parkedWays): the card offers no way the server would refuse.
    const closeOnly = both(card(parked({ ways: ["close"], recommendation: { choice: null, because: "personCall" } }))).en;
    expect(closeOnly).toContain("Close the request");
    for (const s of ["Make a new plan", "Try again"]) expect(closeOnly).not.toContain(s);
  });

  it("less text (PRD 0.57): the footer sentences sit behind an ⓘ How this is recorded; a parked card has none", () => {
    const g = both(card(g2())).en;
    expect(g).not.toContain("The decision stays in your name");
    expect(g).toContain('aria-label="About How this is recorded"');
    const p = both(card(parked())).en;
    expect(p).not.toContain("picked already");
    expect(p).not.toContain("How this is recorded");
  });

  it("the recommendation box: one line with the choice; why, what to still check and its source behind its i (U16); never on G1 or a question", async () => {
    const { en, id } = both(card(g2()));
    expect(en).toContain("AI suggests: Approve");
    expect(id).toContain("AI menyarankan: Setujui");
    const el = await mount(g2()), why = await behind(el, "Why this suggestion");
    for (const s of ["Automatic tests: passed.", "Still read what changed above", "From the checks above, not from the agent that did the work."]) { expect(why).toContain(s); expect(el.textContent).not.toContain(s); }
    expect(both(card(g1())).en).not.toContain('data-slot="recommendation"');
    expect(both(card({ variant: "question", request: "Monthly CSV", summary: "Which date format?", options: ["A", "B"], onDecide: none })).en).not.toContain('data-slot="recommendation"');
  });

  it("no recommendation says why, and then no choice is the solid primary", async () => {
    const out = both(card(g2({ recommendation: { choice: null, because: "highRisk" } }))).en;
    expect(out).toContain("No AI recommendation");
    expect(out).toContain("This change is high risk");
    const el = await mount(g2({ recommendation: { choice: null, because: "checksMissing" } }));
    expect(el.textContent).toContain("The checks are not available yet");
    expect(el.querySelector('[data-slot="recommendation"] button')).toBeNull(); // nothing suggested, so no "Why this suggestion"
    expect([...el.querySelectorAll("button")].some((b) => b.dataset.variant === "default")).toBe(false);
  });

  it("the recommended choice is the solid primary; Reject says its intent (caution)", async () => {
    const el = await mount(g2());
    expect(button(el, "Approve").dataset.variant).toBe("default");
    expect(button(el, "Ask for a fix").dataset.variant).toBe("secondary");
    expect(button(el, "Reject the work").dataset.variant).toBe("caution");
  });

  it("approve sends at once, recorded as following the recommendation", async () => {
    const onDecide = vi.fn();
    const el = await mount(g2({ onDecide }));
    expect(el.querySelector("textarea")).toBeNull();
    await act(async () => button(el, "Approve").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "approve", reason: "", followed: true });
  });

  it("the note appears only after picking change or reject, and is needed to reject", async () => {
    const onDecide = vi.fn();
    const el = await mount(g1({ onDecide }));
    expect(el.querySelector("textarea")).toBeNull();
    await act(async () => button(el, "Reject the request").click());
    expect(onDecide).not.toHaveBeenCalled();
    expect(el.querySelector("textarea")).not.toBeNull();
    expect(el.textContent).toContain("Needed to reject.");
    const send = button(el, "Send: Reject the request");
    expect(send.getAttribute("aria-disabled")).toBe("true");
    await act(async () => send.click());
    expect(onDecide).not.toHaveBeenCalled();
    await type(el, "Out of scope for this quarter.");
    await act(async () => button(el, "Send: Reject the request").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "reject", reason: "Out of scope for this quarter.", followed: false });
  });

  it("parked: the recommended way is picked already; Go on sends it; another pick is not following", async () => {
    const onDecide = vi.fn();
    const el = await mount(parked({ onDecide }));
    const picked = el.querySelector<HTMLInputElement>('input[type="radio"]:checked')!;
    expect(picked.value).toBe("replan");
    expect(el.textContent).toContain("AI suggests: Make a new plan");
    await act(async () => button(el, "Go on with this choice").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "replan", reason: "", followed: true });
    await act(async () => el.querySelector<HTMLInputElement>('input[value="resume"]')!.click());
    await act(async () => button(el, "Go on with this choice").click());
    expect(onDecide).toHaveBeenLastCalledWith({ choice: "resume", reason: "", followed: false });
  });

  it("Close the request confirms first, with its impact; only the confirm sends it (AGENTS §7)", async () => {
    const onDecide = vi.fn();
    const el = await mount(parked({ onDecide }));
    await act(async () => el.querySelector<HTMLInputElement>('input[value="close"]')!.click());
    await act(async () => button(el, "Go on with this choice").click());
    expect(onDecide).not.toHaveBeenCalled();
    for (let i = 0; i < 20 && !document.body.textContent?.includes("can't be reopened"); i++) await act(async () => new Promise((r) => setTimeout(r, 25)));
    expect(document.body.textContent).toContain("Nothing from this request goes into the app, and it can't be reopened.");
    const confirm = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Close the request" && b.closest('[role="dialog"], [role="alertdialog"]'))!;
    await act(async () => confirm.click());
    for (let i = 0; i < 10 && !onDecide.mock.calls.length; i++) await act(async () => new Promise((r) => setTimeout(r, 25)));
    expect(onDecide).toHaveBeenCalledWith({ choice: "close", reason: "", followed: false });
  });

  it("a run parked with its approved merge pending: it says so, and going on adds the approved work to the app", () => {
    const { en, id } = both(card(parked({ pendingMerge: true, happened: "ignored", recommendation: { choice: "resume", because: "resumeRetry" } })));
    expect(en).toMatch(/The final approval was given, but this worker couldn(&#x27;|')t apply it\./);
    expect(en).not.toContain("ignored");
    expect(en).toContain("Add to the app");
    expect(en).toContain("The work you approved goes into the app. No agent runs again.");
    expect(en).not.toContain("Same plan, tries reset.");
    expect(id).not.toMatch(/\{\w+\}/);
  });

  it("a request a person stopped (PRD 1.34): it goes on where it stopped, no new try and no limits reset, and a press sends the same decision", async () => {
    const onDecide = vi.fn(), stopped = parked({ goesOn: true, recommendation: null, happened: "Rina stopped this request.", cause: "The work was stopped on purpose; nothing failed. No reason given.", onDecide });
    const el = await mount(stopped);
    expect(el.querySelector('[data-slot="parked-facts"]')!.textContent).toBe("Rina stopped this request. The work was stopped on purpose; nothing failed. No reason given. Nothing went into the app; the work is kept.");
    await act(async () => el.querySelector<HTMLInputElement>('input[value="resume"]')!.click());
    expect(el.textContent).toContain("Go on where it stopped");
    expect(el.textContent).toContain("Same plan, same step.");
    expect(el.textContent).not.toMatch(/Try again|tries reset/);
    await act(async () => button(el, "Go on with this choice").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "resume", reason: "", followed: false });
    expect(both(card(stopped)).id).toContain("Lanjutkan dari tempatnya berhenti");
  });

  it("parked without a recommendation: nothing is picked, and Go on says why it waits", async () => {
    const el = await mount(parked({ recommendation: { choice: null, because: "personCall" } }));
    expect(el.querySelector('input[type="radio"]:checked')).toBeNull();
    expect(button(el, "Go on with this choice").getAttribute("aria-disabled")).toBe("true");
  });

  it("a viewer who may not decide sees every choice blocked with the reason, and nothing is sent", async () => {
    const onDecide = vi.fn();
    const el = await mount(g2({ blocked: "You sent this request. G2 must be decided by another Approver.", onDecide }));
    for (const b of ["Approve", "Ask for a fix", "Reject the work"]) expect(button(el, b).getAttribute("aria-disabled")).toBe("true");
    expect(el.querySelector('[data-slot="decision-blocked"]')?.textContent).toBe("You sent this request. G2 must be decided by another Approver.");
    await act(async () => button(el, "Approve").click());
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("a Member's own request they may not approve (PRD 1.18): read-only, one sentence instead of the choices", async () => {
    for (const p of [g1({ readOnly: true }), g2({ readOnly: true }), g3({ readOnly: true })]) {
      const el = await mount(p);
      expect(el.querySelector('[data-slot="decision-readonly"]')?.textContent).toBe("A Product Owner decides this request.");
      // The eyebrow does not say "Your decision" over a card that is not theirs to decide.
      expect(el.textContent).toContain("Waiting for a decision");
      expect(el.textContent).not.toContain("Your decision as");
      for (const b of ["Approve the plan", "Approve", "Put it live", "Reject the work"]) expect(button(el, b)).toBeUndefined();
      expect(el.querySelector('[data-slot="decision-blocked"]')).toBeNull();
      expect(el.querySelector("textarea")).toBeNull();
      await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = "";
    }
  });
  it("read-only in Indonesian too", async () => {
    const el = await mount(g1({ readOnly: true }), "id");
    expect(el.querySelector('[data-slot="decision-readonly"]')?.textContent).toBe("Product Owner yang memutuskan request ini.");
  });

  it("while a choice is sent it shows pending and a second press sends nothing; a failure stays in the card", async () => {
    const onDecide = vi.fn();
    const el = await mount(g1({ pending: "approve", error: "The run moved on. Reload and decide again.", onDecide }));
    expect(button(el, "Approve the plan").getAttribute("aria-busy")).toBe("true");
    await act(async () => button(el, "Approve the plan").click());
    expect(onDecide).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("The run moved on.");
  });

  it("the gate and the version or commit stay under Technical details", () => {
    const { en, id } = both(card(g2()));
    expect(en).toMatch(/<summary[^>]*>.*Technical details/s);
    expect(en.indexOf("Technical details")).toBeLessThan(en.indexOf("Final approval: commit a1b2c3d4e5f6"));
    expect(id).toContain("Detail teknis");
  });

  it("question with a suggestion (pesanan C2): the suggested option comes first as the main button with why; a person still presses it", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "question", request: "Monthly CSV", summary: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"],
      suggested: { option: "YYYY-MM-DD", why: "The report already sorts dates this way." }, onDecide });
    expect(el.querySelector('[data-slot="suggested"]')!.textContent).toBe("AI suggests: YYYY-MM-DD. The report already sorts dates this way.");
    const answers = [...el.querySelectorAll("button")].map((b) => b.textContent);
    expect(answers.indexOf("YYYY-MM-DD · AI suggests")).toBeLessThan(answers.indexOf("DD/MM/YYYY"));
    expect(onDecide).not.toHaveBeenCalled();
    await act(async () => button(el, "YYYY-MM-DD · AI suggests").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "answer", reason: "YYYY-MM-DD", followed: true });
  });
  it("question: each option answers in one press; a written answer goes with Send answer", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "question", request: "Monthly CSV", summary: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], onDecide }, "id");
    expect(el.textContent).toContain("Which date format?");
    expect(el.textContent).toContain("Pertanyaan dari AI");
    await act(async () => button(el, "YYYY-MM-DD").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "answer", reason: "YYYY-MM-DD", followed: false });
    await type(el, "Use the user's locale.");
    await act(async () => button(el, "Kirim jawaban").click());
    expect(onDecide).toHaveBeenLastCalledWith({ choice: "answer", reason: "Use the user's locale.", followed: false });
  });

  it("every control is reachable by keyboard: native buttons, radios, and a labelled text field", async () => {
    const el = await mount(g1());
    await act(async () => button(el, "Ask for changes").click());
    const area = el.querySelector("textarea")!;
    expect(el.querySelector(`label[for="${area.id}"]`)?.textContent).toContain("Your note");
    expect([...el.querySelectorAll("button, input")].every((b) => (b as HTMLElement).tabIndex >= 0)).toBe(true);
  });
});

describe("no Solo developer mark (PRD 0.78: every requester decides their own request)", () => {
  it("the card never says Solo developer", async () => {
    const el = await mount({ variant: "g2", role: "Tech Lead", request: "Add a farewell message.", onDecide: none });
    expect(el.querySelector('[data-slot="solo-mark"]')).toBeNull();
    expect(el.textContent).not.toMatch(/Solo developer/);
  });
});

describe("Q21: Next decision on the card", () => {
  it("a link to the next decision waiting for the viewer, in the header, named with its request; none without one", async () => {
    const el = await mount(g2({ next: { href: "/aidlc/requests/b#decision", title: "Export CSV" } }));
    const a = [...el.querySelectorAll("a")].find((x) => x.textContent?.includes("Next decision"))!;
    expect(a.getAttribute("href")).toBe("/aidlc/requests/b#decision");
    expect(a.getAttribute("aria-label")).toBe("Next decision: Export CSV");
    expect(a.closest("header")).not.toBeNull();
    await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = "";
    const none2 = await mount(g2());
    expect([...none2.querySelectorAll("a")].some((x) => x.textContent?.includes("Next decision"))).toBe(false);
  });
  it("in the viewer's language", async () => {
    const el = await mount(g2({ next: { href: "/aidlc/requests/b#decision", title: "Export CSV" } }), "id");
    expect([...el.querySelectorAll("a")].find((x) => x.getAttribute("href") === "/aidlc/requests/b#decision")?.textContent).toContain("Keputusan berikutnya");
  });
});

describe("Q22: one consequence line under each decision button (PRD 12.4 G2 card, mockup run-rapi)", () => {
  const lineOf = (el: HTMLElement, name: string) => {
    const b = button(el, name);
    const id = b.getAttribute("aria-describedby")?.split(" ").find((x) => el.querySelector(`[id="${x}"]`)?.hasAttribute("data-consequence"));
    return id ? el.querySelector(`[id="${id}"]`)!.textContent : null;
  };
  it("G2: approve, send back with the send-backs left, reject; each line is the button's description", async () => {
    const el = await mount(g2({ sendBacks: { used: 0, max: 2 } }));
    expect(lineOf(el, "Approve")).toBe("The change goes into the app.");
    expect(lineOf(el, "Ask for a fix")).toBe("The AI fixes what you name. 2 of 2 send-backs left.");
    expect(lineOf(el, "Reject the work")).toBe("The request ends. Nothing goes into the app.");
  });
  it("G2 with no send-back left says what sending back does then", async () => {
    const el = await mount(g2({ sendBacks: { used: 2, max: 2 } }));
    expect(lineOf(el, "Ask for a fix")).toBe("No send-backs left. Sending it back stops the work for a person to decide.");
  });
  it("G1: approve, ask for changes, reject", async () => {
    const el = await mount(g1());
    expect(lineOf(el, "Approve the plan")).toBe("The AI builds to this plan.");
    expect(lineOf(el, "Ask for changes")).toBe("The plan is rewritten with your note, then you check it again.");
    expect(lineOf(el, "Reject the request")).toBe("The request ends. Nothing is built.");
  });
  it("in the viewer's language", async () => {
    const el = await mount(g2({ sendBacks: { used: 1, max: 2 } }), "id");
    expect([...el.querySelectorAll("[data-consequence]")].map((x) => x.textContent)).toContain("AI memperbaiki yang Anda sebut. Sisa kirim balik 1 dari 2.");
  });
});
