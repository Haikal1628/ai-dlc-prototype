# Deploy settings of this project

From the Orchestrator: rules, not data. They are for a request or a plan that asks for a test server, a release or going live. For
any other request leave deploy as it is and do not bring it up. One exception: an app for phones without `preview` gets that with its first plan, whatever
the request says (see "An app for phones (Expo)" and "An app for phones (Flutter)"). An app in Kotlin gets none: no browser can open it.

## This project now

{{now}}

## What the settings do

The Orchestrator reads `deploy` in `.aidlc/project.json` on main and starts the app itself, each time from a clean checkout:

- `preview`: the app as one request changed it, for the person who gives the final approval (G2).
- `staging`: the project's test server, after a request is merged.
- `production`: the live app, once a person releases that version (G3). A rollback starts the version before it again.

They count from the next request on. This request ends when it is merged; the one after it gets a test server and can go live. Say so in
plain words in goal-baseline.md, and never promise that this request puts the app live.

## The format

Change only the `deploy` key of `.aidlc/project.json`. A change to another key of that file is refused, and so is a key this format
does not have. Plan the change by naming that file in tasks.md, with the start script and, when the app saves data, `.gitignore`.

```json
{
  "deploy": {
    "preview": { "command": ["bun", "src/serve.ts"], "health": "/health" },
    "staging": { "command": ["bun", "src/serve.ts"], "health": "http://127.0.0.1:{{staging}}/health" },
    "production": { "command": ["bun", "src/serve.ts"], "health": "http://127.0.0.1:{{production}}/health" },
    "healthTimeoutSec": 60
  }
}
```

- The two ports are this project's own on this computer. Use these, not another project's.
- `command` is a program and its arguments, one list item each, run in the project's root folder. It is not a shell line: no `&&`, pipe
  or variable. More than one step goes in a start script.
- Give all three the same command. Only a live app on another server needs its own, and only when the request names that server.
- `healthTimeoutSec`, 1 to 600: how long the app may take until it answers, with installing packages and building included.
- `preview` may also have `account`, the sign-in name people use on a test server. Never a password.
- `production` may also have `secrets`, a list of names such as `SMTP_PASSWORD`. Only the live app gets them, as environment variables,
  and a person fills in their values. Never write a value anywhere. Without them the app still starts, and says what is missing.
- Leave `rollback` out for an app on this computer.

## What the start command does

1. First everything a clean checkout needs: it has no packages, nothing built and no `.env`.
2. Listen on the port in `PORT` and the address in `HOST`, and nowhere else: they differ for each server.
3. Answer `/health` with 200 once the app can work, and `/` with the page people open first.
4. Keep running. A command that starts a server and ends is refused, because the Orchestrator could never stop that server.
5. Keep what the app saves in one folder of its own that `.gitignore` names. The live app's folder stays from version to version; a test
   server starts without data.
6. When `AIDLC_RUN_ID` is set, and only then, put example data in before the server listens. Only the server of one request has it (`preview`): a
   browser opens the app there for QA, and the person who gives the final approval tries it there. Enough records to fill each page, invented names,
   and for each kind of user one account whose name starts with `contoh`. Its password may stand in the plan, since it opens nothing else: the live
   app and the test server never make these accounts. `AIDLC_RUN_ID` changes data only, never a sign-in or a permission.

Put the start script in a folder the Software Engineer may change, `src/serve.ts` where that is allowed. How the app looks and works stays
as it is.

## A page that needs no server of its own

For HTML, CSS and JavaScript files without a build, this script is enough. Set `FIRST` to the page people open first.

```ts
/** Serves the pages of this app on the port in PORT and the address in HOST. */
import path from "node:path";

const FIRST = "index.html";
const root = path.resolve(import.meta.dir, "..");
// Only files a page uses, by their exact names: no hidden file, no test, no package.
const files = new Set(
  [...new Bun.Glob("**/*.{html,css,js,mjs,json,svg,png,jpg,jpeg,gif,webp,avif,ico,woff,woff2}").scanSync({ cwd: root })]
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => !/^(node_modules|test)\/|(^|\/)package\.json$/.test(f)),
);

Bun.serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  fetch(req) {
    const at = new URL(req.url).pathname;
    if (at === "/health") return new Response("ok");
    if (at === "/") return new Response(null, { status: 302, headers: { location: `/${FIRST}` } });
    let name = "";
    try { name = decodeURIComponent(at.slice(1)); } catch { /* no file has this name */ }
    if (name.endsWith("/")) name += "index.html";
    return files.has(name) ? new Response(Bun.file(path.join(root, name))) : new Response("Not found", { status: 404 });
  },
});
```

## An app with packages or a build

Let the start script do these first, then start the server, each as a program of its own:

```ts
/** Starts the app from a clean checkout: its packages, its build, then its server. */
for (const step of [["install", "--frozen-lockfile"], ["run", "build"]]) {
  const done = Bun.spawnSync([process.execPath, ...step], { stdout: "inherit", stderr: "inherit" });
  if (!done.success) process.exit(1);
}
const server = Bun.spawn([process.execPath, "src/server.ts"], { stdout: "inherit", stderr: "inherit" });
// Stopped with this script, not left running after it.
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => server.kill(signal));
process.exit(await server.exited);
```

Leave out the step the app does not have. Never import the app in the start script: a program that began before the packages were there
does not find them, and Bun then loads whatever package has that name on the internet. The server, `src/server.ts` here, listens on
`PORT` and `HOST` and has the `/health` route. Raise `healthTimeoutSec` to what installing and building take.

## An app for phones (Expo)

Set `preview` only, with the command `["bun", "scripts/preview.ts"]`, the health address `/health` and `"healthTimeoutSec": 600`: that is its web
version, for QA and for the person who gives the final approval. Leave out `staging` and `production`: a file to install on a phone cannot be made yet.
This is the whole script. A wide window shows the app in a frame as large as a phone:

```ts
/** Shows the app in a browser from a clean checkout: its packages, its web version, then a server for those files. */
import path from "node:path";

for (const step of [["install", "--frozen-lockfile"], ["run", "build"]]) {
  const done = Bun.spawnSync([process.execPath, ...step], { stdout: "inherit", stderr: "inherit", env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" } });
  if (!done.success) process.exit(1);
}
const root = path.resolve(import.meta.dir, "../dist");
const files = new Set([...new Bun.Glob("**/*").scanSync({ cwd: root })].map((f) => f.replaceAll("\\", "/")));
// A wide window shows the app in a frame as large as a phone, and the app measures itself by that frame.
// It stands last in the head: before the page has said how wide it is, a phone counts as wide too.
const FRAME = "/phone-frame";
const wide = `<script>if (window.top === window && innerWidth > 600 && Math.min(screen.width, screen.height) > 600) location.replace("${FRAME}?" + encodeURIComponent(location.pathname + location.search + location.hash));</script>`;
const app = async (file: string) => (await Bun.file(path.join(root, file)).text()).replace("</head>", () => `${wide}</head>`);
// With `"output": "static"` Expo writes a file for each screen (`jobs/[id].html`), with "single" one for all of them.
const screens = [...files].filter((f) => f.endsWith(".html")).sort((a, b) => a.split("[").length - b.split("[").length).map((file) => ({ file, at: new RegExp("^" + file
  .replace(/\.html$/, "").replace(/\([^)]*\)\//g, "").replace(/(^|\/)index$/, "").split("/").map((p) => (p.startsWith("[...") ? ".+" : p.startsWith("[") ? "[^/]+" : p.replace(/\W/g, "\\$&"))).join("/") + "/?$") }));
const frame = `<!doctype html><title>Phone</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#d7dae0">
<iframe title="App" width="390" height="844" style="border:0;border-radius:24px;max-height:96vh"></iframe>
<script>let to; try { to = new URL(decodeURIComponent(location.search.slice(1)) || "/", location.origin); } catch {}
document.querySelector("iframe").src = to && to.origin === location.origin ? to.href : "/";</script></body>`;
const page = (html: string) => new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });

Bun.serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  async fetch(req) {
    const at = new URL(req.url).pathname;
    if (at === "/health") return new Response("ok");
    if (at === FRAME) return page(frame);
    let name = "";
    try { name = decodeURIComponent(at.slice(1)); } catch { /* no file has this name */ }
    if (!name.endsWith(".html") && files.has(name)) return new Response(Bun.file(path.join(root, name)));
    // Every other address is a screen of the app, which finds it itself.
    if (/^(?:_expo|assets)\/|\.(?:js|css|map|json|png|jpe?g|gif|svg|webp|ico|ttf|otf|woff2?|mp[34]|wasm|txt|xml)$/i.test(name)) return new Response("Not found", { status: 404 });
    return page(await app(files.has(name) ? name : screens.find((s) => s.at.test(name))?.file ?? "index.html"));
  },
});
```

## An app for phones (Flutter)

As for Expo, but with the command `["bun", "tool/preview.ts"]`: `preview` only, the health address `/health` and `"healthTimeoutSec": 600`, no
`staging` and no `production`. This is the whole script:

```ts
/** Shows the app in a browser from a clean checkout: its packages, its web version, then a server for those files. */
import path from "node:path";

// On Windows `flutter` is a .bat file, which only cmd can start.
const flutter = process.platform === "win32" ? ["cmd", "/c", "flutter"] : ["flutter"];
const build = ["build", "web", "--release", "--no-web-resources-cdn"];
// Only the server of one request has this name: a browser and the person who gives the final approval need something to see.
if (process.env.AIDLC_RUN_ID) build.push("--dart-define=EXAMPLE_DATA=true");
// There the packages are on the computer already, and nothing is downloaded unless whoever looks after it allows that.
const offline = process.env.AIDLC_RUN_ID && process.env.AIDLC_APP_DOWNLOADS !== "1" ? ["--offline"] : [];
for (const step of [["pub", "get", ...offline], [...build, "--no-pub"]]) {
  const done = Bun.spawnSync([...flutter, ...step], { stdout: "inherit", stderr: "inherit", env: { ...process.env, CI: "true" } });
  if (!done.success) process.exit(1);
}
const root = path.resolve(import.meta.dir, "../build/web");
const files = new Set([...new Bun.Glob("**/*").scanSync({ cwd: root })].map((f) => f.replaceAll("\\", "/")));
// A wide window shows the app in a frame as large as a phone, and the app measures itself by that frame.
const FRAME = "/phone-frame";
const wide = `<script>if (window.top === window && innerWidth > 600 && Math.min(screen.width, screen.height) > 600) location.replace("${FRAME}?" + encodeURIComponent(location.pathname + location.search + location.hash));</script>`;
const app = (await Bun.file(path.join(root, "index.html")).text()).replace("</head>", () => `${wide}</head>`);
const frame = `<!doctype html><title>Phone</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#d7dae0">
<iframe title="App" width="390" height="844" style="border:0;border-radius:24px;max-height:96vh"></iframe>
<script>let to; try { to = new URL(decodeURIComponent(location.search.slice(1)) || "/", location.origin); } catch {}
document.querySelector("iframe").src = to && to.origin === location.origin ? to.href : "/";</script></body>`;
const page = (html: string) => new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });

Bun.serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  fetch(req) {
    const at = new URL(req.url).pathname;
    if (at === "/health") return new Response("ok");
    if (at === FRAME) return page(frame);
    let name = "";
    try { name = decodeURIComponent(at.slice(1)); } catch { /* no file has this name */ }
    if (name !== "index.html" && files.has(name)) return new Response(Bun.file(path.join(root, name)));
    // Every other address is a page of the app, which finds it itself; a file that is not there is an error.
    if (/^(?:assets|canvaskit|icons)\/|\.\w{2,5}$/.test(name) && name !== "index.html") return new Response("Not found", { status: 404 });
    return page(app);
  },
});
```

## The acceptance test

An app for phones needs no such test: its build takes longer than the tests may, and the deploy check below starts it. For any other app one
criterion is enough: the settings start the app, and its health address and its first page answer. This test shows it; count the
`../` from the test's folder to the project's root folder. The tests have two minutes in all; the packages
are installed and the app is built before them. So for an app that takes long to install and build, start its server alone in this test: the
deploy check below does the rest.

```ts
import { expect, test } from "bun:test";
import settings from "../../.aidlc/project.json";

test("AC-1: the deploy settings start the app, and its health address and first page answer", async () => {
  const { command, health } = settings.deploy.staging, port = 20_000 + Math.floor(Math.random() * 10_000);
  const app = Bun.spawn([command[0] === "bun" ? process.execPath : command[0]!, ...command.slice(1)], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" }, stdout: "inherit", stderr: "inherit",
  });
  try {
    const at = `http://127.0.0.1:${port}`, until = Date.now() + 30_000;
    let well = false;
    while (!well && app.exitCode === null && Date.now() < until) {
      well = await fetch(at + new URL(health).pathname).then((r) => r.ok, () => false);
      if (!well) await Bun.sleep(100);
    }
    expect(well).toBe(true);
    expect((await fetch(`${at}/`)).status).toBe(200);
  } finally {
    app.kill();
    await app.exited;
  }
}, 45_000);
```

## Checking such a change

Once the project's checks are green, the Orchestrator tries the new settings itself: it starts the test server's command from a clean
checkout, on a free port, and stops it again. That is the line "deploy check" in the CI output. PROBLEM: something does not work and goes back to the
Software Engineer. NOTE: something the try could not settle.

- QA Engineer: without a "deploy check" line nobody has started the app this way; say so in notChecked. The live app, its keys and a rollback are
  first tried when a person releases a version; that belongs in notChecked too.
- Security Engineer: the example data and its accounts are made only when `AIDLC_RUN_ID` is set, and nothing else depends on it; the app listens on `HOST` only, serves no hidden file, no test, no data folder and nothing under `.aidlc/`, and no file
  holds the value of a key.
