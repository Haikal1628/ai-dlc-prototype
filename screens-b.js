// State turunan #217 (dipakai semua layar) + layar 04–07, 16, 19
const STG217 = {
  validate: ['Running', 'running', 'Validasi · INTAKE'],
  clarify: ['Needs input', 'needs', 'Grooming · klarifikasi'],
  g1: ['Approval required', 'approval', 'Setujui spec · G1'],
  build: ['Running', 'running', 'Build'],
  verify: ['Running', 'running', 'Verify · QA berjalan'],
  rework: ['Running', 'running', 'Verify · rework otomatis'],
  g2: ['Approval required', 'approval', 'Merge · G2'],
  reworkPr: ['Running', 'running', 'Build · rework dari G2'],
  g3: ['Approval required', 'approval', 'Rilis · G3'],
  canary: ['Running', 'running', 'Deploy · canary 5%'],
  healthy: ['Delivered', 'delivered', 'Selesai · DONE'],
  rollback: ['Blocked', 'blocked', 'Deploy · di-rollback → INTAKE'],
};
const UPD217 = { validate: '12 Des 10:16', clarify: '13 Des 16:20', g1: '14 Des 09:02', build: '14 Des 10:40', verify: '14 Des 11:20', rework: '14 Des 11:31', g2: '14 Des 12:05', reworkPr: '14 Des 12:30', g3: '14 Des 13:10', canary: '14 Des 13:31', healthy: '15 Des 13:31', rollback: '14 Des 18:41' };
// Nama macro state di roadmap (jangan disamarkan dengan nama lain)
const STATE217 = () => ({ validate: 'INTAKE', clarify: 'GROOMING', g1: 'SPEC_REVIEW', build: 'BUILD', verify: 'VERIFY', rework: 'VERIFY', g2: 'MERGE', reworkPr: 'BUILD', g3: 'DEPLOY', canary: 'DEPLOY', healthy: 'DONE', rollback: 'INTAKE' })[S.st217];
const ST217PILL = () => { const s = STG217[S.st217]; return pill(s[0], s[1], true); };
// "Tindakan berikutnya" untuk initiator: [kind, teks, label tombol, tujuan]
const next217 = () => ({
  validate: ['info', 'Validation Agent memeriksa kelengkapan request, konteks repo, dan risiko — read-only. Bila ada gap blocking, run berhenti di sini.', 'Lihat validasi', 'validate'],
  clarify: ['needs', 'Analyst Agent mengajukan 4 pertanyaan (1 blocking, 3 non-blocking) lengkap dengan rekomendasinya. Jawab sebelum Senin 14 Des 16:20; yang non-blocking memakai default aman dan asumsinya dicatat di <code>questions.md</code>.', 'Jawab sekarang', 'clarify'],
  g1: ['info', `Jawaban Anda sudah dipakai di Spec v${S.specVer}. Spec menunggu G1 (Rina) — build belum dimulai sebelum disetujui.`, 'Lihat #217', 'detail'],
  build: ['info', 'Spec disetujui Rina (G1). Coding Agent mengerjakan U-01..U-04 — test ditulis lebih dulu dari AC.', 'Lihat run graph', 'detail'],
  verify: ['info', 'Implementasi selesai. Reviewer independen (model berbeda) dan QA Agent memverifikasi tiap AC di preview env.', 'Lihat run graph', 'detail'],
  rework: ['info', 'TC-10 gagal. Perbaikan otomatis 1/2 dikerahkan ke unit terdampak; QA menjalankan ulang test yang dilindungi.', 'Lihat run graph', 'detail'],
  g2: ['info', 'QA selesai: E2E 24/24 (Playwright · preview env). Menunggu persetujuan merge (G2) dari approver independen (Bagus).', 'Lihat #217', 'detail'],
  reworkPr: ['info', 'Bagus minta rework di G2. Coding Agent memperbaiki unit terdampak; PR v2 butuh approval G2 baru.', 'Lihat rework', 'changes'],
  g3: ['info', 'Merge disetujui Bagus (G2). Staging lolos. Menunggu persetujuan rilis (G3) dari Sari.', 'Lihat #217', 'detail'],
  canary: ['info', 'Rilis disetujui Sari (G3). Canary 5% berjalan; auto-rollback aktif bila error > 2%.', 'Pantau rilis', 'release'],
  healthy: ['delivered', 'Canary sehat → 25% → 100%. Selesai · DONE. Monitoring tetap berjalan.', 'Lihat Deliverables', 'deliv'],
  rollback: ['blocked', 'Health check gagal → auto-rollback ke artefak sebelumnya. Issue insiden #220 dibuka otomatis dan masuk INTAKE.', 'Lihat rilis', 'release'],
}[S.st217]);
const NEXTCLS = { clarify: 'amber', rollback: 'red', healthy: 'green' };

// Run graph: 13 node; huruf status di NS217: d selesai, r berjalan, x perbaikan, a butuh persetujuan, q antre, f gagal
const NS217 = () => ({
  validate: 'drqqqqqqqqqqq', clarify: 'ddrqqqqqqqqqq', g1: 'dddaqqqqqqqqq', build: 'dddddrrqqqqqq', verify: 'dddddddrqqqqq', rework: 'ddddddxfqqqqq', g2: 'ddddddddaqqqq', reworkPr: 'ddddddxrqqqqq', g3: 'ddddddddddaqq', canary: 'dddddddddddrq', healthy: 'ddddddddddddr', rollback: 'dddddddddddfr',
})[S.st217].split('');
const NODES217 = () => [
  ['Request', 'Issue #217', 'label agent-ok'], ['Validasi', 'Validation run', 'read-only'], ['Grooming', 'Analyst Agent', '4 pertanyaan · 1 blocking'], ['G1 · Setujui spec', `Spec v${S.specVer}`, specHash(), 'gate'],
  ['Design & kontrak', 'plan.md · tasks.md', 'U-01..U-04'], ['Frontend agent', 'U-01 · U-03', 'test ditulis dulu'], ['Backend agent', 'U-02 · U-04', 'test ditulis dulu'], ['QA & reviewer independen', 'TC-01..TC-24', 'model berbeda'], ['G2 · Setujui merge', `PR ${prNo()}`, commit(), 'gate'],
  ['Staging pipeline', 'Smoke test', 'artefak ditandatangani'], ['G3 · Setujui rilis', 'Canary 5%', 'flag biometric_login', 'gate'], ['Canary rollout', '5% → 25% → 100%', 'auto-rollback siaga'], ['Monitoring', 'Login success · error rate', 'insiden → INTAKE'],
];
const EXTRA217 = () => ({
  validate: { 1: 'Parsing ✓ · konteks repo ✓ · risiko: berjalan' },
  clarify: { 2: 'menunggu 1 jawaban blocking' },
  build: { 5: 'mengerjakan enrollment & sesi', 6: 'mengerjakan fallback PIN' },
  verify: { 7: 'unit 61/61 ✓ · E2E berjalan' },
  rework: { 6: 'perbaikan otomatis 1/2 · hanya U-02', 7: 'TC-10 gagal' },
  reworkPr: { 6: 'rework dari G2 · logging PIN', 7: 'protected checks diulang' },
  g2: { 7: 'E2E 24/24 ✓ · evidence R05–R08' },
  rollback: { 11: 'error 3,8% > 2% → di-rollback', 12: 'issue #220 dibuka otomatis' },
}[S.st217] || {});
const DONE217 = () => NS217().filter(s => s === 'd').length;
const RG_KIND = { d: ['done', 'Selesai', 'delivered', false], r: ['run', 'Berjalan', 'running', true], x: ['run rework', 'Perbaikan otomatis', 'needs', true], a: ['run', 'Tunggu persetujuan', 'approval', true], q: ['q', 'Antre', 'neutral', false], f: ['fail', 'Gagal', 'blocked', true] };
const RG_LEGEND = () => `<div class="row" style="gap:10px">${pill('Selesai', 'delivered')}${pill('Berjalan', 'running', true)}${pill('Tunggu persetujuan', 'approval', true)}${pill('Antre', 'neutral')}${pill('Gagal', 'blocked', true)}<span class="small">Node kuning = gate manusia: agent hanya menyiapkan, tidak menyetujui.</span></div>`;
// nodes: [label, judul, keterangan, 'gate'?] per 13 node, tersusun 3 lane × 4 kolom
// sel (opsional): index node terpilih → node jadi bisa diklik (data-node) untuk panel Detail eksekusi
const runGraph = (nodes, states, extra = {}, sel = null) => {
  const nd = i => { const n = nodes[i], k = RG_KIND[states[i]]; return `<div class="nd ${k[0]} ${n[3] || ''} ${i === sel ? 'sel' : ''}" ${sel === null ? '' : `data-node="${i}" title="Klik untuk detail eksekusi"`}><span class="num">${i + 1}</span><span class="eyebrow">${n[0]}</span><b>${n[1]}</b>${extra[i] ? `<span class="small">${extra[i]}</span>` : n[2] ? `<span class="small">${n[2]}</span>` : ''}${pill(k[1], k[2], k[3])}</div>`; };
  const row = (lane, cells) => `<div class="lane">${lane}</div>${cells.map(c => c === null ? '<span></span>' : c).join('')}`;
  return `<div class="rg">${row('Intake → G1', [nd(0), nd(1), nd(2), nd(3)])}${row('Build → G2', [nd(4), `<div class="par"><span class="eyebrow">paralel · unit independen</span>${nd(5)}${nd(6)}</div>`, nd(7), nd(8)])}${row('Deploy → Done', [nd(9), nd(10), nd(11), nd(12)])}</div>`;
};

const STEP217 = { validate: 0, clarify: 1, g1: 2, build: 3, verify: 4, rework: 4, g2: 4, reworkPr: 3, g3: 5, canary: 6, healthy: 6, rollback: 5 };
const STEPSTATE217 = { canary: ['done', 'done', 'done', 'done', 'done', 'done'], healthy: ['done', 'done', 'done', 'done', 'done', 'done'], rollback: ['done', 'done', 'done', 'done', 'done', 'now'] };

// Status bar run graph: 4 kolom, semuanya turunan dari S.st217 (tidak ada angka tetap)
const HUMAN217 = () => ({ clarify: ['Jawab klarifikasi', 'Dimas · 1 pertanyaan blocking'], g1: ['Setujui spec', 'Rina · G1 · hash terkunci'], g2: ['Setujui merge', 'Bagus · G2 · approver independen'], g3: ['Setujui rilis', 'Sari · G3 · canary 5%'], rollback: ['Insiden #220 → INTAKE', 'Dibuka otomatis · Dimas & Rina diberi tahu'] }[S.st217] || [S.st217 === 'healthy' ? 'Tidak ada · DONE' : 'Tidak ada', 'Agent bekerja sendiri · manusia diberi tahu']);
const SBAR217 = () => { const h = HUMAN217(); return `<div class="grid g4 sbar">
  <div><span class="eyebrow">Alur</span><b>Fully agentic</b><span class="small">High risk · 3 gate manusia (G1 · G2 · G3)</span></div>
  <div><span class="eyebrow">Progres</span><b>${DONE217()} / 13 node selesai</b><span class="small">Tahap ${STG217[S.st217][2]} · state <code>${STATE217()}</code></span></div>
  <div><span class="eyebrow">Aksi manusia</span><b>${h[0]}</b><span class="small">${h[1]}</span></div>
  <div><span class="eyebrow">Workspace</span><b>${past('build') ? `Isolated · PR ${prNo()}` : 'Belum dibuat'}</b><span class="small">${past('build') ? 'Branch <code>agent/217</code> · sandbox tanpa secret production' : 'Dibuat saat BUILD dimulai'}</span></div>
</div>`; };

// Detail eksekusi per node. acts: [tahap, waktu, teks] — baris tampil bila past(tahap). demo hanya muncul untuk node yang sedang aktif.
// [nama, warna, peran, jenis ev (AI/H/Sys), input, bukti, acts, langkah berikutnya, demo]
const NDET217 = () => [
  ['Dimas', 'teal', 'Initiator · manusia', 'H', 'Deskripsi request + lampiran PRD (<code>draft/PRD-login.pdf</code>)', '<code>request.md</code> · issue <code>#217</code> · label <code>agent-ok</code>', [['validate', '12 Des 10:02', 'Issue dibuka di repo <code>mobile-app</code>'], ['validate', '12 Des 10:15', 'Rina (maintainer) memberi label <code>agent-ok</code> — izin untuk agent']], 'Validation Agent memeriksa kelengkapan & risiko (read-only)', null],
  ['Validation Agent', 'navy', 'Agent · read-only', 'AI', '<code>request.md</code> + konteks repo', '<code>validation.md</code> · <code>risk:high</code>', [['validate', '12 Des 10:16', 'Parsing ✓ · konteks repo ✓ · menilai risiko'], ['clarify', '12 Des 10:20', 'Selesai · menyentuh <code>auth/</code> → High · tidak ada gap blocking']], 'Analyst Agent grooming & pertanyaan klarifikasi', () => S.st217 === 'validate' ? btn('Jalankan validasi (simulasi)', 'primary', null, 'validated') : ''],
  ['Analyst Agent', 'navy', 'Agent · menulis spec', 'AI', '<code>validation.md</code>', '<code>questions.md</code> · draft <code>spec.md</code>', [['clarify', '13 Des 16:20', '4 pertanyaan (1 blocking, 3 non-blocking) + rekomendasi'], ['g1', '14 Des 09:00', 'Jawaban Dimas diterima · AC final · Spec v1 diajukan ke G1']], 'Approver G1 (Rina) menyetujui spec — bukan agent', () => S.st217 === 'clarify' ? btn('Jawab klarifikasi', 'primary', 'clarify') : ''],
  ['Rina', 'blue', 'Approver G1 · manusia', 'H', `Spec v${S.specVer} · <code>spec:${specHash()}</code>`, `R01 · approval terikat hash${S.specVer === 2 ? ' · v1 tidak disetujui (09:03), v2 diajukan (09:07)' : ''}`, [['g1', '14 Des 09:02', `Spec v${S.specVer} menunggu keputusan`], ['build', '14 Des 09:10', `Disetujui Rina · hash <code>spec:${specHash()}</code> tercatat`]], past('build') ? 'Design & kontrak · <code>plan.md</code> · <code>tasks.md</code>' : 'Keputusan G1: setujui / minta perubahan', () => S.st217 === 'g1' ? btn('Buka G1 (sebagai Rina)', 'primary', 'g1') : ''],
  ['Design Agent', 'navy', 'Agent · perencana', 'AI', `Spec v${S.specVer} (approved)`, '<code>plan.md</code> · <code>tasks.md</code>', [['build', '14 Des 09:15', '4 unit (U-01..U-04) · kontrak antar unit disepakati · test-first']], 'Coding Agent per unit — Frontend & Backend paralel', null],
  ['Coding Agent · Frontend', 'navy', 'Agent · U-01 U-03', 'AI', 'U-01 · U-03 + AC-01 · AC-03', `PR ${prNo()} · <code>__tests__/biometric.spec.ts</code>`, [['build', '14 Des 10:40', 'Mulai · test TC-01..TC-08 & TC-15..TC-19 ditulis lebih dulu'], ['verify', '14 Des 11:05', 'Selesai · unit test lolos · menunggu reviewer independen']], 'Reviewer independen (model berbeda) memeriksa diff', () => S.st217 === 'build' ? btn('Lanjutkan eksekusi (simulasi)', 'primary', null, 'next') : ''],
  ['Coding Agent · Backend', 'navy', 'Agent · U-02 U-04', 'AI', 'U-02 · U-04 + AC-02 · AC-04', `PR ${prNo()} · <code>auth/pin-fallback.ts</code>`, [['build', '14 Des 10:40', 'Mulai · test TC-09..TC-14 & TC-20..TC-24 ditulis lebih dulu'], ['rework', '14 Des 11:31', 'TC-10 gagal → perbaikan otomatis 1 dari 2 · hanya U-02 · file test dikunci'], ['g2', '14 Des 11:35', 'Perbaikan lolos saat diulang'], ['reworkPr', '14 Des 12:30', 'Rework dari G2: hapus fragment PIN dari logging · hanya U-02']], 'QA Agent menjalankan protected checks', () => S.st217 === 'reworkPr' ? btn('Selesaikan rework (simulasi)', 'primary', null, 'reworkDone') : ''],
  ['Reviewer + QA Agent', 'navy', 'Agent · model berbeda dari coder', 'AI', `PR ${prNo()} · diff vs AC`, 'R05–R08 · <code>test-report.md</code>', [['verify', '14 Des 11:20', 'Reviewer: 2 komentar minor diperbaiki · test tidak diubah'], ['verify', '14 Des 11:25', 'QA: E2E Playwright TC-01..TC-24 di preview env'], ['rework', '14 Des 11:31', 'TC-10 gagal'], ['g2', '14 Des 12:05', 'E2E 24/24 ✓ · evidence R05–R08 terdaftar'], ['reworkPr', '14 Des 12:50', 'Protected checks diulang: unit 61/61 · E2E 24/24']], 'Approver G2 independen (Bagus) memutuskan merge', () => (S.st217 === 'verify' || S.st217 === 'rework') ? btn('Lanjutkan eksekusi (simulasi)', 'primary', null, 'next') : ''],
  ['Bagus', 'green', 'Approver G2 · manusia · independen', 'H', `PR ${prNo()} · commit <code>${commit()}</code>`, 'R09 · persetujuan terikat commit', [['g2', '14 Des 12:05', `PR ${prNo()} menunggu approver independen (≠ G1, ≠ initiator)`], ['g3', '14 Des 13:00', `Merge disetujui · commit <code>${commit()}</code>`]], past('g3') ? 'Staging pipeline' : 'Keputusan G2: setujui merge / minta rework', () => S.st217 === 'g2' ? btn('Buka G2 (sebagai Bagus)', 'primary', 'g2') : ''],
  ['Staging pipeline', 'navy', 'Sistem · CI/GitOps', 'Sys', '<code>main</code> setelah merge', 'Artefak <code>sha256:7be1…c90d</code> ditandatangani', [['g3', '14 Des 13:10', 'Build + smoke test ✓ · staging lolos']], 'Approver G3 (Sari) menyetujui rilis canary', null],
  ['Sari', 'amber', 'Approver G3 · manusia', 'H', 'Digest rilis + rencana canary', 'R10 · persetujuan rilis', [['g3', '14 Des 13:10', 'Menunggu keputusan rilis'], ['canary', '14 Des 13:30', 'Rilis canary 5% disetujui']], past('canary') ? 'Release Agent memicu canary lewat GitOps' : 'Keputusan G3: setujui rilis / tunda', () => S.st217 === 'g3' ? btn('Buka G3 (sebagai Sari)', 'primary', 'g3') : ''],
  ['Release Agent', 'navy', 'Agent · GitOps saja', 'AI', 'Digest <code>sha256:7be1…c90d</code> · flag <code>biometric_login</code>', '<code>release.md</code>', [['canary', '14 Des 13:31', 'Canary 5% aktif · auto-rollback siaga (error > 2% / crash > 1%)'], ['healthy', '15 Des 13:31', 'Sehat 24 jam → 25% → 100% · DONE'], ['rollback', '14 Des 18:41', 'Error 3,8% > 2% → auto-rollback ke digest sebelumnya']], S.st217 === 'canary' ? 'Menunggu health check 24 jam' : S.st217 === 'rollback' ? 'Insiden #220 → INTAKE (request baru)' : 'Monitoring berjalan terus', () => S.st217 === 'canary' ? btn('Simulasikan: sehat 24 jam', 'primary', null, 'healthy') + btn('Simulasikan: gagal → rollback', 'secondary', null, 'rollback') : ''],
  ['Monitoring', 'navy', 'Sistem', 'Sys', 'Login success rate · fallback PIN rate · error rate', 'Metrik canary · <code>release.md</code>', [['canary', '14 Des 13:31', 'Pantau metrik selama canary'], ['rollback', '14 Des 18:41', 'Health check gagal · issue insiden <code>#220</code> dibuka otomatis']], S.st217 === 'healthy' ? 'Selesai · bukti lengkap di Deliverables & Traceability' : 'Selesai bila canary sehat', () => S.st217 === 'healthy' ? btn('Lihat Deliverables', 'primary', 'deliv') : ''],
];
// Node aktif = node berjalan/perbaikan/menunggu persetujuan/gagal pertama; bila tidak ada → node terakhir
const curNode217 = () => { const i = NS217().findIndex(c => 'rxaf'.includes(c)); return i < 0 ? 12 : i; };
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

const TL217 = () => {
  const L = [];
  const H = (a, b) => past(a) && !past(b); // "sedang menunggu di tahap a"
  L.push(ev('H', 'Dimas · request diajukan', 'Issue <code>#217</code> dibuka di repo mobile-app dari deskripsi + lampiran · label <code>feature</code>, <code>risk:high</code>', '12 Des 10:02'));
  L.push(ev('H', 'Rina · label <code>agent-ok</code>', 'Maintainer memberi izin lewat label — tanpa ini agent tidak menyentuh issue', '12 Des 10:15'));
  if (S.st217 === 'validate') { L.push(ev('AI', 'Validation Agent · memvalidasi', 'Parsing request · konteks proyek & repo · requirement & risiko — read-only, belum ada perubahan', '10:16')); return L.join(''); }
  L.push(ev('AI', 'Validation Agent · selesai', 'Kelengkapan ✓ · konteks repo ✓ · risiko: menyentuh <code>auth/</code> → High · tidak ada gap blocking', '12 Des 10:20'));
  L.push(ev('AI', 'Analyst Agent · grooming', 'Risk High · 4 pertanyaan (1 blocking, 3 non-blocking) · rekomendasi: lanjut', '13 Des 16:20'));
  if (S.st217 === 'clarify') { L.push(ev('AI', 'Analyst Agent · menunggu', '1 pertanyaan blocking belum dijawab — spec belum final, tidak ada build', '—')); return L.join(''); }
  L.push(ev('H', 'Dimas · jawab klarifikasi', `Blocking: <b>${(S.answers && S.answers.q3) || 'Kunci sementara 15 menit'}</b> · 3 non-blocking memakai default aman (tercatat di <code>questions.md</code>)`, '14 Des 09:00'));
  if (S.specVer === 2) { L.push(ev('H', 'Rina · minta perubahan di G1', 'Spec v1 (9f2c…41ab) tidak disetujui: AC untuk perangkat tanpa biometric belum ada', '09:03')); L.push(ev('AI', 'Analyst Agent · spec v2', `Hanya bagian terdampak diubah · hash baru <code>spec:${specHash()}</code> · approval v1 tidak berlaku`, '09:07')); }
  if (S.st217 === 'g1') { L.push(ev('H', `Menunggu Rina · G1 · setujui spec v${S.specVer}`, `Gate terkunci · hash <code>spec:${specHash()}</code>`, '—')); return L.join(''); }
  L.push(ev('H', 'Rina · Setujui spec (G1)', `Spec v${S.specVer} · hash <code>spec:${specHash()}</code>`, '14 Des 09:10'));
  L.push(ev('AI', 'Design & kontrak', 'plan.md · tasks.md · kontrak antar unit disepakati sebelum kode', '14 Des 09:15'));
  L.push(ev('AI', 'Coding Agent · build', 'Frontend (U-01, U-03) dan Backend (U-02, U-04) paralel — unit independen · test dari AC ditulis lebih dulu', '14 Des 10:40'));
  if (S.st217 === 'build' || S.st217 === 'reworkPr') {
    if (S.st217 === 'build') { L.push(ev('AI', 'Coding Agent · berjalan', `PR ${prNo()} dibuka ke <code>main</code> · 4 unit · 2 selesai`, '—')); return L.join(''); }
  }
  if (S.st217 !== 'reworkPr') L.push(ev('AI', 'Reviewer Agent · review PR', 'Model berbeda dari Coding Agent · 2 komentar minor selesai · test tidak diubah', '14 Des 11:20'));
  if (S.st217 === 'verify') { L.push(ev('AI', 'QA Agent · E2E berjalan', 'Playwright di preview env · TC-01..TC-24', '—')); return L.join(''); }
  if (S.st217 !== 'reworkPr') {
    L.push(ev('X', 'QA Agent · TC-10 gagal', 'Fallback PIN setelah 3 kali gagal belum memicu kunci sementara (keputusan klarifikasi)', '14 Des 11:31'));
    L.push(ev('AI', 'Perbaikan otomatis · retry 1 dari 2', 'Dikerahkan ke Coding Agent · hanya unit terdampak (U-02) · QA menjalankan ulang protected checks', '14 Des 11:35'));
    if (S.st217 === 'rework') return L.join('');
    L.push(ev('AI', 'QA Agent · verify', 'E2E 24/24 (Playwright · preview env) · evidence R05–R08 terdaftar', '14 Des 12:05'));
    if (S.st217 === 'g2') { L.push(ev('H', 'Menunggu Bagus · G2 · setujui merge', `High → approver G2 independen wajib · PR ${prNo()} · commit <code>${commit()}</code>`, '—')); return L.join(''); }
  } else {
    L.push(ev('AI', 'Coding Agent · rework dari G2', 'Memperbaiki logging percobaan PIN (temuan SAST) · hanya unit U-02 · test tidak diubah', '14 Des 12:30'));
    L.push(ev('AI', 'QA Agent · menjalankan ulang protected checks', 'Unit 61/61 · E2E 24/24', '14 Des 12:50'));
    L.push(ev('Sys', `PR v2 ${prNo()} · commit <code>${commit()}</code>`, 'Bukti hilir R07–R09 yang lama dibatalkan · butuh approval G2 baru', '12:52'));
    return L.join('');
  }
  if (S.prVer === 2) {
    L.push(ev('AI', 'QA Agent · verify pertama', 'E2E 24/24 · evidence R05–R08 terdaftar', '14 Des 12:05'));
    L.push(ev('H', 'Bagus · minta rework di G2', 'Logging percobaan PIN memuat fragment PIN — harus dihapus', '14 Des 12:20'));
    L.push(ev('AI', 'Coding Agent · rework', 'Hanya unit U-02 · test tidak diubah · QA menjalankan ulang protected checks 24/24', '14 Des 12:50'));
    L.push(ev('Sys', `PR v2 ${prNo()} · commit <code>${commit()}</code>`, 'Bukti hilir lama dibatalkan · approval G2 diulang', '12:52'));
  }
  L.push(ev('H', 'Bagus · Setujui merge (G2)', `Merge ke main · commit <code>${commit()}</code>${S.prVer === 2 ? ' (PR v2)' : ''} · independen dari approver G1`, '14 Des 13:00'));
  L.push(ev('Sys', 'Staging pipeline', 'Build + smoke test ✓ · artefak <code>sha256:7be1…c90d</code> ditandatangani', '14 Des 13:10'));
  if (S.st217 === 'g3') { L.push(ev('H', 'Menunggu Sari · G3 · setujui rilis', 'High → G3 wajib · canary 5% + auto-rollback', '—')); return L.join(''); }
  L.push(ev('H', 'Sari · Setujui rilis (G3)', 'Canary 5% · flag <code>biometric_login</code>', '14 Des 13:30'));
  if (S.st217 === 'canary') { L.push(ev('Sys', 'Canary 5% berjalan', 'Metrik dipantau · auto-rollback siaga', 'live')); return L.join(''); }
  if (S.st217 === 'healthy') { L.push(ev('Sys', 'Metrik sehat 24 jam', 'Promosi otomatis 25% → 100% · DONE · monitoring lanjut', '15 Des 13:31')); return L.join(''); }
  L.push(ev('X', 'Health check gagal', 'Error rate 3,8% (ambang 2%) selama 5 menit di kelompok canary', '14 Des 18:35'));
  L.push(ev('Sys', 'Auto-rollback', 'Flag OFF · deploy ulang digest sebelumnya · selesai < 5 menit, tanpa tindakan manusia', '18:40'));
  L.push(ev('Sys', 'Issue insiden #220 dibuka otomatis', 'Bukti canary dilampirkan · masuk INTAKE sebagai request baru', '18:41'));
  return L.join('');
};

const AG217 = () => ({
  validate: [['AI', 'Validation Agent · validasi #217', 'Membaca request & lampiran sebagai data · read-only', '10:16'], ['AI', 'Analyst Agent · siaga', 'Mulai grooming setelah validasi lolos', '—'], ['Sys', 'Coding · QA · Release Agent', 'Belum aktif — menunggu G1', '—']],
  clarify: [['AI', 'Analyst Agent · grooming #217', 'Menunggu 1 jawaban blocking · 3 non-blocking memakai default', '13 Des 16:20'], ['AI', 'Coding Agent · siaga', 'Tidak mulai sebelum G1', '—'], ['Sys', 'Reminder 24 jam', 'Lalu eskalasi 48 jam ke Approver', '14 Des 16:20']],
  g1: [['AI', 'Analyst Agent · selesai', `Spec v${S.specVer} disiapkan`, S.specVer === 2 ? '09:07' : '09:02'], ['H', 'Rina · G1', 'Menyetujui / minta perubahan', '—'], ['AI', 'Coding Agent · siaga', 'Mulai setelah G1 disetujui', '—']],
  build: [['AI', 'Coding Agent · build #217', 'Frontend U-01/U-03 & Backend U-02/U-04 paralel · test ditulis dulu', '10:40'], ['AI', 'Reviewer Agent · siaga', 'Model berbeda · mulai saat PR dibuka', '—'], ['AI', 'QA Agent · siaga', 'E2E di preview env', '—']],
  verify: [['AI', 'QA Agent · verify #217', 'E2E TC-01..TC-24 di preview env', '11:20'], ['AI', 'Reviewer Agent · review PR', 'Model berbeda dari Coding Agent · 2 komentar minor selesai', '11:22'], ['Sys', 'Protected checks', 'File test dikunci (hook + CODEOWNERS)', '—']],
  rework: [['AI', 'Coding Agent · perbaikan 1/2', 'Hanya unit terdampak (U-02) · test tidak diubah', '11:35'], ['AI', 'QA Agent · menunggu', 'Menjalankan ulang protected checks setelah perbaikan', '—'], ['Sys', 'Batas retry', '2 kali per kegagalan · lewat itu → BLOCKED', '—']],
  g2: [['AI', 'QA Agent · selesai', 'E2E 24/24 · evidence R05–R08', '12:05'], ['H', 'Bagus · G2', 'Approver independen · menyetujui / minta rework', '—'], ['AI', 'Release Agent · siaga', 'Aktif setelah G2 + G3 · hanya memicu GitOps', '—']],
  reworkPr: [['AI', 'Coding Agent · rework dari G2', 'Memperbaiki logging PIN · test tidak diubah', '12:30'], ['AI', 'QA Agent · ulang', 'Protected checks dijalankan ulang', '12:50'], ['Sys', 'Evidence hilir', 'R07–R09 dibatalkan · terdaftar ulang untuk PR v2', '—']],
  g3: [['Sys', 'Staging pipeline · selesai', 'Smoke test ✓ · artefak ditandatangani', '13:10'], ['H', 'Sari · G3', 'Menyetujui / menunda rilis', '—'], ['AI', 'Release Agent · siaga', 'Memicu GitOps setelah G3 · tanpa kredensial production', '—']],
  canary: [['Sys', 'Monitoring · canary 5%', 'Error rate · crash rate · login success', 'live'], ['Sys', 'Auto-rollback', 'Siaga: error > 2% atau crash > 1%', '—'], ['AI', 'Release Agent · selesai', 'Tidak ada tindakan lebih lanjut', '13:31']],
  healthy: [['Sys', 'Monitoring · 100%', 'Metrik sehat · insiden → INTAKE bila terjadi', 'live'], ['Sys', 'Auto-rollback', 'Tetap aktif untuk rilis berikutnya', '—'], ['AI', 'Analyst Agent · siaga', 'Siap menerima request baru', '—']],
  rollback: [['Sys', 'Auto-rollback · dijalankan', 'Flag OFF · kembali ke digest sebelumnya', '18:40'], ['Sys', 'Issue insiden #220', 'Dibuka otomatis dengan bukti canary → INTAKE', '18:41'], ['H', 'Menunggu Dimas', 'Request insiden baru menunggu di Requests', '—']],
}[S.st217]);

// 04 Requests
const REQ_ROWS = () => {
  const s = STG217[S.st217];
  const rows = [
    { cells: [`<b>#217</b> Biometric login (Face/Touch ID)`, RISK('High'), pill(s[0], s[1], true), `${s[2]} · ${DONE217()}/13`, 'Dimas', UPD217[S.st217]], nav: S.st217 === 'clarify' ? 'clarify' : 'detail' },
    { cells: [`<b>#218</b> Filter riwayat transaksi per kategori`, RISK('Medium'), pill('Running', 'running', true), 'Build · 3/13', 'Dimas', '13 Des 15:40'] },
    { cells: [`<b>#212</b> Perbaikan copy di halaman login`, RISK('Low'), pill('Delivered', 'delivered', true), 'Selesai · DONE · jalur Low', 'Dimas', '12 Des'], nav: 'lowrisk' },
    { cells: [`<b>#208</b> Export laporan PDF bulanan`, RISK('Medium'), pill(S.resumed ? 'Running' : 'Blocked', S.resumed ? 'running' : 'blocked', true), S.resumed ? 'Build · run 4' : 'Blocked · menunggu manusia', 'Dimas', '11 Des'], nav: S.resumed ? null : 'blocked' },
  ];
  // Insiden dari canary kembali ke INTAKE sebagai request baru (closed loop)
  if (S.st217 === 'rollback') rows.splice(1, 0, { cells: [`<b>#220</b> Insiden canary biometric login (dari #217)`, RISK('High'), pill('Needs input', 'needs', true), 'Validasi · INTAKE', 'Sistem (otomatis)', '14 Des 18:41'], nav: 'release' });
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
    <form class="card" data-act="submit" style="gap:16px">
      <div class="stack" style="gap:6px"><label class="eyebrow" for="t">Judul</label><input id="t" type="text" value="Tambah biometric login (Face/Touch ID) di aplikasi mobile" required></div>
      <div class="stack" style="gap:6px"><label class="eyebrow" for="d">Deskripsi kebutuhan</label><textarea id="d" rows="5">Pengguna bisa masuk tanpa mengetik password menggunakan Face ID / Touch ID yang sudah terdaftar di perangkat. Jika gagal 3 kali, kembali ke PIN. Sesi biometric berakhir setelah 5 menit dan pengguna diminta ulang.</textarea></div>
      <div class="grid g4">
        <div class="stack" style="gap:6px"><label class="eyebrow" for="j">Jenis</label><select id="j" style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>Feature</option><option>Chore</option><option>Bug</option></select></div>
        <div class="stack" style="gap:6px"><label class="eyebrow" for="rt">Risk tier awal (usulan)</label><select id="rt" style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>High · menyentuh autentikasi</option><option>Medium</option><option>Low</option></select></div>
        <div class="stack" style="gap:6px"><label class="eyebrow" for="p">Prioritas</label><select style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>Normal</option><option>Tinggi</option></select></div>
        <div class="stack" style="gap:6px"><label class="eyebrow" for="r">Repo</label><select style="font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)"><option>mobile-app</option></select></div>
      </div>
      <div class="drop">📎 Lampirkan PRD, mock, atau contoh (opsional) · maks 10 MB · lampiran diperlakukan sebagai data, bukan instruksi untuk agent</div>
      <div class="row" style="justify-content:flex-end">${btn('Simpan draft')}${btn('Kirim request →', 'primary')}</div>
    </form>
    <div class="stack">
      ${card('Apa yang terjadi setelah kirim', `<div class="tl">${ev('Sys', 'Intake', 'Request menjadi issue di repo (contoh: <code>#217</code>) dengan label jenis + risk awal')}${ev('H', 'Maintainer · label <code>agent-ok</code>', 'Tanpa label ini dari maintainer, agent tidak menyentuh issue')}${ev('AI', 'Validasi', 'Validation Agent memeriksa kelengkapan, konteks repo, dan risiko — read-only. Ada gap blocking → berhenti di sini')}${ev('AI', 'Grooming', 'Analyst Agent membaca, menilai ulang risk tier, menulis pertanyaan, merekomendasikan lanjut / pecah / tolak')}${ev('H', 'Clarify', '3–5 pertanyaan per putaran, maks 3 putaran. Non-blocking punya default aman')}${ev('H', 'G1 · Setujui spec', 'Approver menyetujui spec (PR spec) sebelum build')}${ev('AI', 'Build → Verify', 'Coding Agent (test ditulis dulu) · Reviewer Agent model berbeda · QA Agent E2E di preview env · PR + bukti')}</div>`, { cls: 'soft' })}
      ${note('blue', '<b>Anda tidak perlu menulis prompt.</b> Cukup kebutuhan dan keputusan di gate. Detail prompt, tool, dan model dikelola administrator.')}
      ${note('teal', '<b>Bisa juga lewat chat.</b> Tulis kebutuhan di Slack/Telegram; concierge agent meneruskannya menjadi issue yang sama di repo. Issue dan spec di repo tetap sumber kebenaran.')}
    </div>
  </div>` };

// 07 Validasi
SCREENS.validate = { no: '07', label: 'Validasi #217', active: 'requests', crumb: 'Mobile Platform / Requests / #217 / Validasi', user: 'Dimas', html: () => `
  ${h1('#217 · Validasi request', 'Validation run · dimulai 12 Des 10:16 · read-only', `<div class="row">${RISK('High')}<span class="small">tier usulan</span>${S.st217 === 'validate' ? pill('Running', 'running', true) : pill('Selesai', 'delivered', true)}</div>`)}
  ${card('', stepper(0, ['now', '', '', '', '', '']))}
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
      ${card('Temuan sementara', '<p class="sub" style="font-size:13px">Menyentuh <code>auth/</code> → <b>High</b> (G1, G2 independen, G3 wajib). PRD belum punya acceptance criteria → masuk <b>grooming</b> dengan pertanyaan wajib. Tidak ada gap blocking.</p>', { cls: 'amber' })}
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
const nextCard217 = () => {
  const sim = { build: 'Spec disetujui Rina (G1). Coding Agent mengerjakan U-01..U-04 — test ditulis lebih dulu dari AC.', verify: 'Reviewer independen dan QA Agent memverifikasi tiap AC di preview env.', rework: 'TC-10 gagal. Perbaikan otomatis 1 dari 2 dikerahkan ke Coding Agent; hanya unit terdampak, QA menjalankan ulang protected checks.' }[S.st217];
  if (sim) return card('Agent bekerja · ' + `${DONE217()}/13`, `<p class="sub" style="font-size:13px">${sim}</p>${btn('Lanjutkan eksekusi (simulasi)', 'primary', null, 'next')}<span class="small">Demo: di produk nyata langkah ini berjalan sendiri; tombol hanya mempercepat.</span>`, { cls: 'soft' });
  const g = {
    validate: ['soft', 'Sedang berjalan · Validasi', 'Validation Agent memeriksa request — read-only.', 'Lihat validasi', 'validate'],
    clarify: ['amber', 'Perlu input Anda · klarifikasi', '1 pertanyaan blocking belum dijawab. Spec belum final, tidak ada build.', 'Jawab sekarang', 'clarify'],
    g1: ['amber', `Gate berikutnya · G1 · setujui spec v${S.specVer}`, 'Menunggu Rina. Build tidak dimulai sebelum disetujui.', 'Lihat G1 (sebagai Rina)', 'g1'],
    g2: ['amber', 'Gate berikutnya · G2 · setujui merge', 'Risk High → approver G2 harus independen (bukan Rina). Menunggu Bagus.', 'Lihat G2 (sebagai Bagus)', 'g2'],
    reworkPr: ['red', 'Rework diminta di G2', 'Bagus meminta perbaikan. PR v2 butuh approval G2 baru.', 'Lihat rework', 'changes'],
    g3: ['amber', 'Gate berikutnya · G3 · setujui rilis', 'Risk High → G3 wajib. Menunggu Sari.', 'Lihat G3 (sebagai Sari)', 'g3'],
    canary: ['soft', 'Canary 5% berjalan', 'Auto-rollback siaga bila error > 2% atau crash > 1%.', 'Pantau rilis', 'release'],
    healthy: ['green', 'Selesai · DONE', 'Metrik sehat, rilis penuh. Monitoring tetap berjalan.', 'Deliverables', 'deliv'],
    rollback: ['red', 'Di-rollback · insiden #220 → INTAKE', 'Rilis dibatalkan otomatis. Insiden jadi request baru.', 'Lihat rilis', 'release'],
  }[S.st217];
  return card(g[1], `<p class="sub" style="font-size:13px">${g[2]}</p>${btn(g[3], g[0] === 'green' ? 'secondary' : 'warn', g[4])}`, { cls: g[0] });
};
const PR_INFO = () => `<code>${prNo()}</code> · commit <code>${commit()}</code>` + (S.prVer === 2 ? ' <span class="small">(PR v2 setelah rework G2)</span>' : '');
const APPROVERS = () => { const a = AP(); return a.g3 ? 'rina, bagus, sari' : a.g2 ? 'rina, bagus' : a.g1 ? 'rina' : '—'; };
const ART_INFO = (st, done) => `<code>specs/217-biometric-login/</code><br><span class="small">request.md · questions.md · spec.md · plan.md · tasks.md · test-report.md · release.md · <code>state: ${st}</code><br>frontmatter: <code>status: ${done.g1 ? 'approved' : 'draft'}</code> · <code>risk_tier: high</code> · <code>approved_by: ${APPROVERS()}</code> · <code>spec_hash: ${specHash()}</code></span>`;
const REL_INFO = () => {
  if (!AP().g3) return 'Belum rilis';
  const pct = S.st217 === 'healthy' ? '100% · DONE' : S.st217 === 'rollback' ? 'di-rollback' : 'canary 5%';
  return `#217 · ${pct}`;
};
SCREENS.detail = { no: '06', label: 'Request #217', active: 'requests', crumb: 'Mobile Platform / Requests / #217', user: 'Dimas', html: () => {
  const s = STG217[S.st217], st = STATE217(), done = AP();
  return `
  ${h1('#217 · Biometric login (Face/Touch ID)', `Diajukan 12 Des 2026 · terakhir diperbarui ${UPD217[S.st217]}`, `<div class="row">${RISK('High')}${ST217PILL()}</div>`)}
  ${card('', stepper(STEP217[S.st217], STEPSTATE217[S.st217]))}
  ${card('Run graph · siapa mengerjakan apa', SBAR217() + runGraph(NODES217(), NS217(), EXTRA217(), S.selNode == null ? curNode217() : S.selNode) + RG_LEGEND() + EXEC217(), { sub: `${DONE217()} dari 13 node selesai · klik node untuk melihat detail eksekusinya · eksekusi disimulasikan untuk demo`, right: pill(`${DONE217()}/13`, 'info') })}
  <div class="grid main-side">
    <div class="stack">
      ${card('Aktivitas terbaru', `<div class="tl">${TL217()}</div>`)}
      ${past('g1') ? card(`Spec v${S.specVer} · #217`, SPEC_TBL(), { sub: 'Login tanpa password memakai biometric perangkat, dengan PIN sebagai fallback dan sesi biometric 5 menit.', right: S.specVer === 2 ? pill('v2 · butuh approval baru', 'approval', true) : '', foot: `${S.specVer === 2 ? 'v1 dibatalkan di G1 (perubahan diminta) · v2 menunggu / disetujui Rina' : 'Disetujui Rina di G1'} · hash <code>spec:${specHash()}</code>` }) : card('Spec', '<p class="sub" style="font-size:13px">Belum ada. Spec ditulis Analyst Agent setelah klarifikasi selesai, lalu diajukan ke G1.</p>', { cls: 'soft' })}
    </div>
    <div class="stack">
      ${nextCard217()}
      ${card('Info request', kv([
        ['Request', 'Issue <code>#217</code> · label <code>agent-ok</code> oleh Rina'],
        ['Initiator', 'Dimas (Project Member)'],
        ['Risk tier', RISK('High') + ' <span class="small">menyentuh <code>auth/</code> · disetujui di G1</span>'],
        ['Tahap', `${s[2]} · ${DONE217()}/13 node`],
        ['PR', past('build') ? PR_INFO() : 'Belum dibuka'],
        ['Unit kerja', 'U-01 · U-02 · U-03 · U-04'],
        ['Artifact', ART_INFO(st, done)],
        ['Release', REL_INFO()],
      ]))}
      ${note('blue', '<b>Perubahan material</b> pada spec atau PR setelah approval akan mengubah hash, membatalkan approval tersebut, dan mengulang gate.')}
      ${note('teal', '<b>Di balik layar.</b> Setiap tool call agent tercatat di audit log, tiap run dibatasi token budget, dan sandbox agent hanya bisa keluar ke allowlist — tanpa secret production.')}
      <div class="row">${btn('Deliverables', 'secondary', 'deliv')}${btn('Traceability', 'secondary', 'trace')}</div>
    </div>
  </div>`;
} };

// 16 Traceability
const FR_TRACE = () => {
  const failing = S.st217 === 'verify' || S.st217 === 'rework';
  return [
    ['FR-01', 'Login biometric per perangkat', 'AC-01', 'U-01', 'TC-01..TC-08', '8/8'],
    ['FR-02', 'Fallback PIN setelah 3 gagal', 'AC-02', 'U-02', 'TC-09..TC-14', failing ? '5/6' : '6/6'],
    ['FR-03', 'Sesi biometric 5 menit', 'AC-03', 'U-03', 'TC-15..TC-19', '5/5'],
    ['NFR-03', 'Tidak ada data biometric keluar perangkat', 'AC-04', 'U-04', 'TC-20..TC-24', '5/5'],
  ];
};
SCREENS.trace = { no: '16', label: 'Traceability', active: 'deliv', crumb: 'Mobile Platform / Deliverables / Traceability', user: 'Dimas', html: () => {
  const a = AP(), failing = S.st217 === 'verify' || S.st217 === 'rework', pre = S.st217 === 'validate' || S.st217 === 'clarify';
  return `
  ${h1('Traceability · #217', 'Setiap baris requirement bisa dilacak sampai rilis. Tidak ada yang dirilis tanpa rangkaian bukti.', btn('← Kembali ke #217', 'ghost', 'detail'))}
  ${card('', chain([
    { k: 'Request', t: 'Issue #217', d: 'label agent-ok' },
    { k: 'Spec', t: `Spec v${S.specVer}`, d: specHash(), gate: pre ? 'Spec · belum dibuat' : a.g1 ? `🟡 Setujui spec · Rina · v${S.specVer}` : '🟡 Setujui spec · menunggu Rina' },
    { k: 'Plan', t: 'U-01..U-04', d: 'plan.md · tasks.md' },
    { k: 'Build', t: `PR ${prNo()}`, d: `${commit()} · reviewer independen` },
    { k: 'Verify', t: 'TC-01..TC-24', d: failing ? 'TC-10 gagal · rework otomatis' : S.st217 === 'reworkPr' ? 'bukti dibatalkan · QA ulang 24/24' : 'E2E 24/24 · preview env', gate: a.g2 ? `🟡 Merge · Bagus · ${S.prVer === 2 ? 'PR v2' : 'PR'}` : S.st217 === 'reworkPr' ? 'Merge · dibatalkan (rework)' : 'Merge · menunggu' },
    { k: 'Release', t: 'Rilis #217', d: 'sha256:7be1…c90d', gate: a.g3 ? (S.st217 === 'rollback' ? '🟡 Rilis · Sari · lalu di-rollback' : '🟡 Rilis · Sari') : 'Rilis · menunggu' },
  ]))}
  <div class="grid g2">
    ${card('Requirement → Acceptance → Unit → Test', table(['Spec', 'Requirement', 'AC', 'Unit', 'Test case', 'Lulus'], FR_TRACE().map(r => ({ cells: [`<code>${r[0]}</code>`, r[1], `<code>${r[2]}</code>`, `<code>${r[3]}</code>`, `<code>${r[4]}</code>`, r[5] === '5/6' ? `<span class="no">✕</span> ${r[5]} · <span class="small">TC-10</span>` : `<span class="ok">✓</span> ${r[5]}`] }))))}
    <div class="stack">
      ${card('Evidence register', table(['ID', 'Bukti'], [
        ['R05', a.g1 ? `Persetujuan spec · G1 (Rina) · hash spec ${specHash()}` + (S.specVer === 2 ? ' · v1 dibatalkan' : '') : 'Persetujuan spec · G1 — belum'],
        ['R06', 'CI run · build, lint, typecheck, unit 61/61, SAST, secret & dependency/license scan'],
        ['R07', 'Reviewer Agent independen (model berbeda) · 2 komentar minor selesai · test tidak diubah'],
        ['R08', failing ? 'E2E · TC-10 gagal · rework otomatis 1/2' : 'E2E 24/24 (Playwright · preview env)'],
        ['R09', a.g2 ? `Persetujuan merge · G2 (Bagus) · commit ${commit()}` : S.st217 === 'reworkPr' ? 'Persetujuan merge · G2 — dibatalkan (PR v2 menunggu)' : 'Persetujuan merge · G2 — belum'],
        ['R10', a.g3 ? 'Persetujuan rilis · G3 (Sari)' : 'Persetujuan rilis · G3 — belum'],
      ].map(r => ({ cells: [`<code>${r[0]}</code>`, r[1]] }))), { cls: 'soft' })}
      ${note('green', 'Rantai lengkap: perubahan pada salah satu mata rantai (spec baru, commit baru) otomatis membatalkan bukti di hilirnya.')}
    </div>
  </div>`;
} };

// 19 Blocked & recovery
SCREENS.blocked = { no: '19', label: 'Blocked & recovery', active: 'requests', crumb: 'Mobile Platform / Requests / #208', user: 'Dimas', html: () => `
  ${h1('#208 · Export laporan PDF bulanan', 'Diblokir 11 Des 2026 14:05 · menunggu keputusan manusia', `<div class="row">${RISK('Medium')}${pill(S.resumed ? 'Running · run 4' : 'Blocked', S.resumed ? 'running' : 'blocked', true)}</div>`)}
  ${card('', stepper(3, ['done', 'done', 'done', 'now', '', '']))}
  <div class="grid main-side">
    <div class="stack">
      ${card('Apa yang terjadi', `<div class="tl">${ev('AI', 'Coding Agent · run 1', 'Gagal: timeout saat menginstal <code>pdf-lib</code> (batas 60 detik)', '11 Des 12:10')}${ev('Sys', 'Backoff 30 detik', 'Retry otomatis dengan jeda, sesuai policy retry terbatas', '12:11')}${ev('AI', 'Coding Agent · run 2', 'Gagal: error yang sama', '12:12')}${ev('Sys', 'Backoff 2 menit', 'Retry terakhir sebelum batas', '12:14')}${ev('X', 'Run 3 gagal → BLOCKED', 'Batas retry tercapai. Pekerjaan berhenti dan menunggu manusia; tidak ada loop tak terbatas.', '14:05')}${S.resumed ? ev('H', 'Dimas · lanjutkan dengan izin tambahan', 'Timeout instalasi 180 detik untuk request ini saja · alasan tercatat', '14 Des 11:10') + ev('AI', 'Coding Agent · run 4', 'Berjalan dengan izin baru', 'live') : ''}</div>`)}
      ${S.resumed ? card('Pemulihan dipilih', note('green', 'Run 4 berjalan dengan izin tambahan. Bila izin tidak dipakai lagi setelah request selesai, ia kedaluwarsa otomatis.', '✓') + btn('Ke Requests', 'primary', 'requests'), { cls: 'green' }) : card('Pilihan pemulihan', `<p class="sub" style="font-size:13px">Hanya manusia yang bisa melanjutkan. Pilih tindakan; sistem mencatat siapa dan alasannya.</p>
        <div class="grid g3">
          <div class="stack" style="gap:8px"><b>Lanjutkan dengan izin tambahan</b><span class="small">Naikkan timeout instalasi ke 180 detik untuk request ini saja.</span>${btn('Lanjutkan', 'primary', null, 'resume')}</div>
          <div class="stack" style="gap:8px"><b>Ubah scope</b><span class="small">Pakai library yang sudah ada di daftar approved (reportkit).</span>${btn('Ubah scope')}</div>
          <div class="stack" style="gap:8px"><b>Batalkan</b><span class="small">Tandai selesai sebagai dibatalkan dan beri alasan.</span>${btn('Batalkan', 'danger')}</div>
        </div>`)}
    </div>
    <div class="stack">
      ${card('Atasan & reminder', `${note('amber', 'Reminder 24 jam terkirim ke Dimas dan Approver Rina. Jika 48 jam tidak ditindak, request dieskalasi ke Admin (Pak Hendra).')}`, { cls: 'amber' })}
      ${card('Ringkasan', kv([['Stage', S.resumed ? '<code>BUILD</code>' : '<code>BLOCKED</code>'], ['Retry', S.resumed ? '3 + izin tambahan' : '3 dari 3'], ['Artifact', `<code>specs/208-export-pdf-bulanan/</code> · <code>state: ${S.resumed ? 'BUILD' : 'BLOCKED'}</code>`], ['Biaya run ini', 'Rp 41.200 dari budget Rp 150.000 · 3 run'], ['Diajukan', 'Dimas, 10 Des']]))}
    </div>
  </div>` };
