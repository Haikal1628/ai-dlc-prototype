import type { Metadata } from "next";
import { ReleaseScreen } from "@/features/aidlc/release-screen";
import { requestId } from "../id";

export const metadata: Metadata = { title: "AI-DLC · Rilis" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ReleaseScreen id={await requestId(params)} />;
}
