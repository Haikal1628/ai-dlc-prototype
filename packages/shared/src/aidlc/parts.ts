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

/** Stub suggestion: one part per sentence after the first (the overview), named from its first three words that carry meaning. */
/** `base`: the folder a part with no matching top folder goes under, the Builder's first path ("src/" when none is set). */
export function stubSuggest(i: { description: string; folders: readonly string[]; base?: string }): Part[] {
  const sentences = i.description.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const picked = (sentences.length > 1 ? sentences.slice(1) : sentences).slice(0, PARTS_MAX);
  const used = new Set<string>(), ids = new Set<string>();
  return picked.map((sentence) => {
    const keep = content(sentence).slice(0, 3);
    const name = keep.length ? `${keep[0]![0]!.toUpperCase()}${keep[0]!.slice(1)}${keep.slice(1).map((w) => ` ${w}`).join("")}` : sentence.slice(0, 40);
    let id = partId(name);
    for (let n = 2; ids.has(id); n++) id = `${partId(name)}-${n}`;
    ids.add(id);
    // A top folder named by one of the sentence's words, not taken by another part; else a folder named after the part.
    const vocab = new Set(content(sentence).map(stem));
    const folder = i.folders.find((f) => !used.has(f) && vocab.has(stem(f.replace(/\/+$/, "").split("/").at(-1)!.toLowerCase())));
    if (folder) used.add(folder);
    return { id, name, sentence, paths: [folder ?? `${i.base ?? "src/"}${id}/`] };
  });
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
