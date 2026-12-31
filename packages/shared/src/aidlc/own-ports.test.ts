import { describe, expect, it } from "vitest";
import { movesOf, portMoves, withOwnPorts } from "./own-ports";

describe("a project's own ports (PRD 19.6 R-4)", () => {
  const raw = {
    staging: { command: ["bun", "start", "--port=13706"], health: "http://127.0.0.1:13706/health" },
    production: { command: ["bun", "start", "13707", "v1.13707", "113707"], health: "http://127.0.0.1:13707/", secrets: ["KEY_13707"] }, healthTimeoutSec: 60,
  };
  it("stand in the addresses and the commands, and nowhere else", () => {
    expect(withOwnPorts(raw, { 13706: 12004, 13707: 12005 })).toEqual({
      staging: { command: ["bun", "start", "--port=12004"], health: "http://127.0.0.1:12004/health" },
      production: { command: ["bun", "start", "12005", "v1.13707", "113707"], health: "http://127.0.0.1:12005/", secrets: ["KEY_13707"] }, healthTimeoutSec: 60,
    });
    expect(withOwnPorts(raw, {})).toBe(raw);
    expect(withOwnPorts(undefined, { 13706: 12004 })).toBeUndefined();
  });
  it("two ports that trade places are not moved twice", () => {
    expect(withOwnPorts(["1000", "1001"], { 1000: 1001, 1001: 1000 })).toEqual(["1001", "1000"]);
  });
  it("a file that holds something else moves nothing", () => {
    for (const x of [null, [], "x", { a: 1 }, { 13706: "12004" }, { 13706: 0 }, { 13706: 70_000 }]) expect(portMoves(x)).toEqual({});
    expect(portMoves({ 13706: 12004 })).toEqual({ 13706: 12004 });
  });
  it("a live app on another server has no port here", () => {
    expect(movesOf({ named: { staging: 4100, production: null }, own: { staging: 12000, production: 12001 } })).toEqual({ 4100: 12000 });
  });
});
