import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { CHECK_MAX, type CheckCode, type CheckPlace } from "@starterkit/shared/aidlc/security-check";
import { CENSOR } from "@starterkit/shared/log-redact";
import { censor, KEY } from "./activity";
import { secretLooking } from "./patch";

/**
 * The few lines of code people see beside what a security check does (PRD 19.9). They are read from the copy, never the source,
 * and only once every secret the scanner knows is blanked there and a second look found none (`open`). What stands on them is
 * censored once more for what no scanner knows: a value beside a name like password, and whatever has the shape of a key. A
 * password that has neither can still be read, as it can by whoever may open the report's file; so nothing is shown when `open`
 * is false, and nothing ever of a file that keeps secrets.
 */
const KEEPS = [/^\.(npmrc|netrc|pgpass|htpasswd|git-credentials|dockercfg|my\.cnf)$/i, /^id_(rsa|dsa|ecdsa|ed25519)/i, /\.(ppk|jks|keystore|kdbx|asc|gpg|ovpn|tfvars|tfstate|env)(\.|$)/i, /passw|kubeconfig|service[-_]?account/i];
export const keepsSecrets = (file: string): boolean => { const name = path.posix.basename(file); return secretLooking(name) || KEEPS.some((re) => re.test(name)); };

const NAME = `(?:${KEY}|sandi|passcode|\\bpin\\b)`;
/** Beside these every quoted word goes. Not beside "auth": that is what half of the code a check points at is about, and a value set to it is censored anyway. */
const NAMED = /pass(?:word|wd|phrase|code)|pwd|secret|token|api[_-]?key|private[_-]?key|credential|sandi|\bpin\b/i, OPEN = new RegExp(`${NAME}[\\w.\\-"'\`\\])]{0,64}\\s*(?:[:=(,]|=>)\\s*$`, "i");
const COMPARED = new RegExp(`(${NAME}[\\w.\\-"'\`\\])]{0,64}\\s*[:=!<>]{1,3}\\s*)(["'\`])(?:(?!\\2)[^\\\\]|\\\\.){1,500}\\2`, "gi");
/** One quoted value without a space in it: beside a secret's name it may be the secret. */
const WORD = /(["'`])(?:(?!\1)[^\s\\]|\\.){1,500}\1/g;
/** What a key looks like whatever kind it is: long and mixed, or long and hexadecimal. */
const SHAPES = [/(?<![\w/+-])(?=[\w+/=-]{0,500}\d)(?=[\w+/=-]{0,500}[a-z])(?=[\w+/=-]{0,500}[A-Z])[\w+/=-]{24,}/g, /\b[0-9a-f]{32,}\b/gi];
/** What was blanked in the copy: a run of x. */
const BLANKED = /x{4,}/g;
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;
/** Read this far into a line; no more than CHECK_MAX.codeLine of it is shown, so what is cut here can't be a shown half of a key. */
const LINE_READ = 4_000, FILE_READ = 1_000_000, BEFORE = 8;

/** One line as people may see it. `before`: the line above, which may hold the name whose value is here. */
export function safeLine(line: string, before = ""): string {
  let t = line.slice(0, LINE_READ).replace(HIDDEN, "").replace(BLANKED, CENSOR);
  t = censor(t.replace(COMPARED, `$1${CENSOR}`));
  if (NAMED.test(t) || OPEN.test(before.slice(-LINE_READ).trimEnd())) t = t.replace(WORD, CENSOR);
  for (const re of SHAPES) t = t.replace(re, CENSOR);
  t = t.toWellFormed();
  return t.length > CHECK_MAX.codeLine ? `${t.slice(0, CHECK_MAX.codeLine - 1).toWellFormed()}…` : t;
}

export interface Excerpts {
  /** Remembers the place, and gives the lines around it. */
  flagged: (p: CheckPlace) => CheckCode;
  /** The lines the agent asked for, from the place a scanner points at when it is among them. */
  read: (file: string, from: number | null, to: number | null) => CheckCode;
}
/** `files`: what the copy holds; anything else is not shown. */
export function excerptsOf(code: string, files: readonly string[], open: boolean): Excerpts {
  const known = new Set(files), at = new Map<string, number[]>();
  let left: number = CHECK_MAX.excerpts;
  const show = (file: string, from: number, last: number): CheckCode => {
    if (!open || left <= 0 || !known.has(file) || keepsSecrets(file)) return null;
    const full = path.join(code, file);
    let text: string;
    try { if (statSync(full).size > FILE_READ) return null; text = readFileSync(full, "utf8"); } catch { return null; }
    if (text.includes("\u0000")) return null;
    const lines = text.split("\n"), end = Math.min(last, lines.length, from + CHECK_MAX.codeLines - 1);
    if (from > end) return null;
    left--;
    // A private key runs over many lines, each of which says nothing of it: its lines are known from the whole file.
    const inKey = new Set<number>();
    for (let n = 0, going = false; n < end; n++) {
      if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(lines[n]!)) going = true;
      if (going) inKey.add(n);
      if (/-----END [A-Z ]*PRIVATE KEY/.test(lines[n]!)) going = false;
    }
    return { from, lines: Array.from({ length: end - from + 1 }, (_, i) => { const n = from - 1 + i; return inKey.has(n) ? CENSOR : safeLine(lines[n]!, lines[n - 1]); }) };
  };
  return {
    flagged(p) {
      if (p.line === null || p.commit !== null) return null;
      at.set(p.file, [...(at.get(p.file) ?? []), p.line]);
      return show(p.file, Math.max(1, p.line - BEFORE), Infinity);
    },
    read(file, from, to) {
      const first = from ?? 1, last = to ?? Infinity, near = (at.get(file) ?? []).filter((l) => l >= first && l <= last).sort((a, b) => a - b)[0];
      return show(file, near === undefined ? first : Math.max(first, near - BEFORE), last);
    },
  };
}
