import { CENSOR } from "@starterkit/shared/log-redact";

/**
 * Hidden content says what it is and why (Q26, TR-08), never a bare "[redacted]". The engine keeps no reason on the event,
 * so the web reads it from what the engine does (apps/engine/src/patch.ts, activity.ts): a run file, a locked acceptance
 * test and a secret-looking name never get a line view; masked text inside a line is a value that looked like a secret or
 * personal data. SECRET_NAME is the engine's own list (hidden-model.test.ts keeps the two the same).
 */
export const SECRET_NAME = [/^\.env/i, /\.(pem|key|p12|pfx)$/i, /^id_rsa/i, /credentials/i, /secret/i];
export const secretLooking = (file: string) => { const name = file.split("/").pop() ?? file; return SECRET_NAME.some((re) => re.test(name)); };

export type NoLinesWhy = "run" | "locked" | "secret" | "other";
/** Why a changed file has no line view, most specific first. */
export function noLinesWhy(file: string, locked: boolean): NoLinesWhy {
  if (file === ".aidlc" || file.startsWith(".aidlc/")) return "run";
  if (locked) return "locked";
  if (secretLooking(file)) return "secret";
  return "other";
}

export type LinePart = { text: string } | { hidden: "value" | "file" };
/** A line split around its masked values; the whole line masked under a secret-looking file's header is that file's content. */
export function hiddenParts(line: string, file?: string): LinePart[] {
  if (!line.includes(CENSOR)) return [{ text: line }];
  if (line.trim() === CENSOR && file && secretLooking(file)) return [{ text: line.slice(0, line.indexOf(CENSOR)) }, { hidden: "file" }];
  return line.split(CENSOR).flatMap((text, i): LinePart[] => [...(i ? [{ hidden: "value" as const }] : []), ...(text ? [{ text }] : [])]);
}

/** The file an activity block is about, from its first line as the engine's watcher writes it ("Reading x", "Writing x (3 lines)"). */
export const blockFile = (head: string) => /^(?:Reading|Writing|Editing) (\S+)/.exec(head)?.[1];
