"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import type { ReleaseBlock } from "@starterkit/shared/aidlc/deploy";
import { Icon } from "@starterkit/ui/ui/icon";
import { WarningIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { useAidlcHomeData } from "../use-aidlc-home";

const LINK = "w-fit font-medium text-fg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid";

/**
 * Why the last release did not start (PRD 19.6 R-1, R-2), first on the release card: who has the address, or which keys are
 * missing, that production is as it was, and what to do. Another project's page is linked only for someone who can open it.
 */
export function ReleaseHold({ block, keysHref }: { block: ReleaseBlock; keysHref?: string }) {
  const t = useT();
  const other = block.kind === "address" ? block.project : undefined;
  const mine = useAidlcHomeData().data?.projects.some((p) => p.id === other?.id) ?? false;
  const say = (title: string, next: string, link?: ReactNode) => (
    <section data-slot="g3-hold" role="status" className="flex items-start gap-3 rounded-lg bg-tray p-4">
      <Icon icon={WarningIcon} size={16} className="mt-0.5 shrink-0 text-degraded-ink" />
      <div className="grid min-w-0 gap-1 text-body-sm text-fg-2">
        <p className="m-0 text-body font-medium text-fg">{title}</p>
        {block.kind === "address" && <p className="m-0 font-mono text-fg-3 [overflow-wrap:anywhere]">{block.address}</p>}
        <p className="m-0">{t("g3.hold.nothing")} {next}</p>
        {link}
      </div>
    </section>
  );
  if (block.kind === "keys") {
    return say(t(block.keys.length === 1 ? "g3.hold.key" : "g3.hold.keys", { keys: block.keys.join(", ") }), t("g3.hold.keysNext"),
      keysHref && <Link href={keysHref} className={LINK}>{t("deployKeys.open")}</Link>);
  }
  if (!other) return say(t("g3.hold.program"), t("g3.hold.programNext"));
  return say(t("g3.hold.project", { name: other.name }), t(mine ? "g3.hold.projectNext" : "g3.hold.projectAsk", { name: other.name }),
    mine && <Link href={`/aidlc/projects/${other.id}`} className={LINK}>{t("g3.hold.open", { name: other.name })}</Link>);
}
