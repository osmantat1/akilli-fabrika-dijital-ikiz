"""Görüntü kalite istasyonu: bandın üstüne oturan alüminyum profil tünel, kamera köprüsü, LED halka, açılı yan
kameralar, kontrol kabini + HMI, ret iticisi ve ret kutusu.

Çalıştırma: bash scripts/fabrika-blender/uret.sh kalite.py KAL kalite 1024 192 1
Koordinatlar Three.js yerel (makine kökü x=2.6, z=0). Ölçüler holografik KAL-01 ile aynı: dikmeler (±0.55, ±0.85),
üst çerçeve y 1.98, kabin (0.72, 0.5, -1.12). Kabuk: KAL_kabuk_ust (davlumbaz, y 2.04-2.46), KAL_kabuk_on / _arka
(z ±0.96 polikarbon pencereli yan paneller). Tarama ışını web tarafında holografik kalır.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, sahneyi_temizle, tup, yazi  # noqa: E402
from parca import UV_ELEKTRIK, UV_PLAKA, UV_UYARI, T, arguman, bitir, etiket, ikaz_kulesi, kutuT, silindirT  # noqa: E402

ARG = arguman()
KOL["ad"] = "KAL"
sahneyi_temizle()
M = malzemeleri_kur()
G, UST, ON, ARKA = "KAL_govde", "KAL_kabuk_ust", "KAL_kabuk_on", "KAL_kabuk_arka"
boya, koyu, alu = M["boya_acik"], M["boya_koyu"], M["alu_profil"]

# ================================================================ tünel iskeleti (bant y 0.78 içinden geçer)
for x in (-0.55, 0.55):
    for z in (-0.85, 0.85):
        kutuT("dikme", 0.08, 1.96, 0.08, x, 0.98, z, alu, G, pah=0.004)
        kutuT("dikme_ayak", 0.16, 0.012, 0.16, x, 0.006, z, koyu, G, pah=0.002)
        silindirT("ayak_ped", 0.04, 0.02, x, 0.022, z, M["kaucuk"], G, seg=16)
for z in (-0.85, 0.85):
    kutuT("ust_kiris_x", 1.18, 0.08, 0.08, 0, 1.98, z, alu, G, pah=0.004)
    kutuT("alt_kiris_x", 1.18, 0.06, 0.06, 0, 0.3, z, alu, G, pah=0.003)
for x in (-0.55, 0.55):
    kutuT("ust_kiris_z", 0.08, 0.08, 1.62, x, 1.98, 0, alu, G, pah=0.004)
    kutuT("bant_kiris", 0.06, 0.06, 1.62, x, 0.6, 0, alu, G, pah=0.003)
    for z in (-0.85, 0.85):
        kutuT("kose_bag", 0.1, 0.1, 0.1, x, 1.98, z, M["celik_koyu"], G, pah=0.004)

# ================================================================ kamera köprüsü ve kameralar
kutuT("kamera_koprusu", 0.12, 0.08, 1.62, 0, 1.9, 0, alu, G, pah=0.004)
for z in (-0.35, 0.0, 0.35):
    kutuT("kamera_govde", 0.08, 0.13, 0.08, 0, 1.8, z, M["plastik_siyah"], G, pah=0.006)
    silindirT("kamera_lens", 0.03, 0.06, 0, 1.705, z, M["celik_koyu"], G, seg=24, pah=0.003)
    silindirT("kamera_cam", 0.022, 0.004, 0, 1.674, z, M["cam"], G, seg=24)
    kutuT("kamera_baglanti", 0.05, 0.04, 0.05, 0, 1.885, z, M["celik"], G, pah=0.003)
    tup("kamera_kablo", [T(0.04, 1.84, z), T(0.08, 1.9, z + 0.05), T(0.07, 1.95, z + 0.12)], 0.006, M["kaucuk"], G)
# açılı yan kameralar: ön ve arka dikme kirişlerinden ürüne bakar
for s in (1, -1):
    import mathutils  # noqa: E402

    from ortak import kutu, silindir  # noqa: E402

    R = mathutils.Matrix.Translation(T(0, 1.6, s * 0.68)) @ mathutils.Matrix.Rotation(-s * 0.7, 4, "X")
    kutu("yan_kamera_govde", -0.04, 0.04, -0.06, 0.06, -0.04, 0.04, M["plastik_siyah"], G, pah=0.006, M=R)
    silindir("yan_kamera_lens", (0, -s * 0.085, 0), 0.026, 0.05, M["celik_koyu"], G, eksen="Y", seg=24, pah=0.003, M=R)
    kutuT("yan_kamera_kol", 0.04, 0.04, 0.2, 0, 1.66, s * 0.78, alu, G, pah=0.003)

# LED halka aydınlatma (holografik halka ile aynı yer: y 1.7, r 0.36)
n = 40
tup("led_halka_govde", [T(0.36 * math.cos(a), 1.715, 0.36 * math.sin(a)) for a in [i / n * 2 * math.pi for i in range(n + 1)]], 0.03, M["alu"], G, egri=False)
tup("led_halka_isik", [T(0.36 * math.cos(a), 1.688, 0.36 * math.sin(a)) for a in [i / n * 2 * math.pi for i in range(n + 1)]], 0.016, M["led_halka"], G, egri=False)
for a in (0.0, math.pi / 2, math.pi, 1.5 * math.pi):
    kutuT("halka_aski", 0.02, 0.18, 0.02, 0.36 * math.cos(a), 1.8, 0.36 * math.sin(a), M["celik"], G, pah=0.002)

# bant üstü ürün kılavuzları ve sensörler
for z in (-0.44, 0.44):
    kutuT("kilavuz", 1.1, 0.05, 0.012, 0, 0.86, z, M["paslanmaz"], G, pah=0.002)
    for x in (-0.45, 0.45):
        kutuT("kilavuz_tutucu", 0.03, 0.12, 0.05, x, 0.82, z + math.copysign(0.03, z), M["celik_koyu"], G, pah=0.003)
kutuT("foto_sensor", 0.04, 0.06, 0.05, -0.5, 0.9, -0.47, M["plastik_turuncu"], G, pah=0.004)
kutuT("foto_reflektor", 0.04, 0.06, 0.01, -0.5, 0.9, 0.46, M["plastik_kirmizi"], G, pah=0.002)

# ret iticisi (arka) ve ret oluğu + kutusu (ön)
kutuT("itici_tutucu", 0.16, 0.1, 0.1, 0.3, 0.86, -0.56, alu, G, pah=0.004)
silindirT("itici_silindir", 0.03, 0.26, 0.3, 0.86, -0.7, M["alu"], G, eksen="Z", seg=24, pah=0.003)
silindirT("itici_mil", 0.008, 0.08, 0.3, 0.86, -0.53, M["paslanmaz"], G, eksen="Z", seg=12)
kutuT("itici_pabuc", 0.14, 0.06, 0.012, 0.3, 0.86, -0.49, M["plastik_mavi"], G, pah=0.002)
for dz in (-0.1, 0.1):
    silindirT("hava_rakor", 0.008, 0.03, 0.3 + dz * 0.5, 0.9, -0.76 + dz * 0.3, M["plastik_mavi"], G, seg=12)
kutuT("ret_oluk", 0.32, 0.02, 0.4, 0.3, 0.6, 0.66, M["paslanmaz"], G, pah=0.002)
kutuT("ret_kutu", 0.42, 0.34, 0.36, 0.3, 0.17, 0.98, M["plastik_kirmizi"], G, pah=0.01)
kutuT("ret_kutu_ic", 0.36, 0.01, 0.3, 0.3, 0.33, 0.98, M["plastik_siyah"], G, pah=0)

# ================================================================ kontrol kabini + HMI + ikaz kulesi
kutuT("kabin", 0.5, 1.0, 0.35, 0.72, 0.5, -1.12, koyu, G, pah=0.012)
kutuT("kabin_kapak", 0.46, 0.6, 0.01, 0.72, 0.42, -0.94, koyu, G, pah=0.004)
silindirT("kabin_kilit", 0.012, 0.012, 0.9, 0.5, -0.93, M["celik"], G, eksen="Z", seg=12)
etiket("kabin_etiket", T(0.6, 0.62, -0.9345), 0.12, 0.06, M, G, "-Y", UV_ELEKTRIK)
etiket("kabin_plaka", T(0.72, 0.18, -0.9345), 0.14, 0.05, M, G, "-Y", UV_PLAKA)
# HMI: kabinin üstünde eğik panel
import mathutils  # noqa: E402

from ortak import duzlem, kutu  # noqa: E402

R = mathutils.Matrix.Translation(T(0.72, 1.12, -1.02)) @ mathutils.Matrix.Rotation(0.35, 4, "X")
kutu("hmi_govde", -0.2, 0.2, -0.02, 0.02, -0.13, 0.13, koyu, G, pah=0.006, M=R)
d = duzlem("hmi_ekran", (0, 0, 0), 0.36, 0.22, M["ekran_kalite"], G, "-Y")
d.matrix_world = R @ mathutils.Matrix.Translation((0, -0.0215, 0))
kutuT("hmi_ayak", 0.06, 0.14, 0.06, 0.72, 1.04, -1.1, koyu, G, pah=0.004)
lx, ly, _ = T(0.86, 0, -1.22)
ikaz_kulesi(lx, ly, 1.0, M, G, boy=0.06)
tup("kabin_kablo", [T(0.55, 0.95, -1.0), T(0.35, 1.3, -0.95), T(0.2, 1.85, -0.88), T(0.05, 1.94, -0.6)], 0.014, M["kaucuk"], G)

# ================================================================ kabuk: davlumbaz ve pencereli yan paneller
kutuT("davlumbaz", 1.32, 0.42, 1.92, 0, 2.25, 0, boya, UST, pah=0.02, parca=3)
kutuT("davlumbaz_serit", 1.33, 0.05, 1.93, 0, 2.08, 0, M["plastik_mavi"], UST, pah=0.004)
for x in (-0.3, 0.0, 0.3):
    kutuT("havalandirma", 0.2, 0.012, 0.3, x, 2.465, -0.45, M["plastik_siyah"], UST, pah=0.003)
yazi("davlumbaz_yazi", "VISION", T(0, 2.2, 0.962), 0.075, koyu, UST, kalinlik=0.002)
etiket("davlumbaz_uyari", T(-0.5, 2.27, 0.9605), 0.1, 0.1, M, UST, "-Y", UV_UYARI)
for s, dug in ((1, ON), (-1, ARKA)):
    z = s * 0.96
    nrm = "-Y" if s > 0 else "+Y"
    for (w, h, x, y) in ((1.32, 0.06, 0, 2.0), (1.32, 0.06, 0, 0.83), (0.06, 1.2, -0.63, 1.4), (0.06, 1.2, 0.63, 1.4), (0.04, 1.1, 0, 1.4)):
        kutuT("panel_cerceve", w, h, 0.035, x, y, z, boya, dug, pah=0.006)
    kutuT("panel_cam", 1.22, 1.12, 0.008, 0, 1.415, z, M["cam"], dug, pah=0)
    for x in (-0.3, 0.3):
        kutuT("panel_tutamak", 0.12, 0.025, 0.03, x, 1.88, z + s * 0.03, M["celik"], dug, pah=0.004)
    etiket("panel_etiket", T(0.45, 0.92, z + s * 0.0185), 0.12, 0.06, M, dug, nrm, UV_UYARI)

pivot = {UST: (0, 2.25, 0), ON: (0, 1.4, 0.96), ARKA: (0, 1.4, -0.96)}
bitir("KAL", pivot, {}, ARG.get("cikti", "kalite"), gizle=(UST, ON, ARKA))
