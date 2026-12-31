import type { Example } from "./example";
import type { Training } from "./list";
import { checkPath, projectPath, runPath, type Mark, TRAINEE_NAME, type TrainingServer } from "./server";

/**
 * What each step of a training points at and how it knows it is done. `press` and `fill`: only that control can be used;
 * `read`: the person goes on by the note's button; `wait`: the example's AI is at work. The words are in words.ts, one
 * pair per step in this order (training.test.ts holds the two together).
 */
export interface Step {
  kind: "press" | "fill" | "read" | "wait";
  /** The control or the part of the page it is about; null while it isn't there yet. */
  at(): HTMLElement | null;
  /** What takes the keyboard, when that is not the control the ring is round. */
  keys?(): HTMLElement | null;
  /** The control lies over the page (an open list): what the ring shows of the page behind it can't be pressed. */
  over?(): boolean;
  /** The step is over by itself; a `read` and a `fill` step is over when the person says so. */
  done?(c: { path: string; server: TrainingServer }): boolean;
  /** What "Fill in the example" writes, and how long it has to be. */
  fill?: { text(x: Example): string; min: number };
  /** The training can go on from here: what already happened, and the page it is on. */
  from?: { mark: Mark; path: string };
}

const one = (s: string) => document.querySelector<HTMLElement>(s);
const DIALOG = '[data-slot="dialog-content"]';
const inDialog = (s: string) => one(`${DIALOG} ${s}`);
const submit = () => inDialog('button[type="submit"]');
/** A field with its frame and its counter, so the ring goes round all of it. */
const box = (el: HTMLElement | null) => el?.closest<HTMLElement>('[data-slot="textarea-kit"]') ?? el;
const menu = (href: string) => () => one(`nav a[href="${href}"]`);
const approve = () => one('[data-help="decide-approve"]');
/** The card of who works now and what is being typed. */
const working = () => one('[data-slot="now-card"]')?.parentElement?.parentElement ?? null;
/** The way to a tab of the project, and whether it is the open one. */
const tab = (t: string) => () => one(`main a[href="${tabPath(t)}"]`);
const onTab = (t: string) => !!one(`main a[href="${tabPath(t)}"][aria-current="page"]`);
const tabPath = (t: string) => `${projectPath}?tab=${t}`;
const card = (el: HTMLElement | null) => el?.closest<HTMLElement>("section") ?? el;
/** The member who was added: the only row that isn't the person's own. */
const suggested = () => one('[data-slot="parts-suggestion"]');
const added = () => [...document.querySelectorAll<HTMLElement>("main table tbody tr")].find((r) => r.querySelector("button") && !r.textContent?.includes(TRAINEE_NAME)) ?? null;
const person = () => inDialog("#aidlc-add-person");
/** The open list of people, once their names are in. */
const names = () => inDialog('[role="listbox"]:not([hidden]) [role="option"]')?.closest<HTMLElement>("ul") ?? null;
const memberRole = () => inDialog('input[value="aidlc_member"]') as HTMLInputElement | null;
const HOME = "/aidlc", PLANS = "/aidlc/plans", CHECKS = "/aidlc/security", PROJECTS = "/aidlc/projects";
const MIN = 20;

/** Three trainings begin the same way: the project is opened from the menu, then one of its tabs. */
const toTab = (t: string): readonly Step[] => [
  { kind: "press", at: menu(PROJECTS), done: (c) => c.path === PROJECTS, from: { mark: "start", path: HOME } },
  { kind: "press", at: () => one(`main table a[href="${projectPath}"]`), done: (c) => c.path === projectPath, from: { mark: "start", path: PROJECTS } },
  { kind: "press", at: tab(t), done: () => onTab(t), from: { mark: "start", path: projectPath } },
];

export const STEPS: Record<Training, readonly Step[]> = {
  request: [
    { kind: "press", at: () => one('[data-help="new-request"]'), done: () => !!inDialog("textarea"), from: { mark: "start", path: HOME } },
    { kind: "fill", at: () => box(inDialog("textarea")), fill: { text: (x) => x.request, min: MIN } },
    { kind: "press", at: submit, done: () => !!one('[data-slot="request-who"]') },
    { kind: "read", at: () => one('[data-slot="request-who"]')?.closest("dl") ?? null },
    { kind: "press", at: submit, done: (c) => c.path === runPath(1) },
    { kind: "wait", at: working, done: (c) => c.server.stage() === "g1" && !!approve(), from: { mark: "sent", path: runPath(1) } },
    { kind: "read", at: () => one('[data-slot="decision-card"] dl'), from: { mark: "planned", path: runPath(1) } },
    { kind: "press", at: approve, done: (c) => c.server.stage() !== "g1" },
    { kind: "wait", at: working, done: (c) => c.server.stage() === "verified" && !!one('[data-slot="g2-try"]'), from: { mark: "building", path: runPath(1) } },
    { kind: "read", at: () => one('[data-slot="g2-try"]'), from: { mark: "built", path: runPath(1) } },
    { kind: "read", at: () => one('[data-help="decide-changes"]') },
    { kind: "press", at: approve, done: (c) => c.server.stage() !== "verified" },
  ],
  project: [
    { kind: "press", at: menu(PROJECTS), done: (c) => c.path === PROJECTS, from: { mark: "start", path: HOME } },
    { kind: "press", at: () => one('[data-help="new-project"]'), done: () => !!inDialog("textarea"), from: { mark: "start", path: PROJECTS } },
    { kind: "fill", at: () => inDialog('input[id$="-name"]'), fill: { text: (x) => x.shop, min: 1 } },
    { kind: "fill", at: () => box(inDialog("textarea")), fill: { text: (x) => x.idea, min: MIN } },
    { kind: "press", at: submit, done: (c) => c.path === PLANS },
    { kind: "wait", at: () => one("main table tbody tr"), done: (c) => c.server.stage() === "g1", from: { mark: "sent", path: PLANS } },
    { kind: "press", at: () => one("main table tbody a[href]"), done: (c) => c.path === runPath(1), from: { mark: "planned", path: PLANS } },
    { kind: "read", at: () => one('[data-slot="product-plan"]'), from: { mark: "planned", path: runPath(1) } },
    { kind: "press", at: approve, done: (c) => c.server.stage() !== "g1" },
    { kind: "press", at: () => one(`main a[href="${projectPath}"][data-slot="button"]`), done: (c) => c.path === projectPath, from: { mark: "approved", path: runPath(1) } },
    { kind: "press", at: () => one("[data-suggested] button"), done: () => !!inDialog("textarea"), from: { mark: "approved", path: projectPath } },
    { kind: "press", at: submit, done: () => !!one('[data-slot="request-who"]') },
    { kind: "press", at: submit, done: (c) => c.path === runPath(2) },
  ],
  members: [
    ...toTab("members"),
    { kind: "press", at: () => one('[data-help="add-member"]'), done: () => !!person(), from: { mark: "start", path: tabPath("members") } },
    // The list of names opens under the field; the keyboard stays in the field, as anywhere.
    { kind: "press", at: () => names() ?? person()?.parentElement ?? null, keys: person, over: () => !!names(), done: () => !!person()?.parentElement?.querySelector("button") },
    { kind: "press", at: () => memberRole()?.closest("label") ?? null, keys: memberRole, done: () => !!memberRole()?.checked },
    { kind: "press", at: submit, done: () => !one(DIALOG) && !!added() },
    { kind: "read", at: added, from: { mark: "joined", path: tabPath("members") } },
    { kind: "press", at: () => added()?.querySelector<HTMLElement>('[data-slot="action-menu-trigger"]') ?? null, done: () => !!one('[role="menuitem"]'), from: { mark: "joined", path: tabPath("members") } },
    { kind: "press", at: () => one('[role="menuitem"]'), done: () => !!inDialog('[aria-describedby="aidlc-perm-canApproveOwn"]') },
    { kind: "press", at: () => inDialog('[aria-describedby="aidlc-perm-canApproveOwn"]'), done: () => !!inDialog('[aria-describedby="aidlc-perm-canApproveOwn"][aria-checked="false"]') },
    { kind: "press", at: submit, done: () => !one(DIALOG) },
    { kind: "read", at: () => one('[data-help="mark-away"]'), from: { mark: "joined", path: tabPath("members") } },
  ],
  parts: [
    ...toTab("parts"),
    { kind: "fill", at: () => box(one("main form textarea")), fill: { text: (x) => x.about, min: MIN }, from: { mark: "start", path: tabPath("parts") } },
    { kind: "press", at: () => one('main form button[type="submit"]'), done: () => !!one('main form button[aria-busy="true"]') || !!suggested() },
    { kind: "wait", at: () => card(one("main form")), done: () => !!suggested() },
    { kind: "read", at: suggested },
    { kind: "read", at: () => one('[data-help="parts-again"]') },
    { kind: "press", at: () => one('[data-help="parts-agree"]'), done: () => onTab("members") },
    { kind: "press", at: tab("parts"), done: () => !!one('[data-slot="part-card"]'), from: { mark: "split", path: tabPath("members") } },
    { kind: "read", at: () => one('[data-slot="part-card"]'), from: { mark: "split", path: tabPath("parts") } },
    { kind: "press", at: () => one('[data-slot="add-part"]'), done: () => !!inDialog("input") },
    { kind: "fill", at: () => inDialog("input"), fill: { text: (x) => x.newPart, min: 3 } },
    { kind: "press", at: submit, done: () => !!inDialog('[role="status"]') },
    { kind: "read", at: () => inDialog('[role="status"]') },
    { kind: "press", at: submit, done: () => !one(DIALOG) },
    { kind: "read", at: () => one('[data-slot="part-card"]')?.closest("section")?.querySelector("ol") ?? null, from: { mark: "split", path: tabPath("parts") } },
  ],
  settings: [
    ...toTab("settings"),
    { kind: "read", at: () => card(one('[data-help="code-goes"]')), from: { mark: "start", path: tabPath("settings") } },
    { kind: "read", at: () => one("#deploy-keys li") && one("#deploy-keys") },
    { kind: "fill", at: () => one("#aidlc-settings-sla"), fill: { text: () => "8", min: 1 }, from: { mark: "start", path: tabPath("settings") } },
    { kind: "read", at: () => card(one("#aidlc-settings-maxFiles")) },
    { kind: "press", at: () => one('main [data-sticky-actions] button[type="submit"]'), done: (c) => c.server.saved() },
    { kind: "press", at: () => one('[data-agent="Security"] [role="switch"]'), done: () => !!one('[data-agent="Security"] [role="switch"][aria-checked="true"]'), from: { mark: "start", path: tabPath("settings") } },
    { kind: "read", at: () => one("main [data-more-actions]"), from: { mark: "start", path: tabPath("settings") } },
  ],
  security: [
    { kind: "press", at: menu(CHECKS), done: (c) => c.path === CHECKS, from: { mark: "start", path: HOME } },
    { kind: "press", at: () => one('[data-help="check-start"]'), done: () => !!inDialog('input[id$="-what"]'), from: { mark: "start", path: CHECKS } },
    { kind: "fill", at: () => inDialog('input[id$="-what"]'), fill: { text: (x) => x.shop, min: 1 } },
    { kind: "press", at: submit, done: (c) => c.path === checkPath },
    { kind: "wait", at: () => one('[data-slot="check-now"]'), done: (c) => c.server.checked() && !!one('[data-help="check-result"]'), from: { mark: "checking", path: checkPath } },
    { kind: "press", at: () => one('[data-help="check-result"]'), done: () => !!one('[data-slot="check-finding"]') },
    { kind: "read", at: () => one('[data-slot="check-finding"]'), from: { mark: "checked", path: checkPath } },
    { kind: "read", at: () => one('[data-slot="check-finding"]')?.parentElement ?? null },
    { kind: "press", at: () => one('[data-help="check-fix"]'), done: () => !!submit() },
    { kind: "press", at: submit, done: (c) => c.path === runPath(1) },
    { kind: "read", at: () => one("main header") ?? one("main h1"), from: { mark: "sent", path: runPath(1) } },
  ],
};

/** Where a training goes on from when it was left at step `at`: the nearest step before it the example can stand at. */
export function resumeAt(steps: readonly Step[], at: number): number {
  for (let i = Math.min(at, steps.length - 1); i > 0; i--) if (steps[i]!.from) return i;
  return 0;
}
