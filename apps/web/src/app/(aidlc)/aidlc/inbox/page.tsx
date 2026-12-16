import type { Metadata } from "next";
import { InboxScreen } from "@/features/aidlc/inbox-screen";

export const metadata: Metadata = { title: "AI-DLC · Inbox" };

export default function Page() {
  return <InboxScreen />;
}
