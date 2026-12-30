import { describe, expect, it } from "vitest";
import { shownProviders } from "./login-providers";

describe("shownProviders (PRD 0.67: sign-in without Google and Apple unless the server sets them up)", () => {
  it("only the providers the server has set up; none, and the sign-in card shows no 'or' and no button", () => {
    expect(shownProviders({ google: false, apple: false })).toEqual([]);
    expect(shownProviders({ google: true, apple: false }).map((p) => p.id)).toEqual(["google"]);
    expect(shownProviders({ google: true, apple: true }).map((p) => p.label)).toEqual(["Google", "Apple"]);
  });
});
