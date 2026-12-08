/* A runner made from any model file, in place of the built-in mech.

   Reads .glb, .gltf, .vrm, .fbx and .obj. The model is turned to face down the runway, scaled to
   a set height, stood on the floor and lit with the same studio reflections as the mech.
   If the file carries animation, one clip is played as the run, tied to scroll speed, and
   another as the stance on the start blocks. A humanoid skeleton with no animation is given
   a stride worked out from its bones. Anything else glides.

   The settings come from the runner block in js/content.js, or from the page address
   (?model=assets/models/name.glb), or from a file dropped on the page. */

import * as THREE from "three";
import { GLTFLoader, MeshoptDecoder } from "../vendor/gltf-loader.min.js";
import { studio, finish } from "./studio.js";

// the FBX, OBJ and Draco readers are only fetched when a model is actually loaded
const EXTRA = new URL("../vendor/model-loaders.min.js", import.meta.url).href;
const DRACO = new URL("../vendor/draco/", import.meta.url).href;

export const MODEL_TYPES = ["glb", "gltf", "vrm", "fbx", "obj"];   // a .vrm is a .glb with extras
export const RUNNER_DEFAULTS = {
  model: "apex", yaw: 180, tilt: 0, height: 3.2, lift: 0, clip: null, idle: null, speed: 1, inPlace: true, stride: true, credit: ""
};
const RATE = Math.PI * 3;          // stride phase per second for a built stride, the same as the mech's
const lerp = (a, b, t) => a + (b - a) * t;

const ease = (t) => t * t * (3 - 2 * t);
const rad = (deg) => (deg * Math.PI) / 180;
const clean = (u) => String(u).split(/[?#]/)[0];
export const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(clean(name)) || ["", ""])[1].toLowerCase();
export const baseName = (u) => {
  const tail = clean(u).split(/[\\/]/).pop();
  try { return decodeURIComponent(tail).toLowerCase(); } catch { return tail.toLowerCase(); }
};

/* The runner settings to use: the defaults, then js/content.js, then the page address.
   A model named in the address must be a file on this site. Anything else is ignored. */
export function runnerSpec(configured = {}, params = new URLSearchParams()) {
  const spec = { ...RUNNER_DEFAULTS, ...configured };
  if (params.has("model")) {
    const asked = params.get("model");
    const url = new URL(asked, document.baseURI);
    if (asked === "apex" || (url.origin === location.origin && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(asked))) {
      // a different model starts from the default fit, not the configured model's
      if (asked !== spec.model) Object.assign(spec, RUNNER_DEFAULTS, { model: asked });
    } else console.warn("Ignored ?model: only files on this site can be loaded that way.");
  }
  for (const key of ["yaw", "tilt", "height", "lift", "speed"]) {
    if (!params.has(key)) continue;
    const n = parseFloat(params.get(key));
    if (Number.isFinite(n)) spec[key] = n;
  }
  for (const key of ["clip", "idle"]) if (params.has(key)) spec[key] = params.get(key) || null;
  if (params.has("inPlace")) spec.inPlace = params.get("inPlace") !== "0";
  if (params.has("stride")) spec.stride = params.get("stride") !== "0";
  spec.height = Math.min(12, Math.max(0.2, spec.height));
  spec.speed = Math.min(4, Math.max(0.1, spec.speed));
  return spec;
}

/* ---------- reading the file ---------- */

/* Older exports, many of Sketchfab's among them, describe their surfaces with a
   specular-glossiness extension that three.js no longer reads. Carry the colour, its
   texture and the gloss across, so those files do not come out plain white. */
function specGloss(parser) {
  const name = "KHR_materials_pbrSpecularGlossiness";
  return {
    name,
    extendMaterialParams(index, params) {
      const ext = (parser.json.materials[index].extensions || {})[name];
      if (!ext) return Promise.resolve();
      const d = ext.diffuseFactor || [1, 1, 1, 1];
      params.color = new THREE.Color().setRGB(d[0], d[1], d[2], THREE.LinearSRGBColorSpace);
      params.opacity = d[3];
      params.metalness = 0;
      // gloss kept in a texture cannot be carried over, so those surfaces get a middling finish
      params.roughness = ext.specularGlossinessTexture ? 0.6 : Math.max(0.25, 1 - (ext.glossinessFactor ?? 1));
      return ext.diffuseTexture ? parser.assignTexture(params, "map", ext.diffuseTexture, THREE.SRGBColorSpace) : Promise.resolve();
    }
  };
}

/* source is { url } for a file on the site, or { files: { main, all } } for a dropped set,
   where main is the model file and all maps lower-cased file names to every dropped file. */
async function read(source) {
  const manager = new THREE.LoadingManager();
  let name, buffer, base, bytes;
  if (source.files) {
    const { main, all } = source.files;
    name = main.name;
    buffer = await main.arrayBuffer();
    base = "";
    bytes = 0;
    for (const f of all.values()) bytes += f.size;
    // textures and buffers the model refers to are found among the dropped files by name
    const made = new Map();
    manager.setURLModifier((u) => {
      if (/^(data|blob):/i.test(u)) return u;
      const file = all.get(baseName(u));
      if (!file) return u;
      if (!made.has(file)) made.set(file, URL.createObjectURL(file));
      return made.get(file);
    });
    setTimeout(() => made.forEach((u) => URL.revokeObjectURL(u)), 60000);
  } else {
    name = clean(source.url);
    const res = await fetch(source.url);
    if (!res.ok) throw new Error(`${baseName(source.url)} was not found (${res.status}).`);
    buffer = await res.arrayBuffer();
    base = THREE.LoaderUtils.extractUrlBase(source.url);
    bytes = buffer.byteLength;
  }

  const ext = extOf(name);
  if (!MODEL_TYPES.includes(ext)) throw new Error(`.${ext || "?"} files are not supported. Use ${MODEL_TYPES.map((t) => "." + t).join(", ")}.`);
  const extra = await import(EXTRA);
  let object;
  let clips = [];
  if (ext === "glb" || ext === "gltf" || ext === "vrm") {
    const draco = new extra.DRACOLoader(manager).setDecoderPath(DRACO);
    try {
      const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco).register(specGloss);
      const gltf = await loader.parseAsync(buffer, base);
      object = gltf.scene;
      clips = gltf.animations;
    } finally {
      draco.dispose();
    }
  } else if (ext === "fbx") {
    object = new extra.FBXLoader(manager).parse(buffer, base);
    clips = object.animations || [];
  } else {
    const text = new TextDecoder().decode(buffer);
    const loader = new extra.OBJLoader(manager);
    const lib = /^mtllib\s+(.+)$/m.exec(text);
    if (lib) {
      try {
        const ref = lib[1].trim();
        const file = source.files && source.files.all.get(baseName(ref));
        const res = file ? null : await fetch(base + ref);
        const mtl = file ? await file.text() : res.ok ? await res.text() : null;
        if (mtl) {
          const materials = new extra.MTLLoader(manager).parse(mtl, base);
          materials.preload();
          loader.setMaterials(materials);
        }
      } catch { /* an OBJ still loads without its material file */ }
    }
    object = loader.parse(text);
  }
  return { object, clips: clips.filter((c) => c.tracks.length > 0), name: baseName(name), bytes };
}

/* ---------- materials ---------- */

/* Older material types only respond to lamps, and the scene has none. Carry their colour
   and maps over to a standard material, which the studio reflections can light. */
function toStandard(m) {
  const shine = typeof m.shininess === "number" ? m.shininess : 20;
  const out = new THREE.MeshStandardMaterial({
    name: m.name, color: m.color, map: m.map, alphaMap: m.alphaMap, aoMap: m.aoMap,
    normalMap: m.normalMap, emissive: m.emissive, emissiveMap: m.emissiveMap,
    emissiveIntensity: m.emissiveIntensity ?? 1, transparent: m.transparent, opacity: m.opacity,
    alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors, flatShading: m.flatShading === true,
    metalness: 0, roughness: Math.min(1, Math.max(0.35, Math.sqrt(2 / (shine + 2)) * 1.6))
  });
  if (m.normalScale) out.normalScale.copy(m.normalScale);
  m.dispose();
  return out;
}

/* Light every mesh with the studio, and count triangles. Returns { triangles, lit }. */
function dress(object, envMap) {
  const done = new Map();
  const lit = new Set();
  const drop = [];
  let triangles = 0;
  const fix = (m) => {
    if (done.has(m)) return done.get(m);
    let out = m;
    if (m.isMeshPhongMaterial || m.isMeshLambertMaterial || m.isMeshToonMaterial) out = toStandard(m);
    if (out.isMeshStandardMaterial) {
      out.envMap = envMap;
      finish(out);
      lit.add(out);
    }
    done.set(m, out);
    return out;
  };
  object.traverse((o) => {
    // lamps saved in the file would light the rest of the scene too, so they are left out
    if (o.isLight) { drop.push(o); return; }
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const g = o.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;
    if (!g.attributes.normal) g.computeVertexNormals();
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });
  for (const o of drop) o.removeFromParent();
  return { triangles: Math.round(triangles), lit };
}

/* ---------- animation ---------- */

/* Cancel travel baked into a clip, so the figure runs on the spot and the page moves it.
   A position track that mostly travels, where its end is far from its start, has that
   steady travel taken out. Tracks that only bob or sway are left alone. */
function planted(clip) {
  const out = clip.clone();
  for (const track of out.tracks) {
    if (!track.name.endsWith(".position")) continue;
    const v = track.values;
    const t = track.times;
    const n = t.length;
    const span = t[n - 1] - t[0];
    if (n < 3 || span <= 0) continue;
    const drift = [0, 0, 0];
    let range = 0;
    for (let a = 0; a < 3; a++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < n; i++) { lo = Math.min(lo, v[i * 3 + a]); hi = Math.max(hi, v[i * 3 + a]); }
      range = Math.max(range, hi - lo);
      drift[a] = v[(n - 1) * 3 + a] - v[a];
    }
    if (range === 0 || Math.hypot(...drift) < 0.3 * range) continue;
    for (let i = 0; i < n; i++) {
      const k = (t[i] - t[0]) / span;
      for (let a = 0; a < 3; a++) v[i * 3 + a] -= drift[a] * k;
    }
  }
  return out;
}

const RUN_NAMES = [/sprint/i, /\brun|running|run[_ .-]|jog/i, /gallop|dash/i, /walk/i];
const IDLE_NAMES = [/idle/i, /stand|breath|rest/i];
const NOT_A_RUN = /idle|stand|t[-_ ]?pose|bind|rest\b|death|die|jump|attack|hit|wave|dance/i;

function choose(clips, want, patterns, avoid = null) {
  if (typeof want === "number" && clips[want]) return clips[want];
  if (typeof want === "string" && want) {
    const exact = clips.find((c) => c.name === want) || clips.find((c) => c.name.toLowerCase() === want.toLowerCase());
    if (exact) return exact;
  }
  for (const p of patterns) {
    const hit = clips.find((c) => c !== avoid && p.test(c.name));
    if (hit) return hit;
  }
  return null;
}

/* ---------- reading a skeleton by its bone names ---------- */

/* "mixamorigLeftUpLeg", "thigh_l", "J_Bip_L_UpperLeg" and "Bip01 L Thigh" as lower-case words. */
const words = (name) => name.replace(/([a-z\d])([A-Z])/g, "$1 $2").split(/[^A-Za-z\d]+/).filter(Boolean).map((w) => w.toLowerCase());
const sideOf = (name) => {
  if (/left/i.test(name)) return "L";
  if (/right/i.test(name)) return "R";
  const w = words(name);
  return w.includes("l") ? "L" : w.includes("r") ? "R" : null;
};

/* The bones nearest the ground on each side, for dust at the footfalls. */
function findFeet(object) {
  const feet = { L: null, R: null };
  for (const part of [/toe/i, /foot/i, /ankle/i]) {
    object.traverse((o) => {
      if (!o.isBone || !part.test(o.name)) return;
      const s = sideOf(o.name);
      if (s && !feet[s]) feet[s] = o;
    });
    if (feet.L && feet.R) return feet;
  }
  return null;
}

/* The limb bones of a humanoid, whatever the rig calls them: Mixamo, Unreal, Rigify, VRoid,
   Biped and DAZ names are all understood. Returns null unless both legs and both arms are
   found and each chain hangs together, so a creature or a vehicle is left to glide. */
const NOT_A_LIMB = /twist|roll|ik|pole|target|ctrl|helper|nub|end$/i;
const FILLER = /^(l|r|left|right|mixamorig\d*|bip\d*|j|def|c|b|valvebiped|bone|jnt|joint)$/;
const LIMBS = {
  upLeg: /^(upleg|upperleg|thigh|legupper)\d*$/,
  loLeg: /^(leg|lowerleg|shin|calf|leglower|knee)\d*$/,
  foot: /^(foot|ankle)\d*$/,
  upArm: /^(arm|upperarm|uparm|armupper|shldr|bicep)\d*$/,
  loArm: /^(forearm|lowerarm|armlower|elbow)\d*$/
};
function findRig(object) {
  const skinning = new Set();
  object.traverse((o) => { if (o.isSkinnedMesh) for (const b of o.skeleton.bones) skinning.add(b); });
  const rig = { L: {}, R: {}, spine: null };
  object.traverse((o) => {
    if (!o.isBone || !skinning.has(o) || NOT_A_LIMB.test(o.name)) return;
    const key = words(o.name).filter((w) => !FILLER.test(w)).join("");
    if (!rig.spine && /^(spine|chest|torso|abdomen)/.test(key)) { rig.spine = o; return; }
    const s = sideOf(o.name);
    if (!s) return;
    for (const [part, pattern] of Object.entries(LIMBS)) if (!rig[s][part] && pattern.test(key)) rig[s][part] = o;
  });
  const under = (child, parent) => { for (let o = child.parent; o; o = o.parent) if (o === parent) return true; return false; };
  for (const p of [rig.L, rig.R]) {
    if (!(p.upLeg && p.loLeg && p.foot && p.upArm && p.loArm)) return null;
    if (!under(p.loLeg, p.upLeg) || !under(p.foot, p.loLeg) || !under(p.loArm, p.upArm)) return null;
  }
  return rig;
}

/* The mech's own gait, reused for a built stride: thigh swing, knee bend and ankle. */
const bump = (s, centre, width) => {
  let d = Math.abs(((s - centre + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
  d /= width;
  return Math.exp(-d * d);
};
const thighAt = (ph) => 0.1 + 1.02 * Math.sin(ph);
const kneeAt = (ph) => 0.28 + 1.8 * Math.pow(0.5 + 0.5 * Math.cos(ph - 0.15), 2.2);
const ankleAt = (ph) => Math.min(0.6, Math.max(-1.0, 0.25 * bump(ph, 2.0, 0.5) - 0.95 * bump(ph, 4.5, 0.7) - (thighAt(ph) - kneeAt(ph))));

/* ---------- the runner ---------- */

/* renderer is needed to bake the studio reflections. tint is the page's background.
   spec is the runner settings. files, if given, is a dropped set to load in place of spec.model.
   The returned object has the same shape as the one createMech returns, plus apply(),
   info and dispose(). ready resolves with info, or rejects if the file cannot be used. */
export function createModelRunner({ renderer, tint = 0x2260d9, spec = {}, files = null }) {
  const root = new THREE.Group();   // the runner's place on the runway
  const pose = new THREE.Group();   // lean and bob, for models with no animation
  const fit = new THREE.Group();    // facing, size and grounding
  root.add(pose);
  pose.add(fit);

  const cfg = { ...RUNNER_DEFAULTS, ...spec };
  const tintColor = new THREE.Color(tint);
  let bake = studio(renderer, tintColor);
  let m = null;              // set once the file is in
  let go = 0;                // 0 on the blocks, 1 at full sprint
  let glide = 0;             // clock for the hover bob
  let turns = 0;             // run cycles completed, for footfalls without foot bones
  let stridePhase = 1.2;     // where a built stride is in its cycle
  const X = new THREE.Vector3(1, 0, 0);
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  const step = { L: { y: 0, dy: 0, lo: Infinity, hi: -Infinity, wait: 0 }, R: { y: 0, dy: 0, lo: Infinity, hi: -Infinity, wait: 0 } };

  function setClips() {
    if (!m.mixer) return;
    m.mixer.stopAllAction();
    const clips = m.clips;
    let idle = choose(clips, cfg.idle, cfg.idle === false ? [] : IDLE_NAMES);
    let run = choose(clips, cfg.clip, RUN_NAMES, idle);
    if (!run) run = clips.find((c) => c !== idle && !NOT_A_RUN.test(c.name)) || clips.find((c) => c !== idle) || clips[0];
    if (idle === run) idle = null;
    const prepared = cfg.inPlace ? planted(run) : run;
    m.run = m.mixer.clipAction(prepared);
    m.run.play();
    m.runName = run.name;
    m.idle = idle ? m.mixer.clipAction(idle) : null;
    if (m.idle) m.idle.play();
    m.idleName = idle ? idle.name : null;
  }

  /* Hold the figure in the pose it runs from, so it can be measured. */
  function settle() {
    if (m.mixer) {
      if (m.idle) { m.idle.setEffectiveWeight(0); }
      m.run.setEffectiveWeight(1);
      m.run.time = 0;
      m.mixer.update(0);
    }
  }

  /* Turn, scale and ground the model. It is fitted inside a box cfg.height tall and 1.25 times
     that long and wide, so a long, low model such as a car does not come out enormous.
     An animated figure is measured across its whole run cycle, so the floor is set by the
     lowest point either foot reaches, not by wherever the first frame happens to be. */
  function refit() {
    const keep = root.position.clone();
    root.position.set(0, 0, 0);
    pose.position.set(0, 0, 0);
    pose.rotation.set(0, 0, 0);
    fit.rotation.set(rad(cfg.tilt), rad(cfg.yaw), 0, "YXZ");
    fit.scale.setScalar(1);
    fit.position.set(0, 0, 0);
    settle();
    if (m.joints) for (const [bone, j] of m.joints) bone.quaternion.copy(j.q0);
    const frames = m.mixer ? (m.triangles > 400000 ? 4 : 12) : 1;
    const length = m.mixer ? m.run.getClip().duration : 0;
    let low = Infinity;
    let top = -Infinity;
    let reach = 0;
    let cx = 0;
    let cz = 0;
    for (let k = 0; k < frames; k++) {
      if (m.mixer) {
        m.run.time = (k / frames) * length;
        m.mixer.update(0);
      }
      root.updateMatrixWorld(true);
      box.setFromObject(fit, m.triangles < 1500000);
      if (box.isEmpty()) continue;
      low = Math.min(low, box.min.y);
      top = Math.max(top, box.max.y);
      reach = Math.max(reach, box.max.x - box.min.x, box.max.z - box.min.z);
      cx += (box.min.x + box.max.x) / 2 / frames;
      cz += (box.min.z + box.max.z) / 2 / frames;
    }
    settle();
    if (!(top - low > 0)) {
      root.position.copy(keep);
      throw new Error("This file has no geometry to show.");
    }
    const s = Math.min(cfg.height / (top - low), (cfg.height * 1.25) / Math.max(reach, 1e-9));
    fit.scale.setScalar(s);
    fit.position.set(-cx * s, -low * s + cfg.lift, -cz * s);
    m.size = { x: reach * s, y: (top - low) * s, z: reach * s };
    if (walking()) {
      try {
        calibrate();
      } catch (err) {
        // a skeleton the stride cannot make sense of is left to glide
        console.warn("Could not build a stride for this skeleton.", err);
        for (const [bone, j] of m.joints) bone.quaternion.copy(j.q0);
        m.rig = null;
      }
    }
    root.position.copy(keep);
    // the feet are somewhere new now, so start watching them afresh
    for (const foot of [step.L, step.R]) { foot.lo = Infinity; foot.hi = -Infinity; foot.wait = 0; }
  }

  /* ----- a stride built from the skeleton, for a humanoid that arrives with no animation ----- */

  const walking = () => Boolean(m && !m.mixer && m.rig && cfg.stride !== false);

  /* Turn a bone by a rotation given in world axes, on top of its rest pose. */
  function turn(bone, world) {
    const j = m.joints.get(bone);
    bone.quaternion.copy(j.q0).multiply(j.wi).multiply(world).multiply(j.w);
  }

  /* How far the figure has to rise for its lowest foot to rest on the floor. */
  function rise() {
    pose.position.y = 0;
    root.updateMatrixWorld(true);
    let sink = Infinity;
    for (const p of [m.rig.L, m.rig.R]) for (const mark of p.marks) sink = Math.min(sink, mark.bone.getWorldPosition(v).y - mark.rest);
    return -sink;
  }

  /* Note how every limb bone sits at rest, how far each arm must drop to hang at the side,
     and how high the hips ride over a full cycle. Run with the figure at the origin. */
  function calibrate() {
    const { rig, joints } = m;
    root.updateMatrixWorld(true);
    for (const [bone, j] of joints) {
      bone.getWorldQuaternion(j.w);
      j.wi.copy(j.w).invert();
    }
    for (const p of [rig.L, rig.R]) {
      const shoulder = p.upArm.getWorldPosition(new THREE.Vector3());
      const along = p.loArm.getWorldPosition(new THREE.Vector3()).sub(shoulder).normalize();
      const out = Math.sign(shoulder.x) || 1;
      p.down = new THREE.Quaternion().setFromUnitVectors(along, new THREE.Vector3(out * 0.14, -1, 0).normalize());
      p.up = p.down.clone().invert();
      p.marks = [p.foot, p.toe].filter(Boolean).map((bone) => ({ bone, rest: bone.getWorldPosition(v).y }));
    }
    let tall = -Infinity;
    for (let i = 0; i < 32; i++) {
      stride((i / 32) * Math.PI * 2, 1, false);
      tall = Math.max(tall, rise());
    }
    if (!Number.isFinite(tall)) throw new Error("no stride height");
    m.cruise = tall;
    stride(stridePhase, ease(go));
  }

  /* Set the limbs for stride phase ph and launch blend g: the mech's gait, on this skeleton.
     Standing, the arms hang at the sides. Every angle is about the figure's side-to-side axis. */
  function stride(ph, g, ground = true) {
    const { rig } = m;
    const legs = [[rig.L, ph], [rig.R, ph + Math.PI]];
    for (const [p, at] of legs) {
      turn(p.upLeg, qa.setFromAxisAngle(X, thighAt(at) * g));
      turn(p.loLeg, qa.setFromAxisAngle(X, -kneeAt(at) * g));
      turn(p.foot, qa.setFromAxisAngle(X, ankleAt(at) * g));
    }
    // each arm swings with the opposite leg
    for (const [p, at] of [[rig.L, ph + Math.PI], [rig.R, ph]]) {
      turn(p.upArm, qb.setFromAxisAngle(X, (0.22 + 0.82 * Math.sin(at)) * g).multiply(p.down));
      const bend = lerp(0.12, 1.18 + 0.34 * Math.sin(at + 0.4), g);
      turn(p.loArm, qb.copy(p.up).multiply(qa.setFromAxisAngle(X, bend)).multiply(p.down));
    }
    if (rig.spine) turn(rig.spine, qa.setFromAxisAngle(X, -0.2 * g));
    if (!ground) return;
    const need = rise();
    const bob = (0.006 + 0.011 * Math.cos(2 * ph + 0.5)) * cfg.height;
    pose.position.y = Math.max(need, lerp(need, m.cruise - bob, g));
  }

  function assemble(loaded) {
    const { triangles, lit } = dress(loaded.object, bake.texture);
    if (triangles === 0) throw new Error("This file has no geometry to show.");
    fit.add(loaded.object);
    let skinned = false;
    loaded.object.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
    m = {
      ...loaded, triangles, lit, skinned,
      mixer: loaded.clips.length ? new THREE.AnimationMixer(loaded.object) : null,
      run: null, idle: null, runName: null, idleName: null,
      feet: findFeet(loaded.object), size: null, rig: null, joints: null, cruise: 0
    };
    if (!m.mixer) {
      m.rig = findRig(loaded.object);
      if (m.rig) {
        m.joints = new Map();
        for (const p of [m.rig.L, m.rig.R]) {
          p.toe = null;
          p.foot.traverse((o) => { if (!p.toe && o !== p.foot && o.isBone && /toe/i.test(o.name)) p.toe = o; });
        }
        const bones = [m.rig.spine, ...[m.rig.L, m.rig.R].flatMap((p) => [p.upLeg, p.loLeg, p.foot, p.upArm, p.loArm])].filter(Boolean);
        for (const bone of bones) m.joints.set(bone, { q0: bone.quaternion.clone(), w: new THREE.Quaternion(), wi: new THREE.Quaternion() });
        if (!m.feet) m.feet = { L: m.rig.L.foot, R: m.rig.R.foot };
      }
    }
    setClips();
    refit();
    reset();
    return info();
  }

  function info() {
    if (!m) return null;
    return {
      name: m.name, bytes: m.bytes, triangles: m.triangles, skinned: m.skinned,
      clips: m.clips.map((c) => c.name), clip: m.runName, idle: m.idleName,
      mode: m.mixer ? "clips" : walking() ? "stride" : "glide", rigged: Boolean(m.rig), dropped: Boolean(files),
      size: m.size, settings: { ...cfg }
    };
  }

  /* Change any of the settings on the loaded model. Returns the new info. */
  function apply(patch) {
    Object.assign(cfg, patch);
    if (!m) return null;
    if ("clip" in patch || "idle" in patch || "inPlace" in patch) setClips();
    refit();
    return info();
  }

  /* Watch one foot bone and report the moment it stops falling near the floor. */
  function lands(side, dt) {
    const s = step[side];
    const y = m.feet[side].getWorldPosition(v).y;
    const dy = y - s.y;
    s.lo = Math.min(s.lo, y);
    s.hi = Math.max(s.hi, y);
    s.wait -= dt;
    const hit = s.dy < 0 && dy >= 0 && s.wait <= 0 && s.hi - s.lo > 1e-4 && y < s.lo + 0.3 * (s.hi - s.lo);
    if (hit) s.wait = 0.14;
    s.y = y;
    if (dy !== 0) s.dy = dy;
    return hit;
  }

  /* Same call as the mech's update. Returns "L" or "R" on the frame a foot lands. */
  function update(dt, { cadence = 1, launch = 1, phase = null, boost = 0, still = false } = {}) {
    if (!m) return null;
    go += (launch - go) * (1 - Math.exp(-dt * (launch > go ? 5.5 : 9)));
    if (Math.abs(launch - go) < 0.004) go = launch;
    const g = ease(go);

    if (walking()) {
      if (phase !== null) stridePhase = phase;
      else stridePhase += dt * RATE * cadence * g;
      stride(stridePhase, g);
      if (phase !== null || g < 0.8) return null;
      const left = lands("L", dt);
      const right = lands("R", dt);
      return left ? "L" : right ? "R" : null;
    }

    if (!m.mixer) {
      // nothing to animate: lift off the floor a little, lean into the run and bob
      if (phase !== null) glide = phase / 2.4;
      else if (!still) glide += dt * (0.7 + 0.5 * cadence);
      const k = cfg.height / 3.2;
      pose.rotation.x = -(0.1 * g + 0.06 * boost);
      pose.rotation.z = 0.025 * Math.sin(glide * 1.3) * g;
      pose.position.y = (0.1 + 0.045 * Math.sin(glide * 2.4)) * k * g;
      // dust kicks up under it, one side then the other
      if (phase !== null || still || g < 0.8) return null;
      const was = Math.floor(turns);
      turns += dt * 4.2 * cadence;
      const now = Math.floor(turns);
      return now === was ? null : now % 2 ? "L" : "R";
    }

    const length = m.run.getClip().duration || 1;
    const before = m.run.time;
    m.run.setEffectiveWeight(m.idle ? g : 1);
    if (m.idle) m.idle.setEffectiveWeight(1 - g);
    if (phase !== null) {
      // driven by hand: the scroll position sets the frame
      m.run.time = ((((phase / (Math.PI * 2)) % 1) + 1) % 1) * length;
      m.run.setEffectiveTimeScale(0);
      if (m.idle) m.idle.setEffectiveTimeScale(0);
      m.mixer.update(0);
      return null;
    }
    m.run.setEffectiveTimeScale(cadence * cfg.speed * (m.idle ? 1 : g));
    if (m.idle) m.idle.setEffectiveTimeScale(1);
    m.mixer.update(dt);
    if (g < 0.8) return null;

    if (m.feet) {
      root.updateMatrixWorld(true);
      const left = lands("L", dt);
      const right = lands("R", dt);
      return left ? "L" : right ? "R" : null;
    }
    // no foot bones to watch: call two footfalls a cycle
    let moved = (m.run.time - before) / length;
    if (moved < 0) moved += 1;
    const was = Math.floor(turns * 2);
    turns += moved;
    const now = Math.floor(turns * 2);
    return now === was ? null : now % 2 ? "L" : "R";
  }

  function foot(side, target) {
    if (m && m.feet) {
      root.updateMatrixWorld(true);
      return m.feet[side].getWorldPosition(target);
    }
    const reach = m && m.size ? m.size.x * 0.18 : 0.3;
    return target.copy(root.position).setX(root.position.x + (side === "L" ? -reach : reach));
  }

  function setTint(hex) {
    if (tintColor.getHex() === new THREE.Color(hex).getHex()) return;
    tintColor.set(hex);
    const old = bake;
    bake = studio(renderer, tintColor);
    if (m) for (const mat of m.lit) { mat.envMap = bake.texture; mat.needsUpdate = true; }
    old.dispose();
  }

  function reset() {
    go = 0;
    glide = 0;
    turns = 0;
    stridePhase = 1.2;
    pose.position.set(0, 0, 0);
    pose.rotation.set(0, 0, 0);
    if (walking()) stride(stridePhase, 0);
    if (m && m.mixer) {
      m.run.time = 0;
      if (m.idle) m.idle.time = 0;
      m.run.setEffectiveWeight(m.idle ? 0 : 1);
      if (m.idle) m.idle.setEffectiveWeight(1);
      m.mixer.update(0);
    }
  }

  function dispose() {
    bake.dispose();
    if (!m) return;
    if (m.mixer) m.mixer.stopAllAction();
    m.object.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const value of Object.values(mat)) if (value && value.isTexture && value !== bake.texture) value.dispose();
        mat.dispose();
      }
    });
    m = null;
  }

  const source = files ? { files } : { url: new URL(cfg.model, document.baseURI).href };
  if (files) cfg.model = `assets/models/${files.main.name}`;
  const ready = read(source).then(assemble);
  ready.catch(() => {});

  return {
    root, update, foot, setTint, reset, ready, apply, dispose,
    anchors: () => 0, anchorCount: 0,
    get deploy() { return 0; },
    get info() { return info(); }
  };
}
