"use client";
import { Button } from "@starterkit/ui/ui/button";
import { useT } from "../i18n/lang";

/** The way out of a list whose search or filters find nothing (U14, mockup tampilan-kosong): one quiet button. */
export function ClearFilters({ onClear }: { onClear: () => void }) {
  const t = useT();
  return <Button type="button" variant="secondary" size="sm" onClick={onClear}>{t("ui.list.clearFilters")}</Button>;
}
