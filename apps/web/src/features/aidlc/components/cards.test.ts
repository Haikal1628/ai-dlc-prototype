import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { ActivityRow, NeedsActionCard, ProjectCard } from "./cards";
import { HomeTiles } from "./home-tiles";
import { EvidenceBundle, type EvidenceItem } from "./evidence";
import { both, html } from "./render.test-util";

describe("project card", () => {
  it("a link to the project with its name, source, and counts in words; the kill switch shows", () => {
    const { en, id } = both(h(ProjectCard, { href: "/aidlc/p/1", name: "Tasks app", source: "simulation", waiting: 2, working: 1, killed: false }));
    expect(en).toMatch(/<a [^>]*href="\/aidlc\/p\/1"/);
    expect(en).toContain("Tasks app");
    // Curated bar (PRD 0.55): one word for the simulated source everywhere, "Practice" ("Latihan").
    expect(en).toContain("Practice");
    expect(en).not.toContain("Simulation");
    expect(id).toContain("Latihan");
    expect(en).toContain("2 waiting for a person");
    expect(id).toContain("2 menunggu manusia");
    expect(html(h(ProjectCard, { href: "/x", name: "y", source: "live", waiting: 0, working: 0, killed: true }))).toContain("Kill switch is on");
  });
  it("less text (PRD 0.57): counts are a person and an agent icon with the number, the words for screen readers", () => {
    const en = html(h(ProjectCard, { href: "/x", name: "y", waiting: 2, working: 0, killed: false }));
    expect(en).not.toContain("·");
    expect(en).toContain('<span class="sr-only">2 waiting for a person</span>');
    expect(en).toMatch(/<span aria-hidden="true"[^>]*>2<\/span>/);
    // Design review of cf3c528: a 0 shows as 0, so Home's cards line up whatever their counts.
    expect(en).toContain('<span class="sr-only">0 with an agent</span>');
    const idle = html(h(ProjectCard, { href: "/x", name: "y", waiting: 0, working: 0, killed: false }));
    expect(idle.match(/data-slot="meta-item"/g)).toHaveLength(2);
  });

  it("over today's daily cap is a status on the card, in words; the run keeps going (Alvien's ruling, 2026-12-17)", () => {
    const over = both(h(ProjectCard, { href: "/x", name: "y", source: "live", waiting: 0, working: 1, killed: false, overDayCap: true }));
    expect(over.en).toContain("Over today&#x27;s daily cap");
    expect(over.en).toMatch(/<span aria-hidden="true"[^>]*>Over cap<\/span>/);
    expect(over.id).toContain("Melewati batas harian hari ini");
    expect(html(h(ProjectCard, { href: "/x", name: "y", source: "live", waiting: 0, working: 1, killed: false }))).not.toContain("daily cap");
  });
});

describe("home tiles", () => {
  it("spent today says when it is over a daily cap, and that runs keep going", () => {
    const over = both(h(HomeTiles, { waitingForYou: 0, working: 1, spentTodayUsd: 12.5, overDayCap: true }));
    expect(over.en).toContain("Over a daily cap. Runs keep going.");
    expect(over.id).toContain("Melewati batas harian. Run tetap berjalan.");
    expect(html(h(HomeTiles, { waitingForYou: 0, working: 1, spentTodayUsd: 1 }))).not.toContain("daily cap");
  });
});

describe("needs-your-action card", () => {
  it("names the run, the gate and the project, links to the decision, says how long it has waited", () => {
    const out = both(h(NeedsActionCard, { href: "/aidlc/runs/3", number: 3, title: "Add a due date", project: "Tasks app", gate: "g2", waitedMs: 2 * 3_600_000 }));
    expect(out.en).toMatch(/<a [^>]*href="\/aidlc\/runs\/3"/);
    // Less text (PRD 0.57): no run number; a dot and the gate word, a folder and the project, a clock and "2 h".
    expect(out.en).not.toContain("#3");
    expect(out.en).not.toContain("·");
    expect(out.en).toMatch(/<span aria-hidden="true"[^>]*>2 h<\/span>/);
    expect(out.en).toMatch(/<span aria-hidden="true"[^>]*>Tasks app<\/span>/);
    expect(out.en).toContain("Add a due date");
    // Plain words for what waits (Alvien, 2026-12-17), not the gate's name.
    expect(out.en).toContain("Finished work to check");
    expect(out.id).toContain("Hasil kerja menunggu dicek");
    expect(out.en).toContain("waiting 2 h");
    expect(out.id).toContain("menunggu 2 jam");
  });
});

describe("activity row", () => {
  it("who, what, when; a row since the last visit is marked in words, not colour alone", () => {
    const list = both(h("ul", null, h(ActivityRow, { actor: "Orchestrator", title: "Task list updated", text: "", tasks: { done: 3, total: 5 }, at: 0, now: 600_000 })));
    expect(list.en).toMatch(/Task list updated[\s\S]*<span class="text-caption text-fg-3 tabular">3 of 5 done<\/span>/);
    expect(list.id).toContain("3 dari 5 selesai");
    const row = both(h("ul", null, h(ActivityRow, { actor: "Builder", title: "Code written", text: "3 files changed.", at: 0, now: 600_000, isNew: true })));
    expect(row.en).toContain("Software Engineer");
    expect(row.en).toContain("Code written");
    expect(row.en).toContain("10 min ago");
    // Less text (PRD 0.57): new is an accent dot with "New" for screen readers; the actor kind an icon with sr-only words.
    expect(row.en).not.toContain("New since your last visit");
    expect(row.en).toMatch(/<span class="sr-only">New<\/span>/);
    expect(row.id).toMatch(/<span class="sr-only">Baru<\/span>/);
    expect(row.en).toMatch(/<svg[^>]*aria-hidden="true"[\s\S]*<span class="sr-only">\(Agent\)<\/span>/);
    expect(row.en).not.toContain('text-caption text-fg-3">(Agent)');
    expect(html(h("ul", null, h(ActivityRow, { actor: "CI", title: "CI passed", text: "", at: 0, now: 20_000 })))).toContain(">now<");
    expect(html(h("ul", null, h(ActivityRow, { actor: "CI", title: "CI passed", text: "", at: 0, now: 0 })))).not.toContain("New since");
  });
  it("a known title in the viewer's language with Show original; an unknown one as recorded, no toggle", () => {
    const known = both(h("ul", null, h(ActivityRow, { actor: "CI", title: "CI failed (1/2)", text: "", at: 0, now: 0 })));
    expect(known.id).toContain("CI gagal (1/2)");
    expect(known.id).toContain("Lihat teks asli");
    expect(known.en).toContain("CI failed (1/2)");
    expect(known.en).not.toContain("<button");
    const unknown = html(h("ul", null, h(ActivityRow, { actor: "Builder", title: "Code written", text: "", at: 0, now: 0 })), "id");
    expect(unknown).toContain("Code written");
    expect(unknown).not.toContain("<button");
  });
});

describe("G2 evidence bundle", () => {
  const items: EvidenceItem[] = [
    { key: "baseline", ok: true, text: "Goal Baseline v1" },
    { key: "ci", ok: true, text: "Lint, build, tests passed in 1 round" },
    { key: "tests", ok: true, text: "4 acceptance tests, locked, unchanged" },
    { key: "diff", ok: true, text: "3 files, no test changed" },
    { key: "qa", ok: true, text: "PASS on every criterion" },
    { key: "safety", ok: false, text: "Kill switch is on" },
    { key: "cost", ok: true, text: "$0.41, 6 min" },
    { key: "comment", ok: true, text: "The fix changes the formatter only." },
  ];
  it("the eight items in the fixed read order, each with its check, a failing one said in words, the agent comment last and folded", () => {
    const { en, id } = both(h(EvidenceBundle, { items: [...items].reverse() }));
    // Plain words first, the technical name in brackets (Alvien, 2026-12-17).
    const order = ["The agreed plan (Goal Baseline)", "Automatic checks (CI)", "Tests of what was asked", "What changed in the code", "The QA agent&#x27;s review (verdict)", "Safety checks", "Cost and time", "AI comment"];
    const at = order.map((o) => en.indexOf(o));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(en).toContain("Not met");
    expect(en.indexOf("Agent explanation")).toBeGreaterThan(en.indexOf("Cost and time"));
    expect(en).toMatch(/<details[^>]*>.*AI comment/s);
    expect((en.match(/Verified by system/g) ?? []).length).toBe(7);
    expect(id).toContain("Pemeriksaan otomatis (CI)");
  });
});
