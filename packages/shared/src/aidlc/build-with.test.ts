import { describe, expect, it } from "vitest";
import { asksKind, BUILD_NAMES, BUILD_WITH, isBuildWith, kindAfter, kindAnswered, kindsNamed, kindWanted, type BuildWith } from "./build-with";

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
      "Jangan Flutter": null, "anything but Flutter": null, "Not Kotlin, a website": null, "terserah, asal jangan Flutter": null, "Flutter or Kotlin": null, "Flutter atau website": null, "bukan React Native": null, "What is Flutter?": null, "hmm": null, "besok saya kabari": null,
    }, (a) => kindAnswered(Q, a));
    expect([kindAnswered({ options: ["Flutter", "Cooking"] }, "Flutter"), kindAnswered({ options: ["Yes", "No"] }, "terserah")]).toEqual([null, null]);
    expect([asksKind(Q), asksKind({ options: ["Flutter", "Cooking"] })]).toEqual([true, false]);
    // The very option is chosen, whatever words stand in it.
    expect(kindAnswered({ options: ["Flutter (not for tablets)", "Kotlin"] }, "Flutter (not for tablets)")).toBe("flutter");
  });
  it("a request asks for one only in words that say what to build with", () => {
    table<BuildWith | null>({
      "A Flutter app for my shop": "flutter", "Aplikasi Android dengan Kotlin": "kotlin", "Bikin aplikasi HP pakai React Native": "mobile", "Make it with Expo.": "mobile", "Buat aplikasi Flutter untuk toko": "flutter", "A job board\nBuild it in Kotlin": "kotlin", "Pakai Flutter, jangan Kotlin": "flutter",
      "A quiz about Kotlin": null, "Kuis tentang Kotlin": null, "A website for our Flutter course": null, "An app for the trade expo": null, "Learn to code in Kotlin with friends": null, "An app for phones": null, "A website for my shop": null,
      "An app in Flutter or in Kotlin": null, "Not with Flutter": null,
    }, kindWanted);
  });
  it("a later decision replaces the choice, however short, and nothing else does", () => {
    const after = (before?: BuildWith) => (words: string) => kindAfter(before, words) ?? null;
    table<BuildWith | null>({ "Kotlin": "kotlin", "Ganti ke Kotlin": "kotlin", "Make it Kotlin after all": "kotlin", "Make it a website after all": "web", "Jadikan website saja": "web", "The button is too small": "flutter", "Add more questions about Kotlin": "flutter", "Jangan Kotlin": "flutter", "Link to our website": "flutter", "": "flutter" }, after("flutter"));
    table<BuildWith | null>({ "Jadikan website biru": "web", "Use Flutter": "flutter" }, after("web"));
    table<BuildWith | null>({ "Ubah website jadi biru": null, "Use Flutter": "flutter" }, after());
  });
});
