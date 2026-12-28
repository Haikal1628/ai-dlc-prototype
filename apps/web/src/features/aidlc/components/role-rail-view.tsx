"use client";

import { useState } from "react";
import type { Agent } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import {
  CheckIcon, RoleArchitectIcon, RoleBusinessAnalystIcon, RoleDesignerIcon, RoleEngineerIcon, RoleQaIcon, RoleSecurityIcon,
  RoleSystemAnalystIcon, RoleTestAutomationIcon,
} from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import type { RailRole } from "../role-rail";
import { roleFill } from "./role-avatar";

/** Each role's glyph (PRD 0.66): a magnifier, a document, layers, a pen, a flask, </>, a shield, a checklist. */
export const ROLE_ICON: Record<Agent, IconData> = {
  BusinessAnalyst: RoleBusinessAnalystIcon, Planner: RoleSystemAnalystIcon, Architect: RoleArchitectIcon, Designer: RoleDesignerIcon,
  TestAutomation: RoleTestAutomationIcon, Builder: RoleEngineerIcon, Security: RoleSecurityIcon, QA: RoleQaIcon,
};

/**
 * A role's glyph with its own motion (base.css `[data-role-move]`, by `data-role`): `loop` while the role works, `once`
 * when a done role appears (and again on hover), none otherwise. Reduced motion: none at all.
 */
/** Drawn thick and, on its role's fill (`raised`), with a short shadow under the glyph alone (PRD 12.10.1, 19 Dec 2026). */
export function RoleGlyph({ agent, move, size, raised = true }: { agent: Agent; move: "loop" | "once" | null; size: number; raised?: boolean }) {
  return (
    <span data-slot="role-glyph" data-role={agent} className={cn("grid place-items-center", raised && "drop-shadow-role-icon")}>
      <Icon icon={ROLE_ICON[agent]} size={size} strokeWidth={2.3} data-role={agent} {...(move ? { "data-role-move": move } : {})} />
    </span>
  );
}

/** The roles whose finished part has its own word (PRD 0.66 examples); the others say Done. */
const DONE_WORD = new Set<Agent>(["Planner", "Designer", "TestAutomation"]);
const REACHED = new Set<RailRole["state"]>(["done", "now", "asking", "stopped"]);

/** Whether a key event's target is a rail circle whose name is showing: there Escape closes the name, not the sheet. */
export const railTipShowing = (target: EventTarget | null) => !!(target as Element | null)?.closest?.('[data-slot="role-node"] button[data-tip]');

/**
 * See the work's role rail (PRD 0.66, replaces the stage pills in 0.69), mini in the one 52 px bar (v4, 1.17): every role on
 * the run's rail (`roleRail`) as a small circle on one line, no words under it. Each circle is a button named with its role
 * and state; the name shows on hover, on keyboard focus and on a click (Alvien, 21 Dec 2026). At work: its glyph moves and a
 * progress ring ("Task n of m") rings it. Done: a green check. Not on the run: a small dashed circle. `still` (a gate
 * waits): no motion.
 */
export function RoleRail({ rail, still }: { rail: readonly RailRole[]; still: boolean }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  // Escape hides a name shown by hover or focus too, until the pointer or the focus leaves (WCAG 1.4.13); `focus` tells
  // the sheet a name is showing, so that Escape closes the name and not the sheet (`data-tip`, work-dialog.tsx).
  const [focus, setFocus] = useState<string | null>(null);
  const [hushed, setHushed] = useState<string | null>(null);
  // The line is brand-accent up to the last role reached (the one at work, or the last one done at a gate); --line after.
  const last = rail.findLastIndex((r) => REACHED.has(r.state));
  return (
    <ol aria-label={t("work.roles.label")} className="stagger-children flex h-13 w-95 min-w-72 shrink items-center">
      {rail.map((r, i) => {
        const at = r.state === "now" && !still;
        const words = r.state === "done" ? t(DONE_WORD.has(r.agent) ? (`work.role.done.${r.agent}` as "work.role.done") : "work.role.done")
          : r.state === "now" ? (r.task != null && r.of != null ? t("work.role.task", { n: r.task, m: r.of }) : t("work.role.now"))
            : t(`work.role.${r.off ? "off" : r.state}`);
        const name = `${t.actor(r.agent)} · ${words}`;
        const filled = REACHED.has(r.state);
        const pct = r.task != null && r.of ? Math.round(((r.task - 1) / r.of) * 100) : 0;
        return (
          <li key={r.agent} data-slot="role-node" data-agent={r.agent} data-state={r.state} aria-current={r.state === "now" || r.state === "asking" || r.state === "stopped" ? "step" : undefined}
            className="relative flex h-full min-w-0 flex-1 items-center justify-center">
            {i > 0 && <span aria-hidden="true" data-slot="role-line" data-to={r.agent} className={cn("absolute top-1/2 right-1/2 left-0 h-0.5 -translate-y-1/2", i <= last ? "bg-brand-accent" : "bg-line")} />}
            {i < rail.length - 1 && <span aria-hidden="true" className={cn("absolute top-1/2 right-0 left-1/2 h-0.5 -translate-y-1/2", i < last ? "bg-brand-accent" : "bg-line")} />}
            <button type="button" aria-label={name} data-tip={open === r.agent || (focus === r.agent && hushed !== r.agent) || undefined}
              onClick={() => { setHushed(null); setOpen((o) => (o === r.agent ? null : r.agent)); }}
              onFocus={() => setFocus(r.agent)} onBlur={() => { setOpen(null); setFocus(null); setHushed(null); }} onMouseLeave={() => setHushed((x) => (x === r.agent ? null : x))}
              onKeyDown={(e) => { if (e.key === "Escape") { setOpen(null); setHushed(r.agent); } }}
              className="group relative z-10 grid place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sheet">
              <span aria-hidden="true" data-slot="role-circle"
                className={cn("relative grid place-items-center rounded-full transition-transform duration-(--dur-fast)", open === r.agent && "scale-108",
                  r.state === "skipped" ? "size-5.5 border-2 border-dashed border-line bg-sheet text-fg-3"
                    : filled ? cn(r.state === "now" ? "size-8.5" : "size-7", roleFill(r.agent), "text-role-on") : "size-7 bg-card text-fg-3 inset-ring-2 inset-ring-line")}>
                <RoleGlyph agent={r.agent} raised={filled} size={r.state === "skipped" ? 12 : 14} move={at ? "loop" : r.state === "done" && !still ? "once" : null} />
                {r.state === "now" && (
                  <svg data-slot="role-ring" viewBox="0 0 80 80" className="absolute -inset-1.25 size-11 -rotate-90 fill-none stroke-4">
                    <circle cx="40" cy="40" r="37" className="stroke-line" />
                    {pct > 0 && <circle cx="40" cy="40" r="37" pathLength={100} strokeDasharray={`${pct} 100`} strokeLinecap="round" className="role-arc stroke-brand-accent" />}
                  </svg>
                )}
                {r.state === "done" && (
                  <span data-slot="role-check" className="absolute -right-0.75 -bottom-0.75 grid size-3 place-items-center rounded-full bg-card text-healthy-mark shadow-xs">
                    <Icon icon={CheckIcon} size={8} strokeWidth={3} />
                  </span>
                )}
              </span>
              {/* The name: the button's own name for screen readers; drawn under the circle on hover, focus or a click. */}
              {/* Shown, it takes the pointer, so moving onto it keeps it open; hidden, it lets clicks through to the panel below. */}
              <span aria-hidden="true" data-slot="role-tip" data-open={open === r.agent || undefined}
                className={cn("pointer-events-none absolute top-full left-1/2 z-20 mt-2 -translate-x-1/2 rounded-md bg-card px-2.5 py-1.5 text-caption whitespace-nowrap text-fg opacity-0 shadow-overlay ring-1 ring-line transition-opacity duration-(--dur-fast) data-open:pointer-events-auto data-open:opacity-100",
                  hushed !== r.agent && "group-hover:pointer-events-auto group-hover:opacity-100 group-focus-visible:pointer-events-auto group-focus-visible:opacity-100")}>{name}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
