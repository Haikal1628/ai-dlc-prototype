# Kerja paralel: tim UI dan sesi AI

> **Sejak 28 Des 2026 baca [`serah-terima-ui.md`](serah-terima-ui.md).** Isi di bawah tidak berlaku lagi sejak 23 Des 2026. Alvien meminta semua perapian UI (U1 sampai U18) diselesaikan oleh tiga sesi AI (design, code, code2). Isi di bawah disimpan sebagai catatan pembagian semula.

Catatan supaya anggota tim yang merapikan UI `/aidlc` dan sesi AI (code, code2, design) tidak saling menimpa pekerjaan.
Dibuat 22 Des 2026 atas permintaan Alvien, diperbarui 23 Des 2026 sesudah `92a18bf5` di-push. Status tiap halaman ada di `docs/aidlc/web-status.md` (disalin dari audit 22 Des); aturan kode di
`AGENTS.md`, cara kerja di `docs/working-agreement.md`.

## 1. Siapa memegang apa

| Pihak | Pekerjaan | Branch |
|---|---|---|
| Tim UI | Merapikan tampilan halaman yang fungsinya sudah selesai: tata letak, jarak, ukuran, warna lewat token, ikon, gerak, kesamaan dengan mockup | `ui/<nama>-<topik>`, dari `feat/aidlc-poc-scope` terbaru |
| code (sesi AI) | Lampiran New request, API, engine, worker | `feat/aidlc-attachments` |
| code2 (sesi AI) | Hasil QA per tujuan selama QA bekerja (See the work) | `feat/aidlc-qa-live` |
| design (sesi AI) | Run paralel per part di layar, review, menggabungkan semua branch, PRD | `feat/aidlc-core-web` lalu `feat/aidlc-poc-scope` |
| Alvien | Membagi tugas, memberi izin push dan merge | |

## 2. Aturan pembagian file

1. **Tim UI hanya mengubah tampilan.** Boleh: file `.tsx` layar dan komponen di halaman yang sudah "Selesai" di daftar
   status, `className`, susunan elemen, ikon, gerak lewat token. Tidak boleh tanpa izin: file logika dan data, yaitu
   `*-model.ts`, `use-aidlc.ts`, `lib/shared/queries.ts`, `lib/server/**`, `packages/shared/**`, `apps/api/**`,
   `apps/engine/**`, migrasi. Bila tampilan butuh data baru, tulis permintaannya ke Alvien; sesi AI yang mengerjakan.
2. **Teks produk** ada di `apps/web/src/features/aidlc/i18n/en.ts` dan `id.ts`. Mengubah kata pada kunci yang ada boleh
   bila mockup berkata lain (keduanya, en dan id). Kunci baru ditaruh dalam satu blok di akhir dengan awalan `ui.`.
   Jangan mengganti nama atau menghapus kunci.
3. **Token dan komponen bersama** (`packages/ui/src/styles/tokens.css`, `packages/ui/src/ds/**`, `packages/ui/src/ui/**`)
   dipakai semua halaman, termasuk yang masih dikerjakan sesi AI. Perubahan di sana minta izin dulu dan ikut halaman
   design system (`/ds/*`) serta tesnya (`AGENTS.md` bagian 6 sampai 8).
4. **Satu file, satu pemegang.** Sebelum mulai satu tugas, kabari Alvien file apa saja yang diambil; design mencatatnya di
   daftar klaim sesi AI, dan sesi AI tidak menyentuh file itu sampai tugasnya digabung. Sebaliknya file di bagian 4
   ("Sedang dipegang sesi AI") jangan disentuh sampai Alvien bilang lepas.
5. **Halaman yang fungsinya belum selesai** (status "Belum" atau "Sebagian") jangan dirapikan dulu: tampilannya masih
   akan berubah.

## 3. Alur satu tugas

1. Ambil `feat/aidlc-poc-scope` terbaru, buat branch `ui/<nama>-<topik>` (contoh `ui/rina-home`).
2. Kabari Alvien tugas dan daftar file (aturan 4).
3. Kerjakan. Bandingkan dengan mockup yang disetujui, berdampingan, di 1440 dan 1280 px, terang dan gelap. `/aidlc`
   hanya desktop mulai 1280 px.
4. Sebelum commit: `bun run check` lulus (di Windows beberapa tes lama gagal karena jalur dan akhir baris; catat namanya,
   jangan diperbaiki di tugas UI). Tes tampilan yang berubah ikut diperbarui.
5. Commit kecil, pesan konvensional (`style(aidlc): ...`, `fix(aidlc): ...`). Setiap hari rebase ke `feat/aidlc-poc-scope`
   terbaru supaya bentrok kecil.
6. Selesai: kabari Alvien; design me-review lalu menggabungkan. Push dan merge ke `main` hanya dengan izin Alvien.

## 4. Sedang dipegang sesi AI (jangan disentuh)

Diperbarui 23 Des 2026. Daftar ini menggantikan bagian 3c di `docs/aidlc/web-status.md`.

- Semua `apps/api/**`, `apps/engine/**`, `packages/shared/**`, migrasi, dan seed.
- New request: `f/new-request-dialog.tsx` dan berkas `new-request-*`.
- Requests, project, dan detail request: `f/requests-screen.tsx`, `f/project-screen.tsx`, `f/project-runs.tsx`,
  `f/project-board.tsx`, `f/run-screen.tsx`, `f/top-bar.tsx`, `f/components/{decision-card,run-kpis,run-flow,flow-stepper}.tsx`.
- See the work: `f/components/{work-view,work-dialog,qa-view}.tsx`.

`f` = `apps/web/src/features/aidlc`. Kunci baru di `i18n/{en,id}.ts` mengikuti aturan 2 di bagian 2.

## 5. Boleh dikerjakan tim UI sekarang

Rinciannya di `docs/aidlc/web-status.md` bagian 7 (U1 sampai U18). Penggabungan branch dan pembuangan batas biaya sudah selesai.

- Bisa mulai: U1, U2, U3, U5 (Decisions, Projects, Help, Admin), U8 sampai U12, U14 (hanya `projects-screen.tsx`), U17, dan
  U18 di halaman yang tidak tercantum di bagian 4. Cek dulu ke layar: sebagian mungkin sudah beres sejak daftar itu ditulis 22 Des.
- Tunggu dilepas: U4, U6, U7, U13, U15, U16, dan sisa U5, U14, U18.
- Berat halaman: `/aidlc/requests/[id]` hanya punya sisa 66 byte dari batasnya, `/users` 702 byte. Tambahan di sana harus
  dimuat belakangan atau diimbangi pengurangan (`bun run budget`).

## 6. Aturan tampilan yang wajib

- Tanpa badge, pill, atau chip di baris tabel dan isi; pakai teks biasa dengan titik berwarna kecil.
- Tanpa gradasi warna di mana pun.
- Warna, radius, bayangan, ukuran huruf, durasi gerak hanya lewat token (`AGENTS.md` bagian 6 dan 8).
- Tampilan dev harus sama dengan mockup yang disetujui; bedanya dibicarakan dulu, bukan diganti diam-diam.
- Tidak ada data karangan atau contoh palsu di layar; daerah kosong memakai tampilan kosong yang menyebut kapan data muncul.
- Teks produk bahasa Inggris, huruf kapital di awal kalimat saja, kata dari `docs/standards/copy-guide.md`.
- Setiap tombol diletakkan proporsional dan rapi; cek perataan, ukuran, dan jarak sebelum bilang selesai.
- Gerak kecil (micro-interaction) wajib dan menceritakan kejadian nyata; hormati `prefers-reduced-motion`.
