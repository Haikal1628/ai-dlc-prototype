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
