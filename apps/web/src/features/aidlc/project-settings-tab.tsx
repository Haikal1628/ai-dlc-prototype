"use client";

import { useQueryClient } from "@tanstack/react-query";
import { dialogWords } from "./dialog-words";
import { cloneElement, type FormEvent, useRef, useState } from "react";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { DEFAULT_CAPS } from "@starterkit/shared/aidlc/caps";
import { DEFAULT_SLA_HOURS } from "@starterkit/shared/aidlc/settings";
import { ErrorSummary, FormFooter, InfoTip, Panel, useForm } from "@starterkit/ui/ds";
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

  const rule = (key: keyof SettingsValues, sentence: string, org: string, input: React.ReactElement<Record<string, unknown>>, unit?: { before?: string; after?: string }) =>
    <Rule id={f.id(key)} sentence={sentence} org={org} error={f.error(key)} unit={unit}>{input}</Rule>;
  return (
    <form noValidate onSubmit={save} aria-label={t("settings.title")} className="grid gap-4">
      <p className="m-0 text-body-sm text-fg-2">{t("settings.description")} {t("settings.policy", { version: d.policyVersion })}</p>
      {f.submitted && <ErrorSummary errors={f.shown} idPrefix="aidlc-settings" labels={labels} />}
      <fieldset disabled={busy} className="contents">
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title={t("settings.decisions")} description={t("settings.decisionsText")}>
            {rule("sla", t("settings.rule.sla"), t("settings.orgHours", { hours: DEFAULT_SLA_HOURS }),
              <Input {...f.text("sla")} inputMode="numeric" autoComplete="off" placeholder={String(DEFAULT_SLA_HOURS)} className="w-24 text-right" />, { after: t("settings.unit.hours") })}
          </Panel>
          <Panel title={t("settings.spend")} description={t("settings.spendText")}>
            <div className="grid gap-5">
              {rule("runCap", t("settings.rule.runCap"), t("settings.orgValue", { value: usd(DEFAULT_CAPS.runUsd) }),
                <Input {...f.text("runCap")} inputMode="decimal" autoComplete="off" placeholder={DEFAULT_CAPS.runUsd.toFixed(2)} className="w-24 text-right" />, { before: "$" })}
              {rule("dayCap", t("settings.rule.dayCap"), t("settings.orgValue", { value: usd(DEFAULT_CAPS.dayUsd) }),
                <Input {...f.text("dayCap")} inputMode="decimal" autoComplete="off" placeholder={DEFAULT_CAPS.dayUsd.toFixed(2)} className="w-24 text-right" />, { before: "$" })}
            </div>
          </Panel>
        </div>
        <Panel title={t("settings.triage")} description={t("settings.triageText")}>
          <div className="grid gap-5">
            {rule("maxFiles", t("settings.rule.maxFiles"), t("settings.orgValue", { value: d.lightMaxFiles }),
              <Input {...f.text("maxFiles")} inputMode="numeric" autoComplete="off" placeholder={String(d.lightMaxFiles)} className="w-24 text-right" />, { after: t("settings.unit.files") })}
            {rule("maxLines", t("settings.rule.maxLines"), t("settings.orgValue", { value: d.lightMaxLines }),
              <Input {...f.text("maxLines")} inputMode="numeric" autoComplete="off" placeholder={String(d.lightMaxLines)} className="w-24 text-right" />, { after: t("settings.unit.lines") })}
            <Rule id={f.id("paths")} sentence={t("settings.rule.paths")} org={t("settings.orgValue", { value: d.highRiskPaths.join(", ") })} error={f.error("paths")} wide>
              <Textarea {...f.text("paths")} rows={4} spellCheck={false} placeholder={d.highRiskPaths.join("\n")} className="font-mono" />
            </Rule>
          </div>
        </Panel>
      </fieldset>
      {error && <p role="alert" className="text-body-sm text-down-ink">{error}</p>}
      <FormFooter
        primary={<Button type="submit" pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("settings.save")}</Button>}
        cancel={<Button type="button" variant="ghost" disabled={busy} onClick={() => { f.reset(initial); setError(null); }}>{t("settings.discard")}</Button>} />
      {guard.leaving && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) guard.stay(); }} auditFields={false} reasons={[]} destructive title={t("settings.leaveTitle")}
          onCloseAutoFocus={(e) => { e.preventDefault(); guard.restoreFocus(); }}
          description={t("settings.leaveBody", { name: project.name })}
          impact={[t("settings.leaveImpact")]} actionLabel={t("settings.leaveAction")} onConfirm={async () => guard.leave()} />
      )}
    </form>
  );
}

/** "**words**" in a rule sentence are the part that says what happens; the rest stays regular. */
function strong(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-fg">{part}</strong> : part));
}

/**
 * One project rule as a sentence ("If … then …", PRD 0.37 Settings) with its value on the right and the organisation's
 * value under it, the way the mockup reads; the sentence is the control's label, the organisation value and any error
 * describe it. `wide` puts the control under the sentence (the list of paths).
 */
function Rule({ id, sentence, org, error, unit, wide, children }: {
  id: string; sentence: string; org: string; error?: string | null; unit?: { before?: string; after?: string }; wide?: boolean;
  children: React.ReactElement<Record<string, unknown>>;
}) {
  const t = useT();
  const orgId = `${id}-org`, errorId = `${id}-error`;
  const control = cloneElement(children, { id, "aria-describedby": [error ? errorId : null, orgId].filter(Boolean).join(" "), ...(error ? { "aria-invalid": true } : {}) });
  return (
    <div className={wide ? "grid gap-2" : "grid items-start gap-x-6 gap-y-2 md:grid-cols-[minmax(0,1fr)_auto]"}>
      {/* Less text (PRD 0.57): the organisation value is the field's placeholder and one press away behind the ⓘ; the
          field still names it to screen readers (aria-describedby on the hidden line). */}
      <div className="flex items-start gap-1">
        <label htmlFor={id} className="text-body-sm text-fg-2">{strong(sentence)}</label>
        <InfoTip label={t("settings.orgTitle")}>{org}</InfoTip>
        <span id={orgId} className="sr-only">{org}</span>
      </div>
      <div className="grid gap-1">
        <span className="flex items-center gap-2 text-body-sm text-fg-2">{unit?.before}{control}{unit?.after}</span>
        {error && <p id={errorId} className="m-0 text-body-sm text-down-ink">{error}</p>}
      </div>
    </div>
  );
}
