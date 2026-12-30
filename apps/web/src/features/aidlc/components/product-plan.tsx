"use client";
import { type ReactNode, useEffect, useState } from "react";
import { LOOK_PASS, type PlacedRequest, type ProductProposal, type ProductRun } from "@starterkit/shared/aidlc/product";
import { Disclosure, Notice, Segmented } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExternalLinkIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { useT } from "../i18n/lang";
import { drawnScreens, pictureName, productPictureUrl, waves, webAddress, type PictureDevice, type PictureTheme } from "../product-model";
import { useGiveBack } from "../use-give-back";
import { useRunProduct } from "../use-product";
import { DesignPicture } from "./design-picture";
import { DocWords } from "./doc-words";
import { StoredSentence } from "./stored-sentence";

/** How wide a picture is shown when it is opened (a page is taller than it is wide, so it scrolls). */
const WIDE: Record<PictureDevice, number> = { desktop: 720, phone: 260 };

/**
 * A product's plan as a person reads it before approving it (PRD 19.2), and after: its most important screens as pictures,
 * the requests that build it in the order they may be built, what stays open, how the design was judged, whom it learned
 * from, and the documents in full. What the work could not do is said, never left out. An agent wrote every word here, so
 * all of it is shown as text; the drawn pages themselves are not opened, only their pictures. `onShown`: it can be seen now.
 */
export default function ProductPlan({ space, id, from, plan, deciding = false, onShown }: { space: string; id: string; from: ProductRun["from"]; plan: ProductProposal; /** It waits for its approval now. */ deciding?: boolean; onShown?: () => void }) {
  const t = useT();
  useEffect(() => { onShown?.(); }, [onShown]);
  const drawn = drawnScreens(plan), steps = waves(plan.requests);
  const screenName = (key: string) => plan.screens.find((s) => s.id === key)?.name ?? key;
  const others = plan.screens.filter((s) => !drawn.includes(s));
  return (
    <div data-slot="product-plan" className="grid gap-6 rounded-lg bg-tray p-5">
      <div className="grid gap-3">
        <p className="m-0 max-w-prose text-title-2 text-fg">{plan.kind}</p>
        <dl className="m-0 flex flex-wrap gap-2">
          <Fact n={plan.screens.length} label={t("product.fact.screens")} />
          {plan.requests.length > 0 && <Fact n={plan.requests.length} label={t("product.fact.requests")} />}
          {plan.requests.length > 0 && <Fact n={steps.length} label={t("product.fact.waves")} />}
          {plan.references.length > 0 && <Fact n={plan.references.length} label={t("product.fact.references")} />}
        </dl>
      </div>
      {drawn.length > 0 && <Pictures space={space} id={id} plan={plan} />}
      {others.length > 0 && (
        <Part title={t(drawn.length ? "product.otherScreens" : "product.screens")}>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{others.map((s) => <li key={s.id} className="rounded-full border border-line bg-card px-3 py-1 text-body-sm text-fg-2">{s.name}</li>)}</ul>
        </Part>
      )}
      {plan.requests.length > 0 && (
        <Part title={t("product.requests")} note={t("product.requestsNote")}>
          <ol className="m-0 grid list-none gap-4 p-0">
            {steps.map((w, n) => (
              <li key={w.wave} className="grid gap-2">
                <p className="m-0 text-body-sm font-medium text-fg-2">{t(n === 0 ? "product.waveFirst" : "product.wave", { n: n + 1 })}</p>
                <ul className="m-0 grid list-none gap-2 p-0 lg:grid-cols-2">{w.requests.map((r) => <RequestRow key={r.id} r={r} />)}</ul>
              </li>
            ))}
          </ol>
        </Part>
      )}
      {plan.questions.length > 0 && (
        <Part title={t("product.questions")} note={deciding ? t("product.questionsNote") : undefined}>
          <ul className="m-0 grid list-disc gap-1.5 pl-5 text-body text-fg marker:text-fg-3">{plan.questions.map((q, n) => <li key={n}>{q}</li>)}</ul>
        </Part>
      )}
      {/* Also without a picture: that nobody could see the design is said, never left out. */}
      {plan.screens.some((s) => s.drawn) && <Look plan={plan} screenName={screenName} />}
      {(plan.references.length > 0 || plan.fewReferences) && (
        <Part title={t("product.references")} note={t("product.referencesNote")}>
          {plan.fewReferences && <Notice tone="warn"><StoredSentence text={plan.fewReferences} /></Notice>}
          {plan.references.length > 0 && <ul className="m-0 grid list-none gap-1.5 p-0">{plan.references.map((r) => <Reference key={r.url} {...r} />)}</ul>}
        </Part>
      )}
      <Documents space={space} id={id} from={from} deciding={deciding} />
    </div>
  );
}

function Fact({ n, label }: { n: number; label: string }) {
  return (
    <div className="flex items-baseline gap-1.5 rounded-md border border-line bg-card px-3 py-1.5">
      <dt className="order-2 text-body-sm text-fg-2">{label}</dt><dd className="m-0 text-title-3 text-fg tabular">{n}</dd>
    </div>
  );
}
function Part({ title, note, aside, children }: { title: string; note?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="grid gap-0.5"><h4 className="m-0 text-title-3 text-fg">{title}</h4>{note && <p className="m-0 text-body-sm text-fg-3">{note}</p>}</div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function RequestRow({ r }: { r: PlacedRequest }) {
  return (
    <li className="grid content-start gap-1 rounded-md border border-line bg-card px-4 py-3">
      <div className="flex items-start justify-between gap-3"><span className="text-body font-medium text-fg wrap-anywhere">{r.title}</span><Priority p={r.priority} /></div>
      <p className="m-0 text-body-sm text-fg-2 wrap-anywhere">{r.text}</p>
    </li>
  );
}
/** How much the first version needs a request: a word with a dot, so colour is never the only sign. */
export function Priority({ p }: { p: PlacedRequest["priority"] }) {
  const t = useT();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-body-sm text-fg-2">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", p === "Must" ? "bg-primary" : p === "Should" ? "bg-progress-mark" : "bg-fg-4")} />{t(`product.priority.${p}`)}
    </span>
  );
}

function Pictures({ space, id, plan }: { space: string; id: string; plan: ProductProposal }) {
  const t = useT();
  const [theme, setTheme] = useState<PictureTheme>("light");
  const [open, setOpen] = useState<{ screen: string; device: PictureDevice } | null>(null);
  const has = (screen: string, device: PictureDevice) => plan.pictures.includes(pictureName(screen, device, theme));
  const src = (screen: string, device: PictureDevice) => productPictureUrl(space, id, pictureName(screen, device, theme));
  const alt = (screen: string, device: PictureDevice) => t("product.picture", { screen: plan.screens.find((s) => s.id === screen)?.name ?? screen, device: t(`product.device.${device}`), theme: t(`product.theme.${theme}`) });
  return (
    <Part title={t("product.drawn")} note={t("product.drawnNote")}
      aside={<Segmented label={t("product.theme")} value={theme} onChange={setTheme} options={[{ value: "light", label: t("product.theme.light") }, { value: "dark", label: t("product.theme.dark") }]} />}>
      <ul className="m-0 grid list-none gap-5 p-0 lg:grid-cols-2">
        {drawnScreens(plan).map((s) => (
          <li key={s.id} className="grid min-w-0 content-start gap-2">
            <div className="flex items-end gap-3">
              {(["desktop", "phone"] as const).filter((d) => has(s.id, d)).map((d) => (
                <button key={d} type="button" onClick={() => setOpen({ screen: s.id, device: d })} aria-label={t("product.openPicture", { what: alt(s.id, d) })}
                  className={cn("card-lift block min-w-0 cursor-pointer overflow-hidden rounded-md border border-line bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid",
                    d === "desktop" ? "aspect-8/5 flex-1" : "aspect-9/16 w-1/5 max-w-28 shrink-0")}>
                  <DesignPicture key={src(s.id, d)} src={src(s.id, d)} alt="" width={WIDE[d]} height={d === "desktop" ? 450 : 462} look="tile" />
                </button>
              ))}
            </div>
            <span className="text-body-sm font-medium text-fg">{s.name}</span>
          </li>
        ))}
      </ul>
      {open && <LargePicture src={src(open.screen, open.device)} alt={alt(open.screen, open.device)} device={open.device} title={plan.screens.find((x) => x.id === open.screen)?.name ?? open.screen}
        note={`${t(`product.device.${open.device}`)} · ${t(`product.theme.${theme}`)}`} onClose={() => setOpen(null)} />}
    </Part>
  );
}

/** One picture large, to scroll; mounted on click, so closing it gives the keyboard back to the picture pressed. */
function LargePicture({ src, alt, device, title, note, onClose }: { src: string; alt: string; device: PictureDevice; title: string; note: string; onClose: () => void }) {
  const t = useT(), giveBack = useGiveBack();
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-292" onCloseAutoFocus={giveBack}>
        <div className="px-5 pt-5 pb-3 pr-14"><DialogTitle>{title}</DialogTitle><DialogDescription>{note}</DialogDescription></div>
        <div tabIndex={0} role="group" aria-label={alt} className="scroll-quiet grid justify-items-center overflow-auto border-t border-line bg-tray p-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid">
          <DesignPicture src={src} alt={alt} width={WIDE[device]} height={device === "desktop" ? 450 : 562} look="zoom" />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Look({ plan, screenName }: { plan: ProductProposal; screenName: (id: string) => string }) {
  const t = useT(), l = plan.look;
  return (
    <Part title={t("product.look")} note={l.scores.length ? t("product.lookNote", { pass: LOOK_PASS }) : undefined}
      aside={l.scores.length > 0 && <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-fg"><span aria-hidden="true" className={cn("size-2 rounded-full", l.passed ? "bg-healthy-mark" : "bg-degraded-mark")} />
        {t(l.passed ? "product.lookPassed" : "product.lookNotPassed", { n: l.rounds })}</span>}>
      {l.unseen && <Notice tone="warn">{t("product.lookUnseen")} <StoredSentence text={l.unseen} /></Notice>}
      {l.cutShort && <Notice tone="warn">{t("product.lookCutShort")} <StoredSentence text={l.cutShort} /></Notice>}
      {l.scores.length > 0 && (
        <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-3 p-0 lg:grid-cols-4">
          {l.scores.map((s) => (
            <li key={s.aspect} className="grid gap-1.5">
              <span className="flex items-baseline justify-between gap-2 text-body-sm text-fg-2">{t(`product.aspect.${s.aspect}`)}<span className="font-medium text-fg tabular">{t("product.score", { n: s.score })}</span></span>
              <span aria-hidden="true" className="grid grid-cols-5 gap-1">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={cn("h-1.5 rounded-full", n > s.score ? "bg-line" : s.score >= LOOK_PASS ? "bg-healthy-mark" : "bg-degraded-mark")} />)}</span>
            </li>
          ))}
        </ul>
      )}
      {l.open.length > 0 && (
        <div className="grid gap-1.5">
          <p className="m-0 text-body-sm font-medium text-fg">{t("product.lookOpen")}</p>
          <ul className="m-0 grid list-disc gap-1 pl-5 text-body-sm text-fg-2 marker:text-fg-3">{l.open.map((o, n) => <li key={n}><span className="font-medium text-fg">{screenName(o.screen)}:</span> {o.what}</li>)}</ul>
        </div>
      )}
    </Part>
  );
}

function Reference({ title, url, field }: ProductProposal["references"][number]) {
  const t = useT(), at = webAddress(url);
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-body-sm">
      {at ? (
        <a href={at.href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 rounded-xs font-medium text-fg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">
          {title}<Icon icon={ExternalLinkIcon} size={16} />
        </a>
      ) : <span className="font-medium text-fg">{title}</span>}
      <span className="text-fg-3">{at?.host ?? url} · {t(`product.field.${field}`)}</span>
    </li>
  );
}

const DOCS = ["prd", "design", "guide"] as const;
function Documents({ space, id, from, deciding }: { space: string; id: string; from: ProductRun["from"]; deciding: boolean }) {
  const t = useT();
  const [asked, setAsked] = useState(false);
  const q = useRunProduct(space, id, asked);
  return (
    <Part title={t("product.docs")} note={from === "code" ? t("product.docsNoteCode") : deciding ? t("product.docsNote") : undefined}>
      <div className="grid gap-2">
        {DOCS.map((k) => (
          <Disclosure key={k} summary={<span className="flex flex-wrap items-baseline gap-x-2">{t(`product.doc.${k}`)}<span className="text-body-sm font-normal text-fg-3">{t(`product.docWhat.${k}`)}</span></span>} onToggle={(o) => { if (o) setAsked(true); }}>
            {q.isError ? <span role="alert" className="flex flex-wrap items-center gap-3">{t("product.docFailed")}<Button type="button" size="sm" variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button></span>
              : !q.data ? <Skeleton className="h-24" />
              : q.data[k] ? <div tabIndex={0} role="group" aria-label={t(`product.doc.${k}`)} className="scroll-quiet max-h-140 overflow-y-auto pr-2 focus-visible:outline-2 focus-visible:outline-solid"><DocWords text={q.data[k]} /></div>
              : <p className="m-0">{t("product.docNone")}</p>}
          </Disclosure>
        ))}
      </div>
    </Part>
  );
}
