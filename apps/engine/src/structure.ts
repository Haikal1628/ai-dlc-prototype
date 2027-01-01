import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ARTIFACTS } from "@starterkit/shared/aidlc/events";
import { brokenImports, heldByImports, readImportRules } from "@starterkit/shared/aidlc/import-rules";
import { asksKind, chosenKind } from "@starterkit/shared/aidlc/build-words";
import { BUILD_NAMES, type BuildWith } from "@starterkit/shared/aidlc/build-with";
import { assigned, findsCause, LOOK_ROUNDS, plannedFiles, STRUCTURE_CHECK, type RunState } from "@starterkit/shared/aidlc/run";
import { CODE_FILE, judged, LINT_FILE, lintProblem, misplaced, NAMINGS, readStructure, standardAsked, standardFor, standardInShort, STRUCTURE_FILE, tooLong, unreadPlaces } from "@starterkit/shared/aidlc/structure";
import type { PhoneKind } from "@starterkit/shared/aidlc/structure";
import type { AgentInput } from "./agents";
import type { CiCommand } from "./ci";
import { DEPLOY_GUIDE } from "./deploy-guide";
import { gitRun, movedFiles, names } from "./git";
import { isPhoneApp, phoneKind, plansPhoneKind } from "./phone-app";
import type { PromptRole } from "./prompts";

/**
 * One layout for all code of a project (PRD 19.4). New Order's standard (`rules/structure.md`) starts a new project; the project then
 * holds its own `docs/structure.md`, which the plan's check and CI read. An existing project gets one that says what it does already.
 */
const RULES = path.resolve(import.meta.dir, "../rules/structure.md");
const standard = () => readFileSync(RULES, "utf8").replace(/\r\n/g, "\n");
/** The standard in the run folder, for the length of a call. */
export const STRUCTURE_RULES = "structure-rules.md";
/** What the plan says the project's structure becomes, in the run folder; approved with the plan. */
export const RUN_STRUCTURE = "structure.md";
export const STRUCTURE_COMMAND = "structure check";

const textOf = (f: string): string | null => { try { return readFileSync(f, "utf8"); } catch { return null; } };
/** The `docs/structure.md` a plan's structure.md stands for: a standard by its name, else the layout it holds. Null: neither. */
const becomes = (text: string): string | null => { const kind = standardAsked(text); return kind ? standardFor(kind, standard()) : readStructure(text) ? text : null; };

const isNew = async (dir: string, locked: readonly string[]): Promise<boolean> => !existsSync(path.join(dir, STRUCTURE_FILE)) && !(await names(dir, "ls-files")).some((f) => judged(f, locked));
/** What kind of app for phones the project is, or this request makes it: by its code, its plan, or what people decided. */
export async function kindOf(dir: string, run: RunState, runDir: string, locked: readonly string[]): Promise<PhoneKind | null> {
  const known = plansPhoneKind(textOf(path.join(dir, runDir, RUN_STRUCTURE))) || await phoneKind(dir, "HEAD");
  const chosen = known ? null : chosenKind(run);
  return known || (chosen && chosen !== "web" && await isNew(dir, locked) ? chosen : null);
}
/** What the plan written now builds with, when it is one a person chooses; undefined for any other plan, and in a project that has code. */
export async function plannedKind(dir: string, runDir: string, locked: readonly string[]): Promise<BuildWith | undefined> {
  const own = textOf(path.join(dir, runDir, RUN_STRUCTURE));
  return own === null || !(await isNew(dir, locked)) ? undefined : plansPhoneKind(own) || (standardAsked(own) === "web" ? "web" : undefined);
}
/**
 * Why the plan of a new app goes back by itself, or null: it builds with something else than was chosen, or makes an app for phones while
 * nobody chose with what (Haikal, 31 Dec 2026: the person chooses, never the AI).
 */
export async function choiceProblem(dir: string, run: RunState, runDir: string, locked: readonly string[]): Promise<string | null> {
  const own = textOf(path.join(dir, runDir, RUN_STRUCTURE));
  if (own === null || !(await isNew(dir, locked))) return null;
  const standard = standardAsked(own), kind = plansPhoneKind(own), chosen = chosenKind(run);
  if (chosen) return (standard ? standard === chosen : chosen === "web" ? !kind : kind === chosen) ? null : `The plan builds this in another way than was chosen for it, which is ${BUILD_NAMES[chosen]}.`;
  return kind ? `The plan makes this an app in ${BUILD_NAMES[kind]}, but nobody chose that: whoever sent the request is asked first.` : null;
}
/** What the plan of an app for phones has to hold beside what the request asks. */
const phonePlan = (kind: PhoneKind, guide: string): string[] => [
  'Say in "notIncluded" that a file to install (APK), an iPhone version and the app stores are not part of this yet.',
  kind === "kotlin" ? "An app in Kotlin cannot be opened in a browser: plan no preview, leave `deploy` in .aidlc/project.json as it is, and plan a picture of each screen as that text says."
    : `The plan has a task for "deploy.preview" in .aidlc/project.json and ${kind === "mobile" ? "scripts/preview.ts" : "tool/preview.ts"}, whatever the request says: without them nobody can open the app. ${guide} has both under "An app for phones (${kind === "mobile" ? "Expo" : "Flutter"})".`,
];

/** What this role is told of it, and the standard as a file when it has to choose or write one. */
export async function placeStructure(role: PromptRole, i: AgentInput, locked: readonly string[]): Promise<string | null> {
  if (!existsSync(i.dir) || i.run.product || (role === "architect" && findsCause(i.run))) return null;
  const has = existsSync(path.join(i.dir, STRUCTURE_FILE)), own = `${i.runDir}${RUN_STRUCTURE}`, rules = `${i.runDir}${STRUCTURE_RULES}`;
  const place = () => { mkdirSync(path.join(i.dir, i.runDir), { recursive: true }); writeFileSync(path.join(i.dir, rules), decided ? standardFor(decided, standard()) : role === "builder" ? standard() : standardInShort(standard())); };
  const chosen = chosenKind(i.run), decided = chosen && await isNew(i.dir, locked) ? chosen : null;
  const code = async () => (await names(i.dir, "ls-files")).some((f) => judged(f, locked));
  if (role === "planner") {
    const list = "In tasks.md name the full path of every new file, each in a folder that structure names. A plan that puts one elsewhere is sent back to you. Name what is there already and can be used, before you plan something new.";
    if (i.run.replanning) return has ? `${STRUCTURE_FILE} says where everything lies and how it is named. ${list}` : null;
    if (has) return [`Read ${STRUCTURE_FILE}: where everything of this project lies and how it is named. ${list}`,
      `It changes only when the request asks for another layout or technology. Then write the whole new one, in the same form, as ${own}, and say it in "defaults"; the Orchestrator puts it in place once the plan is approved. Never plan a change of ${STRUCTURE_FILE} as a task.`].join("\n");
    if (!(await code())) {
      place();
      if (decided) return [`This project has no code yet. It is built with ${BUILD_NAMES[decided]}: people decided that, so do not ask about it or offer another. Where something older on this request says otherwise, this holds.`,
        `Only when the newest note of a person clearly asks for another one than ${BUILD_NAMES[decided]}, write no plan yet: ask one blocking question which it is to be, with the options "React Native", "Flutter", "Kotlin (Android only)" and "A website".`,
        `Read ${rules}: where everything of such a project lies. Write ${own} with one line, "Standard: ${decided}"; the Orchestrator puts that text in the project as ${STRUCTURE_FILE} once the plan is approved, so it is no task.`,
        ...(decided === "web" ? [] : phonePlan(decided, `${i.runDir}${DEPLOY_GUIDE}`)),
        `Say in "defaults", in plain words, what the project is built with. ${list}`].join("\n");
      return [`This project has no code yet, so this request decides how it is laid out. Read ${rules}: the standard for each kind of project.`,
        `Write ${own} with one line: "Standard: web", "Standard: page", "Standard: service", "Standard: mobile" (React Native), "Standard: flutter" or "Standard: kotlin". When the request names no technology, a web project is "web": Next.js (App Router), TypeScript and Tailwind CSS.`,
        "When it is an app for phones, what to build it with is for the person who sent the request to choose, never for you: before you write a plan, ask one blocking question about it and nothing else.",
        '  Its options: "React Native", "Flutter", "Kotlin (Android only)" and, when a website can do all the request needs, "A website people can put on the home screen of their phone". Ask in the language of the request, but keep those three names. Leave "changesScope" false, suggest React Native and say why in one plain sentence.',
        "  A plan for a phone goes back to you as long as nobody chose. What the app is about chooses nothing: an app about Kotlin may be made with anything.",
        ...(i.run.buildOpen ? ["  A person took back what this was to be built with. Read their note: when it asks for an app for phones, ask that question now."] : i.run.question?.answer && asksKind(i.run.question) ? ["  The answer to that question settled nothing. Ask it once more, without what the answer refuses."] : []),
        '  The website is "web", with a web app manifest.',
        "When no kind fits it, write a layout of your own there instead, in the form of that file: a table whose first column holds the folders, then the names, the longest file, one place for colours, and reuse. Add the line \"Kind: mobile\" (React Native), \"Kind: flutter\" or \"Kind: kotlin\" when it is an app for phones only.",
        `The Orchestrator puts it in the project as ${STRUCTURE_FILE} once the plan is approved, so it is no task. Say in "defaults", in plain words, what the project is built with. ${list}`].join("\n");
    }
    if (assigned(i.run, "Architect")) return `This project has not written down how its code is laid out yet; the Solution Architect does that in this request. Look how the code lies and is named now, and keep to it. ${list}`;
    place();
    return recording(own, rules, `Say in "defaults" that it is written down now. ${list}`);
  }
  if (role === "architect") {
    const planned = existsSync(path.join(i.dir, own));
    if (has || planned) return `${planned ? own : STRUCTURE_FILE} says where the code of this project lies. Check in tasks.md that each new file has its place there, and that nothing is built twice that the project already has. Leave ${own} as it is.`;
    if (!(await code())) return null;
    place();
    return recording(own, rules, "Add the folders of the plan's new files when the project has none for them. Say in architecture-review.md, in one line, that the layout is written down now.");
  }
  if (role === "builder" && !has && !(await code())) {
    // The light path: no plan chose a layout, and what is written now is what the next plan finds.
    place();
    if (decided) return `This project has no code yet. It is built with ${BUILD_NAMES[decided]}, as people decided. Read ${rules}: put each new file where it says, named as it says. Do not write a structure file.`;
    return `This project has no code yet and no plan chose its layout. Read ${rules}, the standard for each kind of project: put each new file where the part of the kind that fits says, named as it says. Do not write a structure file.`;
  }
  if (role === "builder") return has ? [`${STRUCTURE_FILE} says where everything of this project lies and how it is named; read it before you make a file. The Orchestrator keeps that file: never change it.`,
    "Look for what is there first (a component, a helper, a token, a query) and use it. A new file lies where that text says and has one concern.",
    'Where you could not keep to it, say so in "departures" with the reason. CI checks the place, the name and the length of the files you add, tidies their format, and runs the project\'s lint on them.'].join("\n") : null;
  if (role === "designer") {
    const own = path.join(i.dir, i.runDir, RUN_STRUCTURE);
    return (plansPhoneKind(textOf(own)) ?? await isPhoneApp(i.dir, "HEAD"))
      ? "This is an app for phones and nothing else: design each screen at 390 px wide, in light and dark, and leave the desktop out. What people touch is at least 44 px high with room around it, nothing depends on a mouse, and the top and bottom of the screen stay free of the phone's own bars." : null;
  }
  if (role !== "qa" || !i.diff?.split("\n").some((l) => l.startsWith("+++ b/") && CODE_FILE.test(l.trim()))) return null;
  return [`Judge how the code this change adds is laid out${has ? `, by ${STRUCTURE_FILE}` : ""}: findings with the criterion "${STRUCTURE_CHECK}", not met, one for each place, at most 8, the worst first.`,
    "Only these count: the same rule or part written twice (name both places), a file that holds several concerns that change for different reasons, and a name that does not say what is inside or is not English.",
    "Each names the file and the line, and what to do instead. Only what this change added or made worse: old code is no finding, and neither are taste, format or a file CI already judged.",
    `When there is none, add one "${STRUCTURE_CHECK}" that is met. One that is not met means FAIL; work that comes back for this alone goes back at most ${LOOK_ROUNDS} times, so name them all at once.`].join("\n");
}
const recording = (own: string, rules: string, more: string) => [
  `This project has code but never wrote down how it is laid out. Write ${own}: how it lies and is named NOW, so that new code follows it. ${rules} shows the form, not what to write: never prescribe another layout, and plan no move of old files.`,
  "It needs a table whose first column holds, in backticks, each folder the code lies in (`src/pages/`, or `src/<name>/` where any name fits), with what belongs there. Then in words: how files are named, where the colours and styles are, where tests lie.",
  "Write the line \"File and folder names: `kebab-case`\" only when that holds for the names there now (`snake_case` for Dart, `Kotlin` for Kotlin's own way), and a line \"Longest file: `<number>` lines\" only when the project has such a limit.",
  `Add the line "Kind: mobile" (React Native), "Kind: flutter" or "Kind: kotlin" when the project is an app for phones only. The Orchestrator puts it in the project as docs/structure.md once the plan is approved. ${more}`].join("\n");
/** Takes the standard away after the call. What it says: an agent that had to write the project's layout did not. */
export function removeStructure(role: PromptRole, i: AgentInput): string | null {
  const at = path.join(i.dir, i.runDir), had = existsSync(path.join(at, STRUCTURE_RULES));
  rmSync(path.join(at, STRUCTURE_RULES), { force: true });
  return had && (role === "planner" || role === "architect") && !existsSync(path.join(at, RUN_STRUCTURE)) ? "structure.md is missing: how the code of this project is laid out has to be written there." : null;
}
/** Whether a path the plan names belongs to a package, not to the project: `leaflet/dist/leaflet.css`, or the name in an import. */
function ofPackage(dir: string, tasks: string) {
  let deps: string[] = [];
  try { const p = JSON.parse(textOf(path.join(dir, "package.json")) ?? "") as Record<string, object | undefined>; deps = [p.dependencies, p.devDependencies, p.peerDependencies].flatMap((l) => Object.keys(l ?? {})); } catch { /* none */ }
  return (f: string) => f.split("/").includes("node_modules") || deps.some((d) => f.startsWith(`${d}/`)) || (!existsSync(path.join(dir, f.split("/")[0]!)) && f.split("/")[1] === "dist")
    || new RegExp(`(?:from|import|require\\()\\s*["']${RegExp.escape(f)}["']`).test(tasks);
}

/** Why the plan just written does not fit the project's structure (S-3), or null. `before`: what tasks.md held when it was approved, for a replan. */
export function structureProblem(dir: string, runDir: string, locked: readonly string[], before = ""): string | null {
  const own = textOf(path.join(dir, runDir, RUN_STRUCTURE)), next = own === null ? textOf(path.join(dir, STRUCTURE_FILE)) : becomes(own);
  if (own !== null && next === null) return "The plan's structure.md names no standard (Standard: web, page, service, mobile, flutter or kotlin) and lists no folder in a table, so nobody could follow it.";
  const unread = own === null || next !== own ? [] : unreadPlaces(own);
  if (unread.length) return `These places in the plan's structure.md cannot be read, so files there would be refused: ${unread.slice(0, 10).join(", ")}. Write each as a folder or a file of the project, such as src/<name>/.`;
  const s = next === null ? null : readStructure(next);
  if (!s) return null;
  const tasks = textOf(path.join(dir, runDir, ARTIFACTS.tasks)) ?? "", foreign = ofPackage(dir, tasks);
  const agreed = plannedFiles(before), fresh = plannedFiles(tasks).filter((f) => !existsSync(path.join(dir, f)) && !agreed.includes(f) && !foreign(f));
  const bad = misplaced(fresh, s, locked), some = (l: typeof bad) => `${l.slice(0, 10).map((b) => b.file).join(", ")}${l.length > 10 ? ` and ${l.length - 10} more` : ""}`;
  const places = bad.filter((b) => b.odd === null), odd = bad.filter((b) => b.odd !== null);
  return [...(places.length ? [`The plan puts new files where docs/structure.md has no place for them: ${some(places)}.`] : []), ...(odd.length ? [`The plan names new files another way than docs/structure.md asks: ${some(odd)}.`] : [])].join(" ") || null;
}

/** Whether docs/structure.md is, letter for letter, what the plan of this run brought: then nobody has to review it as code. */
export function asPlanned(dir: string, runDir: string): boolean {
  const own = textOf(path.join(dir, runDir, RUN_STRUCTURE)), next = own === null ? null : becomes(own);
  return next !== null && textOf(path.join(dir, STRUCTURE_FILE))?.replace(/\r\n/g, "\n") === next.replace(/\r\n/g, "\n");
}
/** Puts the approved structure in the project; false when there is none or it is there already. */
export function recordStructure(dir: string, runDir: string): boolean {
  const own = textOf(path.join(dir, runDir, RUN_STRUCTURE)), next = own === null ? null : becomes(own), at = path.join(dir, STRUCTURE_FILE);
  if (next === null || textOf(at)?.replace(/\r\n/g, "\n") === next.replace(/\r\n/g, "\n")) return false;
  mkdirSync(path.dirname(at), { recursive: true });
  writeFileSync(at, next);
  return true;
}

/**
 * CI's look at where this change's files lie (S-4), against the structure as it was approved. Only files this run added, or made longer
 * than a file may be: old code is never held against it. In Dart and Kotlin also whom a file uses, by the table of that structure, so the
 * direction is held where neither Flutter nor Gradle is installed; in TypeScript lint holds it, and here is seen that its settings are whole. A place the approved tasks name is agreed. Null when the project has no structure
 * a machine can read.
 */
export async function structureCheck(dir: string, o: { base: string; approved: string; head: string; runDir: string; locked: readonly string[]; generated: (files: string[]) => Promise<readonly string[]>; /** Files as they were formatted since. */ tidied?: ReadonlyMap<string, string> }): Promise<CiCommand | null> {
  const t0 = performance.now(), at = async (rev: string, f: string) => { const r = await gitRun(["show", `${rev}:${f}`], dir); return r.exit === 0 ? r.stdout ?? r.out : null; };
  const text = await at(o.approved, STRUCTURE_FILE), s = text === null ? null : readStructure(text);
  if (text === null) return null;
  const diff = (filter: string) => names(dir, "diff", "--name-only", "--no-renames", `--diff-filter=${filter}`, `${o.base}..${o.head}`);
  const problems: string[] = (await names(dir, "diff", "--name-only", `${o.approved}..${o.head}`, "--", STRUCTURE_FILE)).length
    ? [`${STRUCTURE_FILE} was changed. Put it back: it changes only with a plan a person approved.`] : [];
  if (!s && !problems.length) return null;
  const added = await diff("A"), all = s ? [...added, ...await diff("M")].filter((f) => judged(f, o.locked)) : [], made = new Set(all.length ? await o.generated(all) : []);
  if (s) {
    const agreed = plannedFiles(textOf(path.join(dir, o.runDir, ARTIFACTS.tasks)) ?? "");
    const wrong = misplaced(added.filter((f) => !agreed.includes(f) && !made.has(f)), s, o.locked);
    for (const b of wrong) problems.push(b.odd === null
      ? `${b.file}: ${STRUCTURE_FILE} names no folder for it. Move it to the one that fits.` : `${b.file}: "${b.odd}" is not in ${NAMINGS[s.names!].means}.`);
    const lines = (t: string | null) => (t ? t.split("\n").length - (t.endsWith("\n") ? 1 : 0) : 0);
    const moved = await movedFiles(dir, o.base, o.head);
    for (const f of all) {
      if (made.has(f)) continue;
      const now = lines(o.tidied?.get(f)?.replace(/\r\n/g, "\n") ?? await at(o.head, f)), was = added.includes(f) ? moved.get(f) : f;
      if (tooLong(f, now, s, o.locked) && !tooLong(f, was === undefined ? 0 : lines(await at(o.base, was)), s, o.locked)) problems.push(`${f}: ${now} lines, and ${STRUCTURE_FILE} allows ${s.longest}. Split it by concern.`);
    }
    // In TypeScript lint holds whom a file uses, so its settings have to be there and whole. What was wrong in a project with code before is not this change's.
    const lint = all.length || (await diff("MD")).includes(LINT_FILE) ? lintProblem(text, await at(o.head, LINT_FILE)) : null;
    if (lint && (!lintProblem(text, await at(o.base, LINT_FILE)) || !(await names(dir, "ls-tree", "-r", "--name-only", o.base)).some((f) => judged(f, o.locked)))) problems.push(lint);
    const rules = readImportRules(text), held = rules ? all.filter((f) => heldByImports(f, rules) && !made.has(f) && !wrong.some((b) => b.file === f && b.odd === null)) : [];
    if (rules && held.length) {
      const own = async (rev: string) => /^name:[ \t]*["']?(\w+)/m.exec(await at(rev, "pubspec.yaml") ?? "")?.[1] ?? null, now = await own(o.head);
      for (const f of held) {
        const before = added.includes(f) ? null : await at(o.base, f), had = before === null ? [] : brokenImports(f, before, rules, await own(o.base));
        problems.push(...brokenImports(f, o.tidied?.get(f) ?? await at(o.head, f) ?? "", rules, now).filter((p) => !had.includes(p)));
      }
    }
  }
  const some = problems.slice(0, 20);
  return { command: STRUCTURE_COMMAND, exit: problems.length ? 1 : 0, ms: Math.max(1, Math.round(performance.now() - t0)),
    tail: problems.length ? [...some.map((p) => `PROBLEM ${p}`), ...(problems.length > some.length ? [`and ${problems.length - some.length} more`] : [])].join("\n") : `The files of this change lie and are named as ${STRUCTURE_FILE} says.` };
}
/**
 * What becomes of this run's structure when main got one of its own since `from`. "same": nothing to decide. "main": this run only wrote
 * down what was there, and main has done so meanwhile, so main's stands. "plan": the run asked for a layout, which would write over
 * main's: it is planned and approved again.
 */
export async function structureMeets(dir: string, runDir: string, from: string, main: string): Promise<"same" | "main" | "plan"> {
  const own = textOf(path.join(dir, runDir, RUN_STRUCTURE)), at = async (rev: string) => { const r = await gitRun(["show", `${rev}:${STRUCTURE_FILE}`], dir); return r.exit === 0 ? (r.stdout ?? r.out).replace(/\r\n/g, "\n") : null; };
  const [then, now] = [await at(from), await at(main)];
  if (own === null || now === null || now === then || now === becomes(own)?.replace(/\r\n/g, "\n")) return "same";
  const had = then === null && standardAsked(own) === null && (await names(dir, "ls-tree", "-r", "--name-only", from)).some((f) => judged(f, []));
  return had ? "main" : "plan";
}
