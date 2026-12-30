"use client";
import { useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Button } from "@starterkit/ui/ui/button";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Limit, Step } from "@starterkit/shared/aidlc/run";
import { ChunkBoundary, Segmented } from "@starterkit/ui/ds";
import type { Network } from "../network";
import type { RunNetwork } from "../run-network";
import { useT } from "../i18n/lang";
import type { DeskDetail, LogState, NetworkPeople } from "./network-view";
import { LazyShape } from "./lazy-shape";
import { useOfficeScreen } from "./office-screen";

/** The 3D office (PRD §12.12): its code, its model and three.js download only once "View in 3D" is pressed (AGENTS.md §9). */
const OfficeLayer = dynamic(() => import("./office-layer"), { ssr: false });
// The stepper is the default view; the network drawing arrives when chosen (bundle budget, lazy-parts.test.ts).
const NetworkView = dynamic(() => import("./network-view").then((m) => m.RunNetworkView), { ssr: false, loading: () => <LazyShape h={320} /> });

type View = "stepper" | "network";

/**
 * A run's flow (PRD §12.5, §12.10): the title, one meta line under it (run id in mono · project · path, plain words, no
 * badge above the title, design-system §5.8), the "Now" sentence, and a Stepper | Network toggle; Stepper is the
 * default (FR-UI-23). The network's desks come from the same steps and limits as the stepper.
 */
export function RunFlow({ title, runRef, project, light, now, steps, limits, network, cost, details, people, log, logState, wholeFrom, onRetryLog, heading = true, frame, onSeeWork, onOpenDecision, initial = "stepper", stepper, applying = null, builderLabel = null, waiting, drawing }: {
  title: string; runRef: string; project: string; light: boolean; now: ReactNode; steps: readonly Step[];
  limits: { ci: Limit; rework: Limit; replan: Limit };
  /** The run its network is read from once drawn (or a ready network); without it, what the steps and limits alone say. */
  network?: Network | RunNetwork;
  cost: { spentUsd: number };
  details?: Readonly<Record<string, DeskDetail>>;
  /** The requester's and the approving Admin's names, where the page knows them. */
  people?: NetworkPeople;
  /** The run's events: what each network line carried. `logState`: whether they are all here, with how to try again. */
  log?: readonly RunEvent[]; logState?: LogState; wholeFrom?: number; onRetryLog?: () => void;
  /** The title and meta line; off where the page header above already says them (the run page). */
  heading?: boolean;
  onSeeWork: (deskId: string) => void; onOpenDecision?: (deskId: string) => void; initial?: View;
  /** A decision's effect the worker has yet to apply (the run's `applying`): the 3D office shows it decided. */
  applying?: "start" | "rebase" | "lock" | "merge" | null;
  /** The kinds of work on the Software Engineer's desk in the 3D office (pesanan C3), in words. */
  builderLabel?: string | null;
  /** The steps view, the page's own (request detail v2, PRD 0.76). */
  stepper: ReactNode;
  /** Who decides now: the 3D office names them. */
  waiting?: { you: boolean; names: readonly string[] } | null;
  /** Its design is still being drawn: the 3D office shows the UI/UX Designer at it, and nobody is asked yet. */
  drawing?: boolean;
  /** The run page (run-rapi): its card, with the path, Stepper | Network and View in 3D in the card's head. */
  frame?: (tools: ReactNode, body: ReactNode) => ReactNode;
}) {
  const t = useT();
  const [view, setView] = useState<View>(initial);
  // Never remembered: the page always opens in 2D (§12.12). "View in 3D" goes straight to full screen (PRD 0.90); leaving
  // it returns to the view it left, with the focus on the button.
  const openBtn = useRef<HTMLButtonElement>(null);
  const screen = useOfficeScreen(openBtn);
  // From inside the office, the 2D views it points to are under it: close it first.
  const leave = <A extends unknown[]>(f?: (...a: A) => void) => f && ((...a: A) => { screen.close(); f(...a); });
  const nowText = typeof now === "string" ? now : "";
  const tools = (
    <div className="flex flex-wrap items-center gap-2">
      {frame && <span className="mr-2 text-body-sm text-fg-3">{t(light ? "path.light" : "path.full")}</span>}
      <Segmented label={t("net.view.label")} value={view} onChange={setView}
        options={[{ value: "stepper", label: t("net.view.stepper") }, { value: "network", label: t("net.view.network") }]} />
      <Button ref={openBtn} type="button" variant="secondary" data-slot="office-open" onClick={screen.open}>{t("office.open")}</Button>
    </div>
  );
  const body = (
    <>
      {heading && <p className="m-0 border-l-2 border-progress-ink pl-3 text-body text-fg"><span className="font-medium">{t("net.now")}</span> · {now}</p>}
      {screen.host && <OfficeLayer screen={screen} from={{ steps, limits, net: network, applying, builderLabel, drawing }} narration={nowText} said={details}
        onClose={screen.close} run={`${runRef} ${title}`} title={title} project={project} cost={cost} waiting={waiting} logState={logState} onRetryLog={onRetryLog}
        onSeeWork={leave(onSeeWork)} onOpenDecision={leave(onOpenDecision)} />}
      {view === "stepper"
        ? stepper
        : <ChunkBoundary><NetworkView network={network} steps={steps} limits={limits} now={nowText} cost={cost} details={details} people={people} log={log} logState={logState} wholeFrom={wholeFrom} onRetryLog={onRetryLog}
            onSeeWork={onSeeWork} onOpenDecision={onOpenDecision} /></ChunkBoundary>}
    </>
  );
  if (frame) return frame(tools, <div className="grid gap-4">{body}</div>);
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
        {tools}
      </div>
      {body}
    </div>
  );
}
