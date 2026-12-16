"use client";

import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import {
  ME, ago, approved, clock, commit, digest, doneCount, find, href, needsG3, nodeDetail, nodeStates, nodes, past, ref, slug, specHash, specRows, tasks,
  testCount, testRows, verdict, type Req,
} from "./model";
import { useAidlc, useNow } from "./store";
import { Card, Code, Evidence, Fold, Kv, LinkBtn, Note, Ok, PageHead, Pill, Progress, Rich, RiskPill, StatusPill, Table, Timeline } from "./ui";
import { Legend, Missing, NextCard, RunGraph } from "./parts";

type Tab = "act" | "spec" | "plan" | "test";

function StepDetail({ r, i, onClose }: { r: Req; i: number; onClose: () => void }) {
  const n = nodes(r)[i]!, d = nodeDetail(r, i), st = nodeStates(r)[i]!;
  const label = { d: "Selesai", r: "Berjalan", x: "Perbaikan otomatis", a: "Tunggu persetujuan", q: "Antre", f: "Gagal" }[st];
  return (
    <Card id="step-detail" title={`Langkah ${i + 1} · ${n.title}`} sub={`${n.label}${n.gate ? " · gate manusia: agent hanya menyiapkan, tidak menyetujui" : ""}`}
      right={<><Pill tone={st === "d" ? "done" : st === "f" ? "bad" : st === "a" ? "gate" : st === "q" ? "neutral" : "agent"} dot={st !== "d" && st !== "q"}>{label}</Pill>
        <button type="button" onClick={onClose} className="min-h-9 cursor-pointer rounded-md px-2.5 text-body-sm font-medium text-primary-ink outline-none hover:bg-tray pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">Tutup detail</button></>}
      tone="neutral">
      <Kv rows={[
        ["Dikerjakan oleh", <span key="w" className="inline-flex flex-wrap items-center gap-2"><b className="font-medium">{d.who}</b><span className="text-caption text-dlc-mute">{d.role}</span></span>],
        ["Input", <Rich key="i" text={d.input} />],
        ["Bukti / artefak", <Rich key="b" text={d.evidence} />],
        ["Langkah berikutnya", d.next],
      ]} />
    </Card>
  );
}

function TestTab({ r }: { r: Req }) {
  const [tone, word, line] = verdict(r);
  const n = testCount(r), fail = r.stage === "rework";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-body-sm"><span className="text-caption text-dlc-mute">Verdict</span><Pill tone={tone}>{word}</Pill><span className="text-caption text-dlc-mute">{line}</span></div>
      <span className="font-mono text-mono text-dlc-mute">test-report.md · {n} test · spec:{specHash(r)}{r.pr ? ` · commit ${commit(r)}` : ""}</span>
      <Table head={["Test", "AC", "Yang diuji", "Hasil", "Status"]} rows={testRows(r).map(([id, ac, exp, act, v]) => [
        <Code key="id">{id}</Code>, ac, exp, act,
        v === "pending" ? <Pill key="v" tone="agent" dot>berjalan</Pill> : <span key="v" className="inline-flex items-center gap-1"><Ok ok={v === "pass"} />{v === "pass" ? "PASS" : "FAIL"}</span>,
      ])} />
      {fail && <Note tone="gate">Test yang gagal tidak diubah agar lolos. Coding Agent memperbaiki unit terdampak (maks 2×); lewat itu agent berhenti dan Anda yang memutuskan.</Note>}
    </>
  );
}

export function RequestScreen({ id }: { id: number }) {
  const { w } = useAidlc();
  const r = find(w, id);
  return r ? <Detail r={r} /> : <Missing id={id} />;
}

function Detail({ r }: { r: Req }) {
  const now = useNow();
  const [sel, setSel] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("act");
  const tabs: [Tab, string, boolean][] = [["act", "Aktivitas", true], ["spec", "Spec", past(r, "g1")], ["plan", "Rencana", past(r, "g1")], ["test", "Hasil test", past(r, "verify")]];
  const open = tabs.filter((t) => t[2]);
  const cur = open.some((t) => t[0] === tab) ? tab : "act";
  const n = nodes(r).length, d = doneCount(r), a = approved(r);
  const select = (i: number | null) => {
    setSel(i);
    if (i != null) requestAnimationFrame(() => document.getElementById("step-detail")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  return (
    <>
      <PageHead title={`${ref(r)} · ${r.title}`} sub={`${r.kind} · diajukan ${clock(r.created)} · diperbarui ${ago(r.at, now)}`} right={<><RiskPill risk={r.risk} /><StatusPill r={r} /></>} />
      <Card><Progress r={r} /></Card>
      <NextCard r={r} />
      <Card title="Langkah kerja · siapa mengerjakan apa" sub={`${d} dari ${n} langkah selesai · tekan satu langkah untuk melihat detailnya`} right={<Pill tone="agent">{d}/{n}</Pill>}>
        <RunGraph r={r} selected={sel} onSelect={select} />
        <Legend />
        {sel != null && <StepDetail r={r} i={sel} onClose={() => setSel(null)} />}
      </Card>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <Card>
          <div role="tablist" aria-label={`Dokumen ${ref(r)}`} className="flex flex-wrap gap-2">
            {open.map(([k, l]) => (
              <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={cur === k} aria-controls="tab-panel" onClick={() => setTab(k)}
                className={cn("h-8 cursor-pointer rounded-md border px-3 text-body-sm outline-none transition-colors duration-(--dur-fast) pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary",
                  cur === k ? "border-line bg-raised text-fg" : "border-transparent text-fg-2 hover:bg-tray hover:text-fg")}>{l}</button>
            ))}
          </div>
          <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${cur}`} className="flex flex-col gap-3">
            {cur === "act" && <Timeline events={[...r.log].reverse()} />}
            {cur === "spec" && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-body-sm text-dlc-ink-2">Spec v{r.specVer} · ditulis Analyst Agent dari deskripsi dan jawaban klarifikasi Anda. Satu kalimat deskripsi = satu requirement.</p>
                  {a.g1 ? <Pill tone="done">disetujui G1</Pill> : <Pill tone="gate" dot>menunggu G1</Pill>}
                </div>
                <Table head={["ID", "Requirement", "Acceptance"]} rows={specRows(r).map(([i, req, ac]) => [<Code key="i">{i}</Code>, req, <Rich key="a" text={ac} />])} />
                <span className="text-caption text-dlc-mute">Hash <Code>spec:{specHash(r)}</Code> · perubahan setelah approval membatalkan approval.</span>
              </>
            )}
            {cur === "plan" && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-body-sm text-dlc-ink-2">plan.md + tasks.md · disusun Design Agent · test ditulis lebih dulu dari AC</p><Evidence id="R02" named /></div>
                <Table head={["Unit", "Tugas", "Dikerjakan (agent)", "FR · AC", "Test"]} rows={tasks(r).map(([u, t, who, fr, tc]) => [<Code key="u">{u}</Code>, t, who, fr, tc])} />
              </>
            )}
            {cur === "test" && <TestTab r={r} />}
          </div>
        </Card>
        <Card title="Info request">
          <Kv rows={[
            ["Deskripsi", <span key="d" className="whitespace-pre-line">{r.text}</span>],
            ["Pengaju", ME],
            ["Risk tier", <span key="r" className="inline-flex flex-wrap items-center gap-2"><RiskPill risk={r.risk} /><span className="text-caption text-dlc-mute">{r.riskWhy}</span></span>],
            ["Gate", needsG3(r) ? "G1 + G2 + G3" : `G1 + G2 · G3 tidak wajib (risk ${r.risk})`],
            ["PR", r.pr ? <span key="p"><Code>#{r.pr}</Code>{past(r, "verify") && <> · commit <Code>{commit(r)}</Code></>}</span> : "Belum dibuka"],
            ["Rilis", a.g3 ? (r.stage === "healthy" ? "100% · DONE" : r.stage === "rollback" ? "di-rollback" : "flag 5%") : past(r, "staging") ? <Code key="dg">{digest(r)}</Code> : "Belum rilis"],
            ...(r.from ? [["Asal", <LinkBtn key="f" href={href.request(r.from)}>Rollback #{r.from}</LinkBtn>] as [string, React.ReactNode]] : []),
            ["Artefak", <Code key="a">{slug(r)}</Code>],
          ]} />
        </Card>
      </div>
      <Card tone="neutral">
        <Fold summary="Cara kerja di balik layar">
          <Kv rows={[
            ["Yang mengatur", `Pipeline GitHub Actions, bukan agent. Ia menjalankan ${n} langkah sebagai state machine dan membangunkan satu agent per langkah. Agent tidak saling memerintah.`],
            ["Di mana berjalan", "Tiap agent di sandbox sendiri, tanpa secret production. Di gate, pipeline berhenti menunggu manusia."],
            ["Di layar ini", "Simulasi di browser: langkah agent selesai sendiri setelah beberapa detik, isi spec dan rencana diturunkan dari deskripsi Anda. Tidak ada agent, repo, atau CI yang dijalankan."],
          ]} />
        </Fold>
      </Card>
    </>
  );
}
