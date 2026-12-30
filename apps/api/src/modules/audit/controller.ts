// /v1/audit/*. Read-only, so nothing is recorded. Query 400 → guard 401/403 →
// page, or with `format=csv` the whole filtered list (newest first, CSV_MAX_ROWS at most) instead of a page.
import { Elysia } from "elysia";
import { ActivityQuery, AuthLogQuery } from "@starterkit/shared/contracts/audit";
import { csvResponse } from "../../kernel/csv-response";
import { guard } from "../auth";
import { idParam } from "../../kernel/parse";
import { activityCsv, activityFacets, activityDetail, activityPage, authLogCsv, authLogFacets, authLogPage } from "./service";

/** The routes of /v1/audit. */
export const auditController = () =>
  new Elysia()
    .use(guard)
    .get("/v1/audit/activity", async ({ query }) => (query.format === "csv" ? csvResponse("activity", await activityCsv(query)) : activityPage(query)),
      { query: ActivityQuery, guard: "audit.view" })
    .get("/v1/audit/activity/facets", ({ query }) => activityFacets(query), { query: ActivityQuery, guard: "audit.view" })
    .get("/v1/audit/activity/:id", ({ params }) => activityDetail(idParam(params.id, "activity entry")), { guard: "audit.view" })
    .get("/v1/audit/auth", async ({ query }) => (query.format === "csv" ? csvResponse("sign-in", await authLogCsv(query)) : authLogPage(query)),
      { query: AuthLogQuery, guard: "audit.view" })
    .get("/v1/audit/auth/facets", ({ query }) => authLogFacets(query), { query: AuthLogQuery, guard: "audit.view" });
