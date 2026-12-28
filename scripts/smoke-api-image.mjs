// Local-only smoke test of the API and worker image. No host ports, external network or database are used.
// Build first: docker build -f apps/api/Dockerfile -t starterkit-api:audit .
// Run: node scripts/smoke-api-image.mjs starterkit-api:audit
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const image = process.argv[2];
if (!image) throw new Error("Pass the locally built API image tag.");
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 }).trim();
const name = `starterkit-api-smoke-${randomBytes(6).toString("hex")}`;
const env = {
  DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none", INTERNAL_API_TOKEN: randomBytes(32).toString("hex"), DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  APP_URL: "http://127.0.0.1:3000", MAIL_TRANSPORT: "smtp", SMTP_URL: "smtps://127.0.0.1:465", MAIL_FROM: "smoke@example.com",
};
const check = `
  for (let i = 0; ; i++) {
    const r = await fetch("http://127.0.0.1:4000/healthz", { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (r?.ok) break;
    if (i === 100) throw new Error("The API never became ready");
    await Bun.sleep(100);
  }
  // The worker's part that runs the AI-DLC engine, with everything it imports, and the texts the agents read.
  await import("/app/apps/api/src/modules/aidlc/worker.ts");
  const { placeSlopRules } = await import("/app/apps/engine/src/antislop.ts");
  const page = "/tmp/smoke";
  await Bun.write(page + "/index.html", '<!doctype html><html lang="en"><title>Smoke</title><h1>Hello</h1></html>');
  if (!placeSlopRules("designer", page, "run/").length) throw new Error("The agents' rules are missing");
  await Bun.file("/app/apps/engine/rules/deploy.md").text();
  // The programs the engine starts: git, and the browser check with the image's own Chromium.
  for (const command of [["git", "--version"], ["bun", "/app/apps/engine/tools/browser-check.ts", "--dir", page, "--entry", "index.html", "--out", "/tmp/smoke-shots"]]) {
    const r = Bun.spawnSync(command);
    if (!r.success) throw new Error(command.join(" ") + " ended with " + r.exitCode + ": " + r.stdout + r.stderr);
  }
  console.log("PASS: non-root runtime, API health, the worker's AI-DLC engine with its rules, git and the browser check");`;
try {
  docker("image", "inspect", image);
  docker("run", "--pull", "never", "-d", "--rm", "--name", name, "--network", "none", ...Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]), image);
  if (docker("exec", name, "id", "-u") === "0") throw new Error("The API image runs as root.");
  console.log(docker("exec", name, "bun", "-e", check));
} finally {
  try { docker("rm", "-f", name); } catch { /* already removed */ }
}
