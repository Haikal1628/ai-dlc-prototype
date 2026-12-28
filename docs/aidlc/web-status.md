> **Sejak 28 Des 2026 baca [`serah-terima-ui.md`](serah-terima-ui.md).** Tabel di bawah adalah potret 22 Des 2026 dan tidak diperbarui lagi.

> Salinan audit status 22 Des 2026 (sesi design, hanya baca kode). Sumber kerja sesi AI ada di `.superpowers/sdd/aidlc-queue/` yang tidak ikut ke git; file ini yang dibaca tim. Diperbarui design setiap item selesai digabung.

# Status web AI-DLC (/aidlc), 22 Des 2026, untuk serah terima UI

Ditulis oleh audit baca-saja (tidak ada file sumber diubah, tidak ada server, database, tes, atau instalasi yang dijalankan).
> Catatan 23 Des 2026: tabel status di bawah adalah potret 22 Des. Sejak itu semua branch digabung dan di-push (`92a18bf5`); New
> project (P2), Home Bars dan By project (H3), notifikasi, Settings Admin, aktivitas langsung, dan "Not checked" sudah jadi. Pembagian
> file terbaru ada di `kerja-paralel-tim-ui.md` bagian 4 dan 5. Daftar U di bagian 7 masih berlaku.

Status di bawah dibaca dari kode di tiga branch, bukan hanya dari log. "Belum dibuktikan di browser" berarti
`functional-proof.md` tidak mencatat fungsi itu (file itu baru berisi 8 baris bukti: Shell dan sebagian Run page).

## 1. Pengantar

`/aidlc` adalah area kerja New Order: orang menulis request dengan kata sendiri, enam agent AI (System Analyst,
Solution Architect, UI/UX Designer, Software Engineer, Security Engineer, QA Engineer) merencanakan, membangun, dan
memeriksa, lalu manusia memutuskan di tiga gate: G1 (Plan approval), G2 (Final approval), G3 (Release approval).
Ada dua area dalam satu aplikasi (PRD 12.2): area kerja (Home, Decisions, Requests, Projects, Help) dan area Admin
(Insights, Audit, People and access, Settings). Hanya desktop, mulai 1280 px (PRD 12.1, AGENTS.md §7).

Kode web: `apps/web/src/features/aidlc/` (layar dan model), halaman di `apps/web/src/app/(aidlc)/aidlc/` (bukan
`(main)/aidlc`), preview komponen di `apps/web/src/app/(aidlc-preview)/aidlc/parts/`. Shell bersama di
`apps/web/src/components/shell/` (sidebar, `lang-switch.tsx`, palette). Logika bersama `packages/shared/src/aidlc/`,
API `apps/api/src/modules/aidlc/`, engine `apps/engine/`.

### Tiga branch (semua lokal, belum di-push sejak b149d01)

| Folder | Branch | Isi | Posisi terhadap `feat/aidlc-poc-scope` |
| --- | --- | --- | --- |
| `D:/Magang/ai-dlc/ai-dlc-prototype` | `feat/aidlc-poc-scope` | Integrasi: worker bridge (b6aadf78), merge Haikal (3701dc03), Q9 dan Q10 sudah digabung | Basis. Ada perubahan belum di-commit milik sesi code: `AGENTS.md`, `apps/api/src/kernel/jobs.ts`, `apps/api/src/modules/aidlc/worker.ts`, `worker.test.ts`; file untracked `packages/shared/src/aidlc/new-project.test.ts` (jangan disentuh, keputusan Alvien) |
| `D:/Magang/ai-dlc/ai-dlc-admin` | `feat/aidlc-admin` | Admin: Q11 Audit / Run decisions (8eba7f1d API, 40be6bc1 sampai 61559812 web), perbaikan Spending | 10 commit di depan, 5 di belakang. Ada perubahan belum di-commit (`admin/results-model.ts`, tesnya, `docs/api/schemas/*`): sesi lain sedang bekerja |
| `D:/Magang/ai-dlc/ai-dlc-design` | `feat/aidlc-q17-screens` | PRD terbaru 1.27, layar Q17 (izin Member, kartu hanya-baca, New request terkunci, Who decides), penghapusan Practice (9ea1bf5b sampai aa077cc7) | 16 commit di depan, 5 di belakang. Pohon bersih saat dibaca |

Yang terbaru untuk apa: PRD dan semua layar inti (Home, Decisions, kartu keputusan, New request, Members) paling baru di
`feat/aidlc-q17-screens`; layar Admin paling baru di `feat/aidlc-admin`; API, worker, dan engine paling baru di
`feat/aidlc-poc-scope`. Sebelum tim UI mulai, ketiganya perlu digabung (lihat bagian 6, item F1).

### Cara menjalankan (dari AGENTS.md §2; tidak dijalankan di audit ini)

- `bun install`, lalu `bun run setup` (menulis `apps/api/.env` dan `apps/web/.env.local`, membuat database, migrasi, seed).
- `bun run dev`: web di :3000, API di :4000. Worker AI-DLC: `bun run worker` di `apps/api` (probe `GET /healthz` di `WORKER_HEALTH_PORT`).
- Buka `http://127.0.0.1:3000/aidlc` di lebar 1280 atau lebih.
- `bun run check` sebelum setiap commit. E2E (`bun run e2e`) hanya bila diminta.
- Peringatan dari `resume-22dec.md`: jangan jalankan `db:seed:demo` atau `db:reset` di database dev bersama. Seed demo hanya untuk tes dan E2E. Pakai database sendiri.
- Di laptop Alvien: pakai Bun milik repo ini (`C:/Users/Alvien/.bun/bin/bun.exe`), bukan shim `~/bin/bun` yang mengarah ke proyek lain.
- Run nyata memakai Claude Code sungguhan tanpa batas biaya (PRD 1.27, keputusan 34). Jangan memulai run nyata tanpa izin Alvien.

## 2. Status per area

Kolom: item, sumber PRD (`PRD-AI-DLC.md` di branch design, nomor baris), mockup (di
`D:/Magang/ai-dlc/ai-dlc-prototype/.superpowers/scratch/review/`, disingkat `rv/`), status, bukti, branch, yang kurang.
Singkatan path: `f/` = `apps/web/src/features/aidlc/`. "poc" = `feat/aidlc-poc-scope`, "admin" = `feat/aidlc-admin`,
"design" = `feat/aidlc-q17-screens`. Semua baris "belum dibuktikan di browser" kecuali disebut lain.

### 2.1 Shell: sidebar, bar atas, kill switch

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Sidebar v4: pemilih project, Search Ctrl K, WORK lima menu, NOW, PROJECTS dengan part | l.745 | `rv/home-v4/home-v4.html` | Selesai | `f/side-bar.tsx:33-169`, 4679565b, 4318fbcc | poc | Belum dibuktikan di browser |
| S2 | Ikon sidebar seragam (1.14): satu gaya dua nada 1,6 px, NOW pakai ikon lingkaran dengan titik di pojok | l.747 | `rv/sidebar-seragam/sidebar-seragam.html` kolom B | Belum | NOW masih titik saja (`f/side-bar.tsx:131-137`) | poc | Fase C |
| S3 | WORK diam, hanya NOW dan PROJECTS bergulir dengan `scroll-quiet` | l.753 | `rv/home-rapi/home-rapi.html` | Belum | Tidak ada `scroll-quiet` di `components/shell/sidebar.tsx` | poc | Fase C |
| S4 | Baris Stop AI, tekan lalu geser, alasan wajib, Turn on | l.761-763 | `rv/kill-switch/kill-switch.html`, `kill-slide.html` | Selesai | `f/kill-row.tsx`, 17a3f65d, 5af94bea, 2067a869; functional-proof "works" 21 Des | poc | |
| S5 | Dialog Stop AI memilih project ("What to stop", centang, cari bila lebih dari 6) (Q61) | l.755 | `rv/stop-pilih/stop-pilih.html` | Selesai | `f/kill-dialog.tsx`, `f/kill-model.ts`; dicoba di browser 23 Des (berhenti, banner, Turn on) | feat/aidlc-core-web | project yang diarsipkan belum disembunyikan |
| S6 | Baris tipis "AI stopped by ..." di atas setiap halaman (Q27) | l.761 | `rv/kill-switch/kill-switch.html` | Selesai | functional-proof "works" 21 Des (Home, Decisions, Requests, Projects, Help, 1440/1280, terang/gelap) | poc | |
| S7 | Saklar organisasi untuk Admin aplikasi (All projects) | l.761, dec. 30 | sama | Sebagian | 116edf24 API, 346dd9fe web | poc | functional-proof: "not yet proven" |
| S8 | Baris View in 3D | 0.93 | `rv/view-in-3d-draft.html` | Selesai | `f/side-bar.tsx:89-110`, 53562721 | poc | Belum dibuktikan |
| S9 | Pencarian request, project, orang (Q8, dec. 28) dalam bahasa pengguna | l.782 | `rv/bar-atas.png` | Selesai | `components/shell/palette-dialog.tsx:40`, `GET /v1/aidlc/search` (`controller.ts:24`), aec24c5f | poc | Belum dibuktikan |
| S10 | Banner "buka di desktop" di bawah 1280 | 12.1 | tidak ada mockup | Selesai | `app/(aidlc)/aidlc/layout.tsx` `NarrowBanner` | poc | |
| S11 | Mode di samping judul: hanya Live atau Recorded (dec. 34) | l.789 | `rv/bar-curated.html` | Selesai | Practice hilang dari layar /aidlc | feat/aidlc-core-web |  |
| S12 | Lonceng keputusan | l.784 | `rv/bar-atas.png` | Selesai | `f/top-bar.tsx` `DecisionBell`, `f/home-screen.tsx:72` | poc | |
| S13 | Grup Admin di sidebar, empat menu | l.995-1002 | `rv/menu-lima.png`, `rv/area-admin.png` | Sebagian | `lib/shared/nav.ts:66-143` (admin): Insights, Audit, People and access (sementara membuka `/users`) | admin | Settings belum ada halaman, jadi menunya tidak tampil |

### 2.2 Home `/aidlc`

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| H1 | Kepala: judul, tanggal, rentang Today / 7 days / 30 days, Refresh, lonceng, New request | l.750, 836 | `rv/home-rapi/home-rapi.html` | Sebagian | `f/home-screen.tsx:41-72` | poc | Susunan bilah alat 36 px, pemilih part 180 px, garis pemisah: belum dicek terhadap mockup (fase C) |
| H2 | Kartu Runs today: angka, perbandingan, tiga baris, grafik titik 24 jam, kalimat perhatian | l.837-838 | `rv/home-v4/home-v4.html` | Selesai | `f/components/home-v4.tsx:59-140` | poc | Belum dibuktikan |
| H3 | Pilihan tampilan Dots / Bars / By project | l.751, 837 | `rv/home-rapi/home-rapi.html` | Sebagian | Bars dan By project tombol nonaktif "later" (`f/components/home-v4.tsx:40-57`) | poc | Dua tampilan belum dibangun; bertentangan dengan aturan "semua tombol aktif" |
| H4 | Legenda di bawah grafik, isi dua kolom (340 px), keadaan kosong di tengah | l.751 | `rv/home-rapi/home-rapi.html` | Belum | Legenda masih di kepala kartu (`f/components/home-v4.tsx:120`) | poc | Fase C (Q60) |
| H5 | Projects satu daftar tanpa tab Live/Practice | l.839, dec. 34 | `rv/home-v4/home-v4.html` | Selesai | design e1a910c7 | design | Menunggu merge |
| H6 | Needs your decision (kartu bertumpuk, J/K, Typical wait) | l.840, 752 | `rv/home-rapi/home-rapi.html` | Selesai | `f/components/home-tiles.tsx`, `en.ts:1184` | poc | Kosong "Nothing needs you" di tengah kartu: tidak ditemukan (fase C) |
| H7 | "Spent today" terhadap batas harian $10 | l.837 lawan 1.27 | `rv/home-v4/home-v4.html` | Sebagian | Teks batas masih ada (`en.ts:344-348`) | poc | Harus diubah: 1.27 menghapus semua batas biaya |

### 2.3 Decisions dan Requests

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | Decisions: tab Waiting for me / Decided by me / Waiting for others, filter jenis, tabel server | l.769 | `rv/menu-lima.png` | Selesai | `f/decisions-screen.tsx:28-60` | poc | Belum dibuktikan |
| D2 | Baris baru berkedip sekali saat gate mulai menunggu (Q33) | 12.8 | tidak ada mockup | Belum | Tidak ada `highlightNew` di `decisions-screen.tsx` | poc | Fase C |
| R1 | Requests: tab Mine / All, filter status, stepper mini, tabel server | l.770 | `rv/menu-lima.png` | Selesai | `f/requests-screen.tsx:25-73` | poc | Belum dibuktikan |

### 2.4 Projects dan halaman project

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | Daftar Projects: cari, saringan All / Working now / Nothing running | l.862 | `rv/halaman-project.png` | Selesai | `f/projects-screen.tsx:27-95` | poc | Daftar dibaca dari data Home (paling banyak 50), bukan `DataTable` server (lihat pertanyaan 6) |
| P2 | Tombol + New project dan modal (Start empty, folder lokal, GitHub) | l.870-877 | `rv/project-baru/new-project.html` | Belum | Tidak ada route pembuatan project di `apps/api/src/modules/aidlc/controller.ts`; hanya aturan lokasi 63402e76 | poc | API, git clone, web, semua |
| P3 | Kepala project: repo, mode, kalimat agent, "N working now, M waiting their turn" | l.846, 855, 863 | `rv/halaman-project.png` | Sebagian | `f/project-screen.tsx`; hanya "Agents can work" (`en.ts:864`) | poc | Kalimat keadaan agent dan antrean part |
| P4 | Tab Requests: Table dan Board tujuh kolom, kartu tidak bisa diseret | l.865-866 | `rv/halaman-project.png` | Selesai | `f/project-runs.tsx`, `f/project-board.tsx` | poc | Belum dibuktikan |
| P5 | Kartu "Working side by side" per part, kolom Part, "Waits for #12 in <part>" (Q53) | l.853-855 | `rv/paralel-per-part/paralel.html` | Belum | String tidak ada di `en.ts`; engine giliran per part sudah ada (merge Haikal) | poc | Web dan data API |
| P6 | Tab Members: tambah, keluarkan, peran, I'm away, delegasi, peringatan minimal 1 Product Owner | l.867 | `rv/halaman-project.png` | Selesai | `f/project-members.tsx`, 1ba8437f, 93b5df02 | poc | Belum dibuktikan |
| P7 | Members: kolom izin Member dan dialog "Change permissions" (Q17, PRD 1.18) | 4.3, 1.18 | tidak ada mockup | Sebagian | design 867dfd8e (wip), c397b234 | design | `resume-22dec.md`: ditulis, belum diperiksa, `new-request-fix.test.ts` gagal 1 |
| P8 | Tab Parts: panduan, kartu part, Rename / Remove, + Add a part | l.883 | `rv/parts/areas.html` | Selesai | `f/project-parts.tsx:19-181`, `PUT /v1/spaces/:id/aidlc/parts` (`controller.ts:39`) | poc | Belum dibuktikan |
| P9 | Membagi part: Suggest parts, Not quite, Suggest again, dengan model Opus 5.5 | l.881-887 | `rv/parts/areas.html` | Sebagian | `apps/api/src/modules/aidlc/parts.ts:19-38`: "Only the stub exists" | poc | Model nyata (Q44), perlu izin biaya Alvien |
| P10 | Tab Settings: SLA, batas, path high-risk, Discard / Save | l.868 | `rv/halaman-project.png` | Sebagian | `f/project-settings-tab.tsx:43-84` (PATCH) | poc | Kartu Spending bertentangan dengan 1.27; field agent bersyarat (`agent_roles`, 0048) belum ada |
| P11 | Figma per project (Keep in Figma?, kartu Figma) | l.889-915 | `rv/figma/figma-parts.html` | Belum | Ditunda oleh PRD l.889 sampai agent UI/UX siap | - | Bukan untuk sekarang |

### 2.5 Run page `/aidlc/requests/[id]` dan kartu keputusan

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RN1 | Detail run v2: empat kartu ringkasan, kartu Keputusan, tab Flow / Activity / Files | FR-UI-32 | `rv/detail-run-v2/run-detail-v2.html` | Selesai | `f/run-screen.tsx`, `f/components/run-kpis.tsx`, aa3fd74, 111355d | poc | Belum dibuktikan seluruhnya |
| RN2 | Halaman run dirapikan (Q62): tautan kembali, kotak ikon 36 px, cincin Steps done, kolom stepper tetap, tab sebagai kepala kartu | l.757-758 | `rv/run-rapi/run-rapi.html` | Belum | `run-kpis.tsx` tanpa cincin progres; kolom 220 px tidak ditemukan di `flow-stepper.tsx` | poc | Fase C; perlu dicek visual |
| RN3 | Kartu G1: tiga pilihan, satu baris akibat per tombol (Q22) | l.937, 943 | `rv/kartu-keputusan-sederhana.png` | Selesai | `f/components/decision-card.tsx:17-28`, 378f12c; functional-proof "works" 21 Des | poc | |
| RN4 | Kartu G2 "Try it, then approve" (Q55): alamat test server, What to try, bukti di balik See the evidence | 1.10 di queue, l.948 | `rv/paralel-per-part/paralel.html` frame 5 | Sebagian | "Try it" dan test server ada (`en.ts:143-147`); tombol masih "Approve and add to the app" (`en.ts:96-98`) | poc | What to try, See the evidence, kata tombol (lihat pertanyaan 3) |
| RN5 | Kartu G3: Ready to release, Release / Hold / Cancel, Roll back sesudah live | l.1047, 8.6 | `rv/g3-release.html` | Selesai | `decision-card.tsx:26,145-190`, 01b5a3c1, fc8a3d6e | poc | Belum dibuktikan di browser web (Haikal membuktikan lewat terminal, PRD 18.7) |
| RN6 | Kartu pertanyaan agent | l.931, 939 | `rv/kartu-keputusan-sederhana.png` | Sebagian | Varian `question` di `decision-card.tsx:17` | poc | Jawaban saran "Suggested by the AI" butuh engine (H12) |
| RN7 | Kartu run diparkir: Try again, Make a new plan, Close | l.932, 940 | sama | Selesai | `decision-card.tsx:27`, 5e85f456 | poc | Belum dibuktikan |
| RN8 | Next decision (Q21) | l.930 | tidak ada mockup | Selesai | 04f6a310; functional-proof: tautan ada, belum diklik | poc | |
| RN9 | Move to the full path (Q20) | 5.2 | tidak ada mockup | Selesai | bbf51c9, 5737813; functional-proof: dialog dicek, belum dikirim | poc | Kirim sungguhan belum dibuktikan |
| RN10 | Things still to check (Q23) | dec. 24 | `rv/kartu-keputusan-sederhana.png` | Belum | Diblokir engine `notChecked[]` (`engine-gaps.md`) | - | Menunggu Haikal |
| RN11 | Kartu hanya-baca untuk Member: "A Product Owner decides this request." | 1.18 | tidak ada mockup | Selesai | design b22f9ed0, `decision-card.tsx:102` | design | Menunggu merge |
| RN12 | Tab Files: tiga kelompok, isi dokumen di kanan | l.957-962 | `rv/file-dan-bukti.png` | Selesai | `f/components/files-tab.tsx` (229 baris), 111355d | poc | Pemotongan 8.000 karakter dan tes terkunci belum terbukti pada run nyata |
| RN13 | G1: "This plan also changes <part>, where #13 is being built now" | l.857 | `rv/paralel-per-part/paralel.html` | Belum | Tidak ada di `en.ts` | poc | Data dari engine (H3) |
| RN14 | Tip kontekstual sekali per orang (Q24) dan istilah bergaris putus (Q25) | l.974 | `rv/bantuan.png` | Belum | `tipFor` di `f/help.ts` tidak dirender layar mana pun | poc | |
| RN15 | Batas di kartu: Room left, "of the $1 cap", "Over the cap" | l.948-949 lawan 1.27 | - | Sebagian | `en.ts:159-162, 577, 593, 644` | poc | Kata batas biaya harus dibuang (1.27); batas putaran CI/rework tetap |

### 2.6 See the work dan network view

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Live coding view (Working now, pohon file, editor, terminal, status bar) | 12.11, FR-UI-21 | `rv/see-the-work.html` | Selesai | `f/components/work-view.tsx`, `work-dialog.tsx`; contoh Practice dibuang di design 00480583 | design | Belum dibuktikan |
| W2 | Bar atas ringkas 52 px, rail enam agent, tanpa Replay (Q66) | 1.17 di queue | `rv/see-the-work-v2/see-the-work-v4.html` | Belum | Replay masih ada (`work-view.tsx:64-131`) | poc | Fase C |
| W3 | Aktivitas langsung dari agent (onActivity) | queue 22 Des | tidak ada mockup | Belum | Belum ada endpoint | poc | Butuh endpoint dan review keamanan |
| N1 | Network view v3: enam lingkaran agent, PO dan Admin sebagai orang, gerbang belah ketupat (Q45, Q47) | 12.10, dec. 22 | `rv/jaring-enam/jaring6.html` | Selesai | `f/network.ts`, `f/components/network-view.tsx`; review buta 3 putaran, dilihat di browser (selesai, menunggu Admin, parkir, pertanyaan) | feat/aidlc-core-web | warna lingkaran: menunggu jawaban Alvien |
| N2 | Klik garis menampilkan artefak; garis bisa difokus keyboard (Q34) | FR-UI-23, 26 | sama | Selesai | `LinePanel` di `f/components/network-view.tsx`, garis berupa tombol | feat/aidlc-core-web |  |

### 2.7 New request (modal)

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NR1 | Dua langkah: cerita (min 20 karakter), periksa: judul 120, jenis terbaca, jalur, langkah | l.918-921 | `rv/request-baru-modal.png` | Selesai | `f/new-request-dialog.tsx:27,66-182` | poc | Belum dibuktikan |
| NR2 | Who decides (dengan `decidesOwn` dari server) | l.921, 1.18 | tidak ada mockup | Selesai | design c397b234 | feat/aidlc-core-web |  |
| NR3 | Tombol terkunci untuk Member tanpa izin request | 1.18 | tidak ada mockup | Selesai | design 867dfd8e | feat/aidlc-core-web |  |
| NR4 | Draf tidak hilang saat ditutup, "Draft from 10:42 restored", Clear draft, kedaluwarsa 7 hari | l.923 | tidak ada mockup | Selesai | `f/new-request-draft.ts`; tutup, muat ulang, dan kirim dicoba di browser 23 Des | feat/aidlc-core-web |  |
| NR5 | Lampiran 5 berkas x 10 MB (Q19) | l.920, 923 | `rv/request-baru-modal.png` | Belum | Tidak ada field lampiran di dialog | poc | API upload dengan pengecualian batas body (sudah disetujui 21 Des), web |
| NR6 | Baris part dan "Change part" berupa daftar satu klik | l.884 | `rv/paralel-per-part/paralel.html` | Sebagian | Baris part ada (`new-request-dialog.tsx:162-167`); "Change part" belum, masih teks "Wrong part?" | poc | |
| NR7 | "Starts now" atau "Waits for #12 in <part>" di langkah periksa (Q53) | l.856 | `rv/paralel-per-part/paralel.html` | Belum | Tidak ada di `en.ts` | poc | |

### 2.8 Help, notifikasi, bahasa

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HP1 | Help v2: panel 440 px, satu pencarian, Questions / How it works / Words, Show me, tombol ? | l.976-983 | `rv/help-v2.html` | Selesai | `f/components/help-panel.tsx`, `help-body.tsx`, 219ada3c | poc | Belum dibuktikan |
| HP2 | Keadaan kosong, error, dan "This request isn't here" sesuai katalog (Q31) dan ilustrasi kecil (Q32) | 12.7 | `rv/tampilan-kosong.html` | Belum | `coverage.md` baris 314-320 MISSING, tidak berubah sejak itu menurut grep | poc | |
| NT1 | Notifikasi segera untuk gate, parkir, kill; ringkasan berkala; email; preferensi per pengguna (Q28) | l.966-969 | tidak ada mockup | Ada di kode, belum dilihat di browser | `apps/api/src/modules/aidlc/{notice-types,notice-sweep,digest}.ts`, email `apps/api/src/modules/notifications/email.ts`, preferensi `apps/web/src/features/notifications/notification-settings.tsx` | poc | Uji di browser dan email sungguhan. `run_cost_over_cap` tidak dikirim lagi (1.27), yang lama tetap terbaca |
| L1 | Ganti bahasa EN/ID di kaki sidebar, di menu akun saat diciutkan, tanpa kedip | l.691-695, FR-UI-34 | tidak ada mockup | Sebagian | `components/shell/lang-switch.tsx:14-52`, d93685e1 (WIP), dicek di browser pada halaman run (progress.md) | poc | Halaman masuk mengikuti bahasa terakhir (slice 2); cek network view dan 3D; budget |

### 2.9 Admin

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | Insights / Results: lima pertanyaan, tabel By project, Where requests wait longest (Q9) | l.1013 | `rv/ground-rules-results.html` | Selesai | `f/admin/results-screen.tsx`, 7ca48ec7; Practice dibuang di design df1a8ccd | poc + design | Belum dibuktikan di functional-proof |
| A2 | Results: langkah "Release approval" di Where requests wait longest | queue 22 Des | tidak ada mockup | Belum | Sesi code2 sedang mengubah `admin/results-model.ts` (belum di-commit) | admin | Sedang dikerjakan sesi lain |
| A3 | Results: status lapis bukti L1-L4 dan jaring gabungan (Q39, FR-UI-25) | l.1039 | tidak ada mockup | Belum | Tidak ada di `results-screen.tsx` | - | Butuh keputusan sumber data |
| A4 | Insights / Spending: empat kartu, grafik per hari, BreakdownCard, tabel per request, Export CSV (Q10) | l.1020-1024 | `rv/insights-spending.html` | Sebagian | `f/admin/spending-screen.tsx`, 5a5bd531 | poc | Garis $10, "of $Y" batas harian, "Paused at its $1 limit" harus dibuang (1.27) |
| A5 | Audit / Run decisions: kartu, Decisions per week, Who decided most, tabel, panel samping (Q11) | l.1025-1030 | `rv/audit-run-decisions.html` | Selesai | `f/admin/audit-screen.tsx`, `decision-panel.tsx`, 40be6bc1 sampai 61559812 | admin | Belum di-merge; dicek di browser oleh code2 menurut pesan commit 2da1c044, tidak tercatat di functional-proof |
| A6 | Audit / App activity: segmen Changes / Sign-ins, judul kolom awam (Q38) | l.1026 | `rv/app-activity.html` | Belum | Menu Audit hanya menyala di `/audit/activity` (`nav.ts:70`) | - | |
| A7 | People and access / Users: kolom Admin, Projects and role, status teks (Q13) | l.1014 | `rv/people-and-access.html` | Belum | Menu membuka `/users` starter kit (`nav.ts:133-140`) | - | |
| A8 | People and access / Roles: matriks hanya baca tiga peran | l.1014 | `rv/people-and-access.html` | Belum | Tidak ada layar | - | |
| A9 | "Can create projects" per orang (Q30) | l.872 | tidak ada mockup | Belum | Tidak ada di kode | - | Bersama P2 dan A7 |
| A10 | Settings: kartu Kill switch paling atas dengan riwayat | l.1008 | `rv/area-admin.png`, `rv/ground-rules-results.html` | Belum | Tidak ada `/aidlc/admin/kill-switch` atau halaman Settings | - | |
| A11 | Settings / Ground rules, bisa diubah (Q12, Q35) | l.1009-1011 | `rv/ground-rules-results.html` | Belum | Tidak ada `/aidlc/admin/policy` | - | Isi harus mengikuti 1.27 (tanpa batas biaya) |
| A12 | Settings / AI helpers: enam kartu agent, sakelar "Trying out", The tools behind the AI (Q36, Q37) | l.1015-1018 | `rv/settings-ai-helpers.html` | Belum | Tidak ada `/aidlc/admin/agents`; API sudah membaca `agent_roles` per project (b6aadf78, 0048) | - | |
| A13 | Settings / Practice data (`/aidlc/admin/simulation`) | l.1043 | `rv/practice-data-ditunda.html` | Dihapus | Keputusan 34 | - | |

### 2.10 Kantor 3D (fase D, paling akhir)

| # | Item | PRD | Mockup | Status | Bukti | Branch | Yang kurang |
| --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | Kantor 3D slice 1-5: scene, kamera, kartu hover, jalan, gelembung, kegiatan agent menganggur, layar dinding | 12.12 | `rv/kantor-3d-v2/`, `rv/kantor-3d.png` | Sebagian | 047c53d9, 0a656108, 57353bdc, a64050de, 279d910d, 5d2a8bd3; `3d-audit-19dec.md`: 33 dibangun, 11 berbeda, 26 belum | poc | |
| O2 | Full view (Q46) | 12.12 | `rv/kantor-3d-bersih/clean.html` | Belum | Tidak ada "Full view" di kode | - | |
| O3 | Navigasi bersih dua bar 40 px (Q49) | 12.12.7 | `rv/kantor-3d-bersih/clean.html` | Belum | Menurut queue; tidak bisa dipastikan sebagian dari kode | - | |
| O4 | Enam meja dan pojok permainan arcade dan foosball (Q50) | 1.07 | `rv/kantor-3d-enam/clean6.html` | Belum | Tidak ada "arcade" atau "foosball" di `f/office/` | - | |
| O5 | Loader, drone intro, menara 26 lantai, kantor lantai 14 dengan lift (Q56-Q58) | 1.12 | `rv/tower-k3d7/tower7.html` | Belum | `f/office/outside.ts` hanya menara umum | - | Sumber mockup yang bisa dibaca hilang 21 Des, tinggal build minified |
| O6 | Seret agent menganggur ke kegiatan (Q59) | 1.12 | `rv/tower-k3d7/tower7.html` | Belum | Tidak ditemukan | - | |
| O7 | Gambar diam tanpa WebGL atau dengan gerak dikurangi (FR-UI-22) | 13.1 | tidak ada mockup | Selesai | `f/components/office-still.tsx` | poc | |

### 2.11 Dihapus oleh keputusan

| # | Item | Status | Alasan |
| --- | --- | --- | --- |
| X1 | Pengalih orang simulasi (12.3, FR-UI-02) | Dihapus | Orang dan peran dari login dan keanggotaan nyata |
| X2 | Penanda simulasi di setiap layar (FR-UI-11), skenario gagal (FR-UI-16), reset data simulasi (FR-UI-14) | Dihapus | Keputusan 34, semua live |
| X3 | Tab Live / Practice di Home, lencana Practice | Dihapus | Keputusan 34 (design e1a910c7, 9ea1bf5b) |

### Hitungan status (dari tabel di atas, 88 baris, dihitung dengan skrip)

Selesai 32, Sebagian 19, Belum 33, Dihapus 4. Catatan: 29 dari 32 "Selesai" belum dibuktikan di browser menurut
`functional-proof.md`; yang terbukti penuh hanya S4, S6, RN3, dan sebagian RN8 dan RN9.

## 3. Siap dikerjakan tim UI

### 3a. Pekerjaan tampilan murni yang bisa diambil sekarang (tanpa menyentuh API atau engine)

Hanya sesudah F1 (penggabungan tiga branch) selesai, supaya tidak bekerja di atas kode lama. Rinciannya di bagian 7.

- Ikon sidebar seragam dan gulir NOW/PROJECTS (S2, S3).
- Home dirapikan (H1, H4, H6 keadaan kosong).
- Halaman run dirapikan (RN2).
- Susunan seragam di semua menu (Q63).
- See the work bar ringkas (W2).
- Catatan fase C di `queue.md` (kotak ikon 36 px di kartu pertanyaan, baris tab Results/Spending, label "Search requests", rail Filters di 1440, kotak ikon KPI).
- Gerak kecil (Q33) dan keadaan kosong/error (Q31) yang hanya kata dan tampilan.
- Celah design system: tick setengah di grafik batang.

### 3b. Tampilan yang menunggu API atau engine

| Item | Menunggu apa |
| --- | --- |
| Dialog Stop AI memilih project (S5) | Logika memilih banyak project dan pemanggilan kill per project; bagian fungsi F-A9 |
| Network view v3 (N1, N2) | Data peran enam agent dan artefak per garis dari log kejadian (`f/network.ts` harus diubah bersama) |
| Lanes "Working side by side", kolom Part, "Waits for #12" (P5, NR7, RN13) | Data antrean per part dari API (engine sudah punya giliran per part) |
| G2 "Try it, then approve" lengkap (RN4) | "What to try" dari engine (bukti terstruktur, H5) |
| Things still to check (RN10) | Engine `notChecked[]` (Haikal) |
| Pertanyaan dengan jawaban saran (RN6) | Engine `suggested`, `suggestedWhy` (H12) |
| Home Bars / By project (H3) | Data per jam per project sudah ada untuk titik; tidak bisa dipastikan apakah cukup untuk Bars tanpa API baru |
| Semua layar Admin Settings dan People and access (A6 sampai A12) | API baru (sesi code2) |
| Draf New request dan lampiran (NR4, NR5) | NR4 hanya browser, tapi menyentuh file milik design; NR5 butuh API upload |
| Kantor 3D (O2 sampai O6) | Fase D; datanya sebagian dari engine (label skill, kejadian rework) |

### 3c. File yang sedang dipegang sesi lain (jangan disentuh dulu)

Dari `file-claims.md`, status git, dan commit terakhir ketiga branch:

- Sesi code (checkout utama): `apps/api/src/modules/aidlc/worker.ts`, `apps/api/src/kernel/jobs.ts`, `apps/api/src/modules/aidlc/tests/integration/worker.test.ts`, `AGENTS.md` (semua belum di-commit); juga `apps/api/src/modules/aidlc/{service.ts, app-admin.ts, schema.ts, notifications.ts}`, `apps/api/drizzle/*`, `packages/shared/src/aidlc/{members.ts, space-roles.ts}`, seed `aidlc.ts`, `roles.ts`. File untracked `packages/shared/src/aidlc/new-project.test.ts`: jangan disentuh sama sekali (Alvien).
- Sesi code2 (`ai-dlc-admin`): `apps/web/src/features/aidlc/admin/**` (sekarang `results-model.ts` dan tesnya belum di-commit), klaim Q11: `apps/api/src/modules/aidlc/controller.ts`, `apps/web/src/lib/shared/{nav.ts, queries.ts, prefs.ts}`, `apps/web/src/lib/server/prefetch.tsx`, blok `admin.` di `f/i18n/{en,id}.ts`, `docs/api/README.md`, `docs/api/schemas/*`, `apps/web/scripts/emit-api-schemas.ts`, `apps/api/test/architecture/conformance.test.ts`.
- Sesi design (`ai-dlc-design`): layar Q17 dan penghapusan Practice: `f/project-members.tsx`, `f/member-dialogs.tsx`, `f/components/decision-card.tsx`, `f/new-request-dialog.tsx`, `f/new-request-model.ts` (dan `new-request-fix.test.ts`), `f/components/status.tsx`, `f/run-page.ts`, `f/top-bar-model.ts`, `f/components/home-v4.tsx`, `f/admin/*-screen.tsx`, `f/components/{ci-view,qa-view,work-view}.tsx`, `f/work-model.ts`, `f/flow.ts`, `f/model.ts`, `f/i18n/{en,id}.ts`. Juga `docs/aidlc/PRD-AI-DLC.md` (hanya design yang menulis).
- `f/i18n/en.ts` dan `id.ts` adalah file panas: tambah kunci hanya dalam satu blok, kabari Alvien lebih dulu.

## 4. Aturan yang wajib diketahui anggota tim

1. `/aidlc` hanya desktop, mulai 1280 px; di bawahnya banner, bukan tata letak ponsel. Cek di 1440 dan 1280, terang dan gelap (AGENTS.md §7 "`/aidlc` ... desktop only", PRD 12.1, l.759).
2. Warna, radius, bayangan, ukuran huruf, dan durasi gerak hanya dari token; tidak ada hex, `rgb(`, kelas piksel `-[12px]`, atau durasi literal di `.tsx` (AGENTS.md §6, §8, `architecture.test.ts`).
3. Tanpa badge, chip, atau pil di atas judul dan di baris tabel; pakai teks biasa dengan titik kecil berwarna (PRD l.697, `docs/standards/design-system.md` §5.8, catatan pemilik "no badges").
4. Tanpa gradasi warna di mana pun, tanpa efek kaca atau blur (keputusan 27 dan 32, AGENTS.md §6 "no gradient on the primary button").
5. Mockup yang disetujui harus terlihat dan berperilaku sama di dev; bandingkan berdampingan sebelum bilang selesai (`docs/working-agreement.md` "Tampilan dilihat sendiri di browser ... dibandingkan dengan prototipe yang disetujui").
6. Semua tombol dan fitur nyata, tanpa data karangan atau alur simulasi; tombol yang tidak bisa dipakai adalah `BlockedButton` dengan alasan (keputusan 34, AGENTS.md §7 dan §10 "Every disabled action explains why").
7. Teks produk bahasa Inggris, sentence case, tanpa tanda seru, tanpa emoji, kata dari glosarium; Indonesia sebagai terjemahan di `f/i18n/id.ts` (AGENTS.md §10, `docs/standards/copy-guide.md`, PRD 12.1).
8. Satu pola per kebutuhan: `PageHeader`, `DataTable` server, `Panel`, `ConfirmActionDialog`, `toast`, lima keadaan per area data (loading, kosong, error, stale, data) (AGENTS.md §7, `docs/standards/ui-standard.md` §1, §3).
9. Tidak boleh berkedip: loading lewat `useDelayedFlag`, data halaman pertama di-prefetch, CLS di bawah 0,01 (AGENTS.md §8 "No flicker").
10. Gerak hanya `transform` dan `opacity`, hormati `prefers-reduced-motion`, micro-interaction wajib dan setiap gerak menceritakan kejadian nyata (AGENTS.md §8, `docs/working-agreement.md` "Selera tampilan").
11. Lapisan web: fitur tidak mengimpor fitur lain, `page.tsx` tipis, kode klien tidak mengimpor `lib/server`, query key hanya di `lib/shared/queries.ts` (AGENTS.md §1, §7).
12. Tes di samping modulnya (`*.test.ts`), tes dulu untuk logika; jalankan tes terdampak selama bekerja dan `bun run check` penuh sebelum commit (AGENTS.md §11).
13. JS first-load per route paling banyak 300 KiB gzip; komponen berat lewat `next/dynamic` dengan `ssr: false` (AGENTS.md §9). Halaman run sudah di batas (progress.md: 311,8 KiB dengan plafon DEC-067).
14. Commit boleh, push selalu minta izin Alvien setiap kali; jangan merge ke `main` (`docs/working-agreement.md` "Memutuskan", catatan pemilik).
15. Jangan menyajikan folder lewat jaringan, dengarkan hanya di `127.0.0.1`, hentikan proses hanya dengan PID sendiri, jangan cetak `.env`, hapus screenshot sesudah direview, simpan artefak Playwright di `.superpowers/scratch/` (`docs/working-agreement.md` "Keamanan kerja", AGENTS.md §11).

## 5. Pertanyaan terbuka (kontradiksi yang ditemukan)

1. Batas biaya: PRD 1.27 menghapus semua batas biaya dan waktu, tetapi web masih penuh kata batas (Home "Spent today" terhadap $10, kartu G2 "of the $1 cap", Spending garis $10, tab Settings project kartu Spending, notifikasi `run_cost_over_cap`). Saran: buang di web dan API sebagai satu item fungsi (F-A3) sebelum tim UI merapikan layar itu, supaya tidak merapikan bagian yang akan hilang.
2. PRD l.837 dan mockup `home-v4.html` menaruh legenda di kepala kartu, PRD l.751 (Home dirapikan, lebih baru) di kaki kartu. Saran: ikuti l.751 dan `home-rapi.html`, sesuai aturan seragam l.759 butir (4).
3. Kata tombol G2: tabel PRD l.938 "Approve and add to the app" / "Send back to fix", queue Q55 dan mockup `paralel.html` frame 5 "Ask for a fix" / "Approve". Saran: tanyakan Alvien; sementara pakai yang di kode.
4. PRD l.1002 masih mencantumkan tab "Practice data" di Settings, dan l.1012, l.1019 "Di mode simulasi ... hanya baca". Keputusan 34 menghapusnya. Saran: design merapikan PRD.
5. Tab Spending di project Settings (PRD l.868) dan "Spending (batas per request dan per hari)" bertentangan dengan 1.27. Saran: ganti dengan field agent bersyarat (`agent_roles`) seperti di queue 22 Des.
6. Daftar Projects (`f/projects-screen.tsx`) memakai data Home (paling banyak 50) dan menyaring di browser, sedangkan AGENTS.md §7 mewajibkan setiap daftar server-side dengan `DataTable`. Saran: tetap, bila jumlah project memang kecil, dan catat sebagai pengecualian; atau jadikan endpoint daftar.
7. PRD l.1001 People and access memakai `/users` dan `/roles` starter kit dengan kolom AI-DLC, sementara nav admin sekarang memberi label "People and access" pada `/users` lama. Belum jelas apakah layar baru di `/users` atau rute `/aidlc/admin/people`. Saran: putuskan sebelum Q13.
8. PRD l.1013 menulis rentang Results "Last 7 / 30 / 90 days" seperti Home, padahal Home memakai Today / 7 days / 30 days. Tidak bisa dipastikan mana yang dipakai `results-screen.tsx` tanpa membuka layar; perlu dicek.
9. Network view: PRD 1.03 (jaring-v3) lalu 1.07 (`jaring-enam/jaring6.html`) untuk tata letak; kode masih v2 delapan peran. Saran: bangun dari `jaring6.html` saja.
10. Run page sudah di batas bundle (311,8 KiB dengan plafon khusus DEC-067), di atas 300 KiB AGENTS.md §9. Merapikan halaman run (RN2) bisa melewatinya. Saran: setiap perubahan run page mengukur `bun run budget`.
11. `functional-proof.md` hampir kosong (8 baris), padahal ORDER 21 Des mewajibkan semua fungsi dibuktikan end to end sebelum fase C. Saran: bukti fungsi lengkap jadi syarat serah terima (F-A12).
12. `resume-22dec.md` menyebut subagent penghapusan Practice di design "sedang berjalan". Pohon design bersih dan sisa kata Practice tinggal di komentar, tetapi tidak bisa dipastikan apakah tes dan lint item itu sudah lulus.

## 6. (A) Fungsi yang harus selesai sebelum serah terima

Semua item Belum/Sebagian yang bukan sekadar tampilan, diurutkan menurut ORDER terakhir di `queue.md` (21 Des: A core,
B Admin, C UI tidak masuk sini, D 3D terakhir) ditambah perubahan 22 Des. Ukuran: S kurang dari setengah hari, M satu
sampai dua hari, L lebih. Sesi: code = API dan jembatan engine di checkout utama; code2 = area Admin; design = layar inti
dan review.

| # | Item | Ukuran | Yang terlibat | Sesi | Catatan |
| --- | --- | --- | --- | --- | --- |
| F1 | Gabungkan `feat/aidlc-admin` dan `feat/aidlc-q17-screens` ke `feat/aidlc-poc-scope`, samakan aturan G3/rollback Member (0560ac7b lawan ba6bec6c), jalankan `bun run check` | M | semua | design | Syarat semua item lain dan serah terima |
| F-A1 | Selesaikan layar Q17: kolom izin dan "Change permissions" (P7), perbaiki `new-request-fix.test.ts`, lint, review independen | S | web | design | Sudah ditulis, belum diperiksa; 23 Des: Selesai |
| F-A2 | Run nyata pertama lewat web (TRIAL1), dipantau | S | engine, API, web | code | Butuh izin Alvien saat itu (tanpa batas biaya) |
| F-A3 | Buang batas biaya dan waktu dari web dan API (1.27): teks dan logika batas, `run_cost_over_cap`, kartu Spending project, garis $10 Spending, "of $1 cap" | M | API, shared, web | code (API) + design (web) | Sebelum tim UI menyentuh Home, run page, Spending; 23 Des: Selesai (cdf9c911, digabung f0c31e9b) |
| F-A4 | Field agent bersyarat (`agent_roles`) di tab Settings project; project baru otomatis live | S | API ada, web | design | 0048 sudah ada; 23 Des: API selesai (f9edc14b), tiga sakelar di web dikerjakan code |
| F-A5 | New project: modal Start empty / folder lokal / GitHub, cek repo, salin ke `D:/aidlc-projects/<nama>`, commit starter, pembuat jadi Product Owner (P2) | L | API, git, web, shared | code | Sesudah TRIAL1, menurut `resume-22dec.md` |
| F-A6 | Parts dengan model nyata (Q44, P9) | M | API, engine port | code | Butuh izin biaya Alvien |
| F-A7 | Lampiran New request 5 x 10 MB (Q19, NR5), dengan pengecualian batas body tercatat di AGENTS.md §3 dan tesnya | M | API, web | code | Disetujui 21 Des |
| F-A8 | Draf New request disimpan di browser, Clear draft, kedaluwarsa 7 hari (NR4) | S | web | design | File milik design; 23 Des: Selesai |
| F-A9 | Stop AI memilih project di dialog (Q61, S5) | M | web, sedikit API | design | Queue menaruh di fase C, tetapi ini perilaku baru; 23 Des: Selesai |
| F-A10 | Run paralel per part di layar: lanes, kolom Part, "Starts now / Waits for #12", "Change part", G1 "also changes <part>" (Q53, P5, NR6, NR7, RN13) | M | API (data antrean), web | code (API) + design (web) | Engine sudah ada |
| F-A11 | G2 "Try it, then approve" lengkap (Q55, RN4) dan sisa Wave 6 (H5 bukti terstruktur, H6 biaya per agent) | M | engine, API, web | code + Haikal | Sebagian menunggu engine |
| F-A12 | Notifikasi (Q28, NT1): gate menunggu, parkir, kill, ringkasan berkala, tautan email, preferensi | M | API, web | code | 23 Des: Dikerjakan di feat/aidlc-notifications, perbaikan terakhir sesudah review buta |
| F-A13 | Network view v3 enam lingkaran, klik dan fokus garis (Q45, Q47, Q34; N1, N2) | M | web, model `f/network.ts` | design | Gerak dan tampilan bisa dirapikan tim UI sesudahnya; 23 Des: Selesai |
| F-A14 | Home Bars dan By project (H3) | S | web, mungkin API | design | Atau diputuskan dihapus dari PRD; 23 Des: Menunggu jawaban Alvien (belum ada mockup) |
| F-A15 | Aktivitas langsung agent di See the work (W3) | M | engine, API (endpoint), web | code | Butuh review keamanan |
| F-A16 | Things still to check dan jawaban saran (Q23, RN10, RN6) | S | engine, web | Haikal + code | |
| F-A17 | Bahasa di halaman masuk (slice 2 L1) | S | web | design | 23 Des: Selesai; dilihat di 390 px |
| F-A18 | Checklist bukti fungsi (`functional-proof.md`): setiap tombol, form, gate per halaman dibuktikan dengan worker menyala | M | semua | design | Aturan ORDER 21 Des; syarat sebelum fase C |
| F-B1 | Results: langkah Release approval (A2) | S | API, web | code2 | Sedang dikerjakan; 23 Des: Selesai |
| F-B2 | Settings (Q12): kartu Kill switch dengan riwayat, Ground rules yang bisa diubah dengan entri audit (Q35), AI helpers enam agent dengan sakelar Trying out dan "The tools behind the AI" (Q36, Q37) | L | API, web | code2 | Isi mengikuti 1.27; 23 Des: Selesai; dilihat di browser 23 Des |
| F-B3 | People and access (Q13): Users dengan Projects and role, Roles hanya baca, "Can create projects" (Q30) | M | API, web | code2 | Tunggu pertanyaan 7 |
| F-B4 | Audit / App activity (Q38) | M | web (starter `/audit`) | code2 | 23 Des: Jalan; 7 perbedaan dari mockup sedang dirapikan code2 |
| F-B5 | Results: status L1-L4 dan jaring gabungan (Q39, FR-UI-25) | M | API, web | code2 | Butuh keputusan sumber data |
| F-B6 | Spending dan Results diselaraskan dengan 1.27 | S | API, web | code2 | Bersama F-A3; 23 Des: Dikerjakan code2 (biaya per agent) |
| F-D1 | Kantor 3D: Full view, navigasi bersih, enam meja dan pojok permainan, loader dan menara, seret agent (Q46, Q49, Q50, Q56-Q59, `3d-audit-19dec.md`) | L | web | code | Fase D, paling akhir; boleh sesudah serah terima UI 2D |

## 7. (B) Daftar rapiin UI untuk tim

> Sejak 23 Des 2026 daftar ini dikerjakan sesi AI (design, code, code2), bukan tim UI.

Hanya pekerjaan tampilan. Mockup daftar ini ada di repo, `docs/aidlc/mockups/` (jalur di tabel relatif ke folder itu; buka file `.html` langsung di browser). Mockup lain yang disebut di bagian 2 hanya ada di laptop Alvien: minta bila perlu. Setiap
item selesai bila: cocok dengan mockup berdampingan di 1440 dan 1280, terang dan gelap; `bun run check` lulus; tidak ada
warna atau durasi literal; screenshot dihapus sesudah direview. Kriteria khusus per item di kolom terakhir.

| # | Item | Mockup | File utama | Kriteria selesai yang bisa dicek |
| --- | --- | --- | --- | --- |
| U1 | Ikon sidebar seragam (1.14): garis 1,6 pada kanvas 24, isian sekitar 10%, 20 px; NOW dengan ikon lingkaran putar/jam/jeda dan titik status di pojok; baris project ikon folder | `sidebar-seragam/sidebar-seragam.html` kolom B | `f/side-bar.tsx`, `packages/ui/src/ui/icons.ts`, `components/shell/sidebar.tsx`, `components/shell/nav-icon.tsx` | Semua ikon lewat `icons.ts` dan tampil di `/ds/foundations`; tinggi baris NOW dan PROJECTS sama dengan WORK; gerak hover per ikon dari token, diam saat reduced motion |
| U2 | WORK diam, NOW dan PROJECTS bergulir dengan `scroll-quiet`; tombol EN/ID selebar sidebar sejajar baris akun | `home-rapi/home-rapi.html` | `components/shell/sidebar.tsx`, `components/shell/lang-switch.tsx` | Di 1280 x 720 dengan 10 project, WORK tetap terlihat; scrollbar hanya saat hover/fokus |
| U3 | Home dirapikan (Q60): bilah alat 36 px sejajar bawah (part 180 px, segmen rentang, pemisah, Refresh, Notifications, New request); Runs today dua kolom 340 px, legenda di kaki rata kanan; Projects 2/3 dan Needs your decision 1/3 sama tinggi; kosong di tengah dengan ikon dan judul | `home-rapi/home-rapi.html` | `f/home-screen.tsx`, `f/components/home-v4.tsx`, `f/components/home-tiles.tsx` | Legenda tidak lagi di `actions` Panel; tinggi dua kartu bawah sama (ukur di browser); "No run started today" dan "Nothing needs you" sesuai mockup |
| U4 | Halaman run dirapikan (Q62): tautan kembali di atas, judul + mode + ⋯ satu baris, empat KPI sama tinggi dengan kotak ikon 36 px dan cincin Steps done, kartu keputusan dengan bukti tiga kolom, tab Flow/Activity/Files sebagai kepala kartu, kolom stepper tetap (36 px, nama, hasil 220 px, pelaku 28 px, lama) | `run-rapi/run-rapi.html` | `f/run-screen.tsx`, `f/components/run-kpis.tsx`, `f/components/flow-stepper.tsx`, `f/components/decision-card.tsx` | Breadcrumb tidak diulang; "Skipped" di kolom hasil; "Approved, merging" saat menunggu worker; `bun run budget` tetap di plafon route |
| U5 | Susunan seragam semua menu (Q63): kepala halaman, kartu ringkasan sama tinggi, kepala kartu seragam, legenda di kaki, kolom tetap, kosong di tengah, jarak 24/16, isi kartu 20 x 24 | `run-rapi/run-rapi.html` (aturan l.759) | Decisions, Requests, Projects, halaman project, Help, Admin (`f/*-screen.tsx`, `f/admin/*-screen.tsx`) | Satu halaman per commit dengan screenshot ke design; paling banyak satu tombol solid per halaman (`architecture.test.ts`) |
| U6 | See the work bar ringkas (Q66): satu baris 52 px, rail mini enam agent, tooltip nama saat hover/fokus/klik, judul panjang ellipsis, Replay dihapus | `see-the-work-v2/see-the-work-v4.html` | `f/components/work-view.tsx`, `f/components/work-dialog.tsx`, kunci `work.replay` di i18n, tesnya | Tidak ada tombol Replay; tooltip bisa dibuka dengan keyboard |
| U7 | Kotak ikon 36 px di kartu pertanyaan (catatan fase C Q9) | `run-rapi/run-rapi.html` | `f/components/decision-card.tsx` | Kotak ikon sama dengan KPI run page |
| U8 | Baris tab Results / Spending sejajar dan seragam (catatan Q9) | `ground-rules-results.html`, `insights-spending.html` | `f/admin/insights-frame.tsx` | Tab sebagai pola route tab abu-abu (design-system.md §5) |
| U9 | Judul h1 `/audit` dan `/users` sesuai nama menu Admin (catatan Q9, sampai Q11/Q13) | `area-admin.png` | layar starter `features/audit`, `features/users` | Breadcrumb dan h1 sama dengan label sidebar |
| U10 | Label "Search requests" tidak mengulang placeholder (catatan Q10) | `insights-spending.html` | `f/admin/spending-screen.tsx` | Label pembaca layar dan placeholder berbeda isinya |
| U11 | Rail Filters tidak keluar dari tepi kartu di 1440 (catatan Q10) | `insights-spending.html` | `f/admin/spending-screen.tsx`, `FilterLayout` | Tepi rail sejajar tepi kartu (ukur dengan DevTools) |
| U12 | Kotak ikon KPI di Insights seragam (catatan Q10) | `insights-spending.html` | `f/admin/*-screen.tsx` | Ukuran dan radius sama di Results, Spending, Audit |
| U13 | Gerak kecil (Q33): penghitung CI/rework berdenyut saat naik, kartu Board pindah kolom, baris Decisions baru berkedip sekali, teks jalur berganti di New request | tidak ada mockup (PRD 12.8) | `f/components/run-kpis.tsx`, `f/project-board.tsx`, `f/decisions-screen.tsx`, `f/new-request-dialog.tsx` | Dipicu kejadian nyata saja; tanpa gerak saat reduced motion; tidak ada stagger di daftar lebih dari 20 baris |
| U14 | Keadaan kosong dan error (Q31) dan ilustrasi kecil (Q32): "No projects yet", "No request matches your search" + Clear filters, "Couldn't reach the server" + Try again, "This request isn't here" | `tampilan-kosong.html` | `f/projects-screen.tsx`, `f/requests-screen.tsx`, `f/run-screen.tsx`, `f/i18n/{en,id}.ts` | Setiap kosong bilang kapan data muncul (AGENTS.md §10); kata ada di en dan id |
| U15 | Tip kontekstual sekali per orang dan istilah bergaris putus (Q24, Q25); perbaiki teks `tip.g2` yang masih aturan sebelum 0.78 | `bantuan.png`, `help-v2.html` | `f/help.ts`, `f/components/decision-card.tsx`, `f/components/help-panel.tsx` | Tip muncul sekali per jenis keputusan, "Got it" dan "How it works" bekerja |
| U16 | Lebih sedikit teks (Q48) di kartu keputusan, kartu parkir, langkah 2 New request (ketiganya selesai 27 Des, B1), Settings project, Members, Home kosong, panel meja jaring | `teks-ringkas/teks-ringkas.html` kolom kanan | file layar terkait, `f/i18n/{en,id}.ts` | Tidak ada rangkaian "·" dan "#nomor" di judul; kunci `tip.*` dan `help.*` yang tidak terpakai dihapus |
| U17 | Celah design system: grafik batang jumlah (Decisions per week, run) menampilkan tick setengah (0, 0.5, 1, 1.5, 2) karena `niceTicks` boleh langkah pecahan | `audit-run-decisions.html` | `packages/ui/src/lib/chart-scale.ts:6-13`, `packages/ui/src/charts/bar-chart.tsx:77,123`, `time-series-chart.tsx:85` | Opsi tick bilangan bulat (misalnya `integer`) dengan tes di `chart-scale.test.ts`; tampil di `/ds/data` |
| U18 | Tombol proporsional dan sejajar di semua layar /aidlc (aturan pemilik) | semua mockup | semua layar | Tinggi tombol satu baris sama (32 atau 36 px), tepi sejajar, ukur di browser |

Catatan untuk tim UI: U3, U4, U6, U13 sampai U16 menyentuh file yang sekarang dipegang sesi design (bagian 3c).
Mulai sesudah F1 dan F-A3, dan kabari Alvien file yang diambil lebih dulu (lihat `docs/aidlc/kerja-paralel-tim-ui.md`).
