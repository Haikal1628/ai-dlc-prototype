import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";
import { CONSOLE, DESKS, DOOR, GLASS, RACK, ROOM, TABLE, deskSeat, tableSeat } from "../office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";

/**
 * The office's still version (PRD §12.12.8, FR-UI-22): the same floor and the same people as the 3D scene, drawn flat
 * from above at an angle, for reduced motion, a browser without WebGL, and while the scene loads. One picture per stage;
 * nothing moves. Its words are the roster beside it (OfficeView), so the picture is named once and otherwise decorative.
 */
const S = 34, C = Math.cos(Math.PI / 6), N = Math.sin(Math.PI / 6);
const iso = (x: number, z: number) => ({ X: (x - z) * C * S, Y: (x + z) * N * S });
const pts = (corners: readonly (readonly [number, number])[]) => corners.map(([x, z]) => { const p = iso(x, z); return `${p.X.toFixed(1)},${p.Y.toFixed(1)}`; }).join(" ");
const rect = (x0: number, z0: number, x1: number, z1: number) => pts([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
const HW = ROOM.w / 2, HD = ROOM.d / 2;
const box = { x: iso(-HW, HD).X - 12, y: iso(-HW, -HD).Y - 70, w: iso(HW, -HD).X - iso(-HW, HD).X + 24, h: iso(HW, HD).Y - iso(-HW, -HD).Y + 82 };

/** The fill of each one's figure: an agent in its role colour (--role-*), a person neutral. */
const FILL: Record<OfficeWho, string> = {
  owner: "fill-fg-3", approver: "fill-fg-3", ba: "fill-role-ba", planner: "fill-role-sa", architect: "fill-role-arch", designer: "fill-role-ux",
  testauto: "fill-role-ta", builder: "fill-role-se", security: "fill-role-sec", qa: "fill-role-qa",
};
const LAMP: Record<OfficeScene["ci"], string> = { off: "fill-unknown-mark", run: "fill-progress-mark", pass: "fill-healthy-mark", fail: "fill-down-mark" };

function spot(scene: OfficeScene, who: OfficeWho) {
  const w = scene.who[who];
  if (w.place === "out") return null;
  if (w.place === "table") return tableSeat(who);
  if (w.place === "console") return CONSOLE;
  return who === "owner" || who === "approver" ? null : deskSeat(who);
}

export function OfficeStill({ scene, className }: { scene: OfficeScene; className?: string }) {
  const t = useT();
  const floor = rect(-HW, -HD, HW, HD);
  const wall = (a: { X: number; Y: number }, b: { X: number; Y: number }, h = 60) => `${a.X},${a.Y} ${b.X},${b.Y} ${b.X},${b.Y - h} ${a.X},${a.Y - h}`;
  const lit = scene.chair ? tableSeat(scene.chair) : null;
  const people = OFFICE_WHO.map((who) => ({ who, at: spot(scene, who) })).filter((p): p is { who: OfficeWho; at: { x: number; z: number } } => !!p.at)
    // drawn back to front, so a nearer figure covers a farther one
    .sort((a, b) => a.at.x + a.at.z - (b.at.x + b.at.z));
  return (
    <svg role="img" aria-label={t("office.picture", { stage: t(`office.stage.${scene.stage}`) })} data-slot="office-still" data-stage={scene.stage}
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className={cn("block h-auto w-full", className)}>
      <polygon points={wall(iso(-HW, HD), iso(-HW, -HD))} className="fill-sheet stroke-line" />
      <polygon points={wall(iso(-HW, -HD), iso(HW, -HD))} className="fill-sheet stroke-line" />
      <polygon points={wall(iso(-HW, DOOR.z0), iso(-HW, DOOR.z1), 40)} data-slot="office-door" className="fill-tray stroke-line" />
      <polygon points={floor} className="fill-tray stroke-line" />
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
      {scene.live && <circle cx={iso(-2.45, -HD).X} cy={iso(-2.45, -HD).Y - 44} r={5} data-slot="office-live" className="fill-healthy-mark" />}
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
