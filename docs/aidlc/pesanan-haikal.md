# Pesanan untuk mesin agent (Haikal), 19 Desember 2026

Ringkasan semua pekerjaan `apps/engine` yang sudah diputuskan Alvien sampai PRD 1.05, dalam satu tempat. Aturan lengkap
tetap di [PRD-AI-DLC.md](PRD-AI-DLC.md); status per butir dicatat di [handoff-mesin-agent.md](handoff-mesin-agent.md).
Dua kontrak yang sudah disetujui dan tidak diulang di sini: [kontrak-agent-0.79.md](kontrak-agent-0.79.md) (sinkron sebelum
merge, Parts, folder kerja per run, server test per run, GitHub Actions) dan [kontrak-g3.md](kontrak-g3.md) (G3, deploy,
rollback).

**Pesanan terbaru (30 Desember 2026)** ada di PRD [bagian 19](PRD-AI-DLC.md): agent menyelesaikan sendiri kebuntuan QA, lalu rancangan produk
sebelum request. Aturan main di bagian 0 berlaku juga untuk itu.

Setiap butir punya: apa, kenapa (sumber di PRD), di mana (file), kontrak bersama yang berubah, kapan dianggap selesai, dan
apa yang dikerjakan sesi web sesudahnya supaya integrasinya tinggal sambung.

## 0. Aturan main supaya integrasi ke web gampang

1. **Kontrak bersama lewat design dulu.** Perubahan di `packages/shared/src/aidlc` (tahap, keputusan, kejadian, `ParkCause`,
   konfigurasi proyek) diusulkan ke design, disetujui Alvien, baru dibangun. Butir di dokumen ini yang menyebut perubahan
   kontrak sudah disetujui; bentuk persisnya boleh Haikal usulkan di PR.
2. **Kejadian lama tetap terbaca.** `EVENT_SCHEMA_VERSION` sekarang 4 (`events.ts:22`). Field baru selalu opsional. Naikkan
   versi hanya bila field lama berubah arti, dan `parseEvent` tetap menerima versi lama.
3. **Judul kejadian jangan diganti.** Web mencocokkan judul bahasa Inggris di kode (`detail-model.ts`, `g2-model.ts`) dan di
   katalog dua bahasa (`title.*` di `i18n/en.ts` dan `id.ts`). Judul baru wajib masuk `EVENT_TITLES`
   (`packages/shared/src/aidlc/event-titles.ts`); tes `test/event-titles-engine.test.ts` sudah menjaganya. Kalau judul
   lama memang harus berubah, tulis di PR supaya web ikut menyesuaikan.
4. **Teks yang tampil ke orang tanpa istilah teknis (PRD 1.05).** Field `text` kejadian tampil apa adanya di Activity.
   Kalimat baru jangan memakai G1, G2, Goal Baseline, Verified PR, CI, atau id agent mentah (`Builder`, `Planner`). Pakai:
   plan approval, final approval, the agreed plan, checked change, automatic checks, dan nama jabatan (Software Engineer,
   System Analyst, QA Engineer). Web yang mengganti istilah di judul lama lewat katalognya.
5. **API mesin yang dipakai worker jangan dipecah.** Worker API mengimpor langsung `agents`, `ci`, `engine`, `claude`,
   `project`, `stub` (`apps/api/src/modules/aidlc/worker.ts:10-15`) dan memanggil `Engine.step()`. Tambah opsi di
   `EngineOptions`, jangan ganti tanda tangan yang ada.
6. **Tes hanya dengan agent tiruan.** `cd apps/engine && bun test`, tanpa jaringan dan tanpa panggilan Claude
   (`test/boundaries.ts`). `RUN_STORE_CONTRACT` juga dijalankan terhadap `PgRunStore` di API, jadi perubahan `RunStore`
   harus lolos di sana. Uji dengan Claude sungguhan memakan kuota: setiap batch minta izin Alvien dulu.
7. **Model:** semua agent memakai Opus 5.5 (`AGENT_MODEL = "claude-opus-5-5"`, `packages/shared/src/aidlc/model.ts:6`).
   Tidak ada pengaturan model per agent di web; bawaan saja (Alvien, 19 Des 2026).
8. **Agent enam** (PRD 1.06, semula delapan): System Analyst (`Planner`), Solution Architect, UI/UX Designer,
   **Software Engineer** (`Builder`, mengerjakan frontend, backend, database, dan DevOps, tidak berubah), Security
   Engineer, QA Engineer. Business Analyst digabung ke System Analyst, QA Automation Engineer dihapus (butir A6).
   Tidak ada agent tambahan per bidang.
9. **Selesai satu butir:** tes hijau, `handoff-mesin-agent.md` diperbarui (status, commit, yang belum dicoba dengan Claude),
   lalu kabari Alvien supaya sesi web mengerjakan bagian sambungnya.

## 1. Urutan yang disarankan

| Urutan | Butir | Ukuran | Kenapa urutan ini |
| --- | --- | --- | --- |
| 1 | A1 sampai A7 (rapikan, batas, enam agent, antrean CLI) | Kecil, sehari | Murah, langsung terasa, tidak menunggu siapa pun |
| 2 | B3 Parts dan folder kerja per run | Besar | Membuka run paralel per part di dalam satu project (PRD 1.08, dinaikkan) |
| 3 | B1 sinkron sebelum merge dan kunci merge | Sedang | Mencegah `main` rusak saat dua run paralel lolos sendiri-sendiri |
| 4 | B4 server test per run | Sedang | Alamat coba di G2 "Try it, then approve" (PRD 1.10, dinaikkan) |
| 5 | B2 G3, deploy, rollback | Besar | Kontrak sudah ada; web menunggu tahap baru |
| 6 | C1 sampai C4 (data untuk kartu dan tampilan) | Sedang | Bisa paralel dengan B, kontraknya kecil |
| 7 | D1, D2 | Menunggu izin | Butuh kuota atau akun |

## A. Kecil, bisa langsung

### A1. Model bawaan CLI ke Opus 5.5 (H8)
- **Apa:** `real-cli.ts:28` masih `opt.model || "sonnet"`. Ganti bawaannya ke `AGENT_MODEL` dari shared; `--model` tetap bisa
  menimpa.
- **Sumber:** PRD 0.89, Alvien: "opus aja", "yaudah bikin default aja dulu".
- **Selesai bila:** tes CLI memeriksa bawaan `claude-opus-5-5`.
- **Web:** tidak ada; worker sudah memakai `AGENT_MODEL`.

### A2. Buang aturan sebelum PRD 0.78 (H9)
- **Apa:** sisa aturan lama "Approver yang bukan peminta", "satu Owner dan dua Approver", dan pemisahan tugas:
  `cli.ts:6`, `cli.ts:38` (teks bantuan g2), `engine.ts:58`, `project.ts:48-58` (`soloDeveloper` tetap dibaca sebagai
  no-op supaya `project.json` lama tetap jalan). Aturan sekarang: peminta boleh memutuskan G1 dan G2 request-nya sendiri,
  Product Owner project dan Admin boleh memutuskan request mana pun; Superadmin tanpa peran project ditolak.
- **Sumber:** PRD 0.78, bagian 4.3 dan 4.4; kontrak-agent-0.79 butir 1.
- **Selesai bila:** tidak ada tes yang mengharapkan penolakan lama; teks bantuan CLI sesuai aturan baru.
- **Web:** tidak ada.

### A3. Batas waktu Builder 20 menit
- **Apa:** `claude.ts:49-58` LIMITS: builder dari 40 giliran / 15 menit menjadi 40 / **20 menit**. Yang lain tetap.
- **Sumber:** PRD 0.98, bagian 7 (dari laporan riset angka operasional PoC).
- **Selesai bila:** tes LIMITS memeriksa nilai baru.

### A4. Batas pengaman biaya per langkah
- **Apa:** pasang `--max-budget-usd` per panggilan agent: Software Engineer $3, System Analyst dan QA Engineer $1, agent lain
  $0,50. Langkah yang menyentuhnya **diparkir** dengan penyebab baru `stepCostLimit` dan teks "This step reached its cost
  limit." Ini pagar pengaman per langkah, **bukan** batas per run: batas $1 per run tetap hanya memberi peringatan dan run
  jalan terus (PRD 0.64; komentar di `claude.ts:18` perlu diperbarui supaya keduanya tidak tertukar).
- **Sumber:** PRD 0.98, bagian 7 dan keputusan 20.
- **Kontrak bersama:** `ParkCause` di `run.ts:32-35` bertambah `stepCostLimit`; judul kejadian baru di `EVENT_TITLES`.
  Pilihan di kartu parkir sama seperti `gateFailed` (coba lagi, rencana baru, tutup).
- **Selesai bila:** tes dengan agent tiruan yang melaporkan biaya lewat batas: run diparkir dengan penyebab itu, biaya
  langkah tercatat di kejadian.
- **Web:** kartu parkir dan katalog teks untuk penyebab baru (sesi code).

### A5. Aktivitas agent langsung ke web ("Intip pekerjaan")
- **Apa:** `claude.ts` sudah punya `onActivity` (`:120`, `:271`), tapi worker tidak memakainya, jadi web tidak pernah melihat
  apa yang sedang dikerjakan agent. Sediakan `EngineOptions.onActivity(runId, actor, line)` yang diteruskan ke agent
  Claude, dengan **penyensoran** secret, token, dan data pribadi sebelum baris keluar (NFR-02; pakai aturan
  `packages/shared/src/log-redact.ts`). Baris aktivitas bukan kejadian run: tidak masuk log run dan tidak menaikkan `seq`.
- **Sumber:** PRD 12.11 "PoC nyata" (isi live view dari luar proses agent, disensor).
- **Selesai bila:** tes dengan runner tiruan yang mengeluarkan baris berisi token palsu: baris sampai ke `onActivity`
  dalam keadaan tersensor.
- **Web:** worker mengirim baris ke stream run dan terminal "See the work" menampilkannya (sesi code). Uji nyata satu run
  di bawah $0,20 dengan izin Alvien.

### A6. Enam agent: Business Analyst digabung, QA Automation Engineer dihapus (PRD 1.06)

- **Kenapa:** System Analyst sudah menulis tes yang dikunci sebelum build, dan tes itu terlihat di G1. Tes kedua dari
  QA Automation dikunci sesudah G1 (`engine.ts` `relock`) tanpa pernah dilihat manusia. Riset:
  `D:/Magang/ai-dlc/reports/Susunan peran tim produk software.md`.
- **Ubah:** Orchestrator tidak lagi menugaskan `BusinessAnalyst` dan `TestAutomation` (keduanya dibuang dari daftar
  agent run dan dari `--roles all`); hapus langkah `TestAutomation` dan `relock` sesudahnya; urutan setelah G1 menjadi
  UI/UX Designer (bila ada task tampilan) lalu Software Engineer.
- **Prompt System Analyst:** tulis dulu kebutuhan bisnis berbahasa awam (tanpa istilah teknis) di awal
  `goal-baseline.md`, karena itu yang dibaca Product Owner di G1. `requirements.md` tidak dibuat lagi.
- **Jangan ubah:** id `BusinessAnalyst` dan `TestAutomation` di kontrak bersama tetap ada supaya run lama tetap
  terbaca (aturan 0.2). Software Engineer tidak berubah sama sekali.
- **Selesai bila:** tes dengan agent tiruan menunjukkan jalur penuh tanpa kedua langkah itu, dan tes terkunci tetap
  dicek tidak berubah sampai QA. Web menyesuaikan jaring, Stepper, dan Kantor 3D sendiri.

### A8. Teks kejadian memakai nama tampilan agent (PRD 1.09)

- **Kenapa:** teks kejadian di `packages/shared/src/aidlc/run.ts` masih menyebut Planner, Builder, dan Business Analyst
  (misalnya "The Builder retries.", "Next: Business Analyst, then Planner and G1."). Teks ini disimpan di log dan tampil di
  layar. Web sementara menerjemahkannya saat ditampilkan (sesi code), tanpa mengubah log.
- **Ubah:** teks baru memakai nama tampilan (System Analyst, Software Engineer, QA Engineer) dan urutan enam agent; triage tidak
  lagi menyebut Business Analyst. Id agent di kode tidak diganti (aturan 0.2).
- **Selesai bila:** tes kontrak membaca semua judul dan pesan kejadian dan tidak menemukan "Planner", "Builder", atau
  "Business Analyst" di teks untuk pengguna.

### A7. Antrean run di CLI engine mengikuti keputusan 14

- **Kenapa:** worker aplikasi sudah memakai aturan antrean sendiri (`apps/api/src/modules/aidlc/rules.ts`, commit `f8c6fe8`):
  satu run berjalan per project, antrean maksimal 5, 2 slot langkah agent dan 1 slot CI untuk seluruh aplikasi. CLI engine
  masih memakai `DEFAULT_RUN_CAP = 3` di `fleet.ts`.
- **Ubah:** samakan angka di `fleet.ts` dengan `rules.ts` (per project 1, antrean 5, langkah agent 2, CI 1; sesudah B3 jadi: per part 1, PRD 1.08).
- **Selesai bila:** tes fleet dengan agent tiruan membuktikan run kedua di project yang sama menunggu sampai run pertama
  selesai, dan antrean keenam ditolak.

## B. Kontrak sudah ada, tinggal dibangun

### B1. Sinkron sebelum merge dan kunci merge per project (H2)
- **Apa dan bagaimana:** [kontrak-agent-0.79.md](kontrak-agent-0.79.md) butir 2. Ringkasnya: sebelum merge, cabang run
  disinkronkan ke `main` terbaru, automatic checks dan QA diulang, merge memegang kunci per project. Bentrok teks tetap
  diparkir `mergeConflict` (sudah ada, `engine.ts:612-617`), pengecekannya pindah ke langkah sinkron.
- **Kontrak bersama:** kejadian "Synced with main" (judul baru di `EVENT_TITLES`), field `effect` `rebase` dan `lock` sudah
  ada di `run.ts:42`.
- **Selesai bila:** tes dua run yang masing-masing lolos tapi rusak bila digabung: run kedua gagal di langkah sinkron, bukan
  di `main`.
- **Web:** mode jaring menunjukkan automatic checks dan QA bekerja lagi dengan "Re-checked with the latest app"; Activity
  menampilkan kejadian sinkron.

### B2. G3, deploy, dan rollback (H1)
- **Apa dan bagaimana:** [kontrak-g3.md](kontrak-g3.md) dan PRD 8.6. Tahap baru `staging`, `g3`, `releasing`, `live`,
  `rolledBack` (`stages.ts:5`), keputusan `g3` (rilis, tahan, batalkan) oleh peminta, Product Owner, atau Admin; kejadian
  `command` per langkah deploy dan `health`; staging hanya di `127.0.0.1`; tidak pernah rilis otomatis.
- **Selesai bila:** tes dengan perintah deploy tiruan: sehat sampai `live`, tidak sehat sampai `rolledBack`, tanpa `deploy`
  berhenti di `merged` dengan "This project has no deploy set up".
- **Web:** worker menerima tahap dan keputusan baru, kartu G3 (mockup `g3-release.html`), langkah Test server, Release
  approval, Live, tombol "Roll back", terminal deploy di See the work. Lalu satu uji end to end dengan Claude sungguhan
  (sekitar $0,04, izin Alvien).

### B3. Parts dan folder kerja per run (H3)
- **Apa dan bagaimana:** [kontrak-agent-0.79.md](kontrak-agent-0.79.md) butir 3 dan 4. Mesin membaca bagian aplikasi
  (`Part {id, name, sentence, paths}`, `packages/shared/src/aidlc/parts.ts:10`; API menulis `areas` dan `sharedPaths` ke
  `.aidlc/project.json`, `apps/api/src/modules/aidlc/parts-git.ts`), agent hanya menulis di area request-nya, kode bersama
  memindah run ke jalur penuh; setiap run bekerja di folder kerja sendiri (git worktree); batas run per part (PRD 1.08); peringatan
  bentrok dini di G1 ("Run #n also changes …").
- **Penting untuk integrasi:** worker mengunci per run, sedangkan mesin sekarang menganggap satu folder kerja per project
  (`engine.ts:41`, `:127-131`). Dengan folder kerja per run, kunci per run di worker menjadi benar; tanpa itu, dua job paralel
  di satu project bisa bertabrakan.
- **Angka (PRD 1.08, keputusan 14 diubah):** secara global 2 langkah agent bersamaan dan automatic checks satu per satu; **per part**
  1 run berjalan dan antrean FIFO 5; run yang menyentuh lebih dari satu part atau kode bersama berjalan sendirian sesudah
  semua part kosong. Part berbeda dalam satu project berjalan bersamaan (sebelumnya PRD 0.98: per project 1 run, antrean 5). `DEFAULT_RUN_CAP = 3` (`fleet.ts:14`) disesuaikan.
- **Web:** baris "Run #n also changes" di kartu G1, nama bagian di daftar dan detail run (sudah ditampilkan dari
  `aidlc_runs.area`).

### B4. Server test per run sebelum persetujuan akhir (H4)
- **Apa dan bagaimana:** [kontrak-agent-0.79.md](kontrak-agent-0.79.md) butir 5. Sesudah QA lulus, mesin menyalakan server
  test di `127.0.0.1` dari folder kerja run, mencatat alamat dan cek kesehatannya, dan mematikannya saat run selesai.
- **Web:** kotak "Try it" dengan alamat di kartu persetujuan akhir.

## C. Data untuk kartu dan tampilan

### C1. Rencana terstruktur untuk kartu persetujuan rencana (H5)
- **Apa:** selain `goal-baseline.md`, System Analyst menulis versi terstruktur yang divalidasi skema: `build` (satu
  kalimat), `criteria[]` (sama dengan tes terkunci), `notIncluded[]`, `fields[]` (frontend, backend, database, DevOps),
  diikat ke `baselineVersion` yang sama.
- **Sumber:** PRD 12.13 butir 1.
- **Selesai bila:** output tidak valid tidak membuat run gagal; kartu cukup menampilkan "Plan not available in short form".
- **Catatan:** fakta bukti untuk kartu persetujuan akhir (PRD 12.13 butir 2) sudah ditulis mesin (`EvidenceFacts`,
  `evidence.ts:7`) dan dibaca web. Tidak perlu dikerjakan ulang.
- **Web:** kartu persetujuan rencana membaca field ini.

### C2. Jawaban yang disarankan pada pertanyaan agent (H12)
- **Apa:** `Question` (`run.ts:93`) mendapat `suggested` (nomor pilihan, opsional) dan `suggestedWhy` (satu kalimat).
  Tidak pernah diisi untuk pertanyaan yang mengubah cakupan atau tes terkunci.
- **Sumber:** PRD 12.13 butir 3.
- **Web:** kartu menandai pilihan "AI suggests" dan memilihnya lebih dulu; jawaban tetap ditekan orang.

### C3. Label bidang di kejadian Software Engineer (H11)
- **Apa:** kejadian kerja Software Engineer membawa bidang yang sedang dikerjakan (`frontend`, `backend`, `database`,
  `devops`), dari `fields[]` di C1 atau dari path file yang diubah. Field opsional baru di `RunEvent`.
- **Sumber:** PRD 1.01 dan bagian 12.12 (monitor 3D menampilkan label bidang).
- **Web:** monitor Software Engineer di Kantor 3D menampilkan labelnya.

### C4. Hasil UI/UX, biaya per agent, dan QA per kriteria secara langsung (H6)
- **Apa:** (a) UI/UX Designer menyimpan sketsa layar sebagai artefak di folder run (`ARTIFACTS`, `events.ts:237-251`);
  (b) biaya per agent sudah ada di kejadian, pastikan setiap kejadian agent membawa `cost`, `ms`, `model`; (c) QA menulis
  status tiap kriteria saat diperiksa, tidak hanya di akhir.
- **Sumber:** PRD 4.5.3 butir 4 dan 12.11.
- **Web:** tampilan dokumen UI/UX di See the work, biaya per meja di mode jaring, centang kriteria yang muncul satu per satu.

## D. Menunggu izin Alvien

### D1. Agent pemeriksa rencana (H13)
- **Apa:** peran terpisah dari System Analyst, prompt sendiri, alat hanya-baca. Masukan: permintaan asli dan rencana
  terstruktur (C1). Keluaran tervalidasi: `recommend` (`approve` atau `change`, tidak pernah `reject`), `reasons[]` (2 sampai
  3), `check[]`. Biaya per keputusan dicatat.
- **Sumber:** PRD 12.13 butir 4, keputusan 24 tahap 2. Panggilan nyata butuh izin kuota.

### D2. Pindah ke GitHub Actions dan keamanan (H7)
- **Apa:** [kontrak-agent-0.79.md](kontrak-agent-0.79.md) butir 6 (organization `new-order-aidlc`), PRD bagian 9 SEC-02 sampai
  SEC-11: tiga job terpisah per langkah agent, konfigurasi agent hanya dari branch utama, label kill switch dicek di setiap
  job, **SEC-08: komentar HTML di isi request disanitasi** sebelum agent membacanya (bisa dikerjakan lebih dulu, tanpa
  Actions).
- **Butuh:** akun, kuota, dan repo pilot dari Alvien (keputusan 1, 4).
- **Web sesudahnya:** API menyinkronkan status run dari GitHub (FR-PL-08).

### Juga perlu keputusan sebelum dinyalakan di web
- Tiga peran bersyarat (Solution Architect, UI/UX Designer, Security Engineer; sejak PRD 1.06) sudah dibangun tapi **mati secara bawaan** (`roles`, CLI `--roles all`). Worker belum menyalakannya.
  Menyalakannya di worker menunggu uji perbandingan dengan Claude sungguhan (keputusan 26) dan izin kuota.

## Yang dibatalkan, jangan dikerjakan
- **H10 agent tambahan per bidang** (Database Engineer, DevOps Engineer, `fields[]` untuk memanggil agent lain): dibatalkan
  PRD 1.01. `fields[]` tetap ada, tapi hanya sebagai label (C1, C3).
- **H14 ganti nama agent ke Full Stack Developer:** dibatalkan PRD 1.02. Namanya tetap Software Engineer.

## Ringkasan peta sambungan mesin ke web

| Mesin menulis | Lewat | Web membaca di |
| --- | --- | --- |
| Kejadian run (`RunEvent`) | `RunStore.save` ke `aidlc_run_events` (`PgRunStore`, `apps/api/src/modules/aidlc/store.ts`) | `GET runs/:id/events`, Activity, mode jaring, Kantor 3D |
| Status run (`RunRecord`) | `RunStore.save` ke `aidlc_runs.record` | `GET runs/:id`, kartu keputusan, stepper |
| Sinyal perubahan | `runChanged` sesudah `save` | stream `GET /v1/spaces/:id/aidlc/stream` (hanya `{id, seq}`) |
| Keputusan orang | tidak ditulis mesin; API mencatatnya di `aidlc_decisions` lalu mengantrekan job `aidlc.advance`, dan worker meneruskannya ke mesin | Decisions, riwayat |
| Aktivitas langsung (A5) | `onActivity`, belum disambung | terminal See the work |
