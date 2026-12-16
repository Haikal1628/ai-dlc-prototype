/**
 * AI-DLC: requests a developer or the PM sends, each run through the pipeline by simulated agents. Pure TypeScript, no React.
 * The store (store.tsx) keeps a World in this browser and calls tick() every second: an agent step finishes on its own
 * after its duration, a human step waits for a person. Everything an agent "writes" (spec, plan, tests)
 * is derived here from what was typed, so each request shows its own content. No agent, repo or CI runs.
 *
 * Scope of the PoC: a request ends at a verified PR the other person approved at G2. Merge is done by a person on
 * GitHub; staging, release and monitoring are outside the PoC. One agent writes code; intake is a system check.
 * The one who sent a request never decides its gates (DECISIONS Q5).
 *
 * Copy markup read by Rich (ui.tsx): `code`, **bold**, [[R01]] = an evidence chip.
 */

export const STAGES = ["validate", "clarify", "design", "g1", "build", "verify", "rework", "g2", "reworkPr", "verified", "rejected"] as const;
export type Stage = (typeof STAGES)[number];
export type Gate = "g1" | "g2";
export type Risk = "High" | "Medium" | "Low";
export type Kind = "Fitur" | "Bug";
export type Who = "AI" | "H" | "Sys" | "X";
export type Tone = "agent" | "gate" | "done" | "bad" | "neutral";
export type Person = "Dimas" | "Rina";

export interface LogEv { who: Who; title: string; text: string; at: number }
export interface Req {
  id: number;
  title: string;
  text: string;
  kind: Kind;
  risk: Risk;
  /** Why the intake check gave this risk: the words that decided it. */
  riskWhy: string;
  /** Who sent it: never the one who decides its gates. */
  asker: Person;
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
  log: LogEv[];
}
export interface Draft { title: string; text: string }
/** `viewer`: the person using the app in this browser, picked in the account menu (no sign-in in the prototype). */
export interface World { reqs: Req[]; next: number; draft: Draft | null; viewer: Person }

/** The two people of the team (DECISIONS Q5): fictional names, the same as the HTML prototype. */
export const PEOPLE: Record<Person, string> = { Dimas: "Developer", Rina: "PM" };
export const PERSONS = Object.keys(PEOPLE) as Person[];
export const personLabel = (p: Person) => `${p} (${PEOPLE[p]})`;
export const TITLE_MAX = 120;
export const TEXT_MAX = 2000;
/** The first issue number: the repo already has issues before the tool. */
const FIRST = 101;

export const emptyWorld = (): World => ({ reqs: [], next: FIRST, draft: null, viewer: "Dimas" });
export const setViewer = (w: World, viewer: Person): World => (w.viewer === viewer ? w : { ...w, viewer });

/** How long each agent step takes in this simulation (ms). Human steps have none: they wait. */
export const DUR: Partial<Record<Stage, number>> = {
  validate: 6000, design: 9000, build: 10000, verify: 8000, rework: 7000, reworkPr: 7000,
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
/** A short stable hash (FNV-1a) for the spec and commit ids an agent would produce. */
export function hash(x: string, len = 7): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  let out = "";
  for (let i = 0; out.length < len; i++) { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + i; out += (h >>> 0).toString(16).padStart(8, "0"); }
  return out.slice(0, len);
}
const words = (r: Req) => r.title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 3).join("-") || `req-${r.id}`;
export const specHash = (r: Req) => `${hash(`spec${r.id}v${r.specVer}${JSON.stringify(r.answers)}`, 4)}…${hash(`s${r.id}${r.specVer}`, 4)}`;
export const commit = (r: Req) => hash(`commit${r.id}v${r.prVer}`);
export const slug = (r: Req) => `specs/${r.id}-${words(r)}/`;
/** Which requests the simulation makes stumble at QA, so the rework path shows up: decided by the number, not at random. */
export const flaky = (r: Req) => r.id % 2 === 0;

// ---------------------------------------------------------------- who decides

/** The other person: the one who sent a request never decides its gates (DECISIONS Q5). */
export const approverOf = (r: Req): Person => (r.asker === "Dimas" ? "Rina" : "Dimas");
/**
 * Why G2 cannot be approved yet, or null. A High risk request from the developer leaves only the PM, who may not be able
 * to judge code; DECISIONS T4 is still open (an outside reviewer, the PM always sending High risk, or another rule),
 * so the prototype shows the hole instead of letting a reviewer agent fill it.
 */
export function g2Block(r: Req): string | null {
  if (r.risk === "High" && r.asker === "Dimas") {
    return "Risk High dari developer: butuh reviewer manusia non-author yang paham kode. Aturannya belum diputuskan tim (DECISIONS T4). Minta rework atau tolak tetap bisa.";
  }
  return null;
}
/** Who the request waits on now, or null while agents work or after it ended. */
export function waitingOn(r: Req): Person | null {
  if (r.stage === "g1" || r.stage === "g2") return approverOf(r);
  if (r.stage === "clarify" || (r.stage === "rejected" && !r.closed)) return r.asker;
  return null;
}

// ---------------------------------------------------------------- grooming questions

export interface Question { id: string; text: string; options: string[]; blocking: boolean; why: string }
export function questions(r: Req): Question[] {
  const common: Question[] = [
    { id: "where", text: "Berlaku di mana?", options: ["Mobile dan web", "Mobile saja", "Web saja"], blocking: false, why: "default aman: ikuti tempat fitur yang disebut" },
    { id: "audit", text: "Perlu tercatat di audit log?", options: ["Ya", "Tidak"], blocking: false, why: "default aman: dicatat" },
  ];
  if (r.kind === "Bug") return [
    { id: "urgent", text: "Seberapa mendesak perbaikannya?", options: ["Ikut rilis berikutnya", "Hotfix hari ini", "Bisa menunggu"], blocking: true, why: "menentukan urutan pengerjaan" },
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
export const approved = (r: Req) => ({ g1: past(r, "build"), g2: past(r, "verified") });
export const gateLabel = (g: Gate | null) => (g === "g2" ? "G2" : "G1");
export const ref = (r: Req) => `#${r.id}`;

export const STATIONS: readonly { name: string; gate?: string }[] = [
  { name: "Request" }, { name: "Grooming" }, { name: "Spec + rencana", gate: "G1" }, { name: "Development" }, { name: "Test / QA", gate: "G2" }, { name: "PR terverifikasi" },
];
export function stationOf(r: Req): number {
  if (r.stage === "rejected") return { g1: 2, g2: 4 }[r.rejectGate ?? "g1"];
  return ({ validate: 0, clarify: 1, design: 2, g1: 2, build: 3, reworkPr: 3, verify: 4, rework: 4, g2: 4, verified: 6 } as const)[r.stage];
}

/** [label, tone, where it is]. */
export function status(r: Req): [string, Tone, string] {
  switch (r.stage) {
    case "validate": return ["Running", "agent", "Request · cek intake"];
    case "clarify": return ["Needs input", "gate", `Grooming · menunggu jawaban ${r.asker}`];
    case "design": return ["Running", "agent", `Spec v${r.specVer} + rencana · disusun agent`];
    case "g1": return ["Approval required", "gate", `Spec v${r.specVer} + rencana · menunggu G1 dari ${approverOf(r)}`];
    case "build": return ["Running", "agent", "Development"];
    case "verify": return ["Running", "agent", "Test / QA · berjalan"];
    case "rework": return ["Running", "agent", "Test / QA · rework otomatis"];
    case "g2": return ["Approval required", "gate", `Test / QA · menunggu G2 dari ${approverOf(r)}`];
    case "reworkPr": return ["Running", "agent", "Development · rework dari G2"];
    case "verified": return ["Verified", "done", "Selesai · PR terverifikasi, merge manual"];
    case "rejected": return r.closed ? ["Closed", "neutral", "Ditutup tanpa PR disetujui"] : ["Rejected", "bad", `Ditolak di ${gateLabel(r.rejectGate)} · menunggu keputusan ${r.asker}`];
  }
}
export const waiting = (r: Req) => waitingOn(r) !== null;
export const active = (r: Req) => !(r.stage === "verified" || (r.stage === "rejected" && r.closed));
/** What waits on the person using the app. */
export const mine = (w: World, r: Req) => waitingOn(r) === w.viewer;
export const waitingCount = (w: World) => w.reqs.filter((r) => mine(w, r)).length;
/** Newest first. */
export const sorted = (w: World) => [...w.reqs].sort((a, b) => b.id - a.id);
export const find = (w: World, id: number) => w.reqs.find((r) => r.id === id) ?? null;

// ---------------------------------------------------------------- routes

export const PATHS = { overview: "/aidlc", inbox: "/aidlc/inbox", list: "/aidlc/requests", new: "/aidlc/requests/new" } as const;
export const href = {
  request: (id: number) => `/aidlc/requests/${id}`,
  gate: (id: number, g: Gate) => `/aidlc/requests/${id}/${g}`,
};

/** What happens next on a request: [tone, text, button label, where]. */
export function nextStep(r: Req): [Tone, string, string, string] {
  const open = href.request(r.id), who = personLabel(approverOf(r));
  switch (r.stage) {
    case "validate": return ["agent", "Cek intake otomatis (sistem, bukan agent) memeriksa kelengkapan request, konteks repo, dan risiko. Bila ada gap blocking, run berhenti di sini.", "Lihat langkah kerja", open];
    case "clarify": return ["gate", `Planner Agent menunggu ${questions(r).filter((q) => q.blocking).length} jawaban wajib dari ${r.asker} sebelum spec bisa final. Pertanyaan lain memakai default aman, asumsinya dicatat di \`questions.md\`.`, "Jawab di Inbox", PATHS.inbox];
    case "design": return ["agent", `Planner Agent menulis spec v${r.specVer}, \`plan.md\`, dan \`tasks.md\` dari deskripsi dan jawaban klarifikasi. Ketiganya diajukan bersama ke G1.`, "Lihat langkah kerja", open];
    case "g1": return ["gate", `Spec v${r.specVer} + rencana menunggu G1 dari ${who}. Pengaju tidak menyetujui request-nya sendiri. Build belum dimulai sebelum disetujui.`, "Tinjau & putuskan G1", href.gate(r.id, "g1")];
    case "build": return ["agent", `Coding Agent (satu penulis) mengerjakan ${units(r)} unit berurutan, test ditulis lebih dulu dari AC. PR #${r.pr} dibuka ke \`main\`.`, "Lihat langkah kerja", open];
    case "verify": return ["agent", "QA Agent memverifikasi setiap AC di preview env. Reviewer model lain menambah bukti, tidak dihitung sebagai approval.", "Lihat hasil test", open];
    case "rework": return ["agent", `${failedTc(r)} gagal. Perbaikan otomatis ${r.reworks} dari 2 dengan effort naik ke high, hanya unit terdampak; QA menjalankan ulang test.`, "Lihat hasil test", open];
    case "g2": return ["gate", g2Block(r) ?? `QA selesai: ${testCount(r)}/${testCount(r)} lolos. PR #${r.pr} menunggu G2 dari ${who}.`, "Tinjau & putuskan G2", href.gate(r.id, "g2")];
    case "reworkPr": return ["agent", `${who} minta rework di G2. Coding Agent memperbaiki PR (v${r.prVer}); verifikasi diulang dan G2 butuh approval baru.`, "Lihat langkah kerja", open];
    case "verified": return ["done", `PR #${r.pr} terverifikasi dan disetujui di G2. Merge dilakukan manusia di GitHub; staging dan rilis di luar cakupan PoC.`, "Lihat request", open];
    case "rejected": return r.closed
      ? ["neutral", `Request ditutup tanpa PR disetujui. Alasan penolakan di ${gateLabel(r.rejectGate)} tercatat di issue dan audit log.`, "Buka request", open]
      : ["bad", `Request ini ditolak di ${gateLabel(r.rejectGate)}. Semua agent berhenti. ${r.asker} mengajukan ulang (cek intake ulang) atau menutupnya.`, "Putuskan", open];
  }
}

// ---------------------------------------------------------------- spec, plan, tests

export function specRows(r: Req): [string, string, string][] {
  const rows: [string, string, string][] = sentences(r.text).map((x, i) => [`FR-0${i + 1}`, x, `**AC-0${i + 1}** · Lolos bila terbukti lewat test: ${lowerFirst(x)}`]);
  const qs = questions(r);
  qs.forEach((q) => rows.push([`DEC-${q.id}`, `${q.text} ${answerOf(r, q)}`, r.answers[q.id] ? `Dijawab ${r.asker} saat klarifikasi` : "Default aman, dicatat di `questions.md`"]));
  return rows;
}
export const units = (r: Req) => sentences(r.text).length;
export const testCount = (r: Req) => units(r) * 4;
export function tasks(r: Req): [string, string, string, string, string][] {
  const rows: [string, string, string, string, string][] = sentences(r.text).map((x, i) => [`U-0${i + 1}`, clip(x, 70), "Coding Agent", `FR-0${i + 1} · AC-0${i + 1}`, `TC-${String(i * 4 + 1).padStart(2, "0")}..TC-${String(i * 4 + 4).padStart(2, "0")}`]);
  rows.push(["QA", "Verifikasi AC + E2E di preview env", "QA Agent", "semua AC", `TC-01..TC-${String(testCount(r)).padStart(2, "0")}`]);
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
  if (r.stage === "rework") return ["bad", "FAIL", `${failedTc(r)} gagal, rework otomatis ${r.reworks} dari 2 ke Coding Agent dengan effort high`];
  return ["done", "PASS", `${n}/${n} lolos`];
}

export const G1_CRITERIA: readonly [string, string][] = [
  ["Scope jelas", "Yang dibuat dan yang di luar scope sudah tertulis"],
  ["Kriteria terima bisa diuji", "Setiap requirement punya AC dan test"],
  ["Setiap tugas punya test", "Test ditulis sebelum kode"],
  ["Tidak menyentuh production", "Kerja di sandbox · PR disetujui di G2 · deploy di luar PoC"],
];
export const g2Checks = (r: Req): [string, string][] => [
  ["Policy check", "Repo diizinkan · issue berlabel `agent-ok` · model dari approved list · tidak ada secret production"],
  ["CI", `build ✓ · lint ✓ · typecheck ✓ · unit ${testCount(r) * 2}/${testCount(r) * 2} ✓`],
  ["Test ditulis dulu, tidak diubah", "Test dibuat dari AC sebelum kode · tidak ada test lama diubah agar lolos"],
  ["E2E di preview env", `${testCount(r)}/${testCount(r)} · AC-01..AC-0${units(r)} punya bukti`],
  ["Security", "SAST ✓ · secret scan ✓ · dependency + license scan ✓"],
  ["Bukti tambahan: reviewer model lain", `${r.prVer > 1 ? `Catatan G2 sudah diperbaiki di PR v${r.prVer}` : "Komentar minor sudah diperbaiki"} · tidak dihitung sebagai approval`],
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

export const EVIDENCE: Record<string, [string, string]> = {
  R01: ["Approval G1", "Persetujuan spec terikat hash spec.md"],
  R02: ["Plan & tasks", "plan.md + tasks.md yang ikut disetujui di G1"],
  R03: ["Diff vs AC", "Pemetaan perubahan kode ke acceptance criteria"],
  R04: ["Laporan CI", "Lint, unit test, build, per commit"],
  R05: ["Test report QA", "test-report.md"],
  R06: ["Bukti tambahan", "Review dari model lain; tidak dihitung sebagai approval"],
  R07: ["E2E report", "Hasil uji end-to-end"],
  R09: ["Approval G2", "Persetujuan PR terikat commit"],
};

// ---------------------------------------------------------------- run graph

export type NodeState = "d" | "r" | "x" | "a" | "q" | "f";
export function nodeStates(r: Req): NodeState[] {
  const m: Record<Stage, string> = {
    validate: "drqqqqqq", clarify: "ddrqqqqq", design: "ddrqqqqq", g1: "dddaqqqq", build: "ddddrqqq",
    verify: "dddddrqq", rework: "ddddxfqq", g2: "ddddddaq", reworkPr: "ddddxqqq", verified: "dddddddd",
    rejected: r.rejectGate === "g2" ? "ddddddfq" : "dddfqqqq",
  };
  return m[r.stage].split("") as NodeState[];
}
export interface RunNode { label: string; title: string; note: string; gate?: boolean }
export function nodes(r: Req): RunNode[] {
  return [
    { label: "Request", title: `Issue ${ref(r)}`, note: `dari ${r.asker} · label agent-ok` },
    { label: "Cek intake", title: "Sistem · deterministik", note: "kelengkapan · risiko · read-only" },
    { label: "Grooming, spec + rencana", title: "Planner Agent", note: `${questions(r).length} pertanyaan · spec · plan · ${units(r)} unit` },
    { label: "Setujui spec + rencana · G1", title: `Spec v${r.specVer}`, note: `oleh ${approverOf(r)} · ${specHash(r)}`, gate: true },
    { label: "Development", title: "Coding Agent · satu penulis", note: "test ditulis dulu" },
    { label: "QA", title: `TC-01..TC-${String(testCount(r)).padStart(2, "0")}`, note: "QA Agent · reviewer model lain = bukti tambahan" },
    { label: "Setujui PR · G2", title: r.pr ? `PR #${r.pr}` : "PR", note: r.pr ? `oleh ${approverOf(r)} · ${commit(r)}` : "belum dibuka", gate: true },
    { label: "Akhir PoC", title: "PR terverifikasi", note: "merge manual di GitHub · deploy di luar PoC" },
  ];
}
export function nodeExtra(r: Req): Record<number, string> {
  switch (r.stage) {
    case "validate": return { 1: "kelengkapan · konteks repo · risiko" };
    case "clarify": return { 2: `menunggu jawaban ${r.asker}` };
    case "design": return { 2: `menulis spec v${r.specVer} + plan + tasks` };
    case "rework": return { 4: `perbaikan otomatis ${r.reworks}/2 · effort high`, 5: `${failedTc(r)} gagal` };
    case "reworkPr": return { 4: `rework dari G2 · PR v${r.prVer}` };
    case "g2": return { 5: `${testCount(r)}/${testCount(r)} ✓` };
    case "rejected": return { [r.rejectGate === "g2" ? 6 : 3]: "ditolak · agent berhenti" };
  }
  return {};
}
export const doneCount = (r: Req) => nodeStates(r).filter((c) => c === "d").length;

export interface NodeDetail { who: string; role: string; human: boolean; input: string; evidence: string; next: string }
export function nodeDetail(r: Req, i: number): NodeDetail {
  const pr = r.pr ? `PR #${r.pr}` : "PR", by = approverOf(r);
  const d: NodeDetail[] = [
    { who: r.asker, role: `Pengaju · ${PEOPLE[r.asker]}`, human: true, input: `Judul + deskripsi: "${clip(r.title, 60)}"`, evidence: `\`request.md\` · issue \`${ref(r)}\` · label \`agent-ok\``, next: "Cek intake otomatis memeriksa kelengkapan & risiko" },
    { who: "Cek intake", role: "Sistem · deterministik, bukan agent", human: false, input: "`request.md` + konteks repo", evidence: `\`validation.md\` · risk ${r.risk} (${r.riskWhy})`, next: "Planner Agent grooming & pertanyaan klarifikasi" },
    { who: "Planner Agent", role: "Agent · spec + rencana", human: false, input: "`validation.md` + jawaban klarifikasi", evidence: "`questions.md` · `spec.md` · [[R02]] `plan.md` · `tasks.md`", next: `${by} menyetujui spec + plan + tasks di G1` },
    { who: by, role: `Approver G1 · ${PEOPLE[by]} · bukan pengaju`, human: true, input: `Spec v${r.specVer} · \`spec:${specHash(r)}\``, evidence: "[[R01]] · [[R02]]", next: "Coding Agent mengerjakan semua unit" },
    { who: "Coding Agent", role: "Agent · satu-satunya penulis kode", human: false, input: "`tasks.md` + AC + `AGENTS.md`", evidence: "[[R03]] · [[R04]]", next: "QA Agent menjalankan test" },
    { who: "QA Agent", role: "Agent · evaluator, konteks bersih (diff + spec)", human: false, input: `${pr} · diff vs AC`, evidence: "[[R05]] · [[R07]] · bukti tambahan [[R06]]", next: `${by} memutuskan PR di G2` },
    { who: by, role: `Approver G2 · ${PEOPLE[by]} · bukan pengaju`, human: true, input: `${pr} · commit \`${commit(r)}\``, evidence: "[[R09]] · terikat commit", next: "PR terverifikasi · merge manual di GitHub" },
    { who: "Akhir PoC", role: "Di luar pipeline", human: false, input: `${pr} yang disetujui di G2`, evidence: "[[R09]]", next: "Merge dilakukan manusia; staging, rilis, dan monitoring di luar cakupan PoC" },
  ];
  return d[i]!;
}

// ---------------------------------------------------------------- the clock

const ev = (who: Who, title: string, text: string, at: number): LogEv => ({ who, title, text, at });
const enter = (r: Req, stage: Stage, at: number, ...log: LogEv[]): Req => ({ ...r, stage, at, log: [...r.log, ...log] });

/** One agent step finishing at `at`: the request after it. */
function finish(r: Req, at: number): Req {
  switch (r.stage) {
    case "validate":
      return enter(r, "clarify", at,
        ev("Sys", "Cek intake · selesai", `Kelengkapan ✓ · konteks repo ✓ · jenis ${r.kind} · risk **${r.risk}** (${r.riskWhy})`, at),
        ev("AI", "Planner Agent · grooming", `${questions(r).length} pertanyaan (${questions(r).filter((q) => q.blocking).length} blocking) untuk ${r.asker} · rekomendasi: lanjut`, at));
    case "design":
      return enter(r, "g1", at, ev("AI", "Planner Agent · rencana selesai", `Spec v${r.specVer} · \`plan.md\` · \`tasks.md\` · ${units(r)} unit · hash \`spec:${specHash(r)}\` · [[R02]] · menunggu G1 dari ${approverOf(r)}`, at));
    case "build":
      return enter(r, "verify", at, ev("AI", "Coding Agent · selesai", `${units(r)} unit · PR #${r.pr} · commit \`${commit(r)}\` · [[R03]] [[R04]]`, at), ev("AI", "Reviewer model lain · bukti tambahan", "Komentar minor diperbaiki · tidak dihitung sebagai approval · [[R06]]", at));
    case "verify":
      if (flaky(r) && r.reworks === 0) return { ...enter(r, "rework", at, ev("X", `QA Agent · ${failedTc(r)} gagal`, `Perilaku belum sesuai AC-0${failedIdx(r) + 1} · rework otomatis 1 dari 2, effort naik ke high`, at)), reworks: 1 };
      return enter(r, "g2", at, ev("AI", "QA Agent · verify lolos", `E2E ${testCount(r)}/${testCount(r)} di preview env · [[R05]] [[R07]] · menunggu G2 dari ${approverOf(r)}`, at));
    case "rework":
      return enter(r, "verify", at, ev("AI", `Perbaikan otomatis ${r.reworks}/2 selesai`, "Effort high · hanya unit terdampak · test tidak diubah · QA menjalankan ulang", at));
    case "reworkPr":
      return enter(r, "verify", at, ev("Sys", `PR v${r.prVer} · commit \`${commit(r)}\``, "Bukti lama dibatalkan · verifikasi diulang · G2 butuh approval baru", at));
    default: return r;
  }
}

/** Every agent step whose time has come, oldest first; the same World back when nothing finished. */
export function tick(w: World, now: number): World {
  let changed = false;
  const reqs = w.reqs.map((r0) => {
    let r = r0;
    for (let guard = 0; guard < 20 && isAuto(r.stage) && now >= r.at + DUR[r.stage]!; guard++) {
      r = finish(r, r.at + DUR[r.stage]!);
      changed = true;
    }
    return r;
  });
  return changed ? { ...w, reqs } : w;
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
/** The person using the app may decide this request's gates: never its sender. */
export const mayDecide = (w: World, r: Req) => w.viewer === approverOf(r);

function base(id: number, d: Draft, asker: Person, now: number): Req {
  const c = classify(d.title, d.text);
  return {
    id, title: d.title.trim(), text: d.text.trim(), ...c, asker, created: now, stage: "validate", at: now, answers: {}, specVer: 1, prVer: 1, pr: null, reworks: 0,
    reason: {}, rejectGate: null, closed: false, g1chk: G1_CRITERIA.map(() => false), log: [],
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
  const r = base(w.next, d, w.viewer, now);
  r.log = [
    ev("H", `${w.viewer} · request diajukan`, `Issue \`${ref(r)}\` dibuka dari judul + deskripsi · label \`${r.kind.toLowerCase()}\` · gate diputuskan ${approverOf(r)}`, now),
    ev("Sys", "Label `agent-ok`", "Izin agent menyentuh issue ini · cek intake otomatis dimulai", now),
  ];
  return { world: { ...w, reqs: [...w.reqs, r], next: w.next + 1, draft: null }, flash: `Request terkirim sebagai issue ${ref(r)} · cek intake dimulai · gate-nya diputuskan ${approverOf(r)}`, go: href.request(r.id) };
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
  const blocking = qs.filter((q) => q.blocking).map((q) => `**${answers[q.id]}**`).join(", ");
  const nr = enter({ ...r, answers }, "design", now, ev("H", `${w.viewer} · jawab klarifikasi`, `Wajib: ${blocking} · lainnya ${qs.some((q) => !q.blocking && !answers[q.id]) ? "default aman" : "dijawab"} · tercatat di \`questions.md\``, now));
  return { world: put(w, nr), flash: `Jawaban ${ref(r)} diterima · Planner Agent menulis spec dan rencana`, go: href.request(id) };
}
export function setChecks(w: World, id: number, g1chk: boolean[]): World {
  const r = find(w, id);
  return r ? put(w, { ...r, g1chk }) : w;
}
export function decideG1(w: World, id: number, d: "approve" | "change" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "g1" || !mayDecide(w, r)) return null;
  const rs = { ...r.reason, g1: why(reason) }, note = rs.g1 ? ` · alasan: "${rs.g1}"` : "";
  if (d === "approve") {
    if (r.g1chk.some((c) => !c)) return null;
    const nr = enter({ ...r, reason: rs, pr: w.next }, "build", now,
      ev("H", `${w.viewer} · setujui spec + rencana (G1)`, `Spec v${r.specVer} · hash \`spec:${specHash(r)}\`${note} · [[R01]]`, now),
      ev("AI", "Coding Agent · build", `${units(r)} unit berurutan oleh satu penulis · test dari AC ditulis lebih dulu · PR #${w.next} dibuka`, now));
    return { world: { ...put(w, nr), next: w.next + 1 }, flash: `Spec v${r.specVer} ${ref(r)} disetujui (G1) · Coding Agent mulai membangun`, go: href.request(id) };
  }
  if (d === "change") {
    if (r.specVer >= 3) return null;
    const nr = enter({ ...r, reason: rs, specVer: r.specVer + 1, g1chk: G1_CRITERIA.map(() => false) }, "design", now,
      ev("H", `${w.viewer} · minta perubahan di G1`, `Spec v${r.specVer} tidak disetujui${note} · approval tidak dipindah ke versi baru`, now));
    return { world: put(w, nr), flash: `Perubahan diminta · Planner Agent merevisi jadi spec v${r.specVer + 1}, G1 diulang`, go: href.request(id) };
  }
  return reject(w, r, "g1", rs, now);
}
export function decideG2(w: World, id: number, d: "approve" | "rework" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "g2" || !mayDecide(w, r)) return null;
  const rs = { ...r.reason, g2: why(reason) }, note = rs.g2 ? ` · alasan: "${rs.g2}"` : "";
  if (d === "approve") {
    if (g2Block(r)) return null;
    const nr = enter({ ...r, reason: rs }, "verified", now,
      ev("H", `${w.viewer} · setujui PR (G2)`, `PR #${r.pr} · commit \`${commit(r)}\`${note} · [[R09]]`, now),
      ev("Sys", "PR terverifikasi · akhir PoC", "Merge manual di GitHub oleh manusia · staging dan rilis di luar cakupan PoC", now));
    return { world: put(w, nr), flash: `PR #${r.pr} disetujui (G2) · PR terverifikasi, merge dilakukan manual`, go: href.request(id) };
  }
  if (d === "rework") {
    if (r.prVer >= 3) return null;
    const nr = enter({ ...r, reason: rs, prVer: r.prVer + 1 }, "reworkPr", now, ev("H", `${w.viewer} · minta rework di G2`, `PR v${r.prVer} tidak disetujui${note}`, now));
    return { world: put(w, nr), flash: `Rework diminta · Coding Agent memperbaiki PR jadi v${r.prVer + 1}`, go: href.request(id) };
  }
  return reject(w, r, "g2", rs, now);
}
function reject(w: World, r: Req, g: Gate, rs: Partial<Record<Gate, string>>, now: number): Outcome {
  const note = rs[g] ? `alasan: "${rs[g]}"` : "alasan tidak diisi";
  const nr = enter({ ...r, reason: rs, rejectGate: g }, "rejected", now, ev("H", `${w.viewer} · menolak di ${gateLabel(g)}`, `${note} · semua agent berhenti`, now));
  return { world: put(w, nr), flash: `${ref(r)} ditolak di ${gateLabel(g)} · agent berhenti · ${r.asker} memutuskan langkah berikutnya`, go: href.request(r.id), bad: true };
}
export function reopen(w: World, id: number, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "rejected" || r.closed) return null;
  const nr = enter({ ...r, rejectGate: null, specVer: 1, prVer: 1, pr: null, reworks: 0, g1chk: G1_CRITERIA.map(() => false) }, "validate", now,
    ev("H", `${w.viewer} · ajukan ulang`, "Cek intake dijalankan lagi dari awal · catatan penolakan tetap di issue", now));
  return { world: put(w, nr), flash: `${ref(r)} diajukan ulang · cek intake dari awal`, go: href.request(id) };
}
export function close(w: World, id: number, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || r.stage !== "rejected" || r.closed) return null;
  const nr = { ...r, closed: true, log: [...r.log, ev("H", `${w.viewer} · tutup request`, "Ditutup tanpa PR disetujui · alasan tercatat", now)] };
  return { world: put(w, nr), flash: `${ref(r)} ditutup tanpa PR disetujui`, go: href.request(id) };
}

// ---------------------------------------------------------------- storage

const STAGE_SET = new Set<string>(STAGES);
const str = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
/** A stored name, or the developer: worlds stored before the two-person change had only him. */
const person = (x: unknown): Person => (x === "Rina" ? "Rina" : "Dimas");
function parseReq(x: unknown): Req | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Partial<Req>;
  if (!Number.isInteger(r.id) || !STAGE_SET.has(r.stage as string)) return null;
  const title = str(r.title, TITLE_MAX), text = str(r.text, TEXT_MAX);
  if (!title || !text) return null;
  const c = classify(title, text);
  const g = (v: unknown): Gate | null => (v === "g1" || v === "g2" ? v : null);
  return {
    id: r.id!, title, text,
    kind: r.kind === "Bug" ? "Bug" : "Fitur",
    risk: r.risk === "High" || r.risk === "Medium" || r.risk === "Low" ? r.risk : c.risk,
    riskWhy: str(r.riskWhy, 120) || c.riskWhy,
    asker: person(r.asker),
    created: num(r.created, 0), stage: r.stage as Stage, at: num(r.at, 0),
    answers: r.answers && typeof r.answers === "object" ? Object.fromEntries(Object.entries(r.answers).filter(([, v]) => typeof v === "string")) : {},
    specVer: num(r.specVer, 1), prVer: num(r.prVer, 1), pr: typeof r.pr === "number" ? r.pr : null, reworks: num(r.reworks, 0),
    reason: r.reason && typeof r.reason === "object" ? { ...r.reason } : {}, rejectGate: g(r.rejectGate), closed: r.closed === true,
    g1chk: G1_CRITERIA.map((_, i) => Array.isArray(r.g1chk) && r.g1chk[i] === true),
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
  return { reqs, next: Math.max(num(w.next, FIRST), ...reqs.map((r) => r.id + 1), ...reqs.map((r) => (r.pr ?? 0) + 1)), draft, viewer: person(w.viewer) };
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
