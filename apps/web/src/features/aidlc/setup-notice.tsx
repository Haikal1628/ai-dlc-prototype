"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { Notice } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { dialogWords } from "./dialog-words";
import { useT } from "./i18n/lang";

/** How often a project whose folder is being made asks again, until the job ends. */
const PENDING_POLL_MS = 3_000;

/**
 * A new project's setup (F-A5, design option C): while the job makes its folder, a progress notice that asks again every
 * few seconds; once it failed, the reason in words with Retry and Remove for whoever manages the project (Remove only
 * here, only while failed: it removes the project, its space and members, and the folder the job made, never the source).
 */
export function SetupNotice({ space, name, setup, manage, onChanged }: {
  space: string; name: string; setup: AidlcProjectDto["setup"]; manage: boolean; onChanged: () => Promise<unknown>;
}) {
  const t = useT();
  const qc = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const pending = setup.state === "pending";

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void onChanged(), PENDING_POLL_MS);
    return () => clearInterval(timer);
  }, [pending, onChanged]);

  // When the job ends, Home's rows (New request in the top bar, the Projects list) learn it too; ready says so (review).
  const before = useRef(setup.state);
  useEffect(() => {
    const was = before.current;
    before.current = setup.state;
    if (was === setup.state) return;
    void qc.invalidateQueries({ queryKey: AIDLC_KEY });
    if (was === "pending" && setup.state === "ready") toast.success(t("setup.ready", { name }));
  }, [setup.state, qc, t, name]);

  if (setup.state === "ready") return null;
  if (pending) return <Notice tone="progress" live>{t("setup.pending")}</Notice>;

  async function retry() {
    if (busy) return;
    setBusy(true);
    try {
      await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/project/setup/retry`, { method: "POST" });
      // Busy until the page shows the new state, so Retry and Remove can't be pressed on a notice that is out of date.
      await onChanged();
      toast.success(t("setup.retried", { name }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Notice tone="error" live>
        <span className="grid gap-2">
          <span><b className="font-medium">{t("setup.failed")}</b> {t.reason(setup.reason) ?? setup.error}</span>
          {manage ? (
            <span className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" pending={busy} onClick={() => void retry()}><Icon icon={RefreshIcon} />{t("setup.retry")}</Button>
              <Button size="sm" variant="remove" disabled={busy} onClick={() => setRemoving(true)}>{t("setup.remove")}</Button>
            </span>
          ) : <span className="text-fg-2">{t("setup.askManager")}</span>}
        </span>
      </Notice>
      {removing && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setRemoving(false); }} auditFields={false} reasons={[]} destructive
          title={t("setup.removeTitle", { name })} description={t("setup.removeBody")} impact={[t("setup.removeImpact1"), t("setup.removeImpact2")]} actionLabel={t("setup.remove")}
          onConfirm={async () => {
            await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/project`, { method: "DELETE" });
            // Leave first: refreshing first would show this page's "not found" for a moment (review).
            router.push("/aidlc/projects");
            toast.success(t("setup.removed", { name }));
            void qc.invalidateQueries({ queryKey: AIDLC_KEY });
          }} />
      )}
    </>
  );
}
