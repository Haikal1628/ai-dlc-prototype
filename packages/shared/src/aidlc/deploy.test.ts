import { describe, expect, it } from "vitest";
import { DEPLOY_DEFAULT_TIMEOUT_SEC, deployOf, healthPassed, healthText, readinessOf, readinessOk, readinessText, validHealth, validReadiness, type DeployRead } from "./deploy";

/** The sample of kontrak G3 section 6, with a local production (owner, 18 Dec 2026: deploy locally first). */
const SAMPLE = {
  staging: { command: ["bun", "run", "serve:staging"], health: "http://127.0.0.1:4801/health" },
  production: { command: ["bun", "run", "deploy"], health: "http://127.0.0.1:4802/health", secrets: ["DEPLOY_TOKEN"] },
  rollback: { command: ["bun", "run", "rollback"] },
  healthTimeoutSec: 30,
};
const problem = (x: unknown) => {
  const r = deployOf(x);
  if (!r || r.ok) throw new Error(`expected a problem, got ${JSON.stringify(r)}`);
  return r.problem;
};
const withKey = (path: string[], value: unknown) => {
  const copy = structuredClone(SAMPLE) as Record<string, unknown>;
  let o = copy;
  for (const k of path.slice(0, -1)) o = o[k] as Record<string, unknown>;
  if (value === undefined) delete o[path.at(-1)!];
  else o[path.at(-1)!] = value;
  return copy;
};

describe("deployOf: the project's deploy settings (kontrak G3 section 6)", () => {
  it("no deploy key: null, so the run ends at the merge", () => {
    expect(deployOf(undefined)).toBeNull();
  });

  it("the contract's sample reads back whole", () => {
    expect(deployOf(SAMPLE)).toEqual({ ok: true, deploy: SAMPLE });
  });

  it("rollback, secrets and the timeout are optional; the timeout defaults to 60 seconds", () => {
    const r = deployOf({ staging: SAMPLE.staging, production: { command: ["bun", "run", "deploy"], health: "https://example.test/health" } });
    expect(r).toEqual({ ok: true, deploy: { staging: SAMPLE.staging, production: { command: ["bun", "run", "deploy"], health: "https://example.test/health", secrets: [] }, healthTimeoutSec: DEPLOY_DEFAULT_TIMEOUT_SEC } });
  });

  it("staging and production are both required", () => {
    expect(problem({ production: SAMPLE.production })).toBe(".aidlc/project.json: deploy.staging must be set, with a command and a health address");
    expect(problem({ staging: SAMPLE.staging })).toBe(".aidlc/project.json: deploy.production must be set, with a command and a health address");
    expect(problem([])).toBe(".aidlc/project.json: deploy must be an object with staging and production");
    expect(problem(null)).toBe(".aidlc/project.json: deploy must be an object with staging and production");
  });

  it("a command is a list of arguments, never a shell line", () => {
    expect(problem(withKey(["staging", "command"], "bun run serve:staging"))).toMatch(/^\.aidlc\/project\.json: deploy\.staging\.command must be a list of 1 to 50 arguments/);
    expect(problem(withKey(["production", "command"], []))).toMatch(/deploy\.production\.command must be a list/);
    expect(problem(withKey(["production", "command"], ["bun", ""]))).toMatch(/deploy\.production\.command must hold non-empty arguments/);
    expect(problem(withKey(["production", "command"], ["bun", "run\nrm"]))).toMatch(/one line each/);
    expect(problem(withKey(["rollback", "command"], ["bun", 1]))).toMatch(/deploy\.rollback\.command must hold non-empty arguments/);
    expect(problem(withKey(["staging", "command"], Array(51).fill("x")))).toMatch(/1 to 50 arguments/);
  });

  it("the test server answers on 127.0.0.1 only, over http", () => {
    for (const bad of ["http://localhost:4801/health", "http://0.0.0.0:4801/", "https://127.0.0.1:4801/", "http://10.0.0.5/health", "http://127.0.0.1.example.test/"]) {
      expect(problem(withKey(["staging", "health"], bad))).toBe(".aidlc/project.json: deploy.staging.health must be an http://127.0.0.1 address: the test server answers on this computer only");
    }
  });

  it("production may be any http or https address, this computer included", () => {
    for (const ok of ["http://127.0.0.1:4802/health", "https://app.example.test/health"]) {
      expect(deployOf(withKey(["production", "health"], ok))).toMatchObject({ ok: true, deploy: { production: { health: ok } } });
    }
    expect(problem(withKey(["production", "health"], "ftp://example.test/"))).toBe(".aidlc/project.json: deploy.production.health must be an http or https address");
    expect(problem(withKey(["production", "health"], "not a url"))).toBe(".aidlc/project.json: deploy.production.health must be an address");
  });

  it("an address never holds a user name or a password, and the problem never repeats the value", () => {
    const p = problem(withKey(["production", "health"], "https://admin:hunter2@example.test/health"));
    expect(p).toBe(".aidlc/project.json: deploy.production.health must not hold a user name or a password");
    expect(p).not.toContain("hunter2");
  });

  it("secrets are names only: capital letters, digits and _, each once", () => {
    expect(problem(withKey(["production", "secrets"], ["deploy-token"]))).toMatch(/deploy\.production\.secrets must be a list of at most 20 names/);
    expect(problem(withKey(["production", "secrets"], "DEPLOY_TOKEN"))).toMatch(/deploy\.production\.secrets must be a list/);
    expect(problem(withKey(["production", "secrets"], ["A", "A"]))).toBe(".aidlc/project.json: deploy.production.secrets names a secret twice");
    expect(problem(withKey(["staging", "secrets"], ["A"]))).toBe(".aidlc/project.json: deploy.staging.secrets is not a deploy setting");
  });

  it("an unknown key is refused, so a misspelt rollback never turns the rollback off", () => {
    expect(problem({ ...SAMPLE, rolback: { command: ["x"] } })).toBe(".aidlc/project.json: deploy.rolback is not a deploy setting");
    expect(problem(withKey(["staging", "healthUrl"], "http://127.0.0.1/"))).toBe(".aidlc/project.json: deploy.staging.healthUrl is not a deploy setting");
    expect(problem(withKey(["rollback"], "bun run rollback"))).toBe(".aidlc/project.json: deploy.rollback must be an object with a command");
  });

  it("other spellings of 127.0.0.1 are kept as 127.0.0.1; other loopback names are refused", () => {
    for (const same of ["http://2130706433:4801/health", "http://0x7f.1:4801/health", "http://127.1:4801/health", "http://127.0.0.1.:4801/health", "HTTP://127.0.0.1:4801/health"]) {
      expect(deployOf(withKey(["staging", "health"], same))).toMatchObject({ ok: true, deploy: { staging: { health: "http://127.0.0.1:4801/health" } } });
    }
    for (const bad of ["http://[::1]:4801/", "http://[::ffff:127.0.0.1]:4801/"]) expect(problem(withKey(["staging", "health"], bad))).toMatch(/must be an http:\/\/127\.0\.0\.1 address/);
    expect(problem(withKey(["staging", "health"], "http://127.0.0.1:0/"))).toBe(".aidlc/project.json: deploy.staging.health must not use port 0");
  });

  it("the length is checked on the address as stored, so every accepted address reads back from the log", () => {
    const long = "http://127.0.0.1:4801/" + "a b".repeat(159);
    expect(long.length).toBeLessThanOrEqual(500);
    expect(problem(withKey(["staging", "health"], long))).toBe(".aidlc/project.json: deploy.staging.health must be an address");
  });

  it("no query or fragment: a health address never carries a key into the log", () => {
    expect(problem(withKey(["production", "health"], "https://x.test/health?api_key=SECRET"))).toBe(".aidlc/project.json: deploy.production.health must not hold a query or a fragment");
    expect(problem(withKey(["production", "health"], "https://x.test/health#t"))).toBe(".aidlc/project.json: deploy.production.health must not hold a query or a fragment");
    expect(problem(withKey(["production", "health"], "https://x.test/health?"))).toBe(".aidlc/project.json: deploy.production.health must not hold a query or a fragment");
  });

  it("production never shares the test server's address, under any name of this computer", () => {
    for (const same of ["http://127.0.0.1:4801/other", "http://localhost:4801/h", "http://LOCALHOST.:4801/h", "http://0.0.0.0:4801/h", "http://[::1]:4801/h", "http://[::]:4801/h", "http://[::ffff:127.0.0.1]:4801/h", "http://127.0.0.2:4801/h", "https://localhost:4801/h"]) {
      expect(problem(withKey(["production", "health"], same))).toBe(".aidlc/project.json: deploy.production.health must not be on the test server's address: a test server left running would answer for production");
    }
    const atDefault = { ...SAMPLE, staging: { ...SAMPLE.staging, health: "http://127.0.0.1/health" } };
    expect(problem({ ...atDefault, production: { ...SAMPLE.production, health: "http://localhost:80/h" } })).toMatch(/must not be on the test server's address/);
    expect(deployOf(withKey(["production", "health"], "http://localhost:4802/h"))).toMatchObject({ ok: true });
    expect(deployOf(withKey(["production", "health"], "https://app.example.test:4801/h"))).toMatchObject({ ok: true });
  });

  it("names that change how programs run, and the engine's own keys, are never handed to the production command", () => {
    for (const name of ["PATH", "LD_PRELOAD", "DYLD_INSERT_LIBRARIES", "NODE_OPTIONS", "BUN_CONFIG_REGISTRY", "GIT_SSH_COMMAND", "ANTHROPIC_API_KEY", "AIDLC_HOME", "CLAUDE_CODE_OAUTH_TOKEN"]) {
      expect(problem(withKey(["production", "secrets"], ["DEPLOY_TOKEN", name]))).toBe(`.aidlc/project.json: deploy.production.secrets may not name ${name}: it changes how programs run, or it is the engine's own`);
    }
    for (const name of ["PATHEXT", "COMSPEC", "SYSTEMROOT", "HTTPS_PROXY", "NODE_EXTRA_CA_CERTS", "NODE_TLS_REJECT_UNAUTHORIZED", "SSL_CERT_FILE", "TMPDIR", "PYTHONHOME", "_JAVA_OPTIONS", "GH_TOKEN", "GITHUB_TOKEN"]) {
      expect(problem(withKey(["production", "secrets"], [name]))).toMatch(new RegExp(`may not name ${name}:`));
    }
    expect(deployOf(withKey(["production", "secrets"], ["DEPLOY_TOKEN", "PATHWAY_KEY", "VERCEL_TOKEN"]))).toMatchObject({ ok: true });
  });

  it("a problem text never carries a line break or a long key", () => {
    expect(problem({ ...SAMPLE, "evil\nkey": 1 })).toBe(".aidlc/project.json: deploy holds a key that is not a deploy setting");
    expect(problem(withKey(["staging", "x".repeat(100_000)], 1))).toBe(".aidlc/project.json: deploy.staging holds a key that is not a deploy setting");
    expect(problem(JSON.parse('{"__proto__": {"staging": 1}}'))).toBe(".aidlc/project.json: deploy.__proto__ is not a deploy setting");
  });

  it("an argument with spaces around it, or a list with a hole, is refused", () => {
    expect(problem(withKey(["production", "command"], [" bun", "run"]))).toMatch(/without spaces around them/);
    expect(problem(withKey(["production", "command"], ["bun", , "x"]))).toMatch(/must hold non-empty arguments/);
  });

  it("the health timeout is whole seconds from 1 to 600", () => {
    for (const bad of [0, 601, 1.5, "60", -1]) expect(problem(withKey(["healthTimeoutSec"], bad))).toMatch(/deploy\.healthTimeoutSec must be a whole number of seconds from 1 to 600/);
    expect(deployOf(withKey(["healthTimeoutSec"], 600))).toMatchObject({ ok: true, deploy: { healthTimeoutSec: 600 } });
  });

  it("the settings read back are a copy: changing them changes nothing in the input", () => {
    const input = structuredClone(SAMPLE);
    const r = deployOf(input) as Extract<DeployRead, { ok: true }>;
    r.deploy.production.secrets.push("OTHER");
    r.deploy.staging.command.push("--x");
    expect(input).toEqual(SAMPLE);
  });
});

describe("readiness before the test server starts (kontrak G3 section 8)", () => {
  const read = deployOf(SAMPLE)!;
  it("every named secret set: ready, and the sentence counts them", () => {
    const r = readinessOf(read, () => true);
    expect(r).toEqual({ config: true, secrets: [{ name: "DEPLOY_TOKEN", set: true }] });
    expect(readinessOk(r)).toBe(true);
    expect(readinessText(r)).toBe("Deploy settings valid. Deploy keys set: 1 of 1.");
  });
  it("a secret not set: not ready, named in the sentence", () => {
    const r = readinessOf(read, () => false);
    expect(readinessOk(r)).toBe(false);
    expect(readinessText(r)).toBe("Deploy settings valid. Deploy keys set: 0 of 1. The deploy key DEPLOY_TOKEN is not set.");
    const two = readinessOf(deployOf(withKey(["production", "secrets"], ["A_KEY", "B_KEY"]))!, (n) => n === "Z");
    expect(readinessText(two)).toBe("Deploy settings valid. Deploy keys set: 0 of 2. The deploy keys A_KEY, B_KEY are not set.");
  });
  it("no secret named (a local deploy): ready", () => {
    const r = readinessOf(deployOf(withKey(["production", "secrets"], undefined))!, () => false);
    expect(r).toEqual({ config: true, secrets: [] });
    expect(readinessOk(r)).toBe(true);
    expect(readinessText(r)).toBe("Deploy settings valid. No deploy key needed.");
  });
  it("settings that do not parse: not ready, and no secret is asked about", () => {
    let asked = 0;
    const read = deployOf({ staging: SAMPLE.staging })!;
    const r = readinessOf(read, () => { asked++; return true; });
    expect(r).toEqual({ config: false, secrets: [], problem: ".aidlc/project.json: deploy.production must be set, with a command and a health address" });
    expect(asked).toBe(0);
    expect(readinessOk(r)).toBe(false);
    expect(readinessText(r)).toBe("The deploy settings are not valid. .aidlc/project.json: deploy.production must be set, with a command and a health address.");
  });
  it("a problem the engine passes is kept on one line and short, so its event always reads back", () => {
    const r = readinessOf({ ok: false, problem: `Unexpected token\n in JSON at position 4.${"x".repeat(400)}` }, () => true);
    expect(r.problem).not.toMatch(/[\r\n]/);
    expect(r.problem!.length).toBeLessThanOrEqual(300);
    expect(validReadiness(r)).toEqual(r);
    expect(readinessText(readinessOf({ ok: false, problem: "Bad JSON." }, () => true))).toBe("The deploy settings are not valid. Bad JSON.");
  });
  it("a recorded readiness reads back; a malformed one is refused", () => {
    expect(validReadiness({ config: true, secrets: [{ name: "A_1", set: false }] })).toEqual({ config: true, secrets: [{ name: "A_1", set: false }] });
    expect(validReadiness({ config: true, secrets: [{ name: "a", set: true }] })).toBeNull();
    expect(validReadiness({ config: false, secrets: [{ name: "A", set: true }] })).toBeNull();
    expect(validReadiness({ config: "yes", secrets: [] })).toBeNull();
    expect(validReadiness({ config: true, secrets: [{ name: "A", set: true, value: "x" }] })).toEqual({ config: true, secrets: [{ name: "A", set: true }] });
    expect(validReadiness({ config: true, secrets: [{ name: "A", set: true }, { name: "A", set: false }] })).toBeNull();
    expect(validReadiness({ config: false, secrets: [], problem: "Bad settings" })).toEqual({ config: false, secrets: [], problem: "Bad settings" });
    expect(validReadiness({ config: true, secrets: [], problem: "Bad settings" })).toBeNull();
    expect(validReadiness({ config: false, secrets: [], problem: "two\nlines" })).toBeNull();
  });
});

describe("health checks", () => {
  const h = { target: "staging", url: "http://127.0.0.1:4801/health", status: 200, ms: 12, ok: true, checks: 3 } as const;
  it("a pass is a 2xx answer", () => {
    expect([199, 200, 204, 299, 300, 500].map(healthPassed)).toEqual([false, true, true, true, false, false]);
    expect(healthPassed(null)).toBe(false);
  });
  it("a recorded check holds the address rules and sane numbers", () => {
    expect(validHealth({ ...h, url: "http://u:p@127.0.0.1:4801/health" })).toBeNull();
    expect(validHealth({ ...h, url: "http://127.0.0.1:4801/health\nInjected" })).toBeNull();
    expect(validHealth({ ...h, url: "https://app.example.test/health" })).toBeNull();
    expect(validHealth({ ...h, target: "production", url: "https://app.example.test/health" })).toMatchObject({ url: "https://app.example.test/health" });
    expect(validHealth({ ...h, url: "http://127.1:4801/health" })).toBeNull();
    for (const bad of [{ status: 99, ok: false }, { status: 600, ok: false }, { status: 200.5 }, { ms: 1e300 }, { checks: 10_001 }]) expect(validHealth({ ...h, ...bad })).toBeNull();
  });
  it("a recorded check reads back; one whose ok does not follow from its status is refused", () => {
    expect(validHealth(h)).toEqual(h);
    expect(validHealth({ ...h, status: null, ok: false })).toEqual({ ...h, status: null, ok: false });
    expect(validHealth({ ...h, status: 503 })).toBeNull();
    expect(validHealth({ ...h, status: null })).toBeNull();
    expect(validHealth({ ...h, target: "canary" })).toBeNull();
    expect(validHealth({ ...h, checks: 0 })).toBeNull();
    expect(validHealth({ ...h, ms: -1 })).toBeNull();
  });
  it("in words", () => {
    expect(healthText(h)).toBe("The test server answered 200 at http://127.0.0.1:4801/health after 3 checks (last 12 ms).");
    expect(healthText({ ...h, target: "production", status: null, ok: false, checks: 1 })).toBe("Production did not answer at http://127.0.0.1:4801/health after 1 check (last 12 ms). Not healthy.");
  });
});
