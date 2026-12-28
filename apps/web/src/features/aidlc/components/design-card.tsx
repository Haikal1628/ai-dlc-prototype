"use client";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { type ComponentProps, type ReactNode, useRef } from "react";
import { DESIGN_OFF, DESIGN_STATES, type DesignTheme } from "@starterkit/shared/aidlc/figma";
import type { AidlcDesignDto } from "@starterkit/shared/contracts/aidlc";
import { ErrorState, Panel } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon, ShowIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { failedWords, pictureOf, pictureUrl, spotFrom } from "../design-model";
import { type DesignSpotAt, isSystem, screenName, spotName, spotParam, SYSTEM_SPOT } from "../design-notes";
import { useT } from "../i18n/lang";
import { useRetryDesign } from "../use-retry-design";
import { useRunDesign } from "../use-run-design";
import { DesignPicture } from "./design-picture";
import { FigmaLink, TILE, TILE_PICTURE } from "./design-tile";
import { RoleAvatar } from "./role-avatar";
import { StaleNotice } from "./stale-notice";

const DesignViewer = dynamic(() => import("./design-viewer"), { ssr: false });
/** The card shows the design system and this many screens; the viewer has them all. */
const SHOWN = 3;

/**
 * The run's design in Figma (rancangan-figma.md, step 5; mockup penampil-desain): being drawn, not needed, failed, or its
 * pictures with the way into the viewer. Nothing when no design was asked for. What is open is in the address
 * (`?design=`), so it can be shared and Back closes it. `agentOff`: the UI/UX Designer is off, in the project or by an
 * Admin, so what waits or failed is not drawn until it is on.
 */
export default function DesignCard({ space, id, project, figmaUrl, agentOff, plan, notes }: {
  space: string; id: string; project: string; figmaUrl: string | null; agentOff: boolean;
  /** A new app's plan waits for its approval with this design: `waiting` for the drawing, or `part` of the Decision card. */
  plan?: "waiting" | "part"; notes?: ComponentProps<typeof DesignViewer>["notes"];
}) {
  const t = useT();
  const q = useRunDesign(space, id);
  const retry = useRetryDesign(space, id);
  const search = useSearchParams();
  const theme: DesignTheme = useTheme().resolvedTheme === "dark" ? "dark" : "light";
  const from = useRef<HTMLElement | null>(null);
  const Frame = plan === "part" ? Part : Panel;
  if (q.error && !q.data) return <Frame title={t("design.title")} size="roomy"><ErrorState title={t("design.loadFailed")} cause={t("design.loadFailedWhy")} onRetry={() => void q.refetch()} /></Frame>;
  const d = q.data?.design;
  // The plan waits and its drawing is not asked for yet: what is there, if anything, is the design of the plan before it.
  if (plan === "waiting" && d?.state !== "pending" && d?.state !== "running") return <div data-slot="run-design" data-state="pending">{waits(false)}</div>;
  // One made for a plan and not finished says nothing once that plan is decided or changed.
  if (!d || (d.basis === "design" && !plan && d.state !== "done")) return null;

  const go = (v: string | null, how: "pushState" | "replaceState") => {
    const p = new URLSearchParams(window.location.search);
    if (v === null) p.delete("design"); else p.set("design", v);
    const qs = p.toString();
    // The address only: nothing on the server changes with it, so the page is not asked for again on each arrow key.
    window.history[how](null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  };
  const open = (x: DesignSpotAt | null) => {
    from.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    go(spotParam(x), "pushState");
  };
  const at = d.state === "done" ? spotFrom(search.get("design"), d) : undefined;
  return (
    <>
      {q.error && <StaleNotice q={q} />}
      <div data-slot="run-design" data-state={d.state}>{body()}</div>
      {at !== undefined && <DesignViewer space={space} design={d} project={project} figmaUrl={figmaUrl} theme={theme} at={at} notes={notes}
        onAt={(x) => go(spotParam(x), x && at === null ? "pushState" : "replaceState")} onClose={() => go(null, "replaceState")} returnFocus={() => (from.current?.isConnected ? from.current : null)} />}
    </>
  );

  function waits(drawing: boolean) {
    return (
      <Panel title={t(drawing ? "design.drawing" : "design.waiting")} size="roomy" actions={drawing && <RoleAvatar actor="Designer" name={t.actor("Designer")} size={32} live />}>
        <p role="status" className="m-0 text-body text-fg-2">{t(drawing ? "design.drawingText" : agentOff ? "design.agentOff" : "design.waitingText")}{plan === "waiting" && ` ${t("design.thenDecide")}`}</p>
        {drawing && <div aria-hidden="true" className="mt-4 grid grid-cols-4 gap-4">{Array.from({ length: SHOWN + 1 }, (_, i) => <Skeleton key={i} className="aspect-8/5 rounded-md" />)}</div>}
      </Panel>
    );
  }
  function body() {
    if (d!.state === "pending" || d!.state === "running") return waits(d!.state === "running");
    if (d!.state === "skipped") {
      return (
        <Panel title={t(d!.reason === DESIGN_OFF ? "design.off" : "design.skipped")} size="roomy" actions={figmaUrl && <FigmaLink url={figmaUrl} />}>
          <p className="m-0 text-body text-fg-2">{t(d!.reason === DESIGN_OFF ? "design.offText" : "design.skippedText")}</p>
        </Panel>
      );
    }
    if (d!.state === "failed") {
      const words = failedWords(t, d!);
      return (
        <Frame title={t("design.title")} size="roomy">
          <div className="flex items-center gap-4 rounded-md bg-tray px-4 py-3.5">
            <div role="status" className="grid min-w-0 flex-1 gap-0.5 text-body text-fg-2">
              <p className="m-0 font-semibold text-fg">{words.title}</p>
              <p className="m-0">{words.text}</p>
              {(agentOff || !d!.mayRetry) && <p className="m-0">{t(agentOff ? "design.agentOff" : "design.whoCan")}</p>}
            </div>
            {figmaUrl && <FigmaLink url={figmaUrl} />}
            {d!.mayRetry && !agentOff && <Button size="sm" variant="secondary" pending={retry.busy} onClick={() => void retry.again()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>}
          </div>
        </Frame>
      );
    }
    return <Strip Frame={Frame} d={d!} space={space} theme={theme} onOpen={open} noted={new Set(Object.keys(notes?.all ?? {}).map((k) => k.split(".")[0]!))} />;
  }
}

/** The design as a part of the Decision card: its own heading and way in, without a card of its own. */
function Part({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; size?: "roomy"; children: ReactNode }) {
  return (
    <div className="grid gap-4 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-4">
        <div className="grid min-w-0 gap-0.5"><h4 className="m-0 text-label font-semibold text-fg">{title}</h4>{description && <p className="m-0 text-body-sm text-fg-2">{description}</p>}</div>
        {actions}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Strip({ Frame, d, space, theme, onOpen, noted }: { Frame: typeof Part | typeof Panel; d: AidlcDesignDto; space: string; theme: DesignTheme; onOpen: (x: DesignSpotAt | null) => void; noted: ReadonlySet<string> }) {
  const t = useT();
  const more = d.screens.length - SHOWN;
  return (
    <Frame title={t("design.title")} description={t("design.what")} size="roomy"
      actions={<Button variant="secondary" onClick={() => onOpen(null)}><Icon icon={ShowIcon} />{t("design.see")}</Button>}>
      <div className="grid grid-cols-4 gap-4">
        {[SYSTEM_SPOT, ...d.screens.slice(0, SHOWN).map((s): DesignSpotAt => ({ screen: s.id, state: "data" }))].map((x) => {
          const p = pictureOf(d, x, theme);
          return (
            <button key={x.screen} type="button" onClick={() => onOpen(x)} aria-label={t("design.openLarge", { s: spotName(t, d, x) })} className={TILE}>
              <span className={TILE_PICTURE}>{p && <DesignPicture key={p.id} look="tile" src={pictureUrl(space, d.id, p.id)} alt="" width={p.width} height={p.height} />}</span>
              <span className="flex items-center justify-between gap-2 text-body-sm">
                <span className="flex min-w-0 items-center gap-2 font-medium text-fg">
                  {noted.has(x.screen) && <span className="size-1.5 shrink-0 rounded-full bg-degraded-mark"><span className="sr-only">{t("design.notes.mine")}</span></span>}
                  <span className="truncate">{screenName(t, d, x.screen)}</span>
                </span>
                {!isSystem(x) && <span className="shrink-0 text-fg-3">{t("design.states", { n: String(DESIGN_STATES.length) })}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {(more > 0 || d.laterApp) && (
        <div className="mt-3 grid gap-1 text-body-sm text-fg-2">
          {more > 0 && <p className="m-0">{t("design.more", { n: String(more) })}</p>}
          {d.laterApp && <p className="m-0">{t("design.laterApp")}</p>}
        </div>
      )}
    </Frame>
  );
}
