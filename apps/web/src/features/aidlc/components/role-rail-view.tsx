"use client";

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

/**
 * See the work's role rail (PRD 0.66, replaces the stage pills in 0.69): every role on the run's rail (`roleRail`) as a circle on one
 * line, its name and a short state under it. At work: its glyph moves, a progress ring ("Task n of m") and a dot that
 * travels the line into it. Done: a green check. Not on the run: a small dashed circle. `still` (a gate waits): no motion.
 */
export function RoleRail({ rail, still }: { rail: readonly RailRole[]; still: boolean }) {
  const t = useT();
  // The line is brand-accent up to the last role reached (the one at work, or the last one done at a gate); --line after.
  const last = rail.findLastIndex((r) => REACHED.has(r.state));
  return (
    <ol aria-label={t("work.roles.label")} className="stagger-children grid auto-cols-fr grid-flow-col">
      {rail.map((r, i) => {
        const at = r.state === "now" && !still;
        const words = r.state === "done" ? t(DONE_WORD.has(r.agent) ? (`work.role.done.${r.agent}` as "work.role.done") : "work.role.done")
          : r.state === "now" ? (r.task != null && r.of != null ? t("work.role.task", { n: r.task, m: r.of }) : t("work.role.now"))
            : t(`work.role.${r.state}`);
        const filled = REACHED.has(r.state);
        const pct = r.task != null && r.of ? Math.round(((r.task - 1) / r.of) * 100) : 0;
        return (
          <li key={r.agent} data-slot="role-node" data-agent={r.agent} data-state={r.state} aria-current={r.state === "now" || r.state === "asking" || r.state === "stopped" ? "step" : undefined}
            className="group grid min-w-0 justify-items-center gap-2 text-center">
            <div className="relative flex h-16 w-full items-center justify-center">
              {i > 0 && <span aria-hidden="true" data-slot="role-line" data-to={r.agent} className={cn("absolute top-1/2 right-1/2 left-0 h-0.5 -translate-y-1/2", i <= last ? "bg-brand-accent" : "bg-line")} />}
              {i < rail.length - 1 && <span aria-hidden="true" className={cn("absolute top-1/2 right-0 left-1/2 h-0.5 -translate-y-1/2", i < last ? "bg-brand-accent" : "bg-line")} />}
              {/* The dot travelling the line into the role at work. */}
              {at && i > 0 && <span aria-hidden="true" data-slot="role-spark" className="absolute top-1/2 right-1/2 left-0 h-2 -translate-y-1/2 overflow-hidden"><span className="flex h-full w-full justify-end"><span className="size-2 rounded-full bg-brand-accent ring-4 ring-brand-accent/25" /></span></span>}
              <span aria-hidden="true" data-slot="role-circle"
                className={cn("relative z-10 grid place-items-center rounded-full",
                  r.state === "skipped" ? "size-8 border-2 border-dashed border-line bg-sheet text-fg-3"
                    : filled ? cn(r.state === "now" ? "size-14" : "size-12", roleFill(r.agent), "text-role-on") : "size-12 bg-card text-fg-3 inset-ring-2 inset-ring-line")}>
                <RoleGlyph agent={r.agent} raised={filled} size={r.state === "skipped" ? 14 : r.state === "now" ? 26 : 22} move={at ? "loop" : r.state === "done" && !still ? "once" : null} />
                {r.state === "now" && (
                  <svg data-slot="role-ring" viewBox="0 0 80 80" className="absolute -inset-2 size-18 -rotate-90 fill-none stroke-3">
                    <circle cx="40" cy="40" r="37" className="stroke-line" />
                    {pct > 0 && <circle cx="40" cy="40" r="37" pathLength={100} strokeDasharray={`${pct} 100`} strokeLinecap="round" className="role-arc stroke-brand-accent" />}
                  </svg>
                )}
                {r.state === "done" && (
                  <span data-slot="role-check" className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-card text-healthy-mark shadow-xs">
                    <Icon icon={CheckIcon} size={12} strokeWidth={2.5} />
                  </span>
                )}
              </span>
            </div>
            <span className={cn("text-caption text-balance", REACHED.has(r.state) && r.state !== "done" ? "font-medium text-fg" : "text-fg-2")}>{t.actor(r.agent)}</span>
            <span className="-mt-1.5 text-caption text-fg-3">{words}</span>
          </li>
        );
      })}
    </ol>
  );
}
