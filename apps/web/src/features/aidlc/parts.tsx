"use client";

import { useId } from "react";
import Link from "next/link";
import { cn } from "@starterkit/ui/lib/cn";
import {
  DUR, PATHS, ago, close, doneCount, gateLabel, href, nextStep, nodeExtra, nodeStates, nodes, ref, reopen, status, stepProgress,
  type NodeState, type Req, type Tone,
} from "./model";
import { useAidlc, useNow } from "./store";
import { Input } from "@starterkit/ui/ui/input";
import { Btn, Card, LinkBtn, PageHead, Pill, Progress, Rich, RiskPill, StatusPill } from "./ui";

/** A request number that is not in this browser: say so and offer the way back. */
export function Missing({ id }: { id: number }) {
  return (
    <>
      <PageHead title={`Request #${id} tidak ada`} sub="Request disimpan di browser tempat ia dikirim. Di browser ini belum ada request dengan nomor itu, atau datanya sudah dihapus." />
      <div className="flex flex-wrap gap-2"><LinkBtn kind="primary" href={PATHS.list}>Lihat semua request</LinkBtn><LinkBtn href={PATHS.new}>Ajukan request baru</LinkBtn></div>
    </>
  );
}

/**
 * How far the agent step has come: a bar that fills as the step's time passes, and the seconds left. The step ends on
 * its own (the store's clock); nobody presses anything.
 */
export function StepBar({ r, className }: { r: Req; className?: string }) {
  const now = useNow();
  const p = stepProgress(r, now);
  if (p == null) return null;
  const left = Math.max(0, Math.ceil(((DUR[r.stage] ?? 0) - (now - r.at)) / 1000));
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-dlc-agent-soft" role="progressbar" aria-label={`${status(r)[2]}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
        <div className="absolute inset-0 origin-left rounded-full bg-dlc-agent transition-transform duration-(--dur-slow) ease-linear motion-reduce:transition-none" style={{ transform: `scaleX(${p})` }} />
      </div>
      <span className="text-caption whitespace-nowrap text-dlc-mute tabular-nums">{left > 0 ? `± ${left} detik lagi` : "menyelesaikan…"}</span>
    </div>
  );
}

/** What happens next on one request: who acts, and the way there. */
export function NextCard({ r, withProgress = false }: { r: Req; withProgress?: boolean }) {
  const { w, apply } = useAidlc();
  const now = useNow();
  const [tone, text, label, go] = nextStep(r);
  const n = nodes(r).length, d = doneCount(r);
  const head = <div className="flex flex-wrap items-center gap-2"><RiskPill risk={r.risk} /><StatusPill r={r} /></div>;
  const sub = `${ref(r)} · ${r.title} · diperbarui ${ago(r.at, now)}`;
  const progress = withProgress && <Progress r={r} />;

  if (r.stage === "rejected" && !r.closed) {
    return (
      <Card title={`Ditolak di ${gateLabel(r.rejectGate)} · menunggu keputusan Anda`} sub={sub} right={head} tone="bad">
        <p className="text-body-sm"><Rich text={text} /></p>
        {progress}
        <div className="flex flex-wrap gap-2">
          <Btn kind="primary" onClick={() => apply(reopen(w, r.id, Date.now()))}>Ajukan ulang (cek intake ulang)</Btn>
          <Btn onClick={() => apply(close(w, r.id, Date.now()))}>Tutup request</Btn>
        </div>
        <span className="text-caption">Alasan penolakan tercatat di issue dan audit log. Agent tidak mengulang sendiri.</span>
      </Card>
    );
  }
  if (tone === "agent") {
    return (
      <Card title={`Agent bekerja · ${d}/${n} langkah`} sub={sub} right={head} tone="neutral">
        <p className="text-body-sm text-dlc-ink-2"><Rich text={text} /></p>
        <StepBar r={r} />
        {progress}
        <div className="flex flex-wrap items-center gap-2"><LinkBtn href={go}>{label}</LinkBtn><span className="text-caption text-dlc-mute">Langkah agent jalan sendiri; Anda dipanggil di Inbox saat perlu.</span></div>
      </Card>
    );
  }
  const title: Partial<Record<Req["stage"], string>> = {
    clarify: "Perlu input Anda · klarifikasi", g1: `Giliran Anda · setujui spec + rencana v${r.specVer} (G1)`, g2: "Giliran Anda · setujui merge (G2)",
    g3: "Giliran Anda · setujui rilis (G3)", healthy: "Selesai · DONE", rollback: "Di-rollback · insiden dibuka", rejected: "Request ditutup",
  };
  const cardTone: Tone = tone === "gate" ? "gate" : tone === "done" ? "done" : tone === "bad" ? "bad" : "neutral";
  return (
    <Card title={title[r.stage] ?? status(r)[2]} sub={sub} right={head} tone={cardTone}>
      <p className="text-body-sm"><Rich text={text} /></p>
      {progress}
      <div className="flex flex-wrap items-center gap-2">
        <LinkBtn kind={tone === "gate" ? "primary" : "secondary"} href={go}>{label}</LinkBtn>
        <span className="text-caption text-dlc-mute">{d} dari {n} langkah selesai</span>
      </div>
    </Card>
  );
}

/** One request in a list: number, title, where it is, a live bar while an agent works. */
export function ReqRow({ r }: { r: Req }) {
  const now = useNow();
  return (
    <Link href={href.request(r.id)} className="group flex flex-col gap-2 rounded-md border border-line bg-card px-3.5 py-3 transition-colors duration-(--dur-fast) outline-none hover:border-fg-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-mono text-fg-3">{ref(r)}</span>
        <b className="min-w-0 flex-1 basis-48 truncate font-semibold text-fg group-hover:underline">{r.title}</b>
        <span className="flex shrink-0 items-center gap-2"><RiskPill risk={r.risk} /><StatusPill r={r} /></span>
      </span>
      <span className="flex flex-wrap items-center gap-x-3 text-caption text-fg-3"><span>{status(r)[2]}</span><span>diperbarui {ago(r.at, now)}</span></span>
      <StepBar r={r} />
    </Link>
  );
}

const KIND: Record<NodeState, [string, Tone, boolean, string]> = {
  d: ["Selesai", "done", false, "border-dlc-done-line"],
  r: ["Berjalan", "agent", true, "border-dlc-agent ring-3 ring-dlc-agent-soft"],
  x: ["Perbaikan otomatis", "gate", true, "border-dlc-agent ring-3 ring-dlc-agent-soft"],
  a: ["Tunggu persetujuan", "gate", true, "border-dlc-gate ring-3 ring-dlc-gate-soft"],
  q: ["Antre", "neutral", false, "border-dlc-line opacity-70"],
  f: ["Gagal", "bad", true, "border-dlc-bad-line bg-dlc-bad-soft"],
};
const NUM: Record<NodeState, string> = {
  d: "bg-dlc-done-soft text-dlc-done-note", r: "bg-dlc-agent-soft text-dlc-agent-note", x: "bg-dlc-agent-soft text-dlc-agent-note",
  a: "bg-dlc-gate-soft text-dlc-gate-note", q: "bg-tray text-fg-3", f: "bg-dlc-bad-soft text-dlc-bad-note",
};

/**
 * The 13 steps of a request in three phases, read top to bottom, phases left to right. A gate step is amber: an agent only
 * prepares it, a person decides. Pressing a step opens its detail (onSelect).
 */
export function RunGraph({ r, selected, onSelect }: { r: Req; selected: number | null; onSelect: (i: number | null) => void }) {
  const ns = nodes(r), st = nodeStates(r), extra = nodeExtra(r);
  const node = (i: number) => {
    const n = ns[i]!, k = KIND[st[i]!];
    return (
      <button key={i} type="button" aria-pressed={selected === i} onClick={() => onSelect(selected === i ? null : i)}
        className={cn(
          "relative grid w-full cursor-pointer grid-cols-[minmax(0,1fr)] items-center gap-1.5 rounded-md border bg-dlc-surface py-2 pr-2.5 pl-3 text-left text-body-sm transition-[border-color,box-shadow] duration-(--dur-fast) hover:border-dlc-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dlc-agent xl:grid-cols-[minmax(0,1fr)_auto]",
          k[3], n.gate && st[i] !== "f" && "bg-dlc-gate-soft", selected === i && "outline-2 outline-offset-2 outline-dlc-ink",
        )}>
        <span aria-hidden="true" className={cn("absolute top-1/2 -left-8 z-10 grid size-6.5 -translate-y-1/2 place-items-center rounded-full border-3 border-card text-caption font-semibold box-content", NUM[st[i]!])}>{i + 1}</span>
        <span className="flex min-w-0 flex-col">
          <span className="text-label text-dlc-ink-2">{n.label}</span>
          <b className="font-semibold text-dlc-ink">{n.title}</b>
          <span className="text-caption text-dlc-mute">{extra[i] ?? n.note}</span>
        </span>
        <span className="justify-self-start"><Pill tone={k[1]} dot={k[2]}>{k[0]}</Pill></span>
      </button>
    );
  };
  const col = (h: string, sub: string, cells: React.ReactNode) => (
    <div className="min-w-0">
      <div className="mb-2.5 flex flex-col gap-0.5 border-b border-dlc-line pb-2"><b className="text-body-sm font-semibold">{h}</b><span className="text-caption text-dlc-mute">{sub}</span></div>
      <div className="relative flex flex-col gap-2 pl-8 before:absolute before:top-3.5 before:bottom-3.5 before:left-3.75 before:w-0.5 before:bg-dlc-line">{cells}</div>
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-5">
      {col("1 · Request, grooming, spec (G1)", "request jadi issue · cek intake · grooming · spec + plan + tasks", [0, 1, 2, 3, 4].map(node))}
      {col("2 · Development, test / QA (G2)", "spec jadi kode · diuji · merge disetujui G2", <>
        {node(5)}
        <span className="mt-1 text-label text-dlc-ink-2">paralel · dua agent bersamaan</span>
        {node(6)}{node(7)}{node(8)}{node(9)}
      </>)}
      {col("3 · Deploy, operate", "rilis bertahap · G3 untuk risk High · SRE agent menilai", [10, 11, 12].map(node))}
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Pill tone="done">Selesai</Pill><Pill tone="agent" dot>Berjalan</Pill><Pill tone="gate" dot>Tunggu persetujuan</Pill><Pill>Antre</Pill><Pill tone="bad" dot>Gagal</Pill>
      <span className="text-caption text-dlc-mute">Langkah kuning = gate manusia: agent hanya menyiapkan, tidak menyetujui.</span>
    </div>
  );
}

interface Choice { label: string; onClick: () => void; disabled?: boolean; why?: string }
/**
 * A gate decision: what is decided, the reason (recorded in the audit log with the hash), and three ways out. Locked
 * before the gate is active and after it was decided; the lock says why.
 */
export function GateCard({ title, text, pre, decided, indep, indepLabel, reason, onReason, ok, no, reject, locked, lockedNote, foot, extra, placeholder }: {
  title: string; text: React.ReactNode; pre?: React.ReactNode; decided?: React.ReactNode; indep?: string; indepLabel?: string;
  reason: string; onReason: (v: string) => void; ok: Choice; no: Choice; reject: Choice; locked: boolean; lockedNote: string; foot: React.ReactNode; extra?: React.ReactNode; placeholder: string;
}) {
  const id = useId();
  return (
    <Card tone="decide">
      <div className="flex flex-col gap-1"><span className="text-label font-semibold text-dlc-gate">Keputusan Anda</span><h2 className="text-title-2 font-semibold">{title}</h2></div>
      <p className="text-body-sm text-dlc-ink-2">{text}</p>
      {pre}
      {decided ?? (
        <>
          {indep && <div className="flex flex-col gap-0.5 text-body-sm text-dlc-ink-2"><b className="font-semibold text-dlc-done-note">✓ {indepLabel}</b><span>{indep}</span></div>}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-caption text-dlc-mute"><b className="font-semibold text-dlc-ink-2">Alasan</b> · ikut tercatat di audit</label>
            <Input id={id} type="text" maxLength={160} value={reason} onChange={(e) => onReason(e.target.value)} placeholder={placeholder} disabled={locked}
              />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Btn kind="primary" className="col-span-2 py-2.5" onClick={ok.onClick} disabled={locked || ok.disabled} why={locked ? lockedNote : ok.why}>{ok.label}</Btn>
            <Btn onClick={no.onClick} disabled={locked || no.disabled} why={locked ? lockedNote : no.why}>{no.label}</Btn>
            <Btn kind="danger" onClick={reject.onClick} disabled={locked || reject.disabled} why={locked ? lockedNote : reject.why}>{reject.label}</Btn>
          </div>
          {!locked && (ok.disabled || no.disabled) && <span className="text-caption text-dlc-gate-note">{[ok.disabled && ok.why, no.disabled && no.why].filter(Boolean).join(" ")}</span>}
        </>
      )}
      {extra}
      <span className="text-caption text-dlc-mute">{locked && !decided ? lockedNote : foot}</span>
    </Card>
  );
}
