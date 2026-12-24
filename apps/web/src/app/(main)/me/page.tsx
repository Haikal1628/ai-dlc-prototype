import type { Metadata } from "next";
import { ProfilePage } from "@/features/me/profile-form";
import { NotificationsCard } from "@/features/notifications/notifications-card";
import { Prefetch, reads } from "@/lib/server/prefetch";

export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return <Prefetch reads={[reads.me(), reads.notificationPreferences()]}><ProfilePage notifications={<NotificationsCard />} /></Prefetch>;
}
