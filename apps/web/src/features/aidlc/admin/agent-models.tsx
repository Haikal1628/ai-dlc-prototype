"use client";

import { type ReactNode, useRef } from "react";
import { type AgentSetting, EFFORTS, modelName, MODEL_IDS, type Preset, PRESETS } from "@starterkit/shared/aidlc/model";
import type { TeamAgent } from "@starterkit/shared/aidlc/org-policy";
import type { AdminAgentsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { EmptyState, Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { formatDecimal } from "@starterkit/ui/lib/format";
import { nextIndex } from "@starterkit/ui/lib/roving";
import { Button } from "@starterkit/ui/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, ChevronDownIcon, ColumnChartIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@starterkit/ui/ui/table";
import { useT } from "../i18n/lang";
import { usdText } from "../usd";
import { againText, compareRows, modelText, nearestPreset, PRESET_KEYS, type TeamSettings } from "./agent-models-model";

/** The three ready-made choices (PRD 19.7, mockup agents-model): one press fills in every agent; nothing is saved yet. */
export function Presets({ value, disabled, onPick }: { value: TeamSettings; disabled: boolean; onPick: (s: TeamSettings) => void }) {
  const t = useT();
  const group = useRef<HTMLDivElement>(null);
  const near = nearestPreset(value), chosen: Preset | null = near.differs.length ? null : near.preset;
  return (
    <section aria-labelledby="ai-models" className="grid gap-3">
      <div className="grid gap-0.5">
        <h2 id="ai-models" className="m-0 text-title-3 text-fg">{t("admin.models.title")}</h2>
        <p className="m-0 text-body-sm text-fg-2">{t("admin.models.text")}</p>
      </div>
      <div ref={group} role="radiogroup" aria-labelledby="ai-models" className="grid gap-4 xl:grid-cols-3">
        {PRESET_KEYS.map((k, i) => {
          const on = k === chosen;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} disabled={disabled} tabIndex={on || (!chosen && i === 0) ? 0 : -1} onClick={() => onPick(PRESETS[k])}
              onKeyDown={(e) => {
                const n = nextIndex(i, e.key, PRESET_KEYS.length);
                if (n == null) return;
                e.preventDefault();
                onPick(PRESETS[PRESET_KEYS[n]!]);
                group.current?.querySelectorAll<HTMLElement>("[role=radio]")[n]?.focus();
              }}
              className={cn("flex cursor-pointer items-start gap-3 rounded-xl border bg-card px-5 py-4 text-left shadow-xs outline-none transition-colors duration-(--dur-fast) hover:bg-tray focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary disabled:cursor-default dark:shadow-none",
                on ? "border-action inset-ring-1 inset-ring-action" : "border-line")}>
              <span aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0 rounded-full transition-colors duration-(--dur-fast)", on ? "border-5 border-action" : "border border-control-border")} />
              <span className="grid gap-1">
                <span className="text-body font-medium text-fg">{t(`admin.models.preset.${k}`)}</span>
                <span className="text-body-sm text-fg-2">{t(`admin.models.presetText.${k}`)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p role="status" className={chosen ? "sr-only" : "m-0 flex items-baseline gap-2 text-body-sm text-fg-2"}>
        {!chosen && <><span aria-hidden="true" className="size-1.5 shrink-0 self-center rounded-full bg-action" />
          <span>{t("admin.models.custom", { preset: t(`admin.models.preset.${near.preset}`), agents: near.differs.map((a) => t.actor(a)).join(", ") })}</span></>}
      </p>
    </section>
  );
}

/** One of a card's two menus: what is chosen now, and each choice with a line on what it means. */
function Pick<V extends string>({ label, text, value, options, changed, disabled, foot, onPick }: {
  label: string; text: string; value: V; options: readonly { value: V; name: string; about: string }[]; changed: boolean; disabled: boolean; foot?: ReactNode; onPick: (v: V) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" aria-label={label} disabled={disabled} className={cn("group gap-2 px-3 font-medium", changed && "border-action")}>
          {text}<Icon icon={ChevronDownIcon} className="size-4 shrink-0 text-fg-3 transition-transform duration-(--dur-fast) group-data-[state=open]:rotate-180" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="p-1.5">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onPick(v as V)}>
          {options.map((o) => (
            // The mockup's tick stands in for the menu's dot.
            <DropdownMenuRadioItem key={o.value} value={o.value} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 gap-y-0 py-2 pr-3 pl-2 [&>span:first-child]:hidden">
              <span className="self-start pt-0.5">{o.value === value && <Icon icon={CheckIcon} className="size-4" />}</span>
              <span className="grid"><span>{o.name}</span><span className="text-caption text-fg-3">{o.about}</span></span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {foot && <DropdownMenuLabel className="mt-1 border-t border-line py-2 pl-8.5 text-caption font-normal text-fg-3">{foot}</DropdownMenuLabel>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What one agent thinks with, on its card: its model, its effort, and what a retry does to it. */
export function AgentPicks({ agent, value, saved, disabled, onChange }: { agent: TeamAgent; value: AgentSetting; saved: AgentSetting; disabled: boolean; onChange: (s: AgentSetting) => void }) {
  const t = useT();
  const name = t.actor(agent);
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap gap-2">
        <Pick label={t("admin.models.model", { name, model: modelName(value.model) })} text={modelName(value.model)} value={value.model} changed={value.model !== saved.model} disabled={disabled}
          options={MODEL_IDS.map((id) => ({ value: id, name: modelName(id), about: modelText(t, id) }))} foot={t("admin.models.priceNote")} onPick={(model) => onChange({ ...value, model })} />
        <Pick label={t("admin.models.effort", { name, effort: value.effort })} text={t("admin.models.effortValue", { effort: value.effort })} value={value.effort} changed={value.effort !== saved.effort} disabled={disabled}
          options={EFFORTS.map((e) => ({ value: e, name: e, about: t(`admin.models.effortText.${e}`) }))} onPick={(effort) => onChange({ ...value, effort })} />
      </div>
      <span className="text-caption text-fg-3">{againText(t, value.effort)}</span>
    </div>
  );
}

/** The bar that follows the page while something is changed: how much, Cancel and Save. */
export function SaveBar({ count, busy, error, onReload, onCancel, onSave }: { count: number; busy: boolean; error: string | null; onReload: (() => void) | null; onCancel: () => void; onSave: () => void }) {
  const t = useT();
  return (
    <div data-slot="models-save" className="sticky bottom-5 z-10 flex max-w-full animate-enter flex-wrap items-center gap-x-6 gap-y-3 self-center rounded-lg border border-line bg-raised py-3 pr-3 pl-5 shadow-overlay">
      <div className="grid">
        <p role="status" className="m-0 text-body font-medium text-fg">{count === 1 ? t("admin.models.changedOne") : t("admin.models.changed", { n: count })}</p>
        {error ? <p role="alert" className="m-0 max-w-120 text-body-sm text-down-ink">{error}</p> : <p className="m-0 text-caption text-fg-3">{t("admin.models.forNew")}</p>}
      </div>
      <span className="ml-auto flex gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>{t("admin.models.cancel")}</Button>
        {onReload
          ? <Button type="button" onClick={onReload}><Icon icon={RefreshIcon} />{t("admin.settings.reload")}</Button>
          : <Button type="button" pending={busy} onClick={onSave}>{t("admin.models.save")}</Button>}
      </span>
    </div>
  );
}

/** Cost and retries per agent and model (M-5), counted from the finished requests' own logs. */
export function CompareTable({ rows }: { rows: AdminAgentsDto["compare"] }) {
  const t = useT();
  const right = "whitespace-nowrap text-right tabular-nums";
  return (
    <Panel size="roomy" title={t("admin.compare.title")} description={t("admin.compare.text")} flush>
      {rows.length === 0 ? <EmptyState icon={ColumnChartIcon} title={t("admin.compare.emptyTitle")} description={t("admin.compare.emptyText")} /> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("admin.compare.agent")}</TableHead><TableHead>{t("admin.compare.model")}</TableHead>
              <TableHead className="text-right">{t("admin.compare.requests")}</TableHead><TableHead className="text-right">{t("admin.compare.usd")}</TableHead>
              <TableHead className="text-right">{t("admin.compare.retries")}</TableHead><TableHead>{t("admin.compare.notes")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {compareRows(t, rows).map((x) => (
              <TableRow key={x.key}>
                <TableCell className="whitespace-nowrap"><span className={x.first ? undefined : "sr-only"}>{t.actor(x.agent)}</span></TableCell>
                <TableCell className="whitespace-nowrap">{modelName(x.model)}</TableCell>
                <TableCell className={right}>{x.requests}</TableCell>
                <TableCell className={right}>{usdText(x.usd)}</TableCell>
                <TableCell className={right}>{formatDecimal(x.retries, 1, true)}</TableCell>
                <TableCell className="text-body-sm text-fg-2">{x.note}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
