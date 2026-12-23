"use client";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { Button } from "@starterkit/ui/ui/button";
import { HELP_TOGGLE } from "@/lib/shared/help-event";
import { createTipStore, tipFor, type Tip } from "../help";
import { useT } from "../i18n/lang";

/**
 * The first-time tip on a decision (U15, Q24, mockup bantuan.png 1): two sentences in the card's flow above its evidence, so it hides nothing (a person's first G2 is when Try it matters most), with Got it and How it
 * works, which opens the Help panel (or the Help page before the panel is on the page). Once per person per kind of
 * decision, kept in this browser; loaded on demand and never in the server's HTML, so nobody who has seen it gets a flash.
 */
export default function DecisionTip({ tip }: { tip: Tip }) {
  const t = useT();
  const [store] = useState(() => createTipStore(typeof window === "undefined" ? null : window.localStorage));
  const [shown, setShown] = useState(() => store.shouldShow(tip));
  if (!shown) return null;
  const { title, text } = tipFor(t, tip);
  const done = () => { store.dismiss(tip); setShown(false); };
  // As the sidebar's Help item: the panel once it is on the page, else (or with a modifier, for a new tab) the Help page.
  const how = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    done();
    if (!("helpReady" in document.documentElement.dataset)) return;
    e.preventDefault();
    window.dispatchEvent(new Event(HELP_TOGGLE));
  };
  return (
    <div role="note" aria-label={title} data-slot="decision-tip" className="grid gap-2 rounded-lg border border-line bg-tray p-4 animate-fade">
      <p className="m-0 text-body-sm font-semibold text-fg">{title}</p>
      <p className="m-0 text-body-sm text-fg-2">{text}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={done}>{t("ui.run.tip.dismiss")}</Button>
        <Button asChild size="sm" variant="ghost"><Link href="/aidlc/help" onClick={how}>{t("ui.run.tip.how")}</Link></Button>
      </div>
    </div>
  );
}
