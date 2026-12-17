"use client";

import type { PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import { AvatarStack } from "@starterkit/ui/ds";
import { TimeIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { ageWords } from "./dur-text";
import { MetaItem, MetaRow } from "./meta";
import { PlainStepper } from "./plain-stepper";

/**
 * Where a request is (Less text, PRD 0.57): the six-step bar with its step word, who it waits on as avatars, and a clock
 * with how long since it last moved. The plain sentence (with the pause cause) is read by screen readers and shown as
 * the row's tooltip by the caller, never printed. A board card leaves the stepper out: its column names the step. The
 * age waits for the clock (`now` is 0 on the server), so the first paint matches.
 */
export function RequestWhere({ sentence, steps, names, updatedAt, now }: { sentence: string; steps?: readonly { key: PlainStepKey; state: PlainStepState }[]; names: readonly string[]; updatedAt: number; now: number }) {
  const t = useT();
  const age = Math.max(0, now - updatedAt);
  return (
    <MetaRow>
      <span className="sr-only">{sentence}</span>
      {steps && <span data-slot="plain-stepper" className="contents"><PlainStepper t={t} steps={steps} /></span>}
      {names.length > 0 && <AvatarStack names={[...names]} seeds={[...names]} size={24} max={3} />}
      {now > 0 && <MetaItem tip={false} icon={TimeIcon} label={t("reqs.moved", { ago: ageWords(t, age) })}>{ageWords(t, age)}</MetaItem>}
    </MetaRow>
  );
}
