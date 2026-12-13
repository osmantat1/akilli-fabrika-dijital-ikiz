"""Makine/salon: ortam kapatma (AO) bake + zemin gölgesi bake + GLB dışa aktarım.

Çalıştırma (cnc.py sonrası):
  blender --background --factory-startup scripts/fabrika-blender/cnc.blend \
      --python scripts/fabrika-blender/aktar.py -- kok=CNC ad=cnc ao=2048 ornek=384 golge=1
  kok: kök boş nesne ve düğüm öneki; ad: çıktı dosya adı; golge=0 zemin gölgesi düzlemi kurmaz (salon, hat).
Ardından sıkıştırma (Node, site kökünde):
  npx gltf-transform meshopt scripts/fabrika-blender/cikti/<ad>-ham.glb public/fabrika/<ad>.glb
(uret.sh hepsini sırayla yapar.)

Yöntem:
- Her mesh'e ikinci UV ("UVisik") açılır; tüm düğümler TEK atlasa birlikte paketlenir (çakışma yok).
- Cycles AO bake bu atlasa yapılır. `bake_gizle` işaretli düğümler (kapılar, tel kafesler) ilk geçişte gizlenir ki
  iç kısım açıkken de doğru kararsın ve kafes gölgesi dolu duvar gibi düşmesin; ikinci geçişte kendileri bake edilir.
- AO, glTF occlusionTexture olarak (texCoord 1) her malzemeye bağlanır ("glTF Material Output" düğüm grubu).
  Three.js bunu aoMap olarak kullanır: yalnız ortam/dolaylı ışığı kısar, doğrudan ışık ve arıza rengi canlı kalır.
- Zemin gölgesi ayrı bir düzleme (<KOK>_golge) alfa doku olarak bake edilir.
"""

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402

from ortak import gpu_kur, soket  # noqa: E402

BURASI = os.path.dirname(os.path.abspath(__file__))
CIKTI = os.path.join(BURASI, "cikti")
URETILEN = os.path.join(BURASI, "varliklar", "uretilen")
os.makedirs(CIKTI, exist_ok=True)

arg = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
A = dict(a.split("=", 1) for a in arg if "=" in a)
KOK = A.get("kok", "CNC")
AD = A.get("ad", KOK.lower())
AO_N = int(A.get("ao", 2048))
ORNEK = int(A.get("ornek", 384))
GOLGE = A.get("golge", "1") == "1"

sc = bpy.context.scene
sc.render.engine = "CYCLES"
print("AYGIT", gpu_kur(sc))
sc.cycles.samples = ORNEK
sc.cycles.use_denoising = False

kok = bpy.data.objects[KOK]
meshler = [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith(KOK + "_")]
kapilar = [o for o in meshler if o.get("bake_gizle") or o.name.startswith(KOK + "_kapi")]

# ---------------------------------------------------------------- ışık UV'si (ortak atlas)
t0 = time.time()
for o in meshler:
    me = o.data
    uv = me.uv_layers.get("UVisik") or me.uv_layers.new(name="UVisik")
    me.uv_layers.active = uv
for o in bpy.data.objects:
    o.select_set(o in meshler)
bpy.context.view_layer.objects.active = meshler[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
try:
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, margin=0.0025)
except TypeError:
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0025)
bpy.ops.object.mode_set(mode="OBJECT")
print(f"UV atlas: {time.time() - t0:.1f} sn")

# ---------------------------------------------------------------- AO bake
ao = bpy.data.images.new("isik_ao", AO_N, AO_N, alpha=False, float_buffer=False)
ao.colorspace_settings.name = "Non-Color"
mats = {m for o in meshler for m in o.data.materials if m}
for m in mats:
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.name = "bake_hedef"
    t.image = ao
    nt.nodes.active = t
if sc.world is None:
    sc.world = bpy.data.worlds.new("bos")
sc.world.light_settings.distance = 0.55

bk = sc.render.bake
bk.margin = 6
try:
    bk.margin_type = "EXTEND"
except Exception:
    pass


def bake(hedefler, temizle):
    for o in bpy.data.objects:
        o.select_set(o in hedefler)
    bpy.context.view_layer.objects.active = hedefler[0]
    bk.use_clear = temizle
    bpy.ops.object.bake(type="AO", margin=6, use_clear=temizle)


t0 = time.time()
for k in kapilar:
    k.hide_render = True
bake([o for o in meshler if o not in kapilar], True)
for k in kapilar:
    k.hide_render = False
if kapilar:
    bake(kapilar, False)
t_ao = time.time() - t0
print(f"AO bake {AO_N}px {ORNEK} örnek: {t_ao:.1f} sn")

# hafif yumuşatma (bake gürültüsü) — 3x3 kutu filtresi, ada kenarlarını taşırmadan (margin zaten var)
px = np.empty(AO_N * AO_N * 4, np.float32)
ao.pixels.foreach_get(px)
a = px.reshape(AO_N, AO_N, 4)
g = a[..., 0]
p = np.pad(g, 1, mode="edge")
g2 = sum(p[1 + dy : 1 + dy + AO_N, 1 + dx : 1 + dx + AO_N] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
# çok koyu köşeleri biraz aç (webde aoMapIntensity ile ayrıca ayarlanır)
g2 = np.clip(g2, 0.0, 1.0) ** 0.85
a[..., 0] = a[..., 1] = a[..., 2] = g2
a[..., 3] = 1
ao.pixels.foreach_set(a.ravel())
ao.filepath_raw = os.path.join(URETILEN, "isik_ao.png")
ao.file_format = "PNG"
ao.save()

for m in mats:
    n = m.node_tree.nodes.get("bake_hedef")
    if n:
        m.node_tree.nodes.remove(n)

# ---------------------------------------------------------------- glTF occlusion bağlantısı
grp = bpy.data.node_groups.get("glTF Material Output")
if grp is None:
    grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    grp.interface.new_socket(name="Thickness", in_out="INPUT", socket_type="NodeSocketFloat")
for m in mats:
    nt = m.node_tree
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = "UVisik"
    tx = nt.nodes.new("ShaderNodeTexImage")
    tx.image = ao
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    gn = nt.nodes.new("ShaderNodeGroup")
    gn.node_tree = grp
    nt.links.new(uvn.outputs["UV"], tx.inputs["Vector"])
    nt.links.new(tx.outputs["Color"], sep.inputs[0])
    nt.links.new(sep.outputs[0], soket(gn.inputs, "Occlusion"))

t_g = 0.0
if GOLGE:
    # ---------------------------------------------------------------- zemin gölgesi
    G_N = 512
    bm = bmesh.new()
    from mathutils import Vector  # noqa: E402

    xs, ys = [], []
    for o in meshler:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            xs.append(w.x)
            ys.append(w.y)
    gx0, gx1, gy0, gy1 = min(xs) - 0.5, max(xs) + 0.5, min(ys) - 0.5, max(ys) + 0.5
    vs = [bm.verts.new(v) for v in ((gx0, gy0, 0.001), (gx1, gy0, 0.001), (gx1, gy1, 0.001), (gx0, gy1, 0.001))]
    f = bm.faces.new(vs)
    uvl = bm.loops.layers.uv.new("UVMap")
    for loop, uvv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uvl].uv = uvv
    gme = bpy.data.meshes.new(KOK + "_golge")
    bm.to_mesh(gme)
    bm.free()
    golge = bpy.data.objects.new(KOK + "_golge", gme)
    kok.users_collection[0].objects.link(golge)
    golge.parent = kok
    gimg = bpy.data.images.new("golge", G_N, G_N, alpha=True)
    gm = bpy.data.materials.new("golge")
    try:
        gm.use_nodes = True
    except Exception:
        pass
    gb = next(n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    soket(gb.inputs, "Base Color").default_value = (0.8, 0.8, 0.8, 1)
    gt = gm.node_tree.nodes.new("ShaderNodeTexImage")
    gt.image = gimg
    gm.node_tree.nodes.active = gt
    gme.materials.append(gm)
    sc.world.light_settings.distance = 0.9
    t0 = time.time()
    for k in kapilar:
        k.hide_render = False
    bake([golge], True)
    t_g = time.time() - t0
    print(f"Gölge bake {G_N}px: {t_g:.1f} sn")
    gp = np.empty(G_N * G_N * 4, np.float32)
    gimg.pixels.foreach_get(gp)
    gp = gp.reshape(G_N, G_N, 4)
    occ = gp[..., 0]
    # kenarlara doğru sıfıra in (düzlem sınırı görünmesin)
    yy, xx = np.mgrid[0:G_N, 0:G_N] / (G_N - 1)
    kenar = np.clip(np.minimum.reduce([xx, 1 - xx, yy, 1 - yy]) / 0.12, 0, 1)
    alfa = np.clip((1 - occ) * 1.15, 0, 1) ** 1.1 * kenar
    gp[..., 0] = gp[..., 1] = gp[..., 2] = 0
    gp[..., 3] = alfa
    gimg.pixels.foreach_set(gp.ravel())
    gimg.filepath_raw = os.path.join(URETILEN, "golge.png")
    gimg.file_format = "PNG"
    gimg.save()
    # malzeme: renk = doku RGB (siyah), alfa = doku alfa
    gm.node_tree.links.new(gt.outputs["Color"], soket(gb.inputs, "Base Color"))
    gm.node_tree.links.new(gt.outputs["Alpha"], soket(gb.inputs, "Alpha"))
    soket(gb.inputs, "Roughness").default_value = 1.0
    try:
        gm.surface_render_method = "BLENDED"
    except Exception:
        pass

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BURASI, AD + "-bake.blend"))

# ---------------------------------------------------------------- GLB
ham = os.path.join(CIKTI, AD + "-ham.glb")
op = bpy.ops.export_scene.gltf
ozellik = set(op.get_rna_type().properties.keys())
istek = dict(
    filepath=ham, export_format="GLB", use_selection=False, export_apply=True, export_yup=True,
    export_texcoords=True, export_normals=True, export_tangents=False, export_materials="EXPORT",
    export_image_format="WEBP", export_image_quality=82, export_cameras=False, export_lights=False,
    export_extras=False, export_animations=False, export_skins=False, export_morph=False,
)
for o in bpy.data.objects:
    o.select_set(False)
op(**{k: v for k, v in istek.items() if k in ozellik})
print(f"GLB ham: {os.path.getsize(ham) / 1e6:.2f} MB -> {ham}")
print(f"SURE ao={t_ao:.1f} golge={t_g:.1f}")
