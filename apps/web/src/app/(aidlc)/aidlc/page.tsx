import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AidlcHomeScreen } from "@/features/aidlc/home-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";
import { PREFS_COOKIE, parsePrefs } from "@/lib/shared/prefs";

/** AI-DLC Home (PRD 12.4): any signed-in person; what they see comes from the spaces where they hold aidlc.view. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("AI-DLC");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePagePermission(null);
  // The top bar's picked project narrows Home; both summaries are read here, so the first paint is filled either way.
  const project = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value).project;
  // A part of that project (PRD 0.85), when the URL names one in the API's shape.
  const v = (await searchParams).part;
  const part = typeof v === "string" && /^[a-z0-9-]{1,60}$/.test(v) ? v : null;
  return <Prefetch reads={[reads.aidlcHome(), ...(project ? [reads.aidlcHome(project, part)] : [])]}><AidlcHomeScreen /></Prefetch>;
}
