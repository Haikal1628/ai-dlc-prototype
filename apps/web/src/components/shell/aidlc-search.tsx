"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { AidlcSearchDto } from "@starterkit/shared/contracts/aidlc";
import { CommandEmpty, CommandGroup, CommandItem } from "@starterkit/ui/ui/command";
import { Icon } from "@starterkit/ui/ui/icon";
import { FolderIcon, LogIcon, PersonIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { api } from "@/lib/client/api";
import { aidlcSearch } from "@/lib/shared/queries";
import { searchable, searchRows, type SearchRow } from "./aidlc-search-model";

/** The wait after the last key before the server is asked (design, Q8). */
const DEBOUNCE_MS = 200;

/**
 * The palette's AI-DLC groups on /aidlc (Q8, decision 28): Requests, Projects and People from GET /api/aidlc/search,
 * asked 200 ms after the last key from 2 characters on. Each row carries the typed text as a keyword, so cmdk keeps
 * the server's matches (its own filter scores the text against them) and counts them. While asking: one line saying
 * so, and no "nothing matches" (cmdk would say it before the answer came); a failure: one line and a Retry row.
 */
const NONE = "No requests, projects, people or pages match.";
export function AidlcSearchGroups({ text, go, select }: { text: string; go: (href: string) => void; select: (value: string) => void }) {
  const wanted = searchable(text);
  const [term, setTerm] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setTerm(wanted), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [wanted]);
  const def = aidlcSearch(term ?? "");
  const q = useQuery({ queryKey: def.key, queryFn: () => api<AidlcSearchDto>(def.url), enabled: !!term, staleTime: 30_000, retry: false });
  const ready = !!q.data && term === wanted;
  const rows = ready ? searchRows(q.data) : null;
  const first = rows && [...rows.runs, ...rows.projects, ...rows.people][0];
  // The answer comes after cmdk chose its first item for this text: the first result becomes the selection, so Enter opens it.
  const firstValue = first ? `${first.key} ${first.title}` : null;
  useEffect(() => { if (firstValue) select(firstValue); }, [firstValue, select]);
  if (!wanted) return <CommandEmpty>{NONE}</CommandEmpty>;
  const keys = [text];
  if (q.isError && term === wanted) {
    return (
      <CommandGroup heading="Requests, projects and people">
        <p role="alert" className="px-2 py-1.5 text-body-sm text-fg-2">Couldn&apos;t search requests, projects and people. Check your connection, then retry.</p>
        <CommandItem value="Retry the search" keywords={keys} onSelect={() => void q.refetch()}><Icon icon={RefreshIcon} />Retry the search</CommandItem>
      </CommandGroup>
    );
  }
  if (!rows) {
    return <p role="status" data-slot="search-busy" className="px-2 py-1.5 text-body-sm text-fg-3">Searching requests, projects and people</p>;
  }
  const group = (heading: string, list: SearchRow[], icon: typeof LogIcon) => list.length > 0 && (
    <CommandGroup heading={heading}>
      {list.map((r) => (
        <CommandItem key={r.key} value={`${r.key} ${r.title}`} keywords={keys} onSelect={() => go(r.href)} className="h-auto min-h-9 py-1.5">
          <Icon icon={icon} />
          <span className="grid min-w-0">
            <span className="truncate">{r.title}</span>
            {r.line && <span className="truncate text-caption text-fg-3">{r.line}</span>}
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  );
  return <><CommandEmpty>{NONE}</CommandEmpty>{group("Requests", rows.runs, LogIcon)}{group("Projects", rows.projects, FolderIcon)}{group("People", rows.people, PersonIcon)}</>;
}
