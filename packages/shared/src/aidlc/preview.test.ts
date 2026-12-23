import { describe, expect, it } from "vitest";
import { DEPLOY_DEFAULT_TIMEOUT_SEC, PREVIEW_ACCOUNT_MAX, deployOf, previewOf } from "./deploy";
import { parseEvent, toEvents } from "./events";
import { parseTitle } from "./event-titles";
import { newRun, previewChecked, previewStopped, type RunState } from "./run";
import { logEvents } from "./store";

/**
 * A test server per run before G2 (kontrak-agent-0.79 section 5, pesanan B4): optional settings, the address the engine
 * gives, the two events, never a park, and the field the G2 card reads.
 */
const T = 1_800_000_000_000;
const URL_OK = "http://127.0.0.1:41234/health";
const at = (): RunState => ({ ...newRun({ id: 1, title: "Fix the greeting", text: "Typo.", requester: "Rina", at: T }), stage: "verified" });

describe("deploy.preview settings", () => {
  it("absent: none; a command and a health path: read, with the deploy's health timeout", () => {
    expect(previewOf({ staging: {}, production: {} })).toBeNull();
    expect(previewOf(undefined)).toBeNull();
    expect(previewOf({ preview: { command: ["bun", "run", "start"], health: "/health" }, healthTimeoutSec: 30 }))
      .toEqual({ ok: true, preview: { command: ["bun", "run", "start"], health: "/health" }, healthTimeoutSec: 30 });
  });
  it("refuses an address instead of a path, a query, an unknown key and a shell line, in words that name the key", () => {
    const bad = (preview: unknown) => { const r = previewOf({ preview }); return r && !r.ok ? r.problem : "ok"; };
    expect(bad({ command: ["bun", "start"], health: "http://127.0.0.1:3000/health" })).toContain("deploy.preview.health must be a path");
    expect(bad({ command: ["bun", "start"], health: "/health?x=1" })).toContain("deploy.preview.health");
    expect(bad({ command: ["bun", "start"], health: "//evil/health" })).toContain("deploy.preview.health");
    expect(bad({ command: ["bun", "start"], health: "/h", port: 3 })).toContain("deploy.preview.port is not a deploy setting");
    expect(bad({ command: "bun start", health: "/h" })).toContain("deploy.preview.command");
  });
  it("account: a sign-in name on one line, trimmed; a password key is refused by name and its value never said", () => {
    const read = (preview: unknown) => previewOf({ preview });
    expect(read({ command: ["bun", "start"], health: "/h", account: " demo@shop.test " })).toEqual({ ok: true, preview: { command: ["bun", "start"], health: "/h", account: "demo@shop.test" }, healthTimeoutSec: DEPLOY_DEFAULT_TIMEOUT_SEC });
    for (const account of ["", "  ", "a\nb", 3, "x".repeat(PREVIEW_ACCOUNT_MAX + 1), "admin\u202Etset", "a\u2028b", "a\u0085b"]) {
      const r = read({ command: ["bun", "start"], health: "/h", account });
      expect(r && !r.ok && r.problem).toContain("deploy.preview.account must be a sign-in name on one line");
    }
    const pw = read({ command: ["bun", "start"], health: "/h", account: "demo", password: "Hunter2-not-real" });
    expect(pw && !pw.ok && pw.problem).toContain("deploy.preview.password is not a deploy setting");
    expect(JSON.stringify(pw)).not.toContain("Hunter2-not-real");
  });
  it("a preview alone sets up no deploy after the merge; beside staging and production it is allowed", () => {
    expect(deployOf({ preview: { command: ["bun", "start"], health: "/health" } })).toBeNull();
    const both = deployOf({ preview: { command: ["bun", "start"], health: "/health" },
      staging: { command: ["bun", "start"], health: "http://127.0.0.1:4801/health" }, production: { command: ["bun", "start"], health: "http://127.0.0.1:4802/health" } });
    expect(both?.ok).toBe(true);
  });
});

describe("the run's test server", () => {
  it("ready: one event with the address, the state the G2 card reads, no park", () => {
    const r = previewChecked(at(), URL_OK, true, null, T);
    expect(r.stage).toBe("verified");
    expect(r.preview).toEqual({ url: URL_OK, healthy: true });
    expect(r.log.at(-1)).toMatchObject({ title: "Test server ready", text: expect.stringMatching(/^Test server ready at http:\/\/127\.0\.0\.1:41234\. /), preview: { url: URL_OK, healthy: true } });
    expect(parseTitle("Test server ready")).not.toBeNull();
  });
  it("not healthy: says why, and the run still waits at G2 for the requester", () => {
    const r = previewChecked(at(), URL_OK, false, "It did not answer within 60 s.", T);
    expect([r.stage, r.preview?.healthy]).toEqual(["verified", false]);
    expect(r.log.at(-1)!.text).toMatch(/^It did not answer within 60 s\. The final approval does not wait for it/);
  });
  it("settings that could not be read: the reason in the log, no address and nothing for the card", () => {
    const r = previewChecked(at(), null, false, ".aidlc/project.json: deploy.preview.health must be a path.", T);
    expect([r.stage, r.preview ?? null]).toEqual(["verified", null]);
    expect(r.log.at(-1)).toMatchObject({ title: "Test server is not healthy", text: expect.stringContaining("No test server started") });
    expect(r.log.at(-1)!.preview).toBeUndefined();
  });
  it("stopped: the field goes; a process that would not stop is said in the log", () => {
    const up = previewChecked(at(), URL_OK, true, null, T);
    expect(previewStopped(up, true, T).preview).toBeNull();
    expect(previewStopped(up, true, T).log).toHaveLength(up.log.length);
    expect(previewStopped(up, false, T).log.at(-1)!.title).toBe("Test server of this run did not stop");
    expect(previewStopped(at(), false, T)).toEqual(at());
  });
  it("travels as an event, is stored with it (logEvents) and read back; an address off this computer is refused", () => {
    const r = previewChecked(at(), URL_OK, true, null, T);
    const ev = toEvents(r).at(-1)!;
    expect(ev.preview).toEqual({ url: URL_OK, healthy: true });
    expect(logEvents({ run: r, seq: 0, logged: 0 } as Parameters<typeof logEvents>[0]).events.at(-1)!.preview).toEqual({ url: URL_OK, healthy: true });
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))).toEqual(ev);
    expect(parseEvent({ ...ev, preview: { url: "http://10.0.0.5:41234/health", healthy: true } })).toBeNull();
    expect(parseEvent({ ...ev, preview: { url: URL_OK, healthy: "yes" } })).toBeNull();
    expect(parseEvent({ ...ev, v: 3 })).toBeNull();
    // The sign-in name rides with it, stored and read back; a bad one refuses the line.
    const named = toEvents(previewChecked(at(), URL_OK, true, null, T, "demo@shop.test")).at(-1)!;
    expect(named.preview).toEqual({ url: URL_OK, healthy: true, account: "demo@shop.test" });
    expect(parseEvent(JSON.parse(JSON.stringify(named)))).toEqual(named);
    for (const account of ["", " demo", "a\nb", 3, "admin\u202Etset"]) expect(parseEvent({ ...named, preview: { ...named.preview, account } })).toBeNull();
  });
});
