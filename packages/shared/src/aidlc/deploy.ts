/**
 * Deploy settings of a target project (`.aidlc/project.json` `deploy`, read from `main`; kontrak G3 section 6) and the
 * facts the deploy steps record: the readiness check before the test server starts (section 8) and each health check.
 * Pure: no I/O. The engine reads the file and the secret store; the web shows "No deploy set up" with the same rules.
 *
 * Commands are argument lists, never a shell line. The test server answers on 127.0.0.1 only. Secrets are names only:
 * their values live in the engine's secret store, never in the repo or a log. A problem names the key, never its value.
 */

export interface DeployCommand { command: string[] }
export interface DeployTarget extends DeployCommand { health: string }
export interface Deploy {
  staging: DeployTarget;
  production: DeployTarget & { secrets: string[] };
  rollback?: DeployCommand;
  healthTimeoutSec: number;
}
/**
 * A test server per run before G2 (kontrak-agent-0.79 section 5): its command and the health path the engine checks on
 * the port it gives (`PORT`), on 127.0.0.1. Optional; on its own it sets up no deploy after the merge (G3).
 */
/** `account`: the sign-in name people use on the test server (PRD 1.10, "Sign in as …"); a name only, never a password. */
export interface Preview { command: string[]; health: string; account?: string }
export const PREVIEW_ACCOUNT_MAX = 120;
/**
 * A sign-in name as people read it: trimmed, on one line, within the cap, with no control, line or paragraph separator, or
 * direction-changing character (which would turn "Sign in as …" around).
 */
export const validAccount = (x: unknown): x is string =>
  typeof x === "string" && x !== "" && x === x.trim() && x.length <= PREVIEW_ACCOUNT_MAX && !/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(x);
export type PreviewRead = { ok: true; preview: Preview; healthTimeoutSec: number } | { ok: false; problem: string };
const MAX_PATH = 200;
/** `null` from `deployOf`: the project has no `deploy` key, so a run ends at the merge ("This project has no deploy set up"). */
export type DeployRead = { ok: true; deploy: Deploy } | { ok: false; problem: string };

export const DEPLOY_DEFAULT_TIMEOUT_SEC = 60;
export const DEPLOY_MAX_TIMEOUT_SEC = 600;
const MAX_ARGS = 50, MAX_ARG = 500, MAX_URL = 500, MAX_SECRETS = 20;
/** An environment variable name: what the engine's secret store hands to the production command. */
const SECRET_NAME = /^[A-Z_][A-Z0-9_]{0,63}$/;
/**
 * Names the production command may never receive from the secret store: they change how a program or the shell runs
 * (PATH, preloads, runtime options), or they are the engine's own keys. A project's settings are written by agents and
 * reviewed at G2; this list holds even if a review misses it.
 */
const RESERVED_SECRET = new RegExp(`^(${[
  // the shell and the program loader
  "PATH", "PATHEXT", "HOME", "SHELL", "IFS", "ENV", "BASH_ENV", "CDPATH", "PS4", "COMSPEC", "SYSTEMROOT", "WINDIR", "TMP", "TEMP", "TMPDIR",
  "LD_\\w*", "DYLD_\\w*",
  // runtimes and their options
  "NODE_\\w*", "BUN_\\w*", "NPM_CONFIG_\\w*", "PYTHON\\w*", "PERL5OPT", "RUBYOPT", "JAVA_TOOL_OPTIONS", "_JAVA_OPTIONS",
  // the network and TLS
  "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "SSL_\\w*",
  // git and the engine's own
  "GIT_\\w*", "SSH_\\w*", "GH_\\w*", "GITHUB_\\w*", "AIDLC_\\w*", "ANTHROPIC_\\w*", "CLAUDE_\\w*",
].join("|")})$`);
const MAX_MS = 3_600_000, MAX_CHECKS = 10_000, MAX_PROBLEM = 300;
const FILE = ".aidlc/project.json";
/** A deploy key's value: under 4 characters it could not be hidden in a deploy command's output (the engine's `mask`). */
export const DEPLOY_KEY_MIN = 4, DEPLOY_KEY_MAX = 8000;
/** Whether a deploy key may have this name: the same rule the settings are read with. */
export const deployKeyName = (name: string): boolean => SECRET_NAME.test(name) && !RESERVED_SECRET.test(name);

class Problem extends Error {}
const fail = (key: string, why: string): never => { throw new Problem(`${FILE}: deploy${key ? `.${key}` : ""} ${why}`); };
const validNames = (list: unknown[]): boolean => {
  for (let i = 0; i < list.length; i++) if (typeof list[i] !== "string" || !SECRET_NAME.test(list[i] as string)) return false;
  return true;
};
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** A key the file holds is quoted only when it is a plain name: a problem text never carries a line break or a long value. */
const PLAIN_KEY = /^[A-Za-z0-9_]{1,40}$/;
function only(o: Record<string, unknown>, key: string, allowed: readonly string[]) {
  const extra = Object.keys(o).find((k) => !allowed.includes(k));
  if (extra === undefined) return;
  if (PLAIN_KEY.test(extra)) fail(key ? `${key}.${extra}` : extra, "is not a deploy setting");
  fail(key, "holds a key that is not a deploy setting");
}
function commandOf(x: unknown, key: string): string[] {
  if (!Array.isArray(x) || !x.length || x.length > MAX_ARGS) fail(key, `must be a list of 1 to ${MAX_ARGS} arguments, such as ["bun", "run", "deploy"]`);
  const args = x as unknown[], out: string[] = [];
  // An index loop, not `every`: a list with a hole is refused too.
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (typeof a !== "string" || a.trim() === "" || a !== a.trim() || a.length > MAX_ARG || /[\0\r\n]/.test(a)) {
      fail(key, `must hold non-empty arguments of at most ${MAX_ARG} characters, one line each, without spaces around them`);
    }
    out.push(a as string);
  }
  return out;
}
/**
 * Why a health address is refused, or null. `local`: the test server's, http://127.0.0.1 only. The address is kept
 * normalized (`URL.href`), so 127.1 or 0x7f.0.0.1 are read as 127.0.0.1 and the length is checked on what is stored.
 * No user name, password, query or fragment: a health address never carries a key into the run log.
 */
function urlProblem(x: unknown, local: boolean): string | null {
  if (typeof x !== "string" || !x.trim() || x.length > MAX_URL) return "must be an address";
  let u: URL | null = null;
  try { u = new URL(x); } catch { u = null; }
  if (!u || u.href.length > MAX_URL) return "must be an address";
  if (u.username || u.password) return "must not hold a user name or a password";
  if (u.search || u.hash || x.includes("?") || x.includes("#")) return "must not hold a query or a fragment";
  if (local) {
    if (u.protocol !== "http:" || u.hostname !== "127.0.0.1") return "must be an http://127.0.0.1 address: the test server answers on this computer only";
  } else if (u.protocol !== "http:" && u.protocol !== "https:") return "must be an http or https address";
  if (u.port === "0") return "must not use port 0";
  return null;
}
/** This computer under any of its names: 127.0.0.0/8 (URL writes every IPv4 form dotted), localhost, 0.0.0.0, ::1, ::. */
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|localhost|0\.0\.0\.0|\[::1?\]|\[::ffff:(7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0)\])$/i;
const portOf = (u: URL) => u.port || (u.protocol === "https:" ? "443" : "80");
/** Production would be answered by the test server: on this computer under any name, on the test server's port. */
function sameLocalServer(staging: string, production: string): boolean {
  const s = new URL(staging), p = new URL(production);
  return LOOPBACK.test(p.hostname.replace(/\.$/, "")) && portOf(p) === portOf(s);
}
function urlOf(x: unknown, key: string, local: boolean): string {
  const p = urlProblem(x, local);
  if (p) fail(key, p);
  return new URL(x as string).href;
}
function targetOf(x: unknown, key: "staging" | "production"): DeployTarget & { secrets: string[] } {
  if (!isObject(x)) return fail(key, "must be set, with a command and a health address");
  only(x, key, key === "production" ? ["command", "health", "secrets"] : ["command", "health"]);
  const command = commandOf(x.command, `${key}.command`), health = urlOf(x.health, `${key}.health`, key === "staging");
  if (key === "staging") return { command, health, secrets: [] };
  const list = x.secrets === undefined ? [] : x.secrets;
  if (!Array.isArray(list) || list.length > MAX_SECRETS || !validNames(list)) {
    fail("production.secrets", `must be a list of at most ${MAX_SECRETS} names such as DEPLOY_TOKEN (capital letters, digits and _)`);
  }
  const secrets = list as string[];
  if (new Set(secrets).size !== secrets.length) fail("production.secrets", "names a secret twice");
  const reserved = secrets.find((s) => RESERVED_SECRET.test(s));
  if (reserved) fail("production.secrets", `may not name ${reserved}: it changes how programs run, or it is the engine's own`);
  return { command, health, secrets: [...secrets] };
}

/**
 * The `deploy` value of a project's settings: null when absent, else the settings or the first problem in words.
 * Unknown keys are refused, so a misspelt `rollback` never turns the rollback off without a word.
 */
export function deployOf(x: unknown): DeployRead | null {
  if (x === undefined) return null;
  try {
    if (!isObject(x)) fail("", "must be an object with staging and production");
    const o = x as Record<string, unknown>;
    only(o, "", ["staging", "production", "rollback", "healthTimeoutSec", "preview"]);
    // A test server per run alone (section 5) sets up no deploy after the merge.
    if (o.staging === undefined && o.production === undefined && o.rollback === undefined && o.preview !== undefined) return null;
    const staging = targetOf(o.staging, "staging"), production = targetOf(o.production, "production");
    let rollback: DeployCommand | undefined;
    if (o.rollback !== undefined) {
      if (!isObject(o.rollback)) fail("rollback", "must be an object with a command");
      only(o.rollback as Record<string, unknown>, "rollback", ["command"]);
      rollback = { command: commandOf((o.rollback as Record<string, unknown>).command, "rollback.command") };
    }
    if (sameLocalServer(staging.health, production.health)) {
      fail("production.health", "must not be on the test server's address: a test server left running would answer for production");
    }
    const t = o.healthTimeoutSec === undefined ? DEPLOY_DEFAULT_TIMEOUT_SEC : o.healthTimeoutSec;
    if (typeof t !== "number" || !Number.isInteger(t) || t < 1 || t > DEPLOY_MAX_TIMEOUT_SEC) fail("healthTimeoutSec", `must be a whole number of seconds from 1 to ${DEPLOY_MAX_TIMEOUT_SEC}`);
    return { ok: true, deploy: { staging: { command: staging.command, health: staging.health }, production, ...(rollback ? { rollback } : {}), healthTimeoutSec: t as number } };
  } catch (e) {
    if (e instanceof Problem) return { ok: false, problem: e.message };
    throw e;
  }
}

/**
 * The `deploy.preview` value: null when the project has none (no test server per run, nothing changes), else the
 * settings or the first problem in words. The health is a path: the address is the engine's (127.0.0.1, its own port).
 */
export function previewOf(x: unknown): PreviewRead | null {
  if (!isObject(x) || x.preview === undefined) return null;
  try {
    const p = x.preview;
    if (!isObject(p)) return fail("preview", "must be an object with a command and a health path");
    // No password key: one is refused by name, and its value is never read, carried or said.
    only(p, "preview", ["command", "health", "account"]);
    const a = p.account;
    if (a !== undefined && !(typeof a === "string" && validAccount(a.trim()))) {
      fail("preview.account", `must be a sign-in name on one line, at most ${PREVIEW_ACCOUNT_MAX} characters`);
    }
    const command = commandOf(p.command, "preview.command");
    const h = p.health;
    if (typeof h !== "string" || !h.startsWith("/") || h.startsWith("//") || h.length > MAX_PATH || /[\s?#\\]/.test(h)) {
      fail("preview.health", `must be a path such as /health (at most ${MAX_PATH} characters, no query): the engine gives the address`);
    }
    const t = x.healthTimeoutSec === undefined ? DEPLOY_DEFAULT_TIMEOUT_SEC : x.healthTimeoutSec;
    if (typeof t !== "number" || !Number.isInteger(t) || t < 1 || t > DEPLOY_MAX_TIMEOUT_SEC) fail("healthTimeoutSec", `must be a whole number of seconds from 1 to ${DEPLOY_MAX_TIMEOUT_SEC}`);
    return { ok: true, preview: { command, health: h as string, ...(typeof a === "string" ? { account: a.trim() } : {}) }, healthTimeoutSec: t as number };
  } catch (e) {
    if (e instanceof Problem) return { ok: false, problem: e.message };
    throw e;
  }
}

// ---------------------------------------------------------------- what the deploy steps record

/**
 * The readiness check before the test server starts (kontrak G3 section 8): the settings parse, and every secret the
 * production command names has a value in the engine's secret store. Names only, never values.
 */
/** `problem`: why the settings are not valid (deployOf's words, which name keys, never values); only when `config` is false. */
export interface Readiness { config: boolean; secrets: { name: string; set: boolean }[]; problem?: string }
export const readinessOk = (r: Readiness): boolean => r.config && r.secrets.every((s) => s.set);
/** The check from the settings read and the secret store's answer for one name (`has`); the engine passes its store. */
/** A problem as the log keeps it: one line, at most 300 characters, whatever the caller passed (an engine error included). */
const cleanProblem = (p: string) => {
  const one = p.replace(/[\0-\x1f\x7f]+/g, " ").trim();
  return one.length > MAX_PROBLEM ? `${one.slice(0, MAX_PROBLEM - 1)}…` : one;
};
export function readinessOf(read: DeployRead, has: (name: string) => boolean): Readiness {
  if (!read.ok) return { config: false, secrets: [], problem: cleanProblem(read.problem) };
  return { config: true, secrets: read.deploy.production.secrets.map((name) => ({ name, set: has(name) })) };
}
/** The readiness in one sentence, for the run log and the park card: what is missing, by name. */
export function readinessText(r: Readiness): string {
  if (!r.config) return `The deploy settings are not valid.${r.problem ? ` ${/[.!?…]$/.test(r.problem) ? r.problem : `${r.problem}.`}` : ""}`;
  const missing = r.secrets.filter((s) => !s.set).map((s) => s.name);
  const keys = r.secrets.length ? `Deploy keys set: ${r.secrets.length - missing.length} of ${r.secrets.length}.` : "No deploy key needed.";
  if (!missing.length) return `Deploy settings valid. ${keys}`;
  const named = missing.length === 1 ? `The deploy key ${missing[0]} is not set.` : `The deploy keys ${missing.join(", ")} are not set.`;
  return `Deploy settings valid. ${keys} ${named}`;
}
export function validReadiness(x: unknown): Readiness | null {
  if (!isObject(x) || typeof x.config !== "boolean" || !Array.isArray(x.secrets) || x.secrets.length > MAX_SECRETS) return null;
  const secrets = x.secrets as unknown[];
  for (let i = 0; i < secrets.length; i++) {
    const s = secrets[i];
    if (!isObject(s) || typeof s.name !== "string" || !SECRET_NAME.test(s.name) || typeof s.set !== "boolean") return null;
  }
  const names = (secrets as { name: string }[]).map((s) => s.name);
  if (new Set(names).size !== names.length || (!x.config && secrets.length)) return null;
  if (x.problem !== undefined && (x.config || typeof x.problem !== "string" || x.problem.length > MAX_PROBLEM || /[\0\r\n]/.test(x.problem))) return null;
  const out: Readiness = { config: x.config, secrets: (secrets as { name: string; set: boolean }[]).map((s) => ({ name: s.name, set: s.set })) };
  if (typeof x.problem === "string") out.problem = x.problem;
  return out;
}

/**
 * One health check of the test server or production: the address, the last HTTP status (null: no answer), how long the
 * last call took, whether it passed, and how many calls it took. A pass is a 2xx answer within the timeout.
 */
export type HealthTarget = "staging" | "production";
export interface Health { target: HealthTarget; url: string; status: number | null; ms: number; ok: boolean; checks: number }
export const healthPassed = (status: number | null): boolean => status != null && status >= 200 && status < 300;
/** A recorded check holds the address rules of the settings (the test server's on 127.0.0.1) and sane numbers. */
export function validHealth(x: unknown): Health | null {
  if (!isObject(x) || (x.target !== "staging" && x.target !== "production")) return null;
  if (urlProblem(x.url, x.target === "staging") || new URL(x.url as string).href !== x.url) return null;
  const n = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
  if (!(x.status === null || (n(x.status, 599) && (x.status as number) >= 100))) return null;
  if (!n(x.ms, MAX_MS) || !n(x.checks, MAX_CHECKS) || (x.checks as number) < 1 || typeof x.ok !== "boolean") return null;
  // A pass is a 2xx answer: a line that says otherwise cannot dress a failure up as healthy.
  if (x.ok !== healthPassed(x.status as number | null)) return null;
  return { target: x.target, url: x.url as string, status: x.status as number | null, ms: x.ms as number, ok: x.ok, checks: x.checks as number };
}
export function healthText(h: Health): string {
  const where = h.target === "staging" ? "The test server" : "Production";
  const answer = h.status == null ? "did not answer" : `answered ${h.status}`;
  return `${where} ${answer} at ${h.url} after ${h.checks} check${h.checks === 1 ? "" : "s"} (last ${h.ms} ms).${h.ok ? "" : " Not healthy."}`;
}

/**
 * Why a release did not start (PRD 19.6 R-1): found before anything in production changed, so the run waits at G3 again and
 * nothing is rolled back. `address`: a program that is not this project's live app answers there; `project` when it is the
 * live app of another project of this computer (R-2), by its id. `keys`: names only, never values.
 */
export type ReleaseBlock = { kind: "address"; address: string; project?: { id: string; name: string } } | { kind: "keys"; keys: string[] };
const PROJECT_ID = /^[0-9a-zA-Z-]{1,64}$/;
export function validReleaseBlock(x: unknown): ReleaseBlock | null {
  if (!isObject(x)) return null;
  if (x.kind === "keys") return Array.isArray(x.keys) && x.keys.length > 0 && x.keys.length <= MAX_SECRETS && validNames(x.keys) ? { kind: "keys", keys: [...(x.keys as string[])] } : null;
  if (x.kind !== "address" || urlProblem(x.address, false) || new URL(x.address as string).href !== x.address) return null;
  if (x.project === undefined) return { kind: "address", address: x.address as string };
  const p = x.project;
  if (!isObject(p) || typeof p.id !== "string" || !PROJECT_ID.test(p.id) || typeof p.name !== "string" || p.name !== p.name.trim() || !p.name || p.name.length > MAX_PROBLEM || /[\0-\x1f\x7f]/.test(p.name)) return null;
  return { kind: "address", address: x.address as string, project: { id: p.id, name: p.name } };
}
/** The block in words for the run log: what stands in the way, and that production is as it was. */
export function releaseBlockText(b: ReleaseBlock): string {
  const why = b.kind === "keys" ? (b.keys.length === 1 ? `The deploy key ${b.keys[0]} is not set.` : `The deploy keys ${b.keys.join(", ")} are not set.`)
    : b.project ? `The live app of ${b.project.name} uses this project's address, ${b.address}.` : `Another program on this computer uses this project's address, ${b.address}.`;
  return `${why} Nothing in production changed: once that is solved, release again.`;
}
