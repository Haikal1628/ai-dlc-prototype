"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { mayPushAgain, NO_RETRY, pushOutcome } from "@starterkit/shared/aidlc/source-push";
import type { LogEv } from "@starterkit/shared/aidlc/run";
import { Notice } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon, UploadIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useT } from "../i18n/lang";

/**
 * A merge that is not at the project's source (F-A5). To GitHub nothing goes by itself: a request that is done asks, Push or
 * Hold, and a held one can still be pushed (Alvien, 29 Dec 2026). One that failed says why, with "Send again". The buttons are
 * the Product Owner's (`aidlc.manage`, the route's guard); others read who can. Nothing once the merge reached its source.
 * Its run page mounts it under the header.
 */
export function SourcePushNotice({ space, runId, number, log, manage }: { space: string; runId: string; number: number; log: readonly LogEv[]; manage: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"push" | "hold" | null>(null);
  const o = pushOutcome(log);
  if (!o || !mayPushAgain(log)) return null;

  const asking = o.key === "asking", held = o.key === "held";
  async function act(what: "push" | "hold") {
    if (busy) return;
    setBusy(what);
    try {
      await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(runId)}/${what}`, { method: "POST" });
      toast.success(t(what === "hold" ? "push.holdDone" : asking || held ? "push.pushDone" : "push.againDone", { n: String(number) }));
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Notice tone={asking || held ? "info" : "warn"} live>
      <span className="grid gap-2">
        <span>{t(`push.${o.key}`, o.vars)}</span>
        {NO_RETRY.includes(o.key) ? null : manage
          ? <span className="flex flex-wrap gap-2">
              {asking || held
                ? <Button size="sm" variant={asking ? "default" : "secondary"} pending={busy === "push"} onClick={() => void act("push")}><Icon icon={UploadIcon} />{t("push.push")}</Button>
                : <Button size="sm" variant="secondary" pending={busy === "push"} onClick={() => void act("push")}><Icon icon={RefreshIcon} />{t("push.again")}</Button>}
              {asking && <Button size="sm" variant="secondary" pending={busy === "hold"} onClick={() => void act("hold")}>{t("push.hold")}</Button>}
            </span>
          : <span className="text-fg-2">{t("push.whoCan")}</span>}
      </span>
    </Notice>
  );
}
