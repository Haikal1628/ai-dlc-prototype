"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { isSuperadmin, SUPERADMIN_ROLE } from "@starterkit/shared/permissions";
import { BlockedButton, CountBadge } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, AlertsIcon, FolderIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@starterkit/ui/ui/popover";
import { useAuth } from "@/lib/client/auth-context";
import { usePrefs } from "@/lib/client/prefs-context";
import { ageWords, durText } from "./components/dur-text";
import { MetaItem, MetaRow } from "./components/meta";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { defaultProject } from "./new-request-model";
import { cardRole, decisionHref, newRequestBlock, picked, requestable, requestRefused, sampleBlock, setupHere, setupWaiting } from "./top-bar-model";
import { useAidlcHomeData } from "./use-aidlc-home";
import { withFrom } from "@/lib/shared/back-list";

/** The New request modal loads on its first press (AGENTS §9: a dialog that opens on click mounts through next/dynamic). */
const NewRequestDialog = dynamic(() => import("./new-request-dialog").then((m) => m.NewRequestDialog), { ssr: false });

/** How many waiting decisions the bell lists; the rest wait on Home. */
const BELL_MAX = 5;

/** Home's summary for every project (one source with the badge, the bell and the picker), and the picked project; an archived one is put away (PRD 1.31). */
export function useBar() {
  const q = useAidlcHomeData();
  const { prefs, update } = usePrefs();
  const projects = (q.data?.projects ?? []).filter((p) => !p.archived);
  return { q, projects, selected: picked(projects, prefs.project), pick: (project: string | null) => update({ project }) };
}

type Fix = { label: string; project: string | null; text: () => string; title?: string; /** A request of the product's approved plan (PRD 19.2): sent as that one. */ productRequest?: string };

/** What New request needs wherever it is offered: why it can't be used now, how to open it, and its modal. */
export function useNewRequest(fix?: Fix, onClosed?: () => void) {
  const t = useT();
  const path = usePathname();
  const { q, projects, selected } = useBar();
  const [open, setOpen] = useState(false);
  const allowed = requestable(projects).filter((p) => !fix || p.id === fix.project);
  const page = path.match(/^\/aidlc\/projects\/([0-9a-f-]{36})/i)?.[1] ?? null;
  // PRD 4.3 (1.18): a Member without "Can send requests" in the page's project (or the fix's) gets the PRD's reason.
  const here = fix ? fix.project : page;
  const block = newRequestBlock(!!q.data && (!fix || fix.project != null), allowed.length, requestRefused(projects, here),
    setupHere(projects, here) ?? (allowed.length ? null : setupWaiting(projects)), sampleBlock(projects, here));
  return {
    home: q.data, block, reason: block.reason && t(block.reason), start: () => setOpen(true),
    dialog: open && <NewRequestDialog projects={allowed.map((p) => ({ id: p.id, spaceId: p.spaceId, name: p.name, decidesOwn: p.decidesOwn }))}
      initial={defaultProject(allowed.map((p) => p.id), here, selected)} initialText={fix?.text()} initialTitle={fix?.title} productRequest={fix?.productRequest} onClose={() => { setOpen(false); onClosed?.(); }} />,
  };
}

/**
 * "+ New request" (PRD 12.4, item 5): the bar's one solid button. It opens the modal on the project the page shows, else
 * the picked one, else the viewer's only one. A project's Product Owner or Admin sends requests to it, and a Member whose
 * "Can send requests" is on (PRD 4.3, 1.18; the server's `canRequest`).
 * `fix`: a fix request from a rolled back run (PRD 8.6): its own label and the words to start from,
 * for that run's project only, never another one the viewer happens to have.
 */
export function NewRequest({ fix }: { fix?: Fix } = {}) {
  const t = useT();
  const { block, reason, start, dialog } = useNewRequest(fix);
  return (
    <>
      {/* The full reason is the button's description; the short grey line under it only shows it, so screen readers skip
          it. Placed under the button inside the bar's height, it takes no width from the bar (decision 33 step 3c). */}
      <span className="relative inline-flex shrink-0">
        <BlockedButton reason={reason} caption={false} variant="create-solid" size="sm" className="shrink-0" onClick={start} data-help={fix ? undefined : "new-request"}>
          <Icon icon={AddIcon} className="size-4" />{fix?.label ?? t("bar.new")}
        </BlockedButton>
        {block.line && <span data-slot="blocked-line" aria-hidden="true" className="pointer-events-none absolute top-full right-0 mt-0.5 text-caption whitespace-nowrap text-fg-3 max-xl:hidden">{t(block.line)}</span>}
      </span>
      {dialog}
    </>
  );
}

/** The decision bell (PRD 12.4, item 4): the count Home's badge shows, a short list, one click to the Decision card. */
export function DecisionBell() {
  const t = useT();
  const { q } = useBar();
  const [open, setOpen] = useState(false);
  const total = q.data?.needsAction.total;
  const items = q.data?.needsAction.items.slice(0, BELL_MAX) ?? [];
  const label = total ? waitingText(t, total) : t("bar.bell");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="icon" data-slot="decision-bell" aria-label={label} title={label} className="relative size-9 shrink-0">
          <Icon icon={AlertsIcon} className="size-4" />
          {!!total && <span aria-hidden="true" className="absolute -top-2 -right-2"><CountBadge className="bg-action text-action-fg">{total > 99 ? "99+" : total}</CountBadge></span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t("bar.bell")} className="grid w-96 gap-1 p-2">
        <h2 className="px-2 pt-1 pb-1 text-title-3">{t("bar.bell")}</h2>
        {q.isError ? <p className="px-2 pb-2 text-body-sm text-fg-2">{t("bar.bellFailed")}</p>
          : !items.length ? <p className="px-2 pb-2 text-body-sm text-fg-2">{t("bar.bellEmpty")}</p>
          : <ul className="grid gap-0.5">
            {items.map((c) => (
              <li key={`${c.runId}-${c.gate}`}>
                <Link href={withFrom(decisionHref(c.runId), "decisions")} onClick={() => setOpen(false)} className="grid gap-0.5 rounded-md px-2 py-1.5 hover:bg-tray">
                  <span className="truncate text-body-sm text-fg">{c.title}</span>
                  {/* Less text (PRD 0.57): a dot and the gate word, a folder and the project, a clock and the wait. */}
                  <MetaRow>
                    <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-fg"><span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />{t(`home4.kind.${c.gate}`)}</span>
                    <MetaItem tip={false} icon={FolderIcon} label={t("meta.project", { name: c.projectName })}>{c.projectName}</MetaItem>
                    <MetaItem tip={false} icon={TimeIcon} label={t("needs.waited", { ago: durText(t, c.waitingMs) })}>{ageWords(t, c.waitingMs)}</MetaItem>
                  </MetaRow>
                </Link>
              </li>
            ))}
          </ul>}
        {!!total && total > items.length && <Link href="/aidlc" onClick={() => setOpen(false)} className="px-2 py-1.5 text-body-sm text-primary hover:underline">{t("bar.bellMore", { n: total - items.length })}</Link>}
      </PopoverContent>
    </Popover>
  );
}

const waitingText = (t: T, n: number) => t(n === 1 ? "bar.bellLabelOne" : "bar.bellLabel", { n });
/** Home's count in the sidebar (PRD 12.4): the same number as the bell; its words for screen readers. */
export function DecisionBadge() {
  const t = useT();
  const total = useBar().q.data?.needsAction.total;
  if (!total) return null;
  // Sidebar v4 (PRD 0.83): the decision dot of the logo in --brand-accent, pulsing while decisions wait, and the number
  // as plain text (not a filled bubble); its words for screen readers.
  const n = total > 99 ? "99+" : String(total);
  return <><span aria-hidden="true" className="flex items-center gap-1.5 text-caption font-medium text-fg tabular"><span className="size-1.5 rounded-full bg-brand-accent motion-safe:animate-pulse" />{n}</span><span className="sr-only">{waitingText(t, total)}</span></>;
}

/** Sidebar v4: the open requests (runs not ended) in the picker's scope, beside Requests. */
export function RequestsBadge() {
  const n = useBar().q.data?.tiles.openRequests;
  return n ? <span aria-hidden="true" className="text-caption text-fg-3 tabular">{n}</span> : null;
}

/** Sidebar v4: how many projects the viewer has, beside Projects. */
export function ProjectsBadge() {
  const n = useBar().projects.length;
  return n ? <span aria-hidden="true" className="text-caption text-fg-3 tabular">{n}</span> : null;
}

/** The role on the sidebar's name card: Superadmin, which stands above all, then the viewer's highest AI-DLC role, else their account's own roles. */
export function AidlcRole() {
  const t = useT();
  const { user } = useAuth();
  const role = cardRole(useBar().projects);
  if (isSuperadmin(user.roles)) return <>{SUPERADMIN_ROLE}</>;
  return <>{role ? t(`projectRole.${role}`) : user.roles.join(", ") || t("bar.noRole")}</>;
}
