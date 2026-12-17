import type { Metadata } from "next";
import { AidlcHelpScreen } from "@/features/aidlc/help-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";

/** AI-DLC Help (PRD 12.4 Bantuan): any signed-in person; reads nothing (the help catalog ships with the page). */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Help");

export default async function Page() {
  await requirePagePermission(null);
  return <AidlcHelpScreen />;
}
