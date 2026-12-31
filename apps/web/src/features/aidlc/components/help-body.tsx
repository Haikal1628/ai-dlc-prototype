"use client";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, ChevronDownIcon, CloseIcon, SearchIcon, ShowIcon } from "@starterkit/ui/ui/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@starterkit/ui/ui/tabs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, type RefObject, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/client/auth-context";
import { HELP_PANEL_ID } from "@/lib/shared/help-event";
import { helpGuides, helpPage, helpQuestions, helpSearch, helpWordGroups, type HelpGuide, type HelpPage, type HelpPart, type HelpQuestion, type HelpRole, type HelpStepRow, type HelpWord, type ShowMeStep } from "../help-v2";
import { useT } from "../i18n/lang";
import { progressStore, readProgress, TRAININGS } from "../training/list";
import { filled, TOUR_WORDS, TRAINING_WORDS } from "../training/words";

/** A Show me anchor that is on the page now (a control the page renders with `data-help`). */
const present = (anchor: string) => typeof document !== "undefined" && !!document.querySelector(`[data-help="${anchor}"]`);

/**
 * Help v2's body (PRD 12 "Help v2", mockup help-v2.html): one search over questions, guides and words; three tabs,
 * Questions first ("On this page" for the open page, then "Often asked"); Guides, each a thing to do that opens in place to
 * its steps, the open page's first and open; Words by what they are about, the plain word first. The panel and the
 * /aidlc/help page both render it. `onShowMe` runs Show me; without it (the page) no Show me is offered, since the
 * controls are on another page.
 */
export function HelpBody({ page, role, start = "questions", onShowMe, searchRef, className }: {
  page: HelpPage | null; role: HelpRole; /** The tab it opens on. */ start?: "questions" | "training"; onShowMe?: (steps: ShowMeStep[]) => void; searchRef?: RefObject<HTMLInputElement | null>; className?: string;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<string>(start);
  const qs = helpQuestions(t, page);
  const [openKey, setOpenKey] = useState<string | null>(qs.page[0]?.key ?? null);
  const guides = helpGuides(t, role, page);
  const [openGuide, setOpenGuide] = useState<string | null>(guides.page?.key ?? guides.groups[0]?.guides[0]?.key ?? null);
  const found = q.trim() ? helpSearch(t, page, role, q) : null;
  const showable = (x: HelpQuestion) => (onShowMe ? x.showMe.filter((s) => present(s.anchor)) : []);
  const ask = (x: HelpQuestion, boxed: boolean) => (
    <QuestionRow key={x.key} q={x} boxed={boxed} open={openKey === x.key} onToggle={() => setOpenKey(openKey === x.key ? null : x.key)}
      showMe={showable(x)} onShowMe={onShowMe} />
  );
  const guide = (g: HelpGuide, boxed: boolean) => (
    <GuideRow key={g.key} guide={g} boxed={boxed} open={openGuide === g.key} onToggle={() => setOpenGuide(openGuide === g.key ? null : g.key)} />
  );
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <label className="flex items-center gap-2.5 rounded-lg bg-tray px-3.5 py-3 text-fg-3 focus-within:outline-2 focus-within:outline-solid focus-within:outline-primary">
        <Icon icon={SearchIcon} className="size-4 shrink-0" />
        <input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("h2.search")} aria-label={t("h2.search")}
          className="min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-fg-3" />
        <span aria-hidden="true" className="rounded-xs bg-card px-1.5 text-caption text-fg-3">?</span>
      </label>
      {found ? (
        <div data-slot="help-found" className="scroll-quiet mt-4 grid min-h-0 flex-1 content-start gap-5 overflow-y-auto">
          {found.questions.length + found.guides.length + found.words.length === 0 && <p className="text-body-sm text-fg-2" role="status">{t("h2.noMatch", { q: q.trim() })}</p>}
          {found.questions.length > 0 && <Group label={t("h2.found.questions")}><div className="grid">{found.questions.map((x) => ask(x, false))}</div></Group>}
          {found.guides.length > 0 && <Group label={t("h2.found.steps")}><div className="grid">{found.guides.map((g) => guide(g, false))}</div></Group>}
          {found.words.length > 0 && <Group label={t("h2.found.words")}><Words words={found.words} /></Group>}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="mt-4 min-h-0 flex-1 gap-4">
          <TabsList className="shrink-0">
            <TabsTrigger value="questions">{t("h2.tab.questions")}</TabsTrigger>
            <TabsTrigger value="steps">{t("h2.tab.steps")}</TabsTrigger>
            <TabsTrigger value="words">{t("h2.tab.words")}</TabsTrigger>
            <TabsTrigger value="training">{TOUR_WORDS[t.lang].tab}</TabsTrigger>
          </TabsList>
          <TabsContent value="questions" className="scroll-quiet grid min-h-0 content-start gap-5 overflow-y-auto">
            {page && qs.page.length > 0 && <Group label={t("h2.onPage", { page: t(`h2.page.${page}`) })}><div className="grid gap-2">{qs.page.map((x) => ask(x, true))}</div></Group>}
            <Group label={t("h2.often")}><div className="grid">{qs.often.map((x) => ask(x, false))}</div></Group>
          </TabsContent>
          <TabsContent value="steps" className="scroll-quiet grid min-h-0 content-start gap-5 overflow-y-auto">
            <p className="m-0 text-body-sm text-fg-2">{t("h2.guidesLead")}</p>
            {page && guides.page && <Group label={t("h2.onPage", { page: t(`h2.page.${page}`) })}>{guide(guides.page, true)}</Group>}
            {guides.groups.map((g) => <Group key={g.key} label={g.label}><div className="grid">{g.guides.map((x) => guide(x, false))}</div></Group>)}
          </TabsContent>
          <TabsContent value="words" className="scroll-quiet grid min-h-0 content-start gap-5 overflow-y-auto">
            {helpWordGroups(t).map((g) => <Group key={g.key} label={g.label}><Words words={g.words} /></Group>)}
          </TabsContent>
          <TabsContent value="training" className="scroll-quiet grid min-h-0 content-start gap-5 overflow-y-auto"><Trainings /></TabsContent>
        </Tabs>
      )}
      <p className="mt-3 flex justify-between gap-4 border-t border-line pt-3 text-caption text-fg-3">
        <span>{t("h2.pressKey")}</span>
        <span>{t("h2.stuck")}</span>
      </p>
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return <section className="grid gap-2"><h3 className="m-0 text-caption font-normal text-fg-3">{label}</h3>{children}</section>;
}

const never = () => () => {};
/**
 * The guided trainings (Alvien, 31 Dec 2026: only here, never a button over the pages): what each one teaches, how far this
 * person is in it, and the way in. The progress is in the browser, so the server's page is without it.
 */
function Trainings() {
  const t = useT(), { user } = useAuth(), say = TOUR_WORDS[t.lang];
  const here = useSyncExternalStore(never, () => true, () => false), store = here ? progressStore() : null;
  return (
    <>
      <p className="m-0 text-body-sm text-fg-2">{say.lead}</p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {TRAININGS.map((k) => {
          const w = TRAINING_WORDS[t.lang][k], p = readProgress(store, user.id, k), n = w.steps.length, open = p.at > 0;
          return (
            <li key={k} data-training={k} className="flex items-center gap-4 rounded-lg bg-tray px-4 py-3">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <h3 className="m-0 text-body font-semibold text-fg">{w.name}</h3>
                <p className="m-0 text-body-sm text-fg-2">{w.about}</p>
                <p className="m-0 flex items-center gap-1.5 text-caption text-fg-3">
                  {(open || p.done) && <span aria-hidden="true" className={cn("size-1.5 rounded-full", open ? "bg-progress-mark" : "bg-healthy-mark")} />}
                  {open ? filled(say.at, { n: p.at + 1, total: n }) : p.done ? say.done : filled(say.steps, { n })}
                </p>
              </div>
              <Button asChild size="sm" variant="secondary" className="shrink-0"><Link href={`/aidlc/training/${k}`} aria-label={`${open ? say.go : p.done ? say.again : say.start}: ${w.name}`}>{open ? say.go : p.done ? say.again : say.start}</Link></Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** A line that opens in place: a question to its answer, a guide to its steps. `boxed` (On this page) sits on a tray card, the others on lines. */
function Row({ title, boxed, open, onToggle, children }: { title: string; boxed: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div className={cn(boxed ? "rounded-lg bg-tray px-4 py-3" : "border-b border-line last:border-b-0")}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
        className={cn("flex w-full items-center gap-2 rounded-xs text-left text-body text-fg outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", boxed || open ? "font-semibold" : "", !boxed && "py-3")}>
        <span className="min-w-0 flex-1">{title}</span>
        <Icon icon={ChevronDownIcon} className={cn("size-4 shrink-0 text-fg-3 transition-transform duration-(--dur-fast)", !open && "-rotate-90")} />
      </button>
      <div id={id} hidden={!open} className={cn(!boxed && "pb-4")}>{children}</div>
    </div>
  );
}
const ACTION = "inline-flex items-center gap-1.5 rounded-xs text-body-sm font-semibold text-fg underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary";

/** A text with the names of buttons, menus and tabs in bold, so a reader knows what to look for on the page. */
function Parts({ parts }: { parts: readonly HelpPart[] }) {
  return parts.map((x, i) => (x.label ? <b key={i} className="font-semibold text-fg">{x.text}</b> : x.text));
}

function QuestionRow({ q, boxed, open, onToggle, showMe, onShowMe }: {
  q: HelpQuestion; boxed: boolean; open: boolean; onToggle: () => void; showMe: ShowMeStep[]; onShowMe?: (steps: ShowMeStep[]) => void;
}) {
  const t = useT();
  return (
    <Row title={q.question} boxed={boxed} open={open} onToggle={onToggle}>
      <p className="mt-1.5 text-body-sm text-fg-2"><Parts parts={q.parts} /></p>
      {showMe.length > 0 && onShowMe && (
        <button type="button" onClick={() => onShowMe(showMe)} className={cn(ACTION, "mt-2.5")}><Icon icon={ShowIcon} className="size-4" />{t("h2.showMe")}</button>
      )}
    </Row>
  );
}

/** A guide: who it is for, its steps, what is good to know, and the page it starts on. */
function GuideRow({ guide: g, boxed, open, onToggle }: { guide: HelpGuide; boxed: boolean; open: boolean; onToggle: () => void }) {
  const t = useT(), here = usePathname();
  return (
    <Row title={g.name} boxed={boxed} open={open} onToggle={onToggle}>
      <div className="mt-1 grid gap-3">
        {g.lead && <p className="m-0 text-body-sm text-fg-2">{g.lead}</p>}
        <Steps steps={g.steps} boxed={boxed} />
        {g.note && <p className={cn("m-0 rounded-md px-3.5 py-2.5 text-body-sm text-fg-2", boxed ? "bg-card" : "bg-tray")}>{g.note}</p>}
        {g.link && g.link.href !== here && <Link href={g.link.href} className={cn(ACTION, "justify-self-start")}>{t("h2.openPage", { page: g.link.page })}<Icon icon={ArrowRightIcon} className="size-4" /></Link>}
      </div>
    </Row>
  );
}

/** Steps on a line; the viewer's own have a filled number and, where the step names who, it in bold (dot plus text, no badge). */
function Steps({ steps, boxed }: { steps: readonly HelpStepRow[]; boxed: boolean }) {
  return (
    <ol className="relative m-0 grid list-none gap-1 p-0">
      <span aria-hidden="true" className="absolute top-4 bottom-4 left-3.5 w-0.5 rounded-full bg-line" />
      {steps.map((s) => (
        <li key={s.key} className="relative flex gap-3.5 py-1.5">
          <span aria-hidden="true" className={cn("z-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full border-3 text-caption font-semibold tabular",
            boxed ? "border-tray" : "border-card", s.mine ? "bg-action text-action-fg" : boxed ? "bg-card text-fg-2" : "bg-tray text-fg-2")}>{steps.indexOf(s) + 1}</span>
          <div className="min-w-0">
            <p className="m-0 text-body font-semibold text-fg">{s.name}</p>
            <p className="m-0 text-body-sm text-fg-2">{s.parts ? <Parts parts={s.parts} /> : s.text}</p>
            {s.who && <p className={cn("m-0 mt-0.5 flex items-center gap-1.5 text-caption", s.mine ? "font-semibold text-fg" : "text-fg-3")}>
              <span aria-hidden="true" className={cn("size-1.5 rounded-full", s.mine ? "bg-fg" : "bg-fg-3")} />{s.who}
            </p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Words({ words }: { words: readonly HelpWord[] }) {
  return (
    <dl className="m-0 grid">
      {words.map((w) => (
        <div key={w.key} className="border-b border-line py-3 last:border-b-0">
          <dt className="text-body font-semibold text-fg">{w.word}{w.tech && <span className="ml-2 font-mono text-caption font-normal text-fg-3">{w.tech}</span>}</dt>
          <dd className="m-0 mt-0.5 text-body-sm text-fg-2">{w.meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The panel's width plus its gaps (base.css `data-help-shift` makes the same room: 440 + 16 + 16). */
const PANEL_EDGE = 472;

/**
 * Show me (PRD Help v2): rings the real control, scrolls it into view left of the panel (the page's content shifts
 * when the panel would cover it, design 18 Dec 2026), and shows a short note under it, step by step. Esc (the
 * panel's handler) closes it.
 */
function Coach({ steps, onClose }: { steps: ShowMeStep[]; onClose: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const note = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[i]!;
  // The note follows its control on scroll and resize: written to its style, not state, so a scroll re-renders nothing.
  const place = useCallback(() => {
    const el = document.querySelector<HTMLElement>(`[data-help="${step.anchor}"]`), box = note.current;
    if (!box) return;
    box.hidden = !el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    box.style.top = `${r.bottom + 10}px`;
    box.style.left = `${Math.max(16, Math.min(r.left, window.innerWidth - PANEL_EDGE - 290))}px`;
  }, [step.anchor]);
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(`[data-help="${step.anchor}"]`);
    if (!el) return;
    const root = document.documentElement;
    if (el.getBoundingClientRect().right > window.innerWidth - PANEL_EDGE) root.dataset.helpShift = "";
    el.dataset.helpSpot = "";
    el.scrollIntoView({ block: "center", inline: "nearest" });
    place();
    next.current?.focus({ preventScroll: true });
    return () => { delete el.dataset.helpSpot; };
  }, [step.anchor, place]);
  useEffect(() => {
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); delete document.documentElement.dataset.helpShift; };
  }, [place]);
  const last = i === steps.length - 1;
  return (
    <div ref={note} data-slot="help-coach" role="status"
      className="animate-pop fixed z-50 grid w-70 gap-1 rounded-lg bg-fg p-3.5 text-body-sm text-bg shadow-overlay">
      <b className="font-semibold">{step.title}</b>
      <span>{step.text}</span>
      <span className="mt-1.5 flex items-center justify-between text-caption opacity-75">
        <span>{t("h2.coachStep", { n: i + 1, total: steps.length, title: step.title })}</span>
        <button ref={next} type="button" onClick={() => (last ? onClose() : setI(i + 1))}
          className="rounded-xs font-semibold underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-bg">
          {last ? t("h2.done") : `${t("h2.next")} →`}
        </button>
      </span>
    </div>
  );
}

/**
 * The open Help panel (Help v2, design 18 Dec 2026): a 440 px card over the right of the page, non-modal so the page stays
 * usable and Show me can point at it. Loaded on the first open (HelpPanel in help-panel.tsx), so the content of Help is
 * not in every page's first load. Focus goes to the search on open; Esc ends Show me first, then closes.
 */
export function HelpSheet({ role, page, onClose }: { role: HelpRole; page?: HelpPage; onClose: () => void }) {
  const t = useT();
  const path = usePathname();
  const [coach, setCoach] = useState<ShowMeStep[] | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { search.current?.focus(); }, []);
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (coach) setCoach(null); else onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [coach, onClose]);
  return createPortal(
    <>
      <section id={HELP_PANEL_ID} role="dialog" aria-modal="false" aria-labelledby={`${HELP_PANEL_ID}-title`} data-slot="help-panel"
        className="help-panel fixed top-4 right-4 bottom-4 z-40 flex w-110 flex-col rounded-xl bg-card px-6 pt-5 pb-4 shadow-overlay">
        <div className="mb-4 flex items-center">
          <h2 id={`${HELP_PANEL_ID}-title`} className="m-0 font-heading text-title-1 text-fg">{t("h2.title")}</h2>
          <button type="button" onClick={onClose} aria-label={t("h2.close")}
            className="ml-auto inline-flex size-8.5 items-center justify-center rounded-md bg-tray text-fg-2 outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
            <Icon icon={CloseIcon} className="size-4" />
          </button>
        </div>
        <HelpBody key={path} page={page ?? helpPage(path, { decision: present("decide-approve") })} role={role} searchRef={search} onShowMe={setCoach} />
      </section>
      {coach && <Coach key={coach.map((s) => s.anchor).join()} steps={coach} onClose={() => setCoach(null)} />}
    </>,
    document.body,
  );
}
