# AI-DLC Fully Agentic: Riset Lanskap & Blueprint dari Request sampai Deploy (per Desember 2026)

Bisa, pipeline request → grooming → PRD → dev → test → deploy yang "fully agentic" dengan manusia cuma me-review dan menjawab pertanyaan itu sudah realistis di akhir 2026. Syaratnya: desainnya harus berbentuk **state machine yang di-drive artefak di repo (spec-driven) dengan 3 gate manusia berbasis risiko**, bukan "segerombolan agent yang ngobrol bebas". Hermes Agent cocok sebagai *front door* dan *orchestrator ringan* (chat, tanya-jawab, kanban, cron), tapi jangan jadikan dia satu-satunya *system of record* untuk produksi tim.

## TL;DR

- **Pola yang terbukti jalan:** satu orchestrator yang pegang state, ditambah worker agent yang stateless dan sempit scope-nya. Artefak (PRD/spec/plan/tasks) disimpan di Git sebagai source of truth, dan CI jadi hakim. Multi-agent "setara" yang saling ngobrol sering gagal: studi MAST mencatat failure rate 41–86,7% di 7 framework multi-agent open-source, dan Cognition (pembuat Devin) menyimpulkan setup yang jalan adalah "one main loop carries state, subagents are stateless workers".
- **Peran manusia minimal tapi tidak nol:** (1) approve spec/PRD, (2) approve merge PR, yang bisa auto-merge untuk tier risiko rendah, (3) approve deploy produksi berisiko tinggi; deploy risiko rendah otomatis via canary + auto-rollback. Pertanyaan agent masuk lewat async question queue (Slack/Telegram) dengan pilihan jawaban, default, dan timeout. Contoh produksi terbesar, Stripe Minions (1.300+ PR/minggu menurut InfoQ), tetap me-review setiap PR oleh manusia.
- **Rekomendasi:** mulai dari Blueprint B (GitHub-native + spec-driven + Claude Code/Codex/Copilot agent + CI gates) untuk dev+test. Tambahkan Hermes Agent sebagai intake/PM concierge di chat. Naik ke Blueprint C (Temporal sebagai control plane) kalau volume dan kebutuhan durability sudah tinggi. Keamanan (prompt injection via issue/PR) adalah risiko #1 yang wajib didesain sejak hari pertama.

---

## Key Findings

1. **Metodologi sudah konvergen ke "spec-driven + gated".** AWS AI-DLC (Inception → Construction → Operations, kerja dalam "bolt" hitungan jam/hari), GitHub Spec Kit (constitution → specify → clarify → plan → tasks → implement), dan BMAD-METHOD (Analyst → PM → Architect → Scrum Master → Dev → QA) pada dasarnya sama. AI mengusulkan dan bertanya, manusia memvalidasi di gate, dan artefak markdown di repo jadi kontrak antar tahap.
2. **Tahap dev+test paling matang untuk otonomi.** Issue → PR otonom sudah jadi fitur standar: Copilot cloud agent, Codex cloud, Claude Code GitHub Action, Devin, Factory, OpenHands. Grooming/PRD bisa diotomasi, tapi kualitasnya bergantung pada pertanyaan klarifikasi yang bagus. Deploy otonom aman hanya kalau ada progressive delivery (canary + metric analysis + auto-rollback).
3. **Bottleneck pindah ke review dan verifikasi, bukan ke coding.** DORA 2025 menemukan AI menaikkan throughput tapi juga instability delivery. Jadi desain harus mengurangi beban review manusia lewat verifikasi otomatis berlapis, bukan dengan melewatkan review.
4. **Bukti produktivitas masih campur.** METR 2025 mengukur developer berpengalaman 19% lebih lambat dengan AI. Rerun Februari 2026 memberi estimasi −18% waktu (lebih cepat), tapi confidence interval-nya mencakup nol dan METR sendiri menyebut datanya "unreliable". Jangan janjikan angka 10x ke stakeholder; ukur sendiri.
5. **Hermes Agent itu nyata dan relevan.** Agent harness open-source MIT dari Nous Research, v1.0.0 keluar dari beta, dengan memory, skills yang self-improving, gateway messaging, cron, subagent, dan Kanban multi-agent dengan alur review. Ia punya skill bawaan untuk mendelegasikan coding ke Claude Code dan Codex CLI. Kekuatannya di "agent yang hidup di chat dan bertanya ke kamu", bukan di CI/CD enterprise.

---

## 1. Lanskap AI-DLC / Agentic SDLC (state of the art akhir 2026)

### 1.1 Metodologi & framework spec-driven

| Framework | Cakupan tahap | Artefak utama | Model human-in-the-loop | Lisensi / kematangan |
|---|---|---|---|---|
| **AWS AI-DLC** (aidlc-workflows) | Ideation, Inception, Construction, Operation (versi 2.x: 5 fase, 33 stage) | `aidlc-state.md`, `audit.md`, requirements, user stories, units, execution plan | AI memimpin dan bertanya ("question-driven elaboration"); manusia approve tiap stage. Ada profil `express`, `bugfix`, `feature`, `enterprise`, dll. | Open-source (MIT-0), diperkenalkan Juli 2025, workflows open-source November 2025 |
| **GitHub Spec Kit** | Spec → plan → tasks → implement (+ bugfix, idea assessment) | `constitution.md`, `spec.md`, `plan.md`, `tasks.md` | Review tiap artefak sebelum lanjut; `/speckit.clarify` untuk tanya-jawab terstruktur; `/speckit.taskstoissues` ke GitHub Issues | MIT, sangat populer, mendukung 30+ coding agent |
| **BMAD-METHOD** | Analysis → Planning (PRD) → Solutioning (architecture, epics/stories) → Implementation | Product brief, `PRD.md`, `architecture.md`, story files kaya konteks | Persona agent (Analyst, PM, Architect, SM, Dev, QA/Test Architect, UX); ada "implementation readiness check" | Open-source, komunitas besar |
| **Kiro / OpenSpec / Tessl** | Spec-first di IDE/CLI | Spec + design + tasks | Mirip Spec Kit | Kiro komersial (AWS), OpenSpec open-source |

Insight penting: alur user (request → grooming → PRD → dev → test → deploy) **hampir 1:1 dengan BMAD + AI-DLC**. Grooming ≈ Analyst/Requirements Analysis + clarify. PRD ≈ PM agent. Tech spec ≈ Architect. Tasks ≈ Scrum Master. Dev/QA ≈ Construction. Deploy ≈ Operation. Jadi tidak perlu menciptakan metodologi baru; cukup pinjam template artefak dari sini dan otomatisasi transisinya.

Catatan: Spec Kit berhenti di implementasi dan tidak memverifikasi bahwa software yang dibangun memenuhi spec, terutama di UI. Lapisan verifikasi (test agent + acceptance check) harus kamu tambahkan sendiri.

### 1.2 Agent & platform eksekusi

| Opsi | Tahap yang paling kuat | Otonomi | Open-source? | Kelebihan | Kekurangan |
|---|---|---|---|---|---|
| **Hermes Agent** (Nous Research) | Intake, tanya-jawab, orkestrasi ringan, cron/ops | Tinggi; persistent, multi-surface | Ya (MIT) | Gateway Telegram/Slack/WhatsApp/Discord/Signal/Email, memory + skills self-improving, Kanban multi-profile + review, model-agnostic, murah di-host | Berakar sebagai personal agent; state di SQLite lokal; bukan CI/CD engine; perlu disiplin keamanan |
| **Claude Code + Agent SDK** | Dev, test, review, triage | Tinggi (headless `claude -p`, GitHub Action) | CLI proprietary, SDK tersedia | Subagents, hooks (PreToolUse/PostToolUse/SubagentStop), skills, permission engine, `claude-code-action@v1` | Vendor model tunggal (Anthropic, plus Bedrock/Vertex) |
| **GitHub Copilot cloud agent + Agent HQ** | Issue → draft PR | Async penuh di GitHub Actions | Tidak | Native di Issues/PR; bisa assign ke Copilot, Claude, atau Codex di satu tempat | Lock-in GitHub; sudah beberapa kali kena insiden prompt injection |
| **OpenAI Codex (CLI + cloud)** | Dev, review | Async cloud + lokal | CLI open-source | Sandbox cloud, integrasi GitHub/Slack | Model OpenAI-sentris |
| **Devin (Cognition)** | Dev end-to-end dari tiket | Async penuh (VM sendiri) | Tidak | Intake dari Slack/Linear/Jira | Biaya, black-box |
| **Factory Droids** | Dev, review, reliability, produk | Supervised → async | Tidak | Droid per fungsi (Code, Reliability, Product), intake Slack/Linear, opsi on-prem | Komersial |
| **OpenHands** | Dev | Async, self-host | Ya (MIT) | Self-host penuh, model apa pun, sandbox Docker | Perlu effort ops sendiri |
| **Cursor background/cloud agents, Google Jules, Amp** | Dev | Async | Tidak | Terintegrasi editor/ekosistem | Fokus coding saja |
| **LangGraph, CrewAI, MS Agent Framework (AutoGen), MetaGPT, ChatDev** | Framework untuk membangun orkestrasi sendiri | Tergantung desain | Ya | Fleksibel | MetaGPT/ChatDev lebih riset; MAST justru memakai ChatDev sebagai contoh failure |
| **Temporal** | Control plane / durable execution | n/a (infrastruktur) | Ya (MIT) | Signals untuk human approval, durable timer, retry, audit trail | Perlu coding orkestrasi sendiri |

---

## 2. Deep dive: Hermes Agent, dan bisa jadi orchestrator atau tidak?

### 2.1 Apa itu

Hermes Agent adalah agent harness open-source berlisensi MIT dari Nous Research, dengan tagline "The agent that grows with you". Ini **bukan** model Hermes; agent-nya model-agnostic dan bisa memakai Nous Portal, OpenRouter, OpenAI, Anthropic, atau endpoint sendiri. Per Desember 2026 Hermes Agent 1.0.0 sudah keluar dari beta, dengan Desktop/Webapp yang didesain ulang, group chat multi-mesin, dan migrasi lokal-ke-cloud. Repo GitHub-nya sekitar 257 ribu stars dan 59 ribu commit. Ada paket gratis (bayar sesuai pemakaian) sampai $200/bulan untuk cloud hosting.

### 2.2 Arsitektur (komponen yang relevan untuk AI-DLC)

- **Learning loop (memory + skills):** memory yang dikurasi agent (`MEMORY.md` untuk catatan agent, `USER.md` untuk profil user) disuntikkan sebagai snapshot di awal sesi. Session search berbasis SQLite FTS5 untuk recall lintas sesi. Skills berbentuk `SKILL.md` (kompatibel standar agentskills.io) bisa dibuat otomatis setelah tugas kompleks dan diperbaiki selama dipakai. Ini cocok untuk "SOP" seperti cara menulis PRD tim kamu atau checklist release.
- **Messaging gateway:** satu proses gateway melayani Telegram, Discord, Slack, WhatsApp, Signal, Email. Ini mekanisme "agent bertanya ke human" yang paling natural di antara semua opsi.
- **`clarify` tool:** agent mengirim 1–5 pertanyaan, masing-masing dengan pilihan jawaban (single/multi-select plus opsi "Other"). Di Slack tampil sebagai tombol Block Kit. Kalau user berhenti menjawab, hasilnya `timed_out` dan jawaban yang sudah masuk tetap dipakai. Ini persis pola async question queue yang dibutuhkan.
- **Approval perintah berbahaya:** mode `smart` (default; LLM pembantu menilai risiko, low-risk auto-approve, yang jelas berbahaya auto-deny, yang ragu dieskalasi ke manusia), `manual`, atau `off`. Timeout default 300 detik dan **fail-closed** (ditolak kalau tidak dijawab). Di konteks cron/unattended default-nya `deny`. Ada hardline blocklist yang tetap berlaku walau mode YOLO. Approval bisa dijawab via `/approve` / `/deny` di chat.
- **Cron:** penjadwal bawaan dengan bahasa natural; job bisa melampirkan skills dan mengirim hasil ke channel mana pun. Job berjalan di sesi baru tanpa konteks chat, dan cron tidak bisa membuat cron baru (mencegah loop).
- **Subagent (`delegate_task`):** subagent mulai dengan konteks bersih; hanya ringkasan akhirnya yang masuk ke konteks parent. Default sampai 10 subagent paralel, kedalaman spawn default 1 (flat). Ini sejalan dengan pola "orchestrator + worker stateless".
- **Kanban multi-agent:** board tahan banting di `~/.hermes/kanban.db`. Assignee adalah *profile* (Hermes terpisah dengan config, key, memory, dan skill sendiri). Status: `triage | todo | ready | running | blocked | review | done | archived`. Dispatcher di gateway berjalan tiap 60 detik, mempromosikan task ketika semua parent dependency `done`. Ada `request-review` / `request-changes` (task kembali ke implementer) dan skill bawaan `sdlc-review`. Ada juga "PR completion contracts" yang mengecek required checks GitHub sebelum kartu boleh selesai. Bedanya dengan `delegate_task`: Kanban mendukung human-in-the-loop (comment/unblock kapan saja).
- **Mendelegasikan ke coding agent lain:** katalog skill resmi punya `claude-code` dan `codex` ("Delegate coding to Claude Code CLI / OpenAI Codex CLI (features, PRs)") serta `opencode`. Hermes juga bisa jalan sebagai ACP server untuk IDE. Dukungan ACP client (Hermes menyetir Claude Code/Codex via ACP) sedang dikerjakan dan belum terkonfirmasi merged.
- **Sandbox:** backend terminal local (tanpa isolasi), Docker, SSH, Modal, Daytona, Vercel Sandbox, plus plugin NVIDIA OpenShell (beta) yang menyembunyikan API key asli dari sandbox.

### 2.3 Penilaian sebagai orchestrator pipeline

**Kelebihan untuk use case ini:**
- Tanya-jawab ke manusia lewat chat sudah built-in dan rapi (clarify + approval cards + timeout).
- Kanban dengan profile = role agent (intake, PM, architect, dev, QA, release) dan alur review sudah mirip state machine SDLC.
- Skills = tempat menyimpan SOP tiap tahap, dan bisa membaik seiring waktu.
- Murah dan self-host; model bebas.

**Kekurangan / risiko:**
- State Kanban ada di SQLite lokal di satu host gateway. Kalau proses gateway mati, Telegram berhenti menjawab, cron tidak jalan, dan task ready menunggu. Untuk tim, system of record sebaiknya tetap di GitHub Issues/Linear/Jira.
- Fitur "self-improving" berarti perilaku agent berubah lewat file dan database yang ia edit sendiri. Untuk pipeline produksi ini perlu di-review dan di-version, kalau tidak terjadi drift yang sulit diaudit.
- Mode unattended (cron, webhook, kanban-triggered turns) default-nya deny untuk perintah berbahaya. Ini aman, tapi berarti kamu harus mendesain sandbox/allowlist dengan sengaja supaya agent tidak macet.
- Bukan CI/CD: build, test gating, dan deploy tetap sebaiknya dilakukan GitHub Actions/Argo.

**Kesimpulan:** pakai Hermes sebagai **"PM concierge + dispatcher"** (intake, grooming via chat, tracking, notifikasi, cron ops), dengan eksekusi coding didelegasikan ke Claude Code/Codex/Copilot agent dan gating oleh CI. Ini Blueprint A di bawah.

---

## 3. Desain per tahap

### 3.1 Ringkasan alur & artefak

| Tahap | Agent/role | Input | Output (artefak handoff) | Tools | Gate manusia | Realistis fully agentic hari ini? |
|---|---|---|---|---|---|---|
| **1. Request / intake** | Intake agent | Pesan chat, issue, email, bug report | `request.md` / issue terstruktur: problem, user, urgensi, link bukti; label tipe (feature/bug/chore) dan risk tier awal | Slack/Telegram gateway, GitHub Issues/Linear/Jira MCP | Tidak ada (opsional konfirmasi ringkasan) | **Ya** |
| **2. Grooming** | Product/grooming agent (+ codebase explorer subagent read-only) | Request + konteks repo, PRD lama, analytics | Daftar pertanyaan klarifikasi, jawaban, asumsi tercatat, acceptance criteria (Given/When/Then), estimasi ukuran, keputusan "split/kill/proceed" | `clarify`/question queue, code search, docs | **Menjawab pertanyaan** (async, ber-default) | **Ya, untuk pertanyaan & AC**; keputusan prioritas bisnis tetap manusia |
| **3. PRD + tech spec** | PRD writer (PM) → Architect/planner | Request + AC + jawaban | `spec.md`/PRD (what & why), `plan.md` (arsitektur, data model, API contract, NFR, risiko), `tasks.md` (task kecil yang bisa dites terpisah) | Template Spec Kit/BMAD, ADR, diagram | **Gate 1: approve spec/plan** (wajib) | Drafting ya; approval tetap manusia |
| **4. Development** | Coder agent(s) per task + reviewer agent | `tasks.md` + `AGENTS.md`/`CLAUDE.md` | Branch + PR per task/fitur, deskripsi PR yang menautkan ke spec, test baru | Claude Code/Codex/Copilot agent, sandbox ephemeral, MCP (DB schema, docs), linters | Tidak saat coding; review di gate 2 | **Ya** untuk task berskala kecil–menengah |
| **5. Test / QA** | QA/test agent + verifier independen | PR + spec AC | Test plan, unit/integration/E2E tests, laporan "AC → test → hasil", preview env | CI (GitHub Actions), Playwright, ephemeral preview env, SAST/secret scanning | **Gate 2: merge PR** (risk-tiered) | Sebagian besar ya; verifikasi UX/produk masih perlu mata manusia untuk fitur besar |
| **6. Deploy & operate** | Release agent + SRE/monitor agent | PR merged + release policy | Release notes, rollout (canary), keputusan promote/rollback, incident ticket kembali ke tahap 1 | Argo Rollouts/Flagger + Prometheus, feature flags, observability | **Gate 3: approve deploy prod** hanya untuk risiko tinggi | **Ya untuk low-risk** dengan canary + auto-rollback |

### 3.2 Format handoff antar agent

Prinsipnya: **handoff lewat file terstruktur di repo, bukan chat antar agent.** Ini mengatasi failure mode "information withholding" dan "conversation reset" di MAST.

- Satu folder per fitur, misalnya `specs/<id>-<slug>/` berisi `request.md`, `questions.md` (pertanyaan + jawaban + default yang dipakai), `spec.md`, `plan.md`, `tasks.md`, `test-report.md`, `release.md`.
- File state pipeline (meniru `aidlc-state.md` dari AWS AI-DLC): tahap saat ini, status gate, siapa approve, timestamp. File ini juga jadi audit trail.
- Tiap artefak punya frontmatter: `status: draft|approved`, `risk_tier: low|med|high`, `approved_by`, `spec_hash`. Agent hilir hanya boleh mulai kalau upstream `approved`.

### 3.3 Mekanisme "agent bertanya ke human"

Gabungkan pola Hermes `clarify`, Spec Kit `/clarify`, dan Temporal signal:

1. **Batching:** maksimal 3–5 pertanyaan per putaran, masing-masing dengan pilihan jawaban + rekomendasi agent ("saya sarankan B karena …").
2. **Default + timeout:** setiap pertanyaan punya default yang aman. Kalau tidak dijawab dalam X jam (misalnya 24 jam untuk grooming), agent jalan dengan default dan mencatatnya di `questions.md` sebagai *assumption*. Asumsi itu ikut di-highlight saat gate 1.
3. **Klasifikasi pertanyaan:** *blocking* (tanpa jawaban tidak bisa lanjut, misalnya aturan bisnis atau hal legal) vs *non-blocking* (pilihan desain yang bisa di-default). Hanya yang blocking yang menghentikan pipeline.
4. **Threshold keyakinan:** agent wajib bertanya kalau (a) ada ambiguitas di AC, (b) perubahan menyentuh area berisiko (auth, payment, data migration, PII), atau (c) ada konflik antara request dan constitution/arsitektur.
5. **Eskalasi:** tidak dijawab → reminder → eskalasi ke owner cadangan → kalau blocking dan tetap tidak dijawab, task masuk `blocked` (bukan diam-diam lanjut).
6. **Satu inbox:** semua pertanyaan dan approval dari semua tahap masuk ke satu channel/thread per fitur, supaya beban mental manusia rendah.

### 3.4 Penempatan gate manusia (risk-based)

| Gate | Kapan wajib | Kapan bisa otomatis | Yang dilihat manusia |
|---|---|---|---|
| **G1 Spec/PRD approve** | Selalu untuk feature; opsional untuk bugfix kecil | Chore/dependency bump/bugfix dengan reproduksi jelas | Ringkasan 1 halaman: problem, AC, asumsi yang di-default, risiko, estimasi biaya agent |
| **G2 Merge PR** | Risk tier med/high; perubahan ke auth/payment/infra/schema | Low tier + CI hijau + review agent lolos + diff kecil + coverage AC lengkap | Diff + "AC → test evidence" + catatan reviewer agent |
| **G3 Deploy prod** | High tier, migrasi data, perubahan irreversible | Low/med tier lewat canary dengan auto-rollback | Dashboard canary + rencana rollback |

Kunci mengurangi beban review: **review spec lebih keras daripada review kode**. Panduan Spec Kit menyebut review spec lima menit menghemat berjam-jam review kode hasil generate. Untuk G2, tampilkan *evidence*, bukan cuma diff.

---

## 4. Arsitektur orkestrasi

### 4.1 Pola multi-agent: yang direkomendasikan

- **Pipeline/state machine di level makro:** tahap SDLC itu sekuensial dan bergantung satu sama lain, jadi cocok dimodelkan sebagai state machine eksplisit (Temporal workflow, Hermes Kanban dengan dependency, atau label GitHub).
- **Orchestrator-worker di level mikro:** di dalam satu tahap, satu agent utama pegang konteks, lalu memanggil subagent read-only/stateless untuk eksplorasi kode, riset, atau menjalankan test. Cognition, yang Juni 2025 menulis "Don't Build Multi-Agents", pada April 2026 merevisi posisinya: setup yang benar-benar jalan punya satu main loop yang membawa state, dengan subagent sebagai worker stateless ber-scope sempit; begitu dua agent dibuat setara dengan shared memory, koherensinya runtuh.
- **Hindari:** "rapat" antar persona agent (party mode) untuk keputusan yang mengikat, dan blackboard bebas tanpa owner. Postingan engineering Anthropic "How we built our multi-agent research system" (Juni 2025) mencatat sistem multi-agent memakai sekitar 15× lebih banyak token dibanding chat (agent tunggal sekitar 4×), jadi paralelisme hanya layak untuk pekerjaan breadth-first yang independen (misalnya beberapa task di `tasks.md` yang tidak saling sentuh, masing-masing di worktree terpisah).

### 4.2 State, memory, context engineering

- **Source of truth = Git** (spec/plan/tasks/state file) + issue tracker. Memory agent (Hermes MEMORY.md, CLAUDE.md) hanya untuk preferensi dan pelajaran, bukan untuk status pekerjaan.
- **`AGENTS.md` / `CLAUDE.md`** di root repo: cara build/test, konvensi, area terlarang, definisi "done". Hermes juga memuat file ini ke subagent.
- **Skills (SKILL.md)** untuk SOP per tahap: `write-prd`, `groom-request`, `release-canary`, dll. Skills ini portabel antara Claude Code, Hermes, Codex, dan Spec Kit, karena standar agentskills.io makin umum.
- **Durable execution:** kalau pipeline harus bisa menunggu jawaban manusia berhari-hari, retry, dan selamat dari crash, pakai Temporal. Workflow bisa menunggu Signal approval berjam-jam sampai berhari-hari tanpa memakan compute, punya durable timer untuk timeout/eskalasi, dan mencatat semua keputusan untuk audit. LangGraph (interrupt + checkpointer) adalah alternatif yang lebih ringan.

### 4.3 Protokol

- **MCP** untuk tool: issue tracker, docs, DB schema read-only, observability. Batasi per agent (least privilege) dan tandai server sebagai untrusted untuk write.
- **A2A**: belum perlu di MVP. Komunikasi antar agent cukup lewat artefak + state machine.
- **AGENTS.md / CLAUDE.md + skills**: lapisan instruksi yang portable lintas vendor.

### 4.4 Quality gates otomatis (agar G2 bisa ringan)

1. Test-first per task: tiap task di `tasks.md` punya test yang bisa dijalankan sendiri (prinsip Spec Kit).
2. **Aturan "jangan ubah test untuk meloloskan kode"**: dalam run unattended, agent boleh mengubah kode, tapi tidak boleh mengubah test yang menilai kode itu. Tegakkan via hook PreToolUse/CODEOWNERS.
3. Reviewer agent **independen** (model/vendor berbeda dari coder, konteks bersih), yang menilai terhadap spec, bukan cuma style.
4. Static checks: lint, type check, SAST, secret scanning, dependency/license scan.
5. Ephemeral preview environment + E2E (Playwright) yang memetakan AC → test.
6. Laporan AC-coverage di PR: setiap AC harus punya bukti test lulus.

### 4.5 Guardrails & keamanan (wajib dari hari pertama)

Prompt injection lewat issue/PR adalah ancaman nyata yang sudah berulang kali terjadi di 2026:
- **"Comment and Control"** (Aonan Guan dkk.): judul PR/komentar yang dirancang khusus membuat Claude Code Security Review action, Gemini CLI Action, dan Copilot agent membocorkan API key/credential.
- **GitLost** (Noma Labs, 7 Juli 2026): issue publik membuat GitHub Agentic Workflows membaca repo privat dan mempostingnya ke tempat publik.
- **Clinejection** (diungkap peneliti Adnan Khan, Februari 2026): judul issue memicu rantai serangan pada bot triage hingga paket `cline@2.3.0` yang tidak sah terbit di npm memakai publish token yang dikompromikan; menurut advisory GHSA-9ppg-jx86-fqw7, paket itu tersedia sekitar 8 jam pada 17 Februari 2026 (diperbaiki di versi 2.4.0).
- GitHub sendiri mengakui hidden message di issue sebagai vektor injeksi dan memfilter HTML comment sebelum diteruskan ke Copilot cloud agent.

Prinsip desain: **pecahkan "lethal trifecta"** (istilah Simon Willison: akses data privat + konten untrusted + kanal exfiltrasi) di setiap run:
- Intake agent yang membaca input publik **tidak** memegang secret dan tidak punya write ke repo; output-nya hanya artefak terstruktur yang divalidasi skema.
- Coding agent berjalan di sandbox ephemeral, egress jaringan di-allowlist, token GitHub fine-grained per repo (jangan PAT org-wide), tanpa secret produksi.
- Workflow agent hanya dipicu oleh label dari maintainer (misalnya `agent-ok`), bukan oleh siapa pun yang bisa membuat issue.
- Deploy agent hanya bisa memicu pipeline deploy (GitOps), tidak punya kredensial cloud langsung.
- Audit trail: log semua tool call (hook PostToolUse), artefak, dan keputusan gate.
- Cost control: `--max-turns`, budget token per task, kill switch, alert biaya per fitur.

### 4.6 Deploy otonom yang aman

Gunakan progressive delivery: Argo Rollouts atau Flagger menggeser traffic bertahap (misalnya 20% → 50% → 100%), menanyakan metrik ke Prometheus, dan **rollback otomatis** kalau success rate/latency melanggar threshold. Plugin `argoproj-labs/rollouts-plugin-metric-ai` bahkan bisa mendelegasikan analisis canary ke agent AI yang memutuskan promote/rollback dan membuka issue/PR perbaikan. Rekomendasi saya: biarkan **keputusan rollback berbasis threshold deterministik**. AI cukup untuk analisis tambahan dan triage, bukan satu-satunya penentu.

---

## 5. Bukti nyata & keterbatasan

### 5.1 Studi kasus

- **Stripe Minions:** agent coding unattended (fork dari Goose milik Block) yang menerima tugas dari thread Slack, bug report, atau feature request, lalu menghasilkan PR end-to-end. Menurut InfoQ (20 Maret 2026) jumlahnya 1.300+ PR/minggu, naik dari 1.000; Stripe sendiri menyebut PR itu "completely minion-produced, human-reviewed, but contain no human-written code". Di Stripe Sessions April 2026, Michelle Bu menyebut minions mengirim lebih dari 1.000 PR ke produksi tiap minggu, masing-masing di-review dan di-approve manusia (dikutip dari ringkasan pihak ketiga, bukan sumber primer). Semua PR melewati linter/CI yang sama dengan engineer. Tugasnya sengaja dibatasi pada pekerjaan yang terdefinisi jelas. Pelajarannya: **otonomi tinggi di eksekusi, manusia tetap di merge, dan scope task kecil.**
- **AWS AI-DLC:** AWS mengklaim gain produktivitas 10–15x dan ada contoh Wipro memadatkan kerja tiga bulan jadi 20 jam. Ini **klaim vendor** dari lingkungan terkontrol yang sering greenfield, dengan engineer AWS hadir. Perlakukan sebagai indikasi, bukan benchmark.
- **GitHub Copilot cloud agent / Agent HQ:** issue → draft PR di lingkungan Actions ephemeral sudah GA. Satu issue bisa di-assign ke Copilot, Claude, atau Codex lalu PR-nya dibandingkan.

### 5.2 Riset

- **METR:** RCT 2025 (16 developer berpengalaman, 246 issue) menemukan mereka 19% lebih lambat dengan AI padahal merasa 20% lebih cepat. Update 24 Februari 2026 (57 developer, 800+ task): −18% waktu untuk developer lama (CI −38% s/d +9%) dan −4% untuk yang baru. METR sendiri menyebut datanya bukti sangat lemah karena 30–50% developer menahan task yang tidak mau mereka kerjakan tanpa AI. Pelajarannya: persepsi kecepatan tidak bisa dipercaya, jadi ukur lead time dan defect secara objektif.
- **DORA 2025** (survei hampir 5.000 profesional teknologi, menurut blog Google Cloud): 90% responden memakai AI di tempat kerja, lebih dari 80% merasa produktivitasnya naik, tapi 30% hanya sedikit atau tidak percaya pada kode buatan AI. AI kini berkorelasi positif dengan throughput delivery, tapi tetap berkorelasi negatif dengan stabilitas. AI berperan sebagai *amplifier* kekuatan maupun disfungsi organisasi. Ada AI Capabilities Model berisi 7 praktik fondasi.
- **MAST (UC Berkeley, NeurIPS 2025):** 14 failure mode dalam 3 kategori (desain sistem, misalignment antar agent, verifikasi task), dari 1.642 trace beranotasi di 7 framework (ChatDev, MetaGPT, HyperAgent, AppWorld, AG2, Magentic-One, OpenManus), dengan failure rate 41–86,7%. Mode tersering: step repetition, reasoning-action mismatch, dan tidak tahu kapan berhenti. Kesimpulan penulisnya: banyak kegagalan berasal dari desain organisasi/koordinasi agent, bukan dari keterbatasan model, jadi upgrade model saja tidak cukup.
- **Benchmark (SWE-bench dkk.):** skor SWE-bench Verified sudah jenuh di 80–90%+, dan leaderboard SWE-bench Pro di Desember 2026 saling bertentangan antar agregator (beda harness, beda versi set, self-reported vs independen). Gunakan benchmark hanya untuk shortlist model; keputusan akhir pakai eval di repo kamu sendiri (misalnya replay 30–50 issue historis).

### 5.3 Mana yang realistis fully agentic sekarang

| Tahap | Status Desember 2026 |
|---|---|
| Intake & strukturisasi request | ✅ Otonom |
| Grooming (pertanyaan, AC) | ✅ Otonom untuk drafting; manusia menjawab |
| PRD/spec/plan | ✅ Draft otonom; ⚠️ approval manusia tetap krusial (di sinilah "membangun hal yang benar" ditentukan) |
| Coding task kecil–menengah | ✅ Otonom (bukti produksi: Stripe, Copilot/Codex/Claude agents) |
| Refactor besar lintas modul / keputusan arsitektur | ⚠️ Perlu checkpoint manusia |
| Test & verifikasi teknis | ✅ Otonom; ⚠️ verifikasi UX/produk masih perlu manusia untuk fitur signifikan |
| Deploy low-risk dengan canary | ✅ Otonom dengan auto-rollback |
| Deploy high-risk / migrasi data | ❌ Tetap approval manusia |

---

## 6. Blueprint arsitektur (brainstorming)

### Blueprint A: Hermes Agent sebagai front door + dispatcher

```
Human (Telegram/Slack)
   │  request / jawab pertanyaan / approve
   ▼
Hermes Gateway ── profile "intake" ──► issue di GitHub/Linear (system of record)
   │                profile "pm"     ──► specs/<id>/spec.md, plan.md (PR draft spec)
   │                profile "dev"    ──► skill claude-code/codex → branch + PR
   │                profile "qa"     ──► jalankan test/E2E, test-report.md
   │                profile "release"──► trigger GitOps deploy, pantau canary
   ▼
Hermes Kanban (dependency, review/request-changes, PR completion contract)
GitHub Actions (CI gates) · Argo Rollouts (canary) · cron (laporan harian, watchdog)
```

- **Human touchpoints:** semua via chat. `clarify` untuk pertanyaan, `/approve` untuk aksi berisiko, review PR spec dan PR kode di GitHub.
- **Pro:** paling dekat dengan visi user ("aku cuma jawab dan review dari chat"), cepat di-setup, murah, model-agnostic, SOP tersimpan sebagai skills.
- **Kontra:** state pipeline terpusat di satu host (SQLite) jadi single point of failure; self-improving skills perlu di-version; untuk tim besar dan audit/compliance kurang kuat; mendelegasikan coding lewat skill CLI lebih rapuh daripada integrasi native.
- **Cocok untuk:** solo founder / tim kecil (1–10 engineer), produk internal, eksperimen cepat.

### Blueprint B: GitHub-native (Spec Kit + coding agents + Actions sebagai state machine)

```
Issue (template request) ──label:intake──► Action: intake agent (read-only, tanpa secret)
   └─► komentar pertanyaan (@mention human) → jawaban → label:groomed
Action: PRD agent (Claude Code headless / Spec Kit) → PR "spec/<id>" (spec.md, plan.md, tasks.md)
   └─► G1: human approve/merge PR spec
/speckit.taskstoissues → sub-issue per task → assign ke Copilot/Claude/Codex (Agent HQ)
   └─► PR kode → CI: test, lint, SAST, reviewer agent (model berbeda), AC-coverage report
   └─► G2: auto-merge (low) / human review (med-high)
Merge → GitOps (Argo CD) → Argo Rollouts canary + auto-rollback → G3 untuk high risk
Release agent: release notes; SRE agent: buka issue insiden → kembali ke intake
```

- **Human touchpoints:** notifikasi GitHub/Slack, review 2 PR (spec dan kode), approve environment produksi (GitHub Environments protection rules).
- **Pro:** audit trail gratis (semuanya PR/issue), memakai infrastruktur yang sudah ada, multi-vendor agent lewat Agent HQ, gate merge/deploy native.
- **Kontra:** GitHub Actions bukan durable workflow engine, jadi menunggu manusia berhari-hari dan retry kompleks agak canggung; permukaan prompt injection di Actions besar (harus disiplin label-gating dan izin token); lock-in GitHub.
- **Cocok untuk:** sebagian besar tim produk yang sudah di GitHub. **Ini rekomendasi MVP.**

### Blueprint C: Temporal sebagai control plane + agent sebagai activity

```
Slack/Telegram bot ◄──signals/queries──► Temporal Workflow "FeatureLifecycle"
  states: INTAKE → GROOMING → SPEC_REVIEW(G1) → BUILD(fan-out per task) → VERIFY → MERGE(G2) → DEPLOY(G3/canary) → DONE
  activities: Claude Agent SDK / OpenHands / Codex di sandbox ephemeral, Git ops, CI trigger, Argo API
  human: ask_human = wait_condition(signal, timeout) → default/eskalasi
  durable timers, retry policy, budget per workflow, audit dari event history
Repo tetap source of truth artefak; tracker disinkronkan oleh activity
```

- **Pro:** paling robust (crash-safe, menunggu berhari-hari tanpa biaya compute, retry deterministik, audit lengkap), vendor-neutral, cocok untuk multi-repo dan volume tinggi, dan human-in-the-loop jadi "async API" kelas satu.
- **Kontra:** effort engineering paling besar (harus menulis workflow, UI approval, integrasi); butuh tim platform.
- **Cocok untuk:** organisasi menengah–besar, regulated, atau ketika Blueprint B sudah mentok.

### Perbandingan singkat

| Kriteria | A: Hermes | B: GitHub-native | C: Temporal |
|---|---|---|---|
| Time-to-MVP | 1–2 minggu | 2–4 minggu | 6–12 minggu |
| UX "jawab dari chat" | ★★★ | ★★ | ★★★ (dibangun sendiri) |
| Auditability | ★★ | ★★★ | ★★★ |
| Durability / long waits | ★★ | ★ | ★★★ |
| Keamanan by default | ★★ (approval fail-closed bagus) | ★★ (rawan injection kalau ceroboh) | ★★★ (kontrol penuh) |
| Lock-in | Rendah | GitHub | Rendah |

**Rekomendasi posisi:** **B sebagai tulang punggung + A sebagai lapisan percakapan** (Hermes membaca dan menulis ke GitHub Issues, bukan menggantikannya). Migrasi orkestrasi ke C saat ada lebih dari ~20 fitur paralel atau butuh SLA/compliance.

---

## 7. Rekomendasi MVP & roadmap

### Stack MVP yang disarankan
- **Tracker & source of truth:** GitHub Issues/Projects (atau Linear dengan sync).
- **Metodologi/artefak:** template GitHub Spec Kit (constitution/spec/plan/tasks), diperkaya persona dan checklist BMAD (PM, Architect, QA) dan state file ala AWS AI-DLC.
- **Coding agent:** Claude Code (headless + `claude-code-action@v1`, subagents, hooks) sebagai default; Codex/Copilot cloud agent sebagai pembanding via Agent HQ; reviewer agent memakai model berbeda.
- **Front door chat:** Hermes Agent (Slack/Telegram) dengan profile intake + PM, `approvals.mode: smart`, backend Docker/sandbox, token GitHub fine-grained read + comment saja.
- **CI/CD:** GitHub Actions (test, lint, SAST, secret scan, AC-coverage), preview env, Argo CD + Argo Rollouts canary dengan AnalysisTemplate Prometheus.
- **Observability & cost:** log tool call via hooks, dashboard biaya per fitur, `--max-turns` dan budget.

### Roadmap bertahap

| Fase | Durasi indikatif | Scope | Gate manusia | Exit criteria |
|---|---|---|---|---|
| **0. Fondasi** | 1–2 minggu | `AGENTS.md`, test suite andal, CI hijau stabil, sandbox, token least-privilege, label-gating | n/a | CI < 15 menit, flaky test < 2% |
| **1. Dev + Test agentic** | 3–6 minggu | Issue (sudah ditulis manusia) → PR otonom + reviewer agent + AC report | G2 untuk semua PR | ≥ 50% PR agent di-merge tanpa edit manual besar |
| **2. Grooming + PRD agentic** | 4–6 minggu | Hermes intake → clarify → spec/plan/tasks → taskstoissues | G1 + G2 | Rata-rata ≤ 1 putaran pertanyaan per fitur; spec di-approve tanpa rewrite besar ≥ 70% |
| **3. Deploy otonom (low risk)** | 4–8 minggu | Risk tiering otomatis, auto-merge low tier, canary + auto-rollback, release notes | G1 + G2 (med/high) + G3 (high) | Change failure rate tidak naik dibanding baseline; rollback otomatis teruji |
| **4. Closed loop ops** | lanjutan | SRE agent membuka issue dari alert, regresi kembali ke intake, cron laporan mingguan | Sama | MTTR turun, insiden berulang terdeteksi |

### Metrik keberhasilan
- **Lead time** request → produksi (median, p90).
- **Menit manusia per fitur** (menjawab + review); ini target utama visi "human hanya review & jawab".
- **Jumlah pertanyaan per request** dan **% asumsi default yang ternyata salah**.
- **% PR agent merged tanpa modifikasi manusia** dan **rework rate**.
- **Change failure rate, rollback rate, escaped defects** (metrik DORA), untuk menjaga agar stabilitas tidak tergerus seperti yang diperingatkan DORA 2025.
- **Biaya token per PR merged / per fitur**.

---

## 8. Pertanyaan terbuka untuk mematangkan ide

1. **Skala & konteks tim:** berapa engineer/PM? Ini produk sendiri atau software house dengan banyak klien/repo?
2. **Stack & repo:** monorepo atau multi-repo? Bahasa/framework? Seberapa bagus test coverage sekarang? (Tanpa test yang andal, fully agentic hanya mempercepat bug.)
3. **Tooling yang sudah ada:** GitHub/GitLab/Bitbucket? Jira/Linear? Slack/Telegram/WhatsApp? CI apa? Kubernetes atau PaaS?
4. **Profil risiko deploy:** ada data finansial/kesehatan/PII? Butuh compliance (ISO, SOC2, OJK)? Apa definisi "high risk" di domainmu?
5. **Siapa approver:** satu orang (kamu) atau beberapa? Berapa SLA jawaban yang realistis (jam/hari)?
6. **Model & data residency:** boleh kode keluar ke API vendor (Anthropic/OpenAI), atau harus self-host/open-weight?
7. **Budget:** plafon biaya token per bulan / per fitur? Lebih memilih seat-based (Devin/Factory/Copilot) atau pay-per-token?
8. **Definisi "request":** siapa yang boleh mengirim request (internal saja atau user/klien eksternal)? Ini sangat menentukan desain keamanan intake.
9. **Toleransi otonomi:** apakah auto-merge untuk tier rendah dapat diterima, atau semua PR wajib dilihat manusia (seperti Stripe)?
10. **Greenfield vs brownfield:** untuk brownfield, perlu tahap reverse-engineering/codebase knowledge (AI-DLC punya stage khusus untuk ini).

---

## Caveats

- **Banyak sumber 2026 adalah blog sekunder atau situs fan.** Untuk Hermes Agent, beberapa situs (hermes-agent.org, hermesagents.net, hermes-ai.net) secara eksplisit tidak berafiliasi dengan Nous Research. Fakta inti di laporan ini diambil dari README/docs resmi. Beberapa default Hermes berubah sepanjang 2026 (approval mode, timeout, batas subagent), dan detail memory/skills sebagian berasal dari sumber sekunder, jadi verifikasi di docs resmi sebelum implementasi. Dukungan ACP client (Hermes menyetir Claude Code/Codex via ACP) belum terkonfirmasi merged.
- **Klaim produktivitas vendor** (AWS 10–15x, Wipro 3 bulan → 20 jam) belum diverifikasi independen. Data independen (METR) masih lemah dan berubah arah.
- **Leaderboard benchmark Desember 2026 saling bertentangan** antar agregator; jangan memilih tool berdasarkan satu angka.
- **Lanskap bergerak sangat cepat:** nama produk berganti (misalnya Copilot coding agent → "Copilot cloud agent" sejak 1 April 2026; Claude Code SDK → Claude Agent SDK), dan fitur keamanan terus ditambal. Re-evaluasi tiap kuartal.
- **"Fully agentic" ≠ tanpa tanggung jawab manusia.** Bahkan implementasi paling agresif (Stripe) tetap me-review setiap PR. Desain di atas meminimalkan *waktu* manusia, bukan *akuntabilitas* manusia.