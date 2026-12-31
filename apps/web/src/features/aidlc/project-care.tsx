"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useRef, useState } from "react";
import { BRAND } from "@starterkit/shared/brand";
import { problemOf, readLocation, SIGN_IN_OWNER } from "@starterkit/shared/aidlc/new-project";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { Field, Panel } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { returnToMore } from "@/components/shell/page-header";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { dialogWords } from "./dialog-words";
import { useT } from "./i18n/lang";
import { LiveOffDialog } from "./components/live-off-dialog";
import { useLiveSwitch } from "./use-aidlc";

const url = (space: string, what: string) => `/api/spaces/${encodeURIComponent(space)}/aidlc/project/${what}`;

export type CareAction = "archive" | "delete" | "liveOff";
/**
 * Archive project and Delete project, from the ⋯ menu of the project's page (PRD 1.31). Both say what happens first;
 * Delete also asks for the project's name, since its history can't be brought back.
 */
export function ProjectCareDialog({ space, project, action, onClose }: { space: string; project: AidlcProjectDto; action: CareAction; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const router = useRouter();
  const name = project.name;
  const shared = { ...dialogWords(t), open: true, onOpenChange: (o: boolean) => { if (!o) onClose(); }, auditFields: false as const, reasons: [], destructive: true, onCloseAutoFocus: returnToMore };
  const switchLive = useLiveSwitch(space);
  if (action === "liveOff") return <LiveOffDialog onClose={onClose} onConfirm={(reason) => switchLive(false, reason)} onCloseAutoFocus={returnToMore} />;
  if (action === "archive") {
    return (
      <LazyConfirmActionDialog {...shared} title={t("projectManage.archiveTitle", { name })} description={t("projectManage.archiveBody")}
        impact={[t("projectManage.archiveImpact1"), t("projectManage.archiveImpact2"), t("projectManage.archiveImpact3"), ...(project.liveApp && !project.liveApp.off ? [t("projectManage.archiveImpactLive")] : [])]} actionLabel={t("projectManage.archive")}
        onConfirm={async () => {
          await api<AidlcProjectDto>(url(space, "archive"), { method: "POST", body: JSON.stringify({ archived: true }) });
          toast.success(t("projectManage.archived", { name }));
          await qc.invalidateQueries({ queryKey: AIDLC_KEY });
        }} />
    );
  }
  return (
    <LazyConfirmActionDialog {...shared} title={t("projectManage.deleteTitle", { name })} description={t("projectManage.deleteBody")} confirmText={name.trim().replace(/\s+/g, " ")}
      impact={[t("projectManage.deleteImpact1"), t("projectManage.deleteImpact2", { app: BRAND.name }), ...(project.liveApp ? [t("projectManage.deleteImpactLive")] : []), t(project.setup.sentTo ? "projectManage.deleteImpact3" : "projectManage.deleteImpact3None")]}
      actionLabel={t("projectManage.delete")}
      onConfirm={async (v) => {
        await api(url(space, "delete"), { method: "POST", body: JSON.stringify({ name: v.confirm.trim() }) });
        // Leave first: refreshing first would ask again for a project that is gone; the list reads itself anew.
        router.push("/aidlc/projects");
        toast.success(t("projectManage.deleted", { name }));
        void qc.invalidateQueries({ queryKey: AIDLC_KEY, refetchType: "none" });
      }} />
  );
}

/**
 * Where approved changes go (PRD 1.31), in the Settings tab: the folder or repository they are sent to, or the way to
 * connect an empty GitHub repository. What the server's own switch does is said beside it, never promised past it.
 */
export function ProjectCode({ space, project, githubPush }: { space: string; project: AidlcProjectDto; githubPush: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const said = (text: string) => { const p = problemOf(text); return p ? t(`location.problem.${p.key}`, p.vars) : text; };
  const refuse = (text: string) => { setError(said(text)); input.current?.focus(); };
  const sentTo = project.setup.sentTo;

  async function connect(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const read = readLocation(location);
    if ("problem" in read) { refuse(read.problem); return; }
    setBusy(true);
    setError(null);
    try {
      await api<AidlcProjectDto>(url(space, "source"), { method: "POST", body: JSON.stringify({ location }) });
      toast.success(t(githubPush ? "projectManage.connected" : "projectManage.connectedOff", { name: project.name }));
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    } catch (err) {
      refuse(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel size="roomy" title={t("projectManage.code")} description={t(sentTo ? "projectManage.codeSent" : "projectManage.codeLocal")}>
      {sentTo ? (
        <div data-help="code-goes" className="grid gap-2">
          <p className="m-0 font-mono text-body-sm wrap-anywhere text-fg">{sentTo}</p>
          {project.setup.source === "github" && !githubPush && <p className="m-0 text-body-sm text-fg-2">{t("projectManage.pushOff")}</p>}
        </div>
      ) : (
        <form noValidate data-help="code-goes" onSubmit={(e) => void connect(e)} className="grid gap-4">
          <Field id={`${id}-repo`} label={t("projectManage.repo")} required error={error} note={t("projectManage.repoNote", { owner: SIGN_IN_OWNER })}>
            <Input ref={input} id={`${id}-repo`} value={location} maxLength={500} autoComplete="off" spellCheck={false} placeholder={`https://github.com/${SIGN_IN_OWNER}/my-app`} className="font-mono"
              onChange={(e) => { setLocation(e.target.value); setError(null); }} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="secondary" pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("projectManage.connect")}</Button>
            <span className="text-body-sm text-fg-2">{t(githubPush ? "projectManage.connectNext" : "projectManage.pushOff")}</span>
          </div>
        </form>
      )}
    </Panel>
  );
}
