/* Effects around the runner: dust kicked up at each foot strike, focus lines
   that crowd in from the edges of the frame when the page is scrolled hard or
   the runner leaves the blocks, and arcs that jump between the blade tips when
   it is flat out. All three are redrawn on twos. The dust comes in two kinds:
   soft for a runner that is lit, and a cartoon cloud for the one that is drawn. */

import * as THREE from "three";

const TWO = 1 / 12;

/* A soft clump of dust: a few overlapping blurred lobes, no outline. */
function puffTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const x = c.getContext("2d");
  const lobes = [[78, 118, 54, 0.5], [130, 92, 70, 0.62], [186, 116, 52, 0.48], [130, 130, 58, 0.4], [104, 100, 40, 0.3]];
  for (const [cx, cy, r, a] of lobes) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 192);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* A cartoon cloud: flat white lobes inside an ink line, with two brush ticks. */
function cloudTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const x = c.getContext("2d");
  const lobes = [[72, 122, 46], [128, 92, 60], [186, 120, 44], [128, 134, 48]];
  x.fillStyle = "#08080a";
  for (const [cx, cy, r] of lobes) { x.beginPath(); x.arc(cx, cy, r + 7, 0, Math.PI * 2); x.fill(); }
  x.fillStyle = "#ffffff";
  for (const [cx, cy, r] of lobes) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  x.strokeStyle = "#08080a";
  x.lineWidth = 6;
  x.lineCap = "round";
  x.beginPath(); x.arc(118, 100, 30, 3.5, 4.5); x.stroke();
  x.beginPath(); x.arc(176, 124, 22, 5.2, 6.1); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFx({ scene }) {
  /* Dust puffs */
  const tex = puffTexture();
  let cloud = null;       // painted the first time a drawn runner needs it
  let drawn = false;
  const puffs = [];
  for (let i = 0; i < 8; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    sprite.visible = false;
    sprite.renderOrder = 6;
    scene.add(sprite);
    puffs.push({ sprite, life: 1, size: 1 });
  }
  let nextPuff = 0;

  function strike(pos) {
    const p = puffs[nextPuff++ % puffs.length];
    p.life = 0;
    p.size = 0.42 + Math.random() * 0.22;
    p.sprite.position.set(pos.x + (Math.random() - 0.5) * 0.3, 0.22, pos.z + 0.35);
    p.sprite.material.rotation = (Math.random() - 0.5) * 0.5;
    p.sprite.visible = true;
    if (drawn) {
      // a cloud is held between redraws, so it is given its first drawing here
      p.sprite.scale.set(p.size * 0.55 * 1.33, p.size * 0.55, 1);
      p.sprite.material.opacity = 1;
    }
  }

  function setDrawn(on) {
    if (on === drawn) return;
    drawn = on;
    if (on && !cloud) cloud = cloudTexture();
    for (const p of puffs) {
      p.sprite.material.map = on ? cloud : tex;
      p.sprite.visible = false;
    }
  }

  /* Focus lines, drawn in screen space over the finished frame */
  const overlay = new THREE.Scene();
  const ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const N = 76;
  const verts = new Float32Array(N * 9);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const lines = new THREE.Mesh(geo, lineMat);
  lines.frustumCulled = false;
  overlay.add(lines);

  function redraw(cx, cy, aspect, reach) {
    const far = Math.hypot(aspect, 1) * 2.4;
    const span = Math.hypot(aspect, 1);
    for (let i = 0; i < N; i++) {
      const a = ((i + Math.random() * 0.9) / N) * Math.PI * 2;
      const r0 = (reach + Math.random() * 0.34) * span;
      const w = 0.004 + Math.pow(Math.random(), 2) * 0.02;
      const o = i * 9;
      verts[o] = cx + Math.cos(a) * r0;
      verts[o + 1] = cy + Math.sin(a) * r0;
      verts[o + 3] = cx + Math.cos(a - w) * far;
      verts[o + 4] = cy + Math.sin(a - w) * far;
      verts[o + 6] = cx + Math.cos(a + w) * far;
      verts[o + 7] = cy + Math.sin(a + w) * far;
    }
    geo.attributes.position.needsUpdate = true;
  }

  /* Arcs: forked sparks between points on the runner, and from them to the ground */
  const ARCS = 4;
  const LINKS = 9;
  const arcVerts = new Float32Array(ARCS * LINKS * 6);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute("position", new THREE.BufferAttribute(arcVerts, 3));
  const arcMat = new THREE.LineBasicMaterial({ color: 0xfff1c2, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const arcLines = new THREE.LineSegments(arcGeo, arcMat);
  arcLines.frustumCulled = false;
  arcLines.renderOrder = 7;
  arcLines.visible = false;
  scene.add(arcLines);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const here = new THREE.Vector3();
  const prev = new THREE.Vector3();

  /* The arcs are stored relative to the runner and the whole set rides along with it,
     so they stay put on the mech between redraws however fast it is moving. */
  function redrawArcs(points, count, origin) {
    for (let i = 0; i < ARCS; i++) {
      from.copy(points[Math.floor(Math.random() * count)]).sub(origin);
      to.copy(points[Math.floor(Math.random() * count)]).sub(origin);
      // every other arc earths itself on the runway just behind the runner
      if (i % 2 || to.distanceToSquared(from) < 0.01) to.set(from.x + (Math.random() - 0.5) * 1.2, 0.02, from.z + 0.3 + Math.random() * 0.9);
      const jag = 0.07 + from.distanceTo(to) * 0.13;
      prev.copy(from);
      for (let k = 1; k <= LINKS; k++) {
        here.lerpVectors(from, to, k / LINKS);
        if (k < LINKS) here.set(here.x + (Math.random() - 0.5) * jag, here.y + (Math.random() - 0.5) * jag, here.z + (Math.random() - 0.5) * jag);
        const o = (i * LINKS + k - 1) * 6;
        arcVerts[o] = prev.x; arcVerts[o + 1] = prev.y; arcVerts[o + 2] = prev.z;
        arcVerts[o + 3] = here.x; arcVerts[o + 4] = here.y; arcVerts[o + 5] = here.z;
        prev.copy(here);
      }
    }
    arcGeo.attributes.position.needsUpdate = true;
  }

  let clock = 0;
  let burst = 0;

  /* speed: 0 at rest, about 1 in a hard scroll. centre: runner position in clip space.
     belt: how fast the runway surface is passing, units per second.
     arcs: null, or { points, count, power, origin }: world positions to spark between,
     and the runner's own position.
     cartoon: true while the runner is the drawn one, which gets the cartoon dust. */
  function update(dt, { speed, centre, aspect, belt, arcs = null, cartoon = false }) {
    setDrawn(cartoon);
    clock += dt;
    const tick = clock >= TWO;
    if (tick) clock %= TWO;

    const sparking = arcs !== null && arcs.count > 1 && arcs.power > 0.02;
    arcLines.visible = sparking;
    if (sparking) {
      arcLines.position.copy(arcs.origin);
      if (tick) {
        redrawArcs(arcs.points, arcs.count, arcs.origin);
        arcMat.opacity = Math.min(1, arcs.power) * (0.45 + Math.random() * 0.55);
      }
    }

    for (const p of puffs) {
      if (!p.sprite.visible) continue;
      p.life += dt / (drawn ? 0.4 : 0.55);
      p.sprite.position.z += belt * dt * 0.14;
      if (p.life >= 1) { p.sprite.visible = false; continue; }
      if (drawn) {
        // five drawings, held on twos like the mech they follow
        if (!tick) continue;
        const step = Math.floor(p.life * 5) / 5;
        const size = p.size * (0.55 + 1.25 * step);
        p.sprite.scale.set(size * 1.33, size, 1);
        p.sprite.position.y = 0.22 + step * 0.4;
        p.sprite.material.opacity = step < 0.5 ? 1 : 1 - (step - 0.4) * 1.3;
        continue;
      }
      const q = p.life;
      const s = p.size * (0.7 + 1.6 * q);
      p.sprite.scale.set(s * 1.33, s, 1);
      p.sprite.position.y = 0.16 + q * 0.34;
      p.sprite.material.opacity = 0.85 * (1 - q) * Math.min(1, q * 8);
    }

    burst = Math.max(0, burst - dt * 1.7);
    const want = Math.min(0.8, Math.max(0, speed * 0.85 - 0.14) + burst);
    lineMat.opacity += (want - lineMat.opacity) * (1 - Math.exp(-dt * 10));
    if (lineMat.opacity < 0.012) { lineMat.opacity = 0; return; }
    ocam.left = -aspect;
    ocam.right = aspect;
    ocam.updateProjectionMatrix();
    if (tick) redraw(centre.x * aspect, centre.y, aspect, burst > 0.2 ? 0.42 : 0.6);
  }

  function launch() { burst = 0.9; }

  function render(renderer) {
    if (lineMat.opacity <= 0) return;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(overlay, ocam);
    renderer.autoClear = auto;
  }

  function setInk(hex) { lineMat.color.set(hex); }

  redraw(0, 0, 1.6, 0.6);
  return { strike, update, launch, render, setInk };
}
