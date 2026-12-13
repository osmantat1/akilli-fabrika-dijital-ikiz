/**
 * Akıllı Fabrika 3D motoru (vanilla Three.js; döngü bileşende, motor yalnız `ciz(dt)` ile ilerler).
 *
 * Holografik maket dili: koyu cam kaide üstünde ızgaralı zemin, yarı saydam fresnel kabuklar + ince kontur çizgileri,
 * içeride opak koyu çelik mekanizmalar. Her varlığın kabuğu ayrı parçalardan oluşur; varlık açıldığında parçalar
 * dışarı/yukarı kayar ve sönükleşir, iç kontur ve vurgu parçaları parlar ("patlatılmış görünüş").
 *
 * Statik parçalar varlık başına tek geometride birleştirilir (gövde + kontur = 2 çizim çağrısı), hareketli parçalar
 * (robot eklemleri, CNC mili, pres, vinç, AGV) ayrı nesnedir. Ürünler, koliler ve depo kutuları InstancedMesh; her karede
 * değişen tamponlar `DynamicDrawUsage`. Robot kolları iki uzuvlu analitik ters kinematikle istasyon ilerlemesine bağlı
 * hedef noktayı izler; hedef üstel yumuşatılır, böylece istasyon değişimlerinde kol sıçramaz.
 *
 * Kamera: yörünge (azimut/yükseklik/uzaklık) + odak karışımı GSAP ile tween edilir; hedef her karede yeniden
 * hesaplandığı için hareketli AGV de yumuşak izlenir. Panel açıkken `setViewOffset` odak varlığı panelin dışında tutar.
 * Varsayılan uzaklık, tesis kutusunun izdüşümü HUD ile alt kontroller arasındaki banda sığacak şekilde ikili aramayla
 * bulunur. WebGL yoksa aynı kamera matematiğiyle 2D canvas'a tel kafes plan çizilir.
 */
import * as THREE from "three";
import gsap from "gsap";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  AGV_I,
  AGV_ROTA,
  BANT_X,
  BANT_Y,
  DEPO,
  DEPO_I,
  DEPO_YUVA,
  HAT_X0,
  ISTASYONLAR,
  K,
  KOLI,
  MAKINELER,
  N_MAKINE,
  TAMPON,
  TESIS,
  URUN,
  clamp,
  depoYuva,
  koliYuva,
} from "./fabrika-veri";
import { CEVRIM_MAKINE, cevrimler, type FabrikaSim } from "./fabrika-sim";
import { GECE_ORTAM, type GercekModel, gercekYukleyici } from "./gercek";
import { type Efekt, efektKur, katkiliYap } from "./fabrika-efekt";
import { type Atmosfer, atmosferKur } from "./fabrika-atmosfer";
import { type DepoDetay, depoDetayKur } from "./fabrika-depo";
import { BAKIM_NOKTASI } from "./fabrika-ekip";
import { type Figur, KASK_OPERATOR, KASK_TEKNISYEN, YELEK_OPERATOR, YELEK_TEKNISYEN, insanlarKur } from "./fabrika-insan";
import { type SevkiyatSahne, sevkiyatKur } from "./fabrika-sevkiyat";
import { type Hava, type HavaMod, havaKur } from "./fabrika-hava";
import { gunDurumu } from "./fabrika-gun";

export type Yerlesim = "yan" | "alt";

export type Motor = {
  webgl: boolean;
  boyut: (w: number, h: number, dpr: number) => void;
  /** HUD (üst) ve kontrol (alt) yükseklikleri, panel genişliği: varsayılan bakış bu banda sığar */
  alan: (ust: number, alt: number, panel: number) => void;
  ciz: (dt: number) => void;
  odakla: (i: number | null, anlik: boolean, yer: Yerlesim) => void;
  surukle: (dx: number, dy: number) => void;
  yakinlas: (carpan: number) => void;
  sec: (x: number, y: number) => number | null;
  uzerinde: (i: number | null) => void;
  /** N*4: x, y (CSS px), görünür (0/1), derinlik; ardından 3*3: seçili varlığın iç parça noktaları x, y, görünür */
  ekran: Float32Array;
  bilgi: () => { cagri: number; ucgen: number; geometri: number };
  /** gündüz/gece: ışıklar, ortam haritası ve bloom ~1 sn'de geçer (hareket azaltıldığında anında) */
  gece: (acik: boolean) => void;
  /**
   * sürekli gün döngüsü: saat (0-24) güneş/ay yönünü, ışık rengini (şafak/gün batımında turuncu) ve gece karışımını
   * sürer; null el ile anahtara (`gece`) döner
   */
  saat: (h: number | null) => void;
  /** hafif hava efekti: yağmur çizgileri ya da zemin sisi (~1.5 sn'de açılıp kapanır) */
  hava: (mod: HavaMod) => void;
  /** düşük kademe: GTAO ve toz kapanır (kare hızı ölçümü düşük çıkınca) */
  kalite: (dusuk: boolean) => void;
  /**
   * açılış turu: kamera bulunduğu yerden durak makineleri boyunca CatmullRom rayında (konum + bakış hedefi ayrı
   * eğriler) ilerler, her durakta yavaşça süzülür, sonunda genel görünüme dönüp kontrolü bırakır
   */
  turBaslat: (duraklar: number[], c: Cerceve) => void;
  /** hareket azaltıldığında tur: durağa anlık geçiş; -1 genel görünüm (kontrol kullanıcıya) */
  turGit: (i: number, c: Cerceve) => void;
  /** arıza anlatısı: kamera bulunduğu yerden makineye yumuşakça yaklaşır (seçim yapmadan) */
  bak: (i: number, c: Cerceve) => void;
  /** tur ya da rehberli bakış biter; kamera bulunduğu yerden yörünge kamerasına kayar */
  serbest: () => void;
  /** canlı tur durumu (döngü her karede okur): durak = duraklar dizisindeki sıra, varildi = durakta süzülüyor */
  tur: { aktif: boolean; durak: number; varildi: boolean };
  /** zemin ısı/verim haritası; null kapalı (katman gizlenir, çizim maliyeti yok) */
  isi: (mod: IsiMod | null) => void;
  /** darboğaz istasyonunun altında amber halka */
  darbogazGoster: (acik: boolean) => void;
  /** dinleyici (kamera) konumu: ses seviyeleri mesafeye göre */
  kulak: () => THREE.Vector3;
  /**
   * fiziksel / dijital ikiz perdesi: x (0-1, tuvalin solundan) sağında kalan bölge aynı sahneyi dijital ikiz
   * gölgelendiricisiyle (kenar parlaması, dünya ızgarası, tarama bandı) yeniden çizer; null kapalı
   */
  perde: (x: number | null) => void;
  /** gerçekçi sahneye geçişteki drone açılışı sürüyor mu (açılış turu bunu bekler) */
  dronSuruyor: () => boolean;
  /** drone açılışını yeniden oynatır (sunum modu) */
  dronOynat: () => void;
  /** maket modu: tilt-shift + hafif doygunluk, fabrika minyatür maket gibi görünür */
  maket: (acik: boolean) => void;
  /** IoT katmanı: her makineden çatı üstündeki bulut düğümüne veri paketleri akar; arızalı makinenin hattı kırmızı */
  veriAkisi: (acik: boolean) => void;
  birak: () => void;
};

export type IsiMod = "oee" | "sicaklik" | "darbogaz";

/** rehberli kamerada makinenin ekrandaki yeri: görüş kaydırması (px), makine bakış uzaklığı çarpanı, bakış hedefinin x kayması (m) */
export type Cerceve = { ox: number; oy: number; uzak: number; dx?: number };

const TAU = Math.PI * 2;
const FOV = 32;
const L1 = 1.15, L2 = 1.05, L3 = 0.34, H0 = 0.75;

const col = (h: string) => new THREE.Color(h);

/* ---------------- geometri yardımcıları ---------------- */

function kutu(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}
function silindir(r1: number, r2: number, h: number, seg = 20) {
  return new THREE.CylinderGeometry(r1, r2, h, seg);
}

/** indeksli/indekssiz geometrileri tek indekssiz geometride birleştirir (konum + varsa normal) */
function birlestir(geos: THREE.BufferGeometry[]) {
  const duz = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const normalli = duz.every((g) => g.getAttribute("normal"));
  let n = 0;
  for (const g of duz) n += g.getAttribute("position").count;
  const pos = new Float32Array(n * 3);
  const nor = normalli ? new Float32Array(n * 3) : null;
  let o = 0;
  for (const g of duz) {
    const p = g.getAttribute("position");
    pos.set(p.array as Float32Array, o * 3);
    if (nor) nor.set(g.getAttribute("normal").array as Float32Array, o * 3);
    o += p.count;
  }
  for (const g of geos) g.dispose();
  for (const g of duz) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (nor) out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return out;
}

/** statik parça paketi: gövdeler tek mesh, konturlar tek LineSegments olur */
class Paket {
  govde: THREE.BufferGeometry[] = [];
  kenar: THREE.BufferGeometry[] = [];
  ekle(g: THREE.BufferGeometry, kenarli = true, esik = 28) {
    this.govde.push(g);
    if (kenarli) this.kenar.push(new THREE.EdgesGeometry(g, esik));
    return this;
  }
  kur(grup: THREE.Object3D, mat: THREE.Material | null, kenarMat: THREE.Material | null) {
    if (this.govde.length && mat) grup.add(new THREE.Mesh(birlestir(this.govde), mat));
    else this.govde.forEach((g) => g.dispose());
    if (this.kenar.length && kenarMat) grup.add(new THREE.LineSegments(birlestir(this.kenar), kenarMat));
    else this.kenar.forEach((g) => g.dispose());
  }
}

/* ---------------- shader'lar ---------------- */

const HOLO_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = w.y;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - w.xyz;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const HOLO_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uAlfa; uniform float uT; uniform float uIzgara;
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
  void main() {
    float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    f = f * f;
    float tara = 0.5 + 0.5 * sin(vY * 34.0 - uT * 2.6);
    float bant = smoothstep(0.9, 1.0, fract(vY * 0.35 - uT * 0.22));
    float a = 0.05 + 0.5 * f + 0.035 * tara + 0.08 * bant;
    if (uIzgara > 0.0) {
      vec2 q = vUv * uIzgara;
      vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
      a += (1.0 - min(min(g.x, g.y), 1.0)) * 0.3;
    }
    gl_FragColor = vec4(uRenk * (0.6 + 0.9 * f), a * uAlfa);
  }
`;

const ZEMIN_VS = /* glsl */ `
  varying vec2 vW;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const ZEMIN_FS = /* glsl */ `
  uniform float uT; uniform vec3 uA; uniform vec3 uB; uniform vec3 uHata; uniform vec2 uMerkez; uniform vec2 uYari;
  uniform vec3 uArizaP; uniform float uArizaK; uniform vec3 uSecP; uniform float uSecK; uniform vec3 uAltin;
  varying vec2 vW;
  float cizgi(vec2 p, float s) { vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - min(min(g.x, g.y), 1.0); }
  void main() {
    vec2 d = (vW - uMerkez) / uYari;
    float kenar = 1.0 - smoothstep(0.82, 1.0, max(abs(d.x), abs(d.y)));
    float ince = cizgi(vW, 1.0) * 0.16;
    float kalin = cizgi(vW, 5.0) * 0.42;
    vec3 c = uA * ince + uB * kalin;
    float a = 0.32 + ince * 0.5 + kalin * 0.6;
    // arıza dalgası: arızalı varlıktan yayılan kırmızı halkalar
    float ad = distance(vW, uArizaP.xz);
    float af = fract(uT * 0.55 - ad * 0.11);
    float ah = smoothstep(0.86, 0.99, af) * (1.0 - smoothstep(2.0, 13.0, ad)) * uArizaK;
    c += uHata * ah * 0.9;
    a += ah * 0.45;
    // seçim: altın yumuşak ayak izi
    float sd = distance(vW, uSecP.xz);
    float sh = (1.0 - smoothstep(0.0, 3.2, sd)) * uSecK;
    c += uAltin * sh * 0.22;
    a += sh * 0.1;
    gl_FragColor = vec4(c + vec3(0.012, 0.035, 0.08), a * kenar);
  }
`;

const DUVAR_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uT; uniform float uBoy;
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
  void main() {
    float h = clamp(vY / uBoy, 0.0, 1.0);
    vec2 q = vec2(vUv.x * 16.0, vUv.y * 3.0);
    vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
    float l = 1.0 - min(min(g.x, g.y), 1.0);
    float bant = smoothstep(0.92, 1.0, fract(h * 1.0 - uT * 0.08));
    float a = (0.11 * (1.0 - h) + l * 0.14 * (1.0 - h * 0.6) + bant * 0.05);
    gl_FragColor = vec4(uRenk, a);
  }
`;

const BANT_FS = /* glsl */ `
  uniform float uOfs; uniform vec3 uRenk;
  varying vec2 vW;
  void main() {
    float s = fract((vW.x - uOfs) * 2.2);
    float cz = smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.12, 0.2, s));
    float yan = smoothstep(0.34, 0.39, abs(vW.y));
    gl_FragColor = vec4(vec3(0.03, 0.08, 0.16) + uRenk * (cz * 0.32 + yan * 0.4), 0.92);
  }
`;

const ISIN_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uAlfa; uniform float uParlak; varying vec2 vUv;
  void main() {
    float y = vUv.y;
    float x = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float a = (0.25 + 0.75 * (1.0 - y)) * smoothstep(0.0, 0.3, x) * uAlfa;
    gl_FragColor = vec4(uRenk * (1.0 + (1.0 - y)) * uParlak, a);
  }
`;
const UV_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function parlamaDokusu() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.2, "rgba(255,255,255,0.55)");
    r.addColorStop(0.5, "rgba(255,255,255,0.12)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------------- varlık nesnesi ---------------- */

type KabukParca = { o: THREE.Object3D; taban: THREE.Vector3; yon: THREE.Vector3 };
type Varlik = {
  grup: THREE.Group;
  kabuk: KabukParca[];
  renk: THREE.Color;
  hedefRenk: THREE.Color;
  alfa: { value: number };
  kenar: THREE.LineBasicMaterial;
  icKenar: THREE.LineBasicMaterial;
  ic: THREE.MeshStandardMaterial;
  vurgu: THREE.MeshStandardMaterial;
  isik: THREE.MeshBasicMaterial;
  isikKonum: THREE.Vector3;
  ac: number;
  soluk: number;
  kutu: THREE.Box3;
  guncelle: (dt: number) => void;
  /** yüklenmişse gerçekçi model (holografik parçalar gizli, hareket kopyalanır) */
  gercek?: GercekModel;
};

/** WebGL'siz ortamda da kamera ve izdüşüm aynı kalsın diye kamera durumu ayrı tutulur */
export function motorKur(kap: HTMLElement, sim: FabrikaSim, opt: { hafif: boolean; azalt: boolean; gercek?: boolean }): Motor {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  canvas.dataset.gorunum = "holografik";
  canvas.dataset.kalite = opt.hafif ? "dusuk" : "tam";
  kap.appendChild(canvas);

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    // kenar yumuşatma son işleme tamponunda (MSAA) yapılır; varsayılan tamponda ikinci kez gerekmez
    const dene = canvas.getContext("webgl2", { antialias: false, alpha: true, powerPreference: "high-performance" });
    if (dene) renderer = new THREE.WebGLRenderer({ canvas, context: dene, antialias: false, alpha: true });
  } catch {
    renderer = null;
  }
  const ctx2 = renderer ? null : canvas.getContext("2d");
  if (renderer) {
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // derleme günlüğü sorgusu her programda GPU'yu senkron bekletir; yayında hata ayıklama gerekmez
    renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  }
  /** gerçekçi mod: GLB modeller yüklenince holografik görünümün yerini alır; dar ekranda gölge haritası kapalı */
  const gy = renderer && opt.gercek ? gercekYukleyici(renderer) : null;
  const golgeli = !!gy && !opt.hafif;
  if (renderer && golgeli) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // gölge haritası her karede değil üç karede bir yenilenir: sahnenin çoğu durağan, çizim çağrısı yarıya iner
    renderer.shadowMap.autoUpdate = false;
  }
  let golgeKare = 0;
  /** gerçekçi malzemeler arka planda derlenirken çizim atlanır */
  let derleniyor = false;
  /** gerçekçi mod yüklenirken holografik sahne hiç çizilmez: mavi ara görünüm ve onun shader derlemesi atlanır */
  let yukleniyor = !!gy;
  if (yukleniyor) canvas.dataset.yukleme = "0";
  let birakildi = false;

  const sahne = new THREE.Scene();
  const kam = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 260);
  const efekt: Efekt | null = renderer ? efektKur(renderer, sahne, kam, { ao: golgeli, hafif: opt.hafif, azalt: opt.azalt }) : null;
  if (renderer && !efekt) {
    // HalfFloat tampon yok: son işleme olmadan, ton eşleme malzemelerde
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  if (renderer) renderer.info.autoReset = false;
  let aoAcik = !!efekt?.ao;
  let W = 1, H = 1;
  let t = 0;
  const uT = { value: 0 };
  const atilacak: { dispose: () => void }[] = [];
  const kaydet = <T extends { dispose: () => void }>(x: T) => (atilacak.push(x), x);

  /* ---------- ortak malzemeler ---------- */
  const parlama = kaydet(parlamaDokusu());
  const urunMat = kaydet(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.35, roughness: 0.42, emissive: col("#0d2b55"), emissiveIntensity: 0.9 }));
  const koliMat = kaydet(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.1, roughness: 0.7, emissive: col("#3a2408"), emissiveIntensity: 0.8 }));
  const isinMat = kaydet(
    new THREE.ShaderMaterial({
      vertexShader: UV_VS,
      fragmentShader: ISIN_FS,
      // uParlak > 1: HDR tamponda bloom eşiğini geçsin
      uniforms: { uRenk: { value: col(K.camgobegi) }, uAlfa: { value: 0 }, uParlak: { value: 1.8 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const yarimKure = new THREE.HemisphereLight(col(K.buz), col(K.lacivert), 1.35);
  sahne.add(yarimKure);
  const anaIsik = new THREE.DirectionalLight(0xffffff, 1.7);
  anaIsik.position.set(-6, 14, 9);
  sahne.add(anaIsik);
  const dolgu = new THREE.DirectionalLight(col(K.camgobegi), 0.6);
  dolgu.position.set(12, 6, -10);
  sahne.add(dolgu);
  /** gündüz/gece ışık ön ayarları; gerçekçi salon gelince gündüz değerleri onunkilerle değişir */
  const isikGun = { yk: 1.35, ana: 1.7, dolgu: 0.6, ykRenk: col(K.buz), ykZemin: col(K.lacivert), anaRenk: new THREE.Color(0xffffff) };
  const isikGece = { yk: 0.5, ana: 0.35, dolgu: 0.35, ykRenk: col("#5d7fc4"), ykZemin: col("#050d1c"), anaRenk: col("#9fb8ff") };
  let gece = 0, geceHedef = 0, sonGece = -1;
  /** gün döngüsü: null el ile anahtar; taban = döngü başlamadan önceki ana ışık konumu (hedefe göre) */
  let saatDeger: number | null = null;
  let isikTaban: THREE.Vector3 | null = null;
  const sicakRenk = col("#ff9a52"), ayRenk = col("#b9c8ff"), ykSicak = col("#ffc49a");
  const havaH = { yagmur: 0, sis: 0 }, havaK = { yagmur: 0, sis: 0 };
  let bulut = 0, huzmeK = 1;
  /** holografik ortam nesneleri (zemin, kaide, duvar izi, hat, AGV şeridi): gerçekçi salon gelince gizlenir */
  const ortamBas = sahne.children.length;

  /* ---------- zemin, kaide, yapı ---------- */
  const tx0 = TESIS.x[0] - 0.6, tx1 = TESIS.x[1] + 0.6, tz0 = TESIS.z[0] - 0.4, tz1 = TESIS.z[1] + 0.6;
  const tw = tx1 - tx0, td = tz1 - tz0, tcx = (tx0 + tx1) / 2, tcz = (tz0 + tz1) / 2;
  const zeminU = {
    uT,
    uA: { value: col(K.elektrik) },
    uB: { value: col(K.camgobegi) },
    uHata: { value: col(K.hata) },
    uAltin: { value: col(K.buz) },
    uMerkez: { value: new THREE.Vector2(tcx, tcz) },
    uYari: { value: new THREE.Vector2(tw / 2, td / 2) },
    uArizaP: { value: new THREE.Vector3() },
    uArizaK: { value: 0 },
    uSecP: { value: new THREE.Vector3() },
    uSecK: { value: 0 },
  };
  const zeminMat = kaydet(new THREE.ShaderMaterial({ vertexShader: ZEMIN_VS, fragmentShader: ZEMIN_FS, uniforms: zeminU, transparent: true, depthWrite: false }));
  const zemin = new THREE.Mesh(kaydet(new THREE.PlaneGeometry(tw, td).rotateX(-Math.PI / 2).translate(tcx, 0.001, tcz)), zeminMat);
  zemin.renderOrder = -2;
  sahne.add(zemin);

  const kaideKenar = kaydet(new THREE.LineBasicMaterial({ color: col(K.camgobegi), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  const kaideU = { uRenk: { value: col(K.mavi) }, uAlfa: { value: 0.9 }, uT, uIzgara: { value: 0 } };
  const kaideMat = kaydet(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: HOLO_FS, uniforms: kaideU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  {
    const p = new Paket();
    p.ekle(kutu(tw + 0.3, 0.32, td + 0.3, tcx, -0.165, tcz), true);
    p.kur(sahne, kaideMat, kaideKenar);
  }

  /* bina: arka ve sol duvar (yalnız iz), kolonlar */
  const duvarU = { uRenk: { value: col(K.elektrik) }, uT, uBoy: { value: 4.8 } };
  const duvarMat = kaydet(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: DUVAR_FS, uniforms: duvarU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const yapiKenar = kaydet(new THREE.LineBasicMaterial({ color: col(K.elektrik), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  {
    const arka = new THREE.Mesh(kaydet(new THREE.PlaneGeometry(tw, 4.8).translate(tcx, 2.4, tz0)), duvarMat);
    const sol = new THREE.Mesh(kaydet(new THREE.PlaneGeometry(td, 4.8).rotateY(Math.PI / 2).translate(tx0, 2.4, tcz)), duvarMat);
    sahne.add(arka, sol);
    const p = new Paket();
    for (let x = tx0; x <= tx1 + 0.01; x += tw / 5) p.ekle(kutu(0.22, 4.8, 0.22, x, 2.4, tz0 + 0.11));
    for (let z = tz0 + td / 3; z <= tz1 + 0.01; z += td / 3) p.ekle(kutu(0.22, 4.8, 0.22, tx0 + 0.11, 2.4, z));
    p.ekle(kutu(tw, 0.12, 0.12, tcx, 4.8, tz0 + 0.06));
    p.ekle(kutu(0.12, 0.12, td, tx0 + 0.06, 4.8, tcz));
    p.kur(sahne, null, yapiKenar);
  }

  /* ---------- hat: konveyör, çıkış makaraları, tampon masa, AGV şeridi ---------- */
  const hatIc = kaydet(new THREE.MeshStandardMaterial({ color: col("#17355e"), metalness: 0.45, roughness: 0.5, emissive: col("#08203f"), emissiveIntensity: 0.6 }));
  const hatKenar = kaydet(new THREE.LineBasicMaterial({ color: col(K.camgobegi), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  const bantL = BANT_X[1] - BANT_X[0], bantCx = (BANT_X[0] + BANT_X[1]) / 2;
  {
    const p = new Paket();
    p.ekle(kutu(bantL, 0.12, 0.07, bantCx, BANT_Y - 0.05, 0.43));
    p.ekle(kutu(bantL, 0.12, 0.07, bantCx, BANT_Y - 0.05, -0.43));
    for (let x = BANT_X[0] + 0.3; x < BANT_X[1]; x += 1.55) {
      p.ekle(kutu(0.07, BANT_Y - 0.1, 0.07, x, (BANT_Y - 0.1) / 2, 0.4), false);
      p.ekle(kutu(0.07, BANT_Y - 0.1, 0.07, x, (BANT_Y - 0.1) / 2, -0.4), false);
      p.ekle(kutu(0.05, 0.05, 0.8, x, 0.16, 0), false);
    }
    // paketleme çıkışı makaralı konveyör
    for (let x = 9.05; x <= 10.0; x += 0.16) p.ekle(silindir(0.035, 0.035, 0.72, 10).rotateX(Math.PI / 2).translate(x, 0.7, 0), false);
    p.ekle(kutu(1.05, 0.06, 0.05, 9.52, 0.68, 0.38));
    p.ekle(kutu(1.05, 0.06, 0.05, 9.52, 0.68, -0.38));
    p.ekle(kutu(0.05, 0.66, 0.05, 9.1, 0.33, 0.36), false);
    p.ekle(kutu(0.05, 0.66, 0.05, 9.95, 0.33, -0.36), false);
    // tampon masa
    p.ekle(kutu(0.62, 0.06, 1.42, TAMPON.x, TAMPON.y - 0.03, TAMPON.z));
    for (const [dx, dz] of [[-0.26, -0.64], [0.26, -0.64], [-0.26, 0.64], [0.26, 0.64]]) p.ekle(kutu(0.05, TAMPON.y - 0.06, 0.05, TAMPON.x + dx, (TAMPON.y - 0.06) / 2, TAMPON.z + dz), false);
    p.kur(sahne, hatIc, hatKenar);
  }
  const bantU = { uOfs: { value: 0 }, uRenk: { value: col(K.camgobegi) } };
  const bantMat = kaydet(
    new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: BANT_FS,
      uniforms: bantU,
      transparent: true,
    }),
  );
  sahne.add(new THREE.Mesh(kaydet(new THREE.PlaneGeometry(bantL, 0.8).rotateX(-Math.PI / 2).translate(bantCx, BANT_Y + 0.002, 0)), bantMat));

  /* AGV rotası: kesikli altın şerit + durak işaretleri */
  {
    const pts: number[] = [];
    for (let i = 0; i < AGV_ROTA.length; i++) {
      const a = AGV_ROTA[i], b = AGV_ROTA[(i + 1) % AGV_ROTA.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s < L; s += 0.42) {
        const e = Math.min(L, s + 0.24);
        pts.push(a[0] + ((b[0] - a[0]) * s) / L, 0.012, a[1] + ((b[1] - a[1]) * s) / L, a[0] + ((b[0] - a[0]) * e) / L, 0.012, a[1] + ((b[1] - a[1]) * e) / L);
      }
    }
    for (const d of [AGV_ROTA[0], AGV_ROTA[3]]) {
      const r = 0.55;
      for (let i = 0; i < 4; i++) {
        const sx = i < 2 ? -1 : 1, sz = i % 2 ? -1 : 1;
        pts.push(d[0] + sx * r, 0.012, d[1] + sz * r, d[0] + sx * r * 0.45, 0.012, d[1] + sz * r);
        pts.push(d[0] + sx * r, 0.012, d[1] + sz * r, d[0] + sx * r, 0.012, d[1] + sz * r * 0.45);
      }
    }
    const g = kaydet(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const m = kaydet(new THREE.LineBasicMaterial({ color: col(K.sicak), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    sahne.add(new THREE.LineSegments(g, m));
  }
  const holoOrtam = sahne.children.slice(ortamBas);

  /* ---------- varlık fabrikası ---------- */
  const varliklar: Varlik[] = [];

  /* ---------- gerçekçi modeller: hepsi yüklenince tek seferde holografiğin yerini alır ---------- */
  const gercekIstek: Promise<unknown>[] = [];
  const gercekBaglar: (() => void)[] = [];
  let gercekAktif = false;
  let depoD: DepoDetay | null = null;
  /**
   * v'nin gerçekçi modeli. `kopya`: [holografik nesne, GLB düğüm adı]; düğüm her karede holografik eşinin yerel
   * konum/dönüş/görünürlüğünü alır. `sakla`: gerçekçi modda da görünür kalacak holografik nesneler (ör. tarama ışını).
   */
  function gercekBagla(
    v: Varlik,
    url: string,
    kabukYon: Record<string, [number, number, number]>,
    kopya: [THREE.Object3D, string][] = [],
    ek: { sakla?: THREE.Object3D[]; hareket?: (dt: number, m: GercekModel) => void; kutuUstY?: number } = {},
  ) {
    if (!gy) return;
    gercekIstek.push(
      gy.model(url, { kabukYon, golgeVer: golgeli, golgeAl: golgeli }).then((m) => {
        gercekBaglar.push(() => {
          for (const c of v.grup.children) if (!ek.sakla?.includes(c)) c.visible = false;
          v.grup.add(m.kok);
          v.kabuk = m.kabuk;
          if (ek.kutuUstY) v.kutu.max.y = ek.kutuUstY;
          const eslik = kopya.map(([h, ad]) => [h, m.dugum[ad]] as const).filter(([, d]) => !!d);
          const eski = v.guncelle;
          v.guncelle = (dt) => {
            eski(dt);
            for (const [h, d] of eslik) {
              d.position.copy(h.position);
              d.quaternion.copy(h.quaternion);
              // grubun doğrudan çocukları holografik görünümden gizlendi; görünürlük yalnız alt parçalarda anlamlı
              if (h.parent !== v.grup) d.visible = h.visible;
            }
            ek.hareket?.(dt, m);
          };
          v.gercek = m;
        });
      }),
    );
  }

  function varlikKur(i: number, kutuMin: [number, number, number], kutuMax: [number, number, number], isikKonum: [number, number, number]) {
    const m = MAKINELER[i];
    const grup = new THREE.Group();
    grup.position.set(m.konum[0], 0, m.konum[1]);
    sahne.add(grup);
    const renk = col(K.camgobegi);
    const alfa = { value: 1 };
    const uRenk = { value: renk };
    const holo = kaydet(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: HOLO_FS, uniforms: { uRenk, uAlfa: alfa, uT, uIzgara: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const kafes = kaydet(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: HOLO_FS, uniforms: { uRenk, uAlfa: alfa, uT, uIzgara: { value: 14 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const kenar = kaydet(new THREE.LineBasicMaterial({ color: renk, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    const icKenar = kaydet(new THREE.LineBasicMaterial({ color: col(K.camgobegi), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    const ic = kaydet(new THREE.MeshStandardMaterial({ color: col("#1a3b66"), metalness: 0.5, roughness: 0.45, emissive: col("#0a2448"), emissiveIntensity: 0.5 }));
    const vurgu = kaydet(new THREE.MeshStandardMaterial({ color: col("#6b4a12"), metalness: 0.6, roughness: 0.35, emissive: col(K.sicak), emissiveIntensity: 0.18 }));
    const isik = kaydet(new THREE.MeshBasicMaterial({ color: col(K.neon) }));
    const isikM = new THREE.Mesh(kaydet(silindir(0.07, 0.07, 0.18, 12)), isik);
    isikM.position.set(...isikKonum);
    grup.add(isikM);
    const v: Varlik = {
      grup,
      kabuk: [],
      renk,
      hedefRenk: col(K.camgobegi),
      alfa,
      kenar,
      icKenar,
      ic,
      vurgu,
      isik,
      isikKonum: new THREE.Vector3(...isikKonum),
      ac: 0,
      soluk: 1,
      kutu: new THREE.Box3(new THREE.Vector3(...kutuMin), new THREE.Vector3(...kutuMax)),
      guncelle: () => {},
    };
    // ayak izi köşebentleri (kabuk rengiyle)
    const [x0, , z0] = kutuMin, [x1, , z1] = kutuMax;
    const k = 0.35, y = 0.015, m0 = 0.12;
    const fp: number[] = [];
    for (const [cx, cz, sx, sz] of [[x0 - m0, z0 - m0, 1, 1], [x1 + m0, z0 - m0, -1, 1], [x0 - m0, z1 + m0, 1, -1], [x1 + m0, z1 + m0, -1, -1]]) {
      fp.push(cx, y, cz, cx + sx * k, y, cz, cx, y, cz, cx, y, cz + sz * k);
    }
    const fg = kaydet(new THREE.BufferGeometry());
    fg.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
    grup.add(new THREE.LineSegments(fg, kenar));

    const kabukEkle = (g: THREE.BufferGeometry, yon: [number, number, number], izgara = false) => {
      const c = new THREE.Vector3();
      g.computeBoundingBox();
      g.boundingBox!.getCenter(c);
      g.translate(-c.x, -c.y, -c.z);
      const mesh = new THREE.Mesh(kaydet(g), izgara ? kafes : holo);
      mesh.renderOrder = 2;
      mesh.add(new THREE.LineSegments(kaydet(new THREE.EdgesGeometry(g, 30)), kenar));
      mesh.position.copy(c);
      grup.add(mesh);
      v.kabuk.push({ o: mesh, taban: c.clone(), yon: new THREE.Vector3(...yon) });
    };
    /** hareketli iç parça: kendi konturuyla */
    const parca = (g: THREE.BufferGeometry, mat: THREE.Material = ic, kenarli = true) => {
      const mesh = new THREE.Mesh(kaydet(g), mat);
      if (kenarli) mesh.add(new THREE.LineSegments(kaydet(new THREE.EdgesGeometry(g, 30)), icKenar));
      return mesh;
    };
    return { v, kabukEkle, parca };
  }

  /* ----- CNC-01 ----- */
  {
    const { v, kabukEkle, parca } = varlikKur(0, [-1.45, 0, -1.15], [1.45, 2.4, 1.15], [1.2, 2.47, -0.9]);
    const s = new Paket(), a = new Paket();
    s.ekle(kutu(2.9, 0.3, 2.3, 0, 0.15, 0));
    s.ekle(kutu(2.2, 0.4, 1.5, 0, 0.5, 0));
    s.ekle(kutu(1.1, 0.1, 0.9, 0.1, 0.75, 0.1));
    s.ekle(kutu(0.7, 1.7, 0.55, 0.15, 1.15, -0.72));
    s.ekle(kutu(0.12, 0.9, 0.12, -1.0, 1.0, -0.3));
    s.ekle(kutu(0.5, 0.05, 0.55, 1.22, 0.8, 0));
    s.ekle(kutu(0.06, 1.0, 0.06, 1.2, 0.8, 1.32));
    a.ekle(kutu(0.62, 0.5, 0.42, 0.95, 0.55, -0.78));
    a.ekle(kutu(0.42, 0.06, 0.05, 1.2, 1.45, 1.34));
    s.kur(v.grup, v.ic, v.icKenar);
    a.kur(v.grup, v.vurgu, v.icKenar);
    const ekran = new THREE.Mesh(kaydet(new THREE.PlaneGeometry(0.42, 0.28)), kaydet(new THREE.MeshBasicMaterial({ color: col(K.camgobegi), transparent: true, opacity: 0.55 })));
    ekran.position.set(1.2, 1.25, 1.36);
    v.grup.add(ekran);
    const kafa = new THREE.Group();
    kafa.add(parca(new THREE.BoxGeometry(0.42, 0.36, 0.42)));
    const mil = parca(silindir(0.09, 0.08, 0.42, 16).translate(0, -0.39, 0));
    kafa.add(mil);
    const takim = parca(silindir(0.035, 0.012, 0.22, 10), v.vurgu, false);
    takim.position.y = -0.71;
    kafa.add(takim);
    v.grup.add(kafa);
    const is = parca(new THREE.BoxGeometry(0.4, 0.22, 0.4), v.vurgu);
    is.position.set(0.1, 0.92, 0.1);
    v.grup.add(is);
    const magazin = new THREE.Group();
    magazin.position.set(-0.98, 1.5, -0.3);
    {
      const p = new Paket();
      p.ekle(silindir(0.42, 0.42, 0.08, 28).rotateZ(Math.PI / 2));
      const g: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 12; k++) {
        const a2 = (k / 12) * TAU;
        g.push(silindir(0.04, 0.04, 0.2, 8).rotateZ(Math.PI / 2).translate(0.1, Math.cos(a2) * 0.36, Math.sin(a2) * 0.36));
      }
      const disk = new THREE.Mesh(birlestir([p.govde[0]]), v.ic);
      disk.add(new THREE.LineSegments(birlestir(p.kenar), v.icKenar));
      const yuva = new THREE.Mesh(birlestir(g), v.vurgu);
      kaydet(disk.geometry);
      kaydet((disk.children[0] as THREE.LineSegments).geometry);
      kaydet(yuva.geometry);
      magazin.add(disk, yuva);
    }
    v.grup.add(magazin);
    kabukEkle(kutu(2.9, 0.05, 2.3, 0, 2.33, 0), [0, 1.3, 0]);
    kabukEkle(kutu(2.9, 2.0, 0.04, 0, 1.3, 1.15), [0, 0.3, 0.75]);
    kabukEkle(kutu(2.9, 2.0, 0.04, 0, 1.3, -1.15), [0, 0.3, -0.75]);
    kabukEkle(kutu(0.04, 2.0, 2.3, -1.45, 1.3, 0), [-0.75, 0.3, 0]);
    kabukEkle(kutu(0.04, 2.0, 2.3, 1.45, 1.3, 0), [0.75, 0.3, 0]);
    let faz = 0, mag = 0;
    v.guncelle = (dt) => {
      if (sim.cnc.isliyor) faz += dt;
      kafa.position.set(0.1 + 0.3 * Math.sin(faz * 1.3), 1.93 + 0.06 * Math.sin(faz * 3.1), 0.1 + 0.14 * Math.sin(faz * 2.1));
      if (sim.cnc.isliyor) takim.rotation.y += dt * 40;
      mag += dt;
      if (sim.cnc.isliyor) magazin.rotation.x = Math.floor(mag / 2.6) * (TAU / 12) + Math.min(1, (mag % 2.6) / 0.5) * (TAU / 12);
    };
    // gerçekçi CNC'nin eksenleri holografik kafadan farklı kurulu (X tabla, Y kızak, Z mil): kendi hareketi var
    const tabanP = new Map<THREE.Object3D, THREE.Vector3>();
    const p0 = (o: THREE.Object3D) => {
      let p = tabanP.get(o);
      if (!p) tabanP.set(o, (p = o.position.clone()));
      return p;
    };
    gercekBagla(
      v,
      "/fabrika/cnc.glb",
      {
        CNC_kabuk_ust: [0, 0.9, 0],
        CNC_kabuk_sol: [-0.75, 0.12, 0],
        CNC_kabuk_sag: [0.62, 0.12, 0],
        CNC_kabuk_arka: [0, 0.12, -0.7],
        CNC_kapi_sol: [-0.45, 0, 0],
        CNC_kapi_sag: [0.45, 0, 0],
      },
      [],
      {
        kutuUstY: 2.75,
        hareket: (dt, m) => {
          const d = m.dugum;
          if (d.CNC_tabla) d.CNC_tabla.position.x = p0(d.CNC_tabla).x + 0.2 * Math.sin(faz * 1.3);
          if (d.CNC_kizak) d.CNC_kizak.position.z = p0(d.CNC_kizak).z + 0.06 * Math.sin(faz * 2.1);
          if (d.CNC_mil_kafa) d.CNC_mil_kafa.position.y = p0(d.CNC_mil_kafa).y + 0.02 + 0.02 * Math.sin(faz * 3.1);
          if (d.CNC_takim && sim.cnc.isliyor) d.CNC_takim.rotation.y += dt * 40;
          if (d.CNC_magazin && sim.cnc.isliyor) d.CNC_magazin.rotation.x = Math.floor(mag / 2.6) * (Math.PI / 10) + Math.min(1, (mag % 2.6) / 0.5) * (Math.PI / 10);
        },
      },
    );
    varliklar.push(v);
  }

  /* ----- robotlar ----- */
  type Robot = { taret: THREE.Group; omuz: THREE.Group; dirsek: THREE.Group; bilek: THREE.Group; uc: THREE.Object3D; hedef: THREE.Vector3; anlik: THREE.Vector3 };
  function robotKur(i: number, yz: 1 | -1, montaj: boolean) {
    const zMin = yz > 0 ? -1.6 : -0.9, zMax = yz > 0 ? 0.9 : 1.6;
    const { v, kabukEkle, parca } = varlikKur(i, [-1.3, 0, zMin], [1.3, 2.3, zMax], [1.22, 2.05, -yz * 1.55]);
    const s = new Paket(), a = new Paket();
    s.ekle(kutu(0.8, 0.14, 0.8, 0, 0.07, 0));
    s.ekle(silindir(0.34, 0.38, 0.32, 24).translate(0, 0.3, 0));
    for (const [x, z] of [[-1.3, -yz * 1.6], [1.3, -yz * 1.6], [-1.3, yz * 0.9], [1.3, yz * 0.9]]) s.ekle(kutu(0.07, 1.95, 0.07, x, 0.975, z), false);
    if (montaj) {
      s.ekle(kutu(0.9, 0.06, 0.6, 0, 0.8, -yz * 1.15));
      for (const [dx, dz] of [[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]]) s.ekle(kutu(0.05, 0.77, 0.05, dx, 0.385, -yz * 1.15 + dz), false);
      for (let k = 0; k < 6; k++) a.ekle(kutu(0.14, 0.08, 0.14, -0.3 + (k % 3) * 0.3, 0.87, -yz * 1.15 - 0.13 + Math.floor(k / 3) * 0.26), false);
    } else {
      a.ekle(kutu(0.35, 0.3, 0.3, 0.6, 0.3, -yz * 0.55));
      a.ekle(silindir(0.16, 0.16, 0.12, 20).rotateX(Math.PI / 2).translate(0.6, 0.62, -yz * 0.55));
      s.ekle(kutu(0.5, 0.6, 0.4, -0.75, 0.3, -yz * 1.2));
    }
    s.kur(v.grup, v.ic, v.icKenar);
    a.kur(v.grup, v.vurgu, v.icKenar);

    const taret = new THREE.Group();
    taret.position.y = 0.46;
    taret.add(parca(silindir(0.3, 0.32, 0.22, 24)));
    taret.add(parca(new THREE.BoxGeometry(0.3, 0.42, 0.5).translate(0, 0.2, 0)));
    const omuz = new THREE.Group();
    omuz.position.y = H0 - 0.46;
    omuz.add(parca(silindir(0.2, 0.2, 0.58, 24).rotateX(Math.PI / 2), v.vurgu));
    omuz.add(parca(new THREE.BoxGeometry(L1, 0.2, 0.24).translate(L1 / 2, 0, 0)));
    const dirsek = new THREE.Group();
    dirsek.position.x = L1;
    dirsek.add(parca(silindir(0.15, 0.15, 0.42, 20).rotateX(Math.PI / 2), v.vurgu));
    dirsek.add(parca(silindir(0.08, 0.11, L2, 14).rotateZ(-Math.PI / 2).translate(L2 / 2, 0, 0)));
    const bilek = new THREE.Group();
    bilek.position.x = L2;
    bilek.add(parca(silindir(0.09, 0.09, 0.24, 16).rotateX(Math.PI / 2), v.vurgu));
    const uc = new THREE.Object3D();
    uc.position.x = L3;
    if (montaj) {
      bilek.add(parca(new THREE.BoxGeometry(0.12, 0.22, 0.22).translate(0.15, 0, 0)));
      const p1 = parca(new THREE.BoxGeometry(0.14, 0.04, 0.05), v.ic, false);
      const p2 = parca(new THREE.BoxGeometry(0.14, 0.04, 0.05), v.ic, false);
      p1.position.set(0.27, 0, 0.07);
      p2.position.set(0.27, 0, -0.07);
      bilek.add(p1, p2);
      const parcaTut = parca(new THREE.BoxGeometry(0.14, 0.08, 0.14), v.vurgu, false);
      parcaTut.rotation.z = Math.PI / 2;
      parcaTut.position.x = L3 + 0.02;
      parcaTut.visible = false;
      bilek.add(parcaTut);
      uc.userData = { p1, p2, parcaTut };
    } else {
      bilek.add(parca(silindir(0.05, 0.035, L3 * 0.85, 12).rotateZ(-Math.PI / 2).translate(L3 * 0.42, 0, 0)));
    }
    bilek.add(uc);
    dirsek.add(bilek);
    omuz.add(dirsek);
    taret.add(omuz);
    v.grup.add(taret);

    // emniyet hücresi: kafes paneller (kabuk)
    const derin = 2.5;
    kabukEkle(kutu(2.6, 1.9, 0.03, 0, 0.98, -yz * 1.6), [0, 0.35, -yz * 0.8], true);
    kabukEkle(kutu(0.03, 1.9, derin, -1.3, 0.98, -yz * 0.35), [-0.8, 0.35, 0], true);
    kabukEkle(kutu(0.03, 1.9, derin, 1.3, 0.98, -yz * 0.35), [0.8, 0.35, 0], true);
    kabukEkle(kutu(2.6, 0.04, derin, 0, 1.95, -yz * 0.35), [0, 1.1, 0]);
    const r: Robot = { taret, omuz, dirsek, bilek, uc, hedef: new THREE.Vector3(0.5, 1.5, yz * 0.6), anlik: new THREE.Vector3(0.5, 1.5, yz * 0.6) };
    const kopya: [THREE.Object3D, string][] = [[taret, "ROB_taret"], [omuz, "ROB_omuz"], [dirsek, "ROB_dirsek"], [bilek, "ROB_bilek"]];
    if (montaj) {
      const u = uc.userData as { p1: THREE.Object3D; p2: THREE.Object3D; parcaTut: THREE.Object3D };
      kopya.push([u.p1, "ROB_parmak1"], [u.p2, "ROB_parmak2"], [u.parcaTut, "ROB_tutulan"]);
    }
    gercekBagla(
      v,
      montaj ? "/fabrika/rob-montaj.glb" : "/fabrika/rob-kaynak.glb",
      // montaj hücresinde "arka" kafes kameraya bakan taraftadır: öne kaymak yerine sürgü gibi yana çekilir
      { ROB_kabuk_arka: montaj ? [-2.75, 0, 0.12] : [0, 0.35, -yz * 0.8], ROB_kabuk_sol: [-0.8, 0.35, 0], ROB_kabuk_sag: [0.8, 0.35, 0], ROB_kabuk_ust: [0, 1.1, 0] },
      kopya,
    );
    return { v, r };
  }

  function ik(r: Robot, p: THREE.Vector3) {
    const yaw = Math.atan2(-p.z, p.x);
    r.taret.rotation.y = yaw;
    const rr = Math.hypot(p.x, p.z);
    const wy = p.y + L3 - H0;
    const base = Math.atan2(wy, rr);
    const d = clamp(Math.hypot(rr, wy), Math.abs(L1 - L2) + 0.05, L1 + L2 - 0.01);
    const c = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
    const a1 = base + Math.acos(clamp(c, -1, 1));
    const ex = L1 * Math.cos(a1), ey = L1 * Math.sin(a1);
    const a2 = Math.atan2(d * Math.sin(base) - ey, d * Math.cos(base) - ex);
    r.omuz.rotation.z = a1;
    r.dirsek.rotation.z = a2 - a1;
    r.bilek.rotation.z = -Math.PI / 2 - a2;
  }

  /* kıvılcımlar ve kaynak parıltısı */
  const KIV = opt.hafif ? 36 : 80;
  const kivPos = new Float32Array(KIV * 3), kivHiz = new Float32Array(KIV * 3), kivOmur = new Float32Array(KIV), kivRenk = new Float32Array(KIV * 3);
  const kivGeo = kaydet(new THREE.BufferGeometry());
  const kivPA = new THREE.BufferAttribute(kivPos, 3).setUsage(THREE.DynamicDrawUsage);
  const kivRA = new THREE.BufferAttribute(kivRenk, 3).setUsage(THREE.DynamicDrawUsage);
  kivGeo.setAttribute("position", kivPA);
  kivGeo.setAttribute("color", kivRA);
  // renkler 1'in üstünde: HDR tamponda bloom eşiğini geçsinler
  const kivilcim = new THREE.Points(kivGeo, kaydet(new THREE.PointsMaterial({ size: 0.07, map: parlama, color: new THREE.Color().setScalar(2.4), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  kivilcim.frustumCulled = false;
  sahne.add(kivilcim);
  /** kıvılcım izleri: her kıvılcım hız yönünde kısa bir çizgi (hareket bulanıklığı hissi) */
  const izPos = new Float32Array(KIV * 6), izRenk = new Float32Array(KIV * 6);
  const izGeo = kaydet(new THREE.BufferGeometry());
  const izPA = new THREE.BufferAttribute(izPos, 3).setUsage(THREE.DynamicDrawUsage);
  const izRA = new THREE.BufferAttribute(izRenk, 3).setUsage(THREE.DynamicDrawUsage);
  izGeo.setAttribute("position", izPA);
  izGeo.setAttribute("color", izRA);
  const kivIz = new THREE.LineSegments(izGeo, kaydet(katkiliYap(new THREE.LineBasicMaterial({ vertexColors: true }))));
  kivIz.frustumCulled = false;
  sahne.add(kivIz);
  const kaynakIsik = new THREE.Sprite(kaydet(new THREE.SpriteMaterial({ map: parlama, color: col(K.sicakAcik).multiplyScalar(2.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  kaynakIsik.scale.setScalar(0.6);
  sahne.add(kaynakIsik);
  /**
   * Kaynak arkının çevreye vurduğu titrek ışık. Işık sayısı değişince tüm malzemeler yeniden derlendiğinden ışık
   * baştan sahnededir, ark yokken yalnız şiddeti sıfırlanır. Hafif kademede yok (her pikselde ek ışık hesabı).
   */
  const kaynakLamba = renderer && !opt.hafif ? new THREE.PointLight(col("#ffb45c"), 0, 4, 2) : null;
  if (kaynakLamba) sahne.add(kaynakLamba);
  let kivI = 0;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

  {
    const { v, r } = robotKur(1, 1, false);
    const ist = 0;
    v.guncelle = (dt) => {
      const s = sim.ist[ist];
      const ariza = sim.ariza === 1;
      let kaynak = false;
      if (!ariza) {
        if (s.urun >= 0) {
          const p = s.ilerleme;
          if (p < 0.16 || p > 0.88) r.hedef.set(0, 1.5, 1.55);
          else {
            const u = (p - 0.16) / 0.72;
            r.hedef.set(-0.2 + 0.4 * u, BANT_Y + URUN.h + 0.04 + 0.012 * Math.sin(t * 38), 1.75 - URUN.d / 2 - 0.02);
            kaynak = true;
          }
        } else r.hedef.set(-0.55, 1.55, 0.75);
        r.anlik.lerp(r.hedef, 1 - Math.exp(-dt * 9));
      }
      ik(r, r.anlik);
      const yak = kaynak && r.anlik.distanceTo(r.hedef) < 0.08;
      kaynakIsik.visible = yak;
      if (kaynakLamba) kaynakLamba.intensity = 0;
      if (yak) {
        v.grup.updateMatrixWorld(true);
        r.uc.getWorldPosition(tmp);
        kaynakIsik.position.copy(tmp);
        kaynakIsik.scale.setScalar(0.4 + 0.35 * Math.random());
        if (kaynakLamba) {
          kaynakLamba.position.set(tmp.x, tmp.y + 0.12, tmp.z + 0.12);
          kaynakLamba.intensity = (2 + 3.5 * Math.random()) * (1 + 0.6 * gece);
        }
        const adet = opt.hafif ? 1 : 3;
        for (let k = 0; k < adet; k++) {
          const j = kivI++ % KIV;
          kivPos.set([tmp.x, tmp.y, tmp.z], j * 3);
          const a = Math.random() * TAU, h = 0.8 + Math.random() * 1.8;
          kivHiz.set([Math.cos(a) * h, 0.6 + Math.random() * 2.2, Math.sin(a) * h], j * 3);
          kivOmur[j] = 1;
        }
      }
    };
    varliklar.push(v);
  }
  {
    const { v, r } = robotKur(2, -1, true);
    const ist = 1;
    const ud = r.uc.userData as { p1: THREE.Mesh; p2: THREE.Mesh; parcaTut: THREE.Mesh };
    v.guncelle = (dt) => {
      const s = sim.ist[ist];
      const ariza = sim.ariza === 2;
      let tut = false;
      if (!ariza) {
        if (s.urun >= 0) {
          const p = s.ilerleme;
          const ty = 0.84 + 0.08;
          if (p < 0.12) r.hedef.set(0, 1.35, 1.15);
          else if (p < 0.28) r.hedef.set(0, ty + 0.02, 1.15);
          else if (p < 0.45) r.hedef.set(0, 1.45, 1.15);
          else if (p < 0.62) r.hedef.set(0, 1.45, -1.75);
          else if (p < 0.8) r.hedef.set(0, BANT_Y + URUN.h + 0.09, -1.75);
          else r.hedef.set(0, 1.5, -1.75);
          tut = p > 0.22 && p < 0.76;
        } else r.hedef.set(0.6, 1.55, -0.2);
        r.anlik.lerp(r.hedef, 1 - Math.exp(-dt * 9));
        ud.parcaTut.visible = tut;
        const acik = tut ? 0.05 : 0.08;
        ud.p1.position.z = acik;
        ud.p2.position.z = -acik;
      }
      ik(r, r.anlik);
    };
    varliklar.push(v);
  }

  /* ----- KAL-01 ----- */
  {
    const { v, kabukEkle } = varlikKur(3, [-0.7, 0, -1.3], [0.95, 2.45, 1.0], [0.52, 2.5, -0.85]);
    const s = new Paket(), a = new Paket();
    for (const [x, z] of [[-0.55, -0.85], [0.55, -0.85], [-0.55, 0.85], [0.55, 0.85]]) s.ekle(kutu(0.14, 1.95, 0.14, x, 0.975, z));
    s.ekle(kutu(1.24, 0.12, 1.84, 0, 1.98, 0));
    s.ekle(kutu(0.5, 1.0, 0.35, 0.72, 0.5, -1.12));
    for (const z of [-0.35, 0, 0.35]) a.ekle(silindir(0.07, 0.09, 0.18, 16).translate(0, 1.83, z));
    a.ekle(silindir(0.06, 0.08, 0.16, 14).rotateX(0.7).translate(0, 1.6, 0.68));
    a.ekle(silindir(0.06, 0.08, 0.16, 14).rotateX(-0.7).translate(0, 1.6, -0.68));
    s.kur(v.grup, v.ic, v.icKenar);
    a.kur(v.grup, v.vurgu, v.icKenar);
    const halkaMat = kaydet(new THREE.MeshBasicMaterial({ color: col(K.camgobegi), transparent: true, opacity: 0.85 }));
    const halka = new THREE.Mesh(kaydet(new THREE.TorusGeometry(0.36, 0.022, 8, 40).rotateX(Math.PI / 2)), halkaMat);
    halka.position.y = 1.7;
    v.grup.add(halka);
    const isin = new THREE.Mesh(kaydet(new THREE.PlaneGeometry(0.86, 1.62 - BANT_Y).rotateY(Math.PI / 2)), isinMat);
    isin.position.y = (1.62 + BANT_Y) / 2;
    v.grup.add(isin);
    kabukEkle(kutu(1.32, 0.42, 1.92, 0, 2.25, 0), [0, 1.1, 0]);
    kabukEkle(kutu(1.32, 1.2, 0.04, 0, 1.4, 0.96), [0, 0.2, 0.8]);
    kabukEkle(kutu(1.32, 1.2, 0.04, 0, 1.4, -0.96), [0, 0.2, -0.8]);
    v.guncelle = () => {
      const s2 = sim.ist[2];
      const ariza = sim.ariza === 3;
      const p = s2.urun >= 0 ? s2.ilerleme : 0;
      isin.position.x = -0.26 + 0.52 * p;
      isinMat.uniforms.uAlfa.value = s2.urun >= 0 && !ariza ? Math.sin(p * Math.PI) * 0.9 : 0;
      halkaMat.opacity = ariza ? 0.25 + 0.2 * Math.sin(t * 9) : s2.urun >= 0 ? 0.95 : 0.55;
      halkaMat.color.set(ariza ? K.hata : K.camgobegi);
    };
    const beyaz = new THREE.Color("#f4f8ff"), kirmizi = new THREE.Color("#ff2a1a");
    gercekBagla(v, "/fabrika/kalite.glb", { KAL_kabuk_ust: [0, 1.1, 0], KAL_kabuk_on: [0, 0.2, 0.8], KAL_kabuk_arka: [0, 0.2, -0.8] }, [], {
      sakla: [isin],
      hareket: (_dt, m) => {
        // LED halka: ürün altındayken tam, boşta kısık; arızada kırmızı yanıp söner
        const led = m.malzeme.led_halka;
        if (!led) return;
        const ariza = sim.ariza === 3;
        led.emissive.copy(ariza ? kirmizi : beyaz);
        led.emissiveIntensity = (ariza ? (Math.sin(t * 9) > 0 ? 5 : 0.4) : sim.ist[2].urun >= 0 ? 8 : 3) * (1 + 0.5 * gece);
      },
    });
    varliklar.push(v);
  }

  /* ----- PAK-01 ----- */
  {
    const { v, kabukEkle, parca } = varlikKur(4, [-1.1, 0, -1.2], [1.1, 2.4, 1.2], [0.88, 2.47, -1.0]);
    const s = new Paket(), a = new Paket();
    for (const [x, z] of [[-1.05, -1.15], [1.05, -1.15], [-1.05, 1.15], [1.05, 1.15]]) s.ekle(kutu(0.09, 2.3, 0.09, x, 1.15, z), false);
    s.ekle(kutu(2.1, 0.08, 0.09, 0, 2.28, 1.15), false);
    s.ekle(kutu(2.1, 0.08, 0.09, 0, 2.28, -1.15), false);
    s.ekle(kutu(0.3, 0.4, 0.3, 0, 2.08, 0));
    s.ekle(kutu(0.75, 0.12, 0.45, -0.2, 0.06, -0.85));
    for (let k = 0; k < 6; k++) a.ekle(kutu(0.7, 0.05, 0.42, -0.2, 0.16 + k * 0.08, -0.85), false);
    a.ekle(kutu(0.36, 0.5, 0.36, 0.7, 1.25, 0.75));
    a.ekle(silindir(0.04, 0.04, 0.5, 8).rotateX(Math.PI / 2).translate(0.45, 1.25, 0.45));
    s.kur(v.grup, v.ic, v.icKenar);
    a.kur(v.grup, v.vurgu, v.icKenar);
    const pres = new THREE.Group();
    pres.add(parca(new THREE.BoxGeometry(0.56, 0.1, 0.56)));
    pres.add(parca(silindir(0.05, 0.05, 0.7, 10).translate(0, 0.38, 0)));
    v.grup.add(pres);
    const kanat1 = parca(new THREE.BoxGeometry(0.5, 0.03, 0.22).translate(0, 0, 0.11));
    const kanat2 = parca(new THREE.BoxGeometry(0.5, 0.03, 0.22).translate(0, 0, -0.11));
    kanat1.position.set(0, 1.25, 0.24);
    kanat2.position.set(0, 1.25, -0.24);
    v.grup.add(kanat1, kanat2);
    kabukEkle(kutu(2.2, 0.05, 2.4, 0, 2.33, 0), [0, 1.3, 0]);
    kabukEkle(kutu(2.2, 2.0, 0.04, 0, 1.3, 1.2), [0, 0.3, 0.75]);
    kabukEkle(kutu(2.2, 2.0, 0.04, 0, 1.3, -1.2), [0, 0.3, -0.75]);
    kabukEkle(kutu(0.04, 1.2, 2.4, -1.1, 1.7, 0), [-0.75, 0.3, 0]);
    kabukEkle(kutu(0.04, 2.0, 2.4, 1.1, 1.3, 0), [0.75, 0.3, 0]);
    v.guncelle = () => {
      const s2 = sim.ist[3];
      const p = s2.urun >= 0 ? s2.ilerleme : 0;
      const bas = s2.urun >= 0 ? Math.sin(clamp((p - 0.25) / 0.5, 0, 1) * Math.PI) : 0;
      pres.position.y = 1.75 - bas * 0.62;
      const kat = s2.urun >= 0 ? clamp((p - 0.55) / 0.3, 0, 1) : 0;
      kanat1.rotation.x = -kat * 1.4;
      kanat2.rotation.x = kat * 1.4;
    };
    gercekBagla(
      v,
      "/fabrika/paket.glb",
      { PAK_kabuk_ust: [0, 1.3, 0], PAK_kabuk_on: [0, 0.3, 0.75], PAK_kabuk_arka: [0, 0.3, -0.75], PAK_kabuk_sol: [-0.75, 0.3, 0], PAK_kabuk_sag: [0.75, 0.3, 0] },
      [[pres, "PAK_pres"], [kanat1, "PAK_kanat1"], [kanat2, "PAK_kanat2"]],
    );
    varliklar.push(v);
  }

  /* ----- AGV-01 ----- */
  let agvYon = sim.agv.yon;
  {
    const { v, kabukEkle, parca } = varlikKur(5, [-0.66, 0, -0.45], [0.66, 0.62, 0.45], [-0.5, 0.52, 0.3]);
    const s = new Paket(), a = new Paket();
    s.ekle(kutu(1.25, 0.2, 0.82, 0, 0.17, 0));
    for (const [x, z] of [[-0.4, 0.42], [0.4, 0.42], [-0.4, -0.42], [0.4, -0.42]]) s.ekle(silindir(0.1, 0.1, 0.07, 16).rotateX(Math.PI / 2).translate(x, 0.1, z));
    s.ekle(silindir(0.09, 0.09, 0.1, 14).translate(0.52, 0.32, 0));
    a.ekle(kutu(0.55, 0.14, 0.5, -0.15, 0.33, 0));
    a.ekle(silindir(0.07, 0.07, 0.2, 12).rotateX(Math.PI / 2).translate(0.38, 0.2, 0.24));
    a.ekle(silindir(0.07, 0.07, 0.2, 12).rotateX(Math.PI / 2).translate(0.38, 0.2, -0.24));
    s.kur(v.grup, v.ic, v.icKenar);
    a.kur(v.grup, v.vurgu, v.icKenar);
    const serit = new THREE.Mesh(kaydet(new THREE.BoxGeometry(0.03, 0.05, 0.6)), kaydet(new THREE.MeshBasicMaterial({ color: col(K.camgobegi) })));
    serit.position.set(0.635, 0.2, 0);
    v.grup.add(serit);
    const lidar = parca(silindir(0.08, 0.08, 0.07, 6), v.vurgu);
    lidar.position.set(0.52, 0.42, 0);
    v.grup.add(lidar);
    kabukEkle(kutu(1.25, 0.06, 0.84, 0, 0.42, 0), [0, 0.75, 0]);
    kabukEkle(kutu(1.25, 0.18, 0.03, 0, 0.22, 0.43), [0, 0, 0.35]);
    kabukEkle(kutu(1.25, 0.18, 0.03, 0, 0.22, -0.43), [0, 0, -0.35]);
    v.guncelle = (dt) => {
      const a2 = sim.agv;
      v.grup.position.set(a2.x, 0, a2.z);
      let d = a2.yon - agvYon;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      agvYon += d * (1 - Math.exp(-dt * 6));
      v.grup.rotation.y = agvYon;
      if (sim.ariza !== AGV_I) lidar.rotation.y += dt * 9;
    };
    gercekBagla(v, "/fabrika/agv.glb", { AGV_kabuk_ust: [0, 0.75, 0], AGV_kabuk_on: [0, 0, 0.35], AGV_kabuk_arka: [0, 0, -0.35] });
    varliklar.push(v);
  }

  /* ----- DEP-01 ----- */
  const depoMerkez = new THREE.Vector3(MAKINELER[DEPO_I].konum[0], 0, MAKINELER[DEPO_I].konum[1]);
  const depoKutu = new THREE.InstancedMesh(kaydet(new THREE.BoxGeometry(0.74, 0.42, 0.74)), koliMat, DEPO_YUVA);
  depoKutu.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  depoKutu.frustumCulled = false;
  {
    const zMin = DEPO.z0 - 0.5 - depoMerkez.z, zMax = DEPO.z0 + DEPO.goz - 0.5 - depoMerkez.z;
    const { v, kabukEkle, parca } = varlikKur(6, [-1.85, 0, zMin - 0.1], [1.85, 4.15, zMax + 0.1], [1.6, 4.2, zMax - 0.1]);
    const s = new Paket();
    const top = DEPO.kat * DEPO.katY + 0.2;
    for (const sx of DEPO.sira) {
      const lx = sx - depoMerkez.x;
      for (const yan of [-0.55, 0.55]) {
        for (let b = 0; b <= DEPO.goz; b++) s.ekle(kutu(0.06, top, 0.06, lx + yan, top / 2, zMin + b), false);
        for (let l = 0; l <= DEPO.kat; l++) s.ekle(kutu(0.05, 0.07, DEPO.goz, lx + yan, 0.12 + l * DEPO.katY, (zMin + zMax) / 2), l === 0 || l === DEPO.kat);
      }
    }
    s.ekle(kutu(0.14, 0.04, zMax - zMin + 1.4, 0, 0.02, (zMin + zMax) / 2 + 0.7));
    s.ekle(kutu(0.1, 0.06, zMax - zMin + 1.4, 0, top + 0.02, (zMin + zMax) / 2 + 0.7));
    s.kur(v.grup, v.ic, v.icKenar);
    const vinc = new THREE.Group();
    vinc.add(parca(new THREE.BoxGeometry(0.14, top, 0.14).translate(0, top / 2, 0)));
    vinc.add(parca(new THREE.BoxGeometry(0.5, 0.16, 0.42).translate(0, 0.1, 0)));
    const asansor = new THREE.Group();
    asansor.add(parca(new THREE.BoxGeometry(0.5, 0.1, 0.62), v.vurgu));
    const tasinan = new THREE.Mesh(depoKutu.geometry, koliMat);
    tasinan.position.y = 0.26;
    asansor.add(tasinan);
    vinc.add(asansor);
    v.grup.add(vinc);
    depoKutu.position.set(-depoMerkez.x, 0, -depoMerkez.z);
    v.grup.add(depoKutu);
    const dRenk = new THREE.Color();
    for (let k = 0; k < DEPO_YUVA; k++) {
      dRenk.set(k % 7 === 0 ? K.camgobegi : K.sicak).multiplyScalar(0.55 + ((k * 37) % 10) / 30);
      depoKutu.setColorAt(k, dRenk);
    }
    kabukEkle(kutu(0.04, top, zMax - zMin, -1.82, top / 2, (zMin + zMax) / 2), [-0.9, 0.2, 0]);
    kabukEkle(kutu(0.04, top, zMax - zMin, 1.82, top / 2, (zMin + zMax) / 2), [0.9, 0.2, 0]);
    kabukEkle(kutu(3.64, 0.05, zMax - zMin, 0, top + 0.08, (zMin + zMax) / 2), [0, 1.3, 0]);
    kabukEkle(kutu(3.64, top, 0.04, 0, top / 2, zMin), [0, 0.2, -0.9]);
    const m4 = new THREE.Matrix4();
    const sifir = new THREE.Matrix4().makeScale(0, 0, 0);
    v.guncelle = () => {
      const d = sim.depo;
      vinc.position.z = d.vinc.z - depoMerkez.z;
      asansor.position.y = d.vinc.y + 0.1;
      tasinan.visible = d.vinc.gorev?.tip === "koy" || (d.vinc.gorev?.tip === "al" && d.vinc.bekle > 0.25);
      for (let k = 0; k < DEPO_YUVA; k++) {
        if (d.dolu[k]) {
          const [x, y, z] = depoYuva(k);
          m4.makeTranslation(x, y, z);
          depoKutu.setMatrixAt(k, m4);
        } else depoKutu.setMatrixAt(k, sifir);
      }
      depoKutu.instanceMatrix.needsUpdate = true;
    };
    gercekBagla(v, "/fabrika/depo.glb", { DEP_kabuk_sol: [-0.9, 0.2, 0], DEP_kabuk_sag: [0.9, 0.2, 0], DEP_kabuk_arka: [0, 0.2, -0.9] }, [[vinc, "DEP_vinc"], [asansor, "DEP_asansor"], [tasinan, "DEP_tasinan"]], {
      sakla: [depoKutu],
    });
    varliklar.push(v);
  }

  /* ---------- ürünler ve koliler ---------- */
  const URUN_MAX = 40;
  const urunler = new THREE.InstancedMesh(kaydet(new THREE.BoxGeometry(URUN.w, URUN.h, URUN.d)), urunMat, URUN_MAX);
  urunler.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  urunler.frustumCulled = false;
  const kapakMat = kaydet(new THREE.MeshStandardMaterial({ color: col("#8a5f16"), metalness: 0.6, roughness: 0.35, emissive: col(K.sicak), emissiveIntensity: 0.45 }));
  const kapak = new THREE.InstancedMesh(kaydet(new THREE.BoxGeometry(0.14, 0.08, 0.14)), kapakMat, URUN_MAX);
  kapak.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  kapak.frustumCulled = false;
  const KOLI_MAX = 16;
  const koliler = new THREE.InstancedMesh(kaydet(new THREE.BoxGeometry(KOLI, KOLI, KOLI)), koliMat, KOLI_MAX);
  koliler.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  koliler.frustumCulled = false;
  urunler.setColorAt(0, new THREE.Color());
  koliler.setColorAt(0, new THREE.Color());
  urunler.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  sahne.add(urunler, kapak, koliler);
  const R_HAM = col("#4f73a6"), R_KAYNAK = col("#7fa6dc"), R_KALITE = col(K.buz), R_KOLI = col("#d39433");
  const rTmp = new THREE.Color();
  const mTmp = new THREE.Matrix4(), qTmp = new THREE.Quaternion(), sTmp = new THREE.Vector3(), pTmp = new THREE.Vector3();
  const birim = new THREE.Vector3(1, 1, 1);
  const agvGrup = varliklar[AGV_I].grup;
  const ease = (x: number) => x * x * (3 - 2 * x);
  for (let k = 0; k < KOLI_MAX; k++) koliler.setColorAt(k, R_KOLI);

  function nesneleriYaz() {
    let n = 0, nk = 0;
    for (const u of sim.urunler) {
      if (n >= URUN_MAX) break;
      const x = HAT_X0 + u.s;
      let renk = u.asama >= 3 ? R_KALITE : u.asama >= 1 ? R_KAYNAK : R_HAM;
      if (u.islemde && u.asama === 0) renk = rTmp.copy(R_HAM).lerp(R_KAYNAK, clamp(u.islem / ISTASYONLAR[0].sure, 0, 1));
      sTmp.copy(birim);
      if (u.islemde && u.asama === 3) {
        const k = clamp((u.islem / ISTASYONLAR[3].sure - 0.45) / 0.35, 0, 1);
        renk = rTmp.copy(R_KALITE).lerp(R_KOLI, k);
        sTmp.set(1 + (KOLI / URUN.w - 1) * k, 1 + (KOLI / URUN.h - 1) * k, 1 + (KOLI / URUN.d - 1) * k);
      }
      const y = BANT_Y + (URUN.h * sTmp.y) / 2;
      mTmp.compose(pTmp.set(x, y, 0), qTmp.identity(), sTmp);
      urunler.setMatrixAt(n, mTmp);
      urunler.setColorAt(n, renk);
      const kapakli = u.asama >= 2 || (u.asama === 1 && u.islemde && u.islem / ISTASYONLAR[1].sure > 0.76);
      if (kapakli && !(u.islemde && u.asama === 3 && u.islem / ISTASYONLAR[3].sure > 0.5)) {
        mTmp.makeTranslation(x, BANT_Y + URUN.h + 0.04, 0);
        kapak.setMatrixAt(nk++, mTmp);
      }
      n++;
    }
    urunler.count = n;
    kapak.count = nk;
    urunler.instanceMatrix.needsUpdate = true;
    if (urunler.instanceColor) urunler.instanceColor.needsUpdate = true;
    kapak.instanceMatrix.needsUpdate = true;

    agvGrup.updateMatrixWorld(true);
    let c = 0;
    for (const k of sim.koliler) {
      if (c >= KOLI_MAX) break;
      let olcek = 1;
      if (k.faz === "serit") {
        const [tx, ty, tz] = koliYuva(k.yuva);
        const e = ease(k.t);
        pTmp.set(9.05 + (tx - 9.05) * e, BANT_Y - 0.06 + KOLI / 2 + (ty - (BANT_Y - 0.06 + KOLI / 2)) * e + Math.sin(e * Math.PI) * 0.18, tz * e);
      } else if (k.faz === "tampon") {
        pTmp.set(...koliYuva(k.yuva));
      } else {
        tmp.set(-0.42 + (k.agvYuva % 3) * 0.42, 0.45 + KOLI / 2 + Math.floor(k.agvYuva / 3) * (KOLI + 0.02), 0);
        agvGrup.localToWorld(tmp);
        if (k.faz === "agv") {
          const e = ease(k.t);
          tmp2.set(...koliYuva(k.yuva));
          pTmp.copy(tmp2).lerp(tmp, e);
          pTmp.y += Math.sin(e * Math.PI) * 0.35;
        } else {
          const e = ease(k.t);
          tmp2.set(DEPO.koridor, 0.9, DEPO.z0 + DEPO.goz - 0.2);
          pTmp.copy(tmp).lerp(tmp2, e);
          olcek = 1 - e * 0.85;
        }
      }
      mTmp.compose(pTmp, qTmp.identity(), sTmp.setScalar(olcek));
      koliler.setMatrixAt(c++, mTmp);
    }
    koliler.count = c;
    koliler.instanceMatrix.needsUpdate = true;
  }

  /* ---------- ikaz lambası parıltıları (tek Points) ---------- */
  const lambaPos = new Float32Array(N_MAKINE * 3), lambaRenk = new Float32Array(N_MAKINE * 3);
  const lambaGeo = kaydet(new THREE.BufferGeometry());
  const lambaPA = new THREE.BufferAttribute(lambaPos, 3).setUsage(THREE.DynamicDrawUsage);
  const lambaRA = new THREE.BufferAttribute(lambaRenk, 3).setUsage(THREE.DynamicDrawUsage);
  lambaGeo.setAttribute("position", lambaPA);
  lambaGeo.setAttribute("color", lambaRA);
  const lambalar = new THREE.Points(lambaGeo, kaydet(new THREE.PointsMaterial({ size: 0.7, map: parlama, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  lambalar.frustumCulled = false;
  sahne.add(lambalar);

  /* ---------- gerçekçi salon ve hat; her şey yüklenince holografik görünümden geçiş ---------- */
  let salonCati: THREE.Object3D | null = null;
  /** dışarıdan bakınca çatıdan yalnız arka duvara yakın şerit (z < -1) kalır; makas ve kolonlar makineleri örtmez */
  const catiKes = new THREE.Plane(new THREE.Vector3(0, 0, -1), -1);
  /**
   * Duvarlar içe bakan tek yüzlü olduğundan kameraya yakın duvar zaten çizilmez; o duvarın kolon, pano ve tüpleri
   * de kesit maket gibi kırpılır. Salon sınırları salon.py ile aynı.
   */
  const SALON = { x0: -14, x1: 17.6, z0: -7.3, z1: 5.8 };
  const duvarKes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e4), new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e4), new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e4)];
  let salonDuvar: THREE.Object3D | null = null;
  let bantDokular: THREE.Texture[] = [];
  /** gerçekçi salon atmosferi (huzme, toz, gece ışık havuzları, arıza halesi); salon gelince görünür */
  const atm: Atmosfer | null = gy ? atmosferKur({ toz: !opt.hafif }) : null;
  if (atm) {
    atm.grup.visible = false;
    sahne.add(atm.grup);
  }
  const hava: Hava | null = renderer ? havaKur({ hafif: opt.hafif }) : null;
  if (hava) sahne.add(hava.grup);
  /** GTAO normal geçişinde gizlenecekler: saydam, alfa maskeli, kırpılan yüzeyler, çizgi/nokta/sprite */
  let aoGizli: THREE.Object3D[] = [];
  function aoListesi() {
    const l: THREE.Object3D[] = [];
    sahne.traverse((o) => {
      if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) {
        l.push(o);
        return;
      }
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      const ms = Array.isArray(me.material) ? me.material : [me.material];
      if (ms.some((m) => m.transparent || m.alphaTest > 0 || !m.depthWrite || (m.clippingPlanes?.length ?? 0) > 0)) l.push(o);
    });
    aoGizli = l;
  }
  if (efekt?.ao) efekt.ao.gizle = () => aoGizli;
  if (gy) {
    let salon: GercekModel | null = null, hat: GercekModel | null = null;
    gercekIstek.push(gy.model("/fabrika/salon.glb", { golgeAl: golgeli, ortamSiddet: 0.6 }).then((m) => (salon = m)));
    gercekIstek.push(gy.model("/fabrika/hat.glb", { golgeAl: golgeli, golgeVer: golgeli }).then((m) => (hat = m)));
    const istekler = [gy.ortam, ...gercekIstek];
    let inen = 0;
    for (const i of istekler)
      i.then(() => {
        if (yukleniyor) canvas.dataset.yukleme = String(Math.round((++inen / istekler.length) * 85));
      }, () => {});
    Promise.all(istekler)
      .then(([env]) => {
        // motor bu arada bırakıldıysa (ör. hareket tercihi değişip bileşen yeniden kuruldu) kayıp bağlamda derleme yapılmaz
        if (birakildi || !salon || !hat) return;
        for (const o of holoOrtam) o.visible = false;
        lambalar.visible = false;
        sahne.add(salon.kok, hat.kok);
        salonCati = salon.dugum.SALON_cati ?? null;
        salonDuvar = salon.dugum.SALON_duvar ?? null;
        // sevkiyat: dışarıda rampa alanı ve tır; duvardaki kapı açıklığı duvar malzemesi kopyalarında kesilir
        sevk = sevkiyatKur({ golgeli, ortam: env as THREE.Texture, koliMat });
        sahne.add(sevk.grup);
        kaydet({ dispose: () => sevk?.birak() });
        // çatı ve duvarlar kendi malzeme kopyalarıyla kırpılır (zemin ve makineler aynı malzemeleri paylaşıyor)
        if (renderer) renderer.localClippingEnabled = true;
        for (const [d, kesler] of [[salonCati, [catiKes]], [salonDuvar, duvarKes]] as const) {
          d?.traverse((o) => {
            const me = o as THREE.Mesh;
            if (!me.isMesh) return;
            const kes = (m: THREE.Material) => {
              const k = m.clone();
              k.clippingPlanes = [...kesler];
              if (kesler === duvarKes) sevk?.kapiBagla(k);
              gy.esle(m, k);
              return kaydet(k);
            };
            me.material = Array.isArray(me.material) ? me.material.map(kes) : kes(me.material);
            me.castShadow = false;
          });
        }
        const bant = hat.malzeme.bant;
        if (bant) bantDokular = [bant.map, bant.normalMap, bant.roughnessMap, bant.aoMap].filter((x): x is THREE.Texture => !!x && x !== bant.aoMap);
        gercekBaglar.forEach((f) => f());
        // ışık: holografik mavi yarım küre yerine nötr salon ışığı; ana ışık gölge verir
        yarimKure.color.set("#eef1f2");
        yarimKure.groundColor.set("#5e5a54");
        yarimKure.intensity = 0.9;
        anaIsik.color.set("#fff4e6");
        anaIsik.intensity = 2.1;
        dolgu.color.set("#dfe7ee");
        dolgu.intensity = 0.35;
        Object.assign(isikGun, { yk: 0.9, ana: 2.1, dolgu: 0.35 });
        isikGun.ykRenk.set("#eef1f2");
        isikGun.ykZemin.set("#5e5a54");
        isikGun.anaRenk.set("#fff4e6");
        // gece: ay ışığı kadar yönlü ışık (gölgeler sönük kalır), salonu armatür havuzları ve makine ışıkları taşır
        Object.assign(isikGece, { yk: 0.16, ana: 0.3, dolgu: 0.06 });
        isikGece.ykRenk.set("#7187bd");
        isikGece.ykZemin.set("#15171c");
        isikGece.anaRenk.set("#a9bfff");
        if (golgeli) {
          anaIsik.target.position.set(1.8, 0, -0.75);
          // sağ üstten: gölgeler kameraya (sol öne) doğru düşer, makinelerin arkasında kaybolmaz
          anaIsik.position.set(1.8 + 9, 21, -0.75 + 5);
          sahne.add(anaIsik.target);
          anaIsik.castShadow = true;
          const c = anaIsik.shadow.camera;
          c.left = -21;
          c.right = 21;
          c.top = 15;
          c.bottom = -15;
          c.near = 2;
          c.far = 60;
          c.updateProjectionMatrix();
          anaIsik.shadow.mapSize.set(2048, 2048);
          anaIsik.shadow.bias = -0.0004;
          anaIsik.shadow.normalBias = 0.025;
          anaIsik.shadow.radius = 3;
        }
        // ürünler: çelik muhafaza, alüminyum kapak, karton koli
        const tex = env as THREE.Texture;
        for (const [m, c, me, ro] of [
          [urunMat, "#ffffff", 0.6, 0.38],
          [kapakMat, "#c9cdd1", 0.85, 0.3],
          [koliMat, "#ffffff", 0, 0.82],
        ] as const) {
          m.color.set(c);
          m.metalness = me;
          m.roughness = ro;
          m.emissive.set(0x000000);
          m.envMap = tex;
          m.envMapIntensity = 0.8;
          m.needsUpdate = true;
        }
        R_HAM.set("#7c848b");
        R_KAYNAK.set("#9aa2a8");
        R_KALITE.set("#c3c9cd");
        R_KOLI.set("#b98c58");
        // koliler: depo modelindeki oluklu mukavva dokusu; örnek rengi yalnız ton farkı verir
        const karton = varliklar[DEPO_I].gercek?.malzeme.karton?.map ?? null;
        koliMat.map = karton;
        koliMat.needsUpdate = true;
        const kRenk = karton ? new THREE.Color(1, 1, 1) : R_KOLI;
        for (let k = 0; k < KOLI_MAX; k++) koliler.setColorAt(k, kRenk);
        if (koliler.instanceColor) koliler.instanceColor.needsUpdate = true;
        const dRenk = new THREE.Color();
        for (let k = 0; k < DEPO_YUVA; k++) {
          dRenk.copy(kRenk).multiplyScalar(0.84 + ((k * 37) % 10) / 45);
          depoKutu.setColorAt(k, dRenk);
        }
        if (depoKutu.instanceColor) depoKutu.instanceColor.needsUpdate = true;
        for (const o of [urunler, kapak, koliler, depoKutu]) {
          o.castShadow = golgeli;
          o.receiveShadow = golgeli;
        }
        // depo: tek koli yerine paletli, düzenli yükler ve raf/zemin detayı; vinç de paletle taşır
        depoD = depoDetayKur({ koliMat, golgeli, hafif: opt.hafif, ortam: tex });
        sahne.add(depoD.grup);
        depoKutu.visible = false;
        varliklar[DEPO_I].gercek?.dugum.DEP_tasinan?.add(depoD.tasinan());
        kaydet({ dispose: depoD.birak });
        insan.gorunum(true);
        gercekAktif = true;
        if (atm) atm.grup.visible = true;
        aoListesi();
        if (efekt?.ao) efekt.ao.enabled = aoAcik;
        sonGece = -1;
        const bitti = () => {
          if (birakildi) return;
          derleniyor = false;
          yukleniyor = false;
          dronBaslat();
          delete canvas.dataset.yukleme;
          canvas.dataset.gorunum = "gercek";
          if (opt.azalt) {
            guncelle(0);
            render();
          }
        };
        // Salon ve makinelerin onlarca yeni malzemesi arka planda derlenir (KHR_parallel_shader_compile): bitene kadar
        // çizim atlanır ve tuvalde son holografik kare kalır; yoksa ilk gerçekçi kare ana iş parçacığını saniyelerce dondurur
        // üst sınır: bağlam kaybı gibi durumlarda hazır bilgisi hiç gelmezse geçiş yine yapılır (eksik derleme ilk karede biter)
        if (renderer) {
          derleniyor = true;
          canvas.dataset.yukleme = "90";
          // program anahtarı çıktı renk uzayı ve ton eşlemesini içerir: ekrana göre derlenirse son işleme tamponuna
          // çizilen ilk karede tüm malzemeler bir daha, sırayla derlenir. Derleme isteği bu çağrıda verilir, tampon hemen geri alınır
          const onceki = renderer.getRenderTarget();
          if (efekt) renderer.setRenderTarget(efekt.hedef);
          const derleme = renderer.compileAsync(sahne, kam);
          renderer.setRenderTarget(onceki);
          Promise.race([derleme, new Promise((r) => setTimeout(r, 8000))]).then(bitti, bitti);
        } else bitti();
      })
      .catch((e) => {
        yukleniyor = false;
        delete canvas.dataset.yukleme;
        console.warn("Gerçekçi modeller yüklenemedi, holografik görünüm sürüyor", e);
      });
    kaydet({ dispose: () => gy.birak() });
  }

  /* ---------- kamera ---------- */
  const merkez0 = new THREE.Vector3((TESIS.x[0] + TESIS.x[1]) / 2, 0.9, (TESIS.z[0] + TESIS.z[1]) / 2);
  const varsayilan = { az: -0.5, el: 0.62, uzak: 40, ox: 0, oy: 0 };
  const st = { az: -0.5, el: 0.62, uzak: 40, k: 0, ox: 0, oy: 0, g: 1 };
  let sonOdak: number | null = null;
  const gecisKaynak = new THREE.Vector3();
  const kul = { az: 0, el: 0, zoom: 1, azH: 0, elH: 0, zoomH: 1 };
  let ust = 0, alt = 0, panelW = 0;
  let secili: number | null = null;
  let uzerindeki: number | null = null;
  let yer: Yerlesim = "yan";
  let tween: gsap.core.Tween | null = null;
  const odak = new THREE.Vector3();
  const kamMerkez = new THREE.Vector3();
  const kutuTmp = new THREE.Box3();

  function varlikMerkez(i: number, o: THREE.Vector3) {
    const v = varliklar[i];
    v.grup.updateMatrixWorld(true);
    kutuTmp.copy(v.kutu).applyMatrix4(v.grup.matrixWorld);
    kutuTmp.getCenter(o);
    o.y = MAKINELER[i].hedefY;
    return o;
  }

  /*
   * rehberli kamera (tur, arıza anlatısı): yörünge kamerasıyla rehber pozu arasında ağırlıkla karışır. Tur ve bakış
   * her zaman kameranın o anki pozundan başlar, bırakınca ağırlık 1,3 sn'de sıfıra iner: hiçbir geçişte sıçrama olmaz
   */
  type Poz = { pos: THREE.Vector3; bak: THREE.Vector3; ox: number; oy: number };
  const rehber = { pos: new THREE.Vector3(), bak: new THREE.Vector3(), ox: 0, oy: 0, k: 0, hedef: 0 };
  const sonPoz: Poz = { pos: new THREE.Vector3(), bak: new THREE.Vector3(), ox: 0, oy: 0 };
  let turYol: { pos: THREE.CatmullRomCurve3; bak: THREE.CatmullRomCurve3; ox: number[]; oy: number[]; sure: number[]; s: number; durakSay: number } | null = null;
  let bakis: { kay: Poz; hed: Poz; g: number } | null = null;
  const turDurum = { aktif: false, durak: -1, varildi: false };
  const yumusak = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

  function kameraKur() {
    let az = st.az + kul.az + (secili === null && !opt.azalt ? 0.05 * Math.sin(t * 0.11) : 0);
    let el = clamp(st.el + kul.el, 0.14, 1.35);
    let r = st.uzak * kul.zoom;
    if (dron.k < 1) {
      // drone: tesisin üstünden, yanından yaklaşıp alçalarak varsayılan bakışa oturur
      const w = 1 - Math.pow(1 - dron.k, 3);
      az += (1 - w) * 1.15;
      el += (1 - w) * (1.32 - el);
      r *= 1 + (1 - w) * 1.9;
    }
    const hi = secili ?? sonOdak;
    if (hi !== null) varlikMerkez(hi, odak);
    else odak.copy(merkez0);
    if (st.g < 1) odak.lerpVectors(gecisKaynak, odak, st.g);
    const c = kamMerkez.copy(merkez0).lerp(odak, st.k);
    kam.position.set(c.x + r * Math.cos(el) * Math.sin(az), c.y + r * Math.sin(el), c.z + r * Math.cos(el) * Math.cos(az));
    let ox = st.ox, oy = st.oy;
    if (rehber.k > 0) {
      const w = ease(rehber.k);
      kam.position.lerp(rehber.pos, w);
      c.lerp(rehber.bak, w);
      ox += (rehber.ox - ox) * w;
      oy += (rehber.oy - oy) * w;
    }
    if (sarsinti > 0) {
      const g = (sarsinti / 0.45) * 0.09;
      kam.position.x += (Math.random() - 0.5) * g;
      kam.position.y += (Math.random() - 0.5) * g;
    }
    kam.lookAt(c);
    sonPoz.pos.copy(kam.position);
    sonPoz.bak.copy(c);
    sonPoz.ox = ox;
    sonPoz.oy = oy;
    if (Math.abs(ox) > 0.5 || Math.abs(oy) > 0.5) kam.setViewOffset(W, H, ox, oy, W, H);
    else kam.clearViewOffset();
    kam.updateMatrixWorld();
  }

  /** makinenin bakış açısından rehber pozu; daz/dr durakta süzülme için küçük açı ve uzaklık kayması */
  function durakPoz(i: number, cr: Cerceve, daz = 0, dr = 1): Poz {
    const b = MAKINELER[i].bakis;
    const bak = varlikMerkez(i, new THREE.Vector3());
    bak.x += cr.dx ?? 0;
    const r = b.uzak * cr.uzak * dr * (W < H ? 1.45 : 1);
    const az = b.az + daz;
    const pos = new THREE.Vector3(bak.x + r * Math.cos(b.el) * Math.sin(az), bak.y + r * Math.sin(b.el), bak.z + r * Math.cos(b.el) * Math.cos(az));
    return { pos, bak, ox: cr.ox, oy: cr.oy };
  }
  function genelPoz(): Poz {
    const v = varsayilan, c = merkez0;
    const pos = new THREE.Vector3(c.x + v.uzak * Math.cos(v.el) * Math.sin(v.az), c.y + v.uzak * Math.sin(v.el), c.z + v.uzak * Math.cos(v.el) * Math.cos(v.az));
    return { pos, bak: c.clone(), ox: v.ox, oy: v.oy };
  }
  const pozKopya = (p: Poz): Poz => ({ pos: p.pos.clone(), bak: p.bak.clone(), ox: p.ox, oy: p.oy });
  function rehberYaz(p: Poz) {
    rehber.pos.copy(p.pos);
    rehber.bak.copy(p.bak);
    rehber.ox = p.ox;
    rehber.oy = p.oy;
  }
  function yorungeSifirla() {
    // tur/bakış bitince yörünge kamerası genel görünümde ve kullanıcı kaymaları sıfır olsun
    kul.azH = kul.elH = 0;
    kul.zoomH = 1;
    if (secili === null && !tween?.isActive()) Object.assign(st, odakDurumu(null));
  }
  function serbest() {
    turYol = null;
    bakis = null;
    turDurum.aktif = false;
    turDurum.durak = -1;
    turDurum.varildi = false;
    rehber.hedef = 0;
    if (opt.azalt) rehber.k = 0;
  }

  function turBaslat(duraklar: number[], cr: Cerceve) {
    yorungeSifirla();
    bakis = null;
    // düğümler: şimdiki poz, her durak için varış ve ayrılış (süzülme), genel görünüm
    const dugum: Poz[] = [pozKopya(sonPoz)];
    for (const i of duraklar) {
      dugum.push(durakPoz(i, cr, -0.07, 1.04));
      dugum.push(durakPoz(i, cr, 0.07, 0.95));
    }
    dugum.push(genelPoz());
    const sure: number[] = [];
    for (let j = 0; j < dugum.length - 1; j++) {
      // tek indeksli parçalar durakta süzülme; diğerleri yol, mesafeye göre 1,8-3,2 sn
      sure.push(j % 2 === 1 ? 2.7 : clamp(dugum[j].pos.distanceTo(dugum[j + 1].pos) / 6, 1.8, 3.2));
    }
    turYol = {
      pos: new THREE.CatmullRomCurve3(dugum.map((d) => d.pos), false, "centripetal"),
      bak: new THREE.CatmullRomCurve3(dugum.map((d) => d.bak), false, "centripetal"),
      ox: dugum.map((d) => d.ox),
      oy: dugum.map((d) => d.oy),
      sure,
      s: 0,
      durakSay: duraklar.length,
    };
    rehberYaz(dugum[0]);
    rehber.k = rehber.hedef = 1;
    turDurum.aktif = true;
    turDurum.durak = 0;
    turDurum.varildi = false;
  }

  function turGit(i: number, cr: Cerceve) {
    turYol = null;
    bakis = null;
    if (i < 0) {
      serbest();
      yorungeSifirla();
      return;
    }
    yorungeSifirla();
    rehberYaz(durakPoz(i, cr));
    rehber.k = rehber.hedef = 1;
  }

  function bak(i: number, cr: Cerceve) {
    turYol = null;
    turDurum.aktif = false;
    const hed = durakPoz(i, cr);
    if (opt.azalt) {
      bakis = null;
      rehberYaz(hed);
    } else {
      bakis = { kay: pozKopya(sonPoz), hed, g: 0 };
      rehberYaz(bakis.kay);
    }
    rehber.k = rehber.hedef = 1;
  }

  function rehberAdim(dt: number) {
    if (turYol) {
      const y = turYol;
      y.s += dt;
      let j = 0, s = y.s;
      while (j < y.sure.length - 1 && s > y.sure[j]) {
        s -= y.sure[j];
        j++;
      }
      const p = clamp(s / y.sure[j], 0, 1);
      const e = yumusak(p);
      const u = (j + e) / y.sure.length;
      y.pos.getPoint(u, rehber.pos);
      y.bak.getPoint(u, rehber.bak);
      rehber.ox = y.ox[j] + (y.ox[j + 1] - y.ox[j]) * e;
      rehber.oy = y.oy[j] + (y.oy[j + 1] - y.oy[j]) * e;
      turDurum.durak = Math.min(y.durakSay, j >> 1);
      turDurum.varildi = j % 2 === 1;
      if (j === y.sure.length - 1 && p >= 1) {
        // son düğüm genel görünüm: yörünge kamerası zaten orada, ağırlık yavaşça bırakılır
        turYol = null;
        turDurum.aktif = false;
        turDurum.durak = -1;
        turDurum.varildi = false;
        rehber.hedef = 0;
      }
    } else if (bakis) {
      bakis.g = Math.min(1, bakis.g + dt / 1.8);
      const e = yumusak(bakis.g);
      rehber.pos.lerpVectors(bakis.kay.pos, bakis.hed.pos, e);
      rehber.bak.lerpVectors(bakis.kay.bak, bakis.hed.bak, e);
      rehber.ox = bakis.kay.ox + (bakis.hed.ox - bakis.kay.ox) * e;
      rehber.oy = bakis.kay.oy + (bakis.hed.oy - bakis.kay.oy) * e;
    }
    if (rehber.k !== rehber.hedef && dt > 0) {
      const d = dt / 1.3;
      rehber.k = rehber.hedef > rehber.k ? Math.min(rehber.hedef, rehber.k + d) : Math.max(rehber.hedef, rehber.k - d);
      if (rehber.k === 0) bakis = null;
    }
  }

  /** tesis kutusunu (köşeler) verilen bakışta izdüşürür */
  const koseler: THREE.Vector3[] = [];
  for (const x of TESIS.x) for (const z of TESIS.z) for (const y of [0, TESIS.yukseklik]) koseler.push(new THREE.Vector3(x, y, z));
  function sigdir() {
    const dar = W < H;
    varsayilan.az = dar ? -0.95 : -0.5;
    varsayilan.el = dar ? 0.8 : 0.6;
    const bant = Math.max(0.3, (H - ust - alt) / H);
    const mx = dar ? 0.98 : 0.95;
    const proj = (uzak: number) => {
      const c = merkez0;
      const az = varsayilan.az, el = varsayilan.el;
      kam.clearViewOffset();
      kam.position.set(c.x + uzak * Math.cos(el) * Math.sin(az), c.y + uzak * Math.sin(el), c.z + uzak * Math.cos(el) * Math.cos(az));
      kam.lookAt(c);
      kam.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const k of koseler) {
        tmp.copy(k).project(kam);
        x0 = Math.min(x0, tmp.x);
        x1 = Math.max(x1, tmp.x);
        y0 = Math.min(y0, tmp.y);
        y1 = Math.max(y1, tmp.y);
      }
      return { x0, x1, y0, y1 };
    };
    let lo = 4, hi = 160;
    for (let k = 0; k < 26; k++) {
      const m = (lo + hi) / 2;
      const b = proj(m);
      if (b.x1 - b.x0 <= 2 * mx && b.y1 - b.y0 <= 2 * bant * 0.96) hi = m;
      else lo = m;
    }
    varsayilan.uzak = hi;
    const b = proj(hi);
    const bantMerkez = 1 - (2 * (ust + (H - ust - alt) / 2)) / H;
    varsayilan.ox = ((b.x0 + b.x1) / 2) * (W / 2);
    varsayilan.oy = -(((b.y0 + b.y1) / 2 - bantMerkez) * (H / 2));
  }

  function odakDurumu(i: number | null) {
    if (i === null) return { az: varsayilan.az, el: varsayilan.el, uzak: varsayilan.uzak, ox: varsayilan.ox, oy: varsayilan.oy, k: 0 };
    const b = MAKINELER[i].bakis;
    const dar = W < H;
    let uzak = b.uzak * (dar ? 1.45 : 1);
    let ox = 0, oy = 0;
    if (yer === "yan") {
      ox = panelW / 2;
      oy = -(ust - 24) / 2;
      const kalan = Math.max(320, W - panelW);
      // makine kabuğu, iç işaretler ve etiketlerle birlikte görünsün: kalan genişliğe göre geri çekil
      uzak *= clamp(1350 / kalan, 1.2, 1.9);
    } else {
      oy = H * 0.3;
      uzak *= 1.25;
    }
    return { az: b.az, el: b.el, uzak, k: 1, ox, oy };
  }

  function odakla(i: number | null, anlik: boolean, y: Yerlesim) {
    const onceki = secili ?? sonOdak;
    if (!anlik && onceki !== null && i !== null && onceki !== i && st.k > 0.01) {
      gecisKaynak.copy(odak);
      st.g = 0;
    } else st.g = 1;
    // makine seçimi tur/rehberli bakıştan kontrolü alır; seçimi kaldırmak (null) rehberi bozmaz
    if (i !== null && (rehber.hedef > 0 || turDurum.aktif)) serbest();
    if (i !== null) sonOdak = i;
    secili = i;
    yer = y;
    tween?.kill();
    const h = odakDurumu(i);
    kul.azH = 0;
    kul.elH = 0;
    kul.zoomH = 1;
    if (anlik) {
      Object.assign(st, h);
      kul.az = kul.el = 0;
      kul.zoom = 1;
      varliklar.forEach((v, j) => (v.ac = j === i ? 1 : 0));
    } else {
      // açı sarması: kısa yoldan dön
      let d = h.az - st.az;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      tween = gsap.to(st, { ...h, az: st.az + d, g: 1, duration: 1.5, ease: "power3.inOut" });
    }
  }

  /* ---------- seçim ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const invM = new THREE.Matrix4();
  const yerelRay = new THREE.Ray();
  function sec(x: number, y: number) {
    kameraKur();
    ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1);
    ray.setFromCamera(ndc, kam);
    let en: number | null = null, enD = Infinity;
    varliklar.forEach((v, i) => {
      v.grup.updateMatrixWorld(true);
      invM.copy(v.grup.matrixWorld).invert();
      yerelRay.copy(ray.ray).applyMatrix4(invM);
      const p = yerelRay.intersectBox(v.kutu, tmp);
      if (p) {
        const d = p.applyMatrix4(v.grup.matrixWorld).distanceTo(kam.position);
        if (d < enD) {
          enD = d;
          en = i;
        }
      }
    });
    return en;
  }

  /*
   * ısı/verim haritası: tesis zeminine serilen tek dörtgen; her varlık konumunda Gauss ağırlıklı değer karışır
   * (yeşil iyi → amber → kırmızı kötü), varlıklardan uzaklaştıkça saydamlaşır. Değerler simülasyondan her karede.
   */
  const isiU = {
    uP: { value: Array.from({ length: N_MAKINE }, () => new THREE.Vector2()) },
    uV: { value: new Array<number>(N_MAKINE).fill(0) },
    uK: { value: 0 },
  };
  const isiMat = kaydet(
    new THREE.ShaderMaterial({
      uniforms: isiU,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec2 uP[${N_MAKINE}]; uniform float uV[${N_MAKINE}]; uniform float uK;
        varying vec2 vW;
        void main() {
          float ws = 0.0, vs = 0.0, mx = 0.0;
          for (int i = 0; i < ${N_MAKINE}; i++) {
            float d = distance(vW, uP[i]);
            float w = exp(-d * d / 9.7);
            ws += w; vs += w * uV[i]; mx = max(mx, w);
          }
          float v = vs / max(ws, 1e-4);
          vec3 c = v < 0.5 ? mix(vec3(0.13, 0.85, 0.42), vec3(1.0, 0.62, 0.1), v * 2.0) : mix(vec3(1.0, 0.62, 0.1), vec3(1.0, 0.2, 0.26), v * 2.0 - 1.0);
          // eş değer konturları: düz boya yerine okunabilir harita
          float kontur = 1.0 - smoothstep(0.0, 0.06, abs(fract(v * 6.0) - 0.5) - 0.44);
          float a = smoothstep(0.04, 0.55, mx) * (0.42 + 0.18 * kontur) * uK;
          gl_FragColor = vec4(c, a);
        }`,
    }),
  );
  const isiZemin = new THREE.Mesh(
    kaydet(new THREE.PlaneGeometry(TESIS.x[1] - TESIS.x[0], TESIS.z[1] - TESIS.z[0]).rotateX(-Math.PI / 2)),
    isiMat,
  );
  isiZemin.position.set((TESIS.x[0] + TESIS.x[1]) / 2, 0.03, (TESIS.z[0] + TESIS.z[1]) / 2);
  isiZemin.renderOrder = 3;
  isiZemin.visible = false;
  sahne.add(isiZemin);
  let isiMod: IsiMod | null = null;

  // darboğaz halkası: istasyon değişince yeni yerine kayar
  const halkaU = { uT: uT, uK: { value: 0 }, uRenk: { value: col(K.sicak).multiplyScalar(1.8) } };
  const halka = new THREE.Mesh(
    kaydet(new THREE.RingGeometry(1.4, 1.78, 64).rotateX(-Math.PI / 2)),
    kaydet(
      katkiliYap(
        new THREE.ShaderMaterial({
          uniforms: halkaU,
          vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: /* glsl */ `
            uniform float uT; uniform float uK; uniform vec3 uRenk; varying vec2 vUv;
            void main() {
              float a = atan(vUv.y - 0.5, vUv.x - 0.5);
              float kesik = step(0.0, sin(a * 12.0 - uT * 1.6));
              gl_FragColor = vec4(uRenk * (0.55 + 0.45 * kesik) * (0.75 + 0.25 * sin(uT * 3.0)) * uK, 1.0);
            }`,
        }),
      ),
    ),
  );
  halka.position.y = 0.04;
  halka.renderOrder = 3;
  halka.visible = false;
  sahne.add(halka);
  let halkaAcik = false;
  let halkaVar = false;
  const halkaP = new THREE.Vector3();

  /* ---------- ekip: çalışan figürleri, teknisyen, transpalet operatörü ---------- */
  // istasyon operatörleri: duruş noktası (XZ) ve baktığı makine; hafif kademede yalnız ilk ikisi
  const OPERATOR: [number, number, number][] = [
    [-12.35, 1.55, 0],
    [7.9, -1.45, 4],
    [-4.25, -3.4, 1],
    [0.15, 3.4, 2],
    [3.7, 1.25, 3],
  ].slice(0, opt.hafif ? 2 : 5) as [number, number, number][];
  const insan = insanlarKur({ golgeli, enFazla: OPERATOR.length + 2, holoRenk: col(K.camgobegi) });
  sahne.add(insan.grup);
  insan.gorunum(false);
  kaydet({ dispose: insan.birak });
  const figurler: Figur[] = [
    ...OPERATOR.map(([x, z, m], k) => {
      const [mx, mz] = MAKINELER[m].konum;
      return { x, z, yon: Math.atan2(mz - z, mx - x), poz: "dur" as const, faz: k * 7.3, yelek: YELEK_OPERATOR, kask: KASK_OPERATOR };
    }),
    { x: BAKIM_NOKTASI[0], z: BAKIM_NOKTASI[1], yon: -Math.PI / 2, poz: "dur", faz: 3, yelek: YELEK_TEKNISYEN, kask: KASK_TEKNISYEN },
    { x: 16.6, z: 3.4, yon: Math.PI, poz: "dur", faz: 11, yelek: YELEK_OPERATOR, kask: KASK_OPERATOR },
  ];
  // bakım noktası: teknisyenin takım arabası (yaya yolunun batı ucu)
  {
    const kutuG = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z).toNonIndexed();
    const araba = new THREE.Mesh(
      kaydet(mergeGeometries([kutuG(0.75, 0.62, 0.45, 0, 0.5, 0), kutuG(0.78, 0.03, 0.48, 0, 0.83, 0), kutuG(0.7, 0.04, 0.04, 0, 0.62, 0.235), kutuG(0.7, 0.04, 0.04, 0, 0.42, 0.235)])),
      kaydet(new THREE.MeshStandardMaterial({ color: "#c8202c", roughness: 0.45, metalness: 0.35 })),
    );
    araba.position.set(BAKIM_NOKTASI[0] - 0.85, 0, BAKIM_NOKTASI[1] - 0.15);
    araba.castShadow = golgeli;
    sahne.add(araba);
  }
  let sevk: SevkiyatSahne | null = null;

  /* sağlık halkaları: makine çevresinde zeminde ince yay; doluluk kalan sağlık, renk eşiğe göre */
  const SAGLIK_R = [1.9, 1.75, 1.75, 1.3, 1.55, 0.85, 1.1];
  const saglikGeo = kaydet(new THREE.RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2));
  const aDol = new THREE.InstancedBufferAttribute(new Float32Array(N_MAKINE), 1).setUsage(THREE.DynamicDrawUsage);
  saglikGeo.setAttribute("aDol", aDol);
  const saglikHalka = new THREE.InstancedMesh(
    saglikGeo,
    kaydet(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute float aDol;
          varying vec2 vP; varying float vDol; varying vec3 vRenk;
          void main() {
            vP = position.xz; vDol = aDol;
            #ifdef USE_INSTANCING_COLOR
            vRenk = instanceColor;
            #else
            vRenk = vec3(1.0);
            #endif
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `varying vec2 vP; varying float vDol; varying vec3 vRenk;
          void main() {
            float f = fract(atan(vP.x, -vP.y) / 6.2831853 + 1.0);
            float dolu = step(f, vDol);
            vec3 c = mix(vec3(0.6, 0.7, 0.8), vRenk * 1.5, dolu);
            gl_FragColor = vec4(c, mix(0.16, 0.85, dolu));
          }`,
      }),
    ),
    N_MAKINE,
  );
  saglikHalka.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  saglikHalka.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N_MAKINE * 3), 3).setUsage(THREE.DynamicDrawUsage);
  saglikHalka.frustumCulled = false;
  saglikHalka.renderOrder = 2;
  sahne.add(saglikHalka);
  const S_YESIL = col(K.neon), S_SARI = col(K.sicakAcik), S_KIRMIZI = col(K.hata);
  const sm4 = new THREE.Matrix4();
  const sq = new THREE.Quaternion();
  const sv = new THREE.Vector3();

  function ekipAdim(dt: number) {
    // sağlık halkaları
    for (let i = 0; i < N_MAKINE; i++) {
      if (i === DEPO_I) tmp.set(14.6, 0, 2.2);
      else varlikMerkez(i, tmp);
      const r = SAGLIK_R[i];
      saglikHalka.setMatrixAt(i, sm4.compose(sv.set(tmp.x, 0.028, tmp.z), sq, tmp.set(r, 1, r)));
      const h = sim.saglik.deger[i];
      aDol.setX(i, h);
      saglikHalka.setColorAt(i, h >= 0.6 ? S_YESIL : h >= 0.35 ? S_SARI : S_KIRMIZI);
    }
    saglikHalka.instanceMatrix.needsUpdate = true;
    aDol.needsUpdate = true;
    if (saglikHalka.instanceColor) saglikHalka.instanceColor.needsUpdate = true;

    // operatörler yerinde küçük hareketlerle; teknisyen ve transpalet operatörü simülasyondan
    for (let k = 0; k < OPERATOR.length; k++) figurler[k].faz += dt;
    const tk = sim.teknisyen, f = figurler[OPERATOR.length];
    f.x = tk.x;
    f.z = tk.z;
    f.yon = tk.yon;
    f.poz = tk.faz === "tamir" ? "tamir" : tk.yuruyor ? "yuru" : "dur";
    f.faz = tk.faz === "us" ? f.faz + dt : tk.dongu;
    const tp = sim.transpalet, o = figurler[OPERATOR.length + 1];
    o.x = tp.x;
    o.z = tp.z;
    o.yon = tp.yon;
    o.poz = tp.yuruyor ? "cek" : "dur";
    o.faz = tp.yuruyor ? tp.dongu : o.faz + dt;
    insan.guncelle(figurler);
    depoD?.transpalet(tp.x, tp.z, tp.yon, tp.yuklu);
    sevk?.guncelle(sim.sevkiyat, dt);
  }

  function katmanAdim(dt: number) {
    const r = dt === 0 ? 1 : 1 - Math.exp(-dt * 5);
    isiU.uK.value += ((isiMod ? 1 : 0) - isiU.uK.value) * r;
    if (Math.abs(isiU.uK.value - (isiMod ? 1 : 0)) < 0.005) isiU.uK.value = isiMod ? 1 : 0;
    isiZemin.visible = isiU.uK.value > 0;
    if (isiZemin.visible) {
      const c = isiMod === "darbogaz" ? cevrimler(sim.param, Math.max(sim.hiz, 0.3)) : null;
      const cMax = c ? Math.max(...c) : 1;
      for (let i = 0; i < N_MAKINE; i++) {
        varlikMerkez(i, tmp);
        isiU.uP.value[i].set(tmp.x, tmp.z);
        let v = 0;
        if (isiMod === "oee") v = (0.95 - sim.oee[i].oee) / 0.35;
        else if (isiMod === "sicaklik") {
          const sn = MAKINELER[i].sensorler[0];
          const lim = sn.limit ?? sn.taban * 1.4;
          v = (sim.deger[i][0] - sn.taban * 0.95) / (lim - sn.taban * 0.95);
        } else if (c) {
          const k = CEVRIM_MAKINE.indexOf(i);
          // darboğaza oranla çevrim süresi; karesi alınır ki yalnız darboğaza yakın istasyonlar kızarsın
          v = k >= 0 ? clamp((c[k] / cMax - 0.7) / 0.3, 0, 1) ** 2 : 0.05;
          if (i === sim.ariza) v = 1;
        }
        isiU.uV.value[i] = clamp(v, 0, 1);
      }
    }
    halkaU.uK.value += ((halkaAcik ? 1 : 0) - halkaU.uK.value) * r;
    halka.visible = halkaU.uK.value > 0.01;
    if (halka.visible) {
      varlikMerkez(sim.darbogaz(), tmp);
      if (halkaVar && dt > 0) halkaP.lerp(tmp, 1 - Math.exp(-dt * 4));
      else halkaP.copy(tmp);
      halkaVar = true;
      halka.position.set(halkaP.x, 0.04, halkaP.z);
    } else halkaVar = false;
  }

  /* ---------- kare ---------- */
  const ekran = new Float32Array(N_MAKINE * 4 + 9);
  const R = {
    normal: col(K.camgobegi),
    bekle: col(K.bekle),
    hata: col(K.hata),
    secili: col(K.sicakAcik),
    uzerinde: col(K.buz),
    neon: col(K.neon),
  };
  const ILERI = new THREE.Vector3();

  function guncelle(dt: number) {
    t += dt;
    uT.value = t;
    kul.az += (kul.azH - kul.az) * (1 - Math.exp(-dt * 10));
    kul.el += (kul.elH - kul.el) * (1 - Math.exp(-dt * 10));
    kul.zoom += (kul.zoomH - kul.zoom) * (1 - Math.exp(-dt * 10));
    if (dt === 0) {
      kul.az = kul.azH;
      kul.el = kul.elH;
      kul.zoom = kul.zoomH;
    }
    rehberAdim(dt);
    bantU.uOfs.value += BANT_HIZ_U() * dt;
    // gerçek bant dokusu: uv u = 2·x (metre), desen hatla birlikte +x yönünde akar
    if (gercekAktif) for (const d of bantDokular) d.offset.x = -2 * (bantU.uOfs.value % 50);

    const rAc = 1 - Math.exp(-dt * 3.2);
    varliklar.forEach((v, i) => {
      v.guncelle(dt);
      const d = sim.durum[i];
      const hedefAc = secili === i ? 1 : 0;
      v.ac = dt === 0 ? hedefAc : v.ac + (hedefAc - v.ac) * rAc;
      const solukH = secili !== null && secili !== i ? 0.32 : 1;
      v.soluk = dt === 0 ? solukH : v.soluk + (solukH - v.soluk) * rAc;
      v.hedefRenk.copy(d === "ariza" ? R.hata : secili === i ? R.secili : uzerindeki === i ? R.uzerinde : d === "bekliyor" ? R.bekle : R.normal);
      v.renk.lerp(v.hedefRenk, dt === 0 ? 1 : 1 - Math.exp(-dt * 6));
      const nabiz = d === "ariza" ? 0.75 + 0.25 * Math.sin(t * 7) : 1;
      const ac = ease(clamp(v.ac, 0, 1));
      v.alfa.value = (1 - 0.72 * ac) * v.soluk * nabiz * (uzerindeki === i && secili === null ? 1.35 : 1) * (1 - 0.25 * gece);
      v.kenar.opacity = (0.78 - 0.4 * ac) * v.soluk * nabiz;
      v.icKenar.opacity = (0.2 + 0.6 * ac) * v.soluk;
      v.ic.emissiveIntensity = (0.45 + 0.55 * ac) * (0.4 + 0.6 * v.soluk);
      v.ic.color.setRGB(0.1 * (0.4 + 0.6 * v.soluk), 0.23 * (0.4 + 0.6 * v.soluk), 0.4 * (0.4 + 0.6 * v.soluk));
      v.vurgu.emissiveIntensity = (0.16 + 0.7 * ac) * (0.4 + 0.6 * v.soluk);
      for (const k of v.kabuk) k.o.position.copy(k.taban).addScaledVector(k.yon, ac);
      if (v.gercek) v.gercek.durum({ durum: d, renk: v.renk, vurgu: d === "ariza" ? nabiz : secili === i || uzerindeki === i ? 1 : 0, soluk: v.soluk, t });
      // ikaz lambası
      const lr = d === "ariza" ? (Math.sin(t * 9) > 0 ? R.hata : rTmp.setRGB(0.15, 0.02, 0.03)) : d === "calisiyor" ? R.neon : R.bekle;
      // ikaz lambası HDR: bloom eşiğini geçsin, gece daha da öne çıksın
      v.isik.color.copy(lr).multiplyScalar(2.2 * (1 + 0.5 * gece));
      if (d === "bekliyor") v.isik.color.multiplyScalar(0.5);
      tmp.copy(v.isikKonum).applyMatrix4(v.grup.matrixWorld);
      lambaPos.set([tmp.x, tmp.y, tmp.z], i * 3);
      const g = (d === "bekliyor" ? 0.25 : d === "ariza" ? (Math.sin(t * 9) > 0 ? 1.4 : 0.1) : 0.75) * (0.4 + 0.6 * v.soluk) * (1.5 + 0.6 * gece);
      lambaRenk.set([lr.r * g, lr.g * g, lr.b * g], i * 3);
    });
    lambaPA.needsUpdate = true;
    lambaRA.needsUpdate = true;

    // kıvılcımlar
    for (let j = 0; j < KIV; j++) {
      if (kivOmur[j] <= 0) {
        kivRenk[j * 3] = kivRenk[j * 3 + 1] = kivRenk[j * 3 + 2] = 0;
        continue;
      }
      kivOmur[j] -= dt * 1.8;
      kivHiz[j * 3 + 1] -= 9.8 * dt;
      kivPos[j * 3] += kivHiz[j * 3] * dt;
      kivPos[j * 3 + 1] = Math.max(BANT_Y + 0.01, kivPos[j * 3 + 1] + kivHiz[j * 3 + 1] * dt);
      kivPos[j * 3 + 2] += kivHiz[j * 3 + 2] * dt;
      const l = Math.max(0, kivOmur[j]);
      kivRenk[j * 3] = 1.0 * l;
      kivRenk[j * 3 + 1] = 0.75 * l * l;
      kivRenk[j * 3 + 2] = 0.35 * l * l * l;
    }
    kivPA.needsUpdate = true;
    kivRA.needsUpdate = true;
    for (let j = 0; j < KIV; j++) {
      const a = j * 3, b = j * 6;
      izPos[b] = kivPos[a];
      izPos[b + 1] = kivPos[a + 1];
      izPos[b + 2] = kivPos[a + 2];
      izPos[b + 3] = kivPos[a] - kivHiz[a] * 0.035;
      izPos[b + 4] = Math.max(BANT_Y + 0.01, kivPos[a + 1] - kivHiz[a + 1] * 0.035);
      izPos[b + 5] = kivPos[a + 2] - kivHiz[a + 2] * 0.035;
      for (let c = 0; c < 3; c++) {
        izRenk[b + c] = kivRenk[a + c] * 3;
        izRenk[b + 3 + c] = kivRenk[a + c] * 0.3;
      }
    }
    izPA.needsUpdate = true;
    izRA.needsUpdate = true;
    if (sim.ariza === 1) {
      kaynakIsik.visible = false;
      if (kaynakLamba) kaynakLamba.intensity = 0;
    }

    // zemin efektleri
    const ar = sim.ariza;
    zeminU.uArizaK.value += ((ar >= 0 ? 1 : 0) - zeminU.uArizaK.value) * (dt === 0 ? 1 : 1 - Math.exp(-dt * 3));
    if (ar >= 0) varlikMerkez(ar, zeminU.uArizaP.value);
    zeminU.uSecK.value += ((secili !== null ? 1 : 0) - zeminU.uSecK.value) * (dt === 0 ? 1 : 1 - Math.exp(-dt * 3));
    if (secili !== null) varlikMerkez(secili, zeminU.uSecP.value);

    if (hava) {
      const kk = dt === 0 ? 1 : 1 - Math.exp(-dt * 2.2);
      havaK.yagmur += (havaH.yagmur - havaK.yagmur) * kk;
      havaK.sis += (havaH.sis - havaK.sis) * kk;
      if (havaK.yagmur < 0.003 && !havaH.yagmur) havaK.yagmur = 0;
      if (havaK.sis < 0.003 && !havaH.sis) havaK.sis = 0;
      hava.guncelle(t, havaK.yagmur, havaK.sis, gece);
      // kapalı hava: yönlü ışık bulut arkasında söner, gölgeler yumuşar
      const b = Math.max(havaK.yagmur * 0.5, havaK.sis * 0.35);
      if (Math.abs(b - bulut) > 1e-4 || (b === 0 && bulut !== 0)) {
        bulut = b;
        sonGece = -1;
      }
    }
    atm?.guncelle(t, (1 - gece) * (saatDeger === null ? 1 - bulut : huzmeK), gece, { k: zeminU.uArizaK.value, p: zeminU.uArizaP.value });
    // gündüz/gece geçişi (~1 sn); dt = 0 (hareket azaltıldı ya da boyut değişti) anında. Gün döngüsünde saat zaten
    // sürekli ilerlediği için karışım doğrudan saatten gelir; ışık yönü ve rengi de her karede güncellenir.
    if (saatDeger !== null) {
      const g = gunDurumu(saatDeger);
      gece = geceHedef = g.gece;
      sonGece = gece;
      // çatı huzmeleri sabit güneş yönünde kurulu: güneş alçaldıkça (sabah, akşam) söner
      huzmeK = THREE.MathUtils.smoothstep(g.yuk, 0.3, 0.75) * (1 - bulut);
      geceUygula();
      gunesUygula(g);
    } else {
      gece = dt === 0 ? geceHedef : gece + (geceHedef - gece) * (1 - Math.exp(-dt * 4));
      if (Math.abs(gece - geceHedef) < 0.002) gece = geceHedef;
      if (gece !== sonGece) {
        sonGece = gece;
        geceUygula();
      }
    }
    katmanAdim(dt);
    ekipAdim(dt);
    if (depoD) {
      depoD.guncelle(sim.depo.dolu);
      depoD.uzaklik(kam.position.distanceTo(depoMerkez));
    }
    if (efekt) efekt.son.u.uT.value = t;

    nesneleriYaz();
  }

  const karis = THREE.MathUtils.lerp;
  function geceUygula() {
    const g = gece;
    yarimKure.intensity = karis(isikGun.yk, isikGece.yk, g);
    yarimKure.color.lerpColors(isikGun.ykRenk, isikGece.ykRenk, g);
    yarimKure.groundColor.lerpColors(isikGun.ykZemin, isikGece.ykZemin, g);
    anaIsik.intensity = karis(isikGun.ana, isikGece.ana, g) * (1 - bulut);
    anaIsik.color.lerpColors(isikGun.anaRenk, isikGece.anaRenk, g);
    dolgu.intensity = karis(isikGun.dolgu, isikGece.dolgu, g);
    kaideU.uAlfa.value = karis(0.9, 0.6, g);
    if (gercekAktif) {
      gy?.gece(g);
      for (const m of [urunMat, kapakMat, koliMat]) m.envMapIntensity = 0.8 * karis(1, GECE_ORTAM, g);
      depoD?.ortam(karis(1, GECE_ORTAM, g));
      sevk?.ortam(karis(1, GECE_ORTAM, g));
    }
    if (efekt) {
      // gerçekçi: aydınlatılmış gövdeler doğrusal ~1'in altında kalır, eşik onun üstünde; gece gövdeler karardığı
      // için eşik iner ve ekranlar da ışır. Holografik: katkılı kabuk ve konturlar daha düşük eşikle hafif ışır.
      const b = efekt.bloom;
      // gündüz pencereler (ışıma 1.4 + aydınlatma) eşiğin altında kalır, LED ve ark (4+) geçer
      b.threshold = gercekAktif ? karis(2.0, 0.8, g) : karis(1.05, 0.85, g);
      b.strength = gercekAktif ? karis(0.5, 0.95, g) : karis(0.38, 0.7, g);
      b.radius = gercekAktif ? 0.42 : 0.55;
      // holografik kabuk gölgelendiricileri renk uzayı dönüşümü olmadan yazılmıştı: sRGB çıkışında açık kalmasın
      efekt.son.u.toneMappingExposure.value = gercekAktif ? karis(1.0, 1.12, g) : 0.75;
      efekt.son.u.uVinyet.value = karis(0.2, 0.32, g);
      efekt.son.u.uGren.value = gercekAktif ? 0.018 : 0.012;
    }
  }
  /**
   * güneş (gündüz) ya da ay (gece) yayı: ana ışık hedef çevresinde doğudan batıya döner; ufka yaklaşınca söner ve
   * turuncuya kayar. Güneş-ay devri yükseklik sıfırdan geçerken olur, ışık o anda neredeyse sönük olduğu için
   * gölge yönündeki sıçrama görünmez.
   */
  function gunesUygula(g: ReturnType<typeof gunDurumu>) {
    const hedef = anaIsik.target.position;
    if (!isikTaban) isikTaban = anaIsik.position.clone().sub(hedef);
    const R = isikTaban.length();
    const gunduz = g.yuk >= 0;
    const b = THREE.MathUtils.clamp(gunduz ? g.aci : g.aci - Math.PI, 0.14, Math.PI - 0.14);
    const yb = Math.sin(b);
    anaIsik.position.set(Math.cos(b) * 0.78, 0.22 + yb * 0.9, 0.32).normalize().multiplyScalar(R).add(hedef);
    const ufuk = THREE.MathUtils.smoothstep(Math.abs(g.yuk), 0.0, 0.2);
    anaIsik.intensity *= 0.06 + 0.94 * ufuk;
    if (gunduz) anaIsik.color.lerp(sicakRenk, g.sicak * 0.85);
    else anaIsik.color.lerp(ayRenk, 0.6);
    yarimKure.color.lerp(ykSicak, g.sicak * 0.35);
  }
  function gunesSifirla() {
    if (isikTaban) anaIsik.position.copy(isikTaban).add(anaIsik.target.position);
    isikTaban = null;
    sonGece = -1;
  }
  const BANT_HIZ_U = () => (sim.ariza >= 0 ? 0.6 : 1.3) * sim.hiz * sim.param.bant;

  function ekranaYaz() {
    for (let i = 0; i < N_MAKINE; i++) {
      const v = varliklar[i];
      tmp.set(0, MAKINELER[i].etiketY, 0);
      if (i === AGV_I) tmp.applyMatrix4(v.grup.matrixWorld);
      else tmp.add(v.grup.position);
      ILERI.copy(tmp).applyMatrix4(kam.matrixWorldInverse);
      tmp.project(kam);
      const onde = ILERI.z < 0;
      ekran[i * 4] = ((tmp.x + 1) / 2) * W;
      ekran[i * 4 + 1] = ((1 - tmp.y) / 2) * H;
      ekran[i * 4 + 2] = onde && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1 ? 1 : 0;
      ekran[i * 4 + 3] = -ILERI.z;
    }
    const b = N_MAKINE * 4;
    for (let k = 0; k < 3; k++) {
      ekran[b + k * 3 + 2] = 0;
      if (secili === null) continue;
      const ic = MAKINELER[secili].ic[k];
      if (!ic) continue;
      const v = varliklar[secili];
      tmp.set(...ic.nokta).applyMatrix4(v.grup.matrixWorld).project(kam);
      ekran[b + k * 3] = ((tmp.x + 1) / 2) * W;
      ekran[b + k * 3 + 1] = ((1 - tmp.y) / 2) * H;
      ekran[b + k * 3 + 2] = tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1 ? clamp(v.ac * 1.6 - 0.5, 0, 1) : 0;
    }
  }

  /* ---------- 2D yedek ---------- */
  function ciz2d() {
    if (!ctx2) return;
    const g = ctx2;
    const dpr = canvas.width / Math.max(1, W);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const p = (x: number, y: number, z: number) => {
      tmp.set(x, y, z).project(kam);
      return [((tmp.x + 1) / 2) * W, ((1 - tmp.y) / 2) * H] as const;
    };
    const cizgi = (a: readonly [number, number], b: readonly [number, number]) => {
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
    };
    g.lineWidth = 1;
    g.strokeStyle = "rgba(59,140,255,0.16)";
    g.beginPath();
    for (let x = Math.ceil(tx0); x <= tx1; x += 1) cizgi(p(x, 0, tz0), p(x, 0, tz1));
    for (let z = Math.ceil(tz0); z <= tz1; z += 1) cizgi(p(tx0, 0, z), p(tx1, 0, z));
    g.stroke();
    g.strokeStyle = "rgba(95,200,255,0.6)";
    g.beginPath();
    cizgi(p(BANT_X[0], BANT_Y, 0.42), p(BANT_X[1], BANT_Y, 0.42));
    cizgi(p(BANT_X[0], BANT_Y, -0.42), p(BANT_X[1], BANT_Y, -0.42));
    g.stroke();
    varliklar.forEach((v) => {
      const b = v.kutu;
      const m = v.grup.matrixWorld;
      const c = [b.min, b.max];
      const nokta = (i: number, j: number, k: number) => {
        tmp2.set(c[i].x, c[j].y, c[k].z).applyMatrix4(m);
        return p(tmp2.x, tmp2.y, tmp2.z);
      };
      g.strokeStyle = `#${v.renk.getHexString()}`;
      g.globalAlpha = 0.85 * v.soluk;
      g.beginPath();
      for (const [a, bb] of [
        [[0, 0, 0], [1, 0, 0]], [[1, 0, 0], [1, 0, 1]], [[1, 0, 1], [0, 0, 1]], [[0, 0, 1], [0, 0, 0]],
        [[0, 1, 0], [1, 1, 0]], [[1, 1, 0], [1, 1, 1]], [[1, 1, 1], [0, 1, 1]], [[0, 1, 1], [0, 1, 0]],
        [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[1, 0, 1], [1, 1, 1]], [[0, 0, 1], [0, 1, 1]],
      ] as [number, number, number][][]) cizgi(nokta(a[0], a[1], a[2]), nokta(bb[0], bb[1], bb[2]));
      g.stroke();
    });
    g.globalAlpha = 1;
    g.fillStyle = K.buz;
    for (const u of sim.urunler) {
      const q = p(HAT_X0 + u.s, BANT_Y + 0.13, 0);
      g.fillRect(q[0] - 3, q[1] - 3, 6, 6);
    }
  }

  /* ---------- dijital ikiz perdesi ---------- */
  let perdeX: number | null = null;
  let perdeGizle: THREE.Object3D[] = [];
  const perdeMat = kaydet(
    new THREE.ShaderMaterial({
      uniforms: { uT, uRenk: { value: col(K.camgobegi) }, uKoyu: { value: col("#03122a") }, uAltin: { value: col(K.buz) } },
      vertexShader: /* glsl */ `
        #include <common>
        varying vec3 vN;
        varying vec3 vV;
        varying vec3 vW;
        void main() {
          #include <beginnormal_vertex>
          #include <defaultnormal_vertex>
          #include <begin_vertex>
          #include <project_vertex>
          vN = normalize(transformedNormal);
          vV = -mvPosition.xyz;
          vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vW = (modelMatrix * wp).xyz;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uT;
        uniform vec3 uRenk;
        uniform vec3 uKoyu;
        uniform vec3 uAltin;
        varying vec3 vN;
        varying vec3 vV;
        varying vec3 vW;
        float cizgi(float x, float olcek) {
          float g = abs(fract(x * olcek - 0.5) - 0.5) / fwidth(x * olcek);
          return 1.0 - min(g, 1.0);
        }
        void main() {
          vec3 n = normalize(vN);
          vec3 v = normalize(vV);
          float fr = pow(1.0 - abs(dot(n, v)), 2.2);
          float izgara = max(cizgi(vW.x, 1.0), cizgi(vW.z, 1.0)) * smoothstep(0.6, 0.9, abs(n.y));
          float kat = cizgi(vW.y, 2.5) * (1.0 - abs(n.y)) * 0.35;
          float b = fract(vW.x * 0.045 - uT * 0.12);
          float tarama = smoothstep(0.93, 1.0, b) * (1.0 - smoothstep(1.0, 1.0, b));
          vec3 c = uKoyu + uRenk * (fr * 0.95 + izgara * 0.32 + kat * 0.22) + uAltin * tarama * 0.55;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );

  function perdeCiz() {
    if (!renderer || perdeX === null) return;
    const x0 = Math.round(W * perdeX);
    if (x0 >= W) return;
    const gizli = perdeGizle.filter((o) => o.visible);
    for (const o of gizli) o.visible = false;
    const tm = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setScissor(x0, 0, W - x0, H);
    renderer.setViewport(0, 0, W, H);
    renderer.clear(true, true, false);
    sahne.overrideMaterial = perdeMat;
    const ag = renderer.shadowMap.autoUpdate, ni = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    renderer.render(sahne, kam);
    renderer.shadowMap.autoUpdate = ag;
    renderer.shadowMap.needsUpdate = ni;
    sahne.overrideMaterial = null;
    renderer.setScissorTest(false);
    renderer.toneMapping = tm;
    for (const o of gizli) o.visible = true;
  }

  /** perdede gizlenenler: çatı/duvar (kesit kırpması override malzemede yok), noktasal efektler ve sprite'lar */
  function perdeListesi() {
    const l: THREE.Object3D[] = [];
    if (salonCati) l.push(salonCati);
    if (salonDuvar) l.push(salonDuvar);
    sahne.traverse((o) => {
      if ((o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (o as THREE.Line).isLine) l.push(o);
    });
    if (atm) l.push(atm.grup);
    perdeGizle = l;
  }

  /*
   * arıza ikazı: arızalı makinenin üstünde dönen turuncu tepe lambası; huzmesi zemini süpürür. Işık baştan sahnede
   * (yoğunluk 0): arıza anında yeni ışık eklemek tüm malzemeleri yeniden derletip sahneyi dondururdu
   */
  const ikazRenk = col("#ff8a1a");
  const ikaz = new THREE.SpotLight(ikazRenk, 0, 15, 0.5, 0.6, 1.2);
  sahne.add(ikaz, ikaz.target);
  const ikazMat = kaydet(new THREE.MeshStandardMaterial({ color: col("#4a2200"), emissive: ikazRenk, emissiveIntensity: 0, roughness: 0.3 }));
  const ikazLamba = new THREE.Mesh(kaydet(new THREE.CylinderGeometry(0.12, 0.14, 0.24, 20)), ikazMat);
  ikazLamba.visible = false;
  sahne.add(ikazLamba);
  let ikazOnceki = -1;
  let sarsinti = 0;
  function ikazIlerle(dt: number) {
    const i = sim.ariza;
    if (i !== ikazOnceki) {
      if (i >= 0 && !opt.azalt) sarsinti = 0.45;
      ikazOnceki = i;
    }
    sarsinti = Math.max(0, sarsinti - dt);
    const v = i >= 0 ? varliklar[i] : null;
    if (!v || !gercekAktif) {
      ikaz.intensity = 0;
      ikazLamba.visible = false;
      return;
    }
    const x = v.grup.position.x, z = v.grup.position.z, y = v.kutu.max.y + 0.32;
    ikazLamba.position.set(x, y, z);
    ikazLamba.visible = true;
    const a = opt.azalt ? 0 : t * 5.2;
    ikaz.position.set(x, y + 0.05, z);
    ikaz.target.position.set(x + Math.cos(a) * 5, 0, z + Math.sin(a) * 5);
    ikaz.target.updateMatrixWorld();
    ikaz.intensity = 55;
    ikazMat.emissiveIntensity = 2.2 + 1.6 * Math.max(0, Math.cos(a * 2));
  }

  /* ---------- IoT veri akışı katmanı ---------- */
  type VeriHat = { egri: THREE.QuadraticBezierCurve3; cizgi: THREE.Line; mat: THREE.LineBasicMaterial };
  let veri: { grup: THREE.Group; hatlar: VeriHat[]; paket: THREE.Points; konum: Float32Array; renk: Float32Array; dugum: THREE.Mesh; halka: THREE.Mesh } | null = null;
  const PAKET = 5;
  const vTmp = new THREE.Vector3();
  function veriKur() {
    const grup = new THREE.Group();
    const merkez = new THREE.Vector3(merkez0.x, 9.5, merkez0.z - 2);
    const hatlar: VeriHat[] = varliklar.map((v) => {
      const a = new THREE.Vector3(v.grup.position.x, v.kutu.max.y + 0.25, v.grup.position.z);
      const k = a.clone().lerp(merkez, 0.5);
      k.y += 2.6;
      const egri = new THREE.QuadraticBezierCurve3(a, k, merkez);
      const mat = kaydet(new THREE.LineBasicMaterial({ color: col(K.camgobegi), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
      const cizgi = new THREE.Line(kaydet(new THREE.BufferGeometry().setFromPoints(egri.getPoints(40))), mat);
      grup.add(cizgi);
      return { egri, cizgi, mat };
    });
    const n = hatlar.length * PAKET;
    const konum = new Float32Array(n * 3), renk = new Float32Array(n * 3);
    const g = kaydet(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(konum, 3));
    g.setAttribute("color", new THREE.BufferAttribute(renk, 3));
    const paket = new THREE.Points(g, kaydet(new THREE.PointsMaterial({ size: 0.62, map: parlama, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    paket.frustumCulled = false;
    grup.add(paket);
    const dugum = new THREE.Mesh(kaydet(new THREE.IcosahedronGeometry(0.75, 1)), kaydet(new THREE.MeshBasicMaterial({ color: col(K.camgobegi), wireframe: true, transparent: true, opacity: 0.85 })));
    dugum.position.copy(merkez);
    const halka = new THREE.Mesh(kaydet(new THREE.TorusGeometry(1.25, 0.03, 8, 64)), kaydet(new THREE.MeshBasicMaterial({ color: col(K.buz), transparent: true, opacity: 0.6 })));
    halka.position.copy(merkez);
    halka.rotation.x = Math.PI / 2;
    grup.add(dugum, halka);
    sahne.add(grup);
    veri = { grup, hatlar, paket, konum, renk, dugum, halka };
  }
  const veriNormal = col(K.camgobegi), veriAriza = col(K.hata);
  function veriIlerle() {
    const vr = veri;
    if (!vr || !vr.grup.visible) return;
    const ar = sim.ariza;
    vr.hatlar.forEach((h, i) => {
      const arizali = i === ar;
      h.mat.color.copy(arizali ? veriAriza : veriNormal);
      h.mat.opacity = arizali ? 0.6 + 0.35 * Math.sin(t * 9) : 0.55;
      const hiz = arizali ? 0.55 : 0.22 + i * 0.012;
      for (let p = 0; p < PAKET; p++) {
        const u = (t * hiz + p / PAKET + i * 0.137) % 1;
        h.egri.getPoint(u, vTmp);
        const j = (i * PAKET + p) * 3;
        vr.konum[j] = vTmp.x;
        vr.konum[j + 1] = vTmp.y;
        vr.konum[j + 2] = vTmp.z;
        const c = arizali ? veriAriza : veriNormal;
        const parlak = 0.6 + 0.4 * Math.sin(u * Math.PI);
        vr.renk[j] = c.r * parlak * 1.6;
        vr.renk[j + 1] = c.g * parlak * 1.6;
        vr.renk[j + 2] = c.b * parlak * 1.6;
      }
    });
    vr.paket.geometry.attributes.position.needsUpdate = true;
    vr.paket.geometry.attributes.color.needsUpdate = true;
    vr.dugum.rotation.y = t * 0.4;
    vr.dugum.rotation.x = t * 0.25;
    vr.halka.scale.setScalar(1 + 0.08 * Math.sin(t * 2.2));
  }

  /** drone açılışı: k 0 -> 1 (DRON_SN saniyede); çatı ilk yarıda yükselip kaybolur */
  const DRON_SN = 4.2;
  const dron = { k: 1, catiY: 0 };
  function dronBaslat() {
    if (opt.azalt) return;
    dron.k = 0;
    dron.catiY = salonCati?.position.y ?? 0;
  }
  function dronIlerle(dt: number) {
    if (dron.k >= 1) return;
    dron.k = Math.min(1, dron.k + dt / DRON_SN);
    if (salonCati) {
      const kalk = ease(clamp((dron.k - 0.12) / 0.42, 0, 1));
      salonCati.position.y = dron.catiY + kalk * 16;
      salonCati.visible = kalk < 1 || dron.k >= 1;
      if (dron.k >= 1) salonCati.position.y = dron.catiY;
    }
  }

  function render() {
    kameraKur();
    // çatı kesit maket gibi: kamera salonun içindeyse tam, dışındaysa (üstte ya da önde) yalnız arka şerit
    if (salonCati) {
      const p = kam.position;
      const icerde = p.y < 6.6 && p.z < SALON.z1 && p.z > SALON.z0 && p.x > SALON.x0 && p.x < SALON.x1;
      catiKes.constant = icerde || dron.k < 0.55 ? 1e4 : -1;
      duvarKes[0].constant = p.x < SALON.x0 ? -(SALON.x0 + 0.6) : 1e4;
      duvarKes[1].constant = p.x > SALON.x1 ? SALON.x1 - 0.6 : 1e4;
      duvarKes[2].constant = p.z < SALON.z0 ? -(SALON.z0 + 0.6) : 1e4;
    }
    if (renderer && golgeli && (opt.azalt || golgeKare++ % 3 === 0)) renderer.shadowMap.needsUpdate = true;
    if (renderer) {
      if (!derleniyor && !yukleniyor) {
        renderer.info.reset();
        if (efekt) efekt.render(1 / 60);
        else renderer.render(sahne, kam);
        if (perdeX !== null && gercekAktif) perdeCiz();
      }
    } else {
      sahne.updateMatrixWorld(true);
      ciz2d();
    }
    ekranaYaz();
  }

  return {
    webgl: !!renderer,
    perde(x) {
      if (x !== null && perdeX === null) perdeListesi();
      perdeX = x === null ? null : Math.min(1, Math.max(0, x));
    },
    boyut(w, h, dpr) {
      W = w;
      H = h;
      kam.aspect = w / h;
      kam.updateProjectionMatrix();
      if (renderer) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        efekt?.boyut(w, h, dpr);
        atm?.boyut(dpr);
      } else {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      sigdir();
      const hh = odakDurumu(secili);
      if (!tween?.isActive()) Object.assign(st, hh);
      guncelle(0);
      render();
    },
    alan(u, a, p) {
      ust = u;
      alt = a;
      panelW = p;
      if (W > 1) {
        sigdir();
        if (!tween?.isActive()) Object.assign(st, odakDurumu(secili));
      }
    },
    ciz(dt) {
      dronIlerle(dt);
      ikazIlerle(dt);
      veriIlerle();
      guncelle(dt);
      render();
    },
    dronSuruyor: () => dron.k < 1,
    dronOynat: () => dronBaslat(),
    maket(acik) {
      efekt?.maket(acik);
      canvas.style.filter = acik ? "saturate(1.22) contrast(1.04)" : "";
    },
    veriAkisi(acik) {
      if (acik && !veri) veriKur();
      if (veri) veri.grup.visible = acik;
    },
    odakla,
    surukle(dx, dy) {
      kul.azH -= dx * 0.0055;
      kul.elH = clamp(kul.elH + dy * 0.004, -st.el + 0.16, 1.3 - st.el);
    },
    yakinlas(c) {
      kul.zoomH = clamp(kul.zoomH * c, 0.45, 1.6);
    },
    sec,
    turBaslat,
    turGit,
    bak,
    serbest,
    tur: turDurum,
    isi(mod) {
      isiMod = mod;
    },
    darbogazGoster(acik) {
      halkaAcik = acik;
    },
    kulak: () => kam.position,
    uzerinde(i) {
      uzerindeki = i;
    },
    ekran,
    gece(acik) {
      geceHedef = acik ? 1 : 0;
    },
    saat(h) {
      if (h === null && saatDeger !== null) gunesSifirla();
      saatDeger = h;
    },
    hava(mod) {
      havaH.yagmur = mod === "yagmur" ? 1 : 0;
      havaH.sis = mod === "sis" ? 1 : 0;
    },
    kalite(dusuk) {
      aoAcik = !dusuk && !!efekt?.ao;
      if (efekt?.ao) efekt.ao.enabled = aoAcik && gercekAktif;
      atm?.toz(!dusuk);
      canvas.dataset.kalite = dusuk ? "dusuk" : "tam";
    },
    bilgi() {
      const r = renderer?.info;
      return { cagri: r?.render.calls ?? 0, ucgen: r?.render.triangles ?? 0, geometri: r?.memory.geometries ?? 0 };
    },
    birak() {
      birakildi = true;
      tween?.kill();
      sahne.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      atilacak.forEach((x) => x.dispose());
      efekt?.birak();
      atm?.birak();
      hava?.birak();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      }
      canvas.remove();
    },
  };
}
