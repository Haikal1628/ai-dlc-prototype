"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RouteTabs } from "@starterkit/ui/ds";
import { useAuth } from "@/lib/client/auth-context";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

const RUN_DECISIONS = "/aidlc/admin/audit", APP_ACTIVITY = "/audit/activity";

/** Whether the viewer sees the Audit tabs: they may open both pages. */
export function useAuditTabs(): boolean {
  const { perms } = useAuth();
  return perms.has(APP_ADMIN_PAGE) && perms.has("audit.view");
}

/**
 * The Audit tabs (Q11): Run decisions (the app Admin's page) and App activity (the activity log), on both pages. Only a
 * viewer who may open both sees them; anyone else keeps the one page without tabs. The words come from the page, so the
 * AI-DLC page can pass its translations.
 */
export function AuditTabs({ current, words }: { current: "decisions" | "activity"; words: { label: string; decisions: string; activity: string } }) {
  const path = usePathname();
  if (!useAuditTabs()) return null;
  // The tab of the open section; "page" only on its own URL (App activity is current on the sign-in log too).
  const tab = (href: string, on: boolean, text: string) => (
    <Link href={href} aria-current={on ? (path === href ? "page" : "true") : undefined}>{text}</Link>
  );
  return (
    // U8: the grey route tabs, as Insights' Results and Spending; App activity stays filled on the sign-in log too.
    <RouteTabs aria-label={words.label} className="[&_a[aria-current=true]]:bg-tray [&_a[aria-current=true]]:text-fg">
      {tab(RUN_DECISIONS, current === "decisions", words.decisions)}
      {tab(APP_ACTIVITY, current === "activity", words.activity)}
    </RouteTabs>
  );
}
