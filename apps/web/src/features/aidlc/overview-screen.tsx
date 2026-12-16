"use client";

import Link from "next/link";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon } from "@starterkit/ui/ui/icons";
import { ME, PATHS, ROLE, active, sorted, waiting } from "./model";
import { useAidlc } from "./store";
import { Card, Fold, LinkBtn, PageHead } from "./ui";
import { NextCard, ReqRow } from "./parts";

/** Who does what: people decide, agents work, the system keeps order. Agents are operating roles, not sign-ins. */
const ROLES: [string, [string, string, string][]][] = [
  ["Manusia", [[ME, ROLE, "Mengajukan request, menjawab klarifikasi, menyetujui spec (G1), merge (G2), dan rilis (G3). Sekaligus admin."]]],
  ["Agent", [
    ["Intake Agent", "Cek intake · read-only", "Membaca request sebagai input tidak tepercaya: kelengkapan, policy, prompt injection. Tidak bisa memberi label agent-ok."],
    ["Analyst Agent", "Klarifikasi + spec", "Mengajukan pertanyaan, lalu menulis spec.md (fitur + acceptance criteria)."],
    ["Design Agent", "Rencana implementasi", "Menulis plan.md + tasks.md, disetujui bersama spec di G1."],
    ["Frontend / Backend Agent", "Menulis kode", "Bekerja paralel di sandbox terisolasi, tanpa secret production."],
    ["Reviewer Agent", "Review independen", "Model berbeda dari agent penulis: mata kedua."],
    ["QA Agent", "Uji", "Unit, integrasi, E2E; gagal berarti rework otomatis."],
    ["Release Agent", "Picu rilis", "Memicu pipeline deploy dan menyalakan flag bertahap. Tidak memegang kredensial production."],
    ["SRE / Monitor Agent", "Awasi rilis bertahap", "Membaca metrik rilis dan membuka issue insiden. Kenaikan flag dan rollback diputuskan ambang di pipeline."],
  ]],
  ["Sistem", [
    ["Pipeline GitHub Actions", "Orchestrator", "Menjalankan urutan langkah dan menahan state. Bukan agent yang memerintah agent lain."],
    ["Control plane", "Policy & izin", "Risk tier, permission, evidence register, audit log."],
  ]],
];

export function OverviewScreen() {
  const { w } = useAidlc();
  const all = sorted(w);
  const need = all.filter(waiting), running = all.filter((r) => active(r) && !waiting(r)), done = all.filter((r) => !active(r));
  const stat = (n: number, l: string, h: string) => (
    <Link href={h} className="flex flex-col gap-1 rounded-lg border border-line bg-card px-4 py-3 transition-colors duration-(--dur-fast) outline-none hover:border-fg-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary">
      <span className="text-caption text-fg-3">{l}</span><span className="text-title-1 font-normal tabular-nums text-fg">{n}</span>
    </Link>
  );
  return (
    <>
      <PageHead title="Overview" sub="Request Anda, siapa yang sedang mengerjakannya, dan apa yang menunggu keputusan Anda."
        right={<LinkBtn kind="create" href={PATHS.new}><Icon icon={AddIcon} className="size-4" />Request baru</LinkBtn>} />
      {all.length === 0 ? (
        <Card title="Belum ada request" tone="neutral">
          <p className="text-body-sm text-dlc-ink-2">Tulis kebutuhan Anda sebagai request. Intake Agent memeriksanya dalam hitungan detik, lalu agent lain menyusun spec, rencana, kode, dan test; Anda dipanggil untuk menjawab pertanyaan dan memutuskan di gate.</p>
          <div><LinkBtn kind="primary" href={PATHS.new}>Ajukan request pertama</LinkBtn></div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stat(need.length, "Menunggu Anda", PATHS.inbox)}{stat(running.length, "Agent bekerja", PATHS.list)}{stat(done.length, "Selesai atau ditutup", PATHS.list)}{stat(all.length, "Semua request", PATHS.list)}
          </div>
          {need.length > 0 && (
            <div className="flex flex-col gap-4">{need.slice(0, 3).map((r) => <NextCard key={r.id} r={r} withProgress />)}</div>
          )}
          {need.length > 3 && <LinkBtn href={PATHS.inbox}>{need.length - 3} lagi di Inbox</LinkBtn>}
          <Card title="Sedang berjalan" sub={running.length ? "Agent bekerja; Anda dipanggil bila perlu" : undefined} right={<LinkBtn kind="ghost" href={PATHS.list}>Semua request</LinkBtn>}>
            {running.length ? <div className="flex flex-col gap-2">{running.slice(0, 6).map((r) => <ReqRow key={r.id} r={r} />)}</div>
              : <p className="text-body-sm text-dlc-ink-2">Tidak ada agent yang bekerja sekarang. {need.length ? "Semua request menunggu keputusan Anda." : "Ajukan request baru untuk memulai."}</p>}
          </Card>
        </>
      )}
      <Card title="Cara membaca layar ini" tone="neutral">
        <ul className="m-0 grid list-none grid-cols-1 gap-1.5 p-0 text-body-sm md:grid-cols-2">
          <li className="flex items-center gap-2"><i aria-hidden="true" className="size-2.5 rounded-xs bg-dlc-agent" />Biru · agent atau sistem bekerja</li>
          <li className="flex items-center gap-2"><i aria-hidden="true" className="size-2.5 rounded-xs bg-dlc-gate" />Kuning · keputusan Anda (klarifikasi, G1, G2, G3)</li>
          <li className="flex items-center gap-2"><i aria-hidden="true" className="size-2.5 rounded-xs bg-dlc-done" />Hijau · sudah terverifikasi</li>
          <li className="flex items-center gap-2"><i aria-hidden="true" className="size-2.5 rounded-xs bg-dlc-bad" />Merah · gagal, ditolak, atau di-rollback</li>
        </ul>
        <p className="text-caption text-dlc-mute">Request disimpan di browser ini. Hapus semua data dan ganti tema ada di menu akun (nama {ME}, kiri bawah).</p>
      </Card>
      <Card tone="neutral">
        <Fold summary={`Siapa mengerjakan apa · 1 manusia, ${ROLES[1]![1].length} agent, ${ROLES[2]![1].length} sistem`}>
          <p className="text-caption text-dlc-mute">Agent adalah peran operasional, bukan akun login.</p>
          {ROLES.map(([group, rows]) => (
            <div key={group} className="grid grid-cols-1 gap-3 border-t border-dlc-line pt-3.5 md:grid-cols-[8.75rem_minmax(0,1fr)]">
              <b className="text-body-sm font-semibold">{group} · {rows.length}</b>
              <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 text-body-sm md:grid-cols-[max-content_minmax(0,1fr)]">
                {rows.map(([n, r, d]) => (
                  <div key={n} className="contents">
                    <dt className="font-semibold">{n}</dt>
                    <dd className="m-0 text-dlc-ink-2">{r}<span className="block text-caption text-dlc-mute">{d}</span></dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </Fold>
      </Card>
    </>
  );
}
