import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PARTS, ROLE_SKILLS, slopRules } from "../src/antislop";
import { SYSTEM } from "../src/prompts";

const DIR = path.resolve(import.meta.dir, "../vendor/ui-skills");
/** The commits are in vendor/ui-skills/README.md: a pinned copy changes only on purpose (PRD SEC-05). */
const PINNED: Record<string, string> = {
  "frontend-design/LICENSE.txt": "0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594",
  "frontend-design/SKILL.md": "d91970639e9f5c37682ac7ab60094d35f1c7c1f38d731bd56396563aee10c1d3",
  "impeccable/LICENSE": "02bb8c3b4e70190e3986c0404ad2fd8d639b4f534252d82379cc1b502b6d1812",
  "impeccable/NOTICE.md": "8c71f64b2cfcfedcb927ae7e3ef2220279f5c516611d3f5487b291add8cc1308",
  "impeccable/colorize.md": "d1fbd55074abb2251bdaa03749d34acc42c38e46e47549f18f5848df57d43c42",
  "impeccable/craft-floor.md": "a4d75df8d960659913eb7ff665c319bfdc3afa19623e5403454560002fed90ab",
  "impeccable/layout.md": "ee406671565e206eb2ed69dc921bb3e3dbd30863c0607f462ed65b390d198055",
  "impeccable/mode-operate.md": "7a52dd7a94ee75f6ae89542c86a1b6e1d306812b16e0d9dbf12d4acad44d148b",
  "impeccable/mode-persuade.md": "21e78c8a77badb3f83290cd4577ed3b24bd4dd3b57136d7da75733d4f3ee9ac0",
  "impeccable/typeset.md": "62a04df778967da932a786763b998f128b673ec50255641c9c6516baab208040",
  "ui-ux-pro-max/LICENSE": "738f69dfa83db5c347c678fb9d90e560877059f0de93a327c39001bff92dc014",
  "ui-ux-pro-max/colors.csv": "f14cc97bc4c3527e6181b2ec3231704271249ca4ad56dcaa9bf562ab795a3dd7",
  "ui-ux-pro-max/landing.csv": "9a2edd3bb676c2a58f00ade7a062e285222d4297bfd847c8d5b056f0dbbf52d0",
  "ui-ux-pro-max/products.csv": "2b78d254f0fe0cc137ee811df280215c257868df24d2041264624d01f747f511",
  "ui-ux-pro-max/styles.csv": "a9b6cadbd1cb9e7cb8398a3b445e0691d01e42ed5e5efa60a5d0c08c99c8100d",
  "ui-ux-pro-max/typography.csv": "321fc446e89024488ebae96dda93efc4d2307bd8bddb240857ad51364f6782c8",
  "ui-ux-pro-max/ui-reasoning.csv": "60b8b1a0fc426d65c8d536fbd348e89e6c6484ab9cb54ddbcfe85b4339d960f9",
  "ui-ux-pro-max/ux-guidelines.csv": "03b89ae5e237ab2f23a2e9a7ecebd5d70e42776341d0d7eb7302393fbd79c26a",
  "unslop/LICENSE": "9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411",
  "unslop/SKILL.md": "fba6d17aefcc4035d883821f02766e01063b46d40ac7e5a492c1d5e97c4e3daf",
  "unslop/tokens.md": "97d932a6a8908cd820f6c56479e9dc12a05b2bf5e61c4db069a80cbb4adb30fc",
  "web-design-guidelines/command.md": "d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234",
};

describe("the UI/UX Designer's skills", () => {
  test("every file is upstream's and nothing else lies there", () => {
    for (const [f, sum] of Object.entries(PINNED)) {
      const text = readFileSync(path.join(DIR, f), "utf8").replace(/\r\n/g, "\n");
      expect(createHash("sha256").update(text).digest("hex"), f).toBe(sum);
    }
    const all = readdirSync(DIR, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
      .map((e) => path.relative(DIR, path.join(e.parentPath, e.name)).replaceAll("\\", "/"));
    expect(all.sort()).toEqual([...Object.keys(PINNED), "README.md"].sort());
  });

  test("the Designer gets them whole, but for the parts of unslop another file already covers", () => {
    for (const [f, from] of Object.entries(ROLE_SKILLS.designer).filter(([f]) => !(f in PARTS)))
      expect(slopRules(f), f).toBe(readFileSync(path.join(DIR, "..", from), "utf8").replace(/\r\n/g, "\n"));
  });

  test("the prompt names every skill file, only files that exist, and ranks them below the owner's standard", () => {
    const named = [...SYSTEM.designer.matchAll(/\b(?:frontend-design\.md|web-guidelines\.md|impeccable-[a-z-]+\.md|unslop(?:-[a-z]+)?\.md|promax-[a-z-]+\.csv)/g)].map((m) => m[0]);
    for (const f of named) expect(Object.keys(ROLE_SKILLS.designer)).toContain(f);
    for (const f of Object.keys(ROLE_SKILLS.designer)) expect(named, f).toContain(f);
    expect(SYSTEM.designer).toMatch(/modern\.md and the antislop files win\s+where they disagree/);
    expect(SYSTEM.designer).toMatch(/never a link to\s+Google Fonts/);
    expect(SYSTEM.designer).toMatch(/which chart or number leads[\s\S]*where they differ from any file above, that file wins/);
  });
});
