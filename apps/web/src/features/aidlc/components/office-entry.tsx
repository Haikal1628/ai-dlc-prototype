"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isDeployEffect, limits, steps, type RunState } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { builderFields } from "../detail-model";
import { stood } from "../run-place";
import { PICK_START, pickAuto, pickNext, pickOf, pickRun, urgentOf, walkOf } from "../office-focus";
import { OFFICE_ROLE } from "../office-layout";
import { restScene } from "../office-model";
import { useOfficeRun, useOfficeRuns } from "../office-run";
import { useT } from "../i18n/lang";
import { useAidlcLive } from "../use-aidlc";
import type { OfficeScreenState } from "./office-screen";
import type { OfficeRuns } from "./office-view";
import OfficeLayer from "./office-layer";

/**
 * The sidebar's "View in 3D" (PRD 0.93, §12.12.5), loaded once pressed: the run in focus by the urgency order, in the
 * project picker's scope, with "Next run" and the others in the ⋯ menu; with no active run the office rests. One office
 * for all of them: another run changes who is where, never builds the scene again. The run page's own View in 3D opens
 * that run instead (run-flow.tsx).
 */
export default function OfficeEntry({ screen, project }: { screen: OfficeScreenState; project: string | null }) {
  const t = useT(), router = useRouter();
  const { runs: active, failed: unread } = useOfficeRuns(project), list = active ?? [], loaded = !!active || unread;
  const [chosen, setPick] = useState(PICK_START);
  // Kept as soon as the runs are here (adjusted during render): from then on the run on screen stays until the viewer moves it.
  const pick = active ? pickOf(chosen, list) : chosen, at = pick.shown;
  if (pick !== chosen) setPick(pick);
  const { data: d, words, log, drawing, project: projectName, pending, failed } = useOfficeRun(at);
  // A run that became more urgent: a small notice, never a jump (§12.12.5).
  const urgent = urgentOf(pick, list), walk = walkOf(pick, list);
  const runs: OfficeRuns | undefined = at ? {
    at: walk.findIndex((x) => x.runId === at.runId) + 1, total: walk.length, next: () => setPick(pickNext(pick, list)),
    others: list.filter((x) => x.runId !== at.runId), pick: (id) => setPick(pickRun(pick, list, id)),
    auto: pick.manual && list.length ? () => setPick(pickAuto(list)) : null,
    urgent: urgent ? { name: urgent.name, show: () => setPick(pickAuto(list)) } : null,
  } : undefined;
  const common = { screen, runs, onClose: screen.close, title: at?.title ?? "", run: at?.name ?? "" };
  // Always beside the layer, so that a run arriving never builds the office again.
  const live = at && <Live key={at.spaceId} space={at.spaceId} />;
  if (!at || !d || !words) {
    return <>{live}<OfficeLayer {...common} from={{ scene: restScene() }} pending={!loaded || pending} note={failed || unread ? t("office.failed") : undefined} narration={!loaded || pending ? t("office.loading") : failed || unread ? "" : t("office.stage.rest")} /></>;
  }
  const run = d.run as unknown as RunState;
  const recorded = d.source === "recorded", policy = ruledBy(d.rules), s = steps(stood(run, recorded));
  const go = (query = "") => { screen.close(); router.push(`/aidlc/requests/${encodeURIComponent(at.runId)}${query}`); };
  return (
    <>{live}<OfficeLayer {...common} place={{ space: at.spaceId, id: at.runId }} pending={pending} logState={log.failed ? "failed" : log.missing ? "partial" : log.items.length ? "ready" : "loading"} onRetryLog={log.retry} from={{ steps: s, limits: limits(run, policy), net: { run, log: log.items, mine: false, recorded, policy, newest: log.items.length > 0 && !log.missing }, applying: run.applying && !isDeployEffect(run.applying) ? run.applying.kind : null,
      drawing, builderLabel: builderFields(run).map((f) => t(`plan.field.${f}`)).join(" · ") || null }}
      narration={words.line.text} project={projectName} waiting={d.waitingFor}
      cost={{ spentUsd: run.log.reduce((n, e) => n + (e.cost ?? 0), 0) }}
      onSeeWork={(who) => go(`?work=${OFFICE_ROLE[who]}`)} onOpenDecision={() => go()} /></>
  );
}

/** The space's run stream while one of its runs is on screen, as on the run page: the office moves when the run does. */
function Live({ space }: { space: string }) { useAidlcLive(space); return null; }
