import * as THREE from "three";

/**
 * Many still things drawn as one: each part's points are put in place once and kept with its own colour, so a facade with a
 * thousand sills costs one draw. Boxes take their picture by the metre, from whichever side they are seen.
 */
export interface Part { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; c?: number }
const at = new THREE.Matrix4(), turn = new THREE.Quaternion(), by = new THREE.Euler(), where = new THREE.Vector3(), size = new THREE.Vector3(), v = new THREE.Vector3(), lean = new THREE.Matrix3(), col = new THREE.Color();

export class Heap {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly rgb: number[] = [];
  get points(): number { return this.pos.length / 3; }

  /** Any shape, with its own picture coordinates. */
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
  /** A box between two corners; its picture lies on it by the metre. `foot`: how much darker its lower edge is (dirt, shade). */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c = 0xffffff, foot = 1): this {
    col.setHex(c);
    const face = (nx: number, ny: number, nz: number, q: readonly (readonly [number, number, number])[]) => {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const [x, y, z] = q[i]!, k = !ny && y === y0 ? foot : 1;
        this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(nx ? z * -nx : x * (nz || 1), ny ? -z : y); this.rgb.push(col.r * k, col.g * k, col.b * k);
      }
    };
    face(1, 0, 0, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]); face(-1, 0, 0, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    face(0, 1, 0, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]); face(0, -1, 0, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
    face(0, 0, 1, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]); face(0, 0, -1, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
    return this;
  }
  /** Level ground, looking up: `by` is how much its colour wanders over the metres, so its picture is not seen to repeat. */
  field(x0: number, x1: number, y: number, z0: number, z1: number, c: number, by = 0.16, step = 9): this {
    const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
    col.setHex(c);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] as const) {
      const x = x0 + ((i + a) * (x1 - x0)) / nx, z = z0 + ((j + b) * (z1 - z0)) / nz, k = 1 + by * (Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(x * 0.083 - z * 0.17 + 1) * 0.6 + Math.sin(x * 0.51 + 2) * Math.sin(z * 0.43) * 0.45);
      this.pos.push(x, y, z); this.nor.push(0, 1, 0); this.uv.push(x, -z); this.rgb.push(col.r * k, col.g * k, col.b * k);
    }
    return this;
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
