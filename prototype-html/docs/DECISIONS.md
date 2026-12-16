# DECISIONS — Jawaban 10 pertanyaan terbuka (§8 dokumen riset)

**Ditulis:** 15 Desember 2026
**Sumber pertanyaan:** §8 "Pertanyaan terbuka untuk mematangkan ide" di `AI-DLC Fully Agentic_ Riset Lanskap dan Blueprint dari Request sampai Deploy (Desember 2026).md`
**Dipakai oleh:** `ROADMAP-AI-DLC.md` Fase 0 bagian A item 0.1. Tabel "Jawabannya menentukan" di roadmap adalah dasar kolom *Konsekuensi* di bawah.

Status jawaban: **9 terjawab, 1 belum (Q7 budget).** Yang belum tidak ditebak — ada langkah khusus untuk mengisinya (lihat "Yang masih terbuka").

---

## Ringkasan keputusan

| # | Pertanyaan | Keputusan | Status |
|---|---|---|---|
| 1 | Skala & konteks tim | Sendiri / 1–3 engineer, produk sendiri | ✅ Dijawab |
| 2 | Stack & repo | Monorepo, test coverage bagus | ✅ Dijawab |
| 3 | Tooling | GitHub (cloud); chat Slack + Telegram + WhatsApp; **CI belum ada, deploy manual** | ✅ Dijawab (ada tindak lanjut) |
| 4 | Profil risiko | Tidak ada data finansial/PII/kesehatan, tidak ada kewajiban compliance | ✅ Dijawab |
| 5 | Approver | **2 orang: Developer + PM** (diperbarui 15 Des 2026, sebelumnya "satu orang"). PM = G1 + G3, Developer = G2. SLA jawab < 1 jam | ✅ Dijawab |
| 6 | Model & data residency | Boleh kirim kode ke API vendor (Anthropic/OpenAI/dll) | ✅ Dijawab |
| 7 | Budget | Belum tahu plafon; diukur dulu di Fase 1 | ⏳ **Belum dijawab** |
| 8 | Siapa boleh kirim request | Internal saja (saya / tim) | ✅ Dijawab |
| 9 | Toleransi otonomi | Tergantung jenis perubahan (rincian di bawah, perlu dikonfirmasi di Fase 3) | ✅ Dijawab (rincian tertunda) |
| 10 | Greenfield vs brownfield | Campuran | ✅ Dijawab |

---

## Rincian per pertanyaan

### Q1 — Skala & konteks tim
**Jawaban:** sendiri / 1–3 engineer. Produk sendiri, bukan software house dengan banyak klien.

**Konsekuensi:**
- Blueprint B (GitHub-native) cukup; tidak perlu isolasi antar klien.
- Fase 6 (Temporal) **tidak terpicu** oleh skala — pemicunya tetap yang tertulis di roadmap (~20 fitur paralel atau butuh SLA/compliance).

### Q2 — Stack & repo
**Jawaban:** monorepo; test coverage sudah bagus.

**Konsekuensi:**
- Item 0.8 (rapikan test sampai CI < 15 menit, flaky < 2%) seharusnya ringan — test-nya sudah ada.
- Yang jadi pekerjaan utama justru 0.9 (CI lengkap), karena CI belum ada sama sekali (lihat Q3).
- Bahasa/framework: *belum dicatat* — isi saat repo pilot dipilih (0.2).

### Q3 — Tooling yang sudah ada
**Jawaban:**
- Git host: **GitHub (cloud)** — bukan Enterprise Server.
- Chat: **Slack + Telegram + WhatsApp**.
- CI: **belum ada**. Deploy: **manual**.

**Konsekuensi:**
- GitHub cloud → Blueprint B dipakai **tanpa penyesuaian**: Spec Kit, Copilot/Agent HQ, Actions, Environments.
- Chat → Hermes Agent **mendukung ketiganya**: dokumen riset §3 (baris 42) mendaftar gateway Telegram/Slack/WhatsApp/Discord/Signal/Email, dan §3.1 (baris 64) menyebut "satu proses gateway melayani Telegram, Discord, Slack, WhatsApp, Signal, Email". Jadi WhatsApp masuk jalur Hermes yang sama, tidak perlu integrasi tambahan. Catatan dokumen: state Hermes di SQLite lokal dan bukan CI/CD engine — Hermes hanya pintu masuk, pipeline tetap GitHub Actions. Pertanyaan tersisa ada di T2 (perlu atau tidak perlu, bukan bisa atau tidak bisa).
- CI belum ada → item 0.9 bukan "melengkapi" tapi **membangun dari nol**. Ini bagian terbesar Fase 0 bagian B, dan exit criteria Fase 0 (CI < 15 menit, flaky < 2%) baru bisa diukur setelah 0.9 selesai.
- Deploy manual → GitOps (Argo CD, item 3.3) dan canary **belum bisa dipakai**. Sesuai roadmap: kalau bukan Kubernetes, Fase 3 pakai **feature flag, bukan canary**. Target deploy perlu diputuskan sebelum Fase 3 mulai (T3).

### Q4 — Profil risiko deploy
**Jawaban:** tidak ada data finansial/PII/kesehatan; tidak ada kewajiban compliance (ISO/SOC2/OJK).

**Konsekuensi:**
- Definisi awal **high risk** di domain ini: **autentikasi/otorisasi, pembayaran, migrasi data, dan perubahan izin akses.** Selain itu med/low.
- Tabel risk tier final ditulis di item 3.1 (Fase 3), berangkat dari definisi ini.
- Karena tidak ada compliance, G3 tidak wajib manual karena alasan regulasi — tetap manual untuk high risk saja (mengikuti §3.4 dokumen).

### Q5 — Siapa approver & SLA
**Jawaban (diperbarui 15 Desember 2026):** **2 orang — 1 Developer + 1 PM.** Sebelumnya jawabannya "satu orang (saya)"; setelah dibahas, satu orang tidak bisa mematuhi aturan *self-approval dilarang* (yang mengajukan sekaligus yang menyetujui), sehingga gate G1/G2/G3 menjadi formalitas. SLA jawab < 1 jam tetap berlaku.

**Pembagian peran:**

| Kegiatan | Siapa |
|---|---|
| Mengajukan request, menjawab klarifikasi | Keduanya boleh |
| **G1 — setujui spec** | Bukan pengaju request → **PM** kalau Developer yang mengaju (keputusan produk: *apa* yang dibangun); **Developer** kalau PM yang mengaju |
| **G2 — setujui merge** | Bukan pengaju request (aturan independen) → biasanya **Developer** kalau PM yang mengaju; **PM** kalau Developer yang mengaju (request non-High). Risk High dari Developer: PM boleh *hanya* dengan kompensasi reviewer agent (lihat "Satu lubang" di bawah) |
| **G3 — setujui rilis** | **PM** (keputusan bisnis: *kapan* boleh mengganggu pengguna) |
| Admin / policy platform | PM atau Developer — kerjaan sekali di awal |

**Konsekuensi:**
- Inbox gate tetap satu (item 2.6), tetapi isinya **dipilah per orang**: PM melihat G1 + G3 (plus G2 untuk request dari Developer), Developer melihat G2 untuk request dari PM.
- Prototipe (`AI-DLC-Prototype`) memakai **2 orang fiktif** sesuai tim ini: **Dimas = Developer** (pengaju #217), **Rina = PM** (approver G1 · G2 · G3, sekaligus admin). Kalau tim nambah orang, cukup tambahkan sebagai approver G2 di *Projects & membership* — aturan tidak berubah.
  - ⚠️ **Asumsi sementara di prototipe, belum keputusan:** prototipe menampilkan Rina menyetujui G2 untuk #217 (request **High** risk dari Developer) dengan syarat reviewer agent independen lolos. Itu = **opsi 1 (kompensasi agent)** di "Satu lubang" bawah — yang direkomendasikan, tapi **belum dipilih**; pilihannya tetap dibuka di Fase 3 (T4). Layar G2 dan Admin Projects menampilkan peringatan ini apa adanya.
- Karena tidak ada compliance (Q4), G3 tetap manual hanya untuk risk High — dipegang PM.
- Timeout pertanyaan mengikuti aturan §3.3 dokumen. Dengan SLA < 1 jam, jalur eskalasi bisa sederhana; pertanyaan tetap **di-batch per fitur** supaya tidak bolak-balik (item 2.6: satu inbox).
- Risiko yang dicatat: kalau salah satu berhalangan, pipeline menunggu orang itu. Ini disadari dan diterima.

**Satu lubang yang disadari — High risk dari Developer:**

Kalau Developer mengajukan request risk High (autentikasi, pembayaran, migrasi data, ubah izin akses — definisi dari Q4), maka Developer tidak boleh menyetujui sendiri, dan PM sudah menjadi approver G1 sehingga tidak boleh jadi approver G2. Tidak ada manusia yang memenuhi aturan. Cara menutupnya (dipilih salah satu di Fase 3, item 3.1/3.2):

1. **Kompensasi dengan agent** (direkomendasikan): PM tetap approver G2, *hanya jika* reviewer agent dari vendor berbeda lolos + diff sesuai AC + CI hijau. "Mata kedua manusia" diganti "mata kedua model".
2. **Pola pengajuan**: perubahan High risk selalu diajukan oleh PM, sehingga Developer bisa jadi approver G2.
3. **Orang ketiga on-call** (misal mentor) sebagai approver G2 hanya untuk kasus ini.

Karena profil risiko (Q4) membuat High risk jarang terjadi, lubang ini kecil — tetapi harus diputuskan sebelum aturan auto-merge (Q9/T4) dinyalakan.

### Q6 — Model & data residency
**Jawaban:** boleh mengirim kode ke API vendor (Anthropic/OpenAI/dll).

**Konsekuensi:**
- Stack MVP §7 dokumen dipakai apa adanya: Claude Code / Copilot / Codex lewat API.
- "Reviewer agent model/vendor berbeda dari coder" (item 1.4) **bisa dilakukan**.
- "Jalur alternatif kalau kode tidak boleh keluar" di roadmap (OpenHands / Bedrock / Vertex) **tidak diperlukan**.
- Tetap perlu budget alert untuk API key (item 0.5).

### Q7 — Budget
**Jawaban:** belum tahu plafon biaya token per bulan.

**Status:** ⏳ belum dijawab — sengaja tidak ditebak.

**Cara menjawab (ditambahkan ke rencana):**
1. Mulai dengan **pay-per-token** (Claude Code / Codex), bukan seat-based — karena seat-based butuh komitmen bulanan sebelum tahu pemakaian.
2. Pasang **budget alert** di provider API (bagian dari item 0.5) dengan angka pengaman rendah dulu, biar tidak ada kejutan.
3. Jalankan item **1.7 (rekam biaya per PR: token, durasi, putaran)** sejak PR agent pertama.
4. Setelah ±1 minggu data nyata, tetapkan: plafon bulanan, batas biaya per task (item 0.17), dan putuskan pay-per-token vs seat-based.

→ Dicek ulang di akhir minggu pertama Fase 1.

### Q8 — Siapa boleh kirim request
**Jawaban:** internal saja (saya / tim).

**Konsekuensi:**
- Tidak perlu isolasi per klien, token terpisah, atau pelabelan sumber eksternal.
- Intake **tetap divalidasi** sebagai input yang tidak tepercaya (item 2.1) — prompt injection bisa lewat mana saja, termasuk isi issue dan kode yang dibaca agent.
- Label `agent-ok` tetap hanya boleh diberikan maintainer (item 0.13).

### Q9 — Toleransi otonomi (auto-merge)
**Jawaban:** tergantung jenis perubahan.

**Status:** ✅ arahnya jelas, **rinciannya belum**. Yang tertunda: jenis perubahan apa saja yang boleh auto-merge.

**Usulan rincian (perlu dikonfirmasi di Fase 3, item 3.2):**
- *Boleh* auto-merge: perubahan non-kode — dokumentasi, komentar, perbaikan typo.
- *Boleh* auto-merge dengan syarat ketat: dependency bump kalau CI hijau + reviewer agent lolos + diff kecil.
- *Selalu* dilihat manusia: semua perubahan kode aplikasi, konfigurasi, dan `AGENTS.md`/skill.

→ Konfirmasi sebelum item 3.2 dinyalakan.

### Q10 — Greenfield vs brownfield
**Jawaban:** campuran.

**Konsekuensi:**
- Item 2.10 (skill reverse-engineering / pemetaan kode) **ikut dikerjakan**, tapi dipakai **per request**, bukan wajib untuk semua.
- Template issue (item 0.15) ditambah satu field: **apakah request menyentuh kode yang sudah ada** — kalau ya, agent harus memetakan kode dulu sebelum menulis spec.

---

## Yang masih terbuka

| ID | Hal | Kapan dijawab |
|---|---|---|
| T1 | Plafon biaya token (Q7) | Akhir minggu pertama Fase 1, setelah data item 1.7 ada |
| T2 | Apakah WhatsApp benar-benar **perlu** untuk pipeline, atau Slack/Telegram cukup? (Secara teknis sudah didukung gateway Hermes — baris 42 & 64; pertanyaannya kebutuhan + aturan akun kantor/Business API, bukan integrasi) | Sebelum Fase 2 (item 2.6 satu inbox) |
| T3 | Target deploy (PaaS / server / Kubernetes) — menentukan Fase 3 pakai feature flag atau canary+GitOps | Sebelum Fase 3 mulai |
| T4 | Rincian auto-merge per jenis perubahan (Q9), termasuk aturan G2 untuk High risk dari Developer di tim 2 orang (Q5) | Saat Fase 3 item 3.2 |
| T5 | Bahasa/framework repo pilot (Q2) | Saat repo pilot dipilih (0.2) |

---

## Riwayat perubahan

| Tanggal | Perubahan |
|---|---|
| 15 Des 2026 | Versi awal: 10 pertanyaan §8 dijawab (9 dijawab, Q7 ditandai belum) |
| 15 Des 2026 | Q5 diperbarui: approver satu orang → **tim 2 orang (Developer + PM)**, dengan pembagian gate dan catatan lubang "High risk dari Developer" (terkait T4) |
| 15 Des 2026 | Q5 dirapikan: G1 juga "bukan pengaju" (bukan selalu PM); prototipe diubah dari 5 persona menjadi 2 orang (Dimas = Developer, Rina = PM) |
| 15 Des 2026 | Q5: ditandai bahwa prototipe memakai opsi 1 (kompensasi reviewer agent) sebagai **asumsi** G2 untuk High risk dari Developer — belum diputuskan (T4) |
| 16 Des 2026 | Q3/T2 dikoreksi: klaim lama "WhatsApp tidak disebut di dokumen riset" keliru — dokumen riset baris 42 & 64 menyebut WhatsApp sebagai gateway Hermes. T2 sekarang pertanyaan **kebutuhan** (perlu atau tidak, aturan akun kantor), bukan integrasi |
