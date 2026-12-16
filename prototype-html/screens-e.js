// Layar 24 (Chat concierge) & 25 (Contoh kecil #218). Semua nama top-level di file ini berawalan E_ (satu global scope dengan screens-b/c/d).
// State lokal layar chat (bukan localStorage): step 0 = baru 2 pesan pertama + chip jawaban; step 1 = sisa percakapan dibuka setelah chip diklik.
const E_CHAT = { step: 0, ans: 0 };
const E_MSG = (cls, who, time, body) => `<div class="msg ${cls}"><span class="who">${who} · ${time}</span>${body}</div>`;
// Ringkasan yang dikirim ulang oleh Concierge Agent sebelum request dibuatkan issue — teks di sini dipakai di pesan dan di layar #218
const E_SUMMARY = '<b>Masalah:</b> kolom nomor ponsel di form pendaftaran masih menerima teks apa pun.<br><b>Usulan:</b> tambahkan validasi format sebelum data disimpan.<br><b>Scope:</b> satu komponen form, tanpa perubahan API.';
const E_ANS_TXT = ['+62, lalu 9–13 digit angka.', '08xx juga boleh, jangan ditolak.'];
const E_MSGS = () => {
  const s = E_CHAT.step, a = E_CHAT.ans;
  const out = [
    E_MSG('me', 'Dimas', '09:41', 'halo, di form daftar nomor ponsel masih bisa disimpan sembarang, tolong divalidasi'),
    E_MSG('bot', 'Concierge Agent', '09:41', `Siap. Saya teruskan ini sebagai request di repo <code>mobile-app</code>. Ringkasannya begini — koreksi kalau salah:<br><span class="small">${E_SUMMARY}</span><br><br><b>1 pertanyaan klarifikasi:</b> format nomor ponsel apa yang diizinkan?`),
  ];
  if (!s) {
    out.push(`<div class="stack" style="gap:6px;align-self:flex-start" id="echips"><span class="small">Pilih jawaban (atau ketik bebas):</span><div class="row" style="gap:8px"><button type="button" class="chip" onclick="E_ANS(1)">+62 · 9–13 digit</button><button type="button" class="chip" onclick="E_ANS(2)">08xx juga boleh</button></div></div>`);
    return out.join('');
  }
  out.push(E_MSG('me', 'Dimas', '09:42', a === 3 ? E_CHAT.txt : E_ANS_TXT[a - 1] || E_ANS_TXT[0]));
  out.push(E_MSG('bot', 'Concierge Agent', '09:42', `${a === 2 ? 'Oke — 08xx diterima di input dan dinormalisasi ke +62 saat disimpan.' : a === 3 ? 'Oke — jawaban Anda saya teruskan apa adanya ke Validation Agent. Di contoh ini percakapan dilanjutkan dengan format standar (+62).' : 'Oke. Input lokal 08xx akan dinormalisasi ke +62 agar formatnya seragam.'}<br><br><b>Request jadi issue #218</b> di repo <code>mobile-app</code>. Ringkasan issue: <code>Validasi format nomor ponsel di form pendaftaran</code> (pengaju: Anda).<span class="small">Risk <b>Low</b> · validasi input di satu form, tidak menyentuh autentikasi, pembayaran, migrasi data, atau izin akses.</span><br><br>Lanjut ke <b>intake yang sama seperti dari form</b>: Validation Agent → spec mini → cek policy Low risk. Kalau semua syarat lolos, merge otomatis; kalau tidak, naik ke gate manusia. Saya tidak bisa menyetujui apa pun — jalurnya ditentukan policy.<div class="row" style="margin-top:10px">${btn('Buka #218 →', 'primary', 'demo218')}</div>`));
  out.push(E_MSG('bot', 'Concierge Agent', '10:05', `<b>Update #218:</b> selesai · ${RISK('Low')} ${pill('Delivered', 'delivered', true)}<span class="small">CI ✓ · reviewer independen ✓ · merge otomatis sesuai policy Low · rilis penuh 10:05. Bukti terdaftar di issue.</span><div class="row" style="margin-top:10px">${btn('Lihat jalur #218', 'secondary', 'demo218')}<button type="button" class="btn ghost" onclick="E_RESET()">↺ Mulai ulang percakapan</button></div>`));
  return out.join('');
};
// Dipanggil dari chip jawaban (onclick inline). Hanya mengganti isi kotak chat supaya posisi gulir tidak berubah; state demo #217 (S) tidak disentuh.
// Pill status di header kartu chat (dipakai saat render dan diperbarui langsung oleh E_ANS/E_RESET).
const E_PILL = () => pill(E_CHAT.step ? 'Request #218 dibuat' : 'Menunggu jawaban', E_CHAT.step ? 'delivered' : 'needs', true);
function E_ANS(i) { E_CHAT.step = 1; E_CHAT.ans = i; const b = document.getElementById('echat'); if (!b) return; b.innerHTML = E_MSGS(); E_SYNC(b); b.lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
function E_RESET() { E_CHAT.step = 0; E_CHAT.ans = 0; E_CHAT.txt = ''; const i = document.getElementById('echat-in'); if (i) i.value = ''; const b = document.getElementById('echat'); if (!b) return; b.innerHTML = E_MSGS(); E_SYNC(b); }
// C16 · input teks beneran: jawaban bebas jadi pesan Dimas (di-escape), lalu Concierge melanjutkan contoh yang sama (a = 3).
function E_SEND(i) { const v = (i.value || '').trim(); if (!v) { i.focus(); return; } E_CHAT.step = 1; E_CHAT.ans = 3; E_CHAT.txt = v.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); i.value = ''; const b = document.getElementById('echat'); if (!b) return; b.innerHTML = E_MSGS(); E_SYNC(b); b.lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
// Ganti juga pill di header kartu (elemen terakhir <header>) supaya statusnya tidak tertinggal.
function E_SYNC(b) { const h = b.closest('.card')?.querySelector('header'); if (h && h.lastElementChild?.classList.contains('pill')) h.lastElementChild.outerHTML = E_PILL(); }

// 23 Chat concierge
const E_CHATROLES = ['Concierge Agent', 'Validation Agent', 'Reviewer Agent'];
SCREENS.chat = { no: '24', label: 'Chat concierge', crumb: 'My Workspace / Chat', user: 'Dimas', html: () => `
  ${h1('Chat concierge', 'Slack / Telegram / WhatsApp · contoh: request #218 masuk lewat chat dan tetap menjadi issue di repo. Klik chip jawaban untuk melanjutkan percakapan.', `<div class="row">${pill('Telegram · #mobile-platform', 'info')}${btn('← Overview', 'ghost', 'overview')}</div>`)}
  <div class="grid main-side">
    <div class="stack">
      ${card('Concierge Agent', `<div class="chat" id="echat" aria-live="polite">${E_MSGS()}</div><div class="row" style="margin-top:12px"><input id="echat-in" type="text" style="flex:1;min-width:0" placeholder="Ketik jawaban atau koreksi ringkasan…" aria-label="Pesan ke Concierge Agent" onkeydown="if (event.key === 'Enter') { event.preventDefault(); E_SEND(this); }"><button type="button" class="btn primary" onclick="E_SEND(this.previousElementSibling)">Kirim</button></div>`, { sub: 'Akun Telegram Anda terikat akun SSO · semua pesan dicatat di audit log', right: E_PILL(), cls: E_CHAT.step ? '' : 'amber' })}
      ${card('Siapa saja di balik chat', `<div class="roles">${ROLES.filter(r => E_CHATROLES.includes(r[2])).map(([i, k, n, r, d]) => `<span class="ic ${k}" title="${k === 'a' ? 'Agent AI' : 'Sistem'}">${i}</span><div><b>${n}</b> <span class="sub">${r}</span><span class="small">${d}</span></div>`).join('')}</div>`, { sub: '🤖 agent · ⚙️ sistem — peran operasional, bukan akun login' })}
    </div>
    <div class="stack">
      ${card('Cara kerja', `<p class="sub" style="font-size:13px">Chat hanyalah <b>pintu masuk</b>. Ia tidak punya jalur sendiri — semua yang masuk dari chat diperlakukan sama seperti request dari form.</p>${checks([
        { text: 'Request tetap menjadi <b>issue di repo</b> — issue, spec, dan PR adalah sumber kebenaran, bukan percakapan chat' },
        { text: 'Lewat <b>intake yang sama</b>: validasi sebagai input tidak tepercaya, policy, spec, lalu gate sesuai risk' },
        { text: 'Concierge Agent <b>tidak bisa menyetujui apa pun</b> — hanya meringkas, bertanya, dan meneruskan' },
        { text: 'Identitas terikat <b>akun SSO</b> (Slack/Telegram/WhatsApp di-link ke akun kantor) — tidak ada login agent' },
        { text: 'Token GitHub fine-grained: <b>read + comment saja</b> — tidak bisa merge atau rilis' },
      ])}${note('blue', '<b>Sumber:</b> dokumen riset §3.1 — "Front door chat: Hermes Agent (Slack/Telegram) dengan profile intake + PM, <code>approvals.mode: smart</code>, backend Docker/sandbox, token GitHub fine-grained read + comment saja."')}`, { cls: 'soft' })}
      ${card('Bandingkan', `<p class="sub" style="font-size:13px">#218 masuk dari chat dan lewat otomatis karena Low risk. #217 (biometric login) masuk dari form dan lewat tiga gate karena High risk. Jalurnya sama, yang membedakan hanya risk tier.</p><div class="row">${btn('Lihat #218', 'primary', 'demo218')}${btn('Lihat #217', 'secondary', 'detail')}</div>`)}
    </div>
  </div>` };

// 25 Contoh kecil #218
const E_218_CHAIN = [
  { k: '09:41 · Intake', t: 'Chat → issue #218', d: 'Concierge Agent membuat issue di mobile-app' },
  { k: '09:43 · Validasi', t: 'Validation Agent', d: 'Input tidak tepercaya · lengkap · tanpa injection' },
  { k: '09:45 · Spec mini', t: '1 FR + 1 AC', d: 'Analyst Agent · 0 pertanyaan blocking' },
  { k: '09:46 · Policy', t: 'Low · otomatis', d: 'Bukan G1 manusia · semua syarat ✓' },
  { k: '09:52 · Auto-merge', t: 'Merge tanpa G2', d: 'CI ✓ · reviewer independen ✓ · diff vs AC ✓' },
  { k: '10:05 · Rilis', t: 'Rilis penuh', d: 'Tanpa G3 · canary 10% sehat → 100%' },
];
const E_218_ROWS = [
  ['Intake', '09:41–09:42', 'Dari chat Telegram → issue <code>#218</code> di repo mobile-app, pengaju Dimas. Label <code>agent-ok</code> dari maintainer.', ''],
  ['Validasi', '09:43', 'Validation Agent (read-only): kelengkapan ✓, konteks repo ✓, tidak ada instruksi tersembunyi di pesan. Tidak memberi label sendiri.', ''],
  ['Spec mini', '09:45', 'Analyst Agent menulis FR-01 + AC-01. Tidak ada yang perlu ditanyakan — AC langsung testable.', ''],
  ['Cek policy Low', '09:46', 'Risk Low dan semua syarat policy lolos → lanjut tanpa G1.', ''],
  ['Build + verifikasi', '09:47–09:51', 'Coding Agent mengubah 1 komponen form; reviewer independen (model berbeda) 0 temuan; unit test 6/6 baru + regresi form 14/14.', `${evid('R03')} ${evid('R04')} ${evid('R05')} ${evid('R06')}`],
  ['Auto-merge', '09:52', 'Policy merge: CI ✓ · reviewer ✓ · diff sesuai AC ✓ → merge otomatis, tanpa G2.', `${evid('R08')}`],
  ['Rilis penuh', '09:55–10:05', 'Canary 10% selama 10 menit, metrik sehat → 100%. Tanpa G3. Dimas & Rina diberi tahu lewat chat.', `${evid('R11')}`],
];
const E_218_CHECKS = [
  { text: `<b>Risk Low</b> — validasi input di satu form; bukan autentikasi, pembayaran, migrasi data, atau perubahan izin akses (definisi High risk di DECISIONS Q4)` },
  { text: `<b>CI hijau</b> — lint, build, dan unit test lolos per commit ${evid('R04')}` },
  { text: `<b>Reviewer agent independen</b> (model berbeda dari agent penulis) lolos, 0 temuan ${evid('R06')}` },
  { text: `<b>Diff kecil</b> — ±18 baris di 2 file, semua terpetakan ke AC ${evid('R03')}` },
  { text: `<b>Hanya satu komponen form</b> (<code>PhoneInput</code>) — tidak menyentuh API publik, data PII baru, atau skema database` },
  { text: `<b>Spec mini</b> — 1 FR testable + 1 AC, tidak bertentangan dengan constitution ${evid('R02')}` },
  { text: `<b>Test report QA</b> — unit 6/6 baru + regresi form 14/14 ${evid('R05')}` },
  { text: `<b>Policy "Low: merge otomatis" menyala</b> (aturan Admin) · canary + auto-rollback aktif` },
];
SCREENS.demo218 = { no: '25', label: 'Contoh kecil #218', active: 'requests', crumb: 'My Workspace / Requests / #218', user: 'Dimas', html: () => `
  ${h1('Issue #218 · Validasi format nomor ponsel di form pendaftaran', 'Contoh kecil jalur Low risk: masuk dari chat, selesai tanpa satu pun gate manusia. Kebalikan #217 yang High risk dan lewat G1 · G2 · G3.', `<div class="row">${RISK('Low')}${pill('Delivered', 'delivered', true)}${btn('← Chat', 'ghost', 'chat')}</div>`)}
  <div class="grid g4">${[['±24 menit', '09:41 → 10:05 · request sampai rilis penuh'], ['0', 'gate manusia · diberi tahu, bukan diminta'], ['±18', 'baris diff · 2 file · 1 komponen form'], ['7', 'bukti terdaftar: R02 · R03 · R04 · R05 · R06 · R08 · R11']].map(([n, l]) => `<div class="card soft" style="padding:16px;gap:2px"><b style="font-size:24px">${n}</b><span class="sub" style="font-size:12.5px">${l}</span></div>`).join('')}</div>
  ${card('Alur linier · 6 langkah', chain(E_218_CHAIN) + table(['Langkah', 'Waktu', 'Yang terjadi', 'Bukti'], E_218_ROWS.map(r => ({ cells: [`<b style="font-weight:600">${r[0]}</b>`, `<span class="mono">${r[1]}</span>`, r[2], r[3]] }))), { sub: 'Tiga node yang di #217 adalah keputusan manusia (G1 · G2 · G3) di sini digantikan policy check otomatis. Angka ilustratif.' })}
  <div class="grid g2">
    <div class="stack">
      ${card('Kenapa boleh tanpa gate manusia', `${checks(E_218_CHECKS)}<p class="sub" style="font-size:12.5px">Delapan syarat di atas semuanya ✓ — karena itu policy yang memutuskan, bukan agent dan bukan manusia.</p>`, { cls: 'green' })}
      ${card('Spec mini', `<dl class="kv"><dt>FR-01</dt><dd>Nomor ponsel <b>wajib format +62</b> diikuti <b>9–13 digit angka</b>; input lokal <code>08xx</code> dinormalisasi otomatis. Selain itu ditolak dengan pesan yang jelas dan tidak disimpan.</dd><dt>AC-01</dt><dd><code>+628123456789</code> → tersimpan. <code>08123456789</code> → tersimpan sebagai <code>+628123456789</code>. <code>abc</code>, <code>12345</code>, dan 20 digit → ditolak, data tidak tersimpan, pesan "Format nomor: +62 lalu 9–13 digit".</dd></dl>${note('blue', 'Spec 1 FR + 1 AC ini tetap ikut disetujui di G1 kalau tier ternyata bukan Low.')}`, { cls: 'soft' })}
    </div>
    <div class="stack">
      ${card('Catatan', `${note('amber', '<b>Kalau satu syarat saja gagal → request otomatis naik ke jalur gate seperti #217.</b> Agent tidak bisa menurunkan tier sendiri; kalau ragu, policy memilih jalur yang lebih ketat.')}<p class="sub" style="font-size:13px">Contoh: diff ternyata menyentuh API publik atau data PII → tier naik, G1/G2/G3 wajib. CI masih merah setelah rework otomatis 2 kali → berhenti, menunggu manusia.</p><div class="row">${btn('Lihat policy Low risk', 'primary', 'lowrisk')}${btn('Bandingkan dengan #217', 'secondary', 'detail')}${btn('Kembali ke chat', 'ghost', 'chat')}</div>`)}
    </div>
  </div>
  ${card('#217 vs #218', table(['', '#217 · Biometric login', '#218 · Validasi nomor ponsel'], [
    ['Risk', `${RISK('High')} autentikasi`, `${RISK('Low')} validasi input`],
    ['Sumber', 'Form intake', 'Chat Telegram'],
    ['Spec', 'G1 · Rina', 'Policy check otomatis'],
    ['Merge', 'G2 · Rina + reviewer agent independen', 'Auto-merge (policy)'],
    ['Rilis', 'G3 · Rina · canary 5% → 100%', 'Rilis penuh · canary 10% singkat'],
    ['Perbaikan', 'Rework otomatis saat test gagal', 'Tidak ada'],
    ['Insiden', 'Canary gagal → rollback → issue → INTAKE (lihat #220)', 'Tidak ada'], // C19
  ['Manusia', '3 gate + jawab klarifikasi', '1 jawab di chat · diberi tahu hasil'],
    ['Durasi', '± 2 hari', '± 24 menit'],
  ].map(r => ({ cells: [`<b style="font-weight:600">${r[0]}</b>`, r[1], r[2]] }))), { cls: 'soft' })}
` };
// ---------- 26 · Insiden #220 · closed loop canary → INTAKE ----------
// Insiden dibuka OLEH PIPELINE (bukan agent, bukan manusia) dengan bukti canary dilampirkan. Agent hanya men-triage;
// langkah berikutnya (perbaiki → spec → G1, atau biarkan flag OFF dan tutup) keputusan manusia. Prototipe ini
// berhenti di "Needs input" — tidak ada cerita fiktif tentang root cause.
SCREENS.req220 = { no: '26', label: 'Insiden #220', active: 'requests', crumb: 'Mobile Platform / Requests / #220', user: 'Dimas', html: () => `
  ${h1('#220 · Insiden canary biometric login', 'Dibuka otomatis 14 Des 2026 18:41 · dari rollback #217 · sumber: pipeline (bukan manusia)', `<div class="row">${RISK('High')}${pill('Needs input', 'needs', true)}</div>`)}
  ${card('', note('blue', '<b>Closed loop.</b> Kegagalan di canary tidak diperbaiki agent diam-diam: pipeline me-rollback, membuka issue insiden dengan bukti terlampir, dan mengembalikannya ke <b>INTAKE sebagai request baru</b> — sama seperti request dari form atau chat. Dari sini alurnya dimulai lagi dari validasi, dan tidak ada jalan pintas melewati G1.', 'i'))}
  ${card('Kronologi · siapa yang melakukan apa', `<div class="tl">${ev('AI', 'SRE / Monitor Agent · menilai canary tidak sehat', 'Error rate 3,8% &gt; 2% selama 5 menit · hanya kelompok canary (5%) · pengguna lain tidak terdampak', '14 Des 18:35')}${ev('Sys', 'Auto-rollback · dijalankan pipeline GitOps', 'Flag <code>biometric_login</code> OFF · kembali ke digest sebelumnya · selesai &lt; 5 menit, tanpa agent atau manusia', '18:40')}${ev('Sys', 'Issue insiden #220 dibuka otomatis', 'Judul, bukti canary (R11), digest, dan tautan rilis #217 dilampirkan · masuk INTAKE', '18:41')}${ev('AI', 'Validation Agent · triage', 'Risk <b>High</b> (menyentuh auth) · policy: butuh keputusan manusia sebelum spec dibuat · root cause <b>tidak</b> ditebak agent', '18:42')}${ev('H', 'Menunggu Dimas / Approver', 'Pilih langkah di kartu bawah · pipeline tidak melanjutkan sendiri', '—')}</div>`, { right: pill('4 langkah otomatis', 'neutral', true) })}
  ${card('Bukti yang dilampirkan otomatis', table(['Bukti', 'Isi', 'Sumber'], [
    ['R11 · Metrik canary', 'Error rate 3,8% (ambang 2%) selama 5 menit · login success 96,1% · fallback PIN naik 4×', 'SRE / Monitor Agent'],
    ['Digest & flag', '<code>sha256:7be1…c90d</code> · flag <code>biometric_login</code> ON → OFF', '<code>release.md</code>'],
    ['Rilis terkait', '#217 · G3 disetujui Rina 14 Des 13:30 · canary mulai 13:31', 'Approval G3'],
    ['Batas dampak', 'Hanya kelompok canary 5% · 95% pengguna tidak pernah menerima build ini', 'Pipeline GitOps'],
  ].map(r => ({ cells: [`<b style="font-weight:600">${r[0]}</b>`, r[1], r[2]] }))), { sub: 'Semua bukti dikumpulkan pipeline saat insiden — tidak ada yang diketik manual' })}
  ${card('Isi request #220 · disusun Validation Agent dari bukti', kv([
    ['Judul', 'Insiden canary: error rate 3,8% pada biometric login (dari #217)'],
    ['Dari mana', 'Rollback #217 · bukan ditulis manusia · bukan dari chat'],
    ['Risk', 'High · menyentuh auth → G1 dan G2 wajib untuk perbaikannya'],
    ['Yang sudah diketahui', 'Gejala, ambang, waktu, kelompok yang terdampak, digest'],
    ['Yang belum diketahui', 'Root cause — agent tidak menebak; butuh investigasi (logging lebih lanjang atau repro di staging)'],
    ['Tidak terjadi', 'Tidak ada agent yang mengubah kode produksi · tidak ada rilis ulang tanpa G1 → G2 → G3'],
  ]))}
  ${card('Pilihan untuk Dimas · belum dipilih (status Needs input)', `<div class="stack" style="gap:12px">${note('amber', '<b>A · Perbaiki sekarang</b> → request di-triage ulang sebagai High, Clarify/Analysis Agent mengumpulkan logging tambahan, Design Agent menulis spec, lalu <b>G1</b> seperti request lain. Estimasi baru dihitung di G1, bukan sekarang.', '→')}${note('amber', '<b>B · Biarkan flag OFF, tutup #220</b> → pengguna tetap login dengan PIN, biometric tidak tayang; insiden dicatat dan bisa dibuka ulang nanti.', '→')}${note('green', '<b>Yang tidak boleh:</b> agent mengubah kode langsung di produksi atau melewati G1/G2 karena "hanya perbaikan kecil" — policy Admin · Projects menolaknya.', '✓')}</div>`, { right: btn('Lihat metrik canary #217', 'secondary', 'release') + btn('Lihat aturan policy', 'secondary', 'audit') })}
` };

