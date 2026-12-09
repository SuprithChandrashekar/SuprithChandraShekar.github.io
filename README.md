# suprithchandrashekar.github.io

A 3D scroll run through my work. A black and gold sprinter mech runs a 540 m runway and the page content sits along it: card stacks for builds, HUD gates for numbers, metal dials for method, glass panels for the career route. The dust in the air gathers into the last line at the finish.

Plain static files. Three.js loaded as a native ES module through an import map. No build step.

## Run it locally

ES modules do not load from `file://`, so serve the folder:

```sh
py -m http.server 8080        # Windows
python3 -m http.server 8080   # macOS, Linux
```

Then open http://localhost:8080.

## Change the words

Every word on the site is in `js/content.js`: hero title, tagline, the six builds, the numbers, the four dials, the route and the finale line. The 3D cards, the INFO sheet and the finale letters are all drawn from that file, so one edit updates all three.

Two things to know when editing:

- `sectors[].at` is the scroll position (0 to 1) a nav button jumps to. `from` is where that sector starts lighting up in the bar.
- `method[].set` is where each dial stops, 0 to 1 between its two poles.

## Files

```
index.html              page shell, navbar, INFO dialog, import map
css/site.css            all styling
js/content.js           all copy and data
js/main.js              boot, scroll, render loop
js/showcase.js          showcase mode: the stops, the big captions and the keys
js/qr.js                the animated code at the finish
js/mech-classic.js      the first mech: built in code, drawn flat with an ink line, an eight-drawing sprint
js/mech.js              the new mech, Apex: loads its model, paints it, runs the sprint cycle
js/model.js             any other runner: loads a model file, fits it, lights it, animates it
js/fit.js               the model panel, and files dropped on the page
js/studio.js            the baked studio lighting and finish both runners share
js/audio.js             every sound, made in the browser, and the SOUND switch
js/mix.js               the sound mixer
js/fx.js                focus lines, dust puffs and arcs
js/world.js             runway, dust, finale letters, the four stations
js/rig.js               camera path, keyed to scroll position
js/textures.js          canvas painters for cards, HUD plates, dial plates, glass
js/halftone.js          halftone type sampler, hero title painter
js/ui.js                navbar, start lights, INFO sheet, colour picker, telemetry
vendor/                 three.js r187 and its loaders, minified ES modules, and the Draco and Basis decoders
assets/mech/apex.glb    the mech's model, compressed
assets/models/          models to use as the runner. dummy.glb is a sample
tools/blender/          the Blender scripts that build the mech and the sample
fonts/                  Archivo in three widths (SIL OFL 1.1)
projects/, assets/      the existing case-study pages, unchanged
```

## Two mechs and a switch

Two mechs come with the site. `classic` is the first one, off-white with orange shoulders and drawn like a frame of manga. `apex` is the black and gold one built in Blender.

- `runner.model` in `js/content.js` names the one visitors meet. It ships as `classic`.
- NEW MECH in the bottom bar switches to the other one and back. The button is white while the new mech is running.
- A visitor's choice is kept in their browser for their next visit.
- A link can ask for one: end it in `?mech=apex` or `?mech=classic`. That wins over a kept choice.
- The new mech is a file of about 1 MB and is only fetched when someone asks for it. If it cannot be loaded, the first mech runs.

## Run your own model

The runner is a slot. One of the two mechs fills it by default. Any model file can take its place.

Try one first. Nothing is saved by this.

1. Open the page with `?fit` on the address. A panel opens on the left.
2. Drop a model file anywhere on the page, or press Open a model file. A zip or a whole folder works too.
3. Use the panel to turn it, resize it, lift it and pick its clips.
4. Press Copy settings.

Then keep it.

1. Put the file, and anything it came with, in `assets/models/`.
2. Paste the copied settings over the `runner` block in `js/content.js`. Check that `model` points at your file.
3. Commit and push.

There is a sample to look at: open the page with `?model=assets/models/dummy.glb&fit`.

### What it reads

| File | Notes |
|---|---|
| `.glb`, `.gltf` | Draco and meshopt compression and KTX2 textures are read. A `.gltf` needs its `.bin` and textures beside it. |
| `.fbx` | Mixamo downloads work as they come. FBX from before 2011 is too old. |
| `.obj` | With its `.mtl` if there is one, wherever the `.mtl` sits. No animation. |
| `.vrm` | Read as the `.glb` it is, and its own list of bones is used. Toon shading and expressions are not applied. |
| `.dae` | Collada, with skeleton and animation. |
| `.stl`, `.ply` | One bare shape, so it glides. A `.ply` of loose points is shown as points. |

Not read: `.blend`, `.usdz`, `.3ds` and the rest. Drop one and the panel says so. Open it in Blender and export glTF 2.0.

A plain `.glb` needs nothing extra. The readers for the other formats are fetched only when a model needs them.

### What a drop is allowed to do

- A dropped model is read in the browser. Nothing is uploaded, and nothing it refers to is fetched from another site.
- Drop a folder or a zip and the folders inside are kept, so two textures with the same name in different folders stay apart.
- If the model needs a file that was not dropped, the panel names it. A missing texture leaves that surface plain. A missing `.bin` stops the load.
- A zip may be up to 400 MB and unpack to 800 MB. Only model files, textures and buffers are unpacked. A dropped folder may hold 4,000 files.
- A load that has not finished after a minute is given up on, with two seconds more for each megabyte of a dropped file.
- A file that cannot be used never breaks the page. The panel says why in plain words and the mech runs.

### How it moves

- A figure is turned to face down the runway by reading where its left and right bones sit, so a file that faces backwards or sideways still runs forwards. `yaw` turns it further.
- A file with animation plays one clip as the run and another as the stance on the start blocks. It looks for clips named run, sprint or jog, then walk, then move, then takes the first that is not plainly something else. Pick others in the panel.
- `inPlace` cancels any forward travel baked into the clip, so the figure runs on the spot and the page moves it.
- A humanoid skeleton with no animation is run from its bones with the mech's own gait. Mixamo, Unreal, Rigify, VRoid, Biped and DAZ bone names are understood, and a VRM avatar is read whatever its bones are called. If a limb bends the wrong way, set `stride: false`.
- With "reduce motion" on, a model holds still until the page is scrolled, as the mech does.
- Anything else glides: a car, a ship, a statue.
- For a real run on a humanoid, Mixamo is the quick route. Upload the character, pick a run, tick In Place, download FBX.

### Before you publish one

- The site is public. Use models you made, or whose licence allows it. Many free downloads are CC BY and ask for a credit. Put it in `credit` and it shows at the foot of INFO.
- Keep the file under about 10 MB. GitHub refuses anything over 100 MB. This shrinks most models a great deal:

  ```sh
  npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --simplify false
  ```

- A loaded model gets the studio lighting, the dust and the focus lines. The blades, exhaust and arcs belong to the mech.
- If the file named in `js/content.js` cannot be loaded, the mech runs in its place and the reason is in the browser console.

## Sound

The page is silent until a visitor presses SOUND in the bottom bar. No audio is loaded or started before that. Sound stops when the tab is hidden and is off again on the next visit.

Every sound is made in the browser from oscillators and noise, in `js/audio.js`. There are no audio files.

- Start lights beep over a rising build-up, and the launch is a hit with a rush of air.
- Footsteps follow the runner's feet. The engine and the air follow the scroll speed, and drop away when the page is left alone.
- Crossing into a sector rings a chime that climbs sector by sector. The finish is a chord.
- Buttons, INFO and RESTART have small sounds of their own.
- A soft music bed in D major fills out as the scroll speeds up and thins when it stops.

The mix is quiet on purpose. A whole run measures about -26 LUFS, where music is usually mastered near -14.

To change it, set the four levels in the `sound` block of `js/content.js`. Each runs from 0 to 1.5, and 0 turns that layer off, so `music: 0` leaves effects only. Open the page with `?mix` to hear each sound by itself, move the levels while it plays, and copy the line to paste in.

## Showcase mode

For showing the page to someone in person. Add `?showcase` to the address.

- One key press takes the runner to the next piece and holds it there. A large caption says what the piece is.
- Right, Down, Space, Enter or Page Down go on. Left, Up or Page Up go back. A presentation clicker works as it is.
- `1` to `6` jump to a sector. `R` or Home restarts for the next visitor.
- `Q` or End shows the LinkedIn code full screen. `M` switches the mech, `S` the sound, `F` full screen.
- Scrolling by hand still works, and the captions follow.
- Hands-free: `?showcase&auto`, or press `A`. The page walks itself through every stop, holds each for about as long as its caption takes to read, waits 14 seconds at the finish for the code to be scanned, and starts again. Any other key, the wheel or a touch hands control back.
- It opens in the second look (graphite page, white type, red accents) with the first mech. `?showcase&mech=apex` shows the new mech.
- The screen is kept awake and the pointer hides after three still seconds.
- The stops are built from `js/content.js`: every build, number, dial and route stop, then the `proof` items at their stop.

To run it with no internet, open `tools/showcase/Start showcase.bat` on Windows or `Start showcase.command` on a Mac. Both need Python and serve this folder to your own browser only.

### A private layer for showing in person

`js/content.js` is public. Specifics you would say out loud but not publish go in `js/content.local.js`.

- Copy `tools/showcase/content.local.example.js` to `js/content.local.js` and fill it in.
- It is read only in showcase mode, and only when the page runs from your own machine (`localhost`).
- `.gitignore` lists it, so git will not pick it up. The published site never asks for it.
- Check what your employer allows before you put their work in it.

## The code at the finish

A QR code for the address in `connect.href` in `js/content.js`. It appears at the finish on wide screens, and a click shows it full screen.

- It is drawn by `js/qr.js`: halftone dots, corner marks with a brake disc turning inside each, and a wave of the page colour.
- Everything that moves stays as dark as the dot it replaces, so every frame scans.
- `connect.mark` is the three letters in its middle. Leave it empty for none.
- Test it with your own phone after changing `connect.href`. A code that looks right can still point at the wrong address.

## A second look for one audience

The `theme` block in `js/content.js` describes one extra colour scheme. `bg` is the page colour, `panel` and `line` colour the boxes on it, and `accent` colours the rules, progress strips, start lights and lamps. `plates` repaints the first mech's orange plates, `trim` replaces the new mech's gold, and `eyes` is the eye band on either mech. `electric` swaps the engine hum for a motor whine. Leave a key out and that part keeps its usual colour. It is only offered on a link that asks for it by its key. With the block as it ships, that link ends in `?for=austin`. The link opens in that look and shows a switch for it in the bottom bar. Every other visitor gets the house look and no switch.

It is colour and sound only. It carries no company's name, logo or lettering.

## Deploy

Copy everything into the root of the `suprithchandrashekar.github.io` repo, commit and push to `main`. GitHub Pages serves it as is. `.nojekyll` tells Pages to skip the Jekyll build.

The old home page was `index.html` plus `assets/portfolio.jsx`. This replaces `index.html`. The case-study pages under `projects/` keep working and their back links (`#work`, `#arc`, `#how`, `#contact`) land on the matching sector here.

## Before the first commit

The repo's pre-commit hook runs `scripts/redact-pii.mjs`. If your private pattern file includes a generic phone-number pattern, it will flag `vendor/three.module.min.js`, because a 3D library is full of long numeric constants. Do not run `--redact` on it. That would corrupt the library. Add `'vendor/'` to `SKIP_PATHS` near the top of the script instead.

## Links and switches

- `#builds`, `#numbers`, `#method`, `#route`, `#finish` open the page at that sector.
- `?p=0.5` opens at any scroll position between 0 and 1.
- `?lite` forces the low-memory path used on phones (smaller textures, simpler glass).
- `?mix` opens the sound mixer.
- `?for=austin` opens in the second look and shows its switch.
- `?showcase` opens showcase mode. See the section above.
- `?fit` opens the model panel. `?model=assets/models/name.glb` runs that model for one visit. Only files on this site can be named. `yaw`, `tilt`, `height`, `lift`, `speed`, `clip`, `idle`, `inPlace=0` and `stride=0` work on the address too.
- `?still` turns off easing and the start lights, which helps with screenshots.
- Double-click the BG COLOR label to go back to `#2260d9`. The chosen colour is kept in `localStorage`.

## Behaviour worth knowing

- The page needs WebGL 2. Without it, the title stays as a first screen and the INFO content is laid out below it as a normal page.
- With "reduce motion" set in the OS, the start lights are skipped, scroll is not eased and the runner only moves its legs when you scroll.
- On a pale background the interface ink flips to black. The runner keeps its own colours.
- Both mechs are original designs. The first is built from boxes and cylinders in `js/mech-classic.js`. The new one is modelled by a Blender script, `tools/blender/build_mech.py`, and saved as `assets/mech/apex.glb`. See `tools/blender/README.md` to rebuild it.
- The new mech's paint is set in `js/mech.js`: gloss black armour, gold coach lines, red brake calipers. The `paints` function holds every colour. The reflections come from a small studio baked at start-up, and the floor of that studio takes the page's background colour.
- On the new mech, a hard scroll, or the launch off the blocks, spreads the four blades on its back and lengthens the exhaust. Flat out, arcs jump from the blade tips. Scrolling harder also raises the stride rate.
- Focus lines crowd in from the frame edges on a hard scroll and at the start. Dust kicks up at each foot strike. Blades, arcs, focus lines and dust are all off under "reduce motion".

## Credits

Three.js and its loaders, MIT licence, in `vendor/`. `vendor/qr.min.js` is QR Code Generator by Kazuhiko Arase, MIT licence, with its notice in `vendor/QR-LICENSE.txt`. The loader bundles include the meshoptimizer decoder by Arseny Kapoulkine and fflate by Arjun Barrett, both MIT. `vendor/draco/` is Google's Draco decoder, Apache 2.0, with its licence beside it. `vendor/basis/` is Binomial's Basis Universal transcoder, Apache 2.0, with its licence beside it. `vendor/model-loaders-more.min.js` also carries ktx-parse and zstddec by Don McCurdy, MIT, and inside zstddec a build of Zstandard by Meta, BSD. Archivo by Omnibus-Type, SIL Open Font License 1.1, in `fonts/`. The expanded and condensed files are fixed-width instances cut from the variable font so canvas text renders the same in every browser.
