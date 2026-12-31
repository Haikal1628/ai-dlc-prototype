"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { CHECK_MAX, preselected } from "@starterkit/shared/aidlc/security-check";
import type { SecurityCheckDto, SecurityFindingDto, SecurityReportDto } from "@starterkit/shared/contracts/aidlc-security";
import { BlockedButton, Checkbox, ChunkBoundary, Disclosure, Notice, Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronDownIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { withFrom } from "@/lib/shared/back-list";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { CheckLevel } from "./check-level";

const CheckFixDialog = dynamic(() => import("../check-dialogs").then((m) => m.CheckFixDialog), { ssr: false });

type Fix = SecurityCheckDto["fixes"][number];
type Unchecked = SecurityReportDto["unchecked"][number];
const LINK = "font-medium text-primary underline-offset-2 hover:underline";
const uncheckedText = (t: T, u: Unchecked) => `${t(`checks.step.${u.step}`)}: ${u.what ? `${u.what} ` : ""}${t(`checks.why.${u.why}`)}${u.files ? ` (${t("checks.res.lostFiles", { n: u.files })})` : ""}.`;
const names = (t: T, list: readonly string[]) => new Intl.ListFormat(t.lang, { type: "disjunction" }).format(list);

/**
 * A check's report (PRD 19.9): what was not looked at first, then the findings to choose from, then what the Security
 * Engineer set aside. The ticked ones become one request (K-4); one already sent says where, instead of a tick.
 */
export function CheckResult({ check: c, report: r }: { check: SecurityCheckDto; report: SecurityReportDto }) {
  const t = useT();
  // The newest request that carries it: one that ended without a fix frees its findings again.
  const taken = new Map<string, Fix>();
  for (const x of c.fixes) for (const f of x.findings) if (!taken.has(f)) taken.set(f, x);
  const open = (f: SecurityFindingDto) => { const x = taken.get(f.id); return !x || x.closed; };
  const free = r.findings.filter(open);
  const [pick, setPick] = useState<ReadonlySet<string>>(() => new Set(free.filter((f) => preselected(f, taken.has(f.id))).slice(0, CHECK_MAX.selected).map((f) => f.id)));
  const [ask, setAsk] = useState(false);
  const chosen = free.filter((f) => pick.has(f.id));
  const skipped = r.unchecked.filter((u) => u.why === "notChosen"), lost = r.unchecked.filter((u) => u.why !== "notChosen");
  const leftOut = Object.values(r.leftOut).reduce((a, b) => a + b, 0), raw = r.findings.some((f) => !f.reviewed);
  const block = c.can.fixBlock && t(`checks.block.${c.can.fixBlock}`);
  const said = block ? (c.can.fixBy.length ? t("checks.fixBy", { why: block, names: names(t, c.can.fixBy) }) : block) : chosen.length ? t("checks.pick.some", { n: chosen.length }) : t("checks.pick.none");
  const set = (id: string, on: boolean) => setPick((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  return (
    <>
      {c.codeMoved && free.length > 0 && <Notice tone="info"><span>{t("checks.res.moved")}</span></Notice>}
      {raw && <Notice tone="warn"><span>{t("checks.res.raw")}</span></Notice>}
      {lost.length > 0 && <Notice tone="warn"><span className="grid gap-1"><span className="font-medium">{t("checks.res.lost")}</span>{lost.map((u, i) => <span key={i}>{uncheckedText(t, u)}</span>)}</span></Notice>}
      <Panel flush size="roomy" title={t("checks.kpi.found")} count={r.findings.length}>
        {!r.findings.length ? <p className="m-0 border-t border-line px-5 py-8 text-center text-body text-fg-2">{t("checks.res.noneLong")}</p>
          : <ul className="m-0 list-none divide-y divide-line border-t border-line p-0">
            {r.findings.map((f) => <Finding key={f.id} f={f} fix={taken.get(f.id)} free={open(f)} on={pick.has(f.id)} set={(on) => set(f.id, on)} />)}
          </ul>}
        {leftOut > 0 && <p className="m-0 border-t border-line px-5 py-3 text-body-sm text-fg-2">{t("checks.res.leftOut", { n: leftOut })}</p>}
        {free.length > 0 && (
          <div className="sticky bottom-0 z-10 flex items-center justify-between gap-4 rounded-b-lg border-t border-line bg-card px-5 py-3">
            <p className="m-0 text-body-sm text-fg-2">{said}</p>
            <BlockedButton caption={false} data-help="check-fix" onClick={() => setAsk(true)}
              reason={block ?? (!chosen.length ? t("checks.pick.need") : chosen.length > CHECK_MAX.selected ? t("checks.pick.max", { n: CHECK_MAX.selected }) : null)}>{t("checks.fixSelected")}</BlockedButton>
          </div>
        )}
      </Panel>
      {(r.dismissed.length > 0 || skipped.length > 0 || r.exceptions.length > 0) && (
        <Panel title={t("checks.notes")} size="roomy">
          <div className="grid gap-3">
            {r.dismissed.length > 0 && (
              <Disclosure summary={t("checks.notes.aside", { n: r.dismissed.length })}>
                <ul className="m-0 grid list-none gap-3 p-0 pt-2">{r.dismissed.map((d) => (
                  <li key={d.id} className="grid gap-0.5 text-body-sm"><span className="font-medium text-fg">{d.title}</span><span className="text-fg-2">{d.reason}</span><span className="font-mono text-fg-3">{d.places[0] && at(d.places[0])}</span></li>
                ))}</ul>
              </Disclosure>
            )}
            {skipped.length > 0 && <Disclosure summary={t("checks.notes.skipped", { n: skipped.length })}><p className="m-0 pt-2 text-body-sm text-fg-2">{skipped.map((u) => t(`checks.step.${u.step}`)).join(", ")}</p></Disclosure>}
            {r.exceptions.length > 0 && <Disclosure summary={t("checks.notes.exceptions", { n: r.exceptions.length })}><ul className="m-0 grid list-none gap-1 p-0 pt-2 text-body-sm text-fg-2">{r.exceptions.map((e, i) => <li key={i}>{t("checks.notes.exception", { what: e.what, file: e.file })}</li>)}</ul></Disclosure>}
          </div>
        </Panel>
      )}
      {ask && <ChunkBoundary><CheckFixDialog check={c} chosen={chosen} onClose={() => setAsk(false)} /></ChunkBoundary>}
    </>
  );
}

type Place = SecurityFindingDto["places"][number];
const at = (p: Place) => `${p.file}${p.line ? `:${p.line}` : ""}`;

function Finding({ f, fix, free, on, set }: { f: SecurityFindingDto; fix?: Fix; free: boolean; on: boolean; set: (on: boolean) => void }) {
  const t = useT();
  const [more, setMore] = useState(false);
  const p = f.places[0], others = f.places.length - 1 + f.morePlaces, lib = f.library, hand = fix?.byHand.includes(f.id);
  return (
    <li data-slot="check-finding" className="grid grid-cols-[1rem_6rem_minmax(0,1fr)] items-start gap-4 px-5 py-4">
      <span className="-mt-1">{free && <Checkbox checked={on} onToggle={() => set(!on)} label={t("checks.pick", { title: f.title })} />}</span>
      <CheckLevel level={f.level} />
      <div className="grid min-w-0 gap-1">
        <p className="m-0 text-body font-medium text-fg">{f.title}</p>
        {f.effect && <p className="m-0 text-body-sm text-fg-2">{f.effect}</p>}
        {p && <p className="m-0 font-mono text-body-sm wrap-anywhere text-fg-3">{at(p)}{others > 0 && <span className="font-sans"> {t("checks.f.more", { n: others })}</span>}</p>}
        {f.needs && <p className="m-0 flex items-start gap-1.5 text-body-sm text-degraded-ink"><Icon icon={WarningIcon} size={16} className="mt-0.5 shrink-0" />{t(`checks.need.${f.needs}`)}</p>}
        {fix && (
          <p className="m-0 text-body-sm">
            <Link href={withFrom(`/aidlc/requests/${encodeURIComponent(fix.runId)}`, "security")} className={LINK}>{t(hand ? "checks.f.sentHand" : "checks.f.sentTo", { n: fix.number })}</Link>
            <span className="text-fg-3">, {t(hand ? "checks.f.sent.byHand" : `checks.f.sent.${fix.done ? "done" : fix.closed ? "closed" : "going"}`)}</span>
          </p>
        )}
        {hand && <p className="m-0 flex items-start gap-1.5 text-body-sm text-degraded-ink"><Icon icon={WarningIcon} size={16} className="mt-0.5 shrink-0" />{t("checks.need.byHand")}</p>}
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)}
          className="mt-0.5 inline-flex w-fit cursor-pointer items-center gap-1 rounded-xs text-body-sm font-medium text-primary outline-none hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
          {t(more ? "checks.f.close" : "checks.f.details")}<Icon icon={ChevronDownIcon} size={14} className={cn("transition-transform duration-(--dur-fast)", more && "rotate-180")} />
        </button>
        {more && (
          <dl className="m-0 grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg bg-tray px-4 py-3 text-body-sm text-fg">
            {f.fix && <><dt className="text-fg-3">{t("checks.f.how")}</dt><dd className="m-0">{f.fix}</dd></>}
            {lib && <><dt className="text-fg-3">{t("checks.f.library")}</dt><dd className="m-0">{lib.fixedIn ? t("checks.f.fixedIn", { name: lib.name, version: lib.version ?? "", fixed: lib.fixedIn }) : t("checks.f.noFixed", { name: lib.name, version: lib.version ?? "" })}</dd></>}
            <dt className="text-fg-3">{t("checks.f.place")}</dt>
            <dd className="m-0 grid font-mono wrap-anywhere">{f.places.map((x, i) => <span key={i}>{at(x)}{x.commit && <span className="font-sans text-fg-3"> {t("checks.f.commit", { commit: x.commit.slice(0, 7) })}</span>}</span>)}</dd>
            <dt className="text-fg-3">{t("checks.f.foundBy")}</dt>
            <dd className="m-0">{[f.tool ?? t.actor("Security"), ...f.refs].join(", ")}{f.exempted && <span className="block text-fg-2">{t("checks.f.exempted")}</span>}</dd>
          </dl>
        )}
      </div>
    </li>
  );
}
