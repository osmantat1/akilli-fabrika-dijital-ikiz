"""Fabrika salonu: epoksi zemin ve şeritler, sandviç panel duvarlar, çelik kolonlar, çatı makasları, tavan armatürleri.

Çalıştırma: bash scripts/fabrika-blender/uret.sh salon.py SALON salon 2048 192 0
Ölçüler web sahnesindeki tesis sınırlarından (fabrika-veri.ts: TESIS, AGV_ROTA, makine konumları) gelir; Three.js
koordinatları `T()` ile Blender'a çevrilir. Duvar ve çatı örtüsü tek yüzlü, normali içe bakar: kamera dışarıdan
bakınca arkadan görülen yüz çizilmez, salon "kesit maket" gibi açık kalır.
Düğümler: SALON_zemin (zemin + şeritler), SALON_duvar (duvar, pencere, kolon, kapı, pano), SALON_cati (makaslar, aşıklar,
örtü, armatürler, ön kolonlar; web tarafı kamera çatı seviyesinin üstündeyken gizler).
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, _bm_nesne, duzlem, kutu, profil, sahneyi_temizle, silindir, yazi  # noqa: E402
from parca import UV_ELEKTRIK, UV_SERIT, UV_UYARI, T, ad, arguman, bitir, boru, cubuk, etiket  # noqa: E402

ARG = arguman()
KOL["ad"] = "SALON"
sahneyi_temizle()
M = malzemeleri_kur()
Z, D, C = "SALON_zemin", "SALON_duvar", "SALON_cati"

# Three.js tesis sınırları (holografik kaide ile aynı): x [-14, 17.6], z [-7.3, 5.8]
X0, X1 = -14.0, 17.6
Y0, Y1 = -5.8, 7.3          # Blender y (= -z): ön -5.8, arka 7.3
H = 7.0                      # saçak (makas alt başlığı)
KOLON_X = [X0 + i * (X1 - X0) / 5 for i in range(6)]


def yuzey(on, p, mat, dugum, olcek=1.0):
    """4 köşeli tek yüzlü düzlem (p: Blender noktaları, ön yüzden bakınca saat yönü tersine)."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in p]
    bm.faces.new(vs)
    o = _bm_nesne(ad(on), bm, mat, dugum, yumusak=False)
    o["uv_olcek"] = olcek
    return o


def serit(x0, x1, y0, y1, mat, z=0.0015):
    return kutu(ad("serit"), x0, x1, y0, y1, 0.0, z, mat, Z, pah=0)


# ================================================================ zemin
o = kutu("zemin_kaplama", X0, X1, Y0, Y1, -0.02, 0.0, M["zemin_epoksi"], Z, pah=0)
o["uv_olcek"] = 0.3
o = kutu("zemin_doseme", X0, X1, Y0, Y1, -0.32, -0.02, M["beton"], Z, pah=0.01)
o["uv_olcek"] = 0.5

# yaya yolu (ön): yeşil dolgu, sarı kenar
yz0, yz1 = -5.25, -4.05
serit(-13.6, 9.7, yz0, yz1, M["serit_yesil"], 0.001)
for yy in (yz0, yz1 - 0.08):
    serit(-13.6, 9.7, yy, yy + 0.08, M["serit_sari"])
for i in range(9):  # yaya ikonu yerine beyaz ok işaretleri
    x = -12 + i * 2.6
    serit(x, x + 0.6, -4.7, -4.6, M["serit_beyaz"], 0.002)


def bolge(x0, x1, z0, z1, k=0.06):
    """Three.js x/z dikdörtgeni etrafında sarı bölge çizgisi."""
    a0, a1 = -z1, -z0
    serit(x0, x1, a0, a0 + k, M["serit_sari"])
    serit(x0, x1, a1 - k, a1, M["serit_sari"])
    serit(x0, x0 + k, a0, a1, M["serit_sari"])
    serit(x1 - k, x1, a0, a1, M["serit_sari"])


bolge(-13.2, -9.7, -1.45, 1.45)            # CNC
bolge(-7.05, -4.15, -3.5, -0.7)            # ROB-01
bolge(-2.65, 0.25, 0.7, 3.5)               # ROB-02
bolge(1.75, 3.7, -1.45, 1.15)              # KAL-01
bolge(6.65, 9.15, -1.35, 1.35)             # PAK-01
bolge(12.6, 16.6, -6.55, 1.95)             # DEP-01

# AGV rotası: kesikli sarı bant + durak köşeleri (beyaz)
ROTA = [(10.45, 1.35), (10.45, 4.55), (14.6, 4.55), (14.6, 2.75), (12.0, 2.75), (12.0, 1.35)]
for i in range(len(ROTA)):
    (ax, az), (bx, bz) = ROTA[i], ROTA[(i + 1) % len(ROTA)]
    L = math.hypot(bx - ax, bz - az)
    s = 0.0
    while s < L:
        e = min(L, s + 0.3)
        p0 = (ax + (bx - ax) * s / L, az + (bz - az) * s / L)
        p1 = (ax + (bx - ax) * e / L, az + (bz - az) * e / L)
        cubuk("agv_serit", (p0[0], -p0[1], 0.0008), (p1[0], -p1[1], 0.0008), 0.07, 0.0016, M["serit_sari"], Z, pah=0)
        s += 0.5
for (dx, dz) in (ROTA[0], ROTA[3]):
    r = 0.6
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx, cy = dx + sx * r, -(dz + sz * r)
            serit(min(cx, cx - sx * 0.3), max(cx, cx - sx * 0.3), cy - 0.03, cy + 0.03, M["serit_beyaz"], 0.002)
            serit(cx - 0.03, cx + 0.03, min(cy, cy + sz * 0.3), max(cy, cy + sz * 0.3), M["serit_beyaz"], 0.002)
# depo ağzı tarama (vinç rayı uzantısı)
duzlem("depo_tarama", (14.6, -2.55, 0.0016), 1.3, 1.2, M["etiket"], Z, "+Z", UV_SERIT)

# ================================================================ duvarlar (tek yüzlü, içe bakar)
DUV = [
    # (ad, köşeler sol-alt, sağ-alt, sağ-üst, sol-üst (içeriden bakınca))
    ("arka", lambda z0, z1: [(X0, Y1, z0), (X1, Y1, z0), (X1, Y1, z1), (X0, Y1, z1)]),
    ("sol", lambda z0, z1: [(X0, Y0, z0), (X0, Y1, z0), (X0, Y1, z1), (X0, Y0, z1)]),
    ("sag", lambda z0, z1: [(X1, Y1, z0), (X1, Y0, z0), (X1, Y0, z1), (X1, Y1, z1)]),
    ("on", lambda z0, z1: [(X1, Y0, z0), (X0, Y0, z0), (X0, Y0, z1), (X1, Y0, z1)]),
]
for nm, f in DUV:
    yuzey("duvar_" + nm + "_beton", f(0.0, 1.2), M["beton"], D, 0.5)
    yuzey("duvar_" + nm + "_panel", f(1.2, H + 0.4), M["sandvic"], D, 1.0)

# arka ve sağ duvarda pencere bandı (içe bakan ışıklı camlar + çerçeve)
for i in range(14):
    x = X0 + 1.3 + i * 2.2
    yuzey("pencere", [(x, Y1 - 0.02, 4.7), (x + 1.8, Y1 - 0.02, 4.7), (x + 1.8, Y1 - 0.02, 5.7), (x, Y1 - 0.02, 5.7)], M["pencere"], D)
    for (a0, a1, b0, b1) in ((x - 0.05, x + 1.85, 4.65, 4.7), (x - 0.05, x + 1.85, 5.7, 5.75), (x - 0.05, x, 4.65, 5.75), (x + 1.8, x + 1.85, 4.65, 5.75)):
        kutu(ad("pencere_cerceve"), a0, a1, Y1 - 0.06, Y1 - 0.01, b0, b1, M["alu_profil"], D, pah=0.004)
for i in range(5):
    y = Y0 + 1.0 + i * 2.5
    yuzey("pencere_sag", [(X1 - 0.02, y + 1.8, 4.7), (X1 - 0.02, y, 4.7), (X1 - 0.02, y, 5.7), (X1 - 0.02, y + 1.8, 5.7)], M["pencere"], D)
    for (a0, a1, b0, b1) in ((y - 0.05, y + 1.85, 4.65, 4.7), (y - 0.05, y + 1.85, 5.7, 5.75), (y - 0.05, y, 4.65, 5.75), (y + 1.8, y + 1.85, 4.65, 5.75)):
        kutu(ad("pencere_cerceve"), X1 - 0.06, X1 - 0.01, a0, a1, b0, b1, M["alu_profil"], D, pah=0.004)

# sağ duvarda seksiyonel kapı (AGV / sevkiyat)
ky0, ky1, kh = -2.4, 1.6, 4.2
yuzey("seksiyonel_kapi", [(X1 - 0.03, ky1, 0.0), (X1 - 0.03, ky0, 0.0), (X1 - 0.03, ky0, kh), (X1 - 0.03, ky1, kh)], M["boya_acik"], D, 1.0)
for k in range(1, 8):
    kutu(ad("kapi_ek"), X1 - 0.05, X1 - 0.03, ky0, ky1, k * kh / 8 - 0.01, k * kh / 8 + 0.01, M["boya_koyu"], D, pah=0)
for yy in (ky0 - 0.12, ky1):
    kutu(ad("kapi_kasa"), X1 - 0.1, X1 - 0.02, yy, yy + 0.12, 0.0, kh + 0.1, M["sari_boya"], D, pah=0.004)
kutu("kapi_ust_kutu", X1 - 0.45, X1 - 0.02, ky0 - 0.15, ky1 + 0.15, kh + 0.1, kh + 0.55, M["boya_acik"], D, pah=0.01)
kutu("kapi_tus_kutu", X1 - 0.12, X1 - 0.02, ky1 + 0.3, ky1 + 0.5, 1.3, 1.6, M["sari_boya"], D, pah=0.006)

# arka duvar: hat yazısı, elektrik panoları, uyarı levhaları
yazi("hat_yazi", "HAT-3", (-3.5, Y1 - 0.012, 2.4), 1.4, M["serit_beyaz"], D, kalinlik=0.004)
for i, x in enumerate((-12.6, -11.7)):
    kutu(ad("pano"), x, x + 0.8, Y1 - 0.42, Y1 - 0.02, 0.15, 2.15, M["boya_acik"], D, pah=0.008)
    kutu(ad("pano_kol"), x + 0.68, x + 0.72, Y1 - 0.45, Y1 - 0.42, 1.05, 1.25, M["plastik_siyah"], D, pah=0.004)
    etiket("pano_etiket", (x + 0.4, Y1 - 0.4208, 1.8), 0.24, 0.12, M, D, "-Y", UV_ELEKTRIK)
    boru("pano_kanal", (x + 0.4, Y1 - 0.2, 2.15), (x + 0.4, Y1 - 0.2, 4.4), 0.05, M["celik"], D)
for x in (-7.0, 2.0, 9.5):
    etiket("duvar_levha", (x, Y1 - 0.012, 2.0), 0.6, 0.3, M, D, "-Y", UV_UYARI)

# ================================================================ kolonlar (HEA profil)
def kolon(x, y, dugum, yon="x"):
    b, h, tf, tw = 0.3, 0.29, 0.022, 0.014
    if yon == "x":   # başlıklar duvara paralel (x boyunca)
        pts = [(-b / 2, -h / 2), (b / 2, -h / 2), (b / 2, -h / 2 + tf), (tw / 2, -h / 2 + tf), (tw / 2, h / 2 - tf), (b / 2, h / 2 - tf),
               (b / 2, h / 2), (-b / 2, h / 2), (-b / 2, h / 2 - tf), (-tw / 2, h / 2 - tf), (-tw / 2, -h / 2 + tf), (-b / 2, -h / 2 + tf)]
    else:
        pts = [(-h / 2, -b / 2), (-h / 2 + tf, -b / 2), (-h / 2 + tf, -tw / 2), (h / 2 - tf, -tw / 2), (h / 2 - tf, -b / 2), (h / 2, -b / 2),
               (h / 2, b / 2), (h / 2 - tf, b / 2), (h / 2 - tf, tw / 2), (-h / 2 + tf, tw / 2), (-h / 2 + tf, b / 2), (-h / 2, b / 2)]
    profil(ad("kolon"), [(x + a, y + c) for a, c in pts], 0.02, H, M["celik_konst"], dugum, duzlem="XY", pah=0.003)
    kutu(ad("kolon_ayak"), x - 0.22, x + 0.22, y - 0.22, y + 0.22, 0.0, 0.02, M["celik_konst"], dugum, pah=0.003)
    for dx in (-0.16, 0.16):
        for dy in (-0.16, 0.16):
            silindir(ad("ankraj"), (x + dx, y + dy, 0.035), 0.012, 0.03, M["celik_koyu"], dugum, seg=6)


for x in KOLON_X:
    kolon(min(max(x, X0 + 0.16), X1 - 0.16), Y1 - 0.16, D, "x")
for y in (Y0 + 0.16, (Y0 + Y1) / 2):
    kolon(X0 + 0.16, y, D, "y")
    kolon(X1 - 0.16, y, D, "y")
for x in KOLON_X:  # ön kolonlar çatı düğümünde: genel bakışta çatı ile birlikte gizlenir
    kolon(min(max(x, X0 + 0.16), X1 - 0.16), Y0 + 0.16, C, "x")

# yangın tüpleri (kolon diplerinde)
for x, y in ((KOLON_X[1], Y1 - 0.4), (KOLON_X[3], Y1 - 0.4), (X0 + 0.45, (Y0 + Y1) / 2)):
    silindir(ad("tup"), (x + 0.25, y, 0.35), 0.075, 0.55, M["plastik_kirmizi"], D, seg=24, pah=0.02)
    silindir(ad("tup_bas"), (x + 0.25, y, 0.68), 0.03, 0.08, M["plastik_siyah"], D, seg=16)
    kutu(ad("tup_levha"), x + 0.12, x + 0.38, y + 0.18, y + 0.19, 1.45, 1.7, M["plastik_kirmizi"], D, pah=0)

# ================================================================ çatı makasları, aşıklar, örtü, armatürler
YM = (Y0 + Y1) / 2


def ust(y):
    return H + 0.35 + 0.95 * (1 - abs(y - YM) / ((Y1 - Y0) / 2))


for x in KOLON_X:
    x = min(max(x, X0 + 0.1), X1 - 0.1)
    cubuk("makas_alt", (x, Y0, H), (x, Y1, H), 0.12, 0.12, M["celik_konst"], C)
    cubuk("makas_ust1", (x, Y0, ust(Y0)), (x, YM, ust(YM)), 0.14, 0.14, M["celik_konst"], C)
    cubuk("makas_ust2", (x, YM, ust(YM)), (x, Y1, ust(Y1)), 0.14, 0.14, M["celik_konst"], C)
    n = 10
    for k in range(n + 1):
        y = Y0 + k * (Y1 - Y0) / n
        cubuk("makas_dikme", (x, y, H), (x, y, ust(y)), 0.07, 0.07, M["celik_konst"], C)
        if k < n:
            y2 = Y0 + (k + 1) * (Y1 - Y0) / n
            if y2 <= YM + 0.01:
                cubuk("makas_capraz", (x, y, H), (x, y2, ust(y2)), 0.06, 0.06, M["celik_konst"], C)
            else:
                cubuk("makas_capraz", (x, y, ust(y)), (x, y2, H), 0.06, 0.06, M["celik_konst"], C)
for k in range(9):
    y = Y0 + 0.2 + k * (Y1 - Y0 - 0.4) / 8
    kutu(ad("asik"), X0, X1, y - 0.05, y + 0.05, ust(y) + 0.07, ust(y) + 0.23, M["celik_konst"], C, pah=0.004)
# çatı örtüsü (alttan görünür, aşağı bakar) ve ışıklıklar
for (ya, yb) in ((Y0, YM), (YM, Y1)):
    za, zb = ust(ya) + 0.24, ust(yb) + 0.24
    yuzey("cati_ortu", [(X0, ya, za), (X0, yb, zb), (X1, yb, zb), (X1, ya, za)], M["sandvic"], C, 1.0)
for (ya, yb) in ((-3.2, -2.2), (3.7, 4.7)):
    za, zb = ust(ya) + 0.235, ust(yb) + 0.235
    for i in range(5):
        x = KOLON_X[i] + 1.0
        yuzey("isiklik", [(x, ya, za), (x, yb, zb), (x + 4.3, yb, zb), (x + 4.3, ya, za)], M["pencere"], C)
# kablo kanalı (hat üstünde, makas alt başlığına asılı)
kutu("kablo_kanal", -12.5, 10.5, 0.95, 1.25, H - 0.6, H - 0.52, M["celik"], C, pah=0.004)
for x in KOLON_X[:-1]:
    boru("kanal_aski", (min(max(x, X0 + 0.1), X1 - 0.1), 1.1, H - 0.52), (min(max(x, X0 + 0.1), X1 - 0.1), 1.1, H), 0.008, M["celik"], C)
# armatürler (UFO tipi LED)
for x in [(KOLON_X[i] + KOLON_X[i + 1]) / 2 for i in range(5)]:
    for y in (-3.4, 0.6, 4.6):
        z = H - 0.75
        silindir(ad("armatur"), (x, y, z), 0.24, 0.1, M["boya_koyu"], C, seg=32, pah=0.02)
        for k in range(10):
            a = k / 10 * math.tau
            kutu(ad("armatur_kanat"), x + 0.1 * math.cos(a) - 0.005, x + 0.1 * math.cos(a) + 0.005, y + 0.1 * math.sin(a) - 0.005,
                 y + 0.1 * math.sin(a) + 0.005, z + 0.05, z + 0.11, M["boya_koyu"], C, pah=0.002)
        silindir(ad("armatur_led"), (x, y, z - 0.055), 0.2, 0.012, M["led_tavan"], C, seg=32)
        boru("armatur_aski", (x, y, z + 0.05), (x, y, ust(y) + 0.07), 0.006, M["celik"], C)

bitir("SALON", {}, {}, ARG.get("cikti", "salon"))
