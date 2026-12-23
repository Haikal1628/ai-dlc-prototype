import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// /users sits at the 300 KiB first-load budget (design, 23 Dec 2026). The page renders one of two screens, chosen on the
// server by STARTER_MODULES: the starter kit's Users page or People and access. A deployment of the product never
// renders the starter's screen, so it is imported only in its branch (import() in the server component), never with
// the page; People and access, which the product renders on first paint, stays a static import.
describe("/users: what loads with the page", () => {
  const src = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
  it("the starter kit's Users page is imported only when the deployment shows it", () => {
    expect(src).not.toMatch(/^import [^;]*"@\/features\/users\/users-page";/m);
    expect(src).toMatch(/await import\("@\/features\/users\/users-page"\)/);
  });
  it("People and access stays a static import (first paint)", () => {
    expect(src).toMatch(/^import \{ PeopleScreen \} from "@\/features\/aidlc\/admin\/people-screen";/m);
  });
});
