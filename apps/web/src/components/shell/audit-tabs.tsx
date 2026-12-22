"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
    <Link href={href} aria-current={on ? (path === href ? "page" : "true") : undefined}
      className={`-mb-px border-b-2 pb-2 text-body ${on ? "border-fg font-medium text-fg" : "border-transparent text-fg-2 hover:text-fg"}`}>{text}</Link>
  );
  return (
    <nav aria-label={words.label} className="flex gap-6 border-b border-line">
      {tab(RUN_DECISIONS, current === "decisions", words.decisions)}
      {tab(APP_ACTIVITY, current === "activity", words.activity)}
    </nav>
  );
}
