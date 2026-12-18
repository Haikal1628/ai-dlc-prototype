"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { useTheme } from "next-themes";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowLeftIcon } from "@starterkit/ui/ui/icons";
import { usePrefersReducedMotion } from "@starterkit/ui/motion";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";
import { deskRole } from "../network";
import { OFFICE_ROLE } from "../office-layout";
import { OFFICE_WHO, type OfficeDoing, type OfficeScene, type OfficeWho } from "../office-model";
import { bubbleOf, type Said } from "../office-walk";
import type { Office } from "../office/office-scene";
import { OfficeStill } from "./office-still";

/** What the stage area shows: the scene, or the still picture with why (reduced motion, no WebGL, a failed load). */
type Mode = "loading" | "scene" | "still" | "noWebgl" | "failed";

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
 */
export default function OfficeView({ scene, narration, said = {}, onClose }: { scene: OfficeScene; narration: string; said?: Said; onClose: () => void }) {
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

  useEffect(() => {
    if (reduced || !gl) return;
    let live = true;
    import("../office/office-scene").then((m) => {
      if (!live || !host.current) return;
      office.current = m.createOffice(host.current, { dark });
      office.current.show(latest.current.scene, latest.current.speaker);
      setLoaded("scene");
    }).catch(() => { if (live) setLoaded("failed"); });
    return () => { live = false; office.current?.dispose(); office.current = null; };
  }, [reduced, gl, dark]);

  // The bubble's box exists only once the scene is on screen: hand it to the scene then.
  useEffect(() => { if (mode === "scene") office.current?.follow(bubbleEl.current); }, [mode]);

  const note = mode === "still" ? t("office.still") : mode === "noWebgl" ? t("office.noWebgl") : mode === "failed" ? t("office.failed") : null;
  const present = OFFICE_WHO.filter((w) => scene.who[w].place !== "out");
  return (
    <section data-slot="office" data-mode={mode} aria-labelledby="office-stage" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="office-stage" className="m-0 text-title-3 text-fg">{t(`office.stage.${scene.stage}`)}</h3>
        <Button type="button" variant="secondary" onClick={onClose} data-slot="office-close">
          <Icon icon={ArrowLeftIcon} />{t("office.close")}
        </Button>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="relative overflow-hidden rounded-lg border border-line bg-tray">
          <div ref={host} data-slot="office-canvas" aria-hidden="true" className={cn("aspect-[36/21.5] w-full", mode !== "scene" && mode !== "loading" && "hidden")} />
          {mode === "scene" && (
            <div ref={bubbleEl} data-slot="office-bubble" aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 pb-2">
              {bubble && <SpeechBubble key={bubble.key} who={bubble.who} name={deskRole(t, { role: OFFICE_ROLE[bubble.who] })} text={bubble.text} />}
            </div>
          )}
          {mode !== "scene" && (
            <div className={mode === "loading" ? "absolute inset-0 grid place-items-center p-4" : "p-4"}>
              <OfficeStill scene={scene} className={mode === "loading" ? "opacity-60" : undefined} />
            </div>
          )}
          {mode === "loading" && <p role="status" className="absolute bottom-3 left-3 m-0 text-caption text-fg-3">{t("office.loading")}</p>}
        </div>
        <aside aria-labelledby="office-roster" className="grid content-start gap-2">
          <h4 id="office-roster" className="m-0 text-label text-fg">{t("office.roster")}</h4>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {present.map((w) => (
              <li key={w} data-who={w} className="grid text-body-sm">
                <span className="flex items-center gap-2 text-fg"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[scene.who[w].doing])} />{deskRole(t, { role: OFFICE_ROLE[w] })}</span>
                <span className="pl-4 text-caption text-fg-3">{t(`office.place.${scene.who[w].place}`)} · {t(`office.doing.${scene.who[w].doing}`)}</span>
              </li>
            ))}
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
      {note && <p className="m-0 text-body-sm text-fg-3" data-slot="office-note">{note}</p>}
      <p className="m-0 border-l-2 border-progress-ink pl-3 text-body text-fg" aria-live="polite"><span className="font-medium">{t("net.now")}</span> · {narration}</p>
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
