/**
 * The AI-DLC message catalog, English: the source language (DEC-066), following the copy guide's glossary. Keys are added
 * with the component that first needs them; `id.ts` must hold the same keys (typecheck and `i18n.test.ts`). Placeholders
 * are `{name}`. Actor names are not here: they come from the shared ACTOR_NAMES (decision 19).
 */
export const en = {
  "source.simulation": "Simulation",
  "source.live": "Live",
  "source.recorded": "Recorded run",
  "limit.ciRounds": "CI rounds this run: {used} of {max}",
} as const;
