"use client";
import type { CheckStep } from "@starterkit/shared/aidlc/security-check";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { CodeIcon, FleetIcon, FolderIcon, KeyIcon, RoleSecurityIcon, SystemIcon } from "@starterkit/ui/ui/icons";
import type { Shown } from "../checks-model";
import { useT } from "../i18n/lang";
import { RoleAvatar } from "./role-avatar";

export const CHECK_ICON: Record<CheckStep, IconData> = { copy: FolderIcon, secrets: KeyIcon, code: CodeIcon, libraries: FleetIcon, review: RoleSecurityIcon };
/** A step's small dot; its words always stand beside it. */
export const CHECK_MARK: Record<Shown, string> = { done: "bg-healthy-mark", partly: "bg-degraded-mark", unchecked: "bg-degraded-mark", running: "bg-progress-mark", waiting: "border border-fg-4", off: "border border-dashed border-fg-4" };

/** Who does a step: the Security Engineer's own face, a tool's grey disc. */
export function CheckFace({ step, size = 40, live }: { step: CheckStep; size?: 32 | 40; live?: boolean }) {
  const t = useT();
  return step === "review"
    ? <RoleAvatar actor="Security" name={t.actor("Security")} size={size} live={live} glyph={<Icon icon={RoleSecurityIcon} size={size / 2} strokeWidth={2} />} />
    : <span aria-hidden="true" className={cn("relative grid shrink-0 place-items-center rounded-full bg-tray text-fg-2", size === 40 ? "size-10" : "size-8")}><Icon icon={step === "copy" ? SystemIcon : CHECK_ICON[step]} size={size / 2} />
      {live && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 animate-pulse rounded-full bg-healthy-mark ring-2 ring-card" />}</span>;
}
