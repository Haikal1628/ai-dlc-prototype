import "server-only";
import { cookies } from "next/headers";
import { PREFS_COOKIE, parsePrefs, type Prefs } from "@/lib/shared/prefs";

/** The language last chosen in this browser (the prefs cookie, PRD 12.1), English when none was: signed in or not. */
export const viewerLang = async (): Promise<Prefs["lang"]> => parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).lang;
