import type { Lang } from "../i18n/core";
import type { Training } from "./list";

/**
 * The words of the guided trainings, in both languages; they load with an open Help and with the training, never with
 * every page's dictionary. `{bar.new}` is a text of the catalog, so a button is always named as the screen names it.
 * `steps`: a title and a text for each step of `STEPS` (steps.ts), in the same order.
 */
export interface TrainingWords {
  name: string; about: string; lead: string;
  steps: readonly (readonly [title: string, text: string])[];
  end: string;
}
export const TRAINING_WORDS: Record<Lang, Record<Training, TrainingWords>> = {
  id: {
    request: {
      name: "Meminta perubahan", about: "Dari menulis kebutuhan sampai menyetujui hasilnya.",
      lead: "Layar akan menuntun Anda meminta satu perubahan, dari menulis sampai selesai. Ikuti saja yang disorot.",
      steps: [
        ["Tekan {bar.new}", "Di sini Anda meminta perubahan ke AI."],
        ["Tulis kebutuhan Anda", "Pakai bahasa sehari-hari: apa yang diubah, di halaman mana, dan hasilnya seperti apa."],
        ["Tekan {req.continue}", "Request belum terkirim. Anda memeriksanya dulu."],
        ["Periksa dulu", "Pastikan project dan judulnya benar. Di sini juga tertulis siapa yang memutuskan."],
        ["Tekan {req.send}", "Setelah ini AI mulai bekerja sendiri."],
        ["AI menyusun rencana", "Aslinya bisa lebih lama dan halamannya boleh ditutup. Di latihan ini dipercepat."],
        ["Baca rencananya", "Ini yang akan dibangun, cara memastikan hasilnya benar, dan apa yang tidak termasuk."],
        ["Setujui rencananya", "Kalau belum cocok, tombol di sebelahnya untuk meminta perubahan."],
        ["AI membangun dan memeriksa", "Kode ditulis, dites, lalu diperiksa lagi oleh agent lain. Tunggu sebentar."],
        ["Coba hasilnya", "Di request sungguhan, tombol ini membuka salinan aplikasi untuk Anda coba. Aplikasi aslinya belum berubah."],
        ["Kalau belum sesuai", "Tekan ini dan tulis apa yang salah, lalu AI memperbaikinya. Kali ini hasilnya sudah sesuai, jadi lanjut saja."],
        ["Setujui hasilnya", "Baru setelah ini perubahannya masuk ke aplikasi."],
      ],
      end: "Anda baru saja mengirim request, menyetujui rencananya, dan menyetujui hasilnya. Request sungguhan caranya persis sama.",
    },
    project: {
      name: "Membuat project baru", about: "Dari ide aplikasi sampai request pertamanya terkirim.",
      lead: "Layar akan menuntun Anda membuat satu aplikasi baru, dari menulis idenya sampai mengirim request pertama. Ikuti saja yang disorot.",
      steps: [
        ["Buka menu {nav.projects}", "Semua aplikasi yang dikerjakan AI ada di sini."],
        ["Tekan {projects.new}", "Satu project untuk satu aplikasi."],
        ["Beri nama", "Nama ini yang nanti dilihat semua anggota project."],
        ["Ceritakan aplikasinya", "Tulis untuk siapa aplikasinya dan apa saja yang bisa dilakukan di dalamnya."],
        ["Tekan {newProject.create}", "AI langsung menyusun rencananya. Belum ada kode yang ditulis."],
        ["AI menyusun rencana aplikasi", "Aslinya bisa lebih lama dan halamannya boleh ditutup. Di latihan ini dipercepat."],
        ["Buka rencananya", "Rencananya sudah jadi dan menunggu keputusan Anda. Tekan nama project-nya."],
        ["Baca rencananya", "Ada halaman apa saja, dan request apa saja yang akan membangunnya secara berurutan."],
        ["Setujui rencananya", "Kalau belum cocok, tombol di sebelahnya untuk meminta perubahan."],
        ["Tekan {product.toRequests}", "Rencananya sudah disetujui. Sekarang tinggal mengirim request-nya satu per satu."],
        ["Tekan {product.send}", "Mulai dari yang paling atas. Tidak ada yang mulai sendiri."],
        ["Tekan {req.continue}", "Isinya sudah ditulis dari rencana. Anda boleh mengubahnya dulu."],
        ["Tekan {req.send}", "Setelah ini AI mulai membangun bagian pertama aplikasinya."],
      ],
      end: "Anda baru saja membuat project, menyetujui rencananya, dan mengirim request pertamanya. Request berikutnya dikirim dari halaman project yang sama.",
    },
    security: {
      name: "Mengecek keamanan", about: "Dari memulai pengecekan sampai temuannya diperbaiki.",
      lead: "Layar akan menuntun Anda mengecek keamanan satu aplikasi dan meminta perbaikannya. Ikuti saja yang disorot.",
      steps: [
        ["Buka menu {nav.security}", "Di sini Anda mencari celah keamanan di sebuah aplikasi."],
        ["Tekan {checks.start}", "Bisa untuk project yang sudah ada, repository GitHub, atau folder."],
        ["Isi yang mau dicek", "Tulis nama project-nya, alamat GitHub-nya, atau lokasi foldernya."],
        ["Tekan {checks.new.go}", "Pengecekan hanya membaca. Kode aslinya tidak diubah."],
        ["Kodenya sedang dicek", "Dicari sandi yang tertulis di kode, celah di kode, dan library yang bermasalah. Di latihan ini dipercepat."],
        ["Tekan {checks.seeResult}", "Pengecekan selesai dan laporannya sudah ada."],
        ["Baca temuannya", "Yang paling berbahaya ada di atas, lengkap dengan akibatnya kalau dibiarkan."],
        ["Pilih yang mau diperbaiki", "Yang penting sudah dicentang. Hilangkan centangnya kalau belum mau diperbaiki."],
        ["Tekan {checks.fixSelected}", "Semua yang dicentang jadi satu request."],
        ["Tekan {checks.ask.go}", "AI menyusun rencana perbaikannya, dan belum mengubah apa pun."],
        ["Sekarang jadi request biasa", "Setelah ini sama seperti request lain: Anda membaca rencananya, lalu menyetujui hasilnya."],
      ],
      end: "Anda baru saja mengecek keamanan, membaca temuannya, dan meminta perbaikannya. Pengecekan sungguhan caranya persis sama.",
    },
  },
  en: {
    request: {
      name: "Ask for a change", about: "From writing what you need to approving the result.",
      lead: "The screen guides you through asking for one change, from writing it to the end. Follow what is highlighted.",
      steps: [
        ["Press {bar.new}", "This is where you ask the AI for a change."],
        ["Write what you need", "Use everyday words: what to change, on which page, and what you expect to get."],
        ["Press {req.continue}", "Nothing is sent yet. You check it first."],
        ["Check it first", "Make sure the project and the title are right. It also says who decides."],
        ["Press {req.send}", "From here the AI starts by itself."],
        ["The AI writes a plan", "For real this can take longer, and you can close the page. This training speeds it up."],
        ["Read the plan", "What will be built, how the result is checked, and what is not included."],
        ["Approve the plan", "If it is not right yet, the button beside it asks for changes."],
        ["The AI builds and checks", "The code is written, tested, and checked again by another agent. Wait a moment."],
        ["Try the result", "In a real request this button opens a copy of the app for you to try. The app itself has not changed yet."],
        ["If it is not right yet", "Press this and write what is wrong, and the AI fixes it. This time the result is right, so go on."],
        ["Approve the result", "Only after this does the change go into the app."],
      ],
      end: "You sent a request, approved its plan and approved its result. A real request works exactly the same way.",
    },
    project: {
      name: "Create a new project", about: "From an idea for an app to sending its first request.",
      lead: "The screen guides you through creating a new app, from writing the idea to sending its first request. Follow what is highlighted.",
      steps: [
        ["Open {nav.projects}", "Every app the AI works on is here."],
        ["Press {projects.new}", "One project for one app."],
        ["Give it a name", "Every member of the project sees this name."],
        ["Describe the app", "Write who the app is for and what they can do in it."],
        ["Press {newProject.create}", "The AI writes its plan right away. No code is written yet."],
        ["The AI plans the app", "For real this can take longer, and you can close the page. This training speeds it up."],
        ["Open the plan", "The plan is ready and waits for your decision. Press the name of the project."],
        ["Read the plan", "Which pages there are, and which requests build them, in order."],
        ["Approve the plan", "If it is not right yet, the button beside it asks for changes."],
        ["Press {product.toRequests}", "The plan is approved. Now its requests are sent one by one."],
        ["Press {product.send}", "Start with the first one. Nothing starts by itself."],
        ["Press {req.continue}", "The text comes from the plan. You can change it first."],
        ["Press {req.send}", "From here the AI starts building the first part of the app."],
      ],
      end: "You created a project, approved its plan and sent its first request. The next requests are sent from the same project page.",
    },
    security: {
      name: "Check security", about: "From starting a check to having its findings fixed.",
      lead: "The screen guides you through checking the security of one app and asking for the fixes. Follow what is highlighted.",
      steps: [
        ["Open {nav.security}", "This is where you look for weaknesses in an app."],
        ["Press {checks.start}", "For a project that is already there, a GitHub repository or a folder."],
        ["Enter what to check", "Write the name of the project, its GitHub address or the folder's location."],
        ["Press {checks.new.go}", "A check only reads. The code itself is not changed."],
        ["The code is being checked", "For passwords written in the code, weaknesses in the code, and libraries with known problems. This training speeds it up."],
        ["Press {checks.seeResult}", "The check is done and its report is ready."],
        ["Read the findings", "The most dangerous ones come first, each with what happens if it is left as it is."],
        ["Choose what to fix", "The important ones are already ticked. Untick what you do not want fixed yet."],
        ["Press {checks.fixSelected}", "Everything that is ticked becomes one request."],
        ["Press {checks.ask.go}", "The AI plans the fix and changes nothing yet."],
        ["Now it is an ordinary request", "From here it goes like any other: you read its plan, then approve the result."],
      ],
      end: "You checked security, read the findings and asked for the fixes. A real check works exactly the same way.",
    },
  },
};

export const TOUR_WORDS: Record<Lang, {
  tab: string; lead: string; start: string; go: string; again: string; done: string; steps: string; at: string;
  title: string; note: string; later: string; begin: string; over: string; resume: string;
  step: string; exit: string; fill: string; next: string; waiting: string; stuck: string;
  endTitle: string; endNote: string; repeat: string; finish: string;
}> = {
  id: {
    tab: "Latihan", lead: "Layar menuntun Anda langkah demi langkah dengan project contoh. AI tidak benar-benar bekerja dan tidak ada yang tersimpan.",
    start: "Mulai latihan", go: "Lanjutkan", again: "Ulangi", done: "Sudah selesai", steps: "{n} langkah", at: "Terakhir di langkah {n} dari {total}",
    title: "Latihan: {name}", note: "Ini latihan. Project-nya contoh, AI tidak benar-benar bekerja, dan tidak ada yang tersimpan.", later: "Nanti saja", begin: "Mulai", over: "Mulai dari awal", resume: "Lanjut dari langkah {n}",
    step: "Latihan, langkah {n} dari {total}", exit: "Keluar dari latihan", fill: "Isikan contohnya", next: "Langkah berikutnya", waiting: "Tunggu sebentar", stuck: "Layarnya sedang disiapkan.",
    endTitle: "Selesai, Anda sudah bisa", endNote: "Lupa caranya? Buka Bantuan dan ulangi latihan ini kapan saja.", repeat: "Ulangi latihan", finish: "Selesai",
  },
  en: {
    tab: "Training", lead: "The screen guides you step by step with an example project. No AI works for real and nothing is saved.",
    start: "Start training", go: "Continue", again: "Repeat", done: "Finished", steps: "{n} steps", at: "Last at step {n} of {total}",
    title: "Training: {name}", note: "This is a training. The project is an example, no AI works for real, and nothing is saved.", later: "Not now", begin: "Start", over: "Start over", resume: "Go on from step {n}",
    step: "Training, step {n} of {total}", exit: "Leave the training", fill: "Fill in the example", next: "Next step", waiting: "Wait a moment", stuck: "The screen is getting ready.",
    endTitle: "Done, you know how it works", endNote: "Forgot a step? Open Help and repeat this training at any time.", repeat: "Repeat the training", finish: "Finish",
  },
};
/** `{n}` and the like filled in. */
export const filled = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all));
