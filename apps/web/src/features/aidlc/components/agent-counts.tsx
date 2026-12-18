"use client";

import { AgentIcon, PersonIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { MetaItem, MetaRow } from "./meta";
import { Count } from "./count";

/**
 * What a project's AI is doing now (Less text, PRD 0.57): a person icon with the requests waiting for a person and an
 * agent icon with the requests an agent works on, each hidden at 0, the words for screen readers and the tooltip; with
 * nothing either way it says so. Its own file: the bar's bell imports `meta` on every page, these icons stay out of it.
 */
export function AgentCounts({ running, waiting }: { running: number; waiting: number }) {
  const t = useT();
  if (!running && !waiting) return <span className="text-body-sm text-fg-3">{t("plain.agents.idle")}</span>;
  return (
    <MetaRow>
      <MetaItem icon={PersonIcon} label={t("plain.agents.waiting", { n: waiting })} hidden={!waiting}><Count value={waiting} /></MetaItem>
      <MetaItem icon={AgentIcon} label={t("plain.agents.working", { n: running })} hidden={!running}><Count value={running} /></MetaItem>
    </MetaRow>
  );
}
