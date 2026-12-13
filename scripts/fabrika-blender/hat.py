"""Üretim hattı: alüminyum profil şasili bantlı konveyör, merkez tahrik, acil stop kutuları, çıkış makaralı konveyörü
ve tampon masa. Dünya koordinatında (kök HAT orijinde).

Çalıştırma: bash scripts/fabrika-blender/uret.sh hat.py HAT hat 1024 192 0
Ölçüler fabrika-veri.ts'den: BANT_X [-9.95, 8.55], BANT_Y 0.78, bant genişliği 0.8, TAMPON (10.45, 0.72).
HAT_bant ayrı düğüm: web tarafı bant dokusunu hat hızıyla kaydırır (uv u = 2·x).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, kure, sahneyi_temizle  # noqa: E402
from parca import T, arguman, bitir, kutuT, silindirT  # noqa: E402

ARG = arguman()
KOL["ad"] = "HAT"
sahneyi_temizle()
M = malzemeleri_kur()
G, B = "HAT_govde", "HAT_bant"

BX0, BX1, BY = -9.95, 8.55, 0.78
L, CX = BX1 - BX0, (BX0 + BX1) / 2

# bant ve şasi
o = kutuT("bant", L, 0.012, 0.8, CX, BY - 0.006, 0, M["bant"], B, pah=0)
o["uv_olcek"] = 2.0
kutuT("bant_donus", L, 0.008, 0.78, CX, 0.67, 0, M["kaucuk"], G, pah=0)
for z in (-0.425, 0.425):
    kutuT("profil", L, 0.12, 0.05, CX, 0.72, z, M["alu_profil"], G, pah=0.004)
    s = 1 if z > 0 else -1
    for dy in (-0.025, 0.025):
        kutuT("profil_kanal", L, 0.008, 0.004, CX, 0.72 + dy, z + s * 0.0255, M["celik_koyu"], G, pah=0)
for x in (BX0, BX1):
    silindirT("tambur", 0.045, 0.8, x, 0.729, 0, M["kaucuk"], G, eksen="Z", seg=32)
    silindirT("tambur_mil", 0.015, 0.92, x, 0.729, 0, M["celik"], G, eksen="Z", seg=12)
    for z in (-0.46, 0.46):
        kutuT("yatak", 0.1, 0.08, 0.03, x, 0.729, z, M["boya_koyu"], G, pah=0.006)

# ayaklar, çaprazlar
x = BX0 + 0.3
while x < BX1:
    for z in (-0.4, 0.4):
        kutuT("ayak", 0.05, 0.6, 0.05, x, 0.36, z, M["alu_profil"], G, pah=0.003)
        silindirT("ayak_ped", 0.035, 0.015, x, 0.0075, z, M["kaucuk"], G, seg=16, pah=0.003)
        silindirT("ayak_mil", 0.008, 0.06, x, 0.045, z, M["celik"], G, seg=10)
        kutuT("ayak_baglanti", 0.09, 0.06, 0.06, x, 0.63, z, M["alu_profil"], G, pah=0.003)
    kutuT("capraz", 0.04, 0.04, 0.8, x, 0.16, 0, M["alu_profil"], G, pah=0.003)
    kutuT("capraz_ust", 0.04, 0.04, 0.8, x, 0.6, 0, M["alu_profil"], G, pah=0.003)
    x += 1.55

# merkez tahrik (ön yüzde redüktörlü motor)
tx = -7.8
silindirT("tahrik_tambur", 0.06, 0.8, tx, 0.58, 0, M["celik"], G, eksen="Z", seg=32)
kutuT("redüktör", 0.22, 0.22, 0.16, tx, 0.58, 0.52, M["boya_mavi"], G, pah=0.012)
silindirT("motor", 0.08, 0.26, tx, 0.58, 0.73, M["boya_mavi"], G, eksen="Z", seg=32, pah=0.008)
silindirT("motor_fan", 0.075, 0.03, tx, 0.58, 0.875, M["plastik_siyah"], G, eksen="Z", seg=32, pah=0.004)
kutuT("klemens", 0.1, 0.06, 0.08, tx, 0.69, 0.7, M["boya_mavi"], G, pah=0.006)

# acil stop kutuları (ön)
for xa in (-6.6, -0.4, 5.6):
    kutuT("acil_kutu", 0.09, 0.09, 0.07, xa, 0.62, 0.49, M["sari_boya"], G, pah=0.008)
    silindirT("acil_govde", 0.018, 0.02, xa, 0.62, 0.535, M["buton_kirmizi"], G, eksen="Z", seg=20)
    kure("acil_mantar", T(xa, 0.62, 0.55), 0.03, M["buton_kirmizi"], G, u=24, v=12, olcek=(1, 0.45, 1))

# çıkış makaralı konveyörü
for z in (-0.39, 0.39):
    kutuT("makara_yan", 1.15, 0.08, 0.04, 9.52, 0.68, z, M["boya_koyu"], G, pah=0.004)
    for xa in (9.05, 10.0):
        kutuT("makara_ayak", 0.05, 0.64, 0.05, xa, 0.32, z, M["boya_koyu"], G, pah=0.003)
xr = 9.02
while xr < 10.06:
    silindirT("makara", 0.034, 0.74, xr, 0.686, 0, M["celik"], G, eksen="Z", seg=20)
    xr += 0.11

# tampon masa
kutuT("tampon_ust", 0.66, 0.03, 1.46, 10.45, 0.705, 0, M["paslanmaz"], G, pah=0.003)
kutuT("tampon_cerceve", 0.62, 0.06, 1.42, 10.45, 0.66, 0, M["boya_koyu"], G, pah=0.004)
for dx in (-0.27, 0.27):
    for dz in (-0.66, 0.66):
        kutuT("tampon_ayak", 0.05, 0.63, 0.05, 10.45 + dx, 0.315, dz, M["boya_koyu"], G, pah=0.003)
kutuT("tampon_raf", 0.56, 0.02, 1.3, 10.45, 0.18, 0, M["boya_koyu"], G, pah=0.003)

bitir("HAT", {}, {}, ARG.get("cikti", "hat"))
