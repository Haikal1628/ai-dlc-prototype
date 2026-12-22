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

## Status pesanan 19 Desember 2026 ([pesanan-haikal.md](pesanan-haikal.md))

Dikerjakan Haikal (dengan Claude Code) pada 21 Desember 2026 di cabang `feat/g3-contract`, sesudah menggabungkan
`feat/aidlc-poc-scope` (PRD 1.12). Semua diuji dengan agent tiruan saja. Belum di-push.

| Butir | Status | Commit | Yang perlu disambung sesi web |
| --- | --- | --- | --- |
| A1 model bawaan CLI Opus 5.5 | Selesai: `cliModel` memakai `AGENT_MODEL`, `--model` tetap menimpa | ea7f7e39 | Tidak ada |
| A2 aturan sebelum PRD 0.78 dibuang | Selesai: teks bantuan CLI, komentar, `soloDeveloper` dibaca sebagai no-op tanpa menandai versi policy | ea7f7e39 | Tidak ada |
| A3 batas waktu Software Engineer 20 menit | Selesai (`LIMITS.builder`) | ea7f7e39 | Tidak ada |
| A4 batas biaya per langkah | Selesai: `--max-budget-usd` $3 / $1 / $0,50, penyebab parkir `stepCostLimit`, kejadian "Step stopped at its cost limit" membawa biaya langkah | 52d5f081 | Kata Inggris dan Indonesia untuk penyebab, baris percobaan, dan judul sudah masuk katalog; kartu parkir memakai pilihan yang sama dengan `gate`. Tinjau kalimatnya |
| A5 aktivitas agent langsung | Selesai di mesin: `EngineOptions.onActivity(runId, actor, line)`, disensor oleh `redactActivity` (`apps/engine/src/activity.ts`), bukan kejadian run | d59ffe5e | Worker meneruskan `onActivity` ke stream run; terminal "See the work" menampilkannya |
| A6 enam agent | Selesai: Business Analyst dan QA Automation Engineer tidak bisa lagi diberikan ke run baru (`ENGINE_ROLES`), langkah dan kunci tes kedua dihapus, System Analyst membuka `goal-baseline.md` dengan kebutuhan bisnis berbahasa awam. Id keduanya tetap di kontrak bersama | 7d976a3f | Jaring, Stepper, Kantor 3D. Daftar agent di kejadian "Agents for this run" berisi enam agent untuk run baru (PRD 4.5.3 butir 2); run lama yang pernah diberi salah satu dari dua peran itu tetap memuatnya |
| A7 antrean run di CLI | Selesai: 2 run bekerja bersamaan lintas project, antrean 5 per project (yang keenam ditolak), automatic checks satu per satu (`ciSlot`) | 6df5003e | Tidak ada |
| A8 teks kejadian memakai nama tampilan | Selesai: kalimat di `run.ts` dan pesan gate memakai System Analyst / Software Engineer. Teks "Step started" sengaja tetap memakai id agent, karena `detail-model.ts` membacanya | 07d6a1e7, 1fd3ed3e | Penerjemah teks lama di `localize.ts` tetap dipakai untuk log lama |
| B2 G3, deploy, rollback | Dibangun sebelum pesanan ini (d6ab3507), lalu disesuaikan saat digabung: G3 dan rollback diputuskan pengirim request, Product Owner, atau Admin; migrasi dinomori ulang `0045_aidlc_g3` | 929b489e | Tahap deploy di Kantor 3D masih dipetakan sementara (staging dan g3 ke "merge", live ke "done"). Flow di Detail run sudah memuat Test server, Release approval, dan Live untuk run yang masuk deploy (fc8a3d6e); dilihat di browser 21 Des 2026, terang dan gelap, 1440 px. 22 Des 2026, tampilan G3 bagian 8.6: kartu G3 memuat yang didapat pengguna, persetujuan akhir, dan versi yang dipasang lagi bila gagal (`production` di detail run); versi sebelumnya dan perintah rilis sesudah live; panel Rolled back dengan Send a fix request. **Belum:** "Where it goes" di kartu G3 dan grafik kesehatan production 15 menit (perlu perubahan kontrak dan pengecekan berkala) |
| B3 bagian 1: Area (kontrak 0.79 butir 3) | Selesai: `areas` dan `sharedPaths` dibaca dari `main` dengan lima penolakan kontrak; area run ditetapkan saat run mulai dan disimpan di run serta kejadian "Request snapshot taken"; gate mengembalikan perubahan di luar area ke Software Engineer sebagai rework ("Change outside the area"); kode bersama diizinkan, dicatat "Touches shared code", dan memindah run jalur ringan ke jalur penuh; prompt System Analyst dan Software Engineer memuat area; CLI `submit --area <id>`; API mengirim id bagian ke mesin | 21ed6f5d | Kartu G1 dan G2 menampilkan file bersama dari kejadian "Touches shared code"; kata untuk tiga judul baru sudah masuk katalog (tinjau kalimatnya). File yang tidak masuk area mana pun dan bukan kode bersama (misalnya folder `test/` di luar area) juga ditolak: area perlu memuat folder tesnya |
| B3 bagian 2 dan 3: folder kerja per run (git worktree), batas per part, peringatan bentrok di G1 (kontrak butir 4) | Belum dibangun | | |
| B1, B4, C1 sampai C4, D1, D2 | Belum dibangun | | |

Belum dicoba dengan Claude sungguhan, khusus pesanan ini: (1) A4 mengenali batas biaya dari `subtype: "error_max_budget_usd"`
pada jawaban CLI, yang baru diuji dengan jawaban tiruan; (2) A1 membuat `real-cli.ts` memakai Opus 5.5 secara bawaan, jadi
satu run nyata lebih mahal daripada saat bawaannya Sonnet; (3) prompt System Analyst yang baru (A6).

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
- Seluruh pemeriksaan: `bun run check`. Di Windows ada tes yang merah karena lingkungan, bukan karena modul aidlc (dicek
  21 Des 2026): 5 tes web (path `c:` dan akhir baris CRLF) dan 91 tes API di luar modul aidlc (reports, approvals,
  mappings, audit, tes arsitektur yang membaca path dengan garis miring terbalik). Di Linux dan macOS belum dicek.
