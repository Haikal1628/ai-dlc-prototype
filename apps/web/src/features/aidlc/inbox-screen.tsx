"use client";

import { useState } from "react";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { PATHS, ago, answer, answerOf, gateLabel, href, mine, nextStep, questions, ref, sorted, status, waiting, waitingOn, type Question, type Req, type Tone } from "./model";
import { useAidlc, useNow } from "./store";
import { Card, Checks, Fold, LinkBtn, Note, PageHead, Pill, Rich, RiskPill } from "./ui";
import { StepBar } from "./parts";

/** The grooming questions of one request, answered here. Blocking ones must be picked; the rest keep a safe default. */
function Answer({ r }: { r: Req }) {
  const { w, apply } = useAidlc();
  const qs = questions(r);
  const [picks, setPicks] = useState<Record<string, string>>(() => Object.fromEntries(qs.map((q) => [q.id, answerOf(r, q)])));
  const field = (q: Question) => (
    <fieldset key={q.id} className="m-0 flex flex-col gap-1 border-0 p-0">
      <legend className="mb-1.5 flex flex-wrap items-center gap-2 text-body-sm font-semibold">
        {q.text}{q.blocking ? <Pill tone="gate">Wajib</Pill> : <Pill>Ada default aman</Pill>}
      </legend>
      {q.options.map((o, i) => (
        <label key={o} className="flex min-h-8 cursor-pointer items-center gap-2.5 text-body-sm pointer-coarse:min-h-11">
          <input type="radio" name={`${r.id}-${q.id}`} value={o} checked={picks[q.id] === o} onChange={() => setPicks({ ...picks, [q.id]: o })} className="size-4 shrink-0 cursor-pointer accent-(--degraded-mark)" />
          <span>{o}{i === 0 && <span className="text-caption text-dlc-mute"> · saran agent</span>}</span>
        </label>
      ))}
      <span className="mt-1 text-caption text-dlc-mute">Kenapa ditanya: {q.why}</span>
    </fieldset>
  );
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); apply(answer(w, r.id, picks, Date.now())); }}>
      {qs.filter((q) => q.blocking).map(field)}
      {qs.some((q) => !q.blocking) && (
        <Fold summary={`${qs.filter((q) => !q.blocking).length} pertanyaan lain memakai default aman · ubah bila perlu`}>
          <div className="flex flex-col gap-4">{qs.filter((q) => !q.blocking).map(field)}</div>
        </Fold>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="pointer-coarse:min-h-11">Kirim jawaban</Button>
        <span className="text-caption text-dlc-mute">Jawaban tercatat di <code className="font-mono text-mono">questions.md</code>; Planner Agent langsung menulis spec.</span>
      </div>
    </form>
  );
}

function title(r: Req): string {
  switch (r.stage) {
    case "clarify": return `${questions(r).filter((q) => q.blocking).length} pertanyaan wajib`;
    case "g1": return `setujui spec + rencana v${r.specVer} (G1)`;
    case "g2": return `setujui PR #${r.pr} (G2)`;
    case "rejected": return `ditolak di ${gateLabel(r.rejectGate)}, pilih langkah`;
    default: return status(r)[2];
  }
}

function Item({ r }: { r: Req }) {
  const now = useNow();
  const { w } = useAidlc();
  const need = mine(w, r), other = !need && waiting(r) ? waitingOn(r) : null;
  const [tone, text, label, go] = nextStep(r);
  const cardTone: Tone | "plain" = need ? (r.stage === "rejected" ? "bad" : "gate") : tone === "bad" ? "bad" : "plain";
  return (
    <Card tone={cardTone}>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {need ? <Pill tone={r.stage === "rejected" ? "bad" : "gate"} dot>Perlu tindakan</Pill> : other ? <Pill tone="gate">Menunggu {other}</Pill> : <Pill tone={tone === "done" ? "done" : tone === "bad" ? "bad" : "agent"} dot={tone === "agent"}>{tone === "agent" ? "Agent bekerja" : status(r)[0]}</Pill>}
          <RiskPill risk={r.risk} />
          <span className="text-caption text-dlc-mute">{ago(r.at, now)}</span>
        </div>
        <b className="text-title-2 font-semibold">{ref(r)} · {r.title}</b>
        <span className="text-body-sm text-dlc-ink-2">{title(r)}</span>
      </div>
      {r.stage === "clarify" && need ? <Answer r={r} /> : (
        <>
          <p className="text-body-sm text-dlc-ink-2"><Rich text={text} /></p>
          <StepBar r={r} />
          <div className="flex flex-wrap items-center gap-2">
            <LinkBtn kind={need ? "primary" : "secondary"} href={go}>{label}</LinkBtn>
            {go !== href.request(r.id) && <LinkBtn kind="ghost" href={href.request(r.id)}>Buka {ref(r)}</LinkBtn>}
          </div>
        </>
      )}
    </Card>
  );
}

const FILTERS = ["Perlu tindakan", "Semua"] as const;

export function InboxScreen() {
  const { w } = useAidlc();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("Perlu tindakan");
  const all = sorted(w);
  const need = all.filter((r) => mine(w, r));
  const shown = filter === "Semua" ? all : need;
  return (
    <>
      <PageHead title="Inbox" sub={`Inbox ${w.viewer}: dipanggil hanya saat perlu, untuk menjawab pertanyaan request sendiri, memutuskan gate request orang lain, atau menangani penolakan.`}
        right={need.length ? <Pill tone="gate" dot>{need.length} butuh tindakan</Pill> : <Pill tone="done">Tidak ada yang butuh tindakan</Pill>} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          <div role="group" aria-label="Saring inbox" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={cn("h-8 cursor-pointer rounded-md border px-3 text-body-sm outline-none transition-colors duration-(--dur-fast) pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary",
                  filter === f ? "border-line bg-raised text-fg" : "border-transparent text-fg-2 hover:bg-tray hover:text-fg")}>{f} · {f === "Semua" ? all.length : need.length}</button>
            ))}
          </div>
          {all.length === 0 && (
            <Card title="Belum ada request" tone="neutral">
              <p className="text-body-sm text-dlc-ink-2">Inbox terisi saat request Anda butuh jawaban atau keputusan. Mulai dengan mengajukan request.</p>
              <div><LinkBtn kind="primary" href={PATHS.new}>Ajukan request baru</LinkBtn></div>
            </Card>
          )}
          {all.length > 0 && shown.length === 0 && <Note tone="done">Tidak ada yang perlu Anda putuskan sekarang. {all.length} request berjalan sendiri; item muncul di sini saat agent butuh jawaban atau gate menunggu Anda.</Note>}
          {shown.map((r) => <Item key={r.id} r={r} />)}
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Kapan saya dipanggil" tone="neutral">
            <Checks items={["Pertanyaan klarifikasi untuk request yang Anda ajukan", "Approval G1 · G2 untuk request orang lain: pengaju tidak menyetujui sendiri", "Request Anda yang ditolak: ajukan ulang atau tutup"]} />
          </Card>
          <Note tone="gate"><b className="font-semibold">Default aman.</b> Pertanyaan yang tidak wajib memakai saran agent bila tidak diubah; asumsinya dicatat dan bisa diubah nanti.</Note>
        </div>
      </div>
    </>
  );
}
