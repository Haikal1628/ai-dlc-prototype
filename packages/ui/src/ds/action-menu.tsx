"use client";

import { useContext } from "react";
import { cn } from "../lib/cn";
import { Icon } from "../ui/icon";
import { MoreIcon } from "../ui/icons";
import { Button } from "../ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { TableActionsPending } from "./table-actions-pending";
import { useKitT } from "./kit-words";

/** `className` on the item, e.g. an item shown only on a phone or a touch screen, where it stands in for a row button. */
type Action = { id: string; label: string; destructive?: boolean; disabled?: boolean; hint?: string; onSelect?: () => void; className?: string };

/** Admin action menu. `unavailableReason` (obs-agent down, or still checking) disables every item and says why at the
 *  top; an item's `hint` explains why that item alone is disabled.
 *  `lang`: the language of a menu whose page is not in the document's (it renders outside the page's own element).
 *  A disabled item dims only its label: the hint keeps full contrast (fg-3, 5.35:1). */
export function ActionMenu({ label, actions, unavailableReason, lang }: { lang?: string; label: string; actions: Action[]; unavailableReason?: string }) {
  const pending = useContext(TableActionsPending);
  const k = useKitT();
  const reason = pending ? k("kit.waitForResults") : unavailableReason;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} data-slot="action-menu-trigger"><Icon icon={MoreIcon} /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent lang={lang ?? k.lang} align="end" className="w-64">
        {reason && <><DropdownMenuLabel className="text-label font-normal text-fg-3">{reason}</DropdownMenuLabel><DropdownMenuSeparator /></>}
        {actions.map((a) => (
          <DropdownMenuItem key={a.id} disabled={!!reason || a.disabled || !a.onSelect} onSelect={a.onSelect}
            variant={a.destructive ? "destructive" : "default"} className={cn("data-[disabled]:opacity-100", a.className)}>
            <span className="grid min-w-0"><span className="in-data-[disabled]:opacity-50">{a.label}</span>{a.hint && !reason && <span className="text-caption text-fg-3">{a.hint}</span>}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
