import { Elysia } from "elysia";
import { AidlcAwayBody, AidlcAwayListQuery, AidlcMemberPermissionsBody, AidlcMemberPermissionsListQuery, ArchiveAidlcProjectBody, ConnectAidlcProjectBody, DeleteAidlcProjectBody, DeployKeyBody, AidlcDecisionBody, AidlcDecisionListQuery, AidlcPathBody, AidlcReviewBody, AidlcReopenBody, AidlcReleaseAgainBody, AidlcTryAgainBody, AidlcOwnPortsBody, AidlcStopBody, AidlcActivityListQuery, NewAidlcProjectBody, AidlcEventListQuery, AidlcHomeQuery, AidlcRequestListQuery, AidlcRunListQuery, AidlcSearchQuery, ImportAidlcRunBody, KillSwitchBody, LiveAppBody, MatchPartBody, PlacePartBody, SavePartsBody, SuggestPartsBody, SubmitAidlcRunBody, UpdateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { AdminDecisionQuery, AdminDecisionsQuery, AdminAgentBody, AdminAgentModelsBody, AdminCreatorBody, AdminKillHistoryQuery, AdminNetworkQuery, AdminNetworkRunQuery, AdminPeopleQuery, AdminPolicyBody, AdminResultsQuery, AdminSpendingQuery, AdminSpendRequestQuery } from "@starterkit/shared/contracts/aidlc-admin";
import { FixFindingsBody, NewSecurityCheckBody, SecurityActivityListQuery, SecurityCheckAgainBody, SecurityCheckListQuery } from "@starterkit/shared/contracts/aidlc-security";
import { csvResponse } from "../../kernel/csv-response";
import { downloadAttachment, listRunAttachments, removeAttachment, uploadAttachment } from "./attachments";
import { designPicture, runDesign } from "./designs";
import { designAgain } from "./figma-job";
import { homeWithCreate, newProject, answerPorts, removeProject, retrySetup } from "./new-project";
import { deployKeys, setDeployKey } from "./deploy-keys";
import { switchLive } from "./live-watch";
import { archiveProject, connectProject, deleteProject } from "./project-manage";
import { pushAgain } from "./source-push";
import { body, idParam } from "../../kernel/parse";
import { adminDecision, adminDecisionList, adminDecisionListCsv, adminDecisions } from "./admin-decisions";
import { setAdminCreator } from "./admin-creators";
import { adminPeople, adminPerson } from "./admin-people";
import { adminNetwork, adminNetworkRuns } from "./admin-network";
import { adminResults } from "./admin-results";
import { requireAppAdmin } from "./admin-access";
import { adminAgents, adminKillHistory, adminPolicy, saveAdminPolicy, saveAgentModels, switchAdminAgent } from "./admin-settings";
import { adminSpending, adminSpendRequests, adminSpendRequestsCsv } from "./admin-spending";
import { guard } from "../auth";
import { aidlcStream } from "./stream";
import { awayPage, endAway, setAway } from "./away";
import { memberPermissionsPage, setMemberPermissions } from "./member-flags";
import { matchRequest, partsOf, placePart, retryPartsWrite, saveParts, suggestParts } from "./parts";
import { searchOf, orgKillOf, setOrgKill, decideRun, moveToFull, reviewRun, decisionPage, requestPage, activityPage, eventPage, importRun, projectOf, projectPlace, runDetail, runPage, runPlace, setKillSwitch, stopRequest, reopenRequest, releaseAgain, tryAgain, submitRun, updateProject } from "./service";
import { checkActivity, checkAgain, checkPage, newCheck, removeCheck, securityCheck } from "./security-checks";
import { fixFindings } from "./security-fix";
import { productOf, productPicture, runProduct } from "./product";
import { workerSeen } from "./worker-seen";

/**
 * DEC-066: a space's AI-DLC project, its runs and events. Sending a request and deciding on a run need only `aidlc.view`
 * at the guard: who may do which is the PRD role (`viewerFor`), read in the transaction after the run row's lock.
 */
export const aidlcController = () =>
  new Elysia()
    .use(guard)
    // Home spans the caller's spaces: any live session; homeOf reads only the spaces where they hold aidlc.view.
    .get("/v1/aidlc/home", (c) => homeWithCreate(c.ctx, c.query), { query: AidlcHomeQuery, guard: null })
    .get("/v1/aidlc/search", (c) => searchOf(c.ctx, c.query), { query: AidlcSearchQuery, guard: null })
    // The admin pages (Q9 on): the app's Admins only, checked in admin-results.ts before any read.
    .get("/v1/aidlc/admin/results", (c) => adminResults(c.ctx, c.query), { query: AdminResultsQuery, guard: null })
    .get("/v1/aidlc/admin/results/network", (c) => adminNetwork(c.ctx, c.query), { query: AdminNetworkQuery, guard: null })
    .get("/v1/aidlc/admin/results/network/runs", (c) => adminNetworkRuns(c.ctx, c.query), { query: AdminNetworkRunQuery, guard: null })
    .get("/v1/aidlc/admin/people", (c) => adminPeople(c.ctx, c.query), { query: AdminPeopleQuery, guard: null })
    .get("/v1/aidlc/admin/people/:id", (c) => adminPerson(c.ctx, c.params.id), { guard: null })
    .put("/v1/aidlc/admin/creators/:id", async (c) => { requireAppAdmin(c.ctx); return setAdminCreator(c.ctx, c.params.id, await body(c, AdminCreatorBody)); }, { guard: null })
    .get("/v1/aidlc/admin/spending", (c) => adminSpending(c.ctx, c.query), { query: AdminSpendingQuery, guard: null })
    .get("/v1/aidlc/admin/spending/requests", async (c) => (c.query.format === "csv" ? csvResponse("cost-per-request", await adminSpendRequestsCsv(c.ctx, c.query)) : adminSpendRequests(c.ctx, c.query)), { query: AdminSpendRequestQuery, guard: null })
    .get("/v1/aidlc/admin/decisions/summary", (c) => adminDecisions(c.ctx, c.query), { query: AdminDecisionsQuery, guard: null })
    .get("/v1/aidlc/admin/decisions", async (c) => (c.query.format === "csv" ? csvResponse("run-decisions", await adminDecisionListCsv(c.ctx, c.query)) : adminDecisionList(c.ctx, c.query)), { query: AdminDecisionQuery, guard: null })
    .get("/v1/aidlc/admin/decisions/:id", (c) => adminDecision(c.ctx, c.params.id), { guard: null })
    .get("/v1/aidlc/admin/kill-history", (c) => adminKillHistory(c.ctx, c.query), { query: AdminKillHistoryQuery, guard: null })
    .get("/v1/aidlc/admin/policy", (c) => adminPolicy(c.ctx), { guard: null })
    .post("/v1/aidlc/admin/policy", async (c) => { requireAppAdmin(c.ctx); return saveAdminPolicy(c.ctx, await body(c, AdminPolicyBody)); }, { guard: null })
    .get("/v1/aidlc/admin/agents", (c) => adminAgents(c.ctx), { guard: null })
    .post("/v1/aidlc/admin/agents", async (c) => { requireAppAdmin(c.ctx); return switchAdminAgent(c.ctx, await body(c, AdminAgentBody)); }, { guard: null })
    .post("/v1/aidlc/admin/agents/models", async (c) => { requireAppAdmin(c.ctx); return saveAgentModels(c.ctx, await body(c, AdminAgentModelsBody)); }, { guard: null })
    // The Requests and Decisions pages (PRD 12.4) span the caller's spaces the same way.
    .get("/v1/aidlc/requests", (c) => requestPage(c.ctx, c.query), { query: AidlcRequestListQuery, guard: null })
    .get("/v1/aidlc/decisions", (c) => decisionPage(c.ctx, c.query), { query: AidlcDecisionListQuery, guard: null })
    // Where a run lives, for the run page's address (PRD 12.4): any live session; runPlace reads only aidlc.view spaces.
    .get("/v1/aidlc/runs/:id", (c) => runPlace(c.ctx, idParam(c.params.id, "run")), { guard: null })
    // Where a project lives, for the project page's address (PRD 12.4), read the same way.
    .get("/v1/aidlc/projects/:id", (c) => projectPlace(c.ctx, idParam(c.params.id, "AI-DLC project")), { guard: null })
    // Security checks (PRD 19.9) are of a project or of a repository without one, so who may is decided in security-checks.ts.
    .get("/v1/aidlc/security-checks", (c) => checkPage(c.ctx, c.query), { query: SecurityCheckListQuery, guard: null })
    .post("/v1/aidlc/security-checks", async (c) => { const x = await newCheck(c.ctx, await body(c, NewSecurityCheckBody)); c.set.status = 201; return x; }, { guard: null })
    .get("/v1/aidlc/security-checks/:id", (c) => securityCheck(c.ctx, idParam(c.params.id, "security check")), { guard: null })
    .get("/v1/aidlc/security-checks/:id/activity", (c) => checkActivity(c.ctx, idParam(c.params.id, "security check"), c.query), { query: SecurityActivityListQuery, guard: null })
    .post("/v1/aidlc/security-checks/:id/again", async (c) => { const b = await body(c, SecurityCheckAgainBody), x = await checkAgain(c.ctx, idParam(c.params.id, "security check"), b); c.set.status = 201; return x; }, { guard: null })
    .post("/v1/aidlc/security-checks/:id/fix", async (c) => { const b = await body(c, FixFindingsBody), x = await fixFindings(c.ctx, idParam(c.params.id, "security check"), b); c.set.status = 201; return x; }, { guard: null })
    .delete("/v1/aidlc/security-checks/:id", async (c) => { await removeCheck(c.ctx, idParam(c.params.id, "security check")); c.set.status = 204; }, { guard: null })
    .get("/v1/spaces/:spaceId/aidlc/project", (c) => projectOf(c.ctx), { guard: { space: "aidlc.view" } })
    // Parts (PRD 0.85): every member reads them and asks a request's part; the PO and the Admin (aidlc.parts) change them.
    .get("/v1/spaces/:spaceId/aidlc/parts", (c) => partsOf(c.ctx), { guard: { space: "aidlc.view" } })
    .put("/v1/spaces/:spaceId/aidlc/parts", async (c) => saveParts(c.ctx, await body(c, SavePartsBody)), { guard: { space: "aidlc.parts" } })
    .post("/v1/spaces/:spaceId/aidlc/parts/suggest", async (c) => suggestParts(c.ctx, await body(c, SuggestPartsBody)), { guard: { space: "aidlc.parts" } })
    .post("/v1/spaces/:spaceId/aidlc/parts/place", async (c) => placePart(c.ctx, await body(c, PlacePartBody)), { guard: { space: "aidlc.parts" } })
    .post("/v1/spaces/:spaceId/aidlc/parts/write", (c) => retryPartsWrite(c.ctx), { guard: { space: "aidlc.parts" } })
    .post("/v1/spaces/:spaceId/aidlc/parts/match", async (c) => matchRequest(c.ctx, await body(c, MatchPartBody)), { guard: { space: "aidlc.view" } })
    // PRD 4.4: a member marks only themselves away (awayProblem, read after their membership rows' lock).
    .get("/v1/spaces/:spaceId/aidlc/away", (c) => awayPage(c.ctx, c.query), { query: AidlcAwayListQuery, guard: { space: "aidlc.view" } })
    .post(
      "/v1/spaces/:spaceId/aidlc/away",
      async (c) => {
        const b = await body(c, AidlcAwayBody);
        const result = await setAway(c.ctx, b);
        c.set.status = 201;
        return result;
      },
      { guard: { space: "aidlc.view" } },
    )
    .post("/v1/spaces/:spaceId/aidlc/away/:id/end", (c) => endAway(c.ctx, idParam(c.params.id, "away period")), { guard: { space: "aidlc.view" } })
    // Q17 (PRD 1.18): a Member's two permissions; every member reads them, the Product Owner and the app's Admin set them.
    .get("/v1/spaces/:spaceId/aidlc/member-permissions", (c) => memberPermissionsPage(c.ctx, c.query), { query: AidlcMemberPermissionsListQuery, guard: { space: "aidlc.view" } })
    .patch(
      "/v1/spaces/:spaceId/aidlc/member-permissions/:userId",
      async (c) => {
        const b = await body(c, AidlcMemberPermissionsBody);
        return setMemberPermissions(c.ctx, idParam(c.params.userId, "Member"), b);
      },
      { guard: { space: "aidlc.manage" } },
    )
    // New project (F-A5): any live session; mayCreateProject decides who, before the location is read. The only way to make one.
    .post(
      "/v1/aidlc/projects",
      async (c) => {
        const b = await body(c, NewAidlcProjectBody);
        const result = await newProject(c.ctx, b);
        c.set.status = 201;
        return result;
      },
      { guard: null },
    )
    .post("/v1/spaces/:spaceId/aidlc/project/setup/retry", (c) => retrySetup(c.ctx), { guard: { space: "aidlc.manage" } })
    // Its own ports, or the ones another project of the same repository has too (PRD 19.6 R-4).
    .post("/v1/spaces/:spaceId/aidlc/project/ports", async (c) => answerPorts(c.ctx, await body(c, AidlcOwnPortsBody)), { guard: { space: "aidlc.manage" } })
    // A project that is set up (PRD 1.31): connected to an empty GitHub repository, archived or restored, deleted by an Admin.
    .post("/v1/spaces/:spaceId/aidlc/project/source", async (c) => connectProject(c.ctx, await body(c, ConnectAidlcProjectBody)), { guard: { space: "aidlc.manage" } })
    .post("/v1/spaces/:spaceId/aidlc/project/archive", async (c) => archiveProject(c.ctx, await body(c, ArchiveAidlcProjectBody)), { guard: { space: "aidlc.manage", archivedToo: true } })
    .post("/v1/spaces/:spaceId/aidlc/project/live", async (c) => switchLive(c.ctx, await body(c, LiveAppBody)), { guard: { space: "aidlc.manage", archivedToo: true } })
    // The keys its releases need (kontrak G3 section 6): names and whether they are set, never a value; an Admin fills them in.
    .get("/v1/spaces/:spaceId/aidlc/project/deploy-keys", (c) => deployKeys(c.ctx), { guard: { space: "aidlc.manage" } })
    .put("/v1/spaces/:spaceId/aidlc/project/deploy-keys", async (c) => setDeployKey(c.ctx, await body(c, DeployKeyBody)), { guard: { space: "aidlc.manage" } })
    .post("/v1/spaces/:spaceId/aidlc/project/delete", async (c) => {
      const b = await body(c, DeleteAidlcProjectBody);
      await deleteProject(c.ctx, b);
      c.set.status = 204;
    }, { guard: { space: "aidlc.manage", archivedToo: true } })
    .post("/v1/spaces/:spaceId/aidlc/runs/:id/push", async (c) => {
      await pushAgain(c.ctx, idParam(c.params.id, "run"));
      c.set.status = 202;
      return null;
    }, { guard: { space: "aidlc.manage" } })
    .post("/v1/spaces/:spaceId/aidlc/runs/:id/hold", async (c) => {
      await pushAgain(c.ctx, idParam(c.params.id, "run"), true);
      c.set.status = 202;
      return null;
    }, { guard: { space: "aidlc.manage" } })
    .post("/v1/spaces/:spaceId/aidlc/runs/:id/design/retry", async (c) => {
      await designAgain(c.ctx, idParam(c.params.id, "run"));
      c.set.status = 202;
      return null;
    }, { guard: { space: "aidlc.manage" } })
    .delete(
      "/v1/spaces/:spaceId/aidlc/project",
      async (c) => {
        await removeProject(c.ctx);
        c.set.status = 204;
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
    // The organisation's kill switch (Q4): read by anyone signed in; changed by the app's Admins (a PRD role, checked in
    // the transaction, like the module's decisions).
    .get("/v1/aidlc/worker", () => workerSeen(), { guard: null })
    .get("/v1/aidlc/kill", (c) => orgKillOf(c.ctx), { guard: null })
    .post(
      "/v1/aidlc/kill",
      async (c) => {
        const b = await body(c, KillSwitchBody);
        return setOrgKill(c.ctx, b);
      },
      { guard: null },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/project/kill",
      async (c) => {
        const b = await body(c, KillSwitchBody);
        return setKillSwitch(c.ctx, b);
      },
      { guard: { space: "aidlc.kill" } },
    )
    .get("/v1/spaces/:spaceId/aidlc/stream", ({ ctx, request }) => aidlcStream(ctx, request), { guard: { space: "aidlc.view" } })
    .get("/v1/spaces/:spaceId/aidlc/runs", (c) => runPage(c.ctx, c.query), { query: AidlcRunListQuery, guard: { space: "aidlc.view" } })
    // A request's attached file (F-A7): the raw file is the body, read only by uploadAttachment, after the guard.
    .post(
      "/v1/spaces/:spaceId/aidlc/attachments",
      async (c) => {
        const made = await uploadAttachment(c.ctx, c.request);
        c.set.status = 201;
        return made;
      },
      { guard: { space: "aidlc.view" } },
    )
    .delete("/v1/spaces/:spaceId/aidlc/attachments/:id", (c) => removeAttachment(c.ctx, idParam(c.params.id, "attached file")), { guard: { space: "aidlc.view" } })
    .get("/v1/spaces/:spaceId/aidlc/runs/:id/attachments", (c) => listRunAttachments(c.ctx, idParam(c.params.id, "run")), { guard: { space: "aidlc.view" } })
    .get(
      "/v1/spaces/:spaceId/aidlc/runs/:id/attachments/:fileId",
      (c) => downloadAttachment(c.ctx, idParam(c.params.id, "run"), idParam(c.params.fileId, "attached file")),
      { guard: { space: "aidlc.view" } },
    )
    // The run's newest design in Figma and its stored pictures (rancangan-figma.md, step 3), seen without a Figma account.
    .get("/v1/spaces/:spaceId/aidlc/runs/:id/design", (c) => runDesign(c.ctx, idParam(c.params.id, "run")), { guard: { space: "aidlc.view" } })
    .get(
      "/v1/spaces/:spaceId/aidlc/designs/:id/pictures/:pictureId",
      (c) => designPicture(c.ctx, idParam(c.params.id, "design"), idParam(c.params.pictureId, "picture")),
      { guard: { space: "aidlc.view" } },
    )
    // The product plan (PRD 19.2): what can be planned and the approved list; a plan's own documents and pictures.
    .get("/v1/spaces/:spaceId/aidlc/product", (c) => productOf(c.ctx), { guard: { space: "aidlc.view" } })
    .get("/v1/spaces/:spaceId/aidlc/runs/:id/product", (c) => runProduct(c.ctx, idParam(c.params.id, "run")), { guard: { space: "aidlc.view" } })
    .get(
      "/v1/spaces/:spaceId/aidlc/runs/:id/product/pictures/:name",
      (c) => productPicture(c.ctx, idParam(c.params.id, "run"), c.params.name),
      { guard: { space: "aidlc.view" } },
    )
    .get(
      "/v1/spaces/:spaceId/aidlc/runs/:id/product/before/:name",
      (c) => productPicture(c.ctx, idParam(c.params.id, "run"), c.params.name, "before"),
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs",
      async (c) => {
        const b = await body(c, SubmitAidlcRunBody);
        const result = await submitRun(c.ctx, b);
        c.set.status = 201;
        return result;
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/import",
      async (c) => {
        const b = await body(c, ImportAidlcRunBody);
        const result = await importRun(c.ctx, b);
        c.set.status = 201;
        return result;
      },
      { guard: { space: "aidlc.manage" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/decisions",
      async (c) => {
        const b = await body(c, AidlcDecisionBody);
        return decideRun(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/path",
      async (c) => {
        const b = await body(c, AidlcPathBody);
        return moveToFull(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/stop",
      async (c) => {
        const b = await body(c, AidlcStopBody);
        return stopRequest(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/reopen",
      async (c) => {
        const b = await body(c, AidlcReopenBody);
        return reopenRequest(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/release-again",
      async (c) => {
        const b = await body(c, AidlcReleaseAgainBody);
        return releaseAgain(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/try-again",
      async (c) => {
        const b = await body(c, AidlcTryAgainBody);
        return tryAgain(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .post(
      "/v1/spaces/:spaceId/aidlc/runs/:id/review",
      async (c) => {
        const b = await body(c, AidlcReviewBody);
        return reviewRun(c.ctx, idParam(c.params.id, "run"), b);
      },
      { guard: { space: "aidlc.view" } },
    )
    .get("/v1/spaces/:spaceId/aidlc/runs/:id", (c) => runDetail(c.ctx, idParam(c.params.id, "run")), { guard: { space: "aidlc.view" } })
    .get("/v1/spaces/:spaceId/aidlc/runs/:id/events", (c) => eventPage(c.ctx, idParam(c.params.id, "run"), c.query), {
      query: AidlcEventListQuery,
      guard: { space: "aidlc.view" },
    })
    .get("/v1/spaces/:spaceId/aidlc/runs/:id/activity", (c) => activityPage(c.ctx, idParam(c.params.id, "run"), c.query), {
      query: AidlcActivityListQuery,
      guard: { space: "aidlc.view" },
    });
