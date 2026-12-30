<h1 align="center">
  <img src="docs/assets/new-order/banner.png" alt="New Order: agent yang mengerjakan, Anda yang memutuskan">
</h1>

<p align="center">
  <a href="#cara-kerjanya">Cara kerja</a> ·
  <a href="#tampilannya">Tampilan</a> ·
  <a href="#menjalankan">Menjalankan</a> ·
  <a href="docs/aidlc/PRD-AI-DLC.md">PRD</a> ·
  <a href="AGENTS.md">Aturan kode</a>
</p>

New Order mengubah permintaan menjadi aplikasi yang jalan. Seseorang menulis request di website, agent AI merencanakan,
menulis kode, dan mengujinya, lalu hasilnya dirilis. Tidak ada yang masuk ke aplikasi sebelum orang menyetujuinya.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/new-order/beranda-dark.png">
  <img src="docs/assets/new-order/beranda-light.png" alt="Beranda New Order: request hari ini, project, dan keputusan yang menunggu">
</picture>

## Cara kerjanya

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/new-order/alur-dark.png">
  <img src="docs/assets/new-order/alur-light.png" alt="Alur: request, triage, rencana, G1 setujui rencana, kode, cek otomatis, QA, G2 setujui hasil, merge, server uji, G3 rilis, live">
</picture>

- **Orang memutuskan di tiga titik.** G1 menyetujui rencana, G2 menyetujui hasilnya masuk ke `main`, G3 merilisnya.
  Request kecil yang tidak berisiko melewati G1.
- **Yang memutuskan** adalah pengirim request, Product Owner project itu, Admin, atau Superadmin.
- **Kalau ada yang belum jelas, agent bertanya** di halaman request, lalu menunggu jawaban.
- **Urutan langkah, izin, tes, merge, dan rilis dijalankan kode, bukan model.** Setiap langkah tercatat dan bisa dibuka lagi.

### Enam agent

| Agent | Tugasnya |
|---|---|
| System Analyst | Memahami request, menulis rencana, dan mengunci kriteria selesainya |
| Solution Architect | Menentukan cara membangunnya dan bagian kode yang disentuh |
| UI/UX Designer | Merancang tampilan sebelum kodenya ditulis |
| Software Engineer | Menulis kode dan tesnya |
| QA Engineer | Memeriksa hasilnya terhadap kriteria, termasuk di browser |
| Security Engineer | Memeriksa bagian yang sensitif |

Agent hanya membaca dan menulis file di tempat yang diizinkan. Tidak ada agent yang menjalankan perintah atau memegang kunci.

## Tampilannya

<table>
  <tr>
    <td width="50%"><img src="docs/assets/new-order/langkah-request.png" alt="Halaman request dengan setiap langkahnya, dari request sampai masuk ke aplikasi"></td>
    <td width="50%"><img src="docs/assets/new-order/daftar-request.png" alt="Halaman project dengan daftar request dan posisinya sekarang"></td>
  </tr>
  <tr>
    <td><b>Halaman request.</b> Setiap langkah, siapa yang mengerjakannya, lama, biaya, dan hasil pengecekannya.</td>
    <td><b>Halaman project.</b> Semua request, posisinya sekarang, dan siapa yang ditunggu.</td>
  </tr>
</table>

![Kantor 3D: enam agent di mejanya masing-masing](docs/assets/new-order/kantor-3d.jpg)

**Kantor 3D.** Agent bekerja di mejanya dan berkumpul di meja rapat saat butuh keputusan. Geraknya mengikuti kejadian di
request, bukan animasi acak. Buka lewat **Lihat 3D** di menu kiri.

Gambar di atas memakai data contoh. Nama orang dan biayanya fiktif, kecuali biaya request yang bertanda "Rekaman".

## Status

| Bagian | Keadaan | Letak |
|---|---|---|
| Website `/aidlc` | Jalan, dengan login, izin per project, bahasa Indonesia dan Inggris. Untuk layar 1280 px ke atas | `apps/web/src/features/aidlc` |
| API dan database | Jalan: modul `aidlc` di PostgreSQL | `apps/api/src/modules/aidlc` |
| Worker | Jalan: mengerjakan request selangkah demi selangkah dan menjaga aplikasi live | `apps/api/src/worker.ts` |
| Engine | Jalan, dengan Claude Code atau agent tiruan untuk tes | `apps/engine` |
| GitHub | Project bisa disalin dari repository GitHub, dan hasil yang disetujui dikirim balik bila dinyalakan | `apps/api/src/modules/aidlc/source-push.ts` |
| Rilis di luar komputer ini | Belum ada | [kontrak G3](docs/aidlc/kontrak-g3.md) |
| Engine di GitHub Actions (tahap E4) | Belum dibangun | [PRD bagian 8.4](docs/aidlc/PRD-AI-DLC.md) |
| Prototipe HTML awal | Arsip | [`prototype-html/`](prototype-html) |

## Menjalankan

Yang harus terpasang: Bun 1.4.3, Node 24, Git, dan PostgreSQL 18 dengan akun yang boleh membuat database.

1. Pasang dan siapkan. Ganti `user`, `password`, dan nama databasenya. Pakai nama database yang belum ada.

   PowerShell (Windows):

   ```powershell
   bun install
   $env:DATABASE_URL = "postgresql://user:password@localhost:5432/new_order"
   bun run setup
   ```

   macOS atau Linux:

   ```sh
   bun install
   DATABASE_URL='postgresql://user:password@localhost:5432/new_order' bun run setup
   ```

   `setup` menulis kedua file setelan, membuat database, dan mengisi data contoh.

2. Nyalakan. Satu perintah ini menjalankan website, API, dan worker:

   ```sh
   bun run dev
   ```

3. Buka http://localhost:3000/aidlc dan masuk sebagai salah satu akun contoh. Password semuanya `Password123!`.

   | Username | Peran | Bisa apa |
   |---|---|---|
   | `ana.kusuma` | Admin | Membuat project, mengisi kunci deploy, memutuskan request yang terhenti karena sistem |
   | `owen.halim` | Product Owner Tasks app | Mengatur project itu dan memutuskan request siapa pun di dalamnya |
   | `sari.lestari` | Product Owner Invoice portal | Sama, untuk project itu |
   | `rina.saputri` | Member | Mengirim request dan memutuskan request sendiri |
   | `obi.tanoto` | Member | Hanya melihat |

Tasks app dan Invoice portal hanya berisi riwayat contoh, tanpa kode. Untuk mencoba sungguhan, masuk sebagai `ana.kusuma`,
buka **Project**, lalu **Project baru**. Kodenya disimpan di `.superpowers/scratch/<nama-project>`; folder itu dibuat sendiri
saat API atau worker pertama kali jalan.

### Menyalakan AI sungguhan

Tanpa langkah ini, request berhenti di langkah AI pertama dengan pesan "Mode live tidak tersedia di server ini". Agent
sungguhan **memakai kuota atau biaya akun Claude Anda, dan tidak ada batas biaya**. Untuk project sungguhan, minta izin Alvien dulu.

1. Pasang [Claude Code](https://claude.com/claude-code), jalankan `claude` sekali, lalu masuk ke akun Anda.
2. Pasang browser untuk mengecek halaman: `cd apps/web`, lalu `bunx playwright install chromium`. Tanpa ini, pengecekan di
   browser dilewati atau menghentikan request bila project memintanya.
3. Tambahkan `AIDLC_LIVE=true` ke `apps/api/.env`, lalu nyalakan ulang `bun run dev`.

Untuk menghentikan semua agent: **Hentikan AI** di menu kiri.

| Setelan di `apps/api/.env` | Bawaan | Artinya |
|---|---|---|
| `AIDLC_LIVE` | `false` | Agent memakai Claude Code sungguhan. Ditolak di production |
| `AIDLC_GITHUB_PUSH` | `false` | Hasil yang disetujui dikirim ke `main` repository GitHub asal project |
| `AIDLC_REPOS_ROOT` | `.superpowers/scratch` | Folder tempat kode semua project. Di production wajib diisi, dan foldernya harus sudah ada |

### Kalau tidak jalan

| Yang terlihat | Penyebab dan jalan keluarnya |
|---|---|
| Baris "Mesin yang mengerjakan request (worker) sedang mati" di atas halaman, project baru terus "disiapkan", atau request tidak bergerak | Worker mati. Lihat baris `dev:worker` di terminal `bun run dev`, lalu nyalakan ulang perintah itu |
| "Mode live tidak tersedia di server ini" | `AIDLC_LIVE` belum dinyalakan (lihat di atas) |
| Langkah AI terputus lalu diulang | Worker mati di tengah langkah: `bun run dev` dihentikan, atau laptopnya mati |
| Kode worker sudah diubah tapi belum terasa | Worker mulai lagi sendiri begitu langkah AI yang sedang jalan selesai. Kalau tidak mau menunggu, hentikan `bun run dev` lalu nyalakan lagi; langkah itu diulang dari awal |
| `bun run setup` tidak mengubah setelan | File `.env` yang sudah ada tidak ditimpa. Ubah langsung isinya |
| Port 3000 atau 4000 terpakai | Hentikan `bun run dev` yang lain, termasuk yang di Docker |

### Engine saja, tanpa website

Memakai agent tiruan: tanpa model, tanpa biaya, tanpa database.

```sh
bun apps/engine/src/cli.ts sample --project <folder>
bun apps/engine/src/cli.ts submit --project <folder> --as Rina:Owner --title "..." --text "..."
bun apps/engine/src/cli.ts advance 1 --project <folder>
```

Daftar perintahnya muncul bila dijalankan tanpa argumen. Tesnya: `cd apps/engine`, lalu `bun test`.

## Isi repository

| Folder | Isinya |
|---|---|
| `apps/web` | Website (Next.js 16). Halaman New Order ada di `src/features/aidlc` |
| `apps/api` | API dan worker (Bun, Elysia, Drizzle, PostgreSQL). Modulnya `src/modules/aidlc` |
| `apps/engine` | Engine yang menjalankan agent, tes, merge, dan rilis |
| `packages/shared` | Kontrak data dan aturan alur yang dipakai bersama |
| `packages/ui` | Komponen dan gaya tampilan |
| `docs` | PRD, kontrak, dan standar |

Sebelum commit, jalankan `bun run check` (tipe, gaya kode, dan semua tes).

## Dokumen

- [PRD AI-DLC (PoC)](docs/aidlc/PRD-AI-DLC.md): peran, alur, gate, keamanan, metrik, tampilan.
- [Kontrak G3](docs/aidlc/kontrak-g3.md): server uji, rilis, rollback, dan kunci deploy.
- [Dari ide ke PRD produk](docs/aidlc/kemampuan-agent-produk.md): alat uji coba, baru bisa dijalankan lewat terminal.
- [Cara kerja dengan pemilik](docs/working-agreement.md) dan [aturan kode](AGENTS.md).
- [Referensi teknis platform](docs/platform.md): setelan, perintah, deploy dengan Docker, login, dan operasional.
- [Riset dan blueprint](prototype-html/docs/AI-DLC%20Fully%20Agentic_%20Riset%20Lanskap%20dan%20Blueprint%20dari%20Request%20sampai%20Deploy%20(Desember%202026).md), [roadmap](prototype-html/docs/ROADMAP-AI-DLC.md), dan [keputusan](prototype-html/docs/DECISIONS.md) dari tahap awal.
