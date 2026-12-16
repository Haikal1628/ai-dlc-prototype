"use client";

import { useRef, useState } from "react";
import { Field } from "@starterkit/ui/ds/field";
import { Input } from "@starterkit/ui/ui/input";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { TEXT_MAX, TITLE_MAX, classify, dropDraft, requestErrors, saveDraft, submitRequest, type Draft } from "./model";
import { useAidlc } from "./store";
import { Btn, Card, Note, PageHead, Pill, RiskPill, Timeline, type TimelineEv } from "./ui";

/** What happens after Send, in the order the pipeline runs it: who acts at each step. */
const AFTER: TimelineEv[] = [
  { who: "Sys", title: "Jadi issue", text: "Request disimpan sebagai issue di repo dengan nomornya sendiri." },
  { who: "H", title: "Label agent-ok", text: "Tanpa label ini dari maintainer, agent tidak menyentuh issue." },
  { who: "Sys", title: "Cek intake", text: "Sistem (bukan agent) memeriksa kelengkapan, konteks repo, dan risiko dari aturan, read-only. Ada gap blocking: berhenti di sini." },
  { who: "AI", title: "Grooming", text: "Planner Agent mengusulkan jenis, prioritas, dan repo, lalu menulis pertanyaan untuk Anda." },
  { who: "H", title: "Klarifikasi", text: "Anda menyetujui atau mengoreksi usulan itu dan menjawab pertanyaan blocking. Non-blocking punya default aman." },
  { who: "AI", title: "Spec + rencana", text: "Planner Agent menulis spec.md, plan.md, dan tasks.md." },
  { who: "H", title: "G1 · setujui spec + rencana", text: "Diputuskan orang lain di tim, bukan Anda sebagai pengaju. Build baru mulai setelah disetujui." },
];

const PRD: [string, string][] = [
  ["1 · Tujuan", "Masalah siapa, hasil yang diharapkan."],
  ["2 · Ruang lingkup", "Apa yang masuk dan apa yang di luar."],
  ["3 · Kondisi berhasil", "Perilaku yang bisa diuji: jadi acceptance criteria."],
];

export function NewRequestScreen() {
  const { w, ready } = useAidlc();
  return (
    <>
      <PageHead title="Request baru" sub="Tulis kebutuhannya seperti biasa. Agent menerjemahkannya jadi spec, rencana, dan PR; keputusan tetap di Anda." />
      {/* Remounted when the stored run arrives and when a draft is saved or dropped, so the fields start from it. */}
      <Form key={`${ready}-${w.draft ? "d" : "n"}`} initial={w.draft ?? EMPTY} />
    </>
  );
}

const EMPTY: Draft = { title: "", text: "" };
const EXAMPLE: Draft = {
  title: "Tambah biometric login (Face/Touch ID) di aplikasi mobile",
  text: "Pengguna bisa masuk tanpa mengetik password menggunakan Face ID atau Touch ID yang sudah terdaftar di perangkat. Jika gagal 3 kali, kembali ke PIN. Sesi biometric berakhir setelah 5 menit dan pengguna diminta ulang.",
};

function Form({ initial }: { initial: Draft }) {
  const { w, apply } = useAidlc();
  const [d, setD] = useState<Draft>(initial);
  const [tried, setTried] = useState(false);
  const title = useRef<HTMLInputElement>(null), text = useRef<HTMLTextAreaElement>(null);
  const errors = tried ? requestErrors(d) : {};
  const guess = d.title.trim() || d.text.trim() ? classify(d.title, d.text) : null;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const found = requestErrors(d);
    if (Object.keys(found).length) {
      setTried(true);
      (found.title ? title : text).current?.focus();
      return;
    }
    apply(submitRequest(w, d, Date.now()));
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <form noValidate onSubmit={send} className="flex min-w-0 flex-col gap-4">
        {w.draft && (
          <Note tone="gate">
            <b className="font-semibold">Draft tersimpan, belum dikirim.</b> Hanya ada di browser ini: belum jadi issue dan belum dibaca agent. Lanjutkan mengisi lalu kirim, atau{" "}
            <button type="button" onClick={() => apply(dropDraft(w))} className="cursor-pointer rounded-xs font-semibold underline underline-offset-3 outline-none hover:no-underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary">hapus draft</button>.
          </Note>
        )}
        <Card title="Kebutuhan" sub="Dua isian ini saja; sisanya diusulkan agent" right={!d.title && !d.text && <Btn kind="ghost" onClick={() => setD(EXAMPLE)}>Isi contoh</Btn>}>
          <Field id="req-title" label="Judul" required error={errors.title} note="Satu kalimat: apa yang dibutuhkan.">
            <Input ref={title} id="req-title" value={d.title} maxLength={TITLE_MAX} onChange={(e) => setD({ ...d, title: e.target.value })} />
          </Field>
          <Field id="req-text" label="Deskripsi kebutuhan" required error={errors.text} note={`Siapa yang butuh, apa yang terjadi, kapan dianggap berhasil. Maksimal ${TEXT_MAX} karakter.`}>
            <Textarea ref={text} id="req-text" rows={6} value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} />
          </Field>
          <div className="flex flex-col gap-1.5 rounded-md bg-tray px-3.5 py-3 text-body-sm">
            <span className="flex flex-wrap items-center gap-2"><b className="font-semibold text-fg">Jenis · risk tier · gate</b><Pill tone="agent">Ditentukan agent</Pill></span>
            {guess ? (
              <span className="flex flex-wrap items-center gap-2 text-fg-2" aria-live="polite">Perkiraan dari isian ini: {guess.kind} · <RiskPill risk={guess.risk} /> {guess.riskWhy} · {guess.risk === "High" ? "G1 + G2 + G3" : "G1 + G2"}</span>
            ) : <span className="text-fg-2">Tidak perlu dipilih. Cek intake membaca judul dan deskripsi lalu menentukan jenis dan risk; risk High dari developer butuh reviewer manusia non-author di G2.</span>}
          </div>
        </Card>
        <Card title="Aturan PRD" sub="Deskripsi yang baik menjawab tiga hal ini" tone="neutral">
          <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {PRD.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5"><dt className="text-label text-fg">{k}</dt><dd className="m-0 text-body-sm text-fg-2">{v}</dd></div>
            ))}
          </dl>
          <p className="text-body-sm text-fg-2">Bagian yang kurang tidak ditebak agent: cek intake berhenti dan Planner Agent menanyakannya sebagai pertanyaan blocking.</p>
        </Card>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Btn onClick={() => apply(saveDraft(w, d))}>Simpan draft</Btn>
            <Btn kind="primary" type="submit">Kirim request</Btn>
          </div>
          <p className="text-right text-caption text-fg-3">Setelah dikirim, request dapat nomor sendiri dan agent (simulasi) mulai bekerja dalam beberapa detik.</p>
        </div>
      </form>
      <div className="flex min-w-0 flex-col gap-4">
        <Card title="Setelah dikirim" tone="neutral">
          <Timeline events={AFTER} />
        </Card>
        <Note tone="agent">
          <b className="font-semibold">Tidak perlu menulis prompt.</b> Cukup kebutuhan dan keputusan di gate. Bisa juga lewat chat (Slack, Telegram, WhatsApp): Concierge Agent meneruskannya ke cek intake yang sama.
        </Note>
      </div>
    </div>
  );
}
