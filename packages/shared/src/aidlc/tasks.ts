import { maskText } from "../log-redact";

/**
 * The plan's task list, carried in the run log (design, See the work): the engine reads tasks.md after the Planner and
 * after each Software Engineer step and logs the checklist when it changed, so the web never reads the target repo.
 * Only checklist lines count ("- [ ]", "- [x]", also "*" and "1." bullets); redacted the way the log is, capped.
 */
export type Task = { title: string; done: boolean };
export const TASKS_MAX = 30;
export const TASK_TITLE_MAX = 140;

const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.+?)\s*$/;

export function taskList(md: string): Task[] {
  const out: Task[] = [];
  for (const line of md.split(/\r?\n/)) {
    const m = ITEM.exec(line);
    if (!m) continue;
    const title = maskText(m[2]!);
    out.push({ title: title.length > TASK_TITLE_MAX ? `${title.slice(0, TASK_TITLE_MAX - 1)}…` : title, done: m[1] !== " " });
    if (out.length === TASKS_MAX) break;
  }
  return out;
}

/**
 * A Builder's tick of its run's tasks.md (the gate allows only that there): bookkeeping. It stays in the event log, but
 * file lists and Activity's edit rows leave it out; the Steps column and the "Task list updated" row show it (design).
 */
const TASKS_FILE = /^\.aidlc\/runs\/\d+\/tasks\.md$/;
export const isTaskBookkeeping = (e: { kind: string; file?: string }): boolean => e.kind === "edit" && !!e.file && TASKS_FILE.test(e.file);

/** Whether two lists say the same (titles and ticks, in order). */
export const sameTasks = (a: readonly Task[], b: readonly Task[] | undefined): boolean =>
  !!b && a.length === b.length && a.every((x, i) => x.title === b[i]!.title && x.done === b[i]!.done);

/** A logged list as the parser accepts it: at most TASKS_MAX items, each a title within TASK_TITLE_MAX and a tick. */
export function validTasks(x: unknown): Task[] | null {
  if (!Array.isArray(x) || x.length > TASKS_MAX) return null;
  if (!x.every((t) => t && typeof t.title === "string" && t.title.length <= TASK_TITLE_MAX && typeof t.done === "boolean")) return null;
  return x.map((t) => ({ title: t.title as string, done: t.done as boolean }));
}
