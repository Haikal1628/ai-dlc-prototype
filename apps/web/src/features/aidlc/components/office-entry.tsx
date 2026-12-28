"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isDeployEffect, limits, steps, type RunState } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { builderFields } from "../detail-model";
import { stood } from "../run-place";
import { PICK_START, officeFocus, pickAuto, pickNext, pickOf, pickRun, pickTop, urgentOf } from "../office-focus";
import { OFFICE_ROLE } from "../office-layout";
import { restScene } from "../office-model";
import { useOfficeRun } from "../office-run";
import { useT } from "../i18n/lang";
import { useAidlcHomeData } from "../use-aidlc-home";
import { useAidlcLive, useAidlcWorkingNow } from "../use-aidlc";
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
  const home = useAidlcHomeData(project ?? undefined);
  const running = useAidlcWorkingNow();
  const [chosen, setChosen] = useState(PICK_START);
  const loaded = !!home.data && !!running.data;
  const list = loaded ? officeFocus({ cards: home.data!.needsAction.items, running: running.data!.items, project }) : [];
  const ids = list.map((x) => x.runId);
  // Settled at render: the run on screen stays until the viewer moves it; one that ended hands back to automatic.
  const pick = pickOf(chosen, ids);
  const at = list.find((x) => x.runId === pick.shown) ?? null;
  const { data: d, words, log, project: projectName, pending, failed } = useOfficeRun(at);
  // A run that became more urgent: a small notice, never a jump (§12.12.5).
  const urgent = list.find((x) => x.runId === urgentOf(pick, ids));
  const runs: OfficeRuns | undefined = at ? {
    at: ids.indexOf(at.runId) + 1, total: list.length, next: () => setChosen(pickNext(pick, ids)),
    others: list.filter((x) => x !== at), pick: (id) => setChosen(pickRun(pick, ids, id)),
    auto: pick.manual ? () => setChosen(pickAuto(pick, ids)) : null,
    urgent: urgent ? { name: urgent.name, show: () => setChosen(pickTop(pick, ids)) } : null,
  } : undefined;
  const common = { screen, runs, onClose: screen.close, title: at?.title ?? "", run: at?.name ?? "" };
  // Always beside the layer, so that a run arriving never builds the office again.
  const live = at && <Live key={at.spaceId} space={at.spaceId} />;
  if (!at || !d || !words) {
    return <>{live}<OfficeLayer {...common} from={{ scene: restScene() }} pending={!loaded || pending} note={failed ? t("office.failed") : undefined} narration={!loaded || pending ? t("office.loading") : failed ? "" : t("office.stage.rest")} /></>;
  }
  const run = d.run as unknown as RunState;
  const recorded = d.source === "recorded", policy = ruledBy(d.rules), s = steps(stood(run, recorded));
  const go = (query = "") => { screen.close(); router.push(`/aidlc/requests/${encodeURIComponent(at.runId)}${query}`); };
  return (
    <>{live}<OfficeLayer {...common} place={{ space: at.spaceId, id: at.runId }} pending={pending} from={{ steps: s, limits: limits(run, policy), net: { run, log, mine: false, recorded, policy, newest: log.length > 0 }, applying: run.applying && !isDeployEffect(run.applying) ? run.applying.kind : null,
      builderLabel: builderFields(run).map((f) => t(`plan.field.${f}`)).join(" · ") || null }}
      narration={words.line.text} project={projectName} waiting={d.waitingFor}
      cost={{ spentUsd: run.log.reduce((n, e) => n + (e.cost ?? 0), 0) }}
      onSeeWork={(who) => go(`?work=${OFFICE_ROLE[who]}`)} onOpenDecision={() => go()} /></>
  );
}

/** The space's run stream while one of its runs is on screen, as on the run page: the office moves when the run does. */
function Live({ space }: { space: string }) { useAidlcLive(space); return null; }
