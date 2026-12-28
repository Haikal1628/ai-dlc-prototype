import { describe, expect, it } from "bun:test";
import { watchFor } from "../../watch";

describe("watchFor: looks until it finds, or is ended", () => {
  it("a look that fails is taken again; the first yes calls `found` once and no look follows", async () => {
    let looks = 0, found = 0;
    watchFor(async () => { looks++; if (looks < 3) throw new Error("the database is away"); return looks === 4; }, () => { found++; }, 5);
    await Bun.sleep(200);
    expect([looks, found]).toEqual([4, 1]);
  });

  it("a slow look is waited for, never doubled", async () => {
    let now = 0, most = 0;
    const end = watchFor(async () => { most = Math.max(most, ++now); await Bun.sleep(40); now--; return false; }, () => {}, 5);
    await Bun.sleep(150);
    end();
    expect(most).toBe(1);
  });

  it("ended while a look is under way: its yes comes too late to count", async () => {
    let found = 0, looks = 0;
    const end = watchFor(async () => { looks++; await Bun.sleep(40); return true; }, () => { found++; }, 5);
    await Bun.sleep(20);
    end();
    await Bun.sleep(80);
    expect([looks, found]).toEqual([1, 0]);
  });
});
