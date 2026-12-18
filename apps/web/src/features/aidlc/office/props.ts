import * as THREE from "three";
import type { IdleAct } from "../office-idle";
import type { Kit } from "./outside";
import type { Rig } from "./rig";

/**
 * The things an idle agent holds (PRD §12.12.7 table): a mug, a handheld console with its lit screen, a book, a bowl with a
 * spoon. One set per person, placed each frame from the rig's hands (the v2 mockup's showProps). A film plays on the
 * monitor instead (room.ts `film`); a stretch holds nothing.
 */
/** Its meshes sit in the scene, so the scene's own dispose frees them. */
export interface Props { show(act: IdleAct | null): void }

const VA = new THREE.Vector3(), VB = new THREE.Vector3(), Q = new THREE.Quaternion();

export function makeProps(k: Kit, rig: Rig): Props {
  const made: THREE.Mesh[] = [];
  const mk = (geo: THREE.BufferGeometry, m: THREE.Material) => {
    const x = new THREE.Mesh(geo, m); x.castShadow = true; x.visible = false; k.s.add(x); made.push(x); return x;
  };
  const mug = mk(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 20), k.M(0xf4f1ec, { roughness: 0.5 }));
  const pad = mk(k.rb(0.26, 0.03, 0.11, 0.02), k.M(0x2a2b33, { roughness: 0.5 }));
  const padScreen = mk(new THREE.PlaneGeometry(0.1, 0.06), k.E(0x9fe6c0, 1.2));
  const book = mk(k.rb(0.3, 0.025, 0.21, 0.006), k.M(0x4a86e0, { roughness: 0.5 }));
  const pages = mk(k.rb(0.28, 0.03, 0.19, 0.004), k.M(0xfaf8f2, { roughness: 0.5 }));
  const bowl = mk(new THREE.CylinderGeometry(0.09, 0.06, 0.06, 24), k.M(0xf4f1ec, { roughness: 0.5 }));
  const food = mk(new THREE.CylinderGeometry(0.08, 0.08, 0.01, 24), k.M(0xe0a85a, { roughness: 0.5 }));
  const spoon = mk(k.rb(0.02, 0.15, 0.012, 0.005), k.M(0xc9c2b0, { roughness: 0.5 }));
  const between = (m: THREE.Object3D, up: number) => {
    rig.hand.getWorldPosition(VA); rig.handL.getWorldPosition(VB);
    m.position.copy(VA).add(VB).multiplyScalar(0.5); m.position.y += up;
  };
  return {
    show(act) {
      for (const m of made) m.visible = false;
      if (!act || !rig.g.visible) return;
      rig.g.getWorldQuaternion(Q);
      if (act === "coffee") { rig.hand.getWorldPosition(mug.position); mug.position.y += 0.03; mug.visible = true; }
      else if (act === "game") {
        between(pad, 0.03); pad.quaternion.copy(Q); pad.rotateX(0.9); pad.visible = true;
        padScreen.position.copy(pad.position); padScreen.quaternion.copy(pad.quaternion); padScreen.rotateX(-Math.PI / 2); padScreen.translateZ(0.017); padScreen.visible = true;
      } else if (act === "book") {
        for (const m of [book, pages]) { between(m, 0.06); m.quaternion.copy(Q); m.rotateX(0.75); m.visible = true; }
        pages.translateY(0.012);
      } else if (act === "eat") {
        rig.g.localToWorld(bowl.position.set(-0.02, 0.99, -0.46));
        food.position.copy(bowl.position); food.position.y += 0.025;
        rig.hand.getWorldPosition(spoon.position); spoon.quaternion.copy(Q); spoon.rotateX(-1.1);
        bowl.visible = food.visible = spoon.visible = true;
      }
    },
  };
}
