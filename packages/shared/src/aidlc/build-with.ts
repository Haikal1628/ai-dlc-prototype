import type { StructureKind } from "./structure";

/**
 * What a new app is built with, as the person who sends the first request may choose (Haikal, 31 Dec 2026): a website is Next.js, an app
 * for phones is React Native, Flutter or Kotlin. Each is the kind of project the engine's standard lays out (`STRUCTURE_KINDS`).
 */
export const BUILD_WITH = ["web", "mobile", "flutter", "kotlin"] as const satisfies readonly StructureKind[];
export type BuildWith = (typeof BUILD_WITH)[number];
/** Their names, the same in every language. */
export const BUILD_NAMES: Readonly<Record<BuildWith, string>> = { web: "Next.js", mobile: "React Native", flutter: "Flutter", kotlin: "Kotlin" };
export const isBuildWith = (x: unknown): x is BuildWith => BUILD_WITH.some((k) => k === x);

const NAMES: Readonly<Record<BuildWith, string>> = { web: "next\\.?js", mobile: "react[ -]?native", flutter: "flutter", kotlin: "kotlin" };
const WEBSITE = "web(?:site|[ -]?app)?|situs", OF_WEBSITE = new RegExp(`\\b(?:${WEBSITE})\\b`, "i");
/** Which of them a text names by their own names; words such as "app" or "website" name none. */
export const kindsNamed = (text: string): BuildWith[] => BUILD_WITH.filter((k) => new RegExp(`\\b${NAMES[k]}\\b`, "i").test(text));

const NOT = /\b(?:not|no|never|don['’]?t|doesn['’]?t|without|except|avoid|rather than|instead of|(?:any|all|every)(?:thing)? but|jangan|bukan|tidak|t(?:id)?ak|e?nggak|ngga|gak|ga|tanpa|kecuali|selain|hindari)\b/i;
/** Words that say what an app is about, not what it is made with. */
const ABOUT = /\b(?:about|learn\w*|teach\w*|quiz\w*|courses?|class(?:es)?|lessons?|tutorials?|training|developers?|programmers?|tentang|soal|belajar|kuis|kursus|kelas|pelatihan)\b/i;
const HOW = (n: string) => [
  `\\b(?:switch|change|move|turn|convert|rewrite|make|build)\\s+(?:(?:it|this|that|the app)\\s+)?(?:(?:to|into|as|in|with)\\s+)?(?:an?\\s+)?(?:${n})\\b`,
  `\\b(?:jadi(?:kan|in)?|menjadi|ganti|ubah|pindah|bikin|buat|pilih|mau(?:nya)?|prefer|choose|pick|want|rather)\\s+(?:(?:it|ini|ke|jadi|to|in|an?|have|aplikasinya)\\s+){0,3}(?:${n})\\b`,
  `\\b(?:${n})\\s+(?:after all|instead|please|aja|saja|dong|deh)\\b`, `^\\W*(?:${n})\\W*$`,
];
const WITH = (n: string) => [`\\b(?:in|with|using|use|via|pakai|pake|memakai|gunakan|menggunakan|dengan|berbasis)\\s+(?:${n})\\b`, `\\b(?:${n})\\s+app(?:lication)?\\b`, `\\b(?:app|apk|aplikasi)\\s+(?:(?:android|hp|mobile)\\s+)?(?:${n})\\b`];
const WANTED: Readonly<Record<BuildWith, RegExp>> = Object.freeze(Object.fromEntries(BUILD_WITH.map((k) =>
  [k, new RegExp([...HOW(NAMES[k]), ...WITH(NAMES[k]), ...(k === "mobile" ? ["\\b(?:with|using|use|pakai|pake|memakai|menggunakan|dengan)\\s+expo(?=\\s*(?:$|[).]|sdk\\b|router\\b))"] : [])].join("|"), "i")])) as Record<BuildWith, RegExp>);
const TO_WEBSITE = new RegExp(HOW(WEBSITE).join("|"), "i");
const parts = (text: string) => text.split(/[.,;!?\n]+(?=\s|$)|\n/).filter((x) => !NOT.test(x) && !ABOUT.test(x));
/** The one a text asks to build with, in words that say so: an app that is about Kotlin asks for none, and two are no choice. */
export function kindWanted(text: string): BuildWith | null {
  const its = parts(text), said = BUILD_WITH.filter((k) => its.some((x) => WANTED[k].test(x)));
  return said.length === 1 ? said[0]! : null;
}
/** What was chosen, after a person wrote this with a decision on the plan. A website is one only for what was an app for phones until then. */
export function kindAfter(before: BuildWith | undefined, words: string): BuildWith | undefined {
  return kindWanted(words) ?? (before && before !== "web" && !kindsNamed(words).length && parts(words).some((x) => TO_WEBSITE.test(x)) ? "web" : before);
}

/** An answer that leaves it to New Order, which then takes what it suggested. */
const LEFT_OPEN = /\b(?:you (?:can |may )?(?:choose|decide|pick)|your (?:choice|call)|up to you|whatever|whichever|any(?: of them| one)?|either|no preference|don['’]?t (?:care|mind)|terserah|bebas|sembarang|(?:apa|mana|yang mana) (?:aja|saja)|pilihin|(?:kamu|lu|lo|anda) (?:aja |saja )?(?:yang |yg )?(?:pilih|tentukan|tentuin))\b/i;
/** Whether a question lets a person choose between them. */
export const asksKind = (q: { options: readonly string[] }): boolean => new Set(q.options.flatMap(kindsNamed)).size > 1;
/**
 * What the answer to such a question chooses. Null for any other question, and for an answer that settles nothing (it names several, or says what
 * it is not to be): then a person is asked again, never guessed for.
 */
export function kindAnswered(q: { options: readonly string[] }, answer: string): BuildWith | null {
  if (!asksKind(q)) return null;
  const plain = (x: string) => x.trim().toLowerCase().replace(/[.!\s]+$/, ""), option = q.options.find((o) => plain(o) === plain(answer)), named = kindsNamed(answer);
  if (option && named.length === 1) return named[0]!;
  const said: BuildWith[] = named.includes("web") || !OF_WEBSITE.test(answer) ? named : [...named, "web"];
  if (!said.length) return LEFT_OPEN.test(answer) ? "mobile" : null;
  return said.length === 1 && (option || !(NOT.test(answer) || /\?\s*$/.test(answer))) ? said[0]! : null;
}
