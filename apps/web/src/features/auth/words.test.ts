import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { authErrorText, makeAuthT } from "./auth-text";
import { authWordsOf, type AuthKey } from "./words";

const en = authWordsOf("en"), id = authWordsOf("id");
const keys = Object.keys(en) as AuthKey[];
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("the sign-in pages' words in two languages (PRD 12.1)", () => {
  it("both languages hold the same keys and placeholders, none empty, no long dash", () => {
    expect(Object.keys(id).sort()).toEqual([...keys].sort());
    for (const k of keys) {
      expect(holes(id[k]), k).toEqual(holes(en[k]));
      for (const s of [en[k], id[k]]) { expect(s.trim(), k).not.toBe(""); expect(s, k).not.toMatch(/\u2014|\u2013|!/); }
    }
  });
  it("an Indonesian text equal to the English one is a word Indonesian keeps", () => {
    expect(keys.filter((k) => en[k] === id[k])).toEqual(["forgot.email"]);
  });
  it("client files take only the words' types, so a page ships one language", () => {
    const dir = import.meta.dirname;
    for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
      expect(readFileSync(path.join(dir, f), "utf8"), f).not.toMatch(/^import (?!type )[^;]*from "\.\/words"/m);
    }
  });
});

describe("sign-in errors in the page's language", () => {
  const say = (lang: "en" | "id") => (e: unknown, flow?: "code" | "device" | "reset") => authErrorText(makeAuthT(lang, authWordsOf(lang)), e, flow);
  it("English shows the server's own message", () => {
    expect(say("en")(new ApiError(401, "invalid_credentials", "From the server."))).toBe("From the server.");
    expect(say("en")(new TypeError("Failed to fetch"))).toBe(en["error.unreachable"]);
  });
  it("Indonesian says it from the error's code; a used reset link apart from a wrong code; the wait keeps its number", () => {
    const f = say("id"), of = (code: string, message = "x") => new ApiError(400, code, message);
    expect(f(of("invalid_credentials"))).toBe(id["error.credentials"]);
    expect(f(of("account_inactive"))).toBe(id["error.inactive"]);
    expect([f(of("invalid_code")), f(of("invalid_code"), "reset")]).toEqual([id["error.code"], id["error.link"]]);
    expect([f(of("unauthenticated")), f(of("unauthenticated"), "code")]).toEqual([id["error.expired"], id["error.expired"]]);
    // After a trusted-device sign-in the same code also means the device is no longer trusted.
    expect(f(of("unauthenticated"), "device")).toBe("Proses masuk ini sudah berakhir atau perangkat ini tidak lagi dipercaya. Masuk dengan kata sandi Anda.");
    expect(f(of("rate_limited", "Too many attempts. Try again in 1 minute."))).toBe("Terlalu banyak percobaan. Coba lagi dalam 1 menit.");
    expect(f(of("rate_limited", "Too many attempts. Try again in 42 seconds."))).toBe("Terlalu banyak percobaan. Coba lagi dalam 42 detik.");
    expect(f(of("rate_limited"))).toBe(id["error.limited"]);
    expect(f(of("internal"))).toBe(id["error.server"]);
    expect(f(new TypeError("Failed to fetch"))).toBe(id["error.unreachable"]);
    expect(f(of("something_new", "The server's words."))).toBe("The server's words.");
  });
});
