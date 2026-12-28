"use client";

import type { Agent } from "@starterkit/shared/aidlc/run";
import { useMemo } from "react";
import { Panel } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { StopAiIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { fileName, nowOf } from "../now-model";
import { useLiveActivity } from "../use-live-activity";
import { useWorker } from "../use-worker";
import { ageWords, durText } from "./dur-text";
import { RoleAvatar } from "./role-avatar";
import { Masked } from "./masked";

/** Quiet this long, the card says since when nothing new came (PRD 12.0: never silent without a status). */
const QUIET_MS = 60_000;

/**
 * What the agent at work does this moment (Alvien, 23 Dec 2026; PRD 12.0 TR-01): who, what in plain words, for how long,
 * and the lines it is typing, on the request page itself. The same live blocks as See the work, which the button opens.
 * `onStop`: only for someone who may stop this request. With the worker off nobody works, whatever the last line said.
 */
export default function NowCard({ space, id, actor, startedAt, now, onSeeWork, onStop }: {
  space: string; id: string; actor: Agent; startedAt: number; now: number; onSeeWork: () => void; onStop?: () => void;
}) {
  const t = useT();
  const { blocks, error, retry } = useLiveActivity(space, id, actor, true);
  const doing = useMemo(() => nowOf(blocks, actor, startedAt), [blocks, actor, startedAt]);
  const role = t.actor(actor), { off } = useWorker();
  const last = blocks.at(-1), quiet = doing && last ? now - Date.parse(last.at) : 0;
  return (
    <Panel title={t("now.title")} actions={<>
      {onStop && <Button variant="secondary" size="sm" onClick={onStop}><Icon icon={StopAiIcon} />{t("stop.menu")}</Button>}
      <Button variant="secondary" size="sm" onClick={onSeeWork}>{t("net.panel.seeWork")}</Button>
    </>}>
      <div data-slot="now-card" className="grid gap-3">
        <div className="flex items-center gap-3">
          <RoleAvatar actor={actor} name={role} live={!off} />
          <div className="grid min-w-0 gap-0.5">
            <p className="truncate text-body font-medium text-fg" title={off ? undefined : doing?.file ?? undefined}>
              {off ? t("now.off", { role }) : doing ? t(`now.${doing.doing}`, { role, file: doing.file ? fileName(doing.file) : "" }) : t("now.starting", { role })}
            </p>
            <p className="text-body-sm text-fg-3 tabular">
              {off ? t("now.offHelp") : error ? t("now.failed") : quiet > QUIET_MS ? t("now.quiet", { time: ageWords(t, quiet) }) : t("now.for", { time: durText(t, Math.max(0, now - (doing?.since ?? (startedAt || now)))) })}
            </p>
          </div>
          {error && !off && <Button variant="secondary" size="sm" className="ml-auto" onClick={retry}>{t("data.retry")}</Button>}
        </div>
        {/* Five lines always, so the page under it never jumps while the agent types. Text only, never HTML (AGENTS §3). */}
        <div aria-hidden="true" className="flex h-32 flex-col justify-end overflow-hidden rounded-lg bg-code-panel px-4 py-3 font-mono text-body-sm text-code-ink">
          {doing?.lines.length
            ? doing.lines.map((l, i) => <p key={i} className="truncate whitespace-pre"><Masked line={l} file={doing.file ?? undefined} /></p>)
            : <p className="m-auto font-sans text-code-mute">{t("now.noLines")}</p>}
        </div>
      </div>
    </Panel>
  );
}
