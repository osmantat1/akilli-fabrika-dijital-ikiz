"""PBR malzemeler ve numpy ile üretilen dokular (ekran arayüzü, uyarı etiketleri, fırçalanmış metal).

Kural: malzeme ağacı glTF dışa aktarıcının okuyabildiği biçimde kalır. Taban rengi düz değer ya da doğrudan bir
görüntü; pürüzlülük doğrudan görüntü (aralığı numpy'de önceden ayarlanır, düğümde Map Range yok); normal haritası
Normal Map düğümünden. Böylece Cycles'ta görülen ile GLB'de giden aynı olur.
Poly Haven dokuları CC0 (varlik_indir.py). Üretilen dokular `varliklar/uretilen/` altına yazılır.
"""

import os

import bpy
import numpy as np

from ortak import enum_ata, soket

BURASI = os.path.dirname(os.path.abspath(__file__))
VARLIK = os.path.join(BURASI, "varliklar")
URETILEN = os.path.join(VARLIK, "uretilen")


def srgb_lin(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


# ---------------------------------------------------------------- görüntü yardımcıları


def _kaydet(ad, dizi, renkli=True):
    """dizi: (h, w, 4) float 0..1, satır 0 = üst. PNG olarak yazar ve Blender görüntüsü döndürür."""
    os.makedirs(URETILEN, exist_ok=True)
    h, w = dizi.shape[:2]
    yol = os.path.join(URETILEN, ad + ".png")
    img = bpy.data.images.new(ad, w, h, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(dizi[::-1]).astype(np.float32).ravel())
    img.filepath_raw = yol
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return yukle(yol, renkli)


def yukle(yol, renkli=True):
    img = bpy.data.images.load(yol, check_existing=True)
    img.colorspace_settings.name = "sRGB" if renkli else "Non-Color"
    return img


def _oku(yol):
    img = bpy.data.images.load(yol, check_existing=True)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1]


def _renk(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)] + [1.0], dtype=np.float32)


# 5x7 bit eşlem yazı tipi (ekran ve etiket yazıları için)
_F = {
    "0": "01110 10001 10011 10101 11001 10001 01110", "1": "00100 01100 00100 00100 00100 00100 01110",
    "2": "01110 10001 00001 00010 00100 01000 11111", "3": "11110 00001 00001 01110 00001 00001 11110",
    "4": "00010 00110 01010 10010 11111 00010 00010", "5": "11111 10000 11110 00001 00001 10001 01110",
    "6": "00110 01000 10000 11110 10001 10001 01110", "7": "11111 00001 00010 00100 01000 01000 01000",
    "8": "01110 10001 10001 01110 10001 10001 01110", "9": "01110 10001 10001 01111 00001 00010 01100",
    "A": "01110 10001 10001 11111 10001 10001 10001", "B": "11110 10001 10001 11110 10001 10001 11110",
    "C": "01110 10001 10000 10000 10000 10001 01110", "D": "11110 10001 10001 10001 10001 10001 11110",
    "E": "11111 10000 10000 11110 10000 10000 11111", "F": "11111 10000 10000 11110 10000 10000 10000",
    "G": "01110 10001 10000 10111 10001 10001 01111", "H": "10001 10001 10001 11111 10001 10001 10001",
    "I": "01110 00100 00100 00100 00100 00100 01110", "J": "00111 00010 00010 00010 00010 10010 01100",
    "K": "10001 10010 10100 11000 10100 10010 10001", "L": "10000 10000 10000 10000 10000 10000 11111",
    "M": "10001 11011 10101 10101 10001 10001 10001", "N": "10001 11001 10101 10011 10001 10001 10001",
    "O": "01110 10001 10001 10001 10001 10001 01110", "P": "11110 10001 10001 11110 10000 10000 10000",
    "R": "11110 10001 10001 11110 10100 10010 10001", "S": "01111 10000 10000 01110 00001 00001 11110",
    "T": "11111 00100 00100 00100 00100 00100 00100", "U": "10001 10001 10001 10001 10001 10001 01110",
    "V": "10001 10001 10001 10001 10001 01010 00100", "W": "10001 10001 10001 10101 10101 10101 01010",
    "X": "10001 10001 01010 00100 01010 10001 10001", "Y": "10001 10001 01010 00100 00100 00100 00100",
    "Z": "11111 00001 00010 00100 01000 10000 11111", ".": "00000 00000 00000 00000 00000 01100 01100",
    "-": "00000 00000 00000 11111 00000 00000 00000", ":": "00000 01100 01100 00000 01100 01100 00000",
    "/": "00001 00010 00010 00100 01000 01000 10000", "%": "11001 11010 00010 00100 01000 01011 10011",
    "!": "00100 00100 00100 00100 00100 00000 00100", " ": "00000 00000 00000 00000 00000 00000 00000",
    "~": "00000 00000 01000 10101 00010 00000 00000",
}


def yaz(img, x, y, metin, s, renk):
    """img (h, w, 4); x, y sol-üst piksel; s piksel ölçeği."""
    r = _renk(renk) if isinstance(renk, str) else renk
    for ch in metin.upper():
        g = _F.get(ch, _F[" "]).split()
        for j, satir in enumerate(g):
            for i, b in enumerate(satir):
                if b == "1":
                    img[y + j * s : y + (j + 1) * s, x + i * s : x + (i + 1) * s] = r
        x += 6 * s
    return x


def dortgen(img, x0, y0, x1, y1, renk):
    img[int(y0) : int(y1), int(x0) : int(x1)] = _renk(renk) if isinstance(renk, str) else renk


def cokgen(img, pts, renk):
    """Çift-tek kuralıyla çokgen doldurma (piksel koordinatı, y aşağı)."""
    r = _renk(renk) if isinstance(renk, str) else renk
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    x0, x1 = max(0, int(min(xs))), min(img.shape[1], int(max(xs)) + 1)
    y0, y1 = max(0, int(min(ys))), min(img.shape[0], int(max(ys)) + 1)
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
    ic = np.zeros(xx.shape, dtype=bool)
    n = len(pts)
    for i in range(n):
        ax, ay = pts[i]
        bx, by = pts[(i + 1) % n]
        kes = ((ay > yy) != (by > yy)) & (xx < (bx - ax) * (yy - ay) / (by - ay + 1e-9) + ax)
        ic ^= kes
    img[y0:y1, x0:x1][ic] = r


def cizgi(img, pts, renk, k=2):
    r = _renk(renk) if isinstance(renk, str) else renk
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        n = int(max(abs(bx - ax), abs(by - ay))) + 1
        for t in np.linspace(0, 1, n):
            x, y = int(ax + (bx - ax) * t), int(ay + (by - ay) * t)
            img[y - k // 2 : y + k - k // 2, x - k // 2 : x + k - k // 2] = r


# ---------------------------------------------------------------- üretilen dokular


def doku_ekran():
    """CNC kontrol ekranı (Fanuc/Siemens benzeri genel bir arayüz), 640x400."""
    W, H = 640, 400
    img = np.zeros((H, W, 4), np.float32)
    img[:] = _renk("#0a131c")
    dortgen(img, 0, 0, W, 30, "#1d3550")
    yaz(img, 10, 8, "CNC-01", 2, "#e9f1f8")
    yaz(img, 220, 8, "AUTO  MEM  O1024", 2, "#9fc4e6")
    dortgen(img, 540, 6, 630, 24, "#2f9e5b")
    yaz(img, 553, 8, "RUN", 2, "#ffffff")
    # konum bloğu
    dortgen(img, 10, 42, 300, 250, "#0f1f2d")
    yaz(img, 20, 50, "MAKINE KONUM", 2, "#7f9bb5")
    for i, (e, d) in enumerate((("X", "-124.350"), ("Y", " 36.120"), ("Z", "-18.507"))):
        yaz(img, 20, 82 + i * 52, e, 4, "#ffcf4a")
        yaz(img, 70, 82 + i * 52, d, 4, "#e9f1f8")
    # takım yolu önizleme
    dortgen(img, 312, 42, 630, 250, "#06101a")
    for gx in range(312, 630, 24):
        dortgen(img, gx, 42, gx + 1, 250, "#12263a")
    for gy in range(42, 250, 24):
        dortgen(img, 312, gy, 630, gy + 1, "#12263a")
    yol = []
    for k in range(9):
        y = 70 + k * 19
        yol += [(340, y), (600, y)] if k % 2 == 0 else [(600, y), (340, y)]
    cizgi(img, yol, "#2c6e9e", 2)
    cizgi(img, yol[:9], "#5fe38c", 3)
    dortgen(img, 452, 140, 460, 148, "#ffcf4a")
    # program satırları
    dortgen(img, 10, 262, 630, 352, "#0f1f2d")
    satirlar = ["N120 G01 X-124.35 Y36.12 F2400", "N130 G01 Z-18.50", "N140 G02 X-98.20 Y52.40 R26.0", "N150 M08"]
    for i, s in enumerate(satirlar):
        yaz(img, 20, 270 + i * 20, s, 2, "#ffcf4a" if i == 0 else "#9fb3c6")
    # alt durum çubuğu
    dortgen(img, 0, 362, W, H, "#132638")
    yaz(img, 10, 374, "S 12000", 2, "#e9f1f8")
    yaz(img, 130, 374, "F 2400", 2, "#e9f1f8")
    yaz(img, 240, 374, "T07", 2, "#e9f1f8")
    dortgen(img, 330, 374, 620, 388, "#22384d")
    dortgen(img, 330, 374, 530, 388, "#3b8cff")
    return _kaydet("ekran", img)


def doku_etiket():
    """1024x512 etiket atlası: [0] uyarı (genel), [1] elektrik tehlikesi, [2] tip plakası, [3] sarı-siyah şerit."""
    W, H = 1024, 512
    img = np.ones((H, W, 4), np.float32)
    sari, siyah, beyaz = "#f5c400", "#111111", "#f4f4f0"

    def ucgen(ox, oy, s):
        cokgen(img, [(ox + s / 2, oy), (ox + s, oy + s * 0.88), (ox, oy + s * 0.88)], siyah)
        k = s * 0.1
        cokgen(img, [(ox + s / 2, oy + k * 1.25), (ox + s - k, oy + s * 0.88 - k * 0.6), (ox + k, oy + s * 0.88 - k * 0.6)], sari)

    def etiket(ox, baslik, satirlar, simge):
        dortgen(img, ox, 0, ox + 512, 256, beyaz)
        dortgen(img, ox, 0, ox + 512, 6, "#cfcfca")
        ucgen(ox + 18, 32, 190)
        simge(ox + 18, 32, 190)
        dortgen(img, ox + 230, 24, ox + 494, 84, siyah)
        yaz(img, ox + 246, 36, baslik, 5, sari)
        for i, s in enumerate(satirlar):
            yaz(img, ox + 232, 104 + i * 32, s, 3, siyah)
        dortgen(img, ox, 250, ox + 512, 256, "#cfcfca")

    def unlem(ox, oy, s):
        cx = ox + s / 2
        dortgen(img, cx - 9, oy + 62, cx + 9, oy + 128, siyah)
        dortgen(img, cx - 9, oy + 138, cx + 9, oy + 156, siyah)

    def simsek(ox, oy, s):
        cx = ox + s / 2
        cokgen(img, [(cx + 12, oy + 55), (cx - 22, oy + 112), (cx - 2, oy + 112), (cx - 14, oy + 158), (cx + 22, oy + 96), (cx + 2, oy + 96), (cx + 14, oy + 55)], siyah)

    etiket(0, "UYARI", ["KAPI ACIKKEN", "CALISTIRMAYIN", "ISO 7010 W001"], unlem)
    etiket(512, "DIKKAT", ["400V 3~ 50HZ", "YETKISIZ ACMAYIN", "ISO 7010 W012"], simsek)
    # tip plakası (gümüş)
    p = img[256:512, 0:512]
    rng = np.random.default_rng(3)
    cizik = np.repeat(rng.normal(0, 0.035, (256, 1)), 512, axis=1)
    p[:, :, 0:3] = (0.74 + cizik)[..., None]
    p[:, :, 3] = 1
    dortgen(img, 10, 266, 502, 502, "#202020")
    dortgen(img, 14, 270, 498, 498, "#c4c6c8")
    yaz(img, 30, 284, "MAKINA", 5, "#151515")
    for i, (a, b) in enumerate((("MODEL", "VMC-850"), ("SERI NO", "26-0412"), ("GERILIM", "400V 3~ 50HZ"), ("GUC", "18.5 KW  32A"), ("YIL", "2026"))):
        yaz(img, 30, 340 + i * 30, a, 3, "#3a3a3a")
        yaz(img, 220, 340 + i * 30, b, 3, "#151515")
    # sarı-siyah şerit
    yy, xx = np.mgrid[256:512, 512:1024]
    serit = ((xx + yy) // 48) % 2 == 0
    img[256:512, 512:1024] = _renk(siyah)
    img[256:512, 512:1024][serit] = _renk(sari)
    return _kaydet("etiket", img)


def doku_firca():
    """Fırçalanmış metal pürüzlülüğü (yatay çizgiler), 1024x1024, aralık ~0.18-0.42."""
    rng = np.random.default_rng(7)
    n = 1024
    a = rng.normal(0, 1, (n, n)).astype(np.float32)
    # x boyunca uzun bulanıklık: kümülatif toplamla kayan ortalama (sarmal kenar)
    k = 96
    c = np.cumsum(np.concatenate([a, a[:, :k]], axis=1), axis=1)
    a = (c[:, k:] - c[:, :-k])[:, :n] / k
    satir = rng.normal(0, 0.6, (n, 1)).astype(np.float32)
    a = a * 2.2 + satir
    a = (a - a.min()) / (a.max() - a.min())
    v = 0.18 + 0.24 * a
    img = np.ones((n, n, 4), np.float32)
    img[..., 0] = img[..., 1] = img[..., 2] = v
    return _kaydet("firca_puruz", img, renkli=False)


def doku_boya_puruz():
    """Poly Haven blue_metal_plate pürüzlülüğünü boyalı sac aralığına (0.30-0.58) çeker."""
    a = _oku(os.path.join(VARLIK, "blue_metal_plate_Rough_1k.png"))[..., 0]
    lo, hi = np.percentile(a, 1), np.percentile(a, 99)
    a = np.clip((a - lo) / (hi - lo + 1e-6), 0, 1)
    v = 0.30 + 0.28 * a
    img = np.ones(a.shape + (4,), np.float32)
    img[..., 0] = img[..., 1] = img[..., 2] = v
    return _kaydet("boya_puruz", img, renkli=False)


def doku_boya_normal():
    """Normal haritasını 8 bit PNG'ye çevirir (16 bit kaynak GLB'yi şişirmesin)."""
    a = _oku(os.path.join(VARLIK, "blue_metal_plate_nor_gl_1k.png"))
    a[..., 3] = 1
    return _kaydet("boya_normal", a, renkli=False)


def doku_kafes():
    """Tel örgü: 240 px karede 10 göz (uv ölçeği 1 ile 10 cm göz), alfa = tel."""
    n, adim, k = 240, 24, 3
    img = np.zeros((n, n, 4), np.float32)
    img[..., 0:3] = 0.09
    yy, xx = np.mgrid[0:n, 0:n]
    tel = ((xx % adim) < k) | ((yy % adim) < k)
    img[..., 3] = tel.astype(np.float32)
    return _kaydet("kafes", img)


def doku_sandvic():
    """Sandviç panel normal haritası: yatay ince nervürler + 1 m'de bir panel eki (uv ölçeği 1)."""
    n = 512
    v = (np.arange(n) + 0.5) / n
    h = 0.35 * np.sin(v * np.pi * 2 * 8) ** 8
    h -= 1.2 * np.exp(-((v - 0.0) * 120) ** 2) + 1.2 * np.exp(-((v - 1.0) * 120) ** 2)
    dh = np.gradient(h) * n * 0.004
    nx = np.zeros((n, n), np.float32)
    ny = np.repeat(-dh[:, None], n, axis=1).astype(np.float32)
    nz = np.ones((n, n), np.float32)
    L = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    img = np.ones((n, n, 4), np.float32)
    img[..., 0] = (nx / L + 1) / 2
    img[..., 1] = (ny / L + 1) / 2
    img[..., 2] = (nz / L + 1) / 2
    img = img[::-1]  # satır 0 = üst; v aşağıdan yukarı artar
    return _kaydet("sandvic_normal", img, renkli=False)


def doku_bant():
    """Konveyör bandı: koyu kauçuk, ince doku + karede bir enine çizgi (uv ölçeği 2 ile 50 cm)."""
    rng = np.random.default_rng(11)
    n = 512
    a = rng.normal(0, 1, (n, n)).astype(np.float32)
    a = (a + np.roll(a, 1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 4
    g = 0.15 + 0.018 * a
    cizgi = (np.arange(n) < 10).astype(np.float32)
    g = g - 0.06 * cizgi[None, :]
    img = np.ones((n, n, 4), np.float32)
    img[..., 0] = img[..., 1] = img[..., 2] = np.clip(g, 0, 1)
    return _kaydet("bant", img)


def doku_karton():
    """Oluklu mukavva koli: kraft rengi, lif gürültüsü, ortada bant, köşede barkod etiketi."""
    rng = np.random.default_rng(5)
    n = 512
    a = rng.normal(0, 1, (n, n)).astype(np.float32)
    k = 24
    c = np.cumsum(np.concatenate([a, a[:, :k]], axis=1), axis=1)
    a = (c[:, k:] - c[:, :-k])[:, :n] / k
    baz = _renk("#b4895a")
    img = np.ones((n, n, 4), np.float32)
    img[..., 0:3] = baz[:3] * (1 + 0.06 * a[..., None])
    dortgen(img, 0, 220, n, 292, "#c9a676")
    dortgen(img, 330, 340, 470, 440, "#f2f0ea")
    for i in range(30):
        x = 342 + i * 4
        if (i * 7) % 3:
            dortgen(img, x, 352, x + 2, 404, "#202020")
    yaz(img, 342, 414, "HAT3-0412", 2, "#202020")
    return _kaydet("karton", img)


def doku_zemin():
    """Epoksi kaplı beton zemin: Poly Haven beton dokusundan 1k, gri-yeşile çekilmiş renk ve parlak pürüzlülük."""
    a = _oku(os.path.join(VARLIK, "smooth_concrete_floor_Diffuse_2k.jpg"))[::2, ::2]
    lum = a[..., 0:3].mean(axis=2, keepdims=True)
    hedef = _renk("#7d8786")[:3]
    renk = hedef * (0.82 + 0.45 * (lum - lum.mean()))
    img = np.ones(a.shape[:2] + (4,), np.float32)
    img[..., 0:3] = np.clip(renk, 0, 1)
    r = _oku(os.path.join(VARLIK, "smooth_concrete_floor_Rough_2k.jpg"))[::2, ::2, 0]
    lo, hi = np.percentile(r, 1), np.percentile(r, 99)
    r = 0.22 + 0.3 * np.clip((r - lo) / (hi - lo + 1e-6), 0, 1)
    ri = np.ones(r.shape + (4,), np.float32)
    ri[..., 0] = ri[..., 1] = ri[..., 2] = r
    nr = _oku(os.path.join(VARLIK, "smooth_concrete_floor_nor_gl_2k.jpg"))[::2, ::2].copy()
    nr[..., 3] = 1
    return _kaydet("zemin_renk", img), _kaydet("zemin_puruz", ri, renkli=False), _kaydet("zemin_normal", nr, renkli=False)


def doku_ekran_kalite():
    """Kalite istasyonu görüntü işleme ekranı, 640x400."""
    W, H = 640, 400
    img = np.zeros((H, W, 4), np.float32)
    img[:] = _renk("#0b1218")
    dortgen(img, 0, 0, W, 30, "#1d3550")
    yaz(img, 10, 8, "KAL-01 GORUNTU ISLEME", 2, "#e9f1f8")
    dortgen(img, 10, 42, 400, 330, "#1b2228")
    dortgen(img, 120, 110, 290, 270, "#5a636b")
    dortgen(img, 140, 130, 270, 250, "#7b858d")
    dortgen(img, 182, 172, 228, 208, "#3a4249")
    for (x0, y0, x1, y1) in ((112, 102, 298, 106), (112, 274, 298, 278), (112, 102, 116, 278), (294, 102, 298, 278)):
        dortgen(img, x0, y0, x1, y1, "#36e27a")
    yaz(img, 118, 84, "PARCA 0412  0.997", 2, "#36e27a")
    dortgen(img, 420, 42, 630, 160, "#103a22")
    yaz(img, 470, 70, "OK", 9, "#36e27a")
    for i, (a, b) in enumerate((("HATA", "%0.4"), ("KARE/SN", "120"), ("SURE", "8 MS"), ("TOPLAM", "1441"))):
        yaz(img, 420, 180 + i * 34, a, 2, "#7f9bb5")
        yaz(img, 540, 180 + i * 34, b, 2, "#e9f1f8")
    dortgen(img, 0, 345, W, H, "#132638")
    for i in range(40):
        h = 6 + (i * 37) % 30
        dortgen(img, 12 + i * 15, 392 - h, 22 + i * 15, 392, "#3b8cff")
    return _kaydet("ekran_kalite", img)

# ---------------------------------------------------------------- malzeme kurucu


def pbr(ad, renk="#888888", metal=0.0, puruz=0.5, puruz_img=None, normal_img=None, normal_guc=0.4, renk_img=None,
        isima=None, isima_guc=0.0, isima_img=None, gecirgen=0.0, ior=1.5, alfa=1.0, alfa_img=False):
    m = bpy.data.materials.new(ad)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.location = (0, 0)
    gir = bsdf.inputs
    soket(gir, "Base Color").default_value = srgb_lin(renk)
    soket(gir, "Metallic").default_value = metal
    soket(gir, "Roughness").default_value = puruz
    if renk_img is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = renk_img
        t.location = (-400, 200)
        nt.links.new(t.outputs["Color"], soket(gir, "Base Color"))
        if alfa_img:
            # glTF dışa aktarıcı Round düğümünü görünce alfa kırpma (MASK, eşik 0.5) yazar
            yuv = nt.nodes.new("ShaderNodeMath")
            enum_ata(yuv, "operation", "ROUND")
            nt.links.new(t.outputs["Alpha"], yuv.inputs[0])
            nt.links.new(yuv.outputs[0], soket(gir, "Alpha"))
    if puruz_img is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = puruz_img
        t.location = (-400, -50)
        nt.links.new(t.outputs["Color"], soket(gir, "Roughness"))
    if normal_img is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = normal_img
        t.location = (-600, -300)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.location = (-250, -300)
        soket(nm.inputs, "Strength").default_value = normal_guc
        nt.links.new(t.outputs["Color"], soket(nm.inputs, "Color"))
        nt.links.new(nm.outputs["Normal"], soket(gir, "Normal"))
    if isima is not None or isima_img is not None:
        soket(gir, "Emission Color", "Emission").default_value = srgb_lin(isima or "#ffffff")
        soket(gir, "Emission Strength").default_value = isima_guc
        if isima_img is not None:
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = isima_img
            t.location = (-400, -500)
            nt.links.new(t.outputs["Color"], soket(gir, "Emission Color", "Emission"))
    if gecirgen > 0:
        soket(gir, "Transmission Weight", "Transmission").default_value = gecirgen
        soket(gir, "IOR").default_value = ior
    if alfa < 1:
        soket(gir, "Alpha").default_value = alfa
        try:
            enum_ata(m, "surface_render_method", "BLENDED")
        except Exception:
            pass
    return m


def malzemeleri_kur():
    boya_r = doku_boya_puruz()
    boya_n = doku_boya_normal()
    firca = doku_firca()
    ekran = doku_ekran()
    etiket = doku_etiket()
    M = {}
    # boyalar: RAL 7035 açık gri, RAL 7016 antrasit (gerçek işleme merkezlerinin yaygın iki tonu)
    M["boya_acik"] = pbr("boya_acik", "#c9cdc9", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["boya_koyu"] = pbr("boya_koyu", "#363d42", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["boya_mavi"] = pbr("boya_mavi", "#1f3e66", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.25)
    M["celik"] = pbr("celik", "#b9bcbf", 1.0, puruz_img=firca)
    M["paslanmaz"] = pbr("paslanmaz", "#a3a7ab", 1.0, puruz_img=firca)
    M["celik_koyu"] = pbr("celik_koyu", "#3c3f42", 1.0, 0.36)
    M["alu"] = pbr("alu", "#d6d9dd", 1.0, 0.24)
    M["kaucuk"] = pbr("kaucuk", "#151515", 0.0, 0.78)
    M["plastik_siyah"] = pbr("plastik_siyah", "#121314", 0.0, 0.42)
    M["plastik_gri"] = pbr("plastik_gri", "#5b6066", 0.0, 0.5)
    M["plastik_turuncu"] = pbr("plastik_turuncu", "#d9621c", 0.0, 0.38)
    M["plastik_mavi"] = pbr("plastik_mavi", "#2a6fb8", 0.0, 0.38)
    M["cam"] = pbr("cam", "#e9f0f2", 0.0, 0.03, gecirgen=1.0, ior=1.58)
    M["ekran"] = pbr("ekran", "#000000", 0.0, 0.18, isima_img=ekran, isima_guc=1.6)
    M["etiket"] = pbr("etiket", "#ffffff", 0.0, 0.42, renk_img=etiket)
    M["led"] = pbr("led", "#ffffff", 0.0, 0.3, isima="#f3f6ff", isima_guc=24.0)
    M["buton_kirmizi"] = pbr("buton_kirmizi", "#c0141b", 0.0, 0.32)
    M["buton_sari"] = pbr("buton_sari", "#e8b800", 0.0, 0.4)
    M["buton_yesil"] = pbr("buton_yesil", "#1f9e4a", 0.0, 0.32)
    # ikaz kulesi lensleri: render'da yeşil yanık; Three.js durumuna göre yakar
    M["lamba_kirmizi"] = pbr("lamba_kirmizi", "#9a1a1a", 0.0, 0.25, isima="#ff2a1a", isima_guc=0.0)
    M["lamba_sari"] = pbr("lamba_sari", "#a8780e", 0.0, 0.25, isima="#ffb21a", isima_guc=0.0)
    M["lamba_yesil"] = pbr("lamba_yesil", "#1b7a36", 0.0, 0.25, isima="#3dff6e", isima_guc=8.0)
    # ---- fabrika geneli (salon, hat ve diğer makineler)
    kafes = doku_kafes()
    sandvic = doku_sandvic()
    bant = doku_bant()
    karton = doku_karton()
    z_renk, z_puruz, z_normal = doku_zemin()
    ekran_k = doku_ekran_kalite()
    M["alu_profil"] = pbr("alu_profil", "#c2c6ca", 1.0, puruz_img=firca)
    M["sari_boya"] = pbr("sari_boya", "#e2ad0c", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["kafes_cerceve"] = pbr("kafes_cerceve", "#1d1f21", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["kafes"] = pbr("kafes", "#202224", 0.4, 0.5, renk_img=kafes, alfa_img=True)
    M["raf_mavi"] = pbr("raf_mavi", "#1c4f8e", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["raf_turuncu"] = pbr("raf_turuncu", "#d9561a", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["celik_konst"] = pbr("celik_konst", "#56606a", 0.0, puruz_img=boya_r, normal_img=boya_n, normal_guc=0.18)
    M["zemin_epoksi"] = pbr("zemin_epoksi", "#888888", 0.0, renk_img=z_renk, puruz_img=z_puruz, normal_img=z_normal, normal_guc=0.25)
    M["beton"] = pbr("beton", "#8e8f8c", 0.0, 0.85, normal_img=z_normal, normal_guc=0.6)
    M["sandvic"] = pbr("sandvic", "#cfd3d5", 0.25, 0.42, normal_img=sandvic, normal_guc=1.0)
    M["serit_sari"] = pbr("serit_sari", "#e0b011", 0.0, 0.45)
    M["serit_yesil"] = pbr("serit_yesil", "#3d7a4e", 0.0, 0.4)
    M["serit_beyaz"] = pbr("serit_beyaz", "#e4e4df", 0.0, 0.45)
    M["bant"] = pbr("bant", "#ffffff", 0.0, 0.72, renk_img=bant)
    M["karton"] = pbr("karton", "#ffffff", 0.0, 0.85, renk_img=karton)
    M["led_halka"] = pbr("led_halka", "#ffffff", 0.0, 0.3, isima="#f4f8ff", isima_guc=8.0)
    M["durum_led"] = pbr("durum_led", "#3a6a80", 0.0, 0.3, isima="#4fd1ff", isima_guc=4.0)
    M["led_tavan"] = pbr("led_tavan", "#ffffff", 0.0, 0.3, isima="#fff4e6", isima_guc=12.0)
    M["pencere"] = pbr("pencere", "#c9dbe6", 0.0, 0.08, isima="#dde9f3", isima_guc=1.4)
    M["bakir"] = pbr("bakir", "#b8743c", 1.0, 0.3)
    M["plastik_kirmizi"] = pbr("plastik_kirmizi", "#b11f1d", 0.0, 0.42)
    M["ahsap"] = pbr("ahsap", "#ad8a5e", 0.0, 0.82)
    M["ekran_kalite"] = pbr("ekran_kalite", "#000000", 0.0, 0.18, isima_img=ekran_k, isima_guc=1.6)
    return M
