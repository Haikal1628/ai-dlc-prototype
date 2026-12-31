import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";
import { CABINETS, CONSOLE, CORNERS, DESKS, FLOOR, GLASS, LIFTS, LOBBY, PILE, RACK, TABLE, WAIT_SHELF, deskSeat, floorOutline, tableSeat } from "../office-layout";
import { stageText } from "../office-nav";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { isDesk, type FolderAt } from "../office-story";

/**
 * The office's still version (PRD §12.12.8, FR-UI-22): the same floor and the same people as the 3D scene, drawn flat
 * from above at an angle, for reduced motion, a browser without WebGL, and while the scene loads. One picture per stage;
 * nothing moves. Its words are the roster beside it (OfficeView), so the picture is named once and otherwise decorative.
 */
const S = 34, C = Math.cos(Math.PI / 6), N = Math.sin(Math.PI / 6);
const iso = (x: number, z: number) => ({ X: (x - z) * C * S, Y: (x + z) * N * S });
const pts = (corners: readonly (readonly [number, number])[]) => corners.map(([x, z]) => { const p = iso(x, z); return `${p.X.toFixed(1)},${p.Y.toFixed(1)}`; }).join(" ");
const rect = (x0: number, z0: number, x1: number, z1: number) => pts([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
/** A box of half-sizes (hw, hd) turned by ry round its centre, as a polygon. */
const turned = (x: number, z: number, hw: number, hd: number, ry: number) => {
  const c = Math.cos(ry), s = Math.sin(ry);
  return pts(([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as const).map(([u, v]) => [x + u * c + v * s, z - u * s + v * c] as const));
};
const OUTLINE = floorOutline();
const corners = OUTLINE.map((p) => iso(p.x, p.z));
const box = (() => {
  const xs = corners.map((p) => p.X), ys = corners.map((p) => p.Y);
  const x = Math.min(...xs) - 12, y = Math.min(...ys) - 70;
  return { x, y, w: Math.max(...xs) - x + 12, h: Math.max(...ys) - y + 12 };
})();
/** The furniture of the idle corners, as half-sizes along and across (PRD §12.12.7a). */
const CORNER_SIZE: Record<keyof typeof CORNERS, readonly [number, number]> = {
  arcade: [0.46, 0.4], foosball: [0.7, 0.42], pingpong: [1.1, 0.6], coffee: [1.35, 0.32], water: [0.22, 0.22], reading: [0.65, 0.16],
};

/** The fill of each one's figure: an agent in its role colour (--role-*), a person neutral. */
const FILL: Record<OfficeWho, string> = {
  owner: "fill-fg-3", approver: "fill-fg-3", planner: "fill-role-sa", architect: "fill-role-arch", designer: "fill-role-ux",
  builder: "fill-role-se", security: "fill-role-sec", qa: "fill-role-qa",
};
const LAMP: Record<OfficeScene["ci"], string> = { off: "fill-unknown-mark", run: "fill-progress-mark", pass: "fill-healthy-mark", fail: "fill-down-mark", untried: "fill-degraded-mark" };

function spot(scene: OfficeScene, who: OfficeWho) {
  const w = scene.who[who];
  if (w.place === "out") return null;
  if (w.place === "table") return tableSeat(who);
  if (w.place === "console") return CONSOLE;
  return who === "owner" || who === "approver" ? null : deskSeat(who);
}

/** Where the run's folder lies, as the scene puts it (office/carried.ts). */
function folderSpot(at: FolderAt): { x: number; z: number } {
  if (at === "table") return { x: TABLE.x + 0.4, z: TABLE.z - 0.1 };
  if (at === "rack") return RACK;
  if (at === "shelf") return WAIT_SHELF;
  return isDesk(at) ? DESKS[at] : CABINETS;
}

/** `folder`: where the run's one folder is, when its log says; `others`: how many other requests have their papers on the table. */
export function OfficeStill({ scene, folder, others = 0, className }: { scene: OfficeScene; folder?: FolderAt; others?: number; className?: string }) {
  const t = useT();
  const floor = pts(OUTLINE.map((p) => [p.x, p.z] as const));
  const wall = (a: { X: number; Y: number }, b: { X: number; Y: number }, h = 60) => `${a.X},${a.Y} ${b.X},${b.Y} ${b.X},${b.Y - h} ${a.X},${a.Y - h}`;
  const lit = scene.chair ? tableSeat(scene.chair) : null;
  const people = OFFICE_WHO.map((who) => ({ who, at: spot(scene, who) })).filter((p): p is { who: OfficeWho; at: { x: number; z: number } } => !!p.at)
    // drawn back to front, so a nearer figure covers a farther one
    .sort((a, b) => a.at.x + a.at.z - (b.at.x + b.at.z));
  return (
    <svg role="img" aria-label={t("office.picture", { stage: stageText(t, scene) })} data-slot="office-still" data-stage={scene.stage}
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className={cn("block h-auto w-full", className)}>
      <polygon points={floor} className="fill-tray stroke-line" />
      <polygon points={wall(iso(FLOOR.cx, FLOOR.back), iso(LOBBY.x0, FLOOR.back))} className="fill-sheet stroke-line" />
      <polygon points={rect(LOBBY.x0, FLOOR.back, FLOOR.x1, LOBBY.wall)} className="fill-sheet stroke-line" />
      {LIFTS.map((x) => <polygon key={x} points={rect(x - 0.5, LOBBY.wall, x + 0.5, LOBBY.doors)} data-slot="office-lift" className="fill-card stroke-line" />)}
      {(Object.keys(CORNERS) as (keyof typeof CORNERS)[]).map((k) => {
        const c = CORNERS[k], [hw, hd] = CORNER_SIZE[k];
        return <polygon key={k} points={turned(c.x, c.z, hw, hd, c.ry)} data-corner={k} className="fill-card stroke-line" />;
      })}
      <polygon points={turned(WAIT_SHELF.x, WAIT_SHELF.z, 0.8, 0.23, WAIT_SHELF.ry)} data-slot="office-shelf" className="fill-card stroke-line" />
      <polygon points={rect(GLASS.x0, GLASS.z0, GLASS.x1, GLASS.z1)} className="fill-card/60 stroke-line" strokeDasharray="4 3" />
      {(Object.keys(DESKS) as (keyof typeof DESKS)[]).map((k) => {
        const d = DESKS[k], along = d.ry === 0;
        const [hw, hd] = along ? [0.75, 0.38] : [0.38, 0.75];
        return (
          <g key={k} data-desk={k}>
            <polygon points={rect(d.x - hw, d.z - hd, d.x + hw, d.z + hd)} className="fill-card stroke-line" />
            <polygon points={along ? rect(d.x - hw, d.z - hd, d.x + hw, d.z - hd + 0.1) : rect(d.x - hd + 0.28, d.z - hw, d.x - hd + 0.38, d.z + hw)} className={FILL[k]} />
          </g>
        );
      })}
      <polygon points={rect(RACK.x - 0.4, RACK.z - 0.3, RACK.x + 0.4, RACK.z + 0.3)} className="fill-fg-2 stroke-line" />
      <circle cx={iso(RACK.x, RACK.z).X} cy={iso(RACK.x, RACK.z).Y - 10} r={5} data-slot="office-ci" data-ci={scene.ci} className={LAMP[scene.ci]} />
      <ellipse cx={iso(TABLE.x, TABLE.z).X} cy={iso(TABLE.x, TABLE.z).Y} rx={TABLE.r * S * 1.2} ry={TABLE.r * S * 0.7} data-slot="office-table" data-table={scene.table}
        className={scene.table === "turn" ? "fill-degraded-mark/40 stroke-degraded-mark" : scene.table === "lit" ? "fill-card stroke-progress-mark" : "fill-card stroke-line"} />
      {lit && <circle cx={iso(lit.x, lit.z).X} cy={iso(lit.x, lit.z).Y} r={11} data-slot="office-chair" className="fill-degraded-mark/50 stroke-degraded-mark" strokeWidth={2} />}
      {scene.release !== "off" && <circle cx={iso(-2.45, FLOOR.back).X} cy={iso(-2.45, FLOOR.back).Y - 44} r={5} data-slot="office-live" className={scene.release === "live" ? "fill-healthy-mark" : "fill-down-mark"} />}
      {folder && <polygon points={turned(folderSpot(folder).x, folderSpot(folder).z, 0.2, 0.26, 0.2)} data-slot="office-folder" data-at={folder} className="fill-progress-mark stroke-card" />}
      {others > 0 && (
        <g data-slot="office-pile">
          {[0, 1, 2].slice(0, others).map((i) => <polygon key={i} points={turned(PILE.x - i * 0.04, PILE.z - i * 0.04, 0.16, 0.21, PILE.ry)} className="fill-card stroke-fg-3" />)}
          <text x={iso(PILE.x, PILE.z).X} y={iso(PILE.x, PILE.z).Y + 2} textAnchor="middle" fontSize={12} className="fill-fg">{others}</text>
        </g>
      )}
      {people.map(({ who, at }) => {
        const p = iso(at.x, at.z), working = scene.who[who].doing === "work";
        return (
          <g key={who} data-who={who} data-place={scene.who[who].place} data-doing={scene.who[who].doing}>
            <ellipse cx={p.X} cy={p.Y + 2} rx={8} ry={4} className="fill-fg/10" />
            <rect x={p.X - 6} y={p.Y - 20} width={12} height={20} rx={6} className={FILL[who]} />
            <circle cx={p.X} cy={p.Y - 25} r={5.5} className="fill-fg-2" />
            {working && <circle cx={p.X} cy={p.Y - 12} r={13} className="fill-none stroke-progress-mark" strokeWidth={1.5} />}
          </g>
        );
      })}
    </svg>
  );
}
