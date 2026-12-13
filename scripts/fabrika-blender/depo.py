"""Otomatik depo: iki sıra paletli raf (mavi dikme çerçeveleri, turuncu kirişler, tel ızgara raf tabanları), koridorda
raylı istif vinci, giriş istasyonu ve tel kafes çevre çiti.

Çalıştırma: bash scripts/fabrika-blender/uret.sh depo.py DEP depo 1536 192 1
Koordinatlar Three.js yerel (makine kökü x=14.6, z=-2.3). Ölçüler holografik DEP-01 ile aynı (fabrika-veri.ts DEPO):
raflar x ±1.2 (dikmeler ±0.55), 8 göz z -4..4, kirişler y 0.12 + l·0.95, üst 4.0; koridor x=0.
Hareketli düğümler (web tarafı holografik vinçten kopyalar):
  DEP_vinc (0,0,0) z boyunca > DEP_asansor (0, 0.6, 0) y boyunca > DEP_tasinan (0, 0.86, 0) taşınan koli
Kabuk: DEP_kabuk_sol / _sag (x ±1.82 tel çit), DEP_kabuk_arka (z -4.08).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, duzlem, sahneyi_temizle, tup, yazi  # noqa: E402
from parca import (  # noqa: E402
    UV_PLAKA, UV_UYARI, T, arguman, bitir, cubuk, direk, etiket, ikaz_kulesi, kafes_panel, kutuT, silindirT,
)

ARG = arguman()
KOL["ad"] = "DEP"
sahneyi_temizle()
M = malzemeleri_kur()
G, VI, AS, TS = "DEP_govde", "DEP_vinc", "DEP_asansor", "DEP_tasinan"
SOL, SAG, ARKA = "DEP_kabuk_sol", "DEP_kabuk_sag", "DEP_kabuk_arka"
boya, koyu = M["boya_acik"], M["boya_koyu"]

Z0, Z1, TOP, KATY = -4.0, 4.0, 4.0, 0.95

# ================================================================ raflar
for lx in (-1.2, 1.2):
    for yan in (-0.55, 0.55):
        x = lx + yan
        for b in range(9):
            z = Z0 + b
            kutuT("dikme", 0.08, TOP, 0.06, x, TOP / 2, z, M["raf_mavi"], G, pah=0.004)
            kutuT("dikme_ayak", 0.14, 0.01, 0.12, x, 0.005, z, M["raf_mavi"], G, pah=0.002)
        for l in range(5):
            y = 0.12 + l * KATY
            for b in range(8):
                kutuT("kiris", 0.05, 0.1, 0.96, x, y, Z0 + b + 0.5, M["raf_turuncu"], G, pah=0.004)
    # çerçeve çaprazları (ön-arka dikme arası, zikzak) ve üst bağlar
    for b in range(9):
        z = Z0 + b
        for k in range(4):
            y0, y1 = 0.3 + k * 0.92, 0.3 + (k + 1) * 0.92
            s_ = 1 if k % 2 == 0 else -1
            a, c = (lx - s_ * 0.51, y0), (lx + s_ * 0.51, y1)
            cubuk("capraz", T(a[0], a[1], z), T(c[0], c[1], z), 0.03, 0.02, M["raf_mavi"], G)
        kutuT("yatay_bag", 1.02, 0.03, 0.02, lx, 0.25, z, M["raf_mavi"], G, pah=0.002)
    # tel ızgara raf tabanları (koliler bunun üstünde: kutu tabanı y 0.2 + kat·0.95)
    for l in range(4):
        for b in range(8):
            o = kutuT("izgara", 1.04, 0.01, 0.9, lx, 0.175 + l * KATY, Z0 + b + 0.5, M["kafes"], G, pah=0)
            o["uv_olcek"] = 1.0
    # göz etiketleri (ön kiriş)
    for b in range(8):
        for l in range(4):
            etiket("goz_etiket", T(lx + 0.5751 if lx < 0 else lx - 0.5751, 0.12 + l * KATY, Z0 + b + 0.5), 0.08, 0.04, M, G, "+X" if lx < 0 else "-X", UV_PLAKA)
# koridor üst bağları ve üst ray
for z in (-3.0, -1.0, 1.0, 3.0):
    kutuT("ust_bag", 1.3, 0.08, 0.06, 0, TOP - 0.04, z, M["raf_mavi"], G, pah=0.004)
kutuT("ust_ray", 0.1, 0.06, 9.4, 0, TOP + 0.02, 0.7, M["celik"], G, pah=0.004)
kutuT("zemin_ray", 0.14, 0.04, 9.4, 0, 0.02, 0.7, M["celik"], G, pah=0.004)
kutuT("zemin_ray_taban", 0.3, 0.008, 9.4, 0, 0.004, 0.7, koyu, G, pah=0.002)
for z in (5.3, -3.9):
    kutuT("ray_tampon", 0.24, 0.2, 0.1, 0, 0.1, z, M["sari_boya"], G, pah=0.01)
# giriş istasyonu (koridor ağzı): makaralı konveyör
for s in (-1, 1):
    kutuT("giris_yan", 0.06, 0.08, 0.9, s * 0.38, 0.66, 4.85, koyu, G, pah=0.004)
    for z in (4.45, 5.25):
        kutuT("giris_ayak", 0.05, 0.62, 0.05, s * 0.38, 0.31, z, koyu, G, pah=0.003)
zr = 4.45
while zr < 5.3:
    silindirT("giris_makara", 0.03, 0.7, 0, 0.68, zr, M["celik"], G, eksen="X", seg=16)
    zr += 0.1
lx_, ly_, _ = T(1.75, 0, 4.0)
ikaz_kulesi(lx_, ly_, TOP, M, G, boy=0.04)
# tabela
kutuT("tabela", 1.0, 0.3, 0.03, -1.2, 3.75, 4.06, koyu, G, pah=0.006)
yazi("tabela_yazi", "DEP-01", T(-1.2, 3.68, 4.077), 0.14, M["serit_beyaz"], G, kalinlik=0.003)

# ================================================================ istif vinci (DEP_vinc)
kutuT("vinc_taban", 0.5, 0.17, 0.95, 0, 0.115, -0.125, boya, VI, pah=0.012)
for z in (-0.5, 0.25):
    silindirT("vinc_teker", 0.07, 0.06, 0, 0.07, z, M["celik_koyu"], VI, eksen="X", seg=24, pah=0.004)
kutuT("vinc_motor", 0.22, 0.16, 0.2, 0.17, 0.28, -0.48, M["boya_mavi"], VI, pah=0.01)
kutuT("vinc_direk", 0.16, TOP - 0.21, 0.24, 0, 0.2 + (TOP - 0.21) / 2, -0.45, boya, VI, pah=0.012)
kutuT("vinc_ray", 0.04, TOP - 0.4, 0.03, 0, 0.3 + (TOP - 0.4) / 2, -0.32, M["celik"], VI, pah=0.003)
kutuT("vinc_ust_araba", 0.3, 0.12, 0.5, 0, TOP - 0.07, -0.35, boya, VI, pah=0.01)
for z in (-0.5, -0.2):
    silindirT("ust_makara", 0.035, 0.03, 0, TOP - 0.01, z, M["kaucuk"], VI, eksen="Z", seg=16)
kutuT("vinc_kabin", 0.36, 0.9, 0.2, 0, 0.75, -0.67, koyu, VI, pah=0.01)
etiket("vinc_kabin_etiket", T(0.1811, 0.9, -0.67), 0.1, 0.1, M, VI, "+X", UV_UYARI)
kutuT("vinc_kablo", 0.02, TOP - 0.6, 0.05, -0.09, 0.3 + (TOP - 0.6) / 2, -0.5, M["plastik_siyah"], VI, pah=0.002)
tup("vinc_kablo_dongu", [T(-0.09, 0.32, -0.5), T(-0.2, 0.25, -0.75), T(-0.15, 0.4, -0.78)], 0.012, M["plastik_siyah"], VI)

# ================================================================ asansör (DEP_asansor, pivot y 0.6)
AY = 0.6
kutuT("asansor_plaka", 0.5, 0.06, 0.62, 0, AY, 0, koyu, AS, pah=0.006)
kutuT("asansor_arka", 0.46, 0.5, 0.04, 0, AY + 0.2, -0.31, koyu, AS, pah=0.006)
for z in (-0.18, 0.18):
    kutuT("catal", 0.9, 0.035, 0.08, 0, AY + 0.048, z, M["alu"], AS, pah=0.004)
for x in (-0.2, 0.2):
    kutuT("asansor_rulman", 0.05, 0.08, 0.05, x * 0.4, AY + 0.35, -0.345, M["celik"], AS, pah=0.004)
yazi("asansor_yazi", "MAX 250 kg", T(0, AY + 0.2, -0.288), 0.035, M["serit_beyaz"], AS, kalinlik=0.002)

# ================================================================ taşınan koli (DEP_tasinan)
kutuT("tasinan_koli", 0.74, 0.42, 0.74, 0, AY + 0.26, 0, M["karton"], TS, pah=0.008)
kutuT("tasinan_bant", 0.75, 0.42, 0.08, 0, AY + 0.26, 0, M["bant"], TS, pah=0.004)

# ================================================================ kabuk: tel çit
for s, dug in ((-1, SOL), (1, SAG)):
    x = s * 1.82
    for k in range(4):
        za, zb = Z0 + k * 2 + 0.04, Z0 + (k + 1) * 2 - 0.04
        kafes_panel(M, dug, T(x, 0, za)[:2], T(x, 0, zb)[:2], 0.1, 2.3)
    for k in range(5):
        bx, by, _ = T(x, 0, Z0 + k * 2)
        direk(M, G, bx, by, 2.35, mat="sari_boya")
    etiket("cit_uyari", T(x - s * 0.014, 1.5, 0.0), 0.3, 0.15, M, dug, "+X" if s < 0 else "-X", UV_UYARI)
kafes_panel(M, ARKA, T(-1.78, 0, Z0 - 0.08)[:2], T(1.78, 0, Z0 - 0.08)[:2], 0.1, 2.3)

pivot = {
    VI: (0, 0, 0), AS: (0, AY, 0), TS: (0, AY + 0.26, 0),
    SOL: (-1.82, 1.2, 0), SAG: (1.82, 1.2, 0), ARKA: (0, 1.2, Z0 - 0.08),
}
ebeveyn = {AS: VI, TS: AS}
bitir("DEP", pivot, ebeveyn, ARG.get("cikti", "depo"), gizle=(SOL, SAG, ARKA))
