"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ComponentProps, useId, useRef, useState } from "react";
import { BRAND } from "@starterkit/shared/brand";
import type { BuildWith } from "@starterkit/shared/aidlc/build-with";
import { problemOf, readLocation, SIGN_IN_OWNER } from "@starterkit/shared/aidlc/new-project";
import type { AidlcNewProjectDto } from "@starterkit/shared/contracts/aidlc";
import { Field, Segmented } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Input } from "@starterkit/ui/ui/input";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { BuildWithField } from "./build-with-field";
import { useT } from "./i18n/lang";
import { failedField, locationShown, whereMade } from "./new-project-model";
import { IDEA_MAX, IDEA_MIN } from "./plan-model";
import { useGiveBack } from "./use-give-back";

type Kind = "app" | "code";
/** A GitHub address of the one owner this computer's sign-in sends to (letter case aside, as GitHub). */
const signInOwner = (location: string) => {
  const l = readLocation(location);
  return "kind" in l && l.kind === "github" && l.owner.toLowerCase() === SIGN_IN_OWNER.toLowerCase();
};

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
 * New project (F-A5, PRD 1.53, mockup tiga-menu), the one place a project is made. A new app: its name and what it is for;
 * the AI plans it as soon as its folder is made, and Planning opens. Code that is already there: its name and one field
 * that takes a folder on this computer or a GitHub address and says which as it is typed. The server checks it on Create
 * (a problem under its field, a taken name under the name); a job then makes the project's folder.
 */
export function NewProjectDialog({ root, githubPush, onClose }: { root: string | null; githubPush: boolean; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const id = useId();
  const qc = useQueryClient();
  const router = useRouter();
  const giveBack = useGiveBack();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("app");
  const [idea, setIdea] = useState("");
  const [buildWith, setBuildWith] = useState<BuildWith | null>(null);
  const [location, setLocation] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ field: "name" | "location" | "form"; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const ideaRef = useRef<HTMLTextAreaElement>(null);

  const code = kind === "code", written = idea.trim();
  const shown = code ? locationShown(location) : null;
  const path = whereMade(root, name);
  // A location problem in the page's language (the server and readLocation write the shared English text).
  const said = (text: string) => { const p = problemOf(text); return p ? t(`location.problem.${p.key}`, p.vars) : text; };
  const nameError = failed?.field === "name" ? said(failed.text) : tried && !name.trim() ? t("newProject.nameMissing") : null;
  const ideaError = !code && tried && written.length < IDEA_MIN ? t("req.textShort", { min: IDEA_MIN }) : null;
  const locationError = !code ? null
    : failed?.field === "location" ? said(failed.text)
    : shown && "problem" in shown ? (tried ? said(shown.problem) : null)
    : tried && !shown ? t("newProject.locationMissing") : null;

  async function create() {
    if (busy) return;
    setTried(true);
    // After the error renders, and again when the field already had focus, so a screen reader reads it (review).
    const refocus = (el: HTMLElement | null) => requestAnimationFrame(() => { el?.blur(); el?.focus(); });
    if (!name.trim()) return refocus(nameRef.current);
    if (code && (!shown || "problem" in shown)) return refocus(locationRef.current);
    if (!code && written.length < IDEA_MIN) return refocus(ideaRef.current);
    setBusy(true); setFailed(null);
    try {
      const out = await api<AidlcNewProjectDto>("/api/aidlc/projects", {
        method: "POST", body: JSON.stringify({ name: name.trim(), ...(code ? { location: location.trim() } : { location: null, idea: written, ...(buildWith ? { buildWith } : {}) }) }),
      });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t(code ? "newProject.created" : "newProject.createdApp", { name: out.project.name }));
      onClose();
      if (!code) router.push("/aidlc/plans");
    } catch (e) {
      const field = failedField(e);
      setFailed({ field: field === "location" && !code ? "form" : field, text: errorText(e) });
      setBusy(false);
      requestAnimationFrame(() => (field === "name" ? nameRef : field === "location" ? locationRef : null)?.current?.focus());
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)] sm:max-w-140" onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("newProject.title")}</DialogTitle>
            <DialogDescription className="sr-only">{t("newProject.description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-5">
            <Segmented<Kind> fill size="lg" label={t("newProject.from")} value={kind} onChange={(v) => { setKind(v); setTried(false); if (failed?.field !== "name") setFailed(null); }}
              options={[{ value: "app", label: t("newProject.app") }, { value: "code", label: t("newProject.code") }]} />
            <Field id={`${id}-name`} label={t("newProject.name")} required error={nameError}>
              <Input ref={nameRef} id={`${id}-name`} value={name} maxLength={100} autoComplete="off" onChange={(e) => { setName(e.target.value); if (failed?.field === "name") setFailed(null); }} />
            </Field>
            {code ? (
              <Field id={`${id}-location`} label={t("newProject.location")} required error={locationError}
                note={shown && !("problem" in shown) ? (shown.kind === "folder" ? t("newProject.folderNote", { app: BRAND.name }) : `${path ? `${t("newProject.githubNote", { path })} ` : ""}${t("newProject.githubOwner", { owner: SIGN_IN_OWNER })}`) : undefined}>
                <LocationInput ref={locationRef} id={`${id}-location`} value={location} kind={shown && !("problem" in shown) ? t(`newProject.kind.${shown.kind}`) : null}
                  onChange={(e) => { setLocation(e.target.value); if (failed?.field === "location") setFailed(null); }} />
              </Field>
            ) : (<>
              <Field id={`${id}-idea`} label={t("newProject.idea")} required error={ideaError}>
                <Textarea ref={ideaRef} id={`${id}-idea`} rows={5} limit={IDEA_MAX} kit={kit} value={idea} onChange={(e) => setIdea(e.target.value)} />
              </Field>
              <BuildWithField id={`${id}-build`} value={buildWith} disabled={busy} onChange={setBuildWith} />
            </>)}
            {shown && !("problem" in shown) && shown.kind === "github" && (
              <section className="grid gap-1 rounded-lg bg-tray px-4 py-3">
                <h3 className="m-0 text-label text-fg">{t("newProject.githubChanges")}</h3>
                <p className="m-0 text-body-sm text-fg-2">{!githubPush ? t("newProject.githubChangesOff")
                  : !signInOwner(location) ? t("newProject.githubChangesNoAccess", { owner: SIGN_IN_OWNER })
                  : t("newProject.githubChangesText")}</p>
                <p className="m-0 text-body-sm text-fg-2">{t("newProject.githubFigma")}</p>
              </section>
            )}
            <p className="m-0 text-caption text-fg-3">{t(code ? "newProject.codeNext" : "newProject.appNext")}</p>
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
