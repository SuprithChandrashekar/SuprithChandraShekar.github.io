"""Builds the sample model for the runner slot: a crash-test dummy with a skeleton and two
animation clips, Idle and Run. It shows what a model needs to carry to run on the page.

Run with Blender's Python (bpy 5.x):
    python make_dummy.py -- ../../assets/models
"""
import bpy, bmesh, os, sys
from math import sin, cos, pi
from mathutils import Vector, Quaternion, Matrix

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene

def mat(name, rgb, metallic=0.0, rough=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    return m

# name: (parent, head, tail) in Blender axes: Z up, the figure faces -Y
BONES = {
    "Hips": (None, (0, 0, 1.0), (0, 0, 1.18)),
    "Spine": ("Hips", (0, 0, 1.18), (0, 0, 1.58)),
    "Head": ("Spine", (0, 0, 1.6), (0, 0, 1.86)),
    "UpperArm.L": ("Spine", (0.24, 0, 1.52), (0.24, 0, 1.22)),
    "LowerArm.L": ("UpperArm.L", (0.24, 0, 1.22), (0.24, 0, 0.92)),
    "UpperLeg.L": ("Hips", (0.11, 0, 1.0), (0.11, 0, 0.55)),
    "LowerLeg.L": ("UpperLeg.L", (0.11, 0, 0.55), (0.11, 0, 0.1)),
    "Foot.L": ("LowerLeg.L", (0.11, 0, 0.1), (0.11, -0.2, 0.02)),
}
for k in [k for k in BONES if k.endswith(".L")]:
    p, h, t = BONES[k]
    BONES[k[:-2] + ".R"] = (p[:-2] + ".R" if p.endswith(".L") else p, (-h[0], h[1], h[2]), (-t[0], t[1], t[2]))

# boxes skinned one to a bone: (bone, centre, size, material)
BOXES = [
    ("Hips", (0, 0, 1.06), (0.3, 0.18, 0.16), "black"),
    ("Spine", (0, 0, 1.36), (0.36, 0.2, 0.42), "yellow"),
    ("Spine", (0, -0.105, 1.4), (0.14, 0.02, 0.14), "black"),
    ("Head", (0, 0, 1.73), (0.2, 0.22, 0.24), "yellow"),
    ("Head", (0, -0.115, 1.74), (0.16, 0.02, 0.07), "black"),
]
for s, sx in ((".L", 1), (".R", -1)):
    BOXES += [
        ("UpperArm" + s, (sx * 0.24, 0, 1.37), (0.1, 0.1, 0.28), "yellow"),
        ("LowerArm" + s, (sx * 0.24, 0, 1.07), (0.085, 0.085, 0.28), "black"),
        ("UpperLeg" + s, (sx * 0.11, 0, 0.78), (0.13, 0.14, 0.42), "black"),
        ("LowerLeg" + s, (sx * 0.11, 0, 0.33), (0.11, 0.12, 0.42), "yellow"),
        ("Foot" + s, (sx * 0.11, -0.07, 0.05), (0.11, 0.28, 0.1), "black"),
    ]

def dummy(scene):
    arm = bpy.data.armatures.new("Rig")
    rig = bpy.data.objects.new("Rig", arm)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for name, (parent, head, tail) in BONES.items():
        b = arm.edit_bones.new(name)
        b.head, b.tail = head, tail
        made[name] = b
    for name, (parent, head, tail) in BONES.items():
        if parent:
            made[name].parent = made[parent]
    bpy.ops.object.mode_set(mode="OBJECT")

    mats = {"yellow": mat("yellow", (0.95, 0.72, 0.05), 0.0, 0.45), "black": mat("black", (0.03, 0.03, 0.035), 0.2, 0.5)}
    bm = bmesh.new()
    groups = []
    for bone, centre, size, m in BOXES:
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(centre) @ Matrix.Diagonal((*size, 1)))
        for v in r["verts"]:
            groups.append((v, bone))
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = list(mats).index(m)
    bm.verts.ensure_lookup_table()
    order = {v: i for i, v in enumerate(bm.verts)}
    me = bpy.data.meshes.new("Dummy")
    bm.to_mesh(me)
    for m in mats.values():
        me.materials.append(m)
    body = bpy.data.objects.new("Dummy", me)
    scene.collection.objects.link(body)
    for name in BONES:
        body.vertex_groups.new(name=name)
    for v, bone in groups:
        body.vertex_groups[bone].add([order[v]], 1.0, "REPLACE")
    bm.free()
    body.parent = rig
    body.modifiers.new("Armature", "ARMATURE").object = rig
    return rig, body

def about_x(rig, bone, angle):
    """A pose rotation that swings a bone about the figure's side-to-side axis."""
    axis = rig.data.bones[bone].matrix_local.to_3x3().inverted() @ Vector((1, 0, 0))
    return Quaternion(axis, angle)

def action(rig, name, frames, pose, travel=0.0):
    """Key every bone for each frame. pose(t) returns {bone: angle}, plus 'bob' for the hips."""
    act = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = act
    for f in range(frames + 1):
        t = f / frames
        p = pose(t)
        for bone in BONES:
            pb = rig.pose.bones[bone]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = about_x(rig, bone, p.get(bone, 0.0))
            pb.keyframe_insert("rotation_quaternion", frame=f + 1)
        hips = rig.pose.bones["Hips"]
        # bone-local: y runs up the hips bone, so a bob is along y. Travel is toward -Y in the world
        fwd = rig.data.bones["Hips"].matrix_local.to_3x3().inverted() @ Vector((0, -1, 0))
        hips.location = Vector((0, p.get("bob", 0.0), 0)) + fwd * travel * t
        hips.keyframe_insert("location", frame=f + 1)
    rig.animation_data.action = None
    return act

def run_pose(t):
    a = t * 2 * pi
    p = {"bob": 0.04 * cos(2 * a), "Spine": 0.22, "Head": -0.15}
    for s, ph in ((".L", 0.0), (".R", pi)):
        p["UpperLeg" + s] = -0.15 - 0.85 * sin(a + ph)          # negative swings the leg forward
        p["LowerLeg" + s] = 0.25 + 1.2 * max(0.0, cos(a + ph - 0.4)) ** 2
        p["Foot" + s] = -0.2 * sin(a + ph)
        p["UpperArm" + s] = 0.75 * sin(a + ph)
        p["LowerArm" + s] = -1.2
    return p

def idle_pose(t):
    a = t * 2 * pi
    p = {"bob": 0.008 * sin(a), "Spine": 0.03 * sin(a)}
    for s in (".L", ".R"):
        p["UpperArm" + s] = 0.05 * sin(a)
        p["LowerArm" + s] = -0.15
    return p

def stash(rig, acts):
    for act in acts:
        track = rig.animation_data.nla_tracks.new()
        track.name = act.name
        track.strips.new(act.name, 1, act)

def gltf(path, fmt="GLB", **kw):
    bpy.ops.export_scene.gltf(filepath=path, export_format=fmt, export_animations=True, export_animation_mode="NLA_TRACKS",
                              export_cameras=False, export_lights=False, **kw)

scene = fresh()
scene.render.fps = 24
rig, body = dummy(scene)
stash(rig, [action(rig, "Idle", 48, idle_pose), action(rig, "Run", 16, run_pose)])
gltf(os.path.join(OUT, "dummy.glb"))
print("WROTE", os.path.getsize(os.path.join(OUT, "dummy.glb")), "bytes")
