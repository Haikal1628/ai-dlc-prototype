"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { limits, steps, type RunState } from "@starterkit/shared/aidlc/run";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronRightIcon } from "@starterkit/ui/ui/icons";
import { networkOf } from "../network";
import { officeFocus, type FocusRun } from "../office-focus";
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
  const [i, setI] = useState(0);
  const loaded = !!home.data && !!running.data;
  const list = loaded ? officeFocus({ cards: home.data!.needsAction.items, running: running.data!.items, project }) : [];
  const at = list.length ? list[i % list.length]! : null;
  if (!at) {
    return <OfficeLayer screen={screen} from={{ scene: restScene() }} narration={loaded ? t("office.stage.rest") : t("office.loading")} onClose={screen.close} />;
  }
  const next = list.length > 1 ? (
    <Button type="button" variant="secondary" className="shadow-overlay" data-slot="office-next-run" onClick={() => setI((n) => (n + 1) % list.length)}>
      {t("office.nextRun")}<span className="text-caption text-fg-3">{t("office.runOf", { n: (i % list.length) + 1, total: list.length })}</span><Icon icon={ChevronRightIcon} />
    </Button>
  ) : null;
  return <FocusedOffice key={at.runId} screen={screen} at={at} next={next} />;
}

function FocusedOffice({ screen, at, next }: { screen: OfficeScreenState; at: FocusRun; next: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const q = useAidlcRun(at.spaceId, at.runId);
  const project = useAidlcProject(at.spaceId);
  const d = q.data;
  if (!d || !q.words) {
    return <OfficeLayer screen={screen} from={{ scene: restScene() }} narration={t("office.loading")} onClose={screen.close} extra={next} />;
  }
  const run = d.run as unknown as RunState;
  const s = steps(run);
  const name = `#${d.number} ${run.title}`;
  const open = () => { screen.close(); router.push(`/aidlc/requests/${encodeURIComponent(at.runId)}`); };
  const extra = <>
    <span data-slot="office-run" className="max-w-80 truncate rounded-md border border-line bg-card px-3 py-1.5 text-body-sm text-fg shadow-overlay" title={name}>{t("office.showing", { run: name })}</span>
    {next}
  </>;
  return (
    <OfficeLayer screen={screen} from={{ steps: s, net: networkOf(s, limits(run)), applying: run.applying?.kind ?? null }}
      narration={q.words.line.text} run={name} title={run.title} project={project.data?.name ?? ""}
      cost={{ spentUsd: run.log.reduce((n, e) => n + (e.cost ?? 0), 0), capUsd: project.data?.caps.runUsd ?? 0 }}
      onClose={screen.close} onOpenDecision={open} extra={extra} />
  );
}
