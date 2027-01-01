import { describe, expect, it } from "vitest";
import { asksKind, chosenKind, kindAfter, kindAnswered, kindsNamed, kindWanted } from "./build-words";
import { BUILD_NAMES, BUILD_WITH, isBuildWith, type BuildWith } from "./build-with";

const WEB = "A website people can put on the home screen of their phone";
const Q = { options: ["React Native", "Flutter", "Kotlin (Android only)", WEB] };
const table = <T,>(rows: Record<string, T>, f: (x: string) => T) => expect(Object.fromEntries(Object.keys(rows).map((x) => [x, f(x)]))).toEqual(rows);

describe("what a new app is built with", () => {
  it("a text names one by its own name only", () => {
    expect(["An app in React Native", "react-native", "FLUTTER please", "Kotlin, not Flutter", "a next.js site", "Our mobile app for a website", "nextjs"].map(kindsNamed))
      .toEqual([["mobile"], ["mobile"], ["flutter"], ["flutter", "kotlin"], ["web"], [], ["web"]]);
    for (const k of BUILD_WITH) expect([kindsNamed(BUILD_NAMES[k]), isBuildWith(k)]).toEqual([[k], true]);
    expect([isBuildWith("page"), isBuildWith(undefined)]).toEqual([false, false]);
  });
  it("an answer in either language chooses one, leaves it to New Order, or settles nothing", () => {
    table<BuildWith | null>({
      "React Native": "mobile", "Flutter": "flutter", "kotlin (android only)": "kotlin", "Kotlin aja": "kotlin", "pakai flutter aja": "flutter", "I prefer Kotlin.": "kotlin",
      [WEB]: "web", "Website saja": "web", "A website please": "web",
      "terserah": "mobile", "Terserah kamu": "mobile", "bebas": "mobile", "yang mana aja": "mobile", "You choose": "mobile", "up to you": "mobile", "I don't mind": "mobile", "whatever you like": "mobile",
      "jangan flutter, kotlin aja": "kotlin", "Kotlin, bukan Flutter": "kotlin", "Kotlin, tidak perlu iPhone": "kotlin", "Flutter, no iPhone needed": "flutter", "website aja, gak perlu flutter": "web", "Not Kotlin, a website": "web",
      "yang nomor 2": "flutter", "Pilih yang pertama": "mobile", "nomor satu": "mobile", "iya": "mobile", "sesuai saran kamu": "mobile", "saya gak ngerti, pilihkan saja": "mobile", "2": "flutter", "yang kedua": "flutter", "option 3": "kotlin", "the first one": "mobile", "yang terakhir aja": "web", "9": null,
      "ikut saran": "mobile", "the recommended one": "mobile", "ok": "mobile", "RN aja": "mobile", "fluter aja": "flutter", "react native ya kak": "mobile",
      "bedanya apa aja?": null, "yang mana aja yang bisa di iPhone?": null, "I don't have any experience with these, what is the difference?": null, "Is there any cost for these?": null, "apa bedanya flutter": null,
      "Jangan Flutter": null, "anything but Flutter": null, "terserah, asal jangan Flutter": null, "Flutter or Kotlin": null, "Flutter atau website": null, "bukan React Native": null, "What is Flutter?": null, "hmm": null, "besok saya kabari": null,
    }, (a) => kindAnswered(Q, a));
    expect([kindAnswered({ options: ["Flutter", "Cooking"] }, "Flutter"), kindAnswered({ options: ["Yes", "No"] }, "terserah")]).toEqual([null, null]);
    expect([asksKind(Q), asksKind({ options: ["Flutter", "Cooking"] })]).toEqual([true, false]);
    // Left to the AI, or agreed to: what it suggested.
    expect(["terserah", "ok"].map((a) => kindAnswered({ options: ["React Native", "Flutter"], suggested: 1 }, a))).toEqual(["flutter", "flutter"]);
    // The very option is chosen, whatever words stand in it.
    expect(kindAnswered({ options: ["Flutter (not for tablets)", "Kotlin"] }, "Flutter (not for tablets)")).toBe("flutter");
  });
  it("a request asks for one only in words that say what to build with", () => {
    table<BuildWith | null>({
      "A Flutter app for my shop": "flutter", "Aplikasi Android dengan Kotlin": "kotlin", "Bikin aplikasi HP pakai React Native": "mobile", "Make it with Expo.": "mobile", "Buat aplikasi Flutter untuk toko": "flutter", "A job board\nBuild it in Kotlin": "kotlin", "Pakai Flutter, jangan Kotlin": "flutter",
      "A quiz about Kotlin": null, "Kuis tentang Kotlin": null, "A website for our Flutter course": null, "An app for the trade expo": null, "Learn to code in Kotlin with friends": null, "An app for phones": null, "A website for my shop": null,
      "Landing page for our Flutter app": null, "Company profile untuk studio yang membuat aplikasi React Native": null, "Website untuk memasarkan aplikasi Flutter kami": null, "Website toko kue. Kami sudah punya aplikasi Flutter untuk kurir": null, "Sambungkan dengan aplikasi Flutter kami": null,
      "Website lowongan kerja IT. Pelamar bisa menyaring keahlian: Java, Python, Kotlin.": null, "Portofolio saya. Keahlian: Java, Swift, Flutter": null, "Bikinin app android buat kasir": null,
      "Aplikasi kasir untuk warung, pakai Flutter.": "flutter", "Bikinin aplikasi kasir pake kotlin dong": "kotlin", "Aplikasi Flutter, bukan website": "flutter", "Aplikasi absensi. Teknologi: Flutter": "flutter", "Catat hutang, bahasa Kotlin": "kotlin", "I want a Flutter app that tracks my runs, no website needed": "flutter",
      "An app in Flutter or in Kotlin": null, "Not with Flutter": null,
    }, kindWanted);
  });
  it("a later decision replaces the choice, however short, and nothing else does", () => {
    const after = (before?: BuildWith) => (words: string) => kindAfter(before, words) ?? null;
    table<BuildWith | null>({ "Ganti Flutter ke Kotlin": "kotlin", "Tolong ganti dari Flutter ke Kotlin": "kotlin", "Change Flutter to Kotlin": "kotlin", "Pakai Kotlin bukan Flutter": "kotlin", "Kotlin instead of Flutter": "kotlin", "Saya minta Kotlin": "kotlin", "React Native ya kak": "mobile", "Ini harusnya website": "web", "Ganti Flutter jadi website": "web",
      "Ganti teknologinya ke Kotlin": "kotlin", "Gak jadi Flutter, Kotlin aja": "kotlin", "We want Kotlin rather than Flutter": "kotlin", "Kalau pakai Kotlin gimana?": "flutter", "Tambahkan link ke website kami": "flutter", "Jangan ganti Flutter ke Kotlin": "flutter", "Make the Kotlin logo bigger": "flutter", "Jangan pakai Flutter": null, "I do not want it in Flutter": null, "Kotlin": "kotlin", "Ganti ke Kotlin": "kotlin", "Make it Kotlin after all": "kotlin", "Make it a website after all": "web", "Jadikan website saja": "web", "The button is too small": "flutter", "Add more questions about Kotlin": "flutter", "Jangan Kotlin": "flutter", "Link to our website": "flutter", "": "flutter" }, after("flutter"));
    table<BuildWith | null>({ "Jadikan website biru": "web", "Use Flutter": "flutter", "Tambah filter keahlian: Java, Python, Kotlin": "web", "Buat tampilannya bagus di HP": "web",
      "Saya maunya aplikasi HP yang bisa diinstall, bukan website": null, "Make it an app for phones instead": null, "Jadikan aplikasi Android": null, "Cukup satu halaman HTML sederhana, jangan pakai Next.js": null }, after("web"));
    // Nobody chose yet, or somebody took it back: the request's own words count only in the first case.
    const r = { title: "Kasir", text: "Pakai Flutter." };
    expect([chosenKind(r), chosenKind({ ...r, buildOpen: true }), chosenKind({ ...r, buildWith: "kotlin", buildOpen: true })]).toEqual(["flutter", null, "kotlin"]);
    table<BuildWith | null>({ "Ubah website jadi biru": null, "Use Flutter": "flutter" }, after());
  });
});
