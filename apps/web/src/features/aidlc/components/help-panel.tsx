"use client";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronDownIcon, CloseIcon, SearchIcon, ShowIcon } from "@starterkit/ui/ui/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@starterkit/ui/ui/tabs";
import { usePathname } from "next/navigation";
import { type ReactNode, type RefObject, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HELP_PANEL_ID, HELP_STATE, HELP_TOGGLE, type HelpState } from "@/lib/shared/help-event";
import { helpPage, helpQuestions, helpSearch, helpSteps, helpWords, opensHelp, type HelpPage, type HelpQuestion, type HelpRole, type ShowMeStep } from "../help-v2";
import { useT } from "../i18n/lang";

/** A Show me anchor that is on the page now (a control the page renders with `data-help`). */
const present = (anchor: string) => typeof document !== "undefined" && !!document.querySelector(`[data-help="${anchor}"]`);

/**
 * Help v2's body (PRD 12 "Help v2", mockup help-v2.html): one search over questions, steps and words; three tabs,
 * Questions first ("On this page" for the open page, then "Often asked"); How it works with the viewer's steps in bold;
 * Words with the plain word first. The panel and the /aidlc/help page both render it. `onShowMe` runs Show me; without
 * it (the page) no Show me is offered, since the controls are on another page.
 */
export function HelpBody({ page, role, onShowMe, searchRef, className }: {
  page: HelpPage | null; role: HelpRole; onShowMe?: (steps: ShowMeStep[]) => void; searchRef?: RefObject<HTMLInputElement | null>; className?: string;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("questions");
  const qs = helpQuestions(t, page);
  const [openKey, setOpenKey] = useState<string | null>(qs.page[0]?.key ?? null);
  const found = q.trim() ? helpSearch(t, page, role, q) : null;
  const showable = (x: HelpQuestion) => (onShowMe ? x.showMe.filter((s) => present(s.anchor)) : []);
  const ask = (x: HelpQuestion, boxed: boolean) => (
    <QuestionRow key={x.key} q={x} boxed={boxed} open={openKey === x.key} onToggle={() => setOpenKey(openKey === x.key ? null : x.key)}
      showMe={showable(x)} onShowMe={onShowMe} />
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
          {found.questions.length + found.steps.length + found.words.length === 0 && <p className="text-body-sm text-fg-2" role="status">{t("h2.noMatch", { q: q.trim() })}</p>}
          {found.questions.length > 0 && <Group label={t("h2.found.questions")}>{found.questions.map((x) => ask(x, false))}</Group>}
          {found.steps.length > 0 && <Group label={t("h2.found.steps")}><Steps steps={found.steps} /></Group>}
          {found.words.length > 0 && <Group label={t("h2.found.words")}><Words words={found.words} /></Group>}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="mt-4 min-h-0 flex-1 gap-4">
          <TabsList>
            <TabsTrigger value="questions">{t("h2.tab.questions")}</TabsTrigger>
            <TabsTrigger value="steps">{t("h2.tab.steps")}</TabsTrigger>
            <TabsTrigger value="words">{t("h2.tab.words")}</TabsTrigger>
          </TabsList>
          <TabsContent value="questions" className="scroll-quiet grid min-h-0 content-start gap-5 overflow-y-auto">
            {page && qs.page.length > 0 && <Group label={t("h2.onPage", { page: t(`h2.page.${page}`) })}><div className="grid gap-2">{qs.page.map((x) => ask(x, true))}</div></Group>}
            <Group label={t("h2.often")}><div className="grid">{qs.often.map((x) => ask(x, false))}</div></Group>
          </TabsContent>
          <TabsContent value="steps" className="scroll-quiet grid min-h-0 content-start gap-3 overflow-y-auto">
            <p className="text-body-sm text-fg-2">{t("h2.stepsLead")}</p>
            <Steps steps={helpSteps(t, role)} />
          </TabsContent>
          <TabsContent value="words" className="scroll-quiet min-h-0 overflow-y-auto">
            <Words words={helpWords(t)} />
          </TabsContent>
        </Tabs>
      )}
      <p className="mt-3 flex justify-between gap-4 border-t border-line pt-3 text-caption text-fg-3">
        <span>{tab === "steps" && !found ? t("h2.yourSteps") : t("h2.pressKey")}</span>
        <span>{t("h2.stuck")}</span>
      </p>
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return <section className="grid gap-2"><h3 className="m-0 text-caption font-normal text-fg-3">{label}</h3>{children}</section>;
}

/** A question that opens in place to its answer; `boxed` (On this page) sits on a tray card, Often asked on lines. */
function QuestionRow({ q, boxed, open, onToggle, showMe, onShowMe }: {
  q: HelpQuestion; boxed: boolean; open: boolean; onToggle: () => void; showMe: ShowMeStep[]; onShowMe?: (steps: ShowMeStep[]) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <div className={cn(boxed ? "rounded-lg bg-tray px-4 py-3" : "border-b border-line last:border-b-0")}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
        className={cn("flex w-full items-center gap-2 rounded-xs text-left text-body text-fg outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", boxed ? "font-semibold" : "py-3")}>
        <span className="min-w-0 flex-1">{q.question}</span>
        <Icon icon={ChevronDownIcon} className={cn("size-4 shrink-0 text-fg-3 transition-transform duration-(--dur-fast)", !open && "-rotate-90")} />
      </button>
      <div id={id} hidden={!open} className={cn(!boxed && "pb-3")}>
        <p className="mt-1.5 text-body-sm text-fg-2">{q.answer}</p>
        {showMe.length > 0 && onShowMe && (
          <button type="button" onClick={() => onShowMe(showMe)}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-xs text-body-sm font-semibold text-fg underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
            <Icon icon={ShowIcon} className="size-4" />{t("h2.showMe")}
          </button>
        )}
      </div>
    </div>
  );
}

/** The eight steps on a line; the viewer's own steps have a filled number and bold "who" (dot plus text, no badge). */
function Steps({ steps }: { steps: ReturnType<typeof helpSteps> }) {
  return (
    <ol className="relative m-0 grid list-none gap-1 p-0">
      <span aria-hidden="true" className="absolute top-4 bottom-4 left-3.5 w-0.5 rounded-full bg-line" />
      {steps.map((s) => (
        <li key={s.key} className="relative flex gap-3.5 py-1.5">
          <span aria-hidden="true" className={cn("z-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full border-3 border-card text-caption font-semibold tabular",
            s.mine ? "bg-action text-action-fg" : "bg-tray text-fg-2")}>{steps.indexOf(s) + 1}</span>
          <div className="min-w-0">
            <p className="m-0 text-body font-semibold text-fg">{s.name}</p>
            <p className="m-0 text-body-sm text-fg-2">{s.text}</p>
            <p className={cn("m-0 mt-0.5 flex items-center gap-1.5 text-caption", s.mine ? "font-semibold text-fg" : "text-fg-3")}>
              <span aria-hidden="true" className={cn("size-1.5 rounded-full", s.mine ? "bg-fg" : "bg-fg-3")} />{s.who}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Words({ words }: { words: ReturnType<typeof helpWords> }) {
  return (
    <dl className="m-0 grid">
      {words.map((w) => (
        <div key={w.key} className="border-b border-line py-3 last:border-b-0">
          <dt className="text-body font-semibold text-fg">{w.word}<span className="ml-2 font-mono text-caption font-normal text-fg-3">{w.tech}</span></dt>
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
 * The Help panel (PRD Help v2; design 18 Dec 2026): a 440 px card over the right of the page, non-modal so the page
 * stays usable and Show me can point at it. Opened by the sidebar's Help item (HELP_TOGGLE), by ? on any page unless
 * typing, and closed by its close button or Esc (Show me first). Focus goes to the search, then back to what opened it.
 */
/** `page` fixes the page Help answers for (the parts preview); else it comes from the path. */
export function HelpPanel({ role, page }: { role: HelpRole; page?: HelpPage }) {
  const t = useT();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [coach, setCoach] = useState<ShowMeStep[] | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const toggle = useCallback((to?: boolean) => {
    setOpen((was) => {
      const now = to ?? !was;
      if (now && !was) opener.current = document.activeElement as HTMLElement | null;
      return now;
    });
    if (to === false) setCoach(null);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.helpReady = "";
    const onToggle = () => { setCoach(null); toggle(); };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (opensHelp({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, tag: el.tagName ?? "", editable: !!el.isContentEditable })) {
        e.preventDefault();
        toggle(true);
      }
    };
    window.addEventListener(HELP_TOGGLE, onToggle);
    window.addEventListener("keydown", onKey);
    return () => { delete root.dataset.helpReady; window.removeEventListener(HELP_TOGGLE, onToggle); window.removeEventListener("keydown", onKey); };
  }, [toggle]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent<HelpState>(HELP_STATE, { detail: { open } }));
    if (open) search.current?.focus();
    else { opener.current?.focus?.(); opener.current = null; }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (coach) setCoach(null); else toggle(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, coach, toggle]);
  // Open only after a press or a key on the client, so the server never renders it and the portal has its body.
  if (!open) return null;
  return createPortal(
    <>
      <section id={HELP_PANEL_ID} role="dialog" aria-modal="false" aria-labelledby={`${HELP_PANEL_ID}-title`} data-slot="help-panel"
        className="help-panel fixed top-4 right-4 bottom-4 z-40 flex w-110 flex-col rounded-xl bg-card px-6 pt-5 pb-4 shadow-overlay">
        <div className="mb-4 flex items-center">
          <h2 id={`${HELP_PANEL_ID}-title`} className="m-0 font-heading text-title-1 text-fg">{t("h2.title")}</h2>
          <button type="button" onClick={() => toggle(false)} aria-label={t("h2.close")}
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
