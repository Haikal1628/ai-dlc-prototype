# Triage: kata Indonesia biasa yang terbaca sebagai pemicu

Catatan untuk pemilik aturan triage (`packages/shared/src/aidlc/run.ts`, `HIGH_RISK` dan `FEATURE`, PRD §5.2).
Kodenya tidak diubah di sini: ini bukti dari run sungguhan, supaya keputusannya diambil oleh pemilik aturan.

## Yang terjadi

| Trial | Run | Kata | Arti di permintaan | Dibaca triage sebagai | Akibat |
| --- | --- | --- | --- | --- | --- |
| buku-resep | 1 "Tambah website buku resep pribadi" | `hapus` (2 kali) | "Hapus resep harus dikonfirmasi dulu" dan "hapus semua data, dengan konfirmasi": fitur aplikasi, data lokal di browser pengguna | "data migration or deletion", risiko **High** | bisa diperdebatkan: "hapus semua data" memang penghapusan data, hanya bukan data sistem. Jalur penuh tetap benar karena ini fitur baru |
| buku-resep | 2 "Perbaiki tulisan null dan tampilan HP" | `baru` | "kolom Malam baru terlihat kalau tabelnya digeser" = "baru kelihatan" (keterangan waktu), bukan fitur baru | "A new feature or behaviour change", risiko Medium | salah tangkap: perbaikan tampilan lewat jalur penuh, Business Analyst, Solution Architect dan G1 ikut jalan |
| landing-page (17 Des) | 1 | `masuk`, `secret` | kata biasa di permintaan, bukan login atau rahasia aplikasi (kalimat persisnya tidak tersimpan lagi: repo trial itu sudah dihapus) | "login and sessions" dan "secrets", risiko High | salah tangkap |

Bunyi aturan run buku-resep diambil dari `buku-resep.aidlc-home/runs/<n>/record.json` (`run.triage.rule`).

## Kenapa terjadi

Kata Indonesia dicocokkan sebagai kata utuh, tanpa melihat kata di sekitarnya. Kata seperti `hapus`, `masuk` dan `baru`
sangat umum dalam permintaan biasa, jadi tiap kemunculannya menaikkan jalur atau risiko.

## Pilihan (untuk diputuskan pemilik aturan)

1. Biarkan: "kalau ragu, jalur penuh" memang prinsip PRD §5.2. Ongkosnya run kecil jadi lebih mahal dan G1 ditanyakan.
2. Pakai frasa, bukan kata tunggal, untuk kata Indonesia yang umum: misalnya `hapus (semua )?data|hapus akun|hapus tabel`
   (run 1 tetap terbaca karena "hapus semua data"),
   `masuk (akun|log)|halaman masuk`, `fitur baru|halaman baru|tombol baru`.
3. Jadikan kata umum itu sinyal lemah: ia hanya menaikkan jalur bila muncul bersama kata kedua dari kategori yang sama.

Saran: pilihan 2, dengan tes golden dari kalimat-kalimat di tabel di atas (yang harus tetap terbaca dan yang tidak).
