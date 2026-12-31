import * as THREE from "three";
import { edge, softBox } from "./clay-city";

/** Many still things drawn as one: each part's points are put in place once and kept with its own colour, so a facade with a thousand sills costs one draw. */
export interface Part { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; c?: number }
const at = new THREE.Matrix4(), turn = new THREE.Quaternion(), by = new THREE.Euler(), where = new THREE.Vector3(), size = new THREE.Vector3(), v = new THREE.Vector3(), lean = new THREE.Matrix3(), col = new THREE.Color();

export class Heap {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly rgb: number[] = [];

  /** Any shape, with its own picture coordinates if it has them; `keep` when it is used again. */
  add(g: THREE.BufferGeometry, p: Part = {}, keep = false): this {
    at.compose(where.set(p.x ?? 0, p.y ?? 0, p.z ?? 0), turn.setFromEuler(by.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, "YXZ")), size.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1));
    lean.getNormalMatrix(at);
    col.setHex(p.c ?? 0xffffff);
    const pos = g.getAttribute("position"), nor = g.getAttribute("normal"), uv = g.getAttribute("uv"), own = g.getAttribute("color"), ix = g.index;
    for (let k = 0, n = ix ? ix.count : pos.count; k < n; k++) {
      const i = ix ? ix.getX(k) : k;
      v.fromBufferAttribute(pos, i).applyMatrix4(at); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(lean).normalize(); this.nor.push(v.x, v.y, v.z);
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      this.rgb.push(col.r * (own ? own.getX(i) : 1), col.g * (own ? own.getY(i) : 1), col.b * (own ? own.getZ(i) : 1));
    }
    if (!keep) g.dispose();
    return this;
  }
  /** A box between two corners, its edges rolled over by `r`. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c?: number, r?: number): this {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    return this.add(softBox(w, h, d, r ?? edge(w, h, d)), { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, c });
  }
  /** Level ground, looking up. */
  floor(x0: number, x1: number, y: number, z0: number, z1: number, c: number): this {
    return this.add(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), { x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, c });
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.rgb, 3));
    return g;
  }
  /** Everything in it as one thing in `to`; the material has to take colours from the points (`vertexColors`). */
  into(to: THREE.Object3D, m: THREE.Material, casts = true): THREE.Mesh {
    const o = new THREE.Mesh(this.geometry(), m);
    o.castShadow = casts;
    to.add(o);
    return o;
  }
}
