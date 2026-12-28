"use client";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { DESIGN_STATES, DESIGN_THEMES, type DesignState, type DesignTheme } from "@starterkit/shared/aidlc/figma";
import type { AidlcDesignDto } from "@starterkit/shared/contracts/aidlc";
import { Segmented } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { Input } from "@starterkit/ui/ui/input";
import { ArrowLeftIcon, SearchIcon } from "@starterkit/ui/ui/icons";
import { type DesignMode, moveSpot, notInApp, pictureNotes, pictureOf, pictureUrl } from "../design-model";
import { type DesignNotes, type DesignSpotAt, isSystem, NOTE_MAX, noteList, screenName, spotName, spotParam, stateName, SYSTEM_SPOT } from "../design-notes";
import { useT } from "../i18n/lang";
import { DesignPicture } from "./design-picture";
import { FigmaLink, TILE, TILE_PICTURE } from "./design-tile";

/**
 * The design viewer (mockup penampil-desain, B "Papan semua layar"): every screen in its five states on one board, light or
 * dark, and any picture large, where the arrow keys move between states and screens. `notes`: for who decides on the design
 * (a new app, before its code), a note on each picture; absent, it is read only. `at`: the picture shown large, null for the board (both are in the address).
 */
export default function DesignViewer({ space, design, project, figmaUrl, theme, at, notes: mine, onAt, onClose, returnFocus }: {
  space: string; design: AidlcDesignDto; project: string; figmaUrl: string | null; theme: DesignTheme;
  notes?: { all: DesignNotes; set: (key: string, text: string) => void; remove: (key: string) => void };
  at: DesignSpotAt | null; onAt: (x: DesignSpotAt | null) => void; onClose: () => void; returnFocus: () => HTMLElement | null;
}) {
  const t = useT();
  const [mode, setMode] = useState<DesignMode>(theme);
  const [zoom, setZoom] = useState(false);
  const canvas = useRef<HTMLDivElement>(null), board = useRef<HTMLDivElement>(null);
  const last = useRef(at);
  // Opening a picture puts the keyboard on it (the arrow keys work at once); going back to the board, on the picture left.
  useEffect(() => {
    const was = last.current;
    last.current = at;
    if (at && !was) canvas.current?.focus();
    if (!at && was) board.current?.querySelector<HTMLElement>(`[data-spot="${CSS.escape(spotParam(was))}"]`)?.focus();
  }, [at]);
  const boardTheme: DesignTheme = mode === "both" ? theme : mode;
  const show = (x: DesignSpotAt | null) => { setZoom(false); onAt(x); };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!at || zoom || e.defaultPrevented || e.target instanceof HTMLInputElement) return;
    const to = moveSpot(design, at, e.key);
    if (!to) return;
    e.preventDefault();
    onAt(to);
  };
  const themes = DESIGN_THEMES.map((x) => ({ value: x, label: t(`design.theme.${x}`) }));
  const tile = (x: DesignSpotAt) => {
    const p = pictureOf(design, x, boardTheme), name = spotName(t, design, x);
    if (!p) return <span className="text-body-sm text-fg-3">{t("design.noPicture")}</span>;
    const marks = [...(notInApp(design, x) ? [t("design.tile.notInApp")] : []), ...(pictureNotes(t, design, p.key).length ? [t("design.tile.noted")] : []), ...(mine?.all[spotParam(x)] ? [t("design.notes.mine")] : [])];
    return (
      <button type="button" data-spot={spotParam(x)} onClick={() => show(x)} aria-label={[t("design.openLarge", { s: name }), ...marks].join(". ")} className={TILE}>
        <span className={TILE_PICTURE}><DesignPicture key={p.id} look="tile" src={pictureUrl(space, design.id, p.id)} alt="" width={p.width} height={p.height} /></span>
        {marks.map((m) => <span key={m} className="flex items-center gap-2 text-body-sm text-fg-2"><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-degraded-mark" />{m}</span>)}
      </button>
    );
  };
  const large = at && (mode === "both" ? DESIGN_THEMES : [mode]).map((m) => ({ mode: m, p: pictureOf(design, at, m) }));
  const notes = large ? [...(notInApp(design, at) ? [t("design.notInApp")] : []), ...large.flatMap(({ mode: m, p }) => (p ? pictureNotes(t, design, p.key) : []).map((n) => (large.length > 1 ? `${t(`design.theme.${m}`)}: ${n}` : n)))] : [];
  const about = [...(design.laterApp ? [t("design.laterApp")] : []), ...(design.check?.done ? [] : [t("design.notChecked")])];
  const foot = [...notes, ...about];
  const count = mine ? noteList(t, design, mine.all).length : 0;
  const counted = t(count === 0 ? "design.notesNone" : count === 1 ? "design.notesOne" : "design.notesN", { n: count });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} onKeyDown={onKeyDown}
        onOpenAutoFocus={(e) => { if (canvas.current) { e.preventDefault(); canvas.current.focus(); } }}
        onCloseAutoFocus={(e) => { const back = returnFocus(); if (back) { e.preventDefault(); back.focus(); } }}
        className="inset-6 mx-auto h-auto w-auto max-w-340 translate-x-0 translate-y-0 bg-sheet md:max-h-none md:grid-rows-[auto_minmax(0,1fr)_auto_auto]">
        <header className="flex items-center gap-4 border-b border-line py-4 pr-16 pl-6">
          <div className="grid min-w-0 flex-1 gap-0.5">
            <DialogTitle className="truncate">{t("design.of", { project })}</DialogTitle>
            <DialogDescription className="text-body-sm text-fg-3">{design.version ? t("design.by", { version: design.version }) : t.actor("Designer")}</DialogDescription>
          </div>
          {figmaUrl && <FigmaLink url={figmaUrl} />}
        </header>
        {!at ? (
          <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
            <div className="px-6 py-3"><Segmented label={t("design.theme")} value={boardTheme} onChange={setMode} options={themes} /></div>
            <div ref={board} className="scroll-quiet min-h-0 overflow-auto px-6 pb-6">
              <table className="w-full min-w-240 table-fixed border-separate border-spacing-x-0 border-spacing-y-3.5">
                <thead>
                  <tr>
                    <th scope="col" className={cn(HEAD, "w-36")}><span className="sr-only">{t("design.screen")}</span></th>
                    {DESIGN_STATES.map((s) => <th key={s} scope="col" className={HEAD}>{stateName(t, s)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {design.screens.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className={ROW}>{s.name}</th>
                      {DESIGN_STATES.map((state) => <td key={state} className="px-2 align-top">{tile({ screen: s.id, state })}</td>)}
                    </tr>
                  ))}
                  <tr><th scope="row" className={ROW}>{t("design.system")}</th><td colSpan={2} className="px-2 align-top">{tile(SYSTEM_SPOT)}</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] pb-5">
            <div className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Button type="button" size="sm" variant="secondary" onClick={() => show(null)}><Icon icon={ArrowLeftIcon} />{t("design.allScreens")}</Button>
              <h3 className="mx-1 text-label font-semibold text-fg">{screenName(t, design, at.screen)}</h3>
              {!isSystem(at) && <Segmented<DesignState> label={t("design.states", { n: String(DESIGN_STATES.length) })} value={at.state} onChange={(state) => onAt({ ...at, state })} options={DESIGN_STATES.map((s) => ({ value: s, label: stateName(t, s) }))} />}
              <span className="ml-auto flex items-center gap-3">
                <Segmented<DesignMode> label={t("design.theme")} value={mode} onChange={setMode} options={[...themes, { value: "both", label: t("design.theme.both") }]} />
                <Button type="button" size="sm" variant="secondary" aria-pressed={zoom} onClick={() => setZoom((z) => !z)}><Icon icon={SearchIcon} />{t(zoom ? "design.fit" : "design.zoomIn")}</Button>
              </span>
            </div>
            <div ref={canvas} tabIndex={0} role="group" aria-label={spotName(t, design, at)}
              className={cn("mx-5 min-h-0 rounded-lg bg-tray p-6 focus-visible:outline-2 focus-visible:outline-solid", zoom ? "scroll-quiet flex items-start gap-4 overflow-auto" : cn("grid grid-rows-[minmax(0,1fr)] gap-4 overflow-hidden", mode === "both" && "grid-cols-2"))}>
              {large?.map(({ mode: m, p }) => {
                const name = `${spotName(t, design, at)}, ${t(`design.theme.${m}`).toLowerCase()}`;
                return (
                  <div key={p?.id ?? m} className={cn("animate-fade", zoom ? "shrink-0" : "grid min-h-0 min-w-0 place-items-center")} style={zoom ? undefined : { containerType: "size" }}>
                    <figure className="m-0 grid justify-items-start gap-2">
                      {p ? <DesignPicture look={zoom ? "zoom" : "fit"} src={pictureUrl(space, design.id, p.id)} alt={name} width={p.width} height={p.height} /> : <span className="text-body-sm text-fg-2">{t("design.noPicture")}</span>}
                      <figcaption className="text-body-sm text-fg-3">{name}</figcaption>
                    </figure>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {foot.length > 0 && (
          <footer className="grid gap-1 border-t border-line px-6 py-4 text-body-sm text-fg-2">
            {notes.map((n) => <p key={n} className="m-0 flex items-center gap-2 text-fg"><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-degraded-mark" />{n}</p>)}
            {about.map((n) => <p key={n} className="m-0">{n}</p>)}
          </footer>
        )}
        {mine && (
          <div data-slot="design-notes" className="grid gap-3 border-t border-line px-5 py-4">
            <div className="flex flex-wrap items-center gap-3">
              {at && (
                <NoteForm key={spotParam(at)} label={t("design.notes.on", { s: spotName(t, design, at) })} saved={mine.all[spotParam(at)] ?? ""} onSave={(text) => mine.set(spotParam(at), text)} onRemove={() => mine.remove(spotParam(at))} />
              )}
              <span role="status" className={cn("text-body-sm text-fg-3", !at && "flex-1")}>{counted}</span>
              <Button type="button" onClick={onClose}>{t("design.notes.back")}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The note on one picture. The field holds the saved note, so saving again changes it instead of replacing it unseen; what
 * was typed and not saved is saved when the picture or the viewer is left.
 */
function NoteForm({ label, saved, onSave, onRemove }: { label: string; saved: string; onSave: (text: string) => void; onRemove: () => void }) {
  const t = useT();
  const draft = useRef<string | null>(null), save = useRef(onSave), box = useRef<HTMLInputElement>(null);
  const keep = () => {
    const text = draft.current?.trim();
    draft.current = null;
    if (text && text !== saved) save.current(text);
  };
  const leave = useRef(keep);
  useEffect(() => { save.current = onSave; leave.current = keep; });
  useEffect(() => () => leave.current(), []);
  const remove = () => {
    draft.current = null;
    if (box.current) { box.current.value = ""; box.current.focus(); }
    onRemove();
  };
  return (
    <>
      {saved && (
        <p className="m-0 flex w-full animate-fade items-baseline gap-2.5 text-body-sm text-fg-2">
          <span className="shrink-0 font-semibold text-fg">{t("design.notes.mine")}:</span>
          <span className="min-w-0 wrap-anywhere">{saved}</span>
          <Button type="button" size="sm" variant="ghost" onClick={remove}>{t("design.notes.remove")}</Button>
        </p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); keep(); box.current?.focus(); }} className="flex min-w-0 flex-1 items-center gap-2.5">
      <label htmlFor="design-note" className="shrink-0 text-body-sm font-medium text-fg">{label}</label>
      <Input ref={box} id="design-note" name="note" defaultValue={saved} onChange={(e) => { draft.current = e.target.value; }} maxLength={NOTE_MAX} autoComplete="off" placeholder={t("design.notes.example")} className="min-w-0 flex-1" />
      <Button type="submit" variant="secondary">{t("design.notes.save")}</Button>
    </form>
    </>
  );
}

const HEAD = "sticky top-0 z-10 bg-sheet px-2 py-2 text-left text-body-sm font-medium text-fg-3";
const ROW = "pr-2 pt-1.5 text-left align-top text-body-sm font-semibold text-fg";
