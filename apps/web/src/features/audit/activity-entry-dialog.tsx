"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BlockedButton, CopyValue, Notice } from "@starterkit/ui/ds";
import { copyText } from "@starterkit/ui/lib/clipboard";
import { Button } from "@starterkit/ui/ui/button";
import { Input } from "@starterkit/ui/ui/input";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { ACTIVITY_ID_PATTERN, ACTIVITY_TARGET_ID_MAX, ACTIVITY_TARGET_TYPE_MAX } from "@starterkit/shared/audit-investigation";
import type { ActivityDto } from "@starterkit/shared/contracts/audit";
import { api, ApiError, errorText } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { activityEntryHref } from "@/lib/shared/activity-links";
import { activityEntry, projectDetail, userDetail } from "@/lib/shared/queries";
import { activitySummary } from "./activity-summary";
import { EntryDialog } from "./entry-dialog";
import { useScreenT } from "@/components/screen-words";
import { AUDIT_ENTRY_WORDS } from "@/lib/shared/words/audit-entry-words";
import { actionText } from "@/lib/shared/activity-words";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { Icon } from "@starterkit/ui/ui/icon";

const currentEntry = (id: string) => window.location.pathname === "/audit/activity" && new URLSearchParams(window.location.search).get("entry")?.toLowerCase() === id.toLowerCase();
const status = (error: unknown) => error instanceof ApiError ? error.status : null;
// Keep this formatter in the lazy detail: expose literal identity boundaries without adding first-load code.
const recordedIdentity = (value: string) => value !== value.trim() || /[\u0000-\u001f\u007f]/.test(value) || value.includes(" · ") ? JSON.stringify(value) : value;

function CopyEntryLink({ id }: { id: string }) {
  const [feedback, setFeedback] = useState<"" | "copied" | "failed">("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const pending = useRef(false), alive = useRef(true), t = useScreenT(AUDIT_ENTRY_WORDS);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function copy() {
    if (pending.current || !currentEntry(id)) return;
    pending.current = true; setBusy(true);
    const value = new URL(activityEntryHref(id), window.location.origin).href;
    const copied = await copyText(value);
    pending.current = false;
    if (!alive.current || !currentEntry(id)) return;
    setBusy(false); setUrl(value); setFeedback(copied ? "copied" : "failed");
  }
  return <div className="grid min-w-0 gap-2">
    <div><Button variant="secondary" size="sm" aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={() => void copy()}>{t("audit.copyLink")}</Button></div>
    {feedback === "copied" && <p role="status" className="text-body-sm text-fg-2">{t("audit.linkCopied")}</p>}
    {feedback === "failed" && <>
      <p role="alert" className="text-body-sm text-fg-2">{t("audit.linkFailed")}</p>
      <Input aria-label={t("audit.entryLink")} readOnly value={url} onFocus={event => event.currentTarget.select()} />
    </>}
  </div>;
}

function RecordAvailability({ entry }: { entry: ActivityDto }) {
  const { can } = useAuth();
  const id = entry.target.id.toLowerCase();
  if (!ACTIVITY_ID_PATTERN.test(id)) return null;
  if (entry.target.type === "user" && can("user.view")) return <RecordCheck read={userDetail(id)} href={`/users/${id}`} open="audit.openUser" entryId={entry.id} />;
  if (entry.target.type === "project" && can("project.view")) return <RecordCheck read={projectDetail(id)} href={`/projects/${id}`} open="audit.openProject" entryId={entry.id} />;
  return null;
}
function RecordCheck({ read, href, open, entryId }: { read: { key: readonly string[]; url: string }; href: string; open: "audit.openUser" | "audit.openProject"; entryId: string }) {
  const t = useScreenT(AUDIT_ENTRY_WORDS);
  const query = useQuery({ queryKey: read.key, queryFn: ({ signal }) => api<unknown>(read.url, { signal }), retry: false, staleTime: 0 });
  let content;
  if (query.isFetching || query.isPending) content = <span role="status" className="text-body-sm text-fg-3">{t("audit.checking")}</span>;
  else if (status(query.error) === 404) content = <span className="text-body-sm text-fg-3">{t("audit.unavailable")}</span>;
  else if (status(query.error) === 403) content = <span className="text-body-sm text-fg-3">{t("audit.noAccess")}</span>;
  else if (query.error) content = <div className="grid gap-2"><p className="text-body-sm text-fg-3">{t("audit.checkFailed")}</p><div><Button variant="secondary" size="sm" onClick={event => { if (!currentEntry(entryId)) return; event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus(); void query.refetch(); }}><Icon icon={RefreshIcon} />{t("audit.retryCheck")}</Button></div></div>;
  else content = <Button asChild variant="secondary" size="sm"><Link href={href} onClick={event => { if (!currentEntry(entryId)) event.preventDefault(); }}>{t(open)}</Link></Button>;
  return <div className="flex min-h-8 items-center">{content}</div>;
}

/** Loaded only with an entry: lookup, record availability, clipboard and semantic changes stay outside first-load JS. */
export function ActivityEntryDialog({ id, onClose, returnFocus, onInvestigate }: {
  id: string; onClose: () => void; returnFocus: () => void;
  onInvestigate: (entryId: string, filter: { actorId: string } | { targetType: string; targetId: string }) => void;
}) {
  const read = activityEntry(id);
  const t = useScreenT(AUDIT_ENTRY_WORDS);
  const query = useQuery({ queryKey: read.key, queryFn: ({ signal }) => api<ActivityDto>(read.url!, { signal }), enabled: read.url !== null, retry: false });
  const code = status(query.error);
  const terminal = read.url === null || code === 403 || code === 404;
  const entry = terminal ? undefined : query.data;
  const retry = (button: HTMLButtonElement) => {
    if (!currentEntry(id)) return;
    button.closest<HTMLElement>('[role="dialog"]')?.focus(); void query.refetch();
  };
  if (!entry) {
    const missing = read.url === null || code === 404, forbidden = code === 403;
    const title = t(missing ? "audit.entryMissing" : forbidden ? "audit.denied" : query.error ? "audit.entryFailed" : "audit.entryLoading");
    const summary = missing ? t("audit.entryMissingText") : forbidden ? t("audit.deniedText") : undefined;
    return <EntryDialog title={title} summary={summary} rows={[]} onClose={onClose} returnFocus={returnFocus}>
      {!missing && !forbidden && (query.error ? <div className="grid gap-3"><p role="alert" className="text-body-sm text-fg-2">{errorText(query.error)}</p><div><Button variant="secondary" onClick={event => retry(event.currentTarget)}><Icon icon={RefreshIcon} />{t("audit.retry")}</Button></div></div> : <div role="status" aria-label={t("audit.entryLoading")} className="grid gap-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-48 w-full" /></div>)}
    </EntryDialog>;
  }
  const actorReason = ACTIVITY_ID_PATTERN.test(entry.actor.id) ? null : t("audit.noActorId");
  const targetReason = entry.target.id.length > ACTIVITY_TARGET_ID_MAX ? t("audit.targetTooLong") : !entry.target.type || entry.target.type.length > ACTIVITY_TARGET_TYPE_MAX || !entry.target.id || entry.target.type.includes("\0") || entry.target.id.includes("\0") ? t("audit.noTarget") : null;
  return <EntryDialog title={actionText(t, entry.action)} summary={activitySummary(entry, t)} onClose={onClose} returnFocus={returnFocus}
    beforeRows={<>
      {query.error && <Notice tone="warn" live>{t("audit.entryStale")} <Button variant="ghost" size="sm" onClick={event => retry(event.currentTarget)}><Icon icon={RefreshIcon} />{t("audit.retry")}</Button></Notice>}
      <CopyEntryLink id={entry.id} />
    </>}
    rows={[
      [t("audit.time"), t.dateTimeLong(Date.parse(entry.at))],
      [t("audit.user"), <span key="u">{entry.actor.name} <span className="font-mono text-caption text-fg-3">{entry.actor.id}</span></span>],
      [t("audit.action"), <span key="a">{actionText(t, entry.action)} <span className="font-mono text-caption text-fg-3">{entry.action}</span></span>],
      [t("audit.target"), <span key="t">{entry.target.label} <span className="font-mono text-caption text-fg-3">{recordedIdentity(entry.target.type)} {recordedIdentity(entry.target.id)}</span></span>],
      [t("audit.entryId"), <CopyValue key="id" value={entry.id} label={t("audit.entryIdLabel")} />],
    ]}
    afterRows={<section aria-labelledby="investigate-title" className="grid min-w-0 gap-2">
      <h3 id="investigate-title" className="text-title-3 text-fg">{t("audit.investigate")}</h3>
      <p className="text-body-sm text-fg-3">{t("audit.investigateText")}</p>
      <div className="flex flex-wrap items-start gap-2">
        <BlockedButton variant="secondary" size="sm" reason={actorReason} onClick={() => onInvestigate(entry.id, { actorId: entry.actor.id })}>{t("audit.viewActor")}</BlockedButton>
        <BlockedButton variant="secondary" size="sm" reason={targetReason} onClick={() => onInvestigate(entry.id, { targetType: entry.target.type, targetId: entry.target.id })}>{t("audit.viewTarget")}</BlockedButton>
        <RecordAvailability entry={entry} />
      </div>
    </section>}
    changes={{ action: entry.action, before: entry.before, after: entry.after }} />;
}
