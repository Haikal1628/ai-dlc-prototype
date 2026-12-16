import type { en } from "./en";

/** The AI-DLC message catalog, Indonesian: a translation of `en.ts`, same keys and placeholders (DEC-066). */
export const id: Record<keyof typeof en, string> = {
  "source.simulation": "Simulasi",
  "source.live": "Live",
  "source.recorded": "Run rekaman",
  "limit.ciRounds": "Putaran CI run ini: {used} dari {max}",
};
