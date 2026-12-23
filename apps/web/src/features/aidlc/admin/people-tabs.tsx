"use client";

import Link from "next/link";
import { useAuth } from "@/lib/client/auth-context";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";
import { useT } from "../i18n/lang";

const USERS_HREF = "/users", ROLES_HREF = "/aidlc/admin/roles";

/**
 * People and access's tabs (F-B3): Users and Roles. Only an app Admin sees them, by the rule that guards the Roles page
 * (APP_ADMIN_PAGE, `mayOpen`), so no one gets a tab that ends in "Page not found". Roles is a desktop-only page (/aidlc,
 * from 1280 px): below that its tab says so before it is opened, decided in CSS.
 */
export function PeopleTabs({ current }: { current: "users" | "roles" }) {
  const t = useT();
  const { perms, starter } = useAuth();
  // The tabs are People and access's, a page of the product only; with the starter modules /users is the starter list.
  if (starter || !perms.has(APP_ADMIN_PAGE)) return null;
  const tab = (href: string, on: boolean, text: string, note?: string) => (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={`-mb-px inline-flex items-baseline gap-2 border-b-2 pb-2 text-body outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary ${on ? "border-fg font-medium text-fg" : "border-transparent text-fg-2 hover:text-fg"}`}>
      {text}{note && <span className="text-caption text-fg-3 xl:hidden">{note}</span>}
    </Link>
  );
  return (
    <nav aria-label={t("admin.people.tabs")} className="flex gap-6 border-b border-line">
      {tab(USERS_HREF, current === "users", t("admin.people.tab.users"))}
      {tab(ROLES_HREF, current === "roles", t("admin.people.tab.roles"), t("admin.people.tab.wide"))}
    </nav>
  );
}
