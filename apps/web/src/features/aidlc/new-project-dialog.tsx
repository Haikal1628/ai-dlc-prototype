"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ComponentProps, useId, useRef, useState } from "react";
import { BRAND } from "@starterkit/shared/brand";
import { problemOf, readLocation, SIGN_IN_OWNER } from "@starterkit/shared/aidlc/new-project";
import type { Agent } from "@starterkit/shared/aidlc/run";
import { NEW_APP_AGENTS, PROJECT_AGENTS } from "@starterkit/shared/aidlc/settings";
import type { AidlcNewProjectDto } from "@starterkit/shared/contracts/aidlc";
import { Field, RadioGroup } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { failedField, locationShown, whereMade } from "./new-project-model";
import { useGiveBack } from "./use-give-back";

type Where = "empty" | "existing";
/** A GitHub address of the one owner this computer's sign-in sends to (letter case aside, as GitHub). */
const signInOwner = (location: string) => {
  const l = readLocation(location);
  return "kind" in l && l.kind === "github" && l.owner.toLowerCase() === SIGN_IN_OWNER.toLowerCase();
};
const CODE = "font-mono text-caption";
/** On every project from its first request; the others start off (`PROJECT_AGENTS`), but for a new app's (`NEW_APP_AGENTS`). */
const ALWAYS: readonly Agent[] = ["Planner", "Builder", "QA"];

const all = (t: T, agents: readonly Agent[]) => new Intl.ListFormat(t.lang, { type: "conjunction" }).format(agents.map((a) => t.actor(a)));

/** The location field with what it was read as on its right. The field's id and aria props reach the input itself. */
function LocationInput({ kind, ...input }: { kind: string | null } & ComponentProps<typeof Input>) {
  // What the field was read as is part of its description, so a screen reader hears "Folder on this computer" too.
  const kindId = input.id ? `${input.id}-kind` : undefined;
  const described = [input["aria-describedby"], kind ? kindId : undefined].filter(Boolean).join(" ") || undefined;
  return (
    <div className="relative">
      <Input {...input} aria-describedby={described} className="pr-44 font-mono" autoComplete="off" spellCheck={false} placeholder="D:/work/my-app" />
      {kind && <span id={kindId} data-slot="location-kind" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-caption text-fg-3">{kind}</span>}
    </div>
  );
}

/**
 * New project (F-A5, PRD 0.74 "Project baru", mockup project-baru/new-project): the project's name, then where the code
 * lives: Start empty, or one field that takes a folder on this computer or a GitHub address and says which as it is
 * typed. The server checks it on Create (a problem under its field, a taken name under the name); the project's folder is
 * then made by a job, and its page opens on Members. Nothing about Practice: every project runs live (decision 34).
 */
export function NewProjectDialog({ root, githubPush, onClose }: { root: string | null; githubPush: boolean; onClose: () => void }) {
  const t = useT();
  const id = useId();
  const qc = useQueryClient();
  const router = useRouter();
  const giveBack = useGiveBack();
  const [name, setName] = useState("");
  const [where, setWhere] = useState<Where>("empty");
  const [location, setLocation] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ field: "name" | "location" | "form"; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);

  const shown = where === "existing" ? locationShown(location) : null;
  const path = whereMade(root, name);
  // A location problem in the page's language (the server and readLocation write the shared English text).
  const said = (text: string) => { const p = problemOf(text); return p ? t(`location.problem.${p.key}`, p.vars) : text; };
  const nameError = failed?.field === "name" ? said(failed.text) : tried && !name.trim() ? t("newProject.nameMissing") : null;
  const locationError = where !== "existing" ? null
    : failed?.field === "location" ? said(failed.text)
    : shown && "problem" in shown ? (tried ? said(shown.problem) : null)
    : tried && !shown ? t("newProject.locationMissing") : null;

  async function create() {
    if (busy) return;
    setTried(true);
    const locationOk = where === "empty" || (shown && !("problem" in shown));
    // After the error renders, and again when the field already had focus, so a screen reader reads it (review).
    const refocus = (el: HTMLInputElement | null) => requestAnimationFrame(() => { el?.blur(); el?.focus(); });
    if (!name.trim()) return refocus(nameRef.current);
    if (!locationOk) return refocus(locationRef.current);
    setBusy(true); setFailed(null);
    try {
      const out = await api<AidlcNewProjectDto>("/api/aidlc/projects", {
        method: "POST", body: JSON.stringify({ name: name.trim(), location: where === "existing" ? location.trim() : null }),
      });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t("newProject.created", { name: out.project.name }));
      onClose();
      router.push(`/aidlc/projects/${encodeURIComponent(out.project.id)}?tab=members`);
    } catch (e) {
      const field = failedField(e);
      setFailed({ field: field === "location" && where !== "existing" ? "form" : field, text: errorText(e) });
      setBusy(false);
      requestAnimationFrame(() => (field === "name" ? nameRef : field === "location" ? locationRef : null)?.current?.focus());
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)] sm:max-w-160" onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("newProject.title")}</DialogTitle>
            <DialogDescription className="sr-only">{t("newProject.description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-5">
            <Field id={`${id}-name`} label={t("newProject.name")} required error={nameError}>
              <Input ref={nameRef} id={`${id}-name`} value={name} maxLength={100} autoComplete="off" onChange={(e) => { setName(e.target.value); if (failed?.field === "name") setFailed(null); }} />
            </Field>
            <div className="grid gap-2">
              <RadioGroup<Where> name={`${id}-where`} legend={t("newProject.where")} variant="cards" value={where} onChange={(v) => { setWhere(v); if (failed?.field !== "name") setFailed(null); }}
                options={[
                  { value: "empty", label: t("newProject.empty"), description: t("newProject.emptyNote") },
                  { value: "existing", label: t("newProject.existing"), description: t("newProject.existingNote") },
                ]} />
              {where === "empty" && path && (
                <p className="m-0 text-body-sm text-fg-3">{t("newProject.emptyMakes", { app: BRAND.name, path }).split(path).flatMap((part, i) => (i ? [<span key={i} className={CODE}>{path}</span>, part] : [part]))}</p>
              )}
            </div>
            {where === "existing" && (
              <Field id={`${id}-location`} label={t("newProject.location")} required error={locationError}
                note={shown && !("problem" in shown) ? (shown.kind === "folder" ? t("newProject.folderNote", { app: BRAND.name }) : `${path ? `${t("newProject.githubNote", { path })} ` : ""}${t("newProject.githubOwner", { owner: SIGN_IN_OWNER })}`) : undefined}>
                <LocationInput ref={locationRef} id={`${id}-location`} value={location} kind={shown && !("problem" in shown) ? t(`newProject.kind.${shown.kind}`) : null}
                  onChange={(e) => { setLocation(e.target.value); if (failed?.field === "location") setFailed(null); }} />
              </Field>
            )}
            {where === "existing" && shown && !("problem" in shown) && shown.kind === "github" ? (
              <section className="grid gap-1 rounded-lg bg-tray px-4 py-3">
                <h3 className="m-0 text-label text-fg">{t("newProject.githubChanges")}</h3>
                <p className="m-0 text-body-sm text-fg-2">{!githubPush ? t("newProject.githubChangesOff")
                  : !signInOwner(location) ? t("newProject.githubChangesNoAccess", { owner: SIGN_IN_OWNER })
                  : t("newProject.githubChangesText")}</p>
                <p className="m-0 text-body-sm text-fg-2">{t("newProject.githubFigma")}</p>
              </section>
            ) : (
              <section className="grid gap-1 rounded-lg bg-tray px-4 py-3">
                <h3 className="m-0 text-label text-fg">{t("newProject.next")}</h3>
                <p className="m-0 text-body-sm text-fg-2">{t("newProject.nextOwner")}</p>
                <p className="m-0 text-body-sm text-fg-2">{t("newProject.nextMembers")}</p>
                <p className="m-0 text-body-sm text-fg-2">{where === "empty"
                  ? t("newProject.nextAgentsNew", { on: all(t, ALWAYS), also: all(t, NEW_APP_AGENTS), off: all(t, PROJECT_AGENTS.filter((a) => !NEW_APP_AGENTS.includes(a))) })
                  : t("newProject.nextAgents", { on: all(t, ALWAYS), off: all(t, PROJECT_AGENTS) })}</p>
                {where === "empty" && <p className="m-0 text-body-sm text-fg-2">{t("newProject.nextFigma")}</p>}
              </section>
            )}
            {failed?.field === "form" && <p role="alert" className="m-0 text-body-sm text-down-ink">{said(failed.text)}</p>}
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{t("dialog.cancel")}</Button>
            <Button type="submit" variant="create-solid" pending={busy}>{t("newProject.create")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
