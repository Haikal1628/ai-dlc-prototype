/**
 * Display names (decision 19, PRD §4.2): agents and people show real-world job names; ids in code, the event log and the
 * data stay as they are. One map, keyed by Actor id, English and Indonesian; the web's two-language catalog (DEC-066)
 * reuses it. CI is not in the PRD's table; its name here is the plain one (PRD 12.9: CI = automatic checks).
 */
import type { Actor } from "./run";

export type Lang = "en" | "id";
export const ACTOR_NAMES: Record<Actor, Record<Lang, string>> = {
  Owner: { en: "Product Owner", id: "Product Owner" },
  // Decision 31 revised: the final approval seat (id Approver) is the Admin's; Tech Lead no longer exists.
  Approver: { en: "Admin", id: "Admin" },
  Admin: { en: "Admin", id: "Admin" },
  Planner: { en: "System Analyst", id: "Analis Sistem" },
  Builder: { en: "Software Engineer", id: "Software Engineer" },
  QA: { en: "QA Engineer", id: "QA Engineer" },
  BusinessAnalyst: { en: "Business Analyst", id: "Analis Bisnis" },
  Architect: { en: "Solution Architect", id: "Arsitek Solusi" },
  Designer: { en: "UI/UX Designer", id: "Desainer UI/UX" },
  TestAutomation: { en: "QA Automation Engineer", id: "QA Automation Engineer" },
  Security: { en: "Security Engineer", id: "Security Engineer" },
  Orchestrator: { en: "Orchestrator (system)", id: "Orchestrator (sistem)" },
  CI: { en: "Automatic checks (system)", id: "Pemeriksaan otomatis (sistem)" },
};
export const actorName = (a: Actor, lang: Lang = "en"): string => ACTOR_NAMES[a][lang];
/** An English name with its indefinite article: "an Admin", "a Product Owner". */
export const withArticle = (name: string): string => `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;
