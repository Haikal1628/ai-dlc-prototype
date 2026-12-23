"use client";

import { useSearchParams } from "next/navigation";
import { Avatar, type Column, FilterChecks, Truncate } from "@starterkit/ui/ds";
import { LogIcon } from "@starterkit/ui/ui/icons";
import { activityHighlights } from "@starterkit/shared/audit-readable";
import { actionLabel } from "@starterkit/shared/audit";
import { validActivityExactFilters } from "@starterkit/shared/audit-investigation";
import type { ActivityDto } from "@starterkit/shared/contracts/audit";
import { ACTIONS, ACTIVITY, type ActivityFilters, type TableDef } from "@/lib/shared/queries";
import { writeTableFromSearch } from "@/lib/shared/raw-table-state";
import { APP_WORDS, AppActivityNav, useAppActivity } from "./app-activity";
import { AuditTable, timeCell } from "./audit-table";
import { useActivityEntry } from "./use-activity-entry";
import { ActivityEntryLoader } from "./activity-entry-loader";
import { EXACT_FILTER_FIELDS, exactFilterClearPatch, exactFilterSummary } from "./activity-filter-state";
import { withCounts } from "@/lib/shared/table-state";

const ACTIVITY_TABLE: TableDef<ActivityFilters> = { ...ACTIVITY, edit: (source, patch) => writeTableFromSearch(source, patch, ACTIVITY.spec, ACTIVITY.rawFilters!) };

/** Phone card: the action is the title, then user, target and time. */
const COLUMNS: Column<ActivityDto>[] = [
  { key: "at", header: "When", sortable: true, cell: (r) => timeCell(r.at) },
  { key: "actor", header: "Who", sortable: true, className: "min-w-48", cell: (r) => (
    <span className="flex min-w-0 max-w-56 items-center gap-2.5"><Avatar name={r.actor.name} seed={r.actor.id} /><Truncate title={r.actor.name}>{r.actor.name}</Truncate></span>
  ) },
  { key: "action", header: "What they did", sortable: true, mobile: "title", cell: (r) => actionLabel(r.action) },
  { key: "changes", header: "What changed", mobile: "meta", cell: (r) => <p className="max-w-72 min-w-40 text-body-sm text-fg-2 wrap-anywhere">{activityHighlights(r.action, r.before, r.after)}</p> },
  { key: "target", header: "On", cell: (r) => (
    <span className="grid max-w-64 min-w-0"><Truncate title={r.target.label}>{r.target.label}</Truncate><span className="text-caption text-fg-3">{r.target.type}</span></span>
  ) },
];

/** Activity log: who changed what, on which record, when. */
export function ActivityPage() {
  const entry = useActivityEntry();
  const search = useSearchParams();
  const page = useAppActivity({ title: "Activity log", description: "Who changed what across the application, with the recorded details." });
  return (<ActivityEntryLoader entry={entry}>{(entryNotice, pendingEntry) =>
    <AuditTable<ActivityDto, ActivityFilters> title={page.title} label="Activity log" noun="activity entries" icon={LogIcon} table={ACTIVITY_TABLE}
      description={page.description} tabs={<AppActivityNav current="changes" tabs={page.tabs} segment={page.segment} />}
      app={page.segment ? APP_WORDS.changes : undefined}
      columns={COLUMNS} rowLabel={(r) => `${actionLabel(r.action)}, ${r.target.label}`}
      emptyHint="Entries appear here when someone makes a recorded change in the application."
      filterFields={[{ key: "action", label: "Action", multiple: true, format: actionLabel }]}
      filters={(f, set, facets) => <FilterChecks label="Action" value={f.action} options={withCounts(ACTIONS, facets?.action)} onChange={(action) => set({ action })} />}
      exactFilters={{ values: exactFilterSummary(search), fields: EXACT_FILTER_FIELDS, clearPatch: exactFilterClearPatch, valid: validActivityExactFilters(search) }}
      entryNotice={entryNotice} pendingEntry={pendingEntry} onEntry={(row, trigger) => entry.open(row.id, trigger)} />
    }</ActivityEntryLoader>
  );
}
