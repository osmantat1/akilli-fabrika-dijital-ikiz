/**
 * Sürekli gün döngüsü: saat (0-24) → güneş/ay açısı, gece karışımı, ufuk sıcaklığı ve gökyüzü renkleri.
 *
 * Güneş 06:00'da doğar, 12:00'de tepe, 18:00'de batar; ay ters yayda gezer. `gece` 0 (tam gündüz) ile 1 (tam gece)
 * arasında yükseklikten türetilir, böylece motorun mevcut gündüz/gece ön ayarları (ışık, ortam haritası, bloom,
 * armatür konileri, ekran/LED ışıması) değişmeden sürekli karışır. `sicak` şafak ve gün batımında ufka yakın
 * turuncu tonun ağırlığıdır.
 */

export const GUN_SN = 72; // bir tam gün kaç saniyede döner (oynatılırken)

export type Evre = "Şafak" | "Gündüz" | "Gün batımı" | "Gece";

export type GunDurum = {
  saat: number;
  /** güneş yüksekliği sinüsü (-1 gece yarısı, 1 öğle) */
  yuk: number;
  /** güneşin yay açısı (0 doğu ufku, π batı ufku; dışında ufkun altında) */
  aci: number;
  gece: number;
  sicak: number;
  evre: Evre;
};

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function saatSar(h: number) {
  return ((h % 24) + 24) % 24;
}

export function gunDurumu(h: number): GunDurum {
  const saat = saatSar(h);
  const aci = ((saat - 6) / 12) * Math.PI;
  const yuk = Math.sin(aci);
  const gece = 1 - ss(-0.14, 0.24, yuk);
  const sicak = Math.exp(-(((yuk - 0.04) / 0.2) ** 2));
  const evre: Evre = yuk < -0.12 ? "Gece" : yuk > 0.3 ? "Gündüz" : saat < 12 ? "Şafak" : "Gün batımı";
  return { saat, yuk, aci, gece, sicak, evre };
}

type RGB = [number, number, number];
/** saat → [tepe, ufuk] gökyüzü renkleri (CSS katmanı için) */
const GOK: [number, RGB, RGB][] = [
  [0, [3, 6, 18], [8, 14, 34]],
  [4.6, [4, 8, 22], [14, 18, 44]],
  [5.6, [18, 22, 58], [120, 64, 92]],
  [6.3, [40, 56, 110], [246, 132, 74]],
  [7.4, [44, 92, 156], [250, 196, 140]],
  [9.5, [40, 104, 176], [150, 196, 230]],
  [15, [36, 98, 170], [158, 200, 232]],
  [16.9, [44, 82, 150], [244, 178, 112]],
  [17.8, [52, 46, 104], [250, 112, 58]],
  [18.6, [22, 22, 62], [140, 52, 72]],
  [19.6, [6, 10, 30], [22, 22, 56]],
  [24, [3, 6, 18], [8, 14, 34]],
];

function karis(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function gokRenk(h: number): { tepe: RGB; ufuk: RGB } {
  const s = saatSar(h);
  for (let i = 0; i < GOK.length - 1; i++) {
    const [h0, t0, u0] = GOK[i];
    const [h1, t1, u1] = GOK[i + 1];
    if (s >= h0 && s <= h1) {
      const k = ss(0, 1, (s - h0) / (h1 - h0));
      return { tepe: karis(t0, t1, k), ufuk: karis(u0, u1, k) };
    }
  }
  return { tepe: GOK[0][1], ufuk: GOK[0][2] };
}

export const rgbYaz = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export function saatYaz(h: number) {
  const dk = Math.floor(saatSar(h) * 60);
  return `${String(Math.floor(dk / 60)).padStart(2, "0")}:${String(dk % 60).padStart(2, "0")}`;
}
