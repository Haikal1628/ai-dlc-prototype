# The API image. Build from the repo root: `docker build -f apps/api/Dockerfile -t starterkit-api .`
# Serves on API_PORT (4000): `bun src/index.ts`. One-shot migration (schema owner in MIGRATION_DATABASE_URL):
# `docker run --rm -e MIGRATION_DATABASE_URL=… starterkit-api bun run db:migrate`; `bun run db:seed` the same way.
# The job worker is the same image with the command `bun src/worker.ts` (probe GET /healthz on WORKER_HEALTH_PORT, 4100);
# its orchestrator sets that probe, since the HEALTHCHECK below asks the API's port.
FROM oven/bun:1.4.3 AS deps
WORKDIR /app
# Every workspace manifest, so the frozen lockfile matches; only the API's production dependencies are installed.
COPY package.json bun.lock ./
COPY patches patches
COPY apps/api/package.json apps/api/
COPY apps/engine/package.json apps/engine/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
# ponytail: about 289 MB of node_modules (measured on a hand-built copy of this stage), mostly @starterkit/ui's runtime
# dependencies (icons, radix, recharts, react) that come with the workspace although the API imports only ui/lib/*.
# Upgrade path: `bun build src/index.ts --target bun` into one file plus drizzle/ in the image; db/migrate.ts then needs
# an env override for its DIR (it resolves drizzle/ from import.meta.dir, which a bundle moves).
RUN bun install --frozen-lockfile --production --filter @starterkit/api

# Playwright Core 1.63.0 ships Chromium revision 1243. The same API/worker image owns both the executable and its libraries.
FROM mcr.microsoft.com/playwright:v1.63.0-noble
COPY --from=deps /usr/local/bin/bun /usr/local/bin/bun
# The scanners of the AI-DLC security check (PRD 19.9), each at a pinned version; without them a report says "not checked".
# docker-compose.dev.yml installs the same two (test/architecture/images.test.ts).
COPY --from=ghcr.io/gitleaks/gitleaks:v8.30.1 /usr/bin/gitleaks /usr/local/bin/gitleaks
COPY scripts/semgrep.txt scripts/install-semgrep.sh /opt/
RUN sh /opt/install-semgrep.sh
WORKDIR /app
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=4000
COPY --from=deps /app/node_modules node_modules
COPY --from=deps /app/packages packages
COPY --from=deps /app/apps/api/node_modules apps/api/node_modules
COPY --from=deps /app/apps/engine apps/engine
# The workspace sources the API imports: @starterkit/shared, @starterkit/ui/lib/* and, in the worker, the AI-DLC engine with
# the programs it starts (tools) and the texts its agents read (rules, vendor). test/architecture/images.test.ts checks this.
COPY packages/shared/src packages/shared/src
COPY packages/ui/src/lib packages/ui/src/lib
COPY apps/engine/src apps/engine/src
COPY apps/engine/tools apps/engine/tools
COPY apps/engine/rules apps/engine/rules
COPY apps/engine/vendor apps/engine/vendor
COPY apps/api/package.json apps/api/
COPY apps/api/drizzle apps/api/drizzle
COPY apps/api/src apps/api/src
COPY scripts/with-report-mount.sh /app/with-report-mount.sh
WORKDIR /app/apps/api
RUN install -d -m 0700 -o pwuser -g pwuser /var/lib/starterkit/reports
USER pwuser
RUN bun -e 'const { chromium }=require("playwright-core"); const p=chromium.executablePath(); if (!p.includes("chromium-1243/") || !await Bun.file(p).exists()) process.exit(1); const b=await chromium.launch(); try { const page=await b.newPage({javaScriptEnabled:false,offline:true}); await page.setContent("<p>Report</p>"); if (!(await page.pdf()).length) process.exitCode=1; } finally { await b.close(); }'
RUN semgrep --version && gitleaks version
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["bun", "-e", "fetch(`http://127.0.0.1:${process.env.API_PORT}/healthz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["bun", "src/index.ts"]
