import type { Metadata } from "next";
import { ListScreen } from "@/features/aidlc/list-screen";

export const metadata: Metadata = { title: "AI-DLC · Requests" };

export default function Page() {
  return <ListScreen />;
}
