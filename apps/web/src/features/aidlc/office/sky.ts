import * as THREE from "three";
import { TOWER } from "../office-layout";
import { blob } from "./clay-city";

/**
 * The light and the air outside (PRD §12.12.7a): one flat sky colour the far houses melt into, a few fat clouds, the soft
 * light that comes from the whole sky and back up from the ground, and the sun's second shadow. The key light's own shadow
 * follows the room, sharp and moving; this one covers the compound and the streets, is drawn once and stays (`needsUpdate`
 * draws it again: the tower's shadow gets shorter with the tower in the intro).
 */
/** What stands still outside and throws a shadow is on this layer alone, so the room's shadow never draws it again. */
export const STILL = 2;

export interface Sky {
  /** The sun's still shadow outside; lights nothing itself. */
  shade: THREE.DirectionalLight;
  /** The air, the clouds and the light outside, as the time of day has them (light.ts). */
  look(l: { air: number; haze: number; cloud: number; glow: number; glowing: number; sky: readonly number[]; ground: readonly number[] }): void;
}
/** Shared by every material outside, so the time of day changes them all at once. */
const FROM_SKY = { value: new THREE.Vector3() }, FROM_GROUND = { value: new THREE.Vector3() };

/** The moon, big and flat with a few plain craters, low where the camera looks when it walks in behind someone. */
function moon(): THREE.Group {
  const g = new THREE.Group(), disc = (r: number, c: number, x = 0, y = 0, z = 0, opacity = 1) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color: c, fog: false, toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }));
    m.position.set(x, y, z); g.add(m);
  };
  disc(92, 0xc9d6ff, 0, 0, -4, 0.14); disc(64, 0xfff4d6);
  for (const [x, y, r] of [[-22, 18, 13], [20, -8, 17], [-8, -30, 9], [26, 30, 7]] as const) disc(r, 0xf0dfb4, x, y, 2);
  g.position.set(-1, 0.06, 0.3).setLength(1500); g.lookAt(0, 0, 0);
  return g;
}

export function buildSky({ s, dark }: { s: THREE.Scene; dark: boolean }): Sky {
  const air = new THREE.Color(), fog = new THREE.FogExp2(0, 0.001), white = outdoor(new THREE.MeshStandardMaterial({ roughness: 1 }), dark);
  s.background = air; s.fog = fog;
  // Clouds low over the horizon, where the drone looks past the tower; they stand still like everything that isn't the run.
  const puff = blob([[-1.1, -0.1, 0, 1.15], [0, 0.35, 0.1, 1.2], [1.05, 0, -0.1, 1.1], [0.3, -0.1, 0.5, 0.95]], 5), cloud = new THREE.InstancedMesh(puff, white, 12), o = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    const a = -2.7 + i * 0.52, far = 620 + ((i * 7) % 5) * 60, k = 24 + ((i * 5) % 4) * 9;
    o.position.set(Math.cos(a) * far, 120 + ((i * 3) % 5) * 26, Math.sin(a) * far); o.rotation.y = -a + Math.PI / 2; o.scale.set(k * 1.25, k * 0.95, k); o.updateMatrix(); cloud.setMatrixAt(i, o.matrix);
  }
  cloud.computeBoundingSphere();
  s.add(cloud);
  if (dark) s.add(moon());

  const shade = new THREE.DirectionalLight(0x000000, 0), r = 300;
  shade.target.position.set(-20, TOWER.street, 20);
  shade.shadow.mapSize.set(4096, 4096); shade.shadow.radius = 2.5; shade.shadow.bias = -0.0006; shade.shadow.normalBias = 0.15;
  shade.shadow.autoUpdate = false; shade.shadow.needsUpdate = true;
  shade.shadow.camera.layers.set(STILL);
  Object.assign(shade.shadow.camera, { left: -r, right: r, top: r * 0.8, bottom: -r * 0.8, near: 20, far: 760 });
  s.add(shade, shade.target);
  return {
    shade,
    look(l) {
      air.setHex(l.air); fog.color.copy(air); fog.density = l.haze;
      white.color.setHex(l.cloud); white.emissive.setHex(l.glow); white.emissiveIntensity = l.glowing;
      FROM_SKY.value.fromArray(l.sky); FROM_GROUND.value.fromArray(l.ground);
    },
  };
}

const POINTS = "#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", SUNLIT = "getDirectionalLightInfo( directionalLight, directLight );", HERE = "vec3 at = cameraPosition - vViewPosition * mat3( viewMatrix ); float up = max( at.y - ".concat(TOWER.street.toFixed(1), ", 0.0 );");
/** Light from everywhere: from the sky on what looks up, back from the ground on what looks down. */
const AROUND = /* glsl */ `reflectedLight.indirectDiffuse += material.diffuseColor * mix( fromGround, fromSky, inverseTransformDirection( normal, viewMatrix ).y * 0.5 + 0.5 );`;
/**
 * The lamps of the road and of the garden at night, by how near them and how low a point lies: real ones would cost every
 * point of the city once each. The garden's stand along its path (garden.ts).
 */
const LAMPLIT = /* glsl */ `{ ${HERE}
  float road = at.x - 45.0, lamps = exp( - road * road / 420.0 ) * exp( - up / 9.0 );
  float gx = max( abs( at.x - 23.0 ) - 6.0, 0.0 ), gz = max( abs( at.z - 0.5 ) - 20.0, 0.0 ), garden = exp( - ( gx * gx + gz * gz ) / 90.0 ) * exp( - up / 7.0 );
  float yard = exp( - up / 6.0 ) * 0.16;
  reflectedLight.indirectDiffuse += material.diffuseColor * vec3( 1.0, 0.68, 0.36 ) * ( 0.85 * lamps + 0.7 * garden + yard ); }`;
/**
 * What stands outside: in the sun's still shadow as well as the room's, lit softly from all sides, and out of reach of the
 * room's lamps, which every point of the city would otherwise add up for nothing.
 */
export function outdoor<T extends THREE.Material>(m: T, dark: boolean): T {
  m.onBeforeCompile = (x) => {
    Object.assign(x.uniforms, { fromSky: FROM_SKY, fromGround: FROM_GROUND });
    x.fragmentShader = "uniform vec3 fromSky;\nuniform vec3 fromGround;\n" + x.fragmentShader.replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace(POINTS, "#if 0").replace(SUNLIT, `${SUNLIT}
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
        #if UNROLLED_LOOP_INDEX == 0
          if ( receiveShadow ) directLight.color *= getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
        #else
          directLight.color = vec3( 0.0 );
        #endif
      #endif`) + "\n" + AROUND + (dark ? LAMPLIT : ""));
  };
  m.customProgramCacheKey = () => (dark ? "outdoor-night" : "outdoor");
  return m;
}
export const isOutdoor = (m: THREE.Material): boolean => m.customProgramCacheKey().startsWith("outdoor");
