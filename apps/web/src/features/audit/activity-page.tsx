"use client";

import { useSearchParams } from "next/navigation";
import { Avatar, type Column, FilterChecks, Truncate } from "@starterkit/ui/ds";
import { LogIcon } from "@starterkit/ui/ui/icons";
import { activityHighlights } from "@starterkit/shared/audit-readable";
import { validActivityExactFilters } from "@starterkit/shared/audit-investigation";
import type { ActivityDto } from "@starterkit/shared/contracts/audit";
import type { ChangeWords } from "@starterkit/shared/audit-changes";
import { ACTION_OPTIONS } from "@starterkit/shared/audit";
import { ACTIVITY, type ActivityFilters, type TableDef } from "@/lib/shared/queries";
import { writeTableFromSearch } from "@/lib/shared/raw-table-state";
import { appWords, AppActivityNav, useAppActivity } from "./app-activity";
import { useScreenT, type ScreenT } from "@/components/screen-words";
import { AUDIT_WORDS } from "@/lib/shared/words/audit-words";
import { actionText } from "@/lib/shared/activity-words";
import { changeWordsOf } from "@/lib/shared/change-words";

type T = ScreenT<keyof typeof AUDIT_WORDS>;
import { AuditTable, timeCell } from "./audit-table";
import { useActivityEntry } from "./use-activity-entry";
import { ActivityEntryLoader } from "./activity-entry-loader";
import { exactFilterClearPatch, exactFilterFields, exactFilterSummary } from "./activity-filter-state";
import { withCounts } from "@/lib/shared/table-state";

const ACTIVITY_TABLE: TableDef<ActivityFilters> = { ...ACTIVITY, edit: (source, patch) => writeTableFromSearch(source, patch, ACTIVITY.spec, ACTIVITY.rawFilters!) };

/** Phone card: the action is the title, then user, target and time. */
const columns = (t: T, changes: ChangeWords): Column<ActivityDto>[] => [
  { key: "at", header: t("audit.when"), sortable: true, cell: (r) => timeCell(r.at) },
  { key: "actor", header: t("audit.who"), sortable: true, className: "min-w-48", cell: (r) => (
    <span className="flex min-w-0 max-w-56 items-center gap-2.5"><Avatar name={r.actor.name} seed={r.actor.id} /><Truncate title={r.actor.name}>{r.actor.name}</Truncate></span>
  ) },
  { key: "action", header: t("audit.whatDid"), sortable: true, mobile: "title", cell: (r) => actionText(t, r.action) },
  { key: "changes", header: t("audit.whatChanged"), mobile: "meta", cell: (r) => <p className="max-w-72 min-w-40 text-body-sm text-fg-2 wrap-anywhere">{activityHighlights(r.action, r.before, r.after, changes)}</p> },
  { key: "target", header: t("audit.on"), cell: (r) => (
    <span className="grid max-w-64 min-w-0"><Truncate title={r.target.label}>{r.target.label}</Truncate><span className="text-caption text-fg-3">{r.target.type}</span></span>
  ) },
];

/** Activity log: who changed what, on which record, when. */
export function ActivityPage() {
  const entry = useActivityEntry();
  const search = useSearchParams(), t = useScreenT(AUDIT_WORDS);
  // "Any", then every action by its name in the page's language (the vocabulary's own order is the English one).
  const options = [{ value: "", label: t("audit.any") }, ...ACTION_OPTIONS.map((o) => ({ value: o.value, label: actionText(t, o.value) })).sort((a, b) => a.label.localeCompare(b.label, t.lang))];
  const page = useAppActivity({ title: "Activity log", description: "Who changed what across the application, with the recorded details." });
  return (<ActivityEntryLoader entry={entry}>{(entryNotice, pendingEntry) =>
    <AuditTable<ActivityDto, ActivityFilters> title={page.title} label={t("audit.activityLog")} noun={t("audit.activityNoun")} icon={LogIcon} table={ACTIVITY_TABLE}
      description={page.description} tabs={<AppActivityNav current="changes" tabs={page.tabs} segment={page.segment} />}
      app={page.segment ? appWords(t).changes : undefined}
      columns={columns(t, changeWordsOf(t))} rowLabel={(r) => `${actionText(t, r.action)}, ${r.target.label}`}
      emptyHint={t("audit.activityHint")}
      filterFields={[{ key: "action", label: t("audit.action"), multiple: true, format: (a: string) => actionText(t, a) }]}
      filters={(f, set, facets) => <FilterChecks label={t("audit.action")} value={f.action} options={withCounts(options, facets?.action)} onChange={(action) => set({ action })} />}
      exactFilters={{ values: exactFilterSummary(search), fields: exactFilterFields(t), clearPatch: exactFilterClearPatch, valid: validActivityExactFilters(search) }}
      entryNotice={entryNotice} pendingEntry={pendingEntry} onEntry={(row, trigger) => entry.open(row.id, trigger)} />
    }</ActivityEntryLoader>
  );
}
