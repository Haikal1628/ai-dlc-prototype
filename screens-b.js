// State turunan #217 (dipakai semua layar) + layar 04–07, 16, 19
// Tahap 'design' = setelah klarifikasi dijawab: Analyst Agent menyelesaikan spec.md, Design Agent menulis plan.md + tasks.md; BARU setelah itu G1 menyetujui spec + rencana sekaligus (§3.1 dokumen riset).
const STG217 = {
  validate: ['Running', 'running', 'Validasi · INTAKE'],
  clarify: ['Needs input', 'needs', 'Grooming · klarifikasi'],
  design: ['Running', 'running', 'Design · spec + plan + tasks'],
  get g1() { return S.specVer === 2 ? ['Blocked / butuh input', 'blocked', 'Blocked / butuh input · revisi G1 diminta'] : ['Approval required', 'approval', 'Setujui spec + rencana · G1']; },
  build: ['Running', 'running', 'Build'],
  verify: ['Running', 'running', 'Verify · QA berjalan'],
  rework: ['Running', 'running', 'Verify · rework otomatis'],
  replan: ['Running', 'running', 'Replan · rencana disusun ulang · maks 1×'],
  g2: ['Approval required', 'approval', 'Merge · G2'],
  reworkPr: ['Running', 'running', 'Build · rework dari G2'],
  g3: ['Approval required', 'approval', 'Rilis · G3'],
  canary: ['Running', 'running', 'Deploy · canary 5%'],
  healthy: ['Delivered', 'delivered', 'Selesai · DONE'],
  rollback: ['Blocked', 'blocked', 'Deploy · di-rollback → INTAKE'],
  rejected: ['Rejected', 'blocked', 'Ditolak di gate · menunggu keputusan'],
};
const UPD217 = { validate: '12 Des 10:16', clarify: '13 Des 16:20', design: '14 Des 09:02', get g1() { return S.replanG1 ? '14 Des 11:55' : '14 Des 09:08'; }, build: '14 Des 10:40', verify: '14 Des 11:20', get rework() { return S.reworkN === 2 ? '14 Des 11:47' : '14 Des 11:31'; }, replan: '14 Des 11:52', g2: '14 Des 12:05', reworkPr: '14 Des 12:30', g3: '14 Des 13:10', canary: '14 Des 13:31', healthy: '15 Des 13:31', rollback: '14 Des 18:41', get rejected() { return S.rejectGate === 'g2' ? '14 Des 12:06' : S.rejectGate === 'g3' ? '14 Des 13:12' : '14 Des 09:12'; } };
// Nama macro state di roadmap (jangan disamarkan dengan nama lain)
const STATE217 = () => ({ validate: 'INTAKE', clarify: 'GROOMING', design: 'GROOMING', g1: 'SPEC_REVIEW', build: 'BUILD', verify: 'VERIFY', rework: 'VERIFY', replan: 'GROOMING', g2: 'MERGE', reworkPr: 'BUILD', g3: 'DEPLOY', canary: 'DEPLOY', healthy: 'DONE', rollback: 'INTAKE', rejected: 'REJECTED' })[S.st217];
const ST217PILL = () => { const s = STG217[S.st217]; return pill(s[0], s[1], true); };
// "Tindakan berikutnya" untuk initiator: [kind, teks, label tombol, tujuan]
const next217 = () => ({
  validate: ['info', 'Validation Agent memeriksa kelengkapan request, konteks repo, dan risiko — read-only. Bila ada gap blocking, run berhenti di sini.', 'Lihat validasi', 'validate'],
  clarify: ['needs', 'Analyst Agent mengajukan 4 pertanyaan (1 blocking, 3 non-blocking) lengkap dengan rekomendasinya. Jawab sebelum Senin 14 Des 16:20; yang non-blocking memakai default aman dan asumsinya dicatat di <code>questions.md</code>.', 'Jawab sekarang', 'clarify'],
  design: ['info', `Jawaban Anda sudah dipakai di Spec v${S.specVer}. Analyst Agent menyelesaikan spec.md dan Design Agent menyusun plan.md + tasks.md — keduanya diajukan bersama ke G1 (Rina).`, 'Lihat progres', 'detail'],
  g1: ['info', S.replanG1 ? `Rencana baru (plan v2) setelah replan 1/1 + Spec v${S.specVer} menunggu G1 ulang (Rina) — build baru belum dimulai sebelum rencana baru disetujui.` : `Spec v${S.specVer} + rencana implementasi (plan + tasks) menunggu G1 (Rina) — build belum dimulai sebelum keduanya disetujui.`, 'Lihat #217', 'detail'],
  build: ['info', 'Spec + rencana disetujui Rina (G1). Coding Agent mengerjakan U-01..U-04 — test ditulis lebih dulu dari AC.', 'Lihat run graph', 'detail'],
  verify: ['info', 'Implementasi selesai. Reviewer independen (model berbeda) dan QA Agent memverifikasi tiap AC di preview env.', 'Lihat run graph', 'detail'],
  rework: ['info', S.reworkN === 2 ? 'TC-10 gagal lagi setelah perbaikan 1/2. Perbaikan otomatis 2/2 (terakhir) dikerahkan ke unit terdampak; lewat ini → replan 1× oleh Design Agent.' : 'TC-10 gagal. Perbaikan otomatis 1/2 dikerahkan ke unit terdampak; QA menjalankan ulang test yang dilindungi.', 'Lihat run graph', 'detail'],
  replan: ['info', 'Rework 2× gagal di TC-10. Design Agent menyusun ulang <code>plan.md</code> + <code>tasks.md</code> (replan 1 dari 1) — bukan mengulang perbaikan yang sama. Setelah selesai, G1 diulang untuk rencana baru; tidak ada build sebelum disetujui.', 'Lihat run graph', 'detail'],
  g2: ['info', `QA selesai: E2E 24/24 (Playwright · preview env). Menunggu persetujuan merge (G2) dari Rina (${H.ROLE.Rina}).`, 'Lihat #217', 'detail'],
  reworkPr: ['info', 'Rina minta rework di G2. Coding Agent memperbaiki unit terdampak; PR v2 butuh approval G2 baru.', 'Lihat rework', 'changes'],
  g3: ['info', 'Merge disetujui Rina (G2). Staging lolos. Menunggu persetujuan rilis (G3) dari Rina.', 'Lihat #217', 'detail'],
  canary: ['info', 'Rilis disetujui Rina (G3). Canary 5% berjalan; SRE / Monitor Agent membaca metriknya dan auto-rollback aktif bila error > 2%.', 'Pantau rilis', 'release'],
  healthy: ['delivered', 'Canary dinilai sehat → 25% → 100%. Selesai · DONE. Monitoring tetap berjalan.', 'Lihat Deliverables', 'deliv'],
  rejected: ['blocked', `Request ditolak di ${S.rejectGate === 'g1' ? 'G1 (spec + rencana)' : S.rejectGate === 'g2' ? 'G2 (merge)' : 'G3 (rilis)'} oleh Rina. Semua agent berhenti — tidak ada build, merge, atau rilis lebih lanjut. Anda diminta memutuskan: ajukan ulang (scope berubah → validasi ulang) atau tutup request.`, 'Putuskan', 'detail'],
  rollback: ['blocked', 'Canary dinilai tidak sehat → auto-rollback dijalankan pipeline ke artefak sebelumnya. Issue insiden #220 dibuka otomatis dan masuk INTAKE.', 'Lihat rilis', 'release'],
}[S.st217]);
const NEXTCLS = { clarify: 'amber', design: 'soft', replan: 'amber', rollback: 'red', healthy: 'green', rejected: 'red' };

// Run graph: 13 node; huruf status di NS217: d selesai, r berjalan, x perbaikan, a butuh persetujuan, q antre, f gagal
// Urutan node: Request · Validasi · Grooming · Design & kontrak (spec final + plan + tasks) · G1 · Frontend · Backend · QA & reviewer · G2 · Staging · G3 · Canary · Monitoring (SRE agent)
const NS217 = () => ({
  validate: 'drqqqqqqqqqqq', clarify: 'ddrqqqqqqqqqq', design: 'dddrqqqqqqqqq', g1: S.replanG1 ? 'ddddaxxfqqqqq' : 'ddddaqqqqqqqq', build: 'dddddrrqqqqqq', verify: 'dddddddrqqqqq', rework: 'ddddddxfqqqqq', replan: 'dddrqxxfqqqqq', g2: 'ddddddddaqqqq', reworkPr: 'ddddddxrqqqqq', g3: 'ddddddddddaqq', canary: 'dddddddddddrq', healthy: 'ddddddddddddr', rollback: 'dddddddddddfr',
  rejected: (S.rejectGate === 'g1' ? 'ddddfqqqqqqqqq' : S.rejectGate === 'g2' ? 'ddddddddfqqqq' : 'dddddddddddfq'),
})[S.st217].split('');
const NODES217 = () => [
  ['Request', 'Issue #217', 'label agent-ok'], ['Validasi', 'Validation run', 'read-only'], ['Grooming', 'Analyst Agent', '4 pertanyaan · 1 blocking'], ['Design & kontrak', 'Design Agent', 'plan.md · tasks.md · U-01..U-04'],
  ['Setujui spec + rencana · G1', `Spec v${S.specVer}`, `plan + tasks · ${specHash()}`, 'gate'], ['Frontend agent', 'U-01 · U-03', 'test ditulis dulu'], ['Backend agent', 'U-02 · U-04', 'test ditulis dulu'], ['QA & reviewer independen', 'TC-01..TC-24', 'model berbeda'], ['Setujui merge · G2', `PR ${prNo()}`, commit(), 'gate'],
  ['Staging pipeline', 'Smoke test', 'artefak ditandatangani'], ['Setujui rilis · G3', 'Canary 5%', 'flag biometric_login', 'gate'], ['Canary rollout', '5% → 25% → 100%', 'auto-rollback siaga'], ['Monitoring', 'SRE / Monitor Agent', 'baca metrik · nilai sehat / tidak'],
];
const EXTRA217 = () => ({
  validate: { 1: 'Parsing ✓ · konteks repo ✓ · risiko: berjalan' },
  clarify: { 2: 'menunggu 1 jawaban blocking' },
  design: { 2: 'spec.md diselesaikan', 3: 'menyusun plan + tasks · U-01..U-04' },
  build: { 5: 'mengerjakan enrollment & sesi', 6: 'mengerjakan fallback PIN' },
  verify: { 7: 'unit 61/61 ✓ · E2E berjalan' },
  get rework() { return { 6: `perbaikan otomatis ${S.reworkN}/2 · hanya U-02`, 7: 'TC-10 gagal' }; },
  replan: { 3: 'replan 1/1 · plan v2 · kontrak U-02 diperbaiki', 7: 'TC-10 gagal 2×' },
  get g1() { return S.replanG1 ? { 3: 'replan 1/1 · plan v2', 4: 'G1 diulang', 7: 'TC-10 gagal 2×' } : {}; },
  reworkPr: { 6: 'rework dari G2 · logging PIN', 7: 'protected checks diulang' },
  g2: { 7: 'E2E 24/24 ✓ · evidence R05–R08' },
  canary: { 12: 'membaca metrik · menilai sehat / tidak' },
  healthy: { 12: 'sehat 24 jam · laporan canary R11' },
  rollback: { 11: 'error 3,8% > 2% → di-rollback', 12: 'tidak sehat → rollback oleh pipeline · issue #220' },
  rejected: { [S.rejectGate === 'g1' ? 4 : S.rejectGate === 'g2' ? 8 : 10]: 'ditolak approver · agent berhenti' },
}[S.st217] || {});
const DONE217 = () => NS217().filter(s => s === 'd').length;
const RG_KIND = { d: ['done', 'Selesai', 'delivered', false], r: ['run', 'Berjalan', 'running', true], x: ['run rework', 'Perbaikan otomatis', 'needs', true], a: ['run', 'Tunggu persetujuan', 'approval', true], q: ['q', 'Antre', 'neutral', false], f: ['fail', 'Gagal', 'blocked', true] };
const RG_LEGEND = () => `<div class="row" style="gap:10px">${pill('Selesai', 'delivered')}${pill('Berjalan', 'running', true)}${pill('Tunggu persetujuan', 'approval', true)}${pill('Antre', 'neutral')}${pill('Gagal', 'blocked', true)}<span class="small">Node kuning = gate manusia: agent hanya menyiapkan, tidak menyetujui.</span></div>`;
// nodes: [label, judul, keterangan, 'gate'?] per 13 node, tersusun 3 kolom fase; tiap kolom dibaca atas → bawah
// sel (opsional): index node terpilih → node jadi bisa diklik (data-node) untuk panel Detail eksekusi
const runGraph = (nodes, states, extra = {}, sel = null, parLabel = 'paralel · dua agent bersamaan') => {
  const nd = i => { const n = nodes[i], k = RG_KIND[states[i]]; return `<div class="nd ${k[0]} ${n[3] || ''} ${i === sel ? 'sel' : ''}" ${sel === null ? '' : `data-node="${i}" title="Klik untuk detail eksekusi"`}><span class="num">${i + 1}</span><div class="nt"><span class="eyebrow">${n[0]}</span><b>${n[1]}</b>${extra[i] ? `<span class="small">${extra[i]}</span>` : n[2] ? `<span class="small">${n[2]}</span>` : ''}</div>${pill(k[1], k[2], k[3])}</div>`; };
  const col = (h, sub, cells) => `<div class="rgc"><div class="rgh"><b>${h}</b><span class="small">${sub}</span></div><div class="flow">${cells.join('')}</div></div>`;
  return `<div class="rg">${col('1 · Intake → G1', 'request jadi issue · validasi · klarifikasi · spec + plan + tasks · disetujui G1', [nd(0), nd(1), nd(2), nd(3), nd(4)])}${col('2 · Build → G2', 'spec + rencana jadi kode · diverifikasi · merge disetujui', [nd(5), `<div class="par"><span class="eyebrow">${parLabel}</span>${nd(6)}${nd(7)}</div>`, nd(8), nd(9)])}${col('3 · Deploy → Done', 'rilis disetujui · canary · SRE agent menilai', [10, 11, 12].filter(i => i < nodes.length).map(nd))}</div>`;
};

// Stepper 6-langkah lama (STEPS/STEP217/STEPSTATE217) sudah dihapus dari file ini — semua layar di sini memakai H.progress().

// Status bar run graph: 4 kolom, semuanya turunan dari S.st217 (tidak ada angka tetap)
const HUMAN217 = () => ({ clarify: ['Jawab klarifikasi', 'Dimas · 1 pertanyaan blocking'], design: ['Belum ada · G1 menyusul', 'Agent menyiapkan spec + plan + tasks untuk Rina'], g1: ['Setujui spec + rencana', 'Rina · G1 · spec + plan + tasks'], g2: ['Setujui merge', 'Rina · G2 · tim kecil'], g3: ['Setujui rilis', 'Rina · G3 · canary 5%'], rollback: ['Insiden #220 → INTAKE', 'Dibuka otomatis · Dimas & Rina diberi tahu'], rejected: ['Putuskan langkah #217', 'Dimas · initiator · ajukan ulang / tutup'] }[S.st217] || [S.st217 === 'healthy' ? 'Tidak ada · DONE' : 'Tidak ada', 'Agent bekerja sendiri · manusia diberi tahu']);
const SBAR217 = () => { const h = HUMAN217(); return `<div class="sbar">
  <span><span class="eyebrow">Alur</span>Fully agentic · High risk · 3 gate manusia (G1 · G2 · G3)</span>
  <span><span class="eyebrow">Progres</span><b>${DONE217()} / ${NODES217().length} node</b> · tahap ${STG217[S.st217][2]} · state <code>${STATE217()}</code></span>
  <span><span class="eyebrow">Aksi manusia</span><b>${h[0]}</b> · ${h[1]}</span>
  <span><span class="eyebrow">Workspace</span>${past('build') ? `Isolated · PR ${prNo()} · <code>agent/217</code> · sandbox tanpa secret production` : 'Belum dibuat · dibuat saat BUILD dimulai'}</span>
</div>`; };

// Detail eksekusi per node. acts: [tahap, waktu, teks] — baris tampil bila past(tahap). demo hanya muncul untuk node yang sedang aktif.
// [nama, warna, peran, jenis ev (AI/H/Sys), input, bukti, acts, langkah berikutnya, demo]
// Bukti memakai chip H.evid(): ID hanya R01–R11 sesuai H.EVID (daftar resmi), jangan dipakai untuk bukti lain.
const NDET217 = () => [
  ['Dimas', 'teal', 'Initiator · manusia', 'H', 'Deskripsi request + lampiran PRD (<code>draft/PRD-login.pdf</code>)', '<code>request.md</code> · issue <code>#217</code> · label <code>agent-ok</code>', [['validate', '12 Des 10:02', 'Issue dibuka di repo <code>mobile-app</code>'], ['validate', '12 Des 10:15', 'Rina (maintainer) memberi label <code>agent-ok</code> — izin untuk agent']], 'Validation Agent memeriksa kelengkapan & risiko (read-only)', null],
  ['Validation Agent', 'navy', 'Agent · read-only', 'AI', '<code>request.md</code> + konteks repo', '<code>validation.md</code> · <code>risk:high</code>', [['validate', '12 Des 10:16', 'Parsing ✓ · konteks repo ✓ · menilai risiko'], ['clarify', '12 Des 10:20', 'Selesai · menyentuh <code>auth/</code> → High · tidak ada gap blocking']], 'Analyst Agent grooming & pertanyaan klarifikasi', () => S.st217 === 'validate' ? btn('Jalankan validasi (simulasi)', 'primary', null, 'validated') : ''],
  ['Analyst Agent', 'navy', 'Agent · menulis spec', 'AI', '<code>validation.md</code>', '<code>questions.md</code> · draft <code>spec.md</code>', [['clarify', '13 Des 16:20', '4 pertanyaan (1 blocking, 3 non-blocking) + rekomendasi'], ['design', '14 Des 09:00', 'Jawaban Dimas diterima · AC final · <code>spec.md</code> diselesaikan'], ['g1', S.specVer === 2 ? '14 Des 09:08' : '14 Des 09:02', `Spec v${S.specVer} diajukan ke G1 bersama plan + tasks dari Design Agent`]], 'Design Agent menyusun plan.md + tasks.md dari spec draft', () => S.st217 === 'clarify' ? btn('Jawab klarifikasi', 'primary', 'clarify') : ''],
  ['Design Agent', 'navy', 'Agent · perencana', 'AI', `Spec v${S.specVer} (draft dari klarifikasi)`, `${evid('R02', true)} · <code>plan.md</code> · <code>tasks.md</code>`, [['design', '14 Des 09:02', '4 unit (U-01..U-04) · kontrak antar unit disepakati · test-first']], 'Approver G1 (Rina) menyetujui spec + plan + tasks — bukan agent', () => S.st217 === 'design' ? btn('Lanjutkan (simulasi)', 'primary', null, 'next') : ''],
  ['Rina', 'blue', 'Approver G1 · manusia', 'H', `Spec v${S.specVer} · <code>spec:${specHash()}</code> + <code>plan.md</code> + <code>tasks.md</code>`, `${evid('R01', true)} · ${evid('R02', true)}${S.specVer === 2 ? ' · v1 tidak disetujui (09:03), v2 diajukan (09:07)' : ''}`, [['g1', '14 Des 09:02', `Spec v${S.specVer} + plan + tasks menunggu keputusan`], ['build', '14 Des 09:10', `Disetujui Rina · hash <code>spec:${specHash()}</code> tercatat · plan + tasks ikut disetujui`]], past('build') ? 'Coding Agent per unit — Frontend & Backend paralel' : 'Keputusan G1: setujui / minta perubahan', () => S.st217 === 'g1' ? btn('Buka G1 (sebagai Rina)', 'primary', 'g1') : ''],
  ['Coding Agent · Frontend', 'navy', 'Agent · U-01 U-03', 'AI', 'U-01 · U-03 + AC-01 · AC-03', `${evid('R03', true)} · ${evid('R04', true)} · ${evid('R08', true)} · <code>__tests__/biometric.spec.ts</code>`, [['build', '14 Des 10:40', 'Mulai · test TC-01..TC-08 & TC-15..TC-19 ditulis lebih dulu'], ['verify', '14 Des 11:05', 'Selesai · unit test lolos · menunggu reviewer independen']], 'Reviewer independen (model berbeda) memeriksa diff', () => S.st217 === 'build' ? btn('Lanjutkan eksekusi (simulasi)', 'primary', null, 'next') : ''],
  ['Coding Agent · Backend', 'navy', 'Agent · U-02 U-04', 'AI', 'U-02 · U-04 + AC-02 · AC-04', `${evid('R03', true)} · ${evid('R04', true)} · ${evid('R08', true)} · <code>auth/pin-fallback.ts</code>`, [['build', '14 Des 10:40', 'Mulai · test TC-09..TC-14 & TC-20..TC-24 ditulis lebih dulu'], ['rework', '14 Des 11:31', 'TC-10 gagal → perbaikan otomatis 1 dari 2 · hanya U-02 · file test dikunci'], ['g2', '14 Des 11:35', 'Perbaikan lolos saat diulang'], ['reworkPr', '14 Des 12:30', 'Rework dari G2: hapus fragment PIN dari logging · hanya U-02']], 'QA Agent menjalankan protected checks', () => S.st217 === 'reworkPr' ? btn('Selesaikan rework (simulasi)', 'primary', null, 'reworkDone') : ''],
  ['Reviewer + QA Agent', 'navy', 'Agent · model berbeda dari coder', 'AI', `PR ${prNo()} · diff vs AC`, `${evid('R05', true)} · ${evid('R06', true)} · ${evid('R07', true)} · ${evid('R08', true)} · <code>test-report.md</code>`, [['verify', '14 Des 11:20', 'Reviewer: 2 komentar minor diperbaiki · test tidak diubah'], ['verify', '14 Des 11:25', 'QA: E2E Playwright TC-01..TC-24 di preview env'], ['rework', '14 Des 11:31', 'TC-10 gagal'], ['g2', `14 Des 12:05`, `E2E 24/24 ✓ · evidence ${evid('R05')}–${evid('R08')} terdaftar`], ['reworkPr', '14 Des 12:50', 'Protected checks diulang: unit 61/61 · E2E 24/24']], 'Approver G2 (Rina · bukan initiator) memutuskan merge', () => (S.st217 === 'verify' || S.st217 === 'rework') ? btn('Lanjutkan eksekusi (simulasi)', 'primary', null, 'next') : ''],
  ['Rina', 'blue', 'Approver G2 · manusia · bukan initiator', 'H', `PR ${prNo()} · commit <code>${commit()}</code>`, `${evid('R09', true)} · terikat commit`, [['g2', '14 Des 12:05', `PR ${prNo()} menunggu keputusan G2 — Rina, bukan initiator; reviewer agent independen ✓`], ['g3', '14 Des 13:00', `Merge disetujui · commit <code>${commit()}</code>`]], past('g3') ? 'Staging pipeline' : 'Keputusan G2: setujui merge / minta rework', () => S.st217 === 'g2' ? btn('Buka G2 (sebagai Rina)', 'primary', 'g2') : ''],
  ['Staging pipeline', 'navy', 'Sistem · CI/GitOps', 'Sys', '<code>main</code> setelah merge', 'Artefak <code>sha256:7be1…c90d</code> ditandatangani', [['g3', '14 Des 13:10', 'Build + smoke test ✓ · staging lolos']], 'Approver G3 (Rina) menyetujui rilis canary', null],
  ['Rina', 'blue', 'Approver G3 · manusia · keputusan terpisah dari G2', 'H', 'Digest rilis + rencana canary', evid('R10', true), [['g3', '14 Des 13:10', 'Menunggu keputusan rilis'], ['canary', '14 Des 13:30', 'Rilis canary 5% disetujui']], past('canary') ? 'Release Agent memicu canary lewat GitOps' : 'Keputusan G3: setujui rilis / tunda', () => S.st217 === 'g3' ? btn('Buka G3 (sebagai Rina)', 'primary', 'g3') : ''],
  ['Release Agent', 'navy', 'Agent · GitOps saja', 'AI', 'Digest <code>sha256:7be1…c90d</code> · flag <code>biometric_login</code>', '<code>release.md</code>', [['canary', '14 Des 13:31', 'Canary 5% aktif · auto-rollback siaga (error > 2% / crash > 1%)'], ['healthy', '15 Des 13:31', 'SRE agent menilai sehat 24 jam → promosi 25% → 100% dijalankan pipeline · DONE'], ['rollback', '14 Des 18:41', 'SRE agent menilai tidak sehat (error 3,8%) → pipeline menjalankan auto-rollback ke digest sebelumnya']], S.st217 === 'canary' ? 'SRE / Monitor Agent membaca metrik canary' : S.st217 === 'rollback' ? 'Insiden #220 → INTAKE (request baru)' : 'Monitoring berjalan terus', () => S.st217 === 'canary' ? btn('Simulasikan: sehat 24 jam', 'primary', null, 'healthy') + btn('Simulasikan: gagal → rollback', 'secondary', null, 'rollback') : ''],
  ['SRE / Monitor Agent', 'navy', 'Agent · baca metrik canary', 'AI', 'Metrik canary · login success rate · fallback PIN rate · error rate', `${evid('R11', true)} · <code>release.md</code>`, [['canary', '14 Des 13:31', 'Membaca metrik selama canary · menilai sehat / tidak'], ['healthy', '15 Des 13:31', 'Dinilai sehat 24 jam · laporan canary terdaftar · promosi dijalankan pipeline'], ['rollback', '14 Des 18:41', 'Dinilai tidak sehat · auto-rollback dijalankan pipeline · issue insiden <code>#220</code> dibuka otomatis']], S.st217 === 'healthy' ? 'Selesai · bukti lengkap di Deliverables & Traceability' : 'Selesai bila canary dinilai sehat', () => S.st217 === 'healthy' ? btn('Lihat Deliverables', 'primary', 'deliv') : ''],
];
// Node aktif = node berjalan/perbaikan/menunggu persetujuan/gagal pertama; bila tidak ada → node terakhir
const curNode217 = () => { const i = NS217().findIndex(c => 'rxaf'.includes(c)); return i < 0 ? NODES217().length - 1 : i; };
const EXEC217 = () => {
  const i = S.selNode == null ? curNode217() : S.selNode, n = NODES217()[i], k = RG_KIND[NS217()[i]], d = NDET217()[i];
  const acts = d[6].filter(a => past(a[0]));
  const demo = d[8] ? d[8]() : '';
  return `<section class="card" id="exec">
    <header><div><h3>Detail eksekusi · node ${i + 1} — ${n[1]}</h3><p class="sub" style="font-size:13px">${n[0]}${n[3] === 'gate' ? ' · gate manusia — agent hanya menyiapkan, tidak menyetujui' : ''}</p></div><div class="row">${pill(k[1], k[2], k[3])}</div></header>
    <div class="grid g2">
      <div class="stack" style="gap:12px">
        ${kv([['Dikerjakan oleh', `<span class="row" style="gap:8px">${av(d[0], d[1], 'sm')}<b style="font-weight:500">${d[0]}</b><span class="small">${d[2]}</span></span>`], ['Input', d[4]], ['Bukti / artefak', d[5]], ['Langkah berikutnya', d[7]]])}
        ${demo ? card('Demo langkah ini', `<div class="row">${demo}</div><span class="small">Eksekusi disimulasikan — tidak ada aksi nyata. Di produk nyata langkah ini berjalan sendiri atau menunggu manusia di Inbox.</span>`, { cls: 'soft' }) : ''}
      </div>
      ${card('Aktivitas node', `<div class="tl">${acts.map(a => ev(d[3], a[2], '', a[1])).join('') || '<span class="small">Belum ada aktivitas — node masih antre.</span>'}</div>`, { cls: 'soft' })}
    </div>
  </section>`;
};

// Rantai kejadian build pertama → rework 2× gagal → replan (dipakai ulang saat G1 diulang dan setelahnya)
const TL_REPLAN217 = () => [
  ev('H', 'Rina · Setujui spec + rencana (G1)', `Spec v${S.specVer} + <code>plan.md</code> + <code>tasks.md</code> · hash <code>spec:${specHash()}</code> · ${evid('R01', true)}`, '14 Des 09:10'),
  ev('AI', 'Coding Agent · build', 'Frontend (U-01, U-03) dan Backend (U-02, U-04) paralel — unit independen · test dari AC ditulis lebih dulu', '14 Des 10:40'),
  ev('AI', 'Reviewer Agent · review PR', 'Model berbeda dari Coding Agent · 2 komentar minor selesai · test tidak diubah', '14 Des 11:20'),
  ev('X', 'QA Agent · TC-10 gagal', 'Fallback PIN setelah 3 kali gagal belum memicu kunci sementara (keputusan klarifikasi)', '14 Des 11:31'),
  ev('AI', 'Perbaikan otomatis · retry 1 dari 2', 'Dikerahkan ke Coding Agent · hanya unit terdampak (U-02) · QA menjalankan ulang protected checks', '14 Des 11:35'),
  ev('X', 'QA Agent · TC-10 gagal lagi', 'Perbaikan 1/2 tidak cukup — akar masalahnya di rencana unit U-02, bukan di kode', '14 Des 11:47'),
  ev('AI', 'Perbaikan otomatis · retry 2 dari 2', 'Percobaan terakhir · hanya unit terdampak (U-02) · test tetap dikunci', '14 Des 11:48'),
  ev('X', 'QA Agent · TC-10 gagal 2×', 'Batas rework tercapai — tidak ada percobaan ketiga', '14 Des 11:50'),
  ev('AI', 'Design Agent · replan 1 dari 1', `Menyusun ulang <code>plan.md</code> + <code>tasks.md</code> (plan v2) · kontrak U-02 diperbaiki · hash rencana baru <code>plan:b3a7…e210</code> → G1 diulang · ${evid('R02', true)}`, '14 Des 11:52'),
];
const TL_G1ULANG217 = () => ev('H', 'Rina · setujui rencana baru (G1 diulang)', 'Plan v2 + tasks v2 disetujui ulang · approval sebelumnya tidak berlaku untuk rencana baru · build baru dimulai', '14 Des 11:58');
const TL217 = () => {
  const L = [];
  L.push(ev('H', 'Dimas · request diajukan', 'Issue <code>#217</code> dibuka di repo mobile-app dari deskripsi + lampiran · label <code>feature</code>, <code>risk:high</code>', '12 Des 10:02'));
  L.push(ev('H', 'Rina · label <code>agent-ok</code>', 'Maintainer memberi izin lewat label — tanpa ini agent tidak menyentuh issue', '12 Des 10:15'));
  if (S.st217 === 'validate') { L.push(ev('AI', 'Validation Agent · memvalidasi', 'Parsing request · konteks proyek & repo · requirement & risiko — read-only, belum ada perubahan', '10:16')); return L.join(''); }
  L.push(ev('AI', 'Validation Agent · selesai', 'Kelengkapan ✓ · konteks repo ✓ · risiko: menyentuh <code>auth/</code> → High · tidak ada gap blocking', '12 Des 10:20'));
  L.push(ev('AI', 'Analyst Agent · grooming', 'Risk High · 4 pertanyaan (1 blocking, 3 non-blocking) · rekomendasi: lanjut', '13 Des 16:20'));
  if (S.st217 === 'clarify') { L.push(ev('AI', 'Analyst Agent · menunggu', '1 pertanyaan blocking belum dijawab — spec belum final, tidak ada build', '—')); return L.join(''); }
  L.push(ev('H', 'Dimas · jawab klarifikasi', `Blocking: <b>${(S.answers && S.answers.q3) || 'Kunci sementara 15 menit'}</b> · 3 non-blocking memakai default aman (tercatat di <code>questions.md</code>)`, '14 Des 09:00'));
  if (S.st217 === 'design') { L.push(ev('AI', 'Analyst Agent · spec final', 'spec.md diselesaikan dari jawaban klarifikasi · AC final', '14 Des 09:00')); L.push(ev('AI', 'Design Agent · menyusun rencana', 'plan.md · tasks.md · U-01..U-04 · kontrak antar unit · test-first', '—')); return L.join(''); }
  L.push(ev('AI', 'Design & kontrak', `Design Agent · <code>plan.md</code> · <code>tasks.md</code> · kontrak antar unit disepakati sebelum kode · ${evid('R02', true)}`, '14 Des 09:02'));
  if (S.specVer === 2) { L.push(ev('H', 'Rina · minta perubahan di G1', 'Spec v1 (9f2c…41ab) tidak disetujui: AC untuk perangkat tanpa biometric belum ada', '09:03')); L.push(ev('AI', 'Analyst + Design Agent · spec v2 & rencana v2', `Hanya bagian terdampak diubah · hash baru <code>spec:${specHash()}</code> · plan + tasks disesuaikan · approval v1 tidak berlaku`, '09:07')); }
  if (S.st217 === 'rejected' && S.rejectGate === 'g1') { L.push(ev('H', 'Rina · menolak di G1', `Spec v${S.specVer} + rencana ditolak · ${S.reason.g1 ? `alasan: “${S.reason.g1}”` : 'alasan tercatat di issue'} · semua agent berhenti · ${evid('R01', true)}`, '14 Des 09:12')); return L.join(''); }
  if (S.st217 === 'g1' && S.replanG1) { L.push(...TL_REPLAN217()); L.push(ev('H', 'Menunggu Rina · G1 diulang (replan 1/1)', `Rencana baru (plan v2) + spec v${S.specVer} · hash <code>spec:${specHash()}</code> · build baru belum dimulai`, '—')); return L.join(''); }
  if (S.st217 === 'g1') { L.push(ev('H', `Menunggu Rina · setujui spec + rencana v${S.specVer} (G1)`, `Gate terkunci · hash <code>spec:${specHash()}</code> · plan + tasks ikut disetujui`, '—')); return L.join(''); }
  L.push(ev('H', 'Rina · Setujui spec + rencana (G1)', `Spec v${S.specVer} + <code>plan.md</code> + <code>tasks.md</code> · hash <code>spec:${specHash()}</code> · ${evid('R01', true)}`, '14 Des 09:10'));
  L.push(ev('AI', 'Coding Agent · build', 'Frontend (U-01, U-03) dan Backend (U-02, U-04) paralel — unit independen · test dari AC ditulis lebih dulu', '14 Des 10:40'));
  if (S.st217 === 'build' || S.st217 === 'reworkPr') {
    if (S.st217 === 'build') { if (S.replan) L.push(...TL_REPLAN217().slice(3), TL_G1ULANG217()); L.push(ev('AI', S.replan ? 'Coding Agent · build ulang berjalan' : 'Coding Agent · berjalan', `PR ${prNo()} dibuka ke <code>main</code> · 4 unit · 2 selesai${S.replan ? ' · hanya U-02 dari rencana baru' : ''}`, '—')); return L.join(''); }
  }
  if (S.st217 !== 'reworkPr') L.push(ev('AI', 'Reviewer Agent · review PR', 'Model berbeda dari Coding Agent · 2 komentar minor selesai · test tidak diubah', '14 Des 11:20'));
  if (S.st217 === 'verify') { if (S.replan) L.push(...TL_REPLAN217().slice(3), TL_G1ULANG217(), ev('AI', 'Coding Agent · build ulang', 'U-02 dikerjakan ulang dari rencana baru · U-01/U-03/U-04 tetap · test-first', '14 Des 12:10')); L.push(ev('AI', 'QA Agent · E2E berjalan', 'Playwright di preview env · TC-01..TC-24', '—')); return L.join(''); }
  if (S.st217 !== 'reworkPr') {
    L.push(ev('X', 'QA Agent · TC-10 gagal', 'Fallback PIN setelah 3 kali gagal belum memicu kunci sementara (keputusan klarifikasi)', '14 Des 11:31'));
    L.push(ev('AI', 'Perbaikan otomatis · retry 1 dari 2', 'Dikerahkan ke Coding Agent · hanya unit terdampak (U-02) · QA menjalankan ulang protected checks', '14 Des 11:35'));
    if (S.st217 === 'rework' && S.reworkN === 1) return L.join('');
    L.push(...TL_REPLAN217().slice(5));
    if (S.st217 === 'rework' || S.st217 === 'replan') return L.join('');
    if (S.replan) {
      L.push(TL_G1ULANG217());
      L.push(ev('AI', 'Coding Agent · build ulang', 'U-02 dikerjakan ulang dari rencana baru · U-01/U-03/U-04 tetap · test-first', '14 Des 12:10'));
    }
    L.push(ev('AI', 'QA Agent · verify', `E2E 24/24 (Playwright · preview env) · evidence ${evid('R05')}–${evid('R08')} terdaftar`, S.replan ? '14 Des 12:25' : '14 Des 12:05'));
    if (S.st217 === 'rejected' && S.rejectGate === 'g2') { L.push(ev('H', 'Rina · menolak di G2', `PR ${prNo()} (commit <code>${commit()}</code>) + test report ditolak · ${S.reason.g2 ? `alasan: “${S.reason.g2}”` : 'alasan tercatat di issue'} · semua agent berhenti · ${evid('R09', true)}`, '14 Des 12:06')); return L.join(''); }
    if (S.st217 === 'g2') { L.push(ev('H', 'Menunggu Rina · setujui merge (G2)', `High → G2 wajib, diputuskan bukan pengaju · PR ${prNo()} · commit <code>${commit()}</code>`, '—')); return L.join(''); }
  } else {
    L.push(ev('AI', 'Coding Agent · rework dari G2', 'Memperbaiki logging percobaan PIN (temuan SAST) · hanya unit U-02 · test tidak diubah', '14 Des 12:30'));
    L.push(ev('AI', 'QA Agent · menjalankan ulang protected checks', 'Unit 61/61 · E2E 24/24', '14 Des 12:50'));
    L.push(ev('Sys', `PR v2 ${prNo()} · commit <code>${commit()}</code>`, `Bukti hilir ${evid('R07')}–${evid('R09')} yang lama dibatalkan · butuh approval G2 baru`, '12:52'));
    return L.join('');
  }
  if (S.prVer === 2) {
    L.push(ev('AI', 'QA Agent · verify pertama', `E2E 24/24 · evidence ${evid('R05')}–${evid('R08')} terdaftar`, '14 Des 12:05'));
    L.push(ev('H', 'Rina · minta rework di G2', 'Logging percobaan PIN memuat fragment PIN — harus dihapus', '14 Des 12:20'));
    L.push(ev('AI', 'Coding Agent · rework', 'Hanya unit U-02 · test tidak diubah · QA menjalankan ulang protected checks 24/24', '14 Des 12:50'));
    L.push(ev('Sys', `PR v2 ${prNo()} · commit <code>${commit()}</code>`, 'Bukti hilir lama dibatalkan · approval G2 diulang', '12:52'));
  }
  L.push(ev('H', 'Rina · Setujui merge (G2)', `Merge ke main · commit <code>${commit()}</code>${S.prVer === 2 ? ' (PR v2)' : ''} · reviewer agent independen ✓ · ${evid('R09', true)}`, '14 Des 13:00'));
  L.push(ev('Sys', 'Staging pipeline', 'Build + smoke test ✓ · artefak <code>sha256:7be1…c90d</code> ditandatangani', '14 Des 13:10'));
  if (S.st217 === 'rejected' && S.rejectGate === 'g3') { L.push(ev('H', 'Rina · menolak di G3', `Rilis (digest <code>sha256:7be1…c90d</code>) ditolak · ${S.reason.g3 ? `alasan: “${S.reason.g3}”` : 'alasan tercatat di issue'} · tidak ada canary · semua agent berhenti · ${evid('R10', true)}`, '14 Des 13:12')); return L.join(''); }
  if (S.st217 === 'g3') { L.push(ev('H', 'Menunggu Rina · setujui rilis (G3)', 'High → G3 wajib · canary 5% + auto-rollback', '—')); return L.join(''); }
  L.push(ev('H', 'Rina · Setujui rilis (G3)', `Canary 5% · flag <code>biometric_login</code> · ${evid('R10', true)}`, '14 Des 13:30'));
  if (S.st217 === 'canary') { L.push(ev('AI', 'Canary 5% berjalan · SRE / Monitor Agent membaca metrik', 'Menilai sehat / tidak · auto-rollback siaga (dijalankan pipeline bila dinilai tidak sehat)', 'live')); return L.join(''); }
  if (S.st217 === 'healthy') { L.push(ev('AI', 'SRE / Monitor Agent · dinilai sehat 24 jam', `Laporan canary ${evid('R11', true)} · promosi otomatis 25% → 100% oleh pipeline · DONE · monitoring lanjut`, '15 Des 13:31')); return L.join(''); }
  L.push(ev('X', 'SRE / Monitor Agent · dinilai tidak sehat', 'Error rate 3,8% (ambang 2%) selama 5 menit di kelompok canary', '14 Des 18:35'));
  L.push(ev('Sys', 'Auto-rollback · dijalankan pipeline', `Flag OFF · deploy ulang digest sebelumnya · selesai < 5 menit, tanpa tindakan manusia · ${evid('R11', true)}`, '18:40'));
  L.push(ev('Sys', 'Issue insiden #220 dibuka otomatis', 'Bukti canary dilampirkan · masuk INTAKE sebagai request baru', '18:41'));
  return L.join('');
};

const AG217 = () => ({
  validate: [['AI', 'Validation Agent · validasi #217', 'Membaca request & lampiran sebagai data · read-only', '10:16'], ['AI', 'Analyst Agent · siaga', 'Mulai grooming setelah validasi lolos', '—'], ['Sys', 'Coding · QA · Release Agent', 'Belum aktif — menunggu G1', '—']],
  clarify: [['AI', 'Analyst Agent · grooming #217', 'Menunggu 1 jawaban blocking · 3 non-blocking memakai default', '13 Des 16:20'], ['AI', 'Coding Agent · siaga', 'Tidak mulai sebelum G1', '—'], ['Sys', 'Reminder 24 jam', 'Lalu eskalasi 48 jam ke Approver', '14 Des 16:20']],
  design: [['AI', 'Analyst Agent · spec final', 'spec.md diselesaikan dari jawaban klarifikasi', '09:00'], ['AI', 'Design Agent · plan + tasks', 'U-01..U-04 · kontrak antar unit · test-first', '09:02'], ['H', 'Rina · G1', 'Menyetujui spec + rencana begitu siap', '—']],
  g1: [['AI', 'Analyst + Design Agent · selesai', `Spec v${S.specVer} + ${S.replanG1 ? 'plan v2 (replan 1/1) disiapkan ulang' : 'plan + tasks disiapkan'}`, S.replanG1 ? '11:55' : S.specVer === 2 ? '09:07' : '09:02'], ['H', 'Rina · G1', 'Menyetujui / minta perubahan', '—'], ['AI', 'Coding Agent · siaga', 'Mulai setelah G1 disetujui', '—']],
  build: [['AI', 'Coding Agent · build #217', 'Frontend U-01/U-03 & Backend U-02/U-04 paralel · test ditulis dulu', '10:40'], ['AI', 'Reviewer Agent · siaga', 'Model berbeda · mulai saat PR dibuka', '—'], ['AI', 'QA Agent · siaga', 'E2E di preview env', '—']],
  verify: [['AI', 'QA Agent · verify #217', 'E2E TC-01..TC-24 di preview env', '11:20'], ['AI', 'Reviewer Agent · review PR', 'Model berbeda dari Coding Agent · 2 komentar minor selesai', '11:22'], ['Sys', 'Protected checks', 'File test dikunci (hook + CODEOWNERS)', '—']],
  get rework() { return [['AI', `Coding Agent · perbaikan ${S.reworkN}/2`, S.reworkN === 2 ? 'Hanya unit terdampak (U-02) · percobaan terakhir sebelum replan' : 'Hanya unit terdampak (U-02) · test tidak diubah', S.reworkN === 2 ? '11:48' : '11:35'], ['AI', 'QA Agent · menunggu', 'Menjalankan ulang protected checks setelah perbaikan', '—'], ['Sys', 'Batas retry', '2 kali per kegagalan · lewat itu → replan 1× (Design Agent)', '—']]; },
  replan: [['AI', 'Design Agent · replan 1/1', 'Menyusun ulang plan.md + tasks.md · kontrak U-02 diperbaiki', '11:52'], ['AI', 'Coding Agent · menunggu', 'Build baru dimulai setelah G1 ulang', '—'], ['Sys', 'Batas replan', '1 kali · lewat itu → agent berhenti, manusia yang memutuskan', '—']],
  g2: [['AI', 'QA Agent · selesai', `E2E 24/24 · evidence ${evid('R05')}–${evid('R08')}`, '12:05'], ['H', 'Rina · G2', `${H.ROLE.Rina} · menyetujui / minta rework`, '—'], ['AI', 'Release Agent · siaga', 'Aktif setelah G2 + G3 · hanya memicu GitOps', '—']],
  reworkPr: [['AI', 'Coding Agent · rework dari G2', 'Memperbaiki logging PIN · test tidak diubah', '12:30'], ['AI', 'QA Agent · ulang', 'Protected checks dijalankan ulang', '12:50'], ['Sys', 'Evidence hilir', `${evid('R07')}–${evid('R09')} dibatalkan · terdaftar ulang untuk PR v2`, '—']],
  g3: [['Sys', 'Staging pipeline · selesai', 'Smoke test ✓ · artefak ditandatangani', '13:10'], ['H', 'Rina · G3', 'Menyetujui / menunda rilis', '—'], ['AI', 'Release Agent · siaga', 'Memicu GitOps setelah G3 · tanpa kredensial production', '—']],
  canary: [['AI', 'SRE / Monitor Agent · canary 5%', 'Membaca error rate · crash rate · login success · menilai sehat / tidak', 'live'], ['Sys', 'Auto-rollback', 'Siaga: dijalankan pipeline bila dinilai tidak sehat (error > 2% / crash > 1%)', '—'], ['AI', 'Release Agent · selesai', 'Sudah memicu GitOps · tidak ada tindakan lebih lanjut', '13:31']],
  healthy: [['AI', 'SRE / Monitor Agent · 100%', 'Metrik sehat · insiden → INTAKE bila terjadi', 'live'], ['Sys', 'Auto-rollback', 'Tetap aktif untuk rilis berikutnya', '—'], ['AI', 'Analyst Agent · siaga', 'Siap menerima request baru', '—']],
  rejected: [['H', `Rina · menolak di ${S.rejectGate === 'g1' ? 'G1' : S.rejectGate === 'g2' ? 'G2' : 'G3'}`, `Keputusan tercatat · ${S.reason[S.rejectGate] ? `alasan: “${S.reason[S.rejectGate]}”` : 'alasan tercatat di issue'}`, S.rejectGate === 'g1' ? '09:12' : S.rejectGate === 'g2' ? '12:06' : '13:12'], ['Sys', 'Semua agent berhenti', 'Tidak ada build / merge / rilis · workspace isolated ditutup', '—'], ['H', 'Dimas · initiator', 'Ajukan ulang (scope berubah → validasi ulang) atau tutup request', '—']],
  rollback: [['Sys', 'Auto-rollback · dijalankan pipeline', 'Flag OFF · kembali ke digest sebelumnya', '18:40'], ['AI', 'SRE / Monitor Agent · laporan canary', `Dinilai tidak sehat · ${evid('R11', true)} dilampirkan ke issue insiden`, '18:41'], ['Sys', 'Issue insiden #220', 'Dibuka otomatis dengan bukti canary → INTAKE', '18:41']],
}[S.st217]);

// 04 Requests
const REQ_ROWS = () => {
  const s = STG217[S.st217];
  const rows = [
    { cells: [`<b>#218</b> Validasi format nomor ponsel`, RISK('Low'), pill('Delivered', 'delivered', true), 'Selesai · DONE · jalur Low · tanpa gate', 'Dimas', '12 Des 10:05'], nav: 'demo218' },
    { cells: [`<b>#217</b> Biometric login (Face/Touch ID)`, RISK('High'), pill(s[0], s[1], true), `${s[2]}${S.st217 === 'rejected' ? ' ' + (S.rejectGate || '').toUpperCase() : ''} · ${DONE217()}/${NODES217().length}`, 'Dimas', UPD217[S.st217]], nav: S.st217 === 'clarify' ? 'clarify' : S.st217 === 'rejected' ? 'detail' : 'detail' },
    { cells: [`<b>#222</b> Filter riwayat transaksi per kategori`, RISK('Medium'), pill('Running', 'running', true), `Build · 3/${NODES217().length}`, 'Dimas', '13 Des 15:40'] },
    { cells: [`<b>#212</b> Perbaikan copy di halaman login`, RISK('Low'), pill('Delivered', 'delivered', true), 'Selesai · DONE · jalur Low', 'Dimas', '12 Des'], nav: 'lowrisk' },
    { cells: [`<b>#208</b> Export laporan PDF bulanan`, RISK('Medium'), S.cancelled208 ? pill('Dibatalkan', 'neutral', true) : S.resumed ? pill('Running', 'running', true) : pill('Blocked', 'blocked', true), S.cancelled208 ? 'Dibatalkan · ditutup' : S.resumed ? 'Build · run 4' : 'Blocked · menunggu manusia', 'Dimas', S.cancelled208 ? '14 Des' : '11 Des'], nav: S.resumed ? null : 'blocked' },
  ];
  if (S.draft) rows.unshift({ cells: [`<b>Draft</b> ${(S.draft.t || '(tanpa judul)').replace(/&/g, '&amp;').replace(/</g, '&lt;')}`, pill('Draft', 'neutral', true), 'Belum dikirim · belum jadi issue · hanya tersimpan di browser ini', 'Dimas', S.draft.at], nav: 'intake' }); // draft New request yang disimpan (C16)
  // Insiden dari canary kembali ke INTAKE sebagai request baru (closed loop)
  if (S.st217 === 'rollback') rows.splice(1, 0, { cells: [`<b>#220</b> Insiden canary biometric login (dari #217)`, RISK('High'), pill('Needs input', 'needs', true), 'Validasi · INTAKE', 'Sistem (otomatis)', '14 Des 18:41'], nav: 'req220' });
  return rows;
};
const FILTER_KIND = { 'Running': 'running', 'Needs input': 'needs', 'Approval required': 'approval', 'Blocked': 'blocked', 'Delivered': 'delivered' };

SCREENS.requests = { no: '04', label: 'Requests', active: 'requests', crumb: 'Mobile Platform / Requests', user: 'Dimas', html: () => {
  const rows = REQ_ROWS().filter(r => S.filter === 'Semua' || r.cells[2].includes(`pill ${FILTER_KIND[S.filter]}`));
  return `
    ${h1('Requests', 'Semua request di Mobile Platform. Klik baris untuk membuka detail, run graph, artifact, dan traceability.', btn('+ New request', 'primary', 'intake'))}
    <div class="card" style="gap:14px">
      <div class="row">${['Semua', 'Running', 'Needs input', 'Approval required', 'Blocked', 'Delivered'].map(f => `<button class="chip ${S.filter === f ? 'on' : ''}" data-filter="${f}">${f}</button>`).join('')}</div>
      ${table(['Request', 'Risk tier', 'Status', 'Tahap', 'Initiator', 'Diperbarui'], rows)}
      <span class="small">Sumber kebenaran: issue di repo GitHub (mobile-app); tabel ini hanya tampilannya. Risk tier awal dari label issue, dinilai ulang saat grooming oleh Analyst Agent dan disetujui di G1. AI tidak dapat menurunkan tier sendiri.</span>
    </div>`;
} };

// 05 New request
SCREENS.intake = { no: '05', label: 'New request', active: 'requests', crumb: 'Mobile Platform / Requests / New', user: 'Dimas', html: () => `
  ${h1('New request', 'Tulis kebutuhan seperti biasa. Agent yang menerjemahkan menjadi spec, plan, dan PR — Anda tetap pemilik keputusannya.')}
  <div class="grid main-side">
  ${S.draft ? card('Draft tersimpan · belum dikirim', note('amber', `<b>${(S.draft.t || '(tanpa judul)').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b> · disimpan ${S.draft.at} di browser ini. Belum menjadi issue dan belum divalidasi agent — lanjutkan mengisi lalu kirim, atau hapus. ${btn('Hapus draft', 'ghost', null, 'dropDraft')}`, 'i')) : ''}
    <form class="card" data-act="submit" style="gap:16px">
      <div class="stack" style="gap:6px"><label class="eyebrow" for="t">Judul</label><input id="t" type="text" value="Tambah biometric login (Face/Touch ID) di aplikasi mobile" required></div>
      <div class="stack" style="gap:6px"><label class="eyebrow" for="d">Deskripsi kebutuhan</label><textarea id="d" rows="5">Pengguna bisa masuk tanpa mengetik password menggunakan Face ID / Touch ID yang sudah terdaftar di perangkat. Jika gagal 3 kali, kembali ke PIN. Sesi biometric berakhir setelah 5 menit dan pengguna diminta ulang.</textarea></div>
      <div class="grid g4">
        <div class="stack" style="gap:6px"><label class="eyebrow" for="j">Jenis</label><select id="j" style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>Feature</option><option>Chore</option><option>Bug</option></select></div>
        <div class="stack" style="gap:6px"><label class="eyebrow" for="rt">Risk tier awal (usulan)</label><select id="rt" style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>High · menyentuh autentikasi</option><option>Medium</option><option>Low</option></select></div>
        <div class="stack" style="gap:6px"><label class="eyebrow" for="p">Prioritas</label><select id="p" style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>Normal</option><option>Tinggi</option></select></div>
        <div class="stack" style="gap:6px"><label class="eyebrow" for="r">Repo</label><select style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>mobile-app</option></select></div>
      </div>
      <div class="drop">📎 Lampirkan PRD, mock, atau contoh (opsional) · maks 10 MB · lampiran diperlakukan sebagai data, bukan instruksi untuk agent</div>
      <div class="stack" style="gap:10px;padding:14px 16px;border:1px solid var(--line);border-radius:var(--r)">
        <div class="row" style="justify-content:space-between;align-items:center"><b style="font-size:13px">Aturan PRD · wajib 3 bagian</b>${btn('Isi contoh PRD', 'ghost', null, 'fillPrd')}</div>
        <div class="grid g3">
          <div><span class="eyebrow">1 · Tujuan</span><div class="small">Masalah siapa, hasil yang diharapkan</div></div>
          <div><span class="eyebrow">2 · Ruang lingkup</span><div class="small">Apa yang masuk dan apa yang di luar lingkup</div></div>
          <div><span class="eyebrow">3 · Kondisi keberhasilan</span><div class="small">Perilaku yang bisa diuji (jadi acceptance criteria)</div></div>
        </div>
        <span class="small">Bagian yang kurang → Validation Agent <b>berhenti di policy</b> dan meminta bagian itu sebagai pertanyaan blocking — agent tidak menebak kebutuhan.</span>
      </div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="saveDraft">Simpan draft</button><button type="submit" class="btn primary">Kirim request →</button></div>
    </form>
    <div class="stack">
      ${card('Apa yang terjadi setelah kirim', `<div class="tl">${ev('Sys', 'Intake', 'Request menjadi issue di repo (contoh: <code>#217</code>) dengan label jenis + risk awal')}${ev('H', 'Maintainer · label <code>agent-ok</code>', 'Tanpa label ini dari maintainer, agent tidak menyentuh issue')}${ev('AI', 'Validasi', 'Validation Agent memeriksa kelengkapan, konteks repo, dan risiko — read-only. Ada gap blocking → berhenti di sini')}${ev('AI', 'Grooming', 'Analyst Agent membaca, menilai ulang risk tier, menulis pertanyaan, merekomendasikan lanjut / pecah / tolak')}${ev('H', 'Clarify', '3–5 pertanyaan per putaran, maks 3 putaran. Non-blocking punya default aman')}${ev('AI', 'Design', 'Analyst Agent menyelesaikan spec.md; Design Agent menyusun plan.md + tasks.md')}${ev('H', 'Setujui spec + rencana (G1)', 'Approver menyetujui spec, plan, dan tasks sebelum build')}${ev('AI', 'Build → Verify', 'Coding Agent (test ditulis dulu) · Reviewer Agent model berbeda · QA Agent E2E di preview env · PR + bukti')}</div>`, { cls: 'soft' })}
      ${card('Ringkasan sebelum kirim', `<div class="stack" style="gap:10px">
        <div><span class="eyebrow">Informasi eksekusi</span><div class="small">Repo <code>mobile-app</code> · agent bekerja di sandbox sementara + preview env · mode dipilih sistem sesuai risk tier (High → agent jalan sampai G1, build, lalu menunggu G2/G3).</div></div>
        <div><span class="eyebrow">Persetujuan dan akses</span><div class="small"><b>G1</b> setujui spec + rencana → <b>G2</b> setujui merge → <b>G3</b> setujui rilis (High) · agent <b>tanpa akses produksi</b>: tidak memegang secret produksi, token fine-grained per repo, deploy hanya lewat pipeline.</div></div>
      </div>`, { cls: 'soft' })}
      ${note('blue', '<b>Anda tidak perlu menulis prompt.</b> Cukup kebutuhan dan keputusan di gate. Detail prompt, tool, dan model dikelola administrator.')}
      ${note('teal', '<b>Bisa juga lewat chat.</b> Tulis kebutuhan di Slack/Telegram/WhatsApp; Concierge Agent (front door) hanya menerima request dan meneruskannya ke intake yang sama — issue di repo. Issue dan spec di repo tetap sumber kebenaran.')}
    </div>
  </div>`, after: () => { if (!S.draft) return; for (const k of ['t', 'd', 'j', 'rt', 'p']) { const el = document.getElementById(k); if (el && S.draft[k]) el.value = S.draft[k]; } } };

// 07 Validasi
SCREENS.validate = { no: '07', label: 'Validasi #217', active: 'requests', crumb: 'Mobile Platform / Requests / #217 / Validasi', user: 'Dimas', html: () => `
  ${h1('#217 · Validasi request', 'Validation run · dimulai 12 Des 10:16 · read-only', `<div class="row">${RISK('High')}<span class="small">tier usulan</span>${S.st217 === 'validate' ? pill('Running', 'running', true) : pill('Selesai', 'delivered', true)}</div>`)}
  ${card('', H.progress())}
  <div class="grid main-side">
    <div class="stack">
      ${card('Pemeriksaan validasi', table(['Pemeriksaan', 'Status', 'Hasil'], [
        ['Input parsing', pill('Lulus', 'delivered', true), 'Judul, deskripsi, dan lampiran PRD terbaca. Lampiran diperlakukan sebagai data, bukan instruksi untuk agent'],
        ['Konteks proyek & repo', pill('Lulus', 'delivered', true), 'Repo <code>mobile-app</code> terhubung · CI berjalan · label <code>agent-ok</code> diberikan Rina'],
        ['Requirement & risiko', S.st217 === 'validate' ? pill('Berjalan', 'running', true) : pill('Lulus', 'delivered', true), 'Menilai kelengkapan AC, kelayakan, dan area berisiko (auth, payment, PII, migrasi data)'],
      ]), { sub: 'Bila ditemukan gap blocking (mis. bertentangan dengan constitution atau tidak bisa diuji), run berhenti di sini dan request dikembalikan ke initiator dengan alasannya.' })}
      ${card('Kartu "tahap agent bekerja" — sementara itu agent tidak', checks([{ ok: false, text: 'Mengubah file di repo' }, { ok: false, text: 'Menjalankan test atau build' }, { ok: false, text: 'Menurunkan risk tier' }, { ok: false, text: 'Mengeksekusi instruksi dari lampiran' }]), { cls: 'soft' })}
    </div>
    <div class="stack">
      ${card('Temuan sementara', '<p class="sub" style="font-size:13px">Menyentuh <code>auth/</code> → <b>High</b> (G1, G2, G3 wajib). PRD belum punya acceptance criteria → masuk <b>grooming</b> dengan pertanyaan wajib. Tidak ada gap blocking.</p>', { cls: 'amber' })}
      ${card('Policy yang berlaku', checks(['Konteks read-only sampai G1 disetujui', 'Auth: G1, G2, dan G3 wajib — AI tidak bisa melewati gate', 'Tier awal dari label issue; dinilai ulang saat grooming, disetujui di G1']), { cls: 'soft' })}
      ${S.st217 === 'validate' ? btn('Lanjutkan ke grooming (simulasi)', 'primary', null, 'validated') : btn('Buka #217', 'primary', 'detail')}
      ${note('blue', '<b>Kenapa ada langkah ini?</b> Tanpa validasi, pertanyaan salah di grooming baru ketahuan setelah spec dibuat. Lebih murah menghentikan di sini.')}
    </div>
  </div>` };

// 06 Request #217: run graph + aktivitas
const SPEC_ROWS = () => {
  const v2 = S.specVer === 2;
  return [
    ['FR-01', 'Login biometric per perangkat (Face/Touch ID terdaftar)', 'AC-01 · perangkat terdaftar masuk tanpa password' + (v2 ? ' · perangkat tanpa biometric tetap login password' : '')],
    ['FR-02', 'Fallback PIN setelah 3 kali gagal; PIN salah 3 kali → kunci sementara 15 menit', 'AC-02 · 3 gagal → prompt PIN · 3 PIN salah → terkunci 15 menit'],
    ['FR-03', 'Sesi biometric kadaluarsa 5 menit', 'AC-03 · setelah 5 menit diminta ulang'],
    ['NFR-03', 'Tidak ada data biometric keluar perangkat', 'AC-04 · payload jaringan tidak memuat data biometrik'],
  ];
};
const SPEC_TBL = () => table(['ID', 'Requirement', 'Acceptance'], SPEC_ROWS().map(r => ({ cells: [`<code>${r[0]}</code>`, r[1], r[2]] })));
// Rencana implementasi (tasks.md): satu unit kerja per requirement — urutannya sama dengan SPEC_ROWS (U-01 ↔ FR-01, dst; dipakai juga di Traceability)
const PLAN_TBL = () => table(['Unit', 'Requirement', 'Yang dikerjakan'], SPEC_ROWS().map((r, i) => ({ cells: [`<code>U-0${i + 1}</code>`, `<code>${r[0]}</code>`, r[1]] })));
const AUTO_BTN = () => btn(S.auto ? '⏸ Hentikan putar otomatis' : '▶ Putar otomatis', S.auto ? 'warn' : 'ghost', null, 'auto');
const nextCard217 = () => {
  const sim = { design: 'Analyst Agent menyelesaikan spec, Design Agent menyusun plan + tasks (U-01..U-04) — kontrak antar unit dan test-first disiapkan sebelum G1.', build: 'Spec + rencana disetujui Rina (G1). Coding Agent mengerjakan U-01..U-04 — test ditulis lebih dulu dari AC.', verify: 'Reviewer independen dan QA Agent memverifikasi tiap AC di preview env.', rework: S.reworkN === 2 ? 'TC-10 gagal lagi. Perbaikan otomatis 2 dari 2 (terakhir) dikerahkan ke Coding Agent; hanya unit terdampak, QA menjalankan ulang protected checks.' : 'TC-10 gagal. Perbaikan otomatis 1 dari 2 dikerahkan ke Coding Agent; hanya unit terdampak, QA menjalankan ulang protected checks.', replan: 'Rework 2× gagal di TC-10. Design Agent menyusun ulang rencana (replan 1 dari 1) — kontrak U-02 diperbaiki; setelah ini G1 diulang untuk rencana baru.' }[S.st217];
  if (sim) return card('Agent bekerja · ' + `${DONE217()}/${NODES217().length}`, `<p class="sub" style="font-size:13px">${sim}</p><div class="row">${btn('Lanjutkan eksekusi (simulasi)', 'primary', null, 'next')}${AUTO_BTN()}</div><span class="small">${S.auto ? 'Putar otomatis aktif · tahap berikutnya dalam ±3 detik · berhenti sendiri di titik yang butuh manusia (klarifikasi, G1/G2/G3, rework diminta, blocked).' : 'Demo: di produk nyata langkah ini berjalan sendiri; tombol hanya mempercepat. "Putar otomatis" memainkan langkah yang berjalan sendiri sampai titik manusia.'}</span>`, { cls: 'soft' });
  const g = {
    validate: ['soft', 'Sedang berjalan · Validasi', 'Validation Agent memeriksa request — read-only.', 'Lihat validasi', 'validate'],
    clarify: ['amber', 'Perlu input Anda · klarifikasi', '1 pertanyaan blocking belum dijawab. Spec belum final, tidak ada build.', 'Jawab sekarang', 'clarify'],
    g1: ['amber', `Gate berikutnya · setujui spec + rencana v${S.specVer} (G1)`, 'Menunggu Rina. Build tidak dimulai sebelum spec, plan, dan tasks disetujui.', 'Lihat G1 (sebagai Rina)', 'g1'],
    g2: ['amber', 'Gate berikutnya · setujui merge (G2)', 'Risk High → G2 wajib, diputuskan Rina (bukan pengaju) dengan syarat reviewer agent independen lolos.', 'Lihat G2 (sebagai Rina)', 'g2'],
    reworkPr: ['red', 'Rework diminta di G2', 'Rina meminta perbaikan. PR v2 butuh approval G2 baru.', 'Lihat rework', 'changes'],
    g3: ['amber', 'Gate berikutnya · setujui rilis (G3)', 'Risk High → G3 wajib. Menunggu Rina.', 'Lihat G3 (sebagai Rina)', 'g3'],
    canary: ['soft', 'Canary 5% berjalan', 'SRE / Monitor Agent membaca metrik; auto-rollback siaga bila error > 2% atau crash > 1%.', 'Pantau rilis', 'release'],
    healthy: ['green', 'Selesai · DONE', 'Canary dinilai sehat, rilis penuh. Monitoring tetap berjalan.', 'Deliverables', 'deliv'],
    rollback: ['red', 'Di-rollback · insiden #220 → INTAKE', 'Canary dinilai tidak sehat; rollback dijalankan pipeline. Insiden jadi request baru.', 'Lihat rilis', 'release'],
    rejected: ['red', `Ditolak di ${S.rejectGate === 'g1' ? 'G1' : S.rejectGate === 'g2' ? 'G2' : 'G3'} · menunggu keputusan Anda`, 'Rina menolak. Semua agent berhenti; tidak ada build, merge, atau rilis lebih lanjut sampai Anda memutuskan.', 'Putuskan', 'detail'],
  }[S.st217];
  if (S.st217 === 'rejected') return card(g[1], `<p class="sub" style="font-size:13px">${g[2]}</p><div class="row">${btn('Ajukan ulang (scope berubah → validasi ulang)', 'primary', null, 'rejectReopen')}${btn('Tutup request', 'secondary', null, 'rejectClose')}</div><span class="small">Alasan penolakan tercatat di issue dan audit log. Agent tidak mengulang sendiri.</span>`, { cls: g[0] });
  return card(g[1], `<p class="sub" style="font-size:13px">${g[2]}</p><div class="row">${btn(g[3], g[0] === 'green' ? 'secondary' : 'warn', g[4])}${S.st217 === 'validate' ? AUTO_BTN() : ''}</div>`, { cls: g[0] });
};
const PR_INFO = () => `<code>${prNo()}</code> · commit <code>${commit()}</code>` + (S.prVer === 2 ? ' <span class="small">(PR v2 setelah rework G2)</span>' : '');
// Approver G1/G2/G3 di tim 2 orang hanya Rina (Dimas pengaju, tidak boleh menyetujui request sendiri)
const APPROVERS = () => (AP().g1 ? 'rina' : '—');
const ART_INFO = (st, done) => `<code>specs/217-biometric-login/</code><br><span class="small">request.md · questions.md · spec.md · plan.md · tasks.md · test-report.md · release.md · <code>state: ${st}</code><br>frontmatter: <code>status: ${done.g1 ? 'approved' : 'draft'}</code> · <code>risk_tier: high</code> · <code>approved_by: ${APPROVERS()}</code> · <code>spec_hash: ${specHash()}</code></span>`;
const REL_INFO = () => {
  if (!AP().g3) return 'Belum rilis';
  const pct = S.st217 === 'healthy' ? '100% · DONE' : S.st217 === 'rollback' ? 'di-rollback' : 'canary 5%';
  return `#217 · ${pct}`;
};
// QA · verify: verdict baku + tabel test case + register defect (tampil setelah node verify tercapai)
// Verdict adalah kosakata tetap yang dibaca pipeline: PASS lanjut, FAIL -> rework (maks 2x), BUTUH INPUT MANUSIA -> agent berhenti (bukan rework buta), BLOCKED -> batas retry/budget
const TC_ROWS = () => {
  const run = S.st217 === 'verify', f = S.st217 === 'rework' || S.st217 === 'replan';
  const st = ok => run ? '<span class="pill running">menunggu</span>' : ok ? '<span class="ok">PASS</span>' : '<span class="no">FAIL</span>';
  return [
    ['TC-01', 'Face ID terdaftar · app dibuka', 'Masuk < 2 detik · sesi biometric 5 menit', run ? 'berjalan…' : '1,4 detik ✓', true],
    ['TC-09', 'Biometric gagal 1×', 'Tetap di layar kunci · hitungan gagal = 1', run ? 'berjalan…' : '✓', true],
    ['TC-10', 'Perangkat tanpa Face ID · Touch ID gagal 2×', 'Masih layar kunci · hitungan = 2 (PIN baru setelah ke-3)', S.st217 === 'replan' ? 'Masih muncul setelah 2× gagal · rencana U-02 disusun ulang' : f ? 'Prompt PIN sudah muncul (off-by-one)' + (S.reworkN === 2 ? ' · setelah perbaikan 1/2' : '') : run ? 'berjalan…' : '✓ setelah ' + (S.replan ? 'build ulang dari plan v2' : 'perbaikan'), !f],
    ['TC-14', 'PIN benar setelah 3 gagal', 'Sesi baru · sesi biometric 5 menit dimulai lagi', run ? 'berjalan…' : '✓', true],
    ['TC-17', 'Sesi idle 6 menit', 'Terkunci · butuh biometric lagi', run ? 'berjalan…' : '✓', true],
    ['TC-20', 'Sniff traffic saat enrol', 'Tidak ada payload biometric keluar perangkat', run ? 'berjalan…' : '0 byte · ✓', true],
    ['TC-21..24', 'Redup layar · log sistem · crash saat enrol', 'Tidak ada data biometric di log / crash dump', run ? 'berjalan…' : '✓', true],
  ].map(r => ({ cells: [r[0], r[1], r[2], r[3], st(r[4])] }));
};
const DEF_ROWS = () => {
  const f = S.st217 === 'verify' || S.st217 === 'rework', chk = '<span class="pill running">diperiksa</span>';
  return [
    { cells: ['<code>DEF-01</code>', 'TC-10 · U-02', '<span class="no">Mayor</span>', 'Perangkat tanpa Face ID → Touch ID gagal 2× → prompt PIN sudah muncul (harus setelah ke-3)', S.st217 === 'verify' ? chk : S.st217 === 'rework' ? `Terbuka → rework otomatis ${S.reworkN}/2 ke Coding Agent · hanya U-02 · test dikunci${S.reworkN === 2 ? ' · percobaan terakhir sebelum replan' : ''}` : S.st217 === 'replan' ? 'Terbuka → rework 2× gagal → <b>replan 1/1</b> oleh Design Agent · kontrak U-02 diperbaiki · build baru menunggu G1 ulang' : '<span class="ok">Ditutup</span> · commit <code>' + commit() + '</code> · TC-10 diulang PASS' + (S.replan ? ' (setelah build ulang dari plan v2)' : '')] },
    { cells: ['<code>DEF-02</code>', 'TC-05 · U-01', 'Minor', 'Teks tombol fallback memakai istilah "Passcode" di Android', S.st217 === 'verify' ? chk : 'Dicatat · tidak blokir merge · dikerjakan di PR terpisah'] },
  ];
};
const VERDICT217 = () => {
  const k = S.st217 === 'verify' ? 'verify' : S.st217 === 'rework' ? 'rework' : S.st217 === 'replan' ? 'replan' : 'ok';
  const v = { verify: ['needs', 'BELUM ADA', 'unit 61/61 ✓ · E2E 18/24 · QA Agent menjalankan TC-01..TC-24 di preview env (Playwright)'],
    rework: ['blocked', 'FAIL', `TC-10 gagal${S.reworkN === 2 ? ' lagi' : ''} → rework otomatis ${S.reworkN} dari 2 ke Coding Agent · QA menjalankan ulang protected checks${S.reworkN === 2 ? ' · percobaan terakhir' : ''}`],
    replan: ['blocked', 'FAIL · 2×', 'Rework 2× gagal → replan 1 dari 1: Design Agent menyusun ulang rencana → G1 diulang · tidak ada percobaan ketiga'],
    ok: ['delivered', 'PASS', 'E2E 24/24 · Reviewer Agent independen lolos → lanjut ke protected checks → G2'] }[k];
  return '<span class="pill ' + v[0] + '">' + v[1] + '</span> <span class="small">' + v[2] + '</span>';
};
const QA_CARD217 = () => card('QA · verify — test report', `
    <div class="row" style="align-items:center"><span class="small">Verdict</span> ${VERDICT217()}</div>
    <span class="small mono">test-report.md · suite v1 · TC-01..TC-24 · spec:${specHash()} · commit ${commit()}</span>
    ${table(['ID', 'Data uji', 'Expected', 'Actual', 'Status'], TC_ROWS())}
    ${note('amber', '<b>Register defect.</b> DEF-01 Mayor = blokir merge sampai ditutup; DEF-02 Minor = dicatat, tidak blokir.', 'i')}
    ${table(['ID', 'Test · unit', 'Severity', 'Reproduksi', 'Status'], DEF_ROWS())}
    ${S.st217 === 'rework' ? `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">${btn(S.reworkN === 2 ? 'Simulasi: perbaikan 2/2 gagal lagi → replan' : 'Simulasi: perbaikan 1/2 gagal lagi', 'warn', null, S.reworkN === 2 ? 'replan' : 'reworkFail')}<span class="small">Jalur alternatif demo untuk memperlihatkan batas rework dan replan. Jalur utama tetap tombol "Lanjutkan eksekusi": perbaikan lolos → G2.</span></div>` : ''}
    <span class="small">Verdict baku yang dibaca pipeline: <b>PASS</b> → lanjut · <b>FAIL</b> → rework (maks 2×, hanya unit terdampak) · lewat itu → <b>REPLAN</b> maks 1× (Design Agent menyusun ulang rencana, G1 diulang) · lewat itu → agent berhenti, manusia yang memutuskan · <b>BUTUH INPUT MANUSIA</b> (QA tidak bisa memutuskan: test flaky / preview env tidak stabil / AC ambigu) → agent berhenti di policy, tidak ada rework buta, manusia yang memutuskan · <b>BLOCKED</b> (batas retry / token budget, contoh #208) → menunggu manusia. Di #217 tidak ada verdict BUTUH INPUT MANUSIA.</span>`,
  { sub: 'Test ditulis lebih dulu dari AC (test-first) · dijalankan QA Agent di preview env · protected checks tidak boleh diubah agent', right: pill(S.st217 === 'verify' ? '18/24' : (S.st217 === 'rework' || S.st217 === 'replan') ? '23/24' : '24/24', (S.st217 === 'rework' || S.st217 === 'replan') ? 'blocked' : S.st217 === 'verify' ? 'needs' : 'delivered') });

SCREENS.detail = { no: '06', label: 'Request #217', active: 'requests', crumb: 'Mobile Platform / Requests / #217', user: 'Dimas', html: () => {
  const s = STG217[S.st217], st = STATE217(), done = AP(), N = NODES217().length, nd = DONE217();
  return `
  ${h1('#217 · Biometric login (Face/Touch ID)', `Diajukan 12 Des 2026 · terakhir diperbarui ${UPD217[S.st217]}`, `<div class="row">${RISK('High')}${ST217PILL()}</div>`)}
  ${card('', H.progress())}
  ${card('Run graph · siapa mengerjakan apa', SBAR217() + runGraph(NODES217(), NS217(), EXTRA217(), S.selNode == null ? curNode217() : S.selNode) + RG_LEGEND() + EXEC217(), { sub: `${nd} dari ${N} node selesai · klik node untuk melihat detail eksekusinya · eksekusi disimulasikan untuk demo`, right: pill(`${nd}/${N}`, 'info') })}
  ${card('Siapa yang mengatur urutan · dari mana · di mana', `<div class="stack" style="gap:12px">${kv([
    ['Yang mengatur', `<b>Yang memegang kendali adalah pipeline GitHub Actions</b> — orchestrator ringan. Ia menjalankan urutan ${N} node sebagai state machine, menahan state di GitHub (label, komentar, PR, persetujuan), lalu memanggil agent <i>stateless</i> per node: bangun → kerjakan satu node → taruh hasilnya di GitHub → selesai. <b>Tidak ada agent "PM/manajer" yang memerintah agent lain</b>, dan tidak ada satu agent "orchestrator" — tiap agent hanya mengerjakan satu node dan tidak saling ngobrol; node berikutnya dimulai dari artefak yang ditinggalkan node sebelumnya (PR, komentar, label).`],
    ['Pintu masuk chat', 'Concierge Agent (front door: Slack/Telegram/WhatsApp, di jalur Hermes Agent) hanya menerima request dari chat dan meneruskannya ke <b>intake</b> sebagai issue di repo — sama seperti form. Ia bukan orchestrator dan tidak mengatur agent lain.'],
    ['Dari mana', 'Dokumen riset §4.1 baris 139: tahap SDLC = "state machine eksplisit (… atau label GitHub)"; Blueprint B baris 240: "Actions sebagai state machine"; baris 7: artefak di Git = source of truth, CI = hakim.'],
    ['Di mana berjalan', 'Pemicu & urutan: <b>GitHub Actions</b> (runner GitHub). Pengerjaan: tiap agent di <b>sandbox sendiri</b> — branch <code>agent/217</code> · PR · tanpa secret production — lalu push hasil ke GitHub. Di gerbang G1–G3 pipeline berhenti dan menunggu manusia; agent tidak bisa melewatinya.'],
  ])}${table(['Kejadian di GitHub', 'Membangunkan'], [
    { cells: ['Issue <code>#217</code> diberi label <code>agent-ok</code>', 'Node 2 · Validation Agent'] },
    { cells: ['Komentar jawaban klarifikasi dari Dimas', 'Node 3 selesai (spec final) → node 4 · Design Agent (plan + tasks) → node 5 menunggu G1'] },
    { cells: ['Rina menyetujui spec + rencana (G1)', 'Node 6–7 · Coding Agent (Frontend & Backend) paralel'] },
    { cells: [`PR <code>${prNo()}</code> dibuka / commit baru di-push`, 'Node 8 · Reviewer + QA Agent, lalu protected checks'] },
    { cells: ['Rina menyetujui merge (G2)', 'Node 10 · Staging pipeline'] },
    { cells: ['Rina menyetujui rilis (G3)', 'Node 12 · Release Agent (canary lewat GitOps)'] },
    { cells: ['Metrik canary', 'Node 13 · SRE / Monitor Agent menilai: sehat → promosi 100% (DONE) · tidak sehat → auto-rollback oleh pipeline → issue insiden kembali ke INTAKE'] },
  ])}<span class="small">Di dalam satu node (mis. Coding Agent) agent utama boleh memanggil subagent stateless untuk eksplorasi kode atau test — orchestrator-worker level mikro (baris 140). Prototipe ini hanya menampilkan hasilnya; eksekusi disimulasikan.</span></div>`, { sub: 'Macro: pipeline GitHub sebagai state machine · bukan agent yang mengatur agent lain' })}
  <div class="grid main-side">
    <div class="stack">
      ${card('Aktivitas terbaru', `<div class="tl">${TL217()}</div>`)}
      ${past('design') ? card(`Spec v${S.specVer} · #217`, SPEC_TBL(), { sub: 'Login tanpa password memakai biometric perangkat, dengan PIN sebagai fallback dan sesi biometric 5 menit.', right: S.specVer === 2 ? pill('v2 · butuh approval baru', 'approval', true) : past('g1') ? '' : pill('draft · menunggu G1', 'needs', true), foot: past('g1') ? `${S.specVer === 2 ? 'v1 dibatalkan di G1 (perubahan diminta) · v2 disetujui Rina' : 'Disetujui Rina di G1'} · hash <code>spec:${specHash()}</code>` : `Draft dari klarifikasi · diajukan ke G1 bersama plan + tasks · hash <code>spec:${specHash()}</code>` }) : card('Spec', '<p class="sub" style="font-size:13px">Belum ada. Spec ditulis Analyst Agent setelah klarifikasi selesai, lalu bersama plan + tasks dari Design Agent diajukan ke G1.</p>', { cls: 'soft' })}
      ${past('design') ? card(`Rencana implementasi · plan.md + tasks.md`, PLAN_TBL(), { sub: 'Disusun Design Agent dari spec draft · disetujui bersama spec di G1 · test ditulis lebih dulu dari AC', right: evid('R02', true), foot: past('g1') ? 'Unit U-01..U-04 · kontrak antar unit · status: disetujui di G1' : 'Unit U-01..U-04 · kontrak antar unit · status: menunggu G1' }) : ''}
      ${past('verify') ? QA_CARD217() : ''}
    </div>
    <div class="stack">
      ${nextCard217()}
      ${card('Info request', kv([
        ['Request', 'Issue <code>#217</code> · label <code>agent-ok</code> oleh Rina'],
        ['Initiator', `Dimas · <span class="small">${H.ROLE.Dimas}</span>`],
        ['Risk tier', RISK('High') + ' <span class="small">menyentuh <code>auth/</code> · disetujui di G1</span>'],
        ['Tahap', `${s[2]} · ${nd}/${N} node`],
        ['PR', past('build') ? PR_INFO() : 'Belum dibuka'],
        ['Unit kerja', 'U-01 · U-02 · U-03 · U-04'],
        ['Artifact', ART_INFO(st, done)],
        ['Release', REL_INFO()],
      ]))}
      ${note('blue', '<b>Perubahan material</b> pada spec, plan, tasks, atau PR setelah approval akan mengubah hash, membatalkan approval tersebut, dan mengulang gate.')}
      ${note('teal', '<b>Di balik layar.</b> Setiap tool call agent tercatat di audit log, tiap run dibatasi token budget, dan sandbox agent hanya bisa keluar ke allowlist — tanpa secret production.')}
      <div class="row">${btn('Deliverables', 'secondary', 'deliv')}${btn('Traceability', 'secondary', 'trace')}</div>
    </div>
  </div>`;
} };

// 15 Traceability
const FR_TRACE = () => {
  const failing = S.st217 === 'verify' || S.st217 === 'rework';
  return [
    ['FR-01', 'Login biometric per perangkat', 'AC-01', 'U-01', 'TC-01..TC-08', '8/8'],
    ['FR-02', 'Fallback PIN setelah 3 gagal', 'AC-02', 'U-02', 'TC-09..TC-14', failing ? '5/6' : '6/6'],
    ['FR-03', 'Sesi biometric 5 menit', 'AC-03', 'U-03', 'TC-15..TC-19', '5/5'],
    ['NFR-03', 'Tidak ada data biometric keluar perangkat', 'AC-04', 'U-04', 'TC-20..TC-24', '5/5'],
  ];
};
// Evidence register #217: ID hanya R01–R11 (H.EVID); status tiap baris dihitung dari state
const TRACE_EVID = () => {
  const a = AP(), failing = S.st217 === 'verify' || S.st217 === 'rework' || S.st217 === 'replan', v2 = S.specVer === 2;
  return [
    ['R01', a.g1 ? `Persetujuan spec + rencana · G1 (Rina) · hash spec ${specHash()}` + (v2 ? ' · v1 dibatalkan' : '') : 'Persetujuan G1 — belum'],
    ['R02', past('design') ? `plan.md + tasks.md · U-01..U-04 · ${a.g1 ? 'ikut disetujui di G1' : 'menunggu G1'}` : 'Belum — disusun Design Agent setelah klarifikasi'],
    ['R03', past('build') ? `Diff vs AC · PR ${prNo()} · perubahan kode dipetakan ke AC-01..AC-04` : 'Belum'],
    ['R04', past('build') ? 'CI run · build, lint, typecheck, unit 61/61, SAST, secret & dependency/license scan' : 'Belum'],
    ['R05', past('verify') ? (S.st217 === 'replan' ? 'test-report.md · TC-10 gagal 2× → replan 1/1 (rencana baru)' : failing ? 'test-report.md · unit + integrasi · TC-10 gagal → rework otomatis 1/2' : 'test-report.md · unit + integrasi lolos') : 'Belum'],
    ['R06', past('verify') ? 'Reviewer Agent independen (model berbeda) · 2 komentar minor selesai · test tidak diubah' : 'Belum'],
    ['R07', past('verify') ? (failing ? 'E2E · TC-10 gagal' : S.st217 === 'reworkPr' ? 'Dibatalkan · dijalankan ulang 24/24 (PR v2)' : 'E2E 24/24 (Playwright · preview env)') : 'Belum'],
    ['R08', past('build') ? 'Rekam proses agent per task · U-01..U-04' : 'Belum'],
    ['R09', a.g2 ? `Persetujuan merge · G2 (Rina · bukan pengaju) · commit ${commit()}` : S.st217 === 'reworkPr' ? 'Persetujuan merge · G2 — dibatalkan (PR v2 menunggu)' : 'Persetujuan merge · G2 — belum'],
    ['R10', a.g3 ? 'Persetujuan rilis · G3 (Rina)' : 'Persetujuan rilis · G3 — belum'],
    ['R11', past('canary') ? (S.st217 === 'rollback' ? 'Metrik canary · dinilai tidak sehat (error 3,8%) → rollback' : S.st217 === 'healthy' ? 'Metrik canary sehat 24 jam · promosi 100%' : 'Metrik canary · berjalan (5%)') : 'Belum'],
  ];
};
SCREENS.trace = { no: '16', label: 'Traceability', active: 'deliv', crumb: 'Mobile Platform / Deliverables / Traceability', user: 'Dimas', html: () => {
  const a = AP(), failing = S.st217 === 'verify' || S.st217 === 'rework', pre = S.st217 === 'validate' || S.st217 === 'clarify';
  return `
  ${h1('Traceability · #217', 'Setiap baris requirement bisa dilacak sampai rilis. Tidak ada yang dirilis tanpa rangkaian bukti.', btn('← Kembali ke #217', 'ghost', 'detail'))}
  ${card('', chain([
    { k: 'Request', t: 'Issue #217', d: 'label agent-ok' },
    { k: 'Spec', t: `Spec v${S.specVer}`, d: specHash(), gate: pre ? 'Spec · belum dibuat' : a.g1 ? `🟡 Setujui spec + rencana · Rina · v${S.specVer}` : '🟡 Setujui spec + rencana · menunggu Rina' },
    { k: 'Plan', t: 'U-01..U-04', d: `${evid('R02', true)} · plan.md · tasks.md` },
    { k: 'Build', t: `PR ${prNo()}`, d: `${evid('R03')} ${evid('R04')} ${evid('R08')} · ${commit()} · reviewer independen` },
    { k: 'Verify', t: 'TC-01..TC-24', d: `${evid('R05')}–${evid('R08')} · ${failing ? 'TC-10 gagal · rework otomatis' : S.st217 === 'reworkPr' ? 'bukti dibatalkan · QA ulang 24/24' : 'E2E 24/24 · preview env'}`, gate: a.g2 ? `🟡 Merge · Rina · ${S.prVer === 2 ? 'PR v2' : 'PR'} · ${evid('R09', true)}` : S.st217 === 'reworkPr' ? 'Merge · dibatalkan (rework)' : 'Merge · menunggu' },
    { k: 'Release', t: 'Rilis #217', d: `sha256:7be1…c90d · ${evid('R10', true)}`, gate: a.g3 ? (S.st217 === 'rollback' ? '🟡 Rilis · Rina · lalu di-rollback' : '🟡 Rilis · Rina') : 'Rilis · menunggu' },
    { k: 'Canary', t: '5% → 25% → 100%', d: `${evid('R11', true)} · SRE / Monitor Agent menilai`, gate: S.st217 === 'rollback' ? 'Tidak sehat → auto-rollback' : S.st217 === 'healthy' ? 'Sehat 24 jam → 100% · DONE' : a.g3 ? 'Berjalan · 5%' : 'Belum rilis' },
  ], 4))}
  <div class="grid g2">
    <div class="stack">
      ${card('Requirement → Acceptance → Unit → Test', table(['Spec', 'Requirement', 'AC', 'Unit', 'Test case', 'Lulus'], FR_TRACE().map(r => ({ cells: [`<code>${r[0]}</code>`, r[1], `<code>${r[2]}</code>`, `<code>${r[3]}</code>`, `<code>${r[4]}</code>`, r[5] === '5/6' ? `<span class="no">✕</span> ${r[5]} · <span class="small">TC-10</span>` : `<span class="ok">✓</span> ${r[5]}`] }))))}
        ${note('green', 'Rantai lengkap: perubahan pada salah satu mata rantai (spec baru, plan baru, commit baru) otomatis membatalkan bukti di hilirnya.')}
    </div>
        ${card('Evidence register', table(['ID', 'Bukti'], TRACE_EVID().map(r => ({ cells: [evid(r[0], true), r[1]] }))), { cls: 'soft' })}
  </div>`;
} };

// 18 Blocked & recovery (#208)
// Progres #208 ditampilkan sebagai deretan pill (bukan H.progress(), karena progress() milik #217)
const PROG208 = () => `<div class="row" style="gap:8px;flex-wrap:wrap">${['Validasi', 'Klarifikasi', 'Spec', 'G1'].map(x => pill(x, 'delivered')).join('')}${S.cancelled208 ? pill('Build · dibatalkan', 'neutral', true) : pill(S.resumed ? 'Build · run 4' : 'Build · BLOCKED', S.resumed ? 'running' : 'blocked', true)}${['G2', 'G3', 'Canary', 'Selesai'].map(x => pill(x, 'neutral')).join('')}</div>`;
SCREENS.blocked = { no: '19', label: 'Blocked & recovery', active: 'requests', crumb: 'Mobile Platform / Requests / #208', user: 'Dimas', html: () => `
  ${h1('#208 · Export laporan PDF bulanan', S.cancelled208 ? 'Dibatalkan oleh Dimas · 14 Des 11:20 · request ditutup' : 'Diblokir 11 Des 2026 14:05 · menunggu keputusan manusia', `<div class="row">${RISK('Medium')}${S.cancelled208 ? pill('Dibatalkan', 'neutral', true) : pill(S.resumed ? 'Running · run 4' : 'Blocked', S.resumed ? 'running' : 'blocked', true)}</div>`)}
  ${card('', PROG208())}
  <div class="grid main-side">
    <div class="stack">
      ${card('Apa yang terjadi', `<div class="tl">${ev('AI', 'Coding Agent · run 1', 'Gagal: timeout saat menginstal <code>pdf-lib</code> (batas 60 detik)', '11 Des 12:10')}${ev('Sys', 'Backoff 30 detik', 'Retry otomatis dengan jeda, sesuai policy retry terbatas', '12:11')}${ev('AI', 'Coding Agent · run 2', 'Gagal: error yang sama', '12:12')}${ev('Sys', 'Backoff 2 menit', 'Retry terakhir sebelum batas', '12:14')}${ev('X', 'Run 3 gagal → BLOCKED', 'Batas retry tercapai. Pekerjaan berhenti dan menunggu manusia; tidak ada loop tak terbatas.', '14:05')}${S.resumed ? ev('H', 'Dimas · lanjutkan dengan izin tambahan', 'Timeout instalasi 180 detik untuk request ini saja · alasan tercatat', '14 Des 11:10') + ev('AI', 'Coding Agent · run 4', 'Berjalan dengan izin baru', 'live') : S.cancelled208 ? ev('H', 'Dimas · batalkan #208', `Alasan: ${S.cancelWhy208} · semua agent berhenti · token sementara dicabut · biaya terpakai tercatat`, '14 Des 11:20') : ''}</div>`)}
      ${card('Jenis kegagalan lain & jalurnya', table(['Kegagalan', 'Siapa yang menangani', 'Manusia melihat', 'Agent boleh?'], [
        ['<b>Timeout / error instalasi</b> <span class="small">(kasus #208)</span>', 'Pipeline: retry terbatas sesuai policy → berhenti', 'Layar ini · pilih lanjut / ubah scope / batalkan', 'Retry maks 3×, lalu berhenti menunggu manusia'],
        ['<b>Budget habis</b> <span class="small">(<code>--max-turns</code> · plafon token per task)</span>', 'Pipeline menghentikan run (kill switch) + alert biaya per fitur', 'Blocked · biaya terpakai & sisa budget terlihat', 'Tidak boleh menaikkan budget sendiri — hanya manusia (Admin · Policy)'],
        ['<b>Konflik merge dengan <code>main</code></b>', 'Pipeline: agent rebase + jalankan test ulang; berhenti kalau konflik menyentuh protected files', 'Rework PR · diff konflik · tidak pernah force-push', 'Rebase & test ulang boleh · menyelesaikan konflik di protected tests tidak'],
        ['<b>Injeksi terdeteksi</b> <span class="small">(issue/PR berisi instruksi jahat)</span>', 'Pipeline: run dihentikan, token sementara dicabut, issue diberi label', 'Alert · audit entry · Access denied', 'Tidak — isi issue/PR adalah data, bukan perintah (risiko #1 menurut dokumen riset)'],
      ].map(r => ({ cells: r }))), { sub: 'Empat kelas kegagalan, satu aturan: agent berhenti dan menunggu manusia — tidak pernah memperbaiki sendiri dengan izin baru', right: pill('4 kelas', 'neutral', true) })}
      ${S.cancelled208 ? card('Request dibatalkan', note('blue', '<b>#208 ditutup sebagai dibatalkan.</b> Tidak ada run lanjutan; artifact spec tetap di repo untuk referensi. Kalau nanti butuh lagi, ajukan sebagai request baru dengan scope yang sudah diperbaiki.', 'i') + btn('Ajukan request baru', 'primary', 'intake'), { cls: 'soft' }) : S.resumed ? card('Pemulihan dipilih', note('green', 'Run 4 berjalan dengan izin tambahan. Bila izin tidak dipakai lagi setelah request selesai, ia kedaluwarsa otomatis.', '✓') + btn('Ke Requests', 'primary', 'requests'), { cls: 'green' }) : card('Pilihan pemulihan', `<p class="sub" style="font-size:13px">Hanya manusia yang bisa melanjutkan. Pilih tindakan; sistem mencatat siapa dan alasannya.</p>
        <div class="grid g3">
          <div class="stack" style="gap:8px"><b>Lanjutkan dengan izin tambahan</b><span class="small">Naikkan timeout instalasi ke 180 detik untuk request ini saja.</span>${btn('Lanjutkan', 'primary', null, 'resume')}</div>
          <div class="stack" style="gap:8px"><b>Ubah scope</b><span class="small">Pakai library yang sudah ada di daftar approved (reportkit) — ubah deskripsi request, lalu kirim ulang.</span>${btn('Ubah scope', 'secondary', 'intake')}</div>
          <div class="stack" style="gap:8px"><b>Batalkan</b><span class="small">Ditandai selesai sebagai dibatalkan dengan alasan — keputusan dan alasannya tercatat di audit log.</span>${S.cancelAsk ? `<input id="c208" type="text" placeholder="Alasan pembatalan (opsional)" aria-label="Alasan pembatalan #208">${btn('Konfirmasi batalkan', 'danger', null, 'cancel208')}${btn('Batal', 'ghost', null, 'cancelAskOff')}` : btn('Batalkan', 'secondary', null, 'cancelAsk')}</div>
        </div>`)}
    </div>
    <div class="stack">
      ${card('Atasan & reminder', `${note('amber', `Reminder 24 jam terikirim ke Dimas dan Rina (${H.ROLE.Rina}). Jika 48 jam tidak ditindak, request dieskalasi ke Rina.`)}`, { cls: 'amber' })}
      ${card('Ringkasan', kv([['Stage', S.cancelled208 ? '<code>CLOSED</code>' : S.resumed ? '<code>BUILD</code>' : '<code>BLOCKED</code>'], ['Retry', S.resumed ? '3 + izin tambahan' : '3 dari 3'], ['Artifact', `<code>specs/208-export-pdf-bulanan/</code> · <code>state: ${S.cancelled208 ? 'CLOSED' : S.resumed ? 'BUILD' : 'BLOCKED'}</code>`], ['Biaya run ini', 'Rp 41.200 dari budget Rp 150.000 · 3 run'], ['Diajukan', `Dimas (${H.ROLE.Dimas}), 10 Des`], ['Ditutup', S.cancelled208 ? 'Dimas · 14 Des 11:20 · dibatalkan' : '—']]))}
    </div>
  </div>` };

// Dibagikan ke file layar lain lewat H (index.html Overview memakai DONE217() & NODES217 secara global)
Object.assign(H, { DONE217, NODES217, STG217, UPD217, next217, NEXTCLS, NS217 });
