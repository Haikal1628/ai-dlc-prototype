import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { problemText } from "@starterkit/shared/aidlc/new-project";
import { REFUSALS } from "@starterkit/shared/aidlc/refusals";
import { errorBody } from "../../../../kernel/errors";
import { keptReason, refuse, refuseLocation } from "../../refuse";

/** An English sentence typed where it is thrown: it has no key, so a screen in Indonesian could only say what its code means. */
const typedIn = (code: string) => [...code.matchAll(/new ApiError\(\s*"\w+",\s*(["'`][^\n]*)/g)].map((m) => m[1]!.slice(0, 60));
/** Read by the browser's event stream only, which shows no words. */
const NOT_SHOWN = ["stream.ts"];

describe("the AI-DLC routes' refusals", () => {
  it("each one goes through refuse(), so it carries its key; a sentence typed in place is caught", () => {
    const dir = path.join(import.meta.dir, "../..");
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    const found = files.filter((f) => typedIn(readFileSync(path.join(dir, f), "utf8")).length);
    expect(found).toEqual(NOT_SHOWN);
    expect(typedIn('throw new ApiError("invalid_state", "Not now.");\nthrow new ApiError("bad_request",\n  `Not ${n}.`);').length).toBe(2);
    expect(typedIn('throw new ApiError("forbidden"); throw new ApiError("forbidden", words(v)); throw refuse("forbidden", "refusal.deleteAdmin");')).toEqual([]);
  });

  it("answers the English sentence with its values, and the key and values beside it", () => {
    const e = refuse("invalid_state", "refusal.requestGoing", { n: 7 });
    expect([e.status, errorBody(e.code, e.message, e.reason)]).toEqual([409, {
      error: { code: "invalid_state", message: "Request #7 is still going. Wait until it ends, or stop it first.", reason: { key: "refusal.requestGoing", values: { n: 7 } } },
    }]);
    expect(errorBody("forbidden", "Your role doesn't allow this.")).toEqual({ error: { code: "forbidden", message: "Your role doesn't allow this." } });
  });

  it("a refused folder or address names the web's own key for it; any other text goes as it is", () => {
    const e = refuseLocation("bad_request", problemText("notGithub", { owner: "acme" }));
    expect(e.reason).toEqual({ key: "location.problem.notGithub", values: { owner: "acme" } });
    expect(refuseLocation("bad_request", "Something else").reason).toBeUndefined();
  });

  it("a sentence kept with the project (its setup, its parts) gets its key back; none is typed in place either", () => {
    expect(keptReason("main changed while the parts were being written. Try again.")).toEqual({ key: "kept.mainMoved", values: {} });
    expect(keptReason("Couldn't copy the repository: Remote branch main not found in upstream origin")).toEqual({ key: "kept.copyFailed", values: { detail: "Remote branch main not found in upstream origin" } });
    expect(keptReason(problemText("noFolder"))).toEqual({ key: "location.problem.noFolder", values: {} });
    expect([keptReason(null), keptReason("Something nobody knows")]).toEqual([null, null]);
    const typed = (code: string) => [...code.matchAll(/(?:\b(?:error|problem)(?::| =)|return|\?|:) (["`][A-Z][^"`]{12,}\.["`])/g)].map((m) => m[1]);
    for (const file of ["new-project-setup.ts", "parts-git.ts", "repos.ts"]) expect([file, typed(readFileSync(path.join(import.meta.dir, "../..", file), "utf8"))]).toEqual([file, []]);
    expect(typed('return { ok: false, error: "Git could not make the commit." };')).toHaveLength(1);
  });

  it("every sentence ends like one and names no hole twice", () => {
    for (const [key, text] of Object.entries(REFUSALS)) {
      expect([key, /[.)}]$/.test(text)]).toEqual([key, true]);
      const holes = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      expect([key, new Set(holes).size]).toEqual([key, holes.length]);
    }
  });
});
