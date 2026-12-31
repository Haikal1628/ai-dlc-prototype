import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Agent, ParkCause, RunState, Verdict } from "@starterkit/shared/aidlc/run";
import { TOOK_OVER } from "@starterkit/shared/aidlc/desks";
import { ciPassed } from "@starterkit/shared/aidlc/untried";
import { liveStale } from "@starterkit/shared/aidlc/live-check";
import type { AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import type { T } from "./i18n";
import { liveWords } from "./live-words";
import { titleWords } from "./title-words";
import type { Network } from "./network";
import { OFFICE_ROLE } from "./office-layout";
import type { OfficeScene, OfficeWho } from "./office-model";
import { causeWords } from "./who-words";
import { ruleWords } from "./triage-words";

/**
 * What moved in the 3D office, read from the run's log (PRD §12.12.4 "Pola serah terima"): one folder, the run's work,
 * carried by whoever hands it on. Every beat is an event of the log with its seq, so nothing walks that did not happen
 * (§12.12.8). Pure: the scene plays the beats that are newer than the last it knows, and starts from where the folder
 * lies when a run is opened.
 */
export type Worker = Exclude<OfficeWho, "owner" | "approver">;
/** Where the folder lies: on someone's desk (by whose it is), the round table, the checks' rack, the waiting shelf or in the archive. */
export type FolderAt = Worker | "table" | "rack" | "shelf" | "archive";
export type Beat =
  /** `line`: what the giver says while handing it over, the seq of their own last event; none when nobody receives it. */
  | { kind: "carry"; seq: number; by: Worker; to: FolderAt; line: number | null }
  /** The checks say how they ended, at the rack. */
  | { kind: "checks"; seq: number }
  /** The work is given out: a line of light from the table to these desks. */
  | { kind: "assign"; seq: number; to: Worker[] };
export interface Story { beats: Beat[]; folder: { at: FolderAt; by: Worker | null } | null; verdict: Verdict | null; last: number }
export interface StoryFacts {
  scene: Pick<OfficeScene, "stage" | "shelved" | "table" | "who">;
  /** The UI/UX Designer is on this run: the work given out reaches their desk too. */
  designer?: boolean;
}

const WORKER: Partial<Record<string, Worker>> = Object.fromEntries((Object.entries(OFFICE_ROLE) as [OfficeWho, string][]).flatMap(([w, role]) => (w === "owner" || w === "approver" ? [] : [[role, w]])));
/** An agent's place in the office; a retired role's work is done at the desk that took it over. */
export const workerOf = (a: Agent | string): Worker | null => WORKER[(TOOK_OVER as Partial<Record<string, string>>)[a] ?? a] ?? null;
/** They work at the round table with everyone else: what reaches them is laid there. */
const AT_TABLE: readonly Worker[] = ["planner", "architect"];
export const isDesk = (at: FolderAt): at is Worker => at !== "table" && at !== "rack" && at !== "shelf" && at !== "archive";

export function storyOf(log: readonly RunEvent[], f: StoryFacts): Story {
  const beats: Beat[] = [], spoke: Partial<Record<Worker, number>> = {};
  // Whether the plan is approved, and whether its screens were designed before that (a new app that works with Figma).
  let agreed = false, designed = false;
  let at: FolderAt | null = null, by: Worker | null = null, verdict: Verdict | null = null, last = 0;
  const go = (who: Worker | null, to: FolderAt, seq: number) => {
    if (at === to) return;
    // Handed to someone at their own desk: the giver says their own last line; no line for a place where nobody takes it.
    if (who) { beats.push({ kind: "carry", seq, by: who, to, line: isDesk(to) && to !== who ? spoke[who] ?? null : null }); by = who; }
    at = to;
  };
  /** Whose hands it is near: the desk's own agent, the Software Engineer at the rack, else who brought it. */
  const near = (): Worker | null => (at === null ? null : at === "rack" ? "builder" : isDesk(at) ? at : by);
  for (const e of [...log].sort((a, b) => a.seq - b.seq)) {
    last = e.seq;
    const who = workerOf(e.actor), t = e.title;
    if (e.handoff) {
      const from = workerOf(e.handoff.from), to = workerOf(e.handoff.to);
      if (!from || !to || from === to) continue;
      // Passed on across the table: it lies where it lay, and is the other one's to take along. A UI/UX Designer who works
      // before the plan is approved sits there too.
      const table = AT_TABLE.includes(to) || (to === "designer" && !agreed);
      if (table && at === "table") by = to;
      else go(from, table ? "table" : to, e.seq);
      continue;
    }
    if (who) spoke[who] = e.seq;
    if (t === "Screen design ready" && !agreed) designed = true;
    else if (/^(Manual replan|Rerouted to|Moved to the full path|G1: changes requested|Waiting for G1)/.test(t)) agreed = false;
    if (/^Goal Baseline, spec/.test(t)) go("planner", "table", e.seq);
    // The meeting ends: whoever made what lies on the table takes it along, and hands it on from their desk.
    else if (t === "Replan ready") go("planner", "planner", e.seq);
    else if (t === "G1 approved") { agreed = true; beats.push({ kind: "assign", seq: e.seq, to: f.designer && !designed ? ["designer", "builder"] : ["builder"] }); if (by) go(by, by, e.seq); }
    else if (t === "G2 approved") go("qa", "qa", e.seq);
    else if (/^Triage: light/.test(t)) beats.push({ kind: "assign", seq: e.seq, to: ["builder"] });
    else if (/^(Code and self-tests|Fix) pushed/.test(t)) { verdict = null; go("builder", "rack", e.seq); }
    else if (t === "App checked again") go(near() ?? "builder", "rack", e.seq);
    // Still without its tools: nobody takes it up, so it goes back to where it was.
    else if (t === "App still not tried") { beats.push({ kind: "checks", seq: e.seq }); go("builder", f.scene.stage === "done" || f.scene.stage === "merge" ? "archive" : "table", e.seq); }
    else if (t === "App tried") go(near(), "archive", e.seq);
    else if (ciPassed(t) || /^CI failed/.test(t)) { beats.push({ kind: "checks", seq: e.seq }); go("builder", "builder", e.seq); }
    else if (/^QA verdict: /.test(t)) verdict = t.slice("QA verdict: ".length) as Verdict;
    else if (/^Verified PR/.test(t)) go("qa", "table", e.seq);
    else if (/^G2: rework requested/.test(t)) { verdict = null; go("builder", "builder", e.seq); }
    else if (t === "Run parked") go(near(), "table", e.seq);
    else if (t === "Merged") go(near(), "archive", e.seq);
  }
  // What the log leaves open, the scene settles: the shelf once time ran out, the archive once merged, and work picked up
  // again after a pause, which its own agent takes from the table.
  const { stage, shelved, table, who } = f.scene;
  const at1 = at as FolderAt | null;
  if (shelved) go(near(), "shelf", last);
  else if (table === "dim" && (at1 === "table" || at1 === "shelf") && stage !== "merge" && stage !== "done" && stage !== "ended") {
    const working = (Object.keys(who) as OfficeWho[]).find((w): w is Worker => w !== "owner" && w !== "approver" && who[w].doing === "work");
    if (working) go(working, stage === "ci" ? "rack" : working, last);
  }
  return { beats, folder: at ? { at, by } : null, verdict, last };
}

/**
 * The beats to play next to those already waiting: only what is newer, without a stop at the giver's own desk on the way
 * to someone else, and at most two carries, so a viewer who was away is not shown an old queue. `skip`: where the folder
 * already is by then.
 */
export function playable(waiting: readonly Beat[], story: Story, since: number): { beats: Beat[]; skip: FolderAt | null } {
  const all = [...waiting, ...story.beats.filter((b) => b.seq > since)];
  const kept = all.filter((b, i) => !(b.kind === "carry" && b.to === b.by && all.slice(i + 1).find((x) => x.kind === "carry")?.by === b.by));
  const carries = kept.filter((b) => b.kind === "carry"), drop = new Set<Beat>(carries.slice(0, Math.max(0, carries.length - 2)));
  if (!drop.size) return { beats: kept, skip: null };
  const from = kept.indexOf([...drop].at(-1)!);
  return { beats: kept.filter((b, i) => i > from || b.kind === "assign" && !drop.has(b)), skip: [...drop].map((b) => (b.kind === "carry" ? b.to : null)).at(-1) ?? null };
}

/** The label at the folder (§12.12.4): why the run is paused, the round it was sent back in, or what the QA Engineer found. */
export interface FolderTag { text: string; tone: "wait" | "down" | "ok" }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function folderTag(t: T, story: Story, net: Network | undefined, o: { parked: boolean; cause?: ParkCause | null }): FolderTag | null {
  if (!story.folder) return null;
  if (o.parked) return o.cause ? { text: cap(causeWords(t, o.cause)), tone: "wait" } : null;
  const desks = net?.columns.flat() ?? [], back = net?.back && net.back !== "person" ? desks.find((d) => d.id === net.back)?.sentBack : undefined;
  if (back?.used) return { text: t(net!.back === "ci" ? "net.count.ci" : "net.count.rework", { used: back.used }), tone: "down" };
  if (!story.verdict || story.folder.at === "archive") return null;
  return { text: t(`out.verdict.${story.verdict}`), tone: story.verdict === "PASS" ? "ok" : story.verdict === "FAIL" ? "down" : "wait" };
}

/** Each line a beat says, in the viewer's words, by the seq of its event. */
export function storyLines(t: T, log: readonly RunEvent[], story: Story): Record<number, string> {
  const need = new Set(story.beats.flatMap((b) => (b.kind === "checks" ? [b.seq] : b.kind === "carry" && b.line !== null ? [b.line] : [])));
  return Object.fromEntries(log.filter((e) => need.has(e.seq)).map((e) => [e.seq, titleWords(t, e.title).text]));
}

/** The last thing the log says about the release: the lamp beside the wall screen takes both its colour and its line from it. */
const BACK = ["Rolling back", "Roll back asked", "Rolled back", "Rollback failed"];
const releaseEvent = <E extends { title: string }>(log: readonly E[]): E | null =>
  log.findLast((e) => e.title === "Live" || e.title === "Merged" || BACK.includes(e.title)) ?? null;
/** Whether the release is being taken back, or was. */
export const takenBack = (log: readonly { title: string }[]): boolean => BACK.includes(releaseEvent(log)?.title ?? "");

/** What lies open on the round table (§12.12.4, "layar meja"): the kind of change and why while the plan is made and approved,
 * or the question asked. Why a run is paused and what the QA Engineer found are the folder's own label. */
export interface TableWords { title: string; text: string }
export function tableWords(t: T, run: Pick<RunState, "triage" | "question" | "stage">, scene: Pick<OfficeScene, "stage">): TableWords | null {
  if (run.stage === "needsInput" && run.question) return { title: t("office.table.question"), text: run.question.text };
  if (scene.stage !== "gather" && scene.stage !== "planning" && scene.stage !== "g1") return null;
  return run.triage ? { title: t(`path.${run.triage.path}`), text: ruleWords(t, run.triage.rule).text } : null;
}

/** Everything the office tells of a run's log, in the viewer's words. */
export interface Told {
  story: Story; tag: FolderTag | null; table: TableWords | null;
  /** The lines people and the checks say while something is handed over, by seq (storyLines). */
  lines: Record<number, string>;
  /** The release lamp's line, once there is one. */
  release: { key: string; text: string } | null;
}
/**
 * The release lamp once the change is live: how that version is doing now, as the worker last saw it, in the words of the
 * page's "In production" (live-words.ts). Red only when it is known not to be well; dark by a person's choice, and once the
 * worker has not looked for a while, since nobody knows then. Null when nobody ever looked: the log's own word stays. `key`: the same while the state is the same, however long ago it says.
 */
export function releaseNow(t: T, d: Partial<Pick<AidlcRunDetailDto, "liveCheck" | "liveOff">> | undefined, now: number): { lamp: "live" | "down" | "off"; key: string; text: string } | null {
  const check = d?.liveCheck ?? null, off = d?.liveOff ?? null, words = liveWords(t, check, now, off);
  if (!words) return null;
  const known = check && !off && check.why !== "off" && !liveStale(check, now), lamp = !known ? "off" : check.ok ? "live" : "down";
  return { lamp, key: `${lamp}:${check?.why ?? ""}:${off?.at ?? check?.since}`, text: words.text };
}
export function tellOf(t: T, run: RunState, log: readonly RunEvent[], net: Network, scene: OfficeScene): Told | null {
  if (!log.length) return null;
  const story = storyOf(log, { scene, designer: !!run.roster?.some((r) => r.agent === "Designer" && r.assigned) });
  const at = scene.release === "off" ? null : releaseEvent(log);
  return {
    story, tag: folderTag(t, story, net, { parked: scene.stage === "parked", cause: run.parkCause }), table: tableWords(t, run, scene),
    lines: storyLines(t, log, story), release: at ? { key: String(at.seq), text: titleWords(t, at.title).text } : null,
  };
}
