/**
 * Parts of an app (PRD 0.85 "Parts"; engine contract 0.79 §3, where a part is an `area`): pure rules shared by the API
 * and the web. A part is a label for code that already exists: a name, one plain sentence and the folders it covers.
 *
 * `stubSuggest`, `matchPart` and `takenFrom` are the stub model: word rules with no model call and no cost. The real
 * suggester (Claude Opus 5.5, effort medium) replaces them behind the API's PartsModel port once Alvien approves it.
 */

import { refusal, refusalText } from "./refusals";

/** Engine contract §3.5 `Area`, plus the sentence the web shows. */
export interface Part { id: string; name: string; sentence: string; paths: string[] }

/** The whole app: a request that fits no part, or more than one (PRD 0.85). */
export const WHOLE_APP = "app";
/** "Suggest again" at most this many times per split (PRD 0.85), so the PO does not go round in circles. */
export const SUGGEST_AGAIN_MAX = 5;
/** At most this many parts in one suggestion. */
export const PARTS_MAX = 6;

const ID = /^[a-z0-9-]+$/;

/** A part's id from its name: lower-case letters, digits and dashes (§3.1). */
export function partId(name: string): string {
  const s = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "part";
}

const under = (path: string, root: string) => path.startsWith(root);

/** The §3.1 refusals in plain English (`partsRefusal`); null when the parts may be saved. */
export const partsProblem = (...of: Parameters<typeof partsRefusal>): string | null => { const r = partsRefusal(...of); return r && refusalText(r); };
/** The same with its key and values, for a screen in another language. */
export function partsRefusal(parts: readonly Part[], at: { builderPaths: readonly string[]; sharedPaths: readonly string[] }): ReturnType<typeof refusal> | null {
  const seen = new Set<string>();
  for (const p of parts) {
    if (!ID.test(p.id)) return refusal("refusal.partId", { id: p.id });
    if (seen.has(p.id)) return refusal("refusal.partTwice", { id: p.id });
    seen.add(p.id);
    if (!p.paths.length) return refusal("refusal.partNoFolder", { name: p.name });
    const out = p.paths.find((x) => !at.builderPaths.some((b) => under(x, b)));
    if (out) return refusal("refusal.partOutside", { name: p.name, path: out });
  }
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      for (const b of parts[j]!.paths) {
        if (parts[i]!.paths.some((a) => under(a, b) || under(b, a))) return refusal("refusal.partOverlap", { path: b });
      }
    }
  }
  for (const s of at.sharedPaths) {
    const inside = parts.find((p) => p.paths.some((x) => under(s, x)));
    if (inside) return refusal("refusal.partShared", { name: inside.name, path: s });
  }
  return null;
}

const STOP = new Set(("a an the and or but of to in on at for with by from as is are was were be been it its this that these those our your their " +
  "we you they i he she them us my me what where when which who how there here all any some more most other into onto per than then also just " +
  "use uses used using handle handles make makes do does did can could will would should want wants need needs see sees get gets has have had " +
  "one each every new about app application " +
  "di ke dari untuk dengan dan atau yang ini itu pada dalam oleh sebagai agar supaya serta juga saja semua seluruh setiap tiap para adalah ada tidak " +
  "belum sudah akan bisa dapat harus perlu ingin mau butuh lebih sangat hanya cuma lalu terus kemudian jika kalau bila saat ketika setelah sebelum " +
  "sampai antara seperti karena tentang kami kita saya anda mereka dia satu baru buat aplikasi").split(" "));
/** What any request says, whatever part it is about: they never point to one. */
const ASKING = new Set(("add adds change changes fix fixes show shows page pages screen screens button buttons feature features " +
  "tambah tambahkan tambahin ubah ganti perbaiki tampilkan buatkan buatin bikin bikinin membuat pakai halaman layar tampilan tombol fitur bagian").split(" "));

const words = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) ?? [];
/** Without the English plural or the Indonesian "-nya": "carts" is "cart", "laporannya" is "laporan". */
const stem = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w.length > 6 && w.endsWith("nya") ? w.slice(0, -3) : w);
const content = (text: string) => words(text).filter((w) => !STOP.has(w));

/**
 * What people call the parts of an app, in either language, with the short English name its folder gets (PRD 19.4 S-6). Longer
 * phrases first where one holds another. `PEOPLE` first: a sentence that lists three of them says how the app is divided.
 */
const PEOPLE: Readonly<Record<string, string>> = {
  admin: "admin", administrator: "admin", "back office": "admin", backoffice: "admin", pengelola: "admin",
  customer: "customers", pelanggan: "customers", pembeli: "customers", buyer: "customers", shopper: "customers", konsumen: "customers",
  "pencari kerja": "job-seekers", "job seeker": "job-seekers", pelamar: "job-seekers", applicant: "job-seekers", candidate: "job-seekers", kandidat: "job-seekers",
  perusahaan: "companies", company: "companies", companies: "companies", employer: "companies", "pemberi kerja": "companies",
  karyawan: "staff", pegawai: "staff", staf: "staff", staff: "staff", employee: "staff", cashier: "cashier", kasir: "cashier",
  penjual: "sellers", seller: "sellers", merchant: "sellers", vendor: "vendors", pemasok: "suppliers", supplier: "suppliers",
  pemilik: "owner", owner: "owner", manajer: "managers", manager: "managers", anggota: "members", member: "members", warga: "residents", resident: "residents",
  siswa: "students", murid: "students", mahasiswa: "students", student: "students", guru: "teachers", dosen: "teachers", teacher: "teachers", "orang tua": "parents", parent: "parents",
  dokter: "doctors", doctor: "doctors", pasien: "patients", patient: "patients", kurir: "couriers", courier: "couriers", sopir: "drivers", driver: "drivers",
  penyewa: "tenants", tenant: "tenants", tamu: "guests", guest: "guests", pengunjung: "visitors", visitor: "visitors", relawan: "volunteers", volunteer: "volunteers", mekanik: "mechanics", mechanic: "mechanics",
};
const THINGS: Readonly<Record<string, string>> = {
  lowongan: "jobs", "job posting": "jobs", vacancy: "jobs", vacancies: "jobs", lamaran: "applications", "job application": "applications",
  produk: "products", product: "products", barang: "products", katalog: "catalog", catalog: "catalog", catalogue: "catalog", menu: "menu", keranjang: "cart", cart: "cart", checkout: "checkout",
  pesanan: "orders", order: "orders", pembayaran: "payments", payment: "payments", tagihan: "invoices", faktur: "invoices", invoice: "invoices", penjualan: "sales", sales: "sales", pembelian: "purchases", purchase: "purchases",
  stok: "stock", stock: "stock", persediaan: "stock", gudang: "warehouse", warehouse: "warehouse", inventory: "inventory", inventaris: "inventory", pengiriman: "shipping", shipping: "shipping", delivery: "shipping",
  laporan: "reports", report: "reports", grafik: "charts", chart: "charts", dasbor: "dashboard", dashboard: "dashboard", statistik: "statistics", statistic: "statistics",
  jadwal: "schedule", schedule: "schedule", kalender: "calendar", calendar: "calendar", reservasi: "bookings", pemesanan: "bookings", booking: "bookings", reservation: "bookings", "janji temu": "appointments", appointment: "appointments",
  absensi: "attendance", kehadiran: "attendance", attendance: "attendance", gaji: "payroll", payroll: "payroll", cuti: "leave", keuangan: "finance", finance: "finance", anggaran: "budget", budget: "budget",
  promo: "promotions", promosi: "promotions", promotion: "promotions", diskon: "discounts", discount: "discounts", voucher: "vouchers", ulasan: "reviews", review: "reviews",
  artikel: "articles", article: "articles", berita: "news", news: "news", blog: "blog", galeri: "gallery", gallery: "gallery", acara: "events", event: "events", kursus: "courses", course: "courses", kelas: "classes", ujian: "exams", exam: "exams", nilai: "grades", grade: "grades",
  notifikasi: "notifications", notification: "notifications", pesan: "messages", message: "messages", chat: "chat", obrolan: "chat", dokumen: "documents", document: "documents", pengaturan: "settings", settings: "settings", profil: "profile", profile: "profile", akun: "accounts", account: "accounts",
  "masuk akun": "sign-in", login: "sign-in", "sign in": "sign-in", registrasi: "registration", pendaftaran: "registration", registration: "registration", bantuan: "help", help: "help", servis: "services", layanan: "services", service: "services", tugas: "tasks", task: "tasks", proyek: "projects", project: "projects", tiket: "tickets", ticket: "tickets", pengaduan: "complaints", keluhan: "complaints", complaint: "complaints",
};
const TERMS = [...Object.entries(PEOPLE), ...Object.entries(THINGS)].map(([say, id]) => ({ say, id, words: say.split(" ").map(stem), who: say in PEOPLE })).sort((a, b) => b.words.length - a.words.length);
interface Term { id: string; say: string; who: boolean }
/** The parts a text names, in its order, each once. `say`: as the text puts it. */
function terms(text: string): Term[] {
  const ws = words(text), low = ws.map(stem), out: Term[] = [];
  for (let i = 0; i < low.length;) {
    const hit = TERMS.find((t) => t.words.every((w, k) => low[i + k] === w));
    if (hit && !out.some((o) => o.id === hit.id)) out.push({ id: hit.id, who: hit.who, say: ws.slice(i, i + hit.words.length).join(" ") });
    i += hit?.words.length ?? 1;
  }
  return out;
}
const capital = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;
const INDONESIAN = /\b(?:yang|dan|di|ke|dari|untuk|dengan|atau|pada|dalam|oleh|agar|supaya|bisa|akan|adalah|tidak|semua|setiap|terdiri|mem\w{3,}|men\w{3,}|ber\w{3,})\b/i;

/** A sentence about the parts themselves, such as "The site has 3 parts". */
const OVERVIEW = /\b(?:bagian|terdiri|consists?|parts|sections|modules|modul)\b/i;
/**
 * Stub suggestion: one part per sentence after the first (the overview); where a sentence lists three or more people, one for each of
 * them, then what the other sentences name besides. Its folder has the short English name of what it is about, never a piece of the
 * sentence, and its name is the project's own word. A sentence that names nothing known keeps its place under a number.
 */
/** `base`: the folder a part with no matching top folder goes under, the Builder's first path ("src/" when none is set). */
export function stubSuggest(i: { description: string; folders: readonly string[]; base?: string }): Part[] {
  const sentences = i.description.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const every = sentences.map((sentence) => ({ sentence, found: terms(sentence) })), list = every.find((x) => x.found.filter((t) => t.who).length >= 3);
  const all = (every.length > 1 ? every.slice(1) : every).filter((x) => x !== list), known = all.filter((x) => x.found.length > 0);
  // Each person of the list with the sentence that is about them, when there is one.
  const people = list?.found.filter((t) => t.who).map((t) => ({ sentence: known.find((x) => x.found[0]!.id === t.id)?.sentence ?? list.sentence, found: [t] })) ?? [];
  const telling = all.filter((x) => x.found.length > 0 || !OVERVIEW.test(x.sentence)), picked = list ? [...people, ...known.filter((x) => !people.some((p) => p.sentence === x.sentence))] : telling.length ? telling : all;
  const used = new Set<string>(), ids = new Set<string>(), out: Part[] = [];
  for (const { sentence, found } of picked) {
    if (out.length === PARTS_MAX) break;
    // A sentence about parts that are all there already adds none.
    const term = found.find((t) => !ids.has(t.id));
    if (found.length && !term) continue;
    const keep = content(sentence), word = keep.find((w) => /^[a-z]/.test(w));
    const first = term?.id ?? (word && !INDONESIAN.test(sentence) ? partId(word) : "part");
    let id = first === "part" ? `part-${out.length + 1}` : first;
    for (let n = 2; ids.has(id); n++) id = `${first}-${n}`;
    ids.add(id);
    const name = term ? capital(term.say) : keep.length ? capital(keep.slice(0, 3).join(" ")) : sentence.slice(0, 40);
    // A top folder named by one of the sentence's words, not taken by another part; else a folder named after the part.
    const vocab = new Set([...keep, ...(term ? [term.id] : [])].map(stem));
    const folder = i.folders.find((f) => !used.has(f) && vocab.has(stem(f.replace(/\/+$/, "").split("/").at(-1)!.toLowerCase())));
    if (folder) used.add(folder);
    out.push({ id, name, sentence, paths: [folder ?? `${i.base ?? "src/"}${id}/`] });
  }
  return out;
}

/** How many of a text's words a part uses (its name and sentence), and the first one in the text's order. */
function score(text: string, p: Pick<Part, "name" | "sentence">) {
  const vocab = new Set(content(`${p.name} ${p.sentence}`).filter((w) => w.length >= 4 && !ASKING.has(w)).map(stem));
  const hits = [...new Set(content(text).map(stem))].filter((w) => vocab.has(w));
  const first = content(text).find((w) => vocab.has(stem(w))) ?? null;
  return { n: hits.length, first };
}

/** The part whose words the text uses most; a tie or none is no part. */
function best(text: string, parts: readonly Part[]) {
  const scored = parts.map((p) => ({ p, ...score(text, p) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (!scored.length || (scored[1] && scored[1].n === scored[0]!.n)) return null;
  return scored[0]!;
}

/** A request's part, and the word it was read from ("Read from 'checkout'"); the whole app when none or several fit. */
export function matchPart(text: string, parts: readonly Part[]): { id: string; word: string | null } {
  const b = best(text, parts);
  return b ? { id: b.p.id, word: b.first } : { id: WHOLE_APP, word: null };
}

/** Add a part: the existing part it takes code from ("now taken out of Orders and payments"), or null. */
export function takenFrom(sentence: string, parts: readonly Part[]): string | null {
  return best(sentence, parts)?.p.id ?? null;
}
