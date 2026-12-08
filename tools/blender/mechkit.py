"""Modelling kit for build_mech.py: materials, primitives, curved shell plates and the
small mechanical parts (brakes, pistons, dampers, thrusters). Needs Blender's Python."""

import bpy, bmesh, math, bisect
from math import radians as rad, sin, cos, pi
from mathutils import Vector, Matrix, Euler

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials

def material(name, color, metallic, rough, emission=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1)
        b.inputs["Emission Strength"].default_value = 5
    return m

MATS = {
    "armour": material("armour", (0.012, 0.013, 0.016), 0.55, 0.3),
    "gold": material("gold", (0.83, 0.57, 0.16), 1.0, 0.3),
    "red": material("red", (0.55, 0.02, 0.03), 0.4, 0.35),
    "steel": material("steel", (0.42, 0.44, 0.48), 1.0, 0.42),
    "satin": material("satin", (0.02, 0.021, 0.025), 0.3, 0.6),
    "frame": material("frame", (0.045, 0.047, 0.055), 0.85, 0.55),
    "chrome": material("chrome", (0.86, 0.87, 0.9), 1.0, 0.12),
    "rubber": material("rubber", (0.01, 0.01, 0.011), 0.0, 0.85),
    "visor": material("visor", (1.0, 0.7, 0.22), 1.0, 0.05),
    "paint": material("paint", (0.9, 0.9, 0.88), 0.0, 0.5),
    "glow": material("glow", (1, 0.8, 0.4), 0, 0.4, (1, 0.72, 0.25)),
    "lampRed": material("lampRed", (1, 0.1, 0.1), 0, 0.4, (1, 0.08, 0.08)),
    "lampRain": material("lampRain", (1, 0.1, 0.1), 0, 0.4, (1, 0.08, 0.08)),
    "lampGreen": material("lampGreen", (0.5, 1, 0.2), 0, 0.4, (0.45, 1, 0.15)),
}

# ---------------------------------------------------------------- small helpers

def take(bm, into):
    """Move the geometry of bm into another bmesh, keeping material indices."""
    me = bpy.data.meshes.new("part")
    bm.to_mesh(me)
    bm.free()
    into.from_mesh(me)
    bpy.data.meshes.remove(me)

def evaluated(datablock):
    """The mesh Blender makes from a curve, text or modified object."""
    ob = bpy.data.objects.new("tmp", datablock)
    scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return bm

def modified(bm, mods):
    """Run a bmesh through a stack of Blender modifiers."""
    me = bpy.data.meshes.new("tmp")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("tmp", me)
    scene.collection.objects.link(ob)
    for kind, props in mods:
        m = ob.modifiers.new(kind, kind)
        for k, v in props.items():
            setattr(m, k, v)
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    out = bmesh.new()
    out.from_mesh(me2)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.meshes.remove(me2)
    return out

def move(bm, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm.transform(Matrix.Translation(Vector(loc)) @ Euler(rot, "XYZ").to_matrix().to_4x4())
    return bm

def basis(x, y, z, o):
    """A matrix whose columns are the given axes, placed at o."""
    M = Matrix.Identity(4)
    for i, v in enumerate((x, y, z)):
        M[0][i], M[1][i], M[2][i] = v.x, v.y, v.z
    M[0][3], M[1][3], M[2][3] = o.x, o.y, o.z
    return M

def mirrored(bm):
    """A copy reflected to the other side of the body."""
    other = bm.copy()
    other.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    bmesh.ops.reverse_faces(other, faces=other.faces[:])
    return other

def bevel(bm, w=0.012, seg=2, angle=30):
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > rad(angle)]
    if edges and w > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=w, segments=seg, affect="EDGES", profile=0.5, clamp_overlap=True)
    return bm

def stripe_region(bm, faces, border=0.024, sw=0.008, index=1):
    """A coach line: a margin, then a thin band in a second material, round a patch of faces."""
    faces = list(faces)
    if not faces:
        return
    first = bmesh.ops.inset_region(bm, faces=faces, thickness=border, use_even_offset=True, use_boundary=True)
    ring = set(first["faces"])
    inner = [f for f in faces if f.is_valid and f not in ring]
    second = bmesh.ops.inset_region(bm, faces=inner, thickness=sw, use_even_offset=True, use_boundary=True)
    for f in second["faces"]:
        f.material_index = index

# ---------------------------------------------------------------- primitives

def ring(y, w, d, c=0.04, ox=0.0, oz=0.0, front=1.0, back=1.0):
    """A rectangle with cut corners, flat at height y. w, d are half sizes in x and z.
    front and back scale the width at the -z and +z edges, for wedges."""
    wf = max(0.004, w * front)
    wb = max(0.004, w * back)
    cz = min(c, d * 0.9)
    cf = min(c, wf * 0.9)
    cb = min(c, wb * 0.9)
    return [
        (ox + wf, y, oz - (d - cz)), (ox + wb, y, oz + (d - cz)),
        (ox + wb - cb, y, oz + d), (ox - (wb - cb), y, oz + d),
        (ox - wb, y, oz + (d - cz)), (ox - wf, y, oz - (d - cz)),
        (ox - (wf - cf), y, oz - d), (ox + wf - cf, y, oz - d),
    ]

def loft(sections):
    """Skin a stack of same-sized point loops into a closed solid."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in s] for s in sections]
    n = len(sections[0])
    for k in range(len(sections) - 1):
        a, b = vs[k], vs[k + 1]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    bm.faces.new(list(reversed(vs[0])))
    bm.faces.new(vs[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0012)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm

def prism(*rings):
    return loft(list(rings))

def box(w, h, d):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.transform(Matrix.Diagonal((w, h, d, 1)))
    return bm

def cyl(r, h, seg=24, r2=None, axis="y"):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    if axis == "y":
        bm.transform(Matrix.Rotation(-pi / 2, 4, "X"))
    elif axis == "x":
        bm.transform(Matrix.Rotation(pi / 2, 4, "Y"))
    return bm

def rod(p0, p1, r, seg=12, r2=None):
    """A cylinder from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bm.transform(Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4())
    return bm

def sphere(r, u=20, v=12, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r)
    bm.transform(Matrix.Rotation(-pi / 2, 4, "X"))
    bm.transform(Matrix.Diagonal((*scale, 1)))
    return bm

def turned(profile, steps=24):
    """Spin a list of (radius, y) points round the y axis."""
    bm = bmesh.new()
    vs = [bm.verts.new((r, y, 0)) for r, y in profile]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 1, 0), angle=2 * pi, steps=steps, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0008)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm

def tube(points, r, res=2):
    """A smooth hose through the given points."""
    cu = bpy.data.curves.new("hose", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.resolution_u = 6
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    bm = evaluated(cu)
    bpy.data.curves.remove(cu)
    return bm

def coil(p0, p1, r, turns, wire):
    """A coil spring from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    n = int(turns * 10)
    cu = bpy.data.curves.new("coil", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = wire
    cu.bevel_resolution = 1
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(n)
    for i, p in enumerate(sp.points):
        t = i / n
        p.co = (r * cos(t * turns * 2 * pi), r * sin(t * turns * 2 * pi), t * d.length, 1)
    bm = evaluated(cu)
    bpy.data.curves.remove(cu)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bm.transform(Matrix.Translation(p0) @ q.to_matrix().to_4x4())
    return bm

def slab(profile, thick, x=0.0):
    """A flat plate cut to a side profile of (z, y) points and given a thickness in x."""
    bm = bmesh.new()
    a = [bm.verts.new((x - thick / 2, y, z)) for z, y in profile]
    b = [bm.verts.new((x + thick / 2, y, z)) for z, y in profile]
    n = len(profile)
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[j], a[i], b[i], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm

def lettering(text, size, P, N, R, depth=0.003):
    """Raised lettering centred at P, facing along N and reading along R."""
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = text
    cu.size = size
    cu.extrude = depth
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.space_character = 1.1
    bm = evaluated(cu)
    bpy.data.curves.remove(cu)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    N, R = Vector(N).normalized(), Vector(R).normalized()
    bm.transform(basis(R, N.cross(R), N, Vector(P)))
    return bm

# ---------------------------------------------------------------- curved surfaces

PARAMS = ("wo", "wi", "df", "db", "ef", "eb", "cx", "cz")

def K(y, w=None, d=None, wo=None, wi=None, df=None, db=None, e=2.5, ef=None, eb=None, cx=0.0, cz=0.0):
    """One cross-section of a limb at height y. wo and wi are the half widths on the outer
    and inner side, df and db the depths to the front and back, ef and eb how square the
    front and back are (2 is an ellipse, higher is boxier, lower comes to a keel)."""
    return dict(y=y, wo=w if wo is None else wo, wi=w if wi is None else wi, df=d if df is None else df,
                db=d if db is None else db, ef=e if ef is None else ef, eb=e if eb is None else eb, cx=cx, cz=cz)

class Surface:
    """A smooth skin through a few cross-sections. Plates are cut from it by angle and height.
    Angles are in degrees round the limb: 0 is the front, 90 the outer side, 180 the back."""

    def __init__(self, keys, frame=None):
        self.keys = sorted(keys, key=lambda k: k["y"])
        self.ys = [k["y"] for k in self.keys]
        self.M = frame or Matrix.Identity(4)
        self.tan = {}
        ys = self.ys
        for name in PARAMS:
            v = [k[name] for k in self.keys]
            m = []
            for i in range(len(v)):
                if i == 0:
                    m.append((v[1] - v[0]) / (ys[1] - ys[0]))
                elif i == len(v) - 1:
                    m.append((v[-1] - v[-2]) / (ys[-1] - ys[-2]))
                else:
                    d0 = (v[i] - v[i - 1]) / (ys[i] - ys[i - 1])
                    d1 = (v[i + 1] - v[i]) / (ys[i + 1] - ys[i])
                    m.append(0.0 if d0 * d1 <= 0 else 2 * d0 * d1 / (d0 + d1))
            self.tan[name] = m

    def params(self, y):
        ys = self.ys
        y = min(max(y, ys[0]), ys[-1])
        i = max(0, min(len(ys) - 2, bisect.bisect_right(ys, y) - 1))
        h = ys[i + 1] - ys[i]
        t = (y - ys[i]) / h
        h00 = 2 * t ** 3 - 3 * t ** 2 + 1
        h10 = t ** 3 - 2 * t ** 2 + t
        h01 = -2 * t ** 3 + 3 * t ** 2
        h11 = t ** 3 - t ** 2
        return {n: h00 * self.keys[i][n] + h10 * h * self.tan[n][i] + h01 * self.keys[i + 1][n] + h11 * h * self.tan[n][i + 1] for n in PARAMS}

    def point(self, a, y, o=0.0):
        p = self.params(y)
        s, c = sin(rad(a)), cos(rad(a))
        e = p["ef"] if c > 0 else p["eb"]
        w = max(0.002, (p["wo"] if s > 0 else p["wi"]) + o)
        d = max(0.002, (p["df"] if c > 0 else p["db"]) + o)
        x = p["cx"] + w * math.copysign(abs(s) ** (2 / e), s)
        z = p["cz"] - d * math.copysign(abs(c) ** (2 / e), c)
        return self.M @ Vector((x, y, z))

    def frame(self, a, y, o=0.0):
        """Position, outward normal, and the two directions along the skin at a point."""
        P = self.point(a, y, o)
        Ta = (self.point(a + 1.5, y, o) - self.point(a - 1.5, y, o)).normalized()
        Ty = (self.point(a, y + 0.01, o) - self.point(a, y - 0.01, o)).normalized()
        N = Ty.cross(Ta).normalized()
        p = self.params(y)
        if N.dot(P - self.M @ Vector((p["cx"], y, p["cz"]))) < 0:
            N = -N
        return P, N, Ta, Ty

def plate(surf, a0, a1, y0, y1, o=0.04, th=0.03, nu=None, nv=None, s0=0.0, s1=0.0, c0=0.0, c1=0.0,
          ta0=0.0, ta1=0.0, cp=1.0, stripe=True, border=0.024, sw=0.008, bev=0.008, inner=False):
    """A curved shell plate cut from a surface between two angles and two heights.
    s0, s1 slant the bottom and top edges. c0, c1 push their middles out into a point.
    ta0, ta1 move the two side edges at the top, so the plate can taper. cp rounds the
    point: 1 is a straight chevron, 2 a smooth arc. Plates are open at the back, which
    is fine against the frame. Pass inner=True for one whose underside can be seen."""
    if y0 > y1:
        y0, y1, s0, s1, c0, c1 = y1, y0, s1, s0, c1, c0
    if a0 > a1:
        a0, a1, ta0, ta1 = a1, a0, ta1, ta0
        s0, s1 = -s0, -s1
    nu = nu or max(2, int(abs(a1 - a0) / 13) + 1)
    if (c0 or c1) and nu % 2:
        nu += 1
    nv = nv or max(2, int(abs(y1 - y0) / 0.13) + 1)
    bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        v = j / nv
        row = []
        for i in range(nu + 1):
            u = i / nu
            k = 2 * u - 1
            lo = a0 + ta0 * v
            hi = a1 + ta1 * v
            yb = y0 + s0 * k + c0 * (1 - abs(k) ** cp)
            yt = y1 + s1 * k + c1 * (1 - abs(k) ** cp)
            row.append(bm.verts.new(surf.point(lo + (hi - lo) * u, yb + (yt - yb) * v, o)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.normal_update()
    P, N, _, _ = surf.frame((a0 + a1) / 2, (y0 + y1) / 2, o)
    mid = min(bm.faces, key=lambda f: (f.calc_center_median() - P).length)
    if mid.normal.dot(N) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    if stripe:
        stripe_region(bm, bm.faces[:], border, sw)
    mods = [("SOLIDIFY", dict(thickness=th, offset=-1, use_rim=True, use_rim_only=not inner))]
    if bev:
        mods.append(("BEVEL", dict(width=bev, segments=2, limit_method="ANGLE", angle_limit=rad(50))))
    return modified(bm, mods)

def wrap(surf, y0, y1, o=0.0, n=28, nv=None, cap=True):
    """The whole skin between two heights, closed into a solid."""
    nv = nv or max(1, int(abs(y1 - y0) / 0.12) + 1)
    secs = [[surf.point(-180 + 360 * i / n, y0 + (y1 - y0) * j / nv, o) for i in range(n)] for j in range(nv + 1)]
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in s] for s in secs]
    for k in range(nv):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((vs[k][i], vs[k + 1][i], vs[k + 1][j], vs[k][j]))
    if cap:
        bm.faces.new(list(reversed(vs[0])))
        bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm

# ---------------------------------------------------------------- bones

class Bone:
    """Collects the parts that ride on one bone. Geometry is in the bone's own frame."""

    def __init__(self, name, rest):
        self.name = name
        self.rest = Vector(rest)
        self.bm = bmesh.new()
        self.slots = []

    def slot(self, m):
        if m not in self.slots:
            self.slots.append(m)
        return self.slots.index(m)

    def add(self, bm, mats=("armour",), loc=None, rot=None, both=False):
        if loc is not None or rot is not None:
            move(bm, loc or (0, 0, 0), rot or (0, 0, 0))
        parts = [bm, mirrored(bm)] if both else [bm]
        idx = [self.slot(m) for m in mats]
        for part in parts:
            nf = len(self.bm.faces)
            take(part, self.bm)
            self.bm.faces.ensure_lookup_table()
            for f in self.bm.faces[nf:]:
                f.material_index = idx[min(f.material_index, len(idx) - 1)]
        return self

    def part(self, bm, mat, bev=0.008, loc=None, rot=None, both=False):
        if bev:
            bevel(bm, bev)
        return self.add(bm, (mat,), loc, rot, both)

    def plate(self, surf, a0, a1, y0, y1, mat="armour", line="gold", both=False, **kw):
        return self.add(plate(surf, a0, a1, y0, y1, **kw), (mat, line), both=both)

    def wrap(self, surf, y0, y1, mat="frame", **kw):
        return self.add(wrap(surf, y0, y1, **kw), (mat,))

    def flat(self, bm, mat="armour", bev=0.012, stripe=True, min_area=0.02, both=False, loc=None, rot=None):
        """A flat-faced plate: bevelled, with a coach line on each large face."""
        bevel(bm, bev)
        if stripe:
            for f in [f for f in bm.faces if f.calc_area() > min_area]:
                ctr = f.calc_center_median()
                if min((v.co - ctr).length for v in f.verts) > 0.05:
                    stripe_region(bm, [f], 0.02, 0.007)
        return self.add(bm, (mat, "gold"), loc, rot, both)

def brake(bone, at, r=0.19, side=1, caliper=0.6):
    """A drilled disc on a gold hub with a red caliper. The axle runs along x."""
    x, y, z = at
    bone.part(cyl(r, 0.022, 36, axis="x"), "steel", 0.004, loc=at)
    bone.part(cyl(r * 0.5, 0.05, 20, axis="x"), "gold", 0.006, loc=(x + side * 0.006, y, z))
    bone.part(cyl(r * 0.22, 0.07, 12, axis="x"), "frame", 0.004, loc=(x + side * 0.008, y, z))
    n = 12
    for i in range(n):
        a = i / n * 2 * pi
        for rr in (0.64, 0.84):
            b = a + (0.26 if rr > 0.7 else 0)
            bone.part(cyl(0.011, 0.026, 6, axis="x"), "frame", 0, loc=(x, y + sin(b) * r * rr, z + cos(b) * r * rr))
    for i in range(5):
        a = i / 5 * 2 * pi
        bone.part(cyl(0.012, 0.064, 6, axis="x"), "steel", 0, loc=(x + side * 0.006, y + sin(a) * r * 0.34, z + cos(a) * r * 0.34))
    cal = prism(ring(-0.075, 0.034, 0.05, 0.014), ring(0.075, 0.034, 0.05, 0.014))
    bevel(cal, 0.009)
    move(cal, (x + side * 0.004, y + cos(caliper) * r * 0.84, z + sin(caliper) * r * 0.84), (caliper, 0, 0))
    bone.add(cal, ("red",))

def piston(bone, p0, p1, r=0.024):
    p0, p1 = Vector(p0), Vector(p1)
    bone.part(rod(p0, p0.lerp(p1, 0.56), r, 12), "frame", 0.003)
    bone.part(rod(p0.lerp(p1, 0.5), p1, r * 0.55, 10), "chrome", 0)
    bone.part(rod(p0.lerp(p1, 0.52), p0.lerp(p1, 0.57), r * 1.18, 12), "gold", 0)
    bone.part(sphere(r * 1.25, 10, 6), "steel", 0, loc=p0)
    bone.part(sphere(r * 1.1, 10, 6), "steel", 0, loc=p1)

def damper(bone, p0, p1, r=0.04):
    """A coil-over shock: chrome shaft, red spring, steel collars."""
    p0, p1 = Vector(p0), Vector(p1)
    bone.part(rod(p0, p1, r * 0.42, 10), "chrome", 0)
    bone.part(rod(p0, p0.lerp(p1, 0.14), r * 1.15, 12), "steel", 0.003)
    bone.part(rod(p0.lerp(p1, 0.86), p1, r * 1.15, 12), "steel", 0.003)
    bone.add(coil(p0.lerp(p1, 0.14), p0.lerp(p1, 0.86), r, 7, r * 0.2), ("red",))

def bolts(bone, points, axis="z", r=0.011, mat="gold"):
    for p in points:
        bone.part(cyl(r, 0.012, 6, axis=axis), mat, 0, loc=p)

def bolt_at(bone, surf, a, y, o, r=0.011, mat="gold"):
    P, N, _, _ = surf.frame(a, y, o)
    b = cyl(r, 0.012, 6, axis="z")
    b.transform(basis(N.orthogonal().normalized(), N.cross(N.orthogonal()).normalized(), N, P))
    bone.add(b, (mat,))

def stud_at(bone, surf, a, y, o, r=0.014, h=0.034, mat="gold"):
    """A spike standing out of a surface."""
    P, N, _, _ = surf.frame(a, y, o)
    b = bmesh.new()
    bmesh.ops.create_cone(b, cap_ends=True, segments=8, radius1=r, radius2=r * 0.25, depth=h)
    side = N.orthogonal().normalized()
    b.transform(basis(side, N.cross(side).normalized(), N, P + N * h * 0.5))
    bone.add(b, (mat,))

def vent_at(bone, surf, a, y, o, w, h, n, depth=0.02):
    """A row of slats in a dark recess, laid on a surface."""
    P, N, Ta, Ty = surf.frame(a, y, o)
    g = bmesh.new()
    back = box(w, h, 0.004)
    for f in back.faces:
        f.material_index = 1
    take(back, g)
    for i in range(n):
        s = box(w * 0.94, h / n * 0.42, depth)
        move(s, (0, -h / 2 + (i + 0.5) * h / n, depth / 2), (-0.5, 0, 0))
        take(s, g)
    side = Ty.cross(N).normalized()
    g.transform(basis(side, Ty, N, P))
    bone.add(g, ("steel", "rubber"))

BELL = [(0.05, -0.02), (0.095, -0.2), (0.118, -0.3), (0.132, -0.305), (0.108, -0.19), (0.075, -0.02), (0.07, 0.09), (0.04, 0.1)]

def thruster(bone, at, rot, s=1.0):
    bone.add(move(turned([(r * s, y * s) for r, y in BELL], 28), at, rot), ("steel",))
    rim = turned([(0.118 * s, -0.292 * s), (0.136 * s, -0.297 * s), (0.14 * s, -0.31 * s), (0.132 * s, -0.318 * s), (0.118 * s, -0.31 * s)], 28)
    bone.add(move(rim, at, rot), ("gold",))
    bone.add(move(turned([(0.001, -0.03 * s), (0.05 * s, -0.03 * s), (0.094 * s, -0.2 * s)], 20), at, rot), ("chrome",))
    for i in range(3):
        collar = turned([(0.082 * s, -i * 0.03 * s), (0.092 * s, (-0.007 - i * 0.03) * s), (0.082 * s, (-0.014 - i * 0.03) * s)], 20)
        bone.add(move(collar, at, rot), ("frame",))

