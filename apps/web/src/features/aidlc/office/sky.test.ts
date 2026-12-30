import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { outdoor } from "./sky";

/** What the graphics card gets for a material outside: the patched shader with its includes still in place. */
const patched = (dark: boolean) => {
  const x = { vertexShader: "", fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  outdoor(new THREE.MeshStandardMaterial(), dark).onBeforeCompile(x as never, null as never);
  return x.fragmentShader;
};

describe("the light outside", () => {
  it.each([false, true])("patches the shader where it says it does, every directive on a line of its own (dark: %s)", (dark) => {
    const code = patched(dark);
    expect(code).toContain("directionalShadowMap[ 1 ]");
    expect(code).toContain("#if 0");
    expect(code.split("\n").filter((l) => /\S\s*#\w/.test(l.replace(/\/\/.*/, "")) || /^\s*#endif\w/.test(l))).toEqual([]);
  });
  it("adds the lamps' light at night only", () => {
    expect(patched(true)).toContain("lamps = ");
    expect(patched(false)).not.toContain("lamps = ");
  });
});
