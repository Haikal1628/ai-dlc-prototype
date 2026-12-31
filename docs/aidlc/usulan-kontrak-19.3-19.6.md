# Usulan kontrak bersama untuk 19.3 sampai 19.8 (Haikal, 31 Desember 2026)

Status: **draf**. Menurut Haikal, Alvien sudah menyetujui semua butir pesanan (30 Des 2026). Bentuk rincinya di bawah ini belum dibaca Alvien,
tetapi sudah dibangun dan ditulis di sini sesuai kodenya.

Aturan yang dipakai: field baru selalu opsional, `EVENT_SCHEMA_VERSION` tetap 4, kejadian lama tetap terbaca, judul kejadian lama tidak
diganti, dan pilihan baru untuk worker masuk ke `EngineOptions`.

## 19.3

| Butir | Perubahan kontrak |
| --- | --- |
| M-3, M-4 | Tidak ada field baru. Hanya lima kalimat baru di `event-texts.ts` dan `i18n/log.ts`. Run yang berhenti karena jaringan atau waktu habis memakai `systemStop` yang sudah ada |
| M-2 | Tidak ada field baru. `builderPaths` tetap dibaca, artinya yang berubah di mesin |
| M-1 | `PlanSummary.retiredTests?` dan satu kejadian baru |

**M-1, tes yang dipensiunkan**

```ts
/** Tes terkunci yang dipensiunkan rencana ini. `criterion`: nomor kriteria yang membuatnya tidak berlaku lagi (mulai 1). */
/** Tanpa `test`: seluruh berkasnya. */
export interface RetiredTest { criterion: number; file: string; test?: string; reason: string }
// PlanSummary: retiredTests?: RetiredTest[]
```

- Terikat pada versi rencana yang sama dengan `photos`. Rencana berubah, daftarnya ikut dibaca ulang.
- Rencana yang menyebut tes yang tidak ada, atau tes di luar folder terkunci, ditolak mesin sebelum sampai ke orang.
- Kejadian baru: judul `Old tests retired`, aktor Orchestrator, dicatat sesudah G1 disetujui.
- Kartu G1: baris "Tes lama yang tidak dipakai lagi", tiap baris berisi nama tes, nomor kriteria, dan alasannya. Sudah dibuat sederhana di `g1-facts.tsx`, karena tanpa itu orang menyetujui tanpa tahu; bentuk akhirnya terserah sisi web.
- Tanpa persetujuan G1, tidak ada berkas tes yang berubah.

## 19.4

Aturannya di `packages/shared/src/aidlc/structure.ts` (dibaca mesin dan API). Tidak ada field baru di run maupun di kejadian.

- `docs/structure.md` di project: kolom pertama tabelnya berisi folder (`` `src/features/<name>/` ``), lalu dua baris yang dibaca mesin, "File and folder
  names: `kebab-case`" dan "Longest file: `400` lines". Tanpa tabel seperti itu, isinya tetap dibaca agent tetapi tidak diperiksa mesin.
- `structure.md` di folder run: susunan yang diusulkan rencana. Isinya satu baris `Standard: web`, `page`, atau `service`, atau susunan sendiri.
  Orchestrator menaruhnya di `docs/structure.md` sesudah G1 disetujui.
- Judul baru: `Plan sent back` (rencana dikembalikan ke System Analyst, paling banyak dua kali sebelum bertanya ke orang) dan
  `Code structure recorded`.
- Pengecekan baru di CI: `structure check` dan `format and lint check`. Temuan QA yang baru: `Structure check`, dibatasi `LOOK_ROUNDS` bersama
  tampilan.

## 19.5

**Sudah dibangun (A-1, A-2, A-4):**

| Butir | Perubahan kontrak |
| --- | --- |
| A-1 | `STRUCTURE_KINDS` bertambah `mobile`. Tidak ada field baru |
| A-2 | Tidak ada field baru. Pratinjaunya memakai `deploy.preview` yang sudah ada, dengan perintah `bun scripts/preview.ts` |
| A-4 | Satu kejadian baru, judul `App for phones`, aktor Orchestrator, dicatat dua baris setiap rencana selesai ditulis: cara mencobanya, dan soal file APK. Enam kalimat baru di `event-texts.ts` dan `i18n/log.ts`. `effectApplied` menerima `phone?`, supaya request yang di-merge tidak menawarkan deploy yang belum ada untuk HP |

- Project dikenali sebagai aplikasi HP dari `package.json` (`expo` dan `react-native`), atau dari `structure.md` milik rencana.
- CI punya satu baris baru, `phone app check`. Aplikasi HP baru tanpa pratinjau yang benar dikembalikan ke Software Engineer; project lama hanya diberi catatan.
- Pilihan baru untuk worker: `EngineOptions.docker?`. Tanpa diisi, mesin menanyakan versi Docker ke komputer itu. Tidak ada yang dinyalakan atau diunduh.

**Usulan yang belum dibangun (A-3, A-5), perlu dibaca Alvien dulu:**

```ts
/** File yang bisa dipasang di HP, dibuat dari versi yang disetujui di G3. */
export interface AppFile { name: string; version: string; versionCode: number; bytes: number; sha256: string; at: number }
// RunState: appFile?: AppFile
// deploy: app?: { kind: "apk" }   menggantikan staging dan production untuk project mobile
```

- `versionCode` selalu naik satu dari file terakhir project itu, juga saat rollback, karena Android menolak angka yang lebih rendah.
- Mengunduh lewat route baru `GET /v1/spaces/:spaceId/aidlc/runs/:runId/app-file`, dengan penjagaan yang sama seperti lampiran request.
- Kunci tanda tangan disimpan di `aidlc_deploy_keys`, diisi Admin, dan hanya sampai ke langkah build.
- Bentuk ini bisa berubah sesudah build di Docker diukur.

## 19.6

**R-1 dan R-2, rilis tertahan sebelum production disentuh**

```ts
/** Kenapa rilis tidak dimulai. `project`: aplikasi New Order lain yang memakai alamatnya, bila diketahui. `keys`: nama saja. */
export type ReleaseBlock = { kind: "address"; address: string; project?: { id: string; name: string } } | { kind: "keys"; keys: string[] };
// Kejadian: releaseBlock?: ReleaseBlock, judul baru "Release not started"
// EngineOptions: projectOnPort?: (port: number) => Promise<{ id: string; name: string } | null>; onRelease?: () => Promise<void>
```

- Run kembali ke `g3`, server uji tetap menyala, tidak ada rollback.
- Mesin tidak mengenal nama project, jadi worker yang mengisi `projectOnPort`.

**R-3, merilis versi di `main` yang belum live**

- `POST /api/spaces/{spaceId}/aidlc/runs/{id}/release-again`, isi `{ reason }`. Run yang terakhir digabung kembali ke `staging`: pemeriksaan
  kesiapan, server uji, lalu G3 seperti biasa. Tidak ada agent yang dipanggil. Lewat terminal: `release-again <id>`.
- Boleh bila rilisnya dibatalkan, ditutup, dihentikan, atau dikembalikan, dan tidak ada versi lebih baru yang digabung sesudahnya.
- Yang boleh: sama dengan G3 (pengirim request, Product Owner, Admin). Kejadian baru: `Release asked again`, dengan nama orangnya.
- `AidlcProjectDto.releasable?`: `{ run, runId, title, stage, may, unfinished? } | null`, untuk tombol di halaman project. `unfinished: true`: rilis atau
  rollback versi itu belum selesai, jadi tombolnya melanjutkan, bukan merilis ulang.
- Selama versi yang lebih baru live, versi lama tidak bisa dirilis atau dilanjutkan. `blockReason` punya kode baru `newerLive`.

**R-4, port bentrok saat project dibuat**

- `AidlcProjectDto.portClash?`: `{ port, project, staging, production } | null`. Kosong lagi sesudah dijawab.
- `POST /api/spaces/{spaceId}/aidlc/project/ports`, isi `{ own }`. `true`: project memakai pasangan port sendiri, `false`: tetap seperti di repository.
  Ditolak selama rilis atau rollback project itu berjalan atau belum selesai.
- Pasangan itu disimpan di `.git/aidlc-ports.json` pada salinan project di komputer ini, tidak pernah di-commit. Jawabannya tersimpan di
  `setup_source`, jadi tidak ada migrasi.

**Batasnya.** Penggabungan yang hanya menambah atau memperbaiki setelan deploy tidak punya versi, jadi tidak bisa dirilis dari halaman project.
Project yang sudah ada tidak ditanya soal port, hanya yang baru dibuat.

## 19.7

Mesin sudah siap. Halaman Agents, tempat menyimpan, dan perbandingan M-5 bagian sisi web.

```ts
export const AGENT_MODELS = ["claude-fable-5-2", "claude-opus-5-6", "claude-opus-5-5", "claude-sonnet-5-6", "claude-haiku-5-5"];
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
export const SETTABLE_AGENTS = ["Planner", "Architect", "Designer", "Builder", "QA", "Security"];
export type AgentSettings = Partial<Record<SettableAgent, { model?: AgentModel; effort?: Effort }>>;
readAgentSettings(x: unknown): AgentSettings | null;   // null: ada yang tidak dikenal, jangan dipakai diam-diam
// RunState.agentSettings?, requestRecord({ …, agentSettings }), EngineOptions.agentSettings?
```

- Setelan disalin ke request saat dibuat dan berlaku sampai request itu selesai. Tanpa setelan, semuanya seperti sebelumnya.
- Percobaan ulang naik satu tingkat dari effort yang dipilih; `xhigh` dan `max` tetap. Langkah kecil yang memang `low` tidak ikut naik.
- Judul baru bila effort-nya dipilih orang: `Code and self-tests pushed`, `Fix pushed`, `The Software Engineer tries again`. Effort dan model
  yang dipakai ada di kejadiannya.
- Model yang ditolak Claude Code menghentikan langkah itu dengan kalimat yang menyebut modelnya dan halaman Agents. Setelan baru hanya berlaku
  untuk request baru, jadi request itu dikirim lagi.
- Setelan yang tidak dikenal ditolak saat request dibuat, dan menghentikan langkahnya bila sudah terlanjur tersimpan.

Yang perlu dari sisi web: simpan `AgentSettings` di sebelah `agentsOff`, kirim ke `requestRecord`, baca lagi lewat `readAgentSettings`.
Isi paket pilihan (preset) masih menunggu Alvien. Bawaan pindah ke Opus 5.6 (M-6) baru sesudah uji nyata yang diizinkan.

## 19.8

Memakai kontrak versi Alvien (PRD 1.53): `ProductPlan.restyle` dengan `asked`, `identity`, dan `decide`, `ProductScreen.page`, serta
`ProductProposal.restyle` dengan `before` dan `unseen`. Usulan bentuk lain dari sisi mesin dicabut saat kedua versi digabung.

Yang ditambahkan ke versi itu, tanpa field baru:

- Nama aplikasi dibuang dari kalimat yang dikirim ke pencarian internet (`kindUnnamed`), jadi yang keluar hanya jenis produknya.
- Logo yang dikirim orang bersama request bisa dipakai, dengan sumber `file attachments/<nama>`.
- Dua logo dengan nama berkas yang sama (terang dan gelap) tetap dua berkas di `brand/`.
- Logo yang digambar di dalam kode disebutkan ke UI/UX Designer, supaya gambarnya disalin apa adanya.
- Warna dari kode harus satu nilai (`#0a5bd3`), bukan nama variabel.
- Layar yang mengalihkan ke halaman lain tidak dianggap sebagai gambar layar itu, juga bila halaman lain itu bukan halaman masuk.
- Aplikasi HP difoto pada ukuran HP saja.

## 19.9

Tambahan sesudah versi Alvien (1.54) digabung. Hanya `byHand` di daftar request perbaikan (`SentFix`) yang selalu dikirim; sisanya opsional:

- `byHand` pada temuan yang dikirim ke request perbaikan: berkasnya tidak boleh diubah agent, jadi orang yang mengerjakannya. Halaman request dan
  laporan menulisnya sebagai masih terbuka. Dua kalimat baru di `event-texts.ts`: `findingsByHand` dan `findingsByHandHow`.
- `checkOpen` pada detail request: apakah orang ini boleh membuka laporannya. Tanpa diisi dianggap boleh, seperti sebelumnya.
- Alasan menunggu baru untuk pengecekan: `archived`, project-nya diarsipkan. Pengecekan itu bisa dihapus.

## Yang perlu dari sisi web

1. Baris tes yang dipensiunkan di kartu G1, alasan rilis tertahan di kartu G3, tombol rilis ulang, dan tawaran port sudah dibuat sederhana oleh
   sisi mesin. Mohon ditinjau: `g1-facts.tsx`, `release-hold.tsx`, `release-again.tsx`, `port-clash-notice.tsx`.
2. 19.7: halaman Agents, penyimpanan, dan perbandingan M-5.
3. 19.8: tampilan sebelum dan sesudah, layar yang tidak bisa difoto beserta alasannya, dan `decide`.
