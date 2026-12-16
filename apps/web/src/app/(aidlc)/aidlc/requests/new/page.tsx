import type { Metadata } from "next";
import { NewRequestScreen } from "@/features/aidlc/new-request-screen";

export const metadata: Metadata = { title: "AI-DLC · Request baru" };

export default function Page() {
  return <NewRequestScreen />;
}
