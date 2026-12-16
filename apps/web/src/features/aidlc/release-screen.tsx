"use client";

import { ME, RELEASE_PLAN, approved, commit, digest, find, flagName, href, metrics, needsG3, past, ref, type Req } from "./model";
import { useAidlc } from "./store";
import { Card, Checks, Code, Evidence, Kv, LinkBtn, Note, PageHead, Pill, Progress, Rich, RiskPill, StatusPill, Table, Timeline } from "./ui";
import { Missing, StepBar } from "./parts";

const RELEASE_STEPS = /Staging|G3|rilis|Release|SRE|rollback|Flag|insiden/i;

/** Release and monitoring of one request: the flag at 5%, the metrics the SRE agent reads, and how it ended. */
export function ReleaseScreen({ id }: { id: number }) {
  const { w } = useAidlc();
  const r = find(w, id);
  return r ? <Release r={r} /> : <Missing id={id} />;
}

function Release({ r }: { r: Req }) {
  const st = r.stage, out = approved(r).g3 && st !== "rejected";
  const acts = r.log.filter((e) => RELEASE_STEPS.test(e.title)).reverse();
  return (
    <>
      <PageHead title={`Rilis ${ref(r)} · ${r.title}`} sub={<>Rilis bertahap lewat feature flag <Code>{flagName(r)}</Code>{r.pr && <> · PR #{r.pr} · commit <Code>{commit(r)}</Code></>}</>} right={<><RiskPill risk={r.risk} /><StatusPill r={r} /></>} />
      <Card tone="neutral"><Progress r={r} /></Card>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          {st === "canary" && (
            <Card title="Flag 5% berjalan · auto-rollback siaga" tone="neutral">
              <p className="text-body-sm text-dlc-ink-2">Rilis <Code>{digest(r)}</Code> aktif untuk 5% pengguna. SRE / Monitor Agent membaca metrik; bila sehat pipeline menaikkan flag ke 25% lalu 100%, bila ambang dilanggar pipeline me-rollback sendiri.</p>
              <StepBar r={r} />
            </Card>
          )}
          {st === "healthy" && <Card title="Selesai · DONE" tone="done"><Note tone="done">Rilis bertahap sehat, naik 25% lalu 100%. Monitoring tetap berjalan; insiden berikutnya otomatis membuka request baru.</Note></Card>}
          {st === "rollback" && (
            <Card title="Auto-rollback dijalankan · insiden dibuka" tone="bad">
              <Note tone="bad">Error rate 3,8% melewati ambang 2% di kelompok flag. Pipeline mematikan flag sendiri, tidak menunggu manusia.</Note>
              <Kv rows={[
                ["Kredensial production", "Tidak dipegang agent: pipeline deploy yang mematikan flag"],
                ["Laporan rilis bertahap", <span key="r"><Evidence id="R11" named /> · terdaftar</span>],
                ["Langkah berikutnya", <Rich key="n" text="Issue insiden dibuka otomatis dan masuk cek intake; Anda menjawab cara menanganinya di Inbox." />],
              ]} />
              <div className="flex flex-wrap gap-2"><IncidentLink from={r.id} /></div>
            </Card>
          )}
          {!out && st !== "rollback" && (
            <Card title="Belum rilis" tone="neutral">
              <p className="text-body-sm text-dlc-ink-2">{st === "g3" ? "Menunggu G3 dari Anda. Setelah disetujui, flag 5% menyala dan halaman ini memantau metriknya." : st === "staging" ? "Staging pipeline sedang membangun artefak rilis." : needsG3(r) ? "Rilis aktif setelah G2 dan G3." : "Rilis aktif setelah G2 dan staging (G3 tidak wajib untuk risk ini)."}</p>
              {st === "staging" && <StepBar r={r} />}
              <div>{st === "g3" ? <LinkBtn kind="primary" href={href.gate(r.id, "g3")}>Buka G3</LinkBtn> : <LinkBtn href={href.request(r.id)}>Lihat progres {ref(r)}</LinkBtn>}</div>
            </Card>
          )}
          <Card title="Metrik rilis" sub="Dibaca SRE / Monitor Agent · dibandingkan baseline · hasilnya jadi laporan R11">
            {past(r, "canary") && st !== "rejected"
              ? <Table head={["Metrik", "Ambang", "Nilai", "Status"]} rows={metrics(r).map(([m, thr, v, k]) => [m, thr, <span key="v" className="tabular-nums">{v}</span>, <Pill key="k" tone={k === "ok" ? "done" : "bad"} dot>{k === "ok" ? "Sehat" : "Melewati ambang"}</Pill>])} />
              : <p className="text-caption text-dlc-mute">Belum ada metrik. Angka muncul begitu flag 5% menyala.</p>}
          </Card>
          <Card title="Aktivitas rilis">{acts.length ? <Timeline events={acts} /> : <p className="text-caption text-dlc-mute">Belum ada aktivitas rilis.</p>}</Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Siapa mengawasi rilis" tone="neutral">
            <Kv rows={[
              ["SRE / Monitor Agent", "Membaca metrik rilis dan membuka issue insiden. Tidak men-deploy dan tidak me-rollback."],
              ["Pipeline deploy", "Menaikkan flag atau rollback sesuai ambang."],
              ["Release Agent", "Hanya memicu pipeline; tanpa kredensial production."],
              [ME, needsG3(r) ? "Menyetujui rilis (G3) sebelum flag dinyalakan." : "Diberi tahu; G3 tidak wajib untuk risk ini."],
            ]} />
          </Card>
          <Card title="Rencana rilis" tone="neutral"><Kv rows={RELEASE_PLAN(r).map(([k, v]) => [k, <Rich key={k} text={v} />])} /></Card>
          <Card title="Jaring pengaman" tone="done">
            <Checks items={["Kenaikan flag hanya bila dinilai sehat", "Auto-rollback dijalankan pipeline, tanpa menunggu manusia", "Flag bisa dimatikan seketika", "Insiden menjadi request baru"]} />
          </Card>
        </div>
      </div>
    </>
  );
}

/** The incident a rollback opened, if this browser has it. */
function IncidentLink({ from }: { from: number }) {
  const { w } = useAidlc();
  const inc = w.reqs.find((x) => x.from === from);
  return inc ? <LinkBtn kind="primary" href={href.request(inc.id)}>Buka insiden {ref(inc)}</LinkBtn> : null;
}
