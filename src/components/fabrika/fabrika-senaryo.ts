/**
 * Zaman çizelgesi ve "ya şöyle olsaydı" hesapları.
 *
 * `gecmisUret`: son 24 saatin dakikalık kaydı. Simülasyonla aynı modelden türetilir: üretim temposu istasyon çevrim
 * sürelerinden (`cevrimler`), arızada hat güvenli hıza iner ve üretim düşer, OEE ve enerji makine taban değerlerinden;
 * toplam üretim canlı sayaçtan geriye doğru düşülerek bulunur (son kare canlı değerlere bağlanır). Arıza anları günün
 * tarihine bağlı tohumla seçilir: aynı gün içinde sayfa yenilense de geçmiş değişmez.
 *
 * `senaryoOlc`: verilen parametrelerle ayrı bir simülasyonu arka planda parça parça çalıştırıp gerçekten ölçer (tahmin değil):
 * 120 sn ısınma, ardından 240 sn'de tamamlanan ürün sayısından üretim/saat, sonda tesis OEE'si; darboğaz çevrim
 * sürelerinden.
 */
import { FabrikaSim, cevrimler, type GecmisKare, type SimParam } from "./fabrika-sim";
import { GUVENLI_HIZ, MAKINELER, N_MAKINE, TABAN_YUK_KW } from "./fabrika-veri";

export const GECMIS_DK = 24 * 60;
export type GecmisAriza = { bas: number; son: number; i: number };
export type Gecmis = { kareler: GecmisKare[]; arizalar: GecmisAriza[]; bitis: number };

function tohumlu(t: number) {
  let s = t >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function gecmisUret(sim: FabrikaSim, simdi = Date.now()): Gecmis {
  const rnd = tohumlu(Math.floor(simdi / 86_400_000) * 7919 + 17);
  const arizalar: GecmisAriza[] = [];
  // günde altı arıza; aralarda en az 2 saat, son 20 dakika temiz (canlı hatla birleşsin)
  for (let k = 0; k < 6; k++) {
    const bas = Math.round(70 + k * 225 + rnd() * 120);
    const sure = Math.round(7 + rnd() * 22);
    arizalar.push({ bas, son: Math.min(GECMIS_DK - 20, bas + sure), i: Math.floor(rnd() * N_MAKINE) });
  }
  const c0 = 3600 / Math.max(...cevrimler(sim.param));
  const oee0 = MAKINELER.reduce((s, m) => s + m.oee[0] * m.oee[1] * m.oee[2], 0) / N_MAKINE;
  const guc0 = MAKINELER.reduce((s, m) => s + m.sensorler[3].taban, 0);
  const uretim = new Float32Array(GECMIS_DK);
  const kareler: GecmisKare[] = [];
  let hiz = 1;
  for (let m = 0; m < GECMIS_DK; m++) {
    const a = arizalar.find((x) => m >= x.bas && m < x.son);
    const zaman = new Date(simdi - (GECMIS_DK - 1 - m) * 60_000);
    const dk = zaman.getHours() * 60 + zaman.getMinutes();
    // vardiya devirlerinde (08:00, 16:00, 24:00) kısa tempo düşüşü
    const devir = [0, 480, 960, 1440].some((v) => Math.abs(dk - v) < 8) ? 0.86 : 1;
    hiz += ((a ? GUVENLI_HIZ : 1) - hiz) * 0.55;
    const etki = a ? Math.min(1, 0.25 + (m - a.bas) * 0.35) : 0;
    const dalga = 1 + 0.025 * Math.sin(m * 0.07 + rnd() * 0.6) + 0.015 * (rnd() - 0.5);
    // arızada hat güvenli hızda ve arızalı istasyon durduğu için çıkış güvenli hızın da altına iner
    const u = c0 * dalga * devir * (a ? hiz * 0.62 : hiz);
    uretim[m] = u;
    const oee = Math.max(0.3, oee0 * (0.985 + 0.02 * Math.sin(m * 0.013)) - 0.4 * etki / N_MAKINE - (1 - hiz) * 0.35);
    const enerji = TABAN_YUK_KW + guc0 * (0.55 + 0.45 * hiz) + 2.5 * Math.sin(m * 0.37);
    kareler.push({ ariza: a ? a.i : -1, etki, hiz, uretimSa: u, oee, enerji, toplam: 0 });
  }
  // toplam: canlı sayaçtan geriye
  let toplam = sim.toplam;
  for (let m = GECMIS_DK - 1; m >= 0; m--) {
    kareler[m].toplam = Math.round(toplam);
    toplam -= uretim[m] / 60;
  }
  return { kareler, arizalar, bitis: simdi };
}

/** kesirli dakikada kare (dakikalar arası doğrusal) */
export function gecmisKare(g: Gecmis, dk: number): GecmisKare {
  const i = Math.max(0, Math.min(GECMIS_DK - 1, Math.floor(dk)));
  const j = Math.min(GECMIS_DK - 1, i + 1);
  const f = Math.max(0, Math.min(1, dk - i));
  const a = g.kareler[i], b = g.kareler[j];
  const l = (x: number, y: number) => x + (y - x) * f;
  return {
    ariza: a.ariza,
    etki: a.etki,
    hiz: l(a.hiz, b.hiz),
    uretimSa: l(a.uretimSa, b.uretimSa),
    oee: l(a.oee, b.oee),
    enerji: l(a.enerji, b.enerji),
    toplam: Math.round(l(a.toplam, b.toplam)),
  };
}

export type SenaryoSonuc = { uretimSa: number; oee: number; darbogaz: number; gunluk: number };

/** ölçüm parça parça çalışır (her parça ~8 sn simülasyon), ana iş parçacığı kilitlenmez; iptal edilirse null */
export async function senaryoOlc(p: SimParam, iptal: { v: boolean }): Promise<SenaryoSonuc | null> {
  const s = new FabrikaSim();
  s.param = { ...p };
  const calis = async (sn: number) => {
    for (let k = 0; k < sn; k += 8) {
      if (iptal.v) return false;
      for (let x = 0; x < 8 * 30; x++) s.adim(1 / 30);
      await new Promise((r) => setTimeout(r, 0));
    }
    return true;
  };
  if (!(await calis(120))) return null;
  const t0 = s.toplam;
  if (!(await calis(240))) return null;
  const uretimSa = ((s.toplam - t0) / 240) * 3600;
  // vardiya başına 7,5 saat net çalışma
  return { uretimSa, oee: s.tesisOee(), darbogaz: s.darbogaz(), gunluk: uretimSa * 7.5 * p.vardiya };
}
