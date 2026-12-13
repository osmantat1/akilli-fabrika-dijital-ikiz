/**
 * Akıllı Fabrika simülasyonu: çizimden bağımsız, yalnız sayı tutar. 3D motor her karede buradan okur, arayüz
 * saniyede birkaç kez `ozet()` alır.
 *
 * Akış: CNC belirli aralıkla parça çıkarır; parçalar bantta ilerler, her istasyonda işlem süresi kadar durur ve
 * önündeki parçaya en fazla `ARALIK` kadar yaklaşır (birikme kendiliğinden oluşur). Paketleme biten parçayı koliye
 * çevirip tampon masaya koyar; masa doluysa paketleme bekler. AGV masadan koli alıp depo ağzına götürür, istif vinci
 * kolileri raflara yerleştirir ve ara ara sevkiyat için raf boşaltır.
 *
 * Arıza: seçilen varlık durur, hat güvenli hıza (%45) iner, sensör değerleri arıza profiline kayar, olay akışına
 * zamanlı uyarılar düşer. Arıza zinciri gerçekçi yayılır: robot durursa önünde kuyruk birikir ve CNC bloke olur;
 * AGV ya da depo durursa önce tampon masa, sonra paketleme, sonra hat dolar.
 *
 * Senaryo parametreleri (`param`): bant hızı çarpanı hem bandı hem CNC besleme temposunu ölçekler; ROB-02'ye ikinci
 * robot eklenince montaj istasyonu iki kat hızlı işler; vardiya sayısı kullanılabilirliği (bakım penceresi) değiştirir.
 * Darboğaz, aynı parametrelerden istasyon çevrim sürelerinin (işlem + aktarma) en uzunu olarak hesaplanır.
 *
 * Ekip ve lojistik (`fabrika-ekip.ts`): arıza "bakım ekibi yönlendirildi" adımına gelince teknisyen yola çıkar; arıza
 * ancak teknisyen onarımı bitirince çözülür (`cozIste` öneriyi onaylar, onarımı kısaltır). Makine sağlığı sürekli
 * aşınır, arıza çözülünce kısmen toparlar. Depoya gelen koliler beşerli paletlenir; raflar periyodik tır
 * sevkiyatıyla boşalır (vinç indirir, transpalet tıra taşır).
 *
 * Geçmiş oynatma (`gecmisAyarla`): seçilen anın arızası canlı arızanın yerine geçer (olay akışına yazılmadan); fiziksel
 * hat o arızayla çalışır, KPI'lar geçmiş kaydından gelir. Canlıya dönünce kullanıcının arızası geri yüklenir.
 */
import {
  AGV_BOSALT,
  AGV_HIZ,
  AGV_I,
  AGV_ROTA,
  AGV_YUKLE,
  ARALIK,
  BANT_HIZ,
  CNC_ARALIK,
  DEPO,
  DEPO_I,
  DEPO_YUVA,
  GUVENLI_HIZ,
  ISTASYONLAR,
  MAKINELER,
  N_MAKINE,
  TABAN_YUK_KW,
  TAMPON,
  depoYuva,
  saat,
  type Durum,
} from "./fabrika-veri";
import { SEVK_SURE, Saglik, Sevkiyat, TP_AL, TP_PARK, TP_TIR, Teknisyen, Transpalet } from "./fabrika-ekip";

export type Urun = { id: number; s: number; asama: number; islemde: boolean; islem: number };
export type KoliFaz = "serit" | "tampon" | "agv" | "bosalt";
export type Koli = { id: number; faz: KoliFaz; t: number; yuva: number; agvYuva: number };
export type Seviye = "BİLGİ" | "UYARI" | "ARIZA" | "TAMAM";
export type Olay = { id: number; zaman: string; seviye: Seviye; kod: string; metin: string };

export type SimParam = { bant: number; rob2: boolean; vardiya: 1 | 2 | 3 };
export const PARAM0: SimParam = { bant: 1, rob2: false, vardiya: 2 };
/** dakikalık geçmiş kaydı (son 24 saat) */
export type GecmisKare = { ariza: number; etki: number; hiz: number; uretimSa: number; oee: number; enerji: number; toplam: number };

/** istasyon başına çevrim süresi (sn): CNC besleme ve her istasyon için işlem + bir sonraki parçanın yanaşması */
export function cevrimler(p: SimParam, hiz = 1) {
  const islemHiz = 0.4 + 0.6 * hiz;
  const aktar = ARALIK / (BANT_HIZ * hiz * p.bant);
  const c = [CNC_ARALIK / (hiz * p.bant)];
  for (const st of ISTASYONLAR) c.push(st.sure / (islemHiz * (st.makine === 2 && p.rob2 ? 2 : 1)) + aktar);
  return c;
}
/** çevrim dizisindeki sıra → makine indeksi */
export const CEVRIM_MAKINE = [0, ...ISTASYONLAR.map((s) => s.makine)];
const VARDIYA_KAYIP = { 1: -0.02, 2: 0, 3: 0.025 } as const;

export const ORNEK = 48;
const ORNEK_DT = 0.5;
const PENCERE = 30;

type VincGorev = { tip: "koy" | "al"; yuva: number };

/** AGV rotası uzunlukları */
const ROTA_UZ: number[] = [];
const ROTA_TOP: number[] = [0];
for (let i = 0; i < AGV_ROTA.length; i++) {
  const a = AGV_ROTA[i], b = AGV_ROTA[(i + 1) % AGV_ROTA.length];
  ROTA_UZ.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
  ROTA_TOP.push(ROTA_TOP[i] + ROTA_UZ[i]);
}
export const ROTA_L = ROTA_TOP[AGV_ROTA.length];
const DURAK = [ROTA_TOP[AGV_YUKLE], ROTA_TOP[AGV_BOSALT]];

/** rota parametresinden konum ve yön */
export function rotaNokta(u: number) {
  u = ((u % ROTA_L) + ROTA_L) % ROTA_L;
  let i = 0;
  while (i < AGV_ROTA.length - 1 && u > ROTA_TOP[i + 1]) i++;
  const a = AGV_ROTA[i], b = AGV_ROTA[(i + 1) % AGV_ROTA.length];
  const k = (u - ROTA_TOP[i]) / ROTA_UZ[i];
  return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yon: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) };
}

/** küçük deterministik rastgele: aynı tohumla aynı tesis açılır */
function tohumlu(t: number) {
  let s = t >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class FabrikaSim {
  t = 0;
  hiz = 1;
  /** önden arkaya sıralı (0 = en önde) */
  urunler: Urun[] = [];
  ist = ISTASYONLAR.map(() => ({ urun: -1, ilerleme: 0, bos: 0, bloke: false }));
  cnc = { sayac: 1.8, bloke: false, isliyor: true };
  koliler: Koli[] = [];
  agv = { u: 0, bekle: 0, durak: 0, x: AGV_ROTA[0][0], z: AGV_ROTA[0][1], yon: Math.PI / 2, hareket: false };
  depo = {
    dolu: new Uint8Array(DEPO_YUVA),
    bekleyen: 0,
    gorevler: [] as VincGorev[],
    vinc: { z: 1.5, y: 0.6, bekle: 0, gorev: null as VincGorev | null },
    /** paletlenmeyi bekleyen koli (5 koli = 1 palet) */
    paletKoli: 0,
  };
  teknisyen = new Teknisyen();
  saglik = new Saglik();
  sevkiyat = new Sevkiyat();
  transpalet = new Transpalet();
  ariza = -1;
  arizaT = 0;
  private arizaAdim = 0;
  param: SimParam = { ...PARAM0 };
  gecmis: GecmisKare | null = null;
  private canliAriza = -1;
  etki = new Float32Array(N_MAKINE);
  yuk = new Float32Array(N_MAKINE).fill(1);
  durum: Durum[] = MAKINELER.map(() => "calisiyor");
  deger = MAKINELER.map((m) => Float32Array.from(m.sensorler.map((x) => x.taban)));
  /** her varlık için 5 kanal (4 sensör + OEE), ORNEK uzunluğunda halka tampon */
  tarih = MAKINELER.map(() => Array.from({ length: 5 }, () => new Float32Array(ORNEK)));
  tesisTarih = { uretim: new Float32Array(ORNEK), oee: new Float32Array(ORNEK), enerji: new Float32Array(ORNEK) };
  ornekI = 0;
  private ornekSayac = 0;
  oee = MAKINELER.map((m) => ({ a: m.oee[0], p: m.oee[1], q: m.oee[2], oee: m.oee[0] * m.oee[1] * m.oee[2] }));
  olaylar: Olay[] = [];
  private olayId = 0;
  private tamamlanan: number[] = [];
  uretimSa = 1500;
  toplam = 41_720;
  enerji = 0;
  private id = 0;
  private rnd = tohumlu(7);
  private faz = MAKINELER.map((_, i) => [i * 1.7, i * 2.3 + 1, i * 0.9 + 2, i * 3.1]);

  constructor() {
    for (let i = 0; i < DEPO_YUVA; i++) this.depo.dolu[i] = this.rnd() < 0.6 ? 1 : 0;
    const simdi = Date.now();
    this.olay("BİLGİ", "SİSTEM", "Vardiya B başladı · 7 varlık çevrimiçi", simdi - 4 * 60_000);
    this.olay("TAMAM", "PAK-01", "Planlı bakım tamamlandı · tutkal nozulu", simdi - 3 * 60_000);
    this.olay("BİLGİ", "DEP-01", "Rampa 1 boş · sonraki tır bekleniyor", simdi - 70_000);
  }

  olay(seviye: Seviye, kod: string, metin: string, zaman = Date.now()) {
    this.olaylar.unshift({ id: this.olayId++, zaman: saat(new Date(zaman)), seviye, kod, metin });
    if (this.olaylar.length > 12) this.olaylar.length = 12;
  }

  /** açılışta boş hat görünmesin: tesisi sessizce birkaç dakika çalıştır */
  isit(sn: number) {
    const sessiz = this.olaylar.length;
    for (let x = 0; x < sn * 30; x++) this.adim(1 / 30);
    this.olaylar.length = sessiz;
  }

  /** darboğaz: en uzun çevrim süreli istasyonun makine indeksi */
  darbogaz() {
    const c = cevrimler(this.param);
    let en = 0;
    for (let k = 1; k < c.length; k++) if (c[k] > c[en]) en = k;
    return CEVRIM_MAKINE[en];
  }

  /** geçmiş anı oynat (null = canlı). ani: zaman çizelgesinde atlandı, arıza etkisi o anın düzeyine hemen gelir */
  gecmisAyarla(k: GecmisKare | null, ani = false) {
    if (k && !this.gecmis) this.canliAriza = this.ariza;
    if (!k) {
      if (this.gecmis) this.ariza = this.canliAriza;
      this.gecmis = null;
      return;
    }
    this.gecmis = k;
    if (this.ariza !== k.ariza) this.arizaT = 0;
    this.ariza = k.ariza;
    if (ani) {
      this.hiz = k.hiz;
      for (let i = 0; i < N_MAKINE; i++) this.etki[i] = i === k.ariza ? k.etki : 0;
    }
  }

  arizaBaslat(i: number) {
    if (this.ariza === i) return;
    if (this.ariza >= 0) this.coz();
    this.ariza = i;
    this.arizaT = 0;
    this.arizaAdim = 0;
    const m = MAKINELER[i];
    this.olay("ARIZA", m.kod, `${m.arizaKod} · ${m.arizaMetin}`);
  }

  /** arızayı hemen çözer (teknisyen onarımı bitince ya da başka arıza başlatılınca) */
  coz() {
    if (this.ariza < 0) return;
    const m = MAKINELER[this.ariza];
    this.olay("TAMAM", m.kod, `${m.arizaKod} giderildi · hat normal hıza dönüyor`);
    if (!this.gecmis) this.saglik.onar(this.ariza);
    this.ariza = -1;
    this.teknisyen.don();
  }

  /** öneri onaylandı: teknisyen yolda değilse gönderilir, onarım kısa sürer; çözüm teknisyen bitirince gelir */
  cozIste() {
    const ar = this.ariza;
    if (ar < 0) return;
    if (this.gecmis) return this.coz();
    const tk = this.teknisyen;
    if (tk.hedef !== ar || tk.faz === "us" || tk.faz === "donuyor") tk.gonder(ar, this.agv);
    if (!tk.onay) {
      tk.onay = true;
      this.olay("BİLGİ", MAKINELER[ar].kod, tk.faz === "tamir" ? "Öneri onaylandı · teknisyen uyguluyor" : `Öneri onaylandı · teknisyen yolda, ~${Math.max(1, Math.round(tk.eta))} sn`);
    }
  }

  /** arızalı istasyonun önünde bekleyen ürün sayısı */
  kuyruk() {
    const a = this.ariza;
    if (a < 0) return 0;
    if (a === 0) return 0;
    const k = ISTASYONLAR.findIndex((s) => s.makine === a);
    if (k >= 0) return this.urunler.filter((u) => u.asama === k).length;
    return this.urunler.filter((u) => u.asama === ISTASYONLAR.length - 1).length;
  }

  tamponSay() {
    let n = 0;
    for (const k of this.koliler) if (k.faz === "serit" || k.faz === "tampon") n++;
    return n;
  }

  adim(dt: number) {
    if (dt <= 0) return;
    this.t += dt;
    const ar = this.ariza;
    this.hiz += ((ar >= 0 ? GUVENLI_HIZ : 1) - this.hiz) * (1 - Math.exp(-dt * 1.2));
    const P = this.param;
    const v = BANT_HIZ * this.hiz * P.bant;
    const islemHiz = 0.4 + 0.6 * this.hiz;

    /* ---- bant ve istasyonlar ---- */
    for (const s of this.ist) {
      s.urun = -1;
      s.bloke = false;
    }
    let cikan = -1;
    for (let i = 0; i < this.urunler.length; i++) {
      const u = this.urunler[i];
      if (u.islemde) {
        const st = ISTASYONLAR[u.asama];
        const ist = this.ist[u.asama];
        ist.urun = u.id;
        ist.bos = 0;
        if (st.makine !== ar) u.islem = Math.min(st.sure, u.islem + dt * islemHiz * (st.makine === 2 && P.rob2 ? 2 : 1));
        ist.ilerleme = u.islem / st.sure;
        if (u.islem >= st.sure) {
          const son = u.asama === ISTASYONLAR.length - 1;
          if (son && this.tamponSay() >= TAMPON.kapasite) {
            ist.bloke = true;
            continue;
          }
          u.islemde = false;
          u.asama++;
          if (son) cikan = i;
        }
        continue;
      }
      let sinir = i > 0 ? this.urunler[i - 1].s - ARALIK : Infinity;
      const dur = u.asama < ISTASYONLAR.length ? ISTASYONLAR[u.asama].s : Infinity;
      sinir = Math.min(sinir, dur);
      if (u.s < sinir) u.s = Math.min(sinir, u.s + v * dt);
      if (u.asama < ISTASYONLAR.length && u.s >= dur - 1e-4) {
        u.islemde = true;
        u.islem = 0;
      }
    }
    if (cikan >= 0) {
      this.urunler.splice(cikan, 1);
      this.koliEkle();
      this.tamamlanan.push(this.t);
      this.toplam++;
    }
    for (const s of this.ist) if (s.urun < 0) s.bos += dt;

    /* ---- CNC ---- */
    const sonUrun = this.urunler[this.urunler.length - 1];
    const yer = !sonUrun || sonUrun.s > ARALIK;
    if (ar !== 0) this.cnc.sayac = Math.min(CNC_ARALIK, this.cnc.sayac + dt * this.hiz * P.bant);
    this.cnc.bloke = this.cnc.sayac >= CNC_ARALIK && !yer;
    this.cnc.isliyor = ar !== 0 && !this.cnc.bloke;
    if (this.cnc.sayac >= CNC_ARALIK && yer && ar !== 0) {
      this.cnc.sayac = 0;
      this.urunler.push({ id: this.id++, s: 0, asama: 0, islemde: false, islem: 0 });
    }

    /* ---- koliler, AGV, depo, ekip ---- */
    this.koliAdim(dt);
    this.agvAdim(dt);
    this.depoAdim(dt);
    this.ekipAdim(dt);

    /* ---- durumlar ---- */
    for (let i = 0; i < N_MAKINE; i++) {
      let d: Durum = "calisiyor";
      if (i === ar) d = "ariza";
      else if (i === 0) d = this.cnc.bloke ? "bekliyor" : "calisiyor";
      else if (i === AGV_I) d = this.agv.hareket || this.agv.bekle < 6 ? "calisiyor" : "bekliyor";
      else if (i === DEPO_I) d = "calisiyor";
      else {
        const k = ISTASYONLAR.findIndex((s) => s.makine === i);
        const s = this.ist[k];
        d = s.bloke || s.bos > 1.3 ? "bekliyor" : "calisiyor";
      }
      this.durum[i] = d;
      this.etki[i] = i === ar ? this.etki[i] + (1 - this.etki[i]) * (1 - Math.exp(-dt * 0.45)) : this.etki[i] * Math.exp(-dt * 0.6);
      this.yuk[i] += ((d === "calisiyor" ? 1 : 0) - this.yuk[i]) * (1 - Math.exp(-dt * 1.5));
    }

    /* ---- sensörler ve OEE ---- */
    const t = this.t;
    let guc = 0;
    const hizN = (this.hiz - GUVENLI_HIZ) / (1 - GUVENLI_HIZ);
    for (let i = 0; i < N_MAKINE; i++) {
      const m = MAKINELER[i];
      const e = this.etki[i], y = this.yuk[i], f = this.faz[i];
      for (let j = 0; j < 4; j++) {
        const sn = m.sensorler[j];
        let hedef = sn.taban * (1 + (sn.ariza - 1) * e);
        if (j === 2) hedef *= 0.08 + 0.92 * y;
        if (j === 3) hedef *= 0.35 + 0.65 * y;
        const dalga = 0.6 * Math.sin(t * (0.7 + j * 0.31) + f[j]) + 0.4 * Math.sin(t * (1.9 + j * 0.17) + f[j] * 2.3);
        let n = sn.oynama * dalga;
        if (j === 1) n += sn.oynama * e * 2.2 * Math.sin(t * 11 + f[j]);
        // sıcaklık ataletli: değer hedefe yavaş yaklaşır
        const k = j === 0 ? 0.6 : 3;
        this.deger[i][j] += (hedef + n - this.deger[i][j]) * (1 - Math.exp(-dt * k));
      }
      guc += this.deger[i][3];
      const o = this.oee[i];
      const a = m.oee[0] - 0.4 * e - VARDIYA_KAYIP[P.vardiya];
      const p = m.oee[1] * (0.55 + 0.45 * hizN) * (0.62 + 0.38 * y);
      // hızlandırılmış bantta kalite istasyonu daha çok ürünü sınırda geçirir
      const q = m.oee[2] - (i === 3 ? 0.07 * e + 0.04 * Math.max(0, P.bant - 1) : 0.004 * e) - 0.002 * (0.5 + 0.5 * Math.sin(t * 0.21 + i));
      const r = 1 - Math.exp(-dt * 1.2);
      o.a += (a - o.a) * r;
      o.p += (p - o.p) * r;
      o.q += (q - o.q) * r;
      o.oee = o.a * o.p * o.q;
    }
    this.enerji = TABAN_YUK_KW + guc + 2.5 * Math.sin(t * 0.37);

    /* üretim hızı: son 30 sn'deki tamamlanan */
    while (this.tamamlanan.length && this.tamamlanan[0] < t - PENCERE) this.tamamlanan.shift();
    const anlik = t > PENCERE ? (this.tamamlanan.length / PENCERE) * 3600 : 1500;
    this.uretimSa += (anlik - this.uretimSa) * (1 - Math.exp(-dt * 0.5));

    /* ---- örnekleme ---- */
    this.ornekSayac += dt;
    while (this.ornekSayac >= ORNEK_DT) {
      this.ornekSayac -= ORNEK_DT;
      const k = this.ornekI;
      for (let i = 0; i < N_MAKINE; i++) {
        for (let j = 0; j < 4; j++) this.tarih[i][j][k] = this.deger[i][j];
        this.tarih[i][4][k] = this.oee[i].oee * 100;
      }
      this.tesisTarih.uretim[k] = this.uretimSa;
      this.tesisTarih.oee[k] = this.tesisOee() * 100;
      this.tesisTarih.enerji[k] = this.enerji;
      this.ornekI = (k + 1) % ORNEK;
    }

    /* ---- arıza senaryosu: zamanlı olaylar (geçmiş oynatılırken olay yazılmaz) ---- */
    if (ar >= 0 && !this.gecmis) {
      this.arizaT += dt;
      const m = MAKINELER[ar];
      if (this.arizaAdim === 0 && this.arizaT > 1.2) {
        this.arizaAdim = 1;
        this.olay("UYARI", "HAT-3", "Hat güvenli moda alındı · bant hızı %45");
      }
      if (this.arizaAdim === 1 && this.arizaT > 3.6) {
        this.arizaAdim = 2;
        const tk = this.teknisyen;
        if (tk.hedef !== ar || tk.faz === "us" || tk.faz === "donuyor") tk.gonder(ar, this.agv);
        this.olay("BİLGİ", m.kod, `Teknisyen yönlendirildi · tahmini varış ${Math.max(1, Math.round(tk.eta))} sn`);
      }
      if (this.arizaAdim === 2) {
        const q = this.kuyruk();
        if (ar === AGV_I || ar === DEPO_I) {
          if (this.tamponSay() >= TAMPON.kapasite) {
            this.arizaAdim = 3;
            this.olay("UYARI", "PAK-01", "Tampon masa doldu · paketleme bekliyor");
          }
        } else if (ar === 0 ? this.urunler.length < 4 : q >= 4) {
          this.arizaAdim = 3;
          this.olay("UYARI", ar === 0 ? "HAT-3" : m.kod, ar === 0 ? "Bant boşalıyor · istasyonlar parça bekliyor" : `Kuyruk birikimi: ${q} ürün ${m.kod} önünde`);
        }
      }
    }
  }

  /** ana sensörün (sıcaklık) tabandan limite doğru konumu 0-1: aşınmayı hızlandırır */
  private sapma(i: number) {
    const sn = MAKINELER[i].sensorler[0];
    if (sn.limit === undefined) return 0;
    return Math.min(1, Math.max(0, (this.deger[i][0] - sn.taban) / Math.max(1e-3, sn.limit - sn.taban)));
  }

  private ekipAdim(dt: number) {
    if (this.teknisyen.adim(dt) && this.ariza >= 0 && !this.gecmis) this.coz();
    this.saglik.adim(dt, (i) => this.sapma(i), this.gecmis ? -1 : this.ariza);
    this.sevkiyatAdim(dt);
  }

  tesisOee() {
    let s = 0;
    for (const o of this.oee) s += o.oee;
    return s / N_MAKINE;
  }

  private koliEkle() {
    const kullanilan = new Set<number>();
    for (const k of this.koliler) if (k.faz === "serit" || k.faz === "tampon") kullanilan.add(k.yuva);
    let yuva = 0;
    while (kullanilan.has(yuva)) yuva++;
    this.koliler.push({ id: this.id++, faz: "serit", t: 0, yuva, agvYuva: -1 });
  }

  private koliAdim(dt: number) {
    for (const k of this.koliler) {
      if (k.faz === "serit") {
        k.t += dt / 0.9;
        if (k.t >= 1) {
          k.t = 1;
          k.faz = "tampon";
        }
      } else if (k.faz === "agv" || k.faz === "bosalt") {
        k.t = Math.min(1, k.t + dt / (k.faz === "agv" ? 0.8 : 1.1));
      }
    }
  }

  private agvAdim(dt: number) {
    const a = this.agv;
    if (this.ariza === AGV_I) {
      a.hareket = false;
      return;
    }
    if (a.durak >= 0) {
      a.hareket = false;
      a.bekle += dt;
      if (a.durak === 0) {
        const yuklu = this.koliler.filter((k) => k.faz === "agv");
        if (!yuklu.length) {
          const masa = this.koliler.filter((k) => k.faz === "tampon");
          if (masa.length >= 3 || (masa.length >= 1 && a.bekle > 5)) {
            masa.forEach((k, i) => {
              k.faz = "agv";
              k.t = 0;
              k.agvYuva = i;
            });
            a.bekle = 0;
          }
        } else if (yuklu.every((k) => k.t >= 1) && a.bekle > 0.9) {
          a.durak = -1;
          a.bekle = 0;
        }
      } else {
        if (this.ariza === DEPO_I) return;
        const yuklu = this.koliler.filter((k) => k.faz === "agv" || k.faz === "bosalt");
        if (yuklu.some((k) => k.faz === "agv")) {
          for (const k of yuklu) {
            k.faz = "bosalt";
            k.t = 0;
          }
          a.bekle = 0;
        } else if (!yuklu.length || (yuklu.every((k) => k.t >= 1) && a.bekle > 1.1)) {
          this.depo.bekleyen += yuklu.length;
          this.koliler = this.koliler.filter((k) => k.faz !== "bosalt");
          a.durak = -1;
          a.bekle = 0;
        }
      }
      return;
    }
    a.hareket = true;
    const once = a.u;
    a.u += AGV_HIZ * dt;
    for (let d = 0; d < DURAK.length; d++) {
      const hedef = DURAK[d] === 0 ? ROTA_L : DURAK[d];
      if (once < hedef && a.u >= hedef) {
        a.u = hedef % ROTA_L;
        a.durak = d;
        a.bekle = 0;
        break;
      }
    }
    if (a.u >= ROTA_L) a.u -= ROTA_L;
    const p = rotaNokta(a.u + 1e-3);
    a.x = p.x;
    a.z = p.z;
    a.yon = p.yon;
  }

  private depoAdim(dt: number) {
    const d = this.depo;
    if (this.ariza === DEPO_I) return;
    const sv = this.sevkiyat;
    // tır yüklenirken vinç sıradaki paleti öne alır (koy görevlerinden önce)
    if (sv.faz === "yukleme" && sv.alinacak > 0 && d.vinc.gorev?.tip !== "al" && !d.gorevler.some((g) => g.tip === "al")) {
      const adaylar: number[] = [];
      for (let i = 0; i < DEPO_YUVA; i++) if (d.dolu[i] && !d.gorevler.some((g) => g.yuva === i) && d.vinc.gorev?.yuva !== i) adaylar.push(i);
      if (adaylar.length) {
        d.gorevler.unshift({ tip: "al", yuva: adaylar[Math.floor(this.rnd() * adaylar.length)] });
        sv.alinacak--;
      } else {
        // rafta palet kalmadı: hedef eldekiyle sınırlanır
        sv.hedef -= sv.alinacak;
        sv.alinacak = 0;
      }
    }
    // gelen koliler beşerli paletlenir: her palet bir raf gözü
    while (d.bekleyen > 0) {
      d.bekleyen--;
      if (++d.paletKoli < 5) continue;
      d.paletKoli = 0;
      const bos: number[] = [];
      for (let i = 0; i < DEPO_YUVA; i++) if (!d.dolu[i] && !d.gorevler.some((g) => g.yuva === i)) bos.push(i);
      if (bos.length) d.gorevler.push({ tip: "koy", yuva: bos[Math.floor(this.rnd() * bos.length)] });
    }
    const v = d.vinc;
    if (!v.gorev) {
      v.gorev = d.gorevler.shift() ?? null;
      v.bekle = 0;
    }
    const [, hy, hz] = v.gorev ? depoYuva(v.gorev.yuva) : [0, 0.6, 1.5];
    const adim = 2.8 * dt;
    v.z += Math.max(-adim, Math.min(adim, hz - v.z));
    v.y += Math.max(-adim * 0.7, Math.min(adim * 0.7, hy - 0.25 - v.y));
    if (v.gorev && Math.abs(hz - v.z) < 1e-3 && Math.abs(hy - 0.25 - v.y) < 1e-3) {
      v.bekle += dt;
      if (v.bekle > 0.5) {
        d.dolu[v.gorev.yuva] = v.gorev.tip === "koy" ? 1 : 0;
        if (v.gorev.tip === "al") this.sevkiyat.hazir++;
        v.gorev = null;
      }
    }
  }

  /** tır fazları ve transpalet: depo ağzındaki paleti tıra taşır */
  private sevkiyatAdim(dt: number) {
    const s = this.sevkiyat, tp = this.transpalet;
    s.t += dt;
    if (s.faz === "yok") {
      s.bekle -= dt;
      const dolu = this.depoDoluluk();
      if (dolu > 0.9) s.bekle = Math.min(s.bekle, 4);
      if (s.bekle <= 0) {
        s.faz = "yanasma";
        s.t = 0;
        s.hedef = Math.min(12, Math.max(4, Math.round(dolu * DEPO_YUVA) - DEPO_YUVA / 2));
        s.alinacak = s.hedef;
        s.hazir = 0;
        s.yuklenen = 0;
        this.olay("BİLGİ", "DEP-01", `Sevkiyat #${s.no} · tır rampaya yanaşıyor`);
      }
    } else if (s.faz === "yanasma" && s.t >= SEVK_SURE.yanasma) {
      s.faz = "acilis";
      s.t = 0;
    } else if (s.faz === "acilis" && s.t >= SEVK_SURE.acilis) {
      s.faz = "yukleme";
      s.t = 0;
    } else if (s.faz === "yukleme" && s.yuklenen >= s.hedef && s.hazir === 0) {
      s.faz = "kapanis";
      s.t = 0;
      this.olay("TAMAM", "DEP-01", `Sevkiyat #${s.no} · ${s.yuklenen} palet yüklendi, tır çıkıyor`);
    } else if (s.faz === "kapanis" && s.t >= SEVK_SURE.kapanis) {
      s.faz = "cikis";
      s.t = 0;
    } else if (s.faz === "cikis" && s.t >= SEVK_SURE.cikis) {
      s.faz = "yok";
      s.t = 0;
      s.bekle = 70;
      s.no++;
    }
    // transpalet: boşsa ve depo ağzında palet varsa alır; tırda bırakır; iş bitince parka döner
    const vardi = tp.adim(dt);
    if (vardi) {
      if (tp.is === "al") {
        s.hazir = Math.max(0, s.hazir - 1);
        tp.yuklu = true;
        tp.git(TP_TIR, "tir");
        return;
      }
      if (tp.is === "tir") {
        tp.yuklu = false;
        s.yuklenen++;
      }
      if (tp.is === "park") tp.is = "bos";
    }
    if (tp.bos) {
      if (s.faz === "yukleme" && s.hazir > 0) tp.git(TP_AL, "al");
      else if (tp.is === "tir" || (tp.is !== "bos" && tp.is !== "park")) tp.git(TP_PARK, "park");
    }
  }

  depoDoluluk() {
    let n = 0;
    for (let i = 0; i < DEPO_YUVA; i++) n += this.depo.dolu[i];
    return n / DEPO_YUVA;
  }

  /** halka tampondan kronolojik dizi */
  seri(buf: Float32Array) {
    const out = new Array<number>(ORNEK);
    for (let i = 0; i < ORNEK; i++) out[i] = buf[(this.ornekI + i) % ORNEK];
    return out;
  }

  ozet(secili: number | null) {
    const g = this.gecmis;
    return {
      uretimSa: g ? g.uretimSa : this.uretimSa,
      toplam: g ? g.toplam : this.toplam,
      oee: g ? g.oee : this.tesisOee(),
      enerji: g ? g.enerji : this.enerji,
      gecmis: !!g,
      darbogaz: this.darbogaz(),
      saglik: Array.from(this.saglik.deger),
      bakimGun: MAKINELER.map((_, i) => this.saglik.kalanGun(i)),
      teknisyen: { faz: this.teknisyen.faz, hedef: this.teknisyen.hedef, eta: this.teknisyen.eta, onay: this.teknisyen.onay, kalan: Math.max(0, this.teknisyen.tamirSure - this.teknisyen.tamirT) },
      sevkiyat: { faz: this.sevkiyat.faz, no: this.sevkiyat.no, yuklenen: this.sevkiyat.yuklenen, hedef: this.sevkiyat.hedef },
      /** seçili düzende darboğaz çevriminin izin verdiği en yüksek üretim (adet/sa): üretim KPI'ının eşik tabanı */
      hedefSa: 3600 / Math.max(...cevrimler(this.param)),
      hiz: this.hiz,
      depo: this.depoDoluluk(),
      ariza: this.ariza,
      arizaT: this.arizaT,
      /** 0 algılandı, 1 güvenli mod (%45), 2 bakım yönlendirildi, 3 kuyruk/tampon birikti */
      arizaAdim: this.arizaAdim,
      kuyruk: this.kuyruk(),
      durum: [...this.durum],
      degerler: this.deger.map((d) => Array.from(d)),
      oeeler: this.oee.map((o) => ({ ...o })),
      olaylar: this.olaylar.slice(0, 7),
      tesisSeri: { uretim: this.seri(this.tesisTarih.uretim), oee: this.seri(this.tesisTarih.oee), enerji: this.seri(this.tesisTarih.enerji) },
      seri: secili !== null ? this.tarih[secili].map((b) => this.seri(b)) : null,
      vinc: this.depo.vinc.z,
    };
  }
}

export type Ozet = ReturnType<FabrikaSim["ozet"]>;
export const DEPO_KORIDOR = DEPO.koridor;
