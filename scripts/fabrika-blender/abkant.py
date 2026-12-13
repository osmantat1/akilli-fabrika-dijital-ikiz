"""CNC abkant pres (hidrolik büküm presi, 160 ton x 3200 mm): gerçek ölçüde, parametrik, Python ile.

Çalıştırma (site kökünden):
  bash scripts/fabrika-blender/uret.sh abkant.py ABK abkant 1024 256 1
Çıktı: public/fabrika/abkant.glb (ara dosya scripts/fabrika-blender/abkant.blend).

Ölçüler metre, Z yukarı, önü -Y (Three.js'te +Z). Zımba/kalıp ekseni y = -0.30.
Düğümler (GLB node adları) web tarafında şu işler için aranır:
  ABK_govde               yan C-plakalar, alt tabla, ayaklar, bağlantı kirişleri, hidrolik ünite, hortumlar, elektrik panosu
  ABK_kiris > ABK_punch   sarı üst kiriş (koç) ve zımba; kiriş Z ekseninde iner-çıkar (strok 200 mm, açıkken zımba ucu z 1.263)
  ABK_silindir_sol/sag    Y1/Y2 hidrolik silindirleri (sabit; piston kolu kirişin parçası)
  ABK_kalip               V-16 alt kalıp (88°)
  ABK_arka_dayama         arka dayama raylar, bilyalı vidalar, servo motorlar (sabit)
  ABK_dayama_kiris        arka dayama traversi ve parmaklar (X ekseni: Y yönünde kayar)
  ABK_sac_on/arka         büküm sacı yarıları; pivot zımba ekseninde, X ekseni etrafında döner
  ABK_panel               askılı kontrol paneli ve iki el buton kutusu
  ABK_koruma_*            koruma panelleri (sol/sag tel kafes, arka ve ust sac): açılınca arka dayama görünür
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mathutils import Matrix  # noqa: E402

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, altigen, dugumleri_birlestir, duzlem, kure, kutu, profil, sahneyi_temizle, silindir, tup, yazi  # noqa: E402
from parca import UV_ELEKTRIK, UV_UYARI, ad, arguman, civata, etiket, kafes_panel, vida  # noqa: E402

ARG = arguman()
KOL["ad"] = "ABK"
sahneyi_temizle()
M = malzemeleri_kur()

G, KIRIS, PUNCH, KALIP = "ABK_govde", "ABK_kiris", "ABK_punch", "ABK_kalip"
SSOL, SSAG, AD_, DK = "ABK_silindir_sol", "ABK_silindir_sag", "ABK_arka_dayama", "ABK_dayama_kiris"
SAC_ON, SAC_ARKA, PANEL = "ABK_sac_on", "ABK_sac_arka", "ABK_panel"
K_SOL, K_SAG, K_ARKA, K_UST = "ABK_koruma_sol", "ABK_koruma_sag", "ABK_koruma_arka", "ABK_koruma_ust"

sari, koyu, acik = M["sari_boya"], M["boya_koyu"], M["boya_acik"]
celik, ckoyu, kauc = M["celik"], M["celik_koyu"], M["kaucuk"]

# ---------------------------------------------------------------- ana ölçüler
EY = -0.30            # zımba / kalıp ekseni (y)
FX0, FX1 = 1.62, 1.70  # yan plaka iç ve dış yüzü (|x|)
BX = 1.60              # tabla, kiriş, kalıp yarı boyu (3200 mm)
KALIP_UST = 1.06       # kalıp üst yüzü
SAC_K = 0.002          # sac kalınlığı (2 mm)
PT = 1.263             # zımba ucu (kiriş açık); kapalıda sac üstüne (1.063) iner: strok 200 mm
CX = 1.42              # silindir ekseni |x|

# ================================================================ gövde: yan C-plakalar
C_PROFIL = [
    (-0.42, 0.08), (0.92, 0.08), (0.92, 2.05), (0.905, 2.2), (0.86, 2.32), (0.78, 2.41), (0.66, 2.45),
    (-0.44, 2.45), (-0.44, 1.58), (0.02, 1.58), (0.075, 1.565), (0.11, 1.53), (0.12, 1.48),
    (0.12, 1.11), (0.11, 1.05), (0.075, 1.015), (0.02, 1.0), (-0.42, 1.0),
]
for s in (-1, 1):
    xa, xb = sorted((s * FX0, s * FX1))
    profil(ad("yan_plaka"), C_PROFIL, xa, xb, koyu, G, duzlem="YZ", pah=0.008, parca=3)
    xd = s * FX1
    # dış yüzde yuvarlak takviye kapağı ve cıvata çemberi
    silindir(ad("yan_kapak"), (xd + s * 0.008, 0.42, 1.72), 0.2, 0.016, koyu, G, eksen="X", seg=48, pah=0.004)
    silindir(ad("yan_kapak_ic"), (xd + s * 0.02, 0.42, 1.72), 0.09, 0.012, ckoyu, G, eksen="X", seg=40, pah=0.003)
    for i in range(8):
        a = i / 8 * math.tau
        civata((xd + s * 0.016, 0.42 + 0.155 * math.cos(a), 1.72 + 0.155 * math.sin(a)), "X", M, G, r=0.011, h=0.009, s=s)
    silindir(ad("yan_delik"), (xd + s * 0.002, 0.42, 0.55), 0.12, 0.006, ckoyu, G, eksen="X", seg=40, pah=0.002)
    # ayak plakası ve ankrajlar
    kutu(ad("ayak"), min(s * 1.56, s * 1.78), max(s * 1.56, s * 1.78), -0.52, 1.0, 0.0, 0.08, koyu, G, pah=0.006)
    for yv in (-0.44, 0.92):
        for xo in (1.6, 1.74):
            altigen(ad("ankraj"), (s * xo, yv, 0.088), 0.016, 0.016, ckoyu, G)
    # kiriş kılavuz (gib) şeritleri: plakanın iç yüzünde, ön tarafta
    kutu(ad("gib"), min(s * (FX0 - 0.02), s * FX0), max(s * (FX0 - 0.02), s * FX0), -0.42, -0.18, 1.45, 2.4, celik, G, pah=0.002)
    for zv in (1.55, 1.8, 2.05, 2.3):
        silindir(ad("gib_vida"), (s * (FX0 - 0.021), -0.3, zv), 0.007, 0.004, ckoyu, G, eksen="X", seg=12)
    # silindir bağlantı bloğu (plakadan içe çıkma)
    kutu(ad("sil_blok"), min(s * 1.22, s * FX0), max(s * 1.22, s * FX0), -0.5, -0.1, 2.09, 2.17, koyu, G, pah=0.008)
    # ön yüz cıvatalı alın şeridi
    kutu(ad("alin"), min(s * FX0, s * FX1), max(s * FX0, s * FX1), -0.452, -0.44, 1.58, 2.45, sari, G, pah=0.002)

# ================================================================ alt tabla, kalıp tutucu, bağlantılar
kutu("tabla", -BX - 0.02, BX + 0.02, -0.36, -0.24, 0.12, 0.9, koyu, G, pah=0.006)
kutu("tabla_kaide", -BX - 0.02, BX + 0.02, -0.4, -0.2, 0.0, 0.12, koyu, G, pah=0.006)
kutu("tabla_ust", -BX, BX, -0.37, -0.23, 0.86, 0.9, koyu, G, pah=0.004)
etiket("tabla_serit", (0, -0.3705, 0.6), 3.0, 0.05, M, G, "-Y", (0.5, 0.0, 1.0, 0.025))
yazi("tabla_model", "AB 160 / 3200", (1.25, -0.3615, 0.33), 0.055, M["plastik_siyah"], G, kalinlik=0.002, hiza="RIGHT")
kutu("kalip_tutucu", -BX, BX, -0.345, -0.255, 0.9, 0.95, ckoyu, G, pah=0.003)
for i in range(16):
    xv = -BX + 0.1 + i * 0.2
    civata((xv, -0.345, 0.925), "Y", M, G, r=0.008, h=0.007, s=-1)
# arka bağlantı kirişleri
kutu("alt_bag", -FX0, FX0, 0.7, 0.86, 0.25, 0.55, koyu, G, pah=0.006)
kutu("ust_bag", -FX0, FX0, 0.4, 0.9, 2.15, 2.4, koyu, G, pah=0.008)

# ---------------------------------------------------------------- hidrolik ünite (üst arka)
kutu("tank", -0.62, 0.62, 0.44, 0.88, 2.4, 2.72, koyu, G, pah=0.01)
kutu("tank_kapak", -0.64, 0.64, 0.42, 0.9, 2.72, 2.745, koyu, G, pah=0.004)
kutu("tank_gosterge", 0.4, 0.46, 0.437, 0.44, 2.48, 2.66, M["cam"], G, pah=0)
silindir("motor", (0.86, 0.66, 2.58), 0.12, 0.34, M["boya_mavi"], G, eksen="X", seg=40, pah=0.008)
for i in range(16):
    a = i / 16 * math.tau
    R = Matrix.Translation((0.86, 0.66 + 0.12 * math.cos(a), 2.58 + 0.12 * math.sin(a))) @ Matrix.Rotation(a, 4, "X")
    kutu(ad("motor_kanat"), -0.13, 0.13, -0.003, 0.003, -0.004, 0.012, M["boya_mavi"], G, pah=0.001, M=R)
silindir("motor_fan", (1.045, 0.66, 2.58), 0.11, 0.03, M["plastik_siyah"], G, eksen="X", seg=40, pah=0.004)
silindir("pompa_flans", (0.66, 0.66, 2.58), 0.09, 0.06, celik, G, eksen="X", seg=32, pah=0.003)
kutu("valf_blok", -0.32, 0.32, 0.36, 0.44, 2.46, 2.62, celik, G, pah=0.004)
for i, xv in enumerate((-0.24, -0.08, 0.08, 0.24)):
    kutu(ad("solenoid"), xv - 0.04, xv + 0.04, 0.29, 0.36, 2.5, 2.58, M["plastik_siyah"], G, pah=0.006)
    silindir(ad("solenoid_bobin"), (xv, 0.3, 2.62), 0.025, 0.09, M["buton_sari"] if i % 2 else M["plastik_siyah"], G, seg=20, pah=0.004)
silindir("filtre", (-0.48, 0.66, 2.82), 0.05, 0.16, celik, G, seg=24, pah=0.006)
silindir("manometre", (0.0, 0.355, 2.68), 0.035, 0.02, M["plastik_siyah"], G, eksen="Y", seg=32, pah=0.003)
silindir("manometre_cam", (0.0, 0.343, 2.68), 0.03, 0.004, M["cam"], G, eksen="Y", seg=32)

# ---------------------------------------------------------------- hortumlar (silindirlerden valf bloğuna)
for s in (-1, 1):
    tup(ad("hortum_ust"), [(s * (CX - 0.02), -0.155, 2.76), (s * (CX - 0.05), -0.02, 2.86), (s * 0.95, 0.22, 2.84), (s * 0.4, 0.34, 2.7), (s * 0.16, 0.34, 2.6)], 0.014, kauc, G)
    tup(ad("hortum_alt"), [(s * (CX - 0.05), -0.155, 2.28), (s * (CX - 0.2), -0.05, 2.33), (s * 1.0, 0.2, 2.47), (s * 0.5, 0.33, 2.52), (s * 0.28, 0.34, 2.5)], 0.014, kauc, G)
    for p in ((s * (CX - 0.02), -0.155, 2.76), (s * (CX - 0.05), -0.155, 2.28)):
        silindir(ad("rakor"), p, 0.02, 0.03, celik, G, eksen="Y", seg=6)

# ---------------------------------------------------------------- elektrik panosu (sağ arka)
kutu("pano", 1.74, 2.04, 0.1, 0.9, 0.3, 1.95, acik, G, pah=0.01)
kutu("pano_kapak", 2.04, 2.052, 0.13, 0.87, 0.33, 1.92, acik, G, pah=0.004)
kutu("pano_kilit", 2.052, 2.072, 0.17, 0.21, 1.05, 1.22, M["plastik_siyah"], G, pah=0.005)
kutu("pano_ayak", 1.74, 2.04, 0.1, 0.9, 0.0, 0.3, koyu, G, pah=0.006)
for zh in (0.45, 1.12, 1.8):
    silindir(ad("mentese"), (2.054, 0.86, zh), 0.009, 0.08, ckoyu, G, seg=16)
kutu("fan_cerceve", 2.052, 2.066, 0.45, 0.69, 0.5, 0.74, M["plastik_gri"], G, pah=0.004)
for i in range(7):
    zf = 0.52 + i * 0.03
    kutu(ad("fan_panjur"), 2.064, 2.072, 0.47, 0.67, zf, zf + 0.012, M["plastik_siyah"], G, pah=0.002)
etiket("pano_etiket", (2.0528, 0.5, 1.6), 0.24, 0.12, M, G, "+X", UV_ELEKTRIK)

# ---------------------------------------------------------------- ön destek kolları
for s in (-1, 1):
    xk = s * 0.95
    kutu(ad("kol_baglanti"), xk - 0.07, xk + 0.07, -0.42, -0.36, 0.86, 0.99, ckoyu, G, pah=0.004)
    kutu(ad("kol_profil"), xk - 0.035, xk + 0.035, -1.0, -0.42, 0.98, 1.045, M["alu_profil"], G, pah=0.003)
    for dx in (-0.012, 0.012):
        kutu(ad("kol_kanal"), xk + dx - 0.003, xk + dx + 0.003, -1.0, -0.42, 1.044, 1.047, ckoyu, G, pah=0)
    kutu(ad("kol_dayama"), xk - 0.05, xk + 0.05, -0.8, -0.76, 1.045, 1.075, ckoyu, G, pah=0.003)
    kutu(ad("kol_tikac"), xk - 0.035, xk + 0.035, -1.006, -1.0, 0.98, 1.045, M["plastik_siyah"], G, pah=0.002)

# ---------------------------------------------------------------- ayak pedalı
kutu("pedal_govde", 0.42, 0.78, -1.32, -0.98, 0.0, 0.1, sari, G, pah=0.01)
kutu("pedal_kapak", 0.44, 0.76, -1.36, -1.08, 0.1, 0.26, sari, G, pah=0.02, parca=3)
kutu("pedal_basma", 0.47, 0.73, -1.3, -1.0, 0.03, 0.06, M["plastik_siyah"], G, pah=0.004)
tup("pedal_kablo", [(0.6, -0.98, 0.05), (0.8, -0.8, 0.02), (1.3, -0.6, 0.02), (1.55, -0.5, 0.08), (1.6, -0.45, 0.3)], 0.01, kauc, G)

# ================================================================ üst kiriş (koç): sarı, iner-çıkar
KZ0, KZ1 = PT + 0.19, 2.06   # kiriş plakası altı / üstü (açık konum)
kutu("kiris_plaka", -BX, BX, EY - 0.06, EY + 0.06, KZ0, KZ1, sari, KIRIS, pah=0.006)
on_profil = [(-BX, KZ0 + 0.16), (-BX + 0.16, KZ0 + 0.02), (BX - 0.16, KZ0 + 0.02), (BX, KZ0 + 0.16), (BX, KZ1), (-BX, KZ1)]
profil("kiris_on", on_profil, EY - 0.1, EY - 0.06, sari, KIRIS, duzlem="XZ", pah=0.006)
kutu("kiris_ust", -BX, BX, EY - 0.16, EY + 0.08, KZ1 - 0.03, KZ1, sari, KIRIS, pah=0.006)
for s in (-1, 1):
    kutu(ad("kiris_yanak"), min(s * (BX - 0.04), s * BX), max(s * (BX - 0.04), s * BX), EY - 0.1, EY + 0.1, KZ0 + 0.16, KZ1, sari, KIRIS, pah=0.004)
for i in range(13):
    xv = -1.44 + i * 0.24
    silindir(ad("kiris_delik"), (xv, EY - 0.1, KZ0 + 0.09), 0.018, 0.006, ckoyu, KIRIS, eksen="Y", seg=20)
for xv in (-1.1, -0.55, 0.0, 0.55, 1.1):
    for zv in (KZ1 - 0.08, KZ0 + 0.3):
        vida((xv, EY - 0.1, zv), "-Y", ckoyu, KIRIS, r=0.008)
etiket("kiris_uyari", (1.25, EY - 0.1008, 1.86), 0.22, 0.11, M, KIRIS, "-Y", UV_UYARI)
etiket("kiris_serit", (0, EY - 0.1008, KZ1 - 0.012), 3.1, 0.018, M, KIRIS, "-Y", (0.5, 0.0, 1.0, 0.03))
# piston kolları (silindir içinde kalır; kiriş inince görünen boy uzar)
for s in (-1, 1):
    silindir(ad("piston_kol"), (s * CX, EY, KZ1 + 0.3), 0.065, 0.6, M["paslanmaz"], KIRIS, seg=40, pah=0.004)
    silindir(ad("piston_baglanti"), (s * CX, EY, KZ1 + 0.015), 0.1, 0.03, ckoyu, KIRIS, seg=40, pah=0.004)
# ara tutucular (klemp) ve kolları
for i in range(16):
    x0 = -BX + i * 0.2
    kutu(ad("klemp"), x0 + 0.004, x0 + 0.196, EY - 0.045, EY + 0.045, PT + 0.11, KZ0, ckoyu, KIRIS, pah=0.003)
    kutu(ad("klemp_kol"), x0 + 0.07, x0 + 0.13, EY - 0.06, EY - 0.045, PT + 0.135, PT + 0.16, M["plastik_kirmizi"], KIRIS, pah=0.003)
    altigen(ad("klemp_vida"), (x0 + 0.1, EY - 0.047, PT + 0.17), 0.009, 0.006, celik, KIRIS, eksen="Y")

# ---------------------------------------------------------------- zımba (86°, R0.8), kirişin çocuğu
ty = 0.012 / math.tan(math.radians(43))
P_PROFIL = [
    (0.0, PT), (0.012, PT + ty), (0.012, PT + 0.05), (0.02, PT + 0.058), (0.02, PT + 0.095), (0.007, PT + 0.095),
    (0.007, PT + 0.11), (-0.007, PT + 0.11), (-0.007, PT + 0.095), (-0.02, PT + 0.095), (-0.02, PT + 0.058),
    (-0.012, PT + 0.05), (-0.012, PT + ty),
]
# takım segmentleri; x 0.25..0.45 arası boş (kutu büküm boşluğu), yakın planda zımba ve kalıp kesiti buradan görünür
SEGMENT = ((-BX, -0.8), (-0.8, -0.25), (-0.25, 0.25), (0.45, 1.0), (1.0, BX))
for x0, x1 in SEGMENT:
    profil(ad("zimba"), [(EY + a, b) for a, b in P_PROFIL], x0 + 0.001, x1 - 0.001, celik, PUNCH, duzlem="YZ", pah=0.0008, parca=2)

# ================================================================ alt kalıp V-16 (88°)
vd = 0.008 / math.tan(math.radians(44))
K_PROFIL = [
    (-0.035, 0.95), (0.035, 0.95), (0.035, 0.995), (0.025, 1.0), (0.025, KALIP_UST - 0.012), (0.014, KALIP_UST),
    (0.008, KALIP_UST), (0.0, KALIP_UST - vd), (-0.008, KALIP_UST), (-0.014, KALIP_UST), (-0.025, KALIP_UST - 0.012),
    (-0.025, 1.0), (-0.035, 0.995),
]
for x0, x1 in SEGMENT:
    profil(ad("kalip"), [(EY + a, b) for a, b in K_PROFIL], x0 + 0.001, x1 - 0.001, celik, KALIP, duzlem="YZ", pah=0.0008, parca=2)
for i in range(8):
    vida((-BX + 0.2 + i * 0.4, EY - 0.035, 0.975), "-Y", ckoyu, KALIP, r=0.006)

# ================================================================ büküm sacı (iki yarı)
kutu("sac_on", -0.75, 0.2, -0.82, EY - 0.0005, KALIP_UST, KALIP_UST + SAC_K, M["paslanmaz"], SAC_ON, pah=0.0006)
kutu("sac_arka", -0.75, 0.2, EY + 0.0005, 0.06, KALIP_UST, KALIP_UST + SAC_K, M["paslanmaz"], SAC_ARKA, pah=0.0006)

# ================================================================ silindirler (Y1 sol, Y2 sağ)
for s, D in ((-1, SSOL), (1, SSAG)):
    x = s * CX
    silindir(ad("sil_alt_flans"), (x, EY, 2.19), 0.17, 0.04, ckoyu, D, seg=48, pah=0.005)
    silindir(ad("sil_govde"), (x, EY, 2.5), 0.135, 0.58, M["alu"], D, seg=64, pah=0.006)
    silindir(ad("sil_ust_flans"), (x, EY, 2.82), 0.165, 0.06, ckoyu, D, seg=48, pah=0.006)
    silindir(ad("sil_ust_kapak"), (x, EY, 2.865), 0.12, 0.03, ckoyu, D, seg=40, pah=0.006)
    for i in range(8):
        a = i / 8 * math.tau + math.pi / 8
        civata((x + 0.145 * math.cos(a), EY + 0.145 * math.sin(a), 2.85), "Z", M, D, r=0.011, h=0.01)
        civata((x + 0.15 * math.cos(a), EY + 0.15 * math.sin(a), 2.21), "Z", M, D, r=0.01, h=0.009)
    for zv in (2.26, 2.74):
        silindir(ad("sil_bilezik"), (x, EY, zv), 0.142, 0.02, ckoyu, D, seg=64, pah=0.003)
    # oransal valf ve lineer cetvel kafası
    kutu(ad("sil_valf"), x - s * 0.06 - 0.05, x - s * 0.06 + 0.05, EY - 0.2, EY - 0.13, 2.4, 2.56, celik, D, pah=0.004)
    kutu(ad("sil_valf_bobin"), x - s * 0.06 - 0.035, x - s * 0.06 + 0.035, EY - 0.27, EY - 0.2, 2.44, 2.52, M["plastik_siyah"], D, pah=0.006)
    yazi(ad("sil_eksen"), "Y1" if s < 0 else "Y2", (x, EY - 0.1365, 2.62), 0.05, M["plastik_siyah"], D, kalinlik=0.002)

# ================================================================ arka dayama: raylar, bilyalı vidalar, servolar
RZ = 0.86   # ray üstü
for s in (-1, 1):
    xr = s * 1.2
    kutu(ad("ray_konsol"), xr - 0.07, xr + 0.07, -0.24, -0.12, 0.7, RZ - 0.03, koyu, AD_, pah=0.005)
    kutu(ad("ray_govde"), xr - 0.07, xr + 0.07, -0.16, 0.86, RZ - 0.06, RZ - 0.02, koyu, AD_, pah=0.004)
    kutu(ad("ray_dikme"), xr - 0.05, xr + 0.05, 0.7, 0.8, 0.55, RZ - 0.06, koyu, AD_, pah=0.004)
    kutu(ad("lineer_ray"), xr - 0.012 - 0.03, xr + 0.012 - 0.03, -0.15, 0.84, RZ - 0.02, RZ, celik, AD_, pah=0.002)
    for i in range(9):
        silindir(ad("ray_vida"), (xr - 0.03, -0.1 + i * 0.11, RZ + 0.0005), 0.0045, 0.002, ckoyu, AD_, seg=10)
    silindir(ad("bilyali_vida"), (xr + 0.035, 0.34, RZ - 0.005), 0.012, 0.98, celik, AD_, eksen="Y", seg=20)
    for i in range(70):
        yv = -0.13 + i * 0.014
        silindir(ad("vida_dis"), (xr + 0.035, yv, RZ - 0.005), 0.0135, 0.004, celik, AD_, eksen="Y", seg=20)
    kutu(ad("yatak_on"), xr + 0.005, xr + 0.065, -0.16, -0.13, RZ - 0.04, RZ + 0.02, ckoyu, AD_, pah=0.003)
    kutu(ad("yatak_arka"), xr + 0.005, xr + 0.065, 0.83, 0.86, RZ - 0.04, RZ + 0.02, ckoyu, AD_, pah=0.003)
    # servo motor (eksen Y, arkada)
    kutu(ad("servo_flans"), xr - 0.03, xr + 0.1, 0.86, 0.885, RZ - 0.07, RZ + 0.06, ckoyu, AD_, pah=0.004)
    kutu(ad("servo_govde"), xr - 0.025, xr + 0.095, 0.885, 1.04, RZ - 0.065, RZ + 0.055, M["plastik_siyah"], AD_, pah=0.012, parca=3)
    kutu(ad("servo_enkoder"), xr - 0.015, xr + 0.085, 1.04, 1.09, RZ - 0.055, RZ + 0.045, ckoyu, AD_, pah=0.01)
    kutu(ad("servo_konn"), xr + 0.01, xr + 0.05, 0.94, 0.98, RZ + 0.055, RZ + 0.085, celik, AD_, pah=0.004)
    tup(ad("servo_kablo"), [(xr + 0.03, 0.96, RZ + 0.085), (xr + 0.03, 1.0, RZ + 0.16), (xr + s * 0.15, 1.04, RZ + 0.12), (s * 1.55, 0.96, 0.7)], 0.009, M["plastik_turuncu"], AD_)
    yazi(ad("eksen_x"), "X1" if s < 0 else "X2", (xr - 0.075, 0.6, RZ - 0.04), 0.03, M["plastik_siyah"], AD_, kalinlik=0.0015, normal="-X" if s < 0 else "+X")
# arka dayama traversi ve parmaklar (X ekseni boyunca Y'de kayar)
TY = 0.23
for s in (-1, 1):
    xr = s * 1.2
    kutu(ad("araba"), xr - 0.065, xr + 0.005, TY - 0.06, TY + 0.06, RZ, RZ + 0.035, ckoyu, DK, pah=0.004)
    kutu(ad("vida_somun"), xr + 0.01, xr + 0.06, TY - 0.03, TY + 0.03, RZ - 0.03, RZ + 0.035, celik, DK, pah=0.004)
kutu("travers", -1.3, 1.3, TY - 0.07, TY + 0.07, RZ + 0.035, RZ + 0.13, M["alu_profil"], DK, pah=0.006)
for dz in (0.06, 0.1):
    kutu(ad("travers_kanal"), -1.3, 1.3, TY - 0.0705, TY - 0.065, RZ + dz - 0.004, RZ + dz + 0.004, ckoyu, DK, pah=0)
kutu("z_ray", -1.25, 1.25, TY - 0.09, TY - 0.07, RZ + 0.1, RZ + 0.125, celik, DK, pah=0.002)
for xf in (-0.42, 0.42):
    kutu(ad("parmak_araba"), xf - 0.06, xf + 0.06, TY - 0.12, TY - 0.07, RZ + 0.08, RZ + 0.15, ckoyu, DK, pah=0.004)
    kutu(ad("parmak_r"), xf - 0.025, xf + 0.025, TY - 0.15, TY - 0.11, RZ + 0.1, KALIP_UST + 0.06, celik, DK, pah=0.003)
    parmak = [(0.06, KALIP_UST + 0.01), (TY - 0.15, KALIP_UST + 0.01), (TY - 0.15, KALIP_UST + 0.06), (0.1, KALIP_UST + 0.06), (0.075, KALIP_UST + 0.03), (0.06, KALIP_UST + 0.03)]
    profil(ad("parmak"), parmak, xf - 0.02, xf + 0.02, M["boya_mavi"], DK, duzlem="YZ", pah=0.002)
    kutu(ad("parmak_servo"), xf - 0.035, xf + 0.035, TY - 0.06, TY + 0.01, RZ + 0.13, RZ + 0.2, M["plastik_siyah"], DK, pah=0.008)
tup("travers_zincir", [(-1.3, TY + 0.06, RZ + 0.12), (-1.38, TY + 0.2, RZ + 0.16), (-1.42, 0.6, 0.95), (-1.5, 0.82, 0.8)], 0.012, M["plastik_siyah"], DK)

# ================================================================ kontrol paneli (askılı, sağ önde) ve iki el buton kutusu
tup("panel_kol", [(FX1, -0.3, 2.2), (2.0, -0.3, 2.2), (2.0, -0.6, 2.2), (2.0, -0.62, 1.86)], 0.028, celik, PANEL, egri=False)
silindir("panel_mafsal", (2.0, -0.3, 2.2), 0.045, 0.07, ckoyu, PANEL, seg=24, pah=0.004)
silindir("panel_mafsal2", (2.0, -0.62, 1.84), 0.04, 0.05, ckoyu, PANEL, seg=24, pah=0.004)
PX0, PX1, PZ0, PZ1, PY = 1.78, 2.22, 1.28, 1.81, -0.72
kutu("panel_govde", PX0, PX1, PY, PY + 0.1, PZ0, PZ1, koyu, PANEL, pah=0.014, parca=3)
kutu("panel_on", PX0 + 0.012, PX1 - 0.012, PY - 0.006, PY, PZ0 + 0.012, PZ1 - 0.012, M["plastik_gri"], PANEL, pah=0.004)
yf = PY - 0.006
kutu("ekran_cerceve", PX0 + 0.03, PX1 - 0.03, yf - 0.004, yf, 1.47, 1.78, M["plastik_siyah"], PANEL, pah=0.003)
duzlem("ekran", ((PX0 + PX1) / 2, yf - 0.0045, 1.625), 0.36, 0.29, M["ekran"], PANEL, "-Y", (0, 0, 1, 1))
for r in range(3):
    for c in range(8):
        xk = PX0 + 0.035 + c * 0.047
        zk = 1.33 + r * 0.04
        kutu(ad("tus"), xk, xk + 0.038, yf - 0.009, yf, zk, zk + 0.03, M["plastik_mavi"] if (r == 2 and c < 2) else M["plastik_siyah"], PANEL, pah=0.003)
kure("panel_acil", (PX1 - 0.05, yf - 0.02, PZ0 + 0.05), 0.03, M["buton_kirmizi"], PANEL, u=24, v=12, olcek=(1, 0.5, 1))
# iki el kumanda kutusu (sarı)
bx, by, bz = 1.78, -0.5, 1.02
kutu("buton_kutu", bx - 0.09, bx + 0.09, by - 0.07, by + 0.07, bz - 0.1, bz + 0.1, sari, PANEL, pah=0.012, parca=3)
kutu("buton_ayak", bx - 0.02, bx + 0.02, by - 0.02, by + 0.02, 0.0, bz - 0.1, celik, PANEL, pah=0.004)
kutu("buton_taban", bx - 0.12, bx + 0.12, by - 0.12, by + 0.12, 0.0, 0.02, koyu, PANEL, pah=0.004)
silindir("buton_yesil", (bx - 0.04, by - 0.075, bz + 0.02), 0.026, 0.02, M["buton_yesil"], PANEL, eksen="Y", seg=24, pah=0.004)
silindir("buton_kirmizi_h", (bx + 0.04, by - 0.074, bz + 0.02), 0.034, 0.008, M["buton_sari"], PANEL, eksen="Y", seg=32, pah=0.002)
kure("buton_kirmizi", (bx + 0.04, by - 0.09, bz + 0.02), 0.028, M["buton_kirmizi"], PANEL, u=24, v=12, olcek=(1, 0.5, 1))

# ================================================================ koruma panelleri
# sol tel kafes (dışa kayar)
kafes_panel(M, K_SOL, (-1.82, -0.4), (-1.82, 0.95), 0.12, 1.7)
for yv in (-0.4, 0.95):
    kutu(ad("kafes_ayak"), -1.86, -1.78, yv - 0.04, yv + 0.04, 0.0, 0.12, M["kafes_cerceve"], K_SOL, pah=0.003)
# sağ tel kafes (ön bölüm; arkada pano var)
kafes_panel(M, K_SAG, (1.82, -0.4), (1.82, 0.06), 0.12, 1.24)
kutu(ad("kafes_ayak"), 1.78, 1.86, -0.44, -0.36, 0.0, 0.12, M["kafes_cerceve"], K_SAG, pah=0.003)
# arka koruma: alt sac + üst tel kafes
kutu("arka_sac", -1.68, 1.68, 1.06, 1.08, 0.12, 0.74, acik, K_ARKA, pah=0.005)
kafes_panel(M, K_ARKA, (-1.68, 1.07), (1.68, 1.07), 0.74, 1.42)
for xv in (-1.68, 0.0, 1.68):
    kutu(ad("arka_dikme"), xv - 0.03, xv + 0.03, 1.04, 1.1, 0.0, 1.44, M["kafes_cerceve"], K_ARKA, pah=0.004)
etiket("arka_uyari", (-0.9, 1.0805, 0.45), 0.3, 0.15, M, K_ARKA, "+Y", UV_UYARI)
etiket("arka_serit", (0.4, 1.0805, 0.2), 2.0, 0.05, M, K_ARKA, "+Y", (0.5, 0.0, 1.0, 0.025))
# üst sac kapak (arka dayamanın üstü)
kutu("ust_kapak", -1.6, 1.6, 0.34, 1.06, 1.42, 1.44, acik, K_UST, pah=0.004)
kutu("ust_kapak_on", -1.6, 1.6, 0.32, 0.34, 1.3, 1.44, acik, K_UST, pah=0.003)
for xv in (-1.2, -0.4, 0.4, 1.2):
    kutu(ad("ust_kapak_kol"), xv - 0.06, xv + 0.06, 0.6, 0.64, 1.44, 1.465, celik, K_UST, pah=0.004)

# ================================================================ birleştir, hiyerarşi, kaydet
pivot = {
    KIRIS: (0, EY, PT), PUNCH: (0, EY, PT), KALIP: (0, EY, KALIP_UST),
    SSOL: (-CX, EY, 2.5), SSAG: (CX, EY, 2.5),
    AD_: (0, 0.34, RZ), DK: (0, TY, RZ + 0.08),
    SAC_ON: (0, EY, KALIP_UST), SAC_ARKA: (0, EY, KALIP_UST),
    PANEL: (2.0, -0.62, 1.55),
    K_SOL: (-1.82, 0.27, 0.9), K_SAG: (1.82, -0.17, 0.7), K_ARKA: (0, 1.07, 0.72), K_UST: (0, 0.7, 1.43),
}
kok, dug = dugumleri_birlestir(pivot, {PUNCH: KIRIS}, "ABK")
for k in (K_SOL, K_SAG, K_ARKA, K_UST):
    dug[k]["bake_gizle"] = 1
toplam = 0
for k, ob in sorted(dug.items()):
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    toplam += n
    print(f"  {k:18s} üçgen {n:7d}  malzeme {len(ob.data.materials)}")
print("TOPLAM üçgen", toplam)

import bpy  # noqa: E402

yol = os.path.join(os.path.dirname(os.path.abspath(__file__)), ARG.get("cikti", "abkant") + ".blend")
bpy.ops.wm.save_as_mainfile(filepath=yol)
print("kaydedildi", yol)
