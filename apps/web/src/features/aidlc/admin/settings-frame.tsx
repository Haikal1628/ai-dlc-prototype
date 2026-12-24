"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Panel } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { cn } from "@starterkit/ui/lib/cn";
import { formatTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { RefreshIcon, StopAiIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { PageHeader } from "@/components/shell/page-header";
import { useT } from "../i18n/lang";
import { onFailure } from "../kill-model";
import { killRow } from "../top-bar-model";
import { useBar } from "../top-bar";
import { useAidlcKill } from "../use-aidlc-kill";

export type SettingsTab = "rules" | "agents" | "history";
const TABS: readonly { tab: SettingsTab; href: string }[] = [
  { tab: "rules", href: "/aidlc/admin/policy" }, { tab: "agents", href: "/aidlc/admin/agents" }, { tab: "history", href: "/aidlc/admin/kill-history" },
];

/**
 * Settings' frame (Q12, PRD "Area admin", mockups ground-rules-results and settings-ai-helpers): the page header, the
 * organisation's kill switch card on top of every tab, and the tabs. Practice data is gone with PRD 1.25 (decision 34);
 * the kill switch's history is the third tab (PRD 0.84: the card stays "as the place for its history").
 */
export function SettingsFrame({ tab, children }: { tab: SettingsTab; children: ReactNode }) {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("admin.settings.title")} />
      <KillCard />
      <nav aria-label={t("admin.settings.tabs")} className="flex gap-6 border-b border-line">
        {TABS.map((x) => (
          <Link key={x.tab} href={x.href} aria-current={x.tab === tab ? "page" : undefined}
            className={x.tab === tab ? "-mb-px border-b-2 border-fg pb-2 text-body font-medium text-fg" : "-mb-px border-b-2 border-transparent pb-2 text-body text-fg-2 hover:text-fg"}>
            {t(`admin.settings.tab.${x.tab}`)}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}

/** The sidebar's Stop AI dialog, loaded on the first press. */
const KillDialog = dynamic(() => import("../kill-dialog").then((m) => m.KillDialog), { ssr: false });

/**
 * The organisation's kill switch (Q4, PRD 0.84 and 0.91): what it does now, and the one action. Stopping opens the
 * sidebar's Stop AI dialog with every project ticked; turning AI back on runs at once (not destructive, AGENTS §7) and
 * always announces its result. Its state is the one the sidebar reads (Home's summary), so both always agree.
 */
function KillCard() {
  const t = useT();
  const { q, projects } = useBar();
  const kill = useAidlcKill();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const org = q.data?.orgKill;
  const skeleton = useDelayedFlag(!org && !q.error);
  if (!org) {
    if (q.error) return (
      <Panel>
        <div data-slot="kill-card" className="flex flex-wrap items-center gap-3">
          <p role="alert" className="m-0 min-w-0 flex-1 text-body text-fg">{t("admin.kill.loadFailed")}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
        </div>
      </Panel>
    );
    return <Panel><div aria-busy={skeleton || undefined} className="grid gap-2">{skeleton && <><Skeleton className="h-5 w-72" /><Skeleton className="h-4 w-96" /></>}</div></Panel>;
  }
  // The sidebar's own rule (killRow): an app Admin stops and turns on the organisation's switch, a refusal is never success.
  const row = killRow(projects, org);
  async function turnOn() {
    setBusy(true);
    try {
      const missed = await kill(null, { on: false, reason: t("side.kill.onReason") });
      if (missed.length) toast.error(onFailure(t, missed, { org: true }));
      else toast.success(t("side.kill.on"));
    } finally { setBusy(false); }
  }
  return (
    <Panel>
      <div data-slot="kill-card" className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", org.on ? "bg-down-mark" : "bg-healthy-mark")} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p role="status" className="m-0 text-body font-medium text-fg">{t(org.on ? "admin.kill.on" : "admin.kill.off")}</p>
          <p className="m-0 text-body-sm text-fg-2">
            {org.on && org.at
              ? t(org.byName ? "side.kill.line" : "side.kill.lineSystem", { name: org.byName ?? "", time: formatTime(Date.parse(org.at)), reason: org.reason ?? "" })
              : t("admin.kill.offText")}
          </p>
        </div>
        {/* Turning on needs no project list, so an organisation without projects can still turn AI back on. */}
        {org.canChange && (org.on
          ? (
            <Button variant="secondary" pending={busy} onClick={() => void turnOn()}>
              <Icon icon={RefreshIcon} />{t("admin.kill.turnOn")}
            </Button>
          )
          : row && <Button variant="destructive" onClick={() => setOpen(true)}><Icon icon={StopAiIcon} />{t("admin.kill.stop")}</Button>)}
      </div>
      {open && row && (
        <KillDialog org={row.org} orgOn={org.on} selected={null} all onClose={() => setOpen(false)}
          targets={row.targets.map((p) => ({ id: p.id, spaceId: p.spaceId, name: p.name, running: p.running, stopped: !!p.kill, parts: p.parts.map((x) => x.name) }))} />
      )}
    </Panel>
  );
}
