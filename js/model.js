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

// Readers beyond plain glTF are only fetched when a model needs them: the usual ones (Draco,
// FBX, OBJ) in one file, the rarer ones (KTX2 textures, Collada, STL, PLY) in another.
const EXTRA = new URL("../vendor/model-loaders.min.js", import.meta.url).href;
const MORE = new URL("../vendor/model-loaders-more.min.js", import.meta.url).href;
const DRACO = new URL("../vendor/draco/", import.meta.url).href;
const BASIS = new URL("../vendor/basis/", import.meta.url).href;

export const MODEL_TYPES = ["glb", "gltf", "vrm", "fbx", "obj", "dae", "stl", "ply"];   // a .vrm is a .glb with extras
export const TYPES_TEXT = MODEL_TYPES.map((t) => "." + t).join(", ");
// The two mechs that come with the site: the first one, drawn flat like a frame of manga,
// and Apex, the black and gold one built in Blender. The first is the one visitors meet.
export const BUILT_IN = ["classic", "apex"];
export const RUNNER_DEFAULTS = {
  model: "classic", yaw: 180, tilt: 0, height: 3.2, lift: 0, clip: null, idle: null, speed: 1, inPlace: true, stride: true, credit: ""
};
const RATE = Math.PI * 3;          // stride phase per second for a built stride, the same as the mech's
const lerp = (a, b, t) => a + (b - a) * t;

const ease = (t) => t * t * (3 - 2 * t);
const rad = (deg) => (deg * Math.PI) / 180;
// An address may carry a query or a fragment. A file name may hold ? or # as ordinary letters,
// so these two take a name as it stands, and an address is passed through clean() first.
export const clean = (u) => String(u).split(/[?#]/)[0];
export const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(String(name)) || ["", ""])[1].toLowerCase();
export const baseName = (name) => {
  const tail = String(name).split(/[\\/]/).pop();
  try { return decodeURIComponent(tail).toLowerCase(); } catch { return tail.toLowerCase(); }
};

/* An error whose message is written for the person looking at the model panel. */
export class Told extends Error {
  constructor(message) {
    super(message);
    this.told = true;
  }
}

/* For a file this page does not read, what to do about it. Null if it is not a 3D format at all. */
const OTHER_3D = ["3ds", "max", "c4d", "ma", "mb", "usd", "usda", "usdc", "usdz", "abc", "x3d", "wrl", "lwo", "3mf", "amf", "skp", "step", "stp", "iges", "igs", "dxf", "ifc", "ztl", "splat", "spz"];
export function whyNot(name) {
  const ext = extOf(name);
  if (ext === "blend") return "A .blend file has to be exported first. In Blender choose File, Export, glTF 2.0, and drop the .glb it saves.";
  if (OTHER_3D.includes(ext)) return `.${ext} files are not read. Convert it to .glb first. Blender opens most formats and exports .glb.`;
  return null;
}

/* ---------- settings ---------- */

const num = (value, fallback) => {
  const n = typeof value === "string" ? parseFloat(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
};
const within = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* Whether an address names a file on this site. */
export function onThisSite(asked) {
  if (typeof asked !== "string" || /^\s*[a-z][a-z0-9+.-]*:|^\s*[\\/]{2}/i.test(asked)) return false;
  try {
    return new URL(asked, document.baseURI).origin === location.origin;
  } catch {
    return false;
  }
}

/* Settings that came from a file someone edited by hand, or from the address, made safe to use:
   every number is a number in a sane range, and the rest are the kinds the runner expects. */
function tidy(spec) {
  const d = RUNNER_DEFAULTS;
  if (typeof spec.model !== "string" || !spec.model.trim()) spec.model = d.model;
  spec.yaw = within(num(spec.yaw, d.yaw), -3600, 3600);
  spec.tilt = within(num(spec.tilt, d.tilt), -3600, 3600);
  spec.height = within(num(spec.height, d.height), 0.2, 12);
  spec.lift = within(num(spec.lift, d.lift), -12, 12);
  spec.speed = within(num(spec.speed, d.speed), 0.1, 4);
  for (const key of ["clip", "idle"]) {
    const v = spec[key];
    const fine = (typeof v === "string" && v !== "") || (typeof v === "number" && Number.isInteger(v) && v >= 0) || (key === "idle" && v === false);
    if (!fine) spec[key] = null;
  }
  spec.inPlace = spec.inPlace !== false;
  spec.stride = spec.stride !== false;
  spec.credit = typeof spec.credit === "string" ? spec.credit : "";
  return spec;
}

/* The runner settings to use: the defaults, then js/content.js, then the page address.
   A model named in the address must be a file on this site. Anything else is ignored.
   Nothing in either place can make this throw: a setting that makes no sense is dropped. */
export function runnerSpec(configured = {}, params = new URLSearchParams()) {
  const spec = tidy({ ...RUNNER_DEFAULTS, ...(configured && typeof configured === "object" ? configured : {}) });
  if (params.has("model")) {
    const asked = params.get("model").trim();
    if (BUILT_IN.includes(asked) || (asked !== "" && onThisSite(asked))) {
      // a different model starts from the default fit, not the configured model's
      if (asked !== spec.model) Object.assign(spec, RUNNER_DEFAULTS, { model: asked });
    } else console.warn("Ignored ?model: only files on this site can be loaded that way.");
  }
  for (const key of ["yaw", "tilt", "height", "lift", "speed"]) if (params.has(key)) spec[key] = num(params.get(key), spec[key]);
  for (const key of ["clip", "idle"]) if (params.has(key)) spec[key] = params.get(key) || null;
  if (params.has("inPlace")) spec.inPlace = params.get("inPlace") !== "0";
  if (params.has("stride")) spec.stride = params.get("stride") !== "0";
  return tidy(spec);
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

/* What a .glb or .gltf says about itself, before it is loaded: { json, version }.
   json is null when it cannot be read. version is 1 for the old format this page does not read. */
function describe(buffer) {
  try {
    const view = new DataView(buffer);
    if (buffer.byteLength >= 20 && view.getUint32(0, true) === 0x46546c67) {
      if (view.getUint32(4, true) < 2) return { json: null, version: 1 };
      if (view.getUint32(16, true) !== 0x4e4f534a) return { json: null, version: 2 };
      const length = Math.min(view.getUint32(12, true), buffer.byteLength - 20);
      return { json: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length))), version: 2 };
    }
    const json = JSON.parse(new TextDecoder().decode(buffer));
    const stated = json && json.asset && json.asset.version;
    return { json, version: stated && parseFloat(stated) >= 2 ? 2 : 1 };
  } catch {
    return { json: null, version: 2 };
  }
}

/* A VRM avatar says outright which of its bones is which, whatever they are named.
   Returns the limb bones in the shape findRig gives, or null for any other file. */
function humanoid(json, parser) {
  const ext = json && json.extensions;
  const bones = {};
  if (ext && ext.VRMC_vrm && ext.VRMC_vrm.humanoid) {
    for (const [key, b] of Object.entries(ext.VRMC_vrm.humanoid.humanBones || {})) bones[key] = b && b.node;
  } else if (ext && ext.VRM && ext.VRM.humanoid) {
    for (const b of ext.VRM.humanoid.humanBones || []) bones[b.bone] = b.node;
  } else return null;
  const nodes = new Map();
  for (const [o, a] of parser.associations) if (o && o.isObject3D && a && a.nodes !== undefined) nodes.set(a.nodes, o);
  const get = (key) => nodes.get(bones[key]) || null;
  const side = (s) => ({
    upLeg: get(s + "UpperLeg"), loLeg: get(s + "LowerLeg"), foot: get(s + "Foot"), toe: get(s + "Toes"),
    upArm: get(s + "UpperArm"), loArm: get(s + "LowerArm")
  });
  return { L: side("left"), R: side("right"), spine: get("spine") };
}

/* Finds the dropped file a reference points at. all maps lower-case paths within the drop
   to files. An exact path wins. Failing that, the only file of that name, and where several
   share the name, the one whose folders match the most of the reference. */
function finder(all) {
  const named = new Map();
  for (const key of all.keys()) {
    const n = key.split("/").pop();
    if (!named.has(n)) named.set(n, []);
    named.get(n).push(key);
  }
  return (ref) => {
    let wanted = clean(ref).replace(/\\/g, "/");
    try { wanted = decodeURIComponent(wanted); } catch { /* keep it as written */ }
    const parts = [];
    for (const part of wanted.toLowerCase().split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") parts.pop();
      else parts.push(part);
    }
    if (parts.length === 0) return null;
    if (all.has(parts.join("/"))) return all.get(parts.join("/"));
    const same = named.get(parts[parts.length - 1]) || [];
    if (same.length < 2) return same.length ? all.get(same[0]) : null;
    let best = same[0];
    let most = -1;
    for (const key of same) {
      const k = key.split("/");
      let n = 0;
      while (n < k.length && n < parts.length && k[k.length - 1 - n] === parts[parts.length - 1 - n]) n++;
      if (n > most) { most = n; best = key; }
    }
    return all.get(best);
  };
}

const NOTHING = "data:application/octet-stream;base64,";
const listed = (names) => {
  const a = [...names];
  return a.length > 3 ? `${a.slice(0, 3).join(", ")} and ${a.length - 3} more` : a.length === 1 ? a[0] : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
};

/* source is { url } for a file on the site, or { files } for a dropped set: { main, folder, all },
   where main is the model file, folder is where it sits within the drop ("" or "name/") and
   all maps lower-case paths within the drop to every file. renderer is needed to work out
   which compressed textures this device can show.
   Returns { object, clips, name, kind, hint, missing, weigh, release }. */
async function read(source, renderer) {
  const manager = new THREE.LoadingManager();
  const missing = new Set();
  const used = new Set();
  const started = performance.now();
  let name, buffer, base;
  let release = () => {};
  if (source.files) {
    const { main, all } = source.files;
    name = main.name;
    base = source.files.folder || "";
    buffer = await main.arrayBuffer();
    // textures and buffers the model refers to are found among the dropped files.
    // Nothing a dropped model asks for is ever fetched from the network.
    const find = finder(all);
    const made = new Map();
    release = () => {
      made.forEach((u) => URL.revokeObjectURL(u));
      made.clear();
    };
    manager.setURLModifier((u) => {
      // the page's own decoders are fetched as usual. Everything else comes from the drop
      if (/^(data|blob):/i.test(u) || u.startsWith(DRACO) || u.startsWith(BASIS)) return u;
      const file = find(u);
      if (!file) {
        missing.add(baseName(clean(u)));
        return NOTHING;
      }
      used.add(file);
      if (!made.has(file)) made.set(file, URL.createObjectURL(file));
      return made.get(file);
    });
    // every file asked for so far has been read once the queue empties
    manager.onLoad = release;
  } else {
    name = clean(source.url);
    let res;
    try {
      res = await fetch(source.url);
    } catch {
      throw new Told(`${baseName(name)} could not be fetched.`);
    }
    if (!res.ok) throw new Told(`${baseName(name)} was not found (${res.status}).`);
    buffer = await res.arrayBuffer();
    base = THREE.LoaderUtils.extractUrlBase(source.url);
  }
  const length = buffer.byteLength;
  const weigh = () => {
    if (source.files) {
      let n = source.files.main.size;
      for (const f of used) n += f.size;
      return n;
    }
    // a model on the site may pull in buffers and textures of its own: count what was fetched
    let n = 0;
    for (const e of performance.getEntriesByType("resource")) {
      if (e.startTime >= started - 5 && e.name.startsWith(base)) n += e.encodedBodySize || e.decodedBodySize || 0;
    }
    return Math.max(n, length);
  };

  const ext = extOf(name);
  const label = baseName(name);
  if (!MODEL_TYPES.includes(ext)) throw new Told(whyNot(name) || `.${ext || "?"} files are not read. Use ${TYPES_TEXT}.`);
  if (length === 0) throw new Told(`${label} is empty.`);

  let object = null;
  let clips = [];
  let hint = null;
  try {
    if (ext === "glb" || ext === "gltf" || ext === "vrm") {
      const { json, version } = describe(buffer);
      if (version < 2) throw new Told(`${label} is a glTF 1.0 file, and only glTF 2.0 is read. Blender can open it and export it again.`);
      const uses = new Set(json ? [...(json.extensionsUsed || []), ...(json.extensionsRequired || [])] : []);
      const need = { draco: uses.has("KHR_draco_mesh_compression"), ktx2: uses.has("KHR_texture_basisu") };
      for (let attempt = 0; object === null; attempt++) {
        const draco = need.draco ? new (await import(EXTRA)).DRACOLoader(manager).setDecoderPath(DRACO) : null;
        const ktx2 = need.ktx2 ? new (await import(MORE)).KTX2Loader(manager).setTranscoderPath(BASIS).detectSupport(renderer) : null;
        try {
          const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).register(specGloss);
          if (draco) loader.setDRACOLoader(draco);
          if (ktx2) loader.setKTX2Loader(ktx2);
          const gltf = await loader.parseAsync(buffer, base);
          object = gltf.scene || (gltf.scenes && gltf.scenes[0]) || null;
          if (!object) throw new Told(`${label} has no scene in it.`);
          clips = gltf.animations || [];
          hint = humanoid(json, gltf.parser);
        } catch (err) {
          // a file that uses a compression without saying so in its header gets a second go
          const text = String(err && err.message);
          const more = { draco: /DRACOLoader/i.test(text), ktx2: /KTX2Loader/i.test(text) };
          if (attempt > 0 || !((more.draco && !need.draco) || (more.ktx2 && !need.ktx2))) throw err;
          need.draco = need.draco || more.draco;
          need.ktx2 = need.ktx2 || more.ktx2;
        } finally {
          if (draco) draco.dispose();
          if (ktx2) ktx2.dispose();
        }
      }
    } else if (ext === "fbx") {
      const extra = await import(EXTRA);
      manager.addHandler(/\.tga$/i, new extra.TGALoader(manager));
      object = new extra.FBXLoader(manager).parse(buffer, base);
      clips = object.animations || [];
    } else if (ext === "obj") {
      const extra = await import(EXTRA);
      manager.addHandler(/\.tga$/i, new extra.TGALoader(manager));
      const text = new TextDecoder().decode(buffer);
      const loader = new extra.OBJLoader(manager);
      const lib = /^mtllib[ \t]+(.+)$/m.exec(text);
      if (lib) {
        try {
          // a material file sits beside the model or in a folder of its own. Its textures
          // are named relative to wherever it is, not relative to the model.
          const ref = lib[1].trim().replace(/\\/g, "/");
          const at = base + ref;
          let mtl = null;
          if (source.files) {
            const url = manager.resolveURL(at);
            mtl = url === NOTHING ? null : await (await fetch(url)).text();
          } else {
            const res = await fetch(at);
            mtl = res.ok ? await res.text() : null;
          }
          if (mtl) {
            const materials = new extra.MTLLoader(manager).parse(mtl, at.slice(0, at.lastIndexOf("/") + 1));
            materials.preload();
            loader.setMaterials(materials);
          }
        } catch (err) {
          // an OBJ still loads without its material file
          console.warn("The material file for this OBJ could not be read.", err);
        }
      }
      object = loader.parse(text);
    } else if (ext === "dae") {
      const more = await import(MORE);
      const dae = new more.ColladaLoader(manager).parse(new TextDecoder().decode(buffer), base);
      if (!dae || !dae.scene) throw new Error("not a Collada scene");
      object = dae.scene;
      clips = dae.scene.animations || dae.animations || [];
    } else {
      // STL and PLY hold one bare shape: no materials, no scene
      const more = await import(MORE);
      const geometry = ext === "stl" ? new more.STLLoader(manager).parse(buffer) : new more.PLYLoader(manager).parse(buffer);
      const coloured = geometry.hasAttribute("color");
      const count = geometry.hasAttribute("position") ? geometry.getAttribute("position").count : 0;
      const faces = ext === "stl" ? count >= 3 : geometry.index !== null && geometry.index.count >= 3;
      if (faces) {
        if (!geometry.hasAttribute("normal")) geometry.computeVertexNormals();
        object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
          color: coloured ? 0xffffff : 0xb9bdc6, vertexColors: coloured, metalness: 0.05, roughness: 0.55, side: THREE.DoubleSide
        }));
      } else {
        // a scan saved as loose points
        object = new THREE.Points(geometry, new THREE.PointsMaterial({ color: coloured ? 0xffffff : 0xdfe3ea, vertexColors: coloured, size: 0.02 }));
      }
      object.name = label;
      // printers and scanners put Z up, the page puts Y up
      if (ext === "stl") object.rotation.x = -Math.PI / 2;
      const holder = new THREE.Group();
      holder.add(object);
      object = holder;
    }
  } catch (err) {
    release();
    if (err instanceof Told) throw err;
    console.error(err);
    const text = String(err && err.message);
    if (missing.size) {
      throw new Told(`${label} also needs ${listed(missing)}, which ${missing.size === 1 ? "was" : "were"} not in the drop. Drop its whole folder, or a zip of it.`);
    }
    if (/Failed to load buffer|responded with 404|Couldn't load/i.test(text)) {
      throw new Told(`A file ${label} refers to was not found beside it. A .gltf needs its .bin and textures in the same place.`);
    }
    if (/version not supported|FileVersion/i.test(text)) {
      throw new Told(`${label} is saved as an old FBX version. Save it again as FBX 2013 or later, or as .glb.`);
    }
    throw new Told(`${label} could not be read as a .${ext} file. It may be damaged, or be another format with the wrong ending.`);
  }
  return { object, clips: clips.filter((c) => c && c.tracks && c.tracks.length > 0), name: label, kind: ext, hint, missing, weigh, release };
}

/* ---------- materials ---------- */

/* Older material types only respond to lamps, and the scene has none. Carry their colour
   and maps over to a standard material, which the studio reflections can light. */
const CARRIED = [
  "map", "alphaMap", "aoMap", "aoMapIntensity", "lightMap", "lightMapIntensity", "normalMap", "normalMapType",
  "bumpMap", "bumpScale", "displacementMap", "displacementScale", "displacementBias", "emissiveMap", "emissiveIntensity",
  "transparent", "opacity", "alphaTest", "alphaHash", "side", "vertexColors", "depthWrite", "depthTest", "blending",
  "visible", "wireframe", "fog", "premultipliedAlpha", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits", "colorWrite"
];
function toStandard(m) {
  const shine = typeof m.shininess === "number" ? m.shininess : 20;
  const out = new THREE.MeshStandardMaterial({
    name: m.name, flatShading: m.flatShading === true,
    metalness: 0, roughness: Math.min(1, Math.max(0.35, Math.sqrt(2 / (shine + 2)) * 1.6))
  });
  // everything both kinds of material understand, surface relief included
  for (const key of CARRIED) if (m[key] !== undefined && m[key] !== null && key in out) out[key] = m[key];
  if (m.color) out.color.copy(m.color);
  if (m.emissive) out.emissive.copy(m.emissive);
  if (m.normalScale) out.normalScale.copy(m.normalScale);
  out.userData = m.userData;
  m.dispose();
  return out;
}

/* Light every mesh with the studio, and count what there is to see.
   Returns { triangles, loose, lit, dots }: loose counts point clouds and line work, lit is
   the materials the studio lights and dots the point materials, whose size follows the fit. */
function dress(object, envMap) {
  const done = new Map();
  const lit = new Set();
  const dots = new Set();
  const drop = [];
  let triangles = 0;
  let loose = 0;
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
    if (o.isPoints || o.isLine) {
      const g = o.geometry;
      if (g && g.attributes.position && g.attributes.position.count > 0) loose++;
      o.frustumCulled = false;
      if (o.isPoints) for (const mat of [].concat(o.material)) if (mat && mat.isPointsMaterial) dots.add(mat);
      return;
    }
    if (!o.isMesh || !o.geometry || !o.material) return;
    o.frustumCulled = false;
    const g = o.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;
    if (!g.attributes.normal && g.attributes.position) g.computeVertexNormals();
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });
  for (const o of drop) o.removeFromParent();
  return { triangles: Math.round(triangles), loose, lit, dots };
}

/* Free everything a loaded model holds on the GPU. keep is a texture that is not its own. */
function scrap(object, keep = null) {
  object.traverse((o) => {
    if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
    if (o.geometry) o.geometry.dispose();
    for (const mat of [].concat(o.material || [])) {
      if (!mat || !mat.isMaterial) continue;
      for (const value of Object.values(mat)) if (value && value.isTexture && value !== keep) value.dispose();
      mat.dispose();
    }
  });
}

/* ---------- animation ---------- */

/* Cancel travel baked into a clip, so the figure runs on the spot and the page moves it.
   A position track that mostly travels, where its end is far from its start, has that
   steady travel taken out. Tracks that only bob or sway are left alone. */
export function planted(clip) {
  const out = clip.clone();
  for (const track of out.tracks) {
    if (!track.name.endsWith(".position")) continue;
    const v = track.values;
    const t = track.times;
    const n = t.length;
    // A key is three numbers, or nine in a glTF cubic spline: tangent in, position, tangent out.
    const size = n > 0 ? v.length / n : 0;
    if (n < 2 || (size !== 3 && size !== 9)) continue;
    const span = t[n - 1] - t[0];
    if (!(span > 0)) continue;
    const at = size === 9 ? 3 : 0;
    const drift = [0, 0, 0];
    let range = 0;
    for (let a = 0; a < 3; a++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < n; i++) { lo = Math.min(lo, v[i * size + at + a]); hi = Math.max(hi, v[i * size + at + a]); }
      range = Math.max(range, hi - lo);
      drift[a] = v[(n - 1) * size + at + a] - v[at + a];
    }
    if (!(range > 0) || Math.hypot(...drift) < 0.3 * range) continue;
    for (let i = 0; i < n; i++) {
      const k = (t[i] - t[0]) / span;
      for (let a = 0; a < 3; a++) {
        v[i * size + at + a] -= drift[a] * k;
        // a spline's tangents are speeds, so the steady speed comes out of both of them
        if (size === 9) {
          v[i * size + a] -= drift[a] / span;
          v[i * size + 6 + a] -= drift[a] / span;
        }
      }
    }
  }
  return out;
}

const RUN_NAMES = [/sprint/i, /\brun|running|run[_ .-]|jog/i, /gallop|dash|trot|canter/i, /walk/i, /(^|[^a-z])(mv|move|moving|loco|locomotion|forward)([^a-z]|$)/i];
const IDLE_NAMES = [/idle/i, /stand|breath|rest/i];
const NOT_A_RUN = /idle|stand|pose|bind|rest\b|death|dead|die|jump|attack|atk|hit|hurt|wave|dance|sit|sleep|crouch|fall|punch|kick|shoot|aim|talk|win|lose|thumb|emote|\b(yes|no)\b/i;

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
  return sound(rig);
}

/* A set of limb bones is only used if every one was found, no bone is counted twice and
   each limb hangs together: shin under thigh, foot under shin, forearm under upper arm. */
function sound(rig) {
  if (!rig || !rig.L || !rig.R) return null;
  const under = (child, parent) => { for (let o = child.parent; o; o = o.parent) if (o === parent) return true; return false; };
  const all = [];
  for (const p of [rig.L, rig.R]) {
    if (!(p.upLeg && p.loLeg && p.foot && p.upArm && p.loArm)) return null;
    if (!under(p.loLeg, p.upLeg) || !under(p.foot, p.loLeg) || !under(p.loArm, p.upArm)) return null;
    all.push(p.upLeg, p.loLeg, p.foot, p.upArm, p.loArm);
  }
  return new Set(all).size === all.length ? rig : null;
}

/* Which way a figure faces, read from where its left and right bones sit. glTF figures face
   +Z, but plenty of files do not. Returns the turn about the upright axis, in quarter turns
   as radians, that brings the figure round to +Z. 0 when there is nothing to go on.
   rig, if given, is a set of limb bones already known, as a VRM avatar provides. */
function facing(object, rig = null) {
  object.updateMatrixWorld(true);
  const pairs = [];
  if (rig) {
    for (const part of ["upLeg", "foot", "upArm", "loArm"]) pairs.push([rig.L[part], rig.R[part]]);
  } else {
    const found = new Map();
    object.traverse((o) => {
      if (!o.isBone) return;
      const s = sideOf(o.name);
      if (!s) return;
      const key = words(o.name).filter((w) => !FILLER.test(w)).join("");
      if (!found.has(key)) found.set(key, {});
      if (!found.get(key)[s]) found.get(key)[s] = o;
    });
    for (const p of found.values()) if (p.L && p.R) pairs.push([p.L, p.R]);
  }
  if (pairs.length < 3) return 0;
  const left = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let total = 0;
  for (const [l, r] of pairs) {
    a.copy(l.getWorldPosition(a)).sub(r.getWorldPosition(b)).setY(0);
    total += a.length();
    left.add(a);
  }
  // the pairs have to agree with each other before they are believed
  if (!(total > 0) || left.length() < 0.8 * total) return 0;
  // a figure faces the way its left side, crossed with up, points
  const heading = Math.atan2(-left.z, left.x);
  const quarters = Math.round(heading / (Math.PI / 2));
  return quarters % 4 === 0 ? 0 : -quarters * (Math.PI / 2);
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
  const fit = new THREE.Group();    // facing, size and grounding, as set in the runner block
  const face = new THREE.Group();   // a figure found to face some other way is brought round here
  root.add(pose);
  pose.add(fit);
  fit.add(face);

  const cfg = tidy({ ...RUNNER_DEFAULTS, ...spec });
  let gone = false;          // set once another runner has taken this one's place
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
    let wide = 0;
    let long = 0;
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
      wide = Math.max(wide, box.max.x - box.min.x);
      long = Math.max(long, box.max.z - box.min.z);
      cx += (box.min.x + box.max.x) / 2 / frames;
      cz += (box.min.z + box.max.z) / 2 / frames;
    }
    settle();
    // a flat thing, a floor plan or a decal, has no height to fit, so its length is fitted
    const tall = top - low;
    const reach = Math.max(wide, long);
    const s = Math.min(tall > 0 ? cfg.height / tall : Infinity, reach > 0 ? (cfg.height * 1.25) / reach : Infinity);
    if (!Number.isFinite(s) || !(s > 0)) {
      root.position.copy(keep);
      throw new Told("This file has nothing in it that can be measured.");
    }
    fit.scale.setScalar(s);
    fit.position.set(-cx * s, -low * s + cfg.lift, -cz * s);
    m.size = { x: wide * s, y: tall * s, z: long * s };
    for (const dot of m.dots) dot.size = cfg.height / 200;
    m.strides = Boolean(m.rig);
    if (walking()) {
      try {
        calibrate();
      } catch (err) {
        // a skeleton the stride cannot make sense of as it stands is left to glide
        console.warn("Could not build a stride for this skeleton.", err);
        for (const [bone, j] of m.joints) bone.quaternion.copy(j.q0);
        m.strides = false;
      }
    }
    root.position.copy(keep);
    // the feet are somewhere new now, so start watching them afresh
    for (const foot of [step.L, step.R]) { foot.lo = Infinity; foot.hi = -Infinity; foot.wait = 0; }
  }

  /* ----- a stride built from the skeleton, for a humanoid that arrives with no animation ----- */

  const walking = () => Boolean(m && !m.mixer && m.rig && m.strides && cfg.stride !== false);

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
    // the gait swings legs that hang down. A figure lying down or folded up is not walked
    for (const p of [rig.L, rig.R]) {
      const hip = p.upLeg.getWorldPosition(v).y;
      const knee = p.loLeg.getWorldPosition(v).y;
      const ankle = p.foot.getWorldPosition(v).y;
      if (!(hip - knee > 0.03 * cfg.height && knee - ankle > 0.03 * cfg.height)) throw new Error("the legs do not hang down");
    }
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
    try {
      // the file can finish loading after another runner has taken this one's place
      if (gone) throw new Error("replaced before it finished loading");
      const { triangles, loose, lit, dots } = dress(loaded.object, bake.texture);
      if (triangles === 0 && loose === 0) throw new Told("This file has nothing in it to show.");
      const known = sound(loaded.hint);
      face.rotation.y = facing(loaded.object, known);
      face.add(loaded.object);
      let skinned = false;
      loaded.object.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
      m = {
        ...loaded, triangles, lit, dots, skinned,
        mixer: loaded.clips.length ? new THREE.AnimationMixer(loaded.object) : null,
        run: null, idle: null, runName: null, idleName: null,
        feet: findFeet(loaded.object), size: null, rig: null, joints: null, cruise: 0, strides: false
      };
      if (!m.mixer) {
        m.rig = known || findRig(loaded.object);
        if (m.rig) {
          m.joints = new Map();
          for (const p of [m.rig.L, m.rig.R]) {
            p.toe = p.toe || null;
            p.foot.traverse((o) => { if (!p.toe && o !== p.foot && o.isBone && /toe/i.test(o.name)) p.toe = o; });
          }
          const bones = [m.rig.spine, ...[m.rig.L, m.rig.R].flatMap((p) => [p.upLeg, p.loLeg, p.foot, p.upArm, p.loArm])].filter(Boolean);
          for (const bone of bones) m.joints.set(bone, { q0: bone.quaternion.clone(), w: new THREE.Quaternion(), wi: new THREE.Quaternion() });
          m.feet = { L: m.rig.L.foot, R: m.rig.R.foot };
        }
      }
      setClips();
      refit();
      reset();
      return info();
    } catch (err) {
      loaded.release();
      scrap(loaded.object, bake.texture);
      face.clear();
      m = null;
      throw err;
    }
  }

  function info() {
    if (!m) return null;
    return {
      name: m.name, kind: m.kind, bytes: m.weigh(), triangles: m.triangles, skinned: m.skinned,
      clips: m.clips.map((c) => c.name), clip: m.runName, idle: m.idleName,
      mode: m.mixer ? "clips" : walking() ? "stride" : "glide", rigged: Boolean(m.rig && m.strides), dropped: Boolean(files),
      missing: [...m.missing], size: m.size, settings: { ...cfg }
    };
  }

  /* Change any of the settings on the loaded model. Returns the new info. */
  function apply(patch) {
    tidy(Object.assign(cfg, patch));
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
    // still holds everything that moves by itself, for reduced motion and for screenshots
    if (still || Math.abs(launch - go) < 0.004) go = launch;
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
      // leaning tips the ends of a long model through the floor, so it rides that much higher
      const dip = Math.abs(Math.sin(pose.rotation.x)) * m.size.z * 0.5 + Math.abs(Math.sin(pose.rotation.z)) * m.size.x * 0.5;
      pose.position.y = (0.1 + 0.045 * Math.sin(glide * 2.4)) * k * g + dip;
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

  /* Re-bake the reflections for a new page colour, or with again set, for the same one. */
  function setTint(hex, again = false) {
    if (gone || (!again && tintColor.getHex() === new THREE.Color(hex).getHex())) return;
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
    gone = true;
    bake.dispose();
    if (!m) return;
    if (m.mixer) {
      m.mixer.stopAllAction();
      m.mixer.uncacheRoot(m.object);
    }
    m.release();
    scrap(m.object, bake.texture);
    face.clear();
    m = null;
  }

  if (files) cfg.model = `assets/models/${files.main.name}`;
  // An address that makes no sense is a failed load like any other, not a crash. So is a load
  // that never ends, which a decoder that dies part way can cause: a minute, and two seconds
  // more for each megabyte of a dropped file, is as long as the runway is left empty for it.
  let watch = 0;
  const patience = 60000 + (files ? (files.main.size / 1048576) * 2000 : 0);
  const ready = Promise.race([
    (async () => assemble(await read(files ? { files } : { url: new URL(cfg.model, document.baseURI).href }, renderer)))(),
    new Promise((_, no) => { watch = setTimeout(() => no(new Told("That took too long to load, so it was given up on.")), patience); })
  ]).finally(() => clearTimeout(watch));
  ready.catch(() => {});

  return {
    root, update, foot, setTint, reset, ready, apply, dispose,
    // a model keeps its own colours whatever look the page is in
    setTrim() {},
    anchors: () => 0, anchorCount: 0,
    get deploy() { return 0; },
    get info() { return info(); }
  };
}
