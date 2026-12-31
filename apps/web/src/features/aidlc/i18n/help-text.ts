import type { Lang } from "./core";

/**
 * What Help says (PRD 12 "Help v2", made complete for a lay reader: Alvien, 31 Dec 2026): the guides, the questions and
 * the words. Apart from en.ts and id.ts because only an open Help reads it: it loads with the panel, not with every
 * page's dictionary. `{bar.new}` is a text of the catalog, so a button is always named as the screen names it; `{@Builder}`
 * is an agent's display name, `{app}` the product.
 */
export interface GuideText { name: string; who?: string; steps: readonly (readonly [name: string, text: string])[]; note?: string }
export type GuideKey = "start" | "request" | "watch" | "decide" | "paused" | "project" | "plan" | "people" | "live" | "github" | "security" | "stop";

export const GUIDES: Record<Lang, Record<GuideKey, GuideText>> = {
  en: {
    start: {
      name: "Get to know {app}",
      steps: [
        ["You ask, the AI does the work", "Write the change you want in everyday words. A team of AI agents plans it, writes the code and tests it."],
        ["You decide", "The AI stops and asks at the important moments. Nothing goes into the app until a person approves it."],
        ["See what waits for you", "Open {nav.home} or {nav.decisions}. The number beside {nav.decisions} says how many wait."],
        ["Follow it whenever you like", "Open a request to see which step it is at. You can close the page; the AI keeps working."],
      ],
    },
    request: {
      name: "Ask for a change",
      who: "Product Owners, Admins, and Members who are allowed to.",
      steps: [
        ["Press {bar.new}", "The button is at the top of the page. Choose the project first if you have more than one."],
        ["Say what you need", "Write what you want changed, on which page, and what you expect to get. You can add a picture or a document."],
        ["Check it before it goes", "Press {req.continue}. You see how the request was read, who decides, and when it starts."],
        ["Press {req.send}", "The AI starts by itself. If the same part of the app is being worked on, the request waits for its turn."],
        ["Answer if the AI asks", "Its question appears in {nav.decisions}. The work goes on after your answer."],
      ],
      note: "Send one change per request. A clear request is easier to get right.",
    },
    watch: {
      name: "Follow the AI's work",
      steps: [
        ["Open the request", "Choose it in {nav.requests}. {run.flow} shows every step, and the highlighted one runs now."],
        ["Press {home4.seeWork}", "You see the files the agent opens, the code it changes and the commands it runs."],
        ["Try the office", "Press {office.open} to see the agents at work in a 3D office."],
        ["Read back what happened", "{run.activity} lists what happened, and {run.files} holds the documents and the proof."],
      ],
    },
    decide: {
      name: "Approve the AI's work or send it back",
      who: "The person who sent the request, a Product Owner or an Admin. The first decision counts.",
      steps: [
        ["Open what waits for you", "Open {nav.decisions}, then choose one."],
        ["Read the summary", "At a plan approval, check what will be built. At a final approval, check what changed."],
        ["Try the result", "If the card has {g2.try}, open it and use the app as a visitor would. It is a copy, so the real app is safe."],
        ["Approve if it is right", "Press {choice.g1.approve} or {choice.g2.approve}. The work goes on to the next step."],
        ["Send it back if it is not", "Press {choice.g1.change} or {choice.g2.rework}, then write what is wrong and on which page. The AI works on it again."],
      ],
      note: "Not sure yet? Leave it. The request waits, and nothing goes into the app until it is approved.",
    },
    paused: {
      name: "When a request is paused",
      who: "The person who sent the request, a Product Owner or an Admin.",
      steps: [
        ["Open the request", "Its card says why it stopped and what you can do."],
        ["Choose how it goes on", "{choice.parked.resume} does the step again. {choice.parked.replan} starts from a new plan. {choice.parked.close} ends it."],
        ["Closed it by mistake?", "Open the request, then choose {reopen.menu} in the menu with three dots. The earlier work is still there."],
      ],
      note: "The card only offers the choices that fit the reason it stopped.",
    },
    project: {
      name: "Make a new project",
      who: "Admins, and people an Admin allowed to make projects.",
      steps: [
        ["Open {nav.projects}", "Press {projects.new}."],
        ["Choose where it starts", "Choose {newProject.app} to start from nothing, or {newProject.code} if the code is on GitHub or in a folder."],
        ["Tell us about it", "For a new app, say who uses it and what they do in it. For code you have, enter its GitHub address or folder."],
        ["Press {newProject.create}", "For a new app the AI writes a plan first. With code you have, you can send requests once the project is ready."],
      ],
      note: "A project is one app. Make another project for another app.",
    },
    plan: {
      name: "Plan an app before it is built",
      steps: [
        ["Start the plan", "A new app gets a plan by itself. For a project you have, open {nav.plans} and press {plans.new}."],
        ["Read the plan", "It says what the app is for, shows pictures of its screens, and lists the requests that build it."],
        ["Approve it or ask for changes", "No code is written while the plan is made, so this is a good time to change your mind."],
        ["Send the requests one by one", "Open the project. Under {product.requests}, press {product.send} on the one you want to start."],
      ],
    },
    people: {
      name: "Invite people and give them a role",
      who: "Admins invite people. Product Owners and Admins add them to a project.",
      steps: [
        ["Invite the person", "Open {nav.people} and press {admin.people.invite}. They choose their own password through a link in their email."],
        ["Add them to a project", "Open the project, choose {tab.members}, then press {members.add}."],
        ["Choose their role", "A Product Owner decides every request and manages the project. A Member sends requests and follows them."],
        ["Set what a Member may do", "You decide whether they may send requests, and whether they may approve their own."],
      ],
      note: "The link in the email works for 72 hours.",
    },
    live: {
      name: "Release a change, or take it back",
      who: "The person who sent the request, a Product Owner or an Admin.",
      steps: [
        ["Try it on the test server", "After the final approval the change runs on a test server first. Your users don't see it yet."],
        ["Decide on the release", "Press {choice.g3.release} when it is ready for everyone, or {choice.g3.hold} if it is not."],
        ["The new version is checked", "If it does not work well, the app goes back to the old version on its own."],
        ["Take it back if you need to", "Open the request, press {rollback.button} and write why. The version before it is put back."],
      ],
      note: "Only a project that is set up for releases has these steps. In other projects a request ends when its change is in the app's code.",
    },
    github: {
      name: "Send the result to GitHub",
      who: "Product Owners and Admins.",
      steps: [
        ["Open the finished request", "After the final approval its page asks what to do with the change."],
        ["Choose {push.push} or {push.hold}", "{push.push} sends it to GitHub now. {push.hold} keeps it here."],
        ["Wait for the answer", "It appears on the same page. If sending failed, the reason is there too, with a button to try again."],
      ],
      note: "A change you hold goes along with the next one that is sent.",
    },
    security: {
      name: "Check security and fix what is found",
      steps: [
        ["Choose the code", "Open {nav.security}, press {checks.start}, then enter a project, a GitHub address or a folder."],
        ["Start the check", "Press {checks.new.go}. Everything is checked at once, and your code is only read."],
        ["Read the report", "Each finding says where it is, what could happen and how to fix it."],
        ["Tick what to fix", "Then press {checks.fixSelected}. The findings you ticked become one request."],
        ["Approve the plan", "The {@Builder} fixes the code. The {@QA} checks the result, and so does the {@Security} if the project has that role turned on."],
        ["The running app is tested too", "If the project has a test server, known attacks are tried there, never on the live app. The request says so when this could not be checked."],
        ["Approve the result", "Look at the code before and after. Only then does the change go into the app."],
      ],
      note: "Revoke and replace a leaked secret yourself, at the service it belongs to. The AI can only move it out of the code; the old value stays in the history.",
    },
    stop: {
      name: "Stop the AI",
      who: "One request: the person who sent it, a Product Owner or an Admin. A whole project: a Product Owner or an Admin.",
      steps: [
        ["Stop one request", "Open the request and press {stop.menu}. The AI stops within seconds."],
        ["Stop a whole project", "Press {side.kill.stop} in the sidebar, choose the project, write why, then drag the slider."],
        ["Turn it on again", "Press {side.kill.turnOn} in the same place. Requests that waited go on by themselves."],
      ],
      note: "Finished work is kept. A step the AI was in the middle of starts again from its beginning.",
    },
  },
  id: {
    start: {
      name: "Mengenal {app}",
      steps: [
        ["Anda meminta, AI mengerjakan", "Tulis perubahan yang Anda mau dengan bahasa sehari-hari. Tim agent AI yang merencanakan, menulis kode, dan mengetesnya."],
        ["Anda yang memutuskan", "AI berhenti dan bertanya di saat yang penting. Tidak ada yang masuk ke aplikasi sebelum disetujui orang."],
        ["Lihat yang menunggu Anda", "Buka {nav.home} atau {nav.decisions}. Angka di samping {nav.decisions} menunjukkan berapa yang menunggu."],
        ["Ikuti kapan saja", "Buka sebuah request untuk melihat sudah sampai langkah mana. Halamannya boleh ditutup, AI tetap bekerja."],
      ],
    },
    request: {
      name: "Meminta perubahan",
      who: "Product Owner, Admin, dan Member yang diizinkan.",
      steps: [
        ["Tekan {bar.new}", "Tombolnya ada di bagian atas halaman. Kalau project Anda lebih dari satu, pilih project-nya dulu."],
        ["Tulis kebutuhan Anda", "Tulis apa yang ingin diubah, di halaman mana, dan hasil yang Anda harapkan. Gambar atau dokumen boleh dilampirkan."],
        ["Periksa dulu", "Tekan {req.continue}. Anda melihat bagaimana request dibaca, siapa yang memutuskan, dan kapan mulainya."],
        ["Tekan {req.send}", "AI mulai sendiri. Kalau bagian aplikasi yang sama sedang dikerjakan, request menunggu giliran."],
        ["Jawab kalau AI bertanya", "Pertanyaannya muncul di {nav.decisions}. Pekerjaan lanjut setelah Anda menjawab."],
      ],
      note: "Kirim satu perubahan untuk satu request. Request yang jelas lebih mudah dikerjakan dengan benar.",
    },
    watch: {
      name: "Mengikuti pekerjaan AI",
      steps: [
        ["Buka request-nya", "Pilih di menu {nav.requests}. {run.flow} menunjukkan semua langkah, dan yang disorot sedang berjalan."],
        ["Tekan {home4.seeWork}", "Anda melihat file yang dibuka agent, kode yang diubahnya, dan perintah yang dijalankannya."],
        ["Lihat kantornya", "Tekan {office.open} untuk melihat para agent bekerja di kantor 3D."],
        ["Baca lagi yang sudah terjadi", "{run.activity} berisi semua kejadiannya, dan {run.files} berisi dokumen serta buktinya."],
      ],
    },
    decide: {
      name: "Menyetujui atau mengembalikan hasil kerja AI",
      who: "Pengirim request, Product Owner, atau Admin. Keputusan pertama yang berlaku.",
      steps: [
        ["Buka yang menunggu Anda", "Buka {nav.decisions}, lalu pilih salah satu."],
        ["Baca ringkasannya", "Di persetujuan rencana, periksa apa yang akan dibangun. Di persetujuan akhir, periksa apa yang berubah."],
        ["Coba hasilnya", "Kalau di kartunya ada {g2.try}, buka dan pakai aplikasinya seperti pengguna biasa. Itu salinan, jadi aplikasi aslinya aman."],
        ["Setujui kalau sudah sesuai", "Tekan {choice.g1.approve} atau {choice.g2.approve}. Pekerjaan lanjut ke langkah berikutnya."],
        ["Kembalikan kalau belum", "Tekan {choice.g1.change} atau {choice.g2.rework}, lalu tulis apa yang salah dan di halaman mana. AI mengerjakannya lagi."],
      ],
      note: "Masih ragu? Biarkan dulu. Request menunggu, dan tidak ada yang masuk ke aplikasi sebelum disetujui.",
    },
    paused: {
      name: "Kalau request diparkir",
      who: "Pengirim request, Product Owner, atau Admin.",
      steps: [
        ["Buka request-nya", "Kartunya menjelaskan kenapa berhenti dan apa yang bisa Anda lakukan."],
        ["Pilih kelanjutannya", "{choice.parked.resume} mengulang langkahnya. {choice.parked.replan} memulai dari rencana baru. {choice.parked.close} mengakhirinya."],
        ["Terlanjur ditutup?", "Buka request-nya, lalu pilih {reopen.menu} di menu titik tiga. Pekerjaan sebelumnya masih ada."],
      ],
      note: "Kartunya hanya menampilkan pilihan yang cocok dengan sebab berhentinya.",
    },
    project: {
      name: "Membuat project baru",
      who: "Admin, dan orang yang diizinkan Admin membuat project.",
      steps: [
        ["Buka menu {nav.projects}", "Tekan {projects.new}."],
        ["Pilih mulai dari mana", "Pilih {newProject.app} untuk mulai dari nol, atau {newProject.code} kalau kodenya ada di GitHub atau di folder."],
        ["Ceritakan aplikasinya", "Untuk aplikasi baru, tulis siapa pemakainya dan apa yang mereka kerjakan di sana. Untuk kode yang sudah ada, isi alamat GitHub atau foldernya."],
        ["Tekan {newProject.create}", "Untuk aplikasi baru, AI menyusun rencananya dulu. Untuk kode yang sudah ada, request bisa dikirim begitu project siap."],
      ],
      note: "Satu project untuk satu aplikasi. Buat project lain untuk aplikasi lain.",
    },
    plan: {
      name: "Merencanakan aplikasi sebelum dibangun",
      steps: [
        ["Mulai rencananya", "Aplikasi baru otomatis dibuatkan rencana. Untuk project yang sudah ada, buka {nav.plans} lalu tekan {plans.new}."],
        ["Baca rencananya", "Isinya kegunaan aplikasi, gambar layarnya, dan daftar request untuk membangunnya."],
        ["Setujui atau minta perubahan", "Belum ada kode yang ditulis selama rencana disusun, jadi ini saat yang tepat untuk berubah pikiran."],
        ["Kirim request-nya satu per satu", "Buka project-nya. Di {product.requests}, tekan {product.send} pada request yang ingin dimulai."],
      ],
    },
    people: {
      name: "Mengundang orang dan memberi peran",
      who: "Admin yang mengundang. Product Owner dan Admin yang memasukkannya ke project.",
      steps: [
        ["Undang orangnya", "Buka {nav.people} lalu tekan {admin.people.invite}. Ia memilih password sendiri lewat tautan di emailnya."],
        ["Masukkan ke project", "Buka project-nya, pilih {tab.members}, lalu tekan {members.add}."],
        ["Pilih perannya", "Product Owner memutuskan semua request dan mengatur project. Member mengirim request dan mengikutinya."],
        ["Atur izin Member", "Anda menentukan apakah ia boleh mengirim request, dan apakah boleh menyetujui request miliknya sendiri."],
      ],
      note: "Tautan di email berlaku 72 jam.",
    },
    live: {
      name: "Merilis perubahan atau membatalkannya",
      who: "Pengirim request, Product Owner, atau Admin.",
      steps: [
        ["Coba di server uji", "Setelah persetujuan akhir, perubahannya jalan di server uji dulu. Pengguna Anda belum melihatnya."],
        ["Putuskan rilisnya", "Tekan {choice.g3.release} kalau sudah siap untuk semua orang, atau {choice.g3.hold} kalau belum."],
        ["Versi barunya dicek", "Kalau tidak berjalan baik, aplikasi kembali ke versi lama dengan sendirinya."],
        ["Batalkan kalau perlu", "Buka request-nya, tekan {rollback.button}, lalu tulis alasannya. Versi sebelumnya dipasang lagi."],
      ],
      note: "Langkah ini hanya ada di project yang sudah diatur untuk rilis. Di project lain, request selesai begitu perubahannya masuk ke kode aplikasi.",
    },
    github: {
      name: "Mengirim hasilnya ke GitHub",
      who: "Product Owner dan Admin.",
      steps: [
        ["Buka request yang selesai", "Setelah persetujuan akhir, halamannya menanyakan apa yang dilakukan dengan perubahannya."],
        ["Pilih {push.push} atau {push.hold}", "{push.push} mengirimnya ke GitHub sekarang. {push.hold} menyimpannya dulu di sini."],
        ["Tunggu kabarnya", "Hasilnya muncul di halaman yang sama. Kalau gagal, alasannya ada di sana beserta tombol untuk mengirim lagi."],
      ],
      note: "Perubahan yang ditahan ikut terkirim bersama perubahan berikutnya yang dikirim.",
    },
    security: {
      name: "Mengecek keamanan dan memperbaikinya",
      steps: [
        ["Pilih kodenya", "Buka {nav.security}, tekan {checks.start}, lalu isi project, alamat GitHub, atau folder."],
        ["Mulai pengecekan", "Tekan {checks.new.go}. Semuanya dicek sekaligus, dan kode Anda hanya dibaca."],
        ["Baca laporannya", "Tiap temuan menyebut letaknya, akibatnya, dan cara memperbaikinya."],
        ["Centang yang ingin diperbaiki", "Lalu tekan {checks.fixSelected}. Temuan yang dicentang menjadi satu request."],
        ["Setujui rencananya", "{@Builder} memperbaiki kodenya. {@QA} memeriksa hasilnya, begitu juga {@Security} bila perannya dinyalakan di project itu."],
        ["Aplikasi yang menyala juga diuji", "Kalau project punya server uji, serangan yang umum dicoba di sana, tidak pernah di aplikasi live. Kalau tidak bisa dicek, request-nya menyebutkannya."],
        ["Setujui hasilnya", "Lihat kode sebelum dan sesudahnya. Baru sesudah itu perubahannya masuk ke aplikasi."],
      ],
      note: "Rahasia yang bocor harus Anda cabut dan ganti sendiri di layanan asalnya. AI hanya bisa memindahkannya keluar dari kode; nilai lamanya masih ada di riwayat.",
    },
    stop: {
      name: "Menghentikan AI",
      who: "Satu request: pengirimnya, Product Owner, atau Admin. Satu project penuh: Product Owner atau Admin.",
      steps: [
        ["Hentikan satu request", "Buka request-nya, lalu tekan {stop.menu}. AI berhenti dalam hitungan detik."],
        ["Hentikan satu project penuh", "Tekan {side.kill.stop} di sidebar, pilih project-nya, tulis alasannya, lalu geser tombolnya."],
        ["Nyalakan lagi", "Tekan {side.kill.turnOn} di tempat yang sama. Request yang tadi menunggu lanjut sendiri."],
      ],
      note: "Pekerjaan yang sudah selesai tetap ada. Langkah yang sedang dikerjakan AI diulang dari awal.",
    },
  },
};

export type QuestionKey =
  | "home.needs" | "home.running" | "decisions.waiting" | "decision.deciding" | "decision.notSure" | "decision.after"
  | "requests.states" | "requests.queue" | "request.now" | "request.log" | "request.long" | "plans.what" | "plans.after"
  | "security.what" | "security.fix" | "security.clean" | "projects.what" | "projects.who" | "project.here" | "project.parts" | "project.blocked"
  | "people.roles" | "people.mail" | "insights.what" | "insights.cost" | "audit.what" | "audit.find" | "settings.when" | "settings.agents"
  | "often.code" | "often.change" | "often.several" | "often.close" | "often.wrong" | "often.safe" | "often.paused" | "often.undo" | "often.cost" | "often.who";

/** Each question with its answer: two or three short sentences. */
export const QUESTIONS: Record<Lang, Record<QuestionKey, readonly [question: string, answer: string]>> = {
  en: {
    "home.needs": ["What needs me now?", "Decisions waiting for you are at the top. Open one to decide it; the number beside {nav.decisions} says how many wait."],
    "home.running": ["What is the AI working on?", "Running requests show their step and who works on it. Press {home4.seeWork} to watch the agent."],
    "decisions.waiting": ["What is waiting for me?", "Everything only a person can decide: plans, results, releases and the AI's questions. Open one to see the work and decide it there."],
    "decision.deciding": ["What am I deciding here?", "Whether the AI's work may go on. At a plan approval you check the plan; at a final approval, the finished, tested change."],
    "decision.notSure": ["What if I'm not sure?", "Send it back with a note that says what you want changed. The AI works on it again, and nothing goes into the app until it is approved."],
    "decision.after": ["What happens after I approve?", "After a plan approval the AI builds. After a final approval the change goes into the app's code; users get it once it is released."],
    "requests.states": ["What do the states mean?", "Running means the AI is working on it. Waiting means a person has to decide, and Paused means it stopped until a person looks at it."],
    "requests.queue": ["Why hasn't my request started?", "Another request is changing the same part of the app. Yours starts by itself after that one, so you don't have to do anything."],
    "request.now": ["What is happening now?", "{run.flow} shows each step, and the highlighted one runs now. Press {flow.seeWork} to watch the agent on that step."],
    "request.log": ["Where is everything that happened?", "{run.activity} lists what matters to a person, oldest first. You can also open every step the system took."],
    "request.long": ["How long will it take?", "It depends on the size of the change and on how fast the decisions are made. The cards at the top show how long it has run."],
    "plans.what": ["What is a plan?", "A plan says what an app is for, how it looks and which requests build it, in order. No code is written while it is made."],
    "plans.after": ["What happens after I approve a plan?", "Its list of requests opens on the project's page. You send them one by one; nothing starts by itself."],
    "security.what": ["What does a security check do?", "It looks for weak spots in the code, leaked secrets and risky libraries, and sets false alarms aside. It only reads: your code is not changed."],
    "security.fix": ["Who fixes a finding?", "The {@Builder} fixes the code. The {@Security} only checks. Tick the findings and press {checks.fixSelected} to start."],
    "security.clean": ["No findings: is my code safe?", "Not for certain. The check found nothing it knows. Look at the parts not checked too, and check again after big changes."],
    "projects.what": ["What is a project?", "A project is one app the AI works on, with its own people and rules. Every request belongs to a project."],
    "projects.who": ["Who is in a project?", "Product Owners decide and manage it, Members send requests. An Admin can help in every project."],
    "project.here": ["What can I do here?", "See the project's requests, its people and the parts of its app. A Product Owner or an Admin can also change its settings."],
    "project.parts": ["What is a part of the app?", "Parts divide an app, such as its front page and its reports. Requests for different parts can be worked on at the same time."],
    "project.blocked": ["Why can't I send a request?", "The project may still be getting ready, or you may not be allowed to yet. Point at {bar.new} to read the reason."],
    "people.roles": ["How do the roles differ?", "An Admin looks after every project and its people. A Product Owner decides in their own project, and a Member sends requests."],
    "people.mail": ["The invitation didn't arrive. What now?", "Look in the spam folder first and check the address. The link works for 72 hours; after that, ask an Admin."],
    "insights.what": ["What does this page show?", "Whether the AI helps: how much work gets done, how long it takes and what it costs. Choose one project or all of them."],
    "insights.cost": ["Where do the costs come from?", "From the AI's use at every step of a request. Open a request to see what it has spent."],
    "audit.what": ["What is recorded here?", "Every decision a person made about the AI's work: who, when and why. Nobody can change the record."],
    "audit.find": ["How do I find one decision?", "Search by the request's title, its number or a person's name. Filters narrow the list further."],
    "settings.when": ["When does a change here count?", "For new requests. A request that is already running keeps the rules it started with."],
    "settings.agents": ["Can I turn an agent off?", "Some of them, under {admin.settings.tab.agents}. The {@Planner}, the {@Builder} and the {@QA} are always on."],
    "often.code": ["Do I need to know how to code?", "No. Write what you need in everyday words. Every decision has a summary you can read without opening any code."],
    "often.change": ["How do I ask for a change?", "Press {bar.new} and describe it in your own words. The AI works on it and asks you when a decision is needed."],
    "often.several": ["Can I send several requests at once?", "Yes. Requests for different parts of the app run side by side. For the same part they wait and start by themselves."],
    "often.close": ["Do I have to keep this page open?", "No. The AI goes on working when you close it. What waits for you is in {nav.decisions} when you come back."],
    "often.wrong": ["What if the result is not what I wanted?", "At the final approval, press {choice.g2.rework} and say what is wrong. If it is already in the app, send a new request."],
    "often.safe": ["Can the AI break my app?", "It works in a copy of the code. A change goes into the app only after the checks, and after a person approves it."],
    "often.paused": ["Why is my request paused?", "It needs a person: the checks could not decide, something got in the way, or someone stopped it. Open it to see why."],
    "often.undo": ["How do I undo a release?", "Open the request and press {rollback.button}. If a release breaks by itself, the app goes back to the old version on its own."],
    "often.cost": ["What does the AI cost, and who stops it?", "Each request shows its cost so far; cost alone never stops it. Its sender, a Product Owner or an Admin can stop it."],
    "often.who": ["Who can decide what?", "The person who sent a request decides its approvals. The project's Product Owners and Admins can too; the first decision counts."],
  },
  id: {
    "home.needs": ["Apa yang perlu saya kerjakan sekarang?", "Keputusan yang menunggu Anda ada di paling atas. Buka satu untuk memutuskannya; angka di samping {nav.decisions} menunjukkan sisanya."],
    "home.running": ["AI sedang mengerjakan apa?", "Request yang berjalan menunjukkan langkahnya dan siapa yang mengerjakan. Tekan {home4.seeWork} untuk melihat agent bekerja."],
    "decisions.waiting": ["Apa yang menunggu saya?", "Semua yang hanya bisa diputuskan orang: rencana, hasil, rilis, dan pertanyaan AI. Buka satu untuk melihat dan memutuskannya."],
    "decision.deciding": ["Apa yang saya putuskan di sini?", "Apakah pekerjaan AI boleh lanjut. Di persetujuan rencana Anda memeriksa rencananya; di persetujuan akhir, perubahan yang selesai dan dites."],
    "decision.notSure": ["Bagaimana kalau saya ragu?", "Kembalikan dengan catatan apa yang ingin diubah, lalu AI mengerjakannya lagi. Tidak ada yang masuk ke aplikasi sebelum disetujui."],
    "decision.after": ["Apa yang terjadi setelah saya setuju?", "Setelah persetujuan rencana, AI membangun. Setelah persetujuan akhir, perubahan masuk ke kode aplikasi; pengguna menerimanya setelah dirilis."],
    "requests.states": ["Apa arti setiap status?", "Berjalan berarti AI sedang mengerjakannya. Menunggu berarti seseorang harus memutuskan. Diparkir berarti berhenti sampai ada orang yang melihatnya."],
    "requests.queue": ["Kenapa request saya belum mulai?", "Request lain sedang mengubah bagian aplikasi yang sama. Request Anda mulai sendiri sesudahnya, jadi tidak perlu melakukan apa-apa."],
    "request.now": ["Apa yang sedang terjadi?", "{run.flow} menunjukkan setiap langkah, dan yang disorot sedang berjalan. Tekan {flow.seeWork} untuk melihat agent di langkah itu."],
    "request.log": ["Di mana semua yang sudah terjadi?", "{run.activity} berisi kejadian yang penting, dari yang paling lama. Setiap langkah sistem juga bisa dibuka di sana."],
    "request.long": ["Berapa lama prosesnya?", "Tergantung besar perubahannya dan secepat apa keputusannya dibuat. Kartu di atas menunjukkan sudah berapa lama request berjalan."],
    "plans.what": ["Apa itu rencana?", "Rencana berisi kegunaan aplikasi, tampilannya, dan urutan request yang membangunnya. Belum ada kode yang ditulis selama rencana disusun."],
    "plans.after": ["Apa yang terjadi setelah rencana disetujui?", "Daftar request-nya terbuka di halaman project. Anda mengirimnya satu per satu; tidak ada yang mulai sendiri."],
    "security.what": ["Apa yang dilakukan pengecekan keamanan?", "Mencari celah di kode, rahasia yang bocor, dan library yang berisiko, lalu menyisihkan yang bukan masalah. Kode Anda hanya dibaca, tidak diubah."],
    "security.fix": ["Siapa yang memperbaiki temuannya?", "{@Builder} yang memperbaiki kodenya. {@Security} hanya memeriksa. Centang temuannya, lalu tekan {checks.fixSelected}."],
    "security.clean": ["Tidak ada temuan, apakah kodenya aman?", "Belum tentu. Artinya tidak ada masalah yang dikenal pengecekan ini. Lihat juga bagian yang tidak dicek, dan cek lagi sesudah perubahan besar."],
    "projects.what": ["Apa itu project?", "Project adalah satu aplikasi yang dikerjakan AI, dengan orang dan aturannya sendiri. Setiap request milik sebuah project."],
    "projects.who": ["Siapa saja yang ada di project?", "Product Owner memutuskan dan mengaturnya, Member mengirim request. Admin bisa membantu di semua project."],
    "project.here": ["Apa yang bisa saya lakukan di sini?", "Melihat request, anggota, dan bagian aplikasi project ini. Product Owner dan Admin juga bisa mengubah pengaturannya."],
    "project.parts": ["Apa itu bagian aplikasi?", "Bagian membagi aplikasi, misalnya halaman depan dan laporan. Request untuk bagian yang berbeda bisa dikerjakan bersamaan."],
    "project.blocked": ["Kenapa saya tidak bisa mengirim request?", "Mungkin project-nya masih disiapkan, atau Anda belum diizinkan. Arahkan ke {bar.new} untuk membaca alasannya."],
    "people.roles": ["Apa beda perannya?", "Admin mengurus semua project dan orangnya. Product Owner memutuskan di project-nya sendiri, dan Member mengirim request."],
    "people.mail": ["Undangannya tidak masuk, bagaimana?", "Cek folder spam dan alamat emailnya dulu. Tautannya berlaku 72 jam; kalau sudah lewat, hubungi Admin."],
    "insights.what": ["Apa isi halaman ini?", "Apakah AI membantu: berapa banyak yang selesai, berapa lama, dan berapa biayanya. Pilih satu project atau semuanya."],
    "insights.cost": ["Dari mana angka biayanya?", "Dari pemakaian AI di setiap langkah request. Buka sebuah request untuk melihat biaya yang sudah terpakai."],
    "audit.what": ["Apa yang tercatat di sini?", "Setiap keputusan orang atas kerja AI: siapa, kapan, dan kenapa. Catatannya tidak bisa diubah siapa pun."],
    "audit.find": ["Bagaimana mencari satu keputusan?", "Cari lewat judul request, nomornya, atau nama orangnya. Filter mempersempit daftarnya."],
    "settings.when": ["Kapan perubahan di sini berlaku?", "Untuk request baru. Request yang sedang berjalan tetap memakai aturan saat ia dimulai."],
    "settings.agents": ["Apakah agent bisa dimatikan?", "Sebagian bisa, di {admin.settings.tab.agents}. {@Planner}, {@Builder}, dan {@QA} selalu nyala."],
    "often.code": ["Apakah saya harus bisa menulis kode?", "Tidak. Tulis kebutuhan Anda dengan bahasa sehari-hari. Setiap keputusan punya ringkasan yang bisa dibaca tanpa membuka kode."],
    "often.change": ["Bagaimana cara meminta perubahan?", "Tekan {bar.new} dan tulis perubahannya dengan kata-kata sendiri. AI mengerjakannya dan bertanya saat perlu keputusan."],
    "often.several": ["Bisa mengirim beberapa request sekaligus?", "Bisa. Request untuk bagian aplikasi yang berbeda berjalan bersamaan. Untuk bagian yang sama, request menunggu lalu mulai sendiri."],
    "often.close": ["Apakah halaman ini harus tetap terbuka?", "Tidak. AI tetap bekerja walaupun halamannya ditutup. Yang menunggu Anda tampil di {nav.decisions} saat Anda kembali."],
    "often.wrong": ["Bagaimana kalau hasilnya tidak sesuai?", "Di persetujuan akhir, tekan {choice.g2.rework} dan tulis apa yang salah. Kalau sudah masuk ke aplikasi, kirim request baru."],
    "often.safe": ["Apakah AI bisa merusak aplikasi saya?", "AI bekerja di salinan kodenya. Perubahan baru masuk ke aplikasi setelah dicek dan disetujui orang."],
    "often.paused": ["Kenapa request saya diparkir?", "Request butuh orang: pengecekan tidak bisa memutuskan, ada yang menghalangi, atau ada yang menghentikannya. Buka untuk melihat sebabnya."],
    "often.undo": ["Bagaimana cara membatalkan rilis?", "Buka request-nya lalu tekan {rollback.button}. Kalau rilisnya bermasalah, aplikasi kembali ke versi lama dengan sendirinya."],
    "often.cost": ["Berapa biaya AI, dan siapa yang menghentikannya?", "Setiap request menunjukkan biayanya; biaya tidak menghentikannya. Pengirimnya, Product Owner, atau Admin bisa menghentikannya."],
    "often.who": ["Siapa boleh memutuskan apa?", "Orang yang mengirim request memutuskan persetujuannya. Product Owner dan Admin juga bisa; keputusan pertama yang berlaku."],
  },
};

export type WordKey = "project" | "request" | "agent" | "part" | "plan" | "repository" | "main" | "push" | "testServer" | "live" | "rollback" | "weakSpot" | "leakedSecret" | "riskyLibrary";
/** The words Help explains besides the approvals (`hword.*` in the catalog) and the agents: the plain word and what it means. */
export const WORDS: Record<Lang, Record<WordKey, readonly [word: string, meaning: string]>> = {
  en: {
    project: ["Project", "One app the AI works on, with its own people and rules."],
    request: ["Request", "One change you ask for: something new, a repair, or a different look."],
    agent: ["Agent", "An AI with one job, such as writing code or checking the result."],
    part: ["Part", "A piece of the app, such as its front page or its reports."],
    plan: ["Plan", "What will be built, written before any code."],
    repository: ["The code's home", "The folder that holds an app's code and its whole history."],
    main: ["Main code", "The version of the code everyone starts from. Only approved changes go in."],
    push: ["Send to GitHub", "Copies approved changes from here to GitHub."],
    testServer: ["Test server", "A place to try a change before users get it."],
    live: ["Live", "The version your users are using now."],
    rollback: ["Back to the old version", "Puts the version before this one back when a release goes wrong."],
    weakSpot: ["Weak spot in the code", "A part somebody could misuse, for example to read other people's data (SQL injection) or run a script in a visitor's page (XSS)."],
    leakedSecret: ["Leaked secret", "A password, token or API key written in the code or its history. Replace it at the service it belongs to."],
    riskyLibrary: ["Risky library", "Code by others that the app uses, with a publicly known weakness."],
  },
  id: {
    project: ["Project", "Satu aplikasi yang dikerjakan AI, dengan orang dan aturannya sendiri."],
    request: ["Request", "Satu perubahan yang Anda minta: fitur baru, perbaikan, atau tampilan yang berbeda."],
    agent: ["Agent", "AI dengan satu tugas, misalnya menulis kode atau memeriksa hasilnya."],
    part: ["Bagian", "Satu potongan aplikasi, misalnya halaman depan atau laporan."],
    plan: ["Rencana", "Apa yang akan dibangun, ditulis sebelum ada kode."],
    repository: ["Tempat kode", "Folder yang menyimpan kode aplikasi beserta seluruh riwayatnya."],
    main: ["Kode utama", "Versi kode yang menjadi acuan semua orang. Hanya perubahan yang disetujui yang masuk."],
    push: ["Kirim ke GitHub", "Menyalin perubahan yang sudah disetujui dari sini ke GitHub."],
    testServer: ["Server uji", "Tempat mencoba perubahan sebelum diterima pengguna."],
    live: ["Live", "Versi yang sedang dipakai pengguna Anda."],
    rollback: ["Kembali ke versi lama", "Memasang lagi versi sebelumnya saat sebuah rilis bermasalah."],
    weakSpot: ["Celah di kode", "Bagian kode yang bisa disalahgunakan orang, misalnya untuk membaca data orang lain (SQL injection) atau menjalankan skrip di halaman pengunjung (XSS)."],
    leakedSecret: ["Rahasia yang bocor", "Password, token, atau API key yang tertulis di kode atau riwayatnya. Ganti di layanan asalnya."],
    riskyLibrary: ["Library yang berisiko", "Kode buatan pihak lain yang dipakai aplikasi dan punya celah yang sudah dikenal umum."],
  },
};
