# Rancangan alur Figma (belum dibangun)

Status: disetujui Alvien, 23 Desember 2026 ("ikut saran"). Dikerjakan tim web, termasuk sisi mesin agent (Alvien, 23 Des 2026: "kita aja yang kerjain"), sesudah web utama selesai.
Perilaku yang dilihat pengguna tetap mengikuti PRD bagian Figma (1.27, baris 889 sampai 915). Dokumen ini mengatur cara membangunnya.

## Hasil uji akses (23 Des 2026)

Satu agent Claude Code tanpa orang diminta membuat satu file dan satu komponen Button. Model `claude-opus-5-5`, effort medium.

| Percobaan | Opsi | Hasil |
|---|---|---|
| 1 | sama dengan mesin sekarang (`--restricted --safe-mode --strict-mcp-config`), ditambah `--mcp-config` Figma | Gagal: `--safe-mode` mematikan MCP. $0.022, tidak ada yang dibuat |
| 2 | tanpa `--safe-mode`, dengan `--setting-sources ""` | Berhasil: 1 file, 1 komponen, 0 alat gagal, 36 detik, $0.106 |

Hasil percobaan 2 dicek terpisah lewat metadata dan gambar dari Figma. Login Figma yang dipakai adalah login Claude Code di laptop ini.

Belum diuji: design system penuh, layar penuh, login yang kedaluwarsa, dua panggilan bersamaan, mesin selain laptop ini.

## Yang berubah dari PRD

- **Baris 899 (satu token per organisasi lewat integrations)** diganti: satu akun Figma tim, login sekali di mesin tempat worker berjalan. Alat tulis Figma lewat MCP memakai login akun. Token biasa dilaporkan ditolak (forum Figma, belum diuji sendiri). Tidak ada rahasia Figma di database aplikasi.
- **Baris 912 (batas $5 untuk design system pertama, hitungan ke batas harian)** gugur karena PRD 1.27. Biaya tetap dicatat dan tampil sebagai baris sendiri di Spending.
- **Baris 889 (ditunda)** diganti menjadi: dikerjakan tim web sesudah web utama.

## Cara kerja

1. **Panggilan terpisah.** Pekerjaan Figma adalah panggilan agent sendiri. Lima agent lain tetap berjalan dengan `--safe-mode` seperti sekarang.
2. **Akses sesempit mungkin.** Panggilan Figma hanya boleh membaca folder kerjanya dan memakai alat Figma yang disebut satu per satu. Tidak ada shell, tidak ada tulis ke repo, tidak ada alat hapus.
3. **Satu file per project.** Alamat file disimpan di project. Panggilan hanya diberi file itu. Karena login berlaku untuk seluruh akun, pembatasan ini diperiksa dari log alat sesudah panggilan: alamat file lain berarti hasil ditolak dan dicatat. Sebelum tiap alat Figma jalan, satu hook PreToolUse sudah menolak alamat file lain, dan ikut menolak bila hook itu sendiri gagal jalan. Sebelum menggambar di file yang sudah ada, satu versi file disimpan dulu, supaya isi yang hilang bisa dikembalikan.
4. **App baru:** UI/UX Designer membuat design system dan layar sebelum G1. Tautannya tampil di G1 bersama rencana. Pilihannya per project dan menyala dari awal (Alvien, 28 Des 2026); bila dimatikan, desain cukup di `design.md` dan `sketch.svg`, tanpa panggilan Figma. Project app baru dibuat dengan agent UI/UX Designer menyala (Alvien, 28 Des 2026). Bila agent itu dimatikan, di project atau oleh Admin untuk semua project, tidak ada panggilan Figma juga (`figma-job.ts`: merge saat itu hanya dicatat sebagai tidak digambar (`skipped`, alasan `off`), jadi menyalakannya lagi tidak menggambar dan membayar semua merge yang terlewat; sama untuk Figma yang dimatikan. Yang menunggu ditahan, yang sedang digambar berhenti, dan "Try again" menjawab 409 dengan alasannya). Pilihan Figma tetap bisa disimpan saat agent itu mati; layarnya mengatakan tidak ada yang digambar sampai agent itu dinyalakan. Menjawab "Keep in Figma" di app lama tidak menyalakan agent itu; ini masih ditanyakan ke Alvien.
5. **App lama:** sesudah merge, satu job di belakang menggambar layar yang berubah. Run tidak menyimpan daftar layar, jadi satu panggilan baca (tanpa Figma) menyebut layar yang berubah dari berkas yang digabung; bila ragu, layarnya ikut digambar. Tidak ada layar yang berubah berarti tidak ada yang digambar (`skipped`, bukan `failed`). Tombol berhenti dari Admin, Figma atau UI/UX Designer yang dimatikan, dan space yang diarsipkan menahan job baru dan memutus yang berjalan. Halaman setengah jadi tetap ada di file Figma, jadi pesannya menyebut itu dan nama versi yang disimpan sebelumnya ("Before v1.0.1"). Tidak ada pengulangan otomatis, karena tiap percobaan berbayar. Gagal tidak membatalkan merge; tampil "Figma not updated, try again".
6. **Diperiksa program sebelum diserahkan:** setiap layar dan keadaan yang diminta ada, dan warna serta teks berasal dari variabel dan style. Yang diperbaiki tergantung mana yang lebih dulu (`basis`):
   - **App baru, desain sebelum kode (`design`):** kontras adalah syarat gambar. Bila mesin menemukan warna atau teks lepas, atau kontras yang kurang, ada satu panggilan perbaikan untuk tempat-tempat itu saja, lalu diperiksa lagi.
   - **App lama, sesudah merge (`app`):** Figma mencatat aplikasi seperti yang dipakai orang, jadi warnanya mengikuti kode apa adanya. Kontras yang kurang hanya menjadi catatan, dan catatan itu tentang aplikasinya, bukan gambarnya. Warna atau teks lepas tetap diperbaiki, tetapi hanya dengan mengikatnya ke variabel atau style yang nilainya sama. Bila temuannya hanya kontras, panggilan perbaikan tidak berjalan. Bahwa perbaikan itu tidak mengubah tampilan hanya diperintahkan, belum diperiksa program.
   Sisanya menjadi catatan di web; tidak ada perbaikan kedua, dan desainnya tetap dipakai.
7. **Satu pekerjaan Figma pada satu waktu per project**, supaya dua job tidak menulis file yang sama.
8. **Desain dilihat di web AI-DLC, tanpa membuka Figma** (Alvien, 28 Des 2026: "bisa ngga nanti design figmanya cukup dilihat di web aidlc aja tanpa harus membuka figma"). Sesudah panggilan selesai, mesin (bukan agent) meminta gambar PNG setiap layar dan halaman design system dari Figma, mengunduhnya hanya dari alamat milik Figma, lalu menyimpannya bersama run. Web menampilkan gambar simpanan itu. Orang yang memeriksa tidak butuh akun Figma, dan desain yang disetujui tetap sama walau file Figma berubah sesudahnya. "Open in Figma" tetap ada sebagai tautan tambahan. Penampilnya papan layar kali keadaan, jadi setiap gambar disimpan dengan kunci tetap: layar, keadaan (`data`, `loading`, `empty`, `error`, `stale`), terang atau gelap. Tidak memakai sematan (iframe) Figma: isinya butuh login atau file yang dibuka untuk umum, dan aturan keamanan web (CSP) harus dilonggarkan.

## Urutan membangun

| Langkah | Isi | Bukti selesai |
|---|---|---|
| 1 | Panggilan Figma di mesin dan pengambilan gambar layarnya, dengan agent tiruan untuk tes | Tes opsi panggilan, penolakan file lain, dan penolakan alamat unduhan di luar Figma |
| 2 | Uji nyata: design system kecil dan satu layar dari TRIAL1 | File Figma, gambar layarnya yang tersimpan, biaya dan waktu nyata |
| 3 | Data: pilihan Figma per project (app baru menyala, app lama belum dijawab), alamat file, versi design system, status job (migrasi) | Tes API dan izin |
| 4 | App lama: job sesudah merge, "try again" | Satu run nyata |
| 5 | Web: "Keep in Figma?", pilihan Figma untuk project app baru (tempatnya diputuskan lewat mockup), kartu di tab Parts, baris di New request dan G2, penampil desain di web | Dibandingkan dengan mockup `figma-parts.html` dan [penampil-desain.html](mockups/penampil-desain/penampil-desain.html) (susunan B, dipilih Alvien, 28 Des 2026) |
| 6 | App baru: desain sebelum G1 | Satu run nyata |

App lama didahulukan karena tidak mengubah urutan langkah run. Langkah 6 mengubah urutan itu di `run.ts` (area Haikal), jadi perlu dikabarkan ke Haikal lebih dulu.

## Data (langkah 3)

- **Pilihan per project** (`aidlc_projects.figma`): menyala, mati, atau belum dijawab. App baru mulai menyala; project lain dan project yang sudah ada mulai belum dijawab, dan itu sama dengan tidak ada panggilan Figma. Yang bisa mengubah: Product Owner project dan Admin, tercatat di activity log. Saklarnya ada di Settings project, tepat di bawah UI/UX Designer, dan dialog New project cukup memberi tahu bahwa Figma menyala (cara 2 dari [pilihan-figma.html](mockups/pilihan-figma/pilihan-figma.html); dibangun 29 Des 2026 mengikuti saran, mockup-nya belum disetujui Alvien secara khusus). `beforePlan` pada project mengatakan apakah desain request berikutnya digambar sebelum rencananya disetujui. Mematikannya tidak menghapus gambar, alamat file, atau file di Figma.
- **Run menyimpan pilihan saat request dikirim** (`aidlc_runs.figma`): menyala hanya bila project menyala, UI/UX Designer menyala dan tidak dimatikan Admin untuk semua project, dan run-nya bukan simulasi.
- **Satu baris per penggambaran** (`aidlc_designs`), dengan gambarnya di `aidlc_design_pictures` dan berkas PNG di luar repo. Desain yang selesai tidak pernah berubah; menggambar lagi, juga sesudah "Ask for changes", membuat baris baru. Paling banyak 20 layar per desain (202 gambar), 10 MB per gambar.
- **Langkah 4 sudah ditulis, baru dites dengan agent tiruan; satu run nyata menunggu izin Alvien.** Satu kunci per project dipegang selama menggambar, jadi baris yang masih `running` saat kunci itu didapat pasti ditinggal worker yang mati, dan ditutup sebagai `interrupted`. Berkas gambar tanpa baris dihapus sesudah 24 jam.
- **Biaya** dijumlahkan dari `aidlc_designs`, tidak pernah dari log run, karena kejadian di sana menggeser waktu run. Di Spending ia punya baris sendiri ("Figma") dan ikut di semua jumlah kecuali biaya per perubahan selesai (`cvd`) dan daftar "Cost per request". "Spent today" di Home ikut menghitungnya. Dihitung pada hari gambarnya berakhir, juga yang gagal. Biaya tiap panggilan disimpan di `calls`. Keterangan di bawah angka per perubahan mengatakan bahwa desain di Figma tidak termasuk.
- **"Try again"** (`aidlc.manage`, karena memakai biaya) hanya untuk desain terbaru yang gagal, dan membuat baris baru. Daftar layarnya tidak dibaca lagi. Bila yang kurang hanya gambarnya, frame yang sama difoto lagi tanpa menggambar. Bila desain lain sudah datang sesudahnya, frame itu mungkin sudah ditimpa, jadi digambar baru. Percobaan ulang mengikuti `main` yang sekarang, bukan kode saat merge dulu, supaya file Figma tidak kembali ke tampilan lama. Commit yang digambar disimpan (`commit`), dan `laterApp` berkata bila itu lebih baru dari merge milik request ini, supaya web bisa bilang gambarnya menunjukkan aplikasi yang sekarang.
- **Persetujuan rencana mencatat id desain yang disetujui** (`aidlc_decisions.design_id`, langkah 6).

## Penampil di web (langkah 5)

- **Kartu "The design" di halaman request**, untuk app yang sudah ada: menunggu, sedang digambar, tidak perlu desain baru, gagal, atau gambarnya. "Tidak perlu", "tidak digambar karena saat itu dimatikan" dan "gagal" punya kalimat sendiri. Kalau gambarnya gagal di tengah jalan, kartunya bilang mungkin ada halaman setengah jadi di file Figma dan menyebut versi yang disimpan sebelumnya. "Try again" muncul untuk pemegang `aidlc.manage` (API yang bilang, `mayRetry`).
- **Penampilnya** memakai tampilan B yang dipilih Alvien (`mockups/penampil-desain`): papan semua layar dengan lima keadaan, terang atau gelap, dan gambar besar dengan tombol panah. Yang sedang dibuka ada di alamat (`?design=`).
- **Beda dari mockup:** isinya hanya untuk dilihat, karena desainnya digambar sesudah merge. Di app baru, yang desainnya diputuskan bersama rencana, kolom catatan ("Note on ...") dan "Back to the decision" ada (langkah 6). "You get a notification" tidak ditulis, karena notifikasinya belum ada.
- **Tambahan di luar mockup:** tanda "Not in the app" (keadaan yang belum ada di kode) dan "Has a note" (kontras rendah atau lepas dari design system), penjelasannya di bawah gambar besar, dan kalimat bila gambarnya menunjukkan app yang lebih baru dari request itu.
- Gambarnya boleh diunduh sampai 10 menit, seperti lampiran (`backend.ts`), hanya di alamat persisnya.

## Pilihan Figma di layar

Mockup: [pilihan-figma.html](mockups/pilihan-figma/pilihan-figma.html), cara 2 (diberi tahu, tidak ditanya). Dibangun 29 Des 2026 mengikuti saran, sesudah Alvien menjawab "ya lanjutkan" pada daftar yang memuat saran itu; ia belum menyebut cara 2 secara khusus.

- **New project:** satu kalimat bahwa desainnya digambar di Figma dan bisa dimatikan. Untuk alamat GitHub kalimatnya "kalau repository ini kosong", karena kosong atau tidaknya baru dicek saat dibuat.
- **Settings project, di bawah UI/UX Designer:** satu saklar "Keep the design in Figma" yang langsung tersimpan. Kalimatnya mengikuti keadaan: desain sebelum rencana (`figma.beforePlan`: app baru yang belum berisi apa pun), sesudah masuk ke aplikasi, atau tidak ada yang digambar karena UI/UX Designer mati.

## App baru: desain sebelum G1 (langkah 6)

Sudah ditulis dan dites dengan agent tiruan. Satu run nyata menunggu izin Alvien.

- **Kapan:** project app baru, Figma dan UI/UX Designer menyala, dan belum ada request yang masuk ke aplikasinya. Request sesudah itu mengikuti cara app lama. Pilihannya dibaca saat request dikirim (`RunState.designFirst`).
- **Urutan:** UI/UX Designer menjadi giliran terakhir perencanaan dan menulis `design.md`. Run lalu menunggu di G1, dan job Figma menggambar dari branch run itu (`basis: "design"`). Setiap putaran rencana punya satu gambar (`round`). "Ask for changes" membuat putaran baru dan gambar baru.
- **G1:** rencana dan desain disetujui dalam satu tombol, dan hanya desain yang dilihat orang itu yang bisa disetujui. Selama digambar, halaman request menampilkan bahwa desainnya sedang dibuat, dengan tombol "See the plan now" untuk membaca rencananya, minta perubahan, atau menolak (tambahan di luar mockup: tanpa itu orang tidak punya jalan keluar bila gambarnya tertahan). API menolak persetujuan sebelum gambarnya ada.
- **Figma atau UI/UX Designer dimatikan di tengah jalan:** G1 tidak ditahan, dan rencananya diputuskan tanpa gambar.
- **Catatan per gambar** disimpan di browser orang yang menulisnya dan hanya terkirim lewat "Ask for changes", paling panjang 2.000 karakter bersama catatan lainnya.
- **Sesudah disetujui:** Software Engineer dan QA menerima gambarnya di `approved-design/` selama panggilannya saja. Desain itu tidak digambar lagi sesudah merge.
- **Yang diketahui:** request kedua yang dikirim sebelum yang pertama masuk ke aplikasi juga digambar dulu, walau yang pertama masuk lebih dulu sesudahnya. pemberitahuan dan batas waktu keputusan mulai saat run sampai di G1, jadi beberapa menit pertama masih dipakai menggambar.

## Risiko

- Login Figma lepas atau kedaluwarsa: pekerjaan Figma berhenti dengan pesan "Figma is not connected", run lain tidak terganggu.
- Tanpa `--safe-mode` pengaman panggilan ini lebih longgar. Isi repo bisa berisi perintah titipan, jadi butir 2 dan 3 wajib ada sebelum uji nyata.
- Menulis ke Figma lewat MCP masih beta, dan Figma menyatakan nanti berbayar menurut pemakaian.
- Semua file Figma terlihat sebagai buatan satu akun tim.

## Diputuskan

Akun Figma tim yang sudah login di laptop ini dipakai selama PoC (Alvien, 23 Des 2026).

Satu uji nyata langkah 2 diizinkan (Alvien, 28 Des 2026: "boleh, jalankan uji nyatanya setelah langkah 1 lulus tes"): satu file Figma baru di akun Figma tim, berisi design system kecil dan satu layar dari TRIAL1. Uji berikutnya perlu izin baru.

Uji itu dijalankan sekali pada 28 Des 2026 dan lolos: 12 dari 12 gambar, $1.14, 221 detik, 38 panggilan alat, 0 gagal. Yang ditutup sebelum langkah 4: mesin memeriksa sendiri variabel dan style, kontras tepi kolom isian minimal 3:1 (hasil uji 1.49 dan 1.67), label pada varian komponen, dan skill desain agent UI/UX ikut dibaca saat menggambar.
