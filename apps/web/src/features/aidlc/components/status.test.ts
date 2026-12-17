import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { getT } from "../i18n";
import { ActorLabel, DataSourceLabel, PathBadge, PersonRoleChip, RiskBadge, RUN_STATUS_TONE, RunStatusChip, runStatusLegend, SourceMark } from "./status";
import { both, html } from "./render.test-util";

describe("run status chip and legend", () => {
  it("each of the five statuses has its own tone; parked is never the waiting tone (PRD §12.7)", () => {
    const tones = Object.values(RUN_STATUS_TONE);
    expect(new Set(tones).size).toBe(5);
    expect(RUN_STATUS_TONE.parked).not.toBe(RUN_STATUS_TONE.waiting);
  });
  it("the chip says the status in words, in the viewer's language", () => {
    const { en, id } = both(h(RunStatusChip, { kind: "parked" }));
    expect(en).toContain("Parked");
    expect(id).toContain("Diparkir");
  });
  it("the legend lists all five with a description, for Panel legend", () => {
    const items = runStatusLegend(getT("id"));
    expect(items).toHaveLength(5);
    expect(items.every((i) => i.description && i.label)).toBe(true);
    expect(items.map((i) => i.label)).toContain("Menunggu manusia");
  });
});

describe("badges and labels", () => {
  it("path and risk say their value in words", () => {
    expect(both(h(PathBadge, { path: "light" })).id).toContain("Jalur ringan");
    expect(html(h(RiskBadge, { risk: "High" }))).toContain("High risk");
  });
  it("the data source label is always text, with what it means as a description", () => {
    const { en, id } = both(h(DataSourceLabel, { source: "recorded" }));
    expect(en).toContain("Recorded run");
    expect(en).toContain('data-source="recorded"');
    expect(id).toContain("Run rekaman");
    expect(html(h(DataSourceLabel, { source: "simulation" }))).toContain("costs are illustrative");
  });
  it("the data source label is a dot and grey text, never an outlined chip (decision 33, no badges in headers)", () => {
    const sim = html(h(DataSourceLabel, { source: "simulation" }));
    const cls = /data-slot="data-source"[^>]*class="([^"]*)"/.exec(sim)?.[1] ?? "";
    expect(cls).not.toMatch(/\b(border|rounded-sm|px-1\.5)\b/);
    expect(cls).toContain("text-fg-2");
    expect(sim).toMatch(/<span aria-hidden="true" class="[^"]*size-2 rounded-full bg-fg-4/);
    expect(html(h(DataSourceLabel, { source: "live" }))).toMatch(/size-2 rounded-full bg-primary/);
  });
  it("the source mark tells system evidence from agent text (TR rules)", () => {
    expect(html(h(SourceMark, { kind: "system" }))).toContain("Verified by system");
    expect(both(h(SourceMark, { kind: "agent" })).id).toContain("Penjelasan agent");
  });
  it("an actor label names the job and the kind (person, agent, system); a person's name goes first", () => {
    const agent = both(h(ActorLabel, { actor: "Planner" }));
    expect(agent.en).toContain("System Analyst");
    expect(agent.en).toContain('data-kind="agent"');
    expect(agent.id).toContain("Analis Sistem");
    const person = html(h(ActorLabel, { actor: "Approver", person: "Dimas Prakoso" }));
    expect(person).toMatch(/Dimas Prakoso.*Tech Lead/);
    expect(person).toContain('data-kind="person"');
    expect(html(h(ActorLabel, { actor: "CI" }))).toContain('data-kind="system"');
    // The kind icon says "system" (design, less text): the shown name drops its "(system)", screen readers still hear it once.
    const ci = both(h(ActorLabel, { actor: "Orchestrator" }));
    expect(ci.en).toMatch(/>Orchestrator<\/span>/);
    expect(ci.en).not.toContain("Orchestrator (system)");
    expect(ci.id).not.toContain("Orchestrator (sistem)");
    expect(ci.en).toContain('<span class="sr-only">(System)</span>');
  });
  it("a person and role chip shows the avatar, the name and the role's job name", () => {
    const out = both(h(PersonRoleChip, { name: "Rina Saputri", seed: "rina.saputri", role: "Admin" }));
    expect(out.en).toContain('data-slot="avatar"');
    expect(out.en).toMatch(/Rina Saputri.*Project Admin/);
    expect(out.id).toContain("Admin Proyek");
  });
});
