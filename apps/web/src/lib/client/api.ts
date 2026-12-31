import { signInHref } from "@starterkit/ui/lib/safe-path";
import type { ApiErrorBody } from "@starterkit/shared/contracts/common";
import { fillWords } from "@/lib/shared/words/fill";
import { unattended } from "./attended";

/**
 * `message` is what a screen shows; `original` is what the server wrote, in English, where that differs (`setFailWords`).
 * `exact`: the server named its own reason, so `message` says that and not only what the code means.
 */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly original: string = message, readonly exact = false) {
    super(message);
    this.name = "ApiError";
  }
}

/** The record asked for doesn't exist (404): final, so detail screens don't retry it and show their not-found state. */
export const isNotFound = (e: unknown): boolean => e instanceof ApiError && e.status === 404;
/** A refetch denied access: cached data must no longer be shown. */
export const isAccessDenied = (e: unknown): boolean => e instanceof ApiError && e.status === 403;
/** React Query `retry` for a detail query: once for anything but a 404. */
export const retryUnlessNotFound = (failures: number, e: Error): boolean => !isNotFound(e) && failures < 1;

type FailWords = { lang: string; words: Readonly<Partial<Record<string, string>>> };
let failWords: FailWords | null = null;
/**
 * The page's words for a failed call, handed over by the signed-in layout (`FailWords`, features/aidlc/i18n): `fail.<code>`
 * for each error code and the refusals' own (`refusal.<name>`, `location.problem.<name>`). Null (the starter kit's pages):
 * as the server wrote it. Set here once, so every screen, dialog and toast that shows a failure says it in the page's
 * language.
 */
export function setFailWords(w: FailWords | null): void {
  failWords = w;
}

/** An error answer in the page's language: the refusal's own sentence, else its code's. In English the server's is the exact one. */
function said(status: number, { code, message, reason }: Partial<ApiErrorBody["error"]>): string {
  const w = failWords?.words, own = reason && w?.[reason.key];
  if (!w) return message ?? `HTTP ${status}`;
  if (failWords!.lang === "en" && message) return message;
  return own ? fillWords(own, reason.values) : w[`fail.${code}`] ?? w["fail.internal"]!;
}

/** What a screen shows for a failed call: an answered one's message (`said`), else that the server can't be reached. */
export function errorText(e: unknown): string {
  return e instanceof ApiError ? e.message : failWords?.words["fail.unreachable"] ?? "The server can't be reached. Check your connection, then try again.";
}
/** No answer: said in words, since a dialog shows an error's own message. A call the page stopped itself stays an abort. */
function unreachable(e: unknown): never {
  throw (e as Error).name === "AbortError" ? e : new Error(errorText(null), { cause: e });
}

let csrfToken: string | null = null;

/** The signed-in layout hands the session's CSRF token here; every mutation then sends it as `x-csrf-token`. */
export function setCsrf(token: string | null): void {
  csrfToken = token;
}

/** Answers a call without the server: what `api()` gives back for that path and body. */
export type Answers = (path: string, init: RequestInit) => unknown;
let answers: Answers | null = null;
/**
 * The guided training (features/aidlc/training) shows the real screens with example content: while it is open every call is
 * answered in the page and nothing reaches the server. Null: calls go to the server as always. Set and cleared by the
 * training alone, together with the screens it shows.
 */
export function setAnswers(a: Answers | null): void {
  answers = a;
}
/** Calls are answered in the page now: a live connection has nothing to listen to. */
export const answeredHere = (): boolean => answers !== null;

/** Sign-in steps explain their own 401 (wrong credentials, expired step): no automatic redirect. */
const OWN_401 = /^\/api\/auth(\/|\?|$)/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** The browser talks only to same-origin `/api/*` (never the backend): anything else throws before a request is made. */
export function assertApiPath(path: string): void {
  if (!path.startsWith("/api/")) throw new Error("Path must start with /api/");
}

/** Call the app's API. 401 outside /api/auth → the sign-in page, returning here afterwards. Errors throw ApiError. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  assertApiPath(path);
  // A copy, as from the server: a screen that keeps an answer never sees it change afterwards.
  if (answers) return structuredClone(await answers(path, init)) as T;
  const method = (init.method ?? "GET").toUpperCase();
  // Headers in any form the Fetch API takes (object, tuple list, Headers instance); the caller's own values win.
  const headers = new Headers(init.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  if (csrfToken && !SAFE_METHODS.has(method) && !headers.has("x-csrf-token")) headers.set("x-csrf-token", csrfToken);
  if (SAFE_METHODS.has(method) && unattended()) headers.set("x-unattended", "1");
  const res = await fetch(path, { ...init, credentials: "same-origin", headers }).catch(unreachable);
  if (!res.ok) throw await apiFailure(res, path);
  return (await res.json().catch(() => ({}))) as T;
}

/** The ApiError for a failed answer; a 401 outside /api/auth first sends the browser to sign-in (returning here). */
export async function apiFailure(res: Response, path: string): Promise<ApiError> {
  const body = (await res.json().catch(() => ({}))) as { error?: Partial<ApiErrorBody["error"]> };
  if (res.status === 401 && !OWN_401.test(path) && typeof window !== "undefined") {
    window.location.assign(signInHref(window.location.pathname + window.location.search));
  }
  const e = body.error ?? {};
  return new ApiError(res.status, e.code ?? "error", said(res.status, e), e.message, !!e.reason);
}

/**
 * One file to the API as the raw body (a request's attached file, F-A7): same rules as `api()` (only `/api/*`, the CSRF
 * token, a 401 sends to sign-in), its name URL-encoded in X-Attachment-Name, and its progress (0 to 1) as it is sent,
 * which fetch can't report. `signal` aborts it; the server then removes what arrived.
 */
export function apiUpload<T>(path: string, file: File, o: { onProgress?: (done: number) => void; signal?: AbortSignal } = {}): Promise<T> {
  assertApiPath(path);
  if (answers) return Promise.reject(new Error(errorText(null)));
  return new Promise<T>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", path);
    x.withCredentials = true;
    x.setRequestHeader("content-type", file.type || "application/octet-stream");
    x.setRequestHeader("x-attachment-name", encodeURIComponent(file.name));
    if (csrfToken) x.setRequestHeader("x-csrf-token", csrfToken);
    x.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) o.onProgress?.(e.loaded / e.total); };
    x.onload = () => {
      const res = new Response(x.responseText || "{}", { status: x.status, headers: { "content-type": "application/json" } });
      if (x.status >= 200 && x.status < 300) void res.json().then((b) => resolve(b as T), () => resolve({} as T));
      else void apiFailure(res, path).then(reject);
    };
    x.onerror = () => reject(new TypeError("upload failed"));
    x.onabort = () => reject(new DOMException("The upload was stopped.", "AbortError"));
    o.signal?.addEventListener("abort", () => x.abort(), { once: true });
    x.send(file);
  });
}
