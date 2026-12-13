"""Dikey işleme merkezi (VMC) modeli: gerçek ölçüde, parametrik, Python ile.

Çalıştırma:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup \
      --python scripts/fabrika-blender/cnc.py
Çıktı: scripts/fabrika-blender/cnc.blend (render.py ve aktar.py bunu açar).

Ölçüler metre; ayak izi web sahnesindeki CNC kutusuna (x ±1.45, derinlik ±1.15, yükseklik 2.4) oturur.
Önü -Y (Three.js'te +Z). Düğümler (GLB node adları) web tarafında şu işler için aranır:
  CNC_govde            sabit gövde, kolon, iç donanım, soğutma tankı, elektrik panosu, ikaz kulesi, talaş konveyörü
  CNC_kabuk_*          kabuk açılınca dışa kayan sac paneller (ust, sol, sag, arka, on)
  CNC_kapi_sol/sag     sürgülü cam kapılar
  CNC_kizak > CNC_tabla   Y ve X eksenleri (tabla kızağın çocuğu)
  CNC_mil_kafa > CNC_takim  Z ekseni ve dönen takım
  CNC_magazin          takım magazini (X ekseni etrafında döner)
Arıza rengi `boya_acik` malzemesine, ikaz kulesi `lamba_*` malzemelerine uygulanır.
"""

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import (  # noqa: E402
    altigen, dugumleri_birlestir, duzlem, kure, kutu, profil, sahneyi_temizle, silindir, tup, yazi,
)

BURASI = os.path.dirname(os.path.abspath(__file__))
CIKTI = os.path.join(BURASI, "cnc.blend")

# ---------------------------------------------------------------- parametreler
P = {
    "x0": -1.05, "x1": 1.05,      # kabin iç-dış sınırı (yan saclar bunun dışında)
    "y0": -0.95, "y1": 0.95,      # ön ve arka sac yüzü
    "zt": 0.20, "zc": 2.30,       # kabin alt ve tavan
    "sac": 0.02,
    "kx": 0.62, "kz0": 0.86, "kz1": 2.05,  # kapı açıklığı
    "tabla_z": 1.0,
    "mil": (0.02, -0.08),         # iş mili ekseni (x, y)
}

G, ON, UST, SOL, SAG, ARKA = "CNC_govde", "CNC_kabuk_on", "CNC_kabuk_ust", "CNC_kabuk_sol", "CNC_kabuk_sag", "CNC_kabuk_arka"
KSOL, KSAG, KIZAK, TABLA, KAFA, TAKIM, MAG = "CNC_kapi_sol", "CNC_kapi_sag", "CNC_kizak", "CNC_tabla", "CNC_mil_kafa", "CNC_takim", "CNC_magazin"

# etiket atlası bölgeleri (u0, v0, u1, v1)
UV_UYARI, UV_ELEKTRIK, UV_PLAKA, UV_SERIT = (0, 0.5, 0.5, 1), (0.5, 0.5, 1, 1), (0, 0, 0.5, 0.5), (0.5, 0, 1, 0.5)

sahneyi_temizle()
M = malzemeleri_kur()
rnd = random.Random(42)
_say = [0]


def ad(on):
    _say[0] += 1
    return f"{on}_{_say[0]:04d}"


def vida_yuvarlak(p, normal, dugum, r=0.0055):
    """Yuvarlak başlı sac vidası: normal yönüne bakan basık silindir."""
    eksen = {"X": "X", "Y": "Y", "Z": "Z"}[normal[1]]
    s = 1 if normal[0] == "+" else -1
    c = list(p)
    k = "XYZ".index(eksen)
    c[k] += s * 0.002
    return silindir(ad("vida"), c, r, 0.004, M["celik_koyu"], dugum, eksen=eksen, seg=12, pah=0.0015, parca=1)


def civata(p, eksen, dugum, r=0.009, h=0.008, s=1):
    """Altıgen başlı cıvata + rondela."""
    k = "XYZ".index(eksen)
    c = list(p)
    c[k] += s * 0.0015
    silindir(ad("rondela"), c, r * 1.25, 0.003, M["celik"], dugum, eksen=eksen, seg=16)
    c[k] += s * (0.0015 + h / 2)
    altigen(ad("civata"), c, r, h, M["celik_koyu"], dugum, eksen=eksen)


def kutu_eksen(on, x0, x1, A, B, kal, mat, dugum, pah=0.006):
    """YZ düzleminde A(y,z)'den B(y,z)'ye uzanan eğik kutu; x0..x1 genişlik, kal kalınlık (dik yönde)."""
    dy, dz = B[0] - A[0], B[1] - A[1]
    L = math.hypot(dy, dz)
    th = math.atan2(dz, dy)
    Mx = Matrix.Translation((0, A[0], A[1])) @ Matrix.Rotation(th, 4, "X")
    return kutu(ad(on), x0, x1, 0, L, -kal / 2, kal / 2, mat, dugum, pah=pah, M=Mx)


# ================================================================ gövde: kaide ve ayaklar
x0, x1, y0, y1, zt, zc, t = P["x0"], P["x1"], P["y0"], P["y1"], P["zt"], P["zc"], P["sac"]
kutu("kaide", x0, x1, y0 - t, y1 + t, 0.07, zt, M["boya_koyu"], G, pah=0.008)
duzlem("kaide_serit", (0, y0 - t - 0.0008, 0.135), 2.0, 0.05, M["etiket"], G, "-Y", (0.5, 0.0, 1.0, 0.025))
for fx in (-0.9, 0.0, 0.9):
    for fy in (-0.8, 0.8):
        silindir(ad("ayak_ped"), (fx, fy, 0.012), 0.05, 0.024, M["kaucuk"], G, seg=24, pah=0.004)
        silindir(ad("ayak_mil"), (fx, fy, 0.045), 0.012, 0.05, M["celik"], G, seg=12)
        altigen(ad("ayak_somun"), (fx, fy, 0.055), 0.024, 0.018, M["celik_koyu"], G)

# ================================================================ ön çerçeve (kabuk_on)
kx, kz0, kz1 = P["kx"], P["kz0"], P["kz1"]
kutu("on_onluk", x0, x1, y0 - t, y0, zt, kz0, M["boya_koyu"], ON, pah=0.005)
kutu("on_sol_dikme", x0, -kx, y0 - t, y0, kz0, kz1, M["boya_acik"], ON, pah=0.005)
kutu("on_sag_dikme", kx, x1, y0 - t, y0, kz0, kz1, M["boya_acik"], ON, pah=0.005)
kutu("on_baslik", x0, x1, y0 - t, y0, kz1, zc, M["boya_acik"], ON, pah=0.005)
# açıklığın iç dönüşleri (paslanmaz)
kutu("on_ic_sol", -kx - 0.02, -kx, y0, y0 + 0.1, kz0, kz1, M["paslanmaz"], ON, pah=0.002)
kutu("on_ic_sag", kx, kx + 0.02, y0, y0 + 0.1, kz0, kz1, M["paslanmaz"], ON, pah=0.002)
kutu("on_ic_ust", -kx, kx, y0, y0 + 0.1, kz1 - 0.02, kz1, M["paslanmaz"], ON, pah=0.002)
kutu("on_esik", -kx - 0.02, kx + 0.02, y0 - 0.06, y0 + 0.12, kz0 - 0.02, kz0, M["paslanmaz"], ON, pah=0.003)
# kapı rayları
kutu("ray_ust", -1.0, 1.0, y0 - 0.115, y0 - t, kz1 + 0.02, kz1 + 0.05, M["celik_koyu"], ON, pah=0.003)
kutu("ray_alt", -1.0, 1.0, y0 - 0.115, y0 - t, kz0 - 0.07, kz0 - 0.04, M["celik_koyu"], ON, pah=0.003)
for xr in (-0.98, -0.3, 0.3, 0.98):
    kutu(ad("ray_tasiyici"), xr - 0.02, xr + 0.02, y0 - 0.115, y0 - t, kz0 - 0.07, kz0 - 0.02, M["celik_koyu"], ON, pah=0.002)
# marka ve model
yazi("model", "VMC-850", (0.96, y0 - t - 0.001, 2.145), 0.06, M["boya_koyu"], ON, kalinlik=0.002, hiza="RIGHT")
kutu("marka_serit", x0 + 0.02, x1 - 0.02, y0 - t - 0.002, y0 - t, 2.095, 2.105, M["plastik_mavi"], ON, pah=0.0005)
# talaş teknesi (çekmece) ve kolu
kutu("tekne_on", -0.5, 0.5, y0 - t - 0.03, y0 - t, 0.27, 0.66, M["boya_koyu"], ON, pah=0.006)
kutu("tekne_kol", -0.2, 0.2, y0 - t - 0.075, y0 - t - 0.06, 0.585, 0.6, M["celik"], ON, pah=0.004)
for xh in (-0.18, 0.18):
    silindir(ad("tekne_kol_ayak"), (xh, y0 - t - 0.047, 0.5925), 0.008, 0.03, M["celik"], ON, eksen="Y", seg=12)
duzlem("tekne_etiket", (0.32, y0 - t - 0.0308, 0.47), 0.2, 0.1, M["etiket"], ON, "-Y", UV_UYARI)
for xv in (-0.47, 0.47):
    for zv in (0.3, 0.63):
        vida_yuvarlak((xv, y0 - t - 0.03, zv), "-Y", ON)
duzlem("dikme_etiket", (0.835, y0 - t - 0.0008, 1.8), 0.3, 0.15, M["etiket"], ON, "-Y", UV_UYARI)
for xv in (x0 + 0.03, -kx - 0.03, kx + 0.03, x1 - 0.03):
    for zv in (0.25, 0.8, 1.2, 1.6, 2.0, 2.26):
        vida_yuvarlak((xv, y0 - t, zv), "-Y", ON)
# iç aydınlatma (LED çubuk)
kutu("led_govde", -0.5, 0.5, y0 + 0.08, y0 + 0.12, 2.17, 2.23, M["paslanmaz"], ON, pah=0.004)
kutu("led", -0.48, 0.48, y0 + 0.075, y0 + 0.08, 2.18, 2.22, M["led"], ON, pah=0.0)

# ---------------------------------------------------------------- kontrol paneli (ön çerçeveye bağlı kol)
px0, px1, pz0, pz1, py = 1.0, 1.44, 1.06, 1.84, -1.16
kutu("pano_kol_baglanti", 0.9, 1.04, y0 - t - 0.03, y0 - t, 1.5, 1.64, M["boya_koyu"], ON, pah=0.005)
silindir("pano_kol", (1.02, y0 - t - 0.06, 1.57), 0.035, 0.07, M["celik"], ON, eksen="Y", seg=24, pah=0.004)
silindir("pano_mafsal", (1.02, -1.075, 1.57), 0.05, 0.03, M["boya_koyu"], ON, eksen="Y", seg=24, pah=0.004)
kutu("pano_govde", px0, px1, py, -1.07, pz0, pz1, M["boya_koyu"], ON, pah=0.014, parca=3)
kutu("pano_on", px0 + 0.012, px1 - 0.012, py - 0.006, py, pz0 + 0.012, pz1 - 0.012, M["plastik_gri"], ON, pah=0.004)
yf = py - 0.006
kutu("ekran_cerceve", 1.03, 1.41, yf - 0.004, yf, 1.5, 1.79, M["plastik_siyah"], ON, pah=0.003)
duzlem("ekran", (1.22, yf - 0.0045, 1.645), 0.352, 0.22, M["ekran"], ON, "-Y", (0, 0, 1, 1))
for r in range(4):
    for c in range(9):
        xk = 1.035 + c * 0.0405
        zk = 1.335 + r * 0.038
        mat = M["plastik_mavi"] if (r == 3 and c < 3) else M["plastik_siyah"]
        kutu(ad("tus"), xk, xk + 0.033, yf - 0.009, yf, zk, zk + 0.028, mat, ON, pah=0.003)
for xk, mat in ((1.07, "plastik_siyah"), (1.15, "plastik_siyah")):
    silindir(ad("dugme_ayar"), (xk, yf - 0.014, 1.265), 0.024, 0.028, M[mat], ON, eksen="Y", seg=24, pah=0.004)
    kutu(ad("dugme_isaret"), xk - 0.002, xk + 0.002, yf - 0.0285, yf - 0.027, 1.265, 1.287, M["celik"], ON, pah=0)
silindir("baslat", (1.235, yf - 0.01, 1.265), 0.019, 0.02, M["buton_yesil"], ON, eksen="Y", seg=24, pah=0.004)
silindir("bekle", (1.3, yf - 0.01, 1.265), 0.019, 0.02, M["buton_sari"], ON, eksen="Y", seg=24, pah=0.004)
silindir("el_carki", (1.13, yf - 0.012, 1.14), 0.045, 0.024, M["plastik_siyah"], ON, eksen="Y", seg=40, pah=0.005)
silindir("el_carki_kadran", (1.13, yf - 0.025, 1.14), 0.033, 0.004, M["alu"], ON, eksen="Y", seg=40)
silindir("el_carki_tutamak", (1.155, yf - 0.04, 1.155), 0.006, 0.03, M["plastik_siyah"], ON, eksen="Y", seg=12)
silindir("acil_halka", (1.36, yf - 0.006, 1.14), 0.045, 0.012, M["buton_sari"], ON, eksen="Y", seg=40, pah=0.003)
silindir("acil_govde", (1.36, yf - 0.022, 1.14), 0.02, 0.022, M["buton_kirmizi"], ON, eksen="Y", seg=24)
kure("acil_mantar", (1.36, yf - 0.035, 1.14), 0.036, M["buton_kirmizi"], ON, u=32, v=16, olcek=(1, 0.42, 1))
tup("pano_kablo", [(1.22, -1.115, pz1), (1.22, -1.11, 1.98), (1.12, -1.06, 2.16), (0.98, y0 - t - 0.012, 2.24)], 0.013, M["kaucuk"], ON)

# ================================================================ yan, arka, tavan sacları
def yan_sac(dugum, xs, yA, yB, ic_x, yon):
    xa, xb = sorted((xs, xs + yon * t))
    kutu(ad("yan"), xa, xb, yA, -0.003 if yB > 0 and yA < 0 else yB, zt, zc, M["boya_acik"], dugum, pah=0.005)
    if yA < 0 < yB:
        kutu(ad("yan"), xa, xb, 0.003, yB, zt, zc, M["boya_acik"], dugum, pah=0.005)
        kutu(ad("yan_ek"), min(xa, xb) + 0.004, max(xa, xb) - 0.004, -0.006, 0.006, zt, zc, M["boya_koyu"], dugum, pah=0)
    ia, ib = sorted((ic_x, ic_x - yon * 0.01))
    kutu(ad("yan_ic"), ia, ib, max(yA, y0), min(yB, y1), kz0 - 0.02, zc - 0.02, M["paslanmaz"], dugum, pah=0.002)
    for zv in (0.27, 0.7, 1.15, 1.6, 2.05, 2.24):
        for yv in [yA + 0.03, yB - 0.03] + ([-0.02, 0.02] if yA < 0 < yB else []):
            vida_yuvarlak((xs + yon * t, yv, zv), ("+" if yon > 0 else "-") + "X", dugum)


yan_sac(SOL, x0, y0 - t, y1 + t, x0, -1)
yan_sac(SAG, x1, y0 - t, 0.08, x1, 1)
kutu("sag_arka_sac", x1, x1 + t, 0.08, y1 + t, zt, zc, M["boya_acik"], G, pah=0.005)
duzlem("sol_etiket", (x0 - t - 0.0008, -0.62, 1.8), 0.26, 0.13, M["etiket"], SOL, "-X", UV_UYARI)
duzlem("sol_plaka", (x0 - t - 0.0008, -0.62, 0.55), 0.18, 0.09, M["etiket"], SOL, "-X", UV_PLAKA)
for zv in (0.515, 0.585):
    for yv in (-0.7, -0.54):
        vida_yuvarlak((x0 - t, yv, zv), "-X", SOL, r=0.003)
# yan havalandırma panjuru (sol)
kutu("panjur_cerceve", x0 - t - 0.012, x0 - t, 0.35, 0.75, 0.35, 0.7, M["boya_koyu"], SOL, pah=0.004)
for i in range(8):
    zp = 0.38 + i * 0.04
    kutu(ad("panjur"), x0 - t - 0.02, x0 - t - 0.008, 0.37, 0.73, zp, zp + 0.012, M["boya_koyu"], SOL, pah=0.002, M=None)

kutu("arka_sac", x0, x1, y1, y1 + t, zt, zc, M["boya_acik"], ARKA, pah=0.005)
kutu("arka_ic", x0 + 0.01, x1 - 0.01, y1 - 0.01, y1, kz0 - 0.02, zc - 0.02, M["paslanmaz"], ARKA, pah=0.002)

kutu("tavan", x0 - t, x1 + t, y0 - t, y1 + t, zc, zc + 0.02, M["boya_acik"], UST, pah=0.006)
kutu("tavan_ic", x0 + 0.01, x1 - 0.01, y0 + 0.01, y1 - 0.01, zc - 0.01, zc, M["paslanmaz"], UST, pah=0.002)
# yağ buharı emici (tavanda)
silindir("emici", (-0.5, 0.45, zc + 0.15), 0.17, 0.26, M["boya_acik"], UST, seg=48, pah=0.01, parca=3)
silindir("emici_kapak", (-0.5, 0.45, zc + 0.29), 0.175, 0.025, M["boya_koyu"], UST, seg=48, pah=0.006)
silindir("emici_motor", (-0.5, 0.45, zc + 0.35), 0.075, 0.1, M["boya_koyu"], UST, seg=32, pah=0.008)
for i in range(16):
    a = i / 16 * math.tau
    kutu(ad("emici_kanat"), -0.5 + 0.078 * math.cos(a) - 0.004, -0.5 + 0.078 * math.cos(a) + 0.004, 0.45 + 0.078 * math.sin(a) - 0.004,
         0.45 + 0.078 * math.sin(a) + 0.004, zc + 0.31, zc + 0.39, M["boya_koyu"], UST, pah=0.001)
for i in range(6):
    a = i / 6 * math.tau
    civata((-0.5 + 0.13 * math.cos(a), 0.45 + 0.13 * math.sin(a), zc + 0.3025), "Z", UST, r=0.006, h=0.006)

# ================================================================ iç gövde: taban, konveyör kanalı, kolon
kutu("ic_taban", x0 + 0.01, x1 - 0.01, y0 + 0.01, y1 - 0.01, 0.74, 0.76, M["paslanmaz"], G, pah=0.002)
kutu("ic_govde", -0.52, 0.52, -0.62, 0.92, 0.76, 0.8, M["boya_koyu"], G, pah=0.006)
kutu("helezon_kanal", x0 + 0.02, x1 - 0.02, -0.92, -0.78, 0.7, 0.745, M["celik_koyu"], G, pah=0.003)
hel = []
for i in range(400):
    xx = x0 + 0.04 + i * (2.02 / 400)
    a = xx / 0.09 * math.tau
    hel.append((xx, -0.85 + 0.045 * math.cos(a), 0.745 + 0.045 * math.sin(a) * 0.35))
tup("helezon", hel, 0.005, M["celik"], G, egri=False)
silindir("helezon_mil", (0, -0.85, 0.745), 0.012, 2.0, M["celik"], G, eksen="X", seg=16)

# Y ekseni körükleri
for i in range(16):
    yb = -0.78 + i * 0.022
    kutu(ad("korukY_on"), -0.42, 0.42, yb, yb + 0.012, 0.8, 0.885 if i % 2 == 0 else 0.875, M["kaucuk"], G, pah=0.003)
for i in range(6):
    yb = 0.27 + i * 0.022
    kutu(ad("korukY_arka"), -0.42, 0.42, yb, yb + 0.012, 0.8, 0.885 if i % 2 == 0 else 0.875, M["kaucuk"], G, pah=0.003)

# kolon
kutu("kolon", -0.4, 0.4, 0.42, 0.92, 0.8, 2.22, M["boya_koyu"], G, pah=0.012, parca=3)
for xs in (-1, 1):
    for yv in (0.55, 0.72, 0.88):
        kutu(ad("kolon_nervur"), xs * 0.4 - 0.012 if xs > 0 else -0.412, xs * 0.4 + 0.012 if xs > 0 else -0.388, yv - 0.02, yv + 0.02, 0.8, 2.0,
             M["boya_koyu"], G, pah=0.006)
    kutu(ad("z_ray"), xs * 0.3 - 0.022, xs * 0.3 + 0.022, 0.39, 0.42, 0.85, 2.2, M["celik_koyu"], G, pah=0.003)
    for zv in [0.9 + k * 0.12 for k in range(11)]:
        silindir(ad("ray_vida"), (xs * 0.3, 0.389, zv), 0.006, 0.003, M["celik"], G, eksen="Y", seg=12)
for i, (za, zb) in enumerate(((0.86, 1.04), (1.02, 1.2), (1.18, 1.36))):
    kutu(ad("z_teleskop"), -0.25 + i * 0.006, 0.25 - i * 0.006, 0.405 - i * 0.006, 0.42 - i * 0.006, za, zb, M["celik"], G, pah=0.002)
kutu("z_teleskop_ust", -0.25, 0.25, 0.405, 0.42, 1.95, 2.2, M["celik"], G, pah=0.002)
# kablo zinciri (kafa -> kolon)
zincir = []
for i in range(26):
    a = i / 25 * math.pi
    zincir.append((0.42, 0.62 + 0.0 * a, 1.95 + 0.16 * math.sin(a) if i < 13 else 1.95 + 0.16 * math.sin(a)))
for i in range(22):
    zz = 1.6 + i * 0.026
    kutu(ad("zincir"), 0.405, 0.46, 0.5, 0.56, zz, zz + 0.022, M["plastik_siyah"], G, pah=0.003)
tup("kolon_kablo", [(0.43, 0.53, 2.18), (0.5, 0.7, 2.24), (0.75, 0.85, 2.25), (1.0, 0.85, 2.2)], 0.014, M["kaucuk"], G)

# ================================================================ kızak (Y) ve tabla (X)
tz = P["tabla_z"]
kutu("kizak", -0.45, 0.45, -0.44, 0.26, 0.8, 0.9, M["boya_koyu"], KIZAK, pah=0.008)
for yr in (-0.34, 0.02):
    kutu(ad("x_ray"), -0.45, 0.45, yr - 0.018, yr + 0.018, 0.9, 0.915, M["celik_koyu"], KIZAK, pah=0.002)
for xs in (-1, 1):
    for i in range(26):
        xb = xs * (0.47 + i * 0.022)
        xa, xb2 = sorted((xb, xb + xs * 0.012))
        kutu(ad("korukX"), xa, xb2, -0.38, 0.06, 0.84, 0.905 if i % 2 == 0 else 0.895, M["kaucuk"], KIZAK, pah=0.003)

kutu("tabla_govde", -0.62, 0.62, -0.4, 0.08, 0.915, tz - 0.04, M["boya_koyu"], TABLA, pah=0.006)
serit_y = [(-0.4, -0.309), (-0.291, -0.169), (-0.151, -0.029), (-0.011, 0.08)]
for a, b in serit_y:
    kutu(ad("tabla_ust"), -0.62, 0.62, a, b, tz - 0.04, tz, M["celik"], TABLA, pah=0.002)
for a, b in zip([s[1] for s in serit_y[:-1]], [s[0] for s in serit_y[1:]]):
    kutu(ad("t_kanal"), -0.62, 0.62, a, b, tz - 0.04, tz - 0.034, M["celik_koyu"], TABLA, pah=0)
# mengene
mx, my = 0.0, -0.08
kutu("mengene_govde", -0.22, 0.16, my - 0.08, my + 0.08, tz, tz + 0.075, M["boya_mavi"], TABLA, pah=0.006)
kutu("mengene_sabit", 0.1, 0.16, my - 0.08, my + 0.08, tz + 0.075, tz + 0.13, M["boya_mavi"], TABLA, pah=0.005)
kutu("mengene_cene1", 0.095, 0.1, my - 0.075, my + 0.075, tz + 0.075, tz + 0.125, M["celik_koyu"], TABLA, pah=0.001)
kutu("mengene_hareketli", -0.065, -0.005, my - 0.08, my + 0.08, tz + 0.075, tz + 0.13, M["boya_mavi"], TABLA, pah=0.005)
kutu("mengene_cene2", -0.005, 0.0, my - 0.075, my + 0.075, tz + 0.075, tz + 0.125, M["celik_koyu"], TABLA, pah=0.001)
silindir("mengene_mil", (-0.26, my, tz + 0.04), 0.012, 0.08, M["celik"], TABLA, eksen="X", seg=16)
altigen("mengene_mil_uc", (-0.305, my, tz + 0.04), 0.015, 0.02, M["celik_koyu"], TABLA, eksen="X")
for xb in (-0.18, 0.12):
    for yb in (my - 0.06, my + 0.06):
        civata((xb, yb, tz + 0.075), "Z", TABLA, r=0.006, h=0.006)
# iş parçası (alüminyum, kademeli işlenmiş)
kutu("is_parcasi1", 0.0, 0.05, my - 0.05, my + 0.05, tz + 0.07, tz + 0.135, M["alu"], TABLA, pah=0.0012)
kutu("is_parcasi2", 0.05, 0.095, my - 0.05, my + 0.05, tz + 0.07, tz + 0.115, M["alu"], TABLA, pah=0.0012)
# bağlama pabuçları
for xs in (-0.48, 0.48):
    kutu(ad("pabuc"), xs - 0.06, xs + 0.06, -0.255, -0.205, tz, tz + 0.025, M["celik_koyu"], TABLA, pah=0.003)
    silindir(ad("saplama"), (xs, -0.23, tz + 0.05), 0.008, 0.06, M["celik"], TABLA, seg=12)
    altigen(ad("saplama_somun"), (xs, -0.23, tz + 0.033), 0.014, 0.012, M["celik_koyu"], TABLA)
# talaş kırıntıları
for i in range(70):
    cx, cy = rnd.uniform(-0.6, 0.6), rnd.uniform(-0.39, 0.07)
    if -0.23 < cx < 0.17 and -0.17 < cy < 0.01:
        continue
    R = Matrix.Translation((cx, cy, tz + 0.002)) @ Matrix.Rotation(rnd.uniform(0, math.tau), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.6, 0.6), 4, "X")
    kutu(ad("talas"), -0.006, 0.006, -0.0015, 0.0015, 0, 0.0015, M["alu"], TABLA, pah=0, M=R)

# ================================================================ iş mili kafası (Z) ve takım
mxs, mys = P["mil"]
kutu("kafa_govde", -0.2, 0.24, -0.22, 0.4, 1.36, 1.92, M["boya_acik"], KAFA, pah=0.014, parca=3)
kutu("kafa_on_kapak", -0.16, 0.2, -0.225, -0.22, 1.42, 1.86, M["boya_acik"], KAFA, pah=0.003)
for xv in (-0.15, 0.19):
    for zv in (1.43, 1.85):
        vida_yuvarlak((xv, -0.225, zv), "-Y", KAFA, r=0.005)
duzlem("kafa_etiket", (0.02, -0.226, 1.78), 0.14, 0.07, M["etiket"], KAFA, "-Y", UV_UYARI)
for xs in (-0.3, 0.3):
    kutu(ad("araba"), xs - 0.035, xs + 0.035, 0.36, 0.39, 1.45, 1.85, M["celik_koyu"], KAFA, pah=0.003)
silindir("mil_kartus", (mxs, mys, 1.325), 0.1, 0.07, M["celik"], KAFA, seg=48, pah=0.004)
silindir("mil_burun", (mxs, mys, 1.275), 0.075, 0.03, M["celik"], KAFA, seg=48, pah=0.003)
silindir("sogutma_halka", (mxs, mys, 1.3), 0.112, 0.018, M["celik_koyu"], KAFA, seg=48, pah=0.003)
for i in range(4):
    a = i / 4 * math.tau + math.pi / 4
    px, py2 = mxs + 0.1 * math.cos(a), mys + 0.1 * math.sin(a)
    R = Matrix.Translation((px, py2, 1.27)) @ Matrix.Rotation(-0.45, 4, Vector((-math.sin(a), math.cos(a), 0)))
    silindir(ad("meme"), (0, 0, 0), 0.006, 0.035, M["celik"], KAFA, seg=10, M=R)
for k in (-1, 1):
    kutu(ad("kama"), mxs + k * 0.055 - 0.008, mxs + k * 0.055 + 0.008, mys - 0.01, mys + 0.01, 1.252, 1.262, M["celik_koyu"], KAFA, pah=0.001)
# motor
silindir("motor", (mxs, 0.1, 2.04), 0.13, 0.24, M["boya_koyu"], KAFA, seg=48, pah=0.008)
for i in range(18):
    a = i / 18 * math.tau
    R = Matrix.Translation((mxs + 0.13 * math.cos(a), 0.1 + 0.13 * math.sin(a), 2.04)) @ Matrix.Rotation(a, 4, "Z")
    kutu(ad("motor_kanat"), -0.004, 0.012, -0.003, 0.003, -0.1, 0.1, M["boya_koyu"], KAFA, pah=0.001, M=R)
silindir("motor_kapak", (mxs, 0.1, 2.17), 0.11, 0.02, M["boya_koyu"], KAFA, seg=48, pah=0.004)
kutu("motor_klemens", 0.12, 0.25, 0.02, 0.16, 1.98, 2.09, M["boya_koyu"], KAFA, pah=0.006)
for i in range(6):
    a = i / 6 * math.tau
    civata((mxs + 0.115 * math.cos(a), 0.1 + 0.115 * math.sin(a), 1.92), "Z", KAFA, r=0.007, h=0.007)
tup("motor_kablo", [(0.25, 0.09, 2.04), (0.33, 0.25, 2.06), (0.42, 0.45, 2.0), (0.43, 0.53, 1.94)], 0.012, M["kaucuk"], KAFA)


# esnek soğutma hortumları (boncuklu)
def boncuk_hortum(on, A, C, B, mat, n=16):
    for i in range(n):
        s = i / (n - 1)
        p = [(1 - s) ** 2 * A[k] + 2 * (1 - s) * s * C[k] + s * s * B[k] for k in range(3)]
        kure(ad(on), p, 0.0095, mat, KAFA, u=12, v=8)
    silindir(ad(on + "_uc"), B, 0.004, 0.02, M["celik"], KAFA, seg=8)


boncuk_hortum("hortum_tur", (mxs - 0.13, mys - 0.12, 1.36), (mxs - 0.2, mys - 0.16, 1.24), (mxs - 0.03, mys - 0.03, 1.17), M["plastik_turuncu"])
boncuk_hortum("hortum_mavi", (mxs + 0.13, mys - 0.12, 1.36), (mxs + 0.19, mys - 0.17, 1.22), (mxs + 0.035, mys - 0.025, 1.17), M["plastik_mavi"])

# takım (BT40 tutucu + parmak freze)
silindir("bt_flans", (mxs, mys, 1.24), 0.032, 0.02, M["celik_koyu"], TAKIM, seg=40, pah=0.002)
silindir("bt_govde", (mxs, mys, 1.205), 0.024, 0.05, M["celik"], TAKIM, seg=40, r2=0.026, pah=0.002)
silindir("pens_somun", (mxs, mys, 1.17), 0.02, 0.022, M["celik"], TAKIM, seg=12, pah=0.002)
silindir("freze_sap", (mxs, mys, 1.15), 0.006, 0.02, M["celik"], TAKIM, seg=16)
for i in range(4):
    R = Matrix.Translation((mxs, mys, 1.13)) @ Matrix.Rotation(i * math.pi / 4, 4, "Z")
    kutu(ad("freze_agiz"), -0.0063, 0.0063, -0.0016, 0.0016, -0.012, 0.012, M["celik_koyu"], TAKIM, pah=0, M=R @ Matrix.Rotation(0.5, 4, "Y"))
silindir("freze_oz", (mxs, mys, 1.13), 0.0045, 0.025, M["celik_koyu"], TAKIM, seg=16)

# ================================================================ takım magazini
mgx, mgy, mgz = -0.85, 0.3, 1.62
kutu("magazin_kalkan", x0 + 0.012, x0 + 0.03, mgy - 0.42, mgy + 0.42, mgz - 0.42, mgz + 0.42, M["paslanmaz"], G, pah=0.004)
silindir("magazin_mil", (-0.97, mgy, mgz), 0.05, 0.09, M["celik_koyu"], G, eksen="X", seg=32, pah=0.004)
silindir("magazin_disk", (mgx, mgy, mgz), 0.34, 0.03, M["boya_acik"], MAG, eksen="X", seg=64, pah=0.006)
silindir("magazin_gobek", (mgx - 0.04, mgy, mgz), 0.08, 0.06, M["boya_koyu"], MAG, eksen="X", seg=40, pah=0.006)
for i in range(6):
    a = i / 6 * math.tau
    civata((mgx + 0.015, mgy + 0.055 * math.cos(a), mgz + 0.055 * math.sin(a)), "X", MAG, r=0.006, h=0.006)
for i in range(20):
    a = i / 20 * math.tau
    cy, cz = mgy + 0.28 * math.cos(a), mgz + 0.28 * math.sin(a)
    kutu(ad("cep"), mgx + 0.015, mgx + 0.035, cy - 0.03, cy + 0.03, cz - 0.03, cz + 0.03, M["plastik_siyah"], MAG, pah=0.003,
         M=Matrix.Translation((0, cy, cz)) @ Matrix.Rotation(a, 4, "X") @ Matrix.Translation((0, -cy, -cz)))
    silindir(ad("tutucu_flans"), (mgx + 0.05, cy, cz), 0.032, 0.02, M["celik_koyu"], MAG, eksen="X", seg=24, pah=0.002)
    silindir(ad("tutucu_govde"), (mgx + 0.085, cy, cz), 0.024, 0.05, M["celik"], MAG, eksen="X", seg=24)
    L = rnd.choice((0.04, 0.06, 0.08, 0.1))
    r = rnd.choice((0.005, 0.008, 0.012, 0.02))
    silindir(ad("takim"), (mgx + 0.11 + L / 2, cy, cz), r, L, M["celik_koyu"] if r < 0.015 else M["celik"], MAG, eksen="X", seg=16)

# ================================================================ soğutma tankı, elektrik panosu, ikaz kulesi
kutu("tank", x1 + t, 1.42, 0.15, 0.95, 0.07, 0.55, M["boya_koyu"], G, pah=0.008)
kutu("tank_kapak", x1 + t, 1.42, 0.15, 0.95, 0.55, 0.57, M["boya_acik"], G, pah=0.004)
silindir("pompa_motor", (1.25, 0.75, 0.66), 0.07, 0.16, M["boya_mavi"], G, seg=32, pah=0.006)
silindir("pompa_fan", (1.25, 0.75, 0.755), 0.06, 0.03, M["plastik_siyah"], G, seg=32, pah=0.004)
kutu("tank_gosterge", 1.42, 1.425, 0.3, 0.36, 0.2, 0.45, M["cam"], G, pah=0)
tup("pompa_boru", [(1.25, 0.65, 0.62), (1.2, 0.5, 0.66), (1.1, 0.45, 0.7), (x1 + t, 0.42, 0.72)], 0.014, M["kaucuk"], G)
# pano
kutu("pano_kabin", x1 + t, 1.4, 0.12, 0.95, 0.6, 2.05, M["boya_acik"], G, pah=0.008)
kutu("pano_kapak", 1.4, 1.41, 0.15, 0.92, 0.63, 2.02, M["boya_acik"], G, pah=0.004)
kutu("pano_kilit", 1.41, 1.432, 0.19, 0.23, 1.25, 1.45, M["plastik_siyah"], G, pah=0.006)
for zh in (0.75, 1.32, 1.9):
    silindir(ad("mentese"), (1.412, 0.925, zh), 0.009, 0.08, M["celik_koyu"], G, seg=16)
kutu("fan_cerceve", 1.41, 1.425, 0.4, 0.64, 0.75, 0.99, M["plastik_gri"], G, pah=0.004)
for i in range(7):
    zf = 0.77 + i * 0.03
    kutu(ad("fan_panjur"), 1.424, 1.432, 0.42, 0.62, zf, zf + 0.012, M["plastik_siyah"], G, pah=0.002)
duzlem("pano_etiket", (1.4108, 0.55, 1.75), 0.24, 0.12, M["etiket"], G, "+X", UV_ELEKTRIK)
tup("pano_kanal", [(1.22, 0.5, 2.05), (1.2, 0.45, 2.17), (1.12, 0.35, 2.22), (x1 + t, 0.3, 2.22)], 0.018, M["kaucuk"], G)
# ikaz kulesi
lx, ly = 1.3, 0.82
silindir("kule_taban", (lx, ly, 2.065), 0.03, 0.03, M["plastik_siyah"], G, seg=24, pah=0.004)
silindir("kule_direk", (lx, ly, 2.29), 0.012, 0.42, M["celik"], G, seg=16)
for i, m in enumerate(("lamba_yesil", "lamba_sari", "lamba_kirmizi")):
    zl = 2.5 + i * 0.066
    silindir(ad("kule_ayrac"), (lx, ly, zl + 0.003), 0.037, 0.006, M["plastik_gri"], G, seg=32)
    silindir(ad("kule_lens"), (lx, ly, zl + 0.036), 0.035, 0.06, M[m], G, seg=32, pah=0.002)
silindir("kule_kapak", (lx, ly, 2.705), 0.037, 0.016, M["plastik_siyah"], G, seg=32, pah=0.004)

# ================================================================ talaş konveyörü ve arabası (sol)
cx0, cx1 = -1.33, x0 - t
kutu("konv_yatay", cx0, cx1, -0.85, -0.08, 0.07, 0.33, M["boya_koyu"], G, pah=0.008)
kutu_eksen("konv_egik", cx0, cx1, (-0.16, 0.2), (0.6, 1.02), 0.26, M["boya_koyu"], G)
kutu("konv_bas", cx0, cx1, 0.5, 0.72, 0.92, 1.14, M["boya_koyu"], G, pah=0.008)
kutu("konv_oluk", cx0 + 0.02, cx1 - 0.02, 0.66, 0.76, 0.84, 0.98, M["paslanmaz"], G, pah=0.003)
silindir("konv_motor", (cx0 - 0.06, 0.62, 1.03), 0.06, 0.12, M["boya_mavi"], G, eksen="X", seg=32, pah=0.006)
kutu("konv_redukt", cx0 - 0.05, cx0, 0.55, 0.69, 0.96, 1.1, M["boya_mavi"], G, pah=0.006)
for yv in (-0.8, -0.5, -0.2):
    vida_yuvarlak((cx0, yv, 0.28), "-X", G)
duzlem("konv_etiket", (cx0 - 0.0008, -0.45, 0.2), 0.16, 0.08, M["etiket"], G, "-X", UV_UYARI)
# araba
ax0, ax1 = -1.43, -1.09
profil("araba_kova", [(0.56, 0.17), (0.94, 0.17), (0.98, 0.62), (0.52, 0.62)], ax0, ax1, M["boya_mavi"], G, duzlem="YZ", pah=0.008)
kutu("araba_dolgu", ax0 + 0.02, ax1 - 0.02, 0.55, 0.97, 0.6, 0.605, M["celik_koyu"], G, pah=0)
for i in range(60):
    pz = 0.605
    R = Matrix.Translation((rnd.uniform(ax0 + 0.03, ax1 - 0.03), rnd.uniform(0.56, 0.96), pz)) @ Matrix.Rotation(rnd.uniform(0, math.tau), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.8, 0.8), 4, "X")
    kutu(ad("araba_talas"), -0.008, 0.008, -0.002, 0.002, 0, 0.003, M["alu"], G, pah=0, M=R)
for xa in (ax0 + 0.05, ax1 - 0.05):
    for ya in (0.6, 0.9):
        kutu(ad("teker_catal"), xa - 0.012, xa + 0.012, ya - 0.03, ya + 0.03, 0.09, 0.17, M["celik_koyu"], G, pah=0.003)
        silindir(ad("teker"), (xa, ya, 0.05), 0.045, 0.025, M["kaucuk"], G, eksen="X", seg=24, pah=0.004)
tup("araba_kol", [(ax0 + 0.04, 0.98, 0.5), (ax0 + 0.04, 1.06, 0.58), (ax1 - 0.04, 1.06, 0.58), (ax1 - 0.04, 0.98, 0.5)], 0.011, M["celik"], G, egri=False)


# ================================================================ kapılar
def kapi(dugum, xa, xb, ya, yb, kol_x, etiketli):
    zA, zB = kz0 - 0.03, kz1 + 0.02
    m = M["boya_acik"]
    kutu(ad("kapi_ust"), xa, xb, ya, yb, zB - 0.16, zB, m, dugum, pah=0.005)
    kutu(ad("kapi_alt"), xa, xb, ya, yb, zA, zA + 0.24, m, dugum, pah=0.005)
    kutu(ad("kapi_sol"), xa, xa + 0.075, ya, yb, zA + 0.24, zB - 0.16, m, dugum, pah=0.005)
    kutu(ad("kapi_sag"), xb - 0.075, xb, ya, yb, zA + 0.24, zB - 0.16, m, dugum, pah=0.005)
    ym = (ya + yb) / 2
    kutu(ad("cam"), xa + 0.07, xb - 0.07, ym - 0.004, ym + 0.004, zA + 0.235, zB - 0.155, M["cam"], dugum, pah=0)
    # cam contası
    for (u0, u1, w0, w1) in ((xa + 0.075, xb - 0.075, zA + 0.24, zA + 0.255), (xa + 0.075, xb - 0.075, zB - 0.175, zB - 0.16),
                             (xa + 0.075, xa + 0.09, zA + 0.24, zB - 0.16), (xb - 0.09, xb - 0.075, zA + 0.24, zB - 0.16)):
        kutu(ad("conta"), u0, u1, ya - 0.004, ya + 0.004, w0, w1, M["kaucuk"], dugum, pah=0.002)
    # kol
    silindir(ad("kapi_kol"), (kol_x, ya - 0.05, 1.47), 0.013, 0.36, M["celik"], dugum, seg=24, pah=0.004)
    for zk in (1.32, 1.62):
        silindir(ad("kol_ayak"), (kol_x, ya - 0.025, zk), 0.009, 0.05, M["celik"], dugum, eksen="Y", seg=16)
    for xv in (xa + 0.035, xb - 0.035):
        for zv in (zA + 0.04, zA + 0.2, zB - 0.04):
            vida_yuvarlak((xv, ya, zv), "-Y", dugum, r=0.0045)
    if etiketli:
        duzlem(ad("kapi_etiket"), ((xa + xb) / 2, ya - 0.0008, zA + 0.12), 0.24, 0.12, M["etiket"], dugum, "-Y", UV_UYARI)


kapi(KSOL, -kx - 0.02, 0.02, -1.06, -1.035, -0.035, True)
kapi(KSAG, -0.02, kx + 0.02, -1.03, -1.005, 0.035, False)

# ================================================================ birleştir, hiyerarşi, kaydet
pivot = {
    KSOL: (-0.3, -1.05, 1.45), KSAG: (0.3, -1.02, 1.45),
    KIZAK: (0, -0.09, 0.85), TABLA: (0, -0.16, tz), KAFA: (mxs, mys, 1.6), TAKIM: (mxs, mys, 1.2), MAG: (mgx, mgy, mgz),
    UST: (0, 0, zc), SOL: (x0, 0, 1.25), SAG: (x1, -0.45, 1.25), ARKA: (0, y1, 1.25), ON: (0, y0, 1.25),
}
kok, dugumler = dugumleri_birlestir(pivot, {TABLA: KIZAK, TAKIM: KAFA}, "CNC")
toplam = 0
for k, ob in sorted(dugumler.items()):
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    toplam += n
    print(f"  {k:16s} üçgen {n:7d}  malzeme {len(ob.data.materials)}")
print("TOPLAM üçgen", toplam)
bpy.ops.wm.save_as_mainfile(filepath=CIKTI)
print("kaydedildi", CIKTI)
