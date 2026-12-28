// PRD 12.0 (never silent without a status): with the worker off nothing moves, so every page has to be able to say it.
import { beforeEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcOrg } from "../../schema";
import { startWorkerSeen } from "../../worker-seen";
import { aidlcFixture } from "./fixture";

const URL = "/v1/aidlc/worker";
let f: Awaited<ReturnType<typeof aidlcFixture>>;
beforeEach(async () => { f = await aidlcFixture(); await db.delete(aidlcOrg); });
const read = async () => (await (await call("GET", URL, { token: f.token.obi })).json()) as { on: boolean; at: string | null };
/** One sign of the worker, then it stops. */
const sign = async (alive = () => true) => { await startWorkerSeen(db, alive, 60_000)(); };
const age = (seconds: number) => db.update(aidlcOrg).set({ workerSeenAt: sql`now() - make_interval(secs => ${seconds})` }).where(eq(aidlcOrg.id, true));

describe("whether the worker runs", () => {
  it("anyone signed in reads it, nobody signed out does; off while no worker ever ran", async () => {
    expect((await call("GET", URL, {})).status).toBe(401);
    expect(await read()).toEqual({ on: false, at: null });
  });

  it("on from its first sign, off a minute after the last one, with the time it was last there", async () => {
    await sign();
    expect((await read()).on).toBe(true);
    await age(50);
    expect((await read()).on).toBe(true);
    await age(70);
    const off = await read();
    expect(off.on).toBe(false);
    expect(Math.round((Date.now() - Date.parse(off.at!)) / 10_000)).toBe(7);
    await sign();
    expect((await read()).on).toBe(true);
  });

  it("a worker whose queue loops hang gives no sign", async () => {
    await sign(() => false);
    expect(await db.select().from(aidlcOrg)).toHaveLength(0);
  });

  it("a stop of all AI and the worker's sign leave each other alone", async () => {
    const admin = await platformAdmin();
    await sign();
    expect((await call("GET", "/v1/aidlc/kill", { token: admin })).status).toBe(200);
    expect((await call("POST", "/v1/aidlc/kill", { token: admin, body: { on: true, reason: "Wrong database." } })).status).toBe(200);
    expect((await read()).on).toBe(true);
    await sign();
    expect(await (await call("GET", "/v1/aidlc/kill", { token: admin })).json()).toMatchObject({ on: true, reason: "Wrong database." });
  });

  it("the worker itself gives the sign and ends it when it stops", () => {
    const worker = readFileSync(path.resolve(import.meta.dir, "../../../../worker.ts"), "utf8");
    expect(worker).toContain("const stopSeen = startWorkerSeen(workerDb);");
    expect(worker).toContain("Promise.all([stopSeen(),");
  });

  it("gives its sign again and again, until it is stopped", async () => {
    let asked = 0;
    const stop = startWorkerSeen(db, () => { asked++; return true; }, 20);
    await Bun.sleep(300);
    await stop();
    const then = asked;
    expect(then).toBeGreaterThan(2);
    await Bun.sleep(100);
    expect(asked).toBe(then);
  });
});
