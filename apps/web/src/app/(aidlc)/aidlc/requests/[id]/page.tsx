import type { Metadata } from "next";
import { AidlcRunScreen } from "@/features/aidlc/run-screen";
import { guardedTitle, requirePagePermission } from "@/lib/server/page-guard";
import { aidlcRunReads, Prefetch } from "@/lib/server/prefetch";
import { runId } from "./id";

/** One run (PRD 12.4 "Detail run"): its header, Decision card, flow and activity. */
export const generateMetadata = (): Promise<Metadata> => guardedTitle("AI-DLC run");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requirePagePermission(null);
  const id = await runId(params);
  return <Prefetch reads={await aidlcRunReads(id)}><AidlcRunScreen id={id} /></Prefetch>;
}
