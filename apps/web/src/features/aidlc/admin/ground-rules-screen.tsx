"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { AREA_LIMITS, BUILT_IN_AREAS, type ExtraArea, type OrgRule } from "@starterkit/shared/aidlc/org-policy";
import type { AdminPolicyDto } from "@starterkit/shared/contracts/aidlc-admin";
import { ErrorState, Field, Notice, Panel, useForm } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, RefreshIcon, RemoveIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { LoadingShape, type Section } from "@/components/route-skeleton";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, ApiError, errorText } from "@/lib/client/api";
import { useLeaveGuard } from "@/lib/client/use-leave-guard";
import { AIDLC_KEY, aidlcAdminPolicy } from "@/lib/shared/queries";
import { StaleNotice } from "../components/stale-notice";
import { dialogWords } from "../dialog-words";
import { useT } from "../i18n/lang";
import { listError } from "../list-error";
import { changeCount, newArea, newerThan, policyBody, type RuleValues, rulesOf, rulesSchema } from "./ground-rules-model";
import { SettingsFrame } from "./settings-frame";
import { useAdminPolicy } from "./use-admin-insights";

export const SETTINGS_SHAPE: readonly Section[] = [{ kind: "panels", panels: [[6, 420], [6, 420]] }];

/** Settings / Ground rules (Q12, Q35): the organisation's rules, editable by the app's Admins, each save a new version. */
export function GroundRulesScreen() {
  const q = useAdminPolicy();
  const skeleton = useDelayedFlag(!q.data && !q.error);
  return (
    <SettingsFrame tab="rules">
      {q.error && !q.data
        ? <LoadFailed error={q.error} onRetry={() => void q.refetch()} />
        : !q.data || skeleton
          ? <LoadingShape sections={SETTINGS_SHAPE} shown={skeleton} />
          : (
            <>
              {q.error && <StaleNotice q={q} />}
              <RulesForm d={q.data} reload={async () => (await q.refetch()).data} />
            </>
          )}
    </SettingsFrame>
  );
}

/** A Settings tab that couldn't load (U14): the centred error with the list's words and Try again. */
export function LoadFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useT();
  return <Panel size="roomy"><ErrorState {...listError(t, error, t("admin.settings.loadFailed"), onRetry)} /></Panel>;
}

/**
 * The form edits the version it was read at (`d`, kept while the screen's data moves on). A newer version adopts at once
 * while nothing is edited; with edits it waits behind a notice, so a refetch never drops them. The form stays mounted, so
 * Save keeps its focus.
 */
export function RulesForm({ d: latest, reload }: { d: AdminPolicyDto; reload: () => Promise<AdminPolicyDto | undefined> }) {
  const t = useT();
  const qc = useQueryClient();
  const [d, setD] = useState(latest);
  const f = useForm<RuleValues>({ initial: rulesOf(d), schema: rulesSchema(t), idPrefix: "ground-rules" });
  const [areas, setAreas] = useState<ExtraArea[]>(() => d.extraAreas.map((a) => ({ name: a.name, paths: [...a.paths] })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const saving = useRef(false);
  const pending = changeCount(f.values, areas, d);
  const guard = useLeaveGuard(pending > 0 && !busy);
  const newer = newerThan(latest, d);
  function adopt(next: AdminPolicyDto) {
    setD(next); f.reset(rulesOf(next)); setAreas(next.extraAreas.map((a) => ({ name: a.name, paths: [...a.paths] }))); setError(null);
  }
  if (newer && pending === 0 && !busy) adopt(newer);
  async function loadLatest() {
    const next = await reload();
    if (next) adopt(next);
  }

  const save = (e: FormEvent<HTMLFormElement>) => f.submit(async (v) => {
    if (saving.current || !pending) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await api<AdminPolicyDto>("/api/aidlc/admin/policy", { method: "POST", body: JSON.stringify(policyBody(v, areas, d)) });
      adopt(saved);
      qc.setQueryData(aidlcAdminPolicy().key, saved);
      toast.success(t("admin.rules.saved"));
      void qc.invalidateQueries({ queryKey: AIDLC_KEY });
    } catch (err) {
      setError({ text: err instanceof ApiError && err.status === 409 ? t("admin.settings.stale") : errorText(err), stale: err instanceof ApiError && err.status === 409 });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  })(e);

  /** A rule's number field, described by its note and, once shown, its error. */
  const number = (k: OrgRule, row: OrgRule, label?: string) => (
    <Input {...f.text(k)} aria-label={label} aria-describedby={[f.error(k) ? `${f.id(k)}-error` : null, `${f.id(row)}-note`].filter(Boolean).join(" ")}
      aria-invalid={f.error(k) ? true : undefined} inputMode="numeric" autoComplete="off" className="w-16 text-right" />
  );
  const rule = (k: OrgRule, sentence: string, note: string, unit: string) => (
    <RuleRow sentence={sentence} note={note} id={f.id(k)} errors={[[f.id(k), f.error(k)]]}>
      <NumberBox unit={unit}>{number(k, k)}</NumberBox>
    </RuleRow>
  );
  const times = (k: OrgRule) => t(f.values[k].trim() === "1" ? "admin.rules.time" : "admin.rules.times");
  return (
    <form noValidate onSubmit={save} aria-label={t("admin.settings.tab.rules")} className="grid gap-6">
      <div className="grid gap-1">
        <p className="m-0 text-body text-fg-2">{t("admin.rules.lead")}</p>
        <p className="m-0 text-body-sm text-fg-3">
          {d.version && d.savedAt ? t("admin.rules.version", { version: d.version, name: d.savedByName ?? t("admin.rules.someone"), date: t.dateTime(Date.parse(d.savedAt)) }) : t("admin.rules.builtIn")}
        </p>
      </div>
      {newer && (
        <Notice tone="warn" live>
          <span className="flex flex-wrap items-center gap-3">
            {t("admin.rules.newer", { version: newer.version ?? 0, name: newer.savedByName ?? t("admin.rules.someone") })}
            <Button type="button" size="sm" variant="secondary" onClick={() => adopt(newer)}><Icon icon={RefreshIcon} />{t("admin.settings.reload")}</Button>
          </span>
        </Notice>
      )}
      <fieldset disabled={busy} className="contents">
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel size="roomy" title={t("admin.rules.stop")}>
            <p className="m-0 border-b border-line pb-3.5 text-body-sm text-fg-3">{t("admin.rules.stopText")}</p>
            <div className="grid divide-y divide-line">
              {rule("ci", t("admin.rules.ci"), t("admin.rules.ciNote"), times("ci"))}
              {rule("rework", t("admin.rules.rework"), t("admin.rules.reworkNote"), times("rework"))}
              {rule("replan", t("admin.rules.replan"), t("admin.rules.replanNote"), times("replan"))}
            </div>
          </Panel>
          <Panel size="roomy" title={t("admin.rules.careful")}>
            <p className="m-0 border-b border-line pb-3.5 text-body-sm text-fg-3">{t("admin.rules.carefulText")}</p>
            <div className="grid divide-y divide-line">
              <RuleRow sentence={t("admin.rules.small")} note={t("admin.rules.smallNote")} id={f.id("lightMaxFiles")}
                errors={[[f.id("lightMaxFiles"), f.error("lightMaxFiles")], [f.id("lightMaxLines"), f.error("lightMaxLines")]]}>
                <span className="flex flex-wrap justify-end gap-2">
                  <NumberBox unit={t("admin.rules.files")}>{number("lightMaxFiles", "lightMaxFiles")}</NumberBox>
                  <NumberBox unit={t("admin.rules.lines")}>{number("lightMaxLines", "lightMaxFiles", `${t("admin.rules.small")} (${t("admin.rules.lines")})`)}</NumberBox>
                </span>
              </RuleRow>
              <Areas areas={areas} onChange={setAreas} />
              {rule("slaHours", t("admin.rules.sla"), t("admin.rules.slaNote"), t("admin.rules.hours"))}
            </div>
          </Panel>
        </div>
      </fieldset>
      <Panel size="roomy">
        <div className="flex flex-wrap items-center gap-3">
          <p id="ground-rules-pending" role="status" className="m-0 min-w-0 flex-1 text-body-sm text-fg-2">
            {pending === 0 ? t("admin.rules.pendingNone") : pending === 1 ? t("admin.rules.pendingOne") : t("admin.rules.pending", { n: pending })}
          </p>
          {error && (
            <p role="alert" className="m-0 flex basis-full items-center gap-3 text-body-sm text-down-ink">
              {error.text}
              {error.stale && <Button type="button" size="sm" variant="secondary" onClick={() => void loadLatest()}><Icon icon={RefreshIcon} />{t("admin.settings.reload")}</Button>}
            </p>
          )}
          {f.submitted && Object.keys(f.shown).length > 0 && <p role="alert" className="m-0 basis-full text-body-sm text-down-ink">{t("admin.rules.fix")}</p>}
          <Button type="button" variant="ghost" disabled={busy || !pending} onClick={() => { f.reset(rulesOf(d)); setAreas(d.extraAreas.map((a) => ({ name: a.name, paths: [...a.paths] }))); setError(null); }}>
            {t("admin.rules.discard")}
          </Button>
          <Button type="submit" pending={busy} aria-disabled={!pending || undefined} aria-describedby={pending ? undefined : "ground-rules-pending"} className={pending ? undefined : "opacity-40"}>{t("admin.rules.save")}</Button>
        </div>
      </Panel>
      {guard.leaving && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) guard.stay(); }} auditFields={false} reasons={[]} destructive title={t("admin.rules.leaveTitle")}
          onCloseAutoFocus={(e) => { e.preventDefault(); guard.restoreFocus(); }}
          description={t("admin.rules.leaveBody")} impact={[t("admin.rules.leaveImpact")]} actionLabel={t("admin.rules.leaveAction")} onConfirm={async () => guard.leave()} />
      )}
    </form>
  );
}

/** A number with its unit beside it ("2 times"), the mockup's value on the right of a rule. */
function NumberBox({ unit, children }: { unit: string; children: ReactNode }) {
  return <span className="flex items-center gap-2 text-body-sm text-fg-2">{children}<span>{unit}</span></span>;
}

/** One rule as a sentence with a short note under it and its value on the right; the sentence labels the first field. */
function RuleRow({ sentence, note, id, errors, children }: { sentence: string; note: string; id: string; errors: readonly (readonly [string, string | undefined])[]; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-6 gap-y-2 py-3.5 last:pb-0 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="grid gap-0.5">
        <label htmlFor={id} className="text-body text-fg">{sentence}</label>
        <span id={`${id}-note`} className="text-caption text-fg-3">{note}</span>
        {errors.map(([fid, e]) => e && <span key={fid} id={`${fid}-error`} className="text-body-sm text-down-ink">{e}</span>)}
      </div>
      {children}
    </div>
  );
}

/**
 * The careful areas (Q12; PRD l.1009-1011): the six built-in ones, always checked and never removed (the AI's own
 * settings file among them), then the Admin's own, which can be removed and added. A repository's own list adds to them;
 * a project's own list in its Settings replaces them (PRD l.849, Alvien to decide), and the page says so.
 */
function Areas({ areas, onChange }: { areas: ExtraArea[]; onChange: (a: ExtraArea[]) => void }) {
  const t = useT();
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [paths, setPaths] = useState("");
  const [error, setError] = useState<{ field: "name" | "paths"; error: string } | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const full = areas.length >= AREA_LIMITS.areas;
  const close = () => { setAdding(false); setName(""); setPaths(""); setError(null); requestAnimationFrame(() => addButton.current?.focus()); };
  const add = () => {
    const r = newArea(name, paths, areas, t);
    if ("error" in r) { setError(r); document.getElementById(`${id}-${r.field}`)?.focus(); return; }
    onChange([...areas, r.area]);
    close();
  };
  return (
    <div className="grid gap-3 py-3.5">
      <div className="grid gap-0.5">
        <span className="text-body text-fg">{t("admin.rules.areas")}</span>
        <span className="text-caption text-fg-3">{t("admin.rules.areasText", { security: t.actor("Security") })}</span>
      </div>
      <ul className="m-0 grid list-none gap-1 p-0">
        {BUILT_IN_AREAS.map((a) => (
          <li key={a.key} className="flex min-h-8 items-center gap-3">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-fg-3" />
            <span className="min-w-0 flex-1 text-body text-fg">{t(`admin.rules.area.${a.key}`)}<span className="sr-only">. {t("admin.rules.area.builtIn")}</span></span>
            <span className="max-w-56 truncate font-mono text-caption text-fg-3" title={a.paths.join(", ")}>{a.paths.join(", ")}</span>
          </li>
        ))}
        {areas.map((a) => (
          <li key={a.name} className="flex min-h-8 items-center gap-3">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
            <span className="min-w-0 flex-1 truncate text-body text-fg">{a.name}</span>
            <span className="max-w-56 truncate font-mono text-caption text-fg-3" title={a.paths.join(", ")}>{a.paths.join(", ")}</span>
            <Button type="button" size="icon-sm" variant="remove" aria-label={t("admin.rules.area.remove", { name: a.name })} title={t("admin.rules.area.remove", { name: a.name })}
              onClick={() => onChange(areas.filter((x) => x !== a))}>
              <Icon icon={RemoveIcon} />
            </Button>
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="grid gap-3 rounded-md bg-tray p-3">
          <Field id={`${id}-name`} label={t("admin.rules.area.name")} required error={error?.field === "name" ? error.error : null}>
            <Input id={`${id}-name`} value={name} maxLength={AREA_LIMITS.name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id={`${id}-paths`} label={t("admin.rules.area.paths")} note={t("admin.rules.area.pathsHint")} required error={error?.field === "paths" ? error.error : null}>
            <Textarea id={`${id}-paths`} value={paths} rows={2} spellCheck={false} className="font-mono" onChange={(e) => setPaths(e.target.value)} />
          </Field>
          <span className="flex gap-2">
            <Button type="button" variant="create" size="sm" onClick={add}><Icon icon={AddIcon} />{t("admin.rules.area.add")}</Button>
            <Button type="button" variant="ghost" size="sm" onClick={close}>{t("dialog.cancel")}</Button>
          </span>
        </div>
      ) : (
        <span className="grid justify-items-start gap-1">
          <Button ref={addButton} type="button" variant="create" size="sm" disabled={full} onClick={() => setAdding(true)}><Icon icon={AddIcon} />{t("admin.rules.area.add")}</Button>
          {full && <span className="text-caption text-fg-3">{t("admin.rules.area.full", { max: AREA_LIMITS.areas })}</span>}
        </span>
      )}
      <p className="m-0 text-caption text-fg-3">{t("admin.rules.areasProject")}</p>
    </div>
  );
}
