import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { BROWSER_TOOL } from "../src/browser";
import { git, head } from "../src/git";
import { sh } from "../src/proc";
import { play, type Screen } from "../tools/screen-steps";
import { freshProject, SCRATCH, track } from "./helpers";

setDefaultTimeout(120_000);

/** The real tool needs Playwright's Chromium on this machine; without it these cases are skipped, not failed. */
const browsers = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "ms-playwright"), path.join(homedir(), ".cache/ms-playwright"), path.join(homedir(), "Library/Caches/ms-playwright")]
  .filter((d): d is string => !!d && existsSync(d));
const hasChromium = browsers.some((d) => readdirSync(d).some((f) => f.startsWith("chromium")));

const doc = (body: string, head = "") => `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}</head><body>${body}</body></html>`;
const write = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
/** A page of the test's own: each read of it answers with the next of `reads`, or throws it. */
const pageOf = (reads: (string | Error)[]) => ({
  keyboard: { press: async () => {} }, waitForTimeout: (ms: number) => Bun.sleep(Math.min(ms, 1)), waitForLoadState: async () => {},
  evaluate: async () => { const x = reads.length > 1 ? reads.shift()! : reads[0]!; if (x instanceof Error) throw x; return x; },
}) as unknown as Parameters<typeof play>[0];
describe("a step that opens another page (a form sent with Enter)", () => {
  const gone = () => new Error("page.evaluate: Execution context was destroyed, most likely because of a navigation"), screen: Screen = { name: "Cari", steps: [{ press: "Enter" }], see: ["1 cocok"] };
  test("read while the new page comes in: read again, not the end of the whole check", async () => {
    expect(await play(pageOf(["Daftar", gone(), gone(), "1 cocok"]), screen, [])).toBeNull();
  });
  test("another fault of reading is not swallowed", async () => {
    expect(await play(pageOf([new Error("Target page, context or browser has been closed")]), screen, []).then(() => "played", (e: Error) => e.message)).toContain("has been closed");
  });
});

let n = 0;
const site = (files: Record<string, string>) => { const dir = track(path.join(SCRATCH, `browser-screens-${process.pid}-${n++}`)); write(dir, files); return dir; };
interface More { also?: string[]; screens?: Partial<Screen>[]; guessed?: boolean; before?: string; notes?: string[]; only?: true }
async function check(dir: string, more: More = {}, entry = "index.html") {
  const out = track(`${dir}-shots`), file = track(`${dir}-with.json`);
  writeFileSync(file, JSON.stringify({ ...more, ...(more.screens ? { screens: more.screens.map((s) => ({ name: "Layar", steps: [], see: [], ...s })) } : {}) }));
  const r = await sh([process.execPath, BROWSER_TOOL, "--dir", dir, "--entry", entry, "--out", out, "--with", file], dir, 120_000);
  return { exit: r.exit, out: r.out, lines: (kind: string) => r.out.split(/\r?\n/).filter((l) => l.startsWith(kind)), shots: existsSync(out) ? readdirSync(out).sort() : [] };
}

/** A till: a name, a price and a size in, a list and a total out. Ids come from the browser's own maker, as in most small apps. */
const TILL = doc(`<h1>Kasir</h1><form id="f"><label for="n">Nama barang</label> <input id="n"> <label for="p">Harga</label> <input id="p" inputmode="numeric">
<label for="u">Ukuran</label> <select id="u"><option>Kecil</option><option>Besar</option></select> <button>Tambah</button></form>
<ul id="l"></ul><p>Total <output id="t">Rp 0</output></p>
<script>
const saved = JSON.parse(localStorage.getItem("k") || "[]"), $ = (i) => document.getElementById(i);
const show = () => { $("l").replaceChildren(...saved.map((x) => { const li = document.createElement("li"); li.textContent = x.n + " (" + x.u + ")"; return li; }));
  $("t").textContent = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(saved.reduce((a, x) => a + x.p, 0)); document.title = saved.length + " barang"; };
$("f").addEventListener("submit", (e) => { e.preventDefault(); saved.push({ id: crypto.randomUUID(), n: $("n").value, u: $("u").value, p: parseInt($("p").value, 10) }); localStorage.setItem("k", JSON.stringify(saved)); show(); });
show();
</script>`, `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">`);
const add = (name: string, price: string) => [{ fill: "Nama barang", with: name }, { fill: "Harga", with: price }];

describe.skipIf(!hasChromium)("the browser check brings a page into the states of screens.json (headless Chromium, no network)", () => {
  test("fields, lists, buttons and keys by the words people read; one desktop and one phone picture of each; a web font from outside is no fault", async () => {
    const r = await check(site({ "index.html": TILL }), { screens: [
      { name: "Dua barang di keranjang", steps: [...add("Kopi", "20000"), { choose: "Ukuran", with: "besar" }, { click: "Tambah" }, ...add("Teh", "5000"), { press: "Enter" }], see: ["Kopi (Besar)", "Teh (Besar)", "Rp 25.000"] },
      // Nothing the screen before saved is still there.
      { name: "Satu barang", steps: [...add("Roti", "7000"), { click: "Tambah" }], see: ["Total Rp 7.000"] },
    ] });
    expect(r.out).toContain("No problem found on screen.");
    expect(r.exit).toBe(0);
    expect(r.lines("Screen 1")).toEqual(['Screen 1 "Dua barang di keranjang" on index.html: fill "Nama barang" with "Kopi", fill "Harga" with "20000", choose "besar" in "Ukuran", click "Tambah", fill "Nama barang" with "Teh", fill "Harga" with "5000", press Enter; must show "Kopi (Besar)", "Teh (Besar)" and "Rp 25.000".']);
    expect(r.shots.filter((f) => f.startsWith("screen-"))).toEqual(["screen-1-dua-barang-di-keranjang-desktop-light.png", "screen-1-dua-barang-di-keranjang-phone-dark.png", "screen-2-satu-barang-desktop-light.png", "screen-2-satu-barang-phone-dark.png"]);
    expect(r.shots.length).toBe(8);
    expect(r.lines("NOTE")).toEqual(["NOTE Blocked an address outside the project, which this browser never opens: https://fonts.googleapis.com/css2?family=Inter"]);
  });

  test("a step nobody can do, a text that does not show and a fault seen only in use send the work back, each in words", async () => {
    const r = await check(site({ "index.html": TILL }), { screens: [
      { name: "Simpan", steps: [{ click: "Simpan" }], see: ["Tersimpan"] },
      { name: "Total", steps: [...add("Kopi", "20000"), { click: "Tambah" }], see: ["Rp 99.000"] },
      { name: "Harga kosong", steps: [{ fill: "Nama barang", with: "Kopi" }, { click: "Tambah" }] },
      // A choice the closed list hides is not on screen.
      { name: "Ukuran", see: ["Kecil", "Besar"] },
    ] });
    expect(r.exit).toBe(1);
    const p = r.lines("PROBLEM");
    expect(p.length).toBe(4);
    expect(p.find((l) => l.includes("Screen 4"))).toContain('Screen 4 "Ukuran": "Besar" does not show after its steps');
    expect(p.find((l) => l.includes("Simpan"))).toContain('Screen 1 "Simpan": step 1 (click "Simpan") could not be done: nothing called "Simpan" shows that a person could click');
    expect(p.find((l) => l.includes("99.000"))).toMatch(/Screen 2 "Total": "Rp 99\.000" does not show after its steps\. On screen: "Kasir .*Kopi \(Kecil\).*"/);
    expect(p.find((l) => l.includes("NaN"))).toContain('Seen on screen 3 "Harga kosong"');
    // The picture of where it stopped is there to look at.
    expect(r.shots).toContain("screen-1-simpan-desktop-light.png");
  });

  test("a control only a phone hides is a note, not a fault: it may sit behind a menu", async () => {
    const r = await check(site({ "index.html": doc(`<a id="m" href="#x" onclick="document.getElementById('x').textContent='Isi keranjang'">Keranjang</a><p id="x">Kosong</p>`, "<style>@media (max-width: 600px) { #m { display: none } }</style>") }),
      { screens: [{ name: "Keranjang", steps: [{ click: "Keranjang" }], see: ["Isi keranjang"] }] });
    expect([r.exit, r.lines("PROBLEM")]).toEqual([0, []]);
    expect(r.lines("NOTE")[0]).toContain('On a phone only: Screen 1 "Keranjang": step 1 (click "Keranjang") could not be done');
  });

  test("the page's own message boxes are answered and their words count; a group of radios and a box drawn by its label work", async () => {
    const r = await check(site({ "index.html": doc(`<fieldset><legend>Bayar</legend><label><input type="radio" name="b" value="tunai"> Tunai</label> <label><input type="radio" name="b" value="qris"> QRIS</label></fieldset>
<label class="c"><input type="checkbox" id="s"><span>Setuju</span></label> <button onclick="if (document.getElementById('s').checked && confirm('Yakin?')) alert('Dibayar ' + document.querySelector('input[name=b]:checked').value)">Bayar sekarang</button>`,
      "<style>.c input { position: absolute; width: 1px; height: 1px; clip: rect(0 0 0 0) }</style>") }),
      { screens: [{ name: "Bayar", steps: [{ choose: "Bayar", with: "QRIS" }, { click: "Setuju" }, { click: "Bayar sekarang" }], see: ["Yakin?", "Dibayar qris"] }] });
    expect(r.lines("Screen 1").length).toBe(1);
    expect(r.lines("PROBLEM")).toEqual([]);
    expect(r.exit).toBe(0);
  });

  test("the other pages the change wrote are opened too, and files are found beside the page as on the test server", async () => {
    const dir = site({ "src/site/index.html": doc("<p>Awal</p>", '<link rel="stylesheet" href="/styles.css">'), "src/site/styles.css": "p { color: green }", "src/site/kontak.html": doc("<p>Telepon undefined</p>") });
    const r = await check(dir, { also: ["src/site/kontak.html"], screens: [{ name: "Kontak", page: "kontak.html", see: ["Telepon"] }] }, "src/site/index.html");
    expect(r.out).toContain("Opened 2 page(s) (src/site/index.html, src/site/kontak.html)");
    expect(r.lines("PROBLEM").length).toBe(1);
    expect(r.lines("PROBLEM")[0]).toContain('The word "undefined" shows on screen, in the line "Telepon undefined"');
    expect(r.lines("PROBLEM")[0]).toContain('Seen on src/site/kontak.html, screen 1 "Kontak"');
  });

  test("a page the engine picked by itself: what it asks for from outside or from a server of its own makes its faults notes; one a person named stays strict", async () => {
    const page = { "index.html": doc(`<p id="x">Memuat</p><script>fetch("/api/menu").then((r) => r.json()).then((j) => { document.getElementById("x").textContent = j.a; });</script>`) };
    const picked = await check(site(page), { guessed: true });
    expect([picked.exit, picked.lines("PROBLEM")]).toEqual([0, []]);
    expect(picked.lines("NOTE").some((l) => l.includes("index.html asks for /api/menu, which this browser has not got") && l.includes("answered 404"))).toBe(true);
    expect((await check(site(page))).exit).toBe(1);
  });

  test("pictures of an app as it is: only the screens asked for, in every size and theme; one that does not open is named with why, without a picture", async () => {
    const files = { "index.html": doc(`<h1>Toko</h1><a href="#/lain">Lain</a>`), "stok.html": doc("<h1>Stok</h1>"), "kosong.html": doc("<div id='app'></div>"), "keluar.html": doc("<script>location.replace('/masuk.html')</script>"), "masuk.html": doc(`<label>Sandi <input type="password"></label>`), "pindah.html": doc("<script>location.replace('/mulai.html')</script>"), "mulai.html": doc("<h1>Mulai</h1>"), "harga.html": doc("<script>location.replace('/id/harga.html')</script>"), "id/harga.html": doc("<h1>Harga</h1>") };
    const r = await check(site(files), { only: true, screens: ["stok.html", "tidak-ada.html", "kosong.html", "keluar.html", "masuk.html", "pindah.html", "harga.html"].map((page) => ({ name: page.split(".")[0]!, page })) });
    const looks = ["desktop-dark", "desktop-light", "phone-dark", "phone-light"];
    expect(r.shots).toEqual([...looks.map((l) => `screen-1-stok-${l}.png`), ...looks.map((l) => `screen-5-masuk-${l}.png`), ...looks.map((l) => `screen-7-harga-${l}.png`)]);
    const unseen = (JSON.parse(r.out.trim().split(/\r?\n/).at(-1)!) as { unseen: { screen: number; why: string }[] }).unseen;
    expect(unseen.map((u) => u.screen)).toEqual([1, 2, 3, 5]);
    expect(unseen.map((u) => u.why).join("\n")).toMatch(/has no page \/tidak-ada\.html\nit opened empty[^\n]*\nthe app asks to sign in first \(it went on to \/masuk\.html\)\nthe app went on to \/mulai\.html instead of \/pindah\.html$/);
  });

  test("a picked page that something else fills in or builds first is left alone, without pictures", async () => {
    for (const body of ["<h1>{{ judul }}</h1>", "<app-root></app-root>"]) {
      const r = await check(site({ "index.html": doc(body) }), { guessed: true });
      expect([r.exit, r.shots]).toEqual([0, []]);
      expect(r.lines("NOTE")[0]).toContain("index.html does not open by itself");
    }
  });

  test("a fault the page had before this change is a note; a new one sends the work back", async () => {
    const dir = await freshProject("browser-before");
    const commit = async (body: string) => { write(dir, { "index.html": doc(body) }); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "page"); return head(dir); };
    const before = await commit(`<div style="width: 900px">Lebar</div>`);
    await commit(`<div style="width: 900px">Lebar</div><p>Harga null</p>`);
    const r = await check(dir, { before });
    expect(r.exit).toBe(1);
    expect(r.lines("PROBLEM").map((l) => l.split(",")[0])).toEqual(['PROBLEM The word "null" shows on screen']);
    expect(r.lines("NOTE").some((l) => l.startsWith("NOTE There before this change: The page is wider than the screen"))).toBe(true);
  });

  test("a page only a state opens has its old faults told apart too, and what the engine has to say comes first", async () => {
    const dir = await freshProject("browser-before-state");
    write(dir, { "index.html": doc("<p>Awal</p>"), "tentang.html": doc(`<div style="width: 900px">Lebar</div>`) });
    await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "pages");
    const r = await check(dir, { before: await head(dir), notes: ["Screen 2 was left out: it is no description of a screen."], screens: [{ name: "Tentang", page: "tentang.html", see: ["Lebar"] }] });
    expect([r.exit, r.lines("PROBLEM")]).toEqual([0, []]);
    expect(r.lines("NOTE")[0]).toBe("NOTE Screen 2 was left out: it is no description of a screen.");
    expect(r.lines("NOTE").some((l) => l.startsWith("NOTE There before this change: The page is wider than the screen"))).toBe(true);
  });

  test("a picked page whose script only the project's own build makes is no fault; a script that is simply missing is", async () => {
    const dir = await freshProject("browser-built");
    write(dir, { ".gitignore": "dist/\n", "index.html": doc(`<p>Kasir</p><script src="dist/app.js"></script>`), "lain.html": doc(`<p>Lain</p><script src="hilang.js"></script>`) });
    const built = await check(dir, { guessed: true, screens: [{ name: "Tambah", steps: [{ click: "Tambah" }] }] });
    expect([built.exit, built.lines("PROBLEM")]).toEqual([0, []]);
    expect(built.lines("NOTE").filter((l) => l.includes("asks for /dist/app.js, which this browser has not got")).length).toBe(2);
    const gone = await check(dir, { guessed: true }, "lain.html");
    expect([gone.exit, gone.lines("PROBLEM").length]).toEqual([1, 1]);
    expect(gone.lines("PROBLEM")[0]).toContain("A file of the project did not load: /hilang.js answered 404");
    // Settings that name the page ask for all of it.
    expect((await check(dir)).exit).toBe(1);
  });

  test("a page that sends the browser on is looked at where it ends; out of the project there is nothing to look at", async () => {
    const dir = site({ "index.html": doc(`<script>location.replace("masuk halaman.html")</script>`), "masuk halaman.html": doc("<p>Masuk null</p>"), "luar.html": doc(`<script>location.replace("https://example.com/")</script>`), "wa.html": doc(`<a href="https://example.com/wa">Kirim lewat WhatsApp</a>`) });
    const inside = await check(dir);
    expect(inside.lines("PROBLEM").map((l) => l.split(",")[0])).toEqual(['PROBLEM The word "null" shows on screen']);
    expect(inside.shots.length).toBe(4);
    const out = await check(dir, {}, "luar.html");
    expect([out.exit, out.shots]).toEqual([0, []]);
    expect(out.out).toContain("NOTE luar.html goes at once to an address outside the project, so no picture of it was taken");
    expect(out.out).toContain("No page was opened, so nobody saw the change in a browser.");
    // Nor is it a fault that nothing more shows once a link has led out of it.
    const used = await check(dir, { screens: [{ name: "Kirim", steps: [{ click: "Kirim lewat WhatsApp" }], see: ["Terkirim"] }] }, "wa.html");
    expect([used.exit, used.lines("PROBLEM"), used.shots.length]).toEqual([0, [], 4]);
    expect(used.out).toContain('NOTE screen 1 "Kirim" goes, in use, to an address outside the project');
  });

  test("a page that stops answering once it is used is one fault, and the check goes on", async () => {
    const r = await check(site({ "index.html": doc(`<button onclick="while (true) {}">Hitung</button> <button onclick="this.textContent = 'Selesai'">Simpan</button>`) }),
      { screens: [{ name: "Hitung", steps: [{ click: "Hitung" }], see: ["Total"] }, { name: "Simpan", steps: [{ click: "Simpan" }], see: ["Selesai"] }] });
    expect(r.exit).toBe(1);
    expect(r.lines("PROBLEM")).toEqual(['PROBLEM The page stopped answering: a script on it never ends. Seen on screen 1 "Hitung" (desktop 1440px, light)']);
    expect(r.shots.filter((f) => f.startsWith("screen-2-")).length).toBe(2);
  });

  test("a page that never finishes loading is a fault of the page, said once", async () => {
    const r = await check(site({ "index.html": doc("<p>Halo</p><script>while (true) {}</script>") }));
    expect(r.exit).toBe(1);
    expect(r.lines("PROBLEM").length).toBe(1);
    expect(r.lines("PROBLEM")[0]).toContain("The page did not finish loading");
  });
});
