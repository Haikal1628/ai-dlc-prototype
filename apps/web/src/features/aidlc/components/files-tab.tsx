"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { EmptyState, ErrorState } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { formatDate, formatDateTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExportIcon, FileIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { docBlocks } from "../doc-model";
import { filesOf, type Doc, type FileKey, type Files } from "../files-model";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { kindLabel, kindTint, sizeText } from "../request-attachments-model";
import { useRunEvents } from "../use-activity";
import { useRunAttachments } from "../use-run-attachments";
import { EventsNote } from "./events-note";

type Tone = "ok" | "bad" | "plain";
const KEYS: readonly FileKey[] = ["request", "goal", "spec", "plan", "tests", "checks", "changed", "review", "pack"];
const CHECK_LABEL = { ci: "g2.check.ci", qaAllMet: "g2.check.qa", safety: "g2.check.safety", lockedUnchanged: "g2.check.locked", configUnchanged: "g2.check.config" } as const;

/** A mark is a word with a small dot, never a chip (no badges). */
function Mark({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-caption tabular", tone === "bad" ? "text-down-ink" : "text-fg-2")}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", tone === "ok" ? "bg-healthy-mark" : tone === "bad" ? "bg-down-mark" : "bg-fg-3")} />
      {children}
    </span>
  );
}

/**
 * What stands in for something the log lacks, never a count of none: `yet`, it may still come; `ended`, the run is over;
 * `part`, a part of the log is not here, so it may be there.
 */
type None = "yet" | "ended" | "part";

/** What each item on the left says under its name, and its mark. */
function line(t: T, f: Files, key: FileKey, none: None, light: boolean): { sub: string; mark: [Tone, string] | null } {
  const i = f.items;
  switch (key) {
    case "request": return { sub: "request.md", mark: null };
    case "goal": case "spec": case "plan": {
      const d = i[key];
      return { sub: d.file, mark: d.version > 1 ? ["plain", t("files.version", { n: d.version })] : null };
    }
    case "tests": return { sub: !i.tests.files.length ? t(light ? "files.lightShort" : `files.none.${none}`) : t(i.tests.files.length === 1 ? "files.tests.countOne" : "files.tests.count", { n: i.tests.files.length }), mark: i.tests.mark ? ["plain", t("files.locked")] : null };
    case "checks": return { sub: !i.checks.rounds.length ? t(`files.none.${none}`) : t(i.checks.rounds.length === 1 ? "files.checks.roundsOne" : "files.checks.rounds", { n: i.checks.rounds.length }), mark: i.checks.mark ? [i.checks.mark === "passed" ? "ok" : "bad", t(`files.${i.checks.mark}`)] : null };
    case "changed": return { sub: !i.changed.changes.length ? t(`files.none.${none}`) : t(i.changed.changes.length === 1 ? "files.changed.countOne" : "files.changed.count", { n: i.changed.changes.length }), mark: i.changed.mark ? ["plain", `+${i.changed.added} −${i.changed.removed}`] : null };
    case "review": return { sub: "qa-verdict.md", mark: i.review.mark ? [i.review.mark === "passed" ? "ok" : "bad", t(`files.${i.review.mark}`)] : null };
    case "pack": return { sub: !i.pack.of ? t(`files.none.${none}`) : t("files.pack.parts", { n: i.pack.of }), mark: i.pack.mark ? [i.pack.passed === i.pack.of ? "ok" : "bad", t("files.pack.passed", { n: i.pack.passed, of: i.pack.of })] : null };
  }
}

/** A document's text as words and blocks (docBlocks): never HTML. */
function Words({ text }: { text: string }) {
  const blocks = useMemo(() => docBlocks(text), [text]);
  return (
    <div className="grid max-w-prose gap-2 text-body text-fg">
      {blocks.map((b, n) => b.kind === "h"
        ? <p key={n} className={cn("m-0 font-medium text-fg", b.level <= 2 && "mt-2")}>{b.text}</p>
        : b.kind === "li"
          ? <p key={n} className="m-0 flex gap-2 text-fg-2"><span aria-hidden="true" className="mt-2.5 size-1 shrink-0 rounded-full bg-fg-3" />{b.text}</p>
          : b.kind === "code"
            ? <pre key={n} className="m-0 overflow-x-auto font-mono text-body-sm text-fg-2 scroll-quiet">{b.text}</pre>
            : <p key={n} className="m-0 text-fg-2">{b.text}</p>)}
    </div>
  );
}

/** Download a document's text as its file, made here from what the page shows. */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/**
 * The run page's Files tab (PRD 0.95, Q18; mockup file-dan-bukti in v2 style), loaded on demand. Left: the run's documents
 * and proof in three groups (the request, the plan, the proof), plain name over the file name, a mark as a word with a
 * dot. Right: the open item read on the page, with Download for a document. The open item is in the URL (?file=).
 * `light`: a light run has no plan (PRD 4.5), so its plan items say so instead of "not here yet". `ended`: the run is over
 * or only recorded, so nothing more comes.
 */
export default function FilesTab({ space, id, run, ended, light, name }: {
  space: string; id: string; run: Pick<RunState, "text" | "requester" | "log">; ended: boolean; light: boolean; name: (person: string) => string | undefined;
}) {
  const t = useT();
  const q = useRunEvents(space, id);
  const attached = useRunAttachments(space, id).data?.items ?? [];
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const events = useMemo(() => (q.items ?? []).map((x) => x.event as unknown as RunEvent).sort((a, b) => a.seq - b.seq), [q.items]);
  const f = useMemo(() => filesOf(run, events), [run, events]);
  const loading = useDelayedFlag(!q.items && !q.error);
  const [diff, setDiff] = useState(false);
  const pick = search.get("file");
  // Without ?file=, the first item with something to read: the plan's goal, else what changed, else the request.
  const open: FileKey = (KEYS as readonly string[]).includes(pick ?? "") ? (pick as FileKey)
    : f.items.goal.text !== null ? "goal" : f.items.changed.changes.length ? "changed" : "request";
  const go = (k: FileKey) => {
    const next = new URLSearchParams(search.toString());
    next.set("file", k);
    setDiff(false);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const none: None = q.missing || q.cut ? "part" : ended ? "ended" : "yet";
  const who = (p: string) => name(p) ?? t("files.someone");

  if (q.error && !q.items) {
    return <ErrorState title={t("files.loadFailed")} cause={t("work.errorWhy")} onRetry={q.refetch} />;
  }
  // The tab's own shape while the events load: the list beside the open item.
  if (!q.items) return loading ? <div aria-busy="true" className="grid grid-cols-[20rem_minmax(0,1fr)] gap-4"><Skeleton className="h-96" /><Skeleton className="h-96" /></div> : null;

  const title = (k: FileKey) => k === "request" ? t("files.request", { name: who(run.requester) }) : t(`files.${k}`);
  // Nothing to read: `known`, its result is known all the same; else why, and when it comes if it still can.
  const empty = (k: FileKey, soon: "files.notYet.doc" | "files.notYet.tests" | "files.notYet.checks" | "files.notYet.changed" | "files.notYet.review" | "files.notYet.pack", known?: "files.known.checks" | "files.known.review") => known
    ? <EmptyState icon={FileIcon} title={t("files.known")} description={t(known)} />
    : none === "yet" ? <EmptyState icon={FileIcon} title={t("files.notYet", { what: title(k) })} description={t(soon)} />
      : <EmptyState icon={FileIcon} title={t(none === "part" ? "files.noneHere" : "files.noDetail", { what: title(k) })} description={t(none === "part" ? "files.noneHere.why" : "files.noDetail.why")} />;
  const skipped = (k: FileKey) => <EmptyState icon={FileIcon} title={title(k)} description={t("files.light")} />;
  const docBody = (d: Doc, k: "goal" | "spec" | "plan") => d.text === null
    ? light ? skipped(k) : empty(k, "files.notYet.doc")
    : (
      <>
        {k === "goal" && f.approved && (
          <p className="m-0 rounded-lg bg-tray p-3 text-body-sm text-fg-2">{t("files.approvedNote", { name: who(f.approved.person), date: formatDateTime(f.approved.at) })}</p>
        )}
        <Words text={d.text} />
        {d.cut && <p className="m-0 text-caption text-fg-3">{t("files.cut")}</p>}
      </>
    );
  const i = f.items;
  const right: Record<FileKey, { meta: ReactNode; body: ReactNode; text?: string; file?: string }> = {
    request: {
      meta: null, text: i.request.text, file: "request.md",
      body: (
        <>
          <p className="m-0 whitespace-pre-wrap text-body text-fg-2">{i.request.text}</p>
          {attached.length > 0 && (
            // F-A7: each file a download through the app (sent as an attachment, never shown in the page).
            <section aria-labelledby="files-attached" className="grid gap-2 border-t border-line pt-3">
              <h3 id="files-attached" className="m-0 text-caption text-fg-3">{t("files.attached")}</h3>
              <ul className="m-0 grid list-none gap-1 p-0">{attached.map((x) => (
                <li key={x.id}>
                  <a href={`/api/spaces/${encodeURIComponent(space)}/aidlc/runs/${encodeURIComponent(id)}/attachments/${encodeURIComponent(x.id)}`} download=""
                    className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
                    <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-sm text-caption font-semibold", kindTint(x.kind))}>{kindLabel(x.kind)}</span>
                    <span className="grid min-w-0 flex-1"><span className="truncate text-body-sm text-fg">{x.name}</span><span className="text-caption text-fg-3">{sizeText(x.size)}</span></span>
                    <Icon icon={ExportIcon} className="size-4 text-fg-3" />
                    <span className="sr-only">{t("files.attachedDownload")}</span>
                  </a>
                </li>
              ))}</ul>
            </section>
          )}
        </>
      ),
    },
    goal: { meta: i.goal.at && t("files.written", { date: formatDateTime(i.goal.at), n: i.goal.version }), body: docBody(i.goal, "goal"), text: i.goal.text ?? undefined, file: i.goal.file },
    spec: { meta: i.spec.at && t("files.written", { date: formatDateTime(i.spec.at), n: i.spec.version }), body: docBody(i.spec, "spec"), text: i.spec.text ?? undefined, file: i.spec.file },
    plan: { meta: i.plan.at && t("files.written", { date: formatDateTime(i.plan.at), n: i.plan.version }), body: docBody(i.plan, "plan"), text: i.plan.text ?? undefined, file: i.plan.file },
    tests: {
      meta: i.tests.mark && t("files.tests.locked"),
      body: i.tests.files.length === 0 ? light ? skipped("tests") : empty("tests", "files.notYet.tests")
        : <ul className="m-0 grid list-none gap-1 p-0">{i.tests.files.map((x) => <li key={x} className="font-mono text-body-sm text-fg">{x}</li>)}</ul>,
    },
    checks: {
      meta: i.checks.rounds.length > 0 && t("files.recorded"),
      body: i.checks.rounds.length === 0 ? empty("checks", "files.notYet.checks", i.checks.mark ? "files.known.checks" : undefined)
        : <ol className="m-0 grid list-none gap-2 p-0">{i.checks.rounds.map((r, n) => (
          <li key={n} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-body-sm">
            <span className="text-fg">{t("files.checks.round", { n: n + 1 })}</span>
            <span className="font-mono text-fg-2">{r.command}</span>
            <Mark tone={r.exit === 0 ? "ok" : "bad"}>{t(r.exit === 0 ? "files.passed" : "files.failed")}</Mark>
          </li>
        ))}</ol>,
    },
    changed: {
      meta: i.changed.changes.length > 0 && (i.changed.added === null || i.changed.removed === null ? t(none === "yet" ? "files.changed.noLinesYet" : "files.changed.noLines") : t(i.changed.changes.length === 1 ? "files.changed.metaOne" : "files.changed.meta", { n: i.changed.changes.length, added: i.changed.added, removed: i.changed.removed })),
      body: i.changed.changes.length === 0 ? empty("changed", "files.notYet.changed") : (
        <div className="grid gap-3">
          <table className="w-full text-body-sm">
            <caption className="sr-only">{t("files.changed")}</caption>
            <thead><tr className="text-left text-caption text-fg-3"><th className="py-1 font-normal">{t("files.changed.file")}</th>{i.changed.mark && <th className="py-1 text-right font-normal">{t("files.changed.lines")}</th>}</tr></thead>
            <tbody>{i.changed.changes.map((c) => (
              <tr key={c.path} className="border-t border-line">
                <td className="py-2 font-mono text-fg">{c.path}</td>
                {i.changed.mark && <td className="py-2 text-right tabular"><span className="text-healthy-ink">+{c.added}</span> <span className="text-down-ink">−{c.removed}</span></td>}
              </tr>
            ))}</tbody>
          </table>
          {diff && i.changed.changes.filter((c) => c.patch).map((c) => (
            <pre key={c.path} className="m-0 max-h-80 overflow-auto rounded-lg bg-tray p-3 font-mono text-body-sm text-fg-2 scroll-quiet">{c.patch}</pre>
          ))}
        </div>
      ),
    },
    review: {
      meta: i.review.mark && t(i.review.mark === "passed" ? "files.review.passed" : "files.review.failed"),
      body: i.review.criteria.length === 0 ? empty("review", "files.notYet.review", i.review.mark ? "files.known.review" : undefined)
        : <ul className="m-0 grid list-none gap-2 p-0">{i.review.criteria.map((c, n) => (
          <li key={n} className="grid gap-0.5 border-t border-line pt-2 text-body-sm first:border-0 first:pt-0">
            <span className="flex items-start justify-between gap-4 text-fg">{c.criterion}<Mark tone={c.met ? "ok" : "bad"}>{t(c.met ? "files.met" : "files.notMet")}</Mark></span>
            {c.evidence && <span className="text-fg-3">{c.evidence}</span>}
          </li>
        ))}</ul>,
    },
    pack: {
      meta: i.pack.mark && t("files.pack.passed", { n: i.pack.passed, of: i.pack.of }),
      body: i.pack.checks.length === 0 ? empty("pack", "files.notYet.pack")
        : <ul className="m-0 grid list-none gap-2 p-0">{i.pack.checks.map(([k, ok]) => (
          <li key={k} className="flex items-center justify-between gap-4 text-body-sm text-fg">{t(CHECK_LABEL[k])}<Mark tone={ok === null ? "plain" : ok ? "ok" : "bad"}>{t(ok === null ? "files.notRun" : ok ? "files.passed" : "files.failed")}</Mark></li>
        ))}</ul>,
    },
  };
  const now = right[open];
  return (
    <div data-slot="files-tab" className="grid grid-cols-[20rem_minmax(0,1fr)] items-start gap-4">
      <div className="col-span-2 empty:hidden"><EventsNote cut={q.cut} missing={q.missing} onRetry={q.refetch} /></div>
      <nav aria-label={t("run.files")} className="grid gap-4 rounded-xl bg-card p-3 shadow-xs">
        {f.groups.map((g) => (
          <section key={g.key} className="grid gap-1">
            <h3 className="m-0 flex items-baseline justify-between gap-2 px-2 text-caption text-fg-3">
              {t(`files.group.${g.key}`)}
              {g.key === "plan" && (light ? <span>{t("files.lightShort")}</span> : f.approved && <span>{t("files.approvedBy", { name: who(f.approved.person), date: formatDate(f.approved.at) })}</span>)}
            </h3>
            {g.items.map(({ key }) => {
              const l = line(t, f, key, none, light);
              return (
                <button key={key} type="button" aria-current={key === open ? "true" : undefined} onClick={() => go(key)}
                  className={cn("flex w-full items-start justify-between gap-3 rounded-md px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary",
                    key === open ? "bg-tray" : "hover:bg-tray")}>
                  <span className="grid min-w-0">
                    <span className="truncate text-body-sm font-medium text-fg">{title(key)}</span>
                    <span className="truncate font-mono text-caption text-fg-3">{l.sub}</span>
                  </span>
                  {l.mark && <Mark tone={l.mark[0]}>{l.mark[1]}</Mark>}
                </button>
              );
            })}
          </section>
        ))}
      </nav>
      <section aria-labelledby="files-open" className="grid gap-4 rounded-xl bg-card p-5 shadow-xs">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
          <span className="grid gap-0.5">
            <h2 id="files-open" className="m-0 text-title-3 text-fg">{title(open)}</h2>
            {now.meta && <span className="text-body-sm text-fg-3">{now.meta}</span>}
          </span>
          {now.text && now.file && (
            <Button variant="secondary" size="sm" onClick={() => download(now.file!, now.text!)}><Icon icon={ExportIcon} />{t("files.download")}</Button>
          )}
          {open === "changed" && i.changed.changes.some((c) => c.patch) && (
            <Button variant="secondary" size="sm" aria-expanded={diff} onClick={() => setDiff((x) => !x)}><Icon icon={FileIcon} />{t(diff ? "files.diff.hide" : "files.diff.open")}</Button>
          )}
        </header>
        {now.body}
      </section>
    </div>
  );
}
