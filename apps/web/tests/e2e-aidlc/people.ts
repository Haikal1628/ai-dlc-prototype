import path from "node:path";
import { SCRATCH } from "../e2e/global-setup";

/** The fictional people of the demo seed (apps/api/src/db/seed/aidlc.ts), by what they may do in "Tasks app". */
export const PEOPLE = { member: "rina.saputri", owner: "owen.halim", admin: "ana.kusuma", viewer: "obi.tanoto", outsider: "sari.lestari" } as const;
export type Role = keyof typeof PEOPLE;
export const stateOf = (role: Role) => path.join(SCRATCH, `aidlc-${role}.json`);
