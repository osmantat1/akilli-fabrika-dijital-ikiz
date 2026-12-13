"use client";

/**
 * Akıllı Fabrika dijital ikizi: tam ekran canlı tesis maketi. Ortada holografik üretim hattı (`fabrika-3b.ts`),
 * üstte tesis KPI şeridi, her varlığın üstünde canlı durum etiketi (sıcaklık, hız, OEE), sol altta olay akışı, altta
 * arıza simülasyonu denetimi. Varlığa tıklanınca (ya da Tab ile etikete gelip Enter) kamera ona yaklaşır, kabuk açılır,
 * iç bileşenler numaralı işaretlerle görünür ve telemetri paneli açılır (masaüstünde sağda, 768 px altında alttan
 * çekmece). Sahne sürüklenerek döndürülür, tekerlekle yaklaşılır; Esc veya boş alana tıklama geri uzaklaştırır,
 * panel açıkken ←/→ diğer varlığa geçer.
 *
 * Simülasyon (`fabrika-sim.ts`) çizimden bağımsızdır: döngü her karede `sim.adim` + `motor.ciz` çağırır, arayüz
 * saniyede dört kez `sim.ozet()` alır. Etiketler her karede izdüşen konuma `transform` ile taşınır ve üst üste
 * binenler bağlantı çizgisi uzatılarak yukarı istiflenir; React her karede yeniden çizilmez. Döngü ekran dışında ve
 * gizli sekmede durur. DPR en fazla 2 (dar ekranda 1,5); ilk saniyelerde kare hızı düşükse 1'e iner. Dar ekranda ve
 * az çekirdekli cihazda sahne hafif kurulur (daha az parçacık ve segment, GTAO ve toz yok); ölçülen kare hızı düşükse
 * GTAO ve toz sonradan da kapanır. KPI şeridindeki anahtar gündüz/gece arasında geçer (sahne ~1 sn'de, arka plan
 * karartması aynı sürede).
 *
 * Açılış turu: ilk ziyarette sahne hazır olunca kamera ürünün yolunu (CNC → kaynak → montaj → kalite → paket → depo)
 * rayla gezer, her durakta başlık kartı çıkar; sürükleme, tıklama ya da herhangi bir tuş turu keser, kontrol
 * kullanıcıya geçer; istasyon bilgi kartındaki oklar, noktalar ya da ←/→ turu elle kontrole alır (otomatik ilerleme durur,
 * kamera seçilen durağa gider). KPI şeridindeki "Turu izle" yeniden başlatır. Arıza anlatısı: arıza başlayınca kamera makineye
 * yaklaşır, kart simülasyonun arıza olaylarını dört adımda (algılandı, etki, yapay zekâ önerisi, çözüldü) izler;
 * çözülünce kamera genel görünüme döner.
 *
 * Sahne araçları (sağ kenarda ince ikon rayı, varsayılan kapalı): zemin ısı/verim haritası, son 24 saatin zaman
 * çizelgesi (geri sar, 1x/10x/60x oynat, CANLI), senaryo paneli (bant hızı, ROB-02 ikinci robot, vardiya; sonuçlar
 * ayrı bir simülasyonda ölçülür ve canlı hatta da uygulanır) ve isteğe bağlı prosedürel tesis sesi.
 * Etiket ayrıntı kademesi (LOD): kamera derinliğine göre uzakta yalnız durum noktası (arızada kırmızı + uyarı ikonu),
 * ortada kod + durum, yakında tam veri; kademe sınırlarında histerezis var, geçiş kısa opaklık/ölçek animasyonuyla.
 * Bir makineye odaklanınca (panel, tur durağı, arıza yakınlaşması) başlık yerine "Akıllı Fabrika › Hat-3 › KOD" izi çıkar.
 * Soru kutusu (araç rayı ya da Ctrl+K): Türkçe soru niyete eşlenir, kamera ilgili makineye gider, canlı veriyle kısa cevap
 * kartı çıkar; gerekirse ısı katmanı ya da zaman çizelgesi açılır. Kutu kapanınca kamera ve geçmiş canlıya döner.
 * `prefers-reduced-motion`: animasyon döngüsü kurulmaz, sahne yalnız etkileşimde tek kare çizilir, kamera geçişi anlıktır,
 * tur kendiliğinden başlamaz ve düğmeyle durak durak ilerler; simülasyon verisi (sayılar, grafikler) arka planda akmaya
 * devam eder.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motorKur, type Cerceve, type Motor } from "./fabrika-3b";
import { TUR } from "./fabrika-anlati";
import { ARIZA_KART_W, ArizaKarti, TurKarti } from "./FabrikaAnlati";
import { FabrikaSim, type Ozet } from "./fabrika-sim";
import { AKSIYON_ARIZA, AKSIYON_COZ, CAM, CAM_HATA, DEPO_I, DURUM_ETIKET, DURUM_RENK, K, MAKINELER, N_MAKINE, rgba, saat, sayi, sensorYaz } from "./fabrika-veri";
import { KpiSerit, OlayAkisi } from "./FabrikaHud";
import { AracPaneli, AracRayi, IsiLejant, IsiSecim, SenaryoPaneli, ZamanSeridi, dkZaman, type Arac } from "./FabrikaAraclar";
import type { IsiMod } from "./fabrika-3b";
import { PARAM0, type SimParam } from "./fabrika-sim";
import { GECMIS_DK, type Gecmis, type GecmisAriza, type SenaryoSonuc, gecmisKare, gecmisUret, senaryoOlc } from "./fabrika-senaryo";
import { FabrikaSes } from "./fabrika-ses";
import FabrikaPaneli from "./FabrikaPaneli";
import { SoruKutusu, type SoruCevap } from "./FabrikaSoru";
import { soruAnla } from "./fabrika-soru";
import { GUN_SN, gunDurumu, saatSar } from "./fabrika-gun";
import type { HavaMod } from "./fabrika-hava";
import { GokKatmanlari, GunDongusuKart, SAAT_STIL, TonKatmani, gokyuzuYaz } from "./FabrikaGunDongusu";

const Q_AZALT = "(prefers-reduced-motion: reduce)";
const Q_DAR = "(max-width: 767px)";
const PANEL_W = 420;
const TUR_ANAHTAR = "fabrika-tur";
/** anlatı kartları en az bu kadar ekranda kalır (sim adımları daha hızlı ilerleyebilir) */
const ADIM_MS = 2400;
const COZULDU_MS = 4000;

const paramAnahtar = (p: SimParam) => `${p.bant}|${p.rob2 ? 1 : 0}|${p.vardiya}`;

/** istasyon kartı masaüstünde sağ altta, dar ekranda altta: makine kartın solunda/üstünde kalsın */
const turCerceve = (w: number, h: number, dar: boolean): Cerceve => (dar ? { ox: 0, oy: h * 0.05, uzak: 1.3 } : { ox: Math.min(w * 0.08, 140), oy: h * 0.04, uzak: 1.3 });

/** etiket kademeleri: kamera derinliği (m) eşikleri, [giriş, çıkış] histerezis çiftleri */
const LOD_YAKIN: [number, number] = [18, 21];
const LOD_UZAK: [number, number] = [50, 46];
/**
 * arıza kartı masaüstünde sağda, dar ekranda altta; kamera geri çekilir ve hattaki istasyonlarda bakış hedefi akış
 * yönünün tersine kayar: önde biriken ürün kuyruğu da kadraja girsin
 */
const arizaCerceve = (w: number, h: number, dar: boolean, i: number): Cerceve => {
  const dx = i >= 1 && i <= 4 ? -1.2 : 0;
  return dar ? { ox: 0, oy: h * 0.12, uzak: 1.5, dx } : { ox: (ARIZA_KART_W + 24) / 2, oy: h * 0.02, uzak: 1.6, dx };
};

function turGoruldu() {
  try {
    return window.localStorage.getItem(TUR_ANAHTAR) === "1";
  } catch {
    return true;
  }
}

function medyaAbone(q: string) {
  return (cb: () => void) => {
    const m = window.matchMedia(q);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  };
}
const aboneAzalt = medyaAbone(Q_AZALT);
const aboneDar = medyaAbone(Q_DAR);

const STIL = `
@keyframes fabrika-nabiz{0%,100%{opacity:1}50%{opacity:.35}}
.fabrika-nabiz{animation:fabrika-nabiz 1.6s ease-in-out infinite}
@keyframes fabrika-alarm{0%,100%{box-shadow:0 0 0 0 rgba(255,77,94,.55)}50%{box-shadow:0 0 0 6px rgba(255,77,94,0)}}
.fabrika-alarm{animation:fabrika-alarm 1.2s ease-out infinite}
@keyframes fabrika-tara{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
.fabrika-tara{animation:fabrika-tara 2.4s linear infinite}
@keyframes fabrika-kart-gir{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
.fabrika-kart-gir{animation:fabrika-kart-gir .45s cubic-bezier(.2,.8,.2,1)}
.fab-et[data-lod="0"] .fab-et-kod,.fab-et[data-lod="0"] .fab-et-alt,.fab-et[data-lod="1"] .fab-et-alt{display:none}
.fab-et-uyari{display:none}
.fab-et[data-lod="0"] .fab-et-uyari{display:block}
.fab-et[data-lod="0"] .fab-et-kutu{padding:4px 5px}
@keyframes fabrika-olay-yeni{0%{background:rgba(94,224,255,.16)}100%{background:transparent}}
.fabrika-olay-yeni{animation:fabrika-olay-yeni 1.6s ease-out;border-radius:6px}
@media (prefers-reduced-motion: reduce){.fabrika-nabiz,.fabrika-alarm,.fabrika-tara,.fabrika-kart-gir,.fabrika-olay-yeni{animation:none}}
`;

type Kutu = [number, number, number, number];
const kesisir = (p: Kutu, q: Kutu) => p[0] < q[2] && p[2] > q[0] && p[1] < q[3] && p[3] > q[1];
const SAP = 12;

export default function AkilliFabrika() {
  const kok = useRef<HTMLDivElement | null>(null);
  const sahneKap = useRef<HTMLDivElement | null>(null);
  const motor = useRef<Motor | null>(null);
  const sim = useRef<FabrikaSim | null>(null);
  const etiketler = useRef<(HTMLButtonElement | null)[]>([]);
  const kutular = useRef<(HTMLSpanElement | null)[]>([]);
  const icler = useRef<(HTMLDivElement | null)[]>([]);
  const icYazi = useRef<(HTMLSpanElement | null)[]>([]);
  const hudKap = useRef<HTMLDivElement | null>(null);
  const altKap = useRef<HTMLDivElement | null>(null);
  const baslik = useRef<HTMLHeadingElement | null>(null);
  const seciliRef = useRef<number | null>(null);
  const sonSecili = useRef<number | null>(null);
  const uzerRef = useRef<number | null>(null);
  const olcuAl = useRef<() => void>(() => {});
  const konumla = useRef<() => void>(() => {});
  const yenile = useRef<() => void>(() => {});

  const azalt = useSyncExternalStore(aboneAzalt, () => window.matchMedia(Q_AZALT).matches, () => false);
  const dar = useSyncExternalStore(aboneDar, () => window.matchMedia(Q_DAR).matches, () => false);
  const [pay, setPay] = useState(88);
  const [secili, setSecili] = useState<number | null>(null);
  const [gosterilen, setGosterilen] = useState<number | null>(null);
  const [hedef, setHedef] = useState(2);
  const [oz, setOz] = useState<Ozet | null>(null);
  const [zaman, setZaman] = useState<string | null>(null);
  const [glYok, setGlYok] = useState(false);
  /** gerçekçi modeller yüklenip derlenene kadar yüzde (0-100); null: yükleme ekranı yok */
  const [yukleme, setYukleme] = useState<number | null>(0);
  /** fiziksel / dijital ikiz perdesi: tuvalin solundan oran; null kapalı */
  const [perde, setPerde] = useState<number | null>(null);
  const perdeRef = useRef<number | null>(null);
  /** görünüm katmanları: IoT veri akışı ve maket (tilt-shift) */
  const [veriAcik, setVeriAcik] = useState(false);
  const [maketAcik, setMaketAcik] = useState(false);
  const katmanRef = useRef({ veri: false, maket: false });
  useEffect(() => {
    katmanRef.current = { veri: veriAcik, maket: maketAcik };
    motor.current?.veriAkisi(veriAcik);
    motor.current?.maket(maketAcik);
  }, [veriAcik, maketAcik]);
  useEffect(() => {
    perdeRef.current = perde;
    motor.current?.perde(perde);
  }, [perde]);
  const [gece, setGece] = useState(false);
  const geceRef = useRef(false);
  /*
   * gün döngüsü: aktifken saat güneş/ay yönünü, ışığı ve gökyüzünü sürer (oynatılırken GUN_SN'de bir tur). KPI
   * şeridindeki gündüz/gece anahtarı döngüyü durdurup el ile seçime geçer; oynat düğmesi döngüyü geri açar.
   */
  const gunRef = useRef<{ aktif: boolean; oyna: boolean; saat: number; hava: HavaMod }>({ aktif: true, oyna: true, saat: 9.5, hava: "acik" });
  const [gunAktif, setGunAktif] = useState(true);
  const [gunOyna, setGunOyna] = useState(true);
  const [gunSaat, setGunSaat] = useState(9.5);
  const [hava, setHava] = useState<HavaMod>("acik");
  const [tur, setTur] = useState<{ durak: number; varildi: boolean; elle?: boolean } | null>(null);
  /** tur elle kontrolde: döngü motorun tur durumunu artık karta yansıtmaz */
  const turElleRef = useRef(false);
  const turYonRef = useRef<(yon: 1 | -1) => void>(() => {});
  const [anlati, setAnlati] = useState<{ i: number; adim: number } | null>(null);
  const anlatiRef = useRef<{ i: number; adim: number; t: number } | null>(null);
  const darRef = useRef(false);
  const [arac, setArac] = useState<Arac | null>(null);
  const [isiMod, setIsiMod] = useState<IsiMod | null>(null);
  const isiRef = useRef<IsiMod | null>(null);
  const halkaRef = useRef(false);
  const [ses, setSes] = useState(false);
  const sesRef = useRef<FabrikaSes | null>(null);
  const [param, setParam] = useState<SimParam>(PARAM0);
  const [olcum, setOlcum] = useState<Record<string, SenaryoSonuc>>({});
  const gecmisRef = useRef<Gecmis | null>(null);
  const [gecmisBilgi, setGecmisBilgi] = useState<{ arizalar: GecmisAriza[]; bitis: number }>({ arizalar: [], bitis: 0 });
  const [gecmisDk, setGecmisDk] = useState<number | null>(null);
  const gecmisDkRef = useRef<number | null>(null);
  const [oynat, setOynat] = useState(0);
  const oynatRef = useRef(0);
  const [soruCevap, setSoruCevap] = useState<SoruCevap | null>(null);
  const [soruOdak, setSoruOdak] = useState<number | null>(null);

  const ac = useCallback((i: number) => {
    sonSecili.current = i;
    seciliRef.current = i;
    setSecili(i);
    setGosterilen(i);
    setHedef(i);
    yenile.current();
  }, []);

  const kapat = useCallback(() => {
    const geri = sonSecili.current;
    const icerde = document.activeElement?.closest("[data-fabrika-panel]");
    setSecili(null);
    if (icerde && geri !== null) etiketler.current[geri]?.focus({ preventScroll: true });
  }, []);

  const gez = useCallback(
    (yon: 1 | -1) => {
      const s = sonSecili.current ?? 0;
      ac((s + yon + N_MAKINE) % N_MAKINE);
    },
    [ac],
  );

  /* katalog kabuğunun üst/alt payı: sahne viewport'u kaydırmadan doldursun */
  useEffect(() => {
    const el = kok.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    const olc = () => {
      const cs = getComputedStyle(main);
      setPay(parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom));
    };
    olc();
    const ro = new ResizeObserver(olc);
    ro.observe(main);
    return () => ro.disconnect();
  }, []);

  /* simülasyon: açılışta boş hat görünmesin diye birkaç dakika sessizce çalıştırılır */
  useEffect(() => {
    if (sim.current) return;
    const s = new FabrikaSim();
    s.isit(150);
    sim.current = s;
  }, []);

  /* arayüz verisi: saniyede dört kez özet; hareket azaltıldığında simülasyon da burada ilerler */
  useEffect(() => {
    /*
     * arıza anlatısı simülasyonun arıza adımını izler; her kart en az ADIM_MS ekranda kalır. Kamera yalnız panel kapalıyken
     * makineye döner, çözülünce (ya da kullanıcı sahneyi devraldıysa zararsızca) bırakılır
     */
    const anlatiIzle = (ariza: number, simAdim: number) => {
      const a = anlatiRef.current;
      const simdi = performance.now();
      const m = motor.current;
      const kap = sahneKap.current;
      const tekKare = () => {
        if (!azalt || !m) return;
        m.ciz(0);
        konumla.current();
      };
      let y = a;
      if (ariza >= 0 && (!a || a.i !== ariza || a.adim === 3)) {
        y = { i: ariza, adim: 0, t: simdi };
        if (m && kap && seciliRef.current === null) {
          m.bak(ariza, arizaCerceve(kap.clientWidth, kap.clientHeight, darRef.current, ariza));
          tekKare();
        }
      } else if (ariza < 0 && a && a.adim < 3) {
        y = { ...a, adim: 3, t: simdi };
        if (m && seciliRef.current === null) {
          m.serbest();
          tekKare();
        }
      } else if (a && a.adim < 3) {
        if (Math.min(simAdim, 2) > a.adim && simdi - a.t > ADIM_MS) y = { ...a, adim: a.adim + 1, t: simdi };
      } else if (a && simdi - a.t > COZULDU_MS) y = null;
      if (y !== a) {
        anlatiRef.current = y;
        setAnlati(y && { i: y.i, adim: y.adim });
      }
    };
    yenile.current = () => {
      const s = sim.current;
      if (!s) return;
      const o = s.ozet(seciliRef.current);
      setOz(o);
      setZaman(saat(new Date()));
      // geçmiş oynatılırken anlatı donar: geçmişteki arızalar canlı arıza değildir
      if (!o.gecmis) anlatiIzle(o.ariza, o.arizaAdim);
    };
    const tik = () => {
      const s = sim.current;
      if (!s) return;
      if (azalt && !document.hidden) for (let k = 0; k < 8; k++) s.adim(1 / 32);
      // zaman çizelgesi oynatılıyor: dakika imleci hız çarpanıyla ilerler, şimdiye ulaşınca canlıya döner
      const g = gecmisRef.current, dk = gecmisDkRef.current;
      if (g && dk !== null && oynatRef.current > 0) {
        const y = dk + (oynatRef.current * 0.25) / 60;
        if (y >= GECMIS_DK - 1) {
          s.gecmisAyarla(null);
          gecmisDkRef.current = null;
          oynatRef.current = 0;
          setGecmisDk(null);
          setOynat(0);
        } else {
          gecmisDkRef.current = y;
          s.gecmisAyarla(gecmisKare(g, y));
          setGecmisDk(y);
        }
      }
      const m = motor.current;
      if (sesRef.current && m) {
        const k = s.ist[0];
        sesRef.current.guncelle({ kulak: m.kulak(), hiz: s.hiz, kaynak: k.urun >= 0 && k.ilerleme < 1 && s.ariza !== 1, ariza: s.ariza });
      }
      // arayüz saniyede iki kez yenilenir (oynatma sürerken dört): her yenileme tüm göstergeleri yeniden çizer ve
      // ana iş parçacığında kare süresinden pay alır
      if ((sayac++ & 1) === 0 || oynatRef.current > 0) yenile.current();
    };
    let sayac = 0;
    tik();
    const id = window.setInterval(tik, 250);
    return () => window.clearInterval(id);
  }, [azalt]);

  /* motor + döngü */
  useEffect(() => {
    const kap = sahneKap.current;
    const s = sim.current;
    if (!kap || !s) return;
    const zayif = (navigator.hardwareConcurrency || 8) <= 4;
    const hafif = dar || zayif;
    // gerçekçi salon ve makineler (GLB) varsayılan; zayıf cihazda ve WebGL yoksa holografik/2D yedek kalır
    const m = motorKur(kap, s, { hafif, azalt, gercek: !zayif });
    motor.current = m;
    if (geceRef.current) m.gece(true);
    {
      const g = gunRef.current;
      m.saat(g.aktif ? g.saat : null);
      m.hava(g.hava);
      gokyuzuYaz(kok.current, g.aktif ? g.saat : null, g.hava);
    }
    m.isi(isiRef.current);
    m.perde(perdeRef.current);
    m.veriAkisi(katmanRef.current.veri);
    m.maket(katmanRef.current.maket);
    m.darbogazGoster(halkaRef.current);
    let yukMo: MutationObserver | null = null;
    {
      // yükleme ekranı motorun tuvalindeki ilerlemeyi izler; gerçekçi mod yoksa (zayıf cihaz, WebGL yok) hemen kalkar
      const tv = kap.querySelector("canvas");
      const oku = () => {
        const y = tv?.dataset.yukleme;
        setYukleme(y === undefined ? null : Number(y));
      };
      oku();
      if (tv) {
        yukMo = new MutationObserver(oku);
        yukMo.observe(tv, { attributes: true, attributeFilter: ["data-yukleme"] });
      }
    }
    if (!m.webgl) {
      // WebGL bağlamı açılamadı: aynı kamerayla 2D tel kafes plan çiziliyor, kullanıcıya küçük bir not gösterilir
      setGlYok(true);
    }

    let W = kap.clientWidth, H = kap.clientHeight;
    const ew = new Float32Array(N_MAKINE), eh = new Float32Array(N_MAKINE);
    const engel: Kutu[] = [];
    let ustSinir = 4;
    const iw = new Float32Array(3), ih = new Float32Array(3);
    olcuAl.current = () => {
      const kr = kap.getBoundingClientRect();
      for (let i = 0; i < N_MAKINE; i++) {
        const k = kutular.current[i];
        ew[i] = k?.offsetWidth ?? 0;
        eh[i] = k?.offsetHeight ?? 0;
      }
      for (let k = 0; k < 3; k++) {
        iw[k] = icYazi.current[k]?.offsetWidth ?? 0;
        ih[k] = icYazi.current[k]?.offsetHeight ?? 0;
      }
      engel.length = 0;
      const hud = hudKap.current?.getBoundingClientRect();
      const alt = altKap.current?.getBoundingClientRect();
      const ust = hud ? hud.bottom - kr.top : 0;
      // etiket KPI şeridinin üstüne de çıkmasın: dar ekranda orada katalog kabuğunun düğmeleri var
      ustSinir = Math.max(4, ust + 4);
      const altPay = alt && alt.height > 0 ? kr.bottom - alt.top : 0;
      if (hud) engel.push([hud.left - kr.left, hud.top - kr.top, hud.right - kr.left, hud.bottom - kr.top + 4]);
      // tur ve arıza kartları da etiketlere engel: altında kalan etiket gizlenir
      kap.parentElement?.querySelectorAll<HTMLElement>("[data-engel]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0) engel.push([r.left - kr.left, r.top - kr.top, r.right - kr.left, r.bottom - kr.top]);
      });
      m.alan(ust + 6, altPay + 6, window.matchMedia(Q_DAR).matches ? 0 : Math.min(PANEL_W, kr.width * 0.4) + 24);
    };

    const sira = Array.from({ length: N_MAKINE }, (_, i) => i);
    const lod = new Int8Array(N_MAKINE).fill(-1);
    const yerlesen: Kutu[] = [];
    const icKutu: Kutu[] = [];
    // etiket stilleri her karede hesaplanır; yalnız değişen değer yazılır (`--sap` değişimi yerleşim ve boyama ister)
    const stilOnbellek = new WeakMap<HTMLElement, Record<string, string>>();
    const stil = (el: HTMLElement, k: string, v: string) => {
      let s = stilOnbellek.get(el);
      if (!s) stilOnbellek.set(el, (s = {}));
      if (s[k] === v) return;
      s[k] = v;
      el.style.setProperty(k, v);
    };
    konumla.current = () => {
      const e = m.ekran;
      const sec = seciliRef.current;
      sira.sort((a, b) => e[a * 4 + 3] - e[b * 4 + 3]);
      yerlesen.length = 0;
      for (const i of sira) {
        const el = etiketler.current[i];
        if (!el) continue;
        const x = e[i * 4], y = e[i * 4 + 1];
        const gor = e[i * 4 + 2] > 0 && sec !== i && x > 0 && x < W && y > 0 && y < H;
        if (!gor) {
          stil(el, "visibility", "hidden");
          continue;
        }
        // ayrıntı kademesi: 0 uzak (nokta), 1 orta (kod + durum), 2 yakın (tam veri); sınırda histerezis
        // dikey ekranda kamera aynı kadraj için daha uzakta durur (motor 1,45 kat uzaklaştırır)
        const z = e[i * 4 + 3] / (H > W ? 1.45 : 1);
        const once = lod[i];
        let yeni: number;
        if (once < 0) yeni = z < LOD_YAKIN[0] ? 2 : z > LOD_UZAK[0] ? 0 : 1;
        else if (once === 2) yeni = z > LOD_YAKIN[1] ? (z > LOD_UZAK[0] ? 0 : 1) : 2;
        else if (once === 0) yeni = z < LOD_UZAK[1] ? (z < LOD_YAKIN[0] ? 2 : 1) : 0;
        else yeni = z < LOD_YAKIN[0] ? 2 : z > LOD_UZAK[0] ? 0 : 1;
        if (yeni !== once) {
          lod[i] = yeni;
          el.dataset.lod = String(yeni);
          const kt = kutular.current[i];
          if (kt) {
            ew[i] = kt.offsetWidth;
            eh[i] = kt.offsetHeight;
            if (once >= 0 && !azalt) kt.animate([{ opacity: 0.2, scale: "0.86" }, { opacity: 1, scale: "1" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
          }
        }
        const w = ew[i], h = eh[i];
        const k: Kutu = [x - w / 2 - 3, y - SAP - h - 3, x + w / 2 + 3, y - SAP];
        // önceki (yakındaki) etiketlerle çakışırsa yukarı it, bağlantı çizgisi uzar
        for (let deneme = 0; deneme < 8; deneme++) {
          const c = yerlesen.find((q) => kesisir(k, q)) ?? engel.find((q) => kesisir(k, q));
          if (!c) break;
          const d = k[3] - c[1] + 2;
          k[1] -= d;
          k[3] -= d;
        }
        // itilen etiket sabit arayüzün altına girdiyse ya da hâlâ başka etiketle çakışıyorsa gösterme
        if (k[1] < ustSinir || engel.some((q) => kesisir(k, q)) || yerlesen.some((q) => kesisir(k, q))) {
          stil(el, "visibility", "hidden");
          continue;
        }
        yerlesen.push(k);
        const sap = y - k[3];
        stil(el, "visibility", "visible");
        stil(el, "transform", `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`);
        stil(el, "--sap", `${sap.toFixed(1)}px`);
        stil(el, "opacity", sec !== null ? "0.38" : "1");
        stil(el, "z-index", String(sec === null && uzerRef.current === i ? 30 : 20 - sira.indexOf(i)));
      }
      /*
       * iç bileşen işaretleri: yazı sağ, sol, üst, alt adaylarından ilk uygun olana konur; uygun aday diğer işaretlerin
       * rozetleriyle ve daha önce yerleşen yazılarla kesişmemeli, sahne içinde kalmalı ve sabit arayüze binmemelidir
       */
      const b = N_MAKINE * 4;
      icKutu.length = 0;
      for (let k = 0; k < 3; k++) {
        const g = sec === null ? 0 : e[b + k * 3 + 2];
        if (g > 0.01) {
          const x = e[b + k * 3], y = e[b + k * 3 + 1];
          icKutu.push([x - 12, y - 12, x + 12, y + 12]);
        }
      }
      for (let k = 0; k < 3; k++) {
        const el = icler.current[k];
        if (!el) continue;
        const g = sec === null ? 0 : e[b + k * 3 + 2];
        const x = e[b + k * 3], y = e[b + k * 3 + 1];
        stil(el, "opacity", g.toFixed(2));
        stil(el, "visibility", g > 0.01 ? "visible" : "hidden");
        stil(el, "transform", `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`);
        const yz = icYazi.current[k];
        if (!yz || g <= 0.01 || !iw[k]) continue;
        const w = iw[k], h = ih[k];
        const adaylar: [number, number][] = [
          [16, -h / 2],
          [-16 - w, -h / 2],
          [-w / 2, -16 - h],
          [-w / 2, 16],
        ];
        let secilen = adaylar[0];
        for (const a of adaylar) {
          const q: Kutu = [x + a[0] - 3, y + a[1] - 3, x + a[0] + w + 3, y + a[1] + h + 3];
          if (q[0] < 4 || q[1] < 4 || q[2] > W - 4 || q[3] > H - 4) continue;
          if (engel.some((z) => kesisir(q, z))) continue;
          if (icKutu.some((z) => kesisir(q, z))) continue;
          secilen = a;
          break;
        }
        icKutu.push([x + secilen[0] - 3, y + secilen[1] - 3, x + secilen[0] + w + 3, y + secilen[1] + h + 3]);
        yz.style.transform = `translate(${secilen[0].toFixed(1)}px,${secilen[1].toFixed(1)}px)`;
      }
    };

    let dpr = Math.min(window.devicePixelRatio || 1, hafif ? 1.5 : 2);
    const boyutla = () => {
      const w = kap.clientWidth, h = kap.clientHeight;
      if (w < 2 || h < 2) return;
      W = w;
      H = h;
      olcuAl.current();
      m.boyut(w, h, Math.min(dpr, 3000 / w));
      konumla.current();
    };
    boyutla();
    document.fonts?.ready.then(() => {
      if (motor.current !== m) return;
      olcuAl.current();
      if (azalt) {
        m.ciz(0);
        konumla.current();
      }
    });
    const ro = new ResizeObserver(boyutla);
    ro.observe(kap);
    if (seciliRef.current !== null) m.odakla(seciliRef.current, true, window.matchMedia(Q_DAR).matches ? "alt" : "yan");

    /* etkileşim: sürükle = döndür, tıkla = seç, tekerlek = yaklaş */
    let basili: { id: number; x: number; y: number; px: number; py: number; surukle: boolean } | null = null;
    const yerel = (ev: PointerEvent | WheelEvent) => {
      const r = kap.getBoundingClientRect();
      return [ev.clientX - r.left, ev.clientY - r.top] as const;
    };
    const tekKare = () => {
      if (!azalt) return;
      m.ciz(0);
      konumla.current();
    };
    const asagi = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      basili = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, px: ev.clientX, py: ev.clientY, surukle: false };
    };
    const hareket = (ev: PointerEvent) => {
      if (basili && basili.id === ev.pointerId) {
        if (!basili.surukle && Math.hypot(ev.clientX - basili.x, ev.clientY - basili.y) > 5) {
          basili.surukle = true;
          kap.setPointerCapture(ev.pointerId);
          kap.style.cursor = "grabbing";
          // sahneyi sürükleyen kullanıcı rehberli kameradan (tur, arıza bakışı) kontrolü alır
          m.serbest();
        }
        if (basili.surukle) {
          m.surukle(ev.clientX - basili.px, ev.clientY - basili.py);
          tekKare();
        }
        basili.px = ev.clientX;
        basili.py = ev.clientY;
        return;
      }
      if (ev.pointerType !== "mouse") return;
      const [x, y] = yerel(ev);
      const i = m.sec(x, y);
      if (i !== uzerRef.current) {
        uzerRef.current = i;
        m.uzerinde(i);
        tekKare();
      }
      kap.style.cursor = i !== null ? "pointer" : "grab";
    };
    const yukari = (ev: PointerEvent) => {
      if (!basili || basili.id !== ev.pointerId) return;
      const surukledi = basili.surukle;
      basili = null;
      if (kap.hasPointerCapture(ev.pointerId)) kap.releasePointerCapture(ev.pointerId);
      kap.style.cursor = "grab";
      if (surukledi) return;
      const [x, y] = yerel(ev);
      const i = m.sec(x, y);
      if (i !== null) ac(i);
      else if (seciliRef.current !== null) kapat();
    };
    const iptal = () => {
      basili = null;
    };
    const ayril = () => {
      if (uzerRef.current === null) return;
      uzerRef.current = null;
      m.uzerinde(null);
      tekKare();
    };
    const teker = (ev: WheelEvent) => {
      ev.preventDefault();
      m.serbest();
      m.yakinlas(ev.deltaY > 0 ? 1.08 : 1 / 1.08);
      tekKare();
    };
    kap.addEventListener("pointerdown", asagi);
    kap.addEventListener("pointermove", hareket);
    kap.addEventListener("pointerup", yukari);
    kap.addEventListener("pointercancel", iptal);
    kap.addEventListener("pointerleave", ayril);
    kap.addEventListener("wheel", teker, { passive: false });

    let gorunur = true;
    const io = new IntersectionObserver(([x]) => (gorunur = x.isIntersecting), { threshold: 0.02 });
    io.observe(kap);

    // açılış turu: ilk ziyarette, sahne (gerçekçi görünüm ya da en geç 9 sn) hazır olduktan kısa süre sonra kendiliğinden
    let oto = !azalt && m.webgl && !turGoruldu();
    let hazirT = 0;
    let turAnahtar = -1;
    let raf = 0;
    let son = performance.now();
    let bas = son;
    const bas0 = son;
    const sureler: number[] = [];
    let olculdu = false;
    // gerçekçi modeller yüklenince (holografikten geçiş) ölçüm bir kez daha yapılır: yük o zaman artar
    let gercekOlcum = false;
    const tuval = kap.querySelector("canvas");
    let gunYazT = 0;
    const dongu = (now: number) => {
      raf = requestAnimationFrame(dongu);
      if (document.hidden || !gorunur) {
        son = now;
        return;
      }
      const ara = now - son;
      const dt = Math.min(ara / 1000, 0.05);
      son = now;
      s.adim(dt);
      const gd = gunRef.current;
      if (gd.aktif) {
        if (gd.oyna) gd.saat = saatSar(gd.saat + (dt * 24) / GUN_SN);
        m.saat(gd.saat);
        gokyuzuYaz(kok.current, gd.saat, gd.hava);
        // React tarafı (saat göstergesi, gündüz/gece anahtarı) ~4 Hz
        if (now - gunYazT > 250) {
          gunYazT = now;
          setGunSaat(gd.saat);
          const gc = gunDurumu(gd.saat).gece > 0.5;
          if (gc !== geceRef.current) {
            geceRef.current = gc;
            setGece(gc);
          }
        }
      }
      m.ciz(dt);
      konumla.current();
      if (oto) {
        if (!hazirT && (zayif || tuval?.dataset.gorunum === "gercek" || now - bas0 > 9000)) hazirT = now;
        if (hazirT && now - hazirT > 900 && !m.dronSuruyor()) {
          oto = false;
          if (seciliRef.current === null && anlatiRef.current === null) {
            m.turBaslat(
              TUR.map((d) => d.makine),
              turCerceve(W, H, dar),
            );
            try {
              window.localStorage.setItem(TUR_ANAHTAR, "1");
            } catch {}
          }
        }
      }
      const td = m.tur;
      const anahtar = td.aktif ? td.durak * 2 + (td.varildi ? 1 : 0) : -1;
      if (!turElleRef.current && anahtar !== turAnahtar) {
        turAnahtar = anahtar;
        setTur(td.aktif ? { durak: td.durak, varildi: td.varildi } : null);
      }
      // 2,5-5 sn arası kare süreleri toplanır; zayıf GPU'da GTAO/toz kapanır, tampon çözünürlüğü düşer. Geç başlanır ve
      // ortanca kullanılır: geçişten hemen sonraki gölgelendirici derlemesi ve doku yüklemesi güçlü GPU'yu düşürmesin
      if (!gercekOlcum && tuval?.dataset.gorunum === "gercek") {
        gercekOlcum = true;
        olculdu = false;
        sureler.length = 0;
        bas = now;
      }
      const gecen = now - bas;
      // saniyeyi aşan kare kararlı hız değil takılmadır (derleme, doku yükleme): pencere ondan sonra yeniden başlar
      if (!olculdu && ara > 1000) {
        bas = now;
        sureler.length = 0;
      } else if (!olculdu && gecen > 2500) {
        sureler.push(ara);
        if (gecen > 5000) {
          olculdu = true;
          sureler.sort((a, b) => a - b);
          const fps = 1000 / Math.max(1, sureler[sureler.length >> 1]);
          if (fps < 42) {
            m.kalite(true);
            if (dpr > 1) {
              dpr = 1;
              boyutla();
            }
          }
        }
      }
    };
    if (!azalt) raf = requestAnimationFrame(dongu);
    else {
      m.ciz(0);
      konumla.current();
    }

    return () => {
      cancelAnimationFrame(raf);
      yukMo?.disconnect();
      ro.disconnect();
      io.disconnect();
      kap.removeEventListener("pointerdown", asagi);
      kap.removeEventListener("pointermove", hareket);
      kap.removeEventListener("pointerup", yukari);
      kap.removeEventListener("pointercancel", iptal);
      kap.removeEventListener("pointerleave", ayril);
      kap.removeEventListener("wheel", teker);
      m.birak();
      motor.current = null;
      konumla.current = () => {};
      olcuAl.current = () => {};
    };
  }, [azalt, dar, ac, kapat]);

  /* etiket ölçüleri değerlerle birlikte değişir */
  useEffect(() => {
    olcuAl.current();
  }, [oz?.ariza, dar, secili, anlati?.i, anlati?.adim, tur?.varildi, tur?.durak]);

  /* seçim → kamera */
  useEffect(() => {
    seciliRef.current = secili;
    const m = motor.current;
    if (!m) return;
    m.odakla(secili, azalt, dar ? "alt" : "yan");
    if (azalt) m.ciz(0);
    konumla.current();
    if (secili !== null) baslik.current?.focus({ preventScroll: true });
  }, [secili, dar, azalt]);

  const tekKareCiz = () => {
    const m = motor.current;
    if (!m || !azalt) return;
    m.ciz(0);
    konumla.current();
  };
  const geceDegis = () => {
    const y = !geceRef.current;
    geceRef.current = y;
    setGece(y);
    // el ile seçim döngüyü durdurur: sahne ~1 sn'de seçilen ön ayara geçer
    gunRef.current.aktif = false;
    setGunAktif(false);
    motor.current?.saat(null);
    gokyuzuYaz(kok.current, null, gunRef.current.hava);
    motor.current?.gece(y);
    tekKareCiz();
  };
  const gunUygula = () => {
    const g = gunRef.current;
    motor.current?.saat(g.aktif ? g.saat : null);
    gokyuzuYaz(kok.current, g.aktif ? g.saat : null, g.hava);
    setGunSaat(g.saat);
    const gc = g.aktif ? gunDurumu(g.saat).gece > 0.5 : geceRef.current;
    if (gc !== geceRef.current) {
      geceRef.current = gc;
      setGece(gc);
    }
    tekKareCiz();
  };
  const gunOynat = () => {
    const g = gunRef.current;
    if (!g.aktif) {
      // el ile seçimden döngüye dönüş: görünen evreden devam et
      g.aktif = true;
      g.saat = geceRef.current ? 21 : 9.5;
      g.oyna = !azalt;
      setGunAktif(true);
    } else g.oyna = !g.oyna;
    setGunOyna(g.oyna);
    gunUygula();
  };
  const gunSaatSec = (h: number) => {
    const g = gunRef.current;
    g.saat = saatSar(h);
    g.aktif = true;
    g.oyna = false;
    setGunAktif(true);
    setGunOyna(false);
    gunUygula();
  };
  const havaSec = (h: HavaMod) => {
    gunRef.current.hava = h;
    setHava(h);
    motor.current?.hava(h);
    gokyuzuYaz(kok.current, gunRef.current.aktif ? gunRef.current.saat : null, h);
    tekKareCiz();
  };
  const canliyaDon = () => {
    sim.current?.gecmisAyarla(null);
    gecmisDkRef.current = null;
    oynatRef.current = 0;
    setGecmisDk(null);
    setOynat(0);
    yenile.current();
    tekKareCiz();
  };
  const gecmisGit = (dk: number) => {
    const s = sim.current;
    if (!s) return;
    let g = gecmisRef.current;
    if (!g) {
      g = gecmisUret(s);
      gecmisRef.current = g;
      setGecmisBilgi({ arizalar: g.arizalar, bitis: g.bitis });
    }
    if (dk >= GECMIS_DK - 1) return canliyaDon();
    gecmisDkRef.current = dk;
    setGecmisDk(dk);
    s.gecmisAyarla(gecmisKare(g, dk), true);
    yenile.current();
    tekKareCiz();
  };
  const oynatDegis = (h: number) => {
    oynatRef.current = h;
    setOynat(h);
    // canlıdayken oynat: son bir saatin başından başlar
    if (h > 0 && gecmisDkRef.current === null) gecmisGit(GECMIS_DK - 61);
  };
  /* soru kutusu kapanınca: kamera serbest, geçmiş oynatılıyorsa canlıya */
  const soruKapat = () => {
    if (soruOdak !== null) {
      motor.current?.serbest();
      setSoruOdak(null);
    }
    setSoruCevap(null);
    if (arac === "soru" && gecmisDkRef.current !== null) canliyaDon();
    tekKareCiz();
  };
  const aracDegis = (a: Arac) => {
    const yeni = arac === a ? null : a;
    if (arac === "soru" && yeni !== "soru") soruKapat();
    // zaman çizelgesi her açılışta canlı hattan yeniden türetilir (oynatma sürmüyorsa)
    if (yeni === "zaman" && gecmisDkRef.current === null && sim.current) {
      const g = gecmisUret(sim.current);
      gecmisRef.current = g;
      setGecmisBilgi({ arizalar: g.arizalar, bitis: g.bitis });
    }
    setArac(yeni);
  };
  const sesDegis = () => {
    if (sesRef.current) {
      sesRef.current.kapat();
      sesRef.current = null;
      setSes(false);
      return;
    }
    try {
      sesRef.current = new FabrikaSes();
      setSes(true);
    } catch {
      setSes(false);
    }
  };
  const paramDegis = (p: SimParam) => {
    setParam(p);
    if (sim.current) sim.current.param = { ...p };
  };

  useEffect(() => () => sesRef.current?.kapat(), []);

  /* ısı katmanı ve darboğaz halkası motora; motor yeniden kurulunca da uygulanır (ref) */
  const halkaAcik = arac === "senaryo" || isiMod === "darbogaz";
  useEffect(() => {
    isiRef.current = isiMod;
    halkaRef.current = halkaAcik;
    const m = motor.current;
    if (!m) return;
    m.isi(isiMod);
    m.darbogazGoster(halkaAcik);
    if (azalt) {
      m.ciz(0);
      konumla.current();
    }
  }, [isiMod, halkaAcik, azalt]);

  /* senaryo ölçümü: şimdiki düzen ve seçilen düzen ayrı simülasyonda ölçülür, sonuçlar önbellekte */
  useEffect(() => {
    if (arac !== "senaryo") return;
    const bekleyen = [PARAM0, param].find((p) => !olcum[paramAnahtar(p)]);
    if (!bekleyen) return;
    const iptal = { v: false };
    const id = window.setTimeout(() => {
      senaryoOlc(bekleyen, iptal).then((r) => {
        if (r) setOlcum((o) => ({ ...o, [paramAnahtar(bekleyen)]: r }));
      });
    }, 200);
    return () => {
      iptal.v = true;
      window.clearTimeout(id);
    };
  }, [arac, param, olcum]);

  /* Esc açık aracı kapatır */
  const soruKapatRef = useRef(soruKapat);
  useEffect(() => {
    soruKapatRef.current = soruKapat;
  });
  useEffect(() => {
    if (!arac) return;
    const tus = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (arac === "soru") soruKapatRef.current();
      setArac(null);
    };
    window.addEventListener("keydown", tus);
    return () => window.removeEventListener("keydown", tus);
  }, [arac]);

  /* doğal dille soru: niyet → canlı veriden cevap, kamera, katman/zaman */
  const soruSor = (metin: string) => {
    const s = sim.current, m = motor.current, k = sahneKap.current;
    if (!s) return;
    const o = s.ozet(null);
    const a = soruAnla(metin);
    if (!a) {
      setSoruCevap({ soru: metin, baslik: "Bunu anlayamadım", metin: "Makine adı, darboğaz, sıcaklık, bakım, enerji, depo ya da geçmiş hakkında sorabilirsiniz. Örnek sorular aşağıda.", anlasilmadi: true, renk: K.altinAcik });
      return;
    }
    const git = (i: number) => {
      if (m && k) {
        if (gecmisDkRef.current !== null && a.niyet !== "gecmis") canliyaDon();
        m.bak(i, { ox: 0, oy: -k.clientHeight * (dar ? 0.04 : 0.07), uzak: 1.55 });
        setSoruOdak(i);
        tekKareCiz();
      }
    };
    const yuzde = (v: number) => `%${Math.round(v * 100)}`;
    const durumYaz = (i: number) => {
      const mk = MAKINELER[i];
      const sn = mk.sensorler[0];
      return `${DURUM_ETIKET[o.durum[i]]} · OEE ${yuzde(o.oeeler[i].oee)} · ${sn.ad.toLocaleLowerCase("tr-TR")} ${sensorYaz(sn, o.degerler[i][0])} ${sn.birim} · sağlık ${yuzde(o.saglik[i])} (~${Math.round(o.bakimGun[i])} gün)`;
    };
    const argmax = (f: (i: number) => number) => {
      let en = 0;
      for (let i = 1; i < N_MAKINE; i++) if (f(i) > f(en)) en = i;
      return en;
    };
    let c: SoruCevap;
    const mi = a.makine;
    switch (a.niyet) {
      case "dusukOee": {
        const i = argmax((j) => -o.oeeler[j].oee);
        const x = o.oeeler[i];
        git(i);
        c = { soru: metin, baslik: `En düşük OEE: ${MAKINELER[i].kod} ${yuzde(x.oee)}`, metin: `Tesis ortalaması ${yuzde(o.oee)}. Kullanılabilirlik ${yuzde(x.a)}, performans ${yuzde(x.p)}, kalite ${yuzde(x.q)}; en çok kayıp ${x.a <= x.p && x.a <= x.q ? "duruşlardan (kullanılabilirlik)" : x.p <= x.q ? "yavaş çevrimden (performans)" : "kalite redlerinden"}.`, renk: x.oee < 0.7 ? K.hata : K.altinAcik };
        break;
      }
      case "darbogaz": {
        const i = o.darbogaz;
        git(i);
        setIsiMod("darbogaz");
        c = { soru: metin, baslik: `Darboğaz: ${MAKINELER[i].kod} · ${MAKINELER[i].ad}`, metin: `Hattın temposunu bu istasyonun çevrimi belirliyor; şu anki düzende tavan ${sayi(o.hedefSa)} adet/sa, ölçülen ${sayi(o.uretimSa)} adet/sa.`, not: "ISI KATMANI: DARBOĞAZ AÇILDI", renk: K.uyari };
        break;
      }
      case "sicak": {
        const oran = (j: number) => {
          const sn = MAKINELER[j].sensorler[0];
          return o.degerler[j][0] / (sn.limit ?? sn.taban * 1.4);
        };
        const i = mi ?? argmax(oran);
        const sn = MAKINELER[i].sensorler[0];
        git(i);
        setIsiMod("sicaklik");
        c = { soru: metin, baslik: `${mi !== null ? "" : "En sıcak: "}${MAKINELER[i].kod} · ${sensorYaz(sn, o.degerler[i][0])} ${sn.birim}`, metin: `${sn.ad}${sn.limit !== undefined ? `, limit ${sn.limit} ${sn.birim} (limitin %${Math.round(oran(i) * 100)}'i)` : ""}.`, not: "ISI KATMANI: SICAKLIK AÇILDI", renk: oran(i) > 0.9 ? K.hata : K.uyari };
        break;
      }
      case "enerji": {
        const i = mi ?? argmax((j) => o.degerler[j][3]);
        const sn = MAKINELER[i].sensorler[3];
        git(i);
        c = { soru: metin, baslik: `${mi !== null ? "" : "En yüksek tüketim: "}${MAKINELER[i].kod} · ${sensorYaz(sn, o.degerler[i][3])} ${sn.birim}`, metin: `Tesis toplamı ${sayi(o.enerji)} kW; birim üretim başına ${Math.round((o.enerji * 1000) / Math.max(1, o.uretimSa))} Wh/adet.` };
        break;
      }
      case "bakim": {
        const sira = MAKINELER.map((_, j) => j).sort((x, y) => o.bakimGun[x] - o.bakimGun[y]);
        const i = mi ?? sira[0];
        const ikinci = sira.find((j) => j !== i) ?? 0;
        git(i);
        c = { soru: metin, baslik: `${MAKINELER[i].kod}: ~${Math.round(o.bakimGun[i])} gün içinde bakım`, metin: `Sağlık ${yuzde(o.saglik[i])}, son bakım ${MAKINELER[i].bakim[0]?.tarih ?? "--"}.${mi === null ? ` Ardından ${MAKINELER[ikinci].kod} (~${Math.round(o.bakimGun[ikinci])} gün).` : ""}`, renk: o.saglik[i] < 0.35 ? K.hata : K.altinAcik };
        break;
      }
      case "ariza": {
        if (o.ariza >= 0 && (mi === null || mi === o.ariza)) {
          const mk = MAKINELER[o.ariza];
          git(o.ariza);
          const tk = o.teknisyen;
          c = { soru: metin, baslik: `Evet: ${mk.kod} · ${mk.arizaKod}`, metin: `${mk.arizaMetin}. Hat %${Math.round(o.hiz * 100)} hızda${o.kuyruk ? `, ${o.kuyruk} ürün kuyrukta` : ""}. ${tk.faz === "gidiyor" ? `Teknisyen yolda (~${Math.max(1, Math.round(tk.eta))} sn).` : tk.faz === "tamir" ? "Teknisyen onarımda." : "Teknisyen yönlendiriliyor."}`, renk: K.hata };
        } else {
          if (mi !== null) git(mi);
          let g = gecmisRef.current;
          if (!g) {
            g = gecmisUret(s);
            gecmisRef.current = g;
            setGecmisBilgi({ arizalar: g.arizalar, bitis: g.bitis });
          }
          const son = g.arizalar[g.arizalar.length - 1];
          c = { soru: metin, baslik: mi !== null ? `${MAKINELER[mi].kod}: arıza yok` : "Şu an etkin arıza yok", metin: `${mi !== null ? durumYaz(mi) + ". " : ""}Son 24 saatte ${g.arizalar.length} arıza kaydı var${son ? `; en sonuncusu ${MAKINELER[son.i].kod}, ${saat(dkZaman(g.bitis, son.bas)).slice(0, 5)}` : ""}.`, renk: K.neon };
        }
        break;
      }
      case "depo": {
        git(DEPO_I);
        const sv = o.sevkiyat;
        const dolu = Math.round(o.depo * 64);
        c = { soru: metin, baslik: `Depo doluluğu ${yuzde(o.depo)}`, metin: `${dolu}/64 raf gözü dolu. ${sv.faz === "yok" ? `Sonraki sevkiyat: tır #${sv.no} bekleniyor.` : sv.faz === "yukleme" ? `Tır #${sv.no} yükleniyor: ${sv.yuklenen}/${sv.hedef} palet.` : `Tır #${sv.no} rampada (${sv.faz === "yanasma" ? "yanaşıyor" : sv.faz === "cikis" ? "çıkıyor" : "kapı hareketli"}).`}` };
        break;
      }
      case "gecmis": {
        const n = a.saat ?? 24;
        let g = gecmisRef.current;
        if (!g || gecmisDkRef.current === null) {
          g = gecmisUret(s);
          gecmisRef.current = g;
          setGecmisBilgi({ arizalar: g.arizalar, bitis: g.bitis });
        }
        const bas = GECMIS_DK - n * 60;
        const l = g.arizalar.filter((x) => x.son >= bas);
        const enUzun = [...l].sort((x, y) => y.son - y.bas - (x.son - x.bas))[0];
        const hedefDk = enUzun ? Math.max(bas, enUzun.bas + 1) : bas;
        gecmisGit(hedefDk);
        if (enUzun) git(enUzun.i);
        c = {
          soru: metin,
          baslik: `Son ${n} saatte ${l.length} arıza`,
          metin: enUzun ? `En uzunu ${MAKINELER[enUzun.i].kod} ${MAKINELER[enUzun.i].arizaKod}: ${Math.round(enUzun.son - enUzun.bas)} dk, ${saat(dkZaman(g.bitis, enUzun.bas)).slice(0, 5)}. ${l.length > 1 ? `Diğerleri: ${l.filter((x) => x !== enUzun).map((x) => MAKINELER[x.i].kod).join(", ")}.` : ""}` : "Bu aralıkta arıza kaydı yok; hat kesintisiz çalıştı.",
          not: `ZAMAN ÇİZELGESİ ${saat(dkZaman(g.bitis, hedefDk)).slice(0, 5)} ANINA SARILDI · KUTU KAPANINCA CANLIYA DÖNER`,
          renk: l.length ? K.altinAcik : K.neon,
        };
        break;
      }
      default: {
        const i = mi ?? 0;
        git(i);
        c = { soru: metin, baslik: `${MAKINELER[i].kod} · ${MAKINELER[i].ad}`, metin: durumYaz(i), renk: o.durum[i] === "ariza" ? K.hata : K.metin };
      }
    }
    setSoruCevap(c);
    yenile.current();
  };

  const arizaBaslat = (i: number) => {
    if (gecmisDkRef.current !== null) canliyaDon();
    sim.current?.arizaBaslat(i);
    setHedef(i);
    yenile.current();
    tekKareCiz();
  };
  const coz = () => {
    if (gecmisDkRef.current !== null) canliyaDon();
    // çözüm teknisyenle gelir: öneri onaylanır, teknisyen onarımı bitirince arıza kapanır
    sim.current?.cozIste();
    yenile.current();
    tekKareCiz();
  };

  useEffect(() => {
    darRef.current = dar;
  }, [dar]);

  /*
   * sunum modu: jüri için tek tıkla ~40 sn'lik akış. Her adım ekranın üstünde altyazıyla anlatılır; adımlar mevcut
   * eylemleri (drone, perde, arıza, çözüm) çağırır, bu yüzden sahne gerçekten aynı simülasyonla oynar
   */
  const [sunum, setSunum] = useState<{ adim: number; metin: string } | null>(null);
  const sunumIptal = useRef<(() => void) | null>(null);
  const sunumBitir = () => {
    sunumIptal.current?.();
    sunumIptal.current = null;
    setSunum(null);
    setPerde(null);
  };
  const sunumBaslat = () => {
    sunumIptal.current?.();
    const zamanlar: number[] = [];
    let raf = 0;
    let bitti = false;
    const at = (ms: number, f: () => void) => zamanlar.push(window.setTimeout(() => !bitti && f(), ms));
    const perdeKay = (a: number, b: number, ms: number) => {
      const t0 = performance.now();
      const adim = (now: number) => {
        if (bitti) return;
        const k = Math.min(1, (now - t0) / ms);
        const e = k * k * (3 - 2 * k);
        setPerde(a + (b - a) * e);
        if (k < 1) raf = requestAnimationFrame(adim);
      };
      raf = requestAnimationFrame(adim);
    };
    // sunum boyunca saat 10:30'da durur: 40 sn'de gündüzden geceye kaymasın; bitince döngü eski haline döner
    const gd = gunRef.current;
    const gunEski = { oyna: gd.oyna, saat: gd.saat };
    if (gd.aktif) {
      gd.oyna = false;
      gd.saat = 10.5;
    }
    sunumIptal.current = () => {
      bitti = true;
      zamanlar.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      gd.oyna = gunEski.oyna;
    };
    kapat();
    if (sim.current && sim.current.ariza >= 0) coz();
    const ROB02 = MAKINELER.findIndex((m) => m.kod === "ROB-02");
    setSunum({ adim: 1, metin: "Hat-3'ün dijital ikizi: yedi makine, tek simülasyon" });
    motor.current?.dronOynat();
    at(5200, () => {
      setSunum({ adim: 2, metin: "Solda fiziksel tesis, sağda aynı anın dijital ikizi" });
      setPerde(0.9);
      perdeKay(0.9, 0.28, 3800);
    });
    at(9400, () => perdeKay(0.28, 0.6, 1800));
    at(13000, () => {
      setPerde(null);
      setSunum({ adim: 3, metin: "Montaj robotunda arıza: hat yavaşlar, önünde kuyruk birikir" });
      arizaBaslat(ROB02);
    });
    at(21000, () => {
      setSunum({ adim: 4, metin: "Yapay zekâ önerisi uygulanır, teknisyen makineye yönlendirilir" });
      coz();
    });
    at(31000, () => setSunum({ adim: 5, metin: "Arıza çözüldü: hat hızı ve OEE toparlanıyor" }));
    at(39000, () => {
      kapat();
      motor.current?.serbest();
      sunumIptal.current?.();
      sunumIptal.current = null;
      setSunum(null);
    });
  };
  useEffect(() => () => sunumIptal.current?.(), []);

  const turCer = () => {
    const k = sahneKap.current;
    return turCerceve(k?.clientWidth ?? 1, k?.clientHeight ?? 1, dar);
  };
  const turuBaslat = () => {
    const m = motor.current;
    if (!m) return;
    if (secili !== null) {
      seciliRef.current = null;
      setSecili(null);
    }
    if (azalt) {
      m.turGit(TUR[0].makine, turCer());
      setTur({ durak: 0, varildi: true });
      tekKareCiz();
    } else m.turBaslat(
      TUR.map((d) => d.makine),
      turCer(),
    );
  };
  const turuBitir = () => {
    const m = motor.current;
    turElleRef.current = false;
    if (azalt) m?.turGit(-1, turCer());
    else m?.serbest();
    setTur(null);
    tekKareCiz();
  };
  /* Ctrl+K: soru kutusu (tur ve panel kapanır) */
  const soruAcRef = useRef(() => {});
  useEffect(() => {
    soruAcRef.current = () => {
      if (tur) turuBitir();
      if (secili !== null) kapat();
      setArac("soru");
    };
  });
  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        soruAcRef.current();
      }
    };
    window.addEventListener("keydown", tus);
    return () => window.removeEventListener("keydown", tus);
  }, []);

  /* elle tur: otomatik ilerleme durur, kamera seçilen durağa süzülür (hareket azaltıldığında anlık) */
  const turDurakGit = (n: number) => {
    const m = motor.current;
    if (!m || !tur || n < 0 || n >= TUR.length) return;
    turElleRef.current = true;
    m.bak(TUR[n].makine, turCer());
    setTur({ durak: n, varildi: true, elle: true });
    tekKareCiz();
  };
  useEffect(() => {
    turYonRef.current = (yon) => {
      if (!tur) return;
      const n = (tur.elle || azalt ? tur.durak : tur.varildi ? tur.durak : Math.max(0, tur.durak - 1)) + yon;
      if (n >= 0 && n < TUR.length) turDurakGit(n);
    };
  });

  /* tur sürerken sürükleme, tıklama, tekerlek ya da herhangi bir tuş turu bitirir (kart ve tur düğmesi hariç) */
  const turAcik = tur !== null;
  useEffect(() => {
    if (!turAcik) return;
    const bitir = (e: Event) => {
      // ←/→ turu bitirmez: istasyonlar arasında elle geçiş
      if (e instanceof KeyboardEvent && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        if ((e.target as HTMLElement | null)?.closest("select,input")) return;
        e.preventDefault();
        turYonRef.current(e.key === "ArrowRight" ? 1 : -1);
        return;
      }
      const el = e.target instanceof Element ? e.target : null;
      // kart/düğme içinde: işaretçi ve düğmeyi çalıştıran ya da odağı gezdiren tuşlar turu kesmez
      if (el?.closest("[data-fabrika-tur]") && (!(e instanceof KeyboardEvent) || ["Enter", " ", "Tab"].includes(e.key))) return;
      const m = motor.current;
      if (!m) return;
      turElleRef.current = false;
      if (azalt) {
        const k = sahneKap.current;
        m.turGit(-1, turCerceve(k?.clientWidth ?? 1, k?.clientHeight ?? 1, darRef.current));
        m.ciz(0);
        konumla.current();
      } else m.serbest();
      setTur(null);
    };
    window.addEventListener("pointerdown", bitir, true);
    window.addEventListener("keydown", bitir, true);
    window.addEventListener("wheel", bitir, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", bitir, true);
      window.removeEventListener("keydown", bitir, true);
      window.removeEventListener("wheel", bitir, true);
    };
  }, [turAcik, azalt]);

  useEffect(() => {
    if (secili === null) return;
    const tus = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        kapat();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        if ((e.target as HTMLElement | null)?.closest("select,input")) return;
        e.preventDefault();
        gez(e.key === "ArrowRight" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", tus);
    return () => window.removeEventListener("keydown", tus);
  }, [secili, kapat, gez]);

  const uzerinde = (i: number | null) => {
    uzerRef.current = i;
    motor.current?.uzerinde(i);
    tekKareCiz();
  };

  const acik = secili !== null;
  const turda = tur !== null;
  const gecmisMi = gecmisDk !== null;
  const anlatiGor = anlati !== null && !acik && !turda && !gecmisMi && !(dar && arac !== null);
  // dar ekranda arıza kartı rayın yerini kaplar: kart görünürken ray çekilir
  const rayGor = !acik && !turda && !glYok && !(dar && anlatiGor);
  const zamanSerit = (arac === "zaman" || (arac === "soru" && gecmisMi)) && !dar && rayGor;
  const gecmisSaat = gecmisDk !== null && gecmisBilgi.bitis ? dkZaman(gecmisBilgi.bitis, gecmisDk) : null;
  const ariza = oz?.ariza ?? -1;
  const arizaM = ariza >= 0 ? MAKINELER[ariza] : null;
  const turGosterilen = tur ? (tur.elle || azalt ? tur.durak : tur.varildi ? tur.durak : Math.max(0, tur.durak - 1)) : 0;
  // odaklanılan makine: açık panel, tur durağı ya da arıza yakınlaşması
  const odak = acik ? secili : tur && (tur.elle || azalt || tur.varildi) && tur.durak < TUR.length ? TUR[turGosterilen].makine : anlatiGor ? anlati.i : arac === "soru" ? soruOdak : null;
  const bantGor = arizaM !== null && !acik && !(dar && anlatiGor);
  const genelGorunum = () => {
    const m = motor.current;
    setSoruOdak(null);
    if (tur) turuBitir();
    if (secili !== null) kapat();
    else if (m && !tur) {
      m.turGit(-1, turCer());
      tekKareCiz();
    }
  };
  const sure = oz ? `${Math.floor(oz.arizaT / 60)}:${String(Math.floor(oz.arizaT % 60)).padStart(2, "0")}` : "";

  return (
    <div
      ref={kok}
      // overflow-clip: odak alan (ör. kayarak çekilen karttaki) düğme kökü yatay kaydıramasın
      className="relative w-full shrink-0 overflow-clip select-none"
      style={{
        height: `calc(100dvh - ${pay}px)`,
        background: `radial-gradient(70% 60% at 50% 58%, ${rgba(K.mavi, 0.2)} 0%, ${rgba(K.lacivert, 0.55)} 45%, rgba(2,8,20,0) 85%), radial-gradient(130% 100% at 50% 40%, ${K.lacivert} 0%, ${K.zemin1} 45%, ${K.zemin0} 100%)`,
      }}
    >
      <style>{STIL + SAAT_STIL + ARIZA_NABIZ_STIL}</style>
      <YuklemeEkrani yuzde={yukleme} />
      {/* arıza nabzı: ekran kenarında kırmızı hale (hareket azaltıldığında sabit) */}
      <div
        aria-hidden
        className="fab-ariza-nabiz pointer-events-none absolute inset-0 z-[15] transition-opacity duration-500"
        style={{ opacity: ariza >= 0 ? 1 : 0, boxShadow: `inset 0 0 110px 0 ${rgba(K.hata, 0.3)}` }}
      />
      {!glYok && yukleme === null && <IkizPerdesi x={perde} onX={setPerde} gizli={(acik || turda) && !sunum} />}
      {!glYok && yukleme === null && (
        <button
          type="button"
          onClick={sunum ? sunumBitir : sunumBaslat}
          aria-pressed={!!sunum}
          aria-label={sunum ? "Sunumu bitir" : "Sunum modu"}
          className="absolute left-4 top-[220px] z-30 flex items-center gap-2 rounded-full p-2 font-mono text-[11px] md:px-3 md:py-1.5 uppercase tracking-[0.14em] transition-opacity duration-300 md:left-6 md:top-[254px]"
          style={{
            opacity: (acik || turda) && !sunum ? 0 : 1,
            pointerEvents: (acik || turda) && !sunum ? "none" : "auto",
            color: sunum ? "#03122a" : K.metin,
            background: sunum ? K.altinAcik : rgba(K.lacivert, 0.82),
            border: `1px solid ${sunum ? K.altinAcik : rgba(K.camgobegi, 0.3)}`,
            backdropFilter: "blur(8px)",
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            {sunum ? <rect x="6" y="6" width="12" height="12" rx="1.5" /> : <path d="M8 5v14l11-7z" />}
          </svg>
          <span className="hidden md:inline">{sunum ? "Sunumu bitir" : "Sunum modu"}</span>
        </button>
      )}
      {!glYok && yukleme === null && (
        <>
          <SolDugme ust="top-[258px] md:top-[294px]" acik={veriAcik} gizli={(acik || turda) && !sunum} onClick={() => setVeriAcik((x) => !x)} etiket={veriAcik ? "Veri akışını gizle" : "Veri akışı"}>
            <path d="M4 14a4 4 0 0 1 3-6.7A6 6 0 0 1 18.5 9 3.5 3.5 0 0 1 18 16H7" />
            <path d="M9 19v-4M13 21v-6M17 19v-3" />
          </SolDugme>
          <SolDugme ust="top-[298px] md:top-[334px]" acik={maketAcik} gizli={(acik || turda) && !sunum} onClick={() => setMaketAcik((x) => !x)} etiket={maketAcik ? "Maket modunu kapat" : "Maket modu"}>
            <rect x="3" y="7" width="18" height="10" rx="2" />
            <path d="M3 10h18M3 14h18" opacity="0.5" />
          </SolDugme>
        </>
      )}
      {sunum && (
        <div role="status" aria-live="polite" className="pointer-events-none absolute left-1/2 top-[92px] z-40 w-[min(92vw,640px)] -translate-x-1/2 md:top-[104px]">
          <div
            className="flex items-center gap-3 rounded-2xl px-4 py-3"
            style={{ background: rgba(K.zemin0, 0.82), border: `1px solid ${rgba(K.altin, 0.45)}`, boxShadow: "0 10px 40px rgba(0,0,0,0.45)", backdropFilter: "blur(10px)" }}
          >
            <span className="font-mono text-[11px] tabular-nums tracking-[0.18em]" style={{ color: K.altinAcik }}>
              {sunum.adim}/5
            </span>
            <span className="font-display text-[15px] font-medium leading-snug md:text-[17px]" style={{ color: K.metin }}>
              {sunum.metin}
            </span>
          </div>
          <div className="mx-4 mt-1.5 flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className="h-0.5 flex-1 rounded-full transition-colors duration-500" style={{ background: n <= sunum.adim ? K.altinAcik : rgba(K.camgobegi, 0.18) }} />
            ))}
          </div>
        </div>
      )}
      {/* ince ızgara, merkezde silinir */}
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden
        style={{
          backgroundImage: `linear-gradient(${rgba(K.elektrik, 0.05)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(K.elektrik, 0.05)} 1px, transparent 1px)`,
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(75% 70% at 50% 55%, transparent 40%, black 85%)",
          WebkitMaskImage: "radial-gradient(75% 70% at 50% 55%, transparent 40%, black 85%)",
        }}
      />
      {/* gün döngüsü: gökyüzü gradyanı, yıldızlar, güneş/ay halesi (değişkenler döngüden yazılır) */}
      {!glYok && <GokKatmanlari />}
      {/* gece (el ile): sahne dışındaki arka plan da kararır (sahneyle aynı ~1 sn) */}
      <div className="pointer-events-none absolute inset-0" aria-hidden style={{ background: "rgba(1,4,12,0.62)", opacity: gece && !gunAktif ? 1 : 0, transition: azalt ? "none" : "opacity 1s ease" }} />
      {/* arıza anında kenarlardan kırmızı nefes */}
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden
        style={{ boxShadow: `inset 0 0 140px ${rgba(K.hata, 0.28)}`, opacity: ariza >= 0 ? 1 : 0, transition: azalt ? "none" : "opacity .8s" }}
      />

      {/* 3D sahne */}
      <div ref={sahneKap} className="absolute inset-0 cursor-grab touch-none" aria-hidden data-lenis-prevent />

      {/* kenar karartması */}
      <div className="pointer-events-none absolute inset-0" aria-hidden style={{ background: "radial-gradient(120% 95% at 50% 52%, transparent 58%, rgba(2,8,20,0.72) 100%)" }} />
      {!glYok && <TonKatmani />}

      {/* açılan makinenin iç bileşen işaretleri */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {[0, 1, 2].map((k) => {
          const p = gosterilen !== null ? MAKINELER[gosterilen].ic[k] : null;
          return (
            <div
              key={k}
              ref={(el) => {
                icler.current[k] = el;
              }}
              className="absolute left-0 top-0"
              style={{ visibility: "hidden", opacity: 0, willChange: "transform" }}
            >
              <span className="absolute -left-[9px] -top-[9px] grid h-[18px] w-[18px] place-items-center rounded-full font-mono text-[10px] font-semibold" style={{ color: "#1a1003", background: K.altin, boxShadow: `0 0 0 3px ${rgba(K.altin, 0.25)}, 0 0 14px ${K.altin}` }}>
                {k + 1}
              </span>
              {p && !dar && (
                <span
                  ref={(el) => {
                    icYazi.current[k] = el;
                  }}
                  className="absolute left-0 top-0 whitespace-nowrap rounded-md px-2 py-1 font-mono text-[10.5px] leading-tight backdrop-blur-sm"
                  style={{ color: K.metin, background: "rgba(4,16,36,0.8)", border: `1px solid ${rgba(K.altin, 0.45)}`, boxShadow: `0 0 16px ${rgba(K.altin, 0.12)}` }}
                >
                  <span style={{ color: K.altinAcik }}>{p.ad}</span>
                  <br />
                  <span style={{ color: K.metinOrta }}>{p.deger}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* varlık etiketleri (odaklanabilir düğmeler) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {MAKINELER.map((m, i) => {
          const d = oz?.durum[i] ?? "calisiyor";
          const renk = DURUM_RENK[d];
          const ar = d === "ariza";
          const deg = oz?.degerler[i];
          const oee = oz?.oeeler[i].oee;
          return (
            <button
              key={m.kod}
              ref={(el) => {
                etiketler.current[i] = el;
              }}
              type="button"
              onClick={() => (secili === i ? kapat() : ac(i))}
              onPointerEnter={() => uzerinde(i)}
              onPointerLeave={() => uzerinde(null)}
              onFocus={() => uzerinde(i)}
              onBlur={() => uzerinde(null)}
              aria-label={`${m.kod} ${m.ad}, ${DURUM_ETIKET[d]}${oee !== undefined ? `, OEE yüzde ${Math.round(oee * 100)}` : ""}`}
              aria-pressed={secili === i}
              aria-controls="fabrika-panel"
              data-etiket={m.kod}
              className="fab-et group absolute left-0 top-0 h-0 w-0 outline-none"
              style={{ visibility: "hidden", willChange: "transform" }}
            >
              <i className="absolute bottom-0 left-0 block w-px" style={{ height: "var(--sap, 12px)", background: `linear-gradient(to top, ${rgba(renk, 0)}, ${rgba(renk, 0.8)})` }} />
              <i className="absolute -bottom-[3px] -left-[3px] block h-[7px] w-[7px] rounded-full" style={{ background: renk, boxShadow: `0 0 8px ${renk}` }} />
              <span
                ref={(el) => {
                  kutular.current[i] = el;
                }}
                className={`fab-et-kutu pointer-events-auto absolute left-0 flex origin-bottom -translate-x-1/2 flex-col whitespace-nowrap rounded-lg font-mono backdrop-blur-sm transition-[background-color,border-color] duration-200 group-hover:bg-[rgba(10,37,64,0.92)] group-focus-visible:ring-2 ${
                  dar ? "px-1.5 py-1" : "px-2 py-1.5"
                } ${ar && !azalt ? "fabrika-alarm" : ""}`}
                style={{
                  bottom: "var(--sap, 12px)",
                  background: ar ? "rgba(48,8,16,0.82)" : "rgba(4,16,36,0.82)",
                  border: `1px solid ${ar ? rgba(K.hata, 0.75) : rgba(K.camgobegi, 0.24)}`,
                  ["--tw-ring-color" as string]: K.altin,
                }}
              >
                <span className="flex items-center gap-1.5 text-[10px] tracking-[0.08em] md:text-[10.5px]">
                  <i className={`h-1.5 w-1.5 shrink-0 rounded-full ${ar && !azalt ? "fabrika-nabiz" : ""}`} style={{ background: renk, boxShadow: `0 0 6px ${renk}` }} />
                  {ar && (
                    <svg className="fab-et-uyari" width="11" height="11" viewBox="0 0 24 24" aria-hidden style={{ color: K.hata }}>
                      <path d="M12 3l9.5 17h-19L12 3z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
                      <path d="M12 10v4.5M12 17.2v.3" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                    </svg>
                  )}
                  <span className="fab-et-kod font-semibold" style={{ color: ar ? CAM_HATA : K.metin }}>
                    {m.kod}
                  </span>
                  <span className="fab-et-kod" style={{ color: ar ? CAM_HATA : K.metinOrta }}>
                    {ar ? m.arizaKod : dar ? `%${oee !== undefined ? Math.round(oee * 100) : "--"}` : DURUM_ETIKET[d].toLocaleUpperCase("tr-TR")}
                  </span>
                </span>
                  <span className="fab-et-alt mt-0.5 flex items-center gap-2 text-[10px] tabular-nums" style={{ color: K.metinOrta }}>
                    <span style={{ color: m.sensorler[0].limit !== undefined && deg && deg[0] > m.sensorler[0].limit ? CAM_HATA : K.uyari }}>
                      {deg ? sensorYaz(m.sensorler[0], deg[0]) : "--"}°
                    </span>
                    <span>
                      {deg ? sensorYaz(m.sensorler[2], deg[2]) : "--"} <span style={{ color: K.metinSoluk }}>{m.sensorler[2].birim}</span>
                    </span>
                    <span>
                      <span style={{ color: K.metinSoluk }}>OEE</span> {oee !== undefined ? Math.round(oee * 100) : "--"}%
                    </span>
                    {oz && (
                      <span style={{ color: oz.saglik[i] >= 0.6 ? K.neon : oz.saglik[i] >= 0.35 ? K.altinAcik : K.hata }}>
                        <span style={{ color: K.metinSoluk }}>SAĞLIK</span> {Math.round(oz.saglik[i] * 100)}%
                      </span>
                    )}
                  </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* üst KPI şeridi (sağda "Kodu Al" düğmesine yer bırakır; dar ekranda onun altına iner) */}
      {/* dar ekranda panel açıkken şerit çekilir: makine çekmecenin üstündeki dar bantta tek başına görünsün */}
      <div
        ref={hudKap}
        className="pointer-events-auto absolute left-3 right-3 top-[60px] md:left-6 md:right-[170px] md:top-4"
        style={{ opacity: dar && acik ? 0 : 1, transition: azalt ? "none" : "opacity .4s" }}
        inert={dar && acik}
      >
        <KpiSerit
          oz={oz}
          zaman={zaman}
          azalt={azalt}
          dar={dar}
          gece={gece}
          onGece={glYok ? undefined : geceDegis}
          tur={turda}
          onTur={glYok ? undefined : turda ? turuBitir : turuBaslat}
          gecmis={gecmisSaat ? saat(gecmisSaat).slice(0, 5) : undefined}
        />
      </div>

      {/* gün döngüsü ve hava: masaüstünde KPI şeridinin altında, dar ekranda araç çubuğunun üstünde; panel açıkken çekilir */}
      {!glYok && (
        <div
          className={`pointer-events-auto absolute z-30 ${dar ? "bottom-[218px] right-3 w-[214px]" : "right-6 top-[146px] w-[236px]"}`}
          style={{ opacity: acik ? 0 : 1, transform: acik && !azalt ? "translateX(24px)" : "none", transition: azalt ? "none" : "opacity .4s, transform .5s cubic-bezier(.2,.8,.2,1)" }}
          inert={acik}
        >
          <GunDongusuKart saat={gunSaat} aktif={gunAktif} oynuyor={gunOyna && !azalt} hava={hava} azalt={azalt} dar={dar} onOynat={gunOynat} onSaat={gunSaatSec} onHava={havaSec} />
        </div>
      )}

      {/* başlık */}
      <div
        className="pointer-events-none absolute left-4 top-[124px] isolate transition-opacity duration-500 motion-reduce:transition-none md:left-6 md:top-[92px]"
        style={{ opacity: acik || turda || anlatiGor || (dar && ariza >= 0) || (arac === "soru" && (dar || soruOdak !== null)) ? 0 : 1 }}
      >
        {/* okunurluk zemini: arkadaki aydınlık duvar ve gün ışığı huzmeleri metnin kontrastını düşürmesin */}
        <div
          className="absolute -bottom-10 -left-12 -right-20 -top-8 -z-10"
          aria-hidden
          style={{ background: "radial-gradient(closest-side, rgba(2,8,20,0.74), rgba(2,8,20,0.5) 55%, rgba(2,8,20,0) 100%)" }}
        />
        <div className="font-mono text-[10px] tracking-[0.22em] md:text-[11px]" style={{ color: K.camgobegi }}>
          DİJİTAL İKİZ · HAT-3 CANLI MAKET
        </div>
        <h1 className="font-display mt-1 text-[24px] font-semibold leading-none tracking-[-0.01em] md:mt-2 md:text-[40px]" style={{ color: K.metin }}>
          Akıllı{" "}
          <span style={{ backgroundImage: `linear-gradient(100deg, ${K.buz}, ${K.camgobegi} 45%, ${K.altin} 120%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>Fabrika</span>
        </h1>
        <p className="mt-2 hidden max-w-[320px] text-[13px] leading-snug md:block" style={{ color: K.metinOrta, textShadow: "0 1px 6px rgba(2,8,20,0.9)" }}>
          CNC&apos;den depoya 7 varlık, gerçek zamanlı telemetriyle. Bir makineye tıklayın, kabuğu açılsın.
        </p>
      </div>

      {/* odak izi: makineye odaklanınca başlığın yerinde ince yol; her parça tıklanabilir */}
      {odak !== null && !glYok && !(dar && arac === "soru") && (
        <nav
          aria-label="Konum"
          data-engel=""
          data-odak-izi
          className={`absolute z-30 rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.06em] md:left-6 md:top-[88px] md:text-[11.5px] ${dar ? (bantGor ? "left-3 top-[164px]" : "left-3 top-[118px]") : ""}`}
          style={{ ...CAM, background: "rgba(4,14,30,0.7)" }}
        >
          <ol className="flex items-center gap-1.5 font-light">
            <li className="flex items-center gap-1.5">
              <button type="button" onClick={() => genelGorunum()} className="rounded outline-none hover:underline focus-visible:ring-2" style={{ color: K.metinOrta, ["--tw-ring-color" as string]: K.altin }}>
                Akıllı Fabrika
              </button>
              <span aria-hidden style={{ color: rgba(K.buz, 0.4) }}>
                ›
              </span>
            </li>
            <li className="flex items-center gap-1.5">
              <button type="button" onClick={() => genelGorunum()} className="rounded outline-none hover:underline focus-visible:ring-2" style={{ color: K.metinOrta, ["--tw-ring-color" as string]: K.altin }}>
                Hat-3
              </button>
              <span aria-hidden style={{ color: rgba(K.buz, 0.4) }}>
                ›
              </span>
            </li>
            <li>
              <button
                type="button"
                onClick={() => (secili === odak ? undefined : ac(odak))}
                aria-current="location"
                className="rounded font-normal outline-none hover:underline focus-visible:ring-2"
                style={{ color: oz?.durum[odak] === "ariza" ? "#ff6b7a" : K.altinAcik, ["--tw-ring-color" as string]: K.altin }}
              >
                {MAKINELER[odak].kod}
              </button>
            </li>
          </ol>
        </nav>
      )}

      {/* etkin arıza bandı */}
      {arizaM && (
        <div
          role="alert"
          className={`absolute z-30 flex items-center gap-3 rounded-full py-1.5 pl-3 pr-2 backdrop-blur-md ${
            dar ? "left-3 right-3 top-[122px]" : `${zamanSerit ? "bottom-[128px]" : "bottom-[78px]"} max-w-[min(680px,calc(100%-48px))] -translate-x-1/2`
          } ${acik || (dar && anlatiGor) ? "hidden" : ""}`}
          style={{
            left: dar ? undefined : "50%",
            background: "linear-gradient(90deg, rgba(60,8,18,0.86), rgba(24,6,14,0.82))", border: `1px solid ${rgba(K.hata, 0.6)}`, boxShadow: `0 0 30px ${rgba(K.hata, 0.25)}`,
          }}
        >
          <span className={`relative grid h-6 w-6 shrink-0 place-items-center rounded-full ${azalt ? "" : "fabrika-alarm"}`} style={{ background: rgba(K.hata, 0.2) }}>
            <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden style={{ color: K.hata }}>
              <path d="M12 3l9.5 17h-19L12 3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M12 10v4.5M12 17.2v.3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </span>
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] tracking-[0.06em] md:text-[12px]">
            <span style={{ color: CAM_HATA }}>
              {arizaM.kod} · {arizaM.arizaKod}
            </span>{" "}
            <span style={{ color: K.metin }}>{arizaM.arizaMetin}</span>
            <span className="hidden md:inline" style={{ color: K.metinOrta }}>
              {" "}
              · {sure} · hat %{oz ? Math.round(oz.hiz * 100) : 100}
              {oz && oz.kuyruk > 0 ? ` · kuyruk ${oz.kuyruk}` : ""}
            </span>
          </span>
          {!dar && (
            <button
              type="button"
              onClick={() => ac(ariza)}
              className="hidden shrink-0 rounded-full px-3 py-1.5 font-mono text-[10.5px] tracking-[0.12em] transition-colors hover:bg-white/10 md:block"
              style={{ color: K.metin, border: `1px solid ${rgba(K.buz, 0.25)}` }}
            >
              İNCELE
            </button>
          )}
        </div>
      )}

      {/* olay akışı (geniş ekran) */}
      <div data-engel={turda ? undefined : ""} className="absolute bottom-5 left-6 hidden w-[340px] transition-opacity duration-500 motion-reduce:transition-none lg:block" style={{ opacity: turda ? 0 : acik ? 0.35 : 1 }}>
        <OlayAkisi oz={oz} />
      </div>

      {/* alt denetim: ipucu + arıza simülasyonu; dar ekranda varlık şeridi */}
      <div
        ref={altKap}
        className={`absolute flex flex-col items-center gap-2 ${dar ? "bottom-[26px] left-0 right-0" : "bottom-5 left-1/2 -translate-x-1/2"}`}
        style={{ opacity: dar && (acik || turda || arac !== null) ? 0 : 1, transition: azalt ? "none" : "opacity .4s" }}
        inert={dar && (acik || turda || arac !== null)}
      >
        <div className="hidden whitespace-nowrap font-mono text-[10.5px] tracking-[0.16em] md:block" style={{ color: K.metinSoluk, visibility: ariza >= 0 || turda || zamanSerit || acik ? "hidden" : "visible" }}>
          MAKİNEYE TIKLAYIN · SÜRÜKLEYİP DÖNDÜRÜN · TAB İLE GEZİNİN
        </div>
        <div
          className="flex items-center gap-1.5 rounded-full p-1.5 font-mono"
          style={{ ...CAM, border: `1px solid ${ariza >= 0 ? rgba(K.hata, 0.45) : rgba(K.camgobegi, 0.18)}` }}
        >
          <span className="hidden pl-2.5 pr-1 text-[10px] tracking-[0.16em] md:inline" style={{ color: K.metinSoluk }}>
            ARIZA SİMÜLASYONU
          </span>
          <label className="sr-only" htmlFor="fabrika-hedef">
            Arıza simülasyonu için varlık
          </label>
          <select
            id="fabrika-hedef"
            value={hedef}
            onChange={(e) => setHedef(Number(e.target.value))}
            className="h-8 rounded-full px-3 text-[11px] tracking-[0.06em] outline-none focus-visible:ring-2"
            style={{ color: K.metin, background: rgba(K.mavi, 0.18), border: `1px solid ${rgba(K.camgobegi, 0.22)}`, colorScheme: "dark", ["--tw-ring-color" as string]: K.altin }}
          >
            {MAKINELER.map((m, i) => (
              <option key={m.kod} value={i} style={{ background: K.zemin1, color: K.metin }}>
                {dar ? m.kod : `${m.kod} · ${m.ad}`}
              </option>
            ))}
          </select>
          {ariza === hedef ? (
            <button
              type="button"
              data-aksiyon="coz"
              onClick={coz}
              className="h-8 whitespace-nowrap rounded-full px-4 text-[11px] font-semibold tracking-[0.14em] transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ ...AKSIYON_COZ, outlineColor: K.neon }}
            >
              ÇÖZ
            </button>
          ) : (
            <button
              type="button"
              data-aksiyon="ariza"
              onClick={() => arizaBaslat(hedef)}
              className="relative h-8 overflow-hidden whitespace-nowrap rounded-full px-4 text-[11px] font-semibold tracking-[0.12em] transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ ...AKSIYON_ARIZA, outlineColor: K.hata }}
            >
              ARIZA SİMÜLE ET
            </button>
          )}
        </div>
        {dar && (
          <nav aria-label="Varlıklar" className="w-full">
            <ul className="flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]" data-lenis-prevent>
              {MAKINELER.map((m, i) => {
                const d = oz?.durum[i] ?? "calisiyor";
                return (
                  <li key={m.kod} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => ac(i)}
                      className="flex items-center gap-1.5 rounded-full px-3 py-2 font-mono text-[11px] tracking-[0.08em]"
                      style={{ color: d === "ariza" ? K.hata : K.metin, background: "rgba(4,16,36,0.78)", border: `1px solid ${d === "ariza" ? rgba(K.hata, 0.6) : rgba(K.camgobegi, 0.2)}` }}
                    >
                      <i className="h-1.5 w-1.5 rounded-full" style={{ background: DURUM_RENK[d] }} />
                      {m.kod}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      {/* açılış turu kartı ve arıza anlatısı */}
      {tur && (
        <TurKarti
          // yola çıkınca kart sönerken içerik bir sonraki durağa atlamasın: son varılan durak gösterilir
          durak={turGosterilen}
          gorunur={tur.elle || azalt || (tur.varildi && tur.durak < TUR.length)}
          oz={oz}
          dar={dar}
          azalt={azalt}
          elle={!!tur.elle || azalt}
          onAtla={turuBitir}
          onGit={turDurakGit}
        />
      )}
      {/* sahne araçları: ray, açılan dar panel / alt çekmece, zaman şeridi, ısı lejantı */}
      {rayGor && (
        <AracRayi arac={arac} onArac={aracDegis} isiAcik={isiMod !== null} senaryoDegisti={paramAnahtar(param) !== paramAnahtar(PARAM0)} gecmisMi={gecmisMi} ses={ses} onSes={sesDegis} dar={dar} />
      )}
      {rayGor && arac === "soru" && (
        <SoruKutusu
          dar={dar}
          cevap={soruCevap}
          onSor={soruSor}
          onKapat={() => {
            soruKapat();
            setArac(null);
          }}
        />
      )}
      {rayGor && arac === "isi" && (
        <AracPaneli baslik="ISI / VERİM HARİTASI" dar={dar} onKapat={() => setArac(null)}>
          <IsiSecim mod={isiMod} onMod={setIsiMod} />
          {isiMod && <IsiLejant mod={isiMod} className="mt-2.5" />}
        </AracPaneli>
      )}
      {rayGor && arac === "senaryo" && (
        <AracPaneli baslik="SENARYO · YA ŞÖYLE OLSAYDI" dar={dar} genis onKapat={() => setArac(null)}>
          <SenaryoPaneli param={param} onParam={paramDegis} once={olcum[paramAnahtar(PARAM0)] ?? null} sonra={olcum[paramAnahtar(param)] ?? null} olcuyor={!olcum[paramAnahtar(PARAM0)] || !olcum[paramAnahtar(param)]} />
        </AracPaneli>
      )}
      {rayGor && arac === "zaman" && dar && (
        <AracPaneli baslik="ZAMAN ÇİZELGESİ · SON 24 SAAT" dar onKapat={() => setArac(null)}>
          <ZamanSeridi dk={gecmisDk} oynat={oynat} arizalar={gecmisBilgi.arizalar} bitis={gecmisBilgi.bitis} dar onDk={gecmisGit} onOynat={oynatDegis} onCanli={canliyaDon} />
        </AracPaneli>
      )}
      {zamanSerit && (
        <div
          data-arac-panel
          className="absolute bottom-[78px] left-1/2 z-30 w-[min(680px,calc(100%-200px))] -translate-x-1/2 rounded-full px-2 py-1 backdrop-blur-md"
          style={{ background: "rgba(4,16,36,0.72)", border: `1px solid ${rgba(gecmisMi ? K.altin : K.camgobegi, 0.28)}` }}
        >
          <ZamanSeridi dk={gecmisDk} oynat={oynat} arizalar={gecmisBilgi.arizalar} bitis={gecmisBilgi.bitis} dar={false} onDk={gecmisGit} onOynat={oynatDegis} onCanli={canliyaDon} onKapat={() => aracDegis(arac ?? "zaman")} />
        </div>
      )}
      {rayGor && isiMod && arac !== "isi" && (
        <div
          className={`pointer-events-none absolute z-20 rounded-full px-3 py-1.5 ${dar ? (arac ? "hidden" : "left-3 top-[176px]") : "bottom-[100px] right-[76px]"}`}
          style={CAM}
        >
          <IsiLejant mod={isiMod} />
        </div>
      )}

      {anlatiGor && <ArizaKarti i={anlati.i} adim={anlati.adim} sure={sure} oz={oz} dar={dar} azalt={azalt} onCoz={coz} />}

      {glYok && (
        <div
          className="pointer-events-none absolute bottom-[132px] left-1/2 -translate-x-1/2 rounded-full px-3 py-1 font-mono text-[10px] tracking-[0.12em] md:bottom-24"
          style={{ color: K.metinOrta, border: `1px solid ${rgba(K.camgobegi, 0.2)}`, background: "rgba(4,16,36,0.7)" }}
        >
          2B PLAN GÖRÜNÜMÜ · WebGL KULLANILAMIYOR
        </div>
      )}

      {/* telemetri paneli: masaüstünde sağda cam panel, dar ekranda alttan çekmece */}
      <section
        id="fabrika-panel"
        data-fabrika-panel
        role="dialog"
        aria-modal="false"
        aria-labelledby="fabrika-panel-baslik"
        inert={!acik}
        className={`absolute z-40 flex flex-col backdrop-blur-xl ${
          dar ? "inset-x-0 bottom-0 h-[58%] rounded-t-2xl px-4 pb-8 pt-2" : "bottom-[72px] right-6 top-[90px] rounded-2xl p-5"
        }`}
        style={{
          width: dar ? undefined : `min(${PANEL_W}px, 40vw)`,
          background: "linear-gradient(160deg, rgba(10,37,64,0.8), rgba(3,12,28,0.88))",
          border: `1px solid ${gosterilen !== null && ariza === gosterilen ? rgba(K.hata, 0.45) : rgba(K.camgobegi, 0.2)}`,
          boxShadow: `0 30px 80px rgba(0,0,0,0.45), inset 0 1px 0 ${rgba(K.buz, 0.08)}`,
          transform: acik ? "none" : dar ? "translateY(105%)" : "translateX(calc(100% + 40px))",
          opacity: acik ? 1 : 0,
          transition: azalt ? "none" : "transform .7s cubic-bezier(.2,.8,.2,1), opacity .5s ease",
        }}
      >
        {!dar &&
          ["left-0 top-0 border-l border-t", "right-0 top-0 border-r border-t", "left-0 bottom-0 border-l border-b", "right-0 bottom-0 border-r border-b"].map((c) => (
            <i key={c} className={`pointer-events-none absolute h-4 w-4 ${c}`} style={{ borderColor: K.altin, margin: -1 }} aria-hidden />
          ))}
        {dar && <i className="mx-auto mb-2 block h-1 w-10 shrink-0 rounded-full" style={{ background: rgba(K.buz, 0.3) }} aria-hidden />}
        {/* üstte tarama çizgisi: panelin canlı veri aldığını gösterir */}
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px overflow-hidden" aria-hidden>
          <i className="fabrika-tara block h-full w-full" style={{ background: `linear-gradient(90deg, transparent, ${K.camgobegi}, transparent)` }} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-color:rgba(95,200,255,0.25)_transparent] [scrollbar-width:thin]" data-lenis-prevent>
          {gosterilen !== null && (
            <FabrikaPaneli i={gosterilen} oz={oz} azalt={azalt} dar={dar} baslikRef={baslik} onKapat={kapat} onGez={gez} onAriza={arizaBaslat} onCoz={coz} />
          )}
        </div>
      </section>

      <span className="sr-only" aria-live="polite">
        {gosterilen !== null && acik ? `${MAKINELER[gosterilen].ad} telemetri paneli açıldı.` : ""}
      </span>
    </div>
  );
}

const ARIZA_NABIZ_STIL = `@media (prefers-reduced-motion: no-preference){.fab-ariza-nabiz{animation:fabNabiz 1.3s ease-in-out infinite}}@keyframes fabNabiz{0%,100%{filter:brightness(.7)}50%{filter:brightness(1.25)}}`;

/** Gerçekçi modeller inip derlenene kadar sahnenin üstünü kapatır; bitince yumuşakça kaybolur. */
function YuklemeEkrani({ yuzde }: { yuzde: number | null }) {
  const [gorunur, setGorunur] = useState(true);
  const acik = yuzde !== null;
  useEffect(() => {
    if (acik) return setGorunur(true);
    const t = window.setTimeout(() => setGorunur(false), 700);
    return () => window.clearTimeout(t);
  }, [acik]);
  if (!gorunur) return null;
  const y = yuzde ?? 100;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={acik ? `Fabrika yükleniyor, yüzde ${y}` : "Fabrika hazır"}
      className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-5 transition-opacity duration-700"
      style={{
        opacity: acik ? 1 : 0,
        pointerEvents: acik ? "auto" : "none",
        background: `radial-gradient(120% 100% at 50% 40%, ${K.lacivert} 0%, ${K.zemin1} 50%, ${K.zemin0} 100%)`,
      }}
    >
      {/*
        Blender'da kendi montaj robotumuzdan render edilen döngü. Video, sahne derlenirken ana iş parçacığı kilitlense de
        akmaya devam eder (çözme ve kompozisyon ayrı iş parçacığında); WebGL ile çizilen bir yükleyici o sırada donardı
      */}
      <div className="relative -mb-6 h-[260px] w-[260px] md:h-[340px] md:w-[340px]" aria-hidden>
        <video
          className="h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          poster="/yukleme/robot.webp"
          style={{
            maskImage: "radial-gradient(closest-side at 50% 60%, black 50%, transparent 92%)",
            WebkitMaskImage: "radial-gradient(closest-side at 50% 60%, black 50%, transparent 92%)",
          }}
        >
          <source src="/yukleme/robot.webm" type="video/webm" />
          <source src="/yukleme/robot.mp4" type="video/mp4" />
        </video>
      </div>
      <p className="font-mono text-[11px] uppercase tracking-[0.3em]" style={{ color: K.camgobegi }}>
        Dijital İkiz · Hat-3
      </p>
      <h1 className="font-display text-4xl font-semibold md:text-5xl" style={{ color: K.metin }}>
        Akıllı Fabrika
      </h1>
      <div className="h-1 w-56 overflow-hidden rounded-full md:w-72" style={{ background: rgba(K.camgobegi, 0.15) }}>
        <div
          className="h-full rounded-full transition-[width] duration-500 ease-out"
          style={{ width: `${Math.max(6, y)}%`, background: `linear-gradient(90deg, ${K.mavi}, ${K.camgobegi})` }}
        />
      </div>
      <p className="font-mono text-xs tabular-nums" style={{ color: K.metinOrta }}>
        {y < 85 ? "Modeller yükleniyor" : "Sahne hazırlanıyor"} · %{y}
      </p>
    </div>
  );
}

/**
 * Fiziksel / dijital ikiz perdesi: kapalıyken küçük bir anahtar; açıkken tam boy dikey çizgi ve sürüklenen tutamak.
 * Tutamağın sağı aynı sahnenin dijital ikiz çizimidir (motor `perde`). Ok tuşlarıyla da kayar.
 */
function IkizPerdesi({ x, onX, gizli }: { x: number | null; onX: (x: number | null) => void; gizli: boolean }) {
  const kok = useRef<HTMLDivElement | null>(null);
  const surukle = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const el = kok.current?.parentElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const hedef = e.currentTarget as HTMLElement;
    hedef.setPointerCapture(e.pointerId);
    const git = (cx: number) => onX(Math.min(0.92, Math.max(0.08, (cx - r.left) / r.width)));
    git(e.clientX);
    const hareket = (ev: PointerEvent) => git(ev.clientX);
    const bitir = () => {
      hedef.removeEventListener("pointermove", hareket);
      hedef.removeEventListener("pointerup", bitir);
      hedef.removeEventListener("pointercancel", bitir);
    };
    hedef.addEventListener("pointermove", hareket);
    hedef.addEventListener("pointerup", bitir);
    hedef.addEventListener("pointercancel", bitir);
  };
  return (
    <div ref={kok} className="contents">
      <button
        type="button"
        aria-pressed={x !== null}
        aria-label={x !== null ? "Perdeyi kapat" : "Fiziksel ve dijital ikiz perdesi"}
        onClick={() => onX(x === null ? 0.5 : null)}
        className="absolute left-4 top-[178px] z-30 flex items-center gap-2 rounded-full p-2 font-mono text-[11px] md:px-3 md:py-1.5 uppercase tracking-[0.14em] transition-opacity duration-300 md:left-6 md:top-[214px]"
        style={{
          opacity: gizli ? 0 : 1,
          pointerEvents: gizli ? "none" : "auto",
          color: x !== null ? "#03122a" : K.metin,
          background: x !== null ? K.altinAcik : rgba(K.lacivert, 0.82),
          border: `1px solid ${x !== null ? K.altinAcik : rgba(K.camgobegi, 0.3)}`,
          backdropFilter: "blur(8px)",
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4" />
        </svg>
        <span className="hidden md:inline">{x !== null ? "Perdeyi kapat" : "Fiziksel | Dijital"}</span>
      </button>
      {x !== null && (
        <div className="pointer-events-none absolute inset-y-0 z-20" style={{ left: `${x * 100}%`, opacity: gizli ? 0 : 1 }}>
          <div className="absolute inset-y-0 -left-px w-0.5" style={{ background: `linear-gradient(${rgba(K.altinAcik, 0)}, ${K.altinAcik} 20%, ${K.altinAcik} 80%, ${rgba(K.altinAcik, 0)})`, boxShadow: `0 0 18px ${rgba(K.altin, 0.8)}` }} />
          <span className="absolute top-[84px] right-3 whitespace-nowrap font-mono text-[10px] tracking-[0.22em] md:top-[96px]" style={{ color: K.metin, textShadow: "0 1px 6px rgba(2,8,20,0.9)" }}>
            FİZİKSEL
          </span>
          <span className="absolute top-[84px] left-3 whitespace-nowrap font-mono text-[10px] tracking-[0.22em] md:top-[96px]" style={{ color: K.camgobegi, textShadow: "0 1px 6px rgba(2,8,20,0.9)" }}>
            DİJİTAL İKİZ
          </span>
          <button
            type="button"
            aria-label="Perdeyi kaydır"
            onPointerDown={surukle}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") onX(Math.max(0.08, x - 0.04));
              if (e.key === "ArrowRight") onX(Math.min(0.92, x + 0.04));
            }}
            className="pointer-events-auto absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 cursor-ew-resize touch-none items-center justify-center rounded-full"
            style={{ background: K.altinAcik, color: "#1a1003", boxShadow: `0 0 0 4px ${rgba(K.altin, 0.25)}, 0 6px 20px rgba(0,0,0,0.5)` }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
              <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

/** sol düğme yığınındaki görünüm anahtarları (perde, sunum ile aynı biçim) */
function SolDugme({ ust, acik, gizli, onClick, etiket, children }: { ust: string; acik: boolean; gizli: boolean; onClick: () => void; etiket: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={acik}
      aria-label={etiket}
      onClick={onClick}
      className={`absolute left-4 ${ust} z-30 flex items-center gap-2 rounded-full p-2 font-mono text-[11px] md:px-3 md:py-1.5 uppercase tracking-[0.14em] transition-opacity duration-300 md:left-6`}
      style={{
        opacity: gizli ? 0 : 1,
        pointerEvents: gizli ? "none" : "auto",
        color: acik ? "#03122a" : K.metin,
        background: acik ? K.altinAcik : rgba(K.lacivert, 0.82),
        border: `1px solid ${acik ? K.altinAcik : rgba(K.camgobegi, 0.3)}`,
        backdropFilter: "blur(8px)",
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        {children}
      </svg>
      <span className="hidden md:inline">{etiket}</span>
    </button>
  );
}
