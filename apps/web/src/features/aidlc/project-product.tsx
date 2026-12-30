"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AidlcProductDto, SubmitAidlcRunAnswer } from "@starterkit/shared/contracts/aidlc";
import { BlockedButton, Notice, Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, CodeIcon, InsightIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api } from "@/lib/client/api";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { Priority } from "./components/product-plan";
import { dialogWords } from "./dialog-words";
import { useT } from "./i18n/lang";
import { nextUp } from "./product-model";
import { runHref } from "./project-runs";
import { useNewRequest } from "./top-bar";
import { useProduct } from "./use-product";

type Suggested = AidlcProductDto["requests"][number];
/** How many of the list show before "See the whole list": those that can go first. */
const FIRST = 3;

/**
 * The product's plan on the project page (PRD 19.2; mockup rancangan-agent-produk): where it can start from, the request
 * that writes it now, then the approved list of requests, each sent by a person, one press at a time. Nothing on the list
 * starts by itself. A project that does not plan its product first, and never did, shows nothing here.
 */
export function ProjectProduct({ space, projectId, settingsHref }: { space: string; projectId: string; settingsHref: string | null }) {
  const t = useT();
  const { data: p, isError } = useProduct(space);
  // Above the panel: someone else's request can change what it shows while a person writes theirs.
  const begin = useBegin(space, projectId);
  const off = p?.agentsOff.length ? t("product.agentsOff", { names: p.agentsOff.map((a) => t.actor(a)).join(" & ") }) : null;
  const panel = () => {
    if (isError && !p) return <Notice tone="warn">{t("product.failed")}</Notice>;
    if (!p || (!p.on && !p.plan)) return null;
    if (p.plan?.approved) return <Made p={p} projectId={projectId} />;
    if (p.plan) {
      return (
        <Panel title={t("product.title")} size="roomy" actions={<Button asChild variant="secondary" size="sm"><Link href={runHref(p.plan.runId)}>{t("product.openRun", { n: p.plan.number })}</Link></Button>}>
          <p className="m-0 text-body text-fg">{t("product.going", { n: p.plan.number })}</p>
        </Panel>
      );
    }
    if (!p.from) return p.why === "started" ? <Panel title={t("product.title")} size="roomy"><p className="m-0 text-body text-fg-2">{t("product.started")}</p></Panel> : null;
    return (
      <Panel title={t("product.title")} size="roomy">
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
            <Mark icon={p.from === "idea" ? InsightIcon : CodeIcon} />
            <div className="grid min-w-0 flex-1 basis-80 gap-1">
              <h3 className="m-0 text-title-3 text-fg">{t(`product.start.${p.from}`)}</h3>
              <p className="m-0 max-w-prose text-body-sm text-fg-2">{t(`product.startText.${p.from}`)}</p>
            </div>
            <BlockedButton reason={off ?? begin.reason} onClick={begin[p.from]}>{t(`product.startAction.${p.from}`)}</BlockedButton>
          </div>
          {off && <Notice tone="warn">{off}{settingsHref && <> <Link href={settingsHref} className="font-medium underline underline-offset-4">{t("product.toSettings")}</Link></>}</Notice>}
        </div>
      </Panel>
    );
  };
  return <>{panel()}{begin.dialogs}</>;
}

/** The two ways a plan starts, with their dialogs: an idea to write, or the code there is, after one question. */
function useBegin(space: string, projectId: string) {
  const t = useT();
  const router = useRouter(), qc = useQueryClient();
  const { reason, start, dialog } = useNewRequest({ label: "", project: projectId, text: () => "" });
  const [asking, setAsking] = useState(false);
  // From the code there is nothing to write: the project itself says what the product is.
  async function read() {
    const run = await api<SubmitAidlcRunAnswer>(`/api/spaces/${encodeURIComponent(space)}/aidlc/runs`, {
      method: "POST", body: JSON.stringify({ title: t("product.codeTitle"), text: t("product.codeText"), product: "code" }),
    });
    await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    toast.success(t(run.aiStopped ? "product.codeSentStopped" : "product.codeSent", { n: run.number }));
    router.push(runHref(run.id));
  }
  const dialogs = (
    <>
      {dialog}
      {asking && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setAsking(false); }} auditFields={false} reasons={[]}
          title={t("product.codeAsk")} description={t("product.codeAskText")} impact={[t("product.codeImpact"), t("product.codeCost")]} actionLabel={t("product.startAction.code")} onConfirm={read} />
      )}
    </>
  );
  return { reason, idea: start, code: () => setAsking(true), dialogs };
}
const Mark = ({ icon }: { icon: typeof InsightIcon }) => (
  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-ink"><Icon icon={icon} size={20} /></span>
);

function Made({ p, projectId }: { p: AidlcProductDto; projectId: string }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const [pick, setPick] = useState<Suggested | null>(null);
  const { reason, start, dialog } = useNewRequest({ label: "", project: projectId, text: () => pick?.text ?? "", title: pick?.title, productRequest: pick?.id }, () => setPick(null));
  const plan = p.plan!, done = p.requests.filter((r) => r.sent?.done).length, sent = p.requests.filter((r) => r.sent).length;
  const nameOf = (id: string) => p.requests.find((r) => r.id === id)?.title ?? id;
  const first = nextUp(p.requests).slice(0, FIRST), shown = all ? p.requests : first;
  return (
    <Panel title={t("product.title")} size="roomy" description={p.requests.length ? t("product.progress", { done, sent, n: p.requests.length }) : undefined}
      actions={<Button asChild variant="secondary" size="sm"><Link href={runHref(plan.runId)}>{t("product.seePlan")}</Link></Button>}>
      {!p.requests.length ? <p className="m-0 text-body text-fg-2">{t("product.noRequests")}</p> : (
        <div className="grid gap-4">
          <span aria-hidden="true" className="flex h-1.5 overflow-hidden rounded-full bg-line">
            <span className="bg-healthy-mark" style={{ width: `${(done / p.requests.length) * 100}%` }} /><span className="bg-progress-mark" style={{ width: `${((sent - done) / p.requests.length) * 100}%` }} />
          </span>
          <p className="m-0 text-body-sm text-fg-2">{t(sent === p.requests.length ? "product.allSent" : "product.nothingAlone")}</p>
          {shown.length > 0 && (
            <ul className="m-0 grid list-none gap-2 p-0">
              {shown.map((r) => (
                <li key={r.id} data-suggested={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-line bg-card px-4 py-3">
                  <div className="grid min-w-0 flex-1 basis-72 gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-3"><span className={cn("text-body font-medium wrap-anywhere", r.sent?.done ? "text-fg-3" : "text-fg")}>{r.title}</span><Priority p={r.priority} /></span>
                    <span className="text-body-sm text-fg-2 wrap-anywhere">{r.sent ? t(r.sent.done ? "product.sentDone" : "product.sentGoing", { n: r.sent.number })
                      : r.waitsFor.length ? t("product.waitsFor", { names: r.waitsFor.map(nameOf).join(", ") }) : r.text}</span>
                  </div>
                  {r.sent
                    ? <Button asChild variant="ghost" size="sm"><Link href={runHref(r.sent.runId)}>{t("product.openRun", { n: r.sent.number })}<Icon icon={ArrowRightIcon} className="size-4" /></Link></Button>
                    : <BlockedButton size="sm" variant="secondary" reason={reason} caption={false} aria-label={t("product.sendLabel", { title: r.title })} onClick={() => { setPick(r); start(); }}>{t("product.send")}</BlockedButton>}
                </li>
              ))}
            </ul>
          )}
          {(all || p.requests.length > first.length) && <Button type="button" variant="link" size="sm" className="justify-self-start px-0" aria-expanded={all} onClick={() => setAll((a) => !a)}>{t(all ? "product.less" : "product.all", { n: p.requests.length })}</Button>}
        </div>
      )}
      {dialog}
    </Panel>
  );
}
