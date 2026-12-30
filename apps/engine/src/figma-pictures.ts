import { DESIGN_LIMITS } from "@starterkit/shared/aidlc/figma";
import { crc32 } from "node:zlib";

/**
 * The pictures of a design, downloaded by the engine and never by an agent (rancangan-figma.md, point 8). The address
 * comes out of Figma's own answer in the tool log; it is asked only over https on a Figma host, redirects included, with
 * no sign-in of ours, and what arrives is kept only when it is a whole PNG of a bounded size.
 */
export type Download = (url: string, signal: AbortSignal) => Promise<Response>;
/** No cookie or token goes along, and a redirect comes back to be checked instead of followed. */
export const download: Download = (url, signal) => fetch(url, { redirect: "manual", credentials: "omit", signal });

export const PICTURE_MAX_BYTES = DESIGN_LIMITS.bytes;
const MAX_SIDE = DESIGN_LIMITS.side, REDIRECTS = 3, DOWNLOAD_MS = 60_000;

/** The address when it is https on figma.com or a host under it, without a sign-in or a port of its own; else null. */
export function figmaAddress(text: string): URL | null {
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  const ours = u.hostname === "figma.com" || u.hostname.endsWith(".figma.com");
  return u.protocol === "https:" && ours && !u.port && !u.username && !u.password ? u : null;
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** The picture's size when `b` is one whole PNG (every chunk's checksum right, nothing after the end); else null. */
export function pngSize(b: Buffer): { width: number; height: number } | null {
  if (b.length < 8 || !b.subarray(0, 8).equals(SIGNATURE)) return null;
  let at = 8, size: { width: number; height: number } | null = null, data = false;
  while (at + 12 <= b.length) {
    const length = b.readUInt32BE(at), end = at + 12 + length;
    if (end > b.length || crc32(b.subarray(at + 4, end - 4)) !== b.readUInt32BE(end - 4)) return null;
    const type = b.toString("latin1", at + 4, at + 8);
    if (!size) {
      if (type !== "IHDR" || length !== 13) return null;
      size = { width: b.readUInt32BE(at + 8), height: b.readUInt32BE(at + 12) };
      if ([size.width, size.height].some((n) => n < 1 || n > MAX_SIDE)) return null;
    }
    if (type === "IDAT") data = true;
    if (type === "IEND") return data && end === b.length ? size : null;
    at = end;
  }
  return null;
}

/** The body, counted while it is read: null once it passes the limit, whatever Content-Length says. */
async function bounded(r: Response): Promise<Buffer | null> {
  if (Number(r.headers.get("content-length") ?? 0) > PICTURE_MAX_BYTES || !r.body) return null;
  const parts: Uint8Array[] = [], reader = r.body.getReader();
  for (let total = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts);
    total += value.length;
    if (total > PICTURE_MAX_BYTES) { await reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
}

export type Fetched = { ok: true; bytes: Buffer; width: number; height: number } | { ok: false; why: string };
/** One picture. `why` never holds the address: it works for anyone who has it while it lasts. */
export async function fetchPicture(address: string, get: Download): Promise<Fetched> {
  const no = (why: string): Fetched => ({ ok: false, why });
  try {
    const signal = AbortSignal.timeout(DOWNLOAD_MS);
    let url = figmaAddress(address);
    for (let hop = 0; hop <= REDIRECTS; hop++) {
      if (!url) return no(hop ? "Figma sent the download on to an address outside Figma." : "The download address is not on Figma.");
      const r = await get(url.href, signal);
      if (r.status >= 300 && r.status < 400) {
        await r.body?.cancel().catch(() => {});
        const to = r.headers.get("location");
        url = to && URL.canParse(to, url.href) ? figmaAddress(new URL(to, url).href) : null;
        continue;
      }
      if (r.status !== 200) { await r.body?.cancel().catch(() => {}); return no(`Figma answered ${r.status}.`); }
      const bytes = await bounded(r);
      if (!bytes) return no("The picture is empty or over 10 MB.");
      const size = pngSize(bytes);
      return size ? { ok: true, bytes, ...size } : no("What arrived is not a whole PNG.");
    }
    return no("Figma sent the download on too many times.");
  } catch (e) {
    return no(`The download failed (${e instanceof Error ? e.name : "unknown"}).`);
  }
}
