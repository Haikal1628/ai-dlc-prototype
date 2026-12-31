import { describe, expect, it } from "vitest";
import { looseFiles } from "./run";
import { holdsKeys, mayWriteCode, topFile } from "./writable";

const AT = { builderPaths: ["src/", "package.json"], lockedPaths: ["test/acceptance/"] };
const may = (f: string) => mayWriteCode(f, AT);

describe("where the Software Engineer may write (PRD 19.3 M-2)", () => {
  it("the settings files and folders another framework brings, whatever the list from the day the project was made says", () => {
    for (const f of ["next.config.ts", "tsconfig.json", "app/page.tsx", "docs/cara-pakai.md", ".github/workflows/ci.yml", "test/harga.test.ts", ".env.example", ".env.local.example", ".env.compose.example", "src/env.ts", "src/.aidlc.ts"]) expect([f, may(f)]).toEqual([f, true]);
  });
  it("never the app's settings, git's folder, a locked test or a file with keys, in any letter case", () => {
    for (const f of [".aidlc/project.json", ".aidlc/runs/1/plan.md", ".AIDLC/project.json", ".git/config", "test/acceptance/run-1.accept.test.ts", "Test/Acceptance/baru.test.ts",
      ".env", ".ENV", ".env.local", "apps/web/.env.production", ".envrc", "certs/server.pem", "deploy/id_ed25519", ".netrc", ".env.example.local", "src/lib/.git", "src/lib/.git/config"]) expect([f, may(f)]).toEqual([f, false]);
  });
  it("nothing where a person wrote an empty list: no agent changes code there", () => {
    expect(mayWriteCode("src/a.ts", { builderPaths: [], lockedPaths: [] })).toBe(false);
  });
  it("an example of a file with keys, and code about keys, hold none", () => {
    for (const f of [".env.example", ".env.sample", "src/keyboard.ts", "src/secret-santa.ts", "monkey.ts"]) expect([f, holdsKeys(f)]).toEqual([f, false]);
  });
});

describe("a plan's files at the root, for a request for one part of the app", () => {
  const cfg = { ...AT, sharedPaths: [], areas: [{ id: "a", name: "Page", paths: ["src/page/"] }] };
  it("are named for the approval though the settings never heard of them; the framework's own name is no file", () => {
    expect(looseFiles("- [ ] Pindah ke Next.js: tulis `next.config.ts`, tsconfig.json dan app/layout.tsx\n- [ ] src/page/a.tsx\n- [ ] isi .env", cfg)).toEqual(["next.config.ts", "tsconfig.json", "app/layout.tsx"]);
    for (const w of ["next.config.ts", "middleware.ts", "vitest.setup.ts", "requirements.txt", "server.ts", "go.mod", "yarn.lock", ".env.local.example"]) expect([w, topFile(w)]).toEqual([w, true]);
    for (const w of ["Next.js", "Node.js", "index.ts", "React", "v1.2.3"]) expect([w, topFile(w)]).toEqual([w, false]);
  });
  it("words that only look like a path are none, unless the project keeps its code there", () => {
    const tasks = "- [ ] Next.js/React.js seperti di nextjs.org/docs/app.html, hasilnya dist/index.html\n- [ ] lib/harga.ts";
    expect(looseFiles(tasks, cfg)).toEqual(["lib/harga.ts"]);
    expect(looseFiles(tasks, { ...cfg, builderPaths: ["dist/"] })).toEqual(["dist/index.html", "lib/harga.ts"]);
  });
});
