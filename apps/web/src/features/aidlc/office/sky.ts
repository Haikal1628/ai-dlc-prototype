import * as THREE from "three";
import { TOWER } from "../office-layout";

/**
 * The sky over the office and what the light outside needs (PRD §12.12.7a): a tropical day or a city night drawn by a shader,
 * the haze that swallows the far houses in the horizon's own colour, a picture of that sky for the glass to mirror, and the
 * sun's second shadow. The key light's own shadow follows the room, sharp and moving; this one covers the compound and the
 * streets, is drawn once and stays (`fresh` draws it again: the tower's shadow gets shorter with the tower in the intro).
 */
export const SUN = new THREE.Vector3(10, 16, 12).normalize();
/** What stands still outside and throws a shadow is on this layer alone, so the room's shadow never draws it again. */
export const STILL = 2;
const FAR = 2000;

const PAINT = /* glsl */ `
  uniform vec3 high, mid, low, sun, glow, lit, dim; uniform vec4 at; uniform float cover;
  varying vec3 vDir;
  float dot2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dot2(i), dot2(i + vec2(1, 0)), f.x), mix(dot2(i + vec2(0, 1)), dot2(i + 1.0), f.x), f.y); }
  float puff(vec2 p) { float n = 0.0, k = 0.5; for (int i = 0; i < 5; i++) { n += soft(p) * k; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.0; k *= 0.5; } return n; }
  vec3 heaven(vec3 d) {
    float y = max(d.y, 0.0), near = max(dot(d, at.xyz), 0.0);
    vec3 c = mix(low, mid, smoothstep(0.0, 0.22, y)); c = mix(c, high, smoothstep(0.12, 0.85, y));
    c += glow * (pow(near, 6.0) * 0.18 + pow(near, 60.0) * 0.3);
    vec2 p = d.xz / (y + 0.16) * 1.15;
    float n = puff(p + 3.0), thick = smoothstep(cover, cover + 0.3, n), under = puff(p + 3.0 - at.xz * 0.22);
    // A cloud is lit on the side the sun is on, and thins out into the haze.
    vec3 cloud = mix(lit, dim, smoothstep(0.0, 0.32, under - cover + 0.02)) + glow * pow(near, 12.0) * 0.25;
    c = mix(c, cloud, thick * 0.88 * smoothstep(0.02, 0.2, y));
    if (at.w > 0.5) { vec2 s = floor(d.xz / (y + 0.3) * 210.0); c += step(0.9975, dot2(s)) * smoothstep(0.1, 0.5, y) * (1.0 - thick) * 0.5; }
    return c + sun * smoothstep(0.9994, 0.9998, near) * (1.0 - thick * 0.8);
  }`;

export interface Sky {
  /** What glass and metal outside mirror. */
  mirror: THREE.Texture;
  /** The sun's still shadow outside; lights nothing itself. */
  shade: THREE.DirectionalLight;
}

export function buildSky({ s, dark }: { s: THREE.Scene; dark: boolean }, pmrem: THREE.PMREMGenerator): Sky {
  const C = dark ? { high: 0x0a1020, mid: 0x141a2c, low: 0x2b2a35, sun: 0x000000, glow: 0x2a3350, lit: 0x33343f, dim: 0x1c1f2b, cover: 0.55 }
    : { high: 0x3f7fc4, mid: 0x86b6e0, low: 0xcfdde4, sun: 0xfff6e0, glow: 0xffe9c4, lit: 0xffffff, dim: 0xb9c4d2, cover: 0.5 };
  // Drawn as the screen shows it, like the haze, so the ground melts into it without a line.
  const uniforms = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, { value: k === "cover" ? v : new THREE.Color().setHex(v, THREE.LinearSRGBColorSpace) }])) as Record<string, THREE.IUniform>;
  uniforms.at = { value: new THREE.Vector4(SUN.x, SUN.y, SUN.z, dark ? 1 : 0) };
  const vertexShader = "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
  const dome = (fragment: string, r: number) => new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: `${PAINT} void main() { ${fragment} }`, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
  s.background = null;
  s.fog = new THREE.FogExp2(C.low, dark ? 0.00085 : 0.00072);
  const sky = dome("gl_FragColor = vec4(heaven(normalize(vDir)) + (dot2(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);", FAR);
  // After everything solid: only the points nothing stands before are worked out.
  sky.renderOrder = 1; sky.position.y = TOWER.street;
  s.add(sky);

  // What the glass sees: the sky in the light's own terms (a bright sun, a dull street) and the high-rises across the road.
  const seen = new THREE.Scene(), flat = (c: number) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
  seen.add(dome(`vec3 d = normalize(vDir), c = heaven(vec3(d.x, abs(d.y), d.z)); c = ${dark ? "c * 0.6" : "pow(c, vec3(2.2)) * 1.25"}; gl_FragColor = vec4(d.y < 0.0 ? mix(c, vec3(${dark ? "0.085, 0.062, 0.042" : "0.23, 0.23, 0.21"}), smoothstep(0.0, 0.1, -d.y)) : c, 1.0);`, 60));
  const houses = flat(dark ? 0x15161c : 0x8d8478), towers = flat(dark ? 0x10131a : 0x5f7a8c), far = flat(dark ? 0x181b24 : 0x9fb2c0);
  const rise = (m: THREE.Material, turn: number, wide: number, top: number, d = 40) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(wide, top + 12), m); o.position.set(Math.cos(turn) * d, (top - 12) / 2, Math.sin(turn) * d); o.lookAt(0, o.position.y, 0); seen.add(o); };
  for (let i = 0; i < 40; i++) rise(houses, (i / 40) * Math.PI * 2, 7, -1.4 + ((i * 7) % 5) * 0.35, 44);
  for (let i = 0; i < 9; i++) rise(far, -0.7 + i * 0.27, 1.6 + (i % 3), 3 + ((i * 5) % 7) * 1.1, 43);
  rise(towers, -0.62, 9, 15, 38); rise(towers, 0.62, 10, 13, 38); rise(towers, 1.25, 5, -0.5, 36);
  const mirror = pmrem.fromScene(seen, 0, 1, 80).texture;
  seen.traverse((x) => { if (x instanceof THREE.Mesh) { (x.geometry as THREE.BufferGeometry).dispose(); (x.material as THREE.Material).dispose(); } });

  mirror.userData.night = dark;

  const shade = new THREE.DirectionalLight(0x000000, 0), r = 300;
  shade.position.set(-20, TOWER.street, 20).addScaledVector(SUN, 340); shade.target.position.set(-20, TOWER.street, 20);
  shade.shadow.mapSize.set(4096, 4096); shade.shadow.radius = 1.5; shade.shadow.bias = -0.0006; shade.shadow.normalBias = 0.12;
  shade.shadow.autoUpdate = false; shade.shadow.needsUpdate = true;
  shade.shadow.camera.layers.set(STILL);
  Object.assign(shade.shadow.camera, { left: -r, right: r, top: r * 0.8, bottom: -r * 0.8, near: 20, far: 760 });
  s.add(shade, shade.target);
  return { mirror, shade };
}

const POINTS = "#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", SUNLIT = "getDirectionalLightInfo( directionalLight, directLight );";
/** The street lamps' light at night, by how near the road and how low a point lies: 22 real lamps would cost every point 22 times. */
const LAMPLIT = /* glsl */ `
  { vec3 at = cameraPosition - vViewPosition * mat3( viewMatrix ); float up = max( at.y - ${TOWER.street.toFixed(1)}, 0.0 ), off = abs( at.x - 45.0 );
    float lamps = exp( - off * off / 260.0 ) * exp( - up / 6.5 ) * ( 0.7 + 0.3 * cos( ( at.z + 300.0 ) * 0.2244 ) );
    reflectedLight.indirectDiffuse += material.diffuseColor * vec3( 1.0, 0.7, 0.4 ) * ( 2.0 * lamps + 0.22 * exp( - up / 5.0 ) ); }`;
/**
 * What stands outside: in the sun's still shadow as well as the room's, mirroring the sky, and out of reach of the room's
 * lamps, which every point of the city would otherwise add up for nothing.
 */
export function outdoor<T extends THREE.Material>(m: T, mirror?: THREE.Texture): T {
  if (m instanceof THREE.MeshStandardMaterial && mirror && !m.envMap) m.envMap = mirror;
  const night = m instanceof THREE.MeshStandardMaterial && m.envMap?.userData.night === true;
  m.onBeforeCompile = (x) => {
    x.fragmentShader = x.fragmentShader.replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace(POINTS, "#if 0").replace(SUNLIT, `${SUNLIT}
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
        #if UNROLLED_LOOP_INDEX == 0
          if ( receiveShadow ) directLight.color *= getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
        #else
          directLight.color = vec3( 0.0 );
        #endif
      #endif`) + (night ? LAMPLIT : ""));
  };
  m.customProgramCacheKey = () => (night ? "outdoor-night" : "outdoor");
  return m;
}
export const isOutdoor = (m: THREE.Material): boolean => m.customProgramCacheKey().startsWith("outdoor");
