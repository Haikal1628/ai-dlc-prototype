"use client";

import { useState } from "react";
import { CSV_MAX_ROWS } from "@starterkit/shared/audit";
import { BlockedButton } from "@starterkit/ui/ds";
import { formatNumber } from "@starterkit/ui/lib/format";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExportIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { errorText } from "@/lib/client/api";
import { useT } from "../i18n/lang";

/**
 * Export CSV (the audit pages' pattern), for the admin pages' tables: the table's filters as a file, pending on its
 * button, the result as a toast. `words` are the page's own: nothing to export, the failure and the note on the rows.
 */
export function ExportCsv({ path, filterQuery, total, file, words }: {
  path: string; filterQuery: string; total: number; file: string;
  words: { none: string; failed: string; note: (n: string) => string };
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const blocked = total === 0 ? words.none : null;
  async function run() {
    setBusy(true);
    try {
      const name = await (await import("@/lib/client/download")).download(`${path}?${filterQuery}&format=csv`, file);
      toast(t("admin.exported", { name }), { description: words.note(formatNumber(CSV_MAX_ROWS)) });
    } catch (e) {
      toast.error(words.failed, { description: errorText(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <BlockedButton variant="secondary" reason={blocked} aria-disabled={busy || undefined} onClick={() => { if (!busy && !blocked) void run(); }}>
      <Icon icon={ExportIcon} />{busy ? t("admin.exporting") : t("admin.export")}
    </BlockedButton>
  );
}
