"""Makineler arasında ortak montaj parçaları ve Three.js koordinatıyla çizim yardımcıları.

Web sahnesindeki (Three.js, Y yukarı) ölçüler doğrudan kullanılabilsin diye `T*` yardımcıları Three.js koordinatı
alır ve Blender'a çevirir: Three (x, y, z) -> Blender (x, -z, y). glTF +Y yukarı aktarımı bunu geri çevirir.
"""

import math
import random

from mathutils import Matrix, Vector

from ortak import altigen, duzlem, kutu, silindir

_say = [0]
rnd = random.Random(42)


def ad(on):
    _say[0] += 1
    return f"{on}_{_say[0]:04d}"


def T(x, y, z):
    """Three.js noktası -> Blender noktası."""
    return (x, -z, y)


def kutuT(on, w, h, d, x, y, z, mat, dugum, pah=0.004, parca=2):
    """Holografik sahnedeki `kutu(w, h, d, x, y, z)` ile aynı imza (Three.js merkez + boyut)."""
    return kutu(ad(on), x - w / 2, x + w / 2, -z - d / 2, -z + d / 2, y - h / 2, y + h / 2, mat, dugum, pah=pah, parca=parca)


def silindirT(on, r, h, x, y, z, mat, dugum, eksen="Y", seg=32, r2=None, pah=0.0):
    """Three.js ekseninde silindir: eksen 'Y' dikey, 'X', 'Z' yatay."""
    e = {"Y": "Z", "X": "X", "Z": "Y"}[eksen]
    return silindir(ad(on), T(x, y, z), r, h, mat, dugum, eksen=e, seg=seg, r2=r2, pah=pah)


def cubuk(on, A, B, w, h, mat, dugum, pah=0.003):
    """Blender noktası A'dan B'ye uzanan dikdörtgen kesitli kiriş (w genişlik, h yükseklik)."""
    A, B = Vector(A), Vector(B)
    d = B - A
    L = d.length
    q = d.normalized().to_track_quat("X", "Z")
    M = Matrix.Translation(A) @ q.to_matrix().to_4x4()
    return kutu(ad(on), 0, L, -w / 2, w / 2, -h / 2, h / 2, mat, dugum, pah=pah, M=M)


def boru(on, A, B, r, mat, dugum, seg=16):
    A, B = Vector(A), Vector(B)
    d = B - A
    q = d.normalized().to_track_quat("Z", "Y")
    M = Matrix.Translation((A + B) / 2) @ q.to_matrix().to_4x4()
    return silindir(ad(on), (0, 0, 0), r, d.length, mat, dugum, seg=seg, M=M)


def vida(p, normal, mat, dugum, r=0.0055):
    eksen = normal[1]
    s = 1 if normal[0] == "+" else -1
    c = list(p)
    c["XYZ".index(eksen)] += s * 0.002
    return silindir(ad("vida"), c, r, 0.004, mat, dugum, eksen=eksen, seg=12, pah=0.0015, parca=1)


def civata(p, eksen, M, dugum, r=0.009, h=0.008, s=1):
    k = "XYZ".index(eksen)
    c = list(p)
    c[k] += s * 0.0015
    silindir(ad("rondela"), c, r * 1.25, 0.003, M["celik"], dugum, eksen=eksen, seg=16)
    c[k] += s * (0.0015 + h / 2)
    altigen(ad("civata"), c, r, h, M["celik_koyu"], dugum, eksen=eksen)


def ikaz_kulesi(x, y, z0, M, dugum, boy=0.25):
    """Blender (x, y) noktasında z0'dan yükselen yeşil-sarı-kırmızı ikaz kulesi. Tepe z'sini döndürür."""
    silindir(ad("kule_taban"), (x, y, z0 + 0.015), 0.03, 0.03, M["plastik_siyah"], dugum, seg=24, pah=0.004)
    silindir(ad("kule_direk"), (x, y, z0 + 0.03 + boy / 2), 0.012, boy, M["celik"], dugum, seg=16)
    z = z0 + 0.03 + boy
    for m in ("lamba_yesil", "lamba_sari", "lamba_kirmizi"):
        silindir(ad("kule_ayrac"), (x, y, z + 0.003), 0.037, 0.006, M["plastik_gri"], dugum, seg=32)
        silindir(ad("kule_lens"), (x, y, z + 0.036), 0.035, 0.06, M[m], dugum, seg=32, pah=0.002)
        z += 0.066
    silindir(ad("kule_kapak"), (x, y, z + 0.008), 0.037, 0.016, M["plastik_siyah"], dugum, seg=32, pah=0.004)
    return z + 0.016


def kafes_panel(M, dugum, A, B, z0, z1, cerceve=0.03):
    """Blender (x, y) A'dan B'ye dikey tel kafes panel: siyah çerçeve + alfa maskeli tel örgü."""
    A, B = Vector((A[0], A[1], 0)), Vector((B[0], B[1], 0))
    d = B - A
    L = d.length
    ang = math.atan2(d.y, d.x)
    R = Matrix.Translation(A) @ Matrix.Rotation(ang, 4, "Z")
    c = cerceve
    for (u0, u1, w0, w1) in ((0, L, z0, z0 + c), (0, L, z1 - c, z1), (0, c, z0, z1), (L - c, L, z0, z1)):
        kutu(ad("kafes_cerceve"), u0, u1, -0.012, 0.012, w0, w1, M["kafes_cerceve"], dugum, pah=0.003, M=R)
    # tel örgü: çift yüzlü ince kutu (alfa maske her iki yandan görünsün)
    o = kutu(ad("kafes_tel"), c, L - c, -0.002, 0.002, z0 + c, z1 - c, M["kafes"], dugum, pah=0, M=R)
    o["uv_olcek"] = 1.0
    return o


def kafes_tavan(M, dugum, x0, x1, y0, y1, z, cerceve=0.03):
    c = cerceve
    for (a0, a1, b0, b1) in ((x0, x1, y0, y0 + c), (x0, x1, y1 - c, y1), (x0, x0 + c, y0, y1), (x1 - c, x1, y0, y1)):
        kutu(ad("tavan_cerceve"), a0, a1, b0, b1, z - 0.015, z + 0.015, M["kafes_cerceve"], dugum, pah=0.003)
    o = kutu(ad("tavan_tel"), x0 + c, x1 - c, y0 + c, y1 - c, z - 0.002, z + 0.002, M["kafes"], dugum, pah=0)
    o["uv_olcek"] = 1.0
    return o


def direk(M, dugum, x, y, z1, w=0.06, mat="sari_boya"):
    kutu(ad("direk"), x - w / 2, x + w / 2, y - w / 2, y + w / 2, 0.0, z1, M[mat], dugum, pah=0.004)
    kutu(ad("direk_ayak"), x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0.0, 0.008, M[mat], dugum, pah=0.002)
    for dx, dy in ((-0.06, -0.06), (0.06, -0.06), (-0.06, 0.06), (0.06, 0.06)):
        altigen(ad("dubel"), (x + dx, y + dy, 0.013), 0.008, 0.01, M["celik_koyu"], dugum)


def etiket(on, merkez, w, h, M, dugum, normal, bolge):
    return duzlem(ad(on), merkez, w, h, M["etiket"], dugum, normal, bolge)


UV_UYARI, UV_ELEKTRIK, UV_PLAKA, UV_SERIT = (0, 0.5, 0.5, 1), (0.5, 0.5, 1, 1), (0, 0, 0.5, 0.5), (0.5, 0, 1, 0.5)


def arguman():
    import sys
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return dict(x.split("=", 1) if "=" in x else (x, "1") for x in a)


def bitir(kok, pivotT, ebeveyn, cikti, gizle=()):
    """Düğümleri birleştirir (pivotlar Three.js koordinatıyla), bake'te gizlenecekleri işaretler, .blend kaydeder."""
    import os

    import bpy

    from ortak import dugumleri_birlestir

    pivot = {k: T(*v) for k, v in pivotT.items()}
    kokob, dug = dugumleri_birlestir(pivot, ebeveyn, kok)
    for k in gizle:
        if k in dug:
            dug[k]["bake_gizle"] = 1
    toplam = 0
    for k, ob in sorted(dug.items()):
        n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        toplam += n
        print(f"  {k:18s} üçgen {n:7d}  malzeme {len(ob.data.materials)}")
    print("TOPLAM üçgen", toplam)
    yol = os.path.join(os.path.dirname(os.path.abspath(__file__)), cikti + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=yol)
    print("kaydedildi", yol)
    return dug
