import type { Triage } from "./run";
import type { RISK_CATEGORIES, RiskCategoryKey } from "./triage-rules";

/**
 * Layer 1 of the written rubric (PRD §5.2, decision 17): read from the request's own words, deterministic, never an AI's
 * choice. The PRD names the categories; the lists here hold the words people write for them, in Indonesian and English, the
 * way they are typed ("menghapus", "dihapus", "hapusin"). The rule that decided is always kept (TR-03).
 *
 * The order: high-risk categories, a new feature or behaviour change, then the small cases. A small change is one whose
 * small part (a text, a colour) is itself what has to change or what is wrong, not one that only names such a part ("toko
 * online dengan ikon keranjang"). So a word these lists do not know never makes a request small: in doubt, the full path.
 */

/** The endings Indonesian puts on any word: "passwordnya", "hapuslah". */
const END = "(?:nya|lah|pun|ku|mu)?";
const words = (...list: string[]) => new RegExp(`\\b(?:${list.join("|")})${END}\\b`, "i");
/**
 * A verb as people type it: "hapus", "hapuskan", "hapusin", "dihapus", "terhapus", "ngehapus". `me`: the root as it sounds
 * after me- and pe-, for "menghapus" and "penghapusan". `end`: the endings it takes in this list.
 */
const verb = (root: string, me: string, end = "(?:kan|in|an|i)?") => `(?:(?:di|ter|nge)?${root}|(?:me|pe)?${me})${end}`;
const KAN = "(?:kan|in|an)";

/** The small parts of a screen or a setting that the light path is for. */
const PART = `(?:texts?|teks|tulisan|judul (?:halaman|utama|web(?:site)?|situs|toko)|page titles?|headings?|copy|wording|ejaan|labels?|colou?rs?|warna|icons?|ikon|tooltips?|fonts?|huruf|spacing|jarak antara?|margins?|config\\w* values?|nilai konfigurasi|setting)`;
/** How such a part should be, or what is wrong with it. */
const STATE = `(?:terlalu|kurang|lebih|agak|sedikit|jadi|menjadi|sama|salah|keliru|sulit|susah|seharusnya|harusnya|ke(?:kecil|besar|gelap|terang|tebal|tipis|panjang|pendek)an|too|wrong|incorrect|hard to|should (?:read|say|be)|darker|lighter|bigger|smaller|larger)`;

/** "Masuk" is signing in, but not for goods, money and messages coming in ("barang masuk"), nor in "masuk akal", "masuk ke keranjang" and the like. */
const SIGN_IN = "(?<!\\b(?:barang|stok|uang|dana|kas|pesanan|order|pesan|surat|email|transaksi|data|notifikasi|request|permintaan|laporan|paket|panggilan|chat|tiket)\\s(?:yang\\s)?(?:baru\\s)?)"
  + "masuk(?!\\s(?:akal|daftar|kategori|kelompok|hitungan|keranjang|gudang|kas|ke\\s(?!akun|aplikasi|sistem|halaman|web|app))\\b)";
/** Something only an Admin may see or do, not something "hanya di halaman admin". */
const ADMIN_ONLY = "(?:hanya|cuma|cuman|khusus|only) (?!(?:di|pada|on|in)\\b)(?:\\w+ ){0,3}admins?|admins? (?:saja|aja|doang|only)";
/** Taking a word or an icon off the screen deletes no data. */
const NOT_A_WORD = `(?!(?:nya)?\\s(?:the\\s|a\\s|an\\s|this\\s|that\\s|extra\\s)?(?:texts?|teks|tulisan|words?|kata(?!\\ssandi)|kalimat|huruf|typos?|spasi|spaces?|icons?|ikon|emojis?|colou?rs?|warna|garis)\\b)`;
const DATA = "(?:(?:semua|seluruh|isi|all|the|old)\\s){0,2}(?:data|database|tabel|tables?|riwayat|history)";
const PHONE = "(?:(?:phone|mobile) numbers?|(?:nomor|nomer|no\\.?) ?(?:telepon|telpon|telp|tlp|hp|handphone|ponsel|wa|whatsapp))";
/** The business's own number on its page is no personal data. */
const NOT_OUR_NUMBER = `(?!${END}(?:\\s\\w+){0,2}\\s(?:di|pada|in|on)\\s(?:the\\s)?(?:halaman\\s)?(?:footer|header|kontak|contact)\\b)`;

const HIGH_RISK: readonly [(typeof RISK_CATEGORIES)[RiskCategoryKey], RegExp][] = [
  ["login and sessions", words(
    "log[ -]?(?:in|out)", "sign[ -]?(?:in|out)", "(?:logging|signing) (?:in|out)", "(?:logged|signed)[ -]?out", "(?:only|be|is|are|not|stays?|keeps?|gets?) (?:logged|signed)[ -]?in", SIGN_IN, "keluar (?:otomatis|(?:dari )?(?:akun|aplikasi|sistem))", "(?:otomatis|tombol) keluar",
    "passwords?", "sandi", "pin", "otp", "2fa", "two-factor", "auth(?!ors?\\b)\\w*", "(?:aut|ot)entikasi", "biometrics?", "biometrik", "face ?id", "sessions?", "sesi", "token\\w*")],
  ["permissions and roles", words(
    "permissions?", "izin", "ijin", "perizinan", "roles?", "peran", "access control", "hak akses", "(?:(?:mem|di)?batasi|pembatasan|(?:meng|di)?atur|kontrol) akses", "akses(?:nya)? dibatasi",
    "otorisasi", "wewenang", "kewenangan", ADMIN_ONLY)],
  ["payments", words(
    "pay(?!load)\\w*", "(?:un)?paid", "bills?", verb("bayar", "mbayar"), "berbayar", "transfers?", verb("transfer", "ntransfer"), "saldo", "rekening", "invoice\\w*", "tagihan", "faktur", "billing", "refund\\w*",
    "pengembalian (?:dana|uang)", "check-?outs?", "qris", "virtual account", "(?:credit|debit) cards?", "kartu (?:kredit|debit)", "e-?wallets?", "dompet digital", "top[ -]?up")],
  ["personal data", words("nik", "ktp", "npwp", "paspor", "passports?", "kartu keluarga", "personal data", "data pribadi", `${PHONE}${NOT_OUR_NUMBER}`, "(?:tanggal|tgl) lahir", "date of birth", "birth ?dates?")],
  ["data migration or deletion", words(
    `(?:${verb("hapus", "nghapus")}|(?:di|ng)?apus(?:kan|in)?|delet\\w*|eras(?:e|ed|ing))${NOT_A_WORD}`, "migrat\\w*", verb("migrasi", "migrasi"), "purg(?:e|ed|ing)", "drop tables?", "backfill\\w*",
    `(?:${verb("kosong", "ngosong", KAN)}|${verb("bersih", "mbersih", KAN)}|(?:me|di)?reset|truncat(?:e|ed|ing)) ${DATA}`, "clear(?:ing)? (?:all|the|old) (?:\\w+ ){0,2}(?:data|database|history|tables?)",
    `${verb("pindah", "mindah", KAN)} (?:\\w+ ){0,2}data`, "mov(?:e|ing) (?:\\w+ ){0,3}data(?! (?:table|list|grid))")],
  ["security and encryption", words(
    "security", "keamanan", verb("aman", "ngaman", KAN), "encrypt\\w*", "decrypt\\w*", verb("enkripsi", "ngenkripsi"), verb("dekripsi", "ndekripsi"), "csrf", "xss", "vulnerab\\w*", "kerentanan")],
  ["secrets", words("secrets?", "(?:api|private) keys?", "kunci (?:api|rahasia|privat)", "credentials?", "kredensial")],
  ["CI or deploy configuration", words("ci", "pipelines?", "(?:di|men|nge|re)?deploy\\w*", "github actions", "workflows?", "docker(?:file)?", "kubernetes")],
  ["adding a dependency", words("dependenc\\w*", "dependensi", "librar\\w*", "pustaka", "packages?", "npm", "bun add")],
];

const PEOPLE = "(?:users?|customers?|admins?|people|staff|pengguna|pelanggan|pembeli|penjual|kasir|karyawan|staf|orang)";
/** "Buat" is also "for" ("ikon buat kasir"): as a verb it opens a sentence or follows a word of asking, and no person comes after it. */
const ASKED = "(?<=(?:^|[.!?;:,(\\n]\\s*|\\b(?:tolong|mohon|minta|coba|mau|ingin|pengen|pengin|harus|perlu|bisa|untuk|lalu|terus|dan|kemudian|juga|sekalian|saya|gue|gua|aku|kami|kita|ayo|yuk)\\s+))";
/** "Buat tulisannya lebih besar", "dibuat lebih terang": a part made different, nothing new. */
const NOT_NEW = `(?!\\s(?:${STATE}|(?:\\w+\\s)?${PART}${END}\\b[^.!?\\n]*\\b${STATE})\\b)`;
const THING = "(?:halaman|menu|aplikasi|web(?:site)?|situs|toko|formulir|form|tabel|grafik|dashboard|laporan|kolom|tombol|pages?|app|site|shop|store|screen|table|chart|report|column|button)";
const FEATURE = words(
  "add(?:s|ed|ing|itions?|itional)?", "new", "features?", "create\\w*", "creating", "introduc\\w*", "allow\\w*", "let", "enabl\\w*", "behaviou?r", "implement\\w*", "develop(?:s|ing)?", "automat\\w*",
  "(?:build|make|design)(?:\\s(?:me|us))?\\s(?:a|an)", "(?:and|also|then)\\s(?:show|display)", `(?:need|want|would like)\\s(?:(?:to have|a|an|the|another)\\s){1,2}${THING}`,
  "fitur", "baru", verb("tambah", "nambah"), `${verb("buat", "mbuat", "(?:kan|in)")}`, "pembuatan", "(?:me|di|nge)?m?bikin(?:kan|in)", `(?:${ASKED}buat(?!\\s${PEOPLE}\\b)|dibuat|membuat|(?:me|di|nge)?m?bikin)${NOT_NEW}`,
  "tampil(?:kan|in)", "muncul(?:kan|in)", verb("aktif", "ngaktif", KAN), "(?:me|di)?nonaktif(?:kan|in)", verb("i[zj]in", "ngi[zj]in", "(?:kan|in)"), "(?:(?:mem|di)?per|di)?bolehkan", "otomatis(?:kan)?",
  verb("kembang", "ngembang", KAN), "(?:me|di|pe)?rancang(?:kan|in|an)?", "(?:di)?sedia(?:kan|in)", "menyediakan", "(?:di)?pasang(?:kan|in)?", "(?:me|pe)?masang(?:kan|in|an)?",
  `(?:mau|ingin|pengen|pengin|butuh|perlu|minta)\\s(?:(?:ada|punya|sebuah|satu)\\s){0,2}${THING}`, `${PEOPLE}\\s(?:juga\\s|also\\s)?(?:bisa|dapat|can)`,
);

/** A rule of the business inside a small-looking request ("ganti cara hitung pajak"). */
const BUSINESS = words("perilaku", "cara (?:kerja|hitung|menghitung)", "perhitungan", "rumus", "logika", "logic", "calculations?", "formulas?", "keuntungan", "laba", "profits?");
/** Another thing asked beside the small one: a clause that opens with doing something else ("lalu kirim laporan tiap minggu"). */
const OTHER = new RegExp("^\\s*(?:(?:tolong|mohon|coba|lalu|terus|dan|kemudian|juga|sekalian|please|and|then|also)\\s+)*(?:"
  + "kirim|unggah|unduh|ekspor|impor|cetak|hitung|urut|saring|cari|simpan|catat|jadwal|ingat|hubung|sambung|gabung|pisah|pecah|rombak|desain|integrasi|beri|kasih|taruh"
  + ")(?:kan|in)?\\b|^\\s*(?:(?:please|and|then|also)\\s+)*(?:show|display|send|upload|download|export|import|print|calculate|sort|filter|search|save|store|record|schedule|remind|notify|connect|link|integrate|merge|split|redesign|rework|overhaul|revamp|rewrite|refactor|support|give|provide|put)\\b", "i");
const TYPO = "(?:typos?|misspell\\w*|salah (?:ketik|eja|tulis))";
const CHANGE = `(?:${[
  "fix(?:es|ing)?", "(?:chang|correct|renam|reword|replac|updat|adjust|swap|switch|rais|lower|increas|decreas|reduc|shorten|tweak|remov|delet|align)\\w*", "mak(?:e|ing)",
  verb("ganti", "ngganti"), verb("r?ubah", "ngubah"), "merubah", "(?:mem|di)?perbaik(?:i|an)", verb("betul", "mbetul", KAN), verb("ben[ae]r", "mben[ae]r", KAN), "(?:di)?koreksi", "mengoreksi",
  "(?:di)?sesuaikan", "menyesuaikan", "(?:me|di)?rapi(?:kan|in|hkan|hin)", "(?:mem|di)?per(?:besar|kecil|tebal|jelas|gelap|terang|lebar|panjang|pendek)", "(?:di)?(?:besar|gede|kecil|tebal|tipis|gelap|terang|jelas)(?:kan|in)",
  "(?:di)?geser", verb("pindah", "mindah", KAN), verb("hapus", "nghapus"), "(?:di|ng)?apus(?:kan|in)?", "(?:me|di)?ng?hilang(?:kan|in)", "(?:di)?hilang(?:kan|in)", "(?:di)?buang",
].join("|")})${END}`;
/** What comes before a part that a new thing merely has, or a change that a new thing is for: "toko dengan ikon", "tombol untuk ganti warna". */
const HAS = "(?<!\\b(?:untuk|bisa|dapat|yang|dengan|pakai|berisi|jangan|tanpa|to|for|that|which|can|with|having|no|without)\\s+(?:ada\\s+|any\\s+)?|\\S\\s+(?:buat|ada|punya)\\s+)";
/**
 * One clause of a small change, close to its opening words: "tolong ganti warna tombol", "ikonnya kekecilan", "label harga mau
 * diganti", "ada typo di menu". The groups hold the part.
 */
const SMALL = new RegExp(`^\\s*(?:\\S+\\s+){0,3}?${HAS}(?:(${TYPO})|${CHANGE}\\s+(?:(?:the|this|that|our|all|semua)\\s+)?(?:\\S+\\s+){0,2}?(${PART}|${TYPO})|(${PART})${END}\\s+(?:\\S+\\s+){0,3}?(?:${STATE}|${CHANGE}|${TYPO}))${END}\\b`, "i");

/** Words in quotes are what a screen says, not what is asked ("ubah label 'Tambah' jadi 'Masukkan'"); a high-risk one still counts. */
const QUOTED = /(?<![^\s(])(?:"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’)(?![^\s.,;:!?)])/g;

const NOT = "(?:tidak|tak|nggak|ngga|enggak|gak|ga|gk)";
const BUG = words(
  "bugs?", "crash\\w*", "errors?", "eror", "galat", "broken", "rusak", "fix(?:es|ing)?", "(?:mem|di)?perbaik(?:i|an)", verb("betul", "mbetul", KAN), verb("ben[ae]r", "mben[ae]r", KAN), "fails?", "failing", "failed to", "gagal", "macet",
  `${NOT} (?:bisa|jalan|berfungsi|muncul|tampil|tersimpan|terkirim|terbuka)`, "(?:does not|doesn't|not) work(?:ing)?",
);
/** When something happens. A fault named only here is a condition, not a bug to fix ("kirim email kalau stoknya gagal disimpan"). */
const WHEN = /\b(?:when|whenever|if|after|ketika|saat|setelah|sesudah|kalau|kalo|jika|bila|apabila|(?:se)?tiap kali)\b[^.!?,\n]*/i;
const REPRO = /\b(?:steps?|langkah\w*|repro\w*)\b|\b\d\.\s/i;
/** Where a request's reproduction steps start: keywords are read from the intent before them (design ruling on E5.6 F1). */
const STEPS = /\b(?:steps(?: to reproduce)?|to reproduce|reproduction|repro|langkah(?:-langkah|nya)?|(?:langkah(?:-langkah)?|cara) (?:untuk )?(?:(?:me)?reproduksi|(?:meng)?ulang(?:i|nya)?))\s*:/i;

/** One space or one line break between words: a phrase is found whatever its spacing, and a run of spaces costs no time. */
const tidy = (s: string) => s.replace(/[^\S\n]+/g, " ").replace(/ ?\n\s*/g, "\n").trim();

/** The words that decided, on one line, as the recorded rule shows them. */
const word = (found: string) => found.toLowerCase().replace(/\s+/g, " ");

/**
 * A sentence of its own that says the new thing needs no login ("Tidak perlu login."). Only there does the word ask nothing
 * of the login: said about something ("halaman laporan tidak perlu login"), or with "lagi" or "untuk ...", it opens what was closed.
 */
const NO_LOGIN = new RegExp(`(^|[.!?;\\n]\\s*)(?:${NOT} (?:perlu|usah|butuh|harus|pakai|ada)|tanpa) (?:ada )?log[ -]?in(?=\\s*(?:[.!?;,\\n]|$)|\\s(?:dan|and)\\s)`
  + "|(^|[.!?;\\n]\\s*)(?:no log[ -]?in(?: is)?(?: (?:needed|required|necessary))?|log[ -]?in is(?: not|n't) (?:needed|required|necessary)|without (?:a )?log[ -]?in)(?=\\s*(?:[.!?;,\\n]|$)|\\sand\\s)", "gi");
/** The title of something added. "Buat" is left out: "buat laporan bisa dibuka siapa saja" changes what is there. */
const ADDS = new RegExp(`^(?:(?:tolong|mohon|please)\\s)?(?:${verb("tambah", "nambah")}|buat(?:kan|in)|bikin(?:kan|in)|add|create|build)\\b`, "i");
/** The request without that sentence, when it adds something and no Admin's part is in it. */
const loginAside = (head: string, intent: string) => (ADDS.test(head) && !/\badmin/i.test(intent) ? intent.replace(NO_LOGIN, (_, a?: string, b?: string) => a ?? b ?? "") : intent);

export function triage(title: string, text: string): Triage {
  const [head, body] = [tidy(title), tidy(text)];
  const all = `${head}\n${body}`;
  const steps = body.search(STEPS);
  const intent = steps < 0 ? all : `${head}\n${body.slice(0, steps)}`;
  const risky = loginAside(head, intent);
  for (const [category, re] of HIGH_RISK) {
    const m = risky.match(re);
    if (m) return { path: "full", risk: "High", rule: `High-risk category ${category}: mentions "${word(m[0])}". High risk always takes the full path.` };
  }
  const asked = tidy(intent.replace(QUOTED, " "));
  const feature = asked.match(FEATURE);
  if (feature) return { path: "full", risk: "Medium", rule: `A new feature or behaviour change: mentions "${word(feature[0])}". It needs a Goal Baseline and G1.` };
  const light = small(asked);
  if (light) return { path: "light", risk: "Low", rule: `Small change: only "${word(light)}", behaviour stays the same, no high-risk category.` };
  const bug = all.replace(new RegExp(WHEN, "gi"), " ").match(BUG);
  if (bug && (WHEN.test(all) || REPRO.test(all))) return { path: "light", risk: "Medium", rule: `Small bug fix with reproduction steps: mentions "${word(bug[0])}", no high-risk category.` };
  if (bug) return { path: "full", risk: "Medium", rule: `A bug without clear reproduction steps is unclear: mentions "${word(bug[0])}". When in doubt, the full path.` };
  return { path: "full", risk: "Medium", rule: "Unclear or a business change: no light-path case fits. When in doubt, the full path with a Goal Baseline and G1." };
}

/** The small part a request is about, or null when it asks for anything else beside it. */
function small(asked: string): string | null {
  const clauses = asked.split(/[.!?;:,\n]+/);
  if (BUSINESS.test(asked) || clauses.some((c) => OTHER.test(c))) return null;
  for (const clause of clauses) {
    const m = clause.match(SMALL);
    if (m) return (m[1] ?? m[2] ?? m[3])!;
  }
  return null;
}
