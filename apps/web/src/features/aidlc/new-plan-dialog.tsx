"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import type { BuildWith } from "@starterkit/shared/aidlc/build-with";
import type { SubmitAidlcRunAnswer } from "@starterkit/shared/contracts/aidlc";
import { BlockedButton, Field } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Select } from "@starterkit/ui/ui/select";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { BuildWithField } from "./build-with-field";
import { useT } from "./i18n/lang";
import { defaultProject } from "./new-request-model";
import { IDEA_MAX, IDEA_MIN, planBlock } from "./plan-model";
import { useGiveBack } from "./use-give-back";
import { useProduct } from "./use-product";

/**
 * New plan (PRD 1.53, mockup tiga-menu): for a project that is already there. One without code is planned from the words
 * written here. One with code gets its plan from that code, and says so: the engine reads no wish for it yet (PRD 19.8),
 * so no field is shown that it would ignore. The server decides again on Send, in the same words.
 */
export function NewPlanDialog({ projects, initial, onClose }: { projects: readonly { id: string; spaceId: string; name: string }[]; initial: string | null; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const id = useId();
  const qc = useQueryClient();
  const giveBack = useGiveBack();
  const [project, setProject] = useState(() => defaultProject(projects.map((p) => p.id), null, initial) ?? "");
  const [text, setText] = useState("");
  const [buildWith, setBuildWith] = useState<BuildWith | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projectRef = useRef<HTMLSelectElement>(null), textRef = useRef<HTMLTextAreaElement>(null);
  const chosen = projects.find((p) => p.id === project) ?? null;
  const q = useProduct(chosen?.spaceId ?? ""), p = q.data;
  const idea = p?.from === "idea", written = text.trim();
  const blocked = p ? planBlock(t, p) : null;
  const wait = !chosen ? null : q.isError && !p ? t("product.failed") : !p ? t("plans.checking") : blocked;

  async function send() {
    if (busy) return;
    setTried(true);
    if (!chosen) return projectRef.current?.focus();
    if (idea && written.length < IDEA_MIN) return textRef.current?.focus();
    setBusy(true); setError(null);
    try {
      const run = await api<SubmitAidlcRunAnswer>(`/api/spaces/${encodeURIComponent(chosen.spaceId)}/aidlc/runs`, {
        method: "POST", body: JSON.stringify({ title: chosen.name, text: idea ? written : t("product.codeText"), product: idea ? "idea" : "code", ...(idea && buildWith ? { buildWith } : {}) }),
      });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t(run.aiStopped ? "plans.sentStopped" : "plans.sent", { name: chosen.name }));
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)] sm:max-w-140" onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("plans.new")}</DialogTitle>
            <DialogDescription>{t("plans.newLead")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-5">
            <Field id={`${id}-project`} label={t("projects.col.project")} required error={tried && !chosen ? t("plans.pickProject") : null}>
              <Select ref={projectRef} id={`${id}-project`} value={project} disabled={busy} onChange={(e) => { setProject(e.target.value); setError(null); }}>
                <option value="" disabled>{t("req.pickProjectOption")}</option>
                {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
            {wait ? <p role="status" className="m-0 text-body-sm text-fg-2">{wait}</p>
              : idea ? (<>
                <Field id={`${id}-text`} label={t("plans.what")} required error={tried && written.length < IDEA_MIN ? t("req.textShort", { min: IDEA_MIN }) : null}>
                  <Textarea ref={textRef} id={`${id}-text`} rows={5} limit={IDEA_MAX} kit={kit} value={text} readOnly={busy} onChange={(e) => setText(e.target.value)} />
                </Field>
                <BuildWithField id={`${id}-build`} value={buildWith} disabled={busy} onChange={setBuildWith} />
              </>) : p && <p className="m-0 text-body-sm text-fg-2">{t("plans.codeNote")}</p>}
            {error && <p role="alert" className="m-0 text-body-sm text-down-ink">{error}</p>}
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{t("dialog.cancel")}</Button>
            <BlockedButton type="submit" variant="create-solid" caption={false} pending={busy} reason={wait}>{t("plans.create")}</BlockedButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
