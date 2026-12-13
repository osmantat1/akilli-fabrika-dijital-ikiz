"""Poly Haven (CC0) doku ve HDRI indirir. Yalnız api.polyhaven.com / dl.polyhaven.org kullanılır.

Kullanım: python scripts/fabrika-blender/varlik_indir.py
Çıktı: scripts/fabrika-blender/varliklar/<kimlik>_<harita>_<cozunurluk>.<uzanti> ve liste.json.
Web'e giden HDRI ayrıca public/fabrika/ortam-1k.hdr olarak kopyalanır.
"""

import json
import os
import shutil
import sys
import urllib.request

BURASI = os.path.dirname(os.path.abspath(__file__))
HEDEF = os.path.join(BURASI, "varliklar")
PUBLIC = os.path.normpath(os.path.join(BURASI, "..", "..", "public", "fabrika"))
UA = {"User-Agent": "asset-fetch/1.0"}

# (kimlik, harita anahtarı, çözünürlük, biçim)
DOKULAR = [
    # boyalı sac: çizik/aşınma pürüzlülüğü ve hafif normal (taban rengi bizde düz RAL tonu)
    ("blue_metal_plate", "Rough", "1k", "png"),
    ("blue_metal_plate", "nor_gl", "1k", "png"),
    # yalnız render zemini (GLB'ye girmez)
    ("smooth_concrete_floor", "Diffuse", "2k", "jpg"),
    ("smooth_concrete_floor", "Rough", "2k", "jpg"),
    ("smooth_concrete_floor", "nor_gl", "2k", "jpg"),
]
HDRILER = [("machine_shop_02", "2k"), ("machine_shop_02", "1k")]


def al(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
        return r.read()


def indir(url, yol):
    if not os.path.exists(yol):
        with open(yol, "wb") as f:
            f.write(al(url))
    return os.path.getsize(yol)


def main():
    os.makedirs(HEDEF, exist_ok=True)
    os.makedirs(PUBLIC, exist_ok=True)
    liste = []
    dosyalar = {}
    for kimlik, harita, coz, bicim in DOKULAR:
        try:
            if kimlik not in dosyalar:
                dosyalar[kimlik] = json.loads(al(f"https://api.polyhaven.com/files/{kimlik}"))
            url = dosyalar[kimlik][harita][coz][bicim]["url"]
            yol = os.path.join(HEDEF, f"{kimlik}_{harita}_{coz}.{bicim}")
            kb = indir(url, yol) // 1024
            liste.append({"kimlik": kimlik, "harita": harita, "dosya": os.path.basename(yol), "kaynak": url, "lisans": "CC0 1.0", "sayfa": f"https://polyhaven.com/a/{kimlik}"})
            print("tamam", os.path.basename(yol), kb, "KB")
        except Exception as e:
            print("HATA", kimlik, harita, e, file=sys.stderr)
    for kimlik, coz in HDRILER:
        try:
            if kimlik not in dosyalar:
                dosyalar[kimlik] = json.loads(al(f"https://api.polyhaven.com/files/{kimlik}"))
            url = dosyalar[kimlik]["hdri"][coz]["hdr"]["url"]
            yol = os.path.join(HEDEF, f"{kimlik}_{coz}.hdr")
            kb = indir(url, yol) // 1024
            liste.append({"kimlik": kimlik, "harita": "hdri", "dosya": os.path.basename(yol), "kaynak": url, "lisans": "CC0 1.0", "sayfa": f"https://polyhaven.com/a/{kimlik}"})
            print("tamam", os.path.basename(yol), kb, "KB")
            if coz == "1k":
                shutil.copyfile(yol, os.path.join(PUBLIC, "ortam-1k.hdr"))
        except Exception as e:
            print("HATA", kimlik, e, file=sys.stderr)
    with open(os.path.join(HEDEF, "liste.json"), "w", encoding="utf-8") as f:
        json.dump(liste, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
