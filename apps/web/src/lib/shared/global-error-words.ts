import type { KitKey } from "@starterkit/ui/lib/kit-words";

/**
 * The kit words `ErrorState` shows in `app/global-error.tsx`: that boundary replaces the root layout, which gives the
 * kit's English to every other page (`KitEnglishProvider`), so it carries these few itself instead of the whole list.
 * Kept equal to `KIT_WORDS` by its test.
 */
export const GLOBAL_ERROR_WORDS: Partial<Record<KitKey, string>> = { "kit.tryAgain": "Try again", "kit.detail": "Detail: {detail}", "kit.lastUpdated": "Last updated {at}." };
