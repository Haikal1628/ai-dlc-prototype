/**
 * The Indonesian glossary of the AI-DLC catalogs (DEC-066): for each term, its English form (copy guide), the one form
 * `id.ts` uses, and the forms it avoids. The first five are the help panel's glossary (PRD §12 "glosarium (G1, G2,
 * Verified PR, verdict, diparkir)") in that order; on the screens the first four are said in plain words (PRD 12.9, plain-gates.test.ts). `kept`
 * marks a term Indonesian keeps in English where the parity test would otherwise read it as English left behind.
 */
export interface Term { en: string; id: string; avoid: readonly string[]; kept?: true }

export const GLOSSARY: readonly Term[] = [
  { en: "G1", id: "G1", avoid: ["Gerbang 1"] },
  { en: "G2", id: "G2", avoid: ["Gerbang 2"] },
  { en: "Verified PR", id: "Verified PR", avoid: ["PR terverifikasi", "PR yang terverifikasi"] },
  { en: "verdict", id: "verdict", avoid: ["putusan", "vonis"] },
  { en: "paused", id: "diparkir", avoid: ["ditangguhkan", "dijeda"] },
  { en: "Triage", id: "Pemilahan", avoid: ["triage", "triase"] },
  { en: "Kill switch", id: "Kill switch", avoid: ["tombol darurat", "sakelar mati"], kept: true },
  // The project roles, the request, the project and the agents keep their English names in id.ts (projectRole.*, "Request
  // baru", PRD 12.4). A request is never also called a run: one thing, one name.
  { en: "Request", id: "Request", avoid: ["permintaan", "permintaannya", "run"], kept: true },
  { en: "Project", id: "Project", avoid: ["proyek", "proyeknya"], kept: true },
  { en: "Agent", id: "Agent", avoid: ["agen", "agennya"], kept: true },
  { en: "Product Owner", id: "Product Owner", avoid: [], kept: true },
  // Decision 31 (revised): the final approval seat is the Admin's (names.ts); Tech Lead no longer exists.
  { en: "Admin", id: "Admin", avoid: [], kept: true },
];

/** The terms the parity test accepts in both catalogs. */
export const KEPT: ReadonlySet<string> = new Set(GLOSSARY.filter((g) => g.kept).map((g) => g.id));

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A term as a whole word, case aside ("putusan" is not inside "keputusan", "G1" not inside "G12"). */
export const termPattern = (term: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(term)}(?![\\p{L}\\p{N}])`, "iu");
