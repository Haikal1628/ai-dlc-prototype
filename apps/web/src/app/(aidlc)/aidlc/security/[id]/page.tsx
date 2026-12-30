import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AidlcCheckScreen } from "@/features/aidlc/check-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { Prefetch, reads } from "@/lib/server/prefetch";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One security check (PRD 19.9): its flow while it goes, then its report. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("Security check");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission(null);
  const raw = (await params).id;
  if (!UUID.test(raw)) notFound();
  const id = raw.toLowerCase();
  return <Prefetch reads={[reads.aidlcCheck(id)]}><AidlcCheckScreen id={id} /></Prefetch>;
}
