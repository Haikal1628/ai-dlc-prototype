// GitHub as git sees it, on this computer: `https://github.com/` is led to a TLS server on 127.0.0.1 that serves bare
// repositories with git's own `http-backend` and answers only the sign-in the test's git config hands out, as a private
// repository does. Nothing here can reach the network: the git calls get this folder as HOME.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { selfSigned } from "./fake-provider";

export type FakeGithub = {
  /** The bare repository behind `https://github.com/<owner>/<repo>`, with or without `.git`, made empty. */
  repo: (owner: string, repo: string) => string;
  /** What reached the server: method, path, and whether the call was signed in. */
  calls: { what: string; signedIn: boolean }[];
  /** The password the test's git config hands out; it belongs in no answer and no log. */
  token: string;
  /** From now on nobody may write, as with a branch rule or a sign-in that only reads. */
  readOnly: () => void;
  stop: () => Promise<void>;
};

export function fakeGithub(dir: string): FakeGithub {
  const root = path.join(dir, "github"), home = path.join(dir, "home"), before = process.env.HOME;
  const token = `test-${crypto.randomUUID()}`, calls: FakeGithub["calls"] = [];
  let writes = true;
  mkdirSync(root, { recursive: true });
  mkdirSync(home);
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0, tls: selfSigned(),
    async fetch(req) {
      const u = new URL(req.url), signedIn = req.headers.get("authorization") === `Basic ${Buffer.from(`bot:${token}`).toString("base64")}`;
      calls.push({ what: `${req.method} ${u.pathname}${u.search}`, signedIn });
      if (!signedIn) return new Response("", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="GitHub"' } });
      if (!writes && u.href.includes("receive-pack")) return new Response("", { status: 403 });
      const body = new Uint8Array(await req.arrayBuffer());
      const p = Bun.spawn(["git", "http-backend"], {
        stdin: body, stdout: "pipe", stderr: "ignore",
        env: {
          ...process.env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: "1", REMOTE_USER: "bot", REQUEST_METHOD: req.method, PATH_INFO: u.pathname.replace(".git/", "/"), QUERY_STRING: u.search.slice(1),
          CONTENT_TYPE: req.headers.get("content-type") ?? "", CONTENT_LENGTH: String(body.length), HTTP_CONTENT_ENCODING: req.headers.get("content-encoding") ?? "", GIT_PROTOCOL: req.headers.get("git-protocol") ?? "",
        },
      });
      const out = Buffer.from(await new Response(p.stdout).arrayBuffer()), end = out.indexOf("\r\n\r\n");
      const headers = new Headers(out.subarray(0, end).toString().split("\r\n").map((l): [string, string] => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
      const status = Number(headers.get("status")?.slice(0, 3) ?? 200);
      headers.delete("status");
      return new Response(out.subarray(end + 4), { status, headers });
    },
  });
  const here = `https://127.0.0.1:${server.port}/`;
  // The empty helper first: the computer's own sign-in is never asked and never told about this one.
  writeFileSync(path.join(home, ".gitconfig"), [
    `[url "${here}"]`, "  insteadOf = https://github.com/", `[http "${here}"]`, "  sslVerify = false",
    "[credential]", "  helper =", `  helper = "!f() { echo username=bot; echo password=${token}; }; f"`, "",
  ].join("\n"));
  process.env.HOME = home;
  return {
    calls, token, readOnly: () => { writes = false; },
    repo: (owner, repo) => {
      const at = path.join(root, owner, repo);
      Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", at]);
      return at;
    },
    stop: async () => {
      if (before === undefined) delete process.env.HOME; else process.env.HOME = before;
      await server.stop(true);
    },
  };
}
