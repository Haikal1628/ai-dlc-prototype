import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PARTS, ROLE_SKILLS, SKILL_FILES, SLOP_FILES, slopRules } from "../src/antislop";
import { SYSTEM, type PromptRole } from "../src/prompts";

const VENDOR = path.resolve(import.meta.dir, "../vendor");
/** The commits are in each folder's README.md: a pinned copy changes only on purpose (PRD SEC-05). */
const PINNED: Record<string, Record<string, string>> = {
  "code-skills": {
    "ecc/LICENSE": "326146379f01bb137c0a5d3c54770c1aa31076705c8b88a7f6b26a460f6221b2",
    "ecc/api-design.md": "250e464413a13c0eb93cc73447b423df1f9aa8e4f80e5e68c41f895b2c33e352",
    "ecc/database-migrations.md": "34c3735e759063f8a0c5c36a4974af7baf99c05b206c761a4e42e9584f5fb34f",
    "ecc/error-handling.md": "e8eec6756c950b570486493e64e3bf14c12baf6bf0858bf3928097fe2bfeaf79",
    "ecc/postgres-patterns.md": "9c8c391ae9e9aa87faa7ca091e1d395c97766df14080d0bfbea8a97721776163",
    "karpathy/SKILL.md": "6e22cc54cb02a5e98ae42d06d9d7292db0c1b43894831b32879beb0166b2aea7",
    "mattpocock/LICENSE": "0e7ac423bf2c6e223b7c5b156f8cf72da49d748e56a1641402c31f22ad07dbb5",
    "mattpocock/codebase-design.md": "2c20617f87ec8af6a434859f381b2f061a69b530444e74eb39e78bb016a6d1e2",
    "mattpocock/tdd.md": "b180fc844c93498d5b159496f6b6a8c70c91fcf758119b3a1d3137d67c3c55de",
    "ponytail/LICENSE": "fb1bc6909ac3ef82d5c22106e32ef682b0cff66788fa915fb9b53b15c9d2f3ab",
    "ponytail/SKILL.md": "9badd22a32e19cb884e46dfa8d3aae82bb81dfa5484105b8b4f0262df823a509",
    "superpowers/LICENSE": "a37e0e9697144819e1d965176ac4ae5bc3fa02d11e7812036bbcadf6dafe2400",
    "superpowers/root-cause-tracing.md": "75b933b6a8c40bdb2031b10f21654395b56ec6ab6bc7b018c18d3fe57aeb7fb8",
    "superpowers/systematic-debugging.md": "4dde5f76c1be1fa303299b7396dfe628ea91ed46e77287886894192647ef7ea8",
  },
  "security-skills": {
    "cloudflare/ATTACK-CLASSES.md": "b0f5c101d3ed4e62809c4f83d6621b2bb484dcc83e308587ccc894b60b445e2e",
    "cloudflare/CLIENT-SIDE.md": "7b53a42545a59b3a956a1d62ea93d511e7a893a8545d91343208710203a9325a",
    "cloudflare/DATA-ISOLATION-AND-LIFECYCLE.md": "b738277d8e6916ef29f01fec895639c8e77e3357c2d03d4a739c30bba20fe3cc",
    "cloudflare/LICENSE": "e598e694aa506650c7192d5ea3be0e50aca0d356ea00551c53429f0b01eb6391",
    "cloudflare/WEB-PROTOCOL-AND-AUTH.md": "59d6af76ff6055f8cd25f915f6cf8058a9b31aa2c6d3c4d5402188dac0e2345a",
  },
};
const text = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const NAMED = { builder: /\b(?:ponytail|karpathy|ecc-[a-z-]+|pocock-[a-z-]+|superpowers-[a-z-]+)\.md/g, security: /\battack-[a-z-]+\.md/g };

describe("the skills of the Software Engineer and the Security Engineer", () => {
  test("every file is upstream's and nothing else lies there", () => {
    for (const [folder, files] of Object.entries(PINNED)) {
      const dir = path.join(VENDOR, folder);
      for (const [f, sum] of Object.entries(files)) expect(createHash("sha256").update(text(path.join(dir, f))).digest("hex"), f).toBe(sum);
      const all = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
        .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll("\\", "/"));
      expect(all.sort()).toEqual([...Object.keys(files), "README.md"].sort());
    }
  });

  test("a skill reaches its own role alone, whole but for the parts that double another", () => {
    for (const role of Object.keys(SLOP_FILES) as PromptRole[]) {
      const own: string[] = Object.keys((ROLE_SKILLS as Record<string, Record<string, string>>)[role] ?? {});
      expect(SLOP_FILES[role].filter((f) => f in SKILL_FILES), role).toEqual(own);
    }
    for (const role of ["builder", "security"] as const)
      for (const [f, from] of Object.entries(ROLE_SKILLS[role]).filter(([f]) => !(f in PARTS))) expect(slopRules(f), f).toBe(text(path.join(VENDOR, from)));
  });

  test("no two skills do the same job: of a file that doubles another the agent gets only its own part, word for word", () => {
    for (const [f, parts] of Object.entries(PARTS)) {
      const whole = text(path.join(VENDOR, SKILL_FILES[f]!)).split("\n"), given = slopRules(f).split("\n");
      expect(given.filter((l) => l.startsWith("## ")), f).toEqual(Object.keys(parts).map((h) => `## ${h}`));
      expect(given.filter((l) => !whole.includes(l)), f).toEqual(["(Shortened by the Orchestrator: the parts left out are covered by your other files.)"]);
      for (const [head, points] of Object.entries(parts)) if (points !== "all") {
        const kept = given.slice(given.indexOf(`## ${head}`)).filter((l) => l.startsWith("- "));
        expect(kept.length, f).toBe(points.length);
        for (const [i, p] of points.entries()) expect(kept[i], f).toStartWith(`- ${p}`);
      }
    }
    expect(slopRules("karpathy.md")).not.toMatch(/Simplicity First|Goal-Driven Execution/);
    expect(slopRules("ponytail.md")).toContain("Never cut: validation at trust boundaries");
    expect(slopRules("unslop.md") + slopRules("unslop-tokens.md")).not.toMatch(/4px grid|Nested radius|focus ring|Spacing scale|Story video/);
  });

  test("unslop's credit and the note that it was shortened go with each copy (CC BY 4.0)", () => {
    for (const f of ["unslop.md", "unslop-tokens.md"]) expect(slopRules(f), f).toMatch(/CC BY 4\.0[\s\S]*Shortened by|Shortened by[\s\S]*CC BY 4\.0/);
  });

  test("each prompt names every skill file of its role and no other", () => {
    for (const role of ["builder", "security"] as const)
      expect([...new Set([...SYSTEM[role].matchAll(NAMED[role])].map((m) => m[0]))].sort(), role).toEqual(Object.keys(ROLE_SKILLS[role]).sort());
  });

  test("where skills disagree the prompt says what wins, and they never shrink or widen the task", () => {
    expect(SYSTEM.builder).toMatch(/the approved plan and its locked tests, design\.md, modern\.md\s+and the antislop files, how the project already does it, ponytail\.md, then the others/);
    expect(SYSTEM.builder).toMatch(/also for work nobody sees \(backend,\s+data, deploy\)/);
    expect(SYSTEM.builder).toMatch(/never leave out a part, a state or a test/);
    expect(SYSTEM.builder).toMatch(/what nobody asked for[\s\S]*leave it out\. Checks on input,\s+permissions and stored data always stay in/);
    for (const role of ["builder", "security"] as const) expect(SYSTEM[role], role).toMatch(/You run nothing/);
    expect(SYSTEM.security).toMatch(/A finding of Medium or up needs all of this from the code[\s\S]*give it as Low/);
    expect(SYSTEM.security).toMatch(/Use the levels of this prompt, not theirs/);
  });
});
