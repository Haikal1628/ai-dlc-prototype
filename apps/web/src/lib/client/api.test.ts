// @vitest-environment happy-dom
import { download } from "./download";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, assertApiPath, errorText, isNotFound, setCsrf, setFailWords } from "./api";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("api path guard", () => {
  it.each(["https://backend.example/api/x", "http://x", "//evil.example/api/x", "/users", "api/x", ""])("rejects %s", (p) => {
    expect(() => assertApiPath(p)).toThrow();
  });
  it("accepts /api/x", () => expect(() => assertApiPath("/api/x")).not.toThrow());
  it("api() throws before calling fetch", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await expect(api("https://backend.example/api/x")).rejects.toThrow(/\/api\//);
    expect(f).not.toHaveBeenCalled();
  });
  it("api() sends /api/ paths", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    await api("/api/x");
    expect(f).toHaveBeenCalledOnce();
  });
});

describe("api headers", () => {
  it("keeps headers given as a Headers instance or a tuple list, and adds the CSRF token on mutations", async () => {
    const f = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", f);
    setCsrf("tok");
    try {
      await api("/api/x", { method: "POST", headers: new Headers({ "x-extra": "1" }) });
      await api("/api/x", { method: "POST", headers: [["x-extra", "2"]] });
      await api("/api/x", { headers: { "content-type": "text/plain" } });
    } finally {
      setCsrf(null);
    }
    const sent = f.mock.calls.map((c) => new Headers((c as unknown as [string, RequestInit])[1].headers));
    expect(sent.map((h) => [h.get("x-extra"), h.get("x-csrf-token"), h.get("content-type")])).toEqual([
      ["1", "tok", "application/json"], ["2", "tok", "application/json"], [null, null, "text/plain"],
    ]);
  });
});

describe("a page nobody is at", () => {
  it("says so with what it reads by itself, until someone touches it or comes back to it; what a person sends always counts", async () => {
    const f = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", f);
    const start = Date.now(), now = vi.spyOn(Date, "now");
    const at = async (minutes: number, init?: RequestInit) => {
      now.mockReturnValue(start + minutes * 60_000);
      await api("/api/x", init);
      return new Headers((f.mock.calls.at(-1) as unknown as [string, RequestInit])[1].headers).get("x-unattended");
    };
    const touch = (minutes: number, event: string) => { now.mockReturnValue(start + minutes * 60_000); document.dispatchEvent(new Event(event)); };
    touch(0, "pointermove");
    expect([await at(1), await at(5), await at(6), await at(90)]).toEqual([null, null, "1", "1"]);
    expect(await at(91, { method: "POST" })).toBeNull();
    for (const [minutes, event] of [[100, "keydown"], [200, "wheel"], [300, "pointerdown"], [400, "visibilitychange"]] as const) {
      expect(await at(minutes)).toBe("1");
      touch(minutes, event);
      expect(await at(minutes + 1)).toBeNull();
    }
  });
});

describe("isNotFound", () => {
  it("is true only for a 404 ApiError", () => {
    expect(isNotFound(new ApiError(404, "not_found", "x"))).toBe(true);
    expect(isNotFound(new ApiError(403, "forbidden", "x"))).toBe(false);
    expect(isNotFound(new Error("404"))).toBe(false);
  });
});

describe("download", () => {
  it("refuses a path outside /api/ before calling fetch", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await expect(download("https://backend.example/api/x.csv", "x.csv")).rejects.toThrow(/\/api\//);
    expect(f).not.toHaveBeenCalled();
  });
  it("an error answer throws ApiError with the server's message, and saves nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "forbidden", message: "Your role doesn't allow this." } }, { status: 403 })));
    const created = vi.fn();
    vi.spyOn(URL, "createObjectURL").mockImplementation(created);
    await expect(download("/api/audit/activity?format=csv", "activity.csv")).rejects.toMatchObject({ status: 403, code: "forbidden", message: "Your role doesn't allow this." });
    expect(created).not.toHaveBeenCalled();
  });
});

describe("apiUpload (a request's attached file, F-A7)", () => {
  /** A stand-in XMLHttpRequest: records what was sent and answers when told. */
  class FakeXhr {
    static last: FakeXhr | null = null;
    headers: Record<string, string> = {}; method = ""; url = ""; body: unknown = null; status = 0; responseText = "";
    upload = { onprogress: null as null | ((e: { loaded: number; total: number; lengthComputable: boolean }) => void) };
    onload: null | (() => void) = null; onerror: null | (() => void) = null; onabort: null | (() => void) = null;
    aborted = false; withCredentials = false;
    constructor() { FakeXhr.last = this; }
    open(m: string, u: string) { this.method = m; this.url = u; }
    setRequestHeader(k: string, v: string) { this.headers[k.toLowerCase()] = v; }
    send(b: unknown) { this.body = b; }
    abort() { this.aborted = true; this.onabort?.(); }
    answer(status: number, body: unknown) { this.status = status; this.responseText = JSON.stringify(body); this.onload?.(); }
  }

  it("POSTs the raw file with its encoded name and the CSRF token, reports progress, answers the JSON", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    setCsrf("tok");
    const { apiUpload } = await import("./api");
    const seen: number[] = [];
    const file = new File(["%PDF-"], "Spec v2.pdf", { type: "application/pdf" });
    const p = apiUpload<{ id: string }>("/api/spaces/s/aidlc/attachments", file, { onProgress: (f) => seen.push(f) });
    const x = FakeXhr.last!;
    expect([x.method, x.url, x.body]).toEqual(["POST", "/api/spaces/s/aidlc/attachments", file]);
    expect(x.headers).toMatchObject({ "x-csrf-token": "tok", "x-attachment-name": encodeURIComponent("Spec v2.pdf"), "content-type": "application/pdf" });
    x.upload.onprogress!({ loaded: 3, total: 6, lengthComputable: true });
    x.answer(201, { id: "a1" });
    expect(await p).toEqual({ id: "a1" });
    expect(seen).toEqual([0.5]);
    setCsrf(null);
  });

  it("an error answer is an ApiError with the server's words; an abort rejects; a path outside /api/ throws first", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const { apiUpload } = await import("./api");
    const file = new File(["x"], "a.pdf");
    const p = apiUpload("/api/x", file);
    FakeXhr.last!.answer(400, { error: { code: "bad_request", message: "The file is larger than 10 MB." } });
    const e = await p.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).message).toBe("The file is larger than 10 MB.");
    const ctl = new AbortController();
    const q = apiUpload("/api/x", file, { signal: ctl.signal });
    ctl.abort();
    expect(FakeXhr.last!.aborted).toBe(true);
    expect(await q.catch((x: unknown) => (x as Error).name)).toBe("AbortError");
    expect(() => apiUpload("https://evil/api/x", file)).toThrow();
  });
});

describe("a failed call says why in the page's language", () => {
  const words = { "refusal.requestGoing": "Request #{n} masih berjalan.", "fail.forbidden": "Peran Anda tidak mengizinkan ini.", "fail.internal": "Ada masalah di server.", "fail.unreachable": "Server tidak bisa dihubungi." };
  const id = { lang: "id", words }, en = { lang: "en", words: { "fail.internal": "Something went wrong on the server.", "fail.unreachable": "The server can't be reached." } };
  const answers = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));
  const failed = () => api("/api/x").catch((e: unknown) => e) as Promise<ApiError>;
  afterEach(() => setFailWords(null));

  it("by the refusal's own key and values; the server's English stays as the original", async () => {
    setFailWords(id);
    answers(409, { error: { code: "invalid_state", message: "Request #7 is still going.", reason: { key: "refusal.requestGoing", values: { n: 7 } } } });
    const e = await failed();
    expect([e.message, errorText(e), e.original, e.code, e.status]).toEqual(["Request #7 masih berjalan.", "Request #7 masih berjalan.", "Request #7 is still going.", "invalid_state", 409]);
  });
  it("else by its code; a code without words, or an answer that is not the app's, says the server failed", async () => {
    setFailWords(id);
    answers(403, { error: { code: "forbidden", message: "Your role doesn't allow this." } });
    expect((await failed()).message).toBe("Peran Anda tidak mengizinkan ini.");
    answers(409, { error: { code: "new_code", message: "Something new.", reason: { key: "refusal.unknown", values: {} } } });
    expect((await failed()).message).toBe("Ada masalah di server.");
    answers(502, "<html>Bad gateway</html>");
    expect((await failed()).message).toBe("Ada masalah di server.");
  });
  it("in English the server's own sentence, which is the exact one", async () => {
    setFailWords(en);
    answers(403, { error: { code: "forbidden", message: "Your role doesn't allow this." } });
    expect((await failed()).message).toBe("Your role doesn't allow this.");
    answers(502, "");
    expect((await failed()).message).toBe("Something went wrong on the server.");
  });
  it("no answer at all: the page's words, also where a dialog shows the error's own message; a stopped call stays one", async () => {
    setFailWords(id);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const e = await failed();
    expect([e.message, errorText(e), e instanceof ApiError]).toEqual(["Server tidak bisa dihubungi.", "Server tidak bisa dihubungi.", false]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("stopped", "AbortError"); }));
    expect((await failed()).name).toBe("AbortError");
  });
  it("without words (the starter kit's pages): as the server wrote it", async () => {
    answers(403, { error: { code: "forbidden", message: "Your role doesn't allow this." } });
    expect((await failed()).message).toBe("Your role doesn't allow this.");
    expect(errorText(new TypeError("x"))).toBe("The server can't be reached. Check your connection, then try again.");
  });
});
