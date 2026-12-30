import type { DeskRole } from "./network";
import type { OfficeWho } from "./office-model";

/**
 * The office on floor 14 (PRD §12.12.7a "Loader, intro menara, dan lantai 14"; the approved mockup
 * `.superpowers/scratch/review/tower-k3d7/tower7.html`, 19 Dec 2026), in metres: x west to east, z back to front. The still
 * view, the walks and the 3D scene all place everything from here.
 *
 * The floor follows the tower's plan: a glass half-cylinder at the west end, a long curved front, the back wall straight
 * at z −5, and the lift lobby at the east end. The lift is the only way in and out (no door).
 */
export const FLOOR = {
  /** The west end: half a circle round (cx, cz). */
  cx: -6, cz: 0, r: 5.4,
  /** The east end: the lobby's straight front from x0, the floor's east edge at x1. */
  x0: 14, x1: 20.5, z1: 1.5,
  /** The back wall's inner face. */
  back: -5,
} as const;

/** The front edge's z at x, between the half-circle and the lobby: it bulges out past the table, then comes in to the lobby. */
export function frontZ(x: number): number {
  if (x <= FLOOR.cx) return Math.sqrt(Math.max(0, FLOOR.r * FLOOR.r - (x - FLOOR.cx) ** 2)) + FLOOR.cz;
  if (x >= FLOOR.x0) return FLOOR.z1;
  const t = (x - FLOOR.cx) / (FLOOR.x0 - FLOOR.cx);
  return FLOOR.r - (FLOOR.r - FLOOR.z1) * t ** 1.5 + 2.6 * Math.sin(Math.PI * t);
}

/** The floor's outline, `inset` metres in from its edge, clockwise from the west end's front (the mockup's floorPlan). */
export function floorOutline(inset = 0, steps = 24): { x: number; z: number }[] {
  const arc = Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI / 2 + (Math.PI * i) / 20;
    return { x: FLOOR.cx + Math.cos(a) * (FLOOR.r - inset), z: FLOOR.cz + Math.sin(a) * (FLOOR.r - inset) };
  });
  const front = Array.from({ length: steps + 1 }, (_, i) => {
    const x = FLOOR.cx + ((FLOOR.x0 - FLOOR.cx) * (steps - i)) / steps;
    return { x: i === 0 ? x - inset : x, z: frontZ(x) - inset };
  });
  return [...arc, { x: FLOOR.x1 - inset, z: -FLOOR.r + inset }, { x: FLOOR.x1 - inset, z: FLOOR.z1 - inset }, ...front];
}

/**
 * The tower around our floor (PRD §12.12.7a): 26 floors of `floor` metres from the street up, ours the 14th (its slab at `ours`,
 * the next one's at `over`), the roof's low end over the round side, and the top of the square column at the road.
 */
export const TOWER = { street: -57.2, floor: 4.4, ours: -0.55, over: 3.85, roof: 57.15, column: 74.15 } as const;
/** The roof at x: flat over the round end, then a curve up to the column. */
export const roofY = (x: number): number => TOWER.roof + 9.5 * Math.max(0, Math.min(1, (x - FLOOR.cx) / (FLOOR.x0 - FLOOR.cx))) ** 1.7;

/** Whether a point is on the floor, `margin` metres in from every edge and in front of the back wall. */
export function onFloor(p: { x: number; z: number }, margin = 0): boolean {
  if (p.z < FLOOR.back + margin || p.x > FLOOR.x1 - margin) return false;
  if (p.x < FLOOR.cx) return Math.hypot(p.x - FLOOR.cx, p.z - FLOOR.cz) <= FLOOR.r - margin;
  return p.z <= frontZ(p.x) - margin;
}

export const TABLE = { x: 0, z: 1.6, r: 1.2, seat: 1.68 } as const;
/** The other requests' papers, at the table's front edge where nobody sits (§12.12.5). */
export const PILE = { x: TABLE.x - 0.3, z: TABLE.z + 0.78, ry: 0.35 } as const;
/** The QA glass room, right of the rack, closed on the east: one way in, its gap at the front left. */
export const GLASS = { x0: 3.0, x1: 7.9, z0: -5, z1: -1 } as const;
export const RACK = { x: -0.4, z: -4.2 } as const;
export const CONSOLE = { x: -0.4, z: -3.25 } as const;

/**
 * The lift lobby (east end): two lifts in its back wall, doors facing the room at z −1.8. People who bring or decide a
 * request use the west lift, the cleaner the east one. `inside` is where a rider stands in the car, `out` the step in front.
 */
export const LOBBY = { x0: 16.2, wall: -3, doors: -1.8 } as const;
export const LIFTS = [17, 18.5] as const;
export const liftSpot = (lift: 0 | 1) => ({ inside: { x: LIFTS[lift], z: -2.5 }, out: { x: LIFTS[lift], z: -0.95 } });
/** The guard stands beside the lifts, turned to whoever steps out (not an agent, no card). */
export const GUARD = { x: 19.8, z: -1.2, ry: Math.atan2(-(15.5 - 19.8), -(1.5 - -1.2)) } as const;
/** From the lobby to the room: along the corridor in front of the glass room, ending where the open floor starts. */
export const CORRIDOR: readonly { x: number; z: number }[] = [
  { x: 15.6, z: -1.4 }, { x: 8.7, z: -1.4 }, { x: 8.15, z: -0.68 },
];

/**
 * The corners where idle agents go (§12.12.2, §12.12.7a): the arcade where the Business Analyst's desk was, the foosball
 * table in line with the designer's desk, table tennis, the pantry with the coffee machine and the gallon dispenser, and
 * the reading nook. Each has its furniture (x, z, ry) and the spots a player or a drinker stands or sits on.
 */
export const CORNERS = {
  arcade: { x: -9.5, z: -2.2, ry: Math.PI / 2, spots: [{ x: -8.55, z: -2.2, ry: Math.PI / 2 }] },
  foosball: { x: -9.2, z: 1.6, ry: Math.PI / 2, spots: [{ x: -8.25, z: 1.6, ry: Math.PI / 2 }, { x: -10.15, z: 1.6, ry: -Math.PI / 2 }] },
  pingpong: { x: 10.4, z: 0, ry: 0, spots: [{ x: 8.62, z: 0.05, ry: -Math.PI / 2 }, { x: 12.18, z: -0.05, ry: Math.PI / 2 }] },
  // At the machine, then leaning on the bar.
  coffee: { x: 14.3, z: -4.45, ry: 0, spots: [{ x: 14.3, z: -3.75, ry: 0 }, { x: 14.15, z: -3.3, ry: Math.PI }] },
  water: { x: 11.85, z: -4.5, ry: Math.PI, spots: [{ x: 11.85, z: -3.72, ry: 0 }] },
  // The armchair, then before the shelf, where a reader takes a book first and puts it back after.
  reading: { x: 10.95, z: 3.18, ry: 0.548, spots: [{ x: 9.25, z: 3.45, ry: Math.atan2(-(10.6 - 9.25), -(1 - 3.45)) }, { x: 10.62, z: 2.64, ry: Math.atan2(10.62 - 10.95, 2.64 - 3.18) }] },
} as const;
export type Corner = keyof typeof CORNERS;
/** The reading nook's floor lamp. */
export const READING_LAMP = { x: 8.45, z: 3.95 } as const;
/** The System Analyst's stroll between the desks (§12.12.7 "Planner berkeliling"): along the aisle, then back past the table. */
export const STROLL = [{ x: 2.3, z: -2.2 }, { x: -4.9, z: 1.2 }] as const;

/** The orange-lit waiting shelf for parked runs (front, facing the room), and the two grey cabinets on the back wall. */
export const WAIT_SHELF = { x: 3.6, z: 4.2, ry: Math.PI } as const;
export const CABINETS = { x: 8.6, z: -4.68 } as const;

/** Where someone stands to put a folder on the shelf or into the first cabinet's top drawer. */
export const SHELF_STAND = { x: 3.35, z: 3.35 } as const;
export const CABINET_STAND = { x: 8.25, z: -3.55 } as const;

type Agent = Exclude<OfficeWho, "owner" | "approver">;
/** Each agent's desk: its centre and which way the sitter faces (ry, radians; 0 faces the back wall). */
export const DESKS: Record<Agent, { x: number; z: number; ry: number }> = {
  planner: { x: -5.4, z: -3.9, ry: 0 }, architect: { x: -3.3, z: -3.9, ry: 0 },
  builder: { x: 1.6, z: -3.9, ry: 0 }, qa: { x: 4.4, z: -3.9, ry: 0 }, security: { x: 6.6, z: -3.9, ry: 0 },
  designer: { x: -6.6, z: -0.6, ry: Math.PI / 2 },
};
/** How many screens each desk has: the QA and Security Engineers one (§12.12.2). */
export const DESK_SCREENS: Record<Agent, 1 | 2> = { planner: 2, architect: 2, designer: 2, builder: 2, qa: 1, security: 1 };
/** Where an agent sits at its desk: in front of it, on the side it faces from. */
export function deskSeat(who: Agent): { x: number; z: number } {
  const d = DESKS[who];
  return { x: d.x + Math.sin(d.ry) * 0.68, z: d.z + Math.cos(d.ry) * 0.68 };
}
/** Where a colleague stands to hand something over: beside the sitter, clear of their chair, on the side the desk is open. */
export function besideDesk(who: Agent): { x: number; z: number } {
  const d = DESKS[who], s = Math.sin(d.ry), c = Math.cos(d.ry), [x, z] = d.ry === 0 ? [-0.65, 1.05] : [0.6, 1.3];
  return { x: d.x + x * c + z * s, z: d.z - x * s + z * c };
}
/**
 * Each one's chair around the round table (angle in radians, 0 = +x). The mockup's four (Owner 3.55, System Analyst 4.35,
 * Software Engineer 5.25, QA 0.35) stay where it put them; the Approver sits beside the Owner, the others fill the gaps.
 */
export const TABLE_ANGLE: Record<OfficeWho, number> = {
  owner: 3.55, approver: 2.95, planner: 4.35, architect: 4.8, builder: 5.25, security: 5.75, qa: 0.35, designer: 0.95,
};
export function tableSeat(who: OfficeWho): { x: number; z: number } {
  const a = TABLE_ANGLE[who];
  return { x: TABLE.x + Math.cos(a) * TABLE.seat, z: TABLE.z + Math.sin(a) * TABLE.seat };
}
/** The role behind each one, for its name (deskRole) and its colour (--role-*). */
export const OFFICE_ROLE: Record<OfficeWho, DeskRole> = {
  owner: "Owner", approver: "Approver", planner: "Planner", architect: "Architect",
  designer: "Designer", builder: "Builder", security: "Security", qa: "QA",
};
