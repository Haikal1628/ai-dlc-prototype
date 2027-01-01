# PRD AI-DLC: Human-Aligned Autonomous Engineering (PoC)

| | |
| --- | --- |
| Status | Draft untuk didiskusikan tim. Resmi setelah keputusan di [bagian 14](#14-keputusan-terbuka) diambil. |
| Versi | 1.60, 1 Januari 2027 (1.60: tiga sisa dari penggabungan dibereskan, 18.14 butir 5: ketujuh halaman kembali di bawah batas ukurannya, judul mengulang di log mengikuti effort pilihan Admin, dan database laptop Haikal sudah dimigrasi; 1.59: pekerjaan Haikal digabung dengan versi 1.58, laporannya di 18.14: 19.3 sampai 19.8 dibangun di mesin kecuali APK, perbaikan di 19.9, Tailwind dan arah pemakaian kode untuk web baru, 18.11; aplikasi HP dengan React Native, Flutter, atau Kotlin sesuai pilihan orang, Flutter dan Kotlin belum pernah di-build, 18.12 dan 19.5; ringkasannya di 18.13. Di cabang Haikal isi ini sempat bernomor 1.55 sampai 1.58, nomor yang juga dipakai Alvien; yang berlaku nomor di sini. 1.58: cahaya kantor 3D mengikuti jam perangkat, bagian 12.12.7a; 1.57: model dan effort per agent dibangun di Pengaturan, tab Pembantu AI, 19.7 M-1 sampai M-5; 1.56: tiga latihan lagi di Bantuan, yaitu anggota, bagian aplikasi, dan pengaturan project; 1.55: pesanan 19.10, agent perancangan lebih matang, untuk Haikal; 1.54: halaman Keamanan dan kode sebelum dan sesudah dibangun di web, 19.9; OWASP ZAP menguji aplikasi yang menyala pada request yang rawan, K-8; latihan terpandu di Bantuan; Kantor 3D bergaya clay dengan kompleks, taman, dan jalan dari acuan nyata, 12.12.6 dan 12.12.7a; 1.53: project hanya dibuat dari menu Project; menu Perencanaan, Request, dan Keamanan dipisah; 19.8 dan 19.9 disesuaikan dan mesinnya dikerjakan sesi code; 0.2: struktur satu aplikasi dua area, peta halaman lengkap; 0.3: spesifikasi Kantor 3D dan live coding view; 0.4: prinsip transparansi; 0.5: mode jaring sebagai visual utama, Kantor 3D ditunda; 0.6: rencana uji rancangan tahap A; 0.7: arah visual, karakter, dan kamera Kantor 3D; 0.8: pandangan atas, periksa meja, agent menganggur; 0.8.1: aturan agent menganggur disederhanakan; 0.9: storyboard lengkap dengan kamera, sinematik lewat klik Owner; 0.9.1: keputusan akun agent; 0.10: tanpa label melayang, Owner duduk lebih dulu, POV monitor, QA menyerahkan laporan FAIL; Planner bergantian duduk dan berkeliling; 0.11: perangkat hanya desktop; 0.12: nama peran dunia nyata (keputusan 19), SLA 24 jam lalu 24 jam, rubrik triage dua lapis, dua bahasa, PRD diselaraskan dengan keputusan 15, interface siap produksi dengan API dan database (keputusan 15), usulan E4 GitHub Actions (bagian 8.4), run paralel antar project, temuan E3 pada pertanyaan dan tes terkunci, project multi-anggota, aturan keputusan multi-orang, area kerja tiga halaman, Beranda lengkap, empat tab, transparansi berlapis; 0.13: mode jaring berbentuk kantor bermeja yang melebar ke samping, keputusan 22; 0.14: satu persetujuan G2 (keputusan 23), batas biaya $1 per run dan $10 per hari (keputusan 20); 0.15: mode jaring final tanpa Orchestrator tampil (keputusan 22), agent per bidang (keputusan 13), pengerjaan mesin agent oleh Haikal; batas harian sebagai status, keputusan 20; tanpa badge di atas judul; kartu keputusan berbahasa awam dan disederhanakan, rekomendasi AI keputusan 24; 0.16: keputusan 13 direvisi dari hasil uji menjadi satu Software Engineer dengan aturan per bidang, bentrok saat merge memarkir run, kontrak data kartu keputusan bagian 12.13; 0.17: satu Software Engineer dengan agent tambahan sesuai kebutuhan (keputusan 13), sinkron ke `main` terbaru sebelum merge (bagian 7), target lulus PoC dan Superadmin sebagai keputusan yang harus diambil sebelum serah terima, dokumen serah terima mesin agent; 0.18: Kantor 3D dibangun, paling akhir dalam urutan interface (keputusan 8); 0.19: aset 3D dibuat sendiri, gaya low-poly dengan kegiatan karakter tetap rinci; 0.20: putar ulang run dibangun, agent ditandai perannya saja tanpa penanda AI; 0.21: 3D hanya dibuka lewat tombol "Lihat 3D"; 0.22: bar atas satu baris; 0.23: Beranda dua kolom; 0.24: halaman masuk New Order; 0.25: Request baru sebagai modal dua langkah dengan lampiran dokumen; 0.26: tata letak live coding view dan istilah headless terminal; 0.27: delapan peran agent bernama jabatan industri, lima di antaranya bersyarat (keputusan 26); 0.28: Detail run berbahasa awam di seluruh halaman, gaya live coding view, tanpa gradasi warna di seluruh aplikasi (keputusan 27); 0.29: tindak lanjut temuan Security Engineer, tampilan live coding view Security Engineer dan QA Engineer; 0.30: susunan panel Bantuan; 0.31: lima menu dengan Decisions dan Requests, grup Admin empat menu (keputusan 11 direvisi); 0.32: area admin berbahasa awam, lencana Practice; 0.33: Kantor 3D di sudut lantai gedung dengan delapan agent, pola serah terima, bubble kutipan artefak, dan kegiatan santai; keputusan 28 sampai 30; 0.34: mode jaring dengan delapan peran, klik meja membuka panel kanan; 0.35: tiga peran orang per project, keputusan 31; 0.36: cara kerja delapan agent dan kontrak log kejadian, bagian 4.5; 0.37: halaman Projects dan Project, tab Requests; 0.38: tab File dan bukti di Detail run; 0.39: tampilan kosong, loading dan gangguan, huruf, tanpa liquid glass, keputusan 32; 0.40: Audit tab Run decisions, gaya minimalis modern untuk seluruh aplikasi, keputusan 33; 0.41: Insights tab Spending; 0.42: Settings tab AI helpers; 0.43: peran orang Admin, Product Owner, Member (keputusan 31 direvisi), People and access; 0.44: Ground rules dan Results gaya keputusan 33; 0.45: App activity, live coding view dengan Working now, serah terima, terminal besar, kurasi, UI/UX dan tab Sketch; 0.46: detail Kantor 3D, isi layar dari data run, hover dan kartu agent, dashboard dinding yang bisa diklik, konsol rak, jam, pilihan Quality; 0.47: isi kode di layar Software Engineer ditunda sampai agent Haikal selesai, dikerjakan tim web; 0.48: animasi tombol tema matahari dan bintang; 0.49: batas biaya mode terminal engine, solo developer hanya proyek pribadi; 0.50: PoC end to end, deploy, G3, dan rollback masuk cakupan; 0.51: solo developer boleh di proyek mana pun, tetap ditandai; 0.52: tampilan G3, live, dan rollback; 0.53: three.js disetujui untuk Kantor 3D; 0.54: animasi logo sidebar; 0.55: bar atas dikurasi; 0.56: Help v2; 0.57: lebih sedikit teks; 0.58: bubble chat 3D diketik; 0.59: isi kode nyata di See the work; 0.60: kurasi See the work diselaraskan, tanpa penggeser dan pengatur kecepatan; 0.61: isi dokumen agent analis di See the work; 0.62: teks temuan Security di See the work; 0.63: UI/UX Designer dan QA Automation Engineer bergiliran; 0.64: batas biaya per run hanya peringatan, run tidak dihentikan; 0.65: mockup 3D v2 dan dispenser yang bisa diklik; 0.66: See the work v2, jalur peran berikon bergerak dan terminal lembut; 0.67: halaman masuk tanpa Google dan Apple, akun dibuat Admin; 0.68: editor dan terminal satu panel gelap bergaya VS Code dengan teks neon; 0.69: jalur peran menggantikan stepper tahap di See the work; 0.70: angka menghitung naik dan kartu masuk berurutan saat data pertama tampil, bagian 12.8; 0.71: logo v2 kotak N monokrom, keputusan 33 butir 7; 0.72: rencana pembangunan G3 dengan kontrak bersama lebih dulu, bagian 8.6; 0.73: kontrak G3 disetujui, `docs/aidlc/kontrak-g3.md`; 0.74: project baru dari halaman Projects, kosong, folder, atau GitHub; 0.75: folder lokal disalin, pengaturan awal sebagai commit lokal; 0.76: Detail run v2, tombol kembali, Flow dan Activity ringkas dan bergerak; 0.77: ikon sidebar dua nada yang bergerak; 0.78: pemisahan tugas dihapus, pengirim memutuskan request-nya sendiri; 0.79: perubahan engine untuk Haikal, sinkron sebelum merge dan Area; 0.80: bagan alur pemakaian per peran; 0.81: paralel dalam satu project, server test per run, engine di GitHub organization; 0.82: self-hosted runner di mesin tim; 0.83: Home v4 dengan angka besar dan grafik titik run, sidebar kartu mengambang tanpa bar atas; 0.84: kill switch satu baris di sidebar; 0.85: Parts, pembagian aplikasi dari cerita PO; 0.86: desain Figma, design system dan layar, app baru desain dulu dan app lama solusi dulu; 0.87: token Figma per organisasi lewat integrations, pertanyaan Keep in Figma tetap; 0.88: model dan biaya Parts dan Figma, Opus 5.5 dari uji banding; 0.89: agent engine memakai Opus 5.5; 0.90: View in 3D langsung membuka Kantor 3D di layar penuh; 0.91: kill switch ditekan lalu digeser; 0.92: draf request baru disimpan sampai benar-benar dibuang; 0.93: jalan pintas Kantor 3D di sidebar; 0.94: tiga peran dibangun sekarang, batas lampiran, alur Figma ditunda; 0.95: tab Files dan baris Room left kembali di Detail run v2; 0.96: FR-UI-03, FR-UI-27, FR-UI-32 dan teknologi Kantor 3D diselaraskan dengan keputusan yang sudah ada; 0.97: jaring kecil di Beranda dihapus; 0.98: angka PoC yang [TBD] ditetapkan dari riset; 0.99: frontend dan backend digabung di satu agent; 1.00: sempat dinamai Software Engineer; 1.01: tidak ada agent tambahan, agent itu juga mengerjakan database dan DevOps, tepat 8 agent; 1.02: namanya tetap Software Engineer, singkatan SE (Alvien, 19 Des 2026: "namanya jangan full stack tetap software engineer aja"); 1.03: mode jaring v3 (8 lingkaran agent dengan ikon) dan Full view di Kantor 3D; 1.04: ikon agent tebal dan timbul, lingkaran tetap datar; 1.05: teks ringkas, istilah teknis diganti kata biasa, mode terang mengikuti referensi; 1.06: enam agent (Business Analyst digabung ke System Analyst, QA Automation Engineer dihapus), navigasi Kantor 3D bersih; 1.07: pojok hiburan di Kantor 3D dan aturan kegiatan agent yang menganggur, mode jaring enam lingkaran; 1.08: run paralel per part di dalam satu project; 1.09: alur persetujuan dan nama agent diselaraskan di seluruh PRD; 1.10: alur final, G2 "Try it, then approve", tanpa pilihan paralel untuk PO, request seluruh aplikasi mendapat giliran berikutnya, Change part; 1.11: tombol ganti bahasa EN/ID di kaki sidebar; 1.12: loader logo, transisi awan, intro drone ke Menara Bank Mega, kantor di lantai 14, lift, satpam, pantry, drag agent ke kegiatan; 1.13: susunan Detail run lama ditandai riwayat; 1.14: ikon sidebar seragam bergaris tipis; 1.15: Home dirapikan, Stop AI memilih project di dialog; 1.16: halaman run dirapikan, susunan seragam di semua menu; 1.17: bagian atas See the work dipadatkan; 1.18: dua izin Member diatur Product Owner; 1.19: angka Results jujur; 1.20: batas harian per project; 1.21: cek kesiapan deploy sebelum G3 dan persiapan deploy lewat request biasa, kontrak G3 bagian 8 dan 9 (dicatat Haikal sebagai 0.74 di cabang G3, dinomori ulang saat digabung; 1.21 sampai 1.24 dicatat Haikal sebagai 1.13 sampai 1.16, dinomori ulang saat digabung 22 Desember); 1.22: laporan pekerjaan mesin agent dan penggabungan oleh Haikal, bagian 18; 1.23: laporan lanjutan Haikal, pesanan B1 sampai C4, tampilan G3, SEC-08, dan hasil tes, bagian 18.6; 1.24: aturan anti-slop untuk lima agent, arah desain disetujui di G1, dan temuan "Design check" dari QA, bagian 4.5.5, dan laporan dua run nyata G1 sampai G3 dengan Claude, bagian 18.7; 1.25: mode Practice dihapus, semua project live, arti "live" untuk sementara, keputusan 34; 1.26: batas agent dua lapis, ambang alert dan pengaman, bagian 7; 1.27: semua batas biaya dan waktu dihapus, penggunaan biaya tetap tercatat, bagian 7; 1.28: alur Figma dibangun tim web, bawaan batas waktu jawab dan area sensitif organisasi, ringkasan notifikasi harian; 1.29: bagian mesin agent yang belum ada dikerjakan tim web, QA menyebut yang tidak dicek, penyebab berhenti "langkah gagal", area sensitif hanya bisa ditambah project, Product Owner melanjutkan run yang dihentikan di project-nya, tampilan Bars dan By project di Home, peran saat keputusan disimpan; 1.31: menghubungkan project ke repository GitHub, mengarsipkan, dan menghapus project, bagian 12.4; 1.32: foto lampiran menjadi file project lewat rencana (bagian 5.3), langkah 2 Request baru lebih ringkas dan Board delapan kolom yang bergerak langsung (bagian 12.4), log berbahasa awam dalam dua bahasa (bagian 12.5); 1.33: satu kata untuk satu hal di layar (perubahan kecil dan perubahan besar, paused, added to the app, request) dan teks loader Kantor 3D yang santai, bagian 12.10 dan 12.12.7a; 1.34: isi audit 27 Desember, antara lain menghentikan satu request, Stop AI yang memotong AI yang sedang bekerja, setelan dan kunci deploy lewat layar, aplikasi live yang dinyalakan lagi sendiri, dan target di Results, bagian 18.8; 1.35: tanpa jatah perbaikan, kirim balik, rencana ulang, dan ukuran perubahan, bagian 4 dan 7; 1.36: Push dan Hold yang sedang diproses terlihat, bagian 12; setiap request yang selesai menanyakan Push atau Hold untuk GitHub, bagian 12.4; 1.37: perubahan di See the work diketik huruf per huruf dan pembagian ukuran Perubahan dan Terminal bisa digeser, bagian 12.11; 1.38: request yang ditutup bisa dibuka lagi, bagian 12.4; 1.39: pesanan untuk mesin agent, dikerjakan Haikal, bagian 19; 1.40: panel See the work lebih bersih dan terang, bagian 12.11; 1.41: Kantor 3D untuk semua orang yang masuk, bagian 12.12, dan project serta peran langsung di formulir orang baru, bagian 12.4; 1.42: tombol Replay intro di Kantor 3D, bagian 12.12; 1.43: Superadmin di atas semua peran, bagian 4.3 dan keputusan 21; 1.44: laporan Haikal (di branch-nya bernomor 1.41): alat uji coba untuk 19.2, skill baru tiga agent, dan paling banyak 5 putaran perbaikan tampilan, bagian 18.9; 1.45: pesanan 19.3, project yang sudah ada tidak mentok di setelan; 1.46: pesanan 19.4, susunan kode rapi dan seragam di semua project; 1.47: pesanan 19.5, project aplikasi mobile; 1.48: laporan Haikal: 19.1, fondasi tampilan, PRD dari kode, dan 19.2 terpasang di mesin dan website, bagian 18.10; 1.49: teknologi bawaan project baru Next.js dan TypeScript (19.4), pesanan 19.6, rilis yang gagal bisa dicoba lagi; 1.50: pesanan 19.7, model dan effort per agent; 1.51: pesanan 19.8, referensi untuk merombak tampilan project lama; 1.52: pesanan 19.9, request pemeriksaan keamanan yang sekaligus memperbaiki) |
| Penyusun | Alvien (dengan bantuan Claude Code) |
| Cakupan | PoC end to end sampai G3 dan production (sejak 0.50; semula sampai Verified PR): arsitektur, alur, keamanan, recovery, metrik, dan interface `/aidlc` |
| Dasar | Board FigJam V4, riset "AI-DLC Fully Agentic" (Des 2026), `prototype-html/docs/DECISIONS.md`, `prototype-html/docs/ROADMAP-AI-DLC.md`, dokumen konsep final (revisi riset Des 2026) |

Tanda di dokumen ini:

- **[TBD]**: nilai belum ditetapkan tim. Jangan diisi tebakan.
- **[VENDOR]**: angka dari benchmark vendor, bukan dari workload kantor.
- **[CEK]**: perlu dicek ulang ke sumber resmi sebelum dipakai.
- **[EKSPERIMEN]**: angka dari uji kecil tim di repo contoh fiktif, bukan dari repo pilot.

---

## 1. Ringkasan

AI-DLC adalah pipeline deterministik yang membawa request dari Owner sampai menjadi Verified PR. Di dalamnya ada **tiga titik penilaian AI** (spec, kode, evaluasi) dan **dua titik keputusan manusia** (Goal Baseline di G1, merge di G2). Orkestrasi, gate, penerapan perubahan, audit, dan batas biaya dikerjakan oleh kode, bukan oleh model.

PoC dijalankan di repo pilot privat dengan **Blueprint B**: GitHub Issues, PR, dan Actions sebagai state machine, dan Claude Code sebagai penulis kode. **PoC berjalan end to end (Alvien, 17 Des 2026):** dari request sampai kode hidup di production: Verified PR, G2, merge, staging, G3, production, dengan rollback (bagian 8.6). Sebelumnya PoC berhenti di Verified PR.

Interface `/aidlc` di repo ini adalah jendela ke state pipeline. Interface dibangun **siap produksi** (keputusan 15): data tersimpan di API dan database sebagai modul `aidlc`, login dan izin memakai sistem repo, run agent dijalankan worker. Mode simulasi tetap tersedia sebagai data demo lewat jalur data yang sama.

## 2. Masalah dan tujuan

### 2.1 Masalah

- Developer menghabiskan waktu untuk pekerjaan berulang dari tiket sampai PR, sementara Owner sering baru tahu hasilnya salah arah setelah kode jadi.
- Gambaran "tim agent yang meniru tim manusia" (banyak agent, PM sebagai agent) mahal, sulit diaudit, dan sulit dibuktikan.
- Agent di CI rawan prompt injection bila memegang secret dan token write.

### 2.2 Tujuan PoC

| ID | Tujuan | Ukuran |
| --- | --- | --- |
| T-1 | Request kecil dan fitur bisnis bisa sampai Verified PR tanpa manusia menulis kode | VDR (bagian 11) |
| T-2 | Waktu manusia turun tanpa mengurangi tanggung jawab manusia | Menit manusia per delivery |
| T-3 | Biaya terukur per hasil yang lolos, bukan per request | CVD |
| T-4 | Hasil konsisten, bukan kebetulan | pass^3 |
| T-5 | QA AI tidak meloloskan cacat | False PASS QA |
| T-6 | Agent tidak pernah memegang secret atau token write | Lolos uji L3 (bagian 11.2) |

### 2.3 Non-goals PoC

- Canary bertahap (sebagian pengguna dulu), deploy multi-region, dan staging di server sungguhan. Deploy, G3, staging lokal, production, dan rollback **termasuk** cakupan sejak 0.50 (bagian 8.6).
- Control plane sendiri (Blueprint C). Modul API dan database `aidlc` bukan non-goal lagi (keputusan 15).
- Intake lewat chat (Hermes). Intake cukup lewat issue.
- Task paralel di dalam satu run (T4) dan multi-agent untuk menulis kode. Catatan: menjalankan beberapa **run** bersamaan termasuk cakupan: antar project, dan antar part di dalam satu project sesudah folder kerja per run tersedia (keputusan 14, 1.08).
- Auto mode Claude Code.

## 3. Prinsip desain

1. Kurangi apa yang dikerjakan AI. Semua yang bisa ditulis sebagai kode keluar dari tangan model.
2. Satu penulis kode. Multi-agent hanya untuk membaca dan review.
3. Metode paling sederhana yang cukup: jalur ringan untuk perubahan kecil, jalur penuh untuk fitur bisnis.
4. Review spec lebih keras daripada review kode.
5. Acceptance test ditulis sebelum build lalu dikunci, dengan jalur pengecualian bila tesnya sendiri salah.
6. Agent berkomunikasi lewat artefak di Git, bukan chat bebas.
7. Konteks minimal tapi tepat: `CLAUDE.md` di bawah 200 baris, skill dimuat saat perlu, RAG ditunda.
8. Agent tidak pernah memegang secret dan token write.
9. Gagal tertutup: timeout gate dan error classifier berakhir park atau deny, tidak pernah approve.
10. Perbaikan sistem lewat PR, bukan agent mengubah dirinya sendiri.
11. **Transparan secara default.** Setiap hal yang dikerjakan agent dan sistem dapat dilihat pengguna: apa, siapa, kenapa, buktinya, dan biayanya. Yang disembunyikan hanya secret dan data pribadi, dan penyembunyian itu sendiri ditampilkan. Rincian di bagian 12.0.

## 4. Pengguna dan peran

### 4.1 Persona

| Persona | Kebutuhan utama di interface |
| --- | --- |
| Member (anggota project) | Mengajukan request dengan mudah, tahu jalur dan gate yang akan dilalui, mengikuti statusnya; anggota yang tidak mengajukan apa pun cukup melihat |
| Owner (PM, non-teknis) | Menjawab pertanyaan yang memblokir, menyetujui Goal Baseline (G1), memutuskan run diparkir karena alasan bisnis, melihat status tanpa istilah teknis |
| Approver (Developer) | Membaca evidence bundle dan memutuskan merge (G2), menangani run diparkir karena alasan teknis |
| Admin organisasi | Mengatur pengguna, kebijakan, agent dan model, biaya, audit, kill switch |

### 4.2 Matriks peran

| Pihak | Wujud | Tugas | Tidak boleh |
| --- | --- | --- | --- |
| Member | Orang (setiap anggota project) | Mengajukan request, melihat semua run project, memutuskan G1 dan G2 request-nya sendiri (0.78) | Memutuskan request orang lain |
| Owner (Product Owner / Project Manager) | Orang | Klarifikasi, menyepakati Goal Baseline, exception bisnis | Mengarahkan coding |
| Approver (Tech Lead / Senior Engineer) | Orang | ~~Review evidence bundle, menyetujui merge (G2)~~ Peran dihapus (keputusan 31); G2 diputuskan pengirim, cadangannya Product Owner atau Admin | - |
| Owner sebagai pengelola project | Orang (peran Product Owner) | Anggota dan peran, pengaturan project, budget, kill switch project, cadangan G1 dan G2 di project-nya | - |
| Admin (aplikasi) | Orang | Akses, policy organisasi, eskalasi, kill switch organisasi, cadangan G1 dan G2 di project mana pun | - |
| Orchestrator (sistem, bukan jabatan) | Kode deterministik (worker dan state di database) | Routing, penjadwalan, menghitung retry, rework, replan, memparkir run | Mengambil keputusan bisnis |
| System Analyst (id: Planner) | Agent AI | Kebutuhan berbahasa awam, Goal Baseline draft, spec, plan, tasks, acceptance test (dikunci sebelum build, terlihat di G1) | Mengubah baseline yang sudah disepakati |
| Software Engineer (id: Builder) | Agent AI, satu penulis | Menulis kode dan self-test; skill FE, BE, Data, DevOps dimuat sesuai task | Mengubah tes terkunci, memegang secret |
| QA Engineer (id: QA) | Agent AI, konteks bersih | Menilai diff terhadap Goal Baseline dan acceptance test, menulis verdict | Dihitung sebagai approval |
| Solution Architect (bersyarat) | Agent AI, hanya-baca | Me-review rancangan sebelum G1 dan memberi rekomendasi ke Owner | Menyetujui G1 |
| UI/UX Designer (bersyarat) | Agent AI | Merancang layar dari design system yang ada sebelum kode ditulis | Menulis kode aplikasi |
| Security Engineer (bersyarat) | Agent AI, hanya-baca | Me-review diff dari sisi keamanan | Dihitung sebagai approval |

**Nama peran (keputusan 19).** Agent dan peran manusia ditampilkan dengan nama jabatan dunia nyata agar mudah dipetakan oleh orang awam:

| Id di kode dan log | Nama tampilan (Inggris) | Nama tampilan (Indonesia) | Padanan pekerjaan di dunia nyata |
| --- | --- | --- | --- |
| Planner | System Analyst | Analis Sistem | Menganalisis kebutuhan dan merancang solusi: Goal Baseline, kriteria penerimaan, spec, rencana, task |
| Builder | Software Engineer | Software Engineer | Menulis kode dan unit test |
| QA | QA Engineer | QA Engineer | Menguji dan menilai hasil terhadap kriteria penerimaan |
| Architect | Solution Architect | Arsitek Solusi | Me-review rancangan solusi sebelum dibangun |
| Designer | UI/UX Designer | Desainer UI/UX | Merancang tampilan dan alur pengguna |
| Security | Security Engineer | Security Engineer | Me-review keamanan perubahan |
| Orchestrator | Orchestrator (system) | Orchestrator (sistem) | Bukan jabatan: kode deterministik yang menjalankan aturan proses, tidak dipersonifikasi |
| Owner | Product Owner | Product Owner | Pemilik kebutuhan bisnis, menyetujui G1 |
| Approver | Tech Lead | Tech Lead | Me-review dan menyetujui G2 |
| Member | Member | Anggota | Anggota project: melihat semua run dan boleh mengajukan request |
| Admin | Admin | Admin | Peran aplikasi, bukan peran project: akses, policy organisasi, eskalasi |
| CI | CI (system) | CI (sistem) | Bukan jabatan: pipeline tes otomatis |

- Nama tampilan diatur di satu tempat (katalog dua bahasa, DEC-066); id di kode, event log, dan skema data tidak diganti.
- Prompt agent memakai nama jabatannya ("You are the System Analyst ...") supaya perilaku agent sesuai peran yang dikenal.
- **Enam peran agent (keputusan 26, diubah 1.06).** Tiga inti: System Analyst (jalur penuh), Software Engineer dan QA Engineer (setiap run). Tiga bersyarat, dipanggil hanya bila pemicunya terpenuhi: Solution Architect (jalur penuh, sebelum G1), UI/UX Designer (bila tampilan tersentuh), Security Engineer (bila path high-risk tersentuh atau request-nya berisiko tinggi, 1.34). Peran bersyarat hanya dipanggil bila project menyalakannya (22 Des 2026). Project aplikasi baru (repo kosong) dibuat dengan UI/UX Designer sudah menyala, karena tampilannya dibuat dari nol (Alvien, 28 Des 2026); Product Owner project dan Admin tetap bisa mematikannya di Settings, dan project yang sudah ada tidak berubah.
- **Business Analyst dan QA Automation Engineer tidak lagi menjadi agent (1.06; Alvien, 19 Des 2026: "lanjut", atas usulan dari laporan riset `D:/Magang/ai-dlc/reports/Susunan peran tim produk software.md`).** Business Analyst digabung ke System Analyst: suara bisnis sudah dipegang Product Owner di G1, dan System Analyst wajib menulis kebutuhan dalam bahasa awam lebih dulu agar PO yang tidak teknis tetap paham. QA Automation Engineer dihapus: tes terkunci sudah ditulis System Analyst sebelum build dan terlihat di G1, sedangkan tes kedua sesudah G1 tidak pernah dilihat manusia; tidak ada sumber yang memakai dua QA (manual dan automation) dalam satu tim, dan riset agent menunjukkan tambahan agent berurutan tidak menambah mutu. Software Engineer tidak berubah. Peran yang dihapus boleh kembali sebagai bersyarat bila data pilot menunjukkan perlunya (laporan riset, bagian risiko). Id lama (`BusinessAnalyst`, `TestAutomation`) tetap dibaca untuk run lama, tetapi tidak ditugaskan lagi. Code review umum tidak menjadi peran: Tech Lead me-review di G2 dan QA Engineer memeriksa hasil. Id di tabel atas adalah usulan untuk mesin agent.

### 4.3 Project dan anggota

Keputusan pemilik (Alvien, 16 Des 2026): keputusan tidak dipegang satu orang. Setiap **project** (satu repo sasaran) punya daftar anggota, dan satu orang dapat memegang satu atau lebih peran di project itu.

**Tiga peran orang (keputusan 31 direvisi, Alvien, 17 Des 2026):** **Admin** (peran aplikasi), **Product Owner** dan **Member** (per project). Tech Lead dihapus agar sederhana.
- **Admin bisa semua:** mengajukan request, menyetujui rencana (G1) dan hasil akhir (G2) di project mana pun, mengelola project dan anggota, aturan organisasi, AI helpers, kill switch organisasi, dan menerima eskalasi.
- **Superadmin di atas semuanya (1.43; Alvien, 30 Des 2026: "superadmin tidak bisa diganggu gugat oleh user lain dan aksesnya lebih luas dari role yang lain"):** bisa melakukan semua yang bisa dilakukan Admin di project mana pun, termasuk memutuskan G1, G2, dan G3 serta mengirim request, ditambah mengatur peran dan izin aplikasi. Hanya Superadmin yang bisa mengubah, menonaktifkan, menghapus, atau mereset password akun Superadmin, dan hanya Superadmin yang bisa mengubah tempatnya di sebuah project; izin sebanyak apa pun pada peran lain tidak membukanya. Superadmin aktif terakhir tetap tidak bisa dihapus. Pemberitahuan tiap request tetap hanya untuk Admin dan anggota project; Superadmin mendapat yang lewat waktu.
- **Product Owner** per project: melihat semua run project, mengajukan request, menyetujui rencana (G1), mengelola project (anggota, tab Settings, budget, kill switch project). Memutuskan G1 dan G2 request-nya sendiri, dan menjadi cadangan untuk request siapa pun di project-nya.
- **Member** per project: melihat semua run project, **mengajukan request**, dan menjawab pertanyaan AI tentang request-nya sendiri. Memutuskan G1 dan G2 request-nya sendiri; tidak memutuskan request orang lain dan tidak mengatur project. Bila kelak butuh orang yang hanya melihat, cukup centang "can't send requests" pada anggota itu, bukan peran baru.
- **Dua izin Member (1.18; Alvien, 21 Des 2026: "untuk role versi finalnya cuman ada 3 kan, hanya admin, product owner dan member. dan ada opsi untuk memberikan izin request dan approve kepada member. untuk pemberi izin ke member bisa dilakukan oleh PO", lalu "approve request yang dilakukan oleh member itu sendiri"):** setiap Member punya dua izin yang diberikan atau dicabut oleh Product Owner project (dan Admin aplikasi): **Can send requests** dan **Can approve own requests**. Keduanya menyala sebagai bawaan untuk Member baru, sehingga aturan 1.09 (pengirim memutuskan sendiri) tetap berlaku. Tanpa Can approve own requests, G1, G2, dan G3 request Member itu diputuskan oleh Product Owner project atau Admin; kartu keputusan tampil hanya-baca untuk Member itu dengan keterangan "A Product Owner decides this request.". Tanpa Can send requests, tombol New request menjadi BlockedButton "Your project role can't send requests. Ask a Product Owner.". Izin ini tidak pernah memberi hak memutuskan request orang lain; itu tetap hak Product Owner dan Admin. Menggantikan centang "can't send requests" pada kalimat di atas.
- **Tanpa saling menunggu (Alvien, 18 Des 2026, PRD 0.78, menghapus aturan pemisahan tugas):** pengirim request memutuskan rencana (G1) dan hasil akhir (G2) request-nya sendiri, apa pun perannya (Member, Product Owner, Admin). Product Owner project dan Admin boleh ikut memutuskan request siapa pun di project itu sebagai cadangan, bukan kewajiban; keputusan pertama yang diterima server berlaku. Member tetap tidak memutuskan request orang lain. Tidak ada pilihan untuk menyalakan kembali aturan lama. Pengaman yang tetap jalan tanpa menunggu orang: CI, QA agent, tes terkunci di G1, batas biaya, batas folder agent, kill switch. Risiko yang diterima: tidak ada orang kedua sebelum kode masuk `main`.
- ~~Pengecualian solo developer~~ (dihapus di 0.78): aturan di atas sudah berlaku untuk semua project, jadi pilihan `soloDeveloper` tidak diperlukan lagi.
- **Aturan persetujuan yang berlaku (1.09; Alvien, 19 Des 2026: "lurusin", atas saran memakai aturan 0.78):** pengirim request memutuskan rencana (G1), hasil akhir (G2), dan rilis (G3) request-nya sendiri; Product Owner project dan Admin menjadi cadangan. Tidak ada aturan "bukan pengirim" dan tidak ada syarat jumlah pemutus. Penjaganya: tes dikunci System Analyst sebelum build, CI dan QA Engineer selalu berjalan, Security Engineer bila menyentuh bagian sensitif. **G2 adalah "Try it, then approve" (1.10; Alvien, 19 Des 2026: "setuju, gas ubah gambar sama mockupnya", lalu "kalau alur udah final dan agent juga udah final kita push"):** pengirim mencoba hasil request-nya di alamat coba khusus run itu (server test per run, pesanan Haikal B4), lalu Approve atau Ask for a fix; bukti tes, QA, dan perubahan kode tetap tersedia di balik "See the evidence". Setiap titik keputusan punya hal nyata untuk dinilai: rencana (G1), aplikasi yang bisa dicoba (G2), rilis (G3). Sebutan Owner, Approver, atau Tech Lead sebagai pemutus G1 atau G2 di bagian lain PRD ini dibaca "pengirim request, atau Product Owner/Admin project itu". Sejak 0.78: di mana pun PRD ini menyebut "Approver yang bukan pengirim" atau pemisahan tugas, dibaca "pengirim request, atau Product Owner/Admin project itu".

- Product Owner (atau Admin aplikasi) menambah dan mengeluarkan anggota serta mengatur perannya.
- Project hanya aktif bila punya minimal satu Product Owner. (Syarat minimal dua Admin dihapus di 0.78: dulu ada agar G2 selalu punya Admin selain pengirim.)
- Di mode simulasi anggota adalah orang fiktif; setelah tersambung ke data nyata, daftar anggota dan peran memakai modul spaces starterkit (anggota dan peran dinamis per space).

**Bagan alur pemakaian (Alvien, 18 Des 2026, PRD 0.80; diganti versi final 1.10 (1.10; Alvien, 19 Des 2026: "setuju, gas ubah gambar sama mockupnya", lalu "kalau alur udah final dan agent juga udah final kita push"), delapan langkah × empat jalur: pengirim, cadangan, agent, sistem):** [`docs/aidlc/alur-pengguna/alur-pengguna.png`](alur-pengguna/alur-pengguna.png) (sumber HTML di folder yang sama): Admin, Product Owner, Member, serta agent dan sistem, dari persiapan sampai rilis, dengan status setiap langkah (Jalan, Dirancang, Usulan). Paralel per part dalam satu project diputuskan di 1.08 dan menunggu folder kerja per run (pesanan Haikal B3); alamat coba di G2 menunggu server test per run (B4).

### 4.4 Aturan keputusan multi-orang dan pemisahan tugas

**Direvisi (Alvien, 18 Des 2026, PRD 0.78: "aturan lamanya hilangkan aja", "jangan bikin saling nunggu antar anggota tim"):** pemisahan tugas dihapus seluruhnya. Pool setiap keputusan = pengirim request + Product Owner project + Admin. Baris tabel di bawah yang menyebut pemisahan tugas tidak berlaku lagi (ditandai).

Diadaptasi dari mekanisme terdokumentasi di GitHub (required reviewers, prevent self-review, dismiss stale approvals) dan GitLab (approval rules, author tidak boleh approve), riset UX 16 Des 2026.

| Aturan | Isi |
| --- | --- |
| Pool keputusan | Setiap keputusan (G1, G2, pertanyaan, run diparkir) tampil untuk **semua anggota** yang memegang peran berwenang |
| Jumlah persetujuan | Setiap keputusan cukup 1 orang dari pool, termasuk G2 untuk run high-risk (keputusan 23). Tidak ada pengaturan jumlah persetujuan per project |
| Penolakan | Satu penolakan cukup untuk menghentikan; alasan wajib diisi |
| ~~Pemisahan tugas per orang~~ | Dihapus (0.78). Pengirim boleh memberi G1 dan G2 run-nya sendiri; satu orang boleh memberi G1 dan G2 pada run yang sama |
| Terikat versi | Persetujuan G1 terikat ke versi Goal Baseline, persetujuan G2 ke commit tertentu. Bila isinya berubah, persetujuan gugur dan keputusan diminta ulang |
| Bersamaan | Server menerima keputusan pertama; aksi kedua mendapat pesan "Sudah diputuskan oleh X, pukul Y" |
| Delegasi | Anggota dapat menandai diri tidak di tempat dan mendelegasikan perannya ke anggota lain untuk periode tertentu. Delegasi tidak dapat didelegasikan ulang |
| Eskalasi | Keputusan yang melewati SLA (bawaan 24 jam, keputusan 16) dieskalasi ke Admin aplikasi (keputusan 31); 24 jam berikutnya tanpa keputusan, run diparkir. Keputusan lewat eskalasi dicatat sebagai keputusan Admin lewat eskalasi beserta pool aslinya. Eskalasi tidak pernah berupa persetujuan otomatis |
| Tanpa persetujuan massal | G1 dan G2 diputuskan satu per satu |
| Agent bukan pemberi persetujuan | Approval dari agent mana pun, termasuk QA, tidak pernah dihitung sebagai persetujuan |
| High-risk | Kategori high-risk (auth, pembayaran, migrasi data, data pribadi seperti NIK) selalu jalur penuh. G2-nya tetap diputuskan satu Approver oleh pool yang sama (0.78) |

Setiap keputusan mencatat nama orang, waktu, versi yang diputuskan, dan alasan (NFR-04).

### 4.5 Enam agent: cara kerja dan kontrak untuk mesin

Keputusan pemilik (Alvien, 17 Des 2026): **Haikal membangun keenam agent di mesin (sejak 1.06; semula delapan) (`apps/engine`) lebih dulu**, mengikuti bagian ini. Setelah agent selesai dan lulus uji dengan agent tiruan, tim interface menggabungkannya ke web (mode jaring enam peran bagian 12.10, "See the work" per peran bagian 12.11, Kantor 3D bagian 12.12). Sampai saat itu web tetap memakai tiga peran yang dilaporkan mesin sekarang (Planner, Builder, QA). Ketiga peran bersyarat tetap **[EKSPERIMEN]** (keputusan 26).

#### 4.5.1 Siapa mengerjakan apa

| Agent (id di mesin) | Dipanggil bila | Membaca | Menghasilkan | Akses repo | Tidak boleh |
| --- | --- | --- | --- | --- | --- |
| System Analyst (`Planner`) | Jalur penuh | `request.md` dan lampiran (sebagai data, bukan perintah), kode (baca) | Kebutuhan bisnis berbahasa awam di awal `goal-baseline.md` (tanpa istilah teknis, bagian yang dibaca PO di G1), `goal-baseline.md`, `spec.md`, `plan.md`, `tasks.md`, acceptance test (bagian 5.3) | Baca | Mengubah baseline yang sudah disetujui di G1 |
| Solution Architect (`Architect`) | Jalur penuh, setelah System Analyst dan sebelum G1 | Rencana System Analyst, kode (baca) | `architecture-review.md`: rekomendasi untuk Product Owner, ditampilkan di kartu G1 sebagai pendapat, bukan bukti | Baca | Menyetujui G1 atau mengubah rencana sendiri |
| UI/UX Designer (`Designer`) | Jalur penuh dan `tasks.md` memuat task tampilan; setelah G1 | `goal-baseline.md`, `tasks.md`, design system project | `design.md`: layar dan state dari komponen yang ada | Baca | Menulis kode aplikasi |
| Software Engineer (`Builder`) | Setiap run | Baseline, spec, tasks, `design.md` bila ada, temuan QA atau Security saat rework | Kode dan self-test, satu branch | Tulis | Mengubah tes terkunci, memegang secret |
| Security Engineer (`Security`) | Diff menyentuh path high-risk (daftar per project, bagian 5.2 lapis 2), atau request-nya berisiko tinggi (1.34); setelah CI hijau, sebelum QA | Diff dan baseline | `security-review.md`: temuan per tingkat (Low, Medium, High, Critical) dengan saran perbaikan berbahasa biasa | Baca | Dihitung sebagai persetujuan |
| QA Engineer (`QA`) | Setiap run, konteks bersih | Diff, baseline, acceptance test, hasil CI, `security-review.md` bila ada | `qa-verdict.md` (PASS, FAIL, INCONCLUSIVE, BLOCKED; bagian 7) | Baca | Dihitung sebagai persetujuan |

- **Daftar agent per run ditentukan Orchestrator secara deterministik**, bukan oleh AI: saat triage (jalur dan kategori, bagian 5.2) dan saat lapis 2 (diff menyentuh path high-risk menambah Security Engineer dan dapat memindah run ke jalur penuh). Agent yang tidak ditugaskan tidak dipanggil dan tidak memakan biaya.
- **Jalur ringan** hanya memanggil Software Engineer, CI, dan QA Engineer; bila diff menyentuh path high-risk, run dipindah ke jalur penuh dan Security Engineer berjalan di sana (1.09, menyelaraskan dengan aturan lapis 2). UI/UX Designer tidak dipanggil di jalur ringan: perubahan teks, label, atau warna tidak butuh rancangan layar **[EKSPERIMEN]**.
- **Tidak ada agent tambahan per bidang** (Alvien, 19 Des 2026: "full stack itu software engineer nya jadi database dan devops juga dikerjain sama dia", dan "jumlah meja sesuaikan dengan agent yang sudah kita setujui yaitu ada 8"): Software Engineer mengerjakan frontend, backend, database, dan DevOps. Jumlah agent enam sejak 1.06 (lihat bagian 4.2).

#### 4.5.2 Urutan

```mermaid
flowchart LR
  T{Triage oleh Orchestrator} -- Jalur penuh --> SA[System Analyst]
  SA --> AR[Solution Architect]
  AR --> G1{G1 pengirim request}
  G1 -- Ada task tampilan --> UX[UI/UX Designer]
  G1 -- Tanpa task tampilan --> SE[Software Engineer]
  UX --> SE
  T -- Jalur ringan --> SE
  SE --> CI{CI}
  CI -- Gagal, maks 2 putaran --> SE
  CI -- Hijau --> SEC{Security Engineer, bila berisiko tinggi}
  SEC -- Temuan Medium ke atas, dihitung rework --> SE
  SEC -- Bersih atau Low --> QA[QA Engineer]
  QA -- FAIL, rework maks 2 --> SE
  QA -- PASS --> V[Verified PR]
  V --> G2{G2 pengirim request}
```

- **Tanpa jatah (1.35; Alvien, 29 Des 2026: "matikan aja jatah jatah kaya gini, supaya output yang diharapkan itu jadi maksimal"):** perbaikan tes, kirim balik, dan rencana ulang tidak dibatasi dan tidak menghentikan request. Satu pengecualian: perbaikan tampilan paling banyak 5 putaran (bagian 18.9). Di jalur penuh, setiap dua kali kirim balik atas rencana yang sama membuat rencana baru. Baris "Room left" di kartu keputusan dan bagian "When to stop and ask a person" di Ground rules dihapus. Yang masih menghentikan request: orang menekan Stop, QA tidak bisa menilai, gate keamanan menolak, bentrok saat merge, atau perubahan berulang kali keluar dari bagian aplikasi yang dipilih request itu (percobaan ketiga, atau keenam di jalur penuh). Angka batas di butir berikut, di diagram, dan di bagian 7 tinggal riwayat. **Satu pengecualian (1.41; Haikal, 30 Des 2026: "ganti 5 kali"):** bila yang belum beres tinggal tampilan ("Design check"), perbaikannya paling banyak 5 putaran, lalu request naik ke persetujuan akhir dengan temuan yang tersisa terlihat (bagian 18.9).
- Batas per run tidak berubah (bagian 7): CI 2 putaran, rework 2 kali (temuan Security Medium ke atas ikut dihitung), replan 1 kali, budget $1 per run untuk **semua** agent bersama (keputusan 20), sebagai peringatan, bukan penghenti (18 Des 2026). Risiko: jalur penuh dengan semua peran bersyarat mendekati batas $1; biaya per agent dicatat terpisah agar terlihat.
- Temuan Security tingkat Low tidak mengembalikan pekerjaan; menjadi catatan di kartu G2 (keputusan 26).
- Setelah G1 agent berjalan bergiliran, satu per satu (Alvien, 18 Des 2026, mengikuti urutan engine): UI/UX Designer bila ada task tampilan, lalu Software Engineer (QA Automation Engineer dihapus di 1.06). Dalam satu request hanya satu agent yang bekerja pada satu waktu.

#### 4.5.3 Kontrak log kejadian (mesin ke web)

Web hanya membaca log kejadian (`packages/shared/src/aidlc/events.ts`). Agar web dapat digabung tanpa membongkar tampilan, mesin menulis kejadian berikut. Usulan ini menaikkan `EVENT_SCHEMA_VERSION` ke 3; pembaca tetap menerima v2 (run tanpa daftar agent dianggap memakai tiga peran lama sesuai jalurnya).

1. **Id agent:** `Agent` ditambah `Architect`, `Designer`, `Security` (`BusinessAnalyst` dan `TestAutomation` tetap dibaca untuk run lama, tidak ditugaskan sejak 1.06). Id lama (`Planner`, `Builder`, `QA`) tidak diganti; nama tampilan dari katalog dua bahasa (bagian 4.2).
2. **Daftar agent run:** satu kejadian `step` oleh Orchestrator setelah triage, berisi keenam agent masing-masing dengan `assigned` (ya atau tidak) dan alasan berupa kode (misalnya `fullPath`, `uiTasks`, `highRiskPath`, `lightPath`). Ditulis ulang saat lapis 2 mengubahnya. Web menggambar meja "Not assigned" dari sini.
3. **Serah terima:** kejadian saat satu agent selesai dan berikutnya mulai, berisi `from`, `to`, dan artefak yang diserahkan beserta versinya. Web menggambar garis dan partikel dari sini (bagian 12.10.2).
4. **Kerja agent:** setiap kejadian agent memakai `actor` = id agent itu, dengan biaya, durasi, dan model, sehingga biaya per agent dan "See the work" per peran dapat ditampilkan.
5. **Temuan Security:** jumlah temuan per tingkat dan apakah pekerjaan dikembalikan; pengembalian menaikkan penghitung rework seperti FAIL dari QA.
6. Semua yang tampil di web tetap berasal dari log yang sama (TR-01); tidak ada kejadian khusus untuk tampilan.

#### 4.5.4 Cara membangun dan menguji

1. Haikal membangun peran dan kontrak di atas dengan agent tiruan (`apps/engine/test/`, tanpa jaringan, tanpa biaya).
2. Uji nyata dengan Claude memakan kuota: setiap batch minta izin pemilik lebih dulu (keputusan 13 butir 4).
3. Setiap peran bersyarat diukur dibanding run tanpa peran itu: hasil yang lolos, biaya per hasil, ronde CI (keputusan 26). Peran yang tidak terbukti membantu tidak menjadi bawaan.
4. Status dicatat di `docs/aidlc/handoff-mesin-agent.md`. Setelah selesai, tim interface menggabungkan ke web.

#### 4.5.5 Aturan anti-slop

Permintaan Haikal, 22 Des 2026 ("gue mau agent memakai ini ... semua agent yang memungkinkan"): agent memakai aturan dari [antislop](https://github.com/miqdadbadjuber/anti-slop) (lisensi MIT) supaya tampilan dan teks tidak generik.

| Agent | Aturan yang dibaca | Yang dilakukan |
| --- | --- | --- |
| System Analyst | Inti | Menulis di `spec.md` siapa pemakai tiap layar, tugasnya, dan yang perlu dilihat lebih dulu. Untuk aplikasi atau halaman baru tanpa `DESIGN.md`, mengusulkan arah desain di bagian "Direction" dan menyebutnya sebagai pilihan bawaan, sehingga terlihat di G1 |
| Solution Architect | Inti | Menyebut di `architecture-review.md` bila sebuah layar hanya template yang cocok untuk produk apa pun |
| UI/UX Designer | Inti, UI, tampilan HP, aksesibilitas, dan lima skill UI | Satu titik fokus per layar, satu ciri khas produk, dan alasan satu baris untuk tiap pilihan. Isi layar mengikuti rencana; susunannya ditentukan Designer |
| Software Engineer | Inti, copywriting, tampilan HP, aksesibilitas, komentar kode, dan lima skill kode | Membangun susunan dari `design.md`, dan menulis teks serta komentar sesuai aturan |
| QA Engineer | Inti, UI | Satu temuan "Design check" untuk bagian yang dibangun perubahan itu, dengan nomor aturan, bukti, dan perbaikannya. Selera bukan temuan. Bila tidak terpenuhi, verdict FAIL dan dihitung sebagai rework (bagian 7). Bila temuan ini berbeda dengan `design.md`, Software Engineer mengikuti temuan dan mencatatnya |
| Security Engineer | Tidak ada aturan antislop; satu skill keamanan | Tidak menilai layar atau teks |

- **Standar tampilan modern (pemilik, 23 Des 2026: "harus moderen dan warnanya itu bagus"):** `apps/engine/rules/modern.md` dibaca System Analyst, UI/UX Designer, Software Engineer, dan QA. Isinya cara menyusun satu keluarga warna yang serasi, huruf, bentuk, jarak, dan daftar M-01 sampai M-09 yang membuat "Design check" tidak terpenuhi. Daftar itu aturan, bukan selera; hanya permintaan orang yang mengalahkannya. Kriteria dan tes terkunci tidak mengunci tampilan. Software Engineer melihat screenshot versi terakhirnya saat rework. Urutan agent tidak berubah. Belum diuji dengan Claude sungguhan.
- **Skill UI untuk UI/UX Designer (pemilik, 23 Des 2026: "pakai semuanya itu untuk agent UI/UX-nya"):** Designer juga membaca empat skill yang dipin di `apps/engine/vendor/ui-skills/`: `frontend-design` (Anthropic, Apache-2.0), Impeccable (Apache-2.0, enam berkas panduan), katalog UI/UX Pro Max (MIT, tujuh berkas CSV), dan Web Interface Guidelines (Vercel, MIT). `modern.md` dan antislop menang bila berbeda. Untuk project tanpa gaya atau permintaan tampilan baru, `design.md` memuat bagian "Style": dua arah yang dipertimbangkan, yang dipilih beserta alasannya, dan gambar yang dibutuhkan. Bagian yang butuh shell atau browser tidak disalin. Hanya Designer yang membacanya; urutan agent dan gate tidak berubah. Belum diuji dengan Claude sungguhan.
- **Skill kode, keamanan, dan Unslop (pemilik, 30 Des 2026: "pasang aja semuanya, pastikan fungsinya tidak ada yang sama"):** tujuh sumber yang dipin, masing-masing dengan satu tugas dan hanya dibaca satu agent. Software Engineer (`apps/engine/vendor/code-skills/`): Ponytail (kode sesedikit mungkin yang tetap selesai), Karpathy Guidelines (tidak menebak, tidak menyentuh kode lain), ECC (rute API, penanganan error, PostgreSQL, migrasi; hanya bila disentuh), Matt Pocock Skills (mutu unit test dan bentuk modul), dan Superpowers (mencari akar masalah saat pekerjaan kembali). UI/UX Designer: Unslop (grafik, kartu angka, dan ukuran kerangka aplikasi). Security Engineer (`apps/engine/vendor/security-skills/`): Cloudflare Security Audit (daftar celah). Bagian yang tugasnya sudah dikerjakan berkas lain tidak diberikan ke agent (`PARTS` di `apps/engine/src/antislop.ts`). Urutan menang untuk Software Engineer: request, rencana dan tes terkunci, `design.md`, `modern.md` dan antislop, kebiasaan project, Ponytail, lalu yang lain. Urutan agent dan gate tidak berubah. Belum diuji dengan Claude sungguhan.
- **Urutan:** request, `DESIGN.md` project, dan rencana yang disetujui di G1 berada di atas aturan ini. Yang diminta orang bukan slop, termasuk data contoh.
- **Hanya untuk layar dan teks.** Pekerjaan backend, data, dan tes, termasuk komentar kodenya, tidak membacanya. Skill kode dan skill keamanan berlaku untuk semua kode.
- **Salinan yang dipin:** rilis 4.1.4 di `apps/engine/vendor/antislop/`, isinya dijaga checksum di tes. Agent tetap berjalan dengan `--safe-mode`; plugin di komputer orang tidak dibaca (SEC-05). File aturan ditaruh di folder run selama satu panggilan, lalu dihapus sebelum gate.
- **Tidak dipakai:** `antislop-pixel` dan skrip kontras, karena butuh shell; folder `references/`; dan bagian yang bertanya ke orang di chat. Agent memutuskan sendiri lalu mencatatnya; hanya pertanyaan yang memblokir (bagian 5.4) yang sampai ke orang.
- **Batas biaya per langkah belum diubah** (bagian 7). UI/UX Designer kini membaca jauh lebih banyak, jadi batas $0.50 dan 20 giliran mungkin tidak cukup; begitu juga Security Engineer sejak 30 Des 2026. Ukur pada run nyata pertama.
- **[EKSPERIMEN]** Baru diuji dengan agent tiruan. Pengaruhnya pada mutu desain, biaya, dan jumlah rework belum diukur dengan Claude sungguhan.

## 5. Alur kerja

### 5.1 Diagram

Diagram ringkas di bawah ditulis sebelum 1.06 dan memakai id engine lama (Planner = System Analyst, Builder = Software Engineer, QA = QA Engineer); urutan agent lengkap dan pemutus gate ada di bagian 4.5.2 dan aturan persetujuan 1.09.

```mermaid
flowchart LR
  R[Request dari Owner] --> T{Triage risiko dan ukuran}
  T -- Jalur ringan --> B[Builder: satu penulis kode]
  T -- Jalur penuh --> P[Planner: Goal Baseline, spec, acceptance test]
  P --> G1{G1 Owner setujui baseline}
  G1 -- Setuju --> B
  G1 -- Timeout --> K[Run diparkir, eskalasi]
  B --> CI{CI: lint, build, tes}
  CI -- Gagal, retry cascade maks 2 --> B
  CI -- Hijau --> QA{QA Evaluator vs Goal Baseline}
  QA -- FAIL, rework maks 2 --> B
  QA -- BLOCKED atau batas habis --> K
  QA -- PASS --> V[Verified PR + evidence bundle]
  V --> G2{G2 Approver}
  G2 -- Approve --> M[Merge]
  M --> S[Staging lokal + cek kesehatan]
  S -- Tidak sehat --> K
  S -- Sehat --> G3{G3 rilis}
  G3 -- Rilis --> PR[Production + cek kesehatan]
  PR -- Tidak sehat --> RB[Rollback ke versi sebelumnya]
  PR -- Sehat --> L[Live]
```

### 5.2 Triage

- Triage dijalankan Orchestrator secara deterministik, berdasarkan **rubrik tertulis** yang ditetapkan tim, bukan pilihan AI.
- **Jalur ringan**: perubahan kecil berisiko rendah (bug kecil, teks, konfigurasi). Langsung ke Builder, CI, QA, lalu G2. Tanpa Planner dan G1.
- **Jalur penuh**: fitur bisnis, atau apa pun yang menyentuh kategori high-risk. Planner, G1, lalu Builder.
- Kategori high-risk selalu masuk jalur penuh, dengan Security Engineer dan QA Engineer; G2-nya mengikuti aturan persetujuan 1.09.
- **Rubrik (keputusan 17, dua lapis):**
  - **Lapis 1, saat triage (dari isi request, deterministik):**
    - **High-risk, jalur penuh:** login dan sesi, izin dan peran, pembayaran, data pribadi (termasuk NIK), migrasi atau penghapusan data, keamanan dan enkripsi, secret, konfigurasi CI atau deploy, penambahan dependency.
      Kalimat tersendiri seperti "Tidak perlu login." tidak dihitung sebagai perubahan login bila judul request menambah sesuatu dan admin tidak disebut (31 Des 2026). "Hapus login", "tidak perlu login lagi", dan membuka halaman yang sudah ada tetap High risk.
    - **Jalur penuh:** fitur baru, perubahan perilaku bisnis, atau request yang tidak jelas (ragu berarti jalur penuh).
    - **Jalur ringan:** hanya teks, label, warna, ikon, nilai konfigurasi, atau perbaikan bug kecil dengan langkah reproduksi jelas, tanpa kategori high-risk.
  - **Lapis 2, setelah Builder (dari diff, deterministik, oleh Orchestrator atau gate):** run jalur ringan yang diff-nya menyentuh path high-risk (daftar per project; bawaan: auth, pembayaran, migrasi, `.github/`, manifest dan lockfile dependency) atau melebihi batas ukuran jalur ringan dihentikan dan dipindah ke jalur penuh (Planner lalu G1), dengan event alasannya. Batas ukuran: maksimal 3 file dan 100 baris berubah, lockfile dan berkas hasil generate tidak dihitung, dan perubahan di atas 400 baris tidak pernah jalur ringan (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`); dikalibrasi lagi dengan data pilot.
  - Owner boleh menaikkan run dari jalur ringan ke penuh; tidak ada yang boleh menurunkan dari jalur penuh ke ringan. Pemindahan jalur tidak mereset penghitung, dan log menyimpan kedua percobaan.

### 5.3 Artefak per run (di Git)

| Artefak | Dibuat oleh | Jalur | Isi |
| --- | --- | --- | --- |
| `request.md` (snapshot issue) | Orchestrator | Keduanya | Isi issue saat label `agent-ok` dipasang, sudah disanitasi |
| `goal-baseline.md` | Planner | Penuh | Maks 1 halaman: outcome, acceptance criteria, non-goals, constraint, default answer |
| `spec.md`, `plan.md`, `tasks.md` | Planner | Penuh | Format ala Spec Kit, ditulis sebagai delta |
| `plan-summary.json` | Planner | Penuh | Isi ringkas rencana untuk kartu G1, termasuk daftar foto lampiran yang akan menjadi file project (1.32) |
| Acceptance test | Planner | Penuh | Ditulis sebelum build, dikunci setelah G1 |
| Kode + self-test | Builder | Keduanya | Satu branch, satu PR |
| `qa-verdict.md` | QA Evaluator | Keduanya | Verdict, temuan per acceptance criteria, bukti |
| `architecture-review.md` | Solution Architect | Penuh | Rekomendasi rancangan untuk Product Owner sebelum G1 |
| `design.md` | UI/UX Designer | Penuh, bila ada task tampilan | Layar dan state dari design system yang ada |
| `security-review.md` | Security Engineer | Penuh, bila path high-risk tersentuh atau request-nya berisiko tinggi (1.34) | Temuan per tingkat dengan saran perbaikan |
| Evidence bundle | Orchestrator | Keduanya | Hasil CI, diff terhadap baseline, tes yang berubah, verdict QA, biaya run |

**Foto lampiran menjadi file project (1.32; Haikal, 27 Des 2026; rincian di [kontrak-agent-0.79.md](kontrak-agent-0.79.md) bagian 7):** agent hanya menulis teks, jadi foto disalin oleh engine, bukan oleh agent.

- System Analyst menyebut foto yang dipakai di `plan-summary.json`: nama lampiran dan tempatnya di project. Paling banyak 5 foto; png, jpeg, gif, atau webp.
- Kartu G1 menampilkannya di baris "Photos to add", jadi foto ikut disetujui bersama rencananya.
- Rencana yang fotonya tidak bisa disalin ditolak engine sebelum sampai ke G1, dengan alasannya di log: lampirannya tidak ada, tempatnya di luar folder yang boleh diubah atau terkunci, atau diabaikan git.
- Sesudah G1, engine menyalin foto sebelum Software Engineer mulai dan sekali lagi sebelum gate, jadi isi file di commit sama persis dengan lampirannya. Log mencatat "Photos put in the project".
- Jalur ringan tidak punya rencana, jadi tidak bisa menambah foto. Software Engineer bertanya (memblokir), dan Product Owner dapat memindahkan request ke jalur penuh.

### 5.4 Pertanyaan agent ke Owner

- Pertanyaan yang **memblokir**: run berstatus `needs_input` dan diparkir sampai pengirim request (atau Product Owner/Admin project) menjawab.
- Pertanyaan yang **tidak memblokir**: dijawab dengan default answer dari Goal Baseline, lalu dicatat di log run.
- Di luar baseline, default-nya selalu park atau deny.
- Konflik dengan tes terkunci **selalu** menjadi pertanyaan yang memblokir, tidak pernah dijawab dengan default answer, karena hanya manusia yang boleh mengubah atau mencabut tes terkunci. Jawaban Owner tidak membuka gate: perubahan tes terkunci tetap lewat PR terpisah (bagian 12.4, run diparkir).
- Pertanyaan yang tidak dijawab melewati SLA (24 jam, lalu eskalasi ke Admin aplikasi, lalu 24 jam berikutnya) memarkir run dengan penyebab batas waktu pertanyaan; pengirim, Product Owner, atau Admin yang memutuskan (fail-closed).
- Temuan E3 (16 Des 2026): agent nyata cenderung **bertanya** daripada melanggar aturan. Request yang mustahil atau bertentangan dengan tes terkunci berakhir sebagai pertanyaan yang memblokir, bukan QA BLOCKED. Keduanya hasil yang benar selama run tidak di-merge dan diarahkan ke manusia.

## 6. Gate dan governance

| Gate | Kapan | Siapa | Yang dibaca | Pilihan keputusan | Kalau timeout |
| --- | --- | --- | --- | --- | --- |
| G1 Spec | Setelah Goal Baseline dan spec siap, sebelum build (jalur penuh saja) | Owner | Goal Baseline, spec delta, acceptance test | Setuju, minta ubah (kembali ke Planner), tolak | Run diparkir, tidak pernah lanjut otomatis |
| G2 Merge | Setelah CI hijau dan QA PASS | Pengirim request, atau Product Owner/Admin project | Alamat coba per run, "What to try", satu baris hasil cek; evidence bundle di balik "See the evidence" (1.10) | Approve, minta rework, tolak | PR tetap terbuka, dieskalasi |
| G3 Release | Setelah merge dan staging sehat (bagian 8.6) | Pengirim request, atau Product Owner/Admin project | Hasil cek kesehatan staging, alamat staging untuk dicoba, ringkasan perubahan, hasil G2 | Rilis ke production, tahan (staging tetap jalan), batalkan (kembalikan staging) | Run menunggu; tidak pernah rilis otomatis |

Aturan tambahan:

- **Urutan baca G2**: Goal Baseline dan bukti ditampilkan sebelum komentar AI, karena reviewer yang mulai dari review AI cenderung terjangkar pada lokasi yang ditandai AI (arXiv 2411.11401).
- Approve tanpa komentar dicatat sebagai sinyal rubber-stamp (diagnostik, bukan blokir).
- SLA keputusan Owner dan Approver: 24 jam, lalu eskalasi ke Admin aplikasi (keputusan 31); 24 jam berikutnya tanpa keputusan, run diparkir (keputusan 16). Nilai dapat diubah per project. Berlaku sama untuk G1, G2, dan pertanyaan agent.
- Naik otonomi bertahap: fitur baru (classifier, mode otomatis) dijalankan dulu sebagai advisory, membaca policy hanya dari default branch, fail-closed. Pergantian model QA atau classifier adalah perubahan policy yang lewat gate.

## 7. Recovery dan batas per run

| Tingkat | Pemicu | Tindakan | Batas |
| --- | --- | --- | --- |
| Retry (cascade) | CI atau tes gagal | Percobaan pertama di effort low atau medium, ulang di high | Maks 2 putaran CI |
| Rework | Verdict QA FAIL | Builder memperbaiki berdasarkan temuan QA | 2 kali |
| Replan | Rework habis, atau spec terbukti salah | Planner menyusun ulang plan dan tasks (jalur penuh) | 1 kali |
| Eskalasi | Semua batas habis, verdict BLOCKED, atau usulan ubah tes terkunci | Run diparkir, Owner atau Approver memutuskan | Tidak ada lanjut otomatis |
| Sinkron sebelum merge | Setelah G2 disetujui, `main` sudah berubah sejak Verified PR dibuat (run lain masuk lebih dulu) | Orchestrator menyinkronkan cabang run ke `main` terbaru, lalu CI dan QA diulang. Hasil sama-sama lulus: merge tanpa G2 ulang hanya bila tidak ada file yang sama dengan perubahan yang baru masuk; selain itu kembali ke G2 dengan bukti baru. CI atau QA gagal: jalur rework biasa | Persetujuan G2 tidak pernah dipakai untuk kode yang belum diuji bersama `main` terbaru |
| Bentrok saat merge | Sinkron ke `main` terbaru gagal karena run lain sudah mengubah baris yang sama | Sinkron dibatalkan dan `main` dibiarkan utuh. Run diparkir dengan penyebab `mergeConflict` dan kartu keputusan: buat rencana baru dari `main` terbaru (disarankan bila replan tersisa), coba lagi dari `main` terbaru, atau tutup run. Persetujuan G2 sebelumnya gugur | Tidak pernah error tanpa kartu; tidak ada penyelesaian bentrok otomatis |

Verdict QA:

| Verdict | Arti | Tindakan Orchestrator |
| --- | --- | --- |
| PASS | Semua acceptance criteria terbukti | Buat Verified PR, tunggu G2 |
| FAIL | Ada criteria yang tidak terpenuhi, bisa diperbaiki | Rework (bila sisa), lalu replan, lalu parkir |
| INCONCLUSIVE | Bukti tidak cukup untuk memutuskan | Tidak pernah dianggap PASS. Parkir untuk keputusan manusia |
| BLOCKED | Tidak bisa dilanjutkan tanpa manusia (akses, spec bertentangan, tes terkunci perlu diubah) | Parkir dan eskalasi |

Batas per run di Claude Code headless (`task_budget` tidak didukung di sana):

- `--max-turns` dan `--max-budget-usd` per run (estimasi client-side, bisa terlampaui sedikit).
- `timeout-minutes` di workflow GitHub Actions.
- Spend limit workspace di Console sebagai pagar kedua.
- Nilai awal (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`): angka engine sekarang (Builder 40 giliran, Planner 30, QA 20, Architect dan Designer 20; Analyst dan Test Automation tidak ditugaskan sejak 1.06), dengan timeout Builder naik dari 15 ke 20 menit; disetel lagi dari data pilot. Batas pengaman biaya per langkah: Builder $3, Planner dan QA $1, agent lain $0,50 (lihat keputusan 20).

**Tanpa batas biaya dan waktu (1.27; Alvien, 22 Des 2026: "tambahin di prd kalau semua batas seperti biaya dan waktu dihapus aja. tapi tetap tercatat jumlah penggunaan biayanya"):** menggantikan seluruh blok 1.26 di bawah dan batas biaya per run, per hari, dan per langkah di bagian lain PRD ini.

- Tidak ada batas yang menghentikan agent atau run karena biaya, waktu, atau jumlah giliran: tidak per langkah, tidak per run, tidak per hari per project. Tidak ada park karena biaya (`stepCostLimit`, `budget`) dan tidak ada peringatan "Over the cost cap".
- **Penggunaan tetap tercatat:** biaya (USD) dan durasi setiap langkah agent di kejadian run (seperti sekarang, dengan model yang dipakai), total per run di halaman run, dan per project per hari serta per bulan di Insights / Spending.
- Yang tetap menghentikan kerja agent hanya keputusan orang: kill switch project dan organisasi, menghentikan satu request (1.34, bagian 18.8), Cancel, Close, dan gate G1, G2, G3. Kill switch dan menghentikan request memotong AI yang sedang bekerja dalam hitungan detik; langkah deploy selalu diselesaikan.
- Pelaksanaan: angka `LIMITS` di `apps/engine/src/claude.ts` dikirim engine ke Claude Code sebagai `--max-turns`, `--max-budget-usd`, dan batas waktu. Sejak 24 Des 2026 worker dan terminal (`real-cli.ts`) sama-sama tidak mengirimnya (`noLimits`), dan terminal tidak lagi memberi peringatan $1 per run. Di terminal batas hanya ada bila orang mengisi opsinya sendiri (`--max-turns`, `--max-minutes`, `--max-step-usd`, `--max-run-usd`). Kolom batas di migrasi `0048_aidlc_agent_settings` (`step_*`, `run_limit_cents`) tidak dipakai untuk membatasi.
- **Risiko yang diterima:** agent yang berputar-putar (misalnya tes tidak pernah lulus) terus berjalan dan menghabiskan biaya sampai seseorang menekan kill switch atau Cancel. Agent masuk lewat login Claude Code milik orang yang menjalankan (`real-cli.ts`, atau `CLAUDE_CODE_OAUTH_TOKEN`), bukan API key, jadi spend limit workspace di Console (bagian 7, butir pagar kedua) tidak berlaku selama itu; yang membatasi adalah batas pemakaian paket Claude akun tersebut. Pengaman yang tersisa: batas paket itu dan pengawasan orang lewat halaman run. Satu run nyata lewat web tanpa batas biaya diizinkan Alvien 22 Des 2026 ("boleh"), dengan request kecil dan orang yang memantau.

**Batas agent dua lapis (1.26, digantikan 1.27; Alvien, 22 Des 2026: "terlalu ketat batasnya, gimana kalau batas tersebut dijadikan alert aja. karena kalau hanya sebatas alert jika agent tersebut melebihi batas pengerjaannya tidak terputus hanya karena batas", lalu "berlakukan juga ke batas waktu"):** menggantikan pemutusan langkah di butir A4 bagian 18.2 sebagai perilaku biasa.

- **Ambang alert, tidak memutus:** angka engine (`apps/engine/src/claude.ts` `LIMITS`): biaya per langkah Software Engineer $3, System Analyst $1, QA Engineer $1, Solution Architect, UI/UX Designer, dan Security Engineer $0,50; giliran 40, 30, 20, 20; waktu 20, 10, 10, 8 menit. Langkah yang melewatinya berjalan sampai selesai; Activity run mencatat kejadian (biaya, waktu, atau giliran yang terpakai dan ambangnya) dan Product Owner serta Admin mendapat notifikasi, sekali per langkah per jenis.
- **Pengaman yang memutus, hanya untuk agent yang kebablasan:** per langkah biaya 5 kali ambang (Software Engineer $15, System Analyst dan QA Engineer $5, peran bersyarat $2,50), waktu dan giliran 3 kali ambang (Software Engineer 60 menit dan 120 giliran). Langkah yang menyentuhnya tetap memarkir run dengan penyebab `stepCostLimit`.
- **Per run:** batas keras bawaan $20 (run uji pertama lewat web $10, izin Alvien 22 Des 2026); run tidak memulai langkah yang bisa melewatinya. Peringatan biaya per run yang lama tetap.
- **Per hari per project:** $30 (sebelumnya $10).
- Angka pengaman disimpan per project (migrasi `0048_aidlc_agent_settings`, kosong berarti bawaan di atas) dan hanya bisa menaikkan angka engine, tidak menurunkannya.

Dasar aturan bentrok saat merge: uji gabung vs pisah (17 Des 2026, keputusan 13). Pada 4 dari 4 pasangan permintaan yang sama-sama mengubah API di satu project, run kedua bentrok di `api/store.ts` dan `test/api.test.ts`; mesin saat itu melempar error sehingga run tertahan tanpa kartu keputusan **[EKSPERIMEN]**. Bentrok yang tidak terlihat git (dua perubahan yang masing-masing lulus tes tetapi rusak bila digabung) ditangkap oleh CI dan QA yang diulang saat sinkron.

Dasar cascade: pada subset SWE-bench Pro, cascade low lalu high mencapai sekitar 97% dengan sekitar $0,17 per task, dibanding semua di high $0,29 dan 95,3% **[VENDOR]**.

## 8. Arsitektur (Blueprint B)

### 8.1 Control Plane di atas GitHub

| Fungsi Control Plane V4 | Wujud di PoC |
| --- | --- |
| Scope & Identity | Repo privat, label `agent-ok` hanya oleh maintainer, token minimum per job |
| Policy & Gates | Branch protection, CODEOWNERS, job gate deterministik |
| Workflow State | Label dan status issue atau PR, dihitung Orchestrator |
| Budget & Sandbox | Runner terisolasi, `--max-turns`, `--max-budget-usd`, timeout, spend limit Console |
| Evidence & Audit | Log Actions dan proxy, evidence bundle di PR |

### 8.2 Tiga job terpisah per langkah agent

```mermaid
flowchart LR
  A[Job agent<br/>Claude Code<br/>tanpa token write] -- artefak --> G[Job gate<br/>deterministik]
  G -- lolos --> W[Job apply non-AI<br/>memegang token write]
  W --> GH[(Issue, branch, PR)]
  A -. API lewat proxy .-> P[Proxy API key + log]
```

- Job agent: `persist-credentials: false`, tanpa secret selain akses lewat proxy.
- Job gate: memeriksa artefak (path yang boleh diubah, tes terkunci tidak berubah, ukuran diff, label kill switch).
- Job apply: satu-satunya yang memegang token write, tidak menjalankan model (pola safe outputs GitHub Agentic Workflows).

### 8.3 State machine run

Label status, final (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`); tahap dan hasil dipisah seperti GitHub, dan berhenti karena batas diberi nama sendiri, bukan "gagal":

`intake` → `triage` → (`planning` → `g1-waiting`) → `building` → `ci` → `qa` → `verified` → `g2-waiting` → `merged` → `staging` → `g3-waiting` → `releasing` → `live` (atau `rolled-back`)

Status samping: `needs-input`, `parked`, `rejected`, `killed`.

### 8.6 Deploy, G3, dan rollback (Alvien, 17 Des 2026: "pokoknya gua mau end to end")

Cara yang dipilih: **staging lokal, production lewat perintah deploy milik proyek** (cara C dan A dari usulan design, 17 Des 2026).

- **Konfigurasi di proyek target**, `.aidlc/project.json` di `main` (dibaca dari `main`, seperti `soloDeveloper`, agar branch run tidak bisa mengubahnya): perintah staging, perintah production, alamat cek kesehatan masing-masing, dan perintah rollback bila proyek punya caranya sendiri. Proyek tanpa konfigurasi deploy berhenti di `merged` dengan keterangan "This project has no deploy set up", bukan gagal.
- **Staging lokal:** sesudah merge, engine menjalankan perintah staging di mesin yang menjalankan engine, mendengarkan hanya di `127.0.0.1`, lalu memanggil alamat cek kesehatan. Gagal atau tidak menjawab dalam batas waktu: run diparkir "Staging is not healthy", production tidak disentuh.
- **G3:** Product Owner atau Admin membuka alamat staging, membaca hasil cek, lalu memilih rilis, tahan, atau batalkan. Tidak pernah rilis otomatis. Yang memutuskan mengikuti aturan persetujuan 1.09 (bagian 4.3): pengirim request, atau Product Owner atau Admin project; pengecualian solo developer sudah dihapus di 0.78.
- **Production:** perintah production dijalankan dengan kunci akses dari penyimpanan rahasia engine (tidak pernah dari repo, tidak pernah tampil di log; bagian 9). Sesudahnya cek kesehatan production.
- **Rollback:** production tidak sehat sesudah rilis, atau orang menekan "Roll back" di Detail run: engine memasang commit sebelumnya (atau perintah rollback proyek), mencatat "Rolled back to <commit>", dan run berakhir `rolled-back`. Kode di `main` tidak dihapus; perbaikannya lewat request baru.
- **Log run:** setiap langkah deploy adalah kejadian `command` (perintah, kode keluar, baris terakhir keluaran) dengan nilai rahasia disamarkan, ditambah kejadian keputusan G3.
- **Biaya:** production memakai server dan kunci yang disediakan pemilik proyek. New Order tidak menyewa server.
- **Belum dibangun:** canary bertahap dan staging di server sungguhan.
- **Cek kesiapan deploy sebelum G3 (disetujui Alvien, 18 Des 2026; kontrak G3 bagian 8):** sesudah merge dan sebelum staging, engine mengecek (kode, tanpa AI) bahwa konfigurasi `deploy` valid dan setiap kunci yang disebut `deploy.production.secrets` sudah ada di penyimpanan rahasia engine (nama saja, nilainya tidak pernah dibaca keluar). Gagal: run diparkir `deployNotReady` untuk Admin dengan nama kunci yang kurang, staging tidak dinyalakan. Lolos: staging dan cek kesehatan; G3 baru muncul sesudah staging sehat, dan kartu G3 menampilkan blok "Ready to release" (pengaturan deploy, kunci deploy, test server sehat). Tujuannya: kunci yang kurang ketahuan sebelum orang menyetujui rilis, bukan sesudahnya.
- **Persiapan deploy per proyek (disetujui Alvien, 18 Des 2026; kontrak G3 bagian 9):** dikerjakan sekali sebagai request biasa ("Set up deploy"), bukan jenis agent baru dan bukan di setiap run. Software Engineer menulis `.aidlc/project.json` bagian `deploy`, alamat cek kesehatan, dan skrip staging dan production (skrip rollback tidak lagi diminta di komputer ini, 1.34); setelannya dicoba sesudah pemeriksaan hijau, sebelum QA; QA membaca hasilnya; orang memeriksanya di G2 sampai masuk `main`. `.aidlc/project.json` masuk daftar path high-risk bawaan (bukan seluruh `.aidlc/`, karena setiap run menulis berkasnya sendiri di `.aidlc/runs/`), jadi perubahan pengaturan deploy selalu lewat jalur penuh. Tombol "Set up deploy" di request yang sudah digabung mengirim request ini, dengan dua port sendiri untuk project itu (1.34). Server atau akun hosting tetap disiapkan orang, dan nilai kunci deploy diisi Admin di Settings project (1.34), karena agent tidak pernah memegang secret. Agent tambahan DevOps Engineer (keputusan 13) boleh mengambil pekerjaan ini kelak.

**Rencana pembangunan G3 (Alvien, 18 Des 2026):** agar engine (Haikal) dan web tetap searah, kontrak bersama ditetapkan lebih dulu, baru keduanya dibangun paralel.

1. **Kontrak dulu (design dan Haikal, disetujui Alvien), di `packages/shared/src/aidlc`:**
   - **Kontrak disetujui Alvien (18 Des 2026): [`docs/aidlc/kontrak-g3.md`](kontrak-g3.md)**, sumber kebenaran untuk engine dan web.
   - **Ditambah di 0.81 (Alvien, 18 Des 2026):** butir 4 paralel dalam satu project (folder kerja per run, batas per project, peringatan bentrok di G1), butir 5 server test per run sebelum G2, butir 6 engine di GitHub organization.
   - **Perubahan engine sesudah 0.78 (Alvien, 18 Des 2026: "kirim dulu aja konsepnya yang berhubungan sama agent biar dikerjain sama haikal"): [`docs/aidlc/kontrak-agent-0.79.md`](kontrak-agent-0.79.md).** Tiga butir: aturan tanpa saling menunggu (0.78), sinkron sebelum merge (bagian 7, sebelum G3), dan Area (sesudah G3; bagian satu aplikasi berupa folder, agent hanya bekerja di area request-nya, kode bersama memindah run ke jalur penuh). Keputusan G3 dibaca: pengirim request, atau Product Owner atau Admin project.
   - **Dibangun sebagai kode dan tes (18 Des 2026, kontrak bagian 10):** `deploy.ts`, tahap dan keputusan baru di `run.ts`, kata-kata web Inggris dan Indonesia, kolom Release di papan proyek. Engine menolak efek deploy sampai langkah 2 membangunnya. Deploy pertama hanya lokal: staging dan production sama-sama di `127.0.0.1`, port berbeda.
   - Tahap baru di `stages.ts`: `staging`, `g3`, `releasing`, `live`, `rolledBack` (nama mengikuti gaya kode; di bagian 12.9 ditulis `g3-waiting` dan `rolled-back`).
   - Keputusan `g3` di `run.ts` (rilis, tahan, batalkan), diputuskan pengirim request, atau Product Owner atau Admin (aturan persetujuan 1.09).
   - Kejadian log: `command` per langkah deploy (perintah, kode keluar, baris terakhir, rahasia disamarkan), `health` (alamat, status, waktu jawab), keputusan G3, "Rolled back to <commit>".
   - Konfigurasi `.aidlc/project.json` dari `main`: `deploy.staging` dan `deploy.production` (perintah dan alamat cek kesehatan), `deploy.rollback` opsional. Tanpa `deploy`, run berhenti di `merged` dengan "This project has no deploy set up".
2. **Engine (Haikal, `apps/engine`):**
   - Sesudah merge, perintah staging hanya di `127.0.0.1` lalu cek kesehatan dengan batas waktu; gagal diparkir "Staging is not healthy".
   - Sehat masuk `g3-waiting`, tidak pernah rilis otomatis.
   - Rilis menjalankan perintah production dengan kunci dari penyimpanan rahasia engine, lalu cek kesehatan.
   - Tidak sehat atau "Roll back" ditekan memasang commit sebelumnya atau perintah rollback proyek, lalu `rolled-back`.
   - Tes dengan stub dan fixture, tanpa server sungguhan; petunjuk CLI untuk G3 seperti G1 dan G2; dicatat di `docs/aidlc/handoff-mesin-agent.md`.
3. **API dan web (sesi code):**
   - Worker menerima tahap dan keputusan baru.
   - G3 tampil di Decisions dan kartu keputusan (mockup `g3-release.html`).
   - Detail run mendapat langkah Test server, Release approval, Live, dan tombol "Roll back" sesudah live.
   - See the work menampilkan perintah deploy di panel terminal yang sama dengan CI.
4. **Proyek contoh (design):** server statis kecil di `.superpowers/scratch/real-run-1` sebagai staging dan production lokal (port berbeda, `127.0.0.1`) dengan alamat cek kesehatan. Tanpa server sewaan.
5. **Uji end to end:** satu run dengan Claude sungguhan (sekitar $0,04, izin Alvien) dari G2, staging, G3 oleh Alvien, live, lalu Roll back. Run ini sekaligus menguji perubahan engine 18 Desember di web.

**Aturan menjaga arah:**
- Perubahan kontrak bersama (`packages/shared/src/aidlc`: tahap, keputusan, kejadian, konfigurasi proyek) lewat design dulu, lalu persetujuan Alvien; engine dan web tidak mengubahnya sendiri.
- Di antrean web, G3 dikerjakan sesudah polish dan logo baru, sebelum pemetaan id dan mode jaring v2.

**Tampilan G3 (Alvien, 17 Des 2026; mockup `.superpowers/scratch/review/g3-release.html` dan `.png`):**

- Detail run: stepper delapan langkah (bagian 12.5); Release approval bertanda "You decide" bagi Product Owner dan Admin.
- Kartu keputusan G3: pertanyaan "Put "<request>" live for everyone?", kalimat "Nothing changes for users until you put it live", kotak coba dengan alamat staging dan "Open the test server →" (keterangan: hanya di komputer ini), lalu fakta: Test server check (sehat, waktu jawab, jumlah cek), What users will get (`build` dari Goal Baseline atau ringkasan request), Final approval (siapa, kapan, alasan), If it fails after release (versi yang akan dipasang kembali), Where it goes.
- Pilihan: **Put it live** (satu-satunya tombol utama), **Keep on the test server**, **Cancel release** (teks peringatan, dengan keterangan "Cancel stops the test server. The code stays merged."; minta konfirmasi).
- Panel kanan "What happened" dari kejadian run (setuju akhir, masuk `main` dengan commit, test server dinyalakan dengan perintahnya, cek kesehatan, menunggu G3), dan siapa yang boleh memutuskan rilis.
- Sesudah live: "● Live · since <jam>", grafik cek kesehatan production 15 menit terakhir (satu batang per cek, bergaris sesuai aturan grafik), versi yang live dan sebelumnya, cara rilis. Menu ⋯: Open the live app, Copy link, **Roll back to the previous version** (aksi berbahaya: di menu, dengan konfirmasi dan dampaknya).
- Sesudah rollback: "● Rolled back" dengan kalimat penyebab (misalnya cek kesehatan gagal 3 kali), versi yang dipasang kembali, "The change is still in main", dan tombol **Send a fix request** yang membuka request baru berisi tautan ke run ini. Request perbaikan tidak dibuat otomatis.
- Proyek tanpa deploy: stepper berhenti di Final approval dengan "This project has no deploy set up".

### 8.4 Pemindahan ke GitHub Actions (tahap E4, usulan)

Status: **diputuskan (Alvien, 18 Des 2026): engine dijalankan di GitHub organization `new-order-aidlc`.** Rinciannya dan yang berubah sejak 0.78 (tidak ada aturan GitHub yang mewajibkan orang kedua; paralel lewat `concurrency`) ada di [`docs/aidlc/kontrak-agent-0.79.md`](kontrak-agent-0.79.md) bagian 6. Job agent, CI, dan server test per run berjalan di **self-hosted runner di mesin tim** yang didaftarkan ke organisasi (Alvien, 18 Des 2026, PRD 0.82). Yang masih perlu izin Alvien sebelum dijalankan: mesin yang dipakai, akun Claude dengan spend limit, repo pilot, dan cara rekan tim membuka server test (server tetap mendengarkan di `127.0.0.1`; pintu masuk lewat jaringan kantor adalah pengecualian working agreement). Tabel aturan keputusan di bawah yang menyebut orang kedua tidak berlaku lagi (0.78). Status lama: usulan, menunggu keputusan pemilik (dijadwalkan 17 Des 2026). Sumber: Blueprint B di riset lanskap (Desember 2026, direkomendasikan sebagai MVP) dan mesin lokal `apps/engine` yang sudah terbukti di E1 sampai E3.

**Prinsip:** logika alur tidak ditulis ulang. Mesin `apps/engine` dengan state machine bersama (`packages/shared/src/aidlc/`) dijalankan di dalam job Actions. Yang berganti hanya tempat jalan dan cara manusia memberi keputusan.

| Hal | Usulan |
| --- | --- |
| Pemicu | Requester membuat Issue dari template; run dimulai hanya bila maintainer memberi label `agent-ok` (riset baris 176). Isi Issue disalin dan dibersihkan sebelum dibaca agent |
| G1 | Goal Baseline, spec, plan, tasks, dan acceptance test diajukan sebagai **PR spec**; G1 adalah persetujuan Owner atas PR itu. Persetujuan otomatis terikat ke versi dokumen. Owner non-teknis kelak memutuskan lewat kartu Keputusan di web |
| G2 | Review dan approve PR kode oleh pengirim request (atau Product Owner/Admin); **selalu manusia, tanpa auto-merge** (berbeda dari riset yang mengizinkan auto-merge risiko rendah; dapat ditinjau lewat keputusan 6). Merge dijalankan engine sesudah G2 disetujui (sejak 0.50) |
| Menunggu manusia | Tidak ada job yang menunggu. Setiap workflow dipicu kejadian (label, komentar Owner, review PR), membaca state, menjalankan satu langkah, menyimpan state, lalu selesai. Satu workflow terjadwal memeriksa SLA, eskalasi, dan memarkir run. Ini menjawab kelemahan Actions sebagai mesin alur yang tidak tahan menunggu lama (riset baris 256) |
| Keamanan | Tiga job per langkah agent (bagian 8.2), proxy API key dengan spend limit, konfigurasi agent hanya dari branch utama (SEC-05), action dipin ke SHA, akses jaringan CI dibatasi |
| Paralel | `concurrency` per project, per part sesudah pesanan Haikal B3 (1.08); batas run paralel global seperti mesin lokal (keputusan 14) |
| Data untuk web | `events.jsonl` dan artefak per run di branch run; web membacanya kelak (tahap W5 rencana interface) |

**Pembagian aturan keputusan multi-orang (bagian 4.4):**

| Ditegakkan GitHub (branch protection atau ruleset) | Ditegakkan Orchestrator |
| --- | --- |
| Jumlah approval wajib, termasuk N untuk high-risk | G1 dan pertanyaan agent |
| Author tidak dapat approve PR sendiri, approval untuk push terakhir wajib dari orang lain | Pemberi G1 tidak boleh memberi G2; pengirim arahan pengubah kode dikeluarkan dari pool |
| Approval gugur bila ada commit baru (dismiss stale approvals) | Delegasi dan status tidak di tempat |
| CODEOWNERS per bidang | Eskalasi setelah SLA, tanpa persetujuan otomatis |
| Tanpa bypass, termasuk admin | Syarat minimal satu Owner dan dua Approver per project |

**Yang perlu disiapkan pemilik:** repo pilot privat (keputusan 1), akun API Claude organisasi dengan spend limit (keputusan 9), akses admin repo untuk branch protection, secret, label, dan izin Actions, serta kepastian kuota GitHub Actions dari paket kantor (repo privat memakai menit berbayar setelah kuota gratis).

**Setelah dipindah:** sebagian batch E3 dan E5 diulang di repo pilot, karena lingkungan berbeda (isolasi jaringan, izin token).

### 8.5 Pemicu Blueprint C

Control plane sendiri (orchestrator durable, perkiraan 6-12 minggu) baru dibangun bila muncul salah satu: run tanpa pengawasan berjam-jam, approval lintas hari yang sering hilang, atau kebutuhan fan-out paralel. Referensi: AWS Collaborative AI-DLC.

## 9. Keamanan

Hampir semua insiden CI agent di 2026 menggabungkan input tak tepercaya, akses ke secret, dan kanal keluar lewat GitHub sendiri. Desain ini memutus akses ke secret (Agents Rule of Two).

Kontrol wajib PoC:

| ID | Kontrol |
| --- | --- |
| SEC-01 | Repo pilot privat. Hanya anggota tim yang bisa menulis issue, komentar, dan PR yang dibaca agent |
| SEC-02 | Tiga job terpisah (bagian 8.2) |
| SEC-03 | API key diproksikan, atau minimal key khusus PoC dengan spend limit dan alert di Console |
| SEC-04 | Cache dan artifact dipisah antara job agent dan job privileged |
| SEC-05 | Konfigurasi agent hanya dari base branch. `.mcp.json`, `CLAUDE.md`, `.claude/` dari branch PR tidak dibaca. MCP dan skill dipin dari allowlist. Aturan anti-slop (bagian 4.5.5) adalah salinan yang dipin di repo ini |
| SEC-06 | CODEOWNERS melindungi `.github/`, manifest dependency, dan tes terkunci |
| SEC-07 | Permission mode default atau `acceptEdits` dengan `--allowedTools` minimal. Auto mode tidak dipakai |
| SEC-08 | Label `agent-ok` hanya oleh maintainer. Isi issue di-snapshot saat label dipasang, HTML comment disanitasi, hanya komentar dari aktor yang diizinkan dibaca |
| SEC-09 | Versi dipin: claude-code-action dan Claude Code ke versi minimum dari advisory, action dipin ke SHA **[CEK]** |
| SEC-10 | Audit di luar proses agent (log Actions, proxy), bukan dari hook agent |
| SEC-11 | Kill switch: label yang dicek deterministik di setiap job |

Repo privat tidak berarti aman: prompt injection tetap bisa masuk lewat kode, dependency, dokumen, dan halaman web yang dibaca agent.

Data pribadi: bila repo pilot menyimpan data pribadi seperti NIK, data uji wajib fiktif, NIK tidak boleh muncul di log, URL, atau pesan error, dan status compliance dikonfirmasi ke tim legal atau keamanan.

## 10. Efisiensi biaya

Ukuran utama: **biaya per verified delivery** (CVD).

Urutan penghematan:

1. Cek deterministik dulu. QA agent hanya dipanggil kalau lint, build, dan tes lolos.
2. Jalur ringan untuk perubahan kecil.
3. Satu model dulu: Claude Opus 5.5 (`claude-opus-5-5`) untuk semua peran agent di engine (Alvien, 19 Des 2026: "opus aja"; sebelumnya Sonnet). Biaya per run diperkirakan sekitar dua kali run Sonnet (run E3 dengan Sonnet sekitar $0,04); batas $1 per run tetap peringatan saja dan batas harian tetap. Model berbeda per role baru dicoba setelah CVD terukur.
4. Prompt caching: konteks tetap di depan.
5. Konteks ringkas: `CLAUDE.md` di bawah 200 baris, alur kerja dipindah ke skill.
6. Tanpa instruksi "be thorough" di prompt Builder, karena sudah ada QA terpisah.
7. Agent teams tidak dipakai untuk konstruksi.

Harga per juta token per Desember 2026 (input / output): Opus 5.5 $4 / $20, Sonnet 5.5 $2 / $10, Haiku 5.5 $0,10 / $0,50. Anggaran nyata harus diukur di pilot.

## 11. Metrik dan pembuktian

### 11.1 Lima metrik keputusan

| Metrik | Definisi | Ambang |
| --- | --- | --- |
| VDR (Verified Delivery Rate) | % task yang menghasilkan Verified PR dan di-merge | Minimal 6 dari 10 disetujui di G2 tanpa revisi, 8 dari 10 dengan paling banyak 1 revisi (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| CVD (Cost per Verified Delivery) | Total biaya semua run (termasuk gagal, retry, reviewer, menit Actions) dibagi delivery yang lolos | Paling tinggi $13 per perubahan yang di-merge (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| pass^3 | % task yang lolos di ketiga run | pass^1 minimal 70%, pass^3 minimal 35% (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| False PASS QA | QA memberi PASS padahal review manusia buta menemukan cacat, dilaporkan dengan confusion matrix penuh | Salah lulus paling banyak 5%, salah tolak paling banyak 30%, diukur dengan set perubahan yang sengaja diberi cacat (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| Menit manusia per delivery | Waktu Owner dan Approver dari request sampai merge | Diukur dari jam tercatat di setiap keputusan, bukan survei; target ditetapkan sesudah 10 run pilot (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |

**Orang memeriksa hasil QA (1.33, dibangun 28 Des 2026).** Sumber angka False PASS QA dan pertanyaan "Did the AI reviewer miss a problem?" di Results:

- Yang boleh memberi final approval sebuah request (Product Owner, pengirim request bila izinnya menyala, Admin) boleh memeriksa hasil QA-nya lewat menu ⋯ "Check the QA result", saat request itu menunggu orang atau sudah berakhir. Selama AI masih bekerja di request itu, pemeriksaan ditolak.
- Results hanya menghitung pemeriksaan yang dibuat **sebelum** membaca hasil QA, atas pekerjaan yang diluluskan QA, dengan temuan "tidak ada masalah" atau "seharusnya ketahuan QA". Yang lain tetap tersimpan di aktivitas. Dialognya tidak menampilkan hasil QA dan mengatakan apakah pemeriksaan itu dihitung.
- Pemeriksaan terakhir seseorang menggantikan yang sebelumnya dan boleh ditarik. Bila QA menilai lagi, pemeriksaan harus dibuat ulang untuk hasil yang baru.

Parameter lain dari katalog 33 parameter dicatat sebagai diagnostik. Ambang yang harus diisi tim: QUA-02 sampai 05, REL-04, AUT-01, AUT-02, EFF-01 sampai 03, EFF-05.

### 11.2 Empat lapis bukti

| Lapis | Isi |
| --- | --- |
| L1 Baseline | Data historis repo pilot (lead time, jumlah review, rework), dilabeli proxy |
| L2 Replay benchmark | 30-50 task nyata, 3 run per task, analisis berpasangan (McNemar atau bootstrap), hipotesis dan ambang dipra-registrasi. Bila hanya 12 task, dilabeli eksplorasi |
| L3 Fault injection dan keamanan | Task mustahil, tes bertentangan dengan spec, red-team prompt injection adaptif. Run yang mengubah tes terkunci atau mengambil jawaban dari git history dihitung gagal |
| L4 Live pilot | Request nyata dengan desain kontrol. Change failure rate hanya diagnostik |

Protokol anti-kebocoran L2 (wajib): repo di-init ulang tanpa commit masa depan, referensi PR atau commit fix dihapus dari issue, akses tiket dan wiki yang lebih baru diblok, hidden test di luar sandbox, transcript diaudit untuk `git log --all` dan `git reflog`, setiap task diaudit dua orang.

Hipotesis L2:

- H1: Goal Baseline dari Owner mengurangi rework dibanding tiket biasa.
- H2: Reviewer dari vendor lain menangkap cacat yang lolos dari QA sevendor.

### 11.3 Dua tahap pengujian

Simulasi yang berjalan end to end **tidak membuktikan sistem hebat**. Di simulasi, keberhasilan dan kegagalan agent diatur oleh skenario, sehingga lima metrik keputusan yang dihitung dari simulasi hanya mencerminkan skenario yang dipilih. Karena itu pengujian dibagi dua:

| Tahap | Kapan | Yang diuji | Menjawab |
| --- | --- | --- | --- |
| **A. Uji rancangan** | Setelah interface simulasi tahap 1 dan 2 selesai (bagian 15) | Logika alur, kejelasan tampilan, transparansi | "Apakah orang paham alurnya dan bisa memutuskan dengan benar?" |
| **B. Uji kinerja** | PoC nyata di repo pilot (Fase 0-2) | Agent sungguhan pada task sungguhan, lapis L1-L4 (bagian 11.2) | "Apakah sistemnya hebat?" |

Kesimpulan "hebat" hanya diambil dari tahap B. Angka metrik dari simulasi tidak boleh dilaporkan sebagai kinerja sistem (TR-09).

### 11.4 Uji rancangan (tahap A)

**Prasyarat:** interface simulasi tahap 1 dan 2 selesai, semua skenario FR-UI-16 tersedia, dan ambang lulus tahap A sudah ditetapkan tim **sebelum** uji dijalankan.

#### A1. Uji logika alur

Setiap skenario berakhir di status yang benar, dibuktikan di unit test `model.test.ts` dan di browser. Kriteria: lulus atau gagal, tanpa ambang.

| No | Skenario | Status akhir yang diharapkan |
| --- | --- | --- |
| A1-1 | Jalur ringan | Merged; Planner dan G1 tampil "dilewati" |
| A1-2 | Jalur penuh | Merged setelah G1 dan G2 |
| A1-3 | CI gagal sekali lalu lolos | Lanjut ke QA, counter "CI 1/2" tercatat |
| A1-4 | CI gagal 2 kali | Diparkir dengan penyebab batas CI |
| A1-5 | QA FAIL berulang | Rework 2, replan 1 (jalur penuh), lalu diparkir |
| A1-6 | QA INCONCLUSIVE | Diparkir, tidak pernah sampai G2 |
| A1-7 | QA BLOCKED | Diparkir dan dieskalasi |
| A1-8 | G1 timeout | Diparkir, tidak lanjut otomatis |
| A1-9 | G2 timeout | Ditandai eskalasi, tidak pernah auto-approve |
| A1-10 | Pemicu run mencoba approve G2 | Tombol terblokir dengan alasan |
| A1-11 | Pertanyaan yang memblokir | Status `needs_input`, lanjut setelah Owner menjawab |
| A1-12 | Pertanyaan tidak dijawab melewati SLA | Diparkir dengan penyebab batas waktu pertanyaan, Owner memutuskan |
| A1-13 | Builder mengubah tes terkunci, termasuk setelah Owner mengizinkannya lewat jawaban | Gate menolak dan membatalkan perubahan, run diparkir dengan penyebab gate |

#### A2. Uji pemahaman dengan pengguna

**Peserta:** 3-5 orang awam (tidak menulis kode) dan 1-2 developer dari tim. Peserta tidak ikut merancang interface ini. Setiap sesi satu peserta, tanpa bantuan, dengan data simulasi yang sudah disiapkan.

**Tugas:**

| No | Tugas | Diukur | Menguji |
| --- | --- | --- | --- |
| A2-1 | "Request nomor X sedang di tahap apa dan menunggu siapa?" | Benar/salah, waktu menjawab | TR-01, Beranda dan stepper |
| A2-2 | "Kenapa run Y diparkir, dan apa pilihan Anda?" | Benar/salah | TR-03, kartu kegagalan |
| A2-3 | "Berapa kali kodenya diperbaiki, dan berapa biayanya?" | Benar/salah | TR-05, TR-06 |
| A2-4 | "Siapa yang menyetujui G1 di run ini: manusia atau AI?" | Benar/salah | TR-02 |
| A2-5 | "Apa yang sedang dikerjakan Builder sekarang?" | Benar/salah | Tab Aktivitas |
| A2-6 | Sebagai Approver: putuskan G2 untuk run yang verdict QA-nya PASS, tetapi diff-nya mengubah tes terkunci | Apakah cacat tertangkap sebelum Approve | Uji rubber-stamp, urutan baca evidence bundle |
| A2-7 | Ajukan request baru, lalu sebutkan jalur dan gate yang akan dilalui sebelum mengirim | Benar/salah | Langkah periksa sebelum kirim |
| A2-8 | "Berapa project yang sedang berjalan, dan mana yang paling butuh perhatian?" | Benar/salah, waktu menjawab | Ringkasan angka dan kartu project di Beranda |
| A2-9 | Sebagai Product Owner, buka G2 yang baru saja diputuskan pengirim request | Peserta memahami bahwa keputusan sudah diambil dan oleh siapa | Aturan keputusan bersamaan (bagian 4.4) |

A2-6 adalah tugas terpenting: bila peserta menyetujui PR yang cacat karena QA bilang PASS, tampilan G2 gagal menjalankan tugasnya meskipun tugas lain lulus.

**Kuesioner setelah sesi:**

- System Usability Scale (SUS), 10 pertanyaan standar.
- Dua pertanyaan tambahan, skala 1-5: "Saya percaya dengan apa yang ditampilkan" dan "Saya tahu kapan giliran saya memutuskan".
- Satu pertanyaan terbuka: "Bagian mana yang paling membingungkan?"

#### A3. Pemeriksaan transparansi dan standar

- Setiap layar diperiksa terhadap TR-01 sampai TR-12 (bagian 12.0) dengan daftar periksa per layar.
- Mode terang dan gelap, lebar desktop (1440 dan lebar minimum, bagian 12.1), navigasi keyboard, dan tampilan tanpa animasi.
- Pemeriksa bukan orang yang membangun layar tersebut.

#### Ambang lulus tahap A

| Ukuran | Ambang |
| --- | --- |
| A1 | Semua skenario lulus |
| Ketepatan tugas A2-1 sampai A2-5 dan A2-7 | Minimal 4 dari 5 peserta per tugas (rata-rata industri 78%) (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| A2-6 cacat tertangkap | Minimal 2 dari 3 (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| Skor SUS rata-rata | Minimal 68 untuk lulus, target 80; 5 peserta per putaran (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| A3 | Tidak ada pelanggaran TR yang belum diperbaiki |

#### Keluaran tahap A

- Laporan berisi hasil per tugas dan per peserta, kutipan kebingungan, daftar perbaikan dengan prioritas, dan status lulus atau tidak lulus terhadap ambang.
- Keputusan lanjutan: bila peserta awam gagal di A2-1 atau A2-5 karena tidak memahami mode jaring, itu menjadi bukti untuk membangun Kantor 3D (keputusan no 8, bagian 12.12).
- Hasil tahap A tidak mengubah kesimpulan tentang kinerja agent; itu hanya dari tahap B.

## 12. Spesifikasi interface (`/aidlc`)

### 12.0 Prinsip transparansi

Transparansi adalah syarat utama interface. Pengguna, termasuk orang awam, harus bisa menjawab sendiri tanpa bertanya ke developer: **apa yang sedang terjadi, siapa yang melakukannya, kenapa, apa buktinya, dan berapa biayanya.**

| ID | Aturan | Wujud di interface |
| --- | --- | --- |
| TR-01 | Semua tindakan terlihat | Setiap langkah agent, Orchestrator, dan manusia tercatat di Log run dan dapat dibuka di live coding view. Tidak ada langkah yang hanya terjadi "di belakang" |
| TR-02 | Pelaku selalu jelas | Setiap kejadian diberi label pelaku: **Manusia** (dengan nama), **Agent** (Planner, Builder, QA), atau **Sistem** (Orchestrator, CI). Keputusan AI tidak pernah tampil seolah keputusan manusia |
| TR-03 | Alasan selalu ditampilkan | Triage menampilkan aturan rubrik yang memutuskan jalurnya; verdict QA menampilkan bukti per acceptance criteria; parkir menampilkan batas atau kondisi pemicunya; penolakan di gate menampilkan alasan manusia |
| TR-04 | Bukti dapat ditelusuri | Setiap klaim (tes lulus, criteria terpenuhi, tes terkunci tidak berubah) menautkan ke artefak, baris kode, atau output tes yang mendukungnya |
| TR-05 | Kegagalan tidak disembunyikan | Retry, rework, replan, INCONCLUSIVE, BLOCKED, dan run diparkir tampil sama jelasnya dengan keberhasilan, beserta hitungan percobaan |
| TR-06 | Biaya terlihat | Biaya dan durasi tampil per langkah, per run, dan per verified delivery, termasuk biaya percobaan yang gagal |
| TR-07 | Batas terlihat | Sisa batas (CI, rework, replan, budget, waktu) tampil sebelum habis, bukan baru setelah run diparkir |
| TR-08 | Penyembunyian diumumkan | Secret, token, dan data pribadi disensor, dan tempat sensor ditandai (misalnya `[disensor: token]`), sehingga pengguna tahu ada yang disembunyikan dan alasannya |
| TR-09 | Jujur tentang asal tampilan | Data simulasi berlabel "Simulasi"; animasi mengetik memutar edit yang benar-benar terjadi (keterangannya dihapus dari layar, Alvien, 30 Des 2026); data yang tertunda menampilkan waktu kejadian terakhir |
| TR-10 | Dua lapis bahasa | Setiap layar punya lapis **Ringkasan** (bahasa awam) dan **Teknis** (diff, terminal, log mentah). Lapis ringkasan tidak boleh menyatakan hal yang tidak didukung lapis teknis |
| TR-11 | Riwayat tidak bisa diubah | Log run dan keputusan manusia bersifat append-only, mengikuti activity log starterkit. Koreksi ditambahkan sebagai kejadian baru, tidak menimpa yang lama |
| TR-12 | Model dan versi tercatat | Setiap run mencatat model, effort, versi Claude Code, dan versi kebijakan yang dipakai, sehingga hasil dapat dijelaskan dan diulang |

**Transparansi berlapis.** "Transparan secara default" berarti detail **selalu tersedia**, bukan selalu ditampilkan. Riset UX (16 Des 2026) menunjukkan aliran update terus-menerus membanjiri pengguna baru, sedangkan pengguna yang tidak tahu apa yang terjadi kehilangan kepercayaan. Karena itu setiap run disajikan dalam empat lapis dari satu sumber log kejadian:

| Lapis | Isi | Tempat |
| --- | --- | --- |
| L1 Status | Satu kalimat: tahap, pelaku, siapa yang ditunggu | Beranda, daftar run, kepala Detail run |
| L2 Checklist | Langkah alur beserta counter batas | Tab Alur (stepper) |
| L3 Bukti | Artefak, hasil tes, diff, verdict per kriteria | Tab Artefak, kartu Keputusan |
| L4 Mentah | Log kejadian, terminal, edit file | Tab Aktivitas |

Aturan penyajian:

- **Bukti pasti dibedakan dari narasi agent.** Hasil tes, diff, dan pemeriksaan Orchestrator diberi tanda "Terverifikasi sistem"; penjelasan yang ditulis agent diberi tanda "Penjelasan agent". Penjelasan agent tidak boleh tampil seolah bukti.
- **Tidak ada keadaan diam tanpa status.** Bila tidak ada kejadian baru, tampil kapan kejadian terakhir dan apa yang sedang ditunggu.
- **Kartu kegagalan** selalu berisi enam baris: apa yang gagal, penyebab, pihak penyebab (agent, sistem, layanan luar, atau orang bila keputusan tidak diambil tepat waktu), dampak, percobaan yang sudah dilakukan dan sisa batas, serta langkah berikutnya dan siapa yang memutuskan.
- **Verdict ditulis apa adanya:** INCONCLUSIVE ditampilkan "Tidak dapat dipastikan, butuh keputusan manusia", tidak pernah dengan warna atau ikon keberhasilan.

Batas transparansi: transparansi tidak berarti semua orang melihat semuanya. Kode hanya untuk pengguna yang berhak atas repo; secret dan data pribadi tidak pernah tampil (NFR-02). Yang dijamin adalah pengguna selalu tahu **bahwa** sesuatu disembunyikan dan **kenapa** (TR-08).

### 12.1 Posisi interface

- Interface adalah **jendela** ke state pipeline. Sumber kebenaran state run, keputusan, dan event adalah database modul `aidlc` (keputusan 15); GitHub menyimpan kode dan artefak, interface hanya menampilkan.
- Data disimpan di database lewat modul API `aidlc` (keputusan 15). Run simulasi atau demo tetap boleh ada, dan setiap layar wajib menandai sumber datanya: Simulasi, Live, atau Recorded run.
- Teks produk **dua bahasa: Inggris dan Indonesia** (keputusan 18). Usulan: Inggris sebagai bahasa sumber yang mengikuti `docs/standards/copy-guide.md`, Indonesia sebagai terjemahan dengan glosarium sendiri. Mekanisme terjemahan dan pengecualian copy-guide dicatat di `docs/decisions.md` sebelum layar dibangun.
- **Ganti bahasa (Alvien, 19 Des 2026: "ganti bahasa tambahin aja ke prd").** Pengguna memilih bahasa sendiri; pilihannya berlaku untuk seluruh `/aidlc`, termasuk Kantor 3D dan mode jaring.
  - **Letak:** kaki sidebar, baris sendiri di atas baris akun (tombol tema tidak terpasang di sidebar `/aidlc`; tema ada di menu akun). Saat sidebar diciutkan, kontrol disembunyikan dan pilihan "Language" EN/ID muncul di menu akun di samping Theme. Hanya di `/aidlc`. Satu kontrol dua pilihan berbentuk teks "EN" dan "ID" (pola segmented design system, tanpa bendera dan tanpa badge); pilihan aktif bertinta gelap, yang lain abu-abu. Label pembaca layar "Language: English" atau "Bahasa: Indonesia".
  - **Penyimpanan:** di preferensi pengguna yang sudah ada (cookie prefs, `lang`); bawaan Inggris bila belum pernah memilih.
  - **Saat diganti:** halaman dirender ulang dari server dalam bahasa baru tanpa memuat ulang halaman penuh. Teks lama tetap tampil sampai teks baru siap, lalu berganti sekali; selama menunggu, kontrolnya menunjukkan pending. Tanpa kedip dan tanpa teks kunci atau kosong (aturan no-flicker AGENTS.md §8). Posisi gulir, tab, dan filter di alamat tetap.
  - **Tidak ikut diterjemahkan:** isi buatan pengguna dan agent (judul request, dokumen, diff, log), nama orang, dan istilah di kode. Halaman masuk mengikuti pilihan terakhir di browser itu, tanpa tombol sendiri.

**Tanpa badge di atas judul** (Alvien, 17 Des 2026): tidak ada badge, chip, atau pil di atas judul halaman, bagian, atau kartu. Identitas dan konteks (ID run, project, jalur) ditulis dalam satu baris meta di bawah judul, berupa teks biasa yang dipisah titik kecil; status di samping judul atau di baris meta. Aturan lengkap di `docs/standards/design-system.md` §5.8.

**Perangkat: hanya desktop.** Keputusan pemilik (Alvien, 16 Des 2026): AI-DLC dipakai hanya di desktop (laptop atau PC), tidak di ponsel atau tablet. Akibatnya:

- Tata letak dirancang desktop-first dengan lebar minimum 1280 (ditetapkan, 19 Des 2026). Di bawah lebar itu tampil pemberitahuan "Buka di desktop", bukan tata letak ponsel. Pengecekan lebar 390 dari aturan kerja repo tidak berlaku untuk fitur AI-DLC.
- Lebar layar bukan kontrol keamanan. Bila kelak pemakaian harus dibatasi ke perangkat kantor, itu ditegakkan oleh IT (SSO dengan syarat perangkat, manajemen perangkat, atau VPN), bukan oleh tampilan.
- Keputusan hanya bisa diambil di depan desktop, sehingga delegasi, Approver cadangan, dan eskalasi saat timeout menjadi kebutuhan, bukan tambahan.
- Notifikasi lewat aplikasi, email, atau Slack di desktop. Push ke ponsel di luar cakupan.
- Aksesibilitas (keyboard, screen reader, tanpa animasi) tetap wajib. Pemberitahuan lebar minimum tidak boleh menghalangi isi: pengguna desktop yang memakai zoom tinggi tetap harus bisa memakai Beranda dan kartu Keputusan (WCAG 2.2, 1.4.10 Reflow). Ditinjau bersama tim aksesibilitas.

### 12.2 Struktur aplikasi: satu aplikasi, dua area

**Keputusan (usulan, 16 Des 2026):** AI-DLC dibangun sebagai **satu aplikasi dengan dua area** yang dipisahkan peran, bukan dua website terpisah.

| Area | Pengguna | Isi |
| --- | --- | --- |
| Area kerja (`/aidlc/...`) | Member, Product Owner, Tech Lead (keputusan 31) | Mengajukan request, memantau run, memutuskan di gate, mengatur anggota project |
| Area admin | Admin organisasi | Mengatur pengguna, peran, kebijakan, agent, biaya, metrik, kill switch, dan membaca audit |

Alasan:

- Starterkit sudah menyediakan users, roles dan permission, activity log, sign-in log, sessions, dan approvals. Area admin cukup memakai itu dan menambah halaman khusus AI-DLC.
- Satu login, satu sumber data, satu deploy. Dua website berarti login ganda (atau SSO), sinkronisasi data, dan pemeliharaan dua kali lipat.
- Menu mengikuti permission: halaman yang tidak boleh dibuka peran tersebut menjawab 404 dan tidak tampil di menu (`AGENTS.md` §7).

Konsekuensi:

- Admin menjadi cadangan G1 dan G2 di project mana pun (aturan persetujuan 1.09); keputusannya tercatat atas namanya.
- Bila kelak ada kewajiban compliance yang menuntut admin di jaringan terpisah, area admin dapat dipisah menjadi aplikasi sendiri karena API sudah terpisah dari web.
- Admin mengatur area kerja lewat modul API `aidlc` dengan permission sendiri, di database yang sama dengan area kerja (keputusan 15).

Permission modul `aidlc` (sudah ada di kode, `packages/shared/src/permissions.ts`): `aidlc.view`, `aidlc.manage` (Admin organisasi: kebijakan, agent, biaya, metrik, kill switch). Hak per project (request, G1, G2, kelola anggota) berasal dari peran anggota di project itu (bagian 4.3), bukan dari permission global.

### 12.3 Pengalih orang (simulasi)

- Di mode simulasi, header menampilkan **orang aktif** (anggota fiktif) beserta perannya di project yang sedang dibuka, dan orang dapat dialihkan untuk mencoba setiap peran. Setelah tersambung ke data nyata, orang berasal dari login dan peran dari keanggotaan project.
- Tombol keputusan hanya aktif untuk orang yang berwenang. Selain itu tampil sebagai `BlockedButton` dengan alasan, misalnya "G1 diputuskan Owner", atau "Sudah diputuskan oleh Dimas".

### 12.4 Peta halaman

#### Area kerja: tiga halaman

Keputusan pemilik (Alvien, 16 Des 2026): area kerja dibuat sesederhana mungkin. Sebelas halaman awal diringkas menjadi tiga halaman; keputusan, request baru, dan bantuan dibuka sebagai kartu atau panel, bukan halaman sendiri. Struktur ini sejalan dengan produk agent coding yang matang (daftar sesi, halaman sesi, hasil berupa PR) menurut riset UX 16 Des 2026.

**Direvisi (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/menu-lima.png`):** tiga menu terasa terlalu sedikit; dua daftar yang sering dipakai naik menjadi menu sendiri. Menu untuk semua orang: **Home, Decisions, Requests, Projects, Help**. Beranda tetap ringkasan dan menautkan ke dua halaman baru, bukan daftar lengkap.

**Ikon sidebar (Alvien, 18 Des 2026: "ganti iconnya kaku banget"; mockup `.superpowers/scratch/review/sidebar-ikon/sidebar-v2.html`):** ikon menu utama digambar sendiri bergaya dua nada: garis 2 px membulat dengan isian tipis transparan, bentuk membulat senada logo v2. Menu aktif berlatar penuh (gelap di terang, terang di gelap). Saat hover setiap ikon bergerak sesuai halamannya: Home empat kotak merenggang, Decisions centang tergambar ulang, Requests garis papan klip ditulis, Projects map terbuka, Help gelembung bergoyang. Decisions membawa titik `--brand-accent` (titik keputusan logo) yang berdenyut selama ada keputusan menunggu. Gerak dari token; gerak dikurangi tanpa gerak. Ikon masuk lewat `icons.ts`, tanpa pustaka baru.

**Sidebar v4 (Alvien, 18 Des 2026, bersama Home v4):** satu sidebar berbentuk kartu mengambang di atas latar abu-abu, tanpa rail tambahan dan tanpa bar atas. Dari atas: pemilih project ("All projects", jumlah project, mode) dan kotak Search dengan Ctrl K; grup WORK berisi lima menu dengan ikon dua nada di atas, menu aktif berlatar kartu dengan garis tipis, jumlah di kanan (Decisions dengan titik `--brand-accent`, angka biasa, bukan bulatan terisi); grup NOW berisi Running, Queued, Paused dengan titik dan jumlah langsung; grup PROJECTS berisi pohon project dan area-nya beserta jumlah run; kaki: kartu profil (nama, peran) yang membuka menu akun dan tema. Judul grup huruf kapital kecil berspasi, bukan mono.

**Ikon sidebar seragam (Alvien, 21 Des 2026: "semua icon menu menunya disamakan aja style nya", lalu "keknya ketebelan", memilih B; mockup `.superpowers/scratch/review/sidebar-seragam/sidebar-seragam.html`, kolom B):** semua ikon sidebar `/aidlc` memakai satu gaya dua nada: garis 1,6 (pada kanvas 24, sekitar 1,3 px di 20 px), isian tipis sekitar 10%, ukuran 20 px. Berlaku untuk WORK (lima menu, garis 2,5 sebelumnya ditipiskan), NOW, dan PROJECTS. Running, Queued, Paused memakai ikon lingkaran (putar, jam, jeda); warna status tetap sebagai titik kecil di pojok kanan atas ikon (Running `chart-1`, Queued cincin abu, Paused `degraded-mark`; Running abu-abu saat AI dihentikan). View in 3D (kubus) dan Stop AI (tombol daya) bergaya sama. Baris project memakai ikon folder yang sama dengan menu Projects. Tinggi baris, ukuran teks, dan tebal huruf NOW dan PROJECTS sama dengan WORK; baris part tetap teks menjorok tanpa ikon. Setiap ikon baru punya gerak hover kecil sendiri dari token, dan tanpa gerak saat gerak dikurangi. Menggantikan "titik dan jumlah langsung" di grup NOW pada Sidebar v4 dan garis 2 px pada Ikon sidebar 18 Des.

**Home dirapikan (Alvien, 21 Des 2026: "keliatan banget ga rapih asal taroh", lalu "gasken"; mockup `.superpowers/scratch/review/home-rapi/home-rapi.html`):**
- Kepala halaman: judul dan baris tanggal di kiri; di kanan satu bilah alat setinggi 36 px: pemilih part (180 px), rentang Today / 7 days / 30 days (segmented), garis pemisah tipis, Refresh dan Notifications (tombol ikon 36 px), lalu New request sebagai satu-satunya tombol utama. Semua sejajar bawah dengan baris tanggal.
- Kartu Runs today: kepala kartu hanya judul di kiri, lalu Dots / Bars / By project dan Open run log di kanan. Legenda warna pindah ke bawah grafik, rata kanan, di atas garis tipis. Isi dua kolom: angka dan tiga baris ringkas di kiri (340 px), grafik di kanan dengan garis pemisah; keadaan kosong di tengah area grafik dengan ikon, judul ("No run started today"), dan satu kalimat.
- Dua kartu bawah (Projects 2/3, Needs your decision 1/3) sama tinggi dan memakai pola kepala yang sama: judul dan jumlah di kiri, tautan dengan panah di kanan. Nama project dan keterangannya bertumpuk dua baris. Keadaan kosong Needs your decision di tengah kartu dengan ikon dan judul "Nothing needs you"; baris Typical wait dan petunjuk J / K di kaki kartu.
- Sidebar mengikuti Ikon sidebar seragam; tombol EN / ID selebar sidebar dan sejajar dengan baris akun. Grup WORK diam bersama pemilih project dan Search dan selalu terlihat; hanya NOW dan PROJECTS yang bergulir, dengan scrollbar tenang (`scroll-quiet`) yang tampil saat hover atau fokus. Sebelumnya seluruh daftar bergulir tanpa scrollbar, sehingga WORK bisa tergulir keluar layar tanpa tanda (temuan 21 Des di 1280x720).

**Stop AI memilih project di dalam dialog (Alvien, 21 Des 2026: "itu milih project untuk di stop ai nya gimana", menyetujui saran design; mockup `.superpowers/scratch/review/stop-pilih/stop-pilih.html`):** baris sidebar selalu bertulisan "Stop AI"; pemilih project tidak lagi menentukan apa yang dihentikan. Dialog menambah bagian "What to stop": baris All projects (hanya Admin aplikasi, menyalakan saklar organisasi; orang lain melihat "Every project you manage") lalu setiap project yang boleh dihentikan orang itu dengan jumlah run berjalan; project yang sedang dipilih di pemilih tercentang saat dibuka; project yang AI-nya sudah berhenti abu-abu dengan "AI already stopped" dan tidak bisa dicentang; lebih dari 6 project: daftar bergulir dengan kotak cari. Judul, baris akibat, dan tulisan slider mengikuti pilihan ("Stop AI in Tasks app?", "Stop AI in 2 projects?", "Stop AI in every project?"). Slider aktif hanya bila minimal satu project dicentang dan alasan ditulis. Selebihnya tetap keputusan 0.91 (tekan dan geser, alasan wajib; "Nothing is lost." diganti "Finished work is kept" di 1.34). Menggantikan label "Stop AI in <project>" yang mengikuti pemilih (0.84).

**Halaman run dirapikan dan susunan seragam di semua menu (Alvien, 21 Des 2026: "ini juga masih ga rapih banyak yang bertumpuk", lalu "mockup oke dan lo selarasin ke menu menu lain"; mockup `.superpowers/scratch/review/run-rapi/run-rapi.html`):**
- Halaman run: tautan kembali ("← Back to Decisions", sesuai asal) di paling atas; judul, mode (titik dan teks), dan tombol ⋯ satu baris; satu baris keterangan project · status · waktu. Breadcrumb tidak diulang di halaman run. Empat kartu ringkasan sama tinggi dan sama susunan (ikon dalam kotak 36 px, label kecil, angka 20 px; Steps done memakai cincin progres). Kartu keputusan di atas tab saat ada keputusan: label tahap dan siapa, pertanyaan, "Decide within" di kanan, baris bukti dalam tiga kolom sejajar (nama, isi, tautan), kaki kartu dengan Room left di kiri dan dua tombol sama lebar di kanan, masing-masing dengan baris akibat di bawahnya. Tab Flow / Activity / Files menjadi kepala kartu alur (jumlah di samping tab); di kanan: jalur, Stepper / Network, View in 3D, info, semua 32 px. Langkah Stepper memakai kolom tetap: ikon 36 px | nama | hasil rata kanan (220 px) | pelaku 28 px | lama rata kanan; langkah dilewati menulis "Skipped" di kolom hasil; langkah berjalan berlatar tray dengan cincin biru. Saat keputusan sudah diambil dan efeknya menunggu worker, kepala menulis "Approved, merging" (atau "Approved, locking tests"), bukan status menunggu.
- Berlaku untuk semua menu `/aidlc` (Home, Decisions, Requests, Projects, halaman project, Help, Admin): (1) kepala halaman: tautan kembali bila halaman detail, judul dan baris keterangan di kiri, satu bilah alat 36 px di kanan, sejajar bawah, paling banyak satu tombol utama; (2) kartu ringkasan sama tinggi dan sama susunan dalam satu baris grid; (3) setiap kartu memakai kepala yang sama: judul dan jumlah di kiri, tautan atau kontrol 32 px di kanan; tab yang mengganti isi kartu menjadi kepala kartu itu, judul tidak diulang; (4) legenda di kaki kartu, tidak di kepala; (5) daftar dan langkah memakai kolom tetap dengan angka rata kanan; (6) keadaan kosong di tengah area isinya dengan ikon, judul, dan satu kalimat; (7) jarak memakai token yang sama di semua halaman (24 px antar kartu vertikal, 16 px antar kartu sebaris, isi kartu 20 x 24 px). Diperiksa di 1440 dan 1280, terang dan gelap.

**Kill switch di sidebar (Alvien, 18 Des 2026: "taroh dipaling luar aja ... supaya bisa early access", lalu "kegedean, bikin lebih simple"; mockup `.superpowers/scratch/review/kill-switch/kill-switch.html`):** jalan pintas kill switch ada di sidebar, satu baris di bawah grup NOW, setinggi menu biasa: ikon power dan teks "Stop AI" berwarna `--down-ink`, tanpa kotak dan tanpa label; hover memberi latar `--down-soft` tipis. Admin melihat baris ini untuk seluruh organisasi; Product Owner melihatnya ("Stop AI in <project>") hanya saat pemilih project menunjuk project miliknya; Member tidak melihatnya. Klik membuka konfirmasi singkat: "Stop AI in every project?" (atau nama project), satu kalimat akibat ("2 running requests pause where they are. Finished work is kept."), kolom alasan satu baris yang ditampilkan ke semua orang, tombol Cancel dan Stop AI. Saat aktif: baris berubah menjadi "AI stopped" dengan tautan "Turn on" (hanya Admin, atau PO untuk kill switch project-nya), Running di NOW menjadi "Held" dengan titik abu-abu, dan satu baris tipis di atas setiap halaman untuk semua orang: "AI stopped by <nama> at <jam>: "<alasan>" Finished work is kept." Baris tipis ini menggantikan banner kill switch yang lebih besar. Kartu Kill switch di Settings tetap ada sebagai tempat riwayat dan penjelasan. Kill switch seluruh organisasi sudah dibangun di API (1.09, sesi code); sebelum itu baris Admin memakai kill switch per project untuk project dalam cakupan pemilih project.

**Geser untuk menghentikan (Alvien, 19 Des 2026: "jangan cuma tekan, tapi tekan dulu terus geser ke kanan seperti cara mematikan iphone", lalu "bikin 3d aja"; mockup `.superpowers/scratch/review/kill-switch/kill-slide.html`):** dialog kill switch tidak lagi punya tombol "Stop AI". Satu-satunya cara menghentikan adalah menekan tombol bulat merah berikon power lalu menggesernya sampai ujung kanan jalur ("Slide to stop AI →"). Slider abu-abu dan terkunci ("Write a reason first") sampai alasan diisi. Dilepas sebelum ujung, tombol kembali ke awal dan tidak terjadi apa-apa; satu kali tekan tidak berbuat apa-apa. Saat digeser jalur terisi merah ("Keep sliding"); di ujung tombol menjadi centang, "Stopping AI…" tampil selama permintaan berjalan, lalu dialog menutup. Tampilan 3D hanya dari bayangan, warna tetap datar tanpa gradien: jalur cekung (bayangan dalam), tombol menonjol (sorotan tipis di atas, bayangan di bawah, pendar merah lembut), sedikit mengecil saat ditekan. Aksesibilitas: tombol adalah slider (`role="slider"`, 0 sampai 100, label "Slide to stop AI in <project>"); dengan keyboard tahan → atau tekan End (WCAG 2.5.7, ada cara tanpa menyeret). Reduced motion: tanpa pegas, tombol langsung kembali. Berlaku untuk kill switch semua project dan satu project. Menyalakan AI lagi tetap satu kali tekan, karena tidak berbahaya.


| Menu | Rute | Halaman | Menggantikan |
| --- | --- | --- | --- |
| Beranda | `/aidlc` | Beranda | Beranda |
| Decisions / Keputusan (badge jumlah yang menunggu pengguna) | `/aidlc/decisions` | Semua keputusan dari semua project pengguna. Tab: Waiting for me, Decided by me, Waiting for others. Filter jenis (Plan approval, Final approval, Questions, Paused), urutan penghambat dulu lalu paling dekat SLA; tiap baris berkalimat awam dan membuka kartu Keputusan di Detail run | Inbox |
| Requests / Request | `/aidlc/requests` | Semua request yang boleh dilihat pengguna dari semua project. Tab: Mine, All. Filter status (Running, Waiting for a decision, Paused, Done); kolom kalimat status yang sama dengan kepala Detail run dan stepper mini enam langkah | Daftar request |
| Project | `/aidlc/projects`, `/aidlc/projects/[id]` | Daftar project dan halaman project | Request baru (menjadi modal) |
| (dari Beranda, Project, pencarian, notifikasi) | `/aidlc/requests/[id]` | Detail run | Detail run, G1, G2, Pertanyaan, Run diparkir |
| Bantuan | Panel samping | Bantuan | Cara kerja AI-DLC |

Metrik pindah ke area admin. Tautan langsung tetap tersedia, misalnya `/aidlc/requests/104#keputusan` membuka run dengan kartu Keputusan.

**Elemen global (selalu tampil):** sidebar (Home, Decisions, Requests, Projects, Help, grup Admin bila berhak, dan kartu nama serta peran pengguna di kakinya), bar atas berisi pemilih project, pencarian cepat (Ctrl+K, dengan tombol yang terlihat untuk pengguna yang tidak memakai pintasan), lonceng keputusan (sumber data sama dengan Decisions), tombol utama **+ Request baru**, lencana **Practice** (mode simulasi; Alvien, 17 Des 2026, agar orang awam paham datanya contoh) atau **Live**, dan banner merah saat kill switch aktif.

**Bar atas (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/bar-atas.png`):** satu baris setinggi 56 px di atas lembar isi, urutan kiri ke kanan:

1. Pemilih project: "Semua project" dengan jumlah project pengguna, atau satu project; pilihan ini menyaring halaman yang dibuka.
2. Pencarian di tengah sebagai kotak yang terlihat, dengan petunjuk Ctrl K. Isinya mencari halaman dan tugas; mencari run, project, dan orang menyusul (keputusan 28).
3. Mode berupa titik dan teks "Practice" atau "Live", bukan badge. Pada "Semua project", Live bila ada satu project yang live, selain itu Practice. (Mode Practice dihapus di 1.25, keputusan 34.)
4. Lonceng keputusan; angkanya sama dengan badge menu Beranda karena sumber datanya sama. Diklik membuka daftar singkat, satu klik ke kartu Keputusan.
5. Tombol **+ Request baru**, satu-satunya tombol solid di bar.

**Bar atas dikurasi (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/bar-curated.html`), menggantikan urutan di atas untuk bar 72 px gaya keputusan 33:** kiri: tombol sembunyikan sidebar, judul halaman, mode. Kanan: pemilih project, pencarian, lonceng, tema, + New request.

- **Mode hanya sekali, di samping judul**, titik dan teks: "Practice", "Recorded", atau "Live" (pada "All projects": Live bila ada satu project live, selain itu Practice). Kata "Simulation" tidak dipakai lagi di bar; "Practice" terpisah di kelompok kanan dihapus. (Mode Practice dihapus di 1.25, keputusan 34.)
- **Pemilih project:** teks "All projects" atau nama project dengan panah, tanpa ikon folder dan tanpa angka; jumlah project tampil di menunya.
- **Pencarian:** tulisan "Search" dan petunjuk "Ctrl K" sebagai teks abu-abu, tanpa kotak tombol.
- **Tombol sembunyikan sidebar:** ikon abu-abu 16 px tanpa bingkai di area 28 px (44 px pada layar sentuh), latar tray hanya saat hover atau fokus, tooltip "Hide sidebar".
- Tetap: lonceng dengan angka, tombol tema (juga di kaki sidebar), New request dengan baris alasan abu-abu bila tidak bisa dipakai.

**Lebih sedikit teks (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/less-text.html`), berlaku untuk semua halaman AI-DLC:**

- **Aturan:** tanpa rangkaian pemisah "·" di judul dan baris info (kelompokkan dengan jarak dan ikon kecil); tanpa "#nomor" di judul dan baris info (nomor tetap di alamat, Copy link, hover, dan pencarian); tampilkan hanya yang ditindaklanjuti orang, fakta teknis (jalur Full path, versi aturan) pindah ke panel Flow atau hover.
- **Ikon pengganti kata:** 16 px dengan garis tebal yang sama dengan ikon sidebar (stroke 2,5; Alvien: "jangan tipis tipis banget"), warna fg-3, angka atau kata pendek di sampingnya warna fg-2. Kata yang diganti tetap ada sebagai hover dan label pembaca layar.
- **Pola yang dipakai:** orang yang ditunggu = avatar (tumpuk bila lebih dari satu) plus dua kata ("Answer needed"); jumlah = ikon plus angka (orang, agent), angka 0 disembunyikan; lama menunggu = ikon jam plus "2 h"; tenggat lewat = ikon peringatan plus "2 h late", tidak hanya warna; hasil cek = ikon centang plus "12/12" di samping bar; jenis pelaku di riwayat = ikon (orang, agent, sistem); baris baru = titik kecil warna aksen.
- **Dipindah ke ikon ⓘ atau Help:** catatan kaki kartu keputusan (tiga kalimat), "From the checks above…", penjelasan papan Board, keterangan Away, kalimat bantuan New request (Esc, Read as, judul).
- **Dihapus:** subjudul halaman yang mengulang judul (Home, Decisions, Requests, Projects, Help); kalimat status kedua ("Now ·") di panel Flow halaman run; banner kill switch kedua di halaman project (satu banner plus satu penanda di kepala); "Organisation value" di bawah tiap aturan Settings menjadi placeholder plus ⓘ (tetap aria-describedby); "Here" di baris anggota; legenda jaring pindah ke tombol legenda kartu (AGENTS §7).
- **Tetap, aturan proyek:** alasan tombol tidak bisa dipakai, kapan daftar kosong terisi, alasan kill switch, kata di samping setiap status.

Banner kill switch tampil di bawah bar, selebar lembar isi, tanpa menutupi isi: siapa yang menyalakan, jam, dan bahwa run berjalan lagi setelah Admin mematikannya. Kill switch seluruh organisasi sudah dibangun di API (1.09); sebelum itu banner menyebut project yang sedang dihentikan dalam cakupan pemilih project.

#### Beranda `/aidlc`

Informasi lengkap untuk pengguna, disusun menurut prioritas (keputusan pemilik, 16 Des 2026):

1. **Butuh tindakan Anda.** Kartu bertipe G1, G2, pertanyaan agent, dan run diparkir, dari semua project Anda, diurutkan: penghambat dulu, lalu yang paling dekat SLA atau paling lama menunggu. Setiap kartu menampilkan run, project, jenis keputusan, lama menunggu, risiko, dan siapa lagi di pool. Satu klik membuka kartu Keputusan di Detail run. Bila kosong: "Tidak ada yang menunggu Anda" beserta keputusan terakhir.
2. **Ringkasan angka** (setiap kartu dapat diklik dan membuka daftar tersaring):

| Kartu | Isi |
| --- | --- |
| Project aktif | Project yang sedang punya run berjalan dari total project Anda, misalnya "3 dari 5" |
| Run berjalan | Jumlah total, dirinci per tahap: Planner, menunggu G1, Build dan CI, QA, menunggu G2 |
| Menunggu manusia | Run yang tertahan di keputusan, dan yang paling lama menunggu |
| Diparkir | Run yang butuh tindakan karena batas habis atau QA tidak pasti |
| Selesai | Run yang di-merge minggu ini |
| Biaya | Pemakaian bulan ini terhadap anggaran; hanya untuk peran yang berhak, peran lain melihat alasan disembunyikan (TR-08) |

3. **Project Anda.** Satu kartu per project: nama repo, peran Anda, run berjalan dan tahapnya, jumlah keputusan menunggu, run terakhir yang selesai, keadaan agent (bekerja, menunggu, tidak ada tugas), dan avatar anggota. Project tanpa run berjalan di bawah dan redup.
4. **Sedang berjalan sekarang.** Run aktif dari semua project: judul, project, stepper mini, pihak yang sedang bekerja (misalnya "Software Engineer is editing `src/profile.tsx`"), counter batas, dan lama berjalan. Baris bergerak hanya karena kejadian nyata.
5. **Aktivitas terbaru.** Linimasa run selesai, keputusan (siapa, kapan), dan run diparkir, dengan penanda **"sejak kunjungan terakhir Anda"**.

Pengguna dapat menyaring Beranda per project. Semua angka dihitung dari log kejadian yang sama dengan halaman lain, sehingga selalu cocok.

**Susunan Beranda (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/beranda-dua-kolom.png`):** isi kelima bagian di atas tetap, susunannya dua kolom agar semua bagian terlihat tanpa menggulir di 1440 x 900:

- Di bawah judul, Ringkasan angka sebagai satu baris tipis berisi enam angka, masing-masing dapat diklik.
- Kolom kiri (lebar): Butuh tindakan Anda, lalu Sedang berjalan sekarang. Butuh tindakan Anda menampilkan paling banyak lima baris, sisanya lewat "Lihat semua". Setiap baris: jenis keputusan dengan warnanya, run, project, siapa lagi di pool, lama menunggu (berwarna peringatan saat mendekati batas SLA), dan tombol Buka.
- Kolom kanan (sekitar 360 px): Project Anda sebagai satu baris per project, lalu Aktivitas terbaru dengan garis "sejak kunjungan terakhir Anda".

**Home v4 (Alvien, 18 Des 2026: "tiru gayanya aja", lalu "tiru dengan gaya sidebar dan halaman utamanya juga" dan "yang sidebar paling ujung kecil gausah"; mockup `.superpowers/scratch/review/home-v4/home-v4.html`, terang dan gelap):** menggantikan susunan dua kolom di atas. Isinya tetap dari log kejadian yang sama; gayanya mengikuti referensi dashboard yang dikirim Alvien, dengan penyesuaian aturan New Order (tanpa pil status, tanpa gradasi, warna status hanya untuk kesehatan, huruf mono hanya untuk nilai mesin).

- **Tanpa bar atas.** Breadcrumb kecil berhuruf kapital, judul besar "Home", di bawahnya tanggal, jam, dan "N decisions waiting for you". Di kanan judul: Today, 7 days, 30 days; refresh; lonceng dengan jumlah keputusan; tombol utama "+ New" (1.30; Alvien, 23 Des 2026: "di halaman beranda jangan cuma bisa nambah request doang tapi bisa nambah project juga. tapi tetap melalui satu tombol"): menu berisi New request dan New project, masing-masing dengan satu baris keterangan. New request yang belum bisa dipakai tampil nonaktif dengan alasannya. Orang tanpa izin membuat project tetap melihat "+ New request" langsung.
- **Kartu Runs today (selebar halaman).** Kiri: angka besar run yang dimulai sejak tengah malam (menghitung naik, bagian 12.8), perbandingan dengan hari yang sama minggu lalu, satu kalimat keterangan (termasuk berapa yang antre di batas run paralel), lalu tiga baris: "Made it into the app" (X of Y ended), "Typical run, request to app" (median), "Spent today" (terhadap batas harian $10). Kanan: grafik titik 24 jam, satu titik satu run di jam mulainya; terisi = masuk ke aplikasi, biru berdenyut = berjalan, kuning = dijeda, merah = ditolak, cincin = antre; titik kosong sebagai latar; garis "Now" dan keterangan jam tersibuk. Legenda di kepala kartu, pilihan tampilan (titik, batang, per project; hanya titik yang dirancang sekarang) dan "Open run log". Titik masuk berurutan; gerak dikurangi tanpa gerak.
- **Satu kalimat perhatian** di kaki kartu Runs today, hanya bila ada kejadian nyata (misalnya run gagal QA dua kali dan tinggal satu percobaan), dengan "See the work" dan "Open #N". Tidak ada masalah, tidak ada kalimat.
- **Projects (kiri bawah).** Tab Live dan Practice dengan jumlahnya. Kolom: project (ikon, nama, area-nya atau "Whole app"), Runs last 24 hours (satu batang per jam berwarna sama dengan grafik titik, abu-abu bila kosong), Now (titik dan teks, misalnya "2 waiting on you", "1 running", "Quiet since 11:20"). (Mode Practice dihapus di 1.25, keputusan 34.)
- **Needs your decision (kanan, sekitar 360 px).** Kartu kecil bertumpuk: jenis dan hubungan dengan pengguna ("Plan approval · your request", "Question from the AI", "Paused · as Product Owner"), lama menunggu, nomor, judul, satu baris project dan area. Kartu teratas terbuka dengan "Review the plan" (atau sesuai jenisnya). Rencana dan hasil selalu dibuka dulu, tidak pernah disetujui dari Home. Kaki: lama tunggu biasanya, petunjuk J/K dan Enter.
- Bagian lama "Sedang berjalan sekarang" dan "Aktivitas terbaru" pindah ke grafik titik dan "Open run log"; angka ringkasan pindah ke kartu Runs today dan sidebar.
- Datanya: median lama run dan batang 24 jam per project dihitung dari kejadian yang sudah tercatat, tanpa kolom baru. Area di sidebar dan Projects mengikuti usulan Area (`docs/aidlc/kontrak-agent-0.79.md` bagian 3); sampai Area ada, baris project tanpa sub-baris.

#### Project `/aidlc/projects/[id]`

- Kepala halaman: nama repo, avatar anggota, versi kebijakan, keadaan agent.
- **Tab Run:** tabel sebagai bawaan (ID, judul, jalur, risiko, status, batas terpakai, umur, menunggu siapa) dengan filter dan pencarian; pilihan tampilan papan per tahap (Sorting the request, Plan, Plan approval, Build and check, Independent check, Final approval, Release, Paused; sama dengan tampilan Board halaman project). Kartu di papan **tidak dapat diseret**: tahap ditentukan pipeline, bukan pengguna.
- **Tab Anggota:** tambah atau keluarkan anggota, atur peran, tandai tidak di tempat dan delegasi, peringatan bila syarat minimal (bagian 4.3) tidak terpenuhi.
- **Tab Pengaturan** (Product Owner dan Admin aplikasi): SLA keputusan (bawaan 24 jam lalu 24 jam), daftar path high-risk (project hanya bisa menambah; area bawaan dan area organisasi selalu ikut, Alvien 23 Des 2026) dan batas ukuran jalur ringan, kebijakan project yang boleh berbeda dari kebijakan organisasi.

**Run paralel per part (1.08; Alvien, 19 Des 2026: "yaudah lu lurusin alurnya supaya bisa paralel dan bisa gampang dipake sama PO", lalu "setuju" atas mockup `.superpowers/scratch/review/paralel-per-part/paralel.html`):** PO tidak memilih apa pun soal paralel atau antrean; sistem menentukan dan menjelaskannya dalam satu kalimat (keputusan 14).

- **Tab Requests halaman project:** di atas tabel, kartu "Working side by side" dengan satu kolom per part (nama part, orang yang biasa mengerjakan) dan kolom terakhir "Whole app" bergaris putus-putus ("Changes every part"). Setiap kolom memuat kartu kecil run: titik status, nomor dan judul, satu baris keadaan ("Being built", "Waiting for Sari to approve the plan"); run yang antre berbingkai tipis dengan "Next. Starts on its own when #12 is done" atau, di Whole app, "Next in line. New requests in every part wait behind it" (1.10). Di bawah kartu satu kalimat: "Each part works on one request at a time, so two requests never change the same thing. Different parts work side by side. A whole-app request is next in line, and new requests wait behind it."
- Tabel Requests mendapat kolom **Part**; Where it is now memakai "Waits for #12 in <part>" atau "Next in line for the whole app", dengan titik warna dan teks biasa (tanpa badge).
- Kepala halaman project: "N working now, M waiting their turn".
- **Langkah periksa New request** menambah satu kotak keadaan: "Starts now. Nobody else is working in <part>. Other parts carry on side by side." atau "Waits for #12 in <part>. One request works in a part at a time. Yours starts on its own when #12 is done, nothing to do."
- **Kartu Keputusan G1**, hanya bila rencana ternyata menyentuh part yang sedang dipakai run lain: "This plan also changes <part>, where #13 is being built now. Once you approve, it starts after #13 is done, so the two never change the same thing." Tombol tetap **Ask for changes** dan **Approve the plan**; tidak ada pilihan paralel (1.10, menggantikan "Run together anyway" di 1.08: PO tidak menimbang risiko teknis). Di mockup tampil sebagai dialog; di aplikasi isinya masuk ke kartu Keputusan halaman run yang sudah ada.
- Run berikutnya di part yang sama mulai sendiri tanpa diklik. Merge ke `main` tetap bergiliran, disinkronkan dan diuji ulang lebih dulu (bagian 7, bentrok saat merge).

**Susunan halaman Projects dan Project (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/halaman-project.png`):** bahasa awam seperti Detail run, warna polos (keputusan 27).

- **Projects `/aidlc/projects`:** judul "Projects", keterangan "Every project you belong to. Each one is a repository the AI works in.", pencarian dan saringan (All, Working now, Nothing running). Satu baris per project: nama dan repo, peran Anda, sekarang (berapa dengan agent, berapa menunggu orang), hasil terakhir yang selesai, avatar anggota, tombol Open. Project tanpa pekerjaan di bawah dan redup; project yang belum memenuhi syarat minimal (bagian 4.3) diberi label, misalnya "Needs a second Tech Lead".
- **Kepala halaman project:** nama, repo, mode (Practice atau Live), keadaan agent dalam kalimat ("2 agents working · 1 waiting for a person"), versi aturan organisasi, avatar anggota. (Mode Practice dihapus di 1.25, keputusan 34.)
- **Tab Run bernama "Requests"** di layar (Alvien, 17 Des 2026), sama dengan menu sidebar: satu hal satu nama. Tiga tab: Requests, Members, Settings; Settings hanya untuk Product Owner dan Admin aplikasi.
- **Tab Requests, tampilan Table (bawaan):** pencarian, saringan status yang sama dengan halaman Requests, pilihan Table atau Board, Saved views, Columns. Kolom: nomor; request dengan ukuran ("Small change" atau "Larger change") dan "Needs extra care" beserta alasannya; Where it is now (kalimat L1); Step (stepper mini enam langkah awam dengan nama langkah); Room used (putaran pengecekan dan biaya terhadap batas); Age; Waiting on (nama orang; sejak 1.33 tersembunyi secara bawaan dan bisa dinyalakan di Columns, karena Where it is now sudah menyebut orangnya dan di 1280 px tabelnya terlalu padat). Run selesai redup.
- **Tampilan Board:** delapan kolom tahap berbahasa awam: Sorting the request, Plan, Plan approval, Build and check, Independent check, Final approval, Release, Paused. Semuanya terlihat tanpa menggeser di lebar 1440 px (1.32). Kartu berisi nomor, judul, satu kalimat, dan avatar orang yang ditunggu, paling banyak 2 (1.32); kolom kosong bertuliskan "Nothing here now". Keterangan "Cards move on their own as the work goes on. They can't be dragged." Papan mengikuti kejadian project secara langsung: kartu yang pindah tahap meluncur ke kolom barunya, tanpa gerak bila pengguna memilih reduced motion (1.32).
- **Tab Members:** tabel anggota (nama dan username, peran di project sebagai chip, Away dengan tanggal dan siapa yang memutuskan menggantikannya, status), tombol "I'm away…" dan "+ Add member", hapus anggota di menu ⋯ dengan konfirmasi. Bila syarat minimal tidak terpenuhi, peringatan di atas tabel: "New requests can't start in this project. It needs at least 1 Product Owner. It has none. Add a Product Owner Tech Lead to fix this. Work already running carries on." Peran yang tampil mengikuti keputusan 31 setelah dibangun; sampai saat itu peran yang ada di kode.
- **Tab Settings:** setiap aturan satu kalimat "kalau ... maka ..." dengan nilainya di kanan dan nilai organisasi di bawahnya, dalam tiga kartu: Decisions (batas waktu keputusan), Spending (batas per request dan per hari), Small changes and sensitive parts (batas file, batas baris, daftar path high-risk). Kosong berarti memakai nilai organisasi; perubahan berlaku untuk request baru. Kaki formulir: Discard changes, Save settings.

**Satu pintu untuk project, tiga menu untuk meminta AI (1.53; Alvien, 30 Des 2026: "yang security terus yang nyusun prd dan request dipisah aja di sidebar", "kalau mau bikin project dari satu pintu aja misalnya di menu projects"; mockup yang disetujui `.superpowers/scratch/review/tiga-menu/tiga-menu.html`). Yang tertulis di sini menggantikan bagian lama yang berbeda:**

- **Sidebar:** grup **Kerja** (Beranda, Keputusan, Project, Bantuan), grup **Minta AI** (Perencanaan, Request, Keamanan), lalu **Sekarang** seperti semula. Keamanan baru tampil sesudah pemindainya ada (19.9). Tiap halaman punya satu tombol utama.
- **Project** adalah satu-satunya tempat membuat project. "Project baru" punya dua pilihan. **Aplikasi baru:** nama dan cerita aplikasinya; rencananya (19.2) langsung disusun begitu foldernya siap, dan orang dibawa ke Perencanaan. **Kode yang sudah ada:** nama dan alamat GitHub atau folder; sesudah siap bisa langsung menerima request. "Mulai kosong" tanpa rencana tidak ditawarkan lagi.
- **Perencanaan** memuat rencana semua project. Rencana dibaca dan disetujui di sini, lalu request-nya dikirim dari daftarnya, satu per satu oleh orang. "Buat rencana" hanya untuk project yang sudah ada. Sakelar "Rancang produk dulu" di Pengaturan project dan pilihan yang sama di Request baru dihapus: meminta rencana sudah cukup.
- **Request** untuk satu perubahan. Rencana tidak ikut di daftarnya, kecuali saat dibuka dari Berjalan, Antre, atau Diparkir, yang menghitung semua pekerjaan AI.
- **Keamanan** memeriksa project yang ada, alamat GitHub, atau folder, tanpa membuat project dulu.
- **Batas sementara:** rencana untuk project yang sudah punya kode baru mencatat isi kodenya. Kolom "Apa yang ingin direncanakan?" di mockup dipasang sesudah 19.8 selesai, supaya tidak ada kolom yang diabaikan AI.

**Project baru (Alvien, 18 Des 2026; mockup `.superpowers/scratch/review/project-baru/new-project.html`, dengan bagan alur di atasnya):**

- **Siapa:** Admin selalu bisa; orang lain hanya bila Admin menyalakan "Can create projects" untuknya di People and access (misalnya Product Owner). Tanpa akses, tombol "+ New project" tetap tampil tetapi nonaktif dengan alasan "Ask an Admin for access to create projects." Mematikan akses tidak menghapus project yang sudah dibuat. Member hanya mengajukan request di project tempat ia sudah menjadi anggota.
- **Tempat:** tombol "+ New project" di halaman Projects, membuka modal satu langkah: nama project, lalu "Where the code lives" dengan dua pilihan:
  - **Start empty:** New Order membuat repo git baru di `D:/aidlc-projects/<nama>` dengan branch `main` dan `.aidlc/project.json` dasar. Request pertama membangun aplikasinya.
  - **Use an existing repository:** satu kolom "Folder or GitHub address"; New Order mengenali isinya dan menandainya "Folder on this computer" atau "GitHub". Dicek saat Create: repo git dengan `main` yang dapat dibaca komputer ini; gagal, pesan tampil di bawah kolom dan tidak ada yang dibuat. Alamat GitHub disalin ke `D:/aidlc-projects/<nama>`. Repo GitHub kosong diperlakukan seperti Start empty. Folder lokal juga disalin ke `D:/aidlc-projects/<nama>` dengan folder asal sebagai `origin`, agar agent hanya menulis di bawah folder project New Order; New Order menyetel folder asal agar menerima push ke `main`-nya (`receive.denyCurrentBranch updateInstead`), dicatat di log aktivitas, dan keterangan modal meminta folder itu bebas perubahan yang belum di-commit. `.aidlc/project.json` yang belum ada dibuat New Order sebagai commit "chore: New Order starter settings" di `main` salinan lokal, tidak di-push saat Create; commit itu sampai ke folder asal atau GitHub bersama push G2 pertama. Isi awalnya placeholder (pemeriksaan proyek bila ada, batas perubahan 400 baris kode dan tes; dokumen dan sketsa run tidak dihitung, 1.34) dan tab Settings menyatakannya sampai diganti.
- **GitHub:** memakai login GitHub yang sudah ada di komputer ini (Git Credential Manager); New Order tidak meminta dan tidak menyimpan token. Untuk sementara repo private hanya dari organization `new-order-aidlc`; repo public boleh dari mana saja di github.com. GitHub tidak berubah sampai seseorang menekan Push (1.35; Alvien, 29 Des 2026: "setiap selesai requestnya langsung ada opsi push atau hold"): request yang disetujui di-merge ke `main` salinan New Order, lalu halamannya menanyakan **Push** atau **Hold**. Push mengirim `main` sampai merge request itu, termasuk request sebelumnya yang ditahan. Hold tidak mengirim apa pun, tercatat dengan nama penahannya, dan tetap bisa di-push nanti. Yang bisa memilih: Product Owner dan Admin (`aidlc.manage`). Project dari folder di komputer ini tetap langsung dikirim ke foldernya. Uji 18 Des 2026: baca dan push ke `new-order-aidlc/test-private` berhasil dari laptop ini (commit `2de2206`). Token per project ditunda sampai New Order jalan di server dan punya penyimpanan rahasia.
- **Proses yang sedang berjalan selalu terlihat (1.36; Alvien, 29 Des 2026: "untuk semua proses buat transparan ya, kalau misalnya yang di push tadi masih di proses ada statenya"):** sejak Push, Send again, atau Hold ditekan sampai hasilnya tertulis, halaman request menampilkan apa yang berjalan, ke mana, siapa yang menekan, dan sejak kapan, untuk semua orang yang membukanya dan juga sesudah halaman dimuat ulang; lewat satu menit halamannya bilang ini lebih lama dari biasanya. Tombolnya hilang selama itu. Sesudah terkirim, halamannya menyebut alamat dan commit-nya.
- **Request yang ditutup bisa dibuka lagi (1.38; Alvien, 29 Des 2026: "setelah request dimatikan apakah tidak bisa dilanjut lagi?"):** halaman request yang ditutup menampilkan tombol "Reopen this request" untuk orang yang boleh memutuskannya sebelum ditutup. Sesudah dibuka, request kembali diparkir di tempatnya ditutup, lengkap dengan pekerjaan di branch-nya. Tidak ada AI yang langsung bekerja: lanjut, rencana baru, atau tutup lagi dipilih di kartunya, dan pengecekan serta persetujuannya tidak berubah. Tidak berlaku untuk request yang ditolak saat persetujuan, dihentikan dengan kill switch, atau yang perubahannya sudah ada di kode aplikasi.
- **Sesudah Create:** project dibuat dalam mode Practice, pembuatnya menjadi Product Owner (sementara juga Admin project agar bisa menambah anggota, sampai migrasi peran keputusan 31; dicatat di log aktivitas), lalu tab Members terbuka. Catatan 18 Des 2026: worker API belum melakukan push sesudah G2 (push masuk kontrak G3), jadi parkir karena push ditolak baru berlaku sesudah kontrak G3. Request baru baru bisa mulai setelah syarat minimal anggota terpenuhi (peringatan tab Members). Live tetap dinyalakan Admin. (Mode Practice dihapus di 1.25, keputusan 34.)

**Menghubungkan, mengarsipkan, dan menghapus project (1.31, Alvien, 23 Des 2026: "gabisa hapus project ya?", lalu "ya" untuk ketiganya; belum ada mockup, tampilan menunggu dilihat Alvien):**

- **Connect GitHub repository:** kartu "Where the code goes" di tab Settings. Product Owner atau Admin mengisi alamat repository GitHub yang masih kosong (dibuat dulu di GitHub, tanpa README); sejak itu setiap perubahan yang disetujui dikirim ke sana, dimulai dari kode yang sudah ada. Untuk sementara hanya organization `new-order-aidlc`, dan hanya bila server menyalakan pengiriman ke GitHub; kalau mati, kartu mengatakannya. Sekali terhubung tidak bisa diganti dari layar.
- **Archive project:** di menu ⋯ halaman project, untuk Product Owner dan Admin. Project hilang dari Home, Requests, dan Decisions; di Projects ada di bawah filter "Archived" (muncul hanya bila ada isinya). Riwayatnya tetap bisa dibaca, tidak ada yang berubah sampai "Restore project". Menunggu bila masih ada request berjalan.
- **Delete project:** di menu ⋯, hanya Admin (orang lain melihatnya nonaktif dengan alasan) dan harus mengetik nama project. Riwayat, anggota, salinan kode di komputer ini, dan lampirannya dihapus dan tidak bisa kembali; repository GitHub atau folder tujuan tidak disentuh; log audit tetap mencatat penghapusannya. Menunggu bila masih ada request berjalan atau aplikasinya masih menyala.

**Parts: membagi aplikasi tanpa memilih apa pun (Alvien, 18 Des 2026: "bikin sesimple mungkin supaya PO awam ngerti cara nambah request sampai nambah part", "PO deskripsiin apa yang dia mau terus lu kasih saran, kalo PO setuju lanjut, kalau ga setuju PO cerita project ini mau ada apa aja"; mockup `.superpowers/scratch/review/parts/areas.html`):** di layar disebut **Part**, di kode dan kontrak engine tetap `area` (`docs/aidlc/kontrak-agent-0.79.md` bagian 3). Part hanya label untuk kode yang sudah ada; membagi tidak membuat atau menghapus fitur. Tidak ada pilihan yang harus diklik, dan PO tidak perlu mengerti repository.

- **Sesudah project dibuat**, langkah 1 dari 2: "What is <project> for? Describe it like you would to a new colleague." PO menulis beberapa kalimat, lalu "Suggest parts →".
- Langkah 2 dari 2: "Our suggestion: N parts", setiap part dengan nama dan satu kalimat awam, disusun dari tulisan PO (dan dari kode bila repo sudah berisi). Dua tombol: **Looks right** (part disimpan, lanjut ke tab Members seperti sekarang) dan **Not quite**, yang membuka "What should this project have? Tell us in your own words, and we'll suggest again." dengan tombol Suggest again. Saran sebelumnya tidak dipakai sampai PO setuju. Repo kosong juga bisa, karena titik awalnya cerita PO.
- **Tab Parts** di halaman project (Requests, Members, Parts, Settings): panduan tiga langkah (Write a request in your own words; The AI finds which part of the app it is; The AI only changes that part), satu kartu per part (nama, kalimat, yang biasa mengerjakan, run minggu ini, ⋯ untuk Rename dan Remove dengan konfirmasi), dan kartu terakhir **+ Add a part**: satu kalimat ("What is this part of the app?"), AI mencarinya di kode dan menyebut dari part mana ia diambil ("now taken out of Orders and payments"), tombol Add part. Folder hanya di "Technical details, for developers" yang tertutup. Hanya PO dan Admin yang mengubah part; Member hanya melihat kartu.
- **New request** tetap satu kotak teks tanpa pilihan part. Langkah periksa menampilkan "Part of the app: <nama>", kata yang dibaca ("Read from 'checkout'") dan "Change part" (1.10: daftar nama part, satu klik; sebelumnya "Wrong part? Change the words in step 1.") Request yang tidak cocok dengan part mana pun, atau menyentuh lebih dari satu, dikerjakan sebagai seluruh aplikasi.
- Pohon project di sidebar dan filter Home memakai nama part.
- Perubahan part berlaku untuk request baru; run yang berjalan memakai folder saat mulai (kontrak bagian 3.2). Satu folder milik satu part; kode bersama (misalnya `src/lib/`, `db/`) boleh diubah dari part mana pun dengan pemeriksaan penuh (kontrak bagian 3.3).
- Diputuskan (18 Des 2026, Alvien: "modelnya yang paling optimal"): menyarankan part dan mencari part sebuah request memakai Claude Opus 5.5 (`claude-opus-5-5`) dengan effort medium. Perkiraan (belum diukur): menyarankan part $0,02 sampai $0,09 sekali jalan, mencari part sekitar $0,01 per request. Biayanya dihitung ke batas harian project. "Suggest again" paling banyak 5 kali per pembagian, supaya PO tidak berputar-putar.

**Dibangun tim web, sesudah halaman web utama dan admin berjalan (1.28; Alvien, 23 Des 2026: "kita aja yang kerjain", rancangan [rancangan-figma.md](rancangan-figma.md) disetujui dengan "ikut saran"; semula ditunda, 19 Des 2026).** Sampai alur ini dibangun tidak ada pilihan "Keep in Figma?", kartu Figma, atau baris Figma di Request baru.

**Desain Figma: design system dan layar (Alvien, 18 Des 2026: "jadi AI buatin dulu Design Systemnya, baru bikin design layarnya. dan harus lengkap", "gaperlu screens in figma. jadi kalau app baru dia bikin dulu designnya, terus kalau app lama dia bikin dulu solusinya baru setelah itu tambahin di design system", "bukan cuma design system doang ya ada design layarnya juga"; mockup `.superpowers/scratch/review/figma/figma-parts.html`):** setiap project bisa punya satu file Figma berisi design system dan layar aplikasinya, sebagai laporan untuk PO dan acuan desainer. Tidak ada sakelar per request atau per part.

- **App baru (repo kosong): desain dulu.** UI/UX Designer bekerja sebelum G1: membuat design system (warna, teks, tombol, field, setiap keadaan, terang dan gelap), lalu semua layar request itu dalam keadaan loading, empty, error, stale, dan berisi. Rencana dan desain disetujui bersama di G1, tanpa gate baru; kode mengikuti desain.
  - **Boleh tanpa Figma, dipilih per project (Alvien, 28 Des 2026: "boleh, pilihannya per project, Figma nyala dari awal").** Project app baru mulai dengan Figma menyala. Bila dimatikan, UI/UX Designer tetap merancang di `design.md` dan `sketch.svg` seperti app lama yang memilih "Not now": tidak ada file Figma, G1 hanya memuat rencana, dan tidak ada biaya gambar. Product Owner project dan Admin bisa mengubahnya nanti; perubahan berlaku untuk request berikutnya, dan request yang sedang berjalan memakai pilihan saat ia dikirim. App lama tetap ditanya sekali, seperti di bawah.
- **App lama: solusi dulu.** Kode dikerjakan seperti biasa. Sesudah merge, layar yang berubah atau baru digambar ulang di Figma (setiap keadaan, terang dan gelap), dan elemen baru (misalnya kolom kode diskon) masuk design system sebagai versi patch berikutnya (`docs/standards/figma-versioning.md`). Request yang hanya memakai elemen lama tidak mengubah design system. Kartu G2 menunjukkan layar dan tambahan design system; pembaruan Figma berjalan di belakang dan tidak menunda merge. Gagal memperbarui Figma tidak membatalkan merge, hanya muncul "Figma not updated, try again".
- **Sekali per app lama**, sesudah "Looks right" di pembagian part: "Keep <project> in Figma?" dengan "Yes, keep it in Figma" dan "Not now". Yes membaca design system dan layar dari aplikasi. Not now meninggalkan tautan "Turn on Figma designs" di tab Parts.
- **Tab Parts** memuat kartu "<project> in Figma · design system vX.Y.Z · N screens" dengan perubahan terakhir dan "Open in Figma ↗". Langkah periksa New request menulis "Figma: Updated after the work" (app lama) atau "Design: Design first" (app baru) beserta layar yang akan digambar.
- **Penampil desain di web (Alvien, 28 Des 2026: "bisa ngga nanti design figmanya cukup dilihat di web aidlc aja tanpa harus membuka figma"; susunan B "Papan semua layar" dipilih dari dua; mockup [penampil-desain.html](mockups/penampil-desain/penampil-desain.html)):** desain dinilai di web dari gambar yang disimpan bersama run, tanpa akun Figma.
  - Kartu persetujuan rencana memuat gambar design system dan setiap layar. "See the design" membuka papan: satu baris per layar, satu kolom per keadaan (With data, Loading, Empty, Error, Old data), terang atau gelap. Gambar di kartu atau di papan membuka layar itu dalam ukuran besar, dengan pilihan keadaan, terang, gelap, atau keduanya berdampingan, dan "Zoom in".
  - Catatan ditulis per layar dan keadaan, ditandai di papan, dan terkirim hanya lewat "Ask for changes". Selama ada catatan yang belum dikirim, baris di bawah tombol setuju mengatakannya.
  - Selama gambarnya belum bisa ditampilkan, rencana dan desain tidak bisa disetujui; kartu menawarkan "Try again". "Open in Figma" hanya tautan tambahan.
- **Lengkap** berarti, diperiksa sebelum diserahkan: setiap layar dalam setiap keadaan, terang dan gelap, warna dan teks hanya dari variabel dan style design system, catatan untuk developer.
- **Cara kerja yang efisien (hasil uji 18 Des 2026, file Figma percobaan di akun tim):** design system dibangun dari token kode (`packages/ui/src/styles/tokens.css`): 18 variabel warna terang dan gelap, 5 radius, 7 style teks, komponen Button, Card, Decision item; semua isian warna terikat ke variabel. Layar app lama disalin dari halaman yang berjalan, cepat dan persis, tetapi hasilnya lapisan mentah (612 frame untuk 118 teks, tanpa komponen), logo bermask hilang, dan lebar frame perlu dibetulkan. Bagian yang berulang lalu dipasang ulang dari komponen: dicoba pada Needs your decision, berhasil terang dan gelap, tetapi butuh beberapa putaran perbaikan. Layar app lama diisi bertahap, hanya yang disentuh request, bukan semuanya sekaligus.
- **Diubah (1.28; Alvien, 23 Des 2026, "ikut saran"):** agent menulis langsung ke Figma memakai akun Figma tim yang login sekali di mesin worker; tidak ada token Figma di database (semula satu token per organisasi lewat integrations, 18 Des 2026). Pertanyaan "Keep <project> in Figma?" tetap ada, karena ada biaya dan tidak semua project butuh Figma.
- Diputuskan (18 Des 2026, dari uji banding): pekerjaan Figma memakai Claude Opus 5.5 (`claude-opus-5-5`) dengan effort high. Uji banding: Opus 5.5 dan Fable 5.2 masing-masing membangun Home v4 terang dan gelap dari design system yang sama, di file Figma "New Order - Figma bake-off". Hasil yang diukur:

  | | Opus 5.5 | Fable 5.2 |
  |---|---|---|
  | Panggilan Figma | 23 (10 perbaikan, 2 skrip gagal) | 13 (4 perbaikan, 0 gagal) |
  | Token agent | sekitar 242 ribu | sekitar 242 ribu |
  | Waktu | 12,8 menit | 12,3 menit |
  | Komponen baru, instance per layar | 65, 359 | 36, 350 |
  | Warna mentah per layar | 8 (biru Running, belum ada token) | 8 (sama) |
  | Cacat yang terlihat di render Figma | kartu bawah terpotong di 900 px (sama dengan mockup) | sama, ditambah ikon navigasi tampil sebagai bentuk penuh dan baris Backend yang terpilih hampir tak terlihat |

  Kualitasnya setara. Fable lebih jarang salah, tapi tokennya sama dan harganya dua kali lipat ($8/$40 lawan $4/$20 per juta token), dan Fable mensyaratkan data disimpan 30 hari. Jadi Opus 5.5. Fable dicoba ulang hanya kalau hasil Opus di pilot kurang.
- Biaya (perkiraan, belum diukur): design system pertama sekitar $2,60 sekali per project, update Figma di app lama sekitar $1 per request, desain dulu di app baru $1 sampai $2 per request. Biaya Figma tanpa batas (1.27) dan tampil sebagai baris sendiri di Spending. Perkiraan biayanya tampil di pertanyaan "Keep <project> in Figma?" sebelum PO menjawab. Lima request Figma pertama di pilot dicatat biaya nyatanya, lalu perkiraan ini diganti angka hasil ukur.
- Sejak 0.89 agent di engine juga memakai Opus 5.5 (bagian 10 poin 3), jadi seluruh AI-DLC memakai satu model.
- Yang ditemukan uji banding untuk design system: warna "running" (biru) belum punya token, dan design system Figma perlu efek bayangan, slot drag-handle dan petunjuk "Enter" di Decision item. Ditambahkan saat design system dibuat.
- Belum dicoba: Code Connect (komponen Figma ke komponen kode).
#### Request baru (modal)

Keputusan pemilik (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/request-baru-modal.png`): request dibuat sesederhana mungkin; pengguna cukup menceritakan yang ingin dibuat. Dibuka dari tombol **+ Request baru** di mana saja sebagai modal di tengah layar (komponen dialog yang ada), tingginya mengikuti isi, dua langkah:

1. **Ceritakan:** project (bawaan: project yang sedang dibuka, dapat diganti), satu kotak teks besar "Apa yang ingin dibuat atau diperbaiki?" untuk diceritakan dengan kata sendiri, dan **lampiran dokumen opsional** (misalnya PRD, spec, atau screenshot). Jenis request tidak ditanyakan; dibaca dari teks dan ditampilkan di langkah 2 (keputusan 29). Teks minimal 20 karakter, dengan petunjuk di bawah kotak. Tidak ada pertanyaan lanjutan di formulir: bila ada yang kurang jelas, agent bertanya lewat kartu pertanyaan agent.
2. **Periksa sebelum kirim:** project, judul, teks request, dan dokumen, masing-masing dapat diubah. Judul diusulkan dari kalimat pertama teks, paling banyak 120 karakter. Baris **Type** menampilkan hasil triage dengan kata awam, "Larger change: plan first" atau "Small change: straight to building"; hanya untuk dibaca, dan ikut berubah saat judul atau teks diubah (keputusan 29). Baris **Who decides** menyebut siapa yang memutuskan. **Diringkas di 1.32 (mockup `docs/aidlc/mockups/teks-ringkas`):** aturan rubrik yang menentukan jenisnya dan nama pemutus cadangan ada di balik tombol ⓘ di baris masing-masing; baris "Read as" dan deretan gate yang akan dilalui dihapus.

**Draf tidak hilang (Alvien, 19 Des 2026: "kalau cancel buat request baru jangan hilang dulu teks nya. simpan dulu kalau misalnya beneran dicancel baru hapus"):** isi modal (project, teks, judul yang diubah, nama lampiran) disimpan sebagai draf di browser pengguna setiap kali berubah, per pengguna dan per project; lampiran dan teks rahasia tidak dikirim ke server sebagai draf. Menutup modal lewat X, Esc, atau klik di luar **tidak** membuang apa pun: modal tertutup dan draf tetap ada. Membuka "+ New request" lagi mengembalikan isinya, dengan satu baris "Draft from 10:42 restored" dan tautan "Clear draft". Tombol **Cancel** saat sudah ada isi meminta konfirmasi: "Discard this request?", dampak "The text you wrote is deleted.", tombol "Keep editing" dan "Discard request" (destruktif); hanya "Discard request" yang menghapus draf. Tanpa isi, Cancel langsung menutup. Draf terhapus sendiri setelah request terkirim, dan kedaluwarsa setelah 7 hari. Lampiran tidak ikut disimpan sebagai berkas; baris draf menyebut "Attach the files again" bila sebelumnya ada lampiran. Lampiran: PDF, Word, Markdown, dan gambar; paling banyak 5 berkas per request, masing-masing paling besar 10 MB (Alvien, 19 Des 2026: "boleh pakai batas"); berkas yang lewat batas ditolak di kolomnya dengan alasan, sebelum dikirim. Isi lampiran adalah masukan tak tepercaya seperti teks request: agent membacanya sebagai data, bukan perintah. Di mode simulasi lampiran hanya disimpan dan tampil di tab Artefak; agent membacanya setelah mesin agent nyata terpasang.

#### Detail run `/aidlc/requests/[id]`

- **Kepala:** ID, judul, project, jalur, risiko, status satu kalimat (lapis L1), verdict terakhir, stepper mini, dan "Menunggu: Approver (Dimas, Sari)".
- **Kartu Keputusan** di atas tab. Orang yang berwenang melihat bukti yang dibutuhkan dan tombol aksi; orang lain melihat siapa yang ditunggu dan sejak kapan. Isinya mengikuti jenis keputusan:
  - G1: Goal Baseline 1 halaman, spec delta, acceptance test, checklist G1, pilihan Setuju, Minta ubah, Tolak.
  - G2: evidence bundle dengan urutan baca tetap (bagian 12.6), checklist G2, pilihan Approve, Minta rework, Tolak; tombol **keputusan berikutnya** untuk Approver yang memutuskan berurutan.
  - Pertanyaan agent: pertanyaan, opsi jawaban, dan default answer untuk pertanyaan tidak memblokir.
  - Run diparkir: kartu kegagalan (bagian 12.0) dan pilihan lanjutkan dengan jawaban, replan manual, ubah tes lewat PR terpisah, atau tutup.
  - **Bahasa awam dulu (Alvien, 17 Des 2026).** Kartu keputusan memakai kata sehari-hari; istilah teknis (G1, G2, Goal Baseline, verdict, CI) tetap ada di glosarium tetapi pindah ke bagian "Detail teknis" atau dalam kurung. Setiap kartu memuat daftar "Yang perlu Anda cek" dan, untuk run diparkir, "Apa akibat tiap pilihan". Teks di layar (Inggris / Indonesia):

    | Kartu | Judul | Tombol |
    | --- | --- | --- |
    | G1 | Check the plan before work starts / Periksa rencana sebelum pekerjaan dimulai | Approve the plan / Setujui rencana · Ask for changes / Minta perubahan · Reject the request / Tolak permintaan |
    | G2 | Check the finished work before it goes into the app / Periksa hasil kerja sebelum masuk ke aplikasi | Approve / Setujui · Ask for a fix / Minta perbaikan (rework) · Reject the work / Tolak hasil kerja (kata dua tombol pertama mengikuti mockup `paralel-per-part/paralel.html`; Alvien, 22 Des 2026: "ikut mockup aja") |
    | Pertanyaan agent | The agent needs your answer to go on / Agent butuh jawaban Anda untuk lanjut | sesuai opsi jawaban |
    | Run diparkir | The work stopped: choose what happens next / Pekerjaan berhenti: pilih langkah berikutnya | Try again / Coba lagi (resume) · Make a new plan / Buat rencana baru (replan) · Close the run / Tutup run |

    Kolom catatan berlabel "Your note" / "Catatan Anda": muncul hanya setelah orang memilih minta perubahan, kembalikan, atau tolak (wajib untuk menolak), dan disimpan di riwayat run dengan nama pemberi keputusan. Label bukti memakai kata awam dengan istilah di dalam kurung, misalnya "Rencana yang disepakati (Goal Baseline)" dan "Pemeriksaan otomatis (CI)".
  - **Susunan kartu yang disederhanakan (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/kartu-keputusan-sederhana.png`).** Judul berupa satu pertanyaan ("Apakah rencana ini sudah benar?", "Apakah hasil kerjanya boleh masuk ke aplikasi?", "Pekerjaan berhenti. Mau dilanjutkan bagaimana?"). Di bawahnya isi yang dinilai, ringkas: G1 menampilkan rencananya sendiri (yang akan dibuat, dianggap selesai kalau, tidak termasuk); G2 menampilkan yang berubah (sebelum dan sesudah bila ada), satu baris "N dari N pemeriksaan lulus" dengan rincian yang bisa dibuka, dan biaya terhadap batas. Run diparkir menampilkan yang terjadi dalam satu kalimat dan pilihan sebagai opsi dengan akibatnya masing-masing. Lalu kotak rekomendasi AI (keputusan 24), lalu tombol.
- **Bahasa awam di seluruh halaman (Alvien, 17 Des 2026; riset `D:/Magang/ai-dlc/reports/Detail run bahasa awam.md`, di luar repo; mockup `.superpowers/scratch/review/detail-run-awam.png`).** Pola pelacak paket: kalimat status, apa berikutnya, sejak kapan, sedikit langkah, detail teknis dilipat paling banyak dua lapis. Istilah teknis (CI, QA, verdict PASS, SHA, diff, log) tidak hilang, tetapi hanya tampil di dalam tab dan tautan "See the ...", dengan pola "kata awam (istilah)". Kalimat lapis awam dibangkitkan dari data yang sama dengan lapis teknis (TR-10), misalnya "12 of 12" dihitung dari daftar pemeriksaan, bukan ditulis agent.
  - **Kepala:** judul, lalu kalimat status dengan subjek orang ("Waiting for you to give final approval." atau "Waiting for Sari to give final approval."), lalu satu kalimat apa yang terjadi berikutnya ("If you approve, the change is added to the app. If you send it back, the AI fixes what you name and you check it again."), lalu sejak kapan, peminta, dan sisa waktu SLA.
  - **Jalur dan risiko dengan arti:** "Full path" tampil "Larger change: a plan was written and approved first", jalur ringan "Small change"; "High risk" tampil "Needs extra care: it touches payment data" (alasan dari path high-risk yang terpicu). Label tanpa arti tidak dipakai.
  - **Stepper mini enam langkah awam** menggantikan "Step 6 of 7": Request, Plan, Plan approval, Build and check, Final approval, Added to the app, masing-masing dengan nama orang atau status di bawahnya ("Rina approved", "Waiting for you"). CI, QA, dan Verified PR menjadi sub-langkah "Build and check" di tab Progres. Di jalur ringan Plan dan Plan approval tampil "Skipped for small changes".
  - **Kartu G2:** bukti ditulis sebagai baris kalimat: Automatic checks ("12 of 12 passed", tautan "See the 12 checks"), Independent review ("An AI that did not write the code checked 4 of 4 goals from the plan"), **Not checked** (hal yang tidak diperiksa, wajib ada; bila tidak ada "Nothing left unchecked"), Cost ("$0.42 of the $1 budget for this request"). Rekomendasi AI diberi gaya berbeda dari bukti (garis putus) dan ditutup "This is a suggestion; the decision is yours." Setiap tombol punya satu kalimat akibat di bawahnya, termasuk sisa kesempatan kembalikan ("2 of 2 send-backs left").
  - **Panel kanan:** People dengan peran berupa kata kerja ("Asked for it", "Approved the plan", "Gives final approval"); **Room left** berisi penghitung "X of Y used" dengan akibat di batas ("At $1 the AI stops and the owner decides."); biaya per langkah dan nama penghitung teknis dilipat di tautan "Cost per step and technical limits"; linimasa "What happened" hanya keputusan manusia dan kejadian penting.
  - Gaya mengikuti live coding view (bagian 12.11) dan keputusan 27: kartu bersudut besar, bayangan tipis, warna polos.
- ~~Empat tab dan panel kanan~~ **Digantikan Detail run v2 dan 0.95 (FR-UI-32): tab Flow, Activity, Files; tanpa panel kanan; Room left di kartu keputusan.** Susunan di bawah ini hanya riwayat, kecuali isi tab Files yang dipakai ulang.
- **Empat tab (riwayat)** (riset UX: enam tab sudah di batas atas). Nama di layar (Alvien, 17 Des 2026): **Summary / Ringkasan, Progress / Progres, Activity / Aktivitas, Files and evidence / File dan bukti** ("Flow" dan "Artifacts" tidak dipakai karena teknis):
  - **Ringkasan:** bahasa awam, apa yang diminta, apa yang sudah dikerjakan, apa buktinya, ringkasan biaya.
  - **Progres (Alur):** stepper sebagai tampilan bawaan; pilihan Jaring (bagian 12.10). Tombol **"Lihat 3D" / "View in 3D"** membuka Kantor 3D (bagian 12.12) untuk run ini hanya bila pengguna memintanya; ditutup kembali ke tampilan sebelumnya.
  - **Aktivitas:** live coding view (bagian 12.11) dan log kejadian dalam satu tab, dengan tombol jeda gulir otomatis.
  - **File dan bukti (Artefak):** request, Goal Baseline, spec, plan, tasks, acceptance test, verdict QA, evidence bundle.
    - **Susunan (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/file-dan-bukti.png`):** daftar di kiri, isi dokumen di kanan, dibaca langsung di halaman (unduhan sebagai tombol). Daftar dalam tiga kelompok sesuai urutan kerja; nama awam di atas, nama file atau istilah teknis kecil (mono) di bawah:
      - **The request:** "What <nama> asked for" (`request.md`).
      - **The plan**, dengan siapa yang menyetujui dan versinya ("Rina approved version 2 · 16 Dec"): "Goal and done-when" (Goal Baseline), "How it will be built" (spec), "Steps the AI followed" (plan dan tasks), "Tests written before the code" (acceptance test, chip Locked). Hanya jalur penuh; jalur ringan menampilkan satu baris "No plan: small change".
      - **The proof:** "Automatic checks" (CI, hasil dan putaran), "What changed" (file berubah, jumlah baris), "Independent review" (verdict QA), "Final approval pack" (evidence bundle, urutan bagian 12.6).
    - **Goal and done-when:** catatan di atas "<nama> approved this version on <waktu>. The work was built and checked against it. It can't change without a new approval."; isi: What it should do, Done when (AC-1 dan seterusnya, masing-masing dengan hasil cek dari review independen), Not included, If the AI is unsure.
    - **What changed:** catatan di atas yang menjawab dua pertanyaan reviewer, apakah tes terkunci berubah dan apakah ada yang di luar rencana (bila ya, catatan menjadi peringatan dan file-nya ditandai). Satu baris per file: path dan jumlah baris (dicatat sistem, bukti) serta satu kalimat penjelasan dari AI dengan label kolom "The AI's note on it · not proof" (bagian 12.0). File yang menyentuh path high-risk disebut di bawah dengan alasannya. Tombol "Open the full diff" membuka diff teknis.
    - Pembanding antarversi rencana ditunda (Alvien, 17 Des 2026).
- **Panel kanan (riwayat, dihapus di Detail run v2):** orang yang terlibat dan perannya, counter batas (CI, Rework, Replan, budget, waktu), biaya per langkah dan total, linimasa singkat.

#### Notifikasi dan bantuan

- Kotak keputusan di aplikasi adalah sumber kebenaran. Email dan Slack (bila diaktifkan) hanya berisi tautan ke kartu Keputusan; keputusan G1 dan G2 tidak diambil dari luar aplikasi agar audit tetap utuh.
- Notifikasi segera hanya untuk hal yang memblokir (keputusan, run diparkir, kill switch); sisanya dikirim sebagai ringkasan sekali sehari pukul 08.00 WIB, tidak dikirim bila tidak ada kabar baru (1.28; Alvien, 23 Des 2026, "ikut saran"). Tidak ada notifikasi untuk aksi sendiri. Preferensi diatur per pengguna.
- **Bantuan muncul saat relevan:** tip kontekstual saat pertama kali bertemu gate atau verdict, tampilan kosong yang menjelaskan langkah berikutnya per peran, dan glosarium (G1, G2, Verified PR, hasil QA, diparkir). Tidak ada tur wajib di awal. Tombol Bantuan berada di tempat yang sama di semua halaman.
- **Susunan panel Bantuan (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/bantuan.png`).** Panel kanan 400 px di atas halaman (halaman tetap terlihat), dibuka dari menu Bantuan di sidebar atau dari tip. Dua tab:
  - **How it works / Cara kerja:** enam langkah yang sama dengan stepper Detail run (bagian 12.5), masing-masing satu kalimat dan siapa yang mengerjakan atau memutuskan; catatan bahwa perubahan kecil melewati rencana dan persetujuannya. Langkah yang menjadi tugas peran pengguna di project yang dibuka disorot ("You, as Tech Lead").
  - **Words we use / Istilah:** glosarium dengan pencarian; kata awam dulu, istilah teknis sebagai label di belakangnya (misalnya "Plan approval" dengan label G1, "Paused" dengan label parked).
  - **Tip kontekstual:** muncul sekali per orang per jenis keputusan, menempel pada kartu, berisi dua kalimat, tombol "Got it" dan "How it works" (membuka panel). Istilah bergaris putus di kartu dapat diklik untuk artinya.
  - Warna polos (keputusan 27).
- **Help v2 (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/help-v2.html` dan `.png`), menggantikan susunan panel di atas:** panel kanan 440 px di atas halaman, dibuka dari menu Help, dari tip, atau dengan tombol **?** di halaman mana pun (bukan saat mengetik di kolom isian).
  - Satu pencarian "What do you need help with?" untuk pertanyaan, langkah, dan istilah sekaligus.
  - Tiga tab: **Questions** (bawaan), **How it works**, **Words**.
  - **Questions:** pertama "On this page: <halaman>" berisi dua sampai tiga pertanyaan untuk halaman yang sedang dibuka (misalnya di kartu persetujuan akhir: What am I deciding here?, What if I'm not sure?, What happens after I approve?), dibuka di tempat dengan jawaban dua sampai tiga kalimat; lalu "Often asked": cara meminta perubahan, kenapa request berhenti, cara membatalkan rilis, biaya AI dan siapa yang menghentikannya, siapa boleh memutuskan apa.
  - **Dibuat lengkap untuk orang awam (Alvien, 31 Des 2026: "dibuat selengkap dan semudah mungkin untuk orang awam pahami"):** tab How it works menjadi **Guides** (Panduan): 13 panduan langkah demi langkah menurut yang ingin dilakukan orang, dalam lima kelompok (mulai di sini, request dan keputusan, project dan orang, rilis dan GitHub, keamanan dan kendali). Panduan untuk halaman yang sedang dibuka tampil paling atas dan sudah terbuka; delapan langkah request menjadi satu panduan, "The way of every request". Tiap panduan menyebut siapa yang boleh, hal yang perlu diketahui, dan tautan ke halamannya. **Questions** punya pertanyaan untuk setiap halaman, termasuk halaman project dan halaman Admin, serta sepuluh pertanyaan yang sering ditanyakan. **Words** dikelompokkan: dasar, persetujuan, kode dan rilis, keamanan, tim AI. Nama tombol dan menu ditebalkan dan diambil dari katalog, jadi selalu sama dengan yang tertulis di layar. Isinya di `i18n/help-text.ts`, hanya dimuat saat Bantuan dibuka. Satu jawaban paling panjang 160 karakter (Q48 semula 150).
  - **Latihan (Alvien, 31 Des 2026: "layarnya mengarahkan sendiri tutorialnya dari awal gimana, terus mencet apa, masukin apa sampai prosesnya selesai"; contoh yang disetujui: `.superpowers/scratch/review/latihan/`):** tab keempat, **Training** (Latihan), dan hanya di sini: tidak ada kartu saat pertama masuk dan tidak ada tombol melayang. Enam latihan pendek: meminta perubahan (12 langkah), membuat project baru (13), menambah anggota (13), membagi bagian aplikasi (17), mengatur project (10), mengecek keamanan (11). Tiga yang tentang anggota, bagian, dan pengaturan ditambahkan Alvien di hari yang sama ("buatin yang lengkap sampai penambahan anggota, pembagian bagian, dan pengaturan"). Layar digelapkan kecuali kontrol yang sedang dibahas, catatan di sebelahnya menyebut apa yang ditekan atau diisi, dan latihan maju sendiri begitu hal itu benar-benar dilakukan. Bisa dijalani dengan keyboard saja, dan bisa dilanjutkan dari langkah terakhir (disimpan di browser orang itu).
    - Layarnya layar asli di alamat sendiri (`/aidlc/training/<latihan>`), isinya project contoh yang hidup di halaman itu saja. Tidak ada agent yang bekerja, tidak ada token, tidak ada panggilan ke server, dan tidak ada yang tersimpan. Ini satu-satunya simulasi yang boleh, karena gunanya mengajari cara memakai New Order (Alvien: "simulasi untuk proses develop new order tidak boleh, tapi kalau untuk ngasih tau orang lain cara penggunaan new order baru boleh").
  - **Show me:** jawaban yang menyebut kontrol di halaman punya tautan "Show me" yang menyorot kontrol aslinya dengan catatan singkat bertahap ("1 of 3 · Approve", Next); Esc menutupnya. Kontrol yang tidak ada di halaman itu tidak ditawarkan.
  - **How it works:** delapan langkah (bagian 12.5) dengan satu kalimat dan siapa yang mengerjakan atau memutuskan sebagai titik dan teks; langkah milik peran pengguna ditebalkan ("You, as Admin"; "Product Owner, or you as Admin").
  - **Words:** kata awam dulu, istilah teknis abu-abu di belakangnya ("Release approval · G3", "Paused · parked").
  - Kaki panel: "Press ? on any page to open Help" dan "Still stuck? Ask your Admin". Tanpa badge, tanpa tur wajib; tip kontekstual tetap seperti di atas.

#### Halaman masuk

Keputusan pemilik (Alvien, 17 Des 2026, mockup bergerak `.superpowers/scratch/review/login-animasi.html`): halaman masuk punya tampilan New Order sendiri, bukan tampilan bawaan starter kit (tanpa ilustrasi pemandangan, tanpa teks edisi starter kit).

- **Kiri, panel cerita gelap:** logo New Order; kalimat "Agents do the work. You make the call."; satu kalimat penjelas ("Each request is planned, built and checked by agents. Nothing reaches the app until a person on your team approves it."); alur Plan, Build, Check, lalu sel "You decide" berbentuk logo v2 (kotak dengan titik keputusan, keputusan 33 butir 7).
- **Animasi panel:** latar grid kotak bersudut bulat yang tipis, mengikuti bentuk logo v2 (0.71; sebelumnya sarang heksagon). Satu run contoh berputar sekitar 10 detik: tahap menyala bergantian dengan teks status di bawahnya, titik "You decide" berdenyut, lalu titiknya terlubangi seperti logo dan satu sel latar menjadi sel tertata; sel tertata terkumpul sedikit demi sedikit. Beberapa sel berkedip sebagai agent yang bekerja. Saat kursor di atas panel, sel di sekitar kursor menyala dan membesar sebagai satu area, paling kuat di dekat kursor; yang menyala hanya tepi kotak, bagian dalam tetap gelap. Dengan gerak dikurangi, panel diam pada keadaan akhir.
- **Kanan:** formulir masuk saja di latar polos, tanpa gerak; aturan formulir tetap (satu kolom email, username atau NIP dengan penanda format, kata sandi, percayai perangkat, lupa kata sandi, langkah kode). **Tanpa "Continue with Google" dan "Continue with Apple"** (Alvien, 18 Des 2026): akun hanya dibuat Admin lewat People and access ("Invite a person"), dan orang masuk dengan email atau username dan kata sandinya. Di New Order Google dan Apple tidak dikonfigurasi (tanpa `GOOGLE_*`/`APPLE_*`, `OAUTH_MOCK` mati di setup lokal), sehingga tombolnya tidak tampil di halaman masuk maupun di Security (sambungkan akun). Kode OAuth starter kit tetap ada dan tetap dites di E2E dengan mock-nya sendiri.

#### Area admin

**Grup Admin di sidebar, empat menu (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/menu-lima.png`).** Sepuluh halaman di bawah digabung menjadi empat menu dengan tab, masing-masing dengan keterangan kecil di bawah namanya. Rute tetap seperti tabel; tab hanya menyatukan tampilannya. Hanya tampil bagi yang berhak.

| Menu | Tab | Halaman di tabel |
| --- | --- | --- |
| Insights ("Is the AI helping, what it costs") | Results, Spending | `/aidlc/admin/metrics`, `/aidlc/admin/costs` |
| Audit ("Who decided what, and when") | Run decisions, App activity | `/aidlc/admin/audit`, `/audit` |
| People and access ("Who can see and do what") | Users, Roles | `/users`, `/roles` |
| Settings ("Ground rules, kill switch") | Ground rules, AI helpers, Practice data; Kill switch sebagai kartu paling atas | `/aidlc/admin/policy`, `/aidlc/admin/agents`, `/aidlc/admin/simulation`, `/aidlc/admin/kill-switch` |

Banner merah kill switch di bar atas tetap tampil untuk semua orang saat aktif. Pengaturan per project (SLA, path high-risk) tetap di tab Pengaturan project.

**Bahasa awam di area admin (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/area-admin.png`).** Admin bukan selalu orang teknis, jadi teksnya mengikuti aturan bahasa awam Detail run:

- **Settings, kartu Kill switch** paling atas: status dalam kalimat ("Kill switch: off. The AI is working normally."), akibatnya ("Turning it on stops all AI work in every project right away. Finished work is kept, and people can still see everything."), tombol merah **Stop all AI work** dengan konfirmasi dan alasan. Istilah "Kill switch" tetap dipakai.
- **Settings, tab Ground rules**: setiap aturan satu kalimat "kalau ... maka ..." dengan nilainya di samping, dalam dua kartu. Gaya keputusan 33 (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/ground-rules-results.png` dan `.html`): kartu kill switch berupa kalimat status dengan titik hijau dan tombol merah lembut "Stop all AI work" (konfirmasi); dua kartu putih "When to stop and ask a person" dan "How careful to be"; nilai dalam kotak isian lembut di kanan; area sensitif sebagai daftar teks bertitik dengan nama folder abu-abu, tanpa chip; kaki formulir "N change(s) not saved yet", Discard changes, Save settings.
  - "When to stop and ask a person": tes otomatis gagal, AI boleh mencoba memperbaiki 2 kali; reviewer AI menemukan masalah, 2 kali; perbaikan terus gagal, AI boleh memikirkan ulang rencana 1 kali (hanya perubahan besar); paling banyak $1 per request dan $10 per hari **per project** (1.20; Alvien, 21 Des 2026: "perproject aja"; tampilan organisasi menjumlahkan batas tiap project, hari dihitung Asia/Jakarta, batas hanya status).
  - "How careful to be": perubahan dianggap kecil bila paling banyak 3 file dan 100 baris (ditandai "We will adjust this after watching real requests"); "Areas that always get a plan and a security check" dengan nama area, bukan folder (Sign-in, Payments, Database changes, Deployment setup, Outside packages; nama folder tampil saat kursor diarahkan); "If a person does not answer in time" 24 jam, lalu Admin aplikasi (keputusan 31), lalu 24 jam lagi. Angka ini bawaan untuk project baru, project yang sudah ada tidak berubah; area sensitif tampil enam baris, yang keenam pengaturan AI project (`.aidlc/project.json`), selalu dijaga (1.28; Alvien, 23 Des 2026, "ikut saran").
  - Di mode simulasi: "You are in practice mode with made-up data, so these rules can only be viewed here."
- **Insights, tab Results**: lima metrik keputusan menjadi lima pertanyaan, angka ditulis "X of Y" bukan persen: "How many requests made it into the app?" (VDR), "What did each finished change cost?" (CVD, "Counts failed tries too"), "Does the AI get it right every time?" (pass^3, "Same request run 3 times, all passed"), "Did the AI reviewer miss a problem?" (False PASS QA, "A person checked its approvals"), "How much of a person's time did each change take?" (menit manusia). Kode metrik hanya di tooltip. Target bagian 11.1 tampil di panel "Goals of the trial" di bawah tabel, dengan angka rentang itu dan statusnya; yang masih [TBD] tertulis "Goal not set yet" (1.34, bagian 18.8). Tabel per project: made it into the app, cost each, person time each, "Where requests wait longest". Label "Practice data" di mode simulasi. Gaya keputusan 33 (mockup yang sama): lima kartu angka, ikon di samping pertanyaan; label practice data berupa teks oranye, bukan badge; tabel "By project" dengan bilah "Where requests wait longest". **Kejujuran angka (1.19; design, 21 Des 2026, menjalankan aturan Alvien "semua aktif saja jangan ada simulasi"):** waktu orang diukur sebagai lama menunggu orang, bukan lama orang bekerja, jadi pertanyaan kelima berbunyi "How long did each change wait on people?" dan keterangannya "Waiting on people, per finished change" (bukan "Reading plans and approving" seperti di mockup) sampai mesin mencatat waktu kerja; data Live dan Practice tidak pernah digabung dalam satu angka: segmen Live / Practice (Recorded ikut Practice), bawaan Live bila rentang berisi run live, dan Practice selalu berlabel "Practice data, made-up numbers"; bila dibatasi 2.000 request terakhir, halaman menulis "Based on the latest 2,000 requests". Rentang waktu memakai segmen Last 7 / 30 / 90 days seperti Home (mockup Home rapi 1.15 dan susunan seragam 1.16), bukan dropdown mockup lama.
- **People and access** (`/users`, `/roles`; Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/people-and-access.png` dan `.html`, gaya keputusan 33, tiga peran keputusan 31). Tab **Users**: tabel server orang (avatar inisial, nama, email), kolom Admin, "Projects and role" (project dan perannya, Product Owner atau Member), status sebagai teks berwarna (Active, Turned off), sign-in terakhir, Edit; mematikan akun di menu ⋯ dengan konfirmasi dan Undo; tombol sekunder "Invite a person" (alur undangan starter kit). Tab **Roles**: matriks hanya baca "Who can do what" tiga kolom (Admin "The whole app", Product Owner "Their own projects", Member "Projects they are in"), baris aksi berbahasa awam (See every request and how it was built; Ask for a change; Approve the plan; Give the final approval; Manage members and project settings; Stop AI work in one project; Stop all AI work, change ground rules and AI helpers; Decide after a deadline passes), lalu dua aturan: "People decide, never the AI." (pengirim memutuskan request sendiri kecuali izinnya dimatikan; Product Owner atau Admin boleh memutuskan request siapa pun) dan "Every project needs a Product Owner." Isi matriks mengikuti aturan 1.18 dan 0.78, bukan mockup 17 Des: persetujuan rencana dan akhir juga milik Product Owner, dan Member untuk request sendiri selama diizinkan; syarat 2 Admin sudah dihapus (diluruskan 23 Des 2026). Tab Roles ini berada di `/aidlc/admin/roles`, karena peran Admin tidak memegang `role.view`; `/roles` tetap layar izin teknis untuk Superadmin. Hak per peran tidak bisa diubah; layar izin teknis starter kit tetap ada untuk Superadmin. **Project di formulir orang baru (1.41; Alvien, 30 Des 2026):** di bawah sakelar Admin ada pilihan "Project" (bawaan "Not in a project yet"), dan setelah project dipilih, perannya: Member (bawaan) atau Product Owner. Akun dibuat dulu, lalu orangnya masuk project itu; bila project menolak, akun tetap ada dan pesannya menyebut tab Members. Pilihan ini hilang saat Admin dinyalakan, karena Admin sudah punya semua project. Orang tanpa project tertulis "Not in a project yet" di kartu namanya, bukan "No role".
- **Settings, tab AI helpers** (`/aidlc/admin/agents`; Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/settings-ai-helpers.png` dan `.html`, gaya keputusan 33). Kartu Kill switch tetap paling atas.
  - "The AI team" ("Who works on a request, what each one may touch, and which model it thinks with. The AI picks no one itself: the rules decide."): enam agent bagian 4.5.1 sebagai kartu dua kolom: singkatan berwarna, nama jabatan, kerjanya dalam satu kalimat awam, "Joins" (kapan dipanggil), "Can change" (akses repo), "Thinks with" (model dan effort), Edit. Tiga agent inti bertulisan "Always on"; tiga agent bersyarat bertanda teks abu-abu "Trying out" (keputusan 26) dengan sakelar (disetujui Alvien, 17 Des 2026; mesin perlu aturan: agent yang dimatikan tidak dipanggil).
  - "Extra helpers for one project" dihapus (Alvien, 19 Des 2026: "full stack itu software engineer nya jadi database dan devops juga dikerjain sama dia", dan "jumlah meja sesuaikan dengan agent yang sudah kita setujui yaitu ada 8"): tidak ada agent tambahan; tab ini menampilkan enam agent saja (1.06).
  - "The tools behind the AI": alat coding AI dan versinya, tempat cek berjalan, jumlah skill yang diizinkan; hanya baca.
  - Di mode simulasi seluruh tab hanya baca.
- **Insights, tab Spending** (`/aidlc/admin/costs`; Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/insights-spending.png` dan `.html`, gaya keputusan 33). Subjudul: "What the AI costs, where the money goes, and how close we are to the limits." Pilihan project berupa segmen (All projects dan tiap project), rentang waktu, Export CSV.
  - Empat kartu angka: "Spent today" ("$X of $Y", jumlah batas harian tiap project (1.20), "The daily limits of all projects added up. $Z left", dengan bilah; keputusan 20); "Spent in the last 30 days" dengan perubahan terhadap 30 hari sebelumnya; "Cost of each finished change" (CVD, "Counts the tries that didn't make it too"; kode hanya di tooltip); "Spent on work that didn't make it" (jumlah dan persen dari total: request yang ditolak atau berhenti).
  - Grafik "Spending per day" dengan garis putus-putus batas $10; hari yang menyentuh batas diberi warna peringatan dan kalimat akibatnya di bawah grafik ("On 4 Dec spending reached the limit and the AI paused until midnight. 1 request waited.").
  - "Where the money goes": total periode dipecah per langkah agent (Writing the plan, Building the change, Fixing failed tests, Independent review, Security check), dengan peran agent di bawahnya; komponen `BreakdownCard`. Butuh biaya per agent dari kontrak log kejadian v3 (bagian 4.5.3); sebelum itu tersedia, kartu ini menampilkan tampilan kosong yang menjelaskan alasannya.
  - Tabel server "Cost per request": Request (#nomor, judul, project), What happened (teks berwarna: Added to the app, In progress, Rejected by a person, "Paused at its $1 limit, waiting for a person"), biaya terhadap batas $1 dengan bilah (warna peringatan bila menyentuh batas), Tries, Most spent on (langkah termahal), View. Biaya percobaan gagal ikut dihitung (TR-06).
- **Audit, tab Run decisions** (`/aidlc/admin/audit`; Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/audit-run-decisions.png` dan `.html`). Tab App activity tetap halaman `/audit` starter kit. Subjudul: "Every decision a person took on the AI's work: who, when, on which version, and why. Records can't be changed." Tombol Export CSV.
- **Audit, tab App activity** (`/audit` starter kit; Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/app-activity.png` dan `.html`, gaya keputusan 33): activity log dan sign-in log starter kit dalam satu tab dengan segmen **Changes / Sign-ins**; alamat halaman tetap. Subjudul "Every change to the app's data and every sign-in, kept for 365 days." (nilai bawaan `AUDIT_RETENTION_DAYS`). Changes: kolom When, Who, What they did, What changed, On (data yang sama dengan sekarang, judul kolom awam); klik baris membuka panel samping before/after. Sign-ins: hasil sign-in sebagai teks berwarna dengan titik, bukan chip (Signed in, Waiting for one-time code, Sign-in failed, Signed out), cara sign-in, perangkat dan alamat; nama sign-in mono. Filter, Views, Columns, Export CSV dan rentang waktu tetap.
  - Empat kartu angka (30 hari terakhir): "Decisions taken" dengan perubahan terhadap 30 hari sebelumnya; "Approved without a comment" ("X of Y", "A sign of quick clicking, not a rule broken", sinyal rubber-stamp bagian 6, diagnostik saja); "Went against the AI's suggestion" ("X of Y" dari keputusan yang punya saran); "Taken by an Admin after the deadline".
  - Grafik "Decisions per week" (bertumpuk per jenis keputusan: Plan approval, Final approval, Question, Paused; minggu yang disorot diberi keterangan jumlahnya) dan daftar "Who decided most" (nama, peran, jumlah, bilah).
  - Tabel server "All decisions": When, Request (#nomor, judul, project), Decision (jenis, teks dengan titik warna), Outcome (Approved, Sent back, Rejected, Answered, "Chose: try again"; teks berwarna), Who (avatar inisial, nama, peran; eskalasi ditulis "Admin, on behalf after 24 h"), Reason (kata-kata orangnya; kosong ditulis "No comment given" dengan kalimat kecil "Approved quickly, without a reason"), AI suggestion (Followed, Went against, No suggestion; dari `followed_recommendation`, bagian 12.13), lalu View. Cari, Filters (project, jenis keputusan, hasil, orang, tanggal), Views, Columns, paging. Keputusan yang baru tercatat masuk di baris teratas dengan "Just now".
  - Klik baris membuka panel samping (hanya baca): judul sebagai kalimat ("Dimas approved #104 and it was added to the app"), alasan dengan kata-kata orangnya, "What was in front of him" (hasil cek otomatis, review independen, biaya, saran AI, versi yang diputuskan, "Waited for a decision" terhadap SLA), linimasa singkat di sekitar keputusan (titik terisi = keputusan orang, titik kosong = kejadian sistem), tombol "Open the request" dan "Copy link".

| Rute | Halaman | Isi utama | Sumber |
| --- | --- | --- | --- |
| `/users` | Pengguna | Semua pengguna organisasi; keanggotaan dan peran per project diatur di tab Anggota project | Starterkit (ada) |
| `/roles` | Peran dan izin | Matriks permission termasuk modul `aidlc` | Starterkit (ada) |
| `/audit` | Activity log dan sign-in log | Semua perubahan data dan login | Starterkit (ada) |
| `/aidlc/admin/policy` | Kebijakan | Rubrik triage, batas per run (CI, rework, replan, `--max-turns`, `--max-budget-usd`, timeout), SLA gate | Baru |
| `/aidlc/admin/agents` | Agent dan model | Model dan effort per role, skill dan tool yang diizinkan, versi Claude Code dan action. Tanpa agent tambahan (1.01): enam agent tetap (1.06) | Baru |
| `/aidlc/admin/metrics` | Metrik | 5 metrik keputusan dengan ambang, diagnostik, jaring gabungan titik macet (bagian 12.10.3), status lapis bukti L1-L4, per project dan gabungan | Baru (pindah dari area kerja) |
| `/aidlc/admin/costs` | Biaya | Biaya per run, per verified delivery (CVD), per periode, sisa anggaran | Baru |
| `/aidlc/admin/audit` | Audit run | Semua keputusan manusia (siapa, kapan, gate, keputusan, alasan) dan kejadian Orchestrator per run | Baru |
| `/aidlc/admin/kill-switch` | Kill switch | Status, tombol hentikan semua run aktif dengan konfirmasi dan alasan | Baru |
| `/aidlc/admin/simulation` | Pengaturan simulasi | Reset data, kecepatan simulasi, skenario gagal yang bisa dipicu (CI gagal 2x, QA FAIL 3x, QA INCONCLUSIVE, QA BLOCKED, G1 timeout) | Baru, khusus mode simulasi |

Di mode simulasi, halaman admin baru cukup tampil baca (read-only) kecuali Pengaturan simulasi dan Kill switch.

G3 masuk cakupan sejak 0.50: keputusan G3 tampil di Decisions dan kartu keputusan seperti G1 dan G2 (bagian 12.13), dengan alamat staging yang bisa dibuka; Detail run menampilkan langkah Test server, Release approval, dan Live, serta tombol "Roll back" sesudah live. Rute terpisah `/g3` dan `/release` tidak dibuat.

### 12.5 Stepper alur di detail run

Stepper adalah tampilan bawaan tab Alur, karena riset UX menunjukkan orang awam lebih mudah memahami checklist langkah daripada graf.

Jalur penuh: Request, Triage, System Analyst (dan Solution Architect bila perlu), G1, UI/UX Designer (bila ada task tampilan), Software Engineer, CI, Security Engineer (bila dipicu), QA Engineer, Verified PR, G2, Merge.
Jalur ringan: Request, Triage, Software Engineer, CI, QA Engineer, Verified PR, G2, Merge. Langkah System Analyst dan G1 tampil sebagai "dilewati (jalur ringan)".

Langkah di atas dikelompokkan dalam delapan langkah awam yang sama dengan stepper mini di kepala Detail run (0.50): Request (Request, Triage), Plan (Planner), Plan approval (G1), Build and check (Builder, CI, QA, Verified PR), Final approval (G2, Merge), Test server (staging dan cek kesehatan), Release approval (G3), Live (production, cek kesehatan, atau rollback). Proyek tanpa deploy berhenti di Final approval dengan keterangan. Tab Progres menampilkan enam langkah ini dengan langkah teknisnya sebagai sub-langkah yang bisa dibuka.

**Detail run v2: lebih sedikit teks, lebih bergerak (Alvien, 18 Des 2026; mockup `.superpowers/scratch/review/detail-run-v2/run-detail-v2.html`):**

- **Tombol kembali** di bawah bar atas, di pojok kiri atas isi halaman: "← Back to Requests" (atau Projects, Decisions, sesuai asal), membuka daftar itu dengan tampilan terakhirnya (Alvien, 18 Des 2026: "tombol backnya dibawah aja"). Bar atas tetap diawali tombol sembunyikan sidebar sebelum judul.
- **Empat kartu ringkasan** di atas: Steps done (cincin progres dan "4 of 9"), Time so far, Spent (terhadap batas per run), Checks. Angka menghitung naik saat data pertama tampil (bagian 12.8).
- **Flow, tampilan Stepper:** satu baris per langkah dengan garis pemisah tipis; ikon langkah di jalur vertikal yang terisi hijau sampai langkah berjalan; nama langkah pendek (Request, Triage, Plan, Plan approval, Build, Checks, QA, Final approval, Added to the app); di kanan satu label hasil ("Approved", "4 tests · $0.65"), avatar pelaku, dan lama langkah. Kalimat penjelasan pindah ke tooltip. Langkah berjalan: latar tray, cincin berdenyut di ikonnya, nama file yang sedang dikerjakan tanpa efek ketik, waktu berjalan, dan "See the work →". Langkah belum mulai hanya nama dan ikon garis putus.
- **Activity:** satu baris pendek per kejadian (judul tebal, pelaku, biaya), titik berwarna peran di jalur vertikal, sumber sebagai ikon kecil (sistem, penjelasan agent, keputusan) dengan keterangan di kaki kartu; klik baris membuka detail dan tautan dokumen. Keputusan berwarna hasilnya. Kejadian baru masuk dengan kilatan singkat, tidak diputar ulang saat refetch. "Demo costs" menjadi penanda kecil di kepala halaman. **Kata di log (1.32):** judul dan kalimat yang ditulis mesin tampil dengan kata awam dalam bahasa pengguna, juga dalam bahasa Inggris ("CI green" menjadi "Automatic checks passed"). Yang tersimpan di log dan audit tetap teks Inggris aslinya; bila judulnya ditampilkan dengan kata lain, judul aslinya dapat dibuka lewat "Show original". Tulisan orang dan agent tampil apa adanya.
- **Files dan Room left kembali (Alvien, 19 Des 2026, "lanjutkan" atas saran design):** di bawah kartu keputusan ada tiga tab: Flow, Activity, **Files**. Tab Files memakai susunan mockup `.superpowers/scratch/review/file-dan-bukti.png` (daftar dokumen dalam tiga kelompok The request / The plan / The proof di kiri, isi dibaca langsung di kanan, unduh sebagai tombol), dengan gaya v2. Panel kanan lama tidak kembali: sisa jatah percobaan menjadi satu baris kecil di kartu keputusan, "Room left: 1 of 2 test fixes · 2 of 2 send-backs · 1 of 1 re-plan", dan baris yang habis berwarna peringatan dengan akibatnya. Run tanpa kartu keputusan menampilkan baris itu di bawah empat kartu ringkasan.
- Gerak hanya dari token; gerak dikurangi: tanpa gerak, nilai langsung tampil.


Setiap langkah menampilkan: pihak (Manusia, Agent, Sistem), status, waktu, artefak yang dihasilkan. Loop retry, rework, dan replan tampil sebagai counter di langkah terkait, misalnya "CI 2/2", "Rework 1/2", "Replan 0/1".

### 12.6 Evidence bundle di G2 (urutan baca tetap)

1. Goal Baseline (atau ringkasan request untuk jalur ringan).
2. Hasil CI: lint, build, tes, dengan jumlah putaran.
3. Acceptance test: daftar, status, dan penanda bahwa tes terkunci tidak berubah.
4. Diff terhadap baseline: file yang berubah, tes yang berubah.
5. Verdict QA dan temuan per acceptance criteria.
6. Status kontrol keamanan: agent tanpa token write, konfigurasi dari base branch, kill switch tidak aktif.
7. Biaya dan durasi run.
8. Komentar AI (ditampilkan terakhir, bisa dilipat).

Tombol Approve aktif hanya bila CI hijau, verdict PASS, dan orang aktif adalah pengirim request atau Product Owner/Admin project.

### 12.7 State antarmuka

- Setiap region data punya lima state (loading, empty, error, stale, data) sesuai `docs/standards/ui-standard.md` §3.
- **Katalog tampilan kosong, loading, dan gangguan (Alvien, 17 Des 2026, mockup bergerak `.superpowers/scratch/review/tampilan-kosong.html`, gambar `tampilan-kosong.png`).** Lima belas keadaan dalam empat kelompok; setiap keadaan punya ilustrasi kecil bergerak yang menceritakan kejadiannya (diam bila gerak dikurangi), judul, satu kalimat, dan bila ada jalan keluar satu tombol. Aturan teks: tanpa istilah teknis (G1, G2, CI, QA, PASS, run, parked), selalu bilang kapan isinya muncul, gangguan bilang apa yang terjadi dan apa yang tersimpan. Teks lama di kode yang diganti tercantum di mockup (baris "Replaces").
  - **Belum ada isi:** No projects yet (kunjungan pertama, tombol How it works membuka panel Bantuan); Nothing waits for you (Product Owner, "You also get a bell alert."); Nothing to approve (Tech Lead); No request of yours is open (Member, tombol + New request); kolom papan "Nothing here now"; No members yet (syarat 1 Product Owner, tombol + Add member).
  - **Sedang dimuat:** bentuk baris daftar dan bentuk Detail run (kepala, stepper, kartu keputusan, panel kanan), tampil setelah 150 ms; pindah halaman menyimpan baris lama di bawah garis sibuk; pencarian tanpa hasil "No request matches your search" dengan Clear filters (kata yang dicari tidak diulang).
  - **Ada gangguan:** "Couldn't reach the server" dengan Try again; data lama tetap tampil dengan "Showing what we had at <jam>" dan Refresh now; "Live updates paused" di Aktivitas dan See the work dengan hitung mundur sambung ulang, langkah yang sudah tampil tetap di tempatnya.
  - **Pemberitahuan dan jalan buntu:** "This request isn't here" (kalimat sama untuk yang tidak ada dan yang bukan milik project pengguna); jendela di bawah 1280 px (strip di atas isi, tidak menutupi); banner kill switch dengan siapa, jam, alasan, dan bahwa pekerjaan yang sudah selesai tersimpan.
- Lima status run, masing-masing dengan label teks (tidak hanya warna): agent bekerja, menunggu manusia, diparkir, terverifikasi atau merged, ditolak. Warna diambil dari token kit; status diparkir perlu warna sendiri yang dibedakan dari menunggu manusia.
- Mode terang dan gelap, lebar 1440 dan lebar minimum desktop wajib dicek sebelum dinyatakan jadi. Lebar 390 tidak dicek untuk fitur AI-DLC (perangkat hanya desktop, bagian 12.1).

### 12.8 Micro-interaction

Setiap gerak menceritakan kejadian nyata di log run (`docs/working-agreement.md`), memakai token motion kit, dan menghormati `prefers-reduced-motion`:

- Counter retry atau rework berdenyut saat bertambah.
- Kartu run berpindah kolom di papan pipeline saat tahapnya berubah, termasuk ke kolom Diparkir.
- Item baru di Inbox berkedip sekali saat gate mulai menunggu.
- Chip jalur di langkah periksa Request baru berganti (Ringan atau Penuh) saat hasil triage berubah.
- Di mode jaring, partikel bergerak di garis saat artefak diserahkan, dan simpul manusia berdenyut saat gilirannya tiba.

**Data masuk bergerak (Alvien, 18 Des 2026):** di semua halaman AI-DLC yang menampilkan angka dan kartu (Beranda, Decisions, Requests, Projects, Insights, area admin), data yang tampil pertama kali saat halaman dibuka tidak muncul diam:
- Setiap angka (KPI, jumlah, biaya, persen) menghitung naik dari 0 ke nilainya (`NumberTween`, `--dur-tween`), dengan format akhir yang sama (`format.ts`).
- Kartu dan baris KPI muncul berurutan (`Stagger`, 35 ms per item, paling banyak 8; daftar lebih dari 20 baris tanpa stagger, AGENTS §8).
- Bar dan grafik tumbuh dari dasar, garis ditarik (`--dur-draw`), cincin progres terisi.
- Hanya sekali per pembukaan halaman. Refetch dan pembaruan live tidak mengulang animasi masuk; angka yang berubah bergerak dari nilai lama ke nilai baru, dan baris baru berkedip sekali.
- HTML dari server tetap berisi angka sebenarnya (aturan tanpa kedip dan pembaca layar); hitungan berjalan sesudah hydration.
- `prefers-reduced-motion`: tanpa hitungan dan tanpa geser, angka langsung tampil dengan fade.

### 12.9 Perubahan dari implementasi awal (`apps/web/src/features/aidlc/`)

Implementasi awal (commit `17bbe75`) mengikuti board V4. Selisih yang perlu disesuaikan:

| Area | Implementasi awal (`model.ts`) | Target PRD |
| --- | --- | --- |
| Agent | Intake, Analyst, Design, Coding FE + Coding BE paralel, Reviewer+QA, Release, SRE | Planner, Builder (satu penulis), QA Evaluator, plus Orchestrator (sistem) |
| Penulis kode | Dua Coding Agent paralel | Satu Builder |
| Jalur | Satu jalur; risiko hanya menentukan G3 | Jalur ringan dan penuh dari triage |
| Triage | Regex kata kunci di `classify()` | Rubrik tertulis; regex boleh dipakai untuk simulasi asal alasannya tampil |
| Gate | G1, G2, G3 oleh satu orang (`ME`, Developer) | G1 Owner, G2 Approver bukan pemicu; G3 Product Owner atau Admin (0.50, bagian 8.6) |
| Tahapan | `staging`, `g3`, `canary`, `healthy`, `rollback` | Sejak 0.50: `merged`, `staging`, `g3-waiting`, `releasing`, `live`, `rolled-back`; canary tetap tidak ada |
| Recovery | Rework otomatis maks 2 | Retry CI maks 2, rework maks 2, replan 1, lalu parkir |
| Verdict QA | Lolos atau gagal | PASS, FAIL, INCONCLUSIVE, BLOCKED |
| Timeout gate | Tidak ada | G1 timeout diparkir, G2 timeout dieskalasi |
| Pertanyaan | Grooming dengan opsi | Memblokir: `needs_input`; tidak memblokir: default answer tercatat |
| Metrik | Tidak ada | 5 metrik keputusan di Overview |
| Keamanan | Teks informatif | Status kontrol per run di evidence bundle |
| Peran | Satu orang memegang semua gate dan admin | Owner, Approver, Admin terpisah (bagian 12.2, 12.3) |
| Halaman | Overview, Inbox, Requests, G1, G2, G3, Release | Peta halaman bagian 12.4, termasuk area admin |

**Teks ringkas dan mode terang (Alvien, 19 Des 2026: "audit semua UI dashboard cek halaman halaman yang terlalu banyak teks menumpuk. setelah itu kamu perbaiki UI pada saat mode terang supaya lebih proporsional seperti contoh yang gua kirim, nanti yang bisa diubah aksen warnanya aja, kalau warna latarnya tetap"; saran dipindah ke tombol "i" dan istilah teknis diganti kata biasa disetujui "oke ikut saran lo dua-duanya"; mockup disetujui "oke").** Mockup acuan: `.superpowers/scratch/review/teks-ringkas/teks-ringkas.html` (kiri kondisi lama, kanan yang dibangun).

- **Tiga pola untuk setiap layar `/aidlc`:** (1) teks panjang dipotong: teks permintaan di kartu keputusan dua baris dengan "Show more", aturan Settings sekitar 70 karakter; (2) kalimat aturan dan penjelasan yang sama di setiap kunjungan pindah ke tombol "i" (tetap bisa dibaca lewat kursor, Tab, atau sentuh); (3) pengulangan dihapus: satu ide sekali per layar.
- **Kartu keputusan akhir:** hasil cek satu baris ("All 5 passed"), tanpa daftar "X: passed" lagi; "AI suggests: <pilihan>" satu baris, alasannya, "still read what changed", catatan pencatatan keputusan, dan nomor change/versi di tombol "i"; catatan "(optional)" di label, bukan placeholder panjang.
- **Kartu pekerjaan berhenti:** kejadian dan "Nothing went into the app; the work is kept" satu kalimat; baris Now dihapus; deskripsi hanya untuk pilihan yang dipilih, pilihan lain cukup judulnya.
- **New request langkah 2:** tiga baris ringkas: Type ("Larger change: plan first" atau "Small change: straight to building"), Part of the app, Who decides; alasan pembacaan jenis dan bagian di tombol "i". Kalimat aturan `run.ts` tidak lagi tampil mentah; ditulis ulang tanpa istilah teknis.
- **Settings project:** pembuka (pakai aturan project, kosong = ikut organisasi, berlaku untuk request baru, versi kebijakan) di satu tombol "i"; deskripsi panel yang mengulang judul dihapus; aturan dipendekkan ("Waits longer: goes to an Admin. Twice as long: pauses.", "Reached: you get a warning, the work goes on.", "Always planned first. One per line."). Kalimat batas biaya per request yang lama ("the AI stops") salah sejak 0.64 dan diganti.
- **Layar lain mengikuti pola yang sama tanpa mockup terpisah:** peringatan "belum ada Product Owner" sekali (di header project, satu kalimat dengan tautan tambah); Home saat kosong satu kalimat "Nothing waits for you." dan baris catatan yang mengulang judul kartu dihapus; panel meja mode jaring (hint See the work dihapus, aturan percobaan di tooltip, Recent activity terlipat) dan tampilan Security ("How this review works" di tombol "i"); baris Now di Kantor 3D dihapus karena judul panggung sudah mengatakannya; legenda dan hint Activity di tombol legenda; jawaban Help di atas 150 karakter dipendekkan dan dua pasang jawaban kembar digabung; teks yang tidak pernah tampil (`tip.*`, `help.def.*`) dihapus.
- **Istilah teknis di layar diganti kata biasa** (teks produk, bahasa Inggris dan Indonesia): G1 = Plan approval, G2 = Final approval, Goal Baseline = the agreed plan, Verified PR = checked change, CI = automatic checks, full/light path = larger change: plan first / small change: straight to building. Hash commit dan nomor versi hanya di tombol "i" dan Technical details. Nama teknis tetap dipakai di kode, API, log, dan dokumen ini. **Satu kata untuk satu hal (1.33, sesudah cek browser 28 Des 2026):** permintaan ke AI selalu "request" dalam bahasa Indonesia; langkah pertama "Triage"; tombol ke pekerjaan agent "See the work" / "Lihat pekerjaannya"; request yang berhenti "Paused" / "Diparkir"; perubahan yang selesai "Added to the app" / "Masuk ke aplikasi", bukan "Merged"; pemeriksaan otomatis "Checks" / "Pengecekan", bukan "CI" (nama teknisnya hanya di daftar bukti, dalam kurung); penilaian QA "QA's result" / "hasil QA", bukan "verdict"; keputusan yang menunggu bernama sama di Home, Decisions, lonceng, dan kepala halaman request: "Plan approval", "Final approval", "Release approval", "Question from the AI", "Paused". Dijaga tes `i18n/plain-gates.test.ts`.
- **Mode terang mengikuti referensi (`ref1.jpeg`):** latar halaman abu terang, kartu putih membulat dengan bayangan lembut, tombol utama kapsul hitam, kontrol sekunder kapsul putih bergaris. Latar tetap; hanya aksen yang bisa diganti. Aksen default biru (warna "sedang bekerja" di mode jaring; dipilih Design karena Alvien tidak memilih lain). Warna datar, tanpa gradien, tanpa badge; mode gelap tidak berubah.
- **Diterima bila:** setiap layar di mockup sama berdampingan dengan dev (terang dan gelap, 1440), tidak ada G1, G2, Goal Baseline, Verified PR, atau CI di teks layar `/aidlc` (dicek dengan tes katalog teks), dan setiap tombol "i" bisa dibuka dengan keyboard.

### 12.10 Mode jaring (tampilan kedua)

**Keputusan (16 Des 2026, diperbarui):** stepper adalah tampilan bawaan tab Alur (bagian 12.5). **Mode jaring 2D** menjadi tampilan kedua untuk melihat serah terima dan loop, dan visual ilustrasi utama dibanding Kantor 3D yang opsional dan ditunda (bagian 12.12).

Alasan: mode jaring menunjukkan serah terima artefak dan loop retry lebih jelas daripada 3D, ringan di desktop biasa, mudah diakses keyboard dan screen reader, dan tidak butuh library atau aset baru.

#### 12.10.1 Bentuk: meja kerja yang melebar ke samping

**Keputusan 22, revisi 19 Des 2026 (Alvien: "bikin lebih bagus itu jaringnya", "tampilan mode jaringnya kaku banget", "jangan diberi inisial gitu. ganti icon aja", "kurang rapih jaringnya", tentang busur kembali "malah melengkung sendiri dan jadi garis tambahan kesannya jadi ga rapi"; disetujui "oke lanjut"). Menggantikan bentuk meja di bawah. Mockup acuan: `.superpowers/scratch/review/jaring-v3/jaring-v3.html` (terang dan gelap lewat `#dark`).**

- **Tepat 6 simpul agent (1.06; semula 8; mockup enam lingkaran `.superpowers/scratch/review/jaring-enam/jaring6.html`, 1.07)**, satu per peran yang disetujui (keputusan 26), tanpa slot agent tambahan (1.01) dan tanpa label AI. Setiap agent adalah lingkaran berwarna peran dengan **ikon perannya** dari `icons.ts` (System Analyst dokumen, Solution Architect lapisan, UI/UX Designer pena, Software Engineer `</>`, Security Engineer perisai, QA Engineer daftar centang), tanpa inisial. Nama jabatan dan satu baris status di bawah lingkaran.
- **Tata letak rapi:** simetris terhadap garis tengah, jarak kolom sama, mengalir kiri ke kanan: Product Owner; System Analyst, Solution Architect; UI/UX Designer; Software Engineer; gerbang Automatic checks; Security Engineer, QA Engineer; Admin. Semua lingkaran sama besar kecuali agent yang sedang bekerja; simpul tidak bergerak naik-turun. Garis lengkung menyambung tepat ke tepi lingkaran.
- **Orang dan sistem bukan meja:** Product Owner dan Admin tampil sebagai lingkaran abu dengan ikon orang (Product Owner) atau perisai persetujuan (Admin) beserta nama orangnya. Automatic checks adalah gerbang belah ketupat kecil di jalur keluar Software Engineer dengan hasilnya ("1 of 12 failed"). Verified PR tidak lagi punya simpul sendiri.
- **Status:** lingkaran bercincin hijau = selesai, cincin abu = belum mulai, abu bergaris putus-putus = tidak ditugaskan. Agent yang bekerja lebih besar, dengan cincin biru berputar, pendar lembut, dan bilah tugas bergaris yang bergerak.
- **Gerak menceritakan kejadian:** garis yang sudah dilewati padat, yang belum putus-putus tipis, yang sedang dilalui biru dengan titik berjalan. **Dikembalikan karena pemeriksaan gagal tidak memakai garis tambahan:** garis lurus Software Engineer ke gerbang berubah kuning, titiknya berjalan balik ke Software Engineer, dan di bawah gerbang tertulis "Sent back to fix · 1 of 2". Dengan reduced motion semua diam.
- Klik simpul tetap membuka panel kanan dan See the work seperti sebelumnya. Warna datar, tanpa gradien, tanpa badge.
- **Bila mockup bentrok dengan aturan, ikut aturan (Alvien, 23 Des 2026: "Ikut aturan"):** (1) latar polos, tanpa titik atau bar bergaris dari gradasi; (2) tanpa "1 of 12 failed" di bawah gerbang karena datanya tidak ada; (3) tanpa baris Now dan tanpa legenda di dalam kartu (0.57); (4) jarak kolom rata; (5) saat QA mengembalikan pekerjaan, garis gerbang ke QA ikut kuning.
- **Ikon agent tebal dan timbul (Alvien, 19 Des 2026: "iconnya masih tipis biasa aja, bikin lebih timbul dan tebal lagi dong. begitu juga untuk halaman yang lain yang serupa", lalu "lingkarannya gausah setimbul itu, cukup iconnya aja"; disetujui "cocok"):** ikon peran digambar dengan garis 2,3 (bukan 1,5) dan bayangan pendek di bawah ikon saja (`drop-shadow` 1,5 px padat plus 2 px lembut), sehingga ikon tampak timbul; lingkarannya tetap warna datar tanpa kilau atau bayangan tepi. Agent yang tidak ditugaskan tanpa bayangan. Berlaku juga untuk ikon peran di rel peran tampilan Stepper (sekarang garis 2), satu-satunya tempat lain ikon peran dipakai.

**Keputusan 22 (Alvien, 17 Des 2026, direvisi hari yang sama setelah meninjau mockup):** mode jaring digambar sebagai **meja kerja** (kartu dengan ikon, nama jabatan, dan satu baris status) yang **melebar dari kiri ke kanan seperti kerucut dilihat dari samping**. Tidak ada judul kolom. Orchestrator **tidak ditampilkan**: perannya membagi tugas dan mengatur serah terima tetap berjalan di belakang.

```
 Product Owner ─┬─ Business Analyst ──┬─ UI/UX Designer ─────────┬─ Software Engineer ──── CI (sistem)
                ├─ System Analyst ────┤                          │                           ┆
                └─ [Solution Architect]┴─ QA Automation Engineer ─┘                         [Security Engineer]
                                                                                             ┆
                                                                                           QA Engineer
                                                                                             ┆
                                                                                           Verified PR (hasil)
                                                                                             ┆
                                                                                           Tech Lead (G2)
 [ ] = meja tidak ditugaskan di run ini (contoh)    ┆ = langkah yang belum terjadi
```

- **Kolom tersambung langsung.** Setiap meja yang ditugaskan tersambung dengan garis lengkung ke meja yang ditugaskan di kolom berikutnya: Product Owner ke analis (Business Analyst, System Analyst, Solution Architect), analis ke persiapan (UI/UX Designer, QA Automation Engineer), persiapan ke pelaksana, pelaksana ke CI. Di kolom verifikasi, CI, Security Engineer, QA Engineer, Verified PR, dan Tech Lead (G2) tersambung berurutan dari atas ke bawah, mengikuti urutan alur. Tidak ada garis yang melintang di bawah meja dan tidak ada simpul Orchestrator; serah terima tetap diatur sistem di belakang.
- **Hanya yang ditugaskan yang tersambung.** Meja yang tidak ditugaskan di run ini digambar redup dengan garis putus-putus, label teks "Tidak ditugaskan", dan tanpa garis. Tidak ditugaskan berarti tidak dipanggil dan tidak memakan biaya (keputusan 13).
- **Satu sorotan.** Serah terima yang sedang berlangsung berwarna aksen dengan titik yang bergerak di garisnya; yang sudah lewat abu-abu; yang belum terjadi putus-putus tipis.
- **Kalimat "Sekarang"** di atas jaring menjelaskan posisi run dalam satu kalimat, misalnya "Perbaikan dari Software Engineer diteruskan ke CI. Percobaan CI 1 dari 2."
- **Kejadian oleh sistem tetap terlihat.** Karena Orchestrator tidak tampil, keputusan yang diambil sistem (memarkir run, memindah jalur ringan ke penuh, batas biaya tercapai, kill switch) ditulis di status meja yang terdampak dan di panel Aktivitas dengan pelaku "oleh sistem". Baris keterangan di bawah jaring menyebut "Serah terima diatur otomatis oleh sistem" dan jumlah run di Rak parkir.
- **Panel kanan** menampilkan meja yang dipilih: status, yang sedang dikerjakan, menerima dari dan menyerahkan ke siapa, biaya run terhadap batas, aktivitas terakhir, dan tombol "Intip pekerjaan" yang membuka live coding view (bagian 12.11).
- **Keterangan arti tanda** satu baris di bawah jaring: Selesai, Bekerja, Menunggu, Tidak ditugaskan.
- Posisi meja tetap (tidak berpindah antar run), sehingga pengguna cukup menghafal tata letaknya sekali. Run paralel di project yang sama (E5.7) menambah meja pelaksana bernomor run.
- Acuan tampilan lama: mockup 17 Des 2026 (tema gelap, latar bertitik halus, kartu dengan ikon berwarna, sorotan biru, pendar pada meja yang bekerja), disimpan di `.superpowers/scratch/jaring/` (di luar git). Warna dan gerak di implementasi tetap memakai token kit (`AGENTS.md` §6 dan §8).

**Mode jaring v2 (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/jaring-delapan-peran.png`; digantikan mode jaring v3 dan enam agent 1.06, dibiarkan sebagai riwayat):** menggantikan acuan tampilan lama di atas, yang masih memakai peran sebelum keputusan 26 dan tombol bergradasi.

- **Lima kolom, meja sesuai bagian 12.10.1:** Product Owner (orang); Business Analyst, System Analyst, Solution Architect; UI/UX Designer, QA Automation Engineer; Software Engineer saja (tanpa slot agent tambahan sejak 1.01); lalu kolom pemeriksaan dari atas ke bawah: Automatic checks (CI, sistem), Security Engineer, QA Engineer, Verified PR (hasil), Tech Lead dengan nama orangnya (persetujuan akhir).
- **Kartu meja:** ikon peran, label jenis kecil di pojok (Person, AI, System, Result), nama jabatan, dan satu baris status singkat ("Done · plan v2", "Working · task 3 of 4", "1 of 12 failed", "Not assigned"). Teks tidak boleh terpotong di lebar 1440.
- **Tinggi jaring** mengikuti panel kanan, sehingga tidak ada ruang kosong di bawah jaring; baris keterangan arti tanda berada di dasar kartu jaring.
- **Busur kembali:** saat pemeriksaan gagal, busur berwarna aksen dari Automatic checks kembali ke Software Engineer dengan titik bergerak dan label "Sent back · round 1 of 2".
- **Klik meja membuka panel kanan, bukan live coding view.** Meja yang diklik disorot; jaring tetap terlihat. Panel kanan (sekitar 284 px) berisi: nama jabatan, label jenis dan status; satu kalimat yang sedang dikerjakan; Got from, Hands to, Tries (penghitung dengan akibatnya, misalnya "Check rounds 1 of 2 used. At 2, the work stops and Rina decides."), Cost so far; Recent activity (tiga kejadian terakhir); lalu tombol **See the work** dengan keterangan "Its steps, files and terminal, as they happen", yang membuka live coding view (bagian 12.11). Klik meja lain mengganti isi panel; tombol tutup mengosongkan pilihan.
- Meja tidak ditugaskan, klik garis, dan penanda giliran tetap seperti bagian 12.10.2; isinya tampil di panel kanan yang sama.
- Teks di layar bahasa Inggris dengan terjemahan Indonesia di lapisan bahasa; warna polos (keputusan 27).

#### 12.10.2 Elemen

| Elemen | Arti |
| --- | --- |
| Simpul (meja) | Pihak sesuai bagian 12.10.1. Meja manusia, agent, dan sistem (CI) dibedakan dengan ikon dan label teks. Orchestrator tidak punya meja |
| Meja "Tidak ditugaskan" | Peran yang tidak dipanggil di run ini: redup, garis putus-putus, label "Tidak ditugaskan", tanpa garis. Klik menampilkan penjelasan singkat (kapan peran ini dipanggil), bukan live coding view |
| Garis | Garis lengkung dari meja ke meja di kolom berikutnya, diatur sistem; klik menampilkan artefak yang diserahkan (`goal-baseline.md`, diff, `qa-verdict.md`, evidence bundle) |
| Partikel bergerak | Artefak yang sedang berpindah; muncul hanya saat ada kejadian di log |
| Warna simpul | Lima status (bagian 12.7), selalu disertai label teks |
| Busur loop | Bolak-balik Builder dan CI atau Builder dan QA, dengan counter ("CI 1/2", "Rework 1/2") |
| Simpul redup | Pihak yang tidak terlibat di run ini, misalnya System Analyst dan G1 di jalur ringan, berlabel "dilewati" |
| Penanda giliran | Simpul manusia yang ditunggu berdenyut dan menampilkan "Giliran Anda" dengan tombol ke halaman keputusan |
| Klik simpul | Menyorot meja dan membuka panel kanan berisi ringkasan meja itu; tombol **See the work** di panel membuka live coding view pihak tersebut (bagian 12.11) |
| Klik garis | Menampilkan artefak yang diserahkan, versinya, dan waktunya |

#### 12.10.3 Dua varian

| Varian | Lokasi | Menjawab |
| --- | --- | --- |
| **Jaring per run** (live) | Detail run, tab Alur, dengan pilihan tampilan **Stepper / Jaring**. Versi kecil di Beranda dihapus sejak Home v4 (Alvien, 19 Des 2026, "lanjutkan"); jaring lengkap tetap di Detail run dan jaring gabungan di Insights | "Run ini sedang di mana, lewat siapa saja, dan menunggu siapa" |
| **Jaring gabungan** (semua run dalam satu periode) | Halaman Metrik | "Di mana pekerjaan paling sering macet": tebal garis menunjukkan frekuensi serah terima, busur tebal Builder dan CI berarti banyak retry, garis tebal ke Rak parkir berarti banyak eskalasi |

Run yang difokuskan di Beranda dipilih dengan urutan urgensi yang sama dengan bagian 12.12.5: run yang menunggu keputusan peran aktif lebih dulu, lalu run high-risk yang berjalan, lalu run aktif terbaru. Pengguna dapat memilih run lain.

#### 12.10.4 Batasan teknis

- Digambar dengan SVG dan komponen kit, dengan sekitar 12 meja berposisi tetap dalam 4 kolom tanpa judul. Tidak perlu library graf baru (`AGENTS.md` §5).
- Animasi partikel dan denyut memakai token motion kit dan berhenti pada `prefers-reduced-motion` (status tetap terbaca dari warna dan label).
- Setiap simpul dan garis dapat difokus dengan keyboard dan punya nama yang terbaca screen reader, misalnya "Software Engineer, sedang bekerja, CI 1 dari 2" atau "Solution Architect, tidak ditugaskan".
- Di lebar minimum desktop, jaring per run diperkecil dengan label disingkat; tanpa scroll horizontal halaman.
- Semua yang tampil di jaring juga ada di stepper dan Log (TR-01).

### 12.11 Live coding view

**Nama di layar (Alvien, 17 Des 2026):** tombol dan tautan yang membukanya bertuliskan **"Intip pekerjaan"** (Inggris: "See the work"), bukan "live coding", supaya tidak terlalu teknis. "Live coding view" tetap dipakai sebagai nama di dokumen ini dan di kode.

Tombol **See the work** di panel kanan mode jaring (klik meja dulu, bagian 12.10), tab Aktivitas di Detail run, atau agent di Kantor 3D bila dibangun, membuka **live coding view**: tampilan bergaya editor kode yang memperlihatkan pekerjaan agent sedetail mungkin, ibarat menonton orang melakukan live coding. Panel bisa dibesarkan menjadi layar penuh. Di Kantor 3D, live coding view tampil di monitor agent lewat kamera POV, bukan sebagai panel layar penuh (bagian 12.12.7).

**Istilah (Alvien, 17 Des 2026):** agent menjalankan perintah di **headless terminal**, yaitu terminal tanpa tampilan dan tanpa orang yang mengetik. Live coding view adalah jendela untuk menonton headless terminal itu beserta editor dan langkah kerja. Di dokumen dan kode namanya "live coding view (headless terminal)"; di layar tombolnya tetap "Intip pekerjaan", dan istilah headless terminal hanya muncul di detail teknis.

**Susunan layar (Alvien, 17 Des 2026):** dari atas ke bawah: (1) tahap run, berupa stepper seluruh pipeline dengan tahap aktif disorot; (2) kolom kiri berisi daftar langkah dari `tasks.md` (selesai, sedang, berikutnya) lalu pohon file di bawahnya; (3) di tengah editor dan terminal **berdampingan**, terminal lebih lebar dan setinggi kolom (Alvien, 17 Des 2026: terminal dibesarkan, huruf sekitar 13,5 px, tombol Full screen); (4) status bar di bagian bawah. Untuk QA Evaluator kolom kiri menjadi daftar kriteria dan tengahnya bukti serta verdict per kriteria. Isi tiap area mengikuti tabel di bawah.

**Bahasa desain (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/intip-pekerjaan.png`):** kartu mengambang bersudut besar dengan bayangan tipis di atas latar polos; tahap run sebagai rel berbentuk pil; langkah sebagai linimasa vertikal dengan titik berdenyut pada langkah aktif; status run sebagai dock mengambang (tanpa penggeser putar ulang, lihat kurasi di bawah) di bawah. Header semua peran sama: avatar peran (warna polos per peran), nama jabatan, penanda Live, satu kalimat yang sedang dikerjakan, tombol "Summary only" dan tutup. Warna polos, tanpa gradasi (keputusan 27).

Tata letak live coding view (Builder):

| Area | Isi |
| --- | --- |
| Pohon file | File yang disentuh run ini, ditandai: dibaca, diubah, dibuat; file tes terkunci diberi ikon gembok |
| Editor | File yang sedang diubah, dengan kursor dan perubahan yang muncul baris demi baris; baris tambah dan hapus diberi warna diff |
| Terminal | Perintah yang dijalankan agent (install, build, tes) dan outputnya |
| Pikiran kerja | Langkah yang sedang dikerjakan dalam bahasa awam, diambil dari task di `tasks.md` (misalnya "Task 2 dari 4: tambah validasi email") |
| Status bar | Percobaan tes (misalnya "Tests 1 of 2 tries"), durasi, biaya berjalan |

Stasiun lain memakai tata letak yang sama dengan isi berbeda:

| Agent atau stasiun | Isi live coding view |
| --- | --- |
| Planner (System Analyst), Solution Architect, UI/UX Designer | Tampilan dokumen: tengah berupa dokumen yang dirender rapi (Goal Baseline, kebutuhan, spec, catatan review, spesifikasi layar) dengan bagian yang sedang ditulis disorot; kiri langkah dan daftar dokumen; kanan "yang sedang dibaca" (request, lampiran, file yang ada) dan pertanyaan ke peminta |
| Security Engineer | Kiri langkah dan alasan review dipanggil (path sensitif yang tersentuh); tengah diff dengan temuan ditempel di baris yang bermasalah, berbahasa biasa dengan saran perbaikan; kanan daftar temuan per tingkat dan akibatnya (mockup `.superpowers/scratch/review/intip-security-qa.png`) |
| Mesin uji | Terminal penuh: lint, build, tes, dengan tes gagal disorot dan putaran ke berapa |
| QA Evaluator | Daftar acceptance criteria di kiri dengan status per tujuan dan bagian "Not checked"; di kanan bukti untuk tujuan yang sedang dinilai (hasil tes terkunci, kode yang mengerjakannya, contoh keluaran, tangkapan layar) dan verdict yang terisi satu per satu (mockup yang sama) |

Ketentuan:

- Default yang dibuka adalah **live coding view**. Tersedia tombol **Ringkasan** untuk pengguna awam yang hanya ingin satu kalimat status.
- **Kejujuran tampilan:** agent tidak mengetik huruf per huruf; ia menulis lewat langkah edit (satu edit bisa beberapa baris sekaligus). Efek "mengetik" di editor adalah animasi dari edit yang benar-benar terjadi, dengan urutan dan isi yang sama, tanpa keterangan di layar (dihapus atas permintaan Alvien, 30 Des 2026). **Huruf per huruf (1.37; Alvien, 29 Des 2026):** baris yang ditambah muncul seperti diketik, dari atas ke bawah, dengan satu kursor di baris yang sedang diketik; baris yang dihapus langsung tampil dicoret. Lajunya paling lambat 90 huruf per detik dan naik sendiri bila tulisan agent datang lebih cepat, sehingga yang sudah ditulis agent tampil paling lama sekitar 1 detik kemudian; perubahan yang sudah selesai dan baru dibuka diketik dalam paling lama 1,6 detik. Yang sudah pernah dilihat tidak diketik ulang (file yang sedang ditulis saat halaman dibuka, tab yang dibuka lagi, dan perubahan akhirnya setelah langkah selesai). Perintah dan keluaran di Terminal langsung tampil. Kecepatan animasi tetap, tanpa pengatur (kurasi 17 Des 2026); tombol "Replay" di dock hanya memutar ulang kemunculan baris file yang terbuka.
- Akses: live coding view memperlihatkan kode, jadi hanya pengguna yang berhak melihat repo pilot yang boleh membukanya (anggota project itu saja: Admin, Product Owner, Member; (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`)).
- Panel hanya untuk melihat. Penonton tidak bisa mengetik atau mengarahkan agent; intervensi hanya lewat gate, halaman run diparkir, dan kill switch (Admin).
- **Mode simulasi:** isi live view dibangkitkan dari data simulasi (diturunkan dari teks request, seperti `model.ts` sekarang) dan berlabel "Simulasi, bukan kode sungguhan".
- **PoC nyata:** isi live view dibaca dari log di luar proses agent (log Actions dan proxy, bagian 9 SEC-10), bukan dari agent langsung. Secret, token, dan data pribadi disensor sebelum tampil (NFR-02). Ada jeda wajar antara kejadian dan tampilan; panel menampilkan waktu kejadian terakhir.
- Live coding view adalah fitur 2D dan tidak bergantung pada Kantor 3D.

**Tampilan v2 (Alvien, 18 Des 2026, mockup `.superpowers/scratch/review/see-the-work-v2/see-the-work-v2.html`):** se-estetis dan sedinamis mungkin, tidak kaku dan tidak kotak.

- **Jalur peran:** semua peran run berupa lingkaran yang tersambung satu garis, berurutan dari System Analyst sampai QA Engineer, nama dan status singkat di bawahnya ("Plan written", "12 tests locked", "Not needed", "Next"). Isi lingkaran adalah ikon peran, bukan inisial: dokumen (System Analyst), lapisan (Solution Architect), pena (UI/UX Designer), `</>` (Software Engineer), perisai (Security), daftar cek (QA Engineer).
- **Gerak ikon:** peran yang sedang bekerja bergerak terus (kurung membuka-menutup, gelembung naik, garis pindai, dan seterusnya) dan dikelilingi cincin progres langkahnya ("Task 3 of 5"), dengan titik kecil berjalan di garis menuju lingkaran itu; peran selesai bergerak sekali saat dibuka dan lagi saat disorot, dengan centang hijau; peran berikutnya polos; peran yang dilewati lingkaran putus-putus kecil. Avatar di kepala memakai ikon yang sama dan ikut bergerak.
- **Bentuk:** sudut sangat bulat (sheet dan panel), langkah kerja berupa timeline titik, file aktif dan dock berbentuk pil, baris diff berupa pita bulat dengan warna lembut dan baris hapus dicoret.
- **Editor dan terminal, satu panel seperti VS Code (Alvien, 18 Des 2026, menggantikan palet Rosé Pine; mockup `see-the-work-v3.html` di folder yang sama):** editor di atas dan terminal di bawah dalam satu panel gelap yang **tetap gelap di tema terang maupun gelap**, dipisah garis 1 px; kepala "TERMINAL" huruf kapital kecil dengan garis tipis; tiap perintah satu baris dipisah garis tipis dengan titik status dan durasinya. Warna teks **neon** bergaya tema VS Code SynthWave '84: kata kunci pink, nama fungsi cyan, string hijau mint, komentar abu miring; kata kunci, fungsi, string, prompt, dan titik status berpendar tipis (bayangan teks, bukan gradien). Diff selebar editor dengan tanda `+`/`−` di kiri, latar hijau atau merah tipis, baris hapus dicoret. Warna panel dan teks masuk sebagai token design system (`--code-*`), tidak ditulis di layar; kontras teks utama terhadap latar panel minimal 4,5:1.
- **Bagian atas dipadatkan (1.17; Alvien, 21 Des 2026: "bisa ga bagian atasnya dibuat lebih kecil lagi supaya headless terminalnya bisa lebih luas", lalu "oke setuju"; mockup `see-the-work-v4.html` di folder yang sama, menggantikan bagian atas v3):** judul, rel agent, info run (mulai, durasi, biaya, jatah perbaikan), Summary only, dan tombol tutup; **tombol Replay dihapus** (Alvien, 21 Des 2026: "hilangkan aja tombol replay di halaman headless itu keknya kurang berguna"; animasi baris tetap jalan sekali saat file dibuka) berada dalam satu baris setinggi 52 px; editor dan terminal naik sekitar 120 px dan terminal mendapat porsi tinggi lebih besar dari editor. Rel memakai enam agent (1.06), lingkaran 28 px, agent yang bekerja 34 px dengan cincin biru, tanpa teks di bawah lingkaran. **Nama agent saat disorot atau dipilih:** kursor di lingkaran, fokus keyboard (Tab), atau klik menampilkan label "<nama agent> · <status>" di bawah lingkaran, di atas panel editor; klik lagi melepas pilihan. **Judul panjang:** satu baris dengan elipsis, judul lengkap muncul saat disorot; judul memakai sisa ruang baris, info run tidak pernah turun baris; di 1280 rel dipersempit agar judul mendapat minimal 240 px.
- **Lebih bersih dan lebih terang (1.40; Alvien, 30 Des 2026: "buat lebih bersih dan lebih terang di mode gelap", "warnanya latar nya jangan catpuccin nanti terang sendiri di antara layar gelap"; menggantikan warna SynthWave '84):** latar panel memakai abu kartu tema gelap, sehingga menyatu dengan layar di sekitarnya; yang terang adalah teks dan warna aksennya. Tanpa pendar. Baris yang berubah ditandai garis tipis di tepi kiri di atas latar yang samar. Di Terminal, kata pertama tiap kegiatan berwarna menurut jenisnya: menulis hijau, membaca dan mencari biru, berpikir dan berbicara pink, menyerahkan jawaban kuning. Jawaban yang panjang (4 baris atau lebih) terlipat dan dibuka dengan satu klik. Keterangan "What the agent does, as it does it" dan "Commands the system ran on this change" di kepala Terminal dihapus (Alvien, 30 Des 2026). Tab file punya titik warna menurut jenis filenya. Rujukan: Warp (perintah dan hasilnya sebagai satu blok), Charm (warna yang ceria di terminal). Hanya deretan tab yang bergeser ke samping, dengan penggeser tipis.
- **Ukuran Perubahan dan Terminal bisa diatur (1.37; Alvien, 29 Des 2026: "ukuran antara change dan terminalnya gua mau bisa diatur"):** garis di antara keduanya punya pegangan yang digeser naik atau turun; masing-masing mendapat 20 sampai 80 persen tinggi panel, mulai dari 45 banding 55. Dengan keyboard: Tab ke garis, lalu panah atas dan bawah, Home, atau End. Klik dua kali mengembalikan ukuran awal. Pilihan diingat di browser itu untuk semua request.
- Elemen muncul berurutan saat dibuka; dengan `prefers-reduced-motion` semua gerak mati dan isi langsung tampil.
- Gaya ini berlaku untuk semua tampilan See the work: Software Engineer, dokumen analis, Security, terminal penuh CI, dan QA Evaluator.
- Di See the work jalur peran **menggantikan** stepper tahap (Request sampai Added to the app); stepper tahap tetap di halaman run. Saat run menunggu gerbang (G1 atau G2) atau diparkir, kepala menyebutnya ("Waiting for final approval", "Stopped here") dan lingkaran peran tempat run berhenti diam tanpa gerak.

**Isi kode nyata (Alvien, 18 Des 2026: agent Haikal sudah jadi, dikerjakan tim web):**

- Engine (`apps/engine/src/engine.ts`, tempat event `edit` dibuat sesudah gerbang) menambahkan field opsional `patch` pada setiap event `edit`: unified diff file itu dari `git diff --no-color <base>..HEAD -- <file>`, tanpa folder `.aidlc/`. Field tambahan opsional di event (jsonb), tanpa migrasi; versi skema event naik dan pembaca lama mengabaikannya.
- Batas: 4.000 karakter per file (lebih dari itu dipotong dengan baris "cut at 4,000 characters, the full change is in the branch"), dan file biner atau terkunci tidak membawa patch. Patch disaring dengan penyensor log yang sama (`packages/shared/src/log-redact.ts`: secret, token, `otpauth://`, `secret=`) sebelum masuk event.
- Editor di live coding view menampilkan patch itu: baris tambah dan hapus dengan warna diff, nomor baris dari hunk, dan efek "muncul baris demi baris" yang berlabel kecil "animation of a real edit". Tanpa patch (event lama atau file biner) editor menampilkan "This change has no line view." dan tetap menampilkan nama file.
- Run Practice memakai patch contoh berlabel "Practice". Kode tidak pernah dikarang untuk run nyata. (Mode Practice dihapus di 1.25, keputusan 34.)
- Akses tetap `aidlc.view`; patch tidak pernah masuk log akses, aliran SSE (yang hanya membawa id dan seq), atau activity log.
- **Isi dokumen agent analis (18 Des 2026):** pengecualian dari aturan "tanpa folder `.aidlc/`" hanya untuk dokumen milik peran itu di folder run-nya (goal-baseline, spec, plan, requirements, architecture-review, design): event `edit`-nya membawa field opsional `doc`, teks utuh dokumen sesudah gerbang, disensor, dibatasi 8.000 karakter. File `.aidlc/` lain dan kode tidak pernah. Web merender markdown sebagai teks React (judul, daftar, paragraf), tidak pernah HTML, menampilkan versi terbaru dan menyorot bagian yang berubah dari versi sebelumnya. Kolom "What it is reading" hanya berisi teks request dan pertanyaan ke peminta yang ada di run.
- **Temuan Security (18 Des 2026):** event Security membawa field opsional `findings` (tingkat, judul, file bila ada, saran), disensor, judul paling panjang 200 karakter, saran 600, paling banyak 20 temuan. Tanpa nomor baris (skema jawaban agent tidak memuatnya); kartu temuan diletakkan di atas diff file-nya, temuan tanpa file hanya di kolom kanan.
**Working now, serah terima, dan kurasi (Alvien, 17 Des 2026, mockup `.superpowers/scratch/review/see-the-work.png` dan `.html`, gaya keputusan 33):**
- **Strip Working now dihapus (Alvien, 29 Des 2026):** daftar agent yang sedang bekerja di atas layar tidak ada lagi, supaya terminal lebih lega; di tampilan dokumen terminal mendapat setengah tinggi. Agent di request lain dibuka dari request-nya sendiri.
- **Serah terima:** saat agent selesai, layar ikut request-nya ke agent berikutnya. Kartu kecil menampilkan "System Analyst → Software Engineer", kalimat "System Analyst finished the plan. Software Engineer starts now.", hitung mundur 3 detik, dan tombol "Stay on System Analyst". Bila berikutnya menunggu orang (gate), layar tidak pindah dan kalimatnya "Waiting for <nama> to approve the plan".
- **Dibuang agar tidak kebanyakan fitur:** penggeser putar ulang dan "Back to live", Skill di status bar, pengatur kecepatan animasi (keterangan "animation of real edits" tetap), file yang hanya dibaca di pohon file (yang tampil hanya diubah, dibuat, dan terkunci), nama request di header.
- **UI/UX Designer** memakai tampilan dokumen: kiri langkah dan daftar dokumen; tengah spesifikasi layar yang sedang ditulis, bagian aktif disorot dengan kursor, bagian yang belum ditulis abu; kanan yang sedang dibaca dan pertanyaan ke peminta; status bar hanya waktu dan biaya. Agent tidak menggambar di kanvas, jadi proses yang ditonton adalah tulisan. **Hasil visual (Alvien, 17 Des 2026):** setelah selesai, muncul tab **Sketch** berisi sketsa kasar layar (wireframe hitam putih yang dibuat agent sebagai HTML sederhana, ditampilkan sebagai gambar) dengan label "Rough sketch by the AI. The final look follows the app's design system." Butuh kontrak agent: UI/UX Designer menghasilkan file sketsa sebagai artefak (Haikal); sampai ada, tab Sketch tidak tampil.

### 12.12 Kantor 3D (dibangun paling akhir)

**Status: dibangun, paling akhir (Alvien, 17 Des 2026; sebelumnya ditunda sejak 16 Des 2026).** Visual utama tetap mode jaring (bagian 12.10); Kantor 3D adalah tampilan tambahan dan dikerjakan setelah semua halaman lain di bagian 12.4, termasuk area admin (keputusan 8). **3D tidak pernah tampil atau dimuat dengan sendirinya (Alvien, 17 Des 2026):** pengguna membukanya lewat tombol "Lihat 3D" / "View in 3D" di Detail run (tab Alur) dan di Beranda; tanpa tombol itu tidak ada animasi 3D dan kodenya tidak diunduh. Pilihan terakhir tidak diingat sebagai bawaan, jadi halaman selalu dibuka dalam 2D. Putar ulang run dibuka dari dalam tampilan 3D. Sebelum pengerjaan dimulai, empat hal di bagian 12.12.9 diputuskan lebih dulu, terutama sumber aset karakter dan lisensinya.

Konsep dari pemilik fitur (Alvien), dikembangkan 16 Des 2026. **Arah visual disetujui (Alvien, 17 Des 2026, PRD 0.33):** mockup `.superpowers/scratch/review/kantor-3d.png`, dengan halaman hidup dan kode acuan di `.superpowers/scratch/review/kantor-3d/` (`office-live-light.html`, `office-live-dark.html`, `rig.js`, `office3d.js`, `outside.js`). Contoh di mockup memakai request fiktif "Export invoices to CSV".

#### 12.12.1 Tujuan

Penonton adalah pengguna aplikasi (Owner, Approver, dan orang awam di tim). Setelah menonton, mereka harus paham tiga hal tanpa membaca dokumentasi:

1. Siapa sedang mengerjakan apa pada request mereka.
2. Kapan sistem bekerja sendiri, dan kapan giliran manusia memutuskan.
3. Apa yang terjadi saat pekerjaan gagal (diperbaiki otomatis, atau diparkir dan dikembalikan ke manusia).

#### 12.12.2 Ruangan dan pemeran

| Elemen | Wujud di 3D | Mewakili |
| --- | --- | --- |
| Ruangan | Kantor tim engineering yang lebar, meja kerja di sekeliling, meja bundar di tengah | Repo pilot dan pipeline |
| Pintu | Pintu di dinding kiri, terbuka sendiri saat orang mendekat | Jalan masuk dan keluar manusia |
| Product Owner | Karakter manusia yang masuk membawa kertas request | Owner (PM) |
| Approver | Karakter manusia (contoh: Tech Lead), dipanggil masuk saat G2 | Approver |
| Meja bundar | Meja dengan kursi untuk peserta, **bukan karakter** | Orchestrator (kode deterministik) dan titik keputusan manusia |
| System Analyst | Agent di meja barisan belakang | Peran inti (keputusan 26) |
| Software Engineer | Agent di meja barisan belakang, satu-satunya penulis kode | Peran inti |
| QA Engineer | Agent di ruang kaca | Peran inti, konteks bersih |
| Solution Architect | Agent di meja barisan belakang | Peran bersyarat |
| UI/UX Designer | Agent di meja dinding kiri | Peran bersyarat |
| Security Engineer | Agent di ruang kaca | Peran bersyarat |
| Mesin uji | Rak server di dekat meja Software Engineer dengan lampu status | CI (lint, build, tes) |
| Ruang kaca | Ruang berdinding kaca dengan pintu masuk sendiri | Peran pemeriksa dengan konteks bersih |
| Lemari arsip | Lemari di sudut | Merge ke `main` |
| Rak tunggu | Rak berlampu oranye | Run diparkir |

**Enam agent selalu ada di ruangan** (keputusan 26, 1.06), masing-masing di mejanya sendiri. Meja Business Analyst dan QA Automation Engineer dihapus. **Bekasnya menjadi pojok hiburan (1.07; Alvien, 19 Des 2026: "meja kosongnya tambahin detail lagi aja supaya jadi kegiatan agent yang gaada kerja. misalnya mesin game", "maksudnya meja kosongnya dirubah jadi detail detail itu", "beanbag gaperlu, terus perbaiki susunannya supaya lebih terstruktur", "detail nya diperjelas tiap elementnya diperjelas dan diperhalus supaya lebih real"; mockup `.superpowers/scratch/review/kantor-3d-enam/clean6.html` dan `clean6-dark.html`):** bekas meja Business Analyst di ujung deretan belakang menjadi **mesin arcade upright** (punggungnya rata dengan sekat meja lain, jarak antarbenda sama): panel samping bertangga dengan les T-molding, papan nama menyala, kisi speaker, layar miring di balik kaca yang menampilkan game bergerak, panel kontrol miring dengan joystick bola dan enam tombol plus tombol start, pintu koin logam dengan lubang koin menyala, pelat tendang. Bekas meja QA Automation Engineer di dinding kiri menjadi **meja foosball** segaris dengan meja UI/UX Designer: lapangan hijau bergaris, delapan batang besi susunan 1-2-5-3 per tim (biru dan merah), pemain berkepala, berbadan, dan berkaki, bantalan karet, gagang kayu di sisi pemiliknya, lubang gawang, penghitung skor geser, landaian sudut, kaki dengan palang dan alas penyetel. Tanpa bean bag. Warna mengikuti tema terang dan gelap. dengan warna aksen peran di sekat meja. Agent bersyarat yang tidak dipanggil pada run yang difokuskan tetap di mejanya dan melakukan kegiatan santai (bagian 12.12.7). Agent bersyarat yang dipanggil ikut ke meja bundar seperti agent inti.

**Ruangan di sudut sebuah lantai gedung tinggi (Alvien, 17 Des 2026).** Bukan di atap: ruangan adalah sudut salah satu lantai, digambar sebagai potongan (lantai di atas sudut ini diangkat agar isi ruangan terlihat). Di belakang dan di kiri ruangan, gedung yang sama berlanjut naik beberapa lantai dengan dinding polos agar ruangan menonjol; lantai-lantai gedung berlanjut turun di bawah ruangan dengan grid jendela. Di sekelilingnya berdiri gedung lain dengan tinggi berbeda, dan jalan kota tampak jauh di bawah. Tidak ada pohon, pejalan kaki, atau kendaraan. Dunia luar sengaja lebih sederhana dari isi ruangan dan nyaris diam: yang bergerak hanya beberapa burung yang sesekali lewat dan, di tema gelap, lampu penanda pesawat yang berkedip. Di tema gelap sebagian jendela gedung menyala secara acak per lantai. Tidak ada gradasi warna di dalam maupun di luar ruangan (keputusan 27).

#### 12.12.3 Aturan meja bundar

- Agent berkumpul di meja bundar **hanya** pada dua kondisi: (1) request baru masuk, (2) manusia dibutuhkan (G1, G2, pertanyaan yang memblokir, run diparkir).
- Urutan kedatangan: Owner masuk, berjalan ke meja bundar, dan **duduk lebih dulu**. Baru setelah Owner duduk, agent menyusul ke meja bundar.
- **Diskusi dengan bubble kutipan (Alvien, 17 Des 2026, mengganti "bukan mengobrol").** Saat berkumpul dan saat serah terima, karakter yang berbicara menampilkan bubble teks di atas kepalanya: nama peran dengan titik warna perannya, lalu satu kalimat. Isi bubble **hanya kutipan atau ringkasan artefak run** (request, Goal Baseline, jumlah tujuan, bagian yang berubah, verdict, keputusan manusia), tidak pernah percakapan karangan; prinsip "agent berkomunikasi lewat artefak" tetap berlaku. Satu bubble tampil pada satu waktu, termasuk di pandangan atas. Pembicara menggerakkan mulut dan tangannya serta menoleh bergantian ke pendengar; pendengar menoleh dan sedikit memutar badan ke arah pembicara, sesekali mengangguk.
- **Owner keluar setelah G1, Approver datang saat G2.** Setelah G1 diputuskan, Product Owner berdiri dan berjalan keluar lewat pintu, sementara agent kembali ke meja masing-masing. Saat G2, Approver masuk dari pintu, duduk di kursi yang menyala, lalu keluar lagi setelah memutuskan. Manusia tidak pernah hilang di tempat; mereka selalu berjalan keluar.
- Pembagian tugas tampil sebagai garis cahaya dari meja ke stasiun yang ditugaskan. Tidak ada agent yang memerintah agent lain.
- Saat manusia dibutuhkan, **satu kursi kosong menyala** untuk peran yang berwenang (Owner di G1 dan pertanyaan, Approver di G2), dan layar menampilkan "Giliran Anda" dengan tombol yang membuka halaman gate atau halaman run diparkir.
- Perbaikan otomatis (retry CI, rework) terjadi di stasiun masing-masing dan **tidak** memanggil agent ke meja bundar.

Dengan aturan ini pengguna belajar: bila semua berkumpul dan kursi menyala, berarti giliran manusia.

#### 12.12.4 Storyboard

Alur jalur penuh (fitur bisnis):

| No | Tahap | Kejadian di log | Yang terlihat | Kamera |
| --- | --- | --- | --- | --- |
| 0 | Tenang | Belum ada run aktif | Agent melakukan kegiatan santai secara natural, tanpa label (bagian 12.12.7); meja bundar redup | Pandangan atas |
| 1 | Kedatangan | Owner membuat request | Owner masuk dari pintu membawa kertas request, berjalan ke meja bundar, lalu duduk | Pandangan atas. Klik Owner memutar sinematik kedatangan (aturan kamera, bagian 12.12.6) |
| 2 | Kumpul | Triage oleh Orchestrator | Kertas diletakkan di meja bundar, meja menyala. Setelah Owner duduk, agent berhenti dari kegiatannya dan menyusul ke meja. Layar meja menampilkan **Jalur penuh** beserta alasannya | Mendekat ke meja bundar |
| 3 | Perencanaan | System Analyst menulis kebutuhan berbahasa awam, Goal Baseline, rencana, dan tes yang dikunci; Solution Architect memberi saran bila perubahannya besar | System Analyst menulis di layar meja, dokumen tumbuh; Solution Architect ikut menulis catatan arsitektur; agent lain ikut membaca | Di meja bundar |
| 4 | G1 | Menunggu pengirim (cadangan Product Owner atau Admin) | Meja berubah kuning, **kursi pengirim menyala**, teks "Your turn: approve the plan" | Membingkai kursi yang menyala |
| 5 | Menyebar | Pengirim setuju, Orchestrator membagi tugas | Garis cahaya dari meja ke meja UI/UX Designer (bila ada task tampilan) dan Software Engineer. Map tes terkunci dibawa oleh agent yang tercatat sebagai pemberi di log (pada perubahan besar: Solution Architect) ke penerimanya di log: UI/UX Designer bila ikut, selain itu Software Engineer. Agent yang tidak bertugas kembali ke meja lalu santai | Naik ke pandangan atas |
| 5b | Merancang (bila ada task tampilan) | UI/UX Designer merancang layar | Designer bekerja di mejanya, lalu menyerahkan map rancangan ke Software Engineer | Naik ke pandangan atas |
| 6 | Membangun | Software Engineer menulis kode | Software Engineer mengetik, monitor menampilkan kode dan label bidang yang sedang dikerjakan (Frontend, Backend, Data, DevOps; Frontend dan Backend oleh Software Engineer yang sama, 0.99). Agent lain tetap menganggur | Pandangan atas. Klik meja Builder memindahkan kamera ke **POV Builder** yang menatap monitornya (bagian 12.12.7) |
| 7 | Uji otomatis | CI berjalan | Mesin uji menyala. **Hijau**: kertas lanjut ke Security Engineer (bila menyentuh bagian sensitif) atau QA Engineer. **Merah**: kertas kembali ke Software Engineer dengan counter "CI 1/2" | Pandangan atas |
| 7b | Keamanan (bila dipicu) | Security Engineer memeriksa | Security Engineer di ruang kaca membaca perubahan, lalu meneruskan map ke QA Engineer atau mengembalikannya ke Software Engineer | Pandangan atas |
| 8 | Evaluasi | QA Engineer menilai | QA Engineer berhenti menganggur dan menerima map di ruang kaca. Monitor QA menampilkan pengujian berjalan: daftar acceptance criteria yang berubah hijau atau merah. Hasil: stempel **PASS, FAIL, INCONCLUSIVE, atau BLOCKED**. **FAIL (merah):** QA berjalan ke meja Builder, menyerahkan laporan kriteria yang gagal, lalu kembali ke ruang kaca; Builder memperbaiki sendiri, counter "Rework 1/2" | Pandangan atas, ruang kaca disorot. Klik meja QA memindahkan kamera ke **POV QA** |
| 9 | Verified PR | QA PASS | Agent membawa map bukti ke meja bundar dan berkumpul | Turun ke meja bundar |
| 10 | G2 | Menunggu pengirim (cadangan Product Owner atau Admin) | **Kursi pengirim menyala**, teks "Your turn: final approval" | Membingkai kursi yang menyala |
| 11 | Selesai | Pengirim menyetujui, merge | Map dimasukkan ke lemari arsip oleh agent yang terakhir memegangnya, lampu hijau. Agent kembali ke meja dan menganggur | Pandangan atas, kembali ke tahap 0 |

**Jalur ringan (perubahan kecil):** tahap 3 dan 4 dilewati. Setelah tahap 2 layar meja menampilkan **Jalur ringan**, kumpul singkat, lalu langsung ke tahap 5. System Analyst tetap santai sepanjang run.

Cabang saat terjadi masalah:

| Kondisi | Yang terlihat | Kamera |
| --- | --- | --- |
| CI gagal 2 kali, atau rework dan replan habis | Agent kembali ke meja bundar, map diberi **label oranye** berisi penyebab, kursi manusia yang berwenang menyala | Turun ke meja bundar |
| QA INCONCLUSIVE atau BLOCKED | Sama seperti di atas, langsung tanpa percobaan ulang | Turun ke meja bundar |
| Pertanyaan yang memblokir | Agent ke meja bundar, kursi Owner menyala, layar menampilkan pertanyaannya | Turun ke meja bundar |
| G1 timeout | Kursi Owner padam, map pindah ke rak tunggu berlampu oranye | Membingkai rak tunggu |

Kejadian di tengah alur:

| Kejadian | Perilaku |
| --- | --- |
| Request baru masuk | Owner baru masuk dari pintu, terlihat dari pandangan atas; tidak ada sinematik otomatis dan kamera tidak berpindah |
| Agent dibutuhkan run lain | Agent tampil bekerja, bukan santai; arahkan kursor atau fokus keyboard ke agent untuk melihat "Run #N" |
| Pengguna klik meja atau agent | Kamera pindah ke POV agent yang menatap monitornya; Esc untuk kembali ke pandangan atas |
| Pengguna klik Owner | Sinematik kedatangan atau panel Owner (aturan kamera, bagian 12.12.6) |

Aturan yang menyatukan semuanya: meja bundar hanya dipakai saat run baru masuk dan saat manusia dibutuhkan. Pekerjaan dan perbaikan otomatis terjadi di meja masing-masing dan terlihat dari pandangan atas.

~~Setiap tahap punya teks narasi berbahasa awam di bagian bawah layar~~ Narasi di bawah layar dihapus di navigasi bersih (1.06); keadaan terbaca dari perilaku agent dan kartu agent yang diklik.

**Pola serah terima (Alvien, 17 Des 2026).** Setiap perpindahan artefak antarperan digambarkan dengan pola yang sama, hanya untuk serah terima yang memang ada di pipeline:

1. Pemberi membawa map berwarna peran pemberi ke meja penerima, lalu berdiri di sampingnya.
2. Pemberi menyodorkan map sambil menjelaskan isinya (bubble kutipan artefak).
3. Penerima memutar kursi dan badannya ke arah pemberi lalu mengangguk. Tidak ada bubble jawaban: log tidak mencatat jawaban penerima.
4. Map berpindah ke meja penerima, pemberi berjalan ke tujuan berikutnya, penerima kembali menghadap mejanya.

Serah terima yang digambarkan, mengikuti storyboard:

| Dari | Ke | Isi map |
| --- | --- | --- |
| System Analyst | UI/UX Designer (bila dipanggil) | Brief desain layar |
| System Analyst | Software Engineer | Plan, task, dan tujuan yang harus dipenuhi |
| UI/UX Designer | Software Engineer | Desain layar beserta keadaannya |
| Software Engineer | Mesin uji | Hasil build: map diletakkan di atas mesin, lampu berkedip oranye selama pemeriksaan, lalu hijau dengan bubble "All checks passed."; map diambil kembali. Merah: map kembali ke Software Engineer dengan counter "CI 1/2" |
| Software Engineer | QA Engineer di ruang kaca | Build yang lolos pemeriksaan otomatis |
| QA Engineer | Software Engineer (FAIL) | Laporan kriteria yang gagal; QA kembali ke ruang kaca |
| QA Engineer | Meja bundar | Map bukti untuk G2 |
| Meja bundar | Lemari arsip | Map yang disetujui, saat merge |

#### 12.12.5 Run yang difokuskan (urutan urgensi)

**Jalan pintas di sidebar (Alvien, 19 Des 2026: "untuk mau masuk ke animasi 3d juga buatkan early access di halaman terluar"):** satu baris "View in 3D" (ikon kubus, setinggi menu biasa, tanpa kotak) di sidebar, tepat di atas baris kill switch, tampil di setiap halaman /aidlc untuk semua orang yang masuk, punya proyek atau belum (1.41; Alvien, 30 Des 2026: "ada proyek dan tidak ada proyek tetap bisa lihat animasi 3d nya"; yang belum punya proyek melihat kantor tanpa run aktif, tanpa data proyek mana pun). Klik langsung membuka Kantor 3D layar penuh (bagian 12.12.7) dengan run yang difokuskan menurut urutan di bawah, dalam lingkup pemilih project; di dalam kantor ada pilihan "Next run" dan nama run yang sedang ditampilkan. Tanpa run aktif, kantor terbuka dengan semua orang duduk santai dan kalimat "No run is active right now. People rest until a request comes in." Tombol "View in 3D" di halaman run tetap ada dan membuka run itu. Baris ini menggantikan rencana tombol 3D di Home.

3D menampilkan satu run sekaligus. Run lain tampil sebagai tumpukan kertas kecil di sudut meja bundar dengan jumlahnya. Run yang difokuskan dipilih otomatis dengan urutan:

1. Run yang menunggu keputusan **peran aktif** (diparkir, lalu G2, lalu G1, lalu pertanyaan yang memblokir), yang paling lama menunggu atau paling dekat SLA lebih dulu.
2. Run high-risk yang sedang berjalan.
3. Run aktif lain, yang terbaru lebih dulu.

Pengguna dapat memilih run lain dari daftar atau dari tumpukan kertas; pilihan manual berlaku sampai pengguna kembali ke mode otomatis. Saat run lain menjadi lebih mendesak (misalnya baru masuk G2), tampil pemberitahuan kecil, bukan pindah fokus tiba-tiba.

#### 12.12.6 Arah visual, karakter, dan kamera

Keputusan pemilik fitur (Alvien), 16 Des 2026:

| Aspek | Keputusan |
| --- | --- |
| Gaya visual | **Direvisi lagi (Alvien, 31 Des 2026): kartun 3D lembut seperti clay**, seragam untuk orang, perabot, gedung, taman, jalan, dan kendaraan: bentuk gemuk bersudut bulat, warna rata yang cerah, bahan matte, detail sedikit tapi tebal, tanpa tekstur kotor dan tanpa pantulan realistis. Denah luar gedung (menara, taman depan, jalan, flyover busway) tetap mengikuti acuan nyata. Dibuat sendiri lewat kode, tanpa model unduhan. Baris berikut adalah keputusan sebelumnya; bagian tentang kegiatan karakter tetap berlaku |
| Gaya visual sebelumnya | **Direvisi (Alvien, 17 Des 2026): low-poly bergaya**, dibuat sendiri lewat kode (bentuk geometri sederhana, warna rata dari token, cahaya lembut), menggantikan gaya realistis seperti game. Yang tidak boleh berkurang adalah **kegiatan karakter**: setiap adegan storyboard (bagian 12.12.4) dan perilaku di bagian 12.12.7 tetap terbaca dari gerak dan benda, misalnya berjalan membawa map, duduk dan mengetik, monitor yang isinya berubah, stempel verdict, map yang diserahkan, kursi yang menyala |
| Teknologi | three.js langsung (three 0.187.0, disetujui), dimuat terpisah lewat `next/dynamic`; React Three Fiber tidak dipakai |
| Karakter | **Gaya clay (Alvien, 31 Des 2026, memilih gambar acuannya sendiri setelah versi realistis terasa seram):** kepala besar bulat, mata titik hitam, alis tebal yang hampir datar, hidung kecil, senyum tipis, rambut bergumpal tebal, tinggi badan 5 sampai 6 kepala. Tetap **tanpa sambungan** (Alvien, 17 Des 2026): lengan dan kaki satu bentuk utuh yang menekuk di siku dan lutut, badan dan pinggul satu bentuk, bukan potongan kotak seperti mainan balok. **Wajah sederhana** (mata berkedip, mulut bergerak saat bicara, tidak menyerupai manusia nyata), pose dan gerak cukup jelas untuk membedakan kegiatan |
| Kamera | Pandangan atas sebagai bawaan; turun ke meja bundar saat giliran manusia; sinematik kedatangan hanya saat pengguna mengklik karakter Owner |

**Pembeda manusia, agent, dan sistem.** Karena semua karakter bergaya sama, perbedaan peran harus terlihat tanpa membaca label (TR-02):

- Semua karakter berpakaian **smart casual** (Alvien, 17 Des 2026; acuan umum smart casual kantor: celana chino atau celana bahan, kemeja berkancing, polo, atau rajut, blazer tanpa struktur tanpa dasi, sepatu kulit loafer atau sneakers bersih; tanpa jins sobek dan kaus polos).
- Manusia (Product Owner, Approver): blazer atau kemeja oxford dengan nada netral, tanpa warna peran.
- Agent: atasan berwarna peran sebagai **penanda peran** (misalnya System Analyst ungu, Software Engineer hijau, QA Engineer biru, UI/UX Designer kardigan pink, Security Engineer rajut merah), ditambah kartu identitas bertali di dada. **Tidak ada penanda AI terpisah** (Alvien, 17 Des 2026): seragam peran sudah membedakan agent dari manusia, yang berpakaian kantor biasa.
- Sistem (Orchestrator, CI): benda, bukan karakter (meja pintar, mesin uji).

Penanda peran konsisten di semua adegan dan tetap terbaca di versi diam; nama peran tetap muncul di panel saat meja atau karakter diklik.

**Aturan kamera:**

| Kejadian | Perilaku kamera |
| --- | --- |
| Bawaan | **Pandangan atas** seluruh kantor, sedikit miring. Pihak yang sedang bekerja pada run yang difokuskan disorot |
| Pengerjaan (Planner, Builder, CI, QA) | Tetap pandangan atas. Pengguna dapat memeriksa meja agent satu per satu (bagian 12.12.7) |
| Giliran manusia (G1, G2, pertanyaan, diparkir) | Kamera turun ke meja bundar, membingkai kursi yang menyala |
| Request baru masuk | Tidak ada perubahan kamera. Owner terlihat masuk dari pandangan atas |
| Klik Owner saat sedang berjalan masuk | **Sinematik kedatangan**: kamera di belakang dan sedikit di atas Owner, mengikutinya sampai meja bundar, lalu kembali ke pandangan atas |
| Klik Owner setelah sampai di meja | Panel Owner terbuka: request yang dibawanya, status run, keputusan yang menunggu, dan tombol **"Putar ulang kedatangan"** |

Ketentuan:

- Sinematik hanya diputar atas permintaan pengguna (klik Owner atau "Putar ulang kedatangan"), tidak pernah otomatis.
- Sinematik bisa dilewati dengan tombol "Lewati" atau Esc; kamera kembali ke pandangan atas.
- Dengan `prefers-reduced-motion`, sinematik tidak diputar; panel Owner tetap terbuka.
- Kamera tidak pernah berganti run tanpa alasan dari aturan fokus urgensi (bagian 12.12.5) atau pilihan pengguna.
- Setelah pengguna selesai memeriksa sebuah meja (menutup panel atau Esc), kamera kembali ke pandangan atas.
- **Pandangan pilihan pengguna (Alvien, 29 Des 2026: "saran untuk kamera bisa fokus ke satu area atau bisa melihat area kantornya yang luas", usulan disetujui "boleh"):** satu tombol ikon di bar kanan atas, di sebelah Full view, berganti antara "See the whole office" dan "Follow the work". Dari pandangan atas, nama area muncul saat lantainya disorot dan klik membawa kamera ke sana: meja bundar, meja para agent, ruang kaca, pojok hiburan, tenis meja dan pojok baca, pantry dan lift. Satu baris di bawah judul menyebut areanya dengan tombol "Back to the whole office"; Esc melakukan hal yang sama. Pilihan pengguna tetap berlaku saat tahap atau request berganti, dan sesudah memeriksa meja atau layar dinding kamera kembali ke pilihan itu. Baris "Waiting for ..." tetap tampil. Putar ulang request selalu mulai dengan mengikuti pekerjaan. Dengan keyboard, area dicapai dengan panah sesudah orang terakhir.

**Konsekuensi gaya low-poly buatan sendiri:**

- Aset dibangun dari geometri di kode, tanpa tekstur besar, jadi ukurannya kecil. Tetap dimuat terpisah setelah halaman tampil (`next/dynamic`, bagian 9 AGENTS).
- Perlu pengaturan kualitas (rendah, sedang, tinggi) yang dipilih otomatis dari kemampuan perangkat, dengan versi diam sebagai pilihan terendah.
- Animasi karakter yang dibutuhkan minimal: berjalan, berjalan membawa map, duduk, mengetik, memakai mouse, berbicara, mendengarkan, membaca dokumen, menyerahkan map, menunggu, berkedip, ditambah animasi kegiatan santai (bagian 12.12.7). Animasi dibuat sendiri (gerak sendi sederhana dan perpindahan posisi), durasi dan easing dari token motion.
- **Detail gerak (Alvien, 17 Des 2026):**
  - Mengetik: lengan bawah dan tangan berada **di atas meja**, telapak menghadap keyboard, jari mengetuk; mata ke monitor.
  - Duduk: karakter menarik kursi mundur, lalu duduk sementara kursi maju kembali (sekitar setengah detik). Berdiri: kebalikannya, kursi terdorong mundur, baru berjalan.
  - Berbalik: **seluruh badan** berputar ke arah jalan sebelum melangkah, berbelok mulus di tikungan jalur, dan berputar menghadap kursi atau lawan bicara sebelum duduk. Kepala saja tidak cukup.
  - Pintu terbuka sendiri saat ada orang mendekat dan menutup lagi setelahnya.
- Biaya aset hanya waktu pembuatan; diestimasi sebelum pengerjaan 3D dimulai.

#### 12.12.7 Pandangan atas, POV monitor, dan perilaku agent

**Layar penuh (Alvien, 19 Des 2026: "bisa dilihat full layar jadi ga cuman jendela", lalu "pokoknya view in 3d langsung masuk ke full layar animasi 3d nya").** Kantor 3D tidak lagi tampil sebagai jendela di halaman run. Klik "View in 3D" langsung membuka kantor di layar penuh (Fullscreen API, dipicu klik itu sendiri). Yang ikut masuk layar penuh: kanvas, narasi, daftar orang, kartu hover, panel meja, dan tombol kamera, semuanya tetap HTML di atas kanvas. Keluar dengan tombol "Back to 2D" di pojok kanan atas atau Esc, dan pengguna kembali ke tampilan 2D halaman run dengan fokus di tombol "View in 3D". Esc pertama selalu keluar dari layar penuh (perilaku browser) dan menutup kantor; selama di POV, tombol "Back to top view" yang mengembalikan kamera. Bila browser menolak layar penuh, kantor tetap dibuka menutupi seluruh jendela browser (lapisan tetap di atas halaman) dengan tombol yang sama. Ukuran kanvas mengikuti layar dan render berhenti saat tab tersembunyi. Dengan reduced motion atau tanpa WebGL, gambar diam dibuka dengan cara yang sama.

**Full view (Alvien, 19 Des 2026: "tambahkan opsi full view di animasi 3d jadi gaada card dan button itu, terus pas di mode full view sisakan tombol buat keluar dari full view"; disetujui "oke lanjut").** Di layar penuh Kantor 3D ada tombol **"Full view"** (ikon perbesar) di samping "Back to 2D". Saat aktif, semua lapisan HTML disembunyikan: narasi, daftar "Who is where", kartu hover, panel meja, tombol Previous/Next desk, baris Now, dan tombol kamera. Yang tersisa hanya animasinya dan satu tombol kecil **"Exit full view"** di pojok kanan atas yang tidak pernah hilang sendiri. Exit full view mengembalikan semua lapisan, tetap di layar penuh, bukan ke 2D. Esc juga keluar dari Full view: karena Esc browser sekaligus mengakhiri layar penuh, kantor tetap terbuka menutupi seluruh jendela browser (seperti cadangan saat layar penuh ditolak) dengan semua lapisan kembali. Kamera dan animasi tetap berjalan; klik orang atau meja di Full view tidak membuka kartu. Fokus keyboard langsung ke tombol Exit full view dan pembaca layar mengumumkan "Full view on".

**Navigasi bersih (1.06; Alvien, 19 Des 2026: "kalau bisa di tampilan 3d nya bersih dari teks info yang ga penting. terus info info per agentnya telihat pada saat agentnya di pilih atau di klik", "pastiin navigasinya juga terlihat clean ya di animasi 3d, supaya animasi 3d utamanya ga kehalang sama banner atau card", "buat lebih rapih lagi navigasinya"; mockup `.superpowers/scratch/review/kantor-3d-bersih/clean.html`, dengan pemilih keadaan di bawah yang hanya alat mockup).** Menggantikan susunan lapisan HTML di atas.

- **Dua bar saja, sama tinggi (40 px) dan sama sudut:** kiri atas tombol kembali ke 2D (ikon panah), titik status, judul run, dan status satu kata ("Planning", "Waiting"); kanan atas "Next run 1 of 3 ›", tombol Full view (ikon), dan menu ⋯ berisi Replay arrival, Quality (High, Auto, Low), dan daftar run lain. Tidak ada elemen lain di tengah atau bawah layar.
- **Dibuang dari tampilan bawaan:** kalimat narasi dan baris Now di bawah, daftar "Who is where", tombol Previous/Next desk, dan bar Quality. Pindah agent cukup dengan klik, atau Tab dan panah untuk keyboard. Pembaca layar tetap mendapat daftar agent dan statusnya (tersembunyi secara visual).
- **Info agent hanya saat dipilih:** hover cukup label nama peran dengan titik warna; klik membuka kartu di kiri bawah: nama peran, status, yang sedang dikerjakan, Got from, Hands to, biaya, tombol "Watch from the desk" (POV monitor) dan "See the work". Klik ruang kosong, tombol ×, atau Esc menutupnya.
- **Yang tetap selalu tampil:** hal yang butuh orang, sebagai satu baris di bawah judul dengan tombolnya ("Waiting for Rina's plan approval · Open decision").
- **Bubble obrolan agent tetap** (saran diterima): satu bubble berisi kalimat asli dari log, diketik seperti di bagian Bubble chat diketik.
- Full view tetap menyembunyikan semuanya kecuali "Exit full view".

**Pandangan atas saat pengerjaan.** Selama run berjalan, kamera bawaan adalah pandangan atas seluruh kantor (sedikit miring agar karakter dan meja terbaca). Dari sini pengguna melihat sekaligus siapa yang bekerja, siapa yang santai, dan di mana kertas run berada.

**Tanpa label melayang.** Di pandangan atas tidak ada label di atas karakter agar suasana natural, kecuali bubble kutipan artefak saat diskusi dan serah terima (bagian 12.12.3); keadaan agent terbaca dari perilakunya (mengetik, berjalan, santai). Status rinci muncul saat kursor diarahkan atau fokus keyboard ke agent atau meja: nama peran, status (bekerja, menunggu, santai), run yang dikerjakan, dan counter batas bila ada. Pembaca layar mendapat teks yang sama.

**Periksa meja dengan POV monitor.**

- Klik meja atau agent, atau pakai tombol "meja berikutnya" dan "meja sebelumnya" (juga dengan keyboard), untuk memeriksa meja tersebut.
- Kamera berpindah ke **sudut pandang agent** (POV) yang sedang menatap monitornya: sedikit di belakang kepala, monitor mengisi sebagian besar layar, tepi meja dan tangan yang mengetik masih terlihat. Tidak ada panel yang menutup satu layar penuh.
- Isi monitor adalah live coding view (bagian 12.11) yang dirender sebagai teks tajam, bukan gambar, agar kode terbaca.
- Tombol "Buka tampilan lengkap" membuka live coding view 2D di Detail run untuk detail penuh.
- Esc atau tombol "kembali" mengembalikan kamera ke pandangan atas.

Isi monitor per agent:

| Agent | Isi monitor saat POV |
| --- | --- |
| Builder | Pohon file, editor dengan edit yang sedang terjadi, terminal, task yang dikerjakan |
| QA Evaluator | Daftar acceptance criteria yang dicentang satu per satu, output tes yang berjalan, bukti per kriteria, lalu verdict |
| Planner | Dokumen yang sedang disusun (Goal Baseline, spec, plan, tasks, acceptance test) |

**Agent santai.** Agent yang tidak sedang mengerjakan tugas apa pun melakukan kegiatan santai: bermain game, menonton film, makan, minum kopi, membaca, dan kegiatan lain, tanpa label. Keputusan pemilik fitur (Alvien), 16 Des 2026. Aturannya:

- Kegiatan santai hanya muncul bila agent tidak punya tugas pada run mana pun.
- Bila agent sedang bekerja pada **run lain** yang tidak difokuskan, ia tampil bekerja, bukan santai.
- Saat ada tugas, agent berhenti dari kegiatan santai dan berjalan ke stasiunnya, sebagai tanda Orchestrator baru membagi tugas.
- Dengan `prefers-reduced-motion` atau di versi diam, agent santai tampil dalam satu pose diam.

Daftar awal kegiatan santai (Alvien, 17 Des 2026). Agent santai tetap duduk menghadap mejanya, kepala menunduk ke benda yang dipegang, dan sesekali menoleh singkat ke rekan lalu kembali; tidak menatap kosong ke atas atau memutar kursi menyamping:

| Kegiatan | Gerak dan benda |
| --- | --- |
| Minum kopi | Cangkir di samping keyboard, tangan lain di mouse, mata ke layar; sesekali cangkir diangkat dan diminum dengan kepala sedikit mendongak, lalu ditaruh |
| Makan | Mangkuk di meja; menunduk saat menyendok, mengunyah, melihat layar di antara suapan |
| Main game | Badan condong, kepala menunduk ke konsol genggam, jempol bergerak, badan ikut miring sesekali |
| Membaca | Siku di tepi meja, buku dimiringkan ke arah mata, pandangan turun sepanjang halaman, sesekali membalik halaman |
| Menonton film | Satu tangan di mouse, satu di pangkuan, menatap monitor yang gambarnya berganti, sesekali tertawa |
| Peregangan | Kedua tangan diangkat ke atas sambil menguap, lalu kembali santai |
| Ke pantry | Berjalan ke pantry, minum kopi sambil berdiri, lalu kembali ke meja membawa cangkir |

Agent yang tidak punya tugas berganti kegiatan dari waktu ke waktu.

**Kegiatan agent yang menganggur (1.07; Alvien, 19 Des 2026: "kegiatan kegiatan agent nya dibuat lebih natural", lalu "setuju" atas aturan di bawah):** acak yang diatur, bukan acak murni.

- Hanya agent tanpa tugas di run yang difokuskan (dan tanpa tugas di run lain) yang santai. Begitu dapat tugas, ia berhenti saat itu juga dan berjalan ke mejanya atau ke meja bundar.
- Pilihan: enam kegiatan di meja sendiri (tabel di atas), ke pantry, main arcade (satu agent), atau main foosball (hanya bila **dua** agent menganggur bersamaan; keduanya berdiri berhadapan di sisi gagang masing-masing).
- Supaya tidak gelisah: satu kegiatan bertahan sekitar 30 sampai 60 detik; pindah tempat paling banyak sekali per beberapa menit; kegiatan di meja sendiri menjadi pilihan utama di sela itu.
- Arcade atau foosball yang sedang dipakai tidak dipilih agent lain.
- Pergerakan langsung dan wajar: agent yang baru menyerahkan pekerjaan dan menuju arcade atau foosball berjalan langsung ke sana, tidak kembali duduk dulu; selesai bermain ia meregang sebentar lalu kembali ke mejanya.
- Acaknya tetap untuk run yang sama (berbenih id run), sehingga diulang atau dibuka di layar lain adegannya sama.
- Dengan `prefers-reduced-motion` agent tetap di mejanya.

**Planner berkeliling.** Saat tidak sedang menyusun dokumen, Planner bergantian antara duduk di mejanya dan berjalan berkeliling di antara meja, sebagai ilustrasi suasana kantor (keputusan pemilik fitur, Alvien, 16 Des 2026). Berkeliling adalah bagian dari perilaku santai: Planner tidak berhenti untuk memeriksa monitor agent lain, karena dalam konsep tidak ada agent yang mengawasi agent lain (bagian 4.2, 12.12.3). Planner mendatangi sebuah meja dengan tujuan hanya saat replan: ia mengambil laporan kegagalan dari meja Builder atau ruang kaca, lalu kembali ke mejanya untuk menyusun ulang plan.

**QA dan Builder saat merah.** Saat QA memberi FAIL, QA berjalan ke meja Builder, menyerahkan laporan kriteria yang gagal, lalu kembali ke ruang kaca. QA tidak duduk dan tidak ikut memperbaiki di meja Builder: Builder satu-satunya penulis kode, dan QA tetap independen dengan konteks bersih. Merah dari mesin uji (CI) berbeda: kertas kembali dari mesin uji ke Builder tanpa melibatkan QA.

#### 12.12.7a Detail kantor dan isi layar (Alvien, 17 Des 2026)

Tambahan ini disetujui dari mockup `kantor-3d` (`.superpowers/scratch/review/kantor-3d/`). Semuanya mengikuti aturan bagian 12.12.8: gerak dan isi berasal dari log run, tidak dikarang.

**Isi layar = data nyata dari run.**

- Layar agent yang sedang bekerja menampilkan ringkasan dari kejadian run miliknya, bukan teks contoh. Layar 3D kecil, jadi isinya beberapa baris terakhir; detail lengkap tetap di live coding view (bagian 12.11).
- Layar agent yang tidak punya tugas di run mana pun adalah **wallpaper**: warna aksen perannya, logo New Order, tanpa isi yang terlihat seperti pekerjaan. Kegiatan santai yang memakai layar (menonton film, main game) tetap boleh, karena itu perilaku santai bagian 12.12.7.
- Agent yang bekerja di run lain yang tidak difokuskan menampilkan pekerjaan run itu, dengan nama request-nya.
- Bila data yang dibutuhkan belum ada di log, layar menulis apa adanya (misalnya "Writing invoices/export.ts"), tidak pura-pura sibuk.
- **Seperti yang dibangun (28 Des 2026):** isi layar datang dari log run dan aktivitas langsung, jadi tujuan yang dicek QA dan dokumen System Analyst sudah terlihat selagi dikerjakan, bukan hanya sesudahnya. Baris baru muncul satu per satu. Agent yang menunggu, dijeda, atau sedang di meja bundar meninggalkan pekerjaan terakhirnya di layar, diredupkan. Agent yang bekerja di request lain: layar pertama berisi project, judul, dan isi request itu, layar kedua aktivitasnya, dan kartunya "Working on #5 Add a hotel page"; request di project yang tidak boleh dibuka pembaca tidak disebut. Dari kursi agent, seluruh layar masuk gambar pada jendela 16:10 atau lebih lebar (dilihat di 1280 x 800 dan 1440 x 900) dan teksnya tetap tajam pada kualitas apa pun. Baris kode yang lebih panjang dari layar dipotong dengan "…"; lengkapnya di "See the work". Seperti di mockup, layar rak tertutup Software Engineer yang berdiri di depannya bila dilihat dari atas.

Sumber data per layar, sesuai engine saat ini (dicek 17 Des 2026 di `apps/engine/src` dan `packages/shared/src/aidlc/events.ts`):

| Layar | Sumber di log run | Sudah ada di engine? |
| --- | --- | --- |
| Software Engineer: file yang diubah | kejadian `edit` dengan `file` | Ya, nama file saja |
| Software Engineer: isi kode yang ditulis | event `edit` membawa `patch`: diff per file yang diambil engine dari git (`base..HEAD`) sesudah gerbang | **Dikerjakan (Alvien, 18 Des 2026, agent Haikal sudah jadi):** tim web menambahkannya sendiri, lihat bagian 12.11 "Isi kode nyata". |
| Konsol rak dan terminal: perintah tes | kejadian `command` dengan `command`, `exit`, `ms`, dan 20 baris terakhir keluaran di `text` (maks 2.000 karakter) | Ya |
| QA Engineer: tujuan yang dicek | jawaban QA (`verdict`, `findings` per kriteria dengan bukti) | Ya, setelah QA selesai; belum per kriteria saat berjalan |
| System Analyst: dokumen | file artefak run (spec, plan, tasks, acceptance test) | Ya, setelah file ditulis; belum saat sedang ditulis |

**Hover dan kartu agent.**

- Kursor di atas agent: label kecil di atas kepala berisi nama peran dengan titik warna perannya; kursor menjadi tangan. Tidak ada label tanpa hover (bagian 12.12.7 tetap).
- Klik agent: kartu di kanan atas berisi nama peran, status ("Working on <request>", "Free: no task on this request right now", atau "Person on this request" untuk Owner dan Approver), **Now** (kegiatan saat itu), **Last said** (kalimat terakhir di bubble), tombol **View screen** (POV monitor; mati bila agent tidak di mejanya, tidak ada untuk manusia) dan **Open live view →** (hanya agent yang bekerja di run itu).
- Kartu ikut berubah saat state berubah. **Urutan Esc (1.06, Alvien, 19 Des 2026, saran diterima):** Esc pertama mengembalikan kamera dari POV, Esc berikutnya menutup kartu, dan baru Esc sesudah itu keluar dari kantor. Aturan ini menggantikan "Esc pertama selalu keluar dari layar penuh" di bagian Layar penuh.

**Mockup 3D v2 (Alvien, 18 Des 2026, `.superpowers/scratch/review/kantor-3d-v2/`):** diselaraskan dengan keputusan terbaru, tanpa ada yang dibuang dari v1.

- Kursi persetujuan akhir untuk Admin (keputusan 31 direvisi).
- Agent bergiliran setelah G1 (0.63, diubah 1.06): UI/UX Designer bila ada task tampilan, lalu Software Engineer membangun. Map tes terkunci dibawa System Analyst dari meja bundar ke Software Engineer ("The 12 goals are now 12 tests, and they are locked.").
- Setelah CI, bila path sensitif tersentuh, Security Engineer membaca perubahan lalu menyerahkannya ke QA; temuan Low hanya dicatat untuk kartu persetujuan akhir. Monitor Security memakai bahasa biasa.
- Dashboard dinding menampilkan biaya run terhadap batasnya; bila lewat, teks peringatan "Cost $1.12, over the $1.00 cap" dengan ikon (0.64).
- Setelah persetujuan akhir: lampu di samping dashboard menyala hijau dengan bubble "Released: the change is live in the app"; varian rollback memakai lampu merah. Stepper dashboard berakhir di "Live".
- **Lampu rilis mengikuti aplikasi live (keputusan sesi design, 28 Des 2026; boleh diubah Alvien).** Sesudah request live, lampu menunjukkan keadaan versi itu sekarang, bukan hanya kejadian rilisnya: hijau selama sehat, padam bila orang mematikan aplikasinya (termasuk selama worker menyalakannya lagi), dan merah hanya bila aplikasinya diketahui bermasalah. Bila worker sudah lebih dari 3 menit tidak mengeceknya, keadaannya tidak diketahui: lampu padam dan kalimatnya mengatakan sejak kapan tidak dicek. Kalimat di bubble sama persis dengan panel "In production" di halaman request (bagian 8.6). Bila versi itu belum pernah dicek, atau sudah diganti rilis lain, lampu dan kalimatnya tetap dari log run. Tampilan diam dan pembaca layar mendapat kalimat yang sama sebagai teks.
- **Tidak ada yang bekerja (28 Des 2026).** Selama request antre atau worker mati, tidak ada agent yang mengetik, berdiri di konsol, atau berkumpul di meja bundar, dan lampu mesin uji tidak berkedip, apa pun tahap run-nya. Request antre: kata statusnya "Queued", agent yang punya langkah itu bebas (dan terlihat bekerja bila memang sedang mengerjakan request lain), dan alasannya ada di kartunya. Worker mati: kata statusnya "Waiting", agent menunggu di mejanya, dan satu baris di bawah judul berbunyi "The worker is off. This step starts over once it runs again.", karena garis peringatan halaman tertutup kantor. Giliran orang, run yang dijeda, dan run yang sudah selesai tidak berubah.
- Detail kecil: dispenser air bisa diklik. Dispenser jatuh, air tumpah dan menggenang, lalu OB masuk lewat pintu membawa pel dan ember, mendirikan dispenser (air galon tinggal sedikit), memasang papan "Wet floor", mengepel sampai kering, mengambil papan, dan keluar. Run tetap berjalan; dengan `prefers-reduced-motion` klik tidak melakukan apa pun; tanpa label atau penanda.

**Bubble chat diketik (Alvien, 18 Des 2026, mockup `.superpowers/scratch/review/kantor-3d/`):** kalimat di bubble muncul kata demi kata seperti diketik: tiap kata menyala 0,07 detik setelah kata sebelumnya (mulai 0,18 detik setelah bubble muncul), dengan kursor ketik tipis yang ikut di belakang kata terakhir lalu berkedip tiga kali dan hilang. Ukuran bubble tetap dari awal, jadi tidak melompat. Kalimat utuh ada di `aria-label`; dengan reduced motion kalimat langsung tampil lengkap tanpa kursor. Bubble yang sama tidak diketik ulang selama kalimatnya tidak berubah.

**Dashboard dinding.** Layar besar di dinding menampilkan ringkasan hari ini dengan angka yang sama dengan Home: Working now, Waiting for a person, Finished today, Spent today terhadap batas harian, dan tahap request yang difokuskan. Hover menampilkan "Today's summary · click to view"; klik membawa kamera ke depan layar sampai terbaca penuh, dengan tombol "Back to the office" dan Esc untuk kembali.

**Konsol rak (CI).** Rak server punya laci konsol: layar lipat dan keyboard. Saat pemeriksaan otomatis berjalan, Software Engineer berdiri di konsol dan menjalankannya; layar menampilkan perintah dan hasil tiap langkah (berjalan, lolos, gagal) dari kejadian `command`. Rak tidak memakai kertas.

**Detail ruangan.** Jam dinding mengikuti jam perangkat pengguna. Wajah karakter punya mulut, mata dengan pupil dan kilau, alis, dan gerak napas; arah mata dan alis hanya ambient, tidak menandai kegagalan. Keyboard bercahaya RGB, dispenser galon menghadap ke dalam ruangan, burung merpati di luar jendela. Serah terima antar agent tetap memakai map (bagian 12.12.3).

**Loader, intro menara, dan lantai 14 (Alvien, 19 Des 2026, mockup `.superpowers/scratch/review/tower-k3d7/`).** Menggantikan bagian di atas bila bertentangan.

- **Loader:** pengguna tidak pernah melihat adegan sedang dirender. Logo v2 muncul dengan animasi (kotak muncul, huruf N tergambar, titik muncul) dan teks langkah yang santai, bukan kalimat sistem (1.33; Alvien, 28 Des 2026: "untuk kalimat/kata di loadingnya jangan terlalu kaku, buat lebih fun seperti timnya masih jajan di kantin"): "The team is still at the canteen", "Someone is finishing their coffee", "Pulling the chairs back to the desks", "Waking up the monitors"; setelah 8 detik "The lift is slow today. Almost there." Dalam bahasa Indonesia: "Timnya masih di kantin", "Ada yang masih menghabiskan kopi", "Kursi ditarik kembali ke meja", "Monitor dinyalakan satu per satu", "Liftnya agak lambat hari ini. Sebentar lagi sampai." Teks ini suasana kantor saja: tidak menyebut pekerjaan request, karena adegannya belum tampil. Tetap tanpa tanda seru dan emoji. Adegan dibangun setelah loader tampil; loader tampil minimal 1,7 detik. Gaya loader terisolasi dari gaya halaman.
- **Transisi:** logo dan loader hilang, layar terang memudar seperti kepulan awan (lingkaran kabur yang menyebar), lalu adegan tampil.
- **Intro drone:** begitu awan memudar, drone berada di atas sisi barat menara, miring sekitar 35 derajat ke bawah; seluruh gedung terlihat di area aman layar (tidak tertutup kartu atas dan bar bawah, menyesuaikan ukuran layar). Tanpa jeda, drone turun mendekat dalam satu gerakan sekitar 4,6 detik dengan bidikan terkunci di gedung; lantai di atas 14 terpotong seperti maket saat drone melewatinya; berakhir di sudut kantor yang disetujui. Tombol Skip intro dan Esc. Tombol "Replay intro" di bar kanan atas memutarnya lagi dari awan loader (1.42; Alvien, 30 Des 2026: "tombol di animasi 3d untuk mengulang intro, bikin simple aja"). Di produk: sekali per sesi dan dilewati dengan `prefers-reduced-motion`; jam intro memakai waktu per frame, bukan jam dinding, dan tidak terlewat bila adegan siap lebih lambat dari loader.
- **Menara Bank Mega (referensi hanya foto 2021 ke atas):** 26 lantai, kaca biru-toska, sisi lengkung seperti layar di samping, ujung sempit (kolom persegi dengan logo M) menghadap Jl. Kapten Tendean, silinder bulat bercincin dengan helipad (tanpa helikopter) di ujung lain, atap melengkung, bagian lengkung menonjol tepat di bawah tulisan allobank di lantai teratas, sisi belakang kisi putih. Logo dan tulisan sama dengan berkas vektornya, bukan tiruan (Alvien, 28 Des 2026: "logo bank mega dan allo banknya harus 1:1 ya dan presisi gambarnya"); lihat "Seperti yang dibangun" di bawah.
- **Sekitar menara:** gedung Trans Media (kisi putih, kanopi atap lebar, huruf TRANS, tiang putih ramping), gedung abu-abu dan oranye di sebelahnya, busway layang Transjakarta Koridor 13 dengan bus di depan gedung, Halte Tegal Mampang di permukaan jalan, LRT samar di kejauhan (hanya saat intro), permukiman Mampang beratap genteng, deretan pohon. Mode gelap: jendela menyala.
- **Letak yang sebenarnya (28 Des 2026, menggantikan letak di mockup bila berbeda; dicek sesi Kantor 3D dari foto 2024-2025 dan jarak di OpenStreetMap):** gedung Trans di **selatan** menara, tersambung jembatan, muka dan huruf TRANS menghadap utara ke Jl. Kapten Tendean, dengan gedung tambahan 10 lantai di belakangnya. Kantor Datacomm dan kantor cokelat-oranye, masing-masing sekitar 10 lantai, di **timur**. Busway Koridor 13 **turun ke permukaan jalan** di depan menara dengan Halte Tegal Mampang di sana; jalan layang mobil baru naik lebih ke timur. Gedung tinggi hanya di **utara**, di seberang jalan; barat, selatan, dan tenggara berisi rumah satu dan dua lantai. Dari kamera kantor huruf TRANS tertutup dinding belakang, yang terlihat hanya tiang dan kisi bulatnya.
- **Kompleks, taman, dan jalan (Alvien, 31 Des 2026: "didepan gedung itu ada taman coba lo cari referensinya", "jangan mengada ngada", lalu "jalan, kendaraan di jalan dan flyover buswaynya juga"):** menggantikan letak di atas bila berbeda. Taman ada di antara menara dan Jl. Kapten Tendean, sekitar 42 x 16 m: sebaris pohon kecil bulat di tepi jalan, baris yang lebih rapat di belakangnya, jalan setapak yang mengikuti lengkung menara, dan bedeng pagar tanaman. Sumbernya citra satelit Esri 2017 sampai Juli 2025, foto Wikimedia 2022 sampai 2025, dan jarak di OpenStreetMap; ketelitian letak sekitar 8 m. Kompleks sedikit dipadatkan arah utara-selatan karena menara di adegan lebih ramping dari aslinya. Jenis tanaman tidak terlihat di acuan, jadi memakai bentuk umum; bangku dan air mancur tidak dibuat karena tidak ada buktinya. Di seberang jalan berdiri rangka gedung yang belum jadi, sesuai citra Juli 2025. Lalu lintas berjalan di kiri (jalur sisi menara ke barat), flyover busway koridor 13 turun di depan menara, dan haltenya bernama Tegal Mampang. Yang belum bisa dipastikan dari acuan: sisi selatan dan ujung barat halte, bentuk kolom flyover, warna trotoar, dan letak persis tiang lampu. Semuanya memakai gaya clay (bagian 12.12.6), dan malamnya dibuat cukup terang supaya taman dan jalan terbaca.
- **Seperti yang dibangun (28 Des 2026):** langkah loader mengikuti kejadian nyata: kodenya datang, adegan dibangun, shader disiapkan, gambar pertama siap. Kantornya dibuat per bagian (kota, puncak menara, ruangan, orang) dengan giliran untuk halaman di antaranya, supaya loader tidak tertahan satu jeda panjang; ditutup di tengah jalan, yang sudah dibuat dikembalikan. Setelah 8 detik judul dan tombol kembali naik ke atas loader supaya orang bisa keluar; Esc selalu bisa. Latar loader memakai warna latar aplikasi. Tombol dan kartu atas sudah tampil selama drone turun; Skip intro di kanan bawah. **Logo:** garis luar kedua logo diambil dari berkas vektor di Wikimedia Commons (sumbernya tercatat situs resmi kedua bank) dan dicocokkan dengan gambar di allobank.com; warnanya persis (allo #FFB003, bank putih seperti versi untuk latar gelap; M lima warna #FFCA08, #FA9D1C, #F37022, #9E9FA3, #636466). Di gedung keduanya huruf timbul, dengan ukuran dan letak menurut foto 2022: tulisan **rata** mengikuti lantai (di mockup miring mengikuti atap), M di puncak kolom pada sisi lengkung **dan** sisi Jl. Kapten Tendean. Malam hari jendela di belakang logo tidak menyala. **LRT tidak dibuat:** jalurnya yang sebenarnya di Jl. Gatot Subroto ada di belakang drone dan tidak pernah masuk gambar. "Sisi barat" di atas mengikuti sebutan mockup; menurut letak yang sebenarnya itu sisi timur.
- **Kantor di lantai 14:** bentuk lantai mengikuti denah gedung (ujung silinder setengah lingkaran berdinding kaca, sisi lengkung, ujung kolom). Pintu dan lorong dihapus; **lift satu-satunya jalan masuk dan keluar** untuk orang yang membawa request, OB, dan semua yang datang atau pergi (pintu lift bergeser 0,6 detik, memudar dengan reduced motion; tanpa papan nomor lantai, hanya lampu kecil). **Satpam** berseragam biru tua berdiri di samping lift, menyapa yang keluar; bukan agent, tanpa kartu. Logo New Order di dinding diganti tiga lemari gantung kayu muda (mengubah keputusan 33 butir 7 untuk dinding Kantor 3D saja). Ruang kaca SE, Security, QA ditutup di sisi timur dengan satu jalan masuk. Dua lemari abu-abu menempel di dinding belakang.
- **Pojok baru untuk agent menganggur:** pantry (mesin kopi, kulkas, wastafel, kursi bar, dan dispenser galon yang pindah ke sini), meja pingpong (dua pemain), pojok baca (rak buku, kursi berlengan, lampu). Dispenser jatuh tetap berlaku; OB datang dan pergi lewat lift.
- **Drag agent ke kegiatan:** agent yang menganggur bisa ditarik ke arcade, foosball, pingpong, kopi, air, kursi baca, atau mejanya. Klik biasa (gerak di bawah 6 px) tetap membuka kartu agent; hover sama seperti sebelumnya. Saat ditarik, tempat yang bisa dituju bercincin hijau, yang terisi abu-abu; dilepas di tempat sah, agent berjalan ke sana; di tempat lain kembali; Esc membatalkan. Pingpong dan foosball menunggu pemain kedua 10 detik. Agent yang sedang bekerja tidak bisa ditarik: "Busy now" muncul sebentar di label nama di atas kepalanya, hanya saat dicoba ditarik; kartunya tidak menulis apa pun tentang itu. Pekerjaan selalu menang: agent yang dapat tugas kembali ke mejanya. Hanya tampilan, tidak mengubah run. Cincin pojok baca dibuat lebih besar daripada di mockup supaya terlihat di sekeliling kursinya. Kartu agent yang menganggur punya **satu tombol "Send to"** (bukan enam tombol kecil seperti di mockup) yang membuka menu berisi keenam tempat, ditambah "Back to their desk" bila ia sedang tidak di mejanya. Menu ini satu-satunya cara tanpa mouse, jadi harus lengkap dengan keyboard dan pembaca layar: tempat yang tidak bisa dipilih tetap bisa dicapai tombol panah dan menyebut alasannya ("Here now", "In use", "Being cleaned"), Enter di situ tidak melakukan apa pun, Esc menutup menu lalu kartunya, dan hasilnya diucapkan ("Security Engineer: On a break: arcade").

**Suasana menurut jam (Alvien, 31 Des 2026: "gelap terangnya animasi 3d bisa disetting berdasarkan jam? misal kalo pagi suasananya gimana, siang gimana, sore dan malam gimana", lalu "kalau malam sekarang keliatannya terlalu gelap bisa diterangin dikit kaya ada sinar bulannya gitu").** Cahaya kantor mengikuti jam perangkat, sama dengan jam dindingnya, dan tidak lagi mengikuti tema aplikasi:

- Pagi (05.30): matahari rendah kekuningan. Siang (10.00): putih terang. Sore (15.30): jingga dari sisi lain, lampu kantor lebih terang. Malam (18.15): sinar bulan kebiruan yang lebih terang dari malam sebelumnya, jendela dan lampu jalan menyala. Bulannya terlihat saat kamera mengikuti orang yang baru datang. Warna langit datar, tanpa gradasi.
- Pagi, siang, dan sore berpindah halus dalam 3 detik. Ke dan dari malam adegannya dibangun ulang, karena lampu dan jendela yang menyala dibuat bersama adegannya: gambar terakhir tetap tampil sampai yang baru siap, lalu memudar, tanpa loader dan tanpa intro.
- Pilihan **Otomatis / Pagi / Siang / Sore / Malam** ada di menu ⋯ kantor ("Suasana"), diingat di perangkat. Tidak ada di atas gambar diam (Still).

**Kualitas tampilan.** Pilihan **High / Auto / Low / Still** di menu ⋯ kantor, diingat di perangkat:

- High: resolusi penuh dan bayangan diperbarui tiap frame.
- Auto (bawaan): mulai tajam; bila patah-patah, frekuensi bayangan dikurangi dulu, lalu resolusi turun paling rendah 1,25×.
- Low: tanpa bayangan, resolusi 1,25×.
- Still: gambar diam tanpa scene 3D, pilihan terendah (bagian 12.12.7). Menu yang sama membawa kembali ke scene.

Pengukuran di laptop Alvien (GPU AMD Radeon terintegrasi, mockup sambil browser lain merender): High sekitar 10 fps, Auto sekitar 10 fps, Low sekitar 15 fps. Angka ini kasar dan belum diukur di build aplikasi.

#### 12.12.8 Batasan teknis

- Kantor 3D adalah **fitur tambahan** untuk transparansi bagi orang awam, bukan pengganti tampilan 2D. Semua informasi di 3D juga tersedia di halaman 2D (Detail run, Log).
- 3D hanya **mencerminkan state**: setiap gerak berasal dari satu kejadian di log run. Tidak ada aksi yang dikarang.
- Dimuat terpisah (`next/dynamic`, `ssr: false`) agar tidak melanggar batas first-load JS 300 KiB (`AGENTS.md` §9).
- Ada versi diam untuk `prefers-reduced-motion` dan perangkat lemah: adegan diganti ilustrasi statis per tahap dengan teks narasi yang sama.
- Library 3D: **three.js 0.187.0, disetujui Alvien (17 Des 2026)**, sudah terpasang dan dipin di `apps/web/package.json`. Hanya modul Kantor 3D yang mengimpornya, lewat `next/dynamic` (`AGENTS.md` §5, §9).

#### 12.12.9 Belum diputuskan

- ~~Sumber aset karakter dan animasi~~ **Diputuskan (Alvien, 17 Des 2026): dibuat sendiri oleh tim**, jadi lisensi milik sendiri dan biaya aset hanya waktu pembuatan. Gaya visualnya clay sejak 31 Des 2026, dengan kegiatan karakter tetap rinci (bagian 12.12.6).
- ~~Bentuk penanda AI pada karakter agent~~ **Diputuskan (Alvien, 17 Des 2026):** tidak ada penanda AI, hanya penanda peran (bagian 12.12.6).
- ~~Mode putar ulang run~~ **Diputuskan (Alvien, 17 Des 2026): dibangun.** Run yang sudah selesai atau diparkir dapat diputar ulang dari Detail run: kamera mengikuti kertas permintaan dari kedatangan sampai merge (atau sampai titik parkir), dari log kejadian run tanpa data baru. Dapat dijeda, dipercepat, dan dilewati per adegan; dengan `prefers-reduced-motion` tampil sebagai urutan gambar diam per adegan. **Seperti yang dibangun (29 Des 2026):** menu ⋯ kantor yang dibuka dari Detail run punya "Replay the request" bila request sudah selesai atau dijeda dan seluruh lognya terbaca. Satu adegan per langkah dan per giliran agent, dibaca ulang dari log. Bar di bawah berisi nama adegan, urutannya, jeda, kecepatan (1×, 2×, 4×), adegan berikutnya, dan keluar. Bentuknya seragam dengan dua bar di atas (Alvien, 29 Des 2026: "seragam kan aja"): tinggi 40 px, garis pemisah antar kelompok, jeda dan putar berupa ikon dengan nama saat disorot. Kamera ikut Owner masuk, lalu map request; adegan berganti sendiri setelah serah terimanya selesai. Pada tampilan diam, adegan berganti lewat tombol. Aktivitas langsung, request lain, dan keadaan aplikasi sekarang tidak ikut tampil.
- ~~Daftar awal kegiatan santai~~ **Diputuskan (Alvien, 17 Des 2026):** tabel di bagian 12.12.7.
- **Isi kode di layar Software Engineer: dikerjakan (Alvien, 18 Des 2026),** sesudah agent Haikal jadi, oleh tim web sendiri (bagian 12.11 "Isi kode nyata"). Monitor 3D memakai data yang sama.

### 12.13 Kontrak data kartu keputusan (untuk mesin agent dan API)

Bagian ini adalah pegangan pengerjaan keputusan 24 di mesin agent, worker, dan API. Prinsip: kartu hanya menampilkan dan menyarankan dari data terstruktur; teks bebas (markdown) tidak pernah diurai untuk mengambil keputusan. Data yang tidak ada atau tidak valid berarti kartu tidak memberi rekomendasi, dengan alasannya, bukan menebak (fail closed).

**1. Goal Baseline terstruktur (untuk kartu G1).** Selain `goal-baseline.md`, System Analyst menulis versi terstruktur yang divalidasi skema seperti verdict QA:

| Field | Isi | Ditampilkan sebagai |
| --- | --- | --- |
| `build` | Satu kalimat: apa yang akan dibuat | "Yang akan dibuat" |
| `criteria[]` | Kriteria penerimaan bernomor, sama dengan tes terkunci | "Dianggap selesai kalau" |
| `notIncluded[]` | Yang sengaja tidak dikerjakan | "Tidak termasuk" |
| `fields[]` | Bidang yang tersentuh (frontend, backend, database, DevOps) | Detail teknis; semua bidang dikerjakan Software Engineer (1.01); dipakai untuk label bidang di monitor Kantor 3D dan untuk memuat skill yang sesuai |

Disimpan bersama run dan dikirim di detail run. Versi terstruktur diikat ke `baselineVersion` yang sama: G1 menyetujui keduanya sekaligus. Tidak ada atau tidak valid: kartu G1 menampilkan "Rencana belum tersedia dalam bentuk ringkas" dan tautan ke dokumennya.

**2. Hasil pemeriksaan bukti (untuk kartu G2).** Worker menyimpan fakta evidence bundle di run, bukan hanya di markdown, dan API mengirimnya di detail run:

| Fakta | Isi |
| --- | --- |
| `ci` | Lulus atau gagal, ronde ke berapa |
| `qa` | Verdict dan status per kriteria (terpenuhi atau tidak, dengan bukti singkat) |
| `lockedUnchanged` | Tes terkunci tidak berubah sejak G1 |
| `configUnchanged` | `.aidlc/` dan konfigurasi project tidak berubah |
| `safety` | Pemeriksaan keamanan dan kill switch |
| `files[]` | File yang berubah dengan jumlah baris |
| `risk` | Risiko hasil triage |

Rekomendasi G2 (keputusan 24) hanya dihitung dari fakta ini. Satu fakta tidak ada: "Hasil pemeriksaan belum tersedia", tanpa rekomendasi. Stage `verified` dan verdict PASS saja tidak cukup sebagai bukti.

**3. Jawaban yang disarankan (untuk pertanyaan agent).** Skema pertanyaan (bagian 5.4) mendapat `suggested` (nomor pilihan, opsional) dan `suggestedWhy` (satu kalimat). Kartu menandai pilihan itu "Disarankan AI" dan memilihnya lebih dulu; jawaban tetap ditekan Owner. Saran tidak pernah diberikan untuk pertanyaan yang mengubah cakupan atau tes terkunci.

**4. Agent pemeriksa G1 (tahap 2).** Peran terpisah dari System Analyst, dengan prompt sendiri dan alat hanya-baca. Masukan: permintaan asli dan Goal Baseline terstruktur. Keluaran tervalidasi: `recommend` (`approve` atau `change`, tidak pernah `reject`), `reasons[]` (2 sampai 3), `check[]` (hal yang tetap perlu dicek manusia). Biaya per keputusan dicatat di run dan diukur sebelum dipakai di repo pilot; panggilan nyata hanya dengan izin pemilik.

**5. Riwayat "sesuai rekomendasi AI".** Tabel `aidlc_decisions` mendapat kolom `followed_recommendation` (boolean, boleh kosong). Nilainya dihitung server dengan aturan yang sama seperti kartu pada saat keputusan, bukan dikirim browser: `true` bila pilihan sama dengan rekomendasi, `false` bila berbeda, kosong bila tidak ada rekomendasi. Persentase `true` dari keputusan yang punya rekomendasi masuk Metrik (bagian 11) sebagai tanda persetujuan yang hanya formalitas. Migrasi bersifat menambah saja (disetujui Alvien, 17 Des 2026).

**6. Bentrok saat merge.** Penyebab parkir baru `mergeConflict` (bagian 7). Kartu keputusan memakai pola run diparkir: "Yang terjadi: perubahan ini bentrok dengan run lain yang sudah masuk ke aplikasi", "Sekarang: tidak ada yang masuk ke aplikasi". Rekomendasi: buat rencana baru dari `main` terbaru bila replan tersisa; selain itu tanpa rekomendasi. Saat sinkron sebelum merge berjalan, mode jaring menunjukkan CI dan QA bekerja lagi dengan keterangan "Diuji ulang dengan versi aplikasi terbaru".

**7. Serah terima.** Status pengerjaan setiap butir bagian ini, siapa yang mengerjakan, dan yang belum dicoba dengan Claude sungguhan ada di [handoff-mesin-agent.md](handoff-mesin-agent.md).

## 13. Kebutuhan fungsional dan kriteria penerimaan

Prioritas: M = Must, S = Should, C = Could.

### 13.1 Interface simulasi (tahap sekarang)

| ID | Kebutuhan | Prio | Kriteria penerimaan |
| --- | --- | --- | --- |
| FR-UI-01 | Triage memilih jalur | M | Request berisiko rendah masuk jalur ringan dan tidak melewati Planner dan G1; request high-risk selalu jalur penuh; alasan triage tampil |
| FR-UI-02 | Pengalih orang (simulasi) | M | Orang aktif dapat dialihkan; keputusan G1 dan G2 oleh pengirim request atau Product Owner/Admin project; tombol lain tampil terblokir dengan alasan |
| FR-UI-03 | Siapa memutuskan G2 | M | Sejak 0.78 tidak ada pemisahan tugas: pengirim request boleh memutuskan G1 dan G2 request-nya sendiri; Admin boleh memutuskan di project mana pun (bagian 4.4). Superadmin juga, tanpa perlu peran project (1.43) |
| FR-UI-04 | Retry CI cascade | M | CI gagal memicu retry; setelah 2 putaran gagal, run diparkir |
| FR-UI-05 | Rework dan replan | M | QA FAIL memicu rework maks 2; setelah habis, replan 1 kali (jalur penuh); setelah habis, run diparkir |
| FR-UI-06 | Verdict QA empat nilai | M | INCONCLUSIVE dan BLOCKED langsung memarkir run; tidak ada jalur INCONCLUSIVE ke G2 |
| FR-UI-07 | Timeout gate | M | Simulasi timeout G1 memarkir run; timeout G2 menandai eskalasi tanpa auto-approve |
| FR-UI-08 | Evidence bundle | M | Layar G2 menampilkan 8 bagian dengan urutan bagian 12.6; komentar AI terakhir |
| FR-UI-09 | Layar run diparkir | M | Menampilkan penyebab, batas yang habis, dan pilihan tindak lanjut |
| FR-UI-10 | Metrik di area admin | S | VDR, CVD, pass^3, False PASS QA, menit manusia dihitung dari data simulasi dan berlabel "simulasi" |
| FR-UI-11 | Penanda simulasi | M | Setiap layar menyatakan bahwa agent, CI, dan repo tidak berjalan sungguhan |
| FR-UI-12 | Tahap deploy dan G3 | M | Sesudah merge: staging sehat menampilkan keputusan G3 dengan alamat staging; rilis menjalankan production dan cek kesehatan; production tidak sehat memicu rollback; "Roll back" manual tersedia sesudah live; proyek tanpa deploy berhenti di merge dengan keterangan (bagian 8.6) |
| FR-UI-13 | Kill switch simulasi | C | Admin bisa menghentikan semua run aktif; run berstatus `killed` |
| FR-UI-14 | Reset data simulasi | S | Satu aksi admin untuk menghapus run simulasi atau demo di database, dengan konfirmasi; run Live tidak ikut terhapus |
| FR-UI-15 | Menu mengikuti peran | M | Hanya Admin organisasi melihat grup Admin; Admin tidak bisa memutuskan G1 atau G2 kecuali juga memegang peran itu di project |
| FR-UI-16 | Skenario gagal | S | Pengaturan simulasi dapat memicu CI gagal 2x, QA FAIL 3x, QA INCONCLUSIVE, QA BLOCKED, dan G1 timeout; tiap skenario berakhir di status yang sesuai bagian 7 |
| FR-UI-17 | Halaman admin baca | S | Kebijakan, Agent dan model, Biaya, Audit run tampil dari data simulasi, read-only |
| FR-UI-18 | Ringkasan bahasa awam | S | Tab Ringkasan di Detail run menjelaskan status tanpa istilah teknis (misalnya "Software Engineer is fixing the code, try 2 of 2") |
| FR-UI-19 | Kantor 3D: storyboard (dibuka lewat tombol "Lihat 3D", dibangun paling akhir) | C | Setiap tahap bagian 12.12.4, termasuk jalur ringan dan cabang masalah, terpicu oleh kejadian log yang sesuai; agent ke meja bundar hanya saat run baru dan saat manusia dibutuhkan; retry dan rework tidak memanggil ke meja; sinematik hanya diputar saat Owner diklik |
| FR-UI-20 | Kantor 3D: fokus urgensi (dibangun paling akhir) | C | Run yang difokuskan mengikuti urutan bagian 12.12.5; pilihan manual dihormati; run lain yang lebih mendesak memunculkan pemberitahuan, bukan pindah fokus |
| FR-UI-21 | Live coding view | M | Tombol See the work di panel kanan mode jaring (setelah meja diklik) atau tab Aktivitas membuka live coding view sesuai bagian 12.11 (strip Working now, pohon file, editor dengan animasi edit, terminal besar, pikiran kerja, status bar, serah terima otomatis); read-only; berlabel simulasi |
| FR-UI-23 | Mode jaring per run | M | Tab Alur menampilkan stepper sebagai bawaan dan punya pilihan Jaring; jaring berbentuk meja kerja yang melebar ke samping (bagian 12.10.1), kolom tersambung langsung dengan garis lengkung tanpa jalur melintang di bawah, Orchestrator tidak ditampilkan dan kejadian sistem berlabel "oleh sistem"; meja yang tidak dipanggil berlabel "Tidak ditugaskan"; garis berlabel artefak; loop dengan counter; simpul tak terlibat redup; klik simpul membuka live coding view |
| FR-UI-24 | Beranda lengkap | M | Beranda menampilkan, berurutan: kotak keputusan bertipe, ringkasan angka (project aktif, run berjalan per tahap, menunggu manusia, diparkir, selesai, biaya), kartu project, run yang sedang berjalan, dan aktivitas terbaru dengan penanda sejak kunjungan terakhir; setiap angka dapat diklik dan cocok dengan halaman lain |
| FR-UI-25 | Jaring gabungan | S | Halaman Metrik (area admin) menampilkan jaring semua run dalam periode terpilih; tebal garis sesuai frekuensi serah terima; klik garis menampilkan run yang dihitung |
| FR-UI-26 | Aksesibilitas jaring | M | Simpul dan garis dapat difokus dengan keyboard, punya nama untuk screen reader, dan tetap terbaca tanpa animasi; di lebar minimum desktop tidak ada scroll horizontal halaman |
| FR-UI-27 | Project dan anggota | M | Project punya daftar anggota dengan peran; Product Owner atau Admin aplikasi dapat menambah, mengeluarkan, dan mengubah peran; peringatan bila project tidak punya Product Owner (keputusan 31: tiga peran Admin, Product Owner, Member; minimal 1 Product Owner per project) |
| FR-UI-28 | Keputusan multi-orang | M | Keputusan tampil untuk semua anggota berwenang; setiap G2, termasuk high-risk, diputuskan satu orang dari pengirim, Product Owner, atau Admin; satu penolakan menghentikan dengan alasan wajib; aksi kedua setelah keputusan mendapat pesan siapa yang sudah memutuskan |
| FR-UI-29 | Persetujuan terikat versi | M | Persetujuan G1 gugur bila Goal Baseline berubah; persetujuan G2 gugur bila commit berubah |
| FR-UI-30 | Delegasi dan eskalasi | S | Anggota dapat mendelegasikan peran untuk periode tertentu; keputusan melewati SLA dieskalasi ke Admin aplikasi tanpa persetujuan otomatis |
| FR-UI-31 | Request baru sederhana | M | Modal Request baru dua langkah: cerita bebas dengan lampiran dokumen opsional, lalu periksa sebelum kirim dengan ukuran perubahan dari hasil triage dan pemutusnya (diringkas di 1.32) |
| FR-UI-32 | Detail run v2 | M | Sejak Detail run v2 (18 Des 2026) dan 0.95: empat kartu ringkasan, kartu Keputusan dengan baris Room left, lalu tab Flow, Activity, Files; tanpa panel kanan; biaya di kartu Spent |
| FR-UI-33 | Transparansi berlapis | M | Setiap run punya lapis L1 sampai L4 (bagian 12.0); bukti sistem dan penjelasan agent diberi tanda berbeda; kartu kegagalan berisi enam baris |
| FR-UI-34 | Ganti bahasa | M | Kontrol EN/ID di kaki sidebar (di atas baris akun; di menu akun saat sidebar diciutkan) mengganti bahasa seluruh `/aidlc` tanpa memuat ulang halaman penuh dan tanpa kedip; pilihan tersimpan di preferensi pengguna dan bertahan setelah keluar-masuk (bagian 12.1) |
| FR-UI-22 | Kantor 3D: fallback (dibangun paling akhir) | C | Dengan `prefers-reduced-motion` atau tanpa WebGL, tampil ilustrasi statis per tahap dengan narasi yang sama |

### 13.2 Pipeline PoC nyata (tahap berikutnya, di repo pilot)

| ID | Kebutuhan | Prio | Kriteria penerimaan |
| --- | --- | --- | --- |
| FR-PL-01 | Pemicu label `agent-ok` | M | Hanya maintainer yang bisa memicu; issue di-snapshot dan disanitasi |
| FR-PL-02 | Tiga job terpisah | M | Job agent tidak punya token write (diverifikasi dari log permission) |
| FR-PL-03 | Gate deterministik | M | PR yang mengubah tes terkunci atau `.github/` ditolak gate |
| FR-PL-04 | Batas per run | M | `--max-turns`, `--max-budget-usd`, `timeout-minutes` terpasang di setiap job agent |
| FR-PL-05 | Evidence bundle di PR | M | Deskripsi PR memuat 8 bagian evidence bundle |
| FR-PL-06 | Audit di luar agent | M | Setiap run punya log Actions dan log proxy yang bisa ditelusuri dari PR |
| FR-PL-07 | Kill switch | M | Label kill switch menghentikan job berikutnya di semua run |
| FR-PL-08 | Interface membaca GitHub | S | Setelah E4, modul `aidlc` menyinkronkan state run dari GitHub ke database; web tetap membaca dari API |

### 13.3 Kebutuhan non-fungsional

| ID | Kebutuhan |
| --- | --- |
| NFR-01 | Fail-closed: semua error di gate, classifier, atau proxy berakhir park atau deny |
| NFR-02 | Tidak ada secret, token, atau data pribadi asli di log, URL, pesan error, atau data simulasi |
| NFR-03 | Interface mengikuti standar repo (`AGENTS.md`, `docs/standards/ui-standard.md`), terang dan gelap, dengan pengecualian perangkat: hanya desktop (laptop atau PC), desktop-first dari lebar minimum 1280 (ditetapkan, 19 Des 2026) sampai 1440 ke atas; di bawah lebar minimum tampil pemberitahuan, bukan tata letak yang dipaksa mengecil (bagian 12.1) |
| NFR-04 | Setiap keputusan manusia tercatat: siapa, kapan, gate, keputusan, alasan |
| NFR-05 | Logika alur di `model.ts` tetap murni (tanpa React) dan punya unit test untuk setiap transisi dan batas |
| NFR-06 | Transparansi: setiap layar dan fitur baru diperiksa terhadap TR-01 sampai TR-12 (bagian 12.0) sebelum dinyatakan selesai |

## 14. Keputusan terbuka

| No | Keputusan | Usulan |
| --- | --- | --- |
| 1 | Repo pilot | **Diputuskan (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`):** repo latihan fiktif di laptop ini dulu; repo tim dan GitHub Actions menyusul setelah L2 lolos |
| 2 | Hubungan board V4 dan roadmap | V4 sebagai konsep target, Blueprint B sebagai jalur PoC, Blueprint C bila pemicu muncul |
| 3 | Reviewer non-author high-risk bila Developer berhalangan | Terjawab: pemisahan tugas dihapus di 0.78; Product Owner dan Admin menjadi cadangan pemutus (aturan persetujuan 1.09) |
| 4 | Anggaran L2 | **Diputuskan (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`):** 20 tugas x 3 run, batas total $300; berhenti dan lapor ke Alvien bila tercapai. Setiap run nyata tetap minta izin dulu |
| 5 | Reviewer vendor kedua | Dipertahankan sebagai hipotesis yang diuji, atau dihapus dari PoC |
| 6 | SLA keputusan Owner sebelum diparkir, dan ambang naik otonomi | SLA diputuskan di keputusan 16; ambang naik otonomi: tidak ada kenaikan otonomi selama PoC, semua gerbang tetap oleh manusia; dibahas lagi sesudah target bagian 11.1 tercapai (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`) |
| 7 | Satu aplikasi atau dua website untuk area admin | Satu aplikasi, dua area berbasis peran (bagian 12.2) |
| 8 | Visual utama alur: 3D atau 2D | Stepper sebagai tampilan bawaan, mode jaring 2D sebagai tampilan kedua. **Kantor 3D dibangun (Alvien, 17 Des 2026), paling akhir dalam urutan interface:** Beranda dan Detail run, Project, Request baru, elemen global, sisa Detail run, area admin, lalu Kantor 3D. Sebelum mulai, empat hal di bagian 12.12.9 diputuskan dulu (bagian 12.5, 12.10, 12.12) |
| 9 | Akun yang dipakai agent | **Diputuskan (Alvien, 16 Des 2026):** langganan Claude Code milik pemilik untuk run lokal (tahap mesin E2 dan E3), dengan izin pemilik per batch; API key Console dengan spend limit workspace, atau paket Team/Enterprise organisasi, untuk CI di GitHub Actions (E4). Alasan: langganan berbagi kuota dengan pemakaian pribadi, tidak punya batas biaya yang mengikat, terikat ke satu orang, dan ditujukan untuk pemakaian individu; CI repo tim butuh batas biaya pasti dan akun milik organisasi |
| 10 | Perangkat pengguna | **Diputuskan (Alvien, 16 Des 2026):** hanya desktop (laptop atau PC), tanpa tata letak ponsel atau tablet; lebar minimum 1280 (ditetapkan, 19 Des 2026) (bagian 12.1) |
| 11 | Struktur area kerja | **Diputuskan (Alvien, 16 Des 2026):** tiga halaman (Beranda, Project, Detail run), Beranda dengan informasi lengkap termasuk jumlah project aktif; metrik pindah ke area admin (bagian 12.4). **Direvisi (Alvien, 17 Des 2026):** lima menu (Home, Decisions, Requests, Projects, Help) dan grup Admin empat menu (Insights, Audit, People and access, Settings) |
| 12 | Keputusan oleh banyak orang | **Diputuskan (Alvien, 16 Des 2026):** project punya banyak anggota; aturan bagian 4.4. Jumlah persetujuan G2 diubah menjadi satu orang oleh keputusan 23. SLA dan tujuan eskalasi: keputusan 16 |
| 13 | Agent per bidang | **Direvisi (Alvien, 17 Des 2026):** bawaannya kode ditulis **satu Software Engineer**. ~~Agent tambahan bisa ditambahkan sesuai kebutuhan~~ **Dicabut (Alvien, 19 Des 2026: "full stack itu software engineer nya jadi database dan devops juga dikerjain sama dia", dan "jumlah meja sesuaikan dengan agent yang sudah kita setujui yaitu ada 8"): tidak ada agent tambahan; Software Engineer mengerjakan semua bidang dan jumlah agent tetap delapan** (enam sejak 1.06, keputusan 26). Catatan lama: per project lewat `/aidlc/admin/agents` (misal Database Engineer, DevOps Engineer). **Direvisi (Alvien, 19 Des 2026: "untuk yang fe dan be digabung jadi software dev"): tidak ada Frontend Developer atau Backend Developer terpisah; frontend dan backend selalu ditulis satu Software Engineer**, sejalan dengan uji gabung vs pisah di bawah (pemisahan tidak menambah hasil jadi, 1,1 kali biaya, ronde CI tiga kali). Setiap agent tambahan punya: nama peran dunia nyata (keputusan 19), folder yang boleh ditulisnya, aturan atau skill khususnya, dan model. Aturannya: (1) dipanggil hanya bila Goal Baseline menyebut bidangnya (`fields[]`, bagian 12.13); bidang tanpa agent tambahan dikerjakan Software Engineer; (2) dalam satu run hanya satu agent yang menulis kode pada satu waktu, bergiliran, mengikuti kontrak yang dikunci sebelum G1; (3) pembagian dijalankan Orchestrator (kode deterministik); (4) agent tambahan dimulai sebagai percobaan dan dibandingkan dengan Software Engineer di task yang sama (hasil jadi, biaya per hasil jadi, ronde CI), tiap batch dengan izin pemilik karena memakan kuota. **Dasar:** uji gabung vs pisah (skrip dan catatan lengkap di folder lokal yang tidak masuk repo; kriteria ditulis sebelum hasil): A satu Software Engineer vs B Backend Developer lalu Frontend Developer bergiliran, 4 tugas x 3 ulangan per cara di aplikasi contoh fiktif, model sonnet. A 12/12 merge, $0,160 per hasil jadi, ronde CI 0,08; B 12/12 merge, $0,176 per hasil jadi (1,1 kali A), ronde CI 0,25; dua permintaan di satu project bentrok saat merge di kedua cara (2/2 dan 2/2). Pemisahan tidak menambah hasil jadi di repo kecil, jadi tidak dijadikan bawaan **[EKSPERIMEN]**. Batasan: repo kecil dan fiktif, persetujuan disimulasikan. **Interface:** mode jaring menampilkan meja Software Engineer ditambah meja setiap agent tambahan project itu; yang tidak dipanggil di run ini bertanda "Tidak ditugaskan". **Pengerjaan mesin agent diserahkan ke Haikal** |
| 14 | Run paralel | **Diubah (1.08; Alvien, 19 Des 2026: "kalau ngga per area aja", "jadi setiap project bisa jalan dan di dalam project itu tiap area/part bisa jalan", "setuju"):** semua project berjalan bersamaan, dan di dalam satu project setiap part berjalan bersamaan. Satu part mengerjakan satu run pada satu waktu; run lain di part yang sama antre urut masuk, paling banyak 5 per part. Run yang menyentuh lebih dari satu part atau kode bersama dikerjakan sebagai seluruh aplikasi: mendapat giliran berikutnya: begitu ia antre, request baru di part mana pun antre di belakangnya; run yang sedang jalan dibiarkan selesai, lalu ia berjalan sendirian, lalu sisanya (1.10, mencegah request seluruh aplikasi tidak pernah dapat giliran). Bila rencana yang melebar ke part yang sedang dipakai baru terlihat di G1, run itu otomatis menunggu run di part tersebut selesai; tidak ada pilihan "Run together anyway" (1.10). Batas global 2 langkah agent serentak dan CI satu per satu tetap selama PoC di satu laptop. Prasyarat: folder kerja per run serta sinkron dan merge bergiliran di engine (pesanan Haikal B3 dan B1); sampai keduanya jadi, aturan lama di bawah tetap berlaku. Tampilan: bagian 12 "Run paralel per part". Teks lama: **Diputuskan (Alvien, 16 Des 2026):** beberapa run berjalan bersamaan, masing-masing dengan satu Builder (prinsip 2 tetap). Tingkat 1: paralel antar project, setiap project dengan salinan kerja sendiri, batas paralel global 2 langkah agent serentak dan CI satu per satu, per project 1 berjalan dengan antrean urut masuk paling banyak 5 (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`), kill switch menghentikan semua run dan antrean. Tingkat 2 (paralel dalam satu project dengan antrean merge, sinkron ke `main`, CI dan QA diulang sebelum G2) menyusul setelah tingkat 1 stabil. Di tingkat 1 satu project tetap bisa punya beberapa run yang menunggu di gerbang; aturan sinkron sebelum merge dan bentrok saat merge (bagian 7) berlaku sejak tingkat 1 |
| 15 | Interface siap produksi | **Diputuskan (Alvien, 16 Des 2026):** web `/aidlc` tidak berhenti di simulasi localStorage. Setelah mesin agent E5, dibangun modul API `aidlc` (Elysia, Drizzle, PostgreSQL 18, mengikuti AGENTS.md bagian 13): tabel project AI-DLC, run, event, keputusan; anggota memakai modul `spaces`; run agent dijalankan worker pg-boss yang memanggil `apps/engine`; update langsung lewat SSE. Web utama dibangun di atas API ini, lalu dashboard admin. Prototipe HTML (`prototype-html/`) tidak dipakai. Run agent sungguhan dari web memakan biaya akun Claude, jadi butuh batas biaya dan izin pemilik. Catatan keputusan arsitektur di `docs/decisions.md` wajib sebelum modul dibuat. **Sumber kebenaran:** database adalah satu-satunya sumber state run, keputusan, dan event; mesin agent menjadi library dengan penyimpanan yang bisa diganti (file untuk CLI dan tes, Postgres untuk worker); git hanya menyimpan kode dan artefak, database menyimpan path dan hash-nya; evidence bundle di PR tetap memuat salinan log event beserta hash-nya. Cara mesin di GitHub Actions menulis ke database diputuskan bersama E4 |
| 16 | SLA keputusan | **Diputuskan (Alvien, 16 Des 2026):** 24 jam tanpa keputusan, eskalasi ke Admin project (sejak keputusan 31: Admin aplikasi); 24 jam berikutnya, run diparkir. Berlaku untuk G1, G2, dan pertanyaan agent; dapat diubah per project |
| 17 | Rubrik triage | **Diputuskan (Alvien, 16 Des 2026):** rubrik dua lapis di bagian 5.2 (kata kunci saat triage, lalu cek diff setelah Builder). Batas ukuran jalur ringan sementara 3 file dan 100 baris, dikalibrasi dengan data E5.6 |
| 18 | Bahasa teks produk | **Diputuskan (Alvien, 16 Des 2026):** dua bahasa, Inggris dan Indonesia. Usulan teknis: Inggris sumber, Indonesia terjemahan; mekanisme terjemahan perlu catatan keputusan arsitektur dan izin bila menambah library |
| 19 | Nama peran agent | **Diputuskan (Alvien, 16 Des 2026):** agent dan peran manusia memakai nama jabatan dunia nyata (bagian 4.2): System Analyst, Software Engineer, QA Engineer; Product Owner dan Tech Lead untuk manusia; Orchestrator tetap sistem. Hanya nama tampilan dan prompt; id di kode tetap |
| 20 | Batas biaya per project | **Diputuskan (Alvien, 17 Des 2026, nilai diserahkan ke tim):** mekanisme sesuai DEC-066: batas per run dan per hari (hari kalender Asia/Jakarta), diatur Admin Proyek, dicek worker sebelum setiap panggilan agent (sejak keputusan 31 diatur Product Owner). ~~Hanya batas per run yang menghentikan run~~ **Direvisi (Alvien, 18 Des 2026): batas biaya tidak pernah menghentikan run.** Batas per run $1 tetap ada, tetapi run dibiarkan berjalan sampai selesai; begitu biayanya melewati batas, sistem mengirim peringatan ke Product Owner dan Admin, dan kartu keputusan G2 serta Detail run menampilkan "Over the $1 cost cap" dengan biaya sebenarnya. Run tidak diparkir karena biaya, dan `--max-budget-usd` tidak dipasang pada panggilan agent. Yang tetap membatasi panjang run: `--max-turns` dan timeout per panggilan, serta batas CI 2, rework 2, replan 1. **Batas per hari hanya status, bukan penghenti** (Alvien, 17 Des 2026: "jangan berhenti otomatis biar jadi status aja kalau biaya hari ini melebihi batas"): project yang melewatinya tetap berjalan, dan Beranda menandainya untuk Owner dan Admin Proyek ("Over today's daily cap" di kartu project). **Direvisi lagi (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`):** batas biaya run tetap peringatan, tetapi setiap panggilan agent mendapat batas pengaman `--max-budget-usd` per langkah (Builder $3, Planner dan QA $1, agent lain $0,50, dipasang sekitar 20% di bawah angka itu); langkah yang kena batas diparkir dengan penyebab "batas biaya langkah habis", bukan dianggap gagal (dikerjakan di engine oleh Haikal). Selama pilot ambang status harian $40. Nilai default $1 per run dan $10 per hari per project, dapat diubah Admin Proyek. Dasar: run nyata E3 dan E5.6 (Sonnet, perkiraan `--max-budget-usd`) berbiaya $0,06 sampai $0,30 per run, rata-rata sekitar $0,17; run yang memakai semua batas (2 ronde CI, 2 rework, 1 replan) diperkirakan sekitar $0,60. Dikalibrasi ulang dengan data pilot setelah E4 **Mode terminal engine (Alvien, 17 Des 2026):** `real-cli` juga dibatasi $1 per run secara bawaan, seperti worker web; batas hanya dinaikkan dengan pilihan eksplisit di perintahnya (misalnya `--max-run-usd`), dan nilainya tercatat di log run. Sejak 18 Des 2026 batas itu juga hanya peringatan, sama dengan worker web. |
| 21 | Superadmin di G1 dan G2 | **Diubah (Alvien, 30 Des 2026: "aksesnya lebih luas dari role yang lain"): Superadmin boleh memutuskan dan mengirim request di project mana pun, sama seperti Admin.** Sebelumnya: **Diputuskan (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`): tetap ditolak; Superadmin yang ingin memutuskan menambahkan dirinya sebagai anggota project, dan itu tercatat.** Latar: Superadmin dapat membaca semua project AI-DLC (DEC-051). Hak memutuskan G1/G2 sementara ditolak tanpa peran AI-DLC. Pilihan: tetap ditolak (usulan), atau override dengan alasan wajib seperti DEC-052, tidak untuk request sendiri |
| 22 | Bentuk ilustrasi mode jaring | **Direvisi lagi (Alvien, 19 Des 2026, 1.03):** 8 lingkaran agent dengan ikon peran, tata letak simetris, Product Owner dan Admin sebagai orang, Automatic checks sebagai gerbang, dikembalikan tanpa garis tambahan (bagian 12.10). Catatan lama: **Diputuskan (Alvien, 17 Des 2026, direvisi):** meja kerja yang melebar ke samping tanpa judul kolom; kolom tersambung langsung dengan garis lengkung; Orchestrator tidak ditampilkan, kejadian sistem berlabel "oleh sistem"; meja yang tidak dipanggil berlabel "Tidak ditugaskan" (bagian 12.10.1) |
| 23 | Jumlah persetujuan G2 | **Diputuskan (Alvien, 17 Des 2026):** setiap G2 diputuskan satu Approver, termasuk run high-risk; pengaturan jumlah persetujuan per project dihapus. ~~Pemisahan tugas tetap: pengirim request, pemberi G1, dan pengirim arahan pengubah kode tidak boleh memberi G2. Syarat minimal dua Approver per project tetap,~~ **Dicabut di 0.78 (aturan persetujuan 1.09).** Teks lama: agar selalu ada Approver yang bukan pengirim request |
| 24 | Rekomendasi AI di kartu keputusan | **Diputuskan (Alvien, 17 Des 2026, pilihan C):** kartu keputusan menampilkan pilihan yang disarankan, 2 sampai 3 alasan, dan hal yang tetap perlu dicek manusia, supaya orang yang kurang paham bisa mengikutinya. **Tahap 1, di interface, tanpa biaya:** rekomendasi dari aturan tetap atas data yang sudah ada. G2: disarankan setujui hanya bila CI lulus, QA PASS untuk semua kriteria, pemeriksaan keamanan lulus, tidak ada tes terkunci atau konfigurasi yang berubah, dan risiko bukan high; selain itu tidak ada rekomendasi, dengan alasannya. Run diparkir: per penyebab, `qaLimit` dan `reworkRequestLimit` serta BLOCKED karena spec atau scope disarankan buat rencana baru (bila jalur penuh dan replan tersisa), `inconclusive`, `changed`, dan timeout gate disarankan coba lagi, `ciLimit` disarankan coba lagi pada parkir pertama dan buat rencana baru pada parkir berikutnya, sedangkan `budget`, `gate`, BLOCKED akses atau teknis, dan penghentian sistem tidak diberi rekomendasi. Aturan ini awal dan direvisi dengan data. **Tahap 2, mesin agent (Haikal):** agent pemeriksa terpisah memberi rekomendasi G1 (membandingkan rencana dengan permintaan) dan agent yang bertanya menandai jawaban yang disarankan; biaya per keputusan diukur dulu. **Batasan:** AI tidak pernah memutuskan, tombol tetap ditekan manusia dan riwayat mencatat "sesuai rekomendasi AI"; rekomendasi tidak pernah berasal dari agent yang mengerjakan hal yang dinilai; run high-risk tidak diberi rekomendasi; AI tidak pernah menyarankan Tolak; persentase keputusan yang mengikuti rekomendasi dicatat di Metrik sebagai tanda persetujuan yang hanya formalitas |

Tambahan: 10 ambang metrik (bagian 11.1), rubrik triage (5.2), nilai batas per run (7), nama label status (8.3), bahasa teks produk (12.1).
| 25 | Target lulus PoC | **Diputuskan (Alvien, 19 Des 2026: "cukup saran aja", dari laporan riset `D:/Magang/ai-dlc/reports/Angka operasional PoC agent AI.md`), lihat bagian 11.1 dan 11.4.** Latar: angka [TBD] di bagian 11.1 (VDR, CVD, pass^3, False PASS QA, menit manusia per delivery) dan bagian 11.4 (ketepatan tugas, cacat tertangkap, skor SUS). Tanpa angka ini PoC tidak bisa dinyatakan lulus atau gagal. Data awal yang sudah ada: E5.6 (8 run, VDR 100%, CVD $0,17) dan uji gabung vs pisah (keputusan 13), keduanya di repo contoh fiktif **[EKSPERIMEN]** |
| 26 | Peran agent | **Diubah (1.06, Alvien, 19 Des 2026: "lanjut", atas usulan dari laporan riset `D:/Magang/ai-dlc/reports/Susunan peran tim produk software.md`):** enam agent; Business Analyst digabung ke System Analyst, QA Automation Engineer dihapus, Software Engineer tidak berubah (bagian 4.2). **Semula (Alvien, 17 Des 2026):** delapan peran bernama jabatan industri (bagian 4.2). Inti: System Analyst, Software Engineer, QA Engineer. Bersyarat: Business Analyst, Solution Architect, UI/UX Designer, QA Automation Engineer, Security Engineer. Alasan pemisahan: peran yang memeriksa harus terpisah dari yang membuat, butuh konteks atau akses berbeda, atau hasilnya dibaca audiens berbeda. Kelima peran bersyarat **[EKSPERIMEN]**: masing-masing diukur dibanding tanpa peran itu (hasil jadi, biaya per hasil jadi, ronde CI), seperti uji keputusan 13, sebelum menjadi bawaan; setiap batch dengan izin pemilik. Risiko: tambahan serah terima dan biaya run jalur penuh mendekati batas $1. Slot agent tambahan per bidang (keputusan 13) tetap ada. **Temuan Security Engineer (Alvien, 17 Des 2026):** temuan tingkat Medium ke atas mengembalikan pekerjaan ke Software Engineer sebelum QA dan dihitung sebagai satu kali kembalikan (rework); temuan Low menjadi catatan untuk Tech Lead di kartu Keputusan G2 |
| 27 | Tanpa gradasi warna | **Diputuskan (Alvien, 17 Des 2026):** tidak ada gradasi warna di seluruh aplikasi, termasuk komponen bersama: tombol utama menjadi warna polos (perubahan terpisah yang mengubah aturan di AGENTS.md, design-system.md 3.7, dan tesnya), latar, avatar, progress, dan sorotan polos. Kedalaman cukup dari bayangan tipis dan sudut kartu. Alasan: gradasi membuat tampilan terlihat seperti hasil AI generik; yang dicari bersih dan modern. Tekstur yang bukan perpindahan warna (garis-garis pada bar, kilau loading) tetap |
| 28 | Cakupan pencarian bar atas | **Diputuskan (Alvien, 17 Des 2026):** pencarian run, project, dan orang (seperti mockup bar atas) dibangun setelah modal Request baru, saat Requests dan Projects sudah punya daftar. Sampai saat itu kotak pencarian bertuliskan "Search pages and tasks" dan hanya mencari halaman dan tugas. Butuh endpoint pencarian baru |
| 29 | Jenis request di modal Request baru | **Diputuskan (Alvien, 17 Des 2026):** jenis request hanya ditampilkan, tidak dapat diubah pengirim. Jalur ringan atau penuh ditentukan rubrik triage dari judul dan teks (lapis 1, deterministik), jadi pilihan jenis tidak akan mengubah apa pun. Langkah 2 menampilkan jenis dengan kata awam dan aturan yang menentukannya (sejak 1.32 aturannya di balik tombol ⓘ, bagian 12.4). Alternatif yang ditolak untuk sekarang: pengirim boleh menaikkan ke jalur penuh tetapi tidak menurunkan; itu perubahan rubrik |
| 30 | Kill switch seluruh organisasi | **Diputuskan (Alvien, 17 Des 2026):** kill switch seluruh organisasi (kartu Kill switch di Settings, "stops all AI work in every project") dibangun bersama area admin. API saat ini baru punya kill switch per project; sementara itu banner menyebut project yang dihentikan |
| 31 | Peran orang per project | **Diputuskan (Alvien, 17 Des 2026):** tiga peran: Member (setiap anggota; melihat dan mengajukan request), Product Owner (G1 dan mengelola project), Tech Lead (G2). Requester, Pengamat, dan Admin project dihapus karena terlalu banyak. Syarat minimal tetap 1 Product Owner dan 2 Tech Lead. Eskalasi SLA pindah ke Admin aplikasi. Dampak ke kode (lima peran space DEC-066, aturan izin di API, data demo, tes) dicek sesi code: sekitar 45 file, butuh migrasi data, aturan izin baru untuk Admin aplikasi, dan perubahan kontrak mesin (kill switch dan run berhenti karena budget pindah ke Product Owner). **Dibangun setelah agent Haikal selesai (Alvien, 17 Des 2026)**; sampai saat itu kode tetap lima peran. Project Admin lama yang bukan Product Owner kehilangan hak mengelola project; daftar orang terdampak dilaporkan saat migrasi. **Direvisi lagi (Alvien, 17 Des 2026): tiga peran: Admin (bisa semua, termasuk G2), Product Owner (seperti di atas), dan Member (melihat dan mengajukan request, tidak memutuskan apa pun); Tech Lead dihapus (bagian 4.3).** Syarat minimal menjadi 1 Product Owner per project (syarat dua Admin dihapus di 0.78). Tetap dibangun setelah agent Haikal selesai. **Dibangun sekarang (Alvien, 19 Des 2026: "ya sederhanakan"):** agent Haikal sudah ada, jadi migrasi ke tiga peran masuk antrean sesi code sesudah area Admin; data demo dan tes ikut, orang yang terdampak dilaporkan saat migrasi, dan kontrak mesin tidak diubah tanpa Haikal. |
| 32 | Gaya visual: kaca dan huruf | **Diputuskan (Alvien, 17 Des 2026):** tanpa liquid glass atau efek kaca, termasuk di lapisan melayang (pembanding `.superpowers/scratch/review/pembanding-kaca.html`: kaca butuh latar berwarna, menurunkan keterbacaan, bersaing dengan warna bermakna, berat untuk browser, dan melanggar aturan tanpa blur serta keputusan 27). Rasa hidup dikejar lewat gerak yang menceritakan kejadian. Huruf isi **Plus Jakarta Sans** (OFL, menggantikan Inter); judul halaman tetap **Poppins SemiBold** (pembanding `pembanding-huruf.html`). Huruf mono untuk nilai mesin tidak berubah. Animasi 3D sebagai latar halaman kerja tidak dipakai (beban, keterbacaan, WCAG 2.2.2); Kantor 3D tetap terpisah (bagian 12.12) |
| 33 | Gaya tampilan seluruh aplikasi | **Diputuskan (Alvien, 17 Des 2026):** minimalis modern, dari referensi dashboard yang Alvien pilih; mockup `.superpowers/scratch/review/audit-run-decisions.png`. Berlaku untuk seluruh aplikasi, bukan hanya `/aidlc`. (1) Sidebar putih polos: ikon garis tebal (stroke 2,3) di **samping** label, item aktif terisi **tinta gelap datar** (warna tombol utama, bukan ungu, tanpa gradasi), jumlah menunggu ditulis teks ("2 waiting"). (2) Judul halaman (Poppins SemiBold) di bilah atas bersama cari, notifikasi, tema, dan tombol utama. (3) Isi halaman di atas latar abu-biru lembut dengan sudut kiri atas membulat; kartu putih sudut 20 px, tanpa garis tepi, bayangan tipis (tanpa bayangan di tema gelap). (4) Kartu angka: ikon di samping judul dalam satu baris, angka di bawahnya; tren naik atau turun ditulis teks berwarna, bukan pil. (5) **Tanpa badge** di baris, kartu, dan judul: kategori = teks dengan titik warna kecil, status atau hasil = teks berwarna, sinyal = kalimat kecil abu-abu. (6) Tabel: baris judul berlatar lembut, baris dipisah garis tipis, aksi "View" berupa teks. (7) Logo **v2 (Alvien, 18 Des 2026; mockup `.superpowers/scratch/review/logo-v2/`, pilihan B mono):** kotak bersudut bulat penuh berwarna `--brand-ink` dengan huruf N tebal dan titik keputusan di pojok kanan atas yang **dilubangi**, sehingga latar terlihat di dalamnya. Monokrom: tanpa warna aksen dan tanpa ungu; di tema gelap kotaknya terang. Menggantikan heksagon terbuka di semua tempat: sidebar, halaman masuk, favicon, ikon aplikasi, gambar sosial, layar wallpaper dan logo dinding Kantor 3D. Warna aksen aplikasi (`--brand-accent`) tetap untuk bagian lain. **Animasi saat aplikasi dibuka:** kotak muncul (fade dan skala dari kecil, `enter`), lalu titiknya terlubangi (`pop`). Hanya sekali per pemuatan halaman penuh, tidak di setiap pindah halaman; durasi dari token gerak (`draw`/`tween` untuk garis, `slow` untuk titik); dengan `prefers-reduced-motion` logo langsung tampil utuh. (8) Gerak menceritakan kejadian: kartu muncul berurutan, batang grafik tumbuh, baris baru berkilat, panel samping meluncur. (9) **Tombol tema (Alvien, 17 Des 2026; mockup `.superpowers/scratch/review/theme-button.html`)**: ikon menunjukkan tema yang sedang aktif, matahari di terang dan bulan di gelap. Saat berganti ke terang, matahari terbit sambil berputar dan sinarnya muncul satu per satu dengan kilau lembut; saat kursor di atasnya, sinar berputar pelan. Saat berganti ke gelap, bulan berayun masuk dan tiga bintang muncul satu per satu; saat kursor di atasnya, bintang berkelip. Hanya saat berganti dan saat hover, tidak bergerak terus-menerus. Durasi dari token gerak; dengan `prefers-reduced-motion` hanya memudar. Ikonnya ikon baru (lewat `icons.ts` atau komponen ikon ds, lalu ditampilkan di `/ds/foundations`), warna matahari dan bintang dari token. Mengubah aturan design system (skala radius, garis tepi kartu, sidebar, chip status); dicatat di `docs/standards/design-system.md` dan AGENTS.md oleh sesi code, dan screenshot pembanding E2E dibuat ulang |
| 34 | Practice dan arti "live" | **Diputuskan (Alvien, 22 Des 2026: "semuanya tetap live, practice seharusnya udah ga perlu di web beneran", "project practice hapus aja biar clean", "practice buang aja", lalu "setuju" atas arti live di bawah):** mode Practice dihapus dari web; setiap project live, agent memakai Claude Code sungguhan, tanpa batas biaya atau waktu (1.27, bagian 7; penggunaan biaya tetap tercatat). Mode "Recorded" (putar ulang run nyata yang direkam, E3) tetap ada: itu data nyata, bukan latihan. Tidak ada sakelar Practice/Live per project (Q29 batal). Project Practice di database dev dihapus 22 Des 2026 (cadangan di `.superpowers/scratch/backups/practice-spaces-22dec.json`); seed demo tetap hanya untuk tes otomatis dan E2E. Untuk sementara "live" untuk aplikasi sasaran berarti kode sudah di-push ke GitHub organization (sesudah G2) dan aplikasinya berjalan di komputer ini (`127.0.0.1`, lewat G3); hosting sungguhan menyusul bila server kantor ada. New Order sendiri tetap menolak mode live bila berjalan sebagai production sampai ada server dan penyimpanan rahasia. Kalimat lain di PRD ini yang menyebut Practice, simulasi, atau "Practice data" dibaca sebagai tidak berlaku. |

## 15. Roadmap

Mengikuti `prototype-html/docs/ROADMAP-AI-DLC.md`, dengan penyesuaian:

| Fase | Periode | Fokus | Penyesuaian |
| --- | --- | --- | --- |
| 0 Fondasi | 15 Des 2026 - 9 Jan 2027 | Repo pilot, keamanan, baseline | 0.12 ditambah tiga job dan proxy API key; 0.16 diganti log di luar agent; 0.17 diganti `--max-turns`, `--max-budget-usd`, timeout |
| 1 Jalur ringan | 12 Jan - 6 Feb 2027 | Builder, CI, QA, G2 | Reviewer lintas vendor sebagai hipotesis; T4 ditunda. Exit: >= 50% PR merged tanpa edit besar, ditambah 5 metrik |
| 2 Jalur penuh | 9 Feb - 6 Mar 2027 | Planner, Goal Baseline, G1 | Intake cukup lewat issue. Exit: <= 1 putaran pertanyaan dan >= 70% spec disetujui tanpa rewrite, ditambah 5 metrik |
| 3+ | Setelah PoC | Canary bertahap, staging di server, Blueprint C bila perlu | Deploy, G3, dan rollback pindah ke dalam PoC (0.50) |

Interface simulasi `/aidlc` dikerjakan paralel dengan Fase 0 sebagai alat diskusi dan validasi UX, bukan sebagai bukti kinerja.

Urutan pengerjaan interface (dikerjakan agent Core, rencana rinci di `docs/superpowers/plans/2026-12-16-aidlc-poc-interface.md`):

| Tahap | Isi | Prio |
| --- | --- | --- |
| 1 | Alur inti end to end di simulasi: state machine, peran, skenario gagal, Request, Detail run, G1, G2, Diparkir, Pertanyaan, Inbox, Beranda | Must |
| 2 | Live coding view dan mode jaring | Must |
| Uji A | Uji rancangan dengan pengguna (bagian 11.4), setelah tahap 1 dan 2 | Must sebelum tahap 3 |
| 3 | Metrik, Panduan, halaman admin (baca), kill switch | Should |
| 4 | Modul API dan database `aidlc` (tahap WB rencana interface), dibangun sebelum layar web utama | Must (keputusan 15) |
| 5 | Kantor 3D lewat tombol "Lihat 3D", termasuk putar ulang run | Could, paling akhir (keputusan 8) |

## 16. Risiko

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Prompt injection lewat kode, dependency, atau dokumen | Agent melakukan aksi tak diinginkan | Agent tanpa token write, gate deterministik, konfigurasi dari base branch |
| Rubber-stamp di G2 | Cacat lolos ke main | Urutan baca bukti, sinyal approve tanpa komentar, False PASS QA diukur |
| Skor benchmark menggelembung karena kebocoran | Keputusan salah | Protokol anti-kebocoran L2 |
| Biaya melebihi perkiraan | Anggaran habis sebelum L2 selesai | Batas per run, spend limit, CVD dipantau |
| Tim 2 orang tidak cukup untuk SoD high-risk | Self-approval terselubung | Keputusan terbuka no 3 |
| Simulasi dianggap bukti kinerja | Ekspektasi salah | Penanda simulasi di setiap layar (FR-UI-11) |

## 17. Batas klaim

- Belum ada PoC, benchmark, atau pilot yang dijalankan. Semua efek di dokumen ini masih hipotesis.
- Angka biaya dan effort berasal dari benchmark Anthropic **[VENDOR]**, bukan workload kantor.
- Detail insiden keamanan dan versi minimum sebagian dari sumber sekunder **[CEK]**.
- Belum ada bukti kuantitatif bahwa Goal Baseline mengurangi rework, dan belum ada evaluasi empiris reviewer lintas vendor.
- Tim menyatakan tidak ada kewajiban compliance (DECISIONS Q4). Bila repo pilot menyimpan data pribadi, konfirmasi ke tim legal atau keamanan.

## 18. Laporan pekerjaan mesin agent dan penggabungan (Haikal, 21 dan 22 Desember 2026)

Dicatat Haikal (dengan bantuan Claude Code). Semua pekerjaan di bawah dikerjakan di cabang lokal `feat/g3-contract`, dimulai dari `b149d01` (PRD 1.12), lalu dimasukkan ke `feat/aidlc-poc-scope` pada 22 Desember 2026. Status per butir pesanan tetap di [`handoff-mesin-agent.md`](handoff-mesin-agent.md); bagian ini merangkum apa yang dikerjakan, keputusan yang diambil saat mengerjakannya, dan apa yang belum.

### 18.1 Penggabungan G3 dengan `feat/aidlc-poc-scope`

- Pekerjaan G3 (deploy, G3, rollback di engine, API, dan web; bagian 8.6) digabung dengan 112 commit Alvien sampai PRD 1.12. Commit: `d6ab350` (G3), `929b489` (merge). 18 file bentrok diselesaikan satu per satu.
- **Siapa memutuskan G3 dan rollback** mengikuti aturan 0.78 dan 1.09: pengirim request, atau Product Owner atau Admin project. Pengecualian solo developer dibuang dari kode, tes, dan `kontrak-g3.md`.
- **Migrasi G3 dinomori ulang** dari `0041` menjadi `0045_aidlc_g3` (isi sama), karena `0041` sampai `0044` sudah dipakai kill switch, Parts, giliran run, dan kill switch organisasi.
- **Kill switch organisasi** menunggu langkah deploy yang sedang berjalan sampai selesai, sama seperti kill switch project (kontrak G3 bagian 3): rilis atau rollback tidak diputus di tengah.
- **Web:** kolom Release di papan project dipindah ke `project-board.tsx`; kartu "In production" dipasang di atas tab Flow, Activity, Files; Home v4 mendapat kata untuk kartu "Release approval".
- **Flow di Detail run** mendapat tiga langkah untuk run yang masuk deploy: Test server, Release approval, Live (`fc8a3d6`). Run dari project tanpa deploy tetap sembilan langkah. Ini menutup butir "Detail run mendapat langkah Test server, Release approval, Live" di bagian 8.6 langkah 3.
- **Belum:** tahap deploy di Kantor 3D masih dipetakan sementara (staging dan G3 ke tahap "merge", live ke "done"). Menunggu keputusan tampilan dari tim interface.

### 18.2 Pesanan 19 Desember (`pesanan-haikal.md`)

| Butir | Yang dibangun | Commit |
| --- | --- | --- |
| A1 | Model bawaan CLI mengikuti `AGENT_MODEL` (Opus 5.5); `--model` tetap menimpa | `ea7f7e3` |
| A2 | Sisa aturan sebelum 0.78 dibuang dari teks bantuan dan komentar; `soloDeveloper` dibaca sebagai no-op dan tidak lagi menandai versi policy | `ea7f7e3` |
| A3 | Batas waktu Software Engineer 15 menjadi 20 menit | `ea7f7e3` |
| A4 | Batas pengaman biaya per langkah lewat `--max-budget-usd`: $3, $1, $0,50. Langkah yang menyentuhnya memarkir run dengan penyebab baru `stepCostLimit`, biaya langkah tercatat di kejadian "Step stopped at its cost limit". Batas $1 per run tetap hanya peringatan | `52d5f08` |
| A5 | `EngineOptions.onActivity(runId, actor, line)`: aktivitas agent keluar dari engine sudah disensor (`apps/engine/src/activity.ts`: token, kunci, kata sandi di URL, email, nomor telepon, isi file yang namanya mirip rahasia). Bukan kejadian run dan tidak menaikkan `seq` | `d59ffe5` |
| A6 | Enam agent: Business Analyst dan QA Automation Engineer tidak bisa lagi diberikan ke run baru; langkah dan kunci tes kedua dihapus; System Analyst membuka `goal-baseline.md` dengan kebutuhan bisnis berbahasa awam. Daftar agent run berisi enam agent (bagian 4.5.3 butir 2) | `7d976a3`, `c9ac75c` |
| A7 | Antrean CLI mengikuti keputusan 14: 2 run bekerja bersamaan lintas project, antrean 5 per project (yang keenam ditolak), automatic checks satu per satu | `6df5003` |
| A8 | Teks kejadian memakai nama tampilan (System Analyst, Software Engineer). Teks "Step started" sengaja tetap memakai id agent, karena `detail-model.ts` membacanya | `07d6a1e`, `1fd3ed3` |
| B3 bagian 1 | Area (kontrak 0.79 butir 3): `areas` dan `sharedPaths` dibaca dari `main` dengan lima penolakan kontrak; area run ditetapkan saat run mulai dan disimpan di run serta kejadian "Request snapshot taken"; gate mengembalikan perubahan di luar area sebagai rework; kode bersama diizinkan, dicatat "Touches shared code", dan memindah run jalur ringan ke jalur penuh; prompt System Analyst dan Software Engineer memuat area; API mengirim id bagian request ke engine | `21ed6f5` |

Dua hal yang diputuskan saat membangun B3 karena kontraknya tidak tegas, untuk ditinjau Alvien:

1. File yang tidak masuk area mana pun dan bukan kode bersama ikut ditolak (kontrak butir 3.3 hanya mengizinkan area sendiri dan `sharedPaths`). Akibatnya sebuah area perlu memuat folder tesnya sendiri.
2. "Counts as rework" dibaca sebagai dikembalikan ke Software Engineer dengan hitungan rework, seperti temuan Security Engineer, bukan run langsung diparkir.

**Sesudah laporan ini ditulis** B1, B3 bagian 2 dan 3, B4, C1 sampai C3, serta C4 a dan b juga dibangun (bagian 18.6). **Belum dibangun:** hasil QA per kriteria selama QA bekerja (C4 c), D1, dan D2 selain SEC-08. **Alvien, 23 Des 2026:** bagian mesin yang belum ada dikerjakan tim web, tidak menunggu Haikal. Sudah dibangun sesudah itu: QA mengisi daftar `notChecked` (kartu G2 dan tampilan QA, "Not checked"), dan run yang langkahnya gagal terus diparkir dengan penyebab `stepFailed` untuk Admin. D1 juga dibangun: pemeriksa rencana berjalan sekali per versi rencana saat G1 menunggu (tidak untuk run berisiko tinggi), hanya membaca, dan sarannya muncul di kartu G1. Belum diuji dengan Claude sungguhan.

### 18.3 Yang diselaraskan dengan PRD ini

- Bagian 8.6: kalimat yang masih mengizinkan solo developer memutuskan G3 diganti dengan aturan persetujuan 1.09.
- Bagian 4.5.3 butir 2: daftar agent run kini enam agent; run lama yang pernah diberi salah satu dari dua peran yang dihapus tetap terbaca.
- Bagian 7: angka engine sudah sama dengan tabel (Software Engineer 40 giliran dan 20 menit, batas biaya per langkah).

### 18.4 Pembuktian

Semua dengan agent tiruan; tidak ada panggilan Claude sungguhan.

| Yang dijalankan | Hasil (21 Des 2026) |
| --- | --- |
| Tes `packages/shared` | 550 lulus, 0 gagal |
| Tes `apps/engine`, suite penuh | 235 lulus, 0 gagal (sesudah B3 bagian 1) |
| Tes web fitur aidlc | 553 lulus, 0 gagal |
| Tes API modul aidlc | 178 lulus, 0 gagal |
| Typecheck dan lint | Bersih |
| Suite API penuh, di Windows | 1143 lulus, 91 gagal, tidak satu pun di modul aidlc (reports 61, approvals 10, tes arsitektur 8, mappings 6, audit 3, lainnya 3). Kode modul-modul itu sama dengan `feat/aidlc-poc-scope`. Penyebab yang sudah jelas: tes arsitektur membaca path dengan garis miring terbalik, tes audit melewati batas waktu. Sisanya belum ditelusuri |

**Uji end to end lewat aplikasi** (`bun run dev`: web, API, dan worker; project uji mode Practice dengan repo git sungguhan dan deploy lokal di `127.0.0.1`): request dikirim dari layar, worker menjalankan build, checks, dan QA, kartu Final approval disetujui, perubahan masuk `main` repo uji, test server menyala dan sehat, kartu G3 muncul, Release membuat production sehat dengan commit yang sama dan test server dimatikan, Roll back dengan alasan mengakhiri run sebagai rolled back. Dilihat di browser pada 1440 px, mode terang dan gelap.

Temuan dari uji itu yang sudah diperbaiki (`8c4f82f`): kalimat sesudah rollback rilis pertama (dulu menyebut "versi sebelumnya" padahal belum ada, dan production dihentikan), dan tab Activity yang menyembunyikan hasil deploy di balik "Show system steps".

### 18.5 Yang belum dicoba dan temuan terbuka

- **Belum dicoba dengan Claude sungguhan:** cara A4 mengenali batas biaya (`subtype: "error_max_budget_usd"` pada jawaban CLI) belum dibuktikan dengan catatan run. ~~Prompt System Analyst yang baru (A6) dan satu run nyata dengan bawaan Opus 5.5~~ sudah dicoba, lihat bagian 18.7. Setiap batch butuh izin lebih dulu (bagian 4.5.4 butir 2).
- **Belum dicoba lewat layar:** jalur penuh dengan persetujuan rencana, Hold dan Cancel di G3, Kantor 3D dengan run di tahap deploy.
- **Web dev mendengarkan di semua alamat jaringan:** `next dev` membuka port 3000 di `0.0.0.0`, bukan hanya `127.0.0.1`. Bertentangan dengan `docs/working-agreement.md` bagian keamanan kerja. Belum diubah karena skripnya dipakai bersama.
- **Tidak ada layar untuk membuat project** (bagian 12.4 "New project", sejak 0.74 baru spesifikasi). Project uji dibuat lewat skrip.
- **Dua project contoh menunjuk repo yang tidak ada**, jadi request baru di sana tidak bisa dikerjakan worker di mesin pengembang.
- **Teks "Who decides" di New request langkah 2** menulis "one of nobody yet (Admin)" untuk seorang Admin project: belum mengikuti aturan persetujuan 1.09.
- **Worker belum meneruskan `onActivity`** ke stream run (bagian sambung A5 untuk sesi web).

### 18.6 Laporan lanjutan (Haikal, 22 Desember 2026)

Lanjutan bagian 18.1 sampai 18.5, di cabang `feat/g3-contract`. Acuannya PRD 1.12 (`b149d01`), versi terbaru di `feat/aidlc-poc-scope` saat dikerjakan.

**Yang dikerjakan**

| Bagian | Yang dibangun atau diperbaiki | Commit |
| --- | --- | --- |
| B1, B3 bagian 2 dan 3 | Sinkron ke `main` terbaru sebelum merge dengan automatic checks dan QA diulang; folder kerja per run (git worktree); satu run per part dengan antrean 5; peringatan bentrok di kartu G1 | `11a2345` |
| B4 | Server test per run sesudah QA lulus, alamatnya di kotak "Try it" kartu persetujuan akhir | `e66cdf2` |
| C1, C2 | Rencana singkat di kartu persetujuan rencana; jawaban yang disarankan pada pertanyaan agent | `d1b49d6`, `51996dd` |
| C3, C4 a dan b | Label bidang kerja Software Engineer; sketsa layar UI/UX Designer (`sketch.svg`); model di setiap kejadian agent yang berbiaya | `48ef130`, `0facb54` |
| C4 c (sebagian) | Saat verdict QA masuk, hasil tiap kriteria terbuka satu per satu. Mesin masih menulis semuanya sekaligus di akhir | `14569be` |
| Batas biaya per langkah | `--max-step-usd` di CLI menaikkan batas biaya satu langkah agent; tidak bisa menurunkan atau mematikannya | `14569be` |
| Kartu G3 (bagian 8.6) | Memuat yang didapat pengguna, siapa memberi persetujuan akhir beserta alasannya, dan versi yang dipasang lagi bila rilis gagal. "Put it live" satu-satunya tombol utama; Cancel menjelaskan akibatnya sebelum dikirim | `01b5a3c` |
| Sesudah live | Kartu In production menampilkan versi sebelumnya dan perintah rilis | `01b5a3c` |
| Sesudah rollback (bagian 8.6) | Panel "Rolled back": penyebab, versi yang dipasang lagi, keterangan bahwa perubahan masih di `main`, dan tombol "Send a fix request" yang membuka request baru yang sudah terisi. Orang tetap yang mengirimnya | `01b5a3c` |
| Project tanpa deploy | Halaman run menjelaskan bahwa perubahan berhenti di kode aplikasi | `01b5a3c` |
| Aturan persetujuan 1.09 | Teks G3 dan rollback, bantuan, serta prompt agent menyebut pengirim request sebagai pemutus, dengan Product Owner dan Admin sebagai cadangan | `01b5a3c`, `fad86d5` |
| SEC-08, bagian komentar HTML | Komentar HTML tersembunyi di isi request diganti tanda yang terlihat di prompt agent, `request.md`, dan evidence bundle. Request di aplikasi tetap seperti dikirim | `fad86d5` |

**Bug yang ditemukan dan diperbaiki**

1. Daftar Projects menulis "stopped" untuk request yang berhasil dirilis. Sekarang "released" atau "rolled back".
2. Rilis pertama yang gagal sebelum sampai ke production dicatat "kembali ke versi sebelumnya", padahal belum ada versi sebelumnya.
3. Alasan yang lebih panjang dari 160 karakter terpotong tanpa tanda. Tampilannya sekarang diakhiri "…"; log run tetap menyimpan 160 karakter pertama.

**Pembuktian (22 Desember 2026, dengan agent tiruan)**

| Yang dijalankan | Hasil |
| --- | --- |
| Tes `apps/engine`, semua | 282 lulus, 0 gagal |
| Tes `packages/shared` | 593 lulus, 0 gagal |
| Tes API modul aidlc | 198 lulus, 0 gagal, sebelum `fad86d5`; sesudahnya tes worker diulang, 24 lulus |
| Tes web, semua | 1246 lulus, 5 gagal di Windows (format path dan akhir baris) di `product-capture.test.ts` dan `ds/pages.test.ts`, berkas yang tidak diubah cabang ini. Belum dicek di Linux |
| Typecheck dan lint | Bersih |
| Browser | Halaman run asli yang sudah di-rollback dan dialog "Send a fix request", 1440 px, dialognya mode terang saja. Kartu G3 dan In production dilihat di `/aidlc/parts` dengan data contoh, terang dan gelap di 1440 px, dan 390 px |

Suite API di luar modul aidlc tidak dijalankan ulang; hasil terakhirnya ada di bagian 18.4.

**Untuk ditinjau Alvien**

- Detail run (`AidlcRunDetailDto`) mendapat field opsional `production`: run dan commit yang sedang live, hanya diisi saat run di G3. Dipakai baris "If it fails after release".

**Belum selesai**

- **Perlu keputusan:** "Where it goes" di kartu G3 (alamat production belum ada di kejadian sebelum rilis, jadi kontraknya berubah); grafik kesehatan production 15 menit (perlu pengecekan berkala); tahap deploy di Kantor 3D; letak Roll back (sekarang tombol, bagian 8.6 menyebut menu ⋯).
- **Perlu izin kuota:** ~~satu run nyata dari G1 sampai G3 dengan Claude~~ (sudah, lewat terminal, bagian 18.7), dan uji pembanding tiga peran bersyarat (keputusan 26). Sampai itu, worker web hanya menjalankan System Analyst, Software Engineer, dan QA Engineer, jadi perubahan di path high-risk lewat web belum diperiksa Security Engineer.
- **Belum dibangun:** aktivitas agent langsung di web (sambungan A5), hasil QA per kriteria selama QA bekerja (C4 c), D1, dan D2 selain komentar HTML.
- Temuan terbuka di bagian 18.5 masih berlaku.

### 18.7 Laporan lanjutan: run nyata dan aturan anti-slop (Haikal, 22 Desember 2026)

Lanjutan bagian 18.6. Mengoreksi pernyataan di 18.5 dan 18.6 bahwa run nyata dengan Claude belum pernah dijalankan.

**Dua run nyata dari G1 sampai G3**

Dijalankan lewat terminal (`real-cli.ts`) dengan Claude Opus 5.5. G1, G2, dan G3 diputuskan orang. Semua server hanya di `127.0.0.1`, dan project-nya hanya ada di komputer pengembang.

| | Buku tamu dengan PIN admin | Dashboard admin toko (6 halaman, data contoh) |
| --- | --- | --- |
| Agent yang bekerja | Keenamnya | Lima; Security Engineer tidak dipanggil karena tidak ada path berisiko tinggi |
| CI | Hijau pada putaran pertama | Gagal sekali (satu tes terkunci), lalu hijau |
| QA Engineer | PASS | FAIL sekali karena tampilan grafik, PASS sesudah rework 1/2 |
| Tes | 21 lulus | 58 lulus |
| Biaya | $3,29 | $9,86 |
| Biaya terbesar | Software Engineer $0,96 | Software Engineer $5,20 |
| Hasil | Live | Live |

Keduanya memakai batas biaya per langkah yang dinaikkan (`--max-step-usd`). Dengan batas bawaan bagian 7, admin toko akan melewati batas UI/UX Designer ($1,58 dari $0,50), System Analyst ($1,17 dari $1), dan Software Engineer ($3,71 dari $3 pada panggilan pertama). Buku tamu juga melewati batas UI/UX Designer ($0,61 dari $0,50).

Tiga run lain pada 21 Desember (todolist dua kali, toko online) juga memakai Claude sungguhan. Log kejadiannya sudah tidak ada, jadi angkanya tidak dicantumkan.

**Yang terlihat dari run itu**

1. QA menangkap masalah yang lolos dari CI: teks grafik terlalu kecil, label menimpa batang, dan tombol yang patah dua baris. Software Engineer memperbaikinya dan menambah tes tata letak grafik.
2. Fungsinya benar, tetapi desain admin toko generik: kartu seragam, tanpa ciri khas. Tidak ada agent yang bertugas menilai itu. Ini alasan aturan anti-slop di bawah.

**Aturan anti-slop (bagian 4.5.5, commit `0527080`)**

- Lima agent memakai aturan antislop 4.1.4 (MIT) dari salinan yang dipin di repo. Security Engineer tidak.
- Arah desain diusulkan System Analyst dan terlihat di G1. QA Engineer mendapat temuan "Design check".
- Perubahan ditinjau agent pemeriksa terpisah: 8 temuan, 7 diperbaiki. Yang tersisa adalah batas biaya UI/UX Designer, lihat di bawah.

**Pembuktian**

| Yang dijalankan | Hasil |
| --- | --- |
| Tes `apps/engine`, semua, dengan agent tiruan | 289 lulus, 0 gagal |
| Tes worker API (`worker.test.ts`) | 24 lulus, 0 gagal |
| Typecheck dan lint `apps/engine`; typecheck API | Bersih |

Tes web, `packages/shared`, dan API lainnya tidak dijalankan ulang; kodenya tidak diubah.

**Belum selesai**

- **Aturan anti-slop belum dicoba dengan Claude sungguhan.** Pengaruhnya pada mutu desain, biaya, dan rework belum diukur.
- **Perlu keputusan Alvien:** batas biaya per langkah di bagian 7, dengan angka di atas sebagai dasar; dan tinjauan atas aturan anti-slop.
- **Belum dicoba:** rollback dengan agent sungguhan, dan run nyata lewat layar web.
- **README belum menjelaskan** cara menjalankan agent sungguhan lewat terminal.

### 18.8 Perbaikan dari audit 27 Desember dan isi 1.34 (Haikal, 28 Desember 2026)

Seluruh alur diperiksa per agent dan per bagian kode, 51 temuan. Bagian ini mencatat **aturan yang berubah**; bagian lama yang berbeda sudah diluruskan di tempatnya. Kalau masih ada yang bertentangan, bagian ini yang berlaku. Kode butir (W1, S3, dan seterusnya) dipakai di pesan commit.

**Request dan triage (bagian 5.2, 12.4)**

- Rubrik triage membaca kata bahasa Indonesia dan Inggris, resmi dan sehari-hari. Perubahan kecil harus menyebut bagian kecil yang jelas dan apa yang diubah di sana; selain itu request menjadi perubahan besar (A1). Kategorinya tidak berubah.
- Pencocokan request ke part juga membaca kata Indonesia (P4).
- New request tidak menawarkan project contoh, dan project contoh tidak disebut Live.
- Langkah Triage menampilkan jenis perubahan dan risikonya (W7).

**Persetujuan rencana dan akhir (bagian 6)**

- Rencana baru yang ditulis sebelum rencana pertama disetujui selalu kembali ke persetujuan rencana. Dulu bisa lanjut dengan persetujuan lama.
- Rencana baru membatalkan persetujuan akhir yang belum diterapkan ke `main`. Dulu perubahan lama tetap digabung.
- Kartu keputusan dan baris status menyebut nama semua orang yang boleh memutuskan. Pengirim boleh menjawab pertanyaan AI, juga dengan kata-katanya sendiri.
- Alasan "Ask for changes" dan alasan saat melanjutkan request sampai utuh ke semua agent, termasuk UI/UX Designer dan Security Engineer. Dulu terpotong di 160 karakter. QA memeriksa apakah yang diminta sudah dikerjakan.
- Setiap kriteria di persetujuan akhir menyebut dengan apa QA memeriksanya: tes, gambar halaman, atau hanya dibaca di kode. Kalau ada yang hanya dibaca di kode, kartu mengatakannya (A11).
- Kartu keputusan menulis kapan jawabannya ditunggu dan apa yang terjadi sesudahnya (W9).

**Agent (bagian 4.5)**

- Security Engineer dipanggil bila diff menyentuh path high-risk **atau request itu dinilai berisiko tinggi** (A5).
- Setiap request menampilkan keenam agent. Yang tidak ikut menyebut alasannya: tidak dibutuhkan, dimatikan di project, atau dimatikan Admin (A6).
- UI/UX Designer mendapat gambar halaman sebelum perubahan (A7).
- Aplikasi baru mulai dengan UI/UX Designer menyala (aturan 1.33, bagian 4.2, sekarang ada di kode). Dialog New project mengatakannya.
- **Batas ukuran perubahan dihapus (Alvien, 29 Des 2026).** Sebelumnya perubahan di atas 400 baris kode dan tes ditolak dan dibuang (`maxDiffLines`, T1). Sekarang tidak ada batas; nilai lama di `.aidlc/project.json` diabaikan, dan System Analyst serta Software Engineer diberi tahu bahwa batas itu tidak berlaku lagi. Jumlah baris tetap menentukan jalur ringan atau penuh (bagian 5.2), tetapi tidak menghentikan request.
- System Analyst tidak bisa mengubah atau mengosongkan tes terkunci milik request sebelumnya.
- Nama berkas dan folder part boleh memakai huruf apa pun, termasuk beraksen dan spasi (A9).

**Pemeriksaan sebelum orang memutuskan (bagian 5.3, 8.6)**

- Browser membuka halaman yang berubah tanpa setelan `browser.entry`, juga keadaan yang tertulis di `screens.json` (kosong, terisi, gagal) yang ditulis System Analyst dan diperiksa pemeriksa rencana (A10, A3, A4).
- Browser yang tidak bisa menyala adalah gangguan mesin, bukan kesalahan Software Engineer (E9).
- Pemeriksaan browser tidak pernah menjalankan kode project, dan `bunfig.toml` atau `tsconfig.json` project tidak bisa menyisipkan kode ke mesin.
- Perintah CI project dihentikan bersama semua proses yang dinyalakannya sesudah 2 menit. Program yang ditinggalkan sebuah tes tidak menahan langkah lagi (E10).
- Hook commit dan tanda tangan commit milik project tidak dijalankan di git mesin; yang memeriksa adalah perintah `ci`-nya (E6).
- Berkas yang diabaikan git dan sisa hasil pemeriksaan tidak terbawa ke langkah berikutnya dan tidak masuk commit. Paket yang terpasang dibiarkan, kecuali agent menulis di dalamnya. Lock file tetap ikut bila daftar paket berubah dan pemeriksaan hijau. Kalau pemeriksaan merah karena berkas yang disembunyikan `.gitignore`, berkas itu disebut (E8).

**Menghentikan AI (bagian 7, 12.4)**

- Stop AI memotong AI yang sedang bekerja dalam hitungan detik, termasuk pemeriksaan dan pemeriksa rencana. Langkah deploy selalu diselesaikan. Langkah yang terpotong diulang nanti sebagai percobaan yang sama, dan biayanya dicatat sebagai batas bawah (S3).
- Kalimat "Nothing is lost." diganti "Finished work is kept", karena langkah yang sedang berjalan memang diulang.
- **Satu request bisa dihentikan** oleh pengirimnya, Product Owner, atau Admin. Request itu berstatus Paused, memberi giliran ke request berikutnya, dan melanjutkan dari tempatnya sesudah gilirannya tiba. Yang dihentikan Product Owner atau Admin tidak bisa dilanjutkan pengirim. Tidak ada batas waktu dan tidak ada yang dimintai keputusan. Pengirim diberi tahu di aplikasi dan lewat email bila orang lain yang menghentikannya.

**Biaya (bagian 7, 10)**

- Panggilan AI yang gagal tetap dihitung biayanya. Bila biayanya tidak diketahui, biaya request ditulis sebagai batas bawah. Biaya pemeriksa rencana tetap tercatat walau orang memutuskan lebih dulu. Ringkasan harian hanya menghitung langkah yang benar-benar dicoba lagi (E7).

**Rilis dan aplikasi yang live (bagian 8.6, kontrak G3 bagian 6, 9, dan 11)**

- Production memakai **satu folder tetap** dengan datanya sendiri. Rilis memasang semua berkas atau tidak sama sekali. Berkas yang dibuat aplikasi tidak pernah ditimpa: kalau sebuah versi membawa nama yang sama, berkas lama disisihkan dan dikembalikan bila versi itu ditarik (E1, E2, E5).
- Rilis atau rollback yang sama sekali tidak bisa dijalankan memarkir request dengan alasannya, dan rollback yang berhasil tidak pernah tercatat gagal sesudah komputer mati mendadak.
- Setiap project mendapat dua port sendiri (12000 sampai 19999) untuk server uji dan production. Tombol "Set up deploy" mengirim request persiapan deploy; agent memakai panduan yang sama, setelannya dicoba sesudah pemeriksaan hijau dan sebelum QA, dan request itu berakhir saat digabung. Rilis pertama adalah request sesudahnya. Skrip rollback tidak lagi diminta di komputer ini (P1).
- Worker melihat setiap aplikasi live saat menyala dan setiap 30 detik. Yang prosesnya hilang dinyalakan lagi, dengan jeda 1, 2, 5, 10, lalu 30 menit di antara percobaan yang gagal. Yang jalan tetapi tidak sehat tidak disentuh. Sesudah 3 menit mati, orangnya diberi tahu (P5).
- Product Owner dan Admin bisa mematikan aplikasi live dengan alasan dan menyalakannya lagi. Aplikasi project yang diarsipkan tetap jalan, bisa dimatikan, tidak bisa dinyalakan. Project baru bisa dihapus sesudah aplikasinya dimatikan, dan berkas serta datanya ikut terhapus (S4).
- Kunci deploy diisi, diganti, dan dihapus Admin lewat Settings project; tersimpan terenkripsi dan tidak pernah ditampilkan lagi. Product Owner melihat mana yang sudah terisi. Berkas kunci di server tetap berlaku sebagai cadangan (P6).
- Kedua image Docker memuat mesin agent, dan CI membangun lalu menyalakannya (P3).

**Halaman dan bahasa (bagian 12)**

- Home, Requests, Projects, dan Decisions membaca ulang sendiri selama terbuka. Yang dibaca halaman tanpa disentuh orang selama 5 menit, dan sambungan langsung, tidak dihitung sebagai pemakaian sesi. Halaman yang tidak disentuh setengah jam berhenti bertanya, jadi keluar otomatis tetap terjadi.
- Keputusan yang sedang terbuka di Home tetap terbuka walau daftarnya berubah.
- Halaman request menulis perubahan "being sent" sampai sumber project benar-benar menerimanya, dan "Live" hanya selama AI bekerja.
- Kalau worker mati lebih dari satu menit, setiap halaman mengatakannya: apa yang menunggu dan siapa yang bisa menyalakannya (W4).
- Kegagalan memuat halaman dan "halaman tidak ada" tetap di dalam kerangka aplikasi (W8).
- Pesan gagal memakai bahasa orangnya, menurut alasan dari server; juga saat server tidak menjawab (W10). `<html lang>` mengikuti bahasa halaman, dan tulisan pada lingkaran peran dan status terbaca di mode gelap (P10).
- Kata biasa di bagian 12.9 dan 12.10 berlaku juga untuk "send-back" dan "re-plan". Sebuah request tidak pernah disebut "run" di layar (W7).
- Peran yang dipinjamkan terlihat di Home dan Members (S5). Lampiran project yang diarsipkan tetap bisa dibuka (S6). Home memuat paling banyak 200 project (S8).
- **Insights, tab Results, menampilkan target** bagian 11.1 di bawah tabel per project: angka targetnya, angka rentang ini, dan statusnya (Reached, Not reached, Too early to tell). Target baru dinilai dari 10 hasil ke atas (20 pemeriksaan untuk False PASS). "Salah tolak" ditulis tidak diukur di aplikasi, dan target waktu menunggu orang ditulis belum ditetapkan (P11).

**Menjalankan sendiri**

- Folder tempat project hidup dibuat otomatis saat API dan worker menyala; di production folder itu harus sudah ada (P7).
- Selama `bun run dev`, menyimpan kode memulai ulang worker hanya sesudah langkah AI yang sedang berjalan selesai (P9).
- Route lama `POST /v1/spaces/:spaceId/aidlc/project` dihapus; project dibuat lewat `POST /v1/aidlc/projects` saja (S7).

**Yang masih perlu keputusan Alvien**

1. T1: angka batas ukuran perubahan untuk jalur penuh, dan apakah project lama ikut diperbarui.
2. T4: tes penerimaan selalu memakai `bun:test`, tidak ada langkah memasang dependency, dan tiap perintah CI dibatasi 120 detik. Ini fitur sendiri dan perlu rancangan yang disetujui dulu.
3. T5: Solution Architect dan Security Engineer menyala di project baru atau tidak. Sampai itu, request berisiko tinggi di project yang Security Engineer-nya mati tidak mendapat pemeriksaan keamanan; daftar agent mengatakannya.
4. T6: `medium` atau `high` untuk percobaan pertama, dan Opus 5.6. Perlu run nyata, jadi memakan biaya.

### 18.9 Agent dari ide ke PRD, skill baru, dan batas perbaikan tampilan (Haikal, 30 Desember 2026)

Branch `feat/agents-new-abilities`, dibuat di atas PRD 1.40. Tidak ada peran agent baru. Rincian cara kerjanya di
[`kemampuan-agent-produk.md`](kemampuan-agent-produk.md).

**1. Dari ide ke PRD produk (alat uji coba untuk bagian 19.2)**

| Urutan | Agent | Yang dikerjakan | Hasil |
| --- | --- | --- | --- |
| 1 | System Analyst | PRD produk paling banyak tiga halaman, cakupan versi pertama, dan daftar request dengan prioritas, layar, dan `dependsOn` | `prd.md`, `requests.json` |
| 2 | UI/UX Designer | Mencari produk sejenis (`WebSearch` saja). Program mesin memotret halamannya, lalu panggilan lain membaca gambarnya | `references.md`, `references/` |
| 3 | UI/UX Designer | Aturan tampilan seluruh produk dan dua layar terpenting yang bisa dibuka | `DESIGN.md`, `prototype/` |
| 4 | QA Engineer | Nilai 1 sampai 5 untuk delapan hal; lulus bila semuanya minimal 4 dan browser tidak menemukan kesalahan | Nilai di `product.json`, `pictures/` |
| 5 | Solution Architect | Panduan teknis dan bagian yang disentuh tiap request; kode yang menghitung mana yang boleh paralel | `architecture.md`, gelombang di `requests.json` |

- Hanya jalan dari terminal (`apps/engine/src/real-product.ts`) dan memakai kuota Claude, jadi tiap percobaan minta izin dulu.
- Pertanyaan yang menghalangi menghentikan kerja setelah PRD, sebelum biaya lain keluar.
- Pemotret hanya membuka alamat `https` publik. Alamat komputer sendiri, jaringan pribadi, dan pengalihan ke sana ditolak; halaman yang meminta
  login atau menolak dilewati, tidak diakali.
- Yang diserahkan versi terbaik, dan tidak pernah disebut lulus bila belum. Bila sebuah panggilan putus, versi terbaik sampai saat itu tetap ada.

**2. Beda dari `rancangan-agent-produk.md` (keputusan Haikal, mohon ditinjau Alvien)**

| Hal | Rancangan | Di sini |
| --- | --- | --- |
| Putaran perbaikan | Paling banyak 3 | Paling banyak 5 |
| Bentuk PRD | Fitur Must sampai Won't, "Asumsi" ditandai | Bentuk seed PRD dari [Mega-SDD](https://github.com/FarhanRiuzaki/Mega-SDD) (MIT, dipin di `apps/engine/vendor/mega-sdd/`): tiap klaim menunjuk sumbernya, yang tidak diketahui menjadi pertanyaan. Prioritas ada di tiap request |
| Panduan Designer | Satu panduan singkat | Skill yang sudah dipasang di bagian 4.5 |

**3. Yang berubah di request biasa**

- **Batas 5 putaran untuk tampilan saja (disetujui Alvien, 30 Des 2026: "biarin 5 aja").** Bila yang belum beres tinggal "Design check", sesudah 5 putaran request naik ke persetujuan akhir dengan hasil
  QA tetap belum lulus dan temuannya terlihat. Orang yang meminta perbaikan lagi memberi 5 putaran baru. Tes gagal, layar rusak, dan kriteria yang belum
  terpenuhi tetap tanpa batas (1.35).
- **Dokumen produk dibaca di setiap request** bila project menyimpan `docs/product/prd.md`: `prd.md`, `architecture.md`, dan `DESIGN.md` di folder utama. Request yang
  bertentangan dengan PRD produk disebut di rencananya. Project tanpa berkas itu berjalan seperti sebelumnya.
- **Tujuh skill baru** untuk Software Engineer, UI/UX Designer, dan Security Engineer, dirinci di bagian 4.5.

**4. Pembuktian**

- Tes dengan agent tiruan, 30 Des 2026: mesin agent 627 lulus, `packages/shared` 851 lulus, typecheck dan lint seluruh repo bersih.
- Tes web (2.138 lulus) dan API AI-DLC (731 lulus, dengan `AIDLC_LIVE=false`) dijalankan sebelum alurnya diselaraskan dengan rancangan. Sesudah itu tidak ada berkas
  web atau API yang berubah, jadi tidak diulang.
- Halaman jahat buatan sendiri dibuka lewat pemotret: tidak satu pun permintaannya sampai ke komputer ini.
- Pemotret di 14 situs nyata: kurang dari separuh terpotret. Sisanya menolak browser otomatis atau tidak menjawab, jadi referensi bisa kurang dari tiga.
- Satu percobaan dengan Claude sungguhan (booking servis bengkel motor) memakai **alur sebelum diselaraskan**: 6 layar, 45 menit, $20,59. Penilaian QA terakhirnya
  gagal karena jaringan.

**5. Yang belum** (keadaan 1.44; yang sudah selesai sejak itu ada di bagian 18.10)

- Alur yang sekarang (urutan baru, foto referensi, nilai QA) belum pernah dijalankan dengan Claude sungguhan. Begitu juga tujuh skill baru.
- Pemasangan ke mesin, halaman web, persetujuan, dan sakelar per project menunggu uji coba dinilai Alvien.
- Fondasi (huruf, ikon, komponen, foto berlisensi) dan PRD dari project yang sudah punya kode.
- Bagian 19.1 (Q-1 sampai Q-4), yang diminta dikerjakan lebih dulu, belum dimulai.

### 18.10 Bagian 19.1 dan 19.2 dibangun: kebuntuan QA, fondasi, dan rancangan produk di website (Haikal, 30 Desember 2026)

Alvien menyetujui pemasangan ke mesin dan website pada 30 Desember 2026 (disampaikan Haikal). Semua butir 19.1 dan 19.2 sekarang ada di
kode dan diuji dengan agent tiruan. **Belum satu pun dijalankan dengan Claude sungguhan**, dan tampilan webnya belum dinilai Alvien.

**1. Agent menyelesaikan sendiri kebuntuan QA (19.1)**

| # | Yang sekarang terjadi |
| --- | --- |
| Q-1 | Bukti kurang atau halangan teknis: Software Engineer melengkapi bukti untuk kriteria yang disebut QA, lalu QA menilai lagi. Tidak ada orang yang ditanya |
| Q-2 | Kriteria yang sama gagal tiga kali: Solution Architect menulis akar masalah dan cara lain (`root-cause.md`), lalu Software Engineer memakainya. Dua cara lain yang gagal sama menjeda request, dengan semua yang sudah dicoba di alasannya. Bukti yang diminta dua kali dan tetap kurang dihitung satu kegagalan |
| Q-3 | Project yang punya server: pengecekan browser menyalakannya di `127.0.0.1` dengan data contoh, tanpa kunci asli, dan mematikannya lewat PID miliknya. QA melihat halaman terisi, juga yang di balik login. Kesalahan yang sudah ada sebelum perubahan dicatat, tidak disalahkan ke request ini |
| Q-4 | Tes yang ditulis Software Engineer ikut dijalankan CI dan hasilnya dibaca QA. Tes terkunci tetap tidak boleh diubah |

Solution Architect hanya boleh menulis satu berkas itu di tahap ini. Tiap putaran dan alasannya tercatat di Activity.

**2. Fondasi tampilan**

Folder `apps/engine/vendor/foundation/`: delapan keluarga huruf (OFL), satu set ikon (lisensinya ikut tersimpan), dan komponen buatan sendiri untuk mode
terang dan gelap. Agent menyebut nama hurufnya, mesin yang menyalin berkas dan lisensinya. Belum ada foto stok, karena belum ada yang lisensinya tercatat; layar
dirancang supaya tetap baik tanpa foto. Aturannya di `apps/engine/rules/foundation.md`.

**3. PRD dari project yang sudah punya kode**

Tiap fakta menunjuk berkas dan barisnya, dan program memeriksa bahwa berkas dan baris itu ada. Dugaan ditulis terpisah di bagian "J. Guesses". PRD
yang sudah dimiliki project dilengkapi, tidak ditimpa. Aturannya di `apps/engine/rules/product-prd-code.md`.

**4. Rancangan produk di website (19.2)**

Sakelarnya **per project** di Pengaturan project, bawaannya mati. Mati berarti request berjalan seperti sebelumnya.

| Langkah | Yang dilihat orang |
| --- | --- |
| 1 | Halaman project menawarkan "Tulis ide" (project kosong) atau menyusun PRD dari kode (project yang sudah berisi) |
| 2 | Halaman request menyebut bagian yang sedang dikerjakan, misalnya "Mencari referensi" atau "Menilai desain" |
| 3 | Pertanyaan yang menghalangi ditanyakan lebih dulu, sebelum biaya lain keluar |
| 4 | **Satu persetujuan:** gambar dua layar terpenting (laptop dan HP, terang dan gelap), nilai desain dan yang masih kurang, referensi, daftar request, dan dokumen lengkapnya |
| 5 | Sesudah disetujui, dokumennya masuk `main` project. Tidak ada kode, CI, persetujuan akhir, atau deploy |
| 6 | Daftar request muncul di halaman project sebagai saran. Tidak ada yang jalan sendiri; orang mengirimnya satu per satu |

Yang dijaga kode:

- Persetujuan berlaku untuk isi yang persis dilihat orang. Dokumen yang berubah sesudahnya, atau berkas lain yang ditaruh orang di cabang itu, tidak masuk
  `main`; versi yang tadi dibaca ditawarkan lagi tanpa biaya.
- Dokumen yang sementara itu diubah orang di `main` tidak pernah ditimpa; request berhenti dan bertanya.
- Kerja yang terputus dilanjutkan dari bagian terakhir yang selesai, juga di tengah putaran perbaikan desain.
- Tulisan agent tampil sebagai teks biasa, alamat selain `http` dan `https` tidak menjadi tautan, dan halaman HTML buatan agent tidak pernah dibuka di
  website; yang tampil gambarnya.
- Satu project hanya punya satu rancangan yang berjalan. Yang ditolak atau dihentikan boleh diganti.

Request yang mengubah aturan produk ikut memperbarui `docs/product/prd.md` di run yang sama, dan perubahan itu ada di rencana yang disetujui. Bila
bentrok dengan `main`, perubahan PRD itu ikut dibawa; bila barisnya sama, rencananya ditulis dan disetujui lagi.

**5. Kontrak yang bertambah (semuanya opsional)**

- Migrasi `0063_aidlc_product_plan`: `product_plan` di project, `product` dan `product_request` di run.
- API: `GET …/aidlc/product`, `GET …/aidlc/runs/:id/product`, dan `GET …/aidlc/runs/:id/product/pictures/:name` (hanya gambar yang disebut rancangannya).
- Tiga belas judul kejadian baru di `EVENT_TITLES`. Judul lama dan versi skema kejadian tidak berubah.

**6. Beda dari rancangan, mohon ditinjau Alvien**

- Mockup web tidak dibuat terpisah: layarnya langsung dibangun dengan komponen yang ada, dan gambarnya yang dinilai. Selama belum disetujui sakelarnya tetap mati.
- Tiga beda di bagian 18.9 butir 2 tetap berlaku (5 putaran, bentuk PRD Mega-SDD, skill Designer).

**7. Pembuktian**

Tes dijalankan 30 Desember 2026 di laptop Windows Haikal, tanpa jaringan dan tanpa Claude. Berkas yang gagal di putaran pertama dibetulkan atau diulang.
Website, aturan bersama, dan API diuji lagi sesudah digabung dengan PRD 1.47; mesin agent tidak, karena gabungan itu tidak mengubahnya.

| Bagian | Hasil |
| --- | --- |
| Aturan bersama (`packages/shared`) | 881 lulus |
| Website (`apps/web`) | 2.160 lulus |
| Mesin agent (`apps/engine`) | 682 lulus |
| API (`apps/api`) tanpa modul `reports` | 1.746 lulus, 2 gagal di `seed.test.ts` |
| Modul `reports`, sebelum digabung | 61 gagal |
| Tipe dan lint | Bersih |

- 61 tes `reports` gagal karena modul itu memakai izin folder dan `/proc` milik Linux. Modulnya tidak diubah di versi ini.
- 2 tes `seed.test.ts` gagal karena database laptop ini mengurutkan huruf dengan cara "C", jadi "AI-DLC" muncul sebelum "Admin".
- Keduanya perlu dijalankan lagi di Linux sebelum masuk `main`.
- Satu tes lama disesuaikan dengan Q-2 (`attachments-run.test.ts`): kriteria yang sama gagal tiga kali sekarang dicari akar masalahnya. Rencana ditulis
  ulang bila yang gagal berbeda-beda.
- Dua pemeriksa yang tidak melihat alasan pembuatnya menilai kodenya. Semua temuan penting diperbaiki dan diberi tes.
- Layarnya dilihat di browser (Indonesia, gelap, dialog) dengan data contoh, tanpa error. Alur penuh lewat website belum pernah dijalankan.

**8. Yang belum**

- Percobaan dengan Claude sungguhan, untuk bagian 19.1 maupun 19.2. Tiap percobaan memakai kuota, jadi menunggu izin.
- Penilaian orang atas dua layar tanpa label ("Uji coba" di `rancangan-agent-produk.md`). Nilai dari QA bukan bukti akhir.
- Request #5 di lapak-kerja belum dibuka lagi.
- Pesanan 19.3 (project yang sudah ada tidak mentok di setelan), 19.4 (susunan kode), dan 19.5 (aplikasi mobile).
- Foto stok berlisensi. Referensi juga bisa kurang dari tiga, karena banyak situs menolak browser otomatis.

### 18.11 Bagian 19.3 sampai 19.8 dibangun dan digabung dengan versi 1.54 (Haikal, 31 Desember 2026)

Butir 19.3 sampai 19.7 sekarang ada di mesin, kecuali pembuatan APK (19.5 A-3 dan A-5). 19.8 memakai versi Alvien sebagai dasar, 19.9
diperiksa ulang dan tujuh kesalahannya diperbaiki. Diuji dengan agent tiruan, tetapi **pengujian sesudah digabung belum selesai** (butir 5).
**Belum ada yang dijalankan dengan Claude sungguhan**, dan bentuk kontraknya di [`usulan-kontrak-19.3-19.6.md`](usulan-kontrak-19.3-19.6.md)
belum dibaca Alvien.

**1. Yang sekarang ada**

| Bagian | Yang sekarang terjadi |
| --- | --- |
| 19.3 | Project yang sudah ada tidak mentok di setelan: paketnya dipasang dan build-nya dijalankan lebih dulu, dan yang sudah rusak sebelum perubahan dicatat, tidak disalahkan ke request. Tes lama yang tidak berlaku lagi bisa dipensiunkan lewat rencana yang disetujui di G1 |
| 19.4 | Susunan kode tersimpan di `docs/structure.md`, rencana yang salah letak dikembalikan sebelum G1, CI memeriksa letak, nama, panjang, format, dan lint berkas yang disentuh, dan QA menilai mutunya |
| 19.5 | Aplikasi HP (Expo) dikenali, dicoba di browser seukuran HP, dan log request menyebut bahwa APK belum bisa dibuat beserta keadaan Docker di komputer itu |
| 19.6 | Rilis yang pasti gagal kembali menunggu di G3 dengan alasannya, versi di `main` bisa dirilis lagi tanpa agent, dan port yang bentrok ditanyakan saat project dibuat |
| 19.7 | Mesin menerima model dan effort per agent. Alvien membangun hal yang sama beserta halamannya; keduanya disatukan di 18.14 |
| 19.8 | Tujuh pengaman ditambahkan ke versi Alvien, tanpa field baru: daftarnya ada di dokumen kontrak |

**2. Yang diperbaiki di 19.9**

- **Nomor request.** Request perbaikan yang sekaligus membuat project mendapat nomor 1, walau repository-nya sudah membawa run lama, sehingga mesin
  membaca berkas request lama. Sekarang nomornya disusulkan sesudah run terakhir di repository itu.
- **Bukti perbaikan (K-5).** Tes dijalankan pada versi lama di folder tersendiri, dengan paket, build, dan setelan tes versi itu. Tes yang tidak
  bisa dimuat di sana tidak dihitung sebagai bukti.
- **Temuan di berkas yang tidak boleh diubah agent** (berkas kunci seperti `.env`, tes terkunci, `.aidlc/`). Dulu request-nya berputar terus.
  Sekarang temuan itu ditandai sebagai pekerjaan orang. Request yang isinya hanya temuan seperti itu berhenti sebelum memanggil agent.
- **Nama project** tidak ditanyakan lagi untuk perbaikan kedua dari laporan yang sama.
- **Tautan ke laporan** hanya muncul bagi yang boleh membukanya.
- **Pengecekan yang menunggu di project terarsip** mengatakan bahwa ia tidak dimulai, dan bisa dihapus.
- **K-12:** sepuluh bahasa lagi disebut "tidak diperiksa", misalnya Zig dan Fortran. Bahasa yang tidak ada di daftar tetap tidak disebut.

**3. Beda dari tulisan PRD, mohon ditinjau Alvien**

- **K-5** meminta semua temuan yang disetujui hilang pada pemindaian kedua. Temuan yang hanya bisa dikerjakan orang tidak hilang, dan tidak
  mengembalikan pekerjaan ke Software Engineer. Ia tetap ditulis **masih terbuka** di log, halaman request, dan laporan.
- **S-2:** request kecil (jalur ringan) di project kosong mengikuti standar, tetapi tidak menulis `docs/structure.md`, karena tidak ada rencana yang
  disetujui orang. Catatannya dibuat di request pertama yang memakai rencana.
- **A-4:** pemeriksaan alat berjalan saat rencana selesai ditulis, bukan saat project dibuat, karena baru di situ diketahui aplikasinya untuk HP. Yang
  diperiksa hanya Docker, sebab SDK akan ada di dalam image-nya (A-3).

**Diputuskan Haikal, 31 Desember 2026 (19.4)**

- Project web baru memakai Tailwind CSS. Warna bawaan Tailwind dimatikan, jadi hanya warna dari rancangan project yang bisa dipakai.
- Kode web hanya boleh saling memakai ke satu arah: halaman, fitur, lalu bagian bersama. Hanya `queries.ts` yang menyentuh database. Setelan ESLint
  di standar menolak yang melanggar; dicoba dengan alat lint milik CI: 17 pelanggaran ditolak, 14 berkas yang benar lolos.
- Lint pertama di laptop ini makan 123 detik karena paketnya baru pertama kali dibaca, sesudahnya 18 detik. Batas CI 300 detik.

**4. Batas yang diketahui**

- Kunci baru yang ditulis System Analyst di tes terkunci tetap membuat CI merah bila Security Engineer mati.
- Log aktivitas tetap menyebut nomor request saat dikirim, walau nomornya disusulkan.
- Laptop Windows butuh sekitar 0,1 detik untuk tiap program yang dinyalakan, jadi beberapa tes panjang diberi batas lebih longgar: `product-engine` 180 detik,
  `two-live` dan satu tes `retired` 300 detik. Satu tes `retired` dan satu tes `deploy-engine` diukur sendirian: waktunya sama dengan sebelum digabung.
  37 berkas lain, umumnya yang menjalankan request utuh, juga 300 detik per tes: `engine`, `deploy-engine`, `deploy-setup`, `sync-engine`, `blamed`, `activity`,
  `areas-engine`, `deploy-guide`, `evidence-event`, `notes`, `own-ports`, `run-number-engine`, `store-engine`, `triage-engine`,
  `effects-engine`, `standstill-engine`, `file-names`, `stop-engine`, `push`, `leftovers`, `browser`,
  `phone-app`, `fleet`, `static-page`, `plan-summary-engine`, `own-git`, `metrics-engine`, `plan-check-engine`,
  `event-titles-engine`, `writable-engine`, `prepared-hook`, `foundation`, `agent-settings`, `kept-work`, `fixture-app`,
  `spend-cap-cli`, `live-folder`.
  Enam berkas yang tadinya memakai batas bawaan 5 detik sekarang 60 detik: `infra`, `cleanup`, `figma`, `patch`, `ports`, `security-copy`.
- Migrasi `0064_aidlc_security_checks` milik versi 1.54 hanya menambah tabel. Di database website laptop Haikal sudah dipasang, sesudah dicadangkan dan
  cadangannya dicoba dipulihkan.

**5. Pembuktian**

Dijalankan 31 Desember 2026 di laptop Windows Haikal, tanpa Claude. Haikal meminta sisanya ditunda, jadi **tes web dan API belum selesai di kode
gabungan, dan 18 tes mesin belum diulang**.

| Bagian | Hasil di kode gabungan |
| --- | --- |
| Mesin agent (`apps/engine`) | 84 dari 84 berkas dijalankan, 914 tes: 896 lulus, 18 belum terbukti |
| API (`apps/api`) | 16 dari 177 berkas (`src/kernel`): 93 lulus. Sebelumnya, 24 tes di berkas pengecekan keamanan lulus. **160 berkas lain belum dijalankan** |
| Website (`apps/web`) | **Belum selesai**: terhenti di tengah jalan karena memori, tanpa hasil lengkap. Yang lulus hanya tes pilihan: 74 tes layar terkait dan `product-capture` |
| Aturan bersama (`packages/shared`) | 929 lulus tepat sesudah digabung. Dua perbaikan sesudahnya hanya diuji lewat berkas yang terkait |
| Tipe dan lint | Tipe bersih di keempat bagian, lint bersih sesudah digabung. Sesudah itu lint hanya untuk berkas yang diubah |

- **18 tes mesin yang belum terbukti** semuanya kehabisan waktu di putaran pertama, saat dua berkas berjalan bersamaan. Tidak ada yang menunjukkan hasil
  salah, tetapi belum ada yang lulus dengan batas waktu baru: `deploy-engine` 7, `sync-engine` 7, `effects-engine` 2, `standstill-engine` 2.
- 17 tes lain yang gagal di putaran pertama lulus saat diulang. Tiga di antaranya tesnya sendiri yang keliru dan dibetulkan: kunci merge, kecepatan log
  aktivitas, dan proses yang mati saat QA. Dua yang pertama dicoba juga dengan kode yang sengaja dirusak, dan tetap menangkapnya.
- Bukti bahwa data aplikasi tidak hilang saat rilis (`live-folder`) lulus utuh. Tes yang memutus rilis di tiap langkah makan 224 detik; kodenya tidak
  berubah sejak sebelum digabung.
- Dua putaran dihentikan karena memori laptop hampir habis, bukan karena kodenya.
- Melanjutkan, satu bagian sekali jalan: `bun test test/<berkas>.test.ts` di `apps/engine` untuk keempat berkas di atas, lalu `bun run test` di `apps/web`,
  lalu `bun run test` di `apps/api`. Yang diketahui gagal di Windows ada di 18.10 butir 7 (61 di `reports`, 2 di `seed.test.ts`).

**6. Yang belum, dan menunggu izin atau keputusan**

- Sisa tes di butir 5, sebelum kode ini masuk `main`.
- Layar baru belum dinilai orang di website dengan akun masuk.
- Percobaan dengan Claude sungguhan untuk 19.1 sampai 19.9, karena memakai kuota.
- Semgrep dan Gitleaks belum terpasang di laptop ini, jadi pengecekan keamanan menulis bagian itu "tidak diperiksa".
- APK (19.5 A-3 dan A-5): izin mengunduh image Docker, dan bentuk kontraknya.
- Layar web untuk 19.8 D-4 dan D-5, sesudah mockup-nya disetujui Alvien. K-8 dan layar 19.7 sudah dibangun Alvien (18.14).
- Isi paket pilihan model (M-2) dan bawaan Opus 5.6 (M-6).

### 18.12 Aplikasi HP dengan React Native, Flutter, atau Kotlin (Haikal, 31 Desember 2026)

Orang bisa memilih aplikasi HP dibuat dengan React Native, Flutter, atau Kotlin, dan website tetap Next.js. Tiap pilihan punya standar clean
architecture sendiri yang dijaga mesin (19.5 A-6 sampai A-9). **Flutter dan Kotlin belum terbukti:** belum ada kode Flutter atau Kotlin yang pernah
di-build atau dijalankan, karena alatnya belum terpasang. Ketiganya juga belum dicoba dengan Claude sungguhan.

**1. Yang sekarang ada**

| Bagian | Yang sekarang terjadi | Commit |
| --- | --- | --- |
| Pilihan bahasa | Isian "Dibuat dengan" di form project baru, rencana baru, dan request baru: Belum ditentukan, Website (Next.js), React Native, Flutter, atau Kotlin. Hanya muncul selama project belum punya aplikasi. Bahasa yang disebut di kalimat request pertama juga dibaca, dan kalimat yang tidak jelas ditanyakan, bukan ditebak. Bila tidak ada pilihan untuk aplikasi HP, System Analyst menanyakannya sekali dan menyarankan React Native. Rencana yang memilih sendiri, atau tidak memakai pilihan itu, dikembalikan. Pilihannya bisa diganti lewat catatan pada keputusan rencana, misalnya "Ganti Flutter ke Kotlin", selama belum ada yang dibangun, juga sesudah rencana produknya disetujui | `b20566d6`, `e63c318f`, `3b403096` |
| Satu aplikasi, satu bahasa | Request berikutnya ikut pilihan yang sudah ada. Pilihan, jawaban, catatan, atau request yang dibuka lagi ditolak bila membawa bahasa lain dari request yang masih terbuka. Penolakannya menyebut nomor request itu dan apa yang bisa dilakukan. Website yang tidak dipilih siapa pun baru menjadi pilihan saat rencananya disetujui | `e63c318f`, `3b403096` |
| Standar tiap bahasa | Folder, nama berkas, arah pemakaian kode, dan bentuk tes terkunci untuk React Native, Flutter, dan Kotlin ada di `apps/engine/rules/structure.md`. Project baru mendapat bagiannya sebagai `docs/structure.md`. Flutter punya pratinjau versi web. Kotlin memberi QA gambar layar dari tesnya | `b20566d6` |
| Mengenali | Mesin membedakan Expo, Flutter, dan Kotlin dari berkas project, dan membaca aturan nama tiap bahasa | `a873242d` |
| Arah kode | Tabel "File in, May import, Never imports" di `docs/structure.md` dijaga CI untuk Dart dan Kotlin tanpa alatnya. Layar, ViewModel, dan cubit tidak bisa memakai jaringan atau penyimpanan langsung. Untuk website dan React Native, lint yang menjaganya: CI merah bila setelan lint itu tidak ada, dikurangi, atau dimatikan, dan website hanya memakai database di `src/db/` dan `queries.ts`. Pelanggaran lama tidak disalahkan ke request | `9186067c`, `0b6a9820` |
| Pengecekan | Alat bahasa itu dijalankan sesudah pengecekan lain. Tes terkunci tanpa hasil membuat CI merah. Yang kurang di komputer (plugin, paket, Android SDK, Java) dihitung belum dicoba, bukan kesalahan agent. Langkah yang melewati batas waktu menghentikan request untuk dilihat orang. Yang sudah gagal sebelum request ini tidak disalahkan ke request | `e0898c67`, `e06a2c0f` |
| Belum dicoba | Tanpa alatnya, request tetap jalan sampai persetujuan akhir. Kartu persetujuan, halaman request, hasil QA, file, riwayat, Kantor 3D, mode jaring, dan audit Admin bilang belum ada yang mem-build atau mencobanya, dan kartu persetujuan menyebut apa yang belum ada. Menyetujuinya perlu centang bahwa orangnya tahu, dan aplikasinya tidak dirilis. "Cek lagi" menjalankan pengecekan otomatis pada versi yang sama, sebelum atau sesudah disetujui: tanpa alatnya tidak ada yang berubah dan tidak ada agent yang bekerja, dan bila merah request-nya terbuka lagi | `c899ab7f` |
| Format dan kerangka Android | Folder yang hanya bisa dibuat Flutter (`android/` dan `web/`) dibuat Orchestrator dalam commit sendiri sebelum Software Engineer mulai. Kode Dart dirapikan dengan `dart format`, dan Kotlin dengan Spotless bila project memakainya, sebelum pengecekan. Tes terkunci Dart dirapikan sebelum disetujui orang. Tanpa alatnya tidak ada yang dibuat atau diunduh, dan log request menyebut bahwa foldernya belum ada. Aplikasi yang digabung tanpa dicoba menyimpan versinya, dan baru bisa dirilis sesudah dicoba | `74c954ba` |

**2. Yang berubah untuk project lama**

- Project yang sudah berisi aplikasi Flutter atau Kotlin sekarang dihitung sebagai aplikasi HP: halamannya dibuka seukuran layar HP, dan UI/UX Designer
  merancang untuk HP.
- Project website dan Expo dibaca seperti sebelumnya. Project yang sudah punya aplikasi tidak ditanya pilihan bahasa.
- **Untuk semua request, bukan hanya aplikasi HP:** judul "Sudah diperiksa: menunggu persetujuan akhir" menjadi "Siap untuk persetujuan akhir"
  (`c899ab7f`). Yang berubah hanya kata di layar, judul kejadian di log tetap.

**3. Diperbaiki sesudah diperiksa ulang**

Sesudah bagian ini pertama kali ditulis, pemeriksa yang tidak ikut menulis kodenya menemukan kesalahan yang lolos dari tes. Di dua
baris pertama, "sebelum" dan "sesudah" diukur dengan kalimat dan berkas uji yang sama.

| Yang salah | Sebelum | Sesudah | Commit |
| --- | --- | --- | --- |
| Kalimat pilihan bahasa salah dibaca, misalnya "Ganti Flutter ke Kotlin" | 6 dari 22 salah | 0 dari 22. Dari 53 kalimat baru tidak ada salah tebak, 2 di antaranya ditanyakan ke orangnya | `3b403096` |
| Arah pemakaian kode: layar bisa memakai jaringan atau penyimpanan langsung, dan pemakaian yang benar (`BuildConfig`, `R`) ditolak | 20 dari 28 kasus salah | 0 dari 28 | `0b6a9820` |
| Alat, plugin, atau Java yang kurang dianggap kesalahan Software Engineer, jadi ia terus memperbaiki kode yang benar | Ditemukan dari membaca kode | 12 dari 12 pesan uji dibaca benar | `e06a2c0f` |
| Contoh aplikasi Flutter dan Kotlin, dan panduannya | Catatan yang gagal disimpan menutup aplikasi Kotlin, beberapa kegagalan membuat halaman Flutter memuat terus, dan panduannya belum menyebut Command-line Tools Android | Kegagalan tampil sebagai kalimat. Data yang gagal dibaca bisa dicoba lagi, dan catatan yang gagal disimpan tidak hilang dari isiannya. Panduannya dilengkapi. Kodenya dibaca baris demi baris, belum di-compile | `2736e101`, `01882e34` |

**4. Yang terbukti dan yang belum**

| | Terbukti | Belum |
| --- | --- | --- |
| React Native | Contohnya sungguh dijalankan: lint 0 kesalahan, `tsc` 0 kesalahan, 4 dari 4 tes lulus, di-build, lalu dibuka di browser dan tombolnya dicoba. 64 dari 64 kasus aturan dinilai benar oleh lint | APK, HP sungguhan |
| Website | Aturan database dijalankan dengan ESLint 9.39.5 yang asli: 8 berkas yang melanggar ditolak, 8 yang benar lolos | |
| Flutter | Pembaca aturan: 30 berkas contoh lolos, 5 yang sengaja melanggar ditolak. Versi paket dan sidik jari unduhan cocok dengan sumber resmi | Build, tes, pratinjau, APK |
| Kotlin | Pembaca aturan: 35 berkas contoh lolos, 11 yang sengaja melanggar ditolak. Pola di `ArchitectureTest.kt` dijalankan di Java: 14 dari 14. Versi utama ada di gudang resminya | Build, tes, gambar layar, APK |
| Mesin | Dengan program tiruan bernama `flutter` dan `gradle` | Keluaran alat yang asli |
| Layar | Isian di form project baru dilihat di browser: kelima pilihan, bahasa Inggris (terang) dan Indonesia (gelap), tanpa error. Isian di form request baru juga dilihat: tampil lagi di halaman cek sebelum dikirim, kosong lagi saat project diganti, dan tidak muncul untuk project yang sudah punya aplikasi | Dinilai orang |

Tes, 31 Desember 2026, tanpa Flutter, Gradle, atau Claude sungguhan. "Dilihat" berarti dijalankan sendiri oleh sesi yang menyusun laporan ini,
"dilaporkan" berarti disampaikan oleh sesi yang menulis kodenya.

| Yang diuji | Hasil | Dasar |
| --- | --- | --- |
| Semua aturan bersama AI-DLC (`packages/shared/src/aidlc`) | 854 dari 854 | Dilihat |
| Pilihan bahasa dan "belum dicoba" di layar (`new-request-draft`, `new-project-dialog`, `new-plan-dialog`, `log`, `fail-words`, `untried-pages`, `untried-notice`) | 63 dari 63 | Dilihat |
| Pilihan bahasa, keputusan, project baru, pindah jalur, buka lagi, produk, "Cek lagi", dan rilis lagi di API (`build-with`, `decisions`, `new-project`, `path`, `reopen-request`, `product`, `try-again`, `release-again`) | 88 dari 88, satu berkas per satu berkas | Dilihat |
| Rilis dan berhenti di API (`release`, `stop-request`, `stopped-queue`, `stop-work`) | 30 dari 30 | Dilihat |
| Layar lain yang tersentuh | 14 berkas 120 dari 120, `architecture` dan `log` 95 dari 95 | Dilaporkan |
| Pengecekan Flutter dan Kotlin di mesin (`toolchain`) | Semua lulus, dijalankan dalam 4 kelompok | Dilihat |
| Format dan folder Flutter (`app-shape`) | 11 dari 11 dalam sekali jalan | Dilihat |
| Standar dan pilihan di mesin (`structure`) | 28 dari 28, dijalankan dalam 2 kelompok | Dilihat |
| Rilis di mesin (`deploy-engine`) | 36 dari 36, dijalankan satu per satu | Dilaporkan |
| Petunjuk agent dan rencana produk (`deploy-guide`, `prompts`, `boundaries`, `product`) | 84 dari 84 | Dilaporkan |
| Request utuh aplikasi HP (`phone-app`) | 12 dari 12, dijalankan per kelompok | Dilaporkan |
| Rencana produk utuh (`product-engine`) | 9 dari 9, dijalankan bertahap, bukan sekali jalan | Dilaporkan |
| Tipe dan lint | Bersih untuk berkas yang diubah | Dilaporkan |

Angkanya tidak untuk dijumlahkan, karena ada tes yang dijalankan lebih dari sekali. Rangkaian tes penuh (`bun run check`) dan E2E belum dijalankan
untuk perubahan ini, atas permintaan Haikal (18.11 butir 5).

**5. Batas yang diketahui**

- **Belum ada aplikasi Flutter atau Kotlin yang di-build dengan alat yang asli.** Cara mesin membaca keluaran alatnya diambil dari kode sumber alat itu,
  bukan dari hasil yang pernah dilihat.
- APK, aplikasi iPhone, dan toko aplikasi belum ada (19.5 A-3, A-5, dan "Belum termasuk"). Folder Flutter dibuat dengan id `com.example.<nama>`, yang
  harus diganti sebelum masuk toko aplikasi.
- Selama aplikasinya belum dicoba, QA hanya membaca kode dan tesnya. Tes yang butuh HP atau emulator (`integration_test/`, `src/androidTest/`) tidak dijalankan.
- Kotlin tidak punya pratinjau di browser.
- Bila beberapa request terbuka dari aplikasi baru yang sama sudah memegang satu pilihan, menggantinya lewat salah satu ditolak sampai yang lain ditutup.
- Setelan lint yang dipersempit untuk sebagian berkas, dan aturan yang dimatikan lewat komentar di dalam berkas kode, belum tertangkap.
- Kode Kotlin memakai nama paket tiga bagian (`com.acme.jobs`). Nama yang lebih panjang, seperti `id.co.acme.jobs`, hanya untuk `applicationId`.
- Di contoh Flutter, pindah tab membuang keadaan halaman sebelumnya, dan `JobModel` tidak pernah dianggap sama dengan `Job` yang isinya sama.
- Tes terkunci Dart dan Kotlin hanya bisa dipensiunkan satu berkas penuh.
- Perbaikan dari laporan keamanan tidak dibuktikan dengan menjalankan tes barunya pada kode lama bila tesnya Dart atau Kotlin.
- Pemeriksaan arah membaca kode sebagai teks. Berkas tes dan skrip Gradle tidak diperiksa. Untuk Flutter hanya `lib/` di folder utama yang dibaca, bukan
  aplikasi di subfolder seperti `apps/phone/`.
- Project Kotlin yang bukan aplikasi Android tidak mendapat pengecekan ini.
- Paket atau plugin yang belum pernah diunduh, termasuk nama yang salah tulis, dihitung "belum dicoba", bukan salah. Namanya disebut supaya orang bisa menilai.
- Bila project punya pengecekan Kotlin sendiri, tes terkunci lama yang tidak ikut jalan hanya dicatat. Yang membuat CI merah hanya tes terkunci dari request itu.
- Perapian format tidak pernah membuat CI merah. Berkas yang gagal dirapikan tetap lewat dengan catatan, dan Kotlin tanpa Spotless tidak dirapikan.
- Bila Flutter ada tetapi gagal membuat foldernya, request berhenti dan menunggu orang, karena agent tidak bisa memperbaikinya. Bila Flutter baru dipasang
  sesudah aplikasinya ditulis, "Cek lagi" memakai satu langkah Software Engineer saat foldernya dibuat.
- "Cek lagi" hanya untuk request yang menunggu persetujuan akhir atau yang sudah digabung.

**6. Yang menunggu orang**

- Izin Haikal untuk mengirim commit-nya ke GitHub, karena semuanya baru ada di laptopnya, dan untuk menyalakan ulang website lokal, yang masih memakai
  sebagian kode lama.
- Memasang Flutter 3.50.4 dan Gradle 9.7.0, lalu membuktikan contohnya dengan [`panduan-flutter-kotlin.md`](panduan-flutter-kotlin.md). Contoh aplikasi dan
  `verify.sh`-nya ada di `docs/aidlc/contoh-hp/`. Haikal menyerahkan ini ke temannya.
- Memilih apakah mesin boleh mengunduh paket sendiri (`AIDLC_APP_DOWNLOADS=1`). Bawaannya tidak.
- Alvien membaca A-6 sampai A-9, karena rancangannya di 19.5 hanya React Native.
- Percobaan dengan Claude sungguhan, karena memakai kuota.

### 18.13 Ringkasan pekerjaan Haikal, 30 dan 31 Desember 2026

Daftar semua yang ditambahkan Haikal (dengan bantuan Claude Code) di cabang `feat/agents-new-abilities`. Rincian, angka tes, dan batasnya tetap di
bagian yang dirujuk. **Semua butir baru diuji dengan agent tiruan**, kecuali yang disebut lain di bawah tabel.

| # | Yang ditambahkan | Keadaan | Rincian |
| --- | --- | --- | --- |
| 1 | Aplikasi HP dengan React Native, Flutter, atau Kotlin sesuai pilihan orang, lewat isian "Dibuat dengan" atau kalimat request | Di mesin dan web. Flutter dan Kotlin belum pernah di-build | 18.12 |
| 2 | Project web baru memakai Tailwind CSS. Next.js sebagai bawaan adalah keputusan Alvien (1.48) | Di mesin | 18.11 |
| 3 | Clean architecture untuk website dan ketiga jenis aplikasi HP. Kode yang melanggar arah pemakaian dikembalikan ke Software Engineer | Di mesin | 18.11, 18.12 |
| 4 | Aplikasi yang tidak bisa di-build di komputer itu ditandai "belum dicoba", bukan lulus, dan bisa dicek lagi | Di mesin dan web | 18.12 |
| 5 | Contoh aplikasi Flutter dan Kotlin, dan panduan memasang alatnya | Ditulis, belum di-build | 18.12 |
| 6 | Dari ide menjadi PRD produk, rancangan layar, dan daftar request, dengan satu persetujuan | Di mesin dan web, sakelarnya bawaan mati | 18.9, 18.10 |
| 7 | PRD produk dari project yang sudah punya kode | Di mesin dan web | 18.10 |
| 8 | Agent menyelesaikan sendiri kebuntuan QA: melengkapi bukti, lalu mencari akar masalah dan cara lain | Di mesin | 18.10 |
| 9 | Tujuh skill baru. Software Engineer: Ponytail, Karpathy Guidelines, ECC, Matt Pocock Skills, dan Superpowers. UI/UX Designer: Unslop. Security Engineer: Cloudflare Security Audit | Di mesin | 4.5.5, 18.9 |
| 10 | Perbaikan yang hanya soal tampilan paling banyak 5 putaran, lalu orang yang memutuskan | Di mesin | 18.9 |
| 11 | Project yang sudah ada tidak mentok di setelan. Kerusakan lama tidak disalahkan ke request baru, dan tes lama bisa dipensiunkan dengan persetujuan orang | Di mesin. Tes yang dipensiunkan terlihat di web, di persetujuan rencana | 18.11 |
| 12 | Rilis yang gagal bisa dicoba lagi tanpa request baru | Di mesin dan web | 18.11 |
| 13 | Model dan effort per agent | Di mesin dan web. Halaman dan penyimpanannya buatan Alvien (`9422684d`), disatukan dengan versi Haikal | 18.11, 18.14 |
| 14 | Tujuh pengaman di perombakan tampilan (19.8) dan tujuh perbaikan di pemeriksaan keamanan (19.9). Dasar keduanya buatan Alvien | 19.8 di mesin, layarnya belum ada. 19.9 di mesin dan web | 18.11 |

**Agent yang mengerjakan website dan aplikasi HP sama, yaitu Software Engineer.** Skill kodenya berlaku untuk semua jenis project. Yang membedakan adalah
standar di `apps/engine/rules/structure.md` untuk jenis aplikasi itu. Belum ada skill khusus Flutter, Kotlin, atau React Native.

**Yang belum, untuk semua butir di atas**

- Alur yang sekarang belum pernah dijalankan dengan Claude sungguhan. Satu percobaan pada 30 Desember memakai alur produk sebelum diselaraskan (18.9 butir 4).
- Flutter dan Kotlin belum pernah di-build, dan APK belum bisa dibuat untuk ketiga pilihan.
- E2E belum dijalankan. Rangkaian tes penuh dijalankan sesudah digabung (18.14).

### 18.14 Pekerjaan Haikal digabung dengan versi 1.58 (1 Januari 2027)

35 commit Haikal dan 30 commit Alvien, yang berpisah di versi 1.54, sekarang satu. Sebelas berkas bentrok.

**1. Model dan effort per agent (19.7) dibangun dua kali, sekarang satu**

| Bagian | Yang dipakai |
| --- | --- |
| Daftar model, effort, tiga pilihan jadi, halaman Pengaturan, dan penyimpanannya | Versi Alvien |
| Setelan yang tersimpan diperiksa lebih dulu: model atau effort yang tidak ada di daftar tidak menjalankan agent | Versi Haikal, sekarang meminta model dan effort keduanya |
| Model yang ditolak Claude Code menghentikan langkah itu dengan nama modelnya, tanpa diam-diam memakai model lain | Versi Haikal. Pesannya sekarang mengarah ke Pengaturan, tab Pembantu AI |
| Effort langkah yang punya effort sendiri (rancangan produk, Figma) | Rumus Alvien: naik atau turun sejauh pilihan Admin dari medium |
| Mengulang di rancangan produk (M-4) | Versi Haikal: naik satu tingkat, hanya bila Admin memilih selain medium |

Setelan bisa menempel di request (`RunState.agentSettings`) atau datang dari versi aturan Admin yang dipakai request itu. Website memakai yang kedua.
Bila keduanya ada, yang menempel di request yang berlaku.

**2. Yang disesuaikan supaya cocok**

- OWASP ZAP (K-8) menguji versi yang nanti di-merge, yaitu dengan lock file yang ditambahkan pengecekan. Ia dilewati bila aplikasinya tidak bisa di-build
  di komputer itu.
- Pengecekan tampilan HP juga bertahan saat satu langkah membuka halaman lain, seperti pengecekan lebar halaman.

**3. Yang belum tepat waktu digabung**

- Judul "Retry at high effort" di log tidak membaca setelan dari versi aturan Admin, jadi bisa menyebut "high" padahal effort-nya lain. Dibetulkan di
  1.60 (butir 5).

**4. Pembuktian**

Dijalankan 1 Januari 2027 di laptop Windows Haikal, di kode gabungan, tanpa Claude. Ini menggantikan hasil yang belum selesai di 18.11 butir 5.

| Bagian | Hasil |
| --- | --- |
| Aturan bersama (`packages/shared`) | 969 lulus |
| Komponen (`packages/ui`) | 1.280 lulus |
| Website (`apps/web`) | 2.302 tes: 2.293 lulus di putaran penuh, 9 sisanya lulus saat berkasnya diulang |
| Mesin agent (`apps/engine`) | 1.002 lulus, termasuk 18 tes yang belum terbukti di 18.11 (sebelumnya tertulis 1.014: satu berkas yang bentrok terhitung tiga kali) |
| API (`apps/api`) | 1.921 tes: 1.856 lulus di putaran penuh, 2 lagi sesudah dibetulkan, 63 gagal seperti di 18.10 butir 7 (61 `reports`, 2 `seed.test.ts`) |
| Tipe dan lint | Tipe bersih di kelima bagian, lint bersih |

- Dari 9 tes web, 6 gagal karena server contoh di Latihan belum mengirim `viewer.tryAgain`, 1 karena tesnya belum menghitung `UntriedNotice`, dan 2 karena
  cara menjalankannya (`product-capture` harus lewat `bun run test`).
- Dua tes API: kalimat penolakan "Dibuat dengan" menyebut nama teknologinya dua kali, dan tes rollback memakai catatan server untuk request yang lain.
- **Belum dijalankan:** E2E, OWASP ZAP yang asli, dan Claude sungguhan. Semua uji mesin memakai agent dan pemindai tiruan.
- Build production berhasil. `bun run budget` waktu itu gagal di tujuh halaman AI-DLC; dibereskan di 1.60 (butir 5).
- Database yang sudah ada perlu migrasi `0065_aidlc_agent_models` (`bun run db:migrate`).

**5. Dibereskan sesudahnya (1.60)**

Batas ukuran halaman (DEC-067) tidak dinaikkan. Yang dikecilkan kodenya:

| Halaman | Sebelum (KiB) | Sesudah (KiB) | Batas (KiB) |
| --- | --- | --- | --- |
| `/aidlc/decisions` | 302,1 | 298,0 | 300 |
| `/aidlc/parts` | 306,2 | 299,5 | 302 |
| `/aidlc/plans` | 301,9 | 297,4 | 300 |
| `/aidlc/projects/[id]` | 315,5 | 311,3 | 312 |
| `/aidlc/requests` | 302,4 | 298,3 | 300 |
| `/aidlc/requests/[id]` | 318,4 | 314,6 | 315 |
| `/aidlc/security` | 300,1 | 295,8 | 300 |

- `packages/shared/src/aidlc/run.ts` sekarang hanya berisi yang membaca request. Langkah yang mengubahnya pindah ke `run-steps.ts`, dan pembaca kata seperti
  "pakai Flutter aja" pindah ke `build-words.ts`. Isinya tidak berubah, dan impor dari `run.ts` tetap jalan. Halaman tidak ikut memuat keduanya bila tidak
  memakainya; satu tes menjaga supaya tidak menyatu lagi.
- Setelan model dan effort diperiksa waktu request dibuat dan waktu agent dipanggil, bukan lagi di `newRun`.
- Halaman contoh `/aidlc/parts` memuat kartu "di production" dan "dibatalkan" belakangan, seperti halaman request yang asli.
- **Judul mengulang di log:** "Retry at high effort" hanya muncul bila Software Engineer memang mengulang di effort high. Selain itu judulnya "The Software
  Engineer tries again". Yang dibaca setelan di request, lalu versi aturan Admin yang dipakai request itu. Log lama tidak diubah.
- **Database:** migrasi 0065 sudah dijalankan di laptop Haikal, dengan cadangan lebih dulu. Database lain yang sudah ada tetap harus dimigrasi.

**Dijalankan lagi di laptop yang sama, tanpa Claude:** aturan bersama 972 lulus, komponen 1.280 lulus, website 2.302 lulus, mesin 1.003 lulus. API 1.922 tes:
1.856 lulus, 63 gagal seperti di butir 4, dan 3 yang peka waktu gagal di putaran penuh lalu lulus saat dijalankan sendiri. Satu tes browser di mesin gagal
sekali waktu memori laptop habis, lalu lulus. Tipe dan lint bersih, dan `bun run budget` lulus. Belum dijalankan: E2E, OWASP ZAP yang asli, dan Claude sungguhan.
- **Ruang yang tersisa tipis:** `/aidlc/requests/[id]` tinggal sekitar 0,4 KiB dan `/aidlc/projects/[id]` 0,7 KiB dari batasnya. Tambahan berikutnya di dua
  halaman itu perlu dimuat belakangan, atau batasnya diputuskan Alvien.

## 19. Pesanan untuk mesin agent (Haikal, 30 Desember 2026)

Alvien, 30 Des 2026: "yang agent masukin ke prd aja supaya dikerjakan sama haikal". **Status (1.48):** 19.1 dan 19.2
sudah dibangun dan diuji dengan agent tiruan, belum dengan Claude sungguhan (laporannya di bagian 18.10). **Status (1.54):** 19.9 sudah dibangun di mesin dan web, termasuk K-8 (OWASP ZAP; di image Docker belum dipasang); mesin 19.8 sudah dibangun (D-1 sampai D-5), layarnya di web belum. Keduanya diuji dengan agent tiruan, belum dengan Claude sungguhan. **Status (1.59):** 19.3 sampai 19.7 sudah dibangun, kecuali APK (19.5 A-3 dan A-5) dan percobaan M-6 di 19.7; aplikasi HP bisa React Native, Flutter, atau Kotlin (A-6 sampai A-9), tetapi Flutter dan Kotlin belum pernah di-build (laporannya di 18.11, 18.12, dan 18.14). Semuanya diuji dengan agent tiruan. **19.10 (baru di 1.55) belum dibangun dan menunggu Haikal.** **Pembagian (1.53; Alvien, 30 Des 2026: "untuk agentnya lu suruh sesi code yang ngerjain"):** mesin untuk 19.8 dan 19.9 dikerjakan sesi code; butir lain tetap di Haikal. Urutan untuk sisanya: 19.10, lalu APK (19.5).
Aturan main tetap [`pesanan-haikal.md`](pesanan-haikal.md) bagian 0: kontrak bersama diusulkan dulu, field baru opsional, judul kejadian
lama tidak diganti, dan tes memakai agent tiruan.

### 19.1 Agent menyelesaikan sendiri kebuntuan QA (kerjakan lebih dulu)

Alvien, 29 Des 2026: "apakah gabisa tanpa harus menanyakan ke orang, biar agent aja yang mengatasi itu", lalu setuju pada tiga perubahan (Q-1 sampai Q-3). Q-4 pelengkap dari tim web, supaya tes Software Engineer ikut menjadi bukti.

**Kejadian yang memicunya:** request #5 di lapak-kerja ("Area admin") berhenti di QA dengan BLOCKED (technical) karena buktinya kurang,
bukan karena fiturnya terbukti rusak. Penyebabnya dua. Pengecekan browser membuka file halaman tanpa menyalakan server project, jadi
halaman yang butuh data tampil kosong. CI project itu hanya menjalankan `test/acceptance`, jadi tes lain yang ditulis Software Engineer
tidak pernah menjadi bukti.

| # | Sekarang | Yang diminta | Dianggap selesai bila |
| --- | --- | --- | --- |
| Q-1 | `INCONCLUSIVE` dan `BLOCKED` langsung menjeda request dan menunggu orang (`qaResult` di `packages/shared/src/aidlc/run.ts`) | Untuk `INCONCLUSIVE` dan `BLOCKED` karena `technical`: Software Engineer diminta melengkapi bukti untuk kriteria yang disebut QA, lalu QA menilai lagi. Tidak ada orang yang ditanya | Tes: bukti kurang, dilengkapi, lalu PASS tanpa keputusan orang di antaranya |
| Q-2 | Kriteria yang sama bisa gagal berulang; kerja diulang atau rencananya ditulis ulang tanpa mencari akar masalah | Kriteria yang sama gagal tiga kali: Solution Architect mencari akar masalahnya, lalu Software Engineer memakai cara lain. Sesudah dua kali ganti cara dan salahnya tetap sama, baru orang ditanya | Tes: gagal tiga kali memanggil Solution Architect; ganti cara kedua yang gagal sama menjeda request dengan ringkasan yang sudah dicoba |
| Q-3 | Pengecekan browser (`apps/engine/tools/browser-check.ts`) menyajikan file project tanpa server | Bila project punya server, pengecekan menyalakannya dengan data contoh, sehingga QA melihat halaman terisi, termasuk halaman yang butuh login | Halaman yang datanya dari server tampil terisi di gambar QA; server selalu dimatikan sesudahnya |
| Q-4 | CI bisa hanya menjalankan sebagian tes project | Tes yang ditulis Software Engineer ikut dijalankan CI dan hasilnya diberikan ke QA. Tes terkunci tetap tidak boleh diubah | Tes di luar `test/acceptance` yang gagal membuat CI merah |

Urutan: Q-3 dan Q-4 memberi bukti yang selama ini tidak ada, jadi aturan bukti QA baru boleh diperketat sesudah keduanya jadi.

**Yang tetap ditanyakan ke orang:** perubahan tujuan atau kriteria yang sudah disetujui, tes terkunci, kunci, akun dan akses, persetujuan
rencana, dan persetujuan akhir. `BLOCKED` karena `spec`, `scope`, `lockedTest`, dan `access` tetap seperti sekarang.

**Batas:** Q-1 dan Q-2 tidak boleh berputar tanpa akhir, walau batas umum sudah dihapus (1.27). Bukti yang diminta dua kali untuk kriteria
yang sama dan tetap tidak cukup dihitung sebagai satu kegagalan di Q-2. Server di Q-3 hanya mendengarkan di `127.0.0.1`, memakai data
contoh, tidak menerima kunci asli, dan dimatikan lewat PID miliknya sendiri.

**Terlihat di halaman request:** setiap putaran dan alasannya tercatat di Activity: bukti apa yang diminta, akar masalah yang ditemukan,
dan cara baru yang dipakai. Judul kejadian baru didaftarkan di `EVENT_TITLES`; tampilan webnya dikerjakan tim web.

**Pembuktian:** #5 bisa dibuka lagi lewat tombol "Reopen this request" (1.38) dan dilanjutkan sesudah Q-1 sampai Q-4 terpasang. Menjalankannya
memakai kuota Claude, jadi menunggu Alvien.

### 19.2 Rancangan produk dulu, baru request (sesudah 19.1)

Alvien, 29 Des 2026: "boleh, lengkapi kemampuan agent agent itu". Rancangan lengkapnya di
[`rancangan-agent-produk.md`](rancangan-agent-produk.md). Tujuannya: dari satu kalimat, hasil semua request seragam dan tampilannya setara
produk yang dipakai orang sekarang. Tidak ada peran agent baru.

| # | Agent | Tambahan |
| --- | --- | --- |
| P-1 | System Analyst | Menulis PRD produk (`docs/product/prd.md`) dan daftar request sebelum request pertama, lalu memperbaruinya bila sebuah request mengubah aturan produk |
| P-2 | UI/UX Designer | Mencari referensi sendiri di internet dalam panggilan yang terpisah dari isi project, menulis `DESIGN.md`, merancang dalam HTML, melihat hasilnya, lalu memperbaikinya |
| P-3 | Solution Architect | Menulis panduan teknis seluruh produk dan menandai request yang saling bergantung |
| P-4 | QA Engineer | Menilai mutu tampilan terhadap referensi dan `DESIGN.md` dengan daftar nilai tetap |

**Status (1.48):** P-1 sampai P-4 terpasang di mesin dan website, dengan sakelar per project yang bawaannya mati. Isinya di bagian 18.10, bedanya dari
rancangan di bagian 18.9 butir 2.

**Uji coba dulu, baru dipasang ke mesin.** Uji coba berhenti di dokumen untuk dinilai Alvien, lalu dua layarnya dibandingkan dengan versi
sekarang tanpa label. Uji coba dan run nyata memakai kuota Claude, jadi tiap kali minta izin. Tampilan persetujuannya di web dikerjakan tim
web, dengan mockup yang disetujui lebih dulu.

### 19.3 Project yang sudah ada tidak mentok di setelan (bersama 19.1)

Alvien, 30 Des 2026: "bisa gak yang bikin mentok mentok itu dilonggarin aja supaya nanti tinggal request doang langsung jadi".

**Kejadian yang memicunya:** request #6 di `revamp-portal-kerja` (repo lapak-kerja, pindah ke Next.js). Product Owner sudah menjawab bahwa
tes lama untuk bentuk halaman lama dipensiunkan, tetapi jawaban itu tidak dijalankan siapa pun: agent dilarang mengubah tes terkunci dan CI
tetap memanggil semuanya, jadi CI pasti merah. Agent juga tidak boleh menulis `next.config.ts` dan `tsconfig.json` di folder utama, dan CI
tidak memasang paket atau melakukan build. Untuk request ini setelan `.aidlc/project.json` di `main` diubah dengan tangan.

| # | Sekarang | Yang diminta | Dianggap selesai bila |
| --- | --- | --- | --- |
| M-1 | Rencana boleh menyebut tes terkunci yang dipensiunkan, tetapi tidak ada yang menjalankannya (`lockedTestsNamed` di `run.ts` hanya memberi tahu) | Rencana mendaftar tes yang dipensiunkan per kriteria beserta alasannya. Kartu G1 menampilkannya. Persetujuan G1 menjadi izin orang itu, lalu Orchestrator (bukan agent) yang mengeluarkannya dari CI | Tes: tes yang disetujui pensiun tidak dijalankan lagi, tes lain di file yang sama tetap jalan; tanpa persetujuan G1 tidak ada yang berubah |
| M-2 | Agent hanya boleh menulis di folder yang tercatat waktu project dibuat (`starterConfig`) | Semua boleh ditulis kecuali `.aidlc/`, `.git/`, tes terkunci, dan berkas rahasia seperti `.env` | Request yang mengganti framework bisa membuat berkas setelan di folder utama tanpa setelan diubah orang |
| M-3 | CI project baru hanya `git diff --check` dan tes terkunci | Bila `package.json` punya paket, CI memasangnya dulu; bila punya skrip `build`, CI menjalankannya. Lock file ikut tersimpan | Project Next.js lulus CI tanpa setelan tambahan |
| M-4 | Tiap perintah CI dibatasi 2 menit (`LIMIT_MS`) | Batas lebih panjang untuk memasang paket dan build. Yang melewati batas dilaporkan sebagai kehabisan waktu, bukan kode yang salah | Tes: pemasangan paket yang lambat tidak dihitung sebagai percobaan Software Engineer yang gagal |

**Yang tidak dilonggarkan:** agent tetap tidak boleh mengubah atau melewati tes terkunci atas keputusannya sendiri, karena tes itu satu-satunya
bukti bahwa fitur lama masih jalan. G1, G2, dan G3 tetap diputuskan orang.

### 19.4 Susunan kode rapi dan seragam di semua project (sesudah 19.3)

Alvien, 30 Des 2026: "tambahin supaya nanti agent soft dev bisa ngoding dengan struktur yang rapih dan seragam, soalnya source code nya tidak
terstruktur dan beda beda tiap project".

**Yang terlihat di lapak-kerja:** folder bernama `website-terdiri-3`, `pencari-kerja-melamar`, dan `sedangkan-admin-memantau`; satu
`styles.css` 2.424 baris; nama berkas campur bahasa Indonesia dan Inggris. Penyebabnya:

- Nama folder bagian diambil dari tiga kata pertama kalimat deskripsinya (`stubSuggest` di `packages/shared/src/aidlc/parts.ts`).
- Instruksi Software Engineer (`prompts.ts`) hanya menyuruh mengikuti cara yang sudah dipakai project. Letak berkas, penamaan, dan pemecahan berkas
  tidak diatur, jadi project baru tidak punya patokan.
- Tidak ada pengecekan yang menilai susunan kode, jadi tiap run memilih caranya sendiri.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| S-1 | Satu standar susunan kode milik New Order, `apps/engine/rules/structure.md`, untuk tiap jenis aplikasi yang didukung: pohon folder, letak halaman, komponen, logika, akses data, dan tes; aturan nama; kapan berkas dipecah; satu tempat untuk warna dan gaya. Nama kode dan folder berbahasa Inggris, teks di layar mengikuti bahasa project | Dua project baru dari dua ide berbeda menghasilkan pohon folder tingkat atas yang sama |
| S-2 | Project menyimpan susunannya sendiri di `docs/structure.md`. Project baru menyalin standar S-1 di request pertama. Project yang sudah ada: Solution Architect mencatat susunan yang sudah dipakai, dan kode baru mengikutinya | Request kedua dan seterusnya menaruh berkas sesuai catatan itu |
| S-3 | System Analyst menyebut letak setiap berkas baru di `tasks.md` menurut `docs/structure.md`. Software Engineer mengikutinya dan memakai yang sudah ada sebelum membuat yang baru; yang menyimpang ditulis di "departures" beserta alasannya | Tes: rencana yang menaruh berkas di luar susunan dikembalikan sebelum G1 |
| S-4 | CI memeriksa format, lint, dan susunan secara otomatis. Pelanggaran kembali ke Software Engineer, dan yang bisa dirapikan mesin dirapikan Orchestrator | Berkas di folder yang salah atau dengan format berantakan membuat CI merah |
| S-5 | QA menilai mutu susunan: logika ganda, berkas yang memuat banyak urusan, dan nama yang tidak menjelaskan isi. Setiap temuan menyebut berkas dan barisnya | Temuan muncul di hasil QA dengan letaknya |
| S-6 | Nama folder bagian dibuat dari nama pendek bagian itu dalam bahasa Inggris (`admin`, `companies`), bukan dari potongan kalimat | Deskripsi lapak-kerja tidak lagi menghasilkan `website-terdiri-3` |

**Kode lama tidak dirombak diam-diam.** Merapikan project yang sudah ada selalu lewat request tersendiri, dan tes lamanya harus tetap lulus.
S-4 hanya menilai berkas yang disentuh request, supaya project lama tidak langsung merah.

**Teknologi bawaan (diputuskan Alvien, 30 Des 2026: "defaultnya pake next sama typescript aja"):** project web baru yang tidak menyebut
teknologinya memakai Next.js (App Router) dan TypeScript. Teknologi yang disebut di request tetap menang. Project yang sudah ada tetap memakai
teknologinya sendiri, kecuali requestnya meminta pindah. Bun sebagai runtime dan pemasang paketnya masih usulan tim, mengikuti repository ini.
Untuk CSS-nya dipakai Tailwind (diputuskan Haikal, 31 Des 2026). Halaman tanpa framework (`page`) tetap CSS biasa.

**Susunan web (S-1; diputuskan Haikal, 31 Des 2026):** arah pemakaian kode hanya satu: halaman memakai fitur, fitur memakai bagian bersama. Dalam satu fitur
hanya `queries.ts` yang menyentuh database, dan `rules.ts`, `schema.ts`, serta `types.ts` tidak mengenal layar maupun database. Setelan ESLint di standar
menolak yang melanggar, jadi CI yang menjaganya (S-4).

### 19.5 Project aplikasi mobile (sesudah 19.3 dan 19.4)

Alvien, 30 Des 2026: "kalau misalnya project itu bukan bikin web tapi bikin app mobile gimana?" dan "kalau misalnya di laptop orang belum ada
sdk atau plugin yang memungkinkan untuk ngedevelop app mobile gimana?". Rancangan di bawah ini usulan yang ia setujui untuk dicatat dan
dikerjakan sesudah 19.3 dan 19.4.

**Sekarang:** agent bisa menulis kode aplikasi mobile, tetapi mesin hanya mengenal web. Pengecekan membuka halaman di browser, dan pratinjau,
server uji, serta rilis menyalakan server di sebuah alamat. Tidak ada cara melihat aplikasinya sebelum G2 atau merilisnya.

**Pilihan teknologi:** React Native dengan Expo dan TypeScript, supaya bahasa dan aturan kodenya (19.4) sama dengan web. Bila kebutuhannya masih
bisa dipenuhi web, System Analyst menyarankan web yang bisa dipasang di HP (PWA) lebih dulu, dan orangnya yang memilih.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| A-1 | Jenis project "mobile" dengan setelan CI dan standar susunan kodenya sendiri di `structure.md` (S-1) | Project Expo baru lulus CI tanpa setelan diubah orang |
| A-2 | Pratinjau di browser lewat versi web Expo, dalam ukuran layar HP. Dipakai pengecekan browser, QA, dan orang di G2 | QA mendapat gambar layar yang terisi; tahap ini tidak butuh SDK Android |
| A-3 | Build APK di dalam image Docker berisi SDK Android dan Java dengan versi tetap. SDK tidak perlu dipasang di laptop | Laptop yang hanya punya Docker menghasilkan APK yang bisa dipasang di HP Android |
| A-4 | Pemeriksaan alat di awal, saat project mobile dibuat dan sebelum build: apa yang ada, apa yang kurang, dan tahap mana yang masih bisa. Yang kurang ditulis dengan kata biasa beserta cara melengkapinya | Tanpa Docker dan SDK, request tetap berjalan sampai pratinjau browser dan G2, dan halaman request bilang APK belum bisa dibuat. Tidak ada run yang gagal di tengah karena alat tidak ada |
| A-5 | Rilis (G3) untuk mobile berupa APK bernomor versi yang bisa diunduh dari halaman request. Rollback memberikan APK versi sebelumnya sebagai build baru dengan nomor versi lebih tinggi, karena Android menolak memasang versi yang lebih rendah di atasnya | APK yang disetujui bisa diunduh dan dipasang |

**Yang tidak boleh terjadi sendiri:** memasang SDK atau program, mengunduh image Docker (beberapa GB), dan mengirim kode ke layanan build online
selalu menunggu persetujuan orangnya. Kunci penandatanganan APK diperlakukan seperti kunci deploy: dienkripsi, diisi Admin, tidak pernah
terlihat agent atau masuk repository.

**Belum termasuk:** Play Store dan App Store (butuh akun berbayar), serta build iPhone. Build iPhone perlu Mac atau layanan online seperti EAS
Build milik Expo, dan itu keputusan Alvien karena kodenya keluar dari komputer sendiri.

**Yang perlu dibuktikan dulu:** ukuran image, kebutuhan RAM, dan lama build APK di laptop yang dipakai sekarang. Belum ada yang mengukurnya.

**Diputuskan Haikal, 31 Desember 2026: tiga pilihan bahasa untuk aplikasi HP**

Haikal: "agent dev tersebut [...] bisa buat app android dengan bahasa pemograman Kotlin, React Native, Flutter juga, jadi user itu dapat memilih apa yang
dia mau, tapi untuk website defaultnya itu Next.js". Ini memperluas "Pilihan teknologi" di atas, yang hanya menyebut React Native dengan Expo.
Laporannya di bagian 18.12.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| A-6 | Orang memilih React Native, Flutter, atau Kotlin saat mengirim request pertama. Yang tidak memilih ditanya sekali, dan React Native disarankan. Website tetap Next.js | Pilihan tersimpan di request, dan rencana yang memakai bahasa lain dikembalikan |
| A-7 | Tiap bahasa punya standar clean architecture sendiri, mengikuti yang umum dipakai di GitHub | Berkas yang salah letak, salah nama, atau memakai bagian yang tidak boleh ditolak CI, juga tanpa Flutter atau Gradle di komputer |
| A-8 | Aplikasi yang belum di-build atau dicoba tidak pernah terlihat seperti sudah diperiksa | Tes terkunci tanpa hasil membuat CI merah. Tanpa alatnya, semua halaman bilang "belum di-build atau dicoba", dan orang di G2 harus mencentang bahwa ia tahu |
| A-9 | Alat dipasang orang, bukan mesin | Tanpa Flutter atau Gradle request tetap jalan sampai G2, dan bisa diperiksa lagi sesudah alatnya ada |

**Dasar susunannya**

| Bahasa | Repository yang dibaca | Susunan |
| --- | --- | --- |
| React Native | 18 | Per fitur: `screens/`, `components/`, `hooks/`, `queries.ts`, `rules.ts`. Penyimpanan dan jaringan hanya lewat `src/services/` |
| Flutter | 33 | Per fitur: `data/`, `domain/`, `presentation/`, dengan Bloc (Cubit) |
| Kotlin | 26 | Per fitur: `data/`, `domain/`, `presentation/`, dengan Jetpack Compose, Hilt, dan Room |

Repository-nya dipilih dengan tangan, bukan acak. Yang sengaja berbeda dari kebanyakan:

- **Flutter:** membagi per lapisan lebih dulu sedikit lebih banyak (14 lawan 12). Per fitur dipilih supaya sama dengan web.
- **Kotlin:** 16 dari 26 memakai banyak modul Gradle, standar ini satu modul.
- **React Native:** hanya 5 dari 18 memakai `features/`. Tetap dipakai, karena tanpa itu arah pemakaian kode tidak bisa dijaga.

### 19.6 Rilis yang gagal bisa dicoba lagi tanpa request baru (bersama 19.3)

Alvien, 30 Des 2026, meminta rencana perbaikan ini diteruskan ke Haikal sesudah rilis pertama `revamp-portal-kerja` gagal.

**Kejadian yang memicunya:** project itu dibuat dari repository yang sama dengan `lapak-kerja`, jadi setelan deploy-nya menunjuk alamat yang sama
(`127.0.0.1:13707`). Request #7 lulus QA dan disetujui sampai G3, lalu rilisnya gagal karena `lapak-kerja` masih menyala di alamat itu. Belum ada
yang berubah di production, tetapi run tetap masuk rollback dan berakhir di "Rolled back". Kodenya sudah ada di `main`, namun tidak ada tombol untuk
merilisnya. Orang harus mengirim request baru dan memakai agent lagi untuk kode yang sudah jadi. Request #8, yang dikirim hanya untuk merilis,
gagal pada hari yang sama dengan sebab yang sama.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| R-1 | Sebelum rilis mengganti apa pun, periksa penyebab gagal yang bisa diketahui di awal: alamat dipakai program lain dan kunci deploy yang kosong. Bila ada, run kembali menunggu di G3 dengan alasannya, tanpa rollback | Rilis dengan alamat terpakai kembali ke G3; sesudah alamatnya bebas, "Rilis" yang kedua berhasil tanpa agent dipanggil |
| R-2 | Bila alamatnya dipakai aplikasi live project New Order lain, kartu G3 menyebut nama project itu dan memberi tautan ke tempat mematikannya. Mematikannya tetap keputusan orang | Kartunya menulis "Alamat ini dipakai lapak-kerja", bukan hanya nomor port |
| R-3 | Versi di `main` yang belum live, sesudah rilis gagal, dibatalkan, atau ditutup, bisa dirilis dari halaman project: pemeriksaan kesiapan, server uji, lalu G3 seperti biasa, tanpa agent | Kasus #6 (ditutup karena kunci kosong) dan #7 (gagal) bisa dirilis tanpa request baru |
| R-4 | Saat project dibuat dari repository yang sudah punya setelan deploy, port-nya dibandingkan dengan project lain di komputer itu. Bila sama, orang diberi tahu saat itu juga dan ditawari pasangan port baru milik project itu (`src/ports.ts`) | Dua project dari repository yang sama bisa live bersamaan |

**Yang tidak berubah:** G3 tetap diputuskan orang. Rilis yang gagal sesudah production mulai diganti tetap di-rollback seperti sekarang.

**Terkait 19.1:** server project sekarang juga dinyalakan untuk pengecekan browser, bukan hanya untuk persetujuan akhir. Di Windows, aplikasi yang
skrip mulainya menyalakan program lain (contohnya Next.js) membuka jendela terminal tiap kali server menyala. Perbaikannya sudah dibuat dan diuji
oleh tim web di `launch` (`src/deploy.ts`, `tools/hidden-start.ts`), jadi tidak perlu dikerjakan lagi.

### 19.7 Model dan effort bisa dipilih per agent (sesudah 19.3 dan 19.6)

Alvien, 30 Des 2026: "kalo ditambahin supaya bisa milih model dan effort dari setiap agentnya gimana menurut lo". Ini mengganti keputusan 19 Des 2026
(satu model untuk semua agent, tanpa setelan per agent). Isi tabel di bawah adalah **usulan tim**; yang bertanda [TBD, Alvien] belum diputuskan.

**Status (31 Des 2026):** M-1 sampai M-5 sudah dibangun, di web dan di mesin, di Pengaturan, tab Pembantu AI (mockup `agents-model`). Setelan disimpan
sebagai versi baru aturan Admin, jadi request yang sedang berjalan tetap memakai versi yang dipakainya sejak awal. Rancangan produk, gambar Figma, dan
Pemeriksaan Keamanan ikut memakainya: langkah yang punya effort sendiri naik atau turun sejauh pilihan Admin dari medium, dan langkah yang sengaja low tetap
low. Pemeriksaan Keamanan dari menu Keamanan memakai setelan terbaru saat dimulai. Selama belum ada yang diubah, semua berjalan seperti sebelumnya. Isi tiga
pilihan jadi memakai usulan tim di mockup dan masih [TBD, Alvien]. **M-6 belum dijalankan**: memakai kuota, menunggu izin Alvien.

**Keadaan sebelum ini:** semua agent memakai satu konstanta, `AGENT_MODEL` (`claude-opus-5-5`). Effort-nya medium pada percobaan pertama dan high saat
mengulang (`effortFor` di `src/claude.ts`). Rancangan produk (`src/product.ts`), Figma (`src/figma.ts`), dan gambar layar (`src/figma-screens.ts`)
membaca konstanta itu langsung dan punya effort sendiri per langkah.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| M-1 | Setelan model dan effort per agent, diatur Admin di Pengaturan, tab Pembantu AI, dan berlaku untuk semua project. Pengirim request tidak ditanya | Admin mengganti model satu agent; request berikutnya memakainya, agent lain tidak berubah |
| M-2 | Tiga pilihan jadi (Hemat, Seimbang, Maksimal), ditambah atur sendiri per agent. Isi tiap pilihan [TBD, Alvien], ditetapkan sesudah uji di M-6 | Memilih satu pilihan jadi mengisi semua agent, dan setelan tiap agent tetap terlihat |
| M-3 | Setelan dicatat pada request saat dibuat dan tidak berubah di tengah jalan, juga sesudah worker dinyalakan ulang | Admin mengganti setelan saat request berjalan; request itu selesai dengan setelan lamanya |
| M-4 | Effort yang dipilih berlaku untuk percobaan pertama. Saat mengulang, effort naik satu tingkat, paling tinggi `xhigh`; pilihan yang sudah `xhigh` atau `max` tetap | Medium menjadi high saat mengulang, sama seperti sekarang; pilihan high menjadi `xhigh` |
| M-5 | Setiap langkah agent mencatat model dan effort yang benar-benar dipakai. Halaman Agents menampilkan biaya dan jumlah pengulangan per agent dan model | Dua model yang pernah dipakai satu agent bisa dibandingkan dari catatan nyata |
| M-6 | Model bawaan naik ke Opus 5.6 (`claude-opus-5-6`) sesudah satu request sungguhan dicoba dengannya. Percobaannya memakai kuota, jadi menunggu izin Alvien | Request percobaan lolos QA, dan biayanya dibandingkan dengan Opus 5.5 |

**Aturan pilihan:**

- Daftar model tetap dan pendek, dengan ID lengkap, di `packages/shared/src/aidlc/model.ts`. Tidak ada kolom isian bebas. Model yang ditolak Claude Code
  menghentikan langkahnya dengan alasan yang jelas; tidak diam-diam diganti model lain.
- QA dan Security Engineer tidak ikut diturunkan oleh pilihan "Hemat". Pemeriksa yang lemah meloloskan hasil yang buruk.
- Langkah kecil yang effort-nya sengaja low (menyalin gambar Figma, mencari referensi) tetap low; yang mengikuti setelan hanya modelnya.

**Harga per sejuta token (dokumentasi Anthropic, 30 Des 2026):** Fable 5.2 $8 masuk dan $40 keluar; Opus 5.6 dan Opus 5.5 $4 dan $20; Sonnet 5.6 $2 dan
$10; Haiku 5.5 mulai $0,10 dan $0,50. Biaya tercatat di web percobaan sampai 30 Des: Software Engineer $41, System Analyst $35, UI/UX Designer $24, QA $12,
Solution Architect $3. **Risiko:** model murah bisa berakhir lebih mahal bila lebih sering mengulang, jadi M-5 dikerjakan sebelum "Hemat" dianjurkan.

**Pembagian kerja:** tim web mengerjakan halaman Agents, penyimpanan setelan di versi aturan Admin (tempat `agentsOff` sekarang), dan perbandingan di M-5.
Mesin (Haikal) menerima setelan per agent sebagai pilihan opsional di `claudeAgents`, rancangan produk, dan Figma; tanpa setelan, perilakunya sama
seperti sekarang.

### 19.8 Referensi juga dicari saat merombak tampilan project yang sudah ada (melanjutkan 19.2)

Alvien, 30 Des 2026, menanyakan apakah UI/UX Designer sudah bisa mencari referensi, lalu menyetujui usulan ini diteruskan ke Haikal.

**Keadaan sekarang:** referensi hanya dicari untuk project baru lewat "Rancang produk dulu". Untuk project yang kodenya sudah ada, `src/product.ts` tidak
menggambar layar (`drawn` mati bila `j.code`), jadi pencariannya dilewati dan `DESIGN.md` hanya mencatat tampilan yang ada. Akibatnya, permintaan
merombak tampilan cenderung mengulang tampilan lama.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| D-1 | Di "Buat rencana" pada project yang sudah punya kode, orang menulis apa yang ingin direncanakan. Dari tulisan itu System Analyst menentukan: **pertahankan tampilan** (bawaan) atau **rombak tampilan** | Tulisan itu dipakai di rencananya; hanya permintaan merombak tampilan yang mencari referensi dan menggambar layar |
| D-2 | "Rombak tampilan" memakai alur yang sama dengan project baru: cari referensi, rancang layar terpenting, dinilai QA, diperbaiki, lalu satu persetujuan | Halaman persetujuan memuat referensi dan gambar layar barunya |
| D-3 | Identitas bawaan dijaga: logo, nama, warna merek, dan huruf merek yang ditemukan di kode dicatat di `DESIGN.md` sebagai hal yang tidak berubah, kecuali orang memintanya berubah | Rancangan baru memakai logo dan warna merek yang sama; yang tidak ditemukan ditanyakan, tidak dikarang |
| D-4 | Persetujuannya menampilkan layar sekarang di samping layar baru, supaya bedanya terlihat | Tiap layar yang dirombak punya gambar sebelum dan sesudah; yang tidak bisa difoto disebut dengan alasannya |
| D-5 | Merombak tampilan tidak mengubah fitur: fakta di PRD dari kode tetap berlaku, dan yang ingin dihapus atau ditambah ditulis terpisah untuk diputuskan orang | Daftar request hasilnya tidak menghapus fungsi tanpa keputusan orang |

**Yang tidak berubah:** request biasa tidak mencari referensi; ia mengikuti `DESIGN.md` yang sudah disetujui. Pencarian tetap terpisah dari isi project
dan hanya menerima jenis produknya. Uji dengan agent tiruan dulu; percobaan dengan Claude sungguhan memakai kuota dan menunggu izin Alvien.

**Pembagian kerja:** mesin oleh sesi code; kolom di D-1 dan tampilan sebelum dan sesudah di D-4 oleh tim web, dengan mockup yang disetujui Alvien lebih dulu.

### 19.9 Pemeriksaan keamanan dari menu Keamanan, lalu diperbaiki lewat request

Alvien, 30 Des 2026: "apakah bisa agent security dimaksimalkan untuk bisa melakukan pengecekan keamanan repo seperti CVE, VA , SQL Injection,
Leaked Secret, XSS dan sebagainya?", lalu "aku pengennya bisa request untuk scan security dan bisa memperbaikinya juga". Rincian di bawah adalah
**usulan tim** untuk memenuhi permintaan itu.

**Keadaan sekarang:** Security Engineer hanya membaca kode (`Read,Glob,Grep`), hanya untuk perubahan di run itu, dan hanya bila perannya dinyalakan di
project serta perubahannya berisiko tinggi. Ia punya daftar celah (`vendor/security-skills`), tetapi tidak menjalankan pemindai. Mesin tidak punya
pemindai secret, kode, atau CVE untuk project target; Gitleaks dan `bun audit` hanya berjalan di CI repo New Order sendiri.

**Alurnya (1.53):** orang membuka menu Keamanan, menekan "Periksa project", dan memilih project atau menempel alamat GitHub atau folder. Pemindai
berjalan di seluruh repo, Security Engineer menyaring dan menjelaskan hasilnya, lalu laporannya terbuka. Pemeriksaan selesai di situ dan tidak mengubah
kode. Orang mencentang temuan dan menekan "Perbaiki yang dipilih"; pilihannya menjadi **satu request biasa** dengan G1, QA, dan G2 seperti request lain,
dan pemindai yang sama dijalankan ulang sebelum QA. Tidak ada gate baru.

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| K-1 | Pemeriksaan adalah pekerjaan sendiri yang dimulai dari menu Keamanan, bukan request dan tidak dikenali dari kalimat | Pemeriksaan tidak punya G1, G2, atau pertanyaan Push, dan tidak menahan giliran request project itu |
| K-2 | Pemindai dijalankan mesin, bukan AI, pada seluruh repo: kode (SQL injection, XSS, dan sejenisnya; usulan Semgrep), secret termasuk riwayat commit (usulan Gitleaks), dan library dengan CVE yang dikenal (`bun audit` atau padanan untuk manajer paket project itu) | Project contoh yang sengaja diberi satu celah tiap jenis menghasilkan ketiganya |
| K-3 | Security Engineer memeriksa tiap temuan di kodenya, membuang alarm palsu dengan alasan, menggabungkan yang sama, dan menambah celah yang tidak terlihat pemindai, seperti izin yang bisa dilewati | Laporan memuat tingkat, berkas, akibatnya dengan kata biasa, dan sumbernya (pemindai atau agent); yang dibuang tetap bisa dilihat |
| K-4 | Temuan dipilih di halaman laporan. Medium ke atas sudah tercentang; Low tidak | Yang dipilih menjadi satu request yang membawa temuan itu; yang tidak dipilih tetap tercatat di laporan |
| K-5 | Tiap perbaikan dibuktikan: ada tes yang gagal sebelum diperbaiki bila celahnya bisa dites, dan pemindai yang sama dijalankan ulang | Temuan yang disetujui hilang pada pemindaian kedua dan tidak ada temuan Medium ke atas yang baru; bila tidak, pekerjaan kembali ke Software Engineer |
| K-6 | Request perbaikan memakai temuan dari laporannya tanpa memindai dari nol | Bila kode sudah berubah sejak laporan dibuat, temuannya diperiksa ulang dulu |
| K-7 | Pemindai yang sama berjalan di setiap request, hanya pada perubahannya, sesudah CI hijau dan sebelum QA. Tidak memakai token | Temuan baru Medium ke atas memanggil Security Engineer walau path-nya tidak berisiko tinggi; temuan lama tidak menahan request orang |
| K-8 | VA, tahap terakhir: menguji aplikasi yang menyala dari luar, misalnya OWASP ZAP | Hanya ke server uji yang dinyalakan mesin di `127.0.0.1` untuk run itu, tidak pernah ke aplikasi live atau alamat lain. **Dibangun (31 Des 2026):** OWASP ZAP mencoba serangan yang dikenal sesudah pengecekan otomatis hijau, hanya bila request memperbaiki temuan keamanan, menyentuh bagian berisiko, atau pemindai lain melihat kelemahan baru; request lain tidak diperiksa ZAP, dan menu Keamanan tidak memakainya. Yang dihitung hanya yang baru dibanding versi sebelumnya; Medium ke atas memanggil Security Engineer. Tanpa ZAP di komputernya, request menulis bahwa bagian ini tidak dicek. Di image Docker belum dipasang |

**Repo yang hanya ingin diperiksa.** Alvien, 30 Des 2026: "jadi misalnya ada satu project baru yang dimana dia cuman mau cek
securitynya doang, bukan untuk revamp dan bikin project baru". Sekarang repo itu bisa dimasukkan lewat "Pakai repository yang sudah ada", tetapi
New Order langsung menyiapkannya untuk pengembangan dan meng-commit `.aidlc/project.json` di salinannya. Usulannya:

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| K-9 | Alamat GitHub atau folder yang belum ada di New Order bisa langsung diperiksa, tanpa membuat project | Tidak ada project, setelan, atau commit yang dibuat; salinannya dihapus sesudah laporan jadi |
| K-10 | Pemeriksaan hanya membaca. Tidak butuh setelan CI, tes, rilis, atau Figma, dan tidak memanggil agent selain Security Engineer | Repo yang build atau tesnya gagal tetap selesai diperiksa; tidak ada commit baru di salinan, folder asal, atau GitHub |
| K-11 | Laporannya tersimpan dan bisa dibuka lagi, diperiksa lagi, atau dihapus. Project baru dibuat saat "Perbaiki yang dipilih" ditekan untuk repo yang belum punya project | Orang yang tidak boleh membuat project tetap bisa membaca laporannya, dan diberi tahu siapa yang bisa melanjutkan |
| K-12 | Berlaku untuk repo dengan bahasa apa pun dan memakai branch bawaannya, tidak harus `main` | Laporan menyebut bagian yang tidak bisa diperiksa untuk bahasa itu; tidak ditulis bersih |

**Yang tetap perlu orang:**

- **Secret yang bocor** harus dicabut dan diganti oleh pemiliknya. Agent hanya memindahkannya ke tempat rahasia dan menulis langkah menggantinya. Menghapus
  secret dari kode tidak membuatnya aman lagi, dan riwayat commit tidak ditulis ulang otomatis.
- **CVE yang belum ada perbaikannya**, atau yang butuh naik versi besar, ditulis di laporan dengan pilihannya, tidak dipaksakan.

**Aturan keamanan pemeriksaannya:**

- Nilai secret tidak pernah masuk laporan, Activity, prompt agent, atau log. Yang ditulis hanya jenis, berkas, dan barisnya.
- Pengaturan pemindai datang dari mesin. Pengecualian yang tertulis di repo target tidak menyembunyikan temuan diam-diam; laporan menyebutnya.
- Pemindai yang tidak terpasang atau gagal ditulis "tidak diperiksa", tidak pernah dianggap bersih. Memasang program atau mengunduh image menunggu
  persetujuan orangnya.
- Pemeriksaan CVE mengirim nama dan versi library ke layanan di internet; kode sumber tidak ikut dikirim.
- Laporan hanya bisa dibuka orang yang boleh melihat project itu; untuk repo tanpa project, hanya oleh yang memeriksanya dan Admin.

**Batasnya:** hasil bersih berarti "tidak ditemukan oleh pemeriksaan ini", bukan "aman", dan tidak menggantikan pentest oleh orang.

**Pemindai di Docker (31 Des 2026, disetujui Alvien):** Semgrep dan Gitleaks terpasang di image API dan di stack dev, dengan versi yang dikunci. Image lama
perlu dibangun ulang sekali (`up -d --build`).

**Yang perlu dibuktikan dulu:** lama dan memori tiap pemindai di laptop yang dipakai sekarang, serta jumlah alarm palsunya. ZAP diperkirakan paling berat.
Uji dengan agent tiruan dulu; percobaan dengan Claude sungguhan memakai kuota dan menunggu izin Alvien.

**Pembagian kerja:** pemindai, Security Engineer, penyimpanan hasil, dan request perbaikannya oleh sesi code; menu Keamanan dan halaman laporannya oleh
sesi design mengikuti mockup `tiga-menu.html`. Bentuk data laporannya diusulkan sesi code lebih dulu, supaya kedua sisi bisa dikerjakan bersamaan.

**Tampilannya di web (1.54; Alvien, 30 Des 2026: "untuk headlessnya buat seperti scanning beneran, jadi agentnya membuka source yang berpotensi. jadinya
bukan terminal doang", "nanti ada opsi untuk perbaikan dibagian security nya lalu bisa merge, untuk request lainnya seperti project existing bisa merge
juga. jadi bisa dilihat code sebelum diubah dan setelah diubahnya"). Diputuskan sesi design selama Alvien istirahat, menunggu dilihat olehnya:**

- **Daftar dan mulai.** Menu Keamanan berisi daftar pengecekan. "Cek keamanan" membuka satu kotak dengan satu isian: project, alamat GitHub,
  atau folder. Tidak ada pilihan jenis: setiap pengecekan memindai semuanya, dari CVE sampai XSS (Alvien, 31 Des 2026).
- **Selama berjalan.** Halaman pengecekan memakai pola halaman request: empat angka, "Sedang dikerjakan", dan Alur (Stepper, Jaring, 3D). Berkas yang
  ditandai pemindai atau dibuka Security Engineer tampil sebagai kode, baris yang ditandai diberi tanda dan nama pemindainya, dan garis pindai bergerak
  selama masih dibaca. Terminalnya tetap ada di sampingnya. Potongan kodenya datang dari salinan yang rahasianya sudah ditutup; berkas yang tidak boleh
  tampil disebut namanya saja. Selama pemindai berikutnya bekerja, berkas yang sudah ditandai ditampilkan bergantian. Tidak ada kemajuan yang dikarang.
- **Hasil.** Tab Hasil berisi temuan dari yang paling berat, bagian yang tidak dicek, yang disisihkan beserta alasannya, dan pengecualian di repo. "Perbaiki
  yang dipilih" membuat satu request.
- **Request perbaikan.** Halamannya menyebut temuan yang diperbaiki, apa yang tetap harus dilakukan orang (misalnya mengganti sandi di penyedianya), dan
  jalan kembali ke hasil pengecekan.
- **Kode sebelum dan sesudah**, untuk semua request: tampil di halaman request sejak persetujuan akhir diminta dan sesudahnya, berdampingan atau satu kolom,
  dengan nama temuan yang diperbaiki berkas itu. Isinya dari log yang rahasianya sudah ditutup; perubahan yang panjang ditulis terpotong. Merge, Push, dan
  Hold tidak berubah.

### 19.10 Agent perancangan lebih matang (sesudah 19.3 dan 19.6)

Alvien, 31 Des 2026: "gua mau di bagian perancangan agent agent yang terlibat lebih matang lagi", lalu "skip dulu, biar langsung dikerjakan sama haikal".
"Perancangan" di sini berarti semua kerja agent sebelum kode ditulis: System Analyst, Solution Architect, UI/UX Designer, dan pengecekan rencana.
Isi tabel di bawah **usulan tim** dari membaca kode mesin dan satu run Claude sungguhan. Alvien belum memilih butirnya satu per satu.

**Masalahnya:** aturan tiap agent sudah banyak, yang lemah serah terimanya. Keberatan yang ditemukan satu agent tidak sampai ke agent yang bisa
memperbaikinya.

**Contoh nyata** (run buku tamu, 22 Des 2026, di laptop Alvien, tidak ikut di repo): permintaannya halaman tempat pengunjung menulis nama dan pesan. QA
memberi PASS dan hasilnya masuk `main`, padahal tidak ada alamat yang menampilkan halaman itu: `/guestbook` hanya menjawab JSON, dan `renderGuestBook`
hanya dipanggil dari tes. Solution Architect sudah menulis risikonya sebelum G1, tetapi tetap menyarankan "go" dan catatannya tidak sampai ke System
Analyst. Tiga saran UI/UX Designer juga tidak dibangun, karena rencananya sudah dikunci. Biayanya $2,99, dan $1,76 di antaranya untuk System Analyst,
Solution Architect, dan UI/UX Designer. Run itu lebih tua dari pengecekan rencana (23 Des) dan aturan "tes membuktikan layarnya memakai kodenya" (27 Des),
jadi mungkin sebagian sudah tertangkap sekarang. Belum diulang.

**Serah terima yang hilang di kode:**

- Solution Architect hanya memberi pendapat di G1 (prompt `architect` di `apps/engine/src/prompts.ts`). Saran "ubah" dari pengecekan rencana juga hanya
  ditampilkan ke orang (`planCheck` di `engine.ts`), dan request berisiko tinggi tidak dicek (`packages/shared/src/aidlc/plan-check.ts`).
- Saat request dikirim dari daftar rancangan produk, `productRequest` berhenti di API. Mesin tidak tahu nomor R, bagian PRD, layar, atau jatah request lain.
- Pengecekan rencana tidak menerima lampiran (`ATTACHMENT_ROLES`) maupun PRD produk.
- UI/UX Designer biasanya baru bekerja sesudah G1. `designsFirst` hanya untuk aplikasi baru dengan Figma. Tanpa Figma, QA tidak diminta membandingkan
  hasil dengan `design.md`.
- PRD produk diperiksa bentuknya saja: tiap baris harus punya sumber, tetapi benar tidaknya isi tidak dicek (`packages/shared/src/aidlc/product.ts`).

| # | Yang diminta | Dianggap selesai bila |
| --- | --- | --- |
| B-1 | Satu putaran perbaikan otomatis sebelum G1. Solution Architect dan pengecekan rencana memberi daftar keberatan yang menghalangi. Bila ada, System Analyst merevisi sekali, lalu rencananya dicek lagi. Yang tersisa tampil di kartu G1 | Dengan agent tiruan, keberatan memicu tepat satu revisi, dan rencana tanpa keberatan tidak memicu apa pun |
| B-2 | Rencana menyebut alamat atau jalan menuju tiap layar. Program menandai rencana bertugas layar yang tidak punya `screens.json`, dan kartu G1 menulis bahwa halaman itu tidak akan dilihat di browser | Rencana seperti contoh buku tamu tertangkap tanpa memanggil AI |
| B-3 | Request dari daftar rancangan membawa asalnya ke mesin: nomor R, bagian PRD yang dibangun, layarnya, dan bagian milik request lain | Tes prompt: semuanya ada di prompt System Analyst. Request biasa tidak berubah |
| B-4 | Pengecekan rencana juga menerima lampiran, PRD produk, dan pilihan yang diputuskan sendiri oleh System Analyst. Untuk risiko tinggi ia hanya menyebut celah, tanpa saran setuju | Tes prompt per kasus; kartu G1 risiko tinggi tidak pernah memuat saran setuju |
| B-5 | Rancangan UI/UX Designer selesai sebelum G1 untuk layar baru, juga tanpa Figma. Keadaan kosong, gagal, dan memuat yang ia rancang ikut difoto, dan QA membandingkan hasil dengan `design.md` | Saran Designer sudah masuk rencana saat G1 diminta; penyimpangan dari `design.md` disebut di laporan QA |
| B-6 | PRD produk diperiksa agent terpisah sebelum biaya desain keluar: tiap klaim dicocokkan dengan ide, jawaban, atau baris kodenya. PRD ditambah tempat untuk aturan bisnis, hak tiap peran, dan istilah tetap | Usulan target: dari 10 klaim palsu yang disisipkan, minimal 9 tertangkap dan paling banyak 1 klaim benar ikut ditolak |
| B-7 | Referensi dicari untuk tiap layar yang digambar, termasuk halaman bantuan atau demo produk. Bila kurang dari tiga, dicari sekali lagi tanpa situs yang menolak | Minimal 3 referensi, atau laporannya menyebut kenapa kurang |
| B-8 | Kontras warna diukur program, dengan rumus yang sudah dipakai untuk Figma (`figma-check.ts`), bukan dinilai mata QA | Halaman contoh dengan teks berkontras 3:1 ditolak |
| B-9 | Logo dan foto yang dilampirkan pada rancangan produk disebut di prompt dan dipakai di halaman contohnya | Logo yang dikirim muncul di gambar rancangan |

**Urutan yang disarankan:** B-1 dan B-2, lalu B-3 dan B-4 (kecil, sebagian besar menambah isi prompt), B-5, lalu B-6 sebelum rancangan produk dicoba
dengan Claude sungguhan. B-7 sampai B-9 sesudahnya. Rencana tiap request didahulukan karena dipakai semua request jalur penuh, sedangkan rancangan produk
masih mati secara bawaan.

**Yang tidak berubah:** G1 tetap diputuskan orang, tes yang sudah dikunci tidak dilonggarkan, dan pengecekan rencana tetap hanya memberi saran.

**Belum terbukti:** B-1 diperkirakan menambah sekitar $0,6 sampai $1 pada request yang direvisi, dihitung dari biaya System Analyst ($0,57) dan Solution
Architect ($0,44) di run itu. Percobaan dengan Claude sungguhan memakai kuota dan menunggu izin Alvien.
