import { CENSOR, maskText } from "@starterkit/shared/log-redact";
import { secretLooking } from "./patch";

/**
 * The censor between an agent's live activity and anyone watching it from outside the engine (PRD 12.11 "PoC nyata",
 * NFR-02; pesanan A5). A line shows what the agent reads, writes and says, so it can carry whatever a file holds: every
 * line passes here before `EngineOptions.onActivity` gets it. Built on the log's rules (`log-redact.ts`: the OTP shapes and
 * the secret field names) and wider, since this is file content, not a log object. It errs on the side of hiding: a value
 * that only looks like a secret is censored too.
 */
const KEY = "(?:pass(?:word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|auth(?:orization)?|cookie|csrf|credential|otpauth)";
const RULES: [RegExp, string][] = [
  // "Authorization: Bearer <token>", "Basic <base64>"
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, `$1 ${CENSOR}`],
  // the password of a URL: scheme://user:password@host
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):[^\s@/]+@/gi, `$1:${CENSOR}@`],
  // a secret-named key and its value: API_KEY=..., "password": "...", token: '...'. A call such as getToken() is code, not a value.
  [new RegExp(`((?:["']?[\\w.-]*${KEY}[\\w.-]*["']?)\\s*[:=]\\s*)(?:"[^"\\n]*"|'[^'\\n]*'|[^\\s"',;(){}<>]{4,}(?=$|[\\s,;]))`, "gim"), `$1${CENSOR}`],
  // token shapes: GitHub, API keys starting sk-, Slack, AWS access key ids, JWTs. Short on purpose: the first part of a
  // token cut between two blocks is censored too (its second part has no shape of its own, so nothing here can know it).
  // Only sk- needs a word start ("task-list"); the others are censored glued to other text too
  [/(?:gh[pousr]_[A-Za-z0-9]{4,}|github_pat_[A-Za-z0-9_]{4,}|\bsk-[A-Za-z0-9_-]{8,}|xox[abprs]-[A-Za-z0-9-]{4,}|AKIA[0-9A-Z]{4,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g, CENSOR],
  // a private key, to its end or the end of what is shown
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, CENSOR],
  // personal data: email addresses, and phone numbers written with a country code or a leading 0
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b/g, CENSOR],
  [/(?<![\w.-])(?:\+\d{1,3}[\s-]?|0)\d[\d\s().-]{6,}\d(?!\w)/g, CENSOR],
];
/** The file a block is about, from its first line as `agentWatcher` writes it ("Reading x", "Writing x (3 lines)"). */
const ABOUT = /^(?:Reading|Writing|Editing) (\S+)/;

/** One activity block (a header line, then what it shows), safe to leave the engine. */
export function redactActivity(block: string): string {
  const [head = "", ...rest] = block.split("\n");
  const file = ABOUT.exec(head)?.[1];
  // A secret-looking file's content can hold values no pattern knows: its header stays, nothing of it is shown.
  if (file && secretLooking(file)) return rest.length ? `${head}\n  ${CENSOR}` : head;
  let out = maskText(block);
  for (const [re, by] of RULES) out = out.replace(re, by);
  return out;
}
