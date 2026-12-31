"use client";

import { AGENT_SKILLS, CHECKS_RUN_ON } from "@starterkit/shared/aidlc/engine-tools";
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, type ReactNode, useRef, useState } from "react";
import { TEAM, type TeamAgent, TRIAL_AGENTS, type TrialAgent } from "@starterkit/shared/aidlc/org-policy";
import type { AdminAgentsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { Panel } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Icon } from "@starterkit/ui/ui/icon";
import { Switch } from "@starterkit/ui/ui/switch";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { LoadingShape } from "@/components/route-skeleton";
import { api, ApiError, errorText } from "@/lib/client/api";
import { useLeaveGuard } from "@/lib/client/use-leave-guard";
import { AIDLC_KEY, aidlcAdminAgents } from "@/lib/shared/queries";
import { RoleAvatar } from "../components/role-avatar";
import { ROLE_ICON } from "../components/role-rail-view";
import { StaleNotice } from "../components/stale-notice";
import { dialogWords } from "../dialog-words";
import { useT } from "../i18n/lang";
import { AgentPicks, CompareTable, Presets, SaveBar } from "./agent-models";
import { differing, type TeamSettings } from "./agent-models-model";
import { LoadFailed, SETTINGS_SHAPE } from "./ground-rules-screen";
import { SettingsFrame } from "./settings-frame";
import { useAdminAgents } from "./use-admin-insights";

const isTrial = (a: TeamAgent): a is TrialAgent => (TRIAL_AGENTS as readonly TeamAgent[]).includes(a);

/**
 * Settings / AI helpers (Q36, Q37; PRD 1.06, l.1016): the six agents as cards, what each does, when it joins, what it may
 * change and what it thinks with; the three trial agents have a switch for every project (off: called nowhere; on: as each
 * project's agent_roles say). Each agent has its own model and effort (PRD 19.7), all at once from three ready-made choices
 * or on its card, saved together; then what each one cost, and the tools behind the AI, only what the runs report.
 */
export function AiHelpersScreen() {
  const q = useAdminAgents();
  const skeleton = useDelayedFlag(!q.data && !q.error);
  return (
    <SettingsFrame tab="agents">
      {q.error && !q.data
        ? <LoadFailed error={q.error} onRetry={() => void q.refetch()} />
        : !q.data || skeleton
          ? <LoadingShape sections={SETTINGS_SHAPE} shown={skeleton} />
          : <>{q.error && <StaleNotice q={q} />}<Helpers d={q.data} /></>}
    </SettingsFrame>
  );
}

/**
 * What the agents think with, edited here and saved together. The edits stand on the settings they began from (`base`): a
 * newer version with the same settings (a trial agent switched, the ground rules saved) moves on under them, one with other
 * settings is taken at once while nothing is changed and else asks to be loaded, so nobody's change is written over.
 */
export function Helpers({ d }: { d: AdminAgentsDto }) {
  const t = useT();
  const qc = useQueryClient();
  const [base, setBase] = useState<TeamSettings>(d.settings);
  const [value, setValue] = useState<TeamSettings>(d.settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const changed = differing(value, base).length, moved = differing(d.settings, base).length > 0;
  const guard = useLeaveGuard(changed > 0 && !busy);
  const adopt = (s: TeamSettings) => { setBase(s); setValue(s); setError(null); };
  if (moved && !changed && !busy) adopt(d.settings);
  const edit = (s: TeamSettings) => { setValue(s); setError(null); };
  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await api<AdminAgentsDto>("/api/aidlc/admin/agents/models", { method: "POST", body: JSON.stringify({ baseVersion: d.version, settings: value }) });
      qc.setQueryData(aidlcAdminAgents().key, saved);
      adopt(saved.settings);
      toast.success(t("admin.models.saved"));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? t("admin.settings.stale") : errorText(e));
    } finally {
      saving.current = false;
      setBusy(false);
      void qc.invalidateQueries({ queryKey: AIDLC_KEY });
    }
  }
  return (
    // A column, not a grid: the bar sticks to the window's foot inside the whole of it.
    <div className="flex flex-col gap-6">
      <Presets value={value} disabled={busy} onPick={edit} />
      <Team d={d} picks={(a) => <AgentPicks agent={a} value={value[a]} saved={base[a]} disabled={busy} onChange={(s) => edit({ ...value, [a]: s })} />} />
      <CompareTable rows={d.compare} />
      <Tools d={d} />
      {changed > 0 && (
        <SaveBar count={changed} busy={busy} error={moved && !busy ? t("admin.settings.stale") : error} onReload={moved && !busy ? () => adopt(d.settings) : null}
          onCancel={() => edit(base)} onSave={() => void save()} />
      )}
      {guard.leaving && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) guard.stay(); }} auditFields={false} reasons={[]} destructive title={t("admin.rules.leaveTitle")}
          onCloseAutoFocus={(e) => { e.preventDefault(); guard.restoreFocus(); }}
          description={t("admin.models.leaveBody")} impact={[t("admin.rules.leaveImpact")]} actionLabel={t("admin.rules.leaveAction")} onConfirm={async () => guard.leave()} />
      )}
    </div>
  );
}

function Team({ d, picks }: { d: AdminAgentsDto; picks: (a: TeamAgent) => ReactNode }) {
  const t = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<TrialAgent | null>(null);
  async function turn(agent: TrialAgent, on: boolean) {
    // The pressed switch keeps its focus while the change runs (only the others are disabled); a second press waits.
    if (busy) return;
    setBusy(agent);
    const name = t.actor(agent);
    try {
      await api<AdminAgentsDto>("/api/aidlc/admin/agents", { method: "POST", body: JSON.stringify({ baseVersion: d.version, agent, on }) });
      toast.success(t(on ? "admin.agents.turnedOn" : "admin.agents.turnedOff", { name }));
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 409 ? t("admin.settings.stale") : `${t("admin.agents.failed", { name })} ${errorText(e)}`);
    } finally {
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      setBusy(null);
    }
  }
  return (
    <section aria-labelledby="ai-team" className="grid gap-4">
      <div className="grid gap-0.5">
        <h2 id="ai-team" className="m-0 text-title-3 text-fg">{t("admin.agents.team")}</h2>
        <p className="m-0 text-body-sm text-fg-2">{t("admin.agents.teamText")}</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {TEAM.map((a) => {
          const name = t.actor(a);
          const trial = isTrial(a);
          const on = !trial || !d.agentsOff.includes(a);
          const noteId = `agent-${a}-off`;
          return (
            <Panel key={a} size="roomy">
              <div data-slot="agent-card" data-agent={a} className="flex items-start gap-4">
                <RoleAvatar actor={a} name={name} glyph={<Icon icon={ROLE_ICON[a]} className="size-5" />} />
                <div className="grid min-w-0 flex-1 gap-3">
                  <div className="flex items-start gap-4">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-body font-medium text-fg">
                        {name}{trial && <span className="text-caption font-normal text-fg-3">{t("admin.agents.trying")}</span>}
                      </p>
                      <p className="m-0 text-body-sm text-fg-2">{t(`admin.agents.does.${a}`)}</p>
                    </div>
                    {trial
                      ? <Switch checked={on} disabled={busy !== null && busy !== a} label={t("admin.agents.switch", { name })} describedBy={on ? undefined : noteId}
                          className={busy === a ? "motion-safe:animate-pulse" : undefined} onChange={(next) => void turn(a, next)} />
                      : <span className="shrink-0 text-caption text-fg-3">{t("admin.agents.alwaysOn")}</span>}
                  </div>
                  <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 text-body-sm">
                    <dt className="text-fg-3">{t("admin.agents.joins")}</dt><dd className="m-0 text-fg">{t(`admin.agents.joinsWhen.${a}`)}</dd>
                    <dt className="text-fg-3">{t("admin.agents.canChange")}</dt><dd className="m-0 text-fg">{t(`admin.agents.changes.${a}`)}</dd>
                    <dt className="pt-1.5 text-fg-3">{t("admin.agents.thinks")}</dt>
                    <dd className="m-0">{picks(a)}</dd>
                  </dl>
                  {!on && <p id={noteId} className="m-0 text-body-sm text-fg-2">{t("admin.agents.offNote")}</p>}
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </section>
  );
}

/** What the AI runs on (Q37): the coding tool's version as the newest live or recorded run noted it, where the checks run and the skills given out (`engine-tools.ts`). */
function Tools({ d }: { d: AdminAgentsDto }) {
  const t = useT();
  const tool = d.codingTool;
  const card = (label: string, value: string, note: string) => (
    <Panel size="roomy">
      <div className="grid gap-1">
        <span className="text-caption text-fg-3">{label}</span>
        <span className="text-body font-medium text-fg">{value}</span>
        <span className="text-caption text-fg-3">{note}</span>
      </div>
    </Panel>
  );
  return (
    <section aria-labelledby="ai-tools" className="grid gap-4">
      <div className="grid gap-0.5">
        <h2 id="ai-tools" className="m-0 text-title-3 text-fg">{t("admin.tools.title")}</h2>
        <p className="m-0 text-body-sm text-fg-2">{t("admin.tools.text")}</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {tool
          ? card(t("admin.tools.coding"), t("admin.tools.codingValue", { version: tool.version }), t("admin.tools.codingSeen", { date: t.dateTime(Date.parse(tool.seenAt)) }))
          : card(t("admin.tools.coding"), t("admin.tools.codingNone"), t("admin.tools.codingNoneText"))}
        {card(t("admin.tools.checks"), t(`admin.tools.checksOn.${CHECKS_RUN_ON}`), t(`admin.tools.checksOn.${CHECKS_RUN_ON}Text`))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        {AGENT_SKILLS.map((a) => (
          <Fragment key={a.agent}>
            {card(t("admin.tools.skills", { agent: t.actor(a.agent) }), a.skills.map((s) => s.name).join(", "), t("admin.tools.skillsText", { agent: t.actor(a.agent) }))}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
