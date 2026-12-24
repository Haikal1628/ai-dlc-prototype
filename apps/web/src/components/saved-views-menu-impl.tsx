"use client";

import { useKitT } from "@starterkit/ui/ds/kit-words";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SAVED_VIEW_QUERY_MAX } from "@starterkit/shared/views";
import { FILTER_EXTERNAL_CHANGE } from "@starterkit/ui/ds/filter-layout";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Field } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { ViewsIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import type { Page } from "@starterkit/shared/contracts/common";
import type { SavedViewDto } from "@starterkit/shared/contracts/me";
import { savedViews } from "@/lib/shared/queries";
import { viewLink, viewQuery } from "@/lib/shared/saved-views";

/**
 * Saved views of a list page (Polaris IndexFilters, Fiori variant management): a "Views" button in the toolbar, named
 * after the view on screen when it is a saved one ("View: Inactive admins"); its menu opens a saved view, saves the
 * current search, filters, sort and rows per page under a name ("Save view as…"), and deletes the open one (with
 * Undo). Per user, on the server (GET/POST/DELETE /api/me/views), so they follow the user to any device. The list loads
 * when the menu first opens: nothing is fetched with the page.
 */
export function SavedViewsMenuImpl() {
  const path = usePathname();
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const k = useKitT();
  const [opened, setOpened] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const { key, url } = savedViews(path);
  const q = useQuery({ queryKey: key, queryFn: () => api<Page<SavedViewDto>>(url), enabled: opened });
  const here = viewQuery(new URLSearchParams(sp.toString()), path);
  const current = q.data?.items.find((v) => viewQuery(new URLSearchParams(v.query), path) === here) ?? null;
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  async function save() {
    const v = await api<SavedViewDto>("/api/me/views", { method: "POST", body: JSON.stringify({ path, name: name.trim(), query: here }) });
    toast(k("kit.viewSaved", { name: v.name }));
    await refresh();
  }
  async function remove(v: SavedViewDto) {
    try {
      await api(`/api/me/views/${v.id}`, { method: "DELETE" });
      toast.undo(k("kit.viewDeleted", { name: v.name }), () => void api("/api/me/views", { method: "POST", body: JSON.stringify({ path, name: v.name, query: v.query }) }).then(refresh));
    } catch (e) { toast.error(errorText(e)); }
    await refresh();
  }

  return (
    <>
      <DropdownMenu defaultOpen onOpenChange={(o) => { if (o) setOpened(true); }}>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" aria-label={current ? k("kit.viewsOpen", { name: current.name }) : k("kit.views")} className="gap-1.5 px-2.5 text-body-sm font-normal">
            <Icon icon={ViewsIcon} className="size-4 text-fg-3" />
            <span className="max-md:sr-only">{current ? <><span className="text-fg-3">{k("kit.viewPrefix")}</span> {current.name}</> : k("kit.views")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>{k("kit.savedViews")}</DropdownMenuLabel>
          {q.isPending ? <p role="status" className="px-2 py-1.5 text-body-sm text-fg-3">{k("kit.viewsLoading")}</p>
            : q.error ? <DropdownMenuItem onSelect={(e) => { e.preventDefault(); void q.refetch(); }}>{k("kit.viewsFailed")}</DropdownMenuItem>
            : q.data.items.length === 0 ? <p className="px-2 py-1.5 text-body-sm text-fg-3">{k("kit.viewsNone")}</p>
            : (
              <DropdownMenuRadioGroup value={current?.id ?? ""} onValueChange={(id) => { const v = q.data.items.find((x) => x.id === id); if (v) { window.dispatchEvent(new Event(FILTER_EXTERNAL_CHANGE)); router.push(viewLink(path, v.query)); } }}>
                {q.data.items.map((v) => <DropdownMenuRadioItem key={v.id} value={v.id} className="truncate">{v.name}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            )}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={here.length > SAVED_VIEW_QUERY_MAX} onSelect={() => { setName(""); setSaving(true); }}>{k("kit.saveViewAs")}</DropdownMenuItem>
          {here.length > SAVED_VIEW_QUERY_MAX && <p role="status" className="px-2 py-1.5 text-body-sm text-fg-2">{k("kit.viewTooLong")}</p>}
          {current && <DropdownMenuItem variant="destructive" onSelect={() => void remove(current)}>{k("kit.deleteView", { name: current.name })}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {saving && (
        <LazyConfirmActionDialog open onOpenChange={(o) => { if (!o) setSaving(false); }} auditFields={false} reasons={[]} title={k("kit.saveView")}
          description={k("kit.saveViewText")}
          impact={[k("kit.saveViewWhere")]} actionLabel={k("kit.saveView")}
          onConfirm={async () => {
            if (!name.trim()) throw new Error(k("kit.viewNameMissing"));
            await save();
          }}
          lead={<Field id="view-name" label={k("kit.viewName")} note={k("kit.viewNameNote")}>
            <Input id="view-name" value={name} maxLength={40} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </Field>} />
      )}
    </>
  );
}
