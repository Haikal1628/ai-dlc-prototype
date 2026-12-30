import "server-only";
import { apiError, csrfFailed } from "./api";
import { backend, relay, v1Path } from "./backend";
import { CSRF_HEADER, csrfOk } from "./csrf";
import { getSession } from "./session";
import { cleanName } from "@starterkit/shared/aidlc/attachments";

/** The API refuses bigger bodies too (64 KB); checked here so they never cross. */
const MAX_BODY = 64 * 1024;

/** The request body, or null when it is over MAX_BODY (read chunk by chunk: a huge body is never held whole). */
export async function bodyOf(req: Request): Promise<Blob | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of req.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks);
}

/** 400 for a body over MAX_BODY (the API's own answer to it). */
export const tooLarge = () => apiError(400, "bad_request", "A request parameter has an unsupported value.");

/** A request's attached file (F-A7, design ruling 23 Dec 2026): one raw file per POST to this exact path, 10 MB. */
export const UPLOAD_MAX = 10 * 1024 * 1024;
const UPLOAD_PATH = /^\/api\/spaces\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/aidlc\/attachments$/;
/** The upload's exact path, matched on the raw URL like the run stream: POST, no query, no trailing slash, no encoding. */
export function isUpload(req: Request): boolean {
  if (req.method !== "POST") return false;
  const u = new URL(req.url);
  return u.search === "" && UPLOAD_PATH.test(u.pathname);
}
/**
 * The file's name for the API, built and never copied: URL-encoded text (at most 1 KB) that decodes, cleaned like the API
 * cleans it, encoded again. Anything else sends no name, and the API refuses the file in words.
 */
export function uploadName(raw: string | null): string | null {
  if (!raw || raw.length > 1_024 || !/^[A-Za-z0-9%._~!*'()-]+$/.test(raw)) return null;
  let name: string;
  try {
    name = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const clean = cleanName(name);
  return clean ? encodeURIComponent(clean) : null;
}
/**
 * The upload's body, streamed on and counted while it is read: past 10 MB the stream fails and `over()` says so. A
 * declared Content-Length over it is refused before the API is called (the caller checks `declaredOver`).
 */
function countedBody(req: Request): { body: ReadableStream<Uint8Array>; over: () => boolean } {
  let size = 0, over = false;
  const body = (req.body ?? new ReadableStream<Uint8Array>({ start: (c) => c.close() })).pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, c) {
      size += chunk.byteLength;
      if (size > UPLOAD_MAX) {
        over = true;
        c.error(new RangeError("upload over 10 MB"));
        return;
      }
      c.enqueue(chunk);
    },
  }));
  return { body, over: () => over };
}

/**
 * The catch-all `/api/*` route (app/api/[...path]): the browser's request, sent on to the API at `/v1/*`.
 * In order: a path outside v1Path's shape → 404; a full session (token + CSRF) and a mutation without the matching
 * `x-csrf-token` → 403 `csrf`, never forwarded; a body over 64 KB → 400; then method, query and body go to the API with
 * the session token. Without a session the request still goes, without a bearer, so the API decides its 400 or 401.
 * The answer comes back as it is (relay); a 401 for a full session clears the cookie.
 */
export async function forward(req: Request): Promise<Response> {
  const path = v1Path(req.url);
  if (!path) return apiError(404, "not_found", "This page doesn't exist or was deleted.");
  const s = await getSession();
  const token = s.token && s.csrf ? s.token : null;
  const mutation = req.method !== "GET" && req.method !== "HEAD"; // Next answers HEAD with the GET handler
  if (mutation && token && !csrfOk(req.headers.get(CSRF_HEADER), s.csrf)) return csrfFailed();
  if (isUpload(req)) {
    // Session and CSRF are checked above; the body is read only now, and only as it streams to the API.
    if (Number(req.headers.get("content-length") ?? 0) > UPLOAD_MAX) return tooLarge();
    const counted = countedBody(req);
    const name = uploadName(req.headers.get("x-attachment-name"));
    const res = await backend(path, {
      method: "POST", body: counted.body, contentType: req.headers.get("content-type") ?? "application/octet-stream", token, req,
      upload: { ...(name ? { name } : {}), over: counted.over },
    });
    if (counted.over()) {
      await res.body?.cancel();
      return tooLarge();
    }
    if (res.status === 401 && token) s.destroy();
    return relay(res);
  }
  const body = mutation ? await bodyOf(req) : null;
  if (mutation && !body) return tooLarge();
  const sent = body?.size ? body : null;
  const res = await backend(path, {
    method: req.method, body: sent, contentType: sent ? (req.headers.get("content-type") ?? "application/json") : undefined, token, req,
    unattended: !mutation && req.headers.get("x-unattended") === "1",
  });
  if (res.status === 401 && token) s.destroy();
  return relay(res);
}
