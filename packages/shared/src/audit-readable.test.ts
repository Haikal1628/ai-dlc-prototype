import { describe, expect, it } from "vitest";
import { readableActivityChanges, activityHighlights, auditJson } from "./audit-readable";
import { CHANGE_WORDS, type ChangeWords } from "./audit-changes";

describe("generic readable audit snapshots", () => {
  it("explains a nested array change without module-specific rendering", () => {
    const before = { spec: { name: "", levels: [{ name: "", groups: [] }] } };
    const after = { spec: { name: "", levels: [{ name: "", groups: [] }, { name: "Finance", groups: [] }] } };
    const view = readableActivityChanges("workflow.save", before, after);
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Approval levels", before: "1", after: "2" }));
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Level 2 · Name", before: "Not recorded", after: "Finance" }));
    expect(activityHighlights("workflow.save", before, after)).toContain("Approval levels: 1 → 2");
  });
  it("the table's line names a value with nothing before it alone, never as Not recorded → (design, 23 Dec 2026)", () => {
    const line = activityHighlights("aidlc.policy", { of: null }, { of: 1, note: "No open work left." });
    expect(line).not.toContain("Not recorded →");
    expect(line).toContain("Note: No open work left.");
    // A value that was there as null was set on purpose: it keeps its arrow.
    expect(line).toContain("Of: Not set → 1");
    // The words "Not recorded" as a real earlier value are a value, not a missing one.
    expect(activityHighlights("x.y", { note: "Not recorded" }, { note: "Real" })).toContain("Note: Not recorded → Real");
    // Nested fields too: a level added reads its name alone.
    expect(activityHighlights("workflow.save", { spec: { levels: [{ name: "A" }] } }, { spec: { levels: [{ name: "A" }, { name: "Finance" }] } })).toContain("Level 2 · Name: Finance");
    // A value that was there and is gone keeps its arrow.
    expect(activityHighlights("x.y", { note: "Old" }, {})).toContain("Note: Old → Not recorded");
  });
  it("new modules and unknown nested fields work without a registration", () => {
    const view = readableActivityChanges("inventory.adjust", { settings: { reorderPoint: 4, suppliers: ["A"] } }, { settings: { reorderPoint: 8, suppliers: ["A", "B"] } });
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Settings · Reorder point", before: "4", after: "8" }));
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Settings · Suppliers", before: "A", after: "A\nB" }));
  });
  it("never leaks secrets in either view or invents changes to masked values", () => {
    const before = { nested: { password: "old", secret: "old" } }, after = { nested: { password: "new", secret: "new" } };
    expect(readableActivityChanges("unknown.change", before, after).rows).toEqual([]);
    expect(auditJson(after)).not.toContain('"new"');
    expect(after.nested.password).toBe("new");
  });
  it("keeps missing, null and blank distinct and retains generic type changes", () => {
    const view = readableActivityChanges("unknown.change", { value: null, text: "" }, { value: { nested: true } });
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Value", before: "Not set", after: "Not recorded" }));
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Text", before: "Empty text", after: "Not recorded" }));
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Value · Nested", before: "Not recorded", after: "Yes" }));
  });
  it("retains deleted snapshots and keeps technical identifiers available separately", () => {
    const view = readableActivityChanges("workflow.discard", { id: "w1", spec: { name: "Travel", levels: [] } }, null);
    expect(view.heading).toBe("Values before discard");
    expect(view.rows).toContainEqual(expect.objectContaining({ label: "Name", kind: "value", value: "Travel" }));
    expect(view.technicalRows).toContainEqual(expect.objectContaining({ label: "ID", value: "w1" }));
    expect(auditJson({ id: "w1" })).toContain('"w1"');
  });
});
it("nested type changes remain visible even when their display text matches", () => {
  const view = readableActivityChanges("new.change", { settings: { value: 1 } }, { settings: { value: "1" } });
  expect(view.rows).toContainEqual(expect.objectContaining({ before: "1 (number)", after: "1 (text)" }));
});
it("keeps each nested array item identifiable across parent groups", () => {
  const after = { spec: { levels: [{ name: "A", groups: [{ roles: ["Admin"] }] }, { name: "B", groups: [{ roles: ["Viewer"] }] }] } };
  const rows = readableActivityChanges("workflow.create", null, after).rows;
  expect(rows.map(r => r.label)).toContain("Level 1 · Group 1 · Roles");
  expect(rows.map(r => r.label)).toContain("Level 2 · Group 1 · Roles");
});
it("treats prototype-like keys and status values as untrusted plain text", () => {
  const after = JSON.parse('{"__proto__":{"constructor":"literal"},"settings":{"status":"__proto__"}}');
  const view = readableActivityChanges("future.create", null, after);
  expect(view.rows.some(r => r.kind === "change" && r.after === "literal")).toBe(true);
  expect(view.rows.some(r => r.kind === "change" && r.after === "__proto__")).toBe(true);
});

it("another language's words name the same fields and values; the stored values stay as recorded", () => {
  const w: ChangeWords = { lang: "id", words: { ...CHANGE_WORDS, "field.name": "Nama", "field.isActive": "Status", active: "Aktif", inactive: "Nonaktif", changes: "Perubahan", more: "+{n} lagi" } };
  const view = readableActivityChanges("user.update", { name: "Ada", isActive: true }, { name: "Ada L.", isActive: false }, w);
  expect(view.heading).toBe("Perubahan");
  expect(view.rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: "Nama", before: "Ada", after: "Ada L." }),
    expect.objectContaining({ label: "Status", before: "Aktif", after: "Nonaktif" }),
  ]));
  expect(activityHighlights("user.update", { a: 1, b: 1, c: 1 }, { a: 2, b: 2, c: 2 }, w)).toMatch(/· \+1 lagi$/);
  // without words: English, as the CSV export writes it
  expect(readableActivityChanges("user.update", { isActive: true }, { isActive: false }).rows[0]).toMatchObject({ before: "Active", after: "Inactive" });
});
