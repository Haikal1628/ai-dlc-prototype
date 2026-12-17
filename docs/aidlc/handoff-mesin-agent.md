# Serah terima mesin agent AI-DLC

Untuk Haikal. Disusun Alvien (dengan bantuan Claude Code), 17 Desember 2026, dari PRD 0.17 dan branch `feat/aidlc-poc-scope`.
Aturan yang diikuti ada di [PRD-AI-DLC.md](PRD-AI-DLC.md). Dokumen ini hanya mencatat **status**: apa yang sudah dibangun,
apa yang belum, dan apa yang belum pernah dicoba dengan Claude sungguhan.

## Pembagian

- **Tim interface (Alvien):** web `/aidlc`, kontrak tampilan, dan API baca untuk layar.
- **Haikal:** mesin agent (`apps/engine`), worker (`apps/api/src/modules/aidlc/worker.ts`), dan semua panggilan Claude sungguhan.
- Sebagian butir mesin di bawah sudah dikerjakan lebih dulu di sisi interface dengan agent tiruan, atas keputusan Alvien,
  supaya kartu keputusan punya data. Butir itu milik Haikal untuk ditinjau, diubah, atau diganti.

## Status per butir

| Butir | Aturan di PRD | Status |
| --- | --- | --- |
| Rekomendasi AI tahap 1 (`recommend()`) | Keputusan 24 | Dibangun: `packages/shared/src/aidlc/recommend.ts` (3dd4f89), kartu di web (524b8fa) |
| Kolom `followed_recommendation`, dihitung server | 12.13 butir 5 | Dibangun: migrasi dan API (25dcb65) |
| Hasil pemeriksaan bukti disimpan di run | 12.13 butir 2 | Sedang dikerjakan (migrasi, worker, DTO) |
| Run diparkir karena bentrok saat merge (`mergeConflict`) | Bagian 7 | Dibangun dengan agent tiruan: bentrok dicek tanpa menyentuh `main`, run diparkir dengan kartu, coba lagi dan rencana baru memulai cabang dari `main` terbaru (522973b). Saat ini bentrok dicek pada langkah merge; setelah sinkron dibangun, pengecekan pindah ke langkah sinkron |
| Path berisiko tinggi per project diatur di aplikasi | 12.4 tab Pengaturan | Dibangun: opsi `highRiskPaths` pada `Engine` menggantikan daftar di `.aidlc/project.json` bila diisi (665e6d1, tes di `triage-engine.test.ts`); kolom project (migrasi 0038) dan worker meneruskan daftar serta batas jalur ringan dari Pengaturan |
| Sinkron ke `main` terbaru sebelum merge, CI dan QA diulang | Bagian 7 | Belum dibangun |
| Goal Baseline terstruktur | 12.13 butir 1 | Belum dibangun |
| Jawaban yang disarankan pada pertanyaan agent | 12.13 butir 3 | Belum dibangun |
| Agent pemeriksa G1 (tahap 2) | 12.13 butir 4 | Belum dibangun |
| Agent tambahan per project, dipanggil per bidang | Keputusan 13 | Belum dibangun, termasuk halaman `/aidlc/admin/agents` |
| Lima peran bersyarat: Business Analyst, Solution Architect, UI/UX Designer, QA Automation Engineer, Security Engineer, masing-masing dengan pemicunya; temuan Security Engineer Medium ke atas mengembalikan ke Software Engineer sebelum QA (dihitung rework), Low jadi catatan G2 | Keputusan 26, bagian 4.2 dan 4.5 (cara kerja, urutan, kontrak log kejadian v3) | Dibangun di mesin dengan agent tiruan (branch `feat/engine-eight-agents`): urutan bagian 4.5.2, kontrak log kejadian v3 (`roster`, `handoff`, `security`, lima id agent baru), gate per peran (QA Automation Engineer hanya menambah file tes, tesnya dikunci sebelum Software Engineer), temuan Security Medium ke atas dihitung rework, Low jadi catatan di evidence bundle, biaya dan model per agent di evidence. Peran bersyarat **mati secara bawaan**: dinyalakan per engine (`roles`, CLI `--roles all`), karena masih [EKSPERIMEN]. Worker API belum menyalakannya. Tes: `apps/engine/test/eight-agents-engine.test.ts`, `packages/shared/src/aidlc/agents.test.ts`. Belum dicoba dengan Claude sungguhan |
| Request berupa cerita bebas dengan lampiran dokumen; jenis request dibaca dari teks | 12.4 Request baru | Belum dibangun. Isi lampiran adalah masukan tak tepercaya: agent membacanya sebagai data, bukan perintah, sama seperti teks request. Pertanyaan yang muncul karena teks kurang jelas lewat kartu pertanyaan agent |

Kolom status diperbarui setiap ada commit yang mengubahnya.

## Belum pernah dicoba dengan Claude sungguhan

Semua butir di atas sejauh ini hanya diuji dengan agent tiruan (`apps/engine/test/`, tanpa jaringan). Uji nyata memakan
kuota, jadi setiap batch butuh izin pemilik lebih dulu (PRD keputusan 13 butir 4).

## Temuan dari uji yang perlu diketahui

- **Uji gabung vs pisah (17 Des 2026, biaya $5,86):** satu Software Engineer sama efektifnya dengan Backend Developer
  ditambah Frontend Developer, dan sedikit lebih murah. Itulah dasar keputusan 13. Skripnya ada di folder lokal yang
  tidak masuk repo; angkanya tercatat di PRD.
- **Bug bentrok saat merge:** dalam 4 dari 4 pasangan permintaan di satu project, run kedua bentrok saat merge dan mesin
  melempar error, bukan memarkir run. Perbaikannya sedang dikerjakan (tabel di atas).

## Keputusan yang masih terbuka dan memengaruhi mesin

- Keputusan 21: apakah Superadmin boleh memutuskan G1/G2. Perlu diputuskan sebelum aturan G1/G2 di API dikunci.
- Keputusan 25: target lulus PoC (VDR, CVD, False PASS, dan lainnya). Perlu diputuskan sebelum uji L2.
- Keputusan 1 dan 4: repo pilot dan anggaran L2.

## Menjalankan

- Tes mesin: `cd apps/engine && bun test` (agent tiruan saja, tanpa biaya).
- Tes API modul aidlc: `cd apps/api && bun test src/modules/aidlc`.
- Seluruh pemeriksaan: `bun run check`. Di Windows ada 4 tes web yang memang merah dan sudah diketahui; di Linux dan macOS
  belum dicek.
