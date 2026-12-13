"""Alçak profilli taşıyıcı AGV: boyalı uç kapaklar, kauçuk tamponlar, güvenlik tarayıcı penceresi, köşe acil
stopları, durum LED şeritleri; içeride batarya, sürücü motorları ve kontrol kutusu. Ön yön +X.

Çalıştırma: bash scripts/fabrika-blender/uret.sh agv.py AGV agv 1024 192 1
Ölçüler holografik AGV-01 ile aynı: gövde 1.25 x 0.82, yük tablası üstü y 0.45 (koliler bunun üstüne dizilir).
Kabuk: AGV_kabuk_ust (yük tablası), AGV_kabuk_on / _arka (z ±0.43 yan kapaklar).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from malzeme import malzemeleri_kur  # noqa: E402
from ortak import KOL, kure, sahneyi_temizle, tup, yazi  # noqa: E402
from parca import UV_SERIT, UV_UYARI, T, arguman, bitir, etiket, kutuT, silindirT  # noqa: E402

ARG = arguman()
KOL["ad"] = "AGV"
sahneyi_temizle()
M = malzemeleri_kur()
G, UST, ON, ARKA = "AGV_govde", "AGV_kabuk_ust", "AGV_kabuk_on", "AGV_kabuk_arka"
boya, koyu = M["boya_acik"], M["boya_koyu"]

# ================================================================ şasi ve uç kapaklar
kutuT("taban", 1.0, 0.03, 0.78, 0, 0.065, 0, koyu, G, pah=0.004)
for s in (1, -1):
    x = s * 0.565
    kutuT("uc_kapak", 0.12, 0.33, 0.84, x, 0.225, 0, boya, G, pah=0.02, parca=3)
    kutuT("tampon", 0.03, 0.1, 0.8, s * 0.64, 0.14, 0, M["kaucuk"], G, pah=0.008)
    etiket("tampon_serit", T(s * 0.6265, 0.075, 0), 0.7, 0.03, M, G, "+X" if s > 0 else "-X", UV_SERIT)
    for z in (-0.3, 0.3):
        kutuT("acil_taban", 0.012, 0.07, 0.07, s * 0.631, 0.31, z, M["sari_boya"], G, pah=0.004)
        kure("acil_mantar", T(s * 0.645, 0.31, z), 0.024, M["buton_kirmizi"], G, u=20, v=10, olcek=(0.5, 1, 1))
    kutuT("durum_led_bant", 0.006, 0.02, 0.5, s * 0.6265, 0.36, 0, M["durum_led"], G, pah=0)
# ön: güvenlik tarayıcı penceresi ve farlar
kutuT("tarayici_govde", 0.07, 0.08, 0.3, 0.6, 0.21, 0, M["plastik_siyah"], G, pah=0.01)
kutuT("tarayici_cam", 0.006, 0.035, 0.26, 0.636, 0.21, 0, M["cam"], G, pah=0)
for z in (-0.25, 0.25):
    silindirT("far", 0.018, 0.008, 0.629, 0.27, z, M["led"], G, eksen="X", seg=16)
yazi("arka_yazi", "AGV-01", T(-0.628, 0.235, 0), 0.05, koyu, G, kalinlik=0.002, normal="-X")

# ================================================================ iç donanım (kabuk açılınca görünür)
kutuT("batarya", 0.5, 0.2, 0.5, -0.15, 0.18, 0, M["plastik_mavi"], G, pah=0.012)
etiket("batarya_etiket", T(-0.15, 0.2, 0.251), 0.12, 0.06, M, G, "-Y", UV_UYARI)
for dx in (-0.3, -0.18, -0.06):
    kutuT("batarya_kutup", 0.03, 0.02, 0.03, dx + 0.02, 0.29, -0.15, M["bakir"], G, pah=0.003)
kutuT("kontrol_kutu", 0.25, 0.14, 0.28, 0.3, 0.15, 0.0, koyu, G, pah=0.008)
for z in (-0.26, 0.26):
    silindirT("surus_motor", 0.05, 0.2, 0.25, 0.12, z, M["boya_mavi"], G, eksen="Z", seg=24, pah=0.004)
tup("guc_kablo", [T(0.05, 0.26, -0.1), T(0.15, 0.27, 0.0), T(0.22, 0.23, 0.1)], 0.012, M["plastik_kirmizi"], G)
tup("sinyal_kablo", [T(0.2, 0.2, 0.2), T(0.35, 0.24, 0.25), T(0.48, 0.22, 0.05)], 0.008, M["kaucuk"], G)
# tekerlekler: ortada sürüş, köşelerde sarhoş tekerlek
for z in (-0.36, 0.36):
    silindirT("surus_teker", 0.075, 0.05, 0, 0.075, z, M["kaucuk"], G, eksen="Z", seg=32, pah=0.01)
    silindirT("surus_jant", 0.04, 0.052, 0, 0.075, z, M["alu"], G, eksen="Z", seg=24)
for x in (-0.42, 0.42):
    for z in (-0.3, 0.3):
        silindirT("sarhos_teker", 0.045, 0.03, x, 0.045, z, M["kaucuk"], G, eksen="Z", seg=24, pah=0.006)
        kutuT("sarhos_catal", 0.06, 0.04, 0.05, x, 0.085, z, M["celik"], G, pah=0.003)

# ================================================================ kabuk: yük tablası ve yan kapaklar
kutuT("tabla", 1.25, 0.045, 0.84, 0, 0.4125, 0, M["alu"], UST, pah=0.008)
kutuT("tabla_mat", 1.18, 0.012, 0.78, 0, 0.441, 0, M["kaucuk"], UST, pah=0.003)
for s in (1, -1):
    kutuT("tabla_kenar", 1.25, 0.02, 0.025, 0, 0.445, s * 0.4075, M["sari_boya"], UST, pah=0.004)
for s, dug, nrm in ((1, ON, "-Y"), (-1, ARKA, "+Y")):
    z = s * 0.415
    kutuT("yan_kapak", 1.0, 0.27, 0.03, 0, 0.235, z, boya, dug, pah=0.01)
    kutuT("yan_led", 0.8, 0.018, 0.006, 0, 0.33, z + s * 0.018, M["durum_led"], dug, pah=0)
    kutuT("yan_havalandirma", 0.18, 0.08, 0.006, -0.32, 0.2, z + s * 0.018, M["plastik_siyah"], dug, pah=0.002)
    etiket("yan_etiket", T(0.3, 0.2, z + s * 0.0155), 0.1, 0.1, M, dug, nrm, UV_UYARI)

pivot = {UST: (0, 0.42, 0), ON: (0, 0.22, 0.43), ARKA: (0, 0.22, -0.43)}
bitir("AGV", pivot, {}, ARG.get("cikti", "agv"), gizle=(UST, ON, ARKA))
