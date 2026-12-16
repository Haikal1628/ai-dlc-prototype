import { Elysia } from "elysia";
import { AidlcEventListQuery, AidlcRunListQuery, CreateAidlcProjectBody, KillSwitchBody, UpdateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { body, idParam } from "../../kernel/parse";
import { guard } from "../auth";
import { createProject, eventPage, projectOf, runDetail, runPage, setKillSwitch, updateProject } from "./service";

/** DEC-066: a space's AI-DLC project, its runs and events. Decisions on runs (WB 4b) follow the PRD roles. */
export const aidlcController = () =>
  new Elysia()
    .use(guard)
    .get("/v1/spaces/:spaceId/aidlc/project", (c) => projectOf(c.ctx), { guard: { space: "aidlc.view" } })
    .post(
      "/v1/spaces/:spaceId/aidlc/project",
      async (c) => {
        const b = await body(c, CreateAidlcProjectBody);
        const result = await createProject(c.ctx, b);
        c.set.status = 201;
        return result;
      },
      { guard: { space: "aidlc.manage" } },
    )
    .patch(
      "/v1/spaces/:spaceId/aidlc/project",
      async (c) => {
        const b = await body(c, UpdateAidlcProjectBody);
        return updateProject(c.ctx, b);
      },
      { guard: { space: "aidlc.manage" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/project/kill",
      async (c) => {
        const b = await body(c, KillSwitchBody);
        return setKillSwitch(c.ctx, b);
      },
      { guard: { space: "aidlc.manage" } },
    )
    .get("/v1/spaces/:spaceId/aidlc/runs", (c) => runPage(c.ctx, c.query), { query: AidlcRunListQuery, guard: { space: "aidlc.view" } })
    .get("/v1/spaces/:spaceId/aidlc/runs/:id", (c) => runDetail(c.ctx, idParam(c.params.id, "run")), { guard: { space: "aidlc.view" } })
    .get("/v1/spaces/:spaceId/aidlc/runs/:id/events", (c) => eventPage(c.ctx, idParam(c.params.id, "run"), c.query), {
      query: AidlcEventListQuery,
      guard: { space: "aidlc.view" },
    });
