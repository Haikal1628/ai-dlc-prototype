"use client";

import { useQueryClient } from "@tanstack/react-query";
import { dialogWords } from "./dialog-words";
import { cloneElement, type FormEvent, Fragment, useRef, useState } from "react";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { DEFAULT_SLA_HOURS } from "@starterkit/shared/aidlc/settings";
import { ErrorSummary, FormFooter, InfoTip, Panel, useForm } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Switch } from "@starterkit/ui/ui/switch";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { useLeaveGuard } from "@/lib/client/use-leave-guard";
import { useT } from "./i18n/lang";
import type { ProjectAgent } from "@starterkit/shared/aidlc/settings";
import { agentRolesWith, agentSwitches, PLAN_AGENTS, productPlanBody, settingsBody, settingsSchema, settingsValues, type SettingsValues } from "./project-settings";
import { AIDLC_KEY } from "./use-aidlc";

/**
 * The project Settings tab (PRD 12.4, `aidlc.manage` only): the decision time and the triage limits; no spend limit (PRD 1.27).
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
  const labels = { sla: t("settings.sla"), paths: t("settings.paths"), maxFiles: t("settings.maxFiles"), maxLines: t("settings.maxLines") };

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

  const agentSaving: Saving = useState<Saving[0]>(null);
  const rule = (key: keyof SettingsValues, name: string, sentence: string, org: string, input: React.ReactElement<Record<string, unknown>>, unit?: { after: string }) =>
    <Rule id={f.id(key)} name={name} sentence={sentence} org={org} error={f.error(key)} unit={unit}>{input}</Rule>;
  return (
    <form noValidate onSubmit={save} aria-label={t("settings.title")} className="grid gap-6">
      {/* Less text (Q48, teks-ringkas section 4): the lead line once, behind the i next to the title. */}
      <h2 className="m-0 flex items-center gap-1 text-title-2 text-fg">{t("ui.list.settings.title")}
        <InfoTip label={t("settings.title")}>{t("settings.description")} {t("settings.policy", { version: d.policyVersion })}</InfoTip>
      </h2>
      {f.submitted && <ErrorSummary errors={f.shown} idPrefix="aidlc-settings" labels={labels} />}
      <fieldset disabled={busy} className="contents">
        <Panel size="roomy" title={t("settings.decisions")}>
          {rule("sla", t("ui.list.settings.nameSla"), t("settings.rule.sla"), t("settings.orgHours", { hours: DEFAULT_SLA_HOURS }),
            <Input {...f.text("sla")} inputMode="numeric" autoComplete="off" placeholder={String(DEFAULT_SLA_HOURS)} className="w-24 text-right" />, { after: t("settings.unit.hours") })}
        </Panel>
        <Panel size="roomy" title={t("settings.triage")}>
          <div className="grid gap-5">
            {rule("maxFiles", t("settings.maxFiles"), t("settings.rule.maxFiles"), t("settings.orgValue", { value: d.lightMaxFiles }),
              <Input {...f.text("maxFiles")} inputMode="numeric" autoComplete="off" placeholder={String(d.lightMaxFiles)} className="w-24 text-right" />, { after: t("settings.unit.files") })}
            {rule("maxLines", t("settings.maxLines"), t("settings.rule.maxLines"), t("settings.orgValue", { value: d.lightMaxLines }),
              <Input {...f.text("maxLines")} inputMode="numeric" autoComplete="off" placeholder={String(d.lightMaxLines)} className="w-24 text-right" />, { after: t("settings.unit.lines") })}
            <Rule id={f.id("paths")} name={t("ui.list.settings.namePaths")} sentence={t("settings.rule.paths")} org={t("settings.pathsAlways", { value: d.highRiskPaths.join(", ") })} error={f.error("paths")} wide>
              <Textarea {...f.text("paths")} rows={4} spellCheck={false} className="font-mono" />
            </Rule>
          </div>
        </Panel>
      </fieldset>
      <AiTeam space={space} project={project} saving={agentSaving} />
      <ProductFirst space={space} project={project} saving={agentSaving} />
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

/** What of the two panels below is being saved: one at a time, since both send the project's whole list of agents. */
type Saving = [ProjectAgent | "figma" | "product" | null, (now: ProjectAgent | "figma" | "product" | null) => void];

/**
 * The agents this project adds to its new requests (owner, 22 Dec 2026): saved at once, like the org's switches on the
 * AI helpers page, so they sit outside the form's Save. An agent an Admin turned off in every project shows the
 * project's choice, cannot be pressed, and says why under its name. Under the UI/UX Designer stands whether its design is
 * kept in Figma (mockup pilihan-figma): it can be chosen while that agent is off, and then says nothing is drawn.
 */
function AiTeam({ space, project, saving: [busy, setBusy] }: { space: string; project: AidlcProjectDto; saving: Saving }) {
  const t = useT();
  const qc = useQueryClient();
  async function turn(agent: ProjectAgent, on: boolean) {
    // The pressed switch keeps its focus while the change runs (only the others are disabled); a second press waits.
    if (busy) return;
    setBusy(agent);
    const name = t.actor(agent);
    try {
      await api<AidlcProjectDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/project`, { method: "PATCH", body: JSON.stringify({ agentRoles: agentRolesWith(project, agent, on) }) });
      toast.success(t(on ? "settings.agentOn" : "settings.agentOff", { name }));
    } catch (e) {
      toast.error(`${t("settings.agentFailed", { name })} ${errorText(e)}`);
    } finally {
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      setBusy(null);
    }
  }
  const switches = agentSwitches(project), draws = switches.some((s) => s.agent === "Designer" && s.on && !s.orgOff);
  async function keepInFigma(on: boolean) {
    if (busy) return;
    setBusy("figma");
    try {
      await api<AidlcProjectDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/project`, { method: "PATCH", body: JSON.stringify({ figma: on ? "on" : "off" }) });
      toast.success(t(!on ? "settings.figmaOff" : draws ? "settings.figmaOn" : "settings.figmaNoAgent"));
    } catch (e) {
      toast.error(`${t("settings.figmaFailed")} ${errorText(e)}`);
    } finally {
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      setBusy(null);
    }
  }
  return (
    <Panel size="roomy" title={t("settings.agents")} description={t("settings.agentsText")}>
      <ul className="m-0 grid list-none gap-4 p-0">
        {switches.map(({ agent, on, orgOff }) => {
          const name = t.actor(agent), noteId = `aidlc-agent-${agent}-org`;
          return (
            <Fragment key={agent}>
            <li data-agent={agent} aria-busy={busy === agent || undefined} className="flex items-start justify-between gap-6">
              <div className="grid min-w-0 gap-0.5">
                <span className="text-body-sm font-medium text-fg">{name}</span>
                <span className="text-body-sm text-fg-2">{t(`admin.agents.does.${agent}`)}</span>
                {orgOff && <span id={noteId} className="text-body-sm text-fg-2">{t("settings.agentOrgOff", { name })}</span>}
              </div>
              {/* Pending without relying on motion: a spinner beside the pressed switch and a status line for screen readers. */}
              <span className="flex shrink-0 items-center gap-2">
                {busy === agent && <><Icon icon={SpinnerIcon} className="size-4 text-fg-3 motion-safe:animate-spin" /><span role="status" className="sr-only">{t("settings.agentSaving", { name })}</span></>}
                <Switch checked={on} label={t("settings.agentSwitch", { name })} describedBy={orgOff ? noteId : undefined}
                  disabled={orgOff || (busy !== null && busy !== agent)} onChange={(next) => void turn(agent, next)} />
              </span>
            </li>
            {agent === "Designer" && (
              <li data-figma aria-busy={busy === "figma" || undefined} className="-mt-1 ml-4 flex items-start justify-between gap-6 border-l border-line pl-4">
                <div className="grid min-w-0 gap-0.5">
                  <span className="text-body-sm font-medium text-fg">{t("settings.figma")}</span>
                  <span id="aidlc-figma-why" className="text-body-sm text-fg-2">{t(!draws ? "settings.figmaNoAgent" : project.figma.beforePlan ? "settings.figmaBefore" : "settings.figmaAfter")}</span>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  {busy === "figma" && <><Icon icon={SpinnerIcon} className="size-4 text-fg-3 motion-safe:animate-spin" /><span role="status" className="sr-only">{t("settings.figmaSaving")}</span></>}
                  <Switch checked={project.figma.choice === "on"} label={t("settings.figma")} describedBy="aidlc-figma-why"
                    disabled={busy !== null && busy !== "figma"} onChange={(next) => void keepInFigma(next)} />
                </span>
              </li>
            )}
            </Fragment>
          );
        })}
      </ul>
    </Panel>
  );
}

/**
 * Whether this project plans its product before it builds (PRD 19.2), saved at once like the agents above. Off, every
 * request goes the way it always did. Turning it on also adds the two agents a plan can't be made without.
 */
function ProductFirst({ space, project, saving: [now, setBusy] }: { space: string; project: AidlcProjectDto; saving: Saving }) {
  const t = useT();
  const qc = useQueryClient();
  const busy = now === "product";
  const missing = agentSwitches(project).filter((s) => PLAN_AGENTS.includes(s.agent) && s.orgOff).map((s) => t.actor(s.agent));
  async function turn(on: boolean) {
    if (now) return;
    setBusy("product");
    try {
      await api<AidlcProjectDto>(`/api/spaces/${encodeURIComponent(space)}/aidlc/project`, { method: "PATCH", body: JSON.stringify(productPlanBody(project, on)) });
      toast.success(t(on ? "settings.productOn" : "settings.productOff"));
    } catch (e) {
      toast.error(`${t("settings.productFailed")} ${errorText(e)}`);
    } finally {
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      setBusy(null);
    }
  }
  return (
    <Panel size="roomy" title={t("settings.product")}>
      <div data-product-first aria-busy={busy || undefined} className="flex items-start justify-between gap-6">
        <div id="aidlc-product-why" className="grid min-w-0 max-w-prose gap-0.5">
          <span className="text-body-sm font-medium text-fg">{t("settings.productName")}</span>
          <span className="text-body-sm text-fg-2">{t("settings.productText")}</span>
          {missing.length > 0 && <span className="text-body-sm text-fg-2">{t("settings.productOrgOff", { names: missing.join(" & ") })}</span>}
        </div>
        <span className="flex shrink-0 items-center gap-2">
          {busy && <><Icon icon={SpinnerIcon} className="size-4 text-fg-3 motion-safe:animate-spin" /><span role="status" className="sr-only">{t("settings.productSaving")}</span></>}
          <Switch checked={project.productPlan ?? false} label={t("settings.productName")} describedBy="aidlc-product-why" disabled={now !== null && !busy} onChange={(on) => void turn(on)} />
        </span>
      </div>
    </Panel>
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
function Rule({ id, name, sentence, org, error, unit, wide, children }: {
  id: string; name: string; sentence: string; org: string; error?: string | null; unit?: { after: string }; wide?: boolean;
  children: React.ReactElement<Record<string, unknown>>;
}) {
  const t = useT();
  const orgId = `${id}-org`, errorId = `${id}-error`, ruleId = `${id}-rule`;
  const control = cloneElement(children, { id, "aria-describedby": [error ? errorId : null, ruleId, orgId].filter(Boolean).join(" "), ...(error ? { "aria-invalid": true } : {}) });
  return (
    <div className={wide ? "grid gap-2" : "grid items-start gap-x-6 gap-y-2 md:grid-cols-[minmax(0,1fr)_auto]"}>
      {/* Less text (PRD 0.57): the organisation value is the field's placeholder and one press away behind the ⓘ; the
          field still names it to screen readers (aria-describedby on the hidden line). */}
      {/* Q48: a short name (the control's label) over a sentence of about 60 characters that says what happens. */}
      <div className="grid gap-0.5">
        <span className="flex items-center gap-1">
          <label htmlFor={id} className="text-body-sm font-medium text-fg">{name}</label>
          <InfoTip label={t("settings.orgTitle")}>{org}</InfoTip>
        </span>
        <p id={ruleId} className="m-0 text-body-sm text-fg-2">{strong(sentence)}</p>
        <span id={orgId} className="sr-only">{org}</span>
      </div>
      <div className="grid gap-1">
        <span className="flex items-center gap-2 text-body-sm text-fg-2">{control}{unit?.after}</span>
        {error && <p id={errorId} className="m-0 text-body-sm text-down-ink">{error}</p>}
      </div>
    </div>
  );
}
