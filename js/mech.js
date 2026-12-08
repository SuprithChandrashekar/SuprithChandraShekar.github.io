/* The runner: an original pursuit mech in black, gold and red.

   The model is built in Blender by tools/blender/build_mech.py and saved as
   assets/mech/apex.glb: one mesh per bone, right side only, with ambient
   occlusion baked into the vertex colours. This file mirrors the left side,
   hangs the meshes on a skeleton, paints them with studio reflections, and
   runs the sprint cycle. The mech faces -Z and its right side is +X. */

import * as THREE from "three";
import { GLTFLoader, MeshoptDecoder } from "../vendor/gltf-loader.min.js";

const MODEL = new URL("../assets/mech/apex.glb", import.meta.url).href;
const SCALE = 0.7;                 // model units to world units
const RATE = Math.PI * 3;          // stride phase per second: three footfalls a second

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const bump = (s, centre, width) => {
  let d = Math.abs(((s - centre + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
  d /= width;
  return Math.exp(-d * d);
};

/* ---------- light ---------- */

/* The mech is lit only by this small studio: strip lights and soft boxes that show up as
   reflections in the paint. The floor glow takes the page's background colour.
   Returns the baked render target: use its texture, and dispose the target itself when done. */
function studio(renderer, tint) {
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

/* ---------- paint ---------- */

const shared = {
  uExposure: { value: 1.05 },
  uRim: { value: new THREE.Color(0.55, 0.72, 1.0) },
  uRimPower: { value: 0.1 }
};

/* Every painted surface gets the same finishing: the baked occlusion also dims its
   reflections, a cool rim catches the edges, and highlights roll off like film. */
function finished(material) {
  material.vertexColors = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uExposure;
        uniform vec3 uRim;
        uniform float uRimPower;
        vec3 filmic(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }`)
      .replace("#include <tonemapping_fragment>", `
        float occ = vColor.r;
        float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += uRim * uRimPower * edge * occ;
        gl_FragColor.rgb *= 0.3 + 0.7 * occ;
        gl_FragColor.rgb = filmic(gl_FragColor.rgb * uExposure);`);
  };
  return material;
}

function paints(envMap) {
  const std = (o) => finished(new THREE.MeshStandardMaterial({ envMap, ...o }));
  const coat = (o) => finished(new THREE.MeshPhysicalMaterial({ envMap, clearcoat: 1, clearcoatRoughness: 0.1, ...o }));
  return {
    armour: coat({ color: 0x07080b, metalness: 0.6, roughness: 0.32, envMapIntensity: 1.3, clearcoatRoughness: 0.14 }),
    satin: std({ color: 0x0c0d10, metalness: 0.35, roughness: 0.58 }),
    gold: std({ color: 0xdba238, metalness: 1, roughness: 0.25, envMapIntensity: 1.5 }),
    red: coat({ color: 0xb30d12, metalness: 0.35, roughness: 0.35, envMapIntensity: 1.2 }),
    steel: std({ color: 0x8d939e, metalness: 1, roughness: 0.36 }),
    frame: std({ color: 0x14161a, metalness: 0.85, roughness: 0.55 }),
    chrome: std({ color: 0xe6e9ee, metalness: 1, roughness: 0.1 }),
    rubber: std({ color: 0x08080a, metalness: 0, roughness: 0.8 }),
    visor: std({ color: 0xffb53a, metalness: 1, roughness: 0.06, envMapIntensity: 1.8 }),
    paint: std({ color: 0xe8e6df, metalness: 0, roughness: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffc24a }),
    lampRed: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
    lampRain: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
    lampGreen: new THREE.MeshBasicMaterial({ color: 0x7dff3a })
  };
}

/* ---------- exhaust ---------- */

const flameMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  uniforms: { uCore: { value: 0 } },
  vertexShader: `
    varying float vAlong;
    void main() {
      vAlong = uv.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform float uCore;
    varying float vAlong;
    void main() {
      vec3 hot = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.97, 0.86), uCore);
      vec3 cool = mix(vec3(1.0, 0.25, 0.05), vec3(1.0, 0.8, 0.4), uCore);
      float a = pow(1.0 - vAlong, 1.4) * mix(0.8, 1.0, uCore);
      gl_FragColor = vec4(mix(hot, cool, vAlong), a);
    }`
});
const flameCore = flameMaterial.clone();
flameCore.uniforms.uCore.value = 1;
const lathe = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 14);
const flameOuterGeo = lathe([[0.085, 0], [0.105, -0.14], [0.09, -0.4], [0.05, -0.85], [0.001, -1.3]]);
const flameInnerGeo = lathe([[0.05, 0], [0.058, -0.1], [0.04, -0.34], [0.001, -0.75]]);

/* ---------- blades ---------- */

/* A blade's attitude from the way its span points and roughly where its trailing edge points. */
function attitude(span, trail) {
  const x = new THREE.Vector3(...span).normalize();
  const y = new THREE.Vector3(...trail).cross(x).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const BLADES = {
  A: { fold: attitude([0.14, -0.78, 0.6], [0, 0.6, 0.8]), open: attitude([0.5, 0.36, 0.79], [0.1, -0.86, 0.5]) },
  B: { fold: attitude([0.2, -0.6, 0.78], [0, 0.79, 0.61]), open: attitude([0.56, -0.2, 0.8], [0.1, -0.9, 0.42]) }
};

/* ---------- the mech ---------- */

/* renderer is needed once, to bake the studio reflections. tint is the page's background. */
export function createMech({ renderer, tint = 0x2260d9 } = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(SCALE);
  const tintColor = new THREE.Color(tint);
  let bake = studio(renderer, tintColor);
  let P = paints(bake.texture);

  let rig = null;            // built when the model arrives
  let s = 1.2;               // stride phase, 2*PI per two steps
  let go = 0;                // 0 on the blocks, 1 at full sprint
  let deploy = 0;            // 0 blades folded, 1 spread
  let flick = 1;
  let clock = 0;
  let blink = 0;
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const stride = { height: 2.4 };

  function assemble(gltf) {
    // The file holds meshes, plus empties that say where things are: at_<bone> is a bone's
    // pivot and mk_<name> a marker. Each mesh is moved so its bone's pivot is the origin.
    const src = {};
    const spot = {};
    for (const n of gltf.scene.children) {
      if (n.name.startsWith("at_")) spot[n.name.slice(3)] = n.position.clone();
      else if (n.name.startsWith("mk_")) spot[n.name] = n.position.clone();
      else src[n.name] = n;
    }
    const at = (name) => spot[name];
    const from = (name, parent) => at(name).clone().sub(at(parent));
    for (const [name, n] of Object.entries(src)) {
      const left = name.startsWith("decal_") && name.endsWith("_L");
      const pivot = at(name.replace("decal_", "").replace(/_L$/, "_R")).clone();
      if (left) pivot.x *= -1;
      n.position.sub(pivot);
    }
    const bone = (parent, offset) => {
      const g = new THREE.Group();
      if (offset) g.position.copy(offset);
      parent.add(g);
      return g;
    };
    const dress = (o, left) => o.traverse((m) => {
      if (!m.isMesh) return;
      // a part hung once already carries its paint's name, its material no longer does
      const was = m.userData.paint ?? m.material.name;
      const name = left && was === "lampGreen" ? "lampRed" : was;
      m.material = P[name] || m.material;
      m.userData.paint = name;
      m.frustumCulled = false;
    });
    /* Put a model part on a bone. The left side reuses the right side's mesh, mirrored. */
    const hang = (b, name, left = false) => {
      const part = left ? src[name].clone(true) : src[name];
      dress(part, left);
      if (left) {
        const flip = new THREE.Group();
        flip.scale.x = -1;
        flip.add(part);
        b.add(flip);
      } else b.add(part);
      const letters = src["decal_" + (left ? name.replace("_R", "_L") : name)];
      if (letters) {
        dress(letters, false);
        b.add(letters);
      }
      return b;
    };

    const hips = bone(root, at("pelvis"));
    const pelvis = hang(bone(hips), "pelvis");
    const spine = hang(bone(pelvis, from("spine", "pelvis")), "spine");
    const chest = hang(bone(spine, from("chest", "spine")), "chest");
    const neck = hang(bone(chest, from("neck", "chest")), "neck");
    const head = hang(bone(neck, from("head", "neck")), "head");

    const flames = [];
    const flame = (parent, at, tilt, size, boostOnly) => {
      const g = bone(parent, at);
      g.rotation.x = tilt;
      const f = new THREE.Group();
      f.add(new THREE.Mesh(flameOuterGeo, flameMaterial), new THREE.Mesh(flameInnerGeo, flameCore));
      f.children.forEach((m) => { m.renderOrder = 4; m.frustumCulled = false; });
      g.add(f);
      flames.push({ node: f, size, boostOnly });
      return g;
    };

    const side = (sx) => {
      const left = sx < 0;
      const m = (p) => new THREE.Vector3(p.x * sx, p.y, p.z);
      const shoulder = hang(bone(chest, m(from("shoulder_R", "chest"))), "shoulder_R", left);
      const upper = hang(bone(shoulder, m(from("upper_R", "shoulder_R"))), "upper_R", left);
      const elbow = hang(bone(upper, m(from("elbow_R", "upper_R"))), "elbow_R", left);
      const hip = hang(bone(hips, m(from("hip_R", "pelvis"))), "hip_R", left);
      const knee = hang(bone(hip, m(from("knee_R", "hip_R"))), "knee_R", left);
      const ankle = hang(bone(knee, m(from("ankle_R", "knee_R"))), "ankle_R", left);
      const toe = bone(ankle, m(from("mk_toe_R", "ankle_R")));
      const heel = bone(ankle, m(from("mk_heel_R", "ankle_R")));
      const blades = ["A", "B"].map((k) => {
        const b = hang(bone(chest, m(from(`wing${k}_R`, "chest"))), `wing${k}_R`, left);
        return { node: b, tip: bone(b, m(from(`mk_tip${k}_R`, `wing${k}_R`))), ...BLADES[k], left };
      });
      flame(chest, m(from("mk_flameMain_R", "chest")), -0.85, 1, false);
      const calf = flame(knee, m(from("mk_flameCalf_R", "knee_R")), -0.5, 0.7, true);
      return { shoulder, upper, elbow, hip, knee, ankle, toe, heel, blades, calf };
    };
    const R = side(1);
    const L = side(-1);
    rig = { hips, pelvis, spine, chest, neck, head, L, R, flames, rest: at("pelvis").y };

    // measure the stride once: the tallest hip height any moment of the cycle needs
    let top = 0;
    for (let i = 0; i < 64; i++) {
      pose((i / 64) * Math.PI * 2, 1);
      top = Math.max(top, hipHeightFor());
    }
    stride.height = top;
    setBlades(0);
    pose(s, ease(go));
  }

  const kneeAt = (ph) => 0.28 + 1.8 * Math.pow(0.5 + 0.5 * Math.cos(ph - 0.15), 2.2);
  const hipAt = (ph) => 0.1 + 1.02 * Math.sin(ph);

  function poseLeg(leg, ph, set, g) {
    const th = hipAt(ph);
    const kn = kneeAt(ph);
    const want = 0.25 * bump(ph, 2.0, 0.5) - 0.95 * bump(ph, 4.5, 0.7);
    const an = Math.min(0.6, Math.max(-1.0, want - (th - kn)));
    leg.hip.rotation.x = lerp(set.hip, th, g);
    leg.knee.rotation.x = -lerp(set.knee, kn, g);
    leg.ankle.rotation.x = lerp(set.ankle, an, g);
  }

  /* Hip height that puts the lowest foot marker exactly on the floor in the current pose. */
  function hipHeightFor() {
    const { hips, L, R, rest } = rig;
    hips.position.y = rest;
    root.updateMatrixWorld(true);
    let low = Infinity;
    for (const m of [L.toe, L.heel, R.toe, R.heel]) low = Math.min(low, m.getWorldPosition(v).y);
    return rest - (low - root.position.y) / SCALE;
  }

  /* Set every joint for stride phase ph and launch blend g. */
  function pose(ph, g) {
    const { hips, pelvis, spine, chest, neck, head, L, R } = rig;
    const sl = ph;
    const sr = ph + Math.PI;

    // crouch on the blocks, left leg forward
    poseLeg(L, sl, { hip: 1.25, knee: 1.95, ankle: 0.1 }, g);
    poseLeg(R, sr, { hip: 0.25, knee: 1.5, ankle: -0.35 }, g);

    pelvis.rotation.x = -lerp(0.62, 0.2, g);
    pelvis.rotation.y = -0.12 * Math.sin(sl) * g;
    spine.rotation.x = -lerp(0.32, 0.2, g);
    chest.rotation.y = 0.24 * Math.sin(sl) * g;
    hips.rotation.z = 0.045 * Math.sin(sl) * g;
    neck.rotation.x = lerp(0.72, 0.34, g);
    head.rotation.y = -0.16 * Math.sin(sl) * g;

    L.upper.rotation.x = lerp(-0.7, 0.22 + 0.82 * Math.sin(sr), g);
    R.upper.rotation.x = lerp(0.95, 0.22 + 0.82 * Math.sin(sl), g);
    L.upper.rotation.z = -0.16;
    R.upper.rotation.z = 0.16;
    L.elbow.rotation.x = lerp(0.7, 1.18 + 0.34 * Math.sin(sr + 0.4), g);
    R.elbow.rotation.x = lerp(1.3, 1.18 + 0.34 * Math.sin(sl + 0.4), g);

    // In the sprint the hips hold a near-constant height, set so the feet meet the floor
    // only at full reach. On the blocks the feet are planted.
    const needed = hipHeightFor();
    const cruise = stride.height - 0.02 - 0.035 * Math.cos(2 * ph + 0.5);
    hips.position.y = Math.max(needed, lerp(0, cruise, g));
  }

  function setBlades(e) {
    for (const part of [rig.L, rig.R]) {
      for (const b of part.blades) {
        q.copy(b.fold).slerp(b.open, e);
        if (b.left) b.node.quaternion.set(q.x, -q.y, -q.z, q.w);
        else b.node.quaternion.copy(q);
      }
    }
  }

  /* Advance the cycle. dt in seconds. cadence scales stride rate. launch is the target
     for the blend from the blocks to the sprint. boost, 0 to 1, spreads the blades and
     lengthens the exhaust. Pass phase to drive the cycle by hand. Pass still to stop
     everything that moves by itself: the launch blend, the blades, the exhaust flicker
     and the rain light. Returns "L" or "R" on the frame that foot lands, otherwise null. */
  function update(dt, { cadence = 1, launch = 1, phase = null, boost = 0, still = false } = {}) {
    if (!rig) return null;
    go += (launch - go) * (1 - Math.exp(-dt * (launch > go ? 5.5 : 9)));
    if (still || Math.abs(launch - go) < 0.004) go = launch;
    const g = ease(go);
    const before = s;
    if (phase !== null) s = phase;
    else s += dt * RATE * cadence * g;

    // blades: quick to open, slow to fold, and never quite shut at a sprint
    const want = still ? boost : Math.max(boost, 0.14 * g);
    deploy += (want - deploy) * (1 - Math.exp(-dt * (want > deploy ? 7 : 2.2)));
    if (still || Math.abs(want - deploy) < 0.002) deploy = want;
    setBlades(ease(deploy));

    clock += dt;
    if (clock >= 1 / 24) {
      clock %= 1 / 24;
      if (!still) flick = 0.82 + Math.random() * 0.36;
    }
    // the rain light on the back flashes while the mech is at speed, as a race car's does
    blink = (blink + dt * 2.5) % 1;
    P.lampRain.color.setHex(still || g < 0.5 || blink < 0.5 ? 0xff2a2a : 0x3a0606);
    for (const f of rig.flames) {
      const power = f.boostOnly ? Math.max(0, deploy - 0.3) / 0.7 : 0.3 + 0.7 * deploy;
      const len = f.size * power * (0.3 + 0.7 * g) * (still ? 1 : flick);
      f.node.visible = len > 0.03;
      f.node.scale.set(f.size * (0.9 + 0.5 * deploy), len * 1.5, f.size * (0.9 + 0.5 * deploy));
    }

    pose(s, g);
    if (phase !== null || g < 0.8) return null;
    const a = Math.floor(before / Math.PI);
    const b = Math.floor(s / Math.PI);
    if (a === b) return null;
    return ((b % 2) + 2) % 2 === 1 ? "L" : "R";
  }

  /* World position of a foot, for dust. */
  function foot(side, target) {
    if (!rig) return target.copy(root.position);
    root.updateMatrixWorld(true);
    return (side === "L" ? rig.L : rig.R).toe.getWorldPosition(target);
  }

  /* World positions that arcs can jump from: the blade tips and the calf nozzles.
     Fills out and returns how many it wrote. */
  function anchors(out) {
    if (!rig) return 0;
    root.updateMatrixWorld(true);
    let n = 0;
    for (const part of [rig.L, rig.R]) {
      for (const b of part.blades) b.tip.getWorldPosition(out[n++]);
      part.calf.getWorldPosition(out[n++]);
    }
    return n;
  }

  /* Re-bake the reflections when the page's background colour changes. */
  function setTint(hex) {
    if (tintColor.getHex() === new THREE.Color(hex).getHex()) return;
    tintColor.set(hex);
    // the bake is a render target. Freeing only its texture would leave the rest on the GPU
    const old = bake;
    bake = studio(renderer, tintColor);
    for (const m of Object.values(P)) if (m.envMap) { m.envMap = bake.texture; m.needsUpdate = true; }
    old.dispose();
  }

  function reset() {
    go = 0;
    s = 1.2;
    deploy = 0;
    if (rig) { setBlades(0); pose(s, 0); }
  }

  const ready = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(MODEL).then(assemble);
  ready.catch((e) => console.error("The mech model did not load.", e));

  return { root, update, foot, anchors, anchorCount: 6, setTint, reset, ready, get deploy() { return deploy; } };
}
