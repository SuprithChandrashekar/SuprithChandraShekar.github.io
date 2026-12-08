/* Showcase mode, for showing the page to someone in person. Open it with ?showcase on the
   address. One key press takes the runner to the next piece and holds it there, and a large
   caption says what the piece is, so the person beside you never has to read a small card
   at an angle. Scrolling by hand still works, and the captions follow.

   Keys: Right, Down, Space, Enter or Page Down for the next piece. Left, Up or Page Up to go
   back. 1 to 6 jump to a sector. R or Home restarts for the next visitor. Q or End shows the
   LinkedIn code full screen. M switches the mech, S the sound, F full screen.
   A presentation clicker sends Page Down and Page Up, so it works as it is. */

import { LENGTH, STATIONS } from "./world.js";

// how far short of a piece the runner stops, in runway units, so the piece sits in frame
const LEAD = { builds: 13, numbers: 12, method: 13, route: 11 };
const NEAR = 0.0085;      // how close to a stop counts as being at it, as a share of the runway

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const at = (station, i) => Math.max(0, (STATIONS[station].first + i * STATIONS[station].gap - LEAD[station]) / LENGTH);

/* Every stop of the walk-through, in order, built from js/content.js. */
export function stops(content) {
  const list = [{ p: 0, id: "start" }];
  content.builds.forEach((b, i) => list.push({
    p: at("builds", i), id: `build-${i}`,
    kicker: `Project ${i + 1} of ${content.builds.length}. ${b.kicker}`, head: b.title, line: b.tagline
  }));
  content.numbers.forEach((n, i) => list.push({
    p: at("numbers", i), id: `number-${i}`,
    kicker: n.source, head: `${n.value}${n.unit ? ` ${n.unit}` : ""}`, line: n.label
  }));
  content.method.forEach((m, i) => list.push({
    p: at("method", i), id: `method-${i}`,
    kicker: `How I work. ${m.poles[0]} or ${m.poles[1].toLowerCase()}`, head: m.title, line: m.body
  }));
  content.route.forEach((r, i) => {
    list.push({ p: at("route", i), id: `route-${i}`, kicker: r.period, head: r.org, line: r.role, mark: r.body });
    // what was done at this stop, one press each, with the runner held where it is
    const proofs = content.proof && content.proof.at === i ? content.proof.items || [] : [];
    proofs.forEach((x, k) => list.push({
      p: at("route", i), id: `proof-${k}`,
      kicker: `${content.proof.org}. ${k + 1} of ${proofs.length}`, head: x.title, line: x.did, mark: x.result
    }));
  });
  list.push({ p: 1, id: "finish" });
  return list;
}

export function createShowcase({ content, on, reduced = false, getP, restart, jump, openCode, closeCode, codeOpen, press }) {
  const root = document.documentElement;
  const box = document.getElementById("beat");
  const hint = document.getElementById("keys");
  const list = stops(content);
  if (!on || !box) return { on: false, frame() {}, stops: list };

  root.dataset.showcase = "";
  let k = 0;              // the stop the walk-through is at
  let shown = -1;         // the stop whose caption is up, or -1
  let glide = null;       // a move in progress: { from, to, t0, ms }
  let used = false;

  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2);

  function moveTo(p) {
    const from = window.scrollY;
    const to = p * maxScroll();
    if (reduced || Math.abs(to - from) < 2) { window.scrollTo(0, to); glide = null; return; }
    // a sprint between neighbours takes about a second, a long jump a little longer
    const share = Math.abs(to - from) / maxScroll();
    glide = { from, to, t0: performance.now(), ms: 850 + Math.min(1500, share * 5200) };
  }
  // the visitor's own scrolling always wins over a move in progress
  for (const ev of ["wheel", "touchstart", "pointerdown"]) window.addEventListener(ev, () => { glide = null; }, { passive: true });

  function sync(p) {
    // after scrolling by hand: pick up the walk-through from wherever the page now is
    if (Math.abs(list[k].p - p) <= NEAR) return;
    let best = 0;
    for (let i = 0; i < list.length; i++) if (list[i].p <= p + NEAR) best = i;
    // several stops can share one place. Start from the first of them
    while (best > 0 && list[best - 1].p === list[best].p) best--;
    k = best;
  }
  function go(step) {
    const p = getP();
    if (!glide) sync(p);
    // going back from between two stops returns to the one just passed
    if (step < 0 && !glide && p - list[k].p > NEAR) { moveTo(list[k].p); return; }
    k = Math.min(list.length - 1, Math.max(0, k + step));
    moveTo(list[k].p);
  }
  function goSector(i) {
    const s = content.sectors[i];
    if (!s) return;
    glide = null;
    jump(s);
  }

  function caption(i) {
    if (i === shown) return;
    shown = i;
    const s = i >= 0 ? list[i] : null;
    if (!s || !s.head) { box.classList.remove("show"); return; }
    box.innerHTML = `<small>${esc(s.kicker || "")}</small><strong>${esc(s.head)}</strong><span>${esc(s.line || "")}</span>${s.mark ? `<em>${esc(s.mark)}</em>` : ""}`;
    box.classList.add("show");
  }

  /* Called every frame with the runner's place on the runway. */
  function frame(p) {
    if (glide) {
      const x = Math.min(1, (performance.now() - glide.t0) / glide.ms);
      window.scrollTo(0, glide.from + (glide.to - glide.from) * ease(x));
      if (x >= 1) glide = null;
    }
    // the caption for the stop the walk-through is at, or for the nearest one when scrolling by hand
    let want = -1;
    if (Math.abs(list[k].p - p) <= NEAR) want = k;
    else if (!glide) {
      let gap = NEAR;
      list.forEach((s, i) => { const d = Math.abs(s.p - p); if (d < gap) { gap = d; want = i; } });
    }
    caption(want);
  }

  const typing = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
  const onControl = (el) => el && (el.tagName === "BUTTON" || el.tagName === "A" || el.tagName === "SUMMARY");
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (codeOpen()) {
      // with the code up, any of the walk-through keys puts it away
      if (["q", "End", "Escape", " ", "Enter", "ArrowRight", "ArrowLeft", "PageDown", "PageUp"].includes(key)) { e.preventDefault(); closeCode(); }
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    // Space and Enter belong to a button or link that has the focus
    if ((key === " " || key === "Enter") && onControl(e.target)) return;
    let did = true;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(key)) go(1);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(key)) go(-1);
    else if (key === "r" || key === "Home") { glide = null; k = 0; restart(); }
    else if (key === "q" || key === "End") openCode();
    else if (key >= "1" && key <= "6") goSector(Number(key) - 1);
    else if (key === "m") press("mech");
    else if (key === "s") press("sound");
    else if (key === "f") {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    } else did = false;
    if (did) {
      e.preventDefault();
      if (!used) { used = true; if (hint) hint.classList.add("gone"); }
    }
  });

  if (hint) hint.hidden = false;

  /* Keep the screen awake while the page is being shown, where the browser allows it. */
  let lock = null;
  const awake = async () => {
    try { if (navigator.wakeLock && document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen"); } catch (e) { lock = null; }
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !lock) awake(); else lock = null; });
  awake();

  /* Put the pointer away after three still seconds. */
  let idle = 0;
  const wake = () => {
    delete root.dataset.idle;
    clearTimeout(idle);
    idle = setTimeout(() => { root.dataset.idle = ""; }, 3000);
  };
  window.addEventListener("pointermove", wake, { passive: true });
  wake();

  return { on: true, frame, stops: list, go, get at() { return k; }, get moving() { return Boolean(glide); } };
}
