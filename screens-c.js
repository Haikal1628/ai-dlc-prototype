// Layar 08, 08b, 09, 15, 20
// Item inbox. kind: needs | blocked | running | delivered | info ; blocking = butuh keputusan manusia sekarang
const item = (kind, title, text, time, actions = '', o = {}) => `<div class="card ${o.cls || ''}" style="gap:10px">
  <div class="row between" style="align-items:flex-start"><div class="row" style="gap:10px">${pill(kind === 'needs' ? 'Needs input' : kind === 'blocked' ? 'Blocked' : kind === 'delivered' ? 'Delivered' : kind === 'running' ? 'Running' : 'Informasi', kind === 'info' ? 'info' : kind, true)}${o.blocking ? pill('Blocking', 'approval') : ''}<span class="small">${time}</span></div><b style="font-size:15px">${title}</b></div>
  <p class="sub" style="font-size:13px">${text}</p>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
const inboxChips = () => ['Semua', 'Perlu tindakan', 'Informasi'].map(f => `<button class="chip ${(S.ifilter || 'Semua') === f ? 'on' : ''}" data-filter="${f}">${f}</button>`).join('');
const isBlocking = s => s.includes('>Blocking<');
const showItem = s => (S.ifilter || 'Semua') === 'Semua' || (S.ifilter === 'Perlu tindakan' ? isBlocking(s) : !isBlocking(s));
const afterG2 = () => past('g3');

// Item #217 di Inbox Dimas mengikuti tahap demo; jumlah "butuh tindakan" dihitung, bukan ditulis mati
const item217Dimas = () => {
  const s = S.st217, open = btn('Buka #217', 'secondary', 'detail');
  if (s === 'validate') return item('running', '#217 · Sedang divalidasi', 'Validation Agent memeriksa kelengkapan request, konteks repo, dan risiko — read-only.', '12 Des 10:16', btn('Lihat validasi', 'secondary', 'validate'));
  if (s === 'clarify') return item('needs', '#217 · Biometric login — 1 pertanyaan wajib', 'Analyst Agent mengajukan 4 pertanyaan (putaran 1 dari 3) lengkap dengan rekomendasinya. Satu wajib dijawab; tiga lainnya punya default aman jika tidak dijawab sebelum Senin 14 Des 16:20.', '13 Des 16:20', btn('Jawab sekarang', 'primary', 'clarify') + '<span class="small">Reminder 24 jam · lalu eskalasi ke Approver</span>', { cls: 'amber', blocking: true });
  if (s === 'g1') return item('info', '#217 · Jawaban terkirim', `Pilihan Anda untuk pertanyaan wajib: <b>${(S.answers && S.answers.q3) || 'Kunci sementara 15 menit'}</b>. Spec v${S.specVer} diajukan ke G1 (Rina).`, '14 Des 09:00', open);
  if (s === 'build' || s === 'verify' || s === 'rework' || s === 'reworkPr') return item('running', '#217 · Biometric login — agent bekerja', next217()[1], UPD217[s], open);
  if (s === 'g2') return item('info', '#217 · Menunggu Bagus (G2)', 'QA Agent selesai: E2E 24/24 (Playwright · preview env). Menunggu persetujuan merge (G2) dari approver independen (Bagus).', '14 Des 12:05', open);
  if (s === 'g3') return item('info', '#217 · Menunggu Sari (G3)', 'Merge disetujui Bagus (G2) · staging selesai. Menunggu persetujuan rilis (G3).', '14 Des 13:10', open);
  if (s === 'canary') return item('running', '#217 · Canary 5% berjalan', 'Rilis masuk canary 5%. Auto-rollback siaga bila error > 2%. Promosi berikutnya otomatis bila metrik sehat.', '14 Des 13:31', btn('Pantau rilis', 'secondary', 'release'));
  if (s === 'healthy') return item('delivered', '#217 · Selesai · DONE', 'Canary sehat 24 jam → 25% → 100%. Monitoring tetap berjalan.', '15 Des 13:31', btn('Lihat rilis', 'secondary', 'release'));
  return item('info', '#217 · Di-rollback otomatis · insiden #220', 'Health check gagal (error 3,8% > 2%). Sistem membatalkan rilis sendiri dan membuka issue insiden #220 → masuk INTAKE sebagai request baru.', '14 Des 18:41', btn('Lihat rilis', 'secondary', 'release') + btn('Lihat #220', 'secondary', 'requests'), { cls: 'red' });
};

SCREENS.inbox = { no: '08', label: 'Inbox Dimas', active: 'inbox', crumb: 'Mobile Platform / Inbox', user: 'Dimas', html: () => {
  const L = [item217Dimas()];
  if (!S.resumed) L.push(item('blocked', '#208 · Export laporan PDF bulanan', 'Agent gagal 3 kali (timeout instalasi pdf-lib). Pekerjaan berhenti dan menunggu keputusan Anda: lanjutkan dengan izin tambahan, ubah scope, atau batalkan.', '11 Des 14:05', btn('Tangani', 'primary', 'blocked'), { cls: 'red', blocking: true }));
  else L.push(item('running', '#208 · Dilanjutkan', 'Anda menyetujui timeout 180 detik untuk request ini. Run 4 sedang berjalan.', '14 Des 11:10', btn('Buka #208', 'secondary', 'blocked')));
  L.push(item('running', '#218 · Filter riwayat transaksi per kategori', 'Risk Medium · build berjalan (3/13 node). Tidak ada yang perlu Anda lakukan — Anda akan dipanggil hanya bila ada pertanyaan atau blocker.', '13 Des 15:40'));
  L.push(item('delivered', '#212 · Perbaikan copy di halaman login', 'Risk Low · lewat jalur otomatis: policy check spec, merge, dan rilis menggantikan gate manusia. Anda diberi tahu, bukan diminta.', '12 Des', btn('Lihat jalur Low risk', 'secondary', 'lowrisk')));
  const need = L.filter(isBlocking).length;
  return `${h1('Inbox', 'Anda hanya dipanggil saat perlu: jawab pertanyaan, ambil keputusan, atau tangani blocker. Sisanya jalan sendiri.', need ? pill(`${need} butuh tindakan`, 'approval', true) : pill('Tidak ada yang butuh tindakan', 'delivered', true))}
    <div class="grid main-side"><div class="stack">${card('', inboxChips(), { cls: 'soft' })}${L.filter(showItem).join('')}</div>
    <div class="stack">${card('Kapan saya dipanggil', checks(['Pertanyaan klarifikasi (3–5 per putaran)', 'Approval di gate G1 · G2 · G3', 'Request blocked setelah retry habis', 'Eskalasi reminder yang tidak ditindak']), { cls: 'soft' })}${note('amber', '<b>Default aman + timeout.</b> Pertanyaan non-blocking yang tidak dijawab memakai default dan asumsinya dicatat di <code>questions.md</code> — Anda bisa mengubahnya nanti.')}</div></div>`;
} };

SCREENS.inboxR = { no: '08b', label: 'Inbox approver', active: 'inbox', crumb: 'Mobile Platform / Inbox', html: () => {
  const p = S.user, s = S.st217; const L = []; let sub;
  if (p === 'Bagus') {
    sub = 'Approver G2 independen. Untuk risk High, approver G2 harus orang yang berbeda dari approver G1 — itulah pemisahan tugas.';
    if (s === 'reworkPr') L.push(item('running', '#217 · Rework berjalan', 'Anda meminta rework pada PR #219. Coding Agent memperbaiki unit terdampak; PR v2 akan kembali ke inbox Anda dan butuh approval baru.', '14 Des 12:30', btn('Lihat rework', 'secondary', 'changes')));
    else if (s === 'g2') L.push(item('needs', '#217 · Biometric login — Setujui merge (G2)', `Policy ✓ · CI ✓ (unit 61/61, E2E 24/24 di preview env) · Reviewer independen ✓ · Diff sesuai AC ✓. Risk High: approver G2 independen wajib menyetujui sebelum merge${S.prVer === 2 ? '. Ini <b>PR v2</b> — approval sebelumnya dibatalkan karena rework' : ''}.`, '14 Des 12:05', btn('Tinjau & putuskan', 'primary', 'g2') + btn('Lihat evidence', 'secondary', 'trace'), { cls: 'amber', blocking: true }));
    else if (afterG2()) L.push(item('delivered', `#217 · Merge ${prNo()} disetujui (G2)`, `Anda menyetujui merge commit <code>${commit()}</code>${S.prVer === 2 ? ' (PR v2 setelah rework)' : ''}. Lanjut ke G3 oleh Sari.`, '14 Des 13:00', btn('Buka #217', 'secondary', 'detail'), { cls: 'green' }));
    else L.push(item('info', '#217 · Akan datang ke Anda', 'Risk High → setelah QA selesai, merge menunggu persetujuan Anda (bukan Rina). Belum aktif; ditampilkan agar tidak mengejutkan.', '—', btn('Belum aktif', 'disabled')));
    L.push(item('info', '#218 · Bukan untuk Anda', 'Risk Medium: G2 boleh approver yang sama dengan G1 (Rina). Aturan independen hanya berlaku untuk risk High.', '13 Des 15:40'));
  } else if (p === 'Rina') {
    sub = 'Approver G1 · G2. Item kuning menunggu keputusan Anda; Anda tidak bisa menyetujui request yang Anda ajukan sendiri, dan untuk risk High Anda tidak boleh jadi approver G2 jika sudah menjadi approver G1.';
    if (s === 'validate' || s === 'clarify') L.push(item('info', '#217 · Menunggu jawaban Dimas', 'Satu pertanyaan blocking belum dijawab, jadi spec belum final dan belum bisa diajukan ke G1. Anda dipanggil setelah jawabannya masuk.', s === 'clarify' ? '13 Des 16:20' : '12 Des 10:20'));
    else if (s === 'g1') L.push(item('needs', `#217 · Biometric login — Setujui spec v${S.specVer} (G1)`, `Jawaban Dimas sudah diterapkan pada spec${S.specVer === 2 ? '. Ini <b>spec v2</b> setelah perubahan yang Anda minta — approval v1 tidak berlaku' : ''}. Spec lengkap: FR-01..03, NFR-03, AC-01..04, plan & tasks.`, '14 Des 09:02', btn('Tinjau spec', 'primary', 'g1'), { cls: 'amber', blocking: true }));
    else L.push(item('delivered', `#217 · Spec v${S.specVer} disetujui (G1)`, 'Request masuk tahap Build.', '14 Des 09:10', btn('Lihat', 'secondary', 'detail'), { cls: 'green' }));
    if (s === 'build' || s === 'verify' || s === 'rework') L.push(item('running', '#217 · Build & verify berjalan', 'Coding Agent, Reviewer independen, dan QA Agent bekerja. Setelah itu merge menunggu Bagus (G2).', UPD217[s]));
    else if (s === 'reworkPr') L.push(item('info', '#217 · Rework diminta di G2', 'Bagus meminta perbaikan pada PR. PR v2 akan kembali ke G2 (Bagus) — bukan ke Anda.', '14 Des 12:20'));
    else if (s === 'g2') L.push(item('info', '#217 · Merge menunggu Bagus (G2)', 'G1 Anda sudah disetujui. Karena risk High, merge harus disetujui approver independen (Bagus), lalu G3 oleh Sari.', '14 Des 12:05'));
    else if (afterG2()) L.push(item('info', '#217 · Merge disetujui Bagus (G2)', s === 'g3' ? 'Menunggu G3 (Sari).' : s === 'rollback' ? 'Rilis di-rollback otomatis; insiden #220 dibuka → INTAKE.' : 'Rilis berjalan di bawah G3 (Sari).', UPD217[s]));
    L.push(item('info', '#218 · Spec disetujui (G1) · build berjalan', 'Risk Medium · Anda approver G1 dan G2 untuk request ini.', '14 Des 08:40'));
    L.push(item('info', '#208 · Blocked, reminder terkirim', 'Dimas belum menangani #208. Jika 48 jam tidak ditindak, dieskalasi ke Administrator.', '12 Des 14:05'));
  } else {
    sub = 'Approver G3. Item kuning menunggu keputusan Anda; G3 hanya aktif setelah G2 disetujui approver lain.';
    if (s === 'g3') L.push(item('needs', '#217 · Biometric login — Setujui rilis (G3)', 'G2 sudah disetujui Bagus · staging pipeline lolos. Risk High (menyentuh autentikasi) → G3 wajib. Rilis canary 5% dengan rollback otomatis.', '14 Des 13:10', btn('Tinjau & putuskan', 'primary', 'g3'), { cls: 'amber', blocking: true }));
    else if (afterG2()) L.push(item('delivered', '#217 · Rilis disetujui (G3)', s === 'rollback' ? 'Canary gagal → sistem me-rollback otomatis. Insiden #220 dibuka sebagai request baru.' : s === 'healthy' ? 'Canary sehat → rilis penuh 100% · DONE.' : 'Canary 5% aktif. Auto-rollback aktif bila error &gt; 2%.', UPD217[s], btn(s === 'rollback' ? 'Lihat rilis' : 'Lihat Deliverables', 'secondary', s === 'rollback' ? 'release' : 'deliv'), { cls: s === 'rollback' ? 'red' : 'green' }));
    else L.push(item('info', '#217 · Akan datang ke Anda', 'Menunggu G2 (Bagus) sebelum bisa diputuskan. Sudah muncul di inbox agar tidak mengejutkan.', '—', btn('Belum aktif', 'disabled')));
    L.push(item('info', 'Policy reminder diubah Admin', 'Reminder klarifikasi 24 jam · eskalasi 48 jam. Berlaku untuk request baru mulai 13 Des.', '13 Des'));
  }
  return `${h1('Inbox', sub, pill(`${L.filter(isBlocking).length} menunggu keputusan`, 'approval', true))}
    <div class="grid main-side"><div class="stack">${card('', inboxChips(), { cls: 'soft' })}${L.filter(showItem).join('')}</div>
    <div class="stack">${card('Aturan approval', checks([{ text: 'Self-approval dilarang' }, { text: 'G2 untuk risk High harus approver independen (bukan approver G1)' }, { text: 'Perubahan material mengubah hash & membatalkan approval' }, { text: 'Semua keputusan tercatat di evidence register' }]), { cls: 'soft' })}</div></div>`;
} };

const q = (n, text, o) => `<div class="q"><span class="n">${n}</span><div class="stack" style="gap:8px"><div class="row" style="gap:8px"><b>${text}</b>${o.blocking ? pill('Blocking', 'approval') : pill('Non-blocking', 'neutral')}</div><div class="opts">${o.opts.map((v, i) => `<label class="opt"><input type="radio" name="q${n}" value="${v}" ${(!o.blocking && i === 0) ? 'checked' : ''}>${v}${i === o.rec ? pill('Rekomendasi agent', 'ai') : ''}</label>`).join('')}<label class="opt"><input type="radio" name="q${n}" value="Lainnya (ditulis sendiri)">Lainnya…</label></div><span class="small">${o.blocking ? 'Wajib dijawab — tidak ada default. Request tidak lanjut sebelum dijawab.' : `Default aman bila tidak dijawab: <b>${o.def}</b>`}</span></div></div>`;
SCREENS.clarify = { no: '09', label: 'Klarifikasi #217', active: 'inbox', crumb: 'Mobile Platform / Inbox / #217', user: 'Dimas', html: () => {
  const done = S.st217 !== 'clarify';
  return `
  ${h1('#217 · Biometric login (Face/Touch ID)', 'Klarifikasi · putaran 1 dari maks 3 · diajukan Analyst Agent 13 Des 16:20', `<div class="row">${RISK('High')}${ST217PILL()}</div>`)}
  ${card('', stepper(1))}
  <div class="grid main-side">
    ${done ? card('Jawaban terkirim', note('green', `Jawaban Anda sudah dipakai di spec. Keputusan wajib: <b>${(S.answers && S.answers.q3) || 'Kunci sementara 15 menit (seperti password)'}</b>. Spec v${S.specVer} diajukan ke G1 (Rina).`, '✓') + btn('Kembali ke Inbox', 'primary', 'inbox') + btn('Buka #217', 'secondary', 'detail'), { cls: 'green' }) : `
    <form class="card" data-act="answer" data-require="q3" data-require-msg="Pertanyaan 3 wajib dijawab sebelum spec bisa difinalkan." style="gap:20px">
      <p class="sub" style="font-size:13px">Analyst Agent membaca deskripsi Anda dan menemukan 4 hal yang belum jelas. Tiap pertanyaan datang dengan rekomendasi agent; pertanyaan non-blocking punya default aman, yang blocking wajib Anda jawab.</p>
      ${q(1, 'Bagaimana dengan perangkat yang tidak punya biometric?', { blocking: false, def: 'Tetap login password seperti biasa', rec: 0, opts: ['Tetap login password seperti biasa', 'Wajib aktifkan biometric saat pertama kali buka'] })}
      ${q(2, 'Saat sesi biometric 5 menit habis, apa yang diminta dari pengguna?', { blocking: false, def: 'Diminta biometric lagi (bukan password)', rec: 0, opts: ['Diminta biometric lagi (bukan password)', 'Diminta password lagi'] })}
      ${q(3, 'Kalau biometric gagal 3 kali lalu PIN juga salah 3 kali: dikunci, atau fallback ke password?', { blocking: true, rec: 0, opts: ['Kunci sementara 15 menit (seperti password)', 'Fallback ke password', 'Kunci sampai hubungi CS'] })}
      ${q(4, 'Apakah percobaan login biometric dicatat di audit log?', { blocking: false, def: 'Ya, tanpa data biometrik — hanya status sukses/gagal', rec: 0, opts: ['Ya, tanpa data biometrik — hanya status sukses/gagal', 'Tidak perlu dicatat'] })}
      <div class="row between"><span class="small">Batas Senin 14 Des 16:20 · setelah itu pertanyaan non-blocking memakai default dan dicatat di <code>questions.md</code></span><span class="formerr" hidden></span>${btn('Kirim jawaban', 'primary')}</div>
    </form>`}
    <div class="stack">
      ${card('Cara kerja klarifikasi', checks(['Maks 3–5 pertanyaan per putaran', 'Maks 3 putaran, lalu eskalasi', 'Pertanyaan blocking menghentikan pekerjaan', 'Non-blocking: default aman + timeout', 'Selalu ada opsi "Lainnya" + rekomendasi agent', 'Wajib diajukan bila AC ambigu, menyentuh area berisiko (auth, payment, PII, migrasi data), atau bertentangan dengan constitution', 'Jawaban & asumsi tersimpan di questions.md']), { cls: 'soft' })}
      ${card('Setelah jawaban masuk', `<div class="tl">${ev('AI', 'Analyst Agent · finalkan spec', 'Jawaban Anda jadi FR-02 / AC-02 · asumsi default masuk <code>questions.md</code>', '')}${ev('H', 'Rina · G1', 'Menyetujui spec — atau minta perubahan', '')}${ev('AI', 'Build → Verify', 'Baru mulai setelah G1', '')}</div>`, { cls: 'amber' })}
      ${note('amber', '<b>Reminder</b> 24 jam sekali. Tidak ditindak 48 jam → eskalasi ke Approver → <code>BLOCKED</code>.')}
    </div>
  </div>` ;
} };

// 14 Rilis & monitoring
const REL_METRICS = () => {
  const bad = S.st217 === 'rollback';
  const m = (name, thr, v, ok, info) => ({ cells: [name, thr, `<span class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'}</span> ${v}`, pill(ok ? 'Sehat' : info ? 'Informasi' : 'Breach', ok ? 'delivered' : info ? 'info' : 'blocked', true)] });
  return [
    m('Error rate', '< 2%', bad ? '3,8%' : S.st217 === 'healthy' ? '0,3%' : '0,4%', !bad),
    m('Crash rate', '< 1%', '0,1%', true),
    m('Login success rate', '≥ baseline − 0,5 pp', bad ? '96,1%' : '99,2%', !bad),
    m('Fallback ke PIN', 'informasi (tidak menentukan keputusan otomatis)', '1,9%', true, true),
  ];
};
SCREENS.release = { no: '14', label: 'Rilis & monitoring', active: 'deliv', crumb: 'Mobile Platform / Deliverables / Rilis #217', user: 'Dimas', html: () => {
  const s = S.st217;
  const stateCard = {
    canary: card('Canary 5% berjalan · auto-rollback siaga', `<p class="sub" style="font-size:13px">Rilis <code>sha256:7be1…c90d</code> aktif untuk 5% pengguna lewat flag <code>biometric_login</code>. Promosi 25% lalu 100% terjadi otomatis setelah 24 jam sehat — tidak perlu approval baru. Bila metrik melanggar ambang, sistem me-rollback sendiri.</p>
      <div class="row">${btn('Metrik sehat → promosi 100%', 'primary', null, 'healthy')}${btn('Health check gagal → auto-rollback', 'danger', null, 'rollback')}</div><span class="small">Dua tombol ini hanya untuk demo: pilih salah satu akhir cerita. Di produk nyata keputusan diambil dari metrik.</span>`, { cls: 'soft' }),
    healthy: card('Selesai · DONE', `${note('green', 'Canary sehat 24 jam → 25% → 100%. Rilis penuh. Monitoring tetap berjalan; insiden berikutnya otomatis membuka request baru di INTAKE.', '✓')}<div class="tl">${ev('Sys', 'Canary 5% · sehat', 'Error 0,4% · crash 0,1% · login success 99,2%', '14 Des 13:31')}${ev('Sys', 'Promosi 25%', 'Metrik tetap sehat', '15 Des 13:31')}${ev('Sys', 'Promosi 100% · DONE', 'Flag menyala untuk semua pengguna', '15 Des 19:31')}</div><div class="row">${btn('Deliverables', 'primary', 'deliv')}${btn('Traceability', 'secondary', 'trace')}</div>`, { cls: 'green' }),
    rollback: card('Auto-rollback dijalankan · insiden #220 → INTAKE', `${note('red', 'Health check gagal: error rate 3,8% (ambang 2%) selama 5 menit di kelompok canary. Sistem membatalkan rilis sendiri — tidak menunggu manusia.')}<div class="tl">${ev('X', 'Metrik melanggar ambang', 'Error rate 3,8% &gt; 2% · hanya kelompok canary (5%)', '14 Des 18:35')}${ev('Sys', 'Auto-rollback', 'Flag OFF · deploy ulang digest sebelumnya · selesai &lt; 5 menit', '18:40')}${ev('Sys', 'Issue insiden #220 dibuka otomatis', 'Bukti canary dilampirkan · masuk INTAKE sebagai request baru', '18:41')}${ev('H', 'Selanjutnya manusia', 'Dimas / Approver memutuskan langkah untuk #220 — pipeline tidak mengulang sendiri', '—')}</div>${kv([['Pengguna terdampak', '5% · 9 menit'], ['Kredensial production', 'Tidak ada yang dipegang agent — GitOps yang men-deploy ulang'], ['State #217', '<code>INTAKE</code> (lewat #220)']])}<div class="row">${btn('Lihat #220 di Requests', 'primary', 'requests')}${btn('Traceability', 'secondary', 'trace')}</div>`, { cls: 'red' }),
  }[s] || card('Belum rilis', `<p class="sub" style="font-size:13px">${past('g3') ? 'Menunggu G3 (Sari). Setelah disetujui, rilis masuk canary 5% dan halaman ini memantau metriknya.' : 'Rilis baru aktif setelah G2 dan G3. Di bawah ini rencana rilis yang sudah disiapkan.'}</p>${past('g2') ? btn('Buka G3 (sebagai Sari)', 'primary', 'g3') : btn('← Kembali ke #217', 'primary', 'detail')}`, { cls: 'soft' });
  return `
  ${h1('Rilis #217 · Biometric login', `Digest <code>sha256:7be1…c90d</code> · PR ${prNo()} · commit <code>${commit()}</code>`, `<div class="row">${RISK('High')}${ST217PILL()}</div>`)}
  ${card('', stepper(5, s === 'canary' ? ['done', 'done', 'done', 'done', 'done', 'now'] : STEPSTATE217[s]))}
  <div class="grid main-side">
    <div class="stack">
      ${stateCard}
      ${card('Metrik canary', table(['Metrik', 'Ambang', 'Nilai', 'Status'], REL_METRICS()), { sub: 'Sumber: APM + log login · diperbarui tiap menit · dibandingkan dengan baseline 7 hari sebelumnya.' })}
      ${card('Aktivitas rilis', `<div class="tl">${ev('Sys', 'Staging pipeline', 'Smoke test ✓ · artefak ditandatangani', '14 Des 13:10')}${ev('H', 'Sari · Setujui rilis (G3)', 'Canary 5% · flag <code>biometric_login</code>', '14 Des 13:30')}${ev('Sys', 'Release Agent · picu GitOps', 'Tanpa kredensial production', '14 Des 13:31')}${s === 'rollback' ? ev('Sys', 'Auto-rollback · issue #220', 'Kembali ke digest sebelumnya', '14 Des 18:40') : s === 'healthy' ? ev('Sys', 'Promosi 100% · DONE', 'Monitoring lanjut', '15 Des 19:31') : ''}</div>`)}
    </div>
    <div class="stack">
      ${card('Rencana rilis (disetujui di G3)', kv(G3_PLAN().map(r => [r[0], r[1]])), { cls: 'soft' })}
      ${card('Jaring pengaman', checks(['Promosi otomatis hanya bila metrik sehat', 'Auto-rollback tanpa menunggu manusia', 'Flag bisa dimatikan seketika', 'Insiden → issue baru → INTAKE', 'Tidak ada approval baru untuk promosi 25% / 100%']), { cls: 'green' })}
      <div class="row">${btn('Deliverables', 'secondary', 'deliv')}${btn('Traceability', 'secondary', 'trace')}</div>
    </div>
  </div>`;
} };

SCREENS.deliv = { no: '15', label: 'Deliverables', active: 'deliv', crumb: 'Mobile Platform / Deliverables', user: 'Dimas', html: () => {
  const s = S.st217, out = past('g3');
  const st = s === 'healthy' ? pill('Delivered · 100%', 'delivered', true) : s === 'rollback' ? pill('Rollback', 'blocked', true) : s === 'canary' ? pill('Deploy · canary', 'running', true) : s === 'g3' ? pill('Menunggu G3', 'approval', true) : pill('Belum rilis', 'neutral');
  const flag = s === 'healthy' ? 'ON · 100%' : s === 'rollback' ? 'OFF (di-rollback)' : s === 'canary' ? 'ON · 5%' : 'OFF';
  return `
  ${h1('Deliverables', 'Rilis, evidence, dan traceability. Hijau berarti terverifikasi: ada bukti, approver, dan hash yang cocok.', btn('Traceability', 'secondary', 'trace') + btn('Audit controls', 'ghost', 'audit'))}
  ${card('', table(['Release', 'Request', 'Status', 'Canary', 'Rollback', 'Approver', 'Tanggal'], [
    { nav: 'release', cells: [`<b>#217</b>`, 'Biometric login', st, out ? s === 'rollback' ? '5% · di-rollback' : s === 'healthy' ? '5% → 25% → 100%' : '5% berjalan' : '—', 'error > 2% · crash > 1%', s === 'rollback' ? 'Otomatis (sistem)' : out ? 'Sari (G3)' : '—', out ? UPD217[s] : '—'] },
    { nav: 'lowrisk', cells: [`<b>#212</b>`, 'Copy halaman login', pill('Delivered', 'delivered', true), '10% → 100%', 'error > 2%', 'Otomatis (policy Low)', '12 Des'] },
    { cells: [`<b>#190</b>`, 'Pengingat tagihan', pill('Delivered', 'delivered', true), '5% → 100%', 'error > 2%', 'Sari', '5 Des'] },
    { cells: [`<b>#182</b>`, 'Mode gelap', pill('Delivered', 'delivered', true), '10% → 100%', 'error > 2%', 'Sari', '28 Nov'] },
  ]))}
  <div class="grid g2">
    ${card('#217 · Detail rilis', kv([
      ['Digest', '<code>sha256:7be1…c90d</code>'],
      ['Commit', `<code>${commit()}</code> · PR ${prNo()}${S.prVer === 2 ? ' (v2 setelah rework G2)' : ''}`],
      ['Spec', `v${S.specVer} · <code>spec:${specHash()}</code>`],
      ['Feature flag', `<code>biometric_login</code> ${flag}`],
      ['Rencana canary', out ? '5% (24 jam) → 25% → 100%' : 'Belum aktif'],
      ['Promosi 25% / 100%', out ? 'Otomatis bila metrik sehat — tidak perlu approval baru' : 'Belum aktif'],
      ['Auto-rollback', 'Bila error rate > 2% atau crash > 1% selama canary'],
      ['Insiden dari canary', s === 'rollback' ? '<span class="no">✕</span> Terjadi · issue <b>#220</b> dibuka otomatis → INTAKE' : 'Otomatis membuka issue baru → masuk INTAKE lagi'],
      ['Test report', 'E2E 24/24 (Playwright · preview env) · unit 61/61 · TC-01..TC-24'],
      ['G1', `Rina · spec v${S.specVer}`],
      ['G2', past('g3') ? `Bagus (independen) · 14 Des 13:00` : 'Menunggu'],
      ['G3', out ? 'Sari · 14 Des 13:30' : 'Menunggu'],
    ]), { cls: s === 'healthy' ? 'green' : s === 'rollback' ? 'red' : out ? 'green' : '' })}
    <div class="stack">${card('Yang selalu tersedia untuk audit', checks(['request.md · questions.md · spec.md + hash', 'plan.md · tasks.md', 'Issue + PR + commit + CI run', 'test-report.md · release.md', 'Siapa menyetujui apa & kapan', 'Digest artefak rilis · audit log tool call agent']), { cls: 'soft' })}${note('blue', 'Evidence register R01–R11 menyimpan bukti setiap gate. Perubahan material mengubah hash, menghapus bukti di hilir, dan mengulang gate.')}</div>
  </div>` ;
} };

SCREENS.denied = { no: '20', label: 'Access denied', active: 'projects', crumb: 'Project B · Payment System', user: 'Dimas', project: 'Project B · Payment System', projectSub: 'Tidak dapat diakses', scope: 'Project B (ditolak)', html: () => `
  <div class="center"><div class="card denied" style="gap:16px">
    <span class="av red lg" style="width:48px;height:48px;border-radius:999px;font-size:18px">!</span>
    <h1 style="font-size:22px">Akses ditolak</h1>
    <p class="sub">Anda tidak terdaftar sebagai anggota <b>Project B · Payment System</b>. Mengetahui ID atau URL proyek tidak memberi akses.</p>
    ${note('red', '<b>Tidak ada metadata bocor.</b> Halaman ini tidak menampilkan nama repo, anggota, jumlah request, atau activity proyek lain. API, pencarian, file, dan notifikasi ditolak dengan pola yang sama (TC-01).')}
    <div class="row" style="justify-content:center">${btn('← Kembali ke My Projects', 'primary', 'projects')}${btn('Minta akses ke Admin', 'secondary')}</div>
    <span class="small">Default deny · private projects · scope per proyek dari SSO</span>
  </div></div>` };
