# Kemampuan baru agent: dari ide ke PRD produk

Keputusan owner, 30 Desember 2026: alurnya mengikuti [`rancangan-agent-produk.md`](rancangan-agent-produk.md) (PRD 1.40 bagian 19.2,
P-1 sampai P-4; laporannya di bagian 18.9), dengan tiga hal yang tetap milik owner: skill tiap agent, bentuk PRD dari Mega-SDD, dan 5 putaran perbaikan tampilan.
Sejak PRD 1.48 alur ini terpasang di mesin dan website, dengan sakelar per project. Selama sakelarnya mati, alur request sehari-hari tidak berubah.

Tidak ada agent baru. Empat dari enam agent mendapat kerja tambahan **sebelum** sebuah aplikasi baru punya request, repo, atau kode.

| Urutan | Agent | Kerja baru | Hasil |
| --- | --- | --- | --- |
| 1 | System Analyst | PRD produk (bentuk Mega-SDD), cakupan versi pertama, daftar request berprioritas | `prd.md`, `requests.json` |
| 2 | UI/UX Designer | Cari produk sejenis di internet; program memotretnya; Designer mencatat yang bisa dipelajari | `references.md`, `references/` |
| 3 | UI/UX Designer | Aturan tampilan seluruh produk, dan dua layar terpenting yang bisa dibuka | `DESIGN.md`, `prototype/` |
| 4 | QA Engineer | Memberi nilai 1 sampai 5 untuk delapan hal dari gambarnya; Designer memperbaiki, paling banyak 5 kali | `pictures/`, nilai di `product.json` |
| 5 | Solution Architect | Panduan teknis, dan apa yang disentuh tiap request | `architecture.md`, gelombang di `requests.json` |

## Aturan yang dijaga kode, bukan AI

- **Tidak mengarang.** Setiap baris di bagian A sampai G PRD harus menunjuk sumbernya: `(brief)`, `(Q&A §2)`, atau `(unspecified)`. Yang tidak
  punya sumber dikembalikan sekali untuk diperbaiki, lalu ditolak. `(unspecified)` tidak boleh masuk versi pertama.
- **Pertanyaan dulu.** Kalau ada pertanyaan yang menghalangi, kerja berhenti setelah PRD, sebelum biaya lain keluar. Versi pertama dan
  daftar request boleh masih kosong sampai pertanyaannya dijawab.
- **Request lengkap.** Setiap isi versi pertama ada di sebuah request, dan tidak ada request yang membuat hal di luar itu.
- **Paralel dihitung kode.** Architect membuat daftar bagian aplikasi, lalu menyebut bagian mana yang disentuh tiap request. Dua request yang
  menyentuh bagian yang sama tidak pernah segelombang. Hitungannya seteliti daftar bagian itu: kalau Architect lupa menyebut satu bagian,
  kode tidak tahu. Ini saran urutan; yang memutuskan saat request berjalan tetap aturan Part di PRD.
- **Prioritas masuk akal.** Request `Must` tidak boleh menunggu request `Should` atau `Could`, dan hanya boleh menyebut layar yang ada.
- **Internet terpisah.** Yang mencari hanya punya `WebSearch`, di folder kosong, dan hanya diberi jenis produk, pengguna, dan wilayahnya.
  Yang memotret adalah program (`apps/engine/tools/reference-shots.ts`), bukan agent. Yang membaca gambarnya hanya punya `Read`, di folder
  berisi gambar itu saja. Yang merancang tidak punya internet.
- **Penjaga alamat.** Hanya `https` publik. Alamat komputer sendiri, jaringan pribadi, dan pengalihan ke sana ditolak, dan setiap berkas di
  halaman itu diperiksa sama. Tanpa login, unduhan, atau isian; halaman yang meminta login atau menolak dilewati.
- **Referensi kurang dari tiga** tidak menghentikan kerja, tetapi disebut di hasilnya beserta sebab tiap halaman yang gagal.
- **Satu kali koreksi.** PRD atau urutan request yang salah dikembalikan sekali, lengkap dengan jawaban lama dan apa yang salah.
- **Tiap agent hanya menulis filenya sendiri.** File lain yang berubah menghentikan kerja.
- **Tidak ada yang disetujui otomatis.** Hasilnya dibaca orang dulu.

## Batas 5 putaran untuk tampilan

Berlaku di dua tempat: layar rancangan di atas, dan request biasa yang sedang berjalan. Pada request biasa hanya dihitung kalau
**tampilan saja** ("Design check") yang belum beres. Setelah 5 putaran request naik ke G2 dengan hasil QA tetap belum lulus dan sisa
temuannya terlihat, lalu orang yang memutuskan. Kalau orang itu meminta perbaikan lagi, tampilannya
mendapat 5 putaran baru. Layar rusak, tes gagal, dan tujuan yang belum tercapai tetap tanpa batas seperti di PRD.

Pada layar rancangan, QA menilai titik fokus, huruf, susunan, warna, bahan, kepadatan, ciri khas, dan kerapian. Lulus bila tidak ada nilai
di bawah 4 dan browser tidak menemukan kesalahan. Yang diserahkan selalu versi **terbaik**, bukan yang terakhir; bila belum lulus, itu disebut
bersama sisa temuannya. Kalau koneksi putus di tengah jalan, versi terbaik sampai saat itu tetap diserahkan.

Beda dari PRD (1.35 ke atas): di sana semua batas perbaikan dihapus.

## Dipakai saat request berjalan

Kalau repo aplikasi menyimpan `prd.md` dan `architecture.md` yang disetujui di `docs/product/`, dan `DESIGN.md` di folder utamanya, System Analyst, Solution Architect, UI/UX Designer, Software
Engineer, dan QA membacanya di setiap request, supaya semua request menjadi satu produk. Request yang bertentangan dengan PRD disebut di
rencananya, supaya orang yang menyetujui tahu.

## Beda dari rancangan-agent-produk.md

Tiga hal ini keputusan owner:

| Hal | Rancangan Alvien | Di sini |
| --- | --- | --- |
| Putaran perbaikan | Paling banyak 3 | Paling banyak 5 |
| Bentuk PRD | Fitur Must sampai Won't, yang diputuskan sendiri ditandai "Asumsi" | Bentuk Mega-SDD: tiap klaim menunjuk sumbernya, yang tidak diketahui menjadi pertanyaan. Prioritas ada di tiap request; yang tidak dibuat ada di bagian F |
| Panduan Designer | Satu panduan singkat | Skill yang dipilih owner |

## Di website

Sakelar "Rancang produk dulu" ada di Pengaturan tiap project, bawaannya mati. Kalau menyala, halaman project menawarkan "Tulis ide" (project kosong)
atau "Susun PRD dari kode" (project yang sudah berisi). Hasilnya disetujui sekali, masuk `main`, lalu daftar request-nya tampil di halaman project
untuk dikirim satu per satu. Rinciannya di PRD bagian 18.10. Alat terminal (`apps/engine/src/real-product.ts`) tetap ada.

Yang disetujui adalah isi yang persis dilihat orang: `product.json` mencatat sidik (sha256) tiap dokumen, dan mesin mencocokkannya dengan git
sebelum apa pun masuk `main`.

## Belum ada

- Percobaan alur ini dengan Claude sungguhan. Percobaan 30 Desember 2026 (booking servis bengkel motor, $20,59, 45 menit) memakai alur lama:
  6 layar, tanpa nilai QA. Pencarian dengan `WebSearch` saja dan pembacaan gambar referensi belum pernah dicoba sungguhan.
- Pemotret sudah dicoba ke situs nyata: kurang dari separuh bisa dipotret. Sisanya menolak browser otomatis (misalnya Airbnb, Tokopedia, dan
  JobStreet) dan dilewati, jadi referensi kurang dari tiga bisa saja terjadi.
- Foto stok berlisensi. Huruf, ikon, dan komponennya sudah ada di `apps/engine/vendor/foundation/`.

Kode: `packages/shared/src/aidlc/product.ts` (aturan), `apps/engine/tools/reference-shots.ts` (pemotret), `apps/engine/src/product.ts` (urutan kerja), `apps/engine/src/product-prompts.ts`
(instruksi agent), `apps/engine/rules/product-prd.md` (format PRD), `apps/engine/vendor/mega-sdd/` (sumber format).
