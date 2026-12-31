# Serah terima mesin agent AI-DLC

> Status terbaru, sisa pekerjaan, dan yang perlu dikembangkan ada di [update-haikal.md](update-haikal.md) (24 Desember 2026).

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
| Hasil pemeriksaan bukti disimpan di run | 12.13 butir 2 | Dibangun: `EvidenceFacts` (`packages/shared/src/aidlc/evidence.ts`), ditulis mesin dan dibaca kartu persetujuan akhir |
| Run diparkir karena bentrok saat merge (`mergeConflict`) | Bagian 7 | Dibangun dengan agent tiruan: bentrok dicek tanpa menyentuh `main`, run diparkir dengan kartu, coba lagi dan rencana baru memulai cabang dari `main` terbaru (522973b). Saat ini bentrok dicek pada langkah merge; setelah sinkron dibangun, pengecekan pindah ke langkah sinkron |
| Path berisiko tinggi per project diatur di aplikasi | 12.4 tab Pengaturan | Dibangun: opsi `highRiskPaths` pada `Engine` menggantikan daftar di `.aidlc/project.json` bila diisi (665e6d1, tes di `triage-engine.test.ts`); kolom project (migrasi 0038) dan worker meneruskan daftar serta batas jalur ringan dari Pengaturan |
| Sinkron ke `main` terbaru sebelum merge, CI dan QA diulang | Bagian 7 | Dibangun dengan agent tiruan (11a23451), lihat B1 di bawah |
| Goal Baseline terstruktur | 12.13 butir 1 | Dibangun dengan agent tiruan (d1b49d6b, 51996dd1), lihat C1 di bawah |
| Jawaban yang disarankan pada pertanyaan agent | 12.13 butir 3 | Dibangun dengan agent tiruan (51996dd1), lihat C2 di bawah |
| Agent pemeriksa G1 (tahap 2) | 12.13 butir 4 | Belum dibangun |
| Agent tambahan per project, dipanggil per bidang | Keputusan 13 | Dibatalkan PRD 1.01 (H10 di pesanan-haikal.md): Software Engineer mengerjakan semua bidang |
| Lima peran bersyarat: Business Analyst, Solution Architect, UI/UX Designer, QA Automation Engineer, Security Engineer, masing-masing dengan pemicunya; temuan Security Engineer Medium ke atas mengembalikan ke Software Engineer sebelum QA (dihitung rework), Low jadi catatan G2 | Keputusan 26, bagian 4.2 dan 4.5 (cara kerja, urutan, kontrak log kejadian v3) | Dibangun di mesin dengan agent tiruan (branch `feat/engine-eight-agents`): urutan bagian 4.5.2, kontrak log kejadian v3 (`roster`, `handoff`, `security`, lima id agent baru), gate per peran (QA Automation Engineer hanya menambah file tes, tesnya dikunci sebelum Software Engineer), temuan Security Medium ke atas dihitung rework, Low jadi catatan di evidence bundle, biaya dan model per agent di evidence. Peran bersyarat **mati secara bawaan**: dinyalakan per engine (`roles`, CLI `--roles all`), karena masih [EKSPERIMEN]. Worker API belum menyalakannya. Tes: `apps/engine/test/eight-agents-engine.test.ts`, `packages/shared/src/aidlc/agents.test.ts`. Belum dicoba dengan Claude sungguhan |
| Request berupa cerita bebas dengan lampiran dokumen; jenis request dibaca dari teks | 12.4 Request baru | Belum dibangun. Isi lampiran adalah masukan tak tepercaya: agent membacanya sebagai data, bukan perintah, sama seperti teks request. Pertanyaan yang muncul karena teks kurang jelas lewat kartu pertanyaan agent |

Kolom status diperbarui setiap ada commit yang mengubahnya.

## Status pesanan 19 Desember 2026 ([pesanan-haikal.md](pesanan-haikal.md))

Dikerjakan Haikal (dengan Claude Code) pada 21 Desember 2026 di cabang `feat/g3-contract`, sesudah menggabungkan
`feat/aidlc-poc-scope` (PRD 1.12), lalu dilanjutkan 22 Desember 2026. Semua diuji dengan agent tiruan saja.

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
| B1 sinkron sebelum merge | Selesai: cabang run dibawa ke `main` terbaru, automatic checks dan QA diulang, merge memegang kunci; tanpa file yang sama merge memakai persetujuan yang ada, selain itu kembali ke G2 | 11a23451 | Kata untuk kejadian baru sudah masuk katalog |
| B3 bagian 2 dan 3 | Selesai: folder kerja per run (git worktree), satu run per part dengan antrean 5, run lintas part jalan sendirian, peringatan bentrok di kartu G1; migrasi `0046_aidlc_part_slot` | 11a23451 | Tidak ada |
| B4 server test per run | Selesai: menyala sesudah QA lulus di `127.0.0.1`, alamatnya di kotak "Try it" kartu persetujuan akhir | e66cdf23 | Tidak ada |
| C1 rencana singkat, C2 jawaban yang disarankan | Selesai: `plan-summary.json` tervalidasi, dan `suggested` dengan `suggestedWhy` (tidak pernah untuk perubahan cakupan atau tes terkunci) | d1b49d6b, 51996dd1 | Tinjau kalimat di kartu |
| C3 label bidang, C4 a sketsa UI/UX, C4 b model per kejadian berbiaya | Selesai: sketsa disimpan sebagai `sketch.svg` tanpa skrip dan muatan luar, bukan HTML | 48ef130a, 0facb54b | Tidak ada |
| C4 c QA per kriteria | Sebagian: saat verdict masuk, tampilan membuka hasil tiap kriteria satu per satu. Mesin masih menulis semua kriteria sekaligus di akhir | 14569be8 | Hasil per kriteria selama QA bekerja perlu rancangan (simpan di tengah langkah) |
| SEC-08 (dari D2) | Selesai untuk isi request: komentar HTML diganti tanda "(hidden comment removed)" di prompt, `request.md`, dan evidence bundle; request di aplikasi tetap seperti dikirim | fad86d50 | Tidak ada |
| D1, D2 selain SEC-08 | Belum dibangun, menunggu izin Alvien | | |

Belum dicoba dengan Claude sungguhan, khusus pesanan ini: (1) A4 mengenali batas biaya dari `subtype: "error_max_budget_usd"`
pada jawaban CLI, yang baru diuji dengan jawaban tiruan. Opus 5.5 sebagai bawaan (A1) dan prompt System Analyst yang baru (A6)
sudah dipakai di dua run nyata pada 22 Des 2026 (PRD bagian 18.7).

## Status pesanan 30 Desember 2026 (PRD bagian 19)

Dikerjakan Haikal (dengan Claude Code). Semua diuji dengan agent tiruan saja; laporannya di PRD bagian 18.10.

| Butir | Status | Tempatnya |
| --- | --- | --- |
| Q-1, Q-2 kebuntuan QA | Selesai | `STANDSTILL` di `packages/shared/src/aidlc/run.ts`, `apps/engine/src/root-cause.ts` |
| Q-3 halaman dari server project | Selesai | `apps/engine/src/server-pages.ts` |
| Q-4 tes Software Engineer di CI | Selesai | `apps/engine/src/ci.ts` |
| Fondasi tampilan | Selesai, tanpa foto stok | `apps/engine/vendor/foundation/`, `rules/foundation.md` |
| PRD dari kode | Selesai | `rules/product-prd-code.md`, `src/product.ts` |
| P-1 sampai P-4 di mesin | Selesai | `src/product.ts`, `src/product-step.ts`; migrasi `0063_aidlc_product_plan` |
| P-1 sampai P-4 di website | Dibangun di sisi web atas persetujuan Alvien, mohon ditinjau | `apps/web/src/features/aidlc/project-product.tsx`, `components/product-plan.tsx` |

## PRD 19.3 sampai 19.8 (31 Des 2026)

Dikerjakan Haikal (dengan Claude Code), semuanya diuji dengan agent tiruan saja. Bentuk kontraknya di
[usulan-kontrak-19.3-19.6.md](usulan-kontrak-19.3-19.6.md).

| Butir | Tempatnya |
| --- | --- |
| 19.3 M-1 tes lama dipensiunkan lewat G1 | `plan-summary.ts`, `apps/engine/src/retired.ts` |
| 19.3 M-2 Software Engineer boleh menulis di seluruh project, kecuali setelan New Order, git, tes terkunci, dan berkas kunci | `packages/shared/src/aidlc/writable.ts`, `apps/engine/src/gate.ts` |
| 19.3 M-3, M-4 paket dipasang dan project di-build sebelum pengecekan | `apps/engine/src/packages.ts`, `apps/engine/src/ci.ts` |
| 19.4 S-1 sampai S-6 susunan kode | `apps/engine/rules/structure.md`, `packages/shared/src/aidlc/{structure,parts}.ts`, `apps/engine/src/{structure,tidy}.ts`, `apps/engine/tools/tidy.ts` |
| 19.5 A-1, A-2, A-4 aplikasi HP | `apps/engine/src/phone-app.ts`, `apps/engine/rules/{structure,deploy}.md`, `apps/engine/tools/browser-check.ts` |
| 19.5 A-3, A-5 file APK | Belum dibuat: menunggu izin mengunduh image Docker untuk diukur, dan persetujuan bentuk kontraknya |
| 19.6 R-1 sampai R-4 | `deploy.ts` dan `run.ts` bersama, `apps/engine/src/{engine,ports}.ts`, `modules/aidlc` |
| 19.7 bagian mesin | `packages/shared/src/aidlc/model.ts`, `apps/engine/src/{agents,claude,product,figma}.ts` |
| 19.8 bagian mesin | Versi Alvien (`product.ts`, `screens-now.ts`), ditambah pengecekan yang belum ada di sana; daftarnya di usulan-kontrak bagian 19.8 |

Yang berubah untuk pekerjaan sehari-hari:

- `builderPaths` tidak lagi membatasi Software Engineer. Hanya daftar kosong yang ditulis sengaja yang tetap berarti "tidak ada agent yang mengubah kode".
- Tes, pemasangan paket, atau build yang sudah gagal sebelum perubahan tidak dihitung sebagai salah perubahan itu, selama gagalnya sama. Yang berbeda
  menahan perubahan bila menyebut berkas project, selain itu dititipkan ke QA sebagai catatan.
- Tes terkunci dijalankan sekali lagi dengan menyebut namanya bila perubahan menyentuh cara tes berjalan. Ini berlaku untuk `bun test`, vitest,
  dan jest; alat lain hanya dititipkan ke QA.
- Project yang punya `docs/structure.md`: berkas baru di luar susunannya, bernama lain dari aturannya, atau terlalu panjang membuat CI merah. Kode lama
  tidak ikut dinilai. Project tanpa berkas itu diperiksa seperti sebelumnya, sampai request jalur lengkap berikutnya mencatatnya.
- Format dirapikan Orchestrator dengan Prettier milik project, dan ESLint-nya hanya menghitung kesalahan yang baru. Alat lain tetap lewat CI project sendiri.
- Paket yang meminta login menghentikan run sekali. Sesudah dilanjutkan, sisanya diperiksa tanpa paket itu.
- Aplikasi HP (Expo) dicoba dan dilihat lewat versi web-nya pada ukuran HP. Kamera, notifikasi, dan tombol kembali Android belum diperiksa siapa pun.
- Project aplikasi HP hanya punya server uji per request (`deploy.preview`). File APK belum bisa dibuat, dan log run mengatakannya.
- Rencana pertama aplikasi HP selalu membawa `deploy.preview` dan `scripts/preview.ts`. Project lama yang belum punya hanya diberi tahu, tidak ditahan.
- Project dikenali sebagai aplikasi HP dari paketnya (Expo dan React Native, juga di dalam folder monorepo) atau dari baris `Kind: mobile` di susunan kodenya.
- Tes terkunci dianggap jalan hanya bila alat tesnya menulis hasilnya. Tes yang dilewati oleh setelan, atau yang gagalnya ditelan (`|| true`), menahan perubahan.

## Yang sudah dan belum dicoba dengan Claude sungguhan

Alur G1 sampai G3 lewat terminal sudah dijalankan dua kali dengan Claude pada 22 Des 2026, keduanya sampai Live (PRD bagian
18.7). Butir lain di atas, run lewat layar web, rollback, dan aturan anti-slop (PRD bagian 4.5.5) baru diuji dengan agent tiruan
(`apps/engine/test/`, tanpa jaringan). Uji nyata memakan kuota, jadi setiap batch butuh izin pemilik lebih dulu (PRD keputusan 13 butir 4).

## Temuan dari uji yang perlu diketahui

- **Uji gabung vs pisah (17 Des 2026, biaya $5,86):** satu Software Engineer sama efektifnya dengan Backend Developer
  ditambah Frontend Developer, dan sedikit lebih murah. Itulah dasar keputusan 13. Skripnya ada di folder lokal yang
  tidak masuk repo; angkanya tercatat di PRD.
- **Bug bentrok saat merge:** dalam 4 dari 4 pasangan permintaan di satu project, run kedua bentrok saat merge dan mesin
  melempar error, bukan memarkir run. Sudah diperbaiki: run diparkir dengan kartu (522973b), dan bentrok kini dicek di langkah sinkron (11a23451).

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
