/**
 * Akıllı Fabrika dijital ikizi: palet, tesis yerleşimi (dünya birimi ≈ metre), hat istasyonları ve varlık kadrosu.
 *
 * Üretim hattı X ekseni boyunca akar: CNC işleme → kaynak robotu → montaj robotu → görüntü kalite → paketleme →
 * tampon masa → AGV → akıllı depo. Bir varlığın konumu, kamera bakışı, sensörleri, iç bileşenleri ve arıza senaryosu
 * yalnız `MAKINELER` dizisinden okunur; 3D sahne, etiketler ve panel buradan türer.
 */

/** Ana palet + holografik tonlar. Neon yeşil yalnız "çalışıyor", kırmızı yalnız arıza durumunu taşır. */
export const K = {
  zemin0: "#020814",
  zemin1: "#061731",
  lacivert: "#0a2540",
  mavi: "#1b63c9",
  elektrik: "#3b8cff",
  camgobegi: "#5fc8ff",
  buz: "#cfeaff",
  beyaz: "#ffffff",
  /** arayüz vurgusu (seçili, odak, etkin düğme): soğuk; dikkat çekmez, yalnız yön gösterir */
  altin: "#7cc9f0",
  altinAcik: "#bfe6ff",
  /** yalnız uyarı (darboğaz, limit yaklaşımı, UYARI olayı); kırmızı `hata` yalnız arıza */
  uyari: "#ffb020",
  /** fiziksel sıcak ışık (kaynak arkı, güneş, armatür): arayüz rengi değil */
  sicak: "#e79b1a",
  sicakAcik: "#ffc35a",
  neon: "#39ff88",
  hata: "#ff4d5e",
  bekle: "#9fb6d8",
  metin: "#e8f2ff",
  metinOrta: "#a9c4e6",
  /* koyu cam üstünde, arkasında beyaz zemin olsa da >= 4,5:1 */
  metinSoluk: "#8fabcf",
} as const;

export type Durum = "calisiyor" | "bekliyor" | "ariza";

export const DURUM_ETIKET: Record<Durum, string> = {
  calisiyor: "Çalışıyor",
  bekliyor: "Bekliyor",
  ariza: "Arıza",
};

export const DURUM_RENK: Record<Durum, string> = {
  calisiyor: K.neon,
  bekliyor: K.bekle,
  ariza: K.hata,
};

/* ---------------- hat geometrisi ---------------- */

/** konveyörün s=0 noktasının X'i; ürün konumu x = HAT_X0 + s */
export const HAT_X0 = -9.6;
/** bant üst yüzeyi */
export const BANT_Y = 0.78;
/** bandın görünen uçları (CNC çıkışından paketleme içine) */
export const BANT_X: [number, number] = [-9.95, 8.55];
export const URUN = { w: 0.44, h: 0.26, d: 0.44 } as const;
/** iki ürün arasındaki en küçük merkez aralığı */
export const ARALIK = 0.74;
/** CNC'nin yeni parça çıkarma aralığı (sn) */
export const CNC_ARALIK = 2.4;
/** bant hızı (birim/sn), arıza anında güvenli moda düşer */
export const BANT_HIZ = 1.3;
export const GUVENLI_HIZ = 0.45;

export type Istasyon = { makine: number; s: number; sure: number };
/** sırayla: kaynak, montaj, kalite, paketleme (s: hat üzerindeki konum, sure: işlem süresi sn) */
export const ISTASYONLAR: Istasyon[] = [
  { makine: 1, s: 4.0, sure: 1.6 },
  { makine: 2, s: 8.4, sure: 1.9 },
  { makine: 3, s: 12.2, sure: 0.8 },
  { makine: 4, s: 17.5, sure: 1.4 },
];

/** paketleme çıkışındaki tampon masa ve koli yuvaları (3 sıra x 2 kat) */
export const TAMPON = { x: 10.45, z: 0, y: 0.72, kapasite: 6 } as const;
export const KOLI = 0.4;
export const koliYuva = (i: number): [number, number, number] => [TAMPON.x, TAMPON.y + KOLI / 2 + Math.floor(i / 3) * (KOLI + 0.02), TAMPON.z - 0.43 + (i % 3) * 0.43];

/** AGV rotası (kapalı çokgen, XZ). 0: tampon masadan yükleme, 3: depo ağzında boşaltma */
export const AGV_ROTA: [number, number][] = [
  [10.45, 1.35],
  [10.45, 4.55],
  [14.6, 4.55],
  [14.6, 2.75],
  [12.0, 2.75],
  [12.0, 1.35],
];
export const AGV_YUKLE = 0;
export const AGV_BOSALT = 3;
export const AGV_HIZ = 1.8;

/** depo: iki raf sırası (X), 8 göz (Z), 4 kat */
export const DEPO = {
  sira: [13.4, 15.8],
  z0: -5.8,
  goz: 8,
  kat: 4,
  katY: 0.95,
  koridor: 14.6,
} as const;
export const DEPO_YUVA = DEPO.sira.length * DEPO.goz * DEPO.kat;
export const depoYuva = (i: number): [number, number, number] => {
  const sira = Math.floor(i / (DEPO.goz * DEPO.kat));
  const k = i % (DEPO.goz * DEPO.kat);
  const goz = Math.floor(k / DEPO.kat);
  const kat = k % DEPO.kat;
  return [DEPO.sira[sira], 0.16 + kat * DEPO.katY + 0.25, DEPO.z0 + goz];
};

/** tesis zemini: kameranın sığdıracağı alan */
export const TESIS = { x: [-13.4, 17.0] as [number, number], z: [-6.9, 5.2] as [number, number], yukseklik: 4.2 };

/* ---------------- varlıklar ---------------- */

export type Sensor = {
  ad: string;
  birim: string;
  taban: number;
  /** normal salınım genliği */
  oynama: number;
  /** arıza oturduğunda tabanın çarpanı */
  ariza: number;
  ondalik: number;
  /** bu değerin üstü alarm (yoksa alarm yok) */
  limit?: number;
};

export type Makine = {
  kod: string;
  ad: string;
  tur: string;
  /** XZ merkez (AGV için başlangıç, gerçek konum her karede güncellenir) */
  konum: [number, number];
  /** kamera hedefi yüksekliği ve etiket yüksekliği */
  hedefY: number;
  etiketY: number;
  /** odak bakışı: azimut (rad), yükseklik açısı (rad), uzaklık */
  bakis: { az: number; el: number; uzak: number };
  /** sırasıyla: sıcaklık, titreşim, hız, güç */
  sensorler: [Sensor, Sensor, Sensor, Sensor];
  /** kullanılabilirlik, performans, kalite (0-1) */
  oee: [number, number, number];
  /** makine açıldığında iç parçalara bağlanan notlar; nokta makineye göre yerel */
  ic: { ad: string; deger: string; nokta: [number, number, number] }[];
  bakim: { tarih: string; is: string; tur: "Planlı" | "Kestirimci" | "Arıza"; sure: string }[];
  sonrakiBakim: string;
  calismaSaat: number;
  arizaKod: string;
  arizaMetin: string;
};

const s = (ad: string, birim: string, taban: number, oynama: number, ariza: number, ondalik: number, limit?: number): Sensor => ({ ad, birim, taban, oynama, ariza, ondalik, limit });

export const MAKINELER: Makine[] = [
  {
    kod: "CNC-01",
    ad: "5 Eksen İşleme Merkezi",
    tur: "Talaşlı imalat",
    konum: [-11.45, 0],
    hedefY: 1.1,
    etiketY: 2.75,
    bakis: { az: -0.62, el: 0.42, uzak: 7.6 },
    sensorler: [s("Mil sıcaklığı", "°C", 41, 1.4, 1.75, 1, 62), s("Titreşim", "mm/s", 2.1, 0.35, 3.4, 2, 4.5), s("Mil devri", "dev/dk", 12000, 260, 0.35, 0), s("Güç", "kW", 18.4, 1.3, 0.55, 1)],
    oee: [0.94, 0.91, 0.985],
    ic: [
      { ad: "Mil motoru", deger: "15 kW · 12.000 dev/dk", nokta: [0.15, 1.75, -0.05] },
      { ad: "Takım magazini", deger: "24 yuva · T07 aktif", nokta: [-1.0, 1.5, -0.3] },
      { ad: "Soğutma ünitesi", deger: "6,2 bar · 21 °C", nokta: [0.95, 0.9, -0.75] },
    ],
    bakim: [
      { tarih: "14.11.2026", is: "Mil rulmanı yağlama", tur: "Planlı", sure: "45 dk" },
      { tarih: "02.11.2026", is: "Titreşim eğilimi: rulman ön uyarısı", tur: "Kestirimci", sure: "20 dk" },
      { tarih: "19.10.2026", is: "Takım magazini sensörü değişimi", tur: "Arıza", sure: "1 sa 10 dk" },
    ],
    sonrakiBakim: "126 sa",
    calismaSaat: 18432,
    arizaKod: "E-214",
    arizaMetin: "Mil rulmanı aşırı ısındı",
  },
  {
    kod: "ROB-01",
    ad: "Kaynak Robotu",
    tur: "6 eksen MIG kaynak",
    konum: [-5.6, -1.75],
    hedefY: 1.0,
    etiketY: 2.55,
    bakis: { az: -0.42, el: 0.46, uzak: 7.0 },
    sensorler: [s("Eksen sıcaklığı", "°C", 52, 1.6, 1.45, 1, 70), s("Titreşim", "mm/s", 1.4, 0.25, 3.1, 2, 3.5), s("Kaynak hızı", "cm/dk", 42, 2.2, 0.2, 0), s("Güç", "kW", 7.8, 0.9, 0.5, 1)],
    oee: [0.96, 0.93, 0.99],
    ic: [
      { ad: "Eksen 2 servo", deger: "3,2 kW · 61 °C", nokta: [0, 0.75, 0] },
      { ad: "Tel besleme", deger: "1,2 mm · 8,4 m/dk", nokta: [0.6, 0.45, -0.55] },
      { ad: "Kaynak torcu", deger: "220 A · 24 V", nokta: [0, 1.25, 1.55] },
    ],
    bakim: [
      { tarih: "16.11.2026", is: "Torç nozulu temizliği", tur: "Planlı", sure: "15 dk" },
      { tarih: "07.11.2026", is: "Eksen 2 redüktör yağ analizi", tur: "Kestirimci", sure: "30 dk" },
      { tarih: "28.10.2026", is: "Tel besleme makarası değişimi", tur: "Arıza", sure: "40 dk" },
    ],
    sonrakiBakim: "64 sa",
    calismaSaat: 22917,
    arizaKod: "E-731",
    arizaMetin: "Kaynak teli beslemesi tıkandı",
  },
  {
    kod: "ROB-02",
    ad: "Montaj Robotu",
    tur: "6 eksen al-yerleştir",
    konum: [-1.2, 1.75],
    hedefY: 1.0,
    etiketY: 2.55,
    bakis: { az: 0.4, el: 0.5, uzak: 7.0 },
    sensorler: [s("Eksen sıcaklığı", "°C", 38, 1.2, 1.6, 1, 60), s("Titreşim", "mm/s", 0.9, 0.18, 3.8, 2, 2.8), s("Çevrim hızı", "çevrim/dk", 25, 1.1, 0.15, 0), s("Güç", "kW", 4.6, 0.6, 0.5, 1)],
    oee: [0.95, 0.94, 0.992],
    ic: [
      { ad: "Eksen 3 servo", deger: "1,8 kW · tork %64", nokta: [0, 1.55, -0.55] },
      { ad: "Vakum tutucu", deger: "-0,72 bar", nokta: [0, 1.3, -1.6] },
      { ad: "Parça tepsisi", deger: "6 / 24 parça", nokta: [0, 0.85, 1.15] },
    ],
    bakim: [
      { tarih: "13.11.2026", is: "Vakum hattı sızdırmazlık testi", tur: "Planlı", sure: "25 dk" },
      { tarih: "05.11.2026", is: "Eksen 3 tork eğilimi yükseliyor", tur: "Kestirimci", sure: "15 dk" },
      { tarih: "22.10.2026", is: "Kavrama parmağı değişimi", tur: "Planlı", sure: "35 dk" },
    ],
    sonrakiBakim: "88 sa",
    calismaSaat: 15206,
    arizaKod: "E-418",
    arizaMetin: "Eksen 3 aşırı tork",
  },
  {
    kod: "KAL-01",
    ad: "Görüntü Kalite İstasyonu",
    tur: "Yapay zekâ ile görsel muayene",
    konum: [2.6, 0],
    hedefY: 1.05,
    etiketY: 2.7,
    bakis: { az: -0.6, el: 0.4, uzak: 6.2 },
    sensorler: [s("Kamera sıcaklığı", "°C", 34, 0.8, 1.35, 1, 48), s("Titreşim", "mm/s", 0.3, 0.06, 4.2, 2, 1.0), s("Tarama hızı", "kare/sn", 120, 3, 0.25, 0), s("Güç", "kW", 1.2, 0.12, 0.7, 2)],
    oee: [0.98, 0.95, 0.996],
    ic: [
      { ad: "Üst kamera dizisi", deger: "3 x 12 MP · 120 kare/sn", nokta: [0, 1.72, 0] },
      { ad: "LED halka", deger: "6500 K · %80", nokta: [0, 1.62, 0.55] },
      { ad: "Çıkarım birimi", deger: "Hata oranı %0,4", nokta: [0, 2.05, -0.6] },
    ],
    bakim: [
      { tarih: "15.11.2026", is: "Kamera kalibrasyonu", tur: "Planlı", sure: "20 dk" },
      { tarih: "09.11.2026", is: "Model güncellemesi v4.2", tur: "Planlı", sure: "10 dk" },
      { tarih: "30.10.2026", is: "Lens kirlenmesi algılandı", tur: "Kestirimci", sure: "15 dk" },
    ],
    sonrakiBakim: "212 sa",
    calismaSaat: 9874,
    arizaKod: "E-102",
    arizaMetin: "Kamera kalibrasyon sapması",
  },
  {
    kod: "PAK-01",
    ad: "Paketleme Hücresi",
    tur: "Koli açma, yerleştirme, bantlama",
    konum: [7.9, 0],
    hedefY: 1.1,
    etiketY: 2.85,
    bakis: { az: -0.5, el: 0.44, uzak: 7.6 },
    sensorler: [s("Yapıştırıcı sıcaklığı", "°C", 165, 2.2, 1.2, 0, 185), s("Titreşim", "mm/s", 1.8, 0.3, 2.9, 2, 4.0), s("Paketleme hızı", "koli/dk", 25, 1, 0.2, 0), s("Güç", "kW", 11.2, 0.9, 0.6, 1)],
    oee: [0.93, 0.92, 0.994],
    ic: [
      { ad: "Pres pistonu", deger: "4,8 kN · 0,6 sn", nokta: [0, 1.9, 0] },
      { ad: "Koli magazini", deger: "38 boş koli", nokta: [-0.2, 1.0, -0.85] },
      { ad: "Sıcak tutkal ünitesi", deger: "165 °C · 2,1 bar", nokta: [0.7, 1.25, 0.75] },
    ],
    bakim: [
      { tarih: "17.11.2026", is: "Tutkal nozulu değişimi", tur: "Planlı", sure: "30 dk" },
      { tarih: "08.11.2026", is: "Pres basıncı sapması", tur: "Kestirimci", sure: "25 dk" },
      { tarih: "25.10.2026", is: "Koli sıkışması", tur: "Arıza", sure: "50 dk" },
    ],
    sonrakiBakim: "41 sa",
    calismaSaat: 20311,
    arizaKod: "E-560",
    arizaMetin: "Yapıştırıcı basıncı düşük",
  },
  {
    kod: "AGV-01",
    ad: "Otonom Taşıyıcı",
    tur: "Lidar navigasyonlu AGV",
    konum: [10.45, 1.35],
    hedefY: 0.45,
    etiketY: 1.45,
    bakis: { az: -0.35, el: 0.6, uzak: 5.2 },
    sensorler: [s("Batarya sıcaklığı", "°C", 31, 0.9, 1.5, 1, 45), s("Titreşim", "mm/s", 0.7, 0.2, 3.0, 2, 2.0), s("Sürüş hızı", "m/sn", 1.8, 0.08, 0.05, 2), s("Güç", "kW", 2.1, 0.35, 0.3, 2)],
    oee: [0.97, 0.9, 1],
    ic: [
      { ad: "Li-ion batarya", deger: "%78 · 48 V", nokta: [-0.15, 0.3, 0] },
      { ad: "Tahrik motorları", deger: "2 x 750 W", nokta: [0.4, 0.2, 0.32] },
      { ad: "Lidar", deger: "360° · 25 m", nokta: [0.55, 0.62, 0] },
    ],
    bakim: [
      { tarih: "18.11.2026", is: "Batarya hücre dengeleme", tur: "Planlı", sure: "1 sa" },
      { tarih: "10.11.2026", is: "Teker aşınması ölçümü", tur: "Kestirimci", sure: "15 dk" },
      { tarih: "01.11.2026", is: "Lidar lensi temizliği", tur: "Planlı", sure: "10 dk" },
    ],
    sonrakiBakim: "19 sa",
    calismaSaat: 7650,
    arizaKod: "E-905",
    arizaMetin: "Lidar rotada engel algıladı",
  },
  {
    kod: "DEP-01",
    ad: "Akıllı Depo",
    tur: "Otomatik raf ve istif vinci",
    konum: [14.6, -2.3],
    hedefY: 1.9,
    etiketY: 4.65,
    bakis: { az: -0.78, el: 0.42, uzak: 12.5 },
    sensorler: [s("Motor sıcaklığı", "°C", 36, 1, 1.5, 1, 55), s("Titreşim", "mm/s", 0.6, 0.12, 3.6, 2, 2.0), s("Vinç hızı", "m/sn", 2.8, 0.15, 0.1, 1), s("Güç", "kW", 6.4, 0.8, 0.5, 1)],
    oee: [0.99, 0.94, 1],
    ic: [
      { ad: "İstif vinci", deger: "2,8 m/sn · 500 kg", nokta: [0, 2.2, 2.6] },
      { ad: "Raf sensörleri", deger: "64 göz · RFID", nokta: [-1.2, 3.1, -1.0] },
      { ad: "Yürüyüş rayı", deger: "Enkoder ±1 mm", nokta: [0, 0.1, -3.4] },
    ],
    bakim: [
      { tarih: "12.11.2026", is: "Ray hizalama kontrolü", tur: "Planlı", sure: "40 dk" },
      { tarih: "03.11.2026", is: "Vinç motoru akım eğilimi", tur: "Kestirimci", sure: "20 dk" },
      { tarih: "20.10.2026", is: "RFID okuyucu değişimi", tur: "Arıza", sure: "35 dk" },
    ],
    sonrakiBakim: "302 sa",
    calismaSaat: 26480,
    arizaKod: "E-330",
    arizaMetin: "Vinç konum enkoderi hatası",
  },
];

export const N_MAKINE = MAKINELER.length;
export const AGV_I = 5;
export const DEPO_I = 6;

/** tesisin makine dışı sabit yükü (aydınlatma, iklimlendirme, basınçlı hava) */
export const TABAN_YUK_KW = 64;

/* ---------------- yardımcılar ---------------- */

export function rgb01(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgba(hex: string, a: number) {
  const [r, g, b] = rgb01(hex);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
}

const TR = new Intl.NumberFormat("tr-TR");
export const sayi = (n: number) => TR.format(Math.round(n));
// biçimleyiciler önbellekte: toLocaleString her çağrıda yeni Intl nesnesi kurar, göstergeler saniyede onlarca kez çağırıyor
const ONDALIK: Intl.NumberFormat[] = [];
export const ondalik = (n: number, b: number) =>
  (ONDALIK[b] ??= new Intl.NumberFormat("tr-TR", { minimumFractionDigits: b, maximumFractionDigits: b })).format(n);
export const saat = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** sensör değerini birimine uygun biçimler (büyük devirler "12,0 bin" yerine "12.000") */
export const sensorYaz = (sn: Sensor, v: number) => (sn.ondalik ? ondalik(v, sn.ondalik) : sayi(v));

/**
 * Yüzen panellerin ortak cam dili (KPI şeridi, olay akışı, araç paneli, tur kartı): 10 px bulanıklık, koyu yarı saydam
 * zemin. Zemin açık gri salon üstünde de koyu kalır; `CAM_SOLUK` bu zeminde küçük yazı için WCAG AA (≥4,5:1) sağlar.
 */
export const CAM = {
  background: "linear-gradient(160deg, rgba(8,27,52,0.84), rgba(3,11,26,0.88))",
  border: "1px solid rgba(95,200,255,0.2)",
  boxShadow: "0 16px 44px rgba(0,0,0,0.38), inset 0 1px 0 rgba(207,234,255,0.07)",
  backdropFilter: "blur(10px)",
  WebkitBackdropFilter: "blur(10px)",
} as const;
export const CAM_SOLUK = "#8fabcf";
/** cam zemin üstünde okunur kırmızı (K.hata küçük yazıda AA sınırında kalır) */
export const CAM_HATA = "#ff6b7a";

/**
 * Düğme hiyerarşisi: kritik aksiyon dolu (arıza kırmızı, çözüm yeşil), bilgi/gezinme çerçeveli. Kırmızı zemin beyaz
 * yazıyla AA kontrastta kalacak kadar koyu tutulur.
 */
export const AKSIYON_ARIZA = {
  color: "#ffffff",
  background: "linear-gradient(180deg, #e2404f, #c02436)",
  boxShadow: "0 6px 18px rgba(255,77,94,0.32), inset 0 1px 0 rgba(255,255,255,0.18)",
} as const;
export const AKSIYON_COZ = {
  color: "#03140b",
  background: "linear-gradient(180deg, #5dffa0, #2fe27a)",
  boxShadow: "0 6px 18px rgba(57,255,136,0.3), inset 0 1px 0 rgba(255,255,255,0.3)",
} as const;
