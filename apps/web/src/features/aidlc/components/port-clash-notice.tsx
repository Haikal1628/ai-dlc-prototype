"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { Notice } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useT } from "../i18n/lang";

/**
 * A new project whose repository names an address another project here has too (PRD 19.6 R-4): whose it is, what that means,
 * and the project's own pair of ports, taken or not. It stays until whoever manages the project answers.
 */
export function PortClashNotice({ space, clash, manage }: { space: string; clash: NonNullable<AidlcProjectDto["portClash"]>; manage: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"own" | "same" | null>(null);
  async function answer(own: boolean) {
    if (busy) return;
    setBusy(own ? "own" : "same");
    try {
      await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/project/ports`, { method: "POST", body: JSON.stringify({ own }) });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t(own ? "ports.moved" : "ports.kept"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <Notice tone="warn" live>
      <span className="grid gap-2">
        <span><b className="font-medium">{t("ports.title", { name: clash.project, port: clash.port })}</b> {t("ports.why")}</span>
        {manage ? <>
          <span className="text-fg-2">{t("ports.offer", { staging: clash.staging, production: clash.production })}</span>
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" pending={busy === "own"} disabled={busy === "same"} onClick={() => void answer(true)}>{t("ports.own")}</Button>
            <Button size="sm" variant="ghost" pending={busy === "same"} disabled={busy === "own"} onClick={() => void answer(false)}>{t("ports.same")}</Button>
          </span>
        </> : <span className="text-fg-2">{t("ports.ask")}</span>}
      </span>
    </Notice>
  );
}
