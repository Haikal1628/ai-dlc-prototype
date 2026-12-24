import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { getT } from "./i18n";

// The /users first load (300 KiB budget, DEC-040): the people list shows listError, so listError lives in a module of
// its own that pulls in no run, request or plain-words code, and the admin screens import it from there.
const DIR = import.meta.dirname;
const importsOf = (f: string) => [...readFileSync(path.join(DIR, f), "utf8").matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);

describe("listError's own module", () => {
  it("imports only the API error, the words' type and the on-demand picture", () => {
    expect(importsOf("list-error.ts").sort()).toEqual(["./components/state-art", "./i18n", "@/lib/client/api", "react"]);
  });
  it("no admin screen imports lists-model (it would bring the run and request code into /users)", () => {
    const offenders = readdirSync(path.join(DIR, "admin")).filter((f) => f.endsWith(".tsx") && importsOf(`admin/${f}`).includes("../lists-model"));
    expect(offenders).toEqual([]);
  });
  it("says the server couldn't be reached, or keeps the screen's title and the server's words", async () => {
    const { listError } = await import("./list-error");
    const t = getT("en");
    expect(listError(t, new TypeError("x"), "Failed", () => undefined).cause).toBe(t("ui.list.unreachableText"));
    expect(listError(t, new ApiError(409, "invalid_state", "Not now"), "Failed", () => undefined).title).toBe("Failed");
  });
});
