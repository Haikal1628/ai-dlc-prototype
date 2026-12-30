import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CHECK_MAX } from "@starterkit/shared/aidlc/security-check";
import { excerptsOf, keepsSecrets, safeLine } from "../src/security-excerpt";
import { watchCheck } from "../src/security-review";

/** What people see of the code while a security check goes (PRD 19.9). Every secret here is made up. */
const root = mkdtempSync(path.join(tmpdir(), "security-excerpt-")), code = path.join(root, "code");
afterAll(() => rmSync(root, { recursive: true, force: true }));
const put = (file: string, text: string) => { mkdirSync(path.dirname(path.join(code, file)), { recursive: true }); writeFileSync(path.join(code, file), text); return file; };
const place = (file: string, line: number | null, commit: string | null = null) => ({ file, line, commit });
const long = put("src/long.ts", Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join("\n"));

describe("what of a line may be seen", () => {
  test("a value beside a secret's name is censored, however it is written", () => {
    const P = "kopi-susu-7";
    for (const l of [
      `const password = "${P}";`, `password: ${P}`, `if (password === "${P}") ok();`, `if ("${P}" == user.password) ok();`, `setPassword('${P}')`, `login("admin", "${P}"); // password`, `$db_passwd='${P}';`,
      `kata_sandi = "${P}"`, `"apiKey": "${P}"`, `postgres://app:${P}@db/shop`, `Authorization: Bearer ${P}${P}`, `user.token=\`${P}\``,
    ]) expect(safeLine(l), l).not.toContain(P);
    // The name on the line above, the value on this one.
    expect(safeLine(`  "${P}",`, "const password =")).not.toContain(P);
    expect(safeLine(`  "${P}",`, "createToken(")).not.toContain(P);
  });
  test("what has the shape of a key is censored without a name; blanked values say so; people's addresses go too", () => {
    for (const k of ["a1B2c3D4e5F6g7H8i9J0k1L2m3N4", "0123456789abcdef0123456789abcdef", `ghp_${"a1B2c3D4e5"}`, "sk-abcdefgh12345678", "rina@example.com"]) expect(safeLine(`send("${k}")`), k).not.toContain(k);
    expect(safeLine('const k = "xxxxxxxx-xxxxxxx";')).toBe('const k = "[redacted]-[redacted]";');
  });
  test("the code a check is about stays readable", () => {
    for (const l of ['db.query("select * from orders where id=" + req.query.id);', "el.innerHTML = params.get(\"q\");", 'app.get("/admin/orders", requireAuth, show);', "exec(`ping ${host}`);"]) expect(safeLine(l)).toBe(l);
  });
  test("a long line is cut after it is censored, never through a key or a character; hidden characters go", () => {
    const key = "a1B2c3D4e5F6g7H8i9J0k1L2m3N4", t = safeLine(`${"y ".repeat(93)}"${key}"`);
    expect(t.length).toBeLessThanOrEqual(CHECK_MAX.codeLine);
    expect(t).not.toContain(key.slice(0, 8));
    expect(safeLine("\u{1F600}".repeat(200)).isWellFormed()).toBe(true);
    expect(safeLine("a\u0000b\u202ec\r")).toBe("abc");
    const t0 = performance.now();
    for (const l of ["a".repeat(100_000), "password".repeat(20_000), '"'.repeat(100_000), "a1B".repeat(40_000)]) safeLine(l);
    expect(performance.now() - t0).toBeLessThan(3_000);
  });
});

describe("which lines may be seen", () => {
  test("a few lines around the place; the agent's reading starts at the place in it, else where it asked", () => {
    const x = excerptsOf(code, [long], true), at = x.flagged(place(long, 50))!;
    expect([at.from, at.lines.length, at.lines[8]]).toEqual([42, CHECK_MAX.codeLines, "line 50"]);
    expect(x.read(long, null, null)!.from).toBe(42);
    expect(x.read(long, 48, 52)).toEqual({ from: 48, lines: ["line 48", "line 49", "line 50", "line 51", "line 52"] });
    expect(x.read(long, 60, null)!.from).toBe(60);
    expect(x.read(long, 500, 510)).toBeNull();
    expect(x.flagged(place(long, 1))!.from).toBe(1);
  });
  test("nothing while a secret may still stand in the copy, nothing of a file that keeps secrets, is not in the copy, or is only in the history", () => {
    const env = put(".env.production", "A=1"), pem = put("keys/server.pem", "abc"), bin = put("a.bin", "a\u0000b"), files = [long, env, pem, bin], x = excerptsOf(code, files, true);
    const shut = excerptsOf(code, files, false);
    expect([shut.flagged(place(long, 5)), shut.read(long, 1, 5)]).toEqual([null, null]);
    for (const f of [env, pem, bin, "src/other.ts", "../security-excerpt.ts"]) expect([x.flagged(place(f, 1)), x.read(f, null, null)], f).toEqual([null, null]);
    expect([x.flagged(place(long, 5, "abc123")), x.flagged(place(long, null))]).toEqual([null, null]);
    for (const f of [".env", "id_rsa", "deploy/id_ed25519", ".npmrc", "prod.tfvars", "app/passwords.txt", "service-account.json", "x/credentials.yml", "release.keystore"]) expect(keepsSecrets(f), f).toBe(true);
    for (const f of ["src/login.ts", "package.json", "src/environment.ts"]) expect(keepsSecrets(f), f).toBe(false);
  });
  test("a private key is censored on each of its lines, also when the lines shown begin inside it", () => {
    const f = put("src/key.ts", ["const k = `-----BEGIN RSA PRIVATE KEY-----", ...Array.from({ length: 30 }, () => "abcdefghij"), "-----END RSA PRIVATE KEY-----`;", "use(k);"].join("\n")), x = excerptsOf(code, [f], true);
    expect(JSON.stringify([x.read(f, null, null), x.read(f, 20, 33)])).not.toContain("abcdefghij");
    expect(x.read(f, 33, 33)).toEqual({ from: 33, lines: ["use(k);"] });
  });
  test("so many and no more", () => {
    const x = excerptsOf(code, [long], true), got = Array.from({ length: CHECK_MAX.excerpts + 5 }, () => x.read(long, 1, 2));
    expect(got.filter(Boolean)).toHaveLength(CHECK_MAX.excerpts);
    expect(got.at(-1)).toBeNull();
  });
});

test("the terminal says which lines the agent asked for, and shows its own rule files to nobody", () => {
  const shown: unknown[] = [], see = watchCheck(root, (a) => shown.push(a), excerptsOf(code, [long], true).read);
  const read = (input: object) => see(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "1", name: "Read", input }] } }));
  read({ file_path: path.join(code, long), offset: 10, limit: 2 }); read({ file_path: "code/src/long.ts", limit: 1 }); read({ file_path: "check/findings.json" });
  expect(shown).toEqual([
    { kind: "reading", file: long, from: 10, to: 11, code: { from: 10, lines: ["line 10", "line 11"] } },
    { kind: "reading", file: long, from: 1, to: 1, code: { from: 1, lines: ["line 1"] } },
  ]);
});
