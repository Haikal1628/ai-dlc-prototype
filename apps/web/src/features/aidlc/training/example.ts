import type { ProductProposal } from "@starterkit/shared/aidlc/product";
import type { Lang } from "../i18n/core";

/**
 * What the trainings show: a made-up shop, in the page's language. Nothing here is a real project, person or address.
 * `typed`: what the AI seems to write at each step, in the form the live activity has ("Writing <file>" and its lines).
 */
export interface Example {
  you: string; shop: string;
  request: string; title: string; plan: { build: string; criteria: string[]; notIncluded: string[]; fields: string[] }; tryIt: string;
  typed: Record<string, string[]>;
  idea: string; planTitle: string; product: ProductProposal;
  /** People with an account who are not in the project yet, what the shop's app is for, and the parts it falls into. */
  others: { name: string; username: string }[]; about: string; parts: { name: string; sentence: string; folder: string }[]; newPart: string;
  findings: { title: string; effect: string; fix: string }[]; aside: { title: string; reason: string }; says: string; fixTitle: string; fixText: string;
}

const LOOK: ProductProposal["look"] = { passed: true, rounds: 1, scores: [], open: [] };

export const EXAMPLES: Record<Lang, Example> = {
  id: {
    you: "Anda", shop: "Toko Contoh",
    request: "Tambahkan halaman Kontak. Isinya alamat, jam buka, dan tombol WhatsApp, supaya pengunjung bisa langsung menghubungi toko.",
    title: "Tambahkan halaman Kontak",
    plan: {
      build: "Halaman Kontak baru, dengan tautan dari menu utama.",
      criteria: ["Halaman Kontak menampilkan alamat dan jam buka", "Tombol WhatsApp membuka percakapan dengan toko", "Halaman Kontak bisa dibuka dari menu utama"],
      notIncluded: ["Formulir pesan"], fields: [],
    },
    tryIt: "Buka halaman Kontak dari menu, lalu tekan tombol WhatsApp.",
    typed: {
      Planner: ["Reading src/menu.html", "Writing rencana.md\n+ Halaman Kontak: alamat dan jam buka", "Writing rencana.md\n+ Tombol WhatsApp ke nomor toko", "Writing rencana.md\n+ Tautan dari menu utama"],
      Builder: ["Writing src/pages/kontak.html\n+ <h1>Hubungi kami</h1>", "Writing src/pages/kontak.html\n+ <p>Buka setiap hari, 08.00 sampai 17.00</p>", "Writing src/pages/kontak.html\n+ <a class=\"tombol\">Chat lewat WhatsApp</a>"],
      QA: ["Says:\nHalaman Kontak terbuka dari menu utama.", "Says:\nTombol WhatsApp membuka percakapan."],
    },
    idea: "Toko online untuk menjual kue. Pembeli melihat daftar kue, memesan, lalu mengambilnya di toko. Pemilik toko melihat pesanan yang masuk.",
    planTitle: "Rencana Toko Contoh",
    product: {
      kind: "Toko online kecil: pembeli memesan kue, pemilik toko menerima pesanannya.",
      screens: [{ id: "S-1", name: "Daftar kue", drawn: false }, { id: "S-2", name: "Pesan kue", drawn: false }, { id: "S-3", name: "Pesanan masuk", drawn: false }],
      requests: [
        { id: "R-1", title: "Daftar kue", text: "Pembeli melihat semua kue dengan foto, nama, dan harganya.", priority: "Must", covers: [], screens: ["S-1"], dependsOn: [], wave: 1 },
        { id: "R-2", title: "Pesan kue", text: "Pembeli memilih kue, mengisi nama, lalu mengirim pesanan.", priority: "Must", covers: [], screens: ["S-2"], dependsOn: ["R-1"], wave: 2 },
        { id: "R-3", title: "Pesanan masuk", text: "Pemilik toko melihat pesanan baru dan menandainya selesai.", priority: "Should", covers: [], screens: ["S-3"], dependsOn: ["R-2"], wave: 3 },
      ],
      questions: [], references: [], look: LOOK, pictures: [],
    },
    others: [{ name: "Bagas Contoh", username: "bagas" }, { name: "Rani Contoh", username: "rani" }, { name: "Sinta Contoh", username: "sinta" }],
    about: "Aplikasi untuk toko kue. Pembeli melihat daftar kue dan memesan. Pemilik toko mengurus pesanan yang masuk dan melihat laporan penjualan.",
    parts: [
      { name: "Daftar kue", sentence: "Foto, nama, dan harga kue yang dilihat pembeli.", folder: "src/katalog/" },
      { name: "Pemesanan", sentence: "Pembeli memilih kue dan mengirim pesanan.", folder: "src/pesan/" },
      { name: "Laporan", sentence: "Pemilik toko melihat penjualan per hari dan per bulan.", folder: "src/laporan/" },
    ],
    newPart: "Promo: potongan harga dan kode voucher",
    findings: [
      { title: "Kata pencarian dari pengunjung masuk langsung ke perintah database", effect: "Orang luar bisa membaca atau menghapus isi database lewat kotak pencarian.", fix: "Kirim kata pencariannya sebagai nilai terpisah, bukan disambung ke perintahnya." },
      { title: "Sandi akun email tertulis di dalam kode", effect: "Siapa pun yang bisa membuka kodenya bisa mengirim email atas nama toko.", fix: "Pindahkan sandinya ke setelan server, lalu baca dari sana." },
      { title: "Cookie masuk tidak dibatasi hanya lewat HTTPS", effect: "Di jaringan yang tidak aman, sesi masuk bisa disadap.", fix: "Tandai cookienya sebagai Secure." },
    ],
    aside: { title: "Mode debug menyala", reason: "Hanya menyala saat pengembangan. Di server setelannya selalu mati." },
    says: "Kata pencarian dari pengunjung masuk langsung ke perintah database. Ini celah sungguhan.",
    fixTitle: "Perbaiki 2 temuan keamanan", fixText: "Perbaiki temuan dari laporan keamanan ini, tanpa mengubah hal lain:",
  },
  en: {
    you: "You", shop: "Example Shop",
    request: "Add a Contact page. It shows the address, the opening hours and a WhatsApp button, so visitors can reach the shop right away.",
    title: "Add a Contact page",
    plan: {
      build: "A new Contact page, with a link from the main menu.",
      criteria: ["The Contact page shows the address and the opening hours", "The WhatsApp button opens a chat with the shop", "The Contact page opens from the main menu"],
      notIncluded: ["A message form"], fields: [],
    },
    tryIt: "Open the Contact page from the menu, then press the WhatsApp button.",
    typed: {
      Planner: ["Reading src/menu.html", "Writing plan.md\n+ Contact page: address and opening hours", "Writing plan.md\n+ WhatsApp button to the shop's number", "Writing plan.md\n+ Link from the main menu"],
      Builder: ["Writing src/pages/contact.html\n+ <h1>Contact us</h1>", "Writing src/pages/contact.html\n+ <p>Open every day, 08:00 to 17:00</p>", "Writing src/pages/contact.html\n+ <a class=\"button\">Chat on WhatsApp</a>"],
      QA: ["Says:\nThe Contact page opens from the main menu.", "Says:\nThe WhatsApp button opens a chat."],
    },
    idea: "An online shop that sells cakes. Customers see the list of cakes, place an order and pick it up at the shop. The owner sees the orders that come in.",
    planTitle: "Plan for Example Shop",
    product: {
      kind: "A small online shop: customers order cakes, the owner receives the orders.",
      screens: [{ id: "S-1", name: "Cake list", drawn: false }, { id: "S-2", name: "Order a cake", drawn: false }, { id: "S-3", name: "Incoming orders", drawn: false }],
      requests: [
        { id: "R-1", title: "Cake list", text: "Customers see every cake with its picture, name and price.", priority: "Must", covers: [], screens: ["S-1"], dependsOn: [], wave: 1 },
        { id: "R-2", title: "Order a cake", text: "Customers choose a cake, enter their name and send the order.", priority: "Must", covers: [], screens: ["S-2"], dependsOn: ["R-1"], wave: 2 },
        { id: "R-3", title: "Incoming orders", text: "The owner sees new orders and marks them as done.", priority: "Should", covers: [], screens: ["S-3"], dependsOn: ["R-2"], wave: 3 },
      ],
      questions: [], references: [], look: LOOK, pictures: [],
    },
    others: [{ name: "Bagas Example", username: "bagas" }, { name: "Rani Example", username: "rani" }, { name: "Sinta Example", username: "sinta" }],
    about: "An app for a cake shop. Customers see the list of cakes and place orders. The owner handles the orders that come in and reads the sales report.",
    parts: [
      { name: "Cake list", sentence: "The pictures, names and prices customers see.", folder: "src/catalog/" },
      { name: "Orders", sentence: "Customers choose a cake and send an order.", folder: "src/orders/" },
      { name: "Reports", sentence: "The owner sees the sales per day and per month.", folder: "src/reports/" },
    ],
    newPart: "Offers: discounts and voucher codes",
    findings: [
      { title: "A visitor's search words go straight into a database command", effect: "Outsiders can read or delete the database through the search box.", fix: "Send the search words as a separate value instead of joining them to the command." },
      { title: "The email account's password is written in the code", effect: "Anyone who can open the code can send email in the shop's name.", fix: "Move the password to the server's settings and read it from there." },
      { title: "The sign-in cookie is not limited to HTTPS", effect: "On an unsafe network a session could be intercepted.", fix: "Mark the cookie as Secure." },
    ],
    aside: { title: "Debug mode is on", reason: "It is on during development only. On the server the setting is always off." },
    says: "A visitor's search words go straight into a database command. This is a real weakness.",
    fixTitle: "Fix 2 security findings", fixText: "Fix these findings of the security report and change nothing else:",
  },
};
