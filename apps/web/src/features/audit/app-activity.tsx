"use client";

import { useRouter } from "next/navigation";
import { Segmented } from "@starterkit/ui/ds";
import { AuditTabs, useAuditTabs } from "@/components/shell/audit-tabs";
import { useAuth } from "@/lib/client/auth-context";

type Segment = "changes" | "sign-ins";
const HREF: Record<Segment, string> = { changes: "/audit/activity", "sign-ins": "/audit/auth" };
const SEGMENTS = [{ value: "changes", label: "Changes" }, { value: "sign-ins", label: "Sign-ins" }] as const satisfies readonly { value: Segment; label: string }[];
/** Each log's words in App activity (mockup app-activity): its table's heading and its search. */
export const APP_WORDS: Record<Segment, { heading: string; search: string; hint: string }> = {
  changes: { heading: "All changes", search: "Search by person", hint: "Name or email" },
  "sign-ins": { heading: "All sign-ins", search: "Search by sign-in name", hint: "Email, username or NIP" },
};

/**
 * App activity (Q38, PRD l.1026): the activity log and the sign-in log as one Audit page, under the Audit tabs with a
 * Changes / Sign-ins segment. The segment shows while the deployment hides the starter modules, where the sign-in log
 * has no menu of its own; each log keeps its own URL and filters, and the page is called Audit, like its menu. With the
 * starter modules shown each log keeps its own name and menu (the Audit tabs still show to whoever may open both).
 */
export function useAppActivity(own: { title: string; description: string }) {
  const tabs = useAuditTabs();
  const segment = !useAuth().starter;
  return segment
    ? { title: "Audit", description: "Every change to the app's data and every sign-in. Open a row to see what was there before and after.", tabs, segment }
    : { ...own, tabs, segment };
}

/** The Audit tabs, then the Changes / Sign-ins segment, as `useAppActivity` says. */
export function AppActivityNav({ current, tabs, segment }: { current: Segment; tabs: boolean; segment: boolean }) {
  const router = useRouter();
  if (!tabs && !segment) return null;
  return (
    <div className="grid gap-4">
      {tabs && <AuditTabs current="activity" words={{ label: "Audit pages", decisions: "Run decisions", activity: "App activity" }} />}
      {/* The same segmented control as Results and Spending; each log keeps its own URL (and its filters there). */}
      {segment && <Segmented label="App activity" value={current} options={SEGMENTS} onChange={(v) => { if (v !== current) router.push(HREF[v]); }} />}
    </div>
  );
}
