"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@starterkit/shared/brand";
import { useAuth } from "@/lib/client/auth-context";
import { useTrail } from "@/lib/client/crumb-trail";
import { crumbs, wordedCrumbs, isSubPage } from "@/lib/shared/nav";
import { useNavWords } from "./nav-words";
import { markNavigation } from "./arrival-focus";
import { useNavHref } from "./sidebar";

/**
 * Sidebar v4 (PRD 0.83): with no top bar, the breadcrumb is a small line in spaced capitals above the page title
 * (the product name, then the crumbs); the nav page and its parents link back, the open page is plain text.
 */
export function FloatingCrumbs() {
  const path = usePathname();
  const words = useNavWords();
  const { perms, showcase, starter } = useAuth();
  const navHref = useNavHref();
  const list = wordedCrumbs(crumbs(path, perms, showcase, starter), words, path, starter);
  const sub = isSubPage(path);
  const trail = useTrail(path);
  const items = [...list, ...(sub ? trail : [])];
  if (!items.length) return null;
  return (
    <nav aria-label="Breadcrumb" data-print="hide" className="px-section pt-section">
      <ol className="m-0 flex min-w-0 list-none flex-wrap items-center gap-1.5 p-0 text-caption font-medium tracking-wide text-fg-3 uppercase">
        <li className="inline-flex items-center gap-1.5">{BRAND.name}</li>
        {items.map((c, i) => {
          const last = i === items.length - 1 && !(sub && i === 0);
          const to = c.href && (i === 0 ? navHref(c.href) : c.href);
          return (
            <li key={`${c.label}-${i}`} className="inline-flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="text-fg-4">/</span>
              {last ? <span aria-current="page" className="truncate">{c.label}</span>
                : to ? <Link href={to} onNavigate={() => markNavigation(to)} className="truncate rounded-xs hover:text-fg">{c.label}</Link>
                : <span className="truncate">{c.label}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
