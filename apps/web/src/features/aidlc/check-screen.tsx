"use client";
import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CHECK_STEPS } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { ChunkBoundary, EmptyState, Notice, Panel, Segmented } from "@starterkit/ui/ds";
import { NumberTween, useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { NotFoundIcon, RefreshIcon, SecureIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LoadingShape } from "@/components/route-skeleton";
import { type HeaderAction, PageHeader } from "@/components/shell/page-header";
import { api, isNotFound } from "@/lib/client/api";
import { AIDLC_KEY, aidlcCheck } from "@/lib/shared/queries";
import { going, removable, whereOf } from "./checks-list";
import { markedOf, passed, stepsOf, timeOf, type CheckEvent } from "./checks-model";
import { CheckFlow } from "./components/check-flow";
import { CheckResult } from "./components/check-result";
import { Kpi, KpiBox, Ring } from "./components/run-kpis";
import { StaleNotice } from "./components/stale-notice";
import { stateArt } from "./components/state-art";
import { useT } from "./i18n/lang";
import { AIDLC_CHECK_SHAPE } from "./shapes";
import { useNow } from "./store";
import { useBack } from "./use-back";
import { useCheck, useCheckLog } from "./use-checks";

const CheckStartDialog = dynamic(() => import("./check-dialogs").then((m) => m.CheckStartDialog), { ssr: false });
const LIST = "/aidlc/security";

function Bare({ title, children }: { title: string; children: ReactNode }) {
  const back = useBack();
  return <div className="grid gap-section"><PageHeader title={title} back={back} /><Panel>{children}</Panel></div>;
}

/** One security check (PRD 19.9): while it goes, what it does; then its report, and the way to have its findings fixed. */
export function AidlcCheckScreen({ id }: { id: string }) {
  const t = useT(), q = useCheck(id), log = useCheckLog(id, q.data?.state), skeleton = useDelayedFlag(!q.data && !q.error);
  if (isNotFound(q.error)) return (
    <Bare title={t("checks.notFound")}><EmptyState icon={NotFoundIcon} art={stateArt("missing")} title={t("checks.notFound")} description={t("checks.notFoundText")}
      action={<Button asChild variant="secondary"><Link href={LIST}>{t("checks.toList")}</Link></Button>} /></Bare>
  );
  if (q.error && !q.data) return (
    <Bare title={t("checks.title")}><div className="grid justify-items-start gap-3"><p role="alert" className="m-0 text-body text-fg">{t("checks.loadFailed")}</p>
      <Button variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button></div></Bare>
  );
  if (!q.data || skeleton) return <LoadingShape sections={AIDLC_CHECK_SHAPE} shown={skeleton} />;
  return <Shown c={q.data} log={log} stale={q.isError ? <StaleNotice q={q} /> : null} />;
}

function Shown({ c, log, stale }: { c: SecurityCheckDto; log: ReturnType<typeof useCheckLog>; stale: ReactNode }) {
  const t = useT(), back = useBack(), router = useRouter(), qc = useQueryClient();
  const [tab, setTab] = useState<"result" | "flow" | null>(null), [again, setAgain] = useState(false);
  // Whoever watched it work stays where they are when it ends, with a button to the result; whoever opens a finished one sees its result.
  const [watched] = useState(() => going(c));
  const done = c.state === "done", shown = !done ? "flow" : tab ?? (watched ? "flow" : "result");
  const more: HeaderAction[] = [
    ...(c.can.again && !going(c) ? [{ label: t("checks.again"), menuOnly: true, onSelect: () => setAgain(true) }] : []),
    ...(removable(c) ? [{ label: t("checks.remove"), destructive: true as const, confirm: {
      title: t("checks.remove.title", { name: c.name }), description: t("checks.remove.text"), actionLabel: t("checks.remove"),
      onConfirm: async () => {
        await api(`/api/aidlc/security-checks/${encodeURIComponent(c.id)}`, { method: "DELETE" });
        toast.success(t("checks.removed"));
        router.push(LIST);
        // The page that is leaving must not ask for it again: it is gone.
        await qc.invalidateQueries({ queryKey: AIDLC_KEY, predicate: (x) => x.queryKey[1] !== aidlcCheck(c.id).key[1] && x.queryKey[1] !== "check-activity" });
      },
    } }] : []),
  ];
  return (
    <div className="grid gap-section">
      <PageHeader title={c.name} back={back} description={t("checks.startedBy", { where: whereOf(t, c), name: c.startedByName ?? t("checks.someone") })} more={more.length ? more : undefined}
        actions={done && watched && tab === null ? <Button data-help="check-result" onClick={() => setTab("result")}>{t("checks.seeResult")}</Button> : undefined} />
      {again && <ChunkBoundary><CheckStartDialog from={c} onClose={() => setAgain(false)} /></ChunkBoundary>}
      {stale}
      {c.state === "failed" && <Notice tone="error"><span>{t(`checks.fail.${c.failure ?? "failed"}`)}. {t(`checks.fix.${c.failure ?? "failed"}`)}</span></Notice>}
      {c.state === "pending" && <Notice tone={c.waits ? "warn" : "info"}><span>{t(c.waits === "archived" ? "checks.waitArchived" : c.waits ? "checks.waitStopped" : "checks.waitTurn")}</span></Notice>}
      {(done || c.state === "running") && <Kpis c={c} events={log.events} />}
      {done && <Segmented look="tabs" label={t("checks.tab.label")} value={shown} onChange={setTab} options={[{ value: "result", label: t("checks.tab.result") }, { value: "flow", label: t("checks.tab.flow") }]} />}
      {c.state === "running" || (shown === "flow" && c.state !== "pending") ? <CheckFlow check={c} log={log} /> : c.report ? <CheckResult key={c.id} check={c} report={c.report} /> : null}
    </div>
  );
}

const whole = (v: number) => String(Math.round(v));
function Kpis({ c, events }: { c: SecurityCheckDto; events: readonly CheckEvent[] }) {
  const t = useT(), now = useNow(), st = stepsOf(c), on = CHECK_STEPS.filter((s) => st[s] !== "off"), n = on.filter((s) => passed(st[s])).length, from = c.startedAt;
  const ms = from ? Math.max(0, (c.finishedAt ? Date.parse(c.finishedAt) : now) - Date.parse(from)) : 0, r = c.report, found = r ? r.findings.length : markedOf(events);
  const lost = r?.unchecked.filter((u) => u.why !== "notChosen").length ?? 0;
  return (
    <div className="stagger-children grid grid-cols-4 gap-4">
      <Kpi label={t("checks.kpi.steps")} lead={<Ring done={n} total={on.length} />}><NumberTween value={n} format={whole} countUp /> <span className="text-body-sm text-fg-3">{t("checks.kpi.of", { n: on.length })}</span></Kpi>
      <Kpi label={t(c.finishedAt ? "checks.kpi.took" : "checks.kpi.time")} lead={<KpiBox icon={TimeIcon} />}>{timeOf(t, ms)}</Kpi>
      <Kpi label={t(r ? "checks.kpi.found" : "checks.kpi.marked")} lead={<KpiBox icon={WarningIcon} />}><NumberTween value={found} format={whole} countUp />{!r && found > 0 && <span className="text-body-sm text-fg-3"> {t("checks.kpi.unsifted")}</span>}</Kpi>
      <Kpi label={t("checks.kpi.unchecked")} lead={<KpiBox icon={SecureIcon} />}>{r ? lost || t("checks.kpi.none") : t("checks.kpi.wait")}</Kpi>
    </div>
  );
}
