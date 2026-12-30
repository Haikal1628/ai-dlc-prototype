"use client";

import { type Column, CopyValue, FilterChecks, StatusChip, Truncate } from "@starterkit/ui/ds";
import { SessionsIcon } from "@starterkit/ui/ui/icons";
import { AUTH_EVENTS, AUTH_METHODS } from "@starterkit/shared/audit";
import type { AuthLogDto } from "@starterkit/shared/contracts/audit";
import { AUTH_LOG, type AuthLogFilters } from "@/lib/shared/queries";
import { AuditTable, timeCell } from "./audit-table";
import { appWords, AppActivityNav, useAppActivity } from "./app-activity";
import { useScreenT, type ScreenT } from "@/components/screen-words";
import { AUDIT_WORDS } from "@/lib/shared/words/audit-words";
import { eventText, methodText } from "@/lib/shared/activity-words";

type T = ScreenT<keyof typeof AUDIT_WORDS>;
import { withCounts } from "@/lib/shared/table-state";
import { statusTone, type StatusMeaning } from "@/lib/shared/categories";

type Event = AuthLogDto["event"];
const eventsOf = (t: T) => [{ value: "" as const, label: t("audit.any") }, ...AUTH_EVENTS.map((e) => ({ value: e, label: eventText(t, e) }))];
const methodsOf = (t: T) => [{ value: "" as const, label: t("audit.any") }, ...AUTH_METHODS.map((m) => ({ value: m, label: methodText(t, m) }))];

// password accepted, the code still to come: under way, not a warning
const MEANING: Record<Event, StatusMeaning> = {
  login_success: "success", "2fa_success": "success", password_ok: "in_progress", login_failed: "failed", "2fa_failed": "failed", logout: "signed_out", password_reset: "signed_out",
  device_trusted: "on", device_revoked: "off",
};
const legendOf = (t: T) => [
  { health: statusTone("success"), label: t("audit.legendIn"), description: t("audit.legendInText") },
  { health: statusTone("in_progress"), label: eventText(t, "password_ok"), description: t("audit.legendWaitText") },
  { health: statusTone("failed"), label: t("audit.legendFailed"), description: t("audit.legendFailedText") },
  { health: statusTone("signed_out"), label: t("audit.legendOut"), description: t("audit.legendOutText") },
  { health: statusTone("on"), label: eventText(t, "device_trusted"), description: t("audit.legendTrustedText") },
  { health: statusTone("off"), label: eventText(t, "device_revoked"), description: t("audit.legendRemovedText") },
];
function EventChip({ event }: { event: Event }) {
  const t = useScreenT(AUDIT_WORDS);
  return <StatusChip health={statusTone(MEANING[event])} label={eventText(t, event)} />;
}

/** Phone card: the sign-in name is the title, then what happened, time, how and the address; device and location are in the entry. */
const columnsOf = (t: T): Column<AuthLogDto>[] => [
  { key: "at", header: t("audit.when"), sortable: true, cell: (r) => timeCell(r.at) },
  // A sign-in name is a machine value (an email, a username or a NIP): mono (AGENTS §7).
  { key: "login", header: t("audit.loginName"), sortable: true, className: "min-w-48", mobile: "title", cell: (r) => (
    <span className="grid max-w-64 min-w-0"><span className="min-w-0 font-mono"><Truncate title={r.login}>{r.login}</Truncate></span>{!r.userId && <span className="text-caption text-fg-3">{t("audit.noUser")}</span>}</span>
  ) },
  { key: "event", header: t("audit.whatHappened"), sortable: true, cell: (r) => <EventChip event={r.event} /> },
  { key: "method", header: t("audit.how"), cell: (r) => methodText(t, r.method) },
  { key: "ip", header: t("audit.address"), cell: (r) => <span className="font-mono">{r.ip}</span> },
  { key: "device", header: t("audit.device"), mobile: "hidden", cell: (r) => <span className="block max-w-48"><Truncate title={r.device}>{r.device}</Truncate></span> },
  { key: "location", header: t("audit.location"), mobile: "hidden", cell: (r) => r.location ?? "–" },
];

/**
 * App activity's columns (mockup app-activity): device and address in one column, so the sign-in name keeps its room;
 * the location is a column to turn on.
 */
const appColumnsOf = (t: T): Column<AuthLogDto>[] => [
  ...columnsOf(t).filter((c) => c.key !== "ip" && c.key !== "device" && c.key !== "location"),
  // The phone card keeps the address line it had, now with the device before it.
  { key: "where", header: t("audit.deviceAddress"), mobile: "meta", cell: (r) => (
    <span className="block max-w-64"><Truncate title={`${r.device} · ${r.ip}`}>{r.device} · <span className="font-mono">{r.ip}</span></Truncate></span>
  ) },
  { key: "location", header: t("audit.location"), mobile: "hidden", defaultHidden: true, cell: (r) => r.location ?? "–" },
];

/** Sign-in log: sign-ins, failed attempts, one-time codes and sign-outs, with method, IP, device and location. */
export function AuthLogPage() {
  const t = useScreenT(AUDIT_WORDS), EVENTS = eventsOf(t), METHODS = methodsOf(t);
  const page = useAppActivity({ title: "Sign-in log", description: "Sign-ins, failed attempts, one-time codes and sign-outs, with the method, IP address and device." });
  return (
    <AuditTable<AuthLogDto, AuthLogFilters> title={page.title} label={t("audit.signInLog")} noun={t("audit.signInNoun")} icon={SessionsIcon} table={AUTH_LOG}
      description={page.description} tabs={<AppActivityNav current="sign-ins" tabs={page.tabs} segment={page.segment} />}
      app={page.segment ? appWords(t)["sign-ins"] : undefined}
      columns={page.segment ? appColumnsOf(t) : columnsOf(t)} rowLabel={(r) => `${eventText(t, r.event)}, ${r.login}`} legend={legendOf(t)}
      emptyHint={t("audit.signInHint")}
      filterFields={[
        { key: "event", label: t("audit.event"), multiple: true, format: value => EVENTS.find(e => e.value === value)?.label ?? value },
        { key: "method", label: t("audit.method"), multiple: true, format: value => METHODS.find(m => m.value === value)?.label ?? value },
      ]}
      filters={(f, set, facets) => <>
        <FilterChecks label={t("audit.event")} value={f.event} options={withCounts(EVENTS, facets?.event)} onChange={(event) => set({ event })} />
        <FilterChecks label={t("audit.method")} value={f.method} options={withCounts(METHODS, facets?.method)} onChange={(method) => set({ method })} />
      </>}
      detail={(r) => ({
        title: eventText(t, r.event),
        rows: [
          [t("audit.time"), t.dateTimeLong(Date.parse(r.at))],
          [t("audit.loginName"), r.login],
          [t("audit.userId"), r.userId ? <span key="u" className="font-mono">{r.userId}</span> : t("audit.noUser")],
          [t("audit.event"), <EventChip key="e" event={r.event} />],
          [t("audit.method"), methodText(t, r.method)],
          [t("audit.ip"), <span key="ip" className="font-mono">{r.ip}</span>],
          [t("audit.device"), r.device],
          [t("audit.location"), r.location ?? "–"],
          [t("audit.entryId"), <CopyValue key="id" value={r.id} label={t("audit.entryIdLabel")} />],
        ],
      })} />
  );
}
