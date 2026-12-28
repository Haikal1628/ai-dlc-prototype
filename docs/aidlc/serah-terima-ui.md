# Serah terima UI: web utama dan Admin

Untuk tim UI/UX. Dibuat 28 Desember 2026 oleh sesi design atas permintaan Alvien. Dokumen ini menggantikan
`kerja-paralel-tim-ui.md` dan tabel status di `web-status.md`; keduanya disimpan sebagai catatan.

Semua halaman di bawah sudah berfungsi dengan data asli dari API. Pekerjaan tim UI/UX adalah tampilannya: susunan, jarak,
ukuran, warna, ikon, gerak, dan kata. Kantor 3D dikerjakan terpisah dan tidak termasuk serah terima ini.

## 1. Menjalankan di laptop sendiri

1. Pasang Bun dan PostgreSQL (versi ada di `AGENTS.md` bagian 2), lalu `bun install`.
2. `bun run setup -- --database-url <alamat database Anda sendiri>`. Jangan memakai database milik orang lain.
3. `bun run db:seed:demo` di database sendiri itu, supaya ada orang dan request contoh untuk tiap keadaan.
4. `bun run dev`, lalu buka `http://localhost:3000/aidlc`. Lebar layar minimal 1280 px: `/aidlc` hanya untuk desktop.

Akun demo (kata sandinya konstanta `SEED_PASSWORD` di `apps/api/src/db/seed/demo.ts`):

| Masuk sebagai | Peran | Dipakai untuk melihat |
| --- | --- | --- |
| `owen.halim` | Product Owner "Tasks app" | Home, Decisions, kartu keputusan, Settings project |
| `rina.saputri` | Member di dua project | Home seorang pengirim request |
| `obi.tanoto` | Member yang hanya boleh melihat | tombol terkunci dan alasannya |
| `ana.kusuma` | Admin aplikasi | semua halaman Admin |

Request demo di "Tasks app" mewakili tiap keadaan: #1 selesai, #2 menunggu persetujuan rencana, #3 pertanyaan AI,
#4 sedang dibangun, #5 menunggu persetujuan akhir, #6 diparkir, #7 ditolak, #8 dihentikan, #9 rekaman run nyata. Biaya di
request simulasi hanya contoh, dan Insights tidak menghitungnya: hanya request nyata dan rekaman (#9) yang masuk angkanya.

## 2. Halaman dan filenya

`f` = `apps/web/src/features/aidlc`. Mockup ada di `docs/aidlc/mockups/` (buka file `.html` langsung di browser). Yang
bertanda (lokal) hanya ada di laptop Alvien: minta bila perlu.

### Web utama

| Halaman | Alamat | File layar | Mockup |
| --- | --- | --- | --- |
| Home | `/aidlc` | `f/home-screen.tsx`, `f/components/home-v4.tsx` | `home-rapi/home-rapi.html`, `tampilan-kosong.html` |
| Decisions | `/aidlc/decisions` | `f/decisions-screen.tsx` | (lokal) |
| Requests | `/aidlc/requests` | `f/requests-screen.tsx` | (lokal) |
| New request (dialog) | tombol di setiap halaman | `f/new-request-dialog.tsx` | `teks-ringkas/teks-ringkas.html` |
| Detail request: Flow, Activity, Files | `/aidlc/requests/<id>` | `f/run-screen.tsx`, `f/components/{run-kpis,decision-card,flow-stepper,network-view,activity-tab,files-tab}.tsx` | `run-rapi/run-rapi.html` |
| See the work (dialog) | `/aidlc/requests/<id>?work=<agent>` | `f/components/{work-dialog,work-view,qa-view,security-view}.tsx` | `see-the-work-v2/see-the-work-v4.html` |
| Check the QA result (dialog) | menu `...` di detail request, sesudah QA selesai (bukan #9, itu rekaman) | `f/components/review-dialog.tsx` | belum ada |
| Projects | `/aidlc/projects` | `f/projects-screen.tsx`, `f/new-project-dialog.tsx` | `tampilan-kosong.html` |
| Project: Requests, Members, Parts, Settings | `/aidlc/projects/<id>?tab=...` | `f/project-screen.tsx`, `f/project-*.tsx` | `teks-ringkas/teks-ringkas.html` (Settings) |
| Help | `/aidlc/help`, atau tombol `?` | `f/help-screen.tsx`, `f/components/help-panel.tsx` | `help-v2.html`, `bantuan.png` |
| Sidebar dan bar atas | semua halaman | `f/side-bar.tsx`, `f/top-bar.tsx`, `apps/web/src/components/shell/` | `sidebar-seragam/sidebar-seragam.html` |

### Admin

| Halaman | Alamat | File layar | Mockup |
| --- | --- | --- | --- |
| Insights: Results | `/aidlc/admin/metrics` | `f/admin/results-screen.tsx` | `ground-rules-results.html` |
| Insights: Spending | `/aidlc/admin/costs` | `f/admin/spending-screen.tsx` | `insights-spending.html` |
| Audit: Run decisions | `/aidlc/admin/audit` | `f/admin/audit-screen.tsx` | `audit-run-decisions.html` |
| Audit: App activity | `/audit/activity` | `apps/web/src/features/audit/` | `area-admin.png` |
| People and access: Users | `/users` | `apps/web/src/features/users/` | `area-admin.png` |
| People and access: Roles | `/aidlc/admin/roles` | `f/admin/roles-screen.tsx` | `area-admin.png` |
| Settings: Ground rules | `/aidlc/admin/policy` | `f/admin/ground-rules-screen.tsx` | `ground-rules-results.html` |
| Settings: AI helpers | `/aidlc/admin/agents` | `f/admin/ai-helpers-screen.tsx` | `ground-rules-results.html` |
| Settings: Kill switch history | `/aidlc/admin/kill-history` | `f/admin/kill-history-screen.tsx` | `ground-rules-results.html` |

### Bila mockup dan layar berbeda

Layar yang sekarang yang benar. Keputusan ini datang sesudah sebagian mockup dibuat, jadi jangan dikembalikan ke mockup:

- Batas biaya per request dan per hari sudah dihapus (PRD 1.27). Angka seperti "of $10" dan kolom batas tidak ada lagi.
- Sidebar mengikuti `sidebar-seragam.html` di semua halaman. Mockup Admin masih menggambar sidebar dan bar atas yang lama.
- Mode "Practice" tidak ada lagi. Judul request menyebut Live atau Recorded (rekaman).
- Persetujuan rencana dan persetujuan akhir punya tiga tombol: setuju, minta perubahan, dan tolak.

Yang sudah terlihat dan boleh diperbaiki tim UI/UX:

- Untuk Admin di layar setinggi 900 px, "Stop AI" dan daftar project ada di bawah lipatan sidebar dan perlu digulir.
- Di lebar 1280 px, judul See the work pecah dua baris dalam bahasa Indonesia.
- Di lebar 1280 px, kolom "AI suggestion" di Audit perlu digulir ke samping, dan tanggal di App activity pecah empat baris.

## 3. Yang boleh diubah

| Boleh langsung | Tanya Alvien dulu |
| --- | --- |
| File `.tsx` di tabel atas: `className`, susunan elemen, ikon, gerak | Token dan komponen bersama: `packages/ui/src/styles/tokens.css`, `packages/ui/src/ds/`, `packages/ui/src/ui/` (dipakai semua halaman) |
| Kata di `f/i18n/en.ts` dan `f/i18n/id.ts`, keduanya sekaligus | Kalimat log di `f/i18n/log.ts`, dan nama kunci mana pun |
| Tes tampilan yang ikut berubah | File data dan aturan: `*-model.ts`, `use-aidlc.ts`, `packages/shared/`, `apps/api/`, `apps/engine/`, migrasi |

Jangan menyentuh `f/office/`, `f/office-*.ts`, `f/components/office-*.tsx`, dan kunci `office.*`: sedang dipakai untuk Kantor 3D.

Desain Figma oleh agent UI/UX Designer juga sedang dikerjakan terpisah dan belum ada di branch ini. Karena Kantor 3D dan
Figma sama-sama masuk lewat halaman detail request, `f/run-screen.tsx` dan `f/components/run-flow.tsx` dikerjakan paling
akhir: mulai dari halaman lain, dan tanya Alvien apakah keduanya sudah digabung sebelum mengubah dua file itu.

Kalau tampilan butuh data baru, tulis permintaannya ke Alvien.

## 4. Aturan yang dijaga

- Warna, radius, bayangan, ukuran huruf, dan durasi hanya lewat token (`AGENTS.md` bagian 6 dan 8).
- Tanpa gradasi warna. Tanpa badge, pill, atau chip di tabel dan isi: pakai teks dengan titik kecil.
- Tidak ada data karangan di layar. Daerah kosong memakai tampilan kosong yang menyebut kapan isinya muncul.
- Kata mengikuti `docs/standards/copy-guide.md`: kapital di awal kalimat saja, tanpa tanda seru, tanpa tanda pisah panjang.
- Satu kata untuk satu hal: request, Triage, small change / larger change, paused (diparkir), added to the app (masuk ke
  aplikasi), checks (pengecekan), QA's result (hasil QA). Keputusan yang menunggu bernama sama di semua halaman: Plan
  approval, Final approval, Release approval, Question from the AI, Paused. Tes `f/i18n/plain-gates.test.ts` gagal bila
  istilah lama muncul lagi.
- Hormati `prefers-reduced-motion`. Semua tombol bisa dipakai dengan keyboard.
- Berat halaman dibatasi (`bun run budget`). Yang paling sempit: detail request, halaman project, dan `/audit/activity`.
  Tambahan di sana harus dimuat belakangan dengan `next/dynamic`.

## 5. Alur satu tugas

1. Buat branch `ui/<nama>-<topik>` dari `feat/aidlc-poc-scope` terbaru, dan kabari Alvien file yang diambil.
2. Ambil `feat/aidlc-poc-scope` terbaru setiap mulai bekerja, terutama sebelum mengubah `f/i18n/en.ts` dan `f/i18n/id.ts`:
   dua file itu dipakai semua pekerjaan sekaligus.
3. Bandingkan dengan mockup berdampingan: 1280 dan 1440 px, terang dan gelap, Inggris dan Indonesia.
4. Jalankan `bun run check`. Di Windows beberapa tes lama gagal karena jalur file dan akhir baris: catat namanya, jangan
   diperbaiki di tugas UI.
5. Commit kecil dengan pesan konvensional (`style(aidlc): ...`, `fix(aidlc): ...`), lalu kabari Alvien. Push dan merge hanya
   dengan izin Alvien.
