"use client";

import { useRouter } from "next/navigation";
import { Segmented } from "@starterkit/ui/ds";
import { AuditTabs, useAuditTabs } from "@/components/shell/audit-tabs";
import { useAuth } from "@/lib/client/auth-context";
import { useScreenT, type ScreenT } from "@/components/screen-words";
import { AUDIT_WORDS } from "@/lib/shared/words/audit-words";

type T = ScreenT<keyof typeof AUDIT_WORDS>;

type Segment = "changes" | "sign-ins";
const HREF: Record<Segment, string> = { changes: "/audit/activity", "sign-ins": "/audit/auth" };
/** Each log's words in App activity (mockup app-activity): its table's heading and its search. */
export const appWords = (t: T): Record<Segment, { heading: string; search: string; hint: string }> => ({
  changes: { heading: t("audit.allChanges"), search: t("audit.searchPerson"), hint: t("audit.personHint") },
  "sign-ins": { heading: t("audit.allSignIns"), search: t("audit.searchLogin"), hint: t("audit.loginHint") },
});

/**
 * App activity (Q38, PRD l.1026): the activity log and the sign-in log as one Audit page, under the Audit tabs with a
 * Changes / Sign-ins segment. The segment shows while the deployment hides the starter modules, where the sign-in log
 * has no menu of its own; each log keeps its own URL and filters, and the page is called Audit, like its menu. With the
 * starter modules shown each log keeps its own name and menu (the Audit tabs still show to whoever may open both).
 */
export function useAppActivity(own: { title: string; description: string }) {
  const tabs = useAuditTabs();
  const segment = !useAuth().starter, t = useScreenT(AUDIT_WORDS);
  return segment
    ? { title: t("audit.title"), description: t("audit.text"), tabs, segment }
    : { ...own, tabs, segment };
}

/** The Audit tabs and, on the same row, the Changes / Sign-ins segment, as `useAppActivity` says; a narrow screen wraps them. */
export function AppActivityNav({ current, tabs, segment }: { current: Segment; tabs: boolean; segment: boolean }) {
  const router = useRouter(), t = useScreenT(AUDIT_WORDS);
  if (!tabs && !segment) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      {tabs && <AuditTabs current="activity" words={{ label: t("audit.tabs"), decisions: t("audit.tabDecisions"), activity: t("audit.tabActivity") }} />}
      {/* The same segmented control as Results and Spending; each log keeps its own URL (and its filters there). */}
      {segment && <Segmented label={t("audit.tabActivity")} value={current} options={[{ value: "changes", label: t("audit.changes") }, { value: "sign-ins", label: t("audit.signIns") }] as const} onChange={(v) => { if (v !== current) router.push(HREF[v]); }} />}
    </div>
  );
}
