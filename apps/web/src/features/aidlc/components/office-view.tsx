"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowLeftIcon, ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { usePrefersReducedMotion } from "@starterkit/ui/motion";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";
import { deskRole } from "../network";
import { boxOver, stepDesk } from "../office-camera";
import { officeCard } from "../office-card";
import { dashOf } from "../office-dash";
import { useAidlcHomeData } from "../use-aidlc-home";
import { OFFICE_ROLE } from "../office-layout";
import { OFFICE_WHO, type OfficeDoing, type OfficeScene, type OfficeWho } from "../office-model";
import { bubbleOf, type Said } from "../office-walk";
import type { Office, Pickable } from "../office/office-scene";
import { OfficeStill } from "./office-still";

/** What the stage area shows: the scene, or the still picture with why (reduced motion, no WebGL, a failed load). */
type Mode = "loading" | "scene" | "still" | "noWebgl" | "failed";
type Agent = Exclude<OfficeWho, "owner" | "approver">;
const isAgent = (w: OfficeWho): w is Agent => w !== "owner" && w !== "approver";

const DOT: Record<OfficeDoing, string> = { work: "bg-progress-mark", wait: "bg-degraded-mark", idle: "bg-unknown-mark" };
/** The speaker's dot in the bubble: an agent's role colour, a person neutral (as the still picture's figures). */
const ROLE_DOT: Record<OfficeWho, string> = {
  owner: "bg-fg-3", approver: "bg-fg-3", ba: "bg-role-ba", planner: "bg-role-sa", architect: "bg-role-arch", designer: "bg-role-ux",
  testauto: "bg-role-ta", builder: "bg-role-se", security: "bg-role-sec", qa: "bg-role-qa",
};

function webgl(): boolean {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

/**
 * The 3D office (PRD §12.12), opened only by "View in 3D" (this file reaches the page through next/dynamic, ssr: false,
 * and the scene's three.js only through import() once it mounts). The scene, or its still picture, in a card; the stage,
 * the "Now" sentence, who is where and the way back are HTML outside the canvas (keyboard, screen readers, 400% zoom).
 * The one speech bubble (§12.12.3) is HTML too, kept over the speaker's head by the scene: a line of the run's log
 * (`said`, the desks' latest lines), typed word by word once (§12.12.7, `typed-text`); the same line beside the
 * roster as "Last said" for the still view and screen readers.
 *
 * Cameras (§12.12.6, §12.12.7): the top view, down to the table on a person's turn; a desk's POV from a click on it or
 * its agent, the roster, or Previous / Next desk, with a small panel (never a full-screen one) and "Open full view"; a
 * click on the Owner walking in follows them to the table, with Skip. Esc or "Back to top view" returns. Pointing at
 * someone or a desk, or focusing them in the roster, shows the hover card: role, status, run (`officeCard`).
 */
export default function OfficeView({ scene, narration, said = {}, status = {}, run = "", title = "", project = "", cost = { spentUsd: 0, capUsd: 0 }, onSeeWork, onOpenDecision, onClose, extra }: {
  scene: OfficeScene; narration: string; said?: Said;
  /** Before the desk buttons: the sidebar's entry shows the run on screen and "Next run" there (PRD 0.93). */
  extra?: ReactNode;
  /** Each desk's status in words with its counter (network `deskStatus`), for the hover card and the roster. */
  status?: Partial<Record<OfficeWho, string>>;
  /** The run in a few words ("#3 Add a due date"). */
  run?: string;
  /** The request's title, its project and its cost against the run's cap, for the wall screen (§12.12.7a). */
  title?: string; project?: string; cost?: { spentUsd: number; capUsd: number };
  onSeeWork?: (who: OfficeWho) => void; onOpenDecision?: (who: OfficeWho) => void; onClose: () => void;
}) {
  const t = useT();
  const reduced = usePrefersReducedMotion();
  const dark = useTheme().resolvedTheme === "dark";
  const host = useRef<HTMLDivElement>(null);
  const office = useRef<Office | null>(null);
  const bubbleEl = useRef<HTMLDivElement>(null);
  const bubble = bubbleOf(scene, said);
  const speaker = bubble?.who ?? null;
  const latest = useRef({ scene, speaker });
  useEffect(() => { latest.current = { scene, speaker }; office.current?.show(scene, speaker); }, [scene, speaker]);
  // This view only ever renders in the browser (next/dynamic, ssr: false), so WebGL can be asked once, at the first render.
  const [gl] = useState(webgl);
  const [loaded, setLoaded] = useState<"loading" | "scene" | "failed">("loading");
  const mode: Mode = reduced ? "still" : !gl ? "noWebgl" : loaded;

  const [hover, setHover] = useState<{ who: Pickable; at: { x: number; y: number } } | null>(null);
  /** The camera is in front of the wall screen. */
  const [atDash, setAtDash] = useState(false);
  // The wall screen shows Home's numbers for today: the same query and cache entry as Home and the bar.
  const home = useAidlcHomeData();
  const dash = dashOf(t, home.data ?? null, { title, project, stage: scene.stage, cost });
  const dashKey = JSON.stringify(dash);
  /** The desk whose POV the camera shows, or the person whose panel is open. */
  const [panel, setPanel] = useState<OfficeWho | null>(null);
  const [following, setFollowing] = useState(false);
  const roster = useRef(new Map<OfficeWho, HTMLButtonElement>());
  const opener = useRef<HTMLElement | null>(null);

  const inspect = (w: Pickable) => {
    if (!opener.current) opener.current = document.activeElement as HTMLElement | null;
    if (w === "dash") { setPanel(null); setAtDash(true); office.current?.aim({ kind: "dash" }); return; }
    setAtDash(false);
    setPanel(w);
    office.current?.aim(isAgent(w) ? { kind: "desk", who: w } : { kind: "auto" });
  };
  const back = () => {
    office.current?.aim({ kind: "auto" });
    setPanel(null);
    setFollowing(false);
    setAtDash(false);
    const to = opener.current;
    opener.current = null;
    if (to?.isConnected) to.focus();
  };
  const pick = useRef(inspect);
  useEffect(() => { pick.current = inspect; });

  useEffect(() => {
    if (reduced || !gl) return;
    let live = true;
    import("../office/office-scene").then((m) => {
      if (!live || !host.current) return;
      office.current = m.createOffice(host.current, {
        dark,
        onHover: (who, at) => setHover(who && at ? { who, at } : null),
        onPick: (who) => pick.current(who),
        onFollowStart: () => { setPanel(null); setFollowing(true); },
        onFollowEnd: () => setFollowing(false),
      });
      office.current.show(latest.current.scene, latest.current.speaker);
      setLoaded("scene");
    }).catch(() => { if (live) setLoaded("failed"); });
    return () => { live = false; office.current?.dispose(); office.current = null; };
  }, [reduced, gl, dark]);

  // Draw the wall screen once the scene is up, and again whenever its words change.
  const dashRef = useRef(dash);
  useEffect(() => { dashRef.current = dash; });
  useEffect(() => { if (mode === "scene") office.current?.dash(dashRef.current); }, [mode, dashKey]);

  // The bubble's box exists only once the scene is on screen: hand it to the scene then.
  useEffect(() => { if (mode === "scene") office.current?.follow(bubbleEl.current); }, [mode]);

  // Esc belongs to the office's screen (PRD 0.90): it closes the office back to 2D. A desk's POV, a panel, the cinematic
  // and the wall screen each return to the top view by their own button.

  const note = mode === "still" ? t("office.still") : mode === "noWebgl" ? t("office.noWebgl") : mode === "failed" ? t("office.failed") : null;
  const present = OFFICE_WHO.filter((w) => scene.who[w].place !== "out");
  const card = (w: OfficeWho) => officeCard(t, scene, w, { status: status[w], run });
  const live = mode === "scene";
  const step = (by: 1 | -1) => inspect(stepDesk(panel && isAgent(panel) ? panel : null, by));
  const shown = hover && !panel && !following && !atDash ? hover : null;
  // The hover card is placed like the bubble (boxOver): over the head, kept inside the canvas.
  const hoverEl = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = hoverEl.current, box = host.current;
    if (!el || !box || !shown) return;
    const at = boxOver({ ...shown.at, behind: false }, { w: el.offsetWidth, h: el.offsetHeight }, { w: box.clientWidth, h: box.clientHeight });
    if (at) el.style.transform = `translate(${at.x}px, ${at.y}px)`;
  });
  return (
    <section data-slot="office" data-mode={mode} aria-labelledby="office-stage" className="relative size-full overflow-hidden bg-tray">
      <div className="absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-3 p-4">
        <h3 id="office-stage" className="m-0 rounded-md border border-line bg-card px-3 py-1.5 text-title-3 text-fg shadow-overlay">{t(`office.stage.${scene.stage}`)}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {extra}
          {live && <>
            <Button type="button" variant="secondary" onClick={() => step(-1)} data-slot="office-desk-prev"><Icon icon={ChevronLeftIcon} />{t("office.deskPrev")}</Button>
            <Button type="button" variant="secondary" onClick={() => step(1)} data-slot="office-desk-next">{t("office.deskNext")}<Icon icon={ChevronRightIcon} /></Button>
          </>}
          <Button type="button" variant="secondary" onClick={onClose} data-slot="office-close" className="shadow-overlay">
            <Icon icon={ArrowLeftIcon} />{t("office.close")}
          </Button>
        </div>
      </div>
      <div className="absolute inset-0">
        <div className="absolute inset-0">
          <div ref={host} data-slot="office-canvas" aria-hidden="true" className={cn("size-full", mode !== "scene" && mode !== "loading" && "hidden")} />
          {live && (
            <div ref={bubbleEl} data-slot="office-bubble" aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 pb-2">
              {bubble && <SpeechBubble key={bubble.key} who={bubble.who} name={deskRole(t, { role: OFFICE_ROLE[bubble.who] })} text={bubble.text} />}
            </div>
          )}
          {live && shown && (
            <div ref={hoverEl} data-slot="office-hover" aria-hidden="true" className="pointer-events-none absolute top-0 left-0 pb-2">
              {shown.who === "dash" ? <HoverCard who={null} title={t("office.dash.hover")} lines={[]} /> : <HoverCard who={shown.who} {...card(shown.who)} />}
            </div>
          )}
          {live && following && (
            <div data-slot="office-following" className="absolute top-20 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-md border border-line bg-card py-1 pr-1 pl-3 shadow-overlay">
              <span className="text-body-sm text-fg">{t("office.following")}</span>
              <Button type="button" size="sm" variant="secondary" onClick={back}>{t("office.skip")}<Icon icon={ArrowRightIcon} /></Button>
            </div>
          )}
          {live && atDash && (
            <div data-slot="office-dash-back" className="absolute top-20 left-4">
              <DashBack onBack={back} />
            </div>
          )}
          {live && panel && (
            <DeskPanel who={panel} {...card(panel)} said={said[panel]?.recent?.[0]?.text ?? null}
              turn={scene.chair === panel}
              onBack={back}
              onSeeWork={isAgent(panel) && onSeeWork ? () => onSeeWork(panel) : undefined}
              onOpenDecision={scene.chair === panel && onOpenDecision ? () => onOpenDecision(panel) : undefined}
              onReplay={panel === "owner" && scene.who.owner.place === "table" ? () => office.current?.replay() : undefined} />
          )}
          {mode !== "scene" && (
            <div className="absolute inset-0 grid place-items-center px-80 py-24">
              <OfficeStill scene={scene} className={mode === "loading" ? "opacity-60" : undefined} />
            </div>
          )}
          {mode === "loading" && <p role="status" className="absolute top-20 left-4 m-0 rounded-md bg-card px-3 py-1.5 text-caption text-fg-3 shadow-overlay">{t("office.loading")}</p>}
        </div>
        <div className="pointer-events-none absolute top-20 right-4 bottom-20 z-10 flex items-start">
        <aside aria-labelledby="office-roster" className="scroll-quiet pointer-events-auto grid max-h-full w-72 content-start gap-2 overflow-y-auto rounded-lg border border-line bg-card p-3 shadow-overlay">
          <h4 id="office-roster" className="m-0 text-label text-fg">{t("office.roster")}</h4>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {present.map((w) => {
              const c = card(w);
              const lines = <>
                <span className="flex items-center gap-2 text-fg"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[scene.who[w].doing])} />{c.title}</span>
                <span className="pl-4 text-caption text-fg-3">{c.lines.join(" · ")}</span>
              </>;
              return (
                <li key={w} data-who={w} className="grid text-body-sm">
                  {live ? (
                    <button type="button" ref={(el) => { if (el) roster.current.set(w, el); else roster.current.delete(w); }}
                      aria-label={t("office.inspect", { who: c.title })} aria-describedby={`office-card-${w}`}
                      aria-pressed={panel === w}
                      className={cn("-mx-1.5 grid rounded-sm px-1.5 py-0.5 text-left hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", panel === w && "bg-tray")}
                      onFocus={() => { const at = office.current?.where(w); if (at) setHover({ who: w, at }); }}
                      onBlur={() => setHover(null)}
                      onClick={() => inspect(w)}>
                      {lines}
                      <span id={`office-card-${w}`} className="sr-only">{c.lines.join(". ")}</span>
                    </button>
                  ) : lines}
                </li>
              );
            })}
          </ul>
          {bubble && (
            <p className="m-0 grid gap-0.5 text-body-sm" data-slot="office-said">
              <span className="text-caption text-fg-3">{t("office.said")}</span>
              <span className="text-fg"><span className="font-medium">{deskRole(t, { role: OFFICE_ROLE[bubble.who] })}</span> · {bubble.text}</span>
            </p>
          )}
          <p className="m-0 flex items-center gap-2 text-body-sm text-fg-2" data-slot="office-ci-text">
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", scene.ci === "pass" ? "bg-healthy-mark" : scene.ci === "fail" ? "bg-down-mark" : scene.ci === "run" ? "bg-progress-mark" : "bg-unknown-mark")} />
            {t(`office.ci.${scene.ci}`)}
          </p>
        </aside>
        </div>
      </div>
      <div className="absolute right-80 bottom-4 left-4 z-10 grid justify-items-start gap-2">
        {note && <p className="m-0 rounded-md bg-card px-3 py-1.5 text-body-sm text-fg-3 shadow-overlay" data-slot="office-note">{note}</p>}
        <p className="m-0 rounded-md border-l-2 border-progress-ink bg-card px-3 py-2 text-body text-fg shadow-overlay" aria-live="polite"><span className="font-medium">{t("net.now")}</span> · {narration}</p>
      </div>
    </section>
  );
}

/** The bubble over a speaker's head: their role with its dot, then the line, typed one word after another (CSS only). */
function SpeechBubble({ who, name, text }: { who: OfficeWho; name: string; text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <div className="grid max-w-64 gap-0.5 rounded-md border border-line bg-card px-3 py-2 shadow-overlay">
      <span className="flex items-center gap-1.5 text-caption text-fg-2"><span className={cn("size-2 shrink-0 rounded-full", ROLE_DOT[who])} />{name}</span>
      <span className="typed-text text-body-sm text-fg">
        {words.map((w, i) => <Fragment key={i}>{i > 0 && " "}<span data-word style={{ "--i": i } as CSSProperties}>{w}</span></Fragment>)}
      </span>
    </div>
  );
}

/** The hover card over someone's head (§12.12.7): role with its dot, then status, run, and a turn. Mirrors the roster. */
function HoverCard({ who, title, lines }: { who: OfficeWho | null; title: string; lines: string[] }) {
  return (
    <div className="grid max-w-64 gap-0.5 rounded-md border border-line bg-card px-3 py-2 shadow-overlay">
      <span className="flex items-center gap-1.5 text-label text-fg">{who && <span className={cn("size-2 shrink-0 rounded-full", ROLE_DOT[who])} />}{title}</span>
      {lines.map((l, i) => <span key={i} className="text-caption text-fg-2">{l}</span>)}
    </div>
  );
}

/**
 * The small panel of a desk's POV, or of a person (§12.12.6, §12.12.7): the card's words, the desk's latest line, and the
 * ways on: the full 2D view, the decision, the Owner's arrival again, and back to the top view (also Esc).
 */
function DeskPanel({ who, title, lines, said, turn, onBack, onSeeWork, onOpenDecision, onReplay }: {
  who: OfficeWho; title: string; lines: string[]; said: string | null; turn: boolean;
  onBack: () => void; onSeeWork?: () => void; onOpenDecision?: () => void; onReplay?: () => void;
}) {
  const t = useT();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, [who]);
  return (
    <div role="region" aria-labelledby="office-panel-title" data-slot="office-panel" data-who={who}
      className="absolute bottom-20 left-4 grid w-80 gap-2 rounded-lg border border-line bg-card p-3 shadow-overlay">
      <div className="flex items-start justify-between gap-2">
        <h4 id="office-panel-title" className="m-0 flex items-center gap-1.5 text-label text-fg"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", ROLE_DOT[who])} />{title}</h4>
        <Button ref={first} type="button" size="sm" variant="ghost" onClick={onBack} aria-label={t("office.back")}><Icon icon={CloseIcon} /></Button>
      </div>
      <ul className="m-0 grid list-none gap-0.5 p-0">
        {lines.map((l, i) => <li key={i} className="text-body-sm text-fg-2">{l}</li>)}
      </ul>
      {said && <p className="m-0 grid gap-0.5 text-body-sm"><span className="text-caption text-fg-3">{t("office.said")}</span><span className="text-fg">{said}</span></p>}
      <div className="flex flex-wrap gap-2">
        {turn && onOpenDecision && <Button type="button" size="sm" variant="link" onClick={onOpenDecision}>{t("office.openDecision")}<Icon icon={ArrowRightIcon} /></Button>}
        {onSeeWork && <Button type="button" size="sm" variant="link" onClick={onSeeWork}>{t("office.fullView")}<Icon icon={ArrowRightIcon} /></Button>}
        {onReplay && <Button type="button" size="sm" variant="secondary" onClick={onReplay}><Icon icon={RefreshIcon} />{t("office.replay")}</Button>}
        <Button type="button" size="sm" variant="secondary" onClick={onBack}><Icon icon={ArrowLeftIcon} />{t("office.back")}</Button>
      </div>
    </div>
  );
}

/** In front of the wall screen (§12.12.7a): one way back to the office, focused so Enter or Esc returns. */
function DashBack({ onBack }: { onBack: () => void }) {
  const t = useT();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return <Button ref={ref} type="button" size="sm" variant="secondary" onClick={onBack} className="shadow-overlay"><Icon icon={ArrowLeftIcon} />{t("office.dash.back")}</Button>;
}
