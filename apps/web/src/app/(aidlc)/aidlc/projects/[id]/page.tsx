import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { BOARD } from "@/features/aidlc/project-page";
import { AidlcProjectScreen } from "@/features/aidlc/project-screen";
import { guardedTitle, openSpace, requirePagePermission } from "@/lib/server/page-guard";
import { aidlcProjectReads, Prefetch, type SearchParams, toSearch } from "@/lib/server/prefetch";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One AI-DLC project (PRD 12.4 Project): its header and the Run, Members and Settings tabs. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("AI-DLC project");

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { user } = await requirePagePermission(null);
  const raw = (await params).id;
  if (!UUID.test(raw)) notFound();
  const id = raw.toLowerCase();
  const { reads, space } = await aidlcProjectReads(id, toSearch(await searchParams), BOARD.map((c) => c.stages));
  // The viewer's capabilities in the project's space decide which tabs and actions show; the API checks each again.
  const row = space ? await openSpace(space) : null;
  return <Prefetch reads={reads}><AidlcProjectScreen id={id} can={row?.can ?? []} roles={row?.roles ?? []} admin={isAppAdmin(user.roles)} /></Prefetch>;
}
