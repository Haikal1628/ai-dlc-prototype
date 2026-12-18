"use client";
import { useState, type ReactNode } from "react";
import type { Limit, Step } from "@starterkit/shared/aidlc/run";
import { Segmented } from "@starterkit/ui/ds";
import { networkOf } from "../network";
import type { RailRole } from "../role-rail";
import { useT } from "../i18n/lang";
import { NetworkView, type DeskDetail } from "./network-view";
import { RunStepper } from "./run-stepper";

type View = "stepper" | "network";

/**
 * A run's flow (PRD §12.5, §12.10): the title, one meta line under it (run id in mono · project · path, plain words, no
 * badge above the title, design-system §5.8), the "Now" sentence, and a Stepper | Network toggle; Stepper is the
 * default (FR-UI-23). The network's desks come from the same steps and limits as the stepper.
 */
export function RunFlow({ title, runRef, project, light, now, steps, limits, rail, cost, parked, details, network, decides, mine = false, heading = true, onSeeWork, onOpenDecision, initial = "stepper", stepper }: {
  title: string; runRef: string; project: string; light: boolean; now: ReactNode; steps: readonly Step[];
  limits: { ci: Limit; rework: Limit; replan: Limit };
  /** The run's role rail: the network draws the eight agents from it (v2); without it the conditional roles are not assigned. */
  rail?: readonly RailRole[];
  cost: { spentUsd: number; capUsd: number }; parked: number;
  details?: Readonly<Record<string, DeskDetail>>;
  /** A network drawn by hand instead of from the steps: the decision 13 example only. */
  network?: Parameters<typeof NetworkView>[0]["network"];
  /** The person a parked run waits on (the park's `by`). */
  decides?: "Owner" | "Approver";
  /** The viewer may take the decision the run waits on: only then does a waiting desk say "your turn". */
  mine?: boolean;
  /** The title and meta line; off where the page header above already says them (the run page). */
  heading?: boolean;
  onSeeWork: (deskId: string) => void; onOpenDecision?: (deskId: string) => void; initial?: View;
  /** Request detail v2 (PRD 0.76): the page's own Stepper in place of the checklist. */
  stepper?: ReactNode;
}) {
  const t = useT();
  const [view, setView] = useState<View>(initial);
  const nowText = typeof now === "string" ? now : "";
  return (
    <div className="grid gap-4">
      <div className={heading ? "flex flex-wrap items-start justify-between gap-4" : "flex flex-wrap items-center justify-between gap-4"}>
        {/* On the run page the header already says the state (PRD 0.57): the path moves here, the "Now" line goes. */}
        {!heading && <span className="text-body-sm text-fg-3">{t(light ? "path.light" : "path.full")}</span>}
        {heading && <div className="grid min-w-0 gap-1">
          <h2 className="text-title-2 text-fg">{title}</h2>
          <p className="m-0 flex flex-wrap items-center gap-x-2 text-body-sm text-fg-3">
            <span className="font-mono">{runRef}</span>
            <span>{project}</span>
            <span>{t(light ? "path.light" : "path.full")}</span>
          </p>
        </div>}
        <Segmented label={t("net.view.label")} value={view} onChange={setView}
          options={[{ value: "stepper", label: t("net.view.stepper") }, { value: "network", label: t("net.view.network") }]} />
      </div>
      {heading && <p className="m-0 border-l-2 border-progress-ink pl-3 text-body text-fg"><span className="font-medium">{t("net.now")}</span> · {now}</p>}
      {view === "stepper"
        ? stepper ?? <RunStepper steps={steps} limits={limits} />
        : <NetworkView legend={heading} network={network ?? networkOf(steps, limits, { ...(decides ? { decides } : {}), mine, ...(rail ? { rail } : {}) })} now={nowText} cost={cost} parked={parked} details={details}
            onSeeWork={onSeeWork} onOpenDecision={onOpenDecision} />}
    </div>
  );
}
