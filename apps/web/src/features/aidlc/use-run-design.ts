import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AidlcRunDesignDto } from "@starterkit/shared/contracts/aidlc";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY, aidlcRunDesign } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";

/** A drawing ends long after its run's last event, so while one waits or is drawn it is read again this often. */
const DRAWING_MS = 10_000;

/** The run's newest design in Figma; `design` is null when none was asked for. */
export function useRunDesign(space: string, id: string) {
  const { key, url } = aidlcRunDesign(space, id);
  return useQuery({
    queryKey: key, queryFn: () => api<AidlcRunDesignDto>(url),
    refetchInterval: (q) => (["pending", "running"].includes(q.state.data?.design?.state ?? "") ? DRAWING_MS : false),
  });
}

/** "Try again" on a design that failed (`aidlc.manage`). */
export function useRetryDesign(space: string, id: string) {
  const t = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    again: async () => {
      if (busy) return;
      setBusy(true);
      try {
        await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/design/retry`, { method: "POST" });
        toast.success(t("design.againDone"));
      } catch (e) {
        toast.error(errorText(e));
      }
      // Also after a refusal: someone else may have asked already, and the card then says so.
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      setBusy(false);
    },
  };
}
