import type { Actor } from "@starterkit/shared/aidlc/run";
import type { ReactNode } from "react";
import { cn } from "@starterkit/ui/lib/cn";

/** An agent's own fill (--role-*, the same in both themes). */
const ROLE: Partial<Record<Actor, string>> = {
  BusinessAnalyst: "bg-role-ba", Planner: "bg-role-sa", Architect: "bg-role-arch", Designer: "bg-role-ux",
  TestAutomation: "bg-role-ta", Builder: "bg-role-se", Security: "bg-role-sec", QA: "bg-role-qa",
};
/** A role's solid fill with the ink that reads on it: white on an agent's own; a person's or the system's grey gets lighter in the dark, so its ink is the page's colour. */
export const roleFill = (actor: Actor): string => (ROLE[actor] ? `${ROLE[actor]} text-role-on` : "bg-cat-slate text-bg");
const SIZE = { 32: "size-8 text-caption", 40: "size-10 text-label" } as const;
/** Codes where initials would collide (mockup jaring-delapan-peran): Security Engineer vs Software Engineer, QA Automation vs QA. */
const CODE: Partial<Record<Actor, string>> = { Security: "SC", TestAutomation: "TA" };
const initials = (actor: Actor, name: string) => CODE[actor] ?? name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/**
 * See the work's role avatar (mockup intip-pekerjaan B, see-the-work): a solid disc in the role's hue with its initials,
 * and with `live` a green dot that pulses (opacity only; still under reduced motion). Decorative: the role is in words.
 * `glyph`: the role's icon in place of the initials (See the work's header, PRD 0.66), moving with the rail's role.
 */
export function RoleAvatar({ actor, name, size = 40, live = false, glyph }: { actor: Actor; name: string; size?: 32 | 40; live?: boolean; glyph?: ReactNode }) {
  return (
    <span aria-hidden="true" data-slot="work-avatar"
      className={cn("relative grid shrink-0 place-items-center rounded-full font-semibold", SIZE[size], roleFill(actor))}>
      {glyph ?? initials(actor, name)}
      {live && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 animate-pulse rounded-full bg-healthy-mark ring-2 ring-card" />}
    </span>
  );
}
