# Kemampuan baru agent: dari ide ke PRD produk

Keputusan owner, 30 Desember 2026. Ini versi pertama dari pesanan PRD 1.40 bagian 19.2 (P-1 sampai P-4), dibuat sebelum
[`rancangan-agent-produk.md`](rancangan-agent-produk.md) terbaca. Hanya jalan dari terminal, jadi alur request sehari-hari tidak berubah.

Tidak ada agent baru. Empat dari enam agent mendapat kerja tambahan **sebelum** sebuah aplikasi baru punya request, repo, atau kode.

| Urutan | Agent | Kerja baru | Hasil |
| --- | --- | --- | --- |
| 1 | System Analyst | PRD produk (format Mega-SDD), cakupan versi pertama, daftar request | `product-prd.md`, `requests.json` |
| 2 | Solution Architect | Panduan teknis, dan apa yang disentuh tiap request | `technical-guide.md`, gelombang di `requests.json` |
| 3 | UI/UX Designer | Cari referensi di internet, lalu buat layar yang bisa dibuka | `references.md`, `design.md`, `prototype/` |
| 4 | QA Engineer | Menilai tampilan dari gambarnya | Temuan; UI/UX Designer memperbaiki, paling banyak 5 kali |

## Aturan yang dijaga kode, bukan AI

- **Tidak mengarang.** Setiap baris di bagian A sampai G PRD harus menunjuk sumbernya: `(brief)`, `(Q&A §2)`, atau `(unspecified)`. Yang tidak
  punya sumber dikembalikan sekali untuk diperbaiki, lalu ditolak. `(unspecified)` tidak boleh masuk versi pertama.
- **Pertanyaan dulu.** Kalau ada pertanyaan yang menghalangi, kerja berhenti setelah PRD, sebelum biaya lain keluar. Versi pertama dan
  daftar request boleh masih kosong sampai pertanyaannya dijawab.
- **Request lengkap.** Setiap isi versi pertama ada di sebuah request, dan tidak ada request yang membuat hal di luar itu.
- **Paralel dihitung kode.** Architect membuat daftar bagian aplikasi, lalu menyebut bagian mana yang disentuh tiap request. Dua request yang
  menyentuh bagian yang sama tidak pernah segelombang. Hitungannya seteliti daftar bagian itu: kalau Architect lupa menyebut satu bagian,
  kode tidak tahu. Ini saran urutan; yang memutuskan saat request berjalan tetap aturan Part di PRD.
- **Internet terpisah.** Pencarian referensi berjalan di folder kosong tanpa alat file, dan hanya diberi jenis produknya, bukan isi idenya.
  Referensi yang halamannya tidak benar-benar dibuka agent dibuang.
- **Satu kali koreksi.** PRD atau urutan request yang salah dikembalikan sekali, lengkap dengan jawaban lama dan apa yang salah.
- **Tiap agent hanya menulis filenya sendiri.** File lain yang berubah menghentikan kerja.
- **Tidak ada yang disetujui otomatis.** Hasilnya dibaca orang dulu.

## Batas 5 putaran untuk tampilan

Berlaku di dua tempat: layar rancangan di atas, dan request biasa yang sedang berjalan. Pada request biasa hanya dihitung kalau
**tampilan saja** ("Design check") yang belum beres. Setelah 5 putaran request naik ke G2 dengan hasil QA tetap belum lulus dan sisa
temuannya terlihat, lalu orang yang memutuskan. Kalau orang itu meminta perbaikan lagi, tampilannya
mendapat 5 putaran baru. Layar rusak, tes gagal, dan tujuan yang belum tercapai tetap tanpa batas seperti di PRD.

Pada layar rancangan, yang dihitung juga kesalahan yang dilaporkan browser. Yang tersisa, dan alasan UI/UX Designer tidak mengikuti sebuah
temuan, ditulis di `product.json`.

Beda dari PRD (1.35 ke atas): di sana semua batas perbaikan dihapus.

## Dipakai saat request berjalan

Kalau repo aplikasi menyimpan hasil yang disetujui di `docs/product/`, System Analyst, Solution Architect, UI/UX Designer, Software
Engineer, dan QA membacanya di setiap request, supaya semua request menjadi satu produk.

## Beda dari rancangan-agent-produk.md

Perlu disepakati dengan Alvien sebelum dipasang ke alur request.

| Hal | Rancangan Alvien | Yang dibuat sekarang |
| --- | --- | --- |
| Putaran perbaikan | Paling banyak 3 | Paling banyak 5 (keputusan owner) |
| Bentuk PRD | Fitur berprioritas Must sampai Won't, yang diputuskan sendiri ditandai "Asumsi" | Format Mega-SDD: tiap klaim menunjuk sumbernya, yang tidak diketahui menjadi pertanyaan (keputusan owner) |
| Referensi | Cari alamat, program memotret halamannya, agent membaca gambarnya; 5 sampai 8 produk | Agent mencari dan membaca teks halamannya; paling banyak 8, tanpa gambar |
| Layar | Dua layar terpenting | Semua layar versi pertama, paling banyak 8 |
| Penilaian QA | Nilai 1 sampai 5 untuk delapan hal, dibandingkan dengan referensi | Daftar temuan menurut aturan tampilan, tanpa nilai |
| Tempat berjalan | Satu run khusus dengan satu persetujuan | Fase terpisah dari terminal, belum ada persetujuan di web |
| Nama berkas | `prd.md`, `architecture.md`, `DESIGN.md` | `product-prd.md`, `technical-guide.md`, `design.md` |
| Fondasi | Huruf, ikon, komponen, dan foto berlisensi | Belum ada |
| Project yang sudah punya kode | PRD disusun dari kodenya | Belum ada |

## Belum ada

- Halaman web dan antrean untuk fase ini: sekarang hanya lewat terminal (`apps/engine/src/real-product.ts`).
- Menyalin hasil ke `docs/product/` dan mengirim daftar request ke web masih dikerjakan orang.
- Percobaan penuh dengan Claude sungguhan sampai putaran terakhir. Percobaan pertama (30 Desember 2026, ide booking servis bengkel motor)
  sudah melewati PRD, panduan teknis, pencarian internet, 6 layar, dan penilaian QA pertama. Sampai di situ biayanya $8,53; yang terbesar
  pembuatan layar ($5,62) dan satu kali penilaian QA ($1,90). Belum ada batas biaya.

Kode: `packages/shared/src/aidlc/product.ts` (aturan), `apps/engine/src/product.ts` (urutan kerja), `apps/engine/src/product-prompts.ts`
(instruksi agent), `apps/engine/rules/product-prd.md` (format PRD), `apps/engine/vendor/mega-sdd/` (sumber format).
