"""Koli paketleme makinesi: boyalı çelik şasi, pnömatik pres, kapak katlama kanatları, yassı koli magazini,
sıcak tutkal ünitesi, operatör kutusu ve polikarbon pencereli kabuk.

Çalıştırma: bash scripts/fabrika-blender/uret.sh paket.py PAK paket 1024 192 1
Koordinatlar Three.js yerel (makine kökü x=7.9, z=0). Ölçüler ve hareketli düğümler holografik PAK-01 ile aynı:
  PAK_pres (0, 1.75, 0): baskı plakası, web tarafı y'yi holografik pres grubundan kopyalar
  PAK_kanat1 (0, 1.25, 0.24) / PAK_kanat2 (0, 1.25, -0.24): menteşe ekseni X, kanat +z / -z yönünde uzanır
Kabuk: PAK_kabuk_ust (y 2.33), PAK_kabuk_on / _arka (z ±1.2), PAK_kabuk_sol / _sag (x ±1.1, bant üstü y 1.1-2.3).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, sahneyi_temizle, tup, yazi  # noqa: E402
from parca import UV_ELEKTRIK, UV_UYARI, T, arguman, bitir, etiket, ikaz_kulesi, kutuT, silindirT  # noqa: E402

ARG = arguman()
KOL["ad"] = "PAK"
sahneyi_temizle()
M = malzemeleri_kur()
G, PRES, K1, K2 = "PAK_govde", "PAK_pres", "PAK_kanat1", "PAK_kanat2"
UST, ON, ARKA, SOL, SAG = "PAK_kabuk_ust", "PAK_kabuk_on", "PAK_kabuk_arka", "PAK_kabuk_sol", "PAK_kabuk_sag"
boya, koyu = M["boya_acik"], M["boya_koyu"]

# ================================================================ şasi
for x in (-1.05, 1.05):
    for z in (-1.15, 1.15):
        kutuT("dikme", 0.09, 2.3, 0.09, x, 1.15, z, boya, G, pah=0.006)
        kutuT("dikme_ayak", 0.18, 0.014, 0.18, x, 0.007, z, koyu, G, pah=0.003)
        silindirT("ayak_ped", 0.045, 0.024, x, 0.026, z, M["kaucuk"], G, seg=16)
for z in (-1.15, 1.15):
    kutuT("ust_kiris", 2.01, 0.08, 0.09, 0, 2.26, z, boya, G, pah=0.006)
    kutuT("alt_kiris", 2.01, 0.07, 0.07, 0, 0.25, z, boya, G, pah=0.005)
for x in (-1.05, 1.05):
    kutuT("yan_kiris", 0.09, 0.08, 2.21, x, 2.26, 0, boya, G, pah=0.006)
# pres köprüsü ve silindir gövdesi (sabit)
kutuT("pres_koprusu", 0.16, 0.12, 2.21, 0, 2.2, 0, boya, G, pah=0.008)
kutuT("pres_flans", 0.3, 0.05, 0.3, 0, 2.12, 0, koyu, G, pah=0.006)
silindirT("pres_silindir", 0.11, 0.42, 0, 1.92, 0, M["alu"], G, seg=40, pah=0.006)
silindirT("pres_kapak", 0.125, 0.05, 0, 1.69, 0, koyu, G, seg=40, pah=0.006)
for dx in (-0.06, 0.06):
    silindirT("pres_rakor", 0.012, 0.04, dx, 2.0, 0.115, M["plastik_mavi"], G, eksen="Z", seg=12)
tup("pres_hortum1", [T(-0.06, 2.0, 0.14), T(-0.2, 2.05, 0.4), T(-0.45, 2.2, 0.9), T(-0.9, 2.22, 1.1)], 0.01, M["plastik_mavi"], G)
tup("pres_hortum2", [T(0.06, 2.0, 0.14), T(0.25, 2.07, 0.4), T(0.5, 2.21, 0.9), T(0.95, 2.22, 1.1)], 0.01, M["plastik_mavi"], G)
# kılavuz rayları (bant boyunca) ve kanat menteşe blokları
for z in (-0.46, 0.46):
    kutuT("kilavuz", 2.0, 0.05, 0.012, 0, 0.88, z, M["paslanmaz"], G, pah=0.002)
    for x in (-0.8, 0.0, 0.8):
        kutuT("kilavuz_tutucu", 0.03, 0.1, 0.06, x, 0.85, z + (0.035 if z > 0 else -0.035), M["celik_koyu"], G, pah=0.003)
for z in (-0.24, 0.24):
    for x in (-0.28, 0.28):
        kutuT("mentese", 0.04, 0.06, 0.05, x, 1.25, z, M["celik_koyu"], G, pah=0.004)
    kutuT("mentese_kiris", 0.04, 0.04, 0.3, 0.3, 1.34, z + (0.12 if z > 0 else -0.12), M["alu_profil"], G, pah=0.003)

# ================================================================ pres (hareketli)
kutuT("pres_plaka", 0.56, 0.1, 0.56, 0, 1.75, 0, M["alu"], PRES, pah=0.008)
kutuT("pres_ped", 0.5, 0.02, 0.5, 0, 1.69, 0, M["kaucuk"], PRES, pah=0.003)
silindirT("pres_mil", 0.035, 0.7, 0, 1.75 + 0.38, 0, M["paslanmaz"], PRES, seg=24)
for dx, dz in ((-0.2, -0.2), (0.2, 0.2)):
    silindirT("pres_kilavuz", 0.014, 0.6, dx, 1.75 + 0.33, dz, M["paslanmaz"], PRES, seg=16)

# ================================================================ kanatlar (menteşe ekseni X)
kutuT("kanat1", 0.5, 0.03, 0.22, 0, 1.25, 0.24 + 0.11, M["alu"], K1, pah=0.004)
kutuT("kanat1_ped", 0.44, 0.012, 0.16, 0, 1.235, 0.24 + 0.12, M["kaucuk"], K1, pah=0.002)
kutuT("kanat2", 0.5, 0.03, 0.22, 0, 1.25, -0.24 - 0.11, M["alu"], K2, pah=0.004)
kutuT("kanat2_ped", 0.44, 0.012, 0.16, 0, 1.235, -0.24 - 0.12, M["kaucuk"], K2, pah=0.002)

# ================================================================ yassı koli magazini (arka)
kutuT("magazin_taban", 0.75, 0.12, 0.45, -0.2, 0.06, -0.85, koyu, G, pah=0.006)
for k in range(6):
    kutuT("yassi_koli", 0.7, 0.05, 0.42, -0.2, 0.145 + k * 0.052, -0.85, M["karton"], G, pah=0.003)
for x in (-0.58, 0.18):
    kutuT("magazin_dikme", 0.03, 0.6, 0.03, x, 0.42, -1.08, M["alu_profil"], G, pah=0.002)
    kutuT("magazin_dikme", 0.03, 0.6, 0.03, x, 0.42, -0.62, M["alu_profil"], G, pah=0.002)

# ================================================================ sıcak tutkal ünitesi (ön sağ)
kutuT("tutkal_govde", 0.36, 0.5, 0.36, 0.7, 1.25, 0.75, M["plastik_gri"], G, pah=0.012)
kutuT("tutkal_kapak", 0.32, 0.04, 0.32, 0.7, 1.52, 0.75, M["plastik_turuncu"], G, pah=0.008)
kutuT("tutkal_ekran", 0.14, 0.08, 0.005, 0.7, 1.35, 0.9325, M["ekran"], G, pah=0)
kutuT("tutkal_raf", 0.4, 0.03, 0.4, 0.7, 0.985, 0.75, boya, G, pah=0.004)
kutuT("tutkal_raf_kol", 0.04, 0.04, 0.33, 0.7, 0.985, 0.99, boya, G, pah=0.003)
tup("tutkal_hortum", [T(0.6, 1.1, 0.6), T(0.45, 1.25, 0.45), T(0.3, 1.33, 0.3), T(0.16, 1.32, 0.3)], 0.018, M["plastik_siyah"], G)
kutuT("tutkal_tabanca", 0.06, 0.05, 0.05, 0.14, 1.32, 0.3, M["celik_koyu"], G, pah=0.004)
etiket("tutkal_sicak", T(0.7, 1.2, 0.9325), 0.08, 0.08, M, G, "-Y", UV_UYARI)

# ================================================================ operatör kutusu (sağ ön dikme dışında, kabuk altında)
kutuT("op_kutu", 0.1, 0.3, 0.26, 1.16, 0.9, 0.95, koyu, G, pah=0.01)
for k, m in enumerate(("buton_yesil", "buton_sari", "buton_kirmizi")):
    silindirT("op_buton", 0.022, 0.02, 1.215, 0.98 - k * 0.07, 0.9, M[m], G, eksen="X", seg=20, pah=0.003)
silindirT("op_acil", 0.03, 0.025, 1.215, 0.9, 1.02, M["buton_kirmizi"], G, eksen="X", seg=24, pah=0.006)
lx, ly, _ = T(1.05, 0, -1.15)
ikaz_kulesi(lx, ly, 2.3, M, G, boy=0.03)
etiket("pano_etiket", T(-0.85, 0.5, 1.196), 0.12, 0.06, M, G, "-Y", UV_ELEKTRIK)

# ================================================================ kabuk
kutuT("cati", 2.0, 0.05, 2.2, 0, 2.33, 0, boya, UST, pah=0.006)
for x in (-0.55, 0.0, 0.55):
    kutuT("cati_nervur", 0.04, 0.03, 2.1, x, 2.37, 0, boya, UST, pah=0.004)
yazi("cati_yazi", "PACK", T(0, 2.07, 1.24), 0.08, koyu, ON, kalinlik=0.002)


def pencere(dug, merkez, w, h, eksen):
    """Boya çerçeveli polikarbon pencere. eksen 'z': panel x-y düzleminde, 'x': z-y düzleminde."""
    cx, cy, cz = merkez
    t = 0.035
    for (a, b, da, db) in ((0, h / 2 - 0.03, w, 0.06), (0, -h / 2 + 0.03, w, 0.06), (-w / 2 + 0.03, 0, 0.06, h), (w / 2 - 0.03, 0, 0.06, h)):
        if eksen == "z":
            kutuT("pencere_cerceve", da, db, t, cx + a, cy + b, cz, boya, dug, pah=0.006)
        else:
            kutuT("pencere_cerceve", t, db, da, cx, cy + b, cz + a, boya, dug, pah=0.006)
    if eksen == "z":
        kutuT("pencere_cam", w - 0.1, h - 0.1, 0.008, cx, cy, cz, M["cam"], dug, pah=0)
    else:
        kutuT("pencere_cam", 0.008, h - 0.1, w - 0.1, cx, cy, cz, M["cam"], dug, pah=0)


pencere(ON, (0, 1.3, 1.2), 2.2, 2.0, "z")
kutuT("on_tutamak", 0.3, 0.03, 0.03, 0, 1.0, 1.235, M["celik"], ON, pah=0.004)
etiket("on_uyari", T(0.7, 2.05, 1.2195), 0.12, 0.12, M, ON, "-Y", UV_UYARI)
pencere(ARKA, (0, 1.3, -1.2), 2.2, 2.0, "z")
pencere(SOL, (-1.1, 1.7, 0), 2.4, 1.2, "x")
pencere(SAG, (1.1, 1.7, 0), 2.4, 1.2, "x")

pivot = {
    PRES: (0, 1.75, 0), K1: (0, 1.25, 0.24), K2: (0, 1.25, -0.24),
    UST: (0, 2.33, 0), ON: (0, 1.3, 1.2), ARKA: (0, 1.3, -1.2), SOL: (-1.1, 1.7, 0), SAG: (1.1, 1.7, 0),
}
bitir("PAK", pivot, {}, ARG.get("cikti", "paket"), gizle=(UST, ON, ARKA, SOL, SAG))
