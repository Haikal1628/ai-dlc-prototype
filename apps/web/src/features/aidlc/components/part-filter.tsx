"use client";

import { Button } from "@starterkit/ui/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronDownIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";

/**
 * Home's part filter (PRD 0.85): a menu button the size of the header's other controls (36 px, the range control's
 * height), its menu the same radio list as the sidebar's project picker. `null`: all parts.
 */
export function PartFilter({ parts, value, onChange }: {
  parts: readonly { id: string; name: string }[]; value: string | null; onChange: (part: string | null) => void;
}) {
  const t = useT();
  const name = parts.find((p) => p.id === value)?.name ?? t("home4.allParts");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" data-slot="home-part" aria-label={`${t("home4.part")}: ${name}`} size="lg" className="w-45 justify-between font-normal">
          <span className="min-w-0 truncate">{name}</span>
          <Icon icon={ChevronDownIcon} className="size-4 shrink-0 text-fg-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuRadioGroup value={value ?? ""} onValueChange={(v) => onChange(v || null)}>
          <DropdownMenuRadioItem value="">{t("home4.allParts")}</DropdownMenuRadioItem>
          {parts.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}><span className="truncate">{p.name}</span></DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
