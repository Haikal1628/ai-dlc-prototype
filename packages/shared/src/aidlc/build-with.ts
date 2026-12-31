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

const NAMES: Readonly<Record<BuildWith, string>> = { web: "next\\.?js", mobile: "react[ -]?native", flutter: "flutt?er", kotlin: "kotlin" };
const WEBSITE = "web(?:site|[ -]?app|[ -]?page)?|situs", PHONE = "aplikasi (?:hp|android|mobile|ponsel|handphone|iphone|ios)|apk|app(?:lication)? for (?:phones?|android|mobile|iphones?)|(?:phone|mobile|android|native) app(?:lication)?";
const word = (n: string, flags = "i") => new RegExp(`\\b(?:${n})\\b`, flags);
const OF_WEBSITE = word(`${WEBSITE}|landing page|halaman web`), ANY = `${Object.values(NAMES).join("|")}|${WEBSITE}|${PHONE}`;
/** Websites by another name: beside one, an app for phones may be what the site is for. */
const A_SITE = word(`${WEBSITE}|landing page|halaman web|company profile|profil perusahaan|toko online|online shop|web ?store|portal|dashboard|blog|portfolio|portofolio`);
/** Which of them a text names by their own names; words such as "app" or "website" name none. */
export const kindsNamed = (text: string): BuildWith[] => BUILD_WITH.filter((k) => word(NAMES[k]).test(text));

const NOT = /\b(?:not|no|never|don['’]?t|doesn['’]?t|without|except|avoid|rather than|instead of|(?:any|all|every)(?:thing)? but|jangan|bukan|tidak|t(?:id)?ak|e?nggak|ngga|gak|ga|tanpa|kecuali|selain|hindari|daripada|ketimbang)\b/i;
/** Words that say what an app is about, not what it is made with, or that only ask. */
const ABOUT = /\b(?:about|learn\w*|teach\w*|quiz\w*|courses?|class(?:es)?|lessons?|tutorials?|training|developers?|programmers?|tentang|soal|belajar|kuis|kursus|kelas|pelatihan|gimana|bagaimana|what (?:if|about)|how about)\b/i;
/** "Change Flutter to Kotlin": what stands before the "to" is what it was. */
const FROM_TO = new RegExp(`\\b(?:from|dari|ganti|ubah|pindah\\w*|change|switch|move|convert|migrate|replace)\\b[^.;!?\\n]*?\\b(?:${ANY})\\b[^.;!?\\n]*?\\b(?:ke|jadi|menjadi|to|into|with|dengan)\\s+(?:an?\\s+|aplikasi\\s+)?(?=(?:${ANY})\\b)`, "gi");
/** "Not in Flutter", "bukan website": what is not wanted, with the words that say so. */
const REFUSED = new RegExp(`${NOT.source}\\s+(?:(?:perlu|usah|mau|ingin|suka|pakai|pake|memakai|menggunakan|dengan|jadi|lagi|use|using|want|need|like|made|make|build|with|in|as|it|an?|the)\\s+){0,4}((?:${ANY})\\b(?:\\s+(?:or|and|nor|atau|dan|maupun)\\s+(?:${ANY})\\b)*)`, "gi");
/** Words around a name that add nothing to it: "yaudah kotlin aja kak". */
const BEFORE = "ok(?:e|ay)?|ya|yes|yaudah|udah|tolong|coba|mending(?:an)?|please|hmm+|yang|the|an?|let['’]?s|go|with|make|build|bikin|buat|ganti|pakai|pake|use|jadi|kalau|bisa", AFTER = "after all|instead|please|pls|aja|saja|dong|deh|lah|ya|yah|kak|bang|mas|mbak|min|then|dulu";
const HOW = (n: string) => [
  `\\b(?:switch|change|move|turn|convert|rewrite|make|build)\\s+(?:it|this|that|the app)\\s+(?:(?:to|into|as|in|with)\\s+)?(?:an?\\s+)?(?:${n})\\b`,
  `\\b(?:switch|change|move|turn|convert|rewrite)\\s+(?:to|into|as|in)\\s+(?:an?\\s+)?(?:${n})\\b`,
  `\\b(?:ganti|ubah|pindah|bikin|buat)\\s+(?:(?:ini|aplikasinya|teknologinya|bahasanya)\\s+)?(?:ke|jadi|menjadi|dengan)\\s+(?:${n})\\b`,
  `\\b(?:jadi(?:kan|in)?|menjadi|pilih|mau(?:nya)?|minta|ingin|pengen|pingin|(?:se)?harusnya|sebaiknya|prefer|choose|pick|want|rather|should)\\s+(?:(?:it|ini|ke|jadi|to|in|be|an?|have|aplikasinya)\\s+){0,3}(?:${n})\\b`,
  `^\\W*(?:(?:${BEFORE})\\s+)*(?:${n})(?:\\s+(?:${AFTER}))+\\W*$`, `^\\W*(?:(?:${BEFORE})\\s+)+(?:${n})\\W*$`,
];
/** An app that is there already ("our Flutter app", "aplikasi Flutter kami") is not the one to make. */
const THEIRS = "(?!\\s+(?:kami|kita|saya|yang sudah|milik)\\b)";
const WITH = (n: string) => [`\\b(?:in|with|using|use|via|pakai|pake|memakai|gunakan|menggunakan|dengan|berbasis)\\s+(?:${n})\\b`, `\\b(?:bahasa|teknologi(?:nya)?|framework|technology)\\s*:?\\s+(?:${n})\\b`, `(?<!\\b(?:our|my|existing|their)\\s+)\\b(?:${n})\\s+app(?:lication)?\\b`, `\\b(?:app|apk|aplikasi)\\s+(?:(?:android|hp|mobile)\\s+)?(?:${n})\\b${THEIRS}`];
const WANTED: Readonly<Record<BuildWith, RegExp>> = Object.freeze(Object.fromEntries(BUILD_WITH.map((k) =>
  [k, new RegExp([...HOW(NAMES[k]), ...WITH(NAMES[k]), ...(k === "mobile" ? ["\\b(?:with|using|use|pakai|pake|memakai|menggunakan|dengan)\\s+expo(?=\\s*(?:$|[).]|sdk\\b|router\\b))"] : [])].join("|"), "i")])) as Record<BuildWith, RegExp>);
const TO_WEBSITE = new RegExp([...HOW(WEBSITE), `^\\W*(?:${WEBSITE})\\W*$`].join("|"), "i"), TO_PHONE = new RegExp([...HOW(PHONE), `^\\W*(?:${PHONE})\\W*$`].join("|"), "i");

/** A text as what it asks for, clause by clause, and what it says it is not to be. */
function read(text: string): { its: string[]; refused: string } {
  let refused = "";
  const left = text.replace(FROM_TO, "switch to ").replace(REFUSED, (_, names: string) => { refused += ` ${names} `; return ", "; });
  return { its: left.split(/[.,;!?\n]+(?=\s|$)|\n/).filter((x) => /\w/.test(x) && !NOT.test(x) && !ABOUT.test(x)), refused };
}
/** A bare name counts only as the first thing said: further on it is one of a list, such as the skills of a job. */
const wantedIn = (its: readonly string[]) => BUILD_WITH.filter((k) => its.some((x, i) => WANTED[k].test(x) || (i === 0 && new RegExp(`^\\W*(?:${NAMES[k]})\\W*$`, "i").test(x))));
/**
 * The one a text asks to build with, in words that say so: an app that is about Kotlin asks for none, two are no choice, and neither is an
 * app for phones named beside a website, which may be what the website is for. A person is asked then.
 */
export function kindWanted(text: string): BuildWith | null {
  const { its } = read(text), said = wantedIn(its);
  return said.length === 1 && (said[0] === "web" || !its.some((x) => A_SITE.test(x))) ? said[0]! : null;
}
/**
 * What was chosen, after a person wrote this with a decision on the plan. Null: they took the choice back without naming another ("not
 * Flutter", or an app for phones where it was a website), so they are asked. A website is one only for what was an app for phones until then.
 */
export function kindAfter(before: BuildWith | undefined, words: string): BuildWith | null | undefined {
  const wanted = kindWanted(words);
  if (wanted || !before) return wanted ?? before;
  const { its, refused } = read(words);
  if (before !== "web" && !its.some((x) => kindsNamed(x).length) && its.some((x) => TO_WEBSITE.test(x))) return "web";
  return kindsNamed(refused).includes(before) || (before === "web" && (OF_WEBSITE.test(refused) || its.some((x) => TO_PHONE.test(x)))) ? null : before;
}
/** What a request is to be built with: what was chosen, else what its own words ask for, unless a person took that back (`buildOpen`). */
export const chosenKind = (r: { title: string; text: string; buildWith?: BuildWith; buildOpen?: true }): BuildWith | null => r.buildWith ?? (r.buildOpen ? null : kindWanted(`${r.title}\n${r.text}`));

const whole = (x: string) => new RegExp(`^\\W*(?:${x})(?:\\s+(?:${AFTER}|boleh|sih|one|option))*\\W*$`, "i");
/** An answer that leaves the choice open: what was suggested is taken then. */
const LEFT_OPEN = /\b(?:you (?:can |may )?(?:choose|decide|pick)|your (?:choice|call)|up to you|whatever|whichever|any of them|no preference|don['’]?t (?:care|mind)|terserah|bebas|sembarang|pilih(?:in|kan)|anything (?:is|works)|(?:kamu|lu|lo|anda) (?:aja |saja )?(?:yang |yg )?(?:pilih|tentukan|tentuin))\b/i;
const ANY_ONE = whole("any(?: one)?|either(?: is fine)?|(?:yang )?(?:apa|mana) (?:aja|saja)");
const AGREED = whole("ok(?:e|ay)?|sip|setuju|agreed|i?ya|yes|(?:ikut|sesuai|ikuti) (?:saran|rekomendasi)(?:nya|mu| kamu| anda)?|(?:the )?(?:recommended|suggested)|your (?:suggestion|recommendation)|yang (?:disarankan|direkomendasikan)");
const NTH = whole("(?:(?:pilih|yang|the|opsi|option|pilihan|nomor|no\\.?|number)\\s+)*(?:ke[- ]?)?(1|2|3|4|satu|pertama|first|kedua|dua|second|ketiga|tiga|third|keempat|empat|fourth|terakhir|last)");
const PLACES = [/^(?:1|satu|pertama|first)$/i, /^(?:2|kedua|dua|second)$/i, /^(?:3|ketiga|tiga|third)$/i, /^(?:4|keempat|empat|fourth)$/i];
const ASKS = /\?|^\W*(?:what|why|how|which|apa|kenapa|mengapa|gimana|bagaimana|(?:apa )?beda(?:nya)?)\b/i;
/** Whether a question lets a person choose between them. */
export const asksKind = (q: { options: readonly string[] }): boolean => new Set(q.options.flatMap(kindsNamed)).size > 1;
/** What one of its options stands for. */
const optionKind = (o: string | undefined): BuildWith | null => { const named = kindsNamed(o ?? ""); return named.length === 1 ? named[0]! : !named.length && OF_WEBSITE.test(o ?? "") ? "web" : null; };
/**
 * What the answer to such a question chooses. Null for any other question, and for an answer that settles nothing (it names several, asks
 * something back, or only says what it is not to be): then a person is asked again, never guessed for.
 */
export function kindAnswered(q: { options: readonly string[]; suggested?: number }, answer: string): BuildWith | null {
  if (!asksKind(q)) return null;
  const plain = (x: string) => x.trim().toLowerCase().replace(/[.!\s]+$/, ""), option = q.options.find((o) => plain(o) === plain(answer)), nth = NTH.exec(answer)?.[1];
  if (option) return optionKind(option);
  if (nth) return optionKind(/^(?:terakhir|last)$/i.test(nth) ? q.options.at(-1) : q.options[PLACES.findIndex((x) => x.test(nth))]);
  const suggested = optionKind(q.options[q.suggested ?? -1]) ?? "mobile";
  if (!answer.includes("?") && (ANY_ONE.test(answer) || AGREED.test(answer))) return suggested;
  if (ASKS.test(answer)) return null;
  const { its, refused } = read(answer), text = its.join("\n");
  const said = new Set<BuildWith>([...kindsNamed(text), ...(/\b(?:rn|expo)\b/i.test(text) ? ["mobile" as const] : []), ...(OF_WEBSITE.test(text) ? ["web" as const] : [])]);
  if (!said.size) return !refused && LEFT_OPEN.test(answer) ? suggested : null;
  return said.size === 1 ? [...said][0]! : null;
}
