/* Light and finish shared by every runner, the built-in mech and any model loaded in its place. */

import * as THREE from "three";

/* The runner is lit only by this small studio: strip lights and soft boxes that show up as
   reflections in its surfaces. The floor glow takes the page's background colour.
   Returns the baked render target. Set its texture as a material's envMap, and dispose the
   target itself when it is replaced: freeing only the texture leaves the rest on the GPU. */
export function studio(renderer, tint) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x07090d);
  const lamp = (w, h, pos, rot, v, c = [1, 1, 1]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(v * c[0], v * c[1], v * c[2]), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.rotation.set(...rot);
    env.add(m);
  };
  const t = [tint.r, tint.g, tint.b];
  lamp(7, 7, [0, 9, -1], [Math.PI / 2, 0, 0], 3.2);
  lamp(1.0, 16, [-9, 3, -3], [0, Math.PI / 2, 0], 8);
  lamp(0.7, 16, [-7, 3, 6], [0, Math.PI / 2.6, 0], 6, [0.8, 0.9, 1]);
  lamp(1.0, 16, [9, 3, 1], [0, -Math.PI / 2, 0], 10, [0.75, 0.85, 1]);
  lamp(18, 1.2, [0, 0.6, -9], [0, 0, 0], 5, [1, 0.95, 0.85]);
  lamp(5, 5, [3, 6, -8], [0.5, 0, 0], 3.5, [1, 0.96, 0.9]);
  lamp(16, 3, [0, 6, 9], [0, Math.PI, 0], 3, [0.7, 0.8, 1]);
  lamp(40, 40, [0, -4, 0], [-Math.PI / 2, 0, 0], 0.35, t);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.03);
  pmrem.dispose();
  env.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return target;
}

const shared = {
  uExposure: { value: 1.05 },
  uRim: { value: new THREE.Color(0.55, 0.72, 1.0) },
  uRimPower: { value: 0.1 }
};

/* Finish a standard or physical material: a cool rim catches the edges and highlights roll
   off like film. With baked set, the red channel of the vertex colours is read as ambient
   occlusion and also dims the reflections. Safe to call twice on the same material. */
export function finish(material, { baked = false } = {}) {
  if (material.userData.finished) return material;
  material.userData.finished = true;
  if (baked) material.vertexColors = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uExposure;
        uniform vec3 uRim;
        uniform float uRimPower;
        vec3 filmic(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }`)
      .replace("#include <tonemapping_fragment>", `
        float occ = ${baked ? "vColor.r" : "1.0"};
        float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += uRim * uRimPower * edge * occ;
        gl_FragColor.rgb *= 0.3 + 0.7 * occ;
        gl_FragColor.rgb = filmic(gl_FragColor.rgb * uExposure);`);
  };
  // the two variants compile to different programs
  material.customProgramCacheKey = () => (baked ? "finish-baked" : "finish");
  return material;
}
