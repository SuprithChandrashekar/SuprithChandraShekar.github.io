# The mech's model

`build_mech.py` builds the mech in Blender and writes it out for the site. `mechkit.py` holds the modelling helpers it uses. Nothing here runs in the browser. The page only loads the finished file, `assets/mech/apex.glb`.

## Rebuild it

You need Blender's Python module and Node.

```sh
pip install bpy                      # Blender 5.x as a Python module
cd tools/blender
python build_mech.py -- out          # writes out/apex.glb and out/apex.blend
npx @gltf-transform/cli meshopt out/apex.glb ../../assets/mech/apex.glb --level medium
```

The last line compresses the file from about 2.6 MB to under 1 MB. `out/apex.blend` opens in Blender if you want to look at the model or render it there. `out/` is not committed.

## How the model is put together

- The script works in the page's own axes: Y is up, the mech faces -Z, its right side is +X.
- There is one mesh per bone, with the bone's pivot at the mesh origin. Limbs are modelled once, for the right side. `js/mech.js` mirrors them for the left.
- Each limb is a `Surface`: a smooth skin through a few cross-sections. Armour plates are cut from that skin by angle and height, given a thickness, bevelled, and edged with the gold coach line. The dark frame under them is the same skin, slightly smaller.
- Lettering is kept in separate `decal_` meshes so the mirrored side still reads the right way round.
- Empties carry positions the page needs. `at_<bone>` is a bone's pivot. `mk_<name>` is a marker: toe, heel, nozzle, blade tip.
- Ambient occlusion is baked into the vertex colours at the end of the script. The page multiplies it into the paint and the reflections.

## The sample model

`make_dummy.py` builds `assets/models/dummy.glb`, a crash-test dummy with a skeleton and two clips, Idle and Run. It is there to show what a model needs to carry to run in the runner slot. The main README covers using your own.

```sh
python make_dummy.py -- ../../assets/models
```

## Change the design

Most edits are one line in `build_mech.py`. To move or reshape a plate, change the angles and heights passed to `b.plate(...)`. To change a limb's shape, edit the `K(...)` cross-sections of its `Surface`. Rebuild, then reload the page.

Material names in the script (`armour`, `gold`, `red`, `steel` and so on) are matched by name in `js/mech.js`, which is where their colours and finish live.
