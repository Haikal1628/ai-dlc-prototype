"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { DEFAULT_CAPS } from "@starterkit/shared/aidlc/caps";
import { DEFAULT_SLA_HOURS } from "@starterkit/shared/aidlc/settings";
import { ErrorSummary, Field, FormFooter, FormSection, Panel, useForm } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { useLeaveGuard } from "@/lib/client/use-leave-guard";
import { useT } from "./i18n/lang";
import { settingsBody, settingsSchema, settingsValues, type SettingsValues } from "./project-settings";
import { AIDLC_KEY } from "./use-aidlc";

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * The project Settings tab (PRD 12.4, `aidlc.manage` only): the decision time, the spend limits and the triage limits.
 * A field left empty uses the organisation value, its placeholder; saving sends only what changed (PATCH, one activity
 * entry on the server). Unsaved edits ask before a link leaves the page.
 */
export function ProjectSettings({ space, project }: { space: string; project: AidlcProjectDto }) {
  const t = useT();
  const qc = useQueryClient();
  const initial = settingsValues(project);
  const f = useForm<SettingsValues>({ initial, schema: settingsSchema(t), idPrefix: "aidlc-settings" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const dirty = Object.keys(settingsBody(f.values, project)).length > 0;
  const guard = useLeaveGuard(dirty && !busy);
  const d = project.defaults;
  const labels = { sla: t("settings.sla"), runCap: t("settings.runCap"), dayCap: t("settings.dayCap"), paths: t("settings.paths"), maxFiles: t("settings.maxFiles"), maxLines: t("settings.maxLines") };

  const save = (e: FormEvent<HTMLFormElement>) => f.submit(async (v) => {
    if (saving.current) return;
    const body = settingsBody(v, project);
    if (!Object.keys(body).length) { toast(t("settings.nothing")); return; }
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await api<AidlcProjectDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/project`, { method: "PATCH", body: JSON.stringify(body) });
      toast(t("settings.saved", { name: saved.name }));
      f.reset(settingsValues(saved));
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    } catch (err) {
      setError(errorText(err));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  })(e);

  return (
    <Panel title={t("settings.title")} description={<>{t("settings.description")} {t("settings.policy", { version: d.policyVersion })}</>} bodyClassName="md:p-6">
      <form noValidate onSubmit={save} aria-label={t("settings.title")} className="grid">
        {f.submitted && <ErrorSummary errors={f.shown} idPrefix="aidlc-settings" labels={labels} />}
        <fieldset disabled={busy} className="contents">
          <FormSection title={t("settings.decisions")}>
            <Field id={f.id("sla")} label={labels.sla} optional note={t("settings.slaNote", { hours: DEFAULT_SLA_HOURS })} error={f.error("sla")}>
              <Input {...f.text("sla")} inputMode="numeric" autoComplete="off" placeholder={String(DEFAULT_SLA_HOURS)} className="max-w-40" />
            </Field>
          </FormSection>
          <FormSection title={t("settings.spend")}>
            <Field id={f.id("runCap")} label={labels.runCap} optional note={t("settings.runCapNote", { value: usd(DEFAULT_CAPS.runUsd) })} error={f.error("runCap")}>
              <Input {...f.text("runCap")} inputMode="decimal" autoComplete="off" placeholder={DEFAULT_CAPS.runUsd.toFixed(2)} className="max-w-40" />
            </Field>
            <Field id={f.id("dayCap")} label={labels.dayCap} optional note={t("settings.dayCapNote", { value: usd(DEFAULT_CAPS.dayUsd) })} error={f.error("dayCap")}>
              <Input {...f.text("dayCap")} inputMode="decimal" autoComplete="off" placeholder={DEFAULT_CAPS.dayUsd.toFixed(2)} className="max-w-40" />
            </Field>
          </FormSection>
          <FormSection title={t("settings.triage")}>
            <Field id={f.id("paths")} label={labels.paths} optional note={t("settings.pathsNote", { paths: d.highRiskPaths.join(", ") })} error={f.error("paths")}>
              <Textarea {...f.text("paths")} rows={4} spellCheck={false} placeholder={d.highRiskPaths.join("\n")} className="font-mono" />
            </Field>
            <Field id={f.id("maxFiles")} label={labels.maxFiles} optional note={t("settings.orgValue", { value: d.lightMaxFiles })} error={f.error("maxFiles")}>
              <Input {...f.text("maxFiles")} inputMode="numeric" autoComplete="off" placeholder={String(d.lightMaxFiles)} className="max-w-40" />
            </Field>
            <Field id={f.id("maxLines")} label={labels.maxLines} optional note={t("settings.orgValue", { value: d.lightMaxLines })} error={f.error("maxLines")}>
              <Input {...f.text("maxLines")} inputMode="numeric" autoComplete="off" placeholder={String(d.lightMaxLines)} className="max-w-40" />
            </Field>
          </FormSection>
        </fieldset>
        {error && <p role="alert" className="text-body-sm text-down-ink">{error}</p>}
        <FormFooter className="md:-mx-6 md:-mb-6 md:px-6"
          primary={<Button type="submit" pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("settings.save")}</Button>}
          cancel={<Button type="button" variant="ghost" disabled={busy} onClick={() => { f.reset(initial); setError(null); }}>{t("settings.discard")}</Button>} />
      </form>
      {guard.leaving && (
        <LazyConfirmActionDialog open onOpenChange={(o) => { if (!o) guard.stay(); }} auditFields={false} reasons={[]} destructive title={t("settings.leaveTitle")}
          onCloseAutoFocus={(e) => { e.preventDefault(); guard.restoreFocus(); }}
          description={t("settings.leaveBody", { name: project.name })}
          impact={[t("settings.leaveImpact")]} actionLabel={t("settings.leaveAction")} onConfirm={async () => guard.leave()} />
      )}
    </Panel>
  );
}
