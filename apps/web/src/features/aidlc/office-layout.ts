import type { DeskRole } from "./network";
import type { OfficeWho } from "./office-model";

/**
 * The office floor (the approved v2 mockup, `.superpowers/scratch/review/kantor-3d-v2/office3d.js`), in metres: x left to
 * right (−8 to 8), z back to front (−5 to 5). The still view and the 3D scene both place everyone from here.
 */
export const ROOM = { w: 16, d: 10 } as const;
export const TABLE = { x: 0, z: 1.6, r: 1.2, seat: 1.68 } as const;
export const DOOR = { z0: 3.35, z1: 4.55 } as const;
/** The QA glass room, right back; the rack of the automatic checks beside the Software Engineer. */
export const GLASS = { x0: 3.0, x1: 7.9, z0: -5, z1: -1 } as const;
export const RACK = { x: -0.4, z: -4.2 } as const;
export const CONSOLE = { x: -0.4, z: -3.25 } as const;

type Agent = Exclude<OfficeWho, "owner" | "approver">;
/** Each agent's desk: its centre and which way the sitter faces (ry, radians; 0 faces the back wall). */
export const DESKS: Record<Agent, { x: number; z: number; ry: number }> = {
  ba: { x: -6.6, z: -3.9, ry: 0 }, planner: { x: -4.5, z: -3.9, ry: 0 }, architect: { x: -2.4, z: -3.9, ry: 0 },
  builder: { x: 1.6, z: -3.9, ry: 0 }, qa: { x: 4.4, z: -3.9, ry: 0 }, security: { x: 6.6, z: -3.9, ry: 0 },
  designer: { x: -6.6, z: -0.6, ry: Math.PI / 2 }, testauto: { x: -6.6, z: 1.6, ry: Math.PI / 2 },
};
/** Where an agent sits at its desk: in front of it, on the side it faces from. */
export function deskSeat(who: Agent): { x: number; z: number } {
  const d = DESKS[who];
  return { x: d.x + Math.sin(d.ry) * 0.68, z: d.z + Math.cos(d.ry) * 0.68 };
}
/** Each one's chair around the round table (angle in radians, 0 = +x): the Owner and the Approver side by side at the front left. */
export const TABLE_ANGLE: Record<OfficeWho, number> = {
  owner: 2.55, approver: 2.0, ba: 3.25, planner: 3.85, architect: 4.45, builder: 5.05, qa: 5.65,
  security: 0.0, designer: 0.65, testauto: 1.3,
};
export function tableSeat(who: OfficeWho): { x: number; z: number } {
  const a = TABLE_ANGLE[who];
  return { x: TABLE.x + Math.cos(a) * TABLE.seat, z: TABLE.z + Math.sin(a) * TABLE.seat };
}
/** The role behind each one, for its name (deskRole) and its colour (--role-*). */
export const OFFICE_ROLE: Record<OfficeWho, DeskRole> = {
  owner: "Owner", approver: "Approver", ba: "BusinessAnalyst", planner: "Planner", architect: "Architect",
  designer: "Designer", testauto: "TestAutomation", builder: "Builder", security: "Security", qa: "QA",
};
