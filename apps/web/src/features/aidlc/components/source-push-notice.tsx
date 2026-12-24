"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { mayPushAgain, NO_RETRY, pushOutcome } from "@starterkit/shared/aidlc/source-push";
import type { LogEv } from "@starterkit/shared/aidlc/run";
import { Notice } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useT } from "../i18n/lang";

/**
 * A merge that didn't reach the project's source (F-A5): the reason in the page's language, and "Send again" for the
 * Product Owner (`aidlc.manage`, the route's guard); others read who can. Nothing when the merge reached its source or
 * was never sent. Its run page mounts it under the header.
 */
export function SourcePushNotice({ space, runId, number, log, manage }: { space: string; runId: string; number: number; log: readonly LogEv[]; manage: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const o = pushOutcome(log);
  if (!o || !mayPushAgain(log)) return null;

  async function again() {
    if (busy) return;
    setBusy(true);
    try {
      await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(runId)}/push`, { method: "POST" });
      toast.success(t("push.againDone", { n: String(number) }));
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Notice tone="warn" live>
      <span className="grid gap-2">
        <span>{t(`push.${o.key}`, o.vars)}</span>
        {NO_RETRY.includes(o.key) ? null : manage
          ? <span><Button size="sm" variant="secondary" pending={busy} onClick={() => void again()}><Icon icon={RefreshIcon} />{t("push.again")}</Button></span>
          : <span className="text-fg-2">{t("push.whoCan")}</span>}
      </span>
    </Notice>
  );
}
