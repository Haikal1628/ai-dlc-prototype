import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The /users first load (300 KiB budget, DEC-040): the route shows People and access or the starter kit's Users page,
// never both, so the server page reaches the starter's screen only through its on-demand wrapper.
const PAGE = readFileSync(path.join(import.meta.dirname, "../../app/(main)/users/page.tsx"), "utf8");

describe("the /users server page", () => {
  it("imports the starter kit's Users page through its on-demand wrapper only", () => {
    expect(PAGE).toContain('from "@/features/users/starter-users-page"');
    expect(PAGE).not.toContain('"@/features/users/users-page"');
  });
});
