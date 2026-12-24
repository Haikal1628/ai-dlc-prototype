import { describe, expect, it } from "vitest";
import type { AdminPolicyDto } from "@starterkit/shared/contracts/aidlc-admin";
import { validateAll } from "@starterkit/ui/lib/validate";
import { getT } from "../i18n";
import { changeCount, newArea, newerThan, policyBody, rulesOf, rulesSchema } from "./ground-rules-model";

const t = getT("en");
const d: AdminPolicyDto = {
  ci: 2, rework: 2, replan: 1, lightMaxFiles: 3, lightMaxLines: 100, slaHours: 24, version: 4, savedAt: "2026-12-23T01:00:00.000Z", savedByName: "Ana Kusuma",
  extraAreas: [{ name: "Reports", paths: ["reports/"] }],
};

describe("Ground rules form (Q12, Q35)", () => {
  it("counts one change per rule changed and per area added or removed; the saved state counts none", () => {
    const v = rulesOf(d);
    expect(changeCount(v, d.extraAreas, d)).toBe(0);
    expect(changeCount({ ...v, ci: "3" }, d.extraAreas, d)).toBe(1);
    expect(changeCount({ ...v, ci: " 2 " }, d.extraAreas, d)).toBe(0);
    expect(changeCount(v, [], d)).toBe(1);
    expect(changeCount({ ...v, rework: "0" }, [...d.extraAreas, { name: "Billing", paths: ["billing/"] }], d)).toBe(2);
    expect(changeCount(v, [{ name: "Reports", paths: ["reports/", "exports/"] }], d)).toBe(2);
  });

  it("only a version past the one the form edits counts as newer: the screen's data still at the older one after a save is not", () => {
    expect(newerThan({ ...d, version: 5 }, d)).toEqual({ ...d, version: 5 });
    expect(newerThan(d, { ...d, version: 5 })).toBeNull();
    expect(newerThan(d, d)).toBeNull();
    expect(newerThan({ ...d, version: 1 }, { ...d, version: null })).toEqual({ ...d, version: 1 });
    expect(newerThan({ ...d, version: null }, { ...d, version: null })).toBeNull();
  });

  it("a save sends every number, the areas and the version it was made on", () => {
    expect(policyBody({ ...rulesOf(d), lightMaxLines: " 80 " }, [], d)).toEqual({ ci: 2, rework: 2, replan: 1, lightMaxFiles: 3, lightMaxLines: 80, slaHours: 24, baseVersion: 4, extraAreas: [] });
    expect(policyBody(rulesOf(d), d.extraAreas, { ...d, version: null }).baseVersion).toBeNull();
  });

  it("each number is whole and within its range", () => {
    const errors = (v: Partial<ReturnType<typeof rulesOf>>) => validateAll({ ...rulesOf(d), ...v }, rulesSchema(t));
    expect(errors({})).toEqual({});
    expect(errors({ ci: "6" }).ci).toBe("Enter a whole number from 0 to 5.");
    expect(errors({ lightMaxFiles: "0" }).lightMaxFiles).toBe("Enter a whole number from 1 to 50.");
    expect(errors({ slaHours: "1.5" }).slaHours).toBe("Enter a whole number from 1 to 720.");
    expect(errors({ replan: "" }).replan).toBe("Enter a whole number from 0 to 3.");
  });

  it("a new area needs a name of its own and at least one folder, typed by line or comma", () => {
    expect(newArea(" Billing ", "billing/, invoices/\nbilling/", d.extraAreas, t)).toEqual({ area: { name: "Billing", paths: ["billing/", "invoices/"] } });
    expect(newArea("", "x/", d.extraAreas, t)).toEqual({ field: "name", error: "Enter the area's name." });
    expect(newArea("reports", "x/", d.extraAreas, t)).toEqual({ field: "name", error: "An area with this name is already in the list." });
    expect(newArea("Billing", " , ", d.extraAreas, t)).toEqual({ field: "paths", error: "Enter at least one folder or file." });
    expect(newArea("Billing", Array.from({ length: 11 }, (_, i) => `f${i}/`).join(","), d.extraAreas, t)).toEqual({ field: "paths", error: "Use 10 folders or files or fewer." });
  });
});
