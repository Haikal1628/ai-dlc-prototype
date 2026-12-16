import type { Metadata } from "next";
import { RequestScreen } from "@/features/aidlc/request-screen";
import { requestId } from "./id";

export const metadata: Metadata = { title: "AI-DLC · Request" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RequestScreen id={await requestId(params)} />;
}
