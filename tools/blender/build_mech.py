"""Builds the sprinter mech in Blender and exports it for the site.

Run with Blender's Python (bpy 5.x), from this folder:
    python build_mech.py -- <output folder>

Writes apex.glb (what the page loads) and apex.blend (to open in Blender).

Everything is modelled in the page's own axes so nothing needs converting:
Y is up, the mech faces -Z and its right side is +X. One mesh is made per
bone of the page's skeleton, with its origin at that bone's pivot. Limbs are
modelled once, for the right side. The page mirrors them for the left.

Design: an original pursuit frame in black, gold and red. The bodywork is
curved shell plates with gaps between them, laid over a dark inner frame and
edged with a gold coach line. The joints carry brake discs with red calipers.
The back carries two pairs of swing blades, a shark fin and the thrusters.
"""

import os, sys
from mechkit import *
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "."

# ---------------------------------------------------------------- skeleton rest pose

HIP_Y = 2.52
CHEST = HIP_Y + 0.66
REST = {
    "pelvis": (0, HIP_Y, 0),
    "spine": (0, HIP_Y + 0.16, 0),
    "chest": (0, CHEST, 0),
    "neck": (0, CHEST + 0.84, 0.0),
    "head": (0, CHEST + 0.96, -0.01),
    "shoulder_R": (0.68, CHEST + 0.54, 0),
    "upper_R": (0.74, CHEST + 0.48, 0),
    "elbow_R": (0.74, CHEST - 0.32, 0),
    "hip_R": (0.30, HIP_Y - 0.12, 0),
    "knee_R": (0.30, HIP_Y - 1.24, 0),
    "ankle_R": (0.30, 0.22, 0),
    "wingA_R": (0.28, CHEST + 0.60, 0.40),
    "wingB_R": (0.28, CHEST + 0.30, 0.42),
}
B = {k: Bone(k, v) for k, v in REST.items()}
DECALS = {}   # lettering is kept apart so the mirrored side still reads the right way round
MARKS = {}    # named points the page needs: feet, nozzles, blade tips

def decal(bone, text, size, P, N, R, mat="paint", turn_left=False):
    """Lettering on a right-side part and on its left-side twin. It reads the same way on
    both unless turn_left is set, which turns the left one half a turn."""
    for side, sx in (("R", 1), ("L", -1)):
        name = "decal_" + bone.replace("_R", "_" + side)
        d = DECALS.setdefault(name, Bone(name, Vector(REST[bone]) * Vector((sx, 1, 1))))
        fx = Vector((sx, 1, 1))
        n = (Vector(N) * fx).normalized()
        r = Vector(R) - n * Vector(R).dot(n)
        if turn_left and sx < 0:
            r = -r
        d.add(lettering(text, size, Vector(P) * fx, n, r), (mat,))

def mark(name, bone, p):
    MARKS[name] = Vector(REST[bone]) + Vector(p)

# ---------------------------------------------------------------- pelvis

b = B["pelvis"]
P = Surface([
    K(-0.36, w=0.06, df=0.09, db=0.08, ef=2.0),
    K(-0.15, w=0.115, df=0.17, db=0.15, ef=1.8),
    K(0.04, w=0.2, df=0.21, db=0.18, ef=1.8),
    K(0.15, w=0.235, df=0.2, db=0.19, ef=2.0),
])
b.wrap(P, -0.36, 0.15)
b.part(cyl(0.1, 0.62, 20, axis="x"), "steel", 0.01, loc=(0, -0.12, 0))
b.plate(P, -40, 40, -0.35, 0.11, o=0.045, c0=-0.05)
b.add(plate(P, -3.5, 3.5, -0.3, 0.08, o=0.062, th=0.012, stripe=False, bev=0.003, nu=2), ("gold",))
b.plate(P, 140, 220, -0.3, 0.11, o=0.045, c0=-0.04)
b.add(wrap(P, 0.105, 0.15, o=0.05, nv=1), ("gold",))
b.add(plate(P, 164, 196, -0.07, -0.01, o=0.062, th=0.012, stripe=False, bev=0, nu=4), ("lampRain",))
# skirt plates in front of and behind each hip
b.flat(prism(ring(-0.19, 0.085, 0.016, 0.012), ring(0.13, 0.12, 0.018, 0.014)), loc=(0.3, -0.06, -0.225), rot=(0.2, -0.25, 0.08), both=True)
b.flat(prism(ring(-0.16, 0.08, 0.016, 0.012), ring(0.12, 0.11, 0.018, 0.014)), loc=(0.29, -0.04, 0.215), rot=(-0.2, 0.22, 0.06), both=True)

# ---------------------------------------------------------------- waist

b = B["spine"]
W = Surface([K(-0.02, w=0.185, df=0.185, db=0.17, ef=2.0), K(0.26, w=0.165, df=0.17, db=0.16, ef=2.0), K(0.54, w=0.2, df=0.2, db=0.17, ef=2.0)])
b.part(cyl(0.125, 0.58, 20), "rubber", 0, loc=(0, 0.24, 0))
for i in range(4):
    y = 0.0 + i * 0.125
    b.add(wrap(W, y, y + 0.085, o=-0.012, nv=1), ("frame",))
    b.add(wrap(W, y + 0.032, y + 0.052, o=-0.004, nv=1), ("gold",))
# three overlapping belly plates, like the lames of a cuirass
for i in range(3):
    y = 0.02 + i * 0.15
    b.plate(W, -36, 36, y, y + 0.17, o=0.02 + 0.012 * i, th=0.02, c0=-0.04, c1=-0.04, border=0.018, sw=0.006)
for sx in (-1, 1):
    piston(b, (sx * 0.15, 0.0, -0.13), (sx * 0.2, 0.46, -0.15), 0.02)
    piston(b, (sx * 0.14, 0.0, 0.14), (sx * 0.19, 0.46, 0.16), 0.022)
    b.add(tube([(sx * 0.06, 0.0, 0.18), (sx * 0.1, 0.22, 0.205), (sx * 0.06, 0.48, 0.19)], 0.016), ("rubber",))

# ---------------------------------------------------------------- chest

b = B["chest"]
C = Surface([
    K(-0.05, w=0.19, df=0.18, db=0.16, ef=2.1, eb=2.4),
    K(0.14, w=0.27, df=0.245, db=0.2, ef=1.9, eb=2.6),
    K(0.42, w=0.43, df=0.335, db=0.245, ef=1.7, eb=2.8),
    K(0.52, w=0.455, df=0.32, db=0.25, ef=1.75, eb=2.8),
    K(0.68, w=0.43, df=0.24, db=0.235, ef=1.9, eb=2.6),
    K(0.745, w=0.38, df=0.2, db=0.22, ef=2.0, eb=2.5),
    K(0.785, w=0.2, df=0.155, db=0.16, ef=2.2, eb=2.4),
    K(0.87, w=0.165, df=0.14, db=0.145, ef=2.2, eb=2.4),
])
b.wrap(C, -0.05, 0.87, n=32, nv=14)
# chest plates: an upper pair that overhangs a lower pair, split down the prow by the reactor line
b.plate(C, 6, 86, 0.41, 0.72, o=0.062, th=0.045, s0=0.05, s1=-0.015, both=True)
b.plate(C, 8, 80, 0.17, 0.4, o=0.03, s0=0.07, s1=0.05, border=0.02, sw=0.006, both=True)
b.add(plate(C, -2.4, 2.4, 0.12, 0.69, o=0.034, th=0.012, stripe=False, bev=0, nu=2), ("glow",))
for sx in (-1, 1):
    vent_at(b, C, sx * 45, 0.3, 0.034, 0.2, 0.055, 3, 0.014)
    vent_at(b, C, sx * 97, 0.34, 0.012, 0.15, 0.18, 6)
# rib plates
b.plate(C, 14, 100, -0.02, 0.13, o=0.035, s0=0.02, s1=0.08, border=0.018, sw=0.006, both=True)
# back plates
b.plate(C, 100, 172, 0.43, 0.72, o=0.05, s0=-0.03, both=True)
b.plate(C, 104, 168, 0.1, 0.41, o=0.035, s1=-0.03, border=0.02, sw=0.006, both=True)
# collar
b.plate(C, 16, 164, 0.726, 0.772, o=0.045, stripe=False, nv=2, both=True)
b.plate(C, -150, 150, 0.79, 0.885, o=0.03, nu=20, nv=2, border=0.014, sw=0.005, inner=True)
b.add(wrap(C, 0.872, 0.89, o=0.012, nv=1), ("gold",))
for sx in (-1, 1):
    # shoulder yokes
    b.part(cyl(0.085, 0.3, 18, axis="x"), "steel", 0.01, loc=(sx * 0.5, 0.54, 0))
    b.part(cyl(0.105, 0.05, 18, axis="x"), "gold", 0.006, loc=(sx * 0.47, 0.54, 0))
    for i in range(3):
        b.part(cyl(0.098, 0.012, 18, axis="x"), "frame", 0, loc=(sx * (0.51 + i * 0.03), 0.54, 0))
    for a, y in ((18, 0.66), (72, 0.66), (72, 0.47)):
        bolt_at(b, C, sx * a, y, 0.064)

# engine cover on the back, with a heat sink, a tail light and the shark fin
E = Surface([
    K(0.04, w=0.15, df=0.1, db=0.09, cz=0.28, e=2.6),
    K(0.3, w=0.215, df=0.12, db=0.14, cz=0.33, e=2.8),
    K(0.6, w=0.2, df=0.12, db=0.13, cz=0.33, e=2.8),
    K(0.8, w=0.12, df=0.1, db=0.08, cz=0.29, e=2.4),
])
b.wrap(E, 0.04, 0.8, o=-0.01)
b.plate(E, 112, 248, 0.34, 0.77, o=0.03, c0=-0.05)
b.plate(E, 40, 104, 0.12, 0.74, o=0.03, both=True, border=0.02, sw=0.006)
for i in range(9):
    b.part(box(0.012, 0.2, 0.06), "steel", 0, loc=(-0.132 + i * 0.033, 0.19, 0.445))
b.part(box(0.3, 0.02, 0.012), "lampRed", 0.003, loc=(0, 0.325, 0.482))
b.flat(slab([(0.0, 0.0), (0.02, 0.2), (0.3, 0.42), (0.36, 0.42), (0.3, 0.0)], 0.022), mat="satin", bev=0.005, loc=(0, 0.72, 0.27))
b.part(slab([(-0.012, 0.0), (0.008, 0.21), (0.292, 0.432), (0.3, 0.42), (0.02, 0.2), (0.0, 0.0)], 0.03), "gold", 0, loc=(0, 0.72, 0.27))
b.part(box(0.012, 0.03, 0.016), "lampRed", 0, loc=(0, 1.125, 0.625))
for sx in (-1, 1):
    thruster(b, (sx * 0.13, 0.08, 0.37), (-0.85, 0, 0), 1.0)
    b.add(tube([(sx * 0.25, 0.22, 0.28), (sx * 0.3, 0.04, 0.35), (sx * 0.2, -0.02, 0.41)], 0.018), ("rubber",))
    # blade mounts
    for y, z in ((0.6, 0.4), (0.3, 0.42)):
        b.part(sphere(0.085, 16, 10), "gold", 0, loc=(sx * 0.28, y, z))
        b.part(box(0.1, 0.1, 0.16), "frame", 0.012, loc=(sx * 0.25, y, z - 0.1))
mark("flameMain_R", "chest", (0.13, 0.08 - 0.21, 0.37 + 0.235))
Pd, Nd, Ta, Ty = C.frame(46, 0.62, 0.064)
b.add(lettering("APEX", 0.05, Pd, Nd, -Ta), ("paint",))
Pd, Nd, Ta, Ty = E.frame(180, 0.56, 0.032)
b.add(lettering("SC-01", 0.055, Pd, Nd, -Ta), ("paint",))
for sx in (-1, 1):
    for a, y in ((112, 0.66), (160, 0.66), (112, 0.47), (112, 0.36), (160, 0.14)):
        bolt_at(b, C, sx * a, y, 0.052 if y > 0.42 else 0.037)

# ---------------------------------------------------------------- neck and head

b = B["neck"]
b.part(cyl(0.085, 0.22, 16), "frame", 0.006, loc=(0, 0.02, 0))
for i in range(3):
    b.part(cyl(0.097, 0.022, 18), "steel", 0.004, loc=(0, -0.04 + i * 0.05, 0))
for sx in (-1, 1):
    b.add(tube([(sx * 0.1, -0.08, 0.06), (sx * 0.135, 0.03, 0.1), (sx * 0.09, 0.13, 0.08)], 0.014), ("rubber",))
    piston(b, (sx * 0.12, -0.07, -0.05), (sx * 0.1, 0.12, -0.04), 0.014)

b = B["head"]
H = Surface([
    K(0.0, w=0.115, df=0.13, db=0.12, e=2.2),
    K(0.05, w=0.155, df=0.27, db=0.16, ef=1.45, eb=2.3),
    K(0.15, w=0.19, df=0.29, db=0.2, ef=1.5, eb=2.3),
    K(0.25, w=0.2, df=0.25, db=0.25, ef=1.6, eb=2.2),
    K(0.33, w=0.185, df=0.185, db=0.275, ef=1.75, eb=2.1),
    K(0.395, w=0.13, df=0.1, db=0.25, ef=1.9, eb=2.0, cz=0.03),
    K(0.43, w=0.04, df=0.02, db=0.13, e=2.0, cz=0.1),
])
b.add(wrap(H, 0.0, 0.43, n=40, nv=14), ("armour",))
# gold mirror visor, set behind the faceplates
b.add(plate(H, -98, 98, 0.15, 0.275, o=0.006, th=0.01, stripe=False, bev=0.003, nu=20, nv=3), ("visor",))
# the brow dips to a point over the nose and the cheek guards rise to meet it, so the
# visor shows as two narrow swept eyes with a light line under the brow
BROW = dict(c0=-0.04, cp=1.3, nu=20)
b.plate(H, -106, 106, 0.262, 0.335, o=0.03, th=0.03, c1=0.02, nv=2, border=0.012, sw=0.005, inner=True, **BROW)
b.add(plate(H, -96, 96, 0.25, 0.262, o=0.013, th=0.008, stripe=False, bev=0, nv=1, c1=-0.04, **BROW), ("glow",))
b.plate(H, 7, 108, 0.02, 0.1825, o=0.026, th=0.024, s1=0.0175, nu=10, border=0.013, sw=0.005, inner=True, both=True)
b.add(plate(H, -5.5, 5.5, 0.012, 0.172, o=0.042, th=0.02, stripe=False, bev=0.004, nu=2, nv=4), ("gold",))
# racing stripe over the crown, front and back
b.add(plate(H, -4, 4, 0.335, 0.415, o=0.008, th=0.01, stripe=False, bev=0.002, nu=2, nv=4), ("gold",))
b.add(plate(H, 176, 184, 0.06, 0.415, o=0.008, th=0.01, stripe=False, bev=0.002, nu=2, nv=8), ("gold",))
# crest: a low blade over the crown, swept back past the helmet
b.flat(slab([(-0.12, -0.1), (0.0, -0.005), (0.2, 0.05), (0.47, 0.075), (0.3, -0.03), (0.2, -0.1)], 0.016), mat="satin", bev=0.004, stripe=False, loc=(0, 0.42, 0.0))
b.part(slab([(-0.135, -0.1), (-0.005, 0.006), (0.2, 0.062), (0.47, 0.088), (0.474, 0.075), (0.2, 0.05), (0.0, -0.005), (-0.12, -0.1)], 0.022), "gold", 0, loc=(0, 0.42, 0.0))
# spoiler lip round the back of the neck
b.plate(H, 118, 242, 0.0, 0.07, o=0.03, th=0.02, nu=10, nv=1, c1=0.02, border=0.012, sw=0.005)
for sx in (-1, 1):
    # visor pivots at the ears
    b.part(cyl(0.062, 0.035, 20, axis="x"), "steel", 0.006, loc=(sx * 0.203, 0.225, 0.045))
    b.part(cyl(0.036, 0.05, 16, axis="x"), "gold", 0.005, loc=(sx * 0.208, 0.225, 0.045))
    b.part(cyl(0.014, 0.062, 8, axis="x"), "frame", 0, loc=(sx * 0.208, 0.225, 0.045))
    # winglets swept back from each ear, a long one over a short one
    for prof, edge, yaw, y in (
        ([(-0.03, 0.02), (0.1, 0.07), (0.5, 0.2), (0.25, 0.03), (0.05, -0.03)], [(-0.03, 0.02), (0.1, 0.07), (0.5, 0.2), (0.5, 0.185), (0.1, 0.055), (-0.02, 0.008)], 0.13, 0.235),
        ([(-0.02, 0.0), (0.12, 0.01), (0.36, 0.02), (0.16, -0.06), (0.03, -0.05)], [(-0.02, 0.0), (0.12, 0.01), (0.36, 0.02), (0.355, 0.008), (0.12, -0.003), (-0.015, -0.012)], 0.2, 0.19),
    ):
        w = slab(prof, 0.016)
        bevel(w, 0.004)
        b.add(move(w, (sx * 0.222, y, 0.05), (0, sx * yaw, 0)), ("satin",))
        b.add(move(slab(edge, 0.022), (sx * 0.222, y, 0.05), (0, sx * yaw, 0)), ("gold",))
# aerial on the left ear
b.part(rod((-0.2, 0.26, 0.09), (-0.22, 0.6, 0.2), 0.005, 6), "steel", 0)
b.part(sphere(0.011, 8, 6), "lampRed", 0, loc=(-0.22, 0.6, 0.2))
b.bm.transform(Matrix.Scale(1.1, 4))

# ---------------------------------------------------------------- right arm

b = B["shoulder_R"]
b.part(sphere(0.15, 20, 12), "steel", 0)
brake(b, (0.215, -0.03, 0.0), 0.2, 1, 2.2)
# the pauldron over the shoulder disc. Its long axis runs outward and a little up, so it
# arches over the joint and narrows to a raised point
F = Surface([
    K(-0.18, wi=0.15, wo=0.09, d=0.18, e=1.8),
    K(0.0, wi=0.21, wo=0.13, d=0.25, e=1.7),
    K(0.22, wi=0.235, wo=0.18, d=0.27, e=1.65),
    K(0.42, wi=0.2, wo=0.2, d=0.2, e=1.6),
    K(0.52, wi=0.13, wo=0.16, d=0.1, e=1.6),
], frame=Matrix.Rotation(rad(-78), 4, "Z"))
b.plate(F, -194, 14, -0.16, 0.06, o=-0.02, th=0.03, nu=14, nv=3, border=0.02, sw=0.006, inner=True)
b.plate(F, -202, 22, 0.03, 0.5, o=0.02, th=0.035, nu=16, nv=7, ta0=62, ta1=-62, inner=True)
for a0, t in ((-210, 62), (20, -62)):
    b.add(plate(F, a0, a0 + 10, 0.03, 0.5, o=0.034, th=0.03, stripe=False, bev=0.004, nu=1, nv=7, ta0=t, ta1=t, inner=True), ("gold",))
b.add(plate(F, -142, -38, 0.488, 0.515, o=0.034, th=0.03, stripe=False, bev=0.004, nu=8, nv=1, inner=True), ("gold",))
b.add(plate(F, -94, -86, 0.045, 0.48, o=0.04, th=0.014, stripe=False, bev=0.003, nu=2, nv=7), ("gold",))
for a, y in ((-150, 0.09), (-30, 0.09), (-120, 0.3), (-60, 0.3)):
    bolt_at(b, F, a, y, 0.022)
Pd, Nd, Ta, Ty = F.frame(-48, 0.17, 0.022)
decal("shoulder_R", "01", 0.1, Pd, Nd, (-1, 0, 0))

b = B["upper_R"]
U = Surface([K(-0.04, w=0.11, d=0.125, e=1.9), K(-0.3, wo=0.14, wi=0.125, df=0.15, db=0.155, e=1.9), K(-0.72, w=0.105, d=0.12, e=1.9)])
b.wrap(U, -0.04, -0.72, o=-0.012, n=20)
b.plate(U, 38, 142, -0.64, -0.22, o=0.03, s0=0.03, s1=-0.03, border=0.02, sw=0.006)
b.plate(U, -52, 28, -0.62, -0.2, o=0.03, c0=-0.04, border=0.02, sw=0.006)
b.plate(U, -148, -62, -0.6, -0.22, o=0.025, stripe=False, mat="satin")
b.plate(U, 152, 208, -0.58, -0.2, o=0.025, stripe=False, mat="satin")
piston(b, (0.0, -0.1, 0.17), (0.0, -0.74, 0.125), 0.02)
b.add(tube([(-0.1, -0.1, -0.03), (-0.155, -0.4, 0.02), (-0.1, -0.74, -0.03)], 0.013), ("rubber",))

b = B["elbow_R"]
b.part(cyl(0.1, 0.27, 20, axis="x"), "steel", 0.01)
b.part(cyl(0.066, 0.3, 16, axis="x"), "gold", 0.006)
brake(b, (0.148, 0.0, 0.0), 0.125, 1, 2.6)
G = Surface([
    K(-0.06, w=0.1, d=0.11),
    K(-0.34, wo=0.16, wi=0.13, df=0.15, db=0.175, e=1.85),
    K(-0.62, wo=0.15, wi=0.125, df=0.14, db=0.155, e=1.85),
    K(-0.76, w=0.105, d=0.115),
])
b.wrap(G, -0.06, -0.76, o=-0.012, n=20)
b.plate(G, 22, 158, -0.74, -0.16, o=0.035, c1=0.07)
b.plate(G, -158, -22, -0.72, -0.2, o=0.03, border=0.02, sw=0.006)
b.plate(G, -16, 16, -0.7, -0.24, o=0.02, stripe=False, th=0.02, mat="satin")
b.add(plate(G, 84, 96, -0.66, -0.3, o=0.05, th=0.012, stripe=False, bev=0, nu=1), ("glow",))
b.add(wrap(G, -0.772, -0.752, o=0.014, nv=1), ("gold",))
# blade fin off the back of the forearm
b.flat(slab([(0.15, -0.3), (0.3, -0.16), (0.21, -0.62), (0.15, -0.66)], 0.02), bev=0.005, stripe=False, loc=(0.03, 0, 0))
b.part(slab([(0.15, -0.3), (0.3, -0.16), (0.312, -0.16), (0.16, -0.285)], 0.028), "gold", 0, loc=(0.03, 0, 0))
b.part(box(0.014, 0.04, 0.03), "lampGreen", 0.003, loc=(0.176, -0.2, -0.06))
# hand: palm, knuckle guard, four curled fingers and a thumb
b.part(prism(ring(-0.97, 0.07, 0.07, 0.02), ring(-0.82, 0.08, 0.085, 0.025)), "frame", 0.008)
b.flat(prism(ring(-0.975, 0.016, 0.078, 0.012, ox=0.09), ring(-0.83, 0.016, 0.086, 0.012, ox=0.098)), bev=0.006, min_area=0.012)
for i in range(4):
    z = -0.057 + i * 0.038
    b.part(box(0.05, 0.06, 0.031), "steel", 0.007, loc=(-0.035, -1.0, z), rot=(0, 0, 0.3))
    b.part(box(0.045, 0.05, 0.029), "steel", 0.007, loc=(-0.08, -0.99, z), rot=(0, 0, 1.3))
    b.part(box(0.04, 0.04, 0.027), "frame", 0.006, loc=(-0.097, -0.948, z), rot=(0, 0, 2.2))
    b.part(cyl(0.014, 0.034, 8, axis="z"), "gold", 0, loc=(0.0, -0.98, z))
b.part(box(0.04, 0.07, 0.035), "steel", 0.007, loc=(-0.03, -0.935, -0.108), rot=(0.5, 0, 0.4))
b.part(box(0.035, 0.05, 0.03), "frame", 0.006, loc=(-0.06, -0.98, -0.118), rot=(0.4, 0, 1.0))

# ---------------------------------------------------------------- right leg

b = B["hip_R"]
T = Surface([
    K(0.1, w=0.17, d=0.18, e=2.3),
    K(-0.2, wo=0.25, wi=0.2, df=0.275, db=0.23, ef=2.2, eb=2.5),
    K(-0.6, wo=0.22, wi=0.185, df=0.235, db=0.2, ef=2.2, eb=2.5),
    K(-1.0, wo=0.16, wi=0.15, df=0.17, db=0.16, ef=2.2, eb=2.4),
])
b.part(sphere(0.165, 20, 12), "steel", 0)
brake(b, (0.25, 0.0, 0.0), 0.2, 1, -0.9)
b.wrap(T, 0.08, -1.0, o=-0.014)
# front of the thigh in two plates with a chevron cut between them
b.plate(T, -50, 50, -0.4, 0.03, o=0.04, c0=-0.07, c1=0.05, nu=8)
b.plate(T, -46, 46, -0.93, -0.425, o=0.052, c0=-0.1, c1=-0.07, nu=8)
b.plate(T, 58, 126, -0.98, -0.25, o=0.04, s0=-0.02, s1=-0.06)
b.plate(T, 134, 226, -0.86, -0.08, o=0.04, c0=0.07, c1=0.03, nu=8)
b.plate(T, -126, -58, -0.94, -0.2, o=0.03, stripe=False, mat="satin")
for a, y in ((-40, -0.06), (40, -0.06), (-30, -0.78), (30, -0.78)):
    bolt_at(b, T, a, y, 0.054 if y < -0.5 else 0.042)
Pd, Nd, Ta, Ty = T.frame(92, -0.62, 0.043)
decal("hip_R", "SC-01", 0.085, Pd, Nd, -Ty, turn_left=True)
b.add(tube([(-0.12, -0.16, -0.14), (-0.215, -0.55, -0.04), (-0.14, -0.98, -0.1)], 0.015), ("rubber",))
piston(b, (0.0, -0.2, 0.245), (0.0, -1.0, 0.185), 0.024)

b = B["knee_R"]
S = Surface([
    K(0.24, w=0.07, df=0.19, db=0.08, ef=1.8, eb=2.2),
    K(0.06, w=0.14, df=0.185, db=0.12, ef=1.8, eb=2.2),
    K(-0.28, wo=0.185, wi=0.165, df=0.2, db=0.255, ef=1.75, eb=2.5),
    K(-0.7, w=0.14, df=0.16, db=0.19, ef=1.8, eb=2.4),
    K(-1.0, w=0.115, df=0.13, db=0.13, ef=2.1, eb=2.3),
])
b.part(cyl(0.125, 0.3, 22, axis="x"), "steel", 0.012)
brake(b, (0.182, 0.0, 0.0), 0.165, 1, 2.3)
brake(b, (-0.182, 0.0, 0.0), 0.165, -1, 2.3)
b.wrap(S, -0.04, -1.0, o=-0.014)
# shin guard that runs up into a pointed knee
b.plate(S, -62, 62, -0.97, -0.02, o=0.04, c1=0.25, c0=-0.03, nu=10, nv=9, inner=True)
b.add(plate(S, -3.2, 3.2, -0.93, 0.17, o=0.062, th=0.014, stripe=False, bev=0.003, nu=2, nv=10), ("gold",))
b.plate(S, 70, 150, -0.9, -0.14, o=0.04, s0=0.04, s1=0.05)
b.plate(S, -150, -70, -0.9, -0.14, o=0.04, s0=-0.04, s1=-0.05)
# calf fairing, thruster and the damper down the heel cord
b.plate(S, 156, 204, -0.56, -0.12, o=0.085, th=0.05, c0=-0.04, border=0.018, sw=0.006)
b.add(plate(S, 176, 184, -0.46, -0.2, o=0.1, th=0.012, stripe=False, bev=0, nu=1), ("lampRed",))
thruster(b, (0, -0.56, 0.24), (-0.5, 0, 0), 0.72)
damper(b, (0, -0.66, 0.2), (0, -1.0, 0.17), 0.034)
b.add(wrap(S, -1.03, -0.93, o=0.05, nv=2), ("armour",))
b.add(wrap(S, -1.045, -1.025, o=0.058, nv=1), ("gold",))
mark("flameCalf_R", "knee_R", (0, -0.56 - 0.2, 0.24 + 0.1))
for sx in (-1, 1):
    for y in (-0.2, -0.5, -0.82):
        bolt_at(b, S, sx * 50, y, 0.042, r=0.009)
    vent_at(b, S, sx * 112, -0.3, 0.042, 0.09, 0.07, 3, 0.012)

b = B["ankle_R"]
b.part(sphere(0.105, 18, 10), "steel", 0)
b.part(cyl(0.07, 0.31, 16, axis="x"), "steel", 0.008)
for sx in (-1, 1):
    b.part(cyl(0.05, 0.02, 14, axis="x"), "gold", 0.004, loc=(sx * 0.165, 0, 0))
# the foot is one skin from heel to toe. Its long axis points forward, so "back" is up
FT = Surface([
    K(-0.22, w=0.075, cz=-0.09, df=0.11, db=0.07, ef=4.0, eb=2.2),
    K(0.0, w=0.125, cz=-0.065, df=0.135, db=0.135, ef=4.0, eb=2.2),
    K(0.3, w=0.14, cz=-0.115, df=0.085, db=0.085, ef=4.0, eb=2.2),
    K(0.54, w=0.115, cz=-0.15, df=0.05, db=0.05, ef=4.0, eb=2.0),
    K(0.64, w=0.06, cz=-0.17, df=0.03, db=0.022, ef=3.0, eb=2.0),
], frame=Matrix.Rotation(-pi / 2, 4, "X"))
b.add(wrap(FT, -0.22, 0.64, n=24, nv=9), ("frame",))
b.plate(FT, 86, 274, 0.07, 0.42, o=0.022, th=0.02, nu=10, nv=4, border=0.016, sw=0.006)
b.plate(FT, 70, 290, 0.44, 0.645, o=0.02, th=0.02, stripe=False, nu=10, nv=3)
b.add(plate(FT, 70, 290, 0.6, 0.648, o=0.026, th=0.02, stripe=False, bev=0.003, nu=10, nv=1), ("gold",))
b.plate(FT, 96, 264, -0.22, -0.07, o=0.02, th=0.02, stripe=False, nu=8, nv=2)
for y0, y1 in ((-0.2, -0.04), (0.14, 0.6)):
    b.add(plate(FT, -52, 52, y0, y1, o=0.02, th=0.02, stripe=False, bev=0.004, nu=6), ("rubber",))
# heel spur
b.flat(slab([(0.16, -0.14), (0.4, 0.06), (0.24, -0.2), (0.16, -0.2)], 0.02), bev=0.004, stripe=False)
b.part(slab([(0.16, -0.14), (0.4, 0.06), (0.41, 0.05), (0.17, -0.15)], 0.028), "gold", 0)
for a in (-32, 0, 32):
    for y in (0.24, 0.4, 0.54):
        if abs(a) < 30 or y < 0.5:
            stud_at(b, FT, a, y, 0.038)
mark("toe_R", "ankle_R", (0, -0.22, -0.6))
mark("heel_R", "ankle_R", (0, -0.22, 0.2))

# ---------------------------------------------------------------- swing blades

def section(x, le, te, t, y=0.0):
    """A flat-topped aerofoil slice at span position x. le and te are z positions."""
    c = te - le
    return [
        (x, y, le), (x, y + t * 0.5, le + c * 0.16), (x, y + t * 0.5, le + c * 0.66), (x, y + t * 0.1, te),
        (x, y - t * 0.1, te), (x, y - t * 0.5, le + c * 0.66), (x, y - t * 0.5, le + c * 0.16),
    ]

def blade(bone, span, rc, tc, sweep, t, text):
    """A swing blade: bowed leading edge, a step in the trailing edge, a raked tip."""
    b = B[bone]
    le = lambda x: -rc * 0.4 + sweep * x + 0.16 * rc * (x / span) ** 2
    def ch(x):
        u = min(1.0, x / span)
        return rc + (tc - rc) * u - (0.1 * rc if u > 0.52 else 0.0)
    te = lambda x: le(x) + ch(x)
    th = lambda x: t * (1 - 0.7 * min(1.0, x / span))
    xs = [0.12, span * 0.28, span * 0.515, span * 0.525, span * 0.78, span]
    secs = [section(x, le(x), te(x), th(x)) for x in xs]
    tipx = span + tc * 0.55
    secs.append(section(tipx, te(span) - tc * 0.22, te(span) - tc * 0.03, t * 0.1))
    main = loft(secs)
    for want in (1, -1):
        stripe_region(main, [f for f in main.faces if f.normal.y * want > 0.8 and f.calc_area() > 0.012], 0.03, 0.009)
    bevel(main, 0.006, 2, 35)
    b.add(main, ("satin", "gold"))
    lead = loft([[(x, 0.02 * k, le(x) - 0.014), (x, 0.034 * k, le(x) + ch(x) * 0.12), (x, -0.034 * k, le(x) + ch(x) * 0.12), (x, -0.02 * k, le(x) - 0.014)]
                 for x, k in ((0.12, 1.0), (span * 0.28, 0.86), (span * 0.52, 0.7), (span * 0.78, 0.5), (span, 0.36))])
    b.add(lead, ("gold",))
    glow = loft([[(x, 0.008, te(x) - 0.03), (x, 0.008, te(x) + 0.006), (x, -0.008, te(x) + 0.006), (x, -0.008, te(x) - 0.03)] for x in (span * 0.16, span * 0.5)])
    b.add(glow, ("glow",))
    for x in (span * 0.3, span * 0.66):
        for sy in (1, -1):
            b.part(box(0.03, 0.012, ch(x) * 0.5), "frame", 0.003, loc=(x, sy * th(x) * 0.5, le(x) + ch(x) * 0.41))
            bolts(b, [(x, sy * (th(x) * 0.5 + 0.006), le(x) + ch(x) * f) for f in (0.2, 0.62)], "y", 0.009)
    def neck(x, k):
        """The root: a narrow neck at the pivot (k = 0) that flares to meet the blade (k = 1)."""
        mid = (le(0.12) + te(0.12)) / 2
        half = rc * (0.12 + 0.4 * k)
        return section(x, mid * k - half, mid * k + half, t * (0.55 + 0.6 * k))
    root = loft([neck(-0.03, 0.0), neck(0.06, 0.45), neck(0.16, 0.85), neck(0.3, 1.0)])
    bevel(root, 0.008, 2, 35)
    b.add(root, ("frame",))
    b.part(cyl(0.03, t * 1.5, 12), "gold", 0.004, loc=(0.03, 0, 0))
    b.part(box(0.03, 0.02, 0.04), "lampGreen", 0.004, loc=(span, 0, te(span) - 0.03))
    x = span * 0.42
    for sy in (1, -1):
        decal(bone, text, 0.1, (x, sy * (th(x) * 0.5 + 0.001), le(x) + ch(x) * 0.42), (0, sy, 0), (-1, 0, 0))
    mark(bone.replace("wing", "tip"), bone, (tipx, 0, te(span) - tc * 0.1))

blade("wingA_R", 1.7, 0.7, 0.3, 0.22, 0.08, "SC-01")
blade("wingB_R", 1.2, 0.56, 0.25, 0.18, 0.07, "01")

# ---------------------------------------------------------------- finish, shade, export

def finish(bone):
    me = bpy.data.meshes.new(bone.name)
    bmesh.ops.triangulate(bone.bm, faces=[f for f in bone.bm.faces if len(f.verts) > 4])
    bone.bm.to_mesh(me)
    for s in bone.slots:
        me.materials.append(MATS[s])
    me.shade_smooth()
    me.set_sharp_from_angle(angle=rad(38))
    ob = bpy.data.objects.new(bone.name, me)
    ob.location = bone.rest
    scene.collection.objects.link(ob)
    wn = ob.modifiers.new("weighted normals", "WEIGHTED_NORMAL")
    wn.keep_sharp = True
    wn.weight = 60
    return ob

objects = [finish(bn) for bn in list(B.values()) + list(DECALS.values())]
bpy.context.view_layer.update()

# Ambient occlusion, baked per vertex in the rest pose: rays from each vertex over its
# hemisphere, against the whole figure, both sides. The page multiplies it into the paint.
verts, polys = [], []
flip = Matrix.Scale(-1, 4, (1, 0, 0))
for ob in objects:
    sides = [ob.matrix_world, flip @ ob.matrix_world] if ob.name.endswith("_R") and not ob.name.startswith("decal") else [ob.matrix_world]
    for M in sides:
        base = len(verts)
        verts += [M @ v.co for v in ob.data.vertices]
        polys += [[base + i for i in p.vertices] for p in ob.data.polygons]
tree = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
dirs = []
N = 18
for i in range(N):
    z = (i + 0.5) / N
    a = i * 2.399963
    rr = math.sqrt(1 - z * z)
    dirs.append((cos(a) * rr, sin(a) * rr, z))
REACH = 0.5
total = 0
for ob in objects:
    me = ob.data
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, v in enumerate(me.vertices):
        n = v.normal.copy()
        p = ob.matrix_world @ v.co + n * 0.008
        t = n.orthogonal().normalized()
        bt = n.cross(t)
        occ = 0.0
        wsum = 0.0
        for dx, dy, dz in dirs:
            hit = tree.ray_cast(p, t * dx + bt * dy + n * dz, REACH)
            wsum += dz
            if hit[0] is not None:
                occ += dz * (1.0 - hit[3] / REACH) ** 0.5
        ao = max(0.1, 1.0 - 0.95 * occ / wsum) ** 1.2
        col.data[i].color = (ao, ao, ao, 1.0)
    me.color_attributes.active_color = col
    me.color_attributes.render_color_index = 0
    total += len(me.vertices)

# Empties tell the page where things are: at_<bone> is a bone's pivot, mk_<name> a marker.
# The page reads pivots from these, never from the meshes, so the file can be compressed.
for name, p in [("mk_" + k, v) for k, v in MARKS.items()] + [("at_" + k, Vector(v)) for k, v in REST.items()]:
    e = bpy.data.objects.new(name, None)
    e.location = p
    scene.collection.objects.link(e)

tris = sum(len(p.vertices) - 2 for ob in objects for p in ob.data.polygons)
print(f"BUILD verts={total} tris={tris} objects={len(objects)} marks={len(MARKS)}")

os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, "apex.glb"), export_format="GLB", export_yup=False, export_apply=True,
    export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT",
    export_texcoords=False, export_normals=True, export_cameras=False, export_lights=False, export_animations=False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "apex.blend"))
print("WROTE", os.path.getsize(os.path.join(OUT, "apex.glb")), "bytes")
