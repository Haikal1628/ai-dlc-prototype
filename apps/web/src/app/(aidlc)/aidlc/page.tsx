import type { Metadata } from "next";
import { AidlcHomeScreen } from "@/features/aidlc/home-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";

/** AI-DLC Home (PRD 12.4): any signed-in person; what they see comes from the spaces where they hold aidlc.view. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("AI-DLC");

export default async function Page() {
  await requirePagePermission(null);
  return <Prefetch reads={[reads.aidlcHome()]}><AidlcHomeScreen /></Prefetch>;
}
