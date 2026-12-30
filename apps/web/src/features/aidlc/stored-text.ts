import { EVENT_TEXTS, readText } from "@starterkit/shared/aidlc/event-texts";
import { ACTOR_NAMES } from "@starterkit/shared/aidlc/names";
import { ROSTER_REASON_TEXT, type Actor, type RosterReason } from "@starterkit/shared/aidlc/run";
import { pushOf, takeOf } from "@starterkit/shared/aidlc/source-push";
import type { T } from "./i18n";
import { fill } from "./i18n/core";
import { LOG_WORDS, ROSTER_WORDS } from "./i18n/log";
import { gateWords } from "./title-words";
import { triageWords } from "./triage-words";

/**
 * What a run's log recorded (packages/shared/src/aidlc/event-texts.ts), said in plain words in the viewer's language at
 * read time, so old runs read right too and the log keeps its English. An agent's or a person's own words are never
 * changed. Its own file: the Activity tab and a step's sentence load it, not the run page's first load.
 */
const ACTOR_OF = new Map<string, Actor>((Object.entries(ACTOR_NAMES) as [Actor, { en: string }][]).flatMap(([a, n]) => [[a, a], [n.en, a]]));
const REASON_OF = new Map(Object.entries(ROSTER_REASON_TEXT).map(([k, v]) => [v, k as RosterReason]));
const agent = (t: T, name: string) => { const a = ACTOR_OF.get(name); return a ? t.actor(a) : name; };

/** "Software Engineer (every run), QA Engineer (every run)", or "none". */
function roster(t: T, list: string): string {
  if (list === "none") return ROSTER_WORDS.none[t.lang];
  return [...list.matchAll(/([^,(][^(]*?) \(([^)]*)\)/g)].map(([, name, why]) => {
    const reason = REASON_OF.get(why!);
    return `${agent(t, name!.trim())} (${reason ? ROSTER_WORDS[reason][t.lang] : why})`;
  }).join(", ");
}

function value(t: T, name: string, v: string): string {
  switch (name) {
    case "agent": case "from": return agent(t, v);
    case "gate": return gateWords(t, v);
    case "roster": case "rosterOff": return roster(t, v);
    case "sizes": return t.lang === "id" ? v.replace(/\((\d+) lines?\)/g, "($1 baris)") : v;
    default: return v;
  }
}

/** The agents by their display names (PRD 1.09) in a sentence of an older log that has no entry; never in other text. */
const olderNames = (t: T, s: string) => s
  .replace(/\b(The|the) (Builder|Planner) (retries|fixes|starts|rewrites|revises|writes)\b/g, (_, a: string, r: "Builder" | "Planner", v: string) => `${a} ${t.actor(r)} ${v}`)
  .replace(/\bthe Builder's question\b/g, `the ${t.actor("Builder")}'s question`);

export function storedText(t: T, text: string): string {
  if (!text) return text;
  // The send to the source and the take from it are fixed whole texts (F-A5).
  const sent = pushOf(text), took = sent ? null : takeOf(text);
  if (sent) return t(`push.${sent.key}`, sent.vars);
  if (took) return t(`take.${took.key}`, took.vars);
  const names = { planner: t.actor("Planner"), builder: t.actor("Builder") };
  return readText(text).map((p) => {
    if (typeof p === "string") return olderNames(t, p);
    if ("rule" in p) return triageWords(t, p.rule, p.vars);
    const words = LOG_WORDS[p.key];
    const vars = Object.fromEntries(Object.entries(p.vars).map(([k, v]) => [k, value(t, k, v)]));
    return fill(t.lang === "id" ? words.id : words.en ?? EVENT_TEXTS[p.key], { ...vars, ...names });
  }).join("");
}
