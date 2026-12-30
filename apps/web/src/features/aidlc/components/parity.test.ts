import { createElement as h, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { ACTOR_NAMES } from "@starterkit/shared/aidlc/names";
import type { Step } from "@starterkit/shared/aidlc/run";
import { en } from "../i18n/en";
import { id } from "../i18n/id";
import { ActorLabel, DataSourceLabel, PathBadge, PersonRoleChip, RiskBadge, RunStatusChip, SourceMark } from "./status";
import { StatusLine } from "./status-line";
import { FailureCard } from "./failure-card";
import { RunStepper } from "./run-stepper";
import { DecisionCard } from "./decision-card";
import { EvidenceBundle } from "./evidence";
import { ActivityRow, NeedsActionCard, ProjectCard } from "./cards";
import { HomeTiles } from "./home-tiles";
import { KillSwitchBanner, NarrowBanner } from "./banners";
import { html } from "./render.test-util";
import { KEPT } from "../i18n/glossary";

/**
 * No part falls back to an English default (design, W1.0 review): every part rendered in Indonesian with props that
 * carry no English must show no English catalog value. Only values that differ between the languages count (a job
 * name or "G1" is the same in both), matched as whole words, placeholders cut out. A word the Indonesian catalog itself
 * keeps on purpose (KEPT) is a term of both, not English left behind.
 */
/** "Detail" is an Indonesian word too ("Detail teknis"): the English "Detail: {detail}" can't be told from it. A commit is a commit in both ("commit {v}"). */
const SAME_WORD = new Set(["Detail", "commit"]);
const fragments = [
  ...(Object.keys(en) as (keyof typeof en)[]).filter((k) => en[k] !== id[k]).flatMap((k) => en[k].split(/\{\w+\}/)),
  ...Object.values(ACTOR_NAMES).filter((n) => n.en !== n.id).map((n) => n.en),
].map((f) => f.trim().replace(/^[^\w]+|[^\w]+$/g, "")).filter((f) => f.length >= 3);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (f: string) => new RegExp(`(^|[^\\w])${esc(f)}([^\\w]|$)`);
const english = (out: string) => {
  const text = out.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return [...new Set(fragments.filter((f) => !KEPT.has(f) && !SAME_WORD.has(f) && word(f).test(text)))];
};

const steps: Step[] = (["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"] as const)
  .map((key, i) => ({ key, label: "x", actor: "Orchestrator", state: i < 5 ? "done" : i === 5 ? "current" : "todo" }));
const limits = { ci: { used: 1, max: 2 }, rework: { used: 2, max: 2 }, replan: { used: 0, max: 1 } };
const kartu = { what: "Tes gagal terus di CI.", cause: "Dua putaran gagal.", causedBy: "agent" as const, impact: "Tidak ada yang di-merge.", attempts: "Habis.", next: "Approver memutuskan." };
const none = () => {};
const PARTS: [string, ReactNode][] = [
  ["status chips", (["working", "waiting", "parked", "done", "rejected"] as const).map((k) => h(RunStatusChip, { key: k, kind: k }))],
  ["badges", [h(PathBadge, { key: 1, path: "light" }), h(PathBadge, { key: 2, path: "full" }), h(RiskBadge, { key: 3, risk: "High" }), h(RiskBadge, { key: 4, risk: "Medium" }), h(RiskBadge, { key: 5, risk: "Low" })]],
  ["source labels", (["live", "recorded", "sample"] as const).map((s) => h(DataSourceLabel, { key: s, source: s }))],
  ["source marks", [h(SourceMark, { key: 1, kind: "system" }), h(SourceMark, { key: 2, kind: "agent" })]],
  ["actors", [h(ActorLabel, { key: 1, actor: "Planner" }), h(ActorLabel, { key: 2, actor: "Admin", person: "Rina Saputri" }), h(PersonRoleChip, { key: 3, name: "Rina Saputri", role: "Admin" })]],
  ["status line", h(StatusLine, { text: "Menunggu.", at: 0, now: 3 * 3_600_000 })],
  ["failure card", h(FailureCard, { card: kartu })],
  ["stepper", h(RunStepper, { steps, limits })],
  ["stepper light", h(RunStepper, { steps: steps.map((s) => (s.key === "planning" || s.key === "g1" ? { ...s, state: "skipped" as const } : s)), limits })],
  ["stepper stopped", h(RunStepper, { steps: steps.map((s) => (s.state === "current" ? { ...s, state: "stopped" as const } : s)), limits })],
  ["stepper mini", h(RunStepper, { steps, limits, mini: true })],
  ["decision g1", h(DecisionCard, { variant: "g1", role: "Product Owner", request: "Ekspor laporan.", plan: { build: "Tombol ekspor.", criteria: ["File terunduh"], notIncluded: [] }, bound: "b".repeat(64), onDecide: none })],
  ["decision g2", h(DecisionCard, { variant: "g2", role: "Tech Lead", request: "Perbaiki tanggal.", change: { before: "a", after: "b" }, checks: [{ label: "Tes", ok: true }], cost: { usd: 0.07 }, recommendation: { choice: "approve", because: "allChecks" }, bound: "a1b2c3d", onDecide: none })],
  ["decision g2 no recommendation", h(DecisionCard, { variant: "g2", role: "Tech Lead", request: "Perbaiki tanggal.", recommendation: { choice: null, because: "checksMissing" }, bound: "a1b2c3d", onDecide: none })],
  ["decision question", h(DecisionCard, { variant: "question", request: "Ekspor.", summary: "Format tanggal?", options: ["A", "B"], onDecide: none })],
  ["decision parked", h(DecisionCard, { variant: "parked", role: "Tech Lead", request: "Ekspor.", happened: "Batas habis.", ways: ["replan", "resume", "close"], recommendation: { choice: "replan", because: "replanFresh" }, onDecide: none })],
  ["decision blocked", h(DecisionCard, { variant: "g2", role: "Tech Lead", request: "Perbaiki tanggal.", bound: "a1b2c3d", blocked: "Anda pengirim request ini.", onDecide: none })],
  ["decision pending", h(DecisionCard, { variant: "g1", role: "Product Owner", request: "Ekspor.", bound: "b".repeat(64), pending: "approve", error: "Gagal.", onDecide: none })],
  ["evidence", h(EvidenceBundle, { items: (["baseline", "ci", "tests", "diff", "qa", "safety", "cost", "comment"] as const).map((key, i) => ({ key, ok: i !== 5, text: "isi" })) })],
  ["project card", [h(ProjectCard, { key: 1, href: "#", name: "Aplikasi tugas", source: "live", waiting: 2, working: 1, killed: true })]],
  ["needs action", (["g1", "g2", "question", "parked"] as const).map((g) => h(NeedsActionCard, { key: g, href: "#", number: 3, title: "Tanggal", project: "Aplikasi tugas", gate: g, waitedMs: 3 * 3_600_000 }))],
  ["activity", h("ul", null, h(ActivityRow, { actor: "QA", title: "Lulus", text: "", at: 0, now: 600_000, isNew: true }))],
  ["home tiles", h(HomeTiles, { waitingForYou: 2, working: 3, spentTodayUsd: 1.84 })],
  ["banners", [h(KillSwitchBanner, { key: 1, by: "Ana Kusuma", reason: "Perlu rencana pemulihan." }), h(NarrowBanner, { key: 2 })]],
];

describe("Indonesian parity: no part shows an English default", () => {
  it.each(PARTS)("%s", (_, node) => {
    expect(english(html(node, "id"))).toEqual([]);
  });

  it("the check itself catches an English word (fixture)", () => {
    expect(english("<p>Menunggu, Try again sekarang</p>")).toEqual(["Try again"]);
    expect(english("<p>Software Engineer, G1</p>")).toEqual([]);
    const found = english("<p>Triage, Kill switch aktif, Why the request stopped</p>");
    expect(found).toContain("Why the request stopped");
    expect(found.filter((f) => KEPT.has(f))).toEqual([]);
  });
  it("each kept term is one the Indonesian catalog uses", () => {
    for (const k of KEPT) expect(Object.values(id).some((v) => word(k).test(v)), k).toBe(true);
  });
});
