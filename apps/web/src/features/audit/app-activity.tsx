"use client";

import Link from "next/link";
import { RouteTabs } from "@starterkit/ui/ds";
import { AuditTabs, useAuditTabs } from "@/components/shell/audit-tabs";
import { useAuth } from "@/lib/client/auth-context";

type Segment = "changes" | "sign-ins";
const SEGMENTS: readonly { key: Segment; href: string; label: string }[] = [
  { key: "changes", href: "/audit/activity", label: "Changes" },
  { key: "sign-ins", href: "/audit/auth", label: "Sign-ins" },
];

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
  if (!tabs && !segment) return null;
  return (
    <div className="grid gap-4">
      {tabs && <AuditTabs current="activity" words={{ label: "Audit pages", decisions: "Run decisions", activity: "App activity" }} />}
      {segment && (
        <RouteTabs aria-label="App activity" className="justify-self-start">
          {SEGMENTS.map((x) => <Link key={x.key} href={x.href} aria-current={x.key === current ? "page" : undefined}>{x.label}</Link>)}
        </RouteTabs>
      )}
    </div>
  );
}
