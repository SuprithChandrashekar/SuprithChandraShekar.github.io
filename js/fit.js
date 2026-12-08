/* Trying a model in the browser: drop a file on the page or pick one, adjust how it sits,
   copy the settings.

   Nothing here is saved. To keep a model, put its file in assets/models/ and paste the
   copied settings into the runner block of js/content.js. */

import { MODEL_TYPES, extOf } from "./model.js";

const EXTRA = new URL("../vendor/model-loaders.min.js", import.meta.url).href;
const TILTS = [0, -90, 90, 180];
const mb = (bytes) => (bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1048576 < 10 ? (bytes / 1048576).toFixed(1) : Math.round(bytes / 1048576)) + " MB");
const round = (n, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/* ---------- dropped files ---------- */

/* Every file in a drop, including the contents of dropped folders. */
async function gather(data) {
  const files = [];
  const folders = [];
  // files and folders have to be claimed while the drop event is still running
  for (const item of data.items ? [...data.items] : []) {
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
    if (entry && entry.isDirectory) folders.push(entry);
    else {
      const f = item.getAsFile();
      if (f) files.push(f);
    }
  }
  if (!data.items) files.push(...data.files);

  const walk = async (dir) => {
    const reader = dir.createReader();
    for (;;) {
      const batch = await new Promise((done, fail) => reader.readEntries(done, fail));
      if (batch.length === 0) break;
      for (const entry of batch) {
        if (entry.isDirectory) await walk(entry);
        else files.push(await new Promise((done, fail) => entry.file(done, fail)));
      }
    }
  };
  for (const folder of folders) await walk(folder);
  return files;
}

/* Sort a handful of files into the model and everything that came with it. A single zip is
   unpacked first. Returns { main, all }, or null if there is no model among them. */
async function modelSet(list) {
  let files = [...list];
  if (files.length === 1 && extOf(files[0].name) === "zip") {
    const { unzipSync } = await import(EXTRA);
    const packed = unzipSync(new Uint8Array(await files[0].arrayBuffer()));
    files = [];
    for (const [path, bytes] of Object.entries(packed)) {
      const name = path.split("/").pop();
      if (!name || name.startsWith(".") || path.startsWith("__MACOSX/")) continue;
      files.push(new File([bytes], name));
    }
  }
  let main = null;
  for (const type of MODEL_TYPES) {
    const found = files.filter((f) => extOf(f.name) === type).sort((a, b) => b.size - a.size);
    if (found.length) { main = found[0]; break; }
  }
  if (!main) return null;
  const all = new Map();
  for (const f of files) all.set(f.name.toLowerCase(), f);
  return { main, all };
}

/* Listen for files dropped anywhere on the page. onModel gets { main, all }.
   onProblem gets a sentence to show when the drop holds no model. */
export function watchDrops({ onModel, onProblem }) {
  const html = document.documentElement;
  const veil = document.createElement("div");
  veil.className = "drop-veil";
  veil.setAttribute("aria-hidden", "true");
  veil.innerHTML = "<p>Drop it to run it</p>";
  document.body.append(veil);

  const carriesFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  let depth = 0;
  window.addEventListener("dragenter", (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    depth++;
    html.classList.add("dropping");
  });
  window.addEventListener("dragover", (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  window.addEventListener("dragleave", (e) => {
    if (!carriesFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) html.classList.remove("dropping");
  });
  window.addEventListener("drop", async (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    depth = 0;
    html.classList.remove("dropping");
    try {
      const set = await modelSet(await gather(e.dataTransfer));
      if (set) onModel(set);
      else onProblem(`No model in that drop. Use ${MODEL_TYPES.map((t) => "." + t).join(", ")}, or a zip or folder that holds one.`);
    } catch (err) {
      onProblem("That drop could not be read.");
      console.error(err);
    }
  });
}

/* ---------- the panel ---------- */

/* The settings as they should be pasted into js/content.js. */
export function settingsText(c) {
  const text = (value) => (value === null || value === false ? String(value) : JSON.stringify(value));
  return [
    "  runner: {",
    `    model: ${text(c.model)},`,
    `    yaw: ${round(c.yaw)},`,
    `    tilt: ${round(c.tilt)},`,
    `    height: ${round(c.height)},`,
    `    lift: ${round(c.lift)},`,
    `    clip: ${text(c.clip)},`,
    `    idle: ${text(c.idle)},`,
    `    speed: ${round(c.speed)},`,
    `    inPlace: ${c.inPlace ? "true" : "false"},`,
    `    stride: ${c.stride === false ? "false" : "true"},`,
    `    credit: ${text(c.credit || "")}`,
    "  },"
  ].join("\n");
}

/* onModel gets { main, all } when files are picked with the Open button.
   onApex is called when the built-in mech is asked for. */
export function createFitPanel({ onModel, onApex }) {
  const panel = document.createElement("aside");
  panel.className = "fit";
  panel.id = "fit";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Model");
  panel.innerHTML = `
    <div class="fit-bar"><span>Model</span><button type="button" data-act="close">Close</button></div>
    <div class="fit-body">
      <p class="fit-name" id="fit-name"></p>
      <p class="fit-meta" id="fit-meta"></p>
      <div class="fit-row fit-open">
        <button type="button" data-act="open">Open a model file</button>
        <input type="file" id="fit-file" multiple hidden
          accept="${MODEL_TYPES.map((t) => "." + t).join(",")},.zip,.bin,.mtl,.png,.jpg,.jpeg,.webp" /></div>
      <div class="fit-tools" id="fit-tools">
        <div class="fit-row"><span>Facing</span>
          <button type="button" data-act="turn">Turn 90°</button>
          <button type="button" data-act="tilt">Stand up</button></div>
        <div class="fit-row"><span>Size</span>
          <button type="button" data-act="smaller" aria-label="Smaller">−</button>
          <output id="fit-size"></output>
          <button type="button" data-act="bigger" aria-label="Bigger">+</button></div>
        <div class="fit-row"><span>Lift</span>
          <button type="button" data-act="lower" aria-label="Lower">−</button>
          <output id="fit-lift"></output>
          <button type="button" data-act="higher" aria-label="Higher">+</button></div>
        <div class="fit-row" id="fit-pace-row"><span>Pace</span>
          <button type="button" data-act="slower" aria-label="Slower">−</button>
          <output id="fit-pace"></output>
          <button type="button" data-act="faster" aria-label="Faster">+</button></div>
        <div class="fit-row" id="fit-clip-row"><label for="fit-clip">Run</label><select id="fit-clip"></select></div>
        <div class="fit-row" id="fit-idle-row"><label for="fit-idle">Stance</label><select id="fit-idle"></select></div>
        <label class="fit-check" id="fit-plant-row"><input type="checkbox" id="fit-plant" /> Run on the spot</label>
        <label class="fit-check" id="fit-stride-row"><input type="checkbox" id="fit-stride" /> Run from its skeleton</label>
        <label class="fit-code-label" for="fit-code">Settings for js/content.js</label>
        <textarea id="fit-code" readonly rows="13" spellcheck="false"></textarea>
        <div class="fit-row fit-actions">
          <button type="button" data-act="copy">Copy settings</button>
          <button type="button" data-act="apex">Use the mech</button></div>
      </div>
      <p class="fit-note" id="fit-note" role="status"></p>
    </div>`;
  document.body.append(panel);
  const $ = (id) => panel.querySelector("#" + id);
  let runner = null;

  const say = (text) => { $("fit-note").textContent = text; };

  function options(select, names, current, extra) {
    select.innerHTML = "";
    for (const [value, label] of [...extra, ...names.map((n) => [n, n])]) {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = label;
      select.append(o);
    }
    select.value = current;
  }

  function paint() {
    const i = runner && runner.info;
    if (!i) return;
    const c = i.settings;
    $("fit-name").textContent = i.name;
    const moves = i.mode === "clips" ? `${i.clips.length} ${i.clips.length === 1 ? "clip" : "clips"}` : i.rigged ? "a skeleton, no animation" : "no animation";
    $("fit-meta").textContent = `${i.triangles.toLocaleString("en-US")} triangles, ${mb(i.bytes)}, ${moves}`;
    $("fit-size").textContent = round(c.height).toFixed(2);
    $("fit-lift").textContent = round(c.lift).toFixed(2);
    $("fit-pace").textContent = round(c.speed, 1).toFixed(1);
    const clips = i.mode === "clips";
    $("fit-pace-row").hidden = !clips;
    $("fit-clip-row").hidden = !clips || i.clips.length < 2;
    $("fit-idle-row").hidden = !clips || i.clips.length < 2;
    $("fit-plant-row").hidden = !clips;
    $("fit-stride-row").hidden = !i.rigged;
    $("fit-stride").checked = c.stride !== false;
    if (clips) {
      options($("fit-clip"), i.clips, i.clip, []);
      options($("fit-idle"), i.clips.filter((n) => n !== i.clip), i.idle || "", [["", "None"]]);
      $("fit-plant").checked = c.inPlace;
    }
    $("fit-code").value = settingsText({ ...c, clip: clips ? i.clip : null, idle: clips ? i.idle || false : null });
  }

  /* What a first look at the file is worth saying. */
  function advice(i) {
    const lines = [i.dropped
      ? "This is a preview. To keep it, put the file in assets/models/ and paste the settings into js/content.js."
      : "To make this the runner for every visitor, paste the settings into js/content.js."];
    if (i.mode === "stride") lines.push("The file has no animation, so the page is running its skeleton for it. If a limb bends the wrong way, untick Run from its skeleton and it will glide.");
    if (i.mode === "glide") lines.push("The file has no animation, so it glides. Give it a run clip and it will run. Mixamo adds one to any humanoid.");
    if (i.bytes > 15 * 1048576) lines.push(`${mb(i.bytes)} is heavy for a web page. Under 10 MB loads quickly.`);
    if (i.triangles > 500000) lines.push(`${i.triangles.toLocaleString("en-US")} triangles may stutter on a phone.`);
    return lines.join(" ");
  }

  const change = (patch) => {
    try {
      runner.apply(patch);
      paint();
    } catch (err) {
      say(err.message);
    }
  };

  panel.addEventListener("click", async (e) => {
    const act = e.target.closest("button")?.dataset.act;
    if (!act) return;
    if (act === "close") { panel.hidden = true; return; }
    if (act === "apex") { onApex(); return; }
    if (act === "open") { $("fit-file").click(); return; }
    const c = runner && runner.info ? runner.info.settings : null;
    if (!c) return;
    if (act === "turn") change({ yaw: (c.yaw + 90) % 360 });
    if (act === "tilt") change({ tilt: TILTS[(TILTS.indexOf(c.tilt) + 1) % TILTS.length] });
    if (act === "bigger") change({ height: Math.min(12, round(c.height * 1.1)) });
    if (act === "smaller") change({ height: Math.max(0.2, round(c.height / 1.1)) });
    if (act === "higher") change({ lift: round(c.lift + 0.05) });
    if (act === "lower") change({ lift: round(c.lift - 0.05) });
    if (act === "faster") change({ speed: Math.min(4, round(c.speed + 0.1, 1)) });
    if (act === "slower") change({ speed: Math.max(0.1, round(c.speed - 0.1, 1)) });
    if (act === "copy") {
      const code = $("fit-code");
      try {
        await navigator.clipboard.writeText(code.value);
        say("Copied. Paste it over the runner block in js/content.js.");
      } catch {
        code.focus();
        code.select();
        say("Select all is done for you. Press copy, then paste it over the runner block in js/content.js.");
      }
    }
  });
  $("fit-file").addEventListener("change", async (e) => {
    const picked = [...e.target.files];
    e.target.value = "";
    if (picked.length === 0) return;
    try {
      const set = await modelSet(picked);
      if (set) onModel(set);
      else say(`No model among those files. Use ${MODEL_TYPES.map((t) => "." + t).join(", ")} or a zip. A .gltf needs its .bin and textures picked with it.`);
    } catch (err) {
      say("Those files could not be read.");
      console.error(err);
    }
  });
  $("fit-clip").addEventListener("change", (e) => change({ clip: e.target.value }));
  $("fit-idle").addEventListener("change", (e) => change({ idle: e.target.value || false }));
  $("fit-plant").addEventListener("change", (e) => change({ inPlace: e.target.checked }));
  $("fit-stride").addEventListener("change", (e) => change({ stride: e.target.checked }));

  return {
    /* Show the panel for a model that has finished loading. */
    show(next) {
      runner = next;
      $("fit-tools").hidden = false;
      panel.hidden = false;
      paint();
      say(advice(next.info));
    },
    /* Show the panel with no model in it, only a line of text. */
    tell(name, text) {
      runner = null;
      $("fit-name").textContent = name;
      $("fit-meta").textContent = "";
      $("fit-tools").hidden = true;
      panel.hidden = false;
      say(text);
    },
    /* Add a line of text without changing what the panel is showing. */
    note(text) {
      if (panel.hidden && !runner) {
        $("fit-name").textContent = "Model";
        $("fit-meta").textContent = "";
        $("fit-tools").hidden = true;
      }
      panel.hidden = false;
      say(text);
    }
  };
}
