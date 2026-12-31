"use client";

import { BUILD_NAMES, BUILD_WITH, isBuildWith, type BuildWith } from "@starterkit/shared/aidlc/build-with";
import { Field } from "@starterkit/ui/ds";
import { Select } from "@starterkit/ui/ui/select";
import { useT } from "./i18n/lang";

/** A kind as people read it: a website by what it is, an app for phones by what it is made with. */
export const buildName = (t: ReturnType<typeof useT>, k: BuildWith): string => (k === "web" ? t("build.web") : BUILD_NAMES[k]);

/**
 * "Built with" (Haikal, 31 Dec 2026): asked once, for an app with nothing in it yet, and never required. What the choice means
 * stands under it; left open, the System Analyst asks when the request is an app for phones. `chosen`: the app has its answer
 * already, from its plan or an earlier request, so it is only said.
 */
export function BuildWithField({ id, value, chosen = null, disabled, onChange }: {
  id: string; value: BuildWith | null; chosen?: BuildWith | null; disabled?: boolean; onChange: (k: BuildWith | null) => void;
}) {
  const t = useT();
  if (chosen) return <p data-slot="built-with" className="m-0 text-body-sm text-fg-2">{t("build.chosen", { kind: buildName(t, chosen) })}</p>;
  return (
    <Field id={id} label={t("build.label")} optional note={t(`build.note.${value ?? "open"}`)}>
      <Select id={id} value={value ?? ""} disabled={disabled} className="w-64" onChange={(e) => onChange(isBuildWith(e.target.value) ? e.target.value : null)}>
        <option value="">{t("build.open")}</option>
        {BUILD_WITH.map((k) => <option key={k} value={k}>{buildName(t, k)}</option>)}
      </Select>
    </Field>
  );
}
