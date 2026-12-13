/**
 * Simülasyonun insan ve lojistik parçaları (çizimden bağımsız, yalnız sayı tutar):
 *
 * - Teknisyen: bakım noktasından (yaya yolunun batı ucu) koridor ara noktalarıyla arızalı makinenin servis noktasına
 *   yürür, onarır, döner. Koridor ağı: öndeki yeşil yaya yolu (z = 4,65) ve hattın arkasındaki servis koridoru
 *   (z = -4), batı uçta (x = -13,2) birleşir; konveyörün arka tarafındaki makinelere bu yoldan gidilir. Onarım,
 *   öneri onaylanınca kısa (4 sn), onaysız uzun (24 sn) sürer; bitince simülasyon arızayı çözer.
 * - Sağlık (kestirimci bakım): makine başına aşınma; günlük temel aşınma, ana sensörün (sıcaklık) limite yakınlığıyla
 *   artar, arızada hızla düşer, arıza çözülünce kısmen toparlar. Kalan gün = (sağlık - bakım eşiği) / günlük aşınma.
 * - Sevkiyat: tır periyodik olarak sağ duvardaki seksiyonel kapıya geri manevrayla yanaşır, kapı açılır, istif vinci
 *   raftan palet indirir, transpalet operatörü paleti tıra taşır; hedef sayıya ulaşınca kapı kapanır, tır çıkar.
 */
import { AGV_I, DEPO_I, MAKINELER, N_MAKINE } from "./fabrika-veri";

export type Nokta = [number, number];

/** koridorlar */
export const YAYA_Z = 4.65;
export const ARKA_Z = -4.0;
export const BATI_X = -13.2;
export const BAKIM_NOKTASI: Nokta = [-12.7, YAYA_Z];
const YURUYUS = 1.55;

/** makinenin teknisyen duruş noktası ve bakış yönü hedefi; arka taraftakiler (z < 0) servis koridorundan */
export function servisNoktasi(i: number, agv?: { x: number; z: number }): Nokta {
  if (i === AGV_I && agv) return [agv.x, agv.z + 0.95];
  const [x, z] = MAKINELER[i].konum;
  if (i === DEPO_I) return [14.6, 2.15];
  if (i === 0) return [x + 0.2, 1.75];
  // robot hücrelerinde hücrenin köşesinde durur: tam önünde/arkasında dursa kafes ve operatör onu örter
  return z < -0.5 ? [x - 1.5, z - 1.25] : z > 0.5 ? [x - 1.5, z + 1.25] : [x, z + 1.35];
}

const arkada = (p: Nokta) => p[1] < -0.5;

/** iki nokta arası koridor rotası (ilk nokta dahil) */
export function rota(bas: Nokta, son: Nokta): Nokta[] {
  const r: Nokta[] = [bas];
  if (arkada(bas) && arkada(son)) {
    r.push([bas[0], ARKA_Z], [son[0], ARKA_Z]);
  } else if (arkada(bas)) {
    r.push([bas[0], ARKA_Z], [BATI_X, ARKA_Z], [BATI_X, YAYA_Z], [son[0], YAYA_Z]);
  } else if (arkada(son)) {
    r.push([bas[0], YAYA_Z], [BATI_X, YAYA_Z], [BATI_X, ARKA_Z], [son[0], ARKA_Z]);
  } else {
    r.push([bas[0], YAYA_Z], [son[0], YAYA_Z]);
  }
  r.push(son);
  // art arda aynı noktaları ayıkla
  return r.filter((p, k) => k === 0 || Math.hypot(p[0] - r[k - 1][0], p[1] - r[k - 1][1]) > 0.05);
}

function uzunluk(y: Nokta[]) {
  let s = 0;
  for (let k = 1; k < y.length; k++) s += Math.hypot(y[k][0] - y[k - 1][0], y[k][1] - y[k - 1][1]);
  return s;
}

export type TeknisyenFaz = "us" | "gidiyor" | "tamir" | "donuyor";

export class Teknisyen {
  faz: TeknisyenFaz = "us";
  hedef = -1;
  x = BAKIM_NOKTASI[0];
  z = BAKIM_NOKTASI[1];
  /** bakış yönü (radyan, +x ekseninden saat yönünün tersine XZ) */
  yon = -Math.PI / 2;
  yuruyor = false;
  onay = false;
  tamirT = 0;
  /** yürüyüş/çalışma döngüsü fazı (çizim için) */
  dongu = 0;
  private yol: Nokta[] = [BAKIM_NOKTASI];
  private u = 0;
  private boy = 0;
  private bakis: Nokta = [0, 0];

  get tamirSure() {
    return this.onay ? 4 : 24;
  }
  /** varışa kalan saniye (yoldaysa), onarımda kalan dahil değil */
  get eta() {
    return this.faz === "gidiyor" ? Math.max(0, (this.boy - this.u) / YURUYUS) : 0;
  }

  private yolKur(son: Nokta) {
    this.yol = rota([this.x, this.z], son);
    this.boy = uzunluk(this.yol);
    this.u = 0;
  }

  gonder(i: number, agv?: { x: number; z: number }) {
    this.hedef = i;
    this.onay = false;
    this.tamirT = 0;
    const s = servisNoktasi(i, agv);
    this.yolKur(s);
    const [mx, mz] = i === AGV_I && agv ? [agv.x, agv.z] : i === DEPO_I ? [14.6, 0.5] : MAKINELER[i].konum;
    this.bakis = [mx, mz];
    this.faz = "gidiyor";
  }

  don() {
    if (this.faz === "us") return;
    this.hedef = -1;
    this.onay = false;
    this.yolKur(BAKIM_NOKTASI);
    this.faz = "donuyor";
  }

  /** true: onarım bu adımda bitti */
  adim(dt: number): boolean {
    this.yuruyor = false;
    if (this.faz === "gidiyor" || this.faz === "donuyor") {
      this.u = Math.min(this.boy, this.u + YURUYUS * dt);
      let s = this.u, k = 1;
      while (k < this.yol.length - 1) {
        const l = Math.hypot(this.yol[k][0] - this.yol[k - 1][0], this.yol[k][1] - this.yol[k - 1][1]);
        if (s <= l) break;
        s -= l;
        k++;
      }
      const a = this.yol[k - 1], b = this.yol[k] ?? a;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const f = Math.min(1, s / l);
      this.x = a[0] + (b[0] - a[0]) * f;
      this.z = a[1] + (b[1] - a[1]) * f;
      const hedefYon = Math.atan2(b[1] - a[1], b[0] - a[0]);
      this.yon = yonYaklas(this.yon, hedefYon, dt * 8);
      this.yuruyor = this.u < this.boy;
      this.dongu += dt * 5.2;
      if (this.u >= this.boy) {
        if (this.faz === "gidiyor") {
          this.faz = "tamir";
          this.tamirT = 0;
        } else {
          this.faz = "us";
          this.yon = -Math.PI / 2;
        }
      }
      return false;
    }
    if (this.faz === "tamir") {
      this.yon = yonYaklas(this.yon, Math.atan2(this.bakis[1] - this.z, this.bakis[0] - this.x), dt * 6);
      this.tamirT += dt;
      this.dongu += dt * 3;
      if (this.tamirT >= this.tamirSure) return true;
    }
    return false;
  }
}

export function yonYaklas(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, k);
}

/* ---------------- sağlık ---------------- */

/** bakım eşiği: sağlık bunun altına inmeden bakım planlanır */
export const BAKIM_ESIK = 0.3;
const SAGLIK0 = [0.78, 0.61, 0.46, 0.86, 0.55, 0.69, 0.83];
/** günlük temel aşınma (sağlık birimi) */
const GUNLUK = [0.018, 0.022, 0.03, 0.012, 0.025, 0.02, 0.014];
/** simülasyonda bir gün kaç saniyeye sıkışır (aşınma görünür olsun diye hızlandırılmış) */
const GUN_SN = 720;

export class Saglik {
  deger = Float32Array.from(SAGLIK0);
  gunluk = Float32Array.from(GUNLUK);

  adim(dt: number, sapma: (i: number) => number, ariza: number) {
    for (let i = 0; i < N_MAKINE; i++) {
      this.gunluk[i] = GUNLUK[i] * (1 + 2 * sapma(i));
      let d = (this.gunluk[i] / GUN_SN) * dt;
      if (i === ariza) d += 0.004 * dt;
      this.deger[i] = Math.max(0.05, this.deger[i] - d);
    }
  }
  /** arıza giderildi: aşınan kısım kısmen geri gelir */
  onar(i: number) {
    this.deger[i] += 0.45 * Math.max(0, 0.95 - this.deger[i]);
  }
  kalanGun(i: number) {
    return Math.max(0, this.deger[i] - BAKIM_ESIK) / Math.max(1e-4, this.gunluk[i]);
  }
}

/* ---------------- sevkiyat ---------------- */

export type SevkFaz = "yok" | "yanasma" | "acilis" | "yukleme" | "kapanis" | "cikis";
/** faz süreleri (sn); yükleme hedef palet sayısına ulaşınca biter */
export const SEVK_SURE: Record<Exclude<SevkFaz, "yukleme" | "yok">, number> = { yanasma: 16, acilis: 3, kapanis: 3, cikis: 12 };
/** transpalet: park, raftan alma (depo ağzının doğusu), tır (kapının içi) */
export const TP_PARK: Nokta = [16.6, 3.4];
export const TP_AL: Nokta = [15.55, 2.3];
export const TP_TIR: Nokta = [17.1, 0.4];
const TP_HIZ = 1.6;

export class Transpalet {
  x = TP_PARK[0];
  z = TP_PARK[1];
  yon = Math.PI;
  yuklu = false;
  yuruyor = false;
  dongu = 0;
  private hedef: Nokta | null = null;
  private bekle = 0;
  /** "al" | "tir" | "park" */
  is: "bos" | "al" | "tir" | "park" = "bos";

  git(h: Nokta, is: Transpalet["is"]) {
    this.hedef = h;
    this.is = is;
  }
  /** varınca true; bekleme (yük alma/bırakma) süresi dahil */
  adim(dt: number): boolean {
    this.yuruyor = false;
    if (!this.hedef) return false;
    const dx = this.hedef[0] - this.x, dz = this.hedef[1] - this.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.02) {
      const s = Math.min(d, TP_HIZ * dt);
      this.x += (dx / d) * s;
      this.z += (dz / d) * s;
      // transpaleti çeken operatör yürüyüş yönüne döner
      this.yon = yonYaklas(this.yon, Math.atan2(dz, dx), dt * 6);
      this.yuruyor = true;
      this.dongu += dt * 4.6;
      this.bekle = 0;
      return false;
    }
    this.bekle += dt;
    if (this.bekle < 0.8) return false;
    this.hedef = null;
    this.bekle = 0;
    return true;
  }
  get bos() {
    return this.hedef === null;
  }
}

export class Sevkiyat {
  faz: SevkFaz = "yok";
  t = 0;
  /** sonraki tırın gelişine kalan (yalnız "yok" fazında) */
  bekle = 55;
  no = 1;
  hedef = 0;
  /** raftan indirilmeyi bekleyen palet sayısı */
  alinacak = 0;
  /** vinçle indirilip depo ağzında bekleyen palet */
  hazir = 0;
  yuklenen = 0;
  /** kapı açıklık oranı 0-1 */
  get kapi() {
    if (this.faz === "acilis") return Math.min(1, this.t / SEVK_SURE.acilis);
    if (this.faz === "yukleme") return 1;
    if (this.faz === "kapanis") return Math.max(0, 1 - this.t / SEVK_SURE.kapanis);
    return 0;
  }
  /** tırın yanaşma ilerlemesi: 0 yolda/görünmez, 1 rampada */
  get yanasma() {
    if (this.faz === "yanasma") return Math.min(1, this.t / SEVK_SURE.yanasma);
    if (this.faz === "cikis") return Math.max(0, 1 - this.t / SEVK_SURE.cikis);
    return this.faz === "yok" ? 0 : 1;
  }
}
