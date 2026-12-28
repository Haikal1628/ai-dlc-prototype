import type { T } from "./i18n";
import { deskRole, deskStatus, edgesOf, type Desk, type DeskState, type Network } from "./network";
import { OFFICE_ROLE } from "./office-layout";
import { OFFICE_WHO, type Held, type OfficeDoing, type OfficeScene, type OfficeWho } from "./office-model";
import { usdText } from "./usd";

type Scene = Pick<OfficeScene, "who" | "turn">;
/**
 * What the 3D office says about someone in one line for screen readers and the still view (PRD §12.12.7): the role, the
 * status (the desk's own words with its counter, as the 2D network says it), the run they are on, and for a person whose
 * turn it is, that the decision waits on them. On the canvas, pointing at someone shows the role alone.
 */
export function officeCard(t: T, scene: Scene, who: OfficeWho, o: { status?: string; run: string; /** The other request they work on now, in words. */ elsewhere?: string }): { title: string; lines: string[] } {
  if (o.elsewhere) return { title: deskRole(t, { role: OFFICE_ROLE[who] }), lines: [t("office.elsewhere", { run: o.elsewhere })] };
  const it = scene.who[who], turn = scene.turn === who;
  const status = (!turn && o.status) || `${t(`office.place.${it.place}`)} · ${t(`office.doing.${it.doing}`)}`;
  const onRun = it.place !== "out" && it.doing !== "idle";
  return { title: deskRole(t, { role: OFFICE_ROLE[who] }), lines: [status, ...(onRun ? [o.run] : []), ...(turn ? [t("office.turn")] : [])] };
}

export interface OfficeDetail {
  title: string; status: string; tone: OfficeDoing;
  /** What they do now, or why nothing. */
  doing: string;
  /** Got from, Hands to and Cost; none for a role this run doesn't use. */
  rows: [string, string][];
  /** The run has work of theirs to open. */
  work: boolean;
}
const ON: readonly DeskState[] = ["working", "asking", "waiting", "stopped"];
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const agent = (who: OfficeWho) => who !== "owner" && who !== "approver";

/** The card of whoever was chosen (PRD §12.12.7, 1.06): the same desk, words and hand-overs as the 2D network's panel. `now`: the run's own sentence; `cost`: what this agent has cost on the run. */
export function officeDetail(t: T, scene: Scene, who: OfficeWho, o: { status?: string; net?: Network; now: string; cost?: number; elsewhere?: string }): OfficeDetail {
  // On another request: nothing of this one, whose numbers and hand-overs are not of that work.
  if (o.elsewhere) return { title: deskRole(t, { role: OFFICE_ROLE[who] }), status: upper(t("net.state.working")), tone: "work", doing: t("office.elsewhere", { run: o.elsewhere }), rows: [], work: false };
  const card = officeCard(t, scene, who, { status: o.status, run: "" }), all = o.net?.columns.flat() ?? [], desk = all.find((d) => d.id === who);
  const base = { title: card.title, status: card.lines[0]!, tone: scene.who[who].doing };
  if (!desk) return { ...base, doing: t("office.free"), rows: [], work: false };
  const used = desk.state !== "unassigned" && desk.state !== "skipped";
  const role = (id: string) => { const d = all.find((x) => x.id === id); return d ? deskRole(t, d) : id; };
  const ends = edgesOf(o.net!), list = (ids: string[]) => [...new Set(ids.map(role))].join(", ") || t("net.panel.nobody");
  const rows: [string, string][] = !used ? [] : [
    [t("net.panel.from"), list(ends.filter((e) => e.to === who).map((e) => e.from))],
    [t("net.panel.to"), list(ends.filter((e) => e.from === who).map((e) => e.to))],
    ...(agent(who) && o.cost !== undefined ? [[t("office.cost"), usdText(o.cost)] as [string, string]] : []),
  ];
  // At the table everyone waits; the dot says what their own part of the run is doing, as the words beside it do.
  const tone = scene.turn === who || ON.includes(desk.state) ? base.tone : "idle";
  return { ...base, tone, doing: scene.turn === who ? t("office.turn") : doingOf(t, desk, o.net!, o.now, role), rows, work: used && agent(who) };
}

function doingOf(t: T, d: Desk, net: Network, now: string, role: (id: string) => string): string {
  if (ON.includes(d.state)) return now;
  if (d.sentBack?.by) return t("net.doing.passedBack", { who: role(d.sentBack.by) });
  if (d.again || d.sentBack) return t("net.doing.ranBefore");
  return d.state === "todo" && net.ended ? t("net.doing.notReached") : t(`net.doing.${d.off ? "off" : (d.state as "done")}`);
}

/** Each one's status in the card and the roster: their desk's words with its counter, as the network says them; whoever has the step while nobody works is waiting. */
export function officeStatus(t: T, net: Network, held: Held | null | undefined): Partial<Record<OfficeWho, string>> {
  const desks = new Map(net.columns.flat().map((d) => [d.id, d] as const));
  return Object.fromEntries(OFFICE_WHO.flatMap((w) => { const d = desks.get(w); return d ? [[w, held && d.state === "working" && !d.sentBack ? upper(t("office.doing.wait")) : deskStatus(t, d)]] : []; }));
}

/** What each agent has cost on a run, from its log. */
export function costBy(log: readonly { actor: string; cost?: number }[]): Partial<Record<OfficeWho, number>> {
  const out: Partial<Record<OfficeWho, number>> = {};
  for (const [w, role] of Object.entries(OFFICE_ROLE) as [OfficeWho, string][]) if (agent(w)) out[w] = log.reduce((n, e) => n + (e.actor === role ? e.cost ?? 0 : 0), 0);
  return out;
}
