"""Fabrika makineleri için ortak Blender yardımcıları: enum, mesh kurucular, düğüm birleştirme, UV.

Blender 5.x arka planda (--background --factory-startup) çalışır. Birim metre, Z yukarı, makinenin önü -Y.
glTF'e +Y yukarı aktarılınca Blender (x, y, z) -> Three.js (x, z, -y) olur; yani ön yüz Three.js'te +Z'ye bakar.

Her parça nesnesi `dugum` özelliğiyle bir web düğümüne (GLB node) atanır; `dugumleri_birlestir` aynı düğümün
parçalarını değiştiricileri uygulayarak tek mesh'te toplar (az çizim çağrısı) ve pivotunu ayarlar.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- enum


def enum_sec(sahip, ozellik, *istenen):
    ogeler = [i.identifier for i in sahip.bl_rna.properties[ozellik].enum_items]
    for w in istenen:
        if w in ogeler:
            return w
    for w in istenen:
        for i in ogeler:
            if w.lower() == i.lower() or w.lower() in i.lower():
                return i
    raise ValueError(f"{sahip.bl_rna.identifier}.{ozellik}: {istenen} yok; olanlar {ogeler}")


def enum_ata(sahip, ozellik, *istenen):
    setattr(sahip, ozellik, enum_sec(sahip, ozellik, *istenen))


def soket(liste, *adlar):
    for a in adlar:
        for s in liste:
            if s.identifier == a and s.enabled:
                return s
    for a in adlar:
        for s in liste:
            if s.name == a:
                return s
    raise KeyError(f"soket yok: {adlar} / {[s.identifier for s in liste]}")


# ---------------------------------------------------------------- sahne


def sahneyi_temizle():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for koleksiyon in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for x in list(koleksiyon):
            koleksiyon.remove(x)


def koleksiyon(ad):
    c = bpy.data.collections.get(ad)
    if not c:
        c = bpy.data.collections.new(ad)
        bpy.context.scene.collection.children.link(c)
    return c


KOL = {"ad": "CNC"}


def _kol():
    return koleksiyon(KOL["ad"])


# ---------------------------------------------------------------- mesh kurucular


def _bm_nesne(ad, bm, mat, dugum, pah=0.0, parca=2, aci=32, sabit_uv=False, yumusak=True):
    me = bpy.data.meshes.new(ad)
    bm.to_mesh(me)
    bm.free()
    mats = mat if isinstance(mat, (list, tuple)) else [mat]
    for m in mats:
        me.materials.append(m)
    if yumusak:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if "UVMap" not in me.uv_layers:
        me.uv_layers.new(name="UVMap")
    ob = bpy.data.objects.new(ad, me)
    _kol().objects.link(ob)
    ob["dugum"] = dugum
    ob["sabit_uv"] = bool(sabit_uv)
    if pah > 0:
        md = ob.modifiers.new("Pah", "BEVEL")
        md.width = pah
        md.segments = parca
        enum_ata(md, "limit_method", "ANGLE")
        md.angle_limit = math.radians(aci)
        md.harden_normals = True
        try:
            enum_ata(md, "miter_outer", "MITER_ARC")
        except Exception:
            pass
    elif yumusak:
        try:
            me.set_sharp_from_angle(angle=math.radians(aci))
        except Exception:
            pass
    return ob


def _donustur(bm, M):
    if M is not None:
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)


def kutu(ad, x0, x1, y0, y1, z0, z1, mat, dugum, pah=0.004, parca=2, M=None):
    """Eksen hizalı kutu (dünya koordinatı). M verilirse kutu önce kurulur, sonra M ile dönüştürülür."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    S = Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1.0))
    T = Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    bmesh.ops.transform(bm, matrix=T @ S, verts=bm.verts)
    _donustur(bm, M)
    pah = min(pah, 0.45 * min(x1 - x0, y1 - y0, z1 - z0))
    return _bm_nesne(ad, bm, mat, dugum, pah, parca)


def _eksen_M(eksen):
    if eksen == "X":
        return Matrix.Rotation(math.pi / 2, 4, "Y")
    if eksen == "Y":
        return Matrix.Rotation(-math.pi / 2, 4, "X")
    return Matrix.Identity(4)


def silindir(ad, merkez, r, h, mat, dugum, eksen="Z", seg=32, r2=None, pah=0.0, parca=2, M=None):
    """merkez: silindirin orta noktası; eksen boyunca h uzunluk. r2 verilirse koni."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(merkez)) @ _eksen_M(eksen), verts=bm.verts)
    _donustur(bm, M)
    return _bm_nesne(ad, bm, mat, dugum, min(pah, 0.3 * r, 0.3 * h), parca)


def altigen(ad, merkez, r, h, mat, dugum, eksen="Z", pah=0.0008, M=None):
    return silindir(ad, merkez, r, h, mat, dugum, eksen=eksen, seg=6, pah=pah, parca=1, M=M)


def profil(ad, noktalar, d0, d1, mat, dugum, duzlem="XZ", pah=0.003, parca=2, M=None):
    """2B profil (CCW) -> ekstrüzyon. duzlem 'XZ': noktalar (x, z), derinlik y'de d0..d1; 'YZ': (y, z), x'te;
    'XY': (x, y), z'de."""
    bm = bmesh.new()
    alt, ust = [], []
    for a, b in noktalar:
        if duzlem == "XZ":
            alt.append(bm.verts.new((a, d0, b)))
            ust.append(bm.verts.new((a, d1, b)))
        elif duzlem == "YZ":
            alt.append(bm.verts.new((d0, a, b)))
            ust.append(bm.verts.new((d1, a, b)))
        else:
            alt.append(bm.verts.new((a, b, d0)))
            ust.append(bm.verts.new((a, b, d1)))
    n = len(noktalar)
    bm.faces.new(alt)
    bm.faces.new(list(reversed(ust)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((alt[i], alt[j], ust[j], ust[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _donustur(bm, M)
    return _bm_nesne(ad, bm, mat, dugum, pah, parca)


def kure(ad, merkez, r, mat, dugum, u=16, v=10, olcek=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(merkez)) @ Matrix.Diagonal((*olcek, 1)), verts=bm.verts)
    return _bm_nesne(ad, bm, mat, dugum)


def duzlem(ad, merkez, gen, yuk, mat, dugum, normal="-Y", uv=(0, 0, 1, 1)):
    """Etiket/çıkartma için tek dörtgen. normal yüzün baktığı yön; uv (u0, v0, u1, v1) atlas bölgesi."""
    bm = bmesh.new()
    g, h = gen / 2, yuk / 2
    # yerel: x sağ, z yukarı, yüz -Y'ye bakar
    vs = [bm.verts.new(p) for p in ((-g, 0, -h), (g, 0, -h), (g, 0, h), (-g, 0, h))]
    f = bm.faces.new(vs)
    uvl = bm.loops.layers.uv.new("UVMap")
    u0, v0, u1, v1 = uv
    for loop, (uu, vv) in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
        loop[uvl].uv = (uu, vv)
    R = {
        "-Y": Matrix.Identity(4),
        "+Y": Matrix.Rotation(math.pi, 4, "Z"),
        "+X": Matrix.Rotation(math.pi / 2, 4, "Z"),
        "-X": Matrix.Rotation(-math.pi / 2, 4, "Z"),
        "+Z": Matrix.Rotation(math.pi / 2, 4, "X"),
    }[normal]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(merkez)) @ R, verts=bm.verts)
    return _bm_nesne(ad, bm, mat, dugum, sabit_uv=True, yumusak=False)


def tup(ad, noktalar, r, mat, dugum, cozunurluk=4, egri=True):
    """Kablo/hortum: noktalardan geçen eğri, bevel ile tüp, mesh'e çevrilir."""
    cu = bpy.data.curves.new(ad + "_egri", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = cozunurluk
    cu.use_fill_caps = True
    cu.resolution_u = 10
    if egri:
        sp = cu.splines.new("BEZIER")
        sp.bezier_points.add(len(noktalar) - 1)
        for bp, p in zip(sp.bezier_points, noktalar):
            bp.co = p
            enum_ata(bp, "handle_left_type", "AUTO")
            enum_ata(bp, "handle_right_type", "AUTO")
    else:
        sp = cu.splines.new("POLY")
        sp.points.add(len(noktalar) - 1)
        for pt, p in zip(sp.points, noktalar):
            pt.co = (*p, 1)
    tmp = bpy.data.objects.new(ad + "_tmp", cu)
    _kol().objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return _bm_nesne(ad, bm, mat, dugum)


def yazi(ad, metin, konum, boy, mat, dugum, kalinlik=0.0015, normal="-Y", hiza="CENTER"):
    """Kabartma yazı (mesh'e çevrilir). konum: yazı tabanının ortası; yüz normal yönüne bakar."""
    cu = bpy.data.curves.new(ad + "_yazi", "FONT")
    cu.body = metin
    cu.size = boy
    cu.extrude = kalinlik / 2
    enum_ata(cu, "align_x", hiza)
    tmp = bpy.data.objects.new(ad + "_tmp", cu)
    _kol().objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    # yazı XY düzleminde, +Z'ye bakar -> -Y'ye baksın
    R = {
        "-Y": Matrix.Rotation(math.pi / 2, 4, "X"),
        "+X": Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"),
        "-X": Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"),
    }[normal]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(konum)) @ R, verts=bm.verts)
    return _bm_nesne(ad, bm, mat, dugum, yumusak=False)


# ---------------------------------------------------------------- UV ve birleştirme


def kutu_uv(me, M, olcek=2.0):
    """Dünya koordinatında baskın eksene göre kutu izdüşümü: dokular tüm parçalarda aynı metre/tekrar oranında.
    olcek: metre başına doku tekrarı."""
    uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    co = [M @ v.co for v in me.vertices]
    Mn = M.to_3x3().inverted().transposed()
    veri = [0.0] * (len(me.loops) * 2)
    for p in me.polygons:
        n = Mn @ p.normal
        ax = max(range(3), key=lambda k: abs(n[k]))
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            if ax == 0:
                a, b = c.y * (1 if n.x > 0 else -1), c.z
            elif ax == 1:
                a, b = c.x * (-1 if n.y > 0 else 1), c.z
            else:
                a, b = c.x, c.y
            veri[li * 2] = a * olcek
            veri[li * 2 + 1] = b * olcek
    uv.data.foreach_set("uv", veri)


def dugumleri_birlestir(pivotlar, ebeveynler, kok_ad="CNC"):
    """Aynı `dugum` değerine sahip parçaları değiştiricileri uygulayıp tek nesnede toplar.
    pivotlar: {dugum: (x, y, z)} hareketli düğümlerin dönme/kayma merkezi (verilmeyenler 0,0,0).
    ebeveynler: {dugum: ust_dugum}. Kök boş nesne `kok_ad` altında hiyerarşi kurar."""
    dg = bpy.context.evaluated_depsgraph_get()
    gruplar = {}
    for ob in list(_kol().objects):
        if ob.type != "MESH" or "dugum" not in ob:
            continue
        gruplar.setdefault(ob["dugum"], []).append(ob)

    kok = bpy.data.objects.new(kok_ad, None)
    _kol().objects.link(kok)
    sonuc = {}
    for ad, obs in gruplar.items():
        for ob in obs:
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            me.transform(ob.matrix_world)
            if not ob["sabit_uv"]:
                kutu_uv(me, Matrix.Identity(4), ob.get("uv_olcek", 2.0))
            eski = ob.data
            ob.modifiers.clear()
            ob.data = me
            ob.matrix_world = Matrix.Identity(4)
            if eski.users == 0:
                bpy.data.meshes.remove(eski)
        hedef = obs[0]
        if len(obs) > 1:
            with bpy.context.temp_override(active_object=hedef, selected_editable_objects=obs, object=hedef):
                bpy.ops.object.join()
        hedef.name = ad
        hedef.data.name = ad
        p = Vector(pivotlar.get(ad, (0, 0, 0)))
        hedef.data.transform(Matrix.Translation(-p))
        hedef.location = p
        sonuc[ad] = hedef
    dg.update()
    for ad, ob in sonuc.items():
        ust = sonuc.get(ebeveynler.get(ad)) if ebeveynler.get(ad) else kok
        dunya = ob.matrix_world.copy()
        ob.parent = ust
        ob.matrix_parent_inverse = ust.matrix_world.inverted()
        ob.matrix_world = dunya
    return kok, sonuc


def gpu_kur(sc):
    """Cycles'ı varsa OptiX, yoksa CUDA GPU'ya alır; GPU yoksa CPU. Döndürür: aygıt açıklaması."""
    cp = bpy.context.preferences.addons["cycles"].preferences
    for tip in ("OPTIX", "CUDA"):
        try:
            cp.compute_device_type = tip
        except TypeError:
            continue
        cp.get_devices()
        aygit = [d for d in cp.devices if d.type == tip]
        if aygit:
            for d in cp.devices:
                d.use = d.type == tip
            sc.cycles.device = "GPU"
            return f"{tip}: " + ", ".join(d.name for d in aygit)
    sc.cycles.device = "CPU"
    return "CPU"
