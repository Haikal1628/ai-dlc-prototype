/**
 * AI-DLC: requests the developer sends, each run through the pipeline by simulated agents. Pure TypeScript, no React.
 * The store (store.tsx) keeps a World in this browser and calls tick() every second: an agent step finishes on its own
 * after its duration, a human step waits for the developer. Everything an agent "writes" (spec, plan, tests, metrics)
 * is derived here from what the developer typed, so each request shows its own content. No agent, repo or CI runs.
 *
 * Copy markup read by Rich (ui.tsx): `code`, **bold**, [[R01]] = an evidence chip.
 */

export const STAGES = ["validate", "clarify", "design", "g1", "build", "verify", "rework", "g2", "reworkPr", "staging", "g3", "canary", "healthy", "rollback", "rejected"] as const;
export type Stage = (typeof STAGES)[number];
export type Gate = "g1" | "g2" | "g3";
export type Risk = "High" | "Medium" | "Low";
export type Kind = "Fitur" | "Bug" | "Insiden";
export type Who = "AI" | "H" | "Sys" | "X";
export type Tone = "agent" | "gate" | "done" | "bad" | "neutral";

export interface LogEv { who: Who; title: string; text: string; at: number }
export interface Req {
  id: number;
  title: string;
  text: string;
  kind: Kind;
  risk: Risk;
  /** Why the intake check gave this risk: the words that decided it. */
  riskWhy: string;
  created: number;
  stage: Stage;
  /** When the current stage began (ms): an agent step ends DUR[stage] after it. */
  at: number;
  answers: Record<string, string>;
  specVer: number;
  prVer: number;
  pr: number | null;
  reworks: number;
  reason: Partial<Record<Gate, string>>;
  rejectGate: Gate | null;
  closed: boolean;
  g1chk: boolean[];
  /** The request this one came from (an incident opened by a rollback). */
  from: number | null;
  log: LogEv[];
}
export interface Draft { title: string; text: string }
export interface World { reqs: Req[]; next: number; draft: Draft | null }

export const ME = "Dimas";
export const ROLE = "Developer · pengaju + approver G1 · G2 · G3";
export const TITLE_MAX = 120;
export const TEXT_MAX = 2000;
/** The first issue number: the repo already has issues before the tool. */
const FIRST = 101;

export const emptyWorld = (): World => ({ reqs: [], next: FIRST, draft: null });

/** How long each agent step takes in this simulation (ms). Human steps have none: they wait. */
export const DUR: Partial<Record<Stage, number>> = {
  validate: 6000, design: 9000, build: 10000, verify: 8000, rework: 7000, reworkPr: 7000, staging: 5000, canary: 16000,
};
export const isAuto = (st: Stage) => DUR[st] != null;

// ---------------------------------------------------------------- reading what was typed

const HIGH = /\b(login|masuk|password|sandi|pin|otp|auth|biometric|face ?id|touch ?id|token|bayar|payment|pembayaran|transfer|saldo|uang|rekening|hapus|delete|izin|permission|hak akses|keamanan|security|enkripsi|data pribadi)\b/i;
const LOW = /\b(teks|text|copy|typo|warna|color|label|ikon|icon|tooltip|judul|ejaan|font|tampilan|spasi|margin)\b/i;
/** A bug says something is broken now; "fails 3 times" inside a feature's rule is not one. */
const BUG = /\b(bug|error|crash|rusak|tidak bisa|nggak bisa|gak bisa|perbaiki|fix|lambat|force close)\b/i;

export function classify(title: string, text: string): { kind: Kind; risk: Risk; riskWhy: string } {
  const all = `${title} ${text}`;
  const kind: Kind = BUG.test(all) ? "Bug" : "Fitur";
  const high = all.match(HIGH);
  if (high) return { kind, risk: "High", riskWhy: `menyentuh "${high[0].toLowerCase()}"` };
  const low = all.match(LOW);
  if (low) return { kind, risk: "Low", riskWhy: `hanya "${low[0].toLowerCase()}", tidak mengubah perilaku` };
  return { kind, risk: "Medium", riskWhy: "mengubah perilaku, tidak menyentuh akses atau uang" };
}
/** The sentences of the description: each one becomes a requirement (at most five). */
export function sentences(text: string): string[] {
  const out = text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim().replace(/[.!?]+$/, "")).filter((x) => x.length > 3);
  return (out.length ? out : [text.trim()]).slice(0, 5);
}
const lowerFirst = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const clip = (x: string, n: number) => (x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x);
/** A short stable hash (FNV-1a) for the spec, commit and release ids an agent would produce. */
export function hash(x: string, len = 7): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  let out = "";
  for (let i = 0; out.length < len; i++) { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + i; out += (h >>> 0).toString(16).padStart(8, "0"); }
  return out.slice(0, len);
}
export const flagName = (r: Req) => r.title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 3).join("_") || `req_${r.id}`;
export const specHash = (r: Req) => `${hash(`spec${r.id}v${r.specVer}${JSON.stringify(r.answers)}`, 4)}…${hash(`s${r.id}${r.specVer}`, 4)}`;
export const commit = (r: Req) => hash(`commit${r.id}v${r.prVer}`);
export const digest = (r: Req) => `sha256:${hash(`d${r.id}${r.prVer}`, 4)}…${hash(`e${r.id}${r.prVer}`, 4)}`;
export const slug = (r: Req) => `specs/${r.id}-${flagName(r).replace(/_/g, "-")}/`;
export const needsG3 = (r: Req) => r.risk === "High";
/** Which requests the simulation makes stumble, so both failure paths show up: decided by the number, not at random. */
export const flaky = (r: Req) => r.id % 2 === 0;
export const breaks = (r: Req) => r.id % 5 === 0;

// ---------------------------------------------------------------- grooming questions

export interface Question { id: string; text: string; options: string[]; blocking: boolean; why: string }
export function questions(r: Req): Question[] {
  if (r.kind === "Insiden") return [
    { id: "fix", text: "Bagaimana insiden ini ditangani?", options: ["Perbaiki lalu rilis ulang lewat alur yang sama", "Matikan fitur sampai ada keputusan", "Tutup: rollback sudah cukup"], blocking: true, why: "menentukan apakah agent mulai mengerjakan perbaikan" },
  ];
  const common: Question[] = [
    { id: "where", text: "Berlaku di mana?", options: ["Mobile dan web", "Mobile saja", "Web saja"], blocking: false, why: "default aman: ikuti tempat fitur yang disebut" },
    { id: "audit", text: "Perlu tercatat di audit log?", options: ["Ya", "Tidak"], blocking: false, why: "default aman: dicatat" },
  ];
  if (r.kind === "Bug") return [
    { id: "urgent", text: "Seberapa mendesak perbaikannya?", options: ["Ikut rilis berikutnya", "Hotfix hari ini", "Bisa menunggu"], blocking: true, why: "menentukan urutan dan jalur rilis" },
    ...common,
  ];
  return [
    { id: "who", text: "Siapa yang boleh memakai ini?", options: ["Semua pengguna yang login", "Hanya admin", "Peran tertentu, diatur admin"], blocking: true, why: "deskripsi tidak menyebut siapa penggunanya" },
    ...common,
  ];
}
export const answerOf = (r: Req, q: Question) => r.answers[q.id] ?? q.options[0]!;

// ---------------------------------------------------------------- progress

const ORDER = STAGES;
export function past(r: Req, k: Stage): boolean {
  const at: Stage = r.stage === "rejected" ? (r.rejectGate ?? "g1") : r.stage;
  return ORDER.indexOf(at) >= ORDER.indexOf(k);
}
export const approved = (r: Req) => ({ g1: past(r, "build"), g2: past(r, "staging"), g3: past(r, "canary") });
export const gateLabel = (g: Gate | null) => (g === "g2" ? "G2" : g === "g3" ? "G3" : "G1");
export const ref = (r: Req) => `#${r.id}`;

export const STATIONS: readonly { name: string; gate?: string }[] = [
  { name: "Request" }, { name: "Grooming" }, { name: "Spec + rencana", gate: "G1" }, { name: "Development" }, { name: "Test / QA", gate: "G2" }, { name: "Deploy", gate: "G3" },
];
export function stationOf(r: Req): number {
  if (r.stage === "rejected") return { g1: 2, g2: 4, g3: 5 }[r.rejectGate ?? "g1"];
  return ({ validate: 0, clarify: 1, design: 2, g1: 2, build: 3, reworkPr: 3, verify: 4, rework: 4, g2: 4, staging: 5, g3: 5, canary: 5, rollback: 5, healthy: 6 } as const)[r.stage];
}

/** [label, tone, where it is]. */
export function status(r: Req): [string, Tone, string] {
  switch (r.stage) {
    case "validate": return ["Running", "agent", "Request · cek intake"];
    case "clarify": return ["Needs input", "gate", "Grooming · menunggu jawaban Anda"];
    case "design": return ["Running", "agent", `Spec v${r.specVer} + rencana · disusun agent`];
    case "g1": return ["Approval required", "gate", `Spec v${r.specVer} + rencana · menunggu G1`];
    case "build": return ["Running", "agent", "Development"];
    case "verify": return ["Running", "agent", "Test / QA · berjalan"];
    case "rework": return ["Running", "agent", "Test / QA · rework otomatis"];
    case "g2": return ["Approval required", "gate", "Test / QA · menunggu G2"];
    case "reworkPr": return ["Running", "agent", "Development · rework dari G2"];
    case "staging": return ["Running", "agent", "Deploy · staging pipeline"];
    case "g3": return ["Approval required", "gate", "Deploy · menunggu G3"];
    case "canary": return ["Running", "agent", "Deploy · flag 5%"];
    case "healthy": return ["Delivered", "done", "Selesai · DONE"];
    case "rollback": return ["Rolled back", "bad", "Deploy · di-rollback otomatis"];
    case "rejected": return r.closed ? ["Closed", "neutral", "Ditutup tanpa dirilis"] : ["Rejected", "bad", `Ditolak di ${gateLabel(r.rejectGate)} · menunggu keputusan`];
  }
}
export const waiting = (r: Req) => ["clarify", "g1", "g2", "g3"].includes(r.stage) || (r.stage === "rejected" && !r.closed);
export const active = (r: Req) => !(r.stage === "healthy" || r.stage === "rollback" || (r.stage === "rejected" && r.closed));
export const waitingCount = (w: World) => w.reqs.filter(waiting).length;
/** Newest first. */
export const sorted = (w: World) => [...w.reqs].sort((a, b) => b.id - a.id);
export const find = (w: World, id: number) => w.reqs.find((r) => r.id === id) ?? null;

// ---------------------------------------------------------------- routes

export const PATHS = { overview: "/aidlc", inbox: "/aidlc/inbox", list: "/aidlc/requests", new: "/aidlc/requests/new" } as const;
export const href = {
  request: (id: number) => `/aidlc/requests/${id}`,
  gate: (id: number, g: Gate) => `/aidlc/requests/${id}/${g}`,
  release: (id: number) => `/aidlc/requests/${id}/release`,
};

/** What happens next on a request: [tone, text, button label, where]. */
export function nextStep(r: Req): [Tone, string, string, string] {
  const open = href.request(r.id);
  switch (r.stage) {
    case "validate": return ["agent", "Intake Agent memeriksa kelengkapan request, konteks repo, dan risiko, read-only. Bila ada gap blocking, run berhenti di sini.", "Lihat langkah kerja", open];
    case "clarify": return ["gate", `Analyst Agent menunggu ${questions(r).filter((q) => q.blocking).length} jawaban wajib sebelum spec bisa final. Pertanyaan lain memakai default aman, asumsinya dicatat di \`questions.md\`.`, "Jawab di Inbox", PATHS.inbox];
    case "design": return ["agent", `Analyst Agent menulis spec v${r.specVer} dari deskripsi dan jawaban Anda; Design Agent menyusun \`plan.md\` + \`tasks.md\`. Keduanya diajukan bersama ke G1.`, "Lihat langkah kerja", open];
    case "g1": return ["gate", `Spec v${r.specVer} + rencana menunggu G1 dari Anda. Build belum dimulai sebelum keduanya disetujui.`, "Tinjau & putuskan G1", href.gate(r.id, "g1")];
    case "build": return ["agent", `Coding Agent mengerjakan ${units(r)} unit, test ditulis lebih dulu dari AC. PR #${r.pr} dibuka ke \`main\`.`, "Lihat langkah kerja", open];
    case "verify": return ["agent", "Reviewer Agent (model berbeda) dan QA Agent memverifikasi setiap AC di preview env.", "Lihat hasil test", open];
    case "rework": return ["agent", `${failedTc(r)} gagal. Perbaikan otomatis ${r.reworks} dari 2 dikerahkan ke unit terdampak; QA menjalankan ulang test.`, "Lihat hasil test", open];
    case "g2": return ["gate", `QA selesai: ${testCount(r)}/${testCount(r)} lolos. Giliran Anda menyetujui merge PR #${r.pr} (G2).`, "Tinjau & putuskan G2", href.gate(r.id, "g2")];
    case "reworkPr": return ["agent", `Anda minta rework di G2. Coding Agent memperbaiki PR (v${r.prVer}); verifikasi diulang dan G2 butuh approval baru.`, "Lihat langkah kerja", open];
    case "staging": return ["agent", "Merge disetujui. Staging pipeline membangun dan menandatangani artefak rilis, lalu smoke test.", "Lihat langkah kerja", open];
    case "g3": return ["gate", "Staging lolos. Risk High, jadi rilis butuh persetujuan Anda (G3).", "Tinjau & putuskan G3", href.gate(r.id, "g3")];
    case "canary": return ["agent", "Flag 5% berjalan. SRE / Monitor Agent membaca metrik; pipeline me-rollback sendiri bila error > 2%.", "Pantau rilis", href.release(r.id)];
    case "healthy": return ["done", "Rilis bertahap dinilai sehat, naik 25% lalu 100%. Selesai · DONE. Monitoring tetap berjalan.", "Lihat rilis", href.release(r.id)];
    case "rollback": return ["bad", "Rilis bertahap dinilai tidak sehat; pipeline mematikan flag (auto-rollback). Issue insiden dibuka otomatis dan masuk cek intake.", "Lihat rilis", href.release(r.id)];
    case "rejected": return r.closed
      ? ["neutral", `Request ditutup tanpa dirilis. Alasan penolakan di ${gateLabel(r.rejectGate)} tercatat di issue dan audit log.`, "Buka request", open]
      : ["bad", `Anda menolak request ini di ${gateLabel(r.rejectGate)}. Semua agent berhenti. Ajukan ulang (cek intake ulang) atau tutup.`, "Putuskan", open];
  }
}

// ---------------------------------------------------------------- spec, plan, tests

export function specRows(r: Req): [string, string, string][] {
  const rows: [string, string, string][] = sentences(r.text).map((x, i) => [`FR-0${i + 1}`, x, `**AC-0${i + 1}** · Lolos bila terbukti lewat test: ${lowerFirst(x)}`]);
  const qs = questions(r);
  qs.forEach((q) => rows.push([`DEC-${q.id}`, `${q.text} ${answerOf(r, q)}`, r.answers[q.id] ? "Dijawab Anda saat klarifikasi" : "Default aman, dicatat di `questions.md`"]));
  return rows;
}
export const units = (r: Req) => sentences(r.text).length;
export const testCount = (r: Req) => units(r) * 4;
export function tasks(r: Req): [string, string, string, string, string][] {
  const rows: [string, string, string, string, string][] = sentences(r.text).map((x, i) => [`U-0${i + 1}`, clip(x, 70), i % 2 ? "Backend Agent" : "Frontend Agent", `FR-0${i + 1} · AC-0${i + 1}`, `TC-${String(i * 4 + 1).padStart(2, "0")}..TC-${String(i * 4 + 4).padStart(2, "0")}`]);
  rows.push(["QA", "Review independen + E2E di preview env", "Reviewer Agent + QA Agent", "semua AC", `TC-01..TC-${String(testCount(r)).padStart(2, "0")}`]);
  return rows;
}
const failedIdx = (r: Req) => r.id % units(r);
export const failedTc = (r: Req) => `TC-${String(failedIdx(r) * 4 + 2).padStart(2, "0")}`;

export type Verdict = "pending" | "pass" | "fail";
export function testRows(r: Req): [string, string, string, string, Verdict][] {
  const run = r.stage === "verify", fail = r.stage === "rework";
  return sentences(r.text).map((x, i) => {
    const bad = fail && i === failedIdx(r);
    const tc = bad ? failedTc(r) : `TC-${String(i * 4 + 1).padStart(2, "0")}`;
    return [tc, `AC-0${i + 1}`, clip(x, 60), run ? "berjalan…" : bad ? "Perilaku belum sesuai AC" : "Sesuai AC ✓", run ? "pending" : bad ? "fail" : "pass"];
  });
}
export function verdict(r: Req): [Tone, string, string] {
  const n = testCount(r);
  if (r.stage === "verify") return ["gate", "BELUM ADA", `QA Agent menjalankan TC-01..TC-${String(n).padStart(2, "0")} di preview env`];
  if (r.stage === "rework") return ["bad", "FAIL", `${failedTc(r)} gagal, rework otomatis ${r.reworks} dari 2 ke Coding Agent`];
  return ["done", "PASS", `${n}/${n} lolos · Reviewer Agent independen lolos`];
}

export const G1_CRITERIA: readonly [string, string][] = [
  ["Scope jelas", "Yang dibuat dan yang di luar scope sudah tertulis"],
  ["Kriteria terima bisa diuji", "Setiap requirement punya AC dan test"],
  ["Setiap tugas punya test", "Test ditulis sebelum kode"],
  ["Tidak menyentuh production", "Kerja di sandbox · merge lewat G2 · rilis lewat flag"],
];
export const g2Checks = (r: Req): [string, string][] => [
  ["Policy check", "Repo diizinkan · issue berlabel `agent-ok` · model dari approved list · tidak ada secret production"],
  ["CI", `build ✓ · lint ✓ · typecheck ✓ · unit ${testCount(r) * 2}/${testCount(r) * 2} ✓`],
  ["Reviewer Agent independen (model berbeda dari agent penulis)", r.prVer > 1 ? `Catatan Anda di G2 sudah diperbaiki di PR v${r.prVer} · diverifikasi ulang` : "Komentar minor sudah diperbaiki"],
  ["Test ditulis dulu, tidak diubah", "Test dibuat dari AC sebelum kode · tidak ada test lama diubah agar lolos"],
  ["E2E di preview env", `${testCount(r)}/${testCount(r)} · AC-01..AC-0${units(r)} punya bukti`],
  ["Security", "SAST ✓ · secret scan ✓ · dependency + license scan ✓"],
];
/** Lines changed per unit, the same every time for the same request. */
export const g2Diff = (r: Req): [string, string, string][] => [
  ...sentences(r.text).map((x, i): [string, string, string] => {
    const n = parseInt(hash(`${r.id}u${i}v${r.prVer}`, 4), 16);
    return [`U-0${i + 1} · ${clip(x, 40)}`, `+${40 + (n % 160)} −${n % 20}`, `FR-0${i + 1}`];
  }),
  ["Test baru dari AC", `+${testCount(r) * 12}`, `TC-01..TC-${String(testCount(r)).padStart(2, "0")}`],
  ["Test lama (protected)", "tidak diubah", "CODEOWNERS + hook"],
];
export const RELEASE_PLAN = (r: Req): [string, string][] => [
  ["Rilis bertahap", "5% pengguna, lalu 25% dan 100% bila sehat · rollback kapan pun bila ambang dilanggar"],
  ["Feature flag", `\`${flagName(r)}\` · mematikannya = rollback, tanpa deploy ulang`],
  ["Auto-rollback", "Aktif jika error rate > 2% atau crash > 1%"],
  ["Rollback plan", "Flag OFF: build tetap terpasang, fitur mati untuk semua pengguna"],
];
export function metrics(r: Req): [string, string, string, "ok" | "breach"][] {
  const bad = r.stage === "rollback", n = parseInt(hash(`m${r.id}`, 2), 16);
  return [
    ["Error rate", "< 2%", bad ? "3,8%" : `0,${(n % 6) + 2}%`, bad ? "breach" : "ok"],
    ["Crash rate", "< 1%", `0,${n % 3}%`, "ok"],
    ["Latensi p95", "≤ baseline + 10%", `+${n % 7}%`, "ok"],
  ];
}

export const EVIDENCE: Record<string, [string, string]> = {
  R01: ["Approval G1", "Persetujuan spec terikat hash spec.md"],
  R02: ["Plan & tasks", "plan.md + tasks.md yang ikut disetujui di G1"],
  R03: ["Diff vs AC", "Pemetaan perubahan kode ke acceptance criteria"],
  R04: ["Laporan CI", "Lint, unit test, build, per commit"],
  R05: ["Test report QA", "test-report.md"],
  R06: ["Review independen", "Review dari reviewer agent model berbeda"],
  R07: ["E2E report", "Hasil uji end-to-end"],
  R09: ["Approval G2", "Persetujuan merge terikat commit"],
  R10: ["Approval G3", "Persetujuan rilis terikat artefak rilis"],
  R11: ["Laporan rilis bertahap", "Metrik rilis + hasil kenaikan flag atau rollback"],
};

// ---------------------------------------------------------------- run graph

export type NodeState = "d" | "r" | "x" | "a" | "q" | "f";
export function nodeStates(r: Req): NodeState[] {
  const m: Record<Stage, string> = {
    validate: "drqqqqqqqqqqq", clarify: "ddrqqqqqqqqqq", design: "dddrqqqqqqqqq", g1: "ddddaqqqqqqqq", build: "dddddrrqqqqqq",
    verify: "dddddddrqqqqq", rework: "ddddddxfqqqqq", g2: "ddddddddaqqqq", reworkPr: "ddddddxqqqqqq", staging: "dddddddddrqqq",
    g3: "ddddddddddaqq", canary: "dddddddddddrq", healthy: "ddddddddddddr", rollback: "dddddddddddfr",
    rejected: r.rejectGate === "g2" ? "ddddddddfqqqq" : r.rejectGate === "g3" ? "dddddddddddfq" : "ddddfqqqqqqqq",
  };
  return m[r.stage].split("") as NodeState[];
}
export interface RunNode { label: string; title: string; note: string; gate?: boolean }
export function nodes(r: Req): RunNode[] {
  const u = units(r), fe = sentences(r.text).map((_, i) => i).filter((i) => i % 2 === 0), be = sentences(r.text).map((_, i) => i).filter((i) => i % 2 === 1);
  const list = (ix: number[]) => (ix.length ? ix.map((i) => `U-0${i + 1}`).join(" · ") : "tidak ada unit");
  return [
    { label: "Request", title: `Issue ${ref(r)}`, note: "label agent-ok" },
    { label: "Cek intake", title: "Intake Agent", note: "read-only" },
    { label: "Grooming", title: "Analyst Agent", note: `${questions(r).length} pertanyaan · ${questions(r).filter((q) => q.blocking).length} blocking` },
    { label: "Design & kontrak", title: "Design Agent", note: `plan.md · tasks.md · ${u} unit` },
    { label: "Setujui spec + rencana · G1", title: `Spec v${r.specVer}`, note: `plan + tasks · ${specHash(r)}`, gate: true },
    { label: "Frontend agent", title: list(fe), note: "test ditulis dulu" },
    { label: "Backend agent", title: list(be), note: "test ditulis dulu" },
    { label: "QA & reviewer independen", title: `TC-01..TC-${String(testCount(r)).padStart(2, "0")}`, note: "model berbeda" },
    { label: "Setujui merge · G2", title: r.pr ? `PR #${r.pr}` : "PR", note: r.pr ? commit(r) : "belum dibuka", gate: true },
    { label: "Staging pipeline", title: "Smoke test", note: "artefak ditandatangani" },
    { label: needsG3(r) ? "Setujui rilis · G3" : "Rilis · G3 tidak wajib", title: "Flag 5%", note: `flag ${flagName(r)}`, gate: needsG3(r) },
    { label: "Rilis bertahap", title: "5% → 25% → 100%", note: "auto-rollback siaga" },
    { label: "Monitoring", title: "SRE / Monitor Agent", note: "baca metrik · nilai sehat / tidak" },
  ];
}
export function nodeExtra(r: Req): Record<number, string> {
  switch (r.stage) {
    case "validate": return { 1: "kelengkapan · konteks repo · risiko" };
    case "clarify": return { 2: "menunggu jawaban Anda" };
    case "design": return { 2: `spec v${r.specVer} ditulis`, 3: "menyusun plan + tasks" };
    case "rework": return { 6: `perbaikan otomatis ${r.reworks}/2`, 7: `${failedTc(r)} gagal` };
    case "reworkPr": return { 6: `rework dari G2 · PR v${r.prVer}` };
    case "g2": return { 7: `${testCount(r)}/${testCount(r)} ✓` };
    case "canary": return { 12: "membaca metrik" };
    case "healthy": return { 12: "sehat · laporan rilis R11" };
    case "rollback": return { 11: "error 3,8% > 2% → di-rollback", 12: "tidak sehat → insiden dibuka" };
    case "rejected": return { [r.rejectGate === "g2" ? 8 : r.rejectGate === "g3" ? 10 : 4]: "ditolak · agent berhenti" };
  }
  return {};
}
export const doneCount = (r: Req) => nodeStates(r).filter((c) => c === "d").length;

export interface NodeDetail { who: string; role: string; human: boolean; input: string; evidence: string; next: string }
export function nodeDetail(r: Req, i: number): NodeDetail {
  const pr = r.pr ? `PR #${r.pr}` : "PR";
  const d: NodeDetail[] = [
    { who: ME, role: "Pengaju · manusia", human: true, input: `Judul + deskripsi: "${clip(r.title, 60)}"`, evidence: `\`request.md\` · issue \`${ref(r)}\` · label \`agent-ok\``, next: "Intake Agent memeriksa kelengkapan & risiko (read-only)" },
    { who: "Intake Agent", role: "Agent · read-only", human: false, input: "`request.md` + konteks repo", evidence: `\`validation.md\` · risk ${r.risk} (${r.riskWhy})`, next: "Analyst Agent grooming & pertanyaan klarifikasi" },
    { who: "Analyst Agent", role: "Agent · menulis spec", human: false, input: "`validation.md`", evidence: "`questions.md` · draft `spec.md`", next: "Design Agent menyusun plan.md + tasks.md" },
    { who: "Design Agent", role: "Agent · perencana", human: false, input: `Spec v${r.specVer}`, evidence: "[[R02]] · `plan.md` · `tasks.md`", next: "Anda menyetujui spec + plan + tasks di G1" },
    { who: ME, role: "Approver G1 · manusia", human: true, input: `Spec v${r.specVer} · \`spec:${specHash(r)}\``, evidence: "[[R01]] · [[R02]]", next: "Coding Agent per unit, Frontend & Backend paralel" },
    { who: "Coding Agent · Frontend", role: "Agent", human: false, input: "`tasks.md` + AC + `AGENTS.md`", evidence: "[[R03]] · [[R04]]", next: "Reviewer independen memeriksa diff" },
    { who: "Coding Agent · Backend", role: "Agent", human: false, input: "`tasks.md` + AC + `AGENTS.md`", evidence: "[[R03]] · [[R04]]", next: "QA Agent menjalankan test" },
    { who: "Reviewer + QA Agent", role: "Agent · model berbeda dari coder", human: false, input: `${pr} · diff vs AC`, evidence: "[[R05]] · [[R06]] · [[R07]]", next: "Anda memutuskan merge di G2" },
    { who: ME, role: "Approver G2 · manusia", human: true, input: `${pr} · commit \`${commit(r)}\``, evidence: "[[R09]] · terikat commit", next: "Staging pipeline" },
    { who: "Staging pipeline", role: "Sistem · CI", human: false, input: "`main` setelah merge", evidence: `Artefak \`${digest(r)}\` ditandatangani`, next: needsG3(r) ? "Anda menyetujui rilis di G3" : "Rilis bertahap langsung (risk bukan High)" },
    { who: needsG3(r) ? ME : "Pipeline", role: needsG3(r) ? "Approver G3 · manusia" : "Sistem · G3 hanya untuk risk High", human: needsG3(r), input: `Digest \`${digest(r)}\``, evidence: needsG3(r) ? "[[R10]]" : "policy check menggantikan gate", next: "Release Agent memicu rilis bertahap" },
    { who: "Release Agent", role: "Agent · hanya memicu pipeline", human: false, input: `Flag \`${flagName(r)}\``, evidence: "`release.md`", next: "SRE / Monitor Agent membaca metrik" },
    { who: "SRE / Monitor Agent", role: "Agent · baca metrik", human: false, input: "Error rate · crash rate · latensi", evidence: "[[R11]]", next: r.stage === "healthy" ? "Selesai · monitoring tetap berjalan" : "Selesai bila dinilai sehat" },
  ];
  return d[i]!;
}

// ---------------------------------------------------------------- the clock

const ev = (who: Who, title: string, text: string, at: number): LogEv => ({ who, title, text, at });
const enter = (r: Req, stage: Stage, at: number, ...log: LogEv[]): Req => ({ ...r, stage, at, log: [...r.log, ...log] });

/** One agent step finishing at `at`. Returns the request after it, and a new incident when a rollback opens one. */
function finish(r: Req, at: number, nextId: number): { r: Req; incident?: Req } {
  switch (r.stage) {
    case "validate":
      return { r: enter(r, "clarify", at,
        ev("AI", "Intake Agent · selesai", `Kelengkapan ✓ · konteks repo ✓ · jenis ${r.kind} · risk **${r.risk}** (${r.riskWhy})`, at),
        ev("AI", "Analyst Agent · grooming", `${questions(r).length} pertanyaan (${questions(r).filter((q) => q.blocking).length} blocking) · rekomendasi: lanjut`, at)) };
    case "design":
      return { r: enter(r, "g1", at, ev("AI", "Design Agent · rencana selesai", `Spec v${r.specVer} · \`plan.md\` · \`tasks.md\` · ${units(r)} unit · hash \`spec:${specHash(r)}\` · [[R02]]`, at)) };
    case "build":
      return { r: enter(r, "verify", at, ev("AI", "Coding Agent · selesai", `${units(r)} unit · PR #${r.pr} · commit \`${commit(r)}\` · [[R03]] [[R04]]`, at), ev("AI", "Reviewer Agent · review PR", "Model berbeda dari Coding Agent · komentar minor diperbaiki · [[R06]]", at)) };
    case "verify":
      if (flaky(r) && r.reworks === 0) return { r: { ...enter(r, "rework", at, ev("X", `QA Agent · ${failedTc(r)} gagal`, `Perilaku belum sesuai AC-0${failedIdx(r) + 1} · rework otomatis 1 dari 2`, at)), reworks: 1 } };
      return { r: enter(r, "g2", at, ev("AI", "QA Agent · verify lolos", `E2E ${testCount(r)}/${testCount(r)} di preview env · [[R05]] [[R07]]`, at)) };
    case "rework":
      return { r: enter(r, "verify", at, ev("AI", `Perbaikan otomatis ${r.reworks}/2 selesai`, "Hanya unit terdampak · test tidak diubah · QA menjalankan ulang", at)) };
    case "reworkPr":
      return { r: enter(r, "verify", at, ev("Sys", `PR v${r.prVer} · commit \`${commit(r)}\``, "Bukti lama dibatalkan · verifikasi diulang · G2 butuh approval baru", at)) };
    case "staging": {
      const smoke = ev("Sys", "Staging pipeline", `Build + smoke test ✓ · artefak \`${digest(r)}\` ditandatangani`, at);
      if (needsG3(r)) return { r: enter(r, "g3", at, smoke) };
      return { r: enter(r, "canary", at, smoke, ev("Sys", `G3 tidak wajib · risk ${r.risk}`, `Policy check menggantikan gate · flag \`${flagName(r)}\` 5%`, at)) };
    }
    case "canary": {
      if (!breaks(r)) return { r: enter(r, "healthy", at, ev("AI", "SRE / Monitor Agent · sehat", "Metrik dalam ambang · flag naik 25% lalu 100% oleh pipeline · DONE · [[R11]]", at)) };
      const incident: Req = {
        ...base(nextId, { title: `Insiden: ${clip(r.title, 90)}`, text: `Rilis ${ref(r)} di-rollback otomatis: error rate 3,8% melewati ambang 2% di kelompok flag ${flagName(r)}. Bukti rilis terlampir.` }, at),
        kind: "Insiden", risk: "High", riskWhy: "insiden produksi", from: r.id,
      };
      incident.log = [ev("Sys", `Issue insiden #${nextId} dibuka otomatis`, `Dari rollback ${ref(r)} · bukti rilis terlampir · masuk cek intake`, at)];
      return {
        r: enter(r, "rollback", at,
          ev("X", "SRE / Monitor Agent · tidak sehat", `Error rate 3,8% > 2% di kelompok flag \`${flagName(r)}\``, at),
          ev("Sys", "Auto-rollback · dijalankan pipeline", "Flag OFF · tanpa tindakan agent atau manusia · [[R11]]", at),
          ev("Sys", `Issue insiden #${nextId} dibuka`, "Masuk cek intake sebagai request baru", at)),
        incident,
      };
    }
    default: return { r };
  }
}

/** Every agent step whose time has come, oldest first; the same World back when nothing finished. */
export function tick(w: World, now: number): World {
  let changed = false, next = w.next;
  const born: Req[] = [];
  const reqs = w.reqs.map((r0) => {
    let r = r0;
    for (let guard = 0; guard < 20 && isAuto(r.stage) && now >= r.at + DUR[r.stage]!; guard++) {
      const out = finish(r, r.at + DUR[r.stage]!, next);
      if (out.incident) { born.push(out.incident); next++; }
      r = out.r;
      changed = true;
    }
    return r;
  });
  return changed ? { ...w, reqs: [...reqs, ...born], next } : w;
}
/** 0..1 of the current agent step; null for a human step. */
export function stepProgress(r: Req, now: number): number | null {
  const d = DUR[r.stage];
  return d == null ? null : Math.min(1, Math.max(0, (now - r.at) / d));
}

// ---------------------------------------------------------------- actions

export interface Outcome { world: World; flash: string; go: string; bad?: boolean }
const put = (w: World, r: Req): World => ({ ...w, reqs: w.reqs.map((x) => (x.id === r.id ? r : x)) });
const why = (reason: string) => reason.trim().slice(0, 160);

function base(id: number, d: Draft, now: number): Req {
  const c = classify(d.title, d.text);
  return {
    id, title: d.title.trim(), text: d.text.trim(), ...c, created: now, stage: "validate", at: now, answers: {}, specVer: 1, prVer: 1, pr: null, reworks: 0,
    reason: {}, rejectGate: null, closed: false, g1chk: G1_CRITERIA.map(() => false), from: null, log: [],
  };
}

export function requestErrors(d: Draft): Partial<Record<keyof Draft, string>> {
  const e: Partial<Record<keyof Draft, string>> = {};
  if (!d.title.trim()) e.title = "Tulis judul request: satu kalimat apa yang dibutuhkan.";
  else if (d.title.length > TITLE_MAX) e.title = `Judul maksimal ${TITLE_MAX} karakter.`;
  if (d.text.trim().length < 20) e.text = "Ceritakan kebutuhannya minimal satu kalimat (20 karakter): siapa, apa, dan kapan dianggap berhasil.";
  else if (d.text.length > TEXT_MAX) e.text = `Deskripsi maksimal ${TEXT_MAX} karakter.`;
  return e;
}
export function submitRequest(w: World, d: Draft, now: number): Outcome | null {
  if (Object.keys(requestErrors(d)).length) return null;
  const r = base(w.next, d, now);
  r.log = [
    ev("H", `${ME} · request diajukan`, `Issue \`${ref(r)}\` dibuka dari judul + deskripsi · label \`${r.kind.toLowerCase()}\``, now),
    ev("Sys", "Label `agent-ok`", "Izin agent menyentuh issue ini · Intake Agent mulai cek intake", now),
  ];
  return { world: { ...w, reqs: [...w.reqs, r], next: w.next + 1, draft: null }, flash: `Request terkirim sebagai issue ${ref(r)} · Intake Agent mulai cek intake`, go: href.request(r.id) };
}
export const saveDraft = (w: World, d: Draft): Outcome => {
  const draft = { title: d.title.slice(0, TITLE_MAX), text: d.text.slice(0, TEXT_MAX) };
  return { world: { ...w, draft }, flash: `Draft "${draft.title.trim() || "(tanpa judul)"}" disimpan di browser ini · belum jadi issue, belum dibaca agent`, go: PATHS.new };
};
export const dropDraft = (w: World): Outcome => ({ world: { ...w, draft: null }, flash: "Draft dihapus · belum pernah dikirim, tidak ada yang berubah", go: PATHS.new });

export function answer(w: World, id: number, picks: Record<string, string>, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "clarify") return null;
  const qs = questions(r);
  const answers: Record<string, string> = {};
  for (const q of qs) { const p = picks[q.id]; if (p && q.options.includes(p)) answers[q.id] = p; else if (q.blocking) return null; }
  if (r.kind === "Insiden" && answers.fix === qs[0]!.options[2]) {
    const closed = enter({ ...r, answers, rejectGate: "g1", closed: true }, "rejected", now, ev("H", `${ME} · tutup insiden`, "Rollback sudah cukup · tidak ada perbaikan", now));
    return { world: put(w, closed), flash: `${ref(r)} ditutup · rollback dianggap cukup`, go: href.request(id) };
  }
  const blocking = qs.filter((q) => q.blocking).map((q) => `**${answers[q.id]}**`).join(", ");
  const nr = enter({ ...r, answers }, "design", now, ev("H", `${ME} · jawab klarifikasi`, `Wajib: ${blocking} · lainnya ${qs.some((q) => !q.blocking && !answers[q.id]) ? "default aman" : "dijawab"} · tercatat di \`questions.md\``, now));
  return { world: put(w, nr), flash: `Jawaban ${ref(r)} diterima · Analyst Agent menulis spec, Design Agent menyusun rencana`, go: href.request(id) };
}
export function setChecks(w: World, id: number, g1chk: boolean[]): World {
  const r = find(w, id);
  return r ? put(w, { ...r, g1chk }) : w;
}
export function decideG1(w: World, id: number, d: "approve" | "change" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "g1") return null;
  const rs = { ...r.reason, g1: why(reason) }, note = rs.g1 ? ` · alasan: "${rs.g1}"` : "";
  if (d === "approve") {
    if (r.g1chk.some((c) => !c)) return null;
    const nr = enter({ ...r, reason: rs, pr: w.next }, "build", now,
      ev("H", `${ME} · setujui spec + rencana (G1)`, `Spec v${r.specVer} · hash \`spec:${specHash(r)}\`${note} · [[R01]]`, now),
      ev("AI", "Coding Agent · build", `${units(r)} unit paralel · test dari AC ditulis lebih dulu · PR #${w.next} dibuka`, now));
    return { world: { ...put(w, nr), next: w.next + 1 }, flash: `Spec v${r.specVer} ${ref(r)} disetujui (G1) · agent mulai membangun`, go: href.request(id) };
  }
  if (d === "change") {
    if (r.specVer >= 3) return null;
    const nr = enter({ ...r, reason: rs, specVer: r.specVer + 1, g1chk: G1_CRITERIA.map(() => false) }, "design", now,
      ev("H", `${ME} · minta perubahan di G1`, `Spec v${r.specVer} tidak disetujui${note} · approval tidak dipindah ke versi baru`, now));
    return { world: put(w, nr), flash: `Perubahan diminta · agent merevisi jadi spec v${r.specVer + 1}, G1 diulang`, go: href.request(id) };
  }
  return reject(w, r, "g1", rs, now);
}
export function decideG2(w: World, id: number, d: "approve" | "rework" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "g2") return null;
  const rs = { ...r.reason, g2: why(reason) }, note = rs.g2 ? ` · alasan: "${rs.g2}"` : "";
  if (d === "approve") {
    const nr = enter({ ...r, reason: rs }, "staging", now, ev("H", `${ME} · setujui merge (G2)`, `Merge PR #${r.pr} · commit \`${commit(r)}\`${note} · [[R09]]`, now));
    return { world: put(w, nr), flash: `Merge PR #${r.pr} disetujui (G2) · staging pipeline berjalan`, go: href.request(id) };
  }
  if (d === "rework") {
    if (r.prVer >= 3) return null;
    const nr = enter({ ...r, reason: rs, prVer: r.prVer + 1 }, "reworkPr", now, ev("H", `${ME} · minta rework di G2`, `PR v${r.prVer} tidak disetujui${note}`, now));
    return { world: put(w, nr), flash: `Rework diminta · Coding Agent memperbaiki PR jadi v${r.prVer + 1}`, go: href.request(id) };
  }
  return reject(w, r, "g2", rs, now);
}
export function decideG3(w: World, id: number, d: "approve" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "g3") return null;
  const rs = { ...r.reason, g3: why(reason) }, note = rs.g3 ? ` · alasan: "${rs.g3}"` : "";
  if (d === "approve") {
    const nr = enter({ ...r, reason: rs }, "canary", now, ev("H", `${ME} · setujui rilis (G3)`, `Flag \`${flagName(r)}\` 5% · digest \`${digest(r)}\`${note} · [[R10]]`, now));
    return { world: put(w, nr), flash: `Rilis ${ref(r)} disetujui (G3) · flag 5% · auto-rollback siaga`, go: href.release(id) };
  }
  return reject(w, r, "g3", rs, now);
}
function reject(w: World, r: Req, g: Gate, rs: Partial<Record<Gate, string>>, now: number): Outcome {
  const note = rs[g] ? `alasan: "${rs[g]}"` : "alasan tidak diisi";
  const nr = enter({ ...r, reason: rs, rejectGate: g }, "rejected", now, ev("H", `${ME} · menolak di ${gateLabel(g)}`, `${note} · semua agent berhenti`, now));
  return { world: put(w, nr), flash: `${ref(r)} ditolak di ${gateLabel(g)} · agent berhenti · Anda memutuskan langkah berikutnya`, go: href.request(r.id), bad: true };
}
export function reopen(w: World, id: number, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "rejected" || r.closed) return null;
  const nr = enter({ ...r, rejectGate: null, specVer: 1, prVer: 1, pr: null, reworks: 0, g1chk: G1_CRITERIA.map(() => false) }, "validate", now,
    ev("H", `${ME} · ajukan ulang`, "Cek intake dijalankan lagi dari awal · catatan penolakan tetap di issue", now));
  return { world: put(w, nr), flash: `${ref(r)} diajukan ulang · cek intake dari awal`, go: href.request(id) };
}
export function close(w: World, id: number, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "rejected" || r.closed) return null;
  const nr = { ...r, closed: true, log: [...r.log, ev("H", `${ME} · tutup request`, "Ditutup tanpa dirilis · alasan tercatat", now)] };
  return { world: put(w, nr), flash: `${ref(r)} ditutup tanpa dirilis`, go: href.request(id) };
}

// ---------------------------------------------------------------- storage

const STAGE_SET = new Set<string>(STAGES);
const str = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
function parseReq(x: unknown): Req | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Partial<Req>;
  if (!Number.isInteger(r.id) || !STAGE_SET.has(r.stage as string)) return null;
  const title = str(r.title, TITLE_MAX), text = str(r.text, TEXT_MAX);
  if (!title || !text) return null;
  const c = classify(title, text);
  const g = (v: unknown): Gate | null => (v === "g1" || v === "g2" || v === "g3" ? v : null);
  return {
    id: r.id!, title, text,
    kind: r.kind === "Bug" || r.kind === "Insiden" ? r.kind : "Fitur",
    risk: r.risk === "High" || r.risk === "Medium" || r.risk === "Low" ? r.risk : c.risk,
    riskWhy: str(r.riskWhy, 120) || c.riskWhy,
    created: num(r.created, 0), stage: r.stage as Stage, at: num(r.at, 0),
    answers: r.answers && typeof r.answers === "object" ? Object.fromEntries(Object.entries(r.answers).filter(([, v]) => typeof v === "string")) : {},
    specVer: num(r.specVer, 1), prVer: num(r.prVer, 1), pr: typeof r.pr === "number" ? r.pr : null, reworks: num(r.reworks, 0),
    reason: r.reason && typeof r.reason === "object" ? { ...r.reason } : {}, rejectGate: g(r.rejectGate), closed: r.closed === true,
    g1chk: G1_CRITERIA.map((_, i) => Array.isArray(r.g1chk) && r.g1chk[i] === true),
    from: typeof r.from === "number" ? r.from : null,
    log: Array.isArray(r.log) ? r.log.filter((e): e is LogEv => !!e && typeof e === "object" && typeof (e as LogEv).title === "string" && typeof (e as LogEv).at === "number") : [],
  };
}
/** A stored world from an older or foreign build loses what does not parse rather than being half-read. */
export function parseWorld(raw: unknown): World | null {
  if (!raw || typeof raw !== "object") return null;
  const w = raw as Partial<World>;
  if (!Array.isArray(w.reqs)) return null;
  const reqs = w.reqs.map(parseReq).filter((r): r is Req => r !== null);
  const draft = w.draft && typeof w.draft === "object" ? { title: str(w.draft.title, TITLE_MAX), text: str(w.draft.text, TEXT_MAX) } : null;
  return { reqs, next: Math.max(num(w.next, FIRST), ...reqs.map((r) => r.id + 1), ...reqs.map((r) => (r.pr ?? 0) + 1)), draft };
}

// ---------------------------------------------------------------- time

const FMT = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const clock = (at: number) => FMT.format(at).replace(/\./g, ":");
export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return "baru saja";
  if (s < 60) return `${s} detik lalu`;
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return clock(at);
}
