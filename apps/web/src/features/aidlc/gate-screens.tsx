"use client";

import { useState } from "react";
import {
  G1_CRITERIA, ME, RELEASE_PLAN, approved, commit, decideG1, decideG2, decideG3, digest, find, g2Checks, g2Diff, href, needsG3, past, ref, sentences,
  setChecks, specHash, specRows, tasks, type Gate, type Req,
} from "./model";
import { useAidlc } from "./store";
import { Card, Checks, Code, Evidence, Fold, LinkBtn, Note, Ok, PageHead, Pill, Progress, Rich, RiskPill, Table } from "./ui";
import { GateCard, Missing } from "./parts";

/** The three human gates of one request. The developer holds all three: the second check is the reviewer agent of
 *  another model plus the automatic locks (spec hash, protected tests, CI, the flag with auto-rollback). */

const reasonLine = (r: Req, g: Gate) => (r.reason[g] ? `Alasan tercatat: "${r.reason[g]}"` : "Alasan tidak diisi.");
const rejectedAt = (r: Req, g: Gate) => r.stage === "rejected" && r.rejectGate === g;

function GatePill({ done, waiting }: { done: boolean; waiting: boolean }) {
  return done ? <Pill tone="done" dot>Disetujui</Pill> : waiting ? <Pill dot>Belum aktif</Pill> : <Pill tone="gate" dot>Approval required</Pill>;
}

function SelfApproval() {
  return (
    <Note tone="agent">
      <b className="font-semibold">Kenapa developer boleh menyetujui request-nya sendiri?</b> Yang disyaratkan adalah manusia di tiap gate, bukan orang yang berbeda.
      Kodenya ditulis agent; pemeriksa kedua adalah reviewer agent dari model berbeda; diff harus cocok dengan spec yang disetujui di G1, test lama tidak boleh diubah, CI hijau;
      rilis lewat flag bertahap dengan auto-rollback. Yang tidak tertangkap: salah paham pada spec, jadi baca G1 dengan teliti.
    </Note>
  );
}

export function GateScreen({ id, gate }: { id: number; gate: Gate }) {
  const { w } = useAidlc();
  const r = find(w, id);
  if (!r) return <Missing id={id} />;
  if (gate === "g1") return <G1 r={r} />;
  if (gate === "g2") return <G2 r={r} />;
  return <G3 r={r} />;
}

function G1({ r }: { r: Req }) {
  const { w, apply, save } = useAidlc();
  const [reason, setReason] = useState("");
  const ok = approved(r).g1, before = !past(r, "g1"), rejected = rejectedAt(r, "g1");
  const locked = ok || before || rejected || r.stage !== "g1";
  const all = r.g1chk.every(Boolean), n = r.g1chk.filter(Boolean).length;
  const now = () => Date.now();
  return (
    <>
      <PageHead title={`Setujui spec + rencana (G1) · ${ref(r)}`} sub={`${r.title} · spec dan rencana kerja disetujui sekaligus`}
        right={<><RiskPill risk={r.risk} />{rejected ? <Pill tone="bad" dot>Ditolak</Pill> : <GatePill done={ok} waiting={before} />}</>} />
      <Card tone="neutral"><Progress r={r} /></Card>
      {before && <Note tone="gate">G1 aktif setelah request lolos cek intake, klarifikasi dijawab, dan spec + rencana selesai disusun agent.</Note>}
      {r.specVer > 1 && !ok && !before && <Note tone="gate">Ini <b className="font-semibold">spec v{r.specVer}</b> setelah perubahan yang Anda minta. Hash baru <Code>spec:{specHash(r)}</Code>; approval tidak dipindah dari versi sebelumnya.</Note>}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Yang Anda setujui" right={!before && <Pill tone="agent">spec:{specHash(r)}</Pill>}>
            <p className="text-body text-dlc-ink-2">Spec v{r.specVer} dan rencana kerja untuk <b className="font-semibold text-dlc-ink">{r.title}</b>, disusun Analyst Agent dan Design Agent dari request Anda.</p>
            <b className="text-body font-semibold">Yang akan dibuat</b>
            <Checks items={sentences(r.text)} />
            <p className="text-body"><b className="font-semibold">Cara mengerjakannya:</b> dipecah jadi {sentences(r.text).length} unit, test ditulis lebih dulu, dikerjakan agent di sandbox. Hasilnya dicek reviewer agent dan QA, lalu kembali ke Anda di G2.</p>
          </Card>
          <Card tone="neutral">
            <span className="text-caption text-dlc-mute">Detail untuk dicek bila perlu</span>
            <Fold summary="Spec lengkap · requirement + acceptance criteria">
              <Table head={["ID", "Requirement", "Acceptance"]} rows={specRows(r).map(([i, x, ac]) => [<Code key="i">{i}</Code>, x, <Rich key="a" text={ac} />])} />
              <span className="text-caption text-dlc-mute">Keputusan G1 terkunci pada hash <Code>spec:{specHash(r)}</Code>. <Evidence id="R01" named /></span>
            </Fold>
            <Fold summary="Rencana teknis · plan.md + tasks.md">
              <Table head={["Unit", "Tugas", "Dikerjakan (agent)", "FR · AC", "Test"]} rows={tasks(r).map(([u, t, who, fr, tc]) => [<Code key="u">{u}</Code>, t, who, fr, tc])} />
            </Fold>
          </Card>
        </div>
        <GateCard title={ok ? "Keputusan G1 · sudah diputuskan" : "Setujui spec + rencana? · G1"}
          text={<>Kalau Anda setuju, agent mulai membangun. Risk <b className="font-semibold">{r.risk}</b> ({r.riskWhy}).</>}
          pre={!locked && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <b className="text-body-sm font-semibold">1. Periksa · {n}/{G1_CRITERIA.length}</b>
                {!all && <button type="button" onClick={() => save(setChecks(w, r.id, G1_CRITERIA.map(() => true)))} className="min-h-9 cursor-pointer rounded-md px-2 text-body-sm font-medium text-primary-ink outline-none hover:bg-tray pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">Centang semua</button>}
              </div>
              {G1_CRITERIA.map(([t, d], i) => (
                <label key={t} className="grid cursor-pointer grid-cols-[1.125rem_minmax(0,1fr)] items-start gap-2 pointer-coarse:min-h-11">
                  <input type="checkbox" checked={r.g1chk[i] ?? false} onChange={(e) => save(setChecks(w, r.id, r.g1chk.map((c, j) => (j === i ? e.target.checked : c))))} className="mt-1 size-4 cursor-pointer accent-(--healthy-mark)" />
                  <span><b className="text-body-sm font-semibold">{t}</b><span className="block text-caption text-dlc-mute">{d}</span></span>
                </label>
              ))}
              <b className="mt-1 text-body-sm font-semibold">2. Putuskan</b>
            </div>
          )}
          decided={ok ? <Note tone="done">{ME} menyetujui Spec v{r.specVer} + rencana. {reasonLine(r, "g1")} Terkunci pada <Code>spec:{specHash(r)}</Code>.</Note>
            : rejected ? <Note tone="bad">Ditolak. {reasonLine(r, "g1")} Semua agent berhenti.</Note> : undefined}
          extra={(ok || rejected) && <div><LinkBtn kind="primary" href={href.request(r.id)}>Buka {ref(r)}</LinkBtn></div>}
          reason={reason} onReason={setReason} placeholder="Contoh: AC lengkap dan bisa diuji" locked={locked}
          ok={{ label: `Setujui spec v${r.specVer} + rencana`, onClick: () => apply(decideG1(w, r.id, "approve", reason, now())), disabled: !all, why: "Tombol Setujui terbuka setelah 4 poin di atas dicentang." }}
          no={{ label: "Minta perubahan", onClick: () => apply(decideG1(w, r.id, "change", reason, now())), disabled: r.specVer >= 3, why: "Sudah 2 kali revisi; tolak bila v3 masih belum pas." }}
          reject={{ label: "Tolak", onClick: () => apply(decideG1(w, r.id, "reject", reason, now())) }}
          lockedNote={ok || rejected ? "Sudah diputuskan, terkunci pada hash spec." : "Tombol keputusan terbuka setelah spec + rencana selesai disusun agent."}
          foot={<><b className="font-semibold">Minta perubahan:</b> agent merevisi, build belum mulai. <b className="font-semibold">Tolak:</b> request berhenti, Anda memutuskan langkah berikutnya.</>} />
      </div>
    </>
  );
}

function G2({ r }: { r: Req }) {
  const { w, apply } = useAidlc();
  const [reason, setReason] = useState("");
  const done = approved(r).g2, waiting = !past(r, "g2") || r.stage === "reworkPr", rejected = rejectedAt(r, "g2");
  const locked = done || waiting || rejected || r.stage !== "g2";
  const checks = g2Checks(r);
  const now = () => Date.now();
  return (
    <>
      <PageHead title={`Setujui merge (G2) · ${ref(r)}`} sub={<>{r.pr ? `PR #${r.pr}` : "PR belum dibuka"} · {r.title}{r.pr && <> · commit <Code>{commit(r)}</Code></>}</>}
        right={<><RiskPill risk={r.risk} />{rejected ? <Pill tone="bad" dot>Ditolak</Pill> : <GatePill done={done} waiting={waiting} />}</>} />
      <Card tone="neutral"><Progress r={r} /></Card>
      {r.prVer > 1 && !done && <Note tone="gate">Ini PR v{r.prVer} setelah rework yang Anda minta. Commit baru <Code>{commit(r)}</Code>, bukti lama dibatalkan; persetujuan ini keputusan baru.</Note>}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          {waiting
            ? <Card title="Belum bisa diputuskan" tone="neutral"><p className="text-body-sm text-dlc-ink-2">G2 aktif setelah build dan verifikasi selesai (test, E2E, review independen) dan PR siap.</p><div><LinkBtn kind="primary" href={href.request(r.id)}>Lihat progres</LinkBtn></div></Card>
            : (
              <Card title={`Semua kriteria lolos · ${checks.length}/${checks.length}`} sub="Diperiksa otomatis sebelum G2" tone="done">
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {checks.map(([t, d]) => (
                    <li key={t} className="grid grid-cols-[1.125rem_minmax(0,1fr)] items-start gap-2"><Ok /><div className="min-w-0"><b className="text-body-sm font-semibold">{t}</b><div className="text-caption text-dlc-ink-2"><Rich text={d} /></div></div></li>
                  ))}
                </ul>
              </Card>
            )}
          {!waiting && (
            <Card title="Ringkasan diff" right={<Evidence id="R03" named />}>
              <Table head={["Bagian", "Perubahan", "Terkait"]} rows={g2Diff(r).map(([f, c, x]) => [f, c === "tidak diubah" ? <Pill key="c" tone="done">tidak diubah</Pill> : <span key="c" className="tabular-nums">{c}</span>, x])} />
              <p className="text-caption text-dlc-mute">Test lama tidak boleh diubah agent agar lolos (CODEOWNERS + hook). Hanya test baru dari AC yang ditambahkan.</p>
            </Card>
          )}
        </div>
        <GateCard title={done ? "Keputusan G2 · sudah diputuskan" : "Setujui merge? · G2"}
          text={<>Gabungkan {r.pr ? `PR #${r.pr}` : "PR"} ke <Code>main</Code>? Merge selalu disetujui manusia.</>}
          decided={done ? <Note tone="done">Merge disetujui. {reasonLine(r, "g2")} Terkunci pada commit <Code>{commit(r)}</Code>.</Note>
            : rejected ? <Note tone="bad">Ditolak. {reasonLine(r, "g2")} Semua agent berhenti.</Note> : undefined}
          extra={<>{done && <div><LinkBtn kind="primary" href={needsG3(r) ? href.gate(r.id, "g3") : href.release(r.id)}>{needsG3(r) ? "Ke G3" : "Ke rilis"}</LinkBtn></div>}{!done && <Fold summary="Kenapa saya boleh merge request saya sendiri?"><SelfApproval /></Fold>}</>}
          indepLabel="Pemeriksa kedua" indep="Kodenya ditulis agent, lalu dicek reviewer agent dari model berbeda. Diff cocok dengan spec yang disetujui di G1, test lama tidak diubah, CI hijau."
          reason={reason} onReason={setReason} placeholder="Contoh: CI hijau, reviewer independen lolos" locked={locked}
          ok={{ label: `Setujui merge PR v${r.prVer}`, onClick: () => apply(decideG2(w, r.id, "approve", reason, now())) }}
          no={{ label: "Minta rework", onClick: () => apply(decideG2(w, r.id, "rework", reason, now())), disabled: r.prVer >= 3, why: "Sudah 2 kali rework; tolak bila masih belum pas." }}
          reject={{ label: "Tolak", onClick: () => apply(decideG2(w, r.id, "reject", reason, now())) }}
          lockedNote={done || rejected ? "Sudah diputuskan, terkunci pada commit." : "Tombol keputusan terbuka setelah build dan verifikasi selesai."}
          foot={<><b className="font-semibold">Minta rework:</b> agent memperbaiki, verifikasi dan G2 diulang. <b className="font-semibold">Tolak:</b> request berhenti.</>} />
      </div>
    </>
  );
}

function G3({ r }: { r: Req }) {
  const { w, apply } = useAidlc();
  const [reason, setReason] = useState("");
  const out = approved(r).g3, waiting = !out && !past(r, "g3"), rejected = rejectedAt(r, "g3");
  const locked = out || waiting || rejected || r.stage !== "g3";
  const now = () => Date.now();
  if (!needsG3(r)) {
    return (
      <>
        <PageHead title={`G3 tidak wajib · ${ref(r)}`} sub={`Risk ${r.risk} (${r.riskWhy}): rilis bertahap jalan setelah staging, tanpa approval rilis.`} right={<RiskPill risk={r.risk} />} />
        <Note tone="agent">Policy check menggantikan gate G3 untuk risk Medium dan Low. Flag tetap bertahap (5% dulu) dengan auto-rollback.</Note>
        <div className="flex flex-wrap gap-2"><LinkBtn kind="primary" href={href.release(r.id)}>Lihat rilis</LinkBtn><LinkBtn href={href.request(r.id)}>Buka {ref(r)}</LinkBtn></div>
      </>
    );
  }
  return (
    <>
      <PageHead title={`Setujui rilis (G3) · ${ref(r)}`} sub={<>{r.title}{past(r, "g3") && <> · digest <Code>{digest(r)}</Code></>}</>}
        right={<><RiskPill risk={r.risk} />{rejected ? <Pill tone="bad" dot>Ditolak</Pill> : <GatePill done={out} waiting={waiting} />}</>} />
      <Card tone="neutral"><Progress r={r} /></Card>
      {waiting && <Note tone="gate">G3 aktif setelah merge disetujui di G2 dan staging pipeline lolos.</Note>}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <Card title="Rencana rilis">
          <Table head={["Bagian", "Rincian"]} rows={RELEASE_PLAN(r).map(([k, v]) => [<b key="k" className="font-semibold">{k}</b>, <Rich key="v" text={v} />])} />
        </Card>
        <GateCard title={out ? "Keputusan G3 · sudah diputuskan" : "Setujui rilis? · G3"}
          text={<>Rilis {ref(r)} ke pengguna lewat flag 5%? Risk <b className="font-semibold">High</b> ({r.riskWhy}), jadi rilis wajib disetujui manusia.</>}
          decided={out ? <Note tone="done">Rilis bertahap disetujui. {reasonLine(r, "g3")} Terkunci pada digest <Code>{digest(r)}</Code>.</Note>
            : rejected ? <Note tone="bad">Ditolak. {reasonLine(r, "g3")} Flag tetap OFF, semua agent berhenti.</Note> : undefined}
          extra={out && <div><LinkBtn kind="primary" href={href.release(r.id)}>Pantau rilis</LinkBtn></div>}
          indepLabel="Jaring pengaman" indep="Flag 5% + rollback otomatis; Release Agent tidak memegang kredensial production."
          reason={reason} onReason={setReason} placeholder="Contoh: flag 5% + rollback siap, staging sehat" locked={locked}
          ok={{ label: "Setujui rilis bertahap", onClick: () => apply(decideG3(w, r.id, "approve", reason, now())) }}
          no={{ label: "Tunda", onClick: () => apply({ world: w, flash: `Rilis ${ref(r)} ditunda · tetap di Inbox Anda`, go: "/aidlc/inbox" }) }}
          reject={{ label: "Tolak", onClick: () => apply(decideG3(w, r.id, "reject", reason, now())) }}
          lockedNote={out || rejected ? "Sudah diputuskan, terkunci pada digest rilis." : "Tombol keputusan terbuka setelah G2 disetujui dan staging lolos."}
          foot={<><b className="font-semibold">Tunda:</b> tetap di Inbox Anda. <b className="font-semibold">Tolak:</b> rilis berhenti, Anda memutuskan langkah berikutnya.</>} />
      </div>
    </>
  );
}
