/**
 * Gerçekçi salon atmosferi: çatı ışıklıklarından süzülen güneş huzmeleri (gündüz), armatür ışık konileri ve zemindeki
 * ışık havuzları (gece), havada süzülen toz ve arızalı varlığın altında nabız atan kırmızı hale.
 *
 * Hepsi ucuz sahte hacim: huzmeler açık uçlu, eğik silindir kabuklar; parlaklık bakış açısıyla (fresnel tersi) ve
 * yükseklikle söner, böylece kenar çizgisi görünmez. Toz tek Points çizimi; hareket ve "huzme içinde mi" aydınlatması
 * tamamen köşe gölgelendiricide hesaplanır (CPU'da her kare tampon güncellenmez). Zaman yalnız motorun `t`'siyle
 * ilerler: hareket azaltıldığında sahne durağan kalır.
 *
 * Konumlar salon.py ile aynı: ışıklıklar x = kolon + 1.0 (4.3 m genişlik, 6.32 m aralık), z ∈ [2.2, 3.2] ve
 * [-4.7, -3.7]; armatürler kolon ortalarında, z ∈ {3.4, -0.6, -4.6}, 6.25 m yükseklikte.
 */
import * as THREE from "three";
import { katkiliYap } from "./fabrika-efekt";

const KOLON0 = -14, KOLON_ARA = 31.6 / 5;
const ISIKLIK_Z: [number, number][] = [[2.2, 3.2], [-4.7, -3.7]];
const ARMATUR_Z = [3.4, -0.6, -4.6];
const ARMATUR_Y = 6.2;
const CATI_Y = 7.6;
/**
 * Huzmeler duvar üst kotunun (7.4) altında başlar: çatı dışarıdan bakınca kırpıldığı için daha yukarıdaki kısım
 * salon siluetinin dışına, CSS arka planın üstüne düşerdi.
 */
const HUZME_UST = 6.6;
/** güneşe doğru birim vektör (sahnedeki ana ışıkla aynı yön: sağ üst, kameraya doğru) */
const GUNES = new THREE.Vector3(9, 21, 5).normalize();

const HUZME_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying float vY; varying float vU;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = w.y; vU = uv.x;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const HUZME_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uGuc; uniform float uUst; uniform float uT; uniform float uAlt; uniform float uDip;
  varying vec3 vN; varying vec3 vV; varying float vY; varying float vU;
  void main() {
    float f = abs(dot(normalize(vN), normalize(vV)));
    float h = clamp(vY / uUst, 0.0, 1.0);
    float boy = smoothstep(0.0, 0.45, h) * (uAlt + (1.0 - uAlt) * h) * (1.0 - smoothstep(0.72, 1.0, h));
    // gündüz huzmesi makine boyunda (h < uDip) söner: ışık havada asılı kalır, makineleri beyaza boğmaz
    boy *= smoothstep(uDip, uDip + 0.3, h);
    // çevre boyunca ince şeritler: düz sis yerine ayrık ışık demetleri
    float serit = 0.55 + 0.45 * sin(vU * 43.98 + uT * 0.12) * sin(vU * 18.85 - uT * 0.07);
    // yakın plan (tur, arıza bakışı): kamera huzmenin içine/yanına girince ekranı sis gibi kaplamasın
    float yakin = smoothstep(5.0, 16.0, length(vV));
    gl_FragColor = vec4(uRenk * (f * f * boy * serit * uGuc * yakin), 1.0);
  }
`;

const HAVUZ_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uGuc; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.0, 1.0, r);
    gl_FragColor = vec4(uRenk * a * a * uGuc, 1.0);
  }
`;
const HALE_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uGuc; uniform float uT; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float cekirdek = (1.0 - smoothstep(0.0, 0.75, r)) * (0.55 + 0.45 * sin(uT * 6.0));
    float halka = smoothstep(0.08, 0.0, abs(r - fract(uT * 0.6))) * (1.0 - r);
    gl_FragColor = vec4(uRenk * (cekirdek * 0.6 + halka * 0.9) * uGuc * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
  }
`;
const UV_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const TOZ_VS = /* glsl */ `
  attribute float aFaz;
  uniform float uT; uniform float uBoy; uniform float uGun; uniform float uGece; uniform vec3 uGunes;
  varying float vParlak;
  float icinde(float x, float a, float b, float y) { return smoothstep(a - y, a + y, x) * (1.0 - smoothstep(b - y, b + y, x)); }
  void main() {
    vec3 p = position;
    p.x += sin(uT * 0.13 + aFaz * 6.28) * 0.45;
    p.z += cos(uT * 0.11 + aFaz * 4.1) * 0.45;
    float yuk = mod(p.y - 0.2 + uT * (0.03 + 0.05 * aFaz), 6.6);
    p.y = 0.2 + yuk;
    float uc = smoothstep(0.0, 0.6, yuk) * (1.0 - smoothstep(6.0, 6.6, yuk));
    // güneş huzmesi: noktayı güneş yönünde çatı düzlemine taşı, ışıklık dikdörtgenine düşüyor mu bak
    vec3 q = p + uGunes * ((${CATI_Y.toFixed(1)} - p.y) / uGunes.y);
    float xi = q.x - (${KOLON0.toFixed(1)} + 1.0);
    float m = mod(xi, ${KOLON_ARA.toFixed(3)});
    float ix = icinde(xi, ${KOLON_ARA.toFixed(2)}, ${(KOLON_ARA * 5).toFixed(2)}, 0.2) * icinde(m, 0.0, 4.3, 0.25);
    float iz = icinde(q.z, 2.2, 3.2, 0.2) + icinde(q.z, -4.7, -3.7, 0.2);
    float gun = ix * iz;
    // armatür konisi: en yakın armatüre yatay uzaklık, koninin o yükseklikteki yarıçapıyla
    float lx = mod(p.x + 10.84 + 3.16, ${KOLON_ARA.toFixed(3)}) - 3.16;
    float lz = mod(p.z + 4.6 + 2.0, 4.0) - 2.0;
    float r = 0.25 + (${ARMATUR_Y.toFixed(1)} - p.y) / ${ARMATUR_Y.toFixed(1)} * 2.2;
    float koni = (1.0 - smoothstep(r * 0.5, r, length(vec2(lx, lz)))) * step(p.y, ${ARMATUR_Y.toFixed(1)}) * step(-14.0, p.x) * step(p.x, 17.6);
    vParlak = uc * (0.1 + uGun * gun * 1.6 + uGece * koni * 1.1);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(uBoy * (0.55 + aFaz) / -mv.z, 1.0, uBoy * 0.12);
    gl_Position = projectionMatrix * mv;
  }
`;
const TOZ_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uGuc; varying float vParlak;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = 1.0 - smoothstep(0.1, 0.5, d);
    gl_FragColor = vec4(uRenk * a * vParlak * uGuc, 1.0);
  }
`;

/** eğik, açık uçlu silindir: tepe elipsi (merkez, yarı eksenler) güneş yönünde zemine uzar */
function huzmeGeo(cx: number, cz: number, rx: number, rz: number, ust: number, yon: THREE.Vector3, altOlcek = 1) {
  const g = new THREE.CylinderGeometry(1, altOlcek, 1, 24, 1, true).translate(0, -0.5, 0);
  const L = ust / -yon.y;
  // y ekseni (0..-1) huzme boyunca: tepe (cx, ust, cz), uç zeminde
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(rx, 0, 0), yon.clone().multiplyScalar(-L), new THREE.Vector3(0, 0, rz));
  m.setPosition(cx, ust, cz);
  return g.applyMatrix4(m);
}

export type Atmosfer = {
  grup: THREE.Group;
  guncelle: (t: number, gun: number, gece: number, ariza: { k: number; p: THREE.Vector3 }) => void;
  toz: (acik: boolean) => void;
  boyut: (dpr: number) => void;
  birak: () => void;
};

export function atmosferKur(opt: { toz: boolean }): Atmosfer {
  const grup = new THREE.Group();
  grup.name = "atmosfer";
  const atilacak: { dispose: () => void }[] = [];
  const k = <T extends { dispose: () => void }>(x: T) => (atilacak.push(x), x);

  /* gündüz: ışıklık huzmeleri (tek çizim) */
  const asagi = GUNES.clone().negate();
  const parcalar: THREE.BufferGeometry[] = [];
  for (const [z0, z1] of ISIKLIK_Z)
    // en soldaki ışıklığın huzmesi güneş yönünde sol duvarın dışına taşar: çizilmez
    for (let i = 1; i < 5; i++) {
      const x0 = KOLON0 + i * KOLON_ARA + 1.0;
      const k = (CATI_Y - HUZME_UST) / -asagi.y;
      parcalar.push(huzmeGeo(x0 + 2.15 + asagi.x * k, (z0 + z1) / 2 + asagi.z * k, 1.7, 0.38, HUZME_UST, asagi, 1.1));
    }
  const gunU = { uRenk: { value: new THREE.Color("#ffe9c4") }, uGuc: { value: 0 }, uUst: { value: HUZME_UST }, uT: { value: 0 }, uAlt: { value: 0.3 }, uDip: { value: 0.3 } };
  const gunMat = k(katkiliYap(new THREE.ShaderMaterial({ vertexShader: HUZME_VS, fragmentShader: HUZME_FS, uniforms: gunU, side: THREE.DoubleSide })));
  const gunGeo = k(birlestir(parcalar));
  const gunHuzme = new THREE.Mesh(gunGeo, gunMat);
  gunHuzme.renderOrder = 4;
  gunHuzme.frustumCulled = false;
  grup.add(gunHuzme);

  /* gece: armatür konileri ve zemin ışık havuzları */
  const koniler: THREE.BufferGeometry[] = [];
  const havuzlar: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++)
    for (const z of ARMATUR_Z) {
      const x = KOLON0 + (i + 0.5) * KOLON_ARA;
      koniler.push(new THREE.CylinderGeometry(0.22, 2.5, ARMATUR_Y, 24, 1, true).translate(x, ARMATUR_Y / 2, z));
      havuzlar.push(new THREE.PlaneGeometry(6.4, 6.4).rotateX(-Math.PI / 2).translate(x, 0.012, z));
    }
  const geceU = { uRenk: { value: new THREE.Color("#ffd9a0") }, uGuc: { value: 0 }, uUst: { value: ARMATUR_Y }, uT: { value: 0 }, uAlt: { value: 0.15 }, uDip: { value: -1 } };
  const geceMat = k(katkiliYap(new THREE.ShaderMaterial({ vertexShader: HUZME_VS, fragmentShader: HUZME_FS, uniforms: geceU, side: THREE.DoubleSide })));
  const geceHuzme = new THREE.Mesh(k(birlestir(koniler)), geceMat);
  geceHuzme.renderOrder = 4;
  geceHuzme.frustumCulled = false;
  const havuzU = { uRenk: { value: new THREE.Color("#ffcf8a") }, uGuc: { value: 0 } };
  const havuzMat = k(katkiliYap(new THREE.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: HAVUZ_FS, uniforms: havuzU })));
  const havuz = new THREE.Mesh(k(birlestir(havuzlar, true)), havuzMat);
  havuz.renderOrder = -1;
  havuz.frustumCulled = false;
  grup.add(geceHuzme, havuz);

  /* arıza halesi */
  const haleU = { uRenk: { value: new THREE.Color("#ff2a1a") }, uGuc: { value: 0 }, uT: { value: 0 } };
  const hale = new THREE.Mesh(k(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2)), k(katkiliYap(new THREE.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: HALE_FS, uniforms: haleU }))));
  hale.renderOrder = -1;
  hale.position.y = 0.015;
  hale.visible = false;
  grup.add(hale);

  /* toz */
  let tozN: THREE.Points | null = null;
  const tozU = {
    uT: { value: 0 },
    uBoy: { value: 90 },
    uGun: { value: 1 },
    uGece: { value: 0 },
    uGunes: { value: GUNES.clone() },
    uRenk: { value: new THREE.Color("#fff3dc") },
    uGuc: { value: 1 },
  };
  if (opt.toz) {
    const N = 700;
    const pos = new Float32Array(N * 3), faz = new Float32Array(N);
    // sabit tohumlu sözde rastgele: her açılışta aynı dağılım
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -13.5 + r() * 31;
      pos[i * 3 + 1] = 0.2 + r() * 6.6;
      pos[i * 3 + 2] = -7 + r() * 12.5;
      faz[i] = r();
    }
    const g = k(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aFaz", new THREE.BufferAttribute(faz, 1));
    tozN = new THREE.Points(g, k(katkiliYap(new THREE.ShaderMaterial({ vertexShader: TOZ_VS, fragmentShader: TOZ_FS, uniforms: tozU }))));
    tozN.frustumCulled = false;
    tozN.renderOrder = 5;
    grup.add(tozN);
  }

  return {
    grup,
    guncelle(t, gun, gece, ariza) {
      gunU.uT.value = geceU.uT.value = tozU.uT.value = haleU.uT.value = t;
      gunU.uGuc.value = 0.45 * gun;
      gunHuzme.visible = gun > 0.01;
      geceU.uGuc.value = 0.07 * gece;
      havuzU.uGuc.value = 0.16 * gece;
      geceHuzme.visible = havuz.visible = gece > 0.01;
      tozU.uGun.value = gun;
      tozU.uGece.value = gece;
      tozU.uGuc.value = 0.55 + 0.25 * gece;
      haleU.uGuc.value = ariza.k * (0.55 + 0.6 * gece);
      hale.visible = ariza.k > 0.01;
      if (hale.visible) hale.position.set(ariza.p.x, 0.015, ariza.p.z);
    },
    toz(acik) {
      if (tozN) tozN.visible = acik;
    },
    boyut(dpr) {
      tozU.uBoy.value = 90 * dpr;
    },
    birak() {
      atilacak.forEach((x) => x.dispose());
    },
  };
}

/** konum (+ normal, + uv) taşıyan geometrileri tek indekssiz geometride birleştirir */
function birlestir(geos: THREE.BufferGeometry[], yalnizUv = false) {
  const duz = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = duz.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of duz) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array as Float32Array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array as Float32Array, o * 2);
    o += c;
  }
  geos.forEach((g) => g.dispose());
  duz.forEach((g) => g.dispose());
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (!yalnizUv) out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return out;
}
