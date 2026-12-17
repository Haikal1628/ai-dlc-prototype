import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { id } from "./id";
import { LangProvider, useT } from "./lang";

const src = (f: string) => readFileSync(path.join(import.meta.dirname, f), "utf8");
/** Value imports (not `import type`) of a module path, by its specifier. */
const valueImports = (code: string) => [...code.matchAll(/^import (?!type )[^;]*? from "([^"]+)"/gm)].map((m) => m[1]);

/**
 * Budget (bisect 17 Dec): the shell imported the AI-DLC catalog, and the catalog imported both dictionaries, so every
 * route shipped the English and Indonesian text (+25 KiB). Client code now gets only the viewer's dictionary, passed by
 * the server layout; nothing a client part imports may load en.ts, id.ts or index.ts as a value.
 */
describe("client i18n ships one language", () => {
  it("lang.tsx and core.ts never import a dictionary or the two-language catalog as a value", () => {
    for (const f of ["lang.tsx", "core.ts"]) {
      expect(valueImports(src(f)).filter((s) => /^\.\/(en|id|index)$/.test(s!)), f).toEqual([]);
    }
  });
  it("LangProvider translates with the dictionary the server passed", () => {
    function Probe() { return h("span", null, useT()("source.simulation")); }
    expect(renderToStaticMarkup(h(LangProvider, { value: "id", messages: id, children: h(Probe) }))).toBe(`<span>${id["source.simulation"]}</span>`);
  });
});
