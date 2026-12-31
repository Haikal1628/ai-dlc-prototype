"use client";
import { useId, useRef, useState } from "react";
import { dialogWords } from "./dialog-words";
import type { Part } from "@starterkit/shared/aidlc/parts";
import type { AidlcPartsDto, PlacePartDto } from "@starterkit/shared/contracts/aidlc";
import { ActionMenu, AvatarStack, EmptyState, ErrorState, Field, Notice, Panel } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { errorText } from "@/lib/client/api";
import { useT } from "./i18n/lang";
import { added, removed, renamed, splitStep } from "./parts-model";
import { useAidlcParts, useAidlcPartsActions } from "./use-aidlc";
import { listError } from "./lists-model";
import { useGiveBack } from "./use-give-back";

const CARD = "grid content-start gap-2 rounded-lg border border-line bg-card p-4";

/**
 * The Parts tab (PRD 0.85, mockup parts/areas.html): how it works in three steps, one card per part (name, sentence, who
 * usually works on it, runs this week, ⋯ Rename and Remove), and Add a part as the last card. With no parts yet, the
 * Product Owner and the Admin split the app here: describe it, see a suggestion, agree or tell what it should have.
 * Folders show only under "Technical details, for developers". Members see the cards; only `aidlc.parts` changes them.
 */
export function ProjectParts({ space, name, edit, onAgreed }: { space: string; name: string; edit: boolean; onAgreed: () => void }) {
  const t = useT();
  const q = useAidlcParts(space);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  if (q.error && !q.data) {
    return (
      <Panel size="roomy" title={t("parts.title")}>
        <ErrorState {...listError(t, q.error, t("parts.loadFailed"), () => void q.refetch())} />
      </Panel>
    );
  }
  if (!q.data) return skeleton ? <Skeleton className="h-64 w-full rounded-xl" /> : null;
  const d = q.data;
  if (!d.parts.length) {
    return edit ? <Split space={space} name={name} left={d.suggestsLeft} onAgreed={onAgreed} /> : (
      <Panel size="roomy" title={t("parts.title")}>
        <EmptyState icon={AddIcon} title={t("parts.noneTitle")} description={t("parts.noneText")} />
      </Panel>
    );
  }
  return <Cards space={space} d={d} edit={edit} />;
}

function WriteState({ space, d, edit }: { space: string; d: AidlcPartsDto; edit: boolean }) {
  const t = useT();
  const act = useAidlcPartsActions(space);
  const [busy, setBusy] = useState(false);
  if (d.write.state === "pending") return <Notice tone="progress" live>{t("parts.writing")}</Notice>;
  if (d.write.state !== "failed") return null;
  return (
    <Notice tone="warn" live>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{t("parts.writeFailed")}{d.write.error ? ` ${t.reason(d.write.reason) ?? d.write.error}` : ""}</span>
        {edit && (
          <Button variant="outline" size="sm" pending={busy} onClick={async () => {
            setBusy(true);
            try { await act.retry(); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
          }}><Icon icon={RefreshIcon} />{t("parts.tryAgain")}</Button>
        )}
      </span>
    </Notice>
  );
}

function Cards({ space, d, edit }: { space: string; d: AidlcPartsDto; edit: boolean }) {
  const t = useT();
  const act = useAidlcPartsActions(space);
  const [renaming, setRenaming] = useState<Part | null>(null);
  const [removing, setRemoving] = useState<Part | null>(null);
  const [adding, setAdding] = useState(false);
  const guide = [t("parts.guide1"), t("parts.guide2"), t("parts.guide3")];
  return (
    <div className="grid gap-6">
      <WriteState space={space} d={d} edit={edit} />
      <Panel size="roomy" title={t("parts.title")} count={d.parts.length}>
        <ol aria-label={t("parts.howTitle")} className="mb-4 grid gap-2 md:grid-cols-3">
          {guide.map((g, i) => (
            <li key={g} className="flex items-center gap-2 rounded-lg bg-tray px-3 py-2 text-body-sm text-fg-2">
              <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-card text-caption text-fg">{i + 1}</span>{g}
            </li>
          ))}
        </ol>
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {d.parts.map((p) => (
            <li key={p.id} className={CARD} data-slot="part-card">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-title-3 text-fg">{p.name}</h3>
                {edit && (
                  <ActionMenu label={t("parts.actions", { name: p.name })} actions={[
                    { id: "rename", label: t("parts.rename"), onSelect: () => setRenaming(p) },
                    { id: "remove", label: t("parts.remove"), destructive: true, onSelect: () => setRemoving(p) },
                  ]} />
                )}
              </div>
              <p className="text-body-sm text-fg-2">{p.sentence}</p>
              {/* Mockup parts/areas.html frame 2: faces with first names; the full names stay in the title. */}
              {p.usual.length ? (
                <p className="flex items-center gap-2 text-caption text-fg-3" title={p.usual.join(", ")}>
                  <AvatarStack names={p.usual} max={3} /><span>{p.usual.map((n) => n.split(" ")[0]).join(", ")}</span>
                </p>
              ) : <p className="text-caption text-fg-3">{t("parts.nobodyYet")}</p>}
              <p className="text-caption text-fg-3">{p.runsThisWeek === 1 ? t("parts.runsOne") : t("parts.runs", { n: p.runsThisWeek })}</p>
            </li>
          ))}
          {edit && (
            <li>
              <button type="button" onClick={() => setAdding(true)} data-slot="add-part"
                className="grid size-full min-h-32 content-center justify-items-center gap-1 rounded-lg border border-dashed border-line p-4 text-center outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
                <span className="flex items-center gap-1.5 text-title-3 text-fg"><Icon icon={AddIcon} className="size-4" />{t("parts.add")}</span>
                <span className="text-caption text-fg-3">{t("parts.addHint")}</span>
              </button>
            </li>
          )}
        </ul>
        <p className="mt-4 text-caption text-fg-3">{t(edit ? "parts.footEdit" : "parts.foot")}</p>
        <details className="mt-3 rounded-lg border border-line">
          <summary className="cursor-pointer px-4 py-2.5 text-body-sm text-fg-2">{t("parts.technical")}</summary>
          <dl className="grid gap-2 px-4 pb-3">
            {d.parts.map((p) => (
              <div key={p.id} className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-3">
                <dt className="truncate text-body-sm text-fg-2">{p.name}</dt><dd className="font-mono text-caption text-fg">{p.paths.join("  ")}</dd>
              </div>
            ))}
            {d.sharedPaths.length > 0 && (
              <div className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-3">
                <dt className="truncate text-body-sm text-fg-2">{t("parts.shared")}</dt><dd className="font-mono text-caption text-fg">{d.sharedPaths.join("  ")}</dd>
              </div>
            )}
          </dl>
        </details>
      </Panel>
      {renaming && <RenameDialog part={renaming} onClose={() => setRenaming(null)} onSave={async (n) => {
        await act.save(renamed(d.parts, renaming.id, n));
        toast.success(t("parts.renamed", { name: n.trim() }));
      }} />}
      {removing && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setRemoving(null); }} auditFields={false} reasons={[]} destructive
          title={t("parts.removeTitle", { name: removing.name })} description={t("parts.removeText")} impact={[t("parts.removeImpact")]}
          actionLabel={t("parts.removeAction")}
          onConfirm={async () => {
            await act.save(removed(d.parts, removing.id));
            toast.success(t("parts.removed", { name: removing.name }));
          }} />
      )}
      {adding && <AddDialog space={space} onClose={() => setAdding(false)} onAdd={async (p) => {
        await act.save(added(d.parts, p));
        toast.success(t("parts.added", { name: p.name }));
      }} />}
    </div>
  );
}

function RenameDialog({ part, onClose, onSave }: { part: Part; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const t = useT();
  const id = useId();
  const giveBack = useGiveBack();
  const [value, setValue] = useState(part.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} onCloseAutoFocus={giveBack}>
        <form noValidate onSubmit={async (e) => {
          e.preventDefault();
          if (!value.trim()) { setError(t("parts.nameEmpty")); return; }
          setBusy(true); setError(null);
          try { await onSave(value); onClose(); } catch (x) { setError(errorText(x)); setBusy(false); }
        }}>
          <DialogHeader><DialogTitle>{t("parts.renameTitle")}</DialogTitle><DialogDescription>{t("parts.applies")}</DialogDescription></DialogHeader>
          <DialogBody>
            <Field id={`${id}-name`} label={t("parts.name")} required error={error ?? undefined}>
              <Input id={`${id}-name`} value={value} maxLength={60} autoComplete="off" onChange={(e) => setValue(e.target.value)} />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{t("parts.cancel")}</Button>
            <Button type="submit" pending={busy}>{t("parts.renameAction")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add a part: one sentence; the AI places it in the code and says which part it takes code from. */
function AddDialog({ space, onClose, onAdd }: { space: string; onClose: () => void; onAdd: (p: Part) => Promise<void> }) {
  const t = useT();
  const id = useId();
  const giveBack = useGiveBack();
  const act = useAidlcPartsActions(space);
  const [sentence, setSentence] = useState("");
  const [found, setFound] = useState<PlacePartDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} onCloseAutoFocus={giveBack}>
        <form noValidate onSubmit={async (e) => {
          e.preventDefault();
          if (sentence.trim().length < 3) { setError(t("parts.sentenceShort")); field.current?.focus(); return; }
          setBusy(true); setError(null);
          try {
            if (!found) { setFound(await act.place(sentence.trim())); setBusy(false); return; }
            await onAdd(found.part); onClose();
          } catch (x) { setError(errorText(x)); setBusy(false); }
        }}>
          <DialogHeader><DialogTitle>{t("parts.add")}</DialogTitle><DialogDescription>{t("parts.applies")}</DialogDescription></DialogHeader>
          <DialogBody className="grid gap-3">
            <Field id={`${id}-s`} label={t("parts.addAsk")} required error={error ?? undefined}>
              <Input ref={field} id={`${id}-s`} value={sentence} maxLength={200} autoComplete="off" placeholder={t("parts.addPlaceholder")}
                onChange={(e) => { setSentence(e.target.value); setFound(null); }} />
            </Field>
            {found && (
              <div role="status" className="grid gap-1 rounded-lg bg-tray p-4">
                <p className="text-title-3 text-fg">{found.part.name}</p>
                <p className="text-body-sm text-fg-2">{found.takenFrom ? t("parts.takenFrom", { name: found.takenFrom.name }) : t("parts.takenNone")}</p>
                <details>
                  <summary className="cursor-pointer text-caption text-fg-3">{t("parts.showFolders")}</summary>
                  <p className="mt-1 font-mono text-caption text-fg">{found.part.paths.join("  ")}</p>
                </details>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{t("parts.cancel")}</Button>
            <Button type="submit" pending={busy}>{found ? t("parts.addAction") : t("parts.find")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The split (PRD 0.85): step 1 describe, step 2 the suggestion; Not quite asks what the project should have and suggests again. */
function Split({ space, name, left, onAgreed }: { space: string; name: string; left: number; onAgreed: () => void }) {
  const t = useT();
  const kit = useKitT();
  const id = useId();
  const act = useAidlcPartsActions(space);
  const [text, setText] = useState("");
  const [again, setAgain] = useState("");
  const [suggestion, setSuggestion] = useState<Part[] | null>(null);
  const [notQuite, setNotQuite] = useState(false);
  const [remaining, setRemaining] = useState(left);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const step = splitStep({ suggestion, notQuite });
  const ask = async (description: string, isAgain: boolean) => {
    if (description.trim().length < 10) { setError(t("parts.describeShort")); return; }
    setBusy(true); setError(null);
    try {
      const s = await act.suggest(description.trim(), isAgain);
      setSuggestion(s.parts); setRemaining(s.suggestsLeft); setNotQuite(false); setAgain("");
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const agree = async () => {
    if (!suggestion) return;
    setBusy(true); setError(null);
    try {
      await act.save(suggestion.map((p) => ({ id: p.id, name: p.name, sentence: p.sentence, paths: p.paths })));
      toast.success(t("parts.savedSplit", { n: suggestion.length }));
      onAgreed();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const stepOf = (n: number) => <span className="text-caption text-fg-3">{t("parts.stepOf", { n })}</span>;
  return (
    <Panel size="roomy" title={t("parts.title")}>
      <div className="mx-auto grid max-w-2xl gap-4 py-2">
        {step === "describe" && (
          <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void ask(text, false); }}>
            {stepOf(1)}
            <h3 className="text-title-2 text-fg">{t("parts.describeTitle", { name })}</h3>
            <p className="text-body-sm text-fg-2">{t("parts.describeText")}</p>
            <Field id={`${id}-d`} label={t("parts.describeLabel")} error={error ?? undefined}>
              <Textarea id={`${id}-d`} rows={5} limit={2000} kit={kit} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("parts.describePlaceholder")} />
            </Field>
            <div className="flex items-center justify-between gap-3">
              <span className="text-caption text-fg-3">{t("parts.fewSentences")}</span>
              <Button type="submit" pending={busy}>{t("parts.suggest")}</Button>
            </div>
          </form>
        )}
        {step === "suggestion" && suggestion && (
          <div className="grid gap-3">
            {stepOf(2)}
            <h3 className="text-title-2 text-fg">{suggestion.length === 1 ? t("parts.suggestionOne") : t("parts.suggestion", { n: suggestion.length })}</h3>
            <p className="text-body-sm text-fg-2">{t("parts.suggestionText")}</p>
            <ol data-slot="parts-suggestion" className="grid gap-2">
              {suggestion.map((p, i) => (
                <li key={p.id} className="flex items-start gap-3 rounded-lg border border-line bg-card p-3">
                  <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-tray text-caption text-fg">{i + 1}</span>
                  <span className="grid gap-0.5"><span className="text-title-3 text-fg">{p.name}</span><span className="text-body-sm text-fg-2">{p.sentence}</span></span>
                </li>
              ))}
            </ol>
            {error && <p role="alert" className="text-body-sm text-down-ink">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-caption text-fg-3">{t("parts.changeLater")}</span>
              <span className="flex gap-2">
                <Button variant="outline" data-help="parts-again" disabled={busy} onClick={() => { setNotQuite(true); setError(null); }}>{t("parts.notQuite")}</Button>
                <Button data-help="parts-agree" pending={busy} onClick={() => void agree()}>{t("parts.looksRight")}</Button>
              </span>
            </div>
          </div>
        )}
        {step === "again" && (
          <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void ask(again, true); }}>
            {stepOf(2)}
            <h3 className="text-title-2 text-fg">{t("parts.againTitle")}</h3>
            <p className="text-body-sm text-fg-2">{t("parts.againText")}</p>
            <Field id={`${id}-a`} label={t("parts.againLabel")} error={error ?? undefined}>
              <Textarea id={`${id}-a`} rows={4} limit={2000} kit={kit} value={again} onChange={(e) => setAgain(e.target.value)} />
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-caption text-fg-3">{t("parts.keptUntil")}</span>
              <span className="flex gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => { setNotQuite(false); setError(null); }}>{t("parts.back")}</Button>
                <Button type="submit" pending={busy} disabled={remaining <= 0}>{t("parts.suggestAgain", { n: remaining })}</Button>
              </span>
            </div>
            {remaining <= 0 && <p className="text-caption text-fg-3">{t("parts.noMoreAgain")}</p>}
          </form>
        )}
      </div>
    </Panel>
  );
}
