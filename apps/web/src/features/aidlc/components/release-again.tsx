"use client";
import { type FormEvent, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { BlockedButton, Field, Panel } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon, SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { useT } from "../i18n/lang";
import { useAidlcActions } from "../use-aidlc";
import { useGiveBack } from "../use-give-back";

const REASON_MAX = 2000;
export type Releasable = NonNullable<AidlcProjectDto["releasable"]>;

/**
 * The version in the app's code that is not live (PRD 19.6 R-3), on the project's page: which request brought it, why it is
 * not live, and the way to release it without a new request. Who may not release it reads who may.
 */
export function ReleaseAgainLine({ space, version, archived }: { space: string; version: Releasable; archived: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const label = t("releaseAgain.button");
  return (
    <Panel>
      <div data-slot="release-again" className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <p className="m-0 text-body font-medium text-fg">{t(version.unfinished ? "releaseAgain.titleUnfinished" : "releaseAgain.title")}</p>
          <p className="m-0 text-body-sm text-fg-2">
            <Link href={`/aidlc/requests/${version.runId}`} className="font-medium text-fg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">#{version.run} {version.title}</Link>{" "}
            {t(`releaseAgain.why.${version.unfinished ? "unfinished" : version.stage}`)}
          </p>
        </div>
        {version.may && !archived ? <Button variant="secondary" onClick={() => setOpen(true)}><Icon icon={RefreshIcon} />{label}</Button>
          : <BlockedButton variant="secondary" reason={t(archived ? "releaseAgain.archived" : "releaseAgain.who")}><Icon icon={RefreshIcon} />{label}</BlockedButton>}
      </div>
      {open && <ReleaseAgainDialog space={space} version={version} onClose={() => setOpen(false)} />}
    </Panel>
  );
}

function ReleaseAgainDialog({ space, version, onClose }: { space: string; version: Releasable; onClose: () => void }) {
  const t = useT();
  const kit = useKitT();
  const giveBack = useGiveBack();
  const router = useRouter();
  const actions = useAidlcActions(space);
  const [reason, setReason] = useState("");
  const busy = actions.busy === "releaseAgain";
  const field = useId();
  const submit = async () => {
    if (!(await actions.releaseAgain(version.runId, reason.trim()))) return;
    toast(t("releaseAgain.done"));
    router.push(`/aidlc/requests/${version.runId}`);
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} onCloseAutoFocus={giveBack} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)]">
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) void submit(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2"><Icon icon={RefreshIcon} className="size-5 shrink-0 text-fg-3" />{t("releaseAgain.ask", { n: version.run })}</DialogTitle>
            <DialogDescription>{t("releaseAgain.what")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="grid min-w-0 gap-4">
              <div className="grid gap-1.5 rounded-lg bg-tray p-4 text-body-sm text-fg-2">
                <p className="m-0">{t("releaseAgain.noAi")}</p>
                <p className="m-0">{t("releaseAgain.next")}</p>
              </div>
              <Field id={field} label={t("path.reason")} optional note={t("releaseAgain.reasonHint")}>
                <Textarea id={field} value={reason} limit={REASON_MAX} kit={kit} rows={3} readOnly={busy} onChange={(e) => setReason(e.target.value)} />
              </Field>
              {actions.problem && <p role="alert" className="text-body-sm text-down-ink" title={actions.problem.original}>{actions.problem.text}</p>}
            </div>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("members.cancel")}</Button>
            <Button type="submit" pending={busy}><Icon icon={busy ? SpinnerIcon : RefreshIcon} className={busy ? "motion-safe:animate-spin" : undefined} />{t(busy ? "releaseAgain.sending" : "releaseAgain.button")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
