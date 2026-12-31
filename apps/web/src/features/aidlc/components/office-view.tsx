"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Button } from "@starterkit/ui/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, ExitFullViewIcon, FollowWorkIcon, FullViewIcon, MoreIcon, PauseIcon, PlayIcon, RefreshIcon, WholeOfficeIcon } from "@starterkit/ui/ui/icons";
import { DUR, usePrefersReducedMotion } from "@starterkit/ui/motion";
import { cn } from "@starterkit/ui/lib/cn";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { deskRole, type Network } from "../network";
import { AREAS, type Area, type View } from "../office-area";
import { officeCard, officeDetail, type OfficeDetail } from "../office-card";
import { dashOf, type Dash } from "../office-dash";
import { QUALITIES, arrowTo, escStep, needOf, readQuality, stageText, stageTone, stageWord, writeQuality, type Quality, type StageTone } from "../office-nav";
import { useAidlcHomeData } from "../use-aidlc-home";
import { OFFICE_ROLE, type Corner } from "../office-layout";
import { PLACES, type PlaceState } from "../office-idle";
import { MOOD_CHOICES, moodAt, moodLasts, readMood, writeMood, type MoodChoice } from "../office-mood";
import { OFFICE_WHO, type OfficeDoing, type OfficeScene, type OfficeWho } from "../office-model";
import type { Screens } from "../office-monitor";
import { isDesk, type FolderAt, type FolderTag, type Told } from "../office-story";
import { bubbleOf, type Said } from "../office-walk";
import type { Say } from "../office/crew";
import type { Focus, Office, Pickable } from "../office/office-scene";
import type { WaitingFor } from "../who-words";
import { introDue, introSeen } from "../office-intro";
import { LOAD, NEAR, OfficeLoader, type LoadStep } from "./office-loader";
import { OfficeStill } from "./office-still";

/** What the stage area shows: the scene, or the still picture with why (reduced motion or chosen, no WebGL, a failed load). */
type Mode = "loading" | "scene" | "still" | "noWebgl" | "failed";
type Agent = Exclude<OfficeWho, "owner" | "approver">;
const isPerson = (w: Pickable): w is OfficeWho => (OFFICE_WHO as readonly string[]).includes(w);
const isAgent = (w: OfficeWho): w is Agent => w !== "owner" && w !== "approver";

const DOT: Record<OfficeDoing, string> = { work: "bg-progress-mark", wait: "bg-degraded-mark", idle: "bg-unknown-mark" };
const TONE: Record<StageTone, string> = { work: "bg-progress-mark", wait: "bg-degraded-mark", done: "bg-healthy-mark", off: "bg-unknown-mark" };
/** The speaker's dot in the bubble: an agent's role colour, a person neutral (as the still picture's figures). */
const ROLE_DOT: Record<OfficeWho, string> = {
  owner: "bg-fg-3", approver: "bg-fg-3", planner: "bg-role-sa", architect: "bg-role-arch", designer: "bg-role-ux",
  builder: "bg-role-se", security: "bg-role-sec", qa: "bg-role-qa",
};
/** The folder's label: why the run is paused, the round it was sent back in, or what the QA Engineer found. */
const TAG: Record<FolderTag["tone"], string> = { wait: "bg-degraded-mark", down: "bg-down-mark", ok: "bg-healthy-mark" };
/** The checks' rack and the release lamp, when a line of theirs is shown. */
const CI: Record<OfficeScene["ci"], string> = { off: "bg-unknown-mark", run: "bg-progress-mark", pass: "bg-healthy-mark", fail: "bg-down-mark", untried: "bg-degraded-mark" };
const LAMP: Record<OfficeScene["release"], string> = { off: "bg-unknown-mark", live: "bg-healthy-mark", back: "bg-down-mark", down: "bg-down-mark" };
/** Every bar: 40 px high, the same corners, one flat surface. */
const BAR = "flex h-10 items-center gap-1 rounded-lg bg-card p-1 shadow-overlay";
/** Between the groups of a bar. */
const Divider = () => <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line" />;
/** One line under the title, only for what needs someone or a way back. */
const LINE = "flex min-h-10 items-center gap-2 rounded-lg bg-card py-1 pr-1 pl-3 text-body-sm text-fg shadow-overlay";

/** What the keyboard can reach in the room: people, the other requests' papers, and the areas the camera can go down to. */
type Stop = Exclude<Pickable, "dash">;
const areaOf = (w: Pickable | null): Area | null => (w?.startsWith("area:") ? (w.slice(5) as Area) : null);
const restOf = (v: View): Focus => (v === "auto" || v === "wide" ? { kind: v } : { kind: "area", at: v });

const session = () => window.sessionStorage;
const seconds = (n: number) => new Promise<void>((done) => { setTimeout(done, n * 1000); });
/** Once the browser has drawn what React put on the page. */
const painted = () => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); });
/** The loader: how far the office is, whether it takes long, and whether the clouds have parted. */
const START = { step: 0 as LoadStep, slow: false, gone: false };

let known: boolean | null = null;
function webgl(): boolean {
  // Asked once: each try opens a context, and the browser keeps only so many before it drops the oldest.
  try { known ??= !!document.createElement("canvas").getContext("webgl2"); } catch { known = false; }
  return known;
}

/** The runs the sidebar's entry walks (PRD 0.93, §12.12.5): "Next run", the others by name, and a more urgent one to show. */
export interface OfficeRuns {
  at: number; total: number; next: () => void;
  others: readonly { runId: string; name: string }[]; pick: (runId: string) => void;
  /** Back to the most urgent run; null while the office is on it. */
  auto: (() => void) | null;
  urgent: { name: string; show: () => void } | null;
}

/** The replay of the whole request (§12.12.9): which scene it is at, the next one (none after the last), and the way out. */
export interface OfficeReplay { at: number; total: number; next: (() => void) | null; leave: () => void }
/** How many times as fast as it happens a replay can go. */
const SPEEDS = [1, 2, 4] as const;

/**
 * The 3D office (PRD §12.12), opened only by "View in 3D" (this file reaches the page through next/dynamic, ssr: false,
 * and the scene's three.js only through import() once it mounts). Over the scene, or its still picture, sits the clean
 * navigation (§12.12.7, 1.06, Q49): two 40 px bars (back, the run and its state in one word; "Next run", Full view and the
 * ⋯ menu), one line under the title only when a person is needed or there is a way back to offer, and the card of whoever
 * was chosen. The loader stands over all of it until the first picture is drawn, then parts like clouds; once a session the
 * drone then comes down to the office from over the tower (§12.12.7a). Everything is HTML outside the canvas; screen readers get the stage, the "Now" sentence and who is where, which the
 * still view also shows, since nobody can be pointed at there.
 *
 * Tab reaches the people in the room, the arrow keys go round them, Enter opens the card; "Watch from the desk" takes the camera to
 * their monitors. Esc takes back one thing at a time (`escStep`); in full screen the browser's own Esc does (OfficeLayer).
 * Full view (Q46) hides every layer but the one speech bubble, which belongs to the scene, and "Exit full view".
 */
export default function OfficeView({ scene, narration, said = {}, told = null, status = {}, screens = null, elsewhere = {}, net, costs, run = "", title = "", project = "", cost = { spentUsd: 0 }, waiting = null, wall, runs, pending = false, note, gap, replay, onReplay, escRef, onSeeWork, onOpenDecision, onClose }: {
  scene: OfficeScene; narration: string; said?: Said;
  /** What the run's log tells: who carries its folder, the folder's label, the table's screen (office-story.ts). */
  told?: Told | null;
  /** Each desk's status in words with its counter (network `deskStatus`), for the card and the roster. */
  status?: Partial<Record<OfficeWho, string>>;
  /** What the desks' screens and the checks' console show (office-monitor.ts). */
  screens?: Screens | null;
  /** Who works on another request now, with its name. */
  elsewhere?: Partial<Record<OfficeWho, string>>;
  /** The run's network and what each agent has cost, for the card. */
  net?: Network; costs?: Partial<Record<OfficeWho, number>>;
  /** The run in a few words ("#3 Add a due date"). */
  run?: string;
  /** The request's title, its project and what it has cost (no cap, PRD 1.27), for the bar and the wall screen (§12.12.7a). */
  title?: string; project?: string; cost?: { spentUsd: number };
  /** Who decides now, by name, where the page knows. */
  waiting?: WaitingFor;
  /** The wall screen's own steps, for work that is no request (a security check). */
  wall?: Pick<Dash, "steps" | "step" | "line">;
  runs?: OfficeRuns;
  /** The run on its way: the bar names it, the scene keeps what it shows until it is here. */
  pending?: boolean;
  /** Why the scene is not the run asked for. */
  note?: ReactNode;
  /** Some of the run's events could not be read. */
  gap?: { text: string; retry?: () => void };
  /** The replay under way, or how to start one where the request can be replayed. */
  replay?: OfficeReplay; onReplay?: () => void;
  /** Esc, taken back one step; false when nothing was open and the office may close. */
  escRef?: RefObject<(() => boolean) | null>;
  onSeeWork?: (who: OfficeWho) => void; onOpenDecision?: (who: OfficeWho) => void; onClose: () => void;
}) {
  const t = useT();
  const reduced = usePrefersReducedMotion();
  // The light in the scene goes by the clock or the viewer's choice, never by the app's theme.
  const [choice, setChoice] = useState(() => readMood(() => window.localStorage)), [clocked, setClocked] = useState(() => moodAt(new Date()));
  const mood = choice === "auto" ? clocked : choice, night = mood === "night";
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    // Asked again at each change, and when the page comes back: a laptop that slept has missed it.
    const ask = () => { clearTimeout(id); const now = new Date(); setClocked(moodAt(now)); id = setTimeout(ask, moodLasts(now)); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { clearTimeout(id); document.removeEventListener("visibilitychange", ask); };
  }, []);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null), office = useRef<Office | null>(null);
  const bubbleEl = useRef<HTMLDivElement>(null), tagEl = useRef<HTMLDivElement>(null), folderEl = useRef<HTMLDivElement>(null), tabletEl = useRef<HTMLDivElement>(null);
  /** Whoever says a line while the folder changes hands: it goes before what is said at the table. */
  const [handing, setHanding] = useState<Say | null>(null);
  const talk = bubbleOf(scene, said), speaker = talk?.who ?? null;
  const line = handing && told?.lines[handing.seq], bubble: Spoken | null = line ? { who: handing.who, text: line, key: `say:${handing.seq}` }
    : handing ? null : talk ?? (told?.release ? { who: "release", text: told.release.text, key: `release:${told.release.key}` } : null);
  /** While nobody speaks at the table: the last line said while the folder changed hands, for whoever reads the roster. */
  const handed = told?.story.beats.findLast((b) => b.kind === "carry" && b.line !== null && !!told.lines[b.line]);
  const last = talk ?? (handed?.kind === "carry" ? { who: handed.by, text: told!.lines[handed.line!]! } : null);
  const past = !!replay;
  const latest = useRef<(() => void) | null>(null);
  useEffect(() => {
    latest.current = pending ? null : () => office.current?.show(scene, { run: past ? `${run} replay` : run, speaker, story: told?.story, tag: told?.tag });
    latest.current?.();
  }, [scene, told, speaker, run, past, pending]);
  // The first run is here: from then on another one on its way leaves the office on screen.
  const [begun, setBegun] = useState(!pending);
  if (!begun && !pending) setBegun(true);
  // This view only ever renders in the browser (next/dynamic, ssr: false), so WebGL and the device's choice can be asked once, at the first render.
  const [gl] = useState(webgl);
  const [quality, setQuality] = useState(() => readQuality(() => window.localStorage));
  const [loaded, setLoaded] = useState<"loading" | "scene" | "failed">("loading");
  const flat = reduced || quality === "still", mode: Mode = flat ? "still" : !gl ? "noWebgl" : loaded === "scene" && !begun ? "loading" : loaded;
  const live = mode === "scene", still = mode !== "scene" && mode !== "loading";
  /** Between night and the rest the scene is made anew: its last picture stands meanwhile, then fades. No loader, and the bars stay. */
  const [held, setHeld] = useState<HTMLCanvasElement | null>(null), visible = live || (!!held && mode === "loading");
  const [load, setLoad] = useState(START);
  /** The scene stands, perhaps still under the loader: what its screens say is drawn there, where it holds nothing up. */
  const up = load.step === 3;

  const [hover, setHover] = useState<Pickable | null>(null);
  /** Whoever the keyboard is on in the roster. */
  const [keyed, setKeyed] = useState<Stop | null>(null);
  const [card, setCard] = useState<OfficeWho | null>(null);
  /** Where the camera was sent: the chosen one's desk, the wall screen, behind the Owner walking in, or the drone's way in. */
  const [camera, setCamera] = useState<"desk" | "dash" | "follow" | "intro" | null>(null);
  /** Where the camera rests, and goes back to: following the work, over the whole office, or down in one area. The viewer's choice stays. */
  const [view, setView] = useState<View>("auto");
  const [full, setFull] = useState(false);
  /** Which menu is open: the bar's, or the card's "Send to". */
  const [menu, setMenu] = useState<"more" | "send" | null>(null);
  /** The bar's menu holds only the other requests: a click on their papers opened it. */
  const [listing, setListing] = useState(false);
  /** Which idle agents are at a corner or on a stroll now, and whoever was dragged although they have work: said for a moment. */
  const [away, setAway] = useState<Partial<Record<Agent, Corner | "stroll">>>({});
  const [busy, setBusy] = useState<Agent | null>(null);
  /** What came of the last "Send to", for a screen reader: the walk itself is only seen. */
  const [sentTo, setSentTo] = useState("");
  useEffect(() => {
    if (!busy) return;
    const id = setTimeout(() => setBusy(null), DUR.flash * 1000);
    return () => clearTimeout(id);
  }, [busy]);
  const opener = useRef<HTMLElement | null>(null), fullBtn = useRef<HTMLButtonElement>(null);
  // The wall screen shows Home's numbers for today: the same query and cache entry as Home and the bar.
  const home = useAidlcHomeData();
  const dash = { ...dashOf(t, home.data ?? null, { ...scene, title, project, cost }), ...wall };
  const dashKey = JSON.stringify(dash);

  const look = (v: View) => { setView(v); office.current?.aim(restOf(v)); setCamera(null); };
  const toOffice = () => look(view);
  const resting = useRef(view);
  useEffect(() => { resting.current = view; });
  const refocus = () => {
    const to = opener.current;
    opener.current = null;
    if (to?.isConnected) to.focus();
  };
  const closeCard = () => { if (camera) toOffice(); setCard(null); setSentTo(""); refocus(); };
  const choose = (w: Pickable | null) => {
    if (full || camera === "intro") return;
    const area = areaOf(w);
    // A click beside whoever was chosen closes their card first.
    if (!w || (area && card && !camera)) { if (card && !camera) closeCard(); return; }
    if (w === "pile") { setListing(true); setMenu("more"); return; }
    if (!opener.current) opener.current = document.activeElement as HTMLElement | null;
    if (area) { setCard(null); look(area); return; }
    if (w === "dash") { setCard(null); setCamera("dash"); office.current?.aim({ kind: "dash" }); return; }
    if (w !== card && camera) toOffice();
    setCard(w as OfficeWho);
  };
  const watch = (w: Agent) => { setCamera("desk"); office.current?.aim({ kind: "desk", who: w }); };
  const leaveFull = () => { setFull(false); requestAnimationFrame(() => fullBtn.current?.focus()); };
  // The replay (§12.12.9): it starts with the Owner bringing the request in, and goes on by itself once a scene is played.
  const [paused, setPaused] = useState(false), [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const opening = replay?.at === 1, rest = useRef<(() => void) | null>(null);
  useEffect(() => { rest.current = replay?.next ?? null; });
  useEffect(() => { if (live) office.current?.tour(past); }, [live, past]);
  useEffect(() => { if (live) office.current?.pace(!past ? 1 : paused ? 0 : speed); }, [live, past, paused, speed]);
  useEffect(() => { if (live && opening) office.current?.replay(); }, [live, opening]);
  /** Another run on screen: nothing of the one before stays open. */
  const change = (go: () => void) => { toOffice(); setCard(null); go(); };
  const leaveReplay = () => { change(replay!.leave); root?.parentElement?.focus(); };
  const back = (): boolean => {
    // Whoever is held up goes back first.
    if (office.current?.letGo()) return true;
    // Under the loader there is nothing to take back yet: Esc leaves.
    const step = escStep({ menu: menu !== null, full, camera: camera !== null && (camera !== "intro" || load.gone), card: card !== null, area: live && view !== "auto" && view !== "wide" });
    if (step === "menu") setMenu(null);
    else if (step === "full") leaveFull();
    else if (step === "camera") { const from = camera; toOffice(); if (from !== "desk") refocus(); }
    else if (step === "card") closeCard();
    else if (step === "area") { look("wide"); refocus(); }
    else if (replay) { leaveReplay(); return true; }
    return step !== "leave";
  };
  useEffect(() => { if (!escRef) return; escRef.current = back; return () => { escRef.current = null; }; });
  const pick = useRef(choose), drags = useRef(!full);
  useEffect(() => { pick.current = choose; drags.current = !full; });

  /** "Replay intro": the office opens anew, from its clouds to the drone's landing, whether the intro was due or not. */
  const [opened, setOpened] = useState(0), again = useRef(false);
  const replayIntro = () => { again.current = true; setCard(null); setView("auto"); setOpened((n) => n + 1); root?.parentElement?.focus(); };
  const firstQuality = useRef(quality);
  useEffect(() => { firstQuality.current = quality; office.current?.quality(quality); }, [quality]);
  const moodNow = useRef(mood);
  // Before the effect below lets the old scene go: it tells a change of the light from every other end.
  useLayoutEffect(() => { moodNow.current = mood; });
  useEffect(() => { office.current?.mood(mood); }, [mood]);
  const standing = useRef(false);
  useEffect(() => {
    if (flat || !gl) return;
    let on = true;
    const swap = standing.current;
    standing.current = false;
    const shown = performance.now(), late = setTimeout(() => setLoad((l) => ({ ...l, slow: true })), LOAD.slow * 1000);
    const at = (step: LoadStep) => setLoad((l) => ({ ...l, step }));
    const build = async () => {
      const [m] = await Promise.all([import("../office/office-scene"), seconds(swap ? 0 : LOAD.logo)]);
      if (!on) return;
      at(1);
      await painted();
      if (!on || !host.current) return;
      // The office comes back as it stood: no drone for a change of the light.
      const intro = !swap && (again.current || introDue(session));
      const made = await m.createOffice(host.current, {
        mood: moodNow.current, quality: firstQuality.current, intro, closed: () => !on,
        onHover: setHover,
        onPick: (who) => pick.current(who),
        onFollowStart: () => { setCard(null); setCamera("follow"); },
        onFollowEnd: () => setCamera(null),
        onRest: () => rest.current?.(),
        onSay: setHanding,
        onAway: (who, place) => setAway((a) => ({ ...a, [who]: place ?? undefined })),
        onBusy: setBusy,
        mayDrag: () => drags.current,
      });
      if (!made) return;
      office.current = made;
      // Chosen while it was being made.
      made.quality(firstQuality.current);
      made.mood(moodNow.current);
      if (intro) setCamera("intro");
      else if (resting.current !== "auto") made.aim(restOf(resting.current));
      latest.current?.();
      at(2);
      await made.ready;
      if (!on) return;
      at(3);
      if (!swap) await seconds(Math.max(0, LOAD.least - (performance.now() - shown) / 1000) + LOAD.last);
      if (on) setLoaded("scene");
    };
    build().catch(() => { if (on) { setHeld(null); setLoaded("failed"); } });
    // Night fell or ended: the scene is built again, so nothing counts as on screen until the new one is, and whatever hangs on `live` is handed to it.
    return () => {
      on = false; clearTimeout(late);
      const last = (moodNow.current === "night") !== night ? office.current?.still() ?? null : null;
      standing.current = !!last;
      office.current?.dispose(); office.current = null; setHeld(last); setLoaded("loading"); setLoad(last ? { ...START, gone: true } : START);
      setCamera(null); setHanding(null); setAway({});
    };
  }, [flat, gl, night, opened]);
  const parted = () => {
    setLoad((l) => ({ ...l, gone: true }));
    if (camera !== "intro") return;
    office.current?.fly();
    introSeen(session);
    again.current = false;
  };
  // "Skip intro" goes away with the intro: whoever was on it stays in the office, so Esc still reaches it.
  useEffect(() => {
    if (camera !== "intro") return;
    return () => { if (document.activeElement === document.body) root?.parentElement?.focus(); };
  }, [camera, root]);

  // Draw the wall screen once the scene is up, and again whenever its words change.
  const dashRef = useRef(dash);
  useEffect(() => { dashRef.current = dash; });
  useEffect(() => { if (up) office.current?.dash(dashRef.current); }, [up, dashKey]);

  const piled = runs?.others.length ?? 0;
  useEffect(() => { if (up) office.current?.pile(piled); }, [up, piled]);
  useEffect(() => { if (up && screens && !pending) office.current?.screens(screens); }, [up, screens, pending]);
  // The bubble's box exists only once the scene is on screen: hand it to the scene then.
  useEffect(() => { if (live) { office.current?.follow(bubbleEl.current); office.current?.pin(folderEl.current, "folder"); office.current?.pin(tabletEl.current, "tablet"); } }, [live]);

  /** Whom the card can send to a corner: an agent this run has nothing for. Work takes the open menu away with it. */
  const idle = live && !full && camera !== "dash" && card && isAgent(card) && scene.who[card].place === "desk" && scene.who[card].doing === "idle" ? card : null;
  if (menu === "send" && !idle) setMenu(null);
  /** What they do on the run, in the network's words; away from the desk, where they are taking a break. */
  const statusOf = (w: OfficeWho) => { const at = isAgent(w) ? away[w] : undefined; return at ? t(at === "stroll" ? "office.stroll" : "office.break", { place: at === "stroll" ? "" : t(`office.spot.${at}`).toLowerCase() }) : status[w]; };
  const others = runs?.others ?? [];
  const present = OFFICE_WHO.filter((w) => scene.who[w].place !== "out");
  // An area's name only from above, and not beside an open card, which a click on the floor closes.
  const under = areaOf(hover) && (card || areaOf(hover) === view) ? null : hover;
  const named: Pickable | null = live && !full && !camera ? busy ?? keyed ?? under : null, namedArea = areaOf(named);
  useEffect(() => { office.current?.tag(tagEl.current, named); }, [named]);
  const [stop, setStop] = useState<Stop | null>(null);
  /** The keyboard's stops: everyone in the room, the other requests' papers on the table, then the areas the camera can go down to. */
  const stops: Stop[] = [...present, ...(others.length ? ["pile" as const] : []), ...(live ? AREAS.map((a) => `area:${a}` as const) : [])];
  const at = stop && stops.includes(stop) ? stop : present[0]!;

  const why = mode === "still" ? t(reduced ? "office.still" : "office.stillChosen") : mode === "noWebgl" ? t("office.noWebgl") : mode === "failed" ? t("office.failed") : null;
  const need = needOf(t, scene, waiting), tone = stageTone(scene);
  const opens = !visible && mode === "loading" || pending, canReplay = live && !replay && scene.who.owner.place === "table";
  const hidden = full && "invisible", cameraWord = t(view === "auto" ? "office.camera.wide" : "office.camera.follow");
  /** Quality can be chosen wherever a scene could be drawn: over the still picture too, or nobody could leave it. */
  const tunable = !reduced && gl && loaded !== "failed";
  const items = tunable || !!onReplay || others.length > 0 || !!runs?.auto;
  const otherItems = runs && others.map((r) => <DropdownMenuItem key={r.runId} onSelect={() => change(() => runs.pick(r.runId))}><span className="truncate">{r.name}</span></DropdownMenuItem>);
  const otherWords = t(others.length === 1 ? "office.otherRun" : "office.otherRuns", { n: others.length });
  return (
    <section ref={setRoot} data-slot="office" data-mode={mode} data-full={full || undefined} aria-labelledby="office-stage" className="relative size-full overflow-hidden bg-tray">
      <div className="sr-only">
        <h3 id="office-stage">{stageText(t, scene)}</h3>
        <p aria-live="polite">{t("net.now")} · {narration}</p>
        <p aria-live="polite" data-slot="office-handing">{line ? `${nameOf(t, handing.who)} · ${line}` : ""}</p>
      </div>
      <p role="status" className="sr-only">{full ? t("office.full.on") : sentTo || (!live || view === "auto" ? "" : view === "wide" ? t("office.camera.on") : t(`office.area.${view}`))}</p>

      <div className={cn("absolute top-5 left-5 z-10 grid max-w-1/2 justify-items-start gap-2", load.slow && !live && "z-30", hidden)}>
        <div data-slot="office-title" className={cn(BAR, "max-w-full pr-3")}>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} data-slot="office-close" aria-label={t("office.close")} title={t("office.close")}><Icon icon={ArrowLeftIcon} /></Button>
          <Divider />
          <span aria-hidden="true" className={cn("ml-2 size-2 shrink-0 rounded-full", TONE[tone])} />
          <span className="min-w-0 truncate text-label text-fg" title={run || undefined}>{title || t(scene.stage === "rest" && !opens ? "office.noRun" : "office.title")}</span>
          <span className="shrink-0 text-body-sm text-fg-3">{opens ? t("office.loading") : stageWord(t, scene)}</span>
        </div>
        {live && camera === "follow" ? (
          <div data-slot="office-following" className={LINE}>{t("office.following")}<Button type="button" size="sm" variant="secondary" onClick={toOffice}>{t("office.skip")}</Button></div>
        ) : live && camera === "dash" ? (
          <div data-slot="office-dash-back" className={LINE}>{t("office.dash.title")}<BackButton onBack={back} label={t("office.back")} /></div>
        ) : need && !opens && !replay ? (
          <div data-slot="office-need" className={LINE}>
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-degraded-mark" />
            <span className={onOpenDecision ? undefined : "pr-2"}>{need}</span>
            {onOpenDecision && <Button type="button" size="sm" onClick={() => onOpenDecision(scene.turn!)}>{t("office.openDecision")}</Button>}
          </div>
        ) : null}
        {live && !camera && view !== "auto" && view !== "wide" && (
          <div data-slot="office-area" className={LINE}>{t(`office.area.${view}`)}<BackButton key={view} onBack={() => { look("wide"); refocus(); }} label={t("office.area.back")} /></div>
        )}
        {runs?.urgent && (
          <div role="status" data-slot="office-urgent" className={LINE}>
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-degraded-mark" />{t("office.urgent", { run: runs.urgent.name })}
            <Button type="button" size="sm" variant="secondary" onClick={() => change(runs.urgent!.show)}>{t("office.showIt")}</Button>
          </div>
        )}
        {(note ?? why) && <p data-slot="office-note" className={cn(LINE, "m-0 pr-3 text-fg-2")}>{note ?? why}</p>}
        {gap && !opens && (
          <div role="alert" data-slot="office-gap" className={LINE}><span className={gap.retry ? undefined : "pr-2"}>{gap.text}</span>
            {gap.retry && <Button type="button" size="sm" variant="secondary" onClick={gap.retry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>}
          </div>
        )}
      </div>

      {(items || (runs && runs.total > 1)) && (
        <div data-slot="office-tools" className={cn(BAR, "absolute top-5 right-5 z-10", hidden)}>
          {runs && runs.total > 1 && <>
            <Button type="button" variant="ghost" onClick={() => change(runs.next)} data-slot="office-next-run">
              {t("office.nextRun")}<span className="font-normal text-fg-3">{t("office.runOf", { n: runs.at, total: runs.total })}</span><Icon icon={ChevronRightIcon} />
            </Button>
            {items && <Divider />}
          </>}
          {visible && <Button type="button" variant="ghost" size="icon" onClick={() => look(view === "auto" ? "wide" : "auto")} data-slot="office-camera" aria-label={cameraWord} title={cameraWord}><Icon icon={view === "auto" ? WholeOfficeIcon : FollowWorkIcon} /></Button>}
          {visible && load.gone && camera !== "intro" && !replay && <Button type="button" variant="ghost" size="icon" onClick={replayIntro} data-slot="office-intro-again" aria-label={t("office.intro.again")} title={t("office.intro.again")}><Icon icon={RefreshIcon} /></Button>}
          {visible && <Button ref={fullBtn} type="button" variant="ghost" size="icon" onClick={() => setFull(true)} data-slot="office-full" aria-label={t("office.full")} title={t("office.full")}><Icon icon={FullViewIcon} /></Button>}
          {items && (
            <DropdownMenu open={menu === "more"} onOpenChange={(on) => { if (on) setListing(false); setMenu(on ? "more" : null); }}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" data-slot="office-more" aria-label={t("office.more")} title={t("office.more")}><Icon icon={MoreIcon} /></Button>
              </DropdownMenuTrigger>
              {/* Inside the office: a full-screen element shows nothing that sits in <body>. */}
              {listing && others.length > 0 ? <DropdownMenuContent container={root} align="end" data-slot="office-others" className="max-h-80 max-w-80 scroll-quiet overflow-y-auto">{otherItems}</DropdownMenuContent> : <DropdownMenuContent container={root} align="end" className="w-56">
                {canReplay && <DropdownMenuItem onSelect={() => office.current?.replay()}><Icon icon={RefreshIcon} />{t("office.replay")}</DropdownMenuItem>}
                {onReplay && <DropdownMenuItem onSelect={() => { setPaused(false); setSpeed(1); change(onReplay); look("auto"); }}>{t("office.film.start")}</DropdownMenuItem>}
                {tunable && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>{t("office.quality")}<span className="text-fg-3">{t(`office.quality.${quality}`)}</span></DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      <DropdownMenuRadioGroup value={quality} onValueChange={(q) => { setQuality(q as Quality); writeQuality(() => window.localStorage, q as Quality); }}>
                        {QUALITIES.map((q) => <DropdownMenuRadioItem key={q} value={q}>{t(`office.quality.${q}`)}</DropdownMenuRadioItem>)}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {tunable && quality !== "still" && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger data-slot="office-mood">{t("office.mood")}<span className="text-fg-3">{t(`office.mood.${choice}`)}</span></DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      <DropdownMenuRadioGroup value={choice} onValueChange={(m) => { setChoice(m as MoodChoice); writeMood(() => window.localStorage, m as MoodChoice); }}>
                        {MOOD_CHOICES.map((m) => <DropdownMenuRadioItem key={m} value={m}>{t(`office.mood.${m}`)}</DropdownMenuRadioItem>)}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {runs && others.length > 0 && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>{otherWords}</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="max-h-80 max-w-80 scroll-quiet overflow-y-auto">
                      {otherItems}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {runs?.auto && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => change(runs.auto!)}>{t("office.backAuto")}</DropdownMenuItem></>}
              </DropdownMenuContent>}
            </DropdownMenu>
          )}
        </div>
      )}
      {full && (
        <div className={cn(BAR, "absolute top-5 right-5 z-10")}>
          <BackButton onBack={leaveFull} label={t("office.full.exit")} icon={<Icon icon={ExitFullViewIcon} />} slot="office-full-exit" />
        </div>
      )}

      <div ref={host} data-slot="office-canvas" aria-hidden="true" className={cn("absolute inset-0", still && "hidden", mode === "loading" && "invisible", live && !load.gone && NEAR)} />
      {held && !still && (
        <div data-slot="office-held" aria-hidden="true" ref={(el) => el?.replaceChildren(held)} onTransitionEnd={() => setHeld(null)}
          className={cn("pointer-events-none absolute inset-0 transition-opacity duration-(--dur-tween) ease-(--ease-out) *:size-full", live && "opacity-0")} />
      )}
      {!still && !load.gone && <OfficeLoader step={load.step} slow={load.slow} leaving={live} onGone={parted} />}
      {replay && !opens && (
        <div role="group" aria-label={t("office.film.start")} data-slot="office-replay" className={cn(BAR, "absolute bottom-5 left-1/2 z-10 w-max -translate-x-1/2 pl-3", hidden)}>
          <span className="max-w-md truncate text-label text-fg" title={narration}>{narration}</span>
          <span className="mr-2 shrink-0 text-body-sm text-fg-3">{t("office.runOf", { n: replay.at, total: replay.total })}</span>
          <Divider />
          {live && <>
            <Button type="button" variant="ghost" size="icon" onClick={() => setPaused(!paused)} data-slot="office-replay-pause" aria-label={t(paused ? "office.film.play" : "office.film.pause")} title={t(paused ? "office.film.play" : "office.film.pause")}><Icon icon={paused ? PlayIcon : PauseIcon} /></Button>
            <Button type="button" variant="ghost" className="tabular-nums" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)} data-slot="office-replay-speed" aria-label={t("office.film.speed", { n: speed })} title={t("office.film.speed", { n: speed })}>{speed}×</Button>
          </>}
          {replay.next && <Button type="button" variant="ghost" onClick={(e) => {
            // The last scene has no next one: the keyboard goes on to the way out.
            if (replay.at + 1 === replay.total) e.currentTarget.parentElement?.querySelector<HTMLElement>('[data-slot="office-replay-leave"]')?.focus();
            office.current?.settle(); setPaused(false); replay.next!();
          }} data-slot="office-replay-next">{t("office.film.next")}<Icon icon={ChevronRightIcon} /></Button>}
          {(live || replay.next) && <Divider />}
          <Button type="button" variant="ghost" size="icon" onClick={leaveReplay} data-slot="office-replay-leave" aria-label={t("office.film.leave")} title={t("office.film.leave")}><Icon icon={CloseIcon} /></Button>
        </div>
      )}
      {live && load.gone && camera === "intro" && !full && (
        <Button type="button" variant="secondary" onClick={toOffice} data-slot="office-intro-skip" className="absolute right-5 bottom-5 z-10 animate-fade">{t("office.intro.skip")}</Button>
      )}
      {live && (
        <div ref={bubbleEl} data-slot="office-bubble" data-who={bubble?.who} aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 pb-2">
          {bubble && !camera && <SpeechBubble key={bubble.key} dot={dotOf(bubble.who, scene)} name={nameOf(t, bubble.who)} text={bubble.text} />}
        </div>
      )}
      {live && (
        <div ref={tabletEl} data-slot="office-tablet" aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 pb-1">
          {told?.table && !camera && view !== "wide" && !full && (
            <div className="grid max-w-64 gap-0.5 rounded-md bg-card px-3 py-2 shadow-overlay"><span className="text-label text-fg">{told.table.title}</span><span className="line-clamp-4 text-body-sm text-fg-2">{told.table.text}</span></div>
          )}
        </div>
      )}
      {live && (
        <div ref={folderEl} data-slot="office-folder" aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 pb-1">
          {told?.tag && !camera && !full && !handing && (
            <span className="flex max-w-64 items-center gap-1.5 rounded-md bg-card px-2.5 py-1.5 text-label text-fg shadow-overlay"><span className={cn("size-2 shrink-0 rounded-full", TAG[told.tag.tone])} />{told.tag.text}</span>
          )}
        </div>
      )}
      {live && (
        <div ref={tagEl} data-slot="office-hover" aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 pb-2">
          {named && (
            <span className={cn("flex items-center gap-1.5 rounded-md bg-card px-2.5 py-1.5 text-label whitespace-nowrap text-fg shadow-overlay", keyed === named && "outline-2 outline-primary")}>
              {isPerson(named) && <span className={cn("size-2 shrink-0 rounded-full", ROLE_DOT[named])} />}
              {namedArea ? t(`office.area.${namedArea}`) : named === "pile" ? otherWords : isPerson(named) ? deskRole(t, { role: OFFICE_ROLE[named] }) : t("office.dash.hover")}
              {busy === named && <span className="font-normal text-fg-3">{t("office.busy")}</span>}
            </span>
          )}
        </div>
      )}
      {still && (
        <div className="absolute inset-0 grid place-items-center py-24 pr-88 pl-16">
          <OfficeStill scene={scene} folder={told?.story.folder?.at} others={others.length} />
        </div>
      )}

      {/* Who is where: for screen readers and the keyboard; in view only over the still picture, where nobody can be pointed at. */}
      <div role="toolbar" aria-orientation="vertical" aria-label={t("office.roster")} data-slot="office-roster"
        className={cn(still ? "scroll-quiet absolute top-20 right-5 bottom-5 z-10 grid h-fit max-h-full w-72 content-start gap-1.5 overflow-y-auto rounded-lg bg-card p-3 shadow-overlay" : "sr-only", full && "invisible")}
        onKeyDown={(e) => {
          const to = arrowTo(stops, at, e.key);
          if (!to) return;
          e.preventDefault();
          e.currentTarget.querySelector<HTMLElement>(`[data-who="${to}"]`)?.focus();
        }}>
        {present.map((w) => {
          const c = officeCard(t, scene, w, { status: statusOf(w), run, elsewhere: elsewhere[w] });
          return (
            <button key={w} type="button" data-who={w} tabIndex={w === at ? 0 : -1} aria-label={t("office.inspect", { who: c.title })} aria-describedby={`office-who-${w}`} aria-pressed={card === w}
              className={cn("-mx-1.5 grid rounded-sm px-1.5 py-0.5 text-left text-body-sm hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", card === w && "bg-tray")}
              onFocus={() => { setStop(w); setKeyed(w); }} onBlur={() => setKeyed(null)} onClick={() => choose(w)}>
              <span className="flex items-center gap-2 text-fg"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[scene.who[w].doing])} />{c.title}</span>
              <span id={`office-who-${w}`} className="pl-4 text-caption text-fg-3">{c.lines.join(" · ")}</span>
            </button>
          );
        })}
        {told?.table && <p className="m-0 text-body-sm text-fg" data-slot="office-table-words"><span className="font-medium">{told.table.title}</span> · {told.table.text}</p>}
        {told?.story.folder && <p className="m-0 text-body-sm text-fg-2" data-slot="office-folder-text">{folderPlace(t, told.story.folder.at)}{told.tag && ` · ${told.tag.text}`}</p>}
        {last && <p className="m-0 text-body-sm text-fg" data-slot="office-said"><span className="text-fg-3">{t("office.said")}</span> · {nameOf(t, last.who)} · {last.text}</p>}
        {others.length > 0 && (
          <button type="button" data-who="pile" data-slot="office-others-text" tabIndex={at === "pile" ? 0 : -1} aria-haspopup="menu"
            className="-mx-1.5 rounded-sm px-1.5 py-0.5 text-left text-body-sm text-fg-2 hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary"
            onFocus={() => { setStop("pile"); setKeyed("pile"); }} onBlur={() => setKeyed(null)} onClick={() => choose("pile")}>{otherWords}</button>
        )}
        {live && AREAS.map((a) => (
          <button key={a} type="button" data-who={`area:${a}`} tabIndex={at === `area:${a}` ? 0 : -1} aria-pressed={view === a}
            onFocus={() => { setStop(`area:${a}`); setKeyed(`area:${a}`); }} onBlur={() => setKeyed(null)} onClick={() => choose(`area:${a}`)}>{t("office.area.see", { area: t(`office.area.${a}`) })}</button>
        ))}
        <p className="m-0 text-body-sm text-fg-2" data-slot="office-ci-text">{t(`office.ci.${scene.ci}`)}</p>
        {told?.release && <p className="m-0 text-body-sm text-fg-2" data-slot="office-release-text">{t("office.release")} · {told.release.text}</p>}
      </div>

      {card && !full && camera !== "dash" && (
        <WhoCard key={card} who={card} detail={officeDetail(t, scene, card, { status: statusOf(card), net, now: narration, cost: costs?.[card], elsewhere: elsewhere[card] })} onClose={closeCard}
          watching={camera === "desk"} onWatch={live && isAgent(card) && scene.who[card].place === "desk" && !away[card] ? () => (camera === "desk" ? toOffice() : watch(card)) : undefined}
          send={idle ? {
            root, open: menu === "send", onOpen: (on) => setMenu(on ? "send" : null), away: away[idle] ?? null,
            places: () => office.current?.places(idle) ?? null, to: (place) => {
              const went = office.current?.send(idle, place);
              if (!went) setBusy(idle);
              setSentTo(`${nameOf(t, idle)}: ${!went ? t("office.busy") : place ? t("office.break", { place: t(`office.spot.${place}`).toLowerCase() }) : t("office.spot.desk")}`);
            },
          } : undefined}
          onSeeWork={onSeeWork ? () => onSeeWork(card) : undefined}
          onOpenDecision={scene.turn === card && onOpenDecision ? () => onOpenDecision(card) : undefined} />
      )}
    </section>
  );
}

/** Whoever a bubble belongs to: someone in the room, the checks' rack or the release lamp. */
type Speaker = OfficeWho | "rack" | "release";
interface Spoken { who: Speaker; text: string; key: string }
const nameOf = (t: T, who: Speaker): string => who === "rack" ? t("net.role.CI") : who === "release" ? t("office.release") : deskRole(t, { role: OFFICE_ROLE[who] });
const dotOf = (who: Speaker, scene: OfficeScene): string => who === "rack" ? CI[scene.ci] : who === "release" ? LAMP[scene.release] : ROLE_DOT[who];
const folderPlace = (t: T, at: FolderAt): string => isDesk(at) ? t("office.folder.desk", { who: deskRole(t, { role: OFFICE_ROLE[at] }) }) : t(`office.folder.${at}`);

/** The bubble over a speaker's head: their role with its dot, then the line, typed one word after another (CSS only). */
function SpeechBubble({ dot, name, text }: { dot: string; name: string; text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <div className="grid max-w-64 gap-0.5 rounded-md border border-line bg-card px-3 py-2 shadow-overlay">
      <span className="flex items-center gap-1.5 text-caption text-fg-2"><span className={cn("size-2 shrink-0 rounded-full", dot)} />{name}</span>
      <span className="typed-text text-body-sm text-fg">
        {words.map((w, i) => <Fragment key={i}>{i > 0 && " "}<span data-word style={{ "--i": i } as CSSProperties}>{w}</span></Fragment>)}
      </span>
    </div>
  );
}

/** The card of whoever was chosen (§12.12.7, 1.06), bottom left: who, what they do, whose work reached them and who gets theirs, the cost, and the two ways on. */
function WhoCard({ who, detail: d, watching, send, onClose, onWatch, onSeeWork, onOpenDecision }: {
  who: OfficeWho; detail: OfficeDetail; watching: boolean; send?: SendTo; onClose: () => void; onWatch?: () => void; onSeeWork?: () => void; onOpenDecision?: () => void;
}) {
  const t = useT();
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { close.current?.focus(); }, []);
  return (
    <div role="region" aria-labelledby="office-card-title" data-slot="office-card" data-who={who} className="absolute bottom-5 left-5 z-10 grid w-80 animate-fade gap-2 rounded-lg bg-card p-4 shadow-overlay">
      <div className="flex items-center justify-between gap-2">
        <h4 id="office-card-title" className="m-0 text-title-3 text-fg">{d.title}</h4>
        <Button ref={close} type="button" size="icon-sm" variant="ghost" onClick={onClose} aria-label={t("office.close.card")} title={t("office.close.card")}><Icon icon={CloseIcon} /></Button>
      </div>
      <p className="m-0 flex items-center gap-1.5 text-body-sm text-fg-2"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[d.tone])} />{d.status}</p>
      <p className="m-0 text-body-sm text-fg-2">{d.doing}</p>
      {d.rows.length > 0 && (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md bg-tray px-3 py-2 text-body-sm">
          {d.rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-fg-3">{k}</dt><dd className="m-0 text-fg">{v}</dd></div>)}
        </dl>
      )}
      {(onOpenDecision || onWatch || send || (d.work && onSeeWork)) && (
        <div className="mt-1 flex flex-wrap gap-2">
          {onOpenDecision && <Button type="button" onClick={onOpenDecision}>{t("office.openDecision")}</Button>}
          {onWatch && <Button type="button" onClick={onWatch} data-slot="office-watch">{t(watching ? "office.back" : "office.watch")}</Button>}
          {send && !watching && <SendMenu {...send} />}
          {d.work && onSeeWork && <Button type="button" variant="secondary" onClick={onSeeWork}>{t("net.panel.seeWork")}<Icon icon={ArrowRightIcon} /></Button>}
        </div>
      )}
    </div>
  );
}

interface SendTo {
  root: HTMLElement | null; open: boolean; onOpen: (on: boolean) => void;
  /** The corner or stroll they are at or on the way to: "Back to their desk" is one of the ways then. */
  away: Corner | "stroll" | null;
  /** Which corners are free, asked as the menu opens; null: they have work after all. */
  places: () => Record<Corner, PlaceState> | null;
  to: (place: Corner | null) => void;
}
/**
 * The same as dragging them there, and the only way without a mouse (§12.12.7a). A place that is taken stays in the arrow
 * keys' round, so its reason is read out; choosing it does nothing.
 */
function SendMenu({ root, open, onOpen, away, places, to }: SendTo) {
  const t = useT();
  const [at, setAt] = useState<Record<Corner, PlaceState> | null>(null);
  return (
    <DropdownMenu open={open} onOpenChange={(on) => { if (on) setAt(places()); onOpen(on); }}>
      <DropdownMenuTrigger asChild><Button type="button" variant="secondary" data-slot="office-send">{t("office.send")}<Icon icon={ChevronDownIcon} /></Button></DropdownMenuTrigger>
      <DropdownMenuContent container={root} align="start" side="top" className="w-56">
        {PLACES.map((p) => {
          const why = !at ? t("office.busy") : p === away ? t("office.spot.here") : at[p] === "open" ? null : t(`office.spot.${at[p]}`);
          return <DropdownMenuItem key={p} aria-disabled={!!why || undefined} className={why ? "text-fg-3" : undefined} onSelect={(e) => { if (why) e.preventDefault(); else to(p); }}>{t(`office.spot.${p}`)}{why && <span className="ml-auto text-fg-3">{why}</span>}</DropdownMenuItem>;
        })}
        {away && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => to(null)}>{t("office.spot.desk")}</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The one way back from where the camera or the view went, focused so Enter or Esc returns. */
function BackButton({ onBack, label, icon, slot }: { onBack: () => void; label: string; icon?: ReactNode; slot?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return <Button ref={ref} type="button" size={icon ? "default" : "sm"} variant={icon ? "ghost" : "secondary"} onClick={onBack} data-slot={slot}>{icon}{label}</Button>;
}
