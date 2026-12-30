# Update untuk Haikal, 24 Desember 2026

Ringkasan semua yang masuk sejak push terakhir (`92a18bf5`, 23 Des 2026): apa yang sudah jadi, apa yang belum, dan apa yang
perlu dikembangkan. Aturan produknya ada di [PRD-AI-DLC.md](PRD-AI-DLC.md) (versi 1.31), kontrak mesin di
[kontrak-agent-0.79.md](kontrak-agent-0.79.md) dan [kontrak-g3.md](kontrak-g3.md). Kalau dokumen lama berbeda dengan file ini
soal status, pakai file ini.

Tambahan 28 Desember 2026: temuan mesin agent untuk Haikal ada di [bagian 4.1](#41-temuan-mesin-agent-28-desember-2026-untuk-haikal).

## 1. Mulai dari sini

| Branch | Isi | Pakai untuk |
| --- | --- | --- |
| `feat/aidlc-poc-scope` | Semua yang sudah selesai dan digabung | Dasar kerja. Buat branch sendiri dari sini |
| `feat/aidlc-ui-run` | U16 (teks kartu keputusan lebih singkat) setengah jadi | Tidak dipakai lagi: sudah diselesaikan dan digabung di `feat/g3-contract` (B1) |
| `feat/g3-contract` | Branch Haikal: semua di atas ditambah B0 sampai B9 (27 Des 2026) | Sudah masuk ke `feat/aidlc-poc-scope` (27 Des 2026). Silakan ditinjau di sana |

1. `git pull`, `bun install`, lalu `bun run db:migrate` (ada migrasi baru: `0056_aidlc_attachments`).
2. `bun run dev` menyalakan web (:3000), API (:4000), dan worker sekaligus. Jangan menyalakan worker kedua. Tanpa worker, project
   baru berhenti di "Setting up" dan request tidak pernah jalan. Menyimpan berkas di `apps/api`, `apps/engine`, atau
   `packages/shared` membuat worker mulai lagi, sesudah langkah AI yang sedang berjalan selesai (`scripts/dev-worker.ts`).
3. Buka `/aidlc` di lebar 1280 px ke atas.

Setelan di `apps/api/.env` (penjelasan di `apps/api/.env.example`):

| Setelan | Bawaan | Akibat kalau dinyalakan |
| --- | --- | --- |
| `AIDLC_LIVE` | mati | Agent memakai Claude sungguhan. **Memakan biaya, dan tidak ada batas biaya (PRD 1.27).** Kalau mati, request diparkir |
| `AIDLC_GITHUB_PUSH` | mati | Setiap request yang selesai menanyakan Push atau Hold; Push mengirim hasilnya ke `main` repository GitHub project itu, tanpa klik tidak ada yang terkirim |
| `AIDLC_REPOS_ROOT` | folder scratch | Tempat salinan kode project |

Izin Alvien tetap diperlukan sebelum menyalakan dua yang pertama untuk project sungguhan.

## 2. Sudah dikerjakan

### Mesin agent (`apps/engine`), mohon ditinjau karena ini file lo

| Perubahan | Commit |
| --- | --- |
| Lampiran request masuk ke prompt sebagai data, bukan perintah, dan disalin ke folder run | b98459fc, 86f0315f |
| QA mencentang kriteria satu per satu selama bekerja (C4 c) | b699f46e, b406d78a |
| Rencana yang juga mengubah part lain menunggu giliran, lalu boleh menulis di sana (Q53) | eae203d9 |
| Kartu persetujuan akhir: apa yang dicoba dan masuk sebagai siapa | 3cb05484 |
| Server uji dan rilis hanya memakai setelan dari `main` | 9e959655, 58d2e500 |
| `main` dirujuk dengan ref penuh, jadi tag bernama `main` tidak bisa menyamar | 676c942b |
| Agent yang menulis diberi tahu batas ukuran perubahan dan alasan penolakan sebelumnya | 6bcce6dc |
| Project yang dibuat dari kosong menjalankan tes penerimaan yang terkunci | 625921b2 |
| File tampil baris demi baris selama agent mengetik | b629e6a9 |
| Halaman bisa dicoba tanpa setelan; pekerjaan yang ditolak tetap disimpan | 495c971b |

Agent pemeriksa rencana (D1) dan penyebab parkir `stepFailed` sudah ada sejak push sebelumnya.

### API dan alur

- Lampiran di New request: 5 file, 10 MB per file.
- Beberapa request berjalan bersamaan per part, dengan keterangan "Starts now" atau "Waits for #12".
- **Baru (PRD 1.31):** hubungkan project ke repository GitHub kosong, arsipkan dan pulihkan project, hapus project (hanya Admin,
  harus mengetik namanya). Kode: `apps/api/src/modules/aidlc/project-manage.ts`, `apps/web/src/features/aidlc/project-care.tsx`.

### Tampilan

- Semua halaman utama (Home, Decisions, Requests, Projects, Help, halaman request) dan Admin (Insights, Audit, People and access,
  Settings) memakai susunan yang sama, terang dan gelap.
- See the work: kode yang diketik agent tampil langsung, dan isi kolom samping tidak lagi menimpa terminal.
- Ilustrasi bergerak untuk keadaan kosong dan error, tip pertama kali, istilah bergaris putus.
- Isi yang disembunyikan sekarang menyebut alasannya, tidak lagi hanya "[redacted]".

### Yang sudah terbukti dengan Claude sungguhan lewat web

- Project "Landing travel": 2 request sampai masuk ke `main`.
- Project "Sistem Booking Lapangan Futsal": request pertama lolos automatic checks dan QA, menunggu persetujuan akhir.
- Project "Daftar tugas" (salinan `new-order-aidlc/todolist`, 27 Des 2026, laptop Haikal): satu request dari New request sampai
  live lewat web, G1, G2, dan G3 diputuskan di layar. Sekitar 10 menit dan $1,94. Pengiriman ke GitHub dimatikan.

Data dua project pertama ada di laptop Alvien, yang ketiga di laptop Haikal; tidak ikut ke repository ini.

## 3. Daftar B, selesai 27 Desember 2026

Semua butir selesai dan sudah ada di `feat/aidlc-poc-scope`. Ukuran: S di bawah setengah hari, M satu sampai dua hari, L lebih.

| # | Pekerjaan | Ukuran | Mulai dari | Selesai kalau | Hasil |
| --- | --- | --- | --- | --- | --- |
| B0 | Jalankan `bun run check` penuh | S | - | Hasilnya dicatat. **Belum dijalankan pada gabungan terakhir** (lihat bagian 5) | Selesai, hasilnya di bagian 5 |
| B1 | U16: teks kartu keputusan, kartu parkir, dan langkah 2 New request dipersingkat | M | Branch `feat/aidlc-ui-run`; mockup `teks-ringkas` | Sekitar 12 tes kartu keputusan mengikuti kata baru, typecheck lulus, digabung | Selesai, fbb3a09a |
| B2 | **Angka Audit tidak cocok:** kartu "Decisions taken" dan grafik 17, daftar dan "Who decided most" 12, untuk rentang yang sama | S | `apps/api/src/modules/aidlc/admin-*.ts`, `apps/web/src/features/aidlc/admin/audit-*` | Penyebab 5 selisihnya jelas, angka sama atau bedanya ditulis di kartu, ada tesnya | Selesai, 2ff76fd6: selisihnya keputusan orang yang akunnya sudah dihapus |
| B3 | Ukur ulang `/users`: 309,5 KiB dari batas 300. Perbaikan 9b7699f0 belum diukur | S | `bun run budget` sesudah build | Di bawah 300 KiB | Selesai, 4baac2a4: sekarang 293,7 KiB |
| B4 | Gambar "Where work gets stuck" menyisakan ruang kosong besar kalau tidak ada pekerjaan yang dikembalikan | S | Halaman Insights, Results | Pita hanya ada kalau jenis garisnya ada (4 kombinasi dites) | Selesai, d88bc908 |
| B5 | Board: 8 kolom tidak muat di 1440 px, kolom Paused terpotong | S | `project-board.tsx` | Kolom sekitar 125 px, semua terlihat di 1440 | Selesai, 1779f277: kolom 126 px |
| B6 | Rapikan: label pencarian cukup untuk pembaca layar; dua sakelar di Audit satu baris; teks tabel Roles sejajar judul; jarak kartu Notifications di `/me` | S | Layar masing-masing | Dilihat di 1440, terang dan gelap | Selesai, 8c0a3536 |
| B7 | Gerak kecil: kartu Board berpindah kolom, baris Decisions baru berkedip sekali (U13) | S | `project-board.tsx`, `decisions-screen.tsx` | Durasi dari token, menghormati reduced motion | Selesai, 1779f277 |
| B8 | Foto lampiran belum bisa menjadi file project: agent hanya menulis teks | M | `apps/engine`, `modules/aidlc/attachments.ts` | Foto disalin ke folder kerja dan disebut di rencana | Selesai, a0b4d3bf: [kontrak bagian 7](kontrak-agent-0.79.md) |
| B9 | Kalimat log yang direkam mesin masih bahasa Inggris dan memuat istilah dalam ("Goal Baseline") | M | `packages/shared/src/aidlc/run.ts`, `localize.ts` | Log terbaca orang awam dalam dua bahasa | Selesai, 988a8832 |

Tabel "Extra helpers for one project" di mockup Settings tidak dibangun: Alvien membatalkannya 19 Des (PRD bagian Settings).

Keputusan kecil yang diambil sambil mengerjakan, silakan dikoreksi. Yang mengubah aturan sudah ditulis di PRD 1.32:

- Judul kejadian di log memakai kata biasa juga dalam bahasa Inggris. Judul asli yang direkam tetap ada di balik "Show original".
- Board berubah sendiri saat ada kejadian; Decisions membaca ulang setiap 30 detik. Kartu Board menampilkan paling banyak 2 avatar.
- New request langkah 2 tidak lagi menampilkan deretan langkah dan baris "Read as"; alasannya ada di tombol "i" pada baris "Type".
- "Full path" dan "Light path" baru diganti kata biasa di New request. Layar lain masih memakai kata lama.
- B8: foto hanya bisa masuk lewat jalur penuh, karena rencana yang menyebutnya. Di jalur ringan agent bertanya dulu.

## 4. Perlu dikembangkan

| # | Pekerjaan | Ukuran | Catatan |
| --- | --- | --- | --- |
| K1 | Pengiriman ke GitHub untuk project sungguhan | S | Sudah pernah dicoba sekali ke `test-private`. Yang tersisa: nyalakan setelannya (izin Alvien) dan buktikan dengan project futsal. Repository privat sebagai sumber belum pernah dicoba |
| K2 | Saran part memakai model (F-A6) | M | Sekarang sarannya dari aturan tetap. Memakan biaya, izin Alvien |
| K3 | Pindah ke GitHub Actions dan sisa butir keamanan (D2) | L | Perlu akun dan izin Alvien. Perintah project sekarang berjalan langsung di komputer server, tanpa sandbox |
| K4 | Agent UI/UX membuat desain di Figma | L | Rancangan di [rancangan-figma.md](rancangan-figma.md). Menurut keputusan 23 Des dikerjakan tim web; sepakati dengan Alvien dulu |
| K5 | Kantor 3D | L | Paling akhir, sesudah semua halaman beres. Ada dua mockup, tanyakan Alvien mana acuannya |
| K6 | Uji L2 dan target PoC | M | Menunggu keputusan 25 (target lulus) dan repository pilot |
| K7 | Menjalankan di server, bukan laptop | L | Belum dirancang untuk `/aidlc`: tempat worker, login Claude, folder project, cadangan data |

### 4.1 Temuan mesin agent, 28 Desember 2026 (untuk Haikal)

Dibaca dari kode di `4d020809`, belum dicoba dengan Claude sungguhan. Arahan Alvien 28 Des: **kualitas hasil dulu, efisiensi biaya
dianalisis sesudahnya**, jadi urutannya menurut pengaruh ke kualitas hasil. Sesi AI Alvien mengerjakan web utama dan Admin, dan
tidak mengambil nomor T. Yang bertanda "Alvien" mengubah keputusan lama: tanyakan dulu sebelum dibangun.

**Status 28 Des 2026 (Haikal, PRD 1.34 bagian 18.8):** T2, T3, T8, dan T9 selesai. T1 separuh: dokumen dan sketsa tidak lagi dihitung
dan arahan "jauh di bawahnya" dihapus; angka batasnya menunggu Alvien. T4 belum: ini fitur sendiri, rancangannya diajukan dulu. T5
separuh: UI/UX Designer menyala di aplikasi baru (PRD 1.33); Solution Architect dan Security Engineer menunggu Alvien. T6 menunggu
Alvien karena memakan biaya, T7 menunggu sandbox (K3).

| # | Temuan | Akibat | Mulai dari | Saran | Ukuran |
| --- | --- | --- | --- | --- | --- |
| T1 | Batas 400 baris per perubahan menghitung dokumen dan sketsa juga, dan agent diminta jauh di bawahnya | Hasil cenderung minimal. Di run #3 perubahan UI/UX Designer 515 baris ditolak seluruhnya | `gate.ts:119`, `prompts.ts:298`, `starterConfig` di `packages/shared/src/aidlc/new-project.ts:93` | Jangan hitung dokumen dan sketsa, naikkan batas untuk jalur penuh. Angkanya: Alvien. Nilainya tersimpan di `.aidlc/project.json` tiap project, jadi project lama perlu ikut diperbarui | S |
| T2 | Pemeriksaan browser dan foto layar hanya jalan kalau `.aidlc/project.json` punya `browser.entry`. Project yang dibuat dari web tidak punya, dan tidak ada layar untuk mengisinya | QA dan Software Engineer tidak pernah melihat tampilan yang dibuat | `engine.ts:417`, `browser.ts`, `tools/browser-check.ts` | Kenali halaman awal otomatis. Aplikasi yang butuh server memakai server uji yang sudah ada | M |
| T3 | Catatan keputusan dari web terpotong di 160 karakter. `keepNote` hanya dipanggil jalur terminal, padahal web menerima 2.000 karakter | Agent menerima alasan "Ask for changes" yang putus di tengah | `notes.ts`, `engine.ts:1295`, `run.ts:1257`, `apps/api/src/modules/aidlc/service.ts:538` | API menyimpan catatan utuh di tempat yang dibaca `readNotes` | S |
| T4 | Tes penerimaan selalu ditulis dengan `bun:test`, dan CI bawaan hanya `bun test` atau `git diff --check`. Tidak ada langkah memasang dependency, dan tiap perintah CI dibatasi 120 detik | Project selain Bun tidak benar-benar diuji. Project dengan dependency atau build belum terbukti jalan (Bun bisa mengunduh paket sendiri untuk sebagian kasus) | `prompts.ts:52`, `ci.ts:31`, `starterConfig` | Kenali jenis project, tambah langkah pasang sebelum CI, batas waktu per perintah | M sampai L |
| T5 | Solution Architect, UI/UX Designer, dan Security Engineer mati di project baru | Perubahan besar dibangun tanpa rancangan arsitektur dan tampilan. Halaman Ground rules menulis area sensitif "always get a plan and a security check", padahal Security mati | `apps/api/src/modules/aidlc/rules.ts:31`, `packages/shared/src/aidlc/org-policy.ts` | Nyalakan ketiganya untuk project baru (Alvien) | S |
| T6 | Percobaan pertama memakai effort `medium`, baru `high` saat mengulang | Percobaan pertama mungkin belum sebaik yang bisa dicapai | `claude.ts:72`, `packages/shared/src/aidlc/model.ts` | Bandingkan `medium` dan `high`, juga Opus 5.6, pada request yang sama sebelum mengganti. Memakan biaya (Alvien) | M |
| T7 | Software Engineer tidak boleh menjalankan tesnya sendiri | Kesalahan kecil baru ketahuan di CI dan memakai satu putaran perbaikan | `claude.ts`, daftar alat per agent | Tunggu sandbox (K3). Jangan dibuka di laptop | L |
| T8 | "Stop AI" berlaku di antara langkah, tidak menghentikan agent yang sedang bekerja. Tanpa batas waktu (PRD 1.27), agent yang macet memegang satu dari dua tempat kerja sampai 24 jam | Orang mengira AI sudah berhenti | `claude.ts:321`, `apps/api/src/kernel/jobs.ts:66` | Hentikan proses agent saat kill switch menyala | M |
| T9 | Biaya panggilan agent yang gagal tidak tercatat untuk sebagian agent | Angka Spending lebih kecil dari yang sebenarnya. Dibutuhkan saat analisis biaya nanti | `engine.ts:519`, `claude.ts` | Bawa meter di error, seperti `StepCostLimit` | S |

Urutan yang disarankan: T3 dan T1 dulu (kecil, langsung terasa), lalu T2 dan T4, lalu keputusan T5 dan T6. T8 dan T9 tidak mengubah
kualitas hasil, tetapi T9 sebaiknya masuk sebelum analisis biaya.

## 5. Yang belum dites, supaya tidak dikira aman

- **Hasil 27 Des 2026 (laptop Haikal, Windows), sesudah uji coba request sampai live.** Isi `bun run check` dijalankan per bagian,
  bukan sebagai satu perintah. Typecheck dan lint berkas yang berubah bersih. E2E tidak dijalankan. `packages/ui` tidak berubah sejak
  B0, jadi angkanya dari B0.

  | Tes | Lulus | Gagal |
  | --- | --- | --- |
  | `apps/engine` | 374 | 0 |
  | `packages/shared` | 729 | 0 |
  | `apps/web` | 1.674 | 5: 4 di `product-capture.test.ts`, 1 di `features/ds/pages.test.ts` |
  | `packages/ui` | 1.264 | 2: `tokens.test.ts` (pemisah folder Windows), `deferred-overlay-dom.test.ts` (tekanan berlaku 5 detik, memuat menunya 6,7 detik di laptop ini; di browser menunya normal) |
  | `apps/api`, modul aidlc | 560 | 1 di `source-push.test.ts`: folder kerja memuat spasi |
  | `apps/api`, modul lain | 1.028 | 61 di `reports`, 3 di `boundaries.test.ts`, 1 di `mappings`, 3 di `audit` (mengisi 200 ribu baris butuh lebih dari 5 detik di laptop ini) |

  Yang di `boundaries` dan `mappings` karena Bun di Windows menolak karakter tertentu pada perintah `bun.cmd`. Tes yang gagal hanya
  saat laptop berat sudah diulang dan lulus. Dua hal yang perlu diketahui kalau tes API dibagi beberapa bagian: worker di dalam
  `kernel/tests/integration/jobs.test.ts` mengambil pekerjaan tes lain di database yang sama; `approvals/tests/integration/recipient-jobs.test.ts` baru lulus sesudah ada tes lain yang menyalakan aplikasinya.
- Connect GitHub: yang dicoba di browser baru alamat yang ditolak. Jalur berhasilnya baru dites dengan jawaban GitHub tiruan.
- Undangan lewat email, sumber GitHub privat, dan batas unggahan lambat belum pernah dibuktikan.
- B1 dan B9 sudah dipakai di satu run nyata dengan Claude (project "Daftar tugas", bagian 2). B8 (foto) belum: dites dengan agent
  tiruan dan worker asli.
- **Diperbaiki 27 Des:** repository yang sudah pernah dikerjakan AI membawa `.aidlc/runs/1` dan seterusnya. Request pertama di project
  barunya dulu menjadi run 1 lagi: agent membaca `request.md` lama, lalu dokumen dan tes terkunci run itu tertimpa. Sekarang nomor
  request mulai sesudah run tertinggi di `main` (`lastRunOnMain`).
- **Diperbaiki 27 Des, dari run itu:** waktu kerja System Analyst terhitung di Triage (layar: Triage 1 menit, Plan 0 detik), dan
  daftar tugas berhenti di "4 of 5 done" karena System Analyst menulis "`bun test` lulus" sebagai tugas Software Engineer, yang tidak
  boleh menjalankan tes. Aturan kedua belum dicoba lagi dengan Claude sungguhan.
- Project baru tidak memanggil Solution Architect dan UI/UX Designer sampai dinyalakan di Settings project.

## 6. Supaya tidak bentrok

- Kabari Alvien nomor yang diambil (B1, K2, dan seterusnya) sebelum mulai. Sesi AI Alvien tidak mengerjakan nomor yang sudah diambil.
- Tampilan mengikuti mockup yang disetujui. Tanpa badge, tanpa gradasi, tombol sejajar. Mockup ada di `docs/aidlc/mockups/`;
  sebagian masih di laptop Alvien, minta kalau tidak ketemu.
- `/aidlc/requests/[id]` sisa 1.655 byte, `/aidlc/projects/[id]` sisa 3.288 byte, dan `/audit/activity` sisa 782 byte dari batas ukurannya. Bagian baru di sana harus dimuat
  sesuai kebutuhan (`next/dynamic`).
- Jangan jalankan `db:reset` atau `db:seed:demo` di database yang dipakai orang lain.
