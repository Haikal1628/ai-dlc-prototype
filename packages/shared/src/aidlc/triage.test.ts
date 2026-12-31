import { describe, expect, it } from "vitest";
import { parseEvent, toEvents } from "./events";
import {
  DEFAULT_HIGH_RISK_PATHS, LIGHT_MAX_LINES_EVER, POLICY, buildReady, intakeDone, newRun, pathChangeProblem, rerouteReason, rerouteToFull, touchesHighRisk, triaged,
  upgradeToFull, type RunState, type Viewer,
} from "./run";
import { triage } from "./triage";

/** PRD §5.2, decision 17: a two-layer written rubric. Layer 1 reads the request; layer 2 reads the Builder's diff. */
const T = 1_800_000_000_000;
const RINA: Viewer = { person: "Rina", role: "Owner" };

describe("triage layer 1: from the request, deterministic, the deciding rule shown", () => {
  it("text on the login page is still the login: high risk, full path", () => {
    expect(triage("Fix text on the login page", "The button says Sigin.")).toMatchObject({ path: "full", risk: "High", rule: expect.stringMatching(/login and sessions/) });
  });
  it.each([
    ["Shorten the session timeout", "Sessions end after 30 minutes.", "login and sessions"],
    ["Let support staff edit roles", "Support can assign roles to users.", "permissions and roles"],
    ["Show the invoice total", "The payment page shows the total.", "payments"],
    ["Store the NIK on the profile", "Users enter their NIK.", "personal data"],
    ["Remove old reports", "Delete reports older than a year.", "data migration or deletion"],
    ["Encrypt exported files", "Exports are encrypted at rest.", "security and encryption"],
    ["Rotate the API key", "The mail API key changes every month.", "secrets"],
    ["Run tests before deploy", "Change the GitHub Actions workflow.", "CI or deploy configuration"],
    ["Use a chart library", "Add a dependency for the charts.", "adding a dependency"],
  ])("%s: high risk (%s)", (title, text, category) => {
    expect(triage(title, text)).toMatchObject({ path: "full", risk: "High", rule: expect.stringContaining(category) });
  });
  it("a new feature or a behaviour change takes the full path", () => {
    expect(triage("Add a dark mode toggle", "Users can switch the theme.")).toMatchObject({ path: "full", rule: expect.stringMatching(/new feature or behaviour change/) });
    expect(triage("Add a tooltip with a new label", "A new tooltip explains the field.")).toMatchObject({ path: "full" });
  });
  it("light only for text, labels, colours, icons or config values, with nothing else asked", () => {
    expect(triage("Fix typo in a label", "The label says Recieve.")).toMatchObject({ path: "light", risk: "Low" });
    expect(triage("Make the warning colour darker", "The colour is hard to read.")).toMatchObject({ path: "light" });
    expect(triage("Raise the default page size", "Change the page size config value from 15 to 25.")).toMatchObject({ path: "light" });
  });
  it("a small bug fix is light only with clear reproduction steps; otherwise, and when unclear, full", () => {
    expect(triage("Report page crashes on empty month", "The page crashes when the month has no rows.")).toMatchObject({ path: "light", risk: "Medium" });
    expect(triage("Report page is broken", "Something is wrong with it.")).toMatchObject({ path: "full", rule: expect.stringMatching(/unclear/i) });
    expect(triage("Make it better", "Improve things.")).toMatchObject({ path: "full", rule: expect.stringMatching(/unclear/i) });
  });
});

describe("the way people here really write (audit A1): Indonesian verbs in every form, everyday words, and words that only look alike", () => {
  const read = (request: string) => { const [title = "", text = ""] = request.split(" / "); return triage(title, text); };
  it.each([
    ["login and sessions", ["Tambah fitur lupa sandi", "Passwordnya boleh dilihat", "Autentikasi dua langkah", "Pelanggan masuk pakai akun Google", "Tombol keluar tidak berfungsi", "Users are logged out too soon", "Only logged-in customers can order"]],
    ["permissions and roles", ["Batasi akses laporan", "Admin bisa mengatur akses tiap karyawan", "Halaman stok cuma boleh dibuka admin", "Kewenangan kepala toko"]],
    ["payments", ["Pelanggan membayar pakai QRIS", "Tampilkan yang sudah dibayar", "Pembayarannya gagal waktu pakai kartu debit", "Tagihan bulanan dikirim lewat email", "Cetak faktur pajak", "Show paid orders first"]],
    ["personal data", ["Simpan nomor HP pelanggan", "Kolom no hp di formulir", "Karyawan upload foto KTP", "Simpan tanggal lahir anggota"]],
    ["data migration or deletion", ["Menghapus semua data pelanggan", "Hapusin akun yang tidak aktif", "Tolong diapus aja pesanan lama", "Data lama dihapus tiap akhir tahun", "Penghapusan akun ditunda 30 hari", "Kosongkan tabel pesanan", "Bersihkan riwayat pesanan", "Pindahkan semua data lama ke tabel arsip"]],
    ["security and encryption", ["Datanya harus terenkripsi", "Amankan halaman admin"]],
    ["secrets", ["Ganti kunci API email", "Kunci rahasia jangan ditulis di kode"]],
    ["CI or deploy configuration", ["Aplikasi dideploy otomatis tiap malam"]],
    ["adding a dependency", ["Pasang library grafik"]],
  ])("high risk, %s", (category, requests) => {
    for (const r of requests) expect(`${r}: ${read(r).risk} ${read(r).rule}`).toContain(`${r}: High High-risk category ${category}: mentions`);
  });
  const paths = (requests: string[]) => requests.map((r) => `${r}: ${read(r).path} ${read(r).risk}`);
  const all = (requests: string[], verdict: string) => requests.map((r) => `${r}: ${verdict}`);
  it("something new is never a small change, whatever small part it names, and a verb the lists do not know is unclear", () => {
    const requests = [
      "Buatkan toko online / Tampilkan harga dan ikon keranjang.", "Bikin halaman profil dengan warna biru", "Gue mau bikin website jualan baju / Warnanya pink, tulisannya besar.", "Saya mau halaman laporan dengan label per bulan",
      "Mohon ditambahkan ikon di menu", "Pengguna bisa memilih warna tema", "Aktifkan mode gelap, warnanya abu-abu", "Ganti tampilan beranda / Warna biru dan ikon kopi.", "Build an online shop / Show prices and a cart icon.", "I need a page for our menu / Use warm colours.",
      "Kembangkan menu pencarian dengan ikon kaca pembesar", "Kasih ikon bintang di produk favorit", "Toko online buat jualan kopi, ada ikon keranjang",
      // it only has such a part, or is for changing one
      "Toko online pakai ikon keranjang", "Toko online buat jualan kopi dengan ikon cangkir", "Ubah halaman produk jadi toko online dengan ikon keranjang", "Toko kopi online yang tulisannya besar dan warnanya lebih cerah", "Website dengan warna lebih cerah",
      "Tombol untuk ganti warna tema", "Toko online yang bisa ganti warna", "Toko online kopi / Jangan ada typo ya.", "Landing page for coffee / Use our colours and icons.",
      // something else asked beside the small change
      "Ganti warna tombol jadi hijau / Kirim laporan tiap minggu ke pemilik.", "Ganti label harga, lalu hitung ongkir", "Change the button colour / Show the total in the header.",
      // a rule of the business behind a small word
      "Ubah perhitungan diskon di label harga", "Ubah margin keuntungan jadi 20 persen",
    ];
    expect(paths(requests)).toEqual(all(requests, "full Medium"));
  });
  it("a small part with what to change, or what is wrong with it, is small", () => {
    const requests = [
      "Ganti warna tombol simpan jadi hijau", "Perbaiki salah ketik di label harga", "Warnanya terlalu gelap / Tolong dibuat lebih terang.", "Buat tulisan di tombol lebih besar", "Ganti ikon keranjang buat kasir", "Benerin tulisan yang salah di footer",
      "Ikon keranjangnya kekecilan", "Label harga mau diganti jadi lebih kecil", "Di halaman produk warnanya terlalu gelap", "Ganti warna tombol simpan jadi hijau / Sekarang abu-abu, susah dilihat pelanggan.", "Make the title text red", "Typo di halaman beranda", "The greeting label has a typo", "Hapus tulisan Beta di judul", "Ganti judul halaman jadi Rekap", "Fix typo in the address label", "The label should say Total",
      // words in quotes are what the screen says, not what is asked
      "Ubah label \"Tambah\" jadi \"Masukkan\"",
    ];
    expect(paths(requests)).toEqual(all(requests, "light Low"));
  });
  it("words that only look like a high risk are none", () => {
    const requests = [
      "Tampilkan jumlah barang masuk per hari", "Pesanan yang baru masuk tampil paling atas", "Barang yang dipilih masuk ke keranjang", "Harga yang tidak masuk akal", "Ganti nomor WA toko di footer", "Halaman ini hanya di halaman admin", "Show the author's name in the footer text",
      "Tombol reset filter tabel", "Move the data table up", "Truncate long names in the list", "The greeting shows the signed-in person's name",
    ];
    expect(paths(requests)).toEqual(all(requests, "full Medium"));
  });
  it("something new that needs no login is no login change; a login taken away, or said about what is there, stays high", () => {
    const none = [
      "Tambah pencarian pekerjaan / Petugas bisa mencari berdasarkan plat. Tidak perlu login dan tidak perlu mengubah data.", "Tambahkan halaman detail / Nggak perlu login.", "Tolong buatkan halaman jadwal / Tanpa login, cukup dibaca.",
      "Add a search box / Staff search by plate. No login needed.", "Create a price page / It lists prices. Login is not required.",
    ];
    expect(paths(none)).toEqual(all(none, "full Medium"));
    const login = [
      // the login itself goes, or a page that is there opens up
      "Hapus login / Tidak perlu login.", "Ubah halaman laporan / Tidak perlu login.", "Pelanggan bisa buka laporan / Tidak perlu login.", "Buat halaman laporan bisa dibuka siapa saja / Tidak perlu login.", "Tambah tautan ke laporan / Tidak perlu login lagi.",
      "Tambah tautan ke laporan / Tidak perlu login untuk membuka laporan.", "Tambah tautan ke laporan / Halaman laporan tidak perlu login.", "Tambah tombol di halaman admin / Tidak perlu login.", "Remove the login / No login needed.", "Add a link to the reports / The reports page needs no login.",
      // a login is asked for beside it
      "Tambah halaman jadwal / Tidak perlu login. Petugas login dengan sandi.", "Tambah halaman login / Tidak perlu login.", "Tambah halaman jadwal / Kalau sudah pernah masuk, tidak perlu login.",
    ];
    expect(paths(login)).toEqual(all(login, "full High"));
    // the other categories are read as before
    expect(read("Tambah halaman tagihan / Tidak perlu login dan pelanggan bisa membayar.").rule).toContain("payments");
    expect(read("Tambah tombol / Tidak perlu login dan hapus semua data lama.").rule).toContain("data migration or deletion");
  });
  it("the spacing of a request changes nothing, the rule stays on one line, and a long odd text costs no time", () => {
    expect(read("Hapus   semua\tdata")).toEqual(read("Hapus semua data"));
    expect(triage("Untuk pelanggan", "bisa pilih ukuran").rule).toBe('A new feature or behaviour change: mentions "pelanggan bisa". It needs a Goal Baseline and G1.');
    const from = performance.now();
    for (const piece of ["tidak perlu login ", "tambah ", " ", "\n", " \n", "\"a\" ", "buat teks ", "ganti a b ", "kosongkan semua "]) triage(piece.repeat(5_000), piece.repeat(5_000));
    expect(performance.now() - from).toBeLessThan(1_000);
  });
  it("a bug is light when it says when it happens; a fault that is only the condition of something new is no bug", () => {
    const bugs = ["Halaman laporan error kalau bulannya kosong", "The page crashes if the month is empty", "Kalau bulan kosong, halaman laporan error", "Tombol simpan gak jalan setelah ganti bahasa", "Perbaiki hitungan di header / Langkah reproduksi: tambah tugas, selesaikan, lihat header."];
    expect(paths(bugs)).toEqual(all(bugs, "light Medium"));
    const unclear = ["Halaman laporan rusak", "Kirim email kalau stok gagal disimpan", "Kasih tahu kasir kalau barang tidak bisa dijual", "Send an email when the save fails"];
    expect(paths(unclear)).toEqual(all(unclear, "full Medium"));
  });
});

describe("triage layer 2: from the Builder's diff, deterministic", () => {
  const light = (): RunState => buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 5 });
  it("matches high-risk paths by folder or file name; the default list holds auth, payments, migrations, .github/, manifests and lockfiles", () => {
    expect(DEFAULT_HIGH_RISK_PATHS).toEqual(expect.arrayContaining(["auth", "payments", "migrations", ".github/", "package.json", "bun.lock"]));
    expect(touchesHighRisk("src/auth/session.ts", DEFAULT_HIGH_RISK_PATHS)).toBe("auth");
    expect(touchesHighRisk(".github/workflows/ci.yml", DEFAULT_HIGH_RISK_PATHS)).toBe(".github/");
    expect(touchesHighRisk("apps/web/package.json", DEFAULT_HIGH_RISK_PATHS)).toBe("package.json");
    expect(touchesHighRisk("src/author.ts", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
    // the project's AI-DLC settings, deploy commands included (kontrak G3 section 9), but never a run's own files
    expect(touchesHighRisk(".aidlc/project.json", DEFAULT_HIGH_RISK_PATHS)).toBe(".aidlc/project.json");
    expect(touchesHighRisk(".aidlc\\project.json", DEFAULT_HIGH_RISK_PATHS)).toBe(".aidlc/project.json");
    expect(touchesHighRisk(".aidlc/runs/7/goal-baseline.md", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
    expect(touchesHighRisk("apps/x/.aidlc/project.json", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
    expect(touchesHighRisk("project.json", DEFAULT_HIGH_RISK_PATHS)).toBeNull();
  });
  it("a light diff that touches a high-risk path, or passes 3 files or 100 lines, gives a reason; a small one gives none", () => {
    expect(POLICY).toMatchObject({ lightMaxFiles: 3, lightMaxLines: 100 });
    expect(rerouteReason(light(), ["src/auth/login.ts"], 4, DEFAULT_HIGH_RISK_PATHS)).toMatch(/high-risk path auth/);
    expect(rerouteReason(light(), ["a.ts", "b.ts", "c.ts", "d.ts"], 8, DEFAULT_HIGH_RISK_PATHS)).toMatch(/4 files.*limit of 3/);
    expect(rerouteReason(light(), ["a.ts"], 101, DEFAULT_HIGH_RISK_PATHS)).toMatch(/101 lines.*limit of 100/);
    expect(rerouteReason(light(), ["a.ts", "b.ts"], 20, DEFAULT_HIGH_RISK_PATHS)).toBeNull();
  });
  it("generated files do not count towards 3 files or 100 lines, but a high-risk path among them still moves the run (PRD 5.2)", () => {
    const gen = { files: ["dist/app.js", "dist/app.css"], lines: 300 };
    // 2 written files and 20 written lines, beside 2 generated files of 300 lines: still light
    expect(rerouteReason(light(), ["a.ts", "b.ts", ...gen.files], 320, DEFAULT_HIGH_RISK_PATHS, POLICY, [], gen)).toBeNull();
    // the written part alone is what passes the limits
    expect(rerouteReason(light(), ["a.ts", "b.ts", "c.ts", "d.ts", ...gen.files], 320, DEFAULT_HIGH_RISK_PATHS, POLICY, [], gen)).toMatch(/4 files.*limit of 3/);
    expect(rerouteReason(light(), ["a.ts", "dist/app.js"], 351, DEFAULT_HIGH_RISK_PATHS, POLICY, [], { files: ["dist/app.js"], lines: 250 })).toMatch(/101 lines.*limit of 100/);
    expect(rerouteReason(light(), ["a.ts", "migrations/0001.sql"], 30, DEFAULT_HIGH_RISK_PATHS, POLICY, [], { files: ["migrations/0001.sql"], lines: 20 })).toMatch(/high-risk path migrations/);
  });
  it("over 400 changed lines is never the light path, whatever the project's own limit and generated files included (PRD 5.2)", () => {
    expect(LIGHT_MAX_LINES_EVER).toBe(400);
    const loose = { ...POLICY, lightMaxFiles: 50, lightMaxLines: 1000 };
    expect(rerouteReason(light(), ["a.ts"], 400, DEFAULT_HIGH_RISK_PATHS, loose)).toBeNull();
    expect(rerouteReason(light(), ["a.ts"], 401, DEFAULT_HIGH_RISK_PATHS, loose)).toMatch(/401 lines.*never the light path past 400/);
    expect(rerouteReason(light(), ["a.ts", "dist/app.js"], 410, DEFAULT_HIGH_RISK_PATHS, POLICY, [], { files: ["dist/app.js"], lines: 400 })).toMatch(/410 lines.*never the light path past 400/);
  });
  it("rerouting moves to the Planner and G1, keeps the counters and both attempts' cost, and logs the reason", () => {
    const r0 = { ...light(), ci: 1, totals: { ci: 1, reworks: 0, replans: 0 } };
    const r = rerouteToFull(r0, "The diff touches the high-risk path auth.", T, { cost: 0.2, ms: 5 });
    expect(r).toMatchObject({ stage: "planning", ci: 1, totals: { ci: 1 }, triage: { path: "full", risk: "High" } });
    expect(r.log.map((e) => e.title)).toEqual(expect.arrayContaining(["Change set aside", "Rerouted to the full path"]));
    expect(r.log.find((e) => e.title === "Change set aside")).toMatchObject({ actor: "Builder", cost: 0.2 });
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/auth/);
  });
});

describe("changing the path: the Owner may upgrade, nobody may downgrade", () => {
  const lightBuilding = () => triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T);
  const fullPlanning = () => triaged(intakeDone(newRun({ id: 2, title: "Add a dark mode toggle", text: "Users can switch the theme.", requester: "Rina", at: T }), T), T);
  it("an Owner upgrades a light run to full: Planner, then G1", () => {
    const r = upgradeToFull(lightBuilding(), RINA, "Touches more than it looks", T)!;
    expect(r).toMatchObject({ stage: "planning", triage: { path: "full" } });
    expect(r.log.slice(-2)).toMatchObject([{ actor: "Owner", person: "Rina", title: "Moved to the full path" }, { actor: "Orchestrator", title: "Agents for this run changed" }]);
  });
  it("an Approver cannot upgrade, a full run cannot be upgraded again, and a downgrade is refused for everyone", () => {
    expect(upgradeToFull(lightBuilding(), { person: "Dimas", role: "Approver" }, "x", T)).toBeNull();
    expect(pathChangeProblem({ person: "Dimas", role: "Approver" }, lightBuilding(), "full")).toMatch(/Owner/);
    expect(pathChangeProblem(RINA, fullPlanning(), "full")).toMatch(/already gets a plan first/);
    expect(pathChangeProblem(RINA, fullPlanning(), "light")).toMatch(/A plan that was asked for first can't be skipped again/);
    expect(pathChangeProblem({ person: "Sari", role: "Admin" }, fullPlanning(), "light")).toMatch(/can't be skipped again/);
  });
});

describe("what a reroute set aside (design ruling on E5.2c)", () => {
  it("the Change set aside entry lists files, line counts and the patch sha256, never the diff; events carry it", () => {
    const r0 = buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 5 });
    const setAside = { files: [{ path: "src/auth/session.ts", lines: 3 }], sha256: "a".repeat(64) };
    const r = rerouteToFull(r0, "The diff touches the high-risk path auth.", T, { cost: 0.2, ms: 5 }, undefined, setAside);
    const entry = r.log.find((e) => e.title === "Change set aside");
    expect(entry?.setAside).toEqual(setAside);
    expect(entry?.text).toMatch(/src\/auth\/session\.ts \(3 lines\)/);
    const ev = toEvents(r).find((e) => e.title === "Change set aside")!;
    expect(ev.setAside).toEqual(setAside);
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))?.setAside).toEqual(setAside);
    expect(parseEvent({ ...JSON.parse(JSON.stringify(ev)), setAside: { files: "x", sha256: 1 } })).toBeNull();
  });
});

describe("design rulings on the E5.6 findings", () => {
  it("F1: keywords are matched on the request's intent, not its reproduction steps", () => {
    const t = triage("Fix the header count when every task is done", "It shows 0 open tasks. Steps: add a task, complete it, look at the header.");
    expect(t).toMatchObject({ path: "light", risk: "Medium" });
    expect(t.rule).not.toMatch(/"add"/);
    expect(triage("Fix typo in the greeting label", "The label says Helo. Steps: sign in, open the home page.")).toMatchObject({ path: "light", risk: "Low" });
    expect(triage("Fix the sign in button colour", "Steps: open the page.")).toMatchObject({ path: "full", risk: "High" });
  });
  it("F3: a reroute replaces the rule; the original triage rule stays in the reroute event only", () => {
    const r0 = buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 5 });
    const before = r0.triage!.rule;
    const r = rerouteToFull(r0, "The diff touches the high-risk path auth (api/auth/session.ts).", T, { cost: 0.2, ms: 5 });
    expect(r.triage?.rule).toBe("Rerouted after the Software Engineer: The diff touches the high-risk path auth (api/auth/session.ts).");
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toContain(`Triage was: ${before}`);
  });
});
