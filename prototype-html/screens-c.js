// Layar 08, 09, 10, 14, 15, 20
// Item inbox. kind: needs | blocked | running | delivered | info ; blocking = butuh keputusan manusia sekarang
const item = (kind, title, text, time, actions = '', o = {}) => `<div class="card ${o.cls || ''}" style="gap:10px">
  <div style="display:flex;flex-direction:column;gap:6px"><div class="row" style="gap:10px">${pill(kind === 'need' ? 'Needs input' : kind === 'blocked' ? 'Blocked' : kind === 'delivered' ? 'Delivered' : kind === 'running' ? 'Running' : 'Informasi', kind === 'info' ? 'info' : kind, true)}${o.blocking ? pill('Blocking', 'approval') : ''}<span class="small">${time}</span></div><b style="font-size:15px">${title}</b></div>
  <p class="sub" style="font-size:13px">${text}</p>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
const inboxChips = () => ['Semua', 'Perlu tindakan', 'Informasi'].map(f => `<button class="chip ${(S.ifilter || 'Semua') === f ? 'on' : ''}" data-filter="${f}">${f}</button>`).join('');
const isBlocking = s => s.includes('>Blocking<');
const showItem = s => (S.ifilter || 'Semua') === 'Semua' || (S.ifilter === 'Perlu tindakan' ? isBlocking(s) : !isBlocking(s));
const afterG2 = () => past('g3');
// Label orang di file ini: manusia "Nama · peran gate · manusia", agent "Nama Agent · peran (agent)". Peran umum Rina/Dimas selalu dari H.ROLE[nama].

// Item #217 di Inbox Dimas mengikuti tahap demo; jumlah "butuh tindakan" dihitung, bukan ditulis mati
const item217Dimas = () => {
  const s = S.st217, open = btn('Buka #217', 'secondary', 'detail');
  const q3 = (S.answers && S.answers.q3) || 'Kunci sementara 15 menit';
  if (s === 'validate') return item('running', '#217 · Sedang divalidasi', 'Validation Agent memeriksa kelengkapan request, konteks repo, dan risiko — read-only.', '12 Des 10:16', btn('Lihat validasi', 'secondary', 'validate'));
  if (s === 'clarify') return item('needs', '#217 · Biometric login — 1 pertanyaan wajib', 'Analyst Agent mengajukan 4 pertanyaan (putaran 1 dari 3) lengkap dengan rekomendasinya. Satu wajib dijawab; tiga lainnya punya default aman jika tidak dijawab sebelum Senin 14 Des 16:20.', '13 Des 16:20', btn('Jawab sekarang', 'primary', 'clarify') + '<span class="small">Reminder 24 jam · lalu eskalasi ke Approver</span>', { cls: 'amber', blocking: true });
  if (s === 'design') return item('info', '#217 · Spec + rencana implementasi sedang disusun', `Jawaban Anda sudah diterima (pertanyaan wajib: <b>${q3}</b>). Analyst Agent menyelesaikan <code>spec.md</code> dan Design Agent menulis <code>plan.md</code> + <code>tasks.md</code>. Belum ada yang perlu Anda lakukan — Rina menyetujui spec dan rencana sekaligus di G1 setelah keduanya selesai.`, UPD217[s], btn('Lihat klarifikasi', 'secondary', 'clarify') + open);
  if (s === 'g1') return item('info', '#217 · Menunggu G1 (Rina)', `${S.replanG1 ? '<b>G1 diulang</b> — rework 2× gagal di TC-10, Design Agent menyusun ulang rencana (plan v2). ' : ''}Pilihan Anda untuk pertanyaan wajib: <b>${q3}</b>. Spec v${S.specVer} + rencana implementasi (<code>plan.md</code> · <code>tasks.md</code>) sudah lengkap dan menunggu keputusan G1 (Rina). Build belum dimulai.`, UPD217[s], open);
  if (s === 'build' || s === 'verify' || s === 'rework' || s === 'replan' || s === 'reworkPr') return item('running', '#217 · Biometric login — agent bekerja', next217()[1], UPD217[s], open);
  if (s === 'g2') return item('info', '#217 · Menunggu Rina (G2)', 'QA Agent selesai: E2E 24/24 (Playwright · preview env). Menunggu persetujuan merge (G2) dari Rina (PM).', '14 Des 12:05', open);
  if (s === 'g3') return item('info', '#217 · Menunggu Rina (G3)', 'Merge disetujui Rina (G2) · staging selesai. Menunggu persetujuan rilis (G3).', UPD217[s], open);
  if (s === 'canary') return item('running', '#217 · Canary 5% berjalan', 'Rilis masuk canary 5%. SRE / Monitor Agent (agent) membaca metrik dan menilai sehat / tidak; bila ambang dilanggar (error > 2%), pipeline (GitOps) me-rollback otomatis. Promosi berikutnya dijalankan pipeline bila metrik sehat.', UPD217[s], btn('Pantau rilis', 'secondary', 'release'));
  if (s === 'rejected') return item('blocked', `#217 · Ditolak di ${S.rejectGate === 'g1' ? 'G1' : S.rejectGate === 'g2' ? 'G2' : 'G3'} — pilih langkah`, `Rina menolak request ini (${S.reason[S.rejectGate] ? `alasan: “${S.reason[S.rejectGate]}”` : 'alasan tercatat di issue'}). Semua agent berhenti. Ajukan ulang dengan scope yang berubah, atau tutup request.`, UPD217.rejected, btn('Putuskan', 'primary', 'detail'), { cls: 'red', blocking: true });
  if (s === 'healthy') return item('delivered', '#217 · Selesai · DONE', 'Canary sehat 24 jam → 25% → 100%. Monitoring tetap berjalan.', '15 Des 13:31', btn('Lihat rilis', 'secondary', 'release'));
  return item('info', '#217 · Di-rollback otomatis · insiden #220', 'Health check gagal (error 3,8% > 2%). Pipeline membatalkan rilis sendiri dan membuka issue insiden #220 → masuk INTAKE sebagai request baru.', '14 Des 18:41', btn('Lihat rilis', 'secondary', 'release') + btn('Lihat #220', 'secondary', 'req220'), { cls: 'red' });
};

SCREENS.inbox = { no: '08', label: 'Inbox Dimas', active: 'inbox', crumb: 'Mobile Platform / Inbox', user: 'Dimas', html: () => {
  const L = [item217Dimas()];
  if (!S.resumed && !S.cancelled208) L.push(item('blocked', '#208 · Export laporan PDF bulanan', 'Agent gagal 3 kali (timeout instalasi pdf-lib). Pekerjaan berhenti dan menunggu keputusan Anda: lanjutkan dengan izin tambahan, ubah scope, atau batalkan.', '11 Des 14:05', btn('Tangani', 'primary', 'blocked'), { cls: 'red', blocking: true }));
  else if (S.resumed) L.push(item('running', '#208 · Dilanjutkan', 'Anda menyetujui timeout 180 detik untuk request ini. Run 4 sedang berjalan.', '14 Des 11:10', btn('Buka #208', 'secondary', 'blocked')));
  L.push(item('running', '#222 · Filter riwayat transaksi per kategori', `Risk Medium · build berjalan (3/${H.NODES217().length} node). Tidak ada yang perlu Anda lakukan — Anda akan dipanggil hanya bila ada pertanyaan atau blocker.`, '13 Des 15:40'));
  L.push(item('delivered', '#218 · Validasi format nomor ponsel', 'Risk Low · masuk dari chat, selesai ±24 menit tanpa satu pun gate manusia. Anda diberi tahu, bukan diminta.', '12 Des 10:05', btn('Lihat contoh #218', 'secondary', 'demo218')));
  L.push(item('delivered', '#212 · Perbaikan copy di halaman login', 'Risk Low · lewat jalur otomatis: policy check spec, merge, dan rilis menggantikan gate manusia. Anda diberi tahu, bukan diminta.', '12 Des', btn('Lihat jalur Low risk', 'secondary', 'lowrisk')));
  const need = L.filter(isBlocking).length;
  return `${h1('Inbox', 'Anda hanya dipanggil saat perlu: jawab pertanyaan, ambil keputusan, atau tangani blocker. Sisanya jalan sendiri.', need ? pill(`${need} butuh tindakan`, 'approval', true) : pill('Tidak ada yang butuh tindakan', 'delivered', true))}
    <div class="grid main-side"><div class="stack">${card('', inboxChips(), { cls: 'soft' })}${L.filter(showItem).join('')}</div>
    <div class="stack">${card('Kapan saya dipanggil', checks(['Pertanyaan klarifikasi (3–5 per putaran)', 'Approval di gate G1 · G2 · G3', 'Request blocked setelah retry habis', 'Eskalasi reminder yang tidak ditindak']), { cls: 'soft' })}${note('amber', '<b>Default aman + timeout.</b> Pertanyaan non-blocking yang tidak dijawab memakai default dan asumsinya dicatat di <code>questions.md</code> — Anda bisa mengubahnya nanti.')}</div></div>`;
} };

// Inbox Rina: item gate #217 mengikuti tahap demo. Setelah G1 disetujui, item G1 tetap tampil sebagai "selesai" (bukan hilang).
SCREENS.inboxR = { no: '09', label: 'Inbox Rina · PM', active: 'inbox', crumb: 'Mobile Platform / Inbox', user: 'Rina', html: () => {
  const s = S.st217; const L = [];
  const open = btn('Buka #217', 'secondary', 'detail');
  const sub = `${H.ROLE.Rina} (tim 2 orang). Item kuning menunggu keputusan Anda; Anda tidak bisa menyetujui request yang Anda ajukan sendiri.`;
  if (s === 'validate' || s === 'clarify') L.push(item('info', '#217 · Menunggu jawaban Dimas', 'Satu pertanyaan blocking belum dijawab, jadi spec belum final dan belum bisa diajukan ke G1. Anda dipanggil setelah jawabannya masuk.', s === 'clarify' ? '13 Des 16:20' : '12 Des 10:20'));
  else if (s === 'design') L.push(item('info', '#217 · Spec + rencana implementasi sedang disusun', 'Jawaban Dimas sudah diterima. Analyst Agent menyelesaikan <code>spec.md</code> dan Design Agent menulis <code>plan.md</code> + <code>tasks.md</code>. Belum ada yang perlu Anda putuskan — G1 #217 segera menunggu Anda setelah keduanya selesai.', UPD217[s], open));
  else if (s === 'g1') L.push(item(S.specVer === 2 ? 'blocked' : 'needs', `#217 · Biometric login — ${S.specVer === 2 ? 'Blocked / butuh input · ' : ''}Setujui spec + rencana (G1)`, `${S.specVer === 2 ? '<b>Revisi diminta</b> — status Blocked / butuh input, build belum dimulai. ' : ''}${S.replanG1 ? '<b>G1 diulang</b> setelah rework 2× gagal di TC-10 — Design Agent menyusun ulang <code>plan.md</code> + <code>tasks.md</code> (v2). Approval sebelumnya tidak berlaku untuk rencana baru. ' : ''}Jawaban Dimas sudah diterapkan pada spec${S.specVer === 2 ? '. Ini <b>spec v2</b> setelah perubahan yang Anda minta — approval v1 tidak berlaku' : ''}. Spec dari Analyst Agent: FR-01..03, NFR-03, AC-01..04. Rencana dari Design Agent: <code>plan.md</code> + <code>tasks.md</code> (U-01..U-04). Anda menyetujui keduanya sekaligus; keputusan ini mendaftarkan ${H.evid('R01')} dan ${H.evid('R02')}.`, UPD217[s], btn('Tinjau spec + rencana', 'primary', 'g1'), { cls: 'amber', blocking: true }));
  if (past('build')) L.push(item('delivered', `#217 · Spec v${S.specVer} + rencana disetujui (G1)`, `Anda menyetujui <code>spec.md</code> v${S.specVer} (hash <code>spec:${specHash()}</code>) bersama <code>plan.md</code> + <code>tasks.md</code> · ${H.evid('R01')} dan ${H.evid('R02')} terdaftar. ${['build', 'verify', 'rework'].includes(s) ? 'Build & verify berjalan: Coding Agent, Reviewer independen, dan QA Agent bekerja. Setelah itu merge kembali ke inbox Anda untuk G2.' : 'Build & verify sudah lewat — keputusan berikutnya ada di item G2 dan G3.'}`, '14 Des 09:10', open, { cls: 'green' }));
  if (s === 'reworkPr') L.push(item('running', '#217 · Rework berjalan', 'Anda meminta rework pada PR #219. Coding Agent memperbaiki unit terdampak; PR v2 akan kembali ke inbox Anda dan butuh approval baru.', '14 Des 12:30', btn('Lihat rework', 'secondary', 'changes')));
  else if (s === 'g2') L.push(item('needs', '#217 · Biometric login — Setujui merge (G2)', `Policy ✓ · CI ✓ (unit 61/61, E2E 24/24 di preview env) · Reviewer agent independen (model berbeda) ✓ · Diff sesuai AC ✓. Risk High · Anda sudah approver G1 → G2 <b>boleh</b> Anda putuskan hanya karena reviewer agent independen lolos + diff sesuai AC + CI hijau${S.prVer === 2 ? '. Ini <b>PR v2</b> — approval sebelumnya dibatalkan karena rework' : ''}. Keputusan ini mendaftarkan ${H.evid('R09')}.<br><span class="small">Opsi 1 (kompensasi reviewer agent) · asumsi prototipe, belum final — lihat DECISIONS Q5/T4.</span>`, '14 Des 12:05', btn('Tinjau & putuskan', 'primary', 'g2') + btn('Lihat evidence', 'secondary', 'trace'), { cls: 'amber', blocking: true }));
  else if (afterG2()) L.push(item('delivered', `#217 · Merge ${prNo()} disetujui (G2)`, `Anda menyetujui merge commit <code>${commit()}</code>${S.prVer === 2 ? ' (PR v2 setelah rework)' : ''} dengan kompensasi reviewer agent independen (opsi 1 · asumsi, belum final). ${H.evid('R09')} terdaftar.`, '14 Des 13:00', open, { cls: 'green' }));
  if (s === 'g3') L.push(item('needs', '#217 · Biometric login — Setujui rilis (G3)', `G2 sudah Anda setujui · staging pipeline lolos. Risk High (menyentuh autentikasi) → G3 wajib. Rilis canary 5%: SRE / Monitor Agent mengawasi metrik; rollback dijalankan pipeline (GitOps), bukan agent. Keputusan ini mendaftarkan ${H.evid('R10')}.`, UPD217[s], btn('Tinjau & putuskan', 'primary', 'g3'), { cls: 'amber', blocking: true }));
  else if (past('g3')) L.push(item('delivered', '#217 · Rilis disetujui (G3)', `${H.evid('R10')} terdaftar. ` + (s === 'rollback' ? 'Canary dinilai tidak sehat → pipeline me-rollback otomatis. Insiden #220 dibuka sebagai request baru.' : s === 'healthy' ? 'Canary sehat → promosi ke rilis penuh 100% oleh pipeline · DONE.' : 'Canary 5% aktif. SRE / Monitor Agent membaca metrik; pipeline me-rollback otomatis bila error &gt; 2%.'), UPD217[s], btn(s === 'rollback' ? 'Lihat rilis' : s === 'canary' ? 'Pantau rilis' : 'Lihat Deliverables', 'secondary', s === 'healthy' ? 'deliv' : 'release'), { cls: s === 'rollback' ? 'red' : 'green' }));
  if (S.st217 === 'rejected') L.push(item('info', `#217 · Anda menolak di ${S.rejectGate === 'g1' ? 'G1' : S.rejectGate === 'g2' ? 'G2' : 'G3'}`, 'Dimas (initiator) diminta memutuskan: ajukan ulang atau tutup. Tidak ada tindakan Anda sampai itu.', UPD217.rejected));
  L.push(item('info', '#222 · Spec disetujui (G1) · build berjalan', 'Risk Medium · Anda approver G1 dan G2 untuk request ini.', '13 Des 15:20'));
  L.push(item('info', '#208 · Blocked, reminder terkirim', 'Dimas belum menangani #208. Jika 48 jam tidak ditindak, dieskalasi ke Anda sebagai admin.', '12 Des 14:05'));
  L.push(item('info', 'Policy reminder diubah (Admin)', 'Anda mengubah reminder klarifikasi 24 jam · eskalasi 48 jam. Berlaku untuk request baru mulai 13 Des.', '13 Des'));
  return `${h1('Inbox', sub, pill(`${L.filter(isBlocking).length} menunggu keputusan`, 'approval', true))}
    <div class="grid main-side"><div class="stack">${card('', inboxChips(), { cls: 'soft' })}${L.filter(showItem).join('')}</div>
    <div class="stack">${card('Aturan approval · tim 2 orang', checks([{ text: 'Self-approval dilarang: pengaju tidak bisa menyetujui requestnya sendiri' }, { text: 'Risk High: PM boleh G2 setelah G1 hanya jika reviewer agent independen (model berbeda) lolos + diff sesuai AC + CI ✓' }, { text: 'Perubahan material mengubah hash & membatalkan approval' }, { text: 'Semua keputusan tercatat di evidence register' }]), { cls: 'soft' })}${s === 'g2' ? H.Q5() : ''}</div></div>`;
} };
const q = (n, text, o) => `<div class="q"><span class="n">${n}</span><div class="stack" style="gap:8px"><div class="row" style="gap:8px"><b>${text}</b>${o.blocking ? pill('Blocking', 'approval') : pill('Non-blocking', 'neutral')}</div><div class="opts">${o.opts.map((v, i) => `<label class="opt"><input type="radio" name="q${n}" value="${v}" ${(!o.blocking && i === 0) ? 'checked' : ''}>${v}${i === o.rec ? pill('Rekomendasi agent', 'ai') : ''}</label>`).join('')}<label class="opt"><input type="radio" name="q${n}" value="Lainnya (ditulis sendiri)">Lainnya…</label></div><span class="small">${o.blocking ? 'Wajib dijawab — tidak ada default. Request tidak lanjut sebelum dijawab.' : `Default aman bila tidak dijawab: <b>${o.def}</b>`}</span></div></div>`;
// Klarifikasi #217. Tahap: validate (belum diajukan) → clarify (form aktif) → design dan setelahnya (sudah dijawab: pertanyaan terkunci, jawaban ditampilkan apa adanya).
SCREENS.clarify = { no: '10', label: 'Klarifikasi #217', active: 'inbox', crumb: 'Mobile Platform / Inbox / #217', user: 'Dimas', html: () => {
  const s = S.st217, done = past('design');
  const QS = [
    [1, 'Bagaimana dengan perangkat yang tidak punya biometric?', { blocking: false, def: 'Tetap login password seperti biasa', rec: 0, opts: ['Tetap login password seperti biasa', 'Wajib aktifkan biometric saat pertama kali buka'] }],
    [2, 'Saat sesi biometric 5 menit habis, apa yang diminta dari pengguna?', { blocking: false, def: 'Diminta biometric lagi (bukan password)', rec: 0, opts: ['Diminta biometric lagi (bukan password)', 'Diminta password lagi'] }],
    [3, 'Kalau biometric gagal 3 kali lalu PIN juga salah 3 kali: dikunci, atau fallback ke password?', { blocking: true, rec: 0, opts: ['Kunci sementara 15 menit (seperti password)', 'Fallback ke password', 'Kunci sampai hubungi CS'] }],
    [4, 'Apakah percobaan login biometric dicatat di audit log?', { blocking: false, def: 'Ya, tanpa data biometrik — hanya status sukses/gagal', rec: 0, opts: ['Ya, tanpa data biometrik — hanya status sukses/gagal', 'Tidak perlu dicatat'] }],
  ];
  const pick = (n, o) => (S.answers && S.answers[`q${n}`]) || (o.blocking ? 'Kunci sementara 15 menit (seperti password)' : o.def);
  const locked = QS.map(([n, t, o]) => { const v = pick(n, o), isDef = !o.blocking && v === o.def; return `<div class="q"><span class="n">${n}</span><div class="stack" style="gap:8px"><div class="row" style="gap:8px"><b>${t}</b>${o.blocking ? pill('Blocking', 'approval') : pill('Non-blocking', 'neutral')}${pill('Terkunci', 'delivered')}</div><div class="row" style="gap:8px"><span class="ok">✓</span><b style="font-weight:500">${v}</b></div><span class="small">${isDef ? 'Default aman (tidak dijawab) · tercatat di <code>questions.md</code>' : 'Jawaban Anda · sudah dipakai di spec · tidak bisa diubah dari sini'}</span></div></div>`; }).join('');
  const main = s === 'validate' ? card('Klarifikasi belum diajukan', note('blue', 'Validation Agent masih memeriksa #217. Pertanyaan klarifikasi muncul di sini setelah validasi lolos.') + btn('Lihat validasi', 'primary', 'validate'), { cls: 'soft' })
    : done ? card('Sudah dijawab · pertanyaan terkunci', note('green', `Jawaban dikirim 14 Des 09:00 dan sudah dipakai di spec v${S.specVer}. Pertanyaan ini tidak bisa dijawab ulang — perubahan keputusan berikutnya lewat G1 (Rina · approver G1 · manusia · minta perubahan → hash baru).`, '✓') + `<div class="stack" style="gap:14px">${locked}</div>` + `<div class="row">${btn('Buka #217', 'primary', 'detail')}${btn('Kembali ke Inbox', 'secondary', 'inbox')}${s === 'g1' ? btn('Lihat G1 (sebagai Rina)', 'secondary', 'g1') : ''}</div>`, { cls: 'green' })
    : `
    <form class="card" data-act="answer" data-require="q3" data-require-msg="Pertanyaan 3 wajib dijawab sebelum spec bisa difinalkan." style="gap:20px">
      <p class="sub" style="font-size:13px">Analyst Agent membaca deskripsi Anda dan menemukan 4 hal yang belum jelas. Tiap pertanyaan datang dengan rekomendasi agent; pertanyaan non-blocking punya default aman, yang blocking wajib Anda jawab.</p>
      ${QS.map(([n, t, o]) => q(n, t, o)).join('')}
      <div class="row between"><span class="small">Batas Senin 14 Des 16:20 · setelah itu pertanyaan non-blocking memakai default dan dicatat di <code>questions.md</code></span><span class="formerr" hidden></span><button type="submit" class="btn primary">Kirim jawaban</button></div>
    </form>`;
  return `
  ${h1('#217 · Biometric login (Face/Touch ID)', 'Klarifikasi · putaran 1 dari maks 3 · diajukan Analyst Agent 13 Des 16:20', `<div class="row">${RISK('High')}${ST217PILL()}</div>`)}
  ${progress()}
  <div class="grid main-side">
    ${main}
    <div class="stack">
      ${card('Cara kerja klarifikasi', checks(['Maks 3–5 pertanyaan per putaran', 'Maks 3 putaran, lalu eskalasi', 'Pertanyaan blocking menghentikan pekerjaan', 'Non-blocking: default aman + timeout', 'Selalu ada opsi "Lainnya" + rekomendasi agent', 'Wajib diajukan bila AC ambigu, menyentuh area berisiko (auth, payment, PII, migrasi data), atau bertentangan dengan constitution', 'Jawaban & asumsi tersimpan di questions.md']), { cls: 'soft' })}
      ${card('Setelah jawaban masuk', `<div class="tl">${ev('AI', 'Analyst Agent · finalkan spec (agent)', 'Jawaban Anda jadi FR-02 / AC-02 · asumsi default masuk <code>questions.md</code>', '')}${ev('AI', 'Design Agent · rencana implementasi (agent)', '<code>plan.md</code> + <code>tasks.md</code> · disusun sebelum G1', '')}${ev('H', 'Rina · approver G1 · manusia', 'Menyetujui spec + rencana sekaligus — atau minta perubahan', '')}${ev('AI', 'Build → Verify', 'Coding Agent mulai setelah G1', '')}</div>`, { cls: 'amber' })}
      ${done ? note('green', '<b>Sudah dijawab.</b> Pertanyaan terkunci pada jawaban di samping. Kalau keputusan perlu diubah, minta perubahan di G1 — hash spec baru dan approval diulang untuk versi baru.', '✓') : note('amber', '<b>Reminder</b> 24 jam sekali. Tidak ditindak 48 jam → eskalasi ke Approver → <code>BLOCKED</code>.')}
    </div>
  </div>` ;
} };

// 14 Rilis & monitoring. Selama canary: SRE / Monitor Agent (agent) membaca metrik dan menilai sehat / tidak; promosi dan rollback dijalankan pipeline (GitOps), bukan agent.
const REL_METRICS = () => {
  const bad = S.st217 === 'rollback';
  const m = (name, thr, v, ok, info) => ({ cells: [name, thr, `<span class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'}</span> ${v}`, pill(ok ? 'Sehat' : info ? 'Informasi' : 'Breach', ok ? 'delivered' : info ? 'info' : 'blocked', true)] });
  return [
    m('Error rate', '< 2%', bad ? '3,8%' : '0,4%', !bad),
    m('Crash rate', '< 1%', '0,1%', true),
    m('Login success rate', '≥ baseline − 0,5 pp', bad ? '96,1%' : '99,2%', !bad),
    m('Fallback ke PIN', 'informasi (tidak menentukan keputusan otomatis)', '1,9%', true, true),
  ];
};
const REL_WHO = () => `<div class="roles">${[
  ['🤖', 'a', 'SRE / Monitor Agent', 'mengawasi canary (agent)', 'Membaca metrik selama canary (APM + log login) dan menilai sehat / tidak. Tidak men-deploy dan tidak me-rollback.'],
  ['⚙️', 's', 'Pipeline GitOps', 'promosi & rollback (sistem)', 'Menjalankan promosi 5% → 25% → 100% atau rollback sesuai penilaian kesehatan — rollback bukan tindakan agent.'],
  ['🤖', 'a', 'Release Agent', 'picu rilis (agent)', 'Hanya memicu GitOps setelah G3; tidak memegang kredensial production.'],
  ['👤', 'h', 'Rina', 'approver G3 (manusia)', `${H.ROLE.Rina}. Menyetujui rilis sebelum canary; selama canary manusia tidak diminta apa pun — hanya diberi tahu.`],
].map(([i, k, n, r, d]) => `<span class="ic ${k}">${i}</span><div><b>${n}</b> <span class="sub">${r}</span><span class="small">${d}</span></div>`).join('')}</div>`;
SCREENS.release = { no: '14', label: 'Rilis & monitoring', active: 'deliv', crumb: 'Mobile Platform / Deliverables / Rilis #217', user: 'Dimas', html: () => {
  const s = S.st217, out = past('canary');
  const stateCard = {
    canary: card('Canary 5% berjalan · auto-rollback siaga', `<p class="sub" style="font-size:13px">Rilis <code>sha256:7be1…c90d</code> aktif untuk 5% pengguna lewat flag <code>biometric_login</code>. SRE / Monitor Agent membaca metrik dan menilai sehat / tidak. Promosi 25% lalu 100% dijalankan pipeline setelah 24 jam sehat — tidak perlu approval baru. Bila metrik melanggar ambang <b>kapan pun dalam 24 jam itu</b>, pipeline (GitOps) me-rollback sendiri.</p>
      <div class="row">${btn('Metrik sehat → promosi 100%', 'primary', null, 'healthy')}${btn('Health check gagal → auto-rollback', 'danger', null, 'rollback')}</div><span class="small">Dua tombol ini hanya untuk demo: pilih salah satu akhir cerita. Di produk nyata SRE / Monitor Agent menilai metrik dan pipeline yang mengeksekusi promosi atau rollback.</span>`, { cls: 'soft' }),
    healthy: card('Selesai · DONE', `${note('green', 'Canary sehat 24 jam → 25% → 100%. Rilis penuh. Monitoring tetap berjalan; insiden berikutnya otomatis membuka request baru di INTAKE.', '✓')}<div class="tl">${ev('AI', 'SRE / Monitor Agent · menilai sehat (agent)', 'Error 0,4% · crash 0,1% · login success 99,2% selama 24 jam', '15 Des 13:31')}${ev('Sys', 'Promosi 25% · dijalankan pipeline', 'Penilaian tetap sehat', '15 Des 13:36')}${ev('Sys', 'Promosi 100% · DONE · dijalankan pipeline', 'Flag menyala untuk semua pengguna', '15 Des 13:41')}</div><div class="row">${btn('Deliverables', 'primary', 'deliv')}${btn('Traceability', 'secondary', 'trace')}</div>`, { cls: 'green' }),
    rollback: card('Auto-rollback dijalankan · insiden #220 → INTAKE', `${note('red', 'Health check gagal <b>jam ke-5 dari canary</b> (mulai 13:31): error rate 3,8% (ambang 2%) selama 5 menit di kelompok canary. SRE / Monitor Agent menilai tidak sehat; pipeline membatalkan rilis sendiri — bukan agent, tidak menunggu manusia.')}<div class="tl">${ev('AI', 'SRE / Monitor Agent · menilai tidak sehat (agent)', 'Error rate 3,8% &gt; 2% selama 5 menit · hanya kelompok canary (5%)', '14 Des 18:35')}${ev('Sys', 'Auto-rollback · dijalankan pipeline GitOps', 'Flag OFF · deploy ulang digest sebelumnya · selesai &lt; 5 menit, tanpa tindakan agent atau manusia', '18:40')}${ev('Sys', 'Issue insiden #220 dibuka otomatis', 'Bukti canary dilampirkan · masuk INTAKE sebagai request baru', '18:41')}${ev('H', 'Selanjutnya manusia', 'Dimas / Approver memutuskan langkah untuk #220 — pipeline tidak mengulang sendiri', '—')}</div>${kv([['Pengguna terdampak', '5% · 9 menit'], ['Kredensial production', 'Tidak ada yang dipegang agent — GitOps yang men-deploy ulang'], ['Laporan canary', `${H.evid('R11', true)} · terdaftar (error 3,8% → rollback)`], ['State #217', '<code>INTAKE</code> (lewat #220)']])}<div class="row">${btn('Lihat #220 di Requests', 'primary', 'requests')}${btn('Traceability', 'secondary', 'trace')}</div>`, { cls: 'red' }),
  }[s] || card('Belum rilis', `<p class="sub" style="font-size:13px">${past('g3') ? 'Menunggu G3 (Rina). Setelah disetujui, rilis masuk canary 5% dan halaman ini memantau metriknya.' : 'Rilis baru aktif setelah G2 dan G3. Di bawah ini rencana rilis yang sudah disiapkan.'}</p>${past('g2') ? btn('Buka G3 (sebagai Rina)', 'primary', 'g3') : btn('← Kembali ke #217', 'primary', 'detail')}`, { cls: 'soft' });
  const r11 = s === 'canary' ? 'sedang disusun · final saat promosi atau rollback' : s === 'healthy' || s === 'rollback' ? 'terdaftar' : 'belum ada canary';
  const acts = [
    ['Sys', 'Staging pipeline', 'Smoke test ✓ · artefak ditandatangani', '14 Des 13:10', 'g3'],
    ['H', 'Rina · approver G3 · manusia', 'Menyetujui rilis canary 5% · flag <code>biometric_login</code>', '14 Des 13:30', 'canary'],
    ['AI', 'Release Agent · picu rilis (agent)', 'Memicu GitOps · tanpa kredensial production', '14 Des 13:31', 'canary'],
    ['AI', 'SRE / Monitor Agent · mengawasi canary (agent)', s === 'rollback' ? 'Menilai tidak sehat · error rate 3,8% > 2% selama 5 menit' : 'Membaca metrik tiap menit · menilai sehat', s === 'canary' ? 'live' : s === 'healthy' ? '15 Des 13:31' : '14 Des 18:35', 'canary'],
    s === 'rollback' ? ['Sys', 'Auto-rollback · dijalankan pipeline GitOps', 'Flag OFF · kembali ke digest sebelumnya · bukan agent', '14 Des 18:40', 'rollback'] : s === 'healthy' ? ['Sys', 'Promosi 100% · DONE · dijalankan pipeline', 'Monitoring lanjut', '15 Des 13:41', 'healthy'] : null,
  ].filter(a => a && past(a[4])).map(a => ev(a[0], a[1], a[2], a[3])).join('');
  return `
  ${h1('Rilis #217 · Biometric login', `Digest <code>sha256:7be1…c90d</code> · PR ${prNo()} · commit <code>${commit()}</code>`, `<div class="row">${RISK('High')}${ST217PILL()}</div>`)}
  ${progress()}
  <div class="grid main-side">
    <div class="stack">
      ${stateCard}
      ${card('Metrik canary', table(['Metrik', 'Ambang', 'Nilai', 'Status'], REL_METRICS()), { sub: `Sumber: APM + log login · dibaca SRE / Monitor Agent selama canary · dibandingkan dengan baseline 7 hari sebelumnya · hasilnya menjadi ${H.evid('R11')} laporan canary.` })}
      ${card('Aktivitas rilis', `<div class="tl">${acts || '<span class="small">Belum ada aktivitas rilis — #217 belum melewati G3.</span>'}</div>`)}
    </div>
    <div class="stack">
      ${card('Siapa mengawasi canary', REL_WHO(), { cls: 'soft', foot: `<div class="row" style="gap:6px 14px;flex-wrap:wrap"><span class="small">${H.evid('R10', true)}: ${out ? 'terdaftar' : 'belum — menunggu keputusan G3'}</span><span class="small">${H.evid('R11', true)}: ${r11}</span></div>` })}
      ${card('Rencana rilis (disetujui di G3)', kv(G3_PLAN().map(r => [r[0], r[1]])), { cls: 'soft' })}
      ${card('Jaring pengaman', checks(['Promosi dijalankan pipeline hanya bila SRE / Monitor Agent menilai sehat', 'Auto-rollback dijalankan pipeline (GitOps) — bukan agent, tanpa menunggu manusia', 'Flag bisa dimatikan seketika', 'Insiden → issue baru → INTAKE', 'Tidak ada approval baru untuk promosi 25% / 100%']), { cls: 'green' })}
      <div class="row">${btn('Deliverables', 'secondary', 'deliv')}${btn('Traceability', 'secondary', 'trace')}</div>
    </div>
  </div>`;
} };

// 15 Deliverables. Evidence register dirender dari H.EVID (R01–R11); status "terdaftar" dihitung dari tahap #217 (sudah lewat tahap pendaftarannya).
SCREENS.deliv = { no: '15', label: 'Deliverables', active: 'deliv', crumb: 'Mobile Platform / Deliverables', user: 'Dimas', html: () => {
  const s = S.st217, out = past('canary'), g2done = past('g3');
  const after = k => ST217.indexOf(s) > ST217.indexOf(k);
  const st = s === 'healthy' ? pill('Delivered · 100%', 'delivered', true) : s === 'rollback' ? pill('Rollback', 'blocked', true) : s === 'canary' ? pill('Deploy · canary', 'running', true) : s === 'g3' ? pill('Menunggu G3', 'approval', true) : pill('Belum rilis', 'neutral');
  const flag = s === 'healthy' ? 'ON · 100%' : s === 'rollback' ? 'OFF (di-rollback)' : s === 'canary' ? 'ON · 5%' : 'OFF';
  // [id bukti, terdaftar setelah tahap ini, label tahap pendaftaran]
  const REG = [['R01', 'g1', 'G1'], ['R02', 'g1', 'G1'], ['R03', 'build', 'Build'], ['R04', 'build', 'Build'], ['R05', 'rework', 'Verify'], ['R06', 'rework', 'Verify'], ['R07', 'rework', 'Verify'], ['R08', 'rework', 'Verify'], ['R09', 'g2', 'G2'], ['R10', 'g3', 'G3'], ['R11', 'canary', 'Canary']];
  const rows = REG.map(([id, at, lbl]) => {
    const e = H.EVID.find(x => x[0] === id), v2 = s === 'reworkPr' && ['R07', 'R08', 'R09'].includes(id);
    let status;
    if (v2) status = pill('Dibatalkan · PR v2', 'blocked', true) + ' <span class="small">bukti lama dibatalkan · terdaftar ulang untuk PR v2</span>';
    else if (id === 'R11' && s === 'canary') status = pill('Sedang disusun', 'running', true) + ` <span class="small">final di tahap ${lbl}</span>`;
    else if (after(at)) status = pill('Terdaftar', 'delivered', true) + ` <span class="small">sejak ${lbl}</span>`;
    else status = pill('Belum terdaftar', 'neutral') + ` <span class="small">terdaftar setelah ${lbl}</span>`;
    return { cells: [H.evid(id), `<b>${e[1]}</b>`, e[2], lbl, status] };
  });
  const nReg = REG.filter(([id, at]) => after(at)).length - (s === 'reworkPr' ? 3 : 0) - (s === 'canary' ? 1 : 0);
  return `
  ${h1('Deliverables', 'Rilis, evidence, dan traceability. Hijau berarti terverifikasi: ada bukti, approver, dan hash yang cocok.', btn('Traceability', 'secondary', 'trace') + btn('Audit controls', 'ghost', 'audit'))}
  ${card('', table(['Release', 'Request', 'Status', 'Canary', 'Rollback', 'Approver', 'Tanggal'], [
    { nav: 'release', cells: [`<b>#217</b>`, 'Biometric login', st, out ? s === 'rollback' ? '5% · di-rollback' : s === 'healthy' ? '5% → 25% → 100%' : '5% berjalan' : '—', 'error > 2% · crash > 1%', s === 'rollback' ? 'Otomatis (pipeline)' : out ? 'Rina (G3)' : '—', out ? UPD217[s] : '—'] },
    { nav: 'lowrisk', cells: [`<b>#212</b>`, 'Copy halaman login', pill('Delivered', 'delivered', true), '10% → 100%', 'error > 2%', 'Otomatis (policy Low)', '12 Des'] },
    { cells: [`<b>#190</b>`, 'Pengingat tagihan', pill('Delivered', 'delivered', true), '5% → 100%', 'error > 2%', 'Rina', '5 Des'] },
    { cells: [`<b>#182</b>`, 'Mode gelap', pill('Delivered', 'delivered', true), '10% → 100%', 'error > 2%', 'Rina', '28 Nov'] },
  ]))}
  <div class="grid g2">
    ${card('#217 · Detail rilis', kv([
      ['Digest', '<code>sha256:7be1…c90d</code>'],
      ['Commit', `<code>${commit()}</code> · PR ${prNo()}${S.prVer === 2 ? ' (v2 setelah rework G2)' : ''}`],
      ['Spec', `v${S.specVer} · <code>spec:${specHash()}</code>${past('build') ? ` · ${H.evid('R01')} approval G1 terdaftar` : ''}`],
      ['Rencana implementasi', `${H.evid('R02')} <code>plan.md</code> + <code>tasks.md</code> · ${past('build') ? 'disetujui bersama spec di G1' : s === 'design' ? 'sedang disusun Design Agent' : s === 'g1' ? 'menunggu keputusan G1' : 'menunggu jawaban klarifikasi'}`],
      ['Feature flag', `<code>biometric_login</code> ${flag}`],
      ['Rencana canary', out ? '5% (maks. 24 jam, rollback kapan pun) → 25% → 100%' : 'Belum aktif'],
      ['Promosi 25% / 100%', out ? 'Dijalankan pipeline bila SRE / Monitor Agent menilai sehat — tidak perlu approval baru' : 'Belum aktif'],
      ['Auto-rollback', 'Dijalankan pipeline (GitOps) — bukan agent — bila error rate > 2% atau crash > 1% selama canary'],
      ['Insiden dari canary', s === 'rollback' ? `<span class="no">✕</span> Terjadi · issue <b>#220</b> dibuka otomatis → INTAKE` : 'Otomatis membuka issue baru → masuk INTAKE lagi'],
      ['Test report', past('g2') ? `${H.evid('R05', true)} · E2E 24/24 (Playwright · preview env) · unit 61/61 · TC-01..TC-24` : `${H.evid('R05', true)} · belum terdaftar`],
      ['Laporan canary', `${H.evid('R11', true)} · ${s === 'canary' ? 'sedang disusun' : s === 'healthy' ? 'terdaftar · sehat 24 jam → 100%' : s === 'rollback' ? 'terdaftar · error 3,8% → rollback' : 'belum ada canary'}`],
      ['G1', past('build') ? `Rina · approver G1 · manusia · spec v${S.specVer} + rencana · 14 Des 09:10` : 'Menunggu'],
      ['G2', g2done ? `Rina · approver G2 · manusia · ${H.evid('R09')} · 14 Des 13:00 · kompensasi reviewer agent independen (opsi 1 · asumsi, belum final)` : s === 'reworkPr' ? `Approval lama dibatalkan · PR v2 menunggu G2 baru` : 'Menunggu'],
      ['G3', out ? `Rina · approver G3 · manusia · ${H.evid('R10')} · 14 Des 13:30` : 'Menunggu'],
    ]), { cls: s === 'healthy' ? 'green' : s === 'rollback' ? 'red' : out ? 'green' : '' })}
    <div class="stack">
      ${card('Yang selalu tersedia untuk audit', checks(['request.md · questions.md · spec.md + hash', 'plan.md · tasks.md', 'Issue + PR + commit + CI run', 'test-report.md · release.md', 'Siapa menyetujui apa & kapan', 'Digest artefak rilis · audit log tool call agent']), { cls: 'soft' })}
    </div>
  </div>
${card(`Evidence register #217 · ${nReg} dari ${H.EVID.length} terdaftar`, table(['ID', 'Bukti', 'Isi', 'Terdaftar di', 'Status'], rows), { cls: 'soft', sub: 'Satu daftar bukti untuk semua gate dan tahap. Perubahan material (spec atau commit baru) mengubah hash, membatalkan bukti di hilirnya, dan mengulang gate.' })}
` ;
} };

// 19 Access denied (default deny). Semua tombol punya tujuan.
SCREENS.denied = { no: '20', label: 'Access denied', active: 'projects', crumb: 'Project B · Payment System', user: 'Dimas', project: 'Project B · Payment System', projectSub: 'Tidak dapat diakses', scope: 'Project B (ditolak)', html: () => `
  <div class="center"><div class="card denied" style="gap:16px">
    <span class="av red lg" style="width:48px;height:48px;border-radius:999px;font-size:18px">!</span>
    <h1 style="font-size:22px">Akses ditolak</h1>
    <p class="sub">Anda tidak terdaftar sebagai anggota <b>Project B · Payment System</b>. Mengetahui ID atau URL proyek tidak memberi akses.</p>
    ${note('red', '<b>Tidak ada metadata bocor.</b> Halaman ini tidak menampilkan nama repo, anggota, jumlah request, atau activity proyek lain. API, pencarian, file, dan notifikasi ditolak dengan pola yang sama (TC-01).')}
    <div class="row" style="justify-content:center">${btn('← Kembali ke My Projects', 'primary', 'projects')}${btn('Ke Overview', 'secondary', 'overview')}</div>
    <span class="small">Default deny · private projects · scope per proyek dari SSO · akses hanya diberikan lewat assignment dari PM proyek</span>
  </div></div>` };
