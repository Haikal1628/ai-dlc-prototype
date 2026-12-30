import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { publicAddress, publicGet, publicName, referenceShots, type Get } from "../tools/reference-shots";
import { SCRATCH } from "./helpers";

/** Pages come from this file, never from the internet: `get` answers in its place. */
const OUT = path.join(SCRATCH, "reference-shots");
afterAll(() => rmSync(OUT, { recursive: true, force: true }));

describe("which addresses may be opened", () => {
  test("only a named site on https", () => {
    for (const u of ["https://example.com/", "https://www.kerja.co.id/a?b=1"]) expect(publicName(u), u).toBe(true);
    for (const u of ["http://example.com/", "https://10.0.0.1/", "https://[::1]/", "https://localhost/", "https://router.lan/", "https://nas.local./", "https://a:b@example.com/", "https://example.com:8443/", "https://2130706433/", "file:///c:/x", "x"]) expect(publicName(u), u).toBe(false);
  });
  test("an address of this computer, its network or a wrapped one is none of the internet's", () => {
    for (const ip of ["8.8.8.8", "172.32.0.1", "100.63.0.1", "2606:4700::1111", "2001:4860:4860::8888"]) expect(publicAddress(ip), ip).toBe(true);
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:0:1::", "2001::1", "2001:db8::1", "ff02::1"]) expect(publicAddress(ip), ip).toBe(false);
  });
  test("a name of this computer is refused before anything is sent", async () => {
    await expect(publicGet("https://localhost/", {})).rejects.toThrow("not a public https address");
  });
});

describe("the pictures", () => {
  const page = (body: string) => ({ status: 200, type: "text/html", body: Buffer.from(`<!doctype html><title>x</title><body>${body}<p>Enough words on this page for a person to read.</p>`) });
  test("a page is pictured on a desktop and a phone; what may not be opened is named, also behind a redirect", async () => {
    const asked: string[] = [];
    const get: Get = async (url) => {
      asked.push(url);
      const { hostname, pathname } = new URL(url);
      if (hostname === "good.com") return pathname === "/" ? page(`<h1>Good</h1><img src="https://192.168.1.1/x.png"><img src="/hop.png"><iframe src="http://127.0.0.1:9/"></iframe><script>fetch("/send", { method: "POST", body: "x" }).catch(() => {}); new WebSocket("wss://good.com/s");</script>`) : { status: 302, type: "", body: Buffer.alloc(0), location: "https://127.0.0.1/x.png" };
      if (hostname === "moved.com") return { status: 301, type: "", body: Buffer.alloc(0), location: "https://localhost/admin" };
      if (hostname === "closed.com") return { status: 403, type: "text/html", body: Buffer.from("no") };
      if (hostname === "file.com") return { status: 200, type: "application/pdf", body: Buffer.from("x") };
      if (hostname === "loop.com") return { status: 302, type: "", body: Buffer.alloc(0), location: url };
      return page(`<form><input type="password"></form>`);
    };
    const r = await referenceShots(["https://good.com/", "https://moved.com/", "https://closed.com/", "https://login.com/", "https://file.com/", "https://loop.com/"], OUT, get);
    expect(r.shots).toEqual([{ url: "https://good.com/", files: ["reference-1-desktop.jpg", "reference-1-phone.jpg"] }]);
    for (const f of r.shots[0]!.files) expect(existsSync(path.join(OUT, f))).toBe(true);
    expect(Object.fromEntries(r.skipped.map((s) => [new URL(s.url).hostname, s.why]))).toEqual({
      "moved.com": "not a public https address", "closed.com": "it answered 403", "login.com": "it asks to sign in", "file.com": "it is no web page", "loop.com": "it redirects too often",
    });
    expect(asked.filter((u) => /127\.0|192\.168|localhost|send/.test(u))).toEqual([]);
  }, 60_000);
});
