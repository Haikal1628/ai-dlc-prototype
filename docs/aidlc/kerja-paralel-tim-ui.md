# Kerja paralel: tim UI dan sesi AI

Catatan supaya anggota tim yang merapikan UI `/aidlc` dan sesi AI (code, code2, design) tidak saling menimpa pekerjaan.
Dibuat 22 Des 2026 atas permintaan Alvien. Status tiap halaman ada di `docs/aidlc/web-status.md` (disalin dari audit 22 Des); aturan kode di
`AGENTS.md`, cara kerja di `docs/working-agreement.md`.

## 1. Siapa memegang apa

| Pihak | Pekerjaan | Branch |
|---|---|---|
| Tim UI | Merapikan tampilan halaman yang fungsinya sudah selesai: tata letak, jarak, ukuran, warna lewat token, ikon, gerak, kesamaan dengan mockup | `ui/<nama>-<topik>`, dari `feat/aidlc-poc-scope` terbaru |
| code (sesi AI) | API, engine, worker, New project + Parts, Notifications | `feat/aidlc-poc-scope` |
| code2 (sesi AI) | Area Admin: Release approval, Settings, People and access, Q30, Q35-Q40 | `feat/aidlc-admin` |
| design (sesi AI) | Layar inti yang belum selesai, review, menggabungkan semua branch, PRD | `feat/aidlc-q17-screens` lalu `feat/aidlc-poc-scope` |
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

Diisi dari audit status dan klaim terbaru; diperbarui design setiap kali ada yang selesai digabung.

Lihat `docs/aidlc/web-status.md` bagian 3c. Ringkasnya: semua `apps/api/**`, `apps/engine/**`, `packages/shared/**`, migrasi, dan seed (sesi code); `apps/web/src/features/aidlc/admin/**`, `lib/shared/{nav,queries,prefs}.ts`, `lib/server/prefetch.tsx`, `docs/api/**` (sesi code2); layar Q17, New request, kartu keputusan, Home, See the work, dan `i18n/{en,id}.ts` (sesi design, sampai penggabungan F1 selesai).

## 5. Boleh dikerjakan tim UI sekarang

Daftar U1 sampai U18 di `docs/aidlc/web-status.md` bagian 7, masing-masing dengan mockup, file, dan kriteria selesai. Syarat mulai: penggabungan tiga branch (F1) dan pembuangan batas biaya (F-A3) sudah selesai, supaya tidak merapikan kode lama atau bagian yang akan hilang.

Bisa diambil lebih dulu karena tidak bersinggungan dengan kerja sesi AI: U1 dan U2 (sidebar), U17 (tick bilangan bulat di grafik, design system), U18 (tombol proporsional) pada halaman yang sudah Selesai. U3, U4, U6, U13 sampai U16 menunggu sesi design melepas file-nya.

## 6. Aturan tampilan yang wajib

- Tanpa badge, pill, atau chip di baris tabel dan isi; pakai teks biasa dengan titik berwarna kecil.
- Tanpa gradasi warna di mana pun.
- Warna, radius, bayangan, ukuran huruf, durasi gerak hanya lewat token (`AGENTS.md` bagian 6 dan 8).
- Tampilan dev harus sama dengan mockup yang disetujui; bedanya dibicarakan dulu, bukan diganti diam-diam.
- Tidak ada data karangan atau contoh palsu di layar; daerah kosong memakai tampilan kosong yang menyebut kapan data muncul.
- Teks produk bahasa Inggris, huruf kapital di awal kalimat saja, kata dari `docs/standards/copy-guide.md`.
- Setiap tombol diletakkan proporsional dan rapi; cek perataan, ukuran, dan jarak sebelum bilang selesai.
- Gerak kecil (micro-interaction) wajib dan menceritakan kejadian nyata; hormati `prefers-reduced-motion`.
