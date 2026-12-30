import { canHide } from "@starterkit/ui/ds/data-table";
import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { projectRequestColumns } from "./project-runs";
import { requestColumns } from "./requests-screen";

const t = getT("en");

describe("less text review: the run number is no default column, and Columns can bring it back", () => {
  it.each([["Requests", requestColumns(t, 0)], ["project Requests tab", projectRequestColumns(t)]])("%s", (_, cols) => {
    const n = cols.find((c) => c.key === "number")!;
    expect(n.defaultHidden).toBe(true);
    expect(canHide(n, n.mobile!)).toBe(true);
  });
});
