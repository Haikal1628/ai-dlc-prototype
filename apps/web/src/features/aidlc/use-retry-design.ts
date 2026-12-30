import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";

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
