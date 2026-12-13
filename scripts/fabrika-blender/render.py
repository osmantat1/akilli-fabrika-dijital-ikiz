"""CNC onay görselleri (Cycles): 3/4 ürün çekimi ve kapı açık detay.

Çalıştırma (cnc.py sonrası):
  blender --background --factory-startup scripts/fabrika-blender/cnc.blend \
      --python scripts/fabrika-blender/render.py -- <cekim> [ornek] [genislik]
  cekim: 34 | kapi        ornek: varsayılan 128        genislik: varsayılan 1600 (16:10)
Çıktı: scripts/_visual-check-shots/fabrika-pilot/cnc-<cekim>.png
Sahne yalnız render içindir (zemin, HDRI, ışık); .blend'e geri yazılmaz.
"""

import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from ortak import enum_ata, soket  # noqa: E402

BURASI = os.path.dirname(os.path.abspath(__file__))
VARLIK = os.path.join(BURASI, "varliklar")
CIKTI = os.path.normpath(os.path.join(BURASI, "..", "_visual-check-shots", "fabrika-pilot"))

arg = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
CEKIM = arg[0] if arg else "34"
ORNEK = int(arg[1]) if len(arg) > 1 else 128
GEN = int(arg[2]) if len(arg) > 2 else 1600

sc = bpy.context.scene


def gpu_kur():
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


try:
    sc.render.engine = "CYCLES"
except TypeError as e:
    print("motor:", e)
    raise
aygit = gpu_kur()
print("AYGIT", aygit)
sc.cycles.samples = ORNEK
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.015
sc.cycles.use_denoising = True
# dinamik enum: bl_rna listesi boş döner, doğrudan atanır
for k, v in (("denoiser", "OPENIMAGEDENOISE"), ("denoising_use_gpu", True)):
    try:
        setattr(sc.cycles, k, v)
    except Exception as e:
        print("denoiser:", e)
sc.cycles.max_bounces = 10
sc.cycles.transmission_bounces = 8
sc.cycles.glossy_bounces = 6
sc.render.resolution_x = GEN
sc.render.resolution_y = int(GEN * 10 / 16)
sc.render.resolution_percentage = 100
sc.render.film_transparent = False
sc.view_settings.view_transform = "AgX"
for look in ("AgX - Medium High Contrast", "Medium High Contrast"):
    try:
        sc.view_settings.look = look
        break
    except TypeError:
        pass
sc.view_settings.exposure = 0.0

# ---------------------------------------------------------------- dünya: HDRI
w = bpy.data.worlds.new("ortam")
sc.world = w
try:
    w.use_nodes = True
except Exception:
    pass
nt = w.node_tree
nt.nodes.clear()
tc = nt.nodes.new("ShaderNodeTexCoord")
mp = nt.nodes.new("ShaderNodeMapping")
soket(mp.inputs, "Rotation").default_value = (0, 0, math.radians(110))
env = nt.nodes.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(os.path.join(VARLIK, "machine_shop_02_2k.hdr"))
bg = nt.nodes.new("ShaderNodeBackground")
soket(bg.inputs, "Strength").default_value = 0.85
out = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
nt.links.new(env.outputs["Color"], soket(bg.inputs, "Color"))
nt.links.new(bg.outputs[0], soket(out.inputs, "Surface"))

# ---------------------------------------------------------------- zemin (beton, Poly Haven)
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.5 if bpy.data.objects.get("SALON") else 0))
zemin = bpy.context.active_object
zm = bpy.data.materials.new("zemin_beton")
try:
    zm.use_nodes = True
except Exception:
    pass
zt = zm.node_tree
bsdf = next(n for n in zt.nodes if n.type == "BSDF_PRINCIPLED")
ztc = zt.nodes.new("ShaderNodeTexCoord")
zmp = zt.nodes.new("ShaderNodeMapping")
soket(zmp.inputs, "Scale").default_value = (13, 13, 13)
zt.links.new(ztc.outputs["UV"], zmp.inputs["Vector"])


def zdoku(dosya, renkli):
    t = zt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(VARLIK, dosya))
    t.image.colorspace_settings.name = "sRGB" if renkli else "Non-Color"
    zt.links.new(zmp.outputs["Vector"], t.inputs["Vector"])
    return t


d = zdoku("smooth_concrete_floor_Diffuse_2k.jpg", True)
hsv = zt.nodes.new("ShaderNodeHueSaturation")
soket(hsv.inputs, "Saturation").default_value = 0.3
soket(hsv.inputs, "Value").default_value = 0.85
zt.links.new(d.outputs["Color"], soket(hsv.inputs, "Color"))
zt.links.new(hsv.outputs["Color"], soket(bsdf.inputs, "Base Color"))
r = zdoku("smooth_concrete_floor_Rough_2k.jpg", False)
zt.links.new(r.outputs["Color"], soket(bsdf.inputs, "Roughness"))
n = zdoku("smooth_concrete_floor_nor_gl_2k.jpg", False)
nm = zt.nodes.new("ShaderNodeNormalMap")
soket(nm.inputs, "Strength").default_value = 0.6
zt.links.new(n.outputs["Color"], soket(nm.inputs, "Color"))
zt.links.new(nm.outputs["Normal"], soket(bsdf.inputs, "Normal"))
zemin.data.materials.append(zm)

# ---------------------------------------------------------------- cam: gölge ışınlarında saydam (iç aydınlık kalsın)
cam = bpy.data.materials.get("cam")
if cam:
    ct = cam.node_tree
    cb = next(n for n in ct.nodes if n.type == "BSDF_PRINCIPLED")
    co = next(n for n in ct.nodes if n.type == "OUTPUT_MATERIAL")
    lp = ct.nodes.new("ShaderNodeLightPath")
    tr = ct.nodes.new("ShaderNodeBsdfTransparent")
    mx = ct.nodes.new("ShaderNodeMixShader")
    ct.links.new(soket(lp.outputs, "Is Shadow Ray"), mx.inputs[0])
    ct.links.new(cb.outputs[0], mx.inputs[1])
    ct.links.new(tr.outputs[0], mx.inputs[2])
    ct.links.new(mx.outputs[0], soket(co.inputs, "Surface"))

# ---------------------------------------------------------------- ışık
def isik(ad, tip, konum, hedef, guc, boyut=1.0, renk=(1, 1, 1)):
    L = bpy.data.lights.new(ad, tip)
    L.energy = guc
    L.color = renk
    if tip == "AREA":
        enum_ata(L, "shape", "DISK")
        L.size = boyut
    elif tip in ("POINT", "SPOT"):
        L.shadow_soft_size = boyut
    ob = bpy.data.objects.new(ad, L)
    sc.collection.objects.link(ob)
    ob.location = konum
    yon = Vector(hedef) - Vector(konum)
    ob.rotation_euler = yon.to_track_quat("-Z", "Y").to_euler()
    return ob


isik("anahtar", "AREA", (-3.2, -3.6, 4.6), (0, 0, 1.0), 900, 2.5, (1.0, 0.97, 0.92))
isik("arka", "AREA", (3.0, 3.5, 3.8), (0, 0, 1.2), 500, 2.0, (0.9, 0.95, 1.0))

# ---------------------------------------------------------------- çekim
kamd = bpy.data.cameras.new("kamera")
kam = bpy.data.objects.new("kamera", kamd)
sc.collection.objects.link(kam)
sc.camera = kam
kamd.sensor_width = 36


def bak(konum, hedef, lens):
    kam.location = konum
    kam.rotation_euler = (Vector(hedef) - Vector(konum)).to_track_quat("-Z", "Y").to_euler()
    kamd.lens = lens


if CEKIM == "kapi":
    for ad_, dx in (("CNC_kapi_sol", -0.45), ("CNC_kapi_sag", 0.45)):
        ob = bpy.data.objects.get(ad_)
        if ob:
            ob.location.x += dx
    bak((0.55, -2.45, 1.78), (-0.16, -0.02, 1.3), 28)
    kamd.dof.use_dof = True
    kamd.dof.focus_distance = (Vector((0.02, -0.08, 1.15)) - kam.location).length
    kamd.dof.aperture_fstop = 8.0
elif CEKIM == "genel":
    bak((-17.0, -30.0, 21.0), (2.0, 0.5, 0.5), 32)
elif CEKIM == "ic":
    bak((-9.0, -4.5, 3.2), (2.0, 2.0, 1.2), 24)
else:
    bak((-4.5, -5.5, 1.9), (0.02, 0.0, 1.17), 50)

os.makedirs(CIKTI, exist_ok=True)
yol = os.path.join(CIKTI, f"cnc-{CEKIM}.png")
sc.render.filepath = yol
sc.render.image_settings.file_format = "PNG"
t0 = time.time()
bpy.ops.render.render(write_still=True)
print(f"RENDER {CEKIM} {GEN}px {ORNEK} örnek: {time.time() - t0:.1f} sn -> {yol}")
