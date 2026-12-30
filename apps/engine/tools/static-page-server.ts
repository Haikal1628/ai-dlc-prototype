/**
 * Serves one plain HTML page and the files beside it for a run's test server: `bun --cwd=<this folder> static-page-server.ts
 * <page> <checkout>`, on PORT. On this computer only, read only, and never a file outside the checkout, a hidden one
 * (.git, .aidlc, .env) or a link that leads out. Runs nothing of the project.
 */
import { realpathSync, statSync } from "node:fs";
import path from "node:path";

const root = realpathSync(process.argv[3]!);
const home = path.posix.dirname(process.argv[2] ?? "index.html");

function find(rel: string): string | null {
  try {
    let file = realpathSync(path.join(root, rel));
    if (statSync(file).isDirectory()) file = realpathSync(path.join(file, "index.html"));
    const inside = path.relative(root, file);
    if (inside.startsWith("..") || path.isAbsolute(inside) || inside.split(path.sep).some((s) => s.startsWith("."))) return null;
    return statSync(file).isFile() ? file : null;
  } catch { return null; }
}

Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT),
  fetch(req) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    let rel: string;
    try { rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, ""); } catch { return new Response("Not found", { status: 404 }); }
    if (rel.split(/[\\/]/).some((s) => s.startsWith(".")) || /[\0:]/.test(rel)) return new Response("Not found", { status: 404 });
    // A page written for the site's root asks for /styles.css: looked up beside the page too.
    const file = (rel && find(rel)) || find(path.posix.join(home, rel));
    if (!file) return new Response("Not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  },
});
