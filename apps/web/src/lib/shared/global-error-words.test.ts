import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { KIT_WORDS, type KitKey } from "@starterkit/ui/lib/kit-words";
import { GLOBAL_ERROR_WORDS } from "./global-error-words";

it("the last-resort error page carries every kit word ErrorState shows, as the kit writes it", () => {
  const states = readFileSync(path.resolve(import.meta.dirname, "../../../../../packages/ui/src/ds/states.tsx"), "utf8");
  const fn = states.slice(states.indexOf("export function ErrorState"));
  const used = [...new Set([...fn.slice(0, fn.indexOf("\nexport ", 1)).matchAll(/k\("(kit\.\w+)"/g)].map((m) => m[1] as KitKey))];
  expect(used.length).toBeGreaterThan(0);
  expect(Object.keys(GLOBAL_ERROR_WORDS).sort()).toEqual(used.sort());
  for (const k of used) expect(GLOBAL_ERROR_WORDS[k], k).toBe(KIT_WORDS[k]);
});
