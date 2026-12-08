/* The mixer: a panel for whoever is setting the site up, opened with ?mix on the address.
   It plays each sound by itself and sets the four levels, then gives the block to paste
   into js/content.js. Visitors never see it. */

import { SOUND_DEFAULTS } from "./audio.js";

const PADS = [
  ["light", "Start light"], ["launch", "Launch"], ["step", "Footstep"], ["gate", "Sector line"],
  ["blades", "Blades"], ["finish", "Finish"], ["click", "Click"], ["open", "Open INFO"],
  ["restart", "Restart"], ["ok", "Done"], ["error", "Problem"], ["swap", "New model"]
];
const LEVELS = [["volume", "Volume"], ["effects", "Effects"], ["engine", "Engine"], ["music", "Music"]];

export function settingsText(levels) {
  return `  sound: { ${LEVELS.map(([key]) => `${key}: ${Math.round(levels[key] * 100) / 100}`).join(", ")} },`;
}

export function createMixPanel({ audio }) {
  const el = document.createElement("aside");
  el.className = "fit mix";
  el.id = "mix";
  el.setAttribute("aria-label", "Sound mixer");
  el.innerHTML = `
    <div class="fit-bar"><span>Sound</span><button type="button" data-act="close">Close</button></div>
    <div class="fit-body">
      <p class="fit-note" id="mix-note" role="status"></p>
      ${LEVELS.map(([key, label]) => `
      <div class="fit-row"><label for="mix-${key}">${label}</label>
        <input type="range" id="mix-${key}" min="0" max="1.5" step="0.05" />
        <output id="mix-${key}-out" for="mix-${key}"></output></div>`).join("")}
      <span class="fit-code-label">Play one</span>
      <div class="mix-pads">${PADS.map(([key, label]) => `<button type="button" data-play="${key}">${label}</button>`).join("")}</div>
      <div class="fit-row fit-actions">
        <button type="button" data-act="copy">Copy settings</button>
        <button type="button" data-act="reset">Reset</button></div>
      <label class="fit-code-label" for="mix-code">Settings for js/content.js</label>
      <textarea id="mix-code" readonly rows="2" spellcheck="false"></textarea>
    </div>`;
  document.body.append(el);
  const $ = (id) => el.querySelector("#" + id);
  const say = (text) => { $("mix-note").textContent = text; };

  const paint = () => {
    const lv = audio.levels;
    for (const [key] of LEVELS) {
      $(`mix-${key}`).value = lv[key];
      $(`mix-${key}-out`).textContent = lv[key].toFixed(2);
    }
    $("mix-code").value = settingsText(lv);
  };
  paint();
  say(audio.supported
    ? "Press a sound to hear it by itself. The sliders change the mix as it plays. Copy the settings to keep them."
    : "This browser cannot make sound here.");

  for (const [key] of LEVELS) {
    $(`mix-${key}`).addEventListener("input", (e) => {
      audio.setLevels({ [key]: parseFloat(e.target.value) });
      paint();
    });
  }

  let gate = 0;
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.act === "close") el.hidden = true;
    else if (b.dataset.act === "reset") {
      audio.setLevels({ ...SOUND_DEFAULTS });
      paint();
    } else if (b.dataset.act === "copy") {
      const field = $("mix-code");
      try {
        await navigator.clipboard.writeText(field.value);
        say("Copied. Paste it over the sound line in js/content.js.");
      } catch {
        field.select();
        say("Select the settings and copy them by hand.");
      }
    } else if (b.dataset.play) {
      // a press is the visitor's say-so that browsers wait for before sound may start
      if (!(await audio.setOn(true))) {
        say("The browser would not start sound.");
        return;
      }
      const kind = b.dataset.play;
      if (kind === "light") audio.light(2);
      else if (kind === "launch") audio.launch();
      else if (kind === "step") audio.step(gate % 2 ? "L" : "R", 0.6);
      else if (kind === "gate") audio.gate(gate % 6);
      else if (kind === "blades") audio.blades(true);
      else if (kind === "finish") audio.finish();
      else audio.ui(kind);
      gate++;
    }
  });
  return { el };
}
