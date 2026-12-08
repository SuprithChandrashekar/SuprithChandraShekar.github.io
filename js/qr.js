/* The code at the finish: a QR code a phone can scan to open the LinkedIn profile.
   It is drawn in the page's own language. The squares are halftone dots, the three corner
   marks are brake discs that turn, and a wave of the page colour rolls through the dots.
   Everything that moves stays as dark as the dot it replaces, so every frame scans.
   The text it carries comes from `connect` in js/content.js. */

import qrcode from "../vendor/qr.min.js";

const QUIET = 4;          // clear modules around the code, as the standard asks
const BADGE = 9;          // modules cleared in the middle for the initials
const INK = [10, 10, 12];
const INK_CSS = `rgb(${INK.join(",")})`;

/* The grid of dark and light modules for a piece of text, at the highest error correction,
   so the code still reads with the initials covering its middle. */
export function modules(text) {
  const q = qrcode(0, "H");
  q.addData(String(text), "Byte");
  q.make();
  const n = q.getModuleCount();
  return { n, dark: (r, c) => q.isDark(r, c) };
}

const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const rgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return [179, 20, 29];
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
/* The wave takes the page colour, darkened until a scanner reads it as ink. */
export function inkOf(hex) {
  let c = rgb(hex);
  let guard = 0;
  while (lum(c) > 0.12 && guard++ < 40) c = c.map((v) => Math.round(v * 0.9));
  return c;
}
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
const backOut = (x) => { const k = 1.70158; const t = Math.min(1, Math.max(0, x)) - 1; return 1 + (k + 1) * t * t * t + k * t * t; };

/* One drawn code. draw(seconds) paints a frame. play() and stop() run it. */
export function createCode({ text, mark = "", accent = "#b3141d", still = false, corner = 0.12, dot = 0.45 }) {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d");
  const { n, dark } = modules(text);
  const span = n + QUIET * 2;
  let tint = inkOf(accent);
  const TINT = () => `rgb(${tint.join(",")})`;
  let born = 0;
  let raf = 0;
  let playing = false;

  const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // versions 2 to 6 carry one alignment mark, seven modules in from the far corner
  const ali = n >= 25 && n <= 41 ? n - 7 : -1;
  const inAli = (r, c) => ali > 0 && Math.abs(r - ali) <= 2 && Math.abs(c - ali) <= 2;
  const b0 = Math.floor((n - BADGE) / 2);
  const inBadge = (r, c) => Boolean(mark) && r >= b0 && r < b0 + BADGE && c >= b0 && c < b0 + BADGE;

  const dots = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!dark(r, c) || inFinder(r, c) || inAli(r, c) || inBadge(r, c)) continue;
      const far = Math.hypot(r - n / 2, c - n / 2) / (n * 0.71);
      dots.push({ r, c, lane: (r + c) / (2 * n), far });
    }
  }

  function size(px) {
    const want = Math.max(96, Math.round(px));
    if (canvas.width !== want) { canvas.width = want; canvas.height = want; }
  }

  // a square with its corners eased. radius 0 is a plain square, half the side is a circle
  function block(cx, cy, half, rad) {
    const r = Math.min(rad, half);
    g.moveTo(cx - half + r, cy - half);
    g.arcTo(cx + half, cy - half, cx + half, cy + half, r);
    g.arcTo(cx + half, cy + half, cx - half, cy + half, r);
    g.arcTo(cx - half, cy + half, cx - half, cy - half, r);
    g.arcTo(cx - half, cy - half, cx + half, cy - half, r);
    g.closePath();
  }

  // Every motion below comes back to where it began after four seconds, so a recording loops.
  function disc(u, cx, cy, t) {
    /* A corner mark with a brake disc in it. Strict scanners need the mark's square ring
       and square middle, so those stay. The disc is drawn inside them in the wave's colour,
       which is as dark as the ink: slots travelling round the ring, a rotor on the hub and
       a caliper that orbits it. A scanner sees plain squares. A person sees a wheel. */
    const ring = () => { block(cx, cy, 3.5 * u, corner * 3.5 * u * 0.6); block(cx, cy, 2.5 * u, corner * 2.5 * u * 0.6); };
    g.fillStyle = INK_CSS;
    g.beginPath();
    ring();
    g.fill("evenodd");
    g.beginPath();
    block(cx, cy, 1.5 * u, corner * 1.5 * u * 0.6);
    g.fill();

    g.save();
    g.beginPath();
    ring();
    g.clip("evenodd");
    g.strokeStyle = TINT();
    g.lineWidth = 0.24 * u;
    g.lineCap = "butt";
    for (let i = 0; i < 12; i++) {
      const a = t * (Math.PI / 8) + (i * Math.PI) / 6;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 2.2 * u, cy + Math.sin(a) * 2.2 * u);
      g.lineTo(cx + Math.cos(a + 0.2) * 5.2 * u, cy + Math.sin(a + 0.2) * 5.2 * u);
      g.stroke();
    }
    g.restore();

    g.save();
    g.beginPath();
    block(cx, cy, 1.5 * u, corner * 1.5 * u * 0.6);
    g.clip();
    g.strokeStyle = TINT();
    g.lineWidth = 0.16 * u;
    g.beginPath();
    g.arc(cx, cy, 1.12 * u, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 0.34 * u, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 0.46 * u;
    g.beginPath();
    g.arc(cx, cy, 1.12 * u, -t * (Math.PI / 2), -t * (Math.PI / 2) + 1.2);
    g.stroke();
    g.restore();
  }

  function draw(t = 0) {
    const w = canvas.width;
    const u = w / span;
    const age = still ? 9 : t - born;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, w);

    for (const d of dots) {
      // the wave: a band that crosses the code corner to corner every four seconds
      let bump = 0;
      if (!still) {
        const s = (((t / 4 - d.lane) % 1) + 1) % 1;
        bump = Math.exp(-(((s - 0.5) / 0.085) ** 2));
      }
      const grow = backOut((age - d.far * 0.55) / 0.4);
      if (grow <= 0) continue;
      const rad = u * (dot + 0.065 * bump) * grow;
      g.fillStyle = mix(INK, tint, bump);
      g.beginPath();
      g.arc((d.c + QUIET + 0.5) * u, (d.r + QUIET + 0.5) * u, rad, 0, Math.PI * 2);
      g.fill();
    }

    const turn = still ? 0.4 : t;
    disc(u, (QUIET + 3.5) * u, (QUIET + 3.5) * u, turn);
    disc(u, (QUIET + n - 3.5) * u, (QUIET + 3.5) * u, -turn);
    disc(u, (QUIET + 3.5) * u, (QUIET + n - 3.5) * u, -turn);

    if (ali > 0) {
      const ax = (QUIET + ali + 0.5) * u;
      g.fillStyle = INK_CSS;
      g.beginPath();
      block(ax, ax, 2.5 * u, corner * 2.5 * u * 0.6);
      block(ax, ax, 1.5 * u, corner * 1.5 * u * 0.6);
      g.fill("evenodd");
      g.beginPath();
      g.arc(ax, ax, 0.5 * u, 0, Math.PI * 2);
      g.fill();
    }

    if (mark) {
      const x = (QUIET + b0 + 1) * u;
      const s = (BADGE - 2) * u;
      g.fillStyle = INK_CSS;
      g.fillRect(x, x, s, s);
      g.fillStyle = mix(INK, tint, 1);
      g.fillRect(x, x + s - 0.7 * u, s, 0.7 * u);
      g.fillStyle = "#ffffff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      let px = 2.9 * u;
      g.font = `900 ${px}px "Archivo Expanded", "Arial Black", sans-serif`;
      const wide = g.measureText(mark).width;
      if (wide > s * 0.84) { px *= (s * 0.84) / wide; g.font = `900 ${px}px "Archivo Expanded", "Arial Black", sans-serif`; }
      g.fillText(mark, x + s / 2, x + (s - 0.7 * u) / 2 + px * 0.04);
    }
  }

  function loop(ms) {
    if (!playing) return;
    draw(ms / 1000);
    raf = requestAnimationFrame(loop);
  }
  function play() {
    if (still) { draw(0); return; }
    if (playing) return;
    playing = true;
    born = performance.now() / 1000;
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(raf);
  }

  size(320);
  return {
    canvas, size, draw, play, stop, count: n,
    setAccent(hex) { tint = inkOf(hex); if (!playing) draw(0); },
    // for tests and exports: a frame at a chosen time, as though the code had long been up
    frame(t) { const keep = born; born = -9; draw(t); born = keep; }
  };
}

/* The small code beside the finish block, and the full-screen one it opens. */
export function createCodePanel({ content, accent, still = false, big = false }) {
  const c = content.connect;
  const panel = document.getElementById("code");
  const sheet = document.getElementById("code-sheet");
  if (!c || !c.href || !panel || !sheet) return { show() {}, open() {}, setAccent() {}, ready: false };

  const shown = String(c.href).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const small = createCode({ text: c.href, mark: c.mark || "", accent, still });
  const large = createCode({ text: c.href, mark: c.mark || "", accent, still });
  const face = document.getElementById("code-open");
  face.appendChild(small.canvas);
  document.getElementById("code-big").appendChild(large.canvas);
  for (const id of ["code-label", "code-label-big"]) document.getElementById(id).textContent = c.label || "Connect";
  for (const id of ["code-url", "code-url-big"]) document.getElementById(id).textContent = shown;
  small.canvas.setAttribute("aria-hidden", "true");
  large.canvas.setAttribute("role", "img");
  large.canvas.setAttribute("aria-label", `QR code for ${shown}`);
  if (big) panel.classList.add("big");

  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    small.size(face.clientWidth * dpr || 320);
    const edge = Math.min(window.innerWidth, window.innerHeight) * 0.62;
    large.size(Math.min(edge, 720) * dpr);
    if (still) { small.draw(0); large.draw(0); }
  };

  let up = false;
  function show(want) {
    if (want === up) return;
    up = want;
    panel.classList.toggle("show", want);
    face.tabIndex = want ? 0 : -1;
    if (want) { fit(); small.play(); } else small.stop();
  }
  function open() {
    if (sheet.open) return;
    sheet.showModal();
    fit();
    large.play();
  }
  function close() {
    if (sheet.open) sheet.close();
  }
  sheet.addEventListener("close", () => large.stop());
  sheet.addEventListener("click", (e) => { if (e.target === sheet) close(); });
  document.getElementById("code-close").addEventListener("click", close);
  face.addEventListener("click", open);
  window.addEventListener("resize", () => { if (up || sheet.open) fit(); });
  panel.hidden = false;
  face.tabIndex = -1;

  return {
    show, open, close, ready: true, small, large,
    toggle() { if (sheet.open) close(); else open(); },
    get isOpen() { return sheet.open; },
    setAccent(hex) { small.setAccent(hex); large.setAccent(hex); }
  };
}
