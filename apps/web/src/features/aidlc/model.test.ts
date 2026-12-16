import { describe, expect, it } from "vitest";
import {
  DUR, G1_CRITERIA, STAGES, TEXT_MAX, TITLE_MAX, answer, approved, classify, close, decideG1, decideG2, decideG3, doneCount, dropDraft, emptyWorld,
  find, href, nextStep, nodeStates, nodes, parseWorld, questions, reopen, requestErrors, saveDraft, sentences, setChecks, specRows, status, submitRequest,
  tasks, testCount, tick, waitingCount, type Draft, type Outcome, type Req, type Stage, type World,
} from "./model";

const T0 = 1_800_000_000_000;
const ok = (o: Outcome | null): World => {
  expect(o).not.toBeNull();
  return o!.world;
};
const HIGH: Draft = { title: "Biometric login di mobile", text: "Pengguna masuk dengan Face ID. Gagal 3 kali kembali ke PIN. Sesi berakhir setelah 5 menit." };
const MED: Draft = { title: "Ekspor laporan bulanan ke CSV", text: "Admin bisa mengunduh laporan bulanan sebagai CSV. Kolomnya sama dengan tabel di layar." };

function sent(d: Draft = HIGH, w: World = emptyWorld(), now = T0) {
  const out = submitRequest(w, d, now)!;
  return { w: out.world, id: out.world.reqs.at(-1)!.id };
}
const req = (w: World, id: number): Req => find(w, id)!;

/** Drives one request forward, one step at a time, every human step answered with yes, until it rests on `stage`. */
function drive(w: World, id: number, stage: Stage, now = T0) {
  for (let guard = 0; guard < 40 && req(w, id).stage !== stage; guard++) {
    const r = req(w, id);
    now += 1000;
    if (r.stage === "clarify") w = ok(answer(w, id, Object.fromEntries(questions(r).map((q) => [q.id, q.options[0]!])), now));
    else if (r.stage === "g1") w = ok(decideG1(setChecks(w, id, G1_CRITERIA.map(() => true)), id, "approve", "", now));
    else if (r.stage === "g2") w = ok(decideG2(w, id, "approve", "", now));
    else if (r.stage === "g3") w = ok(decideG3(w, id, "approve", "", now));
    else if (DUR[r.stage] != null) { now = r.at + DUR[r.stage]!; w = tick(w, now); }
    else break;
  }
  expect(req(w, id).stage).toBe(stage);
  return { w, id, now };
}
const walkTo = (stage: Stage, d: Draft = HIGH) => { const s = sent(d); return drive(s.w, s.id, stage); };

describe("aidlc: a sent request", () => {
  it("gets its own number, title and description, and starts at intake", () => {
    const a = sent(HIGH);
    const b = sent(MED, a.w, T0 + 5);
    expect(a.id).toBe(101);
    expect(b.id).toBe(102);
    const r = req(b.w, 102);
    expect(r.title).toBe(MED.title);
    expect(r.text).toBe(MED.text);
    expect(r.stage).toBe("validate");
    expect(b.w.reqs).toHaveLength(2);
  });
  it("reads its risk and kind from what was typed", () => {
    expect(classify(HIGH.title, HIGH.text)).toMatchObject({ risk: "High", kind: "Fitur" });
    expect(classify("Ganti warna tombol", "Warna tombol simpan diganti agar lebih jelas.").risk).toBe("Low");
    expect(classify(MED.title, MED.text).risk).toBe("Medium");
    expect(classify("Halaman profil crash", "Aplikasi crash saat membuka profil.").kind).toBe("Bug");
  });
  it("turns each sentence of the description into a requirement and a unit", () => {
    const { w, id } = sent(HIGH);
    const r = req(w, id);
    expect(sentences(r.text)).toHaveLength(3);
    expect(specRows(r).filter(([k]) => k.startsWith("FR-"))).toHaveLength(3);
    expect(tasks(r)).toHaveLength(4);
    expect(testCount(r)).toBe(12);
  });
  it("refuses an empty or too long request", () => {
    expect(submitRequest(emptyWorld(), { title: "", text: "" }, T0)).toBeNull();
    expect(Object.keys(requestErrors({ title: "", text: "pendek" }))).toEqual(["title", "text"]);
    expect(requestErrors({ title: "x".repeat(TITLE_MAX + 1), text: "y".repeat(30) }).title).toBeDefined();
    expect(requestErrors({ title: "ok", text: "y".repeat(TEXT_MAX + 1) }).text).toBeDefined();
  });
  it("keeps a draft until it is dropped, and sending clears it", () => {
    let w = saveDraft(emptyWorld(), { title: "Draft", text: "isi" }).world;
    expect(w.draft).toEqual({ title: "Draft", text: "isi" });
    expect(dropDraft(w).world.draft).toBeNull();
    w = ok(submitRequest(w, HIGH, T0));
    expect(w.draft).toBeNull();
  });
});

describe("aidlc: the clock moves agent steps, never human ones", () => {
  it("does nothing before a step's time and returns the same world", () => {
    const { w } = sent();
    expect(tick(w, T0 + DUR.validate! - 1)).toBe(w);
  });
  it("finishes intake on time and stops at the clarifying questions", () => {
    const { w, id } = sent();
    const w2 = tick(w, T0 + 3_600_000);
    expect(req(w2, id).stage).toBe("clarify");
    expect(req(w2, id).at).toBe(T0 + DUR.validate!);
    expect(waitingCount(w2)).toBe(1);
    expect(tick(w2, T0 + 7_200_000)).toBe(w2);
  });
  it("catches up a whole chain of steps missed while the tab was closed, each dated when it ended", () => {
    const { w, id } = walkTo("build");
    const r0 = req(w, id);
    const r = req(tick(w, r0.at + 3_600_000), id);
    expect(r.stage).toBe("g2");
    const times = r.log.map((e) => e.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(r.at).toBeLessThan(r0.at + 3_600_000);
  });
  it("runs two requests side by side, each on its own time", () => {
    const a = sent(HIGH);
    const b = sent(MED, a.w, T0 + 4000);
    const w = tick(b.w, T0 + DUR.validate! + 1);
    expect(req(w, a.id).stage).toBe("clarify");
    expect(req(w, b.id).stage).toBe("validate");
  });
});

describe("aidlc: the path through the gates", () => {
  it("needs the blocking answer before the spec is written", () => {
    const { w, id } = walkTo("clarify");
    expect(answer(w, id, {}, T0)).toBeNull();
    const q = questions(req(w, id)).find((x) => x.blocking)!;
    expect(answer(w, id, { [q.id]: "bukan pilihan" }, T0)).toBeNull();
    const w2 = ok(answer(w, id, { [q.id]: q.options[1]! }, T0 + 1));
    expect(req(w2, id).stage).toBe("design");
    expect(specRows(req(w2, id)).some(([, x]) => x.includes(q.options[1]!))).toBe(true);
  });
  it("opens G1 only with every check ticked, then builds with a PR of its own", () => {
    const { w, id, now } = walkTo("g1");
    expect(decideG1(w, id, "approve", "", now)).toBeNull();
    const w2 = ok(decideG1(setChecks(w, id, G1_CRITERIA.map(() => true)), id, "approve", "ok", now));
    const r = req(w2, id);
    expect(r.stage).toBe("build");
    expect(r.pr).toBe(w.next);
    expect(approved(r).g1).toBe(true);
  });
  it("asks G3 only for a High risk request", () => {
    walkTo("g3", HIGH);
    const m = walkTo("canary", MED);
    expect(req(m.w, m.id).log.some((e) => e.title.includes("G3 tidak wajib"))).toBe(true);
  });
  it("refuses a decision on a gate the request is not at, or on a request that does not exist", () => {
    const { w, id, now } = walkTo("clarify");
    expect(decideG1(w, id, "approve", "", now)).toBeNull();
    expect(decideG2(w, id, "approve", "", now)).toBeNull();
    expect(decideG3(w, id, "approve", "", now)).toBeNull();
    expect(answer(w, 9999, {}, now)).toBeNull();
  });
  it("ends healthy for a request the simulation does not break", () => {
    const { w, id } = walkTo("healthy");
    expect(status(req(w, id))[1]).toBe("done");
  });
});

describe("aidlc: failure paths", () => {
  it("an even-numbered request fails QA once and fixes itself before G2", () => {
    const a = sent(HIGH);
    const b = sent(MED, a.w);
    expect(b.id % 2).toBe(0);
    const { w } = drive(b.w, b.id, "g2");
    const r = req(w, b.id);
    expect(r.reworks).toBe(1);
    expect(r.log.some((e) => e.who === "X")).toBe(true);
  });
  it("request 105 rolls back and opens an incident as a new request", () => {
    let w = emptyWorld();
    for (let i = 0; i < 5; i++) w = sent(i === 4 ? HIGH : MED, w, T0 + i).w;
    w = drive(w, 105, "rollback").w;
    const inc = w.reqs.find((r) => r.from === 105)!;
    expect(inc.kind).toBe("Insiden");
    expect(inc.stage).toBe("validate");
    expect(inc.id).toBe(w.next - 1);
  });
  it("closing an incident at its question ends it without a release", () => {
    let w = emptyWorld();
    for (let i = 0; i < 5; i++) w = sent(i === 4 ? HIGH : MED, w, T0 + i).w;
    w = drive(w, 105, "rollback").w;
    const inc = w.reqs.find((r) => r.from === 105)!;
    w = tick(w, inc.at + 60_000);
    const q = questions(req(w, inc.id))[0]!;
    const r = req(ok(answer(w, inc.id, { [q.id]: q.options[2]! }, inc.at + 60_000)), inc.id);
    expect(r.closed).toBe(true);
  });
  it("a rejection stops the agents until the developer reopens or closes", () => {
    const { w, id, now } = walkTo("g2");
    const o = decideG2(w, id, "reject", "salah arah", now)!;
    expect(o.bad).toBe(true);
    const r = req(o.world, id);
    expect(r.stage).toBe("rejected");
    expect(r.reason.g2).toBe("salah arah");
    expect(tick(o.world, now + 3_600_000)).toBe(o.world);
    expect(req(ok(reopen(o.world, id, now)), id).stage).toBe("validate");
    const closedW = ok(close(o.world, id, now));
    expect(req(closedW, id).closed).toBe(true);
    expect(close(closedW, id, now)).toBeNull();
    expect(reopen(closedW, id, now)).toBeNull();
  });
  it("caps change requests at G1 to two revisions", () => {
    const start = walkTo("g1");
    const id = start.id;
    let { w, now } = start;
    for (let v = 1; v < 3; v++) {
      w = ok(decideG1(w, id, "change", "", now));
      now = req(w, id).at + DUR.design!;
      w = tick(w, now);
    }
    expect(req(w, id).specVer).toBe(3);
    expect(decideG1(w, id, "change", "", now)).toBeNull();
  });
});

describe("aidlc: derived views stay consistent on every stage", () => {
  it("every stage has a status, a next step inside the app and 13 run nodes", () => {
    const base = req(sent().w, 101);
    for (const stage of STAGES) {
      const r: Req = { ...base, stage, rejectGate: stage === "rejected" ? "g2" : null, pr: 7 };
      expect(status(r)[0]).toBeTruthy();
      expect(nextStep(r)[3].startsWith("/aidlc")).toBe(true);
      expect(nodeStates(r)).toHaveLength(nodes(r).length);
      expect(doneCount(r)).toBeLessThanOrEqual(13);
    }
  });
  it("links point at the request's own pages", () => {
    expect(href.gate(7, "g2")).toBe("/aidlc/requests/7/g2");
    expect(href.release(7)).toBe("/aidlc/requests/7/release");
  });
});

describe("aidlc: parseWorld", () => {
  it("reads back what was stored", () => {
    const { w } = walkTo("g2");
    expect(parseWorld(JSON.parse(JSON.stringify(w)))).toEqual(w);
  });
  it("drops what does not parse instead of half-reading it", () => {
    expect(parseWorld(null)).toBeNull();
    expect(parseWorld({ stage: "g1" })).toBeNull();
    const w = parseWorld({ reqs: [{ id: 3, stage: "nope", title: "a", text: "b" }, { id: 4, stage: "g1", title: "Judul", text: "Isi" }], next: 1 })!;
    expect(w.reqs.map((r) => r.id)).toEqual([4]);
    expect(w.next).toBe(5);
    expect(w.reqs[0]!.g1chk).toHaveLength(G1_CRITERIA.length);
  });
});
