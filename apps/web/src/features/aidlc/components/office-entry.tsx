"use client";

import { builderFields } from "../detail-model";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { isDeployEffect, limits, steps, type RunState } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronRightIcon } from "@starterkit/ui/ui/icons";
import { networkOfRun } from "../network";
import { stood } from "../run-place";
import { PICK_START, officeFocus, pickAuto, pickNext, pickOf, pickTop, urgentOf, type FocusRun } from "../office-focus";
import { restScene } from "../office-model";
import { useT } from "../i18n/lang";
import { useAidlcHomeData } from "../use-aidlc-home";
import { useAidlcProject, useAidlcRun, useAidlcWorkingNow } from "../use-aidlc";
import type { OfficeScreenState } from "./office-screen";
import OfficeLayer from "./office-layer";

/**
 * The sidebar's "View in 3D" (PRD 0.93, §12.12.5), loaded once pressed: the run in focus by the urgency order, in the
 * project picker's scope, with its name and "Next run"; with no active run the office rests. The run page's own View in
 * 3D opens that run instead (run-flow.tsx).
 */
export default function OfficeEntry({ screen, project }: { screen: OfficeScreenState; project: string | null }) {
  const t = useT();
  const home = useAidlcHomeData(project ?? undefined);
  const running = useAidlcWorkingNow();
  const [chosen, setChosen] = useState(PICK_START);
  const loaded = !!home.data && !!running.data;
  const list = loaded ? officeFocus({ cards: home.data!.needsAction.items, running: running.data!.items, project }) : [];
  const ids = list.map((x) => x.runId);
  // Settled at render: the run on screen stays until the viewer moves it; one that ended hands back to automatic.
  const pick = pickOf(chosen, ids);
  const at = list.find((x) => x.runId === pick.shown) ?? null;
  if (!at) {
    return <OfficeLayer screen={screen} from={{ scene: restScene() }} narration={loaded ? t("office.stage.rest") : t("office.loading")} onClose={screen.close} />;
  }
  const urgent = list.find((x) => x.runId === urgentOf(pick, ids));
  const controls = <>
    {pick.manual && (
      <Button type="button" variant="secondary" className="shadow-overlay" data-slot="office-auto" onClick={() => setChosen(pickAuto(pick, ids))}>{t("office.backAuto")}</Button>
    )}
    {list.length > 1 && (
      <Button type="button" variant="secondary" className="shadow-overlay" data-slot="office-next-run" onClick={() => setChosen(pickNext(pick, ids))}>
        {t("office.nextRun")}<span className="text-caption text-fg-3">{t("office.runOf", { n: ids.indexOf(at.runId) + 1, total: list.length })}</span><Icon icon={ChevronRightIcon} />
      </Button>
    )}
  </>;
  // A run that became more urgent: a small notice, never a jump (§12.12.5).
  const notice = urgent ? (
    <p role="status" data-slot="office-urgent" className="m-0 flex items-center gap-2 rounded-md border border-line bg-card py-1 pr-1 pl-3 text-body-sm text-fg shadow-overlay">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-degraded-mark" />
      {t("office.urgent", { run: urgent.name })}
      <Button type="button" size="sm" variant="secondary" onClick={() => setChosen(pickTop(pick, ids))}>{t("office.showIt")}</Button>
    </p>
  ) : null;
  return <FocusedOffice key={at.runId} screen={screen} at={at} next={controls} notice={notice} />;
}

function FocusedOffice({ screen, at, next, notice }: { screen: OfficeScreenState; at: FocusRun; next: React.ReactNode; notice: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const q = useAidlcRun(at.spaceId, at.runId);
  const project = useAidlcProject(at.spaceId);
  const d = q.data;
  if (!d || !q.words) {
    return <OfficeLayer screen={screen} from={{ scene: restScene() }} narration={t("office.loading")} onClose={screen.close} extra={next} />;
  }
  const run = d.run as unknown as RunState;
  const recorded = d.source === "recorded", policy = ruledBy(d.rules), s = steps(stood(run, recorded));
  const name = `#${d.number} ${run.title}`;
  const open = () => { screen.close(); router.push(`/aidlc/requests/${encodeURIComponent(at.runId)}`); };
  const extra = <>
    <span data-slot="office-run" className="max-w-80 truncate rounded-md border border-line bg-card px-3 py-1.5 text-body-sm text-fg shadow-overlay" title={name}>{t("office.showing", { run: name })}</span>
    {next}
    {notice && <div className="basis-full">{notice}</div>}
  </>;
  return (
    <OfficeLayer screen={screen} from={{ steps: s, limits: limits(run, policy), net: networkOfRun(run, { recorded, policy }), applying: run.applying && !isDeployEffect(run.applying) ? run.applying.kind : null,
      builderLabel: builderFields(run).map((f) => t(`plan.field.${f}`)).join(" · ") || null }}
      narration={q.words.line.text} run={name} title={run.title} project={project.data?.name ?? ""}
      cost={{ spentUsd: run.log.reduce((n, e) => n + (e.cost ?? 0), 0) }}
      onClose={screen.close} onOpenDecision={open} extra={extra} />
  );
}
