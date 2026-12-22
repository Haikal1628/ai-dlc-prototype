// Q12, PRD "Area admin": Settings. The kill switch card's history: every time an app Admin turned the organisation's
// switch on or off, who, when and why, read from the activity log; nobody else reads it.
import { beforeEach, describe, expect, it } from "bun:test";
import type { AdminKillHistoryPage } from "@starterkit/shared/contracts/aidlc-admin";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcOrg } from "../../schema";
import { aidlcFixture } from "./fixture";

const HISTORY = "/v1/aidlc/admin/kill-history";
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcOrg);
  admin = await platformAdmin();
});
const turn = (on: boolean, reason: string) => call("POST", "/v1/aidlc/kill", { token: admin, body: { on, reason } });
const page = async (qs = "") => {
  const r = await call("GET", `${HISTORY}${qs}`, { token: admin });
  expect(r.status).toBe(200);
  return (await r.json()) as AdminKillHistoryPage;
};

describe("Settings / Kill switch history (Q12)", () => {
  it("an app Admin reads it; a Product Owner, a Member and nobody signed in don't", async () => {
    expect((await call("GET", HISTORY, {})).status).toBe(401);
    for (const who of ["rina", "obi"] as const) expect((await call("GET", HISTORY, { token: f.token[who] })).status, who).toBe(403);
    expect((await call("GET", HISTORY, { token: f.superadmin })).status).toBe(200);
  });

  it("lists every real turn newest first, with who and why; pressing it into the state it is in adds nothing", async () => {
    expect((await page()).items).toEqual([]);
    await turn(true, "Wrong database in the test settings.");
    await turn(true, "Pressed twice.");
    await turn(false, "Settings fixed.");
    const p = await page();
    expect(p.total).toBe(2);
    expect(p.items.map((x) => [x.on, x.reason])).toEqual([[false, "Settings fixed."], [true, "Wrong database in the test settings."]]);
    expect(p.items[0]!.byName).toBeTruthy();
    expect(Date.parse(p.items[0]!.at)).toBeGreaterThanOrEqual(Date.parse(p.items[1]!.at));
    expect((await page("?sort=at")).items.map((x) => x.on)).toEqual([true, false]);
  });

  it("searches the reason and the name, with LIKE wildcards taken literally; pages and refuses an unknown sort before the session", async () => {
    await turn(true, "Bill is 100% too high.");
    await turn(false, "Back on.");
    expect((await page("?q=100%25")).items.map((x) => x.reason)).toEqual(["Bill is 100% too high."]);
    expect((await page("?q=_")).items).toEqual([]);
    expect((await page("?pageSize=15&page=2")).items).toEqual([]);
    expect((await call("GET", `${HISTORY}?sort=reason`, {})).status).toBe(400);
  });
});
