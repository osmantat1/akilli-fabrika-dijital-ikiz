/**
 * Açılış turu ve arıza anlatısının metinleri. Tur durakları ürünün hat boyunca izlediği yolu sırayla gezer; her
 * durağın kartında tek satırlık açıklama ve simülasyondan okunan bir canlı metrik bulunur. Arıza anlatısındaki kök
 * neden ve öneri, `fabrika-veri.ts`'teki arıza kodlarına karşılık gelen sabit teşhis metinleridir; sayılar (sapma,
 * hat hızı, kuyruk) simülasyondan canlı gelir.
 */
import type { Ozet } from "./fabrika-sim";
import { MAKINELER, ondalik, sensorYaz } from "./fabrika-veri";

export type TurDurak = { makine: number; baslik: string; metin: string; metrik: (oz: Ozet) => { et: string; deger: string } };

const sensorMetrik = (i: number, k: number) => (oz: Ozet) => {
  const s = MAKINELER[i].sensorler[k];
  return { et: s.ad.toLocaleUpperCase("tr-TR"), deger: `${sensorYaz(s, oz.degerler[i][k])} ${s.birim}` };
};

export const TUR: TurDurak[] = [
  { makine: 0, baslik: "Ham madde", metin: "Alüminyum blok 5 eksende işlenir, ürünün gövdesi burada çıkar.", metrik: sensorMetrik(0, 2) },
  { makine: 1, baslik: "Kaynak", metin: "Robot, işlenen parçaları MIG kaynağıyla tek gövdede birleştirir.", metrik: sensorMetrik(1, 2) },
  { makine: 2, baslik: "Montaj", metin: "Vakumlu tutucu kapak ve bağlantı parçalarını yerine oturtur.", metrik: sensorMetrik(2, 2) },
  {
    makine: 3,
    baslik: "Kalite",
    metin: "Yapay zekâ her ürünü üç kamerayla tarar, hatalı olanı hattan ayırır.",
    metrik: (oz) => ({ et: "KALİTE ORANI", deger: `%${ondalik(oz.oeeler[3].q * 100, 1)}` }),
  },
  { makine: 4, baslik: "Paketleme", metin: "Onaylanan ürün koliye girer, kapak yapıştırılır ve etiketlenir.", metrik: sensorMetrik(4, 2) },
  {
    makine: 6,
    baslik: "Depo",
    metin: "AGV koliyi rafa taşır, istif vinci RFID'li boş göze yerleştirir.",
    metrik: (oz) => ({ et: "DEPO DOLULUĞU", deger: `%${Math.round(oz.depo * 100)}` }),
  },
];

/** arıza kodu başına yapay zekâ teşhisi: kök neden, öneri ve güven */
export const AI_TESHIS: { neden: string; oneri: string; guven: number }[] = [
  { neden: "Titreşimde 2× devir harmoniği: ön mil rulmanında yağlama kaybı.", oneri: "Mil devrini %30 düşür, rulmanı yağla; 48 saat içinde rulman değişimi planla.", guven: 0.91 },
  { neden: "Tel besleme motor akımı yükseldi: kılavuz hortumda tel birikmesi.", oneri: "Hortumu üfle, kontak memesini değiştir, makara gerginliğini iki kademe azalt.", guven: 0.88 },
  { neden: "Eksen 3 redüktöründe sürtünme artışı; tork son 6 saatte %22 yükseldi.", oneri: "Yük profilini %20 hafiflet, redüktör yağını kontrol et, vardiya sonunda kalibre et.", guven: 0.86 },
  { neden: "LED halka ısındıkça beyaz dengesi kaydı; referans kontrastı %15 düştü.", oneri: "Otomatik kalibrasyonu çalıştır, LED gücünü %70'e indir, son partiyi yeniden tara.", guven: 0.93 },
  { neden: "Sıcak tutkal hattında filtre tıkanması; nozul basıncı 2,1'den 1,3 bara indi.", oneri: "Yedek filtreye geç, nozulu temizle; son 12 koliyi bant dayanımı için ayır.", guven: 0.89 },
  { neden: "Rota 3 üzerinde sabit engel: koridora taşan palet.", oneri: "AGV'yi B rotasına yönlendir, koridoru boşalt ve harita katmanını güncelle.", guven: 0.95 },
  { neden: "Enkoder sinyalinde kesinti: konnektör titreşimle gevşemiş.", oneri: "Vinci referans konumuna al, konnektörü sabitle; çıkışları yedek gözlere yönlendir.", guven: 0.87 },
];

/** arızalı makinede tabandan en çok sapan sensör (canlı değer / taban) */
export function enSapan(oz: Ozet, i: number) {
  const m = MAKINELER[i];
  let k = 0, en = 0;
  m.sensorler.forEach((s, j) => {
    const r = Math.abs(oz.degerler[i][j] / s.taban - 1);
    if (r > en) {
      en = r;
      k = j;
    }
  });
  const s = m.sensorler[k];
  return { ad: s.ad, deger: `${sensorYaz(s, oz.degerler[i][k])} ${s.birim}`, taban: `${sensorYaz(s, s.taban)} ${s.birim}`, oran: oz.degerler[i][k] / s.taban };
}
