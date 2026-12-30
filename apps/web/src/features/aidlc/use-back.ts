"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useNavHref } from "@/components/shell/sidebar";
import { BACK_PATH, backList } from "@/lib/shared/back-list";
import { useT } from "./i18n/lang";

/** The detail page's way back (lib/shared/back-list.ts): the list it came from, as the person left it (its remembered view). */
export function useBack(): { label: string; href: string } | undefined {
  const t = useT();
  const navHref = useNavHref();
  const list = backList(usePathname(), useSearchParams().get("from"));
  return list ? { label: t(`back.${list}`), href: navHref(BACK_PATH[list]) } : undefined;
}
