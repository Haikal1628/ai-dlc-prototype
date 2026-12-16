import type { Metadata } from "next";
import { GateScreen } from "@/features/aidlc/gate-screens";
import { requestId } from "../id";

export const metadata: Metadata = { title: "AI-DLC · G1" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GateScreen id={await requestId(params)} gate="g1" />;
}
