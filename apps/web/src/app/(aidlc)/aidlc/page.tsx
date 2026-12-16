import type { Metadata } from "next";
import { OverviewScreen } from "@/features/aidlc/overview-screen";

export const metadata: Metadata = { title: "AI-DLC · Overview" };

export default function Page() {
  return <OverviewScreen />;
}
