import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { ApiError } from "../../kernel/errors";
import type { Ctx } from "../auth";
import { APP_ADMIN_ROLE, projectSpaces } from "./app-admin";

/**
 * Who opens the AI-DLC admin pages (Q9, design's ruling 21 Dec 2026): the app's Admins, the global role Admin or
 * Superadmin, the one list in `isAppAdmin` (the same people escalations reach). It is a role, not a permission, so the
 * route's guard is null (a live session) and every admin service calls this first, before any read, like the
 * organisation's kill switch (`setOrgKill`). The roles come from this request's session: a removed role applies on the
 * next request.
 */
export function requireAppAdmin(ctx: Ctx): void {
  if (!isAppAdmin(ctx.user.roles)) throw new ApiError("forbidden", "Only an Admin can open the admin pages.");
}

/**
 * Every space that holds an AI-DLC project: the spaces an app Admin's lists read (`projectSpaces` of the role Admin). A
 * Superadmin passes `requireAppAdmin` too and sees the same organisation-wide set.
 */
export const aidlcSpaceIds = (): Promise<string[]> => projectSpaces({ roles: [APP_ADMIN_ROLE] });
