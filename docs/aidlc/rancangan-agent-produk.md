# Rancangan produk dulu, lalu request

Status 30 Desember 2026: **langkah 2 sampai 6 sudah dibangun** dan diuji dengan agent tiruan (PRD bagian 18.10), sesudah Alvien menyetujui
pemasangannya (disampaikan Haikal). Uji coba nyata (langkah 1 dan 7) belum dijalankan. Status sebelumnya: arahnya disetujui Alvien, 29 Desember 2026 ("boleh, lengkapi kemampuan agent agent itu"). Uji coba (langkah 1) boleh jalan.
Pemasangan ke mesin agent (langkah 2 dan seterusnya) menunggu hasil uji coba dinilai Alvien. Dikerjakan Haikal (Alvien, 30 Desember 2026;
PRD bagian 19.2).

## Tujuan

Orang menulis satu kalimat, misalnya "Buatkan portal lowongan kerja untuk Kalimantan Selatan", dan hasilnya setara produk yang
dipakai orang sekarang: lengkap, seragam antar request, dan tidak terlihat dibuat AI.

Yang diminta Alvien, 29 Des 2026:

- desain agent sekarang "AI slop"; hasilnya harus setara standar industri dari prompt yang singkat;
- agent mencari referensinya sendiri di internet; orang hanya memberi identitas bawaan project (logo, warna, foto);
- memakai agent yang sudah ada, tanpa peran baru;
- PRD produk ditulis dulu, baru turun ke request, supaya hasil tiap request seragam.

## Yang ditemukan (portal lapak-kerja, request 1 sampai 4)

| Temuan | Bukti |
|---|---|
| Tiap request memutuskan sendiri | Desain #1: "Papan Kerja", lowongan di Samarinda. #2 dan #3: "Portal Kerja Kalsel" |
| Tidak ada dokumen untuk seluruh produk | `spec.md` #4 berisi 4.651 kata, tetapi hanya untuk #4; repo tidak punya PRD atau `DESIGN.md` |
| Desainer tidak pernah melihat contoh bagus | Alat Designer: Read, Glob, Grep, Write. Tanpa internet |
| Desainer tidak punya bahan | Tidak ada berkas huruf; satu-satunya gambar aplikasi adalah `bekantan.svg` |
| Desain ditulis, bukan dilihat | `design.md` dan `sketch.svg` hitam putih; perbaikan Figma hanya untuk warna, gaya teks dan kontras |
| Mutu tampilan tidak dinilai | QA hanya menolak M-01 sampai M-09 |

## Cara yang dipertimbangkan

| Cara | Untung | Rugi |
|---|---|---|
| A. Dokumen produk ditulis di dalam request pertama | Tanpa langkah baru | Request pertama jadi besar, dan salah arah baru ketahuan bersama rencana kodenya |
| **B. Satu run khusus "rancangan produk" di awal project (dipilih)** | Memakai mesin, log, persetujuan dan biaya yang ada; salah arah murah diperbaiki | Satu persetujuan tambahan per project |
| C. Tahap terpisah di luar run | Bebas dirancang | Perlu penyimpanan, layar, izin dan pemulihan baru |

B juga cocok dengan jawaban Alvien soal alur: request sehari-hari tidak berubah.

## Alur

1. **Prompt singkat** di project baru. Mesin menjalankan run rancangan produk lebih dulu.
2. **System Analyst** menulis `docs/product/prd.md` (paling banyak tiga halaman) dan `docs/product/requests.json`.
3. **UI/UX Designer, tahap "Mencari referensi"**: mencari produk nyata yang sejenis dan melihat gambarnya.
4. **UI/UX Designer, tahap "Merancang"**: menulis `DESIGN.md` dan dua layar terpenting sebagai halaman HTML yang bisa dibuka.
5. **QA Engineer** menilai gambar layarnya terhadap referensi. Designer memperbaiki, paling banyak tiga putaran.
6. **Solution Architect** menulis `docs/product/architecture.md`: teknologi, data utama, pola kode, batasan.
7. **Satu persetujuan orang.** Yang dilihat: ringkasan PRD, dua layar, referensinya, dan daftar request. Bisa minta perubahan.
8. Setelah disetujui, dokumennya masuk `main` project. Push ke GitHub tetap menunggu orang menekan Push.
9. **Daftar request yang diusulkan** muncul sebagai saran. Tidak ada yang jalan sendiri; orang yang mengirimnya.

Request berikutnya membaca ketiga dokumen itu lebih dulu. Bila bertentangan dengan PRD, itu disebut di persetujuan rencana. Bila
request mengubah aturan produk, System Analyst memperbarui PRD di run yang sama. Perbaikan kecil (jalur ringan) tidak menyentuhnya.

### Kapan PRD ditulis (usulan, menunggu koreksi Alvien)

Membuat project tidak menjalankan agent. PRD ditulis sesudahnya, saat ada yang bisa dijadikan bahan:

| Project | Pemicu | Bahan |
|---|---|---|
| Baru, masih kosong | Prompt pertama dikirim | Prompt itu dan identitas project bila ada |
| Sudah ada kodenya | Orang menekan "Susun PRD dari kode", ditawarkan setelah project tersambung | Kode dan layar yang ada; fakta dari kode dan dugaan ditulis terpisah |
| Sudah punya PRD sendiri | Sama, tetapi PRD itu dibaca dan dilengkapi, tidak ditulis ulang | PRD itu dan kodenya |

Di project yang sudah ada, langkah ini boleh dilewati: request tetap berjalan seperti sekarang, tanpa jaminan seragam. Untuk revamp
(skenario Next.js), PRD mencatat dulu apa yang dilakukan aplikasi sekarang, lalu apa yang dipertahankan, diubah, dan dibuang.

### Rombak tampilan project yang sudah ada (PRD 19.8, mesin 31 Des 2026)

System Analyst membaca tulisan orangnya dan memutuskan. Bawaannya tampilan dipertahankan: tidak ada referensi yang dicari dan tidak ada
layar yang digambar. Rombak hanya bila ia bisa mengutip kata orangnya yang meminta itu; program mencari kutipannya di tulisan aslinya.

| Bagian | Cara kerjanya | Yang memeriksa |
|---|---|---|
| Identitas | Nama, logo, warna, dan font diambil dari kode, masing-masing dengan berkas dan barisnya. Yang tidak ada ditanyakan sebelum apa pun digambar | Program mencari nilainya di baris itu (`restyleProblems`); bagian "Identity, never changed" di `DESIGN.md` ditulis program, bukan agent |
| Sebelum dan sesudah | Layar yang ada difoto dari server aplikasinya, atau dari berkasnya bila halaman biasa | Layar yang tidak bisa difoto disebut dengan alasannya: butuh masuk dulu, alamatnya tidak ada, atau terbuka kosong (`screens-now.ts`) |
| Fungsi | Request hanya boleh membuang fungsi bila orangnya sendiri bilang fungsi itu boleh hilang. Usul tambah atau buang ditulis di daftar terpisah | Program menolak `removes` tanpa kata orangnya di bagian F PRD |
| Daftar request | Setiap layar yang digambar ulang punya request yang membawanya masuk | Program |

Hasilnya ada di `ProductProposal.restyle`; tanpa itu tampilannya dipertahankan. Bahwa layar baru tidak kehilangan fungsi dinilai QA dari
gambar sebelum dan sesudah: itu penilaian, bukan jaminan program.

## Tambahan tiap agent

| Agent | Tambahan |
|---|---|
| System Analyst | PRD produk: masalah dan pengguna, ukuran keberhasilan, fitur dengan prioritas (Must, Should, Could, Won't), cakupan versi pertama, alur pengguna, aturan bisnis, istilah tetap (nama produk, wilayah, sebutan). Yang diputuskan sendiri ditandai "Asumsi" |
| UI/UX Designer | Mencari referensi, memilih fondasi, merancang dalam HTML, melihat hasilnya sendiri, memperbaiki |
| Solution Architect | Panduan teknis untuk seluruh produk, dan request mana yang saling bergantung atau aman berjalan paralel |
| QA Engineer | Menilai mutu visual dengan daftar nilai tetap; saat request dibangun, membandingkan layar jadi dengan `DESIGN.md` dan layar yang disetujui |

`requests.json`: untuk tiap request nama, isi, layar, `dependsOn`, dan prioritas. Program memeriksa bentuknya dan menolak
ketergantungan yang berputar.

## Referensi dari internet

Pencarian dan perancangan adalah dua panggilan terpisah, karena isi website tidak bisa dipercaya:

1. **Mencari.** Panggilan dengan `WebSearch` saja, di folder kosong. Masukannya hanya jenis produk, pengguna, dan wilayah; tidak ada
   teks request, nama project, nama klien, atau kode. Keluarannya daftar alamat menurut skema.
2. **Memotret.** Program mesin, bukan agent, membuka alamat itu di Chromium dan mengambil gambar layar laptop dan HP. Hanya `https`
   publik: alamat lokal, jaringan pribadi, dan pengalihan ke sana ditolak. Tanpa login, cookie, unduhan, atau isian. Halaman yang
   meminta login atau menolak dibuka dilewati, tidak diakali.
3. **Membaca gambarnya.** Panggilan dengan `Read` saja, di folder yang hanya berisi gambar itu. Keluarannya catatan menurut skema:
   susunan, ukuran huruf, kepadatan, foto, gerak, dan alasan produk itu dipilih atau dibuang.
4. **Merancang.** Panggilan yang boleh melihat project, tanpa internet. Ia menerima catatan dan gambar sebagai bahan, bukan perintah.

Aturan pemilihan: 5 sampai 8 produk yang benar-benar dipakai orang, ditambah dua dari bidang lain; bukan galeri template. Yang diambil
prinsipnya. Logo, foto, teks, dan kode orang lain tidak pernah masuk project. Gambar referensi disimpan di folder mesin, tidak
di-commit; di project hanya tercatat nama, alamat, dan yang dipelajari darinya.

Bila internet mati atau kurang dari tiga referensi didapat, Designer lanjut dengan fondasi saja dan itu ditulis di persetujuan.

## Fondasi

Folder mesin berisi bahan yang boleh dipakai project, tiap berkas dengan sumber dan lisensinya:

- **Huruf:** beberapa keluarga berlisensi OFL sebagai berkas `woff2`, dengan pasangan yang sudah dicoba.
- **Ikon:** satu set berlisensi bebas; ikon yang dipakai saja yang disalin ke project.
- **Komponen:** tombol, isian, daftar, tabel, dialog, navigasi, dan keadaan kosong, dalam HTML dan CSS dengan token.
- **Foto:** foto dari orang selalu didahulukan. Foto stok baru dipakai bila lisensinya tercatat; tanpa foto yang layak, layar
  dirancang supaya tetap bagus tanpa foto.

Aturan yang ada sekarang dirapikan, bukan ditambah: Designer membaca satu panduan singkat, dan daftar larangan pindah ke penilai.

## Penilaian mutu

Penilai tidak melihat alasan Designer. Ia mendapat gambar layar, referensi, dan `DESIGN.md`, lalu memberi nilai 1 sampai 5 dengan
bukti dan perbaikan untuk: titik fokus, hierarki huruf, susunan dan ruang, warna, bahan (ikon, foto, huruf), kepadatan yang cocok
dengan tugasnya, ciri khas produk, dan kerapian. Lulus bila tidak ada nilai di bawah 4. Setelah tiga putaran, layar terbaik tetap
diserahkan bersama catatan yang belum lulus; tidak pernah disebut lulus bila belum.

Nilai dari agent bukan bukti akhir. Buktinya penilaian orang di uji coba.

## Uji coba (langkah 1)

Di folder terpisah `.superpowers/scratch/uji-produk/`, tanpa mengubah mesin, database, atau repo lapak-kerja:

1. Masukan satu kalimat: "Buatkan portal lowongan kerja untuk Kalimantan Selatan."
2. PRD, referensi, `DESIGN.md`, panduan teknis, daftar request. **Berhenti; Alvien menyetujui atau mengoreksi.**
3. Dua layar: halaman depan dan dasbor perusahaan, terang dan gelap, laptop dan HP.
4. Disandingkan dengan versi sekarang tanpa label. Alvien dan tim UI memilih.

Dicatat: biaya, waktu, jumlah putaran, referensi yang gagal dibuka. Lulus bila versi baru dipilih untuk kedua layar oleh mayoritas
penilai. Bila tidak, rancangan ini diubah sebelum ada yang dipasang.

## Memasang ke mesin (setelah uji coba lulus)

| Langkah | Isi | Bukti selesai |
|---|---|---|
| 2 | Kontrak bersama: jenis run, tiga dokumen, `requests.json`, tahap dan persetujuannya | Tes aturan di `packages/shared` |
| 3 | System Analyst dan Solution Architect: menulis dokumen, membacanya di tiap request, memperbarui PRD | Tes mesin dengan agent tiruan |
| 4 | Referensi: panggilan terpisah, pemotret halaman, penjaga alamat | Tes alamat pribadi, pengalihan, dan isi halaman yang memberi perintah |
| 5 | Fondasi, rancangan HTML, penilaian dan putaran perbaikan | Tes batas putaran; satu run nyata |
| 6 | Web: tampilan persetujuan, daftar request, tahap "Mencari referensi", sakelar per project | Mockup disetujui dulu, lalu dibandingkan |
| 7 | Satu project baru dari satu kalimat, ujung ke ujung | Run nyata yang dinilai Alvien |

Sakelarnya per project. Mati berarti cara kerja sekarang persis seperti sebelumnya. Figma tetap pilihan: bila menyala, ia menggambar
dari layar HTML yang sudah disetujui, layar utama dulu.

Langkah 2 sampai 5 dikerjakan Haikal, langkah 6 tim web. Kontrak bersamanya diusulkan dan disepakati dulu (`pesanan-haikal.md` bagian 0).

## Risiko

- **Kuota dan waktu** per project baru naik. Besarnya diukur di uji coba, belum diperkirakan di sini.
- **Mirip referensi.** Penilai juga membandingkan kemiripan; layar yang meniru satu produk dikembalikan.
- **PRD usang.** PRD hanya berubah lewat run yang disetujui, dan tiap request menyebut bila bertentangan.
- **Identitas merek** tetap butuh orang. Agent tidak mengarang logo klien, testimoni, atau angka pengguna.

## Keputusan yang diambil sendiri (bisa dikoreksi)

- Persetujuan rancangan produk sekaligus memasukkan dokumennya ke `main` project, karena isinya hanya dokumen. Penjaga berkas menolak
  run ini bila menyentuh berkas di luar `docs/product/`, `DESIGN.md`, dan folder run-nya.
- Layar contoh disimpan di folder run sebagai acuan, bukan sebagai kode aplikasi.
- Referensi ditampilkan ke orang sebagai nama dan alamat; gambarnya tidak disebarkan.
