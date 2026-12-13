"""6 eksenli endüstriyel robot hücresi (kaynak ya da montaj), web sahnesindeki ters kinematikle birebir eklemler.

Çalıştırma:
  bash scripts/fabrika-blender/uret.sh robot.py ROB rob-kaynak 1024 192 1 tip=kaynak
  bash scripts/fabrika-blender/uret.sh robot.py ROB rob-montaj 1024 192 1 tip=montaj
Koordinatlar Three.js yerel (makine kökü), `T()` ile çevrilir. Eklem pivotları fabrika-3b.ts `robotKur` ile aynı:
  ROB_taret (0, 0.46, 0) dönüş Y   > ROB_omuz (0, 0.75, 0) dönüş Z   > ROB_dirsek (L1, 0.75, 0)   > ROB_bilek (L1+L2, 0.75, 0)
  montaj: ROB_parmak1/2 (bilek + (0.27, 0, ±0.07)), ROB_tutulan (bilek + (L3+0.02, 0, 0))
Dinlenme duruşunda kol +X yönünde yataydır; web tarafı holografik iskeletin dönüş/konumlarını aynen kopyalar.
Hücre: konveyör yerel z = yz·1.75'te; kafes paneller (kabuk) z = -yz·1.6 arka, x = ±1.3 yanlar, 1.95 tavan.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, altigen, sahneyi_temizle, tup, yazi  # noqa: E402
from parca import (  # noqa: E402
    UV_ELEKTRIK, UV_UYARI, T, ad, arguman, bitir, direk, etiket, ikaz_kulesi, kafes_panel, kafes_tavan, kutuT, silindirT,
)

ARG = arguman()
TIP = ARG.get("tip", "kaynak")
yz = 1 if TIP == "kaynak" else -1
KOL["ad"] = "ROB"
sahneyi_temizle()
M = malzemeleri_kur()

L1, L2, L3, H0 = 1.15, 1.05, 0.34, 0.75
G, TR, OM, DR, BL = "ROB_govde", "ROB_taret", "ROB_omuz", "ROB_dirsek", "ROB_bilek"
P1, P2, TUT = "ROB_parmak1", "ROB_parmak2", "ROB_tutulan"
ARKA, SOL, SAG, UST = "ROB_kabuk_arka", "ROB_kabuk_sol", "ROB_kabuk_sag", "ROB_kabuk_ust"
boya = M["boya_acik"]       # robot gövde boyası: arızada kırmızıya döner
koyu = M["boya_koyu"]

# ================================================================ taban (sabit)
kutuT("taban_plaka", 0.8, 0.03, 0.8, 0, 0.015, 0, koyu, G, pah=0.004)
kutuT("taban_yukselti", 0.6, 0.11, 0.6, 0, 0.085, 0, koyu, G, pah=0.008)
for dx in (-0.34, 0.34):
    for dz in (-0.34, 0.34):
        altigen(ad("ankraj"), T(dx, 0.04, dz), 0.016, 0.02, M["celik_koyu"], G)
silindirT("j1_govde", 0.36, 0.32, 0, 0.3, 0, boya, G, seg=48, r2=0.32, pah=0.02)
kutuT("konnektor_kutu", 0.14, 0.14, 0.22, -0.36, 0.24, 0, koyu, G, pah=0.01)
for dz in (-0.05, 0.05):
    silindirT("konnektor", 0.025, 0.05, -0.45, 0.24, dz, M["celik"], G, eksen="X", seg=16)

# ================================================================ taret (J1, Y ekseni)
silindirT("taret_disk", 0.31, 0.08, 0, 0.5, 0, boya, TR, seg=48, pah=0.01)
kutuT("taret_govde", 0.42, 0.3, 0.42, -0.04, 0.68, 0, boya, TR, pah=0.05, parca=3)
kutuT("taret_yanak", 0.36, 0.34, 0.08, 0, 0.75, -0.2, boya, TR, pah=0.03, parca=3)
silindirT("j2_motor", 0.1, 0.18, 0, 0.75, -0.32, koyu, TR, eksen="Z", seg=32, pah=0.01)
silindirT("j2_motor_kapak", 0.075, 0.03, 0, 0.75, -0.425, M["plastik_siyah"], TR, eksen="Z", seg=32, pah=0.006)
silindirT("j1_motor", 0.075, 0.2, -0.26, 0.72, 0.1, koyu, TR, seg=32, pah=0.01)

# ================================================================ omuz (J2, alt kol L1)
silindirT("omuz_gobek", 0.19, 0.24, 0, H0, 0.0, boya, OM, eksen="Z", seg=48, pah=0.015)
kutuT("alt_kol", 0.92, 0.21, 0.2, 0.58, H0, 0.0, boya, OM, pah=0.05, parca=3)
silindirT("dirsek_patron", 0.14, 0.2, L1, H0, -0.02, boya, OM, eksen="Z", seg=40, pah=0.012)
tup("alt_kol_kablo", [T(0.05, H0 + 0.2, 0.06), T(0.4, H0 + 0.13, 0.06), T(0.9, H0 + 0.13, 0.06), T(1.1, H0 + 0.2, 0.06)], 0.018, M["kaucuk"], OM)

# ================================================================ dirsek (J3, ön kol L2)
silindirT("j3_govde", 0.15, 0.24, L1, H0, 0.04, boya, DR, eksen="Z", seg=48, pah=0.015)
silindirT("j3_motor", 0.07, 0.17, L1, H0 + 0.2, 0.04, koyu, DR, seg=32, pah=0.01)
kutuT("on_kol_govde", 0.36, 0.22, 0.22, L1 + 0.22, H0, 0.02, boya, DR, pah=0.045, parca=3)
silindirT("on_kol_boru", 0.085, 0.66, L1 + 0.72, H0, 0.0, boya, DR, eksen="X", seg=40, r2=0.075, pah=0.006)
silindirT("j4_halka", 0.092, 0.018, L1 + 0.42, H0, 0.0, koyu, DR, eksen="X", seg=40)
tup("on_kol_kablo", [T(L1 + 0.05, H0 + 0.17, 0.0), T(L1 + 0.4, H0 + 0.14, 0.0), T(L1 + 0.85, H0 + 0.11, 0.0), T(L1 + 1.0, H0 + 0.1, 0.0)], 0.014, M["kaucuk"], DR)

# ================================================================ bilek (J5 + flanş + takım)
bx = L1 + L2
silindirT("j5_govde", 0.085, 0.19, bx, H0, 0.0, boya, BL, eksen="Z", seg=40, pah=0.01)
silindirT("j6_govde", 0.058, 0.07, bx + 0.08, H0, 0.0, koyu, BL, eksen="X", seg=32, pah=0.006)
silindirT("flans", 0.05, 0.014, bx + 0.122, H0, 0.0, M["celik"], BL, eksen="X", seg=32, pah=0.002)
if TIP == "kaynak":
    silindirT("carpisma_sensor", 0.045, 0.05, bx + 0.154, H0, 0, M["plastik_siyah"], BL, eksen="X", seg=32, pah=0.006)
    silindirT("torc_govde", 0.026, 0.12, bx + 0.24, H0, 0, M["plastik_siyah"], BL, eksen="X", seg=24, pah=0.004)
    silindirT("torc_meme", 0.021, 0.06, bx + 0.31, H0, 0, M["bakir"], BL, eksen="X", seg=24, r2=0.015, pah=0.002)
    silindirT("torc_uc", 0.005, 0.012, bx + 0.346, H0, 0, M["bakir"], BL, eksen="X", seg=12)
    tup("torc_kablo", [T(bx + 0.17, H0 + 0.04, 0), T(bx + 0.12, H0 + 0.12, 0), T(bx - 0.05, H0 + 0.14, 0)], 0.016, M["kaucuk"], BL)
else:
    kutuT("tutucu_govde", 0.12, 0.2, 0.22, bx + 0.19, H0, 0, M["alu_profil"], BL, pah=0.008)
    kutuT("tutucu_kapak", 0.02, 0.21, 0.23, bx + 0.14, H0, 0, M["plastik_siyah"], BL, pah=0.004)
    for dz in (-0.05, 0.05):
        silindirT("hava_rakor", 0.008, 0.03, bx + 0.19, H0 + 0.115, dz, M["plastik_mavi"], BL, seg=12)
    kutuT("parmak1", 0.14, 0.04, 0.05, bx + 0.27, H0, 0.07, M["celik"], P1, pah=0.004)
    kutuT("parmak1_ped", 0.08, 0.035, 0.006, bx + 0.3, H0, 0.042, M["kaucuk"], P1, pah=0.001)
    kutuT("parmak2", 0.14, 0.04, 0.05, bx + 0.27, H0, -0.07, M["celik"], P2, pah=0.004)
    kutuT("parmak2_ped", 0.08, 0.035, 0.006, bx + 0.3, H0, -0.042, M["kaucuk"], P2, pah=0.001)
    # tutulan kapak parçası: holografik kutu 0.14 x 0.08 x 0.14 (web tarafı z'de 90° döndürür)
    kutuT("tutulan_kapak", 0.14, 0.08, 0.14, bx + L3 + 0.02, H0, 0, M["alu"], TUT, pah=0.006)

# ================================================================ hücre: direkler, kafesler, ikaz kulesi
zA, zB = -yz * 1.6, yz * 0.9          # arka ve açık (konveyör) taraf
for x in (-1.3, 1.3):
    for z in (zA, zB):
        bx_, by_, _ = T(x, 0, z)
        direk(M, G, bx_, by_, 2.0)
    # açık taraftaki direklerde ışık perdesi şeridi
    bx_, by_, _ = T(x, 0, zB)
    kutuT("isik_perdesi", 0.02, 1.6, 0.03, x - math.copysign(0.035, x), 0.95, zB, M["plastik_siyah"], G, pah=0.003)
kafes_panel(M, ARKA, T(-1.27, 0, zA)[:2], T(1.27, 0, zA)[:2], 0.1, 1.9)
kafes_panel(M, SOL, T(-1.3, 0, zA + yz * 0.03)[:2], T(-1.3, 0, zB - yz * 0.03)[:2], 0.1, 1.9)
kafes_panel(M, SAG, T(1.3, 0, zA + yz * 0.03)[:2], T(1.3, 0, zB - yz * 0.03)[:2], 0.1, 1.9)
ya, yb = sorted((-zA, -zB))
kafes_tavan(M, UST, -1.3, 1.3, ya, yb, 1.96)
etiket("kafes_etiket", T(0.6, 1.3, zA + yz * 0.02), 0.3, 0.15, M, ARKA, "-Y" if yz > 0 else "+Y", UV_UYARI)
lx, ly, _ = T(1.3, 0, zA)
ikaz_kulesi(lx, ly, 2.0, M, G, boy=0.04)

# ================================================================ hücre donanımı
if TIP == "kaynak":
    # kaynak güç kaynağı (tekerlekli), tel besleyici + makara, robot kontrol kabini
    kutuT("guc_kaynagi", 0.5, 0.6, 0.4, -0.75, 0.38, -1.2, M["boya_mavi"], G, pah=0.02)
    kutuT("guc_on_panel", 0.4, 0.22, 0.01, -0.75, 0.52, -0.995, M["plastik_siyah"], G, pah=0.003)
    for dx in (-0.1, 0.1):
        silindirT("guc_dugme", 0.025, 0.02, -0.75 + dx, 0.42, -0.99, M["plastik_gri"], G, eksen="Z", seg=20)
    for dx in (-0.2, 0.2):
        for dz in (-1.35, -1.05):
            silindirT("teker", 0.04, 0.03, -0.75 + dx, 0.04, dz, M["kaucuk"], G, eksen="X", seg=20)
    kutuT("besleyici", 0.35, 0.3, 0.3, 0.6, 0.3, -0.55, M["boya_mavi"], G, pah=0.015)
    silindirT("tel_makara", 0.16, 0.1, 0.6, 0.62, -0.55, M["celik_koyu"], G, eksen="Z", seg=40, pah=0.004)
    silindirT("tel_sargi", 0.13, 0.085, 0.6, 0.62, -0.55, M["bakir"], G, eksen="Z", seg=40)
    tup("tel_kanal", [T(0.6, 0.62, -0.4), T(0.45, 0.8, -0.25), T(0.15, 0.95, -0.1), T(0.0, 0.92, -0.05)], 0.02, M["kaucuk"], G)
    tup("guc_kablo", [T(-0.55, 0.3, -1.0), T(-0.1, 0.05, -0.8), T(0.45, 0.2, -0.55)], 0.018, M["kaucuk"], G)
    kutuT("kontrol_kabin", 0.5, 1.1, 0.42, 0.85, 0.57, -1.32, koyu, G, pah=0.012)
    etiket("kabin_etiket", T(0.85, 0.95, -1.1095), 0.2, 0.1, M, G, "-Y", UV_ELEKTRIK)
else:
    # parça masası ve tepsisi, robot kontrol kabini
    kutuT("masa_ust", 0.9, 0.04, 0.6, 0, 0.79, 1.15, M["paslanmaz"], G, pah=0.004)
    for dx in (-0.4, 0.4):
        for dz in (-0.25, 0.25):
            kutuT("masa_ayak", 0.05, 0.77, 0.05, dx, 0.385, 1.15 + dz, M["alu_profil"], G, pah=0.003)
    kutuT("tepsi", 0.8, 0.03, 0.52, 0, 0.825, 1.15, M["plastik_mavi"], G, pah=0.006)
    for k in range(6):
        kutuT("tepsi_kapak", 0.14, 0.08, 0.14, -0.3 + (k % 3) * 0.3, 0.88, 1.15 - 0.13 + (k // 3) * 0.26, M["alu"], G, pah=0.006)
    kutuT("kontrol_kabin", 0.5, 1.1, 0.42, -0.95, 0.57, 1.32, koyu, G, pah=0.012)
    etiket("kabin_etiket", T(-0.95, 0.95, 1.1095), 0.2, 0.1, M, G, "+Y", UV_ELEKTRIK)

pivot = {
    TR: (0, 0.46, 0), OM: (0, H0, 0), DR: (L1, H0, 0), BL: (L1 + L2, H0, 0),
    P1: (L1 + L2 + 0.27, H0, 0.07), P2: (L1 + L2 + 0.27, H0, -0.07), TUT: (L1 + L2 + L3 + 0.02, H0, 0),
    ARKA: (0, 1.0, zA), SOL: (-1.3, 1.0, (zA + zB) / 2), SAG: (1.3, 1.0, (zA + zB) / 2), UST: (0, 1.96, (zA + zB) / 2),
}
ebeveyn = {OM: TR, DR: OM, BL: DR, P1: BL, P2: BL, TUT: BL}
bitir("ROB", pivot, ebeveyn, ARG.get("cikti", "rob-" + TIP), gizle=(ARKA, SOL, SAG, UST))
