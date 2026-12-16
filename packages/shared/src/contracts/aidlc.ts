import { z } from "zod";
import { ListQuery, sortParam } from "./common";

/**
 * The aidlc module's contract (DEC-066): a space's AI-DLC project, its runs and their events. Decisions on a run follow the
 * PRD roles (`aidlc/space-roles.ts`), not these permissions; `aidlc.view` reads, `aidlc.manage` changes the settings and
 * the kill switch. `live` (Claude Code calls) is not set here: it needs the owner's OK per environment.
 */
const name = z.string().trim().min(1).max(100);
/**
 * The repository's folder as a name under the server's repositories root (AIDLC_REPOS_ROOT): segments of letters, digits,
 * ".", "_" and "-", each starting with a letter or digit, so no absolute path, drive or "..". The server resolves it.
 */
const repoPath = z.string().trim().max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/, "Give a folder name inside the repositories root, such as tasks-app.")
  .refine((p) => !p.split("/").includes(".."), "Give a folder name inside the repositories root, such as tasks-app.");
const approvals = z.union([z.literal(1), z.literal(2)]);
const slaHours = z.int().min(1).max(720);

export const AidlcProjectDto = z.object({
  id: z.uuid(),
  name: z.string(),
  repoPath: z.string(),
  highRiskApprovals: approvals,
  slaHours: z.int(),
  live: z.boolean(),
  killed: z.object({ at: z.string(), by: z.uuid().nullable(), reason: z.string() }).nullable(),
  createdAt: z.string(),
});
export type AidlcProjectDto = z.infer<typeof AidlcProjectDto>;

export const CreateAidlcProjectBody = z.strictObject({ name, repoPath, highRiskApprovals: approvals.default(2), slaHours: slaHours.default(24) });
export type CreateAidlcProjectBody = z.infer<typeof CreateAidlcProjectBody>;
export const UpdateAidlcProjectBody = z.strictObject({ name: name.optional(), highRiskApprovals: approvals.optional(), slaHours: slaHours.optional() });
export type UpdateAidlcProjectBody = z.infer<typeof UpdateAidlcProjectBody>;

/** Turn the project's kill switch on (no agent step runs, no run starts) or off; a reason both ways. */
export const KillSwitchBody = z.strictObject({ on: z.boolean(), reason: z.string().trim().min(1).max(500) });
export type KillSwitchBody = z.infer<typeof KillSwitchBody>;

export const AidlcRunListQuery = ListQuery.extend({ sort: sortParam(["number", "updatedAt"]), stage: z.string().regex(/^[a-z0-9]+$/).max(20).optional() });
export type AidlcRunListQuery = z.infer<typeof AidlcRunListQuery>;

export const AidlcRunRowDto = z.object({
  id: z.uuid(),
  number: z.int(),
  title: z.string(),
  requester: z.string(),
  stage: z.string(),
  seq: z.int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AidlcRunRowDto = z.infer<typeof AidlcRunRowDto>;

/** A run with its state (the shared `RunState`, `aidlc/run.ts`). */
export const AidlcRunDetailDto = AidlcRunRowDto.extend({ run: z.record(z.string(), z.unknown()) });
export type AidlcRunDetailDto = z.infer<typeof AidlcRunDetailDto>;

export const AidlcEventListQuery = ListQuery.extend({ sort: sortParam(["seq"]) });
export type AidlcEventListQuery = z.infer<typeof AidlcEventListQuery>;

/** One event of a run's log (schema v2, `aidlc/events.ts`). */
export const AidlcEventDto = z.object({ seq: z.int(), at: z.string(), event: z.record(z.string(), z.unknown()) });
export type AidlcEventDto = z.infer<typeof AidlcEventDto>;
