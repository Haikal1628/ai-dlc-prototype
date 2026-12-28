/**
 * `next dev` and `next start` for this computer only. Next itself listens on every address the computer has, so anyone
 * on the same network could open the site. WEB_HOST opens it where that is meant: the dev container, whose port
 * docker-compose.dev.yml publishes on 127.0.0.1 alone. An address given on the command line comes after it, and wins.
 */
process.argv.splice(3, 0, "-H", process.env.WEB_HOST?.trim() || "127.0.0.1");
await import("next/dist/bin/next");
