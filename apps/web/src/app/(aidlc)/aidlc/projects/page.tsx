import type { Metadata } from "next";
import { AidlcProjectsScreen } from "@/features/aidlc/projects-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";

/** AI-DLC Projects (PRD 12.4): any signed-in person; the projects of the spaces where they hold aidlc.view (Home's read). */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Projects");

export default async function Page() {
  await requirePagePermission(null);
  return <Prefetch reads={[reads.aidlcHome()]}><AidlcProjectsScreen /></Prefetch>;
}
